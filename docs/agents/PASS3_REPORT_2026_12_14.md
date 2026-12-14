# Pass 3 report: Stop, steady motion and a settled finish; Back and the rotation chart; live trade talks (Dec 14)

**TL;DR**
1. The end of a sim is now one change instead of a cascade. Today and Your team are updated in place, not rebuilt.
   Storylines and the trade market come with the sim's own answer instead of a second later. The page's redraw at
   the end dropped from about 1 s to 0.45 s. Frames slower than a tenth of a second during a week's sim fell from
   22 to 5.
2. Stop is quick and honest. An early Stop gives the controls back in 2.6 s (was 11.6 s); a Stop during playback in
   6.9 s (was 13.6 s). The button says what is happening: "Saving…", then "Updating Home…". No day is lost,
   half-written or run twice.
3. One Back goes one level back: from a player to Storylines (same story, filter and scroll), to a call's offers
   (same scroll), and out of Compare. Trade talks with no price stay open for your offer, and "Anything else?" finds
   a real alternative 12 times in 43 asks (was 0).

## See it

A week's sim stopped during playback, recorded at normal speed in a scripted Chrome (1440×900, a copy of the
Washington career on Dec 27 2032). The old code is on top and the new code below. Files are in
`output/pass3-1214/report/`:
- `stop-during-playback-old-top-new-bottom.mp4`: the first 26 s, both versions in step.
- `stop-strip-1.png` and `stop-strip-2.png`: frames at the same moments after the click.

The Stop lands at a slightly different moment in each run (6.2 s and 8.8 s), because it waits for the third day to
show. The busy time is the clearest difference:

| | Old code | New code |
|---|---|---|
| Frames the page spent busy (over 50 ms) | 41, 7.1 s in all | 9, 1.7 s in all |
| Slowest frame | 985 ms | 680 ms |
| Back and forth or blank-frame flags in the recording | 30 flickers, 7 blank | 18 flickers, 3 blank |

## What you'll notice

**After a sim (Today and Your team).**
- The page no longer flickers or slides after a sim.
  - All of Home slid 10 px sideways after every sim. Its columns were measured with the wrong gap, then corrected.
  - Storylines, the trade market and the play-style strip used to arrive a second or two later and redraw again.
    They now come with the sim's answer and change in place.
  - With a roster spot open, the rotation chart was rebuilt twice about 2 s after every sim, under the pointer.
    Now it changes only where something changed.
- The new storylines no longer flash at the end of a sim. For a frame or more (667 ms in one sim) the finished list
  showed at full strength, then the rows vanished and dropped in. Found frame by frame in the recordings. The old code
  did it too. The entrance now starts before the first frame is painted.
- The Storylines filter, your scroll and a drop-down you have open survive the end of a sim.
- Last game's names arrive at their final size. The calendar arrives filled in.
- The calendar highlight slides to the new day once. It continues from wherever it is if the day moves again
  mid-slide. It stops cleanly when the month changes, and it doesn't move when reduced motion is on.
- The top progress bar glides at the same speed as the calendar.

**Stop.**
- The button answers at once. While the game finishes the day it is on, the button says "Saving…" and then
  "Updating Home…" instead of looking stuck.
- A Stop during playback finishes the day being shown and saves it. That day's games and the league's trades are
  never cut in half.
- Near the deadline, one thing is unchanged: if Stop lands while the league's trade market is running for that
  day, the market finishes first. That takes about 12 s on deadline week. See "Not done" below.

**Back.** One press goes exactly one level back:
- From a player opened from a box score, to Home.
- From a player opened from Storylines, back to Storylines: the same story, filter and scroll.
- From a second player, to the first player.
- From a player you are comparing, it ends the comparison first, then leaves on the next press.
- From a player opened from a call tile, back to the offers at the same scroll.
- Back pressed before a slow player card arrives stays where you went.

**Smaller fixes.**
- Load save, New save and Multiplayer on the start screen open in one move. They used to overshoot by 42 px and
  snap back.
- The last trade talk leaving the offers window is one move. The window used to collapse, then grow back.

**Rotation chart (Home → Your team → Minutes),** from worker R3:
- Once you click the chart it holds the wheel. Sideways, diagonal and trackpad-coast scrolls no longer slide the
  page.
- Healthy / Next game / + / your plans sit above the scrolling rows, always in reach.
- Defense is no longer cut off in the starter tiles at 1280×720.
- Over a covered chart, "Click to scroll" is the only thing that reacts: no row lights up and no tooltip shows.
- The play-style strip now stays under the chart while the rows scroll, as the brief asked. It used to disappear
  whenever the chart needed scrolling. It still steps aside on a window too short to show any bench rows.

**Trade talks,** from worker T3:
- A team that can't name a price no longer hangs up. The talk waits for your offer, with Make an offer (player,
  team and direction filled in), the other players it asked about, and plain ways out.
- "Anything else?" now finds a real alternative in 12 of 43 asks on the Jan 31 save (was 0). In the rest, a wider
  search also found nothing acceptable.
- When a move costs you standing with a GM, his answer now says so, for example: "That cost you with NYK's GM:
  you pressed after his final offer." It also says what changes from there.
- Talks the other side ended stay in the inbox, closed, until you close them.
- A first offer from a talk is labelled "Offer to …" and "Send offer", not "Counter".

## Measured

