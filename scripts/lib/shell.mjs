import { spawnSync } from 'node:child_process';
import { KitError } from './errors.mjs';

/** Git in a folder. Throws a KitError with git's own message when it fails. */
export function gitIn(cwd) {
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (result.status !== 0) throw new KitError(`git ${args.join(' ')} failed:\n${(result.stderr || result.stdout || String(result.error)).trim()}`);
    return result.stdout.trim();
  };
  git.ok = (...args) => spawnSync('git', args, { cwd, stdio: 'ignore' }).status === 0;
  git.try = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    return result.status === 0 ? result.stdout.trim() : null;
  };
  return git;
}

/** Waits without giving up the thread, since everything here runs one step at a time. */
export const pause = (seconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** Runs one of the policy's commands through the platform's shell and keeps the end of its output. */
export function runCommand(command, { cwd, tail = 60 } = {}) {
  const started = Date.now();
  const result = spawnSync(command, { cwd, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const lines = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ?? ''}`.replace(ANSI, '').trimEnd().split('\n');
  return {
    command,
    ok: result.status === 0,
    seconds: Math.round((Date.now() - started) / 1000),
    output: lines.slice(-tail).join('\n'),
  };
}

