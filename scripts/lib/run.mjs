// Where the build of a plan stands, read from GitHub alone: closed issues, "blocked by" links, open
// and merged PRs, and the last lines of comments that sessions leave for the next one.
import { namedIssues, partOf } from './description.mjs';
import { KitError } from './errors.mjs';
import { ancestors, atLevel, flowStates, flowText, resolveFlow, TYPES } from './flow.mjs';
import { buildSpeed, parseFlow, reviewLevel } from './plan-files.mjs';
import { blockers, dependencies, statedDependencies, subIssues } from './plan-issue.mjs';

const isOpen = (issue) => issue.state === 'open';

/** The PRs that are for an issue: they close it or, for a review's fixes, say they are part of it. */
export const pullsFor = (pulls, number) => pulls.filter((pull) => namedIssues(pull.body ?? '').includes(Number(number)));

/** The PR for an issue that merged last. GitHub lists the newest first, but by when each was opened. */
export const lastMerged = (merged, number) => pullsFor(merged, number).toSorted((a, b) => a.merged_at.localeCompare(b.merged_at)).at(-1);

/** An issue, or undefined when there is none with that number. */
function findIssue(github, number) {
  try {
    return github.get(`/issues/${number}`);
  } catch (error) {
    if ([404, 410].includes(error.status)) return undefined;
    throw error;
  }
}

/**
 * The tasks of a plan with a flow: its sub-issues and, because GitHub allows 100 of those, any other
 * issue that the flow lists and that says it is part of the plan. `strangers` are part of it by one of
 * those signs, and in no session.
 */
function flowTasks(github, parent, children, sessions) {
  const isPart = (issue) => !issue.pull_request && partOf(issue.body ?? '').includes(Number(parent));
  const isChild = (number) => children.some((task) => task.number === Number(number));
  const openParts = github.list('/issues?state=open').filter((issue) => isPart(issue) && !isChild(issue.number));
  const beyond = Object.keys(sessions).filter((key) => !isChild(key)).map((key) => openParts.find((issue) => String(issue.number) === key) ?? findIssue(github, key));
  return {
    tasks: [...children, ...beyond.filter((issue) => issue && isPart(issue))],
    strangers: [...children, ...openParts.filter(isTrusted)].filter((task) => isOpen(task) && !(task.number in sessions)),
  };
}

/** Every task of a plan, with a flow or without. */
export function planTasks(github, parent) {
  const children = subIssues(github, parent);
  const text = flowText(github.get(`/issues/${parent}`).body);
  return text === undefined ? children : flowTasks(github, parent, children, parseFlow(text, `#${parent}`, { filed: true }).sessions).tasks;
}

