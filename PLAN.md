# Plan

agent-kit will be the one home for Reif's shared agent process: the skills, rules and repo setup that every project uses, kept in one place instead of copied by hand into each repo.

This file records where that work stands on 2026-12-23. Step one is done: the raw material is gathered in [`projects/`](projects/SOURCES.md), one folder per source repo, copied verbatim. Nothing is distilled yet. Each item below is marked:

- **Decided:** Reif said so, in his own words, on the date given.
- **Recommended:** a proposal from the Dec 23 review, history dig or discussion, not yet decided.
- **Open:** a question still to answer.

Sources for the findings: the review doc "Agentic coding review: repos and templates" (Dec 23), the discussion that followed it, and the history dig "Uncodified workflows in ttrpg-library and core" (Dec 23), which read all 629 PRs and 482 issues in those two repos plus their full git history. The token figures come from the token review "Wasted tokens in Code sessions" (Dec 23), which read the logs of 41 cloud sessions.

## Decided

1. **Gather first, distill later.** "I want to assemble the data in one place first before processing it." (Dec 23) `projects/` is that data; distilling happens in later PRs.
2. **Keeping repos up to date is the gap to close.** Reif has been losing track of which project has what. A thorough assessment of what works best, and of what is generic enough to keep in one place, comes first. (Dec 23)
3. **Project and stack skills stay distinct.** Some repos keep their own project-specific or stack-specific skills and configuration, and those stay in their repos. (Dec 23)
4. **Constraints the kit has to meet.** 3-4 AI coding platforms on 3-4 devices. Mostly solo, but nothing may stop others from contributing. (Dec 23)
5. **core is the model.** It has the best source-of-truth model, and it is the project where precision matters most, being the most technically sophisticated. (Dec 23)
6. **What mega-PRs are for.** Reif does not review the diffs of the final PRs. A build is a long orchestrated run of 10-30 PRs from a spec, with several review stages, on a branch (or a worktree when processes run in parallel). The final PR exists to document the merge into main and keep the project record intact. (Dec 23) He accepted that squash-merging that final PR loses the record: "Makes sense with the squash-merging." (Dec 23)
7. **Merge style by kind of PR, not by repo.** "Rather than restrict merge styles by repo, I think a table specifying what kind of merge for what kind of PR would be more effective." He is wary of that table being only markdown. (Dec 23) See [Merge style](#merge-style) for what enforcement is possible.
8. **Keep the agent record and the human summary apart.** The full PR description is for agents: the record of what was built and decided. The TL;DR is for Reif, to follow the build on the go. How it works can change, but the split stays, and Anthropic's guidance on writing for agents versus humans should shape it. (Dec 23)
9. **agent-kit is a GitHub repo** (made by Reif, Dec 23).
10. **Chunk worker and review sessions; don't auto-compact them.** "Trouble with compaction in worker or review sessions is drift. I'd rather solve via a little more chunking rigor and avoid auto-compact." Compacting orchestrators is more acceptable. (Dec 23) See [Token costs](#token-costs).
11. **The kit has to work in cloud sessions.** "I primarily work in cloud environments. We need to solve that." (Dec 23) The kit plugin now loads there; see [Kit structure](#kit-structure).

## Recommended

### Kit structure

One public repo serves every platform and device. Platform loading rules come from each platform's docs; the rest is opinion.

```
agent-kit/
  .claude-plugin/marketplace.json, plugin.json   # Claude Code installs the kit as a plugin
  skills/<name>/SKILL.md                         # the one canonical copy of each shared skill
  skills/<name>/references/claude-code.md        # platform-specific steps, read only when needed
  tests/                                         # frontmatter check, plugin validate
  projects/                                      # today's raw snapshot (to be retired once distilled)
```

- **Codex and Antigravity** read `~/.agents/skills/`. On each device, clone the kit once and link its skills into that folder. Codex's docs say it follows symlinks; on Windows, symlinks need Developer Mode, or use a junction.
- **Claude Code** does not read `.agents/skills`. It installs the kit as a plugin from this repo, and the skills run namespaced (for example `/kit:sentinel`), so they can't collide with a repo's own copy.
- **Claude Code in the cloud** gets the kit from the claude.ai account, not from the repo: a marketplace that a repo declares is not added in cloud sessions. Tested Dec 23: with the marketplace and plugin added to Reif's account, a new cloud session loaded the skill, ran the start hook and matched `main`. [README.md](README.md) has the steps. Not tested: how soon a changed kit reaches sessions, workers that sentinel starts, and Codex in the cloud.
- **Project and stack skills** stay in each repo's `.agents/skills/`, with `.claude/skills` as a symlink to it, the way core does it. The kit holds nothing repo-specific.
- **Contributors:** a repo whose process calls a kit skill declares the kit in its `.claude/settings.json`; Claude Code offers it on their own machine once they trust the folder. Contributors on other tools get a one-line install in the repo's README. Nothing is copied into repos, so nothing drifts. A contributor may still have no kit, so a rule that binds everyone belongs in CI, as a reusable workflow each repo calls.
- **Skill bodies stay platform-neutral.** sentinel's session-spawning and scheduling calls exist only in Claude Code on the web, so they belong in a `references/` file.
- **No top-level `bin/` folder.** claude.ai refuses to install a plugin that has one, so scripts live inside the skill that uses them.

### Source of truth

Make core's model the default everywhere: `docs/` describes what is built on main, in the present tense; `SPEC.md` holds only what is still to build and is deleted as it ships; decisions live in PR descriptions. ttrpg-library's AGENTS.md currently says both "the code and tests are the source of truth" and that `docs/` "is the contract"; resolve that in favour of core's model.

### Merge style

**What GitHub can enforce** (checked Dec 23):

- A ruleset's "Require a pull request before merging" rule can list allowed merge methods (`merge`, `squash`, `rebase`), and "the targeted branches may only be merged based on the allowed type" ([available rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets); `allowed_merge_methods` in the [rules API](https://docs.github.com/en/rest/repos/rules.md)).
- A ruleset targets branches by name pattern (`ref_name.include` / `exclude`, with `~DEFAULT_BRANCH` and `~ALL`). So enforcement is keyed to the **target branch**, not to a PR label or kind.
- The repository's own merge settings must still allow each method. If the repo disables a method that a ruleset requires, the merge is blocked.
- "Require linear history" forbids merge commits on the branches it targets. The full template turns it on, so main would need it off for merge commits.
- Caveat: a GitHub community thread ([#184410](https://github.com/orgs/community/discussions/184410)) reports the merge button still offering methods a ruleset disallows, with no answer from GitHub staff. Test on this repo before relying on it.

**Proposal.** In Reif's flow, the kind of PR already decides its target branch, so a table keyed by kind maps cleanly onto rulesets keyed by branch:

| Kind of PR | Target | Method | Why |
|---|---|---|---|
| Sub-issue PR in an orchestrated build | integration branch (`integration/*`) | squash | one commit per sub-issue, with the PR description as its message |
| Final integration PR | main | merge commit | main keeps every sub-issue commit; `git log --first-parent` shows one line per spec, with the mega-PR description as the merge message |
| Standalone fix or docs PR | main | merge commit | see below |

Main allows merge commits only. If main allowed squash as well, nothing would stop a final PR from being squashed by mistake, which is the failure this whole section exists to prevent. A standalone PR then lands as a merge commit over its own commits, and `--first-parent` still reads one line per PR.

The table stops being only markdown by living as data that GitHub enforces. Each repo keeps one policy file, which the PR classifier (history-dig candidate 2, below) also reads; the rulesets are generated from it as JSON (GitHub exports and imports rulesets as JSON), applied to each repo with `gh api` by a small script, and checked against each repo's live rulesets. The same rulesets carry the branch rules from history-dig candidate 4: on main, no deletion or force push and the required checks; on `integration/*`, no force push. Skills that merge should also pass the method explicitly, so the ruleset is a backstop rather than the first line. Rulesets are free on public repos, which all the active ones are.

Only the ruleset can enforce the method itself. A PR check runs before anyone picks a method, so the history dig's idea of a check that fails "if a final build PR is set to squash" can only see a method chosen for auto-merge. The check is still useful for that case, and for flagging a final PR that targets the wrong branch.

### PR descriptions

Keep the split, and move the TL;DR to the **top**: GitHub's lists and notifications show the start of a description, and that's what Reif reads on the go. The agent part below it stays complete, because its reader uses it as the full record. Anthropic's [skill authoring guidance](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices.md) (assume Claude is already smart, use consistent terms, avoid time-sensitive wording) and the [Opus 5.6 prompting guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6.md) are the references for the agent part.

### Other review findings, in priority order

1. **One home for shared skills** (this repo). Shared skills today, from `projects/` (distinct versions in brackets):
   - `ask-me` in 8 repos (5 versions), `grill-me` in 8 repos (6 versions);
   - `sentinel`, `next-subissue`, `write-spec`, `evaluate` in ttrpg-library and core (2 versions each; a line diff of the two copies shows 81 to 222 changed lines);
   - `review-build` in core only, though it is generic.
   - Project skills that stay home: `generate`, `revise`, `ui-review` (ttrpg-library); `integrate`, `plant-import`, `pdf-plant-list` (plant-library); `playtest-eval` (semantic-dungeon-crawler).
   - Fix first: ttrpg-library's `sentinel` and `next-subissue` descriptions are cut short by an unquoted ` #` in their YAML (core fixed this in #171). The copies here still show the bug.
2. **Rebuild the templates from core and ttrpg-library**, much smaller: one template plus optional modules (orchestration, content lanes, decision log), and an AGENTS.md of roughly 60 to 100 lines holding only what an agent can't infer (commands, invariants, stop list, Never list, merge policy). The templates were last changed Nov 21 (lite) and Dec 2 (full) and miss what the repos learned since: the "Decide, don't ask" stop list, "Precedent isn't contract", the five orchestration skills, read-only subagents on cheaper models, `.agents/skills/`, core's docs/SPEC split, branching from `origin/main`, the untrusted-data line and the settings test.
3. **One source-of-truth model and one decision-record rule, written once** (see above). Today there are three models and four answers on where decisions go; wow-lorebook's DECISIONS.md grew to 42 entries in four days, many of them progress notes rather than choices.
4. **Replace "stop when unsure" with a stop list everywhere**, and add core's rule to check inherited claims.
5. **Tighten the orchestration gates:** CI on integration-branch PRs (ttrpg-library's `validate.yml` runs on PRs to main only; core's CI already covers its integration PRs); a read-only reviewer that reports gaps against the spec while a worker fixes; the merge style above.
6. **Remove hardcoded model IDs.** sentinel names `claude-sonnet-5-5` and `claude-opus-5-5`. Name the family and effort, with the reason for each role.
7. **Add deterministic checks where they're cheap:** a Stop hook running the fast part of the gate; CI tests for skill frontmatter, permissions and content-id renames.
8. **Trim:** maintainer explanations out of CLAUDE.md, no repo-layout trees, wow-lorebook's DECISIONS.md cut to real decisions, a short AGENTS.md for markup and semantic-dungeon-crawler.
9. **Re-test orchestration against 5.6** before building more harness: sentinel as it is, against one session working the whole track in order, with the same spec and exit criteria; compare tokens, wall time and defects found. Keep the separate reviewer either way.

### Token costs

The token review covered 41 cloud sessions in ttrpg-library and core from Dec 11 to 23, costing $353 in total. Dollar figures are API-equivalent, as Claude Code reports them, not what a subscription pays. Most of the avoidable cost is large sessions kept alive, not repeated instructions.

| # | What costs tokens | Evidence | Fix |
|---|---|---|---|
| 1 | Finished sessions kept awake to watch a PR | 108 wake-ups in 37 sessions cost $44 of $311. Six of them came after the one-hour cache had expired and cost $17, because each rewrote its whole context. | Watch until the checks are green, then unsubscribe, cancel check-ins and end. A later conflict gets a fresh session. |
| 2 | Oversized context, re-read on every call | 15 of 41 sessions passed 400k tokens: 3 of 11 workers, 1 of 4 reviews, 5 of 5 lens reviews on ttrpg-library #925, 1 of 4 orchestrators, 5 of 17 sessions Reif started. | The size budget below. |
| 3 | Parallel reviews that each learn the same code | The five lens reviews cost $67. Lens A built test tools that lens E reused. | Run the lens that builds the tools first. |
| 4 | A sub-issue too big for one worker | core #148 ("public cutover") cost $22, against $1.60 to $6.30 for five other core workers, and auto-compacted at about 783k tokens. | In write-spec, split any change that touches every ruleset or every doc. |
| 5 | Rework after a decision nobody saw | The spec for ttrpg-library #875 kept the creature form's old layout as the agent's own call; the later fix session cost $4.82. | List agent-made decisions at the top of the final PR, and have the PR description check require it. |
| 6 | Sleeping and polling while checks run | 72 of 1,352 sampled calls, about $4 of $73 in re-reading (estimated). | Set `BASH_DEFAULT_TIMEOUT_MS` to 600000 in the cloud environment. |

**Session end.** Fix 1 replaces the rule in core's AGENTS.md that a PR is the session's "until it's merged or closed". Not all $44 is waste, since some wake-ups read CI results. Claude Code's own PR instructions may also schedule check-ins, so confirm that the new rule stops them.

**Size budget.**

- A worker or review should finish under about 300k tokens. Eight of the 11 workers stayed near or below that.
- Split finding from fixing: a review session records its findings on the issue, and a fresh worker fixes them.
- A hook tells a session that passes the budget to push, write its state on the issue and stop, and sentinel starts a fresh one. Not built or tested.
- Compact orchestrators only, because their state lives in issues and PRs. In core's #103 build, merging one worker and starting the next cost $1.06 to $2.40 at 790k to 900k tokens, and $0.42 to $0.69 after compaction to about 160k.
- `modelSettings` in `.claude/settings.json` sets `autoCompactWindow` per model, not per role: a low window for the orchestrator's model and 1000000 for the worker and review models. Sessions Reif starts on the orchestrator's model would compact too. Don't set one low window for the whole cloud environment, because it would reach workers and reviews.

**Measure it.** Each session's record holds its total cost, and sentinel already looks sessions up, so it can list cost per sub-issue in the final PR. That also gives review finding 9 its numbers.

**Not worth a rule:** fresh sessions reading the spec, the length of AGENTS.md and CLAUDE.md (about 4k tokens in core, of roughly 90k at session start), and combining back-to-back commands (about 4% of re-reading, estimated).

Limits: for most sessions the review read the last 100 to 500 log entries, not the whole transcript. Local sessions, Codex, Antigravity and other repos are not covered.

### Codify what the history shows

The history dig of ttrpg-library and core found steps that prose runs today and the history shows being followed unevenly. Most fixes are the move core already made in #173 and #174, which turned "say how the recorded matches changed" into `npm run sim:diff`. Counts come from text matching over PR titles and descriptions, so they are close, not exact. Numbers below are the dig's ranking by value for effort.

**Principle: CI may read the branch, base, changed paths and title, but never a label.** Labels become display only, written last and read by nothing. This comes from what broke in ttrpg-library's label setup (Oct 30 to Dec 5):

- The branch prefixes (`gen/`, `revise/`, `manual/`, `dev/`, `spike/`) held up, and so did the labels `actions/labeler` derived from prefixes and paths.
- Labels read by CI raced: the labeler wrote with `GITHUB_TOKEN`, which starts no new workflow run, so every dev PR touching content failed its first run until someone toggled the label (#185). The fix polled the API for up to a minute.
- CI depended on agents remembering labels: #608 ran the full build, tests and a11y only on PRs labeled `milestone`, so a forgotten label closed a milestone on partial checks, silently.
- Labels used as state went stale: `in-progress` is still on 13 closed issues, and `queue` needed its own spec change (#358).
- #616 removed 2,601 lines of label machinery. What survived reads only computed values: the `guard` job reads the branch prefix and paths, and full builds key on a `release:` title prefix.

**Shared, for the kit.** Each is a script or reusable workflow here, configured per repo by the policy file above.

| # | Candidate | Value / effort | Evidence and form |
|---|---|---|---|
| 1 | PR description check, with the Testing section written by a script | High / low | 404 ttrpg-library PRs retype the same four commands under Testing; the "needs the owner" heading appears under eight names; in core, 7 of 98 PRs lack the required TL;DR and 21 lack Testing. A script runs the checks and prints Testing; a workflow fails a description that lacks the policy's headings, keeps template comments, has an empty `Closes #`, or has a `!` title without `BREAKING CHANGE:`. |
| 2 | One classifier for branch, base and title | High / medium | ttrpg-library's AGENTS.md spells out in prose which checks a docs-only change needs while `scripts/lane` computes the same for CI. One script reads the policy file and returns the PR's kind (content, dev, integration step, final build PR, release, spike); CI picks jobs from it and a local `verify` runs the same set. A companion `kit branch <kind> <issue>` names branches. |
| 3 | sentinel's merge gate and bookkeeping as scripts | High / medium | 152 PRs merged into integration branches by sentinel's prose loop, each sub-issue then closed by hand because GitHub won't close issues on merges outside the default branch. `kit gate <pr>` (sentinel step 4), a workflow that closes `Closes #N` issues on merge into `integration/*`, `kit next <parent>` (next open sub-issue and open dependencies), `kit final-pr <parent>` (drafts the final PR with every `Closes` line and the decisions from merged PRs). sentinel becomes a thin loop around them. |
| 4 | Branch rules on GitHub as code | High / low | core has no ruleset or branch protection; ttrpg-library's integration branches have none. Force-push denies live in `.claude/settings.json`, which only Claude Code reads, while the history has Codex and Antigravity commits (#616 is co-authored by Antigravity). Folded into [Merge style](#merge-style). |
| 7 | A script that files a plan's issues for write-spec | Medium / low | write-spec has filed 130 sub-issues through five manual API passes (plan, tasks, rewrite `Depends on` numbers, link by internal id, verify the count). `kit file-plan <dir>` takes drafted bodies with placeholders like `T1` and does all five. |
| 8 | One session-start hook and a branch cleanup workflow | Medium / low | The two hooks already drifted (`npm install --no-save` against `npm ci`; 3 force-push patterns against 6); ttrpg-library has 21 leftover remote branches. The hook installs from the lockfile, fetches `origin/main` and warns on a stale branch; a weekly workflow deletes old `spike/` and screenshot branches whose PR is closed. |
| 10 | One way to find a local Chromium | Medium-low / low | Each repo wrote its own fallback; 44 ttrpg-library PRs say no browser was available. Move core's finder here. Candidate 5 removes most of the need. |
| 11 | A release-prepare script (npm repos) | Low-medium / low | core's release is about ten prose steps. `kit release prepare` does the version bump, version sync and a changelog draft with PR links; the agent rewrites the lines for users. |
| 13 | A claim-origin helper for review-build | Low / low | review-build asks the reviewer to find limit words in the diff and trace each with `git log -S`. A script lists them and prints where each first appeared; the judgment stays in the skill. |

**Project-specific, staying in their repos.**

| # | Repo | Candidate | Value / effort | Evidence and form |
|---|---|---|---|---|
| 5 | ttrpg-library | Screenshots and layout checks in CI | High / medium | 155 PRs report checking pages at 390, 820 and 1440px by hand, each session writing its own throwaway Playwright script; 44 couldn't take screenshots because the cloud machine blocks the browser download; 10 `dev/*-screenshots` branches are left on GitHub. A CI job on PRs touching `site/` runs `snapshots` at three widths, fails on sideways scroll or console errors, and uploads the images as an artifact. The pattern could later become a kit template for any site repo. |
| 6 | ttrpg-library | The content self-review moved into the validator and CI | Medium-high / low | Sessions tick eight self-review items by hand. Run `npm test` on content PRs, add a validator rule for IDs (392 of 2,035 entries don't match the rule as written, mostly component ids that carry their parent's prefix, which the rule doesn't mention), and have `pr-summary` print the Entries and Warnings sections. What's left is judgment. |
| 9 | ttrpg-library | A mention linker for SRD text | Medium / medium | Seven PRs added links to 828 entries by hand under an exact rule in `docs/content-model.md`. `npm run link-mentions` applies it; `--check` reports misses as warnings. |
| 12 | core | `sim:diff` written by CI | Low-medium / low | 29 of 104 core PRs regenerate the recorded matches and paste `sim:diff` by hand. CI writes it to the run summary when `data/matches.jsonl` changes. |

Overlap with the review findings above: candidate 1 and the frontmatter test in finding 7 are both "CI reads what agents write"; candidate 3 needs finding 5's CI on integration branches to be more than a local gate; candidate 6 is finding 7 applied to ttrpg-library's content lane.

## Open

- **The fourth platform.** Commit trailers show Claude Code, Codex and Antigravity. The kit's install steps need the fourth.
- **Nested agent files in `projects/`.** The snapshot keeps each repo's `CLAUDE.md`, `AGENTS.md` and `.claude/skills/` at their original paths. Claude Code can load a nested `CLAUDE.md` when it reads files in that folder, and may discover nested skills, so a session working in agent-kit could pick these up as if they were its own. If that gets in the way while distilling, rename the dot folders inside `projects/` (for example `.claude` to `_claude`) or retire `projects/` once distilled.
- **Which version of each shared skill becomes canonical.** Diff the ttrpg-library and core copies and take the better parts of each.
- **How the kit's scripts reach each repo.** Candidates 1 to 3 and 7 are commands (`kit gate`, `kit file-plan`, ...) and reusable workflows. Reusable workflows can be called from this repo directly; the commands need a home every platform can run, such as an npm package or a script folder a repo pins by tag. Not yet decided. In Claude Code, scripts can ship inside the plugin's skills, but not in a top-level `bin/`.
- **The plugin's name.** core has its own "kit" (`npm run kit`, `scripts/kit.ts`), and a session there took `/kit:check` for it when the plugin wasn't loaded. Renaming the plugin to `agent-kit` would avoid that, and is easiest before other skills refer to it.
- **Duplicate skills on the claude.ai account.** `ask-me`, `asking`, `grill-me` and `grilling` load from the account, more versions come from the mattpocock plugin, and repos have their own copies. Turn off the account copies once the kit has the canonical ones.
- **Permission rules in the cloud.** A repo's `allow` list is ignored in cloud sessions, while `deny` rules and hooks apply, so the kit can't rely on an allow list there.
- **Hooks outside Claude Code.** Candidate 8 ships the session-start hook in the Claude Code plugin; Codex and Antigravity won't run it, so their sessions need the same steps another way (or the repo's own setup script).
- **Integration branch prefix (recommended, not decided).** Integration branches get their own prefix, `integration/<parent>-<slug>`, created by `kit branch` or sentinel, and the rulesets and the close-on-merge workflow target `integration/*`. A `dev/` pattern can't tell them apart from ordinary dev branches: next-subissue names sub-issue branches `dev/<short-description>`, and real builds used more than sentinel's default `dev/<parent>-build`. core's #103 build merged 32 PRs (#163 to #168 among them) into `dev/103-game-model`, final PR #169, beside `dev/34-build` and `dev/91-build`; ttrpg-library's campaign page build appears to have used `dev/campaign-page` (PR #909, not checked here). To adopt it:
  - change sentinel's default integration branch name in both copies (ttrpg-library and core);
  - CI triggers need no change for the prefix: core's CI runs on every PR, ttrpg-library's runs only on PRs into main (add `integration/**` there, as review finding 5 already asks), and ttrpg-library's lane guard puts any unlisted prefix in the dev lane, so a final PR from `integration/*` is still checked as dev work;
  - ttrpg-library's branch-naming rule for dev work (`dev/<short-description>`) stays for everything that isn't an integration branch.

## Next

1. Test the ruleset proposal on this repo: allow merge commits only on main and confirm the merge button and the API both refuse a squash.
2. Write the policy file format, then the two cheap high-value candidates on top of it: the PR description check (1) and the branch rules as code (4).
3. Pick canonical versions of the shared skills and lay out `skills/` with the plugin manifest.
4. Install the kit on one device per platform and confirm each loads it. Done for Claude Code in the cloud.
5. Rebuild the template from core, pointing at the kit instead of copying skills.
6. Move each active repo onto the kit, one PR per repo, deleting its copies.
7. Change the PR-watching rule in core and ttrpg-library ([Token costs](#token-costs), fix 1). It needs nothing else from this plan, so it can go first.
