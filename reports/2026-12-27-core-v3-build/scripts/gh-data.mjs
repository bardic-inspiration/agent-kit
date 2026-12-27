// Everything the tables are computed from, read once from the cache and from git. gh-tables.mjs writes
// the tables; gh-crosscheck.mjs checks them. Nothing here is written to the ledger.

import { execFileSync } from 'node:child_process';
import { classify, resolvePolicy } from '../../../scripts/lib/policy.mjs';
import { closedIssues } from '../../../scripts/lib/description.mjs';
import { BUILD, CORE, CORE_DIR, KIT, api, cachedPaths, core, coreOk, cursorPages, inWindow, pages, pool, runDays, utc } from './gh-lib.mjs';

const list = async (path, pick) => {
  const result = await pages(path, pick ? { pick } : {});
  if (!result.ok) throw new Error(`${path}: ${result.status} ${result.error}. Run gh-fetch.mjs first.`);
  return result.items;
};

// GitHub ---------------------------------------------------------------------------------------------
export const allPulls = await list(`${CORE}/pulls?state=all&sort=created&direction=desc`);
export const allIssues = await list(`${CORE}/issues?state=all&sort=created&direction=desc`);
export const subIssues = await list(`${CORE}/issues/${BUILD.plan}/sub_issues`);
export const issueComments = (await list(`${CORE}/issues/comments?since=${BUILD.windowStart}&sort=created&direction=asc`)).filter((comment) => inWindow(comment.created_at));
export const reviewComments = (await list(`${CORE}/pulls/comments?since=${BUILD.windowStart}&sort=created&direction=asc`)).filter((comment) => inWindow(comment.created_at));

// Newest first as the API gives it; reversed, entries of one second keep the order they happened in.
export const activity = (await cursorPages(`${CORE}/activity?per_page=100`, { stop: (page) => page.some((entry) => entry.timestamp < BUILD.windowStart) })).items
  .filter((entry) => inWindow(entry.timestamp))
  .reverse();

export const runs = [];
for (const day of runDays()) {
  runs.push(...(await list(`${CORE}/actions/runs?created=${day}T00:00:00Z..${day}T23:59:59Z`, (data) => data.workflow_runs)).filter((run) => inWindow(run.created_at)));
}
runs.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
await pool(runs, async (run) => {
  run._jobs = await list(`${CORE}/actions/runs/${run.id}/jobs?filter=all`, (data) => data.jobs);
  run._attempts = [];
  for (let attempt = 1; attempt < run.run_attempt; attempt += 1) run._attempts.push((await api(`${CORE}/actions/runs/${run.id}/attempts/${attempt}`)).data);
});

/** Every PR created in the window, with its commits as the API lists them (250 at most), reviews and timeline. */
export const pulls = await pool(
  allPulls.filter((pull) => inWindow(pull.created_at)).sort((a, b) => a.number - b.number),
  async (listed) => {
    const pull = (await api(`${CORE}/pulls/${listed.number}`)).data;
    pull._apiCommits = await list(`${CORE}/pulls/${pull.number}/commits`);
    pull._reviews = await list(`${CORE}/pulls/${pull.number}/reviews`);
    pull._timeline = await list(`${CORE}/issues/${pull.number}/timeline`);
    return pull;
  },
);
export const pullByNumber = new Map(pulls.map((pull) => [pull.number, pull]));
export const isPull = (number) => allPulls.some((pull) => pull.number === number);

/** Every issue that is a sub-issue of the plan or was created in the window, and the plan itself. */
const subIssueNumbers = new Set(subIssues.map((issue) => issue.number));
export const tasks = await pool(
  allIssues.filter((issue) => !issue.pull_request && (issue.number === BUILD.plan || subIssueNumbers.has(issue.number) || inWindow(issue.created_at))).sort((a, b) => a.number - b.number),
  async (issue) => {
    const blockedBy = await pages(`${CORE}/issues/${issue.number}/dependencies/blocked_by`);
    const blocking = await pages(`${CORE}/issues/${issue.number}/dependencies/blocking`);
    const parent = await api(`${CORE}/issues/${issue.number}/parent`);
    return {
      ...issue,
      _timeline: await list(`${CORE}/issues/${issue.number}/timeline`),
      _blockedBy: blockedBy.ok ? blockedBy.items : null,
      _blocking: blocking.ok ? blocking.items : null,
      _parent: parent.ok ? parent.data.number : null,
      _parentStatus: parent.status,
    };
  },
);
export const taskByNumber = new Map(tasks.map((task) => [task.number, task]));
export const isSubIssue = (number) => subIssueNumbers.has(number);

