"""CAP-ROOM-PLAN: computer teams plan a summer around a named free agent (summer_plans.py)."""
from contextlib import ExitStack
import unittest
from unittest.mock import patch

from nba_gm_data import summer_plans as sp

M = 1_000_000
CAP = 140 * M


def payroll(cap_room=0.0, tax_payroll=100 * M, holds=(), players=(), roster_count=13):
    return {"hard_cap": None, "used_room": False, "used": {}, "cap_room": float(cap_room),
            "tax_payroll": float(tax_payroll), "holds": list(holds), "players": list(players),
            "roster_count": roster_count, "lines": {"salary_cap": float(CAP)}}


class RoomArithmeticTests(unittest.TestCase):
    def test_room_after_renounces_and_dumps_counts_empty_spot_charges(self):
        from nba_gm_data.cap_ledger import minimum_salary
        p = payroll(tax_payroll=120 * M, holds=[{"player_id": "h", "amount": 30 * M, "kind": "full_bird"}],
                    roster_count=12)
        self.assertAlmostEqual(sp._room_after(p, set(), [], "2028-29"), -10 * M)
        self.assertAlmostEqual(sp._room_after(p, {"h"}, [], "2028-29"), 20 * M)
        # Trading one player away leaves 11: one empty-spot charge below 12.
        self.assertAlmostEqual(sp._room_after(p, {"h"}, [8 * M], "2028-29"),
                               28 * M - float(minimum_salary("2028-29", 0)))

    def test_dump_choice_takes_the_smallest_single_contract_that_is_enough_else_the_cheapest_pair(self):
        p = payroll(tax_payroll=150 * M, roster_count=15)
        bench = [(40.0, 6 * M, "a"), (41.0, 12 * M, "b"), (42.0, 20 * M, "c"), (43.0, 7 * M, "d")]
        # Room is -$10M: a departure of s dollars leaves s - $10M.
        self.assertEqual([d[2] for d in sp._dump_choice(bench, p, set(), 1 * M, "2028-29")], ["b"])
        self.assertEqual(sorted(d[2] for d in sp._dump_choice(bench, p, set(), 12 * M, "2028-29")), ["a", "c"])
        self.assertIsNone(sp._dump_choice(bench, p, set(), 40 * M, "2028-29"))

    def test_plan_chance_stays_inside_its_bounds(self):
        self.assertEqual(sp.plan_chance(None), sp.PLAN_CHANCE)
        hot = {"urgency": 95, "patience": 30, "biases": [{"key": "chases_stars"}]}
        calm = {"urgency": 5, "patience": 90, "biases": []}
        self.assertLessEqual(sp.plan_chance(hot), 0.75)
        self.assertGreater(sp.plan_chance(hot), sp.PLAN_CHANCE)
        self.assertGreaterEqual(sp.plan_chance(calm), 0.15)
        self.assertLess(sp.plan_chance(calm), sp.PLAN_CHANCE)


