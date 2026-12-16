# PASS61-MONEY · What signing one player leaves for the next; contract results reach the user (Pass 6.1 worker, Opus)

Progress: 10/10 - done: report written, waiting for review

## Report (Dec 15, worker MONEY)

**TL;DR**
- Wallace's $70M is real. With full Bird rights the game lets Washington go past both aprons to keep him, as the real rules do, unless a hard cap was triggered first. The price is a $202.9M tax bill plus the second-apron limits. The screens agreed with the real signing paths; one wrong sentence is now fixed.
- New "What it leaves" table under the payroll chart on the contract talks page, and in Your Team's payroll pop-up (with a planner). For every other teammate due a new deal it shows his extension limit today and his Bird-rights limit, colours each possible salary by no tax / tax / first apron / second apron, and gives the tax bill. It writes nothing to the save and shows no player's asking price.
- Contract results that arrive while days pass now each give one notice and one news line, and the ones you must act on stop a watched sim. In your Jakučionis case the sim now shows "Kasparas Jakučionis signed · $28.0M × 2" instead of two bare news lines.

### Decisions for you
1. **Extension limit and the second apron: the game is stricter than the real rules.** On top of the 140% first-year rule, the game keeps every season of an extension under the second apron. The real rules don't limit an extension by the aprons; the aprons limit exceptions and trades. In your save, after Jakučionis's $28M, the most Wallace could get as an extension today falls from $40.9M to $39.15M (what is left under the second apron in 2035-36). I didn't change it, because no rule changes were allowed. Do you want to keep it or switch to the real rule?
2. **Trades over the aprons are one simple check.** A trade that adds salary is refused when it leaves the team over the second apron: my $4.1M test was refused there and allowed between the aprons. The real rules are finer. Above the first apron a team already can't take back more salary than it sends out; above the second it also can't combine salaries or send cash. Is this worth a separate task?
3. **A taxpayer mid-level signing went through on June 26.** That was in the draft phase, four days before the market opens on June 30. It looks like a market-timing gap; I left it for whoever owns the market.
4. **Should results also leave a line in Home's To do list?** Today the notice stays during the sim and for about 20 seconds after it, and the news keeps the record.
5. **The two "Next phase" buttons show no notices.** These are the draft page's "Advance To Next Stage" and the free-agency page's stage button (keys S N). They advance without the live updates, so a result that arrives then reaches only the news. The fix belongs to their owners (see Seams).

### Part 1: Wallace at $70M (Washington, Dec 19 2034)
**Where the numbers come from.** I reproduced them exactly on a copy:
- After Jakučionis's $28M × 2 extension, Washington's 2035-36 payroll is $358.25M for 11 players.
- That is $1.04M under the tax line ($359.28M), $16.43M under the first apron ($374.68M) and $39.15M under the second apron ($397.39M).
- 2034-35 is hard-capped at the first apron, because Washington used the full mid-level on Jun 29 2034. 2035-36 has no hard cap.
- Wallace has full Bird rights for 2035-36: four seasons in Washington, last salary $29.21M. His limit is $103.5M (the 35% maximum), with five years and 8% raises.

**Every real path, run on throwaway copies:**

| Path | What the game did |
|---|---|
| Extension now at $70M | Refused: the extension page allows $1.8M to $40.8M. After Jakučionis's deal the limit is $39.15M (decision 1). He also prefers to wait for free agency. |
| Re-signing through his own talks at $70M × 4 rising (copy taken to Jun 17 2035) | Signed at once with full Bird rights. Haliburton had declined his $35.53M option, so the payroll became $386.68M, $10.71M under the second apron. Tax $47.56M, plus $10.87M of tax payout given up. |
| The same through the signing page | Same result. |
| Then Haliburton at $45M × 3 with Bird rights | Signed. Payroll $431.68M, $34.29M over the second apron, tax $206.3M. |
| Over the second apron, afterwards | Taxpayer mid-level, full mid-level and bi-annual refused. Minimum contracts allowed. A $4.1M trade that adds salary refused. |
| Between the aprons | Taxpayer mid-level allowed (it then hard-caps the team at the second apron). Full mid-level and bi-annual refused. The trade allowed. |
| Taxpayer mid-level first (Cam Spencer $10.82M, Jun 26), then Wallace at $70M | Refused: the second-apron hard cap ($397.39M) was triggered, and the most Wallace can get is $69.88M. |

