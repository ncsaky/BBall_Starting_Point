"""PASS61-DESK: one trade negotiation in one place (trade_talks.py, trade_offers.py, app_actions.py;
docs/agents/tasks/pass61-1215-desk.md).

The trade workspace holds the whole conversation, so the server takes every move from there: a counter with pick
conditions, a counter whose incoming player you redirected to a third team (a real offer to every computer team in it,
with a yes or a no, each team's patience and memory), their first deal kept to read, load back and pocket, and a yes
accepted in place through the path that runs that kind of deal."""
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import trade_offers as offers
from nba_gm_data import trade_talks as talks
from nba_gm_data.trade_standing import standing

from tests.test_trade_offers_nego import AI, DAY, OTHER, USER, Patched, named, spec

# Their counter sent Sam Star and Rob Role for Ann One; you keep Sam Star and send Rob Role on to OTH for Oz Other.
REDIRECT = {"transfers": [
    {"from_team_id": "USR", "to_team_id": "AIT", "assets": [{"kind": "player", "id": "u1"}]},
    {"from_team_id": "AIT", "to_team_id": "USR", "assets": [{"kind": "player", "id": "star"}]},
    {"from_team_id": "AIT", "to_team_id": "OTH", "assets": [{"kind": "player", "id": "role"}]},
    {"from_team_id": "OTH", "to_team_id": "USR", "assets": [{"kind": "player", "id": "o1"}]}]}


IDS = {"USR": USER, "AIT": AI, "OTH": OTHER}


def three(yes_ai=True, yes_other=True, legal=True):
    """The multi-team check's answer: each computer team's own verdict (your team's engine opinion is never asked)."""
    row = lambda team, yes: {"perspective_team_id": team, "net_value": 5.0 if yes else -5.0,
                             "acceptance_threshold": 0.0, "deal_scale": 1.0, "accepted": yes,
                             "decision_reasons": [] if yes else ["Net value -5.00 is below the required 0.00."]}
    legs = [{"from_team_id": IDS[leg["from_team_id"]], "to_team_id": IDS[leg["to_team_id"]],
             "assets": [spec(a["id"]) for a in leg["assets"]]} for leg in REDIRECT["transfers"]]
    return {"proposal": {"id": "m", "transfers": legs},
            "legality": {"status": "legal" if legal else "illegal",
                         "issues": [] if legal else ["OTH incoming salary exceeds practical matching tolerance."]},
            "evaluations": [row(AI, yes_ai), row(OTHER, yes_other), row(USER, False)], "accepted_by_all": False}


def their_price():
    return {"id": "pkg-star", "from_team_id": AI, "to_team_id": USER, "from_assets": [spec("star"), spec("role")],
            "to_assets": [spec("u1")], "price": 1.0, "user_net": 1.0}


class Desk(Patched):
    def setUp(self):
        super().setUp()
        self.active["players"].append({"id": "o1", "name": "Oz Other", "team_id": OTHER})
        self.active["draft_picks"].append({"id": "pick_usr_2031_1", "season": "2031", "round": 1,
                                           "original_team_id": USER, "current_owner_team_id": USER})
        named(self.active)
        two_or_three = patch.object(offers, "words", side_effect=lambda active, package, user: (
            ("u1", "star and o1") if package.get("transfers") else
            (" and ".join(a["id"] for a in package["from_assets"]), " and ".join(a["id"] for a in package["to_assets"]))))
        two_or_three.start()
        self.addCleanup(two_or_three.stop)

    def counter(self, row, payload, verdict):
        with patch.object(offers, "offer_candidate", return_value=verdict):
            return talks.act(self.active, self.save, row, "make_offer", payload, USER, DAY)

    def sell_talk(self):
        """A talk the computer team started: its price for Sam Star on the table."""
        price = their_price()
        row = {"proposal": {"id": "o-sell", **{k: deepcopy(price[k]) for k in talks.PACKAGE_KEYS if k in price}},
               "offer_context": {"status": "pending_user_review", "created_date": DAY}}
        row["talk"] = {"kind": "sell", "partner_id": AI, "subject_id": "star", "stage": "offer", "options": ["star"],
                       "struck": [], "chosen": "star", "ladder": [price], "step": 0, "asks_left": 1, "final": False,
                       "thread": [{"who": "them", "text": "For Sam Star we'd want Ann One.", "date": DAY}],
                       "outcome": None}
        self.save["user_trade_offers"].append(row)
        return row


