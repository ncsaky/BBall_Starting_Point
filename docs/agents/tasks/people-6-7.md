# Players as people, parts 6 and 7 (PEOPLE-6-7)

Progress: 7/7 - done; in review (report in players-as-people-build.md)

Owner: Claude (side session started by the overnight coordinator on 2026-12-01; branch `claude/sleepy-feistel-a19319`).
Design: `players-as-people-design.md` sections 6, 8, 9. Report goes into `players-as-people-build.md`.

## Objective

1. Part 6: each team's name as a place to play (all 30), into free agents' interest, re-signing and agencies;
   separate from the general manager's own reputation.
2. Part 7: AI teams' players act on the mood ladder silently; the AI front office answers by rule (trade-pressure
   list, suspensions); new routes onto the list; league news at public stages for known players at the reference rate.
   Feuds only if part 5 has merged into main by then.
3. Tune frequencies with a multi-season hands-off run on the Azure pool.

## Boundaries

No rating or play changes from morale; trade AI acceptance rules untouched beyond the trade-pressure list; avoid
`trade_talks.py`; no heavy jobs on the laptop; one full suite on GitHub Actions at the end.

## Steps

1. Read design, build notes, code (done)
2. Part 6 code (done)
3. Part 6 tests and commit
4. Part 7 code
5. Part 7 tests and commit
6. Azure hands-off seasons, tune, report counts
7. Full suite on GitHub Actions, report, board to review

## Questions for the user

(none yet)

## Resume state

- 2026-12-01 night: part 6 built (`team_place.py`), focused tests in `tests/test_team_place.py`.
- 2026-12-01 late: parts 6 and 7 committed (5d273812, f621dfc4, e00fea40). Focused tests: 220 related tests pass
  (one slice-4 test updated on purpose), 34 browser tests. Local check of six simulated weeks on a new Cleveland save:
  no crash, 52.9 processor seconds with the new checks against 50.8 without. Azure jobs `people67a` (seed 20261201,
  MIA) and `people67b` (seed 77, DEN), 3 seasons each, queued; they fetch only `people_counts.json` and `run_meta.json`
  into `output/people67a|b/`. Next: read the counts against the reference table, tune, then the full suite.
- Round 1 (Azure, two 3-season runs, results in `output/round1/`): direction complaints doubled from season two
  (public complaints 17/32/26 and 11/29/27), public requests 0/3/3 and 0/2/8 all by stars, no suspensions, nobody
  calmed off the list. Fixes committed in 0acc6328 (summer fresh start, softer new routes, starter-level players may
  ask out). Round 2 jobs `people67c`/`people67d` running.
- 2026-12-02: rounds 2-4 run and tuned (see the build file); full suite on GitHub Actions passed on 3d06da6a; final
  small tightening (who refuses to play) checked with focused tests. Board row set to review.
