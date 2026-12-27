#!/usr/bin/env node
// Reader A: writes ../ledger/faults-judged.csv, a copy of faults.csv with the judging columns filled.
//   node reader-a-faults.mjs            writes the file and prints the counts the findings cite
// Rules (D) decide the rows they can; the table JUDGED below holds the rows a person read (reader A, from the issue's
// body, the review reports and git). `certainty` says which: `rule`, or high / medium / low for a judgment.
// Rows with a number that starts `x-` are faults a review found and filed no issue for; they are not in faults.csv.
//   fix_cost (D): the merged PR that landed the fix, then the sessions whose title names the issue, and their cost
//   (result_cost_usd) divided by the number of issues each title names. A session that names no issue is not counted.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const L = fileURLToPath(new URL('../ledger/', import.meta.url));
function parse(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c; }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const h = rows.shift(); return { cols: h, rows: rows.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? '']))) };
}
const esc = (v) => { v = String(v ?? ''); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const faults = parse(readFileSync(L + 'faults.csv', 'utf8'));
const tasks = Object.fromEntries(parse(readFileSync(L + 'tasks.csv', 'utf8')).rows.map((r) => [r.number, r]));
const sessions = parse(readFileSync(L + 'sessions.csv', 'utf8')).rows;
const START = '2026-12-24T20:39:32Z';

// kind: defect (built behavior is wrong), gap (something the plan or spec should have held and did not), perf, or one
// of the not-a-fault kinds. sev: severe (stops or hangs a match, breaks an invariant, wrong licensing, breaks a
// "Done when" line), moderate (a wrong result in ordinary play or a wrong core answer), minor (edge case, docs, data).
// found: who found it. should: the earliest check that looked at that code and could have found it.
const R232 = 'stage review #232';
const NONE = 'none: no review between #232 (at 30583ea) and #252';
const J = {
  258: ['defect', 'minor', 'before the build (v2.0.0)', 'builder (spike #183)', 'n/a: older than the build', 'high', 'still open'],
  265: ['question', '', '', 'builder (#196)', '', 'high', 'closed as not planned'],
  275: ['owner change', '', '', 'owner', 'write-spec: the question was open in #193', 'high', 'a flat space was specified first, then replaced'],
  276: ['owner change', '', '', 'owner', '', 'high', ''],
  278: ['gap', '', '', 'builder (#275)', 'write-spec', 'medium', 'spec left open'],
  282: ['gap', '', '', 'builder (#200)', 'write-spec', 'medium', 'built as written, then found short'],
  287: ['gap', '', '', 'builder (#201)', 'write-spec', 'medium', 'spec left open'],
  291: ['defect', 'minor', 'before the build (v2.0.0)', 'fixer (#203 round 2)', 'n/a: older than the build', 'high', 'same kind as #203 findings 3, 2 and 4; left 39 h (2026-12-25T02:54Z to 2026-12-26T17:42Z), mended in #465'],
  303: ['owner change', '', '', 'stage review #203 (a call)', '', 'high', 'rename, decided by the owner'],
  307: ['gap', 'moderate', '#308', 'builder (#219)', 'sub-issue #219 criteria', 'high', 'the kit line of "Done when"; half met at the end'],
  309: ['defect', 'moderate', 'the spec (absolute expiresAt)', 'builder (#224)', 'write-spec', 'medium', ''],
  312: ['defect', 'moderate', '#284', 'builder (#249)', 'builder tests of #284', 'medium', 'a measure that could not be held to'],
  313: ['split', '', '', 'orchestrator', '', 'high', ''],
  317: ['gap', '', '', 'builder (#226)', 'write-spec', 'high', 'ledger units no sub-issue had'],
  319: ['perf', 'moderate', '#318', 'CI (a test timed out) and builder', 'sub-issue #226 criteria', 'high', '0.7 s to 3 s a match'],
  321: ['gap', 'minor', '#322', 'builder (#227)', 'builder', 'medium', ''],
  324: ['split', '', '', 'orchestrator', '', 'high', ''], 325: ['split', '', '', 'orchestrator', '', 'high', ''],
  326: ['split', '', '', 'orchestrator', '', 'high', ''], 327: ['split', '', '', 'orchestrator', '', 'high', ''],
  328: ['split', '', '', 'orchestrator', '', 'high', ''], 329: ['split', '', '', 'orchestrator', '', 'high', ''],
  335: ['split', '', '', 'orchestrator', '', 'high', ''],
  331: ['defect', 'minor', '#310 or #330', 'builder (#228)', 'builder tests', 'low', ''],
  332: ['defect', 'moderate', 'the spec (absolute times), as #309', 'builder (#229)', 'the fix of #309', 'medium', 'same kind as #309, found again 9 h later'],
  336: ['defect', 'moderate', '#330', 'builder (#230)', 'builder tests of #330', 'medium', 'an import took spells as data'],
  337: ['infra', '', '', 'builder (#230)', '', 'high', 'a test near its time limit'],
  340: ['gap', '', '#338', 'builder (#230)', 'write-spec', 'medium', 'two rules left stubbed'],
  341: ['infra', '', '', 'orchestrator', '', 'high', ''], 342: ['infra', '', '', 'orchestrator', '', 'high', ''],
  343: ['gap', 'minor', '', 'builder (#340)', 'write-spec', 'medium', ''],
  344: ['gap', 'minor', '#315', 'builder (#231)', 'builder', 'medium', ''],
  348: ['infra', '', '', 'builder (#341)', '', 'high', ''],
  350: ['gap and defects', 'moderate', '#318 #322 #330 (shared modules)', R232, 'write-spec and the builders: 7 missing hooks, 1 wrong rule', 'high', 'findings 1 to 7'],
  351: ['gap and defects', 'moderate', '#318 #322', R232, 'write-spec and the builders', 'high', 'findings 8 to 13'],
  352: ['gap and defects', 'moderate', '#330 #333', R232, 'write-spec and the builders', 'high', 'findings 14 to 19'],
  353: ['gap', 'moderate', '#330', R232, 'write-spec', 'high', 'findings 20 to 22'],
  354: ['gap and defects', 'moderate', '#315 #345', R232, 'write-spec and the builders', 'high', 'findings 23 to 28; a feat told a hidden creature\'s roll'],
  356: ['defects', 'moderate', '#318 #322 #330 #333', R232, 'builder tests', 'high', 'six wrong rules shown by a run, and monster hooks'],
  358: ['defect', 'minor', '#316 or #334', 'builder (#352), by reading', 'builder tests', 'medium', 'in no flow; left 18 h, mended in #465'],
  360: ['defect', 'minor', '#316', 'builder (#350), by reading', 'builder tests', 'medium', 'in no flow; left 18 h, mended in #465'],
  363: ['defect', 'severe', '#339 #330', R232, 'builder tests of #339', 'high', 'INV-6: the map told of illusions and unseen walls'],
  364: ['defect', 'severe', '#333', R232, 'builder tests of #333', 'high', 'a lasting area stopped the match; wrong ground left behind'],
  365: ['defects', 'moderate', '#315 #316 #302', R232, 'builder tests (two asserted the wrong rule)', 'high', 'shipped items and spells that are not the SRD\'s'],
  366: ['gap', 'moderate', '#301', R232, 'write-spec: no sub-issue examined 221 magic items', 'high', ''],
  367: ['design call', '', 'the first small ruleset', R232 + ' (a call)', '', 'high', 'nobody had decided it'],
  369: ['gap', '', '', 'builder (#365) and ' + R232, 'write-spec', 'high', 'spec text no sub-issue named'],
  371: ['defect', 'moderate', '#339', 'builder (#363)', R232, 'medium', ''],
  374: ['defect', 'severe', '#339 #357', 'builder (#363), by a run', 'builder tests of #357', 'high', 'a match that never ends'],
  375: ['defect', 'moderate', '#316', 'builder (#327)', R232, 'medium', ''],
  384: ['defect', 'moderate', '#339 #357', 'builder (#374), by reading', 'builder tests', 'medium', ''],
  387: ['gap and defects', 'moderate', 'shared modules', 'builders (classes and monsters)', R232 + ' (its hooks were for the classes)', 'medium', 'hooks the classes and monsters still lacked after #350 to #354'],
  388: ['perf', 'moderate', '#372 #376 #380 and the monsters', 'orchestrator, adding up what four PRs each reported', 'sub-issue criteria ("no longer than before"), each missed and merged', 'high', ''],
  391: ['split', '', '', 'orchestrator', '', 'high', '160 units left unbuilt by #245'],
  393: ['defect', 'moderate', '#376 #355 #357', 'builder (#387)', 'builder tests', 'medium', ''],
  397: ['gap', 'minor', '', 'builder (#366)', '', 'high', 'left out of the plan by an agent; still open'],
  402: ['gap', 'moderate', 'the split of #229 into #325 to #329', 'builder (#240)', 'the orchestrator\'s split: each part left "spells with no rule of their own" out', 'high', '70 or more of 339 spells in no content'],
  405: ['defect', 'minor', '#412', 'builder (#387), by reading', 'builder tests', 'medium', ''],
  406: ['defect', 'moderate', 'before the build (the expression library)', 'builder (#388)', 'n/a: older than the build', 'medium', 'a wrong derived value'],
  409: ['owner change', '', '', R232 + ' (a call), then the owner', '', 'high', ''],
  411: ['defect', 'minor', '#390', 'builder (#402)', 'the fix followed review #232\'s own wording (cube)', 'high', 'a fix the review proposed, itself wrong'],
  416: ['defect', 'severe', '#412', 'builder (#406)', 'builder tests of the Warlock', 'high', 'two Warlocks stop the match'],
  420: ['perf', 'moderate', '#412 #419', 'builder (#246), by timing', 'sub-issue criteria', 'high', '1 to 4 s a decision'],
  422: ['infra', '', '', 'orchestrator', '', 'high', ''],
  423: ['design call', '', '', 'research session', '', 'high', 'open'],
  424: ['defect', 'severe', '#376', 'builder (#420)', 'the fix of #364: same fault, another module', 'high', 'the match stops; same kind as review #232 finding 2'],
  425: ['perf', 'moderate', '#330 #333', 'builder (#420)', 'sub-issue criteria', 'medium', ''],
  427: ['gap', 'minor', '', 'builder (#248)', '', 'medium', ''],
  428: ['defect', 'severe', '#322', 'builder (#425)', R232 + ' (it played four scenarios and saw nothing)', 'high', 'the match stops when both sides fall at once'],
  430: ['perf', 'moderate', 'not found', 'builder (#247)', '', 'low', 'memory past 4 GB in one process'],
  432: ['defect', 'moderate', '5e modules', 'docs audit #251', 'builder tests', 'medium', ''],
  433: ['defect', 'minor', '5e modules', 'docs audit #251', 'builder tests (one test, one case)', 'medium', ''],
  434: ['defect', 'minor', '5e extension', 'docs audit #251', 'builder tests', 'medium', ''],
  435: ['defect', 'minor', '5e modules', 'docs audit #251', 'builder tests', 'medium', ''],
  436: ['defect', 'minor', '#376', 'docs audit #251, by reading', 'builder tests', 'medium', 'same kind as review #232 handover 2, finding 1'],
  437: ['defect', 'moderate', 'before the build (v2.0.0)', 'docs audit #251', 'n/a: older than the build', 'high', ''],
  438: ['defect', 'moderate', 'before the build (v2.0.0)', 'docs audit #251', 'n/a: older than the build', 'high', ''],
  439: ['defect', 'minor', '5e content', 'docs audit #251', '', 'medium', 'stale comments and data'],
  441: ['defect', 'moderate', 'before the build (v2.0.0)', 'fixer (#438)', 'n/a: older than the build', 'high', 'mended by reviewer A itself'],
  443: ['defect', 'severe', '#302', 'final review #252 B (and A)', R232 + ': "what creatures are told" was one of its four points, and it read that spell and weapon are public kinds', 'high', 'INV-6: a driver read an enemy\'s spells'],
  444: ['gap', 'moderate', '#373', 'final review #252 B', 'sub-issue #363 criteria', 'medium', 'a choice nobody wrote down'],
  445: ['defects', 'moderate', '#318', 'final review #252 B', R232, 'medium', '11 listed'],
  446: ['defects', 'moderate', '#333 #357 #412', 'final review #252 B', NONE, 'medium', '9 listed'],
  447: ['defects', 'moderate', '#333', 'final review #252 B', R232, 'medium', '7 listed'],
  448: ['defects', 'moderate', '#357 #376 #412', 'final review #252 B', NONE, 'medium', '7 listed'],
  449: ['defects', 'moderate', '#357 #376 #412', 'final review #252 B', NONE, 'medium', '6 groups listed'],
  450: ['defects', 'moderate', '#412 #419', 'final review #252 B', NONE + '; the conformance fixtures held no skills or trait names', 'high', '11 listed; one of them rejected'],
  451: ['defects', 'moderate', '#310 #330 #412', 'final review #252 B', NONE, 'medium', '11 listed'],
  452: ['defects', 'minor', '#390 #412', 'final review #252 B', NONE, 'medium', '16 listed'],
  453: ['defects', 'moderate', '#315 #316 #412', 'final review #252 B', R232 + ' found the same kind (finding 4)', 'medium', '15 listed'],
  454: ['defects', 'moderate', '#412 #376 #419', 'final review #252 B', NONE, 'medium', '17 listed, "about thirty"'],
  455: ['defects', 'moderate', '#355 #357', 'final review #252 B', NONE, 'medium', '13 listed; three test files asserted the wrong rule'],
  456: ['defects', 'minor', '#301 and each part\'s ledger edits', 'final review #252 B', R232 + ' found the same kind (finding 7)', 'high', 'about 40 units; still open'],
  457: ['defects', 'moderate', '#431', 'final review #252 B', NONE, 'high', 'the computer players'],
  458: ['defect', 'severe', '#305', 'final review #252 B', 'sub-issue #218 and scripts/package-check.ts', 'high', 'licensed text shipped without its notice'],
  459: ['defects', 'moderate', '#299 #294 and older rulesets', 'final review #252 B', 'none: no stage review covered the other games', 'medium', '9 listed; Spades showed a hand before a blind bid'],
  460: ['defects', 'minor', '#293 #298 #299 #305', 'final review #252 B', 'none: no stage review covered the other games', 'medium', '7 listed'],
  461: ['defect', 'moderate', '#440', 'final review #252 A', 'the gate of #440 (its PR listed the refusal, not that v2.0.0 accepted it, and not the change in play)', 'high', 'a new refusal and a change in play that PR 440 did not list in full; no shipped ruleset had the shape; the owner had relaxed the rule nine minutes before it merged'],
  462: ['perf', 'moderate', 'the 5e build as a whole', 'final review #252 A', 'sub-issue criteria, each missed by a little', 'high', 'still open'],
  463: ['defect', 'minor', '#283 #320 and v2.0.0', '/code-review beside #252 A', 'builder tests', 'high', ''],
  464: ['research', '', '', 'owner asked', '', 'high', 'open'],
  466: ['defect', 'minor', '#431', 'fixer (#457)', NONE, 'high', 'still open'],
  470: ['defects', 'minor', 'several', 'fixers after the second look (random play)', NONE, 'high', 'still open'],
  472: ['not of the build', '', '', '', '', 'high', ''], 473: ['not of the build', '', '', '', '', 'high', ''],
};
// Faults a review found and no issue holds.
const EXTRA = [
  ['x-203-1', 'Review #203, first report: 7 findings and 1 doc correction', 'defects', 'severe', '#266 #272 #283 #285 #289', 'stage review #203', 'builder tests', 'high', 'finding 1: an illegal character got through an import; 2: INV-2; 4: play changed shared content', 'PR #290; GPU3NJ'],
  ['x-203-2', 'Review #203, second report: 4 findings', 'defects', 'moderate', '#290 (two of the four), older (two)', 'stage review #203 (round 2)', 'the fixer\'s tests', 'high', 'two were new in the fix PR #290', 'PR #292; WX6psP'],
  ['x-252A', 'Review #252 half A: 4 faults mended by the reviewer', 'defects', 'moderate', 'two in this build, two in v2.0.0', 'final review #252 A', 'builder tests', 'high', 'a global could be changed through match.state, and the match no longer replayed', 'PR #465; reviewer YoAj7c'],
  ['x-252B', 'Review #252 half B: 12 rows of faults mended by the reviewer', 'defects', 'severe', '#412 #419 #431 #318', 'final review #252 B', NONE, 'high', 'Wish could stop a match; a Troll charged for ever', 'PR #465; reviewer hZy3gR'],
  ['x-gather', 'Gathering the mends: 4 faults found and mended', 'defects', 'moderate', 'the mends\' own branches', 'gatherer (MJ4sGo)', 'each fixer\'s tests', 'medium', 'PR #465 "Found and mended while gathering"', 'PR #465'],
  ['x-second', 'Second look: 6 faults mended, Locate Object, the rider, the breaking list', 'defects', 'severe', '#465 (some), #339 and #357 (the eye and the hut)', 'second look', 'the 24 fix sessions of #465; for the eye and the hut, ' + R232 + ' and #252', 'high', 'three ordinary choices stopped a match; INV-6 leak in Locate Object', 'PR #469; reviewer yAyNxW, fixers zJco23 SW4VXA'],
  ['x-sweeps', 'Review (3): what the two sweeps found (3 throws, 2 asked for ever, about 17 idle offers)', 'defects', 'severe', 'many', 'fixers after the second look (random play)', NONE, 'medium', 'handover on #252, 2026-12-26T21:14Z', 'PR #469'],
];

const cost = (s) => Number(s.result_cost_usd) || Number(s.platform_cost_usd) || 0;
const titleIssues = (s) => s.issues_title.split(/\s+/).filter(Boolean);
function fixCost(n) {
  const t = tasks[n]; const prs = t ? t.landed_in_prs : '';
  const mine = sessions.filter((s) => s.role !== 'orchestrator' && titleIssues(s).includes(String(n)));
  const usd = mine.reduce((a, s) => a + cost(s) / Math.max(1, titleIssues(s).length), 0);
  return `${prs ? 'PR ' + prs.split(/\s+/).map((p) => '#' + p).join(' ') : 'no PR'}; ${mine.length} session${mine.length === 1 ? '' : 's'}${mine.length ? ' (' + mine.map((s) => s.short).join(' ') + '), $' + usd.toFixed(2) : ''}`;
}
const cols = [...faults.cols.filter((c) => !['is_defect', 'severity', 'introduced_by_pr', 'found_by', 'should_have_found', 'fix_cost'].includes(c)), 'is_defect', 'severity', 'introduced_by_pr', 'found_by', 'should_have_found', 'fix_cost', 'certainty', 'note'];
const out = [];
for (const r of faults.rows) {
  const t = tasks[r.number]; const j = J[r.number]; const row = { ...r };
  if (j) { [row.is_defect, row.severity, row.introduced_by_pr, row.found_by, row.should_have_found, row.certainty, row.note] = j; row.fix_cost = fixCost(r.number); }
  else if (r.created_at < START) { row.is_defect = t && t.number === '182' ? 'plan' : 'planned task'; row.certainty = 'rule'; row.note = 'created before the orchestrator started'; }
  else { row.is_defect = 'not judged'; row.certainty = ''; }
  out.push(row);
}
for (const [number, title, kind, sev, intro, found, should, certainty, note, fix] of EXTRA) out.push({ number, title, labels: '', created_at: '', state: '', stated_source: 'a review report, with no issue', stated_source_refs: '', is_defect: kind, severity: sev, introduced_by_pr: intro, found_by: found, should_have_found: should, fix_cost: fix, certainty, note });
writeFileSync(L + 'faults-judged.csv', [cols.join(','), ...out.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n');

// Counts.
const isFault = (r) => /defect|gap|perf/.test(r.is_defect);
const judged = out.filter((r) => J[r.number] || String(r.number).startsWith('x-'));
const stage = (f) => /^builder|^builders|CI/.test(f) ? 'a builder, on another task' : /stage review #203/.test(f) ? 'stage review #203' : /stage review #232/.test(f) ? 'stage review #232' : /docs audit/.test(f) ? 'docs audit #251' : /final review|code-review/.test(f) ? 'final review #252' : /second look/.test(f) ? 'second look' : /fixer|gatherer/.test(f) ? 'a fixer or gatherer' : /orchestrator/.test(f) ? 'orchestrator' : f || 'none';
const tally = (rows, key) => { const t = {}; for (const r of rows) { const k = key(r); t[k] = (t[k] || 0) + 1; } return Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join('; '); };
const fl = judged.filter(isFault);
console.log(`rows written: ${out.length}; judged by reading: ${judged.length}; not judged: ${out.filter((r) => r.is_defect === 'not judged').map((r) => r.number).join(' ') || 'none'}`);
console.log(`kinds, judged rows: ${tally(judged, (r) => r.is_defect)}`);
console.log(`fault rows (defect, gap or perf): ${fl.length}`);
console.log(`  found by: ${tally(fl, (r) => stage(r.found_by))}`);
console.log(`  severity: ${tally(fl, (r) => r.severity || 'none given')}`);
const sev = fl.filter((r) => r.severity === 'severe');
console.log(`severe rows: ${sev.length}: ${sev.map((r) => `${r.number}[${stage(r.found_by)}]`).join(', ')}`);
console.log(`  severe, found by: ${tally(sev, (r) => stage(r.found_by))}`);
const def = fl.filter((r) => /defect/.test(r.is_defect));
console.log(`defect rows only: ${def.length}; found by: ${tally(def, (r) => stage(r.found_by))}`);
console.log(`  older than the build: ${def.filter((r) => /before the build/.test(r.introduced_by_pr)).map((r) => r.number).join(' ')}`);
console.log(`still open: ${judged.filter((r) => r.state === 'open').map((r) => r.number).join(' ')}`);
