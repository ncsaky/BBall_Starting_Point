"""OFFER-PROTO-1215: Home's "Can be extended" list (app_actions.extension_board_action).

Each player's status is the one his talks would open with today, read without storing anything (looking is not a
refusal), and the list carries no salary, ask or range. A stored hold shows its date only while the date is ahead.
"""
from __future__ import annotations

import hashlib
from datetime import date, timedelta
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from nba_gm_data import app_actions as aa
from nba_gm_data import contract_talks

ROOT = Path(__file__).resolve().parents[1]
ROW_KEYS = {"player_id", "name", "status", "word", "title"}


class ExtensionBoardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.save_dir = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "BKN", "name": "board", "seed": 7}, root=ROOT, save_dir=cls.save_dir, canonical=cls.canonical)
        cls.save_path = created["save_path"]
        cls.room = cls.call("extension_room", {"team": "BKN"})
        before = hashlib.md5(Path(cls.save_path).read_bytes()).hexdigest()
        cls.board = cls.call("extension_board", {})
        cls.unchanged = before == hashlib.md5(Path(cls.save_path).read_bytes()).hexdigest()

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def call(cls, action: str, payload: dict) -> dict:
        return aa.dispatch_app_action(action, {"save_path": cls.save_path, **payload}, root=ROOT, save_dir=cls.save_dir, canonical=cls.canonical)

    def test_looking_stores_nothing_and_shows_no_money(self):
        self.assertTrue(self.unchanged, "the save file is byte for byte the same")
        self.assertTrue(self.board["rows"])
        for row in self.board["rows"]:
            self.assertEqual(set(row), ROW_KEYS)
            self.assertNotIn("$", row["title"] + row["word"])

    def test_each_status_is_the_one_his_talks_would_open_with(self):
        by_id = {row["player_id"]: row for row in self.board["rows"]}
        for candidate in self.room["candidates"]:
            row = by_id[candidate["player_id"]]
            if not candidate["eligible"]:
                self.assertEqual(row["status"], "not_yet", row)
            elif candidate.get("waits_for_free_agency"):
                self.assertIn(row["status"], {"waits", "asked_out"}, row)
            else:
                self.assertIn(row["status"], {"willing", "asked_out"}, row)
                if row["status"] == "willing":
                    self.assertIn("window closes", row["title"])

    def test_a_hold_shows_its_date_only_while_it_lasts(self):
        today = self.board["date"]
        target = next(c for c in self.room["candidates"] if c["eligible"])
        shift = lambda days: (date.fromisoformat(today) + timedelta(days=days)).isoformat()   # noqa: E731
        later, earlier = shift(10), shift(-3)

        def stance(record):
            real = contract_talks.current_record

            def fake(save, team_id, player_id, day, kind=None):
                return record if player_id == target["player_id"] else real(save, team_id, player_id, day, kind)
            with mock.patch.object(contract_talks, "current_record", fake):
                rows = self.call("extension_board", {})["rows"]
            return next(r for r in rows if r["player_id"] == target["player_id"])

        live = stance({"status": "on-hold", "hold": {"until": later, "reason": "asked_out"}})
        self.assertEqual((live["status"], live["word"]), ("on_hold", f"On hold to {contract_talks.day_label(later)}"))
        self.assertEqual(stance({"status": "on-hold", "hold": {"until": earlier}})["status"], "willing", "a lapsed hold")
        self.assertEqual(stance({"status": "on-hold", "hold": {}})["status"], "willing", "a hold with no date")
        self.assertEqual(stance({"status": "on-hold", "hold": {"reason": "stepped_away"}})["word"], "You stepped away")
        self.assertEqual(stance({"status": "waiting"})["status"], "talking")
        # PASS 6: his offer waiting for an answer says so, with its last day; once it has run out, plain talks.
        offer = stance({"status": "open", "counter_years": 3, "counters": {"3": {"until": later, "aav": 20.0}}})
        self.assertEqual((offer["status"], offer["word"]), ("offer", "Offer waits"))
        self.assertIn(contract_talks.day_label(later), offer["title"])
        self.assertNotIn("20", offer["title"], "no money on the list")
        gone = stance({"status": "open", "counter_years": 3, "counters": {"3": {"until": earlier, "aav": 20.0}}})
        self.assertEqual(gone["status"], "talking")


if __name__ == "__main__":
    unittest.main()
