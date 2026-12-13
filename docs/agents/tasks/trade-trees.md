# Trade Trees

Progress: 5/5 - complete, ready for review

Follow a trade forward through the draft, later deals and departures, or work backwards from a return. The tree keeps extra costs visible when two paths meet. Replay reveals trades and draft results by date. The player's team and the other teams each have their own perspective.

## Try it

Open `output/Trade-Trees.html` in a browser. The snapshot opens on Washington's Anthony Davis deal. Try Replay, click a grade, then Still with Wizards. The arrow keys step through the story. Search for Joksimovic to find the original deal.

- Double-click `scripts/trade_trees.command` on a Mac to open the read-only viewer on loopback port 8793. The New save indicator checks file metadata every 15 seconds. Refresh reads the new snapshot without moving the game forward. The launcher falls back to generating an edition if it cannot bind.
- Regenerate with `PYTHONPATH=src .venv/bin/python -m nba_gm_data.trade_trees_export`. This embeds the trade projections of **all** work careers and the local artwork in one private file. Real NBA headshots use the game's existing ESPN references, with jersey icons offline.
- The viewer defaults to `output/saves-work`. Pass `--save-dir` to `python -m nba_gm_data.trade_trees_server` for other save locations. No edits to game screens, running servers, saves, ratings, simulation or random streams. The viewer runs from the checkout and is outside the beta package.

## Findings and boundaries

- Washington's 2027 swap improved No. 5 to No. 2 and became Stefan Joksimovic, All-Rookie First Team. The game's C to F regrade excludes his production. In `trade_report_cards.py` the pick resolver handles ordinary picks, and the regrade counts players and drafted picks. A swap is neither. The viewer calls this out and keeps the stored grade. How much credit to give for improving a pick remains a grading decision.
- Harris, Gafford and Atlanta's second converged in the Clippers trade. Washington added two more seconds. The chain still has Joksimovic and three firsts in the Oct 1, 2028 snapshot. Young's chain still has Rollins and two swaps.
- The viewer tracks the receiving club's next disposition, with no attempt to divide value between bundled pieces. An ambiguous pick stays unconfirmed. It does not guess a draft selection by the player's original team or the pre-lottery selection ID. A pick used in a separate swap is marked as such. Nested rights and same-day turns without a recorded order may not all be traceable. Details and holdings always refer to the saved snapshot.

## Checks and resume state

- Audited 208 deals in six careers, 443 team views and 799 replay frames. Verified 75 direct links back to a matching outgoing asset. Tested the interface in a hidden browser tab on a temporary fictional fixture, including the draft reveal, earlier and later trades, grade history, changing sides and search. Removed the test page. Browser policy prevented direct local file preview, so the real edition was checked with Node and the saved outcomes separately.
- All 852 JS tests passed. All 22 focused Python tests passed (`tests.test_trade_trees`, `tests.test_trade_report_cards`). HTTP handler checked without binding a socket and launcher fallback checked with the browser opener mocked. Live serving could not be tested here.
- Quick Python run, two workers, 3,866 tests, 34 skipped, 38 permission errors binding sockets and one Windows launcher failure reproduced with the same socket error. Logs in `output/trade-trees/quick` and `output/trade-trees/launcher-check`. Full suite not run. No engine change.
- Uncommitted. Coordinator can review the new files independently. No restart needed on 8781 or 8765.
