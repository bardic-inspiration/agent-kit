import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KitError } from '../lib/errors.mjs';
import { flowBlock, flowText, lateReviews, MAX_FIRST_READS, resolveFlow, withFlow, withIssueNumbers } from '../lib/flow.mjs';
import { connect } from '../lib/github.mjs';
import { buildSpeed, flatten, parseFlow, planProblems, readPlan, reviewLevel, withNumbers } from '../lib/plan-files.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { permalinks } from '../lib/permalinks.mjs';
import { blockers, dependencies, SUB_ISSUE_LIMIT, subIssues } from '../lib/plan-issue.mjs';

/** Past GitHub's limit, what makes an issue a task is its place in the flow and its own word that it is part of the plan. */
const PART_OF_PLAN = /\bpart of:?\s+#PLAN\b/i;
const mustSayPart = (key) => `${key} is past the ${SUB_ISSUE_LIMIT} sub-issues GitHub allows, so its body must say "Part of #PLAN".`;

/** Where a repo keeps what is designed and not built. */
const SPEC = /\]\((?:\.\/)?(?:SPEC\.md|spec\/)/;

/** What to say about a plan whose reviews come late, before it is filed and hard to change. */
function reviewNotes({ flow, children }, level) {
  if (flow) return lateReviews(resolveFlow(flow, {}, level));
  if (children.length <= MAX_FIRST_READS || level === 'light') return [];
  return [`${children.length} tasks and one review, after all of them. Write a flow with a review after each phase, so that none is the first to read more than ${MAX_FIRST_READS}.`];
}

/** What would stop new tasks from joining a filed plan halfway, found before the first of them is filed. */
function joinProblems(api, { number, children, before, filed }) {
  const problems = [];
  const text = flowText(api.get(`/issues/${number}`).body);
  const sessions = text === undefined ? undefined : parseFlow(text, `#${number}`, { filed: true }).sessions;
  if (before !== undefined && sessions && sessions[before]?.type !== 'review') problems.push(`--before ${before}: #${before} isn't a review in the flow of #${number}.`);
  if (before !== undefined && !sessions && before !== number) problems.push(`--before ${before}: #${number} has no flow, so its one review is its own. Pass --before ${number}.`);
  if (before !== undefined && problems.length === 0 && api.get(`/issues/${before}`).state === 'closed') problems.push(`--before ${before}: #${before} is closed, so nothing would review these. Reopen it first.`);
  const linked = subIssues(api, number).map((issue) => issue.number);
  const joining = children.filter(({ key }) => !linked.includes(filed[key]?.number));
  const beyond = joining.slice(Math.max(0, SUB_ISSUE_LIMIT - linked.length));
  if (beyond.length > 0 && !sessions) problems.push(`GitHub gives a plan ${SUB_ISSUE_LIMIT} sub-issues at most. #${number} has ${linked.length}, and no flow that could list ${joining.length} more.`);
  if (beyond.length > 0 && sessions) problems.push(...beyond.filter(({ body }) => !PART_OF_PLAN.test(body)).map(({ key }) => mustSayPart(key)));
  // Another round of drafts needs a folder of its own, or it would rename the last one's issues. The same
  // draft again is a run that stopped halfway, whose first tasks may have been built since.
  const isOther = ({ key, title }) => {
    const issue = filed[key] && api.get(`/issues/${filed[key].number}`);
    return issue?.state === 'closed' && issue.title !== title;
  };
  for (const { key } of children.filter(isOther)) problems.push(`${key} was filed as #${filed[key].number}, which is closed. Put new drafts in a new folder.`);
  return problems;
}

/** Makes a review of a filed plan wait for new tasks, such as the fixes of its findings, and gives them a place in the flow. */
function putBefore(api, plan, review, tasks) {
  const { body } = api.get(`/issues/${plan}`);
  const text = flowText(body);
  if (text === undefined) return; // Without a flow the review waits for every sub-issue as it is.
  const raw = parseFlow(text, `#${plan}`, { filed: true });
  const missing = tasks.filter(({ number }) => !(number in raw.sessions));
  if (missing.length > 0) api.patch(`/issues/${plan}`, { body: withFlow(body, { ...raw, sessions: { ...raw.sessions, ...Object.fromEntries(missing.map(({ number }) => [number, {}])) } }) });
  const block = (number, ids) => {
    const linked = blockers(api, number).map((issue) => issue.id);
    for (const id of ids.filter((wanted) => !linked.includes(wanted))) api.post(`/issues/${number}/dependencies/blocked_by`, { issue_id: id });
  };
  for (const { number } of tasks) block(number, dependencies(api.get(`/issues/${number}`).body).map((need) => api.get(`/issues/${need}`).id));
  block(review, tasks.map(({ id }) => id));
}

/**
 * Files a drafted plan: creates the issues, replaces #T1-style references with real numbers, links
 * the sub-issues in order and checks the result. Links to files are pinned to a commit. A flow's needs
 * become GitHub's "blocked by" links, and the rest of it goes into the plan issue. What has been filed is kept in filed.json beside the
 * drafts, so a run that stops halfway can be repeated without filing anything twice.
 */
export function filePlan({ cwd, args, options, github }) {
  const folder = args[0];
  if (!folder || !existsSync(folder)) throw new KitError('Usage: kit file-plan <folder of drafts> [--plan <existing issue> [--before <review>]] [--dry-run]', 2);
  if (options.before && !(options.plan && /^#?\d+$/.test(options.before))) throw new KitError('--before takes the number of a review, and goes with --plan.', 2);
  if (options.plan && !/^#?\d+$/.test(options.plan)) throw new KitError('--plan takes the number of an issue.', 2);
  const plan = readPlan(folder);
  const problems = planProblems(plan);
  const level = reviewLevel(plan.body, 'plan.md', loadPolicy(cwd).reviewLevel);
  buildSpeed(plan.body, 'plan.md'); // Only to refuse one it doesn't know while that is cheap to put right.
  if (!plan.title && !options.plan) problems.push('There is no plan.md: write one, or pass --plan <existing issue>.');
  if (plan.flow && options.plan) problems.push("An existing plan's flow is in its issue: add the new sessions there, and leave flow.json out.");
  const drafts = flatten(plan).filter((node) => node.title);
  if (plan.children.length > SUB_ISSUE_LIMIT) {
    if (!plan.flow) problems.push(`GitHub gives a plan ${SUB_ISSUE_LIMIT} sub-issues at most, and there are ${plan.children.length} tasks. Write a flow, which can list more.`);
    problems.push(...plan.children.slice(SUB_ISSUE_LIMIT).filter((node) => !PART_OF_PLAN.test(node.body)).map((node) => mustSayPart(node.key)));
  }
  for (const lane of plan.children.filter(({ children }) => children.length > SUB_ISSUE_LIMIT)) problems.push(`${lane.key}/ has ${lane.children.length} tasks, and GitHub gives an issue ${SUB_ISSUE_LIMIT} sub-issues at most. Split it.`);
  const record = join(folder, 'filed.json');
  const filed = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : {};
  const number = options.plan && Number(options.plan.replace('#', ''));
  const before = options.before && Number(options.before.replace('#', ''));
  const api = number ? (github ?? connect(cwd)) : null;
  if (api && problems.length === 0) problems.push(...joinProblems(api, { number, children: plan.children, before, filed }));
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
  if (!options.plan) for (const note of reviewNotes(plan, level)) console.log(`Note: ${note}\n`);
  if (options['dry-run']) return print(plan);

  file({ api: api ?? github ?? connect(cwd), plan, links, record, filed, number, before });
}

/** Writes the plan to GitHub, one step at a time, each safe to repeat. */
function file({ api, plan, links, record, filed, number: existing, before }) {
  const remember = (key, issue) => {
    filed[key] = { number: issue.number, id: issue.id };
    writeFileSync(record, `${JSON.stringify(filed, null, 2)}\n`);
  };

  if (existing && !filed.PLAN) remember('PLAN', api.get(`/issues/${existing}`));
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
    const wanted = [];
    for (const child of parent.children) {
      if (!linked.includes(filed[child.key].number)) {
        if (linked.length >= SUB_ISSUE_LIMIT) continue; // The flow lists it.
        api.post(`/issues/${number}/sub_issues`, { sub_issue_id: filed[child.key].id });
        linked.push(filed[child.key].number);
      }
      wanted.push(filed[child.key].number);
    }
    const actual = subIssues(api, number).map((issue) => issue.number).filter((issue) => wanted.includes(issue));
    if (actual.join() !== wanted.join()) {
      throw new KitError(`#${number}'s sub-issues are in the order ${actual.join(', ')}, but the drafts say ${wanted.join(', ')}. Reorder them on GitHub.`);
    }
  }

  if (before) putBefore(api, filed.PLAN.number, before, plan.children.map((child) => filed[child.key]));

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
