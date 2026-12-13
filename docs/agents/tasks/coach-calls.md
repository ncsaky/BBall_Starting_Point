# The coach's calls in the box score (COACH-CALLS)

Progress: 6/6 - done, ready for review (Claude Code's own idea, user request "Can you impress me again?", 2026-12-13)

The manual says the coach decides the actual minutes game by game and during a game, and the Stage 2 coach does: it
pulls players in foul trouble, sits starters for good in blowouts, loses players to injuries and goes away from a cold
shooter. None of it reached the screen, so a player playing 23 of your 33 minutes looked arbitrary. Now the box score
shows the coach's calls. No change to any decision or result.

## What it does

- **The engine writes the calls down** (`stage2/coach.py`, `Coach.calls`): pulled in foul trouble (his foul count, the
  second it came and the second he returned, or never), fouled out, hurt, sat for good in a blowout (the margin then;
  the return if the game tightened), and a cold night that cut his plan by 2+ minutes. Each player's box line carries
  his as `coach_calls` (`stage2/game.py box_lines`). Nothing draws a number: 20 generated games came out identical with
  and without the change, compared in place.
- **The lead tracker** (box score, Summary) marks the night's big calls where they happened, on the side of the team
  that made them, with a short list under it ("Q1 0:26 Antetokounmpo · 3rd foul, sits 12:26", "MIA rests Adebayo, Jović
  +2 · up 24", "Gordon leaves hurt"). Hovering the tracker near a mark adds the call to its tip; hovering a list item
  lights its mark. Big = fouling out, injuries, a rotation player's foul-trouble sit of 4+ minutes, blowout rests
  (grouped per team). At most six.
- **Minutes dots**: in the full box score and Today's Last game, a small blue dot on a player's minutes when the coach
  moved them; the tip says why ("Sat 12:26 in foul trouble (3rd foul, 1st quarter)", "Left hurt in the 2nd: quadriceps
  injury", "Cold shooting night: about 2 minutes fewer"). A rest in the last two minutes of a decided game is left out.
- Live sims carry the calls too (`simulation_progress.BOX_LINE_KEYS`).
- Games played before this change have no calls and show nothing new.

## Files

`stage2/coach.py`, `stage2/game.py`, `simulation_progress.py`, `gui/game-night.js`, `gui/game-night.css`,
`gui/home-front.js`, `gui/home-front.css`, `gui/index.html` (cache tags); tests `tests/test_coach_calls.py`,
`tests/coach_calls.test.cjs`.

## Checks

- Copied Miami career (Oct 24), simmed a week. At San Antonio (Oct 30): Giannis 3rd foul with 0:26 left in the 1st,
  sat to halftime; 4th foul in the 3rd, sat 12:47; 23 minutes. Gordon hurt late in the 2nd. Both show on Today's Last
  game and in the box score (tracker marks, list, tip, minutes dots).
- About 6 calls a game across 60 generated games (fouls 169, rests 109, cold 66, foul-outs 5); stored size about
  150 KB a season.
- 880 browser tests pass; coach and Stage 2 engine tests (see board row). Full Python suite not run.

## Resume state

Done. Awaiting review and the user's approval to commit. Possible follow-up: say who covered the minutes ("Larsson
played 40: covered for Gordon").
