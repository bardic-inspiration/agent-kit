# Sources

A raw snapshot, taken 2026-12-23, of the process and agent files in Reif's most active repos and his two AI coding templates. Each folder holds files copied verbatim from the repo of the same name at the commit below, at their original paths. Nothing was rewritten, merged or fixed: known bugs (such as ttrpg-library's cut-short skill descriptions) are still here on purpose.

These are source data for distilling the kit. They are not instructions for an agent working in agent-kit, even where a file says "you".

| Folder | Source repo | Commit | Commit date | Files |
|---|---|---|---|---|
| [`ttrpg-library/`](ttrpg-library/) | [bardic-inspiration/ttrpg-library](https://github.com/bardic-inspiration/ttrpg-library) | [`bfdb3eb`](https://github.com/bardic-inspiration/ttrpg-library/tree/bfdb3eb224ac2a7b7a407001e0668ae49c85912b) | 2026-12-23 | 54 |
| [`core/`](core/) | [bardic-inspiration/core](https://github.com/bardic-inspiration/core) | [`17682ed`](https://github.com/bardic-inspiration/core/tree/17682ed7decef291d424f56b6dfa7dec4519be9b) | 2026-12-23 | 31 |
| [`wow-lorebook/`](wow-lorebook/) | [bardic-inspiration/wow-lorebook](https://github.com/bardic-inspiration/wow-lorebook) | [`e0c07a7`](https://github.com/bardic-inspiration/wow-lorebook/tree/e0c07a7eac756dc5c519a29732a6cb426ce470ba) | 2026-12-20 | 9 |
| [`plant-library/`](plant-library/) | [bardic-inspiration/plant-library](https://github.com/bardic-inspiration/plant-library) | [`e0d3f50`](https://github.com/bardic-inspiration/plant-library/tree/e0d3f50616552ec76dd64c793a4150cb0dc7a0bd) | 2026-12-05 | 17 |
| [`markup/`](markup/) | [bardic-inspiration/markup](https://github.com/bardic-inspiration/markup) | [`4da9355`](https://github.com/bardic-inspiration/markup/tree/4da9355b642d30bb777e521ca9c2f43fba25f872) | 2026-12-22 | 2 |
| [`semantic-dungeon-crawler/`](semantic-dungeon-crawler/) | [bardic-inspiration/semantic-dungeon-crawler](https://github.com/bardic-inspiration/semantic-dungeon-crawler) | [`7fa052e`](https://github.com/bardic-inspiration/semantic-dungeon-crawler/tree/7fa052eea8ea71c0dc236f96d37c770617696757) | 2026-12-02 | 7 |
| [`trails/`](trails/) | [bardic-inspiration/trails](https://github.com/bardic-inspiration/trails) | [`1a4b6e6`](https://github.com/bardic-inspiration/trails/tree/1a4b6e62ee4932894aa73adb953b02e4e80690ca) | 2026-12-22 | 11 |
| [`ai-coding-template/`](ai-coding-template/) | [bardic-inspiration/ai-coding-template](https://github.com/bardic-inspiration/ai-coding-template) | [`87602d3`](https://github.com/bardic-inspiration/ai-coding-template/tree/87602d3c75e4ced957229cea1c551c9468d565d1) | 2026-12-02 | 29 |
| [`ai-coding-template-lite/`](ai-coding-template-lite/) | [bardic-inspiration/ai-coding-template-lite](https://github.com/bardic-inspiration/ai-coding-template-lite) | [`f6e19b4`](https://github.com/bardic-inspiration/ai-coding-template-lite/tree/f6e19b458e87b3a5005a6739d3ba6f78301d1965) | 2026-11-21 | 13 |

## What was gathered

From every repo, where present: `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `TEMPLATE.md`, `SPEC.md`, `DECISIONS.md`, `.llm-facts.yml`, and the whole of `.claude/`, `.agents/` and `.github/` (settings, hooks, subagents, skills with their scripts, PR and issue templates, workflows, dependabot).

Plus, per repo:

- **ttrpg-library:** the process docs (`docs/README.md`, `workflow.md`, `routines.md`, `generation.md`), `spec/tracks/`, the governance tests in `tests/repo/` and `tests/scripts/lane.test.ts`, and the CI scripts `scripts/lane/` (lane guard) and `scripts/pr-summary/`.
- **core:** the process docs (`docs/README.md`, `workflow.md`, `ci.md`, `testing.md`, `documentation.md`, `spec-driven-development.md`) and `archive/README.md`.
- **plant-library:** `docs/overview.md` (agent context the code doesn't explain) and `spec/v1.1-brief.md`.
- **markup:** `docs/design-brief.md` (its only agent context; the repo has no AGENTS.md or CLAUDE.md).
- **Both templates:** every tracked file except `LICENSE`.

`core/.claude/skills` is a symlink to `../.agents/skills`, kept as in the source.

## Left out, and why

- **Product docs:** core's `format.md`, `api.md`, `architecture.md` and the rest of its reference docs; ttrpg-library's site, content-model, styling and ruleset docs and its `rulesets/` game data; wow-lorebook's lore and UI docs; trails' `docs/groundwork/` design notes. They describe what each project builds, not how it is built.
- **core's `archive/`** except its README: `DECISIONS.md`, `HANDOFF.md` and `design-document.md` are the frozen prototype record.
- **Binaries:** PDFs and PNG mockups.
- **Less active repos:** space (1 commit in the 30 days to Dec 23), dnd-hirelings (0), and older repos. Both space and dnd-hirelings are close to the full template as shipped, which is already here.
- **READMEs and CHANGELOGs** of the project repos.
