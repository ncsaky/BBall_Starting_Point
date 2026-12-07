# Player card, contracts and comparing players (UI-CARD-1202)

Progress: 10/10 - all ten notes done and checked on screen; waiting for the coordinator's review

Owner: Claude (side session), branch `claude/bold-bose-4aee0a`, cut from `claude/merge-codex-ui`. Not merged; the
coordinator reviews and merges.

## TL;DR

All ten of the user's Dec 1 night notes are done, each in a commit on the branch. The biggest pieces are new:
the ratings page is four sub-pages, one shared "Compare players" window now serves every decision screen, and a
pending rookie or team option gets a first tab on the player card built like the contract talks. Every exception
and way of paying has one plain sentence that shows on hover or as one line. Screenshots are in
`output/ui-card-1202/` (git-ignored, so they stay on this machine; numbers match the notes below).

## What changed, note by note

**1. Ratings split across pages (high).** The Ratings tab now has four small pages: **Offense**, **Defense**,
**Physical** (with the coach's usage beside it) and **Tendencies**. The same range bars as before, but each page
has the whole width, so a bar is about 170 px long instead of about 60 px, and every label fits on one line. The page
you chose is remembered. Nothing was removed: all 64 skills, the physical families and the tendency families are
still there, and each tab's hover text names its layer (technique, physical, tendencies). Files:
`app-player-card.js` (`inputsProfilePage`), `player-page.css`. Shots: `01-ratings-*.jpg`.

**2. Compare players where decisions are made (high).** One window, `player-compare.js` and `player-compare.css`,
opened by any button with `data-compare-open="id,id"` or by `PlayerCompare.open([ids])`. Two or three players side by
side: overall, offense and defense; nine key skills; offensive and defensive role; minutes with the coach's rotation
spot; salary with how long it runs; age, yearly rating trend, growth runway, trade value and injury risk. The best
number in each row is marked in green where "best" is clear (not for salary or age). Opened with one player it
adds the closest teammate at his position; "Add a player" lists your roster; a third column can be removed. It
reads only what the player card already loads, so it shows the same numbers every other screen shows. Where it is:

- the **player card** (a Compare button under his bio, so it reaches re-signing, extensions, options, minutes);
- the **offseason decision rows** (Set The Roster: rookie options, rookie extensions; the June checklist: team
  options, your free agents, qualifying offers; the option decisions card);
- the **trade room** (a Compare button on the partner's side once two or more players are in the deal; works with
  players from other teams);
- **free agency**: the old free-agents-only comparison table is replaced by this one (with Asking and Offers rows).
Shots: `02-*.jpg`. I did not add buttons to the Minutes page itself: the player card is one click from every row
there and has the button.

**3. Contract exceptions explained (high).** `exception-help.js` holds one plain sentence for Bird rights, cap room,
the minimum, the room, full and taxpayer mid-levels, the bi-annual, the rookie scale, rookie and team options and the
trade salary-matching rule. They come from the engine's own rules (`cap_ledger.py`, `transactions.py`), not new
rules. Shown: in the free-agent signing page ("Paid with ..." now has a line saying what it allows; the "How you
pay" picker explains the way you chose or the best legal one; the list of ways that don't work has hover text), in
Contract talks (one line under "How you pay"), on the cap sheet (hover on each exception row), on the option tab,
and in the trade room (hover on the salary status says whether matching applies and, over the tax line, the exact
limit: 125% of what is sent plus $5M). The game has no trade exceptions, so none are shown.

**4. Tab bar width bug (mid).** The bar sized itself to the bold width of the chosen tab, so it shrank when the
chosen tab changed. Every tab now carries a hidden bold copy of its own label, so the width never depends on which
tab is chosen (`full-pages.css`, `card-pages.js`). Measured: 620 px on all five tabs.

**5. Player card header (mid).** Before: the three bars, the contract and the two roles were five loose pieces with
big gaps (`05-header-BEFORE.jpg`). After: the photo and bio on the left; on the right, three equal columns. The top
row is OVR, OFF and DEF as a big number over a bar; the row under it is Contract, Offensive role and Defensive role,
each under its own column (`05-header-AFTER.jpg`). Roles are cut off with an ellipsis only if they overflow.
Files: `player-page.css` (page layout only; the small floating card and the trade tiles use the old rules),
`app-player-card.js` (a class on each fact).

**6. Rookie option page (mid).** A player on your team with a pending rookie-scale or team option now has a first
tab ("Rookie option" or "Team option") built from the contract talks classes: **The read** (age, coach's minutes,
raise, bars for overall, offense, defense), **The decision** (deadline with days left, the option salary, four-year
payroll chart) and **Your move** (big Keep him / Decline buttons with what each does, a Compare button, the GM line).
Keep and Decline run the same decision as the Set The Roster table (including the confirmation on Decline), and the
page then says "Kept" or "Declined". New: `option-page.js`, `option-page.css`; hooks in `app-player-card.js`. Shots:
`06-*.jpg`. Checked on a copy of the Washington save (four pending rookie options).

**7. Agencies (mid).** Removed the letter badges (the "logos") and the little letter avatars on agent messages. The
agency is now a plain "Agency / name" row in the same style as "Relationship"; its style (such as "security") is the
hover text. Message bubbles have no avatar. File: `contract-talks.js` (the old `.ct-mono` CSS rules are now unused;
see the note on `contract-talks.css` below).

**8. Injury map and table (mid).** The table listed only the top eight body parts, so quads (and others) were on the
map but not in the table. It now lists every part the figure draws (16 rows, tight rows), sorted by games missed;
illness stays in a note. The long "from the same model..." paragraph is now the hover text on the summary line, so it
all fits. `app-player-card.js`, `player-page.css`. Shot: `08-health-table-matches-map.jpg`.

**9. Draft assets table (mid).** Removed from the Front Office Contracts page (still on the Draft tab). `card-pages.js`;
the layout test was updated to say so.

**10. Leverage meter headshot (low).** The headshot under the meter was the "stand-in" player on your roster, with no
label. Removed it (`contract-talks.js`: the `ct-mine` element and its data), and the interested-teams row only shows
when there are teams. **For the coordinator, to combine with Codex's unfinished `contract-talks.css`:** I changed
**no CSS in `contract-talks.css`** at all. My changes there are in `contract-talks.js` only (lines in `readMarkup`,
`routeField`, the new `routeHelp`, and `monogram` removed). If Codex's edit deletes or restyles `.ct-tug-under`,
`.ct-mine`, `.ct-mono`, `.ct-agency`, they are now unused or lightly used (`.ct-tug-under` still holds the teams row).

## Cache labels bumped in `gui/index.html`

`app-player-card.js`, `card-pages.js`, `full-pages.css`, `player-page.css`, `contract-talks.js`, `app-trades.js`,
`app-draft-offseason.js`, `app-free-agency.js`; new files: `player-compare.js/.css`, `option-page.js/.css`,
`exception-help.js/.css`.

## Checks

- On screen, port 8782 (`ui-card-1202` launch entry), copies of the Denver and Washington playtest saves (the user's
  port 8770 and saves untouched). Pages and screenshots via headless Chrome (`output/ui-card-1202/shot.mjs`, `tab.sh`).
- Browser tests: the full node suite (`node --test tests/*.test.cjs`) passes 571 of 572. The one failure,
  `tests/table_style.test.cjs` "every slideshow table header sorts on click" (looks for `class="ss-two ss-compact"
  data-ss-split` in the season slideshow), is in code I did not touch; it comes from Codex's slideshow batches.
- New tests: `tests/card_1202.test.cjs` (exception words, compare numbers and best-of rules, option tab, entry
  points) and additions in `tests/player_card_layers.test.cjs`, `tests/contract_talks.test.cjs`,
  `tests/sidebar_pages.test.cjs`.
- No Python was touched, so no Python tests were run. Not run: the full Python suite.
- Not tried on screen: the free-agent signing page's new route lines (free agency was closed in these saves; the
  markup is covered by tests and the cap-sheet hover text was read back from the live page).

## For the coordinator

- Another chat edits `app-trades.js` (trade talks): my two edits there are small and separate (a Compare button in
  `tradeDealSide`, a `title` on the salary status).
- `.claude/launch.json` has a local `ui-card-1202` entry that I did not commit.
- Follow-ups worth a look: the Minutes page has no Compare button of its own; the old free-agent comparison styles in
  `styles.css` (`.free-agent-comparison*`) are now unused.
