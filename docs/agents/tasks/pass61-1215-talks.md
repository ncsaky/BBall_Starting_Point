# PASS61-TALKS · One contract view: salary set on the comparables chart (Pass 6.1 worker, Opus)

Progress: 10/10 - report written; for review

## Report (Dec 15, for review)

**TL;DR**
- **One view.** You now set his first-year salary by clicking or dragging on the chart of similar players' deals, or by typing it. Only the salary moves; his overall stays put. Nothing is suggested or prefilled.
- **His counter, his price.** "Accept his counter" is now the one obvious button beside his figure in every kind of contract talks. You can also ask his price again after his counter runs out; it costs the same patience as asking and only repeats his price.
- **Hover boxes and tests.** The chart's hover boxes float above the page and stay on screen, and labels never print over each other. The focused Python tests (226) and all browser tests (1,112) pass. The full suite was not run.

### What changed, for the game
1. **One view.** The Offer and Comparables tabs are merged. The tabs that remain are Offer and Conversation; Conversation shows only once something has been said.
   - **The chart.** It sits under the salary line and shows deals signed by similar players: same position group, ages within 3, last three seasons. Average salary a season runs across and current overall runs up. His overall is a dashed row, and your draft is a blue handle on that row.
   - **Setting the salary.** Clicking anywhere on the chart, or dragging the handle, moves only the salary; the overall never changes. Keys work too:
     - the arrow keys move $0.1M, or $1M with Shift
     - Page Up and Page Down move $1M
     - Home goes to the legal minimum and End to the legal maximum
   - **Box and chart stay in step.** The typed box and the chart follow each other both ways. With rising or declining raises, the handle sits at the deal's average a season while the box keeps the first-year salary; the handle's hover box gives both.
   - **Marks on his row:** his current salary ("Now", or "Last deal" for a free agent), his ask or counter (or the market ask), and your last offer.
   - **The legal maximum.** The largest legal first-year salary is a dashed line, named above the deals. The salary line gives the amount and its rule, for example "Largest legal $33.1M 140% of the league's average salary", or "$17.9M the full mid-level exception" for a free agent.
   - **Before talks start.** The chart works before talks start. Clicking it sets a salary, and the three opening buttons (Wait, Ask his price, Make the first offer) give way to the offer's own bar: Send offer, with Ask his price and Wait for his call under More.
   - **What stays.** Years, the guarantee, raises, how you pay, promises, Make it final and More are unchanged and in the same view. The four-year payroll chart stays full height (380 px) and shows the draft.
   - **When you can't edit.** While your offer waits for his answer, or when talks are on hold, over, or he will only wait for free agency, the chart is still shown, read-only.
2. **No leaks.**
   - The draft starts empty.
   - The old chart's "middle half" box is gone, because it read like an acceptance band.
   - The chart's scale comes only from the deals, the legal maximum and the marks you can already see.
   - The handle runs from the legal minimum to the legal maximum.
   - There is no hot or cold word.
   - Tests check that changing his secret range changes nothing on screen.
3. **Hover boxes.**
   - One box floats over the page and stays inside the window: above the spot when it fits, otherwise below. Neither the column nor the page edge cuts it off.
   - Deals within 3 px of each other share one box ("Also here: ...").
   - Labels on his row sit in lanes above and below it. A label that would print over another is left off; hovering still names it.
4. **His counter.**
   - Wherever a counter stands (extension talks, his own free agency in June, the open market), the one primary button is "Accept his counter". It sits between the two figures, beside his terms.
   - "Use his terms" and More's "Take his ..." are gone. While a counter stands, Send becomes a quieter "Send new offer" button.
   - No other contract page shows a counter; the offer-sheet page for restricted free agents has none, so it is unchanged.
