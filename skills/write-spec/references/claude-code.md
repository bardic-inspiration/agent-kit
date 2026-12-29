# write-spec in Claude Code

- **Inventory sweeps:** use the `agent-kit:reader` subagent, one per area, in parallel. Without the plugin's agents, use `Explore`.
- **Drafts:** keep them in the session's scratchpad, outside the repo. The scratchpad goes away with the session, and with it the `filed.json` that lets a stopped `kit file-plan` continue, so finish filing in the session that started it.
- **The audit:** in a cloud session, share it with `SendUserFile`.
- **The graph:** publish the `flow.html` that `kit flow` writes as an artifact, and republish the same one as the flow changes. Without an artifact tool, share it with `SendUserFile`.
- **Starting the build,** when the owner asks for it: start one session whose prompt begins with the line `kit-role: orchestrator` and runs `/agent-kit:sentinel` for the plan. Then cut the tie as [One listener](../../sentinel/references/claude-code.md#one-listener) says, and end. The owner follows the build there, so don't watch it or repeat its news here.
