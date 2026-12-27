#!/usr/bin/env node
// Saves what the session tools returned, so that scripts can count it.
//
// A cloud session can be read only through tool calls (list_sessions, get_session,
// list_events). Claude Code keeps every result: a short one in the transcript, a
// long one in a file the transcript names. This script reads the transcripts of the
// collecting session and its subagents and files each result under RAW.
//
//   node harvest.mjs ingest
//   node harvest.mjs index --orchestrator <session id> --since <ISO time>
//   node harvest.mjs next --shard <i>/<n> [--batch <k>] [--only <session id>,<session id>]
//   node harvest.mjs status
//
// RAW defaults to $LEDGER_RAW, TRANSCRIPTS to ~/.claude/projects.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const RAW = process.env.LEDGER_RAW;
const TRANSCRIPTS = process.env.TRANSCRIPTS || join(homedir(), '.claude', 'projects');
if (!RAW) fail('set LEDGER_RAW to the folder that holds the raw results');

const TOOL = /claude-code-remote__(list_events|get_session|list_sessions)$/;

function fail(message) {
  console.error(message);
  process.exit(2);
}

function walk(dir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (name.endsWith('.jsonl')) found.push(path);
  }
  return found;
}

function save(path, value) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(`${path}.tmp${process.pid}`, JSON.stringify(value));
  renameSync(`${path}.tmp${process.pid}`, path);
}

function load(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
}

// The text of a tool result, read from the file it was saved to when it was long.
function resultText(content) {
  const text = typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join('\n');
  const saved = text.match(/(?:Output has been saved to|Full output saved to:) (\S+?\.txt)/);
  if (!saved) return text;
  return existsSync(saved[1]) ? readFileSync(saved[1], 'utf8') : '';
}

function payload(text) {
  const start = text.indexOf('{"ccr"');
  if (start < 0) return null;
  const end = text.lastIndexOf('</other-session');
  try {
    return JSON.parse(text.slice(start, end < 0 ? undefined : end).trim()).ccr;
  } catch {
    return null;
  }
}

function ingest() {
  const seenPath = join(RAW, 'seen.json');
  const seen = new Set(load(seenPath, []));
  const uses = new Map();
  const results = [];
  for (const file of walk(TRANSCRIPTS)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes('tool_use') && !line.includes('tool_result')) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const content = entry.message?.content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (part.type === 'tool_use' && TOOL.test(part.name)) uses.set(part.id, part);
        if (part.type === 'tool_result') results.push(part);
      }
    }
  }
  let added = 0;
  const unread = [];
  for (const result of results) {
    const use = uses.get(result.tool_use_id);
    if (!use || seen.has(use.id)) continue;
    const ccr = payload(resultText(result.content));
    if (!ccr) {
      unread.push({ id: use.id, input: use.input });
      continue;
    }
    const tool = use.name.match(TOOL)[1];
    const record = { tool, input: use.input, ccr };
    if (tool === 'list_sessions') save(join(RAW, 'list_sessions', `${use.id}.json`), record);
    if (tool === 'get_session') save(join(RAW, 'get_session', `${ccr.id}.json`), record);
    if (tool === 'list_events') save(join(RAW, 'events', use.input.session_id, `${use.id}.json`), record);
    seen.add(use.id);
    added += 1;
  }
  save(seenPath, [...seen]);
  return { added, unread };
}

