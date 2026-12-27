// Reader C: for each handover comment, its opening and the start of what it says is left, to class the cause by reading.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const GH = process.argv[2];
const index = readFileSync(join(GH, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const bodies = {};
for (const e of index.filter((x) => /\/core\/issues\/comments\?/.test(x.path))) { const j = JSON.parse(readFileSync(join(GH, e.file), 'utf8')); for (const c of (j.data ?? j)) bodies[c.id] = c.body || ''; }
const one = (t) => t.replace(/\s+/g, ' ');
for (const c of readCsv('comments.csv').filter((c) => c.type === 'handover' && c.subtype !== 'addition to a handover')) {
  const b = bodies[c.id]; const i = b.search(/\*\*Left|^#+\s*Left|\*\*What is left|Left to do/im);
  console.log(`${c.id} ${c.created_at.slice(5, 16)} #${c.number}\n  OPEN: ${one(b.slice(0, 260))}\n  LEFT: ${i < 0 ? '(no Left heading)' : one(b.slice(i, i + 330))}\n`);
}