class ChoosePlansTests(unittest.TestCase):
    """Four computer teams, three free agents: who plans for whom, and by which path."""

    def setUp(self):
        players, values = [], []

        def add(pid, team, value, minutes=30.0, age=27):
            players.append({"id": pid, "name": pid, "team_id": team, "minutes": minutes, "age": age})
            values.append({"player_id": pid, "on_court_value": value})
        for team, fifth in (("tA", 60), ("tB", 60), ("tC", 55), ("tD", 66)):
            for i in range(5):
                add(f"{team}{i}", team, fifth + 4 - i)
        add("d1", "tB", 40.0, minutes=10.0)                   # B's bench contract
        add("h1", None, 45.0, minutes=10.0)                   # B's bench free agent (hold)
        add("S", None, 70.0, age=30)                          # the best free agent; D holds his rights (and
        #                                                       would want him: he beats D's fifth-best player)
        add("Y", None, 65.0, age=24)
        add("Z", None, 64.0, age=27)
        self.data = {"players": players, "player_asset_valuations": values,
                     "teams": [{"id": t, "abbrev": t.upper()} for t in ("tA", "tB", "tC", "tD", "tH")]}
        self.save = {"meta": {"season": "2027-28", "user_team_id": "tH"}, "state": {"current_date": "2028-06-29"},
                     "free_agent_player_ids": ["S", "Y", "Z", "h1"], "free_agent_offers": [],
                     "re_signing_rights": [{"player_id": "S", "team_id": "tD", "season": "2027-28"},
                                           {"player_id": "h1", "team_id": "tB", "season": "2027-28"}],
                     "team_plans": {}}
        payrolls = {
            "tA": payroll(cap_room=30 * M),
            "tB": payroll(cap_room=-10 * M, tax_payroll=120 * M, roster_count=12,
                          holds=[{"player_id": "h1", "amount": 30 * M, "kind": "full_bird"}],
                          players=[{"player_id": "d1", "salary": 8 * M}]),
            "tC": payroll(cap_room=40 * M),
            "tD": payroll(cap_room=50 * M),
        }
        asks = {"S": 25.0, "Y": 22.0, "Z": 24.0}
        phases = {"tA": "peak", "tB": "entering", "tC": "rebuilding", "tD": "peak"}
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        for target, kwargs in (
            ("nba_gm_data.save.canonical_with_save", {"return_value": self.data}),
            ("nba_gm_data.transactions.with_transaction_context", {"side_effect": lambda a: a}),
            ("nba_gm_data.save.human_controlled_team_ids", {"return_value": {"tH"}}),
            ("nba_gm_data.save.display_minutes_projection", {"side_effect": lambda p: float(p.get("minutes") or 0)}),
            ("nba_gm_data.transactions.fallback_asset_valuation", {"return_value": {}}),
            ("nba_gm_data.transactions.recently_traded_player_ids", {"return_value": set()}),
            ("nba_gm_data.cap_ledger.cap_year", {"return_value": "2028-29"}),
            ("nba_gm_data.cap_ledger.trade_blocked_player_ids", {"return_value": set()}),
            ("nba_gm_data.cap_ledger.team_payroll", {"side_effect": lambda a, s, tid, season, **k: payrolls[tid]}),
            ("nba_gm_data.offseason_decisions.restricted_player_ids", {"return_value": {}}),
            ("nba_gm_data.play.canonical_free_agent_market_by_id", {"return_value": {}}),
            ("nba_gm_data.payroll_plan.team_phase", {"side_effect": lambda a, s, tid: phases[tid]}),
            ("nba_gm_data.payroll_plan.payroll_check", {"return_value": {"ok": True}}),
            ("nba_gm_data.contract_ai.signing_fit_score", {"return_value": 80.0}),
            ("nba_gm_data.front_office.office", {"return_value": None}),
            ("nba_gm_data.summer_plans.market_price_millions", {"side_effect": lambda a, s, p, m: asks[p["id"]]}),
            ("nba_gm_data.summer_plans.plan_chance", {"return_value": 1.0}),
        ):
            self.stack.enter_context(patch(target, **kwargs))

    def test_one_target_per_team_and_one_planner_per_target_by_the_cheapest_path(self):
        plans = sp.choose_plans({}, self.save, seed=7)["plans"]
        self.assertEqual({(p["abbrev"], p["target_id"], p["kind"]) for p in plans},
                         {("TA", "S", "room"), ("TC", "Y", "room"), ("TB", "Z", "clear")})
        clearing = next(p for p in plans if p["abbrev"] == "TB")
        self.assertEqual(clearing["renounce_ids"], ["h1"])
        self.assertEqual(clearing["dump_ids"], ["d1"])

    def test_his_old_team_never_plans_for_him_and_a_rebuilding_team_only_for_young_players(self):
        log = []
        sp.choose_plans({}, self.save, seed=7, log=log)
        self.assertFalse(any(row["team"] == "TD" and row["target"] == "S" for row in log))
        self.assertFalse(any(row["team"] == "TC" and row["target"] in {"S", "Z"} for row in log))

    def test_the_owner_judges_the_payroll_the_path_leaves(self):
        seen = []

        def check(active, save, tid, season, **kwargs):
            seen.append((tid, kwargs.get("remove_salary")))
            return {"ok": tid != "tB", "reason": "tax_cost_above_owner_budget"}
        with patch("nba_gm_data.payroll_plan.payroll_check", side_effect=check):
            plans = sp.choose_plans({}, self.save, seed=7)["plans"]
        self.assertIn(("tB", 8 * M), seen)              # the dumped salary leaves before the owner looks
        self.assertNotIn("TB", {p["abbrev"] for p in plans})

    def test_a_marginal_upgrade_is_not_worth_clearing_salary(self):
        with patch("nba_gm_data.contract_ai.signing_fit_score", return_value=60.0):
            plans = sp.choose_plans({}, self.save, seed=7)["plans"]
        self.assertNotIn("clear", {p["kind"] for p in plans})
        self.assertIn("room", {p["kind"] for p in plans})   # keeping room it already has costs nothing


