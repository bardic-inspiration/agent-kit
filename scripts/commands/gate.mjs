import { existsSync, lutimesSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, loadPolicy } from '../lib/policy.mjs';
import { EXIT, KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { matchesAny } from '../lib/globs.mjs';
import { closeLinkedIssues } from '../lib/plan-issue.mjs';
import { changedFiles, readPull } from '../lib/pull-request.mjs';
import { buildSpeed } from '../lib/plan-files.mjs';
import { planOf, recordProblems } from '../lib/record.mjs';
import { gitIn, pause } from '../lib/shell.mjs';
import { pullProblems } from './policy.mjs';
import { runChecks } from './verify.mjs';

const suiteOf = (run) => run.check_suite?.id ?? 0;

/**
 * The check runs that count. Editing a description starts its check again on the same commit and
 * leaves the old run beside the new one, so an older run gives way to a newer one of the same name,
 * workflow, event and branch. Those matter because two workflows can each have a check called "test",
 * and two PRs can have the same commit at their head.
 */
function currentRuns(github, sha) {
  const runs = github.list(`/commits/${sha}/check-runs`, 'check_runs');
  if (new Set(runs.map((run) => run.name)).size === runs.length) return runs;
  const workflows = new Map(github.list(`/actions/runs?head_sha=${sha}`, 'workflow_runs').map((run) => [run.check_suite_id, `${run.workflow_id} ${run.event} ${run.head_branch}`]));
  const groups = Map.groupBy(runs, (run) => `${workflows.get(suiteOf(run)) ?? run.app?.slug} ${run.name}`);
  return [...groups.values()].flatMap((group) => {
    // A skipped run judged nothing, so it can't replace one that did.
    const ran = group.some((run) => run.conclusion !== 'skipped') ? group.filter((run) => run.conclusion !== 'skipped') : group;
    const newest = Math.max(...ran.map(suiteOf));
    return ran.filter((run) => suiteOf(run) === newest);
  });
}

/** What GitHub's own checks say about a commit. A required check that hasn't reported yet is pending. */
function ciState(github, sha, required) {
  const runs = currentRuns(github, sha);
  const { statuses } = github.get(`/commits/${sha}/status`);
  const failed = [
    ...runs.filter((run) => run.status === 'completed' && !['success', 'neutral', 'skipped'].includes(run.conclusion)).map((run) => `${run.name}: ${run.conclusion} ${run.html_url}`),
    ...statuses.filter((status) => ['failure', 'error'].includes(status.state)).map((status) => `${status.context}: ${status.state} ${status.target_url ?? ''}`),
  ];
  const reported = [...runs.map((run) => run.name), ...statuses.map((status) => status.context)];
  const pending = [
    ...runs.filter((run) => run.status !== 'completed').map((run) => run.name),
    ...statuses.filter((status) => status.state === 'pending').map((status) => status.context),
    ...required.filter((name) => !reported.includes(name)).map((name) => `${name} (not started)`),
  ];
  const passed = [...runs.filter((run) => run.conclusion === 'success').map((run) => run.name), ...statuses.filter((status) => status.state === 'success').map((status) => status.context)];
  return { failed, pending, passed, total: runs.length + statuses.length };
}

const AS_KIT = ['-c', 'user.name=kit', '-c', 'user.email=kit@localhost', '-c', 'commit.gpgsign=false'];
const listed = (text) => text.split('\0').filter(Boolean);

/**
 * Finishes a merge that conflicts in generated files alone: writes them afresh and pushes the merge to
 * the PR's branch. Its checks then run again, so this always ends the gate for now.
 *
 * It rebuilds twice, from each side's copy, and goes on only if both give the same. A file the rebuild
 * leaves alone, such as a fixture made by hand, or one it brings up to date from what is there, would
 * otherwise lose one side's change with nobody told.
 */
function rebuildGenerated({ inside, worktree, policy, pull, conflicts }) {
  const at = (path) => join(worktree, path);
  const literal = (path) => `:(literal)${path}`;
  const run = (commands) => {
    const failed = runChecks(commands, worktree).find((result) => !result.ok);
    if (failed) throw new KitError(`PR ${pull.number} conflicts with ${pull.base} in generated files, and \`${failed.command}\` failed while rebuilding them. The end of its output:\n\n${failed.output}`);
  };
  const leave = (paths, why) => {
    if (paths.length > 0) throw new KitError(`PR ${pull.number} conflicts with ${pull.base} in ${paths.join(', ')}, ${why}, so one side's change would be lost: merge ${pull.base} into ${pull.head}, resolve it and push.`);
  };

  const [ours, theirs] = ['HEAD', 'MERGE_HEAD'].map((commit) => ({
    commit,
    modes: new Map(listed(inside('ls-tree', '-r', '-z', commit)).map((row) => [row.slice(row.indexOf('\t') + 1), row.slice(0, 6)])),
  }));
  leave(conflicts.filter((path) => {
    // Where one side has a folder in the file's place, git gives the file a name that neither side has.
    const modes = [ours, theirs].map((side) => side.modes.get(path)).filter(Boolean);
    return modes.length === 0 || new Set(modes).size > 1 || !modes[0].startsWith('100');
  }), "whose name, kind or permissions differ between the two, which a rebuild doesn't settle");

  // A rebuild that compares dates, as make does, must find every generated file older than its sources.
  const makeOld = (paths) => paths.filter((path) => existsSync(at(path))).forEach((path) => lutimesSync(at(path), 1, 1));
  /** Puts one side's copies in place, from its commit, so that the index too is as after a finished merge. */
  const take = (side) => {
    for (const path of conflicts) {
      if (side.modes.has(path)) inside('checkout', side.commit, '--', literal(path));
      else {
        inside('rm', '-q', '-f', '--ignore-unmatch', '--', literal(path));
        rmSync(at(path), { force: true });
      }
    }
    makeOld(conflicts);
  };
  const rebuiltFrom = (side) => {
    take(side);
    run(policy.generated.rebuild);
    return conflicts.map((path) => (existsSync(at(path)) ? readFileSync(at(path), 'base64') : null));
  };
  makeOld(listed(inside('ls-files', '-z')).filter((path) => matchesAny(path, policy.generated.paths)));
  take(theirs);
  run(policy.setup);
  const [fromOurs, fromTheirs] = [ours, theirs].map(rebuiltFrom);
  leave(conflicts.filter((_, index) => fromOurs[index] !== fromTheirs[index]), 'which the policy\'s "rebuild" doesn\'t write from scratch');

  // A side that took a file out of git and ignored it is right, though the rebuild still writes it.
  for (const path of conflicts) if (![ours, theirs].every((side) => side.modes.has(path)) && inside.ok('check-ignore', '-q', '--no-index', '--', path)) inside('rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', literal(path));
  const changed = [...new Set(listed(inside('ls-files', '-z', '--others', '--modified', '--deleted', '--exclude-standard')))].filter((path) => matchesAny(path, policy.generated.paths));
  if (changed.length > 0) inside('add', '-A', '--', ...changed.map(literal));
  inside(...AS_KIT, 'commit', '-q', '-m', `Merge ${pull.base} into ${pull.head}, and rebuild generated files`);
  try {
    inside('push', '-q', 'origin', `HEAD:refs/heads/${pull.head}`);
  } catch (error) {
    if (inside.try('ls-remote', 'origin', `refs/heads/${pull.head}`)?.split('\t')[0] !== pull.headSha) throw new KitError(`PR ${pull.number} was pushed to during the gate. Run it again.`, EXIT.pending);
    throw new KitError(`PR ${pull.number} conflicts with ${pull.base} in generated files alone. They were rebuilt, but the push was refused: merge ${pull.base} into ${pull.head}, run the policy's "rebuild" and push.\n\n${error.message}`);
  }
  const error = new KitError(`PR ${pull.number} conflicted with ${pull.base} in generated files alone. They are rebuilt and pushed as ${inside('rev-parse', '--short', 'HEAD')}, which waits for its checks.`, EXIT.pending);
  error.rebuilt = inside('rev-parse', 'HEAD');
  throw error;
}

/** Does something in a new worktree at a commit, so the checkout here is left alone, and clears it away. */
function inWorktree(git, commit, work) {
  // Outside .git, because test runners skip everything under it.
  const folder = mkdtempSync(join(tmpdir(), 'kit-gate-'));
  const worktree = join(folder, 'merged');
  git('worktree', 'add', '-q', '--detach', worktree, commit);
  try {
    return work(worktree, gitIn(worktree));
  } finally {
    rmSync(folder, { recursive: true, force: true });
    git.try('worktree', 'prune');
  }
}

/** Fetches a branch and gives its commit. */
function fetched(git, ref) {
  git('fetch', '-q', 'origin', ref);
  return git('rev-parse', 'FETCH_HEAD');
}

/** The commit of a PR, once it is certain that it is still the one GitHub's checks are about. */
function headOf(git, pull) {
  const head = fetched(git, pull.sameRepo ? pull.head : `pull/${pull.number}/head`);
  if (head !== pull.headSha) throw new KitError(`PR ${pull.number} was pushed to during the gate. Run it again.`, EXIT.pending);
  return head;
}

/**
 * Runs the checks on what the merge would produce. Returns false when CI already ran them (`ranInCI`)
 * on a commit that holds the base's tip.
 */
function checkMerged({ cwd, policy, pull, checks, ranInCI, merge }) {
  const git = gitIn(cwd);
  const base = fetched(git, pull.base);
  const head = headOf(git, pull);
  if (ranInCI && git.ok('merge-base', '--is-ancestor', base, head)) return false;

  return inWorktree(git, head, (worktree, inside) => {
    if (!inside.ok(...AS_KIT, 'merge', '-q', '--no-edit', base)) {
      const conflicts = listed(inside('diff', '--name-only', '--diff-filter=U', '-z'));
      const { paths, rebuild } = policy.generated;
      const canRebuild = pull.sameRepo && rebuild.length > 0 && conflicts.length > 0 && conflicts.every((path) => matchesAny(path, paths));
      if (canRebuild && merge) rebuildGenerated({ inside, worktree, policy, pull, conflicts });
      throw new KitError(`PR ${pull.number} conflicts with ${pull.base}${canRebuild ? ' in generated files alone, which `kit gate --merge` rebuilds' : ''}: merge ${pull.base} into ${pull.head}, resolve it and push.`);
    }
    const failed = runChecks([...policy.setup, ...checks], worktree).find((result) => !result.ok);
    if (failed) throw new KitError(`PR ${pull.number}: \`${failed.command}\` failed on the merged result. The end of its output:\n\n${failed.output}`);
    return true;
  });
}

/**
 * Everything that must hold before a PR merges, cheapest first. With --merge it then merges by the
 * method the policy gives the PR's kind, pinned to the commit it checked, and closes its issues.
 */
export function gate({ cwd, args, options, github = connect(cwd) }) {
  if (!/^\d+$/.test(args[0] ?? '')) throw new KitError('Usage: kit gate <pr> [--merge]', EXIT.usage);
  console.log(gatePull({ cwd, github, number: args[0], merge: options.merge }));
}

/** Whether a PR is a step of a build whose plan is built fast. `speed` is given by a caller that has read the plan. */
function isFast({ github, policy, pull, kind, speed }) {
  if (kind.name !== 'step') return false;
  const plan = speed ? undefined : planOf(pull.base);
  return (speed ?? (plan ? buildSpeed(github.get(`/issues/${plan}`).body, `#${plan}`, policy.buildSpeed) : policy.buildSpeed)) === 'fast';
}

const isNew = (github, sha) => Date.now() - Date.parse(github.get(`/commits/${sha}`).commit.committer.date) < 5 * 60_000;

/**
 * What GitHub still has to say before a PR can go on, if anything. A fast build goes on without that,
 * but only when the policy says what to run here in its place. When it doesn't, the gate can come by
 * before GitHub has even listed its checks.
 */
function waitingFor({ github, policy, pull, kind, checks, ci, speed }) {
  const fast = () => isFast({ github, policy, pull, kind, speed });
  if (ci.pending.length > 0) return checks.length > 0 && fast() ? '' : ci.pending.join(', ');
  return ci.total === 0 && checks.length === 0 && fast() && isNew(github, pull.headSha) ? "GitHub's checks to start" : '';
}

/** Everything about a PR that can be judged before its checks run here, or an error that says what is wrong. */
function vet({ github, policy, number, merge, speed }) {
  const pull = readPull(github, number);
  if (pull.merged) return { pull };
  if (pull.state !== 'open') throw new KitError(`PR ${pull.number} is closed.`);
  if (pull.draft) throw new KitError(`PR ${pull.number} is a draft.`);

  const paths = changedFiles(github, pull.number);
  const { kind, docsOnly, checks } = classify(policy, { ...pull, paths });
  if (merge && !kind.agentMerge) {
    throw new KitError(`PR ${pull.number} is a ${kind.name} PR into ${pull.base}, which a person merges. Run the gate without --merge.`, EXIT.usage);
  }
  const problems = [...pullProblems(policy, pull, paths), ...recordProblems(github, pull, kind)];
  if (problems.length > 0) throw new KitError(`PR ${pull.number}:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);

  const ci = ciState(github, pull.headSha, policy.requiredChecks);
  if (ci.failed.length > 0) throw new KitError(`PR ${pull.number} has failing checks:\n${ci.failed.map((line) => `  - ${line}`).join('\n')}`);
  const waiting = waitingFor({ github, policy, pull, kind, checks, ci, speed });
  if (waiting) throw new KitError(`PR ${pull.number} is waiting for ${waiting}.`, EXIT.pending);

  // The policy promises that CI ran `checks`, and says nothing of what a docs-only change or a kind runs in their place.
  const usual = !docsOnly && checks.join('\n') === policy.checks.join('\n');
  const ranInCI = usual && policy.checksInCI.length > 0 && policy.checksInCI.every((name) => ci.passed.includes(name));
  return { pull, kind, checks, ci, ranInCI };
}

const quoted = (names) => names.map((name) => `\`${name}\``).join(', ');
const onGitHub = (ci) => `${ci.total > 0 ? `${ci.total} on GitHub` : 'no checks on GitHub'}${ci.pending.length > 0 ? `, without waiting for ${ci.pending.join(', ')}` : ''}`;

/** Merges a PR that passed, pinned to the commit that did, and closes its issues. `ran` says what it passed. */
function land({ github, pull, kind, ran }) {
  github.put(`/pulls/${pull.number}/merge`, { merge_method: kind.merge, sha: pull.headSha, commit_title: `${pull.title} (#${pull.number})`, commit_message: pull.body });
  const closed = closeLinkedIssues(github, pull);
  return `PR ${pull.number} passed the gate (${ran}) and merged into ${pull.base} by ${kind.merge}. Closed: ${closed.map((number) => `#${number}`).join(', ') || 'nothing'}.`;
}

export function gatePull({ cwd, github, number, merge = false, speed }) {
  const policy = loadPolicy(cwd);
  const { pull, kind, checks, ci, ranInCI } = vet({ github, policy, number, merge, speed });
  if (pull.merged) return `PR ${pull.number} has already merged.`;
  const ranHere = checkMerged({ cwd, policy, pull, checks, ranInCI, merge });
  const local = !ranHere ? `nothing here, because ${quoted(policy.checksInCI)} ran the checks on this commit` : quoted(checks) || 'no local checks';
  const ran = `${local}; ${onGitHub(ci)}`;
  return merge ? land({ github, pull, kind, ran }) : `PR ${pull.number} passes the gate (${ran}).`;
}

/** Right after one merge GitHub can refuse the next for a moment, while it works out what the branch now holds. */
function landSoon(job) {
  for (let left = 3; ; left -= 1) {
    try {
      return land(job);
    } catch (error) {
      if (error.status !== 405 || left === 0) throw error;
      pause(2);
    }
  }
}

/**
 * Gates several PRs into one branch as a single result, so that the checks run once for all of them and
 * not once for each. They are squashed one onto another in a worktree, as GitHub will do it. One that
 * isn't ready, or conflicts with those before it, is left out for the gate to judge alone.
 *
 * Returns what merged. `failed` is set when the checks failed, which says that one of them is at fault
 * and not which; `drifted`, when the branch ends up holding something else than what was checked.
 */
export function gateTogether({ cwd, github, numbers, branch, speed }) {
  const policy = loadPolicy(cwd);
  const git = gitIn(cwd);
  const ready = numbers.flatMap((number) => {
    try {
      const job = vet({ github, policy, number, merge: true, speed });
      return job.pull.merged || !job.pull.sameRepo ? [] : [{ ...job, head: headOf(git, job.pull) }];
    } catch (error) {
      if (error instanceof KitError) return [];
      throw error;
    }
  });
  if (ready.length < 2) return { merged: [] };

  return inWorktree(git, fetched(git, branch), (worktree, inside) => {
    const jobs = ready.filter(({ head, pull }) => {
      if (inside.ok(...AS_KIT, 'merge', '-q', '--squash', head)) {
        inside(...AS_KIT, 'commit', '-q', '--allow-empty', '--no-verify', '-m', `PR ${pull.number}`);
        return true;
      }
      inside('reset', '-q', '--hard');
      return false;
    });
    if (jobs.length < 2) return { merged: [] };
    const all = jobs.map(({ pull }) => `#${pull.number}`).join(', ');
    const checks = [...new Set(jobs.flatMap((job) => job.checks))];
    const failed = runChecks([...policy.setup, ...checks], worktree).find((result) => !result.ok);
    if (failed) return { merged: [], failed: `${all}: \`${failed.command}\` failed on all of them merged together` };

    const tested = inside('rev-parse', 'HEAD^{tree}');
    const merged = [];
    for (const job of jobs) {
      try {
        merged.push(landSoon({ github, ...job, ran: `${quoted(checks) || 'no local checks'}, once for ${all}; ${onGitHub(job.ci)}` }));
      } catch (error) {
        if (error instanceof KitError) break; // The gate meets it again alone, and says why.
        throw error;
      }
    }
    const now = git.ok('fetch', '-q', 'origin', branch) && git.try('rev-parse', 'FETCH_HEAD^{tree}');
    return { merged, drifted: now !== tested };
  });
}

/** How many merged PRs to look back over for a check that failed since. */
const LOOK_BACK = 30;

/**
 * GitHub checks that failed on PRs after they merged. A later PR settles one by passing the same check
 * with that merge in its branch; one built beside it says nothing of it. A check that was cancelled
 * judged nothing.
 */
export function lateFailures(github, mergedPulls) {
  const found = [];
  const later = [];
  for (const pull of mergedPulls.toSorted((a, b) => b.merged_at.localeCompare(a.merged_at)).slice(0, LOOK_BACK)) {
    const runs = [
      ...currentRuns(github, pull.head.sha),
      ...github.get(`/commits/${pull.head.sha}/status`).statuses.map(({ context, state, target_url }) => ({ name: context, conclusion: state, html_url: target_url ?? '' })),
    ];
    const holdsIt = ({ sha }) => ['ahead', 'identical'].includes(github.get(`/compare/${pull.merge_commit_sha}...${sha}`).status);
    for (const run of runs.filter(({ conclusion }) => ['failure', 'timed_out', 'error'].includes(conclusion))) {
      if (!later.some((other) => other.passed.includes(run.name) && holdsIt(other))) found.push(`PR #${pull.number} merged before ${run.name}: ${run.conclusion} ${run.html_url}`);
    }
    later.push({ sha: pull.head.sha, passed: runs.filter(({ conclusion }) => conclusion === 'success').map(({ name }) => name) });
  }
  return found;
}
