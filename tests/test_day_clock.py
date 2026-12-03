"""REAL-TIME-CLOCK: a day's games are played at their tip-off, and the day can still be finished by an ordinary sim."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data import day_clock, save as engine
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.resource_paths import game_resource_root

ROOT = Path(game_resource_root())


class DayClockTests(unittest.TestCase):
    def test_tip_off_follows_the_home_arena(self):
        monday, sunday = {"gameDate": "2026-11-02"}, {"gameDate": "2026-11-01"}
        self.assertEqual([day_clock.tip_off(monday, t) // 60 for t in ("BOS", "MIL", "LAL")], [19, 20, 22])
        self.assertLess(day_clock.tip_off(sunday, "BOS"), day_clock.tip_off(monday, "BOS"))

    def test_games_play_at_tip_off_and_the_day_still_finishes(self):
        canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "clock.json"
            saved = engine.create_league_save(ROOT, canonical, "GSW", path, seed=17)
            self.assertTrue(engine.ensure_game_settings(saved)["real_time_clock"])
            engine.set_save_date_phase(saved, "2026-11-03")
            saved["lifecycle_state"] = {"through_date": "2026-11-03", "health_game_ids": []}
            engine.write_save(path, saved)

            def act(name, **payload):
                return dispatch_app_action(name, {"save_path": str(path), **payload}, root=ROOT,
                                           save_dir=Path(directory), canonical=canonical)

            clock = act("home")["day_clock"]
            self.assertEqual(clock["date"], "2026-11-04")
            times = sorted({game["tip_off"] for game in clock["games"]})
            self.assertTrue(1 < len(times) <= 3)
            first = act("advance_save", days=1, tipoff_through=times[0], seed=7)
            due = sum(game["tip_off"] == times[0] for game in clock["games"])
            self.assertEqual(first["result"]["games_simulated"], due)
            self.assertEqual(first["home"]["save"]["current_date"], "2026-11-03")
            self.assertEqual(sum(game["played"] for game in first["home"]["day_clock"]["games"]), due)
            again = act("advance_save", days=1, tipoff_through=times[0], seed=7)
            self.assertEqual(again["result"]["games_simulated"], 0)
            rest = act("advance_save", days=1, seed=7)   # any ordinary sim button finishes the day
            self.assertEqual(rest["home"]["save"]["current_date"], "2026-11-04")
            self.assertEqual(rest["result"]["games_simulated"], len(clock["games"]) - due)
            record = engine.load_save(path)["team_records"]
            self.assertEqual(sum(r["wins"] + r["losses"] for r in record.values()), 2 * len(clock["games"]))


class RookieOptionStopTests(unittest.TestCase):
    """An undecided rookie option stops the calendar on its deadline, also when days pass one at a time."""

    def test_one_day_step_onto_the_deadline_stops(self):
        from unittest import mock
        from nba_gm_data.app_actions import rookie_option_stop
        row = {"player_id": "p", "name": "P", "salary": 1_000_000, "season": "2027-28"}
        with mock.patch("nba_gm_data.save.rookie_option_deadline_for", return_value="2026-10-30"), \
                mock.patch("nba_gm_data.offseason_decisions.user_pending_options", return_value=[row]):
            self.assertEqual(rookie_option_stop({}, {}, "2026-10-29", "2026-10-30")["date"], "2026-10-30")
            self.assertIsNone(rookie_option_stop({}, {}, "2026-10-30", "2026-10-31"))
            self.assertIsNone(rookie_option_stop({}, {}, "2026-10-28", "2026-10-29"))


if __name__ == "__main__":
    unittest.main()
