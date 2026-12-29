// A fast build: step PRs that wait for no GitHub check, land together, and run as wide as the plan allows.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { advance } from '../scripts/commands/advance.mjs';
import { gate } from '../scripts/commands/gate.mjs';
import { finalPull } from '../scripts/commands/plan.mjs';
import { KitError } from '../scripts/lib/errors.mjs';
import { flowBlock } from '../scripts/lib/flow.mjs';
import { buildSpeed } from '../scripts/lib/plan-files.mjs';
import { resolvePolicy } from '../scripts/lib/policy.mjs';
import { description, fakeGitHub, printed, pull, repo } from './helpers.mjs';

const BRANCH = 'integration/100-saves';
const running = { name: 'gate', status: 'in_progress' };
const ended = (conclusion) => ({ name: 'gate', status: 'completed', conclusion, html_url: 'https://example.com/run' });

/**
 * Plan #100 with tasks 101 to 104, whose PRs GitHub is still checking. A merge squashes for real, so the
 * remote ends up as GitHub's would. Every run of the checks leaves a line in `runs`.
 */
function plan(t, { fast = true, flow = false, closed = [], bodies = {}, files = {}, policy = {}, checkRuns = () => [running], statuses, commitDate, refuse = () => {} } = {}) {
  const check = "const fs = require('fs'); fs.appendFileSync(process.env.KIT_TEST_RUNS, 'x'); if (fs.existsSync('bad.txt')) { console.error('bad.txt is here'); process.exit(1); }";
  const { cwd, git, commit } = repo(t, { '.agents/kit.json': { checks: 'node check.js', ...policy }, 'check.js': check, 'shared.txt': 'start\n', ...files });
  const log = join(cwd, '..', 'runs');
  process.env.KIT_TEST_RUNS = log;
  git('push', '-q', 'origin', `main:refs/heads/${BRANCH}`);
  const pulls = [];
  const onMerge = (target) => {
    refuse(target);
    git('fetch', '-q', 'origin', BRANCH);
    git('switch', '-q', '--detach', 'FETCH_HEAD');
    git('merge', '-q', '--squash', target.head.sha);
    git('commit', '-q', '--allow-empty', '-m', target.title);
    target.merge_commit_sha = git('rev-parse', 'HEAD');
    git('push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`);
    git('switch', '-q', 'main');
  };
  const body = [fast && 'Build speed: fast', flow && flowBlock({ sessions: { 101: {}, 102: {}, 103: {}, 104: { type: 'review' } } })].filter(Boolean).join('\n\n');
  const github = fakeGitHub({
    issues: [{ number: 100, title: 'Saves', body }, ...[101, 102, 103, 104].map((number) => ({ number, title: `Task ${number}`, body: bodies[number] ?? 'Depends on: nothing.', state: closed.includes(number) ? 'closed' : 'open' }))],
    subIssues: { 100: [101, 102, 103, 104] },
    blockedBy: flow ? { 104: [101, 102, 103] } : {},
    branches: [BRANCH],
    pulls,
    checkRuns,
    statuses,
    commitDate,
    onMerge,
    compare: (sha, head) => {
      try {
        git('merge-base', '--is-ancestor', sha, head);
        return 'ahead';
      } catch {
        return 'diverged';
      }
    },
  });
  const open = (number, changed, fields = {}, { stale = false } = {}) => {
    git('fetch', '-q', 'origin', BRANCH);
    git('switch', '-q', '--no-track', '-C', `feat/${number}`, stale ? 'main' : 'FETCH_HEAD');
    const sha = commit(`work ${number}`, changed);
    git('push', '-q', '-f', 'origin', `feat/${number}`);
    git('switch', '-q', 'main');
    pulls.push(pull({ number: number - 100, title: `feat: task ${number}`, body: description({ Summary: `Closes #${number}` }), files: Object.keys(changed), base: { ref: BRANCH }, ...fields, head: { ref: `feat/${number}`, sha } }));
    return sha;
  };
  /** One run of `kit advance`, with the tasks that have no PR at work unless the options say otherwise. */
  const turn = (options = { working: [101, 102, 103, 104].filter((number) => !pulls.some((opened) => opened.number === number - 100)).join() }) => {
    const { text, error } = printed(() => advance({ cwd, args: ['100'], options, github }));
    assert.equal(error, undefined);
    return text;
  };
  const branch = (path) => {
    git('fetch', '-q', 'origin', BRANCH);
    return git('show', `FETCH_HEAD:${path}`);
  };
  return { cwd, git, github, pulls, open, turn, branch, runs: () => (existsSync(log) ? readFileSync(log, 'utf8').length : 0) };
}

describe('the build speed', () => {
  it('comes from the plan, or else from the repo, and has to be one it knows', () => {
    assert.equal(buildSpeed('Goal.\n\n**Build speed:** Fast', '#1'), 'fast');
    assert.equal(buildSpeed('Speed: at most 5% slower.', '#1'), 'normal', 'what a plan says of speed in general is no setting');
    assert.equal(buildSpeed('- Build speed: CI must finish in under 5 minutes', '#1'), 'normal');
    assert.equal(buildSpeed('Build speed: fast builds matter to us', '#1'), 'normal');
    assert.equal(buildSpeed('- Build speed: `fast`.\n- Review level: light', '#1'), 'fast');
    assert.equal(buildSpeed('Goal.', '#1', 'fast'), 'fast');
    assert.equal(buildSpeed('Build speed: normal', '#1', 'fast'), 'normal');
    assert.throws(() => buildSpeed('Build speed: ludicrous', '#1'), /#1 has build speed "ludicrous"; use one of normal, fast/);
    assert.equal(resolvePolicy({}).buildSpeed, 'normal');
    assert.throws(() => resolvePolicy({ buildSpeed: 'quick' }), /"buildSpeed" must be one of normal, fast/);
  });
});

describe('a plan built fast', () => {
  it('starts every task whose "Depends on" is done, where a normal one goes in order', (t) => {
    const bodies = { 102: 'Depends on: #101.', 103: 'Depends on: nothing.', 104: 'No word on it.' };
    const text = plan(t, { bodies }).turn({});
    assert.match(text, /^start: #101 [\s\S]*start: #103 [\s\S]*blocked: #102 Task 102, by #101\nblocked: #104 Task 104, by #101, #102, #103\nblocked: #100 Review the build, by #101, #102, #103, #104\n/);
    const normal = plan(t, { bodies, fast: false }).turn({});
    assert.doesNotMatch(normal, /start: #103/);
    assert.match(normal, /blocked: #103 Task 103, by #102\n/);
  });

  it('takes a dependency as it is written, and waits for all before a task when it is not plain', (t) => {
    const text = plan(t, { bodies: { 101: 'Depends on: #103.', 102: 'Nobody else depends on this.', 103: 'Depends on: nothing.', 104: 'Depends on: the parser task.' } }).turn({});
    assert.match(text, /^start: #103 [\s\S]*blocked: #101 Task 101, by #103\nblocked: #102 Task 102, by #101\n/);
    assert.match(text, /blocked: #104 Task 104, by #101, #102, #103\n/);
  });

  it('tells a builder to stop at the open PR, and changes nothing for a reviewer', (t) => {
    assert.match(plan(t).turn({}), /doesn't wait for GitHub's checks, so neither do you\. Once `kit verify` passes and the PR is open, tell the session that started you/);
    assert.match(plan(t, { fast: false }).turn({}), /end your turn once its checks are green/);
    assert.doesNotMatch(plan(t, { flow: true, closed: [101, 102, 103] }).turn({}), /built fast/);
  });

  it("merges a step while GitHub is still checking it, and a normal one doesn't", (t) => {
    const fast = plan(t);
    fast.open(101, { 'a.txt': 'x' });
    assert.match(fast.turn(), /^merged: PR 1 passed the gate \(`node check\.js`; 1 on GitHub, without waiting for gate\)/);
    assert.equal(fast.runs(), 1);
    const normal = plan(t, { fast: false });
    normal.open(101, { 'a.txt': 'x' });
    assert.match(normal.turn(), /^waiting: PR #1 .*is waiting for gate/);
    const red = plan(t, { checkRuns: () => [ended('failure')] });
    red.open(101, { 'a.txt': 'x' });
    assert.match(red.turn(), /^failed: PR #1 [\s\S]*gate: failure/m, 'a check that has failed still counts');
  });

  it('lands the PRs that are ready as one result, with one run of the checks', (t) => {
    const { open, turn, branch, runs, github } = plan(t);
    for (const number of [101, 102, 103]) open(number, { [`${number}.txt`]: 'x' });
    const text = turn();
    assert.match(text, /^merged: PR 1 passed the gate \(`node check\.js`, once for #1, #2, #3; .*Closed: #101\.\nmerged: PR 2 .*\nmerged: PR 3 .*Closed: #103\.\nworking: #104/);
    assert.doesNotMatch(text, /note:/, 'the branch holds what was checked');
    assert.equal(runs(), 1);
    for (const number of [101, 102, 103]) assert.equal(branch(`${number}.txt`), 'x');
    assert.deepEqual(github.state.calls.filter(({ method }) => method === 'PUT').map(({ body }) => body.merge_method), ['squash', 'squash', 'squash']);
  });

  it('leaves out one that conflicts, and tells its session', (t) => {
    const { open, turn, branch } = plan(t);
    open(101, { 'shared.txt': 'one\n' });
    open(102, { 'shared.txt': 'two\n' });
    open(103, { 'c.txt': 'x' });
    assert.match(turn(), /^merged: PR 1 .*once for #1, #3; .*\nmerged: PR 3 .*\nworking: .*\nfailed: PR #2 for #102 Task 102, round 1 of 3\n {2}\| PR 2 conflicts with integration\/100-saves/);
    assert.equal(branch('shared.txt'), 'one');
  });

  it('tries fewer when they fail together, until the one at fault is found', (t) => {
    const { open, turn, runs, github } = plan(t);
    open(101, { 'a.txt': 'x' });
    open(102, { 'b.txt': 'x' });
    open(103, { 'bad.txt': 'x' });
    open(104, { 'd.txt': 'x' });
    const text = turn();
    assert.match(text, /^note: #1, #2, #3, #4: `node check\.js` failed on all of them merged together, so fewer are tried at once\.\nmerged: PR 1 .*once for #1, #2; .*\nmerged: PR 2 .*\nnote: #3, #4: .*\nmerged: PR 4 .*\nfailed: PR #3 for #103/);
    assert.equal(runs(), 5, 'all four, two, the other two, and each of those');
    assert.equal(github.state.comments[3].length, 1);
  });

  it('keeps one that has failed the gate as it stands out of the next group', (t) => {
    const { open, turn, runs, github } = plan(t);
    const bad = open(101, { 'bad.txt': 'x' });
    github.state.comments[1] = [{ body: `<!-- kit gate ${bad} -->`, author_association: 'OWNER', created_at: '2026-01-02T00:00:00Z', html_url: '#c' }];
    open(102, { 'b.txt': 'x' });
    open(103, { 'c.txt': 'x' });
    assert.match(turn(), /^merged: PR 2 .*once for #2, #3; .*\nmerged: PR 3 .*\nworking: .*\nfailed: PR #1 /);
    assert.equal(runs(), 2);
  });

  it('starts what can start before it gates anything', (t) => {
    const { open, turn, runs } = plan(t);
    open(101, { 'a.txt': 'x' });
    open(102, { 'b.txt': 'x' });
    const first = turn({});
    assert.doesNotMatch(first, /merged:/);
    assert.match(first, /start: #103 [\s\S]*start: #104 [\s\S]*\nagain: .*run this again with them under --working, .*\. Waiting for the gate: PR #1, PR #2$/m);
    assert.equal(runs(), 0);
    assert.match(turn({ working: '103,104' }), /^merged: PR 1 .*\nmerged: PR 2 /);
  });

  it('counts a PR that closes two tasks once', (t) => {
    const { open, turn } = plan(t);
    open(101, { 'a.txt': 'x' }, { body: description({ Summary: 'Closes #101\nCloses #102' }) });
    assert.match(turn({ working: '103,104' }), /^merged: PR 1 passed the gate \(`node check\.js`; /);
    const { open: also, turn: next } = plan(t);
    also(101, { 'a.txt': 'x' }, { body: description({ Summary: 'Closes #101\nCloses #102' }) });
    also(103, { 'c.txt': 'x' });
    assert.match(next({ working: '104' }), /^merged: PR 1 .*once for #1, #3; .*\nmerged: PR 3 /);
  });

  it('leaves out of the group a PR that was pushed to since GitHub was read', (t) => {
    const { open, turn, git } = plan(t);
    open(101, { 'a.txt': 'x' });
    open(102, { 'b.txt': 'x' });
    open(103, { 'c.txt': 'x' });
    git('push', '-q', '-f', 'origin', 'feat/101:refs/heads/feat/102');
    assert.match(turn(), /^merged: PR 1 .*once for #1, #3; .*\nmerged: PR 3 .*\nworking: .*\nwaiting: PR #2 .*was pushed to during the gate/);
  });

  it('names a failed commit status as well', (t) => {
    let state = 'pending';
    const { open, turn } = plan(t, { checkRuns: () => [], statuses: () => [{ context: 'ci/build', state, target_url: 'https://example.com/build' }] });
    open(101, { 'a.txt': 'x' });
    assert.match(turn(), /^merged: PR 1 /);
    state = 'failure';
    assert.match(turn(), /late: PR #1 merged before ci\/build: failure https:\/\/example\.com\/build/);
  });

  it('goes in order when what tasks wait for goes round in a circle', (t) => {
    const text = plan(t, { bodies: { 101: 'Depends on: #102.', 102: 'No word on it.' } }).turn({});
    assert.match(text, /^start: #101 [\s\S]*blocked: #102 Task 102, by #101\nblocked: #103 Task 103, by #102\n/);
    assert.match(plan(t, { bodies: { 101: 'Depends on: nothing. Unblocks #102.', 102: 'Depends on: #101.' } }).turn({}), /^start: #101 [\s\S]*blocked: #102 Task 102, by #101\n/);
  });

  it('gives GitHub a moment to list its checks when it has nothing to run itself', (t) => {
    const fresh = plan(t, { policy: { checks: [] }, checkRuns: () => [], commitDate: new Date().toISOString() });
    fresh.open(101, { 'a.txt': 'x' });
    assert.match(fresh.turn(), /^waiting: PR #1 .*is waiting for GitHub's checks to start/m);
    const without = plan(t, { policy: { checks: [] }, checkRuns: () => [] });
    without.open(101, { 'a.txt': 'x' });
    assert.match(without.turn(), /^merged: PR 1 /, 'a repo with no checks on GitHub');
  });

  it('waits for GitHub with a change that nothing here checks', (t) => {
    const { open, turn } = plan(t, { policy: { docsChecks: [] } });
    open(101, { 'notes.md': 'x' });
    assert.match(turn(), /^waiting: PR #1 .*is waiting for gate/m);
  });

  it('says so when the branch ends up holding something else than what was checked', (t) => {
    const { open, turn } = plan(t, { refuse: ({ number }) => { if (number === 2) throw new KitError('GitHub refused it'); } });
    open(101, { 'a.txt': 'x' });
    open(102, { 'b.txt': 'x' });
    open(103, { 'c.txt': 'x' });
    const text = turn();
    assert.match(text, /^merged: PR 1 .*\nnote: integration\/100-saves now holds something other than what the gate checked, [^\n]*$/, 'and nothing more merges');
  });

  it('tries again when GitHub is still working out the last merge', (t) => {
    let refusals = 1;
    const { open, turn } = plan(t, { refuse: ({ number }) => { if (number === 2 && refusals-- > 0) throw Object.assign(new KitError('Base branch was modified'), { status: 405 }); } });
    open(101, { 'a.txt': 'x' });
    open(102, { 'b.txt': 'x' });
    assert.match(turn(), /^merged: PR 1 .*\nmerged: PR 2 .*\nworking:/);
  });

  it('leaves a session at work, a draft and a handover with work left out of it', (t) => {
    const { open, turn, github } = plan(t);
    for (const number of [101, 102, 103, 104]) open(number, { [`${number}.txt`]: 'x' }, { draft: number === 104 });
    assert.match(turn({ working: '101' }), /^merged: PR 2 .*once for #2, #3; .*\nmerged: PR 3 .*\nworking: #101 [\s\S]*waiting: PR #4 .*a draft/);
    const other = plan(t);
    for (const number of [101, 102]) other.open(number, { [`${number}.txt`]: 'x' });
    other.github.state.comments[102] = [{ body: 'Half done.\n\nStatus: handed over', author_association: 'OWNER', created_at: '2026-01-02T00:00:00Z', html_url: '#h' }];
    assert.match(other.turn(), /^start: #102 [\s\S]*again: .*PR #1$/m);
    assert.match(other.turn({ working: '102,103,104' }), /^merged: PR 1 passed the gate \(`node check\.js`; /);
    assert.equal(github.state.calls.filter(({ method }) => method === 'PUT').length, 2);
  });

  it('gates a PR again as soon as its generated files are rebuilt', (t) => {
    const sum = "const fs = require('fs'); fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/all.txt', fs.readdirSync('parts').sort().join() + '\\n')";
    const { open, turn, branch, github, git } = plan(t, { files: { 'sum.js': sum, 'parts/a': '', 'data/all.txt': 'a\n' }, policy: { generated: { paths: ['data/**'], rebuild: 'node sum.js' } } });
    open(101, { 'parts/b': '', 'data/all.txt': 'a,b\n' });
    open(102, { 'parts/c': '', 'data/all.txt': 'a,c\n' });
    const { get } = github;
    github.get = (path) => {
      const found = get(path);
      if (/^\/pulls\/\d+$/.test(path)) found.head.sha = git('ls-remote', 'origin', found.head.ref).split('\t')[0];
      return found;
    };
    assert.match(turn(), /^merged: PR 1 .*\nmerged: PR 2 /);
    assert.equal(branch('data/all.txt'), 'a,b,c');
  });

  it('names a GitHub check that failed after the merge, until a later PR with that merge in it passes', (t) => {
    const says = new Map();
    const { open, turn, pulls } = plan(t, { checkRuns: (sha) => [says.get(sha) ?? running] });
    const beside = open(102, { 'b.txt': 'x' }, { draft: true }, { stale: true });
    const first = open(101, { 'a.txt': 'x' });
    assert.doesNotMatch(turn(), /late:/);
    says.set(first, ended('cancelled'));
    assert.doesNotMatch(turn(), /late:/, 'a cancelled check judged nothing');
    says.set(first, ended('failure'));
    assert.match(turn(), /late: PR #1 merged before gate: failure https:\/\/example\.com\/run/);
    pulls.find(({ head }) => head.sha === beside).draft = false;
    says.set(beside, ended('success'));
    assert.match(turn(), /merged: PR 2 [\s\S]*late: PR #1/, 'the second was built without the first');
    const third = open(103, { 'c.txt': 'x' });
    assert.match(turn(), /merged: PR 3 [\s\S]*late: PR #1/, 'the third has no result yet');
    says.set(third, ended('success'));
    assert.doesNotMatch(turn(), /late:/);
  });

  it('waits for GitHub, and says why, when the policy has nothing to run in its place', (t) => {
    const { open, turn } = plan(t, { policy: { checks: [] } });
    open(101, { 'a.txt': 'x' });
    assert.match(turn(), /^waiting: PR #1 [\s\S]*note: this plan is built fast, but \.agents\/kit\.json has no "checks"/m);
  });

  it('says in the final PR how its steps were checked', (t) => {
    const { open, turn, github } = plan(t);
    open(101, { 'a.txt': 'x' });
    turn();
    assert.match(printed(() => finalPull({ args: ['100'], options: {}, github })).text, /## Testing[\s\S]*Built fast: .*without waiting for GitHub's\.\n\nReviews:/);
  });
});

describe('kit gate in a fast build', () => {
  const run = ({ cwd, github }, number = '1') => printed(() => gate({ cwd, args: [number], options: {}, github }));

  it('reads the speed from the plan of the branch, or else from the repo', (t) => {
    const fast = plan(t);
    fast.open(101, { 'a.txt': 'x' });
    assert.match(run(fast).text, /passes the gate .*without waiting for gate/);
    const usual = plan(t, { fast: false, policy: { buildSpeed: 'fast' } });
    usual.open(101, { 'a.txt': 'x' });
    assert.match(run(usual).text, /passes the gate/);
  });
  it('still waits for a PR that is no step of a build', (t) => {
    const built = plan(t, { policy: { buildSpeed: 'fast' } });
    built.open(101, { 'a.txt': 'x' }, { base: { ref: 'main' } });
    assert.equal(run(built).error.exitCode, 3);
    built.pulls[0].head.ref = BRANCH; // the final PR
    assert.match(run(built).error.message, /waiting for gate|"## Criteria"/);
  });
});
