// Reader C: where compatibility with v2.0.0 is cited before and after the owner relaxed it (2026-12-26T10:19:14Z):
// issue bodies, PR bodies, comments and child prompts. argv: <gh raw> <prompts>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const [GH, PROMPTS, mode] = process.argv.slice(2);
const CUT = '2026-12-26T10:19:14Z';
const re = /v2\.0\.0|written for v2|keeps? working unchanged|backwards?[- ]compat|compatib(le|ility) with|format 4\b[^.\n]{0,40}(still|keeps?|unchanged)|still (loads?|compiles?|reads?|replays?) (as|unchanged)|no breaking|not a breaking|without breaking|non-breaking|stays? unchanged for/i;
const index = readFileSync(join(GH, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const load = (e) => { const j = JSON.parse(readFileSync(join(GH, e.file), 'utf8')); return Array.isArray(j) ? j : (j.data !== undefined && !j.url ? j.data : j); };
const issues = index.filter((x) => /\/core\/issues\?/.test(x.path)).flatMap(load).filter((i) => !i.pull_request && i.created_at >= '2026-12-24T20:00:00Z');
const prs = index.filter((x) => /\/core\/pulls\/\d+$/.test(x.path)).map(load).filter((p) => p.created_at >= '2026-12-24T20:00:00Z');
const comments = index.filter((x) => /\/core\/issues\/comments\?/.test(x.path)).flatMap(load);
const sessions = Object.fromEntries(readCsv('sessions.csv').map((s) => [s.session_id, s]));
const ctx = (t) => { const m = t.match(re); return m ? t.slice(Math.max(0, m.index - 90), m.index + 170).replace(/\s+/g, ' ') : ''; };
const groups = { 'issue bodies': issues.map((i) => ({ id: '#' + i.number, at: i.created_at, t: i.body || '', title: i.title })), 'PR bodies': prs.map((p) => ({ id: 'PR ' + p.number, at: p.created_at, t: p.body || '', title: p.title })), comments: comments.map((c) => ({ id: 'comment ' + c.id + ' on #' + c.issue_url.split('/').pop(), at: c.created_at, t: c.body || '', title: '' })), prompts: readdirSync(PROMPTS).map((f) => { const s = sessions[f.replace('.txt', '')]; return s ? { id: s.short, at: s.created_at, t: readFileSync(join(PROMPTS, f), 'utf8'), title: s.title } : null; }).filter(Boolean) };
for (const [name, list] of Object.entries(groups)) {
  const hits = list.filter((x) => re.test(x.t));
  console.log(`${name}: ${hits.length} of ${list.length} cite it; before the owner's message ${hits.filter((x) => x.at < CUT).length}, after ${hits.filter((x) => x.at >= CUT).length}`);
  if (mode === 'list') for (const h of hits.sort((a, b) => a.at.localeCompare(b.at))) console.log(`  ${h.at.slice(5, 16)} ${h.id} ${h.title.slice(0, 50)} | ${ctx(h.t)}`);
}
