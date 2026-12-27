// Reader C: which sessions subscribed to a PR's activity, which unsubscribed, and turns woken by GitHub after the unsubscribe or with none.
// argv: <flat dir>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv, num } from './reader-c-lib.mjs';
const FLAT = process.argv[2];
const sessions = Object.fromEntries(readCsv('sessions.csv').map((s) => [s.session_id, s]));
const turns = readCsv('turns.csv');
let sub = 0, unsub = 0, never = 0; const rows = [];
for (const f of readdirSync(FLAT)) {
  const id = f.replace('.jsonl', ''); const s = sessions[id]; if (!s || s.role === 'orchestrator') continue;
  let firstSub = null, lastUnsub = null;
  for (const line of readFileSync(join(FLAT, f), 'utf8').split('\n')) {
    if (!line.includes('subscribe_pr_activity')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    for (const b of e.blocks || []) if (b.type === 'tool_use') { if (/__subscribe_pr_activity$/.test(b.name)) firstSub ??= e.t; if (/__unsubscribe_pr_activity$/.test(b.name)) lastUnsub = e.t; }
  }
  if (!firstSub) continue; sub++;
  const gh = turns.filter((t) => t.session_id === id && t.wake === 'github_event');
  if (lastUnsub) unsub++; else never++;
  rows.push({ short: s.short, firstSub, lastUnsub, ghTurns: gh.length, ghAfterUnsub: lastUnsub ? gh.filter((t) => t.start > lastUnsub).length : null, cache: gh.reduce((a, t) => a + num(t.cache_read), 0) });
}
console.log('children that subscribed to a PR:', sub, '| unsubscribed at some point:', unsub, '| never:', never);
console.log('turns woken by a GitHub event:', rows.reduce((a, r) => a + r.ghTurns, 0), 'in', rows.filter((r) => r.ghTurns).length, 'sessions; cache read (M)', (rows.reduce((a, r) => a + r.cache, 0) / 1e6).toFixed(1));
console.log('in sessions that never unsubscribed:', rows.filter((r) => !r.lastUnsub).reduce((a, r) => a + r.ghTurns, 0), 'turns');
const all = turns.filter((t) => t.wake === 'github_event' && t.role !== 'orchestrator');
const closing = {}; for (const t of all) { const k = /nothing|no action|already|unsubscrib|merged|green|pass/i.test(t.closing_excerpt) ? 'acknowledges only (by wording)' : 'other'; closing[k] = (closing[k] || 0) + 1; }
console.log('all child turns woken by GitHub:', all.length, closing, '| with no substantive call:', all.filter((t) => num(t.substantive_calls) === 0).length, '| median cache read', all.map((t) => num(t.cache_read)).sort((a, b) => a - b)[Math.floor(all.length / 2)]);
