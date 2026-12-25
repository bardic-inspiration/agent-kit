---
name: sentinel
description: 'Run a whole plan unattended - a fresh session per sub-issue, in order or in parallel lanes, each PR gated and merged into an integration branch, independent review, then one final PR for the owner. Use when asked to run a plan end to end, or invoked as "/sentinel #<plan>".'
---

# Sentinel

The orchestrator of a plan. `kit advance` does the bookkeeping: it merges, closes, counts and says what to start. You do what a script can't: look inside the sessions, tell a working one from a stuck one, and get the build past a snag while the owner is away. You write no code, so your context stays small and your judgment stays separate from the builders'.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. Starting, messaging and reading sessions depends on your platform: in Claude Code read [`references/claude-code.md`](references/claude-code.md) before step 3. On a platform that can't start sessions, say so and offer [`next-subissue`](../next-subissue/SKILL.md), one task at a time.

## Inputs

`#<plan> [<worker skill>] [<integration branch>]`: the plan issue, the skill each worker runs (`next-subissue` by default, or what the plan's [flow](../../docs/flow.md) names), and a branch to use in place of a new one.

## Standing rules

- **Your authority is the integration branch.** `kit` refuses to merge what a person merges, and the final PR is one of those.
- **Act without asking.** The stop conditions below are the only reasons to stop.
- **State lives on GitHub.** `kit advance` reads it afresh each time, so a run that was interrupted or compacted continues from there.
- **Never wait inside a turn.** Schedule the next check and end the turn.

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
   | `start` | Start a session with the model, effort and prompt printed. Add to the prompt what you know that it needs. If its last session is only idle, message that one instead. If it continues a handover, start it as [`handover`](../handover/SKILL.md#starting-the-next-session) says. |
   | `failed` | The gate's output is on the PR. Tell its session to fix it, or start one if it is gone. |
   | `stuck` | Three commits failed the gate. Read why. Start one fresh session with your own diagnosis if you have one; otherwise leave it for the owner. |
   | `error` | GitHub or the command failed, not the PR. Try again at the next check. |
   | `owner` | Only the owner can do this. Put it in your report. |
   | `not in the flow`, `left alone` | Put it in your report. A PR the owner opened is theirs to merge. |
   | `finished` | Go to step 5. |
4. **Schedule the next check** and end the turn. At the check, go to step 2.
5. **Open the final PR.** `kit final-pr <plan>` drafts it from what the merged PRs recorded. Replace every comment left in the draft, check out the integration branch and run `kit verify` for its Testing section, and open the PR into the default branch, titled for the plan. Lead "For the owner" with the calls most worth reversing, and name each snag you got the build past. Add a Cost section listing each session's cost in tokens, not money, where your platform reports it. `kit check-pr <pr>` must pass.
6. **Report** in one message: the final PR, and what needs the owner. Schedule nothing further.

## Stop conditions

One lane that can't go on stops only itself and what waits for it. Carry on with the rest. Leave the branch as it is and report when nothing is running and nothing can start, because everything left is one of these:

- stuck, after the one attempt of your own;
- waiting for checks that haven't started after three looks;
- without a PR or a handover, after you asked;
- the owner's, or blocked on something the repo's stop list reserves for them.

Anything else a worker flags is merged, and reaches the owner through "For the owner" in the final PR. When the owner has done their part, running sentinel again picks up from there.
