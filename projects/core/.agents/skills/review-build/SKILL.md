---
name: review-build
description: Review a PR or an integration branch for what a general code review misses in this repo - inherited claims nobody checked, behavior dropped in a port, docs the change makes false, rules lost between spec and docs, and unsettled calls written as contract. Use when reviewing a PR, a plan's phase, or an integration branch before it merges.
---

# Review a build

The closing bookend to [`write-spec`](../write-spec/SKILL.md). Run your usual
code review for bugs and for the rules in [`AGENTS.md`](../../../AGENTS.md);
this adds five checks that need the repo's history and docs, not only the diff.

Sessions here build on what earlier ones wrote down, so a wrong note hardens
into a rule: each repeat makes it look more settled. **Precedent isn't
contract**. Treat the task, the spec, and earlier PRs as claims too.

## Inputs

- **Target**: a PR, or a branch and its base. For a branch, review the whole
  diff from the base, including what earlier reviews passed.
- **Task**: the issue or plan it builds, and the spec sections those cite. A
  built section is gone from the spec; read it at the base
  (`git show <base>:SPEC.md`).

## Checks

1. **Inherited claims.** List every limit the diff states or works around:
   "cannot", "always", "only", "by hand", a default, a stand-in. For each, find
   its origin (`git log --reverse -S '<phrase>'`, two or three words, since a
   phrase that wraps across lines won't match) and try to disprove it: read the
   code that would enforce it, or write the smallest case that breaks it.
2. **Dropped behavior.** Compare each thing the diff ports, rewrites, or
   deletes with the base. Anything the base did that the result doesn't needs a
   reason, and the reason goes through check 1.
3. **Stale docs.** For each behavior the diff adds or changes, search all of
   `docs/`, `README.md`, and code comments for statements it makes false. Start
   with lists of limits, such as [`docs/matches.md`](../../../docs/matches.md)
   "Limits".
4. **Lost rules.** Match each rule deleted from `SPEC.md` or `spec/` to its new
   place in `docs/`, or to the reason it was dropped.
5. **Unsettled calls.** Collect every choice the PRs flag for the owner. Each
   one still undecided is an open question in `SPEC.md`, so that the docs'
   description of it isn't taken as decided.

Done when every claim, dropped behavior, changed behavior, deleted rule, and
flagged choice has a verdict backed by a command run or a line read.

## Report

Lead with what is wrong: the claim, where it is, where it came from, everywhere
it was repeated, and the evidence against it. Then list what you couldn't
settle, for the owner. Fix only if asked, correcting every copy in the same PR.
