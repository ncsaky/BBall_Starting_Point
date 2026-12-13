"""COACH-CALLS: the Stage 2 coach writes down his notable in-game decisions for the box score (stage2/coach.py
Coach.calls, game.box_lines "coach_calls"): foul trouble, fouling out, injuries, blowout rests and a cold night.

Recording draws nothing and changes no choice: twenty generated games came out identical with and without it
(2026-12-13). These tests check the records against the box score they sit on."""
import random
import unittest
from pathlib import Path

from nba_gm_data import sim
from nba_gm_data.schema import to_plain
from nba_gm_data.stage2 import coach as CO

ROOT = Path(__file__).resolve().parents[1]
KINDS = {"fouls", "fouled_out", "hurt", "rested", "cold"}


class Always:
    """A stand-in random stream: every chance comes up (pull him, he comes back) and every draw is the median."""
    def random(self):
        return 0.0

    def gauss(self, mu, sigma):
        return 0.0


def coach(n=10):
    team = type("T", (), {})()
    team.secs, team.stint = [0.0] * n, [0.0] * n
    team.on, team.out, team.starters = list(range(5)), set(), list(range(5))
    team.groups = ["guard", "guard", "wing", "wing", "big", "guard", "wing", "wing", "big", "big"][:n]
    team.lineup_dirty = False
    plans = [2160, 2040, 1920, 1800, 1680, 1440, 1200, 900, 600, 0][:n]
    roles = CO.roles_for([i < 5 for i in range(n)], [p / 60 for p in plans], [.3] + [.2] * (n - 1), [p == 0 for p in plans])
    return CO.Coach(team, roles=roles, plan_s=plans, flats=[{}] * n, fatigue=[0.0] * n, rust=[False] * n,
                    injury_exit=[None] * n, rng=random.Random(5))


class CoachRecordsTest(unittest.TestCase):
    def test_foul_trouble_and_the_return(self):
        c = coach()
        c.rng = Always()
        c.on_foul(1, 3, 2, 1085.4)                       # his 3rd foul in the 2nd quarter: pulled
        self.assertEqual(c.calls_for(1), [["fouls", 1086, 3, None]])
        c._set([0, 2, 3, 4, 5], [0, 1, 2, 3, 4], 1100.0)  # off he goes
        c._set([0, 1, 2, 3, 4], [0, 2, 3, 4, 5], 1440.0)  # back for the 3rd quarter
        self.assertEqual(c.calls_for(1), [["fouls", 1086, 3, 1440]])

    def test_fouling_out_ends_a_wait(self):
        c = coach()
        c.rng = Always()
        c.on_foul(2, 5, 4, 2500.0)
        c.on_foul(2, 6, 4, 2600.2)
        self.assertEqual(c.calls_for(2), [["fouls", 2500, 5, None], ["fouled_out", 2601, 6, None]])
        self.assertNotIn(2, c._waiting)

    def test_a_cold_night_only_when_it_cuts_two_minutes(self):
        c = coach()
        c.team.secs[0] = 1200.0
        c.heat[0] = -1.0                                 # a miss or so below his shots: no call
        self.assertEqual(c.calls_for(0), [])
        c.heat[0] = -12.0                                # a 2-for-12 kind of night
        [call] = c.calls_for(0)
        self.assertEqual(call[0], "cold")
        self.assertGreaterEqual(call[2], 2.0)


class GameRecordsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context = sim.load_sim_context(ROOT)
        cls.context["indices"] = sim.build_sim_indices(cls.context)
        games = [g for g in cls.context["schedule"] if str(g.get("phase", "regular")) in ("regular", "None", "")]
        ids = [str(g["externalGameId"]) for g in sorted(games, key=lambda g: str(g["externalGameId"]))][::37][:16]
        cls.results = [to_plain(sim.sim_game_with_context(cls.context, gid, mode="sandbox-sim", seed=3, engine="stage2"))
                       for gid in ids]

    def test_records_match_the_box_score(self):
        seen = set()
        for r in self.results:
            end = 2880 + 300 * 10                          # regulation and any overtime
            for line in r["player_lines"]:
                for kind, second, value, back in line.get("coach_calls", []):
                    seen.add(kind)
                    self.assertIn(kind, KINDS)
                    self.assertGreater(line["minutes"], 0)
                    if kind == "cold":
                        self.assertIsNone(second)
                        self.assertGreaterEqual(value, 2.0)
                        continue
                    self.assertTrue(0 < second <= end, (kind, second))
                    if back is not None:
                        self.assertGreater(back, second)
                    if kind == "fouls":
                        self.assertTrue(2 <= value <= min(5, line["personal_fouls"]), (value, line["personal_fouls"]))
                    elif kind == "fouled_out":
                        self.assertEqual(line["personal_fouls"], 6)
                        self.assertTrue(line.get("fouled_out"))
                    elif kind == "hurt":
                        self.assertIn("in_game_injury", line)
                    elif kind == "rested":
                        self.assertGreaterEqual(second, 3 * 720 - 180)   # late in the 3rd at the earliest
        self.assertTrue({"fouls", "rested"} <= seen, seen)

    def test_every_foul_out_is_recorded(self):
        for r in self.results:
            for line in r["player_lines"]:
                if line.get("fouled_out"):
                    self.assertIn("fouled_out", [call[0] for call in line.get("coach_calls", [])])


if __name__ == "__main__":
    unittest.main()
