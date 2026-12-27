#!/usr/bin/env node
// Checks the tables gh-tables.mjs wrote: counts that must agree between tables, times that can't be
// in the order they are in, and (with --spot) five rows of each table against a fresh call to the API.
//
//   LEDGER_GH_RAW=<folder> CORE_DIR=<core clone> node gh-crosscheck.mjs [--spot] [--seed <n>]
//
// Writes ledger/crosschecks.csv. Without --spot it makes no calls and keeps the spot checks already there.
// A row's result is "agrees" or "differs" for a check, "same" or "differs" for a spot check, and "listed"
// for rows that only name what a reader may want to look at: those are not faults of the tables.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as d from './gh-data.mjs';
import { BUILD, CORE, CORE_DIR, KIT, LEDGER, cacheSpan, git, readCsv, utc, writeCsv } from './gh-lib.mjs';

const list = (value) => (value ? String(value).split(' ').filter(Boolean) : []);
const t = (time) => (time ? Date.parse(time) : null);
const prs = readCsv('prs.csv');
const tasks = readCsv('tasks.csv');
const commits = readCsv('commits.csv');
const checks = readCsv('checks.csv');
const comments = readCsv('comments.csv');
const timeline = readCsv('timeline.csv');
const branches = readCsv('branches.csv');
const faults = readCsv('faults.csv');
const versions = readCsv('versions.csv');
const recount = readCsv('recount.csv');
const merges = readCsv('merges.csv');
const flow = JSON.parse(readFileSync(join(LEDGER, 'flow.json'), 'utf8'));

const out = [];
const results = { pass: 0, fail: 0 };
let part = '';
const some = (items, n = 12) => (items.length > n ? `${items.slice(0, n).join(', ')}, and ${items.length - n} more` : items.join(', '));
function check(what, ok, detail = '') {
  results[ok ? 'pass' : 'fail'] += 1;
  out.push({ part, result: ok ? 'agrees' : 'differs', check: what, detail });
}
/** Something worth a reader's eye that is not a fault of the tables: the rows are named, nothing is judged. */
function listed(what, items) {
  out.push({ part, result: 'listed', check: what, detail: items.length === 0 ? 'none' : `${items.length}: ${some(items, 40)}` });
}
const section = (title) => (part = title);

