# TALK-REPLY-SPEED: replies in trade talks are fast

Progress: 7/7 - done, ready for review

Owner: Claude (side session), branch `claude/recursing-bardeen-788584`. Committed on the branch; not pushed or merged
(the coordinator merges).

**TL;DR**
- A reply in a trade talk (make an offer, counter, "anything else?", best offer, ask for more, calling a team) used to
  take 2 to 4 seconds of work on the late 2028 save, and about 6 seconds on a busy laptop. Now it takes 0.5 to 2
  seconds. The answers are exactly the same: every reply and the saved game match the old code, step for step.
- The league was being rebuilt from the save **twice per reply** (once to answer, once to draw the inbox), and again
  on the next reply. A reply now builds it at most once and the next reply reuses it.
- One judgement call, easy to undo: a reply no longer makes a "previous save" backup first. That backup copied the
  whole save (about 0.8 seconds on this save, five seconds by season ten). An accepted trade still makes one.

## What was slow

I timed one reply on a copy of the user's October 2028 save (Washington), in the same process the game server uses,
with stopwatch wrappers and processor seconds (the profiler is not used for timing).

Where a typical reply spent its 3.8 seconds ("send your best offer"), before:

| Step | Seconds |
|---|---|
| Build the league from the save so the team can answer | 0.55 |
| The team working out its offer (the real basketball work) | 1.26 |
| Write the save (of which 0.77 is the safety backup copy) | 1.12 |
| Build the league **again** from the save to draw the inbox | 0.76 |
| Everything else | about 0.1 |

A reply that needs no thinking from the team ("ask for more", a counter) cost 1.6 to 2.7 seconds, nearly all of it the
two league builds and the save write.

Why the league was rebuilt every time:
- **The talk replies never used the read cache** (`dashboard_read_context`). They load the save and build the league
  fresh. That cache is keyed by the save file's stamp, and every reply writes the save, so even a cache hit would be
  gone by the next reply.
- **The inbox was built from a second, fresh rebuild.** `user_trade_offers_payload` was handed the saved game but
  not the league, so it loaded the save again and built the league again (`active_canonical`), after the write.
- **Nothing carried the league from one reply to the next.**

## What changed

1. **One league per reply** (`app_actions.py`). The league that answered also draws the inbox
   (`prepared_active`). The league does not read what a reply changes (the talk itself and the office's memory of you:
   `user_trade_offers` and the `trade_market` ledger, never its negotiations, shopping or stats), so it is still the
   right league afterwards.
2. **The league is kept for the next reply** (`talk_league`, `write_talk_save`). It is kept under the save's own
   snapshot id, which every write replaces, so anything else that saves the game (a sim, a signing, a restore) means
   the next reply builds a fresh one. The first reply of a talk also takes the league the screens already built (the
   read cache) when it is for exactly this save. An accepted trade changes the league, so it builds its own and keeps
   nothing. Memory: a second held league costs about 50 MB (most of it is shared with the first).
3. **No restore point for chatter** (`save.write_save(..., restore_point=False)`). The write is the same; only the
   "previous save" copy and the rotating checkpoint are skipped, for replies in talks and calls. An accepted trade
   still takes one. This also means the "previous save" you can recover is the one from before your last real move
   instead of the one from before your last chat message. To undo this, pass the default again in
   `write_talk_save` (one line).

Not changed: the AI's own search for its offer (0.5 to 0.9 seconds for a best offer or an "anything else"), accepting
a trade (3.4 seconds; it applies the trade and builds a fresh league), and every rule of trade talks.

## Timings, before and after

Copy of the 2028 save, warm server, processor seconds (wall-clock times were within 0.2 seconds of these), same
script of replies on the old and new code:

| Reply | Before | After |
|---|---|---|
| Call a team about a player | 2.95 | 1.28 |
| Make an offer (cheap player) | 2.93 | 0.66 |
| Make an offer (two players) | 2.65 | 0.58 |
| Send your best offer | 3.96 | 1.62 |
| Buy talk: send your best offer | 3.66 / 3.83 | 2.07 / 1.96 |
| "Anything else?" | 3.39 | 1.26 |
| Ask for more (ends the talk) | 2.15 | 0.55 |
| "Not available" for the whole league | 3.11 | 1.20 |
| Accept the trade | 3.92 | 3.42 |

