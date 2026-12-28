# Findings

What the reviews of Reif's repos found, and what became of each finding. The reports are kept as written; this page is kept up to date. To add an evaluation of a build, see [below](#evaluations-of-builds).

| Report | Read | Looked at |
|---|---|---|
| [Agentic coding review](2026-12-23-agentic-coding-review.md) | Dec 23 | Instructions, skills, CI and history of 9 repos and 2 templates |
| [Uncodified workflows](2026-12-23-uncodified-workflows.md) | Dec 23 | All 629 PRs and 482 issues of ttrpg-library and core |
| [Wasted tokens](2026-12-23-wasted-tokens.md) | Dec 23 | 41 cloud sessions, Dec 11 to 23, costing $353 |
| [Sources](2026-12-23-sources.md) | Dec 23 | The files the kit was distilled from, by repo and commit |
| [Codex compatibility](2026-12-24-codex-compatibility.md) | Dec 24 | Native plugin discovery, hooks, everyday skills and a seven-step integration plan |
| [One handover, traced](2026-12-24-handover-954.md) | Dec 24 | What two ttrpg-library sessions and their orchestrator passed on, lost and changed in #954. Its five changes are built: the [`handover`](../skills/handover/SKILL.md) skill, which `next-subissue` and `sentinel` follow, the prompts of `kit advance`, and the budget notice. |
| [The ttrpg-library plan 938 build](2026-12-26-ttrpg-library-plan-938.md) | Dec 26 | The kit's first long build: 25 sub-issues in 24 hours. Its 13 changes are [built](#from-the-first-two-builds). |
| [The core v3.0.0 build](2026-12-27-core-v3-build.md) | Dec 27 | The 186 sessions, 116 PRs and 176 issues of core's plan 182, with a [ledger](https://github.com/bardic-inspiration/agent-kit/tree/f5cabc6858288181da7077e90949f8c0d8330c9f/reports/2026-12-27-core-v3-build). Its ten changes are [built](#from-the-first-two-builds). |

R, H and T number the findings as their reports do: the coding review's prioritized changes, the history dig's candidates, and the token review's fixes.

## Evaluations of builds

An evaluation says how the kit performed on one build. Each is filed the same way, so that builds can be compared and what two of them agree on shows.

