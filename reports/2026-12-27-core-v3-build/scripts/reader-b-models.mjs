// Reader B, criterion 9, last bullet: models on similar tasks, with the faults traced back to each.
// Join: ledger/faults-judged.csv (Reader A) `introduced_by_pr` -> PR -> the sessions that built the PR -> model.
//   A PR's sessions: those that created it (session_writes.csv pr_created) and those whose title names an issue it closes.
//   A batch PR (prs.csv is_batch) is "mixed": its sessions are those of the PRs it carried.
//   A PR's model: the model and effort that hold 90% or more of its sessions' cost, else "mixed".
//   A fault that names k PRs gives 1/k of itself, and of the fix cost Reader A wrote beside it, to each.
// Usage: node reader-b-models.mjs [--prs] [--lanes]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { table, num, LEDGER } from './reader-b-lib.mjs';

const sessions = table('sessions.csv');
const cost = (s) => Math.max(num(s.result_cost_usd), num(s.platform_cost_usd), num(s.turns_cost_usd));
const mod = (s) => (s.configured_model || '').replace('claude-', '').replace(/-\d.*$/, '') + ' ' + (s.effort || '?');
const issuesOf = (s) => (s.issues_title || '').split(/[;, ]+/).filter(Boolean).map((x) => x.replace('#', ''));
const prs = table('prs.csv');
const prBy = new Map(prs.map((p) => [p.number, p]));
const flow = JSON.parse(readFileSync(join(LEDGER, 'flow.json'), 'utf8'));
const nodes = flow.as_it_stands.nodes || flow.as_it_stands.sessions || flow.as_it_stands;
const nodeBy = new Map();
for (const n of Array.isArray(nodes) ? nodes : Object.entries(nodes).map(([k, v]) => ({ number: k, ...v }))) nodeBy.set(String(n.number ?? n.issue ?? n.id), n);
const sBy = new Map(sessions.map((s) => [s.short, s]));
const created = new Map();
for (const w of table('session_writes.csv')) if (w.kind === 'pr_created' && w.target) (created.get(w.target) || created.set(w.target, new Set()).get(w.target)).add(w.short);
const closesOf = (p) => (p.closes || '').split(/[;, ]+/).filter(Boolean).map((x) => x.replace('#', ''));

