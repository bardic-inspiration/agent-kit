// PostToolUse (Claude/Codex) or PreInvocation (Antigravity): only sessions whose first prompt gives them a role, and those that run `kit advance`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitIn } from '../lib/shell.mjs';
import { context, roleIn } from './context.mjs';
import { isSubagent, runHook, sessionId, tell, transcriptPath } from './input.mjs';

const REPEAT_EVERY = 25_000;
/** An owner starts an orchestrator in their own words, so it is known by the command that only it runs. */
const ORCHESTRATES = /\bkit(?:\.mjs)?["']?\s+advance\s+["']?#?\d/;

/** Said once to every orchestrator, because the session that started it, if one did, can't be relied on to let go. */
const ON_ITS_OWN = 'You run this plan on your own: report to the owner in this session, and nowhere else. If the owner started you, that is all. If another session did, it shouldn\'t listen to the build. Send it nothing, except that your repeating check is set when it hands a run over to you. And if you have the tool `mcp__ccd_session_mgmt__detach_session`, call it once with session_id "self", or it is woken after each of your turns. If that fails, go on.';

const NEXT = {
  review: 'Change nothing. Then comment on the issue you were given with your findings, their evidence, the revisions reviewed and what remains unchecked, ending with the line "Status: handed over". Put it in your reply only if you have no issue or can\'t post there. Then stop: a fresh session continues from that comment. The kit\'s `handover` skill has the steps.',
  worker: 'If your PR waits only for its checks or its merge, you are finished: say so in your reply and stop, without a handover. Otherwise finish the step in hand, commit and push it, then comment on the issue you were given with each acceptance criterion as met, not met or not checked, the last full test run and its commit, each design rule the work breaks, what is left and anything the branch does not show, ending with the line "Status: handed over". Put it in your reply only if you have no issue or can\'t post there. Then stop: a fresh session continues from that comment. The kit\'s `handover` skill has the steps.',
  orchestrator: 'Act on what `kit advance` printed, bring the notes on the plan up to date with `kit notes`, then start a fresh orchestrator from them and stop your own checks. "Handing the run over" in the kit\'s `sentinel` skill has the steps.',
};

runHook(({ event, root, policy, host }) => {
  if (isSubagent(event)) return;
  const id = sessionId(event);
  if (!/^[\w-]+$/.test(id ?? '')) return;
  const path = transcriptPath(event);
  const assumed = ORCHESTRATES.test(event.tool_input?.command ?? '') ? 'orchestrator' : undefined;
  let usage = path && existsSync(path) ? context(path, policy, assumed) : null;
  if (!usage && host === 'antigravity' && typeof event.lastUserInput === 'string') {
    const role = roleIn(event.lastUserInput);
    if (role) usage = { ...role, tokens: null };
  }
  if (!usage) return;
  const { role, unknown, tokens, limit } = usage;

  const hookEventName = host === 'antigravity' ? 'PreInvocation' : 'PostToolUse';
  const gitDir = gitIn(root)('rev-parse', '--path-format=absolute', '--git-dir');
  const roleMemo = join(gitDir, `kit-role-${id}`);
  if (unknown && !existsSync(roleMemo)) {
    writeFileSync(roleMemo, unknown);
    return tell(hookEventName, `The kit doesn't know the role "${unknown}" in "kit-role: ${unknown}", so it treats this session as a worker. It knows worker, review and orchestrator. If you review, change nothing. Say so in your last message, so that whoever wrote the prompt can correct the next one.`, host);
  }
  if (tokens !== null && tokens < limit) {
    if (role !== 'orchestrator' || existsSync(roleMemo)) return;
    writeFileSync(roleMemo, role);
    return tell(hookEventName, ON_ITS_OWN, host);
  }

  const memo = join(gitDir, `kit-budget-${id}`);
  const previous = existsSync(memo) ? readFileSync(memo, 'utf8') : null;
  if (tokens === null) {
    if (previous !== null) return;
    writeFileSync(memo, 'unknown');
    return tell(hookEventName, 'Context usage unknown. Check remaining space after each step and hand over before compaction. Keep reviews read-only.', host);
  }
  if (previous !== null && tokens < Number(previous) + REPEAT_EVERY) return;
  writeFileSync(memo, String(tokens));
  tell(hookEventName, `This session holds ${Math.round(tokens / 1000)}k tokens of context, past its budget of ${Math.round(limit / 1000)}k. Hand over now. ${NEXT[role]}`, host);
});
