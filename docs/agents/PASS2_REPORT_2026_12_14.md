# Pass 2 report: smooth play, a rotation you set once, trade help (Dec 14)

**TL;DR**
1. The things you do most now answer sooner:
   - A week's sim on the team screen first shows new content in 0.3–0.4 s (before: 1.65 s).
   - A player opened right after a sim shows his whole card in about 1.8 s (before: 3–9 s, with closest players
     still loading at 9 s).
   - Saving minutes takes 1.7–2.4 s (before: 4.3–6 s).
   - The Trade Room opens in 0.26–0.49 s (before: 0.50–0.85 s).
   - A week's sim itself takes as long as before (25.8 s old, 25.4 s new on a quiet laptop). The page just shows it
     sooner.
2. Minutes now have **Healthy** and **Next game** tabs plus named plans. Every plan adds up to 240. A Next game change
   expires after its game and never rewrites Healthy. Auto (Win now ↔ Youth) stays editable, and its preview now
   shows exactly what Set saves. With no plans saved, game results are identical to before: 16 days, 79 games.
3. Trade help: **Send <player> elsewhere** on an incoming player finds a legal three-team route, salary relief first.
   **Find pick years** re-times picks in a three-or-more team deal. Both are previews that change nothing until you
   use them, and they are checked again when you submit.

## See it first: before and after, frame by frame

Each picture is two rows of frames at the same moments after the click: the original code on top, the new code below.
They come from a scripted Chrome at 1440×900 on a copy of the Washington career (Feb 5, 2031, trade deadline day).
The files are in `output/pass2-1213/report/`:

| Picture | Moments (ms after the click) | What to look for |
|---|---|---|
| `1-sim-week-team-screen.png` | 0, 300, 450, 800, 1200, 1700, 3000 | The new code is running ("Stop sim") by 1.2 s; the old one only at 3 s. The old chart dims at every new day. |
| `2-open-player-after-sim.png` | 0, 500, 1000, 1800, 3000, 5000, 8900 | The new card is full by 1.8–3 s, closest players and age curve included. The old card's closest players are still loading at 8.9 s. |
| `3-trade-room-open.png` | 0, 150, 300, 500, 700, 900, 1200 | Both teams' assets arrive about 0.35 s sooner. |
| `4-set-minutes.png` | 0, 500, 1000, 1800, 2500, 3500, 4400 | "Saved" at about 2.4 s instead of about 5 s. |

The videos behind them are `output/pass2-1213/runs/rec/before-f1/*.mp4` and `after-f1/*.mp4`, normal speed.

## Timings (measured)

Same laptop, same save, fresh copy each run, the original code (commit 82ccac4d) against the new code. Each step was
repeated twice.
- "First change": the first frame that differs after the click.
- "Content": the thing you asked for is on screen.
- "Server": the game's own work for that click.

| Click | Before: content (server) | After: content (server) |
|---|---|---|
| Sim a week, team screen: first new content | 1.66, 1.65 s | 0.44, 0.32 s |
| Sim a week from Today: first new content (quiet laptop) | 0.97 s | 0.27 s |
| Sim a week: the sim's own request (quiet laptop) | 25.8 s | 25.4 s (unchanged) |
| Open a player right after that sim | 8.8, 3.1 s (13.3, 2.6 s) | 1.8, 1.8 s (3.0, 2.7 s) |
| Back to Home from him | 0.45, 0.33 s | 0.27, 0.28 s |
| Trade Room, open | 0.85, 0.50 s (0.91, 0.32 s) | 0.49, 0.26 s (0.27, 0 s) |
| Trade Room, close | 0.17, 0.18 s | 0.14, 0.16 s |
| Set minutes (two notches, then Set) | 4.3 s, ready 4.9 and 6.0 s (4.0, 5.1 s) | 1.7, 2.4 s, ready 2.4 and 3.1 s (1.4, 2.1 s) |
| Today ↔ Roster | 50–70 ms | 50–70 ms (unchanged) |
| Open the save | 27–40 s | 26–32 s (no real change; noisy) |

Caveats, stated plainly:
- The original code's run overlapped the rotation worker's 16-day check, and your own game was simming at times.
  So I re-ran one week's sim on each version with the laptop quiet: the sim's own request was 25.8 s old and 25.4 s
  new. The bigger gaps in the first runs were load, not the code.
- Without the page around it, the engine runs the same 7 days in the same time on both versions (48.6 and 50.4 s
  before, 48.2 and 49.5 s after). The sim is no faster. The page simply asks for nothing while it runs: the old page
  asked for storylines and the trade market mid-sim, and threw the answers away.
