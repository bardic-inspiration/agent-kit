# The core v3.0.0 build review: ledger, scripts and findings

What stands behind [the report](../2026-12-27-core-v3-build.md), to the brief in [core issue 472](https://github.com/bardic-inspiration/core/issues/472).

| Folder | Holds |
|---|---|
| [`ledger/`](ledger/README.md) | The tables every criterion reads from. Three pages say what each column is and whether it is measured or derived: [GitHub and git](ledger/README.md), [sessions and tokens](ledger/README.sessions.md), [the orchestrator, messages and writes](ledger/README.actions.md). The three `-judged` tables are the readers' copies with their judging columns filled. |
| [`scripts/`](scripts/) | What built the tables, and the readers' counting scripts (`reader-a-*`, `reader-b-*`, `reader-c-*`). Node 22, standard library only. |
| [`findings/`](findings/) | Each reader's findings as handed in, the skeptic's check of each, the notes the readers shared, and the ledger errors they found. |

## How the data was collected

1. **Sessions.** A cloud session can be read only through tool calls, so agents made the calls and [`harvest.mjs`](scripts/harvest.mjs) filed each result from their transcripts: the listing of sessions, each session's summary, and every page of its events. That gave 186 build sessions and two of the owner's, about 86,000 events.
2. **Flat files.** [`flatten.mjs`](scripts/flatten.mjs) writes one file per session, a line per event. [`show.mjs`](scripts/show.mjs) prints a slice of one.
3. **Tables.** `gh-*.mjs` builds the GitHub and git tables from cached REST responses, `sessions-*.mjs` the session and token tables, `actions-*.mjs` the orchestrator's actions, the messages and each session's writes.
4. **The review's own cost.** [`review-cost.mjs`](scripts/review-cost.mjs) counts the tokens of the reviewing session and its agents.

The saved transcripts and the raw GitHub responses are not in the repo: they are about 600 MB, and a transcript holds whatever a session read. The scripts name where they expect them (`LEDGER_RAW` and the `gh` cache folder), and rebuilding the tables needs the sessions to be readable still.

In the findings, `S` is the review's scratch folder and `R` is this one. A path under `S` is not in the repo. Paths to the plugin's folder are cut to `<plugins>`.
