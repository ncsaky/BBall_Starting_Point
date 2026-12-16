"""PASS6-CALL: an offer from one of the user's players never lapses unseen.

Washington, September 2034: Kasparas Jakucionis's agent called on September 7 with $29.3M x 2, open through
September 14, and the offer lapsed on September 15 with no news, no notice and no stop. Now his call (or his answer
with a counter, or a free agent calling back) is announced with a news line and an alert; a sim someone is watching
stops at the end of that day; September's "next season" goes day by day to a call that is due on the way; a call that
comes inside a calendar jump stands for its full time from the jump's end; and free agency's "Sim to end" stops after
the market day on which a free agent calls. Scripted runs never stop and play the same.

Rule tests run on made-up players and bare saves; the live test runs on a new Philadelphia save (Jabari Walker).
"""
from __future__ import annotations

import os
import tempfile
import threading
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import contract_talks as ct
from nba_gm_data import contract_talks_fa as fa
from nba_gm_data import play
from nba_gm_data import save as sv
from nba_gm_data.save_copy import copy_save
from nba_gm_data.sim_watch import talk_stops
from nba_gm_data.simulation_progress import progress_listener, simulation_stop_requested

from test_contract_talks import advance, bare_save, make_facts, miss_offer, offer, record_of
from test_contract_talks_free_agents import MARKET, bare, fa_facts, rec

ROOT = Path(__file__).resolve().parents[1]
START, JUMP = "2027-09-01", "2027-10-01"
STUB = lambda t: {"stub": t}


def waiting_for_his_call(start: str = START):
    """A made-up player with weak leverage whose talks were opened with "wait for his call": a call is scheduled."""
    for i in range(200):
        facts = make_facts(i, leverage=0.2, deadline="2028-06-16")
        save = bare_save(start)
        save["meta"].update(user_team_id=facts["team_id"], season="2026-27")
        if ct.new_record(facts, start, 1)["waits_for_free_agency"]:
            continue
        ct.act(save, facts, "open", {"stance": "wait"}, start)
        if (record_of(save, facts).get("call_wait") or {}).get("calls_on"):
            return save, facts
    raise AssertionError("no made-up player was scheduled to call")


def waiting_on_a_counter(start: str = START):
    """A made-up player who will answer the user's offer on a later day with a counter."""
    for i in range(160):
        facts = make_facts(i, deadline="2028-06-16")
        save = bare_save(start)
        save["meta"].update(user_team_id=facts["team_id"], season="2026-27")
        if ct.new_record(facts, start, 1)["waits_for_free_agency"]:
            continue
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "ask"}, start)
        if str(years) not in record_of(save, facts)["ranges"]:
            continue
        offer(save, facts, miss_offer(save, facts, years, 0.5), years, start)
        record = record_of(save, facts)
        if record["status"] == "waiting" and record["pending"]["answer"]["result"] == "counter" and record["pending"]["due"] > start:
            return save, facts
    raise AssertionError("no made-up player answered with a counter after a wait")


def walk_until_stopped(save, start: str, days: int) -> str | None:
    """Play days one at a time, as the game's day loop does; the first day after which the sim was asked to stop."""
    day = start
    for _ in range(days):
        day = advance(save, day, 1)
        if simulation_stop_requested():
            return day
    return None


