// PostToolUse: only sessions whose initial prompt marks them as workers or reviewers.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitIn } from '../lib/shell.mjs';
import { context } from './context.mjs';
import { runHook, tell } from './input.mjs';

const REPEAT_EVERY = 25_000;

runHook(({ event, root, policy }) => {
  if (event.agent_id || !event.transcript_path || !existsSync(event.transcript_path)) return;
  const usage = context(event.transcript_path, policy.budget);
  if (!usage || !/^[\w-]+$/.test(event.session_id ?? '')) return;
  const { role, tokens, limit } = usage;
  if (tokens !== null && tokens < limit) return;

  const memo = join(gitIn(root)('rev-parse', '--path-format=absolute', '--git-dir'), `kit-budget-${event.session_id}`);
  const previous = existsSync(memo) ? readFileSync(memo, 'utf8') : null;
  if (tokens === null) {
    if (previous !== null) return;
    writeFileSync(memo, 'unknown');
    return tell('PostToolUse', 'Context usage unknown. Check remaining space after each step and hand over before compaction. Keep reviews read-only.');
  }
  if (previous !== null && tokens < Number(previous) + REPEAT_EVERY) return;
  writeFileSync(memo, String(tokens));
  const next = role === 'review'
    ? 'Change nothing. Report findings, evidence, the revisions reviewed and what remains unchecked for a fresh reviewer.'
    : 'Finish the step in hand, commit and push it when authorized, then record what is done, what is left and anything the branch does not show on the assigned issue, or in your reply if posting is unavailable.';
  tell('PostToolUse', `This session holds ${Math.round(tokens / 1000)}k tokens of context, past its budget of ${Math.round(limit / 1000)}k. Hand over now. ${next} End with the line "Status: handed over" and stop.`);
});
