# AGENTS.md — Canonical Guide for AI Coding Agents

This is the **authoritative guide** for how work is done in this repository, by
agents or humans. If another doc disagrees with this one, this one wins —
except that [`docs/`](docs/README.md) is the source of truth for *what is
built* and [`SPEC.md`](SPEC.md) for *what to build*; this file is the source
of truth for *how to work* ([Docs and the spec](#docs-and-the-spec)).

Work is done by AI sessions that start with no memory of earlier ones.
Nothing carries over except what's in the repo and on GitHub — issues, PRs,
review threads, and the commit history — so every rule below exists to make
one session's work legible to the next.

## Purpose & scope

What the project is, and what it deliberately isn't, lives in one place:
[`docs/architecture.md`](docs/architecture.md) "Purpose & non-goals". Work bigger than one PR is
sequenced by open plan issues — issues labeled `plan`, with their tasks as
sub-issues ([`docs/spec-driven-development.md`](docs/spec-driven-development.md)
"Plans").

## How work happens

Two modes build; a spike explores. Every change reaches `main` the same way
— a PR, a green check, a human merge — whichever mode produced it. A spike
never reaches `main` at all ([`docs/workflow.md`](docs/workflow.md)
"Spikes").

| | Interactive session | Routine | Spike |
|---|---|---|---|
| Who's there | The user, in the loop | Nobody, until review | Usually the user |
| Where the task comes from | Chat, or an issue | An issue: handed to it, or the next in the queue | A question |
| Where the task is recorded | The PR description — file an issue only for work this session won't do | The issue | The findings, in a draft PR |
| When blocked | Ask the user | Say so on the issue or PR, and stop | Record it — a dead end is a finding |
| After opening the PR | Watch CI to green, and report | Watch CI to green | File the follow-ups, then close it unmerged |

The thread through all three: **the task is the prompt, the PR is the
response, review is the evaluation, and the squash commit on `main` is the
record** — for a spike, the closed PR's findings are the record.

## Hard rules

These hold for every change, whatever the task says. A change that breaks one
is wrong even if CI is green.

- **Red CI is never merged**, and tests are never skipped, disabled, or
  weakened to get green ([`docs/ci.md`](docs/ci.md)).
- **Don't silently invent behavior.** If the docs, the spec, or the task is
  ambiguous or looks wrong, resolve it in the spec rather than guessing in
  code.
- **Precedent isn't contract.** Before building on or repeating a limit, a
  default, or a workaround, check it against the code and find the decision
  behind it. If nobody decided it, it's an open question in `SPEC.md`, not a
  rule.
- **The project's invariants hold** —
  [`docs/architecture.md`](docs/architecture.md) "Invariants".
- **`main` is complete after every merge.** A PR that changes behavior
  updates `docs/` in the same PR, and deletes what it builds from the spec
  ([Docs and the spec](#docs-and-the-spec)).
- **One concern per PR**, and only what its task asks for
  ([`docs/workflow.md`](docs/workflow.md) "Scope").
- **A PR you open is yours until it's merged or closed** — watch its CI and
  fix what fails ([`docs/workflow.md`](docs/workflow.md) "Watching CI").
- **Spike code never merges.** A spike's output is its findings; the real
  work is rebuilt through the working loop.
- **The repo is the memory.** Decisions, follow-ups, and open questions go
  into the docs, the spec, issues, and PR descriptions — never only into a
  chat the next session can't see.
- **No version names outside the record.** Docs and code never say when
  something arrived; [`CHANGELOG.md`](CHANGELOG.md) does
  ([`docs/documentation.md`](docs/documentation.md) "Present tense; history
  lives in git").

## Repo layout

```
/
├── AGENTS.md          # this file — how to work
├── SPEC.md            # what to build: design not built yet
├── CHANGELOG.md       # what each release changed
├── CLAUDE.md          # Claude Code: imports this file, adds tool specifics
├── CONTRIBUTING.md    # setup for humans
├── src/               # core: compile/, runtime/, lib/, host/; index.ts is the entry
├── kit/               # the pattern kit, as data
├── rulesets/          # one directory per ruleset: ruleset, scenarios, maps, extensions, behaviors
├── scripts/           # play, sim, batch, stats, browser, and check.ts (part of the gate)
├── tests/             # vitest suites and test-only fixtures
├── data/              # recorded matches, checked by the gate
├── docs/              # what is built (index: docs/README.md), and the protocol docs (routing table below)
├── spec/              # the spec's area files
├── archive/           # frozen pre-process docs — background only, never edited
├── .agents/skills/    # shared project skills
├── .claude/           # Claude Code settings and hooks; skills/ links to .agents/skills/
└── .github/           # CI, Dependabot, issue & PR templates
```

Core itself (everything reachable from `src/index.ts` or `src/kit.ts`) never
imports Node or touches the file system; `src/node.ts`, `src/worker.ts`,
`src/load.ts`, and `scripts/` do that.

## Working loop

1. **Take one task.** Interactive: from chat, or an issue. Routine: the issue
   you were handed, or the next in the queue
   ([`docs/workflow.md`](docs/workflow.md) "The queue").
2. **Read before you write:** the task, the docs and spec sections it cites,
   and every doc it references. `git log` on the files you'll touch is context
   too — each commit on `main` is one whole PR, with its why in the body.
3. **Branch from `main`** ([`docs/workflow.md`](docs/workflow.md) "Branches").
4. **Test first.** A failing test, the minimal code to pass it, then refactor
   ([`docs/testing.md`](docs/testing.md)).
5. **Run `check`** (Commands, below). Green before every push.
6. **Open one PR.** Its title and description become the commit on `main`
   ([`docs/workflow.md`](docs/workflow.md) "Pull requests"). If it changes
   behavior, it updates `docs/` too, and deletes what it built from the
   spec.
7. **Watch it to green** — fix red CI and conflicts on the same branch, answer
   review. A human merges.

Changing only Markdown? Steps 4–5 don't apply
([`docs/workflow.md`](docs/workflow.md) "Docs-only changes"). Running a spike?
This loop doesn't apply at all ([`docs/workflow.md`](docs/workflow.md)
"Spikes").

### Protocol docs — read when

| Read | When |
|---|---|
| [`docs/README.md`](docs/README.md) | Finding the reference doc for what is built. |
| [`docs/spec-driven-development.md`](docs/spec-driven-development.md) | Reading, writing, or changing `SPEC.md`; building part of it; the docs or the spec are silent or wrong; a change is too big for one PR, so it needs a plan. |
| [`docs/workflow.md`](docs/workflow.md) | Anything Git or GitHub: taking or filing an issue, scope, branching, committing, opening or watching a PR, merging, releases, docs-only changes, spikes. |
| [`docs/testing.md`](docs/testing.md) | Writing tests. |
| [`docs/ci.md`](docs/ci.md) | Changing CI or `check`; CI fails in a way you don't understand. |
| [`docs/documentation.md`](docs/documentation.md) | Writing or editing any doc, naming files, auditing docs for drift. |
| [`docs/format.md`](docs/format.md) | Writing or changing a ruleset, behavior set, map, or scenario; changing the compiler or the log. |
| [`docs/api.md`](docs/api.md) | Changing an export, or how an engine drives a match. |
| [`docs/host.md`](docs/host.md) | Changing the space host contract. |
| [`docs/batches.md`](docs/batches.md) | Comparing matches in bulk: win rates, variants of a scenario, measures. |

## Commands

Node 22.6 or later (`.nvmrc`); TypeScript runs directly in development, with no
build step. The published npm package runs on Node 22 or later with plain `node`.

| Task | Command |
|---|---|
| Install | `npm install` |
| **Check — the gate** | `npm run check` |
| Build the published package (`dist/` and `schemas/`) | `npm run build` |
| Run one test file, or a few | `npx vitest run tests/<name>.test.ts` |
| Play a match and print its log | `npm run play -- <ruleset> <scenario> <seed>` |
| Regenerate the recorded matches | `npm run sim` |
| Print how they differ from `main`'s, as Markdown for a PR | `npm run sim:diff` |
| Play an experiment: a scenario and its variants over many seeds | `npm run batch -- <experiment.yaml>` |
| Summarize the matches a batch played | `npm run stats -- <rows.jsonl>` |
| Regenerate the standalone document validators | `npm run validators` |
| Regenerate `src/kit.ts` from `kit/patterns.yaml` | `npm run kit` |
| Benchmark compile time, decision latency, and peak heap in Node | `npm run bench` |
| Time core in a browser worker against Node | `npm run browser` |

`check` runs everything the gate requires — the typecheck, the generated
document validators and standard kit checks, every ruleset, behavior set, map,
and scenario compiled, loaded, and played, play compared with the recorded
matches, building, packing, and verifying the installed npm package in plain
`node` outside the repository, the minified browser worker bundle size budget,
and the tests — and never modifies files. CI runs
this one command ([`docs/ci.md`](docs/ci.md)), so green locally means green
in CI. One test plays matches in headless Chromium; cloud sessions ship a
preinstalled build that [`scripts/browser/harness.ts`](scripts/browser/harness.ts)
falls back to when Playwright's pinned build is absent (or set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), and elsewhere
`npx playwright install chromium` installs it once.

There is no linter or formatter yet; match the style of the code around you.

A change meant to alter how a match plays fails `check` until the recorded
matches are regenerated with `npm run sim` and committed with it
([`data/README.md`](data/README.md)).

## Docs and the spec

- **[`docs/`](docs/README.md) describes what is built** on `main`, in the
  present tense: the reference an engine, an author, or a session reads.
- **[`SPEC.md`](SPEC.md) and [`spec/`](spec/) hold the design that isn't
  built yet**, each section naming the plan issue that builds it. The two
  never overlap.
- **Building moves the design.** The PR that builds part of the spec
  describes it in `docs/` and deletes it from the spec, in the same PR. A PR
  that changes built behavior updates `docs/`.
- **At a release,** the docs describe everything the release built and the
  spec holds only what it didn't. The tag keeps both as they stood
  (`git show v1.0.0:SPEC.md`), and [`CHANGELOG.md`](CHANGELOG.md) records
  what changed.

The details: [`docs/spec-driven-development.md`](docs/spec-driven-development.md).

## Versioning

Core follows [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`.
Core's version is `version` in `package.json`, and it covers the host
contract and the exported API
([`docs/architecture.md`](docs/architecture.md) "Interfaces"). It is the
latest release's: only a release PR changes it.

| Bump | When | Marked in a PR by |
|---|---|---|
| Major | A breaking change: a host, an engine, or a document that worked must change. | `!` in the title, with `BREAKING CHANGE:` |
| Minor | Something added that breaks nothing. | Usually `feat` |
| Patch | Fixes alone, changing no contract. | Usually `fix` |

- **Write versions in full** — `v1.0.0`, not `v1` or `v1.1` — in docs,
  issues, and PRs.
- **Rulesets carry their own versions** under the same rules, bumped in the
  PR that changes the ruleset; the format has its own `format:` number.
  Neither moves with core's ([`docs/workflow.md`](docs/workflow.md)
  "Versioned surfaces").

## Releases

A release is a tagged point on `main`, made by a release PR titled
`release: v<version>`: it sets core's version, and writes the release's
section of [`CHANGELOG.md`](CHANGELOG.md) from the PRs merged since the last
tag. After it merges, the owner tags it and publishes the GitHub release, which
triggers the release workflow to run `check`, build, and publish
`@bardic-inspiration/core` to npm with provenance. Other PRs never edit the
changelog. The process: [`docs/workflow.md`](docs/workflow.md) "Releases".

## When in doubt

- **The spec is silent, ambiguous, or wrong** → don't guess. If proceeding
  means guessing at behavior or risking an invariant, stop: add an open
  question to `SPEC.md`, raise it (with the user, or on the issue), and
  resolve it by editing the spec before writing code that depends on it
  ([`docs/spec-driven-development.md`](docs/spec-driven-development.md)).
- **Adjacent work** — an edge case, a follow-on idea, tech debt — becomes its
  own issue, not a `TODO` and not part of this PR
  ([`docs/workflow.md`](docs/workflow.md) "Scope").
- **Doc drift you spot while working** → fix it in a separate docs-only PR,
  or file it ([`docs/documentation.md`](docs/documentation.md) "Doc audit").