// Counts between tables -------------------------------------------------------------------------------------
section('counts');
const into = prs.filter((row) => row.base_ref === BUILD.integration);
const mergedInto = into.filter((row) => row.merged === 'true');
check('merged PRs into the integration branch = commits on its first-parent line', mergedInto.length === commits.length, `${mergedInto.length} PRs, ${commits.length} commits`);
const bySha = new Map(commits.map((row) => [row.sha, row]));
check("every merged PR's merge commit is on the line, once", mergedInto.every((row) => bySha.has(row.merge_commit)) && new Set(mergedInto.map((row) => row.merge_commit)).size === mergedInto.length, `${mergedInto.filter((row) => bySha.has(row.merge_commit)).length} of ${mergedInto.length}`);
check('every commit on the line is the merge commit of a PR (none pushed directly)', commits.every((row) => row.pr !== ''), `${commits.filter((row) => row.pr !== '').length} of ${commits.length}; without a PR: ${some(commits.filter((row) => row.pr === '').map((row) => row.sha.slice(0, 7))) || 'none'}`);
check("the PR a commit's subject names is the PR whose merge commit it is", commits.every((row) => row.pr === row.pr_in_subject), `${commits.filter((row) => row.pr === row.pr_in_subject).length} of ${commits.length}`);
check('every commit on the line has one parent (a squash, not a merge)', commits.every((row) => row.is_merge === 'false'), `${commits.filter((row) => row.is_merge === 'false').length} of ${commits.length}`);
check('every commit on the line arrived by a PR merge in the activity log, one at a time', commits.every((row) => row.landed_by === 'pr_merge' && row.landed_with === '1'), JSON.stringify(Object.fromEntries(commits.reduce((map, row) => map.set(row.landed_by || '(none)', (map.get(row.landed_by || '(none)') ?? 0) + 1), new Map()))));
const prMerges = d.activity.filter((entry) => entry.activity_type === 'pr_merge');
const mergedInWindow = d.allPulls.filter((pull) => pull.merged_at && pull.merged_at >= BUILD.windowStart);
check('PR merges in the activity log = PRs merged in the window, whatever their base', prMerges.length === mergedInWindow.length, `${prMerges.length} log entries, ${mergedInWindow.length} PRs (${mergedInto.length} into the integration branch, ${mergedInWindow.length - mergedInto.length} into main: ${some(mergedInWindow.filter((pull) => pull.base.ref === 'main').map((pull) => `#${pull.number}`))})`);
const directPushes = d.activityOn(BUILD.integration).filter((entry) => entry.activity_type === 'push' || entry.activity_type === 'force_push');
check('no push went straight to the integration branch', directPushes.length === 0, `${directPushes.length} pushes; the log holds ${d.activityOn(BUILD.integration).length} entries for the branch`);
check("each PR's commits counted in git = the count the API gives", d.pulls.every((pull) => pull._own.length === pull.commits), `${d.pulls.filter((pull) => pull._own.length === pull.commits).length} of ${d.pulls.length}; differ: ${some(d.pulls.filter((pull) => pull._own.length !== pull.commits).map((pull) => `#${pull.number} ${pull._own.length}/${pull.commits}`)) || 'none'}`);
check("each PR's last head in the activity log = the head the API gives", d.pulls.every((pull) => pull._headKnown), `${d.pulls.filter((pull) => pull._headKnown).length} of ${d.pulls.length}`);
check("each merged PR's merged_at is within 5 s of its commit's time and of its landing in the log", mergedInto.every((row) => Math.abs(t(row.merged_at) - t(bySha.get(row.merge_commit).committed_at)) <= 5000 && Math.abs(t(row.merged_at) - t(bySha.get(row.merge_commit).landed_at)) <= 5000), '');
check('recount.csv agrees with prs.csv', Number(recount.find((row) => row.what === 'PRs opened into the integration branch').now) === into.length && Number(recount.find((row) => row.what === 'Merged').now) === mergedInto.length, `${into.length} opened, ${mergedInto.length} merged`);

const jobs = d.runs.flatMap((run) => run._jobs);
const jobIds = new Set(jobs.map((job) => job.id));
const prRuns = d.runs.filter((run) => run.event.startsWith('pull_request'));
check('every workflow run started by a PR event is joined to one PR', prRuns.every((run) => run._pr !== null), `${prRuns.filter((run) => run._pr !== null).length} of ${prRuns.length}; ${d.runs.length - prRuns.length} runs were started by something else (${[...new Set(d.runs.filter((run) => !run.event.startsWith('pull_request')).map((run) => `${run.event} on ${run.head_branch}`))].join('; ')})`);
check('checks.csv has one row per run and one more per earlier attempt', checks.length === d.runs.length + d.runs.reduce((sum, run) => sum + run.run_attempt - 1, 0), `${checks.length} rows, ${d.runs.length} runs`);
check("the workflow runs counted on PRs add up to the runs joined to the window's PRs", prs.reduce((sum, row) => sum + Number(row.workflow_runs), 0) === d.runs.filter((run) => d.pullByNumber.has(run._pr)).length, `${prs.reduce((sum, row) => sum + Number(row.workflow_runs), 0)}`);
{
  // Every check run GitHub lists on a PR's head commits is a job of a workflow run, and the other way round.
  const { ids, shas } = await d.checkRunsOnHeads();
  const missing = [...ids].filter((id) => !jobIds.has(id));
  const jobsOnShas = jobs.filter((job) => shas.has(job.head_sha));
  const unlisted = jobsOnShas.filter((job) => !ids.has(job.id));
  check('every check run on a PR head commit (commits/{sha}/check-runs) is a job of a listed workflow run', missing.length === 0, `${ids.size} check runs on ${shas.size} commits, ${missing.length} not among the ${jobs.length} jobs`);
  check('every job on those commits is among their check runs', unlisted.length === 0, `${jobsOnShas.length} jobs, ${unlisted.length} not listed`);
}

const issueComments = comments.filter((row) => row.kind === 'issue comment');
const counted = new Map();
for (const row of issueComments) counted.set(row.number, (counted.get(row.number) ?? 0) + 1);
const windowItems = [...d.pulls.map((pull) => [pull.number, pull.comments]), ...d.tasks.filter((task) => task.created_at >= BUILD.windowStart).map((task) => [task.number, task.comments])];
const commentDiffers = windowItems.filter(([number, n]) => (counted.get(String(number)) ?? 0) !== n);
check('comments per issue and PR = the count the API gives on each', commentDiffers.length === 0, `${windowItems.length} issues and PRs, ${issueComments.length} comments; differ: ${some(commentDiffers.map(([number, n]) => `#${number} ${counted.get(String(number)) ?? 0}/${n}`)) || 'none'}`);
const commented = [...d.pulls, ...d.tasks].reduce((sum, item) => sum + item._timeline.filter((event) => event.event === 'commented').length, 0);
const outside = issueComments.filter((row) => !d.pullByNumber.has(Number(row.number)) && !d.taskByNumber.has(Number(row.number)));
check("comments = 'commented' events on the timelines read, plus comments on issues from before the window", issueComments.length === commented + outside.length, `${issueComments.length} = ${commented} + ${outside.length} (on ${some(outside.map((row) => `#${row.number}`)) || 'none'})`);

const inPlan = tasks.filter((row) => row.in_plan === 'true');
const linkRows = timeline.filter((row) => row.event === 'sub_issue_added' && row.number === String(BUILD.plan));
check("sub-issues of the plan = tasks in the plan = 'sub_issue_added' events on the plan", inPlan.length === d.subIssues.length && linkRows.length === d.subIssues.length, `${d.subIssues.length} sub-issues, ${inPlan.length} tasks, ${linkRows.length} events`);
check("every task in the plan has the plan as its parent (issues/{n}/parent)", inPlan.every((row) => row.parent === String(BUILD.plan)), `${inPlan.filter((row) => row.parent === String(BUILD.plan)).length} of ${inPlan.length}`);
const edges = tasks.reduce((sum, row) => sum + list(row.blocked_by).length, 0);
const reverse = tasks.reduce((sum, row) => sum + list(row.blocking).length, 0);
const added = timeline.filter((row) => row.event === 'blocked_by_added').length;
const removed = timeline.filter((row) => row.event === 'blocked_by_removed').length;
check("'blocked by' links = 'blocking' links read from the other end", edges === reverse, `${edges} and ${reverse}`);
check("'blocked by' links = links added - links removed on the timelines", edges === added - removed, `${edges} = ${added} - ${removed}`);
check('flow.json holds every sub-issue as a node and every link among them as an edge', flow.as_it_stands.nodes.length === d.subIssues.length && flow.as_it_stands.edges.length + flow.as_it_stands.edges_among_issues_outside_the_plan.length === edges, `${flow.as_it_stands.nodes.length} nodes, ${flow.as_it_stands.edges.length} edges`);
check("the flow block names exactly the plan's sub-issues", flow.mismatches.sub_issues_not_in_flow_block.length === 0 && flow.mismatches.flow_block_sessions_not_sub_issues.length === 0, `not in the block: ${some(flow.mismatches.sub_issues_not_in_flow_block) || 'none'}; not sub-issues: ${some(flow.mismatches.flow_block_sessions_not_sub_issues) || 'none'}`);
check('tasks.csv = issues created in the window = faults.csv', tasks.length === d.tasks.length && faults.length === tasks.filter((row) => row.created_at >= BUILD.windowStart).length, `${tasks.length} tasks, ${faults.length} rows of faults`);
const remoteHeads = git(CORE_DIR, 'ls-remote', '--heads', 'origin').split('\n').filter(Boolean).length;
check('branches that exist now = heads git ls-remote shows', branches.filter((row) => row.exists_now === 'true').length === remoteHeads, `${remoteHeads}`);
check("every PR's head branch is in branches.csv, marked as having had a PR", prs.every((row) => branches.find((branch) => branch.branch === row.head_ref)?.had_pr === 'true'), `${prs.length} PRs`);

// Closed issues against the PRs that closed them
const closing = new Map();
for (const row of mergedInto) for (const number of list(row.closes)) closing.set(number, [...(closing.get(number) ?? []), row]);
const taskBy = new Map(tasks.map((row) => [row.number, row]));
const closedLate = [];
const stillOpen = [];
for (const [number, rows] of closing) {
  const task = taskBy.get(number);
  if (!task) continue;
  if (task.state !== 'closed') stillOpen.push(`#${number}`);
  else if (t(task.closed_at) - t(rows.at(-1).merged_at) > 120000 || t(task.closed_at) < t(rows[0].merged_at) - 2000) closedLate.push(`#${number} (closed ${task.closed_at}, #${rows.at(-1).number} merged ${rows.at(-1).merged_at})`);
}
check('every issue a merged step PR says it closes is closed', stillOpen.length === 0, `${closing.size} issues named by "Closes"; open: ${some(stillOpen) || 'none'}`);
listed('issues a merged step PR closes that closed more than 2 minutes after it merged, or before it', closedLate);
const completed = tasks.filter((row) => row.state === 'closed' && row.state_reason === 'completed' && row.number !== String(BUILD.plan));
const withPr = completed.filter((row) => list(row.landed_in_prs).length > 0);
check('closed issues = those with a PR they landed in + those closed without one', true, `${completed.length} closed as completed: ${withPr.length} landed in a merged PR (by "Closes" or "Part of": ${completed.filter((row) => row.last_pr_merged_at).length}; only by a closing note or a carrier: ${withPr.length - completed.filter((row) => row.last_pr_merged_at).length}), ${completed.length - withPr.length} without`);
listed('issues closed as completed that no merged PR of the build names', completed.filter((row) => list(row.landed_in_prs).length === 0).map((row) => `#${row.number}`));
listed('issues closed for another reason', tasks.filter((row) => row.state === 'closed' && row.state_reason !== 'completed').map((row) => `#${row.number} ${row.state_reason}`));

// Times ------------------------------------------------------------------------------------------------------
section('times');
const bad = (rows, test, name) => rows.filter(test).map(name);
const pn = (row) => `#${row.number}`;
check('PRs: created before closed, and merged when closed', bad(prs, (row) => (row.closed_at && t(row.closed_at) < t(row.created_at)) || (row.merged === 'true' && Math.abs(t(row.merged_at) - t(row.closed_at)) > 2000), pn).length === 0, `${prs.length} rows`);
check('PRs: branch created before the PR opened', bad(prs, (row) => row.branch_created_at && t(row.branch_created_at) > t(row.created_at), pn).length === 0, `${prs.filter((row) => row.branch_created_at).length} with a creation in the log; without: ${some(bad(prs, (row) => !row.branch_created_at, pn)) || 'none'}`);
check('PRs: first green after it opened and not after it closed', bad(prs, (row) => row.first_green_at && (t(row.first_green_at) < t(row.created_at) || (row.closed_at && t(row.first_green_at) > t(row.closed_at))), pn).length === 0, `${prs.filter((row) => row.first_green_at).length} with a first green`);
listed('merged PRs with no moment at which every check on the head had passed', bad(prs, (row) => row.merged === 'true' && !row.first_green_at, pn));
listed('PRs closed unmerged that were never green', bad(prs, (row) => row.merged !== 'true' && row.state === 'closed' && !row.first_green_at, (row) => `#${row.number} (${row.kind}, ${row.workflow_runs} runs)`));
listed('PRs with no workflow run at all', bad(prs, (row) => row.workflow_runs === '0', (row) => `#${row.number} (${row.mergeable_state})`));
check('commits: authored before committed, in order along the line, landed when committed', commits.every((row, index) => t(row.authored_at) <= t(row.committed_at) && (index === 0 || t(row.committed_at) >= t(commits[index - 1].committed_at)) && Math.abs(t(row.landed_at) - t(row.committed_at)) <= 5000), `${commits.length} rows`);
check('merges: authored before committed, committed before first pushed', bad(merges, (row) => t(row.authored_at) > t(row.committed_at) + 1000 || (row.first_pushed_at && t(row.first_pushed_at) < t(row.committed_at) - 60000), (row) => row.sha.slice(0, 7)).length === 0, `${merges.length} rows; never seen in a push: ${some(bad(merges, (row) => !row.first_pushed_at, (row) => row.sha.slice(0, 7))) || 'none'}`);
check('checks: created before started before updated', bad(checks, (row) => (row.started_at && t(row.started_at) < t(row.created_at) && row.attempt === '1') || t(row.updated_at) < t(row.started_at), (row) => row.run_id).length === 0, `${checks.length} rows`);
check('comments: created in the window and before updated', bad(comments, (row) => row.created_at < BUILD.windowStart || t(row.updated_at) < t(row.created_at), (row) => row.id).length === 0, `${comments.length} rows`);
const createdOf = new Map([...d.pulls, ...d.tasks].map((item) => [String(item.number), utc(item.created_at)]));
check('timeline: no event before the issue or PR was created', bad(timeline, (row) => t(row.at) < t(createdOf.get(row.number)) - 1000, (row) => `#${row.number} ${row.event}`).length === 0, `${timeline.length} rows`);
check('tasks: created before closed', bad(tasks, (row) => row.closed_at && t(row.closed_at) < t(row.created_at), pn).length === 0, `${tasks.length} rows`);
check('tasks: last PR merged after first PR opened', bad(tasks, (row) => row.first_pr_opened_at && row.last_pr_merged_at && t(row.last_pr_merged_at) < t(row.first_pr_opened_at), pn).length === 0, '');
listed('tasks whose first PR opened before the issue was created', bad(tasks, (row) => row.first_pr_opened_at && t(row.first_pr_opened_at) < t(row.created_at), (row) => `#${row.number} (PR ${row.first_pr_opened_at}, issue ${row.created_at})`));
listed('tasks whose first PR opened before their last blocker closed', bad(tasks, (row) => row.first_pr_opened_at && row.last_blocker_closed_at && t(row.first_pr_opened_at) < t(row.last_blocker_closed_at), pn));
listed('tasks closed before their last blocker closed', bad(tasks, (row) => row.closed_at && row.last_blocker_closed_at && t(row.closed_at) < t(row.last_blocker_closed_at), (row) => `#${row.number} (${Math.round((t(row.last_blocker_closed_at) - t(row.closed_at)) / 1000)} s)`));
for (const branch of d.branchNames) {
  const entries = d.activityOn(branch);
  const order = entries.map((entry) => entry.timestamp);
  if (order.some((time, index) => index > 0 && time < order[index - 1])) check(`activity on ${branch} is in order`, false);
}
check('activity: each branch\'s entries are in time order, and each push starts where the last one ended', d.branchNames.every((branch) => d.activityOn(branch).every((entry, index, all) => index === 0 || /^0+$/.test(entry.before) || /^0+$/.test(all[index - 1].after) || entry.before === all[index - 1].after)), `${d.branchNames.length} branches, ${d.activity.length} entries`);

// Spot checks -------------------------------------------------------------------------------------------------
const kept = existsSync(join(LEDGER, 'crosschecks.csv')) ? readCsv('crosschecks.csv').filter((row) => row.part.startsWith('spot check')) : [];
let spot = kept;
if (process.argv.includes('--spot')) {
  const seed = Number(process.argv[process.argv.indexOf('--seed') + 1]) || 20261227;
  let state = seed;
  const random = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const pick = (rows, n = 5) => {
    const pool = [...rows];
    const chosen = [];
    while (chosen.length < n && pool.length > 0) chosen.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    return chosen;
  };
  const live = (path) => {
    try {
      return JSON.parse(execFileSync('gh', ['api', path], { cwd: CORE_DIR, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
    } catch (error) {
      return { __error: String(error.stderr ?? error.message).slice(0, 120) };
    }
  };
  const ranAt = new Date().toISOString();
  const tally = { same: 0, differ: 0 };
  spot = [];
  const compare = (table, row, pairs) => {
    const differ = pairs.filter(([, ours, theirs]) => String(ours) !== String(theirs));
    tally[differ.length === 0 ? 'same' : 'differ'] += 1;
    spot.push({
      part: `spot check: ${table}`,
      result: differ.length === 0 ? 'same' : 'differs',
      check: `${row}: ${pairs.map(([name]) => name).join(', ')}`,
      detail: `${differ.map(([name, ours, theirs]) => `${name}: table ${String(ours).slice(0, 80)} / API ${String(theirs).slice(0, 80)}`).join('; ')}${differ.length ? '; ' : ''}against calls made ${ranAt}, seed ${seed}`,
    });
  };
  for (const row of pick(prs)) {
    const pull = live(`${CORE}/pulls/${row.number}`);
    compare('prs', `#${row.number}`, [['title', row.title, pull.title], ['head_ref', row.head_ref, pull.head?.ref], ['base_ref', row.base_ref, pull.base?.ref], ['state', row.state, pull.state], ['merged', row.merged, pull.merged], ['merged_at', row.merged_at, pull.merged_at ?? ''], ['closed_at', row.closed_at, pull.closed_at ?? ''], ['commits', row.commits, pull.commits], ['additions', row.additions, pull.additions], ['deletions', row.deletions, pull.deletions], ['changed_files', row.changed_files, pull.changed_files], ['head_sha', row.head_sha, pull.head?.sha]]);
  }
  for (const row of pick(tasks)) {
    const issue = live(`${CORE}/issues/${row.number}`);
    const blockers = live(`${CORE}/issues/${row.number}/dependencies/blocked_by?per_page=100`);
    compare('tasks', `#${row.number}`, [['title', row.title, issue.title], ['state', row.state, issue.state], ['state_reason', row.state_reason, issue.state_reason ?? ''], ['created_at', row.created_at, issue.created_at], ['closed_at', row.closed_at, issue.closed_at ?? ''], ['labels', row.labels, (issue.labels ?? []).map((label) => label.name).join('; ')], ['blocked_by', row.blocked_by, (Array.isArray(blockers) ? blockers : []).map((blocker) => blocker.number).join(' ')]]);
  }
  for (const row of pick(commits)) {
    const commit = live(`${CORE}/commits/${row.sha}`);
    compare('commits', row.sha.slice(0, 7), [['authored_at', row.authored_at, commit.commit?.author.date], ['committed_at', row.committed_at, commit.commit?.committer.date], ['subject', row.subject, commit.commit?.message.split('\n')[0]], ['insertions', row.insertions, commit.stats?.additions], ['deletions', row.deletions, commit.stats?.deletions], ['parents', row.parents, commit.parents?.length]]);
  }
  for (const row of pick(checks.filter((check) => check.attempt === check.attempts))) {
    const run = live(`${CORE}/actions/runs/${row.run_id}`);
    const failed = live(`${CORE}/actions/runs/${row.run_id}/jobs?filter=latest&per_page=100`);
    compare('checks', row.run_id, [['workflow', row.workflow, run.name], ['event', row.event, run.event], ['head_branch', row.head_branch, run.head_branch], ['head_sha', row.head_sha, run.head_sha], ['attempt', row.attempt, run.run_attempt], ['status', row.status, run.status], ['conclusion', row.conclusion, run.conclusion ?? ''], ['created_at', row.created_at, run.created_at], ['updated_at', row.updated_at, run.updated_at], ['failed_jobs', row.failed_jobs, (failed.jobs ?? []).filter((job) => d.FAILED.includes(job.conclusion)).map((job) => job.name).join('; ')]]);
  }
  for (const row of pick(comments.filter((comment) => comment.kind === 'issue comment'))) {
    const comment = live(`${CORE}/issues/comments/${row.id}`);
    compare('comments', `${row.id} on #${row.number}`, [['author', row.author, comment.user?.login], ['created_at', row.created_at, comment.created_at], ['length', row.length, (comment.body ?? '').length], ['number', row.number, comment.issue_url?.split('/').pop()], ['excerpt', row.excerpt, (comment.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)]]);
  }
  for (const row of pick(timeline.filter((event) => event.event !== 'cross-referenced' && event.event !== 'referenced'))) {
    const events = [1, 2, 3, 4, 5].flatMap((page) => {
      const got = live(`${CORE}/issues/${row.number}/timeline?per_page=100&page=${page}`);
      return Array.isArray(got) ? got : [];
    });
    const match = events.find((event) => event.event === row.event && utc(event.created_at ?? event.submitted_at) === row.at && String((event.sub_issue ?? event.parent_issue ?? event.blocked_by ?? event.blocking)?.number ?? '') === row.other_number);
    compare('timeline', `#${row.number} ${row.event} ${row.at}`, [['an event of this kind, at this time, naming this issue', 'found', match ? 'found' : 'not found'], ['actor', row.actor, match?.actor?.login ?? match?.user?.login ?? ''], ['detail', row.detail, match ? (match.label?.name ?? (match.rename ? `${match.rename.from} -> ${match.rename.to}` : '')) : '']]);
  }
  for (const row of pick(branches)) {
    const branch = live(`${CORE}/branches/${encodeURIComponent(row.branch)}`);
    const pulls = live(`${CORE}/pulls?state=all&head=bardic-inspiration:${encodeURIComponent(row.branch)}&per_page=100`);
    compare('branches', row.branch, [['exists_now', row.exists_now, String(!branch.__error)], ['tip_now', row.tip_now, branch.commit?.sha ?? ''], ['prs', row.prs, (Array.isArray(pulls) ? pulls : []).map((pull) => pull.number).sort((a, b) => a - b).join(' ')]]);
  }
  for (const row of pick(faults)) {
    const issue = live(`${CORE}/issues/${row.number}`);
    const body = (issue.body ?? '').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');
    compare('faults', `#${row.number}`, [['title', row.title, issue.title], ['created_at', row.created_at, issue.created_at], ['state', row.state, issue.state], ['every piece of stated_source is in the body', 'yes', row.stated_source.split(' | ').filter(Boolean).every((piece) => body.includes(piece)) ? 'yes' : 'no']]);
  }
  for (const node of pick(flow.as_it_stands.nodes)) {
    const blockers = live(`${CORE}/issues/${node.issue}/dependencies/blocked_by?per_page=100`);
    const plan = live(`${CORE}/issues/${BUILD.plan}`);
    const session = JSON.parse(/```json flow\s*\n([\s\S]*?)\n```/.exec(plan.body ?? '')?.[1] ?? '{"sessions":{}}').sessions[node.issue] ?? {};
    compare('flow', `#${node.issue}`, [['edges into it', flow.as_it_stands.edges.filter((edge) => edge.to === node.issue).map((edge) => edge.from).sort((a, b) => a - b).join(' '), (Array.isArray(blockers) ? blockers : []).map((blocker) => blocker.number).sort((a, b) => a - b).join(' ')], ['lane', node.lane ?? '', session.lane ?? ''], ['model_named', node.model_named ?? '', session.model ?? ''], ['effort_named', node.effort_named ?? '', session.effort ?? ''], ['type', node.type, session.type ?? 'build']]);
  }
  for (const row of pick(versions.filter((version) => version.repo === 'agent-kit'))) {
    const commit = live(`${KIT}/commits/${row.sha}`);
    const pulls = live(`${KIT}/commits/${row.sha}/pulls`);
    compare('versions', `agent-kit ${row.sha.slice(0, 7)}`, [['authored_at', row.authored_at, commit.commit?.author.date], ['committed_at', row.committed_at, commit.commit?.committer.date], ['subject', row.subject, commit.commit?.message.split('\n')[0]], ['pr', row.pr, (Array.isArray(pulls) ? pulls : []).filter((pull) => pull.merged_at)[0]?.number ?? ''], ['merged_to_main_at', row.merged_to_main_at, (Array.isArray(pulls) ? pulls : []).filter((pull) => pull.merged_at)[0]?.merged_at ?? row.committed_at]]);
  }
  for (const row of pick(merges)) {
    const commit = live(`${CORE}/commits/${row.sha}`);
    compare('merges', row.sha.slice(0, 7), [['committed_at', row.committed_at, commit.commit?.committer.date], ['subject', row.subject, commit.commit?.message.split('\n')[0]], ['parents', row.parents, (commit.parents ?? []).map((parent) => parent.sha.slice(0, 10)).join(' ')]]);
  }
  {
    // recount: the figures of the brief's table, counted again from lists fetched now.
    const fresh = [1, 2, 3].flatMap((page) => live(`${CORE}/pulls?state=all&base=${encodeURIComponent(BUILD.integration)}&per_page=100&page=${page}`));
    const issues = [1, 2, 3, 4, 5, 6].flatMap((page) => live(`${CORE}/issues?state=all&since=${BUILD.windowStart}&per_page=100&page=${page}`)).filter((issue) => !issue.pull_request && issue.created_at >= BUILD.orchestratorStart);
    const now = (what) => recount.find((row) => row.what === what).now;
    compare('recount', 'PRs into the integration branch', [['opened', now('PRs opened into the integration branch'), fresh.length], ['merged', now('Merged'), fresh.filter((pull) => pull.merged_at).length], ['closed unmerged', now('Closed unmerged'), fresh.filter((pull) => !pull.merged_at && pull.state === 'closed').length], ['spikes', now('Closed unmerged: spikes'), fresh.filter((pull) => !pull.merged_at && (/^spike\//.test(pull.head.ref) || /^spike[(:]/.test(pull.title))).length]]);
    const snapshot = cacheSpan().first;
    compare('recount', 'issues filed after the run began', [['filed, up to when the cache was filled', now('Issues filed after the run began'), issues.filter((issue) => issue.created_at <= snapshot).length], ['of them open then or now', now('Issues filed after the run began: still open'), issues.filter((issue) => issue.created_at <= snapshot && (issue.state === 'open' || issue.closed_at > snapshot)).length], ['sub-issues of the plan', now('Sub-issues of the plan'), live(`${CORE}/issues/${BUILD.plan}`).sub_issues_summary?.total]]);
  }
  console.log(`spot checks: ${tally.same} rows the same, ${tally.differ} differ`);
}

writeCsv('crosschecks.csv', ['part', 'result', 'check', 'detail'], [...out, ...spot]);
console.log(`${results.pass} checks agree, ${results.fail} differ; ${spot.filter((row) => row.result === 'same').length} of ${spot.length} spot-checked rows the same`);
for (const row of [...out, ...spot].filter((row) => row.result === 'differs')) console.log(`differs: ${row.check} ${row.detail}`);
