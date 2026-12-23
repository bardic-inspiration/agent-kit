# Testing

Test-driven development is **required**: write a failing test before the code
that makes it pass. This is the stack-agnostic contract; the runner, the
layout, and the commands come from the stack ([`AGENTS.md`](../AGENTS.md)
"Commands").

With an agent writing the code, the failing test is the one claim of "done"
it can't talk its way past.

## Core workflow

- **Red → Green → Refactor**, per behavior, not per module. Write the smallest
  failing test that encodes one acceptance criterion, make it pass with
  minimal code, then refactor with the test as a safety net.
- **Acceptance criteria are the pre-written failing tests.** If a criterion
  can't become a test, it isn't specific enough — raise it on the issue.
- **Bug fixes ship with a regression test** that fails before the fix.

## Organization

- **Vitest**, in a `tests/` tree: `tests/<area>.test.ts`, one file per
  ruleset or area of core. Shared helpers are in `tests/helpers.ts`; test-only
  rulesets (such as the tick fixture) are in `tests/fixtures/`.
- The shipped rulesets under `rulesets/` are test data too. `npm run check`
  compiles every one, loads every map and scenario, plays every scenario, and
  compares play with the recorded matches in `data/` before the tests run
  ([`scripts/check.ts`](../scripts/check.ts)).
- A golden hash or a recorded match is never updated to hide a disclosure:
  regenerate one only for a change in play that was meant.
- Test names state the behavior: "returns an empty list when the input is
  empty", not "test_parse_2".
- Shared test data lives in one fixtures directory. For each surface, provide
  a **minimal**, a **typical**, and a **maxed-out** case.

## Deterministic, always

- No wall-clock time, unseeded randomness, live network, or dependence on
  test order. Inject a clock, seed the random source, stub the network.
- Rule tests that need specific die outcomes supply `{ rolls }` to `Match` or
  `fork` ([`api.md`](api.md) "Roll overrides") rather than searching for a seed.
- To check which intents, procedures, reactions, and branches a ruleset's tests
  exercise, pass a shared `createCoverage(registry)` tracker via `{ coverage }`
  to `Match`, `playMatch`, or `replay` and inspect `tracker.report().uncovered`
  ([`api.md`](api.md) "Rule coverage").
- A flaky test is a defect to fix, not a reason to re-run CI until it passes.

## Reconstruction

A match must be the same however it is rebuilt.
[`tests/reconstruct.ts`](../tests/reconstruct.ts) is a test-only helper;
core exports none of it. `reconstruct(registry, scenario, seed, options?)`
plays one match live, then restores it at decisions through a JSON round
trip, forks it at them with the original choices, and replays its log, and
throws at the first way that differs in the log, the state, every agent's
evidence, the outcome, the ends in order, what each decision offered, or the
rule error that stopped it. It is meant for any scenario, a shipped one
included: `options.pick` chooses, `limit` bounds a long match, and `points`
bounds how many decisions are rebuilt, so the cost stays small.
[`tests/reconstruction.test.ts`](../tests/reconstruction.test.ts) points it
at a showdown, a nested rescue, a failed check, and every shipped scenario.

## Paired runs

To check that a hidden fact stays hidden, play two matches that differ only
in that fact and compare what each decision gives its driver.
[`tests/experience.ts`](../tests/experience.ts) is the test-only helper;
core exports none of it.

- `captureDecision(match, behavior?)` copies the pending decision: every
  data field of the request, plus, for a behavior, its score for each option
  and its values for each ranged one. It changes nothing in the match, its
  log, or the seat's next draw.
- `firstDifference(left, right)` compares two lists of captured decisions
  and returns `null`, or the first `{ index, path, left, right }`: the
  zero-based decision, and the object keys and list indexes below it. The
  path is empty when one run has no such decision. Lists compare in order,
  and object keys in UTF-16 order whatever order they were written in.