// The policy, as core's final commit holds it ------------------------------------------------------------
export const policy = resolvePolicy(JSON.parse(core('show', `${BUILD.finalMerge}:.agents/kit.json`)));
export const kindOf = (pull) => classify(policy, { head: pull.head.ref, base: pull.base.ref, title: pull.title }).kind.name;
const withoutCode = (body) => (body ?? '').replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '').replace(/`[^`\n]*`/g, '').replace(/<!--[\s\S]*?-->/g, '');
export const closes = (body) => closedIssues((body ?? '').replaceAll('\r\n', '\n'));
/** Every "Part of #N" in a description, whether or not it also closes something. */
export const partOf = (body) => [...new Set([...withoutCode((body ?? '').replaceAll('\r\n', '\n')).matchAll(/\bpart of:?\s+#(\d+)/gi)].map((match) => Number(match[1])))];

// git --------------------------------------------------------------------------------------------------
export const finalMerge = core('rev-parse', BUILD.finalMerge);
export const [mainBefore, integrationTip] = core('rev-parse', `${finalMerge}^1`, `${finalMerge}^2`).split('\n');
export const forkPoint = core('merge-base', mainBefore, integrationTip);

/** The first-parent line of the integration branch, oldest first. */
export const line = core('log', '--first-parent', '--reverse', '--diff-merges=first-parent', '--shortstat', '--format=%x1e%H%x09%aI%x09%cI%x09%P%x09%an%x09%s', `${forkPoint}..${integrationTip}`)
  .split('\x1e')
  .filter(Boolean)
  .map((block) => {
    const [head, ...rest] = block.trim().split('\n');
    const [sha, authored, committed, parents, author, subject] = head.split('\t');
    const stat = rest.join(' ');
    return {
      sha,
      authored_at: utc(authored),
      committed_at: utc(committed),
      parents: parents.split(' '),
      author,
      subject,
      files: Number(/(\d+) files? changed/.exec(stat)?.[1] ?? 0),
      insertions: Number(/(\d+) insertions?\(\+\)/.exec(stat)?.[1] ?? 0),
      deletions: Number(/(\d+) deletions?\(-\)/.exec(stat)?.[1] ?? 0),
    };
  });
export const lineIndex = new Map(line.map((commit, index) => [commit.sha, index]));
lineIndex.set(forkPoint, -1);

const refOf = (branch) => `refs/heads/${branch}`;
const zero = (sha) => /^0+$/.test(sha);
const HEAD_MOVES = ['branch_creation', 'push', 'force_push', 'pr_merge'];

/** What the activity log says happened to one branch, oldest first. */
export const activityOn = (branch) => activity.filter((entry) => entry.ref === refOf(branch));

/** The commit the integration branch pointed at, at a given moment. */
const integrationMoves = activityOn(BUILD.integration).filter((entry) => HEAD_MOVES.includes(entry.activity_type));
export const integrationTipAt = (time) => integrationMoves.filter((entry) => entry.timestamp <= time).at(-1)?.after ?? null;

/** How each commit of the line arrived: the activity entry whose range holds it. */
for (const entry of integrationMoves) {
  if (entry.activity_type === 'branch_creation') continue;
  const from = lineIndex.get(entry.before);
  const to = lineIndex.get(entry.after);
  if (from === undefined || to === undefined) continue;
  for (let index = from + 1; index <= to; index += 1) Object.assign(line[index], { landed_at: entry.timestamp, landed_by: entry.activity_type, landed_with: to - from });
}

// Each PR: the commits that were its head, and its own commits ---------------------------------------------
const now = new Date().toISOString();
for (const pull of pulls) {
  const closed = pull.closed_at ?? null;
  // A branch name can be used again after it is deleted: keep the stretch that was alive when the PR opened.
  const entries = activityOn(pull.head.ref);
  let life = [];
  for (const entry of entries) {
    if (entry.timestamp > (closed ?? now)) break;
    if (entry.activity_type === 'branch_creation') life = [entry];
    else if (HEAD_MOVES.includes(entry.activity_type)) life.push(entry);
  }
  const before = life.filter((entry) => entry.timestamp <= pull.created_at);
  const after = life.filter((entry) => entry.timestamp > pull.created_at);
  pull._pushesBefore = before.filter((entry) => entry.activity_type !== 'branch_creation').length;
  pull._pushes = after;
  pull._branchCreated = life.find((entry) => entry.activity_type === 'branch_creation') ?? null;
  // The head at each moment: [commit, from, to), the last one ending when the PR closed.
  const heads = [];
  if (before.length > 0) heads.push({ sha: before.at(-1).after, from: pull.created_at });
  for (const entry of after) heads.push({ sha: entry.after, from: entry.timestamp });
  heads.forEach((head, index) => (head.to = heads[index + 1]?.from ?? closed));
  pull._heads = heads;
  pull._headKnown = heads.length > 0 && heads.at(-1).sha === pull.head.sha;

  // Its own commits: what its head reaches and its base did not when it merged or closed.
  const merged = Boolean(pull.merged_at);
  let baseTip = null;
  if (merged && coreOk('cat-file', '-e', `${pull.merge_commit_sha}^{commit}`)) baseTip = core('rev-parse', `${pull.merge_commit_sha}^1`);
  else if (pull.base.ref === BUILD.integration) baseTip = integrationTipAt(closed ?? now);
  else if (pull.base.ref === 'main') baseTip = closed && closed < BUILD.planClosed ? mainBefore : core('rev-parse', 'origin/main');
  pull._baseTip = baseTip;
  pull._headLocal = coreOk('cat-file', '-e', `${pull.head.sha}^{commit}`);
  pull._own = [];
  if (baseTip && pull._headLocal) {
    pull._own = core('rev-list', '--parents', pull.head.sha, `^${baseTip}`)
      .split('\n')
      .filter(Boolean)
      .map((row) => {
        const [sha, ...parents] = row.split(' ');
        return { sha, parents };
      });
  }
  pull._ownSet = new Set(pull._own.map((commit) => commit.sha));
}

/** The workflow runs that belong to a PR: same head branch, started by a PR event, while it was open or just after. */
const SLACK = 30 * 60 * 1000;
for (const run of runs) {
  run._pr = null;
  if (run.pull_requests?.length === 1) run._pr = run.pull_requests[0].number;
  if (run._pr === null && run.event.startsWith('pull_request')) {
    const at = Date.parse(run.created_at);
    const candidates = allPulls.filter((pull) => pull.head.ref === run.head_branch && at >= Date.parse(pull.created_at) - 10000 && at <= Date.parse(pull.closed_at ?? now) + SLACK);
    const during = candidates.filter((pull) => at <= Date.parse(pull.closed_at ?? now));
    const chosen = during.length > 0 ? during : candidates;
    if (chosen.length === 1) run._pr = chosen[0].number;
    else if (chosen.length > 1) run._prAmbiguous = chosen.map((pull) => pull.number);
  }
}
for (const pull of pulls) pull._runs = runs.filter((run) => run._pr === pull.number);

export const PASSED = ['success', 'skipped', 'neutral'];
export const FAILED = ['failure', 'timed_out', 'startup_failure'];

/**
 * The first moment at which every check on the PR's head at that moment had finished and passed: for
 * each workflow, the latest run started by then on that commit, with every job of it done. Null if
 * it never happened while the PR was open.
 */
export function firstGreen(pull) {
  for (const head of pull._heads) {
    const mine = pull._runs.filter((run) => run.head_sha === head.sha && (!pull.closed_at || run.created_at < pull.closed_at));
    if (mine.length === 0) continue;
    const moments = [...new Set([head.from, ...mine.flatMap((run) => run._jobs.map((job) => job.completed_at).filter(Boolean))])].sort();
    for (const moment of moments) {
      if (moment < head.from || (head.to && moment > head.to)) continue;
      const latest = new Map();
      for (const run of mine) if (run.created_at <= moment) latest.set(run.name, run);
      if (latest.size === 0) continue;
      const jobs = [...latest.values()].flatMap((run) => {
        const begun = Math.max(0, ...run._jobs.filter((job) => (job.started_at ?? job.created_at) <= moment).map((job) => job.run_attempt));
        const byName = new Map();
        for (const job of run._jobs.filter((candidate) => candidate.run_attempt <= Math.max(begun, 1)).sort((a, b) => a.run_attempt - b.run_attempt)) byName.set(job.name, job);
        return [...byName.values()];
      });
      const done = jobs.every((job) => job.status === 'completed' && job.completed_at <= moment && PASSED.includes(job.conclusion));
      if (done && jobs.some((job) => job.conclusion === 'success')) return { at: moment, sha: head.sha, checks: [...new Set(jobs.filter((job) => job.conclusion === 'success').map((job) => job.name))].sort() };
    }
  }
  return null;
}

// Merge commits -----------------------------------------------------------------------------------------
/** Every branch the window saw that never was a PR's head, with the last commit pushed to it. */
const headRefs = new Set(allPulls.map((pull) => pull.head.ref));
export const branchNames = [...new Set(activity.map((entry) => entry.ref.replace('refs/heads/', '')))].sort();
export const lastPushed = (branch) => activityOn(branch).filter((entry) => !zero(entry.after)).at(-1)?.after ?? null;
export const loneBranches = branchNames.filter((branch) => !headRefs.has(branch) && branch !== 'main');

/** The branch names a commit subject holds, longest first so that one name inside another isn't counted twice. */
const knownBranches = [...new Set([...branchNames, ...allPulls.map((pull) => pull.head.ref)])].sort((a, b) => b.length - a.length);
export function namedBranches(subject) {
  let rest = subject;
  const found = [];
  for (const branch of knownBranches) {
    if (!rest.includes(branch)) continue;
    found.push(branch);
    rest = rest.replaceAll(branch, ' ');
  }
  return found.sort();
}

const tips = [...new Set([...pulls.filter((pull) => pull._headLocal).map((pull) => pull.head.sha), ...branchNames.map(lastPushed).filter((sha) => sha && coreOk('cat-file', '-e', `${sha}^{commit}`))])];
const isAncestor = (a, b) => coreOk('merge-base', '--is-ancestor', a, b);

/** Every merge commit the build's branches hold that the fork point doesn't, replayed to see whether it conflicted. */
export const merges = core('rev-list', '--merges', '--parents', '--format=%aI%x09%cI%x09%s', ...tips, finalMerge, `^${forkPoint}`)
  .split('\ncommit ')
  .map((block) => {
    const [first, second] = block.replace(/^commit /, '').split('\n');
    const [sha, ...parents] = first.split(' ');
    const [authored, committed, subject] = second.split('\t');
    const merge = { sha, parents, authored_at: utc(authored), committed_at: utc(committed), subject };
    // A merge of the integration branch: a parent on its line that brought commits the other side lacked.
    const onLine = parents.filter((parent) => lineIndex.has(parent));
    const brought = onLine.filter((parent) => parents.some((other) => other !== parent && !isAncestor(parent, other)));
    merge.integration_parent = brought[0] ?? null;
    merge.main_parent = parents.find((parent) => parent === mainBefore) ?? null;
    merge.named = namedBranches(subject);
    if (parents.length === 2) {
      let output;
      let clean = true;
      try {
        output = core('merge-tree', '--write-tree', '--name-only', '--no-messages', parents[0], parents[1]);
      } catch (error) {
        clean = false;
        output = String(error.stdout ?? '');
      }
      const [tree, ...files] = output.split('\n').filter(Boolean);
      merge.replay = clean ? 'clean' : 'conflict';
      merge.conflict_files = clean ? [] : files;
      merge.same_as_replay = clean ? core('rev-parse', `${sha}^{tree}`) === tree : null;
    } else {
      merge.replay = 'not replayed';
      merge.conflict_files = [];
      merge.same_as_replay = null;
    }
    merge.in_prs = pulls.filter((pull) => pull._ownSet.has(sha)).map((pull) => pull.number);
    return merge;
  })
  .sort((a, b) => a.committed_at.localeCompare(b.committed_at));
export const mergeBySha = new Map(merges.map((merge) => [merge.sha, merge]));

/** The push that first brought each merge commit to GitHub: the branch it went to, and when. */
{
  const waiting = new Set(merges.map((merge) => merge.sha));
  for (const entry of activity) {
    if (waiting.size === 0) break;
    if (!HEAD_MOVES.includes(entry.activity_type) || zero(entry.after) || !coreOk('cat-file', '-e', `${entry.after}^{commit}`)) continue;
    const since = zero(entry.before) || !coreOk('cat-file', '-e', `${entry.before}^{commit}`) ? forkPoint : entry.before;
    for (const sha of core('rev-list', '--merges', entry.after, `^${since}`, `^${forkPoint}`).split('\n').filter(Boolean)) {
      if (!waiting.delete(sha)) continue;
      Object.assign(mergeBySha.get(sha), { first_pushed_to: entry.ref.replace('refs/heads/', ''), first_pushed_at: entry.timestamp });
    }
  }
}

// What carried a closed PR's work in -----------------------------------------------------------------------
const mergedPulls = pulls.filter((pull) => pull.merged_at).sort((a, b) => a.merged_at.localeCompare(b.merged_at));
const numbersIn = (text) => [...new Set([...(text ?? '').matchAll(/(?:#|\/pull\/|\/issues\/)(\d+)\b/g)].map((match) => Number(match[1])))];
/** A commit's patch id: the same for the same change, whatever it was applied to. */
function patchId(sha) {
  const patch = core('-c', 'core.pager=cat', 'show', '--no-color', '--no-ext-diff', sha);
  return execFileSync('git', ['-C', CORE_DIR, 'patch-id', '--stable'], { input: patch, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).split(' ')[0] || null;
}
export const EVIDENCE = ['head commit', 'earlier head commit', 'patches', 'comment', 'description'];
let mergedPatchIds = null;
const mergedPatches = () => {
  if (mergedPatchIds) return mergedPatchIds;
  mergedPatchIds = new Map();
  for (const pull of mergedPulls) {
    for (const commit of pull._own.filter((own) => own.parents.length === 1)) {
      const id = patchId(commit.sha);
      if (id && !mergedPatchIds.has(id)) mergedPatchIds.set(id, pull.number);
    }
  }
  return mergedPatchIds;
};

for (const pull of pulls) {
  pull._carriedBy = null;
  pull._carriedEvidence = [];
  pull._carriedDetail = [];
  if (pull.merged_at || pull.state === 'open') continue;
  const found = new Map();
  const add = (number, evidence, detail) => {
    if (!found.has(number)) found.set(number, []);
    found.get(number).push({ evidence, detail });
  };
  // 1. A merged PR's own commits hold its head commit, or failing that a commit that was its head earlier.
  //    Commits they merely share don't count: two branches that merged the same third branch share those.
  const earlier = pull._heads.map((head) => head.sha).reverse();
  for (const [back, sha] of [...new Set([pull.head.sha, ...earlier])].entries()) {
    const holders = mergedPulls.filter((other) => other.number !== pull.number && other._ownSet.has(sha));
    for (const other of holders) add(other.number, back === 0 ? 'head commit' : 'earlier head commit', `${sha.slice(0, 7)}${back === 0 ? '' : `, ${back} before the last`} is in #${other.number}'s commits`);
    if (holders.length > 0) break;
  }
  // 2. Failing that, its patches reappear in one.
  if (found.size === 0 && pull._own.length > 0 && pull._own.length <= 200) {
    const counts = new Map();
    const singles = pull._own.filter((commit) => commit.parents.length === 1);
    for (const commit of singles) {
      const other = mergedPatches().get(patchId(commit.sha));
      if (other && other !== pull.number) counts.set(other, (counts.get(other) ?? 0) + 1);
    }
    for (const [number, count] of counts) add(number, 'patches', `${count} of ${singles.length} patches`);
  }
  // 3. A merged PR's description names it.
  for (const other of mergedPulls) if (other.number !== pull.number && numbersIn(other.body).includes(pull.number)) add(other.number, 'description', `#${other.number}'s description names #${pull.number}`);
  // 4. A comment on it names a merged PR.
  for (const comment of issueComments.filter((candidate) => Number(candidate.issue_url.split('/').pop()) === pull.number)) {
    for (const number of numbersIn(comment.body)) {
      if (number !== pull.number && pullByNumber.get(number)?.merged_at) add(number, 'comment', `comment ${comment.id}: ${comment.body.replace(/\s+/g, ' ').slice(0, 80)}`);
    }
  }
  if (found.size === 0) continue;
  // The strongest evidence decides, and among equals the PR that merged first.
  const rank = (entries) => Math.min(...entries.map(({ evidence }) => EVIDENCE.indexOf(evidence)));
  const [winner] = [...found.entries()].sort((a, b) => rank(a[1]) - rank(b[1]) || pullByNumber.get(a[0]).merged_at.localeCompare(pullByNumber.get(b[0]).merged_at));
  pull._carriedBy = winner[0];
  pull._carriedEvidence = EVIDENCE.filter((evidence) => winner[1].some((entry) => entry.evidence === evidence));
  pull._carriedDetail = [...found.entries()].map(([number, entries]) => `#${number}: ${entries.map(({ evidence, detail }) => `${evidence} (${detail})`).join('; ')}`);
}
for (const pull of pulls) pull._carried = pulls.filter((other) => other._carriedBy === pull.number).map((other) => other.number);

