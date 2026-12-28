// PreToolUse (Claude/Codex): a review session changes nothing, so its `git commit` and `git push` are
// refused. It holds a reviewer to its job when a prompt says otherwise. It is no sandbox: a command
// that hides the call, in a script or a string that a shell runs, gets through.
import { existsSync } from 'node:fs';
import { roleOf } from './context.mjs';
import { runHook, transcriptPath } from './input.mjs';

/**
 * The simple commands in a line of shell, each as its words. What is quoted stays inside its word,
 * because a report that mentions `git push` is no push, and what `$(...)` or backticks run is a command
 * of its own. Comments and the text of a heredoc are left out.
 */
function simpleCommands(source) {
  const text = source.replace(/<<-?\s*(["']?)([^\s"'<>|;&()]+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|\)|$)/g, '$3');
  const found = [];
  let at = 0;
  /** Reads up to `end`, the character that closes a substitution, or to the end of the line. */
  function read(end) {
    let words = [];
    let word;
    const add = (more) => (word = (word ?? '') + more);
    const next = () => {
      if (word !== undefined) words.push(word);
      word = undefined;
    };
    const finish = () => {
      next();
      if (words.length > 0) found.push(words);
      words = [];
    };
    /** Reads one character that means the same inside double quotes as outside. */
    const shared = () => {
      if (text.startsWith('$(', at)) {
        at += 2;
        read(')');
        add('_');
      } else if (text[at] === '`') {
        at += 1;
        read('`');
        add('_');
      } else if (text[at] === '\\') {
        if (text[at + 1] !== '\n') add(text.slice(at, at + 2));
        at += 2;
      } else {
        add(text[at]);
        at += 1;
      }
    };
    while (at < text.length && text[at] !== end) {
      const char = text[at];
      if (char === "'") {
        const close = text.indexOf("'", at + 1);
        add(text.slice(at + 1, close < 0 ? text.length : close));
        at = close < 0 ? text.length : close + 1;
      } else if (char === '"') {
        at += 1;
        add('');
        while (at < text.length && text[at] !== '"') shared();
        at += 1;
      } else if (char === '#' && word === undefined) {
        while (at < text.length && text[at] !== '\n') at += 1;
      } else if (char === '(') {
        finish();
        at += 1;
        read(')');
      } else if (/[\n;&|)]/.test(char)) {
        finish();
        at += 1;
      } else if (/\s/.test(char)) {
        next();
        at += 1;
      } else shared();
    }
    at += 1;
    finish();
  }
  read();
  return found;
}

/** Words that come before a command and run it, or start a block of them. */
const LEADS = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', '{', 'time', 'command', 'exec', 'nohup', 'env', 'sudo', 'timeout', 'xargs']);
/** Git's own options that take their value as the next word. */
const VALUED = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);

/** `commit` or `push`, if one of the simple commands in a line is that. */
function writeIn(command) {
  for (const words of simpleCommands(command)) {
    let at = 0;
    while (at < words.length && (LEADS.has(words[at]) || /^\w+=/.test(words[at]) || (at > 0 && /^(?:-.*|\d+(?:\.\d+)?[smhd]?)$/.test(words[at])))) at += 1;
    if (!/(?:^|[\\/])git(?:\.exe)?$/.test(words[at] ?? '')) continue;
    at += 1;
    while (words[at]?.startsWith('-')) at += VALUED.has(words[at]) ? 2 : 1;
    if (['commit', 'push'].includes(words[at]) && !words.slice(at).some((word) => ['--help', '--dry-run'].includes(word))) return words[at];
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
