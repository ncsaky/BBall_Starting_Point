# CONTENDERS-AND-COACHES-1205: contenders keep their rotation midseason; coaches judged fairly for injuries

Progress: 6/6 - done (merged 2026-12-05)

## The user's notes (2026-12-05, first season of the Knicks playtest save)
1. "AI GMs seem too eager to give up good players when they are contending" (MIN shopping McDaniels, BOS trading
   George, IND shopping Zubac, OKC trading Hartenstein). Fine in an offseason, not midseason while in the race.
2. "Good coaches getting fired for underperforming, but most of their underperforming could be attributed to injuries."

## What the save showed (copy of output/ui-playtest-1203/saves/nyk_470804206.json, 2027-01-31)
- Every contender's sale ran on luxury-tax savings: OKC (46-4) took +34 for Hartenstein, BOS +27 for George, CLE +33
  for Harden, IND +37 in the three-team deal. The shopping list put McDaniels, Zubac, Wendell Carter, Poeltl, Gordon
  up for "over the tax line". IND (30-19) and MIN (27-23) are labelled "exiting" by the projected window, so Zubac
  also read as "older than the team's timeline". The existing top-three protection did not reach these players.
- Coaches: Charlotte, Memphis and Phoenix fired theirs on Dec 1, 21 games in (real league: about two in-season
  firings a year). A key player's worth to the expectation is tiny: Booker 2.2 wins per 82, Gilgeous-Alexander 6.4
  (Stage 2 saves set the expectation from the Stage 2 net-rating forecast, but the worth still came from the first
  engine's strength scale).

## Plan
1. Trades: a team "in the race" this season (in season, 10+ games: top six in its conference, or .550+, or top
   eight at .500+; before 10 games its window label) keeps its rotation regulars (top seven by on-court value, or
   24+ projected minutes) through the deadline: tax savings count for nothing when one leaves, no close-call
   acceptance, and money/timeline/roster-shape reasons don't put him on the shopping list. Offseason unchanged.
2. Coaches: Stage 2 saves value each key player with the Stage 2 forecast (net rating without him). In-season reviews
   weigh the gap by how much of the season has been played (small samples are mostly luck).
3. Tests; season check on Azure.

Files: trade_tax.py, trade_ownership.py, coach_review.py, staff.py (in-season call), tests.

## Resume state
- Built: `trade_tax.in_the_race`, `race_regular` (seven best among 12+ minute players). User 2026-12-05: "don't make
  it a hard rule, just reduce its frequency". So when a regular leaves, the tax saved counts at 30% (50% for a
  tax-averse owner); close calls are allowed (only the old top-three rule refuses them). `RACE_KEPT_REASONS`
  (timeline, roster shape) filtered in `move_reasons`; the tax reason shops a regular only for a tax-averse owner.
  In-race teams count as contending for expiring veterans. `coach_review.player_worth` (on-court value
  over 50, minutes share, 0.55) replaces the strength-difference worth (8 key players, cap 30); `in_season_gap`
  (games / (games + 30)) used by the in-season review in `staff.py`.
- Tests: `tests/test_contenders_and_coaches.py` (8); the 18 related trade/coach modules pass (273 tests).
- Before/after: runs `cc1205-after` (the first, hard version) and `cc1205-soft` (the shipped version), plus
  `cc1205-before` (restarted with `data/canonical/injury_player_evidence_v4.json` copied in; it is local-only). One
  hands-off season each, seed 20261126, NYK hands-off, on Azure (`cc1205-before` from a scratch copy
  with the four files at HEAD, `cc1205-after` from this worktree); fetch to `output/cc1205/`. Compare with the
  scratchpad `compare.py` (midseason sales by .550+ teams, coach firings).

## Before/after seasons (same seed, NYK hands-off, Stage 2)
| | Old code | Hard rule (first version) | Softer rule (shipped) |
|---|---|---|---|
| Midseason sales of an 18+ minute player by a .550+ team | 0 | 1 (Atlanta, no tax) | 2 (Atlanta and Indiana swapping Alexander-Walker for Zubac; Indiana's tax-averse owner counted +13.8) |
| In-season head-coach firings | 3 (Feb 1 at 9-42, Mar 1 at 15-46, Mar 1 at 21-39) | 2 (Feb 1, Mar 1) | 1 (Mar 1 at 17-44) |

This seed's old-code season happened to be quiet on contender sales, so one season shows little about trades; the
evidence for the trade change is the playtest save (Harden +33, Hartenstein +34). Every season has the same one award
audit issue, old code included, so it is not from this change.
