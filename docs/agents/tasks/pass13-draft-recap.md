# Pass 13: your draft class, that night and a year later

Progress: 0/3 - not started

Owner: the coaching session, after the Pass 8.7 fixes. Release plan, step 3 (draft and scouting). Today draft night simply ends: nothing
sums up your class, and nothing ever looks back at it. The scouting lead's February calls are missing from the board too.

First apply the playoffs session's draft patches in a clean checkout of `0b265cc1` to see the board you build on:
`.claude/worktrees/eloquent-cohen-7fc361/output/pass9-final.patch`, `pass91-only`, `pass10-final`, `pass101-only`, `pass11-final`, in order,
then your own 8.3 to 8.7. If two patches collide in one file, resolve it, and write down which lines: this also rehearses the merge.
Read their worktree, never write in it.

## Step A: look, a short plan here, then build

1. **On the board:** a small mark on a prospect your lead called in February, with the words you already use on the card.
2. **When your last pick is in:** your class, where the draft page already shows results. One row a pick: number, player, the league's
   rank that night, your scouts' rank, and what was traded for the pick, if anything. One line on the pick with the
   biggest gap between the two ranks, in either direction ("Your scouts had him 14 places higher than the league"). No grade, no
   "steal" or "reach", no hidden potential: nobody knows yet.
3. **A year later:** on draft day, last year's class in the same table: games, points, rebounds, assists, overall then and now,
   and who was taken in the five picks after each of yours. This is the look-back that makes scouting worth caring about.
   Past classes stay reachable from there. If a player was traded away, say where he is.

Rules: never send a hidden rating or true potential to the browser (Pass 10 closed that leak; keep its tests passing). Use what the
save already stores. If the ranks of that night are not stored, store only those for your own picks and the five after each. No new
page. `docs/UI_STYLE_GUIDE.md`, `ui-less-text`.

Overnight rules as before: copies only, one small server, focused and browser tests, no commit. Save
`output/pass13-final.patch` and a note of which patches it sits on. Report in under 250 words, then stop.
