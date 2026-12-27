# Skeptic: working

I built, reviewed, orchestrated and read none of this before the Readers handed in. `S` is `/tmp/claude-0/s/823107305685/scratchpad`, `R` is `/home/user/agent-kit/reports/2026-12-27-core-v3-build`. My scripts are in `S/work/sk/`. Times are UTC.

Verdicts: **stands**, **stands with changes** (what changed), **falls** (why). "Deep" means I reopened the evidence and recomputed; "quick" means I checked one or two cited items only.

Entries are appended as each is settled.

## Slip of my own

At about 22:08Z I reran `R/scripts/reader-b-repair.mjs` to check its numbers. It writes `S/work/b/repair-windows.csv`, a file of Reader B's. The script is deterministic and its printed counts matched B's (141 windows, 37.4 h), so the content should be the same, but I changed a file that was not mine. After this I read a script for writes before running it.

## Reader A

**A1 (final review first reader of 57% of 5e rules). Stands. Deep.**
- Recounted with `git ls-tree` + `wc -l` over `rulesets/dnd-5e-2024/**/*.yaml`: 0 at `5909876`, 24,180 at `30583ea`, 56,483 at `0a9c4be`, 62,180 at `af177c6`. (56,483 − 24,180) / 56,483 = 57.2%. Matches.
- Reran `reader-a-groups.mjs`: the seven groups from half A to PR 469 are 35 sessions, $430.97; build total by A's rule $1,506.28; 28.6%. Matches.
- Unit caveat: "57% of the rules" is lines of YAML under the 5e ruleset, content files included (spells, monsters), not only rule modules.
- Cause test: `skills/write-spec/SKILL.md` had the one-line review rule at the commit the planner could load; the plan followed it. Would the change have prevented it? It would have put a review after the classes landed (PR 412, 12-26T05:58Z). A's own per-item prices ($1.2, $1.3, $1.8) say an earlier review does not make each fault cheaper; what it saves is work built on faulty rules (PR 467, $38.60) and an unread last round. So the saving is tens of dollars and hours, not the $431. Kept as the worst finding because of what was severe and late (3 severe groups at the final review, 2 after), not because of its price.

**A2 (reviewers told to mend) and C3 (same, plus the hook). Stand; merged into one. Deep.**
- Prompts reopened: `YoAj7c` line 16 and `hZy3gR` line 19: "a small fault that is plainly wrong, you may mend on a branch of yours, test first, with a commit for each"; `yAyNxW` line 14: "mend it, test first, on `review/252-second`, which you may push". All three start `kit-role: reviewer`. The five stage reviewers start `kit-role: review` and carry "Report only: change no file".
- Hook pattern reopened at `0d7fac3` and `87c303c`: `/^kit-role: (worker|review)\s*$/m` in `budget.mjs:17` and `context.mjs:39`. `reviewer` does not match.
- `review-build/SKILL.md:8` "Change nothing" present at both commits.
- Peaks from `sessions.csv`: 646,386, 655,273, 495,894. The third never reached 500k, so the hook's absence cost nothing there; it mattered for two sessions.
- Counter-check on harm: no fault is shown to have escaped because a reviewer mended. The loss is independence, and the second look's own six commits went into PR 469 with no reader after. Cause: the orchestrator's choice (model); the kit's share is that a prompt can overrule a skill and the hook is silent on an unknown role.
- 22 commits: not recounted commit by commit; the three pushes and branch names are in `session_writes.csv` per A and C independently. Marked as the Readers' count.

**A3 (four sets of fixes with no review after). Stands. Deep on (c) and (d), quick on (a) and (b).**
- `prs.csv`: PR 440 created 08:56:25Z, merged 10:28:28Z on 12-26, +2,041; `YoAj7c` and `hZy3gR` created 09:51:37Z and 09:51:40Z. PR 467 merged 21:49:14Z (+1,859), PR 469 merged 12-27T00:44:31Z (+1,897), PR 471 opened 01:16:39Z. 1,859 + 1,897 = 3,756.
- `sessions.csv`: the last reviewer session is `yAyNxW` (created 12-26T17:43:14Z). Nothing of role reviewer after it; the three later sessions are fixers (`xcBYLg`, `zJco23`, `SW4VXA`). So no session read PR 467 or PR 469 after they were written.
- Not ruled out: that `/code-review` or `kit verify` inside the fixers' own sessions read those diffs. That is not an independent read.
- (b) rests on `orchestrator_kit_lines.csv` and Reader C's independent note in `reads.md`; not reopened by me.

