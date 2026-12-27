#!/usr/bin/env node
// Builds the session half of the ledger: one pass over every build session's saved events.
//
//   LEDGER_RAW=<raw folder> node sessions-ledger.mjs
//
// Writes, in LEDGER (default ../ledger):
//   sessions.csv  turns.csv  session_tokens.csv  calls_by_context.csv  compactions.csv
//   hooks.csv  waits.csv  session_links.csv  kit_versions.csv  kit_commits.csv  kit_evidence.csv
// and, in BIG (default RAW/../big): calls.csv (one row per API call), waits_commands.csv.
//
// It judges nothing. Each column is measured (copied from an event field) or derived (by a
// rule); ledger/README.sessions.md says which, with the rule. Rerunnable: it reads only RAW
// and the agent-kit git history, and overwrites its own files.

import { join } from 'node:path';
import {
  BIG, LEDGER, WAIT_PATTERNS, WAIT_TOOLS, buildIndex, excerpt, getSession, isSubstantive, modelTotals, parseSession,
  seconds, shellOnly, short, sleepLiteral, sum, tally, toolSeconds, uniq, wakeOf, writeCsv,
} from './sessions-lib.mjs';
import { headAt, kitEvidence, kitHistory, kitRange, stampCommits } from './sessions-kit.mjs';

const { orchestrator, sessions: listed } = buildIndex();
const BAND = 50_000;
// scripts/lib/policy.mjs `budget` from kit commit 0d7fac3 on (300,000 before it); core's
// .agents/kit.json sets none, so this default is the budget the hook compares against.
const DEFAULT_BUDGET = 500_000;
const NOTIFIED = new Set(['session_message', 'github_event', 'scheduled_checkin', 'task_notification', 'subagent_report']);
const BASE_BRANCH = /^(main|master|HEAD|integration\/.*)$/;

// ---------------------------------------------------------------- rules

