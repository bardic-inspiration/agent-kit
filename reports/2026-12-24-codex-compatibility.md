# Making agent-kit a first-class Codex tool

Reviewed December 24, 2026, at [ef6b47b](https://github.com/bardic-inspiration/agent-kit/tree/ef6b47bc6f02e68d194267b7d5b77ae0d3c27ccb).

**Keep one kit with first-class integrations for Claude Code and Codex.**
The existing Claude plugin installed in Codex without changes. The main gaps
are how people install it, what happens during a session, and how an agent
coordinates a build. Start with the everyday workflow in steps 1–4.

## What worked

I reviewed all nine skills, hooks, the CLI, tests, templates, workflows,
[the plan](../PLAN.md) and the [previous reviews](README.md). I ran the
suite with Node 22 and tested Codex CLI 0.172.0-alpha.2 in temporary homes
with separate Codex configurations. These results describe that CLI build.
A CLI running inside a cloud machine and the agent hosting the cloud chat
can discover different skills.

| Check | Result |
|---|---|
| Existing suite | 153 passed, none skipped |
| CLI and policy loading | Passed |
| GitHub access | Git and GitHub API reads worked. Write access was outside the review. |
| [README](../README.md) installation via skill symlinks | Zero kit skills discovered |
| Native installation from a local marketplace | All nine skills discovered under `agent-kit:` |
| Installed CLI against a separate test repo | Read the target's policy, including a distinct test command |
| Fingerprint | Source and installed copy both printed `d294f37e` |
| Coexistence with core | Seven repository skills alongside the nine namespaced kit skills |
| Hook discovery | Four commands registered with resolved paths. All four were untrusted. Execution remains unverified. |
| Setup and context management | Depend on Claude-specific inputs |
| Unattended Sentinel | Only Claude Code has platform instructions. No end-to-end run tested. |

These were the successful installation commands in a disposable configuration:

```sh
codex plugin marketplace add /workspace/agent-kit
codex plugin add agent-kit@agent-kit
```

Codex read the existing [marketplace](../.claude-plugin/marketplace.json)
and [manifest](../.claude-plugin/plugin.json) and cached the plugin. I used
the app server's `skills/list` and `hooks/list` requests and ran the cached
next-subissue script from a separate project. No hook trust was granted.

In a separate fixture, linking the skill directories into
`~/.agents/skills/` exposed no kit skills. Moving the fixture's
`.claude-plugin` directory aside made all nine appear through those links.
Keep the manifest. The [current tests](../tests/repo.test.mjs) show that a
linked script executes, which misses failures in the host's discovery step.
Copying only the skills would also lose the scripts and docs they refer to
above their own folders.

## What to preserve

- One Node CLI with no package installation, compilation or publishing step.
- One policy per repository, shared by the CLI, hooks and CI. Enforce rules
  for every contributor in GitHub and CI, including owner control of final merges.
- One canonical AGENTS.md per project, with platform operations in short references.
- GitHub issues, PRs, comments and branches as the durable record. A fresh
  session on either platform should be able to continue from them.
- Independent reviewers who change nothing. Someone else fixes their findings.
- Fresh, bounded work and review sessions to reduce drift from compaction.
- An agent as orchestrator, calling scripts for bookkeeping, as decided in
  [PLAN.md](../PLAN.md#decided).

## Where the platforms differ

### Installation and diagnostics

The [check skill](../skills/check/SKILL.md) assumes Codex has no plugin
hooks. That assumption fails on this build. A missing startup line by itself
cannot distinguish unavailable hooks, missing trust, a failed command or a
message outside the visible context. Report the loaded copy, fingerprint,
freshness, registration, trust and observed execution separately. Mark unknown
results explicitly. Retain the Claude and Antigravity paths and introduce a
Codex manifest only if testing establishes a need.

### Session lifecycle

| Command | Dependency to check | Approach |
|---|---|---|
| [Stamp](../skills/check/scripts/stamp.sh) | Bash, path resolution and plugin layout | Test installed and linked paths, including the logical working directory |
| [Session setup](../scripts/hooks/session-start.mjs) | `CLAUDE_CODE_REMOTE` | Detect the host and whether setup is needed. Avoid duplicate installs. |
| [Context budget](../scripts/hooks/budget.mjs) | Claude transcript entries, role detection and token fields | Separate readers by format. Provide a manual handover when reliable measurements are missing. |
| [Quick checks](../scripts/hooks/quick-checks.mjs) | Hook event, stop response and retry semantics | Share check logic. Test failure recovery and loop prevention per host. |

A hook can run and silently miss a worker. The 300k policy default and the
200k task size in write-spec need to account for the available context and
when compaction begins. Maintain the policy opt-in and nonblocking handling
of hook faults. Respect the user's trust choices.

### Skills

| Skill | Work needed |
|---|---|
| ask-me, grill-me | Test interview behavior and the one-question cadence |
| evaluate | Verify evidence, fixtures and handoff of artifacts |
| review-build | Test independent, read-only review and context handover |
| write-spec | Cover research, sharing drafts and graphs, and session sizing |
| next-subissue | Cover assigned branches, PR monitoring and resumption |
| check | Diagnose the current session's capabilities |
| adopt | Verify cross-platform installation before removing any copies |
| sentinel | Design a capability check and test recovery across sessions |

Follow the existing [next-subissue](../skills/next-subissue/SKILL.md)
pattern. Put shared behavior in SKILL.md and host-specific operations in
`references/codex.md` alongside `references/claude-code.md` where needed.

### Flows and orchestration

[Flow defaults](../scripts/lib/flow.mjs) assign Sonnet to builders and Opus
to reviewers and researchers. Validation assumes lowercase letters for model
families. Those choices reach the graph, docs, tests and
[advance](../scripts/commands/advance.mjs) prompts. Keep roles and desired
effort portable. Resolve available models at launch, preserve existing flows
and explicit Claude overrides, and surface unsupported choices. Avoid
hardcoding model versions throughout the kit.

[Sentinel in Claude Code](../skills/sentinel/references/claude-code.md)
assumes independent sessions, branch and model selection, inspection,
messaging, scheduled wake-ups, recovery, cost reporting and archiving.
Verify those capabilities separately on each Codex surface. Delegated agents
can share a checkout. Switching branches under a parallel worker can corrupt
the build. Check isolation and authority before creating branches or calling
`kit advance`, which can merge PRs and close issues.

| Mode | Evidence required |
|---|---|
| Single task | Build, verify and hand over one sub-issue |
| Supervised plan | Coordinate successive tasks and independent reviews while the orchestrator is active |
| Unattended plan | Isolate workers, recover from interruptions and continue without an active user |

Expose the highest mode demonstrated to work. Respect the [planned
experiment](../PLAN.md#next) before expanding orchestration.

## Reference projects

Use disposable fixtures derived from these cases. Migrating the projects is separate work.

| Project | What it contributes |
|---|---|
| core | Canonical project guide, specification lifecycle, seven local skills, independent review and demanding builds |
| space | Separation of common instructions and Claude operations, with a fallback for watching PRs |
| ttrpg-library | Stop conditions, durable handovers, project-specific skills and complex policy |
| markup | Windows desktop constraints and a project without an established agent guide |
| trails | Early-stage workflow, assigned branches and durable decisions |

Coexistence in core makes it possible to verify replacements before removing
old copies. Discovery alone does not prove that a session invokes the intended copy.

## Implementation plan

Each step is sized for a separate review.

### 1. Test real Codex compatibility

Use a temporary home and Codex configuration. Install from the repository,
query discovery, check namespacing alongside project skills, run installed
scripts against a different target and inspect hook trust. Exercise refresh
and removal. Keep existing Claude checks. A broken discovery path must fail
the integration test even when every script can run directly.

### 2. Make installation and diagnostics first-class

Document native installation, cache updates and recovery. Check local,
Git-based and hosted cloud paths separately. Make fingerprints robust and
update check to report capabilities and uncertainty. A fresh session should
identify its copy, say what works and explain how to update it.

### 3. Make hooks portable

Separate common logic from host inputs. Test startup, opt-in, quick checks,
failure recovery, context detection and handovers. Prove execution with real
events where possible. State which cases were simulated or remain unsupported.

### 4. Complete the everyday Codex workflow

Cover research, drafts, flow diagrams, assigned and integration branches,
GitHub access, PR monitoring, failing CI, handovers and independent review.
Demonstrate a path from a filed task to a verified PR and a separate review
using only operations available to Codex.

### 5. Make flows portable

Separate roles from host model defaults. Update schema, graph, CLI, docs
and tests together. Demonstrate that both platforms can interpret the same
plan, including legacy overrides and unavailable selections.

### 6. Update adoption and templates

Keep AGENTS.md canonical. Document plugin dependencies, preserve project
skills, identify conflicts and verify replacements on both platforms.
Exercise all five project shapes and retain a working contributor path for
people without the plugin.

### 7. Validate Codex Sentinel

Start with a controlled sequential plan. Interrupt and resume it, introduce
a failing check, require a correction after review and exercise an owner-only
decision. Then test two genuinely isolated parallel workers. Verify the
final PR remains with the owner. Document limitations and require evidence
of scheduling, isolation and recovery before claiming unattended support.

## Cross-platform acceptance test

Have Codex establish the goal, Claude file the spec and plan, Codex build the
first task and Claude build the second. Codex reviews independently, Claude
addresses the findings and Codex prepares the final PR for the owner. Repeat
with platforms reversed. Each fresh session must continue using repository
and GitHub records alone.

Compare with the existing experiment. Record elapsed time, available costs,
human interventions, failed or unnecessary handovers, findings during
independent review, defects missed until final review, lost decisions and
context spent coordinating. Distinguish unavailable measurements from zero.
