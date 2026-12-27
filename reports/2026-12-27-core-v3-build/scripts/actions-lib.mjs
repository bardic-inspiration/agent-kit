// Shared by the actions-*.mjs scripts: reading sessions, splitting them into turns,
// classing what came into a session, reading shell commands, and writing CSV.
//
// Sessions are read from the saved pages (RAW/events) through flatten.mjs, not from
// the flat files, for three things the flat files leave out: which events belong to a
// subagent (parent_tool_use_id, agent_id), where a `user` event came from (origin.kind,
// hook_feedback), and tool results whole. Everything else is the flat line as documented
// at the top of flatten.mjs: the same events, in the same order.
//
// RAW is $LEDGER_RAW. LEDGER is $LEDGER_OUT (default: ../ledger beside this folder).
// BIG is $LEDGER_BIG (default: RAW/../big). GH is $LEDGER_GH (default: RAW/../gh), the
// GitHub collector's saved API pages; everything here works without it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAW = process.env.LEDGER_RAW;
if (!RAW) {
  console.error('set LEDGER_RAW to the folder that holds the raw results');
  process.exit(2);
}
const HERE = dirname(fileURLToPath(import.meta.url));
export const LEDGER = process.env.LEDGER_OUT || join(HERE, '..', 'ledger');
export const BIG = process.env.LEDGER_BIG || join(RAW, '..', 'big');
export const GH = process.env.LEDGER_GH || join(RAW, '..', 'gh');
const { eventsOf, flatten } = await import('./flatten.mjs');

export const REPO = 'bardic-inspiration/core';
export const PLAN = 182;
export const CHECKOUT = '/home/user/core';
/** When plan #182 closed, as the coordinator gave it. Orchestrator turns that start later are marked. */
export const PLAN_CLOSED = process.env.LEDGER_PLAN_CLOSED || '2026-12-27T03:21:00Z';

// ---------- the index ----------

export function readIndex() {
  const index = JSON.parse(readFileSync(join(RAW, 'index.json'), 'utf8'));
  const build = index.sessions.filter((row) => row.in_build);
  return { orchestrator: index.orchestrator, sessions: build, children: build.filter((row) => row.id !== index.orchestrator) };
}

