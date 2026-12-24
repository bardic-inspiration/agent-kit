---
name: check
description: Report which copy of agent-kit this session sees, whether it is current and what is known about its hooks. Use when asked whether the kit is loaded or working.
---

Report each item briefly. Leave installs, trust and project files alone. Mark unavailable evidence **unknown** and say why. For Codex read [the inspection steps](references/codex.md); for Antigravity read [the Antigravity steps](references/antigravity.md).

1. **Loaded copy.** Give the skill name and resolved folder from this session. From that folder run `node scripts/stamp.mjs`. If reading a checkout manually, label it as such. List any competing copies.
2. **Freshness.** Clone `https://github.com/bardic-inspiration/agent-kit` with `--depth 1 --branch main` into a new temporary directory if accessible. Run the same installed script with the absolute clone path as its argument. Compare the two stamps and report the upstream commit. A difference can also mean local edits. Remove only your temporary clone.
3. **Capabilities.** Check the target's policy, available kit skills, Node 22, git and authenticated GitHub access without printing credentials. Identify usable alternatives when a dependency is missing.
4. **Registration and trust.** Report events, enabled commands and trust separately where the host exposes them. A manifest only describes intended registration.
5. **Observed execution.** Compare any `agent-kit loaded, stamp ...` in the original startup context with step 1. Distinguish manual probes from startup. Report evidence for each other hook separately. Silence leaves execution unknown.
6. **Recovery.** Give the applicable update or installation steps from the [README](../../README.md#install) and advise checking again in a fresh session.
