# Where we are (one page)

_Written 2026-11-30 by Claude Code from the board, git and the planning chats. The board (`BOARD.md`) still holds the
full detail; this page is the short version to come back to. Update it when a chat finishes or a decision is made._

**TL;DR** (updated 2026-12-01, late Nov 30 evening)
- Five things merged tonight: the `app.js` split (with Codex's UI edits kept), the missing awards, the record book,
  trade report cards and re-drafts, and the first two parts of players as people.
- Three finished pieces wait for review and merge: free-agent prices (rounds 2-4), cap-room planning, team fit.
- Waiting on you: team fit's go-ahead, players-as-people part 3, owner/job go-ahead, Stage 2 playtest.

## 1. Working right now

| What | State |
|---|---|
| Free-agent and extension prices (stars at ~$16M; Haliburton's extension; Ja Morant at $3.8M) | Part 1 merged. Rounds 2-4 **in review**: starters priced by the contract model, one extension price (market value less 5%), teams keep their open offers, and a last call on the market's final day gives every unsigned regular the best real offer. The slowdown the review flagged was other jobs on the laptop, not the code (on Azure: 1,816 s against main's 1,820 s) |
| AI teams plan cap room ahead for a free-agent target | Done, **in review**. Fixes mid-level free agents all bunching near $15M |
| Team fit that reads basketball, not just age | 10 commits on its branch; importance tiers revised after your review, design written. **Waiting for your go-ahead** |
| Ratings: even steps on the AI's hidden rating scale | **Merged** 2026-11-30 |
| Star stat lines (today's engine) | **Merged** 2026-11-30. Season one: 25+ point scorers 6 to 9, 20+ scorers 24 to 35 (real 13 and 38). Stage 2 never had this fault. Later seasons thinning out is a separate cause, not fixed |

## 2. Waiting on you

1. **Stage 2 playtest.** Stage 2 is merged but off. Play it (`game-stage2` launch entry, port 8768); one line makes it the
   default. You said going forward you only care about Stage 2.
2. **Owner, job and reputation: go-ahead to build.** Design is done and your answers are in it
   (`tasks/owner-job-reputation-design.md`). First step is a proof script: hand your team to the AI, sim, then move you
   to another team.
3. **Three finished fixes that were never merged** (saved, still fit today's code, need a fresh test run):
   - Camp invites and two-way deals: a player with a real market turns down a camp deal; "most you can pay" never shows
     a salary no rule allows; AI teams fill empty two-way spots. (Nov 27; `output/parked-work-2026-11-30/fa-rule-gaps.patch`)
   - Speed: extension offers about 3x faster, day-by-day free agency about 3x faster, same results. Some of this may now
     overlap the later speed work. (Nov 27; `output/parked-work-2026-11-30/month-speed-3.patch`)
   - Speed: faster copying of league data, 0.5-3 s a month, same results. (Nov 30; branch
     `claude/infallible-kowalevski-9641a3`, committed)
4. ~~Codex's UI playtest work~~ reviewed, kept and merged with the `app.js` split (2026-11-30). The ratings-scale
   onboarding design from Codex is still "in review" since Nov 27.
5. **Basketball Index subscription renews Dec 16** ($5/month). Cancel or keep.
6. **Players as people, part 3.** Parts 1 and 2 of 7 are merged: your players' moods show (roster dot, player page,
   Locker room to-do row, news), with an off switch in Settings. Say go for part 3 (talking to them and making promises).
7. **Team fit: go-ahead.** The importance tiers were revised after your review; the design of how they fit the game is
   written and waiting for you.
8. **Ten-season Stage 2 run on two seeds: done (Dec 1).** Findings in `tasks/ten-season-s2.md`. Stage 2 fixes season one (11-12 players at 25+ points, real 13; home teams win 56%, real 55%; scoring flat for ten years). Still to fix: star lines thin out from season three, no truly bad teams and too few blowouts, the MVP vote, about 40% more injuries (not traced), memory growth. Your call: the Stage 2 fix order.

## 3. Up next (agreed 2026-11-29, in this order)

1. **Money bugs:** in progress (section 1).
2. **Later-season slowdown:** done: season-ten months and offseasons much faster, quick 4-minute test run.
3. **Owner, your job and reputation.** Designed, waiting for your go-ahead (section 2). Includes Executive of the Year,
   general managers as named people with habits, composure under the hot seat, an off switch.
4. **A game that remembers.** Record book and trade report cards (reporter grades, yearly re-grades, re-drafts after
   three seasons) **merged 2026-12-01**. Still to build: send-offs for retiring greats, Hall of Fame, championship
   banners in the arena background. The full item: record book (champions, awards, franchise records, your résumé), yearly trade re-grades,
   re-drafts after three years, reporters grading trades in the news, send-offs for retiring greats, Hall of Fame,
   championship banners in the arena background.
5. **After-sim recap.** A short slideshow after each sim step; stop the sim when a player on your chosen list gets
   hurt; trade offers show live during the sim (no automatic stop). **Merged 2026-12-01** (Settings: recap on/off, stop when hurt:
   off, your starters or your own list).
6. **Trade talks as a conversation.** An AI team opens with interest ("we want a guard this age and level; would you
   move A, B or C?") and the deal forms over a few exchanges. Claude's additions: you can call them too, "not
   available" is remembered, and "just send your best offer" skips ahead.
7. **Players as people.** Your players ask out, complain about roles, react to broken promises. Morale works through
   re-signing, trade demands and free-agent interest, never ratings. Slices 1 and 2 of 7 merged 2026-12-01
   (moods you can see; talking to players and promises are next).
8. **Missing awards:** Coach of the Year, All-Defense, All-Rookie. Merged 2026-12-01.
9. **Split `gui/app.js` into page files.** Merged 2026-11-30, with Codex's UI playtest edits reviewed and kept.

**Engine fix order from the ten-season run** (agreed 2026-11-29): speed (done) -> rating steps (done) -> star
stat lines (done, today's engine) -> free-agent prices (in review) -> then players used per game, the MVP vote going to faded
veterans, season-one home advantage (home teams won 49.9%, real 55%), no truly bad AI teams, scoring creep.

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

Lottery screen sometimes skipped; flat growth projection for some young players; two-point % a bit high in today's
engine; turnovers creep up by season four; camp deals and sign-and-trades give no departure reason; AI never decides
player and team options; overtime box lines make every shot; both engines rate Oklahoma City 2-3 points too strong;
Stage 2 needs its own win forecast (the owner plan depends on it); fewer blowouts than real in Stage 2; no tests for
the trade impact, Home storylines and player outlook code; backup centers rated 77-80 on screen whom coaches and the
market treat as backups (they sign minimum camp deals: Jonathan Isaac, Day'Ron Sharpe, Goga Bitadze), a displayed-rating
question; the extension check treats the second apron as a hard cap in every future season (it blocked Dylan Harper's
rookie extension in a test run).

## 7. Done recently (Nov 25-Dec 1)

Dec 1: `app.js` split into page files (Codex's UI edits kept); Coach of the Year, All-Defense, All-Rookie; record
book; trade report cards and re-drafts; players as people parts 1-2; even rating steps; star stat lines.


Contract talks (June window and the open market); Stage 2 readiness and defense balance; coach rotations (each coach's
own bench depth, stars swing more night to night); later-season speed in three batches plus retired players out of the
live league; stars' free-agent price (part 1); Miami's 2027 pick protection fix; champions keep their core; trade price
floors and trade forecasts; UI polish pass (full pages, Home as progress, welcome, sound); 3-2-1 lottery; per-season
playoff stats; shooting splits follow ratings; AI trades that make sense; ten-season hands-off run and findings.
