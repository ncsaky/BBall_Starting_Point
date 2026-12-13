"""ROLE-FEEL: the minutes sliders' forecast of what a player says about his minutes (player_people.role_forecast).

The cases live in tests/fixtures/role_feel_cases.json so the page's copy of the forecast (home-depth.js roleForecast,
tests/role_feel.test.cjs) is held to the same answers."""
from __future__ import annotations

import json
import unittest
from pathlib import Path

from nba_gm_data.player_people import STORE_KEY, role_forecast, role_outlook, role_rules

CASES = json.loads((Path(__file__).parent / "fixtures" / "role_feel_cases.json").read_text())


class RoleForecastTest(unittest.TestCase):
    def test_rules_are_the_ladders_own(self) -> None:
        self.assertEqual(CASES["rules"], role_rules())

    def test_cases(self) -> None:
        for case in CASES["cases"]:
            with self.subTest(case["name"]):
                got = role_forecast(case["outlook"], case["minutes"], CASES["dates"], case.get("today", CASES["today"]),
                                    CASES["season_end"], CASES["rules"])
                self.assertEqual(got, case["expect"])

    def test_more_minutes_never_bring_a_word_sooner(self) -> None:
        outlook = CASES["cases"][0]["outlook"]
        months = []
        for minutes in range(0, 49, 4):
            got = role_forecast(outlook, minutes, CASES["dates"], CASES["today"], CASES["season_end"])
            months.append(got["month"] if got["kind"] == "word" else "9999-99")
        self.assertEqual(months, sorted(months))


class RoleOutlookTest(unittest.TestCase):
    def save(self, ladder: dict) -> dict:
        return {"player_people": {"expected_minutes": {"p1": 12.0}, "ladder": {"p1": ladder}},
                "player_morale": {"p1": {"role_satisfaction": 41.5}}}

    def test_reads_the_save(self) -> None:
        player = {"id": "p1", "age": 26}
        row = role_outlook({"players": [player]}, self.save({"team_id": "t1", "stage": "restless", "months": 1,
                                                              "concern": "role"}), player, "t1")
        self.assertEqual((row["expects"], row["now"], row["stage"], row["about"], row["months"]),
                         (12.0, 41.5, "restless", "role", 1))
        self.assertEqual(row["top"], 1)          # a bench player stops at a word with his agent
        self.assertTrue(row["speaks"])

    def test_a_ladder_from_his_old_team_does_not_count(self) -> None:
        player = {"id": "p1", "age": 26}
        row = role_outlook({"players": [player]}, self.save({"team_id": "t9", "stage": "unhappy", "months": 3,
                                                              "concern": "role"}), player, "t1")
        self.assertEqual((row["stage"], row["about"], row["months"]), ("content", None, 0))

    def test_no_expectation_yet(self) -> None:
        save = self.save({})
        save[STORE_KEY]["expected_minutes"] = {}
        self.assertIsNone(role_outlook({"players": []}, save, {"id": "p1"}, "t1"))


if __name__ == "__main__":
    unittest.main()
