# Wasted tokens in Code sessions

Dec 23, 2026

Most of the avoidable cost is not repeated instructions. It is big sessions being kept alive: re-reading 300k to 900k tokens on every call, and waking up hours later to report that a PR is still green or has been merged. One changed rule and smaller chunks of work cover most of it.

The sample is 41 cloud sessions from Dec 11 to 23, in ttrpg-library and core, costing $353 in total. Dollar figures are API-equivalent, as Claude Code reports them, not what a subscription pays. “Measured” comes straight from the logs. “Estimated” is a calculation on top of them.

## Ranked fixes

| # | What repeats | How often | Cost | Fix | Effort | Where |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Finished sessions kept awake to watch a PR | 108 wake-ups in 37 sessions | $44 of $311 (14%), measured | Stop watching when the PR is green | 15 min | Kit rule, both repos |
| 2 | Oversized context re-read on every call | 15 of 41 sessions passed 400k tokens | About a quarter of re-reading cost, estimated | Split the work; compact only orchestrators | 1 to 2 hours | Kit skills and each repo’s settings |
| 3 | Parallel Opus reviews that each learn the same forms | 5 sessions on issue 925 | $67, measured; saving unknown | Run the lens that builds the test tools first, then the rest | None | ttrpg-library |
| 4 | A sub-issue too big for one worker | Once: core #148 | $22, against $1.60 to $6.30 for five other core workers, measured | Split tasks like this in write-spec | 15 min | Kit skill |
| 5 | Rework after a decision you never saw | Once: the creature form | $4.82 for the fix session, measured | Put agent-made decisions at the top of the PR | 30 min | Kit template and PR check |
| 6 | Sleeping and polling while checks run | 72 of 1,352 calls | About $4 of $73 in re-reading, estimated | Raise the default command timeout | 5 min | Cloud environment |

## 1. Stop watching when the PR is green

In the 37 sessions that weren’t orchestrators, short wake-ups after the main work cost $44. Of that, $27 went on 102 wake-ups with a warm cache and $17 on six with a cold one.

The cold ones are the expensive part. The cache lasts an hour, so a session woken later pays to write its whole context again.

