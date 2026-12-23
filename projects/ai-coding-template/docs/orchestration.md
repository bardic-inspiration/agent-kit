# Orchestration

An orchestrator is a scheduled or on-demand agent session that works the queue
by spawning one worker session per issue. It follows rules and interprets
nothing. Its workers do what any session does: read the issue and the spec,
decide, build, and open the PR ([`AGENTS.md`](../AGENTS.md) "Working loop").
This file holds the prompts, the model and effort for each role, and the run
order. [`AGENTS.md`](../AGENTS.md) is the source of truth for how work happens,
[`workflow.md`](workflow.md) for the queue, and
[`spec/roadmap.md`](../spec/roadmap.md) for its order; where this file
disagrees with them, they win and this file is fixed.

The prompts below are short on purpose. They tell the session to follow this
file, which it reads from `main`, so a change to how orchestration works lands
through a reviewed PR here.

## Scope

**It may:** read issues, PRs, and [`spec/roadmap.md`](../spec/roadmap.md);
comment on an issue to claim it; close a plan issue once every sub-issue is
closed and no unstarted phases remain; spawn, message, resume, and archive
worker sessions; squash-merge a worker's open PR that is ready to merge (a
fallback for a worker that didn't); and schedule its next check-in.

**It never:** edits or commits a file, pushes, opens or comments on a PR,
merges a PR that isn't ready to merge ([Ready to merge](#ready-to-merge)),
files or places an issue, answers an open question, or decides what an issue or
the spec means. A step that needs any of these goes to a worker or to the
maintainer.

## Roles

<!-- TEMPLATE: adjust model families, effort levels, and the concurrency cap
(step 4) to fit your provider and budget. -->

| Role | Model | Effort | Does |
|---|---|---|---|
| Orchestrator | `sonnet` | `medium` | The [Run order](#run-order) |
| Worker | `opus` | `high` | One task issue, through to a merged PR |
| Planning worker | `opus` | `high` | One roadmap entry or plan phase, into a plan issue and its ordered task sub-issues |

Models are named by family, so each role takes the latest model of its family.
These are the standing instructions for `create_session`'s `model` and
`effort`. The orchestrator's own model and effort are set by whoever starts it.

### State

Sessions share no memory, so the orchestrator keeps no state of its own. Each
claim is a comment on an issue, ending with a marker that names the session:

```text
<!-- orchestrator:claim role=worker session=<session id> -->
```

A task's claim goes on the task issue. A planning worker's claim goes on the
plan issue (or the design issue named in [`spec/roadmap.md`](../spec/roadmap.md)),
with `role=planner` in the marker. The latest claim on an issue is the live
one. A fresh orchestrator rebuilds everything from these claims, the queue, and
the open PRs.

## Orchestrator prompt

```text
Orchestrate the issue queue for this repository. Read docs/orchestration.md on main and follow its "Run order" section exactly, step by step. Edit no files, push nothing, and decide nothing an issue or the spec leaves open: that is a worker's or the maintainer's. If a step fails in a way you can't recover from, stop and report which step and why. End each run with a short report: workers spawned, workers resumed, PRs merged, PRs open and not yet mergeable, questions for the maintainer, and steps skipped.
```

## Worker prompt

<!-- TEMPLATE: if the project keeps human-only merges even for orchestrated
workers (docs/workflow.md "Merging"), remove the self-merge clause below and
the fallback merge in "Ready to merge" and step 2. -->

```text
Work issue #<n> in this repository. Follow AGENTS.md "Working loop" from step 1 through to the open PR, and CLAUDE.md, including "Watching PRs". This session does only #<n>. An orchestrator spawned you, but you interpret the issue and the spec, decide, and build, as any session does. Own the PR through to the merge: when it has a merge conflict, merge main into the branch, resolve the conflict, run `check`, and push, with no rebase; when docs/orchestration.md "Ready to merge" holds, squash-merge it yourself and unsubscribe. When the PR is open, or you stop, end your turn with this report and nothing after it:

Issue: #<n>
PR: <link, or none>
Status: opened | blocked | failed
Decisions: <one line each, or none>
Open questions: <links to the spec PRs or issue comments that hold them, or none>
```

When the issue is the last open task of a plan phase, the orchestrator adds
this line after the first paragraph:

```text
This is the last open task of the current phase in #<plan>: once it merges, a phase QA pass is due (docs/spec-driven-development.md "Plans").
```

## Planning worker prompt

```text
Plan work for this repository: <plan issue #<n>, or roadmap item>. Read the cited SPEC.md sections, spec/roadmap.md, and docs/spec-driven-development.md "Plans". If no plan issue exists yet, file one from the Plan template with its goal, phases, and exit criteria. File the next phase's tasks as ordered sub-issues, each citing the SPEC.md section it implements, with testable acceptance criteria and out-of-scope bounds. An open question in the spec stops the tasks that depend on it: leave those out and list them. Build nothing, push nothing, and change no labels. End your turn with this report and nothing after it:

Plan: #<n>
Tasks: #<n>, #<n>, ...
Status: planned | blocked | failed
Open questions: <the spec open questions that stop tasks, or none>
```

## Ready to merge

A worker's PR is ready to merge when its required checks (`gate` and
`pr-title`) are green on the latest commit, the branch is up to date with
`main` with no merge conflict, every review thread on it is resolved, and no
review requests changes. The worker merges it (squash) as soon as it is ready,
and unsubscribes. The orchestrator merges it only when it finds a ready PR
still open at a check-in. Neither merges a PR that isn't ready.

