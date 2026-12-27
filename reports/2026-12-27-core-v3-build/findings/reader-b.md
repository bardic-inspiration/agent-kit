# Reader B: graph and scheduling, orchestrator, cost

Reader B built, reviewed and orchestrated none of this build. Criteria 3, 4 and 9; leads 1 and 7.

`R` is `/home/user/agent-kit/reports/2026-12-27-core-v3-build`, `S` is `/tmp/claude-0/s/823107305685/scratchpad`. Every count below comes from a script named beside it, run on the ledger in `R/ledger` (or `S/big`). "Measured" means counted from the ledger or a transcript. "Estimated" means computed from measured numbers by a stated rule. The orchestrator is session `session_01A6r7rDuWESmgJ46Y5gygyT` (short `5gygyT`); its actions are rows `n=` of `R/ledger/orchestrator_actions.csv`. Transcripts hold no reasoning, so where I say why the orchestrator did something, I quote its own words or say the intent is unknown. Times are UTC.

Prices are fitted from this build's single-model turns (`R/scripts/reader-b-prices.mjs`, error 3 to 4%): opus cache read $0.20 a million, cache write $6, output $25; sonnet $0.10, $3, $12.50. Dollar figures are sums of the sessions' own reported costs unless marked estimated.

## 1. Scores

