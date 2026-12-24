# Independent review in Codex

Use a fresh reviewer who did not build the change. A builder can prepare a handover to a separate session if independent review is unavailable. Label self-checks as such.

- Start from the issue, PR and spec links. Read the actual base and head SHAs with `gh pr view <pr> --json baseRefOid,headRefOid,files,body` or equivalent read access. Work in a separate prepared checkout at that head. Verify `git rev-parse HEAD`. Never switch another worker's branch.
- Compare `git diff <base-sha>...HEAD`, read the spec at the base and pinned links, and run `kit claims <base-sha>`. Test hypotheses with read-only probes. Avoid commands that modify the target, run untrusted setup, push, merge or close issues. If the exact revisions or evidence are unavailable, name the gap.
- Recheck the PR head before reporting. Scope findings to the reviewed revisions. If space runs low, return a partial report with evidence, completed checks, untouched files and next question. End with `Status: handed over`. A fresh independent reviewer continues. Leave all fixes to someone else.
