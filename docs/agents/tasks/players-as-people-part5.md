# Players as people, part 5: teammates

Progress: 7/7 - done; in review, not merged

Owner: Claude (side session, branch `claude/elastic-poincare-ed2ff3`), started by the coordinator 2026-12-01 on the
user's approval of part 5. Design: `players-as-people-design.md` section 3a; parts 1-4: `players-as-people-build.md`.

## TL;DR

- Teammates can now rub each other the wrong way, from what happens in games: one taking the other's minutes or
  shots, a pair that keeps getting outscored together, or blame after a close playoff loss. Personality sets the pace.
- It climbs in steps: **tension** (private), a **public feud** (news; the team's chemistry and teammates' confidence
  drop), then **him or me** (a star wants the lesser player gone by a date, or the player asks out himself).
- You answer in the same conversation window as other complaints: settle their roles with a promise, back one, let
  it ride, or trade one. Over six hands-off seasons: about 17 tensions and 2 public feuds a season league-wide (1.8;
  target 1 to 3), one "him or me" every three seasons. Nothing changes ratings or how games play; speed is unchanged.

## What changed for the game

**What builds friction** (checked once a month from the month's box scores; only pairs with a reason get a number):

| Reason | How the game sees it |
|---|---|
| Taking minutes | same position group (guards, wings, bigs, overlapping); his minutes a game fell 3+ against last month while a teammate's rose 3+. He blames the one teammate who gained the most. While the demotion lasts (still 3+ under his old minutes, the other still 2+ over his), it keeps building each month |
| Taking shots | both take 14%+ of the team's shots; one's share up 2.5 points as the other's fell as much |
| A poor fit | both played 20+ minutes and both ran a plus-minus 6+ worse than the team's result, in 3+ games of the month (and a quarter of their games together); the bigger player blames the other |
| Losing big games | a playoff or play-in loss by 6 or fewer where one played well and the other badly: the one who played well blames the other |

A month in which a player missed more than a quarter of his team's games does not count for minutes or shots (an
injury, an absence, or a return on a minutes limit is not a teammate taking his role; the first runs showed most
early friction came from exactly that).

**Personality sets the pace:** each player's ego multiplies it (professional 0.4, ordinary 1, difficult 2), so two
difficult players rub four times as fast as two ordinary ones and a professional rarely starts one. A bench player
who feels wronged builds it at half the rate (he usually knows his place).

**What brings it down:** 15% falls away each month; a winning month (60%+) takes 4 more; settled roles (both players'
minutes within 2 of last month) take 2 more; while a promise you made to settle it is live, it builds at half the rate.

**The steps** (one a month at most, never during the playoffs; the check after the playoffs reads playoff blame):

- **Tension** (friction 15+): private. For your team the player's mood line turns amber ("Restless · not getting
  along with Dru Smith"), and the Locker room row counts both players.
- **Public feud** (27+, a month after tension): news ("Andrew Wiggins and Tim Hardaway Jr. are feuding in Miami."),
  the team's chemistry drops 6, both players' mood drops 4, every other teammate's confidence in the team drops 2;
  each month it lasts, chemistry drops 2 and teammates' confidence 1 more. Red mood line ("Unhappy · feuding with
  ..."). A difficult player hit hard in one month (about a 5-minute swing against an ordinary teammate) can skip
  tension and go straight to a feud.
- **Him or me** (48+, a month into the feud): a star who feels wronged by a lesser teammate wants him gone by the
  trade deadline (or the draft); if the teammate is still there on that date, the star asks out himself. Anyone else
  asks out at once. Asking out goes into part 4's trade-request path (a private request with a date, which must be
  answered), with "can't play with Tim Hardaway Jr." as the reason; "talk him down" offers the minutes and starting
  promises. A bench player stops at a feud unless he is difficult.
- **The end:** when one of them leaves ("Tim Hardaway Jr.'s exit ends his feud with Andrew Wiggins.") or friction
  stays under 15 for two months ("... have put their feud behind them."; chemistry recovers 3). Tension simply eases
  under 10. A player who asked out over a teammate calms down once the feud is over.

