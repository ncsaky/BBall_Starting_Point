"""PASS1-1213 (worker C2): Noah Penda's June talks, exact terms on screen, and moves from an out-of-date window.

The user (Washington, June 17 2029) asked Noah Penda what he wanted ("three years"), offered $15.8M x 2, $15.0M x 3
and then $15.5M x 3, matching the "$15.5M x 3" ask on screen, and heard "He is going to test the market." All three
offers were on a flat salary path; his ask and range are first-season salaries of a rising deal (Bird raises, 8%).
A flat $15.5M x 3 is worth $14.4M a season to him, under his number ($15.0M), and his patience was already at the
final warning after the $15.0M x 3 flat offer (worth $13.9M, under his range). The same $15.5M x 3 on the rising path
signs him. These tests rebuild that record from the save and pin the answer, so the fix stays on the screen side.

They also cover the server checks added with it: taking a counter takes exactly the counter the window showed or
nothing, and a move sent from a window drawn before the talks last moved is refused as "stale" with no change.
"""
from __future__ import annotations

import unittest
from copy import deepcopy

from nba_gm_data import contract_talks as ct
from nba_gm_data.contract_terms import factor_table
from tests import test_contract_talks as base

JUNE = "2029-06-17"
PENDA_NUMBERS = {"1": 16.868664691200003, "2": 15.938186745600003, "3": 15.007708800000001,
                 "4": 15.457940064000002, "5": 15.908171328000002}


def penda_facts() -> dict:
    """Noah Penda's June re-signing facts as far as the rules read them (Bird rights: rising deals with 8% raises)."""
    return base.make_facts(
        0, kind="re_signing", player_id="player_orl-noah-penda", team_id="team_was", team_abbrev="WAS", name="Noah Penda",
        age=24.0, ask=15.1, preferred_years=3, safe_years=5, retire_years=5, cba_years=5, deadline="2029-06-29",
        factors=factor_table(0.08, "rising"), bird={"level": "full", "max_years": 5, "raise": 0.08},
        max_aav_by_path={p: {str(y): 40.0 for y in range(1, 6)} for p in ("rising", "flat", "declining")},
        agency=ct.agency_for("player_orl-noah-penda"), relationship=1)


def penda_after_ask(save: dict, facts: dict) -> dict:
    """The record as it stood right after "What does he want?" on June 17 (the saved record with its offers undone)."""
    record = ct.new_record(facts, JUNE, 1)
    record.update(position=0.6097863092676804, width=0.12, ask_m=15.1, agency="apex", status="open", stance="ask",
                  opened=JUNE, asked=True, learned=["security", "money"], last_update=JUNE)
    record["hidden"].update(numbers=dict(PENDA_NUMBERS), patience=71.28, patience_start=75.28)
    ranges = {}
    for years, number in PENDA_NUMBERS.items():
        low0, high0 = ct.band(number, 15.1, 0.12, record["position"])
        ranges[years] = [number - (number - low0) * ct.ASK_KEEPS, number + (high0 - number) * ct.ASK_KEEPS]
    record["ranges"] = ranges
    record["stated_ask"] = {"years": 3, "worth": ranges["3"][1]}
    ct.book(save)["talks"][record["key"]] = record
    ct.book(save)["attempts"][f"{record['key']}|2028"] = 1
    return record


def terms(aav: float, years: int, path: str) -> dict:
    return {"aav_millions": aav, "years": years, "salary_path": path, "option": "none", "guaranteed": True,
            "promises": {"minutes": None, "no_trade": False}}


def send(save: dict, facts: dict, aav: float, years: int, path: str, **extra) -> dict:
    return ct.act(save, facts, "offer", {"terms": terms(aav, years, path), **extra}, JUNE, agreement=lambda t: {"stub": t})


