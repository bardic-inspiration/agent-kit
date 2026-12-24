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
| `sentinel` | You want a whole plan built while you are away. Cloud sessions of Claude Code only. |
| `review-build` | A PR or a finished build needs a review that changes nothing. |
| `evaluate` | You want work scored against criteria, and scored again later. |
| `adopt` | You want a repo, new or old, on the kit. |
| `check` | You want to know whether the kit is loaded and current. |

In Claude Code their names start with `agent-kit:`, as in `/agent-kit:sentinel #43`. Two read-only subagents come along: `reader` for wide searches and `ci-triage` for long failing logs.

## Install

**Claude Code, in the cloud and on machines signed in to the same account.** On claude.ai, open Customize > Plugins, choose Add > Add marketplace, enter `bardic-inspiration/agent-kit`, and add the `agent-kit` plugin. Turn on "Sync automatically". A merge to `main` reaches the account within seconds, and every session started after that. The cloud ignores a marketplace that a repo declares in its settings, so this is the only route there.

**Claude Code, on one machine:**

```bash
claude plugin install agent-kit --marketplace bardic-inspiration/agent-kit
```

**Codex, Antigravity and other agents that read `~/.agents/skills/`.** Clone the kit and link its skills:

```bash
git clone https://github.com/bardic-inspiration/agent-kit ~/agent-kit
mkdir -p ~/.agents/skills && ln -s ~/agent-kit/skills/* ~/.agents/skills/
```

In PowerShell, link them as junctions, which need no special rights:

```powershell
New-Item -ItemType Directory -Force "$HOME\.agents\skills" | Out-Null
Get-ChildItem "$HOME\agent-kit\skills" | ForEach-Object { New-Item -ItemType Junction -Path "$HOME\.agents\skills\$($_.Name)" -Target $_.FullName }
```

`git -C ~/agent-kit pull` updates them. The hooks run in Claude Code only.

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
| `kit file-plan <folder>` | Files drafted issues as a plan with ordered sub-issues, their links checked and pinned |
| `kit flow <folder or plan>` | Checks a plan's flow and draws it as one HTML page |
| `kit next <plan>` | Finds what a plan can start next and what blocks the rest |
| `kit advance <plan>` | Merges what passes, closes what is done, and says which sessions to start |
| `kit gate <pr> [--merge]` | Checks a PR as merged; merges it and closes its issues |
| `kit final-pr <plan>` | Drafts a build's final PR from its merged PRs |
| `kit close-issues <pr>` | Closes the issues a merged PR names |
| `kit claims [<base>]` | Lists the limits a diff states and where each came from |
| `kit rulesets [show, check or apply]` | Compares GitHub's branch rules with the policy, or sets them |
| `kit clean-branches [--delete]` | Lists finished throwaway branches, or deletes them |
| `kit init` | Adds the starting files to a repo |

To change the kit, read [`AGENTS.md`](AGENTS.md).
