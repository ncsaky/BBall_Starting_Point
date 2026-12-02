"""The New Save team picker's details (UI-SCREENS-1202): starting five, payroll segments and front office per team."""
from __future__ import annotations

import unittest
from pathlib import Path

from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.team_previews import team_previews

ROOT = Path(__file__).resolve().parents[1]


class TeamPreviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.canonical = load_app_canonical(ROOT)
        cls.result = team_previews(ROOT, cls.canonical)

    def test_every_team_has_five_starters_and_a_payroll(self) -> None:
        teams = self.result["teams"]
        self.assertEqual(len(teams), len(self.canonical["teams"]))
        for abbrev, row in teams.items():
            self.assertEqual(len(row["starters"]), 5, abbrev)
            self.assertTrue(all(p["overall"] for p in row["starters"]), abbrev)
            pay = row["payroll"]
            self.assertGreater(pay["total_millions"], 50, abbrev)
            self.assertGreater(pay["tax_millions"], pay["cap_millions"], abbrev)
            self.assertTrue(pay["segments"], abbrev)

    def test_segments_add_up_to_the_payroll_the_game_would_show(self) -> None:
        for abbrev, row in self.result["teams"].items():
            pay = row["payroll"]
            shown = sum(seg["millions"] for seg in pay["segments"])
            # Segments are the players' contracts plus any dead money; the total is the cap ledger's payroll.
            self.assertAlmostEqual(shown, pay["total_millions"], delta=max(2.0, pay["total_millions"] * 0.03), msg=abbrev)

    def test_front_office_names_come_from_the_real_league_data(self) -> None:
        office = self.result["teams"]["GSW"]["front_office"]
        self.assertEqual(office["general_manager"], "Mike Dunleavy Jr.")
        self.assertTrue(office["head_coach"])

    def test_the_preview_is_built_once(self) -> None:
        self.assertIs(team_previews(ROOT, self.canonical), self.result)


if __name__ == "__main__":
    unittest.main()
