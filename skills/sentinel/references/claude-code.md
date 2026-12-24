# sentinel in Claude Code

Sentinel needs a cloud session: starting and scheduling sessions exists only there.

## Tools

| To | Call |
|---|---|
| Start a session | `create_session` with `source_url` the repository, `source_revision` the integration branch, a `title` that starts with the sub-issue's number, and the model and effort below or from the flow |
| Find the sessions you started | `list_sessions` with `children: true` |
| Check later | `send_later`, 20 minutes out, then end the turn |
| See how a session stands | `get_session`; its `status_bucket` says working, blocked, completed or failed |
| Message a worker | `send_message` |
| Read a session's cost | `list_events` with `kinds: ["result"]` and `limit: 100`; the last event's `total_cost_usd` |
| Close a finished worker | `archive_session`, once its PR has merged |

Name kit skills in prompts by their full name, such as `/agent-kit:next-subissue`.

Each `send_later` message must stand on its own: the plan, the worker skill, the integration branch, the worker's session id, its sub-issue, how many rounds its PR has failed, and "continue the agent-kit:sentinel skill at step 4". With a flow, one message covers every running session, with these facts for each.

Give `kit gate` a timeout of 600000 ms, or run it in the background; it runs the repo's full checks.

## Models

| Role | Model | Effort | Why |
|---|---|---|---|
| Worker | `sonnet` | `medium` | The task arrives specified, with testable criteria and a gate behind it. |
| Reviewer | `opus` | `medium` | It has to doubt what the plan and the builders took for granted, over the whole build. |

A plan's flow names the model and effort of each of its sessions; a fix after a review runs on the worker's. Name the family, never a version, so each role follows its family's latest model. The orchestrator runs on whatever the owner started it with.

## Context

Lines starting `kit-role:` mark a session as a worker or reviewer. The kit's budget hook reads them and tells such a session to hand over once its context passes the budget in `.agents/kit.json` (300k tokens by default). Compaction is for orchestrators only: a compacted worker can drift from its spec, while the orchestrator's state is all on GitHub.
