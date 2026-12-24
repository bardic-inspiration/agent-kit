import { loadPolicy } from '../lib/policy.mjs';
import { KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { gitIn } from '../lib/shell.mjs';

export const slugify = (text, words = 5) =>
  text
    .replace(/^[a-z]+(\([^)]*\))?!?:\s+/i, '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/['\u2019\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .slice(0, words)
    .join('-');

/** `kit branch integration 103` or `kit branch fix "empty list crash"`: prints the name, and with --create makes it. */
export function branch({ cwd, args, options }) {
  const [type, ...rest] = args;
  const subject = rest.join(' ');
  if (!type || !subject) throw new KitError('Usage: kit branch <type> <issue number or a few words> [--base <branch>] [--create]', 2);
  const policy = loadPolicy(cwd);
  const issue = /^#?(\d+)$/.exec(subject)?.[1];
  const slug = slugify(issue ? connect(cwd).get(`/issues/${issue}`).title : subject);
  const name = `${type}/${[issue, slug].filter(Boolean).join('-')}`;

  if (options.create) {
    const git = gitIn(cwd);
    const base = options.base ?? policy.defaultBranch;
    git('fetch', '-q', 'origin', base);
    const from = git('rev-parse', 'FETCH_HEAD');
    if (type === 'integration') {
      // Lives on the remote only: PRs target it, and nobody works on it directly.
      if (!git('ls-remote', '--heads', 'origin', name)) git('push', '-q', 'origin', `${from}:refs/heads/${name}`);
    } else {
      git('switch', '-q', '--no-track', '-c', name, from);
    }
  }
  console.log(name);
}
