# Outlook numbers and two-way rows (UI notes Dec 11: notes 2, 16, 17)

Progress: 7/7 - done, committed on the branch for review

## Plain-language summary

- **Note 17 (outlook numbers disagreed and contradicted themselves).** The depth chart and the player card asked the
  server for different lengths of projection (five seasons vs six), and read Floor and Ceiling differently: the depth
  chart used "two seasons from now, bad case / good case", while its Peak looked four seasons ahead. So a 19-year-old's
  Ceiling (two years out) could sit under his Peak (four years out). Now every outlook in the game (depth chart, player
  card, trade lists, free-agent market) asks for the same six seasons and reads them one way:
  - **Peak**: his expected best season over this one and the next five (and the age).
  - **Floor**: his best season if things go badly (the best point of the range's low side).
  - **Ceiling**: his best season if things go well (the best point of the range's high side).
  Floor and Ceiling are the likely range of his peak, so the order is always Now <= Floor <= Peak <= Ceiling.
  Stefan Joksimovic now reads Now 75.1, Peak 84.5, Floor 78.7, Ceiling 85.1 in both places.
- **Note 16 (wrong fields under the card's "Projected overall by age" chart).** The table repeated what the chart
  already prints (Now is the chart's first label, Peak usually its last, Peak age is on the axis). It now shows
  **Floor | Ceiling | Peak season | Pay then**: the two range numbers (the same as the depth chart's, so the two places
  can be checked against each other), which season his expected best falls in, and what his contract pays him that
  season ("Not signed" when his deal has run out, with TO/PO for an option year). The last two tie his development to
  his contract, which the chart can't show.
- **Note 2 (two-way free agents in the depth chart).** Their rows only had Roles and the Sign button, so the other
  boxes (Ratings, Contracts, Stats, Morale, Outlook) skipped them. They now get every box a signed two-way player gets
  (all but Minutes). Their overall was the engine's internal rating scale (Risacher 57) instead of the overall his card
  shows (76.1); the server now sends the card's overall and ratings. The overall beside the name steps aside when the
  Ratings box is ticked, since it then shows in that line.

## Trade-off to know about

With Floor and Ceiling bracketing the peak, a player whose best season is this one (most veterans) reads the same
number four times: Gary Payton II (34) shows Now 76.0, Peak 76.0, Floor 76.0, Ceiling 76.0. That is honest (his best
season is now), and his decline still shows on his card's chart and in "Things to watch". The alternative that gives
veterans moving numbers (the old "two seasons from now" range) is what made Ceiling fall under Peak for young players.

## What changed (files)

- `extension_analysis.py`: `OUTLOOK_SEASONS_AHEAD = 5`, the one projection length.
- `app_actions.py`: `player_outlook_payload` and `team_outlook_payload` both use it (team_outlook was four seasons);
  `two_way_candidates_view` sends the displayed overall, `display_ratings`, height and season stats.
- `gui/app-trade-tiles.js`: `tradeOutlookSummary` (the one reading, used by every outlook) and `outlookFieldTitle`
  (the shared hover text).
- `gui/home-depth.js` / `.css`: outlook line reads the shared summary; the outlook request is cached per save and day
  by player and only asks for whoever is missing (the two-way free agents arrive after the roster); candidate rows use
  the same lines as signed two-way rows.
- `gui/player-career.js` / `gui/player-page.css`: the card's new table.
- Tests: `tests/ui_notes_1211_outlook.test.cjs` (new), `tests/test_display_payloads.py` (depth chart and page read the
  same rows; the range always brackets the peak; candidates show the card's overall), and two older browser tests
  updated for the new hover text and table.

## Speed

Asking for six seasons instead of five makes the depth chart's, trade lists' and market's outlook requests about a
fifth slower (Washington's 20 players: about 5 seconds in the test game, loaded in the background).

## Screenshots

Before: the user's own `2.png`, `16.png`, `17.png` in `output/ui-notes/batch-20261211-034459/`.
After: `output/ui-workbench/outlook-two-way-shots/` (depth chart starters, a veteran's row, the two-way rows with
Outlook and Roster moves, the same with Ratings and Stats, Joksimovic's card table).

## Resume state

Done. Committed on `claude/outlook-two-way-922427`; not pushed or merged.
