# Roadmap

The order the project's tracking issues are worked in, and where work found
along the way goes. It holds **no design** ([`SPEC.md`](../SPEC.md) holds the
design) and **no task lists** (each tracking issue holds its tasks as ordered
sub-issues). This file sits outside `docs/`, separate from protocol docs and
the present-tense spec.

## Order

The roadmap is a list of tracking issues. Each holds its tasks as ordered
native sub-issues ([`docs/spec-driven-development.md`](../docs/spec-driven-development.md)
"Plans", [`docs/workflow.md`](../docs/workflow.md) "The queue"), so the roadmap
is also the queue's order. Work goes in this order:

<!-- TEMPLATE: right-size this list to the tracking issues the project uses.
Delete any category you don't need, and list open tracking issues in build
order as you create them. -->

1. **Open plans**, in build order. Each plan is a GitHub issue labeled `plan`
   holding its goal, phases, exit criteria, and ordered task sub-issues.
   <!-- TEMPLATE: list open plan issues in order, e.g. `- #1 — Initial build`. -->
2. **Spot Fixes**, taking its turn only while no plan is open. A tracking issue
   titled `Spot Fixes` (or `<version> Spot Fixes`), created when needed and
   missing. It has no end of its own and stays open.
3. **Ongoing tracks**, in priority order. Each track is a long-lived tracking
   issue for work outside any single plan (for example, integrations or
   performance). Each has no end of its own and stays open.
   <!-- TEMPLATE: list ongoing track issues in priority order, or delete this
   item if the project has none. -->

**Outside the order:** future-version consideration issues and manual-check
backlogs (checks that need a human or a live service, such as repository
settings) sit outside the queue and are never picked from.

## Active queue

The active queue is the first open tracking issue in the order above: the first
open plan, or Spot Fixes when no plan is open. Placing a new issue and picking
the next task both start there, and ongoing tracks come after it. A plan closes
when its exit criteria hold and every sub-issue is closed; Spot Fixes and
ongoing tracks have no end of their own and stay open.

## Issues created along the way

An issue found while building (a gap, a follow-up, a bug) is filed and placed
under the active queue's tracking issue, before the first issue that depends on
it ([`docs/workflow.md`](../docs/workflow.md) "The queue"). It doesn't go in
this file: the roadmap lists tracking issues, never tasks. Work earmarked for
later goes in a future consideration issue or a new plan. The order changes by
a small PR that a human merges.
