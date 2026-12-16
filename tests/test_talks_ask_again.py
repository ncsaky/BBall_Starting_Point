"""Asking his price again once talks are open (PASS61-TALKS).

After his counter lapses, the user may ask his price again. It costs what asking always costs (ASK_COST, by the
one-warning rule), restates today's top of his range for the lapsed counter's length (his last counter's figure as it
stands today), and tightens nothing and teaches nothing new, so repeated asking cannot close in on his number.
"""
from __future__ import annotations

import unittest
from copy import deepcopy

from nba_gm_data import contract_talks as ct

from test_contract_talks import (TODAY, advance, answer, bare_save, make_facts, miss_offer, offer, ordinary,
                                 record_of)


def lapsed_counter(i: int = 3, stance: str = "ask"):
    """Talks opened (by asking his price, unless ``stance`` says otherwise), an offer, his counter, then left to lapse.
    Returns (save, facts, years, counter, day)."""
    facts = ordinary(i)
    save = bare_save()
    years = facts["preferred_years"]
    ct.act(save, facts, "open", {"stance": stance}, TODAY)
    offer(save, facts, miss_offer(save, facts, years, 0.5), years, TODAY)
    today = answer(save, facts, TODAY)
    counter = ct.standing_counter(record_of(save, facts), years, today)
    assert counter is not None
    days = (ct._day(counter["until"]) - ct._day(today)).days
    today = advance(save, today, days + 1)
    return save, facts, years, counter, today


