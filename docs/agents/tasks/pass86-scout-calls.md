# Pass 8.6: your scouting lead makes a call

Progress: 0/3 - not started

Owner: the coaching session, after Pass 8.5 Step A. Point 7 of the user's list: scouting leads should have some access to
hidden upside, with the uncertainty kept and no exact success odds shown. Today a better lead only makes the numbers less
noisy, so you never notice the scouting lead you pay for. After this pass, your lead stakes their name on one or two
prospects a year, and over the seasons you learn whether to believe them.

An easy version is already ruled out (`pass8-coaching.md`): flagging players your scouts simply rank above the league
finds less hidden upside than chance. This needs a designed call.

## Step A: server code and measurement, then stop

1. **The call.** For each year's class, your lead names one or two prospects they believe in more than the league does.
   Outside the league's top 10, still expected to be drafted. Chosen once from the lead, the class and the career seed;
   it never changes by reopening, undoing or hiring back.
2. **When.** It appears during the season (suggest February 1), so it can shape a draft-night trade. It stays the same after.
   A lead hired later makes their own calls from the next date that fits. Only the coming class.
3. **How often they are right.** Their talent and risk ratings decide how much the choice leans on true upside. Suggested: a
   weak lead barely better than chance (about 1 in 4), an average one about 1 in 3, an excellent one about 1 in 2. "Right" is
   true upside in the top fifth of the prospects in that rank range (chance is 1 in 5). Never certain, never shown as odds.
4. **What the player learns.** The name, one honest reason from a trait that really stands out, and what the league thinks.
   Later, a record of past calls and what became of them, from their real careers. No hidden rating and no hit rate leaves
   the server; add to the leak test.
5. **Computer teams:** no change. Their picks must be identical with the same seed. Prove it with a test. Prospect ratings
   and your scouts' ordinary numbers do not change either.

Measure over at least 200 classes, for a weak, average and excellent lead: hit rate, average true upside against others in
the same rank range, and how the named prospects end up at 25 by the game's own growth, if that is cheap. Also: how often
the call is a player a team picking 15 to 30 could realistically get.

Report in under 200 words, then stop. If an excellent lead is not clearly better than an average one, say so.

## Step B: screens (coordinator's answer, Dec 23: go)

Step A hit its marks (right 25%, 33% and 50% of the time for a weak, average and excellent lead), so build the screens. Three small places,
no pop-up, no new page:

1. **The day it happens.** One line in the news feed the player already sees: "<Lead> believes in <prospect> and <prospect>",
   opening the prospect's card. It never stops a sim.
2. **The prospect's card.** One line near the league rank: "<Lead>'s call · league #23 in February" and the reason. Only for
   named prospects. Say nothing on the others.
3. **The scouting lead's card.** "Calls": this year's names, then past ones, newest first, at most six, as a small table in
   the game's table style: year, prospect, league rank then, picked, overall now, best season average. Let the player judge;
   never print right or wrong, a hit rate or a score. Before the first call, say when it comes ("First call: February 1").

A mark on the draft board comes later, once the playoffs session is out of `gui/app-draft-offseason.js`. Do not touch that
file, `draft_room_payload`, `play.py` or `draft.py`.

Use "they" for the lead. Check the career page of a named prospect who is now in the league, one who went undrafted, one who
retired, and a lead you fired and hired back. Check 1280x720 and 1440x900 on a copy. Save as `output/pass86-stepB.patch` on
top of Step A. Overnight rules as before, no commit. Report in under 150 words with a preview address, then stop.
