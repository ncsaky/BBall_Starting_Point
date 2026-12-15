"""Contract talks (CONTRACT-TALKS slice 1): the extension negotiation rules and the two app actions.

Rule tests run on made-up players (plain fact dictionaries, a bare save); the integration tests run on a real
Philadelphia save (Jabari Walker: extension eligible, deadline in June, cap room for his range).
"""
from __future__ import annotations

import hashlib
import json
import shutil
import tempfile
import time
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data import app_actions as aa
from nba_gm_data import contract_talks as ct
from nba_gm_data.contract_ai import EXTENSION_MAX_RAISE
from nba_gm_data.contract_terms import factor_table
from nba_gm_data.save import load_save, write_save

ROOT = Path(__file__).resolve().parents[1]
TODAY = "2026-10-20"
FACTORS = factor_table(EXTENSION_MAX_RAISE, "flat")


def make_facts(i: int = 0, **over) -> dict:
    """A made-up extension candidate. ``i`` spreads ask, age, priorities and contract across a wide range."""
    unit = lambda tag: ct._unit("test", i, tag)
    ask = round(2.5 + unit("ask") * 40.0, 2)
    age = 21 + int(unit("age") * 14)
    priorities = {k: round(40 + unit(k) * 40, 1) for k in ("money", "role", "winning", "security", "loyalty", "market", "patience", "fit")}
    retire = 5 if age < 33 else 2 + int(unit("retire") * 3)
    preferred = min(retire, 2 + int(unit("pref") * 3))
    facts = {
        "player_id": f"player_test-{i}", "team_id": "team_u", "team_abbrev": "USR", "name": f"Test Player {i}",
        "headshot": "", "age": float(age), "ask": ask,
        "salary_now": ask * 0.5, "years_left": 1, "priorities": priorities, "preferred_years": preferred,
        "safe_years": retire, "cba_years": 5, "retire_years": retire,
        "max_aav_by_path": {p: {str(y): 80.0 for y in range(1, retire + 1)} for p in ("flat", "rising", "declining")},
        "factors": FACTORS, "deadline": "2027-06-16", "start_season": "2027-28", "eligible": True,
        "eligibility_reason": None, "extension_kind": "veteran", "security_pct": 12.0,
        "pull_score": 55 + unit("pull") * 30, "leverage": round(0.1 + unit("lev") * 0.8, 3),
        "coach_minutes": 24.0, "played_mpg": None, "season_minutes": 0.0, "season_games": 0, "top_five": True,
        "morale": {}, "agency": ct.agency_for(f"player_test-{i}"), "relationship": 0, "fuse": 0.0, "seed": 7,
        "injury_id": None, "display": {"suitors": [], "asked": [], "comparables": [], "also": [], "replacement": None, "capRows": []},
    }
    facts.update(over)
    return facts


def bare_save(today: str = TODAY) -> dict:
    return {"meta": {"seed": 7}, "state": {"current_date": today}, "player_morale": {}, "health_states": [],
            "league_events": [], "news_items": []}


def flat_terms(aav: float, years: int, **promises) -> dict:
    return {"aav_millions": round(aav, 1), "years": years, "salary_path": "flat", "option": "none",
            "promises": {"minutes": promises.get("minutes"), "no_trade": bool(promises.get("no_trade"))}}


def record_of(save: dict, facts: dict) -> dict:
    return save["contract_talks"]["talks"][ct.talks_key(facts["team_id"], facts["player_id"])]


def advance(save: dict, start: str, days: int) -> str:
    day = start
    for _ in range(days):
        day = ct._plus(day, 1)
        save["state"]["current_date"] = day
        ct.daily_update(None, save, day)
    return day


def answer(save: dict, facts: dict, today: str) -> str:
    """Advance day by day until his answer to the last offer has come (at most three days)."""
    for _ in range(4):
        if record_of(save, facts)["status"] != "waiting":
            return today
        today = advance(save, today, 1)
    raise AssertionError("no answer within three days")


def offer(save: dict, facts: dict, aav: float, years: int, today: str, **promises) -> dict:
    return ct.act(save, facts, "offer", {"terms": flat_terms(aav, years, **promises)}, today, agreement=lambda t: {"stub": t})


def number(save: dict, facts: dict, years: int) -> float:
    return record_of(save, facts)["hidden"]["numbers"][str(years)]


def miss_offer(save: dict, facts: dict, years: int, share: float) -> float:
    """An offer inside his range, ``share`` of the way from the range's bottom to his number (rounded down)."""
    low = record_of(save, facts)["ranges"][str(years)][0]
    n = number(save, facts, years)
    return max(ct.round_up(low), ct.round_down(low + share * (n - low)))


def ordinary(i: int) -> dict:
    """A made-up player who can extend (STAR-FA-PRICES: there is no pay-cut bar; kept for the tests that use it)."""
    return make_facts(i)


class RangeAndSigningTests(unittest.TestCase):
    def test_range_contains_his_number_and_its_top_signs(self):
        checked = waits = 0
        for i in range(250):
            facts = make_facts(i)
            record = ct.new_record(facts, TODAY, 1)
            if record["waits_for_free_agency"]:
                waits += 1
                continue
            for years in map(int, record["ranges"]):
                low, high = ct.public_range(record, years)
                n = record["hidden"]["numbers"][str(years)]
                self.assertLessEqual(low, n, (i, years))
                self.assertGreaterEqual(high, n, (i, years))
                save = bare_save()
                result = offer(save, facts, high, years, TODAY)
                pending = record_of(save, facts)["pending"]
                self.assertTrue(result["sign"] or (pending and pending["answer"]["result"] == "sign"), (i, years))
                checked += 1
        self.assertGreater(checked, 500)
        self.assertGreater(250 - waits, 200)

    def test_asking_tightens_the_range_and_it_still_holds_his_number(self):
        for i in range(60):
            facts = ordinary(i)
            save = bare_save()
            before = ct.new_record(facts, TODAY, 1)
            ct.act(save, facts, "open", {"stance": "ask"}, TODAY)
            after = record_of(save, facts)
            for years, (low, high) in after["ranges"].items():
                n = after["hidden"]["numbers"][years]
                self.assertLessEqual(low, n)
                self.assertGreaterEqual(high, n)
                old = before["ranges"][years]
                self.assertAlmostEqual(high - low, (old[1] - old[0]) * 2 / 3, places=6)
            self.assertIsNotNone(after["stated_ask"])
            self.assertTrue(after["learned"])


