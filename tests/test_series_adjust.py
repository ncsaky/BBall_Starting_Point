"""FIT-1213 item 4: playoff coaches trapping a hot ball handler within a series (series_adjust.py, stage2 game.py)."""
from __future__ import annotations

import json
import random
import unittest
from pathlib import Path
from unittest import mock

from nba_gm_data import series_adjust as SA
from nba_gm_data.stage2 import game as G
from nba_gm_data.stage2.cards import means_for
from nba_gm_data.stage2.engine import league_constants
from nba_gm_data.stage2.game_contexts import league_flat_inputs
from nba_gm_data.stage2.playoffs import playoff_loop
from test_pair_fit import _rotation, _side

ROOT = Path(__file__).resolve().parents[1]


def _result(home_lines: dict, away_lines: dict) -> dict:
    """A playoff box score: home team "h", away team "a"; lines {player: (points, fga, fta)}."""
    rows = [{"player_id": p, "team_id": "h", "minutes": 34.0, "points": v[0], "fga": v[1], "fta": v[2]} for p, v in home_lines.items()]
    rows += [{"player_id": p, "team_id": "a", "minutes": 34.0, "points": v[0], "fga": v[1], "fta": v[2]} for p, v in away_lines.items()]
    return {"home_team_id": "h", "away_team_id": "a", "player_lines": rows}


class SwitchTest(unittest.TestCase):
    def test_off_in_normal_play(self):
        # Off until a trap matters in the engine (see series_adjust's docstring); the rules below stay tested.
        self.assertFalse(SA.ENABLED)


class SeriesRulesTest(unittest.TestCase):
    def setUp(self):
        # Two handlers each side; every regular season at 1.10 points per scoring attempt (plenty of attempts).
        stats = {p: {"points": 1100.0, "fga": 900.0, "fta": 227.0} for p in ("star", "mate", "foe", "foe2")}
        self.save = {"meta": {"season": "2026-27"}, "player_season_stats": stats}
        patcher = mock.patch.object(SA, "_handlers", lambda root, active, ids: set(ids) & {"star", "foe"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def play(self, sid, game_no, star=(26, 20, 6), mate=(12, 11, 2)):
        normal = (22, 19, 5)
        SA.record(self.save, f"{sid}:g{game_no}", _result({"star": star, "mate": mate}, {"foe": normal, "foe2": (10, 9, 2)}),
                  None, {})
        return SA.context_for(self.save, f"{sid}:g{game_no + 1}")

    def test_keys(self):
        self.assertEqual(SA.series_of("2027-west-r1-1v8:g3"), ("2027-west-r1-1v8", 3))
        self.assertIsNone(SA.series_of("West:7v8"))     # the play-in has no series to learn from
        self.assertEqual(SA.context_for(self.save, "West:7v8"), {})

    def test_one_hot_night_is_not_a_pattern(self):
        self.assertEqual(self.play("s", 1, star=(45, 22, 10)), {})

    def test_a_hot_handler_over_two_games_draws_traps_next_game(self):
        self.play("s", 1, star=(38, 22, 9))
        ctx = self.play("s", 2, star=(36, 21, 10))
        self.assertEqual(set(ctx), {"a"})                     # the away team's coach adjusts to the home star
        row = ctx["a"]
        self.assertEqual((row["target"], row["since"]), ("star", 3))
        self.assertGreater(row["bias"], 0)
        self.assertLessEqual(row["bias"], SA.B_MAX)

    def test_ordinary_nights_and_non_handlers_draw_nothing(self):
        self.play("s", 1, star=(25, 21, 6), mate=(30, 14, 6))  # the hot one ("mate") is not a ball handler
        self.assertEqual(self.play("s", 2, star=(24, 20, 6), mate=(31, 14, 8)), {})

    def test_backs_off_when_he_cools_and_each_series_starts_fresh(self):
        self.play("s", 1, star=(38, 22, 9))
        self.assertIn("a", self.play("s", 2, star=(36, 21, 10)))
        self.play("s", 3, star=(12, 20, 2))
        self.assertEqual(self.play("s", 4, star=(10, 19, 2)), {})   # cooled off: the traps go
        self.assertEqual(SA.context_for(self.save, "next:g1"), {})  # a new series knows nothing yet
        self.save["meta"]["season"] = "2027-28"
        self.play("other", 1)
        self.assertEqual([k for k in self.save[SA.MEMORY_KEY]], ["2027-28|other"])   # last season's memory is gone


class TrapEngineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        flats, means, league = league_flat_inputs(ROOT), means_for(ROOT), league_constants(ROOT)
        targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
        cls.rot, cls.opp, cls.league = _rotation("lal", flats, means, targets), _rotation("okc", flats, means, targets), league
        cls.luka = [p for p, _, _ in cls.rot].index("player_lal-luka-doncic")

    def _game(self, seed, lean=None):
        home = _side(self.rot, self.league, "me", seed, track=False)
        away = _side(self.opp, self.league, "op", seed, track=False)
        if lean is not None:
            away.trap_on = {self.luka: lean}
        g = G.Game(home, away, random.Random(f"{seed}:g"), loop=playoff_loop())
        g.play()
        return g, home

    def test_no_adjustment_changes_nothing(self):
        for seed in range(2):
            g1, h1 = self._game(seed)
            g2, h2 = self._game(seed, lean=0.0)
            self.assertEqual((g1.home.points, g1.away.points, h1.stats), (g2.home.points, g2.away.points, h2.stats))

    def test_the_lean_brings_more_traps(self):
        base = sum(self._game(s)[1].traps[self.luka] for s in range(12))
        leaned = sum(self._game(s, lean=2.0)[1].traps[self.luka] for s in range(12))
        self.assertGreater(leaned, base * 1.3)


if __name__ == "__main__":
    unittest.main()
