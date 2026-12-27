// What the GitHub half of the ledger shares: a cache of raw API responses, paging, git and CSV.
//
// Every response is saved under RAW as the API returned it, one file per call, and read from there
// on a rerun, so a rerun costs no calls. RAW/_index.jsonl says which call each file answers, when it
// was made, its status and the next page's link where the API pages by cursor.
//
//   LEDGER_GH_RAW   the folder that holds the raw responses (required)
//   CORE_DIR        a full clone of bardic-inspiration/core (required)
//   KIT_DIR         a clone of bardic-inspiration/agent-kit (default: the one these scripts are in)

import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

export const RAW = process.env.LEDGER_GH_RAW;
export const CORE_DIR = process.env.CORE_DIR;
export const KIT_DIR = process.env.KIT_DIR || resolve(HERE, '..', '..', '..');
export const LEDGER = resolve(HERE, '..', 'ledger');

if (!RAW) fail('set LEDGER_GH_RAW to the folder that holds the raw API responses');
if (!CORE_DIR) fail('set CORE_DIR to a full clone of bardic-inspiration/core');

export const CORE = 'repos/bardic-inspiration/core';
export const KIT = 'repos/bardic-inspiration/agent-kit';

/** The build, as the brief and the coordinator state it. */
export const BUILD = {
  plan: 182,
  finalPr: 471,
  integration: 'integration/182-v2-1-0-the-build',
  windowStart: '2026-12-24T20:00:00Z',
  planCreated: '2026-12-24T20:07:27Z',
  orchestratorStart: '2026-12-24T20:39:32Z',
  planClosed: '2026-12-27T03:21:41Z',
  finalMerge: 'af177c6',
};

export function fail(message) {
  console.error(message);
  process.exit(2);
}

// ---------------------------------------------------------------------------------------------
// The cache

const INDEX = join(RAW, '_index.jsonl');
const index = new Map();
mkdirSync(RAW, { recursive: true });
if (existsSync(INDEX)) {
  for (const line of readFileSync(INDEX, 'utf8').split('\n')) {
    if (!line) continue;
    const entry = JSON.parse(line);
    index.set(entry.path, entry);
  }
}

const fileFor = (path) => {
  const [, repo, rest] = /^repos\/[^/]+\/([^/]+)\/?(.*)$/.exec(path) ?? [null, '_', path];
  const hash = createHash('sha1').update(path).digest('hex').slice(0, 8);
  const [folder] = rest.split(/[/?]/);
  const name = rest.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120);
  return join(repo, folder || '_', `${name}.${hash}.json`);
};

function record(path, status, text, next) {
  const file = fileFor(path);
  mkdirSync(dirname(join(RAW, file)), { recursive: true });
  writeFileSync(`${join(RAW, file)}.tmp`, text);
  renameSync(`${join(RAW, file)}.tmp`, join(RAW, file));
  const entry = { path, file, status, next: next ?? null, fetched_at: new Date().toISOString() };
  index.set(path, entry);
  appendFileSync(INDEX, `${JSON.stringify(entry)}\n`);
  return entry;
}

function parseResponse(stdout) {
  // `gh api -i` prints the status line, the headers, a blank line, then the body.
  const split = stdout.indexOf('\r\n\r\n') >= 0 ? stdout.indexOf('\r\n\r\n') : stdout.indexOf('\n\n');
  const head = stdout.slice(0, split);
  const body = stdout.slice(split).replace(/^\s+/, '');
  const status = Number(/^HTTP\/[\d.]+ (\d+)/.exec(head)?.[1] ?? 0);
  const next = /^link:.*<([^>]+)>;\s*rel="next"/im.exec(head)?.[1] ?? null;
  return { status, next: next && next.replace('https://api.github.com/', ''), body };
}

const gh = (path) =>
  new Promise((done) => {
    execFile('gh', ['api', '-i', path], { maxBuffer: 256 * 1024 * 1024, cwd: CORE_DIR }, (error, stdout, stderr) => {
      done({ stdout, stderr: String(stderr || error?.message || '') });
    });
  });

export const stats = { calls: 0, cached: 0 };

/** One API call: the parsed body, or `null` with `error` set when GitHub refused it. Never guessed. */
export async function api(path, { refresh = false } = {}) {
  let entry = index.get(path);
  if (!entry || refresh || !existsSync(join(RAW, entry.file))) {
    let response;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      stats.calls += 1;
      const { stdout, stderr } = await gh(path);
      response = parseResponse(stdout);
      if (response.status && response.status < 500 && response.status !== 429 && !(response.status === 403 && /rate limit/i.test(response.body))) break;
      if (attempt === 4) fail(`gh api ${path} failed: ${response.status} ${stderr.slice(0, 300)}`);
      await new Promise((wait) => setTimeout(wait, 2000 * attempt * attempt));
    }
    entry = record(path, response.status, response.body, response.next);
  } else {
    stats.cached += 1;
  }
  const text = readFileSync(join(RAW, entry.file), 'utf8');
  const ok = entry.status >= 200 && entry.status < 300;
  return { ok, status: entry.status, next: entry.next, fetched_at: entry.fetched_at, data: ok && text ? JSON.parse(text) : null, error: ok ? null : text.slice(0, 300) };
}

