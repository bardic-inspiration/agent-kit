---
name: write-spec
description: Turn a goal into a buildable plan - the design written into SPEC.md, and a plan issue divided into sub-issues, one PR each, ordered as one linear track or as several lanes that next-subissue builds in order. Use when asked to write a spec, plan an implementation, break work into sub-issues or PRs, or turn a fuzzy goal into a buildable track.
---

# Write a spec

Core keeps design and order apart
([`docs/spec-driven-development.md`](../../../docs/spec-driven-development.md)):
the **design** goes into [`SPEC.md`](../../../SPEC.md) and `spec/`, each section
naming the plan that builds it; the **plan issue** (label `plan`) holds only the
how, in phases with Entry / Build / Exit. Each phase's tasks are **sub-issues**,
each one PR a single session can finish, ordered so
[`next-subissue`](../next-subissue/SKILL.md) can build them one at a time with
no further planning.

The output is a spec PR and issues. Build nothing.

## Inputs

Take these from the request. If one is missing and the request doesn't imply
it, ask, one plain question per message.

- **Goal**: what should be true when the work is done.
- **Plan issue**: an existing one to extend, or none, in which case file one
  from the Plan template.
- **Constraints** the owner has stated: what stays as it is, what is out of scope.

## Steps

### 1. Inventory

List everything the goal touches in the codebase: modules, exports, formats,
rulesets, docs.

- Send broad sweeps to subagents (`reader` where the repo has it, else
  `Explore`), one per area, in parallel. Ask each for facts only: purpose,
  consumers, what it builds on, and overlaps with items elsewhere.
- Measure what can be measured instead of estimating it.
- Read [`docs/architecture.md`](../../../docs/architecture.md) "Invariants" and
  the docs the goal touches. The design must hold every invariant.
- Test each limit, default, or workaround the design would inherit against the
  code, and trace who decided it ([`AGENTS.md`](../../../AGENTS.md) "Hard
  rules", "Precedent isn't contract").

Done when every item in scope appears in the inventory with its consumers, and
every inherited limit is confirmed, disproved, or listed for step 3.
"Most of them" is not done.

### 2. Audit

Score each item against the owner's criteria, or criteria you propose. Give
each item one disposition: **keep**, **extend**, **merge into X**,
**intentionally separate**, or **remove**. Name each target with a standard
name.

Write the audit for the owner: each row says who sees the item (an engine, a
host, a ruleset author) and where, not only its file name. Share it as a file
(`SendUserFile`). Iterate until the owner accepts the dispositions.

Skip the audit when the goal adds something new and replaces nothing.

### 3. Settle decisions

Collect every choice the spec can't make for itself, and every place the spec
is silent or looks wrong ([`AGENTS.md`](../../../AGENTS.md) "When in doubt").
Anything that touches an invariant, the host contract, or the exported API
counts. Ask about each one before writing, one per message. Decide everything
else yourself, and record the call in the spec with a `Why:` that says it is
yours, so a later session knows it can be revisited. A stand-in, chosen only to
keep moving, goes under "Open questions" instead.

### 4. Write the design into the spec

In a PR on a `docs/` branch, add the design to `SPEC.md` or its `spec/` area
file, in the present tense, each section naming the plan issue:

- **What** it is and why, in terms of who uses it.
- **Shape**: exact names, types, file paths, and format keys wherever new.
- **Not changing**: what is left alone, and why.
- **Makes false**: the existing `docs/` statements this will contradict, for
  the task that builds it to correct.
- **Open questions**: anything unresolved. A task that depends on one is left
  out of the plan until the question is answered.

Each meaning lives in one place. Tasks point at the spec instead of restating
it.

### 5. Divide

Split the design into tasks, then order them.

1. **Cut tasks.**
   - One task is one PR: it leaves `main` complete, moving what it builds from
     the spec into `docs/`.
   - Size each for one session. Split one that would need a handoff.
2. **Draw dependencies.** A task depends on another only if it uses what that
   one builds. Foundations come first, then their consumers, then cleanup.
3. **Choose a shape.**
   - **Linear track**: the default. One order, a topological sort of the
     dependencies, tie-broken by risk (lowest first).
   - **Lanes**: only when the owner wants parallel sessions and the graph has
     branches that share nothing after a common foundation. Each lane is its
     own linear track; name any file two lanes share.
4. **Group into phases.** Each phase has Entry, Build, and Exit criteria
   ([plan template](../../../.github/ISSUE_TEMPLATE/plan.md)). Only the first
   phase's tasks are filed now; later phases wait until theirs opens.

Done when every design section names exactly one task, and no task depends on a
later one in its own lane.

### 6. Write the tasks

Each task issue follows the Feature / task template, with:

- **First line**: `Part of #<plan> (k of n[, lane <name>]). Depends on: <#issues | none>.`
- **What**: the change in two or three sentences.
- **Spec**: the `SPEC.md` section it builds.
- **Acceptance criteria**: testable, each one a failing test to write first.
- **Out of scope**: stated.
- **TL;DR**: a few plain-English bullets.
- **Footer**: the footer the session requires on GitHub posts.

### 7. Post

Draft every body as a file in the scratchpad, then post with `gh api`:

1. **Plan issue**: create or patch it, label `plan`, from the Plan template.
2. **Create the task issues**, with the `task` label:
   `gh api repos/{o}/{r}/issues -f title=... -F body=@<file> -f 'labels[]=task'`.
   Record each issue's `number` and `id`.
3. **Rewrite the dependency lines** with the real issue numbers, and patch each
   body.
4. **Link the hierarchy.** Linking takes the sub-issue's `id`, not its number:
   `gh api -X POST repos/{o}/{r}/issues/{plan}/sub_issues -F sub_issue_id=<id>`.
   For lanes, file one lane issue per lane under the plan, and link the lane's
   tasks under it; `next-subissue` then runs on a lane issue unchanged.
5. **Write the plan body.** Its phases list each task's number and
   dependencies; lanes get one table each with the lane's issue and branch.
6. **Open the spec PR** and cite the plan in it; the owner reviews it before
   the tasks are built.

Done when the plan's sub-issue count matches the tasks (or lanes), every body
names real issue numbers, and
`gh api repos/{o}/{r}/issues/{plan} --jq .sub_issues_summary` confirms it.

## Report

Link the plan and the spec PR, and list the tasks (or lanes) in order with
their dependencies. Name the calls you made that the owner may want to
revisit, any open questions that held tasks back, and which issue
`next-subissue` starts with.
