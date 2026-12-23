# Workflow

## Purpose

How changes reach `main`: the two work lanes and guard rules, the CI checks,
deployment, releases, and repository settings. Day-to-day workflow is in
[`AGENTS.md`](../AGENTS.md).

## Behavior

### Work lanes

One repository holds two kinds of work. **Content** is entries and art, made by
routines or by hand. **Development** is everything that decides how content is
validated, generated, and shown.

| | Content lane | Dev lane |
|---|---|---|
| Purpose | Add, revise, or remove entries and art | Change rulesets, config, site, scripts, CI, skills, docs, specs |
| Paths it may change | `content/**`, `assets/images/**`, `ATTRIBUTION.md` | Anything (`pr-summary` surfaces content diffs) |
| Branch prefixes | `gen/`, `revise/` (routines), `manual/` (hand-made) | `dev/`, `dependabot/`, or any other non-content prefix |
| PR template | `content.md` | `dev.md` |
| PR title | `Add <n> <type> entries`, `Revise <ids>: <reason>` | `<area>: <summary>` (or `release: v<version>`) |
| Merge | Owner reviews and merges; routines never auto-merge | Self-merges on green CI unless flagged for review |

Merges are squashed with the PR title as the message, so `git log` on `main`
reads as two distinct streams.

**Routines work only the content lane.** They take only `request`, `import`,
and `revise` issues and push only `gen/` and `revise/` branches.

### Lane rules

The `guard` job (`scripts/lane/`) enforces two rules:

- `spike/` branches get no lane and fail CI, so a spike can't merge.
- A content-lane PR (`gen/`, `revise/`, `manual/`) fails if it changes any path
  outside `content/**`, `assets/images/**`, and `ATTRIBUTION.md` (for import
  credits, [Imports](generation.md#imports)).

Dev-lane PRs may change any path; when they change content or images,
`pr-summary` reports the changed entries in the job summary.

### CI checks

`validate.yml` runs on `pull_request` to `main` (`opened`, `synchronize`,
`reopened`, and `edited`, so retitling a PR `release:` reruns it with the full
build):

1. **`guard`** (every PR, no `npm ci`): runs `scripts/lane/cli.ts` (enforces
   the lane rules and classifies `lane`, `content-changed`, `docs-only`, and
   `originals-changed`) and `scripts/links/cli.ts` ([Link check](#link-check)).
2. **`checks`** (every non-docs-only PR, after `guard`): `npm ci`,
   `npm run validate`, `npm run check` and `npm test` (dev lane), and
   `npm run build` (`SITE_SAMPLE=1` except on `release:` PRs, which build the
   full site). Uploads `site/dist` as an artifact for 7 days. When
   `content-changed` is true, `scripts/pr-summary/` writes a summary of changed
   entries, derived creature numbers, validator warnings, and new back-links.
3. **`originals`** (dev lane when `tests/fixtures/originals/` or
   `tests/originals/` changed, after `guard`): `npm run test:originals`,
   `npm run build:originals`, uploads `site/dist-originals` for 7 days.
4. **`validate`** (`if: always()`, needs `guard`, `checks`, `originals`): the
   single required status check. Passes only if every required job succeeded and
   skipped jobs were legitimately skipped.

### Docs-only PRs

A PR is docs-only when every changed path is one no code, test, or build reads:
root `*.md` other than `ATTRIBUTION.md`, `docs/**` other than `docs/routines.md`,
Markdown issue templates, or `.github/PULL_REQUEST_TEMPLATE/dev.md`. It runs
only `guard` (lane rules + link check) and skips `checks`.

Paths read by tests (`docs/routines.md`, `ATTRIBUTION.md`, `spec/**`,
`.claude/skills/**`, guidelines, and the content PR template) are intentionally
excluded from `isDocsPath` in `scripts/lane/index.ts` so `npm test` runs on
them.

### UI screenshots

UI PRs self-merge on green CI and are reviewed on `/next/` before tagging. When
a UI change is flagged for owner review or screenshots are requested, post
screenshots at 390px, 820px, and 1440px in chat using `npm run build` and
`npm run snapshots <label>` ([Refinement workflow](styling.md#refinement-workflow)).
Screenshots aren't a CI check.

### Link check

`npm run links` (`scripts/links/`) scans tracked text files and fails on broken
`docs/<file>.md#<heading>` / `spec/...#<heading>` citations, broken relative
Markdown links, or section-number citations (`§N`). It runs in `guard` and in
`npm run check`.

### Deploy

`deploy.yml` publishes two builds in one GitHub Pages artifact on every push to
`main`, pushed `v*` tag, or `workflow_dispatch`:

| Site | Built from | Served at |
|---|---|---|
| **Production** | Latest release tag (`v*`, by version order) | `/` |
| **Next** | `main` | `/next/` |

Each build runs from its own checkout (`production/` and `preview/`): install,
validate, then `npm run build` for production and `npm run build:next`
(`SITE_BASE=/next/`, via `scripts/build-next/`) for the
next build. Next-build pages carry `<meta name="robots" content="noindex">` and
`site/src/components/shell/NextNotice.astro`, which links to the matching
production page via `fetchFresh` ([Fresh data](site.md#fresh-data)).

**Content waits for the release.** Content merged to `main` appears on `/next/`,
and on production only once a release tags it.

### Releases

A release is a tagged point (`v<MAJOR>.<MINOR>.<PATCH>`) on `main`; pushing the
tag deploys it to production ([Deploy](#deploy)).

- **A release PR** is a dev PR titled `release: v<version>`. It bumps
  `package.json` and the lockfile (`npm version <version> --no-git-tag-version`),
  adds a [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) section to
  [`CHANGELOG.md`](../CHANGELOG.md) from `git log <last-tag>..main`, and builds
  the full site in CI. Before merge, run `npm run a11y` against the built site
  ([Accessibility](styling.md#accessibility)) and fix what it reports.
- After merge, the owner tags the squash commit and publishes the GitHub
  release.

### Repository settings

Set by hand by the owner:

- **Branch protection on `main`:** require the `validate` check and up-to-date
  branches; require pull requests; block force-pushes and deletion; no required
  approvals (routines open PRs under the owner's identity).
- **Merge method:** squash only, with PR title as commit message; delete head
  branches after merge.
- **GitHub Pages:** source is GitHub Actions; the `github-pages` environment
  allows deployments from `main` and `v*` tags.
  The custom domain is `library5e.com`, verified in the owner's account Pages
  settings and set in the repository's Pages settings, with HTTPS enforced.
  Its DNS points the apex at GitHub Pages' A records and `www` at
  `bardic-inspiration.github.io`.

### Dependencies

Dependabot opens grouped, monthly npm and GitHub Actions updates on
`dependabot/` branches, checked through the dev lane.

### Review

CI enforces schemas, IDs/names, derived-value tokens, references, blocklist,
links, unit tests, and the site build. Human review covers balance, tone,
originality, SRD fidelity, formula adjustments (`adjust`, damage `bonus`), and
pre-release review on `/next/`.

## Where the rules live

- `.github/workflows/validate.yml`, `.github/workflows/deploy.yml`, `.github/dependabot.yml`.
- `scripts/lane/`, `scripts/links/`, `scripts/pr-summary/`.
- `.github/PULL_REQUEST_TEMPLATE/` and `.github/ISSUE_TEMPLATE/`.

## Extending

| To change | Touch |
|---|---|
| Which paths are docs-only | `isDocsPath` in `scripts/lane/index.ts`, with its test |
| A required check | The `validate` job's `needs` in `.github/workflows/validate.yml` |