class RedirectedCounterTests(Desk):
    def test_a_redirected_counter_is_a_real_three_team_offer_both_teams_remember(self):
        first = self.offer(["u3"])                         # short: no, and the talk waits for your next offer
        talk = self.counter(first["offer"], REDIRECT, three())
        self.assertTrue(talk["thread"][-2]["text"].startswith("How about a three-team deal with OTH: "))
        self.assertEqual(talk["thread"][-1]["text"], "You have a deal.")
        self.assertTrue(talk["table"]["agreed"])
        self.assertEqual(len(talk["table"]["transfers"]), 4)
        self.assertEqual(talks.moves(talk), ["accept", "make_offer", "walk_away"])
        self.assertEqual(offers.entries(self.save, AI)[-1]["answer"], "yes")
        self.assertEqual(offers.entries(self.save, OTHER)[-1]["answer"], "yes")
        # Each GM remembers it as the three-team deal it was, naming the other team.
        self.assertTrue(offers.entries(self.save, AI)[-1]["get_words"].endswith(" in a three-team deal with OTH"))
        self.assertTrue(offers.entries(self.save, OTHER)[-1]["get_words"].endswith(" in a three-team deal with AIT"))
        self.assertEqual(self.save["trade_market"]["dealings"][OTHER]["last_kind"], "offer")
        offers.done(self.save, talk)                       # it went through: both teams remember it so
        self.assertEqual(offers.entries(self.save, AI)[-1]["outcome"], "done")
        self.assertEqual(offers.entries(self.save, OTHER)[-1]["outcome"], "done")

    def test_withdrawing_a_three_team_deal_is_remembered_by_both_teams(self):
        # PASS61 review: the third team's memory stayed at "yes" after a withdrawal or a failed accept.
        first = self.offer(["u3"])
        talk = self.counter(first["offer"], REDIRECT, three())
        offers.withdraw(self.active, self.save, first["offer"], talk, DAY)
        self.assertEqual(offers.entries(self.save, AI)[-1]["outcome"], "withdrawn")
        self.assertEqual(offers.entries(self.save, OTHER)[-1]["outcome"], "withdrawn")

    def test_a_no_from_the_third_team_says_who_and_the_talk_goes_on(self):
        first = self.offer(["u3"])
        talk = self.counter(first["offer"], REDIRECT, three(yes_other=False))
        self.assertEqual(talk["thread"][-1]["text"], "That doesn't work for OTH.")
        self.assertEqual((talk["stage"], talk.get("table")), ("build", None))
        self.assertIn("make_offer", talks.moves(talk))
        self.assertEqual(offers.entries(self.save, OTHER)[-1]["answer"], "no")
        # An illegal one is said and changes nothing else (no dealing, no memory).
        before = len(offers.entries(self.save, OTHER))
        talk = self.counter(first["offer"], REDIRECT, three(legal=False))
        self.assertTrue(talk["thread"][-1]["text"].startswith("That one can't go through."))
        self.assertEqual(len(offers.entries(self.save, OTHER)), before)

    def test_the_third_team_has_patience_too(self):
        first = self.offer(["u3"])
        its_own = lambda: (self.save["trade_market"].get("standing") or {}).get("teams", {}).get(OTHER)
        for _ in range(3):                                 # one offer plus the two asks his patience allows
            self.counter(first["offer"], REDIRECT, three(yes_other=False))
        self.assertIsNone(its_own())                       # (the league-wide part of pressing AIT is not its own)
        self.counter(first["offer"], REDIRECT, three(yes_other=False))
        self.assertEqual(its_own()["log"][-1]["why"], "kept sending offers")
        self.assertLess(standing(self.save, OTHER, DAY), 0.0)
        with patch.object(talks, "walk_out_chance", return_value=1.0):
            talk = self.counter(first["offer"], REDIRECT, three(yes_other=False))
        self.assertEqual(talk["stage"], "over")             # the team whose talks these are ended them
        self.assertIn("moving on", talk["thread"][-1]["text"])

    def test_your_own_three_team_offer_can_change_in_place_and_a_no_ends_it(self):
        with patch.object(offers, "offer_candidate", return_value=three()):
            made = offers.make_offer(self.active, self.save, REDIRECT, USER, DAY)
        talk = made["talk"]
        self.assertTrue(talk["multi"])
        self.assertEqual(talks.moves(talk), ["accept", "make_offer", "walk_away"])
        talk = self.counter(made["offer"], REDIRECT, three(yes_ai=False))
        self.assertEqual(talk["thread"][-1]["text"], "That doesn't work for us.")
        self.assertEqual(talk["stage"], "over")              # as in Pass 6: a three-team offer gets a yes or a no

    def test_talks_the_computer_team_started_keep_its_price_and_its_first_deal(self):
        row = self.sell_talk()
        talks.note_original(row["talk"])                     # the server notes it before every move
        talk = self.counter(row, REDIRECT, three(yes_other=False))
        self.assertEqual(talk["thread"][-1]["text"], "That doesn't work for OTH. Our last offer stands.")
        self.assertEqual(talks.current_package(talk)["id"], "pkg-star")
        talk = self.counter(row, REDIRECT, three())
        self.assertEqual(talk["thread"][-1]["text"], "You have a deal.")
        self.assertTrue(talk["table"]["agreed"] and talk["table"]["transfers"])
        original = talks.original_of(talk)
        self.assertEqual([a["id"] for a in original["from_assets"]], ["star", "role"])
        self.assertNotIn("price", original)                 # just the deal, no bookkeeping
        # Sam Star is what these talks are about: a deal without him is refused before anything is sent.
        without = {"transfers": [leg for leg in deepcopy(REDIRECT["transfers"]) if leg["to_team_id"] != "USR"
                                 or leg["from_team_id"] != "AIT"]}
        with self.assertRaises(talks.TalkError):
            self.counter(row, without, three())
        # A three-team talk needs its third team: a two-team counter there is refused in words.
        multi = self.sell_talk()
        multi["talk"]["kind"] = "multi"
        with self.assertRaises(talks.TalkError):
            talks.act(self.active, self.save, multi, "make_offer", {"send": [spec("u1")]}, USER, DAY)

    def test_their_first_deal_is_kept_through_later_prices(self):
        row = self.sell_talk()
        talk = row["talk"]
        self.assertEqual(talks.original_of(talk)["from_assets"][0]["id"], "star")   # shown before any move
        talks.note_original(talk)
        talk["ladder"].append({**their_price(), "id": "pkg-2", "to_assets": [spec("u2")]})
        talk["step"] = 1
        talks.note_original(talk)
        self.assertEqual(talks.original_of(talk)["to_assets"][0]["id"], "u1")
        self.assertIsNone(talks.original_of({"stage": "build", "thread": []}))


