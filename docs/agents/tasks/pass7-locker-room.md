# PASS7-LOCKER-ROOM · The locker room (Pass 7, Dec 17)

Progress: 9/9 - round 3 done, waiting for review (see pass7-round3-findings.md and pass7-contract-audit.md)

Owner: Claude Code (Sonnet, worktree `.claude/worktrees/pass7-locker-room`, branch `claude/pass7-locker-room`).
Preview server: port 8821 (config name `pass7`), saves in `output/pass7/saves/` (copies only; the live saves are never opened).
Not merged, not pushed. Review first.

## Objective (user, Dec 17)
Make the people on the team matter: fix saturated morale (P1), make trades read by the people who stay (P2), richer
unhappy-player conversations (P3), shown through existing screens (P4). No change to possession simulation, ratings,
development or the minutes slider's morale preview.

## Boundaries
- Don't touch: sim engines, ratings, growth. Don't remove the slider's role forecast (`player_people.role_forecast`).
- Everything here is morale / conversation / memory. No rating or game result reads any of it.
- Never modify live saves; scenario copies only.

## Design (what I decided; short)
1. **Why it was pinned:** each player's stored mood ("overall") and each team's three numbers are running tallies of results
   with no fade, so any winning team climbs to 100 and stays. Fix: a small fade per game toward neutral (players 2% a game,
   teams 3.5%), a soft curve at the top of the shown mood (no hard clip), and the shown team numbers read the people
   (minutes-weighted mood and belief; chemistry from time together, friendships and feuds) blended with the stored results.
   Old saves get a one-time settle (half of the distance to neutral) so a pinned dynasty reads sensibly at once.
2. **A memory per player** (`locker_room.py`): short dated entries ("Cason Wallace was traded", "he was traded three months after
   signing") with a mood part and a belief part that fade over weeks, and a slower "trust in the front office" part. They
   explain themselves in plain words, so they show in the player's page line, in his conversation, and in the inbox.
3. **A trade is read by everyone who stays**: long-time cornerstone, close friend, flipped after a fresh deal, granted request,
   disruptive player, respected veteran moved to win now, fringe player (no reaction). Context lowers or removes the sting
   (asked out, team got clearly better); personality scales it; caps keep one trade from starting a revolt.
4. **Conversations**: the same room, more answers that fit the player: be honest about the rotation, offer a look (tracked,
   lighter promise), talk about a different role, explain his contribution, "what else is bothering you", suggest a move
   that suits both, hold the line firmly, or come back later (tracked date; postponing is not ignoring). Each player answers in
   his own words; the answer's result is deterministic from personality, age, priorities, what he is owed, and what you have
   already told him (the game remembers earlier answers: the same line twice lands worse).
5. **Grievance talks**: a player who is content but carries a real grievance (the trade of his friend) can be talked to: explain,
   acknowledge, or let it go. Not forced; shown on his page, once in the inbox after your own trade.

## Plan (M = 9)
1. Read, design (done)
2. locker_room.py: ledger, soft scale, team view, settle
3. Wire: per-game fade, mood score, trade reading, friend context, monthly upkeep
4. Conversations: answers, reactions, voice lines, revisit, grievance talks
5. UI: talk window, player page line, inbox item
6. Tests (focused) and browser tests
7. Scenario runs on Washington copies (ten scenarios)
8. Preview server with named test copies; play it in the browser
9. Report

## Resume state
- Dec 17: worktree created; Washington copy `output/pass7/saves/p7_was_base.json` (Dec 7 2034, 18-4, everything at 100).


## Resume state (Dec 17, late)
Done: fade and soft curve (locker_room.py, save.py), memory ledger, trade reactions (trade_morale.py, player_friends.py),
conversation layer (player_voice.py, player_talk_ways.py, player_talks.py), card note and talk button, talk window,
tests (test_locker_room.py, test_player_talks.py additions, two updated expectations in test_player_people.py).
Research scripts: scripts/research/pass7_locker.py (forced-trade scenarios), pass7_talks.py (two personalities, every answer),
pass7_hands_off.py + pass7_teams.py (old code vs new, 60 days), pass7_promises.py, pass7_showcase.py (the preview's saves).
Results are in output/pass7/experiments and output/pass7/hands_off (git-ignored).
Preview: port 8821, config name pass7 (added to the MAIN checkout's .claude/launch.json, not committed), saves in output/pass7/saves, the p7_SHOW_* saves.
Left: read the quick-suite result, restart the preview, write the report. Not committed, not merged, not pushed.
Unrelated finding: trade_morale's minutes projection can show a starter losing about 8 minutes when an unrelated reserve leaves
(Kessler 30 -> 22 in the Wallace-Rhodes scenario), which costs him up to 13 mood points on the trade day. Pre-existing; not touched.


## Follow-up Dec 17 (after review feedback)
Kessler forecast fixed at its cause (trade_morale healthy_view/intended_rotation), talk limits tightened, losing-team and missed-look checks run. Details and decisions: pass7-followup-findings.md. Checkpoint commit 59bb315c holds the pre-follow-up work; the follow-up is uncommitted.
