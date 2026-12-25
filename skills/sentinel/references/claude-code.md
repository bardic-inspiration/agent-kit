# sentinel in Claude Code

Sentinel needs a cloud session: starting and scheduling sessions exists only there.

## Tools

| To | Call |
|---|---|
| Start a session | `create_session` with `source_url` the repository, `source_revision` the integration branch, a `title` that starts with the sub-issue's number, and the model, effort and prompt from the `start` line |
| Find the sessions you started | `list_sessions` with `children: true` |
| Check later | `send_later`, 20 minutes out, then end the turn |
| See how a session stands | `get_session`; its `status_bucket` says working, blocked, completed or failed |
| See what it is doing | `list_events` with `kinds: ["assistant", "result"]` and `limit: 100`: its last messages and tool calls |
| Message a worker | `send_message` |
| Read a session's cost | `list_events` with `kinds: ["result"]` and `limit: 100`; in the last event's `modelUsage`, add up each model's `inputTokens`, `cacheCreationInputTokens`, `cacheReadInputTokens` and `outputTokens` |
| Close a finished worker | `archive_session`, once its PR has merged |

In the prompts `kit advance` prints, write kit skills by their full name, such as `/agent-kit:next-subissue`.

Each `send_later` message must stand on its own: the plan, the worker skill, the integration branch, each running session's id and sub-issue, what you last told it, and "continue the agent-kit:sentinel skill at step 2". One message covers every running session.

Run `kit advance` in the background, or with a timeout of 600000 ms: it runs the repo's full checks for each PR that is ready.

## Models

| Role | Model | Effort | Why |
|---|---|---|---|
| Worker | `sonnet` | `medium` | The task arrives specified, with testable criteria and a gate behind it. |
| Reviewer | `opus` | `medium` | It has to doubt what the plan and the builders took for granted, over the whole build. |

A plan's flow names the model and effort of each of its sessions; a fix after a review runs on the worker's. Name the family, never a version, so each role follows its family's latest model. The orchestrator runs on whatever the owner started it with; low effort is enough, because the scripts do the counting.

## Context

Lines starting `kit-role:` mark a session as a worker or reviewer. The kit's budget hook reads them and tells such a session to hand over once its context passes the budget in `.agents/kit.json` (500k tokens by default). Compaction is for orchestrators only: a compacted worker can drift from its spec, while the orchestrator's state is all on GitHub.
