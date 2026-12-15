"""TALKS-CALLBACK: talks that carry across days, with the AI coming back (trade_talks.py, part 4;
docs/agents/tasks/talks-you-call.md).

A near miss with no counter gets "let us think about it" and a call back a few days later: a yes only when its own
unchanged check accepts the package then, else "still a no". A talk left alone gets a call back only when the team's
position moved (deadline week, its payroll, its needs): its new price from its own ladder. A deal whose pieces moved
falls through; a deal you left that still passes its check stands; talks left alone two weeks lapse."""
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import sim_watch
from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks

from tests.test_talks_you_call import Patched, candidate, league
from tests.test_trade_talks import AI, ROOT, USER, offer as ai_offer, package

DAY0, DAY4 = "2027-01-10", "2027-01-14"
SEEN = {"want": "rotation_upgrade", "payroll": 150_000_000, "deadline_week": False, "date": DAY0}


def ladder_package(pid="u3"):
    return {**package(5.0, 1.0, pid), "from_team_id": AI, "to_team_id": USER,
            "from_assets": [{"kind": "player", "id": "a1"}], "to_assets": [{"kind": "player", "id": pid}]}


class Base(Patched):
    def open_call(self, save=None):
        save = save if save is not None else {"meta": {"user_team_id": USER}}
        with patch.object(talks, "position", return_value={k: v for k, v in SEEN.items() if k != "date"}):
            offer, talk = self.call(save, today=DAY0)
        return save, offer, talk

    def look(self, save, offer, *, now=None, verdict=None, ladder=(), today=DAY4):
        now = {**{k: v for k, v in SEEN.items() if k != "date"}, **(now or {})}
        with patch.object(talks, "position", return_value=now), \
             patch.object(talks, "fresh_candidate", return_value=deepcopy(verdict or candidate(-6.0))), \
             patch.object(talks, "ladder", return_value=deepcopy(list(ladder))):
            return talks.callback(league(), save, offer, USER, today)


class ThinkTests(Base):
    def make(self, save, offer, verdict, today=DAY0):
        with patch.object(talks, "fresh_candidate", return_value=deepcopy(verdict)), \
             patch("nba_gm_data.trade_counters.user_counter", return_value=None), \
             patch.object(talks, "ladder", return_value=[]), \
             patch.object(talks, "position", return_value={k: v for k, v in SEEN.items() if k != "date"}):
            return talks.act(league(), save, offer, "make_offer", {"send": [{"kind": "player", "id": "u2"}]}, USER, today)

    def test_a_near_miss_is_thought_over_and_a_lowball_is_not(self):
        save, offer, _ = self.open_call()
        talk = self.make(save, offer, candidate(-6.0))
        self.assertEqual(talk["thread"][-1]["text"], "Let us think about it. We'll get back to you.")
        self.assertEqual(talk["thinking"]["date"], DAY0)
        self.assertEqual(talk["stage"], "build")
        self.assertEqual(standing.standing(save, AI, DAY0), 0.0)
        save, offer, _ = self.open_call()
        talk = self.make(save, offer, candidate(-30.0))
        self.assertNotIn("thinking", talk)

    def test_it_calls_back_yes_only_when_its_own_check_accepts(self):
        save, offer, _ = self.open_call()
        self.make(save, offer, candidate(-6.0))
        self.assertFalse(talks.callback_due(offer, "2027-01-12"))
        self.assertTrue(talks.callback_due(offer, "2027-01-13"))
        outcome = self.look(save, offer, verdict=candidate(1.0), today="2027-01-13")
        talk = offer["talk"]
        self.assertEqual(outcome, "agreed")
        self.assertTrue(talk["table"]["agreed"])
        self.assertEqual(talk["thread"][-1]["text"], "We've thought it over. We'll do it: Bo Guard for Dee Wing.")
        self.assertEqual(talk["called_back"], "2027-01-13")
        self.assertNotIn("thinking", talk)

    def test_still_a_no_when_nothing_changed(self):
        save, offer, _ = self.open_call()
        self.make(save, offer, candidate(-6.0))
        self.assertEqual(self.look(save, offer, verdict=candidate(-6.0), today="2027-01-13"), "still_no")
        self.assertEqual(offer["talk"]["thread"][-1]["text"], "We've thought it over. It's still a no.")
        self.assertEqual(offer["talk"]["stage"], "build")

    def test_still_a_no_when_its_position_moved_but_it_has_no_price(self):
        save, offer, _ = self.open_call()
        self.make(save, offer, candidate(-6.0))
        outcome = self.look(save, offer, verdict=candidate(-6.0), now={"deadline_week": True}, ladder=[],
                            today="2027-01-30")
        self.assertEqual(outcome, "still_no")
        self.assertEqual(offer["talk"]["thread"][-1]["text"], "We've thought it over. It's still a no.")
        self.assertNotIn("thinking", offer["talk"])

    def test_its_check_refusing_even_with_a_high_price_is_a_no(self):
        save, offer, _ = self.open_call()
        self.make(save, offer, candidate(-6.0))
        self.assertEqual(self.look(save, offer, verdict=candidate(9.0, accepted=False), today="2027-01-13"), "still_no")

    def test_a_new_move_replaces_what_it_was_thinking_over(self):
        save, offer, _ = self.open_call()
        talk = self.make(save, offer, candidate(-6.0))
        talk["called_back"] = DAY0
        with patch.object(talks, "walk_out_chance", return_value=0.0):
            talk = self.make(save, offer, candidate(-30.0), today="2027-01-11")
        self.assertNotIn("thinking", talk)
        self.assertNotIn("called_back", talk)


