# AGENTS.md

**agent-kit:** the skills, scripts, hooks and CI that bardic-inspiration repos share, so that each is written once.

How to work in this repo, for any agent or person. [`docs/process.md`](docs/process.md) describes the process the kit gives other repos; this repo follows it too.

## Commands

| Task | Command |
|---|---|
| **Check:** everything CI runs, green before every push | `node --test "tests/**/*.test.mjs"` |
| Validate the plugin, before a push that touches manifests, hooks, skills or agents | `claude plugin validate .` (it warns that there is no version, as intended) |
| Run the command line | `node scripts/kit.mjs --help` |
| Try the plugin in a session | `claude --plugin-dir .` |

Nothing to install: Node 22, git and `gh`.

## Where things are written

| What | Where |
|---|---|
| What the kit does | [`README.md`](README.md), [`docs/`](docs/) |
| What is decided and what is left | [`PLAN.md`](PLAN.md); delete an item when it ships |
| What the reviews found, and what became of it | [`reports/`](reports/README.md) |
| How the kit did on a build, and what it should change | An [evaluation](reports/README.md#evaluations-of-builds), and issues labeled `kit-eval` |
| Why something is the way it is | PR descriptions |

## Decide, don't ask

Make the call, and list it in the PR under "For the owner" if they might reverse it. Stop and ask only when it would:

- contradict something under "Decided" in `PLAN.md`;
- break an installed copy: a renamed plugin, skill, command or policy key;
- change GitHub settings, here or in another repo;
- remove or weaken a test.

## Invariants

- **Everything works from wherever it is installed.** A plugin folder, a linked skill and a CI checkout all hold the same files. Scripts use Node's standard library, git and `gh`, on Linux, macOS and Windows, and a skill reaches the command line through its own `scripts/kit.mjs`.
- **Skill bodies name no platform's tools.** What only Claude Code can do goes in the skill's `references/claude-code.md`.
- **Hooks act only where a repo has `.agents/kit.json`,** apart from the line that says which copy loaded, and a fault in one never stops a session.
- **The kit holds nothing about one project.** What varies between repos is a policy key.
- **A rule for everyone is enforced by GitHub or CI.** Contributors may not have the kit.

## Never

- Push to `main`, or rewrite pushed history.
- Add a top-level `bin/`: claude.ai refuses to install a plugin that has one.
- Add a `version` to `plugin.json`: installs would stay on an old copy until someone remembered to raise it.
- Put `AGENTS.md`, `CLAUDE.md` or a `.claude/` folder below the root: sessions load them as their own instructions. Templates use other names, such as `AGENTS.md.tmpl`.
- Rename the plugin without adding to `renames` in `marketplace.json`.
