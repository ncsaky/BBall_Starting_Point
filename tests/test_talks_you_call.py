"""TALKS-YOU-CALL: you call AI teams, and you put your own package on the table in any talk (trade_talks.py;
docs/agents/tasks/talks-you-call.md).

A team answers a call from its real position (not available, listening, or what it would want back); calling again
soon about a player it said is not available gets a shorter answer and costs standing. Your own package is answered
by the AI's own unchanged check: a deal only when its check accepts (and, with poor standing, its standing price), a
counter from its counter rule or its price ladder, or no. Lowballs past the first in a month cost standing like
pressing and can end the talks."""
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks

from tests.test_trade_talks import AI, ROOT, USER, active, package

TODAY = "2027-01-20"


def league():
    base = active()
    base["players"].append({"id": "a2", "name": "Eve Big", "team_id": AI})
    base["_human_team_ids"] = [USER]
    return base


def candidate(price, *, user_net=0.0, accepted=None, legal=True, send=("u2",), receive=(), pid="cand"):
    """A checked deal for Dee Wing (the AI's a1): the AI's own verdict is ``accepted`` (default: price >= 0)."""
    accepted = price >= 0 if accepted is None else accepted
    return {"proposal": {"id": pid, "from_team_id": AI, "to_team_id": USER,
                         "from_assets": [{"kind": "player", "id": "a1", "label": "Dee Wing"}]
                         + [{"kind": "player", "id": r, "label": r} for r in receive],
                         "to_assets": [{"kind": "player", "id": s, "label": s} for s in send]},
            "legality": {"status": "legal" if legal else "illegal",
                         "issues": [] if legal else ["DEN incoming salary exceeds practical matching tolerance."]},
            "evaluations": [{"perspective_team_id": AI, "accepted": accepted, "net_value": price,
                             "acceptance_threshold": 0.0},
                            {"perspective_team_id": USER, "accepted": True, "net_value": user_net}]}


class Patched(unittest.TestCase):
    def setUp(self):
        for target, value in (("nba_gm_data.save.human_controlled_team_ids", [USER]),
                              ("nba_gm_data.trade_talks.asks_allowed", 2)):
            patcher = patch(target, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def call(self, save, answer=("wants", "a wing for our top six"), player="a1", today=TODAY):
        with patch.object(talks, "call_answer", return_value=answer):
            return talks.place_call(league(), save, AI, player, USER, today)


class CallTests(Patched):
    def test_an_open_call_waits_in_your_inbox(self):
        save = {"meta": {"user_team_id": USER}}
        offer, talk = self.call(save)
        self.assertIs(save["user_trade_offers"][0], offer)
        self.assertEqual((talk["kind"], talk["origin"], talk["stage"]), ("sell", "call", "build"))
        self.assertEqual(talks.talk_kind(offer, USER), "sell")
        self.assertTrue(talks.is_user_call(offer))
        self.assertEqual(talk["thread"][0], {"who": "you", "text": "Would you move Dee Wing?", "date": TODAY})
        self.assertEqual(talk["thread"][1]["text"], "We'd want a wing for our top six in return. What are you offering?")
        self.assertEqual(talks.moves(talk), ["make_offer", "ask_about", "walk_away"])
        # Once it said nothing on your roster stands out, "hear the price" is gone; you can still make offers.
        self.assertEqual(talks.moves({**talk, "priced": True}), ["make_offer", "walk_away"])
        on_table = {**talk, "stage": "offer", "ladder": [package(1.0, 1.0, "x")]}
        # No "not interested" on your own call; "anything else?" asks for another package of yours (ANYTHING-ELSE-EVERYWHERE).
        self.assertEqual(talks.moves(on_table), ["accept", "ask_more", "anything_else", "walk_away", "make_offer"])
        # Calling again while it waits reopens the same talk.
        again, _ = self.call(save)
        self.assertIs(again, offer)
        self.assertEqual(len(save["user_trade_offers"]), 1)
        _, listening = self.call({"meta": {"user_team_id": USER}}, answer=("listening", ""))
        self.assertEqual(listening["thread"][1]["text"], "We're listening. What are you offering?")

    def test_not_available_ends_the_call_and_a_repeat_costs_standing(self):
        save = {"meta": {"user_team_id": USER}}
        offer, talk = self.call(save, answer=("not_available", "core"))
        self.assertIsNone(offer)
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "not_available"))
        self.assertEqual(talk["thread"][-1]["text"], "Dee Wing is part of what we're building. He's not available.")
        self.assertFalse(save.get("user_trade_offers"))
        self.assertEqual(standing.standing(save, AI, TODAY), 0.0)  # asking once is fine
        # Called again soon: a shorter answer, and a dent like pressing.
        _, again = self.call(save, answer=("wants", "anything"), today="2027-01-30")
        self.assertEqual(again["thread"][-1]["text"], "We told you. He's not available.")
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-30"), standing.PRESS_GM)
        self.assertEqual(standing.league_standing(save, "2027-01-30"), standing.PRESS_LEAGUE)
        # A month and more later it answers from its position again.
        offer, later = self.call(save, today="2027-03-15")
        self.assertIsNotNone(offer)
        self.assertEqual(later["stage"], "build")

    def test_you_can_only_call_about_their_own_players(self):
        with self.assertRaises(talks.TalkError):
            self.call({"meta": {"user_team_id": USER}}, player="u1")

    def test_quiet_calls_lapse(self):
        save = {"meta": {"user_team_id": USER}}
        offer, _ = self.call(save)
        self.assertEqual(talks.expire_calls(save, "2027-01-25"), 0)
        self.assertEqual(talks.expire_calls(save, "2027-01-27"), 1)
        self.assertEqual(offer["offer_context"]["status"], "call_lapsed")


