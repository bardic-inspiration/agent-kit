# CI

What CI does for this repo, whatever the language.
[`ci.yml`](../.github/workflows/ci.yml) runs the gate,
[`pr-title.yml`](../.github/workflows/pr-title.yml) guards the commit record,
[`release.yml`](../.github/workflows/release.yml) publishes releases to npm,
and [`dependabot.yml`](../.github/dependabot.yml) keeps the Actions they use
up to date.

## The gate is one command

`check` ([`AGENTS.md`](../AGENTS.md) "Commands") runs everything a change must
pass — lint, format check, typecheck, tests, build, whatever the stack has —
and never modifies files. You, agents, and CI all run the same command, so
there is one definition of green and nothing to keep in sync.

The stack defines `check` in its native task runner — an npm script, a
Makefile target, a `just` recipe — and prints each stage's name as it runs,
so a failure points at one stage. Adding a check means adding it to `check`,
not to the workflow.

## What CI must do

1. **Run on every PR and every push to `main`**, plus on manual dispatch.
2. **Run `check`, and nothing the local `check` doesn't.** No CI-only checks
   on code — the PR title check is about metadata, not code.
3. **Be the merge gate.** `gate` and `pr-title` are required status checks;
   red is never merged, and no test is skipped, disabled, or marked
   `continue-on-error` to get green.
4. **Take the docs-only fast path.** A Markdown-only diff skips setup and
   `check`, but the job still runs and reports green. It's detected inside
   the job rather than with GitHub's `paths-ignore`, because a workflow
   skipped by a path filter never reports, and a required check waits for it
   forever. If `check` includes doc checks (links, a doc that must match the
   code), or is fast anyway, delete the detection step and run `check` on
   every change.
5. **Be reproducible.** Pin the toolchain version, install from the lockfile,
   and keep tests deterministic ([`testing.md`](testing.md)).
6. **Use least privilege.** `permissions: contents: read`; the gate needs no
   secrets; PR-controlled text (titles, branch names) reaches a script only
   through `env`, never interpolated into it.
7. **Stay fast and bounded.** Every job has a timeout, superseded runs on the
   same branch are cancelled, and dependencies are cached. If the gate gets
   slow, parallelize inside `check` or split jobs — don't drop checks.

## PR title check

PRs land by squash merge, so a PR's title becomes a commit subject on `main`
([`workflow.md`](workflow.md) "Commits"). `pr-title.yml` fails a title that
isn't a Conventional Commits subject, ends with a period, or would make a
subject over 72 characters once GitHub appends ` (#N)`. GitHub's own
`Revert "…"` titles pass as they are. It re-runs when the title is edited, and
its type list mirrors `workflow.md` — change both together.

The same check **blocks spikes**: it fails any PR whose branch starts with
`spike/` or whose title starts with `spike:` ([`workflow.md`](workflow.md)
"Spikes"). The title marker exists because agent platforms often assign the
branch name. `gate` still runs on a spike, which is useful to see — but
`pr-title` is what keeps it from merging.

## Enforcing project rules

An invariant ([`architecture.md`](architecture.md) "Invariants") that a machine can check belongs in
`check` — as a lint rule or a test — not in reviewers' memories. Patterns that
have worked:

- A **boundary lint rule**: "the client never imports the engine," failing at
  the cheapest stage.
- A **doc-sync check**: a developer doc that maps the code is verified against
  it, so drift fails CI instead of waiting for an audit.
- A **forbidden-capability scan**: "no network calls," "no unseeded
  randomness in core logic."

Each names the invariant ID it enforces, so `grep INV-n` finds every check for
a rule ([`testing.md`](testing.md)).

[`scripts/check.ts`](../scripts/check.ts) also verifies that committed
generated artifacts match their sources without modifying files:

- **Generated validators:** [`src/validators.ts`](../src/validators.ts)
  must match what [`scripts/validators.ts`](../scripts/validators.ts) generates from
  [`src/schemas.ts`](../src/schemas.ts); run `npm run validators` and commit it
  after changing a schema.
- **Generated standard kit:** [`src/kit.ts`](../src/kit.ts) must match
  [`kit/patterns.yaml`](../kit/patterns.yaml); run `npm run kit` and commit it
  after changing the kit.
- **Recorded matches:** [`data/matches.jsonl`](../data/matches.jsonl) must
  match current play and contain no record with `overriddenRolls`; run
  `npm run sim` and commit it after an intended change in play.
- **Published package:** [`scripts/package-check.ts`](../scripts/package-check.ts)
  builds, packs (`npm pack`), and installs `@bardic-inspiration/core` into a
  temporary directory outside the repository without writing anything inside
  the repo; verifies the tarball contents; imports every entry point in plain
  `node` (no type stripping, no bundler) to play a shipped scenario and run
  `simulateInWorkers`; plays a shipped scenario through the `consume` example
  ([`scripts/consume.ts`](../scripts/consume.ts)), restoring and replaying it
  and matching the recorded log hash; bundles the installed main entry and `./kit` for the
  browser to confirm neither `new Function` nor `eval` appears (`INV-5`); and
  typechecks a downstream TypeScript consumer against the emitted declarations.
- **Worker bundle size:** [`scripts/check.ts`](../scripts/check.ts) builds the
  minified browser worker bundle from `src/index.ts` and fails if it exceeds
  500 kB minified or 120 kB gzip. Performance targets measured in time or
  memory are reported by `npm run bench` (and `npm run browser` where Chromium
  is installed), never gated.

## Release publishing

[`release.yml`](../.github/workflows/release.yml) runs when a GitHub release is
published (`on: release: types: [published]`), with `permissions: contents: read`
and `id-token: write` (no stored npm token):

1. [`scripts/release-check.ts`](../scripts/release-check.ts) refuses to publish
   when the release tag, `package.json` `version`, and top
   [`CHANGELOG.md`](../CHANGELOG.md) section do not name the same version.
2. Runs `npm run check`.
3. Builds the package (`npm run build`).
4. Publishes `@bardic-inspiration/core` publicly to npm with provenance
   (`npm publish --provenance --access public`) through npm trusted publishing.

## Headless Chromium

[`tests/browser.test.ts`](../tests/browser.test.ts) launches Playwright's
pinned Chromium by default (which CI installs and caches per Playwright
version). When that pinned build is absent — for example in a cloud container
whose preinstalled Chromium is older than the bumped Playwright package and
cannot reach `cdn.playwright.dev` — [`openBrowser`](../scripts/browser/harness.ts)
falls back to any preinstalled Playwright Chromium build in
`PLAYWRIGHT_BROWSERS_PATH`, `/opt/pw-browsers`, `/opt/ms-playwright`, or the
standard user cache. If a Playwright update is ever incompatible with the
preinstalled build, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to a compatible
Chromium binary or run `npx playwright install chromium` where network access
allows.

## Runtime matrix

If the project supports more than one runtime version, test each — typically
the current and previous long-term-support releases — with
`fail-fast: false`. A matrix renames the check (`gate (22)`), so update the
required checks to match.

## Changing CI

- A change to `.github/workflows/` or to `check` is a code change, never
  docs-only.
- **Weakening a check** — removing a stage, loosening a threshold, adding
  `continue-on-error`, excluding files — needs its own issue saying why. It
  never rides along in an unrelated PR.

## Not covered yet

Candidates for later modules: code and secret scanning, and coverage thresholds.
