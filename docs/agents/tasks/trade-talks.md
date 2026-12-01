# Trade talks as a conversation (TRADE-TALKS)

Progress: 8/8 - done, in review

Next up item 6 on the board (agreed by the user 2026-11-29). Branch `claude/trade-talks-3e65be` (own worktree). Don't merge into main; the coordinator reviews.

## What the user asked for
An AI team opens with interest, not a full take-it-now offer: "we want a guard of this age and level; would you move A, B or C?" The deal forms over a few exchanges, like contract talks. Also (Claude's additions the user saw and didn't reject): the user can call AI teams too; "not available" is remembered (that team stops asking about that player for a while); "just send your best offer" skips ahead.

## What exists today (read 2026-12-01)
- **How offers reach you.** Every market day the user-offer search (`transactions.simulate_ai_trades` with `involving_team_ids`) finds deals with your team that the AI side already accepts. `save.queue_user_trade_offers` stores them in `save["user_trade_offers"]` (status `pending_user_review`); identical repeats fold into one. The GUI shows each as a full card (`app-trade-tiles.js offerCard`) with Accept and Decline. During a sim, `sim_watch.py` sends a small notice ("DEN sent an offer: you get / you give"). Two kinds: an AI team buying one of your players, and an AI team selling you a player it lists. A few are three-team deals or "take salary for picks" offers.
- **Wants and needs.** Each AI front office has targets with plain labels ("a wing for its top six", "a young player who would play"), `trade_targets.team_trade_targets` and `target_match`.
- **Negotiation ledger.** `trade_market.py` keeps the market's memory in `save["trade_market"]` (negotiations, shopping, dealings with you). Front-office patience sets how many counters an office makes (`trade_counters.counter_round_limit`); impatient offices and deadline week make offers to you final (`trade_market.user_offer_terms`).
- **Counters to your own offers** (trade window): `trade_counters.user_counter`. Unchanged here.
- **Contract talks** (`contract_talks.py`, `gui/contract-talks.js`): a thread of short lines (them, you), a status headline, a few move buttons. The look to borrow.

## Design (small)
The AI's valuations and the acceptance rules do not change. Every package the AI shows in a conversation is one its own unchanged check accepts; the conversation only changes the order in which you see them and how you answer.

