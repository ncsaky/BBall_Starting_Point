"""S2-SQUEEZED-LEAGUE: the score effect (the leading team's shots get harder as the lead grows) is smaller in generated
games, where the in-game coach plays garbage-time lineups itself; replayed games (the betting test) keep the old value.

Light: a handful of games. Normal gameplay picks the engine from the save."""
import unittest
from pathlib import Path

from nba_gm_data import sim
from nba_gm_data.stage2 import engine as E
from nba_gm_data.stage2 import game as G

ROOT = Path(__file__).resolve().parents[1]


class ScoreEffectByGameKindTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context = sim.load_sim_context(ROOT)
        cls.context["indices"] = sim.build_sim_indices(cls.context)
        games = [g for g in cls.context["schedule"] if str(g.get("phase", "regular")) in ("regular", "None", "")]
        cls.ids = [str(g["externalGameId"]) for g in sorted(games, key=lambda g: str(g["externalGameId"]))][::97][:4]

    def _game(self, gid, mode, loop=None):
        game = self.context["indices"]["schedule_by_game_id"][gid]
        teams = self.context["indices"]["teams_by_espn_id"]
        home, away = teams[str(game["homeTeamId"])], teams[str(game["awayTeamId"])]
        pools = [sim.game_player_pool(self.context, gid, t, mode, game_date=game.get("gameDate")) for t in (home, away)]
        g, _ = E.play_stage2_game(self.context, game, home, away, *pools, game_id=gid, mode=mode, seed=3, loop=loop)
        return g

    def test_generated_games_use_the_smaller_value(self):
        self.assertLess(G.LOOP["k_lead_generated"], G.LOOP["k_lead"])
        g = self._game(self.ids[0], "sandbox-sim")
        self.assertTrue(g.use_coach)
        self.assertFalse(g.home.coach.faithful or g.away.coach.faithful)
        self.assertEqual(g.k_lead, G.LOOP["k_lead_generated"])

    def test_replays_and_the_old_rotation_keep_the_old_value(self):
        g = self._game(self.ids[1], "replay-real-minutes")
        self.assertTrue(g.home.coach.faithful and g.away.coach.faithful)
        self.assertEqual(g.k_lead, G.LOOP["k_lead"])
        g = self._game(self.ids[1], "sandbox-sim", loop={"coach": 0.0})
        self.assertFalse(g.use_coach)
        self.assertEqual(g.k_lead, G.LOOP["k_lead"])


if __name__ == "__main__":
    unittest.main()
