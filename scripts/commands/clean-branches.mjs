import { loadPolicy } from '../lib/policy.mjs';
import { matchesAny } from '../lib/globs.mjs';
import { connect } from '../lib/github.mjs';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Lists throwaway branches that are finished with: named by the policy, with a PR and none still open,
 * and no commit for the policy's number of days. --delete removes them; GitHub keeps each closed PR's diff.
 */
export function cleanBranches({ cwd, options, github = connect(cwd), now = Date.now() }) {
  const { cleanup, defaultBranch } = loadPolicy(cwd);
  const owner = github.slug.split('/')[0];
  let count = 0;
  for (const branch of github.list('/branches')) {
    if (branch.protected || branch.name === defaultBranch || !matchesAny(branch.name, cleanup.branches)) continue;
    const pulls = github.list(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${branch.name}`)}`);
    if (pulls.length === 0 || pulls.some((pull) => pull.state === 'open')) continue;
    const { commit } = github.get(`/commits/${branch.commit.sha}`);
    const days = Math.floor((now - Date.parse(commit.committer.date)) / DAY);
    if (days < cleanup.days) continue;
    if (options.delete) github.delete(`/git/refs/heads/${branch.name}`);
    console.log(`${options.delete ? 'Deleted' : 'Would delete'} ${branch.name} (${branch.commit.sha.slice(0, 7)}, ${days} days old, PR ${pulls[0].number} closed)`);
    count += 1;
  }
  if (count === 0) console.log('No branch to clean up.');
}
