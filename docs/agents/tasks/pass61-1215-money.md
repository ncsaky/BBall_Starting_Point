# PASS61-MONEY · What signing one player leaves for the next; contract results reach the user (Pass 6.1 worker, Opus)

Progress: 3/10 - running Wallace's real re-signing paths on a June 2035 copy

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
- Next: summer paths on copies of `summer/` (re-sign Wallace $70M; mid-level first then Wallace; Wallace then
  mid-level; salary-adding trade over the second apron), then the payroll-room action + module, then Part 2.
