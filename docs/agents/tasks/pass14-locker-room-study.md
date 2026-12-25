# PASS14-LOCKER-ROOM-STUDY: do you notice when a player is unhappy? (overnight, Dec 23)

Progress: 0/4 - not started

Owner: Claude Code (Sonnet, the playoffs session). **A study. Change no game code.** Coordinator reviews.

## Why

Release plan step 3: "Check that morale consequences are noticeable without forcing conversations." Pass 7 built the inner
part (memories, trade reactions, conversations). Morale works through re-signing, trade demands and free agents' interest,
**never through ratings** (user rule). Nobody has checked whether a player of this game would ever connect "I got less for
him" or "he left" with something he did in November.

## Questions

1. **The chain, from the code.** For each way morale bites (asking price, willingness to sign at all, contract length, trade
   request, sitting out, friends, free agents' interest, the coach), one row: what triggers it, how big it is, when it bites,
   where the player sees it **before** it bites, and where he sees the **reason** when it bites.
2. **How big, measured.** On one small save, for three of your own players (a star, a starter, a bench player): asking price,
   years and yes/no at mood high, neutral, low and after one broken promise. Everything else the same.
3. **The gaps.** Where is there a consequence and no visible reason? Where is there a visible mood and no consequence at all
   (then it is decoration)?
4. **At most three proposals,** each: what you would see, where (an existing screen, no new page), what it costs to build, what
   it must not do. The best is usually one plain line at the moment it matters, such as in the contract talk: "He has not
   forgotten the minutes you promised in November: about $3M a year more." Rank them, and say if the honest answer is that
   nothing is needed.

## Rules

- No forced conversations, no new meters, no change to ratings or game results. `ui-less-text`: one tight line at most.
- What the player sees must match what the engine uses. No hidden number shown exactly.
- The laptop is short of disk and the test suite has priority. Reading code is free. For question 2 one Python process,
  under 3 minutes, only with at least 4.5 GB free; reuse a small save you already have (copy it, delete your copy after).
  No servers, no season runs, no test suites.
- Write the result into this file under "Findings". Report in under 200 words, then stop. No commit.
