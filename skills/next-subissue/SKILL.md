---
name: next-subissue
description: Build the next open sub-issue of a plan as one PR and see it to green. Use when asked to do the next sub-issue or task of a plan issue, or to build a named sub-issue.
---

# Next sub-issue

One sub-issue, one PR, one session. The plan gives the order, the sub-issue gives the task, and the repo's `AGENTS.md` says how work is done there.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. For steps that depend on your platform, read [`references/claude-code.md`](references/claude-code.md) if you are Claude Code, [the Codex steps](references/codex.md) in Codex, or [the Antigravity steps](references/antigravity.md) in Antigravity before starting.

## Inputs

- **Plan:** the parent issue. Its number, or the sub-issue's, comes with the request.
- **Base branch:** the plan's integration branch (`integration/<plan>-<slug>`) when it has one on the remote, else the default branch.

## Steps

1. **Find the task.** When the request names the sub-issue, that is it. Otherwise `kit next <plan>` gives the next open sub-issue, what blocks it and any open PR for it. For a plan with a [flow](../../docs/flow.md) it lists every session that is ready: take the first `build` with no open PR. Stop and say so when something blocks it or nothing is left. When a PR or a handover comment shows an earlier session began it, continue on that branch, and take over as [`handover`](../handover/SKILL.md#taking-over) says.
2. **Read** the sub-issue and its comments, the spec section it links to, and the docs both cite. Where the plan's flow has it wait for a `research` or `owner` session, read the answer on that issue too. Read what they cite, not the whole plan.
3. **Branch** from the base: `kit branch <type> <sub-issue> --base <base> --create`. Keep an existing task branch on resumption, or the branch your platform requires. Confirm it includes the intended base before editing.
4. **Build what the task asks.** Write its acceptance criteria as tests first. Move what you built from the spec into `docs/` in the same PR. Before you repeat a limit or a workaround that an issue or doc states, check it against the code.

   Decide small choices yourself and record them. Stop only for what the repo's stop list names: say what you need on the sub-issue and end there. Other work you notice becomes its own issue.
5. **Verify.** `kit verify --base <base>` runs what CI will run and prints the lines for the PR's Testing section. If the task changes something people see, look at it running.
6. **Open the PR** into the base with the repo's template. The description is the record that later sessions work from:

   - **TL;DR:** what changes, for someone who won't read the diff.
   - **For the owner:** each call you made that they might reverse, or `None.`
   - **Summary:** what and why, the link to the spec section, and `Closes #<sub-issue>`, without which the gate can't tell what the PR builds.
   - **Criteria,** after the Summary: every acceptance criterion of the sub-issue on a line that starts `- Met:`, `- Not met:` or `- Not checked:`, with what shows it. The gate refuses a PR that skips one, and accepts one that is honestly not met. That one also goes under "For the owner".
   - **Testing:** `kit verify`'s lines, which tests are new, and what you checked by hand.

   `kit check-pr <pr>` says what the description lacks. It compares it with the sub-issue, which CI's check can't.
7. **See it to green, then stop watching.** Fix a red check at its cause, on the same branch, and merge the base in if it conflicts. Tests and checks keep their strength, and pushed history stays as it is. When every check is green the session is done: stop watching and end. Merging is the owner's or the orchestrator's, and a conflict that comes later gets a fresh session. When the request says that the plan is built [fast](../../docs/process.md#build-speed), end once the PR is open and `kit check-pr` passes: say so to the session that started you, and leave GitHub's checks to the orchestrator.

## Handing over

Check the remaining context before each large step. When a notice says the session has outgrown its context budget, or you can see the task won't fit, hand over as [`handover`](../handover/SKILL.md#handing-over) says, and end there.

## Report

The sub-issue, the PR, whether it is green, and what is in "For the owner".
