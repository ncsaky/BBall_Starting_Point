# PALATE-YOUR-TEAM

Progress: 7/7 - built, checked in the running game, committed and merged (user's request, Dec 23), ahead of `day-all-2.patch`

**Ask:** "I also want the established Your Team section in the game now too." The page the user chose in Palate (`.palate/DESIGN-BRIEF.md`, section 3; picture `.palate/design-your-team.html`): the five starters as cards, the bench under them as one table (Guards, Wings, Bigs), every ticked box a sortable column.

**How it is built**
- `team-floor.js` draws your own team; `home-depth.js` still decides everything (minutes, plans, fit, contracts, roster moves) and hands its own pieces over in `floorKit`, so both always say the same thing. Another team's page, and a page without `team-floor.js`, get the earlier chart.
- `team-floor.css` is one cascade layer of important rules, so the older sheets cannot reach the page. Transform, opacity and clip-path are left alone: those move.
- The hooks other files use are kept: `data-depth-id`, `.depth-line[data-depth-show]`, `.depth-starters`, `.depth-groups`, `.depth-body`, `data-team-rotation`.
- The five cards share their rows (subgrid), so a fact stands at the same height on each.
- The blue glass behind Home fades out while this screen is in view (`data-team-floor`).

**What moved** (nothing was taken off the page)
- Two-way players and your own free agents are rows in the table, not fold-outs. Two-way games are under Minutes, pay under Contracts.
- A waiting decision has its own column, and a full-width row on a card.
- The option year is in the tip on +PO / +TO.
- The fit colour key shows once a player's fit icons are clicked.
- Why a player is out stands in his minutes cell; a Status column appears only when somebody else has news.
- The playstyle strip is at the end of the scroll.

**Tests:** `tests/team_floor.test.cjs`. Checked at 1168x760, 1280x720, 1440x900 and 1668x900 with four teams.
