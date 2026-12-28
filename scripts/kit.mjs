#!/usr/bin/env node
// The kit's command line. Node's standard library, git and `gh` are all it needs, so it runs from
// wherever a platform puts the kit: a plugin folder, a linked skill, or a checkout in CI.
import { parseArgs } from 'node:util';
import { advance } from './commands/advance.mjs';
import { branch } from './commands/branch.mjs';
import { claims } from './commands/claims.mjs';
import { cleanBranches } from './commands/clean-branches.mjs';
import { filePlan } from './commands/file-plan.mjs';
import { flow } from './commands/flow.mjs';
import { gate } from './commands/gate.mjs';
import { init } from './commands/init.mjs';
import { pack } from './commands/pack.mjs';
import { closeIssues, finalPull, next, notes } from './commands/plan.mjs';
import { checkPull, classifyCommand, policy } from './commands/policy.mjs';
import { rulesets } from './commands/rulesets.mjs';
import { verify } from './commands/verify.mjs';
import { KitError } from './lib/errors.mjs';

const flag = { type: 'boolean' };
const value = { type: 'string' };

const COMMANDS = {
  verify: [verify, '[--base <branch>]', 'Run the checks CI would run for this branch, and print the Testing lines', { base: value }],
  'check-pr': [checkPull, '<pr> | --ci', "Check a PR's title, description and paths against the policy", { ci: flag }],
  classify: [classifyCommand, '[<pr> | --ci] [--base <branch>]', 'Say what kind of PR this is and what that means for CI', { ci: flag, base: value, title: value }],
  branch: [branch, '<type> <issue | words> [--base <branch>] [--create]', 'Name a branch, and make it', { base: value, create: flag }],
  'file-plan': [filePlan, '<folder> [--plan <issue> [--before <review>]] [--dry-run]', 'File drafted issues as a plan with ordered sub-issues, or as more tasks of one', { plan: value, before: value, 'dry-run': flag }],
  flow: [flow, '<folder | plan issue> [--out <file>]', "Check a plan's flow and draw it as a page", { out: value }],
  next: [next, '<plan issue>', "Find what a plan can start next and what blocks the rest", {}],
  advance: [advance, '<plan issue> [--working <sub-issues>] [--branch <branch>] [--skill <worker skill>]', 'Merge what passes, close what is done, and say which sessions to start', { working: value, branch: value, skill: value }],
  gate: [gate, '<pr> [--merge]', 'Check a PR as merged; with --merge, merge it and close its issues, or push a rebuild of the generated files it conflicts in', { merge: flag }],
  'final-pr': [finalPull, '<plan issue> [--branch <branch>]', "Draft a build's final PR from its merged PRs, and file its calls for the owner as an issue when there are over 20", { branch: value }],
  notes: [notes, '<plan issue> [--write <file | ->]', "Print an orchestrator's standing notes on a plan, or replace them", { write: value }],
  'close-issues': [closeIssues, '<pr>', 'Close the issues a merged PR names', {}],
  claims: [claims, '[<base>] [<path>...]', 'List the limits a diff states and where each came from', {}],
  policy: [policy, '', "Print this repo's kinds of PR and how each merges", {}],
  rulesets: [rulesets, '[show | script | check | apply]', "Compare GitHub's branch rules with the policy, or set them", {}],
  'clean-branches': [cleanBranches, '[--delete]', 'List finished throwaway branches, or delete them', { delete: flag }],
  init: [init, '', "Add the kit's starting files to this repo", {}],
  pack: [pack, '<folder>', 'Pack self-contained skill folders for upload (Antigravity Remote Agents, hosted tools)', {}],
};

const help = () =>
  ['Usage: kit <command>, from inside the repo it is about.\n', ...Object.entries(COMMANDS).map(([name, [, usage, about]]) => `  ${`${name} ${usage}`.trim()}\n      ${about}.`), '\nExit codes: 0 done, 1 failed, 2 wrong usage, 3 waiting for CI.'].join('\n');

export function run(argv) {
  const [name, ...rest] = argv;
  if (!name || ['help', '--help', '-h'].includes(name)) return console.log(help());
  if (!(name in COMMANDS)) throw new KitError(`Unknown command "${name}".\n\n${help()}`, 2);
  const [command, usage, , options] = COMMANDS[name];
  let parsed;
  try {
    parsed = parseArgs({ args: rest, options, allowPositionals: true });
  } catch (error) {
    throw new KitError(`${error.message}\nUsage: kit ${name} ${usage}`, 2);
  }
  return command({ cwd: process.cwd(), args: parsed.positionals, options: parsed.values });
}

try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof KitError ? error.message : error);
  process.exitCode = error instanceof KitError ? error.exitCode : 1;
}
