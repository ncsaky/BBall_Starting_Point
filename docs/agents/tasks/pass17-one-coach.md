# Pass 17: the coordinators become part of the head coach

Progress: 5/5 - done, waiting to be combined

**The user (Dec 23):** "I don't think I want to keep the hiring of individual coordinators in the game. Maybe I don't want to keep coordinators in the game in the front end. Just let them be a part of the head coach."

This replaces the staff package (Pass 8.5) and the plan to cap the coordinators on the opening list.

## What the user should see
- One hire for the bench: the head coach. No coordinator appears anywhere on screen: staff page, hiring list, negotiations, expiring contracts, to-dos, news, hot-seat lines, manual, season recap.
- Each head coach shows how good his bench is on **offense** and on **defense**, as two short labelled bars beside his grade. Two coaches with the same grade can then be a real choice: one better on offense, one on defense.
- Development, performance and scouting leads stay as they are.

## How it should work
- The game sim keeps the effects coordinators have today (shot quality, spacing, creator use, coverage, matchups, discipline). They are read from the head coach instead of from two separate people. Rule: what the screen shows is what the sim reads.
- **Opening day must not change.** Employed coordinators are neutral today (no evidence for real ones), so every employed head coach starts with a neutral bench. The same seed should give the same first season; prove it.
- Coaches on the market get their bench from the numbers coordinators on the market have today, tied to the coach. Keep the total edge about what Pass 8.5 measured for a good package (about a third of a point a game), not more.
- His pay covers the bench. Take the coordinators' share out of the staff budget, so nobody gets free money. Computer teams follow the same rules.
- A bench leaves with its coach. An interim coach has a neutral bench.
- Where first-time head coaches were "coordinators", they are now "assistant coaches".

## Steps
1. List every place coordinators touch the sim, money, hiring, firing, news and screens. Report anything that would be lost.
2. Engine. 3. Computer teams' hiring and firing. 4. Screens. 5. Tests, a first-season same-seed check, and the hiring market of Pass 8.3 rerun: coaches' asking prices, how often teams change coaches, and whether one coach is always the obvious choice.

**Stop after step 1** and send the coordinator the list and anything that makes this a bad trade.

## Setup and limits (same for every pass today)

- **The user is playing the combined version** in `.claude/worktrees/pass81-coach` on port 8826. Do not edit that folder, its saves or its server. Its screen files are served live, so any change there reaches the user mid-game.
- Work in your own new worktree cut from `0b265cc1`, with `.claude/worktrees/pass81-coach/output/night-all-3.patch` applied first. Save your own work as a patch against that starting point.
- The laptop is shared with the user's game: one Python process at a time, lower priority, and start a long one only when no other test or season run is going (`ps`), with memory above 50% free and disk above 5 GB. Stop at 3.5 GB of disk. No Azure starts (over budget).
- No commit, upload or merge. Never open the user's saves; use small new careers or copies.
- Plain everyday words on screen, little text. Say what changed in the results if outcomes change.

## Decided while building (Dec 23, afternoon)
- Assistants as a second quality: rejected. They made an 81-grade coach nearly as poor a hire as a 58.
- Assistants as a lean toward offense or defense, with two bars: rejected. Worth 0.01 to 0.07 points a game, so no real choice.
- Final: one grade is the whole truth, assistants are neutral in the sim, and prices follow the grade. How a coach leans shows in his close-call lines, rotation depth, star workload and "How would he play my roster?".