/** A plan's flow, if its issue holds one, with what GitHub says blocks what, and where each session stands. `level` is the repo's, for a plan that sets none. */
export function planFlow(github, parent, { level: usual, children = subIssues(github, parent), plan = github.get(`/issues/${parent}`) } = {}) {
  const text = flowText(plan.body);
  if (text === undefined) return null;
  const where = `#${parent}`;
  const block = parseFlow(text, where, { filed: true });
  const keys = Object.keys(block.sessions);
  const { tasks, strangers } = flowTasks(github, parent, children, block.sessions);
  const missing = keys.filter((key) => !tasks.some((task) => String(task.number) === key));
  if (missing.length > 0) throw new KitError(`The flow in ${where} names ${missing.map((key) => `#${key}`).join(', ')}, which ${missing.length > 1 ? "aren't sub-issues of it and don't" : "isn't a sub-issue of it and doesn't"} say "Part of ${where}".`);

  const outside = {};
  const sessions = {};
  for (const key of keys) {
    const found = blockers(github, key);
    const within = found.filter((issue) => issue.here && String(issue.number) in block.sessions);
    outside[key] = found.filter((issue) => !within.includes(issue) && isOpen(issue)).map((issue) => (issue.here ? `#${issue.number}` : issue.html_url));
    sessions[key] = { ...block.sessions[key], ...(within.length > 0 && { needs: within.map((issue) => String(issue.number)) }) };
  }
  const raw = parseFlow(JSON.stringify({ ...block, sessions }), `${where}, with its issues' "blocked by" links,`);
  const level = reviewLevel(plan.body, where, usual);
  const resolved = resolveFlow(raw, Object.fromEntries(tasks.map((task) => [task.number, task.title])), level).map((session) => ({ ...session, outside: outside[session.key], closedAt: tasks.find((task) => String(task.number) === session.key).closed_at }));
  return {
    plan,
    raw,
    level,
    tasks,
    sessions: resolved,
    states: statesOf(resolved, new Set(tasks.filter((task) => !isOpen(task)).map((task) => String(task.number)))),
    strangers,
  };
}

function statesOf(sessions, done) {
  const states = flowStates(sessions, done);
  for (const { key, outside } of sessions) if (states[key] === 'ready' && outside.length > 0) states[key] = 'waiting';
  return states;
}

/** What a waiting session waits for. */
export const waitsFor = ({ needs, outside }, states) => [...needs.filter((need) => states[need] !== 'done').map((need) => `#${need}`), ...outside].join(', ');

/**
 * What each task waits for in a plan with no flow: the one before it. In a fast build it is only what
 * its "Depends on:" line names, so that the rest run side by side, and one that doesn't say waits for
 * all before it. When those lines go round in a circle nothing could start, so the order holds.
 */
function needsInOrder(tasks, speed) {
  const keys = tasks.map((task) => String(task.number));
  const inOrder = keys.map((_, index) => keys.slice(0, index).slice(-1));
  if (speed !== 'fast') return inOrder;
  const needs = tasks.map((task, index) => {
    const stated = statedDependencies(task.body)?.map(String);
    return stated ? keys.filter((key) => key !== keys[index] && stated.includes(key)) : keys.slice(0, index);
  });
  const before = ancestors(Object.fromEntries(keys.map((key, index) => [key, needs[index]])));
  return keys.some((key) => before[key].has(key)) ? inOrder : needs;
}

/** Any plan as sessions. One with no flow is its tasks in order, then one review, reported on the plan itself. `level` and `speed` are the repo's, for a plan that sets none. */
export function readRun(github, parent, { skill, level, speed: usual } = {}) {
  const tasks = subIssues(github, parent);
  if (tasks.length === 0) throw new KitError(`#${parent} has no sub-issues.`);
  const plan = github.get(`/issues/${parent}`);
  const flow = planFlow(github, parent, { level, children: tasks, plan });
  const speed = buildSpeed(plan.body, `#${parent}`, usual);
  if (flow) return { ...flow, speed };
  const { about, ...agent } = TYPES.build;
  const { about: _, ...reviewer } = TYPES.review;
  const isTask = (number) => tasks.some((task) => task.number === number);
  const needs = needsInOrder(tasks, speed);
  const sessions = tasks.map((task, index) => ({
    ...agent,
    ...(skill && { skill }),
    key: String(task.number),
    type: 'build',
    title: task.title,
    closedAt: task.closed_at,
    needs: needs[index],
    outside: isOpen(task) ? dependencies(task.body).filter((number) => !isTask(number) && isOpen(github.get(`/issues/${number}`))).map((number) => `#${number}`) : [],
  }));
  sessions.push({ ...reviewer, ...atLevel(reviewLevel(plan.body, `#${parent}`, level)), key: String(parent), type: 'review', title: 'Review the build', needs: speed === 'fast' ? sessions.map(({ key }) => key) : [sessions.at(-1).key], outside: [] });
  return { plan, speed, tasks, sessions, states: statesOf(sessions, new Set(tasks.filter((task) => !isOpen(task)).map((task) => String(task.number)))), strangers: [] };
}

/** Anyone can comment on a public repo; only people and apps with access to it can move a build along. */
const isTrusted = (comment) => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(comment.author_association) || comment.user?.type === 'Bot';
export const trustedComments = (github, number) => github.list(`/issues/${number}/comments`).filter(isTrusted);

/** Every comment with a line such as `Verdict: fix`, and what the line says. What the kit wrote itself is no session's word. */
function said(comments, label, words) {
  const pattern = new RegExp(`^\\W*${label}:\\W*(${words.join('|')})\\W*$`, 'gim');
  return comments
    .filter((comment) => !comment.body?.startsWith('<!-- kit '))
    .map((comment) => ({ url: comment.html_url, at: comment.created_at, body: comment.body, said: [...(comment.body ?? '').matchAll(pattern)].at(-1)?.[1].toLowerCase() }))
    .filter((comment) => comment.said);
}
export const verdictsIn = (comments) => said(comments, 'Verdict', ['pass', 'fix']);
export const statusIn = (comments) => said(comments, 'Status', ['answered', 'handed over', 'finished']).at(-1);

/**
 * What a review needs next: a reviewer, a fix, or nothing. The record is its comments, the merged PRs
 * that say they are part of it and, when the findings became tasks of their own, the sessions it waits
 * for that were closed after it first reported.
 *
 * Every fix is followed by a review of that fix, because whoever mends one thing can break another,
 * unless the level leaves that out: then `unreviewed` names it. Once a reading is settled the next one
 * starts, as many as the level asks for. `last` marks a review whose findings nobody will fix, `left`
 * is the comment that holds such findings, and `since` is when what comes next became due.
 */
export function reviewStands(session, comments, merged, sessions = []) {
  const { readings, revise, recheck } = session;
  const verdicts = verdictsIn(comments);
  const verdict = verdicts.at(-1);
  if (!verdict) return { next: 'review', made: 0 };
  const made = verdicts.length;
  const before = ancestors(Object.fromEntries(sessions.map(({ key, needs }) => [key, needs])))[session.key] ?? new Set();
  const fixes = [
    ...pullsFor(merged, session.key).map((pull) => ({ at: pull.merged_at, pull })),
    ...sessions.filter(({ key, closedAt }) => before.has(key) && closedAt > verdicts[0].at).map(({ key, closedAt }) => ({ at: closedAt, key, pull: lastMerged(merged, key) })),
  ];
  const wasFixed = (index) => fixes.some(({ at }) => at > verdicts[index].at && !(at >= verdicts[index + 1]?.at));
  // A verdict that follows another with no fix between them is on everything again, not on a fix.
  const whole = [...verdicts.keys()].filter((index) => index === 0 || !wasFixed(index - 1)).slice(0, readings);
  const isLastReading = whole.length === readings;
  const rounds = verdicts.filter(({ said }, index) => index >= whole.at(-1) && said === 'fix' && wasFixed(index)).length;

  const since = fixes.filter(({ at }) => at > verdict.at);
  if (since.length > 0) {
    const names = [...new Set(since.map(({ pull, key }) => (pull ? `PR #${pull.number}` : `#${key}`)))];
    if (!recheck) return { next: 'done', made, unreviewed: names };
    return { next: 'review', made, verdict, since: since.map(({ at }) => at).toSorted().at(-1), fixes: names, last: rounds >= revise && isLastReading };
  }
  if (verdict.said === 'fix' && rounds < revise) return { next: 'fix', made, verdict, since: verdict.at };
  const left = verdict.said === 'fix' ? { left: verdict } : {};
  return isLastReading ? { next: 'done', made, ...left } : { next: 'review', made, since: verdict.at, reading: whole.length + 1, ...left };
}
