import { loadPolicy } from '../lib/policy.mjs';
import { closedIssues, sectionText } from '../lib/description.mjs';
import { KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { closeLinkedIssues, dependencies, subIssues } from '../lib/plan-issue.mjs';
import { readPull } from '../lib/pull-request.mjs';

const issueNumber = (args, usage) => {
  const number = /^#?(\d+)$/.exec(args[0] ?? '')?.[1];
  if (!number) throw new KitError(`Usage: ${usage}`, 2);
  return Number(number);
};

/** The next open sub-issue of a plan, what blocks it, and the open PR that already builds it, if any. */
export function next({ cwd, args, github = connect(cwd) }) {
  const parent = issueNumber(args, 'kit next <plan issue>');
  const tasks = subIssues(github, parent);
  if (tasks.length === 0) throw new KitError(`#${parent} has no sub-issues.`);
  const done = tasks.filter((task) => task.state === 'closed').length;
  const task = tasks.find((candidate) => candidate.state === 'open');
  if (!task) return console.log(`next: none\nprogress: all ${tasks.length} closed`);

  const blockers = dependencies(task.body).filter((number) => (tasks.find((other) => other.number === number) ?? github.get(`/issues/${number}`)).state === 'open');
  const pulls = github.list('/pulls?state=open').filter((pull) => closedIssues(pull.body ?? '').includes(task.number));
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
function integrationBranch(github, parent) {
  const refs = github.get(`/git/matching-refs/heads/integration/${parent}-`).map((ref) => ref.ref.replace('refs/heads/', ''));
  if (refs.length !== 1) {
    throw new KitError(`${refs.length === 0 ? 'No branch' : 'More than one branch'} is named integration/${parent}-*${refs.length ? `: ${refs.join(', ')}` : ''}. Pass --branch <name>.`);
  }
  return refs[0];
}

/** Drafts the final PR of a build from what its merged PRs recorded. The comments left in it are for its author to replace. */
export function finalPull({ cwd, args, options, github = connect(cwd) }) {
  const parent = issueNumber(args, 'kit final-pr <plan issue> [--branch <integration branch>]');
  const branch = options.branch ?? integrationBranch(github, parent);
  const tasks = subIssues(github, parent);
  const pulls = github
    .list(`/pulls?state=closed&base=${encodeURIComponent(branch)}`)
    .filter((pull) => pull.merged_at)
    .sort((a, b) => a.merged_at.localeCompare(b.merged_at));
  if (pulls.length === 0) throw new KitError(`No PR has merged into ${branch}.`);

  const collect = (heading) => pulls.map((pull) => [pull, sectionText(pull.body ?? '', heading)]).filter(([, text]) => text !== '');
  const quoted = (entries) => entries.map(([pull, text]) => `**#${pull.number} ${pull.title}**\n\n${text}`).join('\n\n');
  const open = tasks.filter((task) => task.state === 'open');
  const forOwner = [
    ...open.map((task) => `- Not built: #${task.number} ${task.title}.`),
    quoted(collect('For the owner')),
  ].filter(Boolean);

  const body = [
    '## TL;DR',
    `<!-- Two to four plain-English bullets for the owner: what they can do now, and anything they must know first. -->`,
    '## For the owner',
    '<!-- Merge duplicates, and lead with the calls most worth reversing. -->',
    forOwner.join('\n\n') || 'None.',
    '## Summary',
    `<!-- What the build does as a whole, and where it differs from the plan. -->`,
    ['| Step | PR |', '|---|---|', ...pulls.map((pull) => `| ${closedIssues(pull.body ?? '').map((number) => `#${number}`).join(', ') || 'none'} | #${pull.number} ${pull.title.replaceAll('|', '\\|')} |`)].join('\n'),
    [parent, ...tasks.filter((task) => task.state === 'closed').map((task) => task.number)].map((number) => `Closes #${number}`).join('\n'),
    ...(collect('Decisions').length > 0 ? ['## Decisions', quoted(collect('Decisions'))] : []),
    '## Testing',
    `<!-- What \`kit verify\` printed on ${branch}, the reviewer's findings and what became of each. -->`,
  ].join('\n\n');
  console.log(body);
}
