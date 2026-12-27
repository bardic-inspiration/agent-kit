#!/usr/bin/env node
// Cross-checks of the actions tables against the session index and the GitHub collector's tables.
//
//   LEDGER_RAW=<raw> node actions-check.mjs      (after the other actions-*.mjs scripts)
//
// Writes LEDGER/actions_crosscheck.csv and prints it. It changes no other table.

import { join } from 'node:path';
import * as L from './actions-lib.mjs';

const index = L.readIndex();
const read = (name) => L.readCsv(join(L.LEDGER, name));
const actions = read('orchestrator_actions.csv');
const sent = read('sent_messages.csv');
const messages = read('messages.csv');
const writes = read('session_writes.csv');
const comments = read('comments.csv');
const tasks = read('tasks.csv');
const pulls = read('prs.csv');
const start = L.load(index.orchestrator)[0].t;
const end = L.load(index.orchestrator).at(-1).t;
const inRun = (time) => time && Date.parse(time) >= Date.parse(start) && Date.parse(time) <= Date.parse(end);

const checks = [];
const list = (items, most = 60) => (items.length > most ? `${items.slice(0, most).join(' ')} … (${items.length})` : items.join(' '));
const check = (name, expectedFrom, expected, found, missing, extra, note = '') => checks.push({ check: name, expected_from: expectedFrom, expected, found, missing: missing.length, extra: extra.length, missing_list: list(missing), extra_list: list(extra), note });

// 1. every child session has exactly one create_session row
{
  const made = L.count(actions.filter((row) => row.type === 'create_session'), 'target_session');
  const children = index.children.map((row) => row.id);
  const missing = children.filter((id) => !made[id]);
  const twice = children.filter((id) => made[id] > 1);
  const unknown = Object.keys(made).filter((id) => !children.includes(id));
  check('each child session has one create_session row', 'raw/index.json', children.length, children.filter((id) => made[id] === 1).length, missing.map(L.short), [...twice, ...unknown].map(L.short), unknown.length ? 'extra: rows whose session is not in the index, or sessions made twice' : '');
}

// 2. every send_message by the orchestrator arrived in its target
{
  const mine = sent.filter((row) => row.from_role === 'orchestrator');
  const lost = mine.filter((row) => !row.arrived_at);
  check('each orchestrator send_message matches a received message', 'sent_messages.csv', mine.length, mine.length - lost.length, lost.map((row) => `${row.to_short}@${row.time.slice(5, 16)}`), []);
  const theirs = sent.filter((row) => row.from_role === 'child');
  const lostTheirs = theirs.filter((row) => !row.arrived_at);
  check('each child send_message matches a received message', 'sent_messages.csv', theirs.length, theirs.length - lostTheirs.length, lostTheirs.map((row) => `${row.from_short}>${row.to_short || 'outside'}@${row.time.slice(5, 16)}:${row.arrived_how.replace(/ /g, '_')}`), []);
  const received = messages.filter((row) => row.origin_detail === 'orchestrator' || row.origin_detail === 'other_session');
  const unsent = received.filter((row) => !row.sent_tool_use_id);
  check('each received cross-session message matches a send_message call', 'messages.csv', received.length, received.length - unsent.length, unsent.map((row) => `${row.short}<${L.short(row.sender_session)}@${row.time.slice(5, 16)}`), [], 'a sender outside the index has no transcript to match');
}

// What the scripted rows (python or node that runs gh itself) can account for, by the window GitHub was looked at.
const scripted = { issues: new Set(), comments: new Set(), closed: new Set() };
for (const row of writes.filter((item) => item.kind === 'scripted')) {
  const text = row.github_match || '';
  for (const number of (/issues created ([\d ]+)/.exec(text)?.[1] || '').split(' ').filter(Boolean)) scripted.issues.add(number);
  for (const number of (/comments on ([\d ]+)/.exec(text)?.[1] || '').split(' ').filter(Boolean)) scripted.comments.add(number);
  for (const number of (/closed ([\d ]+)/.exec(text)?.[1] || '').split(' ').filter(Boolean)) scripted.closed.add(number);
}

