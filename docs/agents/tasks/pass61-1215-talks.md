# PASS61-TALKS · One contract view: salary set on the comparables chart (Pass 6.1 worker, Opus)

Progress: 9/10 - after screenshots and the playthrough on the three saves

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