export function sessionRecord(id) {
  const path = join(RAW, 'get_session', `${id}.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).ccr : null;
}

/** The issue numbers a text names, in order: "#428 #427 5e: ..." gives [428, 427]. */
export const issuesIn = (text) => [...String(text || '').matchAll(/#(\d+)/g)].map((match) => Number(match[1]));

// ---------- events ----------

// One event, flat as flatten.mjs makes it (tool results whole), with what it leaves out.
function enrich(event) {
  const line = flatten(event, { whole: true });
  const kind = Object.keys(event).find((key) => key !== 'created_at');
  const body = event[kind] || {};
  const inner = kind === 'internal_anthropic_catchall' ? body : body.internal_anthropic_catchall || body;
  line.parent = inner.parent_tool_use_id || null; // set on every event of a subagent
  line.agent = inner.agent_id || null;
  if (kind === 'user') {
    line.from = inner.origin?.kind || ''; // 'task-notification', 'peer', ...
    line.hook_feedback = Boolean(inner.hook_feedback);
    line.replay = Boolean(inner.isReplay);
    line.tur = inner.tool_use_result;
    // A message typed with an attachment or on a phone arrives as text blocks, not a string.
    if (line.text === undefined && Array.isArray(line.blocks) && line.blocks.length && line.blocks.every((block) => block.type !== 'tool_result')) {
      line.text = line.blocks.map((block) => block.text ?? `[${block.type}]`).join('\n');
      line.as_blocks = true;
    }
  }
  if (kind === 'assistant') line.api_error = inner.is_api_error_message ? String(inner.api_error_status || inner.error || 'error') : '';
  return line;
}

const cache = new Map();
let orchestratorId;
/** Every event of a session, oldest first, enriched, with `inb` set on each message into the session. Empty when no page of it is saved. */
export function load(id) {
  if (cache.has(id)) return cache.get(id);
  orchestratorId ??= readIndex().orchestrator;
  const events = existsSync(join(RAW, 'events', id)) ? eventsOf(id).map(enrich) : [];
  // A background task that ends is told to the session; the transcript keeps that either as a
  // `user` event or only as a `system` one. The system one counts where there is no user one.
  const told = new Set();
  for (const event of events) {
    if (event.kind === 'user' && event.text !== undefined && /^<task-notification>/.test(event.text)) told.add(event.text.match(/<task-id>([^<]+)</)?.[1]);
  }
  for (const event of events) event.inb = inbound(event, orchestratorId, told);
  cache.set(id, events);
  return events;
}

/** tool_use id -> the call, its input, when it was made, and its result, over one session. */
export function toolCalls(events) {
  const calls = new Map();
  for (const event of events) {
    if (event.kind === 'assistant') {
      for (const block of event.blocks) if (block.type === 'tool_use') calls.set(block.id, { id: block.id, name: block.name, input: block.input || {}, at: event.t, parent: event.parent, agent: event.agent });
    }
    if (event.kind === 'user' && event.blocks && !event.as_blocks) {
      for (const block of event.blocks) {
        if (block.type !== 'tool_result') continue;
        const call = calls.get(block.tool_use_id);
        if (call && call.result === undefined) Object.assign(call, { result: block.text ?? '', result_at: event.t, is_error: block.is_error, tur: event.tur });
      }
    }
  }
  return calls;
}

export const toolName = (name) => String(name).replace(/^mcp__claude-code-remote__/, '');

// ---------- what came into a session ----------

// The class of one inbound event, or null when the event is not a message into the
// session (a tool result, or a prompt to one of the session's own subagents).
// README.actions.md, "How each origin is detected", states these rules.
function inbound(event, orchestrator, told) {
  if (event.kind === 'other' && event.sub === 'queued_notification') {
    const note = event.notification || {};
    const text = String(note.content ?? '');
    const base = { text, body: text, sender: '', queued_at: note.queued_at || '', notification_id: note.notification_id || '', channel: `queued_notification:${note.origin}` };
    if (note.origin === 'mcp_send_message') {
      const sender = text.match(/<cross-session-message from-session="(session_\w+)"/)?.[1] || '';
      return { ...base, class: sender === orchestrator ? 'orchestrator' : 'other_session', sender, body: crossBody(text) };
    }
    if (note.origin === 'trigger_fire') return { ...base, class: 'scheduled' };
    if (note.origin === 'github_webhook') return { ...base, class: 'github' };
    return { ...base, class: 'other' };
  }
  if (event.kind === 'system' && event.sub === 'task_notification') {
    if (event.parent || !event.output_file || event.status === 'stopped' || told.has(event.task_id)) return null;
    const text = String(event.summary ?? '');
    return { text, body: text, sender: '', queued_at: '', notification_id: '', channel: 'system:task_notification', class: event.handback === undefined ? 'task_notification' : 'subagent_handback' };
  }
  if (event.kind !== 'user' || event.text === undefined) return null;
  if (event.parent) return null; // the prompt of a subagent
  const text = event.text;
  const base = { text, body: text, sender: '', queued_at: '', notification_id: '', channel: `user:${event.origin || event.from || event.platform || (event.hook_feedback ? 'hook_feedback' : event.synthetic ? 'synthetic' : 'unmarked')}` };
  if (event.origin === 'mcp_create_session') return { ...base, class: 'starting_prompt', sender: 'parent' };
  if (event.origin === 'mcp_send_message') {
    const sender = text.match(/<cross-session-message from-session="(session_\w+)"/)?.[1] || '';
    return { ...base, class: sender === orchestrator ? 'orchestrator' : 'other_session', sender, body: crossBody(text) };
  }
  if (event.from === 'task-notification' || /^<task-notification>/.test(text)) return { ...base, class: 'task_notification' };
  if (event.from === 'peer' || /\[Subagent hand-back\]/.test(text.slice(0, 200))) return { ...base, class: 'subagent_handback' };
  if (event.hook_feedback) return { ...base, class: 'hook_feedback' };
  if (event.synthetic && /^Base directory for this skill:/.test(text)) return { ...base, class: 'skill_text' };
  if (/^\[Request interrupted by user/.test(text)) return { ...base, class: 'owner_interrupt' };
  if (/^This session is being continued from a previous conversation/.test(text)) return { ...base, class: 'compaction_summary' };
  if (event.synthetic) return { ...base, class: 'synthetic_other' };
  if (event.platform && !event.origin && !event.from) return { ...base, class: 'owner' };
  return { ...base, class: 'other' };
}

// The words of a cross-session message, without the frame the platform puts around them.
export function crossBody(text) {
  const inner = text.replace(/^<cross-session-message[^>]*>\n?/, '').replace(/\n?<\/cross-session-message>\s*$/, '');
  const lines = inner.split('\n');
  const start = lines.findIndex((line) => line.trim() === '');
  const body = start >= 0 && /sent by another Claude Code session/.test(lines[0]) ? lines.slice(start + 1) : lines;
  // The frame escapes <, > and & in the words; they are put back.
  return body.map((line) => line.replace(/^ {4}/, '')).join('\n').trim().replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
}

/** Classes that are words from someone: a person or another session. The rest are the session's own machinery. */
export const SPOKEN = new Set(['starting_prompt', 'owner', 'orchestrator', 'other_session']);

// ---------- turns ----------

// A turn ends at each `result` event of the session's own thread. It starts at the first
// inbound event after the turn before it ended, or at its first own assistant event when
// nothing inbound came first. Subagent events (parent set) are kept in `sub`.
// Inbound events before the turn's first assistant event are its `wakes`; later ones came `during` it.
export function turnsOf(events) {
  const turns = [];
  let turn = null;
  // Numbered from 0, as turns.csv numbers them.
  const open = (at) => (turn ??= { index: turns.length, start: at, wakes: [], during: [], main: [], sub: [], system: [], began: false });
  for (const event of events) {
    if (event.inb) {
      const current = open(event.t);
      (current.began ? current.during : current.wakes).push(event);
      continue;
    }
    if (event.parent) {
      (turn || turns.at(-1) || open(event.t)).sub.push(event);
      continue;
    }
    if (event.kind === 'assistant' || (event.kind === 'user' && event.blocks)) {
      const current = open(event.t);
      if (event.kind === 'assistant') current.began = true;
      current.main.push(event);
      continue;
    }
    if (event.kind === 'result') {
      const current = open(event.t);
      current.end = event.t;
      current.result = event;
      turns.push(current);
      turn = null;
      continue;
    }
    if (event.kind === 'system') (turn || turns.at(-1))?.system.push(event);
  }
  if (turn && (turn.main.length || turn.wakes.length)) {
    turn.unfinished = true;
    turn.end = (turn.main.at(-1) || turn.wakes.at(-1)).t;
    turns.push(turn);
  }
  // A notification queued during one turn and first read in the next woke the next one.
  for (const [at, current] of turns.entries()) {
    const before = turns[at - 1];
    if (current.wakes.length || !before) continue;
    const firstRead = current.main.flatMap((event) => (event.kind === 'user' ? [event.tur] : [])).find((tur) => tur && Array.isArray(tur.notifications));
    if (!firstRead) continue;
    const ids = new Set(firstRead.notifications.map((note) => note.notification_id));
    current.carried = before.during.filter((event) => ids.has(event.inb.notification_id));
  }
  return turns;
}

/** The last text the session's own thread wrote in a turn: the `result` text, or failing that its last text block. */
export function closing(turn) {
  if (turn.result?.text) return turn.result.text;
  for (const event of [...turn.main].reverse()) {
    if (event.kind !== 'assistant') continue;
    const text = event.blocks.filter((block) => block.type === 'text' && block.text).map((block) => block.text).join('\n');
    if (text) return text;
  }
  return '';
}

/** What woke a turn: its first inbound event, or the first carried over, or nothing seen. */
export function wake(turn) {
  const first = turn.wakes[0] || turn.carried?.[0];
  if (!first) return { class: '', how: 'none_seen', event: null };
  return { class: first.inb.class, how: turn.wakes[0] ? 'arrived_first' : 'carried_over', event: first };
}

/** The WrapUp call of a turn, if it made one: { ask, blocked, actions, recap }. */
export function wrapUp(turn) {
  let found = null;
  for (const event of turn.main) {
    if (event.kind !== 'assistant') continue;
    for (const block of event.blocks) if (block.type === 'tool_use' && block.name === 'WrapUp') found = block.input || {};
  }
  return found;
}

// ---------- text ----------

export const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
export const excerpt = (text, length = 200) => {
  const one = flat(text);
  return one.length > length ? `${one.slice(0, length - 1)}…` : one;
};
export const norm = (text) => flat(text).toLowerCase();
export const seconds = (from, to) => (from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 1000) : '');
export const short = (id) => String(id || '').slice(-6);

// ---------- shell commands ----------

// Blanks out what a command only quotes, so that a regex for a command does not match
// words inside a comment body or a commit message: single-quoted text, double-quoted
// text except $NAME, ${NAME} and $(...) (which runs), heredoc bodies, and # comments.
// The result has the same length as the command, so positions point into the original.
// Also returns the heredocs: { word, body, at } with `at` the position of the `<<`.
export function lex(command) {
  const out = command.split('');
  const heredocs = [];
  const pending = [];
  const blank = (from, to) => {
    for (let at = from; at < to; at += 1) out[at] = ' ';
  };
  let at = 0;
  const length = command.length;
  const code = (closer) => {
    let depth = 0;
    while (at < length) {
      const char = command[at];
      if (char === '\\') {
        at += 2;
        continue;
      }
      if (char === "'") {
        const end = command.indexOf("'", at + 1);
        const stop = end < 0 ? length : end;
        blank(at + 1, stop);
        at = stop + 1;
        continue;
      }
      if (char === '"') {
        at += 1;
        doubleQuoted();
        continue;
      }
      if (char === '`') {
        if (closer === '`') return;
        at += 1;
        code('`');
        at += 1;
        continue;
      }
      if (char === '$' && command[at + 1] === '(') {
        at += 2;
        code(')');
        at += 1;
        continue;
      }
      if (char === '(') depth += 1;
      if (char === ')') {
        if (depth === 0 && closer === ')') return;
        depth -= 1;
      }
      if (char === '#' && (at === 0 || /[\s;&|(]/.test(command[at - 1]))) {
        const end = command.indexOf('\n', at);
        const stop = end < 0 ? length : end;
        blank(at, stop);
        at = stop;
        continue;
      }
      if (char === '<' && command[at + 1] === '<' && command[at + 2] !== '<') {
        const match = /^<<(-?)\s*(?:'([^']+)'|"([^"]+)"|\\?([A-Za-z_][\w.-]*))/.exec(command.slice(at));
        if (match) {
          pending.push({ word: match[2] || match[3] || match[4], dash: Boolean(match[1]), at });
          at += match[0].length;
          continue;
        }
      }
      if (char === '\n' && pending.length) {
        at += 1;
        while (pending.length) {
          const doc = pending.shift();
          const from = at;
          let bodyEnd = length;
          let next = length;
          while (at < length) {
            const lineEnd = command.indexOf('\n', at);
            const stop = lineEnd < 0 ? length : lineEnd;
            const line = command.slice(at, stop);
            if ((doc.dash ? line.replace(/^\t+/, '') : line) === doc.word) {
              bodyEnd = at;
              next = Math.min(stop + 1, length);
              break;
            }
            at = stop + 1;
            if (lineEnd < 0) break;
          }
          heredocs.push({ word: doc.word, at: doc.at, body: command.slice(from, Math.max(from, bodyEnd === length ? length : bodyEnd - 1)) });
          blank(from, next);
          at = next;
        }
        if (at > 0 && command[at - 1] === '\n') at -= 1; // let the newline end the simple command
        if (out[at] === '\n') at += 1;
        continue;
      }
      at += 1;
    }
  };
  const doubleQuoted = () => {
    while (at < length) {
      const char = command[at];
      if (char === '\\') {
        blank(at, Math.min(at + 2, length));
        at += 2;
        continue;
      }
      if (char === '"') {
        at += 1;
        return;
      }
      if (char === '$' && command[at + 1] === '(') {
        at += 2;
        code(')');
        at += 1;
        continue;
      }
      if (char === '`') {
        at += 1;
        code('`');
        at += 1;
        continue;
      }
      if (char === '$') {
        const name = /^\$(?:\{[^}]*\}|[A-Za-z_]\w*|[0-9@*#?$!])/.exec(command.slice(at));
        if (name) {
          at += name[0].length;
          continue;
        }
      }
      blank(at, at + 1);
      at += 1;
    }
  };
  code('');
  return { bones: out.join(''), heredocs };
}

