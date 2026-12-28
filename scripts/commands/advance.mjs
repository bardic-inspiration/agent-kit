// One turn of an orchestrator's bookkeeping: merge what passes, close what is done, and say what to
// start. Everything it knows comes from GitHub, so it can be run again at any time. What it can't see
// is a session at work, so the orchestrator tells it which ones are, and watches those itself.
import { issueNumber, integrationBranch } from './plan.mjs';
import { gatePull } from './gate.mjs';
import { EXIT, KitError } from '../lib/errors.mjs';
import { checklist, DONE_WHEN, judgedIn } from '../lib/description.mjs';
import { lateReviews, TYPES } from '../lib/flow.mjs';
import { connect } from '../lib/github.mjs';
import { onlyMergeLeft } from '../lib/handover.mjs';
import { closeIssue } from '../lib/plan-issue.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { lastMerged, pullsFor, readRun, reviewStands, statusIn, trustedComments, waitsFor } from '../lib/run.mjs';

const ROUNDS = 3;
const USAGE = 'kit advance <plan issue> [--working <sub-issues>] [--branch <branch>] [--skill <worker skill>]';
const named = (skill) => (skill === 'handover' || Object.values(TYPES).some((type) => type.skill === skill) ? `agent-kit's \`${skill}\` skill` : `the \`${skill}\` skill`);

/** What a new session is told, so that the orchestrator only has to pass it on. */
function promptFor(job, { number, parent, branch, session, verdict, fixes, last, reading, left, handover, pull, failed }) {
  const { skill, level, readings, recheck } = session;
  const task = number === parent ? `plan #${parent}` : `sub-issue #${number} of plan #${parent}`;
  const ending = 'An orchestrator merges the PR, so end your turn once its checks are green, or once you have handed over or are blocked.';
  const builds = job === 'build' || job === 'fix';
  const base = handover && builds
    ? `The base branch is \`${branch}\`: open the PR into it. You may push to the earlier session's branch.`
    : `The base branch is \`${branch}\`: branch from it and open the PR into it. You may push to a new branch for this.`;
  const text = {
    build: `Run ${named(skill)} for ${task}. ${base} The PR says \`Closes #${number}\`. ${ending}`,
    fix: `Fix the findings in ${verdict?.url}, in one PR. ${base} Check each finding against the code first, and say in the PR which you did not fix and why. Where a finding names a check that would find others of its kind, build that check first and fix what it finds.${recheck === false ? ' At this plan\'s review level nobody reviews the fixes, so see each one work yourself.' : ''} The PR says \`Part of #${number}\` and closes no issue. ${ending}`,
    review: `Run ${named(skill)} on \`${branch}\` against ${task}. Review at the \`${level}\` level.${reading ? ` This is reading ${reading} of ${readings}. Read all of it as if nobody had, and open the earlier reports on #${number} only once your own findings are written, to leave out what is settled.${left ? ` The findings in ${left.url} were left open: say for each whether it still stands.` : ''}` : ''}${fixes ? ` An earlier review is in ${verdict.url}, and ${fixes.join(', ')} fixes it: review what that changed and nothing else, and whether it settles the findings.${last ? ' Nothing is fixed after this review, so what you find goes to the owner.' : ''}` : ''} Report only: change no file, and post the findings as one comment on #${number}. End the comment with a line of its own: \`Verdict: fix\` when a finding should be fixed before the build merges, otherwise \`Verdict: pass\`.`,
    research: `${skill ? `Run ${named(skill)} for` : 'Answer the question in'} ${task}, working from \`${branch}\`. Change no file, and post the answer as one comment on #${number}. End the comment with a line of its own: \`Status: answered\`.`,
  }[job];
  const where = pull ? `, on the branch of PR #${pull.number}` : builds ? ', on the branch it names, or on a new one from the base if it names none' : '';
  const earlier = handover ? ` An earlier session handed over in ${handover.url}: continue from there${where}.${failed ? ` \`kit gate\` has failed on that PR since, and its output is in a comment there.` : ''} Take over as ${named('handover')} says.${pull ? ` If nothing is left to push, say so in a comment on #${number} that ends with a line of its own: \`Status: finished\`. Until then, or a push, the handover stands.` : ''}` : '';
  const unfinished = ` If you run out of room before you finish, comment on #${number} with what is done and what is left, ending with a line of its own: \`Status: handed over\`. A handover that is only in your reply is lost.${builds ? ' A PR that waits only for its checks or its merge is finished: leave that line out.' : ''}`;
  return `kit-role: ${job === 'review' ? 'review' : 'worker'}\n\n${text}${unfinished}${earlier}`;
}