class CounterTests(unittest.TestCase):
    def setUp(self):
        self.facts = ordinary(3)
        self.save = bare_save()
        self.years = self.facts["preferred_years"]
        ct.act(self.save, self.facts, "open", {"stance": "offer"}, TODAY)

    def first_counter(self) -> tuple[dict, str]:
        offer(self.save, self.facts, miss_offer(self.save, self.facts, self.years, 0.5), self.years, TODAY)
        today = answer(self.save, self.facts, TODAY)
        counter = ct.standing_counter(record_of(self.save, self.facts), self.years, today)
        self.assertIsNotNone(counter)
        return counter, today

    def test_a_counter_never_rises_while_it_stands(self):
        counter, today = self.first_counter()
        for share in (0.1, 0.6, 0.3):
            offer(self.save, self.facts, miss_offer(self.save, self.facts, self.years, share), self.years, today)
            today = answer(self.save, self.facts, today)
            if record_of(self.save, self.facts)["status"] != "open":
                break
            newer = ct.standing_counter(record_of(self.save, self.facts), self.years, today)
            self.assertLessEqual(newer["worth"], counter["worth"] + 1e-9)
            counter = newer

    def test_a_standing_counter_signs_until_its_date_even_if_his_number_rises(self):
        counter, today = self.first_counter()
        record = record_of(self.save, self.facts)                  # a league event lifts his number past the counter
        record["hidden"]["numbers"][str(self.years)] = counter["worth"] * 1.05
        record["ranges"][str(self.years)][1] = counter["worth"] * 1.1
        self.assertGreater(number(self.save, self.facts, self.years), counter["worth"])
        last_day = counter["until"]
        days = (ct._day(last_day) - ct._day(today)).days
        check = deepcopy(self.save)
        on_last = advance(check, today, days)
        self.assertEqual(on_last, last_day)
        result = ct.act(check, self.facts, "accept_counter", {}, on_last, agreement=lambda t: {"stub": t})
        self.assertIsNotNone(result["sign"])
        self.assertEqual(result["sign"]["terms"]["aav"], counter["aav"])
        lapsed = advance(self.save, today, days + 1)
        with self.assertRaises(ct.TalksError):
            ct.act(self.save, self.facts, "accept_counter", {}, lapsed)
        self.assertTrue(any(e.get("tag") == "counter_lapsed" for e in record_of(self.save, self.facts)["thread"]))


class PatienceTests(unittest.TestCase):
    def test_a_lowball_costs_more_than_an_in_range_miss_and_gets_no_counter(self):
        facts = ordinary(5)
        years = facts["preferred_years"]
        a, b = bare_save(), bare_save()
        for save in (a, b):
            ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        start = record_of(a, facts)["hidden"]["patience"]
        low = record_of(a, facts)["ranges"][str(years)][0]
        offer(a, facts, ct.round_down(low * 0.85), years, TODAY)
        offer(b, facts, miss_offer(b, facts, years, 0.8), years, TODAY)
        answer(a, facts, TODAY)
        answer(b, facts, TODAY)
        lowball, miss = record_of(a, facts), record_of(b, facts)
        self.assertGreater(start - lowball["hidden"]["patience"], start - miss["hidden"]["patience"])
        self.assertEqual(lowball["counters"], {})
        self.assertTrue(miss["counters"])
        self.assertEqual(lowball["thread"][-1]["tag"], "lowball")

    def test_he_says_he_is_short_before_talks_can_end(self):
        for i in range(40):
            facts = ordinary(i)
            years = facts["preferred_years"]
            save = bare_save()
            today = TODAY
            ct.act(save, facts, "open", {"stance": "offer"}, today)
            seen_short = False
            for _ in range(10):
                record = record_of(save, facts)
                if record["status"] != "open":
                    break
                low = record["ranges"][str(years)][0]
                offer(save, facts, max(1.8, ct.round_down(low * 0.8)), years, today)
                today = answer(save, facts, today)
                record = record_of(save, facts)
                if record["status"] == "open":
                    seen_short = seen_short or ct.mood_word(record["hidden"]["patience"]) == "Short"
            record = record_of(save, facts)
            self.assertEqual(record["status"], "over", i)
            self.assertTrue(seen_short, f"player {i} ended talks without the warning")
            self.assertTrue(any("One more like that" in str(e.get("text")) or "Another offer like that" in str(e.get("text"))
                                for e in record["thread"]), i)


class ExtensionPriceTests(unittest.TestCase):
    """STAR-FA-PRICES (replaces the pay-cut bar tests): his number follows his extension price (the ask), whatever his
    current pay, and he waits for free agency only when the extension rules keep his price clearly below his market
    value (``waits_for_free_agency`` from contract_ai.extension_price)."""

    def test_his_number_follows_his_price_not_his_current_pay(self):
        cheap = ct.new_record(make_facts(9, ask=18.0, current_pay=40.0, age=28.0), TODAY, 1)
        dear = ct.new_record(make_facts(9, ask=18.0, current_pay=5.0, age=28.0), TODAY, 1)
        self.assertFalse(cheap["waits_for_free_agency"])
        self.assertEqual(cheap["hidden"]["numbers"], dear["hidden"]["numbers"])
        self.assertLess(max(cheap["hidden"]["numbers"].values()), 18.0 * 1.3)

    def test_a_limit_far_below_his_market_value_means_he_waits_for_free_agency(self):
        facts = make_facts(10, ask=21.0, age=28.0, waits_for_free_agency=True)
        save = bare_save()
        with self.assertRaises(ct.TalksError):
            ct.act(save, facts, "open", {"stance": "ask"}, TODAY)
        talks = ct.public_talks(ct.preview_record(save, facts, TODAY), facts, TODAY, save)
        self.assertEqual(talks["status"], "over")
        self.assertTrue(talks["waitsForFreeAgency"])
        self.assertEqual(talks["moves"], [])


class LengthTests(unittest.TestCase):
    def test_shorter_than_he_prefers_costs_more_a_season(self):
        for i in range(60):
            facts = ordinary(i)
            preferred = facts["preferred_years"]
            if preferred < 2:
                continue
            record = ct.new_record(facts, TODAY, 1)
            numbers = record["hidden"]["numbers"]
            self.assertGreater(numbers[str(preferred - 1)], numbers[str(preferred)], i)

    def test_a_length_past_his_retirement_is_closed(self):
        facts = make_facts(11, age=35.0, safe_years=2, retire_years=2, preferred_years=2, current_pay=3.0)
        facts["max_aav_by_path"] = {p: {"1": 60.0, "2": 60.0} for p in ("flat", "rising", "declining")}
        record = ct.new_record(facts, TODAY, 1)
        self.assertNotIn("3", record["ranges"])
        self.assertEqual(record["closed"]["3"], "Not interested")
        talks = ct.public_talks(record, facts, TODAY)
        self.assertEqual([r["state"] for r in talks["brief"]["byYears"]][2:], ["no", "no", "no"])
        with self.assertRaises(ct.TalksError):
            offer(bare_save(), facts, 30.0, 3, TODAY)


