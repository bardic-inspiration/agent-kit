# agent-kit

The process bardic-inspiration projects share, for people and their coding agents: plan a piece of work, build it in small PRs, review it, and merge it with its record intact. Each repo keeps what is particular to it and takes the rest from here.

[How the process works](docs/process.md) · [The policy file](docs/policy.md) · [Flows](docs/flow.md) · [What is left to do](PLAN.md) · [The findings behind it](reports/README.md)

## Skills

| Skill | Use it when |
|---|---|
| `ask-me` | You aren't sure yet what you want. It asks until you are. |
| `grill-me` | You have a plan and want it challenged. |
| `write-spec` | The goal is clear. It writes the design and files a plan of one-PR tasks, in order or as a graph of parallel lanes. |
| `next-subissue` | You want the next task of a plan built. |
| `sentinel` | You want a whole plan built while you are away, reviewed [as hard as it deserves](docs/process.md#review-levels) and built [as fast as you need](docs/process.md#build-speed). Cloud sessions of Claude Code only. |
| `review-build` | A PR or a finished build needs a review that changes nothing. |
| `handover` | A session is running out of room, or you want to continue what another one left. |
| `evaluate` | You want work scored against criteria, and scored again later. |
| `adopt` | You want a repo, new or old, on the kit. |
| `check` | You want to know whether the kit is loaded and current. |

When installed as a plugin, their names start with `agent-kit:`, as in `/agent-kit:check` (or `$agent-kit:check` in Codex). Two read-only subagents come along: `reader` for wide searches and `ci-triage` for long failing logs.

## Install

**Claude Code, in the cloud and on machines signed in to the same account.** On claude.ai, open Customize > Plugins, choose Add > Add marketplace, enter `bardic-inspiration/agent-kit`, and add the `agent-kit` plugin. Turn on "Sync automatically". A merge to `main` reaches the account within seconds, and every session started after that. The cloud ignores a marketplace that a repo declares in its settings, so this is the only route there.

**Claude Code, on one machine:**

```bash
claude plugin install agent-kit --marketplace bardic-inspiration/agent-kit
```

**Codex CLI.** Install the native plugin. Choose one marketplace source.

```bash
codex plugin marketplace add https://github.com/bardic-inspiration/agent-kit.git
# Or, for an existing local checkout, use this instead of the line above
# codex plugin marketplace add /absolute/path/to/agent-kit
codex plugin add agent-kit@agent-kit
```

Start a fresh session in the target project. Look for ten names under `agent-kit:` and invoke `$agent-kit:check`. A project can keep its own `check`. Plain skill links failed discovery on the [tested CLI](reports/2026-12-24-codex-compatibility.md). Review hook commands before deciding whether to trust them. Skills work independently of hook trust.

- For a Git source, run `codex plugin marketplace upgrade agent-kit`. For a checkout, update its files first. In both cases run `codex plugin add agent-kit@agent-kit` again to refresh the cached copy, then restart and check.
- For a missing or stale copy inspect `codex plugin marketplace list` and `codex plugin list`. To reinstall or switch sources, remove the cached plugin with `codex plugin remove agent-kit@agent-kit`, then `codex plugin marketplace remove agent-kit` and install again. Keep project skills intact.
- Run `node --test tests/codex.test.mjs` in this repo for isolated local and Git installation tests (the Git URL resolves to a disposable local repo). They skip if Codex is absent and use no account or model turn.

**Hosted Codex.** Check the host's skill list in a fresh session. A CLI installed inside a cloud machine only proves discovery for that CLI. Where plugin installation is unavailable, keep a complete checkout alongside the project, point the agent at the relevant `skills/<name>/SKILL.md` and run its scripts by absolute path from the project. Follow the manual checks and handover instructions. Hosted plugin sync is unverified.

**Antigravity (local App, CLI and IDE extensions).** Install the native plugin from GitHub or a local clone:

```bash
agy plugin install https://github.com/bardic-inspiration/agent-kit
# Or, from a local clone:
# agy plugin install ~/agent-kit
```

Validate or inspect with `agy plugin validate .` and `agy plugin list`, then invoke `/agent-kit:check` in a session (plugin namespacing keeps the kit's skills separate from Antigravity's built-in `/grill-me`). Global installs via `agy plugin install` are trusted; workspace-level installs need Workspace Trust. To update, reinstall with `agy plugin install https://github.com/bardic-inspiration/agent-kit` (or `git -C ~/agent-kit pull` and reinstall from the clone), then check again in a fresh session.

**Antigravity Remote Agents (cloud).** Local and GitHub plugins do not carry over to Remote Agents, and plugin hooks do not run there. Choose either route:

1. **Personal skills (every Remote project):** pack self-contained skill folders and upload them via **Plugins > Skills > + Add Skill**:

   ```bash
   node scripts/kit.mjs pack ../agent-kit-packed
   ```

2. **Repo-attached (per Remote project):** attach `bardic-inspiration/agent-kit` as a GitHub repository resource on the project. Remote Agents discovers all 10 skills through [`.agents/skills.json`](.agents/skills.json) (note that attaching the repo also injects `agent-kit/AGENTS.md` into session rules).

**Other agents that read `~/.agents/skills/`.** Clone the kit and link its skills:

```bash
git clone https://github.com/bardic-inspiration/agent-kit ~/agent-kit
mkdir -p ~/.agents/skills && ln -s ~/agent-kit/skills/* ~/.agents/skills/
```

In PowerShell, link them as junctions, which need no special rights:

```powershell
New-Item -ItemType Directory -Force "$HOME\.agents\skills" | Out-Null
Get-ChildItem "$HOME\agent-kit\skills" | ForEach-Object { New-Item -ItemType Junction -Path "$HOME\.agents\skills\$($_.Name)" -Target $_.FullName }
```

`git -C ~/agent-kit pull` updates them. Links alone do not install hooks.

The scripts need Node 22, git and the [GitHub CLI](https://cli.github.com), signed in.

## Put a repo on the kit

Run `/agent-kit:adopt` in it. It adds a policy file, CI and templates, removes the repo's own copies of these skills, and opens one PR.

## The command line

The skills run these for you, and CI runs some of them too. `node scripts/kit.mjs --help` lists the options.

| Command | Does |
|---|---|
| `kit verify` | Runs the checks CI would run for this branch, and prints the PR's Testing lines |
| `kit check-pr <pr>` | Checks a PR's title, description and paths |
| `kit classify [<pr>]` | Says what kind of PR this is |
| `kit policy` | Prints this repo's kinds of PR and how each merges |
| `kit branch <type> <issue or words>` | Names a branch, and makes it |
| `kit file-plan <folder>` | Files drafted issues as a plan with ordered sub-issues, their links checked and pinned, or as more tasks of a filed plan |
| `kit flow <folder or plan>` | Checks a plan's flow, draws it as one HTML page, and says what each review is the first to read |
| `kit next <plan>` | Finds what a plan can start next and what blocks the rest |
| `kit advance <plan>` | Merges what passes, closes what is done, and says which sessions to start |
| `kit notes <plan> [--write <file>]` | Prints an orchestrator's standing notes on a plan, or replaces them |
| `kit gate <pr> [--merge]` | Checks a PR as merged; merges it and closes its issues, or pushes a rebuild of the [generated files](docs/policy.md#generated-files) it conflicts in |
| `kit final-pr <plan>` | Drafts a build's final PR from its merged PRs, and files a long list of calls for the owner as an issue |
| `kit close-issues <pr>` | Closes the issues a merged PR names |
| `kit claims [<base>] [<path>...]` | Lists the limits a diff states and where each came from |
| `kit rulesets [show, script, check or apply]` | Compares GitHub's branch rules with the policy, sets them, or prints the `gh` script that does |
| `kit clean-branches [--delete]` | Lists finished throwaway branches, or deletes them |
| `kit init` | Adds the starting files to a repo |
| `kit pack <folder>` | Packs self-contained skill folders for upload |

To change the kit, read [`AGENTS.md`](AGENTS.md).
