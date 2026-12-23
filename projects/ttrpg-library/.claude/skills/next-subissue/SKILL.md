---
name: next-subissue
description: Implement the next open sub-issue of a parent tracking issue, in the order the parent lists them, on a branch off the integration branch, open a PR that closes it against that branch, then watch CI and fix failed checks until green. Use when asked to "do the next sub-issue" of a parent issue (for example #643) or when /next-subissue is invoked with a parent issue and an integration branch.
---

# Next sub-issue

One linear pass through a spec: the parent issue gives the order, the
sub-issue gives the spec, and the PR closes the sub-issue. Do exactly one
sub-issue per run.

## Inputs

- **Parent issue**: the tracking issue that lists the sub-issues in order.
- **Integration branch**: the branch the PRs target (for example
  `dev/ui-refinements`), never `main` unless the owner says so. If the owner
  names neither, ask one plain question.

## Steps

1. **Find the next sub-issue.** Read the parent's body for its ordered list
   (`gh api repos/{owner}/{repo}/issues/{n} --jq .body`). Check each listed
   sub-issue's state; the next is the first one that is open, in the parent's
   order, not the lowest number. If the owner names which are already merged,
   trust that, and confirm against issue state. If none is open, stop and say so.
2. **Read the spec.** Read the sub-issue in full, and the parent's design
   sections it refers to. Note its dependencies; if one is still open, stop and
   say which.
3. **Branch.** Fetch the integration branch and branch from it with the lane's
   name (`dev/<short-description>` per [`CLAUDE.md`](../../../CLAUDE.md)), never
   the session's assigned branch. If the integration branch isn't on the
   remote, branch from `main` and say so.
4. **Build to the spec.** Follow [`AGENTS.md`](../../../AGENTS.md) "Dev
   workflow": tests for new behavior, reuse the shared components, tokens, and
   schema, update `docs/` only where the change makes it wrong. Obey the
   owner's exclusions (for example, don't edit `.github/workflows`). Work the
   spec's own step list in order. Stop and ask only for the cases "Decide,
   don't ask" names.
5. **Verify.** Run `npm run check`, `npm test`, `npm run validate`, and
   `npm run build`, filtering output to failures. Change test selectors only to
   follow a rename, with assertions as strong. Look at the pages the spec's
   "Done when" names in the built site and fix what's wrong.
6. **Commit and push** the branch, with the attribution lines the session gives.
7. **Open the PR** with base the integration branch, titled
   `<area>: <summary>`, mirroring `.github/PULL_REQUEST_TEMPLATE/dev.md`: what
   and why, `Closes #<sub-issue>`, non-obvious decisions, testing, and anything
   for the owner's eye. Use `gh api repos/{owner}/{repo}/pulls` (porcelain
   `gh pr` is refused). GitHub closes `Closes #<sub-issue>` only when a PR
   merges into the default branch, so a PR into an integration branch leaves
   the sub-issue open: whoever merges it closes the sub-issue
   (`state=closed`, `state_reason=completed`), and the integration branch's
   final PR to `main` lists `Closes` for every sub-issue.
8. **Watch it.** If the base isn't `main`, no CI runs: the step 5 results are
   the check, so say they passed in the PR description. Otherwise
   `subscribe_pr_activity` and end the turn. On each event: read
   the failing check's log tail (for a long log, send it to the `ci-triage`
   subagent), find the root cause, fix it on the same branch,
   show the same check passing, push. Merge the base in for a conflict; never
   rewrite history, skip, or weaken a check. A green event needs no message.
9. **Finish.** If the prompt says an orchestrator merges
   ([`sentinel`](../sentinel/SKILL.md)), end the turn with the PR open. When CI
   is green and the PR is mergeable, say so in one line and
   leave it for the owner to merge unless they have asked for self-merge. When
   it is merged or closed, unsubscribe.

## Reporting

Say the sub-issue, the PR link, and CI's result. Name anything that needs the
owner, such as a visible change the spec didn't call for, or a requirement you
couldn't meet (for example screenshots you couldn't attach).
