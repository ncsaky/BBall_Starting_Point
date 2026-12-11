"""UI note Dec 11 ("Why can't I afford his number?"): the talks page names the rule that caps an extension's first
season. Noah Penda (Oct 3, 2027): a $2.5M salary, so the cap is 140% of the league's average salary ($22.44M), not
the team's payroll; the screen's own check is in tests/contract_talks.test.cjs."""
from __future__ import annotations

import unittest

from nba_gm_data import contract_talks as ct
from nba_gm_data.cap_rules import AVERAGE_SALARY_CAP_SHARE, cap_lines_for_season
from nba_gm_data.contract_ai import (EXTENSION_FIRST_YEAR_SHARE, extension_first_year_limit,
                                     extension_first_year_rule)

START = "2029-30"


def contract(salary_millions: float) -> dict:
    return {"seasons": [{"season": "2028-29", "salary": salary_millions * 1_000_000}]}


class FirstYearRuleTests(unittest.TestCase):
    player = {"id": "p", "age": 23, "experience": 4, "draft_year": 2025}

    def test_a_low_salary_is_capped_by_the_average_salary(self):
        rule = extension_first_year_rule(contract(2.7), self.player, START)
        self.assertEqual(rule, "140% of the league's average salary")
        average = cap_lines_for_season(START)["salary_cap"] * AVERAGE_SALARY_CAP_SHARE
        self.assertAlmostEqual(extension_first_year_limit(contract(2.7), self.player, START),
                               EXTENSION_FIRST_YEAR_SHARE * average)

    def test_a_salary_above_the_average_is_capped_by_his_own(self):
        average = cap_lines_for_season(START)["salary_cap"] * AVERAGE_SALARY_CAP_SHARE / 1_000_000
        self.assertEqual(extension_first_year_rule(contract(average + 3.0), self.player, START),
                         "140% of his current salary")

    def test_rookie_scale_and_designated_deals_name_the_maximum(self):
        self.assertEqual(extension_first_year_rule(contract(10.0), self.player, START, "rookie_scale"), "his maximum salary")
        self.assertEqual(extension_first_year_rule(contract(10.0), self.player, START, "veteran", 0.35),
                         "his designated maximum salary")


class LimitNoteTests(unittest.TestCase):
    record = {"kind": "extension", "ranges": {"1": [22.6, 25.5], "2": [21.4, 24.2], "3": [20.1, 22.9]}}

    def facts(self, maxima: dict, limit: float = 22.44) -> dict:
        return {"max_aav_by_path": {"flat": maxima}, "first_year_limit": limit,
                "first_year_rule": "140% of the league's average salary"}

    def test_the_first_year_limit_is_named_when_it_binds(self):
        note = ct.limit_note(self.record, self.facts({"1": 22.44, "2": 22.44, "3": 22.44}))
        self.assertEqual(note, "The rules let an extension's first season pay at most $22.4M: "
                               "140% of the league's average salary.")

    def test_hard_cap_room_is_named_when_it_binds(self):
        note = ct.limit_note(self.record, self.facts({"1": 12.0, "2": 9.5, "3": 8.0}))
        self.assertEqual(note, "Your room under the hard cap lets his first season pay at most $12.0M.")

    def test_free_agents_get_no_note(self):
        self.assertIsNone(ct.limit_note({**self.record, "kind": "free_agent"}, self.facts({"1": 22.44})))


if __name__ == "__main__":
    unittest.main()
