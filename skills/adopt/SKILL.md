---
name: adopt
description: Put a repo on the shared agent-kit, new or existing - policy file, CI, templates, branch rules - and remove its own copies of what the kit provides. Use when asked to adopt the kit, set up a new project's process, or move a repo onto agent-kit.
disable-model-invocation: true
---

# Adopt the kit

One PR per repo. Afterwards the repo holds only what is particular to it, and takes everything shared from the kit.

`kit` below is `node <this skill's folder>/scripts/kit.mjs`, run from inside the repo. The policy file's format is in [`docs/policy.md`](../../docs/policy.md).

## Steps

1. **Add the starting files.** On a new branch, run `kit init`. It adds the files that are missing, keeps every file that exists, and lists three things: kept files to compare with the template, the repo's own copies of kit skills, and slots to fill.
2. **Fill the slots** from the repo itself: its real install, check and run commands. Ask the owner for a purpose you can't find. Take invariants only from what the repo already states, and don't invent any: if it states none, replace the slot with `None defined yet.` and leave them for the owner to define, noted under "For the owner" in the PR. Remove any other line that doesn't apply. In `ci.yml`, set up the toolchain the way the repo already does.
3. **Write the policy.** `.agents/kit.json` holds only what differs from the defaults, which `kit policy` prints. Move into it whatever the repo's own docs or scripts say about branch prefixes, title forms, allowed paths, docs-only changes and which checks run when.
4. **Merge the kept files** in an existing repo:
   - **`AGENTS.md`:** take the template's structure, and keep every rule an agent couldn't work out alone: commands, invariants, the stop list, the Never list, odd facts about the stack. Cut what restates Git, GitHub or the code. Aim for under 100 lines.
   - **`CLAUDE.md`:** `@AGENTS.md`, and what is true of Claude Code alone.
   - **Workflows:** the gate runs on PRs into every branch, so that integration PRs are checked too. Remove jobs the kit's workflows replace, such as title checks and lane guards.
   - **`DECISIONS.md`:** decisions live in PR descriptions from here on. Fold what still binds into `docs/`, then delete the file.
5. **Remove the copies:** each skill `kit init` listed as "own copy", and a session-start hook that only installs dependencies, which the policy's `setup` now does. First compare each copy with the kit's version, and carry anything particular to this repo into its docs. Skills for this project alone move to `.agents/skills/`, with `.claude/skills` a symlink to it.
6. **Check it:** `kit policy` prints the kinds you expect, `kit verify` passes, and `grep -rnE '\{\{[A-Z_]+\}\}' --exclude-dir=.git .` finds nothing.
7. **Open the PR.** List under "For the owner" each rule you dropped or changed, what `kit rulesets check` says GitHub still lacks, and, always, the whole output of `kit rulesets script` in a `bash` block.
8. **Hand over GitHub's rules.** End your report with the same script, and say to run it once the PR has merged, in a local terminal where `gh` is signed in with admin rights: most sessions can't apply rulesets themselves. It changes the repository's merge settings and branch rulesets, for everyone. It leaves other rulesets alone, so ask the owner to delete an older one that contradicts it. Run `kit rulesets apply` yourself only if the owner asks.

Done when the PR is green, every slot is filled, no copy of a kit skill is left, and the owner has the `kit rulesets script` output.
