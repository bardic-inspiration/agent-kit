---
name: handover
description: Pass unfinished work to a fresh session, or take over work another session left, without losing what it knew. Use when a session runs out of room or is told to hand over, when continuing from a handover comment, and when starting the session that will.
---

# Handover

A fresh session has the branch, the issue and what was written down, and nothing else. What a session says it is unsure of carries over well. What gets lost is what nobody mentioned: a rule broken on the way, a criterion skipped. So each side goes through the criteria and rules one by one.

## Handing over

1. **Check that work is left.** A PR that waits only for its checks or its merge is finished. Say so in your reply and end there, with no handover and no status line: that line starts another session where the merge should be. If the PR's last handover is newer than its last push, comment `Status: finished` on the issue, or that handover still stands.
2. **Leave the work where it can be found.** Finish the step in hand, commit it and push it. A reviewer changes nothing.
3. **Read your whole diff** from the base against the acceptance criteria and the rules the design sets for every task. Fix what is small, and write down the rest.
4. **Comment on the issue,** where the next session looks. Reply instead only if you have no issue or can't post there.

```markdown
**Branch:** `<branch>` at `<commit>`, into `<base>`. PR #<number>, or no PR yet.

**Last full test run:** `<command>` passed at `<commit>`, or what failed. "None" if there was none.

**Criteria,** every one, in the issue's order:
- Met: <criterion>. <The test or output that shows it.>
- Not met: <criterion>. <Why, and what someone would see.>
- Not checked: <criterion>. <The command that would check it.>

**Rules** of the design that the work breaks, or that you haven't checked it against:

**Left,** in order, starting with the next command:

**Not on the branch:** suspicions, what you tried that failed, calls the owner might reverse, and each measurement with the commit it was taken at.

Status: handed over
```

Leave nothing under a heading that has nothing, and keep to the form: an orchestrator's script reads it, and tries the merge first only when it was written at the PR's last commit, every criterion is met and nothing is left. Anything else starts a session.

"All built" is no substitute for the list: it tells the next session to stop looking. A reviewer lists the findings with their evidence, the revisions reviewed and what remains unchecked in place of the criteria and rules, and ends with the same line.

## Taking over

1. **Continue on the branch the handover names,** and confirm that its last commit is the one named. Start a new branch from the base only if it names none.
2. **Read the task and its design on the base.** Building a section deletes it from the branch, so there it is already gone: `git show origin/<base>:<spec file>`.
3. **Read the whole diff** from the base, `git diff origin/<base>...HEAD`, against each criterion and each rule the design sets for every task. The handover is a set of claims, so look hardest at what it doesn't mention. Do this before you open the PR.
4. **Settle what is unchecked, then do what is left.** Repeat a measurement, or the full test run, only when something it covers has changed since the commit it names.
5. **If nothing is left to push,** move what only the handover says to the PR, and comment on the issue with a line of its own: `Status: finished`. Until then, or a push, the handover stands and starts another session.
6. **Write the PR from what you saw.** Say that a criterion is met by naming what shows it, not by repeating its words. One that isn't met also goes under "For the owner", with its own reason.

## Starting the next session

For whoever starts it, such as an orchestrator:

- **Name the branch and commit** to continue from, and link the handover.
- **Repeat the standing instructions** the first session had. The new one never saw them.
- **Pass on claims as claims:** "the handover says every step is built", unless you checked it yourself.
