# PASS61-FIT · Richer, engine-checked fit relationships; a fit map you can drag (Pass 6.1 worker, Opus)

Progress: 9/9 - review fix done (sizes say what they are; shares in the game's words); ready for review

## Report (Dec 15): ready for review

**TL;DR**
- The fit map is free now. You can drag players from the roster onto it and off it, move anyone anywhere (positions are kept per team and map), and put six, seven or more players on it. Any team's map opens from its team page without touching Home or your team.
- Every relationship comes from a rule the game really applies and was measured in games. A pair can hold several at once (Wembanyama and Castle set each other's screens and also compete for shots), and each one has its own strength in the five it is read in.
- The current five is labelled "Now: your current five" and every other five is labelled hypothetical. A relationship both fives share at different strengths shows both strengths in the Now, Both and hypothetical views. No game rules changed.

**Fixed after review (Dec 15)**
- **Points on a relationship:** the number on two rim protectors and on the toughest matchup is the pair's effect in the five on the map: what the two are worth together, less what each would be worth beside an average player of the other's size. The research table averaged that over every Washington five and centred it, so it read smaller (Kessler and Murray-Boyles: −0.73 by the same formula, −0.75 in games). In the current five it is −1.77, because no third rim protector is on the floor.
  - The sentence now says exactly what the number is: "Beside Kessler, Murray-Boyles's rim protection is worth about 2 points per 100 possessions less than beside an average big."
  - A game check of that pair in that five measured −1.42 ± 0.40, against the formula's −1.77. With VanDijk on the floor too, it measured −0.89 ± 0.41, against the formula's −0.40.
  - The research table now uses the map's own formula; its earlier formula column used a rough scale.
- **Shares:** the browser rounded ball-screen and shot shares itself, so 0.45 showed as "about 5 in 10" next to a sentence saying 4 (the games say 0.43). It now shows the game's own words.

### What changed for the player

**The map**
- **Dragging:**
  - Drag a roster player onto the map to add him. Dropping him on a player swaps the two, as before.
  - Drag a player off the map onto the roster to take him off.
  - Drag anyone to a new place on the map.
- **Kept positions:** where you put people is kept for that save, team and map. Your Team's map, the trade map and each other team's map have their own layouts. "Reset layout" puts everyone back.
- **Keyboard and button ways for every drag:**
  - The "+" beside each roster name adds that player.
  - "Take off the map" in his panel, or Delete on his circle, removes him.
  - Arrow keys move a selected player; Shift makes the steps bigger.
  - Undo and Reset work as before.
- **More or fewer than five on the map** ("Seven players on the map"):
  - Each pair is read in a real five.
  - Pairs inside your current five are listed once under "In your current five".
  - Every other pair is listed under "Each in its own five", with its five named ("In a five with Dybantsa, Haliburton and Wallace").
  - Never six on the floor, no Now/Both switch, and nothing said about the group as one five.
  - Back to five players, the five is read as one again.
- **One line per pair:**
  - The line takes its lead class's colour and carries one icon per relationship, side by side.
  - Its spoken label lists them all ("Wembanyama & Castle: Ball screens, Shot demand").
  - Pointing at the line or selecting it lists each relationship with its sentence and strength.
- **Labels:** the labels of two stacked alternatives now sit beside their circles instead of over them.

**Comparison wording**
- "Now: your current five" (another team's map: "Now: their current five"). Any other five is labelled "Hypothetical: Jakučionis for Murray-Boyles", or "After the deal (hypothetical)" after a trade. The switch reads Now / Both / Hypothetical.
- A hypothetical five's panel says "Compared with your current five", then lists Gained, Lost and "Another strength than now".
- **Shared relationships at different strengths:**
  - Every view shows both numbers, for example: "Now: sets about 4 in 10 of Dybantsa's ball screens · Hypothetical: about 6 in 10".
  - Its icon carries a small gold ± mark.
  - The Both view lists them under "In both fives, at another strength".
  - A relationship at the same strength in both fives is not flagged.

**Another team's map**
- Each team page's "Core and roles" tab has a "Fit map ↗" button, styled like Home's.
- It opens, for example, "Oklahoma City Thunder: fit map": their current five, "Minutes: their coach's minutes", and the line "Their team as their coach plans it: nothing of yours changes."
- Trying their players is only a preview. Closing the map returns to their page.
- Checked in the browser: Home still shows Washington, and Your Team's fit read is still Washington's.

### The relationships: research in short
**How it was measured**
- The game's own engine (nothing in it changed), on Washington's ten most-used players: all 252 of their fives, against three real opponents, 150 games each.
- Plus four look-alike tests on other rosters.
- The full table, with engine paths and inputs, is under Research below.

| Relationship (class) | What the game does | Shown as | Measured (points per 100 possessions) |
|---|---|---|---|
| Ball screens (Complement) | Picks each ball screen's screener by how often each teammate screens. The defense picks its coverage by who screens. | Who sets most of a handler's screens in this five, and the coverage his screens draw. Neutral. | Changes the coverage, not the points. A guard's screen draws a switch or show about twice as often as a big's; points per screen play differ by under 0.03. |
| Pick and roll (Complement) | A roll behind a show or a trap is open more often. | Helps (strict conditions kept). | Small: at most 0.02 points a roll. |
| Toughest matchup (Cover) | The coach puts his best on-ball defender on their biggest scorer. | Helps. In points per 100, said from the stopper's side: "Beside Jakučionis, González guarding their top scorer is worth under 1 point per 100 possessions more than beside an average guard." | About +0.2 for Washington's pairs, averaged over their fives (+0.16 in the fives the map reads). |
| Two rim protectors (Overlap) | The game counts a five's best rim protector most and the rest at their average. | Costs. In points per 100, said from the better rim protector's side (see above). | −0.26 to −0.75 averaged over Washington's fives: the three biggest pair effects there. In one five it can be more: −1.77 by the formula and −1.42 ± 0.40 in games for Kessler and Murray-Boyles in the current five. |
| Shot demand (Competition) | Each shot goes to a player by how much he wants the ball. | Neutral, with each player's points a shot. | Shots move between the two. It helps when the better shooter takes them (Dybantsa and Tatum +0.32). |

**What is not drawn as a relationship**
- **Dropped,** because they were too small or had the wrong sign: drawing their best defender, two stoppers, and the offensive and defensive glass.
- **Never pair lines:** creation, three-point spacing, perimeter defense, rotations and pace. The game averages these over the five, so they stay notes about a five.
- **Scale:** five-level quality dwarfs all of this. Washington's fives range over 17 points per 100. The biggest pair effect is under 1 averaged over their fives, and about 2 in a single five.

**Look-alikes whose relationships differ** (Washington, measured)
- **Bigs:** Kessler and VanDijk (centres, 81 and 78 overall). Beside Murray-Boyles, Kessler does 0.56 points per 100 worse than VanDijk would. Both overlap with Murray-Boyles at the rim, and Kessler more so.
- **Forwards:** Murray-Boyles and González (both defensive forwards). Beside Kessler, Murray-Boyles is 0.80 worse. He is the team's second-best rim protector, so he overlaps with Kessler; González does not.
- **Wings:** González and Tatum beside Dybantsa: −0.60 for Tatum. Tatum and Dybantsa both want the ball, and shots Dybantsa takes from Tatum are worth more (1.05 against 0.93 points a shot).
- **Guards:** Haliburton and Wallace (point guards, 83 overall each).
  - Haliburton runs about 9 ball screens a game in these fives (Wallace 3.6), most of them set by Kessler.
  - Wallace's own screens draw switches and shows.
  - A real measured difference beside Jakučionis (−0.62) is not explained by any one rule, so the map says nothing about it.

**Examples on the map** (Dec 19 save)
- **San Antonio:** Wembanyama and Castle each set some of the other's ball screens and compete for shots: one line, two icons.
- **Memphis:** Boozer and Touray overlap at the rim (costs under 1 point per 100) and compete for shots.
- **Washington, Jakučionis for Murray-Boyles:**
  - Kessler sets about 6 in 10 of Dybantsa's and of Haliburton's ball screens (now about 4 in 10 of each).
  - The two-rim-protector cost is gone. In the current five, Murray-Boyles's rim protection is worth about 2 points per 100 less beside Kessler than beside an average big.
  - Haliburton and Dybantsa's shot demand stays about 6 in 10 and is not flagged.
- **League-wide:** across the 30 teams' current fives, 12 pairs hold more than one relationship. By kind: ball screens 54, shot demand 29, pick and roll 8, two rim protectors 5, toughest matchup 1.
- **Fewer, more specific lines:**
  - Washington's whole-roster read now lists 10 relationships instead of 31.
  - Most of the cut lines were "who screens for whom" and shot-demand lines repeated for pairs read in guessed fives (9 and 8), plus second screeners for the same handler and the two old "stopper" lines.

### Evidence
Screenshots are in `.claude/worktrees/p61-fit/output/p61-fit/shots/`, at 1280x720 and 1440x900.
- **Before** (`before-1280/`, `before-1440/`, the Pass 6 code): map, hypothetical, both, now, and the team page with no Fit map button.
- **After** (`after-1280/`, `after-1440/`):
  - `map.png` ("Now: your current five"), `hypothetical.png`, `now.png`.
  - `both.png`, `both-pair.png`: Kessler with Dybantsa and Haliburton in both fives, both strengths shown.
  - `moved.png` then `moved-after-reload.png`: Wallace dragged to a new place, still there after a page reload.
  - `seven.png`: VanDijk dragged on from the roster and Joksimovic added by his button, seven on the map.
  - `drag-off.png`: Joksimovic dragged off, six on the map.
  - `team-page.png` (the Fit map button), `other-team-map.png` (Oklahoma City), `home-after.png` (Home still Washington).
  - `sas-pair.png`, `mem-pair.png`: pairs with two relationships.
- **Research data:** `output/p61-fit/research/`. The script is `scripts/research/fit_pairs_1215.py`.
  - Its new `pair` command checks one pair in one five in games (results in `pair_kessler_murray-boyles*.json`).
  - `size_check.py` reconciles the map's sizes and shares with the research table and the games.

### Tests run
- **Python, focused** (nice -n 10): 94 tests, all pass.
  - `test_fit_map`: 22 tests, seven of them new. They cover several relationships per pair, tones and strengths per five, screens only in a named five, a group read pair by pair, another team's read, and the old link being gone.
  - The seventh (after review) pins a shown size to the engine for one Washington pair: Davis and Sarr's rim overlap equals the engine's own rim term with each replaced by an average big, in their five and in another five. It also checks that the sentence says exactly that, and that a share's words are the sentence's own.
  - Also run: `test_lineup_fit`, `test_pair_fit`, `test_roster_fit`, `test_team_fit`, `test_team_page`, `test_rookie_fit`, `test_lineup_roles`.
- **Browser:**
  - New `tests/fit_map_free.test.cjs`, 9 tests:
    - several relationships on one line;
    - a shared relationship's two strengths in Now, Both and hypothetical;
    - a deal's five, and a five made from it;
    - positions kept and reset;
    - a group of six or seven, with players taken off by Delete, by button, or by Undo;
    - another team's map;
    - the team page button;
    - after review: a share shown in the game's own words, never re-rounded;
    - after review: a priced relationship in both fives shows its sentence once and the other number alone, even when a name contains "all" (Wallace).
  - Updated `tests/fit_map_compare.test.cjs`.
  - Then every browser test once: 1,111 pass, 0 fail.
- **The full Python suite was NOT run** (workers don't run it). It should run before merging, since `app_actions.py` changed.

### Speed
- Each read behind a drag takes about 0.02 s once the first read is done (groups of 4 to 8 players).
- Another team's first read takes 0.7 s.
- The very first fit read after the server starts takes about 26 s on this save. That is pre-existing: 27.7 s with the Pass 6 code, mostly the 50 bench swaps and the league ladders.

### Decisions and open questions
1. Ball screens and shot demand are drawn as neutral facts, with no "helps" or "costs". The games showed who screens changes the coverage, not the points, and shared shots cost nothing in themselves. If the user wants only lines that help or cost, a filter could hide the neutral ones.
2. The toughest-matchup relationship is rare (one current five in the league). It needs a clearly better on-ball defender taking their top scorer off a much weaker one.
3. With more than five on the map, a pair in your current five is read in it. Any other pair is read in the five the two would most likely share, players on the map first.
4. Positions are kept in the browser (per save, team and map), not in the save file, so they don't travel with a save to another computer.
5. A measured difference that no single rule explains (Haliburton or Wallace beside Jakučionis) is left unsaid rather than guessed.

### Files touched
- `src/nba_gm_data/fit_map.py`: relationships with a tone and a strength per five; the group read; another team's read.
- `src/nba_gm_data/app_actions.py`: `lineup_fit` takes `team` and `group`; another team gets their coach's minutes.
- `src/nba_gm_data/gui/fit-map.js` and `fit-map.css`: the free map, the wording, both strengths, the group panel, the team page button style.
- `src/nba_gm_data/gui/home-depth.js`: Home's map passes its team and layout name.
- `src/nba_gm_data/gui/team-page.js`: the Fit map button on Core and roles.
- `src/nba_gm_data/gui/index.html`: cache tags.
- `scripts/research/fit_pairs_1215.py` (new).
- `tests/fit_map_free.test.cjs` (new), `tests/fit_map_compare.test.cjs`, `tests/test_fit_map.py`.
- **Not touched:** anything the simulation reads (`stage2/`), `pair_fit.py`, `lineup_fit.py`, `roster_fit.py`, `trade-fit.js`.

### Seams
- **Trade Room:** `trade-fit.js` is unchanged.
  - `FitMap.load` and `FitMap.open` keep their API. The new options are optional: `team`, `layout`, `foreign`, `request`, `title`.
  - The trade map keeps its own layout.
  - A sixth player on the trade map reads a group with the trade's players in and out.
- **Team page roster:** the bench rows under Guards, Wings and Bigs are cramped at 1280 and 1440 (one word per line, labels overlapping). The before shots show the same, so it is not from this task.
- **First fit read:** about 26 s after a server start (pre-existing; see Speed).
- **Engine card cache** (`stage2/cards.py`, not mine): `card_for` caches a card without its size group. A card first built elsewhere with the default group keeps "wing" (for example Anthony Davis in a fresh career), and `pair_fit` reads `card.group` in a few places. The fit map uses each player's own group, and the game passes groups separately, so neither is affected. It is worth a look by whoever owns the cards.

## Plan (M = 9)
1. Read the rules, notes, approved player model and the existing fit code.
2. Research: map every two-teammate interaction in the active Stage 2 engine (code path, inputs, sign).
3. Research: matched-swap experiments for the candidate pair mechanisms (modest runs, nice -n 10).
4. Research: similar-player examples on copies of p61_was_dec19 (Washington and other teams); write and commit the
   finding (research table + vocabulary decision) before building.
5. Build: richer pair links in the fit read (several per pair, offense/defense, helps/hurts, strength per five).
6. Build: map interactions (drag on/off, free node positions remembered per team and map, more than five players,
   keyboard/button alternatives, another team's map from its page without switching the managed team).
7. Build: comparison wording (current five vs hypothetical alternatives; a shared link with two strengths shown right).
8. Tests (Python + browser) and screenshots at 1280x720 and 1440x900.
9. Report at the top of this file; commit WIP.

## Brief (the coordinator's prompt, verbatim)
You are worker FIT in Pass 6.1 of the NBA GM Sandbox. Your worktree:
/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.claude/worktrees/p61-fit (branch claude/p61-fit). Your
server port 8812, headless-Chrome DevTools port 9412, scratch folder output/p61-fit/. Task file:
docs/agents/tasks/pass61-1215-fit.md (create it with this brief, a Progress line and a resume state).

FIRST read .../pass61-1215/docs/agents/tasks/pass61-1215-worker-rules.md and follow it exactly. Then AGENTS.md (note
rule 7: four layers kept apart: raw technique skill, raw physical tools, tendencies, coach usage; the user's taste
follows Nerd Sesh, Basketball Index, Taylor Metrics), the UI style guide, the Pass 6 report, and in your worktree:
docs/agents/tasks/pass6-1215-fit.md, offer-proto-1215.md, offer-proto-1215-fit-engine.md, fit-1213.md,
docs/PLAYER_OBJECT_THREE_COLUMN_MAP_2026_11_12.md (the approved 94-input player model).

### The user's brief for you (verbatim)
"Preserve the approved constellation, four classifications and symbols. Allow dragging players from the roster onto
and off the map, repositioning nodes freely with stable positions, and evaluating more than five players. Retain
accessible alternatives. Allow viewing other teams' maps without switching the managed team. Improve comparison
wording. Explicitly distinguish the current lineup from hypothetical alternatives. Verify that shared relationships
with different strengths are represented correctly across comparison views. The relationships currently feel too
generic. Investigate the full approved player model and active simulation to identify more specific, meaningful
basketball interactions. A pair should be capable of multiple offensive or defensive relationships simultaneously,
including a mixture of beneficial and conflicting effects. Communicate these through the approved icons without
excessive clutter. Demonstrate useful differences between superficially similar guards, wings and bigs. Verify the
basketball claims against the active engine. Avoid invented interaction bonuses, repetitive generic observations and
simplistic counts of positive indicators. Do not change simulation mechanics without separate approval."

### What exists
- fit_map.py (`lineup_fit` read), pair_fit.py (pair mechanisms traced to the Stage 2 engine: shot share, the stopper,
  ball screens, the roll vs a pull-up handler, rim protection overlap, spacing around a non-shooting star, the toughest
  cover), lineup_fit.py, roster_fit.py; GUI gui/fit-map.js (constellation, four classes Complement / Cover / Overlap /
  Competition, colours C, icons PATH, Overall / Offense / Defense, Pass 6's two-fives "Now / Both / After the deal"),
  pair-fit.js, roster-fit.js, home-depth.js (Your Team's Fit checkbox), trade-fit.js (Trade Room; owned by worker DESK:
  keep its API stable), team pages' "core and roles" tab (Pass 6 WANTS). Pass 6 rule: with more than five players, each
  alternative five is computed separately, never six on the floor, no five-wide conclusions unless one five is being
  evaluated; ball-screen and shot-share numbers only for a named five, words otherwise.
- The active engine for new saves is Stage 2: src/nba_gm_data/stage2/. The experimental possession engine
  (action_choice.py etc.) is OFF and must not be used as evidence.

### Phase A: research first (commit a written finding before building)
1. Map every place in the active Stage 2 engine where two specific teammates' inputs interact (not five-man averages,
   which must never be drawn as a pair link). Candidates: ball screens and screener quality vs the handler's pull-up,
   roll vs pop, handoffs, passer-to-finisher / assisted chances, cutters, offensive rebounding, defensive rebounding
   competition, transition and outlets, post entries, who guards whom (the stopper, hiding a weak defender, the rim
   protector sent to the worst shooter), switching or help rules, foul trouble or fatigue interactions, usage/shot
   competition. For each: code path (file:function), inputs, sign (helps, hurts, or both), size measured with
   matched-swap experiments in the style of scripts/research/fit_pairs_1213.py (modest runs; nice -n 10; one heavy job
   at a time).
2. Show on real rosters (copies of p61_was_dec19: Washington and several other teams) pairs of superficially similar
   players (two guards, two wings, two bigs of similar overall and position) whose relationships with the same teammate
   differ, each difference traced to inputs and the engine path.
3. Decide the vocabulary: several relationships per pair (offense and defense, helpful and conflicting at the same
   time), each mapped onto the four approved classes and an icon (add icons only within the approved family and style;
   no new classes), with a strength that depends on the five being evaluated. No invented bonuses, no generic lines
   that apply to most pairs, no counts of positives.

### Phase B: build
- Richer link rows: several per pair, each {kind, class, side offense/defense, helps/hurts, strength for this five,
  short words}; the map draws them without clutter (one connector per pair with stacked icons, details on
  hover/focus/tap).
- Map interactions: drag players from the roster onto the map and off it; reposition nodes freely, positions stable
  (remembered per team and map); evaluate more than five players under the Pass 6 rule; keyboard and button
  alternatives for every drag; view another team's map from its team page without switching the managed team
  (looking at another team must never change Home or the managed team).
- Comparison wording: name the current lineup plainly ("Now: your current five") and label every alternative as
  hypothetical; a relationship present in both fives with different strengths shows its two strengths correctly in
  Now / Both / After views (write a test).
- Keep the four classes, colours, symbols and the constellation look. No sim changes (don't edit stage2/ or anything
  the sim reads).

### Files I own
fit_map.py, pair_fit.py, lineup_fit.py, roster_fit.py, new research scripts under scripts/research/, gui/fit-map.js/css,
gui/pair-fit.js/css, gui/roster-fit.js/css, the Fit area of gui/home-depth.js, the team page's fit/core tab, the
`lineup_fit` action in app_actions.py, their tests, index.html cache tags. Not: Trade Room files (DESK), contract files.

### Proof
Screenshots at 1280x720 and 1440x900 before and after (Your Team's map with a drag on and off, a moved node that stays
put after reload, seven players, another team's map from its page with Home unchanged, a Both comparison with a shared
pair of different strengths). Focused tests and fit browser tests; new tests for multiple links per pair, strengths per
five, positions, >5 players, other team. Report at the top of this file, including the research table (mechanism,
engine path, inputs, sign, measured size) and the similar-player examples in plain words.

## Research (Phase A)

### Method
- Save: a copy of `p61_was_dec19` (Dec 19, 2034; Washington managed) made with `save_copy` into `output/p61-fit/saves/`.
  `scripts/research/fit_pairs_1215.py dump` writes every rostered player's inputs and engine card
  (`output/p61-fit/research/cast.json`, `flats.json`, 448 players).
- Games: the engine's own `stage2.game.Game` with the coach off and fixed fives (the FIT-1213 style), against three
  real opposing fives (Oklahoma City, Denver, New York: each team's five most-used players). A thin subclass only
  records; nothing in the engine changes. Each five is scored in expected points: the real points minus, for every
  ordinary shot and free throw, made-or-missed less its chance (same average, about half the noise: one five's
  game-to-game spread 8.6 points per 100 instead of 12.0). It also records every ball screen (handler, screener, the
  two defenders in the action and the coverage), who guarded whom on each shot, and the rebounds.
- Two designs: (1) Washington five-by-five: every five from Washington's ten most-used players (252 fives) x 3
  opponents x 150 games; each pair's interaction is how much better or worse the fives with both do than the two
  players' separate values predict (least squares over all 252 fives, centred so each player's pairs average zero).
  (2) Look-alike quartets on other rosters: two similar players (A, B) beside a teammate (T1) and beside a control
  (T2), three fixed others, 3 opponents x 400 games per arm: the difference in differences (A - B beside T1) - (A - B
  beside T2), with a paired standard error.
- Analytic check (`output/p61-fit/research/analytic.py`, scratch): the same pair interaction computed from the engine's
  own formulas (the rim term, the matchup rule and the defender terms, the rebound kernel) for every Washington pair.

### Where two teammates really interact in Stage 2 (and where they do not)

Sizes are pair interactions in points per 100 possessions (how much better or worse the two are together than their
separate values say), measured on Washington's ten (252 fives x 3 opponents x 150 games; noise about 0.09 a pair).
The Washington numbers are centred (each player's pairs average zero: a five always holds four pairs per player, so
only differences between a player's partners are measurable). "Formula" is the same interaction worked out from the
engine's own rule for every Washington five (`output/p61-fit/research/analytic.py`, `share_check.py`).

| Relationship | Engine path | Inputs that drive it | Sign | Measured |
|---|---|---|---|---|
| Two rim protectors | `stage2/game.py` `TeamState._refresh` (rim term = 0.6 x the five's best + 0.4 x its average), read in `Game._shot` on every close shot (drives, hooks, finishes) | rim protection (`rim_d`: interior defense, shot blocking, size and length) | hurts: the second adds little | Kessler + Murray-Boyles -0.75, Kessler + VanDijk -0.53, Murray-Boyles + VanDijk -0.26 (formula -0.73, -0.48, -0.38). The three biggest pair effects on the team, all this one rule |
| Cover (a stopper takes their top scorer) | `stage2/matchups.py` `assign` (size first, then the best on-ball defender on the biggest scorer) and the per-matchup terms in `Game._refresh_matchups` / `_shot` | containment, on-ball defense, closeouts, length, height | helps when the next man in line is a much weaker defender | Haliburton + Murray-Boyles +0.19, Jakucionis + Murray-Boyles +0.23 (formula +0.15, +0.09) |
| Shot demand | `TeamState._refresh`: the shooter is drawn by usage to the power 1.3 | usage (shot-creation tendencies, handle, size of role) and each player's own points per shot (his shot mix x his make tables) | either way: shots move between the two; it helps when the better shooter takes shots from the worse one | Dybantsa + Tatum +0.32 (formula +0.53): Tatum makes 0.93 points a shot, the team's fewest, so shots Dybantsa takes from him are worth more. Card points per shot match the games' to r = 0.97 |
| Ball screens | `Game._screen`, `screens.py` (screener drawn by screen weight among the other four; coverage from the height gap, the screener's defender and the handler's pull-up threat) | screen setting and screen-and-roll tendencies, strength; handler's self-created shots | how they play, not a gain: no measurable value | Kessler is the most frequent screener for every handler; a guard's screen draws a switch, show or trap much more often (Dybantsa as handler: 0.56 with Wallace screening, 0.24 with Kessler). Points per screen play differ by at most 0.03 by screener (under 0.15 a game) |
| Roll behind a pull-up handler | `Game._screen` roll branch | roller's finishing and roll share; handler's pull-up threat (drop against show or trap) | small help | at most 0.02 points per roll by handler: not measurable as a pair value |
| Drawing their stopper / hiding their big | the opponent's `assign` | usage, three-point threat | small | formula at most 0.13 for any Washington pair |
| Glass | `rebounding.py` kernel (pulls are shared, so two crashers overlap) | rebounding skill and crash tendency | hurts slightly | offensive glass Kessler + Murray-Boyles -0.13 (formula); defensive at most 0.05 |
| Two stoppers | `assign` | containment | against a one-scorer opponent they overlap; against real opponents with two scorers they do not | Gonzalez + Murray-Boyles +0.35 measured (formula against a one-scorer five -0.29). Not drawn |

Not pair links: creation, three-point spacing, perimeter defense, rotations, pressure and pace are five-man averages in
the engine (each player adds his part whoever is beside him), so they stay team notes, never a line between two players.

**The table and the map measure different things (review, Dec 15)**
- **The table:** each pair averaged over the 56 Washington fives that hold both, then centred. That is the only form the five-by-five games can measure.
- **The map:** the pair's effect in the one five it reads: what the two are worth together, less what each is worth beside an average player of the other's size (median inputs of the league's rotation players of that size). It depends on the five. For Kessler + Murray-Boyles:
  - −1.77 in the current five: with no third rim protector, Murray-Boyles would be the best one left if Kessler sat;
  - −1.69 beside González;
  - −0.40 beside VanDijk;
  - −1.23 averaged over all their fives, −0.73 centred (games −0.75).
- **The formula column** above is the map's own formula: 6.63 points per 100 per unit of the rim term, worked out from the engine's coefficients and a typical offense's close shots. It was 8.0 before (a rough constant in `analytic.py`).
  - The cover's formula leaves out the fouls a guard draws when he gets past his man, worth about 0.02 on these pairs.
- **The map's quantity checked in the engine's own games** (`fit_pairs_1215.py pair`): four arms, paired by seed, with the three others fixed — both players, each replaced by an average player of his size, and both replaced. 600 games against each of Oklahoma City, Denver and New York per arm.
  - Current five (Haliburton, Wallace, Dybantsa, Murray-Boyles, Kessler): −1.42 ± 0.40 measured; formula −1.69 (rim −1.77, shot share +0.08).
  - The same pair with VanDijk in for Wallace: −0.89 ± 0.41 measured; formula −0.32.
  - Both are within about 1.4 standard errors. The games confirm the size, and the drop in the second five has the right sign, but they cannot pin its exact amount at this noise level.
- **The shares the map quotes,** against the five-by-five games in the current five (450 games):
  - Haliburton + Dybantsa take 0.614 of the shots by the formula, 0.604 in games.
  - Kessler sets 0.450 of Dybantsa's ball screens (0.426 in games) and 0.419 of Haliburton's (0.395).
  - Murray-Boyles sets 0.335 and 0.311 (0.351 and 0.334).
  - Each player's points per shot: card against games within 0.05.

Five-level quality dwarfs all of this: Washington's 252 fives range over 17 points per 100, the biggest pair effect is
under 1 averaged over their fives (about 2 in a single five). Other rosters (paired four-arm tests, 400 games x 3 opponents per arm, about +/- 0.5 each): Garland or Carr
beside Duren -0.44, Ngongba or Sarr beside Okafor +0.33, Zion or K. George beside Quickley -0.92, Petrovic-Lundqvist
or Avdija beside Lively +1.06; only the last reaches two standard errors.

### Look-alikes whose relationships differ (Washington, measured contrasts)
- Bigs: Kessler vs VanDijk (centres, 80.8 and 78.2 overall). Beside Murray-Boyles, Kessler is worth 0.56 points per
  100 less than VanDijk relative to their other partners: both protect the rim, but Kessler is the stronger, so with
  him Murray-Boyles' rim protection counts for less (two rim protectors), and VanDijk leaves Murray-Boyles more to do.
- Forwards: Murray-Boyles vs Gonzalez (both defensive forwards). Beside Kessler, Murray-Boyles is 0.80 worse: he is
  the second-best rim protector on the team (1.24 against Gonzalez's 0.82), so he overlaps with Kessler at the rim.
- Wings: Gonzalez vs Tatum beside Dybantsa: -0.60. Tatum and Dybantsa both want the ball (usage .33 and .37);
  shots Dybantsa takes from Tatum are worth more (1.05 against 0.93 points a shot), while Gonzalez barely competes.
- Guards: Haliburton vs Wallace (point guards, 83.1 and 83.3). Haliburton runs 9 ball screens a game in these fives
  (Wallace 3.6), with Kessler setting the most of them; Wallace screens himself and his screens draw switches and
  shows. Defensively Haliburton is the one a stopper covers for (containment -0.38 against Wallace's +0.81).
  Their measured contrasts beside Jakucionis (-0.62) and Joksimovic (+0.32) are real but not explained by any one
  rule above (the opponents' matchups against three-guard fives are the likely source), so the map says nothing there.

### Vocabulary (decided)
Several relationships per pair, each a row {kind, class, side, tone, strength for this five, words}:
- Complement, offense: ball screens (who sets how many of whose screens in this five, and the coverage they draw: a
  fact, tone neutral); the roll behind a pull-up handler (kept with its existing gates; tone helps, small).
- Cover, defense: a stopper takes their top scorer from a weaker defender (tone helps; strength in points per 100 from
  the matchup rule for this five).
- Overlap, defense: two rim protectors (tone hurts; strength in points per 100 from the rim rule for this five).
- Competition, offense: shot demand (both want the ball; the shots they share in this five; tone helps or hurts by
  the share rule and their points per shot, neutral when it is close).
- Dropped: "drawing their stopper" (no measurable value), two stoppers (wrong sign against real opponents), glass
  (too small). No new classes; no new icons needed (the six approved icons cover the kept kinds).
- Strength is per five: the same pair in two fives can differ (Kessler's share of Haliburton's screens falls when
  Murray-Boyles also screens; rim overlap grows when the third rim protector sits). The comparison views show both.

## Boundaries
- Worktree `.claude/worktrees/p61-fit`, branch `claude/p61-fit`; WIP commits only; no push/merge.
- Server 8812 (stop when idle), DevTools 9412, scratch `output/p61-fit/`. Saves copied with `save_copy` into
  `output/p61-fit/saves/`. No Browser pane; headless Chrome via my own clip.mjs copy.
- One heavy job at a time, `nice -n 10`. No run_tests_parallel; focused modules + fit browser tests.
- No edits to stage2/ or anything the sim reads; no rating changes.

## Resume state
- Dec 15: task file made; rules, notes, fit code and Stage 2 engine read. Save copy at output/p61-fit/saves/p61_was_dec19.json;
  cast and flats dumped to output/p61-fit/research/ (448 players). One fixed-five game with the coach off takes ~13 ms.
  Next: engine pair map, then scripts/research/fit_pairs_1215.py experiments.
- Dec 15 night: research done and written above (factorial_team_was.json, quartets.json, analytic*.json in
  output/p61-fit/research/; scratch analysis scripts there too). Next: Phase B. Links: fit_map.links gets tone and a
  per-five strength (rim overlap and cover in points per 100 from the engine formulas, screens as share, shot demand
  with the share rule), drop "stopper"; then fit-map.js (drag on/off, stable positions, >5 players, other team's map,
  comparison wording), lineup_fit `team`, team page button, tests, screenshots.
- Dec 15 late: Phase B done and committed (relationships with tone and per-five strength, free map, groups, other
  team's map from its team page, comparison wording, both strengths in every view). Tests: fit Python modules (93) and
  every browser test (1,111) pass; screenshots before/after at both sizes in output/p61-fit/shots/. Report at the top.
  Server on 8812 stopped. Nothing left but review.
- Dec 15, after review: the priced sizes are the pair's effect in the five read; sentences now say so; table on the map's
  formula; game check of Kessler + Murray-Boyles in two fives; shares sent as the server's words. Screenshots retaken.
