---
name: evaluate
description: Score a prototype, ruleset, or feature against given criteria, backed by fixtures and measurements; record the round as a baseline with checkable goals, and re-score later rounds against it. Use when asked to evaluate, score, or re-evaluate work against criteria, or when /evaluate is invoked.
---

# Evaluate

An **evaluation** scores a **target** against **criteria**, using real
rulesets, scenarios, and recorded matches as **fixtures**, and measurements
wherever a number can settle a claim. Each run is a **round**. The first round
records a **baseline** and the **goals** that define success. Later rounds
re-score against that baseline, until every goal passes on the current fixture
set. Then a larger set is selected and the cycle starts again.

Sessions have no memory, so every round is written down
([Record](#record)). The next round starts from that record, not from chat.

## Inputs

Take these from the request. If one is missing and the request doesn't imply
it, ask, one plain question per message.

- **Target:** what is scored. This can be a spike (its branch and findings), a
  ruleset or behavior set, a host or engine integration, or a feature on a
  branch.
- **Criteria:** the request's own list. If the owner gives none, ask.
- **Goal:** the score each criterion must reach. Default 8.
- **Prior round:** the record of the last round, if there is one. Find it
  before asking ([Record](#record)).

## Steps

### 1. Read what the target is judged against

Read the target's description (its PR, issue, or spike findings), the prior
round, and the docs and spec that govern it:

- [`docs/architecture.md`](../../../docs/architecture.md) "Invariants", for
  what must hold.
- [`docs/format.md`](../../../docs/format.md), for rulesets, scenarios, and the
  log; [`docs/api.md`](../../../docs/api.md) and
  [`docs/host.md`](../../../docs/host.md), for the interfaces.
- The `SPEC.md` section the target builds, if any.

A finding that contradicts a documented decision cites the decision instead of
treating it as an accident.

Done when you can name every component of the target and the source of truth
for each.

### 2. Fixtures

Use the target's current fixture set. If it has none, select one from
`rulesets/` (rulesets, scenarios, maps) and `data/` (recorded matches):

- **Stratified.** Spread from the simplest scenario to the most complex.
- **Covering.** Every optional format path the target is meant to handle
  appears in at least one fixture, where the repo has one. Find the paths by
  walking the schemas and the rulesets, not by memory.
- **Reasoned.** Each fixture gets a one-line reason in the set's pick file.
- **Reproducible.** A script selects the fixtures from the repo, so a later
  round can rebuild the set exactly.

Load the fixtures into the target. If the target can't load one, add a test
aid that can, such as a loader or a round trip comparing what the target
produces with the fixture (kept, lost, changed, added). The aid lives with the
target, in the spike or in `tests/`.

Done when every fixture loads, and the set's coverage is written down.

### 3. Capture

If the target has a visible surface, see it in a real browser (Chromium is
preinstalled) at a phone and a desktop width, empty, with a simple fixture,
with the most complex one, and in the states a static shot misses (errors,
menus). Look at every capture before writing about it. Skip this step for a
target with no surface, and say so.

### 4. Measure

Back every claim a number can settle with that number, from a script a later
round can rerun:

- **Fidelity:** each fixture's round trip, and the mean per kind.
- **Determinism and parity:** whether the same seed yields the same log, and
  Node and browser agree, where the target claims it.
- **Accuracy:** each estimate or suggestion checked against the fixture's real
  value.
- **False positives:** each warning or rejection, run over every ruleset and
  scenario in the repo. One that fires on valid content is miscalibrated.
- **Anything else the criteria imply:** time, size, steps to reach a result.

Save the results as JSON with the round's record. That file is the baseline the
next round compares with.

Done when every row you will score has its evidence: a capture, a measurement,
or a line of code.

### 5. Score

Split the target into the components its author would name, and score each one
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

Then give the overall score: the criteria taken together.

### 6. Goals

In the first round, or whenever the criteria change, define what reaching the
goal means for each criterion, as conditions a later round can check.
Measurable conditions (★) come from step 4's scripts; the rest are stated so a
reader can verify them. For example: "★ every fixture round-trips at 100%".

A criterion passes only when its conditions pass and every component's score
for it meets the goal. In a re-evaluation, list each condition as pass or
fail, with its number.

If the owner asks for a plan, map the work to the criteria it moves, in phases
that each end with a round.

### 7. Expand the set

When every goal passes on the current set, select the next set:

- Larger: two to three times the size.
- Disjoint from earlier sets.
- Selected by the rules in step 2.

Earlier sets keep running as regression checks. Run a round on the new set
straight away. Expect scores to drop, and set the next goals from what the new
set reveals.

## Record

| Target | The round goes in |
|---|---|
| A spike | The spike's findings in its draft PR, with the round file and results JSON on the spike branch. A spike never merges, so file follow-ups as issues. |
| Work under a plan | A comment on the plan issue, plus the results JSON from a script in the repo. A sub-issue that runs a round also puts the summary in its PR. |
| Anything else | Ask where the owner wants it. |

A round's file has these sections:

1. **Method:** the target and its commit, the criteria and their one-line
   definitions, the fixture set, and the scripts used.
2. **Measurements:** step 4's tables, compared with the prior round.
3. **Scores:** one table per target, `Component | criteria… | Evidence`, and
   the overall score.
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
- **Evidence over impression.** Every score rests on something from this round
  that a reader can check.
- **Honest numbers.** Report a metric that flatters the target together with
  the one that qualifies it.
- **Clean up.** Stop any server or browser you started.
