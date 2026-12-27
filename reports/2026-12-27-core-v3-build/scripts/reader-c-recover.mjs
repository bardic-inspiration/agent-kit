// Reader C: what a session that continues another spent before its first change to the checkout: calls, minutes, and tokens by type.
// A call is counted once (by msg_id). argv: <flat>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv, num, median, quantile } from './reader-c-lib.mjs';
const FLAT = process.argv[2];
const sessions = readCsv('sessions.csv').filter((s) => s.role !== 'orchestrator');
const rows = [];
for (const s of sessions) {
  const f = join(FLAT, s.session_id + '.jsonl'); if (!existsSync(f)) continue;
  const seen = new Set(); let t0 = null, done = false, calls = 0, read = 0, write = 0, ctx = 0, min = NaN, total = { calls: 0, read: 0, write: 0 };
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue; let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.kind !== 'assistant') continue; t0 ||= e.t;
    const fresh = e.msg_id && !seen.has(e.msg_id); if (fresh) seen.add(e.msg_id);
    if (fresh) { total.calls++; total.read += e.usage?.read || 0; total.write += e.usage?.write || 0; }
    if (!done) {
      if (fresh) { calls++; read += e.usage?.read || 0; write += e.usage?.write || 0; ctx = e.context || ctx; }
      for (const b of e.blocks || []) { if (b.type !== 'tool_use') continue; const p = b.input?.file_path || ''; const cmd = b.input?.command || ''; if (((b.name === 'Edit' || b.name === 'Write') && p && !p.startsWith('/tmp')) || (b.name === 'Bash' && /\bgit\s+(-C\s+\S+\s+)?commit\b/.test(cmd))) { done = true; min = (Date.parse(e.t) - Date.parse(t0)) / 60000; } }
    }
  }
  rows.push({ short: s.short, cont: Boolean(s.continues), role: s.role, ended: s.ended, calls, read, write, ctx, min, total, peak: num(s.peak_context) });
}
const rep = (label, list) => { if (!list.length) return; const sum = (f) => list.reduce((a, r) => a + f(r), 0); console.log(`${label}: n=${list.length}; before the first change: calls median ${median(list.map((r) => r.calls))}, cache read median ${(median(list.map((r) => r.read)) / 1e6).toFixed(2)}M (sum ${(sum((r) => r.read) / 1e6).toFixed(0)}M), cache write median ${(median(list.map((r) => r.write)) / 1e3).toFixed(0)}k (sum ${(sum((r) => r.write) / 1e6).toFixed(1)}M); whole session: cache read sum ${(sum((r) => r.total.read) / 1e6).toFixed(0)}M, write sum ${(sum((r) => r.total.write) / 1e6).toFixed(1)}M, calls ${sum((r) => r.total.calls)}`); };
rep('sessions that continue another', rows.filter((r) => r.cont));
rep('fresh sessions', rows.filter((r) => !r.cont));
rep('fresh sessions that handed over', rows.filter((r) => !r.cont && r.ended === 'handed_over'));
rep('all sessions that handed over', rows.filter((r) => r.ended === 'handed_over'));
// what the calls past 500k cost: calls made at context >= 500k
