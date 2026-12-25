# Where we are (one page)

_Written 2026-11-30 by Claude Code from the board, git and the planning chats. The board (`BOARD.md`) still holds the
full detail; this page is the short version to come back to. Update it when a chat finishes or a decision is made._

**Tonight's combined version (Dec 23, NOT merged; waiting for the user)** · [morning notes with the questions](MORNING_2026_12_23.md). Computer teams' coaches pick lineups that suit their roster in later seasons; a believable coach market with first-time head coaches; scouting calls and development focus; the playoff bracket on Home; a better draft night and a look back at your class; the owner's January talk; "Can I keep both?" and warnings before a signing or trade brings a hard cap; reasons shown when morale costs you. Whole suite passed on the laptop: 4,557 quick tests, 201 slow ones, 1,216 browser tests, no failures; after that only a center minutes limit was taken out, and the 267 tests around it passed. Everything is in the coaching worktree as `output/night-all-3.patch`, on top of `0b265cc1`; play it at localhost:8826 ("pass81-coach"). Then, on separate copies (user, Dec 23): coordinators become part of the head coach (Pass 17), the second apron bites (Pass 18), a draft night that talks to you (Pass 19), and a study of why late seasons have few high scorers.

**The new look on more screens (night of Dec 24, NOT merged; waiting for the user)** · [morning note](MORNING_2026_12_24.md) · [pieces](tasks/look-night-1224.md) · play it at localhost:8856 ("look-all"). The Trade Finder, contract talks, trade block and wants, the sidebar and bottom bar, other teams' pages, prospect and staff lists and cards, and Home, all in the look chosen with Design-Buddy (now the standard: `docs/UI_LOOK_STANDARD.md`). It sits on top of the update below.

**Everything together (Dec 24, NOT merged; waiting for the user)** · play it at localhost:8846 ("day-all"), save `boston_before_playoffs` (Boston, April 12, 2027). All of the above plus: one head coach with no separate coordinators (Pass 17); the second apron bites (Pass 18: no combining salaries over it, combining under it brings a hard cap, a far-off first-round pick can freeze); a draft night that talks (Pass 19); the new player card, Trade Room and Your Team page; and a money fix (teams were charged in full for training-camp players they cut, about $239M across the league). Same-seed full season with a summer: same trades and signings as before, 2-5% slower. Quick tests (4,588) and browser tests (1,252) pass; the full suite has NOT been run on the final code. File: `output/day-all-4.patch` in the day-trade worktree, on `5d7b9bba` (day-all-3 plus three small screen fixes).

**Your head coach has his own plan for your roster (Pass 8.1, merged Dec 23; full suite on GitHub passed: 4,659 tests, 172 browser files)** · [notes](tasks/pass81-coach-plan.md). Your team → **Coach's plan** shows his minutes beside yours and why they differ. You can hand him your unlocked minutes, with Undo; saved minutes, locks and plans stay yours. "How would he play my roster?" compares any head coach candidate with your current one. On keep-or-replace, a visible Hire button asks first. In a new league he has no clear edge over computer coaches; late in a career he still does, until computer teams get their own fix (next). Still to come: how a coach reacts during games, and fair ratings for coordinators.

**Sign-and-trades now have to win the player and both teams (Pass 7.2, merged Dec 17; full suite on GitHub passed: 4,630 tests, 170 browser files)** · [notes](tasks/pass72-sign-and-trade.md). They could be used to take a free agent out from under a much better offer. Checking a proposal now shows the rules exactly and only your assistant GM's guess on who would agree. Added Dec 18: after a player turns down two proposals for one team in a day, he won't look at another until tomorrow (full suite on GitHub passed: 4,633 tests, 170 browser files). The computer makes fewer of these deals (3 fell to 1 in one replayed summer).

**Free agents no longer ask their 2026 prices years later (Pass 7.1, merged Dec 17; full suite on GitHub passed: 4,608 tests, 169 browser files)** · [notes](tasks/pass71-stale-fa-research.md). The research written for the 2026 free agents was still setting asks and capping contract lengths in every later summer. It now applies to 2026 only: in June 2035 Cason Wallace asks $64.5M instead of $25.4M. Very few players change in any one summer. Saves that already stored an old ask keep it until the next summer. The older-player price floor is unchanged.