| What | Where |
|---|---|
| The evaluation | `YYYY-MM-DD-<repo>-<build>.md` in this folder, from [the template](TEMPLATE.md), by PR, with a row in the table above |
| Each change it proposes | An issue here labeled [`kit-eval`](https://github.com/bardic-inspiration/agent-kit/issues?q=label%3Akit-eval): evidence, change, files, and what the next build would show if it worked. If an open one already says it, comment there with the new evidence. |
| Data and scripts | Off `main`, because this folder ships with every install. Commit them on the evaluation's branch, delete them in a later commit of the same PR, and link to the commit that holds them. `main` takes merge commits, so its history keeps that commit. |

- **Be independent.** Use a fresh session that built, reviewed and orchestrated none of it, and change nothing in the build.
- **Treat every summary as a claim** that needs a commit, PR, CI run or transcript behind it, and mark each number measured or estimated.
- **Publish no session's message text,** in the report or the data. This repo is public.
- **A report stays as written once merged.** What becomes of its changes is recorded on their issues.
- **Match the effort to the build.** A short one can leave most scores "not judged". A large one may need tables built by script before anyone judges, and a second reader who tries to disprove each finding, as [core's](2026-12-27-core-v3-build.md) had.

## Built into the kit

| Finding | What the kit does | Where |
|---|---|---|
| R1. Shared skills were copied by hand into up to nine repos and drifted. | One canonical copy of each, installed as a plugin or linked. | [`skills/`](../skills/) |
| R1. An unquoted ` #` in YAML cut two skill descriptions short. | A test rejects it. It caught the same slip while the kit was being written. | [`tests/repo.test.mjs`](../tests/repo.test.mjs) |
| R2. The templates were large and behind the repos built on them. | One template, with a 65-line AGENTS.md. | [`skills/adopt/`](../skills/adopt/SKILL.md) |
| R3. Three source-of-truth models, four places for decisions. | Core's model everywhere: `docs/` for what is built, `SPEC.md` for what is next, PR descriptions for decisions. | Template, [process](../docs/process.md) |
| R4. "Ambiguity stops work" stopped too much; false claims were repeated as rules. | A five-item stop list, and "precedent isn't contract" in the template and the build and review skills. | Template, `next-subissue`, `review-build` |
| R5. The reviewer also fixed. | The reviewer changes nothing, and a hook refuses its commits and pushes; a fresh worker fixes from its report. | `sentinel`, `review-build`, [`hooks`](../docs/process.md#session-hooks) |
| R5. Integration PRs had no CI, and squashing the final PR lost its history. | The template's gate runs on every PR. Main takes merge commits only, set as a GitHub ruleset. | Template, [`kit rulesets`](../docs/policy.md#github-rules) |
| R6. Skills named model versions. | Families, with the reason for each role, in one table. A test rejects versions. | [`sentinel`](../skills/sentinel/references/claude-code.md) |
| R7. Nothing checked work inside a session. | An optional hook runs a repo's quick checks before a turn ends. | [`quickChecks`](../docs/policy.md#keys) |
| H1. 404 PRs retyped the same Testing section; descriptions missed required parts. | CI checks each description, and `kit verify` prints the Testing lines. | `kit check-pr`, `kit verify` |
| H2. Agents worked out from prose what CI computed from code. Labels read by CI raced and went stale. | One classifier for CI and local use. It reads the branch, base, title and paths, and never a label. | `kit classify`, [policy](../docs/policy.md) |
| H3. 152 merges into integration branches by a prose loop. | Four commands, and a workflow that closes issues after any other merge. | `kit gate`, `next`, `final-pr`, `branch` |
| H4. Branch rules lived in settings only Claude Code reads. | Rulesets generated from the policy, compared with GitHub's and applied by command. | `kit rulesets` |
| H7. Filing a plan took five manual API passes. | One command, which can be repeated safely after a failure. | `kit file-plan` |
| H8. Session-start hooks had drifted; 21 stale branches. | One hook that reads the repo's setup command, and a weekly cleanup of throwaway branches. | [`hooks/`](../hooks/hooks.json), `kit clean-branches` |
| H13. Reviewers traced limit words by hand. | A command lists each limit in a diff and the commit that first said it. | `kit claims` |
| T1. $44 of $311 went on finished sessions woken to watch a PR. | Sessions watch until the checks are green, then stop. | `next-subissue`, template |
| T2. 15 of 41 sessions passed 400k tokens. | A hook tells workers and reviewers past their budget to hand over; sentinel starts a fresh one. | [`budget`](../docs/policy.md#keys) |
| T4. One sub-issue was too big for a worker. | `write-spec` splits any change that touches every ruleset, page or doc. | `write-spec` |
| T5. The owner found out about an agent's decision after the merge. | "For the owner" is the second section of every PR, required by the check. | `kit check-pr` |
| T2. The orchestrator grew too, and reached 822k and 901k in the first two builds. | It has a budget of its own, 300k, and hands over from its notes on the plan. | `sentinel`, [`orchestratorBudget`](../docs/policy.md#keys) |
| Nothing recorded what a build costs. | The final PR lists each session's cost. | `sentinel` |

### From the first two builds

None has been tried in a build yet. Each issue holds the evidence and, except for 25 to 32, what the next build would show if its change worked. For those eight see below the table.

| Issue | What the kit does | Where |
|---|---|---|
| [20](https://github.com/bardic-inspiration/agent-kit/issues/20) | Every fix is followed by a review of that fix, except at the `light` [review level](../docs/process.md#review-levels). Findings too many for one PR become tasks that the review waits for. | `kit advance`, `kit file-plan --before`, [flows](../docs/flow.md#revisions) |
| [21](https://github.com/bardic-inspiration/agent-kit/issues/21) | Reviews go after each phase and where lanes join. The commands say which review is the first to read more than 8 builds. | `write-spec`, `kit flow`, `kit file-plan`, `kit advance` |
| [22](https://github.com/bardic-inspiration/agent-kit/issues/22) | A check is judged by its newest run, within its own workflow. | `kit gate` |
| [23](https://github.com/bardic-inspiration/agent-kit/issues/23) | An orchestrator starts fresh, keeps one comment of notes on the plan, and hands over at 300k tokens. | `sentinel`, `kit notes`, budget hook |
| [24](https://github.com/bardic-inspiration/agent-kit/issues/24) | One repeating check outlives a turn that dies on a usage limit. | `sentinel` |
| [25](https://github.com/bardic-inspiration/agent-kit/issues/25) | A step PR has an answer for each criterion of its task, and a final PR for each "Done when" line of its plan. | `kit gate`, `kit check-pr`, `kit final-pr` |
| [26](https://github.com/bardic-inspiration/agent-kit/issues/26) | A large diff is sized first, read from the criteria, and split by area. | `review-build` |
| [27](https://github.com/bardic-inspiration/agent-kit/issues/27) | When a PR and its handover both say that nothing is left, the gate comes before the handover. A session that finds nothing left ends a handover with `Status: finished`. | `kit advance` |
| [28](https://github.com/bardic-inspiration/agent-kit/issues/28) | Each criterion is checked for whether it can be met before it is filed. | `write-spec` |
| [29](https://github.com/bardic-inspiration/agent-kit/issues/29) | Scoring scripts stay as they are, or both numbers are reported. | `evaluate` |
| [30](https://github.com/bardic-inspiration/agent-kit/issues/30) | The final PR names the commit tested, what reviews didn't check, its size and every session's cost. | `kit final-pr`, `kit verify`, `sentinel` |
| [31](https://github.com/bardic-inspiration/agent-kit/issues/31) | The gate can rely on CI's run of the same checks. Off until a repo names them. | [`checksInCI`](../docs/policy.md#keys) |
| [32](https://github.com/bardic-inspiration/agent-kit/issues/32) | A handover gives its last full test run and the commit. | `handover`, budget hook |
| [33](https://github.com/bardic-inspiration/agent-kit/issues/33) | A review session can't commit or push, and a role misspelled in a prompt still counts. | [Hooks](../docs/process.md#session-hooks), `sentinel` |
| [34](https://github.com/bardic-inspiration/agent-kit/issues/34) | A finding that is one of a kind names the check for the rest, and the fix builds it first. | `review-build`, `kit advance` |
| [35](https://github.com/bardic-inspiration/agent-kit/issues/35) | A plan can hold more than 100 tasks. | [Flows](../docs/flow.md#changing-a-filed-flow), `kit advance`, `kit gate`, `kit file-plan` |
| [36](https://github.com/bardic-inspiration/agent-kit/issues/36) | More than 20 calls for the owner go to one issue, by PR, and the final PR links it. | `kit final-pr` |
| [37](https://github.com/bardic-inspiration/agent-kit/issues/37) | A conflict in generated files alone is rebuilt by the gate. Off until a repo names them. | [`generated`](../docs/policy.md#generated-files) |

Worked if, for the eight whose evaluation didn't say:

- **25:** every criterion that wasn't met, by the evaluator's own count, is named in the final PR.
- **26:** every reviewer posts a verdict within its budget, and says what it left out.
- **27:** no session is started for a PR that needed only its merge, and no half-done PR merges.
- **28:** no criterion is left unmet because it couldn't be met.
- **29:** no score moves in a round whose scripts changed without both numbers beside it.
- **30:** the final PR's Testing names its head commit, and its costs add up to the evaluator's total.
- **31:** in a repo that names its checks, the gate runs them only when the base has moved on.
- **32:** no session that takes over repeats a full test run on the commit where the last one passed.

## For the repos

These need a change in the repo they are about, and are part of [moving it onto the kit](../PLAN.md#move-the-repos).

| Finding | Repo |
|---|---|
| R3. AGENTS.md calls both the code and `docs/` the source of truth. | ttrpg-library |
| R5. `validate.yml` runs only on PRs into main. | ttrpg-library |
| R7. A check for renamed content ids. H5. Screenshots and layout checks in CI. H6. The content self-review in the validator. H9. A mention linker. | ttrpg-library |
| R8. Maintainer explanations in CLAUDE.md. | ttrpg-library |
| R8. 803 lines of DECISIONS.md, many of them progress notes. | wow-lorebook |
| R8. No AGENTS.md. | markup, semantic-dungeon-crawler |
| H12. `sim:diff` written by CI. T1. "Yours until it's merged or closed" in AGENTS.md. | core |

## Left out

| Finding | Why |
|---|---|
| R9. Test sentinel against one long session. | An experiment, and the next thing to do once a repo is on the kit: [plan](../PLAN.md#next). |
| H10. One way to find a local Chromium. | Screenshots in CI (H5) remove most of the need. |
| H11. A release-prepare script. | Seven releases so far, and the version files differ by repo. |
| T2. A smaller compaction window for the orchestrator's model. | It is set per model, so it would reach sessions Reif starts too. The orchestrator hands over instead. |
| T3. Run the review lens that builds test tools first. | Particular to one ttrpg-library review. |
| T6. Raise the default command timeout. | A setting on the cloud environment: [plan](../PLAN.md#next). |
