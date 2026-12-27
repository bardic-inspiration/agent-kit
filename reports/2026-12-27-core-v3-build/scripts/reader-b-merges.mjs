// Reader B: merges of the integration branch into task branches, conflicts on replay, and where the conflicts were.
import { table, num, t } from './reader-b-lib.mjs';
const M = table('merges.csv').filter(m => m.is_final_merge !== 'true');
const integ = M.filter(m => m.merges_integration === 'true');
const other = M.filter(m => m.merges_integration !== 'true');
const cnt = (rows, f) => { const c = {}; for (const r of rows) { const k = f(r); c[k] = (c[k] || 0) + 1; } return c; };
console.log('merge commits', M.length, '| of the integration branch into a branch:', integ.length, 'conflicted on replay:', integ.filter(m => m.replay === 'conflict').length, '| other merges (branch into branch):', other.length, 'conflicted:', other.filter(m => m.replay === 'conflict').length);
console.log('clean replays whose tree differs from the commit (hand edits in a clean merge):', M.filter(m => m.replay === 'clean' && m.same_as_replay === 'false').length);
const where = {}; const whereOnly = {};
for (const m of M.filter(m => m.replay === 'conflict')) { const ws = m.conflict_where.split(/; ?| (?=[a-z])/).map(x => x.trim()).filter(Boolean); for (const w of ws) { const k = w.replace(/\s*x?\d+$/, ''); where[k] = (where[k] || 0) + 1; } const key = [...new Set(ws.map(w => w.replace(/\s*x?\d+$/, '').split('/')[0]))].sort().join('+'); whereOnly[key] = (whereOnly[key] || 0) + 1; }
console.log('conflict_where sample:', M.filter(m => m.replay === 'conflict').slice(0, 5).map(m => m.conflict_files + ' :: ' + m.conflict_where).join(' || '));
console.log('conflicted merges by top folders touched:', Object.entries(whereOnly).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => v + ' ' + k).join(' | '));
// by 6-hour period
const per = {}; for (const m of integ) { const d = new Date(t(m.committed_at)); const k = m.committed_at.slice(5, 10) + ' ' + String(Math.floor(d.getUTCHours() / 6) * 6).padStart(2, '0') + 'h'; per[k] = per[k] || { n: 0, c: 0 }; per[k].n++; if (m.replay === 'conflict') per[k].c++; }
console.log('integration merges by 6h period (all/conflicted):', Object.entries(per).sort().map(([k, v]) => `${k}: ${v.n}/${v.c}`).join(' | '));
// by branch first pushed to
const br = {}; for (const m of integ) { const k = m.first_pushed_to || '(none)'; br[k] = br[k] || { n: 0, c: 0, files: 0 }; br[k].n++; if (m.replay === 'conflict') { br[k].c++; br[k].files += num(m.conflict_files); } }
const top = Object.entries(br).sort((a, b) => b[1].c - a[1].c);
console.log('branches with integration merges:', top.length, '| with a conflicted one:', top.filter(x => x[1].c).length);
for (const [k, v] of top.slice(0, 25)) console.log('  ', k, v.n + '/' + v.c, 'files', v.files);
console.log('conflict files total', M.filter(m => m.replay === 'conflict').reduce((a, m) => a + num(m.conflict_files), 0));
