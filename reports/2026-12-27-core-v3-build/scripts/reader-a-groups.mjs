#!/usr/bin/env node
// Reader A: tokens, cost and wall time of the review stages and of the fix work each one caused.
//   node reader-a-groups.mjs            prints one line per group and per session
// Reads ../ledger/sessions.csv. Groups are fixed lists of session short ids (last six characters),
// chosen by title: each review's reviewers, and the sessions whose title or prompt says they mend
// what that review found. Cost is result_cost_usd (the last result's running total), else platform_cost_usd.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const L = fileURLToPath(new URL('../ledger/', import.meta.url));
function parse(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c; }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const h = rows.shift(); return rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const sessions = parse(readFileSync(L + 'sessions.csv', 'utf8'));
const by = Object.fromEntries(sessions.map((s) => [s.short, s]));
export const GROUPS = {
  'review 203 round 1': ['5z4ntv'], 'fix 203 round 1 (PR 290)': ['GPU3NJ'],
  'review 203 round 2': ['EiRMmD'], 'fix 203 round 2 (PR 292)': ['WX6psP'],
  'review 232 (three sessions)': ['75kySs', '61s8vh', 'LdtDGM'],
  'fix 232: hooks and faults #350-#356, #363-#366': ['JhybBx', 'n3jVTu', '72WETz', 'fhXJjM', 'Jd2BCB', 'uPWrHe', 'UGgMSu', 'Tq1WC9', 'soeytp', 'ncJS4E', 'DT8BLP', 'Rj23N1', 'DPyF8Q', 'SUE6S8'],
  'docs audit #251 (PR 440 worker)': ['s5ZhRv'],
  'fix docs audit #432-#439 (carried in PR 440)': ['ZohyN9', '3UMf3Q'],
  'review 252 half A': ['YoAj7c'], 'review 252 half B': ['hZy3gR'],
  'fix 252: review mends 1-10 and b,c,d (PR 465)': ['KPpt65', 'nKGE1c', 'MFHCCV', 'KrHyX4', 'eqASX5', 'jMEKLg', 'TP15mZ', 'dPUQHn', 'NYuVnT', 'baeGrM', 'TbyAzR', '1fUR9p', 'j9LNMR', 'WC9xhb', '38bBRM', 'LBfzKv', 'SWAMb7', 'zLrTpY', 'x5N3jT', 'iCGQCG', 'cujv94', 'FW2BW1', 'bG5T1V', 'XVF9JB'],
  'gather the mends (PR 465)': ['6d5KSu', 'MJ4sGo'],
  'fix 252: #457 computer players (PR 467)': ['Ze13VS', 'HVN3uU', 'H8xpWy', 'xcBYLg'],
  'second look (reviewer)': ['yAyNxW'],
  'fix after second look: Review (3), (3b) (PR 469)': ['zJco23', 'SW4VXA'],
};
const num = (v) => Number(v) || 0;
const cost = (s) => num(s.result_cost_usd) || num(s.platform_cost_usd);
let all = { n: 0, cost: 0, out: 0, cr: 0, cw: 0, wall: 0 };
const seen = new Set();
for (const [name, ids] of Object.entries(GROUPS)) {
  const t = { n: 0, cost: 0, out: 0, cr: 0, cw: 0, wall: 0, active: 0 };
  for (const id of ids) { const s = by[id]; if (!s) { console.log('MISSING', id); continue; }
    if (seen.has(id)) console.log('DUPLICATE', id); seen.add(id);
    t.n++; t.cost += cost(s); t.out += num(s.best_output); t.cr += num(s.best_cache_read); t.cw += num(s.best_cache_write); t.wall += num(s.wall_seconds); t.active += num(s.active_seconds);
    if (process.argv.includes('--sessions')) console.log(`    ${id} ${s.role} ${s.configured_model} $${cost(s).toFixed(2)} out=${s.best_output} cacheRead=${s.best_cache_read} peak=${s.peak_context} ${s.created_at}..${s.last_event} ${s.ended} | ${s.title}`);
  }
  for (const k of Object.keys(all)) all[k] += t[k] ?? 0;
  console.log(`${name}: sessions=${t.n} cost=$${t.cost.toFixed(2)} output=${t.out} cache_read=${t.cr} cache_write=${t.cw} active_h=${(t.active / 3600).toFixed(1)}`);
}
const total = sessions.reduce((a, s) => a + cost(s), 0);
console.log(`ALL GROUPS: sessions=${all.n} cost=$${all.cost.toFixed(2)} of build total $${total.toFixed(2)} (${(100 * all.cost / total).toFixed(1)}%)`);
