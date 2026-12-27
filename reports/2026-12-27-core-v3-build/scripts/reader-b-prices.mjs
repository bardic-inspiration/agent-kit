// Reader B: infer $/Mtok per model from single-model turns (least squares on input, cache_read, cache_write, output), then split spend by token type.
import { table, num } from './reader-b-lib.mjs';
const turns = table('turns.csv');
const by = new Map();
for (const r of turns) { const m = r.models.trim(); if (!m || m.includes(' ') || m.includes(';')) continue; if (!num(r.cost_usd)) continue; (by.get(m) || by.set(m, []).get(m)).push([num(r.input), num(r.cache_read), num(r.cache_write), num(r.output), num(r.cost_usd)]); }
function solve(A, b) { const n = A.length; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; }
for (const [m, rows] of by) {
  const A = Array.from({ length: 4 }, () => Array(4).fill(0)); const b = Array(4).fill(0);
  for (const r of rows) for (let i = 0; i < 4; i++) { b[i] += r[i] * r[4] / 1e6; for (let j = 0; j < 4; j++) A[i][j] += r[i] * r[j] / 1e12; }
  const x = solve(A, b);
  let err = 0, tot = 0; for (const r of rows) { const p = (r[0] * x[0] + r[1] * x[1] + r[2] * x[2] + r[3] * x[3]) / 1e6; err += Math.abs(p - r[4]); tot += r[4]; }
  console.log(m, 'turns', rows.length, '$/Mtok in,cr,cw,out =', x.map(v => v.toFixed(3)).join(', '), 'abs err share', (err / tot).toFixed(4));
}
console.log([...new Set(turns.map(r => r.models))].slice(0, 20));
