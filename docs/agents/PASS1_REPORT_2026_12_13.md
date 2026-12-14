# Pass 1 report: clicks you can feel, a game that says what it does (Dec 13)

**TL;DR**
1. Every click I timed now shows something within about 0.1 s. A player's page appears with his face and name at once
   (before: nothing for 0.7–0.9 s, up to 1.7 s for another team's player). The first player you open after a sim
   day shows his card in about 2 s instead of 3.5–4 s. The talks window opens about 2 s faster after its first
   open. The sim day itself takes as long as before (10–17 s here); this pass didn't touch the sim.
2. The game no longer offers, prices or promises what it then refuses: the Clippers' cornerstone call, offers left
   standing after a trade, Penda's extension window, "Other ways", two-way places, the extension to-do, and the
   injury starting five and absence lines. All were reproduced first.
3. Still slow: "Hear the price" (about 1.5 s of server work, shown with a spinner on the button), the first talks
   open after any save change (about 2.5 s), opening a save (about 25 s on this career), setting minutes (3.5–4 s
   of server work behind an instant slider). Details at the end.

How it was checked:
- **Timing:** a scripted real Chrome on a copy of the Washington career (Nov 22, 2029, a 1440×900 window). It
  alternated between the new code and a frozen copy of the original code (commit 3b9ff206), on the same laptop with
  the same fixture, two runs each with two repeats.
- **Fresh reviewer:** a separate reviewer went through the work three times. Its findings were fixed or are listed
  below.
- **Window sizes:** browser checks at 1280×720 and 1600×1000.
- **Tests:** the full suite passed on GitHub on the commit (98bb1985): 4,190 Python tests and 129 browser test files,
  0 failures.

## 1. "I click and wait to find out whether anything happened"

**What was really going on (measured before changing anything):**
- After a sim day the page sent about 13 refreshes (team wants, roster, draft room, identity, finder, …). A click on
  a player queued behind all of them: 5.9 s for his page.
- A player's page showed nothing until his card arrived. A press on a slider or contract figure while the strip was a
  little out of line slid the strip first, so the click could miss.
- Some moves that change the save had no mark on the button ("Hear the price"). Opening contract talks rebuilt the
  whole league every time (1.3–3 s). "Extend…" closed its menu and showed nothing for about 3 s.

**What changed:**
- **Clicks go first.** The page marks Home's own refreshes as background. The server answers a click before any
  waiting refresh and runs background work one request at a time (`request_lanes.py`, lane header in `smooth.js`). A
  click never queues behind a refresh, even in the moment just after a sim.
- **Instant pages.** A player's page opens at once with what Home already knows ("Loading his card…") and fills in
  when the card arrives. If you left, it never jumps back in front, and it never sticks on "Loading" when Home drops
  its caches mid-load. "Extend…" opens his page at once ("Opening talks…") and asks for the talks and his card
  together.
- **Your click acts.** A press on a slider, box or contract figure acts on that click; the strip no longer slides it
  out from under the pointer. A drop-down lines the strip up after it opens; other controls never slide it (a contract
  menu they open would close on the scroll, found by the reviewer). Your Dec 7 "Click to scroll" rule stands: pass 1 first let names and buttons in a waiting list act on
  the first click, and you chose the old way back (Dec 13). A first click on a name there only takes the wheel and
  lines its screen up; sliders, boxes, menus and contract figures act at once, as before.
- **Every save-changing button shows a mark while it works** and ignores a second press. Talk moves now hold the
  save lock, so a real-time day can't slip in between.
- **Less server work.** Read-only talks windows reuse the league already built for that save version: 0.24–0.47 s
  instead of 1.3–1.4 s, same answers, checked against fresh builds. After a trade-talk move, the next screens reuse
  the league that answered instead of rebuilding it, checked against a fresh build by a new test. The depth chart
  redraws after Back has restored its scroll, so Back keeps your place.

**Before and after** (median, worst in brackets, n = 4 per row unless noted; "content" = the thing you asked for is
on screen):

| Click | Before: first change / content | After: first change / content |
|---|---|---|
| Open a player (roster) | press mark only / 676 ms (886) | 112 ms page / 194 ms (484) |
| Open another team's player | 258 ms / 866 ms (1,705) | 150 ms / 150 ms (164) |
| Player's page fully usable | 1.28 s (2.1) | 1.08 s (2.1) |
| Reopen a player already seen | (not measured before) | page 96–103 ms, full card ≈ 0.3 s |
| Back to Home | 343 ms (547) | 290 ms (380) |
| Open the trade offers window | 368 ms | 335 ms |
| Open a counteroffer | first change 41 ms (worst 2.3 s) / 2.25 s | 38 ms (worst 0.48 s) / 2.08 s |
| Extend… to the talks window | menu closes, nothing for ≈ 3 s | page 0.1 s; talks 2.6 s first time, 0.5 s after |
| Open the save (server work) | 43.4 s (n = 2) | 23.2 s (n = 2) |
| Open the save (usable) | 28.7 s | 25.3 s |
| Hear the price (server, in-process, n = 4) | 1.60 s | 1.45 s |
| Longest freeze opening a player | 326 ms | 150 ms |

**A sim day, then a click on a player** (in the app's own browser at 1280×720, a fresh copy of the career for each
version, alternating one day at a time; 3 days on the original code, 2 clean days on the new code, where my script
spoiled the first):

| | Original code | New code |
|---|---|---|
| "Sim to next game", click to finished | 12.0, 10.5, 17.6 s | 16.1, 14.5 s |
| Its server work (all 3 days) | 9.9, 8.8, 15.2 s | 8.2, 10.8, 12.2 s |
| A player's page right after: his card on screen | 3.3, 3.8, 3.9 s | 2.1, 1.6 s |
| His card's server work then | 1.5–1.8 s | 0.5–1.4 s |

The days vary more than the versions do, so the sim day is the same length. The app's browser pane was hidden
during these runs, which slows the page's own timers, so the page times may be up to about 1 s long on both versions;
the server times aren't affected and agree. With the new code his page frame shows
at once and the card fills in when it arrives. (The scripted Chrome couldn't time a sim day reliably: the page's
"running" flag and the date both moved before the sim ended.)

Slow cases worth knowing:
- The first click on a player after the save opens can take 2+ s for the full card (shown at once now, filled later).
- Opening a counteroffer still takes about 2 s for its team lists.
- Setting minutes: the slider moves at once, but the save takes 3.5–4 s of server work, the same before and after.

Errors, double-clicks and late answers:
- A second press on a working button is ignored. Save-changing requests run one at a time in the order asked.
- A late answer for a page you left fills it quietly instead of pulling it to the front.
- A move from an out-of-date window (talks or offers) is refused with the reason and the window redraws.
- These are covered by `tests/smooth.test.cjs` and `tests/test_request_lanes.py`, and checked in the browser by
  dropping Home's caches mid-load and by closing pages early.

## 2. Keyshawn George: an offer still live after its player was traded

**Reproduced and fixed** (worker C1 for the server, coordinator for the screens):
- Every talk move and every accept checks again first: is the offer open, and is every piece still where it was?
  If not, the answer is "unavailable" with the reason. Example: "Reese Alston is no longer on your roster: he went
  to the Orlando Magic in your trade with them." Nothing else changes, and the offer leaves your inbox.
- After any trade you make (talks, Trade Builder or Finder), any release, and every sim day, talks whose deal used a
  moved player or pick close. The toast says so: "Trade completed. POR talks closed: their deal used Reese Alston."
- In the browser: Portland's price put Avdija on the table for Alston + Ware + Sabonis + a 2030 first. I opened
  Alston's page from the offer, traded him to Orlando in the Finder and pressed Back. The offers window said "Your
  desk is clear" (`output/pass1-1213/shots/offers_after_trade_desk_clear.jpg`). A window drawn before the trade
  refuses with the reason above.

## 3. The Clippers call about Keaton Wagler, then refuse him as a cornerstone

**Reproduced and fixed** (C1):
- Wagler is a franchise cornerstone who hasn't asked out, so the Clippers' rules never let him go. Their roster plan
  still picked him to retool around and shopped him. The builder's value meter then sat on the yes side even though
  the team refused.
- Now each player has one standing, read from the same rules the team decides with: open; only a historic offer
  (the real price is stated); or not available.
- Teams don't shop or call about a player they won't move. A call already in your inbox opens closed, saying why.
- The Trade Builder says it beside the meter, with the needle on the no side. Before, the same deal read "860.7 short
  of their price". Now it reads: "Declines · Keaton Wagler is a franchise cornerstone. LAC won't trade him unless he
  asks out." (`output/pass1-1213/shots/builder_wagler_cornerstone.jpg`).
- A historic price is named only when the team's own reasons name him (review fix). What teams accept is unchanged.

## 4. Noah Penda's extension talks

**Reproduced and fixed** (worker C2):
- His ask of "$15.5M × 3" meant a rising deal. You offered flat deals, which were worth less to him: $15.5M flat ×
  3 counted as $14.4M a year against his $15.0M. The window still called it "Strong", and he had already given a
  final warning. C2 rebuilt his exact record from the June 28 backup and replayed your offers, getting the same
  answers.
- The window now rates each offer on the salary shape you pick ("Flat, his ask is $16.7M"). It shows both sides'
  exact terms with dates ("Good until Jun 29").
- "Take his $17.0M × 2 flat" signs exactly his counter, and "Send new offer" is a separate button. A move from an
  out-of-date window is refused, not signed. Taking a free agent's counter now pays it the way "How you pay" shows
  (before, the game silently used its automatic route; found by the reviewer).
- Before/after: `output/pass1-1213/C2/shots/penda-last-offer-{before,after}-1280x720.png`. No contract money rules
  changed. The reviewer found no way to sign terms other than those shown.
- I also removed the empty "Your move" column that squeezed the talks when a player won't negotiate
  (`extension_talks_squeezed_before_1280x720.jpg` and `extension_talks_no_empty_column_1280x720.jpg`).

## 5. Free agency: "Other ways", offer sheets, two-way places

(Worker C3)
- **"Other ways" hid the open sign-and-trade** behind greyed-out options, below the fold in a short window:
  **reproduced and fixed.** Open ways come first with their buttons, shut ones become one line, and the tab shows a
  count only when something is open.
- **Offer sheets and Match / Pass already worked** and were easy to find (checked in the browser on a copy). A new
  test covers Pass and the deadline.
- **Open two-way places in preseason were hidden** in a folded group: **reproduced and fixed.** The roster bar has a
  "3 two-way places open" button that opens and scrolls to them.
- **An open standard roster place** shows only with Roster moves open: **already working but hard to find; deferred.**

## 6. Extension to-dos

(C2)
- The "Extensions" and "Rookie extension" rows now open the depth chart with the Contracts line on, scroll to the
  first eligible player and ring each one for about 3 seconds.
- **Eligibility through the year was already right**: the sidebar count matched what the talks accept from
  September through June.

## 7. Minutes and injury substitutions

(Worker B)
- **The starting five after an injury: reproduced and fixed.** The old code dropped "whoever was left" into the
  empty spot, which put Kel'el Ware at point guard. Now tonight's five is solved as a whole: healthy starters stay,
  a guard or wing who can handle runs the point, and nobody appears twice. Your saved five is never rewritten.
- **The games now start the five the page shows.** Before, they disagreed in 86 of 98 team games in a week; now they
  match in 93 of 98. Computer teams too.
- **Absence lines** show what you saved, who is in charge and what applies tonight: "22 on return", "Out 2 games ·
  Illness", "Resting 2 games · your call", "in for Coulibaly". Each meaning has its own colour
  (`output/pass1-1213/shots/your_team_absences_1280x720.jpg`).
- **Review fixes:** once a coach's rest game has been played, Home no longer shows a stand-in "in for" a player it
  calls healthy (the first fix went by the rest's date and missed the usual case; the reviewer caught it). A stand-in is paired with the starter of his own slot, and a traded starter's replacement is not
  labelled "in for" anyone.
- Both scorecards play games without a career save, so they are unchanged. Career results change on injury nights,
  on purpose: the right five starts.

## Still open

- **Speed:**
  - "Hear the price" (about 1.5 s of server work).
  - The first talks open after a save change (about 2.5 s).
  - A counteroffer's team lists (about 2 s).
  - Setting minutes (3.5–4 s, behind an instant slider).
  - Opening a save (about 25 s).
  - A sim day itself (10–17 s here) and Home's redraw after it (about 1 s, frozen).
  - Back (about 0.3 s).
  - The trade offers list rebuilds the league on each read.
- **Not measured:** a phase advance.
- **Further investigation:**
  - Fill-in minutes in the sim in about 5% of games (B).
  - Rest planning that ignores dates (B).
  - The retool plan skipping cornerstones should be its own task (C1).
  - The market day's league builder (C1).
- **Small leftovers from the review:**
  - Accepting a trade in talks closes other talks that used the same players, but its toast doesn't list them yet
    (the Trade Builder, Finder and release toasts do).
  - Pressing Extend twice quickly can leave the second request's details behind the first page (older than this
    pass).
  - The rule that reads whether a team will sell a player lets him through if it hits an error, so a broken rule
    would show the old behaviour rather than block the screen.
  - After a talk reply, Home's reads share that reply's league for longer than before. The reviewer found no stale
    data and no unsafe loop in the talk and trade-target code, but did not audit every league helper.
