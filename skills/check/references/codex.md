# Checking Codex

From the target repository run `node "<check skill>/scripts/codex.mjs"` if the CLI is available. This queries a new local app server's skills and hooks. Compare paths with the current session's skill list. Report missing, disabled and untrusted entries individually. The hosted agent may have a different inventory. Never infer hosted installation or hook execution from the CLI probe. If the CLI or its API is unavailable, use the current host's inventory and label what remains unknown. Leave trust decisions to the user.
