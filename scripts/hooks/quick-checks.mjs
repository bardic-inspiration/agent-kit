// Stop: runs the policy's quick checks on work that has changed since they last passed, and sends the
// session back when one fails.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { classify } from '../lib/policy.mjs';
import { localPull } from '../lib/pull-request.mjs';
import { gitIn, runCommand } from '../lib/shell.mjs';
import { runHook } from './input.mjs';

/** Identifies the exact content of the work: the commit, the diff on top of it, and any new files. */
function fingerprint(git, root) {
  const hash = createHash('sha256').update(git('rev-parse', 'HEAD')).update(git('diff', 'HEAD'));
  for (const file of git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)) hash.update(file).update(readFileSync(join(root, file)));
  return hash.digest('hex');
}

runHook(({ event, root, policy, host }) => {
  if (policy.quickChecks.length === 0) return;
  if (host === 'antigravity') {
    if (event.continuationActive) return;
    if (event.terminationReason && event.terminationReason !== 'NO_TOOL_CALL') return;
  } else if (event.stop_hook_active) {
    return;
  }
  const git = gitIn(root);
  const pull = localPull(git, policy);
  if (pull.paths.length === 0 || classify(policy, pull).docsOnly) return;

  const memo = join(git('rev-parse', '--path-format=absolute', '--git-dir'), 'kit-quick-checks');
  const work = fingerprint(git, root);
  const previous = existsSync(memo) ? readFileSync(memo, 'utf8') : '';
  const retried = host === 'antigravity' ? event.continuationActive : event.stop_hook_active;
  // Hosts without the retry flag must not keep blocking identical work forever.
  if (previous === work || (retried == null && previous === 'blocked:' + work)) return;
  for (const command of policy.quickChecks) {
    const result = runCommand(command, { cwd: root, tail: 40 });
    if (!result.ok) {
      if (retried == null) writeFileSync(memo, 'blocked:' + work);
      const decision = host === 'antigravity' ? 'continue' : 'block';
      return console.log(JSON.stringify({ decision, reason: `\`${command}\` fails on the work so far. Fix the cause, or say why it can't be fixed here.\n\n${result.output}` }));
    }
  }
  writeFileSync(memo, work);
});
