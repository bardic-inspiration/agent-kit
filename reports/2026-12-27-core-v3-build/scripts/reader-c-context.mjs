// Reader C: how fast a child session's context grew, and which tool calls preceded the largest rises.
// Reads <scratchpad>/big/calls.csv (path as argv[2]). Counts only.
import { readCsv, num, median, quantile } from './reader-c-lib.mjs';
const calls = readCsv(process.argv[2]).filter((c) => c.agent === 'main');
const want = process.argv[3] ? process.argv[3].split(',') : null;
const sessions = Object.fromEntries(readCsv('sessions.csv').map((s) => [s.short, s]));
const bySession = {};
for (const c of calls) (bySession[c.short] ||= []).push(c);
const firsts = [], mins500 = [];
const toolRise = {};
for (const [short, list] of Object.entries(bySession)) {
  if (sessions[short]?.role === 'orchestrator') continue;
  list.sort((a, b) => (a.time < b.time ? -1 : 1));
  firsts.push(num(list[0].context));
  const cross = list.find((c) => num(c.context) >= 500000);
  if (cross) mins500.push((Date.parse(cross.time) - Date.parse(list[0].time)) / 60000);
  const rises = [];
  for (let i = 1; i < list.length; i++) {
    const d = num(list[i].context) - num(list[i - 1].context);
    const tool = list[i - 1].tools || '(text)';
    if (d > 0) { for (const t of new Set(tool.split(';'))) { toolRise[t] ||= { n: 0, sum: 0, big: 0 }; toolRise[t].n++; toolRise[t].sum += d / new Set(tool.split(';')).size; if (d >= 20000) toolRise[t].big++; } }
    rises.push([d, list[i - 1].time, tool]);
  }
  if (want && want.includes(short)) {
    console.log(`\n${short} ${sessions[short]?.title?.slice(0, 70)} first=${list[0].context} calls=${list.length} peak=${Math.max(...list.map((c) => num(c.context)))}`);
    for (const [d, t, tool] of rises.sort((a, b) => b[0] - a[0]).slice(0, 12)) console.log(`  +${d}\t${t}\t${tool}`);
  }
}
if (!want) {
  console.log('child sessions', firsts.length, 'first-call context: median', median(firsts), 'p25', quantile(firsts, .25), 'p75', quantile(firsts, .75), 'min', Math.min(...firsts), 'max', Math.max(...firsts));
  console.log('sessions that reached 500k:', mins500.length, 'minutes from first call: median', median(mins500).toFixed(0), 'p25', quantile(mins500, .25).toFixed(0), 'p75', quantile(mins500, .75).toFixed(0), 'min', Math.min(...mins500).toFixed(0), 'max', Math.max(...mins500).toFixed(0));
  console.log('context rise by the tool of the call before (all child sessions):');
  for (const [t, v] of Object.entries(toolRise).sort((a, b) => b[1].sum - a[1].sum).slice(0, 14)) console.log(`  ${t.padEnd(50)} calls ${String(v.n).padStart(6)}  sum ${(v.sum / 1e6).toFixed(1)}M  mean ${(v.sum / v.n).toFixed(0)}  rises>=20k ${v.big}`);
}
