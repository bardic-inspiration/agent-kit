#!/usr/bin/env node
// Prints part of one session's transcript, so a reader opens only what a question needs.
//
//   node show.mjs <session id> [--from <ISO time>] [--to <ISO time>] [--grep <regex>]
//                 [--kinds user,assistant,result,system,other] [--width <chars>] [--limit <events>]
//   node show.mjs <session id> --full <tool_use id>     one tool call and its whole result
//   node show.mjs <session id> --outline                each turn: when, what woke it, what it ended on
//
// A session id may be given by its last six characters. Times are UTC.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { eventsOf, flatten } from './flatten.mjs';

const RAW = process.env.LEDGER_RAW;
if (!RAW) {
  console.error('set LEDGER_RAW to the folder that holds the raw results');
  process.exit(2);
}

const [given, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : fallback);
const has = (name) => rest.includes(name);

const all = existsSync(join(RAW, 'events')) ? readdirSync(join(RAW, 'events')) : [];
const matches = all.filter((id) => id === given || id.endsWith(given || '\0'));
if (matches.length !== 1) {
  console.error(matches.length ? `"${given}" names ${matches.length} sessions` : `no saved session ends in "${given}"`);
  process.exit(2);
}

const width = Number(flag('--width', 600));
const clip = (text) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > width ? `${flat.slice(0, width)} [+${flat.length - width}]` : flat;
};
const clock = (time) => time.slice(5, 19).replace('T', ' ');

function lines(event) {
  const at = clock(event.t);
  if (event.kind === 'assistant') {
    return event.blocks
      .filter((block) => block.type !== 'thinking')
      .map((block) =>
        block.type === 'tool_use'
          ? `${at} CALL ${block.name} ${block.id} [context ${event.context}] ${clip(JSON.stringify(block.input))}`
          : `${at} SAYS ${clip(block.text)}`,
      );
  }
  if (event.kind === 'user') {
    if (event.text !== undefined) return [`${at} MESSAGE (${event.origin || 'unmarked'}${event.typed ? ', typed' : ''}) ${clip(event.text)}`];
    return event.blocks.map((block) =>
      block.type === 'tool_result'
        ? `${at} RESULT ${block.tool_use_id}${block.is_error ? ' ERROR' : ''} ${clip(block.text)}`
        : `${at} INSERTED ${clip(block.text)}`,
    );
  }
  if (event.kind === 'result') return [`${at} TURN ENDS (${event.origin}, ${event.api_calls} calls, context ${event.context_end}${event.is_error ? ', ERROR' : ''}) ${clip(event.text)}`];
  const { t, kind, sub, uuid, ...fields } = event;
  return [`${at} ${kind}/${sub} ${clip(JSON.stringify(fields))}`];
}

const events = eventsOf(matches[0]);

if (has('--full')) {
  const id = flag('--full');
  for (const event of events) {
    const flat = flatten(event, { whole: true });
    for (const block of flat.blocks || []) {
      if (block.type === 'tool_use' && block.id === id) console.log(`${flat.t} CALL ${block.name}\n${JSON.stringify(block.input, null, 1)}`);
      if (block.type === 'tool_result' && block.tool_use_id === id) console.log(`${flat.t} RESULT${block.is_error ? ' ERROR' : ''}\n${block.text}`);
    }
  }
} else if (has('--outline')) {
  let woke = '';
  for (const event of events.map((raw) => flatten(raw))) {
    if (event.kind === 'user' && event.text !== undefined) woke = `${event.origin || 'unmarked'}: ${clip(event.text).slice(0, 160)}`;
    if (event.kind === 'other' && event.sub === 'queued_notification') woke = `${event.notification?.origin}: ${clip(event.notification?.content).slice(0, 160)}`;
    if (event.kind === 'result') {
      console.log(`${clock(event.t)} turn (${event.origin}, ${event.api_calls} calls, context ${event.context_end})\n    woke: ${woke}\n    ended: ${clip(event.text).slice(0, 300)}`);
      woke = '';
    }
  }
} else {
  const kinds = flag('--kinds', 'user,assistant,result').split(',');
  const from = flag('--from', '');
  const to = flag('--to', '9');
  const grep = has('--grep') ? new RegExp(flag('--grep'), 'i') : null;
  const limit = Number(flag('--limit', 400));
  let shown = 0;
  for (const event of events.map((raw) => flatten(raw))) {
    if (event.t < from || event.t > to || !kinds.includes(event.kind)) continue;
    if (grep && !grep.test(JSON.stringify(event))) continue;
    for (const line of lines(event)) console.log(line);
    shown += 1;
    if (shown >= limit) {
      console.log(`[stopped at ${limit} events; narrow the range or raise --limit]`);
      break;
    }
  }
}
