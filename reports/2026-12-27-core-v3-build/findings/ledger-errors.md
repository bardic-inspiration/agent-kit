
## Reader B
- idle.csv: 13 rows have `ended` = failing with an empty `last_turn_end` and `archived_before_idle_at` set (yd2JWy TghGF8 uPWrHe soeytp zJhrxZ VCgHEY Rjy2V7 74749X in4kSv 4rWv3f NoAE85 cJPtrL cvde61). They read as failed sessions but are sessions the orchestrator archived while a turn was open; `first_action_delay_s` on them measures the gap to some later, unrelated action (up to 266 min) and should not be read as time unnoticed.
- sent_messages.csv `arrived_how` is how the row was matched to its arrival ("same text"), not how it arrived; `messages.csv` `arrived` holds that.
- orchestrator_actions.csv: 111 `github_write` rows (pr_closed "at another time", issue_comment "not found") are lines of closebatch.sh that changed nothing on GitHub; counting rows as writes overstates its GitHub writes.
- session_writes.csv has no filer for issues #353 and #367 (made by the orchestrator's mk*.py scripts at 12-25T23:15 and 12-26T00:00).
- (Reader B, on the line above) #367's filing by the orchestrator's script is seen in its transcript at 2026-12-26T00:00:51; #353's is inferred from its creation time, shared with #350 to #354, which the orchestrator filed.

## Reader A
- session_writes.csv: no `issue_created` row for #353 or #367, though both were filed during the build (the orchestrator's script calls `toolu_01A48VJFYYoHnRASWgvxYNCM` and `toolu_01UK9ox41UMm9r5ZdUVvs5yg` around 2026-12-26T00:00Z made the #232 sub-issues; the first ended in a traceback). So "who created each issue" from that table misses at least these two.
- prs.csv row 467: `carried_branches_without_pr` repeats the 13 branches of row 465. Those were already in the base through PR 465's squash; PR 467's head is `review/mends-players`. Read row 467's list as inherited, not as carried by 467.
- faults.csv is one row per issue, so faults a review found and filed no issue for (review #203's 12, what the #252 reviewers mended themselves, the second look's, the sweeps') are not in it. `faults-judged.csv` adds seven `x-...` rows for them.
