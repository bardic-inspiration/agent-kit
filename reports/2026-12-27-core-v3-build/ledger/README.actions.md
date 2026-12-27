# The actions tables

What the orchestrator did, who said what to whom, and what each session wrote to GitHub, during the build of plan #182 of `bardic-inspiration/core`. The orchestrator is `session_01A6r7rDuWESmgJ46Y5gygyT`; it started 185 child sessions. Its transcript runs from 2026-12-24T20:39Z to 2026-12-27T08:27Z, past the plan's close at 2026-12-27T03:21Z, and the later events are kept.

These tables hold what happened and the rule each value came from. They give no opinion. The `class` columns are empty, for the readers.

| Table | One row per |
|---|---|
| `orchestrator_actions.csv` | thing the orchestrator did to the build |
| `orchestrator_turns.csv` | turn of the orchestrator |
| `orchestrator_kit_lines.csv` | line of agent-kit output the orchestrator read |
| `messages.csv` | message into any session of the build that is not a tool result |
| `sent_messages.csv` | `send_message` call by any session |
| `owner_messages.csv` | message the owner typed, or interrupt the owner made, in any session |
| `worker_questions.csv` | turn of a child session that ended asking or waiting |
| `session_writes.csv` | write to GitHub by any session |
| `command_failures.csv`, `command_failures_summary.csv` | agent-kit command that failed, or permission denial; and the count by command |
| `idle.csv` | child session |
| `actions_crosscheck.csv` | cross-check, with what was expected, found and missing |

The whole prompt of each child session is in `<big>/prompts/<child session id>.txt`, where `<big>` is the `big` folder beside the raw data (`/tmp/claude-0/s/823107305685/scratchpad/big`). No table here is over 1 MB, so none has a second, larger copy.

Join to the other collectors' tables by `session_id`, by issue or PR number, and to `turns.csv` by `session_id` and `turn`: turns are numbered here as they are there, from 0, and the cross-check holds all 333 orchestrator turns to the same number and end time.

## Rebuilding

```
LEDGER_RAW=<raw folder> node scripts/actions-run.mjs      # all five, in order
LEDGER_RAW=<raw folder> node scripts/actions-spot.mjs 10  # spot checks through show.mjs
```

`actions-run.mjs` runs `actions-writes.mjs`, `actions-orchestrator.mjs`, `actions-messages.mjs`, `actions-idle.mjs` and `actions-check.mjs`. The order matters: the orchestrator's table reads `session_writes.csv`, and `idle.csv` and the cross-checks read the tables before them. `actions-lib.mjs` holds every rule below. All are Node 22 with the standard library only. They read the raw event pages through `flatten.mjs`'s `eventsOf` and `flatten` with tool results whole, because the flat files cut a tool result at 4,000 characters and leave out `parent_tool_use_id`. The GitHub collector's saved pages (`<raw>/../gh`) are read where present, and nothing is fetched.

In the column lists, **M** is measured, straight from a field of an event, and **D** is derived by the rule given. Times are UTC, as the events give them. An excerpt is at most 200 characters, with runs of white space made one space.

## Rules the tables share

### Events of a session and of its subagents

An event with `parent_tool_use_id` set belongs to a subagent the session started. A session's own thread is the events without it. Turns, closing texts and messages are taken from the session's own thread. A subagent's tool calls are still read for actions and writes, with `actor` saying so.

### Turns (D)

A turn ends at each `result` event of the session's own thread. It starts at the first message into the session after the turn before it ended, or at its first assistant event when no message came first. Events after the last `result` make a turn with no end (`unfinished`), which ends at its last event. A turn's closing text is its `result` text, or failing that the last text block the session's own thread wrote in it.

### What woke a turn (D)

A turn was woken by its first message, as classed below. If no message came before its first assistant event, and its first `ReadNotifications` call returned a notification that was queued during the turn before, that notification woke it (`woke_how` = `carried_over`). Otherwise `none_seen`.

### How each origin is detected

`origin_detail` is the first rule that matches. `origin` folds it into the eight classes asked for; everything from `subagent_handback` down is `other`.

