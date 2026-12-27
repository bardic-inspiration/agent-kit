// Reader B: shared helpers for counting scripts. Reads ledger CSVs (RFC 4180).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
export const HERE = dirname(fileURLToPath(import.meta.url));
export const LEDGER = join(HERE, '..', 'ledger');
export const S = process.env.SCRATCH || '/tmp/claude-0/s/823107305685/scratchpad';
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c === '\r') { /* skip */ }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift();
  return rows.filter(r => r.length > 1 || r[0] !== '').map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
export const table = (name, dir = LEDGER) => parseCsv(readFileSync(join(dir, name), 'utf8'));
export const num = v => (v === '' || v == null ? 0 : Number(v));
export const t = v => (v ? Date.parse(v) : NaN);
export const hrs = ms => Math.round(ms / 36e3) / 100;
export function toCsv(rows, head) {
  head = head || Object.keys(rows[0]);
  const esc = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [head.join(','), ...rows.map(r => head.map(h => esc(r[h])).join(','))].join('\n') + '\n';
}
// mulberry32 seeded generator, seed 472 by default
export function rng(seed = 472) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
export function sample(arr, n, seed = 472) { const r = rng(seed); const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }
