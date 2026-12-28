import { existsSync, mkdtempSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, loadPolicy } from '../lib/policy.mjs';
import { EXIT, KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { matchesAny } from '../lib/globs.mjs';
import { closeLinkedIssues } from '../lib/plan-issue.mjs';
import { changedFiles, readPull } from '../lib/pull-request.mjs';
import { recordProblems } from '../lib/record.mjs';
import { gitIn } from '../lib/shell.mjs';
import { pullProblems } from './policy.mjs';
import { runChecks } from './verify.mjs';

const suiteOf = (run) => run.check_suite?.id ?? 0;

/**
 * The check runs that count. Editing a description starts its check again on the same commit and
 * leaves the old run beside the new one, so an older run gives way to a newer one of the same name,
 * workflow and event. The workflow matters because two of them can each have a check called "test".
 */
function currentRuns(github, sha) {
  const runs = github.list(`/commits/${sha}/check-runs`, 'check_runs');
  if (new Set(runs.map((run) => run.name)).size === runs.length) return runs;
  const workflows = new Map(github.list(`/actions/runs?head_sha=${sha}`, 'workflow_runs').map((run) => [run.check_suite_id, `${run.workflow_id} ${run.event}`]));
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
 */
function rebuildGenerated({ inside, worktree, policy, pull, conflicts }) {
  // Either side will do, because the rebuild writes them again. A file that the base deleted has no such
  // side. Each is dated long ago, to see afterwards that the rebuild did write it: a file it leaves alone,
  // such as a fixture made by hand, would lose one side's change with nobody told.
  const LONG_AGO = 1;
  for (const path of conflicts) {
    if (inside.ok('checkout', '--theirs', '--', path)) {
      inside('add', '--', path);
      utimesSync(join(worktree, path), LONG_AGO, LONG_AGO);
    } else inside('rm', '-q', '-f', '--', path);
  }
  const failed = runChecks([...policy.setup, ...policy.generated.rebuild], worktree).find((result) => !result.ok);
  if (failed) throw new KitError(`PR ${pull.number} conflicts with ${pull.base} in generated files, and \`${failed.command}\` failed while rebuilding them. The end of its output:\n\n${failed.output}`);
  const unwritten = conflicts.filter((path) => !existsSync(join(worktree, path)) || statSync(join(worktree, path)).mtimeMs <= LONG_AGO * 1000);
  if (unwritten.length > 0) throw new KitError(`PR ${pull.number} conflicts with ${pull.base} in ${unwritten.join(', ')}, which the policy's "rebuild" didn't write: merge ${pull.base} into ${pull.head}, resolve it and push.`);
  const changed = [...new Set(listed(inside('ls-files', '-z', '--others', '--modified', '--deleted', '--exclude-standard')))].filter((path) => matchesAny(path, policy.generated.paths));
  if (changed.length > 0) inside('add', '-A', '--', ...changed);
  inside(...AS_KIT, 'commit', '-q', '-m', `Merge ${pull.base} into ${pull.head}, and rebuild generated files`);
  if (!inside.ok('push', '-q', 'origin', `HEAD:refs/heads/${pull.head}`)) throw new KitError(`PR ${pull.number} was pushed to during the gate. Run it again.`, EXIT.pending);
  throw new KitError(`PR ${pull.number} conflicted with ${pull.base} in generated files alone. They are rebuilt and pushed as ${inside('rev-parse', '--short', 'HEAD')}, which waits for its checks.`, EXIT.pending);
}

/**
 * Runs the checks on what the merge would produce, in a worktree of its own, so the checkout here is
 * left alone. Returns false when CI already ran them (`ranInCI`) on a commit that holds the base's tip.
 */
function checkMerged({ cwd, policy, pull, checks, ranInCI, merge }) {
  const git = gitIn(cwd);
  git('fetch', '-q', 'origin', pull.base);
  const base = git('rev-parse', 'FETCH_HEAD');
  git('fetch', '-q', 'origin', pull.sameRepo ? pull.head : `pull/${pull.number}/head`);
  const head = git('rev-parse', 'FETCH_HEAD');
  if (head !== pull.headSha) throw new KitError(`PR ${pull.number} was pushed to during the gate. Run it again.`, EXIT.pending);
  if (ranInCI && git.ok('merge-base', '--is-ancestor', base, head)) return false;

  // Outside .git, because test runners skip everything under it.
  const folder = mkdtempSync(join(tmpdir(), 'kit-gate-'));
  const worktree = join(folder, 'merged');
  git('worktree', 'add', '-q', '--detach', worktree, head);
  try {
    const inside = gitIn(worktree);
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
  } finally {
    rmSync(folder, { recursive: true, force: true });
    git.try('worktree', 'prune');
  }
}

/**
 * Everything that must hold before a PR merges, cheapest first. With --merge it then merges by the
 * method the policy gives the PR's kind, pinned to the commit it checked, and closes its issues.
 */
export function gate({ cwd, args, options, github = connect(cwd) }) {
  if (!/^\d+$/.test(args[0] ?? '')) throw new KitError('Usage: kit gate <pr> [--merge]', EXIT.usage);
  console.log(gatePull({ cwd, github, number: args[0], merge: options.merge }));
}

export function gatePull({ cwd, github, number, merge = false }) {
  const policy = loadPolicy(cwd);
  const pull = readPull(github, number);
  if (pull.merged) return `PR ${pull.number} has already merged.`;
  if (pull.state !== 'open') throw new KitError(`PR ${pull.number} is closed.`);
  if (pull.draft) throw new KitError(`PR ${pull.number} is a draft.`);

  const paths = changedFiles(github, pull.number);
  const { kind, checks } = classify(policy, { ...pull, paths });
  if (merge && !kind.agentMerge) {
    throw new KitError(`PR ${pull.number} is a ${kind.name} PR into ${pull.base}, which a person merges. Run the gate without --merge.`, EXIT.usage);
  }
  const problems = [...pullProblems(policy, pull, paths), ...recordProblems(github, pull, kind)];
  if (problems.length > 0) throw new KitError(`PR ${pull.number}:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);

  const ci = ciState(github, pull.headSha, policy.requiredChecks);
  if (ci.failed.length > 0) throw new KitError(`PR ${pull.number} has failing checks:\n${ci.failed.map((line) => `  - ${line}`).join('\n')}`);
  if (ci.pending.length > 0) throw new KitError(`PR ${pull.number} is waiting for ${ci.pending.join(', ')}.`, EXIT.pending);

  const ranInCI = policy.checksInCI.length > 0 && policy.checksInCI.every((name) => ci.passed.includes(name));
  const ranHere = checkMerged({ cwd, policy, pull, checks, ranInCI, merge });
  const local = !ranHere ? `nothing here, because ${policy.checksInCI.map((name) => `\`${name}\``).join(', ')} ran the checks on this commit` : checks.length > 0 ? checks.map((command) => `\`${command}\``).join(', ') : 'no local checks';
  const ran = `${local}; ${ci.total > 0 ? `${ci.total} on GitHub` : 'no checks on GitHub'}`;
  if (!merge) return `PR ${pull.number} passes the gate (${ran}).`;

  github.put(`/pulls/${pull.number}/merge`, { merge_method: kind.merge, sha: pull.headSha, commit_title: `${pull.title} (#${pull.number})`, commit_message: pull.body });
  const closed = closeLinkedIssues(github, pull);
  return `PR ${pull.number} passed the gate (${ran}) and merged into ${pull.base} by ${kind.merge}. Closed: ${closed.map((number) => `#${number}`).join(', ') || 'nothing'}.`;
}
