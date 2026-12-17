# Pass 6 report: trading as a GM decision (Dec 15, 2026)

**TL;DR.** Checking a trade in the Builder is now private and answers in words. "Make offer" is a real offer that the
other GM remembers. The fit map comes with every trade, deals can be pocketed with a reminder, and offers from your own
players can no longer lapse unseen. The whole workflow was played on a copy of your Washington save. It found one bug,
now fixed. Pass 6 is **not merged**: play it at **localhost:8797** (branch `claude/pass6-1215`).

## How to try it

- Preview: **http://localhost:8797**. It runs copies of your Washington playtest, never the save itself:
  - `p6_was_dec16`: Dec 16, 2034, from your playtest. Use it for trades.
  - `p6_was_sep01`: Sep 1, 2034. Use it for the Jakučionis call.
  - `p6_was_jul01`: Jul 1, 2034, free agency.

  Each copy has its own history file. No live career was touched.
- Full suite on GitHub (commit 28cf1431): **passed**. That was 4,442 Python tests with no failures (98 skipped for
  files only on your laptop) and 162 browser test files.
  - One fix came after that run (a64a13c5, below). It was checked with 58 offer and multiplayer tests (one of them
    new) and 15 browser tests.
  - The full suite has not been rerun since that fix.

## What changed

**The missed call (the defect).**
- **Cause:** Jakučionis's Sep 7 call and its Sep 15 lapse both happened inside September's one jump to October 1, and a
  call never raised a notice or stopped a sim.
- **What happens now when a player or free agent makes you an offer:**
  - A news line names who, the terms and the last day.
  - A notice appears with "Open talks".
  - A sim you are watching stops that day.
  - "Go to the preseason" stops on Sep 7 with "Kasparas Jakučionis's agent called: … open through Sep 14."
- **Jumps that cannot stop** (the July → September free-agency jump, the October rollover): the offer stands for its
  full time from the jump's end.
- **Trade offers** made on the last market days no longer lapse because of the summer jump either.
- **Home:** the extension list shows "Offer waits" while his offer is open.

**1. Negotiations.**
- **Check:** in the Builder it is your assistant's private read, in five words: Would likely accept, Close, They'd want
  more, Well short, Not interested (with his reason).
  - It writes nothing and costs nothing. The same deal gives the same read for two weeks, so repeating it teaches
    nothing.
  - For an illegal deal it names the rule, then "If it were legal: …".
- **Make offer** sends the deal for real. He answers in the Builder and in the Offers inbox: a deal, his exact counter,
  or no.
  - Offers past his patience cost standing, and he may end the talks.
  - He remembers offers. Coming back soon with a clearly worse offer for the same player gets "We're not going
    backwards" and a small standing cost. That fades over a month and is dropped after an injury, a trade or signing,
    or a different target. Deadline week or a player he is shopping halves it.
- **What is hidden, for computer teams only:**
  - their acceptance line;
  - the gap to that line;
  - the totals that add up to it (their incoming and outgoing value, and their strategy and personality points).
- **Everything else stays exact:** salaries, cap, roster, legality, each asset's value, and all your own team's numbers.
  Anything Else, Redirect, Find Pick Years and the Trade Finder work as before.
- **League AI trading is unchanged.** A 30-day same-seed run had the same 6 trades and 18 offers.
- **Read accuracy:** in a test of many deals the read was in the same band as the true answer 97% of the time and never
  more than one band off. Every "Would likely accept" was a real yes.

**2. Fit in trades.**
- The fit map now shows two fives on one map: now and after the deal, with the four who stay in fixed places. The
  "Now / Both / After the deal" switch reads each alternative five on its own, so there are never six on the floor.
- It opens from:
  - the Builder ("Fit map");
  - "What it does › The team" (which replaces "On the Floor After the Deal");
  - incoming offers and talks;
  - another team's player card;
  - free agents.
- Every player has a projected role, for example "Starts, about 36 min", "Bench, about 12 min" or "Leaves in the deal".
  A newcomer never shows zero minutes or his old team's minutes.
- The "Who plays" table now seats newcomers the same way. Its hover text says it counts today's injuries; the map does
  not.
- Ball-screen and shot-share numbers appear only for a named five. Otherwise the map uses words.
- A pair can show several links.

**3. Private planning.**
- **Pocket** saves the whole deal, legal or not, with every team, pick protections and swaps, and a name.
  - Nothing is sent, and no answer is saved.
  - The Trade Room's **Pocketed** tab gives each deal's status today, such as "Legal from Jan 15" (with why), "Legal
    now", "Asset moved: Efe Fall II is now with TOR" or "Player retired".
  - **Restore** puts it back in the Builder. Missing pieces are struck through and named, never dropped silently. "My
    deal" brings back what you had before.
- **Reminder:** an optional reminder stops a watched sim on the day the deal becomes legal, with "Open the deal".
- **Calendar:** Home's calendar pages through future months and marks the deadline, season end, lottery, draft, free
  agency and your reminder days. You can sim to a chosen day; required stops are kept and named.
- **Redirect:** each incoming player in a two-team deal has a "Redirect" button that finds teams to send him on to and
  turns the deal into the three-team version. It is a private preview.

