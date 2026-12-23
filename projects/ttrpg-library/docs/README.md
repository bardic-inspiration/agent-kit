# Docs

The index of `docs/` and the conventions every doc follows. The approach was
decided in #196. These docs describe what is built; design not yet built is in
the development tracks' specs, [`spec/tracks/`](../spec/tracks/README.md), and
in a version spec, `spec/v<version>/`, while one is open. What each release changed is in [`CHANGELOG.md`](../CHANGELOG.md); decisions
live in PR descriptions, and the [Principles](../AGENTS.md#principles) live in
[`AGENTS.md`](../AGENTS.md). Historical decisions through v1.3.0 are kept at
the `v1.3.0` tag, and the first spec, `SPEC.md`, is kept
at the `v1.0.0` tag.

## Index

| File | Covers | Read it when |
|---|---|---|
| [`../GUIDE.md`](../GUIDE.md) | A quick reference for people new to the site or the repo | Read it first, then the docs |
| [`architecture.md`](architecture.md) | What the library is, the pipeline, technology, repo layout, npm scripts, and the shared terms | Starting out, or looking for where something lives |
| [`content-model.md`](content-model.md) | Entries in every ruleset: envelope, IDs, meta, text, tables, images, refs, situational fields, SRD vs custom entries, validation | Writing or validating any entry, or changing what an entry is |
| [`rulesets.md`](rulesets.md) | The ruleset module, derived values, tokens, and how each type in [`ruleset.json`](../rulesets/dnd-5e-2024/ruleset.json) prints | Working on `rulesets/`, a type's schema, or a stat block's wording |
| [`generation.md`](generation.md) | Requests, labels, the run order, defaults, the `generate` and `revise` skills, guidelines, routine prompts, gap buckets, SRD import | Changing how routines or skills work |
| [`rulesets/dnd-5e-2024.md`](rulesets/dnd-5e-2024.md) | How each `dnd-5e-2024` type is derived and prints: creatures through classes, maps, and encounters | Working on a D&D type's schema, derivations, or wording |
| [`site.md`](site.md) | The type registry, index build, library root, pages and navigation, redirects, wording | Working on `site/`, `config/types.json`, or the index builder |
| [`site/shell.md`](site/shell.md) | The frame, breadcrumbs, page header | Working on the sidebar, top bar, or breadcrumb |
| [`site/landing.md`](site/landing.md) | Landing and source pages | Working on a ruleset's home or a source page |
| [`site/rules.md`](site/rules.md) | Rules pages, accordion pages | Working on the rules pages |
| [`site/search.md`](site/search.md) | Search, Recent Searches, hover previews | Working on search or previews |
| [`site/gallery.md`](site/gallery.md) | The Library page, key lines | Working on filters, the table, cards, or the preview pane |
| [`site/collection.md`](site/collection.md) | The Collection | Working on the drawer, print, or export actions |
| [`site/auth.md`](site/auth.md) | Accounts, profiles, and partitioned storage | Working on authentication, profile tiers, or user-scoped browser storage |
| [`site/reviews.md`](site/reviews.md) | The review store, its rules, and the rating formula | Working on ratings, reviews, or their seed |
| [`site/user-library.md`](site/user-library.md) | User entries, their slots and status, the user-library provider | Working on drafts, autosave, Your library, or submissions |
| [`site/detail.md`](site/detail.md) | The detail page | Working on an entry's page |
| [`site/templates.md`](site/templates.md) | Templates, parts, the difficulty calculator | Working on how an entry renders |
| [`site/create.md`](site/create.md) | The create page: drafts, opening entries, problems, form modules | Working on the create forms |
| [`site/components.md`](site/components.md) | The standard UI components, their layouts, the ones kept separate, and when to reuse, extend, or create one | Building or changing any UI in `site/src/components/` |
| [`styling.md`](styling.md) | The styling system, tokens, palette, visual direction, accessibility, refinement workflow | Changing how anything looks, or checking accessibility |
| [`export.md`](export.md) | Exporters, JSON, PNG, print, `config/export.json` | Working on exports or adding a translator |
| [`workflow.md`](workflow.md) | Lanes, CI, docs-only PRs, the link check, deploy, repo settings, review | Changing CI or lanes, or asking why a check failed |
| [`licensing.md`](licensing.md) | Licenses, SRD attribution, the blocklist, new rulesets | Adding content sources, art, or a ruleset |
| [`routines.md`](routines.md) | Routine prompts and run order | Setting up or changing a routine; a routine reads it on every run |
| [`SRD_CC_v5.2.pdf`](SRD_CC_v5.2.pdf) | The SRD 5.2 reference copy | Transcribing or checking an SRD entry |

## Conventions

### What goes where

Each rule is stated once, in the place its reader already looks:

- **`docs/`**: reference for what is built and live, written for developers
  and dev sessions.
- **Skills and guidelines**: rules that routines follow. A routine reads only
  these and `docs/`, never the specs.
- **The specs** ([`spec/tracks/`](../spec/tracks/README.md), and a version
  spec, `spec/v<version>/`, while one is open): design that isn't built yet.
- **Code, schemas, and data files**: the exact rules. A doc explains them and
  links to them; it doesn't restate them. A field's meaning goes in its
  schema's `description` keyword, not in a table in a doc.

### Kinds of doc

Reference and explanation only. A recurring task, such as adding a type or an
exporter, gets a short "Extending" section in its topic file. Tutorials wait
until the project has human newcomers.

### Topic files

- One subsystem per file, in this folder. A subsystem too large for one file
  splits into a subfolder named for it, one file per area that matches its
  code folders (`site/`, `rulesets/`).
- About 100–300 lines. Split a file when it serves two different readers, not
  when it gets long.
- Every topic file has the same sections, in this order:
  1. **Purpose**: what the subsystem is for.
  2. **Behavior**: how it works, and the guarantees it keeps.
  3. **Where the rules live**: links to the code, schemas, and data files.
  4. **Extending**: how to add to it, where that's a recurring task.
- Add each new file to the index above, with what it covers and when to read
  it.

### Headings and citations

- Headings are the citation targets. Keep them short, stable noun phrases.
- Cite a doc as `docs/<file>.md#<heading>`, using GitHub's anchor for the
  heading. No section numbers.
- Renaming a heading breaks its citations. Update them in the same PR. The
  link check ([workflow.md](workflow.md#link-check)) catches any that are
  missed.

### Decisions

Non-obvious calls go in the PR description (and stay in `main`'s squash commit
history). The [Principles](../AGENTS.md#principles) in [`AGENTS.md`](../AGENTS.md)
carry forward as the guide for weighing new designs; historical decisions
through v1.3.0 are kept at the `v1.3.0` tag.

### Keeping docs current

Update a doc only when a change makes it wrong, in the same PR, so `main` stays
accurate.