Same laptop and save (a copy of the Washington career, Dec 27 2032), 1440×900, a scripted Chrome. The original code
(620d90d1) against the new code. Each case was run once. "Usable" means the sim's controls are back.

Old code first, then new. Times are from the Stop press, except for the plain week, which is timed from its click.

| Case | Controls back | Frames slower than 50 / 100 / 250 ms (worst) | Still moving after that | Player clicked right after |
|---|---|---|---|---|
| Stop at once (0.5 s in) | 11.6 s → **2.6 s** | 41/17/5 (1.1 s) → **6/2/1 (0.5 s)** | 4.5 s → **0.9 s** | opens in 1.1 s → **0.3 s** |
| Stop while it computes | 4.2 s → **3.0 s** | 22/11/3 (1.0 s) → **6/2/1 (0.5 s)** | 2.2 s → **0.9 s** | 0.5 s → **0.3 s** |
| Stop during playback | 13.6 s → **6.9 s** | 50/31/7 (1.0 s) → **11/3/1 (0.5 s)** | 5.4 s → **3.4 s** | 1.8 s → **1.6 s** |
| Stop near the end of a week | 5.7 s → **7.2 s** | 72/39/6 (1.0 s) → **12/3/1 (0.5 s)** | 4.2 s → **2.7 s** | 1.3 s → **1.0 s** |
| A whole week, no Stop | 40.0 s → **24.0 s** | 68/40/10 (0.9 s) → **14/2/1 (0.5 s)** | 3.8 s → **3.3 s** | **never opened** → 1.2 s |

- In every case the Storylines filter you set right after the sim was still set after Back and 6 s later.
- One Back always returned to Home, in about half a second.
- The old code lost the click on a player after a plain week: the page was redrawn under it and no card opened in
  15 s. The new code opens it in 1.2 s.
- The saved day was right in every case: no day lost, cut short or run twice.
  - The new code's Stop at 0.5 s landed before the first day was played, so the save stayed on Dec 30.
  - The old code's landed just after, so it saved Dec 31.
- "Stop near the end of a week" was slower this time (7.2 s against 5.7 s). In that case Stop waits for the day being
  played, and that day's AI trade market, to finish. How long that takes depends on the day, not on this pass.
- "Still moving" is the time until the last piece of the page settled. Most of what remains is the Storylines and
  headline lists' slow drift, which is meant to move.
- The whole-week time also depends on how busy the laptop was. The old run may have shared it with other work, so
  read the 40 → 24 s as "not slower", not as a measured speed-up of the sim.

Week sim, frame by frame (Jan 23 → Jan 30, in the pane), counting frames slower than 50 / 100 / 250 ms:
- before: 66 / 22 / 5, worst 1014 ms;
- after: 18 / 5 / 1, worst 595 ms (the one remaining long frame is the redraw at the end).

What made the frames slow:
- About a dozen style rules that asked the browser to check every element on the page for a child. Any text change
  anywhere then cost about 50 ms of restyling; the same rules now use plain classes and cost about 4 ms.
- Code that measured the page while building it (a chart, the clipboard cards, the footer ticker). Each measurement
  laid the whole page out again. They now measure after the page is drawn.

## Not done (follow-ups)

- **The save step after a sim.** After saving, the server rebuilds the page's data in about 3 s, or 5 s when the
  background backup runs at the same time. Delaying that backup, and making the rebuild cheaper, would cut the wait
  after every sim.
- **Stop during the deadline-week trade market.** The market for the current day finishes before Stop takes effect
  (about 12 s). Letting the market stop between teams needs a careful change to the AI front offices.
- **Trade talks, from T3** (each needs a decision or a careful check):
  - The trade finder reads every contract on July 28 2026 instead of today's date, so recent signings look
    untradeable. The fix is ready (`output/pass3-1214/T3/finder_date.patch`). It changes AI trades, so it needs a
    same-seed season check before it goes in. With it, "Anything else?" found 21 of 75.
  - The offer search sometimes sends offers the full trade check then refuses (example: New Orleans offering
    Haralson for Marković).
  - Pick names can repeat ("a 2034 second-round pick" twice).
  - From the review: a buying talk kept open with no price depends on the player it asked about, so if that player
    is traded elsewhere the whole talk closes. Open talks are now checked for callbacks on sim days, a small new
    cost in your own career only. "Owes you one" in the trade note starts at a lower level than the "Owes you" chip.
- **The brief's optional items** were not started: the Storylines "My team" checkbox, the player card additions,
  Trade Trees, and the staff grade audit.
- Not checked: touch input on the rotation chart, and the Team page's own copy of the chart.

## Tests

- Browser tests: 985 of 985 pass. Seven older tests checked the exact text of rules this pass rewrote; they now
  check the new versions.
- Python quick suite: 4,071 tests, all pass. The full suite (with the long simulations) has not been run yet. It
  runs on GitHub after the commit, because the save and sim actions changed.
- An independent review of T3's trade-talk engine changes found the design sound and the season's games and the
  computer teams' trades untouched. Three fixes from it are in:
  - An alternative deal found by swapping pieces now passes the same checks the trade finder uses to decide what to
    show you. Before, it could show a deal the finder keeps hidden because it is too good for you.
  - A note about a GM's standing can no longer stop a completed trade from being saved.
  - The standing line for "Strained" now says he also asks a higher price, which is when the engine starts doing so.
- Smaller points from the review are listed under "Not done".
