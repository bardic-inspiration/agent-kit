# The ledger

Tables about the build of plan #182 in `bardic-inspiration/core`, made by the scripts in [`../scripts/`](../scripts/). Each half says below what its tables hold, where each column comes from and what it could not read.

<!-- github half: begin -->
## The GitHub and git half

What GitHub and git hold about the build of plan [#182](https://github.com/bardic-inspiration/core/issues/182) in `bardic-inspiration/core`, as tables. Nothing here judges quality, cause or blame.

| File | Rows | One row is |
|---|---|---|
| [`prs.csv`](prs.csv) | 116 | a PR created in the window |
| [`tasks.csv`](tasks.csv) | 176 | the plan, a sub-issue of it, or an issue created in the window |
| [`commits.csv`](commits.csv) | 78 | a commit on the first-parent line of the integration branch |
| [`merges.csv`](merges.csv) | 270 | a merge commit on any of the build's branches, replayed |
| [`checks.csv`](checks.csv) | 521 | one attempt of a workflow run |
| [`comments.csv`](comments.csv) | 214 | an issue comment, review comment or review |
| [`timeline.csv`](timeline.csv) | 3,826 | a timeline event of a PR or task |
| [`branches.csv`](branches.csv) | 144 | a branch that exists now, was a PR's head, or is in the push log |
| [`faults.csv`](faults.csv) | 176 | an issue created in the window, with six columns left empty for the reviewers |
| [`flow.json`](flow.json) | | the plan's flow, as filed and as it stands |
| [`versions.csv`](versions.csv) | 55 | a commit or a line of configuration that says which code ran |
| [`recount.csv`](recount.csv) | 18 | a figure of the brief's table, counted again |
| [`crosschecks.csv`](crosschecks.csv) | 107 | a check of these tables, or a row compared with a fresh call |

### How they are made

```sh
cd reports/2026-12-27-core-v3-build/scripts
export LEDGER_GH_RAW=<a folder outside the repo> CORE_DIR=<a full clone of core>
node gh-fetch.mjs              # fills the cache: 2,731 calls the first time, none after
node gh-tables.mjs             # writes the tables from the cache and the clone
node gh-crosscheck.mjs [--spot]  # writes crosschecks.csv; --spot makes about 110 fresh calls
```

- **GitHub** is read through `gh api`, REST only, one page of 100 at a time until a short page. `gh-lib.mjs` keeps every response under `LEDGER_GH_RAW` with an index (`_index.jsonl`: path, file, status, time), so a rerun makes no calls. Issue, PR and comment bodies are there, whole; the tables hold 200 characters at most.
- **The cache was filled 2026-12-27T08:32:29Z to 08:35:08Z.** Every "now" in these tables is that moment. The plan closed at 2026-12-27T03:21:41Z, so a little in the tables is from after it: issues #472 and #473, one comment on #468 and three workflow runs.
- **git** is read from the clone of core. It has to be a full clone (`git fetch --unshallow origin`); `gh-fetch.mjs` adds `refs/pull/*/head`. Every commit the push log names was in the clone.
- **The kit's own code decides what the kit decides.** `kind` comes from `scripts/lib/policy.mjs`, `closes` from `scripts/lib/description.mjs`, the flow block from `scripts/lib/flow.mjs`, each imported from the kit at `87c303c`. The policy is core's at `af177c6`.
- **The window** starts at 2026-12-24T20:00:00Z. The plan was created at 20:07:27Z and the orchestrator's session started at 20:39:32Z.

Times are UTC, as `2026-12-24T20:07:27Z`. A cell that holds several values separates them with spaces, or with `; ` where a value has spaces in it. An empty cell means the value doesn't apply or could not be determined; nothing is guessed. **M** marks a column copied from one field of the API or of git, **D** one the script computes; the rule for each D is beside it.

### prs.csv

Every PR created in the window: 114 into the integration branch, #471 into `main`, and one Dependabot PR into `main`.

| Column | | Source, or rule |
|---|---|---|
| `number` `title` `head_ref` `base_ref` `draft` `state` `merged` `created_at` `merged_at` `closed_at` `head_sha` `commits` `additions` `deletions` `changed_files` | M | `pulls/{n}` |
| `merge_commit` | M | `merge_commit_sha`, kept only when the PR merged: on an unmerged PR GitHub puts a test merge there |
| `mergeable_state` | M | `pulls/{n}`, as GitHub worked it out when the cache was filled, not when the PR closed |
| `body_length` | D | characters in the description |
| `closes` | D | the issues the description closes, by the kit's reader (`closedIssues`) |
| `part_of` | D | each `#N` after "Part of", outside code: `/\bpart of:?\s+#(\d+)/gi` |
| `kind` | D | `classify(policy, {head, base, title})`, the call `kit classify` makes. Paths don't decide a kind. |
| `is_batch` | D | the head branch's name holds "batch", or `carried_prs` has two or more |
| `carried_prs` | D | closed PRs whose `carried_by_pr` is this one, by a commit and not only by words |
| `carried_branches_without_pr` | D | branches that never had a PR whose last pushed commit is among this PR's commits |
| `first_green_at` `first_green_sha` `first_green_checks` | D | **First green.** For each commit that was the PR's head, from when it became the head until the next push or the close: the earliest moment at which, for every workflow with a run on that commit created by then and before the PR closed, every job of that workflow's latest run (latest attempt begun by then) had finished with `success`, `skipped` or `neutral`, at least one with `success`. The time is a job's `completed_at`; the checks are the jobs that succeeded. Empty when there was no such moment. It counts every job, not only the policy's two required checks. |
| `workflow_runs` | D | runs joined to the PR (see `checks.csv`, `pr`) |
| `failed_workflow_runs` `cancelled_workflow_runs` | D | attempts of those runs that concluded `failure`, `timed_out` or `startup_failure`; or `cancelled` |
| `check_runs` `failed_check_runs` `cancelled_check_runs` | D | jobs of those runs, every attempt, and those that concluded the same ways. A job is a check run: the ids are the same. |
| `failed_checks` | D | the failed jobs by name, as `name xN` |
| `gate_failed_comments` | D | comments on the PR typed `gate output`, subtype `gate failed` |
| `integration_merges` | D | merge commits among the PR's own commits that merged the integration branch (see `merges.csv`). A PR's own commits are those its head reaches and its base did not when it merged or closed, so a branch that merged another branch counts that branch's merges too. |
| `integration_merges_first_here` | D | of those, the ones first pushed to this PR's head branch |
| `integration_merges_conflicted` | D | of `integration_merges`, those whose replay conflicts |
| `other_merges` `other_merges_conflicted` | D | the same for merge commits that did not merge the integration branch |
| `branch_created_at` | M | the `branch_creation` entry of the head branch in `activity` |
| `pushes_before_open` `pushes_after_open` | D | `push`, `force_push` and `pr_merge` entries on the head branch, from its creation to the PR's creation, and from then to its close. For #471 the 78 before are the PRs merged into its head. |
| `force_pushes` | D | `force_push` entries after opening, or `head_ref_force_pushed` events, whichever is more |
| `carried_by_pr` `carried_by_evidence` `carried_by_detail` | D | **What carried a closed, unmerged PR in.** Evidence, strongest first: `head commit` (a merged PR's own commits hold this PR's head commit), `earlier head commit` (they hold a commit that was its head before), `patches` (its one-parent commits reappear by `git patch-id --stable`), `comment` (a comment on it names a merged PR), `description` (a merged PR's description names it). The PR with the strongest evidence is `carried_by_pr`, the first to merge among equals; `carried_by_evidence` lists every kind that PR has, and `carried_by_detail` every candidate. Commits two PRs merely share are not evidence, because step branches merged one another. |

### tasks.csv

The plan, its 100 sub-issues, and every issue created in the window: 176.

| Column | | Source, or rule |
|---|---|---|
| `number` `title` `labels` `state` `state_reason` `created_at` `closed_at` `comments` | M | `issues?state=all` |
| `in_plan` | M | it is in `issues/182/sub_issues` |
| `parent` | M | `issues/{n}/parent`; empty where GitHub answers 404 |
| `linked_to_plan_at` | M | its last `parent_issue_added` event naming #182 |
| `planned_or_added` | D | `plan` for #182. A sub-issue is `planned` if linked before the orchestrator started, else `added`. Any other issue created after the orchestrator started is `added`. |
| `says_part_of_plan` | D | the body holds "Part of #182" |
| `blocked_by` `blocking` | M | `issues/{n}/dependencies/blocked_by` and `/blocking`, as they stand |
| `blocked_by_ever` `blocked_by_removed` `last_blocker_added_at` | M | `blocked_by_added` and `blocked_by_removed` events |
| `last_blocker_closed_at` | D | the latest `closed_at` among `blocked_by`; empty with no blocker or an open one |
| `closing_prs` `part_of_prs` | D | PRs of the window whose `closes` or `part_of` holds this issue, #471 included |
| `mentioning_prs` | M | PRs in its `cross-referenced` events |
| `first_pr_opened_at` | D | the earliest `created_at` among `closing_prs` and `part_of_prs`. #471 is left out except for the plan itself, since it closes every task at once. |
| `last_pr_merged_at` | D | the latest `merged_at` among the same PRs |
| `landed_in_prs` `last_pr_landed_at` | D | the merged PRs among them; the carrier of an unmerged one, where a commit is the evidence; and a merged PR named in the first line of a comment on the issue that begins "Merged into ... as part of batch", "Mended in full by" or "Landed with". The time is the latest `merged_at`. |
| `body_length` `excerpt` | D | characters in the body; its first 200 with white space collapsed |
| `stated_source` | D | see `faults.csv` |

### commits.csv

`git log --first-parent d4e823b..af177c6^2`: the integration branch from where it left `main` to its last commit, oldest first.

| Column | | Source, or rule |
|---|---|---|
| `sha` `authored_at` `committed_at` `author` `subject` `parents` `files` `insertions` `deletions` | M | git; the last three from `--shortstat` against the first parent |
| `position` | D | 1 for the first commit after the fork |
| `is_merge` | D | more than one parent |
| `pr` | D | the merged PR whose `merge_commit_sha` is this commit |
| `pr_in_subject` | D | the `(#N)` that ends the subject |
| `landed_at` `landed_by` `landed_with` | M/D | the `activity` entry on the integration branch whose `before..after` holds the commit: its time, its type, and how many commits it brought |
| `branches_named` | D | names of known branches found in the subject |

Every commit is the squash of one PR, so no commit is unaccounted for and `branches_named` names nothing that lacks a PR. Branches without a PR show in `merges.csv` and `branches.csv`.

### merges.csv

Every merge commit reachable from a PR's head, from the last commit pushed to any branch, or from `af177c6`, and not from the fork point. This table was not asked for; `prs.csv` counts from it.

| Column | | Source, or rule |
|---|---|---|
| `sha` `authored_at` `committed_at` `subject` `parents` | M | git |
| `merges_integration` `integration_commit` `integration_position` | D | a parent is on the integration line and is not an ancestor of the other parent. That parent, and its `position` in `commits.csv`. |
| `branches_named` | D | names of known branches found in the subject |
| `replay` `conflict_files` `conflict_where` | D | `git merge-tree --write-tree` of the two parents: `clean`, or `conflict` with the number of files git could not merge and their top folders (two levels under `data/` and `rulesets/`) |
| `same_as_replay` | D | for a clean replay, whether the commit's tree is the tree the replay gives |
| `in_prs` | D | PRs whose own commits hold it |
| `first_pushed_to` `first_pushed_at` | D | the first `activity` entry whose `before..after` holds it: that branch, and the time |
| `is_final_merge` | D | it is `af177c6` |

### checks.csv

Every workflow run created in the window (516), one row per attempt.

| Column | | Source, or rule |
|---|---|---|
| `run_id` `workflow` `event` `head_branch` `head_sha` `attempts` `created_at` | M | `actions/runs?created=<day>`, a day at a time; `attempts` is `run_attempt` |
| `attempt` `status` `conclusion` `started_at` `updated_at` | M | the run for its latest attempt, `actions/runs/{id}/attempts/{k}` for earlier ones |
| `pr` | D | `pull_requests` where the run has exactly one (4 runs). Otherwise the PR with the same head branch that was open when a `pull_request` run was created, from 10 seconds before it opened to 30 minutes after it closed. All 512 such runs join to exactly one PR; 4 runs on `main` have none. |
| `jobs` `failed_jobs` `failed_steps` `cancelled_jobs` `jobs_started_at` `jobs_completed_at` | D | from `actions/runs/{id}/jobs?filter=all`, the jobs of that attempt: how many, the names of those that concluded `failure`, `timed_out` or `startup_failure`, their failed steps as `job > step`, the cancelled ones, and the first start and last finish |

### comments.csv

213 issue comments (`issues/comments?since=`), no review comments (`pulls/comments?since=` is empty) and one review (`pulls/{n}/reviews`).

| Column | | Source, or rule |
|---|---|---|
| `id` `author` `author_association` `created_at` `updated_at` `url` `review_state` | M | the comment or review |
| `kind` | D | which of the three lists it came from |
| `on` `number` | D | from `issue_url`; `pr` if that number is a PR |
| `length` `excerpt` | D | characters in the body; its first 200 with white space collapsed |
| `status_line` `verdict_line` | D | the last line that is `Status: answered` or `Status: handed over`, and the last that is `Verdict: pass` or `Verdict: fix`: the lines `kit advance` reads |
| `gate_commit` `gate_round` | D | from `<!-- kit gate <sha> -->` and "round N of M" |
| `type` | D | below |
| `subtype` | D | below |

`type` is the first of these that matches. "Start" is the first 200 characters after any leading HTML comment.

| Type | Matches when |
|---|---|
| `gate output` | the body holds `<!-- kit gate` or `` `kit gate` failed `` or `` `kit gate` passed `` |
| `review report` | the body has a `Verdict:` line; or the start matches `/^\W*(?:Review of\b\|A second look\b)/i` or `/\bReview of [^\n]{0,80}: final report/i` |
| `handover` | the body has a `Status: handed over` line; or the start matches `/^\W*(?:Handover\b\|Handing over\b\|(?:An? )?(?:addition\|addendum) to (?:\[)?the handover\b)/i` |
| `session report` | the body has a `Status: answered` line; or the start matches `/^\W*(?:Branch:\|Finished\b\|Done\b\|Built\b\|Settled\b\|Mended\b\|Merged into\b\|Landed with\b\|After #\d+\|The gate is\b\|#\d+(?:,? (?:and )?#\d+)* (?:is\|are) (?:built\|mended\|done\|finished)\b)/i` |
| `other` | none of them |

`subtype` is the first of these that matches the start, or the body for the two that are a whole line: `gate failed`, `gate passed`, `answer` (a `Status: answered` line), `carried note` (starts "Merged into ... as part of batch", "Mended in full by" or "Landed with"), `owner decision` ("the owner decided", "the owner's decision" and the like), `note from another task` (starts "From #N", "Hooks needed", "For the", "What the review found", "#N puts" and the like), `split`, `addition to a handover`. The exact patterns are `TYPE_RULES` and `SUBTYPE_RULES` in `gh-tables.mjs`.

These rules read how a comment begins, so a comment typed `other` may still be a report, and the counts by type are only as good as the patterns.

### timeline.csv

Events from `issues/{n}/timeline` for each PR and each task. `committed` (4,563) and `commented` (212) events are left out: `prs.csv`, `merges.csv` and `comments.csv` hold them.

| Column | | Source, or rule |
|---|---|---|
| `number` `event` `at` `actor` `commit` | M | the event; `at` is `created_at`, or `submitted_at` for a review |
| `on` | D | `pr` or `issue` |
| `other_number` `other_is_pr` | M | the issue the event names: `sub_issue`, `parent_issue`, `blocked_by`, `blocking`, or the source of a cross-reference |
| `detail` | M | a label's name, or a rename as `from -> to` |
| `state_reason` | M | of a `closed` event; for `reviewed`, the review's state |

### branches.csv

Every branch `git ls-remote --heads` shows now (64), every head branch of a PR, and every branch in the window's `activity`.

| Column | | Source, or rule |
|---|---|---|
| `exists_now` `tip_now` | M | `git ls-remote --heads origin`, kept in the raw folder as `ls-remote-heads.txt` |
| `had_pr` `prs` | D | PRs of any date whose head is this branch |
| `in_window_activity` `created_at` `created_at_commit` `pushes` `force_pushes` `pr_merges_into_it` `first_push_at` `last_push_at` `deleted_at` | M/D | counted from the branch's `activity` entries by type |
| `created_at_integration_position` | D | the `position` in `commits.csv` of the commit it was created at, when that commit is on the line |
| `last_commit` | D | the last commit `activity` shows on it, else `tip_now` |
| `carried_by` `carried_how` | D | for a branch that never had a PR: the merged PR whose own commits hold the last commit pushed to it, or failing that an earlier push, and which |
| `commits_in_no_merged_pr` `of_them_not_merges` `of_them_patches_in_a_merged_pr` | D | for the same branches: commits its last push reaches, the integration branch's last commit does not, and no merged PR counts as its own; how many have one parent; how many of those reappear in a merged PR by patch id |
| `merge_subjects_naming_it` | D | merge commits and line commits whose subject holds the branch's name |

### faults.csv

One row per issue created in the window. `is_defect`, `severity`, `introduced_by_pr`, `found_by`, `should_have_found` and `fix_cost` are empty: the reviewers fill them.

| Column | | Source, or rule |
|---|---|---|
| `number` `title` `labels` `created_at` `state` | M | the issue |
| `stated_source` | D | where the body says the issue came from: up to four whole matches of the patterns below, each running to the end of its sentence (220 characters at most), joined with ` \| `. A match inside another is dropped. 95 of 176 bodies match. |
| `stated_source_refs` | D | the `#N` and comment links inside those matches |

The patterns, `SOURCE_PATTERNS` in `gh-tables.mjs`: a sentence from "Found", "Surfaced", "Noticed", "Reported", "Raised" or "Discovered"; "Seen while/by/in/during"; "Split from #N"; "Named in #N"; "Replaces #N"; "The owner decided", "The owner's decision", "Decided by the owner"; "finding(s) N", "call(s) N"; a link whose text begins "the review", "the second handover" or "the final report"; "As #N", "From #N"; "#N left/leaves/began/built/found/puts/specified/adds"; "reported/found/left/listed/recorded on/in/by #N"; and "while building/working on/auditing/mending/checking/reviewing/gathering/finishing". A body that states its source in other words has an empty cell.

### flow.json

| Key | | Source, or rule |
|---|---|---|
| `as_it_stands.nodes` | M/D | the 100 sub-issues. `type`, `lane` and the `*_named` fields are from the `json flow` block in #182's body as it stands; `model`, `effort` and `skill` add the kit's default for the type where the block names none. |
| `as_it_stands.edges` | M | each sub-issue's "blocked by" links, with the time of the `blocked_by_added` event |
| `as_filed` | D | the sub-issues linked and the edges made before the orchestrator started, rebuilt from `sub_issue_added` and `blocked_by_added` events. Lane, model and effort are today's block's. |
| `changes_after_the_orchestrator_started` | D | nodes and edges added or removed from then on, by the same events |
| `mismatches` | D | sub-issues the block lacks, and sessions in the block that aren't sub-issues: none of either |
| `kit_flow_output` | M | what `kit flow 182` printed, run once at the kit's `87c303c` |

As filed: 70 nodes, 92 edges, 7 lanes. As it stands: 100 nodes, 246 edges, 22 lanes. After the orchestrator started: 30 nodes and 156 edges added, 2 edges removed.

### versions.csv

| Rows | | Source, or rule |
|---|---|---|
| core: the final commit, `main` before it, the integration branch's last commit | M | git: `af177c6`, its first and second parents |
| agent-kit: each commit `main` holds from 2026-12-23 (46) | M | `commits?sha=main&since=`. `merged_to_main_at` is the `merged_at` of the PR that brought it (`pulls`, `pulls/{n}/commits`), and `detail` the first commit of `main`'s first-parent line that holds it. |
| core: `.agents/kit.json` at the fork and at the end of the line | M | git. No commit on the line changed the file. |
| core: workflows that run the kit, and changes to `.github/workflows` on the line | M | `git grep` and `git log`. Core's workflows call the kit's at `@main`, so each CI run used the kit's `main` of that moment. |

### recount.csv

The table in the brief's "The build" section, beside the same figures now. `rule` gives each count's definition and `kind` whether it is measured or derived.

| What | Dec 26 | Now |
|---|---|---|
| PRs opened into the integration branch | 113 | 114 |
| Merged | 77 | 78 |
| Closed unmerged | 36 | 36 |
| of them spikes | 8 | 8 |
| of them others | 28 | 28 |
| of those, with their head commit in a merged PR | | 28 |
| Still open | | 0 |
| Batch PRs (`is_batch`) | | 4 |
| Issues filed after the run began | 102 | 105 |
| of them still open | 7 | 10 |
| filed before the plan closed | | 103 |
| of those, still open | | 8 |
| Sub-issues of the plan | | 100 |
| of them linked before the orchestrator started | | 70 |
| Commits on the integration branch's first-parent line | | 78 |
| PRs in the repository, all time | 223 | 225 |
| Sessions the orchestrator started; the orchestrator | more than 150; one session | not in this half |

### Cross-checks

`gh-crosscheck.mjs` writes each as a row of `crosschecks.csv`. **41 checks agree and none differs.**

Counts that must agree:

- 78 merged PRs into the integration branch, 78 commits on its line. Each commit is one PR's merge commit, has one parent, names that PR in its subject, and arrived alone by a PR merge. No push went straight to the branch.
- 80 PR merges in the push log, 80 PRs merged in the window: the 78, #471, and #179, which was created before the window and merged into `main` before the orchestrator started.
- Each PR's commits counted in git equal the API's count, and the last head in the push log equals the API's, for all 116.
- All 512 runs started by a PR event join to one PR. All 852 check runs on the 932 commits asked about are jobs of the listed runs, and the other way round.
- Comments per issue and PR equal each one's `comments` count (292 items). 213 comments equal 212 `commented` events plus one comment on an issue from before the window.
- 100 sub-issues, 100 tasks in the plan, 100 `sub_issue_added` events, 100 with #182 as parent.
- 246 "blocked by" links, 246 read from the other end, and 248 added less 2 removed on the timelines. `flow.json` holds all of them.
- 64 branches exist now, as `git ls-remote` shows.
- All 128 issues that a merged step PR says it closes are closed, none more than two minutes after the PR merged.
- 164 issues closed as completed, other than the plan: 153 landed in a merged PR (130 by a description, 23 only by a carrier or a closing note) and 11 are named by no merged PR (#183 to #192 and #232). One closed as not planned (#265).

Times: no PR, commit, merge, check, comment, timeline event or task has a time before one that must precede it, and each branch's pushes run in order, each starting where the last ended. Rows that are possible and that a reader may want are marked `listed`: 18 PRs closed unmerged that were never green, 4 PRs with no workflow run (#262, #389, #394, #395, all `dirty`), 1 task whose PR opened before the issue was created (#276), 6 tasks whose first PR opened before their last blocker closed, and 5 closed before it did.

Rows against the API: `--spot` draws five rows of each table at random (seed 20261227) and compares them with calls made then, not with the cache. **57 rows, all the same.** By hand besides: the nine runs of #345 and its first green; #413's head commit among #419's commits and the comment that says so; no check run on the heads of the four PRs without a run; no commit status on any of the 116 PR heads; one merge replayed with `git merge-tree`.

### What could not be read or joined

- **The plan's flow block as filed.** REST gives no history of an issue's body. `as_filed` has the nodes and edges of that moment, from events, but today's lanes, models and efforts.
- **Which PR or commit closed an issue.** No `closed` event carries a commit or a PR. `closing_prs` and `landed_in_prs` are read from descriptions, commits and comments.
- **Which PR a workflow run belongs to.** `pull_requests` is filled on 4 of 516 runs; the rest are joined by branch and time.
- **Which session did what.** Every push, comment and event in the window is by one account, or by Dependabot. GitHub does not say which session acted.
- **How a conflict was resolved, or how long that took.** A replay says only that git could not merge the two parents by itself, and in which files. A rebase leaves no merge commit; the log shows no force push.
- **A PR's commits past 250.** The API stops there, so git counts them. The counts agree for every PR.
- **Job logs.** Only the names of failed jobs and steps are read.
- **`mergeable_state` when a PR closed.** GitHub gives only its present answer.
- **What the Dec 26 figures counted.** They are copied from the brief; the script can't say which PRs or issues were in them.
- **The two rows of the brief's table about sessions.** They are in the sessions half.
<!-- github half: end -->
