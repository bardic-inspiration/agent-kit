// Reader B: the critical path as it ran. From the task that closed last, step back to the blocker that closed last, until none.
import { table, t, hrs, LEDGER, S } from './reader-b-lib.mjs';
import { readFileSync } from 'node:fs';
const tt = table('tasks-timing.csv', S + '/work/b'); const by = new Map(tt.map(x => [x.number, x]));
const flow = JSON.parse(readFileSync(LEDGER + '/flow.json', 'utf8'));
const tasks = table('tasks.csv'); const closed = new Map(tasks.map(x => [x.number, x.closed_at]));
const edgesTo = n => flow.as_it_stands.edges.filter(e => String(e.to) === n);
const plan = tt.filter(x => x.in_plan === 'true' && x.closed_at);
plan.sort((a, b) => b.closed_at.localeCompare(a.closed_at));
let cur = process.argv[2] || plan[0].number; const seen = new Set();
console.log('issue | type lane | ready | started | first PR | landed/closed | sessions | wait h | run h | critical blocker (edge added at) | title');
while (cur && !seen.has(cur)) {
  seen.add(cur); const x = by.get(cur); if (!x) { console.log(cur, '(not in table)', closed.get(cur)); break; }
  const es = edgesTo(cur).map(e => ({ from: String(e.from), added: e.added_at, closed: closed.get(String(e.from)) || '' })).filter(e => e.closed);
  // only blockers whose edge existed before this task started count as having held it
  const held = es.filter(e => !x.started_at || e.added < x.started_at);
  held.sort((a, b) => b.closed.localeCompare(a.closed));
  const cb = held[0];
  console.log(['#' + cur, x.type + ' ' + x.lane, x.ready_at.slice(5, 16), x.started_at.slice(5, 16), x.first_pr_opened_at.slice(5, 16), (x.closed_at || '').slice(5, 16), x.sessions_started, x.wait_ready_to_start_h, x.start_to_landed_h, cb ? '#' + cb.from + ' closed ' + cb.closed.slice(5, 16) + ' (edge ' + cb.added.slice(5, 16) + ')' : '-', x.title.slice(0, 50)].join(' | '));
  cur = cb?.from;
}
