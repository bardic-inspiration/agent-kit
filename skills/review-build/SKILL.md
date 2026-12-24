---
name: review-build
description: Review a PR or a whole integration branch against its spec, and for what a diff review misses - inherited claims nobody checked, dropped behavior, stale docs, lost rules, and calls the owner hasn't seen. Use when a PR, a plan's build or an integration branch is ready for review.
---

# Review a build

Report what is wrong, with evidence. Change nothing: whoever fixes should not be the one who judged. Someone else fixes from your report.

Sessions build on what earlier ones wrote down, so a wrong note hardens into a rule, and each repeat makes it look more settled. **Precedent isn't contract.** Treat the task, the spec and earlier PRs as claims too.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo with the target checked out.

In Codex read [the Codex steps](references/codex.md) before starting; in Antigravity read [the Antigravity steps](references/antigravity.md).

## Inputs

- **Target:** a PR, or a branch and its base. For a branch, review the whole diff from the base, including what earlier reviews passed.
- **Task:** the plan or issue it builds, and the spec sections they cite. A built section is gone from the spec, so read it at the base: `git show <base>:SPEC.md`.

## Checks

1. **Correctness against the spec.** Match each statement of the spec sections and each acceptance criterion to the code that does it and the test that would fail without it. Then hunt for bugs in what the diff adds. Leave out style.
2. **Inherited claims.** `kit claims <base>` lists every limit the diff states ("cannot", "only", "by hand") and the commit that first said it. Try to disprove each: read the code that would enforce it, or write the smallest case that breaks it. Add the limits it works around without saying so.
3. **Dropped behavior.** Compare each thing the diff ports, rewrites or deletes with the base. Whatever the base did and the result doesn't needs a reason, and the reason goes through check 2.
4. **Stale docs.** For each behavior added or changed, search `docs/`, the README and code comments for statements it makes false.
5. **Lost rules.** Match each rule deleted from the spec to its new place in `docs/`, or to the reason it was dropped.
6. **Unseen calls.** Collect each choice the PRs made that the owner didn't. Any that the docs now state as settled is a finding.

Done when every statement, claim, dropped behavior, changed behavior, deleted rule and unseen call has a verdict backed by a command run or a line read. A finding you couldn't confirm by one of those is a question, and is listed as one.

## Report

One list, worst first. For each finding: what is wrong, where (`path:line`), the evidence, every place it is repeated, and what fixed would look like. Then the calls the owner should see, then what you couldn't settle.

Post it where you were asked to; otherwise reply with it. "No findings" is a complete report when every check is done.