| `origin_detail` | `origin` | Rule |
|---|---|---|
| `orchestrator` | sent by the orchestrator | A `queued_notification` event whose notification has `origin` = `mcp_send_message`, or a `user` event with `inbound_origin` = `mcp_send_message`; the text is a `<cross-session-message from-session="…">` frame, and the session it names is the orchestrator. |
| `other_session` | sent by another session | The same, naming any other session. Into the orchestrator, every such message is this class. |
| `scheduled` | scheduled check-in | A `queued_notification` with `origin` = `trigger_fire`. |
| `github` | GitHub event | A `queued_notification` with `origin` = `github_webhook`. |
| `starting_prompt` | starting prompt | A `user` event with `inbound_origin` = `mcp_create_session`. |
| `task_notification` | task notification | A `user` event whose `origin.kind` is `task-notification` or whose text starts `<task-notification>`; or a `system/task_notification` event of the session's own thread with an output file, not `stopped`, whose task id no such `user` event names. |
| `subagent_handback` | other | A `user` event whose `origin.kind` is `peer` or whose first 200 characters hold `[Subagent hand-back]`; or a `system/task_notification` as above that carries a `handback` field. |
| `hook_feedback` | other | A `user` event with `hook_feedback` set. |
| `skill_text` | other | A synthetic `user` event whose text starts `Base directory for this skill:`. |
| `owner_interrupt` | other | A `user` event whose text starts `[Request interrupted by user`. |
| `compaction_summary` | other | A `user` event whose text starts `This session is being continued from a previous conversation`. |
| `synthetic_other` | other | Any other synthetic `user` event. |
| `owner` | typed by the owner | A `user` event with a `client_platform`, no `inbound_origin`, no `origin.kind`, not synthetic. |
| `other` | other | Anything else. None occurs. |

A `user` event that holds a tool result, and a `user` event of a subagent, is not a message into the session and has no row.

### Compaction

A compaction is a `system` event with subtype `compact_boundary`; its `compact_metadata` gives `pre_tokens` and `post_tokens`. Around each there is also a `system/status` event with `status` = `compacting`, another with `compact_result` = `success`, and a `compaction_summary` message. The orchestrator has four: 2026-12-25T10:28:29Z, 2026-12-26T00:53:49Z, 2026-12-26T07:11:11Z and 2026-12-26T15:19:11Z. No child session has one.

### Reading a shell command (D)

Every Bash command is split into simple commands at `;`, `&&`, `||`, `|`, `&`, newlines, parentheses, `$(…)`, backquotes and braces, after quoted text, heredoc bodies and comments are blanked so that nothing inside them is taken for a command. Leading `then`, `do`, `else`, `elif`, `if`, `while`, `until`, `time` and `!` are dropped. Then, for each simple command:

- **Variables.** `NAME=value` in the same call, also after `export`, `local`, `declare` or `readonly`, replaces `$NAME` and `${NAME}` later in the call. A value from `$(…)` or backquotes is unknown. `for X in a b c` with literal items makes one row per item (`expanded` = `for X`). A target that still holds `$` is `unresolved` and its number is left empty.
- **Directory.** `cd` is followed within a call. A call starts in `/home/user/core` unless the call before it ended in a folder inside it.
- **agent-kit.** A command whose program, after `node`, `bash` or `sh` and their flags, matches `(^|/)kit\.(mjs|sh)$`, `^kit$` or `^\$\{?(kit|KIT|K)\}?$`, followed by one of `verify check-pr classify branch file-plan flow next advance gate final-pr close-issues claims policy rulesets clean-branches init pack help --help`.
- **GitHub through the API.** `gh api`, with the method from `-X`, `--method`, or `POST` when a field (`-f`, `-F`, `--field`, `--raw-field`, `--input`) is given, else `GET`. A `GET` is a read and has no row. The kind is from the method and the path after `repos/<owner>/<repo>/`:

  | Path and method | Kind |
  |---|---|
  | `issues` POST | `issue_created` |
  | `issues/N/comments` POST | `issue_comment` |
  | `issues/comments/ID` PATCH, DELETE | `comment_edited`, `comment_deleted` |
  | `issues/N` PATCH | `issue_closed` with `state=closed`, `issue_reopened` with `state=open`, else `issue_edited` |
  | `issues/N/labels…` | `label` |
  | `issues/N/sub_issues…` | `sub_issue_added`, `sub_issue_removed` (DELETE), `sub_issue_reordered` |
  | `issues/N/dependencies/blocked_by…` | `dependency_added`, `dependency_removed` (DELETE) |
  | `pulls` POST | `pr_created` |
  | `pulls/N` PATCH | `pr_closed` with `state=closed`, `pr_reopened` with `state=open`, else `pr_edited` |
  | `pulls/N/merge`, `pulls/N/update-branch`, `pulls/N/reviews…` | `pr_merged`, `pr_branch_updated`, `pr_review` |
  | `git/refs` POST, `git/refs/heads/B` | `branch_created`; `branch_deleted` (DELETE) or `branch_moved` |
  | `actions/runs/R/rerun…`, `…/cancel` | `ci_rerun`, `ci_cancel` |
  | `graphql` with `mutation` in the query | `graphql_mutation` |
  | any other path that is not a GET | `other_write` |

  No session used `gh pr`, `gh issue` or `gh label` to write, or a GitHub tool other than the command line: across all sessions the only such subcommands are `pr diff`, `pr view`, `pr list` and `issue list`.
