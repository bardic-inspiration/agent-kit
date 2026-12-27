// Reader B: figures for each kind of waste, by the December token report's method where it has one.
// Prices are fitted from this build's own turns (reader-b-prices.mjs): $ per million tokens.
import { table, num, t, S } from './reader-b-lib.mjs';
const PRICE = {
  'claude-opus-5-6': { cr: 0.20, cw: 6, out: 25 },
  'claude-sonnet-5-6': { cr: 0.10, cw: 3, out: 12.5 },
  'claude-fable-5-2': { cr: 0.2, cw: 12.5, out: 50 },
  'claude-haiku-5-5': { cr: 0.03, cw: 1, out: 4 },
};
const priceOf = m => PRICE[m] || PRICE['claude-sonnet-5-6'];
const ss = table('sessions.csv');
const turns = table('turns.csv');
const waits = table('waits.csv');
const calls = table('calls.csv', S + '/big');
const wc = table('waits_commands.csv', S + '/big');
const role = new Map(ss.map(s => [s.session_id, s.role]));
const costOf = s => Math.max(num(s.result_cost_usd), num(s.platform_cost_usd), num(s.turns_cost_usd));
const total = ss.reduce((a, s) => a + costOf(s), 0);
const children = ss.filter(s => s.role !== 'orchestrator');
const childTotal = children.reduce((a, s) => a + costOf(s), 0);
console.log('total $', total.toFixed(0), 'children $', childTotal.toFixed(0));

// 1. Wake-ups after the main work (Dec report fix 1): notified turns after the session's last
// substantive turn. Cold = more than an hour since the turn before ended.
const bySess = new Map();
for (const r of turns) {
  if (!bySess.has(r.session_id)) bySess.set(r.session_id, []);
  bySess.get(r.session_id).push(r);
}
const pw = { n: 0, cost: 0, warm: 0, warmCost: 0, cold: 0, coldCost: 0, sessions: new Set() };
const NOTIFIED = new Set(['session_message', 'github_event', 'scheduled_checkin', 'task_notification', 'subagent_report']);
const pwRows = [];
for (const [sid, rows] of bySess) {
  if (role.get(sid) === 'orchestrator') continue;
  rows.sort((a, b) => num(a.turn) - num(b.turn));
  rows.forEach((r, i) => {
    if (r.after_last_substantive !== 'true' || !NOTIFIED.has(r.wake)) return;
    const gap = i > 0 ? (t(r.start) - t(rows[i - 1].end)) / 1000 : 0;
    const c = num(r.cost_usd);
    pw.n++; pw.cost += c; pw.sessions.add(sid);
    if (gap > 3600) { pw.cold++; pw.coldCost += c; } else { pw.warm++; pw.warmCost += c; }
    pwRows.push({ short: r.short, turn: r.turn, wake: r.wake, gap: Math.round(gap), cost: c, excerpt: r.closing_excerpt.slice(0, 90) });
  });
}
console.log('\n1. wake-ups after the main work (child sessions): turns', pw.n, 'in sessions', pw.sessions.size,
  'cost $' + pw.cost.toFixed(2), '(' + (100 * pw.cost / childTotal).toFixed(1) + '% of child spend)',
  '| warm', pw.warm, '$' + pw.warmCost.toFixed(2), '| cold', pw.cold, '$' + pw.coldCost.toFixed(2));
const byWake = {};
for (const r of pwRows) {
  byWake[r.wake] = byWake[r.wake] || { n: 0, c: 0 };
  byWake[r.wake].n++; byWake[r.wake].c += r.cost;
}
console.log('   by wake:', Object.entries(byWake).map(([k, v]) => k + ' ' + v.n + ' $' + v.c.toFixed(2)).join('; '));
pwRows.sort((a, b) => b.cost - a.cost);
console.log('   dearest:');
for (const r of pwRows.slice(0, 8)) console.log('    ', r.short, 't' + r.turn, r.wake, 'gap', r.gap + 's', '$' + r.cost.toFixed(2), r.excerpt);
const q = { n: 0, c: 0, on: 0, oc: 0 };
for (const w of waits) {
  if (w.role === 'orchestrator') { q.on += num(w.quiet_notified_turns); q.oc += num(w.quiet_notified_cost_usd); }
  else { q.n += num(w.quiet_notified_turns); q.c += num(w.quiet_notified_cost_usd); }
}
console.log('   quiet notified turns (no substantive call): children', q.n, '$' + q.c.toFixed(2), '| orchestrator', q.on, '$' + q.oc.toFixed(2));

// 2. Oversized context (Dec report fix 2)
const peaks = children.map(s => num(s.peak_context));
console.log('\n2. child sessions past 400k:', peaks.filter(p => p > 400000).length, 'of', peaks.length,
  '| past 300k:', peaks.filter(p => p > 300000).length, '| past 500k:', peaks.filter(p => p > 500000).length);