function sessionsOfPr(number, seen = new Set()) {
  const p = prBy.get(number);
  if (!p || seen.has(number)) return [];
  seen.add(number);
  if (p.is_batch === 'true') return (p.carried_prs || '').split(/[;, ]+/).filter(Boolean).flatMap((n) => sessionsOfPr(n, seen));
  const out = new Set([...(created.get(number) || [])].filter((x) => sBy.get(x)?.role !== 'orchestrator'));
  // only the issues the PR closes that are plan tasks or its own; a fix PR that closes a late issue is its own work
  const closes = closesOf(p);
  for (const s of sessions) if (s.role !== 'orchestrator' && s.role !== 'reviewer' && issuesOf(s).length && closes.includes(issuesOf(s)[0])) out.add(s.short);
  return [...out];
}
const prInfo = new Map();
for (const p of prs) {
  if (p.merged !== 'true' || !/^integration\//.test(p.base_ref)) continue;
  const ss = [...new Set(sessionsOfPr(p.number))].map((x) => sBy.get(x)).filter(Boolean);
  const byModel = {};
  let total = 0;
  for (const s of ss) { byModel[mod(s)] = (byModel[mod(s)] || 0) + cost(s); total += cost(s); }
  const top = Object.entries(byModel).sort((a, b) => b[1] - a[1])[0];
  const model = p.is_batch === 'true' ? 'batch (mixed)' : !top ? 'no session found' : top[1] / total >= 0.9 ? top[0] : 'mixed';
  const first = closesOf(p)[0];
  const node = nodeBy.get(first);
  prInfo.set(p.number, { number: p.number, title: p.title, model, byModel, cost: total, sessions: ss.length, additions: num(p.additions), lane: node?.lane || (p.is_batch === 'true' ? 'batch' : 'outside the flow'), type: node?.type || '', closes: closesOf(p), faults: 0, severe: 0, moderate: 0, minor: 0, fix: 0, faultIds: [] });
}
const faults = table('faults-judged.csv').filter((f) => f.introduced_by_pr);
let traced = 0, untraced = [];
for (const f of faults) {
  const ids = [...f.introduced_by_pr.matchAll(/#(\d+)/g)].map((m) => m[1]).filter((n) => prInfo.has(n));
  if (!ids.length) { untraced.push('#' + f.number + ' (' + f.introduced_by_pr.slice(0, 40) + ')'); continue; }
  traced++;
  const fix = [...f.fix_cost.matchAll(/\$([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0);
  for (const id of ids) { const p = prInfo.get(id); p.faults += 1 / ids.length; if (f.severity) p[f.severity] += 1 / ids.length; p.fix += fix / ids.length; p.faultIds.push(f.number); }
}
const rows = [...prInfo.values()];
const f1 = (x) => x.toFixed(1);
console.log('PRs merged into the integration branch:', rows.length, '| fault rows with a PR named:', faults.length, '| traced to a merged PR here:', traced);
console.log('not traced to a PR of the build:', untraced.join(', '));
const agg = (key, filter = () => true) => {
  const g = {};
  for (const r of rows.filter(filter)) { const k = key(r); const a = g[k] || (g[k] = { prs: 0, cost: 0, add: 0, faults: 0, severe: 0, moderate: 0, minor: 0, fix: 0 }); a.prs++; a.cost += r.cost; a.add += r.additions; a.faults += r.faults; a.severe += r.severe; a.moderate += r.moderate; a.minor += r.minor; a.fix += r.fix; }
  return Object.entries(g).sort((a, b) => b[1].cost - a[1].cost);
};
const show = (title, list) => {
  console.log('\n' + title);
  console.log('  PRs | build $ | lines added | faults (severe/moderate/minor) | fix $ named | build+fix $ | faults per $100 built | faults per 10k lines | $ built per 1k lines');
  for (const [k, a] of list) console.log(' ', k.padEnd(34), String(a.prs).padStart(3), '|', f1(a.cost).padStart(7), '|', String(a.add).padStart(7), '|', f1(a.faults).padStart(5), '(' + f1(a.severe) + '/' + f1(a.moderate) + '/' + f1(a.minor) + ')', '|', f1(a.fix).padStart(6), '|', f1(a.cost + a.fix).padStart(7), '|', a.cost ? f1(100 * a.faults / a.cost) : '-', '|', a.add ? f1(10000 * a.faults / a.add) : '-', '|', a.add ? f1(1000 * a.cost / a.add) : '-');
};
show('By model of the PR that brought the fault in', agg((r) => r.model));
show('By lane and model', agg((r) => r.lane + ' / ' + r.model));
show('Flow build tasks only (no batch, no PR outside the flow)', agg((r) => r.model, (r) => r.lane !== 'outside the flow' && r.lane !== 'batch' && !/batch/.test(r.model)));
show('Format lane', agg((r) => r.model, (r) => r.lane === 'format'));
show('What review #232 asked for: the hooks and fixes lanes', agg((r) => r.lane.replace(/^5e (hooks|fixes).*/, '5e $1') + ' / ' + r.model, (r) => /^5e (hooks|fixes)/.test(r.lane)));
if (process.argv.includes('--prs')) {
  console.log('\nEach PR');
  for (const r of rows.sort((a, b) => a.number - b.number)) console.log(' #' + r.number, r.model.padEnd(16), (r.lane || '').padEnd(18), 'sess', r.sessions, '$' + f1(r.cost), '+' + r.additions, 'faults', f1(r.faults), 'fix $' + f1(r.fix), '|', r.title.slice(0, 44), '|', r.faultIds.join(' '));
}
if (process.argv.includes('--lanes')) {
  console.log('\nWhich model the flow gave each lane (nodes of the flow as it stands)');
  const g = {};
  for (const n of nodeBy.values()) { const k = (n.lane || '?') + ' | ' + (n.type || '?') + ' | ' + (n.model || 'default') + ' ' + (n.effort || ''); g[k] = (g[k] || 0) + 1; }
  for (const [k, v] of Object.entries(g).sort()) console.log(' ', String(v).padStart(3), k);
}
