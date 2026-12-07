# RATINGS-UNLISTED-1204: players on no analyst list count as just outside the lists

Progress: 5/5 - merged 2026-12-04 (user: "Yes, merge it")

Owner: Claude (side session, in the UI playtest worktree `BBall_codex_ui_playtest_1202`).
User, 2026-12-04: "Yes, apply it" (on the proposal after Porziņģis rated 85.7, 12th).

## Files (only these)
- `scripts/fit_analyst_anchor.py` (`unlisted_gap`), `scripts/fit_base_rating_corrections.py` (wording, version)
- `data/canonical/analyst_anchor.json`, `data/canonical/base_rating_corrections.json` (rebuilt)
- `tests/test_base_rating_corrections.py`, `tests/test_power_rankings.py`, `tests/test_team_strength.py`
- this note

## The rule
A player on none of ESPN's, The Ringer's or the Nerd Sesh redraft list, under 35, whose measured impact and skill value
both exceed the "just outside the lists" level (+2.10 per 100 possessions), is pulled 60% toward it. Lowering only;
no minutes exemption. The value formula was not refitted. The 89 listed players' corrections are unchanged (the
committed files reproduced exactly before the change).

## Effect (opening day, 15 players, rank among 691)
Porziņģis 85.7->80.3 (12->58), Jerome 81.7->79.0, M. Robinson 81.1->79.5, Quickley 81.0->79.1, Reed 80.7->80.4,
Mamukelashvili 79.8->78.3, Isaac 79.7->78.0, Jaylin Williams 79.6->78.7, R. Williams 79.6->79.1, Bitadze 79.6->79.4,
Gafford 79.3->77.9, Ware 78.9->78.8, Gillespie 78.7->78.1, Payton 78.3->77.8, Kornet 77.9->77.4.
Porziņģis and Jerome hit the 10-grade-point limit on one side. Porziņģis is already flagged contract-only (never
plays), so for him this changes the card only.

## Checks (Stage 2, f4a27dee without and with this change)
- Full suite: 3,525 Python tests, 2 failures. `test_team_strength` (Porzingis out now costs about 0.3 team strength,
  threshold 0.5 -> 0.2) was this change; fixed. `test_trade_finder_preserves_untouchables_and_bounded_multi_asset_packages`
  (Curry gets 4 candidates, expects 0) fails the same way without it, in the main checkout too: **open, not fixed here**.
- Betting odds (300 games): Brier .1952 -> .1954, log loss .5719 -> .5728, spread miss 4.41 -> 4.41, total miss
  6.66 -> 6.59. Market .2077 / .5977.
- Real stats (1,230 games): 21 of 21 league numbers in band both ways. Per-player per-36 miss: points 2.11 -> 2.11,
  three attempts .67 -> .71, others within .01.
- Existing saves read the starting inputs from the repo file, so they pick up the change after a server restart too
  (their development stays on top). Not only new saves.
- The fit scripts need the Basketball Index store and analyst lists from the main checkout.
