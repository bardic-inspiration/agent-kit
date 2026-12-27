// Reader B: child sessions at work per wall-clock hour (sum of turn time), sessions started, PRs merged, base merges, conflicted.
import { table, num, t } from './reader-b-lib.mjs';
const turns = table('turns.csv').filter(r => r.role !== 'orchestrator');
const ss = table('sessions.csv').filter(s => s.role !== 'orchestrator');
const prs = table('prs.csv').filter(p => p.base_ref.startsWith('integration'));
const M = table('merges.csv').filter(m => m.merges_integration === 'true');
const T0 = t('2026-12-24T20:00:00Z'), T1 = t('2026-12-27T04:00:00Z'); const H = 36e5;
const n = Math.ceil((T1 - T0) / H); const act = Array(n).fill(0), started = Array(n).fill(0), mergedN = Array(n).fill(0), bm = Array(n).fill(0), bmc = Array(n).fill(0), peak = Array(n).fill(0);
for (const r of turns) { let a = t(r.start), b = t(r.end); if (isNaN(a) || isNaN(b)) continue; for (let i = Math.max(0, Math.floor((a - T0) / H)); i < n && T0 + i * H < b; i++) act[i] += Math.max(0, Math.min(b, T0 + (i + 1) * H) - Math.max(a, T0 + i * H)) / H; }
for (const s of ss) { const i = Math.floor((t(s.created_at) - T0) / H); if (i >= 0 && i < n) started[i]++; }
for (const p of prs) if (p.merged === 'true') { const i = Math.floor((t(p.merged_at) - T0) / H); if (i >= 0 && i < n) mergedN[i]++; }
for (const m of M) { const i = Math.floor((t(m.committed_at) - T0) / H); if (i >= 0 && i < n) { bm[i]++; if (m.replay === 'conflict') bmc[i]++; } }
// peak simultaneous turns per hour (sample each minute)
for (let i = 0; i < n; i++) { let pk = 0; for (let m = 0; m < 60; m += 2) { const x = T0 + i * H + m * 6e4; let c = 0; for (const r of turns) if (t(r.start) <= x && t(r.end) > x) c++; pk = Math.max(pk, c); } peak[i] = pk; }
console.log('hour(UTC) | child session-hours at work | peak turns at once | sessions started | PRs merged | base merges (conflicted)');
let tot = 0;
for (let i = 0; i < n; i++) { tot += act[i]; console.log(new Date(T0 + i * H).toISOString().slice(5, 13) + 'h', '|', act[i].toFixed(1).padStart(4), '#'.repeat(Math.round(act[i] * 2)).padEnd(24), '|', String(peak[i]).padStart(2), '|', String(started[i]).padStart(2), '|', String(mergedN[i]).padStart(2), '|', bm[i] + (bmc[i] ? ' (' + bmc[i] + ')' : '')); }
console.log('total child session-hours at work', tot.toFixed(1), '| wall hours 2026-12-24T20:39 to 2026-12-27T03:21 =', ((t('2026-12-27T03:21:41Z') - t('2026-12-24T20:39:32Z')) / H).toFixed(1));
const idleHours = act.filter((a, i) => a < 0.05 && T0 + i * H > t('2026-12-24T20:39:32Z') && T0 + i * H < t('2026-12-27T01:16:00Z')).length; console.log('hours with under 3 minutes of child work, before the final PR opened:', idleHours);
