"""PASS 14: the why-line appears exactly when something stored moved the talk, and the Trade Room price line exactly
when the buyer's valuation takes the asked-out discount."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_talks as ct
from nba_gm_data import talk_reasons
from nba_gm_data.app_actions import trade_price_lines
from nba_gm_data.player_people import asked_out_marks

TODAY = "2027-01-10"


def facts(**over):
    return {"team_id": "team_a", "player_id": "p1", "agency": {"id": "apex"}, "relationship": 0, **over}


def save(history=(), promises=(), ladder=None):
    return {"meta": {"user_team_id": "team_a"}, "player_people": {"ladder": ladder or {}},
            ct.BOOK_KEY: {"agencies": {"team_a": {"apex": {"history": list(history)}}}, "promises": list(promises)}}


def promise(pid="p1", kind="minutes", name="Sam Guard"):
    return {"status": "broken", "team_id": "team_a", "agency": "apex", "player_id": pid, "kind": kind,
            "player_name": name, "broken": "2026-12-01"}


class WhyLineTests(unittest.TestCase):
    def line(self, stored, **over):
        found = talk_reasons.reason(stored, facts(**over), TODAY)
        return found and found["text"]

    def test_a_content_player_with_a_normal_relationship_shows_nothing(self):
        self.assertIsNone(self.line(save()))

    def test_each_stored_reason_and_only_with_its_effect(self):
        broke = save([{"step": -1, "why": "broken promise"}], [promise()])
        self.assertEqual("His agency has not forgotten the minutes you promised.",
                         self.line(broke, relationship=-1, fuse=10.0))
        self.assertIsNone(self.line(save([{"step": -1, "why": "broken promise"}], [promise()])))   # back to New
        other = save([{"step": -1, "why": "broken promise"}], [promise("p2")])
        self.assertEqual("His agency has not forgotten the minutes you promised Sam Guard.", self.line(other, relationship=-1))
        self.assertEqual(talk_reasons.SHORT_CHANGED, self.line(save(), fuse=10.0))
        self.assertEqual(talk_reasons.UNHAPPY, self.line(save(), staying_counts_less=True))
        self.assertEqual(talk_reasons.JUNE, self.line(save(), patience_carry=4.0))
        self.assertEqual(talk_reasons.SUSPENDED, self.line(save([{"step": -1, "why": "suspension"}]), relationship=-1))
        self.assertEqual(talk_reasons.GOOD_DEAL, self.line(save([{"step": 1, "why": "happy"}]), relationship=1))
        self.assertIsNone(self.line(save(), relationship=-1))                      # nothing stored says why
        cut = save([{"step": "broken", "why": "traded Lee Wing after a no-trade promise"}])
        self.assertEqual("His agency has not forgotten that you traded Lee Wing after promising not to.",
                         self.line(cut, relationship_broken=True, staying_counts_less=True))

    def test_the_line_goes_when_there_is_no_talk_or_the_relationship_is_ordinary_again(self):
        record = {"why": {"text": "x", "about": "relationship"}}
        self.assertEqual("x", ct._why_line(record, facts(relationship=-1), "open"))
        self.assertIsNone(ct._why_line(record, facts(), "open"))
        self.assertIsNone(ct._why_line(record, facts(relationship=-1), "over"))
        self.assertIsNone(ct._why_line({**record, "waits_for_free_agency": True}, facts(relationship=-1), "open"))


class TradePriceLineTests(unittest.TestCase):
    """The real marks and the real line; the buyer's valuation is stood in for by the discount it applies."""

    ACTIVE = {"players": [{"id": "p1", "name": "Sam Guard", "team_id": "team_a"}]}

    def lines(self, row, *, value=10.0, humans=("team_a",)):
        stored = {"meta": {"user_team_id": "team_a"}, "player_people": {"ladder": {"p1": {"team_id": "team_a", **row}}}}
        active = {**self.ACTIVE, "people_asked_out": asked_out_marks(stored), "_human_team_ids": list(humans)}

        def components(canonical, assets, buyer, outgoing=None):
            from nba_gm_data.player_people import asked_out_discount
            cut = 0.0 if buyer in canonical["_human_team_ids"] or value <= 0 else asked_out_discount(canonical, "p1")
            return value * (1.0 - cut), 0.0

        with patch("nba_gm_data.transactions.package_value_components", components), \
                patch("nba_gm_data.transactions.with_transaction_context", lambda c: c):
            return [line["text"] for line in trade_price_lines(active, {"p1": "team_b"}, set(humans))]

    def test_only_a_public_request_or_a_holdout_that_the_buyer_really_discounts(self):
        self.assertEqual(["Buyers offer less for Sam Guard: he has asked out."],
                         self.lines({"stage": "wants_out", "public": True}))
        self.assertEqual(["Buyers offer less for Sam Guard: he is holding out."],
                         self.lines({"stage": "wants_out", "public": True, "toxic": "2027-01-01"}))
        self.assertEqual([], self.lines({"stage": "wants_out", "public": False}))       # a private request stays private
        self.assertEqual([], self.lines({"stage": "unhappy", "public": True}))
        self.assertEqual([], self.lines({"stage": "wants_out", "public": True}, value=0.0))
        self.assertEqual([], self.lines({"stage": "wants_out", "public": True}, humans=("team_a", "team_b")))


if __name__ == "__main__":
    unittest.main()
