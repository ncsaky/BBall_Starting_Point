"""The automatic previous save is kept as copies of the save's files, not a zip made on every write (SAVE-BACKUP-SPEED).

All fixtures live in TemporaryDirectory; never use repository saves."""

from contextlib import closing
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import zipfile

from nba_gm_data import save_recovery as recovery
from nba_gm_data.history_store import history_sidecar_path
from nba_gm_data.save import load_save, write_save
from nba_gm_data.save_recovery import (
    SaveRecoveryError, list_checkpoints, previous_backup_path, recover_previous_save, restore_checkpoint, restore_export,
)
from tests.test_save_recovery import fixture

# A write that dies part way through, without any cleanup running (the process is killed).
CRASHING_WRITE = '''
import os, sys
from pathlib import Path
from nba_gm_data import save_recovery as recovery
from nba_gm_data.save import load_save, write_save
target, boundary = Path(sys.argv[1]), sys.argv[2]
replace, clone = Path.replace, recovery.clone_file
def crashing_replace(source, destination):
    kind = {recovery.previous_backup_path(target): "record", target: "manifest"}.get(Path(destination))
    if kind and boundary == "before_" + kind:
        os._exit(72)
    result = replace(source, destination)
    if kind and boundary == "after_" + kind:
        os._exit(72)
    return result
def crashing_clone(source, destination):
    clone(source, destination)
    if boundary == "after_first_copy":
        os._exit(72)
Path.replace, recovery.clone_file = crashing_replace, crashing_clone
save = load_save(target)
save["marker"] = "third"
save["player_game_logs"] = [{"game_id": "third", "player_id": "p1", "points": 3, "date": "2026-10-03"}]
write_save(target, save)
'''


class PreviousSaveSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="nba-previous-test-")
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)
        self.path = self.directory / "career.json"
        write_save(self.path, fixture("first"))

    def move(self, marker):
        """One game move: new hot state and new history rows."""
        save = load_save(self.path)
        save["marker"] = marker
        save["player_game_logs"] = [{"game_id": marker, "player_id": "p1", "points": 1, "date": "2026-10-02"}]
        write_save(self.path, save)

    def state(self):
        """What a player could see of the save: everything but the ids every write and restore replaces."""
        save = load_save(self.path, include_history=True)
        save["meta"].pop("save_snapshot_id")
        save["history_store"].pop("path")
        return save

    def record(self):
        with zipfile.ZipFile(previous_backup_path(self.path)) as archive:
            self.assertEqual(archive.namelist(), ["backup.json"])
            return json.loads(archive.read("backup.json"))

    def copies(self):
        return sorted(item.name for item in self.directory.glob("career.json.previous-*"))

    def recorded(self):
        return sorted(row["file"] for row in self.record()["members"].values())

    def test_recover_previous_save_goes_back_exactly_one_write(self):
        self.move("second")
        before_last = self.state()
        self.move("third")
        latest = self.state()
        recover_previous_save(self.path)
        self.assertEqual(self.state(), before_last)
        # What was replaced is the new previous save, so recovering again undoes the recovery.
        recover_previous_save(self.path)
        self.assertEqual(self.state(), latest)

    def test_changes_made_inside_the_live_files_do_not_reach_the_previous_save(self):
        before_last = self.state()
        self.move("second")
        history = history_sidecar_path(self.path, load_save(self.path))
        for damaged in (self.path, history):
            with damaged.open("r+b") as handle:   # in place: the same file, not a replacement
                handle.write(b"\0" * 4096)
        recover_previous_save(self.path)
        self.assertEqual(self.state(), before_last)

    def test_rows_still_in_the_write_ahead_log_are_part_of_the_previous_save(self):
        database = history_sidecar_path(self.path, load_save(self.path))
        with closing(sqlite3.connect(database)) as reader:
            # An open reader (a screen loading) stops SQLite from folding the log into the database.
            reader.execute("BEGIN")
            reader.execute("SELECT COUNT(*) FROM history_records").fetchone()
            self.move("second")
            self.assertGreater(Path(str(database) + "-wal").stat().st_size, 0)
            before_last = self.state()
            self.move("third")
            self.assertIn("history.sqlite3-wal", self.record()["members"])
        recover_previous_save(self.path)
        self.assertEqual(self.state(), before_last)

    def test_only_the_latest_copies_are_kept(self):
        for marker in ("second", "third", "fourth"):
            self.move(marker)
            self.assertEqual(self.copies(), self.recorded())
        self.assertEqual(len(self.copies()), 2)

    def test_a_disk_without_copy_on_write_gets_ordinary_copies(self):
        before_last = self.state()
        with patch.object(recovery, "_CLONEFILE", None):
            self.move("second")
            recover_previous_save(self.path)
        self.assertEqual(self.state(), before_last)

    def test_a_failed_write_of_the_record_keeps_the_old_previous_save(self):
        self.move("second")
        record, copies, live = previous_backup_path(self.path).read_bytes(), self.copies(), self.path.read_bytes()
        replace = Path.replace

        def fail_record(source, destination):
            if Path(destination) == previous_backup_path(self.path):
                raise OSError("disk full")
            return replace(source, destination)

        with patch.object(Path, "replace", fail_record), self.assertRaisesRegex(OSError, "disk full"):
            self.move("third")
        self.assertEqual((previous_backup_path(self.path).read_bytes(), self.copies(), self.path.read_bytes()),
                         (record, copies, live))
        recover_previous_save(self.path)
        self.assertEqual(load_save(self.path)["marker"], "first")

    def test_a_write_killed_part_way_leaves_a_whole_previous_save(self):
        environment = {**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parents[1] / "src"),
                       "PYTHONDONTWRITEBYTECODE": "1"}
        # boundary -> (the live save afterwards, what "recover previous save" then gives)
        expected = {"after_first_copy": ("second", "first"), "before_record": ("second", "first"),
                    "after_record": ("second", "second"), "before_manifest": ("second", "second"),
                    "after_manifest": ("third", "second")}
        root = self.directory
        for boundary, (live, recovered) in expected.items():
            with self.subTest(boundary=boundary), tempfile.TemporaryDirectory(dir=root) as folder:
                self.directory, self.path = Path(folder), Path(folder) / "career.json"
                write_save(self.path, fixture("first"))
                self.move("second")
                crashed = subprocess.run([sys.executable, "-c", CRASHING_WRITE, str(self.path), boundary],
                                         env=environment, capture_output=True, timeout=60)
                self.assertEqual(crashed.returncode, 72, crashed.stderr.decode())
                self.assertEqual(load_save(self.path)["marker"], live)
                recover_previous_save(self.path)
                self.assertEqual(load_save(self.path, include_history=True)["marker"], recovered)
                # The next move clears out whatever the dead process left behind.
                self.move("after")
                self.move("later")
                self.assertEqual(self.copies(), self.recorded())

    def test_a_large_save_zips_its_checkpoint_after_the_write_returns(self):
        release, zipping = threading.Event(), threading.Event()
        zip_members = recovery._zip_members

        def held(*args, **kwargs):
            if threading.current_thread().name == "save-checkpoint":
                zipping.set()
                release.wait(30)
            return zip_members(*args, **kwargs)

        first = self.state()
        with patch.object(recovery, "BACKGROUND_CHECKPOINT_BYTES", 0), patch.object(recovery, "_zip_members", held):
            try:
                self.move("second")          # returns while the checkpoint is still being made
                self.assertTrue(zipping.wait(10))
                self.assertEqual(list_checkpoints(self.path), [])
                self.move("third")           # replaces the previous save meanwhile, and starts no second checkpoint
                self.assertEqual(len(recovery._PACKING), 1)
            finally:
                release.set()
                recovery.finish_checkpoints()
        self.assertEqual(recovery._PACKING, {})
        versions = list_checkpoints(self.path)
        self.assertEqual(len(versions), 1)
        restore_checkpoint(self.path, versions[0]["id"])
        self.assertEqual(self.state(), first)

    def test_a_checkpoint_due_during_a_sim_is_zipped_once_the_sim_has_answered(self):
        """SAVE-WAIT: inside checkpoints_after (a sim, until its result has been sent) the zip waits, a small save's
        too, and is then made from the copy taken at the write."""
        started = threading.Event()
        zip_members = recovery._zip_members

        def watched(*args, **kwargs):
            started.set()
            return zip_members(*args, **kwargs)

        first = self.state()
        with patch.object(recovery, "_zip_members", watched):
            with recovery.checkpoints_after():
                self.move("second")          # the checkpoint comes due here
                self.assertEqual(len(recovery._PACKING), 1)
                self.move("third")           # replaces the previous save meanwhile, and starts no second checkpoint
                self.assertFalse(started.wait(0.5))
                self.assertEqual(list_checkpoints(self.path), [])
            recovery.finish_checkpoints()
        self.assertTrue(started.is_set())
        self.assertEqual(recovery._PACKING, {})
        versions = list_checkpoints(self.path)
        self.assertEqual(len(versions), 1)
        restore_checkpoint(self.path, versions[0]["id"])
        self.assertEqual(self.state(), first)

    def test_a_hold_never_let_go_still_keeps_the_checkpoint(self):
        with patch.object(recovery, "HOLD_LIMIT_SECONDS", 0.2), recovery.checkpoints_after():
            self.move("second")
            recovery.finish_checkpoints()    # the zip goes ahead once the hold limit has passed
            self.assertEqual(len(list_checkpoints(self.path)), 1)

    def test_the_record_is_refused_anywhere_but_beside_its_own_files(self):
        self.move("second")
        live = self.path.read_bytes()
        record = previous_backup_path(self.path).read_bytes()
        with self.assertRaisesRegex(SaveRecoveryError, "exported"):
            restore_export(self.directory / "uploaded.json", record)
        self.assertFalse((self.directory / "uploaded.json").exists())
        changed = self.record()
        changed["members"]["save.json"]["file"] = "../career.json"
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("backup.json", json.dumps(changed))
        previous_backup_path(self.path).write_bytes(output.getvalue())
        with self.assertRaisesRegex(SaveRecoveryError, "unexpected file"):
            recover_previous_save(self.path)
        previous_backup_path(self.path).write_bytes(record)
        (self.directory / self.copies()[0]).unlink()
        with self.assertRaisesRegex(SaveRecoveryError, "missing or damaged"):
            recover_previous_save(self.path)
        self.assertEqual(self.path.read_bytes(), live)


if __name__ == "__main__":
    unittest.main()
