# CLAUDE.md

[`AGENTS.md`](AGENTS.md) is the working guide for any agent, and holds the
rules every Claude session follows:

@AGENTS.md

What follows is specific to Claude Code.

## Branch names in cloud sessions

A cloud session is assigned a branch name (`claude/...`) that isn't a lane
prefix. It would land in the dev lane, but don't use it. Branch from `main`
with the lane's name instead: `dev/<short-description>` for development, or
the `gen/` or `revise/` name
[`docs/generation.md`](docs/generation.md#the-generate-skill) gives a routine. Push and open the PR from that branch. This instruction is the
explicit permission to push to a branch other than the assigned one. Never
push to the assigned branch at all: a session can't delete a remote branch.

## Watching PRs

After opening a dev PR, subscribe to its activity (`subscribe_pr_activity`)
and end the turn; fix CI failures, conflicts, and review comments as they
arrive. Unsubscribe once the PR is merged or closed. A routine may subscribe
to its content PR too, but the run-order sweep is what guarantees comments get
handled ([Revisions](docs/generation.md#revisions)).

Every subscribed event is a turn, so watch only what may need work:

- **Content PRs from an owner-started session** (an SRD batch, a link
  pass) aren't watched. The owner reviews and merges them, and says when the
  next step can start.
- **Once the owner turns on auto-merge**, unsubscribe; GitHub merges the PR
  when CI passes. Subscribe again only if asked to see it to green.
- **A green event needs no message.** Reply to the owner only when something
  is theirs to do or a task is finished.

Keep tool output small: filter test runs to their failures, read GitHub
items with field filters or `minimal_output`, and tail CI logs to the
failing lines. Send broad searches across many files to a `reader`
subagent, and long failing logs to `ci-triage`, so only their findings enter
the session's context ([`AGENTS.md`](AGENTS.md) "Dev workflow").

## Configuration and skills

- [`.claude/settings.json`](.claude/settings.json) pre-approves every npm
  script, with its arguments where it takes them, and read-only git, and
  blocks force-pushes and reading `.env` files.
  [`tests/repo/settings.test.ts`](tests/repo/settings.test.ts) checks the scripts
  against `package.json`, so a new script needs its rule.
- The force-push block denies a `git push` with `--force` (any
  `--force-...` variant too) or `-f` anywhere in its arguments, `-fu`
  included, and one with a `+<refspec>`. A rule's `*` matches any text,
  spaces included, and each command of a compound line is checked on its
  own. The patterns don't match other spellings, such as a combined flag
  with `f` after its first letter (`-uf`), an option before `push`
  (`git -C <dir> push -f`), `--mirror`, or a push run from a script or an
  alias. The block is a backstop: the rule against rewriting pushed
  history ([`AGENTS.md`](AGENTS.md) "Never") holds without it.
- [`.claude/agents/`](.claude/agents/) holds the subagents, each with its own
  `model`: `reader` (Haiku) for read-only sweeps, `ci-triage` (Sonnet) for
  failing logs. Reasoning, spec writing, and content stay on the main model.
  Content skills (`generate`, `revise`) don't delegate to a cheaper model.
- [`.claude/hooks/session-start.sh`](.claude/hooks/session-start.sh)
  installs dependencies when a cloud session starts.
- [`srd-import`](.claude/archive/srd-import/SKILL.md), the SRD import's
  session workflow, is archived in `.claude/archive/` for the record, since
  the import is done. An archived skill doesn't load.
- [`ask-me`](.claude/skills/ask-me/SKILL.md) interviews the user when a goal
  is still fuzzy. [`grill-me`](.claude/skills/grill-me/SKILL.md)
  stress-tests a plan before it's built.
- [`write-spec`](.claude/skills/write-spec/SKILL.md) turns a goal into a
  spec on a parent issue, divided into one-PR sub-issues ordered as a linear
  track or as lanes, ready for `next-subissue`.
- [`next-subissue`](.claude/skills/next-subissue/SKILL.md) implements the next
  open sub-issue of a parent issue, in its listed order, as a PR into the
  integration branch, and watches CI to green.
- [`sentinel`](.claude/skills/sentinel/SKILL.md) runs a parent issue end to
  end (`/sentinel #<issue> /next-subissue`): one worker per sub-issue, each PR
  merged into an integration branch after local checks, an Opus review, then
  the final PR to `main`.
- [`ui-review`](.claude/skills/ui-review/SKILL.md) audits page types on the
  built site, scores each component against five criteria, and files one
  `ui` issue per page type for the owner to direct
  ([Refinement workflow](docs/styling.md#refinement-workflow)).
- [`evaluate`](.claude/skills/evaluate/SKILL.md) scores a prototype, page,
  or feature against the owner's criteria, using real entries as fixtures
  and measurements. It records each round as a baseline with checkable goals,
  and moves to a larger fixture set once every goal passes.
