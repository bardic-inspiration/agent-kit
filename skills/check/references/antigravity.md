# Checking Antigravity

- **Local App, CLI and IDE extensions.** Run `agy plugin list --json` and `agy plugin validate <plugin-dir>` when `agy` is available. In the CLI check `/plugin` and `/hooks`; in the App check **Plugins > Installed**. Workspace-level hooks and plugins require Workspace Trust, whereas global installs via `agy plugin install` are trusted.
- **Remote Agents (cloud).** Local and GitHub plugins do not carry over. Skills load either from uploaded personal skills (`~/.gemini/skills/`, packed with `kit pack`) or from an attached `bardic-inspiration/agent-kit` repository via `.agents/skills.json`. Plugin hooks do not run in Remote Agents, so report hook execution there as **unavailable in Remote Agents**, not a fault.
- **Packed stamp.** When run from a packed `check` folder with no directory argument, `node scripts/stamp.mjs` reads `_kit/stamp.txt` for the loaded copy's stamp and still hashes any clone path passed in step 2.