class CallbackTests(Base):
    def priced(self):
        """A call with its price on the table (its ladder), last touched on DAY0."""
        save, offer, talk = self.open_call()
        talk.update(stage="offer", chosen="a1", ladder=[ladder_package("u3")], step=0, asks_left=0, final=True,
                    seen=dict(SEEN))
        return save, offer, talk

    def test_due_after_a_few_quiet_days_once_per_look(self):
        save, offer, talk = self.priced()
        self.assertFalse(talks.callback_due(offer, "2027-01-12"))
        self.assertTrue(talks.callback_due(offer, "2027-01-13"))
        talk["checked"] = "2027-01-13"
        self.assertFalse(talks.callback_due(offer, "2027-01-14"))  # looked at, nothing new: wait again
        self.assertTrue(talks.callback_due(offer, "2027-01-16"))
        talk["callbacks"] = talks.MAX_CALLBACKS
        self.assertFalse(talks.callback_due(offer, "2027-01-20"))
        self.assertFalse(talks.callback_due(ai_offer(), "2027-01-20"))  # an offer you never answered: no call back

    def test_nothing_changed_no_call(self):
        save, offer, talk = self.priced()
        before = len(talk["thread"])
        self.assertEqual(self.look(save, offer), "quiet")
        self.assertEqual(len(talk["thread"]), before)
        self.assertEqual(talk["checked"], DAY4)

    def test_a_changed_position_brings_a_new_price_from_its_ladder(self):
        save, offer, talk = self.priced()
        outcome = self.look(save, offer, now={"payroll": 140_000_000}, ladder=[ladder_package("u2"), ladder_package("u3")])
        self.assertEqual(outcome, "new_position")
        self.assertEqual(talk["thread"][-1]["text"], "Our cap picture has changed. For Dee Wing we'd want Bo Guard.")
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "u2")
        self.assertFalse(talk["final"])  # a new round: asks within its comfort again
        self.assertEqual(talk["asks_left"], 1)
        self.assertEqual(self.look(save, offer, now={"want": "prospect"}, ladder=[ladder_package("u3")]),
                         "new_position")
        self.assertTrue(talk["thread"][-1]["text"].startswith("Our needs have shifted."))

    def test_deadline_week_makes_it_final(self):
        save, offer, talk = self.priced()
        outcome = self.look(save, offer, now={"deadline_week": True}, ladder=[ladder_package("u3")],
                            today="2027-02-01")
        self.assertEqual(outcome, "new_position")
        self.assertTrue(talk["final"])
        self.assertEqual(offer["offer_context"]["final_offer"]["respond_by"], "2027-02-03")
        self.assertTrue(talk["thread"][-1]["text"].endswith("It's final: answer by Feb 3."))

    def test_poor_standing_holds_back_its_best_on_the_new_ladder(self):
        save, offer, talk = self.priced()
        standing.change(save, AI, DAY4, gm=-10.0)
        seen = {}
        def fake_ladder(active, offer_, talk_, player, user, steps):
            seen.update(tough=talk_["tough"], steps=steps)
            return [ladder_package("u3")]
        with patch.object(talks, "position", return_value={**{k: v for k, v in SEEN.items() if k != "date"}, "want": "x"}), \
             patch.object(talks, "ladder", side_effect=fake_ladder):
            talks.callback(league(), save, offer, USER, DAY4)
        self.assertTrue(seen["tough"])
        self.assertEqual(seen["steps"], 2)  # comfort 2, one fewer from standing below -6

    def test_nothing_left_on_its_ladder_ends_the_talk(self):
        save, offer, talk = self.priced()
        self.assertEqual(self.look(save, offer, now={"want": "prospect"}, ladder=[]), "moved_on")
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "they_moved_on"))
        self.assertEqual(talk["thread"][-1]["text"], "Our needs have shifted. We can't make it work on Dee Wing anymore.")

    def test_a_deal_you_left_stands_and_gets_a_deadline_nudge(self):
        save, offer, talk = self.priced()
        talk["table"] = {**ladder_package("u2"), "agreed": True}
        self.assertEqual(self.look(save, offer, verdict=candidate(2.0)), "quiet")
        self.assertEqual(self.look(save, offer, verdict=candidate(2.0), now={"deadline_week": True}, today="2027-02-02"),
                         "nudge")
        self.assertEqual(talk["thread"][-1]["text"], "The deadline is close. The deal on the table stands until Feb 4.")
        self.assertTrue(talk["table"]["agreed"])

    def test_a_deal_its_check_no_longer_accepts_comes_off(self):
        save, offer, talk = self.priced()
        talk["table"] = {**ladder_package("u2"), "agreed": True}
        outcome = self.look(save, offer, verdict=candidate(-4.0), ladder=[ladder_package("u3")])
        self.assertEqual(outcome, "new_position")
        texts = [line["text"] for line in talk["thread"][-2:]]
        self.assertEqual(texts[0], "We can't do that deal anymore.")
        self.assertTrue(texts[1].startswith("Here's where we are now."))
        self.assertIsNone(talk["table"])

    def test_moved_pieces_take_the_deal_off_the_table(self):
        save, offer, talk = self.priced()
        moved = league()
        next(p for p in moved["players"] if p["id"] == "u3")["team_id"] = "team_other"
        with patch.object(talks, "position", return_value={k: v for k, v in SEEN.items() if k != "date"}):
            self.assertEqual(talks.callback(moved, save, offer, USER, DAY4), "off")
        self.assertEqual(talk["thread"][-1]["text"], "Things have changed on our end. That deal is off the table.")
        self.assertEqual(talk["stage"], "over")


