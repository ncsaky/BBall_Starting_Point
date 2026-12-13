"""The picker gets the same unrounded money that powers the trade check."""
import unittest

from nba_gm_data import transactions as tx
from nba_gm_data.trade_payroll import builder_payroll


class TradePayrollTests(unittest.TestCase):
    def setUp(self):
        self.rows = [{"kind": "player", "id": "p"}]
        self.data = {
            "meta": {"active_season": "2026-27", "current_date": "2026-10-17"},
            "players": [{"id": "p", "team_id": "a"}],
            "contracts": [{"player_id": "p", "team_id": "a", "_active_season": "2026-27",
                           "seasons": [{"season": "2026-27", "salary": 4_654_920,
                                        "guaranteed_salary": 2_000_001, "guarantee_date": "2027-01-10"},
                                       {"season": "2027-28", "salary": 5_300_111}]}],
            "triggered_hard_caps": {"a": 210_000_000},
        }

    def test_credit_is_not_the_value_rounded_for_the_player_table(self):
        facts = builder_payroll(self.data, "a", self.rows)
        pay = self.rows[0]["trade_pay"]
        self.assertEqual(pay["salary"], 4_654_920)
        self.assertEqual(pay["credit"], 2_000_001)
        self.assertEqual(facts["payroll"], pay["salary"])
        self.assertEqual(pay["future"], [5_300_111, 0, 0])
        self.assertEqual(facts["future"][0]["payroll"], pay["future"][0])
        self.assertEqual(facts["future"][2]["season"], "2029-30")
        self.data["meta"]["current_date"] = "2027-01-10"
        builder_payroll(self.data, "a", self.rows)
        self.assertEqual(self.rows[0]["trade_pay"]["credit"], pay["salary"])

    def test_only_computer_teams_need_fill_room_and_a_temporary_roster_ceiling(self):
        facts = builder_payroll(self.data, "a", self.rows)
        self.assertEqual(facts["reserve"]["active"], 1)
        self.assertGreater(facts["reserve"]["salary"], 0)
        self.assertEqual(facts["maximum"], 24)
        self.data["_human_team_ids"] = ["a"]
        human = builder_payroll(self.data, "a", self.rows)
        self.assertIsNone(human["reserve"])
        self.assertIsNone(human["maximum"])
        self.assertEqual(human["triggered"], facts["triggered"])

    def test_unknown_waived_money_and_unresolved_salary_stay_unknown(self):
        self.data["waived_salary_obligations"] = [
            {"team_id": "a", "seasons": [{"season": "2028-29", "salary": None}]}
        ]
        self.data["contracts"] = []
        facts = builder_payroll(self.data, "a", self.rows)
        self.assertTrue(facts["unresolved"])
        self.assertIsNone(self.rows[0]["trade_pay"]["salary"])
        self.assertEqual(facts["payroll"], tx.team_current_salary_total(self.data, "a"))