class PromiseTests(unittest.TestCase):
    def test_minutes_above_the_coach_are_worth_more(self):
        facts = make_facts(12, coach_minutes=24.0)
        above = ct.promise_worth(facts, {"minutes": 30})
        at = ct.promise_worth(facts, {"minutes": 24})
        below = ct.promise_worth(facts, {"minutes": 16})
        self.assertGreater(above, at)
        self.assertGreaterEqual(at, below)
        self.assertLess(at, 0.005, "promising what the coach gives anyway is worth almost nothing")
        self.assertLessEqual(above, ct.MINUTES_PROMISE_MAX)
        self.assertGreater(ct.promise_worth(facts, {"no_trade": True}), 0.0)
        self.assertLessEqual(ct.promise_worth(facts, {"no_trade": True}), ct.NO_TRADE_MAX)

    def signed_with(self, **promises) -> tuple[dict, dict]:
        facts = ordinary(13)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        top = ct.public_range(record_of(save, facts), years)[1]
        result = ct.act(save, facts, "final_offer", {"terms": flat_terms(top, years, **promises)}, TODAY)
        self.assertIsNotNone(result["sign"])
        ct.complete_signing(save, facts["team_id"], facts["player_id"], result["sign"], TODAY)
        return save, facts

    def trade_away(self, facts: dict, date: str = "2027-01-10") -> dict:
        return {"from_team_id": "team_u", "to_team_id": "team_x", "date": date,
                "from_assets": [{"kind": "player", "id": facts["player_id"]}], "to_assets": []}

    def roster_league(self, save: dict, facts: dict) -> dict:
        """A tiny league: the promised player, a teammate from his agency, a teammate from another agency."""
        agency = facts["agency"]["id"]
        same = next(f"player_mate-{k}" for k in range(500) if ct.agency_for(f"player_mate-{k}")["id"] == agency)
        other = next(f"player_mate-{k}" for k in range(500) if ct.agency_for(f"player_mate-{k}")["id"] != agency)
        save["roster_overrides"] = {facts["player_id"]: "team_x"}      # the trade has been applied
        return {"teams": [{"id": "team_u", "abbrev": "USR", "city": "Testville"}, {"id": "team_x", "abbrev": "XXX", "city": "Elsewhere"}],
                "players": [{"id": facts["player_id"], "team_id": "team_u"}, {"id": same, "team_id": "team_u"},
                            {"id": other, "team_id": "team_u"}, {"id": "player_far", "team_id": "team_x"}],
                "same": same, "other": other}

    def test_a_trade_with_a_promised_player_is_legal_and_carries_a_warning(self):
        save, facts = self.signed_with(no_trade=True)
        save["state"]["current_date"] = "2027-01-10"
        view = ct.no_trade_view(save)
        self.assertEqual(view[facts["player_id"]]["until"], "2027-06-30")
        warnings = ct.promise_warnings(save, self.trade_away(facts))
        self.assertEqual(warnings, [{"player_id": facts["player_id"], "name": facts["name"], "until": "2027-06-30",
                                     "text": f"You promised {facts['name']} you would not trade him this season. Trading him breaks that promise."}])
        # Bringing a player in is not breaking a promise; neither is a deal without him.
        self.assertEqual(ct.promise_warnings(save, {"from_team_id": "team_x", "to_team_id": "team_u",
                                                    "from_assets": [{"kind": "player", "id": "player_far"}], "to_assets": []}), [])
        self.assertEqual(ct.contract_promises_view(save, "team_u"), {facts["player_id"]: {"no_trade_until": "2027-06-30", "minutes": None}})
        from nba_gm_data import transactions as tx
        self.assertFalse(hasattr(tx, "no_trade_promise_issues"), "the promise is no longer a legality rule")

    def test_trading_him_breaks_the_promise_once_with_its_costs(self):
        save, facts = self.signed_with(no_trade=True)
        save["state"]["current_date"] = "2027-01-10"
        league = self.roster_league(save, facts)
        before = deepcopy(save["player_morale"])
        team_before = save["team_morale"]["team_u"]["overall"]
        broken = ct.break_promises_for_trade(save, self.trade_away(facts), "2027-01-10", league)
        self.assertEqual([b["player_id"] for b in broken], [facts["player_id"]])
        promise = save["contract_talks"]["promises"][0]
        self.assertEqual(promise["status"], "broken")
        self.assertEqual(save["team_morale"]["team_u"]["overall"], team_before + ct.PROMISE_BREAK_TEAM_MORALE)
        default = {"team_confidence": 55.0, "contract_satisfaction": 55.0}
        same, other = save["player_morale"][league["same"]], save["player_morale"][league["other"]]
        self.assertEqual(same["team_confidence"], default["team_confidence"] + ct.PROMISE_BREAK_TEAMMATE_CONFIDENCE)
        self.assertEqual(same["contract_satisfaction"], default["contract_satisfaction"] + ct.PROMISE_BREAK_CLIENT_CONTRACT)
        self.assertEqual(other["team_confidence"], default["team_confidence"] + ct.PROMISE_BREAK_TEAMMATE_CONFIDENCE)
        self.assertEqual(other["contract_satisfaction"], 55.0)
        self.assertEqual(save["player_morale"][facts["player_id"]], before[facts["player_id"]], "he is gone: no write for him")
        self.assertNotIn("player_far", save["player_morale"])
        agency = facts["agency"]["id"]
        self.assertEqual(ct.relationship_level(save, "team_u", agency), -1)
        self.assertTrue(ct.relationship_broken(save, "team_u", agency, "2028-06-30"), "broken through the following season")
        self.assertFalse(ct.relationship_broken(save, "team_u", agency, "2028-07-01"))
        news = [n["headline"] for n in save["news_items"] if n["kind"] == "contract_talks"]
        self.assertIn(f"Testville traded {facts['name']} after promising not to. {facts['agency']['name']} has cut off talks with the team.", news)
        # Once: applying it again changes nothing.
        snapshot = deepcopy(save)
        self.assertEqual(ct.break_promises_for_trade(save, self.trade_away(facts), "2027-01-11", league), [])
        self.assertEqual(save, snapshot)
        # A broken relationship cannot improve until it lapses.
        ct._move_relationship(save, "team_u", agency, 1, "2027-09-01", "happy")
        self.assertEqual(ct.relationship_level(save, "team_u", agency), -1)

    def test_the_promise_expires_at_season_end_with_no_penalty(self):
        save, facts = self.signed_with(no_trade=True)
        save["state"]["current_date"] = "2027-07-01"
        ct.daily_update(None, save, "2027-07-01")
        self.assertEqual(ct.no_trade_view(save), {})
        self.assertEqual(save["contract_talks"]["promises"][0]["status"], "kept")
        league = self.roster_league(save, facts)
        before = deepcopy(save)
        self.assertEqual(ct.promise_warnings(save, self.trade_away(facts, "2027-07-02")), [])
        self.assertEqual(ct.break_promises_for_trade(save, self.trade_away(facts, "2027-07-02"), "2027-07-02", league), [])
        self.assertEqual(save, before)

    def test_a_broken_agencys_client_starts_colder_and_learns_nothing_from_ask(self):
        facts = ordinary(14)
        strained = ct.new_record({**facts, "relationship": -1}, TODAY, 1)
        broken = ct.new_record({**facts, "relationship": -1, "relationship_broken": True}, TODAY, 1)
        self.assertLess(broken["hidden"]["patience"], strained["hidden"]["patience"])
        years = str(facts["preferred_years"])
        width = lambda r: r["ranges"][years][1] - r["ranges"][years][0]
        self.assertAlmostEqual(width(broken) / width(strained), ct.BROKEN_WIDTH / ct.RELATIONSHIP_WIDTH[-1], places=6)
        save = bare_save()
        cold = {**facts, "relationship": -1, "relationship_broken": True}
        ct.act(save, cold, "open", {"stance": "ask"}, TODAY)
        record = record_of(save, cold)
        self.assertEqual(record["learned"], [])
        self.assertIsNone(record["stated_ask"])
        self.assertEqual(record["ranges"], broken["ranges"], "asking did not tighten the range")
        talks = ct.public_talks(record, cold, TODAY, save)
        self.assertEqual(talks["relationship"], "Broken")
        self.assertIsNone(talks["ask"])
        self.assertTrue(all(p["value"] is None for p in talks["priorities"]))
        self.assertNotIn("preferred", [r["state"] for r in talks["brief"]["byYears"]])

    def month(self, save: dict, facts: dict, month: str, games: int, mpg: float) -> None:
        stats = save.setdefault("player_season_stats", {}).setdefault(facts["player_id"], {"games": 0, "minutes": 0.0})
        stats["games"] += games
        stats["minutes"] += games * mpg
        day = f"{month}-01"
        nxt = ct._plus(f"{month}-28", 4)[:7] + "-01"
        save["state"]["current_date"] = nxt
        ct.daily_update(None, save, nxt)

    def test_the_monthly_minutes_check(self):
        save, facts = self.signed_with(minutes=30)
        promise = save["contract_talks"]["promises"][0]
        self.assertEqual(promise["kind"], "minutes")
        save["contract_talks"]["talks"][ct.talks_key(facts["team_id"], facts["player_id"])]["last_update"] = "2027-06-30"
        start = dict(save["player_morale"][facts["player_id"]])
        self.month(save, facts, "2026-10", 12, 29.0)                       # within the two-minute allowance
        self.assertEqual(promise["checks"][-1]["result"], "kept")
        self.month(save, facts, "2026-11", 14, 24.0)                       # missed once
        self.assertEqual(promise["checks"][-1]["result"], "missed")
        self.assertEqual(promise["status"], "live")
        self.assertLess(save["player_morale"][facts["player_id"]]["role_satisfaction"], start["role_satisfaction"])
        agency = facts["agency"]["id"]
        self.month(save, facts, "2026-12", 14, 23.0)                       # twice in a row: broken
        self.assertEqual(promise["status"], "broken")
        self.assertLess(save["player_morale"][facts["player_id"]]["contract_satisfaction"], start["contract_satisfaction"])
        self.assertEqual(ct.relationship_level(save, facts["team_id"], agency), 0, "happy signing +1, broken promise -1")
        self.assertGreater(save["contract_talks"]["fuse"][facts["player_id"]], 0)
        tags = [e.get("tag") for e in record_of(save, facts)["thread"]]
        self.assertIn("promise_missed", tags)
        self.assertIn("promise_broken", tags)

    def test_a_hurt_month_does_not_count(self):
        save, facts = self.signed_with(minutes=30)
        promise = save["contract_talks"]["promises"][0]
        save["health_states"] = [{"player_id": facts["player_id"], "current_injury_id": "inj1"}]
        day = TODAY
        for _ in range(10):
            day = ct._plus(day, 1)
            ct.daily_update(None, save, day)
        self.month(save, facts, "2026-10", 6, 12.0)
        self.assertEqual(promise["checks"][-1]["result"], "not_counted")
        self.assertEqual(promise["misses"], 0)


