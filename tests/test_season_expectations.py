import copy
import unittest

from nba_gm_data.season_expectations import biggest_surprise, on_pace, with_recap_slide


def record(wins, games=82):
    return {"wins": wins, "losses": games - wins}


def save_with(records, phase="draft_lottery"):
    return {
        "meta": {"season": "2028-29", "user_team_id": "team_c"},
        "state": {"phase": phase},
        "team_records": records,
        "staff_preseason_expectations": {"2028-29": {"team_a": 0.5, "team_b": 0.6, "team_c": 0.4}},
        "staff_season_review": {"2028-29": {"team_c": {"expected_wins": 29.6}}},
    }


def ref(team_id):
    return {"id": team_id, "abbrev": team_id[-1].upper()}


RECAP = {"season": "2028-29", "slides": [{"key": "champion"}, {"key": "standings"}, {"key": "awards"}]}


class SeasonExpectationsTest(unittest.TestCase):
    def setUp(self):
        self.save = save_with({"team_a": record(55), "team_b": record(30), "team_c": record(33)})

    def test_recap_slide_compares_forecast_with_wins_and_changes_nothing(self):
        before = copy.deepcopy(self.save)
        shown = with_recap_slide({}, self.save, RECAP, ref)
        self.assertEqual(self.save, before)
        self.assertEqual([row["key"] for row in shown["slides"]], ["champion", "standings", "expectations", "awards"])
        slide = shown["slides"][2]
        self.assertEqual([(r["team_id"], r["forecast"], r["diff"]) for r in slide["over"]], [("team_a", 41, 14)])
        self.assertEqual([(r["team_id"], r["diff"]) for r in slide["under"]], [("team_b", -19)])
        self.assertEqual((slide["mine"]["forecast"], slide["mine"]["diff"], slide["mine"]["judged"]), (33, 0, 30))
        self.assertEqual([row["key"] for row in with_recap_slide({}, self.save, shown, ref)["slides"]].count("expectations"), 1)

    def test_season_without_a_forecast_gets_no_slide(self):
        self.assertIs(with_recap_slide({}, self.save, {**RECAP, "season": "2020-21"}, ref)["slides"], RECAP["slides"])
        self.assertIsNone(biggest_surprise(self.save, "2020-21", self.save["team_records"]))

    def test_biggest_surprise(self):
        self.assertEqual(biggest_surprise(self.save, "2028-29", self.save["team_records"])["team_id"], "team_a")

    def test_pace_only_during_the_regular_season_after_ten_games(self):
        save = save_with({"team_a": record(15, 20)}, phase="regular_season")
        self.assertEqual(on_pace({}, save, "team_a"), {"pace": 62, "expected": 41, "forecast": 41, "diff": 21})
        self.assertIsNone(on_pace({}, save_with({"team_a": record(5, 9)}, phase="regular_season"), "team_a"))
        self.assertIsNone(on_pace({}, save_with({"team_a": record(15, 20)}), "team_a"))


if __name__ == "__main__":
    unittest.main()
