# Pass 11: can I keep both?

Progress: 0/4 - not started

Owner: the playoffs session, after Pass 10. Release plan item 4, first part. The hardest calls in the user's careers were
"which of these two do I keep, and what does it cost me?" Every contract screen shows one player at a time. Let the user put
several together and see what the team would look like in money, before the phone calls start.

## First, two small faults on the draft board (separate patch, `output/pass101-only.patch`)

- At 1280x720 a long prospect name runs under the college logo ("Joksimovic", "Kharchenkov", "Oladotun"). Old fault, more visible now.
- After "Sim to my pick", the row of the pick on the clock can be cut off at the bottom of the order list.

## Step A: look, then a short plan in this file

Read how the Payroll window (`home-depth.js` `openPayroll`), contract talks (`contract-talks.js` `payrollChart`), extensions, cap
holds, tax and apron rules work, and which prices the game already estimates for a player who has not been asked yet. List
the server functions you will reuse. If a player's expected price is not already computed for the user anywhere, say what
the closest honest number is. Do not invent a second price model or a second tax formula.

## Step B: build it in the Payroll window

1. Under the chart, one row for each of your own players whose deal ends this season or next: name, age, overall, the price the
   game expects, years, and a tick box. A player with an option shows it. Nothing is ticked at first.
2. Ticking adds them to the chart next to signed money, for each season, in the way the contract screens already do. The
   price can be dragged, with the same salary point as in contract talks if it can be reused as is.
3. One line of consequences, exact and only what changes, for example: "Tax bill $41M · over the second apron: no sign-and-trades,
   no mid-level · 13 players signed." Take limits from the game's own rules, never from general knowledge. Say which rule is being
   crossed the moment a tick crosses it.
4. The price is an estimate and must look like one ("expects about $24M"). Tax, aprons and limits are exact for that price.
5. It is a sketch: closing it changes nothing in the career and nothing with the player. Ticks stay while the window is open.
6. From a row, one button opens the real talk with that player.

Rules: no new page and no pop-up. Table style and words from `docs/UI_STYLE_GUIDE.md`; `ui-less-text`: figures speak, one
tight line. A roster decision usually has two to five such players, so it must fit at 1280x720 with five. Test that the tax and
apron figures equal what the game charges when those exact deals are signed on a copy. That test is the point of the pass.

Overnight rules and boundaries as before: no commit, copies only, focused and browser tests, one small server. The coaching
session owns the staff, coach and scouting files. Save as `output/pass11-final.patch` on top of the others. Report in under
250 words, then stop. If Step A shows the plan does not fit the code, stop there and report instead.
