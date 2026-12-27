# The session tables

What each build session did, counted from its saved events. Built by script; nothing here is a judgment. Every column is **M** (measured: copied from an event field or from `get_session`) or **D** (derived: by the rule given). An empty cell means the value could not be determined.

## Rebuild

```
export LEDGER_RAW=<scratchpad>/raw           # what harvest.mjs saved
node scripts/sessions-ledger.mjs             # every table below
node scripts/sessions-check.mjs              # sessions_crosscheck.csv, and the totals printed under "Cross-checks"
```

`sessions-lib.mjs` reads one session's events; `sessions-kit.mjs` matches kit files against agent-kit's git history (`KIT_REPO`, default this checkout; `KIT_REF`, default `origin/main`). Node 22, standard library only. Both scripts overwrite their own files and change nothing else.

**Source.** The 186 sessions `raw/index.json` marks `in_build`. Events are read whole from `raw/events/` through `flatten.mjs`'s `eventsOf`, the same events in the same order as the flat files (85,633 of each, equal in every session). The flat files leave out fields these tables need: `parent_tool_use_id`, `origin`, `tool_use_result`, `begun_message_ids`, `next_turn_queued`, `hook_feedback`.

| File | Rows | One row per |
|---|---|---|
| `sessions.csv` | 186 | session |
| `turns.csv` | 1,015 | `result` event |
| `session_tokens.csv` | 776 | session, source and model |
| `calls_by_context.csv` | 172 | role, model, thread and 50k band of context |
| `compactions.csv` | 4 | compaction |
| `hooks.csv` | 186 | session |
| `waits.csv` | 186 | session |
| `session_links.csv` | 197 | later session and an earlier one its prompt, branch or title points at |
| `kit_versions.csv` | 6 | kit commit range |
| `kit_copies.csv` | 188 | copy of the kit a session held |
| `kit_evidence.csv` | 274 | kit file a session was shown, or copy comparison it ran |
| `kit_commits.csv` | 16 | commit on agent-kit's main line, with its stamp |
| `sessions_crosscheck.csv` | 186 | session |
| `<scratchpad>/big/calls.csv` | 15,317 | API call (2.7 MB) |
| `<scratchpad>/big/waits_commands.csv` | 1,826 | Bash command that matched a wait pattern |

## Terms

- **API call:** one assistant message id. Its events repeat the same usage for each content block, so a call is counted once. `agent` is `subagent` when the event has `parent_tool_use_id`.
- **Context** of a call: `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`. Peak and last context use main-thread calls only.
- **Turn:** what one `result` event closes.
- **Output tokens of a call are not usable.** The assistant event carries the count at the start of the stream (3 for a tool call). Output is measured only per turn and per session, from results. Columns named `output_at_stream_start` hold the partial figure.

## sessions.csv