- The request's functions, `explain()`, and the log are left out. Compare
  draws and refused submissions by making the same calls on a branch
  restored from each run's snapshot, so the runs themselves are untouched.
- Assert on the full log or state that the secret really differs. Otherwise
  two equal captures prove nothing.
- An option is permission to try, so an attempt that a secret defeats is
  still on offer and still costs what it costs. The control in
  [`tests/hidden.test.ts`](../tests/hidden.test.ts) guesses a hidden number:
  the offer, the scores, a refused index, the logged choice, and the charge
  are the same whatever the number is, and only the declared public answer
  differs. It tests the secret in the effects, never in a gate or a domain,
  which do not compile when they read one
  ([`decisions.md`](decisions.md) "Ask").
- Run both with the same rules, public setup, observer and behavior, and the
  same choices and seat draws up to the first difference the rules allow.
- Compare everything the observer is given, in order, from setup through the
  next decision after the same play: whether a prompt comes at all and whether
  the match ends; the reports and recall, with their keys, which are the
  identities the observer recognizes; the options, with their count, order,
  entity ids, and range minima, maxima and steps; the bundled behavior's
  scores and chosen values; and what a refused submission is told. A run's log,
  a gap in event numbers, an id allocation counter, a random stream position or
  a raw state hash is not what a player is given, and a player-facing error
  never carries more than the public index or bound.
- Before the rules reveal something, everything is equal. At the reveal, assert
  the exact permitted difference (a hit versus a miss). Where what was told
  stays equal, go on comparing through the next decision; where it differs,
  compare each continuation to its own expected evidence.
- Apply the pair to a closed game and to one with a referee alike: a referee's
  privileged view is never what a driver is given.
- Include a control in which the rules deliberately reveal the secret, and
  assert the pair catches it at the reveal and not before. A runtime that hides
  everything fails that case.

The pairs that ship:

