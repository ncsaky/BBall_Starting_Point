"""PASS61-MONEY: contract results reach the user.

The user (Dec 15): "Delayed signings currently generate news without reliable direct notification. Fix this for all
relevant contract outcomes, with one clear notification per result and appropriate simulation stops for actionable
events." Washington, Dec 19 2034: Kasparas Jakucionis agreed to $28M x 2 two days after the offer; the game wrote two
news lines ("WAS extends ..." and "... agreed to an extension.") and nothing else told the user.

Each result the days bring in the user's talks now gives one news line (for a signing, the league's own line about
the deal), one alert that the sim watch shows as a notice, and, when the user can act on it (his answer without a
counter, an agreed deal that could not be completed, a free agent's offer withdrawn), a stop for a watched sim. The
rest only tell: a signing, a lapse, a deadline, a break that ends, the market closing, a minutes promise missed or
broken. Scripted runs never stop and play the same.

Rule tests on made-up players and bare saves (the helpers of test_contract_talks and test_contract_talks_free_agents).
"""
from __future__ import annotations

import os
import threading
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import contract_talks as ct
from nba_gm_data import contract_talks_fa as fa
from nba_gm_data import play
from nba_gm_data.sim_watch import stopping, talk_stop_reason, talk_stops, watch_talk_result
from nba_gm_data.simulation_progress import progress_listener, simulation_stop_requested

import test_contract_talks as tct
import test_contract_talks_free_agents as tfa
from test_contract_talks import bare_save, make_facts, offer, record_of

ROOT = Path(__file__).resolve().parents[1]
START = "2027-09-01"
APPLIED = lambda save, entry, day: {"status": "applied"}          # the contract is in the save (as the game's apply)
FAILED = lambda save, entry, day: {"status": "not_applied", "notes": "It would take you over the hard cap."}
# What a notice may never carry: his private price, acceptance line or valuation.
PRIVATE_KEYS = {"ask", "ask_m", "accept", "ranges", "numbers", "hidden", "worth", "market_numbers", "valuation", "patience"}


def walk(save: dict, start: str, days: int, apply=APPLIED, *, stop: bool = True) -> str | None:
    """Days one at a time, as the game's day loop does. Returns the day after which the sim was asked to stop."""
    day = start
    for _ in range(days):
        day = ct._plus(day, 1)
        save["state"]["current_date"] = day
        ct.daily_update(None, save, day, apply)
        if stop and simulation_stop_requested():
            return day
    return None


def talks_news(save: dict) -> list[str]:
    return [n["headline"] for n in save["news_items"] if n.get("kind") == "contract_talks"]


def results(save: dict) -> list[dict]:
    return [a for a in (save.get("contract_talks") or {}).get("alerts") or [] if a.get("result")]


def waiting_on(result: str, deadline: str = "2028-06-16") -> tuple[dict, dict]:
    """A made-up player who answers the user's offer on a later day: "sign" (an offer at the top of his range) or
    "lowball" (an offer well under it)."""
    for i in range(300):
        facts = make_facts(i, deadline=deadline)
        save = bare_save(START)
        save["meta"].update(user_team_id=facts["team_id"], season="2026-27")
        if ct.new_record(facts, START, 1)["waits_for_free_agency"]:
            continue
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "ask"}, START)
        record = record_of(save, facts)
        if str(years) not in record["ranges"]:
            continue
        low, high = record["ranges"][str(years)]
        offer(save, facts, ct.round_up(high) if result == "sign" else ct.round_up(low * 0.6), years, START)
        record = record_of(save, facts)
        if record["status"] == "waiting" and record["pending"]["answer"]["result"] == result and record["pending"]["due"] > START:
            return save, facts
    raise AssertionError(f"no made-up player answered '{result}' on a later day")