class EndingTests(unittest.TestCase):
    def morale(self, save, facts, key="contract_satisfaction"):
        return save["player_morale"].get(facts["player_id"], {}).get(key, 55.0)

    def test_signs_happy(self):
        facts = ordinary(20)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        top = ct.public_range(record_of(save, facts), years)[1]
        result = ct.act(save, facts, "final_offer", {"terms": flat_terms(top, years)}, TODAY)
        self.assertEqual(result["sign"]["kind"], "happy")
        record = ct.complete_signing(save, facts["team_id"], facts["player_id"], result["sign"], TODAY)
        self.assertEqual(record["status"], "signed")
        self.assertEqual(self.morale(save, facts), 55.0 + ct.HAPPY_CONTRACT)
        self.assertEqual(ct.relationship_level(save, facts["team_id"], facts["agency"]["id"]), 1)
        self.assertEqual(save["team_morale"]["team_u"]["overall"], 58.0 + ct.HAPPY_TEAM)

    def test_signs_grudging_after_a_lowball(self):
        facts = ordinary(21)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        low = record_of(save, facts)["ranges"][str(years)][0]
        offer(save, facts, ct.round_down(low * 0.85), years, TODAY)
        today = answer(save, facts, TODAY)
        top = ct.public_range(record_of(save, facts), years)[1]
        result = offer(save, facts, top, years, today)
        sign = result["sign"] or {**record_of(save, facts)["pending"], "terms": record_of(save, facts)["pending"]["terms"]}
        self.assertEqual(sign["kind"], "grudging")
        ct.complete_signing(save, facts["team_id"], facts["player_id"], sign, today)
        self.assertEqual(self.morale(save, facts), 55.0 + ct.GRUDGING_CONTRACT)
        self.assertEqual(save["contract_talks"]["fuse"][facts["player_id"]], ct.GRUDGING_FUSE)
        self.assertEqual(ct.relationship_level(save, facts["team_id"], facts["agency"]["id"]), 0)
        # His next talks start with less patience.
        again = ct.new_record({**facts, "fuse": ct.GRUDGING_FUSE}, "2027-07-10", 1)
        fresh = ct.new_record(facts, "2027-07-10", 1)
        self.assertLess(again["hidden"]["patience"], fresh["hidden"]["patience"])

    def test_on_hold_then_reopens_with_his_number_up(self):
        facts = ordinary(22)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        today = TODAY
        for _ in range(20):
            record = record_of(save, facts)
            if record["status"] == "on-hold":
                break
            before = number(save, facts, years)
            offer(save, facts, miss_offer(save, facts, years, 0.05), years, today)
            today = answer(save, facts, today)
        record = record_of(save, facts)
        self.assertEqual(record["status"], "on-hold")
        self.assertEqual(record["ending"], "hold")
        self.assertAlmostEqual(number(save, facts, years), before * (1 + ct.HOLD_RAISE), places=6)
        self.assertEqual(self.morale(save, facts), 55.0 + ct.HOLD_CONTRACT)
        until = record["hold"]["until"]
        with self.assertRaises(ct.TalksError):
            ct.act(save, facts, "reopen", {}, today)
        advance(save, today, (ct._day(until) - ct._day(today)).days)
        self.assertEqual(record_of(save, facts)["status"], "open")
        self.assertTrue(any(e.get("tag") == "reopened" for e in record_of(save, facts)["thread"]))

    def test_over_after_lowballs_and_an_overpay_is_still_heard(self):
        facts = ordinary(23)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        today = TODAY
        for _ in range(10):
            if record_of(save, facts)["status"] != "open":
                break
            low = record_of(save, facts)["ranges"][str(years)][0]
            offer(save, facts, max(1.8, ct.round_down(low * 0.8)), years, today)
            today = answer(save, facts, today)
        record = record_of(save, facts)
        self.assertEqual(record["status"], "over")
        self.assertEqual(self.morale(save, facts), 55.0 + ct.OVER_CONTRACT)
        self.assertEqual(ct.relationship_level(save, facts["team_id"], facts["agency"]["id"]), -1)
        rows = ct.public_talks(record, facts, today, save)["comeBack"]
        self.assertEqual([r["label"] for r in rows], ["A bigger role", "A deeper playoff run", "A clear overpay", "His market collapses"])
        with self.assertRaises(ct.TalksError):
            offer(save, facts, record["over"]["top"][str(years)] * 1.05, years, today)
        overpay = rows[2]["action"]["arg"]["aav"]
        result = offer(save, facts, overpay, years, today)
        self.assertIsNotNone(result["sign"])
        self.assertEqual(result["sign"]["kind"], "grudging")


