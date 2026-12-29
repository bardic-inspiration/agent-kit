---
name: write-spec
description: Turn a goal into a buildable plan - the design written into the spec, and a plan issue whose sub-issues are one PR each, in build order. Use when asked to write a spec, plan an implementation, or break work into sub-issues or PRs.
---

# Write a spec

The output is a spec PR and a filed plan, ready for [`next-subissue`](../next-subissue/SKILL.md) to build one task at a time with no further planning. Build nothing.

Design and order live apart. The **design** goes into the repo's spec (`SPEC.md` or `spec/`), where it stays until it is built. The **plan issue** holds only the order: which task builds which part, and what depends on what.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. For steps that depend on your platform, read [`references/claude-code.md`](references/claude-code.md) if you are Claude Code, [the Codex steps](references/codex.md) in Codex, or [the Antigravity steps](references/antigravity.md) in Antigravity before starting.

## 1. Inventory

List everything the goal touches: modules, exports, formats, pages, config, docs, and who uses each. Send broad sweeps to read-only subagents where you have them, asking for facts only. Count what can be counted.

Test each limit, default or workaround the design would inherit against the code, and find who decided it. **Precedent isn't contract:** one that nobody decided is a question for step 3.

Done when every item in scope is listed with its consumers, and every inherited limit is confirmed, disproved or carried to step 3.

## 2. Audit

Skip this when the goal adds something and replaces nothing. Otherwise give each item one disposition: **keep**, **extend**, **merge into X**, **keep separate on purpose**, or **remove**. Write it for the owner: each row says where they would see the item, as well as what file it is in. Go on when the owner accepts the dispositions.

## 3. Settle decisions

Collect the choices the goal leaves open. Ask the owner about those on the repo's stop list, and about anything that touches an invariant or a public contract, one question per message. Decide the rest yourself and mark each in the spec with `Why:` and that the call was yours, so that it can be found and reversed.

A promise that something will keep working as it is, such as an old version or format, is one of these choices, even when the spec already makes it. Ask the owner who depends on it before any task is held to it.

Done when every choice is decided or is an open question in the spec that no task depends on.

## 4. Write the design

On a `docs/` branch (or the branch the host requires), add the design to the spec in the present tense, each section naming the plan that builds it. For each piece:

- **What** it is and why, in terms of who uses it.
- **Shape:** exact names, types, paths and keys wherever they are new.
- **Not changing:** what stays as it is, and why.
- **Makes false:** the statements in `docs/` it will contradict, for the task that builds it to correct.

Tasks point at the spec and never restate it. Commit and push the branch before you file the plan, because the issues will link to this commit; open its PR after.

## 5. Divide

- **One task is one PR** that leaves the branch working, with its part of the design moved from the spec into `docs/`.
- **Size each for one session.** Stay below the project budget and the available space before compaction, including research, verification and handover. Use 200k tokens only as an upper planning estimate when that fits. With unknown limits, split at the smallest independently testable change. A change that touches every ruleset, every page or every doc is several tasks, split by what it touches. Where a task is a list, count it, and split above what one session has built before.
- **A task depends on another only when it uses what that one builds.** Foundations first, then their consumers, then cleanup. Among equals, lowest risk first.
- **Run in order, or as a flow.** Tasks run one at a time by default. Write a [flow](../../docs/flow.md) when tasks can run side by side, a review is worth having before the end, or a task needs a different agent.

**Set the review level** by what a mistake would cost: `light` for small changes that are easy to see and to undo, such as visual fixes; `thorough` for what other work is built on, or what is complex or costly to get wrong, such as the core of an engine or a saved format; `standard` for the rest. [Review levels](../../docs/process.md#review-levels) says what each does. Use the owner's choice if they made one. Otherwise propose one with its reason, and leave the line out when it is the repo's own. Where one part of the plan matters more than the rest, write a flow and give that part a review with a `level` of its own.

**For a fast build,** write a flow and make it wide: put what several tasks share into one small foundation, and then let as many run together as change different files. Without a flow, each task's "Depends on:" line decides what waits: name the sub-issues by number, or write `Depends on: nothing.` A task that says neither waits for all before it.

For a flow, sketch `flow.json` before any task's body, with a title per session, and draw it with `kit flow <folder>`:

- **Split where nothing is shared.** Sessions that can run at the same time change different files. Where two would edit the same one, move that edit into the foundation before them or the session that joins them. A file that every lane regenerates is shared too: leave it to one session after the lanes, or name it under [`generated`](../../docs/policy.md#generated-files) in the policy.
- **Test each `needs`.** Name what the session uses from the one before it. If you can't, remove it, and the two can run together.
- **Review where a mistake would spread:** after a foundation that several lanes build on, where lanes join and before anything builds on the join, after each phase of a plan with more than about 8 tasks, and at the end, always. `kit flow` prints which builds each review is the first to read: aim for no more than 8, or about 25,000 lines where you can count them. A review too big for one session is several side by side, each with an area of its own.
- **Change an agent for a reason** the task gives, such as a design still to be worked out. The type's own agent is right for the rest.
- **Take questions out of builds.** One that has to be answered first is a `research` session, or an `owner` session if only they can answer it.

Show the owner the graph and the review level before you write the bodies: it is the cheapest place to change the plan.

Done when every design section names exactly one task, no task depends on a later one, and `kit flow` accepts the flow if there is one.

## 6. Draft and file

First check that each criterion can be met: that what it names exists or is built by an earlier task, that no rule of the design contradicts it, and that a session has the tools to show it. One that needs something only a person can do belongs in an `owner` session.

Write one file per issue in a scratch folder, its first line `# <title>`:

```
plan.md               the plan (leave out to extend an existing plan issue)
T1.md, T2.md, ...     its tasks, in build order
flow.json             the flow, if it has one, with an entry for every T file
```

Refer to other drafts as `#PLAN` or `#T1`; they become real numbers when filed. Number tasks across the whole plan.

Link to files by their path from the root, such as `[the store](SPEC.md#the-store)`. Filing checks that each file and heading exists and pins the link to the commit, so it still leads to the design after the section has been built and deleted.

A task's body:

```markdown
Part of #PLAN. Depends on: #T1, #T2.

## Goal
The change, in two or three sentences, and a link to the spec section it builds.

## Acceptance criteria
- [ ] Statements a test can check, one box each. These are the tests to write first, and the PR answers every one.

## Out of scope
What this task leaves alone.
```

With a flow, leave out "Depends on": its `needs` become GitHub's "blocked by" links. A review's body names what to review and links the spec sections to hold it to; a research session's, the question and what its answer decides; an owner session's, what you need from them.

The plan's body has the goal, a line `Review level: <level>` if it isn't the repo's own, a line `Build speed: fast` if the owner wants it built [fast](../../docs/process.md#build-speed), what "done" means as a checklist under `## Done when`, what is out of scope, and the decisions you made that the owner may want to reverse.

Run `kit file-plan <folder> --dry-run`, then without `--dry-run`. It checks the references and order, files the issues, links them in order and confirms the result. If it stops partway, run it again: it files nothing twice.

Then name the plan in each spec section it builds, and open the spec PR. The build can't start until that PR has merged.

## Report

Link the plan and the spec PR. Lead with the decisions you made that the owner may want to reverse, the review level among them, then any open question that kept a task out.
