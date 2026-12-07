"""TEAM-STRENGTH-1202: the computer teams' team strength in Stage 2 saves, from what Stage 2 plays (team_strength.py)."""
from __future__ import annotations

import os
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

from nba_gm_data import team_strength as ts
from nba_gm_data import transactions as tx
from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.ratings_model import install_inputs_model
from nba_gm_data.roster_forecast import ForecastSnapshot

ROOT = Path(__file__).resolve().parents[1]


class SeasonShareTests(unittest.TestCase):
    def test_healthy_or_playing_counts_in_full(self):
        self.assertEqual(ts.season_share(None, date(2026, 11, 1)), 1.0)
        self.assertEqual(ts.season_share({"availability_status": "available"}, date(2026, 11, 1)), 1.0)

    def test_out_for_the_season_counts_zero(self):
        porzingis = {"availability_status": "out", "return_date": "2027-06-30", "current_injury_severity": "season_ending"}
        self.assertEqual(ts.season_share(porzingis, date(2026, 10, 20)), 0.0)
        self.assertEqual(ts.season_share({"availability_status": "out", "current_injury_severity": "season_ending"},
                                         date(2026, 10, 20)), 0.0)

    def test_share_of_the_rest_of_the_season(self):
        # Opening night to mid-June is 238 days; out until the middle of it plays about half.
        hurt = {"availability_status": "out", "return_date": "2027-02-16"}
        self.assertAlmostEqual(ts.season_share(hurt, date(2026, 10, 20)), 0.5, places=1)
        # By mid-January only a month of the rest of the season is lost.
        self.assertAlmostEqual(ts.season_share(hurt, date(2027, 1, 15)), 1 - 32 / 151, places=3)

    def test_summer_plans_for_the_coming_season(self):
        hurt = {"availability_status": "out", "return_date": "2026-08-20"}
        self.assertEqual(ts.season_share(hurt, date(2026, 7, 10)), 1.0)
        hurt = {"availability_status": "out", "return_date": "2027-06-30"}
        self.assertEqual(ts.season_share(hurt, date(2026, 7, 10)), 0.0)


class SeasonRatingTests(unittest.TestCase):
    VALUES = {"star": 10.0, "a": 4.0, "b": 2.0, "c": 1.0}

    def test_out_for_the_season_leaves_the_coach_minutes(self):
        coach = {"star": 0.0, "a": 96.0, "b": 96.0, "c": 48.0}
        planned = {"star": 36.0, "a": 90.0, "b": 80.0, "c": 34.0}
        self.assertAlmostEqual(ts.season_rating(coach, planned, self.VALUES, {"star": 0.0}),
                               ts.rating(coach, self.VALUES))

    def test_a_returning_player_takes_his_minutes_back_from_everyone(self):
        coach = {"star": 0.0, "a": 96.0, "b": 96.0, "c": 48.0}
        planned = {"star": 36.0}
        half = ts.season_rating(coach, planned, self.VALUES, {"star": 0.5})
        full = ts.season_rating(coach, planned, self.VALUES, {"star": 1.0 - 1e-9})
        out = ts.rating(coach, self.VALUES)
        self.assertLess(out, half)
        self.assertLess(half, full)
        # Total minutes stay the coach's 240.
        back = 0.5 * 36.0
        expected = (240.0 - back) / 240.0 * out + back / 48.0 * self.VALUES["star"]
        self.assertAlmostEqual(half, expected)

    def test_healthy_bench_players_are_not_added(self):
        coach = {"a": 120.0, "b": 120.0, "c": 0.0}
        self.assertAlmostEqual(ts.season_rating(coach, {"c": 30.0}, self.VALUES, {}), ts.rating(coach, self.VALUES))

    def test_scale(self):
        self.assertEqual(ts.strength_from_rating(ts.LEVEL_PLANNED), ts.STRENGTH_AT_LEVEL)
        self.assertEqual(ts.strength_from_rating(ts.LEVEL_NOW, ts.LEVEL_NOW), ts.STRENGTH_AT_LEVEL)
        self.assertAlmostEqual(ts.strength_from_rating(ts.LEVEL_PLANNED + 1.0) - ts.STRENGTH_AT_LEVEL,
                               ts.STRENGTH_PER_POINT)


class EnabledTests(unittest.TestCase):
    def test_needs_a_stage2_save(self):
        self.assertFalse(ts.enabled_for({}))
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""}):
            self.assertFalse(ts.enabled_for({"_trade_planning_save": {"meta": {}}}))   # first engine


