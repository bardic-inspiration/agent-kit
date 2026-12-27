#!/usr/bin/env node
// Cross-checks the session tables against the raw events, and against each other.
//
//   LEDGER_RAW=<raw folder> node sessions-check.mjs
//
// Run after sessions-ledger.mjs. Writes ledger/sessions_crosscheck.csv (one row per session)
// and prints the totals. It changes nothing else.
//
//   1. Tokens four ways: the last result's running total, the sum of the turns' own usage, the
//      sum of the API calls seen, and the platform's figure (get_session). Where two differ by
//      more than 2%, the row says which known cause applies.
//   2. Sessions the index lists that have no events, or whose pages do not reach the start.
//   3. Rows of turns.csv against result events, and events read against the flat files.
//   4. API calls seen in a turn against the message ids its result says began in it.
//   5. PRs each session opened against prs.csv, when the GitHub tables are there.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEDGER, RAW, buildIndex, parseSession, readCsv, short, sum, writeCsv } from './sessions-lib.mjs';

const FLAT = process.env.LEDGER_FLAT || join(RAW, '..', 'flat');
const sessions = readCsv(join(LEDGER, 'sessions.csv'));
const turns = readCsv(join(LEDGER, 'turns.csv'));
const tokens = readCsv(join(LEDGER, 'session_tokens.csv'));
const { sessions: listed } = buildIndex();
// A difference counts when it is over 2% and over 5,000 tokens (uncached input is a few hundred tokens a session).
const pct = (a, b) => (Math.abs(Number(a) - Number(b)) <= 5000 ? 0 : Number(b) ? Math.round(((Number(a) - Number(b)) / Number(b)) * 1000) / 10 : 999);
const money = (a, b) => (Number(b) ? Math.round(((Number(a) - Number(b)) / Number(b)) * 1000) / 10 : Number(a) ? 999 : 0);
const over = (value) => Math.abs(value) > 2;

const rows = [];
const totals = { events: 0, flat_lines: 0, results: 0, turn_rows: turns.length, calls: 0, begun: 0, begun_seen: 0, begun_missing: 0, calls_not_begun: 0 };
const side = { turns: 0, with_extra: 0, extra_read: 0, extra_input: 0, near_one_context: 0, ratios: [] };
const modelsNoCalls = new Map();