class AskAgainTests(unittest.TestCase):
    def test_not_offered_while_his_counter_stands_and_offered_once_it_lapses(self):
        facts = ordinary(3)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        offer(save, facts, miss_offer(save, facts, years, 0.5), years, TODAY)
        today = answer(save, facts, TODAY)
        record = record_of(save, facts)
        self.assertIsNotNone(ct.standing_counter(record, years, today))
        self.assertNotIn("ask", ct.allowed_moves(record, today))
        with self.assertRaises(ct.TalksError):
            ct.act(save, facts, "ask", {}, today)
        save, facts, years, counter, today = lapsed_counter(3)
        record = record_of(save, facts)
        self.assertIsNone(ct.standing_counter(record, years, today))
        self.assertIn("ask", ct.allowed_moves(record, today))
        self.assertIn("ask", ct.public_talks(record, facts, today, save)["moves"])

    def test_asking_again_restates_his_lapsed_counter_and_costs_ask_cost(self):
        save, facts, years, counter, today = lapsed_counter(3)
        record = record_of(save, facts)
        ranges = deepcopy(record["ranges"])
        learned = list(record.get("learned") or [])
        patience = record["hidden"]["patience"]
        ct.act(save, facts, "ask", {}, today)
        record = record_of(save, facts)
        # The range is not tightened again and nothing new is learned.
        self.assertEqual(record["ranges"], ranges)
        self.assertEqual(list(record.get("learned") or []), learned)
        # It costs what asking always costs.
        self.assertAlmostEqual(record["hidden"]["patience"], round(patience - ct.ASK_COST, 3), places=3)
        # He states the top of his range for the lapsed counter's length: his counter's worth, as it stands today.
        self.assertEqual(record["stated_ask"]["years"], years)
        self.assertAlmostEqual(record["stated_ask"]["worth"], ranges[str(years)][1], places=9)
        self.assertAlmostEqual(record["stated_ask"]["worth"], counter["worth"], places=6)
        talks = ct.public_talks(record, facts, today, save)
        self.assertEqual(talks["ask"]["years"], years)
        self.assertIsNone(talks["lapsed"])
        tags = [e.get("tag") for e in record["thread"] if e.get("kind") != "day"]
        self.assertEqual(tags[-2:], ["ask", "asked_again"])
        self.assertTrue(record["thread"][-1].get("offer"))

    def test_an_offer_at_the_restated_price_signs(self):
        save, facts, years, counter, today = lapsed_counter(3)
        ct.act(save, facts, "ask", {}, today)
        talks = ct.public_talks(record_of(save, facts), facts, today, save)
        result = offer(save, facts, talks["ask"]["aav"], years, today)
        pending = record_of(save, facts)["pending"]
        self.assertTrue(result["sign"] or (pending and pending["answer"]["result"] == "sign"))

    def test_asking_twice_tells_nothing_more(self):
        save, facts, years, counter, today = lapsed_counter(3)
        ct.act(save, facts, "ask", {}, today)
        first = deepcopy(record_of(save, facts))
        ct.act(save, facts, "ask", {}, today)
        second = record_of(save, facts)
        self.assertEqual(second["ranges"], first["ranges"])
        self.assertEqual(second["stated_ask"], first["stated_ask"])
        self.assertLess(second["hidden"]["patience"], first["hidden"]["patience"])

    def test_the_first_ask_made_late_tightens_once_like_the_opening_ask(self):
        facts = ordinary(7)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        record = record_of(save, facts)
        self.assertIn("ask", ct.allowed_moves(record, TODAY))
        ranges = deepcopy(record["ranges"])
        patience = record["hidden"]["patience"]
        ct.act(save, facts, "ask", {}, TODAY)
        record = record_of(save, facts)
        for key, (low, high) in record["ranges"].items():
            n = record["hidden"]["numbers"][key]
            old = ranges[key]
            self.assertAlmostEqual(high - low, (old[1] - old[0]) * ct.ASK_KEEPS, places=6)
            self.assertLessEqual(low, n)
            self.assertGreaterEqual(high, n)
        self.assertTrue(record["asked"])
        self.assertTrue(record["learned"])
        self.assertEqual(record["stated_ask"]["years"], int(record["preferred_years"]))
        self.assertAlmostEqual(record["hidden"]["patience"], round(patience - ct.ASK_COST, 3), places=3)

    def test_asking_ends_waiting_for_his_call(self):
        facts = make_facts(11, leverage=0.1)
        save = bare_save()
        ct.act(save, facts, "open", {"stance": "wait"}, TODAY)
        record = record_of(save, facts)
        self.assertIsNotNone(record.get("call_wait"))
        ct.act(save, facts, "ask", {}, TODAY)
        self.assertIsNone(record_of(save, facts).get("call_wait"))

    def test_the_one_warning_rule_holds_and_a_spent_patience_ends_the_talks(self):
        save, facts, years, counter, today = lapsed_counter(3)
        record = record_of(save, facts)
        record["hidden"]["patience"] = 17.0
        record["warned"] = False
        ct.act(save, facts, "ask", {}, today)
        record = record_of(save, facts)
        self.assertEqual(record["status"], "open")                 # warned first: Short, not Done
        self.assertEqual(ct.mood_word(record["hidden"]["patience"]), "Short")
        self.assertTrue(record["warned"])
        ct.act(save, facts, "ask", {}, today)
        record = record_of(save, facts)
        self.assertIn(record["status"], {"on-hold", "over"})      # then a spent patience ends the talks

    def test_a_stale_window_is_refused(self):
        save, facts, years, counter, today = lapsed_counter(3)
        with self.assertRaises(ct.TalksStale):
            ct.act(save, facts, "ask", {"seen": {"stage": "open:0:0", "date": today}}, today)

    def test_the_open_market_offers_it_only_until_he_has_stated_his_price(self):
        save, facts, years, counter, today = lapsed_counter(3)
        record = record_of(save, facts)
        record["kind"] = "free_agent"
        record["stated_ask"] = None
        self.assertTrue(ct.ask_allowed(record, today))
        record["stated_ask"] = {"years": years, "worth": record["ranges"][str(years)][1]}
        self.assertFalse(ct.ask_allowed(record, today))
        record["stated_ask"] = None
        record["bid"] = {"terms": {}}
        self.assertFalse(ct.ask_allowed(record, today))


if __name__ == "__main__":
    unittest.main()