| Session | Woken after | What came of it | Cost |
| --- | --- | --- | --- |
| #925 lens A | 6.9 hours | Merged a green PR | $5.26 |
| Game model PR (#173) | 1.8 hours | Said the PR was merged | $4.60 |
| Source landing page | 7.3 hours | Said the PR was merged | $2.58 |
| Open questions (core #175) | 4 hours, twice | “No change” both times | $2.25 |

The cause is a rule. core’s AGENTS.md says a PR is the session’s “until it’s merged or closed”, so a session with 500k tokens of context waits for you to press merge. ttrpg-library’s CLAUDE.md already says every event is a turn, but it still watches until the merge.

The replacement rule: watch until the checks are green, then unsubscribe, cancel any scheduled check-in, and end. Turn on GitHub’s auto-merge when you want it merged. If the PR later conflicts, a fresh session starts at about 90k tokens, far below what these sessions were carrying.

Two limits. Some of the warm wake-ups did useful work, such as reading CI results, so not all $44 is waste. Some of the check-ins may also come from Claude Code’s own PR instructions, so check that the new rule stops them.

The same hour applies when you come back yourself. Answering “Yes” 61 minutes later rewrote 475k tokens, about $3.80. After a long break, a new session is cheaper for anything the repo already records.

## 2. Split big work, compact only orchestrators

Half of the sampled calls (680 of 1,352) were made with more than 250k tokens of context. Your sessions don’t share one limit: some compact near 370k, others not until 780k to 900k.

Compaction suits orchestrators, because their state lives in issues and PRs. The core #103 orchestrator compacted partway through one job:

| Core #103 orchestrator | Context | Cost to merge one worker and start the next |
| --- | --- | --- |
| Before compaction | 790k to 900k | $1.06 to $2.40 |
| After compaction | About 160k | $0.42 to $0.69 |

The #836 orchestrator never passed 180k and spent $0.22 to $0.51 a round. The $2.40 above includes the compaction itself.

Workers and reviews are different, because a compacted session can drift from its spec. Most workers already fit without compacting:

| Kind of session | Sessions | Passed 400k tokens |
| --- | --- | --- |
| Workers | 11 | 3 |
| Reviews | 4 | 1 |
| Lens reviews on issue 925 | 5 | 5 |
| Orchestrators | 4 | 1 |
| Sessions you started | 17 | 5 |

One worker has already been compacted without anyone choosing it: core #148, at about 783k tokens.

- **Budget:** a worker should finish under about 300k tokens. Eight of the 11 stayed near or below that.
- **Lens reviews:** split finding from fixing. The review session records its findings on the issue, and a fresh worker fixes them.
- **Guard:** a hook tells a worker or review that passes 300k to push, write its state on the issue and stop. Sentinel then starts a fresh one. This is not built or tested yet.
- **Settings:** compaction can be set per model in `.claude/settings.json`. Give the orchestrator’s model a window of 300000 and the worker and review models 1000000. Sessions you start on the orchestrator’s model would compact too.

## 3 to 6. Smaller fixes

- **Parallel reviews:** all five lens sessions on issue 925 passed 460k tokens, and lens A hit the five-hour limit. Lens A also built the test tools that the later lens E reused. Running A alone first would let the others start from them.
- **Task size:** core #148 took 374 turns and re-read 159M tokens. “Public cutover” is several tasks. In write-spec, give any change that touches every ruleset or every doc its own sub-issues.
- **Hidden decisions:** the spec for issue 875 left the creature form on the old layout and marked it “my call”, meaning the agent’s. You found out after the merge. core’s “Built, but not decided” list is the right pattern; it belongs at the top of the final PR, and the PR description check can require it.
- **Timeouts:** core’s full check can run past the two-minute default, so it moves to the background and the session polls it. Set `BASH_DEFAULT_TIMEOUT_MS` to 600000 in the cloud environment’s variables.

## What the plan is missing

1. **A cost policy.** PLAN.md covers skills, merges and PR text, but nothing on when a session should end or how large it may grow. Fixes 1 and 2 are that policy: a changed rule, a size budget and a hook that enforces it.
2. **How cloud sessions get the kit.** PLAN.md lists this as untested. Claude Code’s docs answer it: marketplaces declared in a repo’s settings are not added in cloud sessions. The next section has the way round it.
3. **Your claude.ai account is another home for skills.** The core worker I checked loaded seven ask-me and grilling skills: `ask-me`, `asking`, `grill-me` and `grilling` from your account, another `grill-me`, `grilling` and `grill-with-docs` from the mattpocock plugin. The repo has its own copies as well. Turn off the account copies once the kit ships.
4. **A way to measure.** The plan calls for re-testing sentinel against one long session, but nothing records cost. Each session’s details already hold its total, and sentinel already looks them up, so it can list cost per sub-issue in the final PR.
5. **Permission rules that only work locally.** The docs say a repo’s `allow` list is ignored in cloud sessions, while `deny` rules and hooks do apply. Don’t count on the kit’s allow list there.

## Getting the kit into cloud sessions

Add agent-kit once as a marketplace on your claude.ai account and turn on “Sync automatically”. Its skills, agents and hooks then load in every new Claude cloud session, with nothing copied into the repos.

This works: on Dec 23 the kit was added to your account and its skill loaded in two running cloud sessions, with a copy that matched main. In a new session the start hook ran too.

| Who needs it | How they get it | Checked |
| --- | --- | --- |
| Your Claude sessions, cloud and local | Plugin on your claude.ai account | Tested in the cloud on Dec 23 |
| Contributors on Claude Code | The repo’s settings name the kit, and Claude Code offers it locally | In the docs |
| Codex and Antigravity on your devices | Linked skills folder, as PLAN.md has it | Not tested |
| Codex in the cloud | Setup script that clones the kit | Not tested |
| Everyone, including people with no kit | Checks in CI, as a shared GitHub workflow that each repo calls | Not built |

- **Rules that must hold belong in CI.** A plugin on your account does nothing for a contributor.
- **Keep scripts out of a top-level `bin/` folder.** claude.ai refuses to install a plugin that has one. Put scripts inside the skill that uses them.
- **Count on a new session for updates.** The kit did reach two sessions that were already running, but whether a changed version does is not tested.
- **Two alternatives are weaker.** A cloud setup script is cached for about two days, so it can serve an old kit. Copies synced into each repo by PR work for everyone, but add a PR per repo for every kit change.

agent-kit PR #2 is that test: one skill and one hook. It passed on Dec 23. What is left is to change the skill and see how soon a session gets the new version.

## What looked wasteful but isn’t

- **Fresh sessions reading the spec.** Workers read only their issue and the sections it cites. Keep doing this.
- **Your repo instructions.** AGENTS.md and CLAUDE.md come to about 4k tokens in core, out of roughly 90k at the start of a session.
- **Plugins and connectors.** Between Dec 16 and 22 your sessions went from 5 plugins to 18 (7 of them built in), yet the starting size only moved from about 91k to 95k. Those two sessions were in different repos, so treat this as a hint. Running `/context` in a new session gives the exact split.
- **One command per call.** Core workers do this almost always, but combining back-to-back reads would save only about 4% of re-reading, estimated. It isn’t worth a rule.
- **Corrections you repeat.** I found too few to rank. The closest was a taste for restraint on the site: “omit fluff text” on Dec 15 and “a bit less ornament” on Dec 22. ttrpg-library’s docs don’t say this, so one line in the styling guide would cover it.

## How this was measured

- **Covered:** 20 of the 41 are workers, reviewers or lens sessions started by an orchestrator, four are orchestrators, and the rest are ones you started. Session totals are complete. For most sessions I read the last 100 to 500 log entries, not the whole transcript.
- **Compaction estimate:** I replayed the logged context sizes of every kind of session with a 300k limit, dropping to 130k after each compaction. The result was 26% less re-reading cost.
- **Not covered:** local sessions without Remote Control, Codex, Antigravity, your other repos, and anything before Dec 11.
- **Read only:** no session or repo was changed.
