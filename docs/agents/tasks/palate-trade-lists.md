# PALATE-TRADE-LISTS

Progress: 6/6 - checked and handed over as a patch on `day-all-4.patch`, the Trade Finder and the contract talks; nothing merged. The user sees it first.

**Ask:** the user, the night of Dec 24: "The trade block and wants", in the design buddy's look. No approved picture, so the Trade Room's rules decide and nothing of the older windows is left out.

**How it is built**
- `trade-desk-lists.js` (new): two views in the Trade Room, `block` and `wants`, and `TradeDesk.openList(kind)`. The sidebar and every other way in still call `HomeDesk.openTool`, which asks `openList` first (one line) and draws the older window when the room can't open.
- The block uses the Finder's table (`trade-desk-deals.js`), columns and tick boxes. Saves go to `set_team_block` as before.
- Wants read and save through `team-wants.js`. `openWantEditor` is split: `prepareWantEditor` fills the draft, the older form or the new panel draws it.
- `state.tradeListOpen` says which of the two is open; `trade-offer.js`, `trade-pocket.js` and `app-trades.js` clear it.
- A team's page opened from the room now covers it (`trade-desk-frame.css`).

**Decided here, worth the user's eye**
- They are tabs of the Trade Room, not windows of their own.
- A tick box in front of each row replaces the Add and On block buttons.
- Ratings (OFF and DEF) are always shown, so that box is gone; the rest are columns, not a line under each player. Height and Injury risk are new here (the Finder has them).
- "Recommended" on the block names each player's reasons in one line.
- The want form is a panel on the right; the list stays in view.
- The payroll chart stays beside the block and is hidden on Wants.

**Also in this patch (the coordinator's ask):** a prospect's College page in line with the player card (`player-strip.css` only): Per game / Advanced as underlined words, the outlook as one row without boxes, Plays like as the Closest players tiles with the playstyle kept.

**Tests:** `tests/trade_desk_lists.test.cjs`, plus the older `team_wants`, `team_block_quick_pass4` and `trade_desk_*`.
