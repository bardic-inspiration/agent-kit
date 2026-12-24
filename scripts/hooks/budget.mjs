// PostToolUse (Claude/Codex) or PreInvocation (Antigravity): only sessions whose initial prompt marks them as workers or reviewers.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitIn } from '../lib/shell.mjs';
import { context } from './context.mjs';
import { isSubagent, runHook, sessionId, tell, transcriptPath } from './input.mjs';

const REPEAT_EVERY = 25_000;

runHook(({ event, root, policy, host }) => {
  if (isSubagent(event)) return;
  const id = sessionId(event);
  if (!/^[\w-]+$/.test(id ?? '')) return;
  const path = transcriptPath(event);
  let usage = path && existsSync(path) ? context(path, policy.budget) : null;
  if (!usage && host === 'antigravity' && typeof event.lastUserInput === 'string') {
    const role = /^kit-role: (worker|review)\s*$/m.exec(event.lastUserInput)?.[1];
    if (role) usage = { role, tokens: null, limit: policy.budget };
  }
  if (!usage) return;
  const { role, tokens, limit } = usage;
  if (tokens !== null && tokens < limit) return;

  const hookEventName = host === 'antigravity' ? 'PreInvocation' : 'PostToolUse';
  const memo = join(gitIn(root)('rev-parse', '--path-format=absolute', '--git-dir'), `kit-budget-${id}`);
  const previous = existsSync(memo) ? readFileSync(memo, 'utf8') : null;
  if (tokens === null) {
    if (previous !== null) return;
    writeFileSync(memo, 'unknown');
    return tell(hookEventName, 'Context usage unknown. Check remaining space after each step and hand over before compaction. Keep reviews read-only.', host);
  }
  if (previous !== null && tokens < Number(previous) + REPEAT_EVERY) return;
  writeFileSync(memo, String(tokens));
  const next = role === 'review'
    ? 'Change nothing. Then comment on the issue you were given with your findings, their evidence, the revisions reviewed and what remains unchecked'
    : 'If your PR waits only for its checks or its merge, you are finished: say so in your reply and stop, without a handover. Otherwise finish the step in hand, commit and push it, then comment on the issue you were given with each acceptance criterion as met, not met or not checked, each design rule the work breaks, what is left and anything the branch does not show';
  tell(hookEventName, `This session holds ${Math.round(tokens / 1000)}k tokens of context, past its budget of ${Math.round(limit / 1000)}k. Hand over now. ${next}, ending with the line "Status: handed over". Put it in your reply only if you have no issue or can't post there. Then stop: a fresh session continues from that comment. The kit's \`handover\` skill has the steps.`, host);
});
