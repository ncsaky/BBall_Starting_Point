# Morning walkthrough: teammate fit and rotation choices (Dec 13 night)

**TL;DR.** Pick any player in your minutes chart and the game shows, beside each teammate, the few basketball
reasons the two help or crowd each other, plus a one-click Auto / Together / Stagger choice the coach really follows.
The same reasons show when a trade or a signing changes your roster, including what a counteroffer changes.
Playoff coaching adjustments were built and measured, but they stay off: in today's engine they change nothing you
could feel.

Screenshots are in `output/fit-1213/shots/` (the main checkout's output folder). Merged into main (d14b6086); restart
the work server (8781) to load it, and start a new save or keep playing a Stage 2 one.

## Where to click

1. **Your team › Minutes.** Each player card has a small **Fit** button. Click it (or tab to it and press Enter):
   - Teammates who matter get short chips: **Off** (offense) or **Def** (defense). Green helps, amber is a trade-off
     (two players sharing the ball, two rim protectors). Hover or tap a chip for the full sentence.
   - Under each teammate: **Auto / Together / Stagger**. Auto is the coach's own call (the default). Together keeps the
     two on the floor at the same time; Stagger keeps one of them out there as much as possible.
   - Once games are played, a line says what really happened: "Shared 31 min a game" (last 10 games both played; the
     score with both on is in the tooltip).
   - Ordinary pairs stay quiet: no chips, and the control shows only on hover.
   - **Clear** or **Esc** closes it. It survives sims, minute edits and reloads; a choice for a player who is traded
     away is dropped by the next game day.
   - When one of the two is hurt, the choice rests ("On hold: Dončić out") and comes back on his return.
2. **Trade Room › What it does › The team** (your own team): a **Fit with your team** block. "Joining" lists each
   arriving player's notable teammates, worked out after your outgoing players have left. "What leaves" lists what
   each departing player gave teammates. On **The deal**, a small pill ("Fit: 6 pluses, 2 trade-offs ›") jumps there.
   When a team counters, a "Fit ·" line says only what the counter changes, for example: "Their counter also takes
   Vanderbilt: Reaves, Dončić and Hardy lose 'Opens Vanderbilt's rolls'."
3. **Free agency › a player's signing page:** "Fit with your team" under "What he wants".

Screens: `2-fit-luka-1440.jpg` (minutes chart), `4-stagger-together-set.jpg`, `6-narrow-820.jpg` (narrow window),
`w1-minutes-fit-midseason.jpg` and `w2-together-after-a-week-on-hold.jpg` (mid-season; the second shows Together after a week and the on-hold note while both are hurt), `t-4-counter-1100.jpg` (counteroffer),
`t-3-fit-section-820.jpg` (trade fit block, narrow), `fa-1-cole-anthony-1440.jpg` (free agency).

## Why the reasons can be trusted (and where they can't)

The reasons come only from things the game engine actually does with two teammates. I checked that with controlled
games: four different stars (Dončić, Giannis, Jokić, Gilgeous-Alexander) each played 4,000 games with the same
teammates, changing one player at a time, plus a fake swap that changes nothing as a control (it moved results by
0.0 to 0.6 points, inside the noise).

- **A rolling big is worth more beside a ball handler.** A screen-and-roll big instead of a pick-and-pop big helped
  Dončić and Gilgeous-Alexander about a point a game more than average, and Giannis and Jokić about a point less.
- **Spacing matters most for a star who doesn't shoot threes.** Next to Giannis, a non-shooting wing cost 1.5 points
  more than for the average star, because the defense parks its rim protector on the non-shooter and its best
  on-ball defender on Giannis. So the spacing chip shows only for stars like Giannis, not for Dončić.
- **Two scorers share shots, but no star pays extra for it.** A second scorer took 5 to 7 shots a game from every
  star and helped all four by the same amount. It shows as an amber "Shares the ball" chip, not as a red warning.
- **Dropped:** a "creates for him" chip. In this engine, creating helps every teammate in proportion to his shots, so
  it isn't a pair thing.
- **Not measured:** the defensive chips (two rim protectors, rim cover behind a weak defender, sparing a teammate the
  toughest cover). They come straight from the engine's formulas, but their size wasn't tested in games.

Codex's investigation, running alongside, found that three different minute estimates exist (trade pricing, roster
analysis, the live coach) and they often disagree by ten minutes or more. So the chips are worded as a scouting read
(their tooltips start "Scouting read:"). Minutes are only quoted from games actually played, never promised.

