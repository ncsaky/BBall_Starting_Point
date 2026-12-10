"""Contract talks with free agents (CONTRACT-TALKS 2.14): the June re-signing window and the open market.

Rule tests run on made-up players and bare saves. The integration tests run on a copy of the workbench's Boston save
in the June window (output/ui-workbench/pages_saves/pages_newleague.json with its history file); they are skipped
when that save is not on this machine.
"""
from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import contract_talks as ct
from nba_gm_data import contract_talks_fa as fa
from nba_gm_data import play
from nba_gm_data.contract_terms import factor_table
from nba_gm_data.save import load_save, write_save

from test_contract_talks import make_facts

ROOT = Path(__file__).resolve().parents[1]
WORKBENCH = ROOT.parents[2] / "output/ui-workbench/pages_saves" if (ROOT.parents[2] / "output").exists() else ROOT / "output/ui-workbench/pages_saves"
SAVE_NAME = "pages_newleague.json"
HISTORY_NAME = "pages_newleague.history.sqlite3"
JUNE = "2027-06-24"
MARKET = "2027-07-01"
RISING = factor_table(0.05, "rising")


def fa_facts(i: int = 0, kind: str = "free_agent", numbers: dict | None = None, **over) -> dict:
    facts = make_facts(i, kind=kind, current_pay=0.0, factors=RISING, deadline="2027-06-29" if kind == "re_signing" else None,
                       calendar_end="2027-07-04", range_width=ct.OUTSIDE_RANGE_WIDTH, cba_years=4, safe_years=4,
                       retire_years=5, market_day=2, market_day_count=5, rival_team_ids=[])
    facts["max_aav_by_path"] = {p: {str(y): 80.0 for y in range(1, 5)} for p in ("rising", "flat", "declining")}
    facts["display"]["rivals"] = []
    if kind == "free_agent":
        ask = facts["ask"]
        facts["market_numbers"] = numbers if numbers is not None else {str(y): round(ask * (1.05 - 0.02 * y), 1) for y in range(1, 6)}
        facts["not_today_reason"] = "It is too early: he is waiting for more offers, and his price comes down each day."
    facts.update(over)
    return facts


def bare(today: str = MARKET) -> dict:
    return {"meta": {"seed": 7, "season": "2026-27", "user_team_id": "team_u"}, "state": {"current_date": today, "phase": "free_agency"},
            "player_morale": {}, "health_states": [], "league_events": [], "news_items": [], "free_agent_player_ids": [],
            "free_agent_offers": [], "free_agency_state": {"season": "2026-27", "status": "active", "day": 2, "day_count": 5}}


def terms(aav: float, years: int, **promises) -> dict:
    return {"aav_millions": round(aav, 1), "years": years, "salary_path": "rising", "option": "none",
            "promises": {"minutes": promises.get("minutes"), "no_trade": bool(promises.get("no_trade"))}}


def rec(save: dict, facts: dict) -> dict:
    return save["contract_talks"]["talks"][ct.talks_key(facts["team_id"], facts["player_id"])]


class KindTests(unittest.TestCase):
    def test_who_gets_talks(self):
        save = bare()
        save["state"]["phase"] = "re_signing"
        save["re_signing_rights"] = [{"team_id": "team_u", "player_id": "own", "status": "exclusive_review_window", "season": "2026-27"}]
        save["free_agent_player_ids"] = ["own", "other"]
        self.assertEqual(fa.talks_kind(save, "own"), ("re_signing", None))
        kind, reason = fa.talks_kind(save, "other")
        self.assertIsNone(kind)
        self.assertIn("June 30", reason)
        save["state"]["phase"] = "free_agency"
        save["re_signing_rights"][0]["status"] = "entered_open_market"
        self.assertEqual(fa.talks_kind(save, "own"), ("free_agent", None))
        self.assertEqual(fa.talks_kind(save, "rostered"), ("extension", None))
        with patch.object(fa, "_restricted_holder", return_value="team_x"):
            kind, reason = fa.talks_kind(save, "other")
        self.assertIsNone(kind)
        self.assertIn("offer sheet", reason)
        save["free_agency_state"]["status"] = "completed"
        kind, reason = fa.talks_kind(save, "other")
        self.assertIsNone(kind)
        self.assertIn("market days", reason)


