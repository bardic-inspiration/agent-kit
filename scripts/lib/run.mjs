// Where the build of a plan stands, read from GitHub alone: closed issues, "blocked by" links, open
// and merged PRs, and the last lines of comments that sessions leave for the next one.
import { namedIssues } from './description.mjs';
import { KitError } from './errors.mjs';
import { flowStates, flowText, resolveFlow, TYPES } from './flow.mjs';
import { parseFlow } from './plan-files.mjs';
import { blockers, dependencies, subIssues } from './plan-issue.mjs';

const isOpen = (issue) => issue.state === 'open';

/** The PRs that are for an issue: they close it or, for a review's fixes, say they are part of it. */
export const pullsFor = (pulls, number) => pulls.filter((pull) => namedIssues(pull.body ?? '').includes(Number(number)));

/** A plan's flow, if its issue holds one, with what GitHub says blocks what, and where each session stands. */
export function planFlow(github, parent, tasks = subIssues(github, parent), plan = github.get(`/issues/${parent}`)) {
  const text = flowText(plan.body);
  if (text === undefined) return null;
  const where = `#${parent}`;
  const block = parseFlow(text, where, { filed: true });
  const keys = Object.keys(block.sessions);
  const missing = keys.filter((key) => !tasks.some((task) => String(task.number) === key));
  if (missing.length > 0) throw new KitError(`The flow in ${where} names ${missing.map((key) => `#${key}`).join(', ')}, which ${missing.length > 1 ? "aren't sub-issues" : "isn't a sub-issue"} of it.`);

  const outside = {};
  const sessions = {};
  for (const key of keys) {
    const found = blockers(github, key);
    const within = found.filter((issue) => issue.here && String(issue.number) in block.sessions);
    outside[key] = found.filter((issue) => !within.includes(issue) && isOpen(issue)).map((issue) => (issue.here ? `#${issue.number}` : issue.html_url));
    sessions[key] = { ...block.sessions[key], ...(within.length > 0 && { needs: within.map((issue) => String(issue.number)) }) };
  }
  const raw = parseFlow(JSON.stringify({ ...block, sessions }), `${where}, with its issues' "blocked by" links,`);
  const resolved = resolveFlow(raw, Object.fromEntries(tasks.map((task) => [task.number, task.title]))).map((session) => ({ ...session, outside: outside[session.key] }));
  return {
    plan,
    raw,
    sessions: resolved,
    states: statesOf(resolved, new Set(tasks.filter((task) => !isOpen(task)).map((task) => String(task.number)))),
    strangers: tasks.filter((task) => isOpen(task) && !(task.number in block.sessions)),
  };
}

function statesOf(sessions, done) {
  const states = flowStates(sessions, done);
  for (const { key, outside } of sessions) if (states[key] === 'ready' && outside.length > 0) states[key] = 'waiting';
  return states;
}

/** What a waiting session waits for. */
export const waitsFor = ({ needs, outside }, states) => [...needs.filter((need) => states[need] !== 'done').map((need) => `#${need}`), ...outside].join(', ');

/** Any plan as sessions. One with no flow is its tasks in order, then one review, reported on the plan itself. */
export function readRun(github, parent, { skill } = {}) {
  const tasks = subIssues(github, parent);
  if (tasks.length === 0) throw new KitError(`#${parent} has no sub-issues.`);
  const plan = github.get(`/issues/${parent}`);
  const flow = planFlow(github, parent, tasks, plan);
  if (flow) return flow;
  const { about, ...agent } = TYPES.build;
  const { about: _, ...reviewer } = TYPES.review;
  const isTask = (number) => tasks.some((task) => task.number === number);
  const sessions = tasks.map((task, index) => ({
    ...agent,
    ...(skill && { skill }),
    key: String(task.number),
    type: 'build',
    title: task.title,
    needs: index > 0 ? [String(tasks[index - 1].number)] : [],
    outside: isOpen(task) ? dependencies(task.body).filter((number) => !isTask(number) && isOpen(github.get(`/issues/${number}`))).map((number) => `#${number}`) : [],
  }));
  sessions.push({ ...reviewer, key: String(parent), type: 'review', title: 'Review the build', needs: [sessions.at(-1).key], outside: [], revise: 1 });
  return { plan, sessions, states: statesOf(sessions, new Set(tasks.filter((task) => !isOpen(task)).map((task) => String(task.number)))), strangers: [] };
}

/** Anyone can comment on a public repo; only people and apps with access to it can move a build along. */
const isTrusted = (comment) => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(comment.author_association) || comment.user?.type === 'Bot';
export const trustedComments = (github, number) => github.list(`/issues/${number}/comments`).filter(isTrusted);

/** The latest comment with a line such as `Verdict: fix`, and what the line says. */
function lastSaid(comments, label, words) {
  const pattern = new RegExp(`^\\W*${label}:\\W*(${words.join('|')})\\W*$`, 'gim');
  return comments
    .map((comment) => ({ url: comment.html_url, at: comment.created_at, said: [...(comment.body ?? '').matchAll(pattern)].at(-1)?.[1].toLowerCase() }))
    .filter(({ said }) => said)
    .at(-1);
}
export const verdictIn = (comments) => lastSaid(comments, 'Verdict', ['pass', 'fix']);
export const statusIn = (comments) => lastSaid(comments, 'Status', ['answered', 'handed over']);

/**
 * What a review needs next: a reviewer, a fix, or nothing. Its comments and the merged PRs that are
 * part of it are the whole record. `left` is the comment whose findings nobody will fix.
 */
export function reviewStands({ revise }, comments, merged) {
  const fixes = merged.toSorted((a, b) => a.merged_at.localeCompare(b.merged_at));
  const verdict = verdictIn(comments);
  if (!verdict) return { next: 'review' };
  const fixedSince = fixes.length > 0 && fixes.at(-1).merged_at > verdict.at;
  const canRevise = fixes.length < revise;
  if (fixedSince) return canRevise ? { next: 'review', verdict, fix: fixes.at(-1) } : { next: 'done' };
  if (verdict.said === 'pass') return { next: 'done' };
  return canRevise ? { next: 'fix', verdict } : { next: 'done', left: verdict };
}