/** A list that pages by number, read until a short page. `pick` finds the list in an object. */
export async function pages(path, { perPage = 100, pick = (data) => data, stop = () => false } = {}) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const { ok, data, status, error } = await api(`${path}${path.includes('?') ? '&' : '?'}per_page=${perPage}&page=${page}`);
    if (!ok) return { ok, status, error, items: all };
    const items = pick(data);
    all.push(...items);
    if (items.length < perPage || stop(items)) return { ok: true, status, items: all };
  }
}

/** A list that pages by cursor, read until there is no next page or `stop` says so. */
export async function cursorPages(path, { stop = () => false } = {}) {
  const all = [];
  for (let next = path; next; ) {
    const { ok, data, status, error, next: after } = await api(next);
    if (!ok) return { ok, status, error, items: all };
    all.push(...data);
    next = stop(data) ? null : after;
  }
  return { ok: true, items: all };
}

/** Runs `work` over `items`, a few at a time, keeping their order. */
export async function pool(items, work, size = 8) {
  const results = new Array(items.length);
  let at = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (at < items.length) {
        const mine = at;
        at += 1;
        results[mine] = await work(items[mine], mine);
      }
    }),
  );
  return results;
}

/** When the cache was filled: the earliest and latest call it holds. */
export function cacheSpan() {
  const times = [...index.values()].map((entry) => entry.fetched_at).sort();
  return { first: times[0], last: times.at(-1), calls: index.size };
}

/** Every call the cache holds an answer to. */
export const cachedPaths = () => [...index.keys()];

/** When the cache was begun. Lists that grow are read up to this moment, so a rerun reads the same pages. */
export const snapshotAt = () => [...index.values()].map((entry) => entry.fetched_at).sort()[0] ?? new Date().toISOString();

/** The days workflow runs are listed for: the API returns at most 1,000 runs for one query. */
export function runDays() {
  const days = [];
  const last = snapshotAt().slice(0, 10);
  for (let day = new Date(`${BUILD.windowStart.slice(0, 10)}T00:00:00Z`); day.toISOString().slice(0, 10) <= last; day = new Date(day.getTime() + 86400000)) days.push(day.toISOString().slice(0, 10));
  return days;
}

// ---------------------------------------------------------------------------------------------
// git

export const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).replace(/\n$/, '');
export function gitOk(dir, ...args) {
  try {
    execFileSync('git', ['-C', dir, ...args], { stdio: ['ignore', 'ignore', 'ignore'] });
    return true;
  } catch {
    return false;
  }
}
export const core = (...args) => git(CORE_DIR, ...args);
export const coreOk = (...args) => gitOk(CORE_DIR, ...args);

// ---------------------------------------------------------------------------------------------
// Tables

const cell = (value) => {
  if (value === null || value === undefined) return '';
  const text = Array.isArray(value) ? value.join(' ') : typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Writes rows as CSV with a header row. A list in a cell is joined with spaces. */
export function writeCsv(name, columns, rows) {
  mkdirSync(LEDGER, { recursive: true });
  const lines = [columns.join(','), ...rows.map((row) => columns.map((column) => cell(row[column])).join(','))];
  writeFileSync(join(LEDGER, name), `${lines.join('\n')}\n`);
  console.log(`${name}: ${rows.length} rows`);
  return rows.length;
}

export function writeJsonl(name, rows) {
  mkdirSync(LEDGER, { recursive: true });
  writeFileSync(join(LEDGER, name), rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
  console.log(`${name}: ${rows.length} rows`);
  return rows.length;
}

export function writeJson(name, value) {
  mkdirSync(LEDGER, { recursive: true });
  writeFileSync(join(LEDGER, name), `${JSON.stringify(value, null, 2)}\n`);
  console.log(`${name}: written`);
}

/** Reads a CSV this module wrote. */
export function readCsv(name) {
  const text = readFileSync(join(LEDGER, name), 'utf8');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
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
    } else field += char;
  }
  const [header, ...body] = rows;
  return body.map((values) => Object.fromEntries(header.map((column, i) => [column, values[i] ?? ''])));
}

/** The first characters of a text on one line, for a table that must stay small. */
export const excerpt = (text, length = 200) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, length);

/** A time as UTC to the second, whatever zone it was written in. Empty stays empty. */
export const utc = (time) => (time ? new Date(time).toISOString().replace('.000Z', 'Z') : '');

export const inWindow = (time) => Boolean(time) && utc(time) >= BUILD.windowStart;
