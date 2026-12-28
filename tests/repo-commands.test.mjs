// The commands that look at a checkout or at GitHub's settings.
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { slugify, branch } from '../scripts/commands/branch.mjs';
import { claims } from '../scripts/commands/claims.mjs';
import { cleanBranches } from '../scripts/commands/clean-branches.mjs';
import { init } from '../scripts/commands/init.mjs';
import { rulesets } from '../scripts/commands/rulesets.mjs';
import { verify } from '../scripts/commands/verify.mjs';
import { resolvePolicy } from '../scripts/lib/policy.mjs';
import { desiredRulesets, desiredSettings, differences } from '../scripts/lib/rulesets.mjs';
import { printed, repo } from './helpers.mjs';

describe('kit verify', () => {
  const policy = { '.agents/kit.json': { checks: ['node ok.js', 'node also.js'], docsChecks: 'node docs.js' }, 'ok.js': '', 'also.js': '', 'docs.js': '' };

  it('runs the checks for what changed and prints the Testing lines', (t) => {
    const { cwd, git, commit } = repo(t, policy);
    git('switch', '-q', '-c', 'feat/x');
    commit('work', { 'a.js': '1' });
    assert.match(printed(() => verify({ cwd, options: {} })).text, /- `node ok.js` passes\.\n- `node also.js` passes\.\n- Tested at \w{7,}\.$/);
    git('switch', '-q', '-c', 'docs/x', 'main');
    commit('words', { 'README.md': '# New\n' });
    const docs = printed(() => verify({ cwd, options: {} })).text;
    assert.match(docs, /`node docs.js`/);
    assert.doesNotMatch(docs, /ok\.js/);
  });

  it('counts uncommitted work, and shows the end of a failing check', (t) => {
    const { cwd, commit } = repo(t, policy);
    commit('break it', { 'also.js': "console.log('why it broke'); process.exit(1)" });
    assert.match(printed(() => verify({ cwd, options: {} })).error.message, /`node also.js` failed \(standalone\)[\s\S]*why it broke/);
  });
});

describe('kit branch', () => {
  it('shortens a title to a slug', () => {
    assert.equal(slugify("feat(ui): Don't show the épée's stats in every single list"), 'dont-show-the-epees-stats');
  });
  it('makes an integration branch on the remote once, and a work branch here', (t) => {
    const { cwd, git } = repo(t);
    const make = (args, options = {}) => printed(() => branch({ cwd, args, options: { create: true, ...options } }));
    assert.equal(make(['integration', 'game model']).text, 'integration/game-model');
    assert.equal(make(['integration', 'game model']).error, undefined);
    assert.match(git('ls-remote', '--heads', 'origin'), /integration\/game-model/);
    assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
    make(['fix', 'empty list crash'], { base: 'integration/game-model' });
    assert.equal(git('rev-parse', '--abbrev-ref', 'HEAD'), 'fix/empty-list-crash');
  });
});

it('kit claims lists each limit in the diff with the commit that first said it', (t) => {
  const { cwd, git, commit } = repo(t, { 'docs/a.md': 'Rolls cannot be changed after a match.\n' });
  git('switch', '-q', '-c', 'feat/x');
  commit('repeat it', { 'src/b.js': '// Rolls cannot be changed here.\nconst x = 1;\n' });
  const { text } = printed(() => claims({ cwd, args: [] }));
  assert.match(text, /src\/b\.js:1\n {2}says: \/\/ Rolls cannot be changed here\.\n {2}"cannot be changed" first appeared in: \w+ \S+ start/);
  assert.doesNotMatch(text, /const x/);
  commit('more', { 'data/c.txt': 'It is always so.\n', '.agents/kit.json': { generated: { paths: 'data/**' } } });
  assert.doesNotMatch(printed(() => claims({ cwd, args: [] })).text, /data\/c\.txt/, 'generated');
  assert.match(printed(() => claims({ cwd, args: ['origin/main', 'docs'] })).text, /states no limits/);
});

