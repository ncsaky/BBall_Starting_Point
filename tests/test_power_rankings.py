"""R5-RANKINGS: the team ratings on screen (power rankings, Team Signals, trade room) come from what Stage 2 plays, and a
correction toward the analysts never moves a player away from them."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest import mock

from nba_gm_data import team_strength as ts
from nba_gm_data.app_actions import load_app_canonical, trade_team_impact_payload
from nba_gm_data.save import canonical_with_save, create_league_save, team_identity_report
from nba_gm_data.season_slides import build_preseason_outlook

ROOT = Path(__file__).resolve().parents[1]


class SeasonMinutesTests(unittest.TestCase):
    def test_each_stretch_counts_by_its_length(self):
        # "star" misses the first quarter of the season, "gone" all of it.
        calls = []

        def project(missing):
            calls.append(missing)
            return {"star": 0.0, "sub": 40.0} if "star" in missing else {"star": 36.0, "sub": 4.0}

        minutes = ts.season_minutes({"star": 0.75, "gone": 0.0}, project)
        self.assertEqual(calls, [frozenset({"star", "gone"}), frozenset({"gone"})])
        self.assertAlmostEqual(minutes["star"], 27.0)
        self.assertAlmostEqual(minutes["sub"], 13.0)

    def test_a_healthy_team_is_projected_once(self):
        self.assertEqual(ts.season_minutes({}, lambda missing: {"a": 30.0}), {"a": 30.0})


class PowerRankingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.tmp = tempfile.TemporaryDirectory(prefix="power-rankings-")
        cls.path = Path(cls.tmp.name) / "save.json"
        with mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "stage2"}):
            cls.save = create_league_save(ROOT, cls.canonical, "GSW", cls.path, seed=17)
        cls.save["meta"]["game_engine"] = "stage2"

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        patch = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": "stage2", "NBA_GM_OLD_TEAM_STRENGTH": "0"})
        patch.start()
        self.addCleanup(patch.stop)

    def ratings(self, save):
        return team_identity_report(canonical_with_save(self.canonical, save), save)

    def test_the_slide_ranks_by_the_rating_the_other_screens_show(self):
        slide = next(s for s in build_preseason_outlook(self.canonical, deepcopy(self.save))["slides"] if s["key"] == "power")
        report = self.ratings(self.save)
        self.assertEqual(len(slide["rows"]), 30)
        for row in slide["rows"]:
            self.assertEqual(row["overall"], report[row["team"]["id"]]["metrics"]["overall"])

    def test_a_short_injury_does_not_sink_a_team(self):
        """Tonight's injuries used to count as if they lasted all season."""
        star = "player_okc-shai-gilgeous-alexander"
        healthy = {**self.save, "health_states": []}
        short = {**self.save, "health_states": [{"player_id": star, "availability_status": "out", "days_left": 10,
                                                 "current_injury_id": "x", "return_date": "2026-10-30"}]}
        season = {**self.save, "health_states": [{"player_id": star, "availability_status": "out", "days_left": 250,
                                                  "current_injury_id": "x", "return_date": "2027-06-30"}]}
        rated = [self.ratings(s)["team_okc"]["metrics"]["overall"] for s in (healthy, short, season)]
        self.assertLess(rated[0] - rated[1], 0.4)
        self.assertGreater(rated[0] - rated[2], 1.5)

    def test_a_trade_preview_leaves_other_teams_alone(self):
        league = canonical_with_save(self.canonical, self.save)
        mine = next(p for p in league["players"] if p.get("team_id") == "team_gsw")
        result = trade_team_impact_payload(self.canonical, self.path, {
            "teams": ["MIA"], "moves": [{"to_team": "BOS", "player_ids": [mine["id"]]}]})
        miami = next(t for t in result["teams"] if t["abbrev"] == "MIA")
        self.assertEqual(miami["before"]["metrics"], miami["after"]["metrics"])

    def test_first_engine_saves_keep_the_old_blend(self):
        with mock.patch.dict(os.environ, {"NBA_GM_OLD_TEAM_STRENGTH": "1"}):
            old = self.ratings(self.save)
        self.assertNotEqual(old["team_okc"]["metrics"]["overall"], self.ratings(self.save)["team_okc"]["metrics"]["overall"])


class AnalystCorrectionTests(unittest.TestCase):
    def test_a_player_on_no_list_is_never_raised(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        try:
            with mock.patch.dict(os.environ):
                from fit_analyst_anchor import unlisted_gap
        finally:
            sys.path.remove(str(ROOT / "scripts"))
        self.assertIsNone(unlisted_gap(1.0, 1.0, 1.5, 0.8))                  # would go up overall: nothing
        self.assertEqual(unlisted_gap(3.0, 1.0, 2.0, 0.5), (-1.0, -0.5))     # both sides down
        offense, defense = unlisted_gap(1.0, 2.0, 1.4, 1.0)                  # offense would rise: it stays
        self.assertEqual(offense, 0.0)
        self.assertAlmostEqual(defense, -0.6)

    def test_never_away_from_the_analysts(self):
        sys.path.insert(0, str(ROOT / "scripts"))
        try:
            with mock.patch.dict(os.environ):    # the script switches the corrections off for its own process
                from fit_analyst_anchor import not_away
        finally:
            sys.path.remove(str(ROOT / "scripts"))
        # Below the analysts' level and pushed further down: the losing side is scaled back until the two cancel out.
        offense, defense = not_away(0.067, -0.463, 2.49, 3.19)
        self.assertAlmostEqual(offense, 0.067)
        self.assertAlmostEqual(offense + defense, 0.0)
        self.assertEqual(not_away(-0.1, -0.2, 2.0, 3.0), (-0.0, -0.0))
        # Toward the analysts, either way: unchanged.
        self.assertEqual(not_away(0.8, 0.1, 3.0, 4.5), (0.8, 0.1))
        self.assertEqual(not_away(-0.5, 0.1, 3.0, 2.0), (-0.5, 0.1))


if __name__ == "__main__":
    unittest.main()
