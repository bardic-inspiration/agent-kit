# next-subissue in Antigravity

- **Branches:** create and push normal branches freely with `kit branch ... --create` in both local and Remote Agents sessions.
- **Long checks:** run `kit verify` via `run_command` with `NotificationTimeoutSeconds`; never poll `manage_task(status)` in a loop.
- **Watching a PR:** start `gh pr checks <pr> --watch` in the background via `run_command` (short `WaitMsBeforeAsync`, `NotificationTimeoutSeconds`) and end tool calls to wait for reactive completion. Once every check is green, end the turn.
- **Failing CI logs:** delegate long logs to the plugin's `ci-triage` subagent (or a read-only `flash` subagent via `invoke_subagent`).
- **Visual checks (step 5):** use the built-in `browser` subagent; start any local dev server with `IsDaemon: true` and stop it with `manage_task` when done.
- **Remote Agents:** plugin hooks do not run in Remote Agents, so run `policy.quickChecks` / `kit verify` manually before stopping and monitor remaining context manually.
