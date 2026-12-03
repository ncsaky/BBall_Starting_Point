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


    def test_front_office_traits_are_the_ones_the_engine_uses(self) -> None:
        for abbrev, row in self.result["teams"].items():
            office = row["front_office"]
            coach = office["coach_traits"]
            self.assertEqual([t["label"] for t in coach["main"]], ["Rotation management", "Player relations", "Game management"], abbrev)
            self.assertTrue(coach["more"], abbrev)
            self.assertEqual(len(office["owner_traits"]["main"]), 1, abbrev)
            for group in (office["gm_traits"], coach, office["owner_traits"]):
                for trait in group["main"] + group["more"]:
                    self.assertTrue(0 <= trait["value"] <= 100, abbrev)
        # Only documented general-manager traits are shown (the rest are drawn per save): Miami's three, none for Chicago.
        self.assertEqual([t["label"] for t in self.result["teams"]["MIA"]["front_office"]["gm_traits"]["main"]], ["Savvy", "Urgency", "Patience"])
        self.assertEqual(self.result["teams"]["CHI"]["front_office"]["gm_traits"]["main"], [])
        self.assertEqual(self.result["teams"]["BOS"]["front_office"]["owner_traits"]["main"][0]["word"], "Frugal")


class CoachSpreadTests(unittest.TestCase):
    def test_coach_traits_spread_into_the_90s_and_follow_reputation_order(self) -> None:
        result = team_previews(ROOT, load_app_canonical(ROOT))
        main = {abbrev: row["front_office"]["coach_traits"]["main"][1]["value"] for abbrev, row in result["teams"].items()}
        self.assertGreaterEqual(max(main.values()), 90)
        self.assertLessEqual(min(main.values()), 58)
        # The two top reputation grades (Golden State, Miami) lead; the two lowest (Orlando, Dallas) trail.
        order = sorted(main, key=main.get)
        self.assertEqual(set(order[-2:]), {"GSW", "MIA"})
        self.assertTrue({"ORL", "DAL"} <= set(order[:3]))


if __name__ == "__main__":
    unittest.main()