class LeagueTests(unittest.TestCase):
    """The real opening league as a Stage 2 save would carry it."""

    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        install_inputs_model(cls.canonical, ROOT)
        cls.canonical["meta"] = {**cls.canonical["meta"], "current_date": "2026-10-20"}

    def league(self, health=(), engine="stage2"):
        canonical = dict(self.canonical)
        canonical["_trade_planning_save"] = {"meta": {"season": "2026-27", "game_engine": engine},
                                             "state": {"current_date": "2026-10-20"}, "team_plans": {},
                                             "health_states": list(health)}
        canonical["_roster_forecast_snapshot"] = ForecastSnapshot(canonical)
        return canonical

    def test_values_follow_the_stage2_fit(self):
        league = self.league()
        snapshot = league["_roster_forecast_snapshot"]
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""}):
            self.assertTrue(snapshot.stage2_strength())
        players = {p["id"]: p for p in league["players"]}
        sga = snapshot.player_value("player_okc-shai-gilgeous-alexander")
        bench = snapshot.player_value("player_nyk-tyler-kolek")
        self.assertGreater(sga, bench + 5.0)
        # Defense counts more than on the card; age past 30 counts against.
        self.assertGreater(ts.DEFENSE_WEIGHT, ts.OFFENSE_WEIGHT)
        curry = players["player_gsw-stephen-curry"]
        older = dict(curry, age=float(curry.get("age") or 38) + 2, display_age=float(curry.get("display_age") or 38) + 2)
        self.assertAlmostEqual(ts.player_value(league, curry, snapshot.trait_values[curry["id"]])
                               - ts.player_value(league, older, snapshot.trait_values[curry["id"]]),
                               2 * ts.AGE_WEIGHT, places=6)

    def test_a_player_out_for_the_season_lowers_his_team(self):
        team = {"id": "team_gsw"}
        out = {"player_id": "player_gsw-kristaps-porzingis", "availability_status": "out",
               "return_date": "2027-06-30", "current_injury_severity": "season_ending"}
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "", "NBA_GM_OLD_TEAM_STRENGTH": "0"}):
            healthy_league = self.league()
            hurt_league = self.league([out])
            # Give the coach's minutes as a save would: the injured player at zero, his minutes to the others.
            for league in (healthy_league, hurt_league):
                league["players"] = [dict(p) for p in league["players"]]
            roster = [p for p in hurt_league["players"] if p.get("team_id") == "team_gsw"]
            freed = next(p for p in roster if p["id"] == out["player_id"])
            share = float(freed.get("minutes_projection") or 0.0)
            freed["minutes_projection"] = 0.0
            others = [p for p in roster if float(p.get("minutes_projection") or 0.0) > 0]
            total = sum(float(p["minutes_projection"]) for p in others)
            for p in others:
                p["minutes_projection"] = float(p["minutes_projection"]) * (total + share) / total
            hurt_league["_roster_forecast_snapshot"] = ForecastSnapshot(hurt_league)
            healthy_league["_roster_forecast_snapshot"] = ForecastSnapshot(healthy_league)
            hurt = tx.contention_ceiling(hurt_league, team, [])
            healthy = tx.contention_ceiling(healthy_league, team, [])
            planned_hurt = tx.contention_ceiling(hurt_league, team, [], healthy=True)
            planned_healthy = tx.contention_ceiling(healthy_league, team, [], healthy=True)
        # Porzingis costs about 0.3 since RATINGS-UNLISTED-1204 lowered his starting skills (it was over 0.5 before).
        self.assertLess(hurt, healthy - 0.2)
        self.assertAlmostEqual(planned_hurt, planned_healthy, places=6)   # the planned rotation counts everyone fit

    def test_first_engine_saves_keep_the_old_blend(self):
        team = {"id": "team_nyk"}
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "", "NBA_GM_OLD_TEAM_STRENGTH": "0"}):
            first = tx.contention_ceiling(self.league(engine=None), team, [])
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "", "NBA_GM_OLD_TEAM_STRENGTH": "1"}):
            switched = tx.contention_ceiling(self.league(), team, [])
        self.assertAlmostEqual(first, switched, places=6)

    def test_deterministic(self):
        team = {"id": "team_okc"}
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "", "NBA_GM_OLD_TEAM_STRENGTH": "0"}):
            a = tx.contention_ceiling(self.league(), team, [])
            tx._CONTENTION_MEMO.clear()
            b = tx.contention_ceiling(self.league(), team, [])
        self.assertEqual(a, b)


if __name__ == "__main__":
    unittest.main()
