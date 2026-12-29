# Flows

A flow says which sessions build a plan, what each one waits for, and which agent runs it. A plan whose tasks run one after another needs none, and in a [fast build](process.md#build-speed) one without a flow runs side by side by its "Depends on" lines. Write one when some of the work can run side by side, when a review belongs in the middle, or when a task needs an agent other than the usual one.

It is one JSON file, `flow.json`, beside the drafts that [`write-spec`](../skills/write-spec/SKILL.md) files. `kit file-plan` turns its `needs` into GitHub's own "blocked by" links between the issues, and puts the rest, under real issue numbers, in the plan issue. From then on GitHub holds it all, and [`sentinel`](../skills/sentinel/SKILL.md) reads it there.

```json
{
  "$schema": "https://raw.githubusercontent.com/bardic-inspiration/agent-kit/main/docs/flow.schema.json",
  "sessions": {
    "T1": { "title": "Add the store" },
    "T2": { "title": "Import old saves", "needs": "T1", "lane": "data", "model": "opus" },
    "T3": { "title": "Draw the list", "needs": "T1", "lane": "interface" },
    "T4": { "title": "Review both lanes", "type": "review", "needs": ["T2", "T3"], "revise": 2 }
  }
}
```

T2 and T3 both need T1, so they start together once it is done: that is a split. T4 needs both, so it waits for the slower one: that is where they converge.

## Keys

`sessions` has an entry per session. An optional `name` titles the page. Every key of a session is optional, and `{}` is a build that can start at once.

| Key | Default | Means |
|---|---|---|
| `type` | `build` | What the session is; see below. |
| `needs` | nothing | The sessions that must be done first: one, or a list. |
| `model`, `effort` | by type | The agent. A model family, never a version. |
| `skill` | by type | The skill it runs. |
| `level` | the plan's | For a review: `light`, `standard` or `thorough`. See [Review levels](process.md#review-levels). |
| `revise` | by level | For a review: how many rounds of fixes may follow each reading, from 0 to 3. |
| `lane` | none | A name to group sessions under in the graph. The order comes from `needs` alone. |
| `title` | none | For a sketch. The draft's title replaces it. |

## Types

<!-- types -->
| Type | What it does | Skill | Model | Effort |
|---|---|---|---|---|
| `build` | Writes code and opens one PR | `next-subissue` | `sonnet` | `medium` |
| `review` | Judges what is built, and changes nothing | `review-build` | `opus` | `medium` |
| `research` | Answers a question for later sessions, and changes nothing | none | `opus` | `medium` |
| `owner` | Waits for the owner to decide or do something | none | none | none |
<!-- /types -->

Every session is a sub-issue of the plan, and is done when that issue is closed. A review or research session posts its result there as a comment, which ends with a line the scripts read: `Verdict: pass`, `Verdict: fix` or `Status: answered`. Only comments by people and apps with access to the repo count. An `owner` session is closed by the owner.

## Revisions

`needs` can't go in a circle. Going back after a review is the review's `revise`: its findings go to a fresh session that fixes them in one PR, which says `Part of #` the review's issue. Then a fresh reviewer checks that fix alone. That ends when a review finds nothing to fix or the revisions are used up, and what is left goes to the owner. A review has the last word, so `1` means review, fix, and a review of the fix. A `light` review is the exception: its findings are fixed once, and nobody reviews the fix.

Findings that don't fit one PR become tasks of the plan that the review waits for. `kit file-plan <folder> --plan <plan> --before <review>` files them, adds them to the flow and sets the links. Here a draft may say `Depends on: #T1`, which becomes a "blocked by" link: fixes that touch the same code run one after another that way, and the rest side by side. Once they are closed the review runs again, on what they changed, and they count as one revision.

A flow ends in one review that everything leads to. The final PR follows it.

## Where reviews go

A review costs least before other work is built on what it would find. `kit flow` lists, for each review, the builds it is the first to read, and notes one that is the first to read more than 8. `kit file-plan` says so before it files, and `kit advance` until the first task is done. A `light` review is left out, because one look at the end is what it is for.

In a plan of mixed weight, put the part that matters most behind a review of its own with a higher `level`, and leave the rest to the plan's.

## Seeing it

`kit flow <folder>` checks a draft, prints it step by step and writes `flow.html` beside it: one file that opens anywhere, with no network. Select a session for its details, or change the JSON under the graph and watch it redraw. `kit flow <plan issue>` draws a filed plan with where each session stands at that moment.

## Changing a filed flow

Change what a session waits for with "blocked by" on its issue, and its type or agent in the block in the plan issue. An issue outside the plan can block a session too. A new session needs a sub-issue of the plan and an entry in the block; until it has both, `kit next` lists it as "not in the flow" and nothing builds it.

GitHub allows an issue 100 sub-issues. Past that, an issue is a task of the plan when the block lists it and its body says `Part of #` the plan. `kit file-plan` handles this too.

## Where the format comes from

`needs`, with everything else running in parallel, is [GitHub Actions' rule for jobs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-jobs), down to the name. A model per session and loops with a fixed limit follow [Archon](https://github.com/coleam00/Archon), which runs coding agents from YAML graphs. The review loop is the evaluator-optimizer pattern in Anthropic's [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents). [Dagre](https://github.com/dagrejs/dagre) lays out the graph.