class SignedOnALaterDayTests(unittest.TestCase):
    def test_a_deal_agreed_on_a_later_day_is_one_notice_and_no_stop(self):
        save, facts = waiting_on("sign")
        due = record_of(save, facts)["pending"]["due"]
        events = []
        with progress_listener(events.append, stop_event=threading.Event()):
            stopped = walk(save, START, 6)
            stops = talk_stops()
        self.assertIsNone(stopped, "a signing only tells")
        self.assertEqual(stops, [])
        record = record_of(save, facts)
        self.assertEqual(record["status"], "signed")
        [alert] = results(save)
        self.assertEqual((alert["what"], alert["stops"], alert["date"], alert["delivered"]), ("signed", False, due, due))
        self.assertEqual((alert["title"], alert["button"], alert["talks"]), (f"{facts['name']} signed", "See the deal", "extension"))
        self.assertEqual(alert["offer"]["years"], record["signed"]["terms"]["years"])
        # The league's line about the deal ("USR extends ...", written when the contract is applied) is the news line:
        # the talks no longer add a second one.
        self.assertEqual(talks_news(save), [])
        self.assertEqual([e["talk_offers"][0]["id"] for e in events if e.get("kind") == "talks"], [alert["id"]])
        self.assertFalse(PRIVATE_KEYS & set(alert))

    def test_a_deal_that_cannot_be_completed_stops_a_watched_sim(self):
        save, facts = waiting_on("sign")
        due = record_of(save, facts)["pending"]["due"]
        with progress_listener(lambda e: None, stop_event=threading.Event()):
            stopped = walk(save, START, 6, FAILED)
            [stop] = talk_stops()
        self.assertEqual(stopped, due)
        self.assertEqual((stop["what"], stop["stops"], stop["title"]), ("failed", True, f"{facts['name']}'s deal fell through"))
        self.assertEqual(stop["text"], f"{facts['name']} agreed to your offer, but the deal could not be completed: "
                                       "It would take you over the hard cap.")
        self.assertEqual(talks_news(save), [stop["text"]])
        self.assertEqual(record_of(save, facts)["status"], "open")


class AnswerTests(unittest.TestCase):
    def test_a_flat_no_stops_a_watched_sim_with_one_news_line(self):
        save, facts = waiting_on("lowball")
        due = record_of(save, facts)["pending"]["due"]
        with progress_listener(lambda e: None, stop_event=threading.Event()):
            stopped = walk(save, START, 6)
            [stop] = talk_stops()
        self.assertEqual(stopped, due)
        record = record_of(save, facts)
        self.assertEqual(record["status"], "open")
        self.assertEqual((stop["what"], stop["stops"], stop["title"]), ("answered", True, f"{facts['name']}'s agent answered"))
        self.assertEqual(stop["line"], record["thread"][-1]["text"], "the agent's own words")
        self.assertEqual(stop["text"], f"{facts['name']}'s agent answered your offer without a counter. Talks are still open.")
        self.assertEqual(talks_news(save), [stop["text"]])
        self.assertIsNone(stop["offer"])
        self.assertFalse(PRIVATE_KEYS & set(stop))

    def test_an_answer_that_ends_talks_tells_without_a_stop(self):
        save, facts = waiting_on("lowball")
        record = record_of(save, facts)
        record.update(status="on-hold", hold={"until": "2027-10-02", "reason": "patience"})
        paused = ct.announce_answer(save, record, "2027-09-03")
        self.assertEqual((paused["what"], paused["stops"]), ("talks_paused", False))
        self.assertEqual(paused["text"], f"{facts['name']}'s agent answered your offer: talks are on hold until Oct 2.")
        record.update(status="over", hold=None)
        over = ct.announce_answer(save, record, "2027-09-04", delivered="2027-10-01")
        self.assertEqual((over["what"], over["stops"]), ("talks_over", False))
        self.assertEqual(over["text"], f"{facts['name']}'s agent answered your offer on Sep 4: talks are over.")
        self.assertEqual([n["date"] for n in save["news_items"] if n["headline"] == over["text"]], ["2027-10-01"])

    def test_september_goes_day_by_day_to_his_answer_unless_it_is_a_yes(self):
        save, facts = waiting_on("lowball")
        due = record_of(save, facts)["pending"]["due"]
        self.assertEqual(ct.next_offer_date(save, START, "2027-10-01"), due)
        save, facts = waiting_on("sign")
        self.assertIsNone(ct.next_offer_date(save, START, "2027-10-01"), "a signing only tells: the jump may run")

    def test_inside_a_jump_the_answer_keeps_its_day_and_is_told_at_the_jumps_end(self):
        save, facts = waiting_on("lowball")
        due = record_of(save, facts)["pending"]["due"]
        save["state"]["current_date"] = "2027-10-01"
        ct.catch_up(None, save, "2027-10-01")             # what the rollover to October 1 does
        [alert] = results(save)
        self.assertEqual((alert["date"], alert["delivered"]), (due, "2027-10-01"))
        self.assertIn(f"answered your offer on {ct.day_label(due)} without a counter", alert["text"])
        self.assertEqual([n["date"] for n in save["news_items"] if n["headline"] == alert["text"]], ["2027-10-01"])