class ConditionTests(Desk):
    RULE = {"pick_id": "pick_usr_2031_1", "type": "protected_pick", "from": 1, "through": 10,
            "fallback_pick_ids": ["pick_usr_2032_1"]}

    def test_conditions_are_said_and_kept_on_the_table_and_get_no_near_miss_counter(self):
        row = self.sell_talk()
        payload = {"send": [spec("u1"), spec("pick_usr_2031_1", "pick")], "receive": [], "pick_rules": [self.RULE]}
        package = talks.your_package(self.active, row["talk"], USER, payload["send"], [], [self.RULE])
        self.assertEqual(package["pick_rules"], [self.RULE])
        self.assertEqual(talks.condition_words(self.active, package), "a 2031 first-round pick protected 1-10")
        verdict = {"proposal": {"id": "c", **{k: deepcopy(package[k]) for k in talks.PACKAGE_KEYS if k in package}},
                   "legality": {"status": "legal", "issues": []},
                   "evaluations": [{"perspective_team_id": AI, "net_value": 4.0, "acceptance_threshold": 0.0,
                                    "deal_scale": 1.0, "accepted": True},
                                   {"perspective_team_id": USER, "net_value": 1.0, "accepted": True}]}
        with patch.object(talks, "fresh_candidate", return_value=verdict), \
                patch.object(talks, "_needed_price", return_value=None):
            talk = talks.act(self.active, self.save, row, "make_offer", payload, USER, DAY)
        self.assertIn("Conditions: a 2031 first-round pick protected 1-10.", talk["thread"][-2]["text"])
        self.assertEqual(talk["table"]["pick_rules"], [self.RULE])
        self.assertTrue(talk["table"]["agreed"])
        # A no to a package with conditions is a plain no: the near-miss counter is never asked.
        row = self.sell_talk()
        short = deepcopy(verdict)
        short["evaluations"][0].update(net_value=-1.0, accepted=False)
        with patch.object(talks, "fresh_candidate", return_value=short), \
                patch.object(talks, "_needed_price", return_value=None), \
                patch("nba_gm_data.trade_counters.user_counter") as counter:
            talk = talks.act(self.active, self.save, row, "make_offer", payload, USER, DAY)
        counter.assert_not_called()
        self.assertNotIn("counter", talk.get("table") or {})


