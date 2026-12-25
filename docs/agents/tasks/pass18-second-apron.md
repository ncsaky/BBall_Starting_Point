# Pass 18: being over the second apron should hurt

Progress: 0/4 - not started

**The user (Dec 23), on barring second-apron teams from combining salaries:** "Yes, add it. I want this restriction. Currently it doesn't feel punishing being over the second apron."

## Build
1. **No combining salaries.** A team over the second apron after the trade may not match one salary by adding up two or more. Check the exact current NBA rule, with a source, before coding: which payroll counts, minimum contracts, and what a one-for-two trade is.
2. **The other half of that rule.** A team under the second apron that combines salaries is hard capped at the second apron for the rest of that league year. `cap_ledger` has a place for it that is not hooked up. Do the same for sending cash, if the game has it.
3. **The far-off first-round pick.** A team that ends a season over the second apron cannot trade its first-round pick seven years out, and a repeat offender's pick moves to the end of the round. Check the real thaw and penalty rules. Report how hard this is before building it.
4. **Say it before it happens**, through the notes Pass 16 built: one line in the Trade Room when a deal is refused or brings the hard cap, and the same facts on the payroll page. Refusals name the way out: "Over the second apron, you can't add salaries together. Send one player who makes at least $X, or get $Y under."

The same rules apply to computer teams. Their trade search must not propose illegal deals or get slower: compare a busy trade day before and after.

## Check
- Hand-made cases on both sides of every line, two-team and three-team, the Finder, the Builder, counteroffers and sign-and-trades.
- One season's trade market before and after: number of trades, how many second-apron teams there are, whether they still find deals, and whether contenders get stuck with rosters they cannot fix.
- Teams that start 2026-27 over the second apron: list them, so the user knows who feels it on day one.

**Order:** 1, 2 and 4 first, then report. Build 3 after the coordinator answers.

## Setup and limits (same for every pass today)

- **The user is playing the combined version** in `.claude/worktrees/pass81-coach` on port 8826. Do not edit that folder, its saves or its server. Its screen files are served live, so any change there reaches the user mid-game.
- Work in your own new worktree cut from `0b265cc1`, with `.claude/worktrees/pass81-coach/output/night-all-3.patch` applied first. Save your own work as a patch against that starting point.
- The laptop is shared with the user's game: one Python process at a time, lower priority, and start a long one only when no other test or season run is going (`ps`), with memory above 50% free and disk above 5 GB. Stop at 3.5 GB of disk. No Azure starts (over budget).
- No commit, upload or merge. Never open the user's saves; use small new careers or copies.
- Plain everyday words on screen, little text. Say what changed in the results if outcomes change.
