# CLAUDE.md

Claude Code–specific notes. [`AGENTS.md`](AGENTS.md) is the canonical guide,
written to work with any agent; Claude Code loads only this file on its own,
so it imports the guide here:

@AGENTS.md

This file adds only what's specific to Claude Code.

## Watching PRs

After opening a PR, subscribe to its activity (`subscribe_pr_activity`) and
end the turn. CI results, review comments, and merge conflicts wake the
session; handle each one as [`docs/workflow.md`](docs/workflow.md) "Watching
CI" says. Unsubscribe once the PR is merged or closed. Don't subscribe to a
spike's draft PR — it's red by design.

Without that tool (a local session), check before handing back:
`gh pr checks <number> --watch`.

For a spike in a cloud session, where the branch name is assigned, the
`spike:` PR title is what marks it ([`docs/workflow.md`](docs/workflow.md)
"Spikes").

## Sub-issues

Attach a task issue to its tracking issue (the active queue in
[`spec/roadmap.md`](spec/roadmap.md#active-queue)) with `sub_issue_write`
(`add`), then move it into place with `reprioritize`
([`docs/workflow.md`](docs/workflow.md#the-queue)). Read progress and order
with `issue_read` (`get_sub_issues`), and find a task's parent with
`get_parent`.

## Orchestration

An orchestrator ([`docs/orchestration.md`](docs/orchestration.md)) edits no
files and never pushes. Each worker watches its own PR, as "Watching PRs"
says, and merges it when it is ready
([Ready to merge](docs/orchestration.md#ready-to-merge)); the orchestrator
doesn't subscribe to worker PRs, since a PR's events reach only one session.
The model and effort for each role in
[Roles](docs/orchestration.md#roles) are the standing instructions for
`create_session`.

## Configuration

| File | What it does |
|---|---|
| [`.claude/settings.json`](.claude/settings.json) | Pre-approves `check`, the test command, and read-only git, so sessions don't stop for permission. Blocks force-pushes and reading `.env` files — the common forms; the branch ruleset on GitHub is the real guard for `main`. |
| [`.claude/hooks/session-start.sh`](.claude/hooks/session-start.sh) | In cloud sessions, installs dependencies at startup so `check` can run. |

## Skills

Project skills live in [`.claude/skills/`](.claude/skills/).

| Skill | When |
|---|---|
| [`ask-me`](.claude/skills/ask-me/SKILL.md) | The goal or scope is still fuzzy — interview to form intent before any plan exists. |
| [`grill-me`](.claude/skills/grill-me/SKILL.md) | A plan exists — stress-test it for failure modes before building it. |