// 3. comments
if (comments) {
  const theirs = comments.filter((row) => row.kind === 'issue comment' && inRun(row.created_at));
  const mine = new Set(writes.filter((row) => row.kind === 'issue_comment' && row.comment_id).map((row) => row.comment_id));
  const missing = theirs.filter((row) => !mine.has(row.id));
  const byScript = missing.filter((row) => scripted.comments.has(row.number));
  check('issue comments made during the run have a write row', 'comments.csv', theirs.length, theirs.length - missing.length, missing.map((row) => `#${row.number}@${row.created_at.slice(5, 16)}(${row.type})`), [], `${byScript.length} of the missing are on issues commented in the window of a scripted row; authors of the missing: ${JSON.stringify(L.count(missing, 'author'))}`);
  const unfound = writes.filter((row) => row.kind === 'issue_comment' && row.github_match === 'not found');
  check('issue_comment rows found on GitHub', 'session_writes.csv', writes.filter((row) => row.kind === 'issue_comment').length, writes.filter((row) => row.kind === 'issue_comment' && row.comment_id).length, unfound.map((row) => `${row.short}#${row.target}@${row.time.slice(5, 16)}`), [], `not found by: ${JSON.stringify(L.count(unfound, (row) => `${row.via}${row.conditional ? ' (conditional)' : ''}${row.background ? ' (background)' : ''}`))}; exit denied: ${writes.filter((row) => row.kind === 'issue_comment' && row.exit === 'denied').length}`);
}

// 4. issues created, 5. closed
if (tasks) {
  const theirs = tasks.filter((row) => inRun(row.created_at));
  const mine = new Set(writes.filter((row) => row.kind === 'issue_created' && row.target).map((row) => row.target));
  const missing = theirs.filter((row) => !mine.has(row.number));
  check('issues created during the run have a write row', 'tasks.csv', theirs.length, theirs.length - missing.length, missing.map((row) => `#${row.number}`), [...mine].filter((number) => !tasks.some((row) => row.number === number)).map((number) => `#${number}`), `${missing.filter((row) => scripted.issues.has(row.number)).length} of the missing were created in the window of a scripted row`);
  const closedTheirs = tasks.filter((row) => inRun(row.closed_at));
  const closedMine = new Set(writes.filter((row) => row.kind === 'issue_closed' && row.target && !/another time|open|not found/.test(row.github_match)).map((row) => row.target));
  const closedMissing = closedTheirs.filter((row) => !closedMine.has(row.number));
  check('issues closed during the run have a write row', 'tasks.csv', closedTheirs.length, closedTheirs.length - closedMissing.length, closedMissing.map((row) => `#${row.number}`), [], `${closedMissing.filter((row) => scripted.closed.has(row.number)).length} of the missing closed in the window of a scripted row; an issue also closes when a PR that says "Closes" merges into the default branch`);
}

// 6. PRs created and merged
if (pulls) {
  const theirs = pulls.filter((row) => inRun(row.created_at));
  const mine = new Set(writes.filter((row) => row.kind === 'pr_created' && row.target).map((row) => row.target));
  const missing = theirs.filter((row) => !mine.has(row.number));
  check('PRs opened during the run have a write row', 'prs.csv', theirs.length, theirs.length - missing.length, missing.map((row) => `#${row.number}(${row.head_ref.slice(0, 30)})`), []);
  const mergedTheirs = pulls.filter((row) => row.merged === 'true' && inRun(row.merged_at));
  const mergedMine = new Set(writes.filter((row) => row.kind === 'pr_merged').map((row) => row.target));
  const mergedMissing = mergedTheirs.filter((row) => !mergedMine.has(row.number));
  check('PRs merged during the run have a write row', 'prs.csv', mergedTheirs.length, mergedTheirs.length - mergedMissing.length, mergedMissing.map((row) => `#${row.number}>${row.base_ref.slice(0, 20)}`), [...mergedMine].filter((number) => !mergedTheirs.some((row) => row.number === number)).map((number) => `#${number}`), 'a merge by a person on GitHub has no row');
}

// 7. totals that must agree between tables
{
  const turns = read('orchestrator_turns.csv');
  const other = read('turns.csv');
  if (other) {
    const theirs = other.filter((row) => row.session_id === index.orchestrator);
    const differ = turns.filter((row) => !theirs.some((item) => item.turn === row.turn && item.end.slice(0, 19) === row.end.slice(0, 19)));
    check('orchestrator turns agree with turns.csv by number and end time', 'turns.csv', theirs.length, turns.length - differ.length, differ.map((row) => row.turn), []);
  }
  const rowsOf = (type) => actions.filter((row) => row.type === type).length;
  const counted = (column) => turns.reduce((sum, row) => sum + Number(row[column] || 0), 0);
  for (const type of ['create_session', 'send_message', 'archive_session', 'kit', 'github_write']) check(`${type} rows equal the per-turn counts`, 'orchestrator_turns.csv', counted(`n_${type}`), rowsOf(type), [], []);
}

L.writeCsv('actions_crosscheck.csv', ['check', 'expected_from', 'expected', 'found', 'missing', 'extra', 'missing_list', 'extra_list', 'note'], checks);
for (const row of checks) console.log(`${row.found}/${row.expected}  ${row.check}${row.missing ? `\n      missing ${row.missing}: ${row.missing_list.slice(0, 700)}` : ''}${row.extra ? `\n      extra ${row.extra}: ${row.extra_list.slice(0, 300)}` : ''}${row.note ? `\n      ${row.note.slice(0, 400)}` : ''}`);
