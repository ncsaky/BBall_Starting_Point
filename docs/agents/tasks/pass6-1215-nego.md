# PASS6-NEGO · Private Builder, real offers, GMs who remember (Pass 6 worker, Opus)

Progress: 0/8 - not started

## Objective (the user's words, condensed)
Separate private experimentation in the Trade Builder from actual offers to another GM. Keep exact salary, contract,
cap and legality information, asset value estimates, counteroffers, Anything Else, Redirect, Find Pick Years and Trade
Finder. Stop revealing the other GM's exact acceptance threshold and exact valuation gaps; give an informed qualitative
estimate instead. Still say whether an illegal deal would appeal if it were legal (no guarantee, no rule bypass). Real
offers join the existing trade talks, standing, patience and personality. GMs reasonably remember substantive offers:
withdrawing an acceptable offer and at once sending a materially worse version has believable consequences, not an
absolute ban; changed circumstances, genuinely different packages, time, injuries and market conditions count.
Private experimentation has no negotiation or relationship consequences. Keep league-wide AI trading as it is. Do not
rebalance player values to fix a UI exploit. Prototype and evaluate the behaviour carefully.
Uncertainty is not a licence to hide other information: hide only the opponent-willingness numbers named here, and list
any other idea for the user's approval instead of doing it.

## What exists (map, Dec 15; line numbers in the Pass 5 worktree)
- Exact numbers: `transactions.trade_evaluation_payload` (~2121) adds `acceptance_threshold`, `acceptance_gap`,
  `acceptance_score`; evaluations carry `net_value`, `incoming_asset_value`, `outgoing_value`, `strategic_adjustment`,
  personality totals, `decision_reasons` ("Net value X is below the required Y", ~6015). GUI: `app-trade-tiles.js`
  `tradeReadout` (~239-300: dial from net minus threshold, "N.N above/short of their price", signed margins per team in
  multi-team deals), `tradeEvaluationPanel` (~1097-1140: Receives/Sends roster value, Strategy, Manager lean, Net
  benefit, Required benefit, Value margin, refusal), used by `app-trades.js` (~978, ~1159) and `app-shell.js` (~340,
  inbound offers); "Trade analysis" pager ~834. Helper payloads with numbers (not displayed today): trade_pick_years
  ("needs"/"net"), trade_redirect ("net"/"needs"), trade_counters ("asking_net"), trade_talks (`user_net`, price).
