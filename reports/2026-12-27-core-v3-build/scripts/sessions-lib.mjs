// Shared by the sessions-*.mjs scripts: reads the saved events of one build session
// and returns what the session tables count. Nothing here judges; every field is
// either copied from an event or derived by a rule that ledger/README.sessions.md states.
//
// RAW is $LEDGER_RAW (the folder harvest.mjs fills). The events are read whole from
// RAW/events through flatten.mjs's eventsOf (the same events, in the same order, as the
// flat files), because the flat files drop fields these tables need: parent_tool_use_id,
// origin, tool_use_result, begun_message_ids, hook_feedback.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eventsOf } from './flatten.mjs';

export const RAW = process.env.LEDGER_RAW;
if (!RAW) {
  console.error('set LEDGER_RAW to the folder that holds the raw results');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
export const LEDGER = process.env.LEDGER_OUT || join(here, '..', 'ledger');
export const BIG = process.env.LEDGER_BIG || join(RAW, '..', 'big');
export const KIT = process.env.KIT_REPO || join(here, '..', '..', '..');

// ---------------------------------------------------------------- small helpers

export const short = (id) => (id || '').slice(-6);
export const excerpt = (text, max = 200) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
export const seconds = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 100) / 10 : '');
export const uniq = (list) => [...new Set(list)];
export const sum = (list, pick = (x) => x) => list.reduce((total, item) => total + (Number(pick(item)) || 0), 0);
export const tally = (list, pick = (x) => x) => {
  const counts = new Map();
  for (const item of list) counts.set(pick(item), (counts.get(pick(item)) || 0) + 1);
  return [...counts].map(([key, count]) => `${key}:${count}`).join(';');
};

function cell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

// Writes rows (objects) as CSV with a header row; the columns are those given, in order.
export function writeCsv(path, columns, rows) {
  mkdirSync(dirname(path), { recursive: true });
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map((column) => cell(row[column])).join(','));
  writeFileSync(path, lines.join('\n') + '\n');
  return rows.length;
}

export function readCsv(path) {
  const text = readFileSync(path, 'utf8');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((name, i) => [name, values[i] ?? ''])));
}

// ---------------------------------------------------------------- the build's sessions

export function buildIndex() {
  const index = JSON.parse(readFileSync(join(RAW, 'index.json'), 'utf8'));
  const sessions = index.sessions.filter((row) => row.in_build).sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { orchestrator: index.orchestrator, since: index.since, sessions };
}

export function getSession(id) {
  const path = join(RAW, 'get_session', `${id}.json`);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).ccr : null;
}

// Whether every page of a session's events has been saved: the same walk harvest.mjs makes
// (newest page first, each page naming the one before it), without saving anything.
export function pagesRead(id) {
  const dir = join(RAW, 'events', id);
  if (!existsSync(dir)) return { pages: 0, complete: false };
  const pages = readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const page = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      return { input: page.input, has_more: page.ccr.has_more, first_id: page.ccr.first_id };
    })
    .filter((page) => !page.input.kinds && !page.input.after_id);
  const heads = pages.filter((page) => !page.input.before_id);
  if (!heads.length) return { pages: 0, complete: false };
  let page = heads[heads.length - 1];
  let count = 1;
  while (page.has_more) {
    const before = pages.find((candidate) => candidate.input.before_id === page.first_id);
    if (!before) return { pages: count, complete: false };
    page = before;
    count += 1;
  }
  return { pages: count, complete: true };
}

// ---------------------------------------------------------------- one session's events

const kindOf = (event) => Object.keys(event).find((key) => key !== 'created_at');
export const textOf = (content) => (typeof content === 'string' ? content : (content || []).map((part) => part.text ?? '').join('\n'));
const contextOf = (usage) => (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);

// What a queued notification is, as a wake source.
const QUEUED = { mcp_send_message: 'session_message', github_webhook: 'github_event', trigger_fire: 'scheduled_checkin' };
const QUEUED_TYPES = new Set(Object.values(QUEUED));

