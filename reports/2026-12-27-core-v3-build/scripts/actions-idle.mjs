#!/usr/bin/env node
// For each child session: when it last did anything, how its last turn ended, and how long
// until the orchestrator next did something that names it.
//
//   LEDGER_RAW=<raw> node actions-idle.mjs      (after the other actions-*.mjs scripts)
//
// Writes LEDGER/idle.csv. Reads orchestrator_actions.csv, worker_questions.csv and
// session_writes.csv from LEDGER. Numbers and rules only: README.actions.md states the rules.

import { join } from 'node:path';
import * as L from './actions-lib.mjs';

const index = L.readIndex();
const ORCHESTRATOR = index.orchestrator;
const need = (name) => {
  const rows = L.readCsv(join(L.LEDGER, name));
  if (!rows) throw new Error(`${name} is not in the ledger: run the other actions-*.mjs scripts first`);
  return rows;
};
const actions = need('orchestrator_actions.csv');
const questions = need('worker_questions.csv');
const writes = need('session_writes.csv');

const detail = (row) => {
  try {
    return JSON.parse(row.detail || '{}');
  } catch {
    return {};
  }
};
const created = actions.filter((row) => row.type === 'create_session');
const messages = actions.filter((row) => row.type === 'send_message');
const archives = actions.filter((row) => row.type === 'archive_session');
const advances = actions.filter((row) => row.type === 'kit' && row.subtype === 'advance').map((row) => ({ time: row.time, turn: row.turn, working: new Set(String(detail(row).working || '').split(/[\s,#]+/).filter(Boolean)), has_list: Boolean(detail(row).working) }));

// The orchestrator's looks at a session: get_session and list_events have no row of their own.
const looks = [];
for (const call of L.toolCalls(L.load(ORCHESTRATOR)).values()) {
  const name = L.toolName(call.name);
  if ((name === 'get_session' || name === 'list_events') && call.input.session_id) looks.push({ time: call.at, session: call.input.session_id, name });
}

const HANDOVER = /\bhand(?:ed|ing|s)? (?:it |this |the work )?over\b|\bhandover\b/i;
const rows = [];
for (const child of index.children) {
  const events = L.load(child.id);
  const turns = L.turnsOf(events);
  const made = created.find((row) => row.target_session === child.id);
  const issues = String(made?.target_issue || '').split(' ').filter(Boolean);
  const issue = issues[0] || '';
  const last = turns.at(-1);
  const lastEvent = events.at(-1)?.t || '';
  const idleFrom = last ? (last.unfinished ? lastEvent : last.end) : lastEvent;
  const record = L.sessionRecord(child.id) || {};
  const closing = last ? L.closing(last) : '';
  const asked = questions.find((row) => row.session_id === child.id && last && Number(row.turn) === last.index);
  const handovers = writes.filter((row) => row.session_id === child.id && (row.comment_type === 'handover' || row.comment_type === 'handover_unmarked') && row.exit !== 'denied');
  const handoverLast = handovers.filter((row) => last && Number(row.turn) === last.index).at(-1);
  const failing = [last?.result?.is_error ? 'last turn ended in an error' : '', last?.unfinished ? 'last turn has no end' : '', record.post_turn_summary?.status_category === 'failed' ? 'platform status failed' : '', !last ? 'no turn' : ''].filter(Boolean);
  const handing = [handoverLast ? 'handover comment in the last turn' : '', HANDOVER.test(closing) ? 'closing text says handover' : ''].filter(Boolean);
  const ended = failing.length ? 'failing' : handing.length ? 'handing over' : asked ? 'asking' : 'done';

  const after = (list, key = 'time') => list.find((row) => row[key] > idleFrom);
  const message = after(messages.filter((row) => row.target_session === child.id));
  const archive = after(archives.filter((row) => row.target_session === child.id));
  const archivedEarlier = archives.filter((row) => row.target_session === child.id && row.time <= idleFrom).at(-1);
  const listed = issue ? advances.filter((row) => row.working.has(issue)) : [];
  const listedLast = listed.at(-1);
  // dropped: the first advance after it went idle whose list leaves its issue out, when an earlier list had it
  const dropped = issue && listed.length ? advances.find((row) => row.time > idleFrom && row.time > listed[0].time && !row.working.has(issue)) : null;
  const again = issue ? created.find((row) => row.time > idleFrom && row.target_session !== child.id && String(row.target_issue).split(' ').includes(issue)) : null;
  const look = after(looks.filter((row) => row.session === child.id));
  const firsts = [
    ['message to it', message?.time],
    ['archive', archive?.time],
    ['working list drops its issue', dropped?.time],
    ['new session for the same issue', again?.time],
  ].filter(([, time]) => time).sort((a, b) => a[1].localeCompare(b[1]));

  rows.push({
    session_id: child.id,
    short: L.short(child.id),
    title: child.title || '',
    issue,
    created_at: made?.time || child.created_at || '',
    turns: turns.length,
    last_event: lastEvent,
    last_turn_end: last && !last.unfinished ? last.end : '',
    idle_from: idleFrom,
    ended,
    ended_signals: [...failing, ...handing, asked ? `asking: ${asked.signals}` : ''].filter(Boolean).join('; '),
    platform_status: record.post_turn_summary?.status_category || '',
    last_closing_excerpt: L.excerpt(closing, 200),
    first_action: firsts[0]?.[0] || '',
    first_action_at: firsts[0]?.[1] || '',
    first_action_delay_s: firsts[0] ? L.seconds(idleFrom, firsts[0][1]) : '',
    message_at: message?.time || '',
    message_delay_s: message ? L.seconds(idleFrom, message.time) : '',
    archive_at: archive?.time || '',
    archive_delay_s: archive ? L.seconds(idleFrom, archive.time) : '',
    archived_before_idle_at: archivedEarlier?.time || '',
    working_listed_times: listed.length,
    working_last_listed_at: listedLast?.time || '',
    working_dropped_at: dropped?.time || '',
    working_dropped_delay_s: dropped ? L.seconds(idleFrom, dropped.time) : '',
    next_session_at: again?.time || '',
    next_session_delay_s: again ? L.seconds(idleFrom, again.time) : '',
    next_session_id: again?.target_session || '',
    looked_at: look?.time || '',
    looked_delay_s: look ? L.seconds(idleFrom, look.time) : '',
    looks_after_idle: looks.filter((row) => row.session === child.id && row.time > idleFrom).length,
  });
}

L.writeCsv('idle.csv', ['session_id', 'short', 'title', 'issue', 'created_at', 'turns', 'last_event', 'last_turn_end', 'idle_from', 'ended', 'ended_signals', 'platform_status', 'last_closing_excerpt', 'first_action', 'first_action_at', 'first_action_delay_s', 'message_at', 'message_delay_s', 'archive_at', 'archive_delay_s', 'archived_before_idle_at', 'working_listed_times', 'working_last_listed_at', 'working_dropped_at', 'working_dropped_delay_s', 'next_session_at', 'next_session_delay_s', 'next_session_id', 'looked_at', 'looked_delay_s', 'looks_after_idle'], rows);
console.log('ended:', JSON.stringify(L.count(rows, 'ended')));
console.log('first action:', JSON.stringify(L.count(rows, (row) => row.first_action || 'none')));
