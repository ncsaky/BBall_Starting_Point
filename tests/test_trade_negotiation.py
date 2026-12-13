"""The terms of a two-team trade should reflect what the GM can actually concede."""
import unittest
from copy import deepcopy
from unittest.mock import patch

from nba_gm_data import trade_counters as counters, trade_talks as talks, transactions as tx
from tests.test_trade_talks import active, offer, opener, package, AI, USER

DAY = "2027-01-20"


def pick(key):
    return {"kind": "pick", "id": key}


def league():
    data = active()
    data["meta"]["active_season"] = "2026-27"
    data["teams"].append({"id": "rival", "city": "Washington", "abbrev": "WAS"})
    data["draft_picks"] = [
        {"id": key, "season": str(year), "round": rnd, "original_team_id": owner, "current_owner_team_id": owner}
        for key, year, rnd, owner in [("first", 2032, 1, USER), ("other", 2030, 1, USER),
                                      ("rich", 2029, 2, AI), ("cheap", 2031, 2, AI), ("held", 2033, 2, AI)]]
    return data


def checked(deal, price, net, *, accepted=True, legal=True):
    return {"proposal": deepcopy(deal), "legality": {"status": "legal" if legal else "illegal"},
            "evaluations": [{"perspective_team_id": AI, "net_value": price, "accepted": accepted},
                            {"perspective_team_id": USER, "net_value": net, "accepted": False}]}


def call():
    row = offer(kind="sell")
    row["offer_context"]["source"] = talks.CALL_SOURCE
    row["talk"] = dict(opener("sell", ("a1",)), origin="call", stage="build", subject_id="a1")
    return row


def market():
    return {"meta": {"user_team_id": USER}, "trade_market": {"shopping": {
        "a1": {"seller_id": AI, "status": "bidding", "interested": ["rival"],
               "bids": [{"leader": "rival", "price": 9.0}]}}}}


