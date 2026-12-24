---
name: grill-me
description: Stress-test a plan or design by questioning the user until it holds or changes. Use when a plan exists and the user wants it challenged before building, or says "grill me".
---

# Grill me

Attack a plan that exists. When the user is still deciding what they want, use [`ask-me`](../ask-me/SKILL.md) first: grilling an unformed idea only produces defensive answers.

1. **Read the plan and what it touches:** its spec sections, the project's invariants and hard rules, and the code it relies on. A challenge the repo already answers wastes a question, so look facts up yourself.
2. **Map the decisions** the plan makes, and which hang on which. Work from the ones the others depend on.
3. **Ask one hard question per message**, in plain chat, and wait. Say what you would answer and why, in a sentence, unless the user has asked for questions without suggestions. Aim at concrete failure:

   - **Edges:** zero, one, too many, malformed.
   - **Invariants:** which one the plan quietly assumes away.
   - **First break:** what fails first under load, bad data or steps out of order, and how anyone would notice.
   - **Assumptions:** what must be true of the caller, the data or the environment.
   - **Reversal:** what undoing it costs once it has shipped.
   - **Alternatives:** the next-best approach, and why this one beats it.
   - **Reach:** what else in the code or docs it constrains.

4. **Press a weak answer.** "That shouldn't happen" gets a follow-up on the same point: what makes that true, or what it costs when it isn't.
5. **Finish when every decision on the map has been defended, changed or marked open.** Report which is which. Leave out any verdict that the plan is sound; say what it survived.

Build only once the user agrees with that report, and build the plan as it now stands. A gap that belongs to other work becomes its own issue.
