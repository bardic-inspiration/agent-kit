import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KitError } from '../lib/errors.mjs';
import { flowBlock, withIssueNumbers } from '../lib/flow.mjs';
import { connect } from '../lib/github.mjs';
import { flatten, planProblems, readPlan, withNumbers } from '../lib/plan-files.mjs';
import { permalinks } from '../lib/permalinks.mjs';
import { blockers, subIssues } from '../lib/plan-issue.mjs';

/** Where a repo keeps what is designed and not built. */
const SPEC = /\]\((?:\.\/)?(?:SPEC\.md|spec\/)/;

/**
 * Files a drafted plan: creates the issues, replaces #T1-style references with real numbers, links
 * the sub-issues in order and checks the result. Links to files are pinned to a commit. A flow's needs
 * become GitHub's "blocked by" links, and the rest of it goes into the plan issue. What has been filed is kept in filed.json beside the
 * drafts, so a run that stops halfway can be repeated without filing anything twice.
 */
export function filePlan({ cwd, args, options, github }) {
  const folder = args[0];
  if (!folder || !existsSync(folder)) throw new KitError('Usage: kit file-plan <folder of drafts> [--plan <existing issue>] [--dry-run]', 2);
  const plan = readPlan(folder);
  const problems = planProblems(plan);
  if (!plan.title && !options.plan) problems.push('There is no plan.md: write one, or pass --plan <existing issue>.');
  if (plan.flow && options.plan) problems.push("An existing plan's flow is in its issue: add the new sessions there, and leave flow.json out.");
  const drafts = flatten(plan).filter((node) => node.title);
  const links = permalinks(cwd, drafts);
  problems.push(...links.problems);
  if (problems.length > 0) throw new KitError(`The drafts need fixing before anything is filed:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);

  const print = (node, depth = 0) => {
    if (node.title) console.log(`${'  '.repeat(depth)}${node.key}: ${node.title}`);
    node.children.forEach((child) => print(child, depth + 1));
  };
  const isBuild = ({ key, children }) => key !== 'PLAN' && children.length === 0 && (plan.flow?.sessions[key].type ?? 'build') === 'build';
  const unlinked = drafts.filter((node) => isBuild(node) && !SPEC.test(node.body)).map((node) => node.key);
  if (unlinked.length > 0 && unlinked.length < drafts.filter(isBuild).length) console.log(`Note: no link to the spec in ${unlinked.join(', ')}.\n`);
  if (options['dry-run']) return print(plan);

  const api = github ?? connect(cwd);
  const record = join(folder, 'filed.json');
  const filed = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {};
  const remember = (key, issue) => {
    filed[key] = { number: issue.number, id: issue.id };
    writeFileSync(record, `${JSON.stringify(filed, null, 2)}\n`);
  };

  if (options.plan && !filed.PLAN) remember('PLAN', api.get(`/issues/${options.plan}`));
  for (const node of flatten(plan)) {
    if (filed[node.key]) continue;
    const label = node.key === 'PLAN' ? 'plan' : node.children.length > 0 ? 'lane' : 'task';
    remember(node.key, api.post('/issues', { title: node.title, body: node.body, labels: [label] }));
  }

  const numbers = Object.fromEntries(Object.entries(filed).map(([key, issue]) => [key, issue.number]));
  for (const node of flatten(plan)) {
    const flow = node.flow ? `\n\n## Flow\n\n${flowBlock(withIssueNumbers(node.flow, numbers))}` : '';
    if (node.title) api.patch(`/issues/${filed[node.key].number}`, { title: node.title, body: links.pin(withNumbers(node.body, numbers), api.slug) + flow });
  }

  for (const parent of flatten(plan).filter((node) => node.children.length > 0)) {
    const { number } = filed[parent.key];
    const linked = subIssues(api, number).map((issue) => issue.number);
    for (const child of parent.children) {
      if (!linked.includes(filed[child.key].number)) api.post(`/issues/${number}/sub_issues`, { sub_issue_id: filed[child.key].id });
    }
    const wanted = parent.children.map((child) => filed[child.key].number);
    const actual = subIssues(api, number).map((issue) => issue.number).filter((issue) => wanted.includes(issue));
    if (actual.join() !== wanted.join()) {
      throw new KitError(`#${number}'s sub-issues are in the order ${actual.join(', ')}, but the drafts say ${wanted.join(', ')}. Reorder them on GitHub.`);
    }
  }

  for (const [key, session] of Object.entries(plan.flow?.sessions ?? {})) {
    const { number } = filed[key];
    const wanted = [session.needs ?? []].flat().map((need) => filed[need]);
    const linked = blockers(api, number).map((issue) => issue.id);
    for (const { id } of wanted.filter((issue) => !linked.includes(issue.id))) api.post(`/issues/${number}/dependencies/blocked_by`, { issue_id: id });
    const held = blockers(api, number).map((issue) => issue.id);
    if (!wanted.every(({ id }) => held.includes(id))) throw new KitError(`GitHub didn't keep every "blocked by" link of #${number}. Run this again.`);
  }

  const show = (node, depth = 0) => {
    console.log(`${'  '.repeat(depth)}#${filed[node.key].number} ${node.title ?? '(existing plan)'}`);
    node.children.forEach((child) => show(child, depth + 1));
  };
  show(plan);
}
