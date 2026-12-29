# Process

How work gets from an idea to `main` in a repo on the kit. Each skill holds its own steps; this page says how they fit together and why.

```
ask-me -> write-spec -> sentinel -> next-subissue, once per task -> review-build -> final PR -> you merge
          (grill-me)
```

A small change skips all of it: branch, build, open a PR.

Tasks run one at a time unless the plan holds a [flow](flow.md), which lets them run side by side, puts reviews and revisions between them, and names the agent for each.

## Where things are written

`docs/` describes what is built, in the present tense. `SPEC.md` holds what is designed and not yet built, and shrinks as it ships: the PR that builds a section moves it into `docs/`. A plan issue holds the order of a build. Decisions and their reasons are in PR descriptions. No file records history or status, so no file goes stale by standing still.

## Kinds of PR

A PR's kind follows from its branch, base, title and changed paths, which CI can compute. It never depends on a label, which an agent can forget. `kit policy` prints this table for a repo, with that repo's own kinds:

<!-- kinds -->
| Kind | What it is | Marked by | Into | Method | Merged by |
|---|---|---|---|---|---|
| dependency | A dependency update opened by a bot | branch `dependabot/**`, `renovate/**` | any | merge commit | person |
| revert | GitHub's Revert button | title `^Revert "` | any | merge commit | person |
| spike | Throwaway code that answers a question | branch `spike/**` or title `^spike[(:]` | any | never merges | person |
| final | A finished build, from its integration branch | branch `integration/*` | `main` | merge commit | person |
| step | One sub-issue of an orchestrated build | any | `integration/*` | squash | agent |
| release | A release | title `^release: ` | `main` | merge commit | person |
| standalone | A fix, feature or docs change on its own | any | `main` | merge commit | person |
| stacked | A PR into any other branch | any | any | merge commit | person |
<!-- /kinds -->

Every step PR becomes one commit on the integration branch. The final PR then lands as a merge commit, so `main` keeps those commits, and `git log --first-parent` still reads as one line per piece of work.

## How the record links up

Each step leads to the next through Git or GitHub, and a script checks the link where it is made:

| From | To | Through | Checked by |
|---|---|---|---|
| Task | The design it builds | A link to the spec, pinned to a commit, so it outlives the section | `kit file-plan` |
| Task | The tasks it waits for | "Blocked by" in a plan with a [flow](flow.md), else its "Depends on" line | `kit file-plan` |
| Build | The spec | The integration branch holds every commit its issues link to | `kit branch integration` |
| Step PR | Its task | `Closes #`, or `Part of #` for a review's fixes | `kit gate` |
| Step PR | Each acceptance criterion of its task | A line under Criteria: met, not met or not checked | `kit gate` |
| Final PR | Each "Done when" line of its plan | The same | `kit check-pr <pr>` |
| Step commit | Its PR | The squash commit has the PR's number and description | `kit gate --merge` |
| `main` | Every step commit | The final PR is a merge commit | GitHub ruleset |

Tasks are called T1, T2 and so on only in the drafts. Their numbers come from GitHub when they are filed, and every branch and PR comes after that.

