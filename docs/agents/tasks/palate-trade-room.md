# PALATE-TRADE-ROOM

Progress: 7/7 - built, checked in the running game, committed and merged (user's OK, Dec 23), ahead of `day-all-2.patch`

**When `day-all-2.patch` lands:** only version stamps clash (`index.html`, one pinned stamp in `tests/contract_results.test.cjs`; keep `desk1` for the trade files). Then the cap note's server half goes in: `.claude/worktrees/palate-trade-room/output/` holds it. Until then the page has no cap note, no frozen picks and no hard-cap warning, because the engine does not send them yet.

**Ask:** build the Trade Room the user chose in Palate into the game (`.palate/DESIGN-BRIEF.md`, picture `.palate/design-trade-room.html`): Builder, Offers and Pocketed. Finder and Found trades have their own approved designs and come next.

**How it is built**
- One page in a shadow root on `#tradeDesk`, inside the `tradeRoom` modal, so the older Trade Room styles do not reach it. `trade-desk.js` = frame, tabs, payroll chart and shared parts; `trade-desk-offers.js` = Offers and Pocketed; `trade-desk-build.js` = Builder. `trade-desk.css` is read into the shadow root; `trade-desk-frame.css` styles the window around it.
- It draws and never decides. The deal, talks, checks and money are still `app-trades.js`, `trade-offer.js`, `trade-talks.js`, `trade-pocket.js`. They hand over in `tradeRoomModalBody`, `wireTradeRoom` and `renderTradeRoom`. If the new styles fail to load, the older window is drawn.
- The Finder is its own view now (`palate-trade-finder.md`), and the list and cards it shares with Offers are in `trade-desk-deals.js`. Trade Market is the older page, drawn inside the new frame (a slot). Pop-ups from other files use the slot named `pop`.
- The offers list is a tab now (`state.tradeOffersOpen`), not its own window. Code that asks "are the offers open" also asks `TradeDesk.inbox()`.
- Engine, read only: new `trade_forecast` action (`trade_forecast.py`: net rating, Four Factors, league rank by season, minutes, before and after); `lineup_fit` takes `trade: true` for the other team's five; asset rows and offers carry FG%, 3P% and TS%.

**Trap:** the team page reads the coach's view into the shared save without building the shared league again. A new reading over the old league gave the same trade a net rating of -0.1 instead of 0.6. `trade_forecast.coach_base` always builds the league from its own copy; `lineup_fit` with `trade` uses the same one.

**The second-apron rules on these screens (they start with `day-all-2.patch`: PASS12, 14, 16, 18)**
- Why a trade is refused stands in the team's tab; what would fix it (`tradeSalaryFlow().fix`) stands beside Make offer, and so does the hard cap a deal brings (`warn`). A second team's line goes in the middle column.
- Frozen first-round picks are shown under Picks, marked Frozen, without a tick box. They come from `draft_assets`: `assets` holds only the tradable ones.
- `cap_note` is under the assistant's answer, and under an incoming offer before it is accepted (`trade_forecast` returns the same `for_trade` note).
- Promise and owner's-favourite warnings are in the middle column and under an offer. Price reasons (`tone: "price"`) come before the locker room.

**On the old screens and not on these**
- Left out with the user's OK (Dec 23): shooting and defense maps before and after; the minutes table for the whole team; the "What changes the listed value" explanation.
- Turned down or replaced by the user in Palate: side-by-side Compare; the older team ratings (depth, spacing, rim protection...), now Four Factors.

**Tests:** `tests/trade_desk_page.test.cjs`, `tests/test_trade_forecast_page.py`. Checked at 1280x720, 1440x900 and 1668x900.
