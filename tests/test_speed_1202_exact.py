"""Exactness checks for the SPEED-1202 month-speed pass (docs/agents/tasks/speed-1202.md)."""
from __future__ import annotations

import random
import unittest

from nba_gm_data import impact_value
from nba_gm_data import save as sv
from nba_gm_data import sim

TRAITS = ["shooting_range", "rim_pressure", "passing_reads", "handle_pressure", "defensive_effort", "rim_deterrence",
          "offensive_rebounding", "scheme_iq", "foot_speed_lateral_agility", "shot_versatility", "release_speed",
          "portability", "screen_navigation", "stamina_cardio", "playoff_translation"]


def _league(rng: random.Random, size: int = 6, season: str = "2026-27") -> dict:
    players = [{"id": f"p{i:02d}", "team_id": "t1", "name": f"Player {i}", "position": rng.choice(["PG", "SF", "C"]),
                "height_inches": rng.choice([74, 78, 82]), "weight_lbs": 220, "age": 25,
                "minutes_projection": rng.choice([0, 12, 24, 33])} for i in range(size)]
    traits = [{"player_id": p["id"], "trait_key": key, "value": float(rng.randint(30, 90))}
              for p in players for key in TRAITS]
    return {"meta": {"current_date": "2026-11-20", "active_season": season}, "teams": [{"id": "t1", "abbrev": "ONE"}],
            "players": players, "traits": traits, "contracts": [], "_allow_internal_caches": True}


class AttributeSummaryMemoTests(unittest.TestCase):
    def setUp(self):
        sv._ATTRIBUTE_SUMMARY_MEMO.clear()

    def test_memo_hits_equal_fresh_summaries_across_league_views(self):
        rng = random.Random(5)
        base = _league(rng)
        for player in base["players"]:
            first = sv.player_attribute_summary(base, player["id"])
            view = dict(base, players=[dict(p) for p in base["players"]], traits=[dict(t) for t in base["traits"]])
            self.assertEqual(sv.player_attribute_summary(view, player["id"]), first)
            self.assertEqual(first, sv._uncached_player_attribute_summary(view, player["id"]))
        self.assertTrue(sv._ATTRIBUTE_SUMMARY_MEMO)

    def test_every_input_change_is_a_miss(self):
        rng = random.Random(8)
        base = _league(rng)
        pid = base["players"][1]["id"]
        sv.player_attribute_summary(base, pid)
        size = len(sv._ATTRIBUTE_SUMMARY_MEMO)
        variants = [
            dict(base, players=[dict(p, minutes_projection=36.0) if p["id"] == pid else p for p in base["players"]]),
            dict(base, traits=[dict(t, value=t["value"] + 4) if t["player_id"] == pid else t for t in base["traits"]]),
            dict(base, meta={**base["meta"], "active_season": "2028-29"}),   # the analysts' pull fades by season
            dict(base, players=[dict(p, wingspan_inches=90) if p["id"] == pid else p for p in base["players"]]),
        ]
        for league in variants:
            # A new league view, as canonical_with_save makes: no indexes carried over from the first one.
            league = {key: value for key, value in league.items() if not key.startswith("_") or key == "_allow_internal_caches"}
            self.assertEqual(sv.player_attribute_summary(league, pid), sv._uncached_player_attribute_summary(league, pid))
        self.assertEqual(len(sv._ATTRIBUTE_SUMMARY_MEMO), size + len(variants))

    def test_inputs_edited_in_place_are_a_miss(self):
        base = _league(random.Random(12))
        pid = base["players"][0]["id"]
        base["players"][0].update(position="C", height_inches=84)
        prior = {"playtype_weight": 0.5, "post_ppp": 1.0, "roll_ppp": 1.1, "anchors": {}}
        from nba_gm_data import offense
        base["meta"]["offense_model_version"] = offense.MODEL_VERSION
        base["meta"]["offensive_profiles"] = {pid: prior}
        sv.player_attribute_summary(base, pid)
        prior["post_ppp"] += 0.3        # edited in place, as the parity test does
        prior["roll_ppp"] += 0.3
        self.assertEqual(sv.player_attribute_summary(base, pid), sv._uncached_player_attribute_summary(base, pid))

    def test_returned_summaries_are_private_copies(self):
        base = _league(random.Random(2))
        pid = base["players"][0]["id"]
        first = sv.player_attribute_summary(base, pid)
        first["overall"] = -1.0
        self.assertNotEqual(sv.player_attribute_summary(base, pid)["overall"], -1.0)


