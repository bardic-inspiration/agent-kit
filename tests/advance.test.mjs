// kit advance: a whole run of a plan, one turn at a time, against a real repo and a GitHub in memory.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { advance } from '../scripts/commands/advance.mjs';
import { finalPull } from '../scripts/commands/plan.mjs';
import { flowBlock } from '../scripts/lib/flow.mjs';
import { description, fakeGitHub, printed, pull, repo, said } from './helpers.mjs';

const BRANCH = 'integration/100-saves';
const base = { ref: BRANCH };

/** Plan #100: 101, then 102 beside 103, then review 104 with two revisions. */
function plan(t, { flow = true, sessions = {}, blockedBy = { 102: [101], 103: [101], 104: [102, 103] }, closed = [], planBody = '', bodies = {}, extra = [], ...more } = {}) {
  const { cwd, git, commit } = repo(t, { '.agents/kit.json': { checks: 'node check.js' }, 'check.js': "require('fs').existsSync('bad.txt') && (console.error('bad.txt is here'), process.exit(1))" });
  git('push', '-q', 'origin', `main:refs/heads/${BRANCH}`);
  const pulls = [];
  const block = { sessions: { 101: {}, 102: { lane: 'data' }, 103: { model: 'opus' }, 104: { type: 'review', revise: 2 }, ...sessions } };
  const titles = { 101: 'Store', 102: 'Import', 103: 'List', 104: 'Review both' };
  const github = fakeGitHub({
    issues: [
      { number: 100, title: 'Saves', body: planBody + (flow ? `\n\n${flowBlock(block)}` : '') },
      ...Object.entries(titles).map(([number, title]) => ({ number: Number(number), title, body: bodies[number] ?? '', state: closed.includes(Number(number)) ? 'closed' : 'open' })),
      ...extra,
    ],
    subIssues: { 100: [101, 102, 103, 104] },
    blockedBy: flow ? blockedBy : {},
    branches: [BRANCH],
    pulls,
    ...more,
  });
  /** Pushes a branch and opens the PR for it. */
  const open = (number, Summary, files = { [`${number}.txt`]: 'x\n' }, { sections, ...fields } = {}) => {
    git('switch', '-q', '-C', `feat/${number}`, 'main');
    const sha = commit(`work ${number}`, files);
    git('push', '-q', '-f', 'origin', `feat/${number}`);
    git('switch', '-q', 'main');
    const old = pulls.find((candidate) => candidate.number === number);
    if (old) return Object.assign(old.head, { sha });
    pulls.push(pull({ number, body: description({ Summary, ...sections }), files: Object.keys(files), base, ...fields, head: { ref: `feat/${number}`, sha, ...fields.head } }));
  };
  const comment = (number, body, at, fields) => (github.state.comments[number] ??= []).push(said(body, { created_at: at, html_url: `https://github.com/owner/repo/issues/${number}#${at}`, ...fields }));
  const turn = (options = {}) => {
    const { text, error } = printed(() => advance({ cwd, args: ['100'], options, github }));
    assert.equal(error, undefined);
    return text;
  };
  return { github, open, comment, turn, pulls, state: (number) => github.state.issues.get(number).state };
}

