#!/usr/bin/env node
// Who said what to whom, over every session of the build.
//
//   LEDGER_RAW=<raw> node actions-messages.mjs
//
// Writes, in LEDGER:
//   messages.csv          one row per message into a session that is not a tool result
//   owner_messages.csv    the ones the owner typed, with what the session had last said
//   worker_questions.csv  each turn of a child session that ended asking or waiting
//   sent_messages.csv     one row per send_message call by any session, with where it arrived
//
// It judges nothing: `class` is left empty for the readers. README.actions.md states
// every rule used here.

import * as L from './actions-lib.mjs';

const index = L.readIndex();
const ORCHESTRATOR = index.orchestrator;
const titles = new Map(index.sessions.map((row) => [row.id, row.title || '']));
const roleOf = (id) => (id === ORCHESTRATOR ? 'orchestrator' : 'child');

// The eight origins the review asked for, from the finer class the library gives.
const ORIGIN = {
  starting_prompt: 'starting prompt',
  owner: 'typed by the owner',
  orchestrator: 'sent by the orchestrator',
  other_session: 'sent by another session',
  scheduled: 'scheduled check-in',
  github: 'GitHub event',
  task_notification: 'task notification',
};

// ---------- every session: its inbound events, its turns, what it sent ----------

const sessions = new Map();
const sent = []; // every send_message call
for (const row of index.sessions) {
  const events = L.load(row.id);
  const turns = L.turnsOf(events);
  const calls = L.toolCalls(events);
  const where = new Map(); // inbound event -> [turn, how it arrived]
  for (const turn of turns) {
    for (const [at, event] of turn.wakes.entries()) where.set(event, [turn, at === 0 ? 'woke' : 'before_first_call']);
    for (const event of turn.during) where.set(event, [turn, 'during']);
  }
  for (const turn of turns) for (const event of turn.carried || []) where.set(event, [where.get(event)[0], 'during_woke_next']);
  sessions.set(row.id, { events, turns, calls, where });
  for (const call of calls.values()) {
    if (L.toolName(call.name) !== 'send_message') continue;
    const named = call.input.session_id || call.input.session_name || call.input.to || '';
    const target = named === '@parent' || named === 'parent' ? row.parent_session_id || ORCHESTRATOR : named;
    sent.push({ from: row.id, to: target, to_as_written: named, at: call.at, text: call.input.message || '', priority: call.input.priority || '', result: String(call.result ?? ''), is_error: call.is_error, id: call.id, by_subagent: call.parent ? 'yes' : '', turn: turns.find((turn) => call.at >= turn.start && call.at <= turn.end)?.index ?? '' });
  }
}

// ---------- messages.csv ----------

// A received cross-session message is joined to the send_message call it came from: same
// sender, same receiver, same words (whitespace and case aside), the call made at most an
// hour before the message arrived and not yet joined to an earlier arrival; the nearest wins.
const unmatched = new Map(); // "from>to" -> calls not yet joined
for (const call of sent) {
  const key = `${call.from}>${call.to}`;
  if (!unmatched.has(key)) unmatched.set(key, []);
  unmatched.get(key).push(call);
}
function joinSent(receiver, event) {
  const pool = unmatched.get(`${event.inb.sender}>${receiver}`) || [];
  const body = L.norm(event.inb.body);
  const arrived = Date.parse(event.t);
  let best = null;
  for (const call of pool) {
    if (call.arrived) continue;
    const gap = arrived - Date.parse(call.at);
    if (gap < -2000 || gap > 3600000) continue;
    const words = L.norm(call.text);
    const same = words === body ? 'same text' : words.slice(0, 300) === body.slice(0, 300) ? 'same first 300 characters' : '';
    if (!same) continue;
    if (!best || gap < best.gap) best = { call, gap, same };
  }
  if (!best) return null;
  Object.assign(best.call, { arrived: event.t, arrived_how: best.same, arrived_turn: '' });
  return best;
}

const messages = [];
for (const row of index.sessions) {
  const { events, where } = sessions.get(row.id);
  for (const event of events) {
    if (!event.inb) continue;
    const inb = event.inb;
    const [turn, arrived] = where.get(event) || [null, ''];
    const cross = inb.class === 'orchestrator' || inb.class === 'other_session';
    const joined = cross ? joinSent(row.id, event) : null;
    if (joined) joined.call.arrived_turn = turn?.index ?? '';
    const text = cross ? inb.body : inb.text;
    messages.push({
      session_id: row.id,
      short: L.short(row.id),
      role: roleOf(row.id),
      time: event.t,
      turn: turn?.index ?? '',
      arrived,
      origin: ORIGIN[inb.class] || 'other',
      origin_detail: inb.class,
      channel: inb.channel,
      sender_session: inb.class === 'starting_prompt' ? row.parent_session_id || '' : inb.sender,
      sender_how: inb.class === 'starting_prompt' ? 'parent_session_id of the session' : inb.sender ? 'from-session in the message frame' : '',
      sender_role: inb.sender ? roleOf(inb.sender) : inb.class === 'starting_prompt' ? 'orchestrator' : '',
      sent_tool_use_id: joined?.call.id || '',
      sent_at: joined?.call.at || '',
      delivery_s: joined ? Math.round(joined.gap / 100) / 10 : '',
      queued_at: inb.queued_at,
      platform: event.platform || '',
      text_not_typed: event.typed === false ? 'yes' : '',
      length: text.length,
      excerpt: L.excerpt(text, 200),
      _event: event,
      _turn: turn,
    });
  }
}