**Conclusion.** $70M through full Bird rights is legal in the game, as in the real rules: Bird rights let a team pass the cap and both aprons to keep its own player.
- **The cost:** on the Dec 19 books, where Haliburton hasn't declined his option yet, $70M puts the 2035-36 payroll at $428.25M. That is $30.85M over the second apron. The tax bill is $191.39M, plus $11.48M of tax payout given up: $202.87M in all.
- **The limits that follow:** no mid-level or bi-annual exception, and no trade that adds salary.
- **How it could be lost:** only by triggering a hard cap first, which means using the full or taxpayer mid-level or the bi-annual exception.

The screens matched the real paths. The one wrong sentence was on the re-signing page: "you can go over the cap and the hard cap". Bird rights never pass a hard cap you have triggered. It now reads "over the cap and both aprons ... unless you have triggered a hard cap" (`contract_ai.bird_rights_text`).

**The new view: "What it leaves"**
- **Contract talks page** (extension and free agent), under the four-year payroll chart. It follows your offer form: what you type for one player is drafted into the payroll. Each other teammate due a new deal gets a row with:
  - **Ext now:** his extension limit today, including the second-apron rule above. It is red when the apron sets the limit.
  - **Bird:** the most his Bird, Early Bird or Non-Bird rights let you pay him when his deal ends, counting any hard cap you have triggered.
  - **A bar** along his possible first-year salary, coloured by where each salary puts the team that season: no tax, tax, first apron, second apron. Dashed marks show where the lines were before the draft.
  - **Hover help:** point at a bar for the tax that salary adds; point at the key for what crossing each line shuts.
- **Your Team's payroll pop-up:** the same table plus a planner. Tap a name, set a salary and years, and it plans his next deal by the first legal way: an extension now if it fits, otherwise re-signing with Bird rights next summer, otherwise refused in the rule's own words. It then shows what that leaves for the others.
- **Example** (talks page, Jakučionis at $28M × 2): "35-36 $358.3M signed +$28.0M · 11 players". Wallace: Ext now $39.1M (red), Bird $103.5M. Pointing at $70M on his bar: "over the second apron in 35-36, adds $202.9M in tax ($11.5M of it the tax payout you give up)".
- **Where the numbers come from:** every number is from the game's own rule code: cap ledger quotes, Bird rights, the payroll plan's tax, and the extension page's limit. Nothing is written to the save. No asking price, acceptance line or valuation is sent; a test checks this.
- **Speed:** about 0.1 s per change once the page is open. Right after a sim stops, the table appears about 1 s after the talks page.