**Passing no longer costs turnovers (merged Dec 17; full suite on GitHub passed: 4,550 tests, 169 browser files)** · [notes](tasks/passing-turnover-1216.md) · [research behind it](tasks/interactions-1216.md). Research found that a better passer made his own team worse in the game (six elite passers: 0.8 to 1.9 points per 100) because the turnover rule charged passing skill as extra giveaways; the skill was standing in for "handles the ball a lot". The rule now counts how often a player shoots, posts, passes and takes risks, never lets a skill raise turnovers, and passing skill has no direct effect. Those six passers now add 0.8 to 1.0 points per 100; turnover accuracy for players it never saw improved (correlation .90 → .93, miss .28 → .22 per 36); the real-stat and betting-odds scorecards hold or improve; no speed cost; generated prospects behave like original players (their guards' turnovers move up a little, closing a gap). Costs: Dončić, Gilgeous-Alexander and Gafford drift away from their real turnovers, and wing assists got slightly worse (a follow-up). New saves and your Washington career see slightly different turnovers (rates, no ratings changed). The next basketball correction is yours to choose; nothing is started.

**Pass 6.2: fixes from your Pass 6.1 playtest (merged Dec 16 with Pass 6 and 6.1; full suite on GitHub passed: 4,544 tests, 169 browser files)** · Back no longer brings back an old trade window, "Send elsewhere" is on incoming players in the Builder, the Finder and counteroffers, fit map lines follow a dragged player, and a player you must wait to re-sign shows his Bird-rights maximum beside his extension maximum. Other teams' free agents can't be signed from the play-in until the market opens on June 30; your own expiring players still re-sign in June, draft days included.

**Pass 6.1: your Pass 6 playtest brief (Dec 16, merged)** · [report](PASS61_REPORT_2026_12_16.md) · [notes](tasks/pass61-1215.md) · play it at localhost:8810 ("pass61"; test saves `TEST_p61_WAS_2034-12-19_trades`, `…2035-02-05_deadline`, `…2034-09-01_preseason`, `…2034-07-01_free_agency`). A trade conversation now lives on the Trade Room's deal page (their offer, the messages, your counter, Pocket, Redirect to a third team, Accept), and every open trade screen catches up after any trade, signing or release; the server checks each trade again before it runs. Contract talks are one view (salary set on the comparables chart) with "What it leaves" for the next player; Wallace's $70M is legal through Bird rights. The fit map takes drags, more than five players and other teams' maps, with only relationships the game really plays. Investigations: loyalty (team morale pinned at 100, so trades barely register; design proposed) and Stop (a Stop in the first second now cancels that day: about 3.5 s instead of 8 to 16 s). 23 decisions for you are in the report. Your Pass 6 preview on 8797 and its saves are untouched.

**Pass 6: trading as a GM decision (Dec 15, merged Dec 16)** · [report](PASS6_REPORT_2026_12_15.md) · [notes](tasks/pass6-1215.md) · play it at localhost:8797 (copies of your Washington save: `p6_was_dec16`, `p6_was_sep01`, `p6_was_jul01`). The Builder's Check is now a private read in words ("Would likely accept" … "Not interested", and "If it were legal: …" for an illegal deal). Make offer is a real offer that costs patience, and the GM remembers it. The fit map comes with every trade (now vs after, each player's projected role). Deals can be pocketed with a reminder that stops the sim the day they become legal; you can redirect an incoming player while building; and the calendar pages ahead. A player's offer can no longer lapse unseen (the Jakučionis call now stops the sim on Sep 7). Wants save at once, and looking at another team no longer moves you. Full suite on GitHub passed. The playthrough found and fixed one bug (your own team's computer opinion could veto a three-team offer). Nine decisions for you are in the report.

**Pass 5: fit and contract prototype (merged Dec 15; full suite on GitHub passed: 4,377 tests, 154 browser files)** · [notes](tasks/offer-proto-1215.md) · play it at localhost:8795, save `was_p5_jul01` (July 1, 2034, free-agency day 2 of 5). Fit is one checkbox in Your Team: four-colour icons beside named teammates and a fit map of the five (Overall/Offense/Defense, preview a bench swap, Undo). Notes come from each player's own inputs and say only what stands out. After Codex's check of which inputs the game really uses, a swap preview says what changes against your five (for example "more three-point threat, less creation" and who takes more of the shots) without saying which five is better. Free agents get a Market estimate from recent comparable deals, your exact room, and an honest "Fits our room" filter. A free agent's money or winning priority now tips close offers slightly (it changed no signing in a test market). An offer at the bottom of the shown range is no longer called a lowball. Full local suite: no failures. Its errors were folders this checkout lacks, which pass in a full copy, plus one real error that is fixed. All 1,046 browser tests pass.

**Pass 4: the offseason (merged Dec 14; full suite on GitHub passed)** · [brief](tasks/season-turn-1214.md) · [details](tasks/pass4-1214.md). Free agency can no longer be skipped: in the 2033 summer the draft ended June 29 and the next sim jumped to September, so Dončić, Harper, Avdija and nine others signed one-season deals in the September fill; now the market days always run (Dončić signs with the Lakers, 4 x $90.9M, on day 1). Contracts, "years left" and payroll charts count from next season from June 17; injuries in the summer give real return dates; trade holds give their real end date. June decisions go one at a time and keep your place; the negotiation and signing pages are one layout with the main button always in reach at 1280x720, a verdict word instead of his price, one sound per signing, and Back returns to the same roster rows. Your live career's dead June 30 bids were cleared on Dec 14 with your OK (36 bids, $712.1M of cap room back to 20 teams; backup in `output/save-backups/`). Open: the Ratings-tab wheel turns pages sideways (keep?); the signing page's verdict can be found by trying salaries; a free-agent signing through talks still saves 3-4 times.

**Lottery recovery (merged Dec 14, Codex)** · Washington returned to the May 8 playoffs using the normal reveal. The Quick tour now waits for a pending or open lottery to close.

**Dec 14 in-season playtest** · [Proposed Claude brief](tasks/in-season-1214.md). The new minutes tabs work for the user and the game feels quicker. Focus next on Stop, smooth sim playback and finish, scrolling and layout, and calls that vanish. Keep the offseason separate. Implementation pending.

**Two Pass 3 follow-ups (merged Dec 14; full suite on GitHub passed)**: Home's new data arrives about 0.25-0.45 s sooner after every sim (about 1 s when a backup is due), and the Trade Finder reads contracts on the game's date, so recently signed players can be traded (AI trades identical in a same-seed check). Azure is over December's money cap, so long runs are on the laptop until it resets. [Save wait](tasks/save-wait-1214.md) · [Finder date](tasks/finder-date-1214.md)

**Pass 3 of the Dec 14 brief (merged Dec 14; full suite on GitHub passed)**: the end of a sim is one quiet change, Stop gives the controls back in 2.6-7 s instead of 4-14 s, one Back goes one level back, the rotation chart holds the wheel, and trade talks with no price wait for your offer. [Report](PASS3_REPORT_2026_12_14.md) · [Notes](tasks/pass3-1214.md)

**Pass 2 of your second-season brief (Dec 14, merged; full suite on GitHub passed)**: smooth play, a rotation you set once, trade help. A week's sim on the team screen shows new content in about 0.3 s (before 1.65 s), a player opened right after a sim shows his whole card in about 1.8 s (before 3-9 s), Set minutes about 2 s (before 4-6 s), the Trade Room opens in 0.26-0.49 s. The sim itself takes as long as before. Minutes now have Healthy and Next game tabs and named plans ("+", Save as plan), all adding to 240; Auto's preview matches what Set saves; Next game works in the playoffs; players who left drop out of plans; a newcomer shows his minutes at once; with no plans saved, game results are identical to before. Trade help: "Send <player> elsewhere" on an incoming player and "Find pick years" in three-team deals. Still open: the Auto rule at its middle setting benches good veterans (old behaviour); Set minutes still ~2 s of server work. [Report](PASS2_REPORT_2026_12_14.md) · [Notes](tasks/pass2-1213.md) · [Brief](tasks/second-season-1213.md)

