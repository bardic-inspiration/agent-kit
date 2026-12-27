# Reader A: outcome, fault escape, reviews

Reader A built, reviewed and orchestrated none of this. Criteria 1, 2 and 6; leads 3, 4 and 6.

Paths: `S` is `/tmp/claude-0/s/823107305685/scratchpad`, `R` is `/home/user/agent-kit/reports/2026-12-27-core-v3-build`. Core's final commit is `af177c6` (the merge of PR 471); the integration line is `git log --first-parent af177c6^2`, 78 commits from `d4e823b`. The orchestrator is session `session_01A6r7rDuWESmgJ46Y5gygyT` (`5gygyT`). Sessions are named by the last six letters of their id, as in `R/ledger/sessions.csv` (`short`). Times are UTC. Money is `result_cost_usd` from `sessions.csv`; the 186 sessions sum to $1,506.28, the orchestrator's $217.54 included.

Scripts of mine, all re-runnable: `R/scripts/reader-a-faults.mjs` (writes `R/ledger/faults-judged.csv` and prints the counts), `R/scripts/reader-a-groups.mjs` (cost by review and by its fix sessions), `R/scripts/reader-a-count-findings.mjs` (listed faults in #443 to #463), `R/scripts/reader-a-sample.mjs` (the seeded sample).

## 1. Scores

| Criterion | Score | In one line |
|---|---|---|
| 1. Outcome | **7** | The plan was delivered, and `check`, `perft`, `properties` and 60 random 5e matches pass at the final commit by my own runs. What is missing (half of one "Done when" line, 5e's speed, six open issues) is stated in the final PR. Not stated: that the last two fix PRs went to the owner with no independent read. |
| 2. Fault escape | **4** | Both sentences of the "Strong" line fail. About 58% of the listed faults that escaped their own PR were first found at or after the final review, and 5 of the 12 severe rows were. |
| 6. Reviews | **5** | Every review changed the outcome, cheaply and with almost no wrong findings. But the same kinds of fault came back after each one, the three last reviewers changed code because their prompts told them to, and four sets of fixes landed with no reviewer after them. |

### 1. Outcome: 7

**Which "Done when".** The body of #182 as cached in `S/gh/core/issues/`. One edit of that list was found in the orchestrator's tool calls: `toolu_01EUEV2uGPLVCtptK3ghy1cw` at 2026-12-26T10:19:24Z rewrote line 1 ten seconds after the owner's message of 10:19:14Z (`owner_messages.csv`; "Let's flex on that rule"). REST gives no history of an issue body, so an edit by another route can't be ruled out. I hold the build to the edited list: the owner decided the change.

**Each line, against `af177c6`** (worktree `S/wt-a-final`, `npm install`, then the commands named; logs in `S/work/a/`):

| # | Line | Verdict | Shown by |
|---|---|---|---|
| 1 | What v2.0.0 can no longer do is listed in the final PR | Met in form; completeness not checked | PR 471 has a `BREAKING CHANGE` list in six groups (`S/work/a/pr471.md` line 259). Half A drew its table from runs (comment 8091057792). The second look said the list in PR 465 had gaps (comment 8102151616); PR 471's list is a rewrite, and I did not test it against v2.0.0 documents myself. The PR says v2.0.0's logs were not tried ("Not checked"). |
| 2a | Every fixture ruleset ships agents, a behavior set, scenarios, recorded matches | Met | All 11 folders under `rulesets/` have `behaviors/` and `scenarios/`, and `check` replays `data/matches/<ruleset>.jsonl` for each ("Valid.", `S/work/a/check.log`). |
| 2b | Every mechanic two rulesets share is in the kit | **Not met**, and stated | Half A: "One shared mechanic went into the kit. Five that D&D and Pathfinder both have are still written twice" (comment 8091057792). PR 308 said so first; #307 held it and was closed by PR 440 all the same. PR 471, "For the owner" item 19. |
| 3 | Chess: perft, FEN, PGN | Met | `tests/chess-perft.test.ts`, `tests/chess-notation.test.ts` pass in `check`. `npm run perft`: all 22 published counts, to 197,281 positions, exit 0 in 7 min 5 s (`S/work/a/perft.log`). |
| 4 | Every 5e ledger unit has one of four statuses with a reason, and `check` holds it | Met, with #456 open in part | `check` prints "3230 units ... modelled 2722, stubbed 127, referee 220, excluded 161, unbuilt 0". #456 (units that "say what isn't so") is open for the monsters; PR 471 says so. |
| 5 | Twelve classes build legal characters level 1 to 20 by play, and survive export and import | Met by the tests in `check` | One test file a class (`tests/dnd-<class>.test.ts`, each with a build to level 20 by random seats and an export and import), and `tests/dnd-random.test.ts`. The wide search `scripts/builds.ts` was not run by me. |
| 6 | Stat blocks match their published numbers; no scenario defines one inline | Met by the tests in `check` | `tests/fixtures/dnd-monsters/` and `tests/dnd-content.test.ts:24`. I compared nothing with the SRD myself. The fixtures lacked skills and trait names until PR 465 (#450). |
| 7 | 5e and hold 'em behaviors use considerations, memory with decay, prediction, and pass the property tests | Met | `rulesets/{dnd-5e-2024,holdem}/behaviors/default.yaml` have `memory:` and `decay:`; `tests/dnd-properties-told.test.ts:31` and `tests/holdem-properties.test.ts:70` hold prediction, in `check`. `npm run properties`: exit 0 in 14 min 8 s, "Over 0.9: none. Never varies: none. Ignored: none" (`S/work/a/properties.log`). |
| 8 | No spec section names the plan; `npm run check` is green | Met | `grep` for `#182`, `v2.1.0`, `v3.0.0` in `SPEC.md` and `spec/` finds nothing. `npm run check` at `af177c6`: exit 0, 214 files, 6,492 tests, 12 min 37 s (`S/work/a/check.log`). |

**Dropped, deferred or redefined, and who decided.**

| What | Who decided | Where the owner was told |
|---|---|---|
| Line 1: from "every v2.0.0 document ... unchanged" to "what breaks is listed" | The owner, 2026-12-26T10:19:14Z | n/a |
| Line 2b: five mechanics stay written twice | An agent (PR 308, then the session of #307 in PR 440) | At 09:24:12Z on 2026-12-26 the orchestrator told the owner the one rule moved "meets the last part of your plan's definition of done". Half A said otherwise at 10:43Z, and PR 471 item 19 (the last of 19) says the goal "isn't met as written". |
| 5e's speed targets | Nobody: each step merged a small miss (A7) | PR 471 TL;DR and item 18; #462 open. My `npm run bench -- --seeds 3` at `af177c6` agrees: 5e compiles in 967 ms against 500; a decision takes a mean of 15.0 and 16.8 ms in `devils-court` and `ravine-bridge`, 9.9 and 10.0 in `pack-ambush` and `sunken-crypt`, against 10; every other game is inside its targets (`S/work/a/bench3.log`). Not in the PR: `ravine-bridge`'s slowest twentieth of decisions is at 59.8 ms against a target of 50. |
| Magic items that need hooks of their own (#397) | An agent (the builder of #366) | PR 471 "Not done, and next" |
| The monsters' ledger sentences (#456, in part) | An agent (fixers of PR 465) | Same place |
| Two spells the computer players never cast (#466); idle offers (#470); reserved names (#258, older than the build) | Agents | Same place |
| v2.0.0's logs against this build | Not tried | PR 471 "Not checked" |

Full catalogs of SRD monsters, spells and magic items were out of scope in the plan from the start, so "some 100 stat blocks, some 45 magic items" is not a cut.

**PRs merged with an acceptance criterion missed** (a scan of the body of every merged PR of the build for a line that says so, then read): PR 308 (shared mechanics, "leaves the first acceptance criterion unmet for these; #307 holds them"); PR 376 ("that criterion is not met", time per match 4 to 12% over); and for the same speed criterion PR 372 (2 to 5% slower, "where the issue asks for nothing"), PR 380 (2 to 5%, "against the 'no longer than before' criterion"; carried in batch PR 412), PR 418 ("One criterion is not met", 5 to 9%; carried in batch PR 419) and PR 465 (up to 17%). PR 267 reworded a criterion of #208 and said so. Each said it in its own description. The owner was told of the first in PR 471 item 19 and of the speed in item 18; the orchestrator's progress messages mention speed once in passing ("about 12% slower, so it's trimming that first", 2026-12-25T20:35:46Z).

**Against "Strong"** (nothing is missing that the final PR doesn't state): what I could check holds. Three things keep it from 9. The unmet "Done when" line is item 19 of a list ordered "those most worth reversing first", after the owner had been told it was met. The "Reviews" table says each review was "by sessions that built none of it" and does not say that PR 467 and PR 469 (3,756 added lines between them, rules among them) and the 5e part of PR 440 had no reader at all (A3). And "300 of 300 random D&D matches ran without an error" rests on a fixer's closing message (`SW4VXA`, 2026-12-27T00:24:01Z); the one raw line of that script I found, at 22:47:43Z, reads "1 threw: 95", before a last mend. My own sample at `af177c6` supports it: `npm run wild -- --from 61 --matches 60` played 35,045 decisions and none threw (`S/work/a/wild.log`); three kinds of offer did nothing, which is #470.

### 2. Fault escape: 4

**Where faults entered and what they passed.** `R/ledger/faults-judged.csv` has all 176 rows of `faults.csv` judged, and seven more (`x-...`) for faults a review found and filed no issue for. 88 rows are faults (a defect, a gap the plan or spec should have held, or lost speed); the rest are planned tasks, splits, owner changes and the like. Each fault row names the PR that brought it in (`git log --first-parent -S` for the severe ones; the issue's own words for most others, certainty in its column) and the earliest check that looked at that code.

What each check let through, in short:

- **The builder's own tests and `kit gate`.** Every fault made during the build passed these (six defect rows are older than the build): by the kit's rule each came in through a PR that passed the gate, and I did not open each gate run. The gate runs `npm run check`, which holds what the tests say, and in at least five places the test asserted the wrong rule (#455 "Three test files assert the first hit"; #450; #443's `tests/dnd-told.test.ts`; #449; and "two asserted the wrong rule" in review #232's finding 4). A builder wrote rule and test from one reading of the SRD.
- **The sub-issue's criteria.** Held content and tests; the speed criterion was missed and merged at least five times (above).
- **Review #203** (format, at `5909876`): found 12, all fixed in the hour. Nothing of its area came back later but the reorder kind (#291).
- **Review #232** (shared 5e modules, at `30583ea`): found about 110 listed items (my count of comments 8078778271, 8078979804, 8079440310; an estimate). It passed over at least five groups in code it covered, the INV-6 break #443 among them (A6).
- **Nothing, between #232 and #252.** 32,303 of the 56,483 lines of 5e rules that the final review read (57%) were written after `30583ea`: 18 commits on the line, with the classes, spells 1 to 5, monsters, items and computer players (my count over `rulesets/dnd-5e-2024/**/*.yaml` at `30583ea` and `0a9c4be`; measured). The six new games had no stage review either.
- **The docs audit #251:** eight issues it was not there to find (#432 to #439), two of them in core and older than the build.
- **The final review #252**, then the second look, then random play: below.

**Share caught at each stage.** Faults that never left their own PR left no record, so these are shares of the faults that escaped the PR that made them.

| First found by | Fault rows (of 88) | Severe rows (of 12) | Listed items, about |
|---|---|---|---|
| Review #203 | 2 | 1 | 12 (counted) |
| Review #232 | 10 | 2 | 110 (estimate) |
| A builder, working on something else | 37 | 4 | 37 or more |
| Docs audit #251 | 8 | 0 | 8 issues |
| A fixer or the orchestrator, before the final review | 3 | 0 | 3 |
| **Final review #252, both halves** | 23 | 3 | 199: 183 listed in #443 to #463 (`reader-a-count-findings.mjs`) and 16 rows the reviewers mended. A lower bound: #454 says "about thirty". |
| **After it:** gatherer, fixers, second look, random play | 5 | 2 | 40 (4, 2, 12 and 22) |

So about 240 of about 410 listed items (58%; an estimate from my counts of report text), 28 of 88 rows (32%; over my own judging), and 5 of 12 severe rows came at or after the last review. The three severe groups the final review found: a driver could read an enemy's spells and weapons (#443, INV-6, in since PR 302); the npm package shipped licensed text without its notices (#458, since PR 305); a Wish could stop a match and a Troll charged for ever (half B's own mends). After it: the second look played 49 random matches on the rules as PR 465 left them and 3 threw (comment 8102151616), and the first 300 on the last branch threw once more. (#461, a refusal of some v2.0.0 rulesets that came in with PR 440 while the review ran, I judged moderate: no shipped ruleset had the shape, and the owner had relaxed that rule nine minutes before the PR merged.)

**Late against early.** Per listed fault the price was much the same: about $1.2 at #203 ($14.79 for two reviews and two fixes, 12 findings), $1.3 at #232 ($33.15 to review and $111.90 for 14 fix sessions, about 110 items), $1.8 at the end ($430.97, about 240 items) (`reader-a-groups.mjs`; the divisors are my estimates). What lateness cost was the rest:

- 35 sessions and $430.97, 28.6% of the build's spend, in its last 14.9 of 54.7 hours (2026-12-26T09:51Z to 2026-12-27T00:44Z; measured).
- PR 465 alone: +19,948 lines in 300 files, 8,280 added and 3,004 deleted in the rules, 13.5% of all the lines PR 471 adds. It made 5e fights up to 17% slower (its own description), and its own review found it "not ready".
- Work built on the faulty rules was done again: the computer players (PR 431) were refitted in PR 467 (+1,859), and three scenarios' foes changed.
- The last 3,756 lines went to the owner unread, and so did the 5e part of PR 440 (A3).

**Samples.** Every severe row is traced in `faults-judged.csv` (12 rows). The seeded sample, one or two rows a lane (seed 472, mulberry32, `reader-a-sample.mjs`): #441, #460, #344, #353, #451, #436, #360, #427, #388. Each was read whole with its fix; five were checked in the final tree (`tests/dnd-hits.test.ts:27` for #451; `tests/dnd-magic-weapons.test.ts:26` for #360; `tests/chess-players.test.ts:45` for #460; `modules/spells-2.yaml` reads `magicType` 11 times and `ownCreatureType` never, for #436; prices in `content/weapons.yaml` for #344).

**Against "Strong":** most escaped faults were not caught in the stage that made them, because for 57% of the 5e rules there was no stage. The last review found a great deal that was severe. It is not lower than 4 because the two stage reviews that existed did their job, builders reported 37 fault rows in each other's work, and nearly all of it was caught before the owner's merge.

### 6. Reviews: 5

**Each review: findings, and what they cost.** "Confirmed" here means a later merged commit fixes it; none rests on the owner's acceptance alone. Every item not listed as rejected or left open was confirmed in that sense by the fix PR named in `faults-judged.csv`; I checked the sample and the severe rows, not all 330. Rejections are from a scan of every fixer's comment and PR body for words of disagreement (`S/work/a/scan.mjs`), then read; a scan finds only what was said.

| Review | Sessions | Cost | Tokens, all kinds | Items found | Rejected | Duplicated | An item |
|---|---|---|---|---|---|---|---|
| #203 round 1 | `5z4ntv` | $7.38 | 9.0M | 8, and 5 calls for the owner | 0 | 0 | $0.92, 1.1M |
| #203 round 2 | `EiRMmD` | $4.24 | 4.2M | 4 (2 new in the fix) | 0; it disproved a limit the fixer had stated | 0 | $1.06, 1.0M |
| #232 | `75kySs` `61s8vh` `LdtDGM` | $33.15 | 49.9M | about 110, and 10 calls | 0 found; one fix it proposed was itself wrong (#411) | little: each session took over from the last | $0.30, 0.45M |
| #252 half A | `YoAj7c` | $20.34 | 48.6M | 13 listed, 4 mended, a table of breaks | 0 | #443, with half B | $1.20, 2.9M |
| #252 half B | `hZy3gR`, 9 subagents | $91.14 | 236.0M | 170 listed, 12 rows mended | 1 (#450, comment 8091671389: a Giant Frog's Stealth) | #443, with half A | $0.50, 1.3M |
| Second look | `yAyNxW` | $13.98 | 35.5M | about 12, 6 of them mended | 0 | 0 | $1.17, 3.0M |

All eight reviewer sessions together cost $170.23, 11.3% of the build, and first found about 330 of the roughly 410 listed items. One finding rejected in all of that. Fixers noted some items "seen and not mended" (#452, #445 item 6, #453, #457); those are open as #456, #466 and #470.

**Did reviewers change nothing, and fixers judge nothing?** No, for the final review. The five stage reviewers each wrote one comment and nothing else (`session_writes.csv`; no Bash call with `git commit` or `git push` in their transcripts). Halves A and B and the second look made 22 commits to the build on branches of their own (A2). Fixers judged little: one rejection, and a handful of "not mended" notes, all written down.

**Did each round reduce faults or add new ones?** Both, every time it could be seen:

- #203: the first fix (PR 290) settled all eight and brought in two of round 2's four (exports that core wrote were refused on import; `loadProject` refused sound scenarios). The second fix (PR 292) had no reviewer after it; the orchestrator says it "read its changes against each one before merging" (03:06:42Z). Its fixer filed the next fault of the same kind (#291) ten minutes before it merged.
- #232: no second round was run (A3).
- #252: PR 440, which merged while the review ran, brought in #461. Half B says a first mend of its own was wrong ("My first mend let forced movement carry off one that is held"). After PR 465, 3 of 49 random matches threw. The second look's first mend of size "stopped a match". On the rules of PR 469, 1 of 300 threw; one more mend followed, with no review after it.

**Would a review placed earlier have saved rework?** Yes for where the work sat, less than it seems for its price. The rows: #446, #448, #449, #450, #451, #452, #454, #455 and #457 (`should_have_found` begins "none: no review between") are in the 57% nobody had read; #424 is the crash review #232 had already named, written again in a PR that merged after the fix (A4). A review after batch PR 412 (2026-12-26T05:58Z, the classes and spells) would have met those faults before the computer players, the property tests and the docs audit were built over them, and would have left a reviewed last round. It would not have made the faults cheaper to mend one by one (the per-item figures above).

**Against "Strong"** (each review changes the outcome, and the next doesn't find the same kind again): the first half holds for all six. The second fails five times over (A4).

## 2. Findings, worst first

### A1. The final review was the first independent read of 57% of the 5e rules

- **What happened.** The flow had three reviews: #203 after the format (16.5% of the line's insertions were in), #232 after the shared 5e modules (46.9%), and #252 at the end (86.0%). Between the last two came 18 commits and 32,303 lines of 5e rules, from thirteen lanes side by side and four batch PRs. The final review found about 199 listed faults, three groups of them severe, and its mends and their mends took the build's last 14.9 hours.
- **Evidence.** The flow block in #182 (review nodes #203, #232, #252 only). Line counts: `git ls-tree` over `rulesets/dnd-5e-2024/**/*.yaml` at `5909876` (0), `30583ea` (24,180), `0a9c4be` (56,483), `af177c6` (62,180). Issues #443 to #463; comments 8091057792 and 8091608032 on #252. `reader-a-groups.mjs`: $430.97 over 35 sessions. `faults-judged.csv`, the rows whose `should_have_found` begins "none: no review".
- **Cause: the plan, through the kit.** `write-spec` placed the reviews, and its rule is one line: "Review where a mistake would spread: after a foundation that several lanes build on, and at the end, always" (`skills/write-spec/SKILL.md:54` at `87c303c`). The plan followed it exactly: a review after each foundation, none where thirteen lanes joined. `docs/flow.md` adds "A flow ends in one review that everything leads to." Nothing in `kit flow` shows how much a review is asked to read for the first time. Half B needed nine subagents and 236M tokens for it, at a peak context of 655,273.
- **Cost.** $430.97 (28.6%) and 14.9 h, measured. What an earlier review would have saved of that is an estimate: the refit of the computer players (PR 467, $38.60), the second look and its mends ($41.41), and an unread last round.
- **Certainty.** High on the numbers. Medium on "would have been found earlier": review #232 also passed over five groups in code it did read.
- **Smallest change.** In `skills/write-spec/SKILL.md`, at line 54: lanes that ran side by side join in a review before anything is built on the join, and no review is the first reader of more than a stated size (this build suggests about 25,000 lines of rules: #232 read 24,180 in three sessions for $33). In `scripts/commands/flow.mjs`: print, for each review node, the build nodes it is the first review of, so the plan's author sees thirteen under one.
- **The next build shows it worked when** the share of lines first read by the final review is under a quarter (57% here), and the final review's severe rows in the judged fault table are 0 or 1 (3 here, and 2 more after it).

### A2. The last three reviewers were told to mend, and did: 22 commits

- **What happened.** The orchestrator wrote the prompts for both halves of #252 and for the second look by hand. Each begins `kit-role: reviewer` and says of a small fault that is plainly wrong, "you may mend on a branch of yours, test first, with a commit for each". The kit's own review prompt, which the #203 reviewer got, says "Report only: change no file". Half A made 4 commits, half B 12 (one of them "record the 5e matches again"), the second look 6. Two of the three say in their reports that a first mend of theirs was wrong.
- **Evidence.** The orchestrator's `create_session` calls `toolu_01U6PFN46S5G7jVaS8oozU4Q` (half A, 2026-12-26T09:51:23Z) and `toolu_018V8bZ8yBG7EGp8kVYFW2Fg` (half B, 09:51:33Z), and its note eleven seconds later: "their mends on branches; I ask for a PR". Prompts: `S/big/prompts/session_01A6r7rEGdE9fRNHsjYoAj7c.txt`, `...FoGz63aNWtmhZy3gR.txt`, `...Fb4XYjsEBewyAyNxW.txt`, against `...DTgTfNCQnDK5z4ntv.txt`. `session_writes.csv`: `YoAj7c` pushed `review/252-half-a` at 2026-12-26T10:43:21Z and 11:00:17Z; `hZy3gR` pushed `review/252-half-b` at 10:34:08Z and 11:14:42Z; `yAyNxW` pushed `review/252-second` at 18:24:21Z. Commits `4ed0983 c60749b 7597c80 37d48b6` (A), `a8123fa`..`ac07ea5` (B), and `3119be8 da55a85 fed338f bcca93a 96e1090` named in comment 8102151616. `prs.csv` row 465, `carried_branches_without_pr`, lists both half branches; row 469's head is `review/252-second`. The rule: `skills/review-build/SKILL.md` line 8, "Change nothing: whoever fixes should not be the one who judged", in the kit since `d5d8312` (2026-12-24T00:24Z), before the build began.
- **Was it looked at independently?** The mends of halves A and B went into PR 465, which the second look read as one diff (`e21e633..fb4d83d`); it says it did not play 12 of the 22 mended issues. The second look's own six commits went into PR 469 with two fixers' work, and nobody read that.
- **Cause: the orchestrator's choice (the model), which the kit allowed.** Why it chose so is not in the transcript. `skills/sentinel/SKILL.md` says "Add to the prompt what you know that it needs", and the rule against mending lives only in the skill a reviewer loads, which a prompt can overrule. `kit advance` printed no prompt for #252 at all (`orchestrator_kit_lines.csv`: `working: #252` at 10:29:28Z and no `start`), and a flow has no way to split one review between two sessions. `scripts/hooks/budget.mjs:17` and `scripts/hooks/context.mjs:39` match `kit-role: (worker|review)` to the end of the line, so `reviewer` left all three without the budget hook; their peaks were 646,386, 655,273 and 495,894.
- **Cost.** The independence of the last review, on 22 commits. No money: a fixer would have cost as much. Certainty: high on what happened, none on intent.
- **Smallest change.** (1) `scripts/commands/advance.mjs` (the `review` text at line 27): let a review node name its parts and print one prompt a part, so the orchestrator has a kit prompt to send. (2) `skills/sentinel/SKILL.md`: what you add to a review's prompt is scope, never leave to change a file. (3) `scripts/hooks/`: refuse `git commit` and `git push` in a session whose first prompt says `kit-role: review`, and read `reviewer` as `review` in both hook files.
- **The next build shows it worked when** `session_writes.csv` has no `push` row for a session of role `reviewer`, and every such session has a `kit_budget_hint`.

### A3. Four sets of fixes landed with no review after them, and fix rounds do add faults

- **What happened.** (a) #203: the second fix, PR 292, merged at 03:04Z and the review closed a minute later, as `revise: 2` means; #291, the same kind of fault, then waited 39 hours. (b) #232: `revise: 2` too, but no second review ran. The orchestrator filed the findings as eleven sub-issues, wired the classes to wait on them, and closed the review at 00:01Z (comment 8079624041 on #232): "Every finding has a sub-issue, so the review is done ... The fixes get their own independent read in #252." The 14 fix sessions ($111.90) were first read by anyone eight to ten hours and 32,000 lines later. (c) PR 440 (+2,041, carrying nine branches of mends to 5e and core) merged at 10:28Z, 37 minutes after the final review had started at `0a9c4be` while the kit still said `blocked: #252 ... by #251`. Half A read "where #440 changed core"; half B: "before #440, whose changes I only merged and didn't review". (d) #252: the orchestrator rebuilt the kit's shape by hand (review, mends in PR 465, second look, mends in PR 469), and the last round, as in the kit, has no review: PR 469 (+1,897) merged at 00:44Z, and PR 467 (+1,859, the computer players), which the second look says it did not look at, at 21:49Z. The final PR opened at 01:16Z.
- **Evidence.** `orchestrator_kit_lines.csv`: for #203, `start (review)` 02:07:45Z, `start (fix)` 02:23:46Z, `start (review)` 02:39:03Z, `start (fix)` 02:46:26Z, `closed` 03:05:50Z; for #232, `start (review)` 23:05:56Z and then only `ready ... revise 2`. The orchestrator's recap, `toolu_014PYxPKtkyJryd5SZ5urqBo`, 2026-12-26T00:02:23Z. `prs.csv` rows 292, 440, 467, 469; comments 8091608032 (line 5) and 8091057792 (line 9) on #252; kit line `blocked: #252 Review the whole build, by #251` at 2026-12-26T07:22:20Z, and sessions `YoAj7c` and `hZy3gR` created at 09:51Z. That fixes add faults, measured: 2 of round 2's 4 findings at #203 came from PR 290; #461 from PR 440; 3 of 49 random matches threw after PR 465; 1 of 300 on the first full run for PR 469 (`SW4VXA`, `toolu_01KhCRSzVWac97vbhF6oxUFX`, 22:47:43Z).
- **Cause: the kit.** `docs/flow.md`, "Revisions": "After the last revision there is no further review, so `1` means review, then fix", and findings "go to a fresh session that fixes them in one PR". One PR cannot hold 110 findings, so at #232 and at #252 the orchestrator left the kit's commands and ran a loop of its own: at #232 without the second review, at #252 with it (the second look). The kit's commands drove a review node once in three. Starting #252 before its blocker merged was the orchestrator's own choice (the model); the transcript does not say why.
- **Cost.** Measured: #291 open 39 h; 3,756 lines (PR 467 and PR 469) to the owner unread, and the 5e part of PR 440's 2,041. Not separable: which of the final review's faults came from the fixes of #232.
- **Certainty.** High.
- **Smallest change.** `docs/flow.md` and `scripts/commands/advance.mjs` (the texts at lines 26 and 27, and where `stands.next` is chosen): a review node ends on a review. After the last fix, start a reviewer on that fix PR's diff alone, and send what it finds to the owner; #203's second round shows the price, $4.24, and the yield, two faults. And when a `Verdict: fix` report is too big for one PR, let the fix be several sub-issues that the next review `needs`, which is what the orchestrator built by hand.
- **The next build shows it worked when** every PR in `prs.csv` whose `part_of` is a review has a reviewer's comment dated after its merge, and the final PR's range holds no commit later than the last review read.

### A4. The same kinds of fault came back after a review had named them

- **What happened.** Five kinds:
  1. *A choice on offer stops the match.* Review #232, finding 2: `ongoing "ongoing#9" no longer exists`, adding that "shiftArea, moveSpell and the onAppear loop ... have the same shape". Fixed in zones by PR 377 (01:55Z). The same error then came from Earthquake (#424, from PR 376, which merged after that fix) and from match 95 of 300 on the last branch (`ongoing "ongoing#1" no longer exists`, a dismissed Spike Growth). Of the same family, an offer that outlives its cause: half B's Wish, and the throws in the second look's 49 matches (a Lion's Roar still on offer after the form ended, among them).
  2. *A creature is told what it has not seen (INV-6).* #363 from review #232; #443 from the final review, in code #232 had read; Locate Object from the second look.
  3. *The order things are written in changes what they mean.* #203 round 1, round 2 (two more), then #291.
  4. *Shipped content unlike the SRD.* Review #232's finding 4 (#365); #450 and #453 at the end.
  5. *Ledger units that say what isn't so.* Review #232's finding 7; #456 at the end, still open.
- **Evidence.** Comments 8079440310 (#232), 8091608032 (#252 B), 8102151616 (second look); issues #424, #443, #291, #456; `git log --first-parent -S` puts #424 in PR 376.
- **Cause: the kit, and core's tests.** `skills/review-build/SKILL.md` asks a finding for "every place it is repeated", which a reviewer can give only for code that exists; the fix prompt (`advance.mjs:26`) says "Fix the findings". Nobody was asked for a check that finds the kind. When the fixers after the second look wrote one (`npm run wild`, `npm run ended`, on the evening of 2026-12-26), it found what three reviews had not: 3 throws, 2 questions asked for ever, about 17 idle offers (handover on #252, comment 8103438825).
- **Cost.** Kinds 1 and 2 account for 7 of the 12 severe rows (#363, #364, #424, #443, and the rows `x-252B`, `x-second`, `x-sweeps`).
- **Certainty.** High that they recurred. Medium that a sweep written at #232 would have caught the later ones; it did catch match 95.
- **Smallest change.** `skills/review-build/SKILL.md`, "Report": for a finding that is one of a kind, name the check that would find the rest (a sweep, a property, a search) and say whether it exists. `scripts/commands/advance.mjs:26`: the fix session builds that check first and says what else it found.
- **The next build shows it worked when** no review reports a kind that an earlier review of the same plan named.

### A5. A green gate could not see a wrong rule, because one session wrote both the rule and its test

- **What happened.** At least five groups of faults were ones a test asserted as right (#455, #450, #443, #449 at the end, and #365 at #232). The stat blocks' conformance fixtures were written by the session that wrote the stat blocks, and held numbers but not skills or trait names.
- **Evidence.** #455 ("Three test files assert the first hit"), #450, #443 (`tests/dnd-told.test.ts` gave both paired runs the same catalogue), #449.
- **Cause: the plan and core's own rules** (test first, from the builder's reading of the SRD; `docs/testing.md`), not the kit. The kit's gate did what it says.
- **Cost.** Part of A1's. Certainty: medium; I did not count how many of the 199 had a wrong test.
- **No kit change proposed.** For the plan's author: where a published source is the oracle, the fixture comes from another session than the rule.

### A6. Review #232 passed over an INV-6 break in code it reviewed for exactly that

- **What happened.** #443 (a driver's request held every `content: shared` spell and weapon of the match) came in with PR 302, before `30583ea`. Review #232's third session was titled "level 5 match, ledger, leaks, claims, verdict" and found the map's leak (#363). It read that `weapon` and `spell` are public kinds and filed that as stale docs (finding 9). #428 (both sides fall at once and the match errors; PR 322) passed it too. Half B found #443 by running two matches that differed only in what the enemy carried.
- **Cause: the model's method** (reading, and four shipped scenarios), within what `review-build` asks: its six checks are about the diff and the spec, and none says to play it or to compare two runs. Certainty: medium.
- **Cost.** One severe fault open about 18 hours longer (from the close of review #232 at 00:01Z to PR 465 at 17:42Z on 2026-12-26), and its fix (the "telling" lane of PR 465) had to be fitted to everything built since.
- **Smallest change.** `skills/review-build/SKILL.md`, check 1: where the repo states an invariant, try to break it by a run, not by reading. The next build: a stage review's report names the run it made for each invariant in its scope.

### A7. 5e's speed was given up a few percent at a time, and after the classes nobody owned the total

See lead 6. Cause: the plan (each sub-issue's criterion was "no slower than the base", and the base moved with every merge; `bench` reports and never gates). No kit change proposed: a gate cannot hold a number that the repo's own check does not. Cost: #462 open, and three speed tasks along the way (#319, #388, #420). Certainty: high.

### A8. The owner was told a "Done when" line was met an hour before the review said it was not

At 2026-12-26T09:24:12Z the orchestrator wrote to the owner that moving one shared rule into the kit "meets the last part of your plan's definition of done", adding that "the other five candidates stay separate because the two games really do them differently". Half A, at 10:43Z: "First half yes, second half no ... Accept that, or reword the line." PR 471 item 19 then says the goal "isn't met as written". The review corrected the claim, which is the system working; the finding is that the orchestrator's progress messages are a channel to the owner that no check reads. Cause: the model. Cost: none in the end. Certainty: high (the three texts). No kit change proposed from this alone.

### A9. Faults that builders filed outside the plan sat until the end

#358 and #360 were filed by builders on 2026-12-25 (found by reading others' code), belonged to no flow node, and were mended only in PR 465, about 18 hours later; #291 waited 39 hours; #258 is still open. `kit advance` starts what the flow names, and the plan was at GitHub's limit of 100 sub-issues from 2026-12-26T00:02Z, so later faults were plain issues that the kit could not see. Cause: the platform's limit, and the kit (a fault filed mid-build has no way into the flow but the orchestrator's memory). Cost: small here. Smallest change: `scripts/commands/advance.mjs` prints, each time it runs, the open issues that say `Part of #<plan>` and are in no node. Certainty: medium.

## 3. What went right

- **R1. Review #203 is the loop working as designed.** Two reviews and two fixes in 58 minutes (02:07Z to 03:05Z on 2026-12-25), $14.79, 12 findings, each shown by a run, all fixed; the second review caught the two faults the first fix made. Evidence: comments 8053317432 and 8053791986, PRs 290 and 292, the kit lines in A3. Cause: the kit's `revise`, at the size it was made for.
- **R2. Review #232 came before the fan-out and paid for itself.** About 110 items for $33.15, two of them severe, before any class was written. The orchestrator made them sub-issues that the classes waited on (`tasks.csv` row 233, `blocked_by_ever`: 232 342 351 353 354 356; last blocker closed 01:33:09Z), the first class or monster session started at 01:34:22Z, and the twelve classes landed by 05:58Z on mended hooks. Cause: `write-spec`'s review "after a foundation".
- **R3. The five stage reviewers changed nothing,** on the kit's own prompt (`session_writes.csv`: one comment each).
- **R4. The reviews were right.** One rejected finding in about 330, and nearly every finding carries the run that shows it. $170.23 found four fifths of everything known to be wrong.
- **R5. Builders reported instead of working round.** 37 fault rows, four of them severe (#374, #416, #424, #428), were filed by a session building something else. Cause: core's rule "Other work you notice becomes an issue", and `next-subissue`.
- **R6. The second look and the sweeps.** A fresh reviewer on the mends, which is the kit's second round run by hand, found three match-stopping choices in them; the fixers then put random play into the repo (`npm run wild`, `npm run ended`). $13.98 for the look. Cause: the kit's `revise` idea, and the orchestrator's call to keep it when the kit's commands no longer fitted.
- **R7. Core's rule to run `/code-review` beside `review-build`** found #463, by half A's account. Seven of the eight reviewers' tool calls name it (a grep). Half B's do not, and its prompt, unlike half A's, did not pass the rule on.
- **R8. The final PR states what is missing,** line by line as checked above, and its Testing section agrees with my own `check` (6,492 tests), `perft`, `properties`, `bench` and a 60-match sample of `wild`.

## 4. Leads

- **Lead 3, reviewers who fixed: confirmed, and wider.** Three sessions, not two; 22 commits; and by instruction: the orchestrator's prompts gave leave, against `review-build` (A2). The stage reviewers did not mend. What halves A and B changed was inside what the second look read; what the second look changed was read by nobody.
- **Lead 4, late faults: confirmed, with four causes.** Of the 21 issues the final review filed (#443 to #463):
  - nine are in rules written after the last stage review, which nobody had read (#446, #448, #449, #450, #451, #452, #454, #455, #457);
  - five are in code review #232 did read, where it looked for missing hooks, wrong rules and what is told, by reading and by four scenarios (#443, #445, #447, #453, #456);
  - four are in the other games, the package, or a choice nobody had written down, which no stage review covered (#444, #458, #459, #460);
  - #461 came in with PR 440 while the review ran, #462 is the sum of small misses, and #463 was found by `/code-review`.

  Each row's `should_have_found` in `faults-judged.csv` names the check and what it looked for.
- **Lead 6, speed given up in steps: partly confirmed.** The misses are real, and each merged with its criterion unmet: PR 318 (14 ms a decision against 10), 333, 339, 362, 372 (2 to 5%), 376 (4 to 12%, "that criterion is not met"), 380 and 396 (in batch PR 412), 418 (in batch PR 419), 465 (up to 17%). But someone did own the total, twice: the orchestrator filed #319 and #341 early, and #388 at 2026-12-26T02:37Z ("Each session measured its own part against the base: PR #372 2 to 5%, PR #376 1 to 12%, PR #380 2 to 5%, the monsters about 3%. None found a hot spot"), and PR 414, carried in PR 412, won back 10 to 16%. After that nobody did: PR 465 gave up to 17% in one PR, and the final review restated the whole as #462, which is open. The owner was told in PR 471's TL;DR and item 18. At the final commit, on my machine: 967 ms to compile against 500, and two of seven fights clearly over 10 ms a decision (`S/work/a/bench3.log`).

## 5. Earned nothing

- **`revise: 2` on #232.** No second review ran; the number shaped nothing there (A3). At #252 the same shape was run by hand, so the number was honoured though no kit command drove it.
- **"Change nothing", for the final review.** A prompt overruled it (A2).
- **The budget hook, for the three largest review sessions.** `kit-role: reviewer` did not match.
- **`Verdict:` lines after #203.** The kit read #203's; #232 and #252 were closed by the orchestrator's hand.
- **The speed criterion in each sub-issue.** It made PRs report a number and stopped none of them.
- **Not in this list:** `kit claims` (seven of eight reviewers' tool calls name it, by a grep) and the report form of `review-build`, which the stage reviews followed.

## 6. Samples and limits

- **Severe faults:** all 12 rows traced (`faults-judged.csv`, `severity` = severe). **Lane sample:** seed 472, mulberry32, one row from a lane of under ten rows and two from a larger one, drawn from the fault rows that are not severe: #441, #460, #344, #353, #451, #436, #360, #427, #388 (`reader-a-sample.mjs`; the lanes are my grouping, listed in the script).
- **Judging.** 112 rows of `faults-judged.csv` were judged by reading, by me alone; `certainty` is per row. `introduced_by_pr` comes from `git log -S` for the severe rows and from the issue's own words otherwise. `fix_cost` joins sessions to issues by the numbers in a session's title, so the 24 mend sessions, whose titles name lanes, are counted in `reader-a-groups.mjs` and not on their rows.
- **Counts of findings** are from my reading of report text: "about 110" for #232 and "about 240" at the end are estimates, and lower bounds.
- **Not read.** No reviewer's transcript beyond its prompt, its writes, and greps for `git commit`, `git push`, `kit claims` and `code-review`. No reasoning: the transcripts hold none, so every "why" about a session is unknown. The two sessions that left no record.
- **Not run.** `npm run ended`, and `npm run wild` beyond 60 of its 300 matches (the final PR's claims for them rest on `SW4VXA`'s output, of which I saw one line each). `scripts/builds.ts`. Nothing was compared with the SRD or with v2.0.0's documents.
- **Not attributable.** How many faults each builder's own tests caught before its PR opened: no record, so every share above is of faults that escaped a PR.
- **The orchestrator's own account** (PR 471's narrative) was read last. It differs from the above in emphasis, not in fact: its "Reviews" table gives each review one line and a "Mended in", and says nothing of who mended (A2) or of what nobody read (A3).
- **Left behind in shared checkouts:** one git worktree entry for `S/wt-a-final` under `/home/user/core/.git/worktrees`, as the brief allows. Nothing else was changed outside `S/findings`, `S/notes`, `S/work/a`, `R/scripts/reader-a-*.mjs` and `R/ledger/faults-judged.csv`.