## Reader B (part)

**B5 (gate counts an old failed run). Stands. Deep on the code, quick on the eight PRs.**
- `gate.mjs` `ciState` at `87c303c`: `runs.filter(run => run.status === 'completed' && !['success','neutral','skipped'].includes(run.conclusion))`, no grouping by check name. Any completed failed run on the head commit fails the gate, whatever ran later.
- Not retested against GitHub: whether `/commits/{sha}/check-runs` would already hide the older run. The orchestrator's own messages (n=258, n=343, n=1178) say it did not.

**B8 (orchestrator wrote code, PR 274). Stands. Deep.**
- `orchestrator_actions-judged.csv` n=82 to 91: four `sed -i` edits (`docs/architecture.md`, `docs/ci.md`, `scripts/check.ts`, `tests/bench.test.ts`), a commit, a push of `claude/trusting-noether-6la3w6`, `pr_created`. `prs.csv` row 274: +8 −8, 4 files, merged 12-24T22:52:06Z, closes #276.
- Context B gives and I keep: the owner had said "Raise the limits much higher". The decision was the owner's; the code and the merge were the orchestrator's.

**B7 (14 sessions archived mid-turn). Stands with changes. Deep.**
- `idle.csv`: 13 rows with `archived_before_idle_at` and no `last_turn_end`, plus `eiRq4q`. Count holds.
- Changed: "archived while a turn was running" is not "work cut short". Last words show at least six were mid-task (`TghGF8` "Searching for it", `zJhrxZ` "Resolving", `yd2JWy`, `4rWv3f`, `NoAE85`, `74749X`), three of those in the minutes after the batch decision, where stopping them was the point. Two had finished. One (`eiRq4q`) is the orchestrator's own stated mistake.
- Checked for loss: the three branch tips no merged PR holds (`9d2a437`, `7ff5519`, `fab0e3a`) are a re-recording of matches, a two-file test tweak that landed by another commit, and a merge. No content lost that I could find.
- The proposed change ("archive only an idle one") would also block the deliberate stops. Reworded: interrupt, wait for the turn to end, then archive.

## Totals

`sessions.csv`, 186 sessions. Sum of `result_cost_usd` $1,493.29; of `platform_cost_usd` $1,482.57; of `turns_cost_usd` $1,461.50; A's rule (result, else platform) $1,506.28; B's rule (largest of the three) $1,512.54. The report says "about $1,510" and marks it measured, with the range. Shares differ by under half a point between rules.

## Reader A (rest)

