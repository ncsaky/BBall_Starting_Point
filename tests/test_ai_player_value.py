"""AI-PLAYER-VALUE (2026-11-30): injured players' injury exposure, and development upside from the engine's growth."""
import unittest
from pathlib import Path

from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.development_outlook import expected_overall_change
from nba_gm_data.injury_model import health_risk_scores
from nba_gm_data.transactions import (_UPSIDE_CACHE, _age_only_development_upside, _upside_forecast_start,
                                      expected_development_gain, player_development_upside, player_health_risk)

ROOT = Path(__file__).resolve().parents[1]


class AIPlayerValueTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.players = {p["name"]: p for p in cls.canonical["players"]}

    def _with_player(self, name, **fields):
        league = dict(self.canonical)
        league["players"] = [{**p, **fields} if p["name"] == name else p for p in self.canonical["players"]]
        return league, next(p for p in league["players"] if p["name"] == name)["id"]

    def test_injured_player_is_exposed_at_his_healthy_minutes(self):
        profiles = {p["player_id"]: p for p in self.canonical.get("player_health_profiles", [])}
        legacy = {p["id"]: player_health_risk(profiles.get(p["id"], {}), {}) for p in self.canonical["players"] if p.get("id")}
        playing, pid = self._with_player("Kristaps Porziņģis", minutes_projection=26.0)
        out, _ = self._with_player("Kristaps Porziņģis", minutes_projection=0.0, _trade_value_minutes_projection=26.0)
        benched, _ = self._with_player("Kristaps Porziņģis", minutes_projection=0.0)
        self.assertEqual(health_risk_scores(out, legacy)[pid], health_risk_scores(playing, legacy)[pid])
        self.assertLess(health_risk_scores(benched, legacy)[pid], health_risk_scores(out, legacy)[pid])

    def test_upside_is_the_engine_expected_growth_to_25(self):
        player = self.players["Cooper Flagg"]
        age = float(player["age"])
        months = int(round(min(60, max(3, (25.0 - age) * 12))))
        # The monthly forecast on the full record; the upside uses quarterly steps on the fields the model reads.
        expected = expected_overall_change(self.canonical, player, months, start_month=_upside_forecast_start(self.canonical))
        self.assertGreater(expected, 0.0)
        self.assertAlmostEqual(player_development_upside(player, age, {}, self.canonical), expected, delta=0.3)
        self.assertEqual(player_development_upside({**player, "age": 25.0}, 25.0, {}, self.canonical), 0.0)

    def test_upside_is_cached_and_follows_the_player(self):
        player = self.players["Cooper Flagg"]
        first = expected_development_gain(self.canonical, player, float(player["age"]), {})
        size = len(_UPSIDE_CACHE)
        self.assertEqual(expected_development_gain(self.canonical, player, float(player["age"]), {}), first)
        self.assertEqual(len(_UPSIDE_CACHE), size)
        older = expected_development_gain(self.canonical, {**player, "age": 24.0}, 24.0, {})
        self.assertLess(older, first)      # less runway, less growth

    def test_veterans_have_none_and_no_league_keeps_the_age_rule(self):
        veteran = self.players["Paul George"]
        self.assertEqual(player_development_upside(veteran, float(veteran["age"]), {}, self.canonical), 0.0)
        young = self.players["Cooper Flagg"]
        features = {"impact": 60.0}
        self.assertEqual(player_development_upside(young, 19.0, features), _age_only_development_upside(young, 19.0, features))


if __name__ == "__main__":
    unittest.main()