class HisCallTests(unittest.TestCase):
    def test_a_watched_sim_stops_on_the_day_he_calls_with_news_and_a_stop_to_show(self):
        save, facts = waiting_for_his_call()
        calls_on = record_of(save, facts)["call_wait"]["calls_on"]
        events = []
        with progress_listener(events.append, stop_event=threading.Event()):
            stopped = walk_until_stopped(save, START, 20)
            stops = talk_stops()
        self.assertEqual(stopped, calls_on)
        [stop] = stops
        record = record_of(save, facts)
        counter = ct.standing_counter(record, int(record["counter_years"]), calls_on)
        until = ct._counter_until(record, calls_on)
        self.assertEqual(counter["until"], until)
        self.assertEqual((stop["what"], stop["date"], stop["delivered"], stop["until"]), ("his_call", calls_on, calls_on, until))
        self.assertEqual((stop["name"], stop["player_id"], stop["talks"]), (facts["name"], facts["player_id"], "extension"))
        self.assertEqual(stop["offer"]["years"], int(record["counter_years"]))
        words = f"{facts['name']}'s agent called: {ct.contract_words(counter['aav'], int(record['counter_years']))}, open through {ct.day_label(until)}."
        self.assertEqual(stop["text"], words)
        self.assertIn((calls_on, words), [(n["date"], n["headline"]) for n in save["news_items"]])
        # His terms are private: a news line, not a league event (review, Dec 15).
        self.assertNotIn(words, [e.get("headline") for e in save.get("league_events") or []])
        self.assertEqual([e["talk_offers"][0]["id"] for e in events if e.get("kind") == "talks"], [stop["id"]])
        self.assertEqual(save["contract_talks"]["alerts"][-1]["id"], stop["id"])

    def test_scripted_runs_never_stop_and_play_the_talks_the_same(self):
        save, facts = waiting_for_his_call()
        runs = {}
        for how in ("watched", "no stop button", "headless"):
            copy = deepcopy(save)
            env = {"NBA_GM_HEADLESS": "1"} if how == "headless" else {}
            with patch.dict(os.environ, env), progress_listener(lambda e: None, stop_event=None if how == "no stop button" else threading.Event()):
                advance(copy, START, 20)
                self.assertEqual(simulation_stop_requested(), how == "watched", how)
            runs[how] = (record_of(copy, facts), copy["news_items"], copy["contract_talks"]["alerts"])
        self.assertEqual(runs["watched"], runs["no stop button"])
        self.assertEqual(runs["watched"], runs["headless"])

    def test_outside_a_sim_the_call_is_still_announced(self):
        save, facts = waiting_for_his_call()
        calls_on = record_of(save, facts)["call_wait"]["calls_on"]
        advance(save, START, 12)
        [alert] = save["contract_talks"]["alerts"]
        self.assertEqual(alert["date"], calls_on)
        self.assertIn(alert["text"], [n["headline"] for n in save["news_items"]])


class CounterAnswerTests(unittest.TestCase):
    def test_his_counter_after_a_delayed_answer_stops_a_watched_sim(self):
        save, facts = waiting_on_a_counter()
        due = record_of(save, facts)["pending"]["due"]
        with progress_listener(lambda e: None, stop_event=threading.Event()):
            stopped = walk_until_stopped(save, START, 10)
            [stop] = talk_stops()
        self.assertEqual(stopped, due)
        record = record_of(save, facts)
        counter = ct.standing_counter(record, int(record["counter_years"]), due)
        self.assertEqual((stop["what"], stop["date"], stop["until"]), ("counter", due, counter["until"]))
        self.assertIn(f"{facts['name']}'s agent answered your offer: he would sign at", stop["text"])
        self.assertIn(stop["text"], [n["headline"] for n in save["news_items"] if n["date"] == due])
        self.assertIn("accept_counter", ct.public_talks(record, facts, due, save)["moves"])

    def test_a_flat_no_is_told_once_as_a_result(self):   # PASS61-MONEY: was a bare news line with no alert
        for i in range(160):
            facts = make_facts(i, deadline="2028-06-16")
            save = bare_save(START)
            save["meta"].update(user_team_id=facts["team_id"], season="2026-27")
            if ct.new_record(facts, START, 1)["waits_for_free_agency"]:
                continue
            years = facts["preferred_years"]
            ct.act(save, facts, "open", {"stance": "ask"}, START)
            if str(years) not in record_of(save, facts)["ranges"]:
                continue
            offer(save, facts, ct.round_up(record_of(save, facts)["ranges"][str(years)][0] * 0.6), years, START)
            record = record_of(save, facts)
            if record["status"] == "waiting" and record["pending"]["answer"]["result"] != "counter":
                advance(save, START, 5)
                [alert] = save["contract_talks"]["alerts"]
                self.assertTrue(alert["result"])
                self.assertIn(alert["what"], {"answered", "talks_paused", "talks_over"})
                self.assertEqual([n["headline"] for n in save["news_items"] if n.get("kind") == "contract_talks"], [alert["text"]])
                return
        self.skipTest("no made-up player answered a low offer without a counter after a wait")


