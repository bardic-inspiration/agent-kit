// Reader C: copy owner_messages.csv to owner_messages-judged.csv with the class column filled.
// Classes: decision (one only the owner could make), correction (the owner putting right something a session did or asked),
// chore (starting, resuming, or bookkeeping a script or the orchestrator could have done). Keyed by session short id and time.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv, LEDGER } from './reader-c-lib.mjs';
const judged = {
  '5gygyT 2026-12-24T20:39': 'chore: starts the build',
  '5gygyT 2026-12-24T21:53': 'decision: #192, the format gaps',
  '5gygyT 2026-12-24T22:37': 'decision: raise the bundle size limit (core stop list: weakens a check)',
  '5gygyT 2026-12-24T22:46': 'decision: 5e uses vertical space',
  '5gygyT 2026-12-24T23:10': 'decision: three map recommendations',
  '5gygyT 2026-12-25T01:41': 'decision: three format additions',
  '5gygyT 2026-12-25T04:22': 'decision: rename to entrants, PF2e host, asks about the licence',
  '5gygyT 2026-12-25T04:26': 'decision: Pathfinder under ORC',
  '5gygyT 2026-12-25T07:31': 'chore: resumes the orchestrator after a usage limit',
  '5gygyT 2026-12-26T04:13': 'decision: Bloodied only',
  '5gygyT 2026-12-26T04:25': 'decision: new scope, a design for optional mechanics',
  '5gygyT 2026-12-26T10:19': 'correction: drops a promise the plan inherited from the spec (v2.1.0 only adds) and never asked about',
  '5gygyT 2026-12-26T10:20': 'decision: v3.0.0, and a research session on what compatibility cost',
  '5gygyT 2026-12-26T20:20': 'decision: a rider falls off a mount that shrinks',
  '5gygyT 2026-12-27T08:26': 'chore: reports the merge and asks for the owner list as an issue',
  'QCWuHU 2026-12-24T22:45:04': 'decision: the same bundle limit, asked a second time by a worker',
  'QCWuHU 2026-12-24T22:45:23': 'correction: interrupts the worker acting on it',
  'QCWuHU 2026-12-24T22:45:31': 'correction: the limit was already raised in PR 274',
  'QCWuHU 2026-12-24T22:45:49': 'correction: discard the duplicate changes',
  'XdXe4A 2026-12-25T07:31': 'chore: resumes a worker after a usage limit',
  'McNJsH 2026-12-25T07:31': 'chore: resumes a worker after a usage limit',
  '9GQXYc 2026-12-26T06:45': 'decision: design interview, optional mechanics',
  '9GQXYc 2026-12-26T07:13': 'decision: design interview, optional mechanics',
  '9GQXYc 2026-12-26T07:14': 'decision: design interview, optional mechanics',
  '9GQXYc 2026-12-26T07:17': 'decision: it comes after v2.1.0',
};
const rows = readCsv('owner_messages.csv');
const cols = Object.keys(rows[0]);
const cell = (v) => (/[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
let filled = 0;
const out = [cols.join(',')];
for (const r of rows) {
  const key = Object.keys(judged).filter((k) => (r.short + ' ' + r.time).startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (key) { r.class = judged[key]; filled++; }
  out.push(cols.map((c) => cell(r[c] ?? '')).join(','));
}
writeFileSync(join(LEDGER, 'owner_messages-judged.csv'), out.join('\n') + '\n');
const tally = {}; for (const r of rows) { const k = (r.class || 'unjudged').split(':')[0]; tally[k] = (tally[k] || 0) + 1; }
console.log('rows', rows.length, 'filled', filled, tally);
