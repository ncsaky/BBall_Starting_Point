# FA-RULE-GAPS: camp invites, two-way deals and "the most you can pay"

Progress: 9/9 - done, ready for review

Owner: Claude (side session, branch `claude/dreamy-yonath-57ede0`), 2026-11-27. Uncommitted, for coordinator review.

## Objective

1. A camp invite (Exhibit 10) was accepted by any free agent. A player with a real market must turn it down, with the
   reason in the data the screen already shows; AI teams follow the same rule.
2. `most_you_can_pay_millions` could be a salary no legal route accepts (a team over the first apron saw the full
   mid-level).
3. (Added by the user 2026-11-27, "Yes, add it") Two-way deals had the same gap as camp invites: only years in the
   league were checked.
4. (Added by the user 2026-11-27, "Yes, try it") Fill AI two-way places still empty after opening night.

## Files

`camp.py`, `two_way.py`, `cap_ledger.py` (two new functions, no existing rule changed), `app_actions.py`
(free-agency room and the two-way signing action),
`tests/test_fa_rule_gaps.py` (new). No GUI files, so no clash with the UI-polish branch's `app.js`.

## What changed

- `camp.refusal`: he turns a camp deal down when another team has a live standard offer to him, when his asking price
  is more than twice the minimum the deal pays (`RULES["invite_max_ask_multiple"]`), or when he projects for 15+
  minutes (already the AI's candidate filter; now the user's rule too). Used by `invite_quote` (every signing),
  `invite_candidates` (AI waves) and the free-agency screen's `roster_edge.camp`. The age-32 limit stays an AI
  preference only. **AI camp signings change** (intended).
- In-season refill (`two_way.daily`): on the first regular-season day every AI team with an empty two-way place joins
  `open_since`, so the existing weekly refill fills it from the first Monday a week later, until March 4. The user's
  places are never touched.
- `cap_ledger.most_payable`: largest first-year salary `quote` itself accepts (binary search).
  `app_actions.most_payable_salary` uses offer-sheet checks for another team's restricted free agent.
  Shown rounded down to $0.1M; the exact minimum when only a minimum contract fits.
- `two_way.refusal` (the same market test, with two-way wording): the user's signing action, the free-agency screen's
  `roster_edge.two_way`, and `eligible_free_agents` (AI fills and the roster screen's two-way suggestions). Not applied
  to camp-deal conversions, drafted rookies or accepted qualifying offers. **AI two-way signings change** (intended).
- Same fix for the room's "Largest offer" figure (`cap.max_offer_aav_millions`), which had the same flaw.

## Evidence (day-3 save, Boston, over the first apron; scratch copy)

- Before: 110/110 accept a camp deal; 110/110 "most you can pay" figures accepted by no route (shown $15.57M).
- After: 37/110 accept; 0 illegal figures (non-Bird players show $6.2M, the taxpayer mid-level).
- Screen cost: about 0.13s of a 1.3s free-agency load.
- Replay from the same save in the game's order (market, rest of free agency, season rollover, calendar; no games
  played). **This replaces the earlier replay numbers (AI camp deals 170/169; two-ways 79/77/75, teams with three
  21/19/17), which skipped the season rollover and were wrong.**

| AI teams (29) | no checks | camp check only | both checks | both + refill |
|---|---|---|---|---|
| Camp deals | 179 | 169 | 173 | 173 |
| Two-way players, opening night | 81 | 81 | 80 | 80 |
| Teams with three, opening night | 23 | 23 | 22 | 22 |
| Teams with three, Nov 15 and Dec 31 | 23 | 23 | 22 | 27 |
| Teams with three, Mar 10 | 22 | 23 | 21 | 24 |

  Real evidence: 23-28 of 30 teams open with three, and all had three at some point. The refill added about 0.2s of
  two-way work in total across the replayed season.

## Not done / follow-up

- The replay plays no games, so it has no injury call-ups or promotions driven by them.
- `legal.at_price` for another team's restricted free agent still quotes a normal signing, not an offer sheet
  (unused by the screen).
- Full test suite not run. Not looked at in the browser (the screen reads the same fields as before).
- The "twice the minimum" line is a judgment call, not drawn from real-world evidence. One number in `camp.RULES`.

## Resume state

Finished; waiting for coordinator review. All passed on the final code: `test_foundation` (all 215, 15 skipped);
221 tests across `test_fa_rule_gaps` (new, 18), `test_offer_sheets`, `test_free_agency_room_payload`,
`test_cap_ledger`, `test_free_agency_bids`, `test_contract_terms`, `test_player_lifecycle`, `test_ai_trades_sense`,
`test_advance_runtime_reuse`, `test_coaches_free_agents`, `test_contract_protection`, `test_offseason_calendar`,
`test_offseason_decisions`, `test_overnight_market_health`, `test_staff_turnover`, `test_summer_extension_passes`,
`test_trade_volume_2` (run with `PYTHONPATH=src:tests`); and `test_roster_edge`, `test_roster_edge_league`.