- **`git push`.** `branch_pushed`, or `branch_deleted` with `--delete`, `-d` or a `:branch` refspec, or `tag_pushed`. `forced` is set by `--force`, `--force-with-lease`, `-f` or a `+` refspec.
- **Local git.** `commit merge rebase cherry-pick revert reset apply am rm mv restore stash pull tag`, `checkout`/`switch` that makes a branch (`-b -B -c -C`), `branch` that makes, deletes or renames one, and `worktree add|remove|prune`.
- **Files.** A redirection `>` or `>>` to a file, `tee`, `sed -i`, `cp` or `mv` into the checkout, and a `python3` or `node` heredoc whose text calls `open(…, 'w'|'a')` or `writeFileSync(…)`. The size is known where the text is a heredoc or the words of `echo` or `printf`.
- **Scripts.** A `.sh` file run by path. If this session wrote the file earlier by a heredoc or the Write tool, its text is read the same way, with `$1`…`$9` and `"$@"` replaced by the arguments given (`shift` before the first `"$@"` drops that many). What is found inside carries `via_script`.
- **`conditional`.** `if` when the command is inside `if … fi` after the test, `&&` or `||` when it follows one. Such a command may not have run.
- **The body of a comment.** The text of `-f body=…`, the heredoc fed to `body=@-`, or the file named by `body=@file` when this session wrote that file earlier by a heredoc or the Write tool. Otherwise unknown.

**Exit status.** The Bash tool marks a non-zero exit as an error whose text starts `Exit code N`. A result that is not an error is `0`. Other errors give `denied` (text speaks of permission), `timed out`, `interrupted` or `error`. A call that went to the background (`Command running in background with ID: …`) has `background`, and its task id. The status is the whole call's (`exit_scope` = `whole_call`) unless the call is one simple command.

### Lines agent-kit prints (D)

Tool results are read line by line. A line is a kit line when it matches one of these, tried in order. Lines that start with `|` are the text under a `start`, `failed` or `stuck` line and are counted in `under_chars`.

| `word` | Shape |
|---|---|
| `merged` | `merged: PR N passed the gate (…) and merged into B by M. Closed: …` |
| `closed`, `owner`, `working`, `ready`, `not in the flow` | `<word>: #N …` |
| `start` | `start: #N … (job; model, effort)`, job being `build`, `fix`, `review` or `research` |
| `failed`, `stuck`, `error`, `waiting` | `<word>: PR #P for #N …` |
| `waiting` | `waiting: #N …, for …` |
| `blocked` | `blocked: #N …, by …` |
| `left alone`, `left for the owner`, `progress`, `finished`, `next`, `blocked by`, `open PR` | `<word>: …` in the shapes `kit advance` and `kit next` print |
| `gate merged` | `PR N passed the gate (…) and merged into B by M. Closed: …` |
| `gate passes`, `gate failing checks`, `gate waiting`, `gate conflicts`, `gate check failed`, `gate pushed during`, `gate already merged`, `gate closed`, `gate draft`, `gate person merges` | the sentences `kit gate` prints, each starting `PR N` |
| `pr problems`, `check-pr ok` | `PR N:` or `PR N (kind):`; `PR N is a … PR, and its title, description and paths are in order.` |
| `verify passed`, `verify failed`, `verify none` | `Passed at …`; `` `…` failed (…). The end of its output: ``; `Docs-only change: no checks to run.` |
| `closed issues`, `none to close` | `Closed #N, #M.`; `No open issue to close.` |
| `usage`, `unknown command`, `kit error` | `Usage: kit …`; `Unknown command "…`; a line starting with one of the kit's error sentences |

Checked over all 186 sessions: of the lines in any tool result that start with one of the words of `kit advance` or `kit next` and a colon, or with `PR N`, the only ones that match no shape are 18 `error: …` lines printed by git or another program and one line of another program's output that starts `blocked:`.

### The type of a comment (D)

By the first rule that matches its body: `gate_failure` if it holds `<!-- kit gate <sha> -->`; `handover` if a line is `Status: handed over`; `review_report` if a line is `Verdict: fix` or `Verdict: pass`; `answer` if a line is `Status: answered`; `closing_report` if its first line that is not blank starts `Merged into \``, `Mended in full by`, `Mended by`, `Built by`, `Closed by`, `Landed in`, `Done in`, `Fixed by`, `Closing:` or `Closed:`; `handover_unmarked` if that first line holds `handover`, `handed over` or `handing over`; else `other`. Matching ignores case. `comments.csv` types comments by the GitHub collector's own rules, which differ: join by `comment_id` to compare.

### Looking a write up on GitHub (D)

