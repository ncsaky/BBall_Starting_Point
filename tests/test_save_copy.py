"""SAVE-COPY-1215: a test copy of a save shares no file with the original.

On Dec 15 a plain copy of a save's manifest wrote five revisions into the original's history database, because the
manifest names its history file. ``save_copy.copy_save`` gives the copy its own history and season files. These tests
write to copies the way the game does and check that every file of the original stays byte for byte the same, and that
a plain copy really would have reached it (so the test can tell the difference).
"""
from __future__ import annotations

import gzip
import hashlib
import json
import shutil
import sqlite3
import tempfile
import unittest
import uuid
from contextlib import closing
from pathlib import Path

from nba_gm_data import app_actions as aa
from nba_gm_data.save import load_save, write_save
from nba_gm_data.save_copy import SaveCopyError, component_paths, copy_save

ROOT = Path(__file__).resolve().parents[1]


def digests(paths: dict[str, Path]) -> dict[str, str | None]:
    """Content of every data file. SQLite's -wal/-shm journal files come and go as connections in this process open and
    close (their content is checked separately: the original's write-ahead log must hold no pending write)."""
    return {key: hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
            for key, path in paths.items() if key not in {"history-wal", "history-shm"}}


def pending_wal_bytes(paths: dict[str, Path]) -> int:
    wal = paths.get("history-wal")
    return wal.stat().st_size if wal is not None and wal.exists() else 0


def revision(database: Path) -> int:
    with closing(sqlite3.connect(f"{database.as_uri()}?mode=ro", uri=True)) as connection:
        return int(connection.execute("SELECT COALESCE(MAX(revision), 0) FROM history_records").fetchone()[0])


def write_like_the_game(path: Path) -> None:
    """Load and publish the save as a game day does: a new box-score line goes into the history database it names."""
    save = load_save(path)
    save.setdefault("player_game_logs", []).append({"id": f"log_{uuid.uuid4().hex}", "game_id": "game_00",
                                                    "player_id": "p1", "points": 12, "date": "2026-11-01"})
    write_save(path, save)


class SaveCopyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.tmp.name) / "saves"
        cls.folder.mkdir()
        canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "BKN", "name": "orig", "seed": 7}, root=ROOT,
                                         save_dir=cls.folder, canonical=canonical)
        cls.source = Path(created["save_path"])
        write_like_the_game(cls.source)   # make sure the original has a published history database
        cls.parts = component_paths(cls.source)
        assert cls.parts["history"].is_file(), "the original has its own history database"

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_writes_to_a_copy_in_the_same_folder_never_reach_the_original(self):
        before = digests(self.parts)
        start = revision(self.parts["history"])
        copy = self.folder / "zz_copy.json"
        mine = copy_save(self.source, copy)
        self.assertEqual(mine["history"].name, "zz_copy.history.sqlite3")
        self.assertFalse(set(mine.values()) & set(self.parts.values()), "no file in common")
        for _ in range(3):
            write_like_the_game(copy)
        self.assertEqual(digests(self.parts), before, "every file of the original is unchanged")
        self.assertEqual(pending_wal_bytes(self.parts), 0, "and nothing is waiting in its write-ahead log")
        self.assertEqual(revision(self.parts["history"]), start)
        self.assertGreater(revision(mine["history"]), start, "the copy's own history took the writes")
        self.assertEqual(load_save(copy)["history_store"]["path"], "zz_copy.history.sqlite3")

    def test_a_copy_in_another_folder_keeps_the_name_and_stays_apart(self):
        before = digests(self.parts)
        elsewhere = Path(self.tmp.name) / "elsewhere"
        mine = copy_save(self.source, elsewhere / self.source.name)
        self.assertEqual(mine["manifest"].name, self.source.name)
        self.assertTrue(all(path.parent == elsewhere.resolve() for path in mine.values()))
        write_like_the_game(elsewhere / self.source.name)
        self.assertEqual(digests(self.parts), before)

    def test_a_plain_copy_of_the_manifest_would_have_written_into_the_original(self):
        # The hazard the copier exists for, shown on a disposable copy so the real original stays clean.
        base = self.folder / "zz_base.json"
        theirs = copy_save(self.source, base)
        start = revision(theirs["history"])
        plain = self.folder / "zz_plain.json"
        shutil.copyfile(base, plain)
        write_like_the_game(plain)
        self.assertGreater(revision(theirs["history"]), start, "a plain copy writes into the history it names")

    def test_refuses_a_destination_that_already_has_files(self):
        with self.assertRaises((SaveCopyError, ValueError)):
            copy_save(self.source, self.source)
        taken = self.folder / "zz_taken.json"
        copy_save(self.source, taken)
        with self.assertRaises((SaveCopyError, ValueError)):
            copy_save(self.source, taken)


class SeasonFileTests(unittest.TestCase):
    def test_season_archive_and_outlook_files_get_their_own_copies(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            packed = gzip.compress(b'{"season":"2030-31","tables":{}}', mtime=0)
            digest = hashlib.sha256(packed).hexdigest()
            season_file = folder / f"other_save.season-2030-31.{digest[:12]}.json.gz"
            season_file.write_bytes(packed)
            (folder / "orig.outlook").write_text('{"stamp": []}')
            manifest = {"meta": {"save_snapshot_id": "x"},
                        "season_archive": {"version": 1, "seasons": {"2030-31": {"file": season_file.name, "sha256": digest}}}}
            (folder / "orig.json").write_text(json.dumps(manifest))
            source_parts = component_paths(folder / "orig.json")
            before = digests(source_parts)
            mine = copy_save(folder / "orig.json", folder / "zz.json")
            self.assertEqual(mine["season-2030-31"].name, f"zz.season-2030-31.{digest[:12]}.json.gz")
            self.assertEqual(mine["season-2030-31"].read_bytes(), packed)
            self.assertEqual(mine["outlook"].name, "zz.outlook")
            self.assertTrue(mine["outlook"].is_file())
            self.assertFalse(set(mine.values()) & set(source_parts.values()))
            self.assertEqual(digests(source_parts), before)
            self.assertEqual(json.loads((folder / "orig.json").read_text()), manifest)


if __name__ == "__main__":
    unittest.main()
