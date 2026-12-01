# Where we are (one page)

_Written 2026-11-30 by Claude Code from the board, git and the planning chats. The board (`BOARD.md`) still holds the
full detail; this page is the short version to come back to. Update it when a chat finishes or a decision is made._

**TL;DR**
- Four chats are working: free-agent prices, team fit, cap-room planning (all from the "game engagement" chat), and
  ratings + star stat lines (the "project priorities" chat).
- Six things wait on you (below). The biggest: Stage 2 playtest, the go-ahead on owner/job, and what to do with
  three finished fixes that were never merged.
- The agreed "up next" list still has 7 of 9 items unbuilt. Nothing from it is forgotten; it is all listed here.

## 1. Working right now

| What | Chat | State |
|---|---|---|
| Free-agent and extension prices (stars at ~$16M; Haliburton's extension; Ja Morant signing for $3.8M) | "Fix stars signing cheap in free agency" (started by "Game engagement") | Part 1 merged. Round 3 reviewed 2026-11-30: the "last call" works (Morant re-signs for $30M+ in the replay; 16 of 19 eligible stars extend), but its run takes 5 to 15 times longer from mid-April to the end of June, so it was sent back for a round 4: find and remove that cost, and make the last call weigh the user's own offers. Then full suite and merge |
| Team fit that reads basketball, not just age | "Team fit that reads basketball..." | 8 commits on its branch: projected windows, franchise icons stay, skill needs. Not merged |
| AI teams plan cap room ahead for a free-agent target | "AI GMs plan cap room ahead..." | 1 commit on its branch, idle, waiting for review. Fixes mid-level free agents all bunching near $15M |
| Ratings: the AI's hidden rating scale had uneven steps | "Project priorities discussion" | **Merged** (2026-11-30). Ratings on screen never bunched; the hidden number the AI reads did, and its steps are now even. Both scorecards identical |
| Star stat lines: too few 25-point scorers, no 10-rebound or 8-assist seasons by year ten | "Project priorities discussion" | Fix for today's engine built and checked **Merged** (2026-11-30). Season one: 25+ scorers 6 to 9, 20+ scorers 24 to 35 (real 13 and 38); the team forecast now shares shots the same way. **Stage 2 does not have this fault** (one live season: 10 and 40). Later seasons thinning out is a separate cause, not fixed |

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
4. **Codex's UI playtest work is sitting unsaved.** 18 files changed in Codex's worktree since Nov 27
   (`~/.codex/worktrees/1532`, branch `codex/ui-playtest-annotations`), never committed. It blocks splitting `app.js`
   and the extension-page fix. Finish it in Codex, or ask Claude to review and merge it. The ratings-scale onboarding
   design from Codex has also been "in review" since Nov 27.
5. **Basketball Index subscription renews Dec 16** ($5/month). Cancel or keep.
6. **Players as people: slices 1 and 2 built, on their branch, not merged** (`claude/practical-bouman-1acf7e`).
   Your players' moods now show (roster dot, player page, Locker room to-do row, news), with an off switch in Settings.
   Merge them, and say go for slice 3 (talking to them and making promises).
7. **After Azure hours reset on Dec 1:** Claude recommends a ten-season Stage 2 run on two seeds, with the star
   stat-line table, before more tuning. Today's ten-season findings came from one seed on the engine you're retiring.

## 3. Up next (agreed 2026-11-29, in this order)

1. **Money bugs:** in progress (section 1).
2. **Later-season slowdown:** done: season-ten months and offseasons much faster, quick 4-minute test run.
3. **Owner, your job and reputation.** Designed, waiting for your go-ahead (section 2). Includes Executive of the Year,
   general managers as named people with habits, composure under the hot seat, an off switch.
4. **A game that remembers.** Record book (champions, awards, franchise records, your résumé), yearly trade re-grades,
   re-drafts after three years, reporters grading trades in the news, send-offs for retiring greats, Hall of Fame,
   championship banners in the arena background.
5. **After-sim recap.** A short slideshow after each sim step; stop the sim when a player on your chosen list gets
   hurt; trade offers show live during the sim (no automatic stop).
6. **Trade talks as a conversation.** An AI team opens with interest ("we want a guard this age and level; would you
   move A, B or C?") and the deal forms over a few exchanges. Claude's additions: you can call them too, "not
   available" is remembered, and "just send your best offer" skips ahead.
7. **Players as people.** Your players ask out, complain about roles, react to broken promises. Morale works through
   re-signing, trade demands and free-agent interest, never ratings. Slices 1 and 2 of 7 merged 2026-12-01
   (moods you can see; talking to players and promises are next).
8. **Missing awards:** Coach of the Year, All-Defense, All-Rookie. Merged 2026-12-01.
9. **Split `gui/app.js` into page files.** Merged 2026-11-30, with Codex's UI playtest edits reviewed and kept.

**Engine fix order from the ten-season run** (agreed 2026-11-29): speed (done) -> rating steps (in progress) -> star
stat lines (in progress) -> free-agent prices (in progress) -> then players used per game, the MVP vote going to faded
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

## 7. Done recently (Nov 25-30)

Contract talks (June window and the open market); Stage 2 readiness and defense balance; coach rotations (each coach's
own bench depth, stars swing more night to night); later-season speed in three batches plus retired players out of the
live league; stars' free-agent price (part 1); Miami's 2027 pick protection fix; champions keep their core; trade price
floors and trade forecasts; UI polish pass (full pages, Home as progress, welcome, sound); 3-2-1 lottery; per-season
playoff stats; shooting splits follow ratings; AI trades that make sense; ten-season hands-off run and findings.
