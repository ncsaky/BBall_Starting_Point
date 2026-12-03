# CARD-LEVERAGE-1202

Progress: 6/6 - done, at review (uncommitted)

Objective: three user notes. (1) career playoff stats on the player card; (2) make the contract-talk Leverage bar
self-explanatory; (3) "Stop and look" on a trade-talk notice ("would move" a player) opened an empty offers window.

## Resume state
All three done and checked in the game (port 8786, copied save). Nothing committed.

## Report
TL;DR
- Player card Career tab now has real playoff history (2013-14 on) plus saved-league playoffs, per season with a career line.
- Leverage bar: dot left means you hold the upper hand, right means he does; one line says who; hover lists the real factors.
- Stop-and-look bug: the inbox was read from a stale pre-sim copy (empty). It now reads fresh, opens on that talk, and shows a note instead of an empty window.

1. Playoffs: the Career tab already had a Regular season / Playoffs toggle but only simulated postseasons fed it. `career_stats.py` now
   attaches each real postseason from `data/research/player_playoff_stats.json` (ESPN box totals, 2013-14 to 2025-26) to the
   matching season row. Real data exists, so both real and simulated playoffs show. Sim seasons were already there.
2. Leverage: higher number in the code means he has more leverage. The old bar filled blue from the left up to the dot, which read as
   "you have that much". Now the fill grows from the middle toward whoever has the edge (blue you, orange him), end labels You / Him,
   one line beside the heading ("He has the upper hand" / "You have..." / "Even"), and a hover/focus list "What moves it" built from
   the factors the code really uses: best-fit suitor, trade interest, replacement on your roster, age, injury, closing deadline
   (extensions); suitors, rival bids, a very interested rival, age (free agency). New field `leverageNotes` from `leverage_notes`.
3. Bug cause: `openSimOffers` called `openTradeOffersModal`, which only fetches the inbox when no copy is cached; the dashboard copy from
   before the sim (empty) was reused, so the new talk was missing. Fix in `app-sim-watch.js`: read the inbox fresh, open it, scroll to and
   highlight that talk's card; if the talk or offer is gone, show a short toast ("BOS has closed that conversation" / "withdrew that
   offer") and open nothing. Stopping the sim remembers which notice you clicked.

Screenshots: output/cl-shots/leverage-hover.jpg, output/cl-shots/career-playoffs.jpg

Files: src/nba_gm_data/career_stats.py, contract_talks.py, contract_talks_fa.py, gui/app-sim-watch.js, gui/contract-talks.js,
gui/contract-talks.css, gui/index.html (cache versions), tests/sim_recap.test.cjs (3 routing tests), tests/test_real_playoff_career.py (new).

Tests: node --test sim_recap, contract_talks, player_career, player_pages, playoff_stats_table: 72 pass. Python: test_real_playoff_career +
test_playoff_stats_by_season OK; test_contract_talks (33) and test_contract_talks_free_agents (22) OK. Full suite not run.
