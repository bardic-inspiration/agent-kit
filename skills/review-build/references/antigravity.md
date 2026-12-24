# Review in Antigravity

- Delegate wide read-only sweeps (stale docs, dropped behavior, claim checks) to the built-in `research` subagent in parallel via `invoke_subagent`.
- For long interactive reviews, write the full report as a Markdown artifact (`UserFacing: true`, `RequestFeedback: false`) and summarize the top findings and open questions in chat.
- Stay strictly read-only. If handing over before finishing, record the reviewed revisions and files plus what remains unchecked, ending with `Status: handed over`.
