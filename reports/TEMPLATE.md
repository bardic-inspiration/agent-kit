# The <repo> <build> build, evaluated

<!-- An evaluation of how the kit performed on one build. The code it built is evidence, not the subject. Copy this file, fill in what you measured, and write "not measured" or "not judged" for the rest rather than leaving it out. Aim for two pages besides the findings. How to file it: reports/README.md. Delete these comments. -->

<Month D, YYYY>

**<One sentence: did the kit deliver, and what is its weak point?>**

## What was evaluated

| | |
|---|---|
| Build | <repo, plan issue, final PR, final commit> |
| Ran | <start to end, UTC> |
| Kit | <the agent-kit commit each session loaded, or the range they fall in> |
| Evaluated by | <who, and whether they built, reviewed or orchestrated any of it> |
| Read | <what was read in full, what was sampled and how, what couldn't be read> |

## Verdict

<!-- Five sentences at most, readable on a phone. -->

## Numbers

<!-- The same rows in every evaluation, so that builds compare. Mark each measured or estimated. -->

| | | |
|---|---|---|
| Tasks: planned, added during the run | | |
| PRs into the integration branch: merged, closed unmerged | | |
| Sessions, the orchestrator included | | |
| Tasks finished in one session | | |
| Handovers | | |
| Hours, from the orchestrator's start to the final PR | | |
| Tokens: cached read, cache write, output | | |
| Orchestrator's peak context | | |
| Acceptance criteria: met, of how many | | |
| Plan's "Done when" lines: met, of how many | | |
| Faults that escaped their PR: total, first found at or after the final review | | |
| Owner messages: decisions, corrections, chores | | |

## Scores

<!-- On the scale of the evaluate skill, 1 to 10, each with the evidence that decided it. Without enough evidence, "not judged" and what is missing. -->

| # | Criterion | Asks | Score | What decided it |
|---|---|---|---|---|
| 1 | Outcome | Is every "Done when" met, or its absence stated in the final PR? | | |
| 2 | Fault escape | Were faults caught in the session or stage that made them? | | |
| 3 | Graph and scheduling | Did the order, and any parallel lanes, save more than they cost? | | |
| 4 | Orchestrator | Did each step it improvised solve what a script couldn't, and could a replacement continue from GitHub? | | |
| 5 | Sessions and handovers | Did a handover cost less than carrying on, and lose nothing? | | |
| 6 | Reviews | Did each review change the outcome, and the next not find the same kind of fault? | | |
| 7 | Rules in practice | Which rules were kept, broken or worked around, and what enforced them? | | |
| 8 | The record | Does a line of code trace to its PR, task and spec, and do descriptions match diffs? | | |
| 9 | Cost | Did building and finding faults take most of the tokens? | | |
| 10 | The owner's load | Were the owner's messages decisions, asked early? | | |

## Findings

<!-- Worst first. Only a cause in the kit becomes a change to the kit. -->

### 1. <What is wrong, as a sentence>

- **What happened.**
- **Evidence.** <a commit, PR, CI run or transcript, linked>
- **Cause.** <kit, plan, repo, model, platform or owner decision>
- **Cost.** <measured or estimated>
- **Change.** <the kit-eval issue, or "none" and why>

## Keep

<!-- What prevented a fault or a cost, to the same standard of evidence. -->

## Delete

<!-- Rules, steps and commands that earned nothing in this build. -->

## Not known

<!-- What couldn't be read, sampled or attributed. -->

## This evaluation's own cost

<!-- Tokens, by stage if it had stages. -->
