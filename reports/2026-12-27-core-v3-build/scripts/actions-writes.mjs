#!/usr/bin/env node
// What each session wrote to GitHub, and which of its commands failed.
//
//   LEDGER_RAW=<raw> node actions-writes.mjs
//
// Writes, in LEDGER:
//   session_writes.csv             one row per write to GitHub by any session of the build
//   command_failures.csv           each agent-kit command that failed, and each permission denial
//   command_failures_summary.csv   the same, counted by command
//
// Writes are read from each Bash command's text (`gh api` with a method or fields, `git push`)
// and from the lines agent-kit prints when it merges, closes or comments itself. Where the
// GitHub collector's saved pages are on disk, each is looked up there. README.actions.md
// states every rule used here.

import * as L from './actions-lib.mjs';

const index = L.readIndex();
const ORCHESTRATOR = index.orchestrator;
const github = L.githubData();
const roleOf = (id) => (id === ORCHESTRATOR ? 'orchestrator' : 'child');

const writes = [];
const failures = [];
const kitRuns = []; // every agent-kit command, for the summary's totals
const bashCalls = []; // every finished foreground Bash call, for writes that only GitHub's record shows

const usedComments = new Set();
const usedIssues = new Set();
const usedPulls = new Set();
const between = (time, from, to) => time && Date.parse(time) >= Date.parse(from) - 2000 && Date.parse(time) <= Date.parse(to) + 5000;
const sameStart = (a, b) => L.norm(a).slice(0, 150) === L.norm(b).slice(0, 150);

