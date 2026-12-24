import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, loadPolicy } from '../lib/policy.mjs';
import { EXIT, KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { closeLinkedIssues } from '../lib/plan-issue.mjs';
import { changedFiles, readPull } from '../lib/pull-request.mjs';
import { gitIn } from '../lib/shell.mjs';
import { pullProblems } from './policy.mjs';
import { runChecks } from './verify.mjs';

/** What GitHub's own checks say about a commit. A required check that hasn't reported yet is pending. */
function ciState(github, sha, required) {
  const runs = github.list(`/commits/${sha}/check-runs`, 'check_runs');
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
  return { failed, pending, total: runs.length + statuses.length };
}

/** Runs the checks on what the merge would produce, in a worktree of its own, so the checkout here is left alone. */
function checkMerged({ cwd, policy, pull, checks }) {
  const git = gitIn(cwd);
  git('fetch', '-q', 'origin', pull.base);
  const base = git('rev-parse', 'FETCH_HEAD');
  git('fetch', '-q', 'origin', pull.sameRepo ? pull.head : `pull/${pull.number}/head`);
  const head = git('rev-parse', 'FETCH_HEAD');
  if (head !== pull.headSha) throw new KitError(`PR ${pull.number} was pushed to during the gate. Run it again.`, EXIT.pending);

  // Outside .git, because test runners skip everything under it.
  const folder = mkdtempSync(join(tmpdir(), 'kit-gate-'));
  const worktree = join(folder, 'merged');
  git('worktree', 'add', '-q', '--detach', worktree, head);
  try {
    const inside = gitIn(worktree);
    const merged = inside.ok('-c', 'user.name=kit', '-c', 'user.email=kit@localhost', '-c', 'commit.gpgsign=false', 'merge', '-q', '--no-edit', base);
    if (!merged) throw new KitError(`PR ${pull.number} conflicts with ${pull.base}: merge ${pull.base} into ${pull.head}, resolve it and push.`);
    const failed = runChecks([...policy.setup, ...checks], worktree).find((result) => !result.ok);
    if (failed) throw new KitError(`PR ${pull.number}: \`${failed.command}\` failed on the merged result. The end of its output:\n\n${failed.output}`);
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
  const policy = loadPolicy(cwd);
  const pull = readPull(github, args[0]);
  if (pull.merged) return console.log(`PR ${pull.number} has already merged.`);
  if (pull.state !== 'open') throw new KitError(`PR ${pull.number} is closed.`);
  if (pull.draft) throw new KitError(`PR ${pull.number} is a draft.`);

  const paths = changedFiles(github, pull.number);
  const { kind, checks } = classify(policy, { ...pull, paths });
  if (options.merge && !kind.agentMerge) {
    throw new KitError(`PR ${pull.number} is a ${kind.name} PR into ${pull.base}, which a person merges. Run the gate without --merge.`, EXIT.usage);
  }
  const problems = pullProblems(policy, pull, paths);
  if (problems.length > 0) throw new KitError(`PR ${pull.number}:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);

  const ci = ciState(github, pull.headSha, policy.requiredChecks);
  if (ci.failed.length > 0) throw new KitError(`PR ${pull.number} has failing checks:\n${ci.failed.map((line) => `  - ${line}`).join('\n')}`);
  if (ci.pending.length > 0) throw new KitError(`PR ${pull.number} is waiting for ${ci.pending.join(', ')}.`, EXIT.pending);

  checkMerged({ cwd, policy, pull, checks });
  const ran = `${checks.length > 0 ? checks.map((command) => `\`${command}\``).join(', ') : 'no local checks'}; ${ci.total > 0 ? `${ci.total} on GitHub` : 'no checks on GitHub'}`;
  if (!options.merge) return console.log(`PR ${pull.number} passes the gate (${ran}).`);

  github.put(`/pulls/${pull.number}/merge`, { merge_method: kind.merge, sha: pull.headSha, commit_title: `${pull.title} (#${pull.number})`, commit_message: pull.body });
  const closed = closeLinkedIssues(github, pull);
  console.log(`PR ${pull.number} passed the gate (${ran}) and merged into ${pull.base} by ${kind.merge}. Closed: ${closed.map((number) => `#${number}`).join(', ') || 'nothing'}.`);
}
