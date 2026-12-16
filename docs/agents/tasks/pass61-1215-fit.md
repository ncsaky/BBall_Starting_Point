# PASS61-FIT · Richer, engine-checked fit relationships; a fit map you can drag (Pass 6.1 worker, Opus)

Progress: 2/9 - mapping the engine's two-teammate interactions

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
