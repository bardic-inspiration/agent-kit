// Reader B: for each PR into the integration branch: open -> first green -> merged; and the kit gate/advance lines.
import { table, num, t, hrs } from './reader-b-lib.mjs';
const P = table('prs.csv').filter(p => p.base_ref.startsWith('integration'));
const merged = P.filter(p => p.merged === 'true');
const q = (arr, p) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) * p)] : NaN; };
const mins = ms => Math.round(ms / 6e4);
const og = merged.filter(p => p.first_green_at).map(p => mins(t(p.first_green_at) - t(p.created_at)));
const gm = merged.filter(p => p.first_green_at).map(p => mins(t(p.merged_at) - t(p.first_green_at)));
const om = merged.map(p => mins(t(p.merged_at) - t(p.created_at)));
const bm = merged.filter(p => p.branch_created_at).map(p => mins(t(p.merged_at) - t(p.branch_created_at)));
const stat = (n, a) => console.log(n, 'n', a.length, 'median', q(a, .5), 'p75', q(a, .75), 'p90', q(a, .9), 'max', q(a, 1), 'sum_h', (a.reduce((x, y) => x + y, 0) / 60).toFixed(1));
stat('open -> first green (min)', og); stat('first green -> merged (min)', gm); stat('open -> merged (min)', om); stat('branch created -> merged (min)', bm);
console.log('merged with no first green recorded:', merged.filter(p => !p.first_green_at).map(p => '#' + p.number).join(' '));
// by period of merge
const per = {};
for (const p of merged) { const d = new Date(t(p.merged_at)); const k = p.merged_at.slice(5, 10) + ' ' + String(Math.floor(d.getUTCHours() / 6) * 6).padStart(2, '0') + 'h'; per[k] = per[k] || { n: 0, gm: [], im: 0, imc: 0, fail: 0 }; per[k].n++; if (p.first_green_at) per[k].gm.push(mins(t(p.merged_at) - t(p.first_green_at))); per[k].im += num(p.integration_merges_first_here); per[k].imc += num(p.integration_merges_conflicted); per[k].fail += num(p.failed_workflow_runs); }
console.log('period | merged | median green->merged min | base merges first pushed here | failed workflow runs');
for (const [k, v] of Object.entries(per).sort()) console.log(k, '|', v.n, '|', q(v.gm, .5), '|', v.im, '|', v.fail);
console.log('PRs: gate_failed_comments total', P.reduce((a, p) => a + num(p.gate_failed_comments), 0), '| failed workflow runs', P.reduce((a, p) => a + num(p.failed_workflow_runs), 0), 'of', P.reduce((a, p) => a + num(p.workflow_runs), 0), '| PRs with any base merge first pushed there', P.filter(p => num(p.integration_merges_first_here) > 0).length, 'of', P.length, '| base merges first pushed to PR branches', P.reduce((a, p) => a + num(p.integration_merges_first_here), 0));
const slow = merged.filter(p => p.first_green_at).map(p => ({ n: p.number, m: mins(t(p.merged_at) - t(p.first_green_at)), title: p.title.slice(0, 50), merged: p.merged_at.slice(5, 16) })).sort((a, b) => b.m - a.m).slice(0, 12);
console.log('slowest green -> merged:'); for (const s of slow) console.log('  #' + s.n, s.m + ' min', s.merged, s.title);