- Draft night was timed by the draft worker (its own scripted Chrome on the June 24 draft, and the server's processor
  time; not re-run on the final code):
  - server time per computer pick: about 6 s → about 3 s;
  - your selection: 8.1 → 3.1 s;
  - sim to your pick: 25–30% shorter;
  - the pick appears about 0.3 s after the game answers, against 0.43–0.48 s before.
  - Outcomes are identical: 59 picks, 10 computer draft trades and 297 rookie contracts, all the same.

## What changed

**Smooth play**
- A sim no longer redraws Home from scratch.
  - Each day is drawn in place: lists keep their scroll, the focused control keeps its focus, and nothing fades in
    from blank.
  - Screens you can't see are not redrawn during a sim.
  - Today follows the sim day by day.
- A sim starts at once. It no longer waits for the league's player list or for the next week's calendar. The calendar
  used to freeze the display for up to 20 s.
- During a sim the page no longer asks for storylines, the trade market or the prospect board. Their answers came back
  after the date had moved and were thrown away. The prospect board loads when you scroll to it, and the last board
  stands in meanwhile.
- A player's page asks for his closest players and outlook together with his card, not after it.
- The Trade Room keeps each team's assets until the save changes.
- The roster room is asked once per sim, not twice.
- Draft night:
  - each pick is written to the save once;
  - the draft room sends only what the page shows;
  - playback never shows a later pick early;
  - a double press makes one pick;
  - a finished draft shows its summary and "Leave the draft" at once.

**Rotation (Home → Your team → Minutes)**
- **Healthy** holds your usual minutes. **Next game** shows the game as it will be played: who is out and why, who
  replaces them ("in for Ejiofor"), and players eased in after an injury.
- **"+"** creates a plan with tonight's absences already ticked. **Save as plan** keeps the Next game numbers as a plan.
- For each game, the game uses a plan whose absences match exactly. Failing that, it uses the most specific plan that
  fits. Otherwise it uses Healthy.
- A Next game change expires once its game is played, or once its date passes without it (a playoff game a series
  never needed). It survives a reload and never rewrites Healthy. If the game tips off while you edit, nothing is
  saved and you're told so.
- Auto (Win now ↔ Youth):
  - a slider you move becomes yours (a pin, with ×);
  - the preview shows exactly what Set will save;
  - pins survive further Win now ↔ Youth moves.
- Unsaved changes never look saved. "Saved" appears only after the game confirms. A failed save keeps your numbers
  and says so.
- Plans belong to your team. A job change clears them, and a computer-run team never uses them.

**Trade help** (offers window and Trade Builder)
- **Send <player> elsewhere** lists teams that would take an incoming player in one legal multi-team deal, salary
  relief first. Each route shows net payroll, roster count and exact cost. "Use this" loads it into the builder,
  where every team must still say yes.
- **Find pick years** (deals with three or more teams) keeps every other part of the deal as it is. It searches
  across all the receiving teams at once for the cheapest change of pick years, then the fewest edits. It never adds
  obligations or creates swaps. Its answer is checked by brute force in the tests.
- A route that has gone stale is caught with a plain message.

## A worked rotation example

Washington, before the Feb 7 home game against Atlanta. Kalkbrenner, Jakučionis, Ejiofor and Fall II are out.

| Player | Next game | Saved as plan "Bigs out" |
|---|---|---|
| Paul Reed (PF, in for Ejiofor) | 35 (eased in after injury) | 39 |
| Tyrese Haliburton | 33 | 32 |
| Lauri Markkanen (C, in for Kalkbrenner) | 32 (back from injury) | 32 |
| AJ Dybantsa | 31 | 30 |
| Rocco VanDijk | 30 | 29 |
| Vince Williams Jr. | 29 | 28 |
| Stefan Joksimovic | 25 | 25 |
| CJ Rosser | 13 | 13 |
| Jake LaRavia | 12 | 12 |
| Evan Willis | 0 | 0 |
| Kalkbrenner, Jakučionis, Ejiofor, Fall II | out (reason shown) | out in this plan |
| **Total** | **240** | **240** |

The plan stores the minutes from before tonight's matchup nudge and before the ease-in. A later game applies those
itself, so nothing counts twice. The next time exactly those four are out, the game picks "Bigs out" without being
asked. Opening Next game then shows the plan's numbers, adjusted for that night.

### The scenario matrix (measured)

The brief's matrix ran on a real save with the server's own functions
(`scripts/research/rotation_matrix_1213.py`, table in `output/pass2-1213/R/matrix.md`). The next game was Feb 7 against
Atlanta, with two plans: "Guard out" and "Guard + big out". The scenarios ran in order:
1. a guard (Haliburton) hurt;
2. then a second starter;
3. then a reserve;
4. then the guard eased back in;
5. then everyone healthy.

Each ran with no plans, one plan and two overlapping plans: 15 rows, plus 15 more for these cases:
- Auto with a pin;
- a rest;
- a new injury after saving a plan;
- a trade, a waive and a new signing;
- a reload;
- two away games;
- a playoff Game 1.

