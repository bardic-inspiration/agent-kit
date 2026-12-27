// Reader C: orchestrator turns whose closing text asks the owner something: the turn, its end, and the sentences that ask.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const [FLAT, short] = process.argv.slice(2);
const file = readdirSync(FLAT).find((f) => f.endsWith(short + '.jsonl'));
let turn = 0, n = 0;
for (const line of readFileSync(join(FLAT, file), 'utf8').split('\n')) {
  if (!line.includes('"kind":"result"')) continue; let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.kind !== 'result') continue;
  const text = String(e.text || '');
  const sentences = text.split(/(?<=[.?!])\s+|\n+/).filter((s) => /\?\s*\**$/.test(s.trim()) || /your (decision|call|answer|ruling)|waiting (for|on) you|for you to (decide|answer|rule)|need(s)? (you|your)|only you can|yours to (decide|make)/i.test(s));
  if (sentences.length) { n++; console.log(`${turn} ${e.t.slice(5, 16)} | ${sentences.slice(0, 3).map((s) => s.trim().slice(0, 230)).join(' || ')}`); }
  turn++;
}
console.error(n, 'turns of', turn);
