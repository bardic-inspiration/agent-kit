// What ties a PR to its plan: the task it closes, and a verdict on each thing the task or plan asked
// for. It takes GitHub to check, so `kit gate` and `kit check-pr <pr>` do, and CI's check doesn't.
import { ACCEPTANCE, checklist, closedIssues, DONE_WHEN, judgedIn, namedIssues, partOf } from './description.mjs';
import { flowText } from './flow.mjs';
import { subIssues } from './plan-issue.mjs';
import { parseFlow } from './plan-files.mjs';

/** The plan an integration branch builds, or NaN when its name gives none. */
export const planOf = (branch) => Number(/^integration\/(\d+)-/.exec(branch)?.[1]);

/** What the description lacks in verdicts. Whether something is met is for people to read, so an unmet one passes. */
function unjudged(pull, wanted, where) {
  const { length } = judgedIn(pull.body).filter(({ nested }) => !nested);
  if (length >= wanted) return [];
  return [`"## Criteria" judges ${length} of the ${wanted} ${where}. Give each a line that starts "- Met:", "- Not met:" or "- Not checked:", with what shows it.`];
}

function stepProblems(github, pull) {
  const plan = planOf(pull.base);
  if (!plan) return [];
  const { body } = github.get(`/issues/${plan}`);
  const text = flowText(body);
  const sessions = text === undefined ? undefined : parseFlow(text, `#${plan}`, { filed: true }).sessions;
  const children = subIssues(github, plan);
  const closes = closedIssues(pull.body);
  if (closes.includes(plan)) return [`#${plan} is the plan, and only the final PR closes it. Say \`Part of #${plan}\` in place of \`Closes\`.`];
  const closedReviews = closes.filter((number) => sessions?.[number]?.type === 'review');
  if (closedReviews.length > 0) return [`${closedReviews.map((number) => `#${number}`).join(', ')} is a review, and closing it would leave these fixes unreviewed. Say \`Part of #${closedReviews[0]}\` in place of \`Closes\`.`];
  // Past GitHub's limit on sub-issues a task is one the flow lists and that says it is part of the plan.
  const listed = (number) => {
    const issue = sessions && number in sessions ? github.get(`/issues/${number}`) : null;
    return issue && partOf(issue.body ?? '').includes(plan) ? issue : undefined;
  };
  const tasks = closes.map((number) => children.find((task) => task.number === number) ?? listed(number)).filter(Boolean);
  if (tasks.length > 0) {
    const wanted = tasks.reduce((sum, task) => sum + checklist(task.body, ACCEPTANCE).length, 0);
    return unjudged(pull, wanted, `acceptance criteria of ${tasks.map((task) => `#${task.number}`).join(', ')}`);
  }
  if (closes.length === 0) {
    // Only a review's fixes may leave their issue open. Without a flow the review is the plan's own, once every task is done.
    const isReview = (number) => (sessions ? sessions[number]?.type === 'review' : number === plan && children.every((task) => task.state === 'closed'));
    if (namedIssues(pull.body).some(isReview)) return [];
  }
  return [`Name the sub-issue of #${plan} it builds: \`Closes #N\`, or \`Part of #N\` for the fixes of a review.`];
}

function finalProblems(github, pull) {
  const plan = planOf(pull.head);
  if (!plan) return [];
  return unjudged(pull, checklist(github.get(`/issues/${plan}`).body, DONE_WHEN).length, `"Done when" lines of #${plan}`);
}

/** What keeps a PR of a build from being traced to its task, and its reader from seeing what is unmet. */
export function recordProblems(github, pull, kind) {
  if (kind.name === 'step') return stepProblems(github, pull);
  if (kind.name === 'final') return finalProblems(github, pull);
  return [];
}
