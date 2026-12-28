import { matchesAny } from '../lib/globs.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { gitIn } from '../lib/shell.mjs';

const LIMIT = /\b(?:cannot|can't|can never|never|always|only|must not|not supported|unsupported|by hand|for now|by default|not possible|impossible)\b/i;

/** The limit word and the two words after it: long enough to search history for, short enough not to wrap. */
function phraseIn(line) {
  const match = LIMIT.exec(line);
  return match && (/^\S+(?:\s+[^\s.,;:()]+){1,2}/.exec(line.slice(match.index))?.[0] ?? match[0]);
}

/** Lists the limits a diff states, each with the commit that first said it, for a reviewer to check. Leaves out generated files. */
export function claims({ cwd, args }) {
  const git = gitIn(cwd);
  const policy = loadPolicy(cwd);
  const [base = `origin/${policy.defaultBranch}`, ...paths] = args;
  const found = [];
  let file = '';
  let line = 0;
  for (const text of git('diff', '--unified=0', '--no-color', `${base}...HEAD`, '--', ...paths).split('\n')) {
    if (text.startsWith('+++ ')) file = text.slice(6);
    else if (text.startsWith('@@')) line = Number(/\+(\d+)/.exec(text)[1]);
    else if (text.startsWith('+')) {
      const phrase = phraseIn(text.slice(1));
      if (phrase && !matchesAny(file, policy.generated.paths)) found.push({ at: `${file}:${line}`, phrase, text: text.slice(1).trim() });
      line += 1;
    }
  }
  if (found.length === 0) return console.log(`The diff from ${base} states no limits.`);

  const origins = new Map();
  for (const { at, phrase, text } of found) {
    if (!origins.has(phrase)) origins.set(phrase, git('log', '--reverse', '--format=%h %as %s', `-S${phrase}`, 'HEAD').split('\n')[0]);
    console.log(`${at}\n  says: ${text.length > 160 ? `${text.slice(0, 157)}...` : text}\n  "${phrase}" first appeared in: ${origins.get(phrase) || 'an uncommitted change'}`);
  }
}