| Column | | Source or rule |
|---|---|---|
| `session_id`, `short` | M | `short` is the last six characters |
| `title`, `parent`, `configured_model`, `effort`, `last_served_model`, `platform_status`, `platform_status_category`, `platform_status_detail`, `source_revision`, `current_branch`, `branches`, `branch_commits`, `unpushed_work`, `platform_context_used` | M | `get_session` |
| `role`, `role_rule` | D | First that fits: **orchestrator**, the session the index names; **reviewer**, `kit-role:` line is `review` or `reviewer`; **batch_or_gather**, title starts `Batch <n>` or has "gather" (not "gathered"), or prompt starts "In `<repo>`, land" or "Gather / Go on gathering the mends"; **research_or_design**, title starts `Research:` or `Design:` or has "Spike", or prompt starts "Answer the question in" or "Research task" or says "asked for this session"; **fixer**, `kit-role: worker` and the title or prompt says it mends what a review found, or its branch starts `review/`; **worker**, any other `kit-role: worker`; **other** |
| `kit_role_line` | M | the `kit-role:` line of the first prompt |
| `skills` | M | skill texts inserted into the session, by name |
| `prompt_excerpt`, `prompt_chars` | M | the create prompt (user event with `inbound_origin: mcp_create_session`), without its `kit-role` line |
| `issues_title`, `prs_title`, `issues_prompt`, `prs_prompt` | D | `#<n>` and `/issues/<n>` are issues; `PR <n>`, `PR #<n>` and `/pull/<n>` are PRs; `#a to #b` is expanded when it spans 30 or fewer |
| `models_init`, `cc_version` | M | `system/init` |
| `models_main`, `models_subagent` | M | model of each call, with counts |
| `created_at`, `first_event`, `last_event` | M | |
| `wall_seconds` | D | last event less first |
| `active_seconds` | D | sum of the results' `duration_ms` |
| `api_seconds` | M | the last result's `duration_api_ms`, a running total |
| `turns`, `turns_empty`, `turns_error` | M | results; those with `num_turns` 0; those with `is_error` |
| `result_index_restarts` | M | results whose `result_index` is 0 |
| `resumed_interrupted_turns` | M | calls marked `resume_reason` |
| `api_calls`, `api_calls_subagent` | M | |
| `calls_after_last_result` | D | calls later than the last result: a turn that never reported |
| `main_calls_no_result_lists` | D | main-thread calls inside a reported turn that no result's `begun_message_ids` lists |
| `peak_context`, `peak_context_at`, `last_context`, `last_context_at` | M | |
| `result_*`, `result_by_model` | M | the last result's `modelUsage`, a running total for the session; `result_cost_usd` is its `total_cost_usd`; by model as input/cache read/cache write/output |
| `turns_*` | D | sum over results of `model_usage_since_last_result` |
| `calls_*`, `calls_by_model` | D | sum over calls |
| `platform_*` | M | `get_session` `external_metadata.usage`; `platform_cost_usd` is the cost as the platform reports it |
| `best_*` | D | the largest of the four sources. Each source can only miss usage (see Cross-checks), so this is a lower bound |
| `compactions`, `compaction_detail` | D | see Compaction |
| `autocompact_threshold`, `autocompact_source`, `autocompact_state_events` | M | `autocompact_state` events, and `get_session` |
| `ended_work`, `ended_rule` | D | From what it wrote: **handed_over**, it wrote a body (Write tool or Bash command) with a line that is only `Status: handed over`, and opened no PR after; **opened_pr**; **pushed_no_pr**; **reported_only** |
| `ended` | D | **usage_limit** when the last result is an API error 429; **failed** when it is another error; else `ended_work` |
| `last_turn_state` | D | `success`, `error`, `calls_after_last_result`, or `no_result` (the session has no result event) |
| `usage_limit_results` | M | results with `api_error_status` 429 |
| `prs_opened`, `prs_opened_evidence` | D | a `code_change_published` event, or Bash `gitOperation.pr` created, or a command that opens a PR (`gh pr create`, or `gh api .../pulls` with a field, body or POST) whose output has a pull URL line, a number with its pull URL, a line that is only a number, or only `PR <n>` |
| `pushes`, `pushes_evidence`, `branches_pushed` | D | Bash `gitOperation.push`, or a `git push` command that returned no error |
| `handover_bodies`, `last_handover_body_at` | D | bodies with the status line |
| `comments_posted` | D | comment URLs printed by commands that post a comment |
| `verdict_lines` | D | lines that are only `Verdict: <word>` in bodies it wrote |
| `last_turn_error` | M | |
| `last_message_excerpt` | M | the last text it wrote, 200 characters |
| `end_session_control` | M | `control_request` `end_session`, with reason and time |
| `continues`, `continues_evidence`, `continued_by` | D | see Continuation |
| `rate_limit_events`, `rate_limit_max_five_hour`, `rate_limit_max_seven_day` | M | `rate_limit_event` by status; highest utilization seen |
| `permission_denied_events`, `permission_denials_in_results` | M | |
| `api_errors` | M | synthetic assistant events for refused requests, by error and status |
| `subagents`, `subagent_types`, `agent_tool_calls`, `subagents_spawned_in_results` | M | distinct subagents seen in calls; Agent tool calls; results' `subagent_stats.spawned` |
| `kit_*` | D | see Kit version |
| `events`, `pages`, `events_complete` | M | `events_complete`: the saved pages reach the session's first event |

## turns.csv

