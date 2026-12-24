// The commands that run a build: file the plan, find the next task, gate and merge it, draft the final PR.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { filePlan } from '../scripts/commands/file-plan.mjs';
import { gate } from '../scripts/commands/gate.mjs';
import { closeIssues, finalPull, next } from '../scripts/commands/plan.mjs';
import { dependencies } from '../scripts/lib/plan-issue.mjs';
import { description, fakeGitHub, printed, pull, repo, tempFolder, write } from './helpers.mjs';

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
  function build(t, { policy = {}, change = { 'b.txt': 'two\n' }, onBase = {}, github: extra = {}, fields = {} } = {}) {
    const { cwd, git, commit } = repo(t, { 'a.txt': 'one\n', '.agents/kit.json': { checks: 'node check.js', ...policy }, 'check.js': "require('fs').existsSync('bad.txt') && (console.error('bad.txt is here'), process.exit(1))" });
    git('switch', '-q', '-c', 'feat/thing');
    const sha = commit('work', change);
    git('push', '-q', 'origin', 'feat/thing');
    git('switch', '-q', 'main');
    git('switch', '-q', '-c', 'integration/43-plan');
    if (Object.keys(onBase).length > 0) commit('meanwhile', onBase);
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

  it('refuses a step that does not lead to its task', (t) => {
    const says = (Summary, extra) => build(t, { fields: { body: description({ Summary }) }, github: extra }).run().error?.message ?? 'passed';
    assert.match(says('It works.'), /Name the sub-issue of #43/);
    assert.match(says('Closes #99'), /Name the sub-issue of #43/);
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
