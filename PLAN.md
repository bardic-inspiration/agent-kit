# Plan

What is decided about the kit, and what is left to do. What is built is described in the [README](README.md) and [`docs/`](docs/process.md); what the reviews found, and what became of each finding, is in [`reports/`](reports/README.md).

## Decided

By Reif, on December 23, 2026:

1. **core is the model.** It has the best source-of-truth model, and precision matters most there.
2. **Project and stack skills stay in their repos.**
3. **Three or four AI coding platforms on three or four devices.** Mostly solo, but nothing may stop others from contributing.
4. **The kit has to work in cloud sessions.** "I primarily work in cloud environments."
5. **A final PR documents the merge.** Reif doesn't review its diff. A build is a long orchestrated run of 10 to 30 PRs with several review stages, and the final PR keeps the project's record intact.
6. **Merge style goes by kind of PR, not by repo,** and by more than markdown.
7. **The agent record and the human summary stay apart.** The full description is for agents; the TL;DR is for Reif, on the go.
8. **Worker and review sessions are chunked, not compacted.** "Trouble with compaction in worker or review sessions is drift." Compacting orchestrators is more acceptable.

9. **The orchestrator stays an agent, and calls scripts.** It is there to improvise and to see inside sessions, "just enough padding to catch a snag that could interrupt a build overnight". Decided on December 24, when moving its loop to GitHub Actions was proposed.
10. **Review goes by what is at stake,** and the owner can set it. "Not everything needs exhaustive review. The more important or complex work does." Decided on December 28, after every build was to get the same depth.
11. **An orchestrator is a top-level session,** and the kit sees to it. A planning session that goes on listening to the build it started wastes turns. Decided on December 29.
12. **The owner can trade usage for time.** A fast build runs wider and doesn't wait on GitHub between its PRs. Decided on December 29.

On December 24, Reif left most open questions to the kit's author, who decided:

| Question | Decision | Why |
|---|---|---|
| How do scripts reach each repo? | One command line in this repo, in plain Node. Skills call it from their own folder, and CI through workflows that check out this repo. | It reaches every platform with no package to publish or version to pin. |
| What is the plugin called? | `agent-kit`, renamed from `kit`. | core has an `npm run kit`, and a session took one for the other. |
| Which copy of each skill is canonical? | core's process, with ttrpg-library's stop list, handled as short as the account's versions. | Each had parts the others lacked. |
| How do questions get asked in interviews? | One per message, in plain chat, with the agent's own pick unless the user has said they don't want one. | The copies disagreed. This follows the user's stated preference. |
| How do integration branches stand out? | A prefix of their own, `integration/<plan>-<slug>`. | `dev/` also names ordinary work, so no rule could target it. |
| Which merge method on `main`? | Merge commits only, for every kind of PR. | Allowing squash as well would leave nothing to stop a final PR from being squashed. |
| Is squash enforced on integration branches? | By `kit gate`, not by GitHub. | GitHub's rule would also block the push that brings `main` in, and a wrong method there costs little. |
| What becomes of `projects/`? | Deleted from `main`, linked from [sources](reports/2026-12-23-sources.md). | Sessions obeyed the agent instructions in it, and it shipped with every install. |
| Do rules reach contributors with no kit? | The ones that matter do, through CI and GitHub rulesets. | A plugin on Reif's account does nothing for them. |

## Next

1. **Add the renamed plugin on claude.ai,** in place of `kit`, and run `/agent-kit:check` in a new session.
2. **Turn on this repo's rules:** `node scripts/kit.mjs rulesets apply`. Then try to squash a PR, from the button and through the API. A [community thread](https://github.com/orgs/community/discussions/184410) says the button can still offer a method that a ruleset forbids.
3. **Move core onto the kit,** as the first of the repos below.
4. **Run the next plan with sentinel, and evaluate it.** The [changes from the first two builds](reports/README.md#from-the-first-two-builds) haven't been tried in one. That page and its issues say what the next build would show if each worked.
5. **Run the experiment:** a plan like one that sentinel built, by one long session, with the same reviewer. Compare cost, time and defects found.
6. **Turn off the account copies** of `ask-me`, `asking`, `grill-me` and `grilling`.
7. **Set `BASH_DEFAULT_TIMEOUT_MS` to `600000`** in the cloud environment, so that long checks aren't polled.
8. **Install on one device per platform** and confirm that each loads the skills.
9. **Archive the two template repos** once a new project has started from `adopt`.

## Move the repos

One PR each, with `/agent-kit:adopt`. core and ttrpg-library land every PR by squash today, so each needs `kit rulesets apply` after its PR.

| Repo | Besides the usual |
|---|---|
| core | Set `generated` to its recorded matches and the command that writes them, which 51 of 205 conflicted merges in its v3.0.0 build were about. Replace "yours until it's merged or closed" in AGENTS.md with watching until green. Have CI print `sim:diff` when recorded matches change. Its browser finder and release steps stay. |
| ttrpg-library | The policy in [`docs/policy.md`](docs/policy.md#kinds) is drafted from it, and replaces `scripts/lane` and its guard. Run `validate.yml` on every PR. Settle whether code or `docs/` wins. `generate`, `revise` and `ui-review` stay. Later, on their own: screenshots in CI, a validator rule for ids, a mention linker. |
| wow-lorebook | Fold what still binds in DECISIONS.md into its docs and delete the file. It commits straight to main, so set `quickChecks` and leave its branch rules alone. |
| plant-library | `integrate`, `plant-import` and `pdf-plant-list` stay. |
| semantic-dungeon-crawler | Turn CLAUDE.md into AGENTS.md. It says never to watch a PR, which the kit's rule changes to "until green". `playtest-eval` stays. |
| markup | Its first AGENTS.md. |
| trails | Not built yet, so start it from the template. |

## Open

- **What the builds showed:** changes proposed by evaluations are issues labeled [`kit-eval`](https://github.com/bardic-inspiration/agent-kit/issues?q=label%3Akit-eval).
- **Antigravity built, live host verification left:** native plugin manifest (`.antigravity-plugin/plugin.json`), root `hooks.json`, native subagents (`agents/`), `.agents/skills.json`, standalone `kit pack`, and `references/antigravity.md` guides are in place. Live `agy plugin validate` and a Remote Agents run still need verification on a host with Antigravity installed; Antigravity transcript parsing (`PreInvocation` token count) is tracked in `#9`, and portable flows/adoption/Sentinel (`environment.json` template sync, non-Claude orchestration) in `#7`.
- **The fourth platform.** Commits show Claude Code, Codex and Antigravity. Any agent that reads `~/.agents/skills/` is covered; another needs its own install steps.
- **Untested:** an orchestrator detaching itself in the desktop app (its planner doing it has worked twice), an orchestrator handing over to another, the gate rebuilding generated files in a real repo, Codex in the cloud, and a repo calling the kit's workflows from outside.
