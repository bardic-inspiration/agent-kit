// PreToolUse (Claude/Codex): a review session changes nothing, so its `git commit` and `git push` are
// refused. It holds a reviewer to its job when a prompt says otherwise. It is no sandbox: a command
// that hides the call, in a script or a string that a shell runs, gets through.
import { existsSync } from 'node:fs';
import { roleOf } from './context.mjs';
import { runHook, transcriptPath } from './input.mjs';

/** The command without what it only quotes, because a report that mentions `git push` is no push. What `$(...)` runs inside double quotes stays. */
const withoutQuotes = (command) =>
  command
    .replace(/<<-?\s*(["']?)([^\s"'<>|;&()]+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|\)|$)/g, '$3')
    .replace(/\\\n/g, ' ')
    .replace(/"((?:[^"\\]|\\[\s\S])*)"|'[^']*'/g, (_, double = '') => `"" ${(double.match(/\$\([^()]*\)/g) ?? []).join(' ')}`);

/** Words that come before a command and run it, or start a block of them. */
const LEADS = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', '{', 'time', 'command', 'exec', 'nohup', 'env', 'sudo', 'timeout', 'xargs']);
/** Git's own options that take their value as the next word. */
const VALUED = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);

/** `commit` or `push`, if one of the simple commands in a line is that. */
function writeIn(command) {
  for (const part of withoutQuotes(command).split(/[\n;&|()`]+/)) {
    const words = part.trim().split(/\s+/);
    let at = 0;
    while (at < words.length && (LEADS.has(words[at]) || /^\w+=/.test(words[at]) || (at > 0 && /^(?:-.*|\d+(?:\.\d+)?[smhd]?)$/.test(words[at])))) at += 1;
    if (!/(?:^|[\\/])git(?:\.exe)?$/.test(words[at] ?? '')) continue;
    at += 1;
    while (words[at]?.startsWith('-')) at += VALUED.has(words[at]) ? 2 : 1;
    if (['commit', 'push'].includes(words[at])) return words[at];
  }
  return undefined;
}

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
