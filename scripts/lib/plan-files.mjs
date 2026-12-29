// A plan drafted as files, before any issue exists. One file per issue, its first line `# <title>`:
//
//   plan.md            the plan itself (left out when it extends an existing plan issue)
//   T1.md, T2.md ...   its tasks, in build order
//   flow.json          which tasks run side by side, and who runs each (left out when they run in order)
//   <lane>/lane.md     a lane with a parent issue of its own, and its tasks; for a plan with no flow
//
// Bodies refer to each other as #PLAN, #T1 or #<lane>, and get the real numbers when filed.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { KitError } from './errors.mjs';
import { ownLines } from './description.mjs';
import { DEFAULT_LEVEL, flowProblems, LEVELS } from './flow.mjs';
import { DEFAULT_SPEED, SPEEDS } from './speed.mjs';

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });
// Not preceded by a path, so a link such as docs/x.md#api is left alone.
const REFERENCE = /(?<![\w./-])#([A-Za-z][\w-]*)/g;

function readDraft(path, key) {
  const [first, ...rest] = readFileSync(path, 'utf8').replaceAll('\r\n', '\n').split('\n');
  const title = /^#\s+(.+)$/.exec(first)?.[1].trim();
  if (!title) throw new KitError(`${path} must start with "# <issue title>".`);
  return { key, title, body: rest.join('\n').trim(), children: [] };
}

/** What a plan sets for all of it, in a line such as "Review level: light", or else what the repo has. `where` names the plan in the error. */
function setting(body, label, allowed, where, otherwise, end = '') {
  const word = new RegExp(`^[ \\t>*_\`-]*${label}[*_]*:[ \\t*_\`]*([\\w-]+)${end}`, 'im').exec(ownLines(body ?? ''))?.[1];
  if (word === undefined) return otherwise;
  if (!allowed.includes(word.toLowerCase())) throw new KitError(`${where} has ${label} "${word}"; use one of ${allowed.join(', ')}.`);
  return word.toLowerCase();
}
export const reviewLevel = (body, where, otherwise = DEFAULT_LEVEL) => setting(body, 'review level', Object.keys(LEVELS), where, otherwise);
/** The word has to end its line, because a plan can say other things of how fast something builds. */
export const buildSpeed = (body, where, otherwise = DEFAULT_SPEED) => setting(body, 'build speed', Object.keys(SPEEDS), where, otherwise, '[*_`.]*[ \\t]*$');

/** A flow from its text, once it holds. `where` names it in the error. */
export function parseFlow(text, where, options) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new KitError(`The flow in ${where} is not valid JSON: ${error.message}`);
  }
  const problems = flowProblems(raw, options);
  if (problems.length > 0) throw new KitError(`The flow in ${where} needs fixing:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  return raw;
}

/** The drafted flow, or undefined when the plan's tasks simply run in order. */
export function readFlow(folder) {
  const path = join(folder, 'flow.json');
  return existsSync(path) ? parseFlow(readFileSync(path, 'utf8'), path) : undefined;
}

export function readPlan(folder) {
  const tasksIn = (path) =>
    readdirSync(path)
      .filter((name) => /^T\d+\.md$/.test(name))
      .sort(byName)
      .map((name) => readDraft(join(path, name), basename(name, '.md')));

  const names = readdirSync(folder).sort(byName);
  const plan = names.includes('plan.md') ? readDraft(join(folder, 'plan.md'), 'PLAN') : { key: 'PLAN', children: [] };
  const lanes = names
    .filter((name) => statSync(join(folder, name)).isDirectory())
    .map((name) => ({ ...readDraft(join(folder, name, 'lane.md'), name), children: tasksIn(join(folder, name)) }));
  plan.children = [...tasksIn(folder), ...lanes];
  plan.flow = readFlow(folder);
  return plan;
}

/** Every issue in the plan, parents before children, in build order. */
export const flatten = (node) => [node, ...node.children.flatMap(flatten)];

/** Tasks in the order they are built, for checking that nothing depends on a later one. */
export function planProblems(plan) {
  const problems = [];
  const nodes = flatten(plan);
  const keys = nodes.map((node) => node.key);
  const isTask = (key) => /^T\d+$/.test(key);
  for (const key of new Set(keys.filter((key, index) => keys.indexOf(key) !== index))) problems.push(`Two files are named ${key}.`);
  if (!nodes.some((node) => isTask(node.key))) problems.push('There are no tasks (T1.md, T2.md ...).');
  for (const node of nodes) {
    for (const [, reference] of (node.body ?? '').matchAll(REFERENCE)) {
      if ((isTask(reference) || reference === 'PLAN') && !keys.includes(reference)) problems.push(`${node.key} refers to #${reference}, which has no file.`);
    }
    const siblings = [plan, ...plan.children].find((parent) => parent.children.includes(node))?.children ?? [];
    const line = /^.*\bdepends on\b:?(.*)$/im.exec(node.body ?? '')?.[1] ?? '';
    for (const [, reference] of line.matchAll(REFERENCE)) {
      const at = siblings.findIndex((sibling) => sibling.key === reference);
      if (at >= siblings.indexOf(node) && at !== -1) problems.push(`${node.key} depends on ${reference}, which is built ${reference === node.key ? 'by itself' : 'later'}.`);
    }
  }
  if (plan.flow) problems.push(...flowMismatches(plan));
  return problems;
}

/** Where a flow and the drafts beside it disagree. The flow alone says what waits for what. */
function flowMismatches({ flow, children }) {
  const problems = [];
  const sessions = Object.keys(flow.sessions);
  for (const key of sessions.filter((session) => !children.some((node) => node.key === session))) problems.push(`flow.json has ${key}, which has no file.`);
  for (const node of children) {
    if (node.children.length > 0) problems.push(`${node.key}/ is a lane folder: put its tasks beside flow.json, and give them "lane": "${node.key}" there.`);
    else if (!sessions.includes(node.key)) problems.push(`${node.key} isn't in flow.json.`);
    if (/^.*\bdepends on\b.*#/im.test(node.body)) problems.push(`${node.key} has a "Depends on" line: leave it out, because flow.json says what each session needs.`);
  }
  return problems;
}

/** A body with every reference to a drafted issue replaced by its number. */
export const withNumbers = (body, numbers) => body.replace(REFERENCE, (match, key) => (numbers[key] ? `#${numbers[key]}` : match));
