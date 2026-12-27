// Reader B: token totals by role, model, effort, lane and task type. Measured from sessions.csv (best_* = largest of four sources; cost = result_cost_usd, else platform).
import { table, num, LEDGER } from './reader-b-lib.mjs';
import { readFileSync } from 'node:fs';
const ss = table('sessions.csv');
const flow = JSON.parse(readFileSync(LEDGER + '/flow.json', 'utf8'));
const node = new Map(flow.as_it_stands.nodes.map(n => [String(n.issue), n]));
const cost = s => Math.max(num(s.result_cost_usd), num(s.platform_cost_usd), num(s.turns_cost_usd));
const firstIssue = s => (s.issues_title.split(' ')[0] || s.issues_prompt.split(' ')[0] || '');
function agg(keyf, rows = ss) {
  const m = new Map();
  for (const s of rows) {
    const k = keyf(s); const a = m.get(k) || { k, n: 0, input: 0, cr: 0, cw: 0, out: 0, cost: 0, wall: 0, active: 0, peak: [] };
    a.n++; a.input += num(s.best_input); a.cr += num(s.best_cache_read); a.cw += num(s.best_cache_write); a.out += num(s.best_output); a.cost += cost(s); a.wall += num(s.wall_seconds); a.active += num(s.active_seconds); a.peak.push(num(s.peak_context));
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}
const M = x => (x / 1e6).toFixed(1) + 'M';
function show(title, rows) {
  console.log('\n## ' + title);
  console.log('key | n | input | cache_read | cache_write | output | cost$ | cost% | active_h | median_peak');
  const tot = rows.reduce((a, r) => a + r.cost, 0);
  for (const r of rows) { r.peak.sort((a, b) => a - b); console.log([r.k, r.n, M(r.input), M(r.cr), M(r.cw), M(r.out), r.cost.toFixed(0), (100 * r.cost / tot).toFixed(1), (r.active / 3600).toFixed(1), Math.round(r.peak[Math.floor(r.peak.length / 2)] / 1000) + 'k'].join(' | ')); }
  console.log('TOTAL cost', tot.toFixed(0));
}
show('by role', agg(s => s.role));
show('by configured model+effort', agg(s => s.configured_model + ' ' + s.effort));
show('by role and model', agg(s => s.role + ' / ' + s.configured_model + ' ' + s.effort));
show('by lane (first issue in title, else prompt; lane from flow block)', agg(s => s.role === 'orchestrator' ? '(orchestrator)' : (node.get(firstIssue(s))?.lane || '(issue not in flow: ' + (firstIssue(s) ? 'added issue' : 'no issue') + ')')));
show('by flow type of the first issue', agg(s => s.role === 'orchestrator' ? '(orchestrator)' : (node.get(firstIssue(s))?.type || '(not in flow)')));
show('by how it ended', agg(s => s.ended));
// cached read share of spend, priced: need per-model prices; report token shares instead
const tot = agg(() => 'all')[0];
console.log('\nall:', JSON.stringify({ n: tot.n, input: tot.input, cache_read: tot.cr, cache_write: tot.cw, output: tot.out, cost: tot.cost.toFixed(2) }));
