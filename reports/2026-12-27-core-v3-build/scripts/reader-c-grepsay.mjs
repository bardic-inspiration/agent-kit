// Reader C: lines a set of sessions wrote themselves (assistant text) that match a pattern. argv: <flat> <regex> <shorts comma list | "continuing" | "all">
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const [FLAT, pattern, which, widthArg] = process.argv.slice(2);
const re = new RegExp(pattern, 'i'); const width = Number(widthArg || 300);
const sessions = readCsv('sessions.csv');
const pick = which === 'all' ? sessions.filter((s) => s.role !== 'orchestrator') : which === 'continuing' ? sessions.filter((s) => s.continues) : sessions.filter((s) => which.split(',').includes(s.short));
let n = 0; const hitSessions = new Set();
for (const s of pick) {
  const f = join(FLAT, s.session_id + '.jsonl'); if (!existsSync(f)) continue;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line || !line.includes('"assistant"')) continue; let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.kind !== 'assistant') continue;
    for (const b of e.blocks || []) if (b.type === 'text' && b.text) { const m = b.text.match(re); if (m) { n++; hitSessions.add(s.short); const i = Math.max(0, m.index - width / 3); console.log(`${s.short} ${e.t.slice(5, 19)} ${b.text.slice(i, i + width).replace(/\s+/g, ' ')}`); } }
  }
}
console.error(`${n} texts in ${hitSessions.size} of ${pick.length} sessions`);
