# write-spec in Antigravity

- **Inventory sweeps:** delegate parallel read-only sweeps to the built-in `research` subagent (or the plugin's `reader` subagent via `invoke_subagent`).
- **Drafts:** keep them in `<Artifact Directory Path>/scratch/`, outside the repo, so they persist across pauses without dirtying the checkout.
- **Audit and graph:** write the step 2 audit as a Markdown artifact (`UserFacing: true`, `RequestFeedback: true`) and save `kit flow`'s `flow.html` to `<Artifact Directory Path>/flow.html` (`UserFacing: true`, `RequestFeedback: false`) so it renders interactively in App, Web and Mobile.
- **Open choices:** ask one question per message in plain chat rather than batching choices into `ask_question`.
