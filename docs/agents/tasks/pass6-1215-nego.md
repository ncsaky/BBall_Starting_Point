# PASS6-NEGO · Private Builder, real offers, GMs who remember (Pass 6 worker, Opus)

Progress: 8/8 - done; report below, waiting for review

## Report (Dec 15)

**TL;DR.** Checking a deal in the Trade Builder is now private and shows a read in words, never the other GM's exact
numbers. "Make offer" sends the deal for real: his answer goes into the talks, costs patience, and he remembers it.
Pulling a deal he said yes to and coming back at once with a clearly worse one gets a believable "we're not going
backwards". That fades over about a month, and it is dropped after an injury, a trade or signing, or a different target.

**What changed for the player**
- **Check** (was "Ask ATL") is your assistant's read. It answers in one of five words: Would likely accept, Close,
  They'd want more, Well short, or Not interested (with his reason). Nothing is sent and nothing is saved. Salaries,
  cap, roster, legality, every asset's value and your own team's numbers stay exact. For an illegal deal it gives the
  rule that breaks it and "If it were legal: <read>".
- **Make offer** sends the deal. He answers in the Builder:
  - Yes: "You have a deal", with Accept trade or Withdraw.
  - His usual exact counter: Accept counter, Edit or End talks.
  - No, in words.
  - It also appears at the top of the Offers inbox as "Your offer", with the same buttons.
  - A final offer gets a yes or a no.
  - Offers past his patience count as pressing, as in the talks: they cost standing and he may end the talks.
- **Memory**: when a worse offer runs into an earlier one, he points to it. In the game check (Atlanta): "Earlier today
  you offered Collin Murray-Boyles and a 2037 first-round pick for Bennett Petrovic-Lundqvist, and we said yes. We're
  not going backwards. We'd still do that one." The earlier deal goes back on the table, and standing with him drops
  a little. The Check read also says "He remembers a better offer you made", with the history under Details.
- Unchanged: Anything Else, Redirect, Find Pick Years, the Trade Finder (a Finder deal is already agreed, so Accept is
  still instant), AI-to-AI trading, and AI offers to you.

**Design, in brief.** The full design is below. Where the build differs from it:
- The read uses his real answer's own margin, including his standing ask, the best rival bid and the memory floor.
  A hidden offset is added, fixed per general manager for 14 days. It spreads ±3.5 points when your assistant knows
  him only by reputation, ±2.75 after a few dealings and ±2.0 after three or more. Real offers sharpen it; checks
  never do.
- Band edges: +4, −4 and −20 points.
- The memory floor is the earlier price minus 5 points × star scale ÷ strength. Strength is full for 7 days and fades
  to nothing at day 30. It is zero after an injury in either package or a trade or signing by either team. It halves
  in deadline week and when the target is being shopped. A new general manager starts fresh.
- The standing cost is 2 × strength.
- Counter buttons are Accept counter, Edit and End talks (not "Decline").

**Evaluation** (copied Washington save, Dec 16 2034; `scripts/research/nego_offer_eval.py` and
`nego_ai_trades_check.py`; output in `output/p6-nego/`)
- **(a) Writes nothing.** 50 private checks of varied packages. 10 files hashed (the save, its history database and side
  files): none changed. No hidden number reached a response. No counter appeared. All five read words came up.
- **(b) The line can't be found by stepping.** The test stepped packages in 0.25-point steps; within a 14-day stretch
  the same package always read the same. The read flips at the hidden offset's edge, not at his line. Brooklyn
  (reputation only) read "Close" from −4.0 to +3.75 points in one stretch, then −0.75 to +7.0, −6.75 to +1.0 and
  −5.25 to +2.5 in the next three; his real line is 0 in all of them. Over 276 packages, New York first said yes at
  +0.68, but the read only said "Would likely accept" from +7.12.
- **(c) The read matches his answer.**
  - 276 legal packages to 9 teams: 269 in the same band (97%), 7 one band off, none further.
  - Every "Would likely accept" read was a real yes (169 of 169); 2 of the 171 real yeses read "Close".
  - Near the line (within 10 points): 29 of 34 in the same band.
- **(d) Memory** (Portland, Rafael Walters). Offer A was AJ Dybantsa, which he accepts easily. Offer B was
  Murray-Boyles and two firsts, which he accepts on its own ("You have a deal"). B sent after A was withdrawn:

  | When B is sent | His answer | Standing cost |
  |---|---|---|
  | At once | No, points to A, A re-tabled | −2.0 |
  | After an injury | Yes | none |
  | 10 days later | No | −1.74 |
  | 20 days later | No | −0.87 |
  | 30 days later | Yes | none |
  | Asking for a different player | Yes | none |

  Unit tests cover the rest: a trade or signing since, deadline week, a shopped target, a new general manager, the same
  offer again, a small step down, and talks he started.