class MarketDayTests(Base):
    def test_league_only_built_when_a_talk_is_due_and_two_a_day(self):
        save = {"meta": {"user_team_id": USER}}
        built = []
        self.assertEqual(talks.talk_callbacks(lambda: built.append(1) or league(), save, DAY4), [])
        self.assertEqual(built, [])
        _, first, talk = self.open_call(save)
        talk.update(stage="offer", chosen="a1", ladder=[ladder_package()], seen=dict(SEEN))
        for n in (2, 3):
            copy = deepcopy(first)
            copy["proposal"]["id"] = copy["id"] = f"call-{n}"
            save["user_trade_offers"].append(copy)
        with patch.object(talks, "callback", return_value="quiet") as look:
            outcomes = talks.talk_callbacks(lambda: built.append(1) or league(), save, DAY4)
        self.assertEqual(outcomes, ["quiet", "quiet"])
        self.assertEqual(look.call_count, talks.CALLBACKS_PER_DAY)
        self.assertEqual(built, [1])

    def test_a_gm_you_strained_calls_back_less_but_still_answers_what_it_thought_over(self):
        save, offer, talk = self.open_call()
        talk.update(stage="offer", chosen="a1", ladder=[ladder_package()], seen=dict(SEEN))
        with patch("nba_gm_data.trade_standing.call_passes", return_value=False), \
             patch.object(talks, "callback", return_value="new_position") as look:
            self.assertEqual(talks.talk_callbacks(league, save, DAY4), ["skipped"])
            look.assert_not_called()
            talk["thinking"] = {"date": DAY0, "package": ladder_package()}
            talk["checked"] = None
            self.assertEqual(talks.talk_callbacks(league, save, DAY4), ["new_position"])

    def test_an_ended_talk_closes_its_card(self):
        save, offer, talk = self.open_call()
        talk.update(stage="offer", chosen="a1", ladder=[ladder_package()], seen=dict(SEEN))
        def end(active, save_, offer_, user, today):
            talks._close(offer_["talk"], "changed")
            return "off"
        with patch.object(talks, "callback", side_effect=end), patch.object(talks, "remember_position"):
            talks.talk_callbacks(league, save, DAY4)
        self.assertEqual(offer["offer_context"]["status"], "talk_lapsed")


