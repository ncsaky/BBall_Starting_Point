# Team page everywhere

Progress: 5/5 - done, waiting for review

**Summary.** Click a team's logo or name almost anywhere and its team page opens (the pop-up from Today's standings).
One helper, `teamPageAttr(abbrev)` (app-helpers.js), puts `data-team-page="BOS"` on a logo or name; one capture-phase
click handler in `team-page.js` opens `TeamPage.open(abbrev)`. It runs before a row's own click handler and stops it, so
a logo inside a standings row opens the team while the rest of the row keeps its action. A real button nested inside a
marked element keeps its own action. Enter/Space work too. Your own team opens its team page like any other (it works
for yours: no "With you" line, wants show without fit lists); Home's Today view is one click away anyway.

**Look.** Pointer cursor; a logo lifts 10% and brightens on hover; a name underlines on hover. No button chrome.

**Wired:** full Standings page (logo only; the row still switches the viewed team), the standings pop-up (logo only),
schedule week strip (opponent logo on days without a box score) and previous games (logo and name), the scores bar
(logo and abbreviation; the rest still opens the box score), League Wire (logos, "receives" names, ticker logos),
free-agency Signing Wire (signing team), best-bid logo in the market, draft order and draft logos, offseason league
table team, playoff bracket and play-in team rows, player card banner badge (one attribute, nothing else touched),
player career team logos, Trade Finder header (the "Get from / Shop to" team), Trade Builder single-team header,
Record book team cells and franchise heading, Executives team cells, the Trade block "Other teams" tab (team name in
the count line) and a "Team page" button in the Trade wants pop-up for any team but yours.

**Left alone on purpose:** partner picker logo in Trade Builder (opens that team's roster list: keep), trade
workspace tabs and the trade tiles (selectors), the Franchise strip and banners in the Record book (selectors), the
filter and picker chips, pick glyphs (they are a pick, not a team), box-score sheet headings and trade-talks /
trade-market files (another session is editing them tonight), and the startup team wheel.

**Layers.** From a player card: the page opens on top; Close returns to the card and its Back still works. From a
team page: a team in its own standings swaps the page in place. From a pop-up (Trade wants / block, standings,
record book): the pop-up hides underneath (`body.team-page-over`) and comes back when the page closes; Escape closes the
page first. Also fixed: the team page was 100 behind the left sidebar (z-index 1000 vs 1100), cutting off its left edge;
now 1200.

**Tests.** `tests/team_page_everywhere.test.cjs` (helper, click handler, wiring list); all browser tests pass.
Screenshots: output/ui-workbench/team-page-everywhere/shots (copies in the shared notes folder).
