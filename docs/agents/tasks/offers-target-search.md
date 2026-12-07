# OFFERS-TARGET-SEARCH: offers to the user's team from front-office targets

Progress: 6/6 - merged into main 2026-12-02

Owner: Claude (coordinator session, branch `claude/offers-target-search`, worktree `offers-search`, cut from
`claude/merge-1202` at 80b652fa). Requested by the user 2026-12-02 ("Yes, start on 1") after the speed talk. **Merged
into main 2026-12-02** on the user's word ("Yes, merge it"); full suite on GitHub on the merged commit (20f34e76):
3,460 Python tests and 77 browser files, 0 failures.

**TL;DR**
- **A trade-season month is about 20 seconds faster.** A January went from 88 s to 68 s on the laptop (23%), the
  stretch from January 20 to the deadline from 84 s to 71 s. The search for offers to send you went from about 31 s
  of a January to about 10 s; most of what is left of it is setting up the league's values for the day, not searching.
- **Offers now come from a team that actually wants something, and say why.** A team calls because one of your players
  fits what it is looking for (or its scouts like him), or because it has a player you need. Every offer shows its
  reason on the offer card. The repeats are gone (the old search sent the same Golden State offer seven times in one
  January, and in today's code tried to hand you a retired Kristaps Porziņģis eight times).
- **You get fewer offers: about half as many in a January, a third as many near the deadline.** That is the trade-off
  to judge in playtesting. Nothing about how a deal is judged changed, and trades between computer teams came out
  identical in every checked run.

## What changed, in plain words

The game looks for offers to send you on about 15 days of a January. Until now it took about 110 listed players,
built up to 12 packages for every interested team and ran the full acceptance check on every package: about 5,450
full checks in a January to find some 40 offers, of which about 20 reached your inbox. 99% were declined.

It now works the way trades between computer teams already do (`trade_targets.py`):

1. **A team wants one of your players.** Every computer team has up to five targets for the trade window ("a guard
   for its top six", "a proven player from a team that is selling", "a backup wing"). Each is matched against your
   roster, under the same rules about who a team would plausibly move: a reason to sell where the target needs one,
   young building blocks left alone unless you list them, no cold calls for a contender's star.
2. **Its scouts like one of your players.** The personality layer: a front office that has always been high on a
   player you would plausibly move asks about him even when he fits none of its targets.
3. **A team has a player you need.** Your stated wants come first, then the needs your roster shows (the same target
   list every computer team gets), matched against players other teams would move.

A pairing is pursued only when the two prices can meet. Packages are built toward the asking price, priced quickly
from both sides, and the best few go to the **unchanged** acceptance check. Your side is still priced by the same
model as before, so an offer is still one the model thinks fair to both teams.

Smaller things that came with it:
- **Each offer carries its reason** ("WAS (on the rise) is looking for a guard for its top six: a rising team filling
  its thinnest position. It asked about Keon Ellis."). The offer card already prints it as "Why:".
- **No repeat calls within a week.** A team that called about a player waits seven days before calling about him again.
- **One call a day from a front office, one offer a day about a player.**
- **It stops when it has the offers the day can use.** The old search kept looking for 12 when the day had room for 1.
- **A refused pick spend leads to a different kind of package.** When a team's own plan says "too much draft capital
  for a bench player", its next package offers a player instead of more picks.
- **The 64 three-team attempts per search are gone** (960 attempts in the January, 0 deals). Three-team offers to you
  still come from the computer teams' own market (`user_absorber_offers`), as before.

## Before / after

Same code, same save, same seed, only the offers search switched (`NBA_GM_USER_OFFER_SEARCH=listed` is the old one).
Laptop, other chats' jobs running, so single numbers are about ±10%; the pairs ran back to back.

| Scenario | Old | New |
|---|---|---|
| January, Brooklyn (rebuilding), Jan 3 → Feb 3, no stopwatches | 88.3 s | 68.3 s (-23%) |
| Same month, stopwatches on (first pair, before the last refinements) | 95.5 s | 79.9 s |
| Jan 20 → deadline day, Oklahoma City (contending), stopwatches on | 83.7 s | 70.7 s (-16%) |

| The offers search itself | Old | New |
|---|---|---|
| Brooklyn January: time in the 15 searches | 30.9 s | 9.6 s |
| Brooklyn January: packages given the full check | 5,451 | 37 |
| Oklahoma City stretch: time in the 10 searches | 19.3 s | 6.4 s |
| Oklahoma City stretch: packages given the full check | 5,410 | 58 |

Of the 9.6 s left in Brooklyn's January, about 8 s is building the day's league values and search context, which
any search needs on a day when the computer teams' own market does not run. That is the "one live league" work
(item 3 of the speed talk), not this search.

**Offers that reached the inbox:**

| | Old | New |
|---|---|---|
| Brooklyn, Jan 3 → Feb 3 (22 offer slots) | 20 | 10 |
| Oklahoma City, Jan 20 → Feb 5 | 15 | 5 |

What the old ones were, Brooklyn: 8 of the 20 were Golden State offering Kristaps Porziņģis (retired; a contract
only) for Moritz Wagner, Drake Powell, Noah Clowney or Nolan Traore; 4 were Denver's Zeke Nnaji packages for Wagner.
Oklahoma City: 5 of the 15 were Cleveland's Sam Merrill for Kenrich Williams. None had a reason.

What the new ones are, Brooklyn: Washington (rising, thin at guard) asks about Keon Ellis; the Lakers (short on rim
protection) about Josh Minott, Wagner and Ellis; Boston (contending, buying a proven player from a seller) about
Julius Randle; Denver about Wagner. Oklahoma City: New Orleans (rebuilding) asks about Aday Mara; Philadelphia, San
Antonio, Cleveland, Houston and Atlanta, all thin on the wing bench, ask about Kenrich Williams, Atlanta with a
deadline-day final offer.

**Trades between computer teams: identical.** Every trade in the transaction log matched between old and new in both
scenarios (17 and 23 trades), and every other part of the save matched except the inbox, the news items about offers
and the day's search record.

## What to judge in playtesting

1. **Is the inbox too quiet near the deadline?** In the last four days Oklahoma City got one offer where the old
   search sent eight (five of them the same Cleveland offer). The cause is real constraints, checked pairing by
   pairing on deadline day: of 20 teams interested in an Oklahoma City player, 11 could not build any legal package
   (salary rules around a team that deep in the tax), 4 could not meet on price, 2 were refused by the buying team's
   own plan, 2 worked. If it feels thin, the realistic ways to add calls are below; padding with weak offers is not.
2. **Teams rarely offer you their players** when your roster's needs are narrow. A rebuilding Brooklyn is offered
   almost nothing from this direction, because its needs are young players and teams keep those. Shopping calls
   ("we are moving X, interested?") still come through trade talks, as before.

Ways to add realistic calls if wanted (not built):
- Computer teams over the tax asking you to take salary for picks when you have room. The computer teams do this
  among themselves (`salary_dump_offers`); it leaves the human team out by design.
- Opening offers a little below fair. Real first offers are; today both sides must come out about even by the model.
  That would change what offers look like, so it is your call.

## Tests

- `tests/test_trade_user_offers.py`, 21 tests: both directions of pairing; targets that need a reason to sell; young
  pieces only when listed; prices that cannot meet; stated wants first and worded as such; no cold calls for a
  contender's star; reasons in plain words; stopping at the offers the caller uses; one call a day per team and
  per player; the week's rest; the market-value fallback; the fewer-picks retry; the human team's exemption from a
  computer team's own roster-plan pre-screens (and not from the premium-return rule); the switch to the old search.
- Full suite on GitHub Actions on the code commit (53ea1bd0): 3,452 Python tests, 2 failures, 77 browser files, 0
  failed. Both failures were older tests of the listed-player search called through the entry point that now routes
  to the new search (`test_multi_team_trades`, `test_trade_impact_stress`). They are pinned to the old search, which
  is still in the code, and pass locally with the neighbouring trade modules (80 tests). **The full suite has not
  been re-run after that test-only change.**

## Files

- New: `src/nba_gm_data/trade_user_offers.py`, `tests/test_trade_user_offers.py`.
- `src/nba_gm_data/transactions.py`: `simulate_ai_trades` routes user offers to the new search
  (`user_offer_search_mode`; two new optional arguments). The old loop is untouched.
- `src/nba_gm_data/trade_targets.py`: `package_fits_rules` and `ranked_packages` take an optional `plan_exempt` set
  (default empty, so the computer teams' market is unchanged); one docstring line.
- `src/nba_gm_data/save.py`, `play.py`: the three callers pass how many offers they will use and the week's calls.
- `tests/test_multi_team_trades.py`, `tests/test_trade_impact_stress.py`: one test each pinned to the old search.

## Resume state

- Merged. Open question for the user's playtest: whether the inbox is too quiet near the deadline.
- The old search can be removed once the new one has been played with (`NBA_GM_USER_OFFER_SEARCH=listed` and the
  listed-player loop in `simulate_ai_trades`).
- Measurement helpers were kept out of the repo (session scratchpad). To repeat a comparison:
  `NBA_GM_USER_OFFER_SEARCH=listed PYTHONPATH=src .venv/bin/python scripts/speed_month_probe.py time --folder <prepared
  save folder> --warm --start 01-03 --no-stopwatch`, then the same without the variable.
