# Plan

agent-kit will be the one home for Reif's shared agent process: the skills, rules and repo setup that every project uses, kept in one place instead of copied by hand into each repo.

This file records where that work stands on 2026-12-23. Step one is done: the raw material is gathered in [`projects/`](projects/SOURCES.md), one folder per source repo, copied verbatim. Nothing is distilled yet. Each item below is marked:

- **Decided:** Reif said so, in his own words, on the date given.
- **Recommended:** a proposal from the Dec 23 review and discussion, not yet decided.
- **Open:** a question still to answer.

Sources for the findings: the review doc "Agentic coding review: repos and templates" (Dec 23) and the discussion that followed it.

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
- **Project and stack skills** stay in each repo's `.agents/skills/`, with `.claude/skills` as a symlink to it, the way core does it. The kit holds nothing repo-specific.
- **Contributors:** a repo whose process calls a kit skill declares the kit in its `.claude/settings.json`; Claude Code offers it once a contributor trusts the folder. Contributors on other tools get a one-line install in the repo's README. Nothing is copied into repos, so nothing drifts.
- **Skill bodies stay platform-neutral.** sentinel's session-spawning and scheduling calls exist only in Claude Code on the web, so they belong in a `references/` file.
- Not yet checked: whether cloud sessions pick up a plugin that a repo declares. That is a short test.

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
| Sub-issue PR in an orchestrated build | integration branch (`dev/**`) | squash | one commit per sub-issue, with the PR description as its message |
| Final integration PR | main | merge commit | main keeps every sub-issue commit; `git log --first-parent` shows one line per spec, with the mega-PR description as the merge message |
| Standalone fix or docs PR | main | merge commit | see below |

Main allows merge commits only. If main allowed squash as well, nothing would stop a final PR from being squashed by mistake, which is the failure this whole section exists to prevent. A standalone PR then lands as a merge commit over its own commits, and `--first-parent` still reads one line per PR.

The table stops being only markdown by living as data that GitHub enforces: the rulesets kept as JSON in this repo (GitHub exports and imports rulesets as JSON), applied to each repo with `gh api` by a small script, with a check that each repo's live rulesets match. Skills that merge should also pass the method explicitly, so the ruleset is a backstop rather than the first line. Rulesets are free on public repos, which all the active ones are.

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

## Open

- **The fourth platform.** Commit trailers show Claude Code, Codex and Antigravity. The kit's install steps need the fourth.
- **Nested agent files in `projects/`.** The snapshot keeps each repo's `CLAUDE.md`, `AGENTS.md` and `.claude/skills/` at their original paths. Claude Code can load a nested `CLAUDE.md` when it reads files in that folder, and may discover nested skills, so a session working in agent-kit could pick these up as if they were its own. If that gets in the way while distilling, rename the dot folders inside `projects/` (for example `.claude` to `_claude`) or retire `projects/` once distilled.
- **Which version of each shared skill becomes canonical.** Diff the ttrpg-library and core copies and take the better parts of each.
- **Workflows not yet codified.** A separate task is digging through ttrpg-library's and core's commit histories for repeated workflows that could become skills, hooks, scripts or CI; its findings feed this plan.

## Next

1. Test the ruleset proposal on this repo: allow merge commits only on main and confirm the merge button and the API both refuse a squash.
2. Pick canonical versions of the shared skills and lay out `skills/` with the plugin manifest.
3. Install the kit on one device per platform and confirm each loads it.
4. Rebuild the template from core, pointing at the kit instead of copying skills.
5. Move each active repo onto the kit, one PR per repo, deleting its copies.