// Every session the listing shows that belongs to the build: the orchestrator, and
// whatever it or its children started.
function index(orchestrator, since) {
  ingest();
  const rows = new Map();
  const dir = join(RAW, 'list_sessions');
  let last = null;
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    const page = load(join(dir, name)).ccr;
    for (const row of page.data || []) rows.set(row.id, row);
    const end = (page.data || []).at(-1);
    if (end && (!last || end.created_at < last.created_at)) last = { created_at: end.created_at, last_id: page.last_id, has_more: Boolean(page.has_more) };
  }
  console.log(`oldest page: last_id ${last?.last_id}, has_more ${last?.has_more}`);
  const all = [...rows.values()].filter((row) => row.created_at >= since);
  const build = new Set([orchestrator]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const row of all) {
      if (row.parent_session_id && build.has(row.parent_session_id) && !build.has(row.id)) {
        build.add(row.id);
        grew = true;
      }
    }
  }
  const sessions = all
    .map((row) => ({ ...row, in_build: build.has(row.id) }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  save(join(RAW, 'index.json'), { orchestrator, since, sessions });
  const oldest = [...rows.values()].map((row) => row.created_at).sort()[0];
  console.log(`${rows.size} sessions listed, the oldest from ${oldest}`);
  console.log(`${sessions.length} since ${since}, ${sessions.filter((row) => row.in_build).length} of them in the build`);
}

// Where the reading of one session's events stands. Pages are read from the newest
// back, each one naming the page before it.
function chain(sessionId) {
  const dir = join(RAW, 'events', sessionId);
  const pages = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((name) => name.endsWith('.json'))
    .map((name) => load(join(dir, name)))
    .filter((page) => !page.input.kinds && !page.input.after_id);
  const heads = pages.filter((page) => !page.input.before_id);
  if (!heads.length) return { pages: 0, need: { session_id: sessionId, limit: 100 } };
  let page = heads[heads.length - 1];
  let count = 1;
  while (page.ccr.has_more) {
    const cursor = page.ccr.first_id;
    const before = pages.find((candidate) => candidate.input.before_id === cursor);
    if (!before) return { pages: count, need: { session_id: sessionId, limit: 100, before_id: cursor } };
    page = before;
    count += 1;
  }
  return { pages: count, need: null };
}

function shardOf(id, n) {
  return createHash('sha1').update(id).digest().readUInt32BE(0) % n;
}

function next(shard, batch) {
  const [i, n] = shard.split('/').map(Number);
  const { added, unread } = ingest();
  const { sessions } = load(join(RAW, 'index.json'), { sessions: [] });
  // --only reads named sessions that are outside the build, such as the one that wrote the plan.
  const only = flag('--only', '').split(',').filter(Boolean);
  const mine = only.length ? only.map((id) => ({ id })) : sessions.filter((row) => row.in_build && shardOf(row.id, n) === i);
  const calls = [];
  let done = 0;
  for (const row of mine) {
    if (!existsSync(join(RAW, 'get_session', `${row.id}.json`))) calls.push({ tool: 'get_session', input: { session_id: row.id } });
    const { need } = chain(row.id);
    if (need) calls.push({ tool: 'list_events', input: need });
    else done += 1;
  }
  console.log(`saved ${added} new results; ${done} of ${mine.length} sessions fully read; ${unread.length} results unreadable so far`);
  if (!calls.length) return console.log('DONE');
  // The same calls asked for three times running means their results aren't arriving.
  const asked = JSON.stringify(calls.slice(0, batch));
  const memoPath = join(RAW, `shard-${i}-of-${n}.json`);
  const memo = load(memoPath, { asked: '', times: 0 });
  const times = memo.asked === asked ? memo.times + 1 : 1;
  save(memoPath, { asked, times });
  if (times >= 3) return console.log('STUCK: the same calls were asked for three times and their results did not arrive');
  console.log(`CALL these ${Math.min(batch, calls.length)} (of ${calls.length} still needed), all in one message:`);
  for (const call of calls.slice(0, batch)) console.log(`${call.tool} ${JSON.stringify(call.input)}`);
}

function status() {
  const { added, unread } = ingest();
  const { sessions } = load(join(RAW, 'index.json'), { sessions: [] });
  let complete = 0;
  let pages = 0;
  const open = [];
  for (const row of sessions.filter((session) => session.in_build)) {
    const state = chain(row.id);
    pages += state.pages;
    if (state.need) open.push(`${row.id} ${state.pages} pages so far`);
    else complete += 1;
  }
  console.log(`saved ${added} new results, ${unread.length} unreadable`);
  console.log(`${complete} sessions fully read, ${open.length} not, ${pages} pages`);
  for (const line of open) console.log(line);
}

const [command, ...rest] = process.argv.slice(2);
const flag = (name, fallback) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : fallback);
if (command === 'ingest') console.log(JSON.stringify(ingest()));
else if (command === 'index') index(flag('--orchestrator'), flag('--since'));
else if (command === 'next') next(flag('--shard', '0/1'), Number(flag('--batch', 20)));
else if (command === 'status') status();
else fail('usage: harvest.mjs ingest | index | next | status');
