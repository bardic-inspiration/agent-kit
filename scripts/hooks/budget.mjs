// PostToolUse: tells a worker or review session that has outgrown its context budget to hand over.
// Such a session is told apart by the line `kit-role: worker` or `kit-role: review` in the prompt
// that started it, which sentinel writes. Others are left alone: an orchestrator may compact, and a
// person can see for themselves how long a session has run.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPart, runHook, tell } from './input.mjs';

const REPEAT_EVERY = 25_000;

const entries = (text) =>
  text.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return []; // A line cut off by reading only part of the file.
    }
  });

function role(transcript) {
  const first = entries(readPart(transcript, 512 * 1024, 'start')).find((entry) => entry.type === 'user' && !entry.isSidechain);
  return /kit-role: (worker|review)\b/.exec(JSON.stringify(first?.message?.content ?? ''))?.[1];
}

function contextTokens(transcript) {
  const last = entries(readPart(transcript, 1024 * 1024, 'end')).findLast((entry) => entry.type === 'assistant' && !entry.isSidechain && entry.message?.usage);
  const usage = last?.message.usage ?? {};
  return (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.output_tokens ?? 0);
}

runHook(({ event, policy }) => {
  if (event.agent_id || !existsSync(event.transcript_path)) return;
  const tokens = contextTokens(event.transcript_path);
  if (tokens < policy.budget || !role(event.transcript_path)) return;

  const memo = join(tmpdir(), `kit-budget-${event.session_id}`);
  if (existsSync(memo) && tokens < Number(readFileSync(memo, 'utf8')) + REPEAT_EVERY) return;
  writeFileSync(memo, String(tokens));
  tell(
    'PostToolUse',
    `This session holds ${Math.round(tokens / 1000)}k tokens of context, past its budget of ${Math.round(policy.budget / 1000)}k. Hand over now: finish the step in hand, commit and push it, then comment on the issue you were given with what is done, what is left and anything you learned that the branch doesn't show, ending with the line "Status: handed over". End your turn there. A fresh session continues from that comment.`,
  );
});
