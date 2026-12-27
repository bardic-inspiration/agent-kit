# The core v3.0.0 build, reviewed

Dec 27, 2026

**The kit delivered the plan, and proved it late.** This is a review of how agent-kit performed as a system on plan [182](https://github.com/bardic-inspiration/core/issues/182) of `bardic-inspiration/core`, to the brief in [issue 472](https://github.com/bardic-inspiration/core/issues/472). The code is evidence, not the subject.

## What was reviewed, and how

- **Core:** the final commit [`af177c6`](https://github.com/bardic-inspiration/core/commit/af177c6), the merge of [PR 471](https://github.com/bardic-inspiration/core/pull/471). The build's own line is its second parent, 78 squash commits.
- **The kit each session had:** the orchestrator loaded [`0d7fac3`](https://github.com/bardic-inspiration/agent-kit/commit/0d7fac3), then [`765289b`](https://github.com/bardic-inspiration/agent-kit/commit/765289b) from Dec 25, 00:21, then [`87c303c`](https://github.com/bardic-inspiration/agent-kit/commit/87c303c) from 17:18 (measured from its copies). Child sessions can be placed only in a range, [`dde639a`](https://github.com/bardic-inspiration/agent-kit/commit/dde639a) to [`87c303c`](https://github.com/bardic-inspiration/agent-kit/commit/87c303c); 18 show no kit file. [PR 17](https://github.com/bardic-inspiration/agent-kit/pull/17) changed only `sentinel`'s files, so the range does not change a finding. Table: [`kit_versions.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/kit_versions.csv).
- **Recounted at the end** ([`recount.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/recount.csv), measured): 114 PRs into the integration branch, 78 merged and 36 closed unmerged (8 spikes, and 28 whose commits another PR carried). 105 issues filed after the run began, 10 still open. 186 sessions: one orchestrator ("Agent-kit sentinel", `5gygyT`) and the 185 it started. 54.7 hours from its start on Dec 24, 20:39 to the plan's close.
- **Stages:** a collector built the ledger and judged nothing. Three readers judged, each from the ledger first and then from slices of transcripts: A took criteria 1, 2 and 6, B took 3, 4 and 9, C took 5, 7, 8 and 10. A skeptic, who had read none of it, reopened the evidence behind each finding, recomputed the numbers that decide a score, and wrote this report.
- **Samples:** every extreme case, plus a random draw from each lane with seed 472 (mulberry32). Each sample's rule and ids are in the readers' files.
- **Where it all is:** the ledger in [`2026-12-27-core-v3-build/ledger/`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/README.md), the counting scripts in [`scripts/`](https://github.com/bardic-inspiration/agent-kit/tree/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/scripts), the readers' findings and the skeptic's working in [`findings/`](https://github.com/bardic-inspiration/agent-kit/tree/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/findings).

Times are UTC. "Measured" is counted from the ledger, a transcript, Git or GitHub. "Estimated" is worked out from measured numbers. A number with no mark is measured. Dollars are what the sessions reported, about $1,510 in all (measured; the ledger's three ways of totalling a session give $1,462 to $1,513). The transcripts hold no reasoning, so where this report says what a session did, it does not know why. The review changed nothing in core or in any session.

## 1. Verdict

The kit delivered the plan: the final commit passes core's own checks on a fresh run, and what is missing is stated in the final PR. It proved the work late: the final review was the first independent read of 57% of the D&D rules, it found three severe groups of faults, and the last fixes went to the owner with no independent read. Running lanes side by side saved an estimated 41 to 62 hours for 10 to 15% more money, but the lanes shared files, and from the 100th sub-issue the orchestrator ran the plan by hand. What a script, hook or CI held was kept every time; what was only prose (a reviewer changes nothing, one PR per task, the orchestrator writes no code) gave way under load. Ten changes follow, most of them small: where reviews go and how they end, two short fixes to the gate and the hooks, and a check-in that survives a usage limit.

## 2. Scores

On the scale of the kit's `evaluate` skill. A score that moved shows `was → now`.

| # | Criterion | Score | What decided it |
|---|---|---|---|
| 1 | Outcome | **7** | Seven of eight "Done when" lines are met at [`af177c6`](https://github.com/bardic-inspiration/core/commit/af177c6), and half of the eighth is not, which the final PR says, last of its 19 calls. `check` (6,492 tests), `perft`, `properties` and 60 random D&D matches pass on reader A's own runs (measured). Not said in the final PR: its last two fix PRs had no independent read. |
| 2 | Fault escape | **4** | Of 88 judged fault rows that escaped the PR that made them, 28 (32%) were first found at or after the final review, and 5 of the 12 severe ones (measured, [`faults-judged.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/faults-judged.csv)). By listed items it is about 240 of 410 (estimated). |
| 3 | Graph and scheduling | **5 → 6** | Ready tasks started in about a minute (median, measured). Parallel running saved an estimated 41 to 62 hours. The move: reader B read 12 repair windows call by call and cut the cost of conflict repair from $177 to $198 down to $60 to $145, and the hours saved are already net of it. It stays at 6 because 125 of 156 merges of the base conflicted and landing the work took a queue run by hand. |
| 4 | Orchestrator | **5** | Of 1,285 actions, 842 were bookkeeping, 420 useful and 23 needless (reader B's rule, measured). It invented batches and made room for the classes. It also wrote code once, told reviewers they may mend, started the final review before its blocker closed, and after Dec 26, 02:30 kept the run's state where no replacement could read it. |
| 5 | Sessions and handovers | **6** | 111 of 135 tasks took one session. 42 of 185 child sessions handed over, 37 of them at the budget. All 41 commits that handovers name exist, the next session made its first change after a median 4.5 minutes, and one handover claim in 43 was false (measured). Only three handovers were read in depth. |
| 6 | Reviews | **5** | Eight reviewer sessions cost $170 (11%) and first found about 330 of about 410 listed faults, with one finding rejected. But five kinds of fault came back after a review had named them, the last three reviewers changed code, and four sets of fixes had no review after them. |
| 7 | Rules in practice | **5** | Every rule a script, hook or CI held was kept: 78 gated merges, 10 problems named by `kit check-pr`, 42 handovers at the budget, no child compacted. The rules that broke are all prose. |
| 8 | The record | **7** | 12 of 12 sampled lines trace to a squash commit, a PR and a task. 6 of 6 checked PR claims match their diffs. The spec holds nothing built. The final PR ranks its calls, but holds about 7 of 60 sampled calls from step PRs, and nothing says which were cut. |
| 9 | Cost | **6** | Workers 47%, fixers 19%, the orchestrator 14%, reviewers 11%, research 6%, batch sessions 3% ([`sessions.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/sessions.csv), measured). December's fix for wake-ups worked: 14% of child spend then, 2.1% now. Still wasted: conflict repair, the orchestrator re-reading up to 901k of context, and $150 to $170 of turns that woke and did nothing (two counts). |
| 10 | The owner's load | **7** | 25 messages in 60 hours: 16 decisions, 4 corrections, 5 chores ([`owner_messages-judged.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/owner_messages-judged.csv), measured). Half the decisions are under 120 characters. Three chores were restarts after a usage limit, and one decision that changed the version number came 37.6 hours in. |

All eight leads are answered: 1, 2, 3, 4, 5, 7 and 8 are confirmed, and 6 in part. Each is under the finding that holds it.

## 3. Findings, worst first

Readers' ids are in brackets: A, B and C numbers are in [`findings/`](https://github.com/bardic-inspiration/agent-kit/tree/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/findings), and the skeptic's check of each is in [`findings/skeptic.md`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/findings/skeptic.md). Of the readers' 27 findings, 19 stand, 8 stand with changes and none falls outright. Nine groups of duplicates are merged here.

### 1. The final review was the first independent read of 57% of the D&D rules [A1, lead 4]

- **What happened.** The flow had three reviews: after the format ([issue 203](https://github.com/bardic-inspiration/core/issues/203)), after the shared D&D modules ([issue 232](https://github.com/bardic-inspiration/core/issues/232)), and at the end ([issue 252](https://github.com/bardic-inspiration/core/issues/252)). Between the last two, thirteen lanes added 32,303 of the 56,483 lines of D&D rules that the final review read (measured, recounted). It listed about 199 faults. Three groups were severe: a driver could read an enemy's spells and weapons ([issue 443](https://github.com/bardic-inspiration/core/issues/443), an invariant, in since [PR 302](https://github.com/bardic-inspiration/core/pull/302)); the package shipped licensed text without its notices ([issue 458](https://github.com/bardic-inspiration/core/issues/458)); and choices that stopped a match. Two more severe groups came out after it.
- **Lead 4, late faults: confirmed.** Of the 21 issues the final review filed, nine are in rules nobody had reviewed, five in code the second review had read, four in games and packaging no stage review covered, and three are of other kinds.
- **Evidence.** Lines of YAML under `rulesets/dnd-5e-2024` at [`30583ea`](https://github.com/bardic-inspiration/core/commit/30583ea) (24,180), [`0a9c4be`](https://github.com/bardic-inspiration/core/commit/0a9c4be) (56,483) and [`af177c6`](https://github.com/bardic-inspiration/core/commit/af177c6) (62,180). [`faults-judged.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/faults-judged.csv), rows whose `should_have_found` begins "none: no review". [`reader-a-groups.mjs`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/scripts/reader-a-groups.mjs).
- **Cause: the plan, through the kit.** `write-spec` places reviews with one line: "Review where a mistake would spread: after a foundation that several lanes build on, and at the end, always." The plan followed it exactly. Nothing shows a plan's author how much a review will read for the first time.
- **Cost.** The final review, its mends and their mends took the last 14.9 of 54.7 hours, 35 sessions and $431, 29% of spend (measured). An earlier review would not have made each fault cheaper to mend: a listed fault cost about $1.20 to $1.80 at every stage (estimated). It would have saved the work built on faulty rules (the computer players were refitted in [PR 467](https://github.com/bardic-inspiration/core/pull/467), $39) and left a last round that someone had read.
- **Smallest change.** Change 1.

### 2. Fixes landed with no review after them [A3]

- **What happened.** Four times. (a) The format review's second fix, [PR 292](https://github.com/bardic-inspiration/core/pull/292), merged and the review closed, as `revise: 2` means; the next fault of the same kind ([issue 291](https://github.com/bardic-inspiration/core/issues/291)) then waited 39 hours. (b) The second review's `revise: 2` never ran: the orchestrator filed about 110 findings as eleven sub-issues and closed the review. The 14 fix sessions ($112) were first read by anyone eight to ten hours and 32,000 lines later. (c) [PR 440](https://github.com/bardic-inspiration/core/pull/440) (+2,041 lines) merged 37 minutes after the final review had started; its half B says it did not review that PR. (d) [PR 467](https://github.com/bardic-inspiration/core/pull/467) (+1,859) and [PR 469](https://github.com/bardic-inspiration/core/pull/469) (+1,897) merged after the last reviewer session had begun. The final PR opened 32 minutes after the second.
- **Evidence.** [`prs.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/prs.csv) rows 292, 440, 467, 469, 471. [`sessions.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/sessions.csv): the last session of role reviewer is "Second look" (`yAyNxW`), created Dec 26, 17:43. [`orchestrator_kit_lines.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/orchestrator_kit_lines.csv) for the two stage reviews. Fix rounds do add faults (measured): two of the four findings in the format review's second round came from its first fix; 3 of 49 random matches threw after [PR 465](https://github.com/bardic-inspiration/core/pull/465); 1 of 300 threw on [PR 469](https://github.com/bardic-inspiration/core/pull/469)'s branch.
- **Cause: the kit.** `docs/flow.md` says "After the last revision there is no further review", and that findings "go to a fresh session that fixes them in one PR". A hundred findings do not fit one PR, so twice the orchestrator left the kit's commands and ran a loop of its own. The kit drove one review node of three. Starting the final review before its blocker closed was the orchestrator's own choice.
- **Cost.** 3,756 changed lines went to the owner with no independent read (measured).
- **Smallest change.** Change 5.

### 3. The last three reviewers were told to mend, and did [A2, C3, lead 3]

- **What happened.** The orchestrator wrote the prompts for both halves of the final review and for the second look by hand. The two halves' prompts say a small fault "you may mend on a branch of yours", and the second look's says "mend it". The kit's own review prompt, which the five stage reviewers got, says "Report only: change no file", and they changed none. The three made 22 commits (readers' count). Two say a first mend of theirs was wrong. The second look's own commits went into [PR 469](https://github.com/bardic-inspiration/core/pull/469), which nobody read after.
- **The hook.** The three prompts begin `kit-role: reviewer`. The hooks match `worker` or `review` only, so the budget hook did not apply. "Whole-build review (A)" (`YoAj7c`) peaked at 646k and "(B)" (`hZy3gR`) at 655k, the only children above 560k (measured).
- **Evidence.** The orchestrator's `create_session` calls `toolu_01U6PFN46S5G7jVaS8oozU4Q` and `toolu_018V8bZ8yBG7EGp8kVYFW2Fg` (Dec 26, 09:51). `scripts/hooks/budget.mjs` line 17 and `context.mjs` line 39 at [`87c303c`](https://github.com/bardic-inspiration/agent-kit/commit/87c303c). [`hooks.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/hooks.csv), `budget_hook_applies`. [`session_writes.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/session_writes.csv), the three `review/252-*` pushes.
- **Cause: the model, and the kit allowed it.** Why the orchestrator chose so is not recorded. The rule lives in a skill that a prompt can overrule, the hook is silent when it does not know a role, and `kit advance` has no prompt for a review split between two sessions. The December review listed "the reviewer also fixed" as settled in the kit. It is settled in prose only.
- **Cost.** The independence of the last review. No fault is shown to have escaped through it.
- **Smallest change.** Change 2.

### 4. Lanes ran side by side over shared files, and landing them took a method the kit lacks [B1, C5, leads 1 and 2]

- **What happened.** Core keeps every recorded D&D match in one file, and any change to how D&D plays rewrites all of it. 125 of 156 merges of the base into a branch conflicted, and 80 of 113 merges between branches (measured). The orchestrator ran a merge queue by hand (95 messages). From Dec 26, 02:07 it landed finished PRs in batches, and from 05:40 told sessions "Open no PR" (36 prompts).
- **Lead 1, batch PRs: confirmed, and a good adaptation** to a fault in the plan and in how core stores records. The orchestrator decided it alone. Batches cost six sessions and $41 (measured) and saved at least 27 rounds of merge and regenerate (estimated).
- **Lead 2, branches with no PR: confirmed.** 25 branches had no PR; 15 held the final review's mends and were gathered into [PR 465](https://github.com/bardic-inspiration/core/pull/465) (300 files). The gate and CI checked the carrier only. The mend branches were pushed with the full check knowingly red, by instruction. The record left is a comment on each issue, 18 issues closed by hand, and the branches themselves. Nothing was lost that the readers or I could find.
- **Evidence.** [`merges.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/merges.csv), [`prs.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/prs.csv) (`carried_by_pr`: 28 PRs closed unmerged and carried, 18 of them by [PR 412](https://github.com/bardic-inspiration/core/pull/412), +26,552 lines in one squash), [`branches.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/branches.csv), [`reader-b-merges.mjs`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/scripts/reader-b-merges.mjs).
- **Cause: core's shape, then the plan, then the kit.** `write-spec` already says "Split where nothing is shared … Where two would edit the same one, move that edit into the foundation before them or the session that joins them." The plan did not apply it to a file every lane regenerates, and nothing checks it. The kit's gate lands one PR at a time.
- **Cost.** 16 to 22 session-hours and $60 to $145 of conflict repair (estimated, after 12 of 141 repair windows were read call by call), plus the $41. In the worst six hours a green PR waited a median 39 minutes to merge (measured).
- **Smallest change.** Change 9. It reaches the 51 of 205 conflicted merges that were in `data/` alone. The rest needs lanes that write their own files, which the orchestrator arranged by hand in [issue 342](https://github.com/bardic-inspiration/core/issues/342).

### 5. At 100 sub-issues the kit's loop stopped fitting [B2, A9]

- **What happened.** GitHub allows a plan 100 sub-issues, and the plan reached that on Dec 26, 00:00. 75 issues then lived outside it. `kit advance` leaves their PRs alone and `kit gate` refuses a step PR that closes no sub-issue, so each had to ride on a PR that did. `kit advance` ran 78 times, 75 of them before 02:30 (measured). For the next 23 hours the orchestrator ran the plan with its own scripts. Faults that builders had filed outside the plan waited for the end: issues [358](https://github.com/bardic-inspiration/core/issues/358) and [360](https://github.com/bardic-inspiration/core/issues/360) about 18 hours.
- **Evidence.** `linkProblems` in `scripts/commands/gate.mjs` and line 132 of `advance.mjs` at [`87c303c`](https://github.com/bardic-inspiration/agent-kit/commit/87c303c). [`orchestrator_actions-judged.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/orchestrator_actions-judged.csv), type `kit`.
- **Cause: the kit, meeting a platform limit.**
- **Cost.** The kit's own record of the run stops at 02:30. Not priced.
- **Smallest change.** Change 7.

### 6. The orchestrator's context reached 901k four times, and its state lived off GitHub [B3, B6]

- **What happened.** It was compacted four times, each from about 901k (measured, [`compactions.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/compactions.csv)). It passed 300k 85 minutes in. $123 to $150 of its $218 was re-reading its own context, and 195 of its 333 turns made no substantive call ($89, measured). Its state was the text of a standing scheduled task, rewritten 111 times, three more scheduled tasks, and scratch files. It wrote two comments on the plan in 54 hours (reader B's count). One workaround went into 32 prompts and was then dropped, and the fault came back.
- **Cause: the kit.** December's token report left the orchestrator out of its budget fix with the note "look again if an orchestrator passes 300k". Nothing reads that note. The skill says "State lives on GitHub", but only `kit advance` writes any.
- **Cost.** $42 to $58 avoidable (estimated by replay). A replacement could not have continued from GitHub on Dec 26 (reader B's judgment).
- **Smallest change.** Change 10.

### 7. The same kinds of fault came back after a review had named them [A4, A6]

- **What happened.** Five kinds. A choice on offer that stops the match was named by the second review, fixed in one module by [PR 377](https://github.com/bardic-inspiration/core/pull/377), and came again from [PR 376](https://github.com/bardic-inspiration/core/pull/376) 40 minutes later ([issue 424](https://github.com/bardic-inspiration/core/issues/424)) and again in the last 300 random matches. A creature told what it has not seen was found once by the second review ([issue 363](https://github.com/bardic-inspiration/core/issues/363)), passed over by it in code it read ([issue 443](https://github.com/bardic-inspiration/core/issues/443)), and found a third time by the second look. When fixers at last wrote a check that plays at random (`npm run wild`, `npm run ended`), it found what three reviews had not.
- **Evidence.** [`faults-judged.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/faults-judged.csv), severe rows 363, 364, 424, 443, `x-252B`, `x-second`, `x-sweeps`: 7 of the 12.
- **Cause: the kit, and core's tests.** `review-build` asks a finding for "every place it is repeated", which covers only code that exists. The fix prompt says "Fix the findings". Nobody is asked for a check that finds the kind. The reviews mostly read; the faults showed when something was run.
- **Smallest change.** Change 6. Certainty is medium that a sweep written at the second review would have caught the later ones.

### 8. Two of three usage-limit stops needed the owner [B4, C8]

- **What happened.** 19 turns in 15 sessions ended on the limit, in three groups (measured, [`turns.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/turns.csv)). After the first, the owner had an outside session nudge 12 halted sessions. In the second, the orchestrator's own check-in died on the limit at Dec 25, 05:00, so no next check existed; the limit reset at 07:10 and nothing ran until the owner restarted three sessions at 07:31. Before the third, the orchestrator told eight sessions to commit and push, scheduled its own wake, and resumed with no owner.
- **Cause: the platform, and the kit.** `sentinel` arms one check as the last act of each turn, so a turn that dies leaves none, and it says nothing about usage limits.
- **Cost.** The 4.2 hours stopped are the platform's. The kit's share is 21 minutes after the reset and two interventions by the owner (measured).
- **Smallest change.** Change 4.

### 9. The final PR kept about one owner call in nine, and nothing records the cut [C4]

- **What happened.** `kit final-pr` drafted 1,208 lines, about 1,000 of them every step PR's "For the owner". None of that was used. The 19 calls in [PR 471](https://github.com/bardic-inspiration/core/pull/471) came from a subagent told "at most 20". Of about 60 items in eight sampled step PRs, about 7 are in [PR 471](https://github.com/bardic-inspiration/core/pull/471) (reader C). None of the 15 items of PRs [370](https://github.com/bardic-inspiration/core/pull/370), [298](https://github.com/bardic-inspiration/core/pull/298) and [311](https://github.com/bardic-inspiration/core/pull/311) is (my recheck). After merging, the owner asked for the list as an issue.
- **Cause: the kit.** The draft is too long to read, and `sentinel` says to lead with the calls most worth reversing, not where the rest go.
- **Cost.** The owner's attention. No work was lost: [PR 471](https://github.com/bardic-inspiration/core/pull/471) links every step PR.
- **Smallest change.** Change 8.

### 10. The gate counts an old failed check on a head that has since passed [B5]

- **What happened.** `ciState` in `scripts/commands/gate.mjs` fails a PR on any completed run that did not succeed. A description fixed seconds after opening leaves the first failed `kit / pr` run on the commit. Eight PR heads held both a failed and a passed run. A re-run cannot pass, because it reads the old description. The cure each time was a new commit, and a workaround went into 32 prompts.
- **Cause: the kit.** **Cost:** three held merges, and pushes made only for fresh checks (measured; small in dollars).
- **Smallest change.** Change 3.

### 11. Nearly a quarter of child sessions handed over, most before they had changed much [C1, C9, lead 5]

- **What happened.** 42 of 185 child sessions handed over, 37 at the budget. A session holds 91k tokens before it reads anything (median, measured). Sessions that went on to hand over made their first change at a median 383k.
- **Lead 5, early handovers: confirmed as context.** Of 46 handovers, about 27 were the budget reached mid-build, nine a finished PR waiting to take in a sibling's merge, seven a task too big by plan, two a reviewer out of room, one a usage limit. The 30 to 60 minutes is how long 500k takes to fill: a median of 27 minutes.
- **Cause: undetermined** between the plan (tasks sized by subject, not by count; 22 prompts say a task "may be two sessions' work"), the size of core's files, and how sessions read. Reader C blamed whole-file reads. They are 22% of the growth in context (measured, my recount); the rest came in ordinary steps.
- **Cost.** Small: the 46 take-overs spent about $75, 5% of the build's money, before their first change (estimated from their shares of cached reads and writes). The handovers themselves worked.
- **Smallest change.** `skills/write-spec/SKILL.md`, step 5: where a task is a list, give the count and split above what one session has built before. Not among the ten. A nudge at half the budget is untested, and the same advice in 76 prompts changed nothing measurable.

### 12. The promise to keep v2.0.0 working was carried forward unasked [C2, lead 8]

- **What happened.** The promise had stood in the spec since Nov 30 and in the earlier plan, [issue 35](https://github.com/bardic-inspiration/core/issues/35), since Dec 3. The session that wrote plan [182](https://github.com/bardic-inspiration/core/issues/182) carried it into the goal and five acceptance criteria without asking. On Dec 26, 10:17 the orchestrator mentioned in passing that work turned on it. The owner answered two minutes later: "I don't really care about keeping v2.0.0 unchanged. I didn't develop anything with it."
- **Lead 8, the version change: confirmed.** The question could have come 37.6 hours earlier, at planning.
- **Cause: the plan, and a decision of the owner's that had changed.** Whether the owner ever decided the old promise cannot be told. The kit's share is small: `write-spec` tests what a plan inherits "against the code", and what decided this was not in the code.
- **Cost.** Small by the build's own account ([issue 464](https://github.com/bardic-inspiration/core/issues/464) lists nine improvements passed up), one research session ($8.40), and a "Done when" line rewritten mid-build.
- **Smallest change.** The second line of change 1.

### 13. The orchestrator broke its own rules in small ways [B8, B7, A8, C7]

- It wrote code and merged its own PR ([PR 274](https://github.com/bardic-inspiration/core/pull/274), four files), after the owner's "Raise the limits much higher". The skill says "You write no code."
- It archived 14 sessions while a turn was running ([`idle.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/idle.csv)). At least three were stopped on purpose and two had finished. One lost about 15 minutes of work, by its own account.
- It told the owner a "Done when" line was met (Dec 26, 09:24) an hour before the review said it was not. The review corrected it.
- It kept messaging sessions past their budget. Nine say a message reached them after they had handed over.
- **Cause: the model.** **Cost:** small. **Smallest change:** in `skills/sentinel/references/claude-code.md`, interrupt and wait for the turn to end before archiving, and give a child past its budget no new work. Not among the ten.

### 14. Watching a PR to green still wakes sessions [C6]

215 child turns were woken by a GitHub event and 183 made no substantive call, for $33, 2% of spend (measured). December's fix removed the larger waste. Telling a worker under an orchestrator not to subscribe would save that 2% and take the worker's eye off its own CI. Not among the ten.

### Not the kit's

- **One session wrote both the rule and its test [A5].** In at least five groups of faults a test asserted the wrong rule, so a green gate could not see it. Cause: the plan and core's own test-first rule.
- **Lead 6, speed given up in steps: confirmed in part [A7].** Ten PRs merged with a speed criterion missed by a few percent. Someone did own the total twice, early. After the classes nobody did: [PR 465](https://github.com/bardic-inspiration/core/pull/465) gave up to 17% in one PR, and [issue 462](https://github.com/bardic-inspiration/core/issues/462) is open. Cause: the plan; `bench` reports and never gates.
- **Lead 7, plan growth: confirmed, and mostly defects [B9].** Of 105 issues filed after the start, 56 to 66 are defects in built code, 17 to 26 were found only by building, 10 the owner added, and 12 (11%) `write-spec` could have foreseen from the spec as it stood: three splits, five spell groups the plan had not sized, and four others.

## 4. Keep

Each of these prevented a fault or a cost in this build, to the same standard of evidence as the findings.

- **The gate and `kit check-pr`.** 78 PRs merged, 78 squash commits, no direct or forced push to the integration branch. The gate stopped [PR 400](https://github.com/bardic-inspiration/core/pull/400) when the merged result failed, and `check-pr` named ten problems that were each put right before merging (measured).
- **Stage reviews on the kit's own prompt.** The format review ran review, fix, review, fix in 58 minutes for $14.79 and its second round caught two faults the first fix made. The second review found about 110 items for $33 before any class was written, and the classes waited on its fixes. All five stage reviewers changed nothing.
- **Reviewers who show a run for a finding.** Nearly every finding carries the run that shows it, and one was rejected in about 330.
- **The budget hook, where it applied.** 42 of the 45 sessions it applied to that crossed 500k turned to handing over within a median of 11 calls. No child was compacted.
- **The handover form.** Every handover is a comment on its issue, 41 of 41 named commits exist, and 43 of 43 next sessions read the comments first.
- **"Stop watching when green"** from December: wake-ups after the work was done fell from 14% of child spend to 2.1%.
- **`kit advance` starting what is ready.** A ready task waited a median of about a minute.
- **Builders filing what they notice as issues.** 37 fault rows, four of them severe, came from a session building something else.
- **Asking the owner with a recommendation.** Seven of sixteen decisions took under 80 characters, six of 25 messages came from a phone.
- **The final PR's top.** A 151-word summary and 19 ranked calls of one or two sentences, about four minutes on a phone. It states what is missing, and its Testing section agrees with a fresh run.
- **Two things the run invented, which the changes below adopt:** a second look after a large fix, and a wake scheduled ahead of a usage limit.

## 5. Changes

Ten, ranked by value for effort. Each names the file in agent-kit, the finding behind it, and what the next build's ledger would show.

1. **`skills/write-spec/SKILL.md`, the review line and step 3; `scripts/commands/flow.mjs`.** Lanes that ran side by side join in a review before anything is built on the join, and no review is the first reader of more than a stated size (this build suggests about 25,000 lines of rules). `kit flow` prints, for each review, the build sessions it is the first review of. In step 3: a promise that something keeps working unchanged is a decision, so ask the owner who depends on it. *Findings 1 and 12.* **Worked if:** under a quarter of the lines are first read by the final review (57% here), the final review finds at most one severe fault (three here, two more after), and no "Done when" line is rewritten mid-build.
2. **`scripts/hooks/context.mjs` and `budget.mjs`; `skills/sentinel/SKILL.md`.** Read `reviewer` as `review`, and say so once when a `kit-role:` line names a role the hook does not know. Refuse `git commit` and `git push` in a review session. In `sentinel`: what you add to a review's prompt is scope, never leave to change a file. *Finding 3.* **Worked if:** `hooks.csv` shows the budget hook applying to every child, and `session_writes.csv` has no push from a reviewer.
3. **`scripts/commands/gate.mjs`, `ciState`.** Keep the latest run of each check name before testing conclusions. *Finding 10.* **Worked if:** no head with a later passing run is refused, and no prompt carries a workaround for it.
4. **`skills/sentinel/references/claude-code.md`, "Check later".** Keep one repeating check for the run, not a single one armed at the end of each turn. Before a usage limit, tell sessions to commit and push; after one, send each halted child its last message again. *Finding 8.* **Worked if:** work resumes within one check interval of a reset, and no owner message is a restart.
5. **`docs/flow.md`, "Revisions"; `scripts/commands/advance.mjs`.** A review node ends on a review: after the last fix, a fresh reviewer reads that fix's diff alone, and what it finds goes to the owner. When a report is too big for one PR, its fixes become sub-issues that the next review `needs`. *Finding 2.* **Worked if:** every PR that is part of a review has a reviewer's comment dated after its merge, and the final PR holds no commit later than the last review read.
6. **`skills/review-build/SKILL.md`, "Report" and check 1; the fix prompt in `advance.mjs`.** For a finding that is one of a kind, name the check that would find the rest and say whether it exists; the fix session builds that check first. Where the repo states an invariant, try to break it by a run, not by reading. *Finding 7.* **Worked if:** no review reports a kind of fault that an earlier review of the same plan named.
7. **`scripts/commands/gate.mjs`, `linkProblems`; `advance.mjs`.** Count an issue as a task of the plan when the plan's flow block lists it, not only when GitHub holds it as a sub-issue. `kit advance` prints open issues that say they are part of the plan and are in no node. *Finding 5.* **Worked if:** `kit advance` runs to the end of the plan, no PR closes issues of more than one task, and no issue is closed by hand.
8. **`scripts/commands/plan.mjs`, `finalPull`; `skills/sentinel/SKILL.md`, step 5.** Write every gathered owner item to one issue, grouped by PR. Rank at most twenty into the PR and link the issue. *Finding 9.* **Worked if:** a sampled step-PR item is found by searching one issue, and the owner does not ask for the list.
9. **`scripts/lib/policy.mjs` (a new key, described in `docs/policy.md`); `scripts/commands/gate.mjs`, `checkMerged`; one line in `write-spec`.** A policy key names generated paths and the command that rebuilds them. When the base conflicts only inside those paths, the gate rebuilds them in its own worktree, pushes that merge and gates the result. In `write-spec`: a file that every lane regenerates is a shared file, so one session after the lanes records it. *Finding 4.* **Worked if:** merges that conflict in generated files alone fall from 51 to none, no session is started only to merge other sessions' branches, and queue messages fall from 95.
10. **`skills/sentinel/SKILL.md`.** A step that writes the run's standing notes as one comment on the plan, and hands over to a fresh orchestrator at a set size, as the budget hook does for workers. *Finding 6.* **Worked if:** no orchestrator call runs above 400k, and a new orchestrator started from that comment mid-run continues without the old one's scratch files.

The role word in change 2, and changes 3 and 4, are an hour or less each (estimated). Changes 9 and 10 are the largest.

## 6. Delete

None of these is proven useless. Each shaped nothing that could be measured in this build, so delete it or make it leave a trace.

- **`send_later` as the way to check later** (`sentinel`'s reference): 4 uses, against 130 of the scheduled-task tools. Change 4 replaces it.
- **`kit next`:** 14 runs, and nothing followed from them.
- **The note "look again if an orchestrator passes 300k"** (December's token report): it tripped 85 minutes in and nothing reads it. Change 10 replaces it.
- **"A session ends when its PR is green"** (`docs/process.md`): 75 of 94 sessions went on after green, 30 of those turns at the orchestrator's asking. As practiced it is not a rule.
- **`handover`'s command to read the design on the base** (`git show origin/<base>:<spec>`): 7 of 43 next sessions ran it. A lower bound, since the issue links the spec.
- **`handover`'s "repeat standing instructions", by that name:** 2 of 43 next prompts.
- **`revise: 2` on a review whose findings cannot fit one PR, and its `Verdict:` line:** the kit read one verdict in three. Change 5 replaces them.
- **The session-start stamp and the stop hook's quick checks, as they are:** neither left a line in 186 transcripts, so nobody can say afterwards that they ran.
- **Re-running a failed `kit / pr` check:** it cannot pass. Change 3 removes the need.
- **The gathered "For the owner" inside the final PR's draft:** about 1,000 lines, unused. Change 8 moves it.

## 7. Was orchestration worth it?

Yes on time, at a modest price in money and a real one in the record. There is no control run, so this is a range.

| | This run (measured) | The same tasks in order (estimated) |
|---|---|---|
| Wall time to the final PR | 52.6 hours | 94 to 115 hours |
| Money | about $1,510 | about $1,280 to $1,365 |
| Owner's messages | 25 | not estimated |

- **How the estimate is made.** Child sessions were at work for 125.7 hours (measured). Take away what only parallel work caused: 16 to 22 hours of conflict repair, 5.7 of batch sessions, and up to 10.6 of clean merges of the base. Add a gate of 5 to 8 minutes for each of 78 PRs. That is 94 to 115 hours, so running in lanes saved **41 to 62 hours**, for **$145 to $230** more (10 to 15%).
- **What the estimate assumes.** That sessions run one after another take as long as they did side by side, with no gap between them and the same usage limits. None of that is tested.
- **What it leaves out, both ways.** In order, every session builds on the last one's merged work, so there is no stale base, no batch and no carried PR, and the kit's own loop might have held to the end. Against that, the late final review (finding 1, $431 and 14.9 hours) follows from where the plan put its reviews, not from running in lanes, and would cost the same in order.
- **The orchestrator itself** cost $218, 14% (measured). For that the owner started none of 185 sessions and sent 25 messages in 60 hours. That part is least in doubt.
- **What would settle it.** Replay one fan-out in order. The thirteen class sessions cost about $52 and ran side by side in 4.4 hours; building them one after another from the same commit would cost about the same (reader B's lane total, estimated for a replay) and give a measured time and a count of faults for the same work. Or, in the next plan, run one lane of like tasks in order and one side by side on the same model.

## 8. Not known

- **Why.** The transcripts hold no reasoning. Why the orchestrator told reviewers they may mend, started the final review early, or archived most of the 14 running sessions is not recorded.
- **Hooks.** Hook output is not in the transcripts. That the budget notice ran is inferred from what sessions said next. Whether the stamp or the stop hook ran is unknown, and so is the exact kit commit each child loaded.
- **Faults that never left their PR.** They left no record, so every share in criterion 2 is of faults that escaped.
- **Faults still in the build.** Nothing was compared with the SRD or with v2.0.0's documents. `npm run ended` was not rerun, and `npm run wild` for 60 of its 300 matches; the final PR's "300 of 300" rests on a fixer's closing message.
- **The flow as filed.** GitHub keeps no history of an issue's body, so the filed flow is rebuilt from events.
- **Who acted on GitHub.** One account does everything, so it is taken from transcripts.
- **Two sessions left no record** (the Sorcerer's, and the first of the behavior set's), by the final PR's own account.
- **Thin samples.** Three of 46 handovers were read in depth, 3 of 9 sampled PR descriptions were checked against diffs, and docs against code rests on two statements. The orchestrator's answers on game rules were not checked. Whether each of 122 edges added to older tasks was real was not checked.
- **Models.** Each kind of task went to one model family, so there is no fair comparison. Sonnet built the game rules for $230 and drew $214 of named fixes; opus built specs, the format and hooks for $167 and drew $7. The tasks differ and so does how hard each was looked at. To answer it, a plan must give one lane's like tasks to both.
- **December's third fix** (parallel reviews that each learn the same forms): no reader tested it against the two halves of the final review.
- **What fills the 91k tokens** a child session starts with.
- **`kit claims`.** The readers disagree on how often it ran (seven of eight reviewers name it; five runs counted), and nobody traced what it changed.
- **The skeptic's limits.** Scripts that write files were not rerun, so reader B's last repair figures and plan-growth counts were checked by arithmetic only. The review comments behind finding 7 were not reread. The 07:10 reset time in finding 8 is the readers' reading.

## The review's own cost

Tokens by stage, counted from the reviewing session's own transcripts by [`review-cost.mjs`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/scripts/review-cost.mjs) (measured; rows in [`review_cost.csv`](https://github.com/bardic-inspiration/agent-kit/blob/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build/ledger/review_cost.csv)). The coordinator's row was still growing when this was written.

| Stage | Agents | Model | API calls | Cached read | Cache write | Output | What it produced |
|---|---|---|---|---|---|---|---|
| Coordinate | 1 | session default | 70 | 17.4M | 0.55M | 0.11M | The briefs, and the scripts that save and show transcripts. No findings. |
| Collect: read sessions | 11 | sonnet | 460 | 80.3M | 2.00M | 0.20M | 188 transcripts, about 86,000 events. No findings. |
| Collect: build tables | 3 | session default | 285 | 60.0M | 1.74M | 0.65M | 38 tables, with their cross-checks. No findings. |
| Read | 3 | session default | 385 | 81.9M | 2.13M | 0.50M | 27 findings, 22 things that went right, ten scores, three judged tables. |
| Skeptic | 1 | session default | 59 | 12.3M | 0.32M | 0.11M | 19 findings stand, 8 changed, none fell; 14 after merging. This report. |

- **Where it went.** Judging (the readers and the skeptic) took 37% of the cached reads and produced every finding. Saving the transcripts took 32% and produced none: a session's events can be fetched only by a tool call, so each of about 950 pages cost a model turn. A scripted way to read a session's events would remove that stage.
- **What the skeptic bought.** No finding fell, but eight changed, one score moved, and two proposed fixes were cut for not being able to work as worded.
- **One stop.** The review hit the account's five-hour usage limit at 10:03 on Dec 27, after the readers had handed in, and resumed at 22:04. Nothing was lost; the skeptic and one reader's addendum ran after the reset.