L.writeCsv('messages.csv', ['session_id', 'short', 'role', 'time', 'turn', 'arrived', 'origin', 'origin_detail', 'channel', 'sender_session', 'sender_role', 'sender_how', 'sent_tool_use_id', 'sent_at', 'delivery_s', 'queued_at', 'platform', 'text_not_typed', 'length', 'excerpt'], messages);

L.writeCsv(
  'sent_messages.csv',
  ['from_session', 'from_short', 'from_role', 'time', 'turn', 'by_subagent', 'to_session', 'to_short', 'to_role', 'to_as_written', 'priority', 'length', 'excerpt', 'result', 'arrived_at', 'arrived_turn', 'arrived_how', 'tool_use_id'],
  sent.map((call) => ({
    from_session: call.from,
    from_short: L.short(call.from),
    from_role: roleOf(call.from),
    time: call.at,
    turn: call.turn,
    by_subagent: call.by_subagent,
    to_session: call.to,
    to_short: /^session_/.test(call.to) ? L.short(call.to) : '',
    to_role: /^session_/.test(call.to) ? roleOf(call.to) : '',
    to_as_written: call.to_as_written === call.to ? 'id' : call.to_as_written,
    priority: call.priority,
    length: call.text.length,
    excerpt: L.excerpt(call.text, 200),
    result: L.excerpt(call.result.replace(/<\/?[\w-]+[^>]*>/g, ' '), 120),
    arrived_at: call.arrived || '',
    arrived_turn: call.arrived_turn ?? '',
    arrived_how: call.arrived ? call.arrived_how : sessions.has(call.to) ? 'no matching message in the receiver' : 'receiver is not a session of the build',
    tool_use_id: call.id,
  })),
);

// ---------- owner_messages.csv ----------

const ownerRows = [];
for (const message of messages) {
  if (message.origin_detail !== 'owner' && message.origin_detail !== 'owner_interrupt') continue;
  const { turns } = sessions.get(message.session_id);
  const previous = turns.filter((turn) => !turn.unfinished && turn.end < message.time).at(-1);
  const running = turns.find((turn) => turn.start < message.time && turn.end > message.time && turn !== message._turn);
  ownerRows.push({
    session_id: message.session_id,
    short: message.short,
    role: message.role,
    title: titles.get(message.session_id) || '',
    time: message.time,
    kind: message.origin_detail === 'owner' ? 'message' : 'interrupt',
    platform: message.platform,
    text_not_typed: message.text_not_typed,
    turn: message.turn,
    arrived: running || message.arrived === 'during' ? 'during a turn' : 'between turns',
    length: message.length,
    excerpt: message.excerpt,
    previous_turn: previous?.index ?? '',
    previous_turn_end: previous?.end || '',
    since_previous_turn_s: previous ? L.seconds(previous.end, message.time) : '',
    previous_closing_excerpt: previous ? L.excerpt(L.closing(previous), 200) : '',
    previous_asked: previous ? (L.wrapUp(previous)?.ask ? 'yes' : '') : '',
    class: '',
  });
}
L.writeCsv('owner_messages.csv', ['session_id', 'short', 'role', 'title', 'time', 'kind', 'platform', 'text_not_typed', 'turn', 'arrived', 'length', 'excerpt', 'previous_turn', 'previous_turn_end', 'since_previous_turn_s', 'previous_closing_excerpt', 'previous_asked', 'class'], ownerRows);

// ---------- worker_questions.csv ----------

