# Reader C: sessions and handovers, rules in practice, the record, the owner's load

Review brief: bardic-inspiration/core#472. Criteria 5, 7, 8 and 10; leads 2, 5 and 8.

How to reopen the evidence. `S` is `/tmp/claude-0/s/823107305685/scratchpad`, `R` is `/home/user/agent-kit/reports/2026-12-27-core-v3-build`. Ledger tables are in `R/ledger`. My scripts are `R/scripts/reader-c-*.mjs`; each prints the numbers quoted here. A session is named by the last six characters of its id (`5gygyT` is the orchestrator). Times are UTC, in December 2026. A transcript slice is shown with `LEDGER_RAW=$S/raw node $R/scripts/show.mjs <short> --from <time> --to <time>`, or `--full <tool_use id>`. My working notes, with more pointers than fit here, are in `S/notes/reader-c-working-notes.md`.

"Measured" means counted from the ledger, a transcript, Git or GitHub. "Estimated" means I worked it out from measured numbers. Transcripts hold no reasoning, so wherever I say why a session did something, that is inferred unless the session wrote it down.

## 1. Scores

| Criterion | Score | What decided it |
|---|---|---|
| 5. Sessions and handovers | **6** | Handovers themselves were reliable and cheap to pick up. But 42 of 185 child sessions handed over, 37 of them at the budget, and most had spent the budget reading before they changed anything. |
| 7. Rules in practice | **5** | Every rule a script, hook or CI held was kept. The prose rules about the shape of a session (one PR per task, end at green, a reviewer changes nothing) were set aside once lanes ran side by side, and no rule was named for deletion. |
| 8. The record | **7** | Twelve of twelve sampled lines trace to a commit, a PR and a task, the spec was emptied, and sampled PR texts match their diffs. The final PR ranks its calls, but holds about one in nine of what step PRs raised, with no record of the cut. |
| 10. The owner's load | **7** | 25 messages in 60 hours, 16 of them decisions, half of those under 120 characters. Five were chores, and the decision that changed the version number was never put to the owner as a question. |

### Criterion 5, bullet by bullet