class ViewAndAcceptTests(Desk):
    def view(self, row):
        with patch.object(aa, "trade_talk_tiles", return_value=[]), \
                patch.object(aa, "enhance_trade_candidate", side_effect=lambda active, cand, save=None, context=None: cand):
            return aa.trade_talk_view(self.active, self.save, row, USER, {})

    def test_the_view_carries_their_first_deal_and_reads_your_three_team_yes_as_it_runs(self):
        row = self.sell_talk()
        talks.note_original(row["talk"])
        self.counter(row, REDIRECT, three())
        with patch.object(offers, "offer_candidate", return_value=three()) as check:
            shown = self.view(row)
        check.assert_called_once()
        self.assertEqual(shown["current"]["proposal"]["id"], "m")
        self.assertEqual(shown["table"], "agreed")
        self.assertEqual(shown["original"]["from_assets"][1]["id"], "role")
        self.assertEqual(shown["talk_id"], "o-sell")
        self.assertIn("accept", shown["moves"])
        # The deal on the table as the trade workspace puts it in its tiles: every team's part, by asset id.
        legs = shown["table_deal"]["transfers"]
        self.assertEqual([(leg["from_team_id"], leg["to_team_id"]) for leg in legs],
                         [(USER, AI), (AI, USER), (AI, OTHER), (OTHER, USER)])
        self.assertEqual([a["id"] for leg in legs for a in leg["assets"]], ["u1", "star", "role", "o1"])

    def accept(self, row):
        calls = []
        record = lambda name: (lambda *args, **kwargs: calls.append(name) or {"status": name})
        with patch.object(aa, "load_save", return_value=self.save), \
                patch.object(aa, "ensure_league_save_defaults", side_effect=lambda save, canonical=None: save), \
                patch.object(aa, "drop_talk_league"), \
                patch.object(aa, "canonical_with_save", side_effect=lambda canonical, save: self.active), \
                patch.object(aa, "with_transaction_context", side_effect=lambda active: active), \
                patch.object(talks, "unavailable_check", return_value=None), \
                patch.object(aa, "_accept_offer_talk", side_effect=record("offer")), \
                patch.object(aa, "_accept_multi_talk", side_effect=record("multi")):
            aa.trade_talk_action({}, Path("unused.json"), {"proposal_id": "o-sell", "move": "accept"})
        return calls

    def test_accepting_your_three_team_yes_runs_it_as_your_offers_run(self):
        row = self.sell_talk()
        self.counter(row, REDIRECT, three())
        self.assertEqual(self.accept(row), ["offer"])
        row["talk"]["kind"] = "multi"                         # in a three-team talk too
        self.assertEqual(self.accept(row), ["offer"])
        row["talk"]["table"] = None                           # its own three-team step goes the way it always did
        row["talk"]["ladder"] = [{"id": "o-sell", "transfers": deepcopy(REDIRECT["transfers"])}]
        self.assertEqual(self.accept(row), ["multi"])

    def test_the_talk_you_accept_is_not_said_to_be_closed_by_its_own_trade(self):
        # In play: accepting ATL's three-team yes toasted "ATL talks closed: their deal used Deni Avdija."
        row = self.sell_talk()
        self.counter(row, REDIRECT, three())
        other = {"proposal": {"id": "o-other"}, "offer_context": {"status": "pending_user_review"}, "talk": {"stage": "offer"}}
        self.save["user_trade_offers"].append(other)
        seen = []

        def close_group(status):
            row["offer_context"]["status"] = status

        def overtaken(canonical, save, waiting=None):
            seen.extend(item["proposal"]["id"] for item in waiting or [])
            return []

        fresh = {"proposal": {"id": "fresh"}, "legality": {"status": "legal"}}
        with patch.object(offers, "accept_check", return_value=(fresh, True)), \
                patch("nba_gm_data.transactions.apply_trade_to_state", return_value={"status": "applied"}), \
                patch("nba_gm_data.transactions.trade_team_ids", return_value=[USER, AI, OTHER]), \
                patch("nba_gm_data.trade_standing.trade_done"), \
                patch.object(talks, "deal_note", return_value=None), \
                patch.object(aa, "_close_overtaken_offers", side_effect=overtaken), \
                patch.object(aa, "write_save"), \
                patch.object(aa, "user_trade_offers_payload", return_value={"offers": []}):
            result = aa._accept_offer_talk({}, Path("unused.json"), self.save, self.active, row, row["talk"],
                                           talks.current_package(row["talk"]), USER, DAY, close_group)
        self.assertEqual(result["status"], "applied")
        self.assertEqual(seen, ["o-other"], "only the other waiting talks are checked against the trade")


if __name__ == "__main__":
    unittest.main()