class CalendarJumpTests(unittest.TestCase):
    def test_a_call_inside_a_jump_stands_for_its_full_time_after_it(self):
        save, facts = waiting_for_his_call()
        calls_on = record_of(save, facts)["call_wait"]["calls_on"]
        save["state"]["current_date"] = JUMP
        ct.catch_up(None, save, JUMP)                    # what the rollover to October 1 does
        record = record_of(save, facts)
        counter = ct.standing_counter(record, int(record["counter_years"]), JUMP)
        self.assertEqual((counter["date"], counter["until"]), (calls_on, ct._counter_until(record, JUMP)))
        self.assertEqual([e["date"] for e in record["thread"] if e.get("tag") == "his_call"], [calls_on])
        self.assertFalse([e for e in record["thread"] if e.get("tag") == "counter_lapsed"])
        [alert] = save["contract_talks"]["alerts"]
        self.assertEqual((alert["date"], alert["delivered"]), (calls_on, JUMP))
        self.assertIn(f"called on {ct.day_label(calls_on)}:", alert["text"])
        self.assertIn(f"open through {ct.day_label(counter['until'])}", alert["text"])
        self.assertEqual([n["date"] for n in save["news_items"] if n["headline"] == alert["text"]], [JUMP])
        # Still there on its last day, and it can be taken then.
        last = counter["until"]
        advance(save, JUMP, (ct._day(last) - ct._day(JUMP)).days)
        self.assertIn("accept_counter", ct.public_talks(record_of(save, facts), facts, last, save)["moves"])
        taken = ct.act(save, facts, "accept_counter", {}, last, agreement=STUB)
        self.assertTrue(taken.get("sign"))

    def test_day_by_day_the_same_call_lapses_after_its_week(self):
        save, facts = waiting_for_his_call()
        calls_on = record_of(save, facts)["call_wait"]["calls_on"]
        advance(save, START, 30)
        lapsed = [e["date"] for e in record_of(save, facts)["thread"] if e.get("tag") == "counter_lapsed"]
        self.assertEqual(lapsed, [ct._plus(ct._counter_until(record_of(save, facts), calls_on), 1)])

    def test_september_goes_day_by_day_to_a_call_due_before_the_preseason(self):
        save, facts = waiting_for_his_call()
        calls_on = record_of(save, facts)["call_wait"]["calls_on"]
        self.assertEqual(ct.next_offer_date(save, START, JUMP), calls_on)
        self.assertIsNone(ct.next_offer_date(save, calls_on, JUMP), "a call due today is not ahead")
        self.assertIsNone(ct.next_offer_date(save, START, calls_on), "nor one on or after the jump's end")
        with progress_listener(lambda e: None, stop_event=threading.Event()):
            self.assertEqual(sv.september_talks_stop(save, START), calls_on)
            self.assertIsNone(sv.september_talks_stop(save, "2027-10-02"), "only September's jump")
            with patch.dict(os.environ, {"NBA_GM_HEADLESS": "1"}):
                self.assertIsNone(sv.september_talks_stop(save, START))
        with progress_listener(lambda e: None):
            self.assertIsNone(sv.september_talks_stop(save, START), "no Stop button: the jump as before")
        self.assertIsNone(sv.september_talks_stop(save, START))

    def test_september_also_stops_for_his_answer_with_a_counter(self):
        save, facts = waiting_on_a_counter()
        self.assertEqual(ct.next_offer_date(save, START, JUMP), record_of(save, facts)["pending"]["due"])


