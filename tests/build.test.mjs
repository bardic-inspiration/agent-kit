// The commands that run a build: file the plan, find the next task, gate and merge it, draft the final PR.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { filePlan } from '../scripts/commands/file-plan.mjs';
import { gate } from '../scripts/commands/gate.mjs';
import { closeIssues, finalPull, next, notes } from '../scripts/commands/plan.mjs';
import { dependencies } from '../scripts/lib/plan-issue.mjs';
import { recordProblems } from '../scripts/lib/record.mjs';
import { verdictsIn } from '../scripts/lib/run.mjs';
import { description, fakeGitHub, printed, pull, repo, said, tempFolder, write } from './helpers.mjs';

describe('kit file-plan', () => {
  const drafts = {
    'plan.md': '# Game model\n\nFirst #T1, then #T2.',
    'T1.md': '# Add the store\n\nPart of #PLAN. Depends on: none.',
    'T2.md': '# Use the store\n\nPart of #PLAN. Depends on: #T1.\n\nSee docs/api.md#ui and #ui.',
    'T10.md': '# Clean up\n\nPart of #PLAN. Depends on: #T2.',
    'ui/lane.md': '# UI lane\n\nPart of #PLAN.',
    'ui/T11.md': '# Draw it\n\nPart of #ui. Depends on: #T10.',
  };

  it('files, numbers and links everything in order', (t) => {
    const folder = tempFolder(t);
    write(folder, drafts);
    const github = fakeGitHub();
    const { text, error } = printed(() => filePlan({ args: [folder], options: {}, github }));
    assert.equal(error, undefined);
    assert.equal(text, '#100 Game model\n  #101 Add the store\n  #102 Use the store\n  #103 Clean up\n  #104 UI lane\n    #105 Draw it');
    assert.equal(github.state.issues.get(100).body, 'First #101, then #102.');
    assert.equal(github.state.issues.get(102).body, 'Part of #100. Depends on: #101.\n\nSee docs/api.md#ui and #104.');
    assert.deepEqual(github.state.subIssues, { 100: [101, 102, 103, 104], 104: [105] });
  });

  it('continues after a failure without filing anything twice', (t) => {
    const folder = tempFolder(t);
    write(folder, drafts);
    const github = fakeGitHub();
    const { post } = github;
    let left = 3;
    github.post = (...args) => {
      if (left === 0) throw new Error('GitHub is down');
      left -= 1;
      return post(...args);
    };
    assert.match(printed(() => filePlan({ args: [folder], options: {}, github })).error.message, /GitHub is down/);
    github.post = post;
    assert.equal(printed(() => filePlan({ args: [folder], options: {}, github })).error, undefined);
    assert.equal(github.state.issues.size, 6);
    printed(() => filePlan({ args: [folder], options: {}, github }));
    assert.equal(github.state.issues.size, 6);
    assert.deepEqual(github.state.subIssues[100], [101, 102, 103, 104]);
  });

  it('extends an existing plan and leaves its body alone', (t) => {
    const folder = tempFolder(t);
    write(folder, { 'T1.md': '# One more\n\nPart of #PLAN. Depends on: none.' });
    const github = fakeGitHub({ issues: [{ number: 43, title: 'Old plan', body: 'Keep me' }] });
    assert.equal(printed(() => filePlan({ args: [folder], options: { plan: '43' }, github })).error, undefined);
    assert.equal(github.state.issues.get(43).body, 'Keep me');
    assert.equal(github.state.issues.get(100).body, 'Part of #43. Depends on: none.');
  });

  it('files nothing when the drafts are wrong', (t) => {
    const folder = tempFolder(t);
    write(folder, { 'T1.md': '# A\n\nDepends on: #T2.', 'T2.md': '# B\n\nDepends on: #T9.' });
    const github = fakeGitHub();
    const { message } = printed(() => filePlan({ args: [folder], options: {}, github })).error;
    assert.match(message, /T1 depends on T2, which is built later/);
    assert.match(message, /T2 refers to #T9, which has no file/);
    assert.match(message, /There is no plan.md/);
    assert.deepEqual(github.state.calls, []);
  });
});

describe('kit next', () => {
  const issues = [
    { number: 43, title: 'Plan' },
    { number: 50, title: 'Second in number, first in order', state: 'closed' },
    { number: 44, title: 'Next', body: 'Part of #43 (2 of 3). Depends on: #50, #60.' },
    { number: 45, title: 'Last', body: 'Depends on: #44' },
    { number: 60, title: 'Elsewhere' },
  ];

  it('gives the first open sub-issue in the plan order, what blocks it, and its PR', () => {
    const github = fakeGitHub({ issues, subIssues: { 43: [50, 44, 45] }, pulls: [pull({ number: 9, body: 'Closes #44', base: { ref: 'integration/43-plan' } })] });
    const { text } = printed(() => next({ args: ['#43'], github }));
    assert.equal(text, 'next: #44 Next\nblocked by: #60\nopen PR: #9 into integration/43-plan\nprogress: 1 of 3 closed');
  });
  it('says when nothing is left', () => {
    const github = fakeGitHub({ issues, subIssues: { 43: [50] } });
    assert.match(printed(() => next({ args: ['43'], github })).text, /next: none/);
  });
  it('reads dependencies from their own line only', () => {
    assert.deepEqual(dependencies('Part of #1 (2 of 3).\n**Depends on:** #4 and #5\n\nSee #6'), [4, 5]);
    assert.deepEqual(dependencies('Depends on: none.'), []);
  });
});

describe('kit gate', () => {
  /** A real repo with a PR branch pushed to it, and the PR as GitHub would describe it. */
  function build(t, { policy = {}, start = {}, change = { 'b.txt': 'two\n' }, onBase = {}, deleteOnBase, deleteInPull, executable, github: extra = {}, fields = {} } = {}) {
    const { cwd, git, commit } = repo(t, { ...start, 'a.txt': 'one\n', '.agents/kit.json': { checks: 'node check.js', ...policy }, 'check.js': "require('fs').existsSync('bad.txt') && (console.error('bad.txt is here'), process.exit(1))" });
    git('switch', '-q', '-c', 'feat/thing');
    if (deleteInPull) git('rm', '-q', deleteInPull);
    if (executable) {
      write(cwd, change);
      git('add', '-A');
      git('update-index', '--chmod=+x', executable);
      git('config', 'core.fileMode', 'false'); // or the next add would take it back
    }
    const sha = commit('work', change);
    git('push', '-q', 'origin', 'feat/thing');
    git('switch', '-q', 'main');
    git('switch', '-q', '-c', 'integration/43-plan');
    if (deleteOnBase) git('rm', '-q', deleteOnBase);
    if (deleteOnBase || Object.keys(onBase).length > 0) commit('meanwhile', onBase);
    git('push', '-q', 'origin', 'integration/43-plan');
    git('switch', '-q', 'main');
    const github = fakeGitHub({
      issues: [{ number: 12, title: 'Task' }, { number: 43, title: 'Plan' }],
      subIssues: { 43: [12] },
      pulls: [pull({ body: description(), files: Object.keys(change), head: { sha }, base: { ref: 'integration/43-plan' }, ...fields })],
      checkRuns: [{ name: 'gate', status: 'completed', conclusion: 'success' }],
      ...extra,
    });
    return { cwd, git, github, sha, run: (options = {}) => printed(() => gate({ cwd, args: ['7'], options, github })) };
  }
  const merged = (github) => github.state.calls.find((call) => call.method === 'PUT');

  it('merges a passing step by squash, pinned to the commit it checked, and closes its issue', (t) => {
    const { github, sha, git, run } = build(t);
    const { text, error } = run({ merge: true });
    assert.equal(error, undefined);
    assert.match(text, /passed the gate .*merged into integration\/43-plan by squash\. Closed: #12\./);
    assert.deepEqual(merged(github).body, { merge_method: 'squash', sha, commit_title: 'feat: add a thing (#7)', commit_message: description() });
    assert.equal(github.state.issues.get(12).state, 'closed');
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(git('worktree', 'list').split('\n').length, 1);
  });

  it('only checks without --merge', (t) => {
    const { github, run } = build(t);
    assert.match(run().text, /passes the gate \(`node check.js`; 1 on GitHub\)/);
    assert.equal(merged(github), undefined);
  });

  it('checks the merged result, not the branch alone', (t) => {
    const { github, run } = build(t, { onBase: { 'bad.txt': 'x' } });
    const { error } = run({ merge: true });
    assert.match(error.message, /`node check.js` failed on the merged result[\s\S]*bad.txt is here/);
    assert.equal(merged(github), undefined);
  });

  it('reports a conflict', (t) => {
    const { run } = build(t, { change: { 'a.txt': 'mine\n' }, onBase: { 'a.txt': 'theirs\n' } });
    assert.match(run().error.message, /conflicts with integration\/43-plan/);
  });

  it('refuses to merge a PR that a person merges', (t) => {
    const { github, run } = build(t, { fields: { base: { ref: 'main' } } });
    const { error } = run({ merge: true });
    assert.match(error.message, /standalone PR into main, which a person merges/);
    assert.equal(error.exitCode, 2);
    assert.equal(merged(github), undefined);
  });

  it('fails on a red check, and waits for one that is running or has not started', (t) => {
    const red = build(t, { github: { checkRuns: [{ name: 'gate', status: 'completed', conclusion: 'failure', html_url: 'https://example.com' }] } });
    assert.match(red.run().error.message, /failing checks:\n {2}- gate: failure/);
    const running = build(t, { github: { checkRuns: [{ name: 'gate', status: 'in_progress' }] } });
    assert.equal(running.run().error.exitCode, 3);
    const absent = build(t, { policy: { requiredChecks: ['gate'] }, github: { checkRuns: [] } });
    assert.match(absent.run().error.message, /waiting for gate \(not started\)/);
  });

  it('judges each check by its newest run, within its own workflow', (t) => {
    const run = (id, conclusion, fields) => ({ id, name: 'pr', status: 'completed', conclusion, check_suite: { id }, html_url: '', ...fields });
    const workflowRuns = [[1, 'a'], [2, 'a'], [3, 'b'], [4, 'a', 'feat/other']].map(([check_suite_id, workflow_id, head_branch = 'feat/thing']) => ({ check_suite_id, workflow_id, head_branch, event: 'pull_request' }));
    const says = (...checkRuns) => build(t, { github: { checkRuns, workflowRuns } }).run().error?.message ?? 'passed';
    assert.equal(says(run(2, 'success'), run(1, 'failure')), 'passed', 'the description was put right');
    assert.equal(says(run(1, 'cancelled'), run(2, 'success')), 'passed');
    assert.match(says(run(1, 'success'), run(2, 'failure')), /pr: failure/);
    assert.match(says(run(1, 'failure'), run(3, 'success')), /pr: failure/, 'another workflow has a check of the same name');
    assert.match(says(run(1, 'failure'), run(4, 'success')), /pr: failure/, 'another PR has the same commit at its head');
    assert.match(says(run(1, 'failure'), run(2, 'skipped')), /pr: failure/, 'a skipped run judged nothing');
    assert.match(says(run(1, 'failure'), run(2, undefined, { status: 'in_progress' })), /waiting for pr/);
    assert.match(says(run(2, 'success'), run(2, 'failure')), /pr: failure/, 'two jobs of one run share a name');
  });

  it('leaves out its own run when CI ran the same checks on a commit that holds the base', (t) => {
    const policy = { checks: 'node nowhere.js', checksInCI: ['gate'] };
    const behind = build(t, { policy, onBase: { 'c.txt': 'x' } });
    assert.match(behind.run().error.message, /`node nowhere.js` failed/, 'the base has moved on');
    assert.match(build(t, { policy }).run().text, /passes the gate \(nothing here, because `gate` ran the checks on this commit; 1 on GitHub\)/);
    assert.match(build(t, { policy: { ...policy, checksInCI: ['gate', 'more'] } }).run().error.message, /failed/, 'one of them has not passed');
    const other = (more, fields) => build(t, { policy: { checks: 'node check.js', checksInCI: ['gate'], ...more }, ...fields }).run().error?.message ?? 'passed';
    assert.match(other({ docsChecks: 'node links.js' }, { change: { 'docs/a.md': 'x' } }), /`node links.js` failed/, "CI's word covers `checks` alone");
    assert.match(other({ kinds: { step: { checks: 'node step.js' } } }), /`node step.js` failed/);
  });

  describe('with generated files', () => {
    const generated = { paths: ['data/**'], rebuild: 'node sum.js' };
    const sum = "const fs = require('fs'); fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/all.txt', fs.readdirSync('parts').sort().join() + '\\n')";
    const start = { 'sum.js': sum, 'parts/a': '', 'data/all.txt': 'a\n' };
    const change = { 'parts/b': '', 'data/all.txt': 'a,b\n' };
    const onBase = { 'parts/c': '', 'data/all.txt': 'a,c\n' };

    it('rebuilds them when nothing else conflicts, pushes the merge and waits for its checks', (t) => {
      const { run, git, github, sha } = build(t, { start, change, onBase, policy: { generated } });
      assert.match(run().error.message, /conflicts with integration\/43-plan in generated files alone, which `kit gate --merge` rebuilds/);
      assert.equal(git('ls-remote', 'origin', 'feat/thing').split('\t')[0], sha, 'only --merge pushes');
      const { error } = run({ merge: true });
      assert.equal(error.exitCode, 3);
      assert.match(error.message, /rebuilt and pushed as \w+, which waits for its checks/);
      assert.equal(merged(github), undefined);
      git('fetch', '-q', 'origin', 'feat/thing');
      assert.equal(git('show', 'FETCH_HEAD:data/all.txt'), 'a,b,c');
      assert.equal(git('rev-parse', 'FETCH_HEAD^1'), sha);
      github.get('/pulls/7').head.sha = git('rev-parse', 'FETCH_HEAD');
      assert.match(run({ merge: true }).text, /passed the gate/);
    });
    it('rebuilds one that the base deleted', (t) => {
      const { run, git } = build(t, { start, change, deleteOnBase: 'data/all.txt', policy: { generated } });
      assert.match(run({ merge: true }).error.message, /rebuilt and pushed/);
      git('fetch', '-q', 'origin', 'feat/thing');
      assert.equal(git('show', 'FETCH_HEAD:data/all.txt'), 'a,b');
    });
    /** The merge that was pushed, as `git show` has a file of it. */
    const pushed = ({ run, git }) => {
      assert.match(run({ merge: true }).error.message, /rebuilt and pushed/);
      git('fetch', '-q', 'origin', 'feat/thing');
      return { file: (path) => git('show', `FETCH_HEAD:${path}`), paths: git('ls-tree', '-r', '--name-only', 'FETCH_HEAD').split('\n') };
    };
    it('gives the setup and the rebuild a finished merge to work on', (t) => {
      const reads = { 'setup.js': "JSON.parse(require('fs').readFileSync('data/all.json', 'utf8'))", 'sum.js': "const fs = require('fs'); fs.writeFileSync('data/all.json', JSON.stringify(fs.readdirSync('parts').sort()))" };
      const json = (...parts) => ({ 'data/all.json': JSON.stringify(parts) });
      const setup = build(t, { start: { 'parts/a': '', ...reads, ...json('a') }, change: { 'parts/b': '', ...json('a', 'b') }, onBase: { 'parts/c': '', ...json('a', 'c') }, policy: { generated, setup: 'node setup.js' } });
      assert.equal(pushed(setup).file('data/all.json'), '["a","b","c"]');

      const lists = "const { execSync } = require('child_process'); const files = execSync('git ls-files parts data', { encoding: 'utf8' }); require('fs').writeFileSync('data/all.txt', files)";
      const listing = (...parts) => ({ 'data/all.txt': ['data/all.txt', ...parts.map((part) => `parts/${part}`)].join('\n') });
      const tracked = build(t, { start: { 'parts/a': '', 'sum.js': lists, ...listing('a') }, change: { 'parts/b': '', ...listing('a', 'b') }, onBase: { 'parts/c': '', ...listing('a', 'c') }, policy: { generated } });
      assert.equal(pushed(tracked).file('data/all.txt'), 'data/all.txt\nparts/a\nparts/b\nparts/c');
    });
    it('rebuilds with a command that skips what is newer than its sources, as make does', (t) => {
      const ifOld = `const { statSync } = require('fs'); if (statSync('data/all.txt').mtimeMs < statSync('parts/a').mtimeMs) { ${sum} }`;
      assert.equal(pushed(build(t, { start: { ...start, 'sum.js': ifOld }, change, onBase, policy: { generated } })).file('data/all.txt'), 'a,b,c');
    });
    it('lets a side that took the file out of git and ignored it have its way', (t) => {
      const ignored = { '.gitignore': 'data/\n' };
      const onTheBase = build(t, { start, change, onBase: { 'parts/c': '', ...ignored }, deleteOnBase: 'data/all.txt', policy: { generated } });
      assert.equal(pushed(onTheBase).paths.includes('data/all.txt'), false);
      const inThePull = build(t, { start, change: { 'parts/b': '', ...ignored }, deleteInPull: 'data/all.txt', onBase, policy: { generated } });
      assert.equal(pushed(inThePull).paths.includes('data/all.txt'), false);
    });
    it('leaves a file whose kind or permissions differ to a session', (t) => {
      const folder = build(t, { start: { ...start, 'data/z': 'x\n' }, change: { ...change, 'data/z': 'mine\n' }, onBase: { ...onBase, 'data/z/in': '1\n' }, deleteOnBase: 'data/z', policy: { generated } });
      const mode = build(t, { start, change, executable: 'data/all.txt', onBase, policy: { generated } });
      for (const { run, git, sha } of [folder, mode]) {
        assert.match(run({ merge: true }).error.message, /whose name, kind or permissions differ between the two/);
        assert.equal(git('ls-remote', 'origin', 'feat/thing').split('\t')[0], sha);
      }
    });
    it('leaves a conflict in any other file to a session, and pushes nothing', (t) => {
      const { run, git, sha } = build(t, { start, change: { ...change, 'a.txt': 'mine\n' }, onBase: { ...onBase, 'a.txt': 'theirs\n' }, policy: { generated } });
      assert.match(run({ merge: true }).error.message, /conflicts with integration\/43-plan: merge/);
      assert.equal(git('ls-remote', 'origin', 'feat/thing').split('\t')[0], sha);
    });
    it('leaves a file that the rebuild brings up to date from what is there to a session, too', (t) => {
      const update = "const fs = require('fs'); const all = JSON.parse(fs.readFileSync('data/lock.json')); for (const part of fs.readdirSync('parts')) all[part] ??= 'default'; fs.writeFileSync('data/lock.json', JSON.stringify(all))";
      const lock = (value) => ({ 'data/lock.json': JSON.stringify(value) });
      const { run, git, sha } = build(t, { start: { 'sum.js': update, 'parts/a': '', ...lock({ a: 'default' }) }, change: lock({ a: 'pinned' }), onBase: { 'parts/c': '', ...lock({ a: 'default', c: 'default' }) }, policy: { generated } });
      assert.match(run({ merge: true }).error.message, /in data\/lock\.json, which the policy's "rebuild" doesn't write from scratch/);
      assert.equal(git('ls-remote', 'origin', 'feat/thing').split('\t')[0], sha);
    });
    it('says why a push was refused, and waits only when the branch has moved', { skip: process.platform === 'win32' }, (t) => {
      const { run, git } = build(t, { start, change, onBase, policy: { generated } });
      const hook = join(git('remote', 'get-url', 'origin'), 'hooks/update');
      writeFileSync(hook, '#!/bin/sh\necho "protected branch"\nexit 1\n', { mode: 0o755 });
      const { error } = run({ merge: true });
      assert.equal(error.exitCode, 1);
      assert.match(error.message, /the push was refused: [\s\S]*protected branch/);
      assert.equal(git('worktree', 'list').split('\n').length, 1);
    });
    it('leaves a file that the rebuild did not write to a session, because one side would be lost', (t) => {
      const both = { start: { ...start, 'data/by-hand.txt': 'old\n' }, change: { ...change, 'data/by-hand.txt': 'mine\n' }, policy: { generated } };
      for (const base of [{ onBase: { ...onBase, 'data/by-hand.txt': 'theirs\n' } }, { onBase, deleteOnBase: 'data/by-hand.txt' }]) {
        const { run, git, sha } = build(t, { ...both, ...base });
        assert.match(run({ merge: true }).error.message, /conflicts with integration\/43-plan in data\/by-hand\.txt, which the policy's "rebuild" doesn't write from scratch/);
        assert.equal(git('ls-remote', 'origin', 'feat/thing').split('\t')[0], sha);
      }
    });
    it('says so when the rebuild fails', (t) => {
      const { run } = build(t, { start, change, onBase, policy: { generated: { ...generated, rebuild: 'node nowhere.js' } } });
      assert.match(run({ merge: true }).error.message, /in generated files, and `node nowhere.js` failed while rebuilding them/);
    });
  });

  it('wants a verdict on every acceptance criterion, whatever the verdict is', (t) => {
    const body = '## Acceptance criteria\n- [ ] It saves.\n- [x] It loads.\n\n## Out of scope\n- [ ] Not this.';
    const says = (Criteria) => build(t, { github: { issues: [{ number: 12, body }, { number: 43 }] }, fields: { body: description(Criteria && { Criteria }) } }).run().error?.message ?? 'passed';
    assert.match(says(), /"## Criteria" judges 0 of the 2 acceptance criteria of #12/);
    assert.match(says('- Met: it saves.\n- It loads.'), /judges 1 of the 2/);
    assert.equal(says('- Met: it saves. `a.test.js`\n- **Not met:** it loads.'), 'passed');
    assert.equal(says('1. Met: it saves.\n2. Not checked: it loads.'), 'passed');
    assert.match(says('- Met: it saves.\n  - Met: small files.\n  - Met: large files.'), /judges 1 of the 2/, 'details of one answer');
    assert.equal(says('- #12 The task\n  - Met: it saves.\n  - Met: it loads.'), 'passed', 'grouped by task');
    assert.equal(says('  - Met: it saves.\n  - Met: it loads.'), 'passed', 'indented');
  });

  it('refuses a step that does not lead to its task', (t) => {
    const says = (Summary, extra) => build(t, { fields: { body: description({ Summary }) }, github: extra }).run().error?.message ?? 'passed';
    assert.match(says('It works.'), /Name the sub-issue of #43/);
    assert.match(says('Closes #99'), /Name the sub-issue of #43/);
    assert.match(says('Closes #12. Closes #43.'), /#43 is the plan, and only the final PR closes it/);
    assert.match(says('Part of #12.'), /Name the sub-issue of #43/, 'a build must close its issue');
    assert.match(says('Part of #43.'), /Name the sub-issue of #43/, 'a task is still open, so this is no fix of the last review');
    assert.equal(says('Part of #43.', { issues: [{ number: 12, state: 'closed' }, { number: 43 }] }), 'passed');
    const flow = '```json flow\n{"sessions":{"12":{"type":"review"}}}\n```';
    assert.equal(says('Part of #12.', { issues: [{ number: 12 }, { number: 43, body: flow }] }), 'passed');
  });

  it('fails on a poor description before it runs anything', (t) => {
    const { run } = build(t, { fields: { body: 'Closes #12' } });
    assert.match(run().error.message, /Add a "## TL;DR" section/);
  });
});

describe('after a build', () => {
  const steps = [
    pull({ number: 8, title: 'feat: second', state: 'closed', merged_at: '2026-01-02', base: { ref: 'integration/43-plan' }, body: description({ Summary: 'Closes #45', 'For the owner': '- Kept the old layout.' }) }),
    pull({ number: 7, title: 'feat: first', state: 'closed', merged_at: '2026-01-01', base: { ref: 'integration/43-plan' }, body: description({ Summary: 'Closes #44', Decisions: 'Chose JSON.' }) }),
    pull({ number: 6, title: 'feat: dropped', state: 'closed', base: { ref: 'integration/43-plan' }, body: description() }),
  ];
  const github = () =>
    fakeGitHub({
      issues: [{ number: 43 }, { number: 44, state: 'closed' }, { number: 45, state: 'closed' }, { number: 46, title: 'Left out' }],
      subIssues: { 43: [44, 45, 46] },
      pulls: steps,
      branches: ['integration/43-plan', 'integration/430-other'],
    });

  it('drafts the final PR from what the merged PRs recorded', () => {
    const { text, error } = printed(() => finalPull({ args: ['43'], options: {}, github: github() }));
    assert.equal(error, undefined);
    assert.match(text, /^## TL;DR/);
    assert.match(text, /## For the owner[\s\S]*- Not built: #46 Left out\.[\s\S]*\*\*#8 feat: second\*\*\n\n- Kept the old layout\.[\s\S]*## Summary/);
    assert.match(text, /\| #44 \| #7 feat: first \|\n\| #45 \| #8 feat: second \|/);
    assert.match(text, /Closes #43\nCloses #44\nCloses #45\n/);
    assert.doesNotMatch(text, /Closes #46|dropped/);
    assert.match(text, /## Decisions\n\n\*\*#7 feat: first\*\*\n\nChose JSON\./);
  });

  it('gathers what was not met, what the reviews could not check, and the lines the plan calls done', () => {
    const body = description({ Summary: 'Closes #44', Criteria: '- Met: it saves.\n- Not met: it loads old files. None exist.' });
    const github = fakeGitHub({
      issues: [{ number: 43, body: '## Done when\n- [ ] Saves load.\n- [ ] Nothing else changes.' }, { number: 44, state: 'closed' }],
      subIssues: { 43: [44] },
      pulls: [pull({ number: 7, title: 'feat: first', state: 'closed', merged_at: '2026-01-01', base: { ref: 'integration/43-plan' }, body })],
      branches: ['integration/43-plan'],
      comments: { 43: [said('## Findings\nNone.\n\n## Not checked\nHow it prints.\n\n**Verdict: pass**')] },
    });
    const { text } = printed(() => finalPull({ args: ['43'], options: {}, github }));
    assert.match(text, /## For the owner[\s\S]*\*\*#7 feat: first\*\*\n\n- Not met: it loads old files\. None exist\.\n\n## Summary/);
    assert.match(text, /## Criteria\n\n<!--[^>]*-->\n\n- Saves load\.\n- Nothing else changes\.\n\n## Testing/);
    assert.match(text, /Not checked by the reviews:\n\nhttps:\S+\n\nHow it prints\.$/);
    assert.equal(github.state.calls.some(({ method }) => method !== 'GET'), false, 'a short list needs no issue');
  });

  it('puts a long list of calls in one issue, and brings it up to date', () => {
    const calls = (words) => Array.from({ length: 15 }, (_, index) => `- Call ${index} ${words}`).join('\n');
    const pulls = [1, 2, 3].map((day) => pull({ number: day, title: `feat: part ${day}`, state: 'closed', merged_at: `2026-01-0${day}`, base: { ref: 'integration/43-plan' }, body: description({ 'For the owner': calls('x'.repeat(2000)) }) }));
    const github = fakeGitHub({ issues: [{ number: 43 }, { number: 12, state: 'closed' }], subIssues: { 43: [12] }, pulls, branches: ['integration/43-plan'] });
    const draft = () => printed(() => finalPull({ args: ['43'], options: {}, github })).text;
    const text = draft();
    assert.match(text, /## For the owner\n\n<!-- At most 20 calls [\s\S]*All 45 calls, by PR: #100\n\n## Summary/);
    assert.doesNotMatch(text, /Call 1 /);
    const whole = () => [github.state.issues.get(100), ...(github.state.comments[100] ?? [])].map(({ body }) => body);
    assert.ok(whole().length > 1 && whole().every((body) => body.length < 65_536));
    for (const day of [1, 2, 3]) assert.equal(whole().filter((body) => body.includes(`**#${day} feat: part ${day}**`)).length, 1);
    const before = whole().length;
    pulls[2].body = description({ 'For the owner': calls('changed') });
    draft();
    assert.equal(github.state.issues.has(101), false);
    assert.equal(whole().length, before);
    assert.match(whole().join(), /Call 3 changed/);
    for (const { body } of pulls) assert.equal(whole().filter((text) => text.includes(body.slice(-200))).length <= 1, true);
    for (const day of [1, 2, 3]) assert.equal(whole().filter((text) => text.includes(`**#${day} feat: part ${day}**`)).length, 1, 'nothing old is left behind');
    for (const one of pulls) one.body = description({ 'For the owner': '- One call.' });
    assert.match(draft(), /All 3 calls, by PR: #100/, 'a list that is short again stays where the last one was');
    assert.doesNotMatch(whole().join(), /Call \d/);
  });

  it('counts the lines a build changes, with generated files apart', (t) => {
    const { cwd, git, commit } = repo(t, { '.agents/kit.json': { generated: { paths: ['data/**'] } } });
    git('switch', '-q', '-c', 'integration/43-plan');
    commit('work', { 'a.js': '1\n2\n', 'data/b.txt': '1\n2\n3\n' });
    git('push', '-q', 'origin', 'integration/43-plan');
    assert.match(printed(() => finalPull({ cwd, args: ['43'], options: {}, github: github() })).text, /Lines changed: 2, and 3 in generated files\./);
  });

  it('wants a verdict on each "Done when" line of the plan in the final PR', () => {
    const github = fakeGitHub({ issues: [{ number: 43, body: '## Done when\n- [ ] Saves load.' }] });
    const says = (parts) => recordProblems(github, { head: 'integration/43-plan', base: 'main', body: description(parts) }, { name: 'final' }).join();
    assert.match(says({}), /judges 0 of the 1 "Done when" lines of #43/);
    assert.equal(says({ Criteria: '- Not met: saves load.' }), '');
  });

  it('keeps an orchestrator\'s notes in one comment, which no script takes for a verdict', (t) => {
    const folder = tempFolder(t);
    const github = fakeGitHub({ issues: [{ number: 43 }] });
    const run = (options = {}) => printed(() => notes({ cwd: folder, args: ['43'], options, github }));
    assert.equal(run().text, '#43 has no notes yet.');
    write(folder, { 'notes.md': 'Lane A waits.\n\nVerdict: pass', 'empty.md': '\n' });
    assert.match(run({ write: 'notes.md' }).text, /^Notes kept in https:/);
    write(folder, { 'notes.md': 'Lane A is done.\n\nVerdict: pass' });
    run({ write: 'notes.md' });
    assert.equal(github.state.comments[43].length, 1);
    assert.match(run().text, /\n\nLane A is done\./);
    assert.match(run({ write: 'empty.md' }).error.message, /old ones stay/);
    assert.deepEqual(verdictsIn(github.state.comments[43]), []);
  });

  it('closes the issues of a merged PR, and refuses for one that did not merge', () => {
    const open = fakeGitHub({ issues: [{ number: 12 }], pulls: [pull({ merged: true, body: 'Closes #12' })] });
    assert.equal(printed(() => closeIssues({ args: ['7'], github: open })).text, 'Closed #12.');
    const unmerged = fakeGitHub({ issues: [{ number: 12 }], pulls: [pull({ body: 'Closes #12' })] });
    assert.match(printed(() => closeIssues({ args: ['7'], github: unmerged })).error.message, /hasn't merged/);
  });
});

it('filed.json sits beside the drafts', (t) => {
  const folder = tempFolder(t);
  write(folder, { 'plan.md': '# P\n\nx', 'T1.md': '# A\n\nDepends on: none.' });
  printed(() => filePlan({ args: [folder], options: { 'dry-run': true }, github: fakeGitHub() }));
  assert.equal(existsSync(join(folder, 'filed.json')), false);
  printed(() => filePlan({ args: [folder], options: {}, github: fakeGitHub() }));
  assert.equal(JSON.parse(readFileSync(join(folder, 'filed.json'), 'utf8')).T1.number, 101);
});
