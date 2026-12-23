---
name: check
description: Report whether this session has the shared agent-kit, whether its hook ran, and whether its copy matches the kit's main branch. Use when asked if the kit is loaded, up to date or working.
---

Report three facts, one line each. Change nothing.

1. **Loaded:** run `bash scripts/stamp.sh` from this skill's folder and give the stamp and the folder it ran from.
2. **Hook:** say whether an `agent-kit loaded, stamp ...` line was in your context when the session started. If it was, say whether its stamp matches step 1. If you can't see one, say the hook did not run.
3. **Current:** clone `https://github.com/bardic-inspiration/agent-kit` at depth 1 into a new temporary folder, run `skills/check/scripts/stamp.sh` there, and say whether it matches step 1. If the clone fails, say so; don't guess.

A platform without plugin hooks, such as Codex or Antigravity, fails step 2 by design. Say that instead of reporting a fault.
