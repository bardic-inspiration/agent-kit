# core — Specification

This specification describes the design to build. See [the reference](docs/README.md)
for what runs today and [spec-driven development](docs/spec-driven-development.md)
for how each implemented rule moves into the reference.

A ruleset is a program written as structured data. Its author describes
what can happen and what each participant can learn. The runtime applies
those rules and records the consequences. A driver decides what to try.
The same game must make sense with a human, an external strategy or the
bundled AI making those choices.

Start with the [architecture](docs/architecture.md) for the shared terms
and [invariants](docs/architecture.md#invariants). The work ahead is one
release, [v2.1.0](#v210--the-build-out), which builds on the game model the
reference describes and adds to it. Every example here is written in format 4.

| Read | For |
|---|---|
| [`spec/decisions.md`](spec/decisions.md) | v2.1.0: the bundled strategy's scoring, decay, prediction, profiles, selection, deterministic math, explanations and measures, and path distance. |
| [`spec/srd-ruleset.md`](spec/srd-ruleset.md) | v2.1.0: the SRD 5.2 ruleset's document hierarchy, modules, content, characters, monsters, coverage ledger and testing. |
| [`spec/decisions-brief.md`](spec/decisions-brief.md) | Decision directions after v2.1.0, not contract: lookahead, hidden-value inference, reflection, and cross-match memory. |

## Objectives

### v2.1.0 — the build-out

Plan: [#35](https://github.com/bardic-inspiration/core/issues/35).

v2.1.0 adds to the format, the behavior format, and the exported API, and
breaks nothing v2.0.0 settles: every document v2.0.0 accepts is accepted and
plays the same, and every engine, host, and log reader written for it works
unchanged. A change v2.1.0 turns out to need that would break one of these is
a major version of its own, not part of v2.1.0.

The scope includes [Modules](#modules), [Composed derived
values](#composed-derived-values), [The content level](#the-content-level),
[Fixture rulesets and kit patterns](#fixture-rulesets-and-kit-patterns), the
whole of [`spec/srd-ruleset.md`](spec/srd-ruleset.md), and the whole of
[`spec/decisions.md`](spec/decisions.md).

It is reached when:

- `dnd-5e-2024` models SRD 5.2 combat: every combat rule unit in its ledger
  is `modelled`, `stubbed`, `referee`, or `excluded` with a reason
  ([`spec/srd-ruleset.md`](spec/srd-ruleset.md) "Coverage");
- every fixture ruleset taken forward ships with agents, a behavior set,
  scenarios, and recorded matches;
- the 5e behavior set and at least one non-tactical ruleset's behavior set
  use considerations, memory with decay, and prediction, and the property
  tests of [`spec/decisions.md`](spec/decisions.md) "What scoring is held
  to" pass.

The SRD's completeness is `dnd-5e-2024`'s, measured by its ledger and
carried by its own `version`; core's quality bars do not depend on it.

### A design goal: genre-neutral vocabulary

No core concept, effect, type, or function is named for a genre or a single
game, and a mechanism enters core when at least two shipped rulesets of
different genres can use it. This is a goal each section is designed
toward, not an invariant: `INV-1` keeps binding the runtime, and a section
whose mechanism one genre motivates names, in its `Why:`, the other ruleset
that uses it.
Why: 5e is the largest ruleset shaping the format, and nothing else stops
its vocabulary from becoming core's.

### No browser in the gate

No release here makes `check` depend on a browser. Logs are the same in
every engine because core computes them from arithmetic ECMAScript defines
exactly ([`spec/decisions.md`](spec/decisions.md) "Deterministic math"), and
the performance targets are measured and reported, never gated on time
([`docs/architecture.md`](docs/architecture.md) "Quality bars").
Why: a gate that needs a configured browser fails for reasons unrelated to
the change, and a gate on wall-clock time fails at random.

## Modules

Release: v2.1.0. Plan: #35.

A ruleset may be split across **modules** that compile together into one base
`Registry`.
Why: a ruleset the size of the SRD can't be read, tested, or changed a part
at a time in one file. Pathfinder 2e among the fixtures, and any large card
game with variant rule sets, are the same shape.

- **Modules vs. extensions:** Modules are internal parts of one base ruleset
  with a declared dependency graph; together they form the base and declare
  its `open` list. Extensions are external overlays constrained by `open`.
- **Manifest and module documents:**
  ```yaml
  # ruleset.yaml
  format: 4
  ruleset: { id: dnd-5e-2024, version: 0.1.0, title: D&D 5e (SRD 5.2) }
  modules: [core, equipment, combat, magic, characters, fighter, monsters]
  open: [...]
  ```
  ```yaml
  # modules/fighter.yaml
  format: 4
  module: { id: fighter, title: Fighter }
  ruleset: { id: dnd-5e-2024, version: 0.1.0 }
  requires: [core, combat, characters]
  ```
- `compile({ kit?, base, modules?, extensions? })` accepts `modules?: unknown[]`
  as plain parsed documents (`INV-5`).
- Refused at compile time (`INV-2`):
  - a module listed in `base.modules` missing from `modules`, an unlisted
    module, a duplicate module id, or a `ruleset.id`/`version` mismatch;
  - a `requires` id not listed in `base.modules`, or a circular `requires`
    graph (reported with the cycle path);
  - **undeclared reach:** any reference inside module `M` (in types,
    expressions, effects, reports, relations, `uses`, `menus`, or `reactions`) to a
    declaration owned by a module not directly listed in `M.requires` — a
    module reachable only through another's `requires` counts as undeclared;
  - overwriting a field, derived value, derived source, procedure, intent,
    report, global, or table declared by another module. Modules compose additively:
    adding fields, derived values, or checks to a required kind, adding
    sources to a composed derived value ([Composed derived
    values](#composed-derived-values)), appending enum values or menu
    entries, and attaching reactions to required signals;
  - `space` or `flow` declared by more than one document.
  Why: direct dependencies prevent hidden coupling between peer modules (such
  as two classes) and make each module readable from its own `requires` list.
- **Module order.** The topological order of `requires`, ties broken by
  `base.modules` order. Within the base ruleset it orders the reactions to one
  signal ([Signal returns](docs/format.md#signal-returns)) and the sources of a
  composed derived value (`INV-3`).

## Composed derived values

Release: v2.1.0. Plan: #35.

A derived value may be composed from named sources that other modules, and
extensions where the base leaves it `open`, add to.

```yaml
# modules/equipment.yaml
kinds:
  creature:
    derived:
      ac:
        type: int
        combine: max
        sources:
          worn: "10 + self.armorBonus + self.dexToAc"

# modules/monk.yaml (requires equipment)
kinds:
  creature:
    derived:
      ac:
        sources:
          unarmoredDefense: "self.levels['monk'] > 0 && !self.armored && !self.shielded ? 10 + self.mod['dex'] + self.mod['wis'] : 0"
```

- A composed derived value declares `combine` and `sources` (name to
  expression) in place of `value`. `combine` is `sum`, `max`, or `min` for
  `int` and `number`, and `any` or `all` for `bool`. Each source type-checks
  as the derived value's type.
- The value is `combine` over every source's value, taken in order: the
  owning module's sources, then each other module's in module order, then
  each extension's in the order given to `compile`; within one document, in
  declaration order. (`sum` of `number` values adds in that order.)
- Refused at compile time (`INV-2`): a composed derived value with no source
  in its owning document; another document changing its `type` or `combine`,
  giving it a `value`, or redeclaring a source name; an extension adding a
  source to a derived value the base's `open` does not list.
- In an engine's filtered views, a composed derived value is hidden from a
  viewer whenever any source reads something hidden from it, as any derived
  value is ([`docs/matches.md`](docs/matches.md) "Hidden information"). A
  deciding agent learns the value only through a
  [report](docs/format.md#reports).
- Why: a class feature that changes how a number is worked out (Unarmored
  Defense, a species' natural armor, Mage Armor) otherwise has to overwrite a
  derived value another module owns, which [Modules](#modules) refuses. A
  card game's hand value built from bonuses that different rules grant is
  the same shape.

## The content level

Release: v2.1.0. Plan: #35.

Content is a document level between extensions and scenarios, holding reusable
instances of declared kinds (stat blocks, spells, weapons, items, cards).
Why: 5e's stat blocks and spells are the largest case; a standard deck's
cards, defined once and dealt in every card-game scenario, are the second.

### Kind content mode

- A `kind` may declare `content: template | shared` (default `template`):
  - `template`: copied into a fresh instance per scenario placement, with its
    own id and mutable state.
  - `shared`: instantiated at most once per match as a shared read-only
    reference (such as a spell definition). The compiler refuses any `set`
    write to a field of, or `destroy` of, a `shared` kind (`INV-2`).
  Why: compile-time immutability guarantees entities sharing a reference cannot
  corrupt each other during play.

### Content documents

```yaml
format: 4
content: { id: srd-core-monsters, version: 0.1.0, title: SRD 5.2 Monsters }
ruleset: { id: dnd-5e-2024, version: 0.1.0 }
extensions: []
entries:
  worg:
    kind: creature
    fields: { name: Worg, size: large, cr: "1/2", ac: 13, hitDice: 4, speed: 50, ability: { ... } }
    links:
      - { rel: wields, to: bite }
  bite:
    kind: weapon
    fields: { name: Bite, ability: str, dice: 1, die: 8, damageType: piercing, exposes: true }
```

- `loadContent(registry: Registry, docs: unknown[]): ContentLibrary` is
  exported from `src/index.ts`.
- Validates `format: 4`, a `content.version`, ruleset id/version
  (`versionSatisfies`), loaded extensions, unique entry ids across `docs`,
  declared kinds and relations, and the type of every provided field.
- `shared` entries must supply all required fields and pass all `kind.checks`
  in `loadContent`. `template` entries may omit scenario-supplied required
  fields (such as `seat`, `side`, `pos`); provided fields are type-checked in
  `loadContent`, and full `kind.checks` run when placed in a scenario.
- Content documents never declare kinds, fields, rules, or behaviors (`INV-2`).

### Scenarios placing content and character slots

```yaml
entities:
  - { id: worg1, from: worg, fields: { seat: wild, side: monsters, pos: [2, 6] } }
  - { id: worg2, from: worg, fields: { seat: wild, side: monsters, pos: [4, 6] } }
slots:
  hero1:
    kind: creature
    fields: { seat: party, side: adventurers, pos: start }
```

- `loadScenario(registry, doc, { maps?, content?, characters?, host? })`:
  - an `entities` entry may give `from: <contentId>` (inheriting `kind` from
    the content entry), merging its `fields` over the template's;
  - a placed template's `links` are instantiated: a link to a `shared` entry
    targets that entry, and a link to a `template` entry targets a fresh
    clone with id `<placementId>/<entryId>`, one per placement;
  - every `shared` entry a placement reaches, directly or through links, is
    created once, with its content id as its entity id, before the
    scenario's own entities, in the order of the content documents and their
    entries. A scenario entity id equal to a created shared entry's id is a
    `CompileError`;
  - `slots` declares named character places filled by
    `options.characters[slotName]` (an `ExportDoc`), with the slot's `fields`
    overriding the export's carried values. Missing a declared slot or passing
    an unknown slot id is a `CompileError` (`INV-2`).

### Entity export and choice-replay import

- A scenario may declare `build: true`: a match on it builds what it
  exports, and its decisions are replayed on import.
- A field may declare `carry: true`: play state that travels with an export
  without being rebuilt (hit points, spent slots, experience).
- `exportEntities(match: Match, ids: string[]): ExportDoc` is exported from
  `src/index.ts`. The `ExportDoc` is
  `{ format: 4, export: { ruleset, extensions }, entities, links, build: { steps } }`:
  - `entities`: every field of every entity in `ids`;
  - `links`: every link whose endpoints are both in `ids` or target a
    `shared` content entry; links to other entities are dropped, and an
    exported entity with a required `ref` field pointing outside `ids` and
    not `shared` throws `RuleError`;
  - `build.steps`: the steps of every export imported into this match, in
    order, followed by this match when its scenario declares `build: true`.
    A step is `{ scenario, log }`: the scenario document and the match's
    complete log.
- On import in `loadScenario`:
  1. checks `format: 4`, `versionSatisfies(registry.version, export.ruleset.version)`,
     and that every extension named by the export is loaded;
  2. replays every step in order through `registry` with `replay`, which
     checks each step log's metadata, `scenarioHash` included; a step's slots
     are filled by what the steps before it built. A step the rules refuse
     rejects the import with `CompileError` naming the step and entry
     (`INV-2`);
  3. for each exported entity the steps built: requires every field not
     marked `carry` to equal the replayed value, else `CompileError`, then
     overlays the exported `carry` fields;
  4. takes each exported entity no step built (an item picked up in play) as
     data;
  5. applies the slot's override fields, verifies every `kind.checks`,
     refuses any dangling link, and emits the resulting `create` and `link`
     writes into `scenario.setup`, so the match's log stands alone (`INV-4`).
- Why: a kind's checks alone cannot tell every character the intents could
  not have built, because legality depends on the order of choices. Only
  building is replayed, so an import costs as much as a character's build,
  not its whole campaign; what play changed travels as `carry` fields, held
  only by `kind.checks`. A ruleset fix that makes an old build illegal
  refuses that character's import, naming the step.

## Fixture rulesets and kit patterns

Release: v2.1.0. Plan: #35.

- Every fixture ruleset added (seven-card stud, Spades, gin rummy, optionally
  blackjack, chess, international or Brazilian draughts, Pathfinder 2e
  Remaster) declares agents from the start and ships with behavior sets,
  scenarios, and recorded matches played by `check`. Each opens with a spike
  recording what the format could not express; a gap is specified here
  before the rules that need it.
- **Kit pattern promotion:** Any mechanic shared by two or more shipped
  rulesets (such as a betting round, a standard deck, or trick-taking) is
  extracted into [`kit/patterns.yaml`](kit/patterns.yaml) rather than copied.
- **Prior art as test data, never code (`INV-1`):** Chess validates legal-move
  enumeration against published perft counts via match forks, loads FEN
  positions as scenarios, and replays PGN archives as recorded decisions.
- Out of reach in this spec: Hearts and every game that needs simultaneous
  or asynchronous turns.

## Point spaces

Release: not yet assigned. It builds on format 4 and the geometry-only host,
and adds to them, so it fits a minor version.

A space need not have coordinates. With `grid: points` a map is a counted set
of cells, and how far apart two cells are is the engine's to say. It is the
space for an environment whose geometry is not a grid: passages of text laid
out by meaning, the nodes of a network. Everything a square grid's space has
that does not come from the grid works the same: `layers`, `mutable`,
`blocksMove`, `checks`, `places`, a standard `map`, map documents, and a
scenario's `map` or inline `space`.

Why: an engine with such an environment otherwise presents it as a grid `n`
wide and 1 high and answers the grid's host contract with something else. A
separate concept beside maps would repeat layers, the ground, and the map
document for the sake of one difference, the address of a cell.

### The format

```yaml
space:
  grid: points
  nearest: 8                    # how many cells `neighbors` gives
  size: { min: 5, max: 5000 }   # how many cells a map may have; either end optional
  layers:
    source: { type: int, default: 0 }
    dealt: { type: bool, default: false, mutable: true }
  blocksMove: "cell.dealt"
```

```yaml
format: 4
map: { id: shelf }
ruleset: { id: hand, version: 0.1.0 }
count: 3060
cells:
  - { at: 0, source: 2 }
places:
  start: { at: 12 }
```

- A cell is one index, from 0 to `count - 1`. In an expression it is
  `cell(i)`, and `c.index` is its index; two cells compare with `==`. In
  plain data (state, the log, a host call) it is `{ index }`. A scenario
  gives a `cell` field as an index or as the name of a place.
- `space.count` is the number of cells.
- A place is one cell, `{ at: index }`.
- A `ground` entry's `at`, and a referee's, is the index.
- Refused at compile time in a point space (`INV-2`): `adjacency`, `corners`,
  `unit`, `increment`, `width`, `height`, `vertical`, and `blocksSight` in `space`;
  `cell(x, y)`, `.x`, `.y`, `.offset`, `.mid`, `lineOfSight`, `space.width`,
  `space.height`, and `space.unit` in an expression; `neighbors` when the
  space declares no `nearest`. In a square grid, `cell(i)`, `.index`,
  `space.count`, and `nearest` are refused the same way.
- Refused by `loadMap`: `rows`, `legend`, `width`, `height`, a place with a
  `size`, a missing `count` or one outside `size`, and an index off the map
  or given twice.

### The metric

The engine answers one question about a point space, where a grid's host
answers four:

```ts
type Metric = (a: number, b: number) => number;   // two indexes on the map
const scenario = loadScenario(registry, doc, { maps, metric: (map) => myMetric(map) });
```

- The answer is a whole number, 0 or more, in units of the engine's
  choosing. `metric(a, a)` is 0, and `metric(a, b)` equals `metric(b, a)`.
- It is pure: the same map and indexes give the same answer every time.
- It does not depend on the ground. The factory is called once, with the
  starting map, and never again when play writes a cell.
- It does not depend on a private layer. `distance` is always allowed in
  [evidence scope](docs/format.md#the-public-map), so a metric that read one
  would tell an agent what the rules do not.
- Core asks only about indexes on the map. An answer that is not a whole
  number of 0 or more stops the match with an error.
- Giving `metric` for a space that is not `points`, or `host` for one that
  is, is refused.

Core answers every space function of an expression from the metric and the
ground as it stands:

| Function | Answers |
|---|---|
| `distance(a, b)` | The metric's answer. |
| `inBounds(c)` | `c` is on the map and does not block movement. |
| `cellAt(c)` | The cell's layer values. |
| `cellsWithin(c, range)` | Every cell for which `inBounds` holds and `distance(c, other) <= range`, `c` itself included when it is in bounds. |
| `neighbors(c)` | The `nearest` cells nearest to `c` for which `inBounds` holds, without `c` itself; fewer when fewer are in bounds. |

`cellsWithin` and `neighbors` answer nearest first, and cells equally near
in ascending index. `distance`, `cellAt`, `cellsWithin`, and `neighbors` of a
cell off the map are an error; `inBounds` is false there.

Why: a set of points has no row order, and the nearest-first order is the
one a ruleset would otherwise sort into. The order reaches the log through a
seat's options, so it is part of the contract (`INV-3`).

Why: the metric is all of the geometry. Blocking and layers are core's
already ([`docs/host.md`](docs/host.md)), so a host that
answered more could only disagree with core about them, and would have to be
built again for every write. An engine does not answer `cellsWithin` or
`neighbors` itself, even for a map with many cells: a search index is often
approximate, and its answers would reach the log. Core may keep the distances
it has asked for, since they never change during a match.

Without `metric`, core uses its reference metric, which lays the points on a
line in index order: `|a - b|`. A ruleset written for a point space plays
headless on it.

The map a point space loads as, from `loadMap`, `scenario.map`, and
`scenario.mapAt(state)`, is `{ id?, grid: 'points', nearest?, count,
defaults, cells: [{ index, values }], blocksMove: [{ index }], places:
{ name: { index } } }`, with `cells` and `blocksMove` in ascending index.

### What a driver sees

A request's `map` for a point space is a third form of
[`PublicMap`](docs/format.md#driver-requests):

```ts
type PublicPoints = {
  readonly grid: 'points'
  readonly nearest?: number
  readonly count: number
  readonly defaults: CellValues            // public layers only
  readonly cells: readonly { readonly index: number, readonly values: CellValues }[]
  readonly blocksMove?: readonly { readonly index: number }[]
}
```

`cells` and `blocksMove` follow the rules they follow on a grid, in ascending
index. The form carries no distances.

The bundled strategy measures with the metric the scenario built when it
loaded, or the reference metric when the engine gave none. It does not call
the factory again. `bindSeats` and `simulate` pass it on, and a strategy an
engine constructs itself takes it as `new UtilitySeat(behavior, { metric })`,
where `metric` is the built `Metric`, not the factory.

Why: on a grid a strategy [builds its own
host](docs/host.md#when-a-strategy-measures) from the public map, because
coordinates are enough to measure with. Points have none, and the public map
has no `id` for a factory to recognize the map by.

### Checking a metric

`checkMetric(metric, map)` asks the metric about every pair of cells and
returns each answer that breaks the rules above. An engine's metric should
come back with none.

## Open questions

Undecided, and **not contract**: don't build against these. Resolve one by
editing the spec, then delete it here. An area's open questions are in its
file.

- **Legality that depends on looking ahead** (settled by the chess and
  draughts spikes in v2.1.0). "A move may not leave one's own king in check"
  is a rules check on the board as the move would leave it: no piece there
  attacks the king. In an open game a gate and a domain read it from
  [public kinds](docs/format.md#public-kinds), with nothing reported. A
  derived value lists the squares a piece may stand on without its king being
  attacked, its own square included, so it answers both "is this move legal"
  and "is the king in check now", and the attack test is written once.
  Effects do "the longest capture is mandatory", as a search over `let` locals
  that logs nothing (explored in #111). Still open: whether flying kings,
  castling, en passant, and a choice of promotion fit the same way, and
  whether any of them needs a shared, parametrized expression.

### Built, but not decided

Each of these is how core behaves and how the docs describe it. The session
that built it chose it because the design was silent or loose, and nobody has
decided it. Settle them before v2.0.0 is released, because changing most of them
afterwards would break a document or an engine.

- **What a contact gives the rules** ([Attempts](docs/format.md#attempts),
  #138). `targets` is readable only in the intent's effects, and a ruling binds
  the entity behind the key when the ruling is made.
- **What replay takes as given** ([The log](docs/format.md#the-log), #149).
  Ranged values, a seat's draw position and a referee's changes are inputs. A
  log whose draw position alone was altered replays without an error unless a
  later draw of that seat shows it.
- **Does `agent.archetype` stay in the format?** ([Kinds](docs/format.md#kinds),
  #156). It is checked when a ruleset compiles, and nothing reads it. The v2.1.0
  design reads an archetype only where a report gives it.
- **Do an engine's inspection calls stay as they are?** (#156). `view`,
  `agentView`, `scores` and `chooseParams` stay on `Match`, and `UtilitySeat`
  keeps its name though it now takes evidence.
- **What the shipped rulesets tell** ([The
  rulesets](docs/format.md#the-rulesets), #152, #153, #154). In the junkyard a
  part's drives are the one private thing, and `game.tick` starts at 1. In hold
  'em every hand reuses the same report keys, recall is cleared between hands,
  and the bet is reported only to the player about to act. In the 5e slice a
  contact's key is the creature's id, sight is line of sight alone, and weapons
  and spells are public kinds.