class NegotiationTests(unittest.TestCase):
    def setUp(self):
        self.league, self.save, self.offer = league(), market(), call()
        self.deal = package(35, -40, "a1")
        self.deal["from_assets"].append(pick("first"))
        self.talk = self.offer["talk"]

    def test_no_disposable_first_in_either_direction(self):
        for kind in ("buy", "sell"):
            self.talk["kind"] = kind
            only = [package(3, 2, "a1")]
            with patch.object(talks, "fresh_candidate", side_effect=AssertionError("tried padding with a first")):
                self.assertEqual(talks.opening_room(self.league, self.offer, self.talk, only, USER, DAY, 4), only)

    def test_a_normal_second_can_be_negotiated_but_not_stacked_or_added_to_a_large_loss(self):
        league = self.league
        second = next(p for p in league["draft_picks"] if p["id"] == "cheap")
        second["current_owner_team_id"] = USER
        only = package(3, -2, "a1")
        for net, expected in ((-24, 2), (-45, 1)):
            def check(_active, trial, *_):
                return checked(trial, 25, net)
            with patch.object(talks, "fresh_candidate", side_effect=check):
                steps = talks.opening_room(league, self.offer, self.talk, [only], USER, DAY, 4)
                self.assertEqual(len(steps), expected)
                self.assertEqual(steps[-1], only)
                if expected == 2:
                    self.assertEqual(steps[0]["from_assets"][-1]["id"], "cheap")
                    self.assertEqual(talks.opening_room(league, self.offer, self.talk, steps, USER, DAY, 4), steps)

    def test_haggling_keeps_the_players_on_both_sides_of_a_call(self):
        other = deepcopy(self.deal)
        other["from_assets"][0]["id"] = "u2"
        self.assertEqual(talks._same_players([other, self.deal], "sell", USER), [self.deal])
        self.assertEqual(talks._same_players([package(8, 1, "a2"), self.deal], "buy", USER), [self.deal])

    def test_real_rival_changes_which_second_comes_back(self):
        def check(_active, trial, *_):
            key = trial["to_assets"][-1]["id"]
            self.assertNotEqual(key, "held")
            return checked(trial, 7, -11) if key == "rich" else checked(trial, 12, -17)

        with patch.object(tx, "find_trade_for_assets", return_value={"candidates": [checked(self.deal, 35, -40)]}), \
                patch.object(tx, "re_trade_hold_picks", return_value={"held": DAY}), \
                patch.object(tx, "pick_asset_value", side_effect=lambda p, _: {"rich": 20, "cheap": 15}[p["id"]]), \
                patch.object(talks, "fresh_candidate", side_effect=check), patch.object(talks, "_holds", return_value=False), \
                patch.object(talks, "round_asks", return_value=2):
            talks.act(self.league, self.save, self.offer, "ask_about", {}, USER, DAY)
            self.assertIn("Washington", self.talk["thread"][-1]["text"])
            self.assertEqual(len(talks.current_package(self.talk)["to_assets"]), 1)
            talks.act(self.league, self.save, self.offer, "ask_more", {}, USER, DAY)
            after = talks.current_package(self.talk)
            self.assertEqual(after["to_assets"][-1]["id"], "cheap")
            self.assertIn("our 2031 second", self.talk["thread"][-1]["text"])
            self.assertEqual([a["id"] for a in after["from_assets"]], ["u1", "first"])
            self.save["trade_market"]["shopping"]["a1"]["bids"] = []
            self.assertIsNone(talks.shop_min_price(self.save, self.offer, "a1"))
            self.talk["min_price"] = None
            best = talks.ladder(self.league, self.offer, self.talk, "a1", USER, 1)[0]
            self.assertEqual(best["to_assets"][-1]["id"], "rich")
            self.talk["tough"] = True
            self.assertEqual(len(talks.ladder(self.league, self.offer, self.talk, "a1", USER, 1)[0]["to_assets"]), 1)

    def test_no_free_value_or_bypass_of_the_actual_verdict(self):
        with patch.object(talks, "fresh_candidate") as check:
            for result in (checked(self.deal, 10, 3), checked(self.deal, 10, -12, accepted=False),
                           checked(self.deal, 10, -12, legal=False), checked(self.deal, 36, -12)):
                check.return_value = result
                self.assertIsNone(talks._second_back(self.league, self.offer, self.talk, self.deal, USER))
            check.reset_mock()
            for deal in (dict(self.deal, user_net=-1), dict(self.deal, from_assets=[pick("cheap")])):
                self.assertIsNone(talks._second_back(self.league, self.offer, self.talk, deal, USER))
            check.assert_not_called()

    def test_no_stale_or_wrong_seller_bid(self):
        entry = self.save["trade_market"]["shopping"]["a1"]
        for status, seller in (("sold", AI), ("bidding", "rival")):
            entry.update(status=status, seller_id=seller)
            self.assertIsNone(talks.shop_min_price(self.save, self.offer, "a1"))

    def test_bid_rises_between_replies(self):
        self.talk.update(chosen="a1", stage="offer", asks_left=1, ladder=[self.deal, dict(self.deal, price=6)])
        talks.act(self.league, self.save, self.offer, "ask_more", {}, USER, DAY)
        self.assertEqual(talks.current_package(self.talk), self.deal)
        self.assertTrue(self.talk["final"])
        self.assertIn("Washington", self.talk["thread"][-1]["text"])

    def test_failed_follow_up_holds_the_counter_if_it_still_beats_the_market(self):
        prior = dict(self.deal, price=12, counter=True)
        self.talk.update(chosen="a1", stage="offer", asks_left=0, ladder=[self.deal], table=prior)
        for price, expected in ((12, prior), (6, self.deal)):
            with patch.object(talks, "fresh_candidate", side_effect=[
                    checked(self.deal, 7, -11), checked(prior, price, -17)]), \
                    patch.object(counters, "user_counter", return_value=None) as counter:
                talks.act(self.league, self.save, self.offer, "make_offer",
                          {"send": [{"kind": "player", "id": "u1"}]}, USER, DAY)
                self.assertEqual(counter.call_args.kwargs["fixed"], {("player", "a1")})
                self.assertEqual(talks.current_package(self.talk), expected)
                self.assertNotIn("thinking", self.talk)

    def test_same_round_counter_obeys_the_bid_and_never_repeats(self):
        deal = deepcopy(self.deal)
        deal["to_assets"].append(pick("rich"))
        offered = checked(deal, 7, -11)
        agreed = deepcopy(deal)
        agreed["to_assets"][-1] = pick("cheap")
        result = checked(agreed, 12, -17)
        original = deepcopy(offered)

        def price(_active, team, incoming, outgoing, config):
            return 7 if outgoing[-1]["id"] == "rich" else 12

        with patch.object(counters, "_net", side_effect=price), patch.object(counters, "_options_for", return_value=[]), \
                patch.object(tx, "re_trade_hold_picks", return_value={"held": DAY}), \
                patch.object(tx, "evaluate_trade", return_value=result) as full:
            def counter(**kwargs):
                return counters.user_counter(self.league, offered, USER, seed=1, date=DAY, **kwargs)
            self.assertIsNone(counter())
            self.assertIsNone(counter(required_margin=40))
            found = counter(required_margin=10)
            self.assertIs(found, result)
            self.assertEqual(full.call_args.args[4][-1]["value"], "cheap")
            self.assertEqual(found["counter"]["steps"][0]["kind"], "revise_pick")
            self.assertIsNone(counter(required_margin=10, chain=[found["counter"]]))
            self.assertIsNone(counter(required_margin=10, fixed={("pick", "rich")}))
            self.assertEqual(offered, original)
            full.assert_called_once()


if __name__ == "__main__":
    unittest.main()
