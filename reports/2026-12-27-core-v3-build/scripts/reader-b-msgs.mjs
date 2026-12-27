// Reader B: what each orchestrator message did to the session it reached. Joins messages.csv (arrival) to turns.csv (did that turn change anything).
import { table, num, t, S, toCsv } from './reader-b-lib.mjs';
import { writeFileSync } from 'node:fs';
const M = table('messages.csv').filter(m => m.origin_detail === 'orchestrator');
const T = table('turns.csv'); const tk = new Map(T.map(r => [r.session_id + '|' + r.turn, r]));
const c = {}; const rows = [];
for (const m of M) {
  const r = tk.get(m.session_id + '|' + m.turn); const sub = r ? num(r.substantive_calls) : -1;
  const k = m.arrived + (r ? (sub > 0 ? ' / turn did work' : ' / quiet turn') : ' / no turn');
  c[k] = c[k] || { n: 0, cost: 0 }; c[k].n++; if (r && m.arrived === 'woke') c[k].cost += num(r.cost_usd);
  rows.push({ time: m.time, to: m.short, turn: m.turn, arrived: m.arrived, substantive_calls: sub, turn_cost: r ? r.cost_usd : '', after_last_substantive: r ? r.after_last_substantive : '', sent_tool_use_id: m.sent_tool_use_id, excerpt: m.excerpt.slice(0, 160), closing: r ? r.closing_excerpt.slice(0, 160) : '' });
}
writeFileSync(S + '/work/b/orch-messages-effect.csv', toCsv(rows));
for (const [k, v] of Object.entries(c)) console.log(v.n, k, v.cost ? '$' + v.cost.toFixed(2) : '');
const quiet = rows.filter(r => r.arrived === 'woke' && r.substantive_calls === 0);
console.log('--- messages that woke a turn with no substantive call (' + quiet.length + '):');
for (const r of quiet) console.log([r.time.slice(5, 16), r.to, 't' + r.turn, '$' + r.turn_cost, '|', r.excerpt.replace(/^From the (plan #182 )?orchestrator[,:]? ?/, '').slice(0, 95), '=>', r.closing.slice(0, 110)].join(' '));