| Column | | Source or rule |
|---|---|---|
| `turn`, `result_index`, `end`, `duration_s`, `result_origin`, `num_turns_field`, `is_error`, `subtype`, `terminal_reason`, `api_error_status`, `permission_denials`, `next_turn_queued` | M | the result event |
| `start` | D | `end` less `duration_ms` |
| `duration_api_s` | D | `duration_api_ms` is a running total; this is what the turn added |
| `wake`, `wake_evidence`, `wake_detail`, `wake_inputs` | D | see below |
| `midturn_inputs` | D | inputs that arrived after the turn's first call |
| `api_calls`, `api_calls_subagent` | M | calls seen between the result before and this one |
| `begun_message_ids` | M | length of the result's list (main thread only) |
| `input`, `cache_read`, `cache_write`, `output`, `thinking`, `cost_usd`, `models` | M | `model_usage_since_last_result` |
| `calls_input`, `calls_cache_read`, `calls_cache_write` | D | sum over the turn's calls |
| `context_end` | M | the result's last iteration |
| `context_last_main_call` | M | |
| `tool_calls`, `substantive_calls` | D | main-thread tool calls; those that changed something (see Waits) |
| `after_last_substantive` | D | the turn is later than the session's last turn with a substantive call |
| `closing_excerpt` | M | the result's text, 200 characters |

**What woke a turn.** `result.origin.kind` is `task-notification` for nearly every turn that no person typed, the first included, so it is not used. Rule, first that applies:

1. `create_prompt`: first turn, and the create prompt is among the inputs waiting.
2. `typed_message`: a user event with a `client_platform` and no origin was waiting.
3. The earliest input between the result before and the turn's first main-thread call: a `queued_notification` (`mcp_send_message` is `session_message`, `github_webhook` is `github_event`, `trigger_fire` is `scheduled_checkin`), a user event with `origin.kind` `task-notification` (`task_notification`) or `peer` (`subagent_report`), or a `system/task_notification` (a background task ended: `task_notification`).
4. Else the oldest notification in the result of `ReadNotifications`, when the turn's first call made it (evidence `read by the first call`).
5. Else a notification queued during the turn before and not read in it, when that turn's result has `next_turn_queued`.
6. Else `none_empty_turn` (`num_turns` 0) or `unknown`.

Counts: session_message 396, github_event 217, create_prompt 184, task_notification 94, scheduled_checkin 58, typed_message 23, subagent_report 21, none_empty_turn 13, unknown 9. `show.mjs --outline` names the last input seen anywhere in a turn, so its "woke" differs from this column where a notification arrived mid-turn.

## session_tokens.csv, calls_by_context.csv, calls.csv

`session_tokens.csv` holds the four sources in long form: `last_result` and `turns_sum` by model (M and D as above), `calls_sum` by model (D; no output, no cost), `platform` (M; no model). Cached reads are their own column everywhere.

`calls_by_context.csv` (D) groups calls by the session's role, the call's model, main thread or subagent, and the 50,000-token band its context fell in (`band_from` to `band_to`): calls, sessions, input, cache read, cache write, `context_sum`.

`calls.csv` (M, except `band` and `turn`) has one row per call: time, message id, model, thread, subagent type and id, tokens by type with the 1-hour and 5-minute cache writes apart, context, tools called.

## Compaction (compactions.csv)

No event marks a compaction. Two signs are used, and `detected_by` says which were seen: a synthetic user text starting "This session is being continued from a previous conversation", and a fall in context between two main-thread calls to under 0.6 of the earlier one, by at least 100,000 tokens. `context_before` and `context_after` are the calls either side (M).

Four were found, all in the orchestrator, each with both signs: 901,344 to 169,209; 899,724 to 167,362; 901,486 to 169,675; 901,374 to 166,202. Its threshold was 901,600 (`source: settings`); the other 185 sessions had 784,000 (`model-default`), and none reached it (highest peak 655,273).

## Kit version (kit_versions.csv, kit_copies.csv, kit_evidence.csv, kit_commits.csv)

Three methods were tried.

