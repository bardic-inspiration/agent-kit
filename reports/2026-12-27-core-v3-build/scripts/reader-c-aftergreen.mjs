// Reader C: what each session that opened a PR did after that PR first went green ("a session ends when its PR is green").
// Reads sessions.csv, prs.csv, turns.csv.
import { readCsv, num, median, quantile } from './reader-c-lib.mjs';
const sessions = readCsv('sessions.csv'), prs = Object.fromEntries(readCsv('prs.csv').map((p) => [p.number, p])), turns = readCsv('turns.csv');
const rows = [];
for (const s of sessions) {
  const opened = (s.prs_opened || '').split(/[ ;,]+/).filter((n) => prs[n]);
  if (!opened.length || s.role === 'orchestrator') continue;
  const first = opened.map((n) => prs[n]).sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
  if (!first.first_green_at) { rows.push({ s, pr: first, never: true }); continue; }
  const mine = turns.filter((t) => t.session_id === s.session_id);
  const after = mine.filter((t) => (t.started_at || t.start || t.time) > first.first_green_at);
  rows.push({ s, pr: first, turnsAfter: after.length, cacheAfter: after.reduce((a, t) => a + num(t.cache_read), 0), outAfter: after.reduce((a, t) => a + num(t.output), 0), wokeBy: after.map((t) => t.woke_by || t.wake || t.trigger || '').join('|'), minsAfter: (Date.parse(s.last_event) - Date.parse(first.first_green_at)) / 60000 });
}
const withGreen = rows.filter((r) => !r.never);
console.log('sessions that opened a PR:', rows.length, '| PR never green:', rows.filter((r) => r.never).length);
console.log('with turns that started after first green:', withGreen.filter((r) => r.turnsAfter > 0).length, 'of', withGreen.length);
const t = withGreen.filter((r) => r.turnsAfter > 0);
console.log('turns after green: sum', t.reduce((a, r) => a + r.turnsAfter, 0), 'median', median(t.map((r) => r.turnsAfter)), '| cache read in them (M):', (t.reduce((a, r) => a + r.cacheAfter, 0) / 1e6).toFixed(1), '| output (k):', (t.reduce((a, r) => a + r.outAfter, 0) / 1e3).toFixed(0));
const kinds = {}; for (const r of t) for (const w of r.wokeBy.split('|')) kinds[w] = (kinds[w] || 0) + 1; console.log('woken by:', kinds);
if (process.argv[2] === 'list') for (const r of t.sort((a, b) => b.cacheAfter - a.cacheAfter).slice(0, 25)) console.log(r.s.short, 'PR', r.pr.number, 'green', r.pr.first_green_at.slice(5, 16), 'merged', (r.pr.merged_at || 'no').slice(5, 16), 'turns after', r.turnsAfter, 'cacheM', (r.cacheAfter / 1e6).toFixed(1), r.wokeBy.slice(0, 80), '|', r.s.ended);