class LapseDeadlineBreakTests(unittest.TestCase):
    def test_a_lapsed_offer_tells_once_without_a_stop(self):
        import test_talk_offer_waiting as tow
        save, facts = tow.waiting_on_a_counter()
        walk(save, START, 40, stop=False)
        record = record_of(save, facts)
        lapsed = [a for a in results(save) if a["what"] == "counter_lapsed"]
        self.assertTrue(lapsed, record["thread"][-3:])
        first = lapsed[0]
        counter = next(a for a in save["contract_talks"]["alerts"] if a["what"] == "counter")
        self.assertFalse(first["stops"])
        self.assertEqual(first["offer"], counter["offer"], "his own offer, as the call's news line gave it")
        self.assertEqual(first["line"], f"open through {counter['untilLabel']}")
        self.assertEqual(talks_news(save).count(first["text"]), 1)

    def test_his_deadline_tells_talks_still_going_and_not_talks_already_over(self):
        for already_over in (False, True):
            facts = next(f for f in (make_facts(i, deadline="2027-09-04") for i in range(200))
                         if not ct.new_record(f, START, 1)["waits_for_free_agency"])
            save = bare_save(START)
            save["meta"].update(user_team_id=facts["team_id"], season="2026-27")
            ct.act(save, facts, "open", {"stance": "ask"}, START)
            if already_over:
                record_of(save, facts).update(status="over", ending="over")
            walk(save, START, 5, stop=False)
            self.assertEqual(record_of(save, facts)["ending"], "deadline")
            told = [a for a in results(save) if a["what"] == "deadline"]
            if already_over:
                self.assertEqual(told, [])
            else:
                [alert] = told
                self.assertFalse(alert["stops"])
                self.assertEqual(alert["date"], "2027-09-05")
                self.assertEqual(talks_news(save), [alert["text"]])

    def test_the_end_of_a_break_tells(self):
        save, facts = waiting_on("lowball")
        record = record_of(save, facts)
        record.update(status="on-hold", pending=None, hold={"until": "2027-09-03", "reason": "patience"})
        walk(save, START, 3, stop=False)
        [alert] = [a for a in results(save) if a["what"] == "talks_open"]
        self.assertEqual((alert["date"], alert["stops"], record_of(save, facts)["status"]), ("2027-09-03", False, "open"))
        self.assertEqual(alert["title"], f"{facts['name']} will talk again")


class PromiseTests(unittest.TestCase):
    def test_a_missed_and_a_broken_minutes_promise_each_tell_once(self):
        helper = tct.PromiseTests("test_the_monthly_minutes_check")
        save, facts = helper.signed_with(minutes=30)
        record_of(save, facts)["last_update"] = "2027-06-30"
        helper.month(save, facts, "2026-10", 12, 29.0)
        helper.month(save, facts, "2026-11", 14, 24.0)
        helper.month(save, facts, "2026-12", 14, 23.0)
        told = results(save)
        self.assertEqual([(a["what"], a["stops"], a["talks"], a["button"]) for a in told],
                         [("promise_missed", False, "promise", "See him"), ("promise_broken", False, "promise", "See him")])
        self.assertEqual(talks_news(save), [a["text"] for a in told])
        self.assertIn("He was promised 30 minutes", told[0]["line"])


