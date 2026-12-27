// Reader B, criterion 4: fills the `class` column of ledger/orchestrator_actions.csv in a copy,
// ledger/orchestrator_actions-judged.csv, and adds `class_rule`, `kind` and `flag`.
// Classes: scripted bookkeeping / useful intervention / needless intervention.
// The rules, first that fits (each row's rule is written beside it, so a reader can regroup):
//   bookkeeping  what the skill or a kit line prescribes, or the mechanics of a merge once decided:
//                kit commands, the next check, archiving, a session a `start` line asked for,
//                a continuing session after a handover, closing what a batch carried, scratch notes.
//   useful       a choice the kit did not make: re-planning (issues, edges), sessions for work the
//                flow did not hold, batches, answers, relays of owner decisions, warnings, queue
//                messages that woke work.
//   needless     an action that could not work or that only undid an earlier one of its own:
//                re-runs that could not pass (lines of its closing script that changed nothing stay bookkeeping, flagged `no effect`),
//                corrections of its own messages, messages that woke a session with nothing to do,
//                the archive of a working session.
//   flag         `wrote code`, `beyond the integration branch`, `own merge path` mark rows the brief asks to list.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { table, toCsv, S, LEDGER, t } from './reader-b-lib.mjs';

const A = table('orchestrator_actions.csv');
const tasks = new Map(table('tasks.csv').map(k => [k.number, k]));
const eff = new Map();
try { for (const r of table('orch-messages-effect.csv', join(S, 'work/b'))) eff.set(r.sent_tool_use_id, r); } catch { /* optional */ }
// full message and prompt text by tool_use id
const text = new Map();
for (const line of readFileSync(join(S, 'flat/session_01A6r7rDuWESmgJ46Y5gygyT.jsonl'), 'utf8').split('\n')) {
  if (!line.includes('"tool_use"')) continue;
  let o; try { o = JSON.parse(line); } catch { continue; }
  for (const b of o.blocks || []) if (b.type === 'tool_use' && b.input) text.set(b.id, b.input.message || b.input.prompt || '');
}
const seenStart = new Map();
const out = [];
for (const a of A) {
  let cls = '', rule = '', kind = '', flag = '';
  const set = (c, r, k = '', f = '') => { cls = c; rule = r; kind = k; flag = f; };
  const B = 'scripted bookkeeping', U = 'useful intervention', N = 'needless intervention';
  const body = text.get(a.tool_use_id) || a.excerpt;
  const turn = Number(a.turn);
  if (a.type === 'kit') {
    if (a.subtype === 'gate') set(B, 'merging one PR by the gate directly', 'direct gate', 'own merge path');
    else if (a.subtype === 'next') set(B, 'reading the plan with kit next', 'kit next');
    else set(B, 'a kit command the skill names', 'kit ' + a.subtype);
  } else if (a.type === 'schedule') set(B, 'step 4, the next check', a.subtype, a.subtype === 'send_later' ? '' : 'trigger tool, not send_later');
  else if (a.type === 'skill') set(B, 'loading the skill');
  else if (a.type === 'archive_session') {
    if (a.n === '1004') set(N, 'archived a session that was working; undone a minute later', 'mistaken archive');
    else set(B, 'archiving a finished session');
  } else if (a.type === 'unarchive_session') set(N, 'undoing its own mistaken archive', 'mistaken archive');
  else if (a.type === 'create_session') {
    let d = {}; try { d = JSON.parse(a.detail); } catch { /* none */ }
    const title = d.title || '';
    const nth = Number(d.nth_session_for_issue || 0);
    const issue = a.target_issue;
    const k = tasks.get(issue);
    if (a.prescribed === 'script') set(B, 'a start line of kit advance asked for it', 'start');
    else if (/^Batch|^Gather|gather/i.test(title)) set(U, 'a batch or gathering session, which the kit has no step for', 'batch', 'own merge path');
    else if (/^Review mends|Second look|^Review \(/i.test(title)) set(U, 'a fix or review session outside the flow\'s revise step', 'review mend');
    else if (/^(Design|Research)/.test(title)) set(U, 'a session the owner asked for', 'owner-asked');
    else if (nth > 1) set(B, 'a continuing session after a handover or a stopped session', 'continuation');
    else if (k && k.in_plan === 'true') set(U, 'a first session for a sub-issue with no start line read: started by hand', 'hand start');
    else set(U, 'a session for an issue outside the plan', 'outside the plan');
  } else if (a.type === 'send_message') {
    const e = eff.get(a.tool_use_id);
    if (a.prescribed === 'script') set(B, 'a kit line asked for it', 'kit line');
    else if (/correct(ing|ion)|change of plan|: a change:|ignore (my|the)|disregard|by mistake|my mistake|I was wrong|not what I|scratch that|instead of what I/i.test(body)) set(N, 'corrects or reverses an earlier message of its own', 'correction');
    else if (e && (e.arrived === 'woke_quiet' || e.arrived === 'quiet' || e.arrived === 'no_turn' || (e.substantive_calls === '0' && /^woke/.test(e.arrived)))) set(N, 'woke a session that then did nothing', 'woke quiet');
    else if (/usage limit/i.test(body)) set(U, 'warns of the usage limit', 'limit warning');
    else if (/owner (has |)(decided|says|said|wants|asked|answered)|the owner's (decision|answer)/i.test(body)) set(U, 'relays an owner decision', 'relay');
    else if (/merged|merge (the base|integration|`?integration)|regenerat|you are next|your turn|is next|goes in (first|next)|after #?\d+ (merges|is in)/i.test(body)) set(U, 'merge-queue traffic by hand: who merges the base and regenerates next', 'queue');
    else if (/you asked|your question|to answer|answer:|yes[,:.]|no[,:.] /i.test(body)) set(U, 'answers a worker', 'answer');
    else set(U, 'tells one session what another session or branch changed, or what to do next', 'coordination');
  } else if (a.type === 'github_write') {
    const s = a.subtype;
    if (s === 'pr_closed' || s === 'issue_comment' || s === 'issue_closed') {
      if (/at another time|not found/.test(a.github_match)) set(B, 'a line of its own closing script that changed nothing on GitHub (the gate failed first, or the script ran again)', 'no effect', 'no effect');
      else if (s === 'issue_comment' && /owner/i.test(a.excerpt + a.detail)) set(U, 'records an owner decision on the issue', 'owner decision');
      else set(B, s === 'issue_comment' ? 'a comment its closing or filing script writes' : 'closing what a merge or batch carried', s, s === 'pr_closed' ? 'own merge path' : '');
    } else if (s === 'ci_rerun') set(N, 'a re-run of kit / pr reads the old description and fails again', 'ci rerun');
    else if (s === 'pr_created') {
      if (a.prescribed === 'skill') set(B, 'step 5, the final PR');
      else set(U, 'opened its own PR with a code change', 'own PR', 'wrote code');
    } else if (s === 'pr_edited') set(U, 'edited a PR description itself', 'pr edit', turn > 300 ? '' : 'beyond the integration branch');
    else set(U, 're-planning: ' + s.replace(/_/g, ' '), 'replan');
  } else if (a.type === 'own_script') set(B, 'its own script for merging or closing', a.subtype, 'own merge path');
  else if (a.type === 'file_edit') {
    if (a.subtype === 'sed -i' && turn === 19) set(U, 'edited the repo\'s code and docs itself (the bundle budget)', 'own PR', 'wrote code');
    else set(B, 'scratch notes and scripts outside the repo', 'scratch');
  } else if (a.type === 'git_local' || a.type === 'git_write') {
    if (turn === 19) set(U, 'committed and pushed its own change', 'own PR', 'wrote code');
    else set(U, 'ran git itself in a worktree', 'own check', 'beyond the integration branch');
  } else if (a.type === 'subagent') set(a.subtype === 'web-fetch' ? U : B, a.subtype === 'web-fetch' ? 'looked up a license for an owner question' : 'a subagent for counting');
  else if (a.type === 'session_tool_other') {
    if (a.subtype === 'update_environment') set(U, 'added a network host the owner asked for', 'environment', 'beyond the integration branch');
    else set(B, 'reading or naming session state', a.subtype);
  } else if (a.type === 'task_stop') set(B, 'stopping its own background task');
  else set(B, 'other');
  // a second kit advance or gate in the same turn on the same target is counted as bookkeeping; duplicates are counted below, not reclassed
  out.push({ ...a, class: cls, class_rule: rule, kind, flag });
}
const cols = Object.keys(out[0]);
writeFileSync(join(LEDGER, 'orchestrator_actions-judged.csv'), toCsv(out, cols));
const count = (rows, f) => { const c = {}; for (const r of rows) { const k = f(r); c[k] = (c[k] || 0) + 1; } return Object.entries(c).sort((x, y) => y[1] - x[1]); };
console.log('rows', out.length);
for (const [k, v] of count(out, r => r.class)) console.log(String(v).padStart(5), k, (100 * v / out.length).toFixed(1) + '%');
console.log('\nby class, type and kind');
for (const [k, v] of count(out, r => [r.class, r.type, r.kind].join(' | '))) console.log(String(v).padStart(5), k);
console.log('\nflags');
for (const [k, v] of count(out.filter(r => r.flag), r => r.flag)) console.log(String(v).padStart(5), k);
console.log('\nby period (class share)');
const per = (r) => t(r.time) < t('2026-12-25T10:28:00Z') ? '1 to first compaction' : t(r.time) < t('2026-12-26T00:53:00Z') ? '2 to second' : t(r.time) < t('2026-12-26T07:11:00Z') ? '3 to third' : t(r.time) < t('2026-12-26T15:19:00Z') ? '4 to fourth' : '5 after';
for (const [k, v] of count(out, r => per(r) + ' | ' + r.class).sort()) console.log(String(v).padStart(5), k);
console.log('\nwrote code or went beyond the integration branch:');
for (const r of out.filter(r => /wrote code|beyond/.test(r.flag))) console.log(' n=' + r.n, r.time.slice(5, 19), 'turn', r.turn, r.type, r.subtype, '|', r.flag, '|', r.excerpt.slice(0, 90).replace(/\s+/g, ' '));