5. **Asking his price again.**
   - **Before this change:** asking was only an opening move. Once his counter ran out, the only moves were a new offer, a final offer or stepping away.
   - **Why it fits the model:** asking again works if it costs patience and reveals nothing new. It costs the same as asking: 4 patience points, under the same one-warning rule, and running out of patience ends the talks as a refused offer would.
   - **What he says:**
     - If he was never asked (his figure came from his own call), it is the normal opening ask: his range narrows once and he says what matters to him.
     - Otherwise he only restates today's top for the length of his lapsed counter. Nothing narrows again and nothing new is learned, so asking over and over can't close in on his number.
   - **When it is offered:** while talks are open and nothing is on the table (no counter, no offer of yours). On the open market it is offered only until he has stated a price, because the market refreshes that price daily.
   - **On the page:** the line "His counter of $29.3M × 2 ran out on Sep 14." now carries an "Ask his price again" button, which also sits under More. Hovering it shows its patience cost on the meter. A draft you were writing is kept.
6. **Fixes found while playing.**
   - "What teams bid against, league-wide" showed under your own offer as well as under a free agent's market ask. It now shows under the market ask only.
   - The ran-out line now shows even when nothing else is on the table.
   - The axis starts at "$0", and the last salary figure stays inside the chart.
   - The dots' key moved onto the chart's title line, which saves a row.

### Evidence
Screenshots are in `output/p61-talks/shots/` in the worktree. Before shots are `before_*` (Jakučionis on Sep 1 at both sizes, Sharpe on Jul 1). After shots are `after_*`:
- **Setting the salary on the chart before an offer:**
  - Nothing entered: `after_sep_jak_entry_1440/1280` (both fit without scrolling).
  - Hovering shows the faint mark and the salary it would set: `after_sep_jak_ghost_1440`.
  - Clicked to $24.0M: `after_sep_jak_clicked_1440/1280`.
  - Dragged diagonally: `after_sep_jak_dragged_1440/1280`. The handle stayed on his row; only the salary moved.
  - Keys: three right arrows took $29.5M to $29.8M, Shift and left arrow to $28.8M, and End to the $33.1M maximum: `after_sep_jak_keys_end_1440`.
- **Typing a precise number:** 27.35 shows as $27.4M (salaries step by $0.1M, as before) and the handle follows: `after_sep_jak_typed_1440/1280`.
- **Switching raises to rising:** by year $27.4M, $29.6M, $31.8M, with the handle at the $29.6M average: `after_sep_jak_rising_1440/1280`.
- **Hover boxes:** at the right edge, at the top edge, and one shared box: `after_sep_jak_tip_right/top/group_1440/1280`. The box stays inside the window at both sizes.
- **Swiping to his next card page and back:** salary, years and raises were kept: `after_sep_jak_swiped_away/back_1440/1280`.
- **Getting and accepting a counter:**
  - A lowball offer drew "That offer isn't serious.": `after_sep_jak_lowball_1440`.
  - Offering $27.0M × 2 drew his $30.3M × 2 counter. On one save copy it came two days later, on another at once: `after_sep3_jak_counter_1440/1280`, `after_sep_jak_offer27_1280`.
  - The button hovered: `after_sep3_jak_accept_hover_1440/1280`.
  - Signed ("EXTENSION SIGNED $30.3M × 2"): `after_sep3_jak_accepted_1440/1280`.
- **Asking again after his counter ran out** (Dec 19 save; his $29.3M × 2 ran out Sep 14):
  - The ran-out line with its button: `after_dec19_jak_lapsed(_hover)_1440/1280`.
  - The cost shown on hover: `after_dec19_jak_askagain_cost_zoom.png`.
  - A $26.0M × 3 draft, then the ask: `after_dec19_jak_draft_before_ask_*`, `after_dec19_jak_asked_again_1440/1280`. He had never been asked, so this was his opening ask: $28.9M × 2 and what matters to him. The draft was kept.
- **A starter who will only wait for free agency (Cason Wallace):** the chart is read-only with no handle, and Explore a trade is unchanged: `after_sep_wallace_waitonly_1440/1280`.
- **Free agents on the Jul 1 save:**
  - Sharpe, on market day 2, wants more than the full mid-level allows: `after_jul_sharpe_entry_1440/1280`.
  - Cam Whitmore: a salary set on the chart, then two offers ("not serious", then a final warning), with clean labels: `after_jul_whitmore_*`.
  - Evan Willis's minimum signing is a fixed page with no chart, unchanged: `after_jul_willis_minimum_1440/1280`.

