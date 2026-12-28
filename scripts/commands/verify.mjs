import { classify, loadPolicy, POLICY_PATH } from '../lib/policy.mjs';
import { KitError } from '../lib/errors.mjs';
import { localPull } from '../lib/pull-request.mjs';
import { gitIn, runCommand } from '../lib/shell.mjs';

/** Runs commands in order, stopping at the first failure. */
export function runChecks(commands, cwd) {
  const results = [];
  for (const command of commands) {
    console.error(`> ${command}`);
    const result = runCommand(command, { cwd });
    results.push(result);
    if (!result.ok) break;
  }
  return results;
}

/** What CI would run for the branch checked out here, and the Testing lines that say so. */
export function verify({ cwd, options }) {
  const policy = loadPolicy(cwd);
  const git = gitIn(cwd);
  const pull = localPull(git, policy, options);
  const { kind, docsOnly, checks } = classify(policy, pull);
  const name = docsOnly ? 'docs-only' : kind.name;
  if (checks.length === 0) {
    if (docsOnly) return console.log('Docs-only change: no checks to run.');
    throw new KitError(`No checks are set. Add "checks" to ${POLICY_PATH}.`);
  }
  const results = runChecks(checks, cwd);
  const failed = results.find((result) => !result.ok);
  if (failed) throw new KitError(`\`${failed.command}\` failed (${name}). The end of its output:\n\n${failed.output}`);
  const at = `${git('rev-parse', '--short', 'HEAD')}${pull.dirty ? ' with uncommitted changes' : ''}`;
  console.log(`Passed at ${at}. For the PR's Testing section:\n`);
  console.log([...results.map((result) => `- \`${result.command}\` passes.`), `- Tested at ${at}.`].join('\n'));
}
