# Players as people: build

Progress: 1/7 - slice 1 (groundwork and personality) built and tested; slice 2 waits for the user's go-ahead

Owner: Claude (side session, branch `claude/practical-bouman-1acf7e`). Design: `players-as-people-design.md` (all ten choices answered 2026-11-30). User go-ahead for slice 1: 2026-11-30 ("Yes, build slice 1").

## Slice 1: groundwork and personality (done 2026-11-30)

**What changed for the game**

- **A player's role is judged against what his level earns.** Each player expects the minutes a player of his level gets on an average team, ranked by overall rating within his position group (centres against centres, everyone else together, because a team plays one centre at a time). A tenth man at 10 minutes is now content; a starter-level player at 10 minutes is not. Role mood moves a few percent toward its new level each game, so a month of a changed role shows and one odd game does not. Extra minutes please a player less than missing minutes hurt. Players 34 and older expect a little less.
- **Every player has a personality**: how soon he speaks up (patient, ordinary, outspoken) and how he behaves when unhappy (professional, ordinary, difficult). Hidden, fixed for his career, and used from slice 2 on. Nothing reads it yet.
- **90 hand-set personalities** for each team's top three players in a new save, from a sourced research pass on public basketball behaviour (trade requests, holdouts, team suspensions, public criticism of the team, fights with teammates; off-court matters and health excluded): 11 difficult, 6 professional, 11 outspoken, 20 patient (mostly young players), the rest ordinary. Three of the newest calls were spot-checked against the reporting (Morant's suspension for his clash with his coach, Thomas's "they don't believe in nobody", Gobert calling out his teammates). Porziņģis was kept ordinary: one skipped exit meeting is too thin.
- **Their public reputation shows on the player page** as one short line under the draft line (24 players have one, for example "Requested trades from three teams", "Took a big discount to help the Knicks"). The traits themselves stay hidden.
- **The AI's "wants out" list now clears.** A player put on his team's trade-pressure list (failed extension talks on a losing team) comes off when he is traded, signs a new deal, or leaves the league's rosters. It used to keep him for ever. LeBron James never stays on it.
- **A help line no longer says morale shapes game results.** The engine does not read morale.

**Where it lives**

- `src/nba_gm_data/player_people.py` (new): personality, expected minutes, role target, the per-game role step, trade-pressure pruning.
- `data/overrides/player_personality.json` (new): the 90 hand-set players with evidence, sources and confidence.
- `save.py`: a new save stores expected minutes in `save["player_people"]` and opens role moods from them; the per-game role step; a monthly refresh and the daily pruning next to the contract-talks daily work.
- `trade_morale.py`: a trade's role change judged the same way.
- `app_actions.py`, `gui/app.js` and `gui/card-pages.css`: the reputation line (it wraps at 180px, because the name column runs under the summary ratings beside it); `gui/index.html` cache versions.
- Tests: `tests/test_player_people.py` (new, 8 tests); `tests/test_trade_forecasts.py` (one check rewritten: a traded star's mood now rises when he moves into a bigger role than he had; leaving still costs a point); `tests/tutorial.test.cjs` (the help line).

**Checked in the game** (a fresh Cleveland save on a separate preview server): James Harden's page shows "Requested trades from three teams" under his draft line, wrapping before the ratings.

**Measured**

- Cost: the monthly refresh took 0.04 seconds of processor time in a simulated October 20 to November 30 (299 games); the daily pruning rounds to zero. Making a new save costs about 2 seconds more (ratings for every player, worked out once).
- Where role moods settle after that month (from the minutes actually played): middle half between 54 and 68, about 6% of regular players clearly unhappy with their role (under 42). The unhappiest are players rated as rotation regulars who are buried: Thybulle, Sochan, Jerami Grant, Middleton, Poole.
- The game's results do not change: nothing in the game engine reads morale.

**Not done in slice 1**

- No player speaks yet: no inbox items, news, conversations or requests (slice 2 on).
- Expected minutes were shaped on the current engine's minutes; retune on Stage 2 in slice 2's multi-season run.

## Resume state

- 2026-11-30: slice 1 built, focused tests pass (player people, trade forecasts, contract talks, tutorial). Quick suite: see the board row. Next: the user's go-ahead for slice 2 (the ladder for the user's team, read-only, with the off switch).
