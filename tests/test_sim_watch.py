"""What a watched sim does for the person playing (sim_watch.py): stop for a chosen player's injury, report new offers."""
import tempfile
import threading
import unittest
from unittest.mock import patch
from copy import deepcopy
from pathlib import Path

from nba_gm_data import save as sv
from nba_gm_data.app_actions import AppActionError, dispatch_app_action, load_app_canonical
from nba_gm_data.sim_watch import (injury_stops, offer_notice, report_new_offers, start_watching_offers,
                                   watch_new_injuries, watched_player_ids)
from nba_gm_data.simulation_progress import progress_listener, simulation_stop_requested

ROOT = Path(__file__).resolve().parents[1]
PLAYERS = {f"p{n}": {"id": f"p{n}", "name": f"Player {n}", "team_id": "team_usr", "minutes_projection": 40 - n}
           for n in range(1, 9)}


def saved(**settings):
    return {"meta": {"user_team_id": "team_usr"}, "state": {"current_date": "2026-11-05"}, "game_settings": settings,
            "starting_lineups": {"team_usr": {"slots": {str(n): f"p{n}" for n in range(1, 6)}}}}


def injury(player_id, games=4, team="team_usr"):
    return {"id": f"inj_{player_id}", "player_id": player_id, "team_id": team, "expected_games_missed": games,
            "diagnosis": "Ankle sprain", "start_date": "2026-11-05"}


class WatchedPlayerTests(unittest.TestCase):
    def test_off_by_default_and_the_most_used_five_without_a_saved_lineup(self):
        self.assertEqual(watched_player_ids(saved()), set())
        self.assertEqual(watched_player_ids(saved(injury_stop="starters")), {"p1", "p2", "p3", "p4", "p5"})
        bare = saved(injury_stop="starters")
        bare["starting_lineups"] = {}
        self.assertEqual(watched_player_ids(bare, PLAYERS.values()), {"p1", "p2", "p3", "p4", "p5"})

    def test_own_list_and_off(self):
        self.assertEqual(watched_player_ids(saved(injury_stop="chosen", injury_stop_player_ids=["p7"])), {"p7"})
        self.assertEqual(watched_player_ids(saved(injury_stop="off", injury_stop_player_ids=["p7"])), set())


class InjuryStopTests(unittest.TestCase):
    def watch(self, save, events, stop=True):
        with progress_listener(lambda event: None, stop_event=threading.Event() if stop else None):
            watch_new_injuries(save, events, PLAYERS)
            return simulation_stop_requested(), injury_stops()

    def test_nobody_stops_the_sim_by_default(self):
        self.assertEqual(self.watch(saved(), [injury("p2", 6)]), (False, []))

    def test_a_starter_who_will_miss_games_stops_the_sim(self):
        stopped, rows = self.watch(saved(injury_stop="starters"), [injury("p2", 6)])
        self.assertTrue(stopped)
        self.assertEqual((rows[0]["name"], rows[0]["games"], rows[0]["diagnosis"]), ("Player 2", 6, "Ankle sprain"))

    def test_bench_players_other_teams_and_no_games_missed_do_not(self):
        for events in ([injury("p7")], [injury("p2", 0)], [injury("p2", team="team_opp")]):
            self.assertEqual(self.watch(saved(injury_stop="starters"), events), (False, []))

    def test_a_listed_bench_player_does(self):
        self.assertTrue(self.watch(saved(injury_stop="chosen", injury_stop_player_ids=["p7"]), [injury("p7")])[0])

    def test_a_scripted_run_has_no_stop_button_and_is_never_stopped(self):
        self.assertEqual(self.watch(saved(injury_stop="starters"), [injury("p2")], stop=False), (False, []))
        watch_new_injuries(saved(injury_stop="starters"), [injury("p2")], PLAYERS)   # outside any request: nothing to do
        self.assertEqual(injury_stops(), [])


def offer(offer_id, status="pending_user_review"):
    return {"proposal": {"id": offer_id, "from_team_id": "team_opp", "to_team_id": "team_usr",
                         "from_assets": [{"kind": "player", "label": "Their Guard", "id": "x"},
                                         {"kind": "pick", "season": "2027", "round": 2, "label": "2027 R2 OPP"}],
                         "to_assets": [{"kind": "player", "label": "Your Wing", "id": "p1"}]},
            "offer_context": {"status": status}}


