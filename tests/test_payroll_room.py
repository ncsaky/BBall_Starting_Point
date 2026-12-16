"""PASS61-MONEY: the payroll room (what a draft contract for one player leaves for the others). Every number must be the
game's own rule (cap_ledger, contract_ai, payroll_plan, the extension page's limit), the draft must never touch the
save or the league, and no player's asking price or valuation may leave the server."""
from __future__ import annotations

import copy
import json
import unittest

from nba_gm_data import cap_ledger as cl, cap_rules, payroll_plan, payroll_room as pr

CAP_SEASON = "2027-28"            # the summer-2027 cap year (the save is in free agency, July 3)
NEXT = "2028-29"
LINES = cap_rules.cap_lines_for_season(NEXT)


def league(payroll_next: float) -> tuple[dict, dict]:
    """Team "t" (the user's): 10 players paid ``payroll_next`` in total in 2028-29; A ("a") and B ("b") end after
    2027-28; both with the team since 2023-24 (full Bird rights)."""
    players = [{"id": f"t_{i}", "name": f"Player {i}", "team_id": "t", "age": 27, "draft_year": 2018} for i in range(10)]
    contracts = [{"player_id": p["id"], "signed_season": "2026-27",
                  "seasons": [{"season": CAP_SEASON, "salary": payroll_next / 10}, {"season": NEXT, "salary": payroll_next / 10}]}
                 for p in players]
    for pid, salary in (("a", 20_000_000), ("b", 30_000_000)):
        players.append({"id": pid, "name": pid.upper(), "team_id": "t", "age": 26, "draft_year": 2019})
        contracts.append({"player_id": pid, "signed_season": "2023-24",
                          "seasons": [{"season": "2026-27", "salary": salary}, {"season": CAP_SEASON, "salary": salary}]})
    active = {"players": players, "contracts": contracts, "teams": [{"id": "t", "abbrev": "T"}]}
    save = {"meta": {"season": "2026-27", "user_team_id": "t", "user_team_abbrev": "T"},
            "state": {"current_date": "2027-07-03", "phase": "free_agency"},
            "contract_overrides": {pid: {"team_id": "t", "signed_season": "2023-24", "seasons": c["seasons"]}
                                   for pid, c in (("a", contracts[-2]), ("b", contracts[-1]))}}
    return active, save


def ext_row(pid: str, limit: float, safe: int = 3, eligible: bool = True) -> dict:
    return {"player_id": pid, "eligible": eligible, "first_year_limit_millions": limit, "first_year_rule": "140% of his salary",
            "safe_years": safe, "start_season": NEXT, "extension_deadline": "2028-06-16", "waits_for_free_agency": False,
            "max_aav_by_path": {"flat": {str(y): limit for y in range(1, safe + 1)}},
            # private fields the extension page carries: the room must never pass them on
            "extension_price_millions": 31.7, "extension_market_millions": 33.3}