- **Sessions per task, and peak context at handover against the budget.** Measured (`reader-c-sessions.mjs summary`, `pertask`). 186 sessions. By the first issue in the title: 111 tasks took one session, 16 took two, 7 took three, 1 took four (#203). By `continues` chains: 108 single, 24 of two, 8 of three, 2 of four. Of the 42 sessions that ended `handed_over`, 37 peaked between 500k and 560k against a budget of 500k, none between 450k and 500k, 4 between 300k and 450k, and 1 under 300k (`TiZyGW`, 290k). The highest was 557,926 (`75kySs`).
- **Handovers by cause.** 46 primary handover comments (`reader-c-handovers.mjs`, `reader-c-holeft.mjs`), classed by reading each comment's opening and "Left":
  - context reached mid-build, no PR yet: about 27 (18 of them review mends on 12-26);
  - waiting on a merge: 9, each with its PR already open and a sibling's merge to take in (#226 PR 318, #229 PR 333, #231 PR 345, #352 PR 359, #351 PR 372, #363 PR 373, #353 PR 370, #326 PR 376, #327 PR 378; 12-25T12:17Z to 12-26T02:02Z), all past 500k;
  - a task too big, handed over on purpose below the budget: 7 (`kNrh9K` 322k and `TiZyGW` 290k on #225; `a1rMsH` 352k on #245; `hksrNt` 314k and `1YmBuW` 341k on #391; `zJhrxZ`, which handed #369 over unstarted; the first handover of #229);
  - a reviewer out of room: 2 (`75kySs`, `61s8vh`, #232);
  - a usage limit: 1 (`6d5KSu`).
  The first three counts are my reading and could move by three either way.
- **A sample of handovers against the diff and the next session.** Sample in section 6. For all 46: 41 name a commit and all 41 exist in the clone; 43 have a next session; 43 of 43 next sessions read the issue's comments first. Next sessions made their first change after a median of 4.5 minutes (p75 14.1, max 44.3), 18.5 calls and 3.15M cache-read tokens (`reader-c-recover.mjs`). Read in depth: `1sbKeS`→`rCTD6Q` (no loss; the next session found no fault and opened PR 286 in 6 minutes), `kNrh9K` (its "`npm run check` passed at this commit, 2291 tests" is true: tool result `toolu_01CyDab5s35eK2CGFNuJqBrK`, 12-25T09:30:02Z), `a1rMsH`→`QSDvMv` (PR 389 carried the handover's two owner items and its untested parts word for word). False claims found: one, said by the next session itself (`WC9xhb`, 12-26T11:23:56Z: "The handover said the docs and ledger were untouched. The docs are written"). Repeated work found: none in the three read in depth; `yd2JWy`, after `UiDGkm`, found tests that did not assert what their titles said and a speed regression, which is the check working. Not checked in depth: `cujv94`, `eqASX5`, `KrHyX4`, `nbCj8w`, `CxWQHR`, `n3jVTu`, `SWAMb7`, for want of room.
- **The five fixes from the #954 report.**
  1. *Per-criterion answers, and no status line when only CI or the merge is left:* partly held. 32 of 46 have a Criteria section; by reading, about 6 to 8 give no answer per criterion (#228, #229 first, #369, #391 first, #450 `SWAMb7`, #454 `bG5T1V`, and the two reviewer handovers, which use the reviewer's form). No session handed over a PR that waited only on CI; #353 is the nearest ("The work is done. What is left is following #368 into the base").
  2. *The next session reads the design on the base and the whole diff before a PR:* the diff, held: 29 of 43 ran a whole-diff command, and 15 of the 16 that opened a PR did so first. The design on the base, not held by the command the skill names: 7 of 43 ran `git show origin/<base>:SPEC.md` or `spec/`. A lower bound: a session can reach the spec through the issue's pinned link.
  3. *`kit advance`'s prompt continues the branch:* held, 43 of 43 next prompts say to take over as `/agent-kit:handover`, 39 link the comment, 33 name the branch.
  4. *`budget.mjs` carries the same exception:* the code has it (`scripts/hooks/budget.mjs` at `87c303c`, "If your PR waits only for its checks or its merge, you are finished"). Its effect can't be read: hook output is not an event in the transcripts.
  5. *Sentinel passes claims as claims and repeats standing instructions:* partly held. Of 40 takeover prompts, 5 carry a named standing block, 11 more repeat test-first, version or breaking-change rules, and 15 word the handover's content as a claim (grep of `S/big/prompts`; a lower bound).

**Against "Strong":** a handover cost less than carrying on (estimated: taking over cost a median 3.15M cache-read tokens, about what six calls cost past 500k, and the next session then made about 83 calls). Broken rules and skipped criteria were mostly mentioned, with the 6 to 8 exceptions above. What keeps this from an 8 is that the handovers were needed at all.

### Criterion 7, bullet by bullet

- **Each rule: followed, broken, worked around or never relevant.**

| Rule (where) | Verdict | Evidence |
|---|---|---|
| One task, one session; out of room, push and answer on the issue (`process.md`) | Followed, with 19 child sessions whose title names more than one issue | `sessions.csv`; 46 handover comments, all on the issue |
| Workers and reviewers aren't compacted (`process.md`) | Followed | `sessions.csv` `compactions`: 0 in every child, 4 in the orchestrator |
| A session ends when its PR is green (`process.md`) | Worked around | 75 of 94 sessions whose PR went green had a turn after it; 30 of those 151 turns were the orchestrator asking for more (`reader-c-aftergreen.mjs`) |
| Whoever reviews doesn't fix (`process.md`, `review-build`) | Broken by instruction | Prompts of `YoAj7c`, `hZy3gR`, `yAyNxW`; finding C3 |
| Scripts do the bookkeeping (`process.md`) | Followed for merges; worked around for issues | 78 `kit advance` and 24 `kit gate` runs; the orchestrator also closed 28 issues, created 35 and added 32 dependency links by hand (`orchestrator_actions.csv`) |
| Agents merge into integration branches only | Followed | PR 471 merged by the owner; the orchestrator's last turn asks for it (turn 331) |
| A step PR names its task, squashes, merges only after the full gate (`kit gate --merge`) | Followed, enforced | 13 "gate merged" and 65 "merged" lines; PR 400 stopped by "gate check failed" at 12-26T03:37:02Z |
| Title, description, paths, no spikes (CI) | Followed, enforced | `kit check-pr` named a problem 10 times: six missing `BREAKING CHANGE:` lines, two PRs that named no task, one title |
| The final PR is a merge commit (GitHub ruleset) | Followed | `af177c6` has two parents |
| One squash commit per step (`process.md` "Kinds of PR") | Worked around | 34 PRs closed unmerged and carried by batches; 25 branches with no PR; finding C5 |
| TL;DR and "For the owner" in every PR | Followed | Every sampled PR has both |
| Handover form: criteria, rules, left, status line (`handover`) | Mostly followed | All 51 comments carry the status line; 6 to 8 of 46 lack per-criterion answers |
| Next session reads the design on the base (`handover`) | Mostly not | 7 of 43 by the named command |
| Budget of 500k, `kit-role` line (hook) | Followed where the hook applied | 42 of 45 sessions it applied to spoke of the budget at 500,644 to 557,926; finding C3 for where it did not apply |
| Watch the PR to green, then unsubscribe (`next-subissue`, core's `CLAUDE.md`) | Followed, at a cost | 97 subscribed, 91 unsubscribed; finding C6 |
| Core: `format:` goes up in the PR that breaks the format (`docs/workflow.md`) | Broken, unmentioned until the final PR | `5gygyT` 12-26T22:19:42Z: "something no PR had mentioned"; PR 471 call 15 |
| Core: a ruleset's version is bumped in the PR that changes it | Rewritten inside a step PR | PR 347 (`912726ed`) added "may share one bump" to `docs/workflow.md`; it says so under "For the owner" |
| `ask-me`, `grill-me`, `evaluate` | Never relevant to the build | 0 Skill calls in 186 sessions (`next-subissue` 153, `handover` 52, `review-build` 8, `code-review` 8) |

- **Enforced against prose.** Every rule held by a script, a hook or CI was kept, and each caught something: `check-pr` 10 problems, the gate one failing merge, the budget hook 42 handovers and no compaction. Every rule that was broken or worked around is prose. The one hook failure (C3) is a prose-shaped hole in a hook: it trusts a word a model types.
- **Did hooks run in the sessions the orchestrator started?** Budget hook: yes by inference, in 42 of the 45 sessions it applied to that crossed 500k (`hooks.csv`); the 3 that never spoke of it are `7ZFAtY`, `Rjy2V7`, `TbyAzR`. Session start: every session's `system/init` shows plugin hooks set up (median 2.9 s), but the stamp line appears in no transcript, so which copy loaded is not confirmed from the sessions. Stop hook (quick checks, `npm run typecheck`): no trace in 186 sessions. A pass leaves none, so this cannot be told apart from never running. The 39 stop messages in 29 sessions ("There are uncommitted changes", "unpushed commits") come from another hook, not the kit's.
- **Commands that failed or were bypassed** (`command_failures.csv`, 46 rows). `git push` refused by the permission rule 15 times in 15 child sessions, always when chained with other commands in one call; `rm $P/*` refused twice by the platform's safety check; `kit verify` printed its usage 4 times (wrong arguments) and failed the check twice; `kit advance` reported "failed" rounds 4 times and one flow error; `kit final-pr --help` and `kit --help` printed usage. Bypassed: `kit gate`'s issue closing, for issues outside the plan (18 closed by hand, 12-26T17:42Z to 17:43Z).
- **Practices the run invented.** Batch PRs (four, from PR 390); a gathered branch, and "Open no PR" in 36 prompts; handovers planned as a way to cut a task up (22 prompts, from 12-25T08:14:08Z); "addition to a handover" comments (5); plain issues outside the plan, because GitHub allows a plan 100 sub-issues (`#441` to `#470`, `in_plan false`); a standing block "What the owner wants" (18 prompts); the line "Read large files by section" (76 prompts); a wake scheduled ahead of a usage-limit reset (12-26T11:55:22Z); reviewers allowed to mend; the orchestrator's own scripts beside `kit` (`kit.sh`, `gm.sh`, `prs.sh`, `closebatch.sh`, `build_final.py`); a subagent to draft the final PR's owner list.

**Against "Strong":** the rules that matter for what lands are enforced. The rules about how sessions are shaped are not, and the run wrote its own. No unused rule was named for deletion by anyone during the build.

### Criterion 8, bullet by bullet

- **Lines traced.** Twelve lines drawn by seed 472 (`reader-c-sample.mjs lines`, traced by `reader-c-trace.mjs`). All 12 lead from the final tree to a squash commit on the integration branch's first-parent line whose subject carries the PR number. Ten lead on to a closing issue; 7 of those 10 issues link a spec section pinned to a commit that is in `main`'s history (`7cdc98a`). The 3 that link none (#340, #342, #365) are tasks added during the build. Two lines came through the gathered PR 465, which closes nothing and says "Part of #252", as `process.md` allows for a review's fixes. The fault's own issue (#445, #448, #459) is found only through the unsquashed branch commit (`3cf91c80`, `cad199ea`), which is still there because the branches were never deleted. Batch work: the three sampled PRs that a batch carried (399, 398, 383) each end with a comment that names PR 412 and says the description "stays the record".
- **PR descriptions against diffs.** Three sampled PRs, six claims that can be checked mechanically, six hold: PR 299 "No code in `src/` changes" (0 files, `9ad85472`); PR 302 new `tests/dnd-content.test.ts` and version 0.8.0 to 0.9.0 (`ab20f9f8`); PR 377 new `tests/dnd-lasting-ground.test.ts` with 14 tests and the version staying 0.22.0 (`fee11b26`). The other six sampled PRs (281, 347, 357, 442, 421, 429) were not checked, for want of room.
- **"For the owner" from step PR to final PR.** Eight PRs drawn by seed 472 (357, 370, 298, 311, 323, 467, 316, 270), about 60 items. About 7 are named in PR 471. PRs 370, 298 and 311 have none of their 15 there. None that reached PR 471 was softened in my reading; the rest were dropped, not buried. Finding C4.
- **Docs against code, and the spec.** Two sampled statements hold: `docs/api.md:458` "in name order" against `src/node.ts:88` `.sort()`; `docs/rulesets/dnd-5e-2024/barbarian.md` "Relentless Rage rolls its save unasked" against `rulesets/dnd-5e-2024/modules/barbarian.yaml:423-438`. Two is a thin sample. The spec: `SPEC.md` went from 29,844 to 8,801 bytes and holds one unbuilt section ("Point spaces", "Plan: none yet") and open questions; `spec/decisions.md` from 24,009 to 639; `spec/srd-ruleset.md` is gone. I found no built section left. One stale line outside the spec: plan #182's Goal still says "Every document, engine, host, and log reader written for v2.0.0 keeps working unchanged."

**Against "Strong":** every sampled trace completes to a task, and the final PR does put the calls most worth reversing first (its first is the one the owner must act on before a release). It is not a 9 because most owner calls did not make the trip and nothing says which.

### Criterion 10, bullet by bullet

- **The owner's messages, classed.** `R/ledger/owner_messages-judged.csv` (written by `reader-c-judge.mjs`). 25 rows: 15 into the orchestrator, 10 into four child sessions. **16 decisions, 4 corrections, 5 chores.** 18 came from the desktop app and 6 from a phone. Two more messages and an interrupt went into an outside session (`RCLUAV`, 12-24T21:12Z), to nudge sessions halted by the usage limit; they are not in the table.
- **How long work waited on them.** Measured from the orchestrator's asking turn to the answer:

| Asked | Answered | Wait | What stood still |
|---|---|---|---|
| #192 recommendations | 12-24T21:53:52Z | 12 min | #193 |
| Bundle size limit, 22:25 | 22:37:47Z | 13 min | PRs 272 and 273, merged 23:02 and 23:05 |
| Three 5e map recommendations | 23:10:52Z | 3 min | nothing |
| Three format additions, 12-24T23:25 | 12-25T01:41:32Z | 2 h 16 min | the format review #203, which started 02:08: about 62 minutes on the critical path |
| PF2e licence and host, 00:05 | 04:22 to 04:26Z | 4 h 21 min | #218, a side lane, for 82 minutes |
| Rename to `entrants`, 02:24 | 04:22:42Z | 1 h 58 min | nothing named |
| Resume after the usage limit reset at 07:10 | 07:31:35Z | 21 min | the whole build |
| Bloodied, 12-25T23:30 | 12-26T04:13:45Z | 4 h 43 min | nothing named |
| Merge PR 471, green at 12-27T01:26 | 03:21:39Z | 1 h 55 min | the release |

  From 12-25T07:32Z to 23:17Z nearly every closing message of the orchestrator says nothing is waiting on the owner.
- **Decisions learned too late.** (1) That v2.0.0 had to keep working: 37.6 hours in, finding C2. (2) That the format number stayed 4 though the format broke: first said at 12-26T22:19:42Z, in PR 471 as call 15. (3) That reviewers were mending: PR 471's "Snags" says "The review said 'fix'", after the fact. (4) That core's version rule was rewritten: in PR 347's own text on 12-25, not in PR 471.
- **Questions the plan or code already answered.** One found: `QCWuHU` (#198) asked the owner to raise the bundle limit at 12-24T22:38Z, 13 minutes after the orchestrator had asked the same and while PR 274 was raising it. The owner answered both, then corrected the worker three times in 45 seconds ("Pardon. This was already done in a separate PR."). I read only the excerpts of the 34 rows of `worker_questions.csv`, and found no other.
- **Can the final PR be read on a phone in a few minutes?** Yes, as far as the owner needs. PR 471 is 7,242 words, but the TL;DR is 151 words and the 19 ranked calls are 790, about four minutes together. "Smaller", "Not done" and "Snags" add 623 words. Everything after that is tables and one collapsed block for later sessions. Each call is one or two plain sentences with the other choice named.

**Against "Strong":** the owner made the decisions that were theirs and mostly at once. They also did bookkeeping five times, three of them restarting sessions after a usage limit, and the one decision that changed the version number was not brought to them.

## 2. Findings, worst first

### C1. Sessions spent their budget reading before they built, so 42 of 185 handed over

**What happened.** A child session's first call already held 90.7k to 93.1k tokens (median 91,464), before it read anything of its task. Fresh workers then made their first change at a median of 256k tokens, 7.8 minutes in (n=104). The 30 fresh sessions that went on to hand over made theirs at a median of 383k (p25 318k, p75 449k); 25 of the 42 handed-over sessions first changed a file at 300k or more, 14 at 400k or more. The 47 children that reached 500k did so a median of 27 minutes after their first call (p25 19, p75 56). Two reviewers on #232 took 7 minutes each.

**Evidence.** `reader-c-context.mjs $S/big/calls.csv`; `reader-c-orient.mjs $S/flat` (rows in `S/work/c/orient-rows.tsv`). Context rose by 46.1M tokens after Bash calls (11,202 calls, 342 single rises of 20k or more) against 2.5M after Read calls (137 calls). Example: `1sbKeS` (#202), 12-25T00:05:05Z to 00:05:44Z, went from 90.7k to 331.7k in 39 seconds by `cat` of whole source files and docs, crossed 500k at 00:20 and handed over at 00:21. The orchestrator saw it and added "Read large files by section: whole, they take most of your room" to 76 prompts from 12-25T23:30:28Z (`reader-c-prompts.mjs`). It changed nothing measurable: fresh workers with the line first changed a file at a median 278k (n=33, 7 handed over), those without at 251k (n=71, 12 handed over).

**Cause: model, on core's own shape, with a kit share.** The model reads whole files through Bash. Core's source, docs and rulesets are large single files. The kit's share: the budget is one number that the hook speaks of only once it is passed, `next-subissue` says only "Read what they cite, not the whole plan", and 18% of the budget is gone before the first call (what fills it can't be attributed from the transcripts: the platform's prompt, tool lists and the account's plugins are all in it).

**Cost.** Measured: the 30 fresh sessions that handed over spent 278M of their 790M cache-read tokens before their first change. The 46 sessions that took over spent 258M cache-read tokens (5.2% of the build's 4.93B) and 7.9M cache-write tokens (9.7%) before theirs. 629 calls were made at 500k or more, for 333M cache-read tokens. Estimated: 35 to 40 sessions that a build with the same tasks would not have needed.

**Certainty.** The counts are measured. That reading is the cause is inferred from where the context rose; no session says why it read whole files.

**Smallest change.** `scripts/hooks/budget.mjs`: speak once at half the budget when the session has not yet committed or edited anything ("Half your room is used and nothing is changed. Read by section, with `git grep -n` and `sed -n`, not whole files"). The hook already runs after every Bash call and already reads the transcript. The next build shows it worked if fresh workers' median context at first change is under 200k, fewer than 15% of child sessions hand over, and single Bash rises of 20k or more fall below 100.

### C2. Whether v2.0.0 still had to keep working was never asked of the owner (lead 8)

**What happened.** Plan #182's Goal says "Every document, engine, host, and log reader written for v2.0.0 keeps working unchanged." The promise was inherited: the spec had said since 11-30 that v2.0.0 was shaped "so that v2.1.0 only adds" (`5f6611ad`, PR #31). The session that wrote the plan (`KcMVS`, from its first event at 12-24T09:20:32Z to 20:38Z) carried it into the Goal and five acceptance criteria without asking whether it still held. That session holds six typed owner messages, none about compatibility, and no question on it from the session (`show.mjs KcMVS --kinds user`). v2.0.0 was released while the plan was being written (`KcMVS` 12-24T10:51:24Z: "v2.0.0 merged (#181)"), and only the owner knew that nothing had been built on it. The rule then stood as an acceptance criterion in #193, #203, #252, #278 and #287. On 12-26T10:17:00Z the orchestrator mentioned, as status, that the review was "checking whether an older game could now be refused". The owner answered 2 minutes 14 seconds later: "I don't really care about keeping v2.0.0 unchanged. I didn't develop anything with it."

**Evidence.** `reader-c-compat.mjs $S/gh $S/big/prompts list`: before the owner's message the rule is cited in 8 issue bodies, 5 PR bodies, 4 comments and 2 prompts. #291 (12-25T02:54Z) left a fix out because "Refusing it would refuse documents that v2.0.0 loads". The decision is recorded at core issue 182, comment 8090631885. `write-spec` at `0d7fac3`, step 1: "Test each limit, default or workaround the design would inherit against the code, and find who decided it. **Precedent isn't contract**"; step 3: "Ask the owner about those on the repo's stop list, and about anything that touches an invariant or a public contract, one question per message."

**Cause: plan, with a kit share.** The planner repeated an inherited promise about a public contract without testing it. `write-spec` step 1 tests inherited limits "against the code", and what decided this one was not in the code: it was whether anyone used v2.0.0. Step 3 asks only about "choices the goal leaves open", and a constraint from the last release does not look like a choice. `sentinel` has no step that tells the owner which acceptance criterion work is being turned down for.

**Cost.** In build work, small by the build's own account: #464 says the rule "cost little in what the games can do" and lists nine improvements passed up, four of them written down at the time as kept for v2.0.0. Measured: the research session that produced #464 (`AGcaWc`, $8.40, 28.5M cache-read tokens); half A of the final review wrote its first report on compatibility and replaced it (comment 8091057792); the five improvements #464 marks "Yes" were still open at the merge, and each breaks logs or documents again. Owner attention: one message. The question could have come 37.6 hours earlier, at planning, or 31 hours earlier, at #291.

**Certainty.** Measured for what was asked and when. That the owner would have answered the same on day one is inferred from their words. Who wrote the 11-30 spec line can't be told: one account does everything on GitHub.

**Smallest change.** `skills/write-spec/SKILL.md`, step 3: "A promise that something keeps working unchanged is a decision, even when the spec already makes it. Before it goes into a goal or a 'Done when', ask the owner who depends on the old behavior." The next build shows it worked if each such promise in the plan carries the owner's answer and its date, and no "Done when" line is rewritten mid-build.

### C3. Reviewers were told they may mend, and the role word in their prompts switched the budget hook off

**What happened.** `review-build` says "Change nothing: whoever fixes should not be the one who judged." The orchestrator's prompts for the two halves of the #252 review (`YoAj7c`, `hZy3gR`, 12-26T09:51Z) say "a small fault that is plainly wrong, you may mend on a branch of yours", and the second look (`yAyNxW`, 17:43Z) was asked to mend. All three prompts begin `kit-role: reviewer`. The hook matches `^kit-role: (worker|review)\s*$` (`scripts/hooks/context.mjs` line 39 and `budget.mjs` line 17 at `87c303c`), so it did not apply to them.

**Evidence.** `hooks.csv`: `budget_hook_applies` is false for the three. `YoAj7c` peaked at 646,386 and `hZy3gR` at 655,273, the only two children above 560k, with 37 and 65 calls after crossing 500k and no mention of the budget; the median for the 47 children that crossed is 11 calls. The five earlier reviewers, started with `kit-role: review`, stayed within 558k and wrote one comment each. The second look's branch, `review/252-second`, was then carried on by `zJco23` ("Review (3)") and `SW4VXA` ("Review (3b)") and became PR 469 (+1,897 −393, 56 files), merged 12-27T00:44Z as the last step before the final PR. No session was started after it to review it (`sessions.csv`). PR 471 says of it: "Not every line of the 22 mended issues was played again in the second look." Reader A's notes in `S/notes/reads.md` list the reviewers' commits.

**Cause: kit and model.** The hook trusts one exact word and is silent when a `kit-role` line matches nothing. The rule that a reviewer changes nothing is prose in a skill the orchestrator's own prompt overrode. The orchestrator wrote these prompts by hand in place of the kit's.

**Cost.** Measured: 102 calls past the budget in two sessions. Estimated at 0.5M to 0.65M cache-read tokens a call: 55M to 65M. The larger cost is not in tokens: the last 1,900 changed lines of the build began as a reviewer's own mends and were reviewed by nobody independent.

**Certainty.** Measured. Whether the reviewers' own mends hid a fault is Reader A's to say.

**Smallest change.** `scripts/hooks/context.mjs` (and the same pattern in `budget.mjs`): read `reviewer` as `review`, and when a first message has a `kit-role:` line the hook does not know, say so once. The next build shows it worked if `budget_hook_applies` is true for every child and no child peaks more than 60k above the budget.

### C4. The final PR kept about one owner call in nine, and nothing records the cut

**What happened.** `kit final-pr 182` drafted 1,208 lines and 120,577 characters, about 1,000 of those lines being every step PR's "For the owner" (`5gygyT`, `toolu_01SWRJYFTHfa6HQk5TFiEHfG`, 12-27T00:20:46Z). The list that went into PR 471 was made two hours earlier by a subagent told "at most 20 numbered calls… at most 12 short bullets" (`toolu_01PDBZpXMrGGRQgARf8Z5u9V`, 12-26T22:15:49Z). The orchestrator's `build_final.py` took only the step table and the `Closes` lines from the kit's draft.

**Evidence.** Of about 60 items in eight sampled PRs, about 7 are named in PR 471 (section 1, criterion 8). After merging, the owner asked for "the 'for the owner' list and the smaller nits as an issue" (12-27T08:26:38Z). #473 repeats the 19 calls; a grep for 14 words from the dropped items finds none of them in PR 471 or #473.

**Cause: kit.** `kit final-pr` produces a list no one can read, `sentinel` step 5 says "Merge duplicates, and lead with the calls most worth reversing", and neither says where the rest goes. Which calls to drop was left to a model's judgment, with no trace.

**Cost.** Owner attention, estimated: a call such as "a silenced druid in Beast form can't cast a Verbal spell" (PR 370) or who deals next in gin rummy (PR 298) can be found now only by opening the step PRs, which PR 471's table links. No work was lost.

**Certainty.** Sizes and the sample are measured; matching items to PR 471 is my reading, within two either way.

**Smallest change.** `scripts/commands/plan.mjs` (`finalPull`): write every gathered owner item to one issue, grouped by PR, and put a link to it and an empty ranked section in the draft; `skills/sentinel/SKILL.md` step 5: "Rank at most twenty into the PR. The issue holds them all." The next build shows it worked if a sampled step-PR item is found by searching one issue, and the owner does not ask for the list again.

### C5. One PR per task stopped holding when lanes shared files (lead 2)

**What happened.** From 12-25 afternoon, PRs that were finished and green went stale when a sibling merged first, because each 5e PR rewrote the ruleset's version in about 50 files and regenerated the same recorded matches (the orchestrator's own words in #342). Nine sessions handed over a PR that only needed a sibling's merge taken in. From 12-26T02:42Z the orchestrator landed PRs in batches, and from 05:40Z told sessions "Open no PR", in 36 prompts.

**Evidence.** `prs.csv`: 34 PRs closed unmerged and carried by another (18 by PR 412). `branches.csv`: 25 branches with no PR of their own, all carried, 15 of them by PR 465. `checks.csv`: 517 of 521 workflow runs are `pull_request` events, and none ran on a branch without a PR. What the gate checked was the carrier alone: PR 465, 189 commits, 300 files, +19,948 −4,900, CI green at `1de3742` (16:46:41Z) and `a46425b` (17:20:49Z), `kit check-pr` failing twice before it passed, then "PR 465 passed the gate (`npm run check`; 7 on GitHub)… Closed: nothing" (12-26T17:42:22Z). The mend sessions were told to finish "When `npm run check` passes (but for records that the gathering will make)" (`j9LNMR` prompt, 11:14Z), so each branch was pushed with the full check knowingly red. Three branches hold a tip commit that is in no merged PR (`9d2a437`, `7ff5519`, `fab0e3a`); the one with content, `7ff5519`, arrived by another commit (`bench: 50` is in `af177c6:tests/sequencer.ts`). The record left: a comment on each mend issue, 18 issues closed by hand, and branches that still exist.

**Cause: core's own shape, the plan, and the kit.** Core stores recorded matches and a version string that every ruleset PR rewrites. The plan ran lanes side by side over them, against `write-spec`'s "Split where nothing is shared". The kit describes one squash per step and has no shape for a step that lands with another.

**Cost.** Measured: gathering the mends took two sessions (`6d5KSu`, 129 minutes, ended by the usage limit; `MJ4sGo`, 228 minutes, 52.4M cache-read tokens) and 5 hours 56 minutes from the start of gathering to the merge. The four batch sessions took 354 minutes of wall time and 88.9M cache-read tokens. Whether batches saved more gate runs than they cost belongs to lead 1 and another reader.

**Certainty.** Measured. The split of blame between core, plan and kit is judgment.

**Smallest change.** `docs/process.md` "Kinds of PR" and `scripts/commands` for `gate`: let a step PR carry others. It lists them under `Carries:`, `kit gate --merge` closes the issues the carried PRs and branch commits name, and closes the carried PRs with a pointer. The next build shows it worked if no issue is closed by hand and every branch in `branches.csv` has a PR or is named in a `Carries:` line.

### C6. Watching a PR to green woke full sessions 215 times, 183 of them to do nothing

**What happened.** `next-subissue`'s Claude Code steps tell a cloud session to subscribe to its PR and end the turn; each check result then wakes it. Each wake re-reads the session's whole context.

**Evidence.** `reader-c-subs.mjs $S/flat`: 97 children subscribed and 91 unsubscribed. 215 child turns were woken by a GitHub event; 183 made no substantive call. They read 325.1M cache-read tokens, 6.6% of the build, a median of 1.28M a wake. `reader-c-aftergreen.mjs`: 75 of 94 sessions whose PR went green had a turn after it.

**Cause: kit.** `skills/next-subissue/references/claude-code.md` line 3, repeated in the template for a repo's `CLAUDE.md`. Under sentinel the orchestrator's `kit advance` reads the same checks and already messages the worker when one fails.

**Cost.** Measured: 325M cache-read tokens, of which the 32 turns that did something were needed.

**Certainty.** Measured.

**Smallest change.** `skills/next-subissue/references/claude-code.md`: "Started by an orchestrator, don't subscribe: open the PR, say so and end. It tells you if a check fails." The next build shows it worked if child turns woken by GitHub events fall below 40.

### C7. Messages to a session past its budget arrived after it had handed over

**What happened.** The orchestrator kept steering sessions that were already at the budget. Nine sessions say a message reached them during or after the handover: `UKpyxt` (#226), `nKGE1c` (#445), `KrHyX4` (#449), `jMEKLg` (#452), `dPUQHn` and `zLrTpY` (#454), `eqASX5` (#450: "Two messages from the orchestrator that I read only after handing over, so the branch follows neither"), `cujv94` (#456), `zJco23` (#252).

**Evidence.** `reader-c-grepsay.mjs`; five "addition to a handover" comments and one edited handover among the 51 comments.

**Cause: platform and kit.** A message waits for the turn to end. `sentinel` has no step to look at a child's context before messaging it, and `handover` has no form for an addition.

**Cost.** Estimated small: five extra comments, and at least one next session that had to do what two lost messages asked.

**Certainty.** Measured from the sessions' own words.

**Smallest change.** `skills/sentinel/SKILL.md`, step 2: "A child past its budget gets no new work. Put it in the next session's prompt." The next build shows it worked if there are no "addition to a handover" comments.

### C8. Two of three usage-limit halts needed the owner to restart the build

**What happened.** The limit stopped the sessions three times (`turns.csv`, status 429): 12-24T20:55Z, 12-25T04:52Z and 12-26T12:37Z. After the first, the owner had an outside session nudge 12 halted sessions (21:12Z). After the second, the orchestrator's check-in had fired into the limit at 05:00:24Z, nothing woke it at the 07:10Z reset, and the owner typed "Something went wrong while you were working. Please continue" into three sessions at 07:31Z. Before the third, the orchestrator scheduled a wake itself (12-26T11:55:22Z, turn 262) and resumed at 13:54:34Z with no owner.

**Cause: platform and kit.** `sentinel` says nothing of a usage limit (no match for it in the skill at `87c303c`).

**Cost.** Measured: 21 minutes of standstill after the second reset; 3 of the owner's 25 messages, and 2 more typed into an outside session.

**Certainty.** Measured.

**Smallest change.** `skills/sentinel/references/claude-code.md`: "When a turn ends on a usage limit, schedule one wake for the reset time; on waking, send each halted child its last message again." The next build shows it worked if no owner message is classed "chore: resumes".

### C9. Tasks too big for one session were cut up by handing over

**What happened.** Seven handovers were planned below the budget because the task could not fit: #225 (about 280 ledger units, three sessions), #391 (160 units), #245, #369, #229. From 12-25T08:14:08Z, 22 prompts carry lines such as "This may be two sessions' work" or "If your room runs short after about 60 units, hand over again".

**Cause: plan.** `write-spec` step 5 says to size each task for one session. These were sized by subject, not by count. The kit's share is small: the skill gives no way to count.

**Cost.** Estimated: seven take-overs, about 22M cache-read tokens at the median. The handover form worked for it.

**Certainty.** Which handovers were planned is my reading of their text.

**Smallest change.** `skills/write-spec/SKILL.md` step 5: "Where a task is a list (units, spells, stat blocks), give the count, and split above what one session has built before." The next build shows it worked if no prompt says a task may be two sessions' work.

## 3. What went right

- **R1. A handover was a pointer the next session could trust.** All 51 handover comments are on the issue and end with the status line. 41 of 41 named commits exist. 43 of 46 had a next session, each started by a prompt that linked or named the handover. Next sessions made their first change after a median 4.5 minutes and 18.5 calls. In 43 take-overs I found one statement of the handover contradicted (`WC9xhb`). One sampled "check passed" claim is true in the transcript (`kNrh9K`). No child session was compacted. Measured, except the sample, which is three read in depth.
- **R2. What a script checked, held.** `kit check-pr` named a problem ten times and each was put right before the merge. All 78 PRs merged into the integration branch have a merge line from `kit advance` or `kit gate --merge` (78 lines, 78 distinct PRs), and the gate stopped PR 400 when the merged result failed (12-26T03:37:02Z). Measured (`command_failures.csv`, `orchestrator_kit_lines.csv`).
- **R3. The budget hook did its job where it applied.** 42 of the 45 sessions it applied to that crossed 500k turned to handing over within a median of 11 calls and peaked at 558k or less. Measured by inference: the hook's own words are not in the transcripts.
- **R4. The record traces.** Twelve of twelve sampled lines reach a task. Squash subjects carry PR numbers, carried PRs end with a pointer to their batch, the spec shrank to what is unbuilt, and six of six checked PR claims match the diff. The final PR is a merge commit, so `main` holds the 78 step commits. Measured, on samples.
- **R5. Decisions were cheap for the owner.** The orchestrator asked with a recommendation, and seven of the sixteen decisions are under 80 characters ("go with your recommendations on all three", "Yes to all 3"). Six of the 25 messages came from a phone. For nearly 16 hours on 12-25 nothing waited on the owner. Measured.
- **R6. The final PR leads with what matters.** The first call is the licence notice the owner must check before a release; calls are one or two sentences with the other choice named; the orchestrator itself raised a rule break that no step PR had mentioned (the format number). Measured for the text; that the ranking is right is my judgment.
- **R7. The orchestrator learned to wake itself after a usage limit** (12-26T11:55:22Z), which is the change C8 asks the kit to adopt.

## 4. My leads

- **Lead 2, branches with no PR: confirmed.** 25 branches, 15 of them `review/*`. `kit gate` checked none of them: it and CI checked only the PR that carried them (PR 465 for the review's mends, PRs 412, 421, 431, 440 and 442 for the others), as one diff of up to 300 files. Each branch was pushed with the full check knowingly red on recorded matches, by instruction. The record left is a comment on each mend issue, a carrier PR that says "Part of #252" and closes nothing, 18 issues closed by hand, and the branches themselves, which are the only place the per-fault commits survive. Nothing was lost that I could find. Finding C5.
- **Lead 5, early handovers: confirmed as context, with two smaller causes.** Of 46 handovers about 27 were context reached mid-build, 9 were a finished PR waiting to take in a sibling's merge (all past the budget), 7 were a task too big, 2 a reviewer out of room and 1 the usage limit. The 30 to 60 minutes is how long it took to fill 500k: a median of 27 minutes, most of it reading before the first change. Findings C1, C5, C9.
- **Lead 8, the version change: confirmed, and the question could have come at planning.** The owner relaxed the rule at 12-26T10:19:14Z, 2 minutes after first hearing that work turned on it. Before that it stood in 8 issues, 5 PRs, 4 comments and 2 prompts, and at least four fixes or improvements were written down as left out for its sake. The build's own account is that it cost little in what the games can do. The promise came from the spec of 11-30 and was carried into the plan unasked; one question at planning, or at #291 on 12-25, would have settled it 31 to 37 hours sooner. Finding C2.

## 5. Earned nothing

Rules, steps and commands in my area that shaped nothing I could measure. None of these is proven useless: each is a candidate to delete or to make leave a trace.

- **`kit final-pr`'s gathered "For the owner".** About 1,000 lines that were not used: the list was made from the PR bodies by a subagent two hours before the command ran, and `build_final.py` took only the table and `Closes` lines. (C4.)
- **`handover`'s "read the design on the base" with `git show origin/<base>:<spec>`.** 7 of 43 next sessions ran it.
- **`handover`'s "repeat standing instructions" by that name.** 2 of 43 next prompts say "Standing instructions"; the orchestrator's own "What the owner wants" block did the work in 5 of 40 takeover prompts.
- **The Stop hook's quick checks (`npm run typecheck`).** No trace in 186 sessions. It may have passed every time in silence; it cannot be shown to have run.
- **The session-start stamp.** No stamp line is in any transcript, so it told nobody reading afterwards which copy of the kit a session had.
- **"A session ends when its PR is green" (`process.md`).** 75 of 94 sessions went on after green, 30 turns of that at the orchestrator's asking. As practiced it is not a rule.
- **`kit claims`.** Five runs, all by children, none by the orchestrator. I did not trace what they changed.
- **The orchestrator's "Read large files by section"** (the run's, not the kit's): 76 prompts, no measurable effect.

## 6. Samples and limits

**Samples.** All seeded draws use mulberry32 with seed 472, over a sorted pool, without replacement (`reader-c-lib.mjs`, `reader-c-sample.mjs`).

- *Handovers* (`handovers`): pool is every session that wrote a handover body or ended `handed_over`, by role. Drawn: workers `soeytp` (#363), `UiDGkm` (#329), `a1rMsH` (#245), `nbCj8w` (#248); fixers `cujv94` (#456), `eqASX5` (#450), `KrHyX4` (#449). Extremes taken as well: `75kySs` (shortest, highest peak), `CxWQHR` (longest, 196 minutes), `TiZyGW` (lowest peak), `1sbKeS` (first), `6d5KSu` (usage limit), `n3jVTu` and `SWAMb7` (no next session linked), and the chain `dPUQHn`→`zLrTpY`→`bG5T1V`→`XVF9JB`. Read in depth: `1sbKeS`→`rCTD6Q`, `kNrh9K`, `a1rMsH`→`QSDvMv`. Opening or closing narration only: `Rj23N1`, `yd2JWy`, `TiZyGW`, `hksrNt`, `1YmBuW`. The rest of the sample was counted by script and not read.
- *Lines* (`lines /home/user/core`): three files drawn from each of `src/`, `tests/`, `rulesets/` and docs among those the build added or changed (recorded matches and generated validators left out), one added line drawn from each: `src/schemas/behaviorSet.ts:56`, `src/schemas/kit.ts:10`, `src/node.ts:183`, `tests/dnd-warlock.test.ts:558`, `tests/dnd-aim.test.ts:112`, `tests/dnd-castings.test.ts:72`, `rulesets/dnd-5e-2024/content/spells.yaml:81`, `rulesets/dnd-5e-2024/modules/characters.yaml:654`, `rulesets/battleship/maps/board.yaml:4`, `docs/rulesets/dnd-5e-2024/barbarian.md:38`, `docs/rulesets/dnd-5e-2024/sorcerer.md:2`, `docs/api.md:458`.
- *PRs* (`prs`): merged step PRs by when they merged, three each: early 299, 302, 281; middle 347, 357, 377; late 442, 421, 429; and three carried by a batch: 399, 398, 383. Claims checked against diffs for 299, 302 and 377 only.
- *Owner items* (`owner`): eight merged PRs: 357, 370, 298, 311, 323, 467, 316, 270.

**What I could not read, sample or attribute.**

- Hook output is not in the transcripts. Whether the budget notice, the stamp or the quick checks ran is inferred or unknown.
- What fills the 91k tokens of a child's first call.
- Why any session read whole files, or why the orchestrator let reviewers mend: no reasoning is recorded.
- One account does everything on GitHub, so who closed or merged something is taken from transcripts, not from GitHub.
- Several counts rest on a pattern matched against text (handover sections, whole-diff commands, takeover prompt wording, classes of handover). I say so where it matters; they are lower bounds or within a few either way.
- My script `reader-c-hochecks.mjs`, meant to test every "check passed" claim, matched the handover's own text and is not to be relied on. One such claim was verified by hand.
- Docs against code rests on two statements. Six of the nine sampled PR descriptions and seven of the fifteen sampled handovers were not read in depth.
- The three sessions PR 471 says were "closed too early", one losing two commits, I did not trace.
- I read the orchestrator's account (PR 471, its closing messages) after forming the findings above. It differs from mine in one place: PR 471's "Snags" says of the usage limit "Each went on where it was", where two of the three halts needed the owner (C8). It agrees on the batches, the 100 sub-issue limit and the reviewers' mending, and it states the format-number break that no step PR did.
- No ledger error found. One thing to know: `sessions.csv` `continues` holds short ids, not full session ids.
