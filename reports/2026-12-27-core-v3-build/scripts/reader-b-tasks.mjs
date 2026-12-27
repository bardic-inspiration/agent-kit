// Reader B: per-task timing. ready = latest of (linked to plan / created, last blocker closed); started = first create_session naming the issue.
import { table, num, t, hrs, LEDGER, toCsv, S } from './reader-b-lib.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const tasks = table('tasks.csv'); const acts = table('orchestrator_actions.csv'); const ss = table('sessions.csv'); const prs = table('prs.csv');
const flow = JSON.parse(readFileSync(LEDGER + '/flow.json', 'utf8'));
const node = new Map(flow.as_it_stands.nodes.map(n => [String(n.issue), n]));
const closedAt = new Map(tasks.map(x => [x.number, x.closed_at]));
const ORCH = t('2026-12-24T20:39:32Z');
const starts = new Map(); // issue -> [{time, session, model}]
for (const a of acts) if (a.type === 'create_session') for (const i of a.target_issue.split(/[ ;]+/).filter(Boolean)) { if (!starts.has(i)) starts.set(i, []); let d = {}; try { d = JSON.parse(a.detail); } catch {} starts.get(i).push({ time: a.time, session: a.target_session, model: d.model, effort: d.effort, nth: d.nth_session_for_issue, prescribed: a.prescribed }); }
const out = [];
for (const k of tasks) {
  if (k.number === '182') continue;
  const n = node.get(k.number);
  const edges = flow.as_it_stands.edges.filter(e => String(e.to) === k.number);
  const blockers = edges.map(e => String(e.from));
  const blockerClosed = blockers.map(b => t(closedAt.get(b))).filter(x => !isNaN(x));
  const openBlockers = blockers.filter(b => !closedAt.get(b));
  const avail = Math.max(t(k.linked_to_plan_at) || 0, t(k.created_at), ORCH);
  const ready = openBlockers.length ? NaN : Math.max(avail, ...blockerClosed, 0);
  const st = (starts.get(k.number) || []).sort((a, b) => a.time.localeCompare(b.time));
  const started = st.length ? t(st[0].time) : NaN;
  const landed = t(k.last_pr_landed_at) || t(k.closed_at);
  out.push({ number: k.number, in_plan: k.in_plan, planned_or_added: k.planned_or_added, type: n?.type || '', lane: n?.lane || '', model: n ? n.model + ' ' + n.effort : '', created_at: k.created_at, linked_at: k.linked_to_plan_at, blockers: blockers.join(' '), last_blocker: blockers.length ? blockers[blockerClosed.indexOf(Math.max(...blockerClosed))] || '' : '', ready_at: isNaN(ready) ? '' : new Date(ready).toISOString().slice(0, 19) + 'Z', started_at: st[0]?.time || '', sessions_started: st.length, first_model: st[0] ? st[0].model + ' ' + st[0].effort : '', first_pr_opened_at: k.first_pr_opened_at, landed_at: isNaN(landed) ? '' : new Date(landed).toISOString().slice(0, 19) + 'Z', closed_at: k.closed_at, state: k.state, wait_ready_to_start_h: (!isNaN(ready) && !isNaN(started)) ? hrs(started - ready) : '', start_to_landed_h: (!isNaN(started) && !isNaN(landed)) ? hrs(landed - started) : '', landed_in_prs: k.landed_in_prs, title: k.title.slice(0, 70) });
}
writeFileSync(S + '/work/b/tasks-timing.csv', toCsv(out));
const plan = out.filter(o => o.in_plan === 'true');
console.log('plan tasks', plan.length, 'with a session started for them', plan.filter(o => o.started_at).length, 'without', plan.filter(o => !o.started_at).map(o => o.number + '(' + o.type + ')').join(' '));
const w = plan.filter(o => o.wait_ready_to_start_h !== '').map(o => ({ n: o.number, w: o.wait_ready_to_start_h, lane: o.lane, type: o.type }));
w.sort((a, b) => a.w - b.w);
const pct = p => w[Math.floor((w.length - 1) * p)].w;
console.log('ready->started (h): n', w.length, 'min', w[0].w, 'p25', pct(.25), 'median', pct(.5), 'p75', pct(.75), 'p90', pct(.9), 'max', w[w.length - 1].w, 'sum', w.reduce((a, x) => a + x.w, 0).toFixed(1));
console.log('negative (started before ready):', w.filter(x => x.w < -0.02).map(x => `#${x.n} ${x.w}h`).join(', '));
console.log('waited over 1h:', w.filter(x => x.w > 1).map(x => `#${x.n}[${x.lane}] ${x.w}h`).join(', '));
const added = out.filter(o => o.in_plan !== 'true');
console.log('issues outside the plan:', added.length, 'with a session', added.filter(o => o.started_at).length);
