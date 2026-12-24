# next-subissue in Claude Code

**Watching a PR in a cloud session.** Call `subscribe_pr_activity` and end the turn; CI results, reviews and conflicts wake the session. Once every check is green, call `unsubscribe_pr_activity`, delete any check-in you scheduled for this PR, and end.

Why it stops there: the prompt cache lasts an hour, so a session woken later to hear that its PR merged pays to load its whole context again. In December 2026 that was $44 of the $311 that 37 sessions cost ([token review](../../../reports/2026-12-23-wasted-tokens.md)).

**In a local session** there is nothing to subscribe to: run `gh pr checks <pr> --watch`.

**Long check output:** send a failing CI log to the `agent-kit:ci-triage` subagent, which returns the failing lines and the likely cause.

**Long checks:** give `kit verify` a timeout of 600000 ms, or run it in the background.

**The assigned branch.** A cloud session is told to push only to the branch it was given. Unless the prompt that started the session says otherwise, keep that branch: `kit` tells the kind of PR from its base and title, so the name costs nothing.