/** Whether a PR and the handover posted on its issue both say that only the merge is left. */
function saysFinished(pull, handover) {
  const inPull = judgedIn(pull.body);
  if (pull.draft || inPull.length === 0 || inPull.some(({ verdict }) => verdict !== 'met')) return false;
  return onlyMergeLeft(handover.body, { head: pull.head.sha, criteria: inPull.filter(({ nested }) => !nested).length });
}

/** Tries to merge a PR. A failure goes on the PR, once per commit, so that its author and the next run both see it. */
function tryMerge(context, pull) {
  const { cwd, github } = context;
  if (pull.draft) return { waiting: 'a draft' };
  try {
    return { merged: gatePull({ cwd, github, number: pull.number, merge: true }) };
  } catch (error) {
    if (!(error instanceof KitError) || error.status) return { error: error.message };
    if (error.exitCode === EXIT.pending) return { waiting: error.message };
    const mark = (sha) => `<!-- kit gate ${sha} -->`;
    const failures = new Set(trustedComments(github, pull.number).flatMap((comment) => [...(comment.body ?? '').matchAll(/<!-- kit gate (\w+) -->/g)].map((match) => match[1])));
    if (!failures.has(pull.head.sha)) {
      failures.add(pull.head.sha);
      github.post(`/issues/${pull.number}/comments`, { body: `${mark(pull.head.sha)}\n**\`kit gate\` failed, round ${failures.size} of ${ROUNDS}.** Fix it at its cause: on this branch, or in the PR's description if that is what it names.\n\n~~~~\n${error.message}\n~~~~` });
    }
    return { failed: error.message, round: failures.size };
  }
}