| Criterion | Score | Deciding evidence |
|---|---|---|
| 3. Graph and scheduling | **5** | Parallel running saved an estimated 26 to 50 wall hours. Putting the lanes back together took an estimated 33 to 53 session-hours and $260 to $285 (17 to 19% of all spend), and needed a merge method the kit doesn't have. That is "works, with clear problems", not "clearly exceeds". |
| 4. Orchestrator | **5** | It solved real problems a script could not (batches, the #342 task, the usage-limit warning). But after 2026-12-26T02:30 it ran the plan by hand for 23 hours, kept its state in scheduled-task prompts and scratch files, wrote and merged one code change itself, and archived 14 sessions while a turn was running. A replacement could not have continued from GitHub. |
| 9. Cost | **6** | 83% of $1,513 went to sessions that built, fixed, reviewed or researched. The December fix for wake-ups worked (14% of child spend then, 2.1% now). Measured and estimated waste is still about a quarter of spend, and two fixes the December report left out (T2 for the orchestrator, T6) were the same waste again. |

### Criterion 3, bullet by bullet

- **Filed flow against what ran.** Measured (`R/ledger/flow.json`, `timeline.csv`; `R/scripts/reader-b-tasks.mjs`): filed 70 tasks, 92 edges, 7 lanes; stands at 100 tasks, 246 edges, 22 lanes. After the start 30 tasks and 156 edges were added (122 of the edges to tasks filed before) and 2 removed (#226 to #319, 12-25T13:21 and 13:53). 75 more issues ran outside the plan, 52 of them with a session, because the plan reached GitHub's limit of 100 sub-issues at 12-26T00:00 (finding B2).
- **Critical path.** Measured (`reader-b-critical.mjs`): format lane, then #203's review (4 sessions, closed 12-25T03:05), then the 5e chain #220 to #231 (12-25T03:06 to 23:05, one to three sessions at a time), #232's review, the hooks and fix tasks it added, the 13 classes, #246, #247 and #248, #250 and #251, then #252's review and its mends (14.9 h, to 12-27T00:44). 54.7 wall hours from start to the plan's close.
- **How long ready tasks waited, and why.** Measured, for the 98 plan tasks with a session: ready to started, median 0.02 h, 90th centile 0.09 h, most 1.36 h. Seven waited over an hour (#218, #240 1.36; #234 1.2; #239, #243 1.17; #236 1.08; #319 1.04): five are classes that were ready at 12-26T01:33 and started in turn to 02:54 behind a platform limit on running sessions (orchestrator, 12-24T20:42:50: "a limit on running sessions refused its start"; 12-26T02:07:06: "First, I'm filling the free sessions"). The limit's size is not established. Usage-limit stops cost about 4.2 h of the whole run (B4). Merges: first green to merged, median 8 minutes over 78 PRs, but 39 minutes in 12-26 00:00 to 06:00 (`reader-b-prflow.mjs`). Missed starts: none found for a ready task.
- **Edges both ways.** Missing edges, measured: every task that changes how 5e plays rewrites `data/matches/dnd-5e-2024.jsonl`, and no edge or lane says so. 125 of 156 merges of the base into a branch conflicted on replay, and 80 of 113 merges of one branch into another; of those 205, at least 123 had `data/` among the folders in conflict, 51 of them `data/` alone (B1). The orchestrator named two more as it met them: #229 against #324 (12-25T18:37: "the price of building two spell tasks at once in the same files") and the version number in about 50 files (12-25T21:12, which is why it added #342). Unreal edges: eight tasks were started before a standing blocker closed (#248 by 2.3 h, #246, #247, #250, #251, #252, #198, #366) and I found no rework traced to an early start, so those edges were looser than drawn. Not checked: whether each of the 122 edges added to older tasks was real, because that needs each task's diff against its blocker's.
- **Overhead of parallel work.** Measured (`reader-b-merges.mjs`, `reader-b-repair.mjs`): 156 base merges, 125 conflicted, 668 files in conflict; `npm run sim` 328 times in 107 sessions; 6 batch or gathering sessions (5.7 h, $41); 28 PRs closed unmerged and carried by another PR. Estimated: the stretch from each conflicted merge to the next push ("repair window") comes to 141 windows in 75 sessions, 27.8 h (capped at 30 minutes each) to 37.4 h, and $177 to $198 by share of each session's cost ($89.6 if only the re-reads inside the windows are counted). Clean merges add 9.6 to 10.6 h and $44 to $46. Name clashes: one seen (`sheltered` declared by both the Paladin and a spell group, orchestrator message n=734, 12-26T04:02); not counted further.
- **Time saved.** Estimated. Child sessions were active 125.7 h (`reader-b-concurrency.mjs`). Take away what only parallel work caused (27.8 to 37.4 h of conflict repair, 5.7 h of batch sessions, 0 to 10.6 h of clean base merges): 72 to 92 h of work in order. Add a gate of 5 to 8 minutes for each of 78 PRs: 79 to 102 h. The build's work took 52.6 h (to the final PR at 12-27T01:16). **Saved: 26 to 50 wall hours, a third to a half.** The top of the range leans high, because repair windows hold some other work.

### Criterion 4, bullet by bullet

- **Each action classed.** `R/ledger/orchestrator_actions-judged.csv`, by `R/scripts/reader-b-judge.mjs`; the rule for each row is in `class_rule`, with `kind` and `flag`. Of 1,285: scripted bookkeeping 842 (65.5%), useful intervention 420 (32.7%), needless 23 (1.8%: 14 messages that woke a session which then did nothing, 5 corrections of its own messages, 2 CI re-runs that could not pass, the mistaken archive and its undoing). Inside "useful", 95 messages are merge-queue traffic ("PR X merged; merge the base; regenerate; you are next") and 107 tell one session what another's branch changed: useful as things stood, but work for a script or a shared record (B1). 111 bookkeeping rows are flagged `no effect`: lines of its own closing script that changed nothing on GitHub. Missed interventions are under B4, B5 and B7.
- **Answers checked.** Three, chosen because the kit's code could settle them, not by seed. n=258 (12-25T08:00, the gate counts an old failed `kit / pr` run): correct against `scripts/commands/gate.mjs` lines 18 to 21 and `checks.csv` for PR 306. n=754 (12-26T04:11, "The kit's gate refuses #407 alone, because #388 is no sub-issue of the plan"): correct against `linkProblems` in the same file. n=610 (12-26T02:08, "GitHub runs no checks on a PR that conflicts with the base"): agrees with how GitHub treats `pull_request` runs; not tested here. Not checked: its answers on game rules (n=436, n=677, n=1157), because each needs the ruleset at that commit and the SRD.
- **How long stuck sessions went unnoticed.** Measured (`idle.csv`): first action after a session went idle, median 42 s, 75th centile 6 minutes; "done" and "asking" sessions a median of 1 minute. Worker questions (`worker_questions.csv`): 34 turn-ends with a question; 14 answered, median 5.4 minutes, 90th centile 27, most 113; of the 20 unanswered, read by their last lines only, most are offers ("Should I archive this session?") and none left a session waiting. The long gaps are the usage-limit stops (B4). Nine finished sessions waited 22 to 78 minutes to be archived, at no cost.
- **Early against late, and across compactions.** Four compactions, each near 901k of context: 12-25T10:28, 12-26T00:53, 07:11, 15:19. Measured: `kit advance` ran 78 times, 76 of them before 12-26T02:30. Worker prompts grew from a median of 1,221 characters before the first compaction to 2,579 after. A workaround hardened and was then dropped: after the gate held PR 306 on an old failed run (12-25T08:00), "a `BREAKING CHANGE:` line ... must not begin with a code span" went into 32 worker prompts from 12-25T22:47 to 12-26T02:54 (`S/big/prompts/`) and into the standing check's text (12-26T00:02:22), then into none of the later prompts, and the same fault returned on PR 407 (04:02) and PR 465 (16:40). "You write no code" was broken at turn 19, before any compaction, so that was not forgetting.
- **Beyond its authority, or wrote code.** Listed by `reader-b-judge.mjs` (flags `wrote code`, `beyond the integration branch`): B8 (PR 274, n=80 to 91, 105, 110); `update_environment` adding host `2e.aonprd.com` (n=232, 12-25T04:22, after the owner's "add pf2e to the network"); ran tests itself in a worktree of `feat/182-batch-3` (n=765 to 767, 12-26T04:54); edited PR 465's description itself (n=1172, 12-26T16:47).

Its own account, read last (PR 471's body, `S/gh/core/pulls/pulls_471.7d96779f.json`): "The usage limit stopped the sessions more than once. Each went on where it was": true of the sessions, but twice it was the owner who restarted them (B4). "I closed three sessions too early. One lost two commits": the ledger shows 14 archived with a turn running (B7). Its cost table leaves out "this orchestrating session", which was the costliest single session ($218, 14.4%). The body does not say that 28 PRs were closed and carried by others, or that it wrote PR 274 itself (it lists #274 against #276).

### Criterion 9, bullet by bullet

- **Totals** (`reader-b-cost.mjs`; 186 sessions, $1,513; cache read 4,933M tokens, cache write 81.8M, output 17.8M, fresh input 1.24M). Cached reads are $716 (47%), cache writes $391 (26%).

| By role | Sessions | Cost | Share |
|---|---|---|---|
| Worker | 128 | $710 | 46.9% |
| Fixer | 32 | $283 | 18.7% |
| Orchestrator | 1 | $218 | 14.4% |
| Reviewer | 8 | $170 | 11.3% |
| Research or design | 11 | $91 | 6.0% |
| Batch or gathering | 6 | $41 | 2.7% |

  By model: opus high 44 sessions $496; sonnet medium 104, $428; opus medium 25, $282; the orchestrator (opus medium) $218; fable 10, $83; sonnet high 2, $7. By task type of a session's first issue: build $569, issues outside the flow $493, review $161, research $72. By lane: outside the flow $493, closing $189, 5e $137, questions $89, 5e classes $52, format $50, the rest $20 or less each.
- **Waste, by kind.** The kinds overlap (a repair window holds polling), so the rows do not add.

| Kind | Figure | How |
|---|---|---|
| Conflict repair | $177 to $198, 28 to 37 h | Estimated; B1 |
| Oversized context, orchestrator | $123 of its $218 was re-reading; $42 to $58 of it avoidable | Measured; replay estimated; B3 |
| Oversized context, children | 73 of 185 past 400k; $75 (14%) less if compacted at 300k | Replay, estimated |
| Polling and waiting | 1,485 of 15,317 calls, $85.5 of re-reading | Estimated; the count includes reads of CI and of `kit gate` |
| Turns that woke and did nothing | children 271 turns, $67; orchestrator 191, $83 | Measured |
| Waking finished sessions | 164 turns in 90 sessions, $27.76 | Measured |
| Failed runs | $11 (the one session that ended on the usage limit); work lost to early archives not priced | Measured; partly not checked |
| Repeated work at handovers | Not measured. 46 continuing sessions, but edits go through shell commands, so "tokens before the first edit" could not be found | |

- **Against the December report, same method** (`reader-b-waste.mjs`). T1, stop watching when green: **worked.** Post-work wake-ups fell from 14% of child spend ($44 of $311, 6 of them cold) to 2.1% ($27.76 of $1,295, none cold). T2, the budget hook: **worked as built, at a high setting.** 42 sessions handed over and no child session compacted, but 39% of child sessions still passed 400k (37% in December) and 64% of main-thread calls ran above 250k (50%). T2's note "look again if an orchestrator passes 300k": tripped 85 minutes in (turn 12, 12-24T22:04), and nothing looked. T4, write-spec splits: see lead 7; twelve tasks added later were scope the plan had not sized. T6, timeouts, left out: sleeps and poll loops are 613 to 831 calls (4.0 to 5.4%; 5.3% in December), so the share is unchanged. T3 and T5 are not mine to judge.
- **Models on similar tasks.** Not supported. Each kind of task got one model: all 13 classes and 5 spell groups went to sonnet at medium ($2.9 to $6.1 a class, $8.9 to $17.9 a spell group), the hooks to opus at high ($10.4 to $21.8). No task type was built by both. Faults cannot be charged back either: `introduced_by_pr` in `R/ledger/faults.csv` is empty. Per session, a sonnet worker cost $4.1 (median peak 321k) and an opus worker $8.6 (457k).

## 2. Findings, worst first

**B1. Thirteen classes and five spell groups ran side by side over one generated file, and landing them took a method the kit doesn't have.**
What happened: core keeps every recorded 5e match in one file, `data/matches/dnd-5e-2024.jsonl` (160 records), and any change to how 5e plays rewrites all of it. The flow fanned the work out; the kit's gate lands one PR at a time, and each landing put every other open PR back into conflict. The orchestrator ran a merge queue by hand (95 queue messages and 107 cross-session notes; 197 of its 244 messages arrived while the session was mid-turn, 171 of them read only at the next turn) and then invented batches (lead 1).
Evidence: `merges.csv` (156 base merges, 125 conflicted); `S/work/b/repair-windows.csv` (141 windows); orchestrator 12-26T02:07:06 and its Batch 1 prompt at 02:23 ("each regenerates all 160 records of `data/matches/dnd-5e-2024.jsonl`, so they conflict there one after another"); `prs.csv` rows 390, 400, 412, 419.
Cause: **core's own rules** first (one file per ruleset for generated records), then **the plan** (the lanes were drawn as independent), then **the kit** (no way to say that lanes share a generated file, and no way to land several green PRs together).
Cost: estimated $177 to $198 and 28 to 37 session-hours of repair, plus $41 of batch sessions; 12-26 00:00 to 06:00 PRs waited a median of 39 minutes from green to merged.
Certainty: counts measured; dollars and hours estimated, leaning high in hours.
Smallest kit change: a policy key in `.agents/kit.json`, read by `scripts/commands/gate.mjs` (`checkMerged`), naming generated paths and the command that rebuilds them (here `data/matches/**` and `npm run sim`). When the merge of the base conflicts only inside those paths, the gate rebuilds them in its own worktree, pushes that merge to the PR's branch and gates the result. The next build shows it worked if merges that conflict in `data/` alone fall from 51 to none, no session is started only to merge others' branches, and queue messages fall from 95.

**B2. At 100 sub-issues the plan could take no more, and the gate refuses a step PR that closes none: from 12-26T02:30 the kit's loop stopped fitting and the orchestrator ran the plan by hand.**
What happened: GitHub's limit was reached at 12-26T00:00 (orchestrator, 00:02:23: "The plan is at GitHub's limit of 100 tasks"). 75 issues then lived outside the plan. `kit advance` leaves their PRs alone ("left alone: PR #386 ..., which names no sub-issue of the plan", result at 12-26T02:36:32; `scripts/commands/advance.mjs` line 132), and `kit gate` refuses them (`linkProblems`, `scripts/commands/gate.mjs`). So each had to ride on a PR that also closed a sub-issue: after 02:35, 7 PRs carried 33 outside issues, PR 412 alone 13 sub-issues and 4 others in 242 commits and 26,552 added lines, squashed to one commit.
Evidence: `prs.csv` `closes` for #390, #412, #419, #421, #431, #440, #442; actions `kit advance` 76 of 78 before 02:30, `kit gate` direct 21 of 24 after 12-25T23:53; own scripts `closebatch.sh` (8 runs), `gm.sh` (6); message n=754.
Cause: **kit** (the gate's rule assumes every task can be a sub-issue), meeting a **platform** limit; the growth itself is lead 7.
Cost: the kit's record of the run stops at 02:30; the bundles' squash commits cannot be traced task by task; owner attention at the final PR. Not priced.
Certainty: measured.
Smallest kit change: in `scripts/commands/gate.mjs` (`linkProblems`) and `scripts/commands/advance.mjs`, count an issue as a task of the plan when the plan's flow block lists it, not only when GitHub holds it as a sub-issue; `kit plan` adds it to the block when the sub-issue call is refused. The next build shows it worked if `advance` runs to the end and no PR closes issues of more than one task.

**B3. The orchestrator's context climbed to about 901k four times; $123 of its $218 was re-reading it.**
Evidence: `compactions.csv` (12-25T10:28, 12-26T00:53, 07:11, 15:19); `S/big/calls.csv` by 100k band (above 300k: $110 of $123); it passed 300k at turn 12, 12-24T22:04. Each check-in turn re-read the whole conversation, and 191 of its notified turns did nothing ($82.75).
Cause: **kit** (the December report left the orchestrator out of T2 with "look again if an orchestrator passes 300k"; the skill keeps the run's state in the conversation), with the **platform's** threshold (901,600).
Cost: estimated $42 (compact at 500k) to $58 (at 300k) of $123; and the forgetting in criterion 4.
Certainty: band costs measured; savings by replay, estimated.
Smallest kit change: `skills/sentinel/SKILL.md`: a step that writes the run's standing notes as one comment on the plan and hands over to a fresh orchestrator at a set size, as the budget hook does for workers. The next build shows it worked if no orchestrator call runs above 400k.

**B4. Three usage-limit stops cost about 4.2 hours, and twice only the owner restarted the run.**
What happened: (1) 12-24T20:55 to 21:12, restarted from a session the owner opened on a phone (`session_01A6r7rGqHZfNRGaeeRCLUAV`). (2) 12-25T04:52 to 07:31: the orchestrator's 05:00 check-in died on the limit (turn 54), so no next check was ever scheduled; the limit reset at 07:10 and nothing ran until the owner typed "Something went wrong while you were working. Please continue from where you left off." at 07:31. (3) 12-26T12:37 to 13:54: this time it warned 8 sessions at 11:55 and its own check at 13:54 resumed three.
Evidence: `turns.csv` rows with status 429; `owner_messages.csv` 12-25T07:31; orchestrator turns 54 and 55.
Cause: **platform** (the limit), and **kit**: the skill schedules the next check as the last act of each turn, so a turn that dies leaves none.
Cost: 4.2 wall hours measured; two owner interventions.
Certainty: measured.
Smallest kit change: `skills/sentinel/references/claude-code.md`: keep one repeating check for the run instead of arming a single one each turn (or arm the next check first in the turn). The next build shows it worked if work resumes within one check interval of a limit's reset with no owner message.

**B5. The gate counts an old failed `kit / pr` run on a head that has since passed.**
What happened: `ciState` fails a PR on any completed run that did not succeed, and a description fixed seconds after opening leaves the first failed run on the commit. Eight PR heads held both a failed and a passed `Kit pr` run (#306, #318, #320, #333, #345, #346, #407, #465). Two re-runs could not pass, because a re-run reads the old description (n=256 and n=1177; `checks.csv` shows new failures at 12-25T07:59:38 and 12-26T16:48:38). The cure each time was a new commit.
Evidence: `scripts/commands/gate.mjs` lines 18 to 21, the same at kit commits `0d7fac3`, `765289b` and `87c303c`; orchestrator messages n=258, n=343, n=1178.
Cause: **kit.**
Cost: three held merges that I can point to (#306, #320, #465), pushes made only for fresh checks (each a CI run of 5 to 8 minutes), a workaround in 32 prompts. Small in dollars.
Certainty: measured.
Smallest kit change: in `ciState`, keep the latest run of each check name before testing conclusions. The next build shows it worked if no head with a later passing run is refused.

**B6. The run's state lived in scheduled-task prompts and scratch files.**
What happened: the standing check's text (4,000 to 5,000 characters, rewritten 111 times) and three more scheduled tasks held "how to run the kit, costs in tokens, and the ids of all older notes" (check text, 12-26T00:02:22); scripts and notes sat in the orchestrator's scratch folder. It wrote two comments on the plan in 54 hours (12-26T10:19 and 10:21).
Cause: **kit** (the skill says state lives on GitHub, but only `kit advance` writes any, and it stopped at 02:30), and **model**.
Cost: a replacement orchestrator could not have continued from GitHub on 12-26. Not priced.
Certainty: where it wrote is measured; "could not continue" is my judgment.
Smallest kit change: the same comment as B3.

**B7. Fourteen sessions were archived while a turn was running.**
Evidence: `idle.csv`, rows with `archived_before_idle_at` and no `last_turn_end`: yd2JWy, TghGF8, uPWrHe, soeytp, zJhrxZ, VCgHEY, Rjy2V7, 74749X, in4kSv, 4rWv3f, NoAE85, cJPtrL, cvde61; and eiRq4q, archived at 12-26T09:16 with two commits unpushed and brought back at 09:17 (n=1004, n=1005; its own words: "This is the second time today"). Three at 02:54 to 03:00 follow the batch decision ("stop following the base"). The last words of in4kSv and cJPtrL show finished work. Intent for the rest unknown.
Cause: **model**, and **kit**: the skill's archive step has no check that the session is idle.
Cost: its own estimate for eiRq4q, "about 15 minutes of work"; the others not priced.
Certainty: that the archive came before any end of the turn is measured; that it cut work short is inferred, except for eiRq4q.
Smallest kit change: `skills/sentinel/references/claude-code.md`: read the session's status before archiving, and archive only an idle one. The next build shows it worked if `idle.csv` has no such rows.

**B8. The orchestrator wrote a code change and merged its own PR.**
What happened: after the owner's "Raise the limits much higher. They're getting in the way." (12-24T22:37) and worker QCWuHU's refusal to take the decision from another session, it edited `docs/architecture.md`, `docs/ci.md`, `scripts/check.ts` and `tests/bench.test.ts` with `sed`, pushed `claude/trusting-noether-6la3w6`, opened PR 274 and merged it through the gate (n=80 to 93, 105, 110, 113). Issue #276 was filed after the PR. The owner also typed to the worker at 22:45.
Cause: **model**; the skill's rule ("You write no code") was in force and clear.
Cost: small; a rule broken two hours in, and a check's limit changed by the session that merges.
Certainty: measured.

**B9. The plan under-described the work** (lead 7): 105 issues after the start, and a 5e chain that ran one to three sessions at a time for 20 hours (12-25T03:06 to 23:05) while the work that later ran side by side waited behind it. Cause: **plan**. The orchestrator's splits (#313, #324, #335: "so that ... don't wait") were the repair. Certainty: the chain's timing is measured; that an earlier split would have shortened it is my judgment.

## 3. What went right

- **W1. Ready tasks started at once.** Median 0.02 h from ready to started over 98 tasks (`S/work/b/tasks-timing.csv`). Kit: `kit advance`.
- **W2. Every merge went through the kit's gate.** 78 PRs, 78 squash commits, no direct or forced push to the integration branch (`merges.csv`, `branches.csv`); even its own `gm.sh` ends in `kit gate <pr> --merge`.
- **W3. The December wake-up fix held** (T1): 2.1% of child spend, none cold.
- **W4. #342 and the class prompts.** At 12-25T21:11 the orchestrator added a task to "make room" so that classes touch only their own files; the Barbarian then "changed only its own files, two lines of a shared test, and the recorded matches" (12-26T02:07:06), which is what made batches safe.
- **W5. The third usage-limit stop needed no owner.** Warning at 12-26T11:55 to commit and push; its own check at 13:54 resumed three sessions.
- **W6. The budget hook bounded workers.** 42 handovers; no child session compacted, and all but two peaked under 560k (`sessions.csv`, `compactions.csv`).
- **W7. When its own gate run failed (out of memory, then three timeouts, 12-26T03:29 to 03:37) it did not merge PR 400** ("I don't merge past a failing test"), started #388 for the cause and folded the work into the next batch.

## 4. Leads

**Lead 1, batch PRs: confirmed.** Who and when: the orchestrator alone, with no owner message, at 2026-12-26T02:07:06 (turn 151): "So I'll merge the finished classes in batches." It corrected its instructions a minute later (n=610) and started Batch 1 (`ectgwp`) at 02:23. Batches: #390 (3 PRs, merged 02:54), #400 (never merged), #412 (18 PRs, merged 05:58), #419 (6, merged 06:23); 27 PRs carried by them and #426 by #431. Cost: 6 sessions, $41, 5.7 h; 111 closing lines with no effect; one squash commit for many tasks. Saving, estimated: landed one at a time, each of the 27 carried PRs needed at least one more merge-and-regenerate round (median 9 minutes, about $1.30 to $1.40 a round), and each landing would have undone the others, so 27 rounds is the floor and several times that is likely. Cause: how core stores recorded matches, met by the plan's fan-out and the kit's one-at-a-time gate (B1), and after 00:00 by the sub-issue limit (B2).

**Lead 7, plan growth: confirmed, and mostly defects.** Rule in `R/scripts/reader-b-growth.mjs` (first that fits; output `S/work/b/growth.csv`): 105 issues were filed after the orchestrator started.

| Class | Count | Of which sub-issues |
|---|---|---|
| Defect in built code | 68 (65%): 30 from a review, 38 found by a later session | 12 |
| Discovered only by building (a limit met, a capability a later task needed) | 15 (14%) | 5 |
| Foreseeable from the spec as it stood | 12 (11%) | 9 |
| Owner-added | 10 (10%) | 4 |

Foreseeable: #313, #324, #335 ("Split from"), #325 to #329 (the spells, "about 108 units for 50 spells" each, so some 540 units the plan had not sized), #365, #369 ("what the spec has left that no sub-issue names"), #391, #402. Six of the 30 "from a review" (#350 to #354, #356) are hooks that #232's review asked for before the classes: part fault, part missing capability. Filed by: orchestrator 37, workers and fixers 43, reviewers 21, research 3, owner 1. Sample of 16, seed 472, drawn by class in proportion (#276 #423 #328 #325 #451 #364 #353 #457 #375 #445 #434 #348 #448 #459 #307 #341): I read the first 1,000 characters of each, not each in full. 15 agree with the rule; #348 is a slow test, so "by building", not a defect. Four hand corrections are in the script with reasons.

## 5. Earned nothing

- **`send_later`**, which the skill names for the next check: 4 uses against 130 of the trigger tools.
- **"State lives on GitHub"** in `skills/sentinel/SKILL.md`: shaped nothing after 12-26T02:30 (B6).
- **`kit next`**: 14 read-only runs; I found nothing that followed from them.
- **Re-running a failed `kit / pr`** (2 times): cannot pass (B5).
- **The flow's `revise` step** for #252: the orchestrator ran ten fix sessions side by side on `review/mends-*`, gathered them into PR 465, then a "Second look" and a third review, not one fix session and one fresh reviewer.
- **The note on T2** ("look again if an orchestrator passes 300k"): nothing reads it.
- Not checked: whether lanes shaped any scheduling choice.

## 6. Samples and limits

- Seed 472, `sample()` in `R/scripts/reader-b-lib.mjs`. Lead 7: 16 issues, listed above. Messages: 26 of the "coordination" kind, to test the rule (n=486 498 526 527 558 560 663 665 709 732 734 773 937 939 999 1068 1070 1072 1085 1089 1104 1123 1137 1149 1241 1258).
- Not sampled as planned: repair windows (the hours are an upper-leaning estimate, and one window, XdXe4A's 175 minutes, is known to hold a usage-limit stop); the orchestrator's answers on game rules.
- Not read: Reader A's and C's findings. Transcripts read: only slices of the orchestrator's (`S/notes/reads.md`).
- Could not attribute: faults to the PR or model that made them; the cost of handover re-orientation; the size of the platform's limit on running sessions; the intent behind most of the mid-turn archives.
- The message kinds in the judged file come from patterns on the text, so the "queue" and "coordination" counts are within a few rows, not exact.
- Scripts: `R/scripts/reader-b-{lib,cost,prices,waste,tasks,critical,merges,prflow,concurrency,repair,repair2,msgs,growth,judge}.mjs`. Working tables: `S/work/b/`.

## Addendum (written after the hand-in; nothing above was changed)

Three gaps closed at the coordinator's request. Where a number here differs from one above, this one is the later and better one.

### A1. Models on similar tasks (criterion 9, last bullet)

Method (`R/scripts/reader-b-models.mjs`): each row of Reader A's `R/ledger/faults-judged.csv` that names a PR in `introduced_by_pr` is joined to that PR, to the sessions that built it (the session that opened it, and those whose title names an issue it closes), and to their model. A row that names k PRs gives each 1/k of itself and of the fix cost Reader A wrote beside it. 81 rows name a source; 59 trace to a PR merged in this build (the rest are older than the build, the spec, or unnamed). A row is a fault or a bundle of faults, so the counts are rows, not faults.

**No fair comparison exists, because the flow gave each kind of task to one model.** Nodes of the flow as it stands (`node reader-b-models.mjs --lanes`):

| Model | What it was given |
|---|---|
| sonnet, medium | 5e shared modules 14, classes 13, fixtures 9, format 8, decisions 6, items 5, spell groups 5, closing 4, fixes 3, hooks 1 |
| opus, high | specs ("questions") 4, hooks 5, format 3, runtime 2, casting 1, fixes 1, decisions 1, and the 3 reviews |
| sonnet, high | format 1, decisions 1 |
| fable, high | 9 research spikes |

Sonnet built the game rules, which two reviews then held against the SRD (#232 and #252 half B). Opus built specs, the format and hooks, which were reviewed less and differently. With that said, the totals for the flow's build tasks, batches and PRs outside the flow left out:

| Model of the PR | PRs | Build cost | Lines added | Fault rows traced (severe / moderate / minor) | Fix cost named | Build and fix | Rows per 10,000 lines | Build and fix per 1,000 lines |
|---|---|---|---|---|---|---|---|---|
| sonnet, medium | 47 | $230 | 89,582 | 43.0 (8.3 / 25.2 / 8.5) | $214 | $444 | 4.8 | $5.0 |
| opus, high | 17 | $167 | 18,936 | 2.4 (0.4 / 1.5 / 0.5) | $7 | $175 | 1.3 | $9.2 |

The three batch PRs (#390, #412, #419: classes and spells by sonnet, with some opus work inside) carry 8.8 more rows and $26 of named fixes; they cannot be split by model. Read plainly: sonnet's work drew fixes that cost nearly as much again as building it (93%), opus's 4%, and sonnet still cost about half as much per line landed. That is not a verdict on the models: the tasks differ, and so does how hard each was looked at. "Fix cost named" is a floor, since 28 rows say "0 sessions" where a mend rode in a PR charged to another row.

The two places where both models did the same kind of work are too small to carry a conclusion:

- **Format lane, one reviewer (#203).** Opus high: 3 PRs, $20.5, 5,197 lines. Sonnet medium: 7 PRs, $11.7, 15,999 lines (11,567 of them one mechanical split, PR 254). The review's first report (7 findings, one row) names five PRs: two of opus's three (#285, #289), two of sonnet medium's seven (#272, #283) and sonnet high's #266. The findings are not split by PR.
- **What review #232 asked for, same day, same modules.** Opus high: 6 PRs (hooks, and "what a creature is told"), $89.9, 9,240 lines, 1.5 rows later, $9.70 per 1,000 lines. Sonnet medium: 2 PRs (#368 movement hooks, #377 areas), $8.8, 1,077 lines, no row later, $8.20 per 1,000 lines. Two PRs is not a sample.

Certainty: the join is measured; the per-PR shares are a rule, not a finding of fact. Cause of the gap: **plan** (the flow names a model per lane and never puts two on the same kind of task). If the owner wants this answered next time, the plan must give one lane's like tasks to both.

### A2. Lead 7: the 16 sampled issues, now read in full

Read whole (bodies from `S/gh/core/issues/`). Two classes change, both from "defect" to "discovered only by building":

- **#353** is hooks the classes need ("Let a class change a casting before it is offered"), named by a review before the classes were built: a missing capability, not wrong behavior.
- **#348** is a test whose cost grows with the ruleset (already noted above, not yet applied to the counts).

The other 14 stand. Two notes from the full bodies: #423 is the owner's design for after this plan ("nothing here goes into plan #182"), so it is growth of the backlog, not of the build. #307 is scope of #219 that its builder left "because `rulesets/dnd-5e-2024/` was being changed at the same time": work put off by a clash between lanes, which belongs with criterion 3's missing edges.

Corrected counts (`reader-b-growth.mjs`, with the two corrections and their reasons in the script):

| Class | Count | Of which sub-issues |
|---|---|---|
| Defect in built code | 66 (63%) | 11 |
| Discovered only by building | 17 (16%) | 6 |
| Foreseeable from the spec as it stood | 12 (11%) | 9 |
| Owner-added | 10 (10%) | 4 |

A second check: Reader A classed the same issues independently (`is_defect` in `faults-judged.csv`). Mapped to my four classes, we agree on 88 of 105. Nine of the 17 differences are issues my rule calls defects and Reader A calls gaps or a speed problem (#317 #321 #340 #343 #344 #366 #427 #444 #462). So the honest range is **56 to 66 defects (53 to 63%)** and 17 to 26 found by building. "Confirmed, and mostly defects" stands. My rule errs in one direction: it calls a missing capability a defect when a review or a later session reported it.

### A3. B1's repair cost, sampled and tightened

Method (`R/scripts/reader-b-repair3.mjs`): inside each of the 141 conflicted windows, every stretch of time goes to the kind of the call it belongs to (merge and other git, regenerating the matches, the full check and tests, waiting on those, edits to a file the merge reported in conflict, other edits, reading, idle between turns). Sample: 12 windows, seed 472, each read call by call (`node reader-b-repair3.mjs --sample 12 --print`):

KgecGp 12-24T23:18 and 23:23; Jd2BCB 12-25T23:43; uPWrHe 12-26T00:43; CxWQHR 01:06; Rj23N1 01:23 and 01:34; UGgMSu 01:23; TghGF8 01:57 and 02:12; sWUAKN 02:36; 6d5KSu 12:01.

What they held, by reading: nine are repair from end to end (merge, settle the conflicts, regenerate, run the check, wait for it, push). TghGF8 did two whole rounds back to back, 33 minutes, because the base moved while its check ran, and began a third at 02:30. sWUAKN's 10 minutes are one more round after three full checks of its own. CxWQHR had to rename a field after the merge (`drains` to `withers`): a second name clash. Three are not repair as I had counted them: Jd2BCB's 17 minutes are mostly its own closing work (docs, `kit verify`) around a conflict in the match file alone; uPWrHe's window holds that session's first regenerate and full check (11 of its 16 minutes), due with or without a merge; 6d5KSu is a gathering session, whose whole cost I had already counted under batch sessions.

Those three kinds of over-count, measured over all 141 windows (attributed time 39.0 h; the 37.4 h above is the same windows with overlapping calls counted once):

| Inside the conflicted windows | Hours | Re-read cost |
|---|---|---|
| Repair that only the merge caused: git and conflict edits everywhere, and regenerate, check and waiting in any window opened after the session had already run a full check | 16.2 | $31.0 |
| Regenerate, check and waiting in the 52 windows opened before the session's first full check: due anyway | 10.3 | $21.0 |
| Other edits, reading, other: partly mending what the merge broke, partly the session's own work | 5.7 | $36.3 |
| Batch and gathering sessions (11 windows; counted twice above) | 2.3 | $4.1 |
| Idle between turns | 4.4 | none |

**Tightened: 16 to 22 session-hours and an estimated $60 to $145** (the low end counts only the first row; the high end adds all of the third). The dollars take the same shares of the earlier $177 to $198 as the rows have of the re-read cost. **The figure above (28 to 37 hours, $177 to $198) leaned high by about 40% in hours and by a quarter to two thirds in dollars.** The floor by re-reads alone is $31 to $67.

What follows from it:

- **Criterion 3's sums change.** Putting the lanes back together: 16 to 22 h of repair, 5.7 h of batch sessions, 0 to 10.6 h of clean merges (not re-examined, and likely to lean high the same way): 22 to 38 session-hours and about $145 to $230 (10 to 15% of spend), not 33 to 53 hours and $260 to $285. Less overhead means more of the 125.7 active hours was real work, so the same tasks in order would have taken longer: 94 to 115 h. **Time saved: 41 to 62 wall hours**, not 26 to 50. On that, I move criterion 3 from 5 to **6**: the saving now clearly exceeds the hours spent putting lanes back, but 125 of 156 base merges still conflicted and landing the work still took a hand-run queue and a method the kit lacks, so it stays in "works, with clear problems".
- **Criterion 9's waste table:** conflict repair is $60 to $145, 16 to 22 h.
- **B1's fix reaches a quarter of the conflicts, not all.** Only 35 of the 141 windows (and 51 of the 205 conflicted merges) had a conflict in the match file alone. The other three quarters also conflicted in shared files: `modules/magic.yaml`, `modules/combat.yaml`, `ledger.yaml`, `docs/rulesets/dnd-5e-2024.md`. A gate that rebuilds generated files removes the first kind. The second kind is the plan's to prevent (lanes that write their own files, as #342 arranged for the classes) or needs batches. B1's cause order stands; its "smallest kit change" should be read with this limit.
- Lead 1's saving per round is unchanged (it used the median window, 9 minutes).

Certainty: the kinds are assigned by patterns on each command, checked against the 12 windows read; one pattern was corrected after reading (a wait written as `while pgrep`). Hours are measured under that rule; dollars are estimated.

Scripts added: `R/scripts/reader-b-models.mjs`, `R/scripts/reader-b-repair3.mjs`; `reader-b-growth.mjs` changed (two corrections).