### Part 2: contract results reach you
Each result now has one news line and one notice. A notice has the result as its title, one line (the terms, or the agent's own words) and one button. Pass 6's offer calls use the same notice stack.

| Result while days pass | Before | Now | Stops a watched sim? |
|---|---|---|---|
| Extension agreed on a later day (your case) | Two news lines, no notice | The league line, plus notice "X signed" with the terms, button "See the deal" | No (nothing to do) |
| Agreed deal could not be completed | Only in the talks thread | News + notice with the reason | Yes |
| Agent answered without a counter, talks still open | A bare news line | News + notice with his words, button "Open talks" | Yes |
| Answer that puts talks on hold or ends them | A bare news line | News + notice ("on hold until ..." / "talks are over") | No |
| His counter, his call, a call back, interest dried up | Pass 6 behaviour | Unchanged | Yes |
| His counter lapsed | Only in the thread | News + notice | No |
| Extension window closed during talks | Only in the thread | News + notice | No |
| A break in talks is over | Only in the thread | News + notice | No |
| Free agent accepted your standing offer | Two news lines + the market's pop-up | The league line + the market's pop-up | No (the pop-up shows when the market run ends) |
| Your standing offer was withdrawn (the cap changed) | Only in the thread | News + notice | Yes, in the market's "Sim to end" |
| A free agent you were talking to signed elsewhere | The market's pop-up | Unchanged | No |
| The market closed during your talks | Only in the thread | News + notice | No |
| A minutes promise missed or broken | News | Same news + notice | No |
| Your offer sheet settled, or your restricted free agent's sheet ran out | League news | + notice | No |
| Your restricted free agent took his qualifying offer | News | + notice | No |
| Your two-way player reached his game limit | News | + notice ("convert his contract, or he stays with the G League affiliate") | Yes |
| A rival offer sheet for your restricted free agent | Decision stop | Unchanged | Yes |
| Rookie option due | Option stop | Unchanged | Yes |

**Long jumps that can't stop** (the trip to the preseason, the jump to the end of the market): each result keeps its own date. You are told when the jump ends, and the text says when it happened, for example "lapsed on Sep 11". September runs day by day up to any answer that is due.

**Checked on copies of your saves**, all in the live game through the browser:
- **Dec 19, your exact offers** ($27.5M, then $28M × 2 with no-trade; he answers Dec 21), sim to Dec 31:
  - The old code gave two news lines ("WAS extends Kasparas Jakučionis to $28M x 2." and "Kasparas Jakučionis agreed to an extension.") and no notice.
  - The new code gives the league line only, plus the notice during the sim; the sim keeps going.
  - Screenshots: `output/p61-money/shots/results/live_signed_during*.png`
- **Dec 19, a $12M offer:**
  - The sim stops on Dec 21 with "Stopped Dec 21: Kasparas Jakučionis's agent answered." and one notice with his words.
  - "Open talks" opens his talks, with the payroll table beside them.
  - Screenshots: `live_answered_stopped*.png`, `live_answered_open_talks.png` and `talks_right_after_stop.png` in the same folder.
- **Sep 1, your offers:**
  - His Sep 3 counter stops the sim, as in Pass 6.
  - Left alone, it lapses. The jump to the preseason ends with "Kasparas Jakučionis's offer of $29.2M × 2 lapsed on Sep 11: it was open through Sep 10."
- **Jul 1:** Washington is hard-capped at the first apron with $4.2M left, so every free agent above the minimum is out of reach. The free-agent results are covered by tests instead.
- **The other results** are covered one by one in `tests/test_contract_results.py`.

### Tests run
- `test_contract_results` (new, 21 tests), `test_payroll_room` (new, 9) and `test_talk_offer_waiting`: one old check was updated, because the flat "no" is now a result with a notice.
- `test_contract_talks`, `test_contract_talks_free_agents`, `test_sim_watch`, `test_offer_sheets`, `test_roster_edge`, `test_offseason_decisions`, `test_extension_board`, `test_extension_builder_payload` and `test_cap_ledger` all pass.
- Also passing: `test_free_agency_room_payload`, `test_free_agency_bids`, `test_rfa_bookkeeping`, `test_late_summer_veterans`, `test_market_guard`, and the foundation test that plays a free-agency day. The last run covered 174 tests: all passed, with 1 skipped.
- Browser tests: `contract_results.test.cjs` (new, 4) and `payroll_room.test.cjs` (new, 4) pass. All 1,112 browser tests pass (`node --test tests/*.test.cjs`).
- **The full suite was not run** (the worker rules don't allow `run_tests_parallel`), so run it before merging.

### Files touched
- **Mine:**
  - `payroll_room.py` (new), `gui/payroll-room.js` and `gui/payroll-room.css` (new)
  - In `app_actions.py`: the `payroll_room` action, and `extension_max_aav_by_path` moved out so the extension page and the table share it
  - `sim_watch.py`, `gui/app-sim-watch.js`
  - The result parts of `contract_talks.py` (`contract_result`, the `announce_*` helpers, `next_offer_date`) and `contract_talks_fa.py` (withdrawn, market closed, and the duplicate "accepted" news line dropped)
  - The new tests, `test_talk_offer_waiting.py`, and the `index.html` cache tags
- **Outside my list (small, flagged):**
  - `contract_ai.py`: the Bird-rights sentence.
  - `play.py`, the market's day and jump functions: "Sim to end" now stops only on results you must act on, and alerts are counted from the start of the day or jump. These functions are next to the sim loop, so check them.
  - `app_actions.py` `advance_free_agency_action`: its stop reason now names results too.
  - `offer_sheets.py`, `offseason_decisions.py`, `two_way.py`: one call each to `contract_result`.
  - `gui/app-player-card.js`: one condition, so a result that only informs doesn't hold the market's "Sim to end".
  - `gui/home-depth.js` and `gui/app-modal.js`: the payroll pop-up slot and mount.
  - `gui/contract-talks.js`: the hook (see Seams).

### Seams
- **Contract talks page** (`gui/contract-talks.js`, owned by TALKS):
  - One empty `<div data-payroll-room>` sits inside the payroll section, under `.o3-ends`.
  - One call at the end of `fillPayroll`: `globalThis.PayrollRoom?.follow(slot, {playerId, draft})`, with draft = `{aav, years, salary_path, option}`, or null when there is no draft.
  - If TALKS moves the chart, keep the slot under it and keep calling `follow()` whenever the form changes. It waits while a sim runs, debounces typing and only asks again for a new draft.
- **Server:** the action `payroll_room` takes `save_path`, plus optionally `player_id`, `draft` and `kind` (extension / re_signing / free_agent / plan). It is read-only.
- **Results:** `contract_talks.contract_result(save, who, arrived, what, text, ...)` is the one place a result becomes an alert, its news line and its live notice. Alerts marked `result: true` are drawn by `simResultNoticeMarkup`, and `stops` decides whether the sim stops.
- **Fix for decision 5** (for the owners of the sim actions and of `app-clipboard.js`):
  - The non-streamed `advance_save` should return every alert new since it started (`contract_talks.new_alerts`).
  - `draftAdvanceStage` and `freeAgencyAdvanceStage` should then pass it to `showSimTalkNotices`.

### Other notes
- When an offer sheet settles, the game still writes two league-wide news lines ("T signs X." and "T matches ..."), as before; I left them.
- **Where things are:**
  - Probe scripts and logs: `output/p61-money/probe/`. The alerts from the copies are in `probe/alerts/`.
  - Copies kept: `work_a/` (Dec 21, with Jakučionis's extension), `summer/` (Jun 17 2035) and `sum_*/` (the summer paths). The other copies were deleted to save disk.
  - Screenshots: `output/p61-money/shots/` has the table at 1440×900 and 1280×720; `shots/results/` has the notices.

## Plan (M = 10)
1. Read rules, AGENTS.md, style guide, Pass 6 report, CALL / offer notes. Make this file.
2. Copy p61_was_dec19; reproduce $358.25M, $39.15M, $70M; trace the code that makes each.
3. Run every real path for Wallace at $70M on throwaway copies (extension now, re-sign next summer with Bird
   rights, anything that triggers a hard cap / apron); record what the engine allows or refuses.
4. Write up the Wallace investigation (plain words, numbers, each path's result); fix any display that disagrees.
5. Server: read-only "payroll room" action (A's draft + each other teammate B's legal limits by route, team position
   that season, tax cost, apron restrictions), built only from the game's rule code; tests.
6. GUI: gui/payroll-room.js + css (`globalThis.PayrollRoom.mount(el, data)`), one-line hook in contract-talks.js,
   one place for next summer's planning (Home's Can be extended list or Your Team's payroll).
7. Part 2: list every contract outcome that can happen while time passes (actionable? notice? news? stop?);
   reproduce the "delayed signing with only news" case on copies.
8. Part 2: one notice per result, stops for actionable ones, honest jumps; regression tests per outcome.
9. Screenshots 1280x720 and 1440x900; focused tests; browser tests.
10. Report at the top of this file; WIP commit.

## The brief (from the coordinator, Dec 15)

You are worker MONEY in Pass 6.1 of the NBA GM Sandbox. Your worktree: .claude/worktrees/p61-money (branch
claude/p61-money). Your server port 8813, headless-Chrome DevTools port 9413, scratch folder output/p61-money/.

FIRST read .claude/worktrees/pass61-1215/docs/agents/tasks/pass61-1215-worker-rules.md and follow it exactly. Then
AGENTS.md, the UI style guide, the Pass 6 report, and in your worktree docs/agents/tasks/pass6-1215-call.md (Pass 6's
fix for a call that lapsed unseen: news, a notice, a sim stop; your Part 2 extends it), offer-open-1215.md (Codex's
contract brief: extension ceilings, waiting rules), offer-proto-1215.md.

### Part 1 (the user's "most importantly")
User's words: "Enable the user to understand what signing one player would leave available for another expiring
teammate. Distinguish individual extension limits, team spending restrictions, salary cap, tax, aprons and Bird rights.
Use the actual financial rules and allow hypothetical evaluation without changing the save or revealing another
player's private demands. Codex independently reconstructed Washington on December 19, 2034. After Jakučionis's $28M
extension, projected payroll was $358.25M with $39.15M below the second apron. The game's cap ledger still permitted a
$70M starting salary for Wallace through full Bird rights in hypothetical free agency. Investigate this exact example,
verify consistency with actual signing paths and make these implications understandable. Do not change financial rules
simply to resolve display inconsistencies."

1. Reproduce the case on a copy of p61_was_dec19 (the user's own playtest backup of that date): find where the
   $358.25M, the $39.15M and the $70M come from (cap_ledger.py, cap_rules.py, payroll_plan.py, extension_analysis.py,
   contract_talks.py extension_room_payload / extension_price, the free-agency signing paths). Then follow every real
   path by which Wallace could be paid next: an extension now (individual extension limits: first-year ceilings,
   raises, when he is eligible), re-signing as his own free agent next summer with full Bird rights, any route that
   would trigger a hard cap or an apron restriction. Run them for real on throwaway copies (sign him at $70M through
   each path the game offers) and record what the engine allows or refuses and why. Conclusion in plain words: is $70M
   legal through Bird rights even though it takes Washington past the second apron (in the real rules Bird rights let a
   team exceed the cap and the aprons to keep its own player, at the price of tax and second-apron restrictions), what
   would it cost (tax bill), and which restrictions would follow. If the display and the real path disagree, fix the
   display; if a real rule looks wrong, report it with evidence and don't change it.
2. Build the hypothetical "what does signing him leave for the next one" view: for the user's team, with a draft
   contract (from the contract talks page) or any chosen salary for player A, show for each other expiring or
   extension-eligible teammate B what is open to B: B's individual limit (his legal maximum by route: extension
   ceiling now, Bird / Early Bird / Non-Bird re-signing next summer), and the team's position for that season (cap,
   tax line, first and second apron, with A's draft included), the tax cost and the apron restrictions a B signing
   would trigger. Use the game's actual rule code for every number (no second implementation). Never show B's private
   asking price, acceptance line or his internal valuation. Writes nothing to the save.
3. Where: compact, near the four-year payroll chart on the contract talks page (extension and free agent), and wherever
   the user plans next summer (Home's Can be extended list or Your Team's payroll: pick the one place that fits best;
   no new screens). The contract talks page is being reorganised by worker TALKS (gui/contract-talks.js): deliver your
   view as its own module (for example gui/payroll-room.js + css, `globalThis.PayrollRoom.mount(el, data)`) with its
   own server action, and keep your hook in contract-talks.js to one or two lines; describe the seam in your report.

### Part 2: contract results reach the user
User's words: "Delayed signings currently generate news without reliable direct notification. Fix this for all
relevant contract outcomes, with one clear notification per result and appropriate simulation stops for actionable
events."
- List every contract outcome that can happen while time passes (a free agent accepting your offer days later, an
  extension agreed after a wait, a counter or his call arriving, an offer lapsing, a target signing elsewhere, an offer
  sheet needing a match decision, a rookie or option decision due, a two-way or qualifying-offer result, ...). For
  each: is it actionable, what notice exists today, what news, what stop. Reproduce the user's case (a delayed signing
  with only news) on a copy (p61_was_jul01 is free-agency day; p61_was_sep01 is September).
- Then make each result produce exactly one clear notice (no duplicates between news, toasts and notices), stop a
  watched sim on actionable ones, and keep long jumps that cannot stop honest (Pass 6 CALL's pattern:
  sim_watch.watch_talk_offer, talk notices, hold_through_jump). Regression tests per outcome.

### Files I own
cap_ledger.py, cap_rules.py (read; display-only helpers OK), payroll_plan.py, a new gui/payroll-room.js/css, its
action in app_actions.py, sim_watch.py, gui/app-sim-watch.js, the outcome/notice parts of contract_talks.py and
contract_talks_fa.py (worker TALKS edits the talks' moves and comparables: keep my edits to separate functions), news
hooks, their tests, index.html cache tags. Not: gui/contract-talks.js beyond my hook, the Trade Room, fit, the sim
loop itself.

### Proof
The Wallace investigation written up with numbers and each path's real result; screenshots at 1280x720 and 1440x900
of the new view with a draft for Jakučionis or Wallace showing what's left for the other; notices for each outcome on
copies. Focused tests (`ls tests | grep -iE "cap|payroll|extension|contract|sim_watch|free_agen"`), new tests,
browser tests for touched GUI. Report at the top of this file per the rules, decisions for the user first.

## Boundaries (from the worker rules)
- Worktree only; WIP commits on claude/p61-money; never push/merge/rebase; no destructive git; no bare stash.
- PY=/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.venv/bin/python, PYTHONPATH=src (tests src:tests).
- Saves: copy bases with nba_gm_data.save_copy into output/p61-money/saves/; never write to the base folder or any
  user save. Server: port 8813 only, stop when idle. Headless Chrome DevTools 9413, own profile.
- One heavy job at a time, nice -n 10. No run_tests_parallel. No Azure. No financial-rule changes.

## Resume state
- Dec 15 (before a usage-limit stop): steps 1-2 done, Part 2 user case reproduced. Scratch scripts in
  `output/p61-money/probe/` (look.py, dec19_paths.py, jak_repro.py, wallace_hypo.py, to_june.py). Copies:
  `pristine/` (untouched Dec 19), `work_a/` (Jakucionis extended $28M x 2 via talks, now Dec 21),
  `pristine_dec21/` (save_copy of work_a: Dec 21 with the extension), `summer/` (pristine_dec21 simmed headless to
  Jun 17 2035, re_signing phase; 309 s), `user_backup_read/mar08/save.json` (read-only extract of the user's backup).
- Numbers reproduced exactly: after Jakucionis's $28M x 2, 2035-36 tax payroll $358.25M (11 players), $39.15M under
  the second apron ($397.39M), $16.43M under the first ($374.68M), $1.04M under the tax line ($359.28M); no hard cap
  for 2035-36 (2034-35 is hard-capped at the first apron: full mid-level used Jun 29 2034).
- Wallace: full Bird for 2035-36 (4 seasons since 2031-32, previous $29.21M), limit $103.5M (35% max), 5 years, 8%.
  cap_ledger.quote at $70M x 4/5 for 2035-36: ok via Bird, apron payroll $428.25M ($30.85M over the second apron).
  Tax at $428.25M: $191.39M (+$11.48M payout given up = $202.87M). Extension today: first-year limit $40.89M (140%
  of salary), but the game caps every extension season at second-apron room: $39.15M after Jakucionis (was $40.89M);
  he waits for free agency either way; $70M extension refused ("between $1.8M and $40.8M").
- Part 2 repro (jak_repro.py on work_a): delayed extension answer on Dec 21 = two news lines ("WAS extends ..." and
  "... agreed to an extension."), no notice, no stop.
- Summer paths done (logs in `output/p61-money/probe/sum_*.log`; copies `sum_talks/`, `sum_page/`, `sum_tpmle/`):
  opening the June room prepares the pool: Haliburton opts out of his $35.53M option (2035-36 payroll $316.68M, 9
  players). Wallace $70M x 4 rising via re-signing talks: signed at once, full Bird, $386.68M, $10.71M under the
  second apron; tax $47.56M + $10.87M payout. Signing page: same. Then Haliburton $45M x 3 via Bird: legal, $431.68M,
  $34.29M over the second apron, tax $206.3M. Over the second apron: taxpayer MLE, full MLE, bi-annual refused,
  minimum OK, a $4.1M salary-adding trade refused ("hard-cap/apron guardrail"). Between the aprons: taxpayer MLE OK
  (hard-caps at the second apron), full MLE/bi-annual refused, trade OK. Taxpayer MLE FIRST (Cam Spencer $10.82M, Jun
  26): hard cap at $397.39M; Wallace $70M then refused ("hard-capped at the second apron ... $397.5M"), most $69.88M.
  Side finding: that TPMLE signing went through on Jun 26 in the "draft" phase, before the market opens Jun 30.
- Payroll room: `src/nba_gm_data/payroll_room.py` + action `payroll_room` (app_actions) + `tests/test_payroll_room.py`
  (8 pass). Extracted `extension_max_aav_by_path` in app_actions (shared with the extension page). Probe
  `room_probe.py`: Dec 19 + Jakucionis $28M x 2 draft -> Wallace 2035-36 payroll $358.25M, crossings tax $1.04M /
  first $16.43M / second $39.15M, extension most $39.15M (rule $40.89M, apron-bound), Bird most $103.5M, tax at $70M
  $202.87M. 0.12 s per call after the read cache.
- GUI done (commits e8708b0a, ddff6473): `gui/payroll-room.js` + css (`PayrollRoom.mount/follow`), slot + follow
  hook in contract-talks.js (pay3 / fillPayroll), planner in Your Team's payroll pop-up (home-depth.js openPayroll
  slot, app-modal.js mount), index tags p61m3 / p61m1. Planner = `payroll_room.plan_contract` (kind "plan": extension
  now if it fits his extension most, else Bird re-signing next summer, else refused with the rule's words).
  Screenshots: `output/p61-money/shots/` (talks_jak28x2_*, pop_*, s1280_*).
- Next: Part 2 (contract results: one notice each, stops for actionable ones), then browser tests, report.
- Dec 15 (end): Part 2 done (commits 6175b5a6, 22059c4c), Bird-rights wording fixed, planner test added. Results
  checked in the live game on copies (server 8813 restarted on the new code; screenshots `output/p61-money/shots/results/`).
  174 touched-area tests and 1,112 browser tests pass. Report at the top. Server stopped. Deleted the duplicate
  copies (pristine/, pristine_dec21/, res*/, saves/) to save disk; work_a/, summer/, sum_*/ kept.
