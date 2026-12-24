// A plan drafted as files, before any issue exists. One file per issue, its first line `# <title>`:
//
//   plan.md            the plan itself (left out when it extends an existing plan issue)
//   T1.md, T2.md ...   its tasks, in build order
//   <lane>/lane.md     a lane, and the tasks beside it, for work that runs in parallel
//
// Bodies refer to each other as #PLAN, #T1 or #<lane>, and get the real numbers when filed.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { KitError } from './errors.mjs';

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });
// Not preceded by a path, so a link such as docs/x.md#api is left alone.
const REFERENCE = /(?<![\w./-])#([A-Za-z][\w-]*)/g;

function readDraft(path, key) {
  const [first, ...rest] = readFileSync(path, 'utf8').replaceAll('\r\n', '\n').split('\n');
  const title = /^#\s+(.+)$/.exec(first)?.[1].trim();
  if (!title) throw new KitError(`${path} must start with "# <issue title>".`);
  return { key, title, body: rest.join('\n').trim(), children: [] };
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
  return problems;
}

/** A body with every reference to a drafted issue replaced by its number. */
export const withNumbers = (body, numbers) => body.replace(REFERENCE, (match, key) => (numbers[key] ? `#${numbers[key]}` : match));
