---
name: review-build
description: Review a PR or a whole integration branch against its spec, and for what a diff review misses - inherited claims nobody checked, dropped behavior, stale docs, lost rules, and calls the owner hasn't seen. Use when a PR, a plan's build or an integration branch is ready for review.
---

# Review a build

Report what is wrong, with evidence. Change nothing: whoever fixes should not be the one who judged. Someone else fixes from your report.

Sessions build on what earlier ones wrote down, so a wrong note hardens into a rule, and each repeat makes it look more settled. **Precedent isn't contract.** Treat the task, the spec and earlier PRs as claims too.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo with the target checked out.

For steps that depend on your platform, read [`references/claude-code.md`](references/claude-code.md) if you are Claude Code, [the Codex steps](references/codex.md) in Codex, or [the Antigravity steps](references/antigravity.md) in Antigravity before starting.

## Inputs

- **Target:** a PR, or a branch and its base. For a branch, review the whole diff from the base, including what earlier reviews passed. For the fix of an earlier review, review that fix's diff alone: whether it settles each finding, and what it broke.
- **Task:** the plan or issue it builds, and the spec sections they cite. A built section is gone from the spec, so read it at the base: `git show <base>:SPEC.md`.
- **Level:** `light`, `standard` or `thorough`. Use the one you were given, or else the plan's `Review level:` line, or else the `reviewLevel` in `.agents/kit.json`, or else `standard`.

## How deep

- **`light`:** check 1 without the runs, and check 3 for what the diff deletes. Report what breaks a criterion or what a user would notice, and leave out the rest. Nobody reviews the fix, so say exactly what fixed looks like.
- **`standard`:** every check.
- **`thorough`:** every check, by proof and not by reading. For each criterion and invariant, find the run that would fail if it didn't hold. In a scratch copy, break the code behind it and see its test fail; a test that still passes is a finding. Try the inputs and orders of events nobody planned for.

Name the level in the report. What it leaves out by design doesn't go under "Not checked".

## Method

Reading a large diff file by file fills your context before there is a verdict. So before you open a file:

1. **Size it:** `git diff --stat <base>...HEAD`. Leave out fixtures, recorded output and other generated files with `-- . ':(exclude)<path>'`, and name in the report what you left out.
2. **Start from the criteria.** List the spec's statements, the acceptance criteria and the repo's invariants, and go to the code that each one needs.
3. **Send sweeps to read-only subagents** where you have them: stale docs, callers, dropped behavior, the claims of one folder. Ask for facts, and judge them yourself.
4. **Above about 25,000 lines, go area by area.** Finish every check on one area and write its findings down before you open the next. `kit claims <base> <path>` lists one area's claims. When room runs out, [hand over](../handover/SKILL.md) between areas. An area you didn't reach is not checked, which is different from no findings.

## Checks

1. **Correctness against the spec.** Match each statement of the spec sections and each acceptance criterion to the code that does it and the test that would fail without it. Then hunt for bugs in what the diff adds. Where the repo states an invariant, try to break it by a run, such as random input or a whole simulated session: runs have found what several readings passed over. Leave out style.
2. **Inherited claims.** `kit claims <base>` lists every limit the diff states ("cannot", "only", "by hand") and the commit that first said it. Try to disprove each: read the code that would enforce it, or write the smallest case that breaks it. Add the limits it works around without saying so.
3. **Dropped behavior.** Compare each thing the diff ports, rewrites or deletes with the base. Whatever the base did and the result doesn't needs a reason, and the reason goes through check 2.
4. **Stale docs.** For each behavior added or changed, search `docs/`, the README and code comments for statements it makes false.
5. **Lost rules.** Match each rule deleted from the spec to its new place in `docs/`, or to the reason it was dropped.
6. **Unseen calls.** Collect each choice the PRs made that the owner didn't. Any that the docs now state as settled is a finding.

Done at `light` when every criterion has a verdict. Otherwise done when every statement, claim, dropped behavior, changed behavior, deleted rule and unseen call has a verdict backed by a command run or a line read. A finding you couldn't confirm by one of those is a question, and is listed as one.

## Report

- **`## Findings`:** one list, worst first. For each: what is wrong, where (`path:line`), the evidence, every place it is repeated, and what fixed would look like. When it is one of a kind that could turn up again, name the check that would find the rest and say whether it exists. The fix starts by building that check.
- **`## For the owner`:** the calls they should see.
- **`## Not checked`:** what you left out, didn't reach or couldn't settle. The final PR copies this section, so leave it out only when there is nothing.

Post it where you were asked to; otherwise reply with it. "No findings" is a complete report when every check of the level is done.
