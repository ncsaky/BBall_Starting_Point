# DEV-GRAPH: the Player Development graph shows real growth

Progress: 6/6 - done, in review

Owner: Claude side session, branch `claude/happy-perlman-eb4786`. Found by AI-PLAYER-VALUE
(`docs/agents/tasks/ai-player-value.md`, "Not in scope, noticed").

## Plain-language summary

The Player Development graph (and the same projection on the extension page and a player's page) showed young
players barely growing. AJ Dybantsa sat at 73 for four years; Darryn Peterson crept from 75 to 77. The game's real
development grows them much faster. Now the graph's middle line is the same growth forecast the AI uses to value
young players (and the card's upside meter reads), shown on the card's OVR scale:

| Seed-7 Miami save | 2026 | 2027 | 2028 | 2029 | 2030 |
|---|---|---|---|---|---|
| Dybantsa, before | 73.0 | 73.2 | 73.2 | 73.0 | 73.2 |
| Dybantsa, now (low to high) | 73.0 | 76.6 (74.2-79.1) | 80.2 (77.5-85.5) | 83.8 (78.5-89.0) | 87.1 (78.6-91.2) |
| Peterson, before | 75.0 | 75.3 | 76.0 | 76.5 | 77.0 |
| Peterson, now (low to high) | 75.0 | 79.0 (76.9-79.6) | 82.8 (77.0-84.8) | 86.2 (80.3-87.7) | 88.5 (82.6-90.8) |

Checked against the game's own monthly development run for a year on the same save: across the 41 youngest
rotation players, the graph's first-year number is off by **0.03 points on average** (it was 2-4 points low for the
best prospects before). Then a full simulated season of that save (games, injuries, coaching minutes, playoffs,
offseason; run on Azure): across 49 young rotation players the forecast was **0.3 points above** where they really
finished on average (median 0.1). Peterson: forecast 79.0, finished 79.8 (the old graph said 75.3). Flagg: 83.6 vs
86.3; Dybantsa: 76.6 vs 74.7 (old graph 73.2). Single players still land above or below it in a given year, because
real seasons have good and bad years; the shaded range comes from the seven role scenarios, as before.

## Why it was flat (three causes)

1. **The card's OVR reads the 94 inputs; the preview never moved them.** It raised the hidden ratings and handed them
   to the card's rating, which in new ratings is driven mostly by the inputs. Real development routes each change
   onto the inputs and re-derives the hidden ratings (`ratings_model.apply_development`). The graph now does the same
   (`development_outlook.future_ratings`, shared with the AI's forecast).
2. **It used the old development curve** (the one for the older ratings). New saves grow on the curve fitted to
   real NBA development; the preview now uses it, with the same no-ceiling rule.
3. **It read today's minutes.** A player out on opening night (Dybantsa: four-game ankle sprain) was projected at 0
   minutes for five years. It now uses the minutes he plays when healthy, as the AI does.

Smaller fixes: the year steps start at the save's date (it used January to December blocks), and ages step once a
season in July, as saves do (it aged players a month at a time).

## One forecast for the graph, the AI and the upside meter

`development_outlook.py` now has one loop (`_expected_totals`) behind:
- `expected_overall_change` (AI development upside, decline watch), unchanged apart from the age step;
- `expected_rating_changes` (decline summary);
- `expected_display_path`, new: the same forecast, on the card's OVR scale, after each year. This is the graph's
  middle line.

The seven role scenarios still run the monthly model with more or fewer minutes, better or worse coaching, some missed
time and their own good and bad years, now routed through the inputs too; they set the low and high edges.

**Side effect on the AI (small):** stepping ages once a season, like the save does, nudges the forecast. Seed-7 save,
development upside before -> after: Dybantsa 25.3 -> 25.5, Peterson 18.4 -> 18.8, Boozer 16.7 -> 18.5, Flagg 11.9 ->
12.4, Beringer 10.6 -> 11.1, McNeeley 4.2 -> 4.3. Wembanyama's one-year forecast 1.0 -> 2.0. Veterans' yearly decline
0.1-0.2 smaller (Harden -5.0 -> -4.9). This is closer to what the season does.

**Two scales, on purpose:** the AI's forecast (+13 for Dybantsa over three years) is on the AI's hidden summary scale;
the graph shows the card's OVR, whose steps are smaller for players in the 70s. Same growth, different units.

## Speed

About 0.12 s per player (the team graph: about 2 s for a 15-man roster, read-only).

## Tests

- New `tests/test_development_projection.py` (8 tests): young players grow on the graph; the middle line matches a
  year of real development (group average, two seeds); the range contains the middle line and starts at the card;
  the middle line is the engine's forecast; a player out today projects at healthy minutes; no growth equals the card;
  the save is not changed; outside new ratings nothing is routed.
- Focused: `test_rating_scale_consistency`, `test_ai_player_value` pass. Browser tests `player_career`,
  `seasonal_clipboard` pass.
- Quick suite: 2,821 tests, no failures (190 slow tests left out). Full suite not run.

## Resume state

- Merged `origin/main` (conflict in `development_outlook.py`: kept main's `step_months` / `rows` options).
- One-season check done: `scripts/s2_multiseason.py run --seasons 1 --seed 7 --team MIA` on Azure, fetched to
  `output/dev-graph/season1`; compared by `output/dev-graph/season_compare.py` (rollover save, 2027-10-01, against
  the forecast over the same twelve months).
- Helper scripts: `output/dev-graph/devloop.py` (graph vs a year of real monthly development),
  `output/dev-graph/upside.py` (AI upside, run against `output/dev-graph/main_src` for the before numbers).