// Q1: the closing text, or one of its last three lines, ends with a question mark.
const lastLines = (text) => text.split('\n').map((line) => line.replace(/[*_`"'”’)\]\s]+$/, '')).filter((line) => line.trim()).slice(-3);
const Q1 = (text) => lastLines(text).some((line) => /\?$/.test(line));
// Q2: the closing text says it waits for someone, or asks them to choose.
export const Q2 = /\b(?:wait(?:s|ing)? (?:for|on) (?:the |your |an? |its )?(?:owner|orchestrator|sentinel|parent|answer|reply|decision|word|go-ahead|ruling|you\b)|(?:need|needs|awaiting|await|awaits) (?:the |your |an? )?(?:owner|orchestrator|sentinel|parent)(?:'s)? (?:decision|answer|call|word|input|ruling|go-ahead)|awaiting (?:the |your |an? )?(?:answer|reply|decision|word|go-ahead|ruling)|let me know (?:if|whether|which|how|what)|tell me (?:if|whether|which)|please (?:confirm|decide|advise|choose)|should I\b|do you want\b|would you like\b|which (?:would|do|should) (?:you|I)\b|until (?:the owner|you|the orchestrator) (?:decides?|answers?|says?|confirms?|rules?)|blocked (?:on|by|until) (?:the |your |an? )?(?:owner|orchestrator|answer|decision|question))/i;

const questions = [];
for (const row of index.children) {
  const { turns, events } = sessions.get(row.id);
  const record = L.sessionRecord(row.id) || {};
  const openAsk = record.external_metadata?.open_ask?.asked_at || '';
  const needInput = record.post_turn_summary?.status_category === 'need_input';
  const finished = turns.filter((turn) => !turn.unfinished);
  // the platform's open ask belongs to the turn it fell in, or failing that the last turn that ended before it
  const askTurn = openAsk ? turns.find((turn) => openAsk >= turn.start && openAsk <= turn.end) || turns.filter((turn) => turn.end <= openAsk).at(-1) : null;
  for (const turn of turns) {
    const text = L.closing(turn);
    const wrap = L.wrapUp(turn);
    const mine = sent.filter((call) => call.from === row.id && call.turn === turn.index);
    const signals = [];
    if (wrap?.ask) signals.push('wrapup_ask');
    if (wrap?.blocked) signals.push('wrapup_blocked');
    if (Q1(text)) signals.push('closing_question');
    if (Q2.test(text)) signals.push('closing_wait');
    if (askTurn === turn) signals.push('platform_open_ask');
    if (needInput && turn === finished.at(-1)) signals.push('platform_need_input');
    if (signals.length === 0) continue;
    const later = events.filter((event) => event.inb && event.t > turn.end);
    const answer = later.find((event) => ['owner', 'orchestrator', 'other_session'].includes(event.inb.class));
    const next = later.find((event) => !['skill_text', 'hook_feedback', 'compaction_summary'].includes(event.inb.class));
    questions.push({
      session_id: row.id,
      short: L.short(row.id),
      title: row.title || '',
      turn: turn.index,
      turn_end: turn.end,
      last_turn: turn === turns.at(-1) ? 'yes' : '',
      unfinished: turn.unfinished ? 'yes' : '',
      signals: signals.join(' '),
      wrapup_ask: L.excerpt(wrap?.ask, 200),
      matched_words: L.excerpt(Q2.exec(text)?.[0], 60),
      closing_excerpt: L.excerpt(text, 200),
      closing_tail: L.excerpt(text.slice(-400), 200),
      messages_sent_in_turn: mine.length,
      sent_to: [...new Set(mine.map((call) => (call.to === ORCHESTRATOR ? 'orchestrator' : L.short(call.to))))].join(' '),
      last_sent_excerpt: L.excerpt(mine.at(-1)?.text, 200),
      answer_time: answer?.t || '',
      answer_from: answer ? ORIGIN[answer.inb.class] : '',
      answer_sender: answer?.inb.sender || '',
      answer_delay_s: answer ? L.seconds(turn.end, answer.t) : '',
      answer_excerpt: L.excerpt(answer?.inb.body, 200),
      next_inbound: next ? ORIGIN[next.inb.class] || next.inb.class : '',
      next_inbound_delay_s: next ? L.seconds(turn.end, next.t) : '',
      platform_status: turn === turns.at(-1) ? record.post_turn_summary?.status_category || '' : '',
      platform_needs_action: turn === turns.at(-1) ? L.excerpt(record.post_turn_summary?.needs_action, 200) : '',
      class: '',
    });
  }
}
L.writeCsv('worker_questions.csv', ['session_id', 'short', 'title', 'turn', 'turn_end', 'last_turn', 'unfinished', 'signals', 'wrapup_ask', 'matched_words', 'closing_excerpt', 'closing_tail', 'messages_sent_in_turn', 'sent_to', 'last_sent_excerpt', 'answer_time', 'answer_from', 'answer_sender', 'answer_delay_s', 'answer_excerpt', 'next_inbound', 'next_inbound_delay_s', 'platform_status', 'platform_needs_action', 'class'], questions);

console.log('messages by origin:', JSON.stringify(L.count(messages, 'origin')));
console.log('messages by detail:', JSON.stringify(L.count(messages, 'origin_detail')));
console.log('owner messages:', JSON.stringify(L.count(ownerRows, (row) => `${row.role} ${row.kind}`)));
console.log('send_message calls:', sent.length, 'arrived:', sent.filter((call) => call.arrived).length, 'by sender role:', JSON.stringify(L.count(sent, (call) => `${roleOf(call.from)}${call.arrived ? '' : ' (not matched)'}`)));
console.log('received cross-session messages without a matching call:', messages.filter((row) => ['orchestrator', 'other_session'].includes(row.origin_detail) && !row.sent_tool_use_id).length);
console.log('question signals:', JSON.stringify(L.count(questions.flatMap((row) => row.signals.split(' ')), (signal) => signal)));
