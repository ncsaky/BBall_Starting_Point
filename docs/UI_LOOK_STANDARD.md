# The look: the standard for all screen work

The user, Dec 24, 2026, about the screens chosen with Design-Buddy: "I like using it as the standard going forward for how we do UI/UX work in the future."

Built screens to copy from: the player card (`player-strip.js/.css`), the Trade Room (`trade-desk*.js/.css`), Your Team (`team-floor.js/.css`), the Trade Finder (`trade-desk-find.js`, `trade-desk-deals.js`). Pictures and the full brief: `.palate/DESIGN-BRIEF.md` in the main folder (not in git). Where this page and `UI_STYLE_GUIDE.md` disagree, this page wins. Contrast rules there still hold.

## Feel
Dark, calm, dense, sharp. Near-black panels over the blurred arena, big ratings, players stepping out of their card tops. A game, never a business dashboard, never like Basketball GM.

## Values
- Lettering: Inter Tight. Body 15px, weight 400. Names and headings 540 to 580. Headings 17px, page titles 24px. Nothing under 12px except option marks (+PO). Tabular numbers.
- Panels `rgba(6,6,7,.93)`, 3px corners, 1px inside line `rgba(255,255,255,.1)`. Row lines `rgba(255,255,255,.07)`, group lines `.45`.
- Text white; secondary `#d3d3d9` or `#c4c4cc`. No gray on gray.
- The club's color only on the photo side, and as a 20% mix into black under numbers. A faint club logo behind the player.
- Main button: solid white, near-black text, 40px high. Second button: 1px outline. Small actions and tabs: underlined words, never pills.
- Ticked box `#2f6fc0` with a white tick.
- Sidebar 214px (186px when the window is 1500 wide or less). Bottom bar 58px. Both stay put.
- Motion 0.22s `cubic-bezier(.23,1,.32,1)`; presses scale to .97; no flashes; respect reduced motion.

## Rules
- As little text as possible: no explaining lines, no second line of small text under a name.
- Every column heading sorts and shows a small white triangle. Headings centered over values, names left-aligned. The whole row lights up on hover. No alternating shading.
- Names are never cut with dots.
- Overall is colored; offense and defense are plain white. Ratings use the range chart, never a plain bar.
- Injury: a red cross with a number, and the name in red. Contracts as money x years.
- One display with tick boxes to choose what shows, never several tables of the same players.
- Rows to browse, cards to study one thing.
- One page moving sideways, no tabs that swap the page away. The title, tabs and buttons never move.
- No bands of color to tell two sides apart: use structure.
- Numbers shown are the ones the engine uses. Do not invent a league range or a number.
- **Nothing on the screen today is removed or hidden without asking the user.** Write a list of every number and control before and after, and compare.

## Turned down already
Two-line rows; charts inside lists; mixed two-team tables; strips of small cells on top; a bright paper look; serif, tall condensed or quirky lettering; arbitrary orange, brown or yellow; full-color cards; washed-out color; highlighting every changing number.

## How a screen gets this look
- Settled by the rules above (tables, cards, windows, bars): build it on a copy and show the user.
- A new layout or a choice between good answers (what comes first, what the page is about): show the user options with Design-Buddy first, then build the one they pick exactly.
- One small patch per screen, so any one can be left out. Check at 1668x900, 1440x900 and 1280x720.
