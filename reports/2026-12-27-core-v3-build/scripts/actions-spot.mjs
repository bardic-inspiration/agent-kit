#!/usr/bin/env node
// Spot checks of the actions tables against the transcripts, read through show.mjs.
//
//   LEDGER_RAW=<raw> node actions-spot.mjs [rows per table, default 10] [--verbose]
//
// From each table it takes rows spread evenly over the table, asks show.mjs for the
// part of the transcript the row came from, and checks that what the row says is there.
// It prints one line per row and changes nothing.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import * as L from './actions-lib.mjs';

const each = Number(process.argv[2]) || 10;
const verbose = process.argv.includes('--verbose');
const index = L.readIndex();
const ORCHESTRATOR = index.orchestrator;
const read = (name) => L.readCsv(join(L.LEDGER, name)) || [];
const pick = (rows) => (rows.length <= each ? rows : Array.from({ length: each }, (_, at) => rows[Math.floor(((at + 0.5) * rows.length) / each)]));

const show = (...args) => {
  const run = spawnSync(process.execPath, [join(import.meta.dirname, 'show.mjs'), ...args.map(String)], { encoding: 'utf8', env: process.env, maxBuffer: 256 * 1024 * 1024 });
  return `${run.stdout || ''}`;
};
const shift = (time, ms) => new Date(Date.parse(time) + ms).toISOString();
// How show.mjs prints text: JSON inside a call (so quotes and newlines are escaped), entities inside a message frame.
const loose = (text) => L.flat(String(text ?? '').replace(/\\n|\\t/g, ' ').replace(/\\(["'\\])/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
const start = (excerpt, length = 40) => loose(String(excerpt ?? '').replace(/…$/, '')).slice(0, length).trim();
const holds = (output, text) => !text || loose(output).includes(loose(text));
const ALL = ['--kinds', 'user,assistant,result,system,other']; // show.mjs leaves system and other events out unless asked
const clock = (time) => time.slice(5, 19).replace('T', ' ');

let failed = 0;
function report(table, key, checks) {
  const bad = checks.filter(([, ok]) => !ok).map(([name]) => name);
  if (bad.length) failed += 1;
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${table}  ${key}  ${bad.length ? `not found: ${bad.join(', ')}` : checks.map(([name]) => name).join(', ')}`);
}

// orchestrator_actions.csv: the call is in the transcript at that time, with the words and the target the row gives
for (const row of pick(read('orchestrator_actions.csv'))) {
  const out = show(ORCHESTRATOR, '--full', row.tool_use_id);
  const checks = [['call at the row\'s time', out.startsWith(row.time)]];
  if (row.type === 'create_session') checks.push(['child id in the result', holds(out, row.target_session)], ['prompt', holds(out, start(row.excerpt))]);
  else if (row.type === 'send_message' || row.type === 'archive_session') checks.push(['target session', holds(out, row.target_session)]);
  else if (row.type === 'kit' || row.type === 'github_write' || row.type === 'git_local' || row.type === 'file_edit') checks.push(['command words', /"inferred"|"via_script":"\w/.test(row.detail) || holds(out, start(row.excerpt, 30))]);
  if (/^\d+$/.test(row.target_issue) && row.type === 'github_write') checks.push(['issue number', new RegExp(`(?:^|\\D)${row.target_issue}(?:\\D|$)`).test(out)]);
  report('orchestrator_actions', `n=${row.n} ${row.type}/${row.subtype}`, checks);
  if (verbose) console.log(out.slice(0, 400));
}

// orchestrator_turns.csv: the outline has a turn that ends then, on those words
{
  const outline = show(ORCHESTRATOR, '--outline');
  for (const row of pick(read('orchestrator_turns.csv'))) {
    const at = outline.indexOf(`${clock(row.end)} turn`);
    const block = at < 0 ? '' : outline.slice(at, at + 3000).split(/\n(?=\d\d-\d\d \d\d:\d\d:\d\d turn)/)[0];
    report('orchestrator_turns', `turn ${row.turn}`, [['a turn ends at that time', at >= 0], ['closing words', holds(block, start(row.closing_excerpt))], ['api calls', !row.api_calls || block.includes(`${row.api_calls} calls`)], ['context', !row.context_end || block.includes(`context ${row.context_end}`)]]);
  }
}

// orchestrator_kit_lines.csv: the line is in the result of the call it was read from
for (const row of pick(read('orchestrator_kit_lines.csv'))) {
  const out = show(ORCHESTRATOR, '--full', row.tool_use_id);
  report('orchestrator_kit_lines', `${row.word} #${row.issue || row.pr} turn ${row.turn}`, [['the line', holds(out, start(row.line, 60))]]);
}

// messages.csv and owner_messages.csv: the words arrive in that session at that time
for (const [table, rows] of [['messages', read('messages.csv')], ['owner_messages', read('owner_messages.csv')]]) {
  for (const row of pick(rows)) {
    const out = show(row.session_id, '--from', shift(row.time, -1000), '--to', shift(row.time, 1000), '--width', 1000000, ...ALL);
    const checks = [['the words', holds(out, start(row.excerpt))]];
    if (row.sender_session && row.origin_detail !== 'starting_prompt') checks.push(['the sender', out.includes(row.sender_session)]);
    if (table === 'owner_messages' && row.previous_turn_end) {
      const before = show(row.session_id, '--from', shift(row.previous_turn_end, -1000), '--to', shift(row.previous_turn_end, 1000), '--kinds', 'result', '--width', 1000000);
      checks.push(['the turn before ends on those words', holds(before, start(row.previous_closing_excerpt))]);
    }
    report(table, `${row.short} ${row.time.slice(5, 19)} ${row.origin_detail || row.kind}`, checks);
  }
}

// sent_messages.csv: the call is in the sender, and the words arrive in the receiver when the row says
for (const row of pick(read('sent_messages.csv'))) {
  const out = show(row.from_session, '--full', row.tool_use_id);
  const checks = [['the call', out.startsWith(row.time) && holds(out, start(row.excerpt))]];
  if (row.arrived_at) checks.push(['arrives in the receiver', holds(show(row.to_session, '--from', shift(row.arrived_at, -1000), '--to', shift(row.arrived_at, 1000), '--width', 1000000, ...ALL), start(row.excerpt))]);
  report('sent_messages', `${row.from_short}>${row.to_short} ${row.time.slice(5, 19)}`, checks);
}

// worker_questions.csv: the turn ends then, on those words; the answer arrives when the row says
for (const row of pick(read('worker_questions.csv'))) {
  // a turn with no end closes on its last text, which can come well before its last event
  const out = show(row.session_id, '--from', shift(row.turn_end, row.unfinished ? -3600000 : -1000), '--to', shift(row.turn_end, 1000), '--width', 1000000);
  const checks = [['closing words', holds(out, start(row.closing_excerpt))]];
  if (row.answer_time) checks.push(['the answer', holds(show(row.session_id, '--from', shift(row.answer_time, -1000), '--to', shift(row.answer_time, 1000), '--width', 1000000, ...ALL), start(row.answer_excerpt))]);
  report('worker_questions', `${row.short} turn ${row.turn} (${row.signals})`, checks);
}

// session_writes.csv: the command is in the call, and so is the target where the command gives it
for (const row of pick(read('session_writes.csv'))) {
  const out = show(row.session_id, '--full', row.tool_use_id);
  const checks = [['call in the session', out.length > 0]];
  if (/^kit \(/.test(row.via)) checks.push(['the kit line', holds(out, start(row.excerpt, 50))]);
  else if (row.via !== 'inferred' && !/ in \w+\.sh$/.test(row.via)) checks.push(['command words', holds(out, start(row.excerpt, 30))]);
  if (row.target && row.target_from !== 'last checkout seen in the session') checks.push(['the target', out.includes(row.target)]);
  if (row.comment_id) checks.push(['comment id in the call or its result', out.includes(row.comment_id) || row.github_match === 'issue and time' || row.github_match === 'issue, words and time' || /issue number/.test(row.github_match)]);
  report('session_writes', `n=${row.n} ${row.short} ${row.kind} ${row.target}`, checks);
}

// command_failures.csv: the error line is in the call's result, or the denial is in the transcript
for (const row of pick(read('command_failures.csv'))) {
  if (row.kind === 'permission_denied') {
    const out = show(row.session_id, '--from', shift(row.time, -1000), '--to', shift(row.time, 1000), '--kinds', 'system', '--width', 1000000);
    report('command_failures', `${row.short} ${row.kind}`, [['a permission_denied event then', /permission_denied/.test(out)]]);
    continue;
  }
  const out = show(row.session_id, '--full', row.tool_use_id);
  const readBack = /read back/.test(row.evidence);
  report('command_failures', `${row.short} ${row.command}`, [['the command', holds(out, start(row.command_excerpt, 30)) || /\.sh\b/.test(out)], ['the error line', readBack || row.kind === 'kit_denied' || holds(out, start(row.error_line, 50))], ['exit', row.exit === '' || row.exit === 'denied' || row.exit === '0' ? true : out.includes(`Exit code ${row.exit}`)]]);
}

// idle.csv: nothing in the session after last_event; the last turn ends on those words; the archive call names it
for (const row of pick(read('idle.csv'))) {
  const after = show(row.session_id, '--from', shift(row.last_event, 1), '--width', 100);
  const checks = [['no event after last_event', after.trim() === '']];
  if (row.last_turn_end) checks.push(['last turn ends on those words', holds(show(row.session_id, '--from', shift(row.last_turn_end, -1000), '--to', shift(row.last_turn_end, 1000), '--kinds', 'result', '--width', 1000000), start(row.last_closing_excerpt))]);
  if (row.archive_at) checks.push(['archive call names it', show(ORCHESTRATOR, '--from', shift(row.archive_at, -1000), '--to', shift(row.archive_at, 1000), '--width', 1000000).includes(row.session_id)]);
  report('idle', `${row.short} (${row.ended})`, checks);
}

console.log(failed ? `\n${failed} rows did not check` : '\nevery row checked');
