# OWNER-FOLLOWUPS: the user's follow-ups to the owner, job and reputation feature

Progress: 8/8 - done, in review: game matches real turnover over 24 Stage 2 league-seasons; full suite passed

Owner: Claude (side session, branch `claude/owner-followups-e90bed`). Started 2026-12-01 from the user's answers to
item 11 in `overnight-questions-2026-12-01.md`. Stage 2 saves only. Not merged; the coordinator reviews.

## Objective

1. (11b) Remove the press conference feature for now.
2. (11b) Relabel the owner meter; propose grounded starting values (flagged for the user).
3. (11d) Real start years for Koby Altman, Lawrence Frank and Tim Connelly.
4. (11e) Rare in-season firings of AI general managers, calibrated to real front-office changes (rate, timing and
   tenure spread), measured with a multi-season run on the Azure pool.

## Boundaries

- `owner.py`, `general_managers.py`, `job_market.py`, `save.py` (press-conference gates, meter start), `app_actions.py`
  (settings), `gui/home-front.js`, `gui/app-season-cards.js`, `gui/app-league-modals.js`, `gui/app-modal.js`,
  `gui/executives.js`, tests, `scripts/probe_gm_turnover.py`, `data/research/front_office_*`.
- Not the new-save screen (a parallel chat unhides its fields), beyond the meter's name if it names it.

## Steps

1. Read the feature, start the research.
2. Remove press conferences.
3. Relabel the meter; starting values.
4. Start years.
5. Research numbers (real changes per season, in-season share, tenures).
6. In-season firings; calibrate offline.
7. Multi-season Stage 2 run on Azure; sim against real.
8. Tests, GUI check, report, board row.

## Report (2026-12-01)

