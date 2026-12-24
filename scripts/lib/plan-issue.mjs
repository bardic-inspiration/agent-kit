// A plan as GitHub holds it: a parent issue whose sub-issues are its tasks, in build order.
import { closedIssues } from './description.mjs';
import { KitError } from './errors.mjs';
import { flowStates, flowText, resolveFlow } from './flow.mjs';
import { parseFlow } from './plan-files.mjs';

/** The issues a task's body says it depends on: every number on its "Depends on" line. */
export const dependencies = (body) => {
  const line = /^.*\bdepends on\b:?(.*)$/im.exec(body ?? '')?.[1] ?? '';
  return [...line.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
};

export const subIssues = (github, parent) => github.list(`/issues/${parent}/sub_issues`);

/** The open PRs that say they close an issue. */
export const pullsFor = (pulls, number) => pulls.filter((pull) => closedIssues(pull.body ?? '').includes(number));

/**
 * A plan's flow, if its issue holds one, and where each session stands. A session is done when its
 * sub-issue is closed, so the plan needs no other record of a run.
 */
export function planFlow(github, parent, tasks = subIssues(github, parent)) {
  const plan = github.get(`/issues/${parent}`);
  const text = flowText(plan.body);
  if (text === undefined) return null;
  const raw = parseFlow(text, `#${parent}`);
  const missing = Object.keys(raw.sessions).filter((key) => !tasks.some((task) => String(task.number) === key));
  if (missing.length > 0) throw new KitError(`The flow in #${parent} names ${missing.map((key) => `#${key}`).join(', ')}, which ${missing.length > 1 ? "aren't sub-issues" : "isn't a sub-issue"} of it.`);
  const sessions = resolveFlow(raw, Object.fromEntries(tasks.map((task) => [task.number, task.title])));
  const states = flowStates(sessions, new Set(tasks.filter((task) => task.state === 'closed').map((task) => String(task.number))));
  return { plan, raw, sessions, states, outside: tasks.filter((task) => !(task.number in raw.sessions)) };
}

/** Closes the issues a merged PR names. GitHub does this only for merges into the default branch. */
export function closeLinkedIssues(github, pull) {
  const closed = [];
  for (const number of closedIssues(pull.body)) {
    if (github.get(`/issues/${number}`).state !== 'open') continue;
    github.patch(`/issues/${number}`, { state: 'closed', state_reason: 'completed' });
    closed.push(number);
  }
  return closed;
}
