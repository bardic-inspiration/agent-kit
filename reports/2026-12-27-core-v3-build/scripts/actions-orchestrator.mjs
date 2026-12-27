#!/usr/bin/env node
// What the orchestrator did, from its own transcript.
//
//   LEDGER_RAW=<raw> node actions-orchestrator.mjs
//
// Writes, in LEDGER:
//   orchestrator_actions.csv     one row per thing it did to the build
//   orchestrator_turns.csv       one row per turn
//   orchestrator_kit_lines.csv   one row per line of agent-kit output it read
// and, in BIG/prompts/, the whole prompt of each session it started: <child id>.txt.
//
// It judges nothing: `class` is left empty for the readers. README.actions.md states
// every rule used here.

import { join } from 'node:path';
import * as L from './actions-lib.mjs';

const index = L.readIndex();
const ORCHESTRATOR = index.orchestrator;
const events = L.load(ORCHESTRATOR);
const turns = L.turnsOf(events);
const calls = L.toolCalls(events);
const titles = new Map(index.sessions.map((row) => [row.id, row.title || '']));

const SESSION_READS = new Set(['get_session', 'list_events', 'list_sessions', 'get_trigger', 'list_triggers', 'get_event']);
const isScript = (path) => /\.(?:sh|py|mjs|cjs|js|ts)$/.test(path);

// What GitHub shows for each write, from session_writes.csv when actions-writes.mjs has run.
const sessionWrites = (L.readCsv(join(L.LEDGER, 'session_writes.csv')) || []).filter((row) => row.session_id === ORCHESTRATOR);
const looked = new Map(sessionWrites.filter((row) => row.write_index !== '').map((row) => [`${row.tool_use_id}|${row.write_index}`, row]));
// writes that only GitHub's record shows, by the call they were given to
const inferred = new Map();
for (const row of sessionWrites.filter((item) => item.via === 'inferred')) inferred.set(row.tool_use_id, [...(inferred.get(row.tool_use_id) || []), row]);

const actions = [];
const noRow = {}; // tools that get no row, counted
const kitLineRows = [];
const turnRows = [];
const backgroundRows = new Map(); // task id -> the action rows a background command made
const logRows = new Map(); // log file -> the kit row that wrote it
const linesSeen = new Map();
const states = new Map(); // one shell state for the orchestrator, one for each subagent
const stateOf = (agent) => {
  if (!states.has(agent || '')) states.set(agent || '', { cwd: L.CHECKOUT, files: new Map() });
  return states.get(agent || '');
};

const taskEnd = new Map(); // task id -> how the platform said it ended
for (const event of events) if (event.kind === 'system' && event.sub === 'task_notification' && event.task_id) taskEnd.set(event.task_id, event.status || '');

function add(turn, call, fields) {
  const row = {
    n: actions.length + 1,
    time: call.at,
    turn: turn.index,
    woke: L.wake(turn).class || 'none_seen',
    actor: call.agent ? `subagent:${call.agent}` : call.parent ? 'subagent' : 'main',
    tool_use_id: call.id,
    class: '',
    ...fields,
  };
  for (const key of ['excerpt', 'result']) row[key] = L.excerpt(row[key], 200);
  actions.push(row);
  return row;
}

// The issue of a session with no number in the title it was given: the numbers in the title it
// ended with, or failing that the first `sub-issue #N` or `issue #N` of its prompt.
const firstIssue = (child, prompt) => L.issuesIn(titles.get(child)).join(' ') || /(?:sub-issue|issue) #(\d+)/.exec(prompt || '')?.[1] || '';
const sessionIn = (result) => {
  try {
    const start = result.indexOf('{"ccr"');
    const end = result.lastIndexOf('</other-session');
    return JSON.parse(result.slice(start, end < 0 ? undefined : end).trim()).ccr;
  } catch {
    return null;
  }
};

