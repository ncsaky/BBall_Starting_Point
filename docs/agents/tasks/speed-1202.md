# SPEED-1202: a month of Stage 2 simming in 10-20 seconds

Progress: 7/7 - done, at review

Owner: Claude (side session started by the coordinator, branch `claude/determined-diffie-5200a9`, worktree
`quirky-gates-160c4e`). Requested 2026-12-02 (user's most important UX item). Not merged.

**TL;DR**
- **Every month is 10-17% faster with exactly the same results** (identical saves in all six checked runs, plus a
  whole January with the self-check mode on). A season-one November in the game window: 35 → 29 s warm, 47 → 38 s
  right after the game starts. January (trade season): 100 → 84 s warm.
- **The 10-20 s target is not reached.** November is close-ish; December-February are 2-4 times slower than November
  because of the AI trade market, and the user asked (2026-11-22) not to cut how many trades the AI considers. The
  last section says what reaching it would take.
- **Later seasons are not twice as slow in this career:** season three's November is about 1.1× season one's (one
  click against three; per day about 1.3×). What grows is listed below; the biggest grower (the backup written before
  each save) is a safety feature I left alone.

## How it was measured

- `scripts/speed_month_probe.py` plays the month the way the game window does: the GUI's own `advance_save` action
  with `days: 31, interactive: true`, under the live progress feed (each event turned into JSON as the server does),
  headless switch off (the dashboard is built and the previous-save backup written), stopping where the game stops
  (rookie-option deadline, a starter's injury) and clicking on, as a player would. Stopwatches around ~70 functions
  give each part's own time.
- **Cold** = a fresh process (the game server just started). **Warm** = the same process has just simmed the
  previous week (a player clicking month after month).
- Brooklyn, seed 20261126. Season one: a new save (Stage 2, the default). Season three: the 2028-29 rollover save of a
  two-season Stage 2 run made for this task on Azure. Months: Nov 1 + 31 days; January = Jan 3 + 31 days.
- Laptop, old code (commit 4aba5a7f, from a sibling worktree) and new code back to back, one job at a time. Other
  chats were running jobs during part of it, so treat single numbers as ±10%; the before/after pairs ran together.
  (Azure was fully booked by other chats all afternoon.)
- Identity check: the whole end-of-month save compared (only the random snapshot id and history bookkeeping left out).

## Before / after (seconds for the month, laptop)

| Month | Cold before → after | Warm before → after |
|---|---|---|
| Season one, November (3 clicks: rookie-option stop, injury stop) | 46.5 → 38.2 (-18%) | 34.8 → 29.2 (-16%) |
| Season three, November (1 click) | 52.9 → 51.1 (-3%) | 37.3 → 32.8 (-12%) |
| Season one, January (2 clicks) | 117.9 → 109.2 (-7%) | 100.5 → 83.8 (-17%) |

All six: identical saves. The cold season-three gain is small because a fresh process spends ~18 s building the league
the first time (ratings model, draft class, Stage 2 inputs), which this pass did not touch.

**Where the time goes, warm, before → after (seconds):**

| Part | S1 Nov | S3 Nov | S1 Jan |
|---|---|---|---|
| AI trade searches | 5.5 → 4.5 | 8.4 → 6.5 | 49.7 → 40.9 |
| AI whole-league valuations (team plans, market setup, live re-checks) | 9.3 → 7.2 | 8.2 → 7.5 | 21.1 → 17.0 |
| AI applying trades, extensions, staff | 0.7 → 0.4 | 0.6 → 0.3 | 3.7 → 1.2 |
| Games (Stage 2 game, preparation, recording) | 4.3 → 4.5 | 4.3 → 4.5 | 4.1 → 4.2 |
| Daily routine (health, minutes and roles, team plans, rosters, waivers, table refresh) | 5.3 → 5.1 | 7.8 → 6.6 | 8.2 → 8.6 |
| League rebuilds from the save | 2.3 → 2.0 | 1.1 → 1.3 | 7.1 → 6.4 |
| Players-as-people, owner, talks, social | 0.1 → 0.1 | 0.1 → 0.1 | 0.1 → 0.1 |
| Saving and reading the save file | 1.1 → 1.5 | 1.9 → 1.9 | 1.4 → 1.4 |
| Live cards during the sim | 1.7 → 0.4 | 1.6 → 0.3 | 1.4 → 0.5 |
| Dashboard after the click | 2.4 → 2.0 | 1.2 → 1.1 | 2.0 → 1.9 |
| Other | 2.1 → 1.5 | 2.1 → 2.5 | 1.7 → 1.7 |

(Small ups and downs of a few tenths are noise from the busy machine.) The Stage 2 game itself is fast: about 16-19
ms a game, 4 s a month. Players-as-people and owner checks cost almost nothing.

## What changed (all exact: same inputs, same answers, just not worked out again)

1. **Player rating summaries remembered for the whole session** (`save.player_attribute_summary`). The summary (OVR,
   shooting, defence ...) was remembered only within one sim click, so every click, every dashboard and every "what
   if" started over. Now one memory for the process, keyed by every input (the key gained the season, which the
   analysts' pull fades by, and wingspan, which the impact fit reads), plus a per-league shortcut that skips building
   the key when the same rating index and equal inputs come back.
2. **The trade search's "does he fill our needs" lookups** (`transactions._need_features`): ~230,000 times in a
   January, each pickled the player's whole record and ratings. Now kept per league view for the same player record
   (same rule as the game's own per-view feature cache; dropped whenever ratings are re-derived).
3. **The morale check after an AI trade** built its "what if" league without the league's rating index, so every
   rating lookup rescanned all ~40,000 rating rows (`trade_morale.hypothetical_league`). It now shares the index
   (only the index; see the note below).
4. **Trade-market on-court values**: each player's fitted-impact prediction remembered by its inputs
   (`impact_value._remembered_prediction`) instead of re-predicting ~700 players on every market build.
5. **Development forecasts** (the AI's "upside" for young players) reuse each player's already-derived current
   ratings (`ratings_model.derived_traits_for`) instead of deriving them again for every forecast.
6. **Contract pricing** (extension and free-agent market) reads the player numbers without the court-zone part, which
   it never used (checked equal for every player on two league dates).
7. **Valuation features** looked up once per player per market build instead of twice.
8. **Live cards during the sim**: the team-identity panel (display only, never saved) is worked out once a week of
   the sim and after any roster move, not for all 30 teams every simulated day.
9. Small: the analysts' rating table no longer resolves its file path on every call (~25,000 a month); a few hot
   helpers stop re-running an import statement hundreds of thousands of times.

Self-check: `NBA_GM_RUNTIME_AUDIT=1` recomputes every hit of the new caches and stops on a difference; a whole
January ran clean. Tests: `tests/test_speed_1202_exact.py` (9 tests: memo hits equal fresh results, every input change
is a miss, private copies, the prediction memo, the need-feature cache following changes, the morale league).

## Why later seasons are slower (season three against season one, per simulated day)

- **AI trade searches** grow most (more market days with deals and more listed players: 4 searches in season three's
  November against 3).
- **The daily table refresh** costs 22 ms a call against 5 ms (copying bigger injury, transaction and stats tables
  ~3 times a day), and the **roster checks** about four times as much.
- **The backup before each save** (`save_recovery.preserve_previous_save`): it copies and zips the save plus its
  history database (63 MB in season three, ~350 MB by season ten) on every click: about 1 s a click in season three,
  ~5 s by season ten. Left alone: it is the "previous save" recovery copy. Options for the user: back up at most once
  every few minutes, or keep only the save file's previous copy and back up the database less often.
- **Reading the save file** (19 MB in season three) about 0.2 s per read, ~7 reads a click.
- In the career made for this task, season two's and three's Novembers were not twice season one's (the earlier
  "95 s by season three" was one seed on a shared Azure machine); the months that really hurt are December-February.

## Found on the way (not changed)

- **Results depend on the folder the game is installed in.** The same save and seed gave a different January (Jan 1
  extension prices differ by a few percent, then the league drifts) when the same code ran from a copy in another
  folder. The cause is somewhere a file path enters a key or a seed (not found in the time I gave it; candidates:
  the ratings `inputs_key` is a resolved path, stage 2 caches keyed by `str(root)`). Harmless for play, but speed
  checks must run old and new code from equivalent folders (the probe does, via a sibling worktree).
- **The morale "after" league has no ratings model** (`trade_morale.hypothetical_league` drops every key starting
  "_", including `_ratings_model`), so star detection after a trade uses the old summary formula while "before" uses
  the fitted one. Kept as is to stay exact; worth a deliberate fix.
- The GUI starts a separate sim-recap request after the month click; not timed here.

## What reaching 10-20 s would take

The remaining time is spread over real work; no single exact trick is left worth more than a few percent.

1. **The AI trade market (half of a January, 40 s).** Without cutting what the AI considers (user, 2026-11-22), the
   architectural route is to run each market day's searches in parallel worker processes (the AI-to-AI search and
   the offers-to-the-user search are independent; the package evaluations per target are too) and merge results in
   a fixed order so outcomes stay identical. A few days' work; would cut that half by roughly the core count.
2. **One live league kept in memory** instead of rebuilding it from the save and re-valuing the whole league after
   every change (the earlier month-speed notes' item 1): removes most of the 7-17 s of valuations and rebuilds.
3. **The backup before each save**: the user's call (above).
Even with 1 and 2, December-February would likely stay around 30-40 s on this laptop; November would reach ~20 s.

## Files

`src/nba_gm_data/save.py`, `transactions.py`, `impact_value.py`, `ratings_model.py`, `development_outlook.py`,
`contract_ai.py`, `trade_morale.py`, `sim.py` (cache invalidation line), `trade_tax.py`, `trade_injury.py`,
`trade_stars.py`, `trade_targets.py`, `trade_wants.py`; `scripts/speed_month_probe.py`; `tests/test_speed_1202_exact.py`.
Overlaps with other chats today: `transactions.py` / `team_planning` area (the AI's team-strength chat) and `save.py`
(several chats); my edits are local to the functions named above.

## Resume state

- Done. Probe outputs in `output/speed1202/` (git-ignored; `final/` holds the before/after runs). Old-code worktree
  `../speed1202-base` (detached at 4aba5a7f) can be removed after review (`git worktree remove ../speed1202-base`).
- Tests: quick tier 3,211 tests, 0 failures. Full suite on GitHub Actions, first run (commit eb54afa3): 2 failures in
  `tests/test_advance_runtime_reuse.py` (slow tier): the new per-league rating-summary shortcut compared a player's
  shooting record and development totals by object, so an in-place edit returned the old summary. Fixed (the shortcut
  keeps a copy of its inputs; same for the trade-search feature cache), new test for it, January/November rechecked
  identical. Second run (commit d491e6af): **PASSED, 3,402 Python tests and 77 browser test files, 0 failures**.
- The two earlier commits on the branch lack the co-author line (WIP commits); squash on merge if wanted.