class PendaJuneTalksTests(unittest.TestCase):
    def setUp(self):
        self.facts = penda_facts()
        self.save = base.bare_save(JUNE)
        self.record = penda_after_ask(self.save, self.facts)

    def test_the_screen_showed_his_ask_as_fifteen_five_for_three_rising(self):
        talks = ct.public_talks(self.record, self.facts, JUNE, self.save)
        self.assertEqual(talks["ask"]["aav"], 15.5)
        self.assertEqual(talks["ask"]["years"], 3)
        self.assertEqual(talks["ask"]["salary_path"], "rising")
        self.assertEqual(talks["ask"]["salaries"], [15.5, 16.7, 18.0])
        self.assertEqual(talks["defaultPath"], "rising")
        self.assertEqual((talks["range"]["low"], talks["range"]["high"]), (14.2, 15.5))

    def test_the_users_three_flat_offers_end_with_him_testing_the_market(self):
        send(self.save, self.facts, 15.8, 2, "flat")
        record = base.record_of(self.save, self.facts)
        self.assertEqual(record["thread"][-1]["tag"], "counter")
        self.assertEqual(record["thread"][-1]["offer"]["aav"], 17.0)
        send(self.save, self.facts, 15.0, 3, "flat")
        self.assertEqual(record["thread"][-1]["tag"], "lowball")
        self.assertEqual(ct.mood_word(record["hidden"]["patience"]), "Short")
        send(self.save, self.facts, 15.5, 3, "flat")
        self.assertEqual((record["status"], record["ending"]), ("over", "tests_market"))
        self.assertAlmostEqual(record["hidden"]["patience"], 1.588, places=3)
        talks = ct.public_talks(record, self.facts, JUNE, self.save)
        self.assertEqual(talks["lastOffer"]["salary_path"], "flat")
        self.assertEqual(talks["lastOffer"]["salaries"], [15.5, 15.5, 15.5])
        self.assertEqual(talks["lastOffer"]["lands"], "low", "the server counted the flat $15.5M as low in his range")

    def test_a_flat_fifteen_five_is_worth_fourteen_four_to_him_and_the_rising_one_signs(self):
        flat = ct.normalize_terms(terms(15.5, 3, "flat"), "rising")
        rising = ct.normalize_terms(terms(15.5, 3, "rising"), "rising")
        self.assertAlmostEqual(ct.offer_worth(self.facts, flat), 14.3995, places=3)
        self.assertLess(ct.offer_worth(self.facts, flat), PENDA_NUMBERS["3"])
        self.assertGreaterEqual(ct.offer_worth(self.facts, rising), PENDA_NUMBERS["3"])
        send(self.save, self.facts, 15.8, 2, "flat")
        send(self.save, self.facts, 15.0, 3, "flat")
        result = send(self.save, self.facts, 15.5, 3, "rising")
        self.assertIsNotNone(result["sign"], "the same salary on the path his ask is quoted in signs him")
        self.assertEqual(result["sign"]["kind"], "grudging")

    def test_his_ask_on_a_flat_deal_signs_him_too(self):
        # $15.479M (his stated ask) / 0.929 (flat, three years) = $16.66M: the screen's "$16.7M a season" on flat.
        send(self.save, self.facts, 15.8, 2, "flat")
        send(self.save, self.facts, 15.0, 3, "flat")
        result = send(self.save, self.facts, 16.7, 3, "flat")
        self.assertIsNotNone(result["sign"])


class ExactCounterTests(unittest.TestCase):
    """Taking his counter takes exactly the counter the window showed (expect), or nothing."""

    def setUp(self):
        self.facts = penda_facts()
        self.save = base.bare_save(JUNE)
        penda_after_ask(self.save, self.facts)
        send(self.save, self.facts, 15.8, 2, "flat")
        self.record = base.record_of(self.save, self.facts)
        self.counter = ct.public_talks(self.record, self.facts, JUNE, self.save)["counter"]

    def expect(self, **over) -> dict:
        c = dict(self.counter, **over)
        return {"aav_millions": c["aav"], "years": c["years"], "salary_path": c["salary_path"], "option": c["option"],
                "guaranteed": c["guaranteed"], "promises": {"minutes": None, "no_trade": False}}

    def test_the_counter_shows_its_terms_salaries_and_date(self):
        self.assertEqual((self.counter["aav"], self.counter["years"], self.counter["salary_path"]), (17.0, 2, "flat"))
        self.assertEqual(self.counter["salaries"], [17.0, 17.0])
        self.assertEqual(self.counter["untilDate"], "2029-06-24")
        self.assertEqual(self.counter["sinceDate"], JUNE)

    def test_taking_exactly_the_shown_counter_signs_at_its_terms(self):
        result = ct.act(self.save, self.facts, "accept_counter", {"expect": self.expect()}, JUNE, agreement=lambda t: {"stub": t})
        self.assertEqual((result["sign"]["terms"]["aav"], result["sign"]["terms"]["years"]), (17.0, 2))
        self.assertEqual(result["sign"]["terms"]["salary_path"], "flat")

    def test_a_different_counter_than_the_one_shown_is_never_taken(self):
        before = deepcopy(self.record)
        for over in ({"aav": 16.5}, {"years": 3}, {"salary_path": "rising"}, {"option": "player"}):
            with self.assertRaises(ct.TalksStale) as caught:
                ct.act(self.save, self.facts, "accept_counter", {"expect": self.expect(**over)}, JUNE, agreement=lambda t: {"stub": t})
            self.assertIn("His counter is now $17.0M × 2 (flat)", str(caught.exception))
        self.assertEqual(base.record_of(self.save, self.facts)["thread"], before["thread"], "nothing was said or signed")

    def test_a_lapsed_counter_is_not_taken_and_the_message_names_it(self):
        later = "2029-06-25"
        with self.assertRaises(ct.TalksStale) as caught:
            ct.act(self.save, self.facts, "accept_counter", {"expect": self.expect()}, later, agreement=lambda t: {"stub": t})
        self.assertIn("$17.0M × 2 is no longer on the table", str(caught.exception))
        with self.assertRaises(ct.TalksError):   # without the window's view: the old plain refusal
            ct.act(self.save, self.facts, "accept_counter", {}, later, agreement=lambda t: {"stub": t})


