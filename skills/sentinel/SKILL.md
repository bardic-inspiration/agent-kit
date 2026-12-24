---
name: sentinel
description: 'Run a whole plan unattended - a fresh worker session per sub-issue, each PR gated and merged into an integration branch, an independent review, then one final PR for the owner. Use when asked to run a plan end to end, or invoked as "/sentinel #<plan>".'
---

# Sentinel

The orchestrator of a plan. It starts workers, gates and merges what they finish, and ends with one PR into the default branch. It writes no code, so its context stays small and its judgment stays separate from the builders'. The owner can be away for the whole run.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. Starting, messaging and checking on sessions depends on your platform: in Claude Code read [`references/claude-code.md`](references/claude-code.md) before step 2. On a platform that can't start sessions, say so and offer [`next-subissue`](../next-subissue/SKILL.md), one task at a time.

## Inputs

`#<plan> [<worker skill>] [<integration branch>]`: the plan issue, the skill each worker runs (`next-subissue` by default), and a branch to use in place of a new one.

## Standing rules

- **Your authority is the integration branch.** `kit gate --merge` refuses PRs that a person merges, and the final PR is one of them.
- **Act without asking.** The stop conditions below are the only reasons to stop.
- **State lives on GitHub.** Before each step, `kit next <plan>` says where the run stands, so a run that was interrupted or compacted continues from there.
- **Never wait inside a turn.** Schedule the next check and end the turn.

## Steps

1. **Read the plan.** `kit next <plan>` gives the next sub-issue, what blocks it and the progress. When everything is closed, go to step 5.
2. **Make the integration branch.** `kit branch integration <plan> --create` prints its name and reuses one that exists.
3. **Start a worker** on the integration branch, for the sub-issue `kit next` named:

   > kit-role: worker
   >
   > Run the `<worker skill>` skill for sub-issue #<n> of plan #<plan>. The base branch is `<integration branch>`: branch from it and open the PR into it. You may push to a new branch for this. An orchestrator merges the PR, so end your turn once its checks are green, or once you have handed over or are blocked.

   Then schedule a check.
4. **On each check,** find the worker's PR with `kit next <plan>`.

   - **Still working:** schedule another check.
   - **PR open and the worker idle:** `kit gate <pr> --merge`. It checks the description, GitHub's checks and the merged result, merges, and closes the sub-issue.
     - Exit 0: merged. Go to step 1.
     - Exit 3: checks are still running. Schedule another check.
     - Exit 1: send the worker the lines it printed and schedule another check. After three failed rounds on one PR, stop.
   - **Handed over** (a comment on the sub-issue says what is left): start a fresh worker for the same sub-issue, naming the branch and the comment.
   - **Idle with no PR and no handover:** ask it once to open the PR. If there is none at the next check, stop.
5. **Review once.** Start a reviewer on the integration branch:

   > kit-role: review
   >
   > Run the `review-build` skill on `<integration branch>` against plan #<plan>. Report only: change no file, and post the findings as one comment on #<plan>.

   When it reports findings to fix, start one worker: "Fix the findings in <comment link>, in one PR into `<integration branch>`. Check each against the code first, and say in the PR which you did not fix and why." Gate and merge that PR as in step 4. What is still open goes to the owner in the final PR. One round of review is the limit.
6. **Open the final PR.** `kit final-pr <plan>` drafts it from what the merged PRs recorded. Replace every comment left in the draft, check out the integration branch and run `kit verify` for its Testing section, and open the PR into the default branch, titled for the plan. Lead "For the owner" with the calls most worth reversing. Add a Cost section listing each session's cost where your platform reports it. `kit check-pr <pr>` must pass.
7. **Report** in one message: the final PR, and what needs the owner. Schedule nothing further.

## Stop conditions

Leave the branch as it is and report when:

- the plan has no sub-issues, or the next one depends on an open issue;
- a PR fails the gate three times, or its checks haven't started after three checks;
- a worker produces neither a PR nor a handover;
- a worker is blocked on something the repo's stop list reserves for the owner.

Anything else a worker flags is merged, and reaches the owner through "For the owner" in the final PR. A PR the owner opens into the integration branch during the run is theirs to merge.
