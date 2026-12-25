# PALATE-CONTRACT-TALKS

Progress: 6/6 - checked and handed over as a patch on `day-all-4.patch` plus the Trade Finder; nothing merged. The user sees it first.

**Ask:** the user, the night of Dec 24: wire in more of the design buddy's work, like the Finder. Picture: `.palate/design-player-card-extension-talks.html`.

**How it is built**
- `talks-page.css` (new): one cascade layer inside `.tk`, the same method as `player-strip.css`. The older rules in `contract-talks.css` and `extension-window.css` still serve the signing page and the option page.
- `contract-talks.js`: `payBars` draws the payroll columns from the numbers `payrollFromApp` already read. `pay3` returns the payroll and the "Deals coming up" panels. The talk's moves, calls and rules are unchanged.
- `payroll-room.js`: only a class on the player in talks and the words "signed, 9 players".
- `player-strip.*`: the talks fill the strip at full size (no 0.8 zoom); `teamColor` is shared.

**Kept from before:** patience, relationship, leverage, other teams, what he cares about, the update's "why" line and cap notes, comparable deals, the legal limit, years, raises, promises, ways to pay, Make it final, the More menu, the conversation, tax and hard-cap room, options, dead money, deals ending, the tax curve.

**Decided here, worth the user's eye:** "Total $X" for the sum; "costs patience" and "before his" under the two opening buttons; other players dim when one is pointed at.

**Tests:** `tests/talks_page_look.test.cjs`, `tests/talk_dock.test.cjs`, and the talks' own files.