| Test | What differs | What the observer is given |
|---|---|---|
| [`battleship.test.ts`](../tests/battleship.test.ts) | A ship under the square or none; one ship under it or another, sinking neither; a second hit that sinks a ship or strikes another | The same ordered targets, scores and refusals before the shot, and one `hit` field at it; nothing that tells the ships apart, through every later request. At the hit that sinks a ship, its squares, told to the shooter alone. Controls: a report naming the ship, a count that moves only on a hit. |
| [`spell-pair.test.ts`](../tests/spell-pair.test.ts) | A charm at a disguised dragon, or at a humanoid who saves | The same offer, slot spent, die rolled, report and next request; the log names the immunity and the save. |
| [`junkyard-pair.test.ts`](../tests/junkyard-pair.test.ts) | A rival machine's brain | Equal requests for the other seat; the brain's own seat is told it, which is the control. |
| [`stolen-sword.test.ts`](../tests/stolen-sword.test.ts) | Each row of the [six distinctions](architecture.md#fact-event-observation-memory-inference-choice) alone, and testimony gated on recall | What the guard is given changes only where its row says; two forks keep their own evidence. |
| [`familiar.test.ts`](../tests/familiar.test.ts) | A trap the familiar sees or none, and its route; a change of seat; two scouts' behaviors | The wizard's requests are equal until a warning; evidence moves with the familiar ([Who is behind a seat](decisions.md#who-is-behind-a-seat)). |
| [`recognition.test.ts`](../tests/recognition.test.ts) | One masked stranger or two | The same, until a report reuses a key. |
| [`public-kinds.test.ts`](../tests/public-kinds.test.ts) "ids that core assigns to a public entity" | A hidden creature made or not | The next public entity's id and place in its list are the same. |

## Tests that guard invariants

Every invariant in [`architecture.md`](architecture.md) "Invariants" that a machine can check has a
test or lint rule that fails when it breaks. Name the invariant's ID in it
(`INV-2`), so a failure points straight at the rule, and `grep INV-2` finds
everything that enforces it.

Lessons that carry across projects:

- **Reproducibility tests** compare two *independent* runs that share no state
  (a fresh process, or a reset module cache), and compare the **raw output
  bytes** — never a re-serialization of parsed objects, which can hide drift
  such as key order.
- **Boundary rules** (module A never imports module B) belong in lint, where
  they fail at the cheapest step.
- **Identity tests** ("these two entry points call the *same* function")
  assert the reference itself, not merely equal output.

## Evaluating the language

The rules language makes two predictions, and a third check makes sure a
person can follow the result:

1. **Composing.** As authors try unfamiliar genres, more of their mechanics
   should be expressed by what core already has.
2. **Authoring.** An AI author should need fewer corrections to get unseen
   rules right than with general-purpose tools.
3. **Reading.** A human reader should be able to say, from the declarations
   alone, who learns what and when.

These are evaluations, not tests. They are **not part of the release gate**:
`npm run check` does not run them, and a release does not wait on them
([`ci.md`](ci.md)). A round is recorded the way
[`evaluate`](../.agents/skills/evaluate/SKILL.md) says: fixtures, a script
for every number, a baseline file, and the next round compared with it. Use
that skill's "Record" section; this section says only what is specific to the
language.

Two rules hold for all three:

- **Compiling is not evidence of authoring success.** A ruleset that compiles
  and loads can still play wrongly. Only a passing behavioral test counts.
- **Report only what was measured.** A cell with no measurement says
  `not measured`, not an estimate.

### 1. Composing rules across genres

You need Node 22.6 or later, the repository installed (`npm install`), and
about an afternoon.

1. Pick the set of mechanics to sort: the rulesets under `rulesets/`, or
   unfamiliar rule text. Write down the commit you start from
   (`git rev-parse --short HEAD`).
2. Split each into **mechanics**: the entries of its `ruleset.yaml`. Count
   these kinds of entry: kinds, and each kind's fields, derived values and
   checks; relations; signals; reactions; reports; procedures; intents.
   Count what is written in the file and what compiles from it, so a kit
   pattern's output is counted once, under the pattern.
3. Sort every mechanic into exactly one bucket:

   | Bucket | A mechanic goes here when |
   |---|---|
   | **Declared** | The ruleset wrote it, in the declarations core already has. |
   | **Composed** | A kit pattern (`uses:`) produced it. |
   | **By hand** | The ruleset wrote it out, and it has the shape of a kit pattern's output, because the pattern could not serve. Name the pattern and why. |
   | **Core change** | The language could not say it, and core had to change first. Name the change (the PR) and the ruleset that needed it. |

   A mechanic that is game-specific runtime code is not a bucket: it breaks
   `INV-1` ([`architecture.md`](architecture.md) "Invariants"), so it is a
   failure, not a count.
4. Record one row per ruleset, and one for the set:

   | Ruleset @ version | Declared | Composed | By hand | Core change | Total |
   |---|---|---|---|---|---|
   | example@0.1.0 | 40 | 6 | 2 | 1 | 49 |

   (A row of invented numbers, to show the layout. The measured rows are
   below.)
5. Compare successive sets of similarly varied mechanics by the fraction
   expressed **without a new primitive**: everything except the core-change
   bucket. Report the fraction with the by-hand count beside it, because a
   mechanic written out by hand is a pattern that did not fit.
6. Save the counts as JSON from a script in the repo, with the date and
   commit, so the next round can rerun it.

#### Worked example: the five shipped rulesets

Counted by [`scripts/count-mechanics.ts`](../scripts/count-mechanics.ts) on
2026-12-22, for the ruleset versions in the table. Run it with
`node --experimental-strip-types --no-warnings scripts/count-mechanics.ts`.

How it counts:

- **Written** is the number of entries of the kinds in step 2 in the
  ruleset's own `ruleset.yaml` (parsed with `yaml`). Extensions, behavior
  sets, maps and scenarios are not counted.
- **Composed** is the compiled count (`loadProject`, standard kit, no
  extensions) minus the written count, for each kind of entry. A ruleset with
  no `uses:` composes 0, which the script's output shows for three of the five.
- **By hand** is a short list in the script: the written entries that spell
  out what a pattern emits, each named. It is a judgement from reading the
  files for the six patterns' shapes (`pool`, `budget`, `check`, `duration`,
  `slots`, `stacking`), not a computation. Someone else could judge a
  different entry to be a pattern's shape; the list is there to be disputed.
  Those entries are taken out of Declared.
- **Core change** cannot be counted from a ruleset's files. It is listed
  below by name, from the history, not counted.

| Ruleset @ version | Declared | Composed | By hand | Total |
|---|---|---|---|---|
| battleship@0.2.1 | 14 | 0 | 0 | 14 |
| checkers@0.4.0 | 15 | 0 | 0 | 15 |
| dnd-5e-2024-slice@0.6.2 | 141 | 29 | 0 | 170 |
| holdem@0.5.1 | 41 | 0 | 0 | 41 |
| junkyard@0.5.1 | 65 | 8 | 2 | 75 |
| **All five** | **276** | **37** | **2** | **315** |

What the table does and does not say:

- Two rulesets use the kit: the 5e slice (10 `uses:` entries, 29 composed
  mechanics) and the junkyard (2 entries, 8 composed: its `charge` pool and its
  `armor` stacking). The junkyard declares the pool's field again to make it
  public, so that field counts as declared.
- The junkyard writes its slots by hand (`mounts` and the check on it, 2). The
  `slots` pattern makes a relation, and an agent cannot read one
  ([`format.md`](format.md) "Patterns"). Of the 39 mechanics
  that have a pattern's shape (37 composed, 2 by hand), the patterns made 37.
  That is the whole case for or against the kit in this set, from two
  rulesets.
- One core change is named: public kinds, which Checkers needed (every piece
  is public, and an offer reads the board directly; #137). This round did not
  audit whether any other core change was driven by a ruleset, so the Core change bucket is
  not a complete count, and no fraction "without a new primitive" is claimed
  for this set.
- Declared dominates (276 of 315), but most of it was never a candidate for a
  pattern: intents, procedures and reports are written per game. The counts
  say how the five were written, not how much of an unseen game would be.
- The five are the baseline. The next round selects a larger, disjoint set
  of rulesets, counts it the same way, and compares.

### 2. An AI author on unseen rules

1. **Choose the cases.** Each is a short rule text for a mechanic or a game
   the author has not seen, such as one no shipped ruleset has. Write each
   case's **behavioral tests** from the rule text first, before choosing any
   example.
2. **Keep the tests independent of the examples.** The examples an author is
   given are shipped rulesets and scenarios that are not the case. The tests
   use other starting positions, other `{ rolls }` and other seeds
   ([Deterministic, always](#deterministic-always)), and at least one test
   per rule that no example exercises. Where what an observer learns matters,
   the tests are [paired runs](#paired-runs). Keep the test files outside
   the author's working copy and out of every message to it.
3. **Fix the conditions.** Per case, the same rule text, the same examples,
   the same time limit and the same number of feedback rounds for every
   arm. An arm is one tool: core, or a comparable general-purpose one. Start
   each author in a fresh session.
4. **Run.** The author submits. A harness runs the tests and replies with the
   failing test's name and message only. The repository has no harness yet:
   the first round writes one, a script that runs a case's tests against a
   submission and prints only that. The author may revise, until a test
   run passes or the feedback budget or time is spent.
5. **Count**, for each case and arm:

   | Count | Meaning |
   |---|---|
   | **First-pass success** | The first submission passes every behavioral test, before any feedback. |
   | **Corrections to pass** | Submissions made after feedback, up to the first that passes. Each counts 1, however much it changed. Note whether each followed a compile error or a failing test. |
   | **Unsolved** | The budget ended with a test still failing. |
   | **Wrong play that compiles** | A submission that compiled and loaded, and failed a test. Count these among the corrections and among the unsolved, so a reader sees how many were wrong while looking right. |

   | Case | Arm | First pass | Corrections | Unsolved | Compiled but wrong |
   |---|---|---|---|---|---|
   | example-case | core | no | 2 | no | 2 |

   (A row of invented numbers, to show the layout. No arm has been run.)
6. **Test outcomes and what each observer learns**: a case passes only if
   its tests on results *and* its paired tests on what each seat is given
   pass.
7. Report each count with its case count, and what a count of one case can
   say, which is little. Save the submissions, the test results and the
   counts. They are the baseline.

### 3. A human reader checking a result

1. Play a match and keep its log from the reader
   (`npm run play -- <ruleset> <scenario> <seed>` prints it). Give the reader
   the ruleset's declarations and the scenario, and from the log only the
   choices and the dice: the intent and parameters of each `intent` entry, and
   the values of each `roll` entry.
2. Ask, for each decision in turn: what the acting seat is offered, what each
   other seat is told, and what changes. The reader writes this down before
   seeing the trace.
3. Show the reader the log, the trace of that play. The same choices give
   the same log again through [`replay`](api.md#replay-and-forks).
4. Compare each prediction with the trace, decision by decision, and record a
   row for every difference:

   | Decision | Seat | Predicted | Trace | Kind |
   |---|---|---|---|---|
   | 3 | blue | offered `fire` at 36 squares | offered 35 squares | offer |

   (A row of invented values, to show the layout. No reader has been run.)
5. **Keep every disagreement, including when the final position matches.** A
   reader who reaches the right position by a wrong path has misread the
   rules, and the table is where that shows. Tally by kind (offer, report,
   state, end, roll use) and by who it was about.
6. Report the number of decisions compared and the number that agreed, with
   the disagreements listed in full, not a single score.

### Open experiments

The language experiments still open, in one place. Each says what a round
would settle. A round is recorded as above, and none of them gates a release.

| Experiment | What a round would settle |
|---|---|
| **Composing, next round.** Select a larger set of rulesets disjoint from the five, count it the way the worked example does, and compare ([above](#worked-example-the-five-shipped-rulesets)). | Whether the fraction expressed without a new primitive holds on unfamiliar genres; whether the kit's six patterns serve them or only the 5e slice; whether the junkyard's by-hand count (the `slots` pattern makes a relation, which an agent cannot read) is one case or a rule. |
| **Composing, the core-change bucket.** Audit every core change of the plan for the ruleset that needed it. The worked example names only public kinds. | Whether the bucket can be counted, and with it a fraction "without a new primitive", which the example does not claim. |
| **Authoring.** Run each arm on cases with independent tests ([2](#2-an-ai-author-on-unseen-rules)); no arm has been run. | Whether an AI author needs fewer corrections with core than with a general-purpose tool, and how often a ruleset compiles and still plays wrongly. |
| **Reading.** Run a reader through a trace ([3](#3-a-human-reader-checking-a-result)); no reader has been run. | Whether a person can say from the declarations alone who learns what and when, and which kinds of difference (offer, report, state, end, roll use) they miss. |
| **Legality that looks ahead.** Write flying kings, castling, en passant and a choice of promotion as format 4 documents; the open question is in [`SPEC.md`](../SPEC.md) "Open questions". | Whether the rules' existing expressions and effects reach them, or the language needs a shared, parametrized expression. |

## Checking by hand

If a change alters how a match plays, watch one — `npm run play -- <ruleset>
<scenario> <seed>` prints its event log ([`AGENTS.md`](../AGENTS.md)
"Commands") — and say in the PR's Testing section what you looked at. Passing
tests don't show that a match still plays sensibly.

## Quality bar to merge

- `check` is green, which means the full suite is. No skipped tests, unless
  marked with a reason in the code and justified in the PR.
- New behavior ships with its tests, in the same PR.
