# PASS15-PLAYOFF-SURPRISES: why that team is beating you (overnight, Dec 23)

Progress: 0/4 - not started

Owner: Claude Code (Sonnet, the playoffs session). Coordinator reviews. Builds on `pass14-reasons.patch`.

## Why

Release plan step 2: "Explain surprises using a returning star, a breakout or a deadline acquisition. The bracket already
tells the series results." A sixth seed that beats you should be a story about people, not a number.

## What you see

**One line at most per series,** in the bracket's series view (and in Home's series line if there is room without moving
anything). Two moments:

1. **Before or early in a series,** only for a team that is clearly better than its record:
   "Philadelphia went 19-7 with Joel Embiid, 24-32 without him. He is back."
   "Atlanta traded for Zach LaVine on February 4 and went 21-9 after."
2. **During or after a series going against the seeding,** the player who did it:
   "Bub Carrington: 27 a game in this series, 14 in the season."

Priority when several fit: the returning star, then the breakout once three games are played, then the deadline pickup.

## The honesty rule (most important)

State facts from the games played, not causes. Never "because". A line appears only when the numbers are really there:

- Returning star: one of the team's top two players, missed at least 15 regular-season games, is healthy and in the plan now,
  and the team's record with him is clearly better (at least .150 in win share, 15 or more games on both sides).
- Breakout: at least three games in the series, at least 6 points a game over his season and at least 20 a game (or, for a
  defender or big man, an equally clear jump in what the box score holds). In a series his team leads or won.
- Deadline pickup: joined after January 1, now in the top five by minutes, and the team's record since is clearly better.
- A surprise only: the lower seed leading or having won, or a returning star making a team better than its seed. A favourite
  winning as expected gets no line.

Pick thresholds that make a line appear in about one series in four. Measure it on playoffs already in a save or a finished
run's box scores (`games.jsonl.gz` in the rotation session's `output/pass82/runs/before-20261125`, **read only**): share of
series with a line, by kind, and ten example lines. No new season runs.

## Boundaries

Reads stored games, trades and injuries only; changes no result, no rating, no random draw. No new page, no kicker, no
portrait. Work it out once per day at most and check the bracket does not load slower. Names and numbers exactly as the box
scores show them. No commit. One Python process at a time, at least 4.5 GB free disk, no servers until the coordinator says
the tests are done. Save `output/pass15-surprises.patch`. Report in under 200 words with five example lines, then stop.
