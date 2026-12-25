"""PASS16: Keep prices a player who cannot extend at what he would ask as a free agent, not at the extension value."""
from __future__ import annotations

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data.app_actions import (dispatch_app_action, extension_room_payload, load_app_canonical,
                                     only_stays_by_summer_deal, summer_ask_millions)
from nba_gm_data.contract_only import is_contract_only
from nba_gm_data.play import create_league_save, extension_safe_year_limit

ROOT = Path(__file__).resolve().parents[1]


class KeepPriceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "save.json"
            create_league_save(ROOT, canonical, "GSW", path, seed=23)
            kept = dispatch_app_action("payroll_room", {"save_path": path, "team": "GSW", "kind": "keep"}, root=ROOT,
                                       save_dir=path.parent, canonical=canonical)
            ctx: dict = {}
            room = extension_room_payload(canonical, path, "GSW", None, _context=ctx, _shared=True, _lean=True)
        cls.rows = {row["name"]: row for row in kept["players"]}
        cls.active, cls.save, cls.today = ctx["active"], ctx["save"], str(ctx["date"])
        cls.candidates = {c["player_id"]: c for c in room["candidates"]}

    def summer_only(self, name):
        row = self.rows[name]
        player = next(p for p in self.active["players"] if p["id"] == row["player_id"])
        contract = next(c for c in self.active["contracts"] if c["player_id"] == row["player_id"])
        return player, only_stays_by_summer_deal(self.save, player["team_id"], self.candidates.get(row["player_id"], {}),
                                                 contract, player, self.today)

    def assert_around_his_ask(self, name, season):
        row, (player, summer) = self.rows[name], self.summer_only(name)
        self.assertTrue(summer, name)
        ask = summer_ask_millions(self.active, self.save, player, season)
        self.assertLess(row["low_millions"], row["high_millions"], "a range, never the number")
        self.assertTrue(0.8 * ask <= row["low_millions"] <= ask * 1.05 and ask * 0.95 <= row["high_millions"] <= 1.2 * ask,
                        (name, ask, row["low_millions"], row["high_millions"]))
        self.assertLessEqual(row["years"], extension_safe_year_limit(player, season, 5))

    def test_a_player_who_cannot_extend_is_priced_at_his_free_agent_ask(self):
        self.assert_around_his_ask("Gary Payton II", "2027-28")

    def test_an_old_player_is_not_offered_three_years(self):
        self.assert_around_his_ask("Al Horford", "2028-29")
        self.assertEqual(1, self.rows["Al Horford"]["years"])

    def test_a_player_who_can_extend_keeps_the_extension_price(self):
        row, (player, summer) = self.rows["Brandin Podziemski"], self.summer_only("Brandin Podziemski")
        self.assertFalse(summer)
        self.assertGreater(row["low_millions"], summer_ask_millions(self.active, self.save, player, "2027-28"))

    def test_a_contract_only_player_is_left_off(self):
        self.assertFalse([name for name, row in self.rows.items() if is_contract_only(row["player_id"])])
        self.assertTrue(any(is_contract_only(p) and p.get("team_id") == self.save["meta"]["user_team_id"]
                            for p in self.active["players"]))


if __name__ == "__main__":
    unittest.main()
