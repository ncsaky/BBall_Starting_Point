"""Another team's page (the pop-up from Today's standings): one payload that works for any team."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from nba_gm_data import app_actions as aa

ROOT = Path(__file__).resolve().parents[1]


class TeamPagePayloadTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.save_dir = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "PHI", "name": "teampage", "seed": 7}, root=ROOT,
                                         save_dir=cls.save_dir, canonical=cls.canonical)
        cls.save_path = str(created["save_path"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def page(self, team):
        return aa.dispatch_app_action("team_page", {"save_path": self.save_path, "team": team}, root=ROOT,
                                      save_dir=self.save_dir, canonical=self.canonical)

    def test_another_teams_page_has_every_section(self):
        page = self.page("BOS")
        self.assertEqual(page["team"]["abbrev"], "BOS")
        self.assertFalse(page["is_user_team"])
        roster = page["dashboard"]["rotation"]
        self.assertGreaterEqual(len(roster), 13)
        self.assertTrue(all(row["id"].startswith(("player_", "rookie_")) or row["id"] for row in roster))
        self.assertTrue(page["dashboard"]["staff_slots"])
        self.assertEqual([tier["tier"] for tier in page["tiers"]],
                         ["long_term_core", "core_for_now", "rising", "useful", "replaceable"])
        placed = {player["id"] for tier in page["tiers"] for player in tier["players"]}
        self.assertTrue(placed <= {row["id"] for row in roster})
        self.assertIn("players", page["block"])
        self.assertIn("entries", page["wants"])
        self.assertIn("morale", page)

    def test_wants_list_which_of_your_assets_fit(self):
        page = self.page("BOS")
        want_ids = {want["id"] for want in page["wants"]["entries"]}
        self.assertTrue(set(page["wants"]["fits"]) <= want_ids)
        mine = {row["id"] for row in aa.dispatch_app_action("team_dashboard", {"save_path": self.save_path, "team": "PHI"}, root=ROOT,
                                                            save_dir=self.save_dir, canonical=self.canonical)["rotation"]}
        for rows in page["wants"]["fits"].values():
            for fit in rows:
                self.assertIn(fit["status"], {"exact", "near"})
                if fit["kind"] == "player":
                    self.assertIn(fit["id"], mine)

    def test_your_own_team_has_no_fit_list(self):
        page = self.page("PHI")
        self.assertTrue(page["is_user_team"])
        self.assertEqual(page["wants"]["fits"], {})

    def test_a_second_team_is_quick_once_the_first_is_read(self):
        import time
        self.page("BOS")
        started = time.perf_counter()
        self.page("NYK")
        self.assertLess(time.perf_counter() - started, 5.0)


if __name__ == "__main__":
    unittest.main()
