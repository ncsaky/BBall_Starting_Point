# PALATE-TRADE-FINDER

Progress: 6/7 - fitted onto `day-all-4.patch`, checked and tested; merges once the user approves that update (user, Dec 24: "Add it after the update")

**Ask:** "Build the Trade Finder page next." The Finder and Found trades the user chose in Palate (`.palate/DESIGN-BRIEF.md`, sections 5 and 6; pictures `.palate/design-trade-finder.html`, `.palate/design-found-trades.html`).

**How it is built**
- `trade-desk-deals.js`: the list of deals and the opened deal's cards, shared by Offers and the Finder. Moved out of `trade-desk-offers.js`, which now only says where offers come from and what their buttons do.
- `trade-desk-find.js`: the Finder. The Shopping / Getting list, and found deals grouped under what they cost you.
- It draws and never decides: `runTradeSearch`, `askFinderElse`, `inspectFinderTrade`, `TradeOffer.make`. `setTradeFinderMode` was lifted out of the older Finder's select so both use it.
- The older Finder is still drawn if the new styles fail to load.
- Pick conditions: one pop-up for the Builder and the Finder (`TD.openTerms` in `trade-desk.js`).
- Columns narrow with the window; only with extra columns ticked does the list slide, with name and value staying put.

**Engine, read only:** pieces in offers and found deals now carry `season_mpg` (`season_minutes`). Without it the MIN column fell back to a projection.

**Added beyond the picture, because today's Finder has them:** team chooser, Getting another team's player, Anything else?, Send elsewhere, Trade analysis, Injury risk, the not-legal-yet deals, Just get rid of it.

**Good to know**
- "Not interested" hides deals in this search only. No team is told, and a new search starts clean.
- `.gp` is the Builder's games-played column: the Finder's section heads are `.sgp`.

**Tests:** `tests/trade_desk_find.test.cjs`, `tests/trade_desk_page.test.cjs`; `test_season_minutes` in `tests/test_trade_forecast_page.py` and 14 more trade test files, plus the cap, second-apron and frozen-pick ones. Checked at 1280x720, 1440x900 and 1668x900.

**With the update underneath:** the tax and apron note shows on an opened deal; your frozen first-round pick is listed without a tick box; in a save with three frozen picks, 30 found deals had none of them and all were legal.