function inputDetail(type, text) {
  if (type === 'session_message') return (/from-session="(session_\w+)"/.exec(text) || [])[1] || '';
  if (type === 'github_event') {
    const kind = (/<event source="github" kind="([^"]+)"/.exec(text) || [])[1] || '';
    const pr = (/(?:pull|pulls|issues)\/(\d+)/.exec(text) || [])[1];
    return pr ? `${kind} #${pr}` : kind;
  }
  if (type === 'task_notification') return excerpt((/<summary>([\s\S]*?)<\/summary>/.exec(text) || [])[1] || '', 120);
  if (type === 'subagent_report') return (/<agent-message from="(\w+)"/.exec(text) || [])[1] || '';
  return excerpt(text, 120);
}

// Reads one session. Returns plain arrays; callers build the tables.
export function parseSession(id) {
  const events = existsSync(join(RAW, 'events', id)) ? eventsOf(id) : [];
  const session = {
    id,
    events: events.length,
    first: events[0]?.created_at || '',
    last: events.at(-1)?.created_at || '',
    ...pagesRead(id),
    prompt: null,
    inits: [],
    autocompact: [],
    calls: [], // one per API call (message id), main thread and subagents
    toolUses: [], // main thread only
    texts: [], // main-thread assistant text blocks
    turns: [],
    inserts: [], // user text that is not a wake source: skills, hook feedback, compaction summaries
    rateLimits: [],
    permissionDenied: [],
    apiErrors: [],
    published: [],
    notifications: [],
    hookProgress: [],
    controls: [],
    envLog: [],
    subagents: new Map(),
    kindCounts: {},
    callsAfterLastResult: 0,
    taskDurations: new Map(),
  };
  const callById = new Map();
  const useById = new Map();
  let turn = newTurn();
  let lastMainContext = 0;
  let lastMainCall = null;

  function newTurn() {
    return { wake: [], mid: [], open: false, firstCall: '', calls: [], subCalls: [], toolUses: [], texts: [], lastReadNotifications: '', firstEvent: '' };
  }

  function addInput(type, time, text, extra = {}) {
    const input = { type, t: time, detail: inputDetail(type, text), ...extra };
    (turn.open ? turn.mid : turn.wake).push(input);
  }

  for (const event of events) {
    const kind = kindOf(event);
    const body = event[kind] || {};
    const inner = kind === 'internal_anthropic_catchall' ? body : body.internal_anthropic_catchall || body;
    const t = event.created_at;
    const label = kind === 'internal_anthropic_catchall' ? `other/${inner.type || ''}` : `${kind}/${inner.subtype || ''}`;
    session.kindCounts[label] = (session.kindCounts[label] || 0) + 1;
    if (!turn.firstEvent) turn.firstEvent = t;

    if (kind === 'assistant') {
      const message = inner.message || {};
      const agent = inner.parent_tool_use_id ? inner.agent_id || inner.parent_tool_use_id : '';
      if (message.model === '<synthetic>' || inner.is_api_error_message) {
        session.apiErrors.push({ t, error: inner.error || '', status: inner.api_error_status || '', type: inner.api_error_type || '', api_error: inner.api_error || '', text: excerpt(textOf(message.content)), agent, turn: session.turns.length });
        continue;
      }
      const usage = message.usage || {};
      let call = callById.get(message.id);
      if (!call) {
        call = {
          id: message.id,
          t,
          model: message.model,
          in: usage.input_tokens || 0,
          read: usage.cache_read_input_tokens || 0,
          write: usage.cache_creation_input_tokens || 0,
          write_1h: usage.cache_creation?.ephemeral_1h_input_tokens || 0,
          write_5m: usage.cache_creation?.ephemeral_5m_input_tokens || 0,
          out: usage.output_tokens || 0,
          context: contextOf(usage),
          agent,
          agent_type: inner.subagent_type || '',
          turn: session.turns.length,
          tools: [],
          resume_reason: inner.resume_reason || '',
        };
        callById.set(message.id, call);
        session.calls.push(call);
        if (agent) {
          turn.subCalls.push(call);
          const known = session.subagents.get(agent) || { type: inner.subagent_type || '', description: inner.task_description || '', calls: 0, first: t };
          known.calls += 1;
          session.subagents.set(agent, known);
        } else {
          turn.calls.push(call);
          if (!turn.open) {
            turn.open = true;
            turn.firstCall = t;
          }
          lastMainContext = call.context;
          lastMainCall = call;
        }
      } else {
        call.out = Math.max(call.out, usage.output_tokens || 0);
        if (inner.resume_reason) call.resume_reason = inner.resume_reason;
      }
      for (const block of message.content || []) {
        if (block.type === 'tool_use') {
          call.tools.push(block.name);
          if (agent) continue;
          const use = { t, id: block.id, name: block.name, input: block.input || {}, call, turn: session.turns.length };
          useById.set(block.id, use);
          session.toolUses.push(use);
          turn.toolUses.push(use);
          if (block.name === 'ReadNotifications') {
            turn.lastReadNotifications = t;
            if (call === turn.calls[0] && !turn.firstRead) turn.firstRead = use;
          }
        } else if (block.type === 'text' && !agent && block.text) {
          const said = { t, text: block.text, call, turn: session.turns.length };
          session.texts.push(said);
          turn.texts.push(said);
        }
      }
      continue;
    }

    if (kind === 'user') {
      const content = inner.message?.content;
      if (inner.parent_tool_use_id) continue; // a subagent's own inputs and tool results
      if (Array.isArray(content) && content.some((block) => block.type === 'tool_result')) {
        for (const block of content) {
          if (block.type !== 'tool_result') continue;
          const use = useById.get(block.tool_use_id);
          if (use) use.result = { t, is_error: Boolean(block.is_error), text: textOf(block.content), meta: inner.tool_use_result };
        }
        continue;
      }
      const text = textOf(content);
      const at = inner.timestamp || t;
      if (inner.inbound_origin === 'mcp_create_session' || (!session.prompt && inner.client_platform && !inner.origin)) {
        if (!session.prompt) session.prompt = { t, text, platform: inner.client_platform || '', inbound: inner.inbound_origin || '', typed: inner.text_not_typed === undefined ? '' : !inner.text_not_typed };
        addInput('create_prompt', at, text, { platform: inner.client_platform || '' });
      } else if (inner.inbound_origin === 'mcp_send_message') addInput('session_message', at, text);
      else if (inner.origin?.kind === 'task-notification') addInput('task_notification', at, text);
      else if (inner.origin?.kind === 'peer') addInput('subagent_report', at, text);
      else if (inner.origin?.kind) addInput(`origin:${inner.origin.kind}`, at, text);
      else if (inner.client_platform) addInput('typed_message', at, text, { platform: inner.client_platform, typed: inner.text_not_typed === undefined ? '' : !inner.text_not_typed, text });
      else {
        let type = 'other';
        if (text.startsWith('Base directory for this skill:')) type = 'skill';
        else if (inner.hook_feedback || text.startsWith('Stop hook feedback:')) type = 'hook_feedback';
        else if (text.startsWith('This session is being continued from a previous conversation')) type = 'compaction_summary';
        else if (text.startsWith('[Request interrupted')) type = 'interrupt';
        else if (text.startsWith('Your response above was cut off')) type = 'cut_off_resume';
        else if (text.startsWith('<task-notification>')) type = 'task_notification_text';
        else if (text.includes('<cross-session-message') || text.includes('<agent-message')) type = 'message_text';
        session.inserts.push({ t, type, text, synthetic: Boolean(inner.isSynthetic), hook_event: inner.hook_feedback?.event || '', context_before: lastMainContext, turn: session.turns.length });
        // A task notification or message that arrives as bare text (no origin field) still wakes a turn.
        if (type === 'task_notification_text') addInput('task_notification', at, text);
        if (type === 'message_text') addInput(text.includes('<agent-message') ? 'subagent_report' : 'session_message', at, text);
      }
      continue;
    }

    if (kind === 'result') {
      const iteration = (inner.usage?.iterations || []).at(-1) || {};
      session.turns.push({
        index: session.turns.length,
        t,
        subtype: inner.subtype || '',
        result_index: inner.result_index,
        is_error: Boolean(inner.is_error),
        stop_reason: inner.stop_reason ?? '',
        terminal_reason: inner.terminal_reason ?? '',
        api_error_status: inner.api_error_status ?? '',
        origin: inner.origin?.kind || (inner.origin?.body ? 'peer' : ''),
        num_turns: inner.num_turns,
        begunIds: inner.begun_message_ids || [],
        duration_ms: inner.duration_ms || 0,
        duration_api_ms: inner.duration_api_ms || 0,
        context_end: contextOf(iteration),
        usage_turn: inner.model_usage_since_last_result || {},
        usage_total: inner.modelUsage || {},
        cost_total: inner.total_cost_usd,
        permission_denials: (inner.permission_denials || []).length,
        subagents_spawned: inner.subagent_stats?.spawned || 0,
        next_turn_queued: inner.next_turn_queued === true,
        text: inner.result || '',
        wake: turn.wake,
        mid: turn.mid,
        calls: turn.calls,
        subCalls: turn.subCalls,
        toolUses: turn.toolUses,
        texts: turn.texts,
        firstCall: turn.firstCall,
        firstEvent: turn.firstEvent,
        firstRead: turn.firstRead || null,
      });
      // What was queued during this turn and not read in it starts the next one.
      const next = newTurn();
      if (inner.next_turn_queued === true) {
        const queued = turn.mid.filter((input) => QUEUED_TYPES.has(input.type));
        const unread = queued.filter((input) => input.t > turn.lastReadNotifications);
        const carried = unread.length ? unread : queued.slice(-1);
        next.wake.push(...carried.map((input) => ({ ...input, carried: unread.length ? 'unread' : 'last_queued' })));
      }
      turn = next;
      continue;
    }

    if (kind === 'internal_anthropic_catchall') {
      if (inner.type === 'queued_notification') {
        const note = inner.notification || {};
        addInput(QUEUED[note.origin] || `queued:${note.origin}`, t, note.content || '', { priority: note.priority || '', fire_reason: note.fire_reason || '', id: note.notification_id || '' });
      } else if (inner.type === 'autocompact_state') {
        session.autocompact.push({ t, ...(inner.value || {}) });
      }
      continue;
    }

    if (kind === 'system') {
      const sub = inner.subtype;
      if (sub === 'init') {
        const timing = inner.startup_timing || {};
        session.inits.push({ t, version: inner.claude_code_version || '', model: inner.model || '', hooks_source: timing.hooks_init_source || '', hooks_origin_ms: timing.hooks_init_origin_ms || null });
      } else if (sub === 'task_notification') {
        if (inner.tool_use_id && inner.duration_ms !== undefined && !inner.owned_by_subagent && !session.taskDurations.has(inner.tool_use_id)) session.taskDurations.set(inner.tool_use_id, inner.duration_ms);
        // Between turns, this is a background task ending: it starts the next turn.
        if (!turn.open && !inner.owned_by_subagent) addInput('task_notification', t, `<summary>${inner.summary || inner.status || ''}</summary>`, { via: 'system_event' });
      } else if (sub === 'permission_denied') session.permissionDenied.push({ t, reason: inner.decision_reason_type || '', message: excerpt(inner.message) });
      else if (sub === 'code_change_published') session.published.push({ t, action: inner.action || '', identifier: inner.identifier || '', url: inner.url || '' });
      else if (sub === 'notification') session.notifications.push({ t, key: inner.key || '', text: inner.text || '' });
      else if (sub === 'hook_progress') session.hookProgress.push({ t, hook_event: inner.hook_event || '', hook_name: inner.hook_name || '', output: inner.output || inner.stdout || '' });
      continue;
    }

    if (kind === 'rate_limit_event') {
      const info = inner.rate_limit_info || {};
      session.rateLimits.push({ t, status: info.status || '', type: info.rateLimitType || '', five_hour: info.unifiedWindows?.five_hour?.utilization ?? info.utilization ?? '', seven_day: info.unifiedWindows?.seven_day?.utilization ?? '' });
      continue;
    }
    if (kind === 'control_request') {
      session.controls.push({ t, subtype: inner.request?.subtype || '', reason: inner.request?.reason || '' });
      continue;
    }
    if (kind === 'env_manager_log') session.envLog.push({ t, text: inner.data?.content || '' });
  }

  // Whatever followed the last result: a turn that never reported.
  session.tail = turn;
  session.callsAfterLastResult = turn.calls.length + turn.subCalls.length;
  session.lastMainCall = lastMainCall;
  return session;
}