/** Splits a command into simple commands at ; && || | & ( ) and newlines: each one's own text, its text with quotes blanked (`bones`), its position, and the separator `after` it. */
export function simpleCommands(command, lexed = lex(command)) {
  const { bones } = lexed;
  const parts = [];
  let start = 0;
  const cut = (end, after) => {
    // Trimmed by the blanked text, so that a heredoc body before a command is not taken as part of it,
    // and `text` and `bones` stay the same length.
    const slice = bones.slice(start, end);
    const lead = slice.length - slice.trimStart().length;
    const tail = slice.length - slice.trimEnd().length;
    if (slice.trim()) parts.push({ text: command.slice(start + lead, end - tail), bones: slice.trim(), start: start + lead, after });
  };
  for (let at = 0; at < bones.length; at += 1) {
    const char = bones[at];
    const two = bones.slice(at, at + 2);
    if (char === '\\') {
      at += 1;
    } else if (two === '&&' || two === '||') {
      cut(at, two);
      start = at + 2;
      at += 1;
    } else if (char === ';' || char === '\n' || char === '|') {
      cut(at, char);
      start = at + 1;
    } else if (char === '&' && bones[at + 1] !== '>' && bones[at - 1] !== '>' && bones[at - 1] !== '<') {
      cut(at, '&');
      start = at + 1;
    } else if ((char === '(' || char === ')') && bones[at - 1] !== '$') {
      if (char === '(' && /[\w=]/.test(bones[at - 1] || ' ')) continue; // name=(array) or f()
      cut(at, char);
      start = at + 1;
    } else if (char === '$' && bones[at + 1] === '(') {
      cut(at, '$('); // what is inside a command substitution runs, and is cut as its own commands
      start = at + 2;
      at += 1;
    } else if (char === '`') {
      cut(at, '`');
      start = at + 1;
    } else if (char === '{' && /\s/.test(bones[at + 1] || '') && (at === 0 || /[\s;&|]/.test(bones[at - 1]))) {
      cut(at, '{');
      start = at + 1;
    } else if (char === '}' && (at === 0 || /[\s;]/.test(bones[at - 1]))) {
      cut(at, '}');
      start = at + 1;
    }
  }
  cut(bones.length, '');
  // `conditional` says a command runs only if something before it in the same call went a
  // certain way: 'if' inside if ... fi (after its test), '&&' or '||' after one of those.
  let depth = 0;
  let inTest = false;
  let before = '';
  for (const part of parts) {
    const lead = /^(?:(?:then|do|else|elif|if|while|until|time|!)\s+)+/.exec(part.bones);
    const leading = lead ? lead[0].trim().split(/\s+/) : [];
    if (leading.includes('then') || leading.includes('else')) inTest = false;
    if (leading.includes('if')) {
      depth += 1;
      inTest = true;
    }
    if (leading.includes('elif')) inTest = true;
    if (/^then$|^else$/.test(part.bones)) inTest = false;
    if (/^fi$/.test(part.bones)) depth = Math.max(0, depth - 1);
    part.conditional = depth > 0 && !inTest && !/^fi$/.test(part.bones) ? 'if' : before === '&&' || before === '||' ? before : '';
    before = part.after;
    if (lead) {
      part.text = part.text.slice(lead[0].length);
      part.bones = part.bones.slice(lead[0].length);
      part.start += lead[0].length;
    }
  }
  return parts.filter((part) => part.bones && !/^(?:then|do|done|fi|else|esac|;;)$/.test(part.bones));
}

/** Replaces $NAME and ${NAME} with what the command itself assigned; leaves the rest as written. */
export function expand(text, values) {
  return String(text).replace(/\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g, (all, braced, bare) => (values.has(braced || bare) ? values.get(braced || bare) : all));
}