## Together and Stagger really work, without wrecking minutes

400 generated games with the Lakers' real rotation (Dončić planned at 36 minutes, Reaves at 35):

| | Auto | Together | Stagger |
|---|---:|---:|---:|
| Minutes they share, healthy | 29.6 | 33.0 | 26.0 |
| Minutes with neither on the floor | 5.2 | 9.9 | 1.6 |
| Dončić's minutes / Reaves' minutes | 37.5 / 35.2 | 36.5 / 34.8 | 37.9 / 34.8 |
| Partner hurt during the game: shared | 12.1 | 13.8 | 10.6 |

Both stars still close close games in every mode (108 of 112 with Auto, 98 of 100 with Stagger). Foul trouble,
fatigue, blowouts and injuries come first; choices also do nothing in the replayed games used by the betting test.

In a real career (seed 1213, three copies of the same save to January 31): shared minutes per game were 20.0 with
the coach's call, 24.6 with Together and 15.5 with Stagger. Dončić missed four stretches with the same injuries in
every copy, and after his last return the copies showed 21.0 / 24.2 / 10.0. Last night in the game itself: I switched
Reaves from Stagger to Together on a mid-season save, simmed a week, and the chart read "Shared 31 min a game"
(it had read 15).

The win-loss records across those copies (30-16, 27-19, 25-21) are chance, not a verdict on staggering.

## Playoff adjustments: built, measured, kept off

The idea: during a series, if a ball handler keeps scoring well above his usual efficiency, the other coach traps
him more on ball screens, eases off if he cools, and starts fresh each series. The Coach's Calls would explain it.

What I measured (600 playoff games per setting, Lakers against Oklahoma City): doubling the traps on Dončić (3 to 6
a game) cost him half a point and changed nothing else. His teammates didn't score more off the open roll, and the
margin didn't move beyond noise. The trigger was also far too jumpy: in series where nobody was really hot, 74% saw a
coach "adjust" anyway, mostly against bench guards. A stricter version (each team's top creator only, three games
in, a higher bar) cuts that to 10%.

Showing "the coach adjusted" when nothing changes on the floor would break the rule that what you see matches
what the engine uses, so it is switched off (`series_adjust.ENABLED = False`). Its code and tests stay in.
**Next step:** make a trap matter in the engine (what trapping a star really does to his shots, passes and turnovers,
and what the roll man gets), adopt the stricter trigger, measure again, then switch it on.

## Checks

- Focused tests (pair fit, coach, coach's calls, series adjustment, trade report cards): all pass.
- Browser tests: all pass (896, 7 new).
- Quick suite: 3,942 tests, 0 failures (a first run had two: one caused by my editing a file mid-run, one real, a
  coach test using a stand-in team, now fixed). The full suite runs on GitHub after the commit; see the board row.
- Real-stat scorecard: 1,230 games before and after are identical to the last digit (16.5 s and 16.1 s). The same
  for 600 replayed games with real minutes, the kind the betting test uses (7.6 s both). The betting test itself
  wasn't rerun: its games ignore pair choices and the human team's on-floor log, so it can't move.
- Speed: the on-floor log adds no measurable time to a game; the shared-minutes record takes about 3 thousandths of
  a second per game and about 130 KB of save file per season. The first Fit after the server starts is prepared in
  the background at load; afterwards a Fit opens in a few thousandths of a second and a trade's Fit in 0.2 to 0.3 s.

## Honest gaps

- The defensive chips' sizes are unmeasured (above).
- Two lineup effects the old engine had are missing from the current one: the fifth shooter adding less, and
  non-shooters stacking up and leaking at the other end. They aren't shown, and I didn't add them (that changes
  results and needs both scorecards).
- Free agency was checked at full width only. On a 900-pixel-tall window the signing page's left column was already
  cut off before this work; the new block pushes the offer inputs lower. Worth a look.
- Counteroffers that add or swap players are rare (most ask for a second-round pick, which changes no fit), so the
  counter line will seldom appear.
- Whether staggering two stars wins more games over a season wasn't measured.
- The minutes-chart chips are a scouting read from ratings; how often a pair really shares the floor is only known
  after games are played.
