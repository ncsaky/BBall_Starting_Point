# PASS61-FIT · Richer, engine-checked fit relationships; a fit map you can drag (Pass 6.1 worker, Opus)

Progress: 5/9 - building the richer links (research finding committed)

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
| Two rim protectors | `stage2/game.py` `TeamState._refresh` (rim term = 0.6 x the five's best + 0.4 x its average), read in `Game._shot` on every close shot (drives, hooks, finishes) | rim protection (`rim_d`: interior defense, shot blocking, size and length) | hurts: the second adds little | Kessler + Murray-Boyles -0.75, Kessler + VanDijk -0.53, Murray-Boyles + VanDijk -0.26 (formula -0.88, -0.57, -0.46). The three biggest pair effects on the team, all this one rule |
| Cover (a stopper takes their top scorer) | `stage2/matchups.py` `assign` (size first, then the best on-ball defender on the biggest scorer) and the per-matchup terms in `Game._refresh_matchups` / `_shot` | containment, on-ball defense, closeouts, length, height | helps when the next man in line is a much weaker defender | Haliburton + Murray-Boyles +0.19, Jakucionis + Murray-Boyles +0.23 (formula +0.17, +0.10) |
| Shot demand | `TeamState._refresh`: the shooter is drawn by usage to the power 1.3 | usage (shot-creation tendencies, handle, size of role) and each player's own points per shot (his shot mix x his make tables) | either way: shots move between the two; it helps when the better shooter takes shots from the worse one | Dybantsa + Tatum +0.32 (formula +0.53): Tatum makes 0.93 points a shot, the team's fewest, so shots Dybantsa takes from him are worth more. Card points per shot match the games' to r = 0.97 |
| Ball screens | `Game._screen`, `screens.py` (screener drawn by screen weight among the other four; coverage from the height gap, the screener's defender and the handler's pull-up threat) | screen setting and screen-and-roll tendencies, strength; handler's self-created shots | how they play, not a gain: no measurable value | Kessler is the most frequent screener for every handler; a guard's screen draws a switch, show or trap much more often (Dybantsa as handler: 0.56 with Wallace screening, 0.24 with Kessler). Points per screen play differ by at most 0.03 by screener (under 0.15 a game) |
| Roll behind a pull-up handler | `Game._screen` roll branch | roller's finishing and roll share; handler's pull-up threat (drop against show or trap) | small help | at most 0.02 points per roll by handler: not measurable as a pair value |
| Drawing their stopper / hiding their big | the opponent's `assign` | usage, three-point threat | small | formula at most 0.13 for any Washington pair |
| Glass | `rebounding.py` kernel (pulls are shared, so two crashers overlap) | rebounding skill and crash tendency | hurts slightly | offensive glass Kessler + Murray-Boyles -0.13 (formula); defensive at most 0.05 |
| Two stoppers | `assign` | containment | against a one-scorer opponent they overlap; against real opponents with two scorers they do not | Gonzalez + Murray-Boyles +0.35 measured (formula against a one-scorer five -0.29). Not drawn |

Not pair links: creation, three-point spacing, perimeter defense, rotations, pressure and pace are five-man averages in
the engine (each player adds his part whoever is beside him), so they stay team notes, never a line between two players.

Five-level quality dwarfs all of this: Washington's 252 fives range over 17 points per 100, the biggest pair effect is
under 1. Other rosters (paired four-arm tests, 400 games x 3 opponents per arm, about +/- 0.5 each): Garland or Carr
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
