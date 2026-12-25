"""PASS16: Keep's Talk button says why when no talk can be had today."""
from __future__ import annotations

import unittest

from nba_gm_data.app_actions import keep_talk_reasons


class KeepTalkTests(unittest.TestCase):
    def rows(self, candidates):
        rows = [{"player_id": "short", "free_agent": False}, {"player_id": "willing", "free_agent": False},
                {"player_id": "mine", "free_agent": True}]
        keep_talk_reasons(rows, {}, "team", candidates, "2027-01-10")
        return {row["player_id"]: row.get("no_talk") for row in rows}

    def test_only_a_player_who_cannot_talk_today_gets_a_reason(self):
        why = self.rows([{"player_id": "short", "eligible": False, "eligibility_reason": "He can re-sign when it ends."},
                         {"player_id": "willing", "eligible": True}])
        self.assertEqual({"short": "He can re-sign when it ends.", "willing": None, "mine": None}, why)

    def test_nothing_is_ruled_out_when_no_room_could_be_read(self):
        self.assertEqual({"short": None, "willing": None, "mine": None}, self.rows([]))


if __name__ == "__main__":
    unittest.main()
