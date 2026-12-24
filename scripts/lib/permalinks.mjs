// Links from a plan's issues to files in the repo, pinned to a commit. A link to a file on `main`
// breaks once the file changes, and a spec section is deleted by the PR that builds it.
import { posix } from 'node:path';
import { gitIn } from './shell.mjs';

const CODE = /(^```[\s\S]*?^```|^~~~[\s\S]*?^~~~|`[^`\n]*`)/m;
const LINK = /\]\((?![a-z][a-z0-9+.-]*:|[#/])([^)#\s]+)(?:#([^)\s]+))?\)/gi;

/** Every relative link outside code, passed through `change`. */
const mapLinks = (body, change) => body.split(CODE).map((part, index) => (index % 2 ? part : part.replace(LINK, change))).join('');

/** The anchors GitHub gives a Markdown file's headings. */
export function anchors(markdown) {
  const seen = new Map();
  const found = new Set();
  for (const [, heading] of markdown.replaceAll('\r\n', '\n').replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, '').matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*#*$/gm)) {
    const text = heading.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
    const slug = text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replaceAll(' ', '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    found.add(count ? `${slug}-${count}` : slug);
  }
  return found;
}

/** Pins the relative links in a set of drafts to the commit checked out in `cwd`. */
export function permalinks(cwd, drafts) {
  const git = gitIn(cwd);
  const problems = [];
  const types = new Map(); // path -> blob or tree
  for (const { key, body } of drafts) {
    mapLinks(body, (link, target, anchor) => {
      const path = posix.normalize(decodeURIComponent(target)).replace(/\/$/, '');
      const type = path.startsWith('..') ? null : git.try('cat-file', '-t', `HEAD:${path}`);
      if (!type) problems.push(`${key} links to ${path}, which isn't in the last commit here.`);
      else if (anchor && /\.md$/i.test(path) && !anchors(git('show', `HEAD:${path}`)).has(decodeURIComponent(anchor).toLowerCase())) {
        problems.push(`${key} links to ${path}#${anchor}, and that file has no such heading.`);
      }
      types.set(path, type);
      return link;
    });
  }
  const commit = types.size > 0 ? git('rev-parse', 'HEAD') : '';
  if (types.size > 0 && !git.try('branch', '-r', '--contains', 'HEAD')) problems.push('The drafts link to files in a commit that is not on GitHub yet: push this branch first.');
  return {
    problems,
    pin: (body, slug) =>
      mapLinks(body, (_, target, anchor) => {
        const path = posix.normalize(decodeURIComponent(target)).replace(/\/$/, '');
        return `](https://github.com/${slug}/${types.get(path)}/${commit}/${path.split('/').map(encodeURIComponent).join('/')}${anchor ? `#${anchor}` : ''})`;
      }),
  };
}

/** The commits of this repo that a set of issue bodies link to. */
export const linkedCommits = (bodies, slug) => [
  ...new Set(bodies.flatMap((body) => [...(body ?? '').matchAll(/https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/(?:blob|tree)\/([0-9a-f]{40})\//g)].filter((match) => match[1].toLowerCase() === slug.toLowerCase()).map((match) => match[2]))),
];
