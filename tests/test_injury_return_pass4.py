"""Pass 4 (item 3): an injured player's games count is sent only when the schedule supports one. On June 17 2033 the
schedule had no games left, so Cason Wallace's ACL tear (back Feb 2 2034) counted "~0g" and Home read "Back next game".
The injury itself is unchanged: only what the screens are told."""
from __future__ import annotations

import unittest

from nba_gm_data.app_actions import current_injury, health_label, playoff_health_row
from nba_gm_data.save import injury_timeline, player_health_label

WALLACE = {"player_id": "p_wallace", "availability_status": "out", "return_date": "2034-02-02",
           "current_injury_label": "ACL tear", "current_injury_part": "knee", "current_injury_severity": "season_ending",
           "current_absence_games": 99, "games_missed": 100}


class InjuryTimelineTests(unittest.TestCase):
    def test_empty_schedule_has_no_count(self):
        label = player_health_label(WALLACE, "2033-06-17", [])
        self.assertEqual(label["label"], "ACL tear")           # was "ACL tear ~0g"
        self.assertIsNone(label["games_left"])
        self.assertEqual(label["schedule"], "unknown")
        self.assertEqual(label["return_date"], "2034-02-02")
        # Days of the schedule already played count for nothing either.
        self.assertEqual(player_health_label(WALLACE, "2033-06-17", ["2033-06-10", "2033-06-12"])["schedule"], "unknown")

    def test_partial_schedule_counts_every_game_left(self):
        days = ["2034-01-20", "2034-01-22", "2034-01-25", "2034-02-03"]
        label = player_health_label(WALLACE, "2034-01-18", days)
        self.assertEqual((label["label"], label["games_left"], label.get("beyond_schedule")), ("ACL tear ~3g", 3, None))
        # Back only after the schedule's last game: he misses every game on it (and the screens can say so).
        label = player_health_label({**WALLACE, "return_date": "2034-05-01"}, "2034-01-18", days)
        self.assertEqual((label["label"], label["games_left"], label["beyond_schedule"]), ("ACL tear ~4g", 4, True))

    def test_known_next_game(self):
        days = ["2034-02-01", "2034-02-02", "2034-02-04"]
        label = player_health_label(WALLACE, "2034-01-31", days)
        self.assertEqual((label["label"], label["games_left"]), ("ACL tear ~1g", 1))
        label = player_health_label(WALLACE, "2034-02-02", days)   # he can play on his return date
        self.assertEqual((label["label"], label["games_left"]), ("ACL tear ~0g", 0))

    def test_without_a_schedule(self):
        self.assertEqual(injury_timeline("2034-02-02", "2033-06-17"), {"games_left": None, "schedule": "unknown"})
        self.assertEqual(injury_timeline("2034-02-02", "2033-09-20"), {"games_left": None, "schedule": "unknown"})
        self.assertEqual(injury_timeline("2034-02-02", "2033-12-20"), {})       # in season: screens estimate from days
        self.assertEqual(injury_timeline(None, "2033-06-17"), {})
        self.assertEqual(player_health_label(WALLACE, "2033-12-20")["label"], "ACL tear")

    def test_card_banner_and_injury_report_have_no_summer_count(self):
        save = {"state": {"current_date": "2033-06-17"}, "injury_events": [
            {"player_id": "p_wallace", "start_date": "2032-10-30", "return_date": "2034-02-02", "diagnosis": "ACL tear"}]}
        self.assertEqual(current_injury(save, "p_wallace")["games_left"], None)    # was "about 96 games"
        self.assertEqual(current_injury(save, "p_wallace")["return_date"], "2034-02-02")
        save["state"]["current_date"] = "2033-12-20"
        self.assertEqual(current_injury(save, "p_wallace")["games_left"], 18)      # in season, as before
        self.assertIsNone(playoff_health_row(WALLACE, "2033-06-17")["games_estimate"])
        self.assertEqual(playoff_health_row(WALLACE, "2033-12-20")["games_estimate"], 18)
        self.assertEqual(health_label(WALLACE, "2033-06-17")["schedule"], "unknown")


if __name__ == "__main__":
    unittest.main()
