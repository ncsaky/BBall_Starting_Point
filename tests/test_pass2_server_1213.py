"""Pass 2 (Dec 13 night): a request no longer loads the whole save just to read which starting universe it uses."""

from __future__ import annotations

import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from nba_gm_data import app_actions


class BaselineFieldsTests(unittest.TestCase):
    def setUp(self) -> None:
        app_actions._BASELINE_FIELDS.clear()

    def test_fields_are_read_once_until_the_file_changes(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "career.json"
            path.write_text("{}", encoding="utf-8")
            loads = []

            def fake_load(target):
                loads.append(target)
                return {"version": "league_save_v1", "meta": {"starting_data_version": "v7", "canonical_hash": "abc", "other": 1}}

            with mock.patch.object(app_actions, "load_save", side_effect=fake_load):
                first = app_actions._baseline_fields(path)
                second = app_actions._baseline_fields(path)
                self.assertEqual(len(loads), 1)
                self.assertEqual(first, second)
                self.assertEqual(first, {"version": "league_save_v1", "meta": {"starting_data_version": "v7", "canonical_hash": "abc"}})
                # A write (new size and time) reads the fields again.
                time.sleep(0.01)
                path.write_text('{"x": 1}', encoding="utf-8")
                os.utime(path, None)
                app_actions._baseline_fields(path)
                self.assertEqual(len(loads), 2)

    def test_baseline_choice_is_the_same_as_from_the_whole_save(self) -> None:
        from nba_gm_data.baselines import baseline_for_save

        canonical = {"meta": {"starting_data_version": "v7"}, "players": []}
        whole = {"version": "league_save_v1", "meta": {"starting_data_version": "v7", "canonical_hash": "abc"}, "teams": [1, 2]}
        fields = {"version": "league_save_v1", "meta": {"starting_data_version": "v7", "canonical_hash": "abc"}}
        self.assertIs(baseline_for_save(canonical, whole), canonical)
        self.assertIs(baseline_for_save(canonical, fields), canonical)


if __name__ == "__main__":
    unittest.main()