class JuneTests(unittest.TestCase):
    def test_his_number_has_no_pay_cut_bar_and_the_top_signs_at_once(self):
        for i in range(40):
            facts = fa_facts(i, kind="re_signing")
            record = ct.new_record(facts, JUNE, 1)
            self.assertFalse(ct.waits_for_free_agency(facts))   # STAR-FA-PRICES: no pay-cut bar exists any more
            for years in map(int, record["ranges"]):
                expected = max(facts["ask"] * ct.pull_share(facts["pull_score"]) * (1 + ct.leverage_pct(facts["leverage"]))
                               * ct.length_factor(facts, years), ct.MINIMUM_AAV)
                self.assertAlmostEqual(record["hidden"]["numbers"][str(years)], expected, places=9)
            years = facts["preferred_years"]
            save = bare(JUNE)
            top = ct.public_range(record, years)[1]
            result = ct.act(save, facts, "offer", {"terms": terms(top, years)}, JUNE)
            self.assertIsNotNone(result["sign"], i)

    def test_the_window_closing_sends_him_to_the_market_and_a_lowball_carries_over(self):
        facts = fa_facts(3, kind="re_signing")
        save = bare(JUNE)
        ct.act(save, facts, "open", {"stance": "offer"}, JUNE)
        years = facts["preferred_years"]
        low = rec(save, facts)["ranges"][str(years)][0]
        ct.act(save, facts, "offer", {"terms": terms(low * 0.8, years)}, JUNE)
        self.assertEqual(rec(save, facts)["status"], "open", "June answers come at once")
        morale_before = deepcopy(save["player_morale"])
        ct.window_closed(save, "team_u", JUNE)
        record = rec(save, facts)
        self.assertEqual((record["status"], record["ending"]), ("over", "tests_market"))
        self.assertEqual(save["player_morale"], morale_before, "testing the market is not a morale penalty by itself")
        self.assertEqual(ct.june_carry(save, "team_u", facts["player_id"]), ct.JUNE_LOWBALL_CARRY)
        market = fa_facts(3, kind="free_agent")
        cold = ct.new_record({**market, "patience_carry": ct.june_carry(save, "team_u", facts["player_id"])}, MARKET, 1)
        warm = ct.new_record(market, MARKET, 1)
        self.assertLess(cold["hidden"]["patience"], warm["hidden"]["patience"])
        self.assertIsNone(ct.current_record(save, "team_u", facts["player_id"], MARKET, "free_agent"),
                          "market talks are new talks")
        with self.assertRaises(ct.TalksError):
            ct.act(save, facts, "offer", {"terms": terms(30, years)}, JUNE)

    def test_his_deadline_passing_in_a_daily_update_also_sends_him_to_the_market(self):
        facts = fa_facts(4, kind="re_signing")
        save = bare(JUNE)
        ct.act(save, facts, "open", {"stance": "ask"}, JUNE)
        ct.daily_update(None, save, "2027-06-30")
        self.assertEqual(rec(save, facts)["ending"], "tests_market")