const main = calls.filter(c => c.agent === 'main');
console.log('   main-thread calls over 250k context:', main.filter(c => num(c.context) > 250000).length, 'of', main.length);
const crOnly = c => num(c.cache_read) * priceOf(c.model).cr / 1e6;
const cwOnly = c => num(c.cache_write) * priceOf(c.model).cw / 1e6;
let crTot = 0, cwTot = 0;
for (const c of calls) { crTot += crOnly(c); cwTot += cwOnly(c); }
console.log('   priced from calls: cache reads $' + crTot.toFixed(0), 'cache writes $' + cwTot.toFixed(0),
  '(of total $' + total.toFixed(0) + '; the rest is output, uncached input, and requests with no call event)');
const band = {};
for (const c of main) {
  const b = Math.min(900, Math.floor(num(c.context) / 100000) * 100);
  const k = (role.get(c.session_id) === 'orchestrator' ? 'orch ' : 'child ') + String(b).padStart(3, '0');
  band[k] = band[k] || { n: 0, cr: 0 };
  band[k].n++; band[k].cr += crOnly(c);
}
console.log('   cache-read $ by context band (100k):');
for (const k of Object.keys(band).sort()) console.log('    ', k + 'k', band[k].n, 'calls', '$' + band[k].cr.toFixed(1));
// Replay: a limit, dropping to `drop` after each compaction. A compaction costs one read of the
// full context (the summary call) and one cache write of the dropped-to context.
function replay(rows, limit, drop) {
  // Walk the logged context sizes. A real fall of 100k or more (a real compaction) also resets the replay.
  let sim = 0, prev = 0, base = 0, cost = 0, comps = 0;
  for (const c of rows) {
    const p = priceOf(c.model);
    const ctx = num(c.context);
    base += ctx * p.cr / 1e6;
    const delta = ctx - prev;
    prev = ctx;
    if (delta < -100000) sim = Math.min(sim, ctx); else sim += delta;
    if (sim > limit) { comps++; cost += limit * p.cr / 1e6 + drop * p.cw / 1e6; sim = drop; }
    cost += sim * p.cr / 1e6;
  }
  return { base, sim: cost, comps };
}
const bySessCalls = new Map();
for (const c of main) {
  if (!bySessCalls.has(c.session_id)) bySessCalls.set(c.session_id, []);
  bySessCalls.get(c.session_id).push(c);
}
for (const [lim, drop] of [[300000, 130000], [500000, 130000]]) {
  const A = { base: 0, sim: 0, comps: 0 }, O = { base: 0, sim: 0, comps: 0 };
  for (const [sid, rows] of bySessCalls) {
    rows.sort((a, b) => a.time.localeCompare(b.time));
    const r = replay(rows, lim, drop);
    const T = role.get(sid) === 'orchestrator' ? O : A;
    T.base += r.base; T.sim += r.sim; T.comps += r.comps;
  }
  console.log('   replay at ' + lim / 1000 + 'k -> ' + drop / 1000 + 'k (estimate): children re-read $' + A.base.toFixed(0) + ' -> $' + A.sim.toFixed(0) +
    ' (' + (100 * (1 - A.sim / A.base)).toFixed(0) + '% less, ' + A.comps + ' compactions); orchestrator $' + O.base.toFixed(0) + ' -> $' + O.sim.toFixed(0) +
    ' (' + (100 * (1 - O.sim / O.base)).toFixed(0) + '% less, ' + O.comps + ' compactions)');
}

// 6. Sleeping and polling (Dec report fix 6): commands that sleep, loop or read CI or PR state.
// Cost = re-reading the call's context once, at the session's main model's cache-read price.
const mdl = new Map(ss.map(s => [s.session_id, (s.models_main.match(/claude-[a-z]+-\d-\d/) || ['claude-sonnet-5-6'])[0]]));
const kinds = {};
let pollCost = 0, pollCalls = 0, pollSecs = 0, orchPoll = 0, orchPollCost = 0;
const WAITK = ['sleep', 'poll_loop', 'ci_read', 'pr_read', 'task_output_read'];
for (const w of wc) {
  const ks = w.kinds.split(/[ ;]+/).filter(Boolean);
  if (!ks.some(k => WAITK.includes(k))) continue;
  const c = num(w.context) * priceOf(mdl.get(w.session_id)).cr / 1e6;
  pollCalls++; pollCost += c; pollSecs += num(w.seconds);
  if (w.role === 'orchestrator') { orchPoll++; orchPollCost += c; }
  for (const k of ks) {
    kinds[k] = kinds[k] || { n: 0, c: 0, s: 0 };
    kinds[k].n++; kinds[k].c += c; kinds[k].s += num(w.seconds);
  }
}
console.log('\n6. sleep/poll/read-CI commands:', pollCalls, 'of', calls.length, 'calls; re-read cost of those calls $' + pollCost.toFixed(2),
  '(estimate: context x cache-read price, once per command); seconds', Math.round(pollSecs));
for (const [k, v] of Object.entries(kinds)) console.log('    ', k, v.n, '$' + v.c.toFixed(2), Math.round(v.s) + 's');
console.log('   of them by the orchestrator:', orchPoll, '$' + orchPollCost.toFixed(2));