// budget.mjs acts only where the first prompt has this line (scripts/hooks/context.mjs).
const BUDGET_ROLE = /^kit-role: (worker|review)\s*$/m;
// The budget hook's notice as it is rendered, and how sessions spoke of it.
const BUDGET_NOTICE = /This session holds \d+k tokens of context, past its budget of \d+k\. Hand over now\./;
const BUDGET_MENTION = /context budget|\b(its|my|the|session's) budget\b|budget of \d+k|hand over now|\bout of room\b|at my limit for this session/i;
const QUICK_CHECK_BLOCK = /fails on the work so far/;
const HANDOVER_LINE = /^[\s>*`_]*Status: handed over[\s*`_.]*$/m;
const VERDICT_LINE = /^[\s>*`_]*Verdict: (\w+)[\s*`_.]*$/gm;
const COMMENT_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/(\d+)#issuecomment-(\d+)/g;
// A command that opens a pull request: `gh pr create`, or a POST to .../pulls (gh api posts when given a field or a body).
const OPENS_PR = /\bgh\s+pr\s+create\b|\bgh\s+api\b(?=[^\n|;&]*(-X\s*POST|--method[\s=]+POST|\s-[fF]\s|\s--(raw-)?field\s|\s--input\s))[^\n|;&]*\/pulls(\s|$)/;
const PUSHES = /(^|[\s;&|(])git\s+(-C\s+\S+\s+)?push\b/;
const POSTS_COMMENT = /\bgh\s+(issue|pr)\s+comment\b|\bgh\s+api\b[^\n]*comments\b[^\n]*(-X\s*POST|--method[\s=]+POST|\s-[fF]\s|\s--(raw-)?field\s|\s--input\s)|\bgh\s+api\b[^\n]*(-X\s*POST|--method[\s=]+POST|\s-[fF]\s|\s--input\s)[^\n]*comments\b/;

function numbers(text) {
  const issues = new Set();
  const prs = new Set();
  const source = String(text || '');
  for (const match of source.matchAll(/#(\d+) to #(\d+)/g)) {
    const [from, to] = [Number(match[1]), Number(match[2])];
    if (to > from && to - from <= 30) for (let n = from; n <= to; n += 1) issues.add(n);
  }
  for (const match of source.matchAll(/\bPRs?\s+#?(\d+)|\/pull\/(\d+)/g)) prs.add(Number(match[1] || match[2]));
  for (const match of source.matchAll(/(?<!PR\s)(?<!PRs\s)#(\d+)\b|\/issues\/(\d+)/g)) issues.add(Number(match[1] || match[2]));
  return { issues: [...issues].sort((a, b) => a - b), prs: [...prs].sort((a, b) => a - b) };
}

function roleOf(id, title, prompt, kitRole, branches) {
  const body = (prompt || '').replace(/^kit-role:.*\n+/, '');
  const head = body.slice(0, 600);
  if (id === orchestrator) return ['orchestrator', 'the session the index names as the orchestrator'];
  if (/^review(er)?$/.test(kitRole)) return ['reviewer', `kit-role: ${kitRole}`];
  if (/^Batch \d|\bgather(?!ed)/i.test(title) || /^In `[\w./-]+`, land /.test(body) || /^(Go on gathering|Gather) the mends/.test(body)) return ['batch_or_gather', 'title "Batch N" or "gather", or prompt "land ... PRs as one" or "Gather the mends"'];
  if (/^(Research|Design):|\bSpike\b/.test(title) || /^(Answer the question in|Research task)/.test(body) || /asked for this session/.test(head)) return ['research_or_design', 'title "Research:", "Design:" or "Spike", or prompt "Answer the question in" or "Research task"'];
  if (kitRole === 'worker') {
    if (/Fix the .*review's findings|^Review mends|^Review \(\d/.test(title) || /Fix the findings in|review of (plan #\d+'s|the whole) build found|mends? (of|from) the review|what the second look\b|last mends of plan/i.test(head)) return ['fixer', 'kit-role: worker, and title or prompt says it mends what a review found'];
    const reviewBranch = branches.find((name) => /^review\//.test(name));
    if (reviewBranch) return ['fixer', `kit-role: worker, and its branch is ${reviewBranch}`];
    return ['worker', 'kit-role: worker'];
  }
  return ['other', kitRole ? `kit-role: ${kitRole}` : 'no kit-role line'];
}

// A title's place in a numbered run of sessions on one task: "(2)", "(3b)", "Review mends 7c".
function titleSeries(title) {
  const mends = /^Review mends (\d+)([a-z])?\b/.exec(title);
  if (mends) return { key: `review mends ${mends[1]}`, seq: mends[2] ? mends[2].charCodeAt(0) - 96 : 1 };
  const numbered = /^(.*?)\s*\((\d+)([a-z])?\)/.exec(title);
  const issues = numbers(title).issues;
  if (numbered) {
    const lead = numbers(numbered[1]).issues;
    const key = lead.length ? lead.map((n) => `#${n}`).join(' ') : numbered[1].toLowerCase().replace(/[:,].*$/, '').trim();
    return { key, seq: Number(numbered[2]) + (numbered[3] ? (numbered[3].charCodeAt(0) - 96) / 100 : 0) };
  }
  const head = /^((?:#\d+\s+)+)/.exec(title);
  if (head && issues.length) return { key: numbers(head[1]).issues.map((n) => `#${n}`).join(' '), seq: 1 };
  if (/\bgather(?!ed)/i.test(title)) return { key: title.toLowerCase().replace(/[:,].*$/, '').replace(/^(.*gather).*$/, '$1').trim(), seq: 1 };
  return null;
}

const iso = (time) => (time ? time.replace(/\.\d+Z$/, 'Z') : '');
const round = (value, places = 2) => (value === '' || value === undefined ? '' : Math.round(value * 10 ** places) / 10 ** places);
const byModel = (usage) => Object.entries(usage || {}).map(([model, u]) => `${model}=${u.inputTokens || 0}/${u.cacheReadInputTokens || 0}/${u.cacheCreationInputTokens || 0}/${u.outputTokens || 0}`).join(';');

// ---------------------------------------------------------------- pass 1: read every session

const rows = [];
const turnRows = [];
const callRows = [];
const tokenRows = [];
const compactionRows = [];
const hookRows = [];
const waitRows = [];
const waitCommandRows = [];
const kitEvidenceRows = [];
const kitCopyRows = [];
const bands = new Map();
const comments = new Map(); // comment id -> { session, t, handover, issue }
const parsed = [];

for (const entry of listed) {
  const id = entry.id;
  const platform = getSession(id) || {};
  const meta = platform.external_metadata || {};
  const context = platform.session_context || {};
  const session = parseSession(id);
  const title = platform.title || entry.title || '';
  const prompt = session.prompt?.text || '';
  const kitRole = (/^kit-role:[ \t]*(\S+)/m.exec(prompt) || [])[1] || '';
  const branchMap = Object.values(meta.checkout_commits || {}).reduce((all, repo) => ({ ...all, ...repo }), {});
  const branches = Object.keys(branchMap);
  const currentBranch = Object.values(meta.current_branches || {})[0] || '';
  const [role, roleRule] = roleOf(id, title, prompt, kitRole, uniq([...branches, currentBranch].filter(Boolean)));
  const mainCalls = session.calls.filter((call) => !call.agent);
  const subCalls = session.calls.filter((call) => call.agent);
  const turns = session.turns;

  // ---- turns
  let lastSubstantiveTurn = -1;
  let lastSubstantiveAt = '';
  const turnFacts = turns.map((turn, index) => {
    const wake = wakeOf(turn, index === 0);
    const used = modelTotals(turn.usage_turn);
    const substantive = turn.toolUses.map(isSubstantive).filter(Boolean);
    if (substantive.length) {
      lastSubstantiveTurn = index;
      lastSubstantiveAt = turn.t;
    }
    const all = [...turn.calls, ...turn.subCalls];
    return { turn, wake, used, substantive, all };
  });
  let apiBefore = 0;
  for (const { turn, wake, used, substantive, all } of turnFacts) {
    // duration_api_ms is a running total for the session; a turn's share is what it added.
    const apiSeconds = Math.max(0, turn.duration_api_ms - apiBefore) / 1000;
    apiBefore = Math.max(apiBefore, turn.duration_api_ms);
    turnRows.push({
      session_id: id,
      short: short(id),
      role,
      turn: turn.index,
      result_index: turn.result_index ?? '',
      start: iso(new Date(Date.parse(turn.t) - turn.duration_ms).toISOString()),
      end: iso(turn.t),
      duration_s: round(turn.duration_ms / 1000, 1),
      duration_api_s: round(apiSeconds, 1),
      wake: wake.wake,
      wake_evidence: wake.evidence,
      wake_detail: excerpt(wake.detail),
      wake_inputs: wake.all,
      midturn_inputs: tally(turn.mid, (input) => input.type),
      result_origin: turn.origin,
      api_calls: turn.calls.length,
      api_calls_subagent: turn.subCalls.length,
      begun_message_ids: turn.begunIds.length,
      num_turns_field: turn.num_turns ?? '',
      input: used.input,
      cache_read: used.cache_read,
      cache_write: used.cache_write,
      output: used.output,
      thinking: used.thinking,
      cost_usd: round(used.cost, 4),
      models: Object.keys(turn.usage_turn).join(';'),
      calls_input: sum(all, (call) => call.in),
      calls_cache_read: sum(all, (call) => call.read),
      calls_cache_write: sum(all, (call) => call.write),
      context_end: turn.context_end || '',
      context_last_main_call: turn.calls.length ? turn.calls.at(-1).context : '',
      is_error: turn.is_error,
      subtype: turn.subtype,
      terminal_reason: turn.terminal_reason,
      api_error_status: turn.api_error_status,
      permission_denials: turn.permission_denials,
      next_turn_queued: turn.next_turn_queued,
      tool_calls: turn.toolUses.length,
      substantive_calls: substantive.length,
      after_last_substantive: turn.index > lastSubstantiveTurn,
      closing_excerpt: excerpt(turn.text || turn.texts.at(-1)?.text || ''),
    });
  }

  // ---- calls, and the bands of context they fell in
  for (const call of session.calls) {
    const band = Math.floor(call.context / BAND) * BAND;
    callRows.push({
      session_id: id, short: short(id), role, turn: call.turn, time: iso(call.t), msg_id: call.id, model: call.model, agent: call.agent ? 'subagent' : 'main',
      agent_type: call.agent_type, agent_id: call.agent, input: call.in, cache_read: call.read, cache_write: call.write, cache_write_1h: call.write_1h, cache_write_5m: call.write_5m,
      output_at_stream_start: call.out, context: call.context, band, tools: uniq(call.tools).join(';'),
    });
    const key = [role, call.model, call.agent ? 'subagent' : 'main', band].join('\t');
    const cellOf = bands.get(key) || { calls: 0, input: 0, cache_read: 0, cache_write: 0, output_at_stream_start: 0, context_sum: 0, sessions: new Set() };
    cellOf.calls += 1;
    cellOf.input += call.in;
    cellOf.cache_read += call.read;
    cellOf.cache_write += call.write;
    cellOf.output_at_stream_start += call.out;
    cellOf.context_sum += call.context;
    cellOf.sessions.add(id);
    bands.set(key, cellOf);
  }

  // ---- tokens, four ways
  const lastTurn = turns.at(-1);
  const fromResult = modelTotals(lastTurn?.usage_total);
  const fromTurns = { input: 0, cache_read: 0, cache_write: 0, output: 0, thinking: 0, cost: 0 };
  const turnsByModel = {};
  for (const turn of turns) {
    for (const [model, u] of Object.entries(turn.usage_turn)) {
      const m = (turnsByModel[model] ||= { inputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, outputTokens: 0, thinkingTokens: 0, costUSD: 0 });
      for (const key of Object.keys(m)) m[key] += u[key] || 0;
    }
  }
  Object.assign(fromTurns, modelTotals(turnsByModel));
  const callsByModel = {};
  for (const call of session.calls) {
    const m = (callsByModel[call.model] ||= { inputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, outputTokens: 0, calls: 0 });
    m.inputTokens += call.in;
    m.cacheReadInputTokens += call.read;
    m.cacheCreationInputTokens += call.write;
    m.outputTokens += call.out;
    m.calls += 1;
  }
  const fromCalls = modelTotals(callsByModel);
  const usage = meta.usage || {};
  for (const [model, u] of Object.entries(lastTurn?.usage_total || {})) tokenRows.push({ session_id: id, short: short(id), role, source: 'last_result', model, input: u.inputTokens || 0, cache_read: u.cacheReadInputTokens || 0, cache_write: u.cacheCreationInputTokens || 0, output: u.outputTokens || 0, thinking: u.thinkingTokens || 0, cost_usd: round(u.costUSD || 0, 4), calls: '' });
  for (const [model, u] of Object.entries(turnsByModel)) tokenRows.push({ session_id: id, short: short(id), role, source: 'turns_sum', model, input: u.inputTokens, cache_read: u.cacheReadInputTokens, cache_write: u.cacheCreationInputTokens, output: u.outputTokens, thinking: u.thinkingTokens, cost_usd: round(u.costUSD, 4), calls: '' });
  for (const [model, u] of Object.entries(callsByModel)) tokenRows.push({ session_id: id, short: short(id), role, source: 'calls_sum', model, input: u.inputTokens, cache_read: u.cacheReadInputTokens, cache_write: u.cacheCreationInputTokens, output: '', thinking: '', cost_usd: '', calls: u.calls });
  if (meta.usage) tokenRows.push({ session_id: id, short: short(id), role, source: 'platform', model: '', input: usage.input_tokens, cache_read: usage.cache_read_tokens, cache_write: usage.cache_write_tokens, output: usage.output_tokens, thinking: '', cost_usd: round(usage.cost_usd, 4), calls: '' });
  // Best figure: the largest any source saw. No source can overcount (each adds up real calls);
  // each can miss some: results miss a turn that never reported, calls miss requests that leave no event.
  const best = {
    input: Math.max(fromResult.input, fromTurns.input, fromCalls.input, usage.input_tokens || 0),
    cache_read: Math.max(fromResult.cache_read, fromTurns.cache_read, fromCalls.cache_read, usage.cache_read_tokens || 0),
    cache_write: Math.max(fromResult.cache_write, fromTurns.cache_write, fromCalls.cache_write, usage.cache_write_tokens || 0),
    output: Math.max(fromResult.output, fromTurns.output, usage.output_tokens || 0),
  };

  // ---- compactions
  const compactions = [];
  const summaries = session.inserts.filter((insert) => insert.type === 'compaction_summary');
  for (const summary of summaries) {
    const after = mainCalls.find((call) => call.t > summary.t);
    const before = [...mainCalls].reverse().find((call) => call.t <= summary.t);
    compactions.push({ t: summary.t, by: 'summary_text', before: before?.context ?? '', after: after?.context ?? '', chars: summary.text.length, turn: summary.turn });
  }
  for (let i = 1; i < mainCalls.length; i += 1) {
    const [previous, call] = [mainCalls[i - 1], mainCalls[i]];
    if (!(call.context < previous.context * 0.6 && previous.context - call.context >= 100_000)) continue;
    const known = compactions.find((item) => item.by.startsWith('summary_text') && item.t >= previous.t && item.t <= call.t);
    if (known) known.by = 'summary_text+context_drop';
    else compactions.push({ t: call.t, by: 'context_drop', before: previous.context, after: call.context, chars: '', turn: call.turn });
  }
  compactions.sort((a, b) => a.t.localeCompare(b.t));
  for (const item of compactions) {
    const state = [...session.autocompact].reverse().find((s) => s.t <= item.t) || session.autocompact[0] || {};
    compactionRows.push({ session_id: id, short: short(id), role, time: iso(item.t), turn: item.turn, detected_by: item.by, context_before: item.before, context_after: item.after, summary_chars: item.chars, autocompact_threshold: state.threshold ?? '', autocompact_source: state.source ?? '' });
  }

  // ---- what the session wrote, as far as "how it ended" and the links need
  const prsOpened = new Map(); // number -> { t, how }
  const pushes = [];
  const handoverBodies = [];
  const verdicts = [];
  const posted = [];
  const openPr = (number, t, how) => {
    const key = String(number);
    if (!prsOpened.has(key)) prsOpened.set(key, { t, how });
  };
  for (const published of session.published) if (published.action === 'created') openPr(published.identifier, published.t, 'published_event');
  for (const use of session.toolUses) {
    const op = use.result?.meta && typeof use.result.meta === 'object' ? use.result.meta.gitOperation : null;
    const shell = use.name === 'Bash' ? shellOnly(use.input.command) : '';
    if (op?.pr?.action === 'created') openPr(op.pr.number, use.result.t, 'git_operation');
    else if (shell && use.result && OPENS_PR.test(shell) && !use.result.text.startsWith('Permission to use')) {
      // The platform's own notice of the PR, when one came while the command ran; else the number the
      // command printed: a line that is a pull URL, or a number with its pull URL, or only a number,
      // or only "PR <number>"; a failed command counts only with a pull URL.
      const noticed = session.published.some((published) => published.action === 'created' && published.t >= use.t && Date.parse(published.t) <= Date.parse(use.result.t) + 15_000);
      const text = use.result.text;
      const number = (/^\s*https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)\s*$/m.exec(text)
        || /^\s*(\d{1,6})\s+https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\1\b/m.exec(text)
        || (!use.result.is_error && (/^\s*(\d{1,6})\s*$/m.exec(text) || /^\s*PR\s+#?(\d{1,6})\s*$/im.exec(text)))
        || [])[1];
      if (number && !noticed) openPr(number, use.result.t, 'create_command_output');
    }
    if (op?.push) pushes.push({ t: use.result.t, branch: op.push.branch || '', how: 'git_operation' });
    else if (shell && use.result && !use.result.is_error && PUSHES.test(shell)) pushes.push({ t: use.result.t, branch: '', how: 'push_command' });
    const written = use.name === 'Write' ? use.input.content || '' : use.name === 'Bash' ? use.input.command || '' : '';
    if (written && HANDOVER_LINE.test(written)) handoverBodies.push({ t: use.t, tool: use.name });
    for (const match of written.matchAll(VERDICT_LINE)) verdicts.push(match[1]);
    if (shell && use.result && !use.result.is_error && POSTS_COMMENT.test(shell)) {
      for (const match of use.result.text.matchAll(COMMENT_URL)) posted.push({ t: use.result.t, issue: match[1], comment: match[2], inline: HANDOVER_LINE.test(use.input.command || '') });
    }
  }
  // A posted comment is a handover when its own command holds the line, or it is the first
  // comment posted after a body with the line was written.
  for (const body of handoverBodies) {
    const next = posted.find((post) => post.t >= body.t && !post.handover);
    if (next) next.handover = true;
  }
  for (const post of posted) {
    if (post.inline) post.handover = true;
    const known = comments.get(post.comment);
    if (!known || post.t < known.t) comments.set(post.comment, { session: id, t: post.t, handover: Boolean(post.handover), issue: post.issue });
  }

  // ---- how it ended
  const lastHandover = handoverBodies.at(-1)?.t || '';
  const lastPr = [...prsOpened.values()].map((pr) => pr.t).sort().at(-1) || '';
  const finalText = session.tail.texts.at(-1)?.text || lastTurn?.text || session.texts.at(-1)?.text || '';
  // What its writes show, whatever state the last turn ended in.
  let endedWork;
  let endedRule;
  if (lastHandover && lastHandover >= lastPr) [endedWork, endedRule] = ['handed_over', 'wrote a body with the line "Status: handed over", after any PR it opened'];
  else if (prsOpened.size) [endedWork, endedRule] = ['opened_pr', lastHandover ? 'opened a PR after its last handover body' : 'opened a PR'];
  else if (pushes.length) [endedWork, endedRule] = ['pushed_no_pr', 'pushed, and opened no PR'];
  else [endedWork, endedRule] = ['reported_only', 'no push, PR or handover body'];
  const lastState = !turns.length ? 'no_result' : session.callsAfterLastResult ? 'calls_after_last_result' : lastTurn.is_error ? 'error' : 'success';
  let ended = endedWork;
  if (lastTurn?.is_error && String(lastTurn.api_error_status) === '429') [ended, endedRule] = ['usage_limit', `the last result is an API error 429; before it: ${endedRule}`];
  else if (lastTurn?.is_error) [ended, endedRule] = ['failed', `the last result is an error (${lastTurn.terminal_reason || lastTurn.subtype}); before it: ${endedRule}`];

  // ---- rate limits, errors, subagents
  const fiveHour = session.rateLimits.map((limit) => Number(limit.five_hour)).filter((n) => !Number.isNaN(n));
  const sevenDay = session.rateLimits.map((limit) => Number(limit.seven_day)).filter((n) => !Number.isNaN(n) && n > 0);
  const agentCalls = session.toolUses.filter((use) => use.name === 'Agent' || use.name === 'Task').length;
  let spawnedResults = 0;
  let epochMax = 0;
  for (const turn of turns) {
    if (turn.result_index === 0) {
      spawnedResults += epochMax;
      epochMax = 0;
    }
    epochMax = Math.max(epochMax, turn.subagents_spawned);
  }
  spawnedResults += epochMax;

  // ---- kit
  const kit = kitEvidence(session);
  const weighed = (item) => item.how !== 'bash_cat_partial';
  const copyRanges = kit.copies.map((copy) => ({ ...copy, ...kitRange(kit.evidence.filter((item) => item.copy === copy.index)), evidence: tally(kit.evidence.filter((item) => item.copy === copy.index && weighed(item)), (item) => `${item.how}${item.hits.length ? '' : '(no match)'}`) }));
  const range = copyRanges[0];
  const laterRanges = copyRanges.slice(1);
  {
    const { commits } = kitHistory();
    for (const item of kit.evidence) kitEvidenceRows.push({ session_id: id, short: short(id), role, time: iso(item.t), copy: item.copy, how: item.how, plugin_dir: item.dir, path: item.path, matched_first: item.hits.length ? commits[item.hits[0]].short : '', matched_last: item.hits.length ? commits[item.hits.at(-1)].short : '', matched_commits: item.hits.length, note: item.note || '' });
    for (const copy of copyRanges) kitCopyRows.push({ session_id: id, short: short(id), role, copy: copy.index, plugin_dir: copy.dir, held_from: copy.index === 1 ? iso(session.first) : iso(copy.from), kit_range_first: copy.first, kit_range_last: copy.last, commits_in_range: copy.positions.length, evidence: copy.evidence || 'none', conflict: copy.conflict, session_created_at: iso(platform.created_at || entry.created_at) });
  }
  const stamp = kit.stamps[0];

  // ---- hooks
  const firstInit = session.inits[0] || {};
  const stopFeedback = session.inserts.filter((insert) => insert.type === 'hook_feedback');
  const quickBlocks = stopFeedback.filter((insert) => QUICK_CHECK_BLOCK.test(insert.text));
  const otherStops = stopFeedback.filter((insert) => !QUICK_CHECK_BLOCK.test(insert.text));
  const noticeTexts = [];
  for (const insert of session.inserts) if (BUDGET_NOTICE.test(insert.text)) noticeTexts.push({ t: insert.t, context: insert.context_before });
  for (const use of session.toolUses) if (use.result && BUDGET_NOTICE.test(use.result.text)) noticeTexts.push({ t: use.result.t, context: use.call.context });
  const mentions = session.texts.filter((said) => BUDGET_MENTION.test(said.text));
  const crossed = mainCalls.find((call) => call.context + call.out >= DEFAULT_BUDGET);
  const bashAfterCrossing = crossed ? session.toolUses.filter((use) => use.name === 'Bash' && use.result && use.t >= crossed.t) : [];
  const bashAfterCross = bashAfterCrossing[0] || null;
  const mentionAfter = crossed ? mentions.find((said) => said.t >= crossed.t) : null;
  const startProgress = session.hookProgress.filter((progress) => progress.hook_event === 'SessionStart');
  const skillTimes = (name) => session.inserts.filter((insert) => insert.type === 'skill' && new RegExp(`/skills/${name}\\b`).test(insert.text.split('\n')[0])).map((insert) => insert.t);
  hookRows.push({
    session_id: id,
    short: short(id),
    role,
    kit_role_line: kitRole,
    budget_hook_applies: prompt ? BUDGET_ROLE.test(prompt) : '',
    stamp_lines: kit.stamps.length,
    stamp_first_time: iso(stamp?.t),
    stamp: stamp?.stamp || '',
    session_start_progress_events: startProgress.length,
    session_start_first_time: iso(startProgress[0]?.t),
    session_start_output: excerpt(startProgress[0]?.output),
    startup_hooks_source: firstInit.hooks_source || '',
    startup_plugin_hooks_ms: firstInit.hooks_origin_ms?.mounted_plugin ?? '',
    budget_notice_texts: noticeTexts.length,
    budget_notice_first_time: iso(noticeTexts[0]?.t),
    budget_notice_context: noticeTexts[0]?.context ?? '',
    crossed_default_budget_time: iso(crossed?.t),
    crossed_default_budget_context: crossed?.context ?? '',
    calls_after_crossing: crossed ? mainCalls.filter((call) => call.t > crossed.t).length : '',
    bash_results_after_crossing: crossed ? bashAfterCrossing.length : '',
    first_bash_result_after_crossing: iso(bashAfterCross?.result.t),
    budget_mentions: mentions.length,
    budget_mention_first_time: iso(mentions[0]?.t),
    budget_mention_first_context: mentions[0]?.call.context ?? '',
    budget_mention_after_crossing_time: iso(mentionAfter?.t),
    budget_mention_after_crossing_context: mentionAfter?.call.context ?? '',
    budget_mention_after_crossing_excerpt: excerpt(mentionAfter?.text),
    handover_skill_first_time: iso(skillTimes('handover')[0]),
    stop_feedback_total: stopFeedback.length,
    stop_feedback_quick_checks: quickBlocks.length,
    stop_feedback_other: otherStops.length,
    stop_feedback_first_time: iso(stopFeedback[0]?.t),
    stop_feedback_other_kinds: tally(otherStops, (insert) => excerpt(insert.text.replace(/^Stop hook feedback:\s*/, '').replace(/\d+/g, 'N').replace(/'[^']*'/g, "'…'"), 60)),
    stop_hook_error_notifications: session.notifications.filter((note) => note.key === 'stop-hook-error').length,
    traces: [kit.stamps.length && 'stamp_line', startProgress.length && 'session_start_progress', noticeTexts.length && 'budget_notice_text', mentionAfter && BUDGET_ROLE.test(prompt) && 'budget_mentioned_after_crossing', quickBlocks.length && 'quick_checks_block'].filter(Boolean).join(';'),
  });

  // ---- waits
  const kindsOfWait = Object.keys(WAIT_PATTERNS);
  const wait = Object.fromEntries(kindsOfWait.map((kind) => [kind, { n: 0, s: 0 }]));
  const idle = { fg: { n: 0, s: 0 }, bg: { n: 0, s: 0 }, literal: 0, tools: 0, toolSeconds: 0 };
  for (const use of session.toolUses) {
    if (WAIT_TOOLS.has(use.name)) {
      idle.tools += 1;
      idle.toolSeconds += toolSeconds(session, use).seconds;
      continue;
    }
    if (use.name !== 'Bash') continue;
    const shell = shellOnly(use.input.command);
    const kinds = kindsOfWait.filter((kind) => WAIT_PATTERNS[kind].test(shell));
    if (!kinds.length) continue;
    const took = toolSeconds(session, use);
    const background = Boolean(use.input.run_in_background);
    for (const kind of kinds) {
      wait[kind].n += 1;
      wait[kind].s += took.seconds;
    }
    // Sleeping: the command sleeps, alone or in a loop.
    const sleeps = kinds.includes('sleep');
    const loops = kinds.includes('poll_loop');
    const literal = sleeps && !loops ? sleepLiteral(shell) : 0;
    if (sleeps) {
      const side = background ? idle.bg : idle.fg;
      side.n += 1;
      side.s += took.seconds;
      idle.literal += Math.min(literal, took.seconds || literal);
    }
    waitCommandRows.push({ session_id: id, short: short(id), role, turn: use.turn, time: iso(use.t), kinds: kinds.join(';'), seconds: round(took.seconds, 1), seconds_source: took.source, sleep_literal_seconds: literal || '', background, context: use.call.context, command: excerpt(use.input.command) });
  }
  const notified = turnFacts.filter(({ wake }) => NOTIFIED.has(wake.wake));
  const postWork = notified.filter(({ turn }) => turn.index > lastSubstantiveTurn && lastSubstantiveTurn >= 0);
  const quiet = notified.filter(({ substantive }) => substantive.length === 0);
  const tokensOf = (list) => ({ input: sum(list, (x) => x.used.input), cache_read: sum(list, (x) => x.used.cache_read), cache_write: sum(list, (x) => x.used.cache_write), output: sum(list, (x) => x.used.output), cost: sum(list, (x) => x.used.cost), seconds: sum(list, (x) => x.turn.duration_ms) / 1000 });
  const post = tokensOf(postWork);
  const quietTokens = tokensOf(quiet);
  const count = (name) => session.toolUses.filter((use) => use.name === name).length;
  waitRows.push({
    session_id: id, short: short(id), role,
    sleep_commands: wait.sleep.n, sleep_command_seconds: round(wait.sleep.s, 1),
    sleep_foreground_commands: idle.fg.n, sleep_foreground_seconds: round(idle.fg.s, 1),
    sleep_background_commands: idle.bg.n, sleep_background_seconds: round(idle.bg.s, 1),
    sleep_literal_seconds: round(idle.literal, 1),
    poll_loop_commands: wait.poll_loop.n, poll_loop_seconds: round(wait.poll_loop.s, 1),
    ci_read_commands: wait.ci_read.n, ci_read_seconds: round(wait.ci_read.s, 1),
    pr_read_commands: wait.pr_read.n, pr_read_seconds: round(wait.pr_read.s, 1),
    task_output_read_commands: wait.task_output_read.n,
    job_wait_commands: wait.job_wait.n, job_wait_seconds: round(wait.job_wait.s, 1),
    wait_tool_calls: idle.tools, wait_tool_seconds: round(idle.toolSeconds, 1),
    send_later_calls: count('mcp__claude-code-remote__send_later'), create_trigger_calls: count('mcp__claude-code-remote__create_trigger'),
    subscribe_pr_calls: count('mcp__claude-code-remote__subscribe_pr_activity'), unsubscribe_pr_calls: count('mcp__claude-code-remote__unsubscribe_pr_activity'),
    read_notifications_calls: count('ReadNotifications'),
    turns: turns.length,
    turns_by_wake: tally(turnFacts, ({ wake }) => wake.wake),
    notified_turns: notified.length,
    last_substantive_turn: lastSubstantiveTurn >= 0 ? lastSubstantiveTurn : '',
    last_substantive_end: iso(lastSubstantiveAt),
    post_work_turns: postWork.length, post_work_by_wake: tally(postWork, ({ wake }) => wake.wake), post_work_seconds: round(post.seconds, 1),
    post_work_input: post.input, post_work_cache_read: post.cache_read, post_work_cache_write: post.cache_write, post_work_output: post.output, post_work_cost_usd: round(post.cost, 4),
    post_work_messages_sent: sum(postWork, ({ turn }) => turn.toolUses.filter((use) => use.name === 'mcp__claude-code-remote__send_message').length),
    quiet_notified_turns: quiet.length, quiet_notified_by_wake: tally(quiet, ({ wake }) => wake.wake), quiet_notified_seconds: round(quietTokens.seconds, 1),
    quiet_notified_input: quietTokens.input, quiet_notified_cache_read: quietTokens.cache_read, quiet_notified_cache_write: quietTokens.cache_write, quiet_notified_output: quietTokens.output, quiet_notified_cost_usd: round(quietTokens.cost, 4),
  });

  // ---- the session's row
  const peak = mainCalls.reduce((top, call) => (call.context > (top?.context ?? -1) ? call : top), null);
  const titleNumbers = numbers(title);
  const promptNumbers = numbers(prompt);
  const thresholds = uniq(session.autocompact.map((state) => state.threshold).filter((n) => n !== undefined));
  const skills = session.inserts.filter((insert) => insert.type === 'skill').map((insert) => (/\/skills\/([\w-]+)/.exec(insert.text.split('\n')[0]) || [])[1] || '?');
  const row = {
    session_id: id,
    short: short(id),
    title,
    parent: platform.parent_session_id || entry.parent_session_id || '',
    role,
    role_rule: roleRule,
    kit_role_line: kitRole,
    skills: tally(skills),
    prompt_excerpt: excerpt(prompt.replace(/^kit-role:.*\n+/, '')),
    prompt_chars: prompt.length || '',
    issues_title: titleNumbers.issues.join(';'),
    prs_title: titleNumbers.prs.join(';'),
    issues_prompt: promptNumbers.issues.join(';'),
    prs_prompt: promptNumbers.prs.join(';'),
    configured_model: platform.configured_model || '',
    effort: context.effort_level || '',
    models_init: uniq(session.inits.map((init) => init.model)).join(';'),
    models_main: tally(mainCalls, (call) => call.model),
    models_subagent: tally(subCalls, (call) => call.model),
    last_served_model: meta.last_served_model || '',
    cc_version: uniq([...session.inits.map((init) => init.version), meta.container_cc_version].filter(Boolean)).join(';'),
    created_at: iso(platform.created_at || entry.created_at),
    first_event: iso(session.first),
    last_event: iso(session.last),
    wall_seconds: seconds(session.first, session.last),
    active_seconds: round(sum(turns, (turn) => turn.duration_ms) / 1000, 1),
    api_seconds: round(Math.max(0, ...turns.map((turn) => turn.duration_api_ms)) / 1000, 1),
    turns: turns.length,
    turns_empty: turns.filter((turn) => turn.num_turns === 0).length,
    turns_error: turns.filter((turn) => turn.is_error).length,
    result_index_restarts: turns.filter((turn) => turn.result_index === 0).length,
    resumed_interrupted_turns: session.calls.filter((call) => call.resume_reason).length,
    api_calls: mainCalls.length,
    api_calls_subagent: subCalls.length,
    calls_after_last_result: session.callsAfterLastResult,
    main_calls_no_result_lists: (() => {
      const begun = new Set(turns.flatMap((turn) => turn.begunIds));
      return mainCalls.filter((call) => call.turn < turns.length && !begun.has(call.id)).length;
    })(),
    peak_context: peak?.context ?? '',
    peak_context_at: iso(peak?.t),
    last_context: session.lastMainCall?.context ?? '',
    last_context_at: iso(session.lastMainCall?.t),
    platform_context_used: meta.context_usage?.used_tokens ?? '',
    result_input: fromResult.input, result_cache_read: fromResult.cache_read, result_cache_write: fromResult.cache_write, result_output: fromResult.output, result_thinking: fromResult.thinking,
    result_cost_usd: round(lastTurn?.cost_total ?? fromResult.cost, 4),
    result_by_model: byModel(lastTurn?.usage_total),
    turns_input: fromTurns.input, turns_cache_read: fromTurns.cache_read, turns_cache_write: fromTurns.cache_write, turns_output: fromTurns.output, turns_cost_usd: round(fromTurns.cost, 4),
    calls_input: fromCalls.input, calls_cache_read: fromCalls.cache_read, calls_cache_write: fromCalls.cache_write, calls_output_at_stream_start: fromCalls.output,
    calls_by_model: byModel(callsByModel),
    platform_input: usage.input_tokens ?? '', platform_cache_read: usage.cache_read_tokens ?? '', platform_cache_write: usage.cache_write_tokens ?? '', platform_output: usage.output_tokens ?? '',
    platform_cost_usd: usage.cost_usd === undefined ? '' : round(usage.cost_usd, 4),
    best_input: best.input, best_cache_read: best.cache_read, best_cache_write: best.cache_write, best_output: best.output,
    compactions: compactions.length,
    compaction_detail: compactions.map((item) => `${iso(item.t)} ${item.before}->${item.after} (${item.by})`).join('; '),
    autocompact_threshold: uniq([...thresholds, meta.autocompact_state?.threshold].filter((n) => n !== undefined)).join(';'),
    autocompact_source: uniq([...session.autocompact.map((state) => state.source), meta.autocompact_state?.source].filter(Boolean)).join(';'),
    autocompact_state_events: session.autocompact.length,
    ended,
    ended_work: endedWork,
    ended_rule: endedRule,
    last_turn_state: lastState,
    usage_limit_results: turns.filter((turn) => turn.is_error && String(turn.api_error_status) === '429').length,
    prs_opened: [...prsOpened.keys()].join(';'),
    prs_opened_evidence: tally([...prsOpened.values()], (pr) => pr.how),
    pushes: pushes.length,
    pushes_evidence: tally(pushes, (push) => push.how),
    branches_pushed: uniq(pushes.map((push) => push.branch).filter(Boolean)).join(';'),
    handover_bodies: handoverBodies.length,
    last_handover_body_at: iso(lastHandover),
    comments_posted: posted.length,
    verdict_lines: tally(verdicts),
    last_turn_error: lastTurn ? lastTurn.is_error : '',
    last_message_excerpt: excerpt(finalText),
    platform_status: (platform.session_status || '').replace('SESSION_STATUS_', '').toLowerCase(),
    platform_status_category: meta.post_turn_summary?.status_category || platform.post_turn_summary?.status_category || '',
    platform_status_detail: excerpt(meta.post_turn_summary?.status_detail || platform.post_turn_summary?.status_detail || ''),
    end_session_control: session.controls.filter((control) => control.subtype === 'end_session').map((control) => `${control.reason}@${iso(control.t)}`).join(';'),
    continues: '', continues_evidence: '', continued_by: '',
    source_revision: (context.sources || []).map((source) => source.git_repository?.revision).filter(Boolean).join(';'),
    current_branch: currentBranch,
    branches: branches.join(';'),
    branch_commits: sum(Object.values(branchMap), (list) => list.length),
    unpushed_work: meta.unpushed_work ?? '',
    rate_limit_events: tally(session.rateLimits, (limit) => limit.status),
    rate_limit_max_five_hour: fiveHour.length ? Math.max(...fiveHour) : '',
    rate_limit_max_seven_day: sevenDay.length ? Math.max(...sevenDay) : '',
    permission_denied_events: session.permissionDenied.length,
    permission_denials_in_results: sum(turns, (turn) => turn.permission_denials),
    api_errors: tally(session.apiErrors, (error) => `${error.api_error || error.error}/${error.status}`),
    subagents: session.subagents.size,
    subagent_types: tally([...session.subagents.values()], (agent) => agent.type),
    agent_tool_calls: agentCalls,
    subagents_spawned_in_results: spawnedResults,
    kit_range_first: range.first,
    kit_range_last: range.last,
    kit_evidence: range.evidence,
    kit_main_head_at_start: headAt(new Date(platform.created_at || entry.created_at).toISOString())?.short || '',
    kit_dirs: [...kit.dirs].map(([dir, t]) => `${dir}@${iso(t)}`).join(';'),
    kit_later_copies: laterRanges.map((later) => `${later.first === later.last ? later.first || '?' : `${later.first}..${later.last}`} from ${iso(later.from)} (${later.evidence || 'none'})`).join('; '),
    kit_stamp: stamp?.stamp || '',
    kit_stamp_commits: stamp ? stampCommits(stamp.stamp).join(';') : '',
    kit_note: range.conflict ? 'evidence disagrees: no commit matches all of it' : range.unmatched ? `${range.unmatched} file(s) shown match no main-line commit` : !kit.evidence.some((item) => item.hits.length) ? 'no kit file shown whole; no stamp line' : '',
    kit_budget_hint: mentionAfter && BUDGET_ROLE.test(prompt) ? `first spoke of its budget at ${mentionAfter.call.context} tokens` : '',
    events: session.events,
    pages: session.pages,
    events_complete: session.complete,
  };
  rows.push(row);
  parsed.push({ id, row, prompt, title, created: row.created_at, currentBranch, branches, role, copyRanges });
}

// ---------------------------------------------------------------- pass 2: which session continued which

const linkRows = [];
const byId = new Map(parsed.map((item) => [item.id, item]));
for (const item of parsed) {
  item.series = titleSeries(item.title);
  item.titleIssues = numbers(item.title).issues;
}
// Two sessions are on the same task when their titles are in one numbered run or name a common issue.
const sameTask = (a, b) => Boolean((a.series && b.series && a.series.key === b.series.key) || a.titleIssues.some((n) => b.titleIssues.includes(n)));
for (const later of parsed) {
  const found = new Map(); // earlier id -> Map(evidence -> detail)
  const note = (earlier, evidence, detail) => {
    if (!earlier || earlier === later.id || !byId.has(earlier)) return;
    if (!found.has(earlier)) found.set(earlier, new Map());
    if (!found.get(earlier).has(evidence)) found.get(earlier).set(evidence, detail);
  };
  for (const match of later.prompt.matchAll(COMMENT_URL)) {
    const poster = comments.get(match[2]);
    if (!poster) linkRows.push({ session_id: later.id, short: short(later.id), title: later.title, earlier_session_id: '', earlier_short: '', earlier_title: '', relation: 'cites', evidence: 'comment_poster_not_found', same_task: '', detail: match[0] });
    else note(poster.session, poster.handover ? 'handover_comment' : 'cited_comment', match[0]);
  }
  for (const match of later.prompt.matchAll(/\bsession_[0-9A-Za-z]{20,}\b/g)) note(match[0], 'session_id_in_prompt', match[0]);
  if (later.currentBranch && !BASE_BRANCH.test(later.currentBranch)) {
    const earlier = parsed.filter((other) => other.created < later.created && other.id !== orchestrator && (other.currentBranch === later.currentBranch || other.branches.includes(later.currentBranch))).at(-1);
    if (earlier) note(earlier.id, 'same_branch', later.currentBranch);
  }
  if (later.series && later.series.seq > 1) {
    const lower = parsed.filter((other) => other.series && other.series.key === later.series.key && other.series.seq < later.series.seq && other.created <= later.created && other.id !== later.id);
    const top = Math.max(...lower.map((other) => other.series.seq));
    for (const other of lower.filter((candidate) => candidate.series.seq === top)) note(other.id, 'title_numbering', `${later.series.key}: ${later.series.seq} after ${other.series.seq}`);
  }
  for (const match of later.prompt.matchAll(/`([\w./-]+\/[\w./-]+)`/g)) {
    const name = match[1];
    if (BASE_BRANCH.test(name) || name === later.currentBranch) continue;
    const earlier = parsed.filter((other) => other.created < later.created && other.id !== orchestrator && (other.currentBranch === name || other.branches.includes(name))).at(-1);
    if (earlier) note(earlier.id, 'prompt_names_branch', name);
  }
  // Which links are a continuation: the later session works on the earlier one's branch, or was
  // pointed at its handover comment for the same task, or follows it in a numbered run of titles.
  const relations = new Map();
  for (const [earlier, evidence] of found) {
    const kin = sameTask(later, byId.get(earlier));
    let relation = 'cites';
    if (evidence.has('same_branch') || (evidence.has('handover_comment') && kin)) relation = 'continues';
    else if (evidence.has('title_numbering')) relation = 'title_only';
    else if ([...evidence.keys()].every((kind) => kind === 'prompt_names_branch')) relation = 'builds_on';
    relations.set(earlier, relation);
  }
  // A title that only follows another's number counts when nothing stronger names a predecessor.
  if (![...relations.values()].includes('continues')) for (const [earlier, relation] of relations) if (relation === 'title_only') relations.set(earlier, 'continues');
  for (const [earlier, evidence] of found) {
    const other = byId.get(earlier);
    linkRows.push({ session_id: later.id, short: short(later.id), title: later.title, earlier_session_id: earlier, earlier_short: short(earlier), earlier_title: other.title, relation: relations.get(earlier), evidence: [...evidence.keys()].join('+'), same_task: sameTask(later, other), detail: [...evidence.values()].join(' | ') });
  }
  const continued = [...relations].filter(([, relation]) => relation === 'continues').map(([earlier]) => earlier);
  later.row.continues = continued.map(short).join(';');
  later.row.continues_evidence = continued.map((earlier) => `${short(earlier)}:${[...found.get(earlier).keys()].join('+')}`).join(';');
  for (const earlier of continued) {
    const row = byId.get(earlier).row;
    row.continued_by = [row.continued_by, short(later.id)].filter(Boolean).join(';');
  }
}

// ---------------------------------------------------------------- kit tables

const { commits, ref } = kitHistory();
const kitGroups = new Map();
for (const item of parsed) {
  for (const copy of item.copyRanges) {
    const which = copy.index === 1 ? 'held from the start' : 'replaced an earlier copy mid-session';
    const key = [which, copy.first, copy.last].join('\t');
    const group = kitGroups.get(key) || { which, first: copy.first, last: copy.last, positions: copy.positions, sessions: [], evidence: new Set(), from: [] };
    group.sessions.push(item);
    for (const kind of (copy.evidence || 'none').split(';')) group.evidence.add(kind.split(':')[0]);
    if (copy.from) group.from.push(copy.from);
    kitGroups.set(key, group);
  }
}
const kitVersionRows = [...kitGroups.values()].map((group) => {
  const inRange = group.positions.map((position) => commits[position]);
  const starts = group.sessions.map((item) => item.created).sort();
  return {
    copy: group.which,
    kit_range_first: group.first,
    kit_range_last: group.last,
    range_first_time: iso(inRange[0]?.time || ''),
    range_last_time: iso(inRange.at(-1)?.time || ''),
    commits_in_range: inRange.length,
    stamps_in_range: uniq(inRange.map((commit) => commit.stamp)).join(';'),
    plugin_files_that_differ_within_range: uniq(inRange.slice(1).flatMap((commit) => commit.changed)).join(';'),
    evidence: [...group.evidence].sort().join(';'),
    sessions: group.sessions.length,
    roles: tally(group.sessions, (item) => item.role),
    main_head_at_session_start: tally(group.sessions, (item) => item.row.kit_main_head_at_start),
    sessions_that_spoke_of_budget_past_500k: group.sessions.filter((item) => item.row.kit_budget_hint).length,
    first_start: starts[0],
    last_start: starts.at(-1),
    copy_held_from: group.from.map(iso).join(';'),
  };
}).sort((a, b) => a.copy.localeCompare(b.copy) || b.sessions - a.sessions);
const kitCommitRows = commits.map((commit, position) => ({ position, commit: commit.short, time: commit.time, subject: commit.subject, stamp: commit.stamp, plugin_files_changed: commit.changed.length, plugin_files_changed_list: commit.changed.length > 12 ? `${commit.changed.slice(0, 12).join(';')};… (${commit.changed.length})` : commit.changed.join(';'), sessions_started_while_head: parsed.filter((item) => item.created >= commit.time && (!commits[position + 1] || item.created < commits[position + 1].time)).length }));

// ---------------------------------------------------------------- write

const bandRows = [...bands].map(([key, value]) => {
  const [role, model, agent, band] = key.split('\t');
  return { role, model, agent, band_from: Number(band), band_to: Number(band) + BAND - 1, calls: value.calls, sessions: value.sessions.size, input: value.input, cache_read: value.cache_read, cache_write: value.cache_write, output_at_stream_start: value.output_at_stream_start, context_sum: value.context_sum };
}).sort((a, b) => a.role.localeCompare(b.role) || a.model.localeCompare(b.model) || a.agent.localeCompare(b.agent) || a.band_from - b.band_from);

const columns = (list) => Object.keys(list[0] || {});
const written = [
  ['sessions.csv', writeCsv(join(LEDGER, 'sessions.csv'), columns(rows), rows)],
  ['turns.csv', writeCsv(join(LEDGER, 'turns.csv'), columns(turnRows), turnRows)],
  ['session_tokens.csv', writeCsv(join(LEDGER, 'session_tokens.csv'), columns(tokenRows), tokenRows)],
  ['calls_by_context.csv', writeCsv(join(LEDGER, 'calls_by_context.csv'), columns(bandRows), bandRows)],
  ['compactions.csv', writeCsv(join(LEDGER, 'compactions.csv'), ['session_id', 'short', 'role', 'time', 'turn', 'detected_by', 'context_before', 'context_after', 'summary_chars', 'autocompact_threshold', 'autocompact_source'], compactionRows)],
  ['hooks.csv', writeCsv(join(LEDGER, 'hooks.csv'), columns(hookRows), hookRows)],
  ['waits.csv', writeCsv(join(LEDGER, 'waits.csv'), columns(waitRows), waitRows)],
  ['session_links.csv', writeCsv(join(LEDGER, 'session_links.csv'), ['session_id', 'short', 'title', 'earlier_session_id', 'earlier_short', 'earlier_title', 'relation', 'evidence', 'same_task', 'detail'], linkRows)],
  ['kit_versions.csv', writeCsv(join(LEDGER, 'kit_versions.csv'), columns(kitVersionRows), kitVersionRows)],
  ['kit_commits.csv', writeCsv(join(LEDGER, 'kit_commits.csv'), columns(kitCommitRows), kitCommitRows)],
  ['kit_evidence.csv', writeCsv(join(LEDGER, 'kit_evidence.csv'), ['session_id', 'short', 'role', 'time', 'copy', 'how', 'plugin_dir', 'path', 'matched_first', 'matched_last', 'matched_commits', 'note'], kitEvidenceRows)],
  ['kit_copies.csv', writeCsv(join(LEDGER, 'kit_copies.csv'), Object.keys(kitCopyRows[0]), kitCopyRows)],
  ['big/calls.csv', writeCsv(join(BIG, 'calls.csv'), columns(callRows), callRows)],
  ['big/waits_commands.csv', writeCsv(join(BIG, 'waits_commands.csv'), ['session_id', 'short', 'role', 'turn', 'time', 'kinds', 'seconds', 'seconds_source', 'sleep_literal_seconds', 'background', 'context', 'command'], waitCommandRows)],
];
for (const [name, count] of written) console.log(`${String(count).padStart(6)} rows  ${name}`);
console.log(`kit main line: ${ref}, ${commits.length} commits, head ${commits.at(-1).short} stamp ${commits.at(-1).stamp}`);
