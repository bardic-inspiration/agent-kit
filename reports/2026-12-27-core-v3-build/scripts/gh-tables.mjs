#!/usr/bin/env node
// Writes the GitHub and git half of the ledger from the cache gh-fetch.mjs filled and from the clone.
//
//   LEDGER_GH_RAW=<folder> CORE_DIR=<core clone> node gh-tables.mjs
//
// ledger/README.md says what each column is, where it comes from and how each derived one is computed.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TYPES, flowText } from '../../../scripts/lib/flow.mjs';
import * as d from './gh-data.mjs';
import { BUILD, CORE_DIR, KIT, KIT_DIR, RAW, api, cacheSpan, core, excerpt, git, inWindow, pages, pool, utc, writeCsv, writeJson, writeJsonl } from './gh-lib.mjs';

const { pulls, tasks, line, runs, activity, merges } = d;
const numberOf = (url) => Number(url.split('/').pop());
const count = (items, key) => items.reduce((counts, item) => counts.set(key(item), (counts.get(key(item)) ?? 0) + 1), new Map());
const tally = (items, key) => [...count(items, key)].map(([name, n]) => `${name} x${n}`).join('; ');
const COMMIT_EVIDENCE = ['head commit', 'earlier head commit', 'patches'];

// 5. comments (first, because the PR table counts gate comments) --------------------------------------------
const STATUS = /^\W*Status:\W*(answered|handed over)\W*$/gim;
const VERDICT = /^\W*Verdict:\W*(pass|fix)\W*$/gim;
const HAS_VERDICT = /^\W*Verdict:\W*(?:pass|fix)\W*$/im;
const TYPE_RULES = [
  ['gate output', (body) => /<!--\s*kit gate\b/.test(body) || /`kit gate` (?:failed|passed)/.test(body)],
  ['review report', (body, start) => HAS_VERDICT.test(body) || /^\W*(?:Review of\b|A second look\b)/i.test(start) || /\bReview of [^\n]{0,80}: final report/i.test(start)],
  ['handover', (body, start) => /^\W*Status:\W*handed over\W*$/im.test(body) || /^\W*(?:Handover\b|Handing over\b|(?:An? )?(?:addition|addendum) to (?:\[)?the handover\b)/i.test(start)],
  ['session report', (body, start) => /^\W*Status:\W*answered\W*$/im.test(body) || /^\W*(?:Branch:|Finished\b|Done\b|Built\b|Settled\b|Mended\b|Merged into\b|Landed with\b|After #\d+|The gate is\b|#\d+(?:,? (?:and )?#\d+)* (?:is|are) (?:built|mended|done|finished)\b)/i.test(start)],
];
const SUBTYPE_RULES = [
  ['gate failed', /`kit gate` failed/],
  ['gate passed', /`kit gate` passed/],
  ['answer', /^\W*Status:\W*answered\W*$/im],
  ['carried note', /^\W*(?:Merged into\b[^\n]*\bas part of batch|Mended in full by\b|Landed with\b)/i],
  ['owner decision', /\b(?:the owner(?:'s)? (?:has )?(?:decided|decision|settled|changed|adopted|asked)|decided by the owner|record of the owner's decision)\b/i],
  ['note from another task', /^\W*(?:From (?:\[?#\d+|\[?the )|Hooks? (?:needed|asked for|the)\b|For (?:the|whoever)\b|Two hooks\b|What the review found\b|\[?The review's\b|Added from #\d+|#\d+ (?:puts|adds|answers|specified)\b)/i],
  ['split', /^\W*Split\b/i],
  ['addition to a handover', /\b(?:addition|addendum) to (?:\[)?the handover\b/i],
];
const last = (body, pattern) => [...body.matchAll(pattern)].at(-1)?.[1].toLowerCase() ?? '';
function commentRow({ id, kind, number, author, association, created, updated, body, url, state }) {
  const text = body ?? '';
  const start = text.replace(/^\s*(?:<!--[\s\S]*?-->\s*)*/, '').slice(0, 200);
  const type = TYPE_RULES.find(([, test]) => test(text, start))?.[0] ?? 'other';
  return {
    id,
    kind,
    on: d.isPull(number) ? 'pr' : 'issue',
    number,
    author,
    author_association: association,
    created_at: utc(created),
    updated_at: utc(updated),
    length: text.length,
    type,
    subtype: SUBTYPE_RULES.find(([, pattern]) => pattern.test(start) || (pattern.flags.includes('m') && pattern.test(text)))?.[0] ?? '',
    status_line: last(text, STATUS),
    verdict_line: last(text, VERDICT),
    review_state: state ?? '',
    gate_commit: /<!--\s*kit gate ([0-9a-f]{40})/.exec(text)?.[1] ?? '',
    gate_round: /round (\d+) of \d+/.exec(text)?.[1] ?? '',
    excerpt: excerpt(text, 200),
    url,
  };
}
const comments = [
  ...d.issueComments.map((comment) =>
    commentRow({ id: comment.id, kind: 'issue comment', number: numberOf(comment.issue_url), author: comment.user.login, association: comment.author_association, created: comment.created_at, updated: comment.updated_at, body: comment.body, url: comment.html_url }),
  ),
  ...d.reviewComments.map((comment) =>
    commentRow({ id: comment.id, kind: 'review comment', number: numberOf(comment.pull_request_url), author: comment.user.login, association: comment.author_association, created: comment.created_at, updated: comment.updated_at, body: comment.body, url: comment.html_url }),
  ),
  ...pulls.flatMap((pull) =>
    pull._reviews
      .filter((review) => inWindow(review.submitted_at))
      .map((review) => commentRow({ id: review.id, kind: 'review', number: pull.number, author: review.user.login, association: review.author_association, created: review.submitted_at, updated: review.submitted_at, body: review.body, url: review.html_url, state: review.state })),
  ),
].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
writeCsv('comments.csv', ['id', 'kind', 'on', 'number', 'author', 'author_association', 'created_at', 'updated_at', 'length', 'type', 'subtype', 'status_line', 'verdict_line', 'review_state', 'gate_commit', 'gate_round', 'excerpt', 'url'], comments);

// 3. commits ---------------------------------------------------------------------------------------------
const mergedBySha = new Map(pulls.filter((pull) => pull.merged_at).map((pull) => [pull.merge_commit_sha, pull]));
const commitRows = line.map((commit, index) => {
  const named = Number(/\(#(\d+)\)$/.exec(commit.subject)?.[1] ?? 0) || null;
  const pull = mergedBySha.get(commit.sha) ?? null;
  return {
    position: index + 1,
    sha: commit.sha,
    authored_at: commit.authored_at,
    committed_at: commit.committed_at,
    author: commit.author,
    subject: commit.subject,
    pr: pull?.number ?? '',
    pr_in_subject: named ?? '',
    files: commit.files,
    insertions: commit.insertions,
    deletions: commit.deletions,
    is_merge: commit.parents.length > 1,
    parents: commit.parents.length,
    landed_at: utc(commit.landed_at),
    landed_by: commit.landed_by ?? '',
    landed_with: commit.landed_with ?? '',
    branches_named: d.namedBranches(commit.subject),
  };
});
writeCsv('commits.csv', ['position', 'sha', 'authored_at', 'committed_at', 'author', 'subject', 'pr', 'pr_in_subject', 'files', 'insertions', 'deletions', 'is_merge', 'parents', 'landed_at', 'landed_by', 'landed_with', 'branches_named'], commitRows);

// 12. merges -----------------------------------------------------------------------------------------------
const dirTally = (files) => tally(files, (file) => file.split('/').slice(0, file.startsWith('data/') || file.startsWith('rulesets/') ? 2 : 1).join('/'));
const mergeRows = merges.map((merge) => {
  return {
    sha: merge.sha,
    authored_at: merge.authored_at,
    committed_at: merge.committed_at,
    subject: merge.subject,
    parents: merge.parents.map((parent) => parent.slice(0, 10)),
    merges_integration: Boolean(merge.integration_parent),
    integration_commit: merge.integration_parent ?? '',
    integration_position: merge.integration_parent ? d.lineIndex.get(merge.integration_parent) + 1 : '',
    branches_named: merge.named,
    replay: merge.replay,
    conflict_files: merge.conflict_files.length || '',
    conflict_where: dirTally(merge.conflict_files),
    same_as_replay: merge.same_as_replay,
    in_prs: merge.in_prs,
    first_pushed_to: merge.first_pushed_to ?? '',
    first_pushed_at: utc(merge.first_pushed_at),
    is_final_merge: merge.sha === d.finalMerge,
  };
});
writeCsv('merges.csv', ['sha', 'authored_at', 'committed_at', 'subject', 'parents', 'merges_integration', 'integration_commit', 'integration_position', 'branches_named', 'replay', 'conflict_files', 'conflict_where', 'same_as_replay', 'in_prs', 'first_pushed_to', 'first_pushed_at', 'is_final_merge'], mergeRows);

// 1. prs ---------------------------------------------------------------------------------------------------
const pullRows = pulls.map((pull) => {
  const merged = Boolean(pull.merged_at);
  const green = d.firstGreen(pull);
  const jobs = pull._runs.flatMap((run) => run._jobs);
  const failedJobs = jobs.filter((job) => d.FAILED.includes(job.conclusion));
  const attempts = pull._runs.flatMap((run) => [run, ...run._attempts]);
  const ownMerges = pull._own.filter((commit) => commit.parents.length > 1).map((commit) => d.mergeBySha.get(commit.sha));
  const integrationMerges = ownMerges.filter((merge) => merge.integration_parent);
  const otherMerges = ownMerges.filter((merge) => !merge.integration_parent);
  const gate = comments.filter((comment) => comment.number === pull.number && comment.type === 'gate output');
  const carried = pulls.filter((other) => other._carriedBy === pull.number && other._carriedEvidence.some((evidence) => COMMIT_EVIDENCE.includes(evidence))).map((other) => other.number);
  const loneCarried = d.loneBranches.filter((branch) => pull._ownSet.has(d.lastPushed(branch)));
  pull._carriedPulls = carried;
  return {
    number: pull.number,
    title: pull.title,
    head_ref: pull.head.ref,
    base_ref: pull.base.ref,
    draft: pull.draft,
    state: pull.state,
    merged,
    created_at: utc(pull.created_at),
    merged_at: utc(pull.merged_at),
    closed_at: utc(pull.closed_at),
    merge_commit: merged ? pull.merge_commit_sha : '',
    head_sha: pull.head.sha,
    commits: pull.commits,
    additions: pull.additions,
    deletions: pull.deletions,
    changed_files: pull.changed_files,
    closes: d.closes(pull.body),
    part_of: d.partOf(pull.body),
    kind: d.kindOf(pull),
    is_batch: /batch/i.test(pull.head.ref) || carried.length >= 2,
    carried_prs: carried,
    carried_branches_without_pr: loneCarried,
    first_green_at: utc(green?.at),
    first_green_sha: green?.sha ?? '',
    first_green_checks: green?.checks.join('; ') ?? '',
    workflow_runs: pull._runs.length,
    failed_workflow_runs: attempts.filter((run) => d.FAILED.includes(run.conclusion)).length,
    cancelled_workflow_runs: attempts.filter((run) => run.conclusion === 'cancelled').length,
    check_runs: jobs.length,
    failed_check_runs: failedJobs.length,
    failed_checks: tally(failedJobs, (job) => job.name),
    cancelled_check_runs: jobs.filter((job) => job.conclusion === 'cancelled').length,
    gate_failed_comments: gate.filter((comment) => comment.subtype === 'gate failed').length,
    integration_merges: integrationMerges.length,
    integration_merges_first_here: integrationMerges.filter((merge) => merge.first_pushed_to === pull.head.ref).length,
    integration_merges_conflicted: integrationMerges.filter((merge) => merge.replay === 'conflict').length,
    other_merges: otherMerges.length,
    other_merges_conflicted: otherMerges.filter((merge) => merge.replay === 'conflict').length,
    pushes_before_open: pull._pushesBefore,
    pushes_after_open: pull._pushes.length,
    force_pushes: Math.max(pull._pushes.filter((entry) => entry.activity_type === 'force_push').length, pull._timeline.filter((event) => event.event === 'head_ref_force_pushed').length),
    branch_created_at: utc(pull._branchCreated?.timestamp),
    carried_by_pr: pull._carriedBy ?? '',
    carried_by_evidence: pull._carriedEvidence.join('; '),
    carried_by_detail: pull._carriedDetail.join(' | ').slice(0, 600),
    mergeable_state: pull.mergeable_state ?? '',
    body_length: (pull.body ?? '').length,
  };
});
const PULL_COLUMNS = Object.keys(pullRows[0]);
writeCsv('prs.csv', PULL_COLUMNS, pullRows);

// 4. checks ------------------------------------------------------------------------------------------------
const failedSteps = (jobs) =>
  jobs
    .filter((job) => d.FAILED.includes(job.conclusion))
    .flatMap((job) => (job.steps ?? []).filter((step) => d.FAILED.includes(step.conclusion)).map((step) => `${job.name} > ${step.name}`))
    .join('; ');
const checkRows = runs.flatMap((run) => {
  const row = (attempt, source) => {
    const jobs = run._jobs.filter((job) => job.run_attempt === attempt);
    return {
      run_id: run.id,
      workflow: run.name,
      event: run.event,
      head_branch: run.head_branch,
      head_sha: run.head_sha,
      pr: run._pr ?? '',
      attempt,
      attempts: run.run_attempt,
      status: source.status,
      conclusion: source.conclusion ?? '',
      created_at: utc(run.created_at),
      started_at: utc(source.run_started_at),
      updated_at: utc(source.updated_at),
      jobs: jobs.length,
      failed_jobs: jobs.filter((job) => d.FAILED.includes(job.conclusion)).map((job) => job.name).join('; '),
      failed_steps: failedSteps(jobs),
      cancelled_jobs: jobs.filter((job) => job.conclusion === 'cancelled').map((job) => job.name).join('; '),
      jobs_started_at: utc(jobs.map((job) => job.started_at).filter(Boolean).sort()[0]),
      jobs_completed_at: utc(jobs.map((job) => job.completed_at).filter(Boolean).sort().at(-1)),
    };
  };
  return [...run._attempts.map((attempt) => row(attempt.run_attempt, attempt)), row(run.run_attempt, run)];
});
writeCsv('checks.csv', Object.keys(checkRows[0]), checkRows);

// 6. timeline ----------------------------------------------------------------------------------------------
const KEPT = ['closed', 'reopened', 'merged', 'renamed', 'head_ref_force_pushed', 'head_ref_deleted', 'head_ref_restored', 'base_ref_changed', 'base_ref_force_pushed', 'labeled', 'unlabeled', 'cross-referenced', 'referenced', 'sub_issue_added', 'sub_issue_removed', 'parent_issue_added', 'parent_issue_removed', 'blocked_by_added', 'blocked_by_removed', 'blocking_added', 'blocking_removed', 'convert_to_draft', 'ready_for_review', 'reviewed', 'converted_to_discussion', 'transferred', 'locked', 'pinned'];
const dropped = new Map();
const timelineRows = [...pulls.map((pull) => [pull.number, 'pr', pull._timeline]), ...tasks.map((task) => [task.number, 'issue', task._timeline])]
  .flatMap(([number, on, events]) =>
    events.flatMap((event) => {
      if (!KEPT.includes(event.event)) {
        dropped.set(event.event, (dropped.get(event.event) ?? 0) + 1);
        return [];
      }
      const other = event.sub_issue ?? event.parent_issue ?? event.blocked_by ?? event.blocking ?? event.source?.issue ?? null;
      return [
        {
          number,
          on,
          event: event.event,
          at: utc(event.created_at ?? event.submitted_at),
          actor: event.actor?.login ?? event.user?.login ?? '',
          other_number: other?.number ?? '',
          other_is_pr: event.source?.issue ? Boolean(event.source.issue.pull_request) : other ? d.isPull(other.number) : '',
          commit: event.commit_id ?? '',
          detail: event.label?.name ?? (event.rename ? `${event.rename.from} -> ${event.rename.to}` : ''),
          state_reason: event.event === 'closed' ? (event.state_reason ?? '') : event.event === 'reviewed' ? event.state : '',
        },
      ];
    }),
  )
  .sort((a, b) => a.number - b.number || a.at.localeCompare(b.at));
writeCsv('timeline.csv', ['number', 'on', 'event', 'at', 'actor', 'other_number', 'other_is_pr', 'commit', 'detail', 'state_reason'], timelineRows);

// 2. tasks, and 8. the skeleton of faults ---------------------------------------------------------------------
// Where a body says the issue came from. Each pattern's whole match is kept.
// The rest of a sentence: up to a full stop that ends it, so that the dots in a link or a file name stay in.
const TAIL = String.raw`(?:[^.\n]|\.(?!\s|$)){0,220}`;
const SOURCE_PATTERNS = [
  new RegExp(String.raw`\b(?:Found|Surfaced|Noticed|Reported|Raised|Discovered)\b${TAIL}`, 'g'),
  new RegExp(String.raw`\bSeen (?:while|by|in|during)\b${TAIL}`, 'g'),
  new RegExp(String.raw`\bSplit from #\d+${TAIL}`, 'g'),
  new RegExp(String.raw`\bNamed in #\d+${TAIL}`, 'g'),
  new RegExp(String.raw`\bReplaces #\d+${TAIL}`, 'g'),
  new RegExp(String.raw`\b(?:The owner(?:'s)? (?:decision|decided|asked)|Decided by the owner|the owner decided)${TAIL}`, 'gi'),
  new RegExp(String.raw`\b(?:findings?|calls?) \d+${TAIL}`, 'gi'),
  /\[(?:the|its) (?:review|second handover|final report)[^\]]{0,80}\]\([^)]+\)/gi,
  new RegExp(String.raw`\b(?:As|From) #\d+${TAIL}`, 'g'),
  new RegExp(String.raw`(?<![\w#/])(?:PR )?#\d+ (?:left|leaves|began|built|found|puts|specified|adds)\b${TAIL}`, 'g'),
  new RegExp(String.raw`\b(?:reported|found|left|listed|recorded) (?:missing |open )?(?:on|in|by) (?:PR )?#\d+${TAIL}`, 'gi'),
  new RegExp(String.raw`\bwhile (?:building|working on|working|auditing|mending|checking|reviewing|gathering|finishing)\b${TAIL}`, 'gi'),
];
function statedSource(body) {
  const text = (body ?? '').replace(/\r\n/g, '\n');
  const found = [];
  for (const pattern of SOURCE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const piece = match[0].replace(/\s+/g, ' ').trim();
      if (!found.some((other) => other.includes(piece) || piece.includes(other))) found.push(piece);
      else if (found.some((other) => piece.includes(other) && piece !== other)) found.splice(found.findIndex((other) => piece.includes(other)), 1, piece);
    }
  }
  return found.slice(0, 4);
}

const pullsNaming = (number, pick) => pulls.filter((pull) => pick(pull.body).includes(number));
const taskRows = tasks.map((task) => {
  const events = task._timeline;
  const linked = events.filter((event) => event.event === 'parent_issue_added' && event.parent_issue?.number === BUILD.plan).at(-1)?.created_at ?? null;
  const inPlan = d.isSubIssue(task.number);
  let planned = '';
  if (task.number === BUILD.plan) planned = 'plan';
  else if (inPlan) planned = linked && linked < BUILD.orchestratorStart ? 'planned' : 'added';
  else if (task.created_at >= BUILD.orchestratorStart) planned = 'added';
  const blockers = task._blockedBy ?? [];
  const everBlockers = [...new Set(events.filter((event) => event.event === 'blocked_by_added').map((event) => event.blocked_by.number))];
  const removedBlockers = [...new Set(events.filter((event) => event.event === 'blocked_by_removed').map((event) => event.blocked_by.number))];
  const blockerClosed = blockers.map((blocker) => blocker.closed_at);
  const closing = pullsNaming(task.number, d.closes);
  const partOf = pullsNaming(task.number, d.partOf);
  // The final PR closes every task at once, so it says nothing about when one of them was built.
  const isPlan = task.number === BUILD.plan;
  const named = [...new Set([...closing, ...partOf])].filter((pull) => isPlan || pull.number !== BUILD.finalPr);
  const mentioning = [...new Set(events.filter((event) => event.event === 'cross-referenced' && event.source?.issue?.pull_request).map((event) => event.source.issue.number))].sort((a, b) => a - b);
  const mergedNamed = named.filter((pull) => pull.merged_at);
  // What it landed in: the merged PRs that name it, the carrier of an unmerged one that does, and a PR
  // that a closing note on the issue names ("Mended in full by", "Landed with", "Merged into ... as part of batch").
  const carriers = named.filter((pull) => !pull.merged_at && pull._carriedBy && pull._carriedEvidence.some((evidence) => COMMIT_EVIDENCE.includes(evidence))).map((pull) => d.pullByNumber.get(pull._carriedBy));
  const noted = d.issueComments
    .filter((comment) => numberOf(comment.issue_url) === task.number && /^\W*(?:Merged into\b[^\n]*\bas part of batch|Mended in full by\b|Landed with\b)/i.test(comment.body ?? ''))
    .flatMap((comment) => d.numbersIn(comment.body.split('\n')[0]))
    .map((number) => d.pullByNumber.get(number))
    .filter((pull) => pull?.merged_at);
  const landedIn = [...new Set([...mergedNamed, ...carriers, ...noted])].sort((a, b) => a.merged_at.localeCompare(b.merged_at));
  const source = statedSource(task.body);
  task._source = source;
  return {
    number: task.number,
    title: task.title,
    labels: task.labels.map((label) => label.name).join('; '),
    state: task.state,
    state_reason: task.state_reason ?? '',
    created_at: utc(task.created_at),
    closed_at: utc(task.closed_at),
    in_plan: inPlan,
    planned_or_added: planned,
    linked_to_plan_at: utc(linked),
    parent: task._parent ?? '',
    says_part_of_plan: new RegExp(`\\bpart of:?\\s+#${BUILD.plan}\\b`, 'i').test(task.body ?? ''),
    blocked_by: blockers.map((blocker) => blocker.number),
    blocked_by_ever: everBlockers,
    blocked_by_removed: removedBlockers,
    blocking: (task._blocking ?? []).map((blocked) => blocked.number),
    last_blocker_closed_at: blockers.length > 0 && blockerClosed.every(Boolean) ? utc(blockerClosed.sort().at(-1)) : '',
    last_blocker_added_at: utc(events.filter((event) => event.event === 'blocked_by_added').at(-1)?.created_at),
    closing_prs: closing.map((pull) => pull.number),
    part_of_prs: partOf.map((pull) => pull.number),
    mentioning_prs: mentioning,
    first_pr_opened_at: utc(named.map((pull) => pull.created_at).sort()[0]),
    last_pr_merged_at: utc(mergedNamed.map((pull) => pull.merged_at).sort().at(-1)),
    landed_in_prs: landedIn.map((pull) => pull.number),
    last_pr_landed_at: utc(landedIn.at(-1)?.merged_at),
    comments: task.comments,
    body_length: (task.body ?? '').length,
    excerpt: excerpt(task.body, 200),
    stated_source: source.join(' | '),
  };
});
writeCsv('tasks.csv', Object.keys(taskRows[0]), taskRows);

const faultRows = tasks
  .filter((task) => inWindow(task.created_at))
  .map((task) => ({
    number: task.number,
    title: task.title,
    labels: task.labels.map((label) => label.name).join('; '),
    created_at: utc(task.created_at),
    state: task.state,
    stated_source: task._source.join(' | '),
    stated_source_refs: [...new Set(task._source.flatMap((piece) => [...piece.matchAll(/#(\d+)|\/(?:issues|pull)\/(\d+)(#issuecomment-\d+)?/g)].map((match) => (match[1] ? `#${match[1]}` : `#${match[2]}${match[3] ?? ''}`))))],
    is_defect: '',
    severity: '',
    introduced_by_pr: '',
    found_by: '',
    should_have_found: '',
    fix_cost: '',
  }));
writeCsv('faults.csv', Object.keys(faultRows[0]), faultRows);

// 7. branches ---------------------------------------------------------------------------------------------
const remote = new Map(
  git(CORE_DIR, 'ls-remote', '--heads', 'origin')
    .split('\n')
    .filter(Boolean)
    .map((row) => row.split('\t'))
    .map(([sha, ref]) => [ref.replace('refs/heads/', ''), sha]),
);
writeFileSync(join(RAW, 'ls-remote-heads.txt'), `${[...remote].map(([branch, sha]) => `${sha}\t${branch}`).join('\n')}\n`);
const subjects = [...merges.map((merge) => merge.subject), ...line.map((commit) => commit.subject)];
const everyBranch = [...new Set([...remote.keys(), ...d.branchNames, ...pulls.map((pull) => pull.head.ref)])].sort();
const branchRows = everyBranch.map((branch) => {
  const entries = d.activityOn(branch);
  const of = (type) => entries.filter((entry) => entry.activity_type === type);
  const itsPulls = d.allPulls.filter((pull) => pull.head.ref === branch).map((pull) => pull.number).sort((a, b) => a - b);
  const created = of('branch_creation')[0];
  const lastSha = d.lastPushed(branch) ?? remote.get(branch) ?? '';
  const carrier = itsPulls.length === 0 && lastSha && branch !== 'main' && branch !== BUILD.integration ? d.branchFate(branch) : null;
  const from = created ? d.lineIndex.get(created.after) : undefined;
  return {
    branch,
    exists_now: remote.has(branch),
    tip_now: remote.get(branch) ?? '',
    had_pr: itsPulls.length > 0,
    prs: itsPulls,
    in_window_activity: entries.length > 0,
    created_at: utc(created?.timestamp),
    created_at_commit: created?.after ?? '',
    created_at_integration_position: from === undefined ? '' : from + 1,
    pushes: of('push').length,
    force_pushes: of('force_push').length,
    pr_merges_into_it: of('pr_merge').length,
    first_push_at: utc(of('push')[0]?.timestamp),
    last_push_at: utc(of('push').at(-1)?.timestamp),
    deleted_at: utc(of('branch_deletion').at(-1)?.timestamp),
    last_commit: lastSha,
    carried_by: carrier ? (carrier.by ?? '') : '',
    carried_how: carrier?.how ?? '',
    commits_in_no_merged_pr: carrier?.left ?? '',
    of_them_not_merges: carrier?.left_single ?? '',
    of_them_patches_in_a_merged_pr: carrier?.patched ?? '',
    merge_subjects_naming_it: subjects.filter((subject) => d.namedBranches(subject).includes(branch)).length,
  };
});
writeCsv('branches.csv', Object.keys(branchRows[0]), branchRows);

// 9. flow ---------------------------------------------------------------------------------------------------
const plan = d.taskByNumber.get(BUILD.plan);
const block = JSON.parse(flowText(plan.body));
const kitFlowFile = join(RAW, 'kit-flow-182.txt');
if (!existsSync(kitFlowFile)) {
  let output;
  try {
    output = execFileSync('node', [join(KIT_DIR, 'scripts', 'kit.mjs'), 'flow', String(BUILD.plan), '--out', join(RAW, 'kit-flow-182.html')], { cwd: CORE_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    output = `kit flow failed (exit ${error.status}):\n${error.stdout ?? ''}${error.stderr ?? ''}`;
  }
  writeFileSync(kitFlowFile, `# kit flow ${BUILD.plan}, run ${new Date().toISOString()} with the kit at ${git(KIT_DIR, 'rev-parse', 'HEAD')}\n${output}`);
}
const kitFlow = readFileSync(kitFlowFile, 'utf8');
const subIssueOrder = d.subIssues.map((issue) => issue.number);
const edgeEvents = tasks
  .flatMap((task) => task._timeline.filter((event) => event.event === 'blocked_by_added' || event.event === 'blocked_by_removed').map((event) => ({ from: event.blocked_by.number, to: task.number, at: utc(event.created_at), change: event.event === 'blocked_by_added' ? 'added' : 'removed' })))
  .sort((a, b) => a.at.localeCompare(b.at));
const linkEvents = plan._timeline.filter((event) => event.event === 'sub_issue_added' || event.event === 'sub_issue_removed').map((event) => ({ issue: event.sub_issue.number, at: utc(event.created_at), change: event.event === 'sub_issue_added' ? 'added' : 'removed' }));
const edgesAt = (time) => {
  const live = new Map();
  for (const event of edgeEvents.filter((candidate) => candidate.at < time)) {
    if (event.change === 'added') live.set(`${event.from}>${event.to}`, { from: event.from, to: event.to, added_at: event.at });
    else live.delete(`${event.from}>${event.to}`);
  }
  return [...live.values()];
};
const nodesAt = (time) => {
  const live = new Set();
  for (const event of linkEvents.filter((candidate) => candidate.at < time)) (event.change === 'added' ? live.add(event.issue) : live.delete(event.issue));
  return [...live];
};
const node = (number) => {
  const task = d.taskByNumber.get(number);
  const session = block.sessions[number];
  const type = session ? (session.type ?? 'build') : null;
  const { about, ...defaults } = type ? TYPES[type] : {};
  return {
    issue: number,
    title: task?.title ?? null,
    in_flow_block: Boolean(session),
    type,
    lane: session?.lane ?? null,
    model_named: session?.model ?? null,
    effort_named: session?.effort ?? null,
    skill_named: session?.skill ?? null,
    revise_named: session?.revise ?? null,
    model: session ? (session.model ?? defaults.model ?? null) : null,
    effort: session ? (session.effort ?? defaults.effort ?? null) : null,
    skill: session ? (session.skill ?? defaults.skill ?? null) : null,
    created_at: utc(task?.created_at),
    linked_at: linkEvents.filter((event) => event.issue === number && event.change === 'added').at(-1)?.at ?? null,
    state: task?.state ?? null,
    closed_at: utc(task?.closed_at) || null,
  };
};
const lanesOf = (nodes) => {
  const lanes = {};
  for (const entry of nodes) (lanes[entry.lane ?? '(none)'] ??= []).push(entry.issue);
  return lanes;
};
const filedNodes = nodesAt(BUILD.orchestratorStart).map(node);
const standingNodes = subIssueOrder.map(node);
const filedEdges = edgesAt(BUILD.orchestratorStart);
const standingEdges = tasks.flatMap((task) => (task._blockedBy ?? []).map((blocker) => ({ from: blocker.number, to: task.number, added_at: edgeEvents.filter((event) => event.from === blocker.number && event.to === task.number && event.change === 'added').at(-1)?.at ?? null })));
const inSub = new Set(subIssueOrder);
const isFiledEdge = new Set(filedEdges.map((edge) => `${edge.from}>${edge.to}`));
writeJson('flow.json', {
  plan: BUILD.plan,
  name: block.name ?? null,
  read_at: cacheSpan().first,
  sources: {
    nodes_and_lanes: `the \`json flow\` block in the body of #${BUILD.plan} as it stands; the REST API gives no edit history of a body, so the block as filed could not be read`,
    edges: 'each issue\'s "blocked by" links (dependencies/blocked_by) for the flow as it stands; blocked_by_added and blocked_by_removed timeline events for when each edge was made or unmade',
    as_filed: `sub-issues linked and edges made before the orchestrator started (${BUILD.orchestratorStart}), rebuilt from timeline events; type, lane, model and effort are those of today's block, since the filed block could not be read`,
    defaults: "a model, effort or skill the block doesn't name is the kit's default for the session's type (scripts/lib/flow.mjs TYPES); *_named holds only what the block names",
  },
  type_defaults: Object.fromEntries(Object.entries(TYPES).map(([type, { about, ...rest }]) => [type, rest])),
  as_filed: { at: BUILD.orchestratorStart, nodes: filedNodes, edges: filedEdges, lanes: lanesOf(filedNodes) },
  as_it_stands: {
    nodes: standingNodes,
    edges: standingEdges.filter((edge) => inSub.has(edge.to)),
    lanes: lanesOf(standingNodes),
    edges_among_issues_outside_the_plan: standingEdges.filter((edge) => !inSub.has(edge.to)),
  },
  changes_after_the_orchestrator_started: {
    nodes_added: linkEvents.filter((event) => event.change === 'added' && event.at >= BUILD.orchestratorStart),
    nodes_removed: linkEvents.filter((event) => event.change === 'removed' && event.at >= BUILD.orchestratorStart),
    edges_added: edgeEvents.filter((event) => event.change === 'added' && event.at >= BUILD.orchestratorStart),
    edges_removed: edgeEvents.filter((event) => event.change === 'removed' && event.at >= BUILD.orchestratorStart),
    edges_added_to_tasks_filed_before: edgeEvents.filter((event) => event.change === 'added' && event.at >= BUILD.orchestratorStart && filedNodes.some((entry) => entry.issue === event.to)).length,
    filed_edges_no_longer_standing: filedEdges.filter((edge) => !standingEdges.some((other) => other.from === edge.from && other.to === edge.to)),
    standing_edges_not_filed: standingEdges.filter((edge) => !isFiledEdge.has(`${edge.from}>${edge.to}`)).length,
  },
  mismatches: {
    sub_issues_not_in_flow_block: subIssueOrder.filter((number) => !block.sessions[number]),
    flow_block_sessions_not_sub_issues: Object.keys(block.sessions).map(Number).filter((number) => !inSub.has(number)),
  },
  counts: {
    as_filed: { nodes: filedNodes.length, edges: filedEdges.length },
    as_it_stands: { nodes: standingNodes.length, edges: standingEdges.filter((edge) => inSub.has(edge.to)).length },
    by_type: Object.fromEntries(count(standingNodes, (entry) => entry.type)),
    by_model: Object.fromEntries(count(standingNodes, (entry) => `${entry.model} ${entry.effort}`)),
  },
  kit_flow_output: kitFlow.split('\n'),
});

// 10. versions -----------------------------------------------------------------------------------------------
const show = (dir, sha) => {
  const [authored, committed, parents, subject] = git(dir, 'show', '-s', '--format=%aI%x09%cI%x09%P%x09%s', sha).split('\t');
  return { sha: git(dir, 'rev-parse', sha), authored_at: utc(authored), committed_at: utc(committed), parents: parents.split(' ').length, subject };
};
const versionRows = [];
for (const [what, sha] of [
  ["core: the build's final commit on main", d.finalMerge],
  ['core: main before the build merged, and where the integration branch left main', d.mainBefore],
  ['core: the last commit of the integration branch', d.integrationTip],
]) {
  versionRows.push({ repo: 'core', what, ...show(CORE_DIR, sha), merged_to_main_at: sha === d.finalMerge ? utc(d.pullByNumber.get(BUILD.finalPr).merged_at) : '', pr: sha === d.finalMerge ? BUILD.finalPr : '', detail: '' });
}

// agent-kit: each commit main holds from December 23 on, and when main first held it.
const kitCommits = (await pages(`${KIT}/commits?sha=main&since=2026-12-23T00:00:00Z`)).items;
const kitPulls = (await pages(`${KIT}/pulls?state=all&sort=created&direction=desc`)).items;
const kitMain = git(KIT_DIR, 'rev-parse', 'origin/main');
const kitFirstParent = git(KIT_DIR, 'log', '--first-parent', '--reverse', '--format=%H%x09%cI', kitMain).split('\n').map((row) => row.split('\t'));
const kitPullCommits = new Map();
await pool(
  kitPulls.filter((pull) => pull.merged_at && pull.merged_at >= '2026-12-23'),
  async (pull) => {
    const listed = await api(`${KIT}/pulls/${pull.number}/commits?per_page=100&page=1`);
    for (const commit of listed.ok ? listed.data : []) kitPullCommits.set(commit.sha, pull);
  },
);
for (const commit of kitCommits.toReversed()) {
  const holder = kitFirstParent.find(([sha]) => isAncestorIn(KIT_DIR, commit.sha, sha));
  const mergePull = kitPulls.find((pull) => pull.merge_commit_sha === commit.sha) ?? kitPullCommits.get(commit.sha) ?? null;
  versionRows.push({
    repo: 'agent-kit',
    what: kitFirstParent.some(([sha]) => sha === commit.sha) ? 'agent-kit: commit on the first-parent line of main' : 'agent-kit: commit that reached main through a merge',
    sha: commit.sha,
    authored_at: utc(commit.commit.author.date),
    committed_at: utc(commit.commit.committer.date),
    parents: commit.parents.length,
    subject: commit.commit.message.split('\n')[0],
    merged_to_main_at: holder ? utc(mergePull?.merged_at ?? holder[1]) : '',
    pr: mergePull?.number ?? '',
    detail: holder ? `main first held it at ${holder[0].slice(0, 7)}` : '',
  });
}
function isAncestorIn(dir, a, b) {
  try {
    execFileSync('git', ['-C', dir, 'merge-base', '--is-ancestor', a, b], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

// core: how .agents/kit.json changed on the integration line.
const flat = (value, prefix = '') => (value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).flatMap(([key, inner]) => flat(inner, prefix ? `${prefix}.${key}` : key)) : [[prefix, JSON.stringify(value)]]);
const policyAt = (sha) => {
  try {
    return Object.fromEntries(flat(JSON.parse(core('show', `${sha}:.agents/kit.json`))));
  } catch {
    return {};
  }
};
versionRows.push({ repo: 'core', what: 'core: .agents/kit.json where the integration branch left main', ...show(CORE_DIR, d.forkPoint), merged_to_main_at: '', pr: '', detail: JSON.stringify(policyAt(d.forkPoint)) });
{
  const same = core('rev-parse', `${d.forkPoint}:.agents/kit.json`) === core('rev-parse', `${d.integrationTip}:.agents/kit.json`);
  versionRows.push({ repo: 'core', what: 'core: .agents/kit.json at the last commit of the integration branch', ...show(CORE_DIR, d.integrationTip), merged_to_main_at: '', pr: '', detail: same ? 'the same file as where the branch left main: no commit on the line changed it' : JSON.stringify(policyAt(d.integrationTip)) });
}
for (const sha of core('log', '--first-parent', '--reverse', '--format=%H', `${d.forkPoint}..${d.integrationTip}`, '--', '.agents/kit.json').split('\n').filter(Boolean)) {
  const before = policyAt(`${sha}^1`);
  const after = policyAt(sha);
  const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key]).map((key) => `${key}: ${before[key] ?? '(absent)'} -> ${after[key] ?? '(absent)'}`);
  versionRows.push({ repo: 'core', what: 'core: .agents/kit.json changed on the integration line', ...show(CORE_DIR, sha), merged_to_main_at: '', pr: mergedBySha.get(sha)?.number ?? '', detail: changes.join(' | ') });
}
// core: the workflows that call the kit, and at which ref.
for (const row of core('grep', '-n', 'bardic-inspiration/agent-kit', d.integrationTip, '--', '.github/workflows').split('\n').filter(Boolean)) {
  const [, file, lineNumber, text] = /^[0-9a-f]+:([^:]+):(\d+):(.*)$/.exec(row);
  versionRows.push({ repo: 'core', what: 'core: a workflow that runs the kit, at the last commit of the integration branch', sha: d.integrationTip, authored_at: '', committed_at: '', parents: '', subject: '', merged_to_main_at: '', pr: '', detail: `${file}:${lineNumber} ${text.trim()}` });
}
const workflowChanges = core('log', '--first-parent', '--reverse', '--format=%H', `${d.forkPoint}..${d.integrationTip}`, '--', '.github/workflows').split('\n').filter(Boolean);
for (const sha of workflowChanges) {
  versionRows.push({ repo: 'core', what: 'core: .github/workflows changed on the integration line', ...show(CORE_DIR, sha), merged_to_main_at: '', pr: mergedBySha.get(sha)?.number ?? '', detail: core('diff', '--stat=200', '--format=', `${sha}^1`, sha, '--', '.github/workflows').split('\n').map((row) => row.trim()).filter(Boolean).join(' | ') });
}
writeCsv('versions.csv', ['repo', 'what', 'sha', 'authored_at', 'committed_at', 'parents', 'subject', 'merged_to_main_at', 'pr', 'detail'], versionRows);

// 11. recount -------------------------------------------------------------------------------------------------
const into = pullRows.filter((row) => row.base_ref === BUILD.integration);
const unmerged = into.filter((row) => !row.merged && row.state === 'closed');
const spikes = unmerged.filter((row) => row.kind === 'spike');
const others = unmerged.filter((row) => row.kind !== 'spike');
const byCommits = others.filter((row) => COMMIT_EVIDENCE.some((evidence) => row.carried_by_evidence.includes(evidence)));
const issuesAll = d.allIssues.filter((issue) => !issue.pull_request);
const after = issuesAll.filter((issue) => issue.created_at >= BUILD.orchestratorStart);
const duringRun = after.filter((issue) => issue.created_at <= BUILD.planClosed);
const recount = [
  { what: 'PRs opened into the integration branch', dec_26: 113, now: into.length, kind: 'measured', rule: `PRs whose base is ${BUILD.integration} (pulls?state=all)` },
  { what: 'Merged', dec_26: 77, now: into.filter((row) => row.merged).length, kind: 'measured', rule: 'of those, merged is true' },
  { what: 'Closed unmerged', dec_26: 36, now: unmerged.length, kind: 'measured', rule: 'of those, state closed and merged false' },
  { what: 'Closed unmerged: spikes', dec_26: 8, now: spikes.length, kind: 'derived', rule: "kind is spike by core's policy (branch spike/** or title ^spike[(:])" },
  { what: 'Closed unmerged: others', dec_26: 28, now: others.length, kind: 'derived', rule: 'closed unmerged and not a spike' },
  { what: 'Closed unmerged: others whose head commit is in a merged PR', dec_26: '', now: byCommits.length, kind: 'derived', rule: 'carried_by_evidence holds "head commit", "earlier head commit" or "patches" (the Dec 26 table says "many carried in by a batch PR")' },
  { what: 'Still open', dec_26: '', now: into.filter((row) => row.state === 'open').length, kind: 'measured', rule: 'of those, state open' },
  { what: 'Batch PRs', dec_26: '', now: into.filter((row) => row.is_batch).length, kind: 'derived', rule: 'is_batch: head branch named *batch*, or two or more closed PRs carried in by their commits' },
  { what: 'Issues filed after the run began', dec_26: 102, now: after.length, kind: 'measured', rule: `issues (not PRs) created at or after ${BUILD.orchestratorStart}, up to when the cache was filled` },
  { what: 'Issues filed after the run began: still open', dec_26: 7, now: after.filter((issue) => issue.state === 'open').length, kind: 'measured', rule: 'of those, state open' },
  { what: 'Issues filed after the run began and before the plan closed', dec_26: '', now: duringRun.length, kind: 'measured', rule: `created from ${BUILD.orchestratorStart} to ${BUILD.planClosed}` },
  { what: 'Issues filed after the run began and before the plan closed: still open', dec_26: '', now: duringRun.filter((issue) => issue.state === 'open').length, kind: 'measured', rule: 'of those, state open' },
  { what: 'Sub-issues of the plan', dec_26: '', now: d.subIssues.length, kind: 'measured', rule: `issues/${BUILD.plan}/sub_issues` },
  { what: 'Sub-issues of the plan linked before the orchestrator started', dec_26: '', now: taskRows.filter((row) => row.planned_or_added === 'planned').length, kind: 'derived', rule: 'planned_or_added is planned' },
  { what: 'Commits on the first-parent line of the integration branch', dec_26: '', now: line.length, kind: 'measured', rule: `git rev-list --first-parent ${d.forkPoint.slice(0, 7)}..${d.integrationTip.slice(0, 7)}` },
  { what: 'PRs in the repository, all time', dec_26: 223, now: d.allPulls.length, kind: 'measured', rule: 'pulls?state=all' },
  { what: 'Sessions the orchestrator started', dec_26: 'More than 150', now: '', kind: '', rule: 'not in the GitHub half of the ledger' },
  { what: 'Orchestrator', dec_26: 'One session since December 24, 20:39 UTC', now: '', kind: '', rule: 'not in the GitHub half of the ledger' },
];
writeCsv('recount.csv', ['what', 'dec_26', 'now', 'kind', 'rule'], recount);

console.log(`\ntimeline events left out: ${[...dropped].map(([event, n]) => `${event} ${n}`).join(', ')}`);
console.log(`cache: ${JSON.stringify(cacheSpan())}`);