class FreeAgencyTests(unittest.TestCase):
    def free_agent_calls(self):
        facts = fa_facts(12)
        save = bare()
        save["free_agent_player_ids"] = [facts["player_id"]]
        ct.act(save, facts, "open", {"stance": "wait"}, MARKET)
        record = rec(save, facts)
        context = {"active": {"players": [{"id": facts["player_id"]}], "teams": [{"id": "team_u", "abbrev": "USR"}]}}
        lower = {"numbers": {k: v * 0.85 for k, v in facts["market_numbers"].items()}, "reason": None,
                 "terms": {"ask_millions": facts["ask"] * 0.85, "bar": 60.0}, "contexts": {}}
        with progress_listener(lambda e: None, stop_event=threading.Event()):
            with patch.object(fa, "market_numbers", return_value=lower):
                fa.market_day(None, save, record, "2027-07-03", context)
            asked = simulation_stop_requested()
        return save, facts, asked

    def test_a_free_agents_call_is_announced_good_for_the_day_you_see_it(self):
        save, facts, asked = self.free_agent_calls()
        self.assertTrue(asked)
        [alert] = save["contract_talks"]["alerts"]
        self.assertEqual((alert["what"], alert["talks"], alert["date"], alert["until"]), ("his_call", "free_agent", "2027-07-03", "2027-07-03"))
        self.assertTrue(alert["text"].endswith("good today only."), alert["text"])
        self.assertIn(alert["text"], [n["headline"] for n in save["news_items"] if n["date"] == "2027-07-03"])
        record = rec(save, facts)
        self.assertIn("accept_counter", ct.public_talks(record, facts, "2027-07-03", save)["moves"])
        self.assertTrue(ct.act(save, facts, "accept_counter", {}, "2027-07-03", agreement=STUB).get("sign"))

    def test_sim_to_end_stops_after_the_market_day_he_calls(self):
        call = {"id": "c1", "name": "Free Agent", "what": "his_call"}
        days = [{"accepted_count": 2}, {"accepted_count": 1, "talk_calls": [call]}, {}, {}, {}, {}]
        for stop_for_calls, expected_days in ((True, 2), (False, 6)):
            with patch.object(play, "initialize_free_agency_market", return_value={"free_agency_state": {"status": "active"}}), \
                    patch.object(play, "advance_free_agency_day", side_effect=list(days)) as day, \
                    patch.object(play, "load_save", return_value={"free_agency_state": {"status": "active"}}), \
                    patch.object(play, "final_free_agency_roster_repair", return_value={"signed_count": 0}) as repair:
                result = play.simulate_free_agency_to_end(None, Path("x.json"), "USR", 7, stop_for_calls=stop_for_calls)
            self.assertEqual(day.call_count, expected_days)
            if stop_for_calls:
                self.assertEqual((result["status"], result["talk_calls"], result["accepted_count"]), ("talk_call", [call], 3))
                repair.assert_not_called()               # the market goes on with the next "end"
            else:
                self.assertNotIn("status", result)
                repair.assert_called_once()

    def test_a_call_on_the_markets_last_day_still_gets_the_roster_repair(self):
        call = {"id": "c1", "name": "Free Agent"}
        with patch.object(play, "initialize_free_agency_market", return_value={"free_agency_state": {"status": "active"}}), \
                patch.object(play, "advance_free_agency_day", return_value={"talk_calls": [call]}), \
                patch.object(play, "load_save", return_value={"free_agency_state": {"status": "completed"}}), \
                patch.object(play, "final_free_agency_roster_repair", return_value={"signed_count": 4}) as repair:
            result = play.simulate_free_agency_to_end(None, Path("x.json"), "USR", 7, stop_for_calls=True)
        repair.assert_called_once()
        self.assertEqual((result["status"], result["auto_fill_count"]), ("talk_call", 4))

    def test_only_the_games_own_button_stops_for_calls(self):
        call = {"id": "c1", "name": "Free Agent", "player_id": "p", "what": "his_call"}
        for payload, env, stops in (({"interactive": True}, {}, True), ({}, {}, False),
                                    ({"interactive": True}, {"NBA_GM_HEADLESS": "1"}, False)):
            with patch.dict(os.environ, env), \
                    patch.object(play, "initialize_free_agency_market"), \
                    patch.object(aa, "load_save", return_value={"free_agency_state": {"status": "active"}}), \
                    patch.object(aa, "free_agency_room_payload", return_value={"state": {"day": 3}}), \
                    patch.object(play, "simulate_free_agency_to_end",
                                 side_effect=lambda *a, stop_for_calls=False, **k: ({"status": "talk_call", "talk_calls": [call]}
                                                                                     if stop_for_calls else {"accepted_count": 0})) as sim:
                response = aa.advance_free_agency_action(None, Path("x.json"), {"team": "USR", "mode": "end", **payload}, ROOT)
            self.assertEqual(sim.call_args.kwargs["stop_for_calls"], stops)
            if stops:
                self.assertEqual((response["status"], response["talk_stops"]), ("talk_call", [call]))
                self.assertIn("Free Agent's agent called", response["reason"])
            else:
                self.assertEqual(response["status"], "advanced")


