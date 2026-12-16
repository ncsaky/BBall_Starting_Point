# PASS61-DESK · One trade negotiation in one place (Pass 6.1 worker, Opus)

Progress: 3/8 - server: counters with conditions and three teams, their first offer kept

## Plan (M = 8)
1. Read rules, Pass 6 notes and the trade GUI/engine code; write the design below.
2. Before screenshots (Pass 6 behaviour) on copies of p61_was_dec19 / p61_was_feb05 at 1280x720 and 1440x900.
3. Negotiation state + one open/refresh function; the Builder's deal step holds the conversation (thread, original,
   latest position, moves as buttons, editable tiles). Inbox cards, notices, calls, own offers, Finder edits land there.
4. Pocket both (original and counter); Redirect on incoming players in counters (three-team continuation).
5. Find Pick Years, Check, wants marks, pick protections, fit map and counter fit inside a negotiation.
6. Accept in place (explicit Accept trade, Withdraw; Accept counter / Edit / End talks); private vs real exact.
7. Multiplayer: restore the other human team's numbers (keep AI line, gap and totals hidden).
8. Tests (Python + browser), after screenshots at both sizes, report.

## Brief (from the coordinator, Dec 15)
You are worker DESK in Pass 6.1 of the NBA GM Sandbox. Your worktree: .claude/worktrees/p61-desk (branch
claude/p61-desk). Your server port 8811, headless-Chrome DevTools port 9411, scratch folder output/p61-desk/.

### Your job: one trade negotiation in one place (the user's highest priority)
The user's words: "Incoming offers, the Finder and Builder currently divide one continuous negotiation across multiple
screens. Once I open an incoming offer, I should have access to the conversation, original proposal, message history,
response options and current editable proposal from within the trading workspace. Make Pocket available for both the
original incoming proposal and my edited counter. Make Redirect available directly on incoming players in the Builder,
including counteroffers, naturally bringing in the third team. Retain Find Pick Years, private Check, wants and fit
previews wherever applicable. If a counter is accepted, let me finalize it immediately from that same location. Retain
an explicit final acceptance action. Preserve the distinction between private experimentation and genuine offers,
including GM memory and patience. ... Restore multiplayer information that was hidden beyond the original approved
scope. Retain individual asset valuations for now. Do not remove additional information without approval." Also:
"Preserve the existing game design, horizontal navigation, information density, visual conventions and established
successful interactions. Avoid introducing new screens or unnecessary controls when existing ones can accommodate the
work."

### What exists (Pass 6, as the coordinator read it; verify)
- The Offers inbox (modal kind "tradeOffers"; gui/trade-talks.js cardMarkup/movesMarkup/send/showInbox) holds each
  conversation: thread, the deal on the table, the moves. Engine: trade_talks.py (`trade_talk` action), your own
  offers: trade_offers.py + gui/trade-offer.js ("Your offer" cards at the top of the inbox, answers in the Builder).
- "Counter" / "Make an offer" / "Change offer" call trade-talks.js openInBuilder, which opens the Builder in counter
  mode (`state.tradeTalkCounter`; app-trades.js renderTradeBuilder) with "Back to talks", Check and "Send counter";
  sendCounter sends move make_offer to trade_talk, then backToTalks re-opens the inbox. That round trip goes.
- In counter mode these are switched off: Pocket, Redirect, pick terms, fit map and counter fit.
- The Trade Finder tab lists deals a team already agreed to (Accept is instant there).
- NEGO hid, for computer teams, the acceptance line, the gap, and the totals adding to it (trade_offers.py
  HIDDEN_FIELDS, hide_willingness, private_read). It also hid the other HUMAN team's numbers in multiplayer: restore
  those. Keep showing each asset's individual value. Remove nothing else.