describe('kit advance', () => {
  it('runs a flow from its first session to the final PR', (t) => {
    const { open, comment, turn, state, github } = plan(t);
    let text = turn();
    assert.match(text, /^start: #101 Store \(build; sonnet, medium\)\n {2}\| kit-role: worker\n {2}\| \n {2}\| Run agent-kit's `next-subissue` skill for sub-issue #101 of plan #100\. The base branch is `integration\/100-saves`/);
    assert.match(text, /If you run out of room before you finish, comment on #101 .*`Status: handed over`/);
    assert.match(text, /blocked: #104 Review both, by #102, #103\nprogress: 0 of 4 done$/);
    assert.match(turn({ working: '101' }), /^working: #101 Store\n/);

    open(1, 'Closes #101');
    text = turn();
    assert.match(text, /^merged: PR 1 passed the gate .*Closed: #101\.\nstart: #102 Import \(build; sonnet, medium\)/);
    assert.match(text, /start: #103 List \(build; opus, medium\)/);

    open(2, 'Closes #102');
    open(3, 'Closes #103');
    text = turn();
    assert.match(text, /^merged: PR 2 .*\nmerged: PR 3 .*\nstart: #104 Review both \(review; opus, medium\)\n {2}\| kit-role: review/);
    assert.match(text, /If you run out of room before you finish, comment on #104 .*`Status: handed over`/);

    comment(104, 'It drops a save.\n\n**Verdict: fix**', '2027-02-01T00:00:00Z');
    text = turn();
    assert.match(text, /^start: #104 Review both \(fix; sonnet, medium\)\n {2}\| kit-role: worker\n {2}\| \n {2}\| Fix the findings in https:\S+#2027-02-01T00:00:00Z, .*`Part of #104` and closes no issue/);
    open(4, 'Part of #104.');
    github.state.comments[104][0].created_at = '2026-12-01T00:00:00Z'; // before the merge that follows
    text = turn();
    assert.match(text, /^merged: PR 4 .*Closed: nothing\.\nstart: #104 Review both \(review; .*[\s\S]*PR #4 fixes it/);

    comment(104, 'Settled.\nVerdict: pass', '2028-01-01T00:00:00Z');
    assert.equal(turn(), 'closed: #104 Review both\nprogress: 4 of 4 done\nfinished: open the final PR with `kit final-pr 100`');
    assert.equal(state(104), 'closed');
    assert.equal(state(100), 'open');
    assert.match(printed(() => finalPull({ args: ['100'], options: {}, github })).text, /\| fixes from #104 \| #4 /);
  });

  it('runs a plan without a flow in order, then reviews it on the plan issue, and reviews the fix', (t) => {
    const { open, comment, turn, state, github } = plan(t, { flow: false, closed: [101, 102, 103] });
    assert.match(turn({ skill: 'generate' }), /^start: #104 .*\n[\s\S]*Run the `generate` skill for sub-issue #104[\s\S]*blocked: #100 Review the build, by #104/);
    open(1, 'Closes #104');
    assert.match(turn(), /merged: PR 1 [\s\S]*start: #100 Review the build \(review; [\s\S]*against plan #100\.[\s\S]*one comment on #100/);
    comment(100, 'Verdict: fix', '2026-12-01T00:00:00Z');
    assert.match(turn(), /start: #100 Review the build \(fix; /);
    open(2, 'Part of #100.');
    assert.match(turn(), /merged: PR 2 [\s\S]*start: #100 Review the build \(review; [\s\S]*PR #2 fixes it: review what that changed and nothing else, [\s\S]*so what you find goes to the owner\./);
    comment(100, 'Verdict: pass', '2028-01-01T00:00:00Z');
    assert.match(turn(), /progress: 5 of 5 done\nfinished: open the final PR/);
    assert.equal(state(100), 'open');
    assert.equal(github.state.issues.get(104).state, 'closed');
  });

  it('puts a failure on the PR once per commit, and calls it stuck after three', (t) => {
    const { open, turn, github, state } = plan(t);
    const bad = (text) => open(1, 'Closes #101', { 'bad.txt': text });
    bad('1');
    assert.match(turn(), /^failed: PR #1 for #101 Store, round 1 of 3\n {2}\| PR 1: `node check.js` failed on the merged result[\s\S]*bad.txt is here/);
    assert.match(turn(), /round 1 of 3/);
    assert.equal(github.state.comments[1].length, 1);
    bad('2');
    assert.match(turn(), /^failed: .*round 2 of 3/);
    bad('3');
    assert.match(turn(), /^stuck: .*round 3 of 3/);
    assert.equal(github.state.comments[1].length, 3);
    open(1, '', { 'good.txt': 'x' });
    assert.match(turn(), /^merged: PR 1 /);
    assert.equal(state(101), 'closed');
  });

  it('goes on with one lane while another is stuck', (t) => {
    const { open, turn } = plan(t, { closed: [101] });
    open(2, 'Closes #102', { 'bad.txt': 'x' });
    open(3, 'Closes #103');
    assert.match(turn(), /^merged: PR 3 [\s\S]*failed: PR #2 for #102[\s\S]*blocked: #104 Review both, by #102\n/);
  });

  it('continues a handover in place of merging it, until someone has pushed since', (t) => {
    const { open, comment, turn, github } = plan(t);
    open(1, 'Closes #101');
    comment(101, 'Half done.\n\nStatus: handed over', '2026-01-02T00:00:00Z');
    assert.match(turn(), /^start: #101 Store [\s\S]*handed over in https:\S+: continue from there, on the branch of PR #1\./);
    github.state.comments[101][0].created_at = '2025-12-31T00:00:00Z';
    assert.match(turn(), /^merged: PR 1 /);
  });

  it('continues a handover that has no PR on the branch it names, in place of starting one', (t) => {
    const { comment, turn } = plan(t);
    assert.match(turn(), /branch from it and open the PR into it/);
    comment(101, '**Branch:** `feat/101`\n\nStatus: handed over', '2026-01-02T00:00:00Z');
    const text = turn();
    assert.match(text, /^start: #101 Store [\s\S]*handed over in https:\S+: continue from there, on the branch it names.* `handover` skill/);
    assert.match(text, /The base branch is `integration\/100-saves`: open the PR into it\. You may push to the earlier session's branch\./);
    assert.doesNotMatch(text, /branch from it|push to a new branch/);
  });

  it('tells a builder, and not a reviewer, that a finished PR needs no handover', (t) => {
    assert.match(plan(t).turn(), /waits only for its checks or its merge is finished: leave that line out/);
    assert.doesNotMatch(plan(t, { closed: [101, 102, 103] }).turn(), /leave that line out/);
  });

  it('closes research once it is answered, and leaves the owner their part', (t) => {
    const { comment, turn, state } = plan(t, { sessions: { 101: { type: 'research' }, 102: { type: 'owner' } } });
    assert.match(turn(), /^start: #101 Store \(research; opus, medium\)[\s\S]*Answer the question in sub-issue #101/);
    comment(101, 'Use JSON.\nStatus: answered', '2026-01-02T00:00:00Z');
    assert.match(turn(), /^closed: #101 Store, answered in https:\S+\nowner: #102 Import\nstart: #103 List/);
    assert.equal(state(102), 'open');
  });

  it('gives findings that ran out of revisions to the owner', (t) => {
    const { comment, turn, open, github } = plan(t, { sessions: { 104: { type: 'review', revise: 0 } }, closed: [101, 102] });
    open(3, 'Closes #103');
    turn();
    comment(104, 'Verdict: fix', '2028-01-01T00:00:00Z');
    assert.match(turn(), /^closed: #104 Review both, with findings left for the owner in https:/);
    assert.match(printed(() => finalPull({ args: ['100'], options: {}, github })).text, /- Findings left open: https:\S+#2028/);
  });

  it('ends on a review: what one finds in the last fix goes to the owner', (t) => {
    const { comment, turn, open } = plan(t, { sessions: { 104: { type: 'review', revise: 1 } }, closed: [101, 102, 103], commitDate: '2026-12-03T00:00:00Z' });
    comment(104, 'Verdict: fix', '2026-12-01T00:00:00Z');
    comment(104, 'Half fixed.\nStatus: handed over', '2026-12-02T00:00:00Z');
    open(4, 'Part of #104.');
    const text = turn();
    assert.match(text, /^merged: PR 4 [\s\S]*start: #104 Review both \(review;[\s\S]*Nothing is fixed after this review/);
    assert.doesNotMatch(text, /handed over in/, "the fixer's handover is not the reviewer's");
    comment(104, 'It broke a link.\nVerdict: fix', '2028-01-01T00:00:00Z');
    assert.match(turn(), /^closed: #104 Review both, with findings left for the owner in https:\S+#2028/);
  });

  it('reviews fixes that became tasks of their own, which the review waited for', (t) => {
    const { comment, turn, pulls, github } = plan(t, { closed: [101, 102, 103] });
    comment(104, 'A hundred findings.\nVerdict: fix', '2026-12-01T00:00:00Z');
    github.state.issues.set(105, { number: 105, title: 'Fix the import', state: 'open', body: 'Part of #100.' });
    github.state.subIssues[100].push(105);
    github.state.blockedBy[104].push(105);
    const plan100 = github.state.issues.get(100);
    plan100.body = plan100.body.replace('"103": {', '"105": {},\n    "103": {');
    assert.match(turn(), /^start: #105 Fix the import \(build;[\s\S]*blocked: #104 Review both, by #105/);
    pulls.push(pull({ number: 8, state: 'closed', merged_at: '2026-12-02T00:00:00Z', body: 'Closes #105', base }));
    Object.assign(github.state.issues.get(105), { state: 'closed', closed_at: '2026-12-02T00:00:10Z' });
    assert.match(turn(), /^start: #104 Review both \(review;[\s\S]*PR #8 fixes it/);
    comment(104, 'Two are left.\nVerdict: fix', '2026-12-03T00:00:00Z');
    assert.match(turn(), /^start: #104 Review both \(fix;/, 'one of two revisions is used');
  });

  it('refuses a fix that would close its review, and names the PR that merged last', (t) => {
    const { open, comment, turn, state } = plan(t, { closed: [101, 102, 103] });
    comment(104, 'Verdict: fix', '2026-12-01T00:00:00Z');
    open(4, 'Fixes #104: settles the findings.');
    assert.match(turn(), /failed: PR #4 for #104 [\s\S]*#104 is a review, and closing it would leave these fixes unreviewed\. Say `Part of #104`/);
    assert.equal(state(104), 'open');

    const again = plan(t, { closed: [101, 102, 103] });
    again.comment(104, 'Verdict: fix', '2026-12-01T00:00:00Z');
    for (const [number, merged_at] of [[12, '2026-12-05T00:00:00Z'], [5, '2026-11-01T00:00:00Z']]) again.pulls.push(pull({ number, state: 'closed', merged_at, body: 'Closes #103', base }));
    again.github.state.issues.get(103).closed_at = '2026-12-05T00:00:10Z';
    assert.match(again.turn(), /PR #12 fixes it/);
  });

  it('merges a finished PR in spite of a handover, and continues it when the gate fails', (t) => {
    const bodies = { 101: '## Acceptance criteria\n- [ ] It saves.\n- [ ] It loads.' };
    const finished = (Criteria, note, files) => {
      const built = plan(t, { bodies });
      built.open(1, 'Closes #101', files, { sections: { Criteria } });
      built.comment(101, `${note}\n\nStatus: handed over`, '2026-01-02T00:00:00Z');
      return built.turn();
    };
    const met = '- Met: it saves. `save.test.js`\n- Met: it loads. `load.test.js`';
    /** The form in the `handover` skill, filled in. */
    const form = ({ criteria = met, run = '`npm test` passed at `abc1234`.', rules = '', left = '', other = ' none.' } = {}) =>
      `**Branch:** \`feat/1\` at \`abc1234\`, into \`${BRANCH}\`. PR #1.\n\n**Last full test run:** ${run}\n\n**Criteria,** every one, in the issue's order:\n${criteria}\n\n**Rules** of the design that the work breaks, or that you haven't checked it against:${rules}\n\n**Left,** in order, starting with the next command:${left}\n\n**Not on the branch:**${other}`;
    assert.match(finished(met, form()), /^merged: PR 1 /);
    assert.match(finished(met, form(), { 'bad.txt': 'x' }), /^start: #101 Store [\s\S]*on the branch of PR #1\. `kit gate` has failed on that PR since/);
    for (const [about, note, criteria = met] of [
      ['only prose', 'Half done: the import path is not written.'],
      ['one criterion not met', form({ criteria: '- Met: it saves.\n- Not met: it loads.' })],
      ['one criterion left out', form({ criteria: '- Met: it saves.' })],
      ['the old form', form({ criteria: `${met}\n- It loads: not met.` })],
      ['no bullet', form({ criteria: `${met}\nNot met: it loads.` })],
      ['a failed run', form({ run: '`npm test` passed at `abc1234`, but `load.test.js` fails now.' })],
      ['a broken rule', form({ rules: '\n- Saves are written twice.' })],
      ['work left', form({ left: '\n1. Write the import.' })],
      ['something the branch does not show', form({ other: ' I suspect the cache.' })],
      ['a PR that is not finished', form(), '- Met: it saves.\n- Not checked: it loads.'],
    ]) assert.match(finished(criteria, note), /^start: #101 Store/, about);
  });

  it('runs a task past the 100 sub-issues GitHub allows, and names a part of the plan in no session', (t) => {
    const { open, turn, state } = plan(t, {
      sessions: { 200: {} },
      blockedBy: { 102: [101], 103: [101], 104: [102, 103, 200] },
      extra: [
        { number: 200, title: 'Task 101', body: 'Part of #100.' },
        { number: 201, title: 'Found on the way', body: 'Part of #100.', author_association: 'OWNER' },
        { number: 202, title: 'From a stranger', body: 'Part of #100.', author_association: 'NONE' },
        { number: 203, title: 'A pull request', body: 'Part of #100.', author_association: 'OWNER', pull_request: {} },
      ],
    });
    open(2, 'Closes #200');
    const text = turn();
    assert.match(text, /^merged: PR 2 .*Closed: #200\.\n[\s\S]*not in the flow: #201 Found on the way\nprogress: 1 of 5 done$/);
    assert.equal(state(200), 'closed');
    assert.doesNotMatch(text, /stranger|A pull request/);
  });

  it('says at the start when a review comes late, and at the end what the plan calls done', (t) => {
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [300 + index, {}]));
    const extra = Object.keys(many).map((number) => ({ number: Number(number), title: 'More', body: 'Part of #100.' }));
    const late = plan(t, { sessions: many, extra, blockedBy: { 104: [101, 102, 103, ...Object.keys(many).map(Number)] } });
    assert.match(late.turn(), /\nnote: #104 is the first review of 12 builds\./);
    const done = plan(t, { planBody: '## Done when\n- [ ] Saves load.\n- [ ] Old saves import.', closed: [101, 102, 103, 104] });
    assert.match(done.turn(), /finished: open the final PR with `kit final-pr 100`, and judge each of the plan's 2 "Done when" lines in it$/);
  });

  it('ignores strangers: a verdict without access, a PR from a fork, and one that names no task', (t) => {
    const { comment, turn, open, pulls } = plan(t, { closed: [101, 102] });
    open(3, 'Closes #103', undefined, { head: { repo: { full_name: 'stranger/repo' } } });
    open(5, 'By the owner.');
    let text = turn();
    assert.match(text, /^start: #103 List/);
    assert.match(text, /left alone: PR #5 /);
    assert.ok(pulls.every((candidate) => candidate.state === 'open'));
    const reviewing = plan(t, { closed: [101, 102, 103] });
    reviewing.comment(104, 'Verdict: pass', '2028-01-01T00:00:00Z', { author_association: 'NONE' });
    assert.match(reviewing.turn(), /^start: #104 Review both \(review;/);
  });

  it('closes a task whose PR already merged, unless someone reopened it', (t) => {
    const merged = pull({ number: 9, state: 'closed', merged_at: '2026-01-01T00:00:00Z', body: 'Closes #101', base });
    const { turn, pulls, github } = plan(t);
    pulls.push(merged);
    assert.match(turn(), /^closed: #101 Store, built by PR #9\n/);
    Object.assign(github.state.issues.get(101), { state: 'open', state_reason: 'reopened' });
    assert.match(turn(), /^start: #101 Store/);
  });

  it('says how to make the branch when there is none', (t) => {
    const { error } = printed(() => advance({ args: ['100'], options: {}, github: fakeGitHub({ issues: [{ number: 100 }] }) }));
    assert.match(error.message, /Make it with `kit branch integration 100 --create`/);
  });
});