for (const entry of listed) {
  const row = sessions.find((candidate) => candidate.session_id === entry.id);
  const session = parseSession(entry.id);
  const flatPath = join(FLAT, `${entry.id}.jsonl`);
  const flatLines = existsSync(flatPath) ? readFileSync(flatPath, 'utf8').split('\n').filter(Boolean).length : '';
  const resultEvents = Object.entries(session.kindCounts).filter(([kind]) => kind.startsWith('result/')).reduce((total, [, count]) => total + count, 0);
  const turnRows = turns.filter((turn) => turn.session_id === entry.id);
  totals.events += session.events;
  totals.flat_lines += Number(flatLines) || 0;
  totals.results += resultEvents;
  totals.calls += session.calls.length;

  // 4. calls against begun_message_ids, turn by turn (subagent calls included: results list them too)
  const seen = new Set(session.calls.map((call) => call.id));
  let begun = 0;
  let begunMissing = 0;
  const begunAll = new Set();
  for (const turn of session.turns) {
    for (const id of turn.begunIds) {
      begun += 1;
      begunAll.add(id);
      if (!seen.has(id)) begunMissing += 1;
    }
  }
  const inResults = session.calls.filter((call) => call.turn < session.turns.length);
  const notBegun = inResults.filter((call) => !begunAll.has(call.id)).length;
  totals.sub_not_begun = (totals.sub_not_begun || 0) + inResults.filter((call) => call.agent && !begunAll.has(call.id)).length;
  totals.sub_calls = (totals.sub_calls || 0) + session.calls.filter((call) => call.agent).length;
  totals.begun += begun;
  totals.begun_missing += begunMissing;
  totals.calls_not_begun += notBegun;

  // 1. what the results count that the calls do not: per turn, the result's own usage less its calls'
  let extraRead = 0;
  let extraTurns = 0;
  for (const turn of session.turns) {
    if (!turn.calls.length) continue;
    const used = Object.values(turn.usage_turn).reduce((total, model) => ({ read: total.read + (model.cacheReadInputTokens || 0), input: total.input + (model.inputTokens || 0) }), { read: 0, input: 0 });
    const calls = [...turn.calls, ...turn.subCalls];
    const extra = used.read - sum(calls, (call) => call.read);
    side.turns += 1;
    if (extra <= 0) continue;
    extraRead += extra;
    extraTurns += 1;
    side.with_extra += 1;
    side.extra_read += extra;
    side.extra_input += used.input - sum(calls, (call) => call.in);
    // against the context the turn began with
    const ratio = extra / turn.calls[0].context;
    side.ratios.push(ratio);
    if (ratio > 0.9 && ratio < 1.1) side.near_one_context += 1;
  }
  const callModels = new Set(session.calls.map((call) => call.model));
  const lastUsage = session.turns.at(-1)?.usage_total || {};
  const without = Object.entries(lastUsage).filter(([model]) => !callModels.has(model));
  for (const [model, usage] of without) {
    const known = modelsNoCalls.get(model) || { sessions: 0, input: 0, cache_read: 0, output: 0 };
    known.sessions += 1;
    known.input += usage.inputTokens || 0;
    known.cache_read += usage.cacheReadInputTokens || 0;
    known.output += usage.outputTokens || 0;
    modelsNoCalls.set(model, known);
  }

  const d = {
    read_calls_vs_result: pct(row.calls_cache_read, row.result_cache_read),
    read_turns_vs_result: pct(row.turns_cache_read, row.result_cache_read),
    read_platform_vs_result: pct(row.platform_cache_read, row.result_cache_read),
    write_calls_vs_result: pct(row.calls_cache_write, row.result_cache_write),
    write_platform_vs_result: pct(row.platform_cache_write, row.result_cache_write),
    input_calls_vs_result: pct(row.calls_input, row.result_input),
    input_platform_vs_result: pct(row.platform_input, row.result_input),
    output_turns_vs_result: pct(row.turns_output, row.result_output),
    output_platform_vs_result: pct(row.platform_output, row.result_output),
    cost_platform_vs_result: money(row.platform_cost_usd, row.result_cost_usd),
  };
  // Which known cause applies to each difference over 2%.
  const causes = new Set();
  const openTail = Number(row.calls_after_last_result) > 0;
  const interrupted = Number(row.resumed_interrupted_turns) > 0 || Number(row.main_calls_no_result_lists) > 0;
  if (!session.turns.length) causes.add('no result event: results and turns hold nothing, calls and platform hold all');
  else {
    if (openTail && (d.read_calls_vs_result > 2 || d.read_platform_vs_result > 2 || d.output_platform_vs_result > 2)) causes.add('calls after the last result: no result counts them');
    if (d.read_calls_vs_result < -2 || d.input_calls_vs_result < -2) causes.add('requests that leave no assistant event: in some turns the result holds one more read of the whole context than the calls seen');
    if (over(d.cost_platform_vs_result) && !Object.entries(d).some(([key, value]) => key !== 'cost_platform_vs_result' && key.includes('platform') && over(value))) causes.add('platform cost differs though its tokens agree');
    if (over(d.read_turns_vs_result) || over(d.output_turns_vs_result)) causes.add(interrupted ? 'a turn was cut and resumed: its result lists, and reports as its own usage, only the calls after the resume' : Number(row.result_index_restarts) > 1 ? 'the running total holds usage no turn reported as its own (the result index restarted in this session)' : 'the running total holds usage no turn reported as its own');
    if (d.read_platform_vs_result < -2 || d.output_platform_vs_result < -2) causes.add('platform figure equals the sum of turns here, so it misses the same usage');
    if (d.read_platform_vs_result > 2 && !openTail) causes.add('platform counted usage after the last result');
    if (over(d.write_calls_vs_result) && d.write_calls_vs_result < 0) causes.add('cache writes of requests that leave no assistant event');
  }
  const anyOver = Object.values(d).some(over);
  rows.push({
    session_id: entry.id, short: short(entry.id), role: row.role,
    events: session.events, flat_lines: flatLines, events_match_flat: flatLines === '' ? '' : flatLines === session.events,
    pages: session.pages, pages_reach_start: session.complete,
    result_events: resultEvents, turn_rows: turnRows.length, turns_match: resultEvents === turnRows.length,
    calls: session.calls.length, calls_after_last_result: row.calls_after_last_result, begun_message_ids: begun, begun_without_event: begunMissing, calls_not_in_begun: notBegun,
    ...d,
    turns_with_extra_cache_read: extraTurns, extra_cache_read: extraRead,
    models_in_result_without_calls: without.map(([model]) => model).join(';'),
    over_2_percent: anyOver,
    causes: anyOver ? [...causes].join('; ') : '',
    unexplained: anyOver && !causes.size,
  });
}

