# Trade talks as a conversation (TRADE-TALKS)

Progress: 6/8 - merging main and running the test suites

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

## Resume state
- 2026-12-01: read the code, wrote this design, board row added. Test league being built in `output/trade-talks/saves/den_talks.json` (Denver, advanced to 2026-11-20).