class FreeAgentTests(unittest.TestCase):
    def market(self, status: str, **kwargs):
        return tfa.StandingBidTests("test_won_overnight_signs_him_with_the_promises").setup(status, **kwargs)

    def test_a_withdrawn_offer_stops_the_market(self):
        facts, save, record = self.market("withdrawn_cap_blocked", in_pool=True)
        light = {"numbers": {str(y): 13.0 for y in range(1, 6)}, "reason": None, "terms": {"ask_millions": facts["ask"], "bar": 70.0}, "contexts": {}}
        context = {"active": {"players": [{"id": facts["player_id"]}], "teams": [{"id": "team_u", "abbrev": "USR"}]}}
        with patch.object(fa, "market_numbers", return_value=light), \
                progress_listener(lambda e: None, stop_event=threading.Event()):
            fa.market_day({"teams": []}, save, record, "2027-07-02", context)
            [stop] = talk_stops()
            self.assertTrue(simulation_stop_requested())
        self.assertEqual((stop["what"], stop["stops"], stop["talks"]), ("bid_blocked", True, "free_agent"))
        self.assertEqual(stop["text"], f"Your offer to {facts['name']} was withdrawn: your cap no longer allows it.")
        self.assertEqual(stop["line"], "Your cap no longer allows it.")
        self.assertEqual(talks_news(save), [stop["text"]])

    def test_a_win_overnight_adds_no_second_news_line(self):
        facts, save, record = self.market("accepted")
        fa.market_day({"teams": []}, save, record, "2027-07-02", {})
        self.assertEqual(record["status"], "signed")
        # The league's "USR signs ..." line and the market's "He signed with you" pop-up tell: no talks line, no notice.
        self.assertEqual((talks_news(save), results(save)), ([], []))

    def test_the_market_closing_tells_talks_still_going(self):
        for status, told in (("open", True), ("over", False)):
            facts, save, record = self.market("active", in_pool=True)
            record["status"] = status
            if status == "over":
                record["ending"] = "over"
            save["free_agency_state"]["status"] = "completed"
            fa.market_day({"teams": []}, save, record, "2027-07-05", {})
            self.assertEqual((record["status"], record["ending"]), ("over", "market_closed"))
            alerts = [(a["what"], a["stops"]) for a in results(save)]
            self.assertEqual(alerts, [("market_closed", False)] if told else [])


