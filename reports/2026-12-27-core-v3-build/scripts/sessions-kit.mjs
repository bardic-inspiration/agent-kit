// Which copy of agent-kit a session loaded, from what its events show.
//
// Two methods, neither of which needs the session itself:
//   1. The SessionStart hook's line, "agent-kit loaded, stamp <8 hex>". The stamp is a hash
//      of the plugin's files (skills/check/scripts/stamp.mjs), so it names a commit only by
//      recomputing it for each commit: stampsByCommit() does that from git's own blobs.
//   2. Kit files a session was shown whole: a skill's text (inserted as "Base directory for
//      this skill: ..."), a kit file read with the Read tool, or one printed by `cat`. Each
//      is hashed and matched against every version of that file on the kit's main line.
//
//   3. A session's own comparison of two copies: when the plugin was replaced under a running
//      session and it ran `diff -r` between the copy moved to .trash and the new one, the
//      files that differ are matched against the files that differ between each pair of
//      main-line commits. One pair matching names both copies exactly.
//
// Imported by sessions-ledger.mjs. KIT is the agent-kit checkout; KIT_REF the branch whose
// first-parent line is "main" (default origin/main, else HEAD).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { KIT, textOf } from './sessions-lib.mjs';

const git = (...args) => execFileSync('git', ['-C', KIT, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const sha = (text) => createHash('sha256').update(text).digest('hex');
const blobCache = new Map();
const blob = (id) => {
  if (!blobCache.has(id)) blobCache.set(id, execFileSync('git', ['-C', KIT, 'cat-file', 'blob', id], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8'));
  return blobCache.get(id);
};

// A file's text as it is compared: line endings and outer blank space don't count.
const normal = (text) => text.replaceAll('\r', '').trim();
// A SKILL.md as a session is shown it: without its front matter.
const skillBody = (text) => normal(text.replaceAll('\r', '').replace(/^---\n[\s\S]*?\n---\n/, ''));

function ref() {
  if (process.env.KIT_REF) return process.env.KIT_REF;
  try {
    git('rev-parse', '--verify', '--quiet', 'origin/main');
    return 'origin/main';
  } catch {
    return 'HEAD';
  }
}

// The stamp rule of skills/check/scripts/stamp.mjs (as at KIT's checkout), applied to a commit's tree.
function stampOfTree(tree) {
  const paths = [...tree.keys()].filter((path) => ['.claude-plugin/plugin.json', '.antigravity-plugin/plugin.json', 'hooks.json'].includes(path) || (/^(agents|hooks|scripts|skills)\//.test(path) && !path.endsWith('/.DS_Store') && !path.endsWith('.DS_Store')));
  const hash = createHash('sha256');
  for (const path of paths.sort()) hash.update(path + '\n').update(blob(tree.get(path)).replaceAll('\r', ''));
  return hash.digest('hex').slice(0, 8);
}

let history = null;
// The kit's main line, oldest first: each commit with its time, its tree and its stamp.
export function kitHistory() {
  if (history) return history;
  const from = ref();
  const commits = git('log', '--first-parent', '--reverse', '--format=%H%x09%cI%x09%s', from)
    .trim()
    .split('\n')
    .map((line) => {
      const [id, time, subject] = line.split('\t');
      const tree = new Map();
      for (const entry of git('ls-tree', '-r', id).trim().split('\n')) {
        const [meta, path] = entry.split('\t');
        const [mode, type, object] = meta.split(' ');
        if (type === 'blob' && mode !== '120000') tree.set(path, object);
      }
      return { id, short: id.slice(0, 7), time: new Date(time).toISOString(), subject, tree };
    });
  let previous = null;
  for (const commit of commits) {
    commit.stamp = stampOfTree(commit.tree);
    const pluginPaths = (tree) => [...tree].filter(([path]) => /^(agents|hooks|scripts|skills|\.claude-plugin)\//.test(path) || path === 'hooks.json');
    const before = new Map(previous ? pluginPaths(previous.tree) : []);
    const now = new Map(pluginPaths(commit.tree));
    commit.changed = [...new Set([...before.keys(), ...now.keys()])].filter((path) => before.get(path) !== now.get(path)).sort();
    previous = commit;
  }
  history = { ref: from, commits };
  return history;
}

// The commits (by position on the main line) at which `path` holds text that `matches` accepts.
function commitsWith(path, matches) {
  const { commits } = kitHistory();
  const hits = [];
  commits.forEach((commit, position) => {
    const object = commit.tree.get(path);
    if (object && matches(blob(object))) hits.push(position);
  });
  return hits;
}

const KIT_PATH = /\/(agent-kit(?:~g\d+)?)\/((?:skills|scripts|hooks|agents|\.claude-plugin)\/[^\s"'`;|&<>)]+)/;

// Every sign in a parsed session of which kit files it held. Each: when, how, which copy's
// folder name (agent-kit, agent-kit~g2, ...), the file, and the main-line commits it matches.
export function kitEvidence(session) {
  const evidence = [];
  const add = (t, how, dir, path, matches, note = '') => {
    const hits = commitsWith(path, matches);
    evidence.push({ t, how, dir, path, hits, note });
  };

  for (const insert of session.inserts) {
    if (insert.type !== 'skill') continue;
    const [first] = insert.text.split('\n');
    const where = KIT_PATH.exec(first + '/SKILL.md') || /\/(agent-kit(?:~g\d+)?)\/(skills\/[\w-]+)/.exec(first);
    if (!where) continue;
    const path = where[2].endsWith('SKILL.md') ? where[2] : `${where[2]}/SKILL.md`;
    const shown = normal(insert.text.replace(/^Base directory for this skill:.*\n+/, ''));
    const withoutArguments = normal(shown.replace(/\n+ARGUMENTS:[\s\S]*$/, ''));
    add(insert.t, 'skill_text', where[1], path, (text) => [shown, withoutArguments].includes(skillBody(text)));
  }

  for (const use of session.toolUses) {
    if (use.name === 'Read') {
      const where = KIT_PATH.exec(use.input.file_path || '');
      const file = use.result?.meta?.file;
      if (!where || !file || typeof file.content !== 'string') continue;
      const whole = (file.startLine || 1) === 1 && (!file.totalLines || file.numLines === file.totalLines);
      if (!whole) continue;
      add(use.result.t, 'read_tool', where[1], where[2], (text) => normal(text) === normal(file.content));
    } else if (use.name === 'Bash') {
      const command = use.input.command || '';
      const output = typeof use.result?.meta?.stdout === 'string' ? use.result.meta.stdout : use.result?.text || '';
      if (!output) continue;
      for (const match of command.matchAll(/\bcat\s+((?:"[^"]*"|'[^']*'|[^\s;|&<>])+)/g)) {
        const where = KIT_PATH.exec(match[1].replace(/["']/g, '') + ' ');
        if (!where || /[*?]/.test(where[2])) continue;
        const flat = output.replaceAll('\r', '');
        // A file printed whole matches a version; one cut short by a pipe or by the harness matches none,
        // which says nothing about the version, so it is recorded apart and not weighed.
        add(use.result.t, 'bash_cat', where[1], where[2], (text) => normal(text).length > 200 && flat.includes(normal(text)));
        if (!evidence.at(-1).hits.length) evidence.at(-1).how = 'bash_cat_partial';
      }
    }
  }

  // A comparison the session ran between a copy in .trash and the copy that replaced it.
  const { commits } = kitHistory();
  const swaps = [];
  for (const use of session.toolUses) {
    if (use.name !== 'Bash' || !use.result) continue;
    const command = use.input.command || '';
    if (!/\bdiff\s+-r/.test(command) || !command.includes('.trash/') || !command.includes('/synced')) continue;
    const rel = (path) => (/\/(agent-kit(?:~g\d+)?)(?:\/(.*))?$/.exec(path) || []).slice(1);
    const differing = new Set();
    let oldDir = '';
    let newDir = '';
    for (const line of use.result.text.split('\n')) {
      const only = /^Only in (\S+): (.+)$/.exec(line);
      const pair = /^Files (\S+) and (\S+) differ$/.exec(line) || /^diff -r\w* (\S+) (\S+)$/.exec(line);
      if (only) {
        const [dir, inside] = rel(only[1]);
        if (!dir || only[2] === '.in_use') continue;
        differing.add(`${inside ? `${inside}/` : ''}${only[2]}`);
      } else if (pair) {
        const [dirA, pathA] = rel(pair[1]);
        const [dirB] = rel(pair[2]);
        if (!dirA || !pathA) continue;
        differing.add(pathA);
        if (pair[1].includes('.trash/')) [oldDir, newDir] = [dirA, dirB];
        else [oldDir, newDir] = [dirB, dirA];
      }
    }
    if (!differing.size) continue;
    // The pairs of main-line commits whose trees differ in exactly these files (a name may be a folder).
    const pairs = [];
    for (let i = 0; i < commits.length; i += 1) {
      for (let j = i + 1; j < commits.length; j += 1) {
        const [a, b] = [commits[i].tree, commits[j].tree];
        const changed = [...new Set([...a.keys(), ...b.keys()])].filter((path) => a.get(path) !== b.get(path));
        const covers = (name, path) => path === name || path.startsWith(`${name}/`);
        if (changed.length && changed.every((path) => [...differing].some((name) => covers(name, path))) && [...differing].every((name) => changed.some((path) => covers(name, path)))) pairs.push([i, j]);
      }
    }
    swaps.push({ t: use.result.t, oldDir, newDir, files: [...differing].sort(), pairs });
  }
  swaps.sort((x, y) => x.t.localeCompare(y.t));
  // Each replacement starts a new copy; what was shown before it belongs to the copy before.
  for (const item of evidence) item.copy = 1 + swaps.filter((swap) => swap.t <= item.t).length;
  swaps.forEach((swap, index) => {
    const note = `differ: ${swap.files.join(' ')}`;
    evidence.push({ t: swap.t, how: 'copy_diff', dir: swap.oldDir, path: '(the copy replaced)', hits: swap.pairs.length === 1 ? [swap.pairs[0][0]] : [], note, copy: index + 1 });
    evidence.push({ t: swap.t, how: 'copy_diff', dir: swap.newDir, path: '(the copy that replaced it)', hits: swap.pairs.length === 1 ? [swap.pairs[0][1]] : [], note, copy: index + 2 });
  });
  const copies = [{ index: 1, dir: evidence.find((item) => item.copy === 1)?.dir || '', from: '' }, ...swaps.map((swap, index) => ({ index: index + 2, dir: swap.newDir, from: swap.t }))];

  // The folder names of the copies the session's commands and skills named, with first sight of each.
  const dirs = new Map();
  const see = (t, text) => {
    for (const match of String(text).matchAll(/\/(agent-kit(?:~g\d+)?)\/(?:skills|scripts|hooks|agents)\//g)) if (!dirs.has(match[1])) dirs.set(match[1], t);
  };
  for (const insert of session.inserts) if (insert.type === 'skill') see(insert.t, insert.text.split('\n')[0]);
  for (const use of session.toolUses) see(use.t, use.name === 'Bash' ? use.input.command : use.input.file_path || '');

  // The SessionStart hook's own line, wherever it shows: hook progress, inserted text, tool output.
  const stamps = [];
  const stampLine = /agent-kit loaded, stamp ([0-9a-f]{8})\b/g;
  for (const progress of session.hookProgress) for (const match of progress.output.matchAll(stampLine)) stamps.push({ t: progress.t, stamp: match[1], where: 'hook_progress' });
  for (const insert of session.inserts) for (const match of insert.text.matchAll(stampLine)) stamps.push({ t: insert.t, stamp: match[1], where: `inserted_${insert.type}` });
  for (const use of session.toolUses) for (const match of (use.result?.text || '').matchAll(stampLine)) stamps.push({ t: use.result.t, stamp: match[1], where: `tool_result_${use.name}` });
  for (const said of session.texts) for (const match of said.text.matchAll(stampLine)) stamps.push({ t: said.t, stamp: match[1], where: 'assistant_text' });

  return { evidence, copies, dirs, stamps };
}

// The run of main-line commits that every piece of evidence agrees with, for one copy's folder.
export function kitRange(evidence) {
  const { commits } = kitHistory();
  let agreed = null;
  let unmatched = 0;
  for (const item of evidence) {
    if (item.how === 'bash_cat_partial') continue;
    if (!item.hits.length) {
      unmatched += 1;
      continue;
    }
    agreed = agreed === null ? new Set(item.hits) : new Set(item.hits.filter((position) => agreed.has(position)));
  }
  if (agreed === null) return { first: '', last: '', positions: [], unmatched, conflict: false };
  const positions = [...agreed].sort((a, b) => a - b);
  if (!positions.length) return { first: '', last: '', positions, unmatched, conflict: true };
  return { first: commits[positions[0]].short, last: commits[positions.at(-1)].short, positions, unmatched, conflict: false };
}

// The commit that was the head of the kit's main line at a given time: what a copy synced then would hold.
export function headAt(time) {
  const { commits } = kitHistory();
  return [...commits].reverse().find((commit) => commit.time <= time) || null;
}

export const stampCommits = (stamp) => kitHistory().commits.filter((commit) => commit.stamp === stamp).map((commit) => commit.short);
export { sha, textOf };
