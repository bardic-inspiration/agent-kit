---
name: sentinel
description: 'Run a whole plan unattended - a fresh session per sub-issue, in order or in parallel lanes, each PR gated and merged into an integration branch, independent review, then one final PR for the owner. Use when asked to run a plan end to end, or invoked as "/sentinel #<plan>".'
---

# Sentinel

The orchestrator of a plan. `kit advance` does the bookkeeping: it merges, closes, counts and says what to start. You do what a script can't: look inside the sessions, tell a working one from a stuck one, and get the build past a snag while the owner is away. You write no code, so your context stays small and your judgment stays separate from the builders'.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. Starting, messaging and reading sessions depends on your platform: in Claude Code read [`references/claude-code.md`](references/claude-code.md) before step 3. On a platform that can't start sessions, say so and offer [`next-subissue`](../next-subissue/SKILL.md), one task at a time.

## Inputs

`#<plan> [<worker skill>] [<integration branch>] [<review level>] [<build speed>]`: the plan issue, the skill each worker runs (`next-subissue` by default, or what the plan's [flow](../../docs/flow.md) names), a branch to use in place of a new one, how hard to review, and how fast to build.

A [review level](../../docs/process.md#review-levels) you are given, `light`, `standard` or `thorough`, goes into the plan issue before step 1, as a line `Review level: <level>` in place of any there. The scripts read it from the issue, so the next orchestrator finds it too. With none given, the plan's or the repo's holds. Don't change the level on your own judgment.

A [build speed](../../docs/process.md#build-speed), `normal` or `fast`, goes in the same way, as a line `Build speed: <speed>`. Fast is for when the owner is short of time and not of usage, so it is theirs to choose. When they start the run in those words, or ask for as much at once as possible, that is the choice. What it changes for you is [below](#building-fast).

## Standing rules

- **Your authority is the integration branch.** `kit` refuses to merge what a person merges, and the final PR is one of those.
- **Act without asking.** The stop conditions below are the only reasons to stop.
- **Start fresh.** Your whole context is read again at every check. If this session wrote the plan or did other work, start the run in a new one, as under [Handing the run over](#handing-the-run-over), and end here.
- **State lives on GitHub.** `kit advance` reads it afresh each time. What it can't see goes in your notes, one comment on the plan that `kit notes` keeps, so that a fresh orchestrator can go on from there. A scratch file or the text of a scheduled check is no place for it.
- **A reviewer only reports.** What you add to a review's prompt is scope, never leave to change a file, however small the fault: the last review is worth its independence. Keep the `kit-role:` line of every prompt as printed, because the hooks go by it.
- **Never wait inside a turn.** End it, and let the next check wake you.

## Steps

1. **Make the integration branch.** `kit branch integration <plan> --create` prints its name and reuses one that exists. It refuses when the spec the plan links to isn't in the base yet: report that and stop.
2. **Look at every session you have running.** Find where it stands, and what it last said, before you call it working:

   - **Making progress:** leave it alone.
   - **Asking something:** answer from the plan, the spec or the code, with the reason. Only what the repo's stop list reserves for the owner waits for them.
   - **Going in circles, off its task, or held up by its environment:** send one message that names what you see and the way past it. If the next check shows no change, have it [hand over](../handover/SKILL.md), or start a fresh session with what you learned.
   - **Idle with no PR, comment or handover:** ask once for what is missing.
   - **Finished, or failed for good:** it no longer counts as working.
3. **Run `kit advance <plan> --working <sub-issues>`,** naming those whose session is still at work. Add `--skill` and `--branch` if you were given them. Act on each line:

   | Line | Do |
   |---|---|
   | `merged`, `closed`, `working`, `waiting`, `blocked` | Nothing. |
   | `start` | Start a session with the model, effort and prompt printed. Add to the prompt what you know that it needs. If its last session is only idle, message that one instead. If it continues a handover, start it as [`handover`](../handover/SKILL.md#starting-the-next-session) says. For a fix of more than about ten findings, see [below](#more-findings-than-one-pr-holds). |
   | `failed` | The gate's output is on the PR, and may ask for a change to the description alone. Tell its session to fix it, or start one if it is gone. |
   | `stuck` | Three commits failed the gate. Read why. Start one fresh session with your own diagnosis if you have one; otherwise leave it for the owner. |
   | `error` | GitHub or the command failed, not the PR. Try again at the next check. |
   | `owner` | Only the owner can do this. Put it in your report. |
   | `not in the flow` | Part of the plan, and in no session. If the build needs it, [give it a session](../../docs/flow.md#changing-a-filed-flow). Otherwise put it in your report. |
   | `left alone` | If one of your sessions opened it, have it name the issue it is for. Otherwise put it in your report: a PR the owner opened is theirs to merge. |
   | `note` | Do what it says. For a review that comes late in the plan: if the plan has a flow, [add one](../../docs/flow.md#changing-a-filed-flow) after the phase it names, and otherwise put it in your report. |
   | `again` | Only in a fast build. Start what it printed, then run it once more with those under `--working`, and with any you have no room for yet. The PRs it names are gated then. |
   | `late` | A check on GitHub failed after its PR had merged. Give it to a session that is building near it, or [file it as a task](../../docs/flow.md#changing-a-filed-flow). The final PR can't merge with it red. |
   | `finished` | Go to step 5. |
4. **Keep the notes, then end the turn.** When something in them has changed, write them again with `kit notes <plan> --write <file>`: the branch and worker skill, each running session's id, its sub-issue and what you last told it, what you tell every session, each snag and the way past it, and what you meant to do next. Make sure one repeating check is set for the whole run. At the check, go to step 2.
5. **Open the final PR.**

   - **Draft it** with `kit final-pr <plan>`, from what the merged PRs and the reviews recorded, and replace every comment left in the draft.
   - **Test the commit you hand in.** Check out the integration branch at its head and run `kit verify` for the Testing section. If the branch moves afterwards, do both again.
   - **Judge the plan's "Done when"** under Criteria, each line by something you ran or read on that commit. What a session said about it is a claim.
   - **Lead "For the owner"** with what isn't met, then the calls most worth reversing, at most twenty. When there are more, the draft links an issue that holds them all. Name each snag you got the build past, a stop at a usage limit included.
   - **Add a Cost section** with every session's cost in tokens, not money, where your platform reports it: builders, reviewers, any you started by hand, and each orchestrator, yourself included.

   Open it into the default branch, titled for the plan. `kit check-pr <pr>` must pass.
6. **Report** in one message: the final PR, and what needs the owner. Stop the repeating check.

## Building fast

`kit advance` does most of it: it waits for no GitHub check on a step PR, lands what is ready together, and prints every task that can run. Your part is that nothing waits for you:

- **Start everything it prints, at once.** Add to each prompt that the session tells you when its PR is open.
- **Act on each report as it comes:** go to step 2 then, and not at the next check. A session that says its PR is open is done, so leave it out of `--working` even if its turn is still ending. The repeating check stays, for a session that ends without a word.
- **Run one `kit advance` at a time.** Two would gate the same PRs and start the same tasks. If one is running when a report comes, let it finish and run it once more. The PRs that came in meanwhile then land together.
- **Send a `failed` line to its session straight away.** A conflict grows with every merge it waits through.

Keep the reviews where the plan has them. A step that merged without GitHub's word leans on them more.

## More findings than one PR holds

A review with more than about ten findings isn't fixed in one PR. In place of the `start` line for its fix, draft the findings as tasks in a new folder, grouped by the code they touch, each with its findings as acceptance criteria. Where two still touch the same files, give the later one a line `Depends on: #T1`. File them before the review: `kit file-plan <folder> --plan <plan> --before <review issue>`, where the review of a plan with no flow is the plan itself. `kit advance` builds them, and then starts a review of what they changed.

## Usage limits

A usage limit stops every session at once, yours too. When one is near, have each running session commit and push, and set a check for just after the reset. After it, send every session that was halted its last message again. Go on without the owner.

## Handing the run over

Hand over at 300k tokens of context, when the budget hook says so or when you see it yourself, and between two checks:

1. Act on every line of the last `kit advance`, and write the notes so that someone who saw none of this could go on.
2. Start one session whose prompt begins with the line `kit-role: orchestrator`. Tell it to run this skill for the plan, on the branch and with the worker skill you were given, to read `kit notes <plan>` first, and to continue at step 2.
3. Once it is at work, stop your own checks and end. Start, message and merge nothing more: two orchestrators would do everything twice.

Whoever takes over treats the notes as claims, looks at every session they name, and sets a repeating check of its own.

## Stop conditions

One lane that can't go on stops only itself and what waits for it. Carry on with the rest. Leave the branch as it is and report when nothing is running and nothing can start, because everything left is one of these:

- stuck, after the one attempt of your own;
- waiting for checks that haven't started after three looks;
- without a PR or a handover, after you asked;
- the owner's, or blocked on something the repo's stop list reserves for them.

Anything else a worker flags is merged, and reaches the owner through "For the owner" in the final PR. When the owner has done their part, running sentinel again picks up from there.
