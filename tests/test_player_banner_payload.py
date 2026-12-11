"""The player card banner's trophy case (UI note 11) and current injury (UI note 10)."""
import json
from pathlib import Path
import unittest

from nba_gm_data.app_actions import current_injury
from nba_gm_data.franchise_ties import LEDGER_KEY
from nba_gm_data.hall_of_fame import TROPHY_ORDER, trophy_case

ROOT = Path(__file__).resolve().parents[1]
UNIVERSE = ROOT / "data/canonical/universe_2026_27_offseason.json"
CURRY = "player_gsw-stephen-curry"


@unittest.skipUnless(UNIVERSE.exists() and (ROOT / "data/research/nba_awards_2004_2026.json").exists(),
                     "league or awards file missing")
class TrophyCaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.curry = next(p for p in json.loads(UNIVERSE.read_text())["players"] if p["id"] == CURRY)

    def save(self):
        return {
            "meta": {"season": "2026-27"},
            "league_awards": [
                {"award": "DPOY", "player_id": CURRY, "season": "2026-27"},
                {"award": "ALL_ROOKIE_1", "player_id": CURRY, "season": "2026-27"},
                {"award": "MVP", "player_id": "someone_else", "season": "2026-27"},
            ],
            LEDGER_KEY: {"2026-27": {"champion": "GSW", "teams": {CURRY: "GSW"}}},
        }

    def test_real_honours_and_the_saves_own(self):
        rows = trophy_case(self.save(), self.curry)
        pairs = {(row["code"], row["season"]) for row in rows}
        for real in [("TITLE", "2014-15"), ("TITLE", "2021-22"), ("MVP", "2014-15"), ("MVP", "2015-16"),
                     ("FMVP", "2021-22"), ("ALL_NBA_1", "2015-16")]:
            self.assertIn(real, pairs)
        self.assertIn(("DPOY", "2026-27"), pairs, "an award won in the save")
        self.assertIn(("TITLE", "2026-27"), pairs, "a title won in the save")
        self.assertNotIn(("MVP", "2026-27"), pairs, "someone else's award")
        self.assertFalse(any(code.startswith("ALL_ROOKIE") for code, _ in pairs), "All-Rookie teams are left out")

    def test_biggest_honour_first_then_oldest_first(self):
        rows = trophy_case(self.save(), self.curry)
        rank = {code: index for index, code in enumerate(TROPHY_ORDER)}
        keys = [(rank[row["code"]], row["season"]) for row in rows]
        self.assertEqual(keys, sorted(keys))
        self.assertEqual(rows, trophy_case(self.save(), self.curry), "same answer every time")

    def test_a_player_with_nothing_has_an_empty_case(self):
        self.assertEqual(trophy_case({"meta": {"season": "2026-27"}}, {"id": "x", "name": "Nobody Real"}), [])


class CurrentInjuryTests(unittest.TestCase):
    def save(self, today):
        return {"state": {"current_date": today}, "injury_events": [
            {"player_id": "p1", "start_date": "2027-11-20", "return_date": "2027-12-11", "diagnosis": "knee sprain",
             "severity": "minor"},
            {"player_id": "p2", "start_date": "2027-10-01", "return_date": "2027-10-20", "diagnosis": "ankle sprain"},
        ]}

    def test_out_today_with_return_and_games(self):
        injury = current_injury(self.save("2027-12-03"), "p1")
        self.assertEqual(injury, {"label": "Knee sprain", "return_date": "2027-12-11", "games_left": 3,
                                  "severity": "minor"})

    def test_healed_or_never_hurt(self):
        self.assertIsNone(current_injury(self.save("2027-12-03"), "p2"), "back since October")
        self.assertIsNone(current_injury(self.save("2027-12-11"), "p1"), "his return day: available")
        self.assertIsNone(current_injury(self.save("2027-12-03"), "p3"))

    def test_one_day_left_still_counts_one_game(self):
        self.assertEqual(current_injury(self.save("2027-12-10"), "p1")["games_left"], 1)


if __name__ == "__main__":
    unittest.main()
