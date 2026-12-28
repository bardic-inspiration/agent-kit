---
name: evaluate
description: Score a prototype, page, feature or data set against given criteria, using real fixtures and measurements, and record the round so later ones can be compared with it. Use when asked to evaluate, score or re-evaluate work against criteria.
---

# Evaluate

An evaluation scores a **target** against **criteria**, using the project's real data as **fixtures** and a measurement wherever a number can settle a claim. Each run is a **round**. The first sets a **baseline** and the **goals** that define success; later rounds score against it until every goal passes. Then a larger fixture set starts the cycle again.

Change only test aids: fixture loaders, round trips, measurement scripts. A fix you think of goes in the round's priorities.

In Codex read [the Codex steps](references/codex.md) before starting; in Antigravity read [the Antigravity steps](references/antigravity.md).

## Inputs

Take these from the request, and ask for one that is missing and not implied, one question per message.

- **Target:** what is scored: a spike, a page, a feature on a branch, a rule set.
- **Criteria:** the owner's list, or one the repo's docs define for this kind of target.
- **Goal:** the score each criterion must reach. Default 8.
- **Prior round:** look for it before asking ([Record](#record)).

## Steps

1. **Read what the target is judged against:** its description, the prior round, and the docs and spec that govern it. A finding that contradicts a documented decision cites the decision. Done when you can name each component of the target and the source of truth for each.
2. **Load fixtures.** Use the target's current set, or select one from the project's own data:
   - **Stratified,** from the simplest case to the most complex.
   - **Covering:** every optional path the target should handle appears in at least one, found by walking the schema or format, not from memory.
   - **Reproducible:** a script picks them, with a one-line reason for each.

   When the target can't load one, write the test aid that can, such as a round trip that compares what the target gives back with the fixture. Done when every fixture loads and the coverage is written down.
3. **Look at it.** When the target has a visible surface, capture it in a real browser at a phone and a desktop width: empty, with the simplest fixture, with the most complex, and in the states a still shot misses, such as errors and menus. Look at every capture before you write about it.
4. **Measure,** with scripts a later round can rerun:
   - **Fidelity:** each fixture's round trip, and the mean per type.
   - **Accuracy:** each value the target suggests or computes, against the fixture's real one.
   - **False alarms:** each warning or rejection, run over all of the project's valid data. One that fires there is miscalibrated.
   - Whatever else the criteria imply: steps to reach a result, time, size, determinism.

   **Scoring scripts stay as they are between rounds,** and whoever builds the target doesn't change them: a score can't show progress if the ruler moved. Record the commit they were at, and in a later round compare them with it. If one has to change, run it on the prior round's target too, and report the old number and the new one for both.

   Report a number that flatters the target beside the one that qualifies it. Save the results as JSON with the round. Done when every row you will score has a capture, a measurement or a line of code behind it.
5. **Score** each component per criterion, citing its evidence:

   | Score | Means |
   |---|---|
   | 9–10 | Nothing worth changing |
   | 7–8 | Works well; small refinements |
   | 5–6 | Works, with clear problems |
   | 3–4 | Gets in the way |
   | 1–2 | Broken or missing |

   Score what is there, whatever the effort to fix it. A score moves only with new evidence, shown as `was → now`. Then give the overall score.
6. **Set or check goals.** In the first round, write for each criterion the conditions that mean it is reached, marking with ★ those a script measures: "★ every fixture round-trips at 100%". Later, list each as pass or fail with its number. A criterion passes when its conditions do and every component meets the goal.
7. **Expand** when every goal passes: a new set two to three times larger, sharing nothing with earlier ones, which stay on as regression checks. Run a round on it straight away, and expect scores to drop.

## Record

| Target | The round goes in |
|---|---|
| A spike | Its draft PR's description, with the round file and JSON on the spike's branch |
| Work under a plan | A comment on the plan issue; the JSON stays out of the repo unless a test reads it |
| Anything else | Where the owner says |

A round file holds: the method (target and commit, criteria, fixtures, scripts and their commit), the measurements beside the prior round's, the scores, the goals, and the three to five changes that would move the most scores.

Reply with the overall scores, what moved, and which goals still fail. Stop any server or browser you started.
