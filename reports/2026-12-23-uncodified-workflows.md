# Uncodified workflows in ttrpg-library and core

Dec 23, 2026. Read only: nothing in either repo changed.

## Summary

The biggest wins are three checks and scripts around the pull request itself: the PR description, the branch’s process stage, and sentinel’s merge loop. All three are run by prose today, and the history shows the prose being followed unevenly.

I read all 629 PRs (525 in ttrpg-library, 104 in core), 482 issues, every skill, CI workflow, hook and script, and the full git history of both repos. Candidates are ranked by value for effort. “Shared” means it belongs in agent-kit; “project” means it stays in its repo.

| # | Candidate | Goes in | Value | Effort |
| --- | --- | --- | --- | --- |
| 1 | PR description check, with the Testing section written by a script | Shared | High | Low |
| 2 | One classifier for branch, base and title that sets the stage, checks and merge style (no agent-set labels) | Shared engine, project policy | High | Medium |
| 3 | Sentinel’s merge gate and bookkeeping as scripts, plus a close-on-merge workflow | Shared | High | Medium |
| 4 | Branch rules on GitHub as code, not in `.claude/settings.json` | Shared | High | Low |
| 5 | Screenshots and layout checks in CI | Project (ttrpg-library), pattern shared | High | Medium |
| 6 | The content self-review moved into the validator and CI | Project (ttrpg-library) | Medium-high | Low |
| 7 | A script that files a plan’s issues for write-spec | Shared | Medium | Low |
| 8 | One session-start hook and a branch cleanup workflow | Shared | Medium | Low |
| 9 | A mention linker for SRD text | Project (ttrpg-library) | Medium | Medium |
| 10 | One way to find a local Chromium | Shared | Medium-low | Low |
| 11 | A release-prepare script | Shared (npm repos) | Low-medium | Low |
| 12 | `sim:diff` written by CI | Project (core) | Low-medium | Low |
| 13 | A claim-origin helper for review-build | Shared | Low | Low |