class MarketTests(unittest.TestCase):
    def market_player(self, minutes: float = 26.0) -> dict:
        return {"id": "fa_p", "name": "Market Player", "age": 27, "position": "SF", "minutes_projection": minutes, "team_id": None}

    def test_the_range_contains_the_market_floor_for_every_length(self):
        player = self.market_player()
        for day in (1, 2, 3, 4, 5):
            for rival in (None, {"team_id": "team_b", "interest": 70.0, "aav_millions": 15.0, "years": 3, "value_millions": 15.0}):
                market_terms = {"mode": "market", "day": day, "ask_millions": 14.0, "preferred_years": 3,
                                "bar": float(play.free_agency_accept_threshold(player, day)), "salary_bounds_millions": None,
                                "best_rival": rival}
                numbers = {str(y): play.user_offer_floor(player, y, True, market_terms, 62.0) for y in range(1, 6)}
                for i in range(12):
                    facts = fa_facts(i, numbers=numbers, ask=14.0)
                    record = ct.new_record(facts, MARKET, 1)
                    for years, value in numbers.items():
                        if years in record["closed"]:
                            continue
                        if value is None:
                            self.assertIn(years, record["not_today"])
                            continue
                        low, high = ct.public_range(record, int(years))
                        self.assertLessEqual(low, value)
                        self.assertGreaterEqual(high, value)

    def test_a_short_offer_gets_a_counter_good_for_today_only(self):
        facts = fa_facts(5)
        save = bare()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, MARKET)
        record = rec(save, facts)
        n, low = record["hidden"]["numbers"][str(years)], record["ranges"][str(years)][0]
        ct.act(save, facts, "offer", {"terms": terms(max(ct.round_up(low), ct.round_down((low + n) / 2)), years)}, MARKET)
        record = rec(save, facts)
        counter = ct.standing_counter(record, years, MARKET)
        self.assertIsNotNone(counter)
        self.assertEqual(counter["until"], MARKET)
        fa.refresh_market(record, facts, "2027-07-02")
        self.assertIsNone(ct.standing_counter(record, years, "2027-07-02"))
        self.assertNotIn(str(years), record["counters"])

    def test_not_today_decides_nothing(self):
        facts = fa_facts(6, numbers={str(y): None for y in range(1, 6)})
        save = bare()
        ct.act(save, facts, "open", {"stance": "offer"}, MARKET)
        before = rec(save, facts)["hidden"]["patience"]
        result = ct.act(save, facts, "offer", {"terms": terms(20, 3)}, MARKET)
        self.assertIsNone(result["sign"])
        record = rec(save, facts)
        self.assertEqual(record["hidden"]["patience"], before)
        self.assertEqual(record["thread"][-1]["tag"], "not_today")
        talks = ct.public_talks(record, facts, MARKET)
        self.assertTrue(talks["notToday"])
        self.assertEqual({r["state"] for r in talks["brief"]["byYears"]}, {"not_today", "no"})

    def test_promises_raise_what_an_offer_is_worth(self):
        facts = fa_facts(7, coach_minutes=20.0)
        plain = ct.offer_worth(facts, ct.normalize_terms(terms(10, 3), "rising"))
        promised = ct.offer_worth(facts, ct.normalize_terms(terms(10, 3, minutes=28, no_trade=True), "rising"))
        self.assertGreater(promised, plain)

    def test_rivals_are_listed_without_salaries(self):
        save = bare()
        save["free_agent_offers"] = [
            {"id": "a", "player_id": "p", "team_id": "team_mia", "status": "active", "aav_millions": 22.0, "interest_score": 90.0, "season": "2026-27"},
            {"id": "b", "player_id": "p", "team_id": "team_chi", "status": "active", "aav_millions": 18.0, "interest_score": 60.0, "season": "2026-27"},
            {"id": "c", "player_id": "p", "team_id": "team_u", "status": "active", "aav_millions": 18.0, "interest_score": 70.0, "season": "2026-27"}]
        rows = fa.rival_rows(save, "p", "team_u", {"team_mia": {"abbrev": "MIA"}, "team_chi": {"abbrev": "CHI"}}, 80.0)
        self.assertEqual(rows, [{"team": "MIA", "interest": 3}, {"team": "CHI", "interest": 1}])
        self.assertEqual(fa._team_place({"name": "Miami Heat"}), "Miami")
        self.assertEqual(fa._team_place({"name": "Portland Trail Blazers"}), "Portland")
        self.assertEqual(fa._team_place({"name": "Los Angeles Lakers"}), "Los Angeles Lakers")

    def test_patience_done_ends_talks_for_the_summer_and_the_reopening_rows(self):
        facts = fa_facts(8)
        save = bare()
        years = facts["preferred_years"]
        ct.act(save, facts, "open", {"stance": "offer"}, MARKET)
        for _ in range(10):
            record = rec(save, facts)
            if record["status"] != "open":
                break
            ct.act(save, facts, "offer", {"terms": terms(max(1.8, record["ranges"][str(years)][0] * 0.8), years)}, MARKET)
        record = rec(save, facts)
        self.assertEqual((record["status"], record["ending"]), ("over", "over"))
        rows = ct.public_talks(record, facts, MARKET, save)["comeBack"]
        self.assertEqual([r["label"] for r in rows], ["A clear overpay", "His market dries up"])
        # His market dries up (no rival bids, his ask down a tenth): he calls.
        save["free_agent_player_ids"] = [facts["player_id"]]
        light = {"numbers": {str(y): facts["ask"] * 0.85 for y in range(1, 6)}, "reason": None,
                 "terms": {"ask_millions": facts["ask"] * 0.85, "bar": 60.0}, "contexts": {}}
        context = {"active": {"players": [{"id": facts["player_id"]}], "teams": [{"id": "team_u", "abbrev": "USR"}]}}
        with patch.object(fa, "market_numbers", return_value=light):
            fa.market_day(None, save, record, "2027-07-02", context)
        self.assertEqual(record["status"], "open")
        self.assertEqual(record["thread"][-1]["tag"], "he_called")


