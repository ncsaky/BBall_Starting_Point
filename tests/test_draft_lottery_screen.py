"""The lottery screen is offered once per draft year, before the first pick (LOTTERY-SCREEN-SKIP, 2026-12-01).

The order is drawn in May and saved. A saved order alone must not count as watched: the draft room starts at the odds
card in every phase that can show it until this team has opened the lottery."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.offseason_calendar import draft_dates
from nba_gm_data.save import create_league_save, load_save, run_draft_lottery, write_save

ROOT = Path(__file__).resolve().parents[1]
YEAR = "2027"
DRAFT_DAY = draft_dates(2027)[0].isoformat()
PHASES = [("playoffs", "2027-05-20"), ("re_signing", "2027-06-20"), ("draft", DRAFT_DAY)]


class DraftLotteryScreenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "save.json"
            create_league_save(ROOT, cls.canonical, "GSW", path, seed=23)
            run_draft_lottery(cls.canonical, path, year=YEAR, seed=4)
            cls.drawn = load_save(path)

    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "save.json"
        write_save(self.path, deepcopy(self.drawn))

    def at(self, phase, day, **extra):
        save = load_save(self.path)
        save["state"] = {"current_date": day, "phase": phase, "legal_actions": ["advance"]}
        save.update(extra)
        write_save(self.path, save)

    def call(self, action, **payload):
        return dispatch_app_action(action, {"save_path": self.path, "team": "GSW", "year": YEAR, "seed": 7, **payload},
                                   root=ROOT, save_dir=self.path.parent, canonical=self.canonical)

    def assert_offered(self, room):
        self.assertEqual(room["presentation_stage"], "odds")
        self.assertIs(room["lottery_seen"], False)
        self.assertEqual(room["state"]["status"], "locked_until_draft")
        self.assertEqual(len(room["lottery"]["odds"]), 16)
        self.assertFalse(room["lottery"]["reveal"])
        self.assertIsNone(room["current_selection"])

    def test_every_phase_that_can_show_the_lottery_starts_at_the_odds(self):
        for phase, day in PHASES:
            with self.subTest(phase=phase):
                self.at(phase, day)
                self.assert_offered(self.call("draft_room"))

    def test_last_years_finished_draft_does_not_open_this_years_room(self):
        old = {"year": "2026", "status": "completed", "current_index": 60, "draft": {"pending_draft_selections": []}}
        for phase, day in PHASES:
            with self.subTest(phase=phase):
                self.at(phase, day, draft_state=deepcopy(old))
                self.assert_offered(self.call("draft_room"))

    def test_a_watched_lottery_is_not_shown_again_and_the_order_is_untouched(self):
        self.at("re_signing", "2027-06-20")
        order = load_save(self.path)["draft_orders"][YEAR]
        reveal = self.call("draft_reveal_lottery")
        self.assertEqual((reveal["status"], reveal["first_viewing"]), ("revealed", True))
        self.assertEqual(len(reveal["room"]["lottery"]["reveal"]), 16)
        self.assertEqual(load_save(self.path)["draft_orders"][YEAR], order)
        room = self.call("draft_room")
        self.assertEqual((room["presentation_stage"], room["lottery_seen"]), ("reveal", True))
        self.at("draft", DRAFT_DAY)
        night = self.call("draft_room")
        self.assertEqual(night["presentation_stage"], "draft")
        self.assertEqual(night["state"]["current_index"], 0)
        self.assertFalse(self.call("draft_reveal_lottery")["first_viewing"])

    def test_draft_night_shows_it_first_then_opens_the_board_with_no_pick_made(self):
        self.at("draft", DRAFT_DAY)
        self.assert_offered(self.call("draft_room"))
        self.call("draft_reveal_lottery")
        self.call("advance_save", draft_enter=True)
        room = self.call("draft_room")
        self.assertEqual((room["presentation_stage"], room["state"]["current_index"]), ("draft", 0))
        self.assertEqual(room["current_selection"]["selection"]["overall_pick"], 1)

    def test_a_draft_already_under_way_stays_on_the_board(self):
        self.at("draft", DRAFT_DAY)
        self.call("draft_sim_to_user")
        save = load_save(self.path)
        self.assertGreater(save["draft_state"]["current_index"], 0)
        self.assertEqual(self.call("draft_room")["presentation_stage"], "draft")

    def test_each_team_gets_its_own_first_viewing_and_shared_leagues_are_not_held(self):
        self.at("draft", DRAFT_DAY)
        self.call("draft_reveal_lottery")
        self.assert_offered(self.call("draft_room", team="MIA"))
        self.at("draft", DRAFT_DAY, multiplayer_state={"revision": 1})
        self.assertEqual(self.call("draft_room", team="MIA")["presentation_stage"], "draft")


if __name__ == "__main__":
    unittest.main()
