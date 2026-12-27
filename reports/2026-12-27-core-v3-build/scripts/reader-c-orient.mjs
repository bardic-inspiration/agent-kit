// Reader C: how much context and time a child session spent before its first change to the checkout
// (an Edit or Write outside /tmp, or a Bash `git commit`), read from the flat transcripts (argv[2] = flat folder).
// Flat files mix a subagent's events with the session's own; a session's context is taken from the largest seen so far.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readCsv, num, median, quantile } from './reader-c-lib.mjs';
const FLAT = process.argv[2];
const sessions = readCsv('sessions.csv').filter((s) => s.role !== 'orchestrator');
const rows = [];
for (const s of sessions) {
  const file = join(FLAT, s.session_id + '.jsonl');
  if (!existsSync(file)) continue;
  let t0 = null, ctx0 = null, first = null, ctxNow = 0, firstCommit = null, readChars = 0;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.kind !== 'assistant') continue;
    if (t0 === null) { t0 = e.t; ctx0 = e.context; }
    if (e.context) ctxNow = e.context;
    for (const b of e.blocks || []) {
      if (b.type !== 'tool_use') continue;
      const p = b.input?.file_path || '';
      const cmd = b.input?.command || '';
      const change = ((b.name === 'Edit' || b.name === 'Write') && p && !p.startsWith('/tmp')) || (b.name === 'Bash' && /\bgit\s+(-C\s+\S+\s+)?commit\b/.test(cmd));
      if (change && !first) first = { t: e.t, ctx: ctxNow, how: b.name };
      if (b.name === 'Bash' && /\bgit\s+(-C\s+\S+\s+)?commit\b/.test(cmd) && !firstCommit) firstCommit = { t: e.t, ctx: ctxNow };
    }
  }
  rows.push({ short: s.short, role: s.role, ended: s.ended, continues: s.continues ? 'cont' : 'fresh', model: s.configured_model, peak: num(s.peak_context), ctx0, firstCtx: first?.ctx ?? NaN, firstMin: first ? (Date.parse(first.t) - Date.parse(t0)) / 60000 : NaN, commitCtx: firstCommit?.ctx ?? NaN, commitMin: firstCommit ? (Date.parse(firstCommit.t) - Date.parse(t0)) / 60000 : NaN, title: s.title });
}
const show = (label, list) => {
  const c = list.map((r) => r.firstCtx), m = list.map((r) => r.firstMin), cc = list.map((r) => r.commitCtx), cm = list.map((r) => r.commitMin);
  console.log(`${label}: n=${list.length}, with a change ${c.filter((x) => !Number.isNaN(x)).length}; context at first change median ${median(c)} p25 ${quantile(c, .25)} p75 ${quantile(c, .75)}; minutes median ${median(m).toFixed(1)} p75 ${quantile(m, .75).toFixed(1)}; first commit: ctx median ${median(cc)} minutes median ${median(cm).toFixed(1)}`);
};
if (process.argv[3] === 'rows') { for (const r of rows) console.log([r.short, r.role, r.ended, r.continues, r.model, r.peak, r.ctx0, r.firstCtx, r.firstMin.toFixed(1), r.commitCtx, r.commitMin.toFixed(1), r.title.slice(0, 50)].join('\t')); }
else {
  show('all children', rows);
  for (const role of ['worker', 'fixer']) for (const c of ['fresh', 'cont']) show(`${role} ${c}`, rows.filter((r) => r.role === role && r.continues === c));
  show('handed over (any role)', rows.filter((r) => r.ended === 'handed_over'));
  show('handed over, fresh', rows.filter((r) => r.ended === 'handed_over' && r.continues === 'fresh'));
  show('opened a PR, fresh worker', rows.filter((r) => r.ended === 'opened_pr' && r.continues === 'fresh' && r.role === 'worker'));
  const ho = rows.filter((r) => r.ended === 'handed_over');
  console.log('handed over with no change to the checkout at all:', ho.filter((r) => Number.isNaN(r.firstCtx)).map((r) => r.short).join(' '));
  console.log('handed over, first change at >=300k:', ho.filter((r) => r.firstCtx >= 300000).length, 'of', ho.length, '; at >=400k:', ho.filter((r) => r.firstCtx >= 400000).length);
  for (const m of ['opus', 'sonnet']) show(`fresh worker on ${m}`, rows.filter((r) => r.role === 'worker' && r.continues === 'fresh' && r.model === m));
}
