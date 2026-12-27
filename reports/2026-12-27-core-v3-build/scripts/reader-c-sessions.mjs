// Reader C: sessions per task, endings, handovers and their context and timing. Counts only.
import { readCsv, num, median, quantile } from './reader-c-lib.mjs';
const sessions = readCsv('sessions.csv');
const hooks = Object.fromEntries(readCsv('hooks.csv').map((h) => [h.session_id, h]));
const by = (rows, f) => rows.reduce((m, r) => { const k = f(r); (m[k] ||= []).push(r); return m; }, {});
const mode = process.argv[2] || 'summary';

if (mode === 'summary') {
  console.log('sessions', sessions.length);
  for (const [k, v] of Object.entries(by(sessions, (s) => s.role))) console.log(' role', k, v.length);
  for (const [k, v] of Object.entries(by(sessions, (s) => s.ended))) console.log(' ended', k, v.length);
  for (const [k, v] of Object.entries(by(sessions, (s) => s.role + ' / ' + s.ended))) console.log(' role/ended', k, v.length);
  const ho = sessions.filter((s) => s.ended === 'handed_over');
  console.log('handed over', ho.length);
  const mins = ho.map((s) => num(s.wall_seconds) / 60), act = ho.map((s) => num(s.active_seconds) / 60), pk = ho.map((s) => num(s.peak_context));
  console.log(' wall min median', median(mins).toFixed(0), 'p25', quantile(mins, .25).toFixed(0), 'p75', quantile(mins, .75).toFixed(0), 'min', Math.min(...mins).toFixed(0), 'max', Math.max(...mins).toFixed(0));
  console.log(' active min median', median(act).toFixed(0), 'p25', quantile(act, .25).toFixed(0), 'p75', quantile(act, .75).toFixed(0));
  console.log(' peak ctx median', median(pk), 'p25', quantile(pk, .25), 'p75', quantile(pk, .75), 'min', Math.min(...pk), 'max', Math.max(...pk));
  const bands = [[0, 300e3], [300e3, 450e3], [450e3, 500e3], [500e3, 560e3], [560e3, 1e9]];
  for (const [a, b] of bands) console.log(`  peak ${a / 1e3}k-${b / 1e3}k:`, ho.filter((s) => num(s.peak_context) >= a && num(s.peak_context) < b).length);
  // all sessions with handover bodies (may have opened PR after)
  console.log('sessions with any handover body', sessions.filter((s) => num(s.handover_bodies) > 0).length);
  console.log('continues another', sessions.filter((s) => s.continues).length, 'continued by', sessions.filter((s) => s.continued_by).length);
}
if (mode === 'handovers') {
  const ho = sessions.filter((s) => num(s.handover_bodies) > 0 || s.ended === 'handed_over').sort((a, b) => a.created_at < b.created_at ? -1 : 1);
  console.log(['short', 'role', 'model', 'issues', 'created', 'wall_min', 'active_min', 'peak_k', 'last_k', 'ended', 'crossed500', 'mention_after_k', 'ho_bodies', 'prs', 'continues', 'continued_by', 'title'].join('\t'));
  for (const s of ho) {
    const h = hooks[s.session_id] || {};
    console.log([s.short, s.role, s.configured_model, s.issues_title, s.created_at.slice(5, 16), (num(s.wall_seconds) / 60).toFixed(0), (num(s.active_seconds) / 60).toFixed(0), (num(s.peak_context) / 1e3).toFixed(0), (num(s.last_context) / 1e3).toFixed(0), s.ended, h.crossed_default_budget_time ? h.crossed_default_budget_time.slice(11, 16) : '', h.budget_mention_after_crossing_context ? (num(h.budget_mention_after_crossing_context) / 1e3).toFixed(0) : '', s.handover_bodies, s.prs_opened, s.continues.split(' ').map((x) => x.slice(-6)).join(' '), s.continued_by.split(' ').map((x) => x.slice(-6)).join(' '), s.title.slice(0, 60)].join('\t'));
  }
}
if (mode === 'pertask') {
  // sessions per issue named in the title (first issue number), workers and fixers only
  const rows = sessions.filter((s) => s.role !== 'orchestrator');
  const m = {};
  for (const s of rows) { const k = (s.issues_title.split(' ')[0]) || '(none)'; (m[k] ||= []).push(s); }
  const counts = Object.entries(m).map(([k, v]) => [k, v.length, v.map((s) => s.short + ':' + s.ended + ':' + (num(s.peak_context) / 1e3).toFixed(0) + 'k').join(' ')]);
  const dist = {};
  for (const [k, n] of counts) if (k !== '(none)') dist[n] = (dist[n] || 0) + 1;
  console.log('sessions per first-issue-in-title:', JSON.stringify(dist), 'no issue in title:', (m['(none)'] || []).length);
  for (const [k, n, d] of counts.filter((c) => c[1] >= 3).sort((a, b) => b[1] - a[1])) console.log(k, n, d);
}