What is left in a reply: reading the save back (0.2), writing it (0.3), and the team's own thinking.

**Over HTTP, on a running server** (my own copy on port 8851, the laptop at load 9 to 11 from other sessions, the
same calls the page makes, wall-clock seconds, warm server):

| Reply | Before | After |
|---|---|---|
| Call a team about Josh Giddey | 2.5 to 2.6 | 0.4 to 0.7 |
| Send your best offer | 3.9 to 4.2 | 1.3 |
| Ask for more | 1.7 to 1.8 | 0.55 |

The very first reply right after a server start is different. The start-up warm-up thread holds the save's lock
while it prepares the home screen, and the reply's write waits for it: 5.8 to 6.8 seconds on the new code, 8.2 on the
old code (same cold-start script), and only a lucky old-code run got through in 2.5 because the warm-up had already
finished. That wait is in both versions, is not a regression, and is gone after the first few seconds. It is the
start-up warm-up's to fix (it need not hold the lock for a read).

## Identical answers

- The same scripted talks (calls, offers, best offers, "anything else", asking for more, league-wide "not available",
  an accepted trade; 13 steps) ran on the old code (HEAD) and the new code. For every step, the reply and the saved
  game are identical (compared by a hash of each, ignoring only the snapshot ids every write replaces).
- No random stream moves: replies are seeded from the offer, and none of that was touched.
- `tests/test_talk_reply_speed.py` (8 tests, a real new league) keeps it that way:
  - the replies and the saved game match a run where the league is built fresh for every reply and the inbox is
    built again from the saved game;
  - the inbox in a reply equals a fresh read of the saved game;
  - the kept league equals the league a fresh build from the saved game gives, key by key (only cache entries,
    whose names start with an underscore, may differ);
  - the league is built once for a run of replies, and again after anything else writes the save; the read cache
    serves the first reply when the screens already built the league;
  - a reply leaves no restore point and an accepted trade does; an accepted trade keeps no league;
  - `write_save` keeps its restore point unless told not to.

## Tests run

- New module `tests/test_talk_reply_speed.py`: 8 tests pass (about 35 seconds).
- Trade-talk and neighbouring modules: 214 tests in 12 modules pass (`test_trade_talks`, `test_trade_talks_2`,
  `test_talks_you_call`, `test_talks_callback`, `test_talks_limit_note`, `test_trade_anything_else`,
  `test_anything_else_everywhere`, `test_trade_final_offer`, `test_trade_market`, `test_trade_counters`,
  `test_save_persistence`, and the new one), plus `test_trade_offer_duplicates`, `test_trade_payloads` and
  `test_trade_salary_application` (27 tests; one skips because git-ignored audit fixtures are missing in a worktree).
- Browser tests: all 117 `tests/*.test.cjs` files pass (no page code changed).
- **The full suite has not been run** (it runs on GitHub before the merge). The quick suite was skipped on purpose.

## Files

`src/nba_gm_data/app_actions.py` (`talk_league`, `write_talk_save`, `drop_talk_league`; `trade_talk_action` and
`trade_call_action` use them), `src/nba_gm_data/save.py` (`write_save` takes `restore_point`),
`tests/test_talk_reply_speed.py`.

## Follow-ups (not done here)

- The safety backup runs on every save write, not just talks: about 0.8 seconds on this save and five seconds by season
  ten (350 MB history). Any write could take it off the reply: copy the files cheaply (a copy-on-write clone) and
  compress in the background. It is the biggest remaining cost of every other action.
- The first reply right after a server start waits for the start-up warm-up, which holds the save's lock while it
  prepares the home screen (5 to 8 seconds, same as before). The warm-up's `dashboard_snapshot` could skip the lock.
- Accepting a trade (3.4 seconds) builds a fresh league and reads the whole inbox again.
