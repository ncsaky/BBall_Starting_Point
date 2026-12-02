"""Automatic save versions (BETA-HELPERS): rotation, pruning, listing and the restore choice.
All fixtures live in TemporaryDirectory; never use repository saves."""

from pathlib import Path
import tempfile
import unittest

from nba_gm_data import app_actions
from nba_gm_data.save import load_save, write_save
from nba_gm_data.save_recovery import (
    CHECKPOINT_KEEP, CHECKPOINT_MIN_SECONDS, SaveRecoveryError, checkpoint_paths, ensure_new_save_path,
    keep_checkpoint, list_checkpoints, previous_backup_path, restore_checkpoint,
)
from tests.test_save_recovery import fixture


class SaveVersionTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="nba-versions-test-")
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)
        self.path = self.directory / "career.json"
        write_save(self.path, fixture("v0", count=0))

    def update(self, marker, date):
        save = load_save(self.path)
        save["marker"] = marker
        save["state"]["current_date"] = date
        write_save(self.path, save)

    def test_a_write_keeps_a_version_named_for_the_game_date(self):
        self.update("v1", "2026-10-02")
        self.update("v2", "2026-10-03")
        rows = list_checkpoints(self.path)
        self.assertEqual(len(rows), 1)  # the second write is the same minute: one version is enough
        self.assertEqual(rows[0]["game_date"], "2026-10-01")
        self.assertTrue(rows[0]["id"].startswith("career.json.backup-"))

    def test_versions_are_spaced_by_real_time_and_game_date_and_pruned_to_five(self):
        self.update("v1", "2026-10-02")
        start = 1_800_000_000
        for step in range(10):
            self.update(f"s{step}", f"2026-11-{step + 1:02d}")
            keep_checkpoint(self.path, {"state": {"current_date": f"2026-11-{step + 1:02d}"}}, now=start + step * (CHECKPOINT_MIN_SECONDS + 5))
        paths = checkpoint_paths(self.path)
        self.assertEqual(len(paths), CHECKPOINT_KEEP)
        self.assertEqual([row["game_date"] for row in list_checkpoints(self.path)][0], "2026-11-10")
        # The same game date again, even much later, adds nothing; a quick new date inside the window adds nothing.
        keep_checkpoint(self.path, {"state": {"current_date": "2026-11-10"}}, now=start + 10_000)
        keep_checkpoint(self.path, {"state": {"current_date": "2026-11-11"}}, now=start + 9 * (CHECKPOINT_MIN_SECONDS + 5) + 5)
        self.assertEqual(len(checkpoint_paths(self.path)), CHECKPOINT_KEEP)

    def test_restoring_a_version_rolls_back_and_can_be_undone(self):
        self.update("v1", "2026-10-02")
        self.update("v2", "2026-10-03")
        version = list_checkpoints(self.path)[0]["id"]
        restore_checkpoint(self.path, version)
        self.assertEqual(load_save(self.path)["marker"], "v0")
        # What was replaced is now the "previous" backup, so the choice can be undone.
        self.assertTrue(previous_backup_path(self.path).is_file())

    def test_unknown_or_path_like_version_is_refused(self):
        self.update("v1", "2026-10-02")
        for bad in ("../career.json", "nope.nbagm.zip", ""):
            with self.assertRaises(SaveRecoveryError):
                restore_checkpoint(self.path, bad)
        self.assertEqual(load_save(self.path)["marker"], "v1")

    def test_listing_and_the_recover_action_carry_versions(self):
        self.update("v1", "2026-10-02")
        self.update("v2", "2026-10-03")
        listing = app_actions.list_saves(self.directory)["saves"][0]
        self.assertEqual(len(listing["versions"]), 1)
        canonical = {"teams": [{"id": "t1", "abbrev": "GSW", "name": "Warriors"}]}
        app_actions.dispatch_app_action("recover_save", {"save_path": str(self.path), "version": listing["versions"][0]["id"]},
                                        root=self.directory, save_dir=self.directory, canonical=canonical)
        self.assertEqual(load_save(self.path)["marker"], "v0")

    def test_versions_do_not_leak_into_a_new_save_with_the_same_name(self):
        self.update("v1", "2026-10-02")
        self.path.unlink()
        for leftover in self.directory.glob("career.json.previous.nbagm.zip"):
            leftover.unlink()
        with self.assertRaises(SaveRecoveryError):
            ensure_new_save_path(self.path)


if __name__ == "__main__":
    unittest.main()