**Your answers** (the conversation window; either player's page or the Locker room row opens it, from the side of
the one who feels wronged, with the teammate's face at the right):

- **Settle their roles: promise him minutes** (slider) or **a starting spot**: the existing promises with their
  monthly checks and break costs; friction drops 10; a broken one adds 15 back.
- **Back one of them**: friction drops 12; the other's mood drops 6, the backed one's rises 2.
- **Let it ride**: nothing changes, but it counts as an answer.
- **Trade one**: two buttons open the trade room with that player already in the deal.

A feud never stops the sim (only a trade request does, as in part 4). **Off switch:** with "Players speak up" off,
your players never reach a step (friction is still counted). **AI teams** run the same rules silently (no news, no
answers; part 7). Chemistry is stored and shown as before and does not change how a team plays.

## How often (hands-off seasons)

Two three-season runs on the Azure pool on the final rules (Miami seed 20261125, Cleveland seed 7; the user's team
hands-off with a fixed minutes plan), league-wide:

| Season | Tensions | Public feuds | Him or me | Your (hands-off) team |
|---|---|---|---|---|
| Miami run 2026-27 | 20 | 1 | 0 | 1 tension (eased) |
| Miami run 2027-28 | 21 | 2 | 0 | none |
| Miami run 2028-29 | 22 | 7 (one skipped tension) | 2 | none |
| Cleveland run 2026-27 | 9 | 0 | 0 | 1 tension: Donovan Mitchell blaming James Harden after a close playoff loss (eased by November) |
| Cleveland run 2027-28 | 13 | 1 | 0 | none |
| Cleveland run 2028-29 | 16 | 0 | 0 | none |
| **Average** | **17** | **1.8** (target 1 to 3) | **one every three seasons** | |

- What built them: minutes about 80%, playoff blame about 10%, poor fit about 8%, shots 1%.
- The two "him or me" cases: Kevin Durant losing minutes to Amen Thompson in Houston, and Scotty Pippen Jr. in
  Memphis; both asked out themselves (3 trade-request events over a teammate in six seasons, against a reference of
  3 to 6 requests of any kind a season).
- Examples of public feuds: Damian Lillard and Ja Morant (Portland), Jayson Tatum and Paul George (Boston), Reed
  Sheppard and Marcus Smart (Houston; ended when one left), Tyrese Maxey and LaBaron Philon (Philadelphia).
- The Miami run's third season (7 feuds) is the outlier; seasons vary a lot. A hands-off user team saw tension in
  2 of 6 seasons and no feud, close to the design's "zero to two public complaints in a normal season".

How it was tuned: two hands-off runs on the laptop (two seasons each), then a replay of their logged box scores
through the friction code (`scripts/s2_multiseason.py` now logs plus-minus too), which reproduced the real counts
exactly and let settings be tried in seconds. The first rules gave about 10 tensions and 1 feud a season, but most
of that was players missing games; with absences excluded it fell to almost nothing, because healthy rotations in
the engine rarely swing 4 minutes. The final rules use a 3-minute swing, let a lasting demotion keep building, blame
only the biggest gainer, and set the lines at 15 and 27.

## Checked

- **Focused tests:** 23 engine tests in `tests/test_teammates.py` (each reason, the absence rule, blaming the biggest
  gainer, a lasting demotion, personality pace, cooling, every step and ending, him or me, the bench rule, AI
  silence, the off switch, every answer, a broken settling promise, the calm rule for a player who asked out over a
  teammate; the mechanics are pinned to fixed numbers so tuning does not break them), one new browser test.
  Player-people, talks, contract-talks and trade-forecast tests pass.
- **Full suite on GitHub Actions** on commit `efe23f9a` (rules as shipped, except two comment lines since): 3,228
  Python tests, 0 failures (86 skipped for local-only files, as usual); 75 browser test files, 0 failed.
- **Speed:** a real save from October 20 to December 2 (314 games): the teammate work took 0.03 seconds of processor
  time out of 46 (0.06%). A month in the GUI is unchanged.
- **On screen** (a copy of a Miami save with a tension and a feud set by hand, on its own preview server; screenshots
  in `output/people5/shots/`): the Home storylines list both; the conversation shows his line, the teammate's face,
  the five answers and the two trade buttons; promising Wiggins minutes answered "Your minutes are yours: at least 30
  a game.", added the promise mark and "He'll wait and see."; "Trade Hardaway" opened the trade room with him in the
  deal. Fixed on the way: "Back Jr." (now the surname without the suffix) and "Feuding · feuding with" (now the
  design's mood words, Restless and Unhappy).

## Where it lives

- `src/nba_gm_data/teammates.py` (new): the per-game counts, the monthly check, steps, the conversation and answers.
- `player_people.py`: the mood line for a feud, the waiting list and Locker room count, the calm rule for a player
  who asked out over a teammate, the "can't play with" reason.
- `player_talks.py`: the conversation routes to the feud when his own complaint is quiet or answered; the trade
  request line names the teammate; talking him down also settles the feud a little.
- `save.py`: three calls (each regular-season game, each playoff game, the monthly check before the mood check).
- `gui/player-talk.js`, `gui/player-talk.css`, `gui/index.html` (`?v=people5-1`).
- `scripts/people_friction_counts.py` (new): counts per season from finished saves. `scripts/s2_multiseason.py`:
  the game log also records plus-minus.

## Not done / for review

- The Home storylines show a feud twice (once under each player). Left alone to keep GUI changes to the conversation
  pieces (Codex is on UI notes); a one-line dedupe in `home-front.js` if wanted.
- Choices made that the user may want to change: the step lines (15, 27, 48); a difficult player's skip bar (about a
  5-minute swing); a bench player stops at a feud; backing one costs the other 6 mood; "him or me" uses the star's
  trade-request date (deadline, or the draft after it).
- AI teams' feuds have no visible answers or news yet (part 7).

## Resume state

- 2026-12-01/02: built, tuned, measured on six Azure seasons, full suite passed, screen check done. Board row to
  review. Not merged; the coordinator reviews and merges.
