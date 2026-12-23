---
name: evaluate
description: Score a prototype, page, or feature against given criteria, backed by fixtures and measurements; record the round as a baseline with checkable targets, and re-score later rounds against it. Use when asked to evaluate, score, or re-evaluate work against criteria, or when /evaluate is invoked. Audits of site page types that file `ui` issues use ui-review instead.
---

# Evaluate

An **evaluation** scores a **target** against **criteria**, using real
library entries as **fixtures** and measurements wherever a number can settle
a claim. Each run is a **round**. The first round records a **baseline** and
the **goals** that define success. Later rounds re-score against that baseline,
until every goal passes on the current fixture set. Then a larger set is
selected and the cycle starts again.

Sessions have no memory, so every round is written to the repo
([Record](#record)). The next round starts from that record, not from chat.

## Inputs

Take these from the request. If one is missing and the request doesn't imply
it, ask, one plain question per message.

- **Target:** what is scored. This can be a prototype (a `spike/` branch and
  its handoff, or a Claude artifact), pages of the built site, or a feature on
  a branch.
- **Criteria:** the request's own list. If the owner gives none, ask; offer
  the authoring set below for forms and editors, and ui-review's set for site
  pages.
- **Goal:** the score each criterion must reach. Default 8.
- **Prior round:** the record of the last round, if there is one. Find it
  before asking ([Record](#record)).

### The authoring set

| Criterion | Asks |
|---|---|
| Data | How well does it express its data, losing nothing? |
| Intuitive | Is it intuitive on desktop and on a phone? Scored as two numbers, desktop/phone. |
| Freedom | Does it give the author creative freedom? |
| Library | Is it positioned to use the library's data? |
| Looks | Does it look good? |

Each target also gets an overall score: the criteria taken together, plus
three holistic questions. Does it offer more than a typical tool of its kind?
Does it reflect Library 5e's look and feel? How could it be improved?

## Steps

### 1. Read what the target is judged against

Read the target's handoff (its `README.md`, or the PR or issue that describes
it), the prior round, and the docs and guidelines that govern its data and look:

- [`docs/content-model.md`](../../../docs/content-model.md) and the type
  schemas, for what the data is.
- The ruleset guidelines, for conventions and balance targets.
- [`docs/styling.md`](../../../docs/styling.md) and
  [`docs/site/components.md`](../../../docs/site/components.md), for the look.

A finding that contradicts a documented decision cites the decision instead of
treating it as an accident.

Done when you can name every component of the target and the source of truth
for each kind of data it handles.

### 2. Fixtures

Use the target's current fixture set. If it has none, select one:

- **Stratified.** Half SRD, half homebrew. Spread from the simplest entry to
  the most complex, using stats size as the measure of complexity.
- **Covering.** Every optional schema path the target is meant to handle
  appears in at least one fixture, where the library has such an entry. Find
  the paths by walking the schema and the library, not by memory.
- **Reasoned.** Each fixture gets a one-line reason (`"SRD · legendary,
  lair"`) in the set's pick file.
- **Reproducible.** A script copies the entries from `content/`, so a later
  round can rebuild the set exactly.

Load the fixtures into the target. If the target can't load an entry, add a
test aid that can: a loader, plus a **round trip** that compares what the
target writes back with the entry (values kept, lost, changed, added). On a
spike the aid lives in the prototype. In the site it is a test.

Done when every fixture loads, and the set's schema-path coverage is written
down.

### 3. Capture

See the target in a real browser at 390, 820, and 1440px: empty, with a
simple fixture, with the most complex fixture, and in the states a static shot
misses (menus, drawers, suggestions, errors). For a Claude artifact, use the
`artifact-emulator` skill. For the built site, use the serve-and-capture
script from ui-review's step 2. Look at every capture before writing about it.

Done when every component has been seen at a phone width and a desktop width,
with real data in it.

### 4. Measure

Back every claim a number can settle with that number, from a script that a
later round can rerun:

- **Fidelity:** each fixture's round trip, and the mean per type.
- **Structured share:** the share of each entry's content that the target
  edits through structured controls rather than free text. A high fidelity
  score from a bare text box is not support.
- **Suggestion accuracy:** each suggestion or estimate the target makes,
  checked against the fixture's real value (exact, and within one step).
- **False positives:** each warning or flag, run over the whole canonical
  corpus (every SRD entry of the type). A warning that fires on canonical
  content is miscalibrated.
- **Anything else the criteria imply:** interactions needed to reach a field,
  page heights, tap targets, load time.

Save the results as JSON with the round's record. That file is the baseline
the next round compares with.

Done when every row you will score has its evidence: a capture, a measurement,
or a line of code.

### 5. Score

Split the target into the components an author would name, and score each one
per criterion:

| Score | Means |
|---|---|
| 9–10 | Nothing worth changing |
| 7–8 | Works well; small refinements |
| 5–6 | Works, with clear problems |
| 3–4 | Gets in the way |
| 1–2 | Broken or missing |

- Every row cites its evidence: a fixture, a number, a capture.
- Score what is there, not the effort to fix it.
- Keep rounds comparable. An unchanged component with unchanged evidence keeps
  its score. A score moves only with new evidence, and the row says what
  changed.
- In a re-evaluation, show each score as `was → now`.

Then give the overall score and answer the holistic questions.

### 6. Goals

In the first round, or whenever the criteria change, define what reaching the
goal means for each criterion, as conditions a later round can check.
Measurable conditions (★) come from step 4's scripts; the rest are stated so a
reader can verify them against captures. For example: "★ every fixture
round-trips at 100%", "any part is reachable in 2 interactions at 390px".

A criterion passes only when its conditions pass and every component's score
for it meets the goal. In a re-evaluation, list each condition as pass or
fail, with its number.

If the owner asks for a plan, map the work to the criteria it moves, in phases
that each end with a round.

### 7. Expand the set

When every goal passes on the current set, select the next set:

- Larger: two to three times the size.
- Disjoint from earlier sets, so none of its entries has been seen before.
- Selected by the rules in step 2.

Earlier sets keep running as regression checks. Run a round on the new set
straight away. Expect scores to drop, and set the next goals from what the new
set reveals.

## Record

| Target | The round goes in |
|---|---|
| A prototype | `prototypes/<name>/evals/round-<n>.md`, with `round-<n>.json` (step 4's results), on the prototype's branch. Fixture sets go in `prototypes/<name>/fixtures/set-<k>/`. |
| Site work under a spec | A comment on the spec's parent issue, plus the results JSON from a script in the repo. A sub-issue that runs a round also puts the summary in its PR. |
| Anything else | Ask where the owner wants it. |

A round's file has these sections:

1. **Method:** the target and its commit or version, the criteria and their
   one-line definitions, the fixture set, the widths, and the scripts used.
2. **Measurements:** step 4's tables, compared with the prior round.
3. **Scores:** one table per target, `Component | criteria… | Evidence`, and
   the overall score with the holistic answers.
4. **Goals:** each condition as pass or fail, and whether the set is ready to
   expand.
5. **Top priorities:** the three to five changes that would move the most
   scores.

Share the round file with the owner (`SendUserFile`), and reply with the
overall scores, what moved since the last round, and which goals still fail.

## Rules

- **Evaluate, don't fix.** Change only test aids: fixture loaders, round
  trips, measurement scripts. A fix found along the way goes in the top
  priorities.
- **Evidence over impression.** Every score rests on something from this
  round that a reader can check.
- **Honest numbers.** Report a metric that flatters the target together with
  the one that qualifies it, such as fidelity with structured share.
- **Clean up.** Stop any server or browser you started.