Core already shows the pattern working: [#173](https://github.com/bardic-inspiration/core/pull/173) and [#174](https://github.com/bardic-inspiration/core/pull/174) turned “say how the recorded matches changed” from prose into `npm run sim:diff`. Most candidates below are the same move.

## Labels and branch prefixes: what broke

The branch prefixes held up; the labels failed where CI read them as inputs or where agents had to set them. A version that derives everything from branch, base, paths and title in one step would have held, and ttrpg-library already moved halfway there.

**The convention (Oct 30 to Dec 5).** Branch prefixes set the lane: `gen/`, `revise/` and `manual/` for content, `dev/` and anything else for development, `spike/` rejected. `actions/labeler` then applied lane labels from the prefix, area labels (`ui`, `ruleset`, `generation`, `ci`) from changed paths, and `migration` for a dev PR touching content ([#18](https://github.com/bardic-inspiration/ttrpg-library/pull/18), [#161](https://github.com/bardic-inspiration/ttrpg-library/pull/161)). Those labels were already deterministic. Agents set the rest: `milestone` on PRs, and `queue` and `in-progress` on issues.

**Where it broke.**

- **Labels as CI inputs raced.** The labeler wrote with `GITHUB_TOKEN`, which starts no new workflow run, so every dev PR with content failed its first run until a person toggled the label ([#185](https://github.com/bardic-inspiration/ttrpg-library/pull/185)). The fix polled the API for up to a minute.
- **CI depended on an agent remembering a label.** [#608](https://github.com/bardic-inspiration/ttrpg-library/pull/608) made the full site build, full test suite and a11y run only on PRs labeled `milestone`. A forgotten label meant a milestone closed on partial checks, silently.
- **Labels as state went stale.** `in-progress` is still on 13 closed request issues, and `queue` needed its own spec change ([#358](https://github.com/bardic-inspiration/ttrpg-library/pull/358)).
- **The machinery outgrew the repo.** [#616](https://github.com/bardic-inspiration/ttrpg-library/pull/616) removed 2,601 lines: the labeler, label polling, test selection and the docs describing them.

**What survived, and why.** After #616 the `guard` job still reads the branch prefix and changed paths, and full builds key on a `release:` title prefix instead of a label. Both are values an agent can’t forget to set, because CI computes them. That is the principle to keep: **CI may read the branch, base, paths and title, but never a label.** Labels become display only, written last, read by nothing.

Candidate 2 builds the rest of it. A branch-naming script (`kit branch dev 875`) makes the prefix right at creation, and the classifier decides stage and checks from what’s already on the PR. The merge-style table you raised fits here too: a policy file the classifier reads, so it’s enforced by a check rather than written as markdown.

## Shared candidates for agent-kit

These recur in both repos, or would in any repo built with your skills. Each is a script or workflow in agent-kit, configured per repo by a small policy file.

### 1. PR description check, with a generated Testing section

**Evidence.** 404 ttrpg-library PRs have a hand-written Testing section, and they repeat the same four commands (`validate` 372 times, `test` 357, `build` 322, `check` 301). The “needs the owner” heading appears under eight names: “For the owner’s eye” (92), “Non-obvious calls” (19), “For the owner” (8), “Non-obvious decisions” (7), and four rarer ones. In core, 7 of 98 PRs lack the TL;DR the template calls required, 21 lack Testing, and 54 report test counts, which core’s workflow doc now says to leave out.

**Form.** A reusable workflow plus a script. The script runs the repo’s checks, saves the results, and prints the Testing section. The workflow fails a PR whose description lacks the required headings, keeps template comments, has an empty `Closes #`, or has a `!` title without `BREAKING CHANGE:`. Each repo lists its headings in the policy file.

**Why.** The description is your project record, and it’s the one artifact no check reads. A check also fixes the heading drift that makes old PRs hard for agents to search.

### 2. One classifier for branch, base and title

**Evidence.** The label history above. Also ttrpg’s AGENTS.md step 4 spells out in prose which checks a docs-only change needs, while `scripts/lane` computes the same thing for CI. Agents re-derive locally what CI already knows.

**Form.** One script reads a policy file (branch patterns, base, path groups, title prefixes) and returns the PR’s kind: content, dev, integration step, final build PR, release, spike. CI uses its outputs to pick jobs. `npm run verify` uses the same outputs locally, so “run what CI runs” is one command. A companion `kit branch <kind> <issue>` names branches. The policy file is also where your merge-style table lives: a check fails if, say, a final build PR is set to squash.

**Why.** It keeps the idea you liked and removes both failure modes: nothing for an agent to forget, and no event race, because CI computes the state in the same run.

### 3. Sentinel’s gate and bookkeeping as scripts

**Evidence.** 152 PRs were merged into integration branches (101 in ttrpg-library, 51 in core), each by sentinel’s prose loop: fetch the branch, confirm it contains the base, run checks, confirm CI, squash, then close the sub-issue by hand because GitHub won’t. All 128 linked sub-issues did get closed, at a cost of orchestrator turns each time. ttrpg’s CI still runs only on PRs into `main`, so the local gate is the only gate there.

**Form.** `kit gate <pr>` does sentinel step 4 and exits 0 or prints the failing lines. A small workflow closes `Closes #N` issues when a PR merges into `dev/**`. `kit next <parent>` returns the next open sub-issue and any open dependency, which sentinel step 1 and next-subissue step 1 both do by hand. `kit final-pr <parent>` drafts the final PR with every `Closes` line and the decisions collected from the merged PRs.

**Why.** Sentinel becomes a thin loop around four commands. That’s cheaper per run and harder to get wrong mid-run, and it works the same on any platform.

### 4. Branch rules on GitHub, as code

**Evidence.** Core has no ruleset or branch protection at all, so “a human merges” and “never push to `main`” rest on prose. ttrpg’s `main` has a ruleset; its integration branches have none. Both repos rely on `.claude/settings.json` deny patterns for force pushes, which only Claude Code reads, while your history shows Codex and Antigravity commits ([#616](https://github.com/bardic-inspiration/ttrpg-library/pull/616) is co-authored by Antigravity). ttrpg’s CLAUDE.md spends a paragraph listing spellings the patterns miss, such as `-uf` and `git -C <dir> push -f`.

**Form.** Ruleset JSON files in agent-kit and a script that applies them with `gh api`: `main` (no deletion or force push, required checks), and `dev/*-build` (no force push). Repos keep the settings patterns as a local backstop.

**Why.** A server rule binds every tool on every device, which is your setup. It’s also about an hour of work.

### 7. A script that files a plan’s issues

**Evidence.** write-spec has produced 130 sub-issues (89 in ttrpg-library, 41 in core). Its posting step is five manual API passes: create the plan, create tasks, rewrite each `Depends on` with real numbers, link by internal id (not number, a known trap), then verify the count.

**Form.** `kit file-plan <dir>` reads drafted bodies that use placeholders like `T1`, `T2`, and does all five passes.

**Why.** The agent writes the content; the script handles numbering and linking, which is where mistakes happen.

### 8. One session-start hook and branch cleanup

**Evidence.** The two session-start hooks have already drifted: core runs `npm install --no-save`, ttrpg runs `npm ci`. Core’s force-push deny list has 3 patterns, ttrpg’s has 6. ttrpg-library has 21 leftover remote branches: 10 screenshot branches, 5 spikes, and finished integration branches. [#825](https://github.com/bardic-inspiration/ttrpg-library/pull/825) added branch cleanup to sentinel as prose.

**Form.** A session-start hook shipped in the agent-kit plugin: install from the lockfile, fetch `origin/main`, and warn if the session is on `main` or a stale branch. A weekly workflow deletes `spike/` and screenshot branches older than two weeks whose PR is closed.

**Why.** One copy can’t drift, and stale branches stop confusing agents that list branches.

### 10. One way to find a local Chromium

**Evidence.** Each repo wrote its own fallback. ttrpg’s checks one fixed path (`/opt/pw-browsers/chromium`); core’s searches several folders and picks the newest build. 44 ttrpg PRs say no browser or screenshots were possible.

**Form.** Core’s finder, moved to agent-kit as a small module and used by both. Candidate 5 removes most of the need.

### 11. A release-prepare script

**Evidence.** Core’s release section is about ten prose steps: compute the bump from `!` titles, `npm version`, sync `CORE_VERSION`, draft the changelog from `git log`. There have been 3 core and 4 ttrpg release PRs.

**Form.** `kit release prepare` does the mechanical steps and drafts changelog groups with PR links. The agent rewrites the lines for users.

**Why.** Infrequent, so modest value, but each release is where a missed version sync hurts most.

### 13. A claim-origin helper for review-build

**Evidence.** review-build check 1 asks the reviewer to find limit words in the diff and trace each with `git log -S`.

**Form.** A script that lists “cannot”, “always”, “only” and similar in a diff and prints where each phrase first appeared. The judgment stays in the skill.

## Project-specific candidates

These depend on one repo’s stack or content, so they stay in that repo. Candidate 5’s pattern could later move to agent-kit as a template for any site repo.

### 5. Screenshots and layout checks in CI (ttrpg-library)

**Evidence.** 155 PRs report checking pages at 390, 820 and 1440px, and 43 describe the same hand checks: no sideways scroll, no console errors. Each session writes its own throwaway Playwright script for this. 44 PRs say the session couldn’t take screenshots at all, a run of them on Dec 20 ([#902](https://github.com/bardic-inspiration/ttrpg-library/pull/902) to [#912](https://github.com/bardic-inspiration/ttrpg-library/pull/912)), because the cloud machine blocks the browser download. Sessions that could take them improvised delivery: 10 `dev/*-screenshots` branches are still on GitHub, and one of them (`dev/822-screenshots`) deletes 3,304 files relative to `main`. `npm run snapshots` already exists, but only runs locally.

**Form.** A CI job on PRs that touch `site/`: build the sampled site, run `snapshots` at the three widths, add a probe for sideways scroll and console errors, upload the images as an artifact, and write a summary to the run. The two invariants become a failing check; the images become a link instead of a branch.

**Why.** GitHub’s runners can install the browser, so this works however a session was started. It replaces the most repeated hand-check in the repo (the site and UI areas are 202 of the 525 PRs).

### 6. The content self-review moved into the validator and CI (ttrpg-library)

**Evidence.** The content self-review in `docs/generation.md` has eight items that sessions tick by hand. Most are mechanical:

- **Item 2, tests.** Content PRs don’t run `npm test` in CI (only dev PRs do), so sessions run it by hand. The doc cites two breakages it caught, #351 and #360.
- **Item 3, IDs.** “Each new ID is its name’s slug” has no validator rule, though `slug()` exists in `lib/check/names.ts`. Of 2,035 entries, 392 don’t match the rule as written: 386 components carry their parent’s id as a prefix (`fiend-patron-fiend-spells`), which the IDs section doesn’t mention; 5 items are the documented `-s-` exceptions; and `barbarian-improved-brutal-strike-17` fits neither.
- **Items 6 and 8, the Entries table and Warnings.** `pr-summary` already computes both for the CI run summary, while sessions retype them into the PR body.

**Form.** A validator rule for IDs (slug, parent prefix for components, a named exceptions list), `npm test` on content PRs, and `pr-summary` printing the Entries and Warnings sections for the description. What’s left of the self-review is judgment: links to entries the library lacks, balance, SRD fidelity.

**Why.** Content PRs are the ones you review by hand, and P8 says “Enforced, not by convention”. These items are still convention.

### 9. A mention linker for SRD text (ttrpg-library)

**Evidence.** Seven “Revise N SRD entries: link mentions of library entries” PRs edited 828 entries by hand, for example 742 links across 261 creatures in [#266](https://github.com/bardic-inspiration/ttrpg-library/pull/266). The rule in `docs/content-model.md` “Mentions of rules” is exact: case-exact name matches, conditions and equipment at every mention, a glossary term at its first mention per field, plus a list of exceptions. Tests check it only through a few examples in `glossary.test.ts`.

**Form.** `npm run link-mentions` applies the rule to a set of entries. A `--check` mode reports unlinked exact matches as validator warnings, not errors, since the exceptions (a capital at the start of a sentence, a name inside a longer name) need a person.

**Why.** The SRD import is done, so the big passes are over. New imports, revisions and custom entries still need the rule, and a script applies it the same way every time.

### 12. `sim:diff` written by CI (core)

**Evidence.** 29 of 104 core PRs regenerate the recorded matches. Since #173, the workflow says to paste `npm run sim:diff` output into the Testing section.

**Form.** A CI step that writes the diff to the run summary whenever `data/matches.jsonl` changes. Candidate 1’s Testing script can include it too.

**Why.** Small, but it removes the last manual step from a pattern core already scripted.

## Method and limits

Counts come from text matching over PR titles and descriptions, so treat them as close, not exact. Everything was read only; nothing in either repo changed.

- **Sources.** Full git history of both repos, all 629 PRs and 482 issues through the GitHub API, every skill, subagent, hook, workflow and script, and the repo settings and rulesets.
- **What squash merging hides.** Branch commits inside squashed PRs aren’t in git, so repetition shows up only through PR descriptions. I didn’t read review comments or CI logs.
- **Builds on the earlier review.** Skill drift, the squash-merge record and ttrpg’s main-only CI trigger are in that doc; they appear here only where a candidate depends on them.
- **Not counted.** Prose rules that the history shows being followed, such as “never name versions in code” (no violations found), aren’t candidates.
