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

## Plans

A plan's tasks are native sub-issues: file each task issue, then attach it to
the plan with `sub_issue_write`, and read a plan's progress with
`issue_read` (`get_sub_issues`)
([`docs/spec-driven-development.md`](docs/spec-driven-development.md)
"Plans").

## Configuration

| File | What it does |
|---|---|
| [`.claude/settings.json`](.claude/settings.json) | Pre-approves `check`, the test command, and read-only git, so sessions don't stop for permission. Blocks force-pushes and reading `.env` files — the common forms; the branch ruleset on GitHub is the real guard for `main`. |
| [`.claude/hooks/session-start.sh`](.claude/hooks/session-start.sh) | In cloud sessions, installs dependencies at startup so `check` can run. |

## Skills

Project skills live in [`.agents/skills/`](.agents/skills/), where any agent
can use them. `.claude/skills` is a symlink to it, so that Claude Code loads
them; edit them only in `.agents/skills/`.

| Skill | When |
|---|---|
| [`ask-me`](.agents/skills/ask-me/SKILL.md) | The goal or scope is still fuzzy — interview to form intent before any plan exists. |
| [`grill-me`](.agents/skills/grill-me/SKILL.md) | A plan exists — stress-test it for failure modes before building it. |
| [`write-spec`](.agents/skills/write-spec/SKILL.md) | A goal is clear — write its design into the spec and file a plan with ordered, one-PR sub-issues, ready for `next-subissue`. |
| [`next-subissue`](.agents/skills/next-subissue/SKILL.md) | Build the next open task of a plan, in its listed order, as a PR into an integration branch, and watch it to green. |
| [`sentinel`](.agents/skills/sentinel/SKILL.md) | Run a whole plan unattended (`/sentinel #<plan> /next-subissue`): one worker per task, each PR merged into an integration branch after `check`, an Opus review, then the final PR to `main` for the owner. |
| [`review-build`](.agents/skills/review-build/SKILL.md) | A PR or integration branch is ready for review — run beside `/code-review` to catch unchecked claims, dropped behavior, stale docs, lost rules, and unsettled calls. |
| [`evaluate`](.agents/skills/evaluate/SKILL.md) | Score a spike, ruleset, or feature against criteria with fixtures and measurements, recording each round as a baseline with checkable goals. |