**A talk sits on top of an incoming offer.** Each two-team offer becomes a talk with three stages:
1. **Opener.** Buying from you: "DEN is looking for a starting-level guard in his mid-20s. Would you move A, B or C?" A is the player in the offer the search found; B and C are your other players who fit the same want (same position group, similar trade value and age, not marked not available). The want comes from the AI team's own target label when one matches, otherwise from the player (position, level, age). Selling to you: "DEN would listen on X. Want to hear the price?" Moves: pick a player (hear their offer), Not available (for that player, or for all of them), Send your best offer.
2. **Offer rounds.** The AI opens with the package it likes most among those it accepts, then each "Ask for more" moves one step toward the most it will give (its best). How many asks it allows comes from its patience (the same count it uses for counters in the trade window). An impatient office, or any office in deadline week, sends its best at once and calls it final. Moves: Accept, Ask for more, Not available, Walk away.
3. **Over.** Accepted (the trade runs through the normal trade path), or ended (walked away, not available, or the AI couldn't make it work for B).

**"Not available" memory** lives in the trade-market ledger: `save["trade_market"]["not_available"]["TEAM|PLAYER"] = {until, date}`. For 60 days that team's new offers that include that player are dropped before they reach your inbox, and it's never listed as an option in that team's openers. AI-vs-AI trading never reads it.

**Engine:** new `trade_talks.py` (openers, the package ladder, moves, memory); `queue_user_trade_offers` drops remembered players; `user_trade_offers_payload` adds each offer's talk view; new `trade_talk` action. Packages for a player other than the one in the found offer come from the existing finder for one buyer (`find_trade_for_assets`), checked with the AI's unchanged acceptance check. Accepting re-checks the deal on today's rosters before it runs.

**GUI:** the offers list shows a conversation card for each talk (team logo, the want, the players as small tiles you can pick, a short thread, the current package with the existing deal tiles, and move buttons). Three-team and salary offers keep today's card. The live sim notice says "DEN asked about A" instead of listing a full deal.

## Slices
1. **This slice, end to end:** openers, rounds, best-offer shortcut, not-available memory, the conversation card, the live notice line, tests.
2. **You call them:** from a team page or a player card, "Call DEN about X" opens the same conversation with you as the one asking.
3. **Counter with your own package** inside the talk (today that's the trade window's counter flow), and talks that carry across days with the AI coming back.

## Report (slice 1, 2026-12-01)

**What changed for the player.** AI offers about one player now open as a short conversation in the trade offers
window instead of a full take-it-now deal:
- An AI team asking for one of your players says what it wants and names the players it would take ("NOP is looking
  for a starting-level guard in his late 20s. Would you move Jamal Murray?"). Up to three of yours: the one its search
  found, plus up to two who fit the same want at a similar value and age. Buttons: Ask about each player, Send your
  best offer, None are available.
- An AI team offering you one of its players opens with "BOS would listen on Jordan Walsh. Interested?": Hear the price,
  Send your best offer, Not interested.
- Once a package is on the table: Accept trade, Ask for more (or Ask for a lower price), Not available, Walk away. A
  chip says "Near its best" before its last step and "Final offer" (with the answer-by date for impatient offices)
  at the end. No exact count of its patience is shown.
- "Not available" is remembered for 60 days: that team's new offers involving him never reach your inbox.
- The live notice during a sim says "NOP asked about Jamal Murray" / "BOS would move Jordan Walsh".
- Several offers from one team about one player fold into one conversation (the badge counts conversations).

**What did not change.** The AI's valuations, its acceptance check and the textbook rules. Every package shown is one
its own unchanged check accepts on today's rosters (the trade finder's check for your team); its best offer is the best
of those. Accepting re-checks the deal first. LeBron's exception is untouched. AI-vs-AI trading never reads the new
memory, so AI trade results cannot change (no RNG is used; nothing the AI market reads was touched), and with no
answers given the inbox fills exactly as before.

**How steps are chosen.** The one-buyer trade finder lists the packages the AI accepts for that player; the found
offer is priced again on today's rosters and added. The conversation walks the ones where each step costs the AI less
(its price over its threshold) and gives your team more (the engine's own view of your side); a package worse for both
sides is never shown. Asks allowed = the office's counter count from the trade window (patience; 1 to 4); impatient
offices and deadline week: best at once, final.

**Speed.** Opening the inbox costs about 0.03 s per waiting conversation and about 0.1 s per conversation with a package
on the table (it is re-checked). Each move takes 1.5 to 2 s (the finder for one buyer).

**Checked in the game** on a copied Denver league (Jan 25, 2027) on a preview server: screenshots in
`output/trade-talks/` (01 the inbox of openers, 02 Boston's first price, 03 a lower price, 04 New Orleans' best offer
for Murray, 05 after "not available", 06 after accepting Boston's deal; the trade went through).

**Tests.** `tests/test_trade_talks.py` (14, one on a real new league from opener to a completed trade),
`tests/trade_talks.test.cjs` (6), `tests/test_sim_watch.py` updated for the new notice fields. After merging main:
quick suite 2,885 tests, no failures, and all browser tests pass; full suite 3,075 tests, no failures (run on the
laptop with one worker; the Azure run's worker was killed for memory after 75 minutes with no results).

**Follow-ups (later slices).** You call AI teams (slice 2); counter with your own package inside the talk (slice 3);
three-team and salary offers as conversations. Offers asking for your players are rare early in a season in some
leagues (the user-offer search starts from trade-block listings); unchanged here.

**Questions for the user** are in `overnight-questions-2026-12-01.md` item 8 (how long "not available" lasts and for
whom, asks from patience, small steps, three-team offers).

## Resume state
- 2026-12-01: built slice 1, committed on the branch, merged origin/main (clean). Quick, browser and full suites
  pass. Board row set to review. Done. Test league: `output/trade-talks/saves/
  den_talks.json` (Denver, Jan 25, 2027); GUI copy in `output/trade-talks/gui_saves/`; `output/trade-talks/
  add_buy_offer.py` adds an AI offer for a named player. The worktree's `.claude/launch.json` has a local
  `talks-preview` entry (port 8781), marked assume-unchanged, not committed.
