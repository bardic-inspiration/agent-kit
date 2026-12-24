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
| Step commit | Its PR | The squash commit has the PR's number and description | `kit gate --merge` |
| `main` | Every step commit | The final PR is a merge commit | GitHub ruleset |

Tasks are called T1, T2 and so on only in the drafts. Their numbers come from GitHub when they are filed, and every branch and PR comes after that.

**Branches.** A plan has one integration branch. Each build session branches from it as it stands, and its PR is squashed back in. Lanes are not branches: sessions that run side by side start from the same commit, and `kit gate` checks each PR merged with what has landed since, in a worktree of its own. When that conflicts, the session merges the integration branch into its own; nothing is rebased.

## What a PR says

The first two sections are for the owner, who reads them on a phone and doesn't read the diff of a final PR:

- **TL;DR:** what changes, in plain words. It comes first because lists and notifications show only the start.
- **For the owner:** every call an agent made that the owner might reverse, or "None."

The rest is for the sessions that come after: a complete **Summary**, and **Testing**. CI fails a PR that lacks any of them.

## Sessions

- **One task, one session.** A worker that outgrows its context budget pushes, says on the issue what is left, and stops; a fresh one continues. Workers and reviewers aren't compacted, because a compacted session drifts from its spec.
- **A session ends when its PR is green.** Waiting for the merge costs more than starting fresh if a conflict comes later.
- **Whoever builds doesn't review, and whoever reviews doesn't fix.**
- **Scripts do the bookkeeping, agents the judging.** `kit advance` merges, closes, counts and says what to start. Sentinel looks inside the sessions and gets the build past what no script foresaw.
- **Agents merge into integration branches only,** unless a repo's policy says otherwise.

## What is enforced where

| Rule | Enforced by | Holds for |
|---|---|---|
| How a PR into `main` merges, no force push, required checks | GitHub ruleset | Everyone |
| Title, description, allowed paths, no spikes | The kit's workflow in CI | Everyone |
| Step PRs squash, only after the full gate, and name their task | `kit gate --merge` | Sentinel |
| Context budget, quick checks, session setup | Plugin hooks | Claude Code with the kit |
| Everything else | Prose in a skill or `AGENTS.md` | Agents that read it |

A rule that must hold for everyone belongs in the first two rows, because a contributor may not have the kit.