### Tests
- **Browser tests:** all pass, 1,112 of 1,112 (`node --test tests/*.test.cjs`).
  - **New:** `tests/p61_talks_one_view.test.cjs` (6 tests). It checks that:
    - the opening buttons give way when a salary is set
    - the ran-out line has its button, which is absent when the server does not offer the move
    - asking again sends the shown stage and date and keeps the draft (checked to fail without the draft-keeping code)
    - one Accept his counter button stands beside his figure
    - the market words appear under his side only
    - labels never overlap
  - **Rewritten:** `tests/p6_comparables_plot.test.cjs` (axes, a horizontal slider, a drag moves only the salary, no leaks, the marks, the floating box).
  - **Updated:** `talk_dock`, `talks_exact_terms`, and `talks_signing_flow` (headless Chrome, 62 checks: Accept his counter sends once).
- **Python, focused:** 16 modules, 226 tests. All pass; one is skipped by an existing condition. They are:
  - the new `tests/test_talks_ask_again.py` (9 tests)
  - contract talks and free-agent talks
  - exact terms, his call, the limit note, waiting, player talks
  - the extension builder and board, the free-agency room
  - market estimate, contract terms, offer sheets, contract-only
- **The full suite was not run** (worker rules).

### Open questions
1. **Scrolling on smaller screens.**
   - At 1280x720 the opening view fits. Once figures are on the table (his counter, a ran-out counter, a free agent's market ask), the chart shrinks to about 100 px and the offer area scrolls by about 60–120 px. The lower rows sit under a fade, and you click the column to scroll it.
   - At 1440x900 everything fits, except a free agent with an offer on the table, which scrolls about 30 px because the "how you pay" selector wraps to its own line.
   - On short screens the chart could go below the years, raises and promises rows instead. I kept one order for all sizes.
2. **The cost of asking again.** It is the same 4 patience points as asking. Should it cost more?
3. **The offer-sheet page** for restricted free agents (an older layout outside this view, unchanged).
   - It prefills his ask and shows a live "He signs the sheet" word as you change the salary, so moving the salary until the word flips finds the exact figure that signs him.
   - That word is a deliberate earlier design. Should it follow the no-hint rule too?
4. **"He wants more than you can pay."** This existing headline compares the bottom of his private range with your legal maximum. It reveals no more than that, but it is drawn from his hidden number.
5. **Hidden numbers still sent to the page.** The page still receives his range by length and the comparables' close-range figures. Nothing draws them, and the tests pin that the screen does not change with them. Dropping them from what the server sends would be a server change.

### Files touched
- `src/nba_gm_data/contract_talks.py`: the ask-again move (`ask_allowed`, `_ask_again`, `_end_if_done`, two dialogue lines, the "ask" move in `act`, `check_seen` and the move list), kept apart from MONEY's outcome notices.
- `src/nba_gm_data/gui/contract-talks.js`:
  - the one view: `editor3`, `compare3`, `plotModel`, `plotSvg`, `markTip`, the floating box, and the chart's pointer, key and focus handling in `mount`
  - Accept his counter (`ACCEPT_BUTTON` in `sides3`)
  - asking again: `canAskAgain`, the More item, `realHandlers.ask`, keeping the draft
  - `leaveEntry`, the market-words fix, and the MONEY slot and hook
- `src/nba_gm_data/gui/contract-talks.css`: chart, box, button and slot styles. The old track, band and in-chart box rules are removed.
- `src/nba_gm_data/gui/index.html`: cache tags `contract-talks.css?v=p61-talks6` and `contract-talks.js?v=p61-talks7`.
- Tests:
  - new: `tests/test_talks_ask_again.py`, `tests/p61_talks_one_view.test.cjs`
  - updated: `tests/p6_comparables_plot.test.cjs`, `tests/talk_dock.test.cjs`, `tests/talks_exact_terms.test.cjs`, `tests/talks_signing_flow.test.cjs`
- Not touched: `contract-options.css`, `app-free-agency.js`, `app-extensions.js`, `extension_analysis.py`, `contract_talks_fa.py`.

### Seams
- **MONEY:**
  - An empty `<div class="o3-room" data-o3-room>` sits under the payroll chart in the right column, hidden while empty.
  - One line in `fillPayroll` calls `globalThis.PayrollRoom?.mount?.(room, data)` on every redraw of the payroll chart, which is every draft change.
  - `data` is `{playerId, talks, draft: {aav, years, path, promises, guaranteed, route, minutes?, schedule} | null, startSeason, payroll}`.
  - Nothing else in the talks page depends on it.
- **Old code left in place:** the old layout's unused functions (`offerMarkup` and the slider-based salary row) stay in `contract-talks.js`, because `ui_notes_1210d_talks.test.cjs` pins them. They can go together with that test.

## Brief (from the coordinator's prompt, Dec 15)
Worker TALKS in Pass 6.1. Worktree `.claude/worktrees/p61-talks` (branch `claude/p61-talks`), server port 8814,
headless-Chrome DevTools port 9414, scratch `output/p61-talks/`. Rules: `.claude/worktrees/pass61-1215/docs/agents/tasks/pass61-1215-worker-rules.md`.

The user's brief (verbatim): "Combine comparables and offer construction into a single coherent view. Let the user set
salary directly on the comparable chart before entering an offer. Salary should move horizontally with overall
remaining fixed. Retain precise numeric entry, all essential contract controls, previous salary and legal maximum, and
the full-height four-year payroll chart. Avoid revealing private acceptance thresholds or prefilling a recommended
salary. Fix chart tooltip clipping and overlapping. Make accepting a player's counter consistently obvious. Investigate
asking his price again after an earlier offer expires and implement it if compatible with the negotiation model."
Pass-wide: preserve the game's design, horizontal navigation, information density, visual conventions and the
interactions that work; no new screens or unnecessary controls.

Coordinator's notes:
- One view: comparable contracts plotted with salary on the horizontal axis and overall on the vertical, the player's
  mark at his overall; dragging it (or clicking the plot) moves salary only, before any offer is entered; typed salary
  box and chart in sync both ways; years, paid-as / salary path, guarantees, promises, options, Make offer / Ask his
  price and the rest stay reachable; his previous salary and the legal maximum (largest legal first-year amount and its
  route) marked; the four-year payroll chart stays full height (380 px minimum) and shows the draft. No suggested
  salary, acceptance band, hot/cold hints or prefilled target: the draft starts empty or at a neutral labelled value
  that leaks nothing (say which). Audit indirect leaks (tooltips, axis ranges, sorting, aria labels).
- Tooltips: fix clipping at chart and page edges and overlaps between neighbouring points (1280x720 and 1440x900).
- His counter: wherever a counter stands (extension talks, own free agents in June, the open market, the signing
  page), accepting it is the obvious primary action, labelled the same way everywhere, with its terms beside it.
- Asking his price again: find what happens after an earlier offer of his expires (can you ask again, does it reveal
  more, does it exploit the model?). If it fits the model (cost, memory, patience), implement it with its real cost;
  if not, write why and propose an alternative.
- MONEY builds `gui/payroll-room.js` (what signing him leaves for the next player), mounted near the payroll chart with
  a one- or two-line hook in contract-talks.js: leave a stable place beside the payroll chart and keep its hook.

Files I own: gui/contract-talks.js/css, gui/contract-options.css, gui/app-free-agency.js (signing page shares the
layout), gui/app-extensions.js, extension_analysis.py (comparables data), contract_talks_fa.py comparables, the
ask/offer moves in contract_talks.py (MONEY edits only outcome notices there: my edits stay in separate functions),
their tests, index.html cache tags. Not: Trade Room, fit, sim_watch, cap rules.

Proof: copies of p61_was_sep01 (Jakučionis before contact, a wait-only starter), p61_was_jul01 (a minimum signing, a
market free agent on day two), p61_was_dec19; screenshots at 1280x720 and 1440x900, before and after: set salary on the
chart before an offer, type a precise number, switch salary path, receive and accept a counter, ask his price again
after an offer expired (if implemented), swipe away and back without losing the draft. Focused tests and contract
browser tests; new tests for the chart drag (salary only), no leaks, counter acceptance, ask-again.

## Plan (M = 10)
1. Read rules, brief, code (done)
2. Save copies, server, driver; before screenshots at 1280x720 and 1440x900
3. Ask-again: investigate the model (cost, memory, patience, exploits), then the move and its tests
4. One view: salary on the comparables chart (horizontal), overall fixed; typed box in sync; marks; no leaks
5. Tooltips: no clipping at chart or page edges, no overlap between neighbours
6. His counter: one obvious primary action, same label everywhere, terms beside it
7. MONEY's seam beside the payroll chart
8. Tests: new (drag, no leaks, counter, ask-again) + focused Python + contract browser tests
9. After screenshots and the playthrough on the three saves at both sizes
10. Report

## Resume state
- Dec 15 (done): playthrough fixes and one-view tests committed; 1280 and 1440 shots retaken on fresh copies (p61_after2_sep01, p61_after2_dec19); focused Python 226 OK, browser tests 1,112 pass; server 8814 and Chrome 9414 stopped; report at the top. Nothing left but review.
- Dec 15 (GUI done, WIP commit "one view"): contract-talks.js rewritten for the one view (plotModel/plotSvg, floating
  tip showPlotTip, plotPress/plotHover/plotKey/plotFocus inside mount, leaveEntry, Accept his counter in sides3 via
  ACCEPT_BUTTON, ask again via canAskAgain + realHandlers.ask, MONEY slot [data-o3-room] + hook in fillPayroll); CSS
  rules for the plot, tip, accept and slots at the end of contract-talks.css (old track, band and in-plot tip rules
  removed); cache tags p61-talks1. Browser tests updated: p6_comparables_plot (rewritten), talk_dock, talks_exact_terms,
  talks_signing_flow. All talks browser tests pass. Next: screenshots (server 8814, drive.mjs), then report.
- Dec 15 (after the usage-limit stop): before screenshots taken (output/p61-talks/shots/before_*: Jakučionis Sep 1 at
  both sizes, Sharpe Jul 1 at 1440). Driver: output/p61-talks/drive.mjs (persistent headless Chrome on 9414; `node
  drive.mjs start|stop|run steps.json`). Ask-again server move done and tested (contract_talks.ask_allowed,
  _ask_again, _end_if_done; tests/test_talks_ask_again.py, 9 tests). Next: the GUI one view.
- GUI plan: Offer and Comparables tabs merge into one panel: salary line (box + largest legal), the chart (x = average
  salary a season, y = OVR, his row a horizontal guide with the marks; click or drag sets salary only; works with an
  empty draft), then years, raises/route, promises, by year. Entry keeps its three buttons; any draft edit switches to
  the offer bar (Ask/Wait move into More). Accept his counter: a primary pill under his counter in the sides area,
  same label everywhere; "Use his terms" and More's "Take his ..." go. Ask again: More item + a chip on the lapsed line.
  Tooltips: one floating tip in document.body, clamped to the viewport, nearest point, pointer-events none. The
  middle-half band goes (reads as an acceptance band). MONEY slot: `[data-o3-room]` under the payroll chart, hook in
  fillPayroll `globalThis.PayrollRoom?.mount?.(slot, data)`.
- Dec 15: read everything. Ask today is only an opening move (`contract_talks._open` stance "ask" -> `_ask`: 4
  patience, narrows every range by a third once, states the top of the preferred length's range, tells 2-3 priorities).
  After a counter lapses (`_record_day`: `lapsed`, "counter_lapsed" line) the only moves are offer / final / step away.