class PublicObjectTests(unittest.TestCase):
    HIDDEN_KEYS = {"hidden", "patience", "patience_start", "numbers", "worth", "facts_view", "answer"}

    def walk_keys(self, value):
        if isinstance(value, dict):
            for k, v in value.items():
                yield k
                yield from self.walk_keys(v)
        elif isinstance(value, list):
            for v in value:
                yield from self.walk_keys(v)

    def test_the_public_object_never_holds_his_number_or_patience(self):
        for i in range(30):
            facts = ordinary(i)
            save = bare_save()
            years = facts["preferred_years"]
            states = [ct.public_talks(ct.preview_record(save, facts, TODAY), facts, TODAY, save)]
            ct.act(save, facts, "open", {"stance": "ask"}, TODAY)
            states.append(ct.public_talks(record_of(save, facts), facts, TODAY, save))
            offer(save, facts, miss_offer(save, facts, years, 0.5), years, TODAY)
            states.append(ct.public_talks(record_of(save, facts), facts, TODAY, save))
            today = answer(save, facts, TODAY)
            states.append(ct.public_talks(record_of(save, facts), facts, today, save))
            record = record_of(save, facts)
            secrets = {round(v, 4) for v in record["hidden"]["numbers"].values()} | {round(record["hidden"]["patience"], 4)}
            for talks in states:
                keys = set(self.walk_keys(talks))
                self.assertFalse(keys & self.HIDDEN_KEYS, keys & self.HIDDEN_KEYS)
                text = json.dumps(talks)
                for secret in secrets:
                    self.assertNotIn(repr(secret), text.replace(", ", ","))
                for key in ("id", "stage", "player", "agency", "relationship", "also", "range", "ask", "counter", "lastOffer",
                            "minutes", "priorities", "leverage", "interested", "mood", "headline", "thread", "status",
                            "waiting", "hold", "outcome", "promises", "capRows", "comeBack", "brief", "calendar",
                            "replacement", "deal", "payroll", "assistant"):
                    self.assertIn(key, talks)
                self.assertIn(talks["mood"], range(5))
                self.assertEqual(ct.MOODS[talks["mood"]], ct.mood_word(record["hidden"]["patience"]) if talks is states[-1] else ct.MOODS[talks["mood"]])

    def test_agency_hash_matches_the_screen(self):
        # hashOf in gui/contract-talks.js for these ids (FNV-1a 32 bit), worked out by hand from the same rule.
        h = 2166136261
        for ch in "player_nyk-miles-mcbride":
            h ^= ord(ch)
            h = (h * 16777619) & 0xFFFFFFFF
        self.assertEqual(ct.agency_for("player_nyk-miles-mcbride")["id"], ct.AGENCIES[h % 4]["id"])


class DeterminismTests(unittest.TestCase):
    def run_talks(self, facts):
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "ask"}, TODAY)
        offer(save, facts, miss_offer(save, facts, years, 0.4), years, TODAY, minutes=28)
        today = answer(save, facts, TODAY)
        if record_of(save, facts)["status"] == "open":
            offer(save, facts, miss_offer(save, facts, years, 0.7), years, today)
            today = answer(save, facts, today)
        return ct.public_talks(record_of(save, facts), facts, today, save), record_of(save, facts)

    def test_same_save_and_moves_give_the_same_talks(self):
        for i in (1, 7, 19):
            facts = ordinary(i)
            first, record_a = self.run_talks(deepcopy(facts))
            second, record_b = self.run_talks(deepcopy(facts))
            self.assertEqual(first, second)
            self.assertEqual(record_a, record_b)


class DailyUpdateTests(unittest.TestCase):
    def test_no_talks_is_a_fast_no_op(self):
        save = bare_save()
        before = deepcopy(save)
        start = time.perf_counter()
        for _ in range(10000):
            ct.daily_update(None, save, "2026-11-01")
        per_call = (time.perf_counter() - start) / 10000
        self.assertEqual(save, before)
        self.assertLess(per_call, 0.0005)
        save["contract_talks"] = ct.empty_book()
        ct.daily_update(None, save, "2026-11-01")
        self.assertEqual(save["contract_talks"], ct.empty_book())

    def test_league_events_move_his_number_and_range_together(self):
        facts = ordinary(30)
        save = bare_save()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, TODAY)
        before = number(save, facts, years)
        save["health_states"] = [{"player_id": facts["player_id"], "current_injury_id": "inj9", "days_left": 40}]
        advance(save, TODAY, 1)
        record = record_of(save, facts)
        self.assertLess(number(save, facts, years), before)
        low, high = record["ranges"][str(years)]
        self.assertLessEqual(low, number(save, facts, years))
        self.assertGreaterEqual(high, number(save, facts, years))
        self.assertEqual(record["thread"][-1]["tag"], "injury")
        # Nothing new happened: nothing is added.
        length = len(record["thread"])
        advance(save, ct._plus(TODAY, 1), 1)
        self.assertEqual(len(record_of(save, facts)["thread"]), length)