class LapseTests(Base):
    def test_quiet_talks_lapse_and_thinking_ones_wait(self):
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": []}
        untouched = ai_offer("o1")
        untouched["offer_context"]["last_proposed_date"] = "2027-01-10"
        thinking = ai_offer("o2", subject="u2")
        thinking["talk"] = {"kind": "buy", "stage": "offer", "thinking": {"date": "2027-01-10"},
                            "thread": [{"who": "them", "text": "x", "date": "2027-01-10"}]}
        shopping = ai_offer("o3", kind="sell")
        shopping["offer_context"]["source"] = talks.SHOPPING_SOURCE
        save["user_trade_offers"] += [untouched, thinking, shopping]
        self.assertEqual(talks.lapse_idle_talks(save, "2027-01-23"), 0)
        self.assertEqual(talks.lapse_idle_talks(save, "2027-01-24"), 1)
        self.assertEqual(untouched["offer_context"]["status"], "talk_lapsed")
        self.assertEqual(thinking["offer_context"]["status"], "pending_user_review")
        self.assertEqual(shopping["offer_context"]["status"], "pending_user_review")

    def test_a_calendar_jump_does_not_eat_the_days_to_answer(self):
        # PASS 6: free agency ends July 15 and the calendar jumps to September 1. An offer from July 14, a call from
        # July 14 and a final offer due July 16 all stand from September 1: none lapses the first day after the jump.
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": []}
        idle = ai_offer("o1")
        idle["offer_context"]["last_proposed_date"] = "2035-07-14"
        call = ai_offer("o2", subject="u2")
        call["offer_context"].update({"source": talks.CALL_SOURCE, "created_date": "2035-07-14"})
        final = ai_offer("o3", subject="u3")
        final["offer_context"].update({"last_proposed_date": "2035-07-14", "final_offer": {
            "respond_by": "2035-07-16", "text": "Final offer from ATL: take it or leave it by 2035-07-16 (impatient)."}})
        save["user_trade_offers"] += [idle, call, final]
        self.assertEqual(talks.hold_through_jump(save, "2035-09-01"), 3)
        self.assertEqual(final["offer_context"]["final_offer"]["respond_by"], "2035-09-03")
        self.assertIn("2035-09-03", final["offer_context"]["final_offer"]["text"])
        from nba_gm_data.trade_market import expire_final_offers
        self.assertEqual(expire_final_offers(save, "2035-09-02"), 0)
        self.assertEqual(talks.lapse_idle_talks(save, "2035-09-02"), 0)
        self.assertEqual(talks.lapse_idle_talks(save, "2035-09-08"), 1, "a call still lapses after its week")
        self.assertEqual(call["offer_context"]["status"], "call_lapsed")
        self.assertEqual(expire_final_offers(save, "2035-09-04"), 1, "a final offer after its two days")
        self.assertEqual(talks.lapse_idle_talks(save, "2035-09-15"), 1, "an offer after its two weeks")
        self.assertEqual(idle["offer_context"]["status"], "talk_lapsed")


