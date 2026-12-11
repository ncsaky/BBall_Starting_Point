"""UI notes, 2026-12-10 (batch 21:05): free agents still unsigned can be signed from late summer through the season,
and the save's status carries the opening-roster deadline the Home "Sim N days" control runs up to."""
import unittest

from nba_gm_data.save import legal_actions_for_phase, status_roster_deadline


class UiNotes1210dTests(unittest.TestCase):
    def test_signings_open_after_the_market_days(self) -> None:
        for phase in ("offseason", "training_camp", "preseason", "regular_season"):
            self.assertIn("free_agent_signings", legal_actions_for_phase(phase), phase)

    def test_roster_deadline_follows_the_season_that_starts_that_autumn(self) -> None:
        for today in ("2027-07-04", "2027-09-01", "2027-10-02", "2028-01-15"):
            self.assertEqual(status_roster_deadline({"state": {"current_date": today}}), "2027-10-20", today)
        self.assertIsNone(status_roster_deadline({"state": {}}))


if __name__ == "__main__":
    unittest.main()