function sessionTool(turn, call, name) {
  const input = call.input;
  const result = String(call.result ?? '');
  const failed = call.is_error ? `error: ${result}` : '';
  if (name === 'create_session') {
    const made = sessionIn(result);
    const child = made?.id || '';
    const title = input.title || made?.title || '';
    if (child) L.saveText(join(L.BIG, 'prompts', `${child}.txt`), input.prompt || '');
    return add(turn, call, {
      type: 'create_session',
      target_session: child,
      target_issue: L.issuesIn(title).join(' ') || firstIssue(child, input.prompt),
      target_branch: input.source_revision || '',
      excerpt: input.prompt,
      detail: JSON.stringify({ title, model: input.model || '', effort: input.effort || '', source_revision: input.source_revision || '', prompt_chars: (input.prompt || '').length, permission_mode: input.permission_mode || '', environment_id: input.environment_id ? 'given' : '' }),
      result: failed || (child ? `created ${child}` : result),
      _prompt: input.prompt || '',
      _title: title,
    });
  }
  if (name === 'send_message') {
    return add(turn, call, {
      type: 'send_message',
      target_session: input.session_id || input.session_name || input.to || '',
      target_issue: L.issuesIn(titles.get(input.session_id)).join(' '),
      excerpt: input.message,
      detail: JSON.stringify({ priority: input.priority || '', message_chars: (input.message || '').length }),
      result: failed || result,
      _message: input.message || '',
    });
  }
  if (name === 'send_later' || name === 'create_trigger' || name === 'update_trigger' || name === 'delete_trigger' || name === 'fire_trigger') {
    const when = input.at || input.run_once_at || input.cron_expression || (input.delay_minutes ? `+${input.delay_minutes}m` : '');
    const fireAt = /"(?:fire_at|next_run_at)":\s*"([^"]+)"/.exec(result)?.[1] || '';
    const text = input.message || input.prompt || '';
    return add(turn, call, {
      type: 'schedule',
      subtype: name,
      excerpt: text,
      detail: JSON.stringify({ when, delay_s: fireAt ? L.seconds(call.at, fireAt) : input.delay_minutes ? input.delay_minutes * 60 : '', trigger_id: input.trigger_id || /"(?:trigger_id|id)":\s*"(trig_\w+)"/.exec(result)?.[1] || '', enabled: input.enabled ?? '', text_chars: text.length, name: input.name || '' }),
      result: failed || (fireAt ? `fires ${fireAt}` : result),
      _when: when,
    });
  }
  if (name === 'archive_session' || name === 'unarchive_session' || name === 'interrupt_session') {
    return add(turn, call, { type: name, target_session: input.session_id || '', target_issue: L.issuesIn(titles.get(input.session_id)).join(' '), excerpt: titles.get(input.session_id) || '', result: failed || sessionIn(result)?.session_status || result });
  }
  // any other tool of the session service: one row, so that none passes unseen
  return add(turn, call, { type: 'session_tool_other', subtype: name, target_session: input.session_id || '', excerpt: JSON.stringify(input), result: failed || result });
}

// The lines of agent-kit output in one tool result, filed under the command that printed them.
function readKitLines(turn, call, scan, ownRows) {
  const text = String(call.result ?? '');
  if (!text) return;
  const direct = ownRows.filter((row) => row.type === 'kit' && !row._background && !row._to_file);
  let lines = L.kitLines(text);
  if (direct.length === 0) lines = lines.filter((line) => !line.mid_line);
  if (lines.length === 0) return;
  let source = 'direct';
  let from = direct.at(-1);
  if (!from) {
    // read back from a background command's output, or from a log a kit command wrote
    const command = call.name === 'Bash' ? call.input.command || '' : call.input.file_path || call.input.task_id || '';
    const tasks = [...command.matchAll(/tasks\/(\w+)\.output/g)].map((match) => match[1]);
    if (call.input.task_id) tasks.push(call.input.task_id);
    const state = stateOf(call.agent);
    const expanded = [...command.matchAll(/(?:\$\{?\w+\}?|\/)[\w./$-]*\.log\b/g)].map((match) => match[0]);
    source = 'unlinked';
    for (const task of tasks) {
      const rows = backgroundRows.get(task);
      if (rows?.length) [from, source] = [rows.find((row) => row.type === 'kit') || rows[0], 'background_output'];
    }
    if (!from) {
      for (const [path, row] of logRows) {
        if (command.includes(path) || expanded.some((name) => path.endsWith(name.replace(/^\$\{?\w+\}?/, '')))) [from, source] = [row, 'log_file'];
      }
    }
    void state;
  }
  for (const line of lines) {
    const key = `${from?.n || 'none'}|${line.line}`;
    const before = linesSeen.get(key) || 0;
    linesSeen.set(key, before + 1);
    kitLineRows.push({
      time: call.result_at,
      turn: turn.index,
      word: line.word,
      issue: line.issue,
      pr: line.pr,
      closed_issues: line.closed || '',
      model: line.model || '',
      effort: line.effort || '',
      job: line.job || '',
      line: L.excerpt(line.line, 200),
      under_chars: line.under ? line.under.length : '',
      source,
      action_n: from?.n || '',
      seen_before: before || '',
      mid_line: line.mid_line,
      tool_use_id: call.id,
      _under: line.under || '',
      _full: line.line,
    });
  }
}

