# The ttrpg-library plan 938 build, evaluated

December 26, 2026. Filed as [issue 18](https://github.com/bardic-inspiration/agent-kit/issues/18) and moved into this form on December 27. Nothing was measured again: "not recorded" means the issue doesn't say.

**The process works, and its weak point is independence.** The 25 step PRs were checked only by their authors and by scripts, and nobody checked the fix PR.

## What was evaluated

| | |
|---|---|
| Build | ttrpg-library, [plan 938](https://github.com/bardic-inspiration/ttrpg-library/issues/938), final [PR 1015](https://github.com/bardic-inspiration/ttrpg-library/pull/1015), run by `sentinel`. The kit's first long build. |
| Ran | 24 hours; dates not recorded |
| Kit | Not recorded by session. It changed during the build: the `handover` skill (#15), the 500k budget (#16) and cost in tokens (#17) landed during or after it, and what they fix is left out. File references are to [`87c303c`](https://github.com/bardic-inspiration/agent-kit/commit/87c303c). |
| Evaluated by | Three independent reviewers, on the code, the spec and the process |
| Read | The process reviewer read the sessions' transcripts. Sampling not recorded. |

## Verdict

25 sub-issues, a build review and a fix PR merged in 24 hours, with no conflicts and no lost work, and 117 of 127 acceptance criteria met. No step PR was reviewed by anyone but its author, and the last fix was reviewed by nobody.

## Numbers

The issue doesn't mark which numbers were measured and which estimated.

| | |
|---|---|
| Tasks: planned, added during the run | 25 sub-issues; the split is not recorded |
| PRs into the integration branch: merged, closed unmerged | 26 merged; closed not recorded |
| Sessions, the orchestrator included | Not recorded |
| Tasks finished in one session | 20 of 24 build tasks |
| Handovers | 4 |
| Hours | 24 |
| Tokens | Not recorded |
| Orchestrator's peak context | 822k |
| Acceptance criteria: met, of how many | 117 of 127 |
| Plan's "Done when" lines: met, of how many | 2 of 7 when `kit advance` printed `finished` |
| Faults that escaped their PR | Not recorded |
| Owner messages | Not recorded |

## Scores

Not judged.

## Findings

In the issue's order, by value for effort of the change rather than by severity. It doesn't name causes one by one, but offers each as a change to the kit.

| # | What happened | Change |
|---|---|---|
| 1 | The last fix was never reviewed. ttrpg-library PR 1001 fixed 11 findings, left the first half done, broke link names on the same line, and made a doc sentence false. | [#20](https://github.com/bardic-inspiration/agent-kit/issues/20) |
| 2 | One review, after everything. Step 14 brought back a bug that step 1 had fixed; it sat under 11 more steps, and an evaluation round passed over it. The one review held mid-build, which the owner asked for, found two problems before the merge. | [#21](https://github.com/bardic-inspiration/agent-kit/issues/21) |
| 3 | All 25 issues closed with every box unticked. Seven had missed or changed something they asked for. | [#25](https://github.com/bardic-inspiration/agent-kit/issues/25) |
| 4 | The only gate failure in 26 merges was a false one: a cancelled run counted as failed after a newer run had passed. | [#22](https://github.com/bardic-inspiration/agent-kit/issues/22) |
| 5 | The first build reviewer read files whole, went from 92k to 548k tokens in five minutes, and stopped with no verdict. The second left most of the 1,143 lines from `kit claims` unread. | [#26](https://github.com/bardic-inspiration/agent-kit/issues/26) |
| 6 | Twice, `kit advance` started a new session because a handover was newer than a finished PR's last commit. | [#27](https://github.com/bardic-inspiration/agent-kit/issues/27) |
| 7 | The orchestrator started at 233k tokens, having written the plan in the same session, and reached 822k. Its notes lived in a scratch file. | [#23](https://github.com/bardic-inspiration/agent-kit/issues/23) |
| 8 | Criteria asked for a second theme and a Markdown export that don't exist, and for screenshots these sessions can't upload. One chip contradicted the design's own limit. | [#28](https://github.com/bardic-inspiration/agent-kit/issues/28) |
| 9 | Builders could edit the scripts that scored them. At least 9 of the 35 interactions saved since round 1 came with script edits. | [#29](https://github.com/bardic-inspiration/agent-kit/issues/29) |
| 10 | Two usage-limit stops cost 2.9 hours, and the owner restarted one by hand. | [#24](https://github.com/bardic-inspiration/agent-kit/issues/24) |
| 11 | PR 1015 tested an older commit than its head, left out the reviewer's "Not checked" list, and gave no cost for the orchestrator or a side session, about a third of the total. | [#30](https://github.com/bardic-inspiration/agent-kit/issues/30) |
| 12 | The same four checks ran in the worker, in CI and in the gate, about 2 hours in all. | [#31](https://github.com/bardic-inspiration/agent-kit/issues/31) |
| 13 | A handover isn't asked for its last full test run and the commit it ran on. No incident given. | [#32](https://github.com/bardic-inspiration/agent-kit/issues/32) |

## Keep

- **A fresh session per task, with state on GitHub.** Twenty of 24 build tasks fit in one session.
- **Handovers that are treated as claims.** All four in the build continued without redoing work. One second session reran everything and found a crash.
- **A reviewer who changes nothing.** The build review found a regression that 25 gates and an evaluation had missed.
- **Honest scoring.** Round 2 failed five of seven conditions and said so.
- **"For the owner" in every PR.** Most of what the build missed or changed was written down there.
- **Serial order, for this plan.** Of 134 pairs of tasks that didn't depend on each other, 92 changed the same files.

## Delete

Not judged.

## Not known

- It is one build in one repo.
- Whether 500k is a better budget than 300k. Two sessions ran to about 470k, and both were also large tasks.
- Why sessions start at about 92k tokens. That was read in three of them. Connected tools and skills are the likely cause.

## This evaluation's own cost

Not recorded.
