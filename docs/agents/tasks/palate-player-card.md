# PALATE-PLAYER-CARD

Progress: 6/6 - built, checked in the running game and committed to its branch (user's OK, Dec 23); not merged

**Ask:** build the player card the user chose over 26 Palate rounds into the game (`.palate/DESIGN-BRIEF.md`, picture `.palate/design-non-extension-player-card.html`).

**What changed**
- `tokens.css`: the card's four font weights, with the other shared values.
- Inter Tight (SIL Open Font License, from Google's font library) in `gui/assets/fonts/`, declared in `tokens.css`, listed in `pyproject.toml`. Only the player card uses it.
- New `gui/player-strip.js` (markup, movement, sorting, hover box, Health table, projection chart) and `gui/player-strip.css`.
- `app-player-card.js`: a player with full ratings gets the strip; anyone else, and the game outside page layout, keeps the older card.
- `player-career.js`, `roster-fit.js`, `card-versus.js`: one small branch each, so their parts draw in the new layout.
- The styles sit in a CSS layer with every line important. That beats the older long selectors whatever their length and touches nothing outside `.px`. Values that vary per player are passed as custom properties, because a plain inline style is cleared inside the card.

**Left as they were:** the contract talks, option and signing pages and a prospect's college page keep their own layout inside the strip. The extension talks have their own approved design, to build after the waiting combined patch lands.

**When `night-all-3.patch` lands:** only `index.html` clashes (version stamps). Its two new lines in the old identity block (`scoutCallLine`, `trainingLine`) also need a place in `news()` in `player-strip.js`.

**Not shown any more, on purpose:** the payroll bar chart (now the share of payroll each season, the total on hover); folding a ratings group (a click sorts it instead); centimetres and kilos (on hover); the captions under the courts (on the court names' hover).