class OfferNoticeTests(unittest.TestCase):
    def test_a_notice_says_who_what_you_get_and_what_you_give(self):
        notice = offer_notice(saved(), offer("o1"))
        self.assertEqual(notice, {"id": "o1", "team_id": "team_opp", "gets": ["Their Guard", "2027 2nd"], "gives": ["Your Wing"],
                                  # TRADE-TALKS: an offer about one of its players opens as a talk about him
                                  "talk": "sell", "player": "Their Guard"})

    def test_only_offers_that_arrive_during_the_sim_are_reported_once(self):
        save = {**saved(), "user_trade_offers": [offer("old")]}
        events = []
        with progress_listener(events.append):
            start_watching_offers(save)
            report_new_offers(save)
            save["user_trade_offers"] += [offer("new"), offer("gone", "expired_final_offer")]
            before = deepcopy(save)
            report_new_offers(save)
            report_new_offers(save)
        self.assertEqual(len(events), 1)
        self.assertEqual([row["id"] for row in events[0]["new_user_trade_offers"]], ["new"])
        self.assertEqual(events[0]["pending_user_trade_offer_count"], 1)   # two identical deals count once
        self.assertEqual(save, before)

    def test_offers_do_nothing_outside_a_request(self):
        start_watching_offers(saved())
        report_new_offers({**saved(), "user_trade_offers": [offer("o1")]})


class LiveSimTests(unittest.TestCase):
    """A real career: settings are saved, a listed injury stops the streamed sim on that day, and the recap action runs."""

    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)

    def action(self, name, payload, folder):
        return dispatch_app_action(name, payload, root=ROOT, save_dir=folder, canonical=self.canonical)

    def test_a_listed_players_injury_stops_the_watched_sim_that_day(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            self.action("create_save", {"save_name": "watch", "team": "PHI", "seed": 4242}, folder)
            path = folder / "watch.json"
            save = sv.load_save(path)
            self.assertEqual(sv.ensure_game_settings(save)["injury_stop"], "off")
            team_id = save["meta"]["user_team_id"]
            roster = [p["id"] for p in sv.canonical_with_save(self.canonical, save)["players"] if p.get("team_id") == team_id]
            with self.assertRaises(AppActionError):
                self.action("update_game_settings", {"save_path": str(path), "settings": {"injury_stop": "sometimes"}}, folder)
            result = self.action("update_game_settings", {"save_path": str(path), "settings": {
                "injury_stop": "chosen", "injury_stop_player_ids": roster, "sim_recap": False}}, folder)
            self.assertEqual(result["game_settings"]["injury_stop_player_ids"], roster)
            seen = {event["id"] for event in sv.load_save(path)["injury_events"]}
            progress = []
            stop = threading.Event()
            # Only the injury stop is under test: the rookie-option deadline (early November) would end the stretch first
            # whenever no listed player is hurt in the season's first two weeks (it depends on the schedule's draw).
            with progress_listener(progress.append, stop_event=stop), \
                    patch("nba_gm_data.app_actions.rookie_option_stop", return_value=None):
                response = self.action("advance_save", {"save_path": str(path), "to_date": "2027-01-15", "checkpoint_days": 31}, folder)
            stops = response["injury_stops"]
            self.assertTrue(stops, "a whole roster over three months loses someone")
            self.assertEqual(response["status"], "stopped")
            self.assertIsNone(response["trade_deadline_checkpoint"])
            through = response["result"]["through_date"]
            self.assertEqual(through, stops[0]["date"])
            new = [event for event in sv.load_save(path)["injury_events"] if event["id"] not in seen
                   and event["player_id"] in roster and int(event.get("expected_games_missed") or 0) >= 1]
            self.assertTrue(new)
            self.assertEqual({event["start_date"] for event in new}, {through})   # the first such day, not a later one
            # Turned off: the action says there is nothing to show, whatever the stretch.
            stretch = {"save_path": str(path), "from_date": response["result"]["from_date"], "through_date": through}
            self.assertIsNone(self.action("sim_recap", stretch, folder)["recap"])
            self.action("update_game_settings", {"save_path": str(path), "settings": {"sim_recap": True}}, folder)
            before = path.read_bytes()
            recap = self.action("sim_recap", stretch, folder)["recap"]
            if int(response["result"]["games_simulated"]) > 40:
                self.assertEqual(recap["slides"][0]["key"], "stretch_team")
                self.assertTrue(recap["slides"][0]["players"])
            self.assertEqual(path.read_bytes(), before)
            with self.assertRaises(AppActionError):
                self.action("sim_recap", {"save_path": str(path), "from_date": "soon", "through_date": through}, folder)


if __name__ == "__main__":
    unittest.main()