Where the GitHub collector's pages are on disk, each write is looked up in them, in a window from two seconds before the call to five seconds after its result (for a background call, to the time its task ended).

- `issue_created`: an issue made in the window with the command's title (`title and time`); or the only one made in the window when the call makes one thing (`time`); or the one whose number the result shows (`time and number in the result`).
- `pr_created`: a PR made in the window with the command's head branch, or its title, or the only one.
- `issue_comment`: a comment on that issue in the window: first one whose id the result shows, then one whose first 150 characters are the body's, then the earliest not yet taken.
- `comment_edited`: the comment of that id. `issue_closed`, `pr_closed`, `pr_merged`: whether GitHub's time for it falls in the window.
- `not found` means GitHub holds nothing that fits. The command may not have run (see `conditional`, `exit`), may have failed, or the object may have gone since.

### Inferred writes (D)

A loop over a list the command does not spell out, a shell function, and a script in another language each make writes that no line of the command shows one by one. After every command is read, each issue made, issue comment made and issue closed that GitHub holds from the run and that no row accounts for is given to a Bash call when exactly one finished foreground call, over all sessions, was running at that second and names it: the result shows the issue's number (for a comment, its id, or failing that the command or result shows its issue's number and the command speaks of comments or runs a script). Such a row has `via` = `inferred`. A row of kind `scripted` marks a command that runs `gh` from a `python3` or `node` script; it is not itself a write, and `github_match` lists what GitHub shows was made in its window.

### Writes agent-kit made itself (D)

`kit gate --merge` and `kit advance` merge PRs, close issues and comment on a PR whose gate fails; no command line shows these. They are taken from the lines read: a `merged` or `gate merged` line gives one `pr_merged` row and an `issue_closed` row for each issue after `Closed:`; a `closed` line or a `Closed #N.` line gives `issue_closed`; a `failed` or `stuck` line gives an `issue_comment` of type `gate_failure` on the PR, once per PR and round. Each is counted once per session however often the line was read. Its `time` is when the line was read, not when GitHub changed. `kit branch integration <plan> --create` gives one `branch_pushed` row; the kit pushes only if the remote has no such branch.

## `orchestrator_actions.csv`

One row per tool call that acts, or per thing found in a Bash call. Calls that only read have no row: `get_session`, `list_events`, `list_sessions`, `get_trigger`, `list_triggers` (counted per turn in `orchestrator_turns.csv`), `WrapUp`, `ReadNotifications`, `ToolSearch`, `WebSearch`, `WebFetch`, `Read`, `SubagentHandback`, `git checkout` of a branch, and its own scripts that only read (`prs.sh`, `new.sh`: counted per turn as `n_read_scripts`).

