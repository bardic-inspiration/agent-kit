// Flows: the rules they follow, how they are filed, what is ready to start, and the page that draws them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { filePlan } from '../scripts/commands/file-plan.mjs';
import { flow, flowPage } from '../scripts/commands/flow.mjs';
import { next } from '../scripts/commands/plan.mjs';
import { flowBlock, flowProblems, flowStates, flowText, resolveFlow } from '../scripts/lib/flow.mjs';
import { fakeGitHub, printed, pull, tempFolder, write } from './helpers.mjs';

/** One foundation, two lanes, and a review where they meet. */
const lanes = () => ({
  sessions: {
    T1: { title: 'Store' },
    T2: { needs: 'T1', lane: 'data', model: 'opus' },
    T3: { needs: ['T1'], lane: 'interface' },
    T4: { type: 'review', needs: ['T1', 'T2', 'T3'], revise: 2 },
  },
});
const drafts = () => ({
  'plan.md': '# Saves\n\nStart with #T1.',
  'T1.md': '# Add the store\n\nPart of #PLAN.',
  'T2.md': '# Import saves\n\nPart of #PLAN.',
  'T3.md': '# Draw the list\n\nPart of #PLAN.',
  'T4.md': '# Review both\n\nPart of #PLAN.',
  'flow.json': lanes(),
});
/** Files the drafts above in a GitHub of their own: the plan is #100, and T1 to T4 are #101 to #104. */
function filed(t, options) {
  const folder = tempFolder(t);
  write(folder, drafts());
  const github = fakeGitHub(options);
  assert.equal(printed(() => filePlan({ args: [folder], options: {}, github })).error, undefined);
  return { github, close: (...numbers) => numbers.forEach((number) => github.patch(`/issues/${number}`, { state: 'closed' })) };
}

