// Reader B, finding B1: what sessions did inside the conflicted repair windows of S/work/b/repair-windows.csv.
// Each stretch of a window's wall time goes to the kind of the call it belongs to: the time a call ran
// (its result's time less its own) and the model's time before it (back to the previous event).
// Time after a turn ended and before the next began is "idle between turns".
// Kinds, by the command with heredocs and quoted text removed, first that fits:
//   wait      sleep, a poll loop, watching CI or a PR, reading a background task
//   sim       npm run sim (regenerating the recorded matches)
//   check     npm run check, vitest, tsc, npm test, npm run play/properties
//   git       merge, pull, fetch, checkout, status, diff, log, add, commit, push, show, stash
//   edit-conflict   an edit (Edit, Write, sed -i, a heredoc into a file, python) that names a file the merge reported in conflict
//   edit-other      any other edit
//   read      Read, Grep, Glob, cat, grep, sed -n, head, tail, ls, wc, node -e
//   message   a message to another session, a comment or PR edit on GitHub
//   other
// Usage: node reader-b-repair3.mjs [--sample N] [--print]   (seed 472)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { table, num, t, S, sample } from './reader-b-lib.mjs';

const PRICE = { 'claude-opus-5-6': 0.20, 'claude-sonnet-5-6': 0.10, 'claude-fable-5-2': 0.2, 'claude-haiku-5-5': 0.03 };
const wins = table('repair-windows.csv', join(S, 'work/b')).filter((w) => w.conflicted === 'true');
const ss = table('sessions.csv');
const idOf = new Map(ss.map((s) => [s.short, s.session_id]));
const strip = (c) => c.replace(/<<-?'?(\w+)'?[\s\S]*?\n\1\n?/g, ' HEREDOC ').replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""');
const cache = new Map();
const load = (short) => {
  if (!cache.has(short)) cache.set(short, readFileSync(join(S, 'flat', idOf.get(short) + '.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  return cache.get(short);
};
function kindOf(b, conflictFiles) {
  const name = b.name;
  const raw = String(b.input?.command || '');
  const c = strip(raw);
  const names = (txt) => conflictFiles.some((f) => txt.includes(f) || txt.includes(f.split('/').pop()));
  if (name === 'Edit' || name === 'Write' || name === 'NotebookEdit') return names(String(b.input?.file_path || '')) ? 'edit-conflict' : 'edit-other';
  if (name === 'Read' || name === 'Grep' || name === 'Glob') return 'read';
  if (/TaskOutput|BashOutput|Monitor/.test(name)) return 'wait';
  if (/send_message|SendMessage/.test(name)) return 'message';
  if (name !== 'Bash') return 'other';
  if (/while pgrep|while \[ ! |do sleep \d/.test(raw)) return 'wait';
  if (/\bsleep\s+\d|\buntil\b|\bwhile\b.*\bsleep\b|gh run watch|gh pr checks|check-runs|actions\/runs|kit(\.mjs)? (gate|check-pr)|tail -f/.test(c)) return 'wait';
  if (/\bnpm run sim\b(?!:)|scripts\/sim\.ts/.test(c)) return 'sim';
  if (/\bnpm run (check|properties|play|perft|wild|ended|bench)\b|\bvitest\b|\btsc\b|\bnpm test\b/.test(c)) return 'check';
  if (/\bgit\s+(-C\s+\S+\s+)?(checkout\s+--(ours|theirs)|merge|pull)\b/.test(c)) return 'git';
  if (/\bsed\s+-i\b|HEREDOC|\bpython3?\b|\btee\b|>\s*[\w./-]+\.(ya?ml|ts|md|json|jsonl)\b|\bpatch\b|\bnode\b.*writeFileSync/.test(c)) return names(raw) ? 'edit-conflict' : 'edit-other';
  if (/\bgit\s+(-C\s+\S+\s+)?(fetch|checkout|status|diff|log|add|commit|push|show|stash|rev-parse|ls-files|restore|reset|branch|worktree)\b/.test(c)) return 'git';
  if (/gh api .*(-X (POST|PATCH)|-f |-F )|issues\/\d+\/comments/.test(c)) return 'message';
  if (/\b(cat|grep|rg|sed -n|head|tail|ls|wc|awk|find|jq|node -e|gh api)\b/.test(c)) return 'read';
  return 'other';
}
function walk(w) {
  const lines = load(w.session);
  const a = t(w.start), z = t(w.end);
  const res = new Map();
  for (const e of lines) if (e.kind === 'user' && e.blocks) for (const b of e.blocks) if (b.type === 'tool_result') res.set(b.tool_use_id, { t: t(e.t), text: b.text || '' });
  // conflict files from the opening merge's result
  let conflictFiles = [];
  const by = {}; const calls = []; const seenMsg = new Set();
  let prev = a, idleFrom = null;
  for (const e of lines) {
    const at = t(e.t);
    if (at < a || at > z || e.parent_tool_use_id) continue;
    if (e.kind === 'result') { idleFrom = at; prev = at; continue; }
    if (idleFrom !== null && (e.kind === 'user' || e.kind === 'assistant')) { by['idle between turns'] = (by['idle between turns'] || 0) + (at - idleFrom); idleFrom = null; prev = at; }
    if (e.kind !== 'assistant') continue;
    for (const b of e.blocks || []) {
      if (b.type !== 'tool_use') continue;
      const r = res.get(b.id);
      if (r && !conflictFiles.length) conflictFiles = [...r.text.matchAll(/CONFLICT \([^)]*\): (?:Merge conflict in |[^\n]*? in )?([\w./-]+\.[a-z]+)/g)].map((m) => m[1]).filter((f) => !/data\/matches/.test(f));
      const k = kindOf(b, conflictFiles);
      const end = r ? Math.min(r.t, z) : at;
      const think = Math.max(0, at - prev);
      const ran = Math.max(0, end - at);
      by[k] = (by[k] || 0) + think + ran;
      const fresh = !seenMsg.has(e.msg_id); seenMsg.add(e.msg_id);
      calls.push({ at, k, ran, think, reread: fresh ? (e.context || 0) * (PRICE[e.model] || 0.1) / 1e6 : 0, text: (b.name === 'Bash' ? String(b.input?.command || '') : b.name + ' ' + String(b.input?.file_path || b.input?.pattern || b.input?.message || '')).replace(/\s+/g, ' ').slice(0, 110) });
      prev = Math.max(prev, end);
    }
  }
  if (idleFrom !== null) by['idle between turns'] = (by['idle between turns'] || 0) + (z - idleFrom);
  const total = Object.values(by).reduce((x, y) => x + y, 0);
  by['unaccounted'] = Math.max(0, (z - a) - total);
  return { by, calls, conflictFiles };
}
const REPAIR = ['git', 'sim', 'check', 'edit-conflict', 'wait'];
const sum = {};
const perWin = [];
for (const w of wins) {
  const r = walk(w);
  for (const [k, v] of Object.entries(r.by)) sum[k] = (sum[k] || 0) + v;
  perWin.push({ w, r });
}
const H = (ms) => (ms / 3.6e6).toFixed(1);
const all = Object.values(sum).reduce((x, y) => x + y, 0);
console.log('conflicted windows:', wins.length, '| wall hours:', H(all));
for (const [k, v] of Object.entries(sum).sort((x, y) => y[1] - x[1])) console.log(' ', k.padEnd(20), H(v).padStart(6), 'h', (100 * v / all).toFixed(0).padStart(3) + '%');
const rep = REPAIR.reduce((x, k) => x + (sum[k] || 0), 0);
console.log('merge, regenerate, check, conflict edits and waiting on them:', H(rep), 'h | other edits:', H(sum['edit-other'] || 0), 'h | reading:', H(sum['read'] || 0), 'h | idle between turns and unaccounted:', H((sum['idle between turns'] || 0) + (sum['unaccounted'] || 0)), 'h');
// windows whose opening conflict was in data/matches only
// Would the window's regenerate-and-check have been needed with no merge at all? Yes when the session had run neither before the window opened.
const ranBefore = (w) => { let sim = 0, check = 0; for (const e of load(w.session)) { if (t(e.t) >= t(w.start)) break; if (e.kind !== 'assistant' || e.parent_tool_use_id) continue; for (const b of e.blocks || []) if (b.type === 'tool_use' && b.name === 'Bash') { const c = strip(String(b.input?.command || '')); if (/\bnpm run sim\b(?!:)/.test(c)) sim++; if (/\bnpm run check\b/.test(c)) check++; } } return { sim, check }; };
let firstH = 0, firstN = 0, laterH = 0;
for (const p of perWin) { const b = ranBefore(p.w); const sc = (p.r.by.sim || 0) + (p.r.by.check || 0); if (b.check === 0) { firstN++; firstH += sc; } else laterH += sc; }
console.log('windows opened before the session had run `npm run check` at all:', firstN, 'of', wins.length, '| their regenerate and check time:', H(firstH), 'h (needed with or without the merge) | in the other windows:', H(laterH), 'h (a repeat)');
// The tightened figure: what only the merge caused.
//   in a window opened after the session's first full check: git, sim, check, wait, edit-conflict (a repeat round)
//   in a window opened before it: git and edit-conflict only (the regenerate and check were due anyway)
//   never: idle between turns; batch and gathering sessions (priced whole, elsewhere)
// "Other edits, reading, other" are shown apart: some is fixing what the merge broke, some is the session's own work.
const T = { repairH: 0, repairD: 0, dueH: 0, dueD: 0, mixedH: 0, mixedD: 0, idleH: 0, batchH: 0, batchD: 0, calls: 0, repairCalls: 0 };
for (const p of perWin) {
  const first = ranBefore(p.w).check === 0;
  const batch = /batch|gather/.test(p.w.role);
  for (const c of p.r.calls) {
    const h = c.think + c.ran; T.calls++;
    if (batch) { T.batchH += h; T.batchD += c.reread; continue; }
    const hard = c.k === 'git' || c.k === 'edit-conflict';
    const round = c.k === 'sim' || c.k === 'check' || c.k === 'wait';
    if (hard || (round && !first)) { T.repairH += h; T.repairD += c.reread; T.repairCalls++; }
    else if (round) { T.dueH += h; T.dueD += c.reread; }
    else { T.mixedH += h; T.mixedD += c.reread; }
  }
  T.idleH += (p.r.by['idle between turns'] || 0) + (p.r.by['unaccounted'] || 0);
}
console.log('tightened: repair only', H(T.repairH), 'h, re-read $' + T.repairD.toFixed(1), '(' + T.repairCalls + ' of ' + T.calls + ' calls) | first check, due anyway', H(T.dueH), 'h $' + T.dueD.toFixed(1), '| other edits, reading, other', H(T.mixedH), 'h $' + T.mixedD.toFixed(1), '| batch and gathering sessions', H(T.batchH), 'h $' + T.batchD.toFixed(1), '| idle', H(T.idleH), 'h');
const dataOnly = perWin.filter((p) => p.r.conflictFiles.length === 0);
console.log('windows whose merge named no conflict outside data/matches:', dataOnly.length, 'of', wins.length);
const i = process.argv.indexOf('--sample');
if (i > -1) {
  const n = Number(process.argv[i + 1] || 12);
  const keys = perWin.map((p) => p.w.session + ' ' + p.w.start).sort();
  const drawn = new Set(sample(keys, n, 472));
  console.log('\nsample of', n, '(seed 472):');
  let sAll = 0, sRep = 0, sOther = 0, sIdle = 0, sCap = 0;
  for (const p of perWin.filter((p) => drawn.has(p.w.session + ' ' + p.w.start)).sort((x, y) => (x.w.start < y.w.start ? -1 : 1))) {
    const tot = Object.values(p.r.by).reduce((x, y) => x + y, 0);
    const rp = REPAIR.reduce((x, k) => x + (p.r.by[k] || 0), 0);
    const idle = (p.r.by['idle between turns'] || 0) + (p.r.by['unaccounted'] || 0);
    sAll += tot; sRep += rp; sIdle += idle; sOther += tot - rp - idle; sCap += Math.min(tot, 30 * 60000);
    console.log('\n##', p.w.session, p.w.role, p.w.model, '|', p.w.title.slice(0, 50), '|', p.w.start.slice(5, 19), '| min', (tot / 60000).toFixed(0), '| calls', p.r.calls.length, '| conflicts beyond data:', p.r.conflictFiles.slice(0, 6).join(' ') || 'none');
    console.log('   ' + Object.entries(p.r.by).filter(([, v]) => v > 1000).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + (v / 60000).toFixed(1) + 'm').join(' | '));
    if (process.argv.includes('--print')) for (const c of p.r.calls.slice(0, Number(process.env.MAXCALLS || 30))) console.log('   +' + String(Math.round((c.at - t(p.w.start)) / 1000)).padStart(5) + 's', c.k.padEnd(13), String(Math.round(c.ran / 1000)).padStart(4) + 's', c.text);
  }
  console.log('\nsample totals: wall', H(sAll), 'h | capped at 30 min each', H(sCap), 'h | repair kinds', H(sRep), 'h | other work', H(sOther), 'h | idle', H(sIdle), 'h');
}