class OtherContractResultTests(unittest.TestCase):
    """Results outside the talks: an offer sheet settled, a qualifying offer taken, a two-way player at his limit."""

    def test_your_offer_sheet_matched_or_your_player_gone_on_the_clock_tells_once(self):
        import test_offer_sheets as tos
        from nba_gm_data import offer_sheets as os_
        for user, expire, what in (("b", False, "sheet_matched"), ("t", True, "sheet_lapsed"), ("x", False, None)):
            league, save, sheet = tos.Matching("test_the_deadline_and_who_decides").signed(user_team=user)
            save["state"]["current_date"] = sheet["match_deadline"]
            with patch("nba_gm_data.save.canonical_with_save", return_value=league):
                os_.resolve_due({}, save, expire_user=expire)
            told = results(save)
            if what is None:
                self.assertEqual(told, [], "another team's sheet is only news")
                continue
            [alert] = told
            self.assertEqual((alert["what"], alert["stops"], alert["team_id"], alert["button"]), (what, False, user, "See him"))
            self.assertEqual(alert["line"], "3 years, $56.7M")
            # The sheet's own headline is the news line: the notice adds none.
            self.assertEqual([n["headline"] for n in save["news_items"]].count(alert["text"]), 1)
            self.assertEqual(talks_news(save), [])

    def test_your_restricted_free_agent_taking_his_qualifying_offer_tells_once(self):
        import test_offer_sheets as tos
        from nba_gm_data import offseason_decisions as od
        for user, told in (("t", True), ("b", False)):
            league, save = tos.world(user_team=user)
            with patch("nba_gm_data.save.canonical_with_save", return_value=league):
                self.assertTrue(od.accept_qualifying_offer({}, save, "rfa", "test"))
            alerts = results(save)
            self.assertEqual(len(save["news_items"]), 1)
            if not told:
                self.assertEqual(alerts, [])
                continue
            [alert] = alerts
            self.assertEqual((alert["what"], alert["stops"], alert["title"], alert["line"]),
                             ("qo_signed", False, "Young Wing took his qualifying offer", "$7.0M for one year"))
            self.assertEqual(alert["text"], save["news_items"][0]["headline"])

    def test_your_two_way_at_his_game_limit_stops_a_watched_sim(self):
        import test_roster_edge as tre
        from nba_gm_data import two_way as tw
        for user, stops in (("t", True), ("human", False)):
            league, save = tre.world(today="2027-11-01", phase="regular_season", count=11, user_team=user)
            save["meta"]["season"] = tre.SEASON
            tw.sign(save, tre.player(league, "fa_0"), "t", when="2027-10-01")
            rec = tw.contracts(save)["fa_0"]
            rec["active_games"] = {tre.SEASON: int(rec["active_limit"][tre.SEASON]) - 1}   # one game from his limit
            with progress_listener(lambda e: None, stop_event=threading.Event()):
                tw.undress(save, league, [("t", "fa_0")], "2027-11-01")
                self.assertEqual(simulation_stop_requested(), stops)
                stopped = talk_stops()
            alerts = results(save)
            if not stops:
                self.assertEqual((alerts, stopped), ([], []))
                continue
            [alert] = alerts
            self.assertEqual((alert["what"], alert["stops"], alert["title"]), ("two_way_limit", True, "Young 0 reached his two-way limit"))
            self.assertEqual(stopped, [alert])
            self.assertEqual([n["headline"] for n in save["news_items"]].count(alert["text"]), 1, "the limit's own line only")


class MarketFlowTests(unittest.TestCase):
    TOLD = {"id": "r1", "name": "Told", "what": "signed", "result": True, "stops": False, "text": "Told signed: $5.0M × 2."}
    ACT = {"id": "r2", "name": "Act", "what": "bid_blocked", "result": True, "stops": True,
           "text": "Your offer to Act was withdrawn: your cap no longer allows it."}
    CALL = {"id": "c1", "name": "Caller", "what": "his_call"}

    def run_market(self, days):
        with patch.object(play, "initialize_free_agency_market", return_value={"free_agency_state": {"status": "active"}}), \
                patch.object(play, "advance_free_agency_day", side_effect=list(days)) as day, \
                patch.object(play, "load_save", return_value={"free_agency_state": {"status": "active"}}), \
                patch.object(play, "final_free_agency_roster_repair", return_value={"signed_count": 0}):
            result = play.simulate_free_agency_to_end(None, Path("x.json"), "USR", 7, stop_for_calls=True)
        return result, day.call_count

    def test_sim_to_end_stops_only_for_what_can_be_acted_on_and_keeps_the_rest(self):
        result, days = self.run_market([{"talk_calls": [self.TOLD]}, {"talk_calls": [self.ACT]}, {}, {}, {}, {}])
        self.assertEqual((days, result["status"], result["talk_calls"]), (2, "talk_call", [self.TOLD, self.ACT]))
        result, days = self.run_market([{"talk_calls": [self.TOLD]}, {}, {}, {}, {}, {}])
        self.assertEqual((days, result.get("status"), result["talk_calls"]), (6, None, [self.TOLD]))

    def test_the_stop_says_who_called_and_what_to_act_on(self):
        self.assertEqual(stopping([self.TOLD, self.ACT, self.CALL]), [self.ACT, self.CALL])
        self.assertEqual(talk_stop_reason([self.TOLD, self.ACT]), self.ACT["text"])
        self.assertEqual(talk_stop_reason([self.CALL, self.TOLD, self.ACT]),
                         f"Caller's agent called. Answer before the next market day. {self.ACT['text']}")

    def test_the_market_buttons_reason(self):
        with patch.object(play, "initialize_free_agency_market"), \
                patch.object(aa, "load_save", return_value={"free_agency_state": {"status": "active"}}), \
                patch.object(aa, "free_agency_room_payload", return_value={"state": {"day": 3}}), \
                patch.object(play, "simulate_free_agency_to_end",
                             return_value={"status": "talk_call", "talk_calls": [self.TOLD, self.ACT]}):
            response = aa.advance_free_agency_action(None, Path("x.json"), {"team": "USR", "mode": "end", "interactive": True}, ROOT)
        self.assertEqual((response["status"], response["talk_stops"], response["reason"]),
                         ("talk_call", [self.TOLD, self.ACT], self.ACT["text"]))


