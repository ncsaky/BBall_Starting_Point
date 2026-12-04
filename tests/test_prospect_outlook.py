"""A prospect's overall today, floor, expected peak and ceiling are on the players' own overall scale (playtest, Dec 4 2026:
ceilings went past 100 and floors sat below today's overall)."""
import statistics
import unittest
from pathlib import Path
from types import SimpleNamespace

from nba_gm_data import draft, draft_scouting, ratings_model
from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.impact_value import display_rating, player_impact
from nba_gm_data.prospect_cards import GROWTH, career_growth, prospect_rating_projection

ROOT = Path(__file__).resolve().parents[1]


class ProspectOutlookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = load_app_canonical(ROOT)
        cls.league = {**source, "players": [dict(p) for p in source["players"]], "traits": [dict(t) for t in source["traits"]]}
        cls.prospects = [p for p in cls.league["draft_prospects"] if str(p["draft_year"]) == "2027"]
        traits = {}
        for row in cls.league["draft_prospect_traits"]:
            traits.setdefault(row["prospect_id"], []).append(row)
        # The same class, signed: what each player really enters the league as.
        for p in cls.prospects:
            onboarding = {"draft_year": "2027", "overall_pick": p["rank"], "name": p["name"], "source_ids": p.get("source_ids")}
            player = draft.rookie_player_record(onboarding, p, {"id": "team_x"}, SimpleNamespace(id=None))
            player["id"] = "signed:" + p["id"]
            cls.league["players"].append(player)
            cls.league["traits"] += draft.rookie_trait_records(player, p, traits[p["id"]])
        ratings_model.install_inputs_model(cls.league, ROOT)
        team = cls.league["teams"][0]["id"]
        reports = draft_scouting.class_scouting(cls.league, "2027", 0)["reports"][team]
        cls.shown = {p["id"]: prospect_rating_projection(cls.league, p, reports[p["id"]], 50) for p in cls.prospects}

    def test_every_range_starts_at_todays_overall_and_stays_under_100(self):
        for row in self.shown.values():
            self.assertLessEqual(row["now"], row["floor"])
            self.assertLess(row["floor"], row["potential"])
            self.assertLess(row["potential"], row["ceiling"])
            self.assertLess(row["ceiling"], 100)
        # Not a clamp: the best ceilings stay apart.
        best = sorted((row["ceiling"] for row in self.shown.values()), reverse=True)[:10]
        self.assertGreater(len(set(best)), 6)

    def test_today_is_the_overall_he_would_enter_the_league_with(self):
        misses = {"top": [], "rest": []}
        for p in self.prospects:
            exact = prospect_rating_projection(self.league, p, {}, 100)["now"]
            signed = next(row for row in self.league["players"] if row["id"] == "signed:" + p["id"])
            entered = display_rating("overall", player_impact(self.league, signed)["overall"])
            misses["top" if p["rank"] <= 14 else "rest"].append(exact - entered)
        for group, values in misses.items():
            self.assertLess(abs(statistics.mean(values)), 1.5, group)

    def test_rating_a_prospect_leaves_nothing_in_the_players_store(self):
        self.assertFalse([key for key in ratings_model._GENERATED_CACHE if str(key[0]).startswith("prospect-preview:")])

    def test_thin_scouting_widens_the_range(self):
        p = min(self.prospects, key=lambda row: row["rank"])
        def width(half):
            row = prospect_rating_projection(self.league, p, {"estimated_potential": {"low": 80 - half, "mid": 80, "high": 80 + half}}, 50)
            return row["ceiling"] - row["floor"]
        self.assertGreater(width(8), width(1) + 1)

    def test_growth_table_keeps_its_order_and_never_shrinks_a_player(self):
        for poor, average, great in zip(*GROWTH.values()):
            self.assertTrue(0 < poor < average < great)
        self.assertGreater(career_growth("average", 80, 19), career_growth("average", 80, 22))
        for line in GROWTH.values():
            self.assertEqual(list(line), sorted(line))


if __name__ == "__main__":
    unittest.main()
