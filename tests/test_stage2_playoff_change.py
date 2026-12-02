"""RATINGS-PLAYTEST-1202: each real player's own playoff change, in Stage 2's play-in and playoff games only."""
import json
import math
import unittest
from pathlib import Path

from nba_gm_data import sim
from nba_gm_data.schema import to_plain
from nba_gm_data.stage2 import cards as C
from nba_gm_data.stage2 import playoff_change
from nba_gm_data.stage2.engine import PLAYOFF_PHASES

ROOT = Path(__file__).resolve().parents[1]
HARDEN, KAWHI = "3992", "6450"


class EvidenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT / playoff_change.CHANGE_FILE).read_text())
        cls.players = cls.data["players"]

    def test_league_change_is_measured_and_not_applied(self):
        # Playoffs are harder for everyone (league true shooting about 1.7 points lower); only the personal part is kept.
        self.assertLess(self.data["league_change"]["true_shooting"], -0.01)
        self.assertLess(self.data["league_change"]["load_log_ratio"], 0.0)

    def test_harden_declines_and_kawhi_rises(self):
        harden, kawhi = self.players[HARDEN], self.players[KAWHI]
        self.assertEqual(harden["name"], "James Harden")
        self.assertLess(harden["load_multiplier"], 0.98)
        self.assertLess(harden["true_shooting_change"], 0.0)
        self.assertEqual(kawhi["name"], "Kawhi Leonard")
        self.assertGreater(kawhi["true_shooting_change"], 0.005)

    def test_short_records_keep_little(self):
        # Shrinkage: the kept share grows with playoff volume and never reaches all of it.
        rows = sorted(self.players.values(), key=lambda e: e["playoff_minutes"])
        short, long = rows[0], rows[-1]
        self.assertLess(short["load_kept"], 0.2)
        self.assertGreater(long["load_kept"], 0.6)
        self.assertTrue(all(0.0 <= e["load_kept"] < 1.0 and 0.0 <= e["shooting_kept"] < 1.0 for e in rows))
        for e in rows:
            self.assertAlmostEqual(math.log(e["load_multiplier"]), e["load_raw"] * e["load_kept"], delta=1.5e-3)   # stored rounded

    def test_lookup(self):
        self.assertEqual(playoff_change.for_player(ROOT, {"espn_player_id": "no-such-player"}), playoff_change.NO_CHANGE)
        self.assertEqual(playoff_change.for_player(ROOT, {"id": "generated-1"}), playoff_change.NO_CHANGE)
        usage, shift = playoff_change.for_player(ROOT, {"espn_player_id": HARDEN})
        self.assertAlmostEqual(usage, self.players[HARDEN]["load_multiplier"])
        self.assertAlmostEqual(shift, playoff_change.LOGIT_PER_TRUE_SHOOTING * self.players[HARDEN]["true_shooting_change"])


class CardTest(unittest.TestCase):
    def test_card_takes_the_change_and_default_is_unchanged(self):
        means = C.means_for(ROOT)
        flat = C.generic_flat(ROOT)
        base = C.build_card("p", "P", flat, means)
        same = C.card_for("p", "P", flat, means)
        changed = C.card_for("p", "P", flat, means, playoff=(0.9, -0.05))
        self.assertEqual(base.usage, same.usage)
        self.assertEqual(base.make_logit, same.make_logit)
        self.assertAlmostEqual(changed.usage, base.usage * 0.9)
        for a, b in zip(changed.make_logit, base.make_logit):
            self.assertAlmostEqual(a, b - 0.05)
        self.assertIsNot(changed, same)   # the cache keeps them apart


class EngineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context = sim.load_sim_context(ROOT)
        cls.context["indices"] = sim.build_sim_indices(cls.context)

    def _cle_game(self):
        return next(g for g in self.context["schedule"] if "5" in (str(g["homeTeamId"]), str(g["awayTeamId"])))

    def test_regular_season_games_are_unchanged(self):
        game = self._cle_game()
        self.assertNotIn(str(game.get("phase")), PLAYOFF_PHASES)
        gid = str(game["externalGameId"])
        normal = to_plain(sim.sim_game_with_context(self.context, gid, mode="sandbox-sim", seed=3, engine="stage2"))
        original = playoff_change.for_player
        playoff_change.for_player = lambda root, player: (0.5, -1.0)   # would change everything if it were read
        try:
            forced = to_plain(sim.sim_game_with_context(self.context, gid, mode="sandbox-sim", seed=3, engine="stage2"))
        finally:
            playoff_change.for_player = original
        self.assertEqual(normal, forced)

    def test_playoff_games_read_the_change(self):
        game = dict(self._cle_game())
        original_phase = game["phase"]
        target = self._cle_game()
        seen = []
        original = playoff_change.for_player
        playoff_change.for_player = lambda root, player: (seen.append(player.get("espn_player_id")), original(root, player))[1]
        try:
            target["phase"] = "playoffs"
            sim.sim_game_with_context(self.context, str(target["externalGameId"]), mode="sandbox-sim", seed=3, engine="stage2")
        finally:
            target["phase"] = original_phase
            playoff_change.for_player = original
        self.assertIn(HARDEN, seen)


if __name__ == "__main__":
    unittest.main()
