// Reader B: apportion each session's measured cost to its conflicted-merge windows by the share of its main-thread context-sum that fell inside them.
import { table, num, t, S } from './reader-b-lib.mjs';
const W = table('repair-windows.csv', S + '/work/b'); const calls = table('calls.csv', S + '/big').filter(c => c.agent === 'main'); const ss = table('sessions.csv');
const cost = new Map(ss.map(s => [s.short, Math.max(num(s.result_cost_usd), num(s.platform_cost_usd), num(s.turns_cost_usd))]));
const by = new Map(); for (const c of calls) { if (!by.has(c.short)) by.set(c.short, []); by.get(c.short).push(c); }
function share(rows, cap) { let inside = 0, secs = 0; const per = new Map();
  for (const w of rows) { const a = t(w.start), b = Math.min(t(w.end), cap ? a + cap * 1000 : Infinity); secs += (b - a) / 1000; const cs = by.get(w.session) || []; let tot = 0, inn = 0; for (const c of cs) { const x = t(c.time); tot += num(c.context); if (x >= a && x <= b) inn += num(c.context); } per.set(w.session, (per.get(w.session) || 0) + (tot ? inn / tot : 0)); }
  for (const [k, v] of per) inside += Math.min(v, 1) * (cost.get(k) || 0); return { cost: inside, hours: secs / 3600 }; }
for (const [name, f] of [['conflicted', w => w.conflicted === 'true'], ['clean', w => w.conflicted !== 'true']]) for (const cap of [0, 1800]) { const r = share(W.filter(f), cap); console.log(name, cap ? 'capped at 30 min each' : 'uncapped', '| hours', r.hours.toFixed(1), '| share of session cost $', r.cost.toFixed(0)); }