**Pass 1 of your playtest brief (Dec 13 night, merged; full suite on GitHub passed)**: clicks answer at once and the game says what it does. A player's page appears with his face and name the moment you click (before: nothing for up to a second), the first player you open after a sim day shows in about 2 s instead of 3.5–4 s, sliders and contract figures in Home's lists no longer lose their click to the list sliding (your Dec 7 "Click to scroll" rule for names stays, restored at your call), Extend opens straight away, and the talks window opens about 2 s faster after its first open. Also fixed:
- calls and Trade Builder verdicts about players a team will never move (Wagler);
- offers left standing after a trade or release (George);
- Penda's talks rated on the salary shape you choose, with "Take his counter" separate from a new offer;
- the open sign-and-trade first in Other ways, and a button for open two-way places;
- extension to-dos that ring the eligible players;
- a sensible starting five when a starter is hurt, with lines like "Out 2 games · Illness" and "22 on return".

Still slow: Hear the price, a counteroffer's team lists, setting minutes, opening a save, and the sim day itself (unchanged). [Report](PASS1_REPORT_2026_12_13.md) · [Notes](tasks/pass1-1213.md)

**Teammate fit and rotation choices (Dec 13 night, from your brief, merged Dec 13)** — Home → Your team → Minutes: click **Fit** on a player and the teammates who matter get short reasons (screens, rolls, spacing for a star who rarely shoots threes, sharing the ball, rim protection), what really happened once games are played ("Shared 31 min a game"), and **Auto / Together / Stagger**, which the coach follows (rests while either is hurt). The same reasons show in the Trade Room (What it does → The team, plus what a counteroffer changes) and on free agents' signing pages. Playoff coaching adjustments were built but stay off: in today's engine they change nothing you could feel. [Walkthrough](MORNING_FIT_2026_12_13.md) · [Notes](tasks/fit-1213.md)

**Can a GM spot a misused player? (Dec 13 night, Codex investigation)** — Big scoring jumps after trades come mostly from more minutes, not new skills; trade pricing, the roster analysis and the live coach use three different minute estimates that often disagree by ten minutes or more. No game change; it shaped how the fit reasons are worded. [Report](tasks/misused-1213.md)