| Column | | |
|---|---|---|
| `n` | D | Row number, in transcript order. |
| `time` | M | Time of the assistant event that made the call. |
| `turn`, `woke` | D | The turn the call is in, and what woke it. |
| `actor` | M | `main`, or `subagent:<agent id>` when the event has `parent_tool_use_id`. |
| `type`, `subtype` | D | See the types below. |
| `target_session` | M | `create_session`: the id in the call's result (`{"ccr":{"id":…}}`). Other session tools: `session_id` of the input. |
| `target_issue` | D | `create_session`: the `#N` numbers in the title given; if none, those in the title the session ended with; if none, the first `sub-issue #N` or `issue #N` of the prompt. `send_message`, `archive_session`: the `#N` numbers in the target's title. kit: the first argument of `advance`, `next`, `final-pr`. GitHub writes: the number in the path. |
| `target_pr` | D | kit `gate`, `check-pr`: first argument. GitHub writes on `pulls/N`: N. |
| `target_branch` | M/D | `create_session`: `source_revision`. `pr_created`: the `head` field. Pushes and local git: the branch named. |
| `excerpt` | M | `create_session`: the prompt. `send_message`: the message. `schedule`: the message or prompt. Bash rows: the simple command. `file_edit` by Edit or Write: the new text. |
| `detail` | M/D | JSON. `create_session`: `title`, `model`, `effort`, `source_revision`, `prompt_chars` (M); `nth_session_for_issue`, `last_start_line_turn` (the latest turn before this in which a `start` line for the issue was read), and, where a `start` line counts for the row, `printed_prompt_chars`, `prompt_holds_printed` (`yes` if the prompt holds the printed text; `yes, with the skill named as a slash command` if it does after ``agent-kit's `X` skill`` is replaced by `` `/agent-kit:X` ``; empty if the text under the line was not in what the orchestrator read), `prompt_chars_more_than_printed`, `line_model`, `line_effort`, `same_model_effort` (D). `send_message`: `priority`, `message_chars`. `schedule`: `when` (`at`, `run_once_at`, `cron_expression` or `+Nm`), `delay_s` (to the fire time in the result, or `delay_minutes` × 60), `trigger_id`, `text_chars`. kit: `args`, `working` (the `--working` list), `piped`, `to_file`. GitHub writes: `method`, `path`, `title`, `base`, `state`, `body_chars`, `comment_type`, `expanded`. `file_edit`: `path`, `size`, `where` (`repo` inside `/home/user/core`, `scratch` under `/tmp`, `unresolved`, `other`). |
| `result` | M/D | The call's result. For a Bash row, the first 200 characters of the whole call's output, shared by every row of that call; for a kit row with lines read, the count of each `word` and the last `progress`; for a background call, how its task ended. |
| `github_match` | D | For a GitHub write: what the lookup found. From `session_writes.csv`. |
| `conditional` | D | As above. |
| `exit`, `exit_scope`, `background` | M/D | As above. |
| `prescribed`, `prescribed_rule`, `prescribed_certain` | D | See below. |
| `class` | | Empty, for the readers. |
| `tool_use_id` | M | The call. `node scripts/show.mjs 5gygyT --full <id>` prints it whole. |

**Types.** `create_session`, `send_message`, `archive_session`, `unarchive_session`, `interrupt_session`; `schedule` (`send_later`, `create_trigger`, `update_trigger`, `delete_trigger`, `fire_trigger`); `session_tool_other` (any other tool of the session service: `get_environment`, `update_environment`, `subscribe_pr_activity`, `unsubscribe_pr_activity`, `set_session_title`); `kit` (subtype: the command); `own_script` (a script of its own that writes or runs the kit; `detail.does` lists what); `github_write` (subtype: the kind, or `scripted`); `git_write` (`git push`); `git_local`; `file_edit` (subtype: how: `Edit`, `Write`, `>`, `>>`, `tee`, `sed -i`, `cp`, `mv`, `python3 heredoc`, `node heredoc`); `subagent`; `task_stop`; `monitor`; `skill`.

**File edits.** Every write into the checkout has a row, and so has every script (`.sh .py .mjs .cjs .js .ts`) written anywhere. Other writes under `/tmp` (message bodies, logs, notes) are counted per turn as `n_scratch_writes`.

**`prescribed`.** `script`, `skill` or `neither`, by the first rule that matches. `prescribed_certain` = `no` marks a rule that cannot tell whether the step applies to this row.

| Rule | Row | `prescribed` | certain |
|---|---|---|---|
| S1 | `create_session` for issue N, with a `start: #N` line read earlier in the same turn or in the turn before | `script` | yes |
| S3 | `create_session` for N, with a `failed` or `stuck` line for N so read | `script` | no |
| | any other `create_session` | `neither` | no: a `start` line may have been read more than a turn earlier (`last_start_line_turn`) |
| S2 | `send_message` to a session whose title names N, with a `failed`, `stuck` or `start` line for N so read | `script` | no |
| K2 | any other `send_message` | `skill` | no: step 2 of the skill names messaging a worker, and whether a message is one of its cases is not derived |
| K4 | `schedule` that sets a time | `skill` | yes |
| K4 | `schedule` that changes a check's text or state only | `skill` | no |
| K8 | `archive_session`, with a `merged`, `gate merged`, `closed` or `Closed #N.` line naming one of the session's issues read earlier | `skill` | yes |
| K8 | any other `archive_session` | `skill` | no |
| K3 | `kit advance` | `skill` | yes |
| K1 | `kit branch integration …` | `skill` | yes |
| K5 | `kit final-pr`; a `pr_created` whose base is `main` | `skill` | yes |
| K5 | `kit verify`, `kit check-pr` | `skill` | no: step 5 names them for the final PR, and whether a run is that one is not derived |
| | everything else | `neither` | yes |

The steps are those of `skills/sentinel/SKILL.md` and its `references/claude-code.md` in agent-kit.

## `orchestrator_turns.csv`

| Column | | |
|---|---|---|
| `turn`, `start`, `end`, `duration_s` | D | As "Turns". |
| `after_plan_closed` | D | `yes` when the turn started after 2026-12-27T03:21:00Z. One turn did. |
| `woke`, `woke_how`, `wake_sender`, `wake_excerpt` | D | As "What woke a turn"; the sender and words of that message. |
| `inbound_before`, `inbound_during`, `inbound_classes` | D | Messages before the turn's first assistant event and after it, and the count of each `origin_detail`. |
| `result_origin`, `is_error`, `api_calls`, `context_end` | M | From the turn's `result` event: `origin.kind`, `is_error`, `api_calls`, and the context size flatten.mjs gives it. |
| `compactions_before` | D | Compactions before the turn started: 0 to 4. |
| `compaction` | D | `during` on the turn a compaction fell in, `before` on the turn before it and `after` on the turn after it. |
| `compaction_pre_tokens`, `compaction_post_tokens` | M | Of the compaction in the turn. |
| `tool_calls`, `subagent_tool_calls`, `n_bash` | D | Tool calls by the session's own thread, by its subagents, and Bash calls by either. |
| `n_<type>` | D | Rows of that type in `orchestrator_actions.csv` for the turn. |
| `n_get_session`, `n_list_events`, `n_list_sessions`, `n_trigger_reads` | D | Calls of those tools: they have no row of their own. |
| `n_scratch_writes`, `n_read_scripts` | D | As above. |
| `wrapup_ask`, `wrapup_blocked` | M | The `ask` and `blocked` inputs of the turn's `WrapUp` call, if any. |
| `closing_excerpt`, `closing_chars` | M | The closing text. |
| `unfinished` | D | `yes` for a turn with no `result`. None. |

## `orchestrator_kit_lines.csv`

| Column | | |
|---|---|---|
| `time`, `turn`, `tool_use_id` | M | When the result holding the line was read, and by which call. |
| `word`, `issue`, `pr`, `closed_issues`, `job`, `model`, `effort`, `line`, `under_chars` | D | As "Lines agent-kit prints". |
| `source` | D | `direct`: the call ran the kit and printed its output. `log_file`: the call read a file an earlier kit command wrote to. `background_output`: it read the output of a background task that ran the kit. `unlinked`: no kit command could be tied to it. |
| `action_n` | D | The `n` of the kit row the line belongs to. |
| `seen_before` | D | How many times the same line of the same command had already been read. |
| `mid_line` | D | `yes` when the line follows other text on its line. Kept only in a call that ran the kit. |

## `messages.csv`

| Column | | |
|---|---|---|
| `session_id`, `short`, `role` | M | The receiving session; `orchestrator` or `child`. |
| `time` | M | The event's time. |
| `turn`, `arrived` | D | The turn it belongs to; `woke` (the turn's first message), `before_first_call`, `during`, or `during_woke_next` (queued during this turn and first read by the next). |
| `origin`, `origin_detail`, `channel` | D/M | As "How each origin is detected"; `channel` is the event kind and the field that marked it. |
| `sender_session`, `sender_role`, `sender_how` | M | The session named in the frame; for a starting prompt, the session's `parent_session_id`. |
| `sent_tool_use_id`, `sent_at`, `delivery_s` | D | The `send_message` call it came from: same sender, same receiver, same words (white space and case aside, or the same first 300 characters), made at most an hour before; the nearest call not already matched. |
| `queued_at` | M | `queued_at` of the notification. |
| `platform`, `text_not_typed` | M | `client_platform`, and `yes` where the event says the text was not typed. |
| `length`, `excerpt` | M | Of the words, without the frame for a cross-session message. |

## `sent_messages.csv`

Every `send_message` call. `to_session` is the id given, or the session's parent where the call says `@parent` (`to_as_written`). `arrived_at`, `arrived_turn` and `arrived_how` come from the match above; `arrived_how` says why when there is none.

## `owner_messages.csv`

Rows of `messages.csv` with `origin_detail` = `owner` (`kind` = `message`) or `owner_interrupt` (`interrupt`).

| Column | | |
|---|---|---|
| `arrived` | D | `during a turn` when a turn of that session was running, else `between turns`. |
| `previous_turn`, `previous_turn_end`, `previous_closing_excerpt` | D/M | The last turn of that session that ended before the message, and its closing text. |
| `since_previous_turn_s` | D | From that turn's end to the message. |
| `previous_asked` | M | `yes` when that turn's `WrapUp` call had an `ask`. |
| `class` | | Empty, for the readers. |

## `worker_questions.csv`

One row per turn of a child session with at least one signal in `signals`:

| Signal | | Rule |
|---|---|---|
| `wrapup_ask`, `wrapup_blocked` | M | The turn's `WrapUp` call has an `ask`, or `blocked` true. |
| `closing_question` | D | One of the last three lines of the closing text that are not blank ends with `?`, after closing quotes, brackets and emphasis marks are dropped. |
| `closing_wait` | D | The closing text matches the pattern `Q2` in `actions-messages.mjs`: waiting for or on the owner, the orchestrator, an answer, a decision or a word; needing or awaiting one; `let me know if|whether|which|how|what`; `please confirm|decide|advise|choose`; `should I`; `do you want`; `would you like`; `which would|do|should you|I`; `until the owner|you|the orchestrator decides|answers|says|confirms`; `blocked on|by|until` the owner, the orchestrator, an answer or a decision. `matched_words` shows what matched. |
| `platform_open_ask` | M/D | The session's saved record has `external_metadata.open_ask.asked_at`, and that time falls in this turn, or this is the last turn that ended before it. |
| `platform_need_input` | M | The session's saved record has `post_turn_summary.status_category` = `need_input`. It describes the session as it was left, so it is put on its last finished turn. |

The answer is the first message into the session after the turn ended that the owner typed or a session sent (`answer_time`, `answer_from`, `answer_sender`, `answer_delay_s`, `answer_excerpt`). `next_inbound` and its delay are the first message of any kind but skill text, hook feedback or a compaction summary. `messages_sent_in_turn`, `sent_to` and `last_sent_excerpt` are the turn's own `send_message` calls. `platform_status` and `platform_needs_action` are from the saved record, on the last turn only. `class` is empty.

## `session_writes.csv`

| Column | | |
|---|---|---|
| `n` | D | Row number, by time. |
| `session_id`, `short`, `role`, `time`, `turn`, `actor`, `tool_use_id` | M/D | The call. For a kit line, `time` is when the line was read. |
| `kind` | D | As "Reading a shell command", or `pr_merged`, `issue_closed`, `issue_comment` from a kit line, or `scripted`. |
| `target_kind`, `target` | D | `issue`, `pr`, `branch`, `comment`, `run`; the number or branch. For a creation, the number made. |
| `target_from` | D | `command`; `result` (the number the result shows, for a creation); `github` or `result; GitHub agrees`; `push output` (the name after `->` in what `git push` printed); `last checkout seen in the session` (a bare `git push` or `HEAD`, named by the last `checkout`, `switch` or `kit branch … --create` the session ran); empty when unknown. |
| `target_branch` | M | The head branch of a PR made. |
| `repo_other` | M | The repository, when the path names one other than `bardic-inspiration/core`. |
| `via` | D | `gh api`, `git push`, either `in <script>`, `kit (<word> line)`, `kit branch --create`, `inferred`, `python3 runs gh`. |
| `comment_type`, `comment_type_from`, `body_chars`, `comment_id` | D | The type by the rule above, from the body in the command or, failing that, the body GitHub holds. |
| `github_match`, `github_time` | D | As "Looking a write up on GitHub". |
| `expanded`, `conditional`, `forced`, `exit`, `exit_scope`, `background` | D | As above. `exit` = `denied` means the call never ran. |
| `error_line` | D | The first line of the call's result that starts `gh:`, `error:`, `error parsing`, `fatal:`, `remote: error:`, or holds `(HTTP nnn)`, `[rejected]` or `GHnnn:`. It is the call's, not always this write's. |
| `excerpt` | M | The simple command, or the kit line. |
| `write_index` | D | Position among the writes found in the call; `orchestrator_actions.csv` joins on it. |

## `command_failures.csv`

| `kind` | Rule |
|---|---|
| `kit` | An agent-kit command, by any session, with one or more of: a non-zero exit where the kit is the call's only command or its last and not piped (`exit_is_kits` = `yes`); a line in its output whose `word` is `failed`, `stuck`, `error`, `gate failing checks`, `gate waiting`, `gate conflicts`, `gate check failed`, `gate pushed during`, `gate closed`, `gate draft`, `gate person merges`, `pr problems`, `verify failed`, `usage`, `unknown command` or `kit error`; such a line read back later from the file or the background output the command wrote to; a background task that ended as `failed`. `evidence` says which. `words` lists the words; `error_line` is the first such line, or the first line of output after a non-zero exit. A `failed` line reports a PR that did not pass its gate, and `usage` is also what `kit --help` prints: the readers decide what counts. |
| `kit_denied` | A call holding a kit command that was denied. |
| `permission_denied` | A `system` event with subtype `permission_denied`. `command` is the first two words that are not flags of the call's first command that is not `cd` or an assignment; `error_line` is the event's `decision_reason` or `message`. |

`command_failures_summary.csv` counts, by command, how often it ran (`runs`, for kit commands), how often it has a row here, by whom, with which exit and which words.

## `idle.csv`

One row per child session.

| Column | | |
|---|---|---|
| `issue` | D | The first issue of its `create_session` row. |
| `last_event` | M | Time of its last event of any kind. |
| `last_turn_end` | M | Time of its last `result`. |
| `idle_from` | D | `last_turn_end`, or `last_event` when the last turn has no end. |
| `ended`, `ended_signals` | D | The first that holds: `failing` (the last turn's `result` has `is_error`, or the last turn has no end, or the saved record's status is `failed`); `handing over` (a `handover` or `handover_unmarked` comment by the session in its last turn, or its closing text matches `hand(ed\|ing\|s)? (it\|this\|the work)? over` or `handover`); `asking` (the last turn has a row in `worker_questions.csv`); else `done`. `ended_signals` lists every signal that held, not only the first. |
| `platform_status` | M | `post_turn_summary.status_category` of the saved record. |
| `message_at`, `archive_at`, `working_dropped_at`, `next_session_at` and their `_delay_s` | D | The orchestrator's first action after `idle_from` that names the session: a `send_message` to it; an `archive_session` of it; the first `kit advance` whose `--working` list leaves its issue out, when an earlier list held it; a `create_session` for the same issue. Delays are from `idle_from`. |
| `first_action`, `first_action_at`, `first_action_delay_s` | D | The earliest of the four. |
| `archived_before_idle_at` | D | An archive of it at or before `idle_from`: the session wrote events after it was archived, or was archived mid-turn. |
| `working_listed_times`, `working_last_listed_at` | D | How many `--working` lists held its issue, and the last. |
| `looked_at`, `looked_delay_s`, `looks_after_idle` | D | The orchestrator's `get_session` and `list_events` calls on it after `idle_from`. |

## Cross-checks

`actions_crosscheck.csv` holds these, as of the last run:

| Check | Found / expected | What is missing |
|---|---|---|
| Each child session in the index has one `create_session` row | 185 / 185 | |
| Each orchestrator `send_message` matches a received message | 244 / 244 | |
| Each child `send_message` matches a received message | 310 / 313 | One went to a session outside the index; two were refused (`Cannot send events to inactive session`). |
| Each received cross-session message matches a call | 554 / 564 | Ten came from `session_01A6r7rGqHZfNRGaeeRCLUAV`, which is not in the index, at 2026-12-24T21:12Z: one to the orchestrator and nine to children. |
| Issue comments in `comments.csv` made during the run have a write row | 212 / 212 | |
| `issue_comment` rows found on GitHub | 212 / 267 | 54 are runs of `closebatch.sh` over PRs that another run of it had commented on, and one sits inside an `if`. |
| Issues in `tasks.csv` made during the run have a write row | 102 / 105 | #353 and #367, made at 2026-12-25T23:15Z and 2026-12-26T00:00Z while the orchestrator ran a script that files issues: the rule for inferred writes places neither, because two calls running then show 353 and none shows 367. #472, made at 2026-12-27T03:26Z, when no Bash call of any session was running. |
| Issues closed during the run have a write row | 165 / 166 | #182, which closed when the final PR merged. |
| PRs in `prs.csv` opened during the run have a write row | 115 / 116 | #468, opened by Dependabot. |
| PRs merged during the run have a write row | 78 / 79 | #471 into `main`, merged on GitHub by a person. |
| Orchestrator turns agree with `turns.csv` | 333 / 333 | |
| Row counts equal the per-turn counts | all | |

`actions-spot.mjs` checked ten rows of each of ten tables, spread evenly, against the transcript through `show.mjs`: the call is at the row's time, the words, target, kit line, error line or closing text are where the row says, and nothing follows a session's `last_event`. All 100 checked, and so did 40 rows of each.

## What could not be read or parsed

- **Writes from scripts in another language.** Twelve commands run `gh` from `python3` (three by the orchestrator, nine by children). Their writes appear only as `inferred` rows, where the rule could place them: 50 issues, 41 comments and 22 closes were placed this way, over loops and functions as well as scripts. Sub-issue links, dependencies and edits made inside such scripts have no row, because the GitHub pages on disk do not time them.
- **Targets held in a shell variable** set by `$(…)` or a loop over an unknown list stay empty unless GitHub's record or the result fills them. 20 `git push` rows have no branch.
- **Background commands.** 146 write rows are in calls that went to the background; their exit status is not in the transcript, and their window for the GitHub lookup runs to the task's end.
- **Repeated and conditional commands.** A row says a command was written, not that it took effect. `github_match`, `conditional` and `exit` are what tell: 14 `pr_created` and 3 `issue_created` rows are in calls that were denied, and 54 `pr_closed` rows name PRs GitHub closed at another time.
- **Not looked up on GitHub:** pushes, branch deletions, PR and issue edits, sub-issue links, dependencies and CI reruns. Their rows rest on the command and its exit alone.
- **Lines of kit output the orchestrator filtered out.** It often read a log through `grep -v '^  |'`, so the prompt printed under 32 of the 75 `start` lines that S1 uses was never in its transcript, and `prompt_holds_printed` is empty for those.
- **The kit changed during the run.** The shapes above match every line seen, but `start` and `ready` lines carry different fields in different copies (`(build; sonnet, medium)` and `(build; lane 5e; sonnet, medium, next-subissue)`).
- **One session outside the index** sent ten messages into the build. Its transcript is not on disk, so nothing here says what it did.
- **The owner's actions on GitHub itself** (merging #471, anything typed there) are in no transcript.