class AnchorTableTests(unittest.TestCase):
    def test_default_table_matches_explicit_root(self):
        impact_value._ANCHORS.clear()
        default = impact_value.anchor_table()
        root = impact_value._DEFAULT_ROOT
        self.assertIs(impact_value.anchor_table(), default)
        self.assertEqual(impact_value.anchor_table(root), default)


class ScalarFeatureTests(unittest.TestCase):
    def test_scalar_features_equal_the_full_vector(self):
        """Contract pricing now reads the vector without court zones: every scalar value is the same as the full one."""
        rng = random.Random(13)
        base = _league(rng, size=8)
        for player in base["players"]:
            full = sim.player_feature_vector(base, player).features
            scalar = sim.player_feature_vector(base, player, include_spatial=False).features
            self.assertTrue(set(scalar) <= set(full))
            self.assertEqual({key: full[key] for key in scalar}, scalar)


class PredictionMemoTests(unittest.TestCase):
    def test_remembered_predictions_equal_fresh_ones(self):
        fit = impact_value.load_fit()
        if fit is None:
            self.skipTest("no impact fit in this checkout")
        impact_value._PREDICTIONS.clear()
        rng = random.Random(21)
        anchored = next(iter(impact_value.anchor_table()), "p00")
        for season in ("2026-27", "2029-30"):
            league = _league(rng, size=5, season=season)
            league["players"][0]["id"] = anchored
            for row in league["traits"][:len(TRAITS)]:
                row["player_id"] = anchored
            values = sv.trait_values_by_player(league)
            for player in league["players"]:
                traits = values.get(player["id"], {})
                fresh = impact_value.predict(fit, traits, player, impact_value._profile(league, player, traits),
                                             impact_value._inputs(league, player), impact_value.anchor_for(league, player))
                self.assertEqual(impact_value._remembered_prediction(league, fit, player, traits), fresh)
                self.assertEqual(impact_value._remembered_prediction(league, fit, player, traits), fresh)


class NeedFeatureCacheTests(unittest.TestCase):
    def test_need_features_equal_valuation_features_and_follow_changes(self):
        from nba_gm_data import transactions as tx
        league = _league(random.Random(4), size=5)
        player = league["players"][2]
        first = tx._need_features(league, player)
        self.assertEqual(first, tx._valuation_features(league, player, False))
        self.assertIs(tx._need_features(league, player), first)            # same view, same record: kept
        player["minutes_projection"] = 31.0                               # a view's own minutes update
        self.assertEqual(tx._need_features(league, player), tx._valuation_features(league, player, False))
        copy = dict(player)                                                # another record object
        self.assertEqual(tx._need_features(league, copy), tx._valuation_features(league, copy, False))
        sim.invalidate_sim_cache(league)
        self.assertNotIn("_need_feature_cache", league)

    def test_need_skill_fit_matches_the_uncached_value(self):
        from nba_gm_data import transactions as tx
        league = _league(random.Random(6), size=5)
        needs = list(tx.NEED_SKILL_FEATURES)
        for player in league["players"]:
            features = tx._valuation_features(league, player, False)
            expected = round(min(tx.NEED_SKILL_CAP, sum(
                tx.NEED_SKILL_WEIGHT * min(1.0, max(0.0, (float(features.get(key, 50.0)) - tx.NEED_SKILL_FLOOR)
                                                    / tx.NEED_SKILL_SPAN))
                for key in tx.NEED_SKILL_FEATURES.values())), 3)
            self.assertEqual(tx.need_skill_fit(league, player, needs), expected)


class HypotheticalLeagueTests(unittest.TestCase):
    def test_trade_morale_league_shares_only_the_trait_index(self):
        from nba_gm_data.trade_morale import hypothetical_league
        league = _league(random.Random(7), size=4)
        league["_ratings_model"] = {"mode": "x"}
        league["_players_by_id"] = {}
        moved = league["players"][0]["id"]
        after = hypothetical_league(league, {moved: "t2"})
        self.assertIs(after["_trait_values_by_player"], sv.trait_values_by_player(league))
        self.assertNotIn("_ratings_model", after)
        self.assertNotIn("_players_by_id", after)
        self.assertEqual(next(p for p in after["players"] if p["id"] == moved)["team_id"], "t2")
        for player in league["players"]:
            fresh = dict(after)
            fresh.pop("_trait_values_by_player")
            fresh.pop("_allow_internal_caches")
            self.assertEqual(sv.player_attribute_summary(after, player["id"]),
                             sv._uncached_player_attribute_summary(fresh, player["id"]))


if __name__ == "__main__":
    unittest.main()