class AnswerTests(unittest.TestCase):
    """The answer comes from the team's real position: the same rules its trade AI uses."""

    def answer(self, *, icon=False, signed=(), traded=(), shopping=None, selling=(), plan=None, goat=False,
               targets=None):
        base = league()
        base["team_plans"] = {AI: plan or {}}
        save = {"trade_market": {"shopping": shopping or {}}}
        with patch("nba_gm_data.team_planning.franchise_icon_kept", return_value=icon), \
             patch("nba_gm_data.team_planning.core_commitment", return_value=False), \
             patch("nba_gm_data.transactions.goat_exception_player", return_value=goat), \
             patch("nba_gm_data.transactions.recently_signed_player_ids", return_value=set(signed)), \
             patch("nba_gm_data.transactions.recently_traded_player_ids", return_value=set(traded)), \
             patch("nba_gm_data.trade_targets.team_sell_reasons", return_value={p: ["x"] for p in selling}), \
             patch("nba_gm_data.trade_targets.team_trade_targets", return_value=targets or []):
            return talks.call_answer(base, save, AI, "a1", TODAY)

    def test_not_available(self):
        self.assertEqual(self.answer(goat=True), ("not_available", "goat"))
        self.assertEqual(self.answer(icon=True), ("not_available", "icon"))
        self.assertEqual(self.answer(signed=["a1"]), ("not_available", "signed"))
        self.assertEqual(self.answer(traded=["a1"]), ("not_available", "traded"))
        self.assertEqual(self.answer(plan={"core_ids": ["a1"]}), ("not_available", "core"))

    def test_a_core_player_it_is_moving_is_available(self):
        shopping = {"a1": {"status": "shopping", "seller_id": AI}}
        self.assertEqual(self.answer(plan={"core_ids": ["a1"]}, shopping=shopping), ("listening", ""))
        self.assertEqual(self.answer(plan={"core_ids": ["a1"], "retool_candidate_id": "a1"}), ("listening", ""))
        self.assertEqual(self.answer(selling=["a1"]), ("listening", ""))
        self.assertEqual(self.answer(icon=True, selling=["a1"]), ("not_available", "icon"))  # icons stay

    def test_what_it_would_want_back(self):
        targets = [{"key": "seller_veteran", "label": "a proven rotation player from a team that is selling"},
                   {"key": "rotation_upgrade", "label": "a wing for its top six"}]
        self.assertEqual(self.answer(targets=targets), ("wants", "a wing for our top six"))
        self.assertEqual(self.answer()[0], "wants")


