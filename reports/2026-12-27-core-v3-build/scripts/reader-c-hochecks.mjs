// Reader C: for each handover comment that says the full check passed, the last full check its session ran before the comment,
// how it ended, and what the session changed between that run and the comment. argv: <flat> <gh raw>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv } from './reader-c-lib.mjs';
const [FLAT, GH] = process.argv.slice(2);
const writes = readCsv('session_writes.csv');
const index = readFileSync(join(GH, '_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const bodies = {};
for (const e of index.filter((x) => /\/core\/issues\/comments\?/.test(x.path))) { const j = JSON.parse(readFileSync(join(GH, e.file), 'utf8')); for (const c of (j.data ?? j)) bodies[c.id] = c.body || ''; }
const one = (t) => String(t || '').replace(/\s+/g, ' ');
for (const c of readCsv('comments.csv').filter((c) => c.type === 'handover' && c.subtype !== 'addition to a handover')) {
  const body = bodies[c.id]; const w = writes.find((x) => x.comment_id === c.id); if (!w) continue;
  const claim = body.match(/[^.\n]*`?npm run check`?[^.\n]*(pass|green|exit(ed)? 0)[^.\n]*\.?/i) || body.match(/[^.\n]*(pass|green)[^.\n]*`npm run check`[^.\n]*/i);
  const neg = /`npm run check`[^.\n]*(not run|wasn't run|hasn't run|not been run|fail)|Not run:\*\* `npm run check`|\(not run\)/i.test(body);
  const f = join(FLAT, w.session_id + '.jsonl'); if (!existsSync(f)) continue;
  const ev = readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const results = {}; for (const e of ev) if (e.kind === 'user') for (const b of e.blocks || []) if (b.type === 'tool_result') results[b.tool_use_id] = { t: e.t, text: b.text, err: b.is_error };
  let last = null; const after = [];
  for (const e of ev) {
    if (e.kind !== 'assistant' || e.t > c.created_at) continue;
    for (const b of e.blocks || []) {
      if (b.type !== 'tool_use') continue; const cmd = b.input?.command || '';
      if (b.name === 'Bash' && /npm run check\b|kit(\.mjs)?["']?\s+verify|\$K\S*\s+verify/.test(cmd.replace(/<<'?EOF[\s\S]*?\nEOF/g, ''))) { last = { t: e.t, id: b.id, cmd, bg: b.input?.run_in_background }; after.length = 0; }
      else if (last && (b.name === 'Edit' || b.name === 'Write') && !(b.input?.file_path || '').startsWith('/tmp')) after.push('edit ' + (b.input.file_path || '').replace('/home/user/core/', ''));
      else if (last && b.name === 'Bash' && /\bgit\s+(commit|merge)\b|sed -i|python3 - <</.test(cmd)) after.push(one(cmd).slice(0, 50));
    }
  }
  const r = last ? results[last.id] : null;
  const tail = r ? one(r.text).slice(-260) : '';
  console.log(`${c.id} #${c.number} ${w.short} ${c.created_at.slice(5, 16)}\n  CLAIM: ${claim ? one(claim[0]).slice(0, 200) : '(no pass claim found)'}${neg ? ' [also says not run / fails]' : ''}\n  LAST FULL CHECK: ${last ? last.t.slice(5, 19) + (last.bg ? ' (background)' : '') + ' ' + one(last.cmd).slice(0, 110) : 'none in this session'}\n  RESULT: ${r ? (r.err ? '[error] ' : '') + tail : '(none)'}\n  CHANGES AFTER IT, BEFORE THE COMMENT: ${after.length}${after.length ? ': ' + after.slice(0, 4).join(' | ') : ''}\n`);
}
