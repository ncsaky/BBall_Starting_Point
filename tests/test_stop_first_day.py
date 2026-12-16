"""PASS61-STOP: Stop early in a watched sim's first day drops that day instead of playing it out, saving and redrawing.

Only the Stop button's own stop, only the first day, only before anything of that day but its date reached the page,
and never a word of it written: the save on disk stays on the day the sim began.
"""

import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from nba_gm_data import save as sv
from nba_gm_data.app_server import GuiThreadingHTTPServer
from nba_gm_data.simulation_progress import (SimulationStop, first_day_may_drop, progress_listener,
                                             request_simulation_stop_from_game, watch_state)


class FirstDayDropTests(unittest.TestCase):
    def fixture(self, phase="regular_season"):
        return {"version": sv.SAVE_VERSION, "meta": {"season": "2026-27", "seed": 17},
                "state": {"current_date": "2026-11-28", "phase": phase},
                "schedule_state": {"simulated_game_ids": []}, "applied_development_months": ["2026-11"]}

    def run_days(self, save, stop, *, before_check=None, drop=True, to_date="2026-12-02"):
        """advance_save with a stand-in day: its date turns (a change to this copy), then the first safe point."""
        days = []

        def day(root, canonical, path, save, current, target, seed):
            sv.set_save_date_phase(save, target)
            save.setdefault("touched", []).append(target)
            if before_check:
                before_check(target)
            sv.drop_first_day_if_stopped()
            save["schedule_state"]["simulated_game_ids"].append(target)
            days.append(target)
            return {"ai_applied_count": 0, "inseason_free_agent_signings": 0}

        with patch.object(sv, "advance_save_day", side_effect=day), patch.object(sv, "write_save") as write, \
                progress_listener(lambda event: stop.note_sent(event), stop_event=stop):
            result = sv.advance_save(Path("."), {}, Path("unused.json"), to_date=to_date, prepared_save=save,
                                     drop_unshown_first_day=drop)
        return result, days, write

    def test_stop_button_before_anything_shown_drops_the_first_day_and_writes_nothing(self):
        stop = SimulationStop()
        result, days, write = self.run_days(self.fixture(), stop, before_check=lambda target: stop.stop_by_user())
        self.assertEqual(result["status"], "stopped")
        self.assertEqual(result["from_date"], "2026-11-28")
        self.assertEqual(result["through_date"], "2026-11-28")
        self.assertEqual(result["dropped_day"], "2026-11-29")
        self.assertEqual(result["phase"], "regular_season")
        self.assertEqual(result["games_simulated"], 0)
        self.assertEqual(result["development_months_processed"], ["2026-11"])
        self.assertEqual(days, [])
        write.assert_not_called()

    def test_a_stop_of_the_games_own_plays_the_day_out_and_saves_it(self):
        stop = SimulationStop()
        result, days, write = self.run_days(self.fixture(), stop, before_check=lambda target: stop.set())
        self.assertEqual((result["status"], result["through_date"], days), ("stopped", "2026-11-29", ["2026-11-29"]))
        self.assertNotIn("dropped_day", result)
        write.assert_called_once()

    def test_a_stop_from_a_hurt_player_or_a_call_is_never_dropped(self):
        stop = SimulationStop()

        def hurt_then_stop(target):
            watch_state().setdefault("injuries", []).append({"player_id": "p1"})
            request_simulation_stop_from_game()
            stop.stop_by_user()

        result, days, write = self.run_days(self.fixture(), stop, before_check=hurt_then_stop)
        self.assertEqual((result["through_date"], days), ("2026-11-29", ["2026-11-29"]))
        write.assert_called_once()

    def test_any_stop_the_game_asked_for_keeps_the_day_whatever_it_noted(self):
        stop = SimulationStop()

        def game_then_user(target):
            request_simulation_stop_from_game()   # a reason of the game's own, kept anywhere (or nowhere) in the watch
            stop.stop_by_user()

        result, days, write = self.run_days(self.fixture(), stop, before_check=game_then_user)
        self.assertEqual((result["through_date"], days), ("2026-11-29", ["2026-11-29"]))
        self.assertTrue(stop.by_game)
        write.assert_called_once()

    def test_once_a_game_or_offer_has_been_shown_the_day_is_finished(self):
        stop = SimulationStop()

        def shown_then_stop(target):
            stop.note_sent({"kind": "game"})
            stop.stop_by_user()

        result, days, write = self.run_days(self.fixture(), stop, before_check=shown_then_stop)
        self.assertEqual((result["through_date"], days), ("2026-11-29", ["2026-11-29"]))
        write.assert_called_once()

    def test_only_the_first_day_can_be_dropped(self):
        stop = SimulationStop()
        result, days, write = self.run_days(
            self.fixture(), stop, before_check=lambda target: target == "2026-11-30" and stop.stop_by_user())
        self.assertEqual((result["status"], result["through_date"]), ("stopped", "2026-11-30"))
        self.assertEqual(days, ["2026-11-29", "2026-11-30"])
        write.assert_called_once()

    def test_callers_that_keep_their_save_and_other_phases_never_drop(self):
        for save, drop in ((self.fixture(), False), (self.fixture("free_agency"), True)):
            with self.subTest(phase=save["state"]["phase"], drop=drop):
                stop = SimulationStop()
                result, days, write = self.run_days(save, stop, before_check=lambda target: stop.stop_by_user(),
                                                    drop=drop)
                self.assertEqual(days, ["2026-11-29"])
                self.assertNotIn("dropped_day", result)
                write.assert_called_once()

    def test_without_a_stop_the_check_changes_nothing(self):
        stop = SimulationStop()
        result, days, write = self.run_days(self.fixture(), stop)
        self.assertEqual(result["status"], "advanced")
        self.assertEqual(days, ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"])
        self.assertFalse(first_day_may_drop())


class StopFlagTests(unittest.TestCase):
    def test_only_updates_beyond_the_date_count_as_shown(self):
        stop = SimulationStop()
        for kind in ("start", "date"):
            stop.note_sent({"kind": kind})
        self.assertFalse(stop.shown)
        stop.note_sent({"kind": "offers"})
        self.assertTrue(stop.shown)

    def test_the_servers_stop_request_is_marked_as_the_stop_buttons(self):
        stop = SimulationStop()
        server = SimpleNamespace(simulation_control_lock=threading.Lock(), active_simulation=("sim-1", stop),
                                 simulation_pace=None)
        self.assertEqual(GuiThreadingHTTPServer.request_simulation_stop(server, "other")["status"], "not_running")
        self.assertFalse(stop.is_set())
        self.assertEqual(GuiThreadingHTTPServer.request_simulation_stop(server, "sim-1")["status"], "stop_requested")
        self.assertTrue(stop.is_set() and stop.by_user)

    def test_a_plain_event_still_stops(self):
        stop = threading.Event()
        server = SimpleNamespace(simulation_control_lock=threading.Lock(), active_simulation=("sim-1", stop),
                                 simulation_pace=None)
        GuiThreadingHTTPServer.request_simulation_stop(server, "sim-1")
        self.assertTrue(stop.is_set())


if __name__ == "__main__":
    unittest.main()
