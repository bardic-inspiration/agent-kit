---
name: ask-me
description: Interview the user to form a goal before any plan exists. Use when the goal or scope of a task is still fuzzy, or when the user says "ask me".
---

# Ask me

Find out what the user wants and why, so that a plan can be built on it. When a plan already exists and the question is whether it holds up, use [`grill-me`](../grill-me/SKILL.md).

1. **Read first.** The request, the issue it links, and the docs and spec sections it touches. Look up every fact you can; ask only for what is the user's to decide.
2. **Ask one question per message**, in plain chat, and wait. Say which answer you would pick and why, in a sentence, unless the user has asked for questions without suggestions. Let each answer change what you ask next.

   A question earns its place when a different answer would change what gets built. Draw on whichever of these are still open:

   - **Purpose:** what problem this solves, and who has it today.
   - **Success:** what they will see when it works.
   - **Constraints:** what is fixed, and what only looks fixed.
   - **Scope:** what to leave out, however tempting.
   - **Trade-offs:** which of two things they want wins when they conflict.
   - **Precedent:** follow an existing pattern, or depart from it on purpose.
   - **Regret:** what would make this the wrong call a year from now.

3. **Stop** when no open question would change the build, or after ten.
4. **Say it back** in a few lines: the goal, what is in, what is out, and each trade-off settled. Once the user agrees, carry it straight into the spec, issue or plan you were going to write. It needs no document of its own.

An idea that belongs to other work becomes its own issue.
