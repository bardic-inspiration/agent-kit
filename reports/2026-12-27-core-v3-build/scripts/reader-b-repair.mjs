// Reader B: what merging the base cost child sessions. Reads the flat transcripts.
// A "repair window" runs from a Bash call that merges another branch (git merge / git pull of a
// branch, not --ff-only, not --abort) to the session's next `git push` that did not error, or the
// end of the session. Windows whose merge output shows CONFLICT are "conflicted"; the rest "clean".
// The window's calls are priced as re-reading their context once (cache-read price of the call's
// model), which leaves out output tokens, so it is a lower bound. Seconds are wall time.
// Also counted: runs of `npm run sim` (regenerating the recorded matches), anywhere.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { table, num, t, S, toCsv } from './reader-b-lib.mjs';

const PRICE = { 'claude-opus-5-6': 0.20, 'claude-sonnet-5-6': 0.10, 'claude-fable-5-2': 0.2, 'claude-haiku-5-5': 0.03 };
const ss = table('sessions.csv');
const role = new Map(ss.map(s => [s.session_id, s]));
const FLAT = join(S, 'flat');
const strip = c => c.replace(/<<'?(\w+)'?[\s\S]*?\n\1\n?/g, ' ').replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
const isMerge = c => /\bgit\s+(-C\s+\S+\s+)?(merge|pull)\b/.test(c) && !/--ff-only|--abort|merge-base|merge-tree|merge-file|mergetool/.test(c);
const isPush = c => /\bgit\s+(-C\s+\S+\s+)?push\b/.test(c);
const isSim = c => /\bnpm run sim\b(?!:)/.test(c) || /scripts\/sim\.ts/.test(c);
const isCheck = c => /\bnpm run check\b/.test(c);

const rows = [];
const tot = { sims: 0, simSessions: new Set(), checks: 0 };
for (const f of readdirSync(FLAT)) {
  const sid = f.replace('.jsonl', '');
  const s = role.get(sid);
  if (!s || s.role === 'orchestrator') continue;
  const lines = readFileSync(join(FLAT, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const results = new Map();
  for (const e of lines) if (e.kind === 'user' && e.blocks) for (const b of e.blocks) if (b.type === 'tool_result') results.set(b.tool_use_id, { text: b.text || '', err: b.is_error, t: e.t });
  let win = null; const seenMsg = new Set();
  const close = (at, how) => { if (!win) return; win.end = at; win.how = how; win.seconds = Math.round((t(at) - t(win.start)) / 1000); rows.push(win); win = null; };
  for (const e of lines) {
    if (e.kind !== 'assistant' || e.parent_tool_use_id) continue;
    const first = !seenMsg.has(e.msg_id); seenMsg.add(e.msg_id);
    if (win && first) { win.calls++; win.cost += (e.context || 0) * (PRICE[e.model] || 0.1) / 1e6; }
    for (const b of e.blocks || []) {
      if (b.type !== 'tool_use' || b.name !== 'Bash') continue;
      const cmd = strip(String(b.input?.command || ''));
      const res = results.get(b.id) || { text: '', err: false };
      if (isSim(cmd)) { tot.sims++; tot.simSessions.add(sid); if (win) win.sims++; }
      if (isCheck(cmd)) { tot.checks++; if (win) win.checks++; }
      if (isMerge(cmd)) {
        const conflict = /CONFLICT|Automatic merge failed|fix conflicts/i.test(res.text);
        if (!win) win = { session: s.short, role: s.role, model: s.configured_model, title: s.title.slice(0, 50), start: e.t, conflicted: conflict, merges: 1, calls: 0, cost: 0, sims: 0, checks: 0, cmd: cmd.replace(/\s+/g, ' ').slice(0, 90) };
        else { win.merges++; if (conflict) win.conflicted = true; }
      }
      if (isPush(cmd) && win && !res.err && !/rejected|error:|fatal:/.test(res.text)) close(res.t || e.t, 'pushed');
    }
  }
  if (win) close(lines.at(-1).t, 'session ended');
}
writeFileSync(join(S, 'work/b/repair-windows.csv'), toCsv(rows));
const sum = (a, f) => a.reduce((x, r) => x + f(r), 0);
const con = rows.filter(r => r.conflicted), clean = rows.filter(r => !r.conflicted);
const line = (name, a) => console.log(name, '| windows', a.length, '| sessions', new Set(a.map(r => r.session)).size, '| hours', (sum(a, r => r.seconds) / 3600).toFixed(1), '| calls', sum(a, r => r.calls), '| re-read $', sum(a, r => r.cost).toFixed(1), '| sim runs inside', sum(a, r => r.sims), '| check runs inside', sum(a, r => r.checks));
line('conflicted merges', con); line('clean merges     ', clean);
const byRole = {};
for (const r of con) { const k = r.role; byRole[k] = byRole[k] || []; byRole[k].push(r); }
for (const [k, a] of Object.entries(byRole)) line('  conflicted, ' + k, a);
const q = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor((b.length - 1) * p)]; };
console.log('conflicted window minutes: median', Math.round(q(con.map(r => r.seconds), .5) / 60), 'p75', Math.round(q(con.map(r => r.seconds), .75) / 60), 'p90', Math.round(q(con.map(r => r.seconds), .9) / 60), 'max', Math.round(q(con.map(r => r.seconds), 1) / 60));
console.log('npm run sim runs:', tot.sims, 'in', tot.simSessions.size, 'sessions | npm run check runs:', tot.checks);
const per = {};
for (const r of con) { const k = r.start.slice(5, 10) + ' ' + String(Math.floor(Number(r.start.slice(11, 13)) / 6) * 6).padStart(2, '0') + 'h'; per[k] = per[k] || { n: 0, s: 0, c: 0 }; per[k].n++; per[k].s += r.seconds; per[k].c += r.cost; }
console.log('conflicted windows by 6h period:', Object.entries(per).sort().map(([k, v]) => k + ': ' + v.n + ' / ' + (v.s / 3600).toFixed(1) + 'h / $' + v.c.toFixed(1)).join(' | '));
con.sort((a, b) => b.seconds - a.seconds);
console.log('longest conflicted windows:');
for (const r of con.slice(0, 10)) console.log('  ', r.session, r.role, r.start.slice(5, 16), Math.round(r.seconds / 60) + ' min', r.calls + ' calls', '$' + r.cost.toFixed(2), r.how, '|', r.title);