// ---------------------------------------------------------------- derived classifications

// What woke a turn. In order: the create prompt (first turn); a person's message that was
// waiting; the earliest input that arrived between the result before and the turn's first
// API call; else the oldest notification the turn's first call read from the queue; else
// one queued during the turn before and not read in it.
export function wakeOf(turn, isFirst) {
  const waiting = turn.wake.filter((input) => !input.carried).sort((a, b) => a.t.localeCompare(b.t));
  const all = tally(waiting, (input) => input.type);
  const first = (isFirst && waiting.find((input) => input.type === 'create_prompt')) || waiting.find((input) => input.type === 'typed_message') || waiting[0];
  if (first) return { wake: first.type, evidence: first.via === 'system_event' ? 'background task ended before the first call' : 'input before the first call', detail: first.detail, all, platform: first.platform || '' };
  const read = turn.firstRead?.result?.meta?.notifications || [];
  if (read.length) {
    const oldest = [...read].sort((a, b) => String(a.arrived_at).localeCompare(String(b.arrived_at)))[0];
    const type = QUEUED[oldest.origin] || `queued:${oldest.origin}`;
    return { wake: type, evidence: 'read by the first call', detail: inputDetail(type, oldest.content || ''), all: tally(read, (note) => QUEUED[note.origin] || `queued:${note.origin}`), platform: '' };
  }
  const carried = turn.wake.filter((input) => input.carried);
  if (carried.length) return { wake: carried[0].type, evidence: `queued in the turn before (${carried[0].carried})`, detail: carried[0].detail, all: tally(carried, (input) => input.type), platform: '' };
  return { wake: turn.num_turns === 0 ? 'none_empty_turn' : 'unknown', evidence: 'no input found', detail: '', all: '', platform: '' };
}

