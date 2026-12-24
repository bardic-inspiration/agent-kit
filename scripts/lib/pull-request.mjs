// One shape for a pull request, whether it comes from the API, from the event that started a CI
// run, or from the branch checked out here before any PR exists.
import { readFileSync } from 'node:fs';
import { KitError } from './errors.mjs';

const fromApi = (pr) => ({
  number: pr.number,
  title: pr.title,
  body: (pr.body ?? '').replaceAll('\r\n', '\n'),
  head: pr.head.ref,
  headSha: pr.head.sha,
  sameRepo: pr.head.repo?.full_name === pr.base.repo.full_name,
  base: pr.base.ref,
  baseSha: pr.base.sha,
  state: pr.state,
  draft: pr.draft,
  merged: pr.merged ?? Boolean(pr.merged_at),
  mergeableState: pr.mergeable_state,
  url: pr.html_url,
});

export const readPull = (github, number) => fromApi(github.get(`/pulls/${number}`));

export const changedFiles = (github, number) => github.list(`/pulls/${number}/files`).map((file) => file.filename);

/** The PR that started this CI run, or null when the run is for something else, such as a push. */
export function eventPull(env = process.env) {
  if (!env.GITHUB_EVENT_PATH) throw new KitError('--ci reads the event GitHub Actions provides, and there is none here.');
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  return event.pull_request ? fromApi(event.pull_request) : null;
}

/** The branch checked out here, as the PR it would become. */
export function localPull(git, policy, { base = policy.defaultBranch, title = '' } = {}) {
  const against = git.ok('rev-parse', '--verify', '-q', `origin/${base}`) ? `origin/${base}` : base;
  const committed = git('diff', '--name-only', `${against}...HEAD`);
  const uncommitted = git('status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean).map((line) => line.replace(/^.. /, '').replace(/^.* -> /, ''));
  return {
    head: git('rev-parse', '--abbrev-ref', 'HEAD'),
    base,
    title,
    paths: [...new Set([...committed.split('\n').filter(Boolean), ...uncommitted])],
    dirty: uncommitted.length > 0,
  };
}
