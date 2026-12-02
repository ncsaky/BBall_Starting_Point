"""RATINGS-PLAYTEST-1202: the analysts' pull on analyst-ranked players' value (impact_value.anchor_for)."""
import json
import os
import unittest
from pathlib import Path

from nba_gm_data import impact_value as iv
from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.ratings_model import install_inputs_model
from nba_gm_data.save import trait_values_by_player

ROOT = Path(__file__).resolve().parents[1]


class AnchorDataTest(unittest.TestCase):
    def test_file_holds_analyst_ranked_players_only(self):
        data = json.loads((ROOT / iv.ANCHOR_FILE).read_text())
        players = data["players"]
        self.assertGreater(len(players), 50)
        self.assertTrue(all(e["target_note"].startswith("analyst") for e in players.values()))
        banchero = players["player_orl-paolo-banchero"]
        suggs = players["player_orl-jalen-suggs"]
        self.assertGreater(banchero["offense"] + banchero["defense"], 0.5)   # analysts 34th, value had him ~119th
        self.assertLess(suggs["offense"] + suggs["defense"], -0.5)           # analysts ~90th, value had him ~29th

    def test_fades_by_half_each_season(self):
        pid = "player_orl-paolo-banchero"
        full = iv.anchor_for({"meta": {"season": "2026-27"}}, {"id": pid})
        later = iv.anchor_for({"meta": {"active_season": "2028-29"}}, {"id": pid})
        self.assertAlmostEqual(later[0], full[0] / 4)
        self.assertAlmostEqual(later[1], full[1] / 4)
        self.assertEqual(iv.anchor_for({"meta": {"season": "2026-27"}}, {"id": "generated-player"}), iv.NO_ANCHOR)


class ValueTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        install_inputs_model(cls.canonical, ROOT)
        cls.players = {p["id"]: p for p in cls.canonical["players"]}

    def _impact(self, pid):
        return iv.player_impact(self.canonical, self.players[pid])

    def test_pull_is_added_to_the_fitted_value(self):
        for pid in ("player_orl-paolo-banchero", "player_orl-jalen-suggs", "player_nyk-jalen-brunson"):
            with_pull = self._impact(pid)
            fit = iv.load_fit()
            traits = trait_values_by_player(self.canonical)[pid]
            plain = iv.predict(fit, traits, self.players[pid], iv._profile(self.canonical, self.players[pid], traits),
                               iv._inputs(self.canonical, self.players[pid]))
            pull = iv.anchor_for(self.canonical, self.players[pid])
            self.assertNotEqual(pull, iv.NO_ANCHOR)
            self.assertAlmostEqual(with_pull["offense"], plain["offense"] + pull[0])
            self.assertAlmostEqual(with_pull["defense"], plain["defense"] + pull[1])

    def test_magic_order_follows_the_analysts(self):
        ids = ("player_orl-paolo-banchero", "player_orl-franz-wagner", "player_orl-jalen-suggs")
        banchero, wagner, suggs = (self._impact(pid)["overall"] for pid in ids)
        self.assertGreater(banchero, suggs)
        self.assertGreater(wagner, suggs)

    def test_switch_off(self):
        os.environ["NBA_GM_ANALYST_ANCHOR"] = "0"
        try:
            self.assertEqual(iv.anchor_table(), {})
        finally:
            del os.environ["NBA_GM_ANALYST_ANCHOR"]
        self.assertTrue(iv.anchor_table())


if __name__ == "__main__":
    unittest.main()