TL;DR: press conferences are gone, the Owner bar is now **Job security** and starts every job at 66 (a honeymoon,
adjusted once for the owner's patience and the roster), the three missing start years are real ones, and AI general
managers can now be fired in mid-season. Over 24 simulated Stage 2 seasons the league turns over like the real NBA
since 2006: 5.0 jobs a season (real 4.8), 1.5 of them in mid-season (real 1.5), median stay 4 seasons (real 4).
**The starting values were confirmed by the user on 2026-12-02 ("Keep 66").**

### 1. Press conferences removed

- The Settings switch is gone, nothing queues a press event (trades, staff changes, season's end, the rare "heated
  clip" story), and nothing moves the owner meter except the owner feature itself.
- In the game window press conferences were only that switch (off by default); the press room itself lived in the
  retired text version. The code stays, dormant behind one line (`PRESS_CONFERENCES_AVAILABLE` in `save.py`), and its
  tests still run with it switched on, so bringing it back costs nothing.

### 2. The meter: name and starting values (confirmed by the user 2026-12-02)

Name. Three candidates: **Job security**, Owner's trust, Owner's patience. I picked **Job security**: it says what is
at stake (your job), matches the Your Job page ("Job security: Secure / Under review / Ultimatum"), and reads well next
to Locker room, Coach trust and Fans. It is coloured by its stage (green secure, amber under review, red ultimatum),
on Home and in Team > Identity > Morale. It is hidden when nothing moves it (today's engine, or the owner feature off):
with press conferences gone, the old Owner bar would have been a number that never changes.

Starting values. Today's 56 (new save) and 60 (new job) came from the generic owner-confidence number every team got
before the feature existed, not from anything about a new job. Run through the real meter code
(`scripts/probe_owner_meter.py`), a start of 56 or 60 sits close enough to the line that a general manager with **two
bad years after taking over is fired after year two**: the protected first season can leave him right at the edge.
Real general managers who get fired have usually had three or four seasons (median tenure at exit: 4).

Proposal, built: **every new job starts at 66, a new save included** (a new save is a new job). At the first owner
meeting (opening week, when the forecast exists) it moves once:

| First meeting | Move |
|---|---|
| Patient owner (patience 60+) | +4 |
| Impatient owner (under 38) | -4 |
| Inherited a weak roster (under 35 expected wins): "he knows it is a rebuild" | +4 |
| Inherited a contender (55+ expected wins): "he expects results now" | -4 |

So the start ranges from 58 (impatient owner of a contender) to 74 (patient owner of a rebuild). It shows in "What
moved it" as "first meeting: ...". Thresholds are unchanged (secure 45+, under review 30-45, ultimatum below 30).

Worked table (stage after each season, S/R/U, and the meter; the owner's middle plan each year):

| Career | Start 56 (old new save) | 60 (old new job) | 58 (impatient, contender) | **66 (new default)** | 74 (patient, rebuild) |
|---|---|---|---|---|---|
| Misses the plan by a little every year | R36 U16, fired after 3 | R40 U20, fired after 3 | fired after 3 | S46 U26, fired after 3 | S54 R34 U14, fired after 4 |
| Misses badly every year | fired after 2 | fired after 2 | fired after 2 | R36 U7, fired after 3 | R44 U15, fired after 3 |
| Average (misses, meets, misses...) | swings in and out of review | mostly secure, one review | in and out of review | always secure (50-65) | always secure |
| Two bad years, then good | fired after 2 | fired after 2 | fired after 2 | R39 U12, then back to secure | S47 U20, then secure |
| Good every year | secure | secure | secure | secure | secure |

### 3. Start years

Koby Altman (Cleveland) **2017** (interim GM June 19 2017, permanent July 24 2017, president January 2022); Lawrence
Frank (Clippers) **2017** (took over basketball operations from Doc Rivers on August 4 2017); Tim Connelly
(Minnesota) **2022** (hired May 23 2022). Sources: Basketball-Reference team executives pages and Hoops Rumors'
longest-tenured list (September 2026), in `data/research/front_office_current_tenures_2026.csv` and the
`decision_maker` lines of `front_office_reputations_2026_11.json`. One thing I could not confirm: Basketball-Reference
notes Frank serving a six-month suspension in 2026-27 with Trent Redden as interim; the game keeps Frank.

### 4. In-season firings

Real history (`data/research/front_office_changes_2006_2026.csv`: 95 changes of the top basketball decision-maker,
July 2006 to now, with dates and sources; tenures recomputed from the dates because the column the research produced
was wrong for 37 rows):

- **4.8 changes a season** (median 5, range 2 to 11; 2012-13 had 11).
- **1.5 a season during the regular season, 30% of all changes**: more than "rare". None during the playoffs. By
  month: 7 in November-December, 2 in January, 6 in February (around the deadline), 5 in March, 10 in the last weeks
  of the regular season (April). About two thirds of the in-season ones were firings; the rest were people pushed
  aside or stepping down (Hinkie, Olshey, Schlenk, Magic Johnson).
- **How they left**: fired 45%, reassigned or demoted 23%, resigned 18%, the rest contracts not renewed, other jobs,
  retirements.
- **Tenure at exit**: median 4 seasons, mean 5.9, middle half 3 to 7. One season 7%, two to three 27%, four to six
  38%, seven to nine 11%, ten or more 17%.

What the game does now (`general_managers.py`):

- Once a month from December to April, an AI general manager past his first season can be let go: a small chance
  that grows with hot-seat pressure (a season collapsing against its forecast), plus a rarer one for any team not
  beating its forecast ("the owner wanted a new direction"). Weighted by month as above; never on deadline day, never
  in the playoffs. The job is filled at once from the candidate pool (real teams name an interim), or offered to you
  if you are between jobs. The news says why.
- The summer review now scales with seasons in the job: owners rarely move in a general manager's second or third
  season, judge hardest in the fourth to sixth, and no longer go easy on a ten-year man without a title (before, he
  was 40% safer than anyone).
- Fixed in passing: a general manager hired in November or December was dated a season late (his first season
  counted as the next one). Hires now date their first season from the hire date.

Calibration, first offline (`scripts/probe_gm_turnover.py`, a model of the review rules with no games played),
then in real Stage 2 leagues (below). Offline, final settings, 200 runs x 40 seasons:

| | Real 2006-07 to 2024-25 | Game rules (offline model) |
|---|---|---|
| Changes a season | 4.8 | 4.8 |
| In season | 1.5 (30%) | 1.6 (34%) |
| Tenure at exit, median / mean | 4 / 5.9 | 5 / 6.6 |
| Middle half | 3-7 | 3-8 |
| 1 season / 2-3 / 4-6 / 7-9 / 10+ | 7% / 27% / 38% / 11% / 17% | 3% / 28% / 34% / 14% / 21% |
| Before this change | | about 4.1 a season, all in the summer |

**Measured in the game** (`scripts/probe_gm_seasons.py`): hands-off Stage 2 leagues from today's save, the coach
setting minutes, the user's own owner switched off so only the 29 AI general managers are measured (counts scaled to
30 teams). Three leagues of eight seasons each on the Azure pool (seeds 31-33; a fourth failed to copy its code and
was not rerun), final settings:

| | Real NBA, 2006-07 to 2024-25 | Game: 24 Stage 2 league-seasons |
|---|---|---|
| Jobs changing a season | **4.8** (median 5, range 2-11) | **5.0** (median 5, range 0-8) |
| In mid-season | **1.5 a season (30%)** | **1.5 a season (30%)** |
| Mid-season, by month | Nov-Dec 7, Jan 2, Feb 6, Mar 5, Apr 10 | Dec 3, Jan 7, Feb 4, Mar 8, Apr 13 |
| Tenure at exit, median / mean | **4 / 5.9** | **4 / 6.0** |
| Middle half of tenures | 3-7 | 2-7 |
| 1 season | 7% | 5% |
| 2-3 seasons | 27% | 34% |
| 4-6 seasons | 38% | 36% |
| 7-9 seasons | 11% | 11% |
| 10+ seasons | 17% | 14% |
| Fired / stepped down or retired | 45% fired, 21% resigned or retired, the rest reassigned or other | 82% fired, 18% stepped down |

Notes:
- The game has no "reassigned" or "contract not renewed"; those real exits (about a third) show as firings.
- One league had a season with no changes at all (2029). Real history's quietest years had 2. With 24 seasons and an
  average of 5, one such year is unremarkable.
- The game's first check is December 1 (looking back on November), so November firings land in December; the real
  year's few November-December changes show as December or January.
- How it got here: the first local league (old settings) fired 0.7 a season in mid-season; replaying the odds on its
  own results confirmed the code worked and the offline model ran hot. Two more leagues then overshot (2.1); the final
  odds pool all runs. Those runs also found a dating bug (a hire on the April 1 check counted from the next season),
  fixed.

### Checks

- Focused tests: `tests.test_general_managers`, `tests.test_owner_job` (30 pass), the press-conference tests in
  `tests.test_foundation`, `tests/home_front.test.cjs`.
- Browser tests: 556, 555 pass, 1 skipped, 0 fail.
- Quick suite (`--quick --workers 2`): 2,989 tests, 0 failures, 81 skipped.
- **Full suite on GitHub Actions** (after merging main at 38c4850f, commit b056ceac): 3,191 Python tests, 0 failures,
  86 skipped (all for standing reasons); 75 browser test files, 0 failed.
- In the game (fresh Stage 2 save as Atlanta, my own preview server): Home shows "Job security 66" in green; Settings
  has no press conferences row; opening night set the owner's plan (patience 55, 42 expected wins: no first-meeting
  move, so still 66); League > Executives > Your Job reads "Job security: Secure (first season, protected)". With the
  test save's meter set to 40 the bar turns amber on Home and in Team > Identity > Morale. Screenshots in the shared
  notes folder, `owner-followups-shots/`.
- Speed: the new monthly check is a few dictionary lookups per team; no measurable cost.

### Not done / for the coordinator

- The new-save screen still says "Owner and job security" (the setting's name, not the meter's); left for the chat
  making Stage 2 the default.
- Settings > Game has no "Owner and job security" switch in the pop-up (the design mentions one); not touched here.
- Season slides have a "Coach on the hot seat" story that reads every team's owner-confidence number; for AI teams
  that number never moves, so the story never fires. Harmless; worth removing or pointing at coach reviews later.
- `.claude/launch.json` had a local `owner-followups-preview` entry for the check; removed again.
- Azure: when I stopped my first two Azure leagues (old settings) the remote side kept going, and switching those two
  machines off was refused by the safety check. They ran to the end on their own (a couple of machine-hours) and
  were then reused for the final runs; nothing is left running.
- The soak's audit reports "active players neither rostered, free agents, retired, nor unsigned draft rights" from
  the first day of every run (before any of this code acts); not from this work.

## Resume state

- 2026-12-01: started. Research subagent building `data/research/front_office_changes_2006_2026.csv`.
- 2026-12-01 later: items 1-4 built and committed; GUI checked; browser tests pass. Waiting on Azure runs
  `gm-seasons-s11` and `gm-seasons-s12` (8 Stage 2 seasons each, `scripts/probe_gm_seasons.py`), plus a local
  one-season trial in `output/gm-seasons/local-smoke`. Then: analyze, quick suite, board row to review.
- 2026-12-02: final settings measured on three Azure leagues (`output/gm-seasons/v3-s31..33`); main merged in; full
  suite passed on GitHub Actions. In review; not merged.
