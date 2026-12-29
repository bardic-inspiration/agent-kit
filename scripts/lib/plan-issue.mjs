// A plan as GitHub holds it: a parent issue whose sub-issues are its tasks, in build order.
import { closedIssues } from './description.mjs';

/** The most sub-issues GitHub gives one issue. A plan past it needs a flow, which can list the rest. */
export const SUB_ISSUE_LIMIT = 100;

/** The issues a task's body says it depends on: every number on its "Depends on" line. */
export const dependencies = (body) => {
  const line = /^.*\bdepends on\b:?(.*)$/im.exec(body ?? '')?.[1] ?? '';
  return [...line.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
};

/**
 * The same, for a build that starts a task on the strength of it: none when "Depends on:" says "nothing",
 * else the numbers after it, or undefined when it says neither, in which case nobody knows.
 */
export function statedDependencies(body) {
  const line = /\bdepends on:[*_ \t]*(.*)$/im.exec(body ?? '')?.[1] ?? '';
  if (/^(?:nothing|none|no other task)\b/i.test(line)) return [];
  const numbers = [...line.matchAll(/#(\d+)/g)].map((match) => Number(match[1]));
  return numbers.length > 0 ? numbers : undefined;
}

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

/** A comment the kit keeps up to date: found again by the mark it starts with, and written over. */
export const keptComment = (comments, mark) => comments.find((comment) => comment.body?.startsWith(mark));
export function keepComment(github, number, mark, text, comments = github.list(`/issues/${number}/comments`)) {
  const body = `${mark}\n${text}`;
  const old = keptComment(comments, mark);
  return old ? github.patch(`/issues/comments/${old.id}`, { body }) : github.post(`/issues/${number}/comments`, { body });
}