**Player friendships (Dec 13, Claude Code's idea, merged Dec 13)** — Every player now has up to five friends from seasons played together (real careers since 2003-04 plus the game's own seasons, weighted by minutes shared, titles counting extra). Free agents lean toward teams where friends play, so two friends on the market can end up together; a player who asks out names where he wants to go (a friend's team, or contenders), computer teams off his list pay less, and the team he named gets the first call; trading a player's friend hurts his mood and adding one lifts it. Shown on player pages ("Friends"), free agency (a Friends line and a heart when a friend plays for you), your roster's hearts, and the news. [Notes](tasks/player-friends.md)

**Rival GMs remember how your trades turned out (Dec 13, merged Dec 13)**: fleece a GM and he stays sore (more so once the yearly re-grade shows it); take his bad money or give him a deal that ages well and he owes you (more asks, first call when he's selling). Too many lopsided wins and the league's sharpest GMs see you as a hard bargainer or a shark. Reasons show on the General managers page, team pages and trade talks. [Notes](tasks/trade-results.md)

**The coach's calls (Dec 13, Claude Code's own idea, merged Dec 13)** — Open any new game's box score: the lead tracker marks when the coach pulled a player in foul trouble, rested his starters in a blowout or lost someone to injury, with a short list under it. A small blue dot on a player's minutes (box score and Today's Last game) says why they moved. Results unchanged. [Notes](tasks/coach-calls.md)

**Minutes are people decisions (Dec 13, Claude Code's own idea, merged Dec 13)** — Home → Your team → Minutes: a small notch on each of your sliders marks the minutes that player expects. Drag below it and the notch turns gold, and the substitution card says when he reacts ("Agent calls in Dec", "Goes public in Jan", "Asks out in Mar"); give a complaining player his minutes back and it says "Settles in …". Uses the mood system's own monthly rules. [Notes](tasks/role-feel.md)

**Trade Builder salary check (Dec 13, Codex, finished by Claude Code, merged Dec 13)** — Pick assets in a two-team deal: the bar says what each side must still send ("MIA must send $1.5M more"), a green "$" marks players who make it fit, and hovering a player previews the deal with him. [Notes](tasks/trade-fit.md)

**Rotation sliders (Dec 13, Codex, merged Dec 13)** — Home → Your team → Minutes shows who gives up time as you move a slider. Giving Sharpe 14 minutes in Brooklyn changed two players instead of 13. Five edits on copies of four careers reloaded exactly. Still needs a visual check in the running game.

**Trade negotiations (Dec 13, Codex, merged Dec 13)** — GMs keep the same players on the table when you haggle and no longer throw an extra first into an opening price. In the Oct 24 Miami career, call Memphis about Ty Jerome and try negotiating which second comes back. Restart the work server to load the Python changes. See `tasks/gm-decisions.md`.

**Scout upgrades (Dec 12, Codex, merged Dec 13)** — Your team or Find a player → Scout upgrades. Find someone who beats your player in two skills, check next year’s money and open Trade Finder or contract talks. [Notes](tasks/scout-upgrades.md)

**Trade Trees (Dec 12, Codex, separate prototype)** — Open `output/Trade-Trees.html` for the six-career edition or `scripts/trade_trees.command` to read fresh saves. Replay the Washington Davis trade and see what the swap became. Your playtest keeps running. [Notes](tasks/trade-trees.md)

**Servers (2026-12-07; the only two, replacing 8765/8767/8768/8770/8771/8772/8775/8781 setups):**
- **Final, port 8766** (`final` in `.claude/launch.json`): the game as merged on main, from the copy `../BBall_final`;
  saves in `output/saves-final`. `scripts/update_final.sh` moves it to the latest main; then restart it.
- **Work, port 8781** (`work`): this checkout's game (8765, behind the scenes) with the annotation Notes bar in front;
  saves in `output/saves-work`, notes in `output/ui-notes`. UI edits happen here and go to main now and then.

**TL;DR** (updated the morning of 2026-12-01, after the overnight run)
- Merged overnight: free-agent prices and cap-room planning, players as people part 3, Hall of Fame with send-offs and
  arena banners, four small fixes, the owner/job/reputation build (Stage 2 only), and trade talks as a conversation.
- Also merged: the Player Development graph (young players' real growth). Also merged: Stage 2 later-season star lines, and team fit (AI teams judge fit by basketball,
  keep franchise icons, take their window labels from projected strength, and build their core from importance tiers).
- Players as people part 4 merged in the morning. **Stage 2 is now the default for new saves** the **draft lottery is a mid-May event** and **trade talks part 2** is in (afternoon/evening); saves made
  earlier stay on the first engine, so start a new save to play it. Waiting on you: the Stage 2 playtest, and the overnight question list
  (`tasks/overnight-questions-2026-12-01.md`).

**Night of Dec 12, your three gifts (merged, full suite passed, game restarted at 10:58 on 28119f7c):**
- **Player of the Week and Month:** each Monday a Player of the Week per conference, and Player and Rookie of the
  Month, picked from the games' box scores (no luck involved). They appear in the news, as counted medals on the
  player card, in the record book, and in a small pop-up when one of yours wins. Last season is filled in when you
  open your save. Voters spread it around: the most weeks one player won last season is 6 (was 10 before the fix).
- **Rivalries:** the game remembers playoff series. Team pages have a Rivals table (top three, why, last playoff
  meeting, last season's games); the playoff bracket and the news call out rematches; Today flags a game against
  your top rival. In your save the biggest rivalry is Lakers-Thunder (three playoff meetings, all won by OKC).
- **Expectations vs. reality:** a new year-end slide with the five teams that most beat and most missed their
  preseason forecast, plus yours; a Surprise column in the record book; a team-page line after 10 games ("On pace
  for 41, +5 vs expected"). The owner judges you on a forecast adjusted for injuries; the slide shows the preseason
  one and marks the adjusted one on your row.
- **Saving is faster:** the backup made on every save used to zip the whole save (about 1 s); it is now an instant
  disk copy. A save write went from 1.5 s to 0.5 s. An older copy of the game can't "recover previous save" from a
  save written by this one until it saves once itself.
- **Two fixes the test runs found:** a playoff round simmed at once and day by day left slightly different records
  (rivalry marks); and a cached league ranking could be handed to a rebuilt league at the same memory address, so
  a contract price could briefly use stale standings (a test failed on and off because of it).
- **Last contract gaps (merged):** extension prices for players outside the top 60 now follow what real players of
  their rank, minutes and age got (players ranked 200-450 no longer get starter money; ranks 61-120 extend at 1.40
  times their free-agent price, real 1.43). Computer teams send cheap qualifying offers after 800 minutes, as real
  teams do: 23% to 35% of eligible players (real 47%; the rest is fourth-year first-round picks who rarely reach the
  1,000 minutes real teams want). Its trace found a camp rule from the over-signing fix moving older one-time
  second-round picks to two-way deals and wiping what they were owed; fixed the same night.
- **Open from that trace:** summer roster plans ignore a team's own unsigned restricted free agents; a renounced
  offer can stay marked "tendered"; another team signed a tendered player to a two-way deal.
- **Schedules from season two follow the NBA formula** (merged): 4 games against each division rival, 3 or 4 against
  the rest of the conference, 2 against the other conference, 41 home games each. Before, some pairs met 10 times and
  others never. Seasons already in a save keep their schedule; new ones change, so results from season two on differ.
- **Disk:** about 9 GB free. Old session worktrees under `.claude/worktrees` hold about 33 GB (about 40 of them).

**Late Dec 11 into Dec 12, while you were out (all merged, full suite passed, game restarted at 00:37):**
- **Trade talks are faster** (the surprise): a reply takes 0.5-2 s instead of 2-4 s (about 6 on a busy laptop), same
  answers. Chat messages no longer make a save backup; "recover previous save" goes back to before your last real move.
- **All-NBA vote** weighs how good a player is, not only his box score (fitted on real All-NBA teams). **Older stars:**
  past 33 the league's 20 best keep max prices; other older All-NBA players get at least 68% of their max, past 33
  only the summer right after the award (your choice).
- **"Anything else?"** works when buying and on three-team deals.
- **Contracts:** deal-length guesses come from 387 real deals; bench players outside the top 60 are priced from real
  deals of their rank, minutes and age, and option decisions use that price (opt-outs 48%, real 50%; rookie
  fourth-year declines 22%, real 24%).
- **Rosters:** computer teams plan their 15 places in summer (paid camp cuts 17-23 a camp down to 3-5, real 0-3);
  unsigned veterans come down to the minimum by mid-September and take camp deals; summer trades price a forced paid
  cut like signings do.
- **Randle's rise:** a luck bug at a save's start (the game took back good/bad-year luck for two seasons never played).
  Fixed for new saves; the aging curve itself matches real players.
- **Open:** players ranked 200-450 with 18+ minutes still get about twice the real price in extension quotes;
  qualifying offers 30% against 47% real; the 0.8 s save backup still runs on every other save write.

**Sixth man (merged Dec 8):** computer coaches keep a starting five for the season and about 6 in 10 bring a scorer off
the bench. The ten best bench scorers now average 14.6-15.5 points (real 14.7). Still high: 13-17 players at 26+
minutes off the bench (real 9). Details in `tasks/bench-scoring.md`.

**Opening a save is faster, Dec 10 (merged):** Today is ready in about 3 s on a running game (was 5-6 s) and
about 11-13 s right after the game starts (was 26 s); no look-up is asked twice. Details in `tasks/load-speed.md`.

**UI notes, night of Dec 10 (merged):** Home has a "Sim N days" stepper from late summer to the roster deadline; a
Free agents tool signs anyone still unsigned after the market days; free agency ends straight into late summer;
contract talks no longer lose an answer in the September jump; the player card's pages scroll sideways with no tabs.
A team's first answer in trade talks is no longer already its final offer (merged the same night).

**Star contracts, Dec 11 (merged):** stars were signing about $17M a season under real stars of their standing. Now
the top 20 and All-NBA-level players get the max with full raises (the 30% rookie max and 35% supermax when they
qualify), and players ranked 21-60 get at least what real players of their rank got. In a two-season run, top-60
extensions land within $0.2M of real deals. Side fix: teams that can't reach a regular free agent's price offer their
full mid-level or room, so fewer mid-tier players sign near the minimum (62% -> 50% under 6% of the cap; real 30%).
Details in `tasks/star-contracts.md`.

**Payroll drift, Dec 11 (merged):** payrolls crept above real levels because the game grew the salary cap 3.5% a year
while real contracts assume faster growth. The cap now grows 6.7% a year (the league's reported projection for
2027-28; the same rate after that is an assumption). In three-season runs the typical computer payroll is 121.8% of the
cap (was 125.8%; real 120.9%), teams over the second apron go from 6 to 3, and free agents outside the top 40 sign more
and bigger deals. Being fixed in their own sessions: June re-signings that pay role players 2-3 times their price, and
teams that sign past 15 players and then cut guaranteed contracts. Details in `tasks/payroll-drift.md`.

**Night of Dec 11 (merged):** seventeen UI notes and three surprise gifts. Players get a 2K-style playstyle label, a
trophy case, their current injury and the three closest players on their card; prospects get labels and "plays like"
comparisons; every team gets an offense and defense identity. A team page pop-up opens from any team logo or name.
Trade talks let you ask "anything else?" for a different package of the same value, and the Trade Finder lists deals a
team would take if you can make them legal. Outlook numbers read the same everywhere (Floor and Ceiling bracket his
likely peak). Contract talks no longer call an affordable number out of reach. June re-signings for players outside the
top 60 now cost what real players of the same rank, minutes and age got. Past-peak veterans show one number four times in
the outlook (Peak is this season); you chose to keep that.

**Roster cuts (Dec 11, merged):** computer teams no longer sign past 15 players and then waive a veteran owed $30-50M.
Over the roster limit they cut from the end of the bench, never someone owed more than 3% of the cap (the most a real
team cut at the 2023-2026 camps was 2.9%), and keep first-round picks in their first two seasons. Over three simulated
seasons the biggest single cut fell from $48.8M to $5.4M and dead money at the season opening halved. Still open: teams
cut more small guaranteed deals at camp than real teams do (details in `tasks/over-signing-cuts.md`).

**July re-signings and restricted free agents (Dec 11, merged):** outside the top 60, a computer team re-signing its
own free agent in July, and a restricted free agent's price, now follow what real players of the same rank, minutes and
age signed for (July re-signings had run up to 2.2 times that). Examples: Vucevic $22.8M to $5.0M, Ryan Dunn $30.4M to
$11.6M. Stars still get the max. Still open: opening asks in the free-agency room run 1.8-2.3 times real prices.

**Trades that overfill a roster, and fringe contracts (Dec 11, merged):** before a trade that takes it past 15, a
computer team now works out the player it would really waive and weighs his value and the money still owed him against
what the trade brings; it refuses outright only when that cut is owed more than 5% of the cap in season (the largest
real deadline waiver) or 3% in summer. Second-round rookie deals guarantee only their first season, and computer teams'
two-way promotions leave later seasons unguaranteed until January 10, so camp cuts cost about a third less. Still open:
computer teams sign more guaranteed players than they have room for, so camps still cut about 15 paid deals.

**UI notes, late Dec 10 (merged):** free agency tells you the market day under the sidebar date and on the sim
button, drops repeated headings, shows the payroll chart over the Signing Wire, and pops up a note when a player you
bid on signs; the signing page explains the ways of paying and leverage in "i" notes instead of paragraphs.

**UI notes, evening of Dec 10 (merged):** Compare now puts the other player's marks on the card you are reading
(diamonds on the bars, a line on the charts, a fade on Hotspots and Health); free agents get "show for each player"
lines and a Waivers list beside the market; the player card's Career column ends with the payroll chart.

**UI notes, Dec 10 (merged):** the checklist's per-player lines sit one to a row like the depth chart, morale is a
face, and nothing repeats a column; the payroll charts outline the room left under the tax and the hard cap; the
free-agent cap figures have "i" notes (why $50M under the tax isn't $50M to spend); "Finish first wave" is "Sim to Jul 4".

**UI notes, Dec 9 (merged):** free agents show their projected overall; the contract screen's Bird rights and cap
notes wrap and sit under the drop-down; the depth chart's morale faces show in the offseason; the free-agent list lost
its Trade Room button, and its cap position is a table.

**Record book back, Dec 10 (merged):** a **Record book** button on Today's Storylines heading opens it as a
pop-up: champions, awards, franchises, league records, the Hall of Fame (with farewells) and your résumé. Also: no
last-game name is cut short at smaller windows, and Today in summer no longer leaves an empty column.

**Today, the sim and speed, Dec 10 (merged):** the storylines took the small rotation's place on Today (League is
no longer a Home screen); while a sim you started runs, nothing but Stop takes a click, scroll or key; and the page is
much lighter: a week sim went from 28.6 s to 14.0 s on the test save, the page's own work during it from 22.7 s to 5.2 s,
and idle work on Today fell by three quarters. Details in the board row HOME-STORIES-SIM-FREEZE-SPEED.

**Overnight UI pass, Dec 10 (in review): the box score is rebuilt.** Click any game: the score with both logos, the
line score by quarter, a **lead tracker** of the whole game in team colours (largest leads and the biggest run marked;
hover for the clock and score), the top performers with photos, the four factors against the league, **shots by area**
with makes, and team stats; the second tab has both teams' players side by side with photos and positions. It scales to
fit smaller windows instead of squeezing. Only games played from now on have the
line score, lead tracker and shots by area (the engine now writes them down; results unchanged).

**Your UI notes, late night of Dec 9 (in review; 18 notes):** the playoff stats and injuries sit **under the bracket**
and fill in as games are simmed; the **Finals slide** is a table of every series (click a game for its box score) with the
Finals MVP's games; **farewells** have a trophy case and the career table, and the retirement age; a **talk answer shows
what it did to morale**; a trade ends a feud at once; the Trade Room's swap tile is worth what the engine counts; the
offseason checklist has the tick boxes and the payroll chart.

**Your UI notes, night of Dec 9 (merged; 5 notes):** injured players stay in their own spot on the depth chart with a red
injury line; Two-way is a closed drop-down; a pick swap shows on both sides of a trade; the cut-down count is right; the Trade
Finder has a **Just get rid of it** button that also shows offers worth less than what you are shopping.

**Your UI notes, evening of Dec 8 (merged; 31 notes):** Home is now **four screens**: Today, Roster, League, Office.
The Trades screen is gone: **Trade block** and **Trade wants** are tools in the sidebar (pop-ups, each with its
Recommended button). **League** is storylines beside every award race as small tables: MVP, Defensive Player, Rookie,
Sixth Man, Most Improved, Coach, Executive, and the All-NBA, All-Defense and All-Rookie teams. **Office** is the draft
class as a compact table beside Your job (no tabs) and a staff list; the league's general managers are a pop-up, and a
general manager fired or under pressure is a storyline. The sidebar's Home / Team / League buttons and the Slideshows
button are gone, and so are the Team and League pages themselves (Identity, Profile, News, the trade log, the Record
Book): Home is the only place. During the playoffs the bracket and the playoff tables are tabs of Home.
Tools are only things that act (Find a player, the trade tools, **Coach rest**, **Stop when hurt**); Payroll, Seasons
ahead, Draft picks and League leaders are buttons on the blocks they belong to. Settings lost Layout, Board background
and the two game choices that became tools; the trade room lost its Market tab. New saves start with the real-time
clock and the recap off, and choose "Players speak up" when the save is made. The background now moves enough to see.
Depth chart: OFF and DEF coloured, age and height under each name, tidier Injured and Two-way rows and Roster-moves
row. No longer on any screen: the trade log with its grades and re-drafts, the news feed with filters, the team heat
maps and profile (the Record Book came back as a pop-up on Dec 10). The game
still records all of it. Details: `tasks/ui-notes-1208-evening.md`.

**Home tidy-up while you were out, Dec 8 afternoon (merged):** Home is now six screens, each a full page wide, with a
picker beside the date: **Today** (last game, a small Rotation with minute sliders, injuries and stats, standings, the
month), **Roster** (the depth chart), **Trades** (all your assets by value with Add / On block buttons, beside the
block, the wants and what is on the market), **League** (storylines over the award races), **Prospects**, **Office**
(staff beside your job). The block and the wants each have a **Recommended** button: it shows what a front office in
your place would list, and one click accepts it. On the depth chart, Ratings is OVR / OFF / DEF and **Roles is its own
box**; with several boxes ticked each starter tile becomes labelled rows. The sidebar has a **Tools** list (Find a
player, the three trade tools, Payroll, Seasons ahead, Draft picks, League leaders). Also fixed: the Trades cards could
stick on "Loading…". Left for you to decide: the Team and League sidebar pages are still there; preseason Today has an
empty "Last game" column; Office's lower half is empty. Details: `tasks/ui-predictive-pass-1208.md`.

**Your UI notes, 1pm Dec 8 (merged):** the award races (leader and next three) and your job / general managers are now
the last two screens on Home (their League tabs are gone; League Leaders is beside the award races). The **Opening Roster**, **Payroll** and **Trades**
pages are gone, and Front Office with them: the depth chart has a **Roster moves** tick (preseason and season) with
guarantees, release costs, Keep / Waive / Buy out and the two-way buttons, and a **Payroll** button that opens the chart;
Trade Finder, Builder and Market sit over the trade block on Home.

**Your UI notes, 5am Dec 8 (merged):** the **Set Minutes** page is gone; Home's depth chart is where you set minutes.
Old links (Extensions, Roster) land on it. Eligible players get an **Extend** button there, and in season a
**Releases and two-way places** button. The gap before "zZ" is closed. The overlapping salary buttons went with the page.

**Your UI notes, 3am Dec 8 (merged):** the draft-night board is now the same table as Home's Upcoming Prospects, and a
picked row lights up and slides out. A prospect's Ratings page matches a signed player's (range bars), built only from
what your scouts have read; unscouted parts say so. A list you click keeps the scroll wheel until Esc or a click
elsewhere. Draft-night trades show under Home's Storylines. Bench rows on the depth chart are about half as tall.
The draft board no longer has the "Fit for us" and "Scouts' read" columns.

**Your UI notes, evening of Dec 7 (merged):** Home's depth chart keeps its shape with any boxes ticked and scrolls;
minute sliders are no longer laggy; the rest menu matches the other drop-downs; a new **Auto minutes** box with a
**Win now / Youth** slider and a **Reset** button (it previews first; unticking brings your own minutes back); starting
five follows your minutes; coach card pop-up with range graphs; two-way and injured tables. After a merge that changes
the game code, restart "work" before the new controls appear.

**Your UI notes, late Dec 7 (merged):** on Home's depth chart, an × beside a slider
you set hands that player back to the coach; morale is a red-to-green face; starters show their age; the chart takes
the scroll wheel only after you click it (Esc lets go). Morale now differs far more
between players (was nearly all 50-64).
Next batch: a hover "Click to scroll" cover on lists that wait for a click (the first click opens
nothing); the trade room loses its "What it does ›" button, its player lists get Ratings / Stats / Contracts /
Outlook views, contract options no longer run into Value, and the finder's payroll chart is bigger.
Third batch: "Click to scroll" also covers the team chart and short storyline lists, and a sideways
swipe can no longer get stuck there; the prospect board drops "Scouts' read", centres its title and has a "Your draft
picks" popup; the hiring list has a Role column; coach cards have a symbol key.
Then: the team chart has an Outlook view (now, peak, floor, ceiling) and a "Seasons ahead" button that opens the
preseason rating chart for your team.
Last batch: injured players show every ticked line; the Team "Development" and Front Office "Draft" pages are gone;
the trade finder's chart keeps its size and the column scrolls; the trade lists' views are tick boxes that never
reorder the list; the deadline is marked on the calendar and asks "pause or sim through"; trading the two picks of one
swap right for each other is refused (it changed nothing).
Merged Dec 8: a pick under someone's swap right is priced as what it can still pay, and a swap right has to go with
its holder's pick.

**Your UI notes, early Dec 8 (merged):** box scores open sorted by points and no number or heading is cut off; lottery
up/down marks line up; the champion pop-up lost its View Bracket button (the X closes it); the recap's award slides look
like League > Awards (winner plus the next four, no paragraphs); Most Improved no longer goes to stars or players over 28.
Seasons already finished keep the awards they gave.
Then: Sixth Man no longer needs 65 games (the real rule exempts it). Noticed, not fixed: bench scoring looks low in
the sim (in one finished season the best bench scorer averaged 13.9 points; real leaders are around 18-20).

## 1. Working right now (overnight Dec 1-2; plan `tasks/overnight-2026-12-02.md`, questions `tasks/overnight-questions-2026-12-02.md`)

Merged overnight, in three combined merges (each with the full suite on GitHub, 0 failures at the end: 3,392 tests):
- Stage 2: MVP vote (injuries were already right); fewer close games (blowouts and margins now match the real league);
  contenders give rookies real minutes; made-up big men shaped like real big men (the minutes change ships off);
  playoff games play like playoffs (slower, fewer assists, more fouls) for everyone.
- Ratings: pulled toward the analysts (Brunson, Towns, Anunoby, Banchero, Wagner up; Suggs down); champion rule removed.
- Trade talks parts 3-4: you call teams, counter inside a talk, teams call back.
- Players as people parts 5-7: teammate feuds, each team's name as a place to play, AI teams' players asking out.
- Owner follow-ups: press conferences out, meter renamed Job Security (starts at 66), GM start years, in-season firings.
- Beta helpers: difficulty on the start screen, "report a problem", save backups with restore.
- Stage 2 memory: 3.5 GB at season four instead of 5.0; Stage 2's own win forecast (miss 6.9 -> 6.3 wins).
- Small bug batch; Codex UI round 1; both UI passes on your playtest notes; arena photos without banners; 69 real
  headshots (Ben Simmons included).

Merged Dec 2 (full suite 3,431 tests, 0 failures): months 10-17% faster with identical results; starting ratings
corrected at the base (no fading pull); Porziņģis valued as retired with a contract; AI team strength from what Stage 2
plays, injuries counted; rotation-level camp signees no longer cut and left unsigned; a save bug that re-added past
development when the Social tab was opened; lottery 0.0% marker; one difficulty; owner switch only at save creation;
hot-seat story from coach reviews; two birth dates. Later: starters' shifts follow their planned minutes (more
34+ minute players) and the AI coach keeps centre minutes in the real range (suite 3,439, 0 failures).

| Working now | State |
|---|---|
| Steeper trade values: stars worth far more than role players and picks (Edwards about nine firsts, Wembanyama about fifteen); bad teams' next firsts priced for their lottery chance; the finder shows at least three offers when you sell (`tasks/trade-value-scale.md`) | **Merged** Dec 6, with the value bars for the new numbers |
| Top-tier players in trades: you may shop anyone; computer teams keep franchise players unless he asks out or a rare "owner listens" season comes up, and then only for a historic offer; top draft picks priced properly (`tasks/trade-finder-user-freedom-1205.md`) | **Merged** Dec 6 |
| Screen work of Dec 4-6 (payroll reveal, projected-overall chart, Home that moves instead of snapping, one Players table, sim progress on the top bar, tour steps, prospect college seasons, career advanced stats) | **Merged** Dec 6 (it was sitting uncommitted in the playtest folder) |
| Contract options shown as options, not signed money (team options blue, player options pink) | **Merged** Dec 6 |
| Giannis, Tatum and Jokić on defense (inputs, not overall ratings; Giannis 76 -> 81 on defense) | Built; its chat is still working, not committed (`tasks/star-defense-1206.md`) |
| Contenders much slower to sell rotation players midseason; coaches judged fairly for injuries and early-season luck | **Merged** Dec 5 |
| Round 5 playtest notes (the 15 bolded ones) | **Merged** Dec 4 |
| Trade offers you turned down stay away (three ways to say no) | **Merged** Dec 4 |
| Offers to your team now come from front-office targets (a January 88 -> 68 s; each offer says why; about half as many reach the inbox) | **Merged** Dec 2 (suite 3,460, 0 failures). In your playtest build now: is the inbox too quiet near the deadline? (`tasks/offers-target-search.md`) |
| Round 3 playtest notes and the rookie fix (made-up draft classes enter at the level real ones do) | **Merged** Dec 3 |
| Real-time clock: days pass by themselves (on for new saves; Settings > Game turns it on in an older save) | **Merged** Dec 3, in your playtest build |
| Speed beyond 10-17% (parallel trade market, one live league in memory) | You said "not now" |
| Your playtest: port 8766 from the UI playtest folder (`BBall_codex_ui_playtest_1202`, branch `codex/ui-playtest-1203`, same as main since Dec 6) | You |
| Team fit: re-signing and extensions from the importance tiers; each front office's strategy (push back in, push up out of the middle, retool, rebuild) drives its trades; a new league remembers the Knicks' 2026 title | **Merged** Dec 6 (suite 3,587, 0 failures) |

## 2. Waiting on you

1. ~~The overnight question list~~ **answered 2026-12-01**; four chats are building the answers.
2. ~~Players as people, part 4~~ **merged** 2026-12-01 on your word. Parts 5-7 next, on your go-ahead.
3. **Stage 2 playtest.** Stage 2 is the default for new saves (2026-12-01). Start a new save in the normal game to
   play it; the owner build only runs on Stage 2 saves, so this is also how you try it.
4. **Basketball Index: optional last pass before Dec 16.** Everything that still works is captured (350 MB, plus a copy
   on the laptop). This season's full query tool needs a new account on the rebuilt site, which only you can create.
   Off-laptop backup of the captures is your call (pushing paid data to GitHub was refused by Claude's safety check).
5. **Three parked fixes** (camp invites and two-way deals; two speed fixes). You said "Not now" on Nov 30.
   (`output/parked-work-2026-11-30/`, branch `claude/infallible-kowalevski-9641a3`)
6. **Stage 2 fix order** after the star lines: the squeezed league and blowouts, the injury count, the MVP vote,
   later-season minutes, memory (`tasks/ten-season-s2.md`).
7. ~~Team importance tiers~~ judged and fixed (2026-12-01); the core list, re-signing, extensions and front-office
   strategies all use them (merged Dec 6). The Knicks/Harden question became playoff translatability (merged Dec 7):
   Stage 2 playoffs now hit ball-dominant first options, foul-drawers and three-point and offensive-rebound gains
   harder, as real playoffs do; the card's "Playoff level" and the AI's playoff value come from that, team-aware.

## 3. Up next (agreed 2026-11-29)

**Queued (user 2026-12-01):** start trade talks "you call AI teams" and players as people part 5 (teammates) as soon as
the lottery and trade talks part 2 merge.

1. ~~Money bugs~~ merged (free-agent and extension prices, cap-room planning).
2. ~~Later-season slowdown~~ done.
3. ~~Owner, your job and reputation~~ **merged 2026-12-01** (Stage 2 saves only; Settings switch; League > Executives).
4. ~~A game that remembers~~ merged: record book, trade report cards, Hall of Fame, send-offs, arena banners.
5. ~~After-sim recap~~ merged.
6. **Trade talks as a conversation:** slice 1 **merged 2026-12-01** (AI teams open with interest; ask for more, best
   offer, "not available" remembered for 60 days). Next: you calling AI teams (slice 2); three-team and salary offers.
7. **Players as people:** parts 1-4 merged (part 4: answering trade requests, holdouts, suspensions); parts 5-7 next.
8. ~~Missing awards~~ merged.
9. ~~Split `gui/app.js`~~ merged.

**Engine (Stage 2) fix order:** star lines with habit drift (**merged 2026-12-01**: made-up players take one real player's quirks; more star seasons, free throws hold) -> made-up big men's draft profiles (offensive rebounds still slide) -> squeezed league and blowouts -> injury
count -> MVP vote -> later-season minutes -> memory.

## 4. Ideas raised but not yet decided

From the game-engagement chat (Nov 30); you didn't answer these yet:
- One reputation, three audiences: owners (how fast you're rehired), other GMs (who calls you first), agents and players
  (free-agent interest). Partly folded into the owner design.
- People ask for things: the coach wants a backup big, your star wants a shooter, the owner wants his favourite kept.
- The roads not taken: the record book also re-grades offers you turned down and players you passed on.
- GMs remember you: fleece one and he gets wary; deal fairly and he calls you first.
- Reporters as characters: one loves picks, one loves stars; one reports talks early (some rumours fall through).
- Expansion: Seattle and Las Vegas around year four, with an expansion draft (large).
- Chasing history: real all-time marks, so passing a legend's career points is a moment.
- A franchise timeline picture: your win curve with every move pinned on it, to share.
- Scenario starts ("keep Giannis", "rebuild by 2030") and a difficulty picker on the start screen (the engine already
  has easy/normal/hard; the screen never asks).

Older GUI items still open (board): group Four Factors with the radars; animate an option's effect on the payroll chart;
offseason stops in one spot; darker board background; injury-adjusted ratings; one rating scale on screen (lowest
priority); falling-prospect draft board; shared table system; playoff stats table.

## 5. Decided against or later

- Not now: you choosing what young players work on; watching a single game; All-Star break; ticket and revenue
  management; real owner names.
- Retired: the text version of the game.
- Cleanup later: Assistant GM phone leftovers, the old free-floating board layout, the one-choice Glass setting,
  unused mock-up pages.

## 6. Known problems not yet assigned

two-point % a bit high in today's
engine; turnovers creep up by season four; camp deals and sign-and-trades give no departure reason; both engines rate Oklahoma City 2-3 points too strong;
Stage 2 needs its own win forecast (the owner plan depends on it); fewer blowouts than real in Stage 2; no tests for
the trade impact, Home storylines and player outlook code; backup centers rated 77-80 on screen whom coaches and the
market treat as backups (they sign minimum camp deals: Jonathan Isaac, Day'Ron Sharpe, Goga Bitadze), a displayed-rating
question; the extension check treats the second apron as a hard cap in every future season (it blocked Dylan Harper's
rookie extension in a test run).

## 7. Done recently (Nov 25-Dec 1)

Dec 1 overnight: free-agent and extension prices (rounds 2-4); cap-room planning; players as people part 3 (talking to
your players, promises); Hall of Fame, send-offs and arena banners; overtime box lines, lottery screen, opening-roster
polish, contract options checked (nothing broken); owner, job and reputation (Stage 2); trade talks slice 1; the final
Basketball Index capture.

Dec 1: `app.js` split into page files (Codex's UI edits kept); Coach of the Year, All-Defense, All-Rookie; record
book; trade report cards and re-drafts; players as people parts 1-2; even rating steps; star stat lines.


Contract talks (June window and the open market); Stage 2 readiness and defense balance; coach rotations (each coach's
own bench depth, stars swing more night to night); later-season speed in three batches plus retired players out of the
live league; stars' free-agent price (part 1); Miami's 2027 pick protection fix; champions keep their core; trade price
floors and trade forecasts; UI polish pass (full pages, Home as progress, welcome, sound); 3-2-1 lottery; per-season
playoff stats; shooting splits follow ratings; AI trades that make sense; ten-season hands-off run and findings.