// The shell part of a Bash command: heredoc bodies, quoted strings and comments removed, so
// that a word such as "while" in a commit message or a Python script does not count.
// (A command substitution inside double quotes goes with them.)
export function shellOnly(command) {
  const kept = [];
  let until = null;
  for (const line of String(command || '').split('\n')) {
    if (until !== null) {
      if (line.trim() === until) until = null;
      continue;
    }
    kept.push(line);
    const heredoc = /<<-?\s*(['"]?)([A-Za-z_][\w-]*)\1/.exec(line);
    if (heredoc) until = heredoc[2];
  }
  const text = kept.join('\n');
  let out = '';
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote === "'") {
      if (ch === "'") { quote = ''; out += ch; }
    } else if (quote === '"') {
      if (ch === '\\') i += 1;
      else if (ch === '"') { quote = ''; out += ch; }
    } else if (ch === '\\') {
      out += ch + (text[i + 1] ?? '');
      i += 1;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === '#' && (i === 0 || /[\s;&|(]/.test(text[i - 1]))) {
      while (i < text.length && text[i] !== '\n') i += 1;
      out += '\n';
    } else out += ch;
  }
  return out;
}

// What counts as waiting, tested on shellOnly(command). One command can match several.
export const WAIT_PATTERNS = {
  // a sleep command
  sleep: /(^|[\s;&|(])sleep\s+[\d.$]/,
  // a loop that sleeps between tries: polling for something to change
  poll_loop: /\b(for|while|until)\b[\s\S]*?\bdo\b[\s\S]*?(^|[\s;&|(])sleep\s+[\d.$][\s\S]*?\bdone\b/,
  // a read of CI state: checks, check runs, workflow runs, commit status, the kit's own gate
  ci_read: /\bgh\s+pr\s+checks\b|\bgh\s+run\s+(watch|view|list)\b|check-runs|check-suites|actions\/(runs|jobs)|commits\/[^\s/]+\/status|\bkit(\.mjs)?\s+(check-pr|gate)\b|\$K(IT)?\s+(check-pr|gate)\b/,
  // a read of a pull request's state
  pr_read: /\bgh\s+pr\s+(view|status|list)\b|\bgh\s+api\s+(?![^\n|;&]*(-X|--method|\s-[fF]\s|--field|--raw-field|--input))[^\n|;&]*\/pulls(\/\d+)?(\?[^\s]*)?(\s|$)/,
  // a read of a background task's output file
  task_output_read: /\/tasks\/\w+\.output/,
  // the shell's wait for jobs it started itself (work running side by side, not idling)
  job_wait: /(^|[\s;&|(])wait(\s+[%\d$]|\s*($|[;&|)\n]))/,
};
export const WAIT_TOOLS = new Set(['Monitor', 'TaskOutput', 'BashOutput']);

// The literal seconds a command asks to sleep, each `sleep N` counted once (a loop's repeats are not known).
export function sleepLiteral(shell) {
  let total = 0;
  for (const match of shell.matchAll(/(?:^|[\s;&|(])sleep\s+(\d+(?:\.\d+)?)([smh]?)/g)) total += Number(match[1]) * ({ m: 60, h: 3600 }[match[2]] || 1);
  return total;
}

// How long a tool call took: the platform's own figure for a Bash task when it gave one,
// else the time between the call's event and its result's.
export function toolSeconds(session, use) {
  const measured = session.taskDurations.get(use.id);
  if (measured !== undefined) return { seconds: measured / 1000, source: 'task_notification' };
  if (use.result) return { seconds: Math.max(0, (Date.parse(use.result.t) - Date.parse(use.t)) / 1000), source: 'event_times' };
  return { seconds: 0, source: 'none' };
}

const WRITE_COMMAND = /\bgit\s+(commit|push|merge|rebase|cherry-pick|revert)\b|\bgh\s+(pr|issue)\s+(create|comment|edit|close|merge|ready|reopen|review)\b|\bgh\s+api\b[^\n]*(-X\s*(POST|PATCH|PUT|DELETE)|--method[\s=]+(POST|PATCH|PUT|DELETE)|\s-[fF]\s|\s--(raw-)?field\s|\s--input\s)|\bgh\s+workflow\s+run\b|\bgh\s+run\s+rerun\b/;
const SPAWN_TOOLS = new Set(['Agent', 'Task', 'mcp__claude-code-remote__create_session']);

// Whether a main-thread tool call changed something: a file, git, GitHub, or started other work.
export function isSubstantive(use) {
  if (use.name === 'Edit' || use.name === 'Write' || use.name === 'NotebookEdit') return 'file_tool';
  if (SPAWN_TOOLS.has(use.name)) return 'spawn';
  if (use.name !== 'Bash') return '';
  const meta = use.result?.meta;
  if (meta && typeof meta === 'object') {
    if (meta.gitOperation) return 'git_operation';
    if (meta.bashEditDiff?.changedFiles?.length) return 'bash_edit';
  }
  if (WRITE_COMMAND.test(shellOnly(use.input.command))) return 'write_command';
  return '';
}

export function modelTotals(usage) {
  const total = { input: 0, cache_read: 0, cache_write: 0, output: 0, thinking: 0, cost: 0 };
  for (const model of Object.values(usage || {})) {
    total.input += model.inputTokens || 0;
    total.cache_read += model.cacheReadInputTokens || 0;
    total.cache_write += model.cacheCreationInputTokens || 0;
    total.output += model.outputTokens || 0;
    total.thinking += model.thinkingTokens || 0;
    total.cost += model.costUSD || 0;
  }
  return total;
}