class StandingBidTests(unittest.TestCase):
    def setup(self, status: str, winner: str | None = None, in_pool: bool = False) -> tuple[dict, dict, dict]:
        facts = fa_facts(9)
        save = bare()
        ct.act(save, facts, "open", {"stance": "offer"}, MARKET)
        record = rec(save, facts)
        t = ct.normalize_terms(terms(12.0, 3), "rising")
        record["bid"] = {"id": "bid_u", "terms": t, "worth": 12.0, "date": MARKET}
        offers = [{"id": "bid_u", "player_id": facts["player_id"], "team_id": "team_u", "source": "user", "status": status}]
        if winner:
            offers.append({"id": "bid_w", "player_id": facts["player_id"], "team_id": winner, "source": "ai", "status": "accepted"})
        save["free_agent_offers"] = offers
        save["free_agent_player_ids"] = [facts["player_id"]] if in_pool else []
        if status == "accepted":
            save["contract_overrides"] = {facts["player_id"]: {"start_season": "2027-28", "seasons": [
                {"season": f"{2027 + k}-{str(2028 + k)[-2:]}", "salary": 12e6 * (1.05 ** k)} for k in range(3)]}}
        return facts, save, record

    def test_won_overnight_signs_him_with_the_promises(self):
        facts, save, record = self.setup("accepted")
        record["bid"]["terms"]["promises"] = {"minutes": 26, "no_trade": True}
        fa.market_day({"teams": []}, save, record, "2027-07-02", {})
        self.assertEqual(record["status"], "signed")
        self.assertIn(record["ending"], {"happy", "grudging"})
        self.assertEqual({p["kind"] for p in save["contract_talks"]["promises"]}, {"minutes", "no_trade"})

    def test_lost_to_a_rival_ends_as_signed_elsewhere(self):
        facts, save, record = self.setup("rejected_player_chose_other_offer", winner="team_mia")
        fa.market_day({"teams": [{"id": "team_mia", "abbrev": "MIA", "name": "Miami Heat"}]}, save, record, "2027-07-02", {})
        self.assertEqual((record["status"], record["ending"]), ("over", "signed_elsewhere"))
        self.assertEqual(record["thread"][-1]["text"], "He signed with Miami.")
        talks = ct.public_talks(record, facts, "2027-07-02", save)
        self.assertEqual(talks["headline"]["text"], "He signed with Miami")
        self.assertEqual(talks["moves"], [])

    def test_still_standing_stays_for_the_next_day(self):
        facts, save, record = self.setup("active", in_pool=True)
        light = {"numbers": {str(y): 13.0 for y in range(1, 6)}, "reason": None, "terms": {"ask_millions": facts["ask"], "bar": 70.0}, "contexts": {}}
        context = {"active": {"players": [{"id": facts["player_id"]}], "teams": [{"id": "team_u", "abbrev": "USR"}]}}
        with patch.object(fa, "market_numbers", return_value=light):
            fa.market_day({"teams": []}, save, record, "2027-07-02", context)
        self.assertEqual(record["status"], "open")
        self.assertIsNotNone(record["bid"])
        self.assertEqual(ct.public_talks(record, facts, "2027-07-02", save)["standingBid"]["aav"], 12.0)

    def test_withdraw_releases_the_bid(self):
        facts, save, record = self.setup("active", in_pool=True)
        save["free_agent_offers"][0]["payment"] = {"route": "cap_room", "amount": 12e6}
        self.assertTrue(fa.withdraw_bid(save, record, MARKET)["ok"])
        self.assertEqual(save["free_agent_offers"][0]["status"], "withdrawn_by_user")
        self.assertNotIn("payment", save["free_agent_offers"][0])
        self.assertIsNone(record["bid"])

    def test_the_first_wave_ending_closes_market_talks(self):
        facts, save, record = self.setup("active", in_pool=True)
        save["free_agency_state"]["status"] = "completed"
        fa.market_day({"teams": []}, save, record, "2027-07-05", {})
        self.assertEqual((record["status"], record["ending"]), ("over", "market_closed"))
        self.assertEqual(save["free_agent_offers"][0]["status"], "withdrawn_market_closed")


