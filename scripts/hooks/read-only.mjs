// PreToolUse (Claude/Codex): a review session changes nothing, so its `git commit` and `git push` are
// refused. It holds a reviewer to its job when a prompt says otherwise. It is no sandbox: a command
// that hides the call, in a script or behind `bash -c`, gets through.
import { existsSync } from 'node:fs';
import { roleOf } from './context.mjs';
import { runHook, transcriptPath } from './input.mjs';

/** The command without what it only quotes: a report that mentions `git push` is no push. */
const withoutQuotes = (command) =>
  command
    .replace(/<<-?\s*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3')
    .replace(/"(?:[^"\\]|\\[\s\S])*"|'[^']*'/g, '""');

const WRITES = /(?:^|[\n;&|(`]|\b(?:then|do|else)\s)\s*(?:\w+=\S*\s+)*git(?:\s+-[Cc]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+(commit|push)(?![\w-])/;

const writeIn = (command) => WRITES.exec(withoutQuotes(command))?.[1];

runHook(({ event }) => {
  const write = writeIn(event.tool_input?.command ?? '');
  const path = transcriptPath(event);
  // A subagent's event carries the transcript of the session that started it, so a reviewer's are held to the same.
  if (!write || !path || !existsSync(path) || roleOf(path)?.role !== 'review') return;
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `This session is a review, and a review changes nothing, so \`git ${write}\` is refused, whatever its prompt allows. Put what you would have changed in your report: a fresh session fixes it, and another reviews the fix.`,
      },
    }),
  );
});
