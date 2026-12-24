---
name: write-spec
description: Turn a goal into a buildable plan - the design written into the spec, and a plan issue whose sub-issues are one PR each, in build order. Use when asked to write a spec, plan an implementation, or break work into sub-issues or PRs.
---

# Write a spec

The output is a spec PR and a filed plan, ready for [`next-subissue`](../next-subissue/SKILL.md) to build one task at a time with no further planning. Build nothing.

Design and order live apart. The **design** goes into the repo's spec (`SPEC.md` or `spec/`), where it stays until it is built. The **plan issue** holds only the order: which task builds which part, and what depends on what.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. For steps that depend on your platform, read [`references/claude-code.md`](references/claude-code.md) if you are Claude Code.

## 1. Inventory

List everything the goal touches: modules, exports, formats, pages, config, docs, and who uses each. Send broad sweeps to read-only subagents where you have them, asking for facts only. Count what can be counted.

Test each limit, default or workaround the design would inherit against the code, and find who decided it. **Precedent isn't contract:** one that nobody decided is a question for step 3.

Done when every item in scope is listed with its consumers, and every inherited limit is confirmed, disproved or carried to step 3.

## 2. Audit

Skip this when the goal adds something and replaces nothing. Otherwise give each item one disposition: **keep**, **extend**, **merge into X**, **keep separate on purpose**, or **remove**. Write it for the owner: each row says where they would see the item, as well as what file it is in. Go on when the owner accepts the dispositions.

## 3. Settle decisions

Collect the choices the goal leaves open. Ask the owner about those on the repo's stop list, and about anything that touches an invariant or a public contract, one question per message. Decide the rest yourself and mark each in the spec with `Why:` and that the call was yours, so that it can be found and reversed.

Done when every choice is decided or is an open question in the spec that no task depends on.

## 4. Write the design

On a `docs/` branch, add the design to the spec in the present tense, each section naming the plan that builds it. For each piece:

- **What** it is and why, in terms of who uses it.
- **Shape:** exact names, types, paths and keys wherever they are new.
- **Not changing:** what stays as it is, and why.
- **Makes false:** the statements in `docs/` it will contradict, for the task that builds it to correct.

Tasks point at the spec and never restate it.

## 5. Divide

- **One task is one PR** that leaves the branch working, with its part of the design moved from the spec into `docs/`.
- **Size each for one session of about 200k tokens.** A change that touches every ruleset, every page or every doc is several tasks, split by what it touches.
- **A task depends on another only when it uses what that one builds.** Foundations first, then their consumers, then cleanup. Among equals, lowest risk first.
- **One order by default.** Use lanes only when the owner wants parallel sessions and the work has branches that share nothing after a common foundation.

Done when every design section names exactly one task, and no task depends on a later one.

## 6. Draft and file

Write one file per issue in a scratch folder, its first line `# <title>`:

```
plan.md               the plan (leave out to extend an existing plan issue)
T1.md, T2.md, ...     its tasks, in build order
<lane>/lane.md        a lane, with its own T files beside it
```

Refer to other drafts as `#PLAN`, `#T1` or `#<lane>`; they become real numbers when filed. Number tasks across the whole plan.

A task's body:

```markdown
Part of #PLAN. Depends on: #T1, #T2.

## Goal
The change, in two or three sentences, and the spec section it builds.

## Acceptance criteria
- [ ] Statements a test can check. These are the tests to write first.

## Out of scope
What this task leaves alone.
```

The plan's body has the goal, what "done" means as a checklist, what is out of scope, and the decisions you made that the owner may want to reverse.

Run `kit file-plan <folder> --dry-run`, then without `--dry-run`. It checks the references and order, files the issues, links them in order and confirms the result. If it stops partway, run it again: it files nothing twice.

Then open the spec PR, naming the plan.

## Report

Link the plan and the spec PR. Lead with the decisions you made that the owner may want to reverse, then any open question that kept a task out.
