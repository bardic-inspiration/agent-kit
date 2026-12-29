# sentinel in Claude Code

Sentinel needs a cloud session: starting and scheduling sessions exists only there.

## Tools

| To | Call |
|---|---|
| Start a session | `create_session` with `source_url` the repository, `source_revision` the integration branch, a `title` that starts with the sub-issue's number, and the model, effort and prompt from the `start` line |
| Find the sessions you started | `list_sessions` with `children: true` |
| Check again and again | `create_trigger` for this session, with a `cron_expression` as frequent as it accepts, usually hourly. One for the whole run; `delete_trigger` ends it |
| Check sooner | `send_later`, 20 minutes out, then end the turn |
| See how a session stands | `get_session`; its `status_bucket` says working, blocked, completed or failed |
| See what it is doing | `list_events` with `kinds: ["assistant", "result"]` and `limit: 100`: its last messages and tool calls |
| Message a worker | `send_message` |
| Read a session's cost | `list_events` with `kinds: ["result"]` and `limit: 100`; in the last event's `modelUsage`, add up each model's `inputTokens`, `cacheCreationInputTokens`, `cacheReadInputTokens` and `outputTokens` |
| Close a finished worker | `archive_session`, once its PR has merged and no turn of it is running. To stop one on purpose, `interrupt_session` first and wait for the turn to end |

In the prompts `kit advance` prints, write kit skills by their full name, such as `/agent-kit:next-subissue`.

## Checks

- **The repeating check is the one that lasts.** A turn that dies on a usage limit never reaches its last act, so a check armed there is lost with it. `send_later` only brings the next look forward.
- **Its message stays the same for the whole run:** the plan, the integration branch, the worker skill, and "read `kit notes <plan>`, then continue the agent-kit:sentinel skill at step 2". What changes goes in the notes.
- **Before a usage limit:** `send_message` to each running session to commit and push, and `send_later` with `at` a few minutes after the reset.
- **After one:** `list_events` with `kinds: ["result"]` shows which sessions ended on it. Send each its last message again, which `kinds: ["user"]` shows.

Run `kit advance` in the background, or with a timeout of 600000 ms: it runs the repo's full checks for each PR that is ready.

## Models

| Role | Model | Effort | Why |
|---|---|---|---|
| Worker | `sonnet` | `medium` | The task arrives specified, with testable criteria and a gate behind it. |
| Reviewer | `opus` | `medium` | It has to doubt what the plan and the builders took for granted, over the whole build. |

A reviewer's effort goes by the [review level](../../../docs/process.md#review-levels): `low` at `light`, `high` at `thorough`. A plan's flow names the model and effort of each of its sessions; a fix after a review runs on the worker's. Name the family, never a version, so each role follows its family's latest model. The orchestrator runs on whatever the owner started it with; low effort is enough, because the scripts do the counting.

## Context

A line starting `kit-role:` marks a session as a `worker`, `review` or `orchestrator`. The kit's hooks read it in the first message:

- **Budget.** A worker or reviewer is told to hand over once its context passes `budget` in `.agents/kit.json` (500k tokens by default), and an orchestrator once it passes `orchestratorBudget`. An orchestrator that the owner started has no such line, and is known by running `kit advance`. A child past its budget gets no new work from you.
- **Reviews.** `git commit` and `git push` are refused in one.

Start the next orchestrator with `create_session`, on the integration branch and with no model named, so that it runs on yours. `list_sessions` with `children: true` shows only what a session started itself, so it finds yours by the ids in the notes. A compacted worker can drift from its spec, so workers and reviewers are never compacted. An orchestrator can be, but handing over costs less.

## Building fast

What a [fast build](../../../docs/process.md#build-speed) runs its builders in:

- **Sessions of their own, as usual.** Each has a machine to itself, so many full test runs don't slow each other. In each prompt, "the session that started you" is `@parent`: a `send_message` there wakes you.
- **Subagents of yours, when their checks are light.** They start in seconds, with no machine to set up. Start each `start` line of a `build` or `fix` as a background subagent with `isolation: "worktree"`, the model printed and the prompt printed. You are woken as each one ends. Add three things to its prompt: that its worktree starts from the default branch, so it makes its own with `kit branch <type> <sub-issue> --base <integration branch> --create`; that it runs the policy's `setup` first; and that it pushes early, because a worktree goes when this machine does. Run no more at once than the machine can test at once, about one for every two cores. No budget hook watches a subagent, so give it only what fits one session. Before you hand over, let those at work end, since they end with you, and list any that didn't in your notes.
- **Reviews always get a session,** because there a hook keeps them from changing anything, and it doesn't see a subagent's role.

**With ultracode on,** Claude Code plans a workflow for each large task. Don't put the build in one: a workflow's script can't run `kit`, and it hands back nothing until its slowest agent has ended, so finished PRs would wait. Background subagents end one by one. A workflow suits what has one answer at the end, such as sweeping the whole build for one kind of fault.

`send_later` at 10 minutes, in place of 20, covers a report that got lost.
