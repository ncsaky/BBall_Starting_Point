"""The lottery screen is offered once per draft year (LOTTERY-SCREEN-SKIP, 2026-12-01; LOTTERY-EVENT, 2026-12-01).

The order is drawn in May and saved. A saved order alone must not count as watched: before draft night the draft room
starts at the odds card until this team has opened the lottery. Since LOTTERY-EVENT the lottery is an event on its May
date (the sim stops for it), so draft night itself always opens on the board."""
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
PHASES = [("playoffs", "2027-05-20"), ("re_signing", "2027-06-20")]   # before draft night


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

    def test_draft_night_opens_on_the_board_with_the_lottery_to_look_back_at(self):
        self.at("draft", DRAFT_DAY)
        room = self.call("draft_room")
        self.assertEqual((room["presentation_stage"], room["state"]["current_index"]), ("draft", 0))
        self.assertEqual(room["current_selection"]["selection"]["overall_pick"], 1)
        self.assertEqual(len(room["lottery"]["reveal"]), 16)   # the drawn order is still there to look back at

    def test_no_reveal_before_the_lottery_date(self):
        save = load_save(self.path)
        save["draft_orders"].pop(YEAR)
        save["state"] = {"current_date": "2027-04-30", "phase": "playoffs", "legal_actions": ["advance"]}
        write_save(self.path, save)
        blocked = self.call("draft_reveal_lottery")
        self.assertEqual(blocked["status"], "blocked")
        self.assertIn("2027-05-09", blocked["notes"])
        self.assertNotIn(YEAR, load_save(self.path).get("draft_orders") or {})

    def test_a_draft_already_under_way_stays_on_the_board(self):
        self.at("draft", DRAFT_DAY)
        self.call("draft_sim_to_user")
        save = load_save(self.path)
        self.assertGreater(save["draft_state"]["current_index"], 0)
        self.assertEqual(self.call("draft_room")["presentation_stage"], "draft")

    def test_each_team_gets_its_own_first_viewing_and_shared_leagues_are_not_held(self):
        self.at("re_signing", "2027-06-20")
        self.call("draft_reveal_lottery")
        self.assert_offered(self.call("draft_room", team="MIA"))
        self.at("re_signing", "2027-06-20", multiplayer_state={"revision": 1})
        self.assertEqual(self.call("draft_room", team="MIA")["presentation_stage"], "reveal")

    def test_the_may_event_holds_the_sim_until_opened_and_records_it_once(self):
        # LOTTERY-EVENT: the order was drawn on its date during the playoffs; the person playing has not opened it.
        self.at("playoffs", "2027-05-09", draft_lottery_events={YEAR: {"date": "2027-05-09"}})
        waiting = self.call("draft_lottery_event")
        self.assertEqual(waiting["status"], "pending")
        event = waiting["event"]
        self.assertEqual((event["year"], event["date"]), (YEAR, "2027-05-09"))
        self.assertEqual(len(event["lottery"]["odds"]), 16)
        self.assertFalse(event["lottery"]["reveal"])                       # nothing given away before the choice
        held = self.call("advance_save", days=3, interactive=True)
        self.assertEqual(held["status"], "draft_lottery")
        self.assertEqual(held["lottery_checkpoint"]["year"], YEAR)
        self.assertEqual(load_save(self.path)["state"]["current_date"], "2027-05-09")
        self.assertEqual(held["home"]["save"]["lottery_event"]["year"], YEAR)
        order = load_save(self.path)["draft_orders"][YEAR]
        opened = self.call("draft_reveal_lottery", event=True)
        self.assertEqual((opened["status"], opened["first_viewing"]), ("revealed", True))
        self.assertEqual(len(opened["event"]["lottery"]["reveal"]), 16)
        self.assertEqual(opened["event"]["in_lottery"],
                         any(row["team"]["id"] == opened["event"]["team"]["id"] for row in event["lottery"]["odds"]))
        self.assertEqual(load_save(self.path)["draft_orders"][YEAR], order)   # watching or skipping changes nothing
        self.assertEqual(self.call("draft_lottery_event")["status"], "none")
        self.assertTrue(load_save(self.path)["draft_lottery_events"][YEAR]["seen"])
        self.assertFalse(self.call("draft_reveal_lottery", event=True)["first_viewing"])


if __name__ == "__main__":
    unittest.main()
