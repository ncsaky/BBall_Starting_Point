# RFA-BOOKKEEPING: restricted free agent gaps from the CONTRACT-GAPS replays

Progress: 7/7 - done, at review

Owner: Claude (side session started by the coordinator, worktree `beautiful-villani-b71d13`, branch
`claude/beautiful-villani-b71d13`). Commit on this branch only; the coordinator merges after the full GitHub suite.

## Report (2026-12-12)

**TL;DR**
- Computer teams now keep a roster place for a restricted free agent who hasn't signed, and renouncing a player takes
  his qualifying offer back. The three reported cases are gone in replayed summers.
- Players took the one-year offer more often than real ones. One cause was a plain mistake (price rounding). With it
  fixed, replays show 2 of 24 (8%), the real rate, on a small sample.
- The full test suite has not been run.

**What was wrong**
1. Signing plans ignored a team's own unsigned restricted free agents. Portland filled its roster; Amari Allen took
   his offer and was then cut with $3.2M owed.
2. Renouncing didn't withdraw the offer. The Clippers (Asa Newell) and Chicago (Najai Hines) renounced players on
   June 30, soon after offering, and both records still said the offer was out.
3. The Dallas two-way case was the same cause: Chicago had renounced Hines on June 30, and Dallas signed him July 6.
4. When the team's last offer equals the one-year offer, its price is rounded to $0.1M. The owner's payroll check
   counted the rounding as new money and could refuse (Thomas Sorber: $11.0M against $10.96M).

**Replayed summers 2027-2029** (computer teams, Brooklyn hands-off; before = `7923177c`, after = `5f27cc85`,
rounding fix included):

| | before | after |
|---|---|---|
| qualifying offers | 24 | 24 |
| re-signed with his team | 16 | 21 |
| took the one-year offer | 5 | 2 |
| left on an offer sheet | 1 | 1 |
| renounced, record still said the offer was out | 2 | 0 |
| signed to a two-way elsewhere while the record showed an offer | 1 | 0 |
| took or signed, then cut with money owed | 1 | 0 |
| all paid camp cuts (money owed) | 12 ($52M) | 14 ($54M) |

No computer team ended a replay with more than 15 standard players.

**About the paid cuts.** They differ player by player between the two versions, mostly on teams with no restricted
player that summer (knock-on differences). The count includes a cut that another team then claimed, where nothing is
owed: in the new runs that is Oso Ighodaro ($3.67M, Clippers, claimed by Sacramento), so 13 ($50M) actually cost
money. The "before" runs did not record claims. Of the other two cuts by teams with a restricted player in the new
runs, Sacramento's (Maxime Raynaud, 2027) also happens before the change. Washington's (Isaiah Crawford, 2027) is
new; its restricted player signed on June 30, the first market day, and why it cut Crawford was not traced.

**One-year offers against real 2023-26** (`data/research/offseason_decisions_2023_2026.json`, standard contracts):

| | real | before | after |
|---|---|---|---|
| all offers | 4 of 53 (8%) | 5 of 24 (21%) | 2 of 24 (8%) |
| near-minimum offers (at most 1.5 times his minimum) | 1 of 23 (4%) | 3 of 12 | 2 of 12 |

Without the rounding fix (`39502a6d`) the same summers gave 4 of 24. In both cases left (Amari Allen, Najai Hines,
2029) the team's own checks refused the longer deal, not the player. Those deals are fully guaranteed for several
years, so the checks were left alone.

**What changed**
- Computer teams only. A restricted player still unsigned holds a roster place in signing plans, the second-round
  two-way pass and the late-summer camp invite. A player who just took his offer is cut like a young first-rounder.
- On the first market day a team withdraws an offer for cap room only when the room needs that hold too.
- Renouncing withdraws the offer (yours too, and the Renounce box says so). Computer teams can't two-way another
  team's restricted player; you get a warning, not a block. Any two-way signing settles the offer.
- The rounding fix: a price within $50K of the qualifying offer counts as the offer's own money.
- No random streams changed. Later results differ where signings differ.

**Tests:** 168 tests in 12 related modules pass with the final code, including `tests/test_rfa_bookkeeping.py` (16).
The full suite has not been run. The on-screen warnings were not checked in the game.

## Objective
The four follow-ups in `docs/agents/tasks/contract-gaps.md`: summer planning ignores a team's own unsigned restricted
free agents; a renounced offer stays "tendered"; a tendered player signed a two-way elsewhere; cheap restricted free
agents may take the one-year offer more often than real ones.

## Boundaries
- AI-only rules; the user's team gets a warning, never a new block. Ratings untouched.
- At most two heavy jobs on the laptop; ask before any replay. No cloud runs. Disk is tight (about 6 GB free): one
  replay's saves at a time.

## Resume state
Done. Code, tests and report are committed; the board row is at review. Nothing is running. The coordinator merges
after the full GitHub suite. Replay scripts were in the session scratchpad (`rfa/`), not in the repo.