class YourOfferTests(Patched):
    def talk_with(self, ladder_packages=(), counter=None, verdicts=(), save=None, kind_build=True):
        """A call in its build stage; each of your offers is checked by ``verdicts`` (one candidate each)."""
        save = save if save is not None else {"meta": {"user_team_id": USER}}
        offer, talk = self.call(save)
        self.save, self.offer = save, offer
        self.verdicts = list(verdicts)
        self.counter = counter
        self.ladder = list(ladder_packages)
        return talk

    def make(self, send=("u2",), receive=(), walk=False):
        verdict = self.verdicts.pop(0)
        with patch.object(talks, "fresh_candidate", return_value=deepcopy(verdict)), \
             patch("nba_gm_data.trade_counters.user_counter", return_value=deepcopy(self.counter)), \
             patch.object(talks, "ladder", return_value=deepcopy(self.ladder)), \
             patch.object(talks, "walk_out_chance", return_value=1.0 if walk else 0.0):
            return talks.act(league(), self.save, self.offer, "make_offer",
                             {"send": [{"kind": "player", "id": s} for s in send],
                              "receive": [{"kind": "player", "id": r} for r in receive]}, USER, TODAY)

    def test_a_deal_only_when_its_own_check_accepts(self):
        self.talk_with(verdicts=[candidate(-5.0), candidate(2.0)])
        talk = self.make()
        self.assertNotEqual(talk.get("table") or {}, {"agreed": True})
        self.assertNotIn("You have a deal.", [line["text"] for line in talk["thread"]])
        talk = self.make()
        self.assertEqual(talk["thread"][-1]["text"], "You have a deal.")
        self.assertTrue(talk["table"]["agreed"])
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "u2")
        self.assertIn("accept", talks.moves(talk))
        self.assertNotIn("ask_more", talks.moves(talk))  # your own package: change it instead

    def test_its_yes_needs_its_own_check_not_just_a_price(self):
        self.talk_with(verdicts=[candidate(5.0, accepted=False)])
        talk = self.make()
        self.assertFalse((talk.get("table") or {}).get("agreed"))

    def test_poor_standing_wants_its_standing_price(self):
        save = {"meta": {"user_team_id": USER}}
        standing.change(save, AI, TODAY, gm=-10.0)  # "Cool": the trade window wants 2 more points
        self.talk_with(verdicts=[candidate(1.0), candidate(3.0)], save=save)
        self.assertFalse((self.make().get("table") or {}).get("agreed"))
        self.assertTrue(self.make()["table"]["agreed"])

    def test_a_near_miss_gets_its_counter(self):
        counter = candidate(1.0, send=("u2", "u3"), pid="counter")
        counter["counter"] = {"package": "k", "asking_net": 1.0, "final_offer": False}
        self.talk_with(verdicts=[candidate(-6.0)], counter=counter)
        talk = self.make()
        self.assertTrue(talk["table"]["counter"])
        self.assertEqual(talk["thread"][-1]["text"], "Close. We'd do it as Bo Guard and Cy Guard for Dee Wing.")
        self.assertEqual([a["id"] for a in talks.current_package(talk)["to_assets"]], ["u2", "u3"])

    def test_a_counter_its_check_refuses_is_never_shown(self):
        counter = candidate(-1.0, send=("u2", "u3"), pid="counter")
        counter["counter"] = {"package": "k", "asking_net": -1.0}
        self.talk_with(verdicts=[candidate(-15.0)], counter=counter)  # past "let us think about it" (TALKS-CALLBACK)
        talk = self.make()
        self.assertIsNone(talk.get("table"))
        self.assertEqual(talk["stage"], "build")
        self.assertEqual(talk["thread"][-1]["text"], "That doesn't work for us.")

    def test_otherwise_it_points_to_its_price(self):
        ladder = [{**package(5.0, 1.0, "first"), "from_team_id": AI, "to_team_id": USER,
                   "from_assets": [{"kind": "player", "id": "a1"}], "to_assets": [{"kind": "player", "id": "u3"}]}]
        self.talk_with(verdicts=[candidate(-15.0)], ladder_packages=ladder)
        talk = self.make()
        self.assertEqual(talk["stage"], "offer")
        self.assertIsNone(talk.get("table"))
        self.assertTrue(talk["thread"][-1]["text"].startswith("That doesn't work for us. "))
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "u3")

    def test_lowballs_cost_standing_after_the_first_and_can_end_the_talks(self):
        self.talk_with(verdicts=[candidate(-30.0), candidate(-30.0), candidate(-30.0)])
        talk = self.make()
        self.assertEqual(talk["thread"][-1]["text"], "That's well short. We don't see a deal there.")
        self.assertEqual(standing.standing(self.save, AI, TODAY), 0.0)  # the first is free
        talk = self.make()
        self.assertEqual(standing.gm_standing(self.save, AI, TODAY), standing.PRESS_GM)
        talk = self.make(walk=True)
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "they_walked"))
        self.assertIn("moving on", talk["thread"][-1]["text"])
        self.assertEqual(standing.gm_standing(self.save, AI, TODAY), 2 * standing.PRESS_GM + standing.WALKED_OUT_GM)

    def test_lowballs_are_remembered_across_calls(self):
        self.talk_with(verdicts=[candidate(-30.0)])
        self.make()
        save = self.save
        save["user_trade_offers"][0]["offer_context"]["status"] = "rejected_by_user"
        self.talk_with(verdicts=[candidate(-30.0)], save=save)
        self.make()
        self.assertEqual(standing.gm_standing(save, AI, TODAY), standing.PRESS_GM)

    def test_rules_in_plain_words(self):
        self.talk_with(verdicts=[candidate(5.0, legal=False)])
        talk = self.make()
        self.assertEqual(talk["thread"][-1]["text"], "That one can't go through. The salaries don't match.")
        self.assertEqual(talk["stage"], "build")

    def test_the_package_keeps_the_player_and_checks_ownership(self):
        talk = self.talk_with()
        package_ = talks.your_package(league(), talk, USER, [{"kind": "player", "id": "u2"}],
                                      [{"kind": "player", "id": "a2"}, {"kind": "player", "id": "a1"}])
        self.assertEqual([a["id"] for a in package_["from_assets"]], ["a1", "a2"])
        self.assertEqual([a["id"] for a in package_["to_assets"]], ["u2"])
        with self.assertRaises(talks.TalkError):
            talks.your_package(league(), talk, USER, [{"kind": "player", "id": "a2"}], [])
        with self.assertRaises(talks.TalkError):
            talks.your_package(league(), talk, USER, [], [])  # nothing from you

    def test_no_cap_on_pieces_a_side_but_the_trade_rules_still_check_it(self):
        # The user (2026-12-11): a counter of more than five pieces a side was refused. Seven go on the table now; the
        # trade rules' own check (here: salaries) still decides whether it can go through.
        base = league()
        extra = [f"u{i}" for i in range(4, 10)]
        base["players"] += [{"id": pid, "name": pid, "team_id": USER} for pid in extra]
        talk = self.talk_with()
        sent = ["u2"] + extra
        package_ = talks.your_package(base, talk, USER, [{"kind": "player", "id": pid} for pid in sent], [])
        self.assertEqual([a["id"] for a in package_["to_assets"]], sent)
        self.talk_with(verdicts=[candidate(5.0, legal=False, send=tuple(sent))])
        with patch.object(talks, "your_package", return_value=package_):
            talk = self.make(send=tuple(sent))
        self.assertEqual(talk["thread"][-1]["text"], "That one can't go through. The salaries don't match.")

    def test_countering_inside_an_ai_talk(self):
        from tests.test_trade_talks import offer, opener
        save = {"meta": {"user_team_id": USER}}
        row = offer()
        row["talk"] = deepcopy(opener())
        row["talk"].update(stage="offer", chosen="u1", ladder=[package(5.0, 1.0, "a1")], step=0, asks_left=1)
        self.assertIn("make_offer", talks.moves(row["talk"]))
        verdict = candidate(1.0)
        verdict["proposal"] = {"id": "mine", "from_team_id": USER, "to_team_id": AI,
                               "from_assets": [{"kind": "player", "id": "u1"}],
                               "to_assets": [{"kind": "player", "id": "a1"}, {"kind": "player", "id": "a2"}]}
        with patch.object(talks, "fresh_candidate", return_value=verdict):
            talk = talks.act(league(), save, row, "make_offer",
                             {"receive": [{"kind": "player", "id": "a1"}, {"kind": "player", "id": "a2"}]}, USER, TODAY)
        self.assertEqual(talk["thread"][-2]["text"], "How about Ann Guard for Dee Wing and Eve Big?")
        self.assertTrue(talk["table"]["agreed"])
        multi = {**deepcopy(opener()), "kind": "multi"}
        premium = {**deepcopy(opener()), "origin": "premium", "stage": "offer"}
        # PASS61-DESK: a three-team talk takes your counter too (from the trade workspace; it gets a yes or a no).
        self.assertTrue(talks.can_counter(multi))
        self.assertNotIn("make_offer", talks.moves(premium))


