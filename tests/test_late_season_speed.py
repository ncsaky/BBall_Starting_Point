"""LATE-SEASON-SPEED: the headless switch for scripted runs, and the roster check's player copies."""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from nba_gm_data import save_recovery
from nba_gm_data.save import active_players_for_roster_checks


class HeadlessSwitchTests(unittest.TestCase):
    def test_off_unless_the_runner_sets_it(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("NBA_GM_HEADLESS", None)
            self.assertFalse(save_recovery.headless_run())
            os.environ["NBA_GM_HEADLESS"] = "0"
            self.assertFalse(save_recovery.headless_run())
            os.environ["NBA_GM_HEADLESS"] = "1"
            self.assertTrue(save_recovery.headless_run())

    def test_headless_run_writes_no_previous_save_backup(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "career.json"
            target.write_text("{}", encoding="utf-8")
            with mock.patch.dict(os.environ, {"NBA_GM_HEADLESS": "1"}):
                save_recovery.preserve_previous_save(target)
            self.assertFalse(save_recovery.previous_backup_path(target).exists())


class RosterCheckPlayersTests(unittest.TestCase):
    def test_returns_rostered_players_with_overrides_applied_and_leaves_inputs_alone(self) -> None:
        canonical = {
            "teams": [{"id": "team_a", "abbrev": "AAA"}, {"id": "team_b", "abbrev": "BBB"}],
            "players": [
                {"id": "p1", "team_id": "team_a", "team_abbrev": "AAA"},
                {"id": "p2", "team_id": "team_a", "team_abbrev": "AAA"},     # released by an override
                {"id": "p3", "team_id": None, "team_abbrev": "FA"},          # signed by an override
                {"id": "p4", "team_id": "team_b", "team_abbrev": "BBB"},     # retired
            ],
        }
        save = {
            "retired_player_ids": ["p4", "g2"],
            "roster_overrides": {"p2": None, "p3": "team_b", "g1": "team_a"},
            "generated_players": [
                {"id": "g1", "team_id": None, "team_abbrev": "FA"},
                {"id": "g2", "team_id": "team_a", "team_abbrev": "AAA"},     # retired
                {"id": "g3", "team_id": None, "team_abbrev": "FA"},          # never signed
                {"id": "p1", "team_id": "team_b", "team_abbrev": "BBB"},     # a starting-universe id wins over a made-up row
                {"id": "g1", "team_id": "team_b", "team_abbrev": "BBB"},     # a repeated made-up row is ignored
            ],
        }
        players = active_players_for_roster_checks(canonical, save)
        self.assertEqual(
            [(p["id"], p["team_id"], p["team_abbrev"]) for p in players],
            [("p1", "team_a", "AAA"), ("p3", "team_b", "BBB"), ("g1", "team_a", "AAA")],
        )
        players[0]["team_id"] = "changed"
        self.assertEqual(canonical["players"][0]["team_id"], "team_a")
        self.assertIsNone(save["generated_players"][0]["team_id"])


if __name__ == "__main__":
    unittest.main()
