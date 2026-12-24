// A plan as GitHub holds it: a parent issue whose sub-issues are its tasks, in build order.
import { closedIssues } from './description.mjs';

/** The issues a task's body says it depends on: every number on its "Depends on" line. */
export const dependencies = (body) => {
  const line = /^.*\bdepends on\b:?(.*)$/im.exec(body ?? '')?.[1] ?? '';
  return [...line.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
};

export const subIssues = (github, parent) => github.list(`/issues/${parent}/sub_issues`);

/** What GitHub says an issue is blocked by. `here` is false for an issue of another repo. */
export const blockers = (github, number) =>
  github.list(`/issues/${number}/dependencies/blocked_by`).map((issue) => ({ ...issue, here: !issue.repository_url || issue.repository_url.toLowerCase().endsWith(`/repos/${github.slug.toLowerCase()}`) }));

export const closeIssue = (github, number) => github.patch(`/issues/${number}`, { state: 'closed', state_reason: 'completed' });

/** Closes the issues a merged PR names. GitHub does this only for merges into the default branch. */
export function closeLinkedIssues(github, pull) {
  const closed = [];
  for (const number of closedIssues(pull.body)) {
    if (github.get(`/issues/${number}`).state !== 'open') continue;
    closeIssue(github, number);
    closed.push(number);
  }
  return closed;
}
