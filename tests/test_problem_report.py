"""The one-file problem report (BETA-HELPERS). Fixtures live in TemporaryDirectory."""

import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from nba_gm_data import app_actions, problem_report
from nba_gm_data.save import write_save
from tests.test_save_recovery import fixture

CANONICAL = {"teams": [{"id": "t1", "abbrev": "GSW", "name": "Warriors"}]}


class ProblemReportTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="nba-problem-report-")
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.saves = self.root / "saves"
        self.saves.mkdir()
        self.path = self.saves / "career.json"
        write_save(self.path, fixture("hello", count=2))
        patcher = patch.dict("os.environ", {"NBA_GM_NO_REVEAL": "1"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_action(self, payload):
        return app_actions.dispatch_app_action("problem_report", payload, root=self.root, save_dir=self.saves, canonical=CANONICAL)

    def test_report_packs_note_screen_details_log_and_the_save(self):
        problem_report.record_server_event("127.0.0.1 - GET /api/example")
        result = self.run_action({"save_path": str(self.path), "notes": {"summary": "The trade screen froze", "steps": "Opened trades"},
                                  "client_report": {"schema": "nba_gm_issue_v1", "context": {"view": "trades"}}})
        self.assertEqual(result["status"], "saved")
        self.assertTrue(result["included_save"])
        report = Path(result["path"])
        self.assertTrue(report.is_file())
        self.assertEqual(report.parent.resolve(), (self.saves / "problem-reports").resolve())
        with zipfile.ZipFile(report) as bundle:
            names = set(bundle.namelist())
            self.assertTrue({"note.txt", "runtime.json", "screen-details.json", "server-log-recent.txt", "save/career.nbagm.zip"} <= names)
            self.assertIn("The trade screen froze", bundle.read("note.txt").decode())
            self.assertIn("/api/example", bundle.read("server-log-recent.txt").decode())
            self.assertEqual(json.loads(bundle.read("screen-details.json"))["context"]["view"], "trades")
            self.assertNotIn(str(self.root), bundle.read("note.txt").decode())

    def test_the_save_can_be_left_out_and_no_save_is_fine(self):
        left_out = self.run_action({"save_path": str(self.path), "include_save": False, "notes": {"summary": "x"}})
        self.assertFalse(left_out["included_save"])
        with zipfile.ZipFile(left_out["path"]) as bundle:
            self.assertFalse([name for name in bundle.namelist() if name.startswith("save/")])
        none_open = self.run_action({"notes": {"summary": "start screen problem"}})
        self.assertEqual(none_open["save_note"], "No save was open.")

    def test_a_save_that_cannot_be_packed_still_makes_a_report(self):
        with patch("nba_gm_data.save_recovery.create_export", side_effect=ValueError("too big")):
            result = self.run_action({"save_path": str(self.path), "notes": {}})
        self.assertFalse(result["included_save"])
        self.assertIn("too big", result["save_note"])

    def test_only_the_newest_ten_reports_are_kept_and_other_folders_are_refused(self):
        for _ in range(12):
            self.run_action({"include_save": False, "notes": {}})
        self.assertEqual(len(list((self.saves / "problem-reports").glob("nba-gm-problem-*.zip"))), problem_report.KEEP_REPORTS)
        with self.assertRaises(app_actions.AppActionError):
            self.run_action({"save_path": "/etc/passwd"})

    def test_packaged_data_folder_is_used_when_set(self):
        with patch.dict("os.environ", {"NBA_GM_USER_DATA_DIR": str(self.root / "data")}):
            result = self.run_action({"include_save": False, "notes": {}})
        self.assertEqual(Path(result["folder"]), self.root / "data" / "reports")


if __name__ == "__main__":
    unittest.main()
