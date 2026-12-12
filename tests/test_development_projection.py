"""The Player Development graph shows the growth the season's development really gives (DEV-GRAPH, 2026-11-30).

In new ratings the card's OVR reads the 94 inputs. The graph's preview used to hand the card raised hidden ratings
without moving the inputs, so every young player's line stayed flat (a 19-year-old: 73.0, 73.2, 73.2, 73.0, 73.2).
The graph's middle line is now the engine's own healthy forecast (the one the AI's development upside reads), routed
through the inputs as real development is and valued with the card's OVR; the seven role scenarios give the range.
"""
import json
import statistics
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data import ratings_model as rm
from nba_gm_data.development_outlook import expected_display_path, expected_overall_change, future_ratings
from nba_gm_data.extension_analysis import OUTLOOK_ROLE_MINUTES, ability_projection, outlook_minutes
from nba_gm_data.health import advance_development
from nba_gm_data.save import apply_development_events, display_ratings_for_traits, player_display_attribute_summary

ROOT = Path(__file__).resolve().parents[1]
INPUTS = ROOT / rm.INPUTS_FILE
UNIVERSE = ROOT / "data/canonical/universe_2026_27_offseason.json"
START = "2026-10-20"
MONTHS = ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06",
          "2027-07", "2027-08", "2027-09", "2027-10"]


@unittest.skipUnless((INPUTS.exists() or INPUTS.with_name(INPUTS.name + ".gz").exists()) and UNIVERSE.exists(),
                     "player inputs file not built yet")
class DevelopmentProjectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.active = json.loads(UNIVERSE.read_text())
        rm.install_inputs_model(cls.active, ROOT)
        cls.active["meta"]["current_date"] = START
        players = [p for p in cls.active["players"] if p.get("team_id") and not p.get("_inactive_player")
                   and float(p.get("age") or 99) <= 21 and float(p.get("minutes_projection") or 0) >= 24
                   and rm.effective_inputs(cls.active, p["id"]) is not None]
        players.sort(key=lambda p: (-float(p.get("minutes_projection") or 0), p["id"]))
        cls.sample = players[:10]
        cls.now = {p["id"]: player_display_attribute_summary(cls.active, p["id"])["overall"] for p in cls.sample}
        cls.graph = {p["id"]: ability_projection(cls.active, p, 2026, 2029) for p in cls.sample}

    def real_year(self, seed):
        """Card OVR after the season's own monthly development (advance_development, applied through the inputs)
        over the same twelve months, for the sample alone; ages step in July as the save's do."""
        ids = {p["id"] for p in self.sample}
        league = {**self.active, "players": deepcopy(self.sample), rm.MODEL_KEY: deepcopy(self.active[rm.MODEL_KEY]),
                  "traits": [dict(t) for t in self.active["traits"] if t.get("player_id") in ids]}
        league.pop("_trait_values_by_player", None)
        for month in MONTHS:
            if month == "2027-07":
                for player in league["players"]:
                    player["age"] = float(player["age"]) + 1
            apply_development_events(league, advance_development(league, month, seed=seed)["events"])
        return {pid: player_display_attribute_summary(league, pid)["overall"] for pid in ids}

    def test_young_players_grow_on_the_graph(self):
        self.assertGreaterEqual(len(self.sample), 6)
        first_year = [self.graph[p["id"]][1]["overall"] - self.now[p["id"]] for p in self.sample]
        three_years = [self.graph[p["id"]][3]["overall"] - self.now[p["id"]] for p in self.sample]
        # The flat line this replaces moved young players by a few tenths a year.
        self.assertGreater(statistics.mean(first_year), 1.5, first_year)
        self.assertGreater(statistics.mean(three_years), 2 * statistics.mean(first_year) - 0.5, three_years)

    def test_middle_line_matches_a_year_of_real_development(self):
        """Real seasons carry good and bad years, so compare the group's average over two seeds."""
        gaps = []
        for seed in (7, 11):
            real = self.real_year(seed)
            gaps += [self.graph[p["id"]][1]["overall"] - real[p["id"]] for p in self.sample]
        self.assertLess(abs(statistics.mean(gaps)), 0.8, [round(g, 1) for g in gaps])

    def test_range_comes_from_the_scenarios_and_starts_at_the_card(self):
        for player in self.sample:
            path = self.graph[player["id"]]
            self.assertEqual(len(path), 4)
            self.assertEqual((path[0]["overall"], path[0]["low"], path[0]["high"]), (self.now[player["id"]],) * 3)
            for point in path[1:]:
                self.assertLessEqual(point["low"], point["overall"])
                self.assertLessEqual(point["overall"], point["high"])
        self.assertTrue(any(point["high"] - point["low"] >= 1.0 for player in self.sample
                            for point in self.graph[player["id"]][1:]))

    def test_middle_line_is_the_engines_forecast(self):
        """One forecast: the graph's middle line, and on the AI's scale the same routed growth."""
        for player in self.sample[:3]:
            path = self.graph[player["id"]]
            expected = expected_display_path(self.active, player, 3)
            self.assertEqual([point["overall"] for point in path[1:]], [round(x, 1) for x in expected])
        player = self.sample[0]
        self.assertGreater(expected_overall_change(self.active, player, 36), expected_overall_change(self.active, player, 12))

    def test_a_player_out_today_projects_at_his_healthy_minutes(self):
        player = self.sample[0]
        out = {**player, "minutes_projection": 0.0, "_trade_value_minutes_projection": player["minutes_projection"]}
        self.assertEqual(ability_projection(self.active, out, 2026, 2028),
                         ability_projection(self.active, player, 2026, 2028))

    def test_every_outlook_assumes_a_regular_role(self):
        # UI notes Dec 11: a 19-year-old No. 9 pick on 6 minutes a game showed a peak four points under his draft card's,
        # and the outlook moved with his minutes slider. Below a regular role it no longer reads his minutes; above it,
        # his bigger role still counts.
        player = self.sample[0]
        at = lambda minutes: ability_projection(self.active, {**player, "minutes_projection": minutes}, 2026, 2028)
        self.assertEqual(at(3.0), at(OUTLOOK_ROLE_MINUTES))
        self.assertEqual(at(12.0), at(OUTLOOK_ROLE_MINUTES))
        self.assertEqual(outlook_minutes({"minutes_projection": 3.0, "_market_role_minutes": 31.0}), 31.0)

    def test_the_range_sits_around_the_middle_line(self):
        # UI notes Dec 11: the scenarios' draws sat under the forecast for some young players, so the range's high side
        # was the middle line itself and Ceiling equalled Peak. The range is now their spread around the middle line.
        for player in self.sample:
            ahead = self.graph[player["id"]][1:]
            self.assertTrue(any(point["high"] > point["overall"] for point in ahead), (player["name"], ahead))
            self.assertTrue(any(point["low"] < point["overall"] for point in ahead), (player["name"], ahead))

    def test_no_growth_values_like_the_card(self):
        player = self.sample[0]
        future_model, traits = future_ratings(self.active, player, {})
        shown = display_ratings_for_traits({**self.active, rm.MODEL_KEY: future_model}, player, traits)
        self.assertEqual(shown["overall"], self.now[player["id"]])

    def test_future_ratings_leaves_the_save_alone(self):
        player = self.sample[0]
        before = deepcopy(self.active[rm.MODEL_KEY].get("input_deltas"))
        future_model, traits = future_ratings(self.active, player, {"shooting_range": 3.0, "handle_pressure": 2.0})
        self.assertEqual(self.active[rm.MODEL_KEY].get("input_deltas"), before)
        self.assertTrue(future_model["input_deltas"][player["id"]])

    def test_outside_new_ratings_there_is_no_input_routing(self):
        self.assertIsNone(future_ratings({"players": [], "traits": []}, self.sample[0], {"shooting_range": 1.0}))


if __name__ == "__main__":
    unittest.main()
