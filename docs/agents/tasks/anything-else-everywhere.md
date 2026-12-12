# ANYTHING-ELSE-EVERYWHERE: "Anything else?" when you buy and on three-team deals

Progress: 7/7 - done, ready for review

Owner: Claude (side session), branch `claude/modest-ptolemy-1b3789` (worktree `modest-ptolemy-1b3789`).
Committed on the branch; not pushed or merged (the coordinator merges).

**TL;DR**
- "Anything else?" now works on every trade. When you're **buying** a team's player, you mark pieces of yours you'd
  rather keep, and the team names a different package of yours it would also take. On **three-team deals** you ask
  about one team's part at a time: what it sends you, or what you send it.
- The rules are the same as the first version. The answer is legal and passes the team's own normal check (for a
  three-team deal, the deal's own acceptance rule). It's about the same value. It never includes a marked piece, or a
  pick from the same round as a marked pick. "Nothing else" is a real answer, and each ask uses the team's patience.
- An ask takes about 1 to 2 seconds of its own. In talks it comes on top of the ~6 seconds every reply already takes on
  a late save (rebuilding the league). No new random numbers in AI-to-AI trading, and no rating changes.

## What changed, in plain words

**Buying (you want their player).** You can ask in the Trade Finder ("Get another team's assets") and in talks where a
team offers you its player or you called about one. Pick what of yours you'd rather keep:
- "Close, but we'd rather keep Stefan Joksimovic. Would you take anything else?"
- "Instead of Stefan Joksimovic, we'd take Alex Sarr, Daniel Jacobsen, Zaccharie Risacher and a 2029 first for Kon
  Knueppel."
- When nothing fits: "Nothing else of yours works for us at that value. Our price stands."

The player you're buying is never in the list. If a team is shopping its player, the new package still has to beat the
best rival bid. If the team already turned down a price, the new package can't go below it.

**Three-team deals.** The picker groups pieces by team: "Not interested in · from SAS", "Rather keep · going to CHI".
- You ask about one team's part at a time. Picking a piece of another part starts the selection over.
- The player the deal is about isn't listed, and pieces moving between the two other teams aren't yours to ask about.
- Only the asked team's part changes; the rest of the deal stays.
- The answer must pass the deal's own rule. A deal a third team joins (the bounded rule) is checked that way again.

Examples from a copy of the user's 2028 save:
- "Close, but we're not interested in Damari Monsanto. Is there anything else?" → "Without Damari Monsanto, we could
  send Donovan Sarr, a 2029 second-round pick and Jameer Nelson Jr."
- "Close, but we'd rather keep a 2035 second-round pick. Would CHI take anything else?" → "Nothing else of yours works
  for CHI at that value. The deal stands."

**Patience** works as in the first version. Each ask uses one of the office's asks for more, and the last one makes its
offer final. After that, asking is pressing: it costs standing, and the GM may end the talks.

## How it works (for the reviewer)

- `trade_alternatives.py`
  - `part_of` finds which team's part the marked pieces belong to and whose side is asked ("theirs" or "yours").
  - Two-team buying reuses the Finder's buying search, given the ruled-out pieces (`find_trade_for_assets(...,
    excluded=)`).
  - For a three-team part, `replacement_packages` builds the sender's own singles and pairs close to the marked pieces'
    league value and salary. It skips held players, inactive players and the deal's own pieces.
  - `multi_rows` rebuilds the deal with each package, evaluates it, and keeps the ones that pass `deal_accepts` (the
    same rule as `trade_talks._multi_accepted`, which now calls it).
  - `nearest_row` picks the closest in the asked team's price; the band is the same as the first version.
- `transactions.py`: when buying, `find_trade_for_assets` passes `excluded` to the user's package search. The pick
  exclusion goes to `finder_buy_adjusted`, and the final filter checks the user's side. Nothing changes when `excluded`
  is not given, so AI trading is untouched.
- `trade_talks.py`
  - `_anything_else` handles buy, sell and multi talks.
  - Sell talks keep the ruled-out pieces out of later steps (`ladder` with `excluded`, `opening_room`).
  - Three-team talks keep them per part (`unwanted_parts`), and `_multi_next` never adds a ruled-out second.
- Screen: `unwantedGroups` (app-trade-tiles.js) builds the picker groups; `wireUnwantedPicker` allows one part at a
  time. The Finder shows the ask on buying cards and three-team cards; talks show it for buy, sell and three-team.
  Cache tags are bumped.

## Tests

- New `tests/test_anything_else_everywhere.py` (16 tests). It covers:
  - finding the part
  - buying answers
  - sell talks: another package of yours, then a plain no, then final, then pressing; a shopped player's rival bid
  - three-team talks: either side, nothing else, one part at a time, no ruled-out second added back
  - end to end on the new-save league: buying Herbert Jones from New Orleans, and three-team deals built from real
    Finder trades with a third team swapping seconds under the bounded rule
- New `tests/anything_else_everywhere.test.cjs` (5 browser tests): picker groups, one part at a time, buying and
  three-team Finder cards, sell and three-team talk cards.
- Updated three old expectations that said buying and three-team deals get no ask: `test_trade_anything_else`,
  `test_talks_you_call` and `trade_anything_else.test.cjs`.
- Run (see the board row for the final run):
  - all browser test files
  - the trade-talk, trade and Finder modules: half of a 37-module trade run passed (249 tests) before a laptop restart
    cut it off; the other half (22 modules, 351 tests, including the new ones and all trade-talk modules) was rerun on one worker: all pass. `test_foundation` (38 minutes) was not run.
- **The full suite has not been run.** Per the coordinator, it runs on GitHub before the merge.
- In the game, on a copy of the 2028 save (port 8807, since deleted):
  - Screenshot-checked a three-team offer: the grouped picker, the asked part's answer, and one part at a time.
  - Checked buying in the Finder through the same server actions after the laptop restart closed the browser.

## Speed

- A Finder ask takes 0.7 to 2 seconds.
- A three-team ask evaluates at most 10 rebuilt deals, about 1.3 seconds.
- In talks, each reply on the 2028 save takes about 6 seconds before any ask (it rebuilds the league from the save).
  That was already so and is not changed here.

## Limits

- A single second-round pick asked about in a three-team deal almost always gets "nothing else". That's on purpose:
  another second never counts as something else.
- There were no natural three-team Finder results on the teams checked. Three-team checks used deals built from real
  two-team trades plus a third team swapping seconds.

## Files

`src/nba_gm_data/trade_alternatives.py`, `trade_talks.py`, `transactions.py` (the Finder's buying branch only),
`gui/app-trade-tiles.js`, `gui/app-trades.js`, `gui/trade-talks.js`, `gui/trade-talks.css`, `gui/index.html` (four
cache tags), `tests/test_anything_else_everywhere.py`, `tests/anything_else_everywhere.test.cjs`,
`tests/test_trade_anything_else.py`, `tests/test_talks_you_call.py`, `tests/trade_anything_else.test.cjs`.