describe('GitHub rules', () => {
  const policy = resolvePolicy({ requiredChecks: ['gate'] });
  const [main, integration] = desiredRulesets(policy);
  const rule = (ruleset, type) => ruleset.rules.find((candidate) => candidate.type === type);

  it('allow only merge commits into the default branch, and require the checks', () => {
    assert.deepEqual(rule(main, 'pull_request').parameters.allowed_merge_methods, ['merge']);
    assert.deepEqual(rule(main, 'required_status_checks').parameters.required_status_checks, [{ context: 'gate' }]);
    assert.ok(rule(main, 'deletion') && rule(main, 'non_fast_forward'));
  });
  it('leave integration branches open to a pushed merge from the default branch', () => {
    assert.deepEqual(integration.rules, [{ type: 'non_fast_forward' }]);
  });
  it('need the repository to allow every method a kind uses', () => {
    const settings = desiredSettings(policy);
    assert.equal(settings.allow_merge_commit, true);
    assert.equal(settings.allow_squash_merge, true);
    assert.equal(settings.allow_rebase_merge, false);
  });
  it('are compared by meaning: order and extra fields are fine, a wider method list is not', () => {
    const live = structuredClone(main);
    live.id = 5;
    live.rules.reverse();
    rule(live, 'pull_request').parameters.required_reviewers = [];
    assert.deepEqual(differences(main, live), []);
    rule(live, 'pull_request').parameters.allowed_merge_methods = ['squash', 'merge'];
    live.rules = live.rules.filter((candidate) => candidate.type !== 'deletion');
    assert.deepEqual(differences(main, live), ['rules: missing deletion', 'rules.pull_request.parameters.allowed_merge_methods: also has squash']);
  });
});

it('kit clean-branches takes only old throwaway branches whose PRs are all closed', (t) => {
  const { cwd } = repo(t);
  const names = ['spike/old', 'spike/new', 'spike/open', 'spike/no-pr', 'dev/9-screenshots', 'feat/old', 'main'];
  const deleted = [];
  const github = {
    slug: 'owner/repo',
    list: (path) => {
      if (path === '/branches') return names.map((name) => ({ name, protected: false, commit: { sha: name } }));
      const name = decodeURIComponent(path).split('owner:')[1];
      return name === 'spike/no-pr' ? [] : [{ number: 1, state: name === 'spike/open' ? 'open' : 'closed' }];
    },
    get: (path) => ({ commit: { committer: { date: path.endsWith('spike/new') ? '2026-01-29' : '2026-01-01' } } }),
    delete: (path) => deleted.push(path),
  };
  const now = Date.parse('2026-01-30');
  assert.match(printed(() => cleanBranches({ cwd, options: {}, github, now })).text, /Would delete spike\/old .*\nWould delete dev\/9-screenshots/);
  assert.deepEqual(deleted, []);
  printed(() => cleanBranches({ cwd, options: { delete: true }, github, now }));
  assert.deepEqual(deleted, ['/git/refs/heads/spike/old', '/git/refs/heads/dev/9-screenshots']);
});

it('kit init adds what is missing, keeps what is there, and points out copies of kit skills', (t) => {
  const { cwd } = repo(t, { 'AGENTS.md': '# Mine\n', '.claude/skills/ask-me/SKILL.md': 'x', '.claude/skills/generate/SKILL.md': 'x' });
  const { text, error } = printed(() => init({ cwd }));
  assert.equal(error, undefined);
  assert.equal(readFileSync(join(cwd, 'AGENTS.md'), 'utf8'), '# Mine\n');
  for (const path of ['CLAUDE.md', 'SPEC.md', 'docs/README.md', '.agents/kit.json', '.claude/settings.json', '.github/workflows/ci.yml', '.github/pull_request_template.md']) {
    assert.ok(existsSync(join(cwd, path)), path);
  }
  assert.match(text, /kept {5}AGENTS\.md/);
  assert.match(text, /own copy \.claude\/skills\/ask-me/);
  assert.doesNotMatch(text, /skills\/generate/);
  assert.match(text, /to fill {2}\.agents\/kit\.json: \{\{INSTALL\}\}, \{\{CHECK\}\}/);
});

describe('kit rulesets script', () => {
  const script = (t) => {
    const { cwd } = repo(t);
    return printed(() => rulesets({ cwd, args: ['script'], github: { slug: 'o/r' } })).text;
  };

  it('sends what apply would, updating a ruleset that exists and creating one that does not', { skip: process.platform === 'win32' }, (t) => {
    // A stand-in for gh: it knows one ruleset, and logs every write with its body.
    const gh = 'gh() { case "$*" in *--jq*default*) echo 7;; *--jq*) ;; *) echo "$3 $4"; cat >&2;; esac; }\n';
    const run = spawnSync('bash', ['-c', gh + script(t).replaceAll(' >/dev/null', '')], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^PATCH repos\/o\/r\nPUT repos\/o\/r\/rulesets\/7\nPOST repos\/o\/r\/rulesets\n/);
    const policy = resolvePolicy({});
    const sent = JSON.parse(`[${run.stderr.trim().replaceAll('}\n{', '},\n{')}]`);
    assert.deepEqual(sent, [desiredSettings(policy), ...desiredRulesets(policy)]);
  });
});
