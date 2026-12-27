// Reader C: the closing text of given turns of a session (turns numbered from 0, as turns.csv). argv: <flat> <short> <turn,turn,...> [max chars]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const [FLAT, short, list, max] = process.argv.slice(2);
const file = readdirSync(FLAT).find((f) => f.endsWith(short + '.jsonl'));
const want = new Set(list.split(',').map(Number)); let turn = 0;
for (const line of readFileSync(join(FLAT, file), 'utf8').split('\n')) {
  if (!line.includes('"kind":"result"')) continue; let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.kind !== 'result') continue;
  if (want.has(turn)) console.log(`--- turn ${turn} ended ${e.t.slice(0, 19)}Z\n${String(e.text || '').slice(0, Number(max || 3000))}\n`);
  turn++;
}
