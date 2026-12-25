# PASS16-CAP-CONSEQUENCES: what this move will stop you doing (overnight, Dec 23)

Progress: 0/4 - not started

Owner: Claude Code (Sonnet, the playoffs session). Coordinator reviews. Builds on `pass15-surprises.patch`.

## Why

Release plan step 4: "Explain tax, payouts, apron restrictions and hard caps through the actual in-game consequences." The
Payroll window already does (Keep and Limits). The two places where the decision is made do not: **signing a player** and
**the Trade Room**. A GM signs with the mid-level exception, is hard capped for the year, and finds out in February.

## What you see

**Only when this move changes something,** one short block next to the button that commits:

1. **A new limit, with its real size:** "Hard cap at the first apron until June 30. $6.2M left under it after this."
2. **What you lose by it,** only things the rules really take away and only ones you still have: "You can no longer: take back
   more salary than you send, use the mid-level exception, sign a bought-out player who earned over $X." At most three, most
   relevant first, the rest behind the hover that exists.
3. **Money:** "Tax bill $18M, up from $4M." When it moves you over the line: "You also give up about $X that teams under the
   tax share." Only if the engine really pays that share to you; find it in the code and use its number.
4. Nothing at all when the move changes no limit and no tax. Silence means safe.

This is a warning, never a block (`choices-not-blocks`), and no extra click. A move that is already illegal keeps today's message.

## Rules

- **Every sentence comes from the function that enforces it.** Reuse what `keep_both.py`, `payroll_room.py` and `cap_ledger.py`
  already work out on a trial copy; do not write a second version of the rules. If a rule is not enforced in this game, do not
  mention it.
- Key test: for each kind (mid-level, sign-and-trade received, bought-out signing, taking back more salary, crossing each apron),
  make the move for real through the game's own writer, then try each thing the block said you can no longer do and check that it
  is refused, and that a thing it did not name still works.
- No new request while a trade is being edited (it must stay quick); show it with the check that already runs.
- Same words as the Limits tab. Plain language: the first time, say "first apron" with its amount. `ui-less-text`.

## Boundaries

No rule changes, no price changes, no new page. Focused and browser tests. One Python process at a time, at least 4.5 GB free
disk, no servers until the coordinator says so. No commit. Save `output/pass16-cap.patch`. Report in under 200 words: what is
shown where, what the key test found (above all any rule the screens promised that the game does not enforce), then stop.