class PayrollRoomTests(unittest.TestCase):
    def setUp(self):
        self.active, self.save = league(200_000_000)
        self.team = {"id": "t", "abbrev": "T"}

    def test_a_draft_moves_the_next_season_payroll_and_the_crossings_by_its_salary(self):
        before = pr.build(self.save, self.active, self.team, "2027-07-03", [ext_row("b", 42.0)])
        row0 = next(r for r in before["players"] if r["player_id"] == "b")
        draft = pr.build(self.save, self.active, self.team, "2027-07-03", [ext_row("b", 42.0)], player_id="a",
                         draft={"aav": 25.0, "years": 2, "salary_path": "flat"}, kind="extension")
        self.assertTrue(draft["draft"]["ok"], draft["draft"])
        self.assertEqual([s["season"] for s in draft["draft"]["seasons"]], [NEXT, "2029-30"])
        row = next(r for r in draft["players"] if r["player_id"] == "b")
        self.assertEqual(row["season"], NEXT)
        self.assertAlmostEqual(row["payroll_millions"], row0["payroll_millions"] + 25.0, places=2)
        self.assertAlmostEqual(row["payroll_before_millions"], row0["payroll_millions"], places=2)
        for name in ("tax_line", "first_apron", "second_apron"):
            self.assertAlmostEqual(row["crossings"][name], max(0.0, round(LINES[name] / 1e6 - row["payroll_millions"], 2)), places=2)
        self.assertNotIn("a", [r["player_id"] for r in draft["players"]], "A is the draft, not one of the others")

    def test_the_tax_table_is_payroll_plans_tax_cost(self):
        out = pr.build(self.save, self.active, self.team, "2027-07-03", [])
        row = next(r for r in out["players"] if r["player_id"] == "b")
        base = row["payroll_millions"] * 1e6
        for k in (0, 20, 60, 100):
            expected = payroll_plan.tax_cost(self.save, "t", NEXT, base, base + k * pr.STEP)["total"]
            self.assertAlmostEqual(row["tax_table"][k], round(expected / 1e6, 2), places=2)

    def test_the_draft_never_changes_the_save_or_the_league(self):
        active, save = copy.deepcopy(self.active), copy.deepcopy(self.save)
        pr.build(save, active, self.team, "2027-07-03", [ext_row("b", 42.0)], player_id="a",
                 draft={"aav": 25.0, "years": 3, "salary_path": "rising"}, kind="extension")
        self.assertEqual(active, self.active)
        self.assertEqual(save, self.save)

    def test_extension_most_is_held_to_the_second_apron_like_the_extension_page(self):
        # $230M signed for 2028-29: the room under the second apron is what is left of the line.
        active, save = league(230_000_000)
        room = (LINES["second_apron"] - 230_000_000) / 1e6
        out = pr.build(save, active, self.team, "2027-07-03", [ext_row("b", 60.0)], player_id="a",
                       draft={"aav": 5.0, "years": 1, "salary_path": "flat"}, kind="extension")
        ext = next(r for r in out["players"] if r["player_id"] == "b")["extension"]
        self.assertAlmostEqual(ext["most_millions"], round(min(60.0, room - 5.0), 2), places=1)
        self.assertTrue(ext["apron_bound"])
        self.assertEqual(ext["most_before_millions"], 60.0, "before the draft: the extension page's own number")

    def test_bird_rights_reach_past_the_second_apron_unless_a_hard_cap_was_triggered(self):
        out = pr.build(self.save, self.active, self.team, "2027-07-03", [])
        bird = next(r for r in out["players"] if r["player_id"] == "b")["bird"]
        self.assertEqual(bird["level"], "full")
        self.assertEqual(bird["most_millions"], bird["limit_millions"])
        save = copy.deepcopy(self.save)
        cl.trigger_hard_cap(save, "t", NEXT, "first_apron", "using the full mid-level exception", "2028-07-02")
        row = next(r for r in pr.build(save, self.active, self.team, "2027-07-03", [])["players"] if r["player_id"] == "b")
        self.assertEqual(row["hard_cap"]["level"], "first_apron")
        self.assertAlmostEqual(row["bird"]["most_millions"], round((LINES["first_apron"] - row["payroll_millions"] * 1e6) / 1e6, 2), delta=0.01)

    def test_the_planner_takes_the_first_way_the_rules_allow(self):
        rows = [ext_row("a", 42.0), ext_row("b", 42.0)]
        plan = lambda aav, years: pr.build(self.save, self.active, self.team, "2027-07-03", rows, player_id="a",
                                           draft={"aav": aav, "years": years}, kind="plan")
        now = plan(25.0, 2)
        self.assertEqual((now["draft"]["ok"], now["draft"]["route_text"]), (True, "Extension now"))
        later = plan(50.0, 4)       # past his extension limit and its length: his Bird rights next summer
        self.assertEqual((later["draft"]["ok"], later["draft"]["route_text"], later["draft"]["start_season"]),
                         (True, "Re-signing next summer with full Bird rights", NEXT))
        row = next(r for r in later["players"] if r["player_id"] == "b")
        self.assertAlmostEqual(row["payroll_millions"] - row["payroll_before_millions"], 50.0, places=2)
        refused = plan(200.0, 2)
        self.assertFalse(refused["draft"]["ok"])
        self.assertEqual(refused["draft"]["reason"], "An extension can pay him at most $42.0M now. Can't pay him with Bird "
                                                     "rights: Above his maximum salary ($56.3M).")
        row = next(r for r in refused["players"] if r["player_id"] == "b")
        self.assertEqual(row["payroll_millions"], row["payroll_before_millions"], "a refused plan changes nothing")

    def test_nothing_private_leaves(self):
        out = pr.build(self.save, self.active, self.team, "2027-07-03", [ext_row("b", 42.0)], player_id="a",
                       draft={"aav": 25.0, "years": 2}, kind="extension")
        text = json.dumps(out)
        for word in ("price", "market", "ask", "accept", "valuation", "worth", "interest"):
            self.assertNotIn(word, text.lower().replace("taskbar", ""), word)

    def test_a_free_agent_draft_the_rules_refuse_changes_nothing(self):
        out = pr.build(self.save, self.active, self.team, "2027-07-03", [], player_id="a",
                       draft={"aav": 0.0, "years": 2}, kind="extension")
        self.assertFalse(out["draft"]["ok"])
        row = next(r for r in out["players"] if r["player_id"] == "b")
        self.assertEqual(row["payroll_millions"], row["payroll_before_millions"])

    def test_line_effects_name_the_exceptions_each_apron_shuts(self):
        effects = {e["line"]: e["text"] for e in pr.line_effects(self.save, NEXT)}
        self.assertIn("full mid-level", effects["first_apron"])
        self.assertIn("bi-annual", effects["first_apron"])
        self.assertIn("taxpayer mid-level", effects["second_apron"])
        self.assertIn("trade", effects["second_apron"])


if __name__ == "__main__":
    unittest.main()