/** The words of a simple command, with quotes removed from each (no expansion). */
export function words(text) {
  const found = [];
  const pattern = /(?:[^\s"'\\]+|"(?:[^"\\]|\\[\s\S])*"?|'[^']*'?|\\[\s\S])+/g;
  for (const match of text.matchAll(pattern)) {
    found.push(match[0].replace(/"((?:[^"\\]|\\[\s\S])*)"?|'([^']*)'?|\\([\s\S])/g, (all, double, single, escaped) => (double !== undefined ? double.replace(/\\(["\\$`])/g, '$1') : single !== undefined ? single : escaped)));
  }
  return found;
}

// How a Bash call ended, from its result: the tool marks a non-zero exit as an error whose
// text starts "Exit code N". A background call has no status in its own result.
export function bashExit(call) {
  if (call.result === undefined) return { status: '', note: 'no result saved' };
  const text = String(call.result);
  const background = /^Command running in background with ID: (\w+)/.exec(text);
  if (background) return { status: '', note: 'background', task: background[1] };
  const code = /^Exit code (\d+)/.exec(text);
  if (call.is_error) {
    if (code) return { status: Number(code[1]), note: '' };
    if (/^Permission to use|permission|denied|was blocked|not allowed/i.test(text.slice(0, 300))) return { status: '', note: 'denied' };
    if (/timed out|timeout/i.test(text.slice(0, 200))) return { status: '', note: 'timed out' };
    if (/interrupted|cancel/i.test(text.slice(0, 200))) return { status: '', note: 'interrupted' };
    return { status: '', note: 'error' };
  }
  return { status: 0, note: '' };
}

// ---------- what a shell command does ----------

export const KIT_COMMANDS = ['verify', 'check-pr', 'classify', 'branch', 'file-plan', 'flow', 'next', 'advance', 'gate', 'final-pr', 'close-issues', 'claims', 'policy', 'rulesets', 'clean-branches', 'init', 'pack', 'help', '--help'];
const KIT_INVOKER = /(?:^|\/)kit\.(?:mjs|sh)$|^kit$|^\$\{?(?:kit|KIT|K)\}?$/;
const GH_WORD_FLAGS = new Set(['--jq', '-q', '-H', '--header', '-t', '--template', '--hostname', '--cache', '-p', '--preview']);
const GIT_LOCAL = new Set(['commit', 'merge', 'rebase', 'cherry-pick', 'revert', 'reset', 'apply', 'am', 'rm', 'mv', 'restore', 'stash', 'pull', 'tag']);

/** A script in another language that calls `gh api` itself: its writes can't be read from the command. */
const RUNS_GH = /['"]gh['"]\s*,\s*['"]api['"]|\bgh api\b/;

const resolvePath = (dir, path) => (path.startsWith('/') ? posix.normalize(path) : /^[$~]/.test(path) ? path : posix.normalize(posix.join(dir, path)));
export const whereIs = (path) => (path.startsWith(`${CHECKOUT}/`) && !path.startsWith(`${CHECKOUT}/.git/`) && !path.includes('/node_modules/') ? 'repo' : path.startsWith('/tmp/') ? 'scratch' : /^[$~(]/.test(path) ? 'unresolved' : 'other');

function ghApi(argv) {
  let method = '';
  let path = '';
  let input = '';
  const fields = {};
  for (let at = 2; at < argv.length; at += 1) {
    const word = argv[at];
    if (word === '-X' || word === '--method') method = argv[(at += 1)] || '';
    else if (/^-X./.test(word)) method = word.slice(2);
    else if (/^--method=/.test(word)) method = word.slice(9);
    else if (['-f', '-F', '--field', '--raw-field'].includes(word) || /^--(?:raw-)?field=/.test(word)) {
      const pair = word.includes('=') && word.startsWith('--') ? word.slice(word.indexOf('=') + 1) : argv[(at += 1)] || '';
      const cut = pair.indexOf('=');
      if (cut > 0) fields[pair.slice(0, cut)] = pair.slice(cut + 1);
    } else if (/^-[fF]./.test(word)) {
      const pair = word.slice(2);
      const cut = pair.indexOf('=');
      if (cut > 0) fields[pair.slice(0, cut)] = pair.slice(cut + 1);
    } else if (word === '--input') input = argv[(at += 1)] || '';
    else if (GH_WORD_FLAGS.has(word)) at += 1;
    else if (/^\d*>>?$|^<$/.test(word)) at += 1;
    else if (/^\d*>>?\S|^2>&1$/.test(word)) continue;
    else if (word.startsWith('-')) continue;
    else if (!path) path = word;
  }
  const hasFields = Object.keys(fields).length > 0 || Boolean(input);
  return { method: (method || (hasFields ? 'POST' : 'GET')).toUpperCase(), path: path.replace(/^\//, ''), fields, input };
}

// What kind of write a GitHub API call is, from its method and path; null for a read.
export function ghKind(method, path, fields = {}) {
  const repo = /^repos\/([^/]+\/[^/]+)\/(.*)$/.exec(path);
  const rest = (repo ? repo[2] : path).replace(/\?.*$/, '');
  const where = { repo: repo ? repo[1] : '' };
  let match;
  if (rest === 'graphql' || path === 'graphql') {
    const mutation = /mutation\b[^{(]*[{(][\s\S]*?(\w+)\s*\(/.exec(fields.query || '');
    return /\bmutation\b/.test(fields.query || '') ? { ...where, kind: 'graphql_mutation', target: mutation?.[1] || '' } : null;
  }
  if (method === 'GET') return null;
  if (rest === 'issues' && method === 'POST') return { ...where, kind: 'issue_created', target: '' };
  if ((match = /^issues\/([^/]+)\/comments$/.exec(rest)) && method === 'POST') return { ...where, kind: 'issue_comment', target: match[1] };
  if ((match = /^issues\/comments\/([^/]+)$/.exec(rest))) return { ...where, kind: method === 'DELETE' ? 'comment_deleted' : 'comment_edited', target: '', comment: match[1] };
  if ((match = /^issues\/([^/]+)$/.exec(rest)) && method === 'PATCH') return { ...where, kind: fields.state === 'closed' ? 'issue_closed' : fields.state === 'open' ? 'issue_reopened' : 'issue_edited', target: match[1] };
  if ((match = /^issues\/([^/]+)\/labels/.exec(rest))) return { ...where, kind: 'label', target: match[1] };
  if ((match = /^issues\/([^/]+)\/sub_issues?/.exec(rest))) return { ...where, kind: method === 'DELETE' ? 'sub_issue_removed' : /priority/.test(rest) ? 'sub_issue_reordered' : 'sub_issue_added', target: match[1] };
  if ((match = /^issues\/([^/]+)\/dependencies\/blocked_by/.exec(rest))) return { ...where, kind: method === 'DELETE' ? 'dependency_removed' : 'dependency_added', target: match[1] };
  if (rest === 'pulls' && method === 'POST') return { ...where, kind: 'pr_created', target: '' };
  if ((match = /^pulls\/([^/]+)$/.exec(rest)) && method === 'PATCH') return { ...where, kind: fields.state === 'closed' ? 'pr_closed' : fields.state === 'open' ? 'pr_reopened' : 'pr_edited', target: match[1] };
  if ((match = /^pulls\/([^/]+)\/merge$/.exec(rest))) return { ...where, kind: 'pr_merged', target: match[1] };
  if ((match = /^pulls\/([^/]+)\/update-branch$/.exec(rest))) return { ...where, kind: 'pr_branch_updated', target: match[1] };
  if ((match = /^pulls\/([^/]+)\/(reviews|comments|requested_reviewers)/.exec(rest))) return { ...where, kind: 'pr_review', target: match[1] };
  if (rest === 'git/refs' && method === 'POST') return { ...where, kind: 'branch_created', target: (fields.ref || '').replace(/^refs\/heads\//, '') };
  if ((match = /^git\/refs\/heads\/(.+)$/.exec(rest))) return { ...where, kind: method === 'DELETE' ? 'branch_deleted' : 'branch_moved', target: match[1] };
  if ((match = /^actions\/runs\/([^/]+)\/(rerun|rerun-failed-jobs|cancel)/.exec(rest))) return { ...where, kind: match[2] === 'cancel' ? 'ci_cancel' : 'ci_rerun', target: match[1] };
  if (/^actions\/workflows\/.*\/dispatches$/.test(rest)) return { ...where, kind: 'ci_dispatch', target: '' };
  if (rest === 'merges' && method === 'POST') return { ...where, kind: 'branch_merged_by_api', target: fields.base || '' };
  return { ...where, kind: 'other_write', target: rest.slice(0, 80) };
}

function gitPush(args) {
  const flags = [];
  const positional = [];
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at];
    if (/^\d*>>?$/.test(word)) at += 1;
    else if (/^\d*>|^2>&1$/.test(word)) continue;
    else if (word === '-o' || word === '--push-option' || word === '--repo') at += 1;
    else if (word.startsWith('-')) flags.push(word);
    else positional.push(word);
  }
  const force = flags.some((flag) => /^(?:--force|--force-with-lease(?:=.*)?|--force-if-includes|-[a-eg-z]*f[a-z]*)$/.test(flag)) || positional.slice(1).some((spec) => spec.startsWith('+'));
  const deletes = flags.some((flag) => flag === '--delete' || flag === '-d');
  const specs = positional.slice(1);
  const pushes = [];
  if (flags.includes('--tags')) pushes.push({ kind: 'tag_pushed', target: '', force });
  for (const spec of specs) {
    const plain = spec.replace(/^\+/, '');
    const [source, destination] = plain.includes(':') ? plain.split(':') : [plain, plain];
    const name = (destination || source).replace(/^refs\/heads\//, '');
    if (/^refs\/tags\//.test(destination || '')) pushes.push({ kind: 'tag_pushed', target: name, force });
    else if (deletes || (plain.includes(':') && source === '')) pushes.push({ kind: 'branch_deleted', target: name, force });
    else pushes.push({ kind: 'branch_pushed', target: name === 'HEAD' || name === '@' ? '' : name, force });
  }
  if (pushes.length === 0) pushes.push({ kind: 'branch_pushed', target: '', force });
  return pushes;
}

// Everything the scripts look for in one Bash command. `state` carries what lasts between
// a session's commands: the directory it is in and the files it wrote whose text is known.
//   kit       agent-kit commands: { sub, args, text, piped, to_file, last, only }
//   writes    writes to GitHub through `gh api` or `git push`: { kind, via, target, ... }
//   git       local git commands that change a checkout: { sub, args, text }
//   files     files written by redirection, tee, sed -i, cp/mv or a python or node heredoc: { path, how, size, where }
//   scripts   shell scripts run by path: { path, name, args, body }
export function scanCommand(command, state = { cwd: CHECKOUT, files: new Map() }) {
  const lexed = lex(command);
  const parts = simpleCommands(command, lexed);
  const vars = new Map();
  const loops = new Map();
  const found = { kit: [], writes: [], git: [], files: [], scripts: [], hidden: [], parts: parts.length };
  let dir = state.cwd || CHECKOUT;
  const docsOf = (part) => lexed.heredocs.filter((doc) => doc.at >= part.start && doc.at < part.start + part.text.length);

  for (const [index, part] of parts.entries()) {
    // NAME=value in front of, or instead of, a command
    let offset = /^(?:export|local|declare|readonly)\s+(?=[A-Za-z_]\w*=)/.exec(part.bones)?.[0].length ?? 0;
    for (;;) {
      const match = /^([A-Za-z_]\w*)=((?:"[^"]*"|'[^']*'|[^\s"'])*)(?:\s+|$)/.exec(part.bones.slice(offset));
      if (!match) break;
      const raw = part.text.slice(offset + match[1].length + 1, offset + match[1].length + 1 + match[2].length);
      const value = words(raw)[0] ?? '';
      const fromSubstitution = match[2] === '' && part.after === '$(' && offset + match[0].length >= part.bones.length;
      if (fromSubstitution || /`/.test(raw)) vars.delete(match[1]);
      else vars.set(match[1], expand(value, vars));
      offset += match[0].length;
    }
    const bones = part.bones.slice(offset);
    const text = part.text.slice(offset);
    if (!bones) continue;
    const loop = /^for\s+([A-Za-z_]\w*)\s+in\s*(.*)$/s.exec(bones);
    if (loop) {
      const list = words(expand(text.replace(/^for\s+\w+\s+in\s*/, ''), vars));
      if (list.length && part.after !== '$(' && list.every((item) => !/[$`*?]/.test(item))) loops.set(loop[1], list);
      else loops.delete(loop[1]);
      continue;
    }
    const argv = words(expand(text, vars));
    if (argv.length === 0) continue;
    const docs = docsOf(part);

    // files written by redirection
    for (const match of bones.matchAll(/(^|[^0-9&>])(1?>>?|&>>?)\s*([^\s;&|()<>]+)/g)) {
      const from = match.index + match[0].length - match[3].length;
      const target = words(expand(text.slice(from, from + match[3].length), vars))[0] || '';
      if (!target || target === '/dev/null' || /^&\d$/.test(target)) continue;
      const path = resolvePath(dir, target);
      const append = match[2].includes('>>');
      const doc = /^cat\b/.test(bones) ? docs[0] : null;
      const said = /^(?:echo|printf)\b/.test(bones) ? words(text).slice(1).filter((word) => !/^\d*>>?/.test(word)).join(' ') : null;
      const content = doc ? doc.body : said;
      if (doc) state.files.set(path, append ? `${state.files.get(path) ?? ''}${doc.body}\n` : doc.body);
      else if (!append) state.files.delete(path);
      found.files.push({ path, how: append ? '>>' : '>', size: content === null ? '' : content.length, where: whereIs(path), text: part.text });
    }
    if (argv[0] === 'tee') for (const target of argv.slice(1).filter((word) => !word.startsWith('-') && word !== '/dev/null' && !/^\d*>|^2>&1$/.test(word))) found.files.push({ path: resolvePath(dir, target), how: 'tee', size: '', where: whereIs(resolvePath(dir, target)), text: part.text });
    if (argv[0] === 'sed' && argv.slice(1).some((word) => /^-[a-zA-Z]*i/.test(word) || word === '--in-place')) {
      const target = argv.filter((word) => !/^\d*>|^2>&1$/.test(word)).at(-1);
      found.files.push({ path: resolvePath(dir, target), how: 'sed -i', size: '', where: whereIs(resolvePath(dir, target)), text: part.text });
    }
    if ((argv[0] === 'cp' || argv[0] === 'mv') && argv.length >= 3) {
      const target = resolvePath(dir, argv.filter((word) => !word.startsWith('-') && !/^\d*>|^2>&1$/.test(word)).at(-1));
      if (whereIs(target) === 'repo' || target === CHECKOUT) found.files.push({ path: target, how: argv[0], size: '', where: 'repo', text: part.text });
    }
    if (/^python3?$/.test(argv[0]) || argv[0] === 'node') {
      const ran = argv.slice(1).find((word) => !word.startsWith('-'));
      const sources = [...docs.map((doc) => doc.body), ...(ran && state.files.has(resolvePath(dir, ran)) ? [state.files.get(resolvePath(dir, ran))] : [])];
      if (sources.some((source) => RUNS_GH.test(source))) found.hidden.push({ how: `${argv[0]} runs gh`, text: part.text });
      for (const doc of docs) {
        const names = new Map([...doc.body.matchAll(/^\s*(?:const |let |var )?(\w+)\s*=\s*(['"])([^'"\n]+)\2\s*;?/gm)].map((match) => [match[1], match[3]]));
        for (const match of doc.body.matchAll(/open\(\s*(?:(['"])([^'"]+)\1|(\w+))\s*,\s*['"][wa]|writeFileSync\(\s*(?:(['"`])([^'"`]+)\4|(\w+))/g)) {
          const target = match[2] || match[5] || names.get(match[3] || match[6]);
          if (!target) {
            found.files.push({ path: `(${match[3] || match[6]})`, how: `${argv[0]} heredoc`, size: '', where: 'unresolved', text: part.text });
            continue;
          }
          const path = resolvePath(dir, target);
          found.files.push({ path, how: `${argv[0]} heredoc`, size: '', where: whereIs(path), text: part.text });
        }
      }
    }

    if (argv[0] === 'cd' && argv[1] && argv[1] !== '-') {
      dir = resolvePath(dir, argv[1]);
      continue;
    }

    // agent-kit, and other scripts run by path
    let at = 0;
    if (['node', 'bash', 'sh'].includes(argv[0])) {
      at = 1;
      while (at < argv.length && argv[at].startsWith('-') && argv[at] !== '-') at += 1;
    }
    const invoker = argv[at] || '';
    if (KIT_INVOKER.test(invoker) && KIT_COMMANDS.includes(argv[at + 1])) {
      const rest = [];
      let toFile = '';
      for (let next = at + 2; next < argv.length; next += 1) {
        const word = argv[next];
        if (/^(?:1|2|&)?>>?$/.test(word)) {
          if (!word.startsWith('2')) toFile = argv[next + 1] || '';
          next += 1;
        } else if (/^\d?>&\d$/.test(word) || /^2>/.test(word)) continue;
        else if (/^(?:1|&)?>>?\S/.test(word)) toFile = word.replace(/^(?:1|&)?>>?/, '');
        else rest.push(word);
      }
      found.kit.push({ conditional: part.conditional, sub: argv[at + 1], args: rest.join(' '), text: part.text, piped: part.after === '|', to_file: toFile ? resolvePath(dir, toFile) : '', last: index === parts.length - 1, only: parts.length === 1, part: index });
      continue;
    }
    if ((at === 1 && argv[0] !== 'node' && /\.sh$/.test(invoker)) || (at === 0 && /\/[\w.-]+\.sh$/.test(invoker))) {
      const path = resolvePath(dir, invoker);
      found.scripts.push({ path, name: posix.basename(path), args: argv.slice(at + 1).filter((word) => !/^\d*>|^2>&1$/.test(word)).join(' '), text: part.text, body: state.files.get(path) });
      continue;
    }

    // GitHub through the API
    if (argv[0] === 'gh' && argv[1] === 'api') {
      const call = ghApi(argv);
      const base = ghKind(call.method, call.path, call.fields);
      if (!base) continue;
      // the body, where the command holds it or names a file this session wrote
      let body;
      let bodyFrom = '';
      const given = call.fields.body;
      if (given !== undefined) {
        if (given === '@-') {
          const before = parts[index - 1];
          const fed = before && before.after === '|' ? words(expand(before.text, vars)) : null;
          if (docs[0]) [body, bodyFrom] = [docs[0].body, 'heredoc'];
          else if (fed && fed[0] === 'cat' && fed[1] && state.files.has(resolvePath(dir, fed[1]))) [body, bodyFrom] = [state.files.get(resolvePath(dir, fed[1])), 'file'];
          else bodyFrom = 'stdin';
        } else if (given.startsWith('@')) {
          const path = resolvePath(dir, given.slice(1));
          if (state.files.has(path)) [body, bodyFrom] = [state.files.get(path), 'file'];
          else bodyFrom = 'file not seen written';
        } else if (given === '' && part.after === '$(') {
          const next = parts[index + 1];
          const nextDocs = next ? docsOf(next) : [];
          if (nextDocs[0]) [body, bodyFrom] = [nextDocs[0].body, 'heredoc'];
          else if (next && /^cat\s/.test(next.bones)) {
            const path = resolvePath(dir, words(expand(next.text, vars))[1] || '');
            if (state.files.has(path)) [body, bodyFrom] = [state.files.get(path), 'file'];
          }
        } else if (/^\$\w+$|^\$\{\w+\}$/.test(given)) bodyFrom = 'variable';
        else [body, bodyFrom] = [given, 'inline'];
      }
      const targets = [base.target];
      let expanded = '';
      const variable = /\$\{?([A-Za-z_]\w*)\}?/.exec(String(base.target));
      if (variable && loops.has(variable[1])) {
        targets.splice(0, 1, ...loops.get(variable[1]).map((value) => String(base.target).replace(variable[0], value)));
        expanded = `for ${variable[1]}`;
      } else if (/\$/.test(String(base.target)) || /\$/.test(String(base.comment || ''))) expanded = 'unresolved';
      for (const target of targets) {
        found.writes.push({ ...base, conditional: part.conditional, target, via: 'gh api', method: call.method, path: call.path, fields: call.fields, body, body_from: bodyFrom, expanded, text: part.text, part: index, piped: part.after === '|' });
      }
      continue;
    }

    // git
    if (argv[0] === 'git') {
      let next = 1;
      let gitDir = dir;
      while (next < argv.length && (argv[next] === '-C' || argv[next] === '-c' || argv[next].startsWith('--git-dir') || argv[next].startsWith('--work-tree'))) {
        if (argv[next] === '-C') gitDir = resolvePath(dir, argv[next + 1] || '');
        next += argv[next] === '-C' || argv[next] === '-c' ? 2 : 1;
      }
      const sub = argv[next];
      const args = argv.slice(next + 1);
      const plain = args.filter((word) => !/^\d*>|^2>&1$/.test(word));
      const names = plain.filter((word) => !word.startsWith('-'));
      const flags = plain.filter((word) => word.startsWith('-'));
      if (sub === 'push') {
        for (const push of gitPush(args)) found.writes.push({ conditional: part.conditional, repo: '', kind: push.kind, target: push.target, via: 'git push', method: '', path: '', fields: {}, force: push.force, expanded: /\$/.test(push.target) ? 'unresolved' : '', text: part.text, part: index, piped: part.after === '|', dir: gitDir });
      } else if (GIT_LOCAL.has(sub)) {
        if (sub === 'stash' && /^(?:list|show)$/.test(plain[0] || '')) continue;
        if (sub === 'tag' && (names.length === 0 || flags.some((flag) => /^(?:-l|--list|--contains|--points-at|-n\d*)$/.test(flag)))) continue;
        if (sub === 'apply' && flags.some((flag) => /^--(?:check|stat|numstat|summary)$/.test(flag))) continue;
        found.git.push({ sub, args: plain.join(' '), text: part.text, dir: gitDir });
      } else if (sub === 'checkout' || sub === 'switch') {
        const creates = plain.findIndex((word) => /^(?:-b|-B|-c|-C|--create|--orphan)$/.test(word));
        const quietCreate = plain.findIndex((word) => /^-q[bB]$|^-[bB]q$/.test(word));
        if (creates >= 0 || quietCreate >= 0) found.git.push({ sub: 'branch_create', args: plain.join(' '), branch: plain[(creates >= 0 ? creates : quietCreate) + 1] || '', text: part.text, dir: gitDir });
        else if (plain.includes('--') || names.length > 1) found.git.push({ sub: 'checkout_paths', args: plain.join(' '), text: part.text, dir: gitDir });
        else found.git.push({ sub: 'checkout', args: plain.join(' '), branch: names[0] || '', text: part.text, dir: gitDir });
      } else if (sub === 'branch') {
        if (flags.some((flag) => /^-[dD]$|^--delete$|^-q[dD]$|^-[dD]q$/.test(flag))) found.git.push({ sub: 'branch_delete', args: plain.join(' '), branch: names.join(' '), text: part.text, dir: gitDir });
        else if (flags.some((flag) => /^-[mMcC]$|^--move$|^--copy$/.test(flag))) found.git.push({ sub: 'branch_rename', args: plain.join(' '), branch: names.join(' '), text: part.text, dir: gitDir });
        else if (names.length > 0 && !flags.some((flag) => /^(?:-a|-r|-v|-vv|--list|-l|--show-current|--contains|--merged|--no-merged|--format.*|--points-at|--sort.*)$/.test(flag))) found.git.push({ sub: 'branch_create', args: plain.join(' '), branch: names[0], text: part.text, dir: gitDir });
      } else if (sub === 'worktree' && /^(?:add|remove|prune)$/.test(plain[0] || '')) {
        found.git.push({ sub: `worktree_${plain[0]}`, args: plain.slice(1).join(' '), text: part.text, dir: gitDir });
      }
    }
  }
  state.cwd = dir === CHECKOUT || dir.startsWith(`${CHECKOUT}/`) ? dir : CHECKOUT;
  return found;
}

/**
 * scanCommand, and then the same for each shell script the command runs whose text this session
 * wrote: the script's $1..$9 and "$@" are replaced by the arguments it was given. What is found
 * inside a script carries `via_script`.
 */
export function scanDeep(command, state) {
  const found = scanCommand(command, state);
  for (const script of [...found.scripts]) {
    if (!script.body || KIT_INVOKER.test(script.path)) continue;
    const given = words(script.args);
    // `shift` before the first "$@" drops that many arguments from it; $1..$9 are read as given.
    const upTo = script.body.search(/\$@|\$\*/);
    const shifted = upTo < 0 ? 0 : [...script.body.slice(0, upTo).matchAll(/(?:^|[;\n&|])\s*shift(?:\s+(\d+))?\s*(?=[;\n&|]|$)/g)].reduce((sum, match) => sum + Number(match[1] || 1), 0);
    const body = script.body.replace(/"\$@"|\$@|\$\*/g, given.slice(shifted).join(' ')).replace(/\$\{?([1-9])\}?/g, (all, digit) => given[Number(digit) - 1] ?? all);
    const inner = scanCommand(body, { cwd: state.cwd, files: state.files });
    for (const key of ['kit', 'writes', 'git', 'files', 'hidden']) for (const item of inner[key]) found[key].push({ ...item, via_script: script.name });
    script.does = [...new Set([...inner.kit.map((item) => `kit ${item.sub}`), ...inner.writes.map((item) => item.kind), ...inner.git.map((item) => `git ${item.sub}`)])].join('; ');
  }
  return found;
}

// ---------- what agent-kit prints ----------

// Lines `kit advance` and `kit next` print, by their leading word; then what `kit gate`,
// `check-pr`, `verify` and `close-issues` print. A line may start a line of output or,
// for the advance shapes that name an issue or a PR, follow other text on the same line.
const KIT_LINES = [
  ['merged', /(?:^|\s)merged: PR (?<pr>\d+) (?<rest>.*)$/],
  ['closed', /(?:^|\s)closed: #(?<issue>\d+) (?<rest>.*)$/],
  ['start', /(?:^|\s)start: #(?<issue>\d+) (?<rest>.*) \((?:(?<job>build|fix|review|research); )?(?<model>[\w-]+), (?<effort>[\w-]+)\)\s*$/],
  ['failed', /(?:^|\s)failed: PR #(?<pr>\d+) for #(?<issue>\d+) (?<rest>.*)$/],
  ['stuck', /(?:^|\s)stuck: PR #(?<pr>\d+) for #(?<issue>\d+) (?<rest>.*)$/],
  ['error', /(?:^|\s)error: PR #(?<pr>\d+) for #(?<issue>\d+) (?<rest>.*)$/],
  ['waiting', /(?:^|\s)waiting: PR #(?<pr>\d+) for #(?<issue>\d+) (?<rest>.*)$/],
  ['waiting', /(?:^|\s)waiting: #(?<issue>\d+) (?<rest>.*, for .*)$/],
  ['owner', /(?:^|\s)owner: #(?<issue>\d+) (?<rest>.*)$/],
  ['working', /(?:^|\s)working: #(?<issue>\d+) (?<rest>.*)$/],
  ['blocked', /(?:^|\s)blocked: #(?<issue>\d+) (?<rest>.*, by .*)$/],
  ['ready', /(?:^|\s)ready: #(?<issue>\d+) (?<rest>.*)$/],
  ['not in the flow', /(?:^|\s)not in the flow: #(?<issue>\d+) (?<rest>.*)$/],
  ['left alone', /(?:^|\s)left alone: PR #(?<pr>\d+) (?<rest>.*)$/],
  ['left for the owner', /^left for the owner: (?<rest>.*)$/],
  ['progress', /(?:^|\s)progress: (?<rest>(?:\d+ of \d+|all \d+) (?:done|closed))\s*$/],
  ['finished', /^finished: (?<rest>.*)$/],
  ['next', /^next: (?<rest>(?:#(?<issue>\d+) .*|none))$/],
  ['blocked by', /^blocked by: (?<rest>(?:#\d+(?:, #\d+)*|nothing))$/],
  ['open PR', /^open PR: (?<rest>(?:#\d+ into \S+(?:, #\d+ into \S+)*|none))$/],
  ['gate merged', /^(?<rest>PR (?<pr>\d+) passed the gate \(.*\) and merged into \S+ by \w+\. Closed: .*)$/],
  ['gate passes', /^(?<rest>PR (?<pr>\d+) passes the gate.*)$/],
  ['gate failing checks', /^(?<rest>PR (?<pr>\d+) has failing checks:.*)$/],
  ['gate waiting', /^(?<rest>PR (?<pr>\d+) is waiting for .*)$/],
  ['gate conflicts', /^(?<rest>PR (?<pr>\d+) conflicts with .*)$/],
  ['gate check failed', /^(?<rest>PR (?<pr>\d+): `.*` failed on the merged result.*)$/],
  ['gate pushed during', /^(?<rest>PR (?<pr>\d+) was pushed to during the gate.*)$/],
  ['gate already merged', /^(?<rest>PR (?<pr>\d+) has already merged\.)$/],
  ['gate closed', /^(?<rest>PR (?<pr>\d+) is closed\.)$/],
  ['gate draft', /^(?<rest>PR (?<pr>\d+) is a draft\.)$/],
  ['gate person merges', /^(?<rest>PR (?<pr>\d+) is an? .* PR into .*, which a person merges.*)$/],
  ['pr problems', /^(?<rest>PR (?<pr>\d+)(?: \([\w -]+\))?:)$/],
  ['check-pr ok', /^(?<rest>PR (?<pr>\d+) is an? [\w -]+ PR, and its title, description and paths are in order\.)$/],
  ['verify passed', /^(?<rest>Passed at \w+\. For the PR's Testing section:.*)$/],
  ['verify failed', /^(?<rest>`.*` failed \(.*\)\. The end of its output:.*)$/],
  ['verify none', /^(?<rest>Docs-only change: no checks to run\.)$/],
  ['closed issues', /^(?<rest>Closed #\d+(?:, #\d+)*\.)$/],
  ['none to close', /^(?<rest>No open issue to close\.)$/],
  ['usage', /^(?<rest>Usage: kit .*)$/],
  ['unknown command', /^(?<rest>Unknown command ".*)$/],
  ['kit error', /^(?<rest>(?:No GitHub repository found|The GitHub CLI \(gh\) is not installed|No checks are set|kit\.mjs not found|#\d+ has no sub-issues|#\d+ has no flow|No PR has merged into|No branch is named|More than one branch is named|PR \d+ hasn't merged|#\d+ links to files at|git .* failed:|The flow in .* (?:needs fixing|is not valid JSON)|\.agents\/kit\.json is not valid).*)$/],
];
/** Words that say a kit command did not do what it was run for. Used for command_failures.csv. */
export const KIT_FAILURE_WORDS = new Set(['failed', 'stuck', 'error', 'gate failing checks', 'gate waiting', 'gate conflicts', 'gate check failed', 'gate pushed during', 'gate closed', 'gate draft', 'gate person merges', 'pr problems', 'verify failed', 'usage', 'unknown command', 'kit error']);

/** The kit lines in a piece of output, in order. A `start`, `failed` or `stuck` line carries what was printed under it. */
export function kitLines(output) {
  const found = [];
  const lines = String(output ?? '').split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at].replace(/\s+$/, '');
    if (/^\s*\|/.test(line)) continue; // a quoted prompt or a gate's output under its line
    for (const [word, pattern] of KIT_LINES) {
      const match = pattern.exec(line);
      if (!match) continue;
      const row = { word, line: line.slice(match.index).trim(), issue: match.groups.issue || '', pr: match.groups.pr || '', rest: match.groups.rest || '', mid_line: match.index > 0 || /^\s/.test(match[0]) ? 'yes' : '' };
      if (word === 'start') Object.assign(row, { job: match.groups.job || '', model: match.groups.model, effort: match.groups.effort });
      if (word === 'start' || word === 'failed' || word === 'stuck') {
        const under = [];
        while (at + 1 < lines.length && /^\s*\| ?/.test(lines[at + 1])) under.push(lines[(at += 1)].replace(/^\s*\| ?/, ''));
        row.under = under.join('\n');
      }
      if (word === 'gate merged' || word === 'merged') row.closed = [...(/Closed: (.*)$/.exec(line)?.[1] || '').matchAll(/#(\d+)/g)].map((item) => item[1]).join(' ');
      if (word === 'closed issues') row.closed = [...line.matchAll(/#(\d+)/g)].map((item) => item[1]).join(' ');
      found.push(row);
      break;
    }
  }
  return found;
}

// ---------- comments ----------

// The type of an issue comment, by the first rule that matches its body.
export function commentType(body) {
  if (body === undefined || body === null || body === '') return '';
  const text = String(body);
  if (/<!-- kit gate \w+ -->/.test(text)) return 'gate_failure';
  if (/^Status: handed over\s*$/im.test(text)) return 'handover';
  if (/^Verdict: (?:fix|pass)\s*$/im.test(text)) return 'review_report';
  if (/^Status: answered\s*$/im.test(text)) return 'answer';
  const first = (text.split('\n').find((line) => line.trim()) || '').replace(/^[#*\s>]+/, '');
  if (/^(?:Merged into `|Mended in full by|Mended by|Built by|Closed by|Landed in|Done in|Fixed by|Closing:|Closed:)/i.test(first)) return 'closing_report';
  if (/\bhand(?:over|ed over|ing over)\b/i.test(first)) return 'handover_unmarked';
  return 'other';
}

// ---------- the GitHub collector's saved pages (optional) ----------

let github;
/** Issues, PRs and issue comments of the repo, from the GitHub collector's saved API pages; null when there are none. */
export function githubData() {
  if (github !== undefined) return github;
  const indexPath = join(GH, '_index.jsonl');
  if (!existsSync(indexPath)) return (github = null);
  const pages = readFileSync(indexPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((page) => page.status === 200 && page.file);
  const read = (pattern) =>
    pages
      .filter((page) => pattern.test(page.path))
      .flatMap((page) => {
        try {
          const data = JSON.parse(readFileSync(join(GH, page.file), 'utf8'));
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      });
  const core = `repos/${REPO}`;
  const issues = new Map();
  for (const item of read(new RegExp(`^${core}/issues\\?state=all`))) issues.set(item.number, { number: item.number, title: item.title, created_at: item.created_at, closed_at: item.closed_at, is_pr: Boolean(item.pull_request), state: item.state });
  const pulls = new Map();
  for (const item of read(new RegExp(`^${core}/pulls\\?state=all`))) pulls.set(item.number, { number: item.number, title: item.title, created_at: item.created_at, closed_at: item.closed_at, merged_at: item.merged_at, head: item.head?.ref, base: item.base?.ref, draft: item.draft });
  const comments = new Map();
  for (const item of read(new RegExp(`^${core}/issues/comments\\?`))) comments.set(item.id, { id: item.id, issue: Number(/\/issues\/(\d+)$/.exec(item.issue_url)?.[1]), created_at: item.created_at, updated_at: item.updated_at, body: item.body || '', url: item.html_url });
  if (issues.size === 0 && pulls.size === 0) return (github = null);
  return (github = { issues, pulls, comments });
}

/** What GitHub shows was created or closed between two times (a second of slack each side): how a write hidden in a script or a loop is found. */
export function githubBetween(from, to) {
  const data = githubData();
  if (!data || !from || !to) return null;
  const low = Date.parse(from) - 1500;
  const high = Date.parse(to) + 1500;
  const within = (time) => time && Date.parse(time) >= low && Date.parse(time) <= high;
  return {
    issues: [...data.issues.values()].filter((issue) => !issue.is_pr && within(issue.created_at)),
    pulls: [...data.pulls.values()].filter((pull) => within(pull.created_at)),
    comments: [...data.comments.values()].filter((comment) => within(comment.created_at)),
    closed: [...data.issues.values()].filter((issue) => !issue.is_pr && within(issue.closed_at)),
    merged: [...data.pulls.values()].filter((pull) => within(pull.merged_at)),
  };
}

// ---------- CSV ----------

const cell = (value) => {
  if (value === undefined || value === null) return '';
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function writeCsv(name, columns, rows, { dir = LEDGER } = {}) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, [columns.join(','), ...rows.map((row) => columns.map((column) => cell(row[column])).join(','))].join('\n') + '\n');
  console.log(`${name}: ${rows.length} rows`);
  return path;
}

export function readCsv(path) {
  if (!existsSync(path)) return null;
  const text = readFileSync(path, 'utf8');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') {
        field += '"';
        at += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((name, at) => [name, cells[at] ?? ''])));
}

export function count(rows, key) {
  const totals = {};
  for (const row of rows) {
    const value = typeof key === 'function' ? key(row) : row[key];
    totals[value] = (totals[value] || 0) + 1;
  }
  return totals;
}

export function saveText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
