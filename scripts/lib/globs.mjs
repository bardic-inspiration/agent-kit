// Globs for branch names and paths, read as GitHub's rulesets read them:
// `*` stops at a slash, `**` doesn't, and `**/` also matches nothing.
const cache = new Map();

export function globToRegExp(glob) {
  let regexp = cache.get(glob);
  if (!regexp) {
    const source = glob.replace(/\*\*\/|\*\*|\*|\?|[.+^${}()|[\]\\]/g, (token) => {
      if (token === '**/') return '(?:.*/)?';
      if (token === '**') return '.*';
      if (token === '*') return '[^/]*';
      if (token === '?') return '[^/]';
      return `\\${token}`;
    });
    regexp = new RegExp(`^${source}$`);
    cache.set(glob, regexp);
  }
  return regexp;
}

export const matchesAny = (value, globs) => globs.some((glob) => globToRegExp(glob).test(value));