class CarryOutTests(unittest.TestCase):
    def test_a_failed_dump_renounces_nothing_and_falls_back_to_a_sign_and_trade(self):
        save = {"meta": {"season": "2027-28"}, "state": {"current_date": "2028-06-29"}}
        plan = {"team_id": "tB", "abbrev": "TB", "target_id": "Z", "target_name": "Z", "kind": "clear",
                "renounce_ids": ["h1"], "dump_ids": ["d1"], "rights_team_id": "tD"}
        with patch("nba_gm_data.summer_plans.salary_dump", return_value=None), \
                patch("nba_gm_data.cap_ledger.renounce") as renounce, \
                patch("nba_gm_data.cap_ledger.cap_year", return_value="2028-29"), \
                patch("nba_gm_data.save.canonical_with_save", return_value={}), \
                patch("nba_gm_data.cap_ledger.team_payroll", return_value={"cap_room": -10 * M}):
            sp.carry_out({}, save, plan, [plan])
        renounce.assert_not_called()
        self.assertEqual(plan["kind"], "sign_and_trade")
        self.assertEqual(plan["status"], "live")

    def test_plan_summer_runs_once_a_summer_and_not_at_all_when_switched_off(self):
        save = {"version": None, "meta": {"season": "2027-28"}, "state": {"current_date": "2028-06-29"}}
        made = {"plans": [{"team_id": "tA", "kind": "room"}], "considered": 3}
        with patch("nba_gm_data.save.is_league_save", return_value=True), \
                patch("nba_gm_data.summer_plans.choose_plans", return_value=made) as choose, \
                patch("nba_gm_data.summer_plans.carry_out", side_effect=lambda c, s, p, a, **k: p):
            with patch.object(sp, "ENABLED", False):
                self.assertIsNone(sp.plan_summer({}, save))
            first = sp.plan_summer({}, save)
            second = sp.plan_summer({}, save)
        self.assertEqual(choose.call_count, 1)
        self.assertIs(first, second)
        self.assertEqual(save["summer_plans"]["2028"]["considered"], 3)


class MarketHookTests(unittest.TestCase):
    def setUp(self):
        self.save = {
            "meta": {"season": "2027-28"}, "free_agency_state": {"day": 1},
            "free_agent_player_ids": ["T", "O", "own"], "free_agent_offers": [],
            "re_signing_rights": [{"player_id": "own", "team_id": "tA"}],
            "summer_plans": {"2028": {"plans": [
                {"team_id": "tA", "target_id": "T", "kind": "clear", "status": "live"},
                {"team_id": "tS", "target_id": "O", "kind": "sign_and_trade", "status": "live"}]}},
        }
        self.scored = [(50.0, {"id": "tA"}), (60.0, {"id": "tB"}), (55.0, {"id": "tS"})]

    def test_the_planner_bids_first_on_its_target(self):
        ordered = sp.order_suitors(self.save, {"id": "T"}, self.scored)
        self.assertEqual(max(ordered, key=lambda r: r[0])[1]["id"], "tA")

    def test_a_planner_holding_room_stays_out_of_other_markets_but_keeps_its_own_free_agents(self):
        others = [t["id"] for _, t in sp.order_suitors(self.save, {"id": "O"}, self.scored)]
        self.assertNotIn("tA", others)
        self.assertIn("tS", others)          # a sign-and-trade planner holds no room
        own = [t["id"] for _, t in sp.order_suitors(self.save, {"id": "own"}, self.scored)]
        self.assertIn("tA", own)

    def test_the_guard_ends_after_the_first_market_days_or_when_the_target_signs(self):
        self.save["free_agency_state"]["day"] = sp.GUARD_DAYS + 1
        self.assertEqual(sp.order_suitors(self.save, {"id": "O"}, self.scored), self.scored)
        self.save["free_agency_state"]["day"] = 1
        self.save["free_agent_offers"] = [{"player_id": "T", "status": "accepted"}]
        self.assertEqual(sp.guarded_planners(self.save), {})

    def test_sign_and_trade_planner_and_the_off_switch(self):
        self.assertEqual(sp.sign_and_trade_planner(self.save, "O"), "tS")
        self.assertIsNone(sp.sign_and_trade_planner(self.save, "T"))
        with patch.object(sp, "ENABLED", False):
            self.assertIsNone(sp.sign_and_trade_planner(self.save, "O"))
            self.assertEqual(sp.order_suitors(self.save, {"id": "O"}, self.scored), self.scored)


if __name__ == "__main__":
    unittest.main()
