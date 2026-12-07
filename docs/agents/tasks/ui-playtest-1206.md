# UI playtest notes, Dec 6 2026 (UI-PLAYTEST-1206)

Progress: 3/3 - merged 2026-12-06 (value bars; the option-row note went in with CONTRACT-OPTIONS-1206); round closed

Owner: Sonnet UI session (started by the coordinator), branch `codex/ui-playtest-1203`, folder `BBall_codex_ui_playtest_1202`.
Last round: `ui-playtest-1203.md`. Nothing is committed here; the coordinator reviews and commits.

## Objective

Play-test with the new trade values (stars now run to about 900). Fix the value bars and rings first, then work through the
user's UI notes in small, checked batches.

## Boundaries

- Allowed: `src/nba_gm_data/gui/*`, `tests/*.test.cjs`, this file, the board row, `.claude/launch.json` (`gui-preview` save path only),
  `app_actions.py` only if a note needs data the page does not get.
- Not allowed: trade-engine files (`transactions.py`, `trade_*.py`, `trade_value_scale.py`, `multi_team_trades.py`, `play.py`,
  `save.py`, `schema.py`) or their tests. Engine questions go under "For the coordinator".
- Never commit, stash, reset or check out files. Test saves are throwaway. Don't poke the user's game while it is simming.
- Browser tests: `node --test tests/<name>.test.cjs`.

## Notes

- Batch 0: Trade value bars: the shown number is still the server's. The bar is now logarithmic with a top of 900
  (`tradeValueFraction` in `app-trade-tiles.js`: about 60 -> 29%, 150 -> 49%, 500 -> 82%, 900 -> 100%), used by the trade tiles,
  the roster/assets table, the trade block and the player card's Trade Value ring. The side-total bar in the trade stays linear
  (top 600, or the bigger side). `trade_room_redo.test.cjs` updated.

- Batch 1 (note: VJ Edgecombe's option on Set the Roster looked like a deal already in place): his 2027-28 and 2028-29 years are both team
  options in the contract data (`contracts_public_players_2026.json`); the one being decided now is 2027-28 (due Nov 2), 2028-29 is decided next
  year. The page counted both option years in his "Current deal" ($x × 3) and showed the option as a bare amount. Now a pending option row's
  Current deal counts only the years before the option, and the Money cell says "for 27-28". `offseason_checklist.test.cjs` passes (8). Not seen
  on screen: my test save (NYK) has no pending option.

## For the coordinator

- Batch 1: option years sit in every salary list as ordinary years. The Contracts table colours a year as "New contract" when the salary jumps
  more than 9% (`assets-desktop.js` `assetContractCell`); a rookie's fourth-year option step (Edgecombe 12.2 -> 15.4) trips it, so 2028-29 reads
  as a new contract. The cap chart and salary table also show option years as committed money. A real fix needs the dashboard rows to carry
  which years are still options (for example `option_by_year`, from `contract_option_rows`) so the page can mark them and skip the jump rule.
  **Done by the coordinator (CONTRACT-OPTIONS-1206, 2026-12-06):** `option_by_year` now ships with every salary list and every
  contract screen marks option years; `offseasonCurrentDeal` was rewritten there. See `contract-options-1206.md`.

## Resume state

- User's game: preview `game`, port 8766 (tab "seed"). My checks: `gui-preview`, port 8765, a throwaway NYK save (its save folder is an old temp path; I
  could not edit `.claude/launch.json` from this session, the file is protected, so `gui-preview` was left as is).
- Checked: trade room pick-assets lists and the deal step (bars separate 60 / 150 / 365). Tests passed: trade_room_redo, trade_profiles,
  trade_workspace, card_1202, player_pages, compare_pick_1203. The player card's Trade Value ring (old pop-up card only; the player page does not
  show it) uses the same scale and shows three-digit values whole; not seen on screen. Trade block and assets table use the same function, not seen on screen.
- Cache labels bumped in `index.html` for app-trade-tiles, assets-desktop, app-player-card.
