# Docs

The index of `docs/`. These docs describe what is built on `main`. Design not
yet built is in [`SPEC.md`](../SPEC.md); what each release changed is in
[`CHANGELOG.md`](../CHANGELOG.md); how to work is in
[`AGENTS.md`](../AGENTS.md).

## Reference

Start with [the game model](architecture.md#purpose--non-goals).
Follow [a hand of poker](decisions.md#a-hand-you-can-trace) from the
[driver request](api.md#drivers) to the recorded choice.
Moving from v1.1.1? Read the [migration guide](migration.md).

| File | Covers | Read it when |
|---|---|---|
| [`architecture.md`](architecture.md) | Purpose and non-goals, the invariants, the shared terms, the game model, the components, the versioned surfaces, and the quality bars | Starting out, or weighing whether a change belongs in core |
| [`matches.md`](matches.md) | Compiling, playing, hidden information, referees, the log, replay, forks, the ground, and what core does not do | Changing how a match runs, or asking why it ran as it did |
| [`format.md`](format.md) | How a ruleset, extension, behavior set, map, and scenario are written, and the log's entries | Writing or changing any document, the compiler, or the log |
| [`decisions.md`](decisions.md) | What agents are told, seats route decisions, drivers choose and behaviors score | Changing prompts, drivers, or behaviors |
| [`api.md`](api.md) | The published `@bardic-inspiration/core` package, its entry points and exports, and how an engine drives a match | Installing or embedding core, or changing an export |
| [`host.md`](host.md) | The space host contract: what an engine implements for a map's geometry | Writing a host, or changing the contract |
| [`batches.md`](batches.md) | Experiments: playing a scenario's variants over many seeds, and summarizing them | Comparing win rates, stat blocks, or behaviors |
| [`data/README.md`](../data/README.md) | The recorded matches, and what a record holds | Regenerating matches, or reading a record |

## Process

How work is done: [`AGENTS.md`](../AGENTS.md) "Protocol docs" routes to
[`spec-driven-development.md`](spec-driven-development.md),
[`workflow.md`](workflow.md), [`testing.md`](testing.md), [`ci.md`](ci.md),
and [`documentation.md`](documentation.md).
