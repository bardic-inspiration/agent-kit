#!/usr/bin/env node
// Fills the cache with everything the GitHub half of the ledger reads. Read only: every call is a GET.
//
//   LEDGER_GH_RAW=<folder> CORE_DIR=<core clone> node gh-fetch.mjs
//
// A rerun makes no calls for what the cache already holds. gh-tables.mjs builds the tables from it.

import { BUILD, CORE, KIT, api, cursorPages, inWindow, pages, pool, runDays, stats, core, coreOk } from './gh-lib.mjs';

const problems = [];
const note = (what, result) => {
  if (!result.ok) problems.push(`${what}: ${result.status} ${result.error ?? ''}`.trim());
  return result;
};

// The lists --------------------------------------------------------------------------------------
const pulls = note('pulls', await pages(`${CORE}/pulls?state=all&sort=created&direction=desc`)).items;
const issues = note('issues', await pages(`${CORE}/issues?state=all&sort=created&direction=desc`)).items;
const subIssues = note('sub-issues of the plan', await pages(`${CORE}/issues/${BUILD.plan}/sub_issues`)).items;
note('issue comments', await pages(`${CORE}/issues/comments?since=${BUILD.windowStart}&sort=created&direction=asc`));
note('review comments', await pages(`${CORE}/pulls/comments?since=${BUILD.windowStart}&sort=created&direction=asc`));
note('workflows', await api(`${CORE}/actions/workflows`));
const activity = note('activity', await cursorPages(`${CORE}/activity?per_page=100`, { stop: (page) => page.some((entry) => entry.timestamp < BUILD.windowStart) })).items;

// Workflow runs, a day at a time: the API returns at most 1,000 runs for one query.
const runs = [];
for (const from of runDays()) {
  const listed = note(`runs of ${from}`, await pages(`${CORE}/actions/runs?created=${from}T00:00:00Z..${from}T23:59:59Z`, { pick: (data) => data.workflow_runs }));
  if (listed.items.length >= 1000) problems.push(`runs of ${from}: 1,000 or more, so some may be missing`);
  runs.push(...listed.items.filter((run) => inWindow(run.created_at)));
}

const windowPulls = pulls.filter((pull) => inWindow(pull.created_at));
const pullNumbers = new Set(pulls.map((pull) => pull.number));
const windowIssues = issues.filter((issue) => !issue.pull_request && inWindow(issue.created_at));
const taskNumbers = [...new Set([BUILD.plan, 472, ...subIssues.map((issue) => issue.number), ...windowIssues.map((issue) => issue.number)])].sort((a, b) => a - b);
console.log(`${windowPulls.length} PRs and ${windowIssues.length} issues in the window; ${subIssues.length} sub-issues; ${runs.length} runs; ${activity.length} activity entries`);

// Per PR -----------------------------------------------------------------------------------------
await pool(windowPulls, async (pull) => {
  note(`PR ${pull.number}`, await api(`${CORE}/pulls/${pull.number}`));
  note(`PR ${pull.number} commits`, await pages(`${CORE}/pulls/${pull.number}/commits`));
  note(`PR ${pull.number} reviews`, await pages(`${CORE}/pulls/${pull.number}/reviews`));
  note(`PR ${pull.number} timeline`, await pages(`${CORE}/issues/${pull.number}/timeline`));
});

// Per task ---------------------------------------------------------------------------------------
await pool(taskNumbers, async (number) => {
  note(`issue ${number} timeline`, await pages(`${CORE}/issues/${number}/timeline`));
  note(`issue ${number} blocked_by`, await pages(`${CORE}/issues/${number}/dependencies/blocked_by`));
  note(`issue ${number} blocking`, await pages(`${CORE}/issues/${number}/dependencies/blocking`));
  // 404 means the issue has no parent, so it is not a problem.
  await api(`${CORE}/issues/${number}/parent`);
});
// Sub-issues of any other issue of the window that has some.
await pool(
  windowIssues.filter((issue) => issue.number !== BUILD.plan && (issue.sub_issues_summary?.total ?? 0) > 0),
  async (issue) => note(`sub-issues of ${issue.number}`, await pages(`${CORE}/issues/${issue.number}/sub_issues`)),
);

// Per run ----------------------------------------------------------------------------------------
await pool(runs, async (run) => {
  note(`run ${run.id} jobs`, await pages(`${CORE}/actions/runs/${run.id}/jobs?filter=all`, { pick: (data) => data.jobs }));
  for (let attempt = 1; attempt < run.run_attempt; attempt += 1) note(`run ${run.id} attempt ${attempt}`, await api(`${CORE}/actions/runs/${run.id}/attempts/${attempt}`));
});

// Per head commit --------------------------------------------------------------------------------
// Every commit that was the head of a PR's branch: what each push left there, and each PR's commits.
const headRefs = new Set(windowPulls.map((pull) => `refs/heads/${pull.head.ref}`));
const shas = new Set();
for (const entry of activity) if (headRefs.has(entry.ref) && !/^0+$/.test(entry.after)) shas.add(entry.after);
for (const pull of windowPulls) {
  shas.add(pull.head.sha);
  const commits = await pages(`${CORE}/pulls/${pull.number}/commits`);
  for (const commit of commits.items) shas.add(commit.sha);
}
await pool([...shas], async (sha) => note(`check runs of ${sha.slice(0, 7)}`, await pages(`${CORE}/commits/${sha}/check-runs?filter=all`, { pick: (data) => data.check_runs })));

// agent-kit --------------------------------------------------------------------------------------
note('kit commits', await pages(`${KIT}/commits?sha=main&since=2026-12-23T00:00:00Z`));
const kitPulls = note('kit pulls', await pages(`${KIT}/pulls?state=all&sort=created&direction=desc`)).items;
await pool(kitPulls.filter((pull) => (pull.merged_at ?? pull.created_at) >= '2026-12-23'), async (pull) => note(`kit PR ${pull.number} commits`, await pages(`${KIT}/pulls/${pull.number}/commits`)));

// git: every PR's head, so that ancestry and patches can be compared without the API ---------------
if (!coreOk('rev-parse', '--verify', '-q', 'refs/remotes/pull/471/head')) {
  console.log('fetching refs/pull/*/head into the clone');
  core('fetch', '--quiet', 'origin', '+refs/pull/*/head:refs/remotes/pull/*/head');
}
// Commits that a push left on a branch and that nothing reaches now: ask for each by name.
const missing = [...new Set(activity.flatMap((entry) => [entry.before, entry.after]))].filter((sha) => !/^0+$/.test(sha) && !coreOk('cat-file', '-e', `${sha}^{commit}`));
let fetched = 0;
for (const sha of missing) {
  if (coreOk('fetch', '--quiet', 'origin', sha)) fetched += 1;
}
console.log(`${missing.length} pushed commits were not in the clone; fetched ${fetched} by name`);

console.log(`calls made: ${stats.calls}; read from the cache: ${stats.cached}`);
if (problems.length > 0) {
  console.log(`\n${problems.length} calls GitHub refused:`);
  for (const problem of problems) console.log(`  ${problem}`);
}