describe('a flow', () => {
  it('fills in the agent for each type, and lets a session change it', () => {
    assert.deepEqual(flowProblems(lanes()), []);
    const [store, data, , review] = resolveFlow(lanes());
    assert.deepEqual([store.type, store.model, store.effort, store.skill], ['build', 'sonnet', 'medium', 'next-subissue']);
    assert.deepEqual([data.model, data.effort], ['opus', 'medium']);
    assert.deepEqual([review.model, review.skill, review.revise], ['opus', 'review-build', 2]);
  });
  it('puts sessions that can run together in the same step, and draws no line twice', () => {
    const sessions = resolveFlow(lanes());
    assert.deepEqual(sessions.map(({ step }) => step), [1, 2, 2, 3]);
    assert.deepEqual(sessions[3].direct, ['T2', 'T3']);
  });
  it('splits when a session is done and converges when all are', () => {
    const states = (...done) => Object.values(flowStates(resolveFlow(lanes()), new Set(done)));
    assert.deepEqual(states(), ['ready', 'waiting', 'waiting', 'waiting']);
    assert.deepEqual(states('T1'), ['done', 'ready', 'ready', 'waiting']);
    assert.deepEqual(states('T1', 'T3'), ['done', 'ready', 'done', 'waiting']);
    assert.deepEqual(states('T1', 'T2', 'T3'), ['done', 'done', 'done', 'ready']);
  });

  const end = { type: 'review', needs: 'T1' };
  for (const [about, raw, expected] of [
    ['nothing in it', {}, /needs "sessions"/],
    ['a list for its sessions', { sessions: [] }, /needs "sessions"/],
    ['a session that is null', { sessions: { T1: null, T2: end } }, /T1 must be an object/],
    ['a key it does not know', { sessions: { T1: { need: 'T0' }, T2: end } }, /unknown key "need"/],
    ['a type it does not know', { sessions: { T1: { type: 'toString' }, T2: end } }, /type "toString"; use one of build, review/],
    ['a need that is missing', { sessions: { T1: { needs: 'T9' }, T2: end } }, /T1 needs T9, which isn't in the flow/],
    ['needs of the wrong kind', { sessions: { T1: { needs: 7 }, T2: end } }, /T1: "needs" must be/],
    ['a circle', { sessions: { T1: { needs: 'T2' }, T2: end } }, /T1, T2 wait for each other.*"revise"/],
    ['a session that needs itself', { sessions: { T1: { needs: 'T1' }, T2: end } }, /T1 wait for each other/],
    ['two ends', { sessions: { T1: {}, T2: end, T3: {} } }, /ends in T2 \(review\), T3 \(build\)/],
    ['no review at the end', { sessions: { T1: {} } }, /ends in one review.*T1 \(build\)/],
    ['a review of nothing', { sessions: { T1: { type: 'review' } } }, /nothing to review/],
    ['a model version', { sessions: { T1: { model: 'opus-9' }, T2: end } }, /model family/],
    ['a revision outside a review', { sessions: { T1: { revise: 1 }, T2: end } }, /only a review/],
    ['revisions without a limit', { sessions: { T1: {}, T2: { ...end, revise: 9 } } }, /from 0 to 3/],
    ['an agent for the owner', { sessions: { T1: { type: 'owner', model: 'opus' }, T2: end } }, /takes no model/],
  ]) {
    it(`is refused with ${about}`, () => assert.match(flowProblems(raw).join('\n'), expected));
  }
});

describe('kit file-plan with a flow', () => {
  it('puts the flow in the plan issue by number, and its needs in "blocked by" links', (t) => {
    const { github } = filed(t);
    const { body } = github.state.issues.get(100);
    assert.match(body, /^Start with #101\.\n\n## Flow\n\n```json flow\n/);
    assert.deepEqual(JSON.parse(flowText(body)), {
      sessions: { 101: {}, 102: { lane: 'data', model: 'opus' }, 103: { lane: 'interface' }, 104: { type: 'review', revise: 2 } },
    });
    assert.deepEqual(github.state.blockedBy, { 102: [101], 103: [101], 104: [101, 102, 103] });
    assert.deepEqual(github.state.subIssues, { 100: [101, 102, 103, 104] });
  });
  it('links nothing twice when it runs again', (t) => {
    const folder = tempFolder(t);
    write(folder, drafts());
    const github = fakeGitHub();
    for (let run = 0; run < 2; run += 1) assert.equal(printed(() => filePlan({ args: [folder], options: {}, github })).error, undefined);
    assert.deepEqual(github.state.blockedBy[104], [101, 102, 103]);
  });
  it('files nothing when the flow and the drafts disagree', (t) => {
    const folder = tempFolder(t);
    const { 'T3.md': _, ...rest } = drafts();
    write(folder, { ...rest, 'T2.md': '# Import\n\nPart of #PLAN. Depends on: #T1.', 'T5.md': '# Extra\n\nPart of #PLAN.', 'ui/lane.md': '# UI\n\nPart of #PLAN.', 'ui/T6.md': '# Draw' });
    const github = fakeGitHub();
    const { message } = printed(() => filePlan({ args: [folder], options: {}, github })).error;
    assert.match(message, /flow\.json has T3, which has no file/);
    assert.match(message, /T5 isn't in flow\.json/);
    assert.match(message, /T2 has a "Depends on" line/);
    assert.match(message, /ui\/ is a lane folder/);
    assert.deepEqual(github.state.calls, []);
  });
  it('leaves the flow of an existing plan to its issue', (t) => {
    const folder = tempFolder(t);
    write(folder, drafts());
    assert.match(printed(() => filePlan({ args: [folder], options: { plan: '43' }, github: fakeGitHub() })).error.message, /add the new sessions there/);
  });
});

describe('kit next on a plan with a flow', () => {
  const ask = (github) => printed(() => next({ args: ['100'], github }));

  it('lists all that can start, with its agent and PR, and what the rest wait for', (t) => {
    const { github, close } = filed(t, { pulls: [pull({ number: 9, body: 'Closes #103', base: { ref: 'integration/100-saves' } })] });
    close(101);
    assert.equal(
      ask(github).text,
      [
        'ready: #102 Import saves (build; lane data; opus, medium, next-subissue)',
        'ready: #103 Draw the list (build; lane interface; sonnet, medium, next-subissue), open PR: #9 into integration/100-saves',
        'waiting: #104 Review both, for #102, #103',
        'progress: 1 of 4 closed',
      ].join('\n'),
    );
    close(102, 103);
    assert.match(ask(github).text, /^ready: #104 Review both \(review; opus, medium, review-build; revise 2\)\nprogress: 3 of 4 closed$/);
    close(104);
    assert.equal(ask(github).text, 'next: none\nprogress: all 4 closed');
  });
  it('names a sub-issue the flow leaves out, and refuses a flow that names a stranger', (t) => {
    const { github } = filed(t);
    github.state.issues.set(200, { number: 200, title: 'Late idea', state: 'open', body: '' });
    github.state.subIssues[100].push(200);
    assert.match(ask(github).text, /not in the flow: #200 Late idea/);
    github.state.subIssues[100].splice(1, 1);
    assert.match(ask(github).error.message, /names #102, which isn't a sub-issue/);
  });
  it('follows "blocked by" as it is changed on GitHub, and waits for issues outside the plan', (t) => {
    const { github, close } = filed(t);
    github.state.issues.set(300, { number: 300, title: 'Elsewhere', state: 'open' });
    github.state.blockedBy[101] = [300];
    assert.match(ask(github).text, /^waiting: #101 Add the store, for #300\n/);
    close(300);
    assert.match(ask(github).text, /^ready: #101/);
    github.state.blockedBy[101] = [104];
    assert.match(ask(github).error.message, /wait for each other/);
  });
  it('refuses needs written into a filed flow, where nothing would follow them', (t) => {
    const { github } = filed(t);
    const plan = github.state.issues.get(100);
    plan.body = plan.body.replace('"lane": "data"', '"lane": "data", "needs": "101"');
    assert.match(ask(github).error.message, /102: a filed flow has no "needs"\. Set "blocked by" on issue #102/);
  });
  it('reads a body edited on GitHub, and says where broken JSON is', (t) => {
    const { github } = filed(t);
    const plan = github.state.issues.get(100);
    plan.body = plan.body.replaceAll('\n', '\r\n');
    assert.match(ask(github).text, /ready: #101/);
    plan.body = '```json flow\n{ "sessions": \n```';
    assert.match(ask(github).error.message, /The flow in #100 is not valid JSON/);
  });
});

describe('kit flow', () => {
  /** The data a page was written with. */
  const dataIn = (page) => JSON.parse(/^const data = (.*);$/m.exec(page)[1]);

  it('draws a sketch before its tasks are written, and prefers the titles of those that are', (t) => {
    const folder = tempFolder(t);
    write(folder, { 'flow.json': lanes() });
    const { text, error } = printed(() => flow({ cwd: folder, args: ['.'], options: {} }));
    assert.equal(error, undefined);
    assert.match(text, /^Step 1\n {2}T1 Store \(build; .*\nStep 2\n {2}T2 .*\n {2}T3 .*\nStep 3\n {2}T4 .*after T1, T2, T3/);
    write(folder, drafts());
    assert.match(printed(() => flow({ cwd: folder, args: ['.'], options: {} })).text, /T1 Add the store/);
    const page = readFileSync(join(folder, 'flow.html'), 'utf8');
    assert.equal(dataIn(page).name, 'Saves');
    assert.doesNotMatch(page, /<(script|link|img)[^>]+(src|href)=/, 'the page loads something from elsewhere');
  });
  it('draws a filed plan with where each session stands', (t) => {
    const { github, close } = filed(t);
    close(101);
    const out = join(tempFolder(t), 'plan.html');
    assert.equal(printed(() => flow({ cwd: '.', args: ['#100'], options: { out }, github })).error, undefined);
    const { issues, titles } = dataIn(readFileSync(out, 'utf8'));
    assert.deepEqual(Object.values(issues).map(({ state }) => state), ['done', 'ready', 'ready', 'waiting']);
    assert.equal(issues[102].url, 'https://github.com/owner/repo/issues/102');
    assert.equal(titles[102], 'Import saves');
  });
  it('says what is wrong, and that a plan without a flow has none', (t) => {
    const folder = tempFolder(t);
    write(folder, { 'flow.json': { sessions: { T1: {} } } });
    assert.match(printed(() => flow({ cwd: folder, args: ['.'], options: {} })).error.message, /ends in one review/);
    assert.match(printed(() => flow({ cwd: folder, args: ['nowhere'], options: {} })).error.message, /There is no flow\.json/);
    const github = fakeGitHub({ issues: [{ number: 43, title: 'Plan' }] });
    assert.match(printed(() => flow({ cwd: folder, args: ['43'], options: {}, github })).error.message, /#43 has no flow/);
  });
  it('keeps a title from ending the script early', () => {
    const raw = { name: '</script><b>$& ', sessions: lanes().sessions };
    const page = flowPage({ name: raw.name, raw, titles: {} });
    assert.equal(page.match(/<\/script>/g).length, 2);
    assert.equal(dataIn(page).name, raw.name);
  });
  it('round-trips through an issue body', () => assert.deepEqual(JSON.parse(flowText(`Goal.\n\n${flowBlock(lanes())}\n\nMore.`)), lanes()));
});