**4. Wants and team pages.**
- Looking at another team no longer changes Home or the team you manage.
- **Wants:** edits show at once (about 4.2 s before) and save in the background.
  - A short "Recommended" list adds a want with one click.
  - "First-round pick swap" is a new kind of want.
- **Builder marks:** an amber dot marks your pieces they want; a green ring marks their pieces that meet your wants.
- **Team pages:** they now show that team's wants, its trading block, and its core and roles, each on its own tab.

**5. Polish.**
- You can drag the salary marker on the comparables plot. The uncertainty box comes from the plotted deals only.
- You can open a comparable player's card and come back to an untouched draft.
- Lines in "Things to watch" link to the chart behind them.
- A refused checkbox click no longer leaves the box showing the wrong state.
- Your Team's chart goes back to the top when you swipe away from it.

## The playthrough (copy of Dec 16, 2034, at 1440×900 and 1280×720)

1. **Built an illegal deal.** Washington gets Kyshawn George (signed recently, not tradable until Jan 15) and Zuby
   Ejiofor from Toronto, for Fall, VanDijk, Hines and Haliburton.
   - The top bar said "Kyshawn George can't move yet".
   - Check said "Not possible … If it were legal: Would likely accept".
2. **Fit:**
   - The fit map's Both view showed Haliburton or Joksimovic beside the same four.
   - "What it does" gave every player a role.
   - The team ratings showed Defense 90.6 → 93.7 and Depth 85.4 → 79.7.
3. **Pocketed it** with a reminder. The Pocketed tab showed "Legal from Jan 15" and why. Home's January showed "Deal"
   on the 15th.
4. **Simmed toward Jan 18 from the calendar.** The sim stopped by itself on Jan 15: "Your pocketed deal … is legal now"
   with "Open the deal".
5. **Restored it** (also after a page reload) and **redirected Ejiofor:** New York, the Lakers and Milwaukee each offered
   a player back. I used New York. Check said both teams would likely accept.
6. **Made the offer.** New York answered "That doesn't work for us".
   - **Cause:** a real bug in the new offer code. For three-team offers it also counted Washington's own computer opinion
     of the deal. Both computer teams had said yes by wide margins.
   - **Fixed (a64a13c5) with a test.** Only computer-run teams are asked now, as the trade itself already did.
   - Sent again: "You have a deal". The memo above it read "Earlier today you offered … he said no", so the memory
     worked.
   - Accepted. George is a Wizard. The Pocketed tab marks the deal "Asset moved".
7. **At 1280×720:** the deal page, Check ("If it were legal: Would likely accept"), Make offer and "What it does" all fit.
   An arriving starter showed "Starts, about 36 min".

Check and Redirect started no talks and wrote nothing.

## Decisions for you

1. **One-click accept.** When he says yes to your offer, the deal waits for "Accept trade" (two clicks, so you can back
   out). Should it go through at once?
2. **The read.** Do the five band words and how uncertain the read is feel right?
3. **Memory.** Does it feel right? "Clearly worse" is about half a second-round pick; the memory lasts at full strength
   for a week and is gone after a month; the standing cost is small.
4. **Their asset values.** Trade analysis still shows what the other team thinks each incoming asset is worth: an asset
   estimate, so it was kept. With what they send it hints at their gain, never their line. Keep it or hide it?
5. **Averaging reads.** A patient player could average reads over several two-week stretches to close in on the line.
   Acceptable, or change the read less often?
6. **Counters only for two teams.** Three-team offers get yes or no only.
7. **Counters only from real offers.** Checks give no counter now; the exact counter comes only from a real offer.
8. **Multiplayer (outside the brief's wording).** The other human team's numbers are now hidden in the panels too. Your
   brief named the opposing GM's line and gap. Should a friend's numbers show again?
9. **Late-summer contract talks.** Your own late-summer talks now catch up on September 1 instead of inside the October
   jump. Their exact results can differ from before: when an agreement lands, and when a team calls back. Scripted
   league runs are unchanged.

## Known limits (honest list)

**September and calls**
- A watched September "Go to the preseason" can stop on a day a call was expected but none came. Clicking again carries
  on.
- On that day-by-day September path, an unanswered trade request now pauses the sim, where the old single jump didn't.
- Rarely, a counter's last day can fall after the extension deadline inside a jump.

**Saving speed**
- Each wants save still rewrites the whole 39 MB save (about 2 s, now in the background).
- A pocket save, rename or removal takes 3–5 s on a big save.

**Wants**
- Want highlights appear only in the two-team Builder, not three-team deals or the Finder.
- Home's older Recommended pop-up still replaces the whole list.

**Fit map**
- At 1280×720 the fit map is small and its side panel scrolls in Both view.
- The fit button on incoming offers and talks was checked by browser tests only. The copies had no incoming offer.

**Polish**
- You can't start a salary draft by clicking an empty plot.
- One possible checkbox misfire (a redraw landing mid-click) could not be reproduced, so it isn't proven fixed.
- Leaving Your Team by a nav button doesn't reset its scroll.

**Older, unchanged**
- The trade action trusts the page's "accepted" flags. A server re-check before every trade would close that.
- Finder results still carry numbers in their data, though the page doesn't show them.
