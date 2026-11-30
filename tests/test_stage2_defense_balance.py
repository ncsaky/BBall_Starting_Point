"""S2-DEFENSE-BALANCE: how much of a defense's make terms reaches threes and twos, and how steals are shared.

Fitted to the part of real teams' numbers that repeats between halves of a season (docs/agents/tasks/
s2-defense-balance.md). Stage 2 stays off in normal gameplay; these tests drive it directly."""
import unittest
from pathlib import Path

from nba_gm_data import sim
from nba_gm_data.schema import to_plain
from nba_gm_data.stage2 import game as G

ROOT = Path(__file__).resolve().parents[1]
OLD = {"three_d": 1.0, "two_d": 1.0, "k_steal_level": .5, "steal_credit_pow": 1.0}


class DefenseBalanceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context = sim.load_sim_context(ROOT)
        cls.games = sim.validation_game_ids(cls.context, through_date=None, playoffs=False)[:12]

    def play(self, seed=11):
        return [to_plain(sim.sim_game_with_context(self.context, gid, mode="replay-real-minutes", seed=seed,
                                                    engine="stage2")) for gid in self.games]

    def test_fitted_values(self):
        self.assertEqual(G.LOOP["three_d"], .42)     # opponents' threes: mostly luck in real seasons
        self.assertEqual(G.LOOP["two_d"], 1.38)      # opponents' twos: mostly skill
        self.assertEqual(G.LOOP["k_steal_level"], .2)
        self.assertEqual(G.LOOP["steal_credit_pow"], 1.1)
        self.assertLess(G.LOOP["three_d"], 1.0)
        self.assertGreater(G.LOOP["two_d"], 1.0)

    def test_same_seed_same_games_and_box_scores_add_up(self):
        first, second = self.play(), self.play()
        self.assertEqual([(g["home_score"], g["away_score"]) for g in first],
                         [(g["home_score"], g["away_score"]) for g in second])
        for game in first:
            for team_line in game["team_lines"]:
                lines = [l for l in game["player_lines"] if l["team_id"] == team_line["team_id"]]
                self.assertEqual(sum(l["steals"] for l in lines), team_line["steals"])
                self.assertEqual(sum(l["points"] for l in lines), team_line["points"])
            # a steal is always the other team's turnover
            a, b = game["team_lines"]
            self.assertLessEqual(a["steals"], b["turnovers"])
            self.assertLessEqual(b["steals"], a["turnovers"])

    def test_the_controls_change_games(self):
        new = self.play()
        saved = {key: G.LOOP[key] for key in OLD}
        G.LOOP.update(OLD)
        try:
            old = self.play()
        finally:
            G.LOOP.update(saved)
        self.assertNotEqual([(g["home_score"], g["away_score"]) for g in new],
                            [(g["home_score"], g["away_score"]) for g in old])
        self.assertEqual({key: G.LOOP[key] for key in OLD}, saved)


if __name__ == "__main__":
    unittest.main()