function bash(turn, call) {
  const command = call.input.command || '';
  const state = stateOf(call.agent);
  const scan = L.scanDeep(command, state);
  const exit = L.bashExit(call);
  const background = exit.note === 'background';
  const result = String(call.result ?? '');
  const rows = [];
  const common = { background: background ? exit.task || 'yes' : '', exit: exit.status === '' ? exit.note : exit.status, exit_scope: scan.parts === 1 ? 'command' : 'whole_call' };

  for (const kit of scan.kit) {
    const number = /^\d+$/.test(kit.args.split(' ')[0] || '') ? kit.args.split(' ')[0] : '';
    const row = add(turn, call, {
      type: 'kit',
      subtype: kit.sub,
      target_issue: ['advance', 'next', 'final-pr', 'flow'].includes(kit.sub) ? number : '',
      target_pr: ['gate', 'check-pr', 'close-issues', 'classify'].includes(kit.sub) ? number : '',
      target_branch: /--branch\s+(\S+)/.exec(kit.args)?.[1] || (kit.sub === 'branch' ? kit.args : ''),
      excerpt: kit.text,
      detail: JSON.stringify({ args: kit.args, working: /--working[= ]\s*([\d,\s#]+)/.exec(kit.args)?.[1]?.trim() ?? '', piped: kit.piped ? 'yes' : '', to_file: kit.to_file, via_script: kit.via_script || '' }),
      ...common,
      conditional: kit.conditional || '',
      _background: background,
      _to_file: kit.to_file,
      _working: /--working[= ]\s*([\d,\s#]+)/.exec(kit.args)?.[1],
    });
    rows.push(row);
    if (kit.to_file) logRows.set(kit.to_file, row);
  }
  for (const script of scan.scripts) {
    if (/(?:^|\/)kit\.sh$/.test(script.path)) continue;
    if (script.body !== undefined && !script.does) {
      turn.read_scripts = (turn.read_scripts || 0) + 1; // a script of its own that only reads
      continue;
    }
    rows.push(add(turn, call, { type: 'own_script', subtype: script.name, excerpt: script.text, detail: JSON.stringify({ args: script.args, does: script.does || '', body_known: script.body ? 'yes' : '' }), ...common }));
  }
  for (const write of scan.writes) {
    const seen = looked.get(`${call.id}|${scan.writes.indexOf(write)}`);
    const number = /^\d+$/.test(String(write.target)) ? write.target : /^\d+$/.test(seen?.target || '') ? seen.target : '';
    const isPull = /^pr_/.test(write.kind);
    const isBranch = /^branch_|^tag_/.test(write.kind);
    rows.push(
      add(turn, call, {
        type: write.via === 'git push' ? 'git_write' : 'github_write',
        subtype: write.kind,
        target_issue: !isPull && !isBranch ? number || (write.expanded === 'unresolved' ? write.target : '') : '',
        target_pr: isPull ? number || write.target : '',
        target_branch: isBranch ? write.target : write.fields?.head || '',
        excerpt: write.text,
        detail: JSON.stringify({ method: write.method, path: write.path, title: write.fields?.title || '', base: write.fields?.base || '', state: write.fields?.state || '', body_chars: write.body === undefined ? '' : write.body.length, comment_type: write.kind === 'issue_comment' || write.kind === 'comment_edited' ? L.commentType(write.body) : '', expanded: write.expanded, force: write.force ? 'yes' : '', via_script: write.via_script || '' }),
        ...common,
        github_match: seen?.github_match ?? '',
        conditional: write.conditional || '',
        _write: write,
      }),
    );
  }
  for (const row of inferred.get(call.id) || []) {
    rows.push(add(turn, call, { type: 'github_write', subtype: row.kind, target_issue: row.target, excerpt: row.excerpt, detail: JSON.stringify({ inferred: "from GitHub's record: no line of the command shows this write by itself", comment_type: row.comment_type || '', comment_id: row.comment_id || '' }), github_match: row.github_match, ...common }));
  }
  for (const hidden of scan.hidden) {
    const window = background ? null : L.githubBetween(call.at, call.result_at);
    rows.push(
      add(turn, call, {
        type: 'github_write',
        subtype: 'scripted',
        target_issue: window ? [...window.issues.map((issue) => issue.number), ...window.comments.map((comment) => comment.issue)].join(' ') : '',
        excerpt: hidden.text,
        detail: JSON.stringify({ how: hidden.how, github_in_window: window ? `issues created: ${window.issues.map((issue) => issue.number).join(' ') || 'none'}; comments on: ${window.comments.map((comment) => comment.issue).join(' ') || 'none'}; closed: ${window.closed.map((issue) => issue.number).join(' ') || 'none'}` : '', via_script: hidden.via_script || '' }),
        ...common,
      }),
    );
  }
  for (const git of scan.git) {
    if (git.sub === 'checkout') continue; // moving between branches changes nothing
    rows.push(add(turn, call, { type: 'git_local', subtype: git.sub, target_branch: git.branch || (git.sub === 'merge' ? git.args.split(' ').filter((word) => !word.startsWith('-')).at(-1) || '' : ''), excerpt: git.text, detail: JSON.stringify({ args: git.args, dir: git.dir, via_script: git.via_script || '' }), ...common }));
  }
  for (const file of scan.files) {
    if (file.where === 'scratch' && !isScript(file.path)) {
      turn.scratch_writes = (turn.scratch_writes || 0) + 1;
      continue;
    }
    rows.push(add(turn, call, { type: 'file_edit', subtype: file.how, excerpt: file.text, detail: JSON.stringify({ path: file.path, size: file.size, where: file.where, via_script: file.via_script || '' }), ...common }));
  }
  const first = L.flat(result.replace(/^Exit code \d+\s*/, '')).slice(0, 200);
  for (const row of rows) if (!row.result) row.result = background ? `background task ${exit.task || ''}: ${taskEnd.get(exit.task) || 'end not seen'}` : first;
  if (background && exit.task) backgroundRows.set(exit.task, rows);
  readKitLines(turn, call, scan, rows);
  return rows;
}

function otherTool(turn, call, name) {
  const input = call.input;
  if (name === 'Edit' || name === 'Write' || name === 'NotebookEdit') {
    const path = input.file_path || input.notebook_path || '';
    if (name === 'Write') stateOf(call.agent).files.set(path, input.content || '');
    const size = name === 'Write' ? (input.content || '').length : (input.new_string || '').length;
    if (L.whereIs(path) === 'scratch' && !isScript(path)) {
      turn.scratch_writes = (turn.scratch_writes || 0) + 1;
      return null;
    }
    return add(turn, call, { type: 'file_edit', subtype: name, excerpt: name === 'Write' ? input.content : input.new_string, detail: JSON.stringify({ path, size, where: L.whereIs(path) }), result: call.is_error ? `error: ${call.result}` : '' });
  }
  if (name === 'Agent' || name === 'Task') return add(turn, call, { type: 'subagent', subtype: input.subagent_type || '', excerpt: input.prompt, detail: JSON.stringify({ description: input.description || '', model: input.model || '', prompt_chars: (input.prompt || '').length, background: input.run_in_background ?? '' }), result: call.result });
  if (name === 'TaskStop') return add(turn, call, { type: 'task_stop', excerpt: input.task_id || '', result: call.result });
  if (name === 'Monitor') return add(turn, call, { type: 'monitor', excerpt: input.command || input.description || JSON.stringify(input), result: call.result });
  if (name === 'Skill') return add(turn, call, { type: 'skill', subtype: input.skill || '', excerpt: input.args || '', result: '' });
  if (name === 'SendMessage') return add(turn, call, { type: 'subagent_message', excerpt: input.message || input.content || JSON.stringify(input), detail: JSON.stringify({ to: input.to || '' }), result: call.result });
  if (name === 'Read' || name === 'TaskOutput') readKitLines(turn, call, null, []);
  noRow[name] = (noRow[name] || 0) + 1;
  return null;
}

// ---------- every turn ----------

const boundaries = events.filter((event) => event.kind === 'system' && event.sub === 'compact_boundary');
const counted = ['create_session', 'send_message', 'schedule', 'archive_session', 'unarchive_session', 'interrupt_session', 'session_tool_other', 'kit', 'own_script', 'github_write', 'git_write', 'git_local', 'file_edit', 'subagent'];

for (const turn of turns) {
  const before = actions.length;
  const reads = {};
  let bashCalls = 0;
  let toolCalls = 0;
  let subCalls = 0;
  for (const event of [...turn.main, ...turn.sub].filter((item) => item.kind === 'assistant').sort((a, b) => a.t.localeCompare(b.t))) {
    for (const block of event.blocks) {
      if (block.type !== 'tool_use') continue;
      const call = calls.get(block.id);
      if (!call) continue;
      if (event.parent) subCalls += 1;
      else toolCalls += 1;
      const name = L.toolName(call.name);
      if (SESSION_READS.has(name)) {
        reads[name] = (reads[name] || 0) + 1;
        continue;
      }
      if (call.name === 'Bash') {
        bashCalls += 1;
        bash(turn, call);
      } else if (/^mcp__claude-code-remote__/.test(call.name)) sessionTool(turn, call, name);
      else otherTool(turn, call, name);
    }
  }
  const mine = actions.slice(before);
  const wake = L.wake(turn);
  const wrap = L.wrapUp(turn);
  const inside = boundaries.filter((event) => event.t >= turn.start && event.t <= turn.end);
  const epoch = boundaries.filter((event) => event.t < turn.start).length;
  const row = {
    turn: turn.index,
    start: turn.start,
    end: turn.end,
    duration_s: L.seconds(turn.start, turn.end),
    after_plan_closed: turn.start > L.PLAN_CLOSED ? 'yes' : '',
    woke: wake.class || 'none_seen',
    woke_how: wake.how,
    wake_sender: wake.event?.inb.sender || '',
    wake_excerpt: L.excerpt(wake.event?.inb.body, 200),
    inbound_before: turn.wakes.length,
    inbound_during: turn.during.length,
    inbound_classes: Object.entries(L.count([...turn.wakes, ...turn.during], (event) => event.inb.class)).map(([name, total]) => `${name}:${total}`).join(' '),
    result_origin: turn.result?.origin || '',
    is_error: turn.result?.is_error ? 'yes' : '',
    api_calls: turn.result?.api_calls ?? '',
    context_end: turn.result?.context_end ?? '',
    compactions_before: epoch,
    compaction: '',
    compaction_pre_tokens: inside.map((event) => event.compact_metadata?.pre_tokens).join(' '),
    compaction_post_tokens: inside.map((event) => event.compact_metadata?.post_tokens).join(' '),
    tool_calls: toolCalls,
    subagent_tool_calls: subCalls,
    n_bash: bashCalls,
    n_get_session: reads.get_session || 0,
    n_list_events: reads.list_events || 0,
    n_list_sessions: reads.list_sessions || 0,
    n_trigger_reads: (reads.get_trigger || 0) + (reads.list_triggers || 0),
    n_scratch_writes: turn.scratch_writes || 0,
    n_read_scripts: turn.read_scripts || 0,
    wrapup_ask: wrap?.ask ? L.excerpt(wrap.ask, 200) : '',
    wrapup_blocked: wrap ? (wrap.blocked ? 'yes' : 'no') : '',
    closing_excerpt: L.excerpt(L.closing(turn), 200),
    closing_chars: L.closing(turn).length,
    unfinished: turn.unfinished ? 'yes' : '',
    _inside: inside.length,
  };
  for (const type of counted) row[`n_${type}`] = mine.filter((action) => action.type === type).length;
  turnRows.push(row);
}

// Compactions: `during` the turn one fell in; otherwise `before` on the last turn that ended
// ahead of it and `after` on the first that started behind it.
for (const boundary of boundaries) {
  const within = turnRows.find((row) => boundary.t >= row.start && boundary.t <= row.end);
  if (within) {
    within.compaction = 'during';
    const next = turnRows.find((row) => row.turn === within.turn + 1);
    const previous = turnRows.find((row) => row.turn === within.turn - 1);
    if (next && !next.compaction) next.compaction = 'after';
    if (previous && !previous.compaction) previous.compaction = 'before';
    continue;
  }
  const previous = turnRows.filter((row) => row.end < boundary.t).at(-1);
  const next = turnRows.find((row) => row.start > boundary.t);
  if (previous) previous.compaction = 'before';
  if (next) next.compaction = 'after';
}

// A kit command's result, once every line it printed has been filed under it.
for (const action of actions.filter((row) => row.type === 'kit' || row.type === 'own_script')) {
  const lines = kitLineRows.filter((line) => line.action_n === action.n && !line.seen_before);
  if (lines.length === 0) continue;
  const words = L.count(lines, 'word');
  const progress = lines.filter((line) => line.word === 'progress').at(-1)?._full.replace(/^progress: /, '');
  action.result = L.excerpt(`${Object.entries(words).filter(([word]) => word !== 'progress').map(([word, total]) => `${word}:${total}`).join(' ')}${progress ? ` progress:${progress}` : ''}`, 200);
}

// ---------- prescribed ----------

const linesNear = (turn, words) => kitLineRows.filter((line) => (line.turn === turn || line.turn === turn - 1) && words.includes(line.word));
const mergedBefore = (issues, time) => kitLineRows.some((line) => line.time <= time && ((['merged', 'gate merged', 'closed issues'].includes(line.word) && line.closed_issues.split(' ').some((number) => issues.includes(Number(number)))) || (line.word === 'closed' && issues.includes(Number(line.issue)))));

for (const action of actions) {
  let [prescribed, rule, certain] = ['neither', '', 'yes'];
  const issues = String(action.target_issue || '').split(' ').filter(Boolean).map(Number);
  if (action.type === 'create_session') {
    const earlier = kitLineRows.filter((line) => line.word === 'start' && issues.includes(Number(line.issue)) && line.time <= action.time).at(-1);
    const nth = actions.filter((other) => other.type === 'create_session' && other.n <= action.n && other.target_issue === action.target_issue).length;
    action.detail = JSON.stringify({ ...JSON.parse(action.detail), nth_session_for_issue: action.target_issue ? nth : '', last_start_line_turn: earlier?.turn ?? '' });
    const start = linesNear(action.turn, ['start']).filter((line) => issues.includes(Number(line.issue)) && line.time <= action.time).at(-1);
    const failed = linesNear(action.turn, ['failed', 'stuck']).filter((line) => issues.includes(Number(line.issue)) && line.time <= action.time).at(-1);
    if (start) {
      [prescribed, rule] = ['script', 'S1 start line for its issue, then create_session'];
      const printed = L.flat(start._under);
      const sent = L.flat(action._prompt);
      const detail = JSON.parse(action.detail);
      Object.assign(detail, { printed_prompt_chars: start._under.length, prompt_holds_printed: !printed ? '' : sent.includes(printed) ? 'yes' : sent.includes(printed.replace(/agent-kit's `([\w-]+)` skill/g, '`/agent-kit:$1`')) ? 'yes, with the skill named as a slash command' : 'no', prompt_chars_more_than_printed: printed ? sent.length - printed.length : '', line_model: start.model, line_effort: start.effort, same_model_effort: start.model === detail.model && start.effort === detail.effort ? 'yes' : 'no' });
      action.detail = JSON.stringify(detail);
    } else if (failed) [prescribed, rule, certain] = ['script', `S3 ${failed.word} line for its issue, then create_session`, 'no'];
    else [prescribed, rule, certain] = ['neither', 'no start, failed or stuck line for its issue in this turn or the one before', 'no'];
  } else if (action.type === 'send_message') {
    const line = linesNear(action.turn, ['failed', 'stuck', 'start']).filter((item) => issues.includes(Number(item.issue)) && item.time <= action.time).at(-1);
    if (line) [prescribed, rule, certain] = ['script', `S2 ${line.word} line for its session's issue, then send_message`, 'no'];
    else [prescribed, rule, certain] = ['skill', 'K2 step 2 names messaging a worker; whether this message is one of its cases is not derived', 'no'];
  } else if (action.type === 'schedule') {
    if (action.subtype === 'delete_trigger' || action.subtype === 'fire_trigger') [prescribed, rule] = ['neither', ''];
    else if (action._when) [prescribed, rule] = ['skill', 'K4 step 4, schedule the next check'];
    else [prescribed, rule, certain] = ['skill', 'K4 step 4; this call changes the check\'s text or state, not its time', 'no'];
  } else if (action.type === 'archive_session') {
    if (mergedBefore(issues, action.time)) [prescribed, rule] = ['skill', 'K8 archive a finished worker; a merged or closed line named its issue earlier'];
    else [prescribed, rule, certain] = ['skill', 'K8 archive a finished worker; no merged or closed line for its issue was read earlier', 'no'];
  } else if (action.type === 'kit') {
    if (action.subtype === 'advance') [prescribed, rule] = ['skill', 'K3 step 3, run kit advance'];
    else if (action.subtype === 'branch' && /integration/.test(action.excerpt)) [prescribed, rule] = ['skill', 'K1 step 1, make the integration branch'];
    else if (action.subtype === 'final-pr') [prescribed, rule] = ['skill', 'K5 step 5, draft the final PR'];
    else if (action.subtype === 'verify' || action.subtype === 'check-pr') [prescribed, rule, certain] = ['skill', `K5 step 5 names kit ${action.subtype} for the final PR; whether this run is that one is not derived`, 'no'];
  } else if (action.type === 'github_write' && action.subtype === 'pr_created' && /"base":"main"/.test(action.detail)) {
    [prescribed, rule] = ['skill', 'K5 step 5, open the final PR into the default branch'];
  } else if (action.type === 'skill') [prescribed, rule] = ['neither', ''];
  Object.assign(action, { prescribed, prescribed_rule: rule, prescribed_certain: certain });
}

// ---------- write ----------

L.writeCsv(
  'orchestrator_actions.csv',
  ['n', 'time', 'turn', 'woke', 'actor', 'type', 'subtype', 'target_session', 'target_issue', 'target_pr', 'target_branch', 'excerpt', 'detail', 'result', 'github_match', 'conditional', 'exit', 'exit_scope', 'background', 'prescribed', 'prescribed_rule', 'prescribed_certain', 'class', 'tool_use_id'],
  actions,
);
L.writeCsv(
  'orchestrator_turns.csv',
  ['turn', 'start', 'end', 'duration_s', 'after_plan_closed', 'woke', 'woke_how', 'wake_sender', 'wake_excerpt', 'inbound_before', 'inbound_during', 'inbound_classes', 'result_origin', 'is_error', 'api_calls', 'context_end', 'compactions_before', 'compaction', 'compaction_pre_tokens', 'compaction_post_tokens', 'tool_calls', 'subagent_tool_calls', 'n_bash', ...counted.map((type) => `n_${type}`), 'n_get_session', 'n_list_events', 'n_list_sessions', 'n_trigger_reads', 'n_scratch_writes', 'n_read_scripts', 'wrapup_ask', 'wrapup_blocked', 'closing_excerpt', 'closing_chars', 'unfinished'],
  turnRows,
);
L.writeCsv('orchestrator_kit_lines.csv', ['time', 'turn', 'word', 'issue', 'pr', 'closed_issues', 'job', 'model', 'effort', 'line', 'under_chars', 'source', 'action_n', 'seen_before', 'mid_line', 'tool_use_id'], kitLineRows);

console.log('actions by type:', JSON.stringify(L.count(actions, (row) => row.type)));
console.log('actions by prescribed:', JSON.stringify(L.count(actions, (row) => `${row.prescribed}${row.prescribed_certain === 'no' ? ' (uncertain)' : ''}`)));
console.log('turns:', turnRows.length, 'compactions:', boundaries.length, 'after the plan closed:', turnRows.filter((row) => row.after_plan_closed).length);
console.log('tools with no row:', JSON.stringify(noRow));
console.log('session reads, counted per turn only:', JSON.stringify({ get_session: turnRows.reduce((sum, row) => sum + row.n_get_session, 0), list_events: turnRows.reduce((sum, row) => sum + row.n_list_events, 0), list_sessions: turnRows.reduce((sum, row) => sum + row.n_list_sessions, 0) }));