class WaitForHisCallTests(unittest.TestCase):
    def test_on_the_market_he_calls_when_his_market_dries_up(self):
        facts = fa_facts(12)
        save = bare()
        save["free_agent_player_ids"] = [facts["player_id"]]
        ct.act(save, facts, "open", {"stance": "wait"}, MARKET)
        record = rec(save, facts)
        context = {"active": {"players": [{"id": facts["player_id"]}], "teams": [{"id": "team_u", "abbrev": "USR"}]}}
        same = {"numbers": facts["market_numbers"], "reason": None, "terms": {"ask_millions": facts["ask"], "bar": 70.0}, "contexts": {}}
        with patch.object(fa, "market_numbers", return_value=same):
            fa.market_day(None, save, record, "2027-07-02", context)
        self.assertIsNone(record.get("counter_years"), "his ask has not fallen: no call yet")
        lower = {**same, "numbers": {k: v * 0.85 for k, v in facts["market_numbers"].items()},
                 "terms": {"ask_millions": facts["ask"] * 0.85, "bar": 60.0}}
        with patch.object(fa, "market_numbers", return_value=lower):
            fa.market_day(None, save, record, "2027-07-03", context)
        self.assertEqual(record["thread"][-1]["tag"], "his_call")
        counter = ct.standing_counter(record, int(record["counter_years"]), "2027-07-03")
        self.assertEqual(counter["until"], "2027-07-03")


class DeterminismTests(unittest.TestCase):
    def test_same_moves_give_the_same_talks(self):
        def run():
            facts = fa_facts(11)
            save = bare()
            years = facts["preferred_years"]
            ct.act(save, facts, "open", {"stance": "ask"}, MARKET)
            record = rec(save, facts)
            ct.act(save, facts, "offer", {"terms": terms(record["ranges"][str(years)][0] + 0.2, years)}, MARKET)
            return ct.public_talks(rec(save, facts), facts, MARKET, save), rec(save, facts)
        self.assertEqual(run(), run())


HIDDEN_KEYS = {"hidden", "patience", "patience_start", "numbers", "worth", "facts_view", "answer"}
EXACT_PRICE_KEYS = set(aa.FREE_AGENT_PRICE_FIELDS) | {"interest_score", "at_price", "bar"}


def keys_of(value):
    if isinstance(value, dict):
        for k, v in value.items():
            yield k
            yield from keys_of(v)
    elif isinstance(value, list):
        for v in value:
            yield from keys_of(v)


