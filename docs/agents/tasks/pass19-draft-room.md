# Pass 19: a draft night that talks to you

Progress: 0/4 - not started

**The user (Dec 23):** "next would be making the draft itself more engaging during it, like having the scout chime in and say things or consistently presenting the buttons to trade up or trade down and see what those bring."

## 1. Trade up and Trade down, always there
- Two buttons in one fixed place on the draft screen, from the first pick to the last, also when it is not your turn. They never move or vanish. When one cannot work, it is grey and says why ("No later picks to move down to").
- Pressing one shows what it would really bring: up to three offers other teams would accept, found by the game's own trade code, with what you give, what you get and who is likely to be gone by then. One more press to take it.
- Trade up: choose how far, or name a player ("Get ahead of Utah"). Trade down: keep a player in range, or take the best return.
- The clock waits while you look. An answer within about three seconds, or a visible sign that calls are being made.
- Pass 10 already prices offers when you are on the clock. Use that code everywhere; no second set of prices.

## 2. Your scout speaks up
- One line at a time from your scouting lead, with name and face, in one fixed place. He speaks when something happens, not every pick:
  - someone you rank high is still there ("Your number 6 is still on the board at 14");
  - a run on a position you need;
  - a team just ahead of you needs what you want (from its roster, never from its planned pick);
  - you are on the clock: his choice, and one honest doubt;
  - he disagrees with your board, or a team reached.
- About one line for every three or four first-round picks, always one when you are on the clock, fewer in the second round. No filler, and no line repeated in one night.
- A better scouting lead notices more and is right more often. He never knows the truth: his lines come from the same uncertain numbers the user sees, plus the calls from Pass 8.6. Prove that no line reads hidden ability.
- Clicking a line opens the player or the trade it is about.
- A mute switch.

## 3. Small, same session
- During the playoffs, put the bracket first on Home's sideways bar: Playoffs, Today, Roster. Home still opens on Today. The user will decide the rest when playing it.

## Check
- Play a whole draft by hand with a lottery pick, a late pick and no pick. Save short pictures of five moments.
- Same seed, hands off: computer teams' picks and trades must not change.
- Read out all the lines of three drafts in a row. Would you mute him? Cut until the answer is no.

**Stop after a first version of 1 and 2** and send pictures and the full list of lines from one draft.

## Setup and limits (same for every pass today)

- **The user is playing the combined version** in `.claude/worktrees/pass81-coach` on port 8826. Do not edit that folder, its saves or its server. Its screen files are served live, so any change there reaches the user mid-game.
- Work in your own new worktree cut from `0b265cc1`, with `.claude/worktrees/pass81-coach/output/night-all-3.patch` applied first. Save your own work as a patch against that starting point.
- The laptop is shared with the user's game: one Python process at a time, lower priority, and start a long one only when no other test or season run is going (`ps`), with memory above 50% free and disk above 5 GB. Stop at 3.5 GB of disk. No Azure starts (over budget).
- No commit, upload or merge. Never open the user's saves; use small new careers or copies.
- Plain everyday words on screen, little text. Say what changed in the results if outcomes change.
