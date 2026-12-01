# RATING-STEPS: even steps on the AI's hidden rating scale

Progress: 6/6 - done: scale smoothed, scorecards identical, three seasons compared, full suite passing

Owner: Claude (coordinator session, worktree `optimistic-elgamal-874c16`, branch `claude/project-priorities-3c0439`).
User, 2026-11-30: "Move to ratings" (first item of the fix order agreed for TEN-SEASON-2: finding 2, rating bunching).

## What the finding got wrong, and what is true

TEN-SEASON-2 finding 2 said ratings on screen bunch onto exact numbers and jump between them. Checked on the run's
saves with today's code:

- **The ratings on screen do not bunch.** Shown overall, offense and defense are a straight line in the model's
  fitted value (`impact_value.DISPLAY_LINES`), and they move smoothly: Cooper Flagg 83.0, 85.3, 89.7, 92.8, 95.0,
  95.9, 98.5 over seven seasons. The "two best players both 96.3" were two different players whose fitted values
  landed 0.004 apart (8.280 and 8.276, with nothing else in common: no shared rating, no shared ceiling). The twelve
  players between 85.7 and 87.0 really are that close in fitted value.
- **Evan Mobley sitting on one number for seven years is real**: his fitted value is 4.0 to 4.4 from age 25 to 32.
  That is the flat-growth question (finding 1's neighbour), not a scale fault.
- **The numbers in the finding that sat and jumped (69.3, 74.5 to 80.7, 79.5 to 74.7) were the hidden scale**: the
  overall / offense / defense number the AI reads (`player_attribute_summary`), which is the fitted value matched
  rank for rank to the opening-day league's old summary scale (`impact_value.mapped`). That scale is where the fault
  is, and it is in what the engine uses, not in what the user sees.

**The fault, measured on the opening-day table** (`mapshape.py` in the session scratchpad; 691 players):

| Scale | Example | Fitted value apart | Points on screen | AI points apart |
|---|---|---:|---:|---:|
| Overall | 4.00 to 4.38 (a shelf) | 0.38 | 1.1 | 0.2 |
| Overall | 4.43 to 4.74 (a cliff) | 0.31 | 0.9 | 2.3 |
| Overall | the second best to the best | 0.11 | 0.3 | 3.9 |
| Defense | 2.96 to 3.10 | 0.14 | 0.8 | 6.0 |
| Defense | 3.05 to 3.07 | 0.02 | 0.1 | 2.4 |

So a player crossed a gap in one summer and then sat on a shelf for years, and two elite defenders the screen calls
equal were 2.4 apart to the AI.

## The change

`impact_value.smooth_pairs`, applied in `build_tables` to the overall, offense and defense tables: each point of the
map becomes the average of the 8 players either side of it (fewer near the ends, so the best and worst opening-day
players stay exactly where they were). Averages of sorted lists stay sorted, so the map still only goes up, and
`mapped` and its inverse still agree. The game sim's own impact scale (`sim_impact`) keeps the exact rank match.

Not changed: any player's ratings, the fitted value, anything shown on screen.

## Effect

- Shown ratings: identical for every player (450 rostered on opening day, 448 in season ten).
- Hidden overall: moves 0.09 on average, never more than 1.0 (11 players by more than 0.5). Hidden offense: 0.08 on
  average, at most 0.7. Hidden defense: 0.17 on average, 7 players by more than 1.0, at most 2.2.
- On the top 60 opening-day players: the biggest jump across 0.1 of fitted overall goes from 3.4 AI points to 1.2;
  the flattest 0.3 goes from 0.15 to 0.44. Defense: 5.2 to 2.3, and 0.83 to 2.03.
- **Both scorecards are byte-for-byte identical** before and after (`validate-season-probabilities --runs 20
  --limit 200`; `scripts/calibration_report.py --games 150`): neither reads this scale, so game results are untouched.
  Only front-office decisions (who is cut, signed, extended, valued) can move.

## What this does not fix

The hidden scale still squeezes stars together, because the old summary scale it copies did: a 95 on screen
(fitted 7.8) is about 76 to the AI and an 86 (fitted 5.0) is about 72, four points apart, while four points lower
down is one point on screen. Smoothing the steps does not change that shape. Decisions that should separate stars
(the MVP vote, free-agent prices) would have to read the fitted value itself; that is finding 4 and finding 3's
ground, one decision at a time, each with its own check.

## Checks

- Focused tests: `tests/test_impact_value.py` (13, three new or replaced), overall scale, ratings model, player
  profile, caches: pass.
- Three hands-off seasons before and after (`scripts/season_almanac_run.py --seasons 3`, seed 20261126; summaries
  `output/speed3/steps_old_summary.json` and `steps_new_summary.json`). The old-code run stopped in season three's
  playoffs when the laptop's disk filled (99% full that day), so the comparison runs through three regular seasons
  and two summers:

  | | Old | New |
  |---|---|---|
  | Season one: best record, trades by the end of the regular season | 73 wins, 20 | 71 wins, 25 |
  | First summer: free-agent signings (average salary), extensions (average) | 51 ($11.5M), 24 ($30.7M) | 44 ($12.5M), 25 ($29.6M) |
  | Season two: best and worst record, trades | 69 and 15, 49 | 72 and 14, 47 |
  | Second summer: free-agent signings (average), extensions (average) | 52 ($11.8M), 20 ($25.7M) | 54 ($12.6M), 22 ($25.8M) |
  | Season three: best and worst record, trades | 64 and 17, 63 | 62 and 16, 57 |
  | Rostered players' shown overall, median and top tenth (season three) | 76.2, 82.0 | 76.1, 81.6 |
  | Champions | Thunder, Thunder, (run stopped) | Thunder, Thunder, Spurs |

  Season one's front-office moves differ from day one (the AI's numbers moved a little), so this is a different
  history from the first week on; the league's shape is the same. Free-agent salaries average about a million higher
  in both summers, which is in the direction finding 3 wants but too small to call.
- Full suite (laptop, two workers): 2,924 tests, all passed.

## Resume state

- 2026-11-30: done and committed. The follow-on (decisions that should separate stars reading the fitted value) belongs to findings 3 and 4.