@unittest.skipUnless((WORKBENCH / SAVE_NAME).exists() and (WORKBENCH / HISTORY_NAME).exists(), "the workbench Boston save is not here")
class BostonSaveTests(unittest.TestCase):
    """A copy of the Boston save on June 24, 2027 (re-signing window), and one with the market opened from it."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.base = Path(cls.tmp.name)
        cls.canonical = aa.load_app_canonical(ROOT)
        cls.june = cls.base / "june"
        cls.june.mkdir()
        for name in (SAVE_NAME, HISTORY_NAME):
            shutil.copy2(WORKBENCH / name, cls.june / name)
        cls.market = cls.copy_dir(cls.june, "market")
        result = cls.call_in(cls.market, "advance_re_signing", {})
        assert result["status"] == "open_market", result

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def copy_dir(cls, src: Path, name: str) -> Path:
        dest = cls.base / name
        if dest.exists():
            shutil.rmtree(dest)
        dest.mkdir()
        for file in (SAVE_NAME, HISTORY_NAME):      # the same names: a renamed copy loses its history link
            shutil.copy2(src / file, dest / file)
        return dest

    @classmethod
    def call_in(cls, folder: Path, action: str, payload: dict) -> dict:
        return aa.dispatch_app_action(action, {"save_path": str(folder / SAVE_NAME), **payload}, root=ROOT,
                                      save_dir=folder, canonical=cls.canonical)

    def test_june_kinds_and_fallbacks(self):
        room = self.call_in(self.june, "contract_talks_room", {"player_id": "player_bos-luka-garza"})
        self.assertEqual((room["status"], room["kind"], room["talks"]["kindLabel"]), ("ok", "re_signing", "Re-signing"))
        outside = self.call_in(self.june, "contract_talks_room", {"player_id": "player_nyk-josh-hart"})
        self.assertEqual(outside["status"], "blocked")
        self.assertTrue(outside["use_signing_page"])
        save = load_save(self.june / SAVE_NAME)
        cheap = next(pid for pid in save["free_agent_player_ids"]
                     if fa.talks_kind({**save, "state": {**save["state"], "phase": "free_agency"},
                                       "free_agency_state": {**save["free_agency_state"], "status": "active"}}, pid)[0] == "free_agent"
                     and float((save["free_agency_state"].get("player_asks_millions") or {}).get(pid) or 99) <= 3.0)
        market_cheap = self.call_in(self.market, "contract_talks_room", {"player_id": cheap})
        self.assertEqual(market_cheap["status"], "blocked")
        self.assertTrue(market_cheap["use_signing_page"])
        self.assertIn("minimum", market_cheap["eligibility_reason"])

    def test_room_and_panels_hide_the_exact_prices(self):
        before = (self.market / SAVE_NAME).read_bytes()
        for folder, pid in ((self.june, "player_bos-luka-garza"), (self.market, "player_nyk-josh-hart"), (self.market, "player_bos-hayden-gray")):
            room = self.call_in(folder, "contract_talks_room", {"player_id": pid})
            self.assertEqual(room["status"], "ok", room)
            self.assertFalse(set(keys_of(room["talks"])) & HIDDEN_KEYS)
            self.assertFalse(set(keys_of(room["panels"])) & EXACT_PRICE_KEYS, set(keys_of(room["panels"])) & EXACT_PRICE_KEYS)
            for rival in room["talks"]["rivals"]:
                self.assertEqual(set(rival), {"team", "interest"})
            self.assertIn("routes", room["payment"]["quote"])
            quote = self.call_in(folder, "contract_talks_quote", {"player_id": pid, "terms": {"aav_millions": 5.0, "years": 2}})
            self.assertIn("schedule", quote["quote"])
            self.assertNotIn("accepts", json.dumps(quote))
        self.assertEqual((self.market / SAVE_NAME).read_bytes(), before, "the room and the quote never write")

    def test_june_top_of_range_signs_and_matches_the_old_action(self):
        talks_dir, old_dir = self.copy_dir(self.june, "june_a"), self.copy_dir(self.june, "june_b")
        pid = "player_bos-luka-garza"
        room = self.call_in(talks_dir, "contract_talks_room", {"player_id": pid})["talks"]
        years, top = room["range"]["years"], room["range"]["high"]
        signed = self.call_in(talks_dir, "contract_talks_act", {"player_id": pid, "move": "final_offer",
                                                                "terms": {"aav_millions": top, "years": years, "salary_path": "rising"}})
        self.assertEqual(signed["status"], "signed", signed.get("reason"))
        old = self.call_in(old_dir, "submit_free_agent_offer", {"player_id": pid, "aav_millions": top, "years": years,
                                                                "salary_path": "rising", "auto_apply": True})
        self.assertEqual((old.get("apply_result") or {}).get("status"), "applied", old)
        a, b = load_save(talks_dir / SAVE_NAME), load_save(old_dir / SAVE_NAME)
        self.assertEqual(a["contract_overrides"][pid], b["contract_overrides"][pid])
        logs = lambda s: [l for l in s["transaction_logs"] if (l.get("assets") or {}).get("player_id") == pid]
        self.assertEqual(json.dumps(logs(a), sort_keys=True), json.dumps(logs(b), sort_keys=True))

    def test_market_window_carry_and_standing_bid(self):
        folder = self.copy_dir(self.june, "carry")
        pid = "player_bos-hayden-gray"
        opened = self.call_in(folder, "contract_talks_act", {"player_id": pid, "move": "open", "stance": "offer"})
        low = opened["talks"]["range"]["low"]
        self.call_in(folder, "contract_talks_act", {"player_id": pid, "move": "offer",
                                                    "terms": {"aav_millions": round(low * 0.8, 1), "years": 3}})
        self.assertEqual(self.call_in(folder, "advance_re_signing", {})["status"], "open_market")
        save = load_save(folder / SAVE_NAME)
        june = save["contract_talks"]["talks"]["team_bos|" + pid]
        self.assertEqual((june["kind"], june["ending"]), ("re_signing", "tests_market"))
        room = self.call_in(folder, "contract_talks_room", {"player_id": pid})
        self.assertEqual(room["kind"], "free_agent")
        self.assertEqual(room["talks"]["status"], "before")
        # Leave an offer on the table; it is a live bid reserved in the cap ledger like an AI bid.
        self.call_in(folder, "contract_talks_act", {"player_id": pid, "move": "offer", "terms": {"aav_millions": 5.5, "years": 3}})
        left = self.call_in(folder, "contract_talks_act", {"player_id": pid, "move": "leave_on_table"})
        self.assertEqual(left["status"], "ok", left.get("reason"))
        self.assertIn("withdraw", left["talks"]["moves"])
        save = load_save(folder / SAVE_NAME)
        bid = next(o for o in save["free_agent_offers"] if o["player_id"] == pid and o["status"] == "active" and o["source"] == "user")
        self.assertEqual(bid["aav_millions"], 5.5)
        self.assertTrue(bid.get("payment"))
        from nba_gm_data.cap_ledger import reservations
        self.assertTrue(reservations(save, "team_bos", "2027-28"))
        withdrawn = self.call_in(folder, "contract_talks_act", {"player_id": pid, "move": "withdraw"})
        self.assertIsNone(withdrawn["talks"]["standingBid"])
        save = load_save(folder / SAVE_NAME)
        self.assertEqual(next(o for o in save["free_agent_offers"] if o["id"] == bid["id"])["status"], "withdrawn_by_user")

    def test_a_market_day_without_user_talks_is_unchanged(self):
        with_hook, without = self.copy_dir(self.market, "day_a"), self.copy_dir(self.market, "day_b")
        self.call_in(with_hook, "advance_free_agency", {"mode": "day"})
        with patch.object(ct, "daily_update", lambda *a, **k: None):
            self.call_in(without, "advance_free_agency", {"mode": "day"})
        a, b = load_save(with_hook / SAVE_NAME), load_save(without / SAVE_NAME)
        for key in ("free_agent_offers", "contract_overrides", "free_agent_player_ids", "roster_overrides", "transaction_logs"):
            self.assertEqual(json.dumps(a.get(key), sort_keys=True), json.dumps(b.get(key), sort_keys=True), key)
        # On the second market day: the top of his range for his own free agent signs on the spot, and the contract is
        # the one the old offer action writes for the same terms.
        pid = "player_bos-hayden-gray"
        talks_dir, old_dir = self.copy_dir(with_hook, "day2_a"), self.copy_dir(with_hook, "day2_b")
        room = self.call_in(talks_dir, "contract_talks_room", {"player_id": pid})
        self.assertEqual(room["kind"], "free_agent")
        payable = room["talks"]["maxAavByPath"].get("rising") or {}
        rows = [r for r in room["talks"]["brief"]["byYears"] if r["state"] in {"open", "preferred"}
                and r["high"] <= float(payable.get(str(r["years"])) or 0.0)]
        if not rows:
            self.skipTest("no length has a market price Boston can pay on day 2 in this save")
        years, top = rows[0]["years"], rows[0]["high"]
        signed = self.call_in(talks_dir, "contract_talks_act", {"player_id": pid, "move": "offer",
                                                                "terms": {"aav_millions": top, "years": years}})
        self.assertEqual(signed["status"], "signed", signed.get("reason"))
        old = self.call_in(old_dir, "submit_free_agent_offer", {"player_id": pid, "aav_millions": top, "years": years,
                                                                "salary_path": "rising", "auto_apply": True})
        self.assertEqual((old.get("apply_result") or {}).get("status"), "applied", old)
        a, b = load_save(talks_dir / SAVE_NAME), load_save(old_dir / SAVE_NAME)
        self.assertEqual(a["contract_overrides"][pid], b["contract_overrides"][pid])


if __name__ == "__main__":
    unittest.main()
