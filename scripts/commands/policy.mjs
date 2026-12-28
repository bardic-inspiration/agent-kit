import { appendFileSync } from 'node:fs';
import { classify, kindsTable, loadPolicy, POLICY_PATH } from '../lib/policy.mjs';
import { descriptionProblems } from '../lib/description.mjs';
import { KitError } from '../lib/errors.mjs';
import { connect } from '../lib/github.mjs';
import { changedFiles, eventPull, localPull, readPull } from '../lib/pull-request.mjs';
import { recordProblems } from '../lib/record.mjs';
import { gitIn } from '../lib/shell.mjs';

/** Every problem that would stop a PR from merging as its kind, apart from its checks. */
export function pullProblems(policy, pull, paths) {
  const { kind, docsOnly, outside } = classify(policy, { ...pull, paths });
  if (kind.merge === 'never') return [`A ${kind.name} never merges. Record what it found, file the follow-ups, and close it.`];
  const problems = descriptionProblems({ ...pull, kind, docsOnly, policy });
  if (outside.length > 0) {
    problems.push(`A ${kind.name} PR may change only ${kind.paths.join(', ')}. Outside those:\n${outside.map((path) => `    ${path}`).join('\n')}`);
  }
  return problems;
}

export function policy({ cwd }) {
  const current = loadPolicy(cwd);
  console.log(`${current.found ? POLICY_PATH : `No ${POLICY_PATH}; these are the defaults`}\n`);
  console.log(kindsTable(current));
  console.log(`\nChecks: ${current.checks.map((command) => `\`${command}\``).join(', ') || 'none set'}`);
}

/** The PR to look at, with the paths it changes: `--ci`, a number, or the branch checked out here. */
function target({ cwd, options, args }, current) {
  if (options.ci) {
    const pull = eventPull();
    if (!pull) return null;
    return { pull, paths: gitIn(cwd)('diff', '--name-only', `${pull.baseSha}...${pull.headSha}`).split('\n').filter(Boolean) };
  }
  if (args[0]) {
    const github = connect(cwd);
    return { github, pull: readPull(github, args[0]), paths: changedFiles(github, args[0]) };
  }
  const pull = localPull(gitIn(cwd), current, options);
  return { pull, paths: pull.paths };
}

export function classifyCommand(context) {
  const current = loadPolicy(context.cwd);
  const found = target(context, current);
  const result = found && classify(current, { ...found.pull, paths: found.paths });
  const facts = {
    kind: result?.kind.name ?? '',
    'docs-only': String(result?.docsOnly ?? false),
    groups: JSON.stringify(result?.groups ?? Object.keys(current.groups)),
    merge: result?.kind.merge ?? '',
  };
  for (const [name, value] of Object.entries(facts)) console.log(`${name}: ${value || 'none (not a pull request)'}`);
  if (context.options.ci && process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(facts).map(([name, value]) => `${name}=${value}\n`).join(''));
  }
}

export function checkPull(context) {
  const { args, options } = context;
  if (!options.ci && !args[0]) throw new KitError('Name a pull request: kit check-pr <number>.', 2);
  const current = loadPolicy(context.cwd);
  const found = target(context, current);
  if (!found) return console.log('Not a pull request: nothing to check.');
  const { kind } = classify(current, { ...found.pull, paths: found.paths });
  // CI's check has no access to issues, so only a named PR is compared with its task.
  const problems = [...pullProblems(current, found.pull, found.paths), ...(found.github ? recordProblems(found.github, found.pull, kind) : [])];
  if (problems.length === 0) return console.log(`PR ${found.pull.number} is a ${kind.name} PR, and its title, description and paths are in order.`);
  if (options.ci) for (const problem of problems) console.log(`::error title=Pull request::${problem.replaceAll('%', '%25').replaceAll('\n', '%0A')}`);
  throw new KitError(`PR ${found.pull.number} (${kind.name}):\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
}