class CalendarJumpTests(unittest.TestCase):
    """UI notes Dec 10: an extension offer made on September 1 still had no answer on October 1 ("Answer by Sep 4").
    The calendar's jump to the preseason skips the daily update; the next update, or the talks screen, plays the
    skipped days in order, so his answer lands on its own date. PASS6-CALL: his counter then stands for its full week
    counted from the jump's end (the user had no day inside the jump to answer it), and is announced then."""

    START, JUMP = "2027-09-01", "2027-10-01"

    def waiting_on_a_counter(self):
        for i in range(120):
            facts = make_facts(i, deadline="2027-10-20")
            save = bare_save(self.START)
            save["meta"]["user_team_id"] = facts["team_id"]
            if ct.new_record(facts, self.START, 1)["waits_for_free_agency"]:
                continue
            years = facts["preferred_years"]
            ct.act(save, facts, "open", {"stance": "ask"}, self.START)
            if str(years) not in record_of(save, facts)["ranges"]:
                continue
            offer(save, facts, miss_offer(save, facts, years, 0.5), years, self.START)
            record = record_of(save, facts)
            if record["status"] == "waiting" and record["pending"]["answer"]["result"] == "counter" and record["pending"]["due"] > self.START:
                return save, facts
        self.fail("no made-up player answered with a counter after a wait")

    def jump(self, save):
        save["state"]["current_date"] = self.JUMP

    def test_the_first_update_after_a_jump_brings_his_answer_on_its_own_day(self):
        save, facts = self.waiting_on_a_counter()
        due = record_of(save, facts)["pending"]["due"]
        self.jump(save)
        ct.daily_update(None, save, self.JUMP)
        record = record_of(save, facts)
        self.assertNotEqual(record["status"], "waiting")
        self.assertIsNone(record["pending"])
        self.assertEqual(record["last_update"], self.JUMP)
        answered = [e for e in record["thread"] if e.get("kind") == "agent" and e.get("offer")]
        self.assertTrue(answered and answered[0]["date"] == due, (due, answered))
        # PASS6-CALL: announced on October 1 (the day he can be answered), with the day it came and its terms.
        news = [n for n in save["news_items"] if "answered your offer" in str(n.get("headline"))]
        self.assertEqual([n["date"] for n in news], [self.JUMP])
        self.assertIn(f"on {ct.day_label(due)}", news[0]["headline"])
        self.assertIn("open through Oct 8", news[0]["headline"])
        # His counter stands a full week from the jump's end, not from the day he made it inside the jump.
        self.assertFalse([e for e in record["thread"] if e.get("tag") == "counter_lapsed"])
        counter = ct.standing_counter(record, int(record["counter_years"]), self.JUMP)
        self.assertEqual((counter["date"], counter["until"]), (due, ct._counter_until(record, self.JUMP)))
        self.assertIn("accept_counter", ct.public_talks(record, facts, self.JUMP, save)["moves"])
        self.assertEqual(save["contract_talks"]["alerts"][-1]["what"], "counter")

    def test_the_talks_screen_catches_up_only_when_days_were_skipped(self):
        save, facts = self.waiting_on_a_counter()
        self.assertFalse(ct.behind(save, facts["player_id"], self.START))
        self.assertFalse(ct.catch_up(None, save, self.START))
        self.jump(save)
        self.assertTrue(ct.behind(save, facts["player_id"], self.JUMP))
        self.assertFalse(ct.catch_up(None, save, self.JUMP, player_id="player_someone-else"))
        self.assertTrue(ct.catch_up(None, save, self.JUMP, player_id=facts["player_id"]))
        self.assertFalse(ct.behind(save, facts["player_id"], self.JUMP))
        self.assertNotEqual(record_of(save, facts)["status"], "waiting")
        # Played as day by day up to his answer; then, where day by day lets his counter lapse after its week (the
        # user was there every day), the jump keeps it standing a week from October 1 (PASS6-CALL).
        stepped, _ = self.waiting_on_a_counter()
        advance(stepped, self.START, 30)
        jumped, walked = record_of(save, facts)["thread"], record_of(stepped, facts)["thread"]
        self.assertEqual(walked[:len(jumped)], jumped)
        self.assertEqual([e.get("tag") for e in walked[len(jumped):] if e.get("kind") != "day"], ["counter_lapsed"])
        self.assertEqual(record_of(stepped, facts)["status"], record_of(save, facts)["status"])
        self.assertEqual(record_of(stepped, facts)["counters"], {})
        self.assertTrue(record_of(save, facts)["counters"])

    def test_a_past_answer_date_is_never_shown(self):
        save, facts = self.waiting_on_a_counter()
        record = record_of(save, facts)
        talks = ct.public_talks(record, facts, self.JUMP, save)   # read before the update has run
        self.assertGreaterEqual(talks["waiting"]["untilDate"], self.JUMP)
        self.assertFalse([c for c in talks["calendar"] if "answer" in c["label"]], talks["calendar"])
        self.assertFalse([c for c in talks["calendar"] if c["at"] < 0 or c["at"] > 100], talks["calendar"])

    def test_the_strip_gives_his_window_most_of_its_width(self):
        save, facts = self.waiting_on_a_counter()
        talks = ct.public_talks(record_of(save, facts), facts, self.START, save)
        closes = next(c for c in talks["calendar"] if "window closes" in c["label"])
        self.assertAlmostEqual(closes["at"], ct.WINDOW_SHARE, places=1)
        answer_at = next(c for c in talks["calendar"] if "answer" in c["label"])["at"]
        self.assertGreater(answer_at, 0)
        self.assertLess(answer_at, closes["at"])


class RosterStatusTests(unittest.TestCase):
    """Home's roster rows (pass 4): where talks with each of your players stand, from the stored talks only."""

    def status(self, record, today="2026-11-02"):
        save = {"contract_talks": {"talks": {"team_phi|p": {"season": 2026, **record}}}}
        return ct.roster_status(save, "team_phi", "p", today)

    def test_under_way_closed_and_none(self):
        self.assertIsNone(ct.roster_status({}, "team_phi", "p", "2026-11-02"))
        self.assertEqual(self.status({"status": "open"})["state"], "talks")
        self.assertEqual(self.status({"status": "waiting"})["state"], "talks")
        hold = self.status({"status": "on-hold", "hold": {"until": "2027-01-15"}})
        self.assertEqual((hold["state"], hold["word"]), ("closed", "On hold"))
        self.assertIn("Jan 15", hold["title"])
        self.assertIsNone(self.status({"status": "on-hold", "hold": {"until": "2026-10-30"}}), "a hold that has run out")
        self.assertIsNone(self.status({"status": "on-hold", "hold": {"until": "2026-11-02"}}), "he talks again on the date")
        paused = self.status({"status": "on-hold", "hold": {"until": "2026-11-02", "reason": "stepped_away"}})
        self.assertEqual(paused["state"], "paused", "you stepped away: no word, a note in the hover")
        self.assertNotIn("word", paused)
        over = self.status({"status": "over", "ending": "tests_market"})
        self.assertEqual((over["state"], over["word"]), ("closed", "Talks over"))
        self.assertIn("testing the market", over["title"])
        waits = self.status({"status": "before", "waits_for_free_agency": True})
        self.assertEqual(waits["word"], "Won't extend")
        self.assertIsNone(self.status({"status": "before"}))
        self.assertIsNone(self.status({"status": "signed"}))
        self.assertIsNone(self.status({"status": "over", "season": 2025}), "last season's talks do not count")