**A4 (same kinds of fault came back). Stands. Quick.** `prs.csv`: PR 377 (the zones fix) merged 12-26T01:55:15Z, PR 376 (which brought #424) merged 02:35:36Z, so the order A gives holds. The five kinds rest on A's reading of three review comments, which I did not reread. The proposed change is prose in a skill; prose rules are the ones this build set aside (C's criterion 7), so its effect is uncertain. Kept, ranked below the enforced changes.

**A5 (one session wrote the rule and its test). Stands as a plan and core finding, no kit change. Quick.** Not reopened.

**A6 (review #232 passed over #443). Stands. Quick.** `faults-judged.csv` row 443: introduced by PR 302 (merged 12-25T04:18Z, before `30583ea`), found by the final review. Merged with A4 for the change (both are lines in `review-build`).

**A7 (5e speed given up in steps) and lead 6. Stand. Quick.** A's bench log exists (`S/work/a/bench3.log`, exit 0). PR 471's item 18 reopened: "a decision takes 10 to 20 thousandths of a second against 10". Not a kit finding.

**A8 (owner told a "Done when" line was met). Stands. Deep.** Reopened in the orchestrator's transcript, 12-26T09:24:12Z: "That meets the last part of your plan's definition of done." PR 471 item 19 reopened: "One goal of the plan isn't met as written." No kit change; kept under criterion 4.

**A9 (faults filed outside the plan sat until the end). Stands, small. Quick.** Folded into the finding on the 100 sub-issue limit (B2): same cause, an issue the flow cannot see.

**A's "went right" R1 to R8. Stand. Quick,** except R8, deep: A's logs reopened (`check.log` exit 0 in 12 m 37 s; `perft.log`, `properties.log`, `wild.log`, `bench3.log` all exit 0). I did not rerun them.

**Criterion 2's shares, recounted** (`S/work/sk/faults2.mjs` on `faults-judged.csv`): 88 fault rows; first found by a builder 36, review #232 11, docs audit 8, review #203 3, final review 23, after it 4 or 5, other 2 or 3. Severe: 12 rows, 3 found by the final review and 2 after. Within one or two rows of A's table (my text patterns, A's reading). The 58% in A's score line is of listed items (about 240 of 410, estimated, and half B's 170 items dominate it); by rows it is 28 of 88, 32%. Both are kept, with the unit named.

## Reader B (rest)

**B1 (lanes over one generated file) with C5 and leads 1 and 2. Stands with changes. Deep.**
- Reran `reader-b-merges.mjs`: 156 base merges, 125 conflicted; 113 other merges, 80 conflicted; 51 conflicted in `data/` alone; 668 files. Reran `reader-b-repair.mjs` and `repair2`: 141 windows, 37.4 h, $177 to $198. Matches.
- Changed, cost: B's addendum cuts repair to 16 to 22 session-hours and $60 to $145, after reading 12 windows call by call. I had reached the same doubt independently: a window runs from the merge to the next push, so it holds a full check (12 minutes at the end of the build) and the session's own work. I did not rerun `reader-b-repair3.mjs` (it writes a file of B's); I checked its arithmetic only.
- Changed, cause: B says the kit had "no way to say that lanes share a generated file". It had the rule in prose: `write-spec` at `87c303c`, "Split where nothing is shared. Sessions that can run at the same time change different files. Where two would edit the same one, move that edit into the foundation before them or the session that joins them." The plan did not apply it to a file every lane regenerates. So: core's shape, then the plan against a kit rule that nothing checks, then the kit's one-at-a-time gate.
- Changed, fix: the gate rebuilding generated paths reaches the 51 of 205 conflicted merges that were in `data/` alone (B's addendum says the same). The rest needs lanes that write their own files (what #342 did by hand) or a carrier PR.
- C5's "34 PRs closed unmerged and carried by batches" is wrong by `prs.csv`: 34 PRs have a carrier, but 6 of those carriers are early step PRs (269, 298, 299, 300, 305). Closed unmerged and carried: 28 (27 by batches 390, 412 and 419, one by PR 431), which is `recount.csv`'s figure and B's.

**B2 (100 sub-issues; the gate refuses a PR that closes none). Stands. Deep on the code.** `linkProblems` at `87c303c` returns a problem unless a `Closes` number is among `subIssues(plan)` or the PR is a review's fix. `advance.mjs:132` prints "left alone: PR … which names no sub-issue of the plan". `recount.csv`: 100 sub-issues. My recount of `kit advance`: 78 runs, 75 before 12-26T02:30 (B says 76), the last at 10:28:44Z; `kit gate` direct 24, 21 after 12-25T23:53. The proposed change reuses what `linkProblems` already does for reviews (it reads the flow block).

**B3 (orchestrator context to 901k four times) and B6 (state in scheduled-task prompts). Stand; merged. Deep on B3, quick on B6.** `compactions.csv`: four rows, 899,724 to 901,486 before, about 168k after. `turns.csv`: the orchestrator's context first passed 300k at turn 12 (12-24T22:04:46Z). Its turns sum to $206 (its own last total says $217.54); 711M cache-read tokens in turns, 762M by the session's best count, so re-reading is $123 (B, main-thread calls) to about $150 at B's fitted price. 195 of its 333 turns made no substantive call, $89 (B: 191, $83). B6's "two comments on the plan in 54 hours" not recounted.

**B4 (usage-limit stops) and C8. Stand with changes; merged. Deep.** `turns.csv`: 19 turns ended on status 429 in 15 sessions, in three groups (12-24T20:49 to 21:03, 12-25T04 to 05, 12-26T12:37 to 13:15); the orchestrator's turn 54 died at 05:00:24Z. `owner_messages-judged.csv`: three "Something went wrong … Please continue" at 12-25T07:31:35Z to 07:31:38Z. Skill text reopened: step 4 "Schedule the next check and end the turn"; `send_later`, 20 minutes out.
- Changed, cost: the 4.2 hours are the platform's limit. The kit's share is the 21 minutes after the 07:10Z reset (the reset time is the Readers' reading; I did not find its source) and two owner interventions.
- Changed, fix: C8's wording ("when a turn ends on a usage limit, schedule one wake") cannot work for the turn that dies. B4's (one repeating check, or arm the next check first) can. The message text is the platform's "continue" wording, so "typed" may be a button; either way the owner acted.

**B9 and lead 7 (plan growth). Stand, with B's own corrected counts.** 105 issues after the start; 56 to 66 defects, 17 to 26 found by building, 12 foreseeable (11%), 10 owner-added. Not rerun (`reader-b-growth.mjs` writes a file). The 16-issue sample was read in full only in the addendum.

**B's "went right" W1 to W7. Stand. Quick,** W2 and W3 deep: 78 merged PRs, 78 first-parent commits (`recount.csv`); wake-ups below.

**Criterion 3's estimate, checked by hand:** 125.7 active child hours (reran `reader-b-concurrency.mjs`) − 16 to 22 repair − 5.7 batch − 0 to 10.6 clean merges = 87 to 104; + 78 gates of 5 to 8 minutes = 94 to 115 h in order; − 52.6 h = 41 to 62 h saved. The arithmetic holds. The assumption it rests on is not tested: that sessions run one after another take as long as they did side by side, with no gap between them and the same usage limits.

## Reader C (rest)

**C1 (sessions spent their budget reading before they built). Stands with changes. Deep.**
- Reran `reader-c-context.mjs`: first-call context median 91,464; 47 children reached 500k, median 27 minutes; rises after Bash calls 46.1M.
- Changed, cause: my `S/work/sk/rises.mjs` on `S/big/calls.csv`: of 51.1M tokens of context growth in child main threads, single rises of 20k or more (the whole-file reads) are 363 rises and 11.2M, 22%. Four fifths of the growth came in ordinary steps. "The model reads whole files" explains about a fifth. The rest is undetermined between task size (the plan), the size of core's files, and the 91k a session starts with.
- Changed, cost: C's own figures price a take-over at a median 3.15M cache-read tokens; the 46 take-overs read 258M cached tokens and wrote 7.9M before their first change: 5.2% of the build's cached reads ($716) and 9.7% of its cache writes ($391), so about $75, 5% of spend. "35 to 40 sessions a build would not have needed" is not shown.
- Changed, fix: a half-budget nudge is untested, and the same advice in 76 prompts changed nothing measurable (C's own count). Kept as a finding; its change is not among the ten.

**C2 (the v2.0.0 promise was never asked) and lead 8. Stands with changes. Deep.**
- Owner's message reopened: 12-26T10:19:14Z, "I don't really care about keeping v2.0.0 unchanged. I didn't develop anything with it. Let's flex on that rule".
- Changed, cause: the promise was not only in the spec. The planning session read it at 12-24T09:20:49Z from core issue 35, "Plan: v2.1.0 — the build-out", created 12-03 and closed 12-24T20:13Z: "without breaking any v2.0.0 contract … (Any change discovered to require a breaking change becomes its own major version rather than entering v2.1.0.)". It had stood in a plan for three weeks. Whether the owner once decided it cannot be told. So this is a standing decision that changed, carried forward unasked; the kit's share is small.
- Cost: small, by the build's own account (#464). Kept; its one-sentence change shares a line of the ten with A1 (same file).

**C3. Merged with A2 above.**

**C4 (the final PR kept about one owner call in nine). Stands. Deep on a sub-sample.** My `S/work/sk/owner2.mjs`: PRs 370, 298 and 311 have five "For the owner" items each; none of 13 key words from them ("Metamagic", "Beast Spells", "Words of Creation", "ruby", "deals the next", "discard pile", "shark", "varianceShare", "bettingRound" …) is in PR 471's body. PR 471's "For the owner" has 19 numbered items. Owner's message reopened: 12-27T08:26:38Z, "Merged. Post the 'for the owner' list and the smaller nits as an issue." "One in nine" is C's reading of eight PRs; my three agree with it (0 of 15).

**C6 (watching a PR woke sessions 215 times). Stands with changes. Deep.** `turns.csv`: 215 child turns woken by a GitHub event, 183 with no substantive call. Changed, cost: the 325M cache-read tokens are for all 215; the 183 read 221M and cost $32.71 (2.2% of spend), all 215 cost $49.41. And B's W3 measures the same thing from the other side: wake-ups after the work was done fell from 14% of child spend in December to 2.1%. So the December fix worked and about $33 is what is left. Its change is not among the ten: it saves 2% and takes the worker's own eye off its CI.

**C7 (messages to a session past its budget). Stands, small. Quick.** Consistent with B's independent count (171 of 244 orchestrator messages were read only at the next turn). Not reopened.

**C9 (tasks cut up by handing over). Stands as a plan finding. Quick.** Not reopened.

**C's "went right" R1 to R7. Stand. Quick,** R4 deep on three lines: `git blame` at `af177c6^2` puts `tests/dnd-warlock.test.ts:558` in PR 465's squash, `modules/characters.yaml:654` in PR 346's, `tests/dnd-aim.test.ts:112` in PR 431's; PR 401 (the Warlock, carried) names PR 412.

## Duplicates merged

| Kept as | Holds |
|---|---|
| Reviewers mended | A2, C3, lead 3 |
| Fixes with no review after | A3, part of C3 (PR 469) |
| Lanes over shared files | B1, C5, leads 1 and 2 |
| The 100 sub-issue limit | B2, A9, part of C5 (issues closed by hand) |
| The orchestrator's context and state | B3, B6 |
| Usage limits | B4, C8, B's W5 and C's R7 |
| Watching to green | C6, B's W3 (the same wake-ups, from the other side) |
| Kinds of fault that came back | A4, A6 |
| Tasks that did not fit | C1, C9, lead 5, B9 in part |

## Scores

| Criterion | Was | Now | Why |
|---|---|---|---|
| 1 Outcome | 7 | 7 | A's runs reopened; the final PR's lines reopened. |
| 2 Fault escape | 4 | 4 | Recount agrees. The unit is named (32% of rows, 58% of listed items). |
| 3 Graph and scheduling | 5 | 6 | B's own move after reading 12 repair windows: repair was $60 to $145, not $177 to $198, and the hours saved (41 to 62) are already net of it. I had the same doubt before the addendum. It stays at 6: 125 of 156 base merges conflicted, and landing took a queue run by hand. |
| 4 Orchestrator | 5 | 5 | B's evidence holds, and A adds three more of its choices (reviewers told to mend, #252 started before its blocker closed, a "Done when" line called met). |
| 5 Sessions and handovers | 6 | 6 | The cost of handing over is small (about 5% of spend), which argues up; only three handovers were read in depth, which argues against moving. |
| 6 Reviews | 5 | 5 | Holds. |
| 7 Rules in practice | 5 | 5 | Holds. |
| 8 The record | 7 | 7 | Three traces redone; C4 redone on three PRs. |
| 9 Cost | 6 | 6 | Repair is lower than first said; idle wake-ups and the orchestrator's re-reading are as B said. |
| 10 The owner's load | 7 | 7 | Messages reopened: 25, 16 decisions, 4 corrections, 5 chores. |

## Completeness

- All ten criteria scored. All eight leads answered: 1, 2, 3, 4, 5, 7, 8 confirmed; 6 confirmed in part (the misses are real; someone owned the total twice, then nobody).
- Bullets with no full answer in the Readers' files:
  - Criterion 3: whether each of the 122 edges added to older tasks was real (B: not checked).
  - Criterion 4: answers on game rules were not checked against the SRD (B: three kit answers only, not drawn by seed).
  - Criterion 5: 7 of the 15 sampled handovers were not read in depth; repeated work at handovers was not measured.
  - Criterion 7: C's table has 18 rules, not every rule in `process.md` and the skills; whether the stop hook and the session-start stamp ran cannot be told.
  - Criterion 8: 3 of 9 sampled PR descriptions checked against diffs; docs against code on two statements.
  - Criterion 9: December's T3 (parallel reviews that each learn the same forms) has no answer. T5 is answered in substance by C4. Models: no fair comparison (B's addendum).
- Counts: 37 numbered findings and "went rights" from the Readers (A1 to A9, B1 to B9, C1 to C9; A R1 to R8, B W1 to W7, C R1 to R7). Of the 27 findings: 19 stand, 8 stand with changes (B1, B4, B7, C1, C2, C5, C6, C8), none falls outright; parts fall (C1's "35 to 40 sessions", C5's "34", C8's fix as worded). The 22 "went rights" stand. See the report for what changed.

## The ten changes, and what was cut

Ranked by value for effort in the report: (1) `write-spec` review placement and the "keeps working" question, with `kit flow` printing what each review reads first [A1, C2]; (2) hooks read `reviewer`, speak on an unknown role, refuse commits in a review session [A2, C3]; (3) `gate.mjs` `ciState` keeps the latest run per check [B5]; (4) `sentinel` keeps one repeating check and handles a usage limit [B4, C8]; (5) a review node ends on a review, and a big report's fixes become sub-issues [A3]; (6) `review-build` names the check that finds the kind, and breaks invariants by a run [A4, A6]; (7) the gate and `advance` count a flow-listed issue as a task [B2, A9]; (8) `kit final-pr` writes every owner item to one issue [C4]; (9) a policy key for generated paths that the gate rebuilds [B1, C5]; (10) the orchestrator writes its notes to the plan and hands over at a set size [B3, B6].

Cut from the ten, each still named under its finding: the half-budget nudge (C1: untested, and the same advice in 76 prompts changed nothing); "don't subscribe under an orchestrator" (C6: $33); "no new work to a child past its budget" (C7) and "interrupt before archiving" (B7), both small and for the model; counts for list tasks in `write-spec` (C9); `Carries:` on a step PR (C5: change 9 and lanes with their own files come first).

## Checks added after the first pass

- `branches.csv`: 25 branches other than `main` never had a PR; 15 were carried by PR 465 (13 `review/mends-*` and the two halves' own), 3 each by PRs 440 and 442, 2 by 431, 1 each by 412 and 421. C's count holds.
- `kit claims`: the text appears in 19 transcripts, all eight reviewers' among them (a loose grep that also matches the skill's own text). A's "seven of eight reviewers" is nearer than C's "five runs". Left out of "Delete".
- PR 471's body reopened for six quoted lines (the Reviews line, "closed three sessions too early", "Each went on where it was", "Not every line of the 22 mended issues", "300 of 300", "isn't met as written"): all there as quoted.
- A workaround "dropped after a compaction" is not shown: it was last used at 02:54 and the fault returned at 04:02, between two compactions. The report says only that it was dropped.

## For the coordinator

- The report links `2026-12-27-core-v3-build/findings/skeptic.md`. This file is in `S/findings/`; copy it beside the readers' files.
- My counting scripts are in `S/work/sk/` (`lib.mjs`, `faults.mjs`, `faults2.mjs`, `prs.mjs`, `orch2.mjs`, `orch3.mjs`, `idle.mjs`, `cost.mjs`, `rises.mjs`, `own.mjs`, `owner.mjs`, `owner2.mjs`, `quick.mjs`). They read the ledger by absolute path and write nothing.
- `reports/README.md` has no row for this report yet. I did not touch it.
- The report ends with `<!-- review cost table -->` for you to replace.