class LiveSimTests(unittest.TestCase):
    """A new Philadelphia save: Jabari Walker's agent calls two days into a watched week, and the sim stops there."""

    PLAYER = "player_phi-jabari-walker"

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = cls.action("create_save", {"team": "PHI", "name": "calls", "seed": 7})
        cls.path = Path(created["save_path"])
        opened = cls.action("contract_talks_act", {"save_path": str(cls.path), "player_id": cls.PLAYER, "move": "open", "stance": "wait"})
        if opened.get("status") != "ok":
            raise unittest.SkipTest(f"Jabari Walker's talks could not be opened: {opened.get('status')}")
        save = sv.load_save(cls.path)
        cls.today = save["state"]["current_date"]
        cls.calls_on = ct._plus(cls.today, 2)
        record = save["contract_talks"]["talks"][ct.talks_key(save["meta"]["user_team_id"], cls.PLAYER)]
        # The fixture's one tweak: his call is scheduled two days out, whatever his leverage this season.
        record["call_wait"] = {"since": cls.today, "calls_on": cls.calls_on, "weeks": 0}
        sv.write_save(cls.path, save)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def action(cls, name, payload):
        return aa.dispatch_app_action(name, payload, root=ROOT, save_dir=cls.folder, canonical=cls.canonical)

    def copy(self, name):
        path = self.folder / f"{name}.json"
        copy_save(self.path, path)                      # its own history file
        return path

    def test_the_watched_sim_stops_on_his_call_and_a_scripted_one_plays_the_same_week(self):
        end = ct._plus(self.today, 6)
        watched, scripted = self.copy("watched"), self.copy("scripted")
        progress = []
        with progress_listener(progress.append, stop_event=threading.Event()), \
                patch("nba_gm_data.app_actions.rookie_option_stop", return_value=None):
            response = self.action("advance_save", {"save_path": str(watched), "to_date": end})
        self.assertEqual(response["status"], "stopped")
        self.assertEqual(response["result"]["through_date"], self.calls_on)
        [stop] = response["talk_stops"]
        self.assertEqual((stop["player_id"], stop["what"], stop["date"]), (self.PLAYER, "his_call", self.calls_on))
        self.assertIn("open through", stop["text"])
        self.assertTrue([e for e in progress if e.get("kind") == "talks"])
        saved = sv.load_save(watched)
        self.assertIn(stop["text"], [n.get("headline") for n in saved["news_items"] if n.get("date") == self.calls_on])
        # The rest of the week, then the same week with no Stop button: it never stops, and the league plays the same.
        with progress_listener(lambda e: None, stop_event=threading.Event()), \
                patch("nba_gm_data.app_actions.rookie_option_stop", return_value=None):
            rest = self.action("advance_save", {"save_path": str(watched), "to_date": end})
        self.assertEqual(rest["talk_stops"], [])
        with patch.dict(os.environ, {"NBA_GM_HEADLESS": "1"}):
            straight = self.action("advance_save", {"save_path": str(scripted), "to_date": end})
        self.assertEqual(straight["result"]["through_date"], end)
        a, b = sv.load_save(watched), sv.load_save(scripted)
        self.assertEqual(a["game_results"], b["game_results"])
        self.assertEqual(a["contract_talks"]["talks"], b["contract_talks"]["talks"])
        self.assertEqual(a["contract_talks"]["alerts"], b["contract_talks"]["alerts"])


if __name__ == "__main__":
    unittest.main()
