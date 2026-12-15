# What the Stage 2 engine really does between teammates (PASS 5 research, Dec 15)

Read-only code audit of `src/nba_gm_data/stage2/` (subagent, verified spot checks by the coordinator). Grounds the fit
explanations: a reason may claim only what is listed here as PAIR, and must call LINEUP effects team-wide.

## Pair effects (a named teammate changes a named teammate's outcome)
- **Who shoots:** usage^1.3 share among the five (game.py:479-480). Two high-usage players take shots from each other
  (the only true "Competition"). Playoffs only: makes fall 1.6 per point of shot share above a fifth (playoffs.py:61).
- **Ball screens:** 70% of self-created shots come off a ball screen. Screener drawn by scr_w × exp(-0.5 × his
  defender's contain_d) (game.py:778-782). Coverage from the screener's defender (size, contain, rim_d), screener big or
  not, the handler's pull_threat, star usage and scheme (screens.py:83-106).
  - Drop: contest lost = 0.45 + 0.25 × (screen_q − navigation) → opens pull-ups, lifts beat (game.py:836-841); the
    screener's defender supplies half the rim term on the handler's drives.
  - Switch: the screener's defender guards the handler (game.py:828-831); roll gets +0.10 per 10 cm the roller has over
    the switched defender.
  - Rolls: show/trap +0.15 × (1 − rotation); drop −0.20 × that big's rim_d (game.py:812-826). Screen assists credited
    to the screener on 91% of makes off screens (game.py:1310, 1333).
- **Matchups:** perimeter assignment maximises height fit + 6 × coach scale × scorer threat (log usage) × defender
  contain + 2 × defender rim_d × how little the scorer spaces (matchups.py:45-76). So the other team's best contain
  defender goes to our biggest scorer (the next scorer gets an easier man) and their rim protector to our worst spacer.
- **Rebounding:** per-player pulls normalised together among the ten (rebounding.py:135-183); a teammate's pull shrinks
  yours; box-outs go tallest to tallest (game.py:721).
- **Fouls:** shooting fouls charged to teammates by exp(d_foul) (game.py:917-926); credit-only links (steals ×2.5,
  blocks ×2 / ×1.5) are not fit.

## Lineup (team-wide) effects: never phrase as one player helping another
- Every shot: 0.385 × five-man create + 0.254 × five-man space (game.py:524-527). Passing never changes a make;
  assists are credit only (cards.py:142; game.py:322, 1372-1376).
- Rim protection: 0.6 × best rim_d + 0.4 × five-man average (game.py:528-529) on every opposing rim/short shot. The
  same whatever the perimeter defender's containment: **"protects the rim behind X" is not a pair effect**. A second
  protector adds only the 0.4/5 average share (real diminishing return = Overlap).
- Catch shots: lineup perimeter + 0.07 × lineup rotation; pace and transition from five-man averages (T05, T17).
- No help/rotation events, no sagging, no movement-shot kind, no off-ball screens (S25, S26, T10, S13, S14, S21, S22,
  S46 unread in Stage 2). Catch threes above the break blend catch and movement grades by T03 (cards.py:277-278).

## Individual inputs that separate same-position players
rim_d (largest spread; counts 0.68 if he is the five's best protector, 0.08 otherwise), scr_w (≈10× range), screen_q,
roll share, the shot menu (three/post/drive volume), own make grades, usage, space and pull_threat (they move which
defender guards him and the drop call), contain/onball/post defense, rebounding profile (S29-S32, reach, crash T12,
box-out T13), d_foul, ft.

Sizes (log-odds of a make, p90 vs p10): best rim protector vs median ≈ 0.34 on opposing rim shots; create 0.074 and
space 0.020 on every shot; closeout 0.08 on threes; on-ball on pull-ups 0.15 (threes) / 0.50 (twos); post 0.39.

## Consequences for the fit read (decisions)
- "Rim" pair link (rim protection behind a weak defender): demoted to a team-wide fact about the five's best protector.
- "Spacing / crowd" (big sags off a non-shooter): restated as the matchup rule — the other team puts its rim protector
  on the five's worst spacer; only claimed when that player is a real scorer who would face him.
- "space" is volume-weighted three-point spacing (T02 three share × three grade), not shooting skill: never call it
  "shooting" and never a pair link (it is a five-man average).
- New pair links grounded above: screener ↔ handler (screen quality on drops, the switch matchup), roller height on
  switches, rebound competition between two heavy crashers, usage share.
