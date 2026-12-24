// GitHub's REST API through `gh`, which is signed in on a person's machine, in CI and in cloud
// sessions alike. GraphQL and `gh pr` are refused in cloud sessions, so nothing here uses them.
import { spawnSync } from 'node:child_process';
import { KitError } from './errors.mjs';
import { gitIn } from './shell.mjs';

function repoSlug(cwd) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const url = gitIn(cwd).try('remote', 'get-url', 'origin') ?? '';
  const slug = /[/:]([^/:]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)?.[1];
  if (!slug) throw new KitError('No GitHub repository found: this folder has no "origin" remote.');
  return slug;
}

export function connect(cwd = process.cwd()) {
  const slug = repoSlug(cwd);

  function request(method, path, body) {
    const args = ['api', '-X', method, `repos/${slug}${path}`];
    if (body !== undefined) args.push('--input', '-');
    const result = spawnSync('gh', args, {
      encoding: 'utf8',
      input: body === undefined ? undefined : JSON.stringify(body),
      maxBuffer: 256 * 1024 * 1024,
    });
    if (result.error?.code === 'ENOENT') throw new KitError('The GitHub CLI (gh) is not installed.');
    if (result.status !== 0) {
      const error = new KitError(`GitHub refused ${method} ${path}: ${(result.stderr || result.stdout).trim()}`);
      error.status = Number(/HTTP (\d{3})/.exec(result.stderr)?.[1]);
      throw error;
    }
    return result.stdout.trim() === '' ? null : JSON.parse(result.stdout);
  }

  return {
    slug,
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    patch: (path, body) => request('PATCH', path, body),
    put: (path, body) => request('PUT', path, body),
    delete: (path) => request('DELETE', path),
    /** Every item of a list. Pages by number, because `gh api --paginate` can stop after the first page. */
    list(path, key) {
      const items = [];
      for (let page = 1; ; page += 1) {
        const response = request('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
        const batch = key ? response[key] : response;
        items.push(...batch);
        if (batch.length < 100) return items;
      }
    },
  };
}