**All 30 rows passed:**
- the plan the page shows, the plan the game used and the plan the rule predicts were the same;
- 240 minutes, nobody over 48;
- five different players start, none of them out or on 0 minutes, with a guard, a wing and a big;
- the page's five and minutes equal what the game's pre-game step used.

The matrix also found four gaps, all fixed (commit 9b47a06d) and re-checked on a second full run:
- **Playoffs:** the Next game tab found no game in the play-in or playoffs. It now finds them. On the re-run, Game 2
  showed up after Game 1, a Paul Reed 40 set for it was played (40.0), and the number was gone after the game.
- **Players who left** stayed in plans and in the Healthy minutes after a trade or waive. The game ignored them, but
  the page showed them. Now:
  - they are dropped the next time you change the rotation, and never shown;
  - a plan built around a player who left says "Kalkbrenner has left: this plan no longer applies" until you delete
    it.
- **A player who just joined** showed 0 minutes on the chart until the next game day, while the game played him
  (Okongwu: 0 on the page, 36 and starting in the game). The chart now shows what his first game day will give him.
- **Away games** read the opponent's minutes in a slightly different order from the engine (0.01 minutes at most). Now
  they use the same order.

After the fixes, the plan and the five match the game in all 30 rows, and the minutes match in 29. The exception is
playoff Game 2, where two players differ by one minute. Charlotte changed its own lineup overnight, which a view the
evening before can't know. Fed the game's own inputs, the page matches exactly.

## Still flawed (what I'd look at next)

- **The Auto rule at its middle setting benches good veterans.** At Win now ↔ Youth 50 it gives Vince Williams
  (80 overall, 29), Paul Reed and Lauri Markkanen 0 minutes. The original code gives identical numbers, so this
  pass didn't cause it, but you will see it when you tick Auto. It needs its own look.
- **Setting minutes still takes about 2 s of server work** (writing and reloading the save). The chart says "Saving…"
  meanwhile.
- **Opening a player right after a sim takes about 1.8 s.** About 0.5 s of that is the server rebuilding its league
  for the new save. Seeding it from the sim would save roughly another second, but I deferred it as risky.
- **During a sim, a lineup change slides the players to their new places** (0.7 s), and a player just hurt gets a red
  band. That is the motion from your Dec 10–11 notes, now seen live where the old chart simply dimmed. Mid-slide it
  looks busy: say if you'd rather the tiles just swap. The first day of a sim still dims the chart once; the old code
  dimmed it every day.
- **The draft summary's "Why" column is squeezed** to about 114 px, so its rows are tall. The "Sim To My Pick" tip
  also stays up after the draft ends. Both were there before this pass.
- **Trade help:**
  - a route can leave you with 12 players;
  - a stale deal sent straight to Accept shows the engine's own message;
  - "Find pick years" works only inside the Trade Builder.
- **Rotation plans:**
  - a plan has no starting five of its own beyond the computed one;
  - a player signed later is not in older plans until you edit them.
- **Deferred engine change:** dropping a coach's rest once its game is played, in every team's daily projection, is
  probably right, but it changes injuries and trade values league-wide. It needs both scorecards first. The chart
  already applies it for display only.

## How it was checked

- **Measured:** every timing above, the 16-day identical-results check, the old-vs-new engine speed, and the
  Auto-preview numbers (old and new code give identical Auto minutes at 0, 50 and 100).
- **Hypothesis, then measured:** I first read the shorter sims in the game as fewer competing requests. A quiet
  re-run showed they were load, so the report makes no speed claim for the sim itself.
- **Played by hand** on a throwaway copy:
  - plan tabs, "+", Save as plan, pins and ×, and a failed save;
  - Send LaMelo Ball elsewhere: three routes, one loaded as a three-team deal everyone accepts;
  - draft night on June 24: single picks, a double press, a three-team draft trade, Finish draft, the summary and
    Leave the draft.
  - The Auto preview mismatch was found this way and fixed.
- **A fresh reviewer** read all of pass 2. It found the league-wide rest change, pins lost after a second Auto move,
  plans surviving a job change, and seven smaller rotation points. All are fixed, except the rest change, which is
  deferred as described above.
- **Tests:** all 138 browser test files pass (965 tests). The full suite ran on GitHub three times. On ad61ea8c it failed twice:
  - a trade test left the game's "no screen" switch on for later tests;
  - a browser test's Chrome would not start on GitHub's machine.
  Both were fixed in 3d10fed1. On the final commit, 9b47a06d, it passed: 4,257 Python tests and all 138 browser test
  files.
- **Not done:**
  - draft night was not re-timed on the final code;
  - "stop on your clock" and your own selection were not played by hand, because the June save had no Washington
    pick left (the draft worker's scripted runs and tests cover them);
  - no run at a second window size.
