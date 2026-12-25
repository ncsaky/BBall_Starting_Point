import unittest

from nba_gm_data import cap_consequences, cap_ledger, frozen_picks
from nba_gm_data.frozen_picks import FROZEN_PICK_COST
from nba_gm_data.payroll_plan import payroll_check
from test_cap_ledger import league


class StatusTests(unittest.TestCase):
    def test_a_season_over_freezes_the_pick_seven_drafts_out(self):
        self.assertEqual(frozen_picks.statuses({"2027": ["a"]}), {"a": {"2034": "frozen"}})

    def test_over_again_twice_in_four_seasons_sends_it_to_the_end_of_the_round(self):
        history = {"2027": ["a"], "2028": ["a"], "2029": [], "2030": ["a"]}
        self.assertEqual(frozen_picks.statuses(history)["a"]["2034"], "slid")

    def test_three_seasons_under_free_it(self):
        history = {"2027": ["a"], "2028": [], "2029": ["a"], "2030": [], "2031": []}
        self.assertNotIn("2034", frozen_picks.statuses(history)["a"])

    def test_two_seasons_under_are_not_enough(self):
        self.assertEqual(frozen_picks.statuses({"2027": ["a"], "2028": [], "2029": []})["a"]["2034"], "frozen")


class PickTests(unittest.TestCase):
    table = {"a": {"2034": "frozen"}}

    def test_only_a_teams_own_first_round_pick_is_locked(self):
        own = {"season": "2034", "round": 1, "original_team_id": "a", "current_owner_team_id": "a"}
        frozen_picks.mark(own, self.table)
        self.assertTrue(own["_obligation_locked"])
        for other in ({**own, "round": 2}, {**own, "current_owner_team_id": "b"}, {**own, "season": "2033"}):
            other.pop("_obligation_locked")
            frozen_picks.mark(other, self.table)
            self.assertNotIn("_apron_frozen", other)

    def test_the_teams_own_lists_can_tell_a_frozen_pick_apart(self):
        from nba_gm_data.app_actions import draft_asset_pick_payload
        own = {"id": "p", "season": "2034", "round": 1, "original_team_id": "a", "current_owner_team_id": "a"}
        frozen_picks.mark(own, self.table)
        shown = draft_asset_pick_payload({"teams": [{"id": "a", "abbrev": "AAA"}]}, own, "neutral")
        self.assertTrue(shown["frozen"])
        self.assertIn("frozen (second apron)", shown["label"])

    def test_a_slid_pick_goes_last_in_round_one(self):
        order = {"draft_order": [
            {"round": 1, "overall_pick": n, "original_team_id": t, "current_owner_team_id": t}
            for n, t in enumerate(["x", "a", "y"], start=1)]}
        frozen_picks.move_to_end(order, {"2027": ["a"], "2028": ["a"], "2029": ["a"]}, "2034")
        self.assertEqual([(r["overall_pick"], r["original_team_id"]) for r in order["draft_order"]],
                         [(1, "x"), (2, "y"), (3, "a")])


class WarningTests(unittest.TestCase):
    def standing(self, payroll):
        return {"can": {}, "hard_cap": None, "apron_payroll": payroll, "second_apron": 221e6, "frozen_year": 2034,
                "tax_bill": 0.0}

    def test_a_move_that_leaves_the_team_over_names_the_pick(self):
        said = cap_consequences.note(self.standing(218e6), self.standing(224e6))
        self.assertIn("Over the second apron. Finish the season there and your 2034 first-round pick is frozen.", said["lines"])

    def test_nothing_about_picks_under_the_line(self):
        self.assertIsNone(cap_consequences.note(self.standing(200e6), self.standing(210e6)))

class NewsTests(unittest.TestCase):
    def test_the_line_is_in_the_league_feed_the_screens_read(self):
        from nba_gm_data.save import league_event_kind_matches
        self.assertTrue(league_event_kind_matches({"kind": "second_apron"}, "transactions"))


class ComputerTeamTests(unittest.TestCase):
    def check(self, payroll, add, minutes=0.0):
        save = {"meta": {"season": "2027-28", "user_team_id": "human"}, "state": {"current_date": "2027-07-10"}}
        return payroll_check(league(payroll), save, "t", "2027-28", add_salary=add, minutes=minutes, kind="signing")

    def test_a_team_already_over_the_line_can_still_fill_its_roster_with_a_minimum_player(self):
        check = self.check(260e6, 2.25e6)
        self.assertTrue(check["ok"], check)
        self.assertEqual(check["frozen_pick"], 0.0)

    def test_the_frozen_pick_is_charged_only_by_the_move_that_crosses_the_line(self):
        line = cap_ledger.cap_lines_for_season("2027-28")["second_apron"]
        self.assertEqual(self.check(line - 5e6, 20e6)["frozen_pick"], FROZEN_PICK_COST)
        self.assertEqual(self.check(line + 5e6, 20e6)["frozen_pick"], 0.0)


class BoughtOutTests(unittest.TestCase):
    def save(self, salary, date="2027-02-01"):
        return {"meta": {"season": "2026-27"}, "waiver_wire": [
            {"player_id": "p", "date": date, "contract": {"seasons": [{"season": "2026-27", "salary": salary}]}}]}

    def test_only_a_salary_above_the_mid_level_waived_this_season_counts(self):
        self.assertEqual(cap_ledger.bought_out_salary(self.save(30e6), "p", "2026-27"), 30e6)
        self.assertEqual(cap_ledger.bought_out_salary(self.save(10e6), "p", "2026-27"), 0.0)
        self.assertEqual(cap_ledger.bought_out_salary(self.save(30e6, "2026-10-10"), "p", "2026-27"), 0.0,
                         "waived before opening night")
        self.assertEqual(cap_ledger.bought_out_salary(self.save(30e6), "p", "2027-28"), 0.0)

    def quote(self, payroll):
        save = {"meta": {"season": "2027-28", "user_team_id": "t"},
                "state": {"current_date": "2028-01-15", "phase": "regular_season"},
                "waiver_wire": [{"player_id": "fa", "date": "2028-01-10",
                                 "contract": {"seasons": [{"season": "2027-28", "salary": 30e6}]}}]}
        player = {"id": "fa", "name": "Free Agent", "age": 30, "draft_year": 2018, "team_id": None}
        return cap_ledger.quote(league(payroll), save, "t", player, 4e6, 1, season="2027-28", bird=None,
                                today="2028-01-15")

    def test_under_the_first_apron_he_can_sign_and_hard_caps_the_team(self):
        quote = self.quote(150e6)
        self.assertTrue(quote["ok"], quote.get("message"))
        self.assertEqual(quote["payment"]["hard_cap"], "first_apron")
        self.assertIn("first apron", quote["locks"])

    def test_over_the_first_apron_nobody_can_sign_him(self):
        quote = self.quote(240e6)
        self.assertFalse(quote["ok"])
        self.assertIn("first apron", quote["message"] + " ".join(r["reason"] for r in quote["routes"]))


if __name__ == "__main__":
    unittest.main()
