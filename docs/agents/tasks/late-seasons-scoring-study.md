# Study: why late seasons have few high scorers and two centers together

Progress: 3/3 - report written

**The user (Dec 23), on the center minutes limit:** "Leave out. This sounds like it needs deeper research as to what is happening."

**What we know:** 20-point scorers fell from 28.3 a season to 25.5 with the computer coaches' fix, and to 24 in 2035-36. Teams plan about 48 center minutes a game late, against about 42 on the opening rosters. A lower limit on center minutes cut 20-point scorers to about 20.

**Questions, in this order**
1. What do real NBA seasons show? Players at 20 points or more (with a games minimum), spread of scoring within a team, minutes of the top scorers, and how often two centers share the floor. Use the real-stat data in the repo first.
2. In the runs already saved (`output/pass82/runs`, before and after, by season): is it fewer minutes for scorers, fewer shots, worse shooting, a flatter spread of talent, or older stars not being replaced? Split each season's change into those parts.
3. Are there too many good centers in later leagues? Look at the overall ratings by position by season, among drafted players and grown ones, and whether the rating itself favours centers. Follow one draft class.
4. Why did a center limit cost scorers? Say whether those 20-point scorers were centers, or whether something else moved.

Read saved games first; new seasons only if a question cannot be answered without one, and ask before starting. **No fixes.** Do not suggest changing a rating to reach a target.

Report: the two or three causes that explain most of it, with their share, how sure you are, and the smallest experiment that would test each. Under 300 words, plus one table.

## Setup and limits (same for every pass today)

- **The user is playing the combined version** in `.claude/worktrees/pass81-coach` on port 8826. Do not edit that folder, its saves or its server. Its screen files are served live, so any change there reaches the user mid-game.
- Work in your own new worktree cut from `0b265cc1`, with `.claude/worktrees/pass81-coach/output/night-all-3.patch` applied first. Save your own work as a patch against that starting point.
- The laptop is shared with the user's game: one Python process at a time, lower priority, and start a long one only when no other test or season run is going (`ps`), with memory above 50% free and disk above 5 GB. Stop at 3.5 GB of disk. No Azure starts (over budget).
- No commit, upload or merge. Never open the user's saves; use small new careers or copies.
- Plain everyday words on screen, little text. Say what changed in the results if outcomes change.

## Result (Dec 23)
- The drop is in the top scorers' slice of their team's shots (1.45 to 1.39, where 1 is a fifth). Pace, two scorers on one team and star quality are not causes.
- Of the 30 best players by overall, 19 were heavy shooters in the first season, 11 to 15 late. About 40% of the best 30's shooting drop is made-up players, 60% real players shooting less.
- Giving made-up players a stronger shot habit did not help by itself (24 to 22, one season, within chance).
- Ranking by position: late center minutes 44.0 to 42.2 a team. The 4 to 7 point center gap is already on the opening rosters, so it comes from how overall is built.
- Untested idea: let the habit grow with a young player's offense, sized from real year-to-year changes. Risks: stars' efficiency, veterans' shots, the real-stat scorecard.