class StaleWindowTests(unittest.TestCase):
    """A move sent with the stage and day the window showed is refused, with no change, once the talks have moved."""

    def setUp(self):
        self.facts = penda_facts()
        self.save = base.bare_save(JUNE)
        penda_after_ask(self.save, self.facts)
        self.record = base.record_of(self.save, self.facts)

    def test_an_offer_from_the_current_window_goes_through(self):
        seen = {"stage": ct.stage_of(self.record), "date": JUNE}
        send(self.save, self.facts, 15.8, 2, "flat", seen=seen)
        self.assertEqual(self.record["offers"], 1)

    def test_an_offer_from_a_window_drawn_before_his_last_answer_is_refused(self):
        seen = {"stage": ct.stage_of(self.record), "date": JUNE}
        send(self.save, self.facts, 15.8, 2, "flat", seen=seen)
        before = deepcopy(self.record)
        for move in ("offer", "final_offer"):
            with self.assertRaises(ct.TalksStale):
                ct.act(self.save, self.facts, move, {"terms": terms(16.0, 3, "rising"), "seen": seen}, JUNE)
        with self.assertRaises(ct.TalksStale):
            ct.act(self.save, self.facts, "accept_counter", {"seen": seen}, JUNE)
        self.assertEqual(self.record["thread"], before["thread"])
        self.assertEqual(self.record["hidden"], before["hidden"])
        self.assertEqual(self.record["offers"], 1)

    def test_a_window_from_an_earlier_day_is_refused(self):
        seen = {"stage": ct.stage_of(self.record), "date": "2029-06-16"}
        with self.assertRaises(ct.TalksStale) as caught:
            send(self.save, self.facts, 15.8, 2, "flat", seen=seen)
        self.assertIn("Jun 17", str(caught.exception))
        self.assertEqual(self.record["offers"], 0)

    def test_the_stage_is_the_one_the_screen_reads(self):
        self.assertEqual(ct.public_talks(self.record, self.facts, JUNE, self.save)["stage"], ct.stage_of(self.record))


class LapsedCounterTests(unittest.TestCase):
    """An extension counter that runs out says so on the screen until the next offer."""

    def test_a_lapsed_counter_shows_until_a_new_offer(self):
        facts = base.ordinary(3)
        save = base.bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, base.TODAY)
        base.offer(save, facts, base.miss_offer(save, facts, years, 0.5), years, base.TODAY)
        today = base.answer(save, facts, base.TODAY)
        record = base.record_of(save, facts)
        counter = ct.standing_counter(record, years, today)
        self.assertIsNotNone(counter)
        self.assertIsNone(ct.public_talks(record, facts, today, save)["lapsed"])
        day = base.advance(save, today, (ct._day(counter["until"]) - ct._day(today)).days + 1)
        talks = ct.public_talks(record, facts, day, save)
        self.assertIsNone(talks["counter"])
        self.assertEqual(talks["lapsed"], {"aav": round(counter["aav"], 1), "years": years, "until": ct.day_label(counter["until"]),
                                           "untilDate": counter["until"]})
        self.assertEqual(talks["thread"][-1]["tag"], "counter_lapsed")
        base.offer(save, facts, base.miss_offer(save, facts, years, 0.2), years, day)
        self.assertIsNone(ct.public_talks(record, facts, day, save)["lapsed"])


if __name__ == "__main__":
    unittest.main()
