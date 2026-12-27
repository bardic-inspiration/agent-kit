#!/usr/bin/env node
// Turns the saved pages of each session's events into one file per session:
// FLAT/<session id>.jsonl, a line per event, oldest first, each event once.
//
//   node flatten.mjs [<session id> ...]      every session with saved pages by default
//
// A line holds: t (time), kind, sub (subtype), uuid, and the event's own fields.
// Tool results longer than CUT characters are cut to their start and end, with
// `full_length` beside them; show.mjs --full reads one whole from the saved pages.
//
// RAW is $LEDGER_RAW, FLAT is $LEDGER_FLAT (default: RAW/../flat).

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RAW = process.env.LEDGER_RAW;
if (!RAW) {
  console.error('set LEDGER_RAW to the folder that holds the raw results');
  process.exit(2);
}
const FLAT = process.env.LEDGER_FLAT || join(RAW, '..', 'flat');
const CUT = 4000;

function cut(text) {
  if (typeof text !== 'string' || text.length <= CUT) return { text };
  return { text: `${text.slice(0, CUT * 0.75)}\n[... cut ...]\n${text.slice(-CUT * 0.25)}`, full_length: text.length };
}

function blockText(content) {
  if (typeof content === 'string') return content;
  return (content || []).map((part) => part.text ?? `[${part.type}]`).join('\n');
}

// One event as the session tools return it, made flat. Exported for show.mjs.
export function flatten(event, { whole = false } = {}) {
  const kind = Object.keys(event).find((key) => key !== 'created_at');
  const body = event[kind] || {};
  const inner = kind === 'internal_anthropic_catchall' ? body : body.internal_anthropic_catchall || body;
  const line = { t: event.created_at, kind: kind === 'internal_anthropic_catchall' ? 'other' : kind, sub: inner.subtype || inner.type || '', uuid: body.uuid || inner.uuid || '' };

  if (kind === 'assistant') {
    const message = inner.message || {};
    const usage = message.usage || {};
    line.msg_id = message.id;
    line.model = message.model;
    line.usage = { in: usage.input_tokens || 0, read: usage.cache_read_input_tokens || 0, write: usage.cache_creation_input_tokens || 0, out: usage.output_tokens || 0 };
    line.context = line.usage.in + line.usage.read + line.usage.write;
    line.blocks = (message.content || []).map((block) => {
      if (block.type === 'tool_use') return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
      if (block.type === 'thinking') return { type: 'thinking', length: (block.thinking || '').length };
      return { type: block.type, text: block.text };
    });
    return line;
  }

  if (kind === 'user') {
    const content = inner.message?.content;
    line.origin = inner.inbound_origin || '';
    line.platform = inner.client_platform || '';
    line.typed = inner.text_not_typed === undefined ? null : !inner.text_not_typed;
    line.synthetic = Boolean(inner.isSynthetic);
    if (typeof content === 'string') {
      line.text = content;
      return line;
    }
    line.blocks = (content || []).map((block) => {
      if (block.type !== 'tool_result') return { type: block.type, text: block.text };
      const text = blockText(block.content);
      return { type: 'tool_result', tool_use_id: block.tool_use_id, is_error: Boolean(block.is_error), ...(whole ? { text } : cut(text)) };
    });
    return line;
  }

  if (kind === 'result') {
    const last = (inner.usage?.iterations || []).at(-1) || {};
    Object.assign(line, {
      is_error: Boolean(inner.is_error),
      stop_reason: inner.stop_reason,
      terminal_reason: inner.terminal_reason,
      api_error_status: inner.api_error_status,
      origin: inner.origin?.kind || '',
      api_calls: inner.num_turns,
      duration_ms: inner.duration_ms,
      duration_api_ms: inner.duration_api_ms,
      context_end: (last.input_tokens || 0) + (last.cache_read_input_tokens || 0) + (last.cache_creation_input_tokens || 0),
      usage_turn: inner.model_usage_since_last_result,
      usage_total: inner.modelUsage,
      cost_total: inner.total_cost_usd,
      permission_denials: (inner.permission_denials || []).length,
      subagents_spawned: inner.subagent_stats?.spawned || 0,
      text: inner.result,
    });
    return line;
  }

  const { uuid, subtype, type, session_id, ...rest } = inner;
  return Object.assign(line, rest);
}

function pagesOf(sessionId) {
  const dir = join(RAW, 'events', sessionId);
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')));
}

// Every event of a session, oldest first, each once. Exported for show.mjs.
export function eventsOf(sessionId) {
  const seen = new Map();
  let position = 0;
  for (const page of pagesOf(sessionId)) {
    for (const event of page.ccr.data || []) {
      const kind = Object.keys(event).find((key) => key !== 'created_at');
      const body = event[kind] || {};
      const key = `${kind}:${body.uuid || body.internal_anthropic_catchall?.uuid || JSON.stringify(event).length}:${event.created_at}`;
      if (!seen.has(key)) seen.set(key, { event, position: (position += 1) });
    }
  }
  return [...seen.values()]
    .sort((a, b) => a.event.created_at.localeCompare(b.event.created_at) || a.position - b.position)
    .map((entry) => entry.event);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(FLAT, { recursive: true });
  const asked = process.argv.slice(2);
  const ids = asked.length ? asked : existsSync(join(RAW, 'events')) ? readdirSync(join(RAW, 'events')) : [];
  let total = 0;
  for (const id of ids) {
    const events = eventsOf(id);
    writeFileSync(join(FLAT, `${id}.jsonl`), events.map((event) => JSON.stringify(flatten(event))).join('\n') + '\n');
    total += events.length;
  }
  console.log(`${ids.length} sessions, ${total} events, in ${FLAT}`);
}