**Branches.** A plan has one integration branch. Each build session branches from it as it stands, and its PR is squashed back in. Lanes are not branches: sessions that run side by side start from the same commit, and `kit gate` checks each PR merged with what has landed since, in a worktree of its own. When that conflicts, the session merges the integration branch into its own; nothing is rebased. A conflict in [generated files](policy.md#generated-files) alone is settled by the gate.

## What a PR says

The first two sections are for the owner, who reads them on a phone and doesn't read the diff of a final PR:

- **TL;DR:** what changes, in plain words. It comes first because lists and notifications show only the start.
- **For the owner:** every call an agent made that the owner might reverse, or "None."

The rest is for the sessions that come after: a complete **Summary**, and **Testing**. CI fails a PR that lacks any of them.

In a build, **Criteria** says of each thing the task asked for whether it is met, not met or not checked. The gate counts the answers and passes one that isn't met, because what matters is that it shows. Whether an answer is true is for a review to say. `kit final-pr` gathers those for the owner.

## Sessions

- **One task, one session.** A worker that outgrows its context budget pushes, answers each criterion on the issue, and stops; a fresh one reads the whole diff and continues ([`handover`](../skills/handover/SKILL.md)). Workers and reviewers aren't compacted, because a compacted session drifts from its spec.
- **A session ends when its PR is green,** or in a [fast build](#build-speed) when it is open. Waiting for the merge costs more than starting fresh if a conflict comes later.
- **Whoever builds doesn't review, and whoever reviews doesn't fix.** Every fix is reviewed in turn, except at the `light` [level](#review-levels).
- **An orchestrator hands over too,** sooner than a worker, because it reads its whole context at every check. What it knows is in one comment on the plan, which `kit notes` keeps.
- **Scripts do the bookkeeping, agents the judging.** `kit advance` merges, closes, counts and says what to start. Sentinel looks inside the sessions and gets the build past what no script foresaw.
- **Agents merge into integration branches only,** unless a repo's policy says otherwise.

## Review levels

How hard a build is reviewed goes by what a mistake in it would cost:

<!-- levels -->
| Level | Suits | Whole build read by | Rounds of fixes | Each fix reviewed | Reviewer's effort |
|---|---|---|---|---|---|
| `light` | Small changes that are easy to see and to undo | 1 session | 1 | no | `low` |
| `standard` | Most work | 1 session | 1 | yes | `medium` |
| `thorough` | What other work is built on, and what is complex or costly to get wrong | 2 sessions | 2 after each reading | yes | `high` |
<!-- /levels -->

At `thorough` the second session reads everything again without the first one's report, because a clean first review shows only what that reviewer looked for. [`review-build`](../skills/review-build/SKILL.md#how-deep) says what each level checks. `kit gate` runs the same checks on every PR at any level.

Set it in the first of these places that applies:

1. **One review:** its [`level`](flow.md#keys) in the plan's flow.
2. **A plan:** a line in the plan issue, `Review level: light`. Change it at any time; `kit advance` reads it each time.
3. **A repo:** [`reviewLevel`](policy.md#keys) in the policy.

The final PR says at what level each review was made, how many there were, and which fixes nobody reviewed.

## Build speed

A build waits for GitHub's checks before each merge. When time is short and usage isn't, build it fast:

<!-- speeds -->
| | `normal` | `fast` |
|---|---|---|
| Suits | Most work | When time is short and usage is not |
| A step PR merges once | GitHub's checks have passed, and the kit's own on the merged result | the kit's own checks pass on the merged result |
| PRs that are ready together | are gated one after another | are gated as one, with one run of the checks |
| Tasks of a plan with no flow | run in order | run side by side, each after what its "Depends on:" line names |
| A builder ends | when GitHub's checks are green | when `kit verify` passes and the PR is open |
| The orchestrator looks | at each check it has set | also whenever a builder reports |
<!-- /speeds -->

Everything else is the same at both speeds. Every PR passes the full checks merged with what landed before it, reviews go by the plan's level, and the final PR waits for GitHub and for the owner.

**The checks run in worktrees.** `kit gate` merges a PR with the branch in a worktree of its own and runs `checks` there, so it needs them in the policy. A PR that has none to run waits for GitHub as usual, such as a docs-only one where the policy sets no `docsChecks`. When several PRs are ready, `kit advance` squashes them one onto another in one worktree and runs the checks once. If those pass, all of them merge. If they fail, it tries half as many, down to the one at fault. One that conflicts is left out, and its session is told.

**A check that only GitHub runs can fail after its PR has merged.** One that has failed by the time of the gate still stops the PR. One that fails later is printed by `kit advance` as `late`, until a PR built on that merge passes it or 30 more have merged. The final PR has to pass them all.

Set it in the first of these places that applies:

1. **A plan:** a line in the plan issue, `Build speed: fast`. Change it at any time.
2. **A repo:** [`buildSpeed`](policy.md#keys) in the policy.

Wide lanes cost conflicts: of 156 merges of the base in the kit's largest build, 125 conflicted. What keeps them apart is a [flow](flow.md) whose lanes share no files, with files that a command writes named as [generated](policy.md#generated-files).

## What is enforced where

| Rule | Enforced by | Holds for |
|---|---|---|
| How a PR into `main` merges, no force push, required checks | GitHub ruleset | Everyone |
| Title, description, allowed paths, no spikes | The kit's workflow in CI | Everyone |
| Step PRs squash, only after the full gate, and name their task | `kit gate --merge` | Sentinel |
| A step PR has as many answers as its task has criteria | `kit gate` | Sentinel |
| A review session commits and pushes nothing | Plugin hook | Claude Code and Codex, where hooks are allowed |
| Context budget, quick checks, session setup | Plugin hooks | Hosts that deliver [compatible events](#session-hooks) and allow the hooks |
| Everything else | Prose in a skill or `AGENTS.md` | Agents that read it |

A rule that must hold for everyone belongs in the first two rows, because a contributor may not have the kit.

## Session hooks

Only the stamp runs without a project policy. Inspect the repository and its policy commands before allowing hooks. The Codex CLI test checks registration and untrusted status. Tests feed simulated events to the scripts. Execution by Codex and Antigravity — including tool matching, context injection and stop retries — remains unverified against live sessions. Antigravity Remote Agents does not run plugin hooks. Use these fallbacks whenever a hook is unavailable or silent.

- **Startup.** Check the branch against the intended remote base. Inspect the environment's setup log or dependencies before running missing policy setup steps. Claude remote sessions keep their automatic setup; Antigravity Remote Agents runs `<repo>/.agents/environment.json` natively. Codex and local Antigravity may already be provisioned, so setup runs automatically only if the launcher supplies `AGENT_KIT_SETUP=needed` to the hook. Use `ready` to skip setup on those hosts. Antigravity formats `SessionStart` output as `injectSteps`. A successful setup is remembered for the latest session ID and commands in this worktree. A failure is reported and can be retried.
- **Context.** Start a bounded session with `kit-role: worker`, `kit-role: review` or `kit-role: orchestrator` on its own line in the first user message. Any word that starts with "review" is a review. Another word the hook doesn't know counts as a worker, and the session is told so once. A session with no such line that runs `kit advance` is an orchestrator, with the policy's `orchestratorBudget`. After Bash calls (`PostToolUse`), or before model turns in Antigravity (`PreInvocation`), the hook samples Claude message usage or Codex rollout events. For Codex it uses the last call and caps the budget at 75% of a reported context window, reserving a quarter for finishing and handover. In Antigravity, transcript parsing is not wired yet (tracked in `#9`), so it falls back to a one-time `lastUserInput` reminder when the transcript is missing or unread. This estimate cannot predict compaction. Missing transcripts, an unreadable first prompt or different event formats can leave the hook silent. Check available space at every milestone and before long logs. If unknown, work one small section at a time, keep a checkpoint and hand over before starting a section that might overflow. A Claude session gets no notice until its first usage is recorded. Workers and reviewers both hand over in a comment on their issue, because `kit advance` reads nothing else; a reviewer does so without committing or pushing.
- **Reviews.** Before a Bash call in a review session or its subagents, `git commit` and `git push` are refused (`PreToolUse` on Claude Code and Codex, not registered for Antigravity). This holds a reviewer to its job. It isn't a sandbox: a call inside a script, or in a string that a shell runs, gets through. Without the hook, keep reviews read-only by instruction.
- **Stop.** Run the policy's quick checks manually before stopping if delivery is uncertain. Fix failures and rerun, or report the blocker. The hook skips a retry marked `stop_hook_active` (or `continuationActive`, and ignores non-`NO_TOOL_CALL` terminations in Antigravity). Without that flag it requests a correction once per unchanged failing snapshot (`decision: "block"` on Claude/Codex, `decision: "continue"` on Antigravity). A successful check is reused until work changes. Always run full verification before pushing.

## One task in Codex

Use the namespaced skills from the [installation guide](../README.md#install). Start with [planning](../skills/write-spec/references/codex.md), then [build one filed task](../skills/next-subissue/references/codex.md) and give the PR to a [fresh reviewer](../skills/review-build/references/codex.md). For interviews keep the shared one-question cadence. For [evaluation](../skills/evaluate/references/codex.md) carry the evidence into the next round.

Run `node --test tests/everyday.test.mjs` to rehearse the handoff. It files a fixture plan, verifies an assigned branch against an integration branch, follows a failing check through a correction and verifies the merged result without merging. A separate clone recovers the deleted spec, traces a claim and identifies an unsettled rounding rule. Git and the skill scripts run locally. GitHub and CI are simulated. This tests the available operations, leaving live publication and independent model judgment unverified.

## One task in Antigravity

Install the plugin locally (`/agent-kit:*`) or pack/attach skills for Remote Agents from the [installation guide](../README.md#install). Start with [planning](../skills/write-spec/references/antigravity.md), then [build one filed task](../skills/next-subissue/references/antigravity.md) and give the PR to a [fresh reviewer](../skills/review-build/references/antigravity.md). Keep interviews to one question per message in plain chat. For [evaluation](../skills/evaluate/references/antigravity.md) capture views and store evidence in `<Artifact Directory Path>`.

Run `node --test tests/antigravity.test.mjs tests/pack.test.mjs` to check the plugin manifest, `hooks.json`, `.agents/skills.json`, and standalone packed skills locally. Hook events and packed targets are tested with local fixtures; live `agy plugin validate` and Remote Agents runs remain to be verified against the host.