class WatchTests(unittest.TestCase):
    def test_a_result_that_only_tells_never_stops_one_to_act_on_stops_only_a_watched_sim(self):
        told, act = dict(MarketFlowTests.TOLD), dict(MarketFlowTests.ACT)
        events = []
        with progress_listener(events.append, stop_event=threading.Event()):
            watch_talk_result({}, told)
            self.assertFalse(simulation_stop_requested())
            watch_talk_result({}, act)
            self.assertTrue(simulation_stop_requested())
            self.assertEqual(talk_stops(), [act])
        self.assertEqual([e["talk_offers"][0]["id"] for e in events if e.get("kind") == "talks"], ["r1", "r2"])
        for env, stop_event in (({"NBA_GM_HEADLESS": "1"}, threading.Event()), ({}, None)):
            with patch.dict(os.environ, env), progress_listener(lambda e: None, stop_event=stop_event):
                watch_talk_result({}, act)
                self.assertFalse(simulation_stop_requested())

    def test_scripted_runs_play_the_results_the_same(self):
        save, facts = waiting_on("lowball")
        runs = {}
        for how in ("watched", "no stop button", "headless"):
            copy = deepcopy(save)
            env = {"NBA_GM_HEADLESS": "1"} if how == "headless" else {}
            with patch.dict(os.environ, env), progress_listener(lambda e: None, stop_event=None if how == "no stop button" else threading.Event()):
                walk(copy, START, 8, stop=False)
            runs[how] = (record_of(copy, facts), copy["news_items"], copy["contract_talks"]["alerts"])
        self.assertEqual(runs["watched"], runs["no stop button"])
        self.assertEqual(runs["watched"], runs["headless"])


if __name__ == "__main__":
    unittest.main()


class NextPhaseAlertsTests(unittest.TestCase):
    """PASS61 integration: the draft's and the market's "Next phase" advance without live updates, so the advance's
    answer carries the contract-talk alerts it added (the page shows each as a notice)."""

    def _context(self, alerts):
        return {"save": {ct.BOOK_KEY: {"alerts": alerts}}}

    def test_only_the_alerts_this_advance_added(self):
        with patch.object(aa, "dashboard_read_context", return_value=self._context([{"id": "old"}, {"id": "new", "result": True}])):
            self.assertEqual(aa.new_contract_alerts({}, Path("x.json"), {"old"}, {"status": "advanced"}),
                             [{"id": "new", "result": True}])

    def test_a_dropped_first_day_added_nothing(self):
        with patch.object(aa, "dashboard_read_context", side_effect=AssertionError("no read needed")):
            self.assertEqual(aa.new_contract_alerts({}, Path("x.json"), set(), {"status": "stopped", "dropped_day": "2034-12-20"}), [])

    def test_a_failed_read_costs_only_the_notices(self):
        with patch.object(aa, "dashboard_read_context", side_effect=OSError("gone")):
            self.assertEqual(aa.new_contract_alerts({}, Path("x.json"), set(), {"status": "advanced"}), [])