- Evaluate (`dispatch` "evaluate_trade", app_actions ~1142) is NOT side-effect free: `record_dealing` writes an "offer"
  dealing to the save (sharpens the assistant GM's read of that office), `standing_price_ask`/`mark_standing_refusal`,
  `user_offer_competition`, and the counter chain (`trade_counters.user_counter`) all run on every private check;
  `final_offer` gives a take-it-or-leave-it answer.
- Submit (`apply_trade_candidate`, ~8772): immediate execute if accepted, else "The other team rejects this offer." No
  talk is created and nothing is remembered.
- Talks (`trade_talks.py`): a talk lives on an inbound offer (`offer["talk"]`); stage, ladder, asks_left (patience from
  `trade_counters.counter_round_limit` and front-office patience), presses, walk-outs, holds by savvy; standing in
  `trade_standing.py` (patience cuts, price premiums); memory in `save["trade_market"]` (not_available, refused_prices
  with BETTER_BY, dealings, lowball memory). You can call a team about a player (`trade_call`/`place_call`).

## Direction (decide the details, write them down, prototype, then evaluate)
1. Builder = private. A "check" never writes the save and never touches standing, patience, dealings, refused prices
   or memory. It returns: exact legality, salary, cap, roster facts; the asset value estimates; and a qualitative read
   of the partner ("Would likely accept", "Close", "They'd want more", "Well short", "Not interested" or better words of
   your own), plus, for an illegal deal, "If it were legal: <read>" with what makes it illegal. The read is informed by
   real things the user could know (the assistant GM's read of that office, past dealings, the GM's personality words)
   and is honestly uncertain near the line: it must not let the user binary-search the exact threshold (same package
   and same day give the same read; band edges are not the exact acceptance line). The read must never be wrong in a
   way that contradicts the GM's real answer by more than one band.
2. Make an offer = real. A Builder offer the user sends goes to that GM as a negotiation inside the existing talks
   system (a talk the user started, with the thread, standing, patience, personality). The GM accepts (the deal goes
   through as today), counters (the existing exact counter package, kept), or declines with words. Each sent offer spends
   patience; low offers count as today's lowballs. Accepting a counter, editing it, and sending again work as now.
   Anything Else, Redirect, Find Pick Years and the Trade Finder stay private tools that are free to use.
3. Memory. Each GM remembers the substantive offers he received from the user (package, how he valued it, date, his
   answer, withdrawn or not). Withdrawing an offer he would have taken (or walking away from his counter) and soon
   sending a materially worse one makes him react believably: he points to the better offer, asks for at least that
   level for a while, and standing/patience suffer. It fades with time and is waived or reduced when circumstances
   changed: an injury to a player in the deal, a trade or signing that changes either roster, the deadline coming
   closer, the market moving (other offers), or a genuinely different package (little overlap). Never an absolute ban.
4. Show the remembered history in the talk thread in plain words ("Two weeks ago you offered X; he said he'd take it").
5. AI-to-AI trading and AI offers to the user stay exactly as they are (verify, see Acceptance). No value tuning.

## Boundaries
- Worktree `.claude/worktrees/p6-nego` (branch `claude/p6-nego`, from the Pass 5 merge). Commit WIP checkpoints on your
  branch after each meaningful step; the coordinator merges.
- Files you own: `trade_talks.py`, `trade_standing.py`, `trade_market.py` (dealings/competition calls on the user path
  only), `trade_counters.py` (only if needed), a new module for offer memory if useful, `transactions.py`
  (`trade_evaluation_payload` and payload fields only: no valuation or acceptance changes), `app_actions.py`
  (`evaluate_trade`, `apply_trade_candidate_action`, talk actions, a new submit action), `trade_help_actions.py`/
  `trade_pick_years.py`/`trade_redirect.py` (strip exact need numbers only if shown), `gui/app-trade-tiles.js`
  (`tradeReadout`, `tradeEvaluationPanel`, analysis pager), `gui/app-trades.js` (submit/counter flow and readout slot
  only; the fit section ~2000-2140, asset lists and catalog rows belong to other workers), `gui/trade-talks.js`,
  `gui/app-shell.js` (inbound evaluation panel), `gui/trade-room.css`, `gui/trade-talks.css`, `gui/index.html` (cache
  tags), new tests. Prefer new code in new files (e.g. `gui/trade-offer.js`) with small hooks in the big files.
- Other workers at the same time: FIT (trade fit constellation, `fit_map.py`, `gui/fit-map.js`, the Trade Room fit
  section), PLAN (pocketed deals, calendar, Redirect for incoming players), CALL (contract offers and sim stops).
- No basketball engine or rating changes. Don't modify any live career or the user's playtest saves. Test saves: copy
  with `nba_gm_data.save_copy` into `output/p6-nego/` (check `history_store.path` names the copy's own file).
- Laptop: 16 GB RAM, other workers beside you. Focused tests only (`--workers 1`), no full suite. At most one game
  server (port 8802) for short checks, stopped when idle. `nice -n 10` for anything long.

## Acceptance
- Write the design (states, words, numbers hidden/kept, memory rules, decay, waivers) at the top of this file first.
- Evaluation script (in `scripts/research/` or tests) on a copied Washington save, with numbers in the report:
  (a) 50 private checks of varied packages change nothing in the save (byte-identical apart from nothing; prove it);
  (b) stepping a package by small amounts across the line cannot reveal the exact threshold from the reads;
  (c) the read agrees with the GM's real answer in most cases and is never off by more than one band;
  (d) send acceptable offer, withdraw, send a materially worse one at once: premium/standing effect; same after an
      injury to the main player, after 30 days, with a genuinely different package: reduced or none;
  (e) AI-to-AI trades over a fixed-seed stretch of days (e.g. 30 days from a regular-season copy) are identical before
      and after your change (same transactions in the same order).
- Unit tests for the memory rules and for "private check writes nothing"; browser tests for the readout without exact
  numbers (`node --test tests/<file>.test.cjs`); update old tests that pinned the exact numbers, saying why.
- Report at the top of this file: plain-language summary first, then details, open questions for the user. Then stop.
