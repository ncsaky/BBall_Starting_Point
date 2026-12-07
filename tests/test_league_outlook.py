import inspect
import unittest

from nba_gm_data import app_actions


class LeagueOutlookWiringTest(unittest.TestCase):
    """The Welcome's five-year view (gui/rating-outlook.js) reads one action; it must stay read-only."""

    def test_action_is_listed_and_never_mutates(self) -> None:
        self.assertNotIn("league_outlook", app_actions.MUTATING_ACTIONS)
        self.assertNotIn("write_save", inspect.getsource(app_actions.league_outlook_view))
        self.assertIn('action == "league_outlook"', inspect.getsource(app_actions))


if __name__ == "__main__":
    unittest.main()
