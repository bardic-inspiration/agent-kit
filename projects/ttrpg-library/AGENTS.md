# AGENTS.md

How to work in this repo. [`docs/`](docs/README.md) is a short reference for how
the pieces fit. The code and tests are the source of truth for behavior.
Sessions start with no memory: anything that must outlive a session goes in
the code, a doc, or the PR description, never only in chat.

## Two modes

**Content** (`content/`, `assets/images/`): entries and art. Routines open these
on `gen/` and `revise/` branches through the `generate` and `revise` skills.
Hand-made entries go on `manual/` branches. Content PRs touch only content
paths and `ATTRIBUTION.md` (CI enforces this), and `npm run validate` passes
before every push. Routines never enable auto-merge or merge content PRs.

**Dev** (everything else): site, ruleset, scripts, CI, docs, skills. Work on a
`dev/<short-description>` branch.

## Dev workflow

1. Start from what the owner gave you: a prompt, a prototype, a spike branch, or
   an issue. An issue is optional.
2. Start every session on a fresh branch, unless the owner asks to continue
   one: run `git fetch origin main` and branch from `origin/main`, never from
   a local `main` or a branch left by an earlier session, which may be stale.
   A prototype (a Claude artifact or a `spike/` branch) is a
   reference, never merged: `spike/` branches fail CI by design. Port the slice
   into the real site on a `dev/` branch, reusing its components, tokens, and
   schema, and add tests.
3. Build it, with tests for new behavior and a failing test first for bug fixes.
4. Run `npm run check`, `npm test`, `npm run validate`, and `npm run build`.
   While iterating, run only the affected tests. A docs-only change (root
   Markdown other than `ATTRIBUTION.md`, `docs/` other than `docs/routines.md`,
   and the dev PR / Markdown issue templates) needs only `npm run links`; CI
   skips the full checks for it. Don't run `npm run a11y`: it runs only for the
   final review before a release.
5. Open a PR titled `<area>: <summary>` with a short description: what and why,
   any non-obvious calls you made, and anything that needs the owner's eye.
   Link an issue only if one exists.
6. When CI is green and nothing is flagged for the owner, merge `main` in if it
   has moved and squash-merge the PR. UI PRs self-merge too (`main` deploys only
   to `/next/`, where the owner reviews before tagging); show 390, 820, and
   1440px screenshots in chat only when a change is flagged for review or
   requested. Otherwise leave the PR open for review. Fix red CI and conflicts
   on the same branch.

Build UI from the standard components in `site/src/components/shared/`:
reuse one, extend it with a named layout, or create a general one only when
none does the job ([`docs/site/components.md`](docs/site/components.md#reuse-extend-or-create)).

Prefer small, complete changes. A session that grows too large hands off:
commit and push what passes, open a draft PR, and say what remains in its
description.

## Decide, don't ask

Decide by the [Principles](#principles) below and note non-obvious calls in the
PR description. Stop and ask only when the choice would:

- change the shape of stored data or entry ids,
- affect licensing, the SRD boundary, or the blocklist,
- remove or weaken a test or a check,
- or contradict something in `docs/`.

## Docs and decisions

- **`docs/`** says what things are and what they're used for. It is the
  contract. It never records a rename, a copy or styling choice, a preference,
  or a rule about a word. Update a doc only when a change makes it wrong.
- **Decisions live in PR descriptions** (and the squash commit history on
  `main`), not in a separate log. Historical decisions through v1.3.0 are kept
  at the `v1.3.0` tag.

## Principles

| | Principle | Meaning |
|---|---|---|
| P1 | Files are the database | One JSON file per entry, in the repo, reviewed as an ordinary diff. Static build and GitHub Actions; no runtime services. |
| P2 | Fail closed | Rules data is strict. An unknown or malformed value fails CI instead of being skipped, because a silent skip loses an entry with no signal. It applies to every field. |
| P3 | One source per fact | Each value, rule, or decision is held in one place. Derived values are computed, never stored. Shared logic is one helper used by every consumer. Copies drift. |
| P4 | Configuration over code | A new type, page size, exporter, theme, or filter is a data or file addition, not a code change. |
| P5 | SRD fidelity, custom originality | SRD entries keep SRD 5.2's rules and meaning; the site's house style may adapt their form (#273). Custom entries borrow no SRD entry name and no non-SRD intellectual property. |
| P6 | Templates own presentation | Entries hold content; templates hold wording, order, and typography. One streamlined rule beats per-entry formatting. The data models the gameplay meaning, not every printed variation. Exception: a type that allows directives holds component names in its text ([docs/content-model.md#directives](docs/content-model.md#directives)). |
| P7 | Automated dev, reviewed content | Dev PRs self-merge on green CI to `/next/`; the owner reviews content PRs and tags releases to production. Review needs no arithmetic. |
| P8 | Enforced, not by convention | Content-branch isolation, validation, tests, and links are checked by CI; `pr-summary` surfaces content changes on every PR that makes them. |
| P9 | Shareable later | A private tool now, but licensing, attribution, stable URLs, and an original look are right from day one. |
| P10 | Cheap, safe refinement | The UI is tuned through tokens and a style guide, with WCAG 2.2 AA checked before release. |
| P11 | Weight follows the selection | Pages load a lean index; full data is fetched only for what the reader picks. |
| P12 | A durable record | Sessions have no memory, so decisions live in the repo and PR descriptions, and every merge leaves `main` consistent. |

## Never

- Push to `main`, or rewrite pushed history (merge `main` in to catch up).
- Skip, disable, or weaken a test or check to get green.
- Write a value the ruleset derives. Write inputs, use tokens in prose, and use
  `adjust` only for a deliberate deviation.
- Change an entry's `id` or move its file.
- Reuse SRD names or proper nouns in custom entries, or write non-SRD rules text.
- Use shell syntax or Unix-only commands in npm scripts. The build runs on Linux
  and Windows.
- Name versions in code, comments, or test names.
- Add a test or check that enforces a copy, naming, or styling choice. Tests
  cover behavior and real invariants only.

## Content rules

- Generate and revise content only through the `generate` and `revise` skills,
  and follow them exactly.
- Routines take only `request`, `import`, and `revise` issues, and never enable
  auto-merge or merge content PRs.
- SRD entries are reproduced faithfully; custom entries follow the blocklist
  ([Blocklist](docs/licensing.md#blocklist)).
- Run `npm run validate` and the self-review in `docs/generation.md` before
  every push.
- Mark review replies with `<!-- routine:handled -->`.

## Commands

| Task | Command |
|---|---|
| Install | `npm ci` |
| Validate entries | `npm run validate` |
| Build index and site | `npm run build` |
| Types, `astro check`, Stylelint, links | `npm run check` |
| Link check only (docs-only PRs) | `npm run links` |
| Unit tests | `npm test` (one file: `npm test -- <path>`) |
| Accessibility on the built site (release review only) | `npm run a11y` |
| Run locally | `npm run dev` |