class RealLeagueCallTests(unittest.TestCase):
    """A call on a real new league: the answer, a package you build, and the AI's own unchanged check deciding it."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.save import create_league_save
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.path = Path(cls.tmp.name) / "calls.json"
        create_league_save(ROOT, cls.canonical, "NOP", cls.path, seed=11)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_call_offer_and_its_check(self):
        from nba_gm_data.app_actions import (canonical_with_save, ensure_league_save_defaults, trade_call_action,
                                             trade_talk_action, user_trade_offers_payload)
        from nba_gm_data.save import load_save
        from nba_gm_data import transactions as tx
        save = ensure_league_save_defaults(load_save(self.path), self.canonical)
        league = tx.with_transaction_context(canonical_with_save(self.canonical, save))
        user = save["meta"]["user_team_id"]
        today = save["state"]["current_date"][:10]
        # LeBron is one of one: never available.
        lebron = next((p for p in league["players"] if tx.goat_exception_player(p) and p.get("team_id")), None)
        if lebron is not None and lebron["team_id"] != user:
            over = trade_call_action(self.canonical, self.path, {"player_id": lebron["id"]})
            self.assertEqual(over["status"], "over")
            self.assertIsNone(over["proposal_id"])
        # A bench player on another team: the team takes the call.
        bench = sorted((p for p in league["players"] if p.get("team_id") not in {None, user}
                        and not tx.goat_exception_player(p)
                        and talks.call_answer(league, save, p["team_id"], p["id"], today)[0] != "not_available"),
                       key=lambda p: (float(p.get("overall") or 0), p["id"]))
        self.assertTrue(bench)
        target = bench[0]
        opened = trade_call_action(self.canonical, self.path, {"player_id": target["id"]})
        self.assertEqual(opened["status"], "open")
        card = next(o for o in opened["offers"]["offers"] if o["proposal"]["id"] == opened["proposal_id"])
        self.assertIs(opened["offers"]["offers"][0], card)  # your calls sit at the top
        self.assertEqual((card["talk"]["origin"], card["talk"]["stage"]), ("call", "build"))
        self.assertIn("make_offer", card["talk"]["moves"])
        # Offer the cheapest of your own players: whatever the AI says, a deal is one its own check accepts.
        mine = sorted((p for p in league["players"] if p.get("team_id") == user),
                      key=lambda p: (float(p.get("overall") or 0), p["id"]))
        answer = trade_talk_action(self.canonical, self.path, {
            "proposal_id": opened["proposal_id"], "move": "make_offer",
            "send": [{"kind": "player", "id": mine[0]["id"]}], "receive": []})
        self.assertIn(answer["status"], {"open", "over"})
        saved = json.loads(self.path.read_text())
        call = next(o for o in saved["user_trade_offers"] if o["proposal"]["id"] == opened["proposal_id"])
        table = (call.get("talk") or {}).get("table")
        if table and table.get("agreed"):
            check = talks.fresh_candidate(league, table, today, talks._seed(call))
            self.assertTrue(talks._accepted_by_partner(check, target["team_id"]))
        inbox = user_trade_offers_payload(self.canonical, self.path)
        self.assertGreaterEqual(inbox["offer_count"], 1 if answer["status"] == "open" else 0)


if __name__ == "__main__":
    unittest.main()
