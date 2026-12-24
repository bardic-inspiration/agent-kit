import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { loadPolicy } from '../lib/policy.mjs';
import { gitIn } from '../lib/shell.mjs';

/**
 * The event the host passes on stdin, with the repo's root and policy. Null when the repo has no
 * policy file: the plugin loads in every session, and its hooks act only where a repo opted in.
 */
export function hookInput() {
  const event = JSON.parse(readFileSync(0, 'utf8'));
  if (typeof event?.cwd !== 'string' || !event.cwd) return null;
  const root = gitIn(event.cwd).try('rev-parse', '--show-toplevel');
  if (!root) return null;
  const policy = loadPolicy(root);
  return policy.found ? { event, root, policy } : null;
}

/** The first or last part of a file, for transcripts too long to read on every call. */
export function readPart(path, bytes, from) {
  const file = openSync(path, 'r');
  try {
    const { size } = fstatSync(file);
    const length = Math.min(bytes, size);
    const buffer = Buffer.alloc(length);
    readSync(file, buffer, 0, length, from === 'end' ? size - length : 0);
    return buffer.toString('utf8');
  } finally {
    closeSync(file);
  }
}

export const tell = (hookEventName, additionalContext) => console.log(JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext } }));

/** A hook must never get in a session's way: a fault is reported on stderr and the session goes on. */
export function runHook(hook) {
  try {
    const input = hookInput();
    if (input) hook(input);
  } catch (error) {
    console.error(`agent-kit hook: ${error.message}`);
  }
}
