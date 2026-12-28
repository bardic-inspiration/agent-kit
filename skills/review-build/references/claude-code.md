# review-build in Claude Code

- **Sweeps:** use the `agent-kit:reader` subagent, one per area or question, in parallel. It returns paths, lines and excerpts, so that only what you judge enters your context. Without the plugin's agents, use `Explore`.
- **Size:** in December 2026 a reviewer who read files whole went from 92k to 548k tokens in five minutes and gave no verdict ([evaluation](../../../reports/2026-12-26-ttrpg-library-plan-938.md)). Read ranges, not files.
- **Read-only:** in a session started with `kit-role: review`, a hook refuses `git commit` and `git push`. To try something, change a scratch copy and leave it uncommitted.
- **Long runs:** give a check a timeout of 600000 ms, or run it in the background.