Ordinary interactive sessions and standalone routines still leave merging to a
human ([`workflow.md`](workflow.md) "Merging").

## Run order

Every run follows these steps in order, and ends with the report the prompt
names.

### 1. Sync

Read the tracking issues in the [roadmap's order](../spec/roadmap.md#order) and
their sub-issues in order: open plan issues, Spot Fixes, and ongoing track
issues. The first open one is the [active queue](../spec/roadmap.md#active-queue).
Also read the open PRs (excluding spikes) and the live claims
([State](#state)).

### 2. Workers

For each live claim, read its session (`get_session`, and `list_events` for the
final report):

- **A PR is merged or closed:** archive the session.
- **The session stopped on a usage limit** (its last events say so), whether or
  not it has opened a PR: resume it with `send_message`, telling it to continue
  issue `#<n>` from where it stopped. Don't archive it, spawn another worker,
  or count the pause as a failure.
- **Status `opened`:** the worker watches its own PR, fixes its conflicts, and
  merges it when it is [ready to merge](#ready-to-merge). A PR that is ready
  and still open at a check-in is one the worker didn't merge: squash-merge it,
  then archive the session. A PR still running CI is left for the next run, and
  one that isn't ready is the worker's to fix. Report a PR that stays red,
  conflicted, or held by a review across two runs.
- **Status `blocked`:** put its open questions in the report, and leave the
  claim.
- **Status `failed`, a failed session, or an idle session with no report and no
  PR:** archive it and spawn a new worker for the issue, with a new claim. An
  issue whose worker failed twice goes in the report and gets no third.
- **A planning worker reported `planned`:** archive its session. Its plan and
  sub-issues are now in the roadmap's order, and [Queue](#3-queue) takes them
  up.

### 3. Queue

- **A plan issue has sub-issues, all closed, and no unstarted phases remain,
  but is open:** close it once its exit criteria are checked off (if exit
  criteria aren't checked off yet, report it for its QA pass). Spot Fixes and
  ongoing track issues have no end of their own and are never closed.
- **No plan is open, and the next roadmap entry has no plan issue, open or
  closed:** spawn a planning worker for it, unless it has a live claim. With no
  planned work left, report it.
- **The active plan has no open sub-issues and another phase remains:** spawn a
  planning worker for the next phase, unless it has a live claim.
- **An open `task` or `bug` issue with no parent (not labeled
  `needs-discussion`):** report it for the maintainer to place.

### 4. Pick

Take tasks by [`workflow.md`](workflow.md#the-queue) ("The queue"), with these
limits, until two workers are running:

- **One task at a time per tracking issue, in order.** A task starts only when
  every task before it in its tracking issue is closed and every `Depends on`
  issue is closed.
- **Skip a task with a live claim**, an open PR, or the `needs-discussion`
  label.

For each task taken, spawn a worker on the [Worker prompt](#worker-prompt) with
`create_session`, then comment the claim on the issue with the session's link.

### 5. Check-in

If a worker is running or a non-spike PR is open, schedule the next run with
`send_later`, 30 minutes out, on the [Orchestrator prompt](#orchestrator-prompt).
Otherwise schedule nothing, and report the queue idle.

## Where the rules live

- [`AGENTS.md`](../AGENTS.md): hard rules, the working loop, and the routing
  table every worker follows.
- [`spec/roadmap.md`](../spec/roadmap.md): the order the queue is worked in.
- [`workflow.md`](workflow.md): issues, the queue, branches, PRs, watching CI,
  and merging.
- [`spec-driven-development.md`](spec-driven-development.md): specs and plans.
- [`CLAUDE.md`](../CLAUDE.md): PR watching, sub-issues, and Claude
  Code–specific orchestration notes.
