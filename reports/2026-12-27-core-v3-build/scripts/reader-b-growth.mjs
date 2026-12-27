// Reader B, lead 7: class each issue filed after the orchestrator started (2026-12-24T20:39:32Z).
// Rule, first that fits, on the issue's title, body and who filed it (ledger/session_writes.csv):
//   O  owner-added:   the body says the owner decided it, or the owner asked for the session that
//                     filed it (a Design or Research session), or the owner filed it.
//   F  foreseeable:   scope the spec already held when the plan was filed, which the plan did not
//                     size or name: the body says "Split from #N", the title is "N of 5", or the
//                     body says it holds what the spec or the SRD has and no sub-issue names or built.
//   D  defect:        built code does the wrong thing. Filed by a reviewer, or from a review's
//                     numbered findings, or the title states a wrong behavior. Sub-class by finder.
//   B  by building:   a need that only building showed: a limit met (size, time, memory, speed),
//                     a capability a later task turned out to need, tooling.
// Usage: node reader-b-growth.mjs [--sample N]   (seed 472). Writes S/work/b/growth.csv.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { table, t, S, toCsv, sample } from './reader-b-lib.mjs';

const START = t('2026-12-24T20:39:32Z');
const tasks = table('tasks.csv').filter(k => t(k.created_at) > START);
const writes = table('session_writes.csv').filter(w => w.kind === 'issue_created');
const ss = new Map(table('sessions.csv').map(s => [s.short, s]));
const filer = new Map();
for (const w of writes) if (w.target) filer.set(w.target, w);
// bodies from the raw GitHub pages
const bodies = new Map();
const dir = join(S, 'gh/core/issues');
for (const f of readdirSync(dir)) {
  if (!f.startsWith('issues_state_all')) continue;
  for (const it of JSON.parse(readFileSync(join(dir, f), 'utf8'))) if (!it.pull_request) bodies.set(String(it.number), it.body || '');
}
// The ledger has no filer for #353 and #367. #367: the orchestrator's script made it (its transcript, 2026-12-26T00:00:51). #353: inferred from its creation time, shared with #350 to #354, which the orchestrator filed.
const ORCH_FILED = new Set(['353', '367']);
const rows = [];
for (const k of tasks) {
  const body = bodies.get(k.number) || '';
  const w = filer.get(k.number);
  const s = w ? ss.get(w.short) : null;
  const who = ORCH_FILED.has(k.number) ? 'orchestrator' : s ? s.role : (k.number === '472' ? 'owner' : 'unknown');
  const whoTitle = s ? s.title : '';
  const text = k.title + '\n' + body;
  let cls = '', rule = '';
  if (k.number === '472' || /\b(the owner decided|the owner's decision|decided by the owner|owner decided on)\b/i.test(body) || /^(Design|Research):/.test(whoTitle) || k.number === '473') { cls = 'O'; rule = 'owner decided or asked'; }
  else if (/\bSplit from #\d+/i.test(body) || /\b\d of 5\b/.test(k.title) || /no sub-issue names|still unbuilt|that no part put in content|left that no|the spec has left/i.test(text)) { cls = 'F'; rule = 'scope the spec held, split or unnamed'; }
  else if (who === 'reviewer' || /Found by the review|finding(s)? \d|the review's (final report|second handover)|review ran/i.test(body + k.title)) { cls = 'D'; rule = 'from a review'; }
  else if (/budget|limit|cheap to run|costs a match|takes seconds|grows past|memory|split the gate|make room|test run|performance|speed/i.test(k.title)) { cls = 'B'; rule = 'a limit or tooling need met while building'; }
  else if (/\b(hooks?|Promote|Let a |Specify|Measure|Prove|Refuse|Rename)\b/.test(k.title) && !/wrong|fault|miss/i.test(k.title)) { cls = 'B'; rule = 'a capability a later task needed'; }
  else { cls = 'D'; rule = 'wrong behavior, found by a later session'; }
  rows.push({ number: k.number, created_at: k.created_at, in_plan: k.in_plan, state: k.state, filed_by: who, filer_title: whoTitle.slice(0, 50), class: cls, rule, body_length: body.length, title: k.title });
}
// Hand corrections after reading (each with its reason), applied last so the rule's own answer stays visible in `rule`.
const FIX = {
  '278': ['O', 'follows the owner\'s decision on vertical space (#275), approved by the owner at 2026-12-24T23:10Z'],
  '287': ['B', 'a gap #201 left in Exports, added with the owner\'s "Yes to all 3"'],
  '282': ['B', 'found while building #200'],
  '312': ['D', 'the dominance measure #210 built counted near-ties; corrected'],
  '348': ['B', 'read in full: a test whose cost grows with the ruleset, not wrong behavior'],
  '353': ['B', 'read in full: hooks the classes need (a missing capability), which a review named before the classes were built'],
};
for (const r of rows) if (FIX[r.number]) { r.rule += ' -> corrected by hand: ' + FIX[r.number][1]; r.class = FIX[r.number][0]; }
writeFileSync(join(S, 'work/b/growth.csv'), toCsv(rows));
const count = (f) => { const c = {}; for (const r of rows) { const k = f(r); c[k] = (c[k] || 0) + 1; } return c; };
console.log('issues filed after the orchestrator started:', rows.length);
console.log('by class:', count(r => r.class));
console.log('by class and rule:', count(r => r.class + ' / ' + r.rule.split(' -> ')[0]));
console.log('by class and filer:', count(r => r.class + ' / ' + r.filed_by));
console.log('in plan by class:', count(r => r.class + (r.in_plan === 'true' ? ' / sub-issue' : ' / outside the plan')));
console.log('by day and class:', count(r => r.created_at.slice(5, 10) + ' ' + r.class));
for (const c of ['O', 'F', 'B']) console.log(c + ':', rows.filter(r => r.class === c).map(r => '#' + r.number).join(' '));
console.log('D from a review:', rows.filter(r => r.class === 'D' && /review/.test(r.rule)).map(r => '#' + r.number).join(' '));
console.log('D by a later session:', rows.filter(r => r.class === 'D' && !/review/.test(r.rule)).map(r => '#' + r.number).join(' '));
const n = Number((process.argv.indexOf('--sample') > -1 && process.argv[process.argv.indexOf('--sample') + 1]) || 0);
if (n) {
  const drawn = [];
  for (const c of ['O', 'F', 'D', 'B']) drawn.push(...sample(rows.filter(r => r.class === c).map(r => r.number).sort((a, b) => a - b), Math.max(2, Math.round(n * rows.filter(r => r.class === c).length / rows.length)), 472));
  console.log('sample (seed 472, by class, proportional, at least 2 each):', drawn.join(' '));
  if (process.argv.includes('--print')) for (const d of drawn) { const r = rows.find(x => x.number === d); console.log('\n===== #' + d, '[' + r.class + ']', r.title, '| filed by', r.filed_by, '|', r.filer_title, '\n' + (bodies.get(d) || '').slice(0, Number(process.env.CHARS || 1500))); }
}