class RealSaveTests(unittest.TestCase):
    """A Philadelphia save, preseason 2026: talks with Jabari Walker through the app actions."""

    PLAYER = "player_phi-jabari-walker"

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.save_dir = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        created = aa.dispatch_app_action("create_save", {"team": "PHI", "name": "talks", "seed": 7}, root=ROOT,
                                         save_dir=cls.save_dir, canonical=cls.canonical)
        cls.template = Path(created["save_path"])
        room = aa.dispatch_app_action("extension_room", {"save_path": str(cls.template), "team": "PHI"},
                                      root=ROOT, save_dir=cls.save_dir, canonical=cls.canonical)
        by_id = {c["player_id"]: c for c in room["candidates"]}
        if not by_id.get(cls.PLAYER, {}).get("eligible"):
            raise unittest.SkipTest("Jabari Walker is not extension eligible in the current data")
        cls.ineligible = next(c["player_id"] for c in room["candidates"] if not c["eligible"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def copy(self, name: str) -> Path:
        path = self.save_dir / f"{name}.json"
        shutil.copy(self.template, path)
        return path

    def call(self, path: Path, action: str, payload: dict) -> dict:
        return aa.dispatch_app_action(action, {"save_path": str(path), **payload}, root=ROOT, save_dir=self.save_dir,
                                      canonical=self.canonical)

    def test_room_is_read_only_and_public(self):
        path = self.copy("room")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        room = self.call(path, "contract_talks_room", {"player_id": self.PLAYER})
        self.assertEqual(room["status"], "ok")
        self.assertEqual(room["talks"]["status"], "before")
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), digest)
        # The old tab's analysis and cap data ride along, without the old price rule's fields.
        candidate = room["panels"]["candidate"]
        self.assertIn("analysis", candidate)
        self.assertTrue(candidate["cap_table"])
        for field in ("flexibility", "ask_share", "accept_line_millions", "accept_offer_millions", "security_premium_pct"):
            self.assertNotIn(field, candidate)
        blocked = self.call(path, "contract_talks_room", {"player_id": self.ineligible})
        self.assertEqual(blocked["status"], "blocked")
        self.assertTrue(blocked["eligibility_reason"])

    def test_open_ask_offer_answer_take_the_counter(self):
        path = self.copy("flow")
        opened = self.call(path, "contract_talks_act", {"player_id": self.PLAYER, "move": "open", "stance": "ask"})
        self.assertEqual(opened["status"], "ok")
        talks = opened["talks"]
        self.assertIsNotNone(talks["ask"])
        years = talks["ask"]["years"]
        save = load_save(path)
        record = save["contract_talks"]["talks"][talks["id"]]
        low = record["ranges"][str(years)][0]
        n = record["hidden"]["numbers"][str(years)]
        aav = max(ct.round_up(low), ct.round_down((low + n) / 2))
        sent = self.call(path, "contract_talks_act", {"player_id": self.PLAYER, "move": "offer",
                                                      "terms": {"aav_millions": aav, "years": years, "salary_path": "flat", "option": "none"}})
        self.assertEqual(sent["status"], "ok")
        if sent["talks"]["status"] == "waiting":
            save = load_save(path)
            due = save["contract_talks"]["talks"][talks["id"]]["pending"]["due"]
            day = save["state"]["current_date"]
            while day < due:
                day = ct._plus(day, 1)
                ct.daily_update(self.canonical, save, day)
            save["state"]["current_date"] = due
            write_save(path, save)
        room = self.call(path, "contract_talks_room", {"player_id": self.PLAYER})
        counter = room["talks"]["counter"]
        self.assertIsNotNone(counter, room["talks"]["thread"])
        self.assertIn("accept_counter", room["talks"]["moves"])
        # Home's roster row says talks are under way (pass 4: the depth chart's dot).
        dash = aa.team_dashboard(ROOT, self.canonical, path, "PHI")
        row = next(r for r in dash["rotation"] if r["id"] == self.PLAYER)
        self.assertEqual(row["talks"]["state"], "talks")
        # The whole signing is one save write (pass 4: it was four, most of a ten-second answer).
        import nba_gm_data.save as save_module
        from unittest import mock
        writes = []
        real_write = save_module.write_save

        def counting(*args, **kwargs):
            writes.append(args[0])
            return real_write(*args, **kwargs)

        with mock.patch.object(aa, "write_save", counting), mock.patch.object(save_module, "write_save", counting):
            signed = self.call(path, "contract_talks_act", {"player_id": self.PLAYER, "move": "accept_counter"})
        self.assertEqual(signed["status"], "signed", signed.get("reason"))
        self.assertEqual(signed["talks"]["status"], "signed")
        self.assertEqual(len(writes), 1, "one save write for the signing")
        self.assertFalse(load_save(path).get("pending_contract_negotiations"), "the agreement was applied, not left pending")
        # No team dashboard in the answer (pass 4): the page refreshes Home right after a signing.
        self.assertNotIn("dashboard", signed)
        contract = load_save(path)["contract_overrides"][self.PLAYER]
        start = signed["offer"]["start_season"]
        added = [r for r in contract["seasons"] if r.get("season") >= start]
        self.assertEqual(len(added), counter["years"])
        self.assertTrue(all(abs(float(r["salary"]) - counter["aav"] * 1e6) < 1 for r in added))

    def test_an_offer_at_the_top_signs_even_when_answered_days_later(self):
        path = self.copy("later")
        room = self.call(path, "contract_talks_room", {"player_id": self.PLAYER})["talks"]
        years, top = room["range"]["years"], room["range"]["high"]
        sent = self.call(path, "contract_talks_act", {"player_id": self.PLAYER, "move": "offer",
                                                      "terms": {"aav_millions": top, "years": years}})
        self.assertIn(sent["status"], {"ok", "signed"}, sent.get("reason"))
        if sent["status"] == "ok":
            self.assertEqual(sent["talks"]["status"], "waiting")
            save = load_save(path)
            due = save["contract_talks"]["talks"][sent["talks"]["id"]]["pending"]["due"]
            day = save["state"]["current_date"]
            while day < due:
                day = ct._plus(day, 1)
                ct.daily_update(self.canonical, save, day)       # the day advance's hook
            save["state"]["current_date"] = due
            write_save(path, save)
        save = load_save(path)
        added = [r for r in save["contract_overrides"][self.PLAYER]["seasons"] if r.get("season") >= "2027-28"]
        self.assertEqual(len(added), years)
        self.assertTrue(all(abs(float(r["salary"]) - top * 1e6) < 1 for r in added))
        record = save["contract_talks"]["talks"][room["id"]]
        self.assertEqual(record["status"], "signed")
        self.assertEqual(save["pending_contract_negotiations"], [])

    def test_an_agreed_extension_is_the_same_contract_as_the_old_action(self):
        talks_path, old_path = self.copy("same_a"), self.copy("same_b")
        room = self.call(talks_path, "contract_talks_room", {"player_id": self.PLAYER})["talks"]
        years = room["range"]["years"]
        top = room["range"]["high"]
        terms = {"aav_millions": top, "years": years, "salary_path": "rising", "option": "none"}
        signed = self.call(talks_path, "contract_talks_act", {"player_id": self.PLAYER, "move": "final_offer", "terms": terms})
        self.assertEqual(signed["status"], "signed", signed.get("reason"))
        old = self.call(old_path, "submit_extension_offer", {"player_id": self.PLAYER, "aav_millions": top, "years": years,
                                                              "salary_path": "rising", "option": "none", "guaranteed": True})
        self.assertEqual(old["status"], "applied", old.get("reason"))
        a, b = load_save(talks_path), load_save(old_path)
        self.assertEqual(a["contract_overrides"][self.PLAYER], b["contract_overrides"][self.PLAYER])
        logs = lambda s: [l for l in s["transaction_logs"] if (l.get("assets") or {}).get("player_id") == self.PLAYER and l.get("transaction_type") == "extension"]
        self.assertEqual(logs(a), logs(b))

    def test_no_trade_promise_warns_and_applying_the_trade_breaks_it(self):
        from nba_gm_data import transactions as tx
        from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, queue_user_trade_offers
        path = self.copy("no_trade")
        room = self.call(path, "contract_talks_room", {"player_id": self.PLAYER})["talks"]
        years = room["range"]["years"]
        signed = self.call(path, "contract_talks_act", {"player_id": self.PLAYER, "move": "final_offer",
                                                        "terms": {"aav_millions": room["range"]["high"], "years": years,
                                                                  "promises": {"no_trade": True, "minutes": None}}})
        self.assertEqual(signed["status"], "signed", signed.get("reason"))
        marks = self.call(path, "contract_promises", {})
        self.assertEqual(marks["promises"][self.PLAYER]["no_trade_until"], "2027-06-30")
        save = ensure_league_save_defaults(load_save(path), self.canonical)
        active = canonical_with_save(self.canonical, save)
        phi = next(t["id"] for t in active["teams"] if t["abbrev"] == "PHI")
        bos = next(t["id"] for t in active["teams"] if t["abbrev"] == "BOS")
        salary = lambda pid: float(next((r.get("salary") or 0) for c in active["contracts"] if c["player_id"] == pid
                                        for r in c.get("seasons") or [] if r.get("season") == "2026-27") or 0)
        mine = salary(self.PLAYER)
        other = min((p["id"] for p in active["players"] if p["team_id"] == bos and salary(p["id"]) > 0),
                    key=lambda pid: (abs(salary(pid) - mine), pid))
        proposal = {"id": "test_promise_trade", "from_team_id": phi, "to_team_id": bos, "date": save["state"]["current_date"],
                    "from_assets": [{"kind": "player", "id": self.PLAYER}], "to_assets": [{"kind": "player", "id": other}]}
        legality = tx.trade_legality(active, proposal, tx.default_transaction_model_config())
        self.assertFalse(any("promise" in i for i in legality["issues"]), legality["issues"])
        evaluated = self.call(path, "evaluate_trade", {"from_team": "PHI", "to_team": "BOS",
                                                       "from_assets": [{"kind": "player", "id": self.PLAYER}],
                                                       "to_assets": [{"kind": "player", "id": other}]})
        self.assertEqual([w["player_id"] for w in evaluated["promise_warnings"]], [self.PLAYER])
        self.assertEqual(evaluated["promise_warnings"][0]["text"],
                         "You promised Jabari Walker you would not trade him this season. Trading him breaks that promise.")
        # An AI offer that includes him is queued as normal, with the warning.
        save = ensure_league_save_defaults(load_save(path), self.canonical)
        queue_user_trade_offers(save, [{"id": "ai_offer_1", "proposal": {**proposal, "id": "ai_offer_1",
                                        "from_team_id": bos, "to_team_id": phi, "from_assets": proposal["to_assets"],
                                        "to_assets": proposal["from_assets"]}}], save["state"]["current_date"])
        queued = next(o for o in save["user_trade_offers"] if (o.get("proposal") or {}).get("id") == "ai_offer_1")
        self.assertEqual([w["player_id"] for w in queued["promise_warnings"]], [self.PLAYER])
        # Applying the trade breaks the promise, once, through the one place trades are applied.
        save.setdefault("pending_trade_proposals", []).append(
            {"proposal": proposal, "legality": {"status": "legal", "issues": []}, "accepted_by_all": True})
        team_before = float((save.get("team_morale") or {}).get(phi, {}).get("overall", 58.0))
        result = tx.apply_trade_to_state(save, "test_promise_trade", date=save["state"]["current_date"], canonical=self.canonical)
        self.assertEqual(result["status"], "applied", result)
        self.assertEqual([b["player_id"] for b in result["promises_broken"]], [self.PLAYER])
        self.assertAlmostEqual(save["team_morale"][phi]["overall"], max(0.0, team_before + ct.PROMISE_BREAK_TEAM_MORALE), places=2)
        agency = ct.agency_for(self.PLAYER)["id"]
        self.assertTrue(ct.relationship_broken(save, phi, agency, save["state"]["current_date"]))
        self.assertTrue(any("after promising not to" in n["headline"] for n in save["news_items"]))

    def test_daily_update_with_no_talks_is_quick(self):
        save = load_save(self.template)
        start = time.perf_counter()
        for _ in range(1000):
            ct.daily_update(self.canonical, save, "2026-10-21")
        per_call = (time.perf_counter() - start) / 1000
        print(f"\ndaily_update on a real save with no talks: {per_call * 1e6:.2f} microseconds a call")
        self.assertLess(per_call, 0.0005)


if __name__ == "__main__":
    unittest.main()