// Looks a write up in what GitHub holds. Sets number, comment id, type and the time GitHub gives.
function lookUp(row, write, from, to) {
  if (!github || (write.repo && write.repo !== L.REPO)) return;
  const target = Number(row.target);
  if (row.kind === 'issue_created') {
    const title = write.fields?.title;
    const candidates = [...github.issues.values()].filter((issue) => !issue.is_pr && !usedIssues.has(issue.number) && between(issue.created_at, from, to));
    const named = title && !/\$/.test(title) ? candidates.filter((issue) => L.norm(issue.title) === L.norm(title)) : [];
    const printed = candidates.filter((issue) => new RegExp(`(?:^|[^\\d#])${issue.number}(?:[^\\d]|$)`, 'm').test(String(row._result || '')));
    const found = named.length === 1 ? named[0] : !named.length && candidates.length === 1 && row._alone ? candidates[0] : !named.length && printed.length === 1 ? printed[0] : null;
    if (found) {
      usedIssues.add(found.number);
      Object.assign(row, { target: found.number, github_match: named.length === 1 ? 'title and time' : candidates.length === 1 && row._alone ? 'time' : 'time and number in the result', github_time: found.created_at });
    } else row.github_match = 'not found';
  } else if (row.kind === 'pr_created') {
    const candidates = [...github.pulls.values()].filter((pull) => !usedPulls.has(pull.number) && between(pull.created_at, from, to));
    const head = write.fields?.head;
    const named = head && !/\$/.test(head) ? candidates.filter((pull) => pull.head === head) : candidates.filter((pull) => write.fields?.title && L.norm(pull.title) === L.norm(write.fields.title));
    const found = named.length === 1 ? named[0] : !named.length && candidates.length === 1 && row._alone ? candidates[0] : null;
    if (found) {
      usedPulls.add(found.number);
      Object.assign(row, { target: found.number, target_branch: found.head, github_match: named.length === 1 ? (head && !/\$/.test(head) ? 'head branch and time' : 'title and time') : 'time', github_time: found.created_at });
    } else row.github_match = 'not found';
  } else if (row.kind === 'issue_comment' && target) {
    const candidates = [...github.comments.values()].filter((comment) => comment.issue === target && !usedComments.has(comment.id) && between(comment.created_at, from, to));
    const shown = [...String(row._result || '').matchAll(/\/(?:issues|pull)\/(\d+)#issuecomment-(\d+)/g)].filter((match) => Number(match[1]) === target).map((match) => github.comments.get(Number(match[2]))).filter((comment) => comment && !usedComments.has(comment.id));
    const worded = write.body ? candidates.filter((comment) => sameStart(comment.body, write.body)) : [];
    candidates.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
    const found = shown[0] || worded[0] || candidates[0];
    if (found) {
      usedComments.add(found.id);
      Object.assign(row, { comment_id: found.id, github_match: shown[0] ? 'comment id in the result' : worded[0] ? 'issue, words and time' : 'issue and time', github_time: found.created_at });
      if (!row.comment_type) Object.assign(row, { comment_type: L.commentType(found.body), comment_type_from: 'github', body_chars: found.body.length });
    } else row.github_match = 'not found';
  } else if (row.kind === 'comment_edited' && write.comment) {
    const found = github.comments.get(Number(write.comment));
    if (found) {
      Object.assign(row, { target: found.issue, comment_id: found.id, github_match: 'comment id', github_time: found.updated_at });
      if (!row.comment_type) Object.assign(row, { comment_type: L.commentType(found.body), comment_type_from: 'github', body_chars: found.body.length });
    } else row.github_match = /\$/.test(write.comment) ? '' : 'not found';
  } else if (row.kind === 'issue_closed' && target) {
    const found = github.issues.get(target);
    row.github_match = found ? (between(found.closed_at, from, to) ? 'closed in the window' : found.closed_at ? 'closed at another time' : 'open') : 'not found';
    row.github_time = found?.closed_at || '';
  } else if ((row.kind === 'pr_closed' || row.kind === 'pr_merged') && target) {
    const found = github.pulls.get(target);
    const time = row.kind === 'pr_merged' ? found?.merged_at : found?.closed_at;
    row.github_match = found ? (between(time, from, to) ? 'in the window' : time ? 'at another time' : row.kind === 'pr_merged' ? 'not merged' : 'open') : 'not found';
    row.github_time = time || '';
  }
}

const ERROR_LINE = /^(?:gh: .*|error parsing .*|.*\(HTTP \d{3}\).*|error: .*|fatal: .*|.*\[(?:remote )?rejected\].*|remote: error: .*|To prevent .*|Permission to use .*|.*GH\d{3}: .*)$/m;
// The first command of a call that is not `cd` or an assignment, as its first two words that are not flags.
function commandKey(command) {
  for (const part of L.simpleCommands(command)) {
    const argv = L.words(part.text).filter((word) => !/^[A-Za-z_]\w*=/.test(word));
    if (argv.length === 0 || argv[0] === 'cd') continue;
    return argv.filter((word) => !word.startsWith('-')).slice(0, 2).join(' ');
  }
  return '';
}

const targetKind = (kind) => (/^pr_/.test(kind) ? 'pr' : /^branch_|^tag_/.test(kind) ? 'branch' : /^ci_/.test(kind) ? 'run' : /^comment_/.test(kind) ? 'comment' : kind === 'graphql_mutation' ? 'graphql' : 'issue');

for (const session of index.sessions) {
  const events = L.load(session.id);
  if (events.length === 0) continue;
  const turns = L.turnsOf(events);
  const calls = L.toolCalls(events);
  const turnOf = new Map();
  for (const turn of turns) for (const event of [...turn.main, ...turn.sub]) if (event.kind === 'assistant') for (const block of event.blocks) if (block.type === 'tool_use') turnOf.set(block.id, turn.index);
  const taskEnd = new Map();
  const taskStatus = new Map();
  for (const event of events) {
    if (event.kind !== 'system' || event.sub !== 'task_notification' || !event.task_id) continue;
    taskEnd.set(event.task_id, event.t);
    taskStatus.set(event.task_id, event.status || '');
  }
  // agent-kit commands whose output went to a file or to the background, to be read back later
  const logRuns = new Map();
  const taskRuns = new Map();
  const readBack = (call, text) => {
    const named = call.name === 'Bash' ? call.input.command || '' : `${call.input.file_path || ''} ${call.input.task_id || ''}`;
    const runs = [];
    for (const [path, run] of logRuns) if (named.includes(path) || named.includes(`/${path.split('/').at(-1)}`)) runs.push([run, 'its log file']);
    for (const match of named.matchAll(/tasks\/(\w+)\.output|\b(b[a-z0-9]{8})\b/g)) for (const run of taskRuns.get(match[1] || match[2]) || []) runs.push([run, 'its background output']);
    if (runs.length === 0) return;
    const [run, where] = runs.at(-1);
    for (const line of L.kitLines(text)) {
      if (!L.KIT_FAILURE_WORDS.has(line.word) || line.mid_line || run.reported.has(line.line)) continue;
      run.reported.add(line.line);
      failures.push({ ...common(run.call), kind: 'kit', command: `kit ${run.kit.sub}`, command_excerpt: L.excerpt(run.kit.text, 200), exit: '', exit_is_kits: '', words: line.word, error_line: L.excerpt(line.line, 200), evidence: `a failure line read back from ${where}, at ${call.result_at || call.at}` });
    }
  };
  const states = new Map();
  const stateOf = (agent) => {
    if (!states.has(agent || '')) states.set(agent || '', { cwd: L.CHECKOUT, files: new Map(), branch: '' });
    return states.get(agent || '');
  };
  const seenKit = new Set();
  const common = (call) => ({ session_id: session.id, short: L.short(session.id), role: roleOf(session.id), time: call.at, turn: turnOf.get(call.id) ?? '', actor: call.parent ? 'subagent' : 'main', tool_use_id: call.id });

  // what agent-kit wrote itself, from the lines it printed
  const kitWrites = (call, text) => {
    for (const line of L.kitLines(text)) {
      const base = { ...common(call), time: call.result_at || call.at, via: `kit (${line.word} line)`, excerpt: L.excerpt(line.line, 200), exit: '', background: '' };
      const push = (row, key) => {
        if (seenKit.has(key)) return;
        seenKit.add(key);
        const full = { ...base, ...row, target_kind: targetKind(row.kind) };
        lookUp(full, {}, '2026-12-01T00:00:00Z', call.result_at || call.at);
        if (full.github_match === 'in the window' || full.github_match === 'closed in the window') full.github_match = 'yes, before the line was read';
        writes.push(full);
      };
      if (line.word === 'merged' || line.word === 'gate merged') {
        push({ kind: 'pr_merged', target: line.pr }, `merged ${line.pr}`);
        for (const issue of (line.closed || '').split(' ').filter(Boolean)) push({ kind: 'issue_closed', target: issue }, `closed ${issue}`);
      } else if (line.word === 'closed' && !line.mid_line) push({ kind: 'issue_closed', target: line.issue }, `closed ${line.issue}`);
      else if (line.word === 'closed issues') for (const issue of (line.closed || '').split(' ').filter(Boolean)) push({ kind: 'issue_closed', target: issue }, `closed ${issue}`);
      else if ((line.word === 'failed' || line.word === 'stuck') && !line.mid_line) {
        // posted once per commit, so a line read again for the same PR and round is the same comment
        const round = /round (\d+) of/.exec(line.line)?.[1] || '';
        const key = `gate comment ${line.pr} ${round}`;
        if (seenKit.has(key)) continue;
        seenKit.add(key);
        const full = { ...base, kind: 'issue_comment', target: line.pr, target_kind: 'pr', comment_type: 'gate_failure', comment_type_from: 'kit line' };
        if (github) {
          const found = [...github.comments.values()].filter((comment) => comment.issue === Number(line.pr) && !usedComments.has(comment.id) && /<!-- kit gate \w+ -->/.test(comment.body) && Date.parse(comment.created_at) <= Date.parse(call.result_at || call.at) + 5000).at(-1);
          if (found) {
            usedComments.add(found.id);
            Object.assign(full, { comment_id: found.id, github_match: 'gate comment on the PR before the line was read', github_time: found.created_at, body_chars: found.body.length });
          } else full.github_match = 'not found';
        }
        writes.push(full);
      }
    }
  };

  const endBackground = () => {
    for (const [task, runs] of taskRuns) {
      if (taskStatus.get(task) !== 'failed') continue;
      for (const run of runs) failures.push({ ...common(run.call), kind: 'kit', command: `kit ${run.kit.sub}`, command_excerpt: L.excerpt(run.kit.text, 200), exit: '', exit_is_kits: run.kit.only ? 'yes' : 'not certain: other commands in the call, or piped', words: '', error_line: '', evidence: `its background task ${task} ended as failed at ${taskEnd.get(task)}` });
    }
  };
  for (const event of events) {
    if (event.kind === 'system' && event.sub === 'permission_denied') {
      const call = calls.get(event.tool_use_id);
      const command = call?.input?.command || String(event.message || '').replace(/^Permission to use \w+ with command /, '');
      failures.push({ session_id: session.id, short: L.short(session.id), role: roleOf(session.id), time: event.t, turn: call ? turnOf.get(call.id) ?? '' : '', kind: 'permission_denied', command: commandKey(command), command_excerpt: L.excerpt(command, 200), exit: '', error_line: L.excerpt(event.decision_reason || event.message, 200), evidence: `system/permission_denied event (${event.decision_reason_type || ''}; tool ${event.tool_name || ''})`, tool_use_id: event.tool_use_id || '' });
      continue;
    }
    if (event.kind !== 'assistant') continue;
    for (const block of event.blocks) {
      if (block.type !== 'tool_use') continue;
      const call = calls.get(block.id);
      if (!call) continue;
      const state = stateOf(call.agent);
      if (call.name === 'Write') state.files.set(call.input.file_path || '', call.input.content || '');
      if (call.name === 'Read' || call.name === 'TaskOutput') {
        kitWrites(call, String(call.result ?? ''));
        readBack(call, String(call.result ?? ''));
      }
      if (call.name !== 'Bash') continue;

      const command = call.input.command || '';
      const scan = L.scanDeep(command, state);
      const exit = L.bashExit(call);
      const result = String(call.result ?? '');
      const background = exit.note === 'background';
      const to = background ? taskEnd.get(exit.task) || new Date(Date.parse(call.at) + 3600000).toISOString() : call.result_at || call.at;
      const exitText = exit.status === '' ? exit.note : exit.status;
      const errorLine = background ? '' : L.excerpt(ERROR_LINE.exec(result)?.[0], 200);

      if (!background && exit.note !== 'denied' && call.result !== undefined) bashCalls.push({ base: common(call), at: call.at, to, command, result, exit: exitText });

      for (const git of scan.git) if ((git.sub === 'checkout' || git.sub === 'branch_create') && git.branch && !/\$/.test(git.branch) && !/^(?:-|origin\/|FETCH_HEAD|HEAD)/.test(git.branch)) state.branch = git.branch;

      const creations = scan.writes.filter((write) => write.kind === 'issue_created' || write.kind === 'pr_created').length;
      for (const write of scan.writes) {
        const row = {
          ...common(call),
          kind: write.kind,
          target_kind: targetKind(write.kind),
          target: /\$/.test(String(write.target)) ? '' : write.target,
          target_branch: write.fields?.head || '',
          target_from: 'command',
          repo_other: write.repo && write.repo !== L.REPO ? write.repo : '',
          via: write.via_script ? `${write.via} in ${write.via_script}` : write.via,
          comment_type: write.kind === 'issue_comment' || write.kind === 'comment_edited' ? L.commentType(write.body) : '',
          comment_type_from: (write.kind === 'issue_comment' || write.kind === 'comment_edited') && write.body ? `command (${write.body_from})` : '',
          body_chars: write.body === undefined ? '' : write.body.length,
          comment_id: write.comment && !/\$/.test(write.comment) ? write.comment : '',
          expanded: write.expanded,
          forced: write.force ? 'yes' : '',
          exit: exitText,
          exit_scope: scan.parts === 1 ? 'command' : 'whole_call',
          background: background ? exit.task || 'yes' : '',
          error_line: errorLine,
          excerpt: L.excerpt(write.text, 200),
          _alone: creations === 1,
          _result: background ? '' : result,
          conditional: write.conditional || '',
          write_index: scan.writes.indexOf(write),
        };
        if (write.via === 'git push') {
          row.target_branch = '';
          if (!row.target) {
            const shown = /(?:->|set up to track(?: remote branch)?) '?(?:origin\/)?([\w./-]+?)'?(?:\s|\.|$)/.exec(result)?.[1];
            if (shown && !background) Object.assign(row, { target: shown, target_from: 'push output' });
            else if (state.branch) Object.assign(row, { target: state.branch, target_from: 'last checkout seen in the session' });
            else row.target_from = '';
          }
        } else if (!background && (write.kind === 'issue_created' || write.kind === 'pr_created') && creations === 1) {
          const shown = new Set([...result.matchAll(/github\.com\/[^/\s]+\/[^/\s]+\/(?:issues|pull)\/(\d+)(?!\d*#issuecomment)/g), ...result.matchAll(/"number":\s*(\d+)/g), ...result.matchAll(/^(\d+)(?: \d+)?\s*$/gm)].map((match) => match[1]));
          if (shown.size === 1) Object.assign(row, { target: [...shown][0], target_from: 'result' });
          else row.target_from = '';
        }
        if (exit.note !== 'denied') lookUp(row, write, call.at, to);
        if ((write.kind === 'issue_created' || write.kind === 'pr_created') && row.github_match && row.github_match !== 'not found') row.target_from = row.target_from === 'result' ? 'result; GitHub agrees' : 'github';
        writes.push(row);
      }
      for (const hidden of scan.hidden) {
        const window = background ? null : L.githubBetween(call.at, to);
        writes.push({ ...common(call), kind: 'scripted', target_kind: '', target: '', via: hidden.how, exit: exitText, exit_scope: 'whole_call', background: background ? exit.task || 'yes' : '', excerpt: L.excerpt(hidden.text, 200), github_match: window ? `in the window: issues created ${window.issues.map((issue) => issue.number).join(' ') || 'none'}; comments on ${window.comments.map((comment) => comment.issue).join(' ') || 'none'}; closed ${window.closed.map((issue) => issue.number).join(' ') || 'none'}` : '' });
      }

      // agent-kit commands
      const direct = scan.kit.filter((kit) => !kit.to_file);
      const lines = background ? [] : L.kitLines(result).filter((line) => !line.mid_line || direct.length);
      for (const kit of scan.kit) {
        const bad = kit.to_file || background ? [] : lines.filter((line) => L.KIT_FAILURE_WORDS.has(line.word));
        const kitExit = !background && typeof exit.status === 'number' && exit.status !== 0 && (kit.only || (kit.last && !kit.piped));
        kitRuns.push({ command: `kit ${kit.sub}`, role: roleOf(session.id) });
        const run = { call, kit, reported: new Set() };
        if (kit.to_file) logRuns.set(kit.to_file, run);
        if (background && exit.task) taskRuns.set(exit.task, [...(taskRuns.get(exit.task) || []), run]);
        if (kit.sub === 'branch' && /--create\b/.test(kit.args) && exit.note !== 'denied') {
          // `kit branch integration <plan> --create` pushes the branch if the remote has none of that name;
          // for any other type it makes a local branch and switches to it.
          const type = kit.args.split(' ')[0];
          const made = background ? '' : new RegExp(`^${type.replace(/[^\\w-]/g, '')}/\\S+$`, 'm').exec(result)?.[0] || '';
          if (type === 'integration') writes.push({ ...common(call), kind: 'branch_pushed', target_kind: 'branch', target: made, target_from: made ? 'result' : '', via: 'kit branch --create', conditional: 'only if the remote had no such branch', exit: exitText, exit_scope: scan.parts === 1 ? 'command' : 'whole_call', background: background ? exit.task || 'yes' : '', excerpt: L.excerpt(kit.text, 200) });
          else if (made) state.branch = made;
        }
        if (!kitExit && bad.length === 0 && exit.note !== 'denied') continue;
        const first = bad[0]?.line || (kitExit ? result.replace(/^Exit code \d+\s*/, '').split('\n').find((line) => line.trim() && !/^> /.test(line)) : '') || '';
        failures.push({
          ...common(call),
          kind: exit.note === 'denied' ? 'kit_denied' : 'kit',
          command: `kit ${kit.sub}`,
          command_excerpt: L.excerpt(kit.text, 200),
          exit: kitExit ? exit.status : exitText,
          exit_is_kits: kitExit ? 'yes' : kit.only ? 'yes' : 'not certain: other commands in the call, or piped',
          words: [...new Set(bad.map((line) => line.word))].join('; '),
          error_line: L.excerpt(first, 200),
          evidence: [kitExit ? 'non-zero exit with kit last or alone in the call' : '', bad.length ? 'a failure line in its output' : '', exit.note === 'denied' ? 'the call was denied' : ''].filter(Boolean).join('; '),
        });
      }
      if (!background) {
        kitWrites(call, result);
        if (scan.kit.length === 0) readBack(call, result);
      }
    }
  }
  endBackground();
}

// ---------- writes that only GitHub's record shows ----------
//
// A loop, a shell function or a script in another language makes several writes from one line
// of a command, or from none the command shows. Each issue, comment and close that GitHub holds
// from the run and that no row above accounts for is given to a Bash call when exactly one call,
// over all sessions, was running at that moment and names it: see README.actions.md, "Inferred writes".
if (github) {
  const word = (number) => new RegExp(`(?:^|[^\\d/#.])#?${number}(?:$|[^\\d])`, 'm');
  const first = L.load(ORCHESTRATOR)[0].t;
  const last = L.load(ORCHESTRATOR).at(-1).t;
  const during = (time) => time && Date.parse(time) >= Date.parse(first) && Date.parse(time) <= Date.parse(last);
  const running = (time) => bashCalls.filter((call) => between(time, call.at, call.to));
  const give = (kind, number, time, calls, how, extra = {}) => {
    if (calls.length !== 1) return false;
    const call = calls[0];
    const open = writes.find((row) => row.tool_use_id === call.base.tool_use_id && row.kind === kind && !row.comment_id && (row.github_match === 'not found' || !row.github_match) && (!row.target || String(row.target) === String(number)) && row.exit !== 'denied');
    const row = open || { ...call.base, kind, target_kind: targetKind(kind), via: 'inferred', exit: call.exit, exit_scope: 'whole_call', background: '', excerpt: L.excerpt(call.command, 200) };
    Object.assign(row, { target: number, target_from: 'github', github_match: how, github_time: time, expanded: row.expanded || 'by a loop, a function or a script', ...extra });
    if (!open) writes.push(row);
    return true;
  };
  const writesGh = (call) => /\bgh api\b|python|\.py\b|\.sh\b|\.mjs\b/.test(call.command);
  const haveIssue = new Set(writes.filter((row) => row.kind === 'issue_created' && row.target).map((row) => String(row.target)));
  for (const issue of github.issues.values()) {
    if (issue.is_pr || haveIssue.has(String(issue.number)) || !during(issue.created_at)) continue;
    give('issue_created', issue.number, issue.created_at, running(issue.created_at).filter((call) => writesGh(call) && word(issue.number).test(call.result)), 'time, and its number in the result');
  }
  const haveComment = new Set(writes.filter((row) => row.comment_id).map((row) => String(row.comment_id)));
  for (const comment of github.comments.values()) {
    if (haveComment.has(String(comment.id)) || !during(comment.created_at)) continue;
    const then = running(comment.created_at);
    const extra = { comment_id: comment.id, comment_type: L.commentType(comment.body), comment_type_from: 'github', body_chars: comment.body.length };
    if (give('issue_comment', comment.issue, comment.created_at, then.filter((call) => call.result.includes(`issuecomment-${comment.id}`)), 'time, and its comment id in the result', extra)) continue;
    give('issue_comment', comment.issue, comment.created_at, then.filter((call) => writesGh(call) && /comments|python|\.py\b/.test(call.command) && (word(comment.issue).test(call.command) || word(comment.issue).test(call.result))), 'time, and its issue number in the command or the result', extra);
  }
  const haveClosed = new Set(writes.filter((row) => row.kind === 'issue_closed' && row.target && !/another time|open|not found/.test(row.github_match || '')).map((row) => String(row.target)));
  for (const issue of github.issues.values()) {
    if (issue.is_pr || haveClosed.has(String(issue.number)) || !during(issue.closed_at)) continue;
    give('issue_closed', issue.number, issue.closed_at, running(issue.closed_at).filter((call) => /state=closed|python|\.py\b|close/.test(call.command) && writesGh(call) && (word(issue.number).test(call.command) || word(issue.number).test(call.result))), 'time, and its number in the command or the result');
  }
}

writes.sort((a, b) => a.time.localeCompare(b.time));
// one row for a line read back twice (from the log and from the background output)
const seenFailure = new Set();
for (let at = failures.length - 1; at >= 0; at -= 1) {
  const row = failures[at];
  if (!/read back/.test(row.evidence || '')) continue;
  const key = `${row.tool_use_id}|${row.command}|${row.error_line}`;
  if (seenFailure.has(key)) failures.splice(at, 1);
  seenFailure.add(key);
}
failures.sort((a, b) => a.time.localeCompare(b.time));
for (const [at, row] of writes.entries()) row.n = at + 1;

L.writeCsv('session_writes.csv', ['n', 'session_id', 'short', 'role', 'time', 'turn', 'actor', 'kind', 'target_kind', 'target', 'target_branch', 'target_from', 'repo_other', 'via', 'comment_type', 'comment_type_from', 'body_chars', 'comment_id', 'github_match', 'github_time', 'expanded', 'conditional', 'forced', 'exit', 'exit_scope', 'background', 'error_line', 'excerpt', 'tool_use_id', 'write_index'], writes);
L.writeCsv('command_failures.csv', ['session_id', 'short', 'role', 'time', 'turn', 'kind', 'command', 'exit', 'exit_is_kits', 'words', 'error_line', 'evidence', 'command_excerpt', 'tool_use_id'], failures);

const summary = new Map();
for (const run of kitRuns) {
  const key = `kit|${run.command}`;
  if (!summary.has(key)) summary.set(key, { kind: 'kit', command: run.command, runs: 0, runs_orchestrator: 0, runs_children: 0, failures: 0, failures_orchestrator: 0, failures_children: 0, exits: {}, words: {}, sessions: new Set() });
  const row = summary.get(key);
  row.runs += 1;
  row[run.role === 'orchestrator' ? 'runs_orchestrator' : 'runs_children'] += 1;
}
for (const failure of failures) {
  const kind = failure.kind === 'permission_denied' ? 'permission_denied' : 'kit';
  const key = `${kind}|${failure.command}`;
  if (!summary.has(key)) summary.set(key, { kind, command: failure.command, runs: '', runs_orchestrator: '', runs_children: '', failures: 0, failures_orchestrator: 0, failures_children: 0, exits: {}, words: {}, sessions: new Set() });
  const row = summary.get(key);
  row.failures += 1;
  row[failure.role === 'orchestrator' ? 'failures_orchestrator' : 'failures_children'] += 1;
  row.exits[failure.exit] = (row.exits[failure.exit] || 0) + 1;
  for (const word of String(failure.words || '').split('; ').filter(Boolean)) row.words[word] = (row.words[word] || 0) + 1;
  row.sessions.add(failure.session_id);
}
const tally = (object) => Object.entries(object).sort((a, b) => b[1] - a[1]).map(([name, total]) => `${name === '' ? 'none' : name}:${total}`).join(' ');
L.writeCsv(
  'command_failures_summary.csv',
  ['kind', 'command', 'runs', 'runs_orchestrator', 'runs_children', 'failures', 'failures_orchestrator', 'failures_children', 'sessions_with_a_failure', 'by_exit', 'by_word'],
  [...summary.values()].sort((a, b) => b.failures - a.failures || String(a.command).localeCompare(String(b.command))).map((row) => ({ ...row, sessions_with_a_failure: row.sessions.size, by_exit: tally(row.exits), by_word: tally(row.words) })),
);

console.log('writes by kind:', JSON.stringify(L.count(writes, 'kind')));
console.log('writes by role:', JSON.stringify(L.count(writes, 'role')));
console.log('comment types:', JSON.stringify(L.count(writes.filter((row) => row.kind === 'issue_comment'), (row) => row.comment_type || 'unknown')));
console.log('github match:', JSON.stringify(L.count(writes, (row) => `${row.kind}: ${String(row.github_match || 'not looked up').replace(/^in the window: .*/, 'window listed')}`)));
console.log('failures:', JSON.stringify(L.count(failures, (row) => `${row.kind} ${row.command}`)));