### What to build (design calls are mine; written down below)
1. A negotiation mode of the Trade Room Builder that holds the whole conversation: message history, the team's
   original proposal (as received, viewable and restorable into the tiles), their latest position, the response
   options as buttons, and the editable proposal (the Builder's own tiles and pages). Natural home: the deal step's
   right-hand panel. Opening any conversation lands there. The inbox stays the list and an entry point; any move you can
   make in the inbox you can make in the workspace.
2. Pocket for both the original incoming proposal and the edited counter.
3. Redirect on incoming players in counters too; it brings in a third team (three-team offer: yes or no only).
4. Find Pick Years, private Check, wants highlights, pick protections, the fit map and counter fit work inside a
   negotiation.
5. Yes to your counter/offer: explicit "Accept trade" (two steps) plus Withdraw, in place. A counter from them:
   Accept counter / Edit / End talks, in place.
6. Private vs real stays exact (Check writes nothing; Send counter / Make offer is real, costs patience, remembered).
7. Multiplayer: restore the other human team's numbers; keep the AI GM's line, gap and totals hidden.

### Not mine
- The comprehensive stale-screen fix (STALE builds on my result). Keep the open negotiation's identity in ONE state
  object and route open/refresh/redraw through ONE function; describe the seams in the report.
- Contract talks, fit_map.py / pair_fit.py / fit-map.js, sim and sim_watch, save.py, app.js core.

### Files I own
gui/app-trades.js, gui/trade-talks.js, gui/trade-offer.js, gui/trade-pocket.js, gui/trade-help.js,
gui/app-trade-tiles.js, gui/trade-fit.js, gui/trade-pick-terms.js, gui/trade-market.js, trade-room*.css,
trade-talks.css, trade_offers.py, trade_talks.py, trade_pocket.py, the trade actions in app_actions.py, their tests,
gui/index.html cache tags.

## Design (decisions)

**D1. One state, one door.** `state.tradeNego` replaces both `state.tradeTalkCounter` (AI-started talks) and
`state.tradeOffer` (your own offers): `{id, save, partner, kind, origin, subject, subjectSide, talk, tilesKey}`. `talk`
is the server's latest view (thread, stage, table, current, original, moves, final, standing). `TradeOffer.open(source)`
(trade-offer.js) is the one way in and the one refresh: an inbox card, a notice, a call you placed, your own Make offer
and every answer from the server go through it. It opens the Trade Room on Builder > The deal, puts the deal on the table
into the tiles when you have not changed them (`tilesKey` = the Builder key of what was loaded), and redraws.
`TradeOffer.close()` ends it (talks over and closed, a trade made, a partner outside the talks picked).

**D2. The conversation lives in the deal step's right column** (`aside.tr-verdict`, same width, no new screen):
head (team, status word, standing), the whole thread (scrolls inside the column, newest at the bottom), a "Their offer"
line (their first deal in this conversation, kept by the server as `talk.original`) with Load and Pocket, an "On the
table" line with Load when you have changed the tiles, the private Check's read when you asked, then the moves.
- Tiles as they are on the table: their moves as buttons (the inbox's own: Ask for more / Press for more, Anything else?
  opening its picker in the column, the ways to say no, Accept trade / Accept counter; Withdraw on your yes'd offer).
- Tiles changed: Check (private) and Send counter / Send offer (real); the ways to say no stay.
- Over: the last words and Close.
The inbox stays the list of conversations; each card gains "Open in Trade Room" and its Counter / Change offer / Make an
offer / Edit buttons land in the same place. "All offers" in the column head goes back to the list (it replaces Pass 6's
"Back to talks").

**D3. Entry points.** Inbox card (button and Counter/Change offer/Edit), the sim notice's "Open talks" (one hook line in
app-sim-watch.js), a call you place (lands in the column, not the inbox), Make offer in the Builder, a Finder deal
opened into the Builder (Make offer there starts the talk), the inbox's "Send X elsewhere" (opens the talk, then the
three-team deal).

**D4. Pocket both.** The steps bar's Pocket pockets the tiles (your edited counter) and now works in a negotiation;
"Pocket" on the "Their offer" line pockets their original deal (same pop-up, named "<team>'s offer"). Both private.

**D5. Redirect in a negotiation.** Redirect shows on the players coming to you in a negotiation; "Use this" loads the
three-team deal and runs the private Check; the talk stays open. Send = a real three-team offer to every team in it,
recorded in this conversation's thread: a yes or a no (Pass 6 rule), each computer team counts it against its patience
and remembers it. Yes: the three-team deal is on the table with Accept trade (checked again on today's rosters). No:
the thread says which team said no and the conversation goes on (their last offer stands when it still does), except a
talk that began as a three-team offer of yours, which closes on a no as in Pass 6.

**D6. Every Builder tool works in a negotiation:** Find pick years (now reads the private read's bands), Check, wants
marks, pick conditions (sent with the counter; a counter with conditions gets a yes or a no, no near-miss counter, as
your own offers already did), Fit map and the counter fit lines.

**D7. Accept in place.** A yes: Deal agreed, Accept trade (explicit) and Withdraw. Their counter: Accept counter, change
the tiles to counter, End talks. Accept runs through the talks, re-checked, then the room clears with the handshake.

**D8. Private vs real:** Check, Pocket, Redirect and Find pick years previews write nothing. Every move and every send
is a real move in the talk (patience, memory, standing).

**D9. Multiplayer:** `tradeEvaluationPanel` and the readouts show full numbers for your team and every people-run team
(multiplayer managers' teams); computer teams stay hidden (`willingness_hidden`, or a Finder deal's computer team).
Each asset's own value stays.

**Server.** `trade_talk` move `make_offer` takes `pick_rules` (two-team) and `transfers` (three-team) in AI-started
talks and in your own offer talks (`trade_offers.reoffer`). New `trade_offers.three_team_offer`. `talks.fresh_candidate`
reads conditions and three-team packages through `trade_offers.offer_candidate`. Accepting a table that holds conditions
or three teams goes through `_accept_offer_talk`. `talks.note_original` keeps their first deal.

## Resume state
- Dec 15: worktree clean at 695f337a. Task file created. Reading code.
- Dec 15 evening: before screenshots in output/p61-desk/shots/before_*.png (inbox, counter mode + Check, own deal,
  own offer answer, both sizes). Server :8811 and Chrome :9411 running (output/p61-desk/chrome.sh, drive.mjs).