/** Every commit that a merged PR counted as its own. */
const inMergedPull = new Map();
for (const pull of mergedPulls) for (const commit of pull._own) if (!inMergedPull.has(commit.sha)) inMergedPull.set(commit.sha, pull.number);

/**
 * What became of a branch that never was a PR's head: the merged PR whose commits hold the last commit
 * pushed to it (the first to merge), or failing that an earlier push; and how many of its commits are in
 * no merged PR, with how many of those reappear in one as a patch.
 */
export function branchFate(branch) {
  const pushed = activityOn(branch).filter((entry) => !zero(entry.after) && coreOk('cat-file', '-e', `${entry.after}^{commit}`));
  if (pushed.length === 0) return { by: null, how: 'no commit of it is in the clone', left: null, patched: null };
  const last = pushed.at(-1).after;
  const mine = core('rev-list', '--parents', last, `^${integrationTip}`).split('\n').filter(Boolean).map((row) => row.split(' '));
  const left = mine.filter(([sha]) => !inMergedPull.has(sha));
  const singles = left.filter(([, ...parents]) => parents.length === 1);
  const patched = singles.filter(([sha]) => mergedPatches().has(patchId(sha))).length;
  const counts = { left: left.length, left_single: singles.length, patched };
  if (mine.length === 0) return { by: 'line', how: 'every commit of it is on the integration line or main', ...counts };
  for (let back = 0; back < pushed.length; back += 1) {
    const entry = pushed.at(-1 - back);
    const holder = inMergedPull.get(entry.after);
    if (holder) return { by: holder, how: back === 0 ? `the last commit pushed (${entry.after.slice(0, 7)}) is in merged PR #${holder}'s commits` : `${entry.after.slice(0, 7)}, pushed ${entry.timestamp}, ${back} before the last, is in merged PR #${holder}'s commits; the last (${last.slice(0, 7)}) is in none`, ...counts };
  }
  const open = pulls.find((pull) => !pull.merged_at && pull._ownSet.has(last));
  return { by: null, how: open ? `only in the commits of unmerged PR #${open.number}` : 'no commit pushed to it is in a merged PR', ...counts };
}

/** The check runs GitHub lists on each commit gh-fetch asked about: every commit that was a PR's head or among its commits. */
export async function checkRunsOnHeads() {
  const shas = new Set(cachedPaths().map((path) => /\/commits\/([0-9a-f]{40})\/check-runs\?/.exec(path)?.[1]).filter(Boolean));
  const ids = new Set();
  for (const sha of shas) for (const run of await list(`${CORE}/commits/${sha}/check-runs?filter=all`, (data) => data.check_runs)) ids.add(run.id);
  return { ids, shas };
}

export { KIT, numbersIn };