1. **The SessionStart stamp line** ("agent-kit loaded, stamp ..."): **not found in any event of any session.** The stamp is a hash of the plugin's files, not a commit id; `kit_commits.csv` gives it for each main-line commit (recomputed with the rule in `skills/check/scripts/stamp.mjs`) in case a stamp turns up elsewhere. `0d7fac3` and `765289b` share `72af38ed`; `87c303c` is `1a52522d`.
2. **Hash of kit files a session was shown whole** (`skill_text`: the inserted skill, compared with `SKILL.md` less its front matter; `read_tool`: a whole file from the Read tool; `bash_cat`: a file printed by `cat`), matched against that file at every commit on agent-kit's main line. The range is the commits every file agrees with. A `cat` that matched nothing is kept as `bash_cat_partial` and not weighed: the output was cut.
3. **A session's own comparison of two copies** (`copy_diff`): the plugin was replaced under the running orchestrator twice, and each time it ran `diff -r` between the copy moved to `.trash` and the new one. The files that differ match exactly one pair of main-line commits each time.

Result:

| Sessions | Copy | Evidence |
|---|---|---|
| orchestrator | `0d7fac3` from the start; `765289b` from 2026-12-25T00:21:26Z; `87c303c` from 2026-12-25T17:18:42Z | skill text, then two copy comparisons. Main moved to those commits at 2026-12-24T23:59:46Z and 2026-12-25T16:45:43Z |
| 162 (128 workers, 29 fixers, 3 reviewers, 2 batch) | `dde639a` to `87c303c`, four commits | `next-subissue` or `handover` text |
| 5 reviewers | `5474406` to `87c303c`, seven commits | `review-build` text |
| 18 (11 research, 3 fixers, 4 batch) | not determined | no kit file shown whole |

**No child session can be placed before or after PR 17 from its events.** PR 17 (`87c303c`) changed only `skills/sentinel/SKILL.md` and `skills/sentinel/references/claude-code.md`, and PR 14 (`765289b`) only `reports/`; no worker is shown those files. Two weaker pointers are given, neither proof of what loaded:

- `kit_main_head_at_start` (D): the commit that was main's head when the session was created: 28 sessions under `0d7fac3`, 36 under `765289b`, 122 under `87c303c`. The orchestrator's own copy changed 22 and 33 minutes after main did.
- `kit_budget_hint` (D): the default budget is 300,000 at `dde639a` and 500,000 from `0d7fac3`. 42 sessions first spoke of their budget at 500,644 or more, which fits `0d7fac3` or later.

`kit_copies.csv` has one row per copy a session held; `kit_versions.csv` groups them by range with first and last session start; `kit_dirs` in `sessions.csv` lists the plugin folder names a session's commands named, with first sight of each.

## Hooks (hooks.csv)

The kit has three hooks: SessionStart (`stamp.mjs`, then `session-start.mjs`), PostToolUse on Bash (`budget.mjs`) and Stop (`quick-checks.mjs`).

