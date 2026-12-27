// Reader C: which child prompts hold a given phrase, by start time. argv: <prompts folder> <regex> [--list]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const [dir, pattern, flag] = process.argv.slice(2);
const re = new RegExp(pattern, 'i');
const sessions = Object.fromEntries(readCsv('sessions.csv').map((s) => [s.session_id, s]));
const rows = readdirSync(dir).map((f) => { const id = f.replace('.txt', ''); const text = readFileSync(join(dir, f), 'utf8'); const m = text.match(re); return { id, s: sessions[id], hit: Boolean(m), at: m ? text.slice(Math.max(0, m.index - 60), m.index + 200).replace(/\s+/g, ' ') : '' }; }).filter((r) => r.s).sort((a, b) => a.s.created_at.localeCompare(b.s.created_at));
const hits = rows.filter((r) => r.hit);
console.log(`/${pattern}/: ${hits.length} of ${rows.length} prompts; first ${hits[0]?.s.created_at} (${hits[0]?.s.short}), last ${hits.at(-1)?.s.created_at}`);
const before = rows.filter((r) => hits[0] && r.s.created_at < hits[0].s.created_at).length;
console.log(`prompts before the first: ${before}; after the first without it: ${rows.filter((r) => hits[0] && r.s.created_at >= hits[0].s.created_at && !r.hit).length}`);
if (flag === '--list') for (const r of hits) console.log(r.s.created_at.slice(5, 16), r.s.short, r.s.role, '|', r.at);
if (flag === '--ids') console.log(hits.map((r) => r.s.short).join(','));
