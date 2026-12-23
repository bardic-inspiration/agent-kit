---
name: ui-review
description: Run a UI/UX audit of chosen page types on the built site, score each component from 1 to 10 against five criteria, and file one `ui` issue per page type with a table of scores, issues, and suggestions for the owner to direct. Use when asked to audit, review, grade, or critique the site's pages or components, or when /ui-review is invoked. An audit only files issues; it builds nothing.
---

# UI review

An audit of how the site's pages look and work, judged from the built site
in a real browser at the three widths UI screenshots show. Its output is issues the
owner answers with direction; nothing is built until they do.

## When to use this skill

- The owner asks for a UI or UX audit, review, or grading of one or more page
  types (rules pages, Library cards, creature, item, or spell pages, and so on).
- A version's UX revision needs evidence before its spec is written.

Not for checking one PR's change (that's its screenshots,
[UI screenshots](../../../docs/workflow.md#ui-screenshots)), and not a
replacement for the automated accessibility check (`npm run a11y`,
[Accessibility](../../../docs/styling.md#accessibility)).

## Inputs

Settle these before capturing anything. Take them from the request; if one is
missing and the request doesn't imply it, ask (one question at a time).

- **Page types:** each becomes one issue.
- **Criteria:** the request's own list, or the default five below.
- **Where the issues go:** by default, sub-issues of the open version's "Spec
  Considerations" issue ([`AGENTS.md`](../../../AGENTS.md) "Dev Queue"). Ask if
  the owner may want them elsewhere.

### Default criteria

| Criterion | Asks |
|---|---|
| Consistency | Does its UI style match the rest of the site? |
| Clarity | Is it easy to read, with a hierarchy that puts the facts a DM needs first, both when prepping and at the table? |
| Mobile/desktop | Is it as legible at 390px as at 1440px, and does it use the space each width gives? |
| Navigation | How easy is it to find things on the page and move to and from it? |
| Aesthetics | Does it look like a polished site in a fantasy sourcebook style ([Visual direction](../../../docs/styling.md#visual-direction))? |

## Procedure

### 1. Read the design it's judged against

Read [`docs/styling.md`](../../../docs/styling.md) ("Visual direction",
"Hierarchy and standards"), [`docs/site/components.md`](../../../docs/site/components.md)
(the standard components and the ones kept separate on purpose),
and the parts of [`docs/site.md`](../../../docs/site.md) that describe the
pages under review. A finding that contradicts a documented decision says so
and cites it, rather than reporting the decision as an accident.

Check open PRs for work already changing the pages. Leave what an open PR already redesigns out of scope, and name it
in the issue's Scope.

### 2. Build and capture

1. `npm run build` from an up-to-date `main`, and note the commit.
2. `npm run snapshots audit` for the standard set
   ([Refinement workflow](../../../docs/styling.md#refinement-workflow)).
3. Pick the pages each type needs, beyond the first entry that snapshots
   takes: a simple case, the stress cases (a creature with legendary actions
   and spellcasting, an item with charges and spells, a summon spell with an
   embedded stat block, a homebrew entry with lore), and for galleries each
   type's view (`?f.type=<ruleset>/<type>`). For rules pages, take every page,
   since their sections differ.
4. Capture those, plus the states a static shot misses (the mobile Filters
   panel and contents drawer open, a card hovered, a section a link lands on), with a
   scratch script in the git-ignored `snapshots/` folder that reuses the
   repo's server and browser:

   ```ts
   // snapshots/audit.ts — run with `npx tsx snapshots/audit.ts`
   import { serveSite } from '../scripts/serve/index.ts';
   import { launchChromium } from '../scripts/browser/index.ts';

   const server = await serveSite('site/dist');
   const browser = await launchChromium();
   for (const width of [390, 820, 1440]) {
     const page = await browser.newPage({ viewport: { width, height: 900 } });
     await page.goto(server.url + 'dnd-5e-2024/creature/lich/', { waitUntil: 'networkidle' });
     // Full pages can be tens of thousands of px tall: capture in viewport-sized
     // slices (clip.y += 1300) so each image stays readable.
     await page.screenshot({ path: `snapshots/audit/lich-${width}.png`, fullPage: true, clip: { x: 0, y: 0, width, height: 1300 } });
     await page.close();
   }
   await browser.close();
   await server.close();
   ```

5. Look at every capture before writing about it. Capture at a device scale
   factor of 1; the images are for the auditor, not for the issue.

### 3. Measure what a screenshot can't show

Back each claim a measurement can settle with one, using `page.evaluate` in
the same script:

- page heights (`document.documentElement.scrollHeight`) at 390 and 1440px;
- computed font sizes and colors of the elements a finding names;
- loaded font faces (`document.fonts`, status `loaded`), which catch a
  weight or style synthesized because its file isn't loaded;
- tap-target sizes (`getBoundingClientRect`) of controls on a phone;
- heading levels and their sizes (`h2`–`h4` per page), and whether tables
  exist where the text promises one.

Read the component's source (`site/src/components/`) when it explains a
behavior, such as whether a whole card is a link. Don't guess, and don't put a
claim in an issue unless you saw or measured it.

### 4. Score

Split each page type into five to nine components a reader would name
(page chrome and wayfinding, page header, stat block frame, core stats, link
lists, and so on). Give each component one score per criterion:

| Score | Means |
|---|---|
| 9–10 | Nothing worth changing |
| 7–8 | Works well; small refinements |
| 5–6 | Works, with clear problems |
| 3–4 | Gets in the reader's way |
| 1–2 | Broken or missing |

Score the component as it is, not the effort to fix it. Keep scores
comparable across issues: the same problem scores the same on every page
type. A problem seen on several page types is marked *(cross-cutting)* in
each issue's row, not filed once and cited.

Each row's **Issues** cell states what's wrong, with the page and the
evidence (a name, a size, a count). Its **Suggestions** cell proposes a fix
concrete enough to build. Where a fix would mean new data or a change to a
documented decision, say so in the cell. Where there's nothing to say, write
"—" rather than padding.

### 5. File the issues

One issue per page type, titled `UI/UX audit: <page type>`, labeled `ui`,
with these sections:

1. **Method:** the commit, the browser and widths, the criteria with their
   one-line definitions, what *(cross-cutting)* means, and that the issue is
   an audit awaiting direction.
2. **Scope:** the pages and entries checked, what's out of scope and why (an
   open PR), and page heights where length is a finding.
3. **Audit:** one table, `Component | Criterion | Score | Issues |
   Suggestions`, one row per criterion per component, components in reading
   order.
4. **Top priorities:** the three or four rows that matter most, each with its
   component, criterion, and score.

End the body with the footer the session's GitHub instructions require.
Attach each issue where the inputs say, with `sub_issue_write` (`add`), in
the order the page types were asked for.

### 6. Report

Reply with one row per issue: its link, page type, component count, and its
lowest scores. List the cross-cutting findings once. Then stop: the owner
answers on the issues, and each direction they give becomes its own dev issue
or spec amendment ([`AGENTS.md`](../../../AGENTS.md) "Rules").

## Rules

- **Audit only.** Change no code, docs, or content, and open no PR.
- **Evidence over impression.** Every row rests on a capture or a
  measurement from this run, at a stated width.
- **Respect the record.** A finding that disagrees with the
  [Principles](../../../AGENTS.md#principles) or the styling docs cites
  the principle or doc and argues for changing it.
- **Clean up.** Stop any server you started; leave captures in the
  git-ignored `snapshots/` folder.
