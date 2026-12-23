# agent-kit

Shared skills and hooks for spec-driven agent work across bardic-inspiration projects. [PLAN.md](PLAN.md) says where the kit is going; today it holds one skill, `/kit:check`, and one hook, to prove that the kit reaches every kind of session.

## Install in Claude Code

**Cloud sessions, and your own machines signed in to the same account:** on claude.ai, open Customize > Plugins, choose Add > Add marketplace, enter `bardic-inspiration/agent-kit`, and add the `kit` plugin. Turn on "Sync automatically" for the marketplace. Sessions started after that load the kit; running ones keep what they started with.

**One machine only:**

```
claude plugin marketplace add bardic-inspiration/agent-kit
claude plugin install kit@agent-kit
```

A marketplace that a repo declares in `.claude/settings.json` is not added in cloud sessions, so use the claude.ai route there.

## Check it

Run `/kit:check` in any session. It reports the stamp of the copy that session loaded, whether the start hook ran, and whether that copy matches `main`.

## Rules for changes

- No top-level `bin/` folder: claude.ai refuses to install a plugin that has one. Scripts live inside the skill that uses them.
- No `version` in `plugin.json`: without one, a `claude plugin` install treats every commit as a new version, so nobody stays on an old copy because of a forgotten bump.
- Validate with `claude plugin validate .` before you push. It warns about the missing version; that is expected.