/** Looks at every session that can move. Returns `changed` as soon as something merged or closed, because that changes what is ready. */
function pass(context) {
  const { github, parent, branch, skill, level, working, tried } = context;
  const run = readRun(github, parent, { skill, level });
  const lines = [];
  const ours = (pull) => pull.head.repo?.full_name === pull.base.repo.full_name; // never a fork's
  const openPulls = github.list(`/pulls?state=open&base=${encodeURIComponent(branch)}`).filter(ours);
  const mergedPulls = github.list(`/pulls?state=closed&base=${encodeURIComponent(branch)}`).filter((pull) => pull.merged_at);
  const states = { ...run.states };

  for (const session of run.sessions.filter(({ key }) => states[key] === 'ready')) {
    const number = Number(session.key);
    const about = `#${number} ${session.title}`;
    if (session.type === 'owner') {
      lines.push(`owner: ${about}`);
      continue;
    }
    if (working.has(number)) {
      lines.push(`working: ${about}`);
      continue;
    }
    const comments = trustedComments(github, number);
    const status = statusIn(comments);
    const pull = pullsFor(openPulls, number)[0];
    const start = (job, agent, more = {}) => {
      const prompt = promptFor(job, { number, parent, branch, session, handover: status?.said === 'handed over' && !(more.since > status.at) && status, ...more });
      lines.push(`start: ${about} (${job}; ${agent.model}, ${agent.effort})\n${prompt.replace(/^/gm, '  | ')}`);
    };

    if (pull) {
      const handedOver = status?.said === 'handed over' && Date.parse(github.get(`/commits/${pull.head.sha}`).commit.committer.date) <= Date.parse(status.at);
      const takeOver = (more) => start(session.type === 'review' ? 'fix' : session.type, session.type === 'review' ? TYPES.build : session, { pull, verdict: reviewStands(session, comments, []).verdict, ...more });
      if (handedOver && !saysFinished(pull, status)) {
        takeOver();
        continue;
      }
      if (!tried.has(pull.number)) tried.set(pull.number, tryMerge(context, pull));
      const { merged, waiting, failed, round, error } = tried.get(pull.number);
      if (merged) {
        console.log(`merged: ${merged}`);
        return true;
      }
      const which = `PR #${pull.number} for ${about}`;
      if (waiting) lines.push(`waiting: ${which}: ${waiting}`);
      else if (error) lines.push(`error: ${which}: ${error}`);
      else if (handedOver && round < ROUNDS) takeOver({ failed: true });
      else lines.push(`${round >= ROUNDS ? 'stuck' : 'failed'}: ${which}, round ${round} of ${ROUNDS}\n${failed.replace(/^/gm, '  | ')}`);
      continue;
    }

    if (session.type === 'review') {
      const stands = reviewStands(session, comments, mergedPulls, run.sessions);
      if (stands.next === 'done') {
        if (stands.left) lines.push(`left for the owner: findings in ${stands.left.url}`);
        states[session.key] = 'done';
        if (number === parent) continue; // The final PR closes the plan.
        closeIssue(github, number);
        console.log(`closed: ${about}${stands.left ? `, with findings left for the owner in ${stands.left.url}` : ''}${stands.unreviewed ? `, with ${stands.unreviewed.join(', ')} not reviewed, as its level says` : ''}`);
        return true;
      }
      start(stands.next, stands.next === 'fix' ? TYPES.build : session, stands);
    } else if (session.type === 'research' && status?.said === 'answered') {
      closeIssue(github, number);
      console.log(`closed: ${about}, answered in ${status.url}`);
      return true;
    } else {
      // Merged by hand, or by a run that stopped before it closed the issue. One that was reopened is wanted again.
      const already = session.type === 'build' && lastMerged(mergedPulls, number);
      if (already && github.get(`/issues/${number}`).state_reason !== 'reopened') {
        closeIssue(github, number);
        console.log(`closed: ${about}, built by PR #${already.number}`);
        return true;
      }
      start(session.type, session);
    }
  }

  for (const session of run.sessions.filter(({ key }) => states[key] === 'waiting')) lines.push(`blocked: #${session.key} ${session.title}, by ${waitsFor(session, states)}`);
  for (const task of run.strangers) lines.push(`not in the flow: #${task.number} ${task.title}`);
  for (const pull of openPulls.filter(({ body }) => !run.sessions.some(({ key }) => states[key] !== 'done' && pullsFor([{ body }], key).length > 0))) lines.push(`left alone: PR #${pull.number} ${pull.title}, which names no open sub-issue of the plan`);
  const done = run.sessions.filter(({ key }) => states[key] === 'done').length;
  lines.push(`progress: ${done} of ${run.sessions.length} done`);
  // Said until the first task is done, while the plan is still cheap to change.
  if (done === 0) lines.push(...lateReviews(run.sessions).map((line) => `note: #${line}`));
  if (done === run.sessions.length) {
    const owner = github.slug.split('/')[0];
    const final = github.list(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`).find((pull) => pull.head.ref === branch);
    const goals = checklist(run.plan.body, DONE_WHEN).length;
    lines.push(final ? `finished: the final PR is #${final.number}` : `finished: open the final PR with \`kit final-pr ${parent}\`${goals > 0 ? `, and judge each of the plan's ${goals} "Done when" lines in it` : ''}`);
  }
  console.log(lines.join('\n'));
  return false;
}

export function advance({ cwd, args, options, github = connect(cwd) }) {
  const parent = issueNumber(args, USAGE);
  const working = new Set((options.working ?? '').split(/[\s,]+/).filter(Boolean).map((item) => issueNumber([item], USAGE)));
  const branch = options.branch ?? integrationBranch(github, parent);
  const context = { cwd, github, parent, branch, skill: options.skill, level: loadPolicy(cwd).reviewLevel, working, tried: new Map() };
  while (pass(context));
}