writeCsv(join(LEDGER, 'sessions_crosscheck.csv'), Object.keys(rows[0]), rows);

const grand = (source, key) => sum(tokens.filter((row) => row.source === source), (row) => row[key]);
console.log('1. tokens by source (input / cache read / cache write / output / cost):');
for (const source of ['last_result', 'turns_sum', 'calls_sum', 'platform']) console.log(`   ${source.padEnd(12)} ${['input', 'cache_read', 'cache_write', 'output'].map((key) => String(grand(source, key)).padStart(13)).join(' ')}  $${grand(source, 'cost_usd').toFixed(2)}`);
console.log(`   best         ${['best_input', 'best_cache_read', 'best_cache_write', 'best_output'].map((key) => String(sum(sessions, (row) => row[key])).padStart(13)).join(' ')}`);
console.log(`   sessions with a difference over 2%: ${rows.filter((row) => row.over_2_percent).length} of ${rows.length}; with no stated cause: ${rows.filter((row) => row.unexplained).length}`);
const byCause = new Map();
for (const row of rows) for (const cause of row.causes.split('; ').filter(Boolean)) byCause.set(cause, (byCause.get(cause) || 0) + 1);
for (const [cause, count] of [...byCause].sort((a, b) => b[1] - a[1])) console.log(`     ${String(count).padStart(4)}  ${cause}`);
side.ratios.sort((x, y) => x - y);
console.log(`   in ${side.with_extra} of ${side.turns} turns the result holds more cache-read tokens than the turn's calls: ${side.extra_read} in all, with ${side.extra_input} uncached input; in ${side.near_one_context} of them the extra is within 10% of the context the turn began with (median ratio ${(side.ratios[Math.floor(side.ratios.length / 2)] || 0).toFixed(2)})`);
console.log(`   models in results with no call events: ${[...modelsNoCalls].map(([model, m]) => `${model} (${m.sessions} sessions, input ${m.input}, cache read ${m.cache_read}, output ${m.output})`).join('; ') || 'none'}`);
console.log(`2. sessions in the index: ${listed.length}; with no events: ${rows.filter((row) => !row.events).length}; whose pages do not reach the start: ${rows.filter((row) => !row.pages_reach_start).length}`);
console.log(`3. result events ${totals.results}, rows in turns.csv ${totals.turn_rows}; sessions where they differ: ${rows.filter((row) => !row.turns_match).length}`);
console.log(`   events read ${totals.events}, lines in the flat files ${totals.flat_lines}; sessions where they differ: ${rows.filter((row) => row.events_match_flat === false).length}`);
console.log(`4. API calls seen ${totals.calls}; message ids results say began ${totals.begun}, of which ${totals.begun_missing} have no assistant event; calls inside a reported turn that no result lists: ${totals.calls_not_begun} (${totals.sub_not_begun} of them subagent calls, of ${totals.sub_calls} subagent calls in all); calls after the last result: ${sum(rows, (row) => row.calls_after_last_result)}`);

const prsPath = join(LEDGER, 'prs.csv');
if (existsSync(prsPath)) {
  const prs = new Map(readCsv(prsPath).map((pr) => [pr.number, pr]));
  const claimed = new Map();
  let unknown = 0;
  let twice = 0;
  let otherBranch = 0;
  for (const row of sessions) {
    const branches = new Set([row.current_branch, ...row.branches.split(';'), ...row.branches_pushed.split(';')].filter(Boolean));
    for (const number of row.prs_opened.split(';').filter(Boolean)) {
      if (!prs.has(number)) unknown += 1;
      else if (!branches.has(prs.get(number).head_ref)) otherBranch += 1;
      if (claimed.has(number)) twice += 1;
      claimed.set(number, row.short);
    }
  }
  const since = [...prs.values()].filter((pr) => pr.created_at >= listed[0].created_at);
  const unclaimed = since.filter((pr) => !claimed.has(pr.number));
  console.log(`5. PRs sessions.csv says were opened: ${claimed.size}; not in prs.csv: ${unknown}; claimed by two sessions: ${twice}; head branch not among the session's known branches: ${otherBranch}`);
  console.log(`   PRs in prs.csv created since the build began: ${since.length}; opened by no session seen: ${unclaimed.map((pr) => `#${pr.number} (${pr.head_ref})`).join(', ') || 'none'}`);
} else console.log('5. prs.csv is not in the ledger folder: PR check skipped');