class NoticeTests(unittest.TestCase):
    def test_a_call_back_is_reported_once(self):
        offer = ai_offer("o9")
        offer["talk"] = {"kind": "buy", "callbacks": 1, "called_back": DAY4}
        self.assertEqual(sim_watch._callback_key(offer), "o9|callback|1")
        offer["talk"].pop("called_back")
        self.assertIsNone(sim_watch._callback_key(offer))  # you answered it since
        offer["talk"].update(called_back=DAY4, callbacks=2)
        save = {"meta": {"user_team_id": USER}, "user_trade_offers": [offer]}
        state = {"offers": {"o9", "o9|callback|1"}}
        sent = []
        with patch.object(sim_watch, "watch_state", return_value=state), \
             patch.object(sim_watch, "emit_progress", side_effect=lambda *a, **k: sent.append(k)):
            sim_watch.report_new_offers(save)
            sim_watch.report_new_offers(save)
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0]["offers"][0]["talk"], "callback")
        # Its own key (the page already knew the talk's id), the talk's id for "View offer".
        self.assertEqual((sent[0]["offers"][0]["offer_id"], sent[0]["offers"][0]["id"]), ("o9|callback|2", "o9"))


class RealLeagueCallbackTests(unittest.TestCase):
    """On a real new league: a call with its price on the table, the team's payroll moved, and its call back days
    later is its own ladder on that day's rosters (every package its unchanged check accepts)."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.save import create_league_save
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.path = Path(cls.tmp.name) / "callback.json"
        create_league_save(ROOT, cls.canonical, "NOP", cls.path, seed=11)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_call_back_with_a_new_price(self):
        from nba_gm_data.app_actions import canonical_with_save, ensure_league_save_defaults
        from nba_gm_data.save import load_save
        from nba_gm_data import transactions as tx
        save = ensure_league_save_defaults(load_save(self.path), self.canonical)
        league_ = tx.with_transaction_context(canonical_with_save(self.canonical, save))
        user = save["meta"]["user_team_id"]
        today = save["state"]["current_date"][:10]
        later = talks._after(today, 4)
        found = None
        for player in sorted((p for p in league_["players"] if p.get("team_id") not in {None, user}),
                             key=lambda p: (float(p.get("overall") or 0), p["id"])):
            if talks.call_answer(league_, save, player["team_id"], player["id"], today)[0] == "not_available":
                continue
            offer, talk = talks.place_call(league_, save, player["team_id"], player["id"], user, today)
            talks.act(league_, save, offer, "ask_about", {"player_id": player["id"]}, user, today)
            if talk["stage"] == "offer":
                found = (offer, talk)
                break
            offer["offer_context"]["status"] = "rejected_by_user"
            if len([o for o in save["user_trade_offers"]]) > 12:
                break
        if found is None:
            self.skipTest("no team named a price for its cheapest players on this date")
        offer, talk = found
        talk["seen"]["payroll"] = (talk["seen"]["payroll"] or 0) + 5_000_000  # its cap picture moved since
        self.assertTrue(talks.callback_due(offer, later))
        outcomes = talks.talk_callbacks(lambda: league_, save, later)
        self.assertIn(outcomes[0], {"new_position", "moved_on"})
        if outcomes[0] == "new_position":
            self.assertTrue(talk["thread"][-1]["text"].startswith("Our cap picture has changed."))
            check = talks.fresh_candidate(league_, talks.current_package(talk), later, talks._seed(offer))
            self.assertTrue(talks._accepted_by_partner(check, talk["partner_id"]))
            self.assertEqual(talk["called_back"], later)


if __name__ == "__main__":
    unittest.main()
