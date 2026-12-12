# RFA-BOOKKEEPING: restricted free agent gaps from the CONTRACT-GAPS replays

Progress: 4/7 - waiting for the coordinator's OK to run one-summer replays

Owner: Claude (side session started by the coordinator, worktree `beautiful-villani-b71d13`, branch
`claude/beautiful-villani-b71d13`). Commit on this branch only; the coordinator merges after the full GitHub suite.

## Objective
The four follow-ups in `docs/agents/tasks/contract-gaps.md`: summer planning ignores a team's own unsigned restricted
free agents; a renounced offer stays "tendered"; a tendered player signed a two-way elsewhere; cheap restricted free
agents may take the one-year offer more often than real ones.

## Boundaries
- AI-only rules; the user's team gets a warning, never a new block. Ratings untouched.
- At most two heavy jobs on the laptop; ask before any replay. No cloud runs. Disk is tight (about 6 GB free): one
  replay's saves at a time.

## Done so far (code and tests; not yet measured)
- `offseason_decisions.open_tender_ids`: a team's unsigned restricted players. Counted as taken places by the signing
  plan (`contract_protection.roster_signing_plan`, never chosen as the cut), the second-round two-way pass
  (`two_way.ai_fill`) and the late-summer invite to compete (`camp.place_invites`). Signing one of them is planned as
  before.
- A player who took his qualifying offer this season is cut like a young first-rounder (last), at camp and in the
  in-season release.
- Renouncing withdraws the offer (`cap_ledger.renounce`); the user's Renounce preview says so.
- The first-day renouncing for cap room takes an offer back only when the room needs that hold too (summer plans
  already left restricted players alone).
- Two-way signings settle the offer; computer teams can't two-way another team's restricted player; the user sees a
  warning on the free-agency card and in the confirm box.
- `tests/test_rfa_bookkeeping.py` (13 tests) and 83 tests in five related modules pass. Full suite not run.

## Findings so far
- The two-way case: in the base three-season run (`output/evening-base/before`, season 3) Chicago renounced Najai
  Hines on June 30, a day after the offer, and Asa Newell the same way; both records still said "tendered". To confirm
  in a replay that this is what let Dallas sign him.
- One-year offers, real 2023-26 standard offers (`data/research/offseason_decisions_2023_2026.json`): 4 of 53 took
  it; minimum-level ones (at most 1.5 times the minimum) 1 of 23.

## Resume state
- Asked the coordinator for replays (up to 6, one at a time, about 5 min each) and a test run of about 10 modules.
- Replay and counting scripts are in the session scratchpad (`rfa/replay.py`, `rfa/report.py`). "Before" code is the
  main checkout at 7923177c. Run from a code root:
  `PYTHONPATH=src:scripts python replay.py <phase save> <out dir> <year>-10-31 <result.json>`, with the phase saves
  `season_0{1,2,3}_regular_end.json` (summers 2027, 2028, 2029). Delete each out dir after its run.
- Then: compare cheap one-year acceptances (the trace records why each talk failed), write the report here, move the
  board row to review.