- **(e) AI trading unchanged.** 30 days from Dec 16 2034, fixed seed, before and after: 6 AI-to-AI trades each, the
  same trades in the same order, the same 18 AI offers to you, and the same trade-market ledger. This run predates the
  last small fixes, which only touch your own offers.

**Tests**
- New: 20 Python tests (`tests/test_trade_offers_nego.py`) and 9 browser tests (`tests/trade_offer_nego.test.cjs`).
- 40 trade, talks and multiplayer modules (572 tests): all pass.
- All 154 browser test files (1,055 tests): all pass.
- The full suite has not been run.
- Updated pins:
  - `trade_room_redo.test.cjs`: no "3.0 short of their price", and the needle sits at the band's place. The exact
    margin is hidden by design.
  - `trade_market_board.test.cjs`: the Final offer box now lives in trade-offer.js.

**Found in the game check and fixed:** the Builder names players by name, so Make offer now resolves them to ids and
labels. Before the fix, an offer saved with a name in place of an id broke the Offers inbox for that save. The Make
offer button also comes back after an error.

**Files.**
- New: `trade_offers.py`, `gui/trade-offer.js`, the two test files and the two research scripts.
- Changed: `trade_talks.py`, `app_actions.py`, `gui/app-trades.js` (the readout slot and offer flow only),
  `gui/app-trade-tiles.js`, `gui/trade-talks.js`, `trade-room.css`, `trade-talks.css`, `index.html` (cache tags; merge
  with other workers' bumps).

**Open questions for the user**
1. A yes to Make offer leaves the deal waiting with Accept trade (two clicks, so you can still back out). Should it go
   through at once instead?
2. Do the band words and widths feel right? How wide should the uncertainty be?
3. Do the memory numbers feel right: about half a second-round pick of "materially worse", full for a week, gone after
   a month, a small standing cost?
4. Trade analysis still shows what the other team thinks each incoming asset is worth (Atlanta valued Murray-Boyles
   at 460.9, against his listed 354.4). That counts as an asset estimate, so it stays. Together with what they send,
   it gives a rough idea of their gain, but never their line. Hide it?
5. Over several two-week stretches a patient user could average reads to close in on the line. Acceptable, or
   should the offset change less often?
6. Offers involving three teams get a yes or a no only (counters exist only for two teams).
7. Older issue, not changed: the trade action still trusts the page's "accepted" flags. A server re-check before
   any trade would close that. Finder results also still carry numbers in their data (Anything Else needs them),
   though the page no longer draws them.
8. In multiplayer, the other human team's numbers are now hidden in the panels too.

## Design (written before building, Dec 15)

### 1. Builder = private ("Check")
- The Check button (was "Ask BOS") runs `evaluate_trade` and writes nothing: no dealing recorded, no shopping-entry
  bid written, no standing refusal, no counter, no final offer. The save file and its history are untouched.
- It returns, as before: legality and the rule that breaks it, salaries, payroll and cap facts, roster counts, the
  value estimate of every asset, promise warnings, your own team's valuation of the deal (your side, kept), the
  market text for a shopped player (words only), and the assistant GM's read of that front office.
- It no longer returns, for an AI partner: his net value, acceptance threshold, gap, score, his roster values of
  each side, strategy and manager-lean points, notes with numbers, "Net value X is below the required Y", his
  yes/no, and the counter. Instead it returns `read`: one of five bands, his words, and how well your assistant
  knows him.

| Band | Headline | Shown when (r = his margin, in ordinary-deal points, plus the hidden offset) |
|---|---|---|
| yes | Would likely accept | r >= +4 |
| close | Close | -4 <= r < +4 |
| more | They'd want more | -20 <= r < -4 |
| short | Well short | r < -20 (today's lowball line) |
| no | Not interested | a refusal that is not about value (a cornerstone, a star's price, a core he keeps, his roster plan, draft spending); the reason in words |

- His margin is the same one his real answer uses: net minus threshold (divided by the deal's star scale), and,
  when they apply, the extra he wants from you for poor standing, the best rival bid for a player he is shopping,
  and what he remembers of your earlier offers (part 3). Nothing new is invented for the read.
- The hidden offset: one number per GM per 14-day stretch (a hash of team, GM, your team and the stretch), spread
  evenly over plus or minus U. U is how well your assistant knows that office (front_office.office_hints):
  reputation only (no dealings) 3.5, a few dealings 2.75, three or more 2.0. Same package, same day: same read.
- Why the line cannot be binary-searched: the band edges sit at +-4 and -20 from his line *after* the unknown
  offset, so stepping a package until the read flips finds the offset edge, not his line (his line is anywhere in a
  2U-wide window behind it). The offset does not move for two weeks, so repeating a check teaches nothing new.
- Why it is never more than one band off his real answer: U is below 4, the narrowest band is 8 wide, so the read
  can only slip into the next band. "Would likely accept" needs his margin above +0.5 at worst, so it is never said
  about a deal he would refuse on value; a yes he would give can read "Close".
- Illegal deal: headline "Not possible", the rule that breaks it, and "If it were legal: <band>" (same read).
- Three-team deal: one read per team; the headline is the weakest team's.

### 2. Make an offer = real
- New "Make offer" button beside Check (the Final offer box moves next to it). It sends the deal to that GM as a
  talk you started ("Your offer"): one open talk per team, in the Offers inbox like every talk, and its answer is
  shown right in the Builder.
- He answers with his own unchanged check: **a deal** ("You have a deal": Accept trade or Withdraw), **a counter**
  (today's exact counter package: Accept counter, Edit, Decline), or **no** in words. A final offer gets yes or no.
  Editing and sending again goes to the same talk. Accept runs the trade through the talks' accept path (checked
  again on today's rosters).
- Patience: every offer you send a GM counts for 14 days. Within his comfort (1 + the asks his patience allows,
  less for poor standing, more for a friendly GM) it is free; each offer past it is pressing: standing -4 with him
  and -1 league-wide, and a chance he ends the talks (today's walk-out odds). A lowball (more than 20 short) works
  as today: the first in a month is free, later ones cost like pressing. Each offer is a dealing (the assistant's
  read of him sharpens: the read gets tighter with real offers, never with private checks).
- An illegal deal is not sent ("That one can't go through" with the rule): no patience, no memory.
- Anything Else, Redirect, Find Pick Years and the Trade Finder are unchanged and free. A Finder deal is one the
  team already accepts, so taking it still makes the trade at once.

### 3. Memory
- `save["trade_market"]["offer_memory"][team]`: the last 12 substantive offers you made that GM (legal ones): date,
  both sides of the package, the main piece (the best player he would send, else the best player you would send,
  else the best asset), his price for it (hidden), his answer (yes / counter / no / short / not interested), the
  counter package and its price, what happened (open, done, withdrawn, walked away, lapsed), who was hurt then, and
  the GM in the job (a new GM starts fresh).
- A remembered offer he would have taken (his yes, or his counter) that did not become a trade is an *anchor*.
- **Trigger**: a new offer about the same main piece, priced by him more than 5 points (x star scale; about half a
  second-round pick) below your best offer in that anchor exchange, while the memory is alive.
- **Strength**: full for 7 days, fading in a straight line to nothing on day 30. Nothing if a player in either
  package was hurt since, or either team made a trade or a signing since. Halved once trade-deadline week began
  since, and halved if the main piece is now being shopped (other bids). A different main piece is a different
  negotiation (no memory). Never a ban: it fades, changed circumstances waive it, and it can always be met.
- **Reaction**: he says no and points to the earlier offer ("On Dec 2 you offered A and B for C, and we said yes.
  We're not going backwards."); if that deal still passes his check today he puts it back on the table; standing
  -2 x strength with him; it counts against his patience; and while the memory lasts he wants at least
  strength x (that price - 5) from any offer about that piece (it joins the standing and rival floors, so the
  private read sees it too).
- **History in the thread**: a talk about the same main piece opens with a plain line of what he remembers ("Dec 2:
  you offered A for C. He said yes; you withdrew it.").

### 4. Hidden and kept (only opponent-willingness numbers are hidden)
- Hidden everywhere the GUI draws a deal (Builder read, its "What it does" money tab, talk cards, inbound AI offers,
  Finder cards): the AI team's net benefit, required benefit, value margin, roster values of each side, strategy
  and manager-lean points, the formula note, "N.N above/short of their price", the signed margins per team. The
  server strips them from the Builder check, talk cards and inbound offers (Finder results keep them in the payload
  because "Anything else?" measures against them; the GUI no longer draws them).
- Kept: salaries, payroll, cap and apron lines, roster counts, legality and the rule, every asset's value estimate
  and the segmented value bars, your own team's valuation, refusal reasons in words, market and assistant words.

### 5. Unchanged
- AI-to-AI trading and AI offers to you: no new code on their paths (checked with a fixed-seed 30-day run).
- No player value, threshold or acceptance change.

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
