import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadPolicy } from '../lib/policy.mjs';
import { checklist, DONE_WHEN, judgedIn, namedIssues, sectionText } from '../lib/description.mjs';
import { KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { matchesAny } from '../lib/globs.mjs';
import { agentOf } from '../lib/flow.mjs';
import { closeLinkedIssues, dependencies, keepComment, keptComment, subIssues } from '../lib/plan-issue.mjs';
import { readPull } from '../lib/pull-request.mjs';
import { planFlow, pullsFor, readRun, reviewStands, trustedComments, verdictsIn, waitsFor } from '../lib/run.mjs';
import { gitIn } from '../lib/shell.mjs';

export const issueNumber = (args, usage) => {
  const number = /^#?(\d+)$/.exec(args[0] ?? '')?.[1];
  if (!number) throw new KitError(`Usage: ${usage}`, 2);
  return Number(number);
};

/** Every session of a flow that can start now, who runs it and the open PR for it, then what the rest wait for. */
function nextInFlow({ sessions, states, strangers }, github) {
  const pulls = github.list('/pulls?state=open');
  for (const session of sessions.filter(({ key }) => states[key] === 'ready')) {
    const about = [session.type, session.lane && `lane ${session.lane}`, agentOf(session), session.level && `${session.level} level, revise ${session.revise}`].filter(Boolean).join('; ');
    const open = pullsFor(pulls, Number(session.key)).map((pull) => `#${pull.number} into ${pull.base.ref}`).join(', ');
    console.log(`ready: #${session.key} ${session.title} (${about})${open ? `, open PR: ${open}` : ''}`);
  }
  for (const session of sessions.filter(({ key }) => states[key] === 'waiting')) console.log(`waiting: #${session.key} ${session.title}, for ${waitsFor(session, states)}`);
  for (const task of strangers) console.log(`not in the flow: #${task.number} ${task.title}`);
  const done = sessions.filter(({ key }) => states[key] === 'done').length;
  console.log(done === sessions.length ? `next: none\nprogress: all ${done} closed` : `progress: ${done} of ${sessions.length} closed`);
}

/** The next open sub-issue of a plan, what blocks it, and the open PR that already builds it, if any. */
export function next({ cwd, args, github = connect(cwd) }) {
  const parent = issueNumber(args, 'kit next <plan issue>');
  const tasks = subIssues(github, parent);
  if (tasks.length === 0) throw new KitError(`#${parent} has no sub-issues.`);
  const flow = planFlow(github, parent, { level: loadPolicy(cwd).reviewLevel, children: tasks });
  if (flow) return nextInFlow(flow, github);
  const done = tasks.filter((task) => task.state === 'closed').length;
  const task = tasks.find((candidate) => candidate.state === 'open');
  if (!task) return console.log(`next: none\nprogress: all ${tasks.length} closed`);

  const blockers = dependencies(task.body).filter((number) => (tasks.find((other) => other.number === number) ?? github.get(`/issues/${number}`)).state === 'open');
  const pulls = pullsFor(github.list('/pulls?state=open'), task.number);
  console.log(`next: #${task.number} ${task.title}`);
  console.log(`blocked by: ${blockers.map((number) => `#${number}`).join(', ') || 'nothing'}`);
  console.log(`open PR: ${pulls.map((pull) => `#${pull.number} into ${pull.base.ref}`).join(', ') || 'none'}`);
  console.log(`progress: ${done} of ${tasks.length} closed`);
}

export function closeIssues({ cwd, args, github = connect(cwd) }) {
  const pull = readPull(github, issueNumber(args, 'kit close-issues <pr>'));
  if (!pull.merged) throw new KitError(`PR ${pull.number} hasn't merged, so its issues stay open.`);
  const closed = closeLinkedIssues(github, pull);
  console.log(closed.length > 0 ? `Closed ${closed.map((number) => `#${number}`).join(', ')}.` : 'No open issue to close.');
}

/** The branch that builds a plan, found by its name. */
export function integrationBranch(github, parent) {
  const refs = github.get(`/git/matching-refs/heads/integration/${parent}-`).map((ref) => ref.ref.replace('refs/heads/', ''));
  if (refs.length !== 1) {
    throw new KitError(`${refs.length === 0 ? 'No branch' : 'More than one branch'} is named integration/${parent}-*${refs.length ? `: ${refs.join(', ')}` : ''}. ${refs.length ? 'Pass' : `Make it with \`kit branch integration ${parent} --create\`, or pass`} --branch <name>.`);
  }
  return refs[0];
}

/** The most calls a final PR carries itself. More than that isn't read on a phone, so the whole list goes to an issue. */
const MAX_CALLS = 20;
const OWNER_LABEL = 'owner-calls';
/** GitHub allows 65,536 characters in an issue or a comment. */
const MAX_BODY = 60_000;

/** How many items a section holds: its list items, or one if it is prose. */
const items = (text) => Math.max(1, [...text.matchAll(/^(?:[-*]|\d+\.) /gm)].length);

const partMark = (plan, part) => `<!-- kit ${OWNER_LABEL} ${plan.number} part ${part} -->`;
const callsIssue = (github, plan) => github.list(`/issues?state=all&labels=${OWNER_LABEL}`).find((issue) => issue.body?.startsWith(partMark(plan, 1)));

/** Files every call for the owner as one issue, by PR, or brings that issue up to date. What doesn't fit its body goes in comments. */
function fileCalls(github, plan, entries) {
  const mark = (part) => partMark(plan, part);
  const parts = [`Every call that the PRs of #${plan.number} left for the owner, and every criterion they didn't meet or check. The final PR holds those most worth reversing.`];
  for (const entry of entries) {
    if (parts.at(-1).length + entry.length > MAX_BODY) parts.push(entry);
    else parts[parts.length - 1] += `\n\n${entry}`;
  }
  const old = callsIssue(github, plan);
  const body = `${mark(1)}\n${parts[0]}`;
  const issue = old ? github.patch(`/issues/${old.number}`, { body }) : github.post('/issues', { title: `For the owner: every call of plan #${plan.number}`, body, labels: [OWNER_LABEL] });
  const comments = github.list(`/issues/${issue.number}/comments`);
  // A list that has shrunk since would otherwise leave its old end behind.
  while (keptComment(comments, mark(parts.length + 1))) parts.push('Nothing is left in this part.');
  parts.slice(1).forEach((part, index) => keepComment(github, issue.number, mark(index + 2), part, comments));
  return issue.number;
}

/** How much a build changes, with what a command writes counted apart. Null when the branches can't be fetched here. */
function sizeOf(cwd, branch) {
  if (!cwd) return null;
  const { defaultBranch, generated } = loadPolicy(cwd);
  const git = gitIn(cwd);
  const tracked = (name) => `refs/remotes/origin/${name}`;
  if (git.try('fetch', '-q', 'origin', ...[defaultBranch, branch].map((name) => `+refs/heads/${name}:${tracked(name)}`)) === null) return null;
  const rows = (git.try('diff', '--numstat', '--no-renames', '-z', `${tracked(defaultBranch)}...${tracked(branch)}`) ?? '').split('\0').filter(Boolean).map((row) => row.split('\t'));
  const lines = (wanted) => rows.filter(([, , path]) => matchesAny(path, generated.paths) === wanted).reduce((sum, [added, removed]) => sum + (Number(added) || 0) + (Number(removed) || 0), 0);
  return `Lines changed: ${lines(false)}${generated.paths.length > 0 ? `, and ${lines(true)} in generated files` : ''}.`;
}

/** Drafts the final PR of a build from what its merged PRs recorded. The comments left in it are for its author to replace. */
export function finalPull({ cwd, args, options, github = connect(cwd) }) {
  const parent = issueNumber(args, 'kit final-pr <plan issue> [--branch <integration branch>]');
  const branch = options.branch ?? integrationBranch(github, parent);
  const pulls = github
    .list(`/pulls?state=closed&base=${encodeURIComponent(branch)}`)
    .filter((pull) => pull.merged_at)
    .sort((a, b) => a.merged_at.localeCompare(b.merged_at));
  if (pulls.length === 0) throw new KitError(`No PR has merged into ${branch}.`);

  const policy = loadPolicy(cwd);
  const { plan, speed, tasks, sessions } = readRun(github, parent, { level: policy.reviewLevel, speed: policy.buildSpeed });
  const collect = (textOf) => pulls.map((pull) => [pull, textOf(pull.body ?? '')]).filter(([, text]) => text !== '');
  const quoted = ([pull, text]) => `**#${pull.number} ${pull.title}**\n\n${text}`;
  const open = tasks.filter((task) => task.state === 'open');

  // Findings that ran out of revisions, and what a reviewer couldn't check, would otherwise be known only to the review's own issue.
  const reviews = sessions.filter((session) => session.type === 'review').map((session) => {
    const comments = trustedComments(github, session.key);
    return { session, comments, stands: reviewStands(session, comments, pulls, sessions) };
  });
  const left = reviews.map(({ stands }) => stands.left).filter(Boolean);
  const depth = reviews.map(({ session, stands }) => `- #${session.key}${Number(session.key) === parent ? '' : ` ${session.title}`}: \`${session.level}\` level, reviewed ${stands.made === 1 ? 'once' : `${stands.made} times`}.${stands.unreviewed ? ` Nobody reviewed the fixes in ${stands.unreviewed.join(', ')}.` : ''}`);
  const unchecked = reviews.flatMap(({ comments }) => verdictsIn(comments)).map(({ url, body }) => [url, sectionText(body, 'Not checked').replace(/^\W*Verdict:.*$/gim, '').trim()]).filter(([, text]) => text !== '');
  const step = (pull) => namedIssues(pull.body ?? '').map((number) => `${reviews.some(({ session }) => Number(session.key) === number) ? 'fixes from ' : ''}#${number}`);

  const calls = collect((body) => [sectionText(body, 'For the owner'), judgedIn(body).filter(({ verdict }) => verdict !== 'met').map(({ line }) => `- ${line}`).join('\n')].filter(Boolean).join('\n'));
  const total = calls.reduce((sum, [, text]) => sum + items(text), 0);
  // Once there is an issue it stays the place for them, or it would go on showing an old list.
  const inIssue = total > MAX_CALLS || callsIssue(github, plan) !== undefined;
  const forOwner = [
    ...open.map((task) => `- Not built: #${task.number} ${task.title}.`),
    ...left.map(({ url }) => `- Findings left open: ${url}`),
    inIssue ? `All ${total} calls, by PR: #${fileCalls(github, plan, calls.map(quoted))}` : calls.map(quoted).join('\n\n'),
  ].filter(Boolean);
  const advice = inIssue ? `At most ${MAX_CALLS} calls from the issue below, those most worth reversing first, each in a sentence or two. Keep the link to the rest.` : 'Merge duplicates, and lead with the calls most worth reversing.';

  const goals = checklist(plan.body, DONE_WHEN);
  const decisions = collect((body) => sectionText(body, 'Decisions')).map(quoted).join('\n\n');
  const head = github.get(`/git/matching-refs/heads/${branch}`).find((ref) => ref.ref === `refs/heads/${branch}`)?.object?.sha;
  const at = `${branch}${head ? ` at ${head.slice(0, 7)}, its head now` : ''}`;
  const body = [
    '## TL;DR',
    `<!-- Two to four plain-English bullets for the owner: what they can do now, and anything they must know first. -->`,
    '## For the owner',
    `<!-- ${advice} -->`,
    forOwner.join('\n\n') || 'None.',
    '## Summary',
    `<!-- What the build does as a whole, and where it differs from the plan. -->`,
    sizeOf(cwd, branch),
    ['| Step | PR |', '|---|---|', ...pulls.map((pull) => `| ${step(pull).join(', ') || 'none'} | #${pull.number} ${pull.title.replaceAll('|', '\\|')} |`)].join('\n'),
    [parent, ...tasks.filter((task) => task.state === 'closed').map((task) => task.number)].map((number) => `Closes #${number}`).join('\n'),
    ...(goals.length > 0 ? ['## Criteria', `<!-- The plan's "Done when". Put "Met:", "Not met:" or "Not checked:" in front of each, and what shows it on ${at}. One that isn't met also leads "For the owner". -->`, goals.map((goal) => `- ${goal}`).join('\n')] : []),
    ...(decisions ? ['## Decisions', decisions] : []),
    '## Testing',
    `<!-- What \`kit verify\` printed on ${at}: if the branch moves, run it again. Then the reviews' findings and what became of each. -->`,
    speed === 'fast' && "Built fast: the PRs above merged on the checks that the kit ran on the merged result, without waiting for GitHub's.",
    `Reviews:\n\n${depth.join('\n')}`,
    ...(unchecked.length > 0 ? ['Not checked by the reviews:', ...unchecked.map(([url, text]) => `${url}\n\n${text}`)] : []),
  ].filter(Boolean).join('\n\n');
  console.log(body);
}

const NOTES = '<!-- kit notes -->';

/** An orchestrator's standing notes: one comment on the plan, which it rewrites and the next one reads. */
export function notes({ cwd, args, options, github = connect(cwd) }) {
  const parent = issueNumber(args, 'kit notes <plan issue> [--write <file, or - for standard input>]');
  const comments = trustedComments(github, parent);
  if (options.write === undefined) {
    const kept = keptComment(comments, NOTES);
    return console.log(kept ? `${kept.html_url}, last written ${kept.updated_at}\n\n${kept.body.slice(NOTES.length).trim()}` : `#${parent} has no notes yet.`);
  }
  const text = readFileSync(options.write === '-' ? 0 : resolve(cwd, options.write), 'utf8').trim();
  if (text === '') throw new KitError('The notes are empty, so the old ones stay.');
  console.log(`Notes kept in ${keepComment(github, parent, NOTES, text, comments).html_url}`);
}