| Column | | Source or rule |
|---|---|---|
| `budget_hook_applies` | D | the first prompt has a line `kit-role: worker` or `kit-role: review`, the test `budget.mjs` makes. `kit-role: reviewer` does not pass it |
| `stamp_lines`, `stamp_first_time`, `stamp` | M | the stamp line anywhere in hook output, inserted text, tool results or the session's own text |
| `session_start_progress_events`, `session_start_first_time`, `session_start_output` | M | `system/hook_progress` for SessionStart |
| `startup_hooks_source`, `startup_plugin_hooks_ms` | M | `system/init` `startup_timing`: that hooks from a mounted plugin were set up at start, not which plugin or whether one ran |
| `budget_notice_texts`, `budget_notice_first_time`, `budget_notice_context` | M | the hook's own wording ("This session holds Nk tokens of context, past its budget of Nk. Hand over now.") in inserted text or tool results |
| `crossed_default_budget_time`, `crossed_default_budget_context` | D | first main-thread call whose context plus output reached 500,000, the hook's measure and core's budget (no `budget` key in `.agents/kit.json`, so the default) |
| `calls_after_crossing`, `bash_results_after_crossing`, `first_bash_result_after_crossing` | D | the hook runs after a Bash call |
| `budget_mentions`, `budget_mention_first_*` | D | the session's own text matching `/context budget\|(its\|my\|the\|session's) budget\|budget of \d+k\|hand over now\|out of room\|at my limit for this session/i` |
| `budget_mention_after_crossing_*` | D | the first such text at or after the crossing, with the context of its call |
| `handover_skill_first_time` | M | the handover skill's text inserted |
| `stop_feedback_total`, `stop_feedback_first_time` | M | user events with `hook_feedback` for Stop |
| `stop_feedback_quick_checks` | D | those with the quick-checks wording ("fails on the work so far") |
| `stop_feedback_other`, `stop_feedback_other_kinds` | D | the rest, by wording |
| `stop_hook_error_notifications` | M | `system/notification` with key `stop-hook-error` |
| `traces` | D | which of the signs above the session has; the budget mention counts only where the hook applies |

What was found:

- **Stamp line:** 0 sessions.
- **SessionStart output:** 1 session (`ectgwp`), one `hook_progress` event: "Branch HEAD is 46 commits behind origin/main."
- **Budget notice, in the hook's words:** 0 sessions. **In the session's words:** of the 180 sessions the hook applies to, 45 crossed 500,000 and 42 of those then spoke of their budget, first at 500,644 to 557,926 tokens (median 507,049). The other 3 (`7ZFAtY`, `Rjy2V7`, `TbyAzR`) had 15, 1 and 14 Bash results after crossing. Of the 6 sessions it does not apply to, 3 crossed (orchestrator, `YoAj7c`, `hZy3gR`).
- **Quick-checks:** 0 Stop feedback texts with its wording. 39 Stop feedback texts in 29 sessions come from another hook ("[command hook 1]: There are uncommitted changes ...", "... N unpushed commit(s) ...", "... untracked files ...").

**What a missing trace can and cannot mean.** A hook's output is not an event in these transcripts: 42 sessions acted on a budget notice whose text appears in none of them. So no trace does not show a hook did not run. It also does not show it ran. The budget hook says nothing below budget, and quick-checks says nothing when the command passes, so silence from either fits a working hook. A trace is firm only where it exists: the one SessionStart line, and a session's own words. Where a session crossed the budget, ran Bash afterwards and never spoke of it (3 sessions), the events cannot tell a hook that stayed silent from a notice the session did not mention.

## Waits (waits.csv, waits_commands.csv)

Patterns are tested on the shell part of each Bash command: heredoc bodies, quoted strings and comments are removed first. One command can match several.

| Kind | Pattern |
|---|---|
| `sleep` | `(^\|[\s;&\|(])sleep\s+[\d.$]` |
| `poll_loop` | a `for`, `while` or `until` loop with `do ... sleep ... done` |
| `ci_read` | `gh pr checks`, `gh run watch\|view\|list`, `check-runs`, `check-suites`, `actions/runs\|jobs`, `commits/<sha>/status`, `kit check-pr\|gate` |
| `pr_read` | `gh pr view\|status\|list`, or `gh api .../pulls[/<n>]` with no field, body or method |
| `task_output_read` | `/tasks/<id>.output` |
| `job_wait` | the shell's `wait` for jobs it started (work side by side, not idling) |
| tools | `Monitor`, `TaskOutput`, `BashOutput` |

- **Seconds** (M where it exists, else D): the `duration_ms` of the command's `system/task_notification`, else its result's time less its call's. They are the whole command's time, so a command that sleeps and then works counts both.
- `sleep_foreground_*`, `sleep_background_*` (D): commands with a sleep, split by `run_in_background`.
- `sleep_literal_seconds` (D): the seconds written after `sleep` in commands with no loop, capped at the command's time. A loop's repeats are not known.
- `send_later_calls`, `create_trigger_calls`, `subscribe_pr_calls`, `unsubscribe_pr_calls`, `read_notifications_calls` (M): tool calls.
- `turns_by_wake`, `notified_turns` (D): turns by wake; those woken by a message, GitHub event, check-in, task notification or subagent report.
- **Substantive work** (D): an Edit, Write or NotebookEdit; an Agent or `create_session` call; a Bash call with `gitOperation` or changed files; or a Bash command with `git commit\|push\|merge\|rebase\|cherry-pick\|revert`, `gh pr\|issue create\|comment\|edit\|close\|merge\|ready\|reopen\|review`, a `gh api` write, `gh workflow run` or `gh run rerun`.
- `post_work_*` (D): notified turns later than the session's last turn with substantive work, with their seconds, tokens by type, cost and messages sent. 164 turns, all in child sessions.
- `quiet_notified_*` (D): notified turns with no substantive call, wherever they fall. 462 turns.

## Continuation (session_links.csv)

Each row is one earlier session a later one points at, with every kind of evidence found:

| Evidence | Rule |
|---|---|
| `handover_comment` | the later prompt cites a comment URL the earlier session posted, and that comment's body had the status line |
| `cited_comment` | the same, for any other comment it posted |
| `session_id_in_prompt` | the later prompt names the earlier session's id |
| `same_branch` | the later session's current branch is one the latest earlier session had checked out (not `main` or `integration/*`) |
| `title_numbering` | titles in one numbered run ("(2)", "3b"), the later one next after the earlier |
| `prompt_names_branch` | the later prompt names a branch the earlier session worked on, other than its own |

`same_task` (D): the two titles are in one numbered run or name a common issue. `relation` (D): **continues** when there is `same_branch`, or `handover_comment` with `same_task`, or only `title_numbering` and nothing stronger names a predecessor; **title_only** when a stronger predecessor exists; **builds_on** when the only evidence is `prompt_names_branch`; else **cites**. `continues` and `continued_by` in `sessions.csv` list the `continues` links. `same_branch` alone says only that the later session worked on a branch the earlier one had checked out.

46 sessions continue another; 44 are continued. Two that handed over have no session linked after them by these rules (`n3jVTu`, `SWAMb7`).

## Cross-checks

From `sessions-check.mjs`:

- **Tokens** (input / cache read / cache write / output):

  | Source | Input | Cache read | Cache write | Output | Cost |
  |---|---|---|---|---|---|
  | last result | 1,235,743 | 4,877,195,017 | 81,013,010 | 17,601,681 | $1,493.29 |
  | sum of turns | 1,124,924 | 4,754,187,662 | 79,913,681 | 17,334,228 | $1,461.50 |
  | sum of calls | 30,754 | 4,733,437,349 | 81,549,532 | not measured | |
  | platform | 1,141,445 | 4,819,262,100 | 80,711,254 | 17,534,246 | $1,482.57 |
  | best | 1,242,244 | 4,932,661,954 | 81,798,957 | 17,798,224 | |

  114 of 186 sessions have a difference over 2% (and over 5,000 tokens) between two sources. Each has a stated cause in `sessions_crosscheck.csv`:
  - **Requests that leave no assistant event** (92 sessions). In 289 of 993 turns the result holds more cache-read tokens than the turn's calls, 122,928,837 in all; in 264 of them the extra is within 10% of the context the turn began with. Nearly all the uncached input is in such requests. Three sessions' results also hold a model with no call events (`claude-haiku-5-5`, 230,383 input).
  - **The running total holds usage no turn reported as its own** (27 sessions, all with a restarted result index). The platform figure equals the sum of turns in 21 sessions, so it misses the same.
  - **Calls after the last result** (10 sessions, 162 calls), and **no result at all** (2 sessions: `VCgHEY`, `in4kSv`): results hold none of it.
  - **A turn cut and resumed** (3 sessions: `UKpyxt`, `eiRq4q`, `yAyNxW`): its result lists and counts only the calls after the resume (146 main-thread calls unlisted). In `yAyNxW` the sum of turns and the platform figure are about a fifth of the last result's.
  - Platform cost differs by up to 6.4% where its tokens agree (8 sessions).
- **Sessions in the index with no events:** 0. All 186 have pages that reach their first event.
- **Turns:** 1,015 result events, 1,015 rows, equal in every session.
- **Calls:** 15,317 seen. Results list 13,762 message ids, all of which have events. The 1,393 calls inside reported turns that no result lists are the 1,247 subagent calls and the 146 above.
- **PRs:** the 115 PRs `sessions.csv` says sessions opened are all in `prs.csv`, each claimed once. Of the 116 PRs created since the build began, the one opened by no session is #468 (dependabot).
- **Five sessions against `show.mjs --outline`** (`ccAH4g`, `75kySs`, `6d5KSu`, `SW4VXA`, `s5ZhRv`; 55 turns): every turn's end time, call count, context and origin agree, and so does each peak context.

## What could not be read

- Output tokens per call, so output by context band.
- The kit commit of any child session relative to PR 17; the stamp of any session.
- Whether any hook ran in a session that shows no sign of one.
- What woke 9 turns (in `5HawR5`, `oa2TwC` and `SW4VXA`): a turn begins with no input before it.
- What the requests without assistant events were.
- Thinking tokens outside results; a subagent's context is not part of peak context.
