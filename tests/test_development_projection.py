"""The Player Development graph shows the growth the season's development really gives (DEV-GRAPH, 2026-11-30).

In new ratings the card's OVR reads the 94 inputs. The graph's preview used to hand the card raised hidden ratings
without moving the inputs, so every young player's line stayed flat (a 19-year-old: 73.0, 73.2, 73.2, 73.0, 73.2).
The preview now routes each year's growth through the inputs, as real development does, and values the result with
the card's OVR.
"""
import json
import statistics
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data import ratings_model as rm
from nba_gm_data.development_outlook import future_ratings
from nba_gm_data.extension_analysis import ability_projection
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
