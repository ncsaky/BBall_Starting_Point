"""Pass 4 (M): free agency's market days are never skipped, and stop 1 closes whichever way the market opens.

In the Washington career's 2033 summer the draft ended June 29, so "Leave the draft" landed on market day 1 without
closing "decide who to keep", and one more general advance went from June 30 to September 1: no free agent answered a
bid, and the September roster fill signed Luka Doncic (with the Lakers' $90.9M on record) for one season at $18M,
stamped July 3."""
from __future__ import annotations

import shutil
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import franchise_ties as ft, play, save as sv
from nba_gm_data.offseason_calendar import offseason_dates

ROOT = Path(__file__).resolve().parents[1]
WORKBENCH = (ROOT.parents[2] / "output/ui-workbench/pages_saves" if (ROOT.parents[2] / "output").exists()
             else ROOT / "output/ui-workbench/pages_saves")
SAVE_NAME = "pages_newleague.json"
HISTORY_NAME = "pages_newleague.history.sqlite3"


def market_save(date: str, phase: str, status: str = "active", season: str = "2032-33") -> dict:
    return {"version": sv.SAVE_VERSION, "meta": {"season": season}, "state": {"current_date": date, "phase": phase},
            "draft_state": {"status": "completed", "completed_year": str(int(season[:4]) + 1)},
            "free_agency_state": {"season": season, "day": 1, "status": status, "re_signing_status": "completed"}}


class MarketGuard(unittest.TestCase):
    def test_2033_has_no_day_between_the_draft_and_the_market(self):
        dates = offseason_dates(2033)
        self.assertEqual(dates["after_draft"], dates["market_opens"])
        self.assertEqual([y for y in range(2027, 2046) if offseason_dates(y)["after_draft"] == offseason_dates(y)["market_opens"]],
                         [2033, 2039, 2044])

    def test_a_general_advance_stops_on_market_day_one(self):
        save = market_save("2033-06-29", "draft")
        sv.guard_required_phase_actions(save, "2033-06-29", "2033-06-30")          # "Leave the draft" lands on day 1
        save["state"] = {"current_date": "2033-06-30", "phase": "free_agency"}
        for target in ("2033-07-01", "2033-09-01", "2033-10-01"):                  # a day, next event, a month
            with self.assertRaises(sv.MarketDaysPending) as caught:
                sv.guard_required_phase_actions(save, "2033-06-30", target)
            self.assertIn("market days", str(caught.exception))
        sv.guard_required_phase_actions(save, "2033-06-30", "2033-06-30")          # nothing to skip
        save["state"]["current_date"] = "2033-07-04"                               # the last market day, not played
        with self.assertRaises(sv.MarketDaysPending):
            sv.guard_required_phase_actions(save, "2033-07-04", "2033-07-05")

    def test_the_market_state_must_be_this_summers_and_completed(self):
        save = market_save("2033-06-30", "free_agency", status="completed")
        sv.guard_required_phase_actions(save, "2033-06-30", "2033-09-01")          # market played: free to go on
        save["free_agency_state"]["season"] = "2031-32"                              # last summer's market only
        with self.assertRaises(sv.MarketDaysPending):
            sv.guard_required_phase_actions(save, "2033-06-30", "2033-09-01")
        del save["free_agency_state"]
        with self.assertRaises(sv.MarketDaysPending):
            sv.guard_required_phase_actions(save, "2033-06-30", "2033-09-01")

    def test_late_summer_and_the_season_are_not_held(self):
        save = market_save("2033-07-05", "free_agency")
        sv.guard_required_phase_actions(save, "2033-07-05", "2033-09-01")          # past the market days
        save = market_save("2033-11-01", "regular_season", season="2033-34", status="active")
        sv.guard_required_phase_actions(save, "2033-11-01", "2033-12-01")
        legacy = {**market_save("2033-06-30", "free_agency"), "version": None}     # only league saves keep a market
        sv.guard_required_phase_actions(legacy, "2033-06-30", "2033-09-01")


class StopOneCloses(unittest.TestCase):
    def test_stop_one_left_open_only_on_the_market(self):
        save = market_save("2033-06-30", "free_agency")
        save["free_agency_state"]["re_signing_status"] = "active"
        self.assertTrue(play.stop_one_left_open(save))
        save["state"]["phase"] = "re_signing"
        self.assertFalse(play.stop_one_left_open(save))
        save["state"]["phase"] = "free_agency"
        save["free_agency_state"]["re_signing_status"] = "completed"
        self.assertFalse(play.stop_one_left_open(save))

    def test_close_stop_one_runs_once(self):
        save = market_save("2033-06-30", "free_agency")
        save["free_agency_state"]["re_signing_status"] = "completed"
        self.assertEqual(play.close_stop_one(save, "team_was", {}), [])             # already closed: nothing runs


class Reasons(unittest.TestCase):
    def save_with_offer(self):
        return {"meta": {"season": "2032-33"}, "free_agency_state": {"season": "2032-33"},
                "free_agent_origins": {"p1": {"season": "2032-33", "team_id": "team_lal"}},
                "free_agent_offers": [{"id": "o1", "player_id": "p1", "team_id": "team_lal", "aav_millions": 90.9,
                                       "years": 4, "season": "2032-33", "status": "active"}]}

    def test_a_late_fill_far_below_his_old_teams_offer_says_so(self):
        save, player = self.save_with_offer(), {"id": "p1", "age": 34, "name": "Luka Doncic"}
        late = ft.departure(None, save, player, "team_den", aav_millions=18.0, years=1, late_fill=True)
        self.assertEqual(late["key"], "late_fill_far_less")
        self.assertFalse(late["clear"])
        self.assertIn("for far less than LAL's $90.9M offer", ft.departure_clause(late))
        market = ft.departure(None, save, player, "team_den", aav_millions=18.0, years=1)
        self.assertNotEqual(market["key"], "late_fill_far_less")                    # the market's loyalty test: unchanged
        close = ft.departure(None, save, player, "team_den", aav_millions=89.0, years=1, late_fill=True)
        self.assertNotEqual(close["key"], "late_fill_far_less")


class DatesAndHeadlines(unittest.TestCase):
    def test_headlines_are_dated_today_and_june_re_signings_have_their_own_five(self):
        save = {"meta": {"season": "2032-33"}, "state": {"current_date": "2033-06-17"}, "news_items": [],
                "league_events": []}
        team = {"id": "team_dal", "abbrev": "DAL"}
        for k in range(6):
            sv.maybe_add_major_free_agent_news(save, team, {"id": f"r{k}", "name": f"Re {k}"}, 30_000_000, "2033-34",
                                               re_signing=True)
        self.assertEqual(len(save["news_items"]), 5)
        self.assertEqual({n["date"] for n in save["news_items"]}, {"2033-06-17"})
        save["state"]["current_date"] = "2033-09-30"
        sv.maybe_add_major_free_agent_news(save, {"id": "team_den", "abbrev": "DEN"}, {"id": "luka", "name": "Luka"},
                                           18_000_000, "2033-34")
        self.assertEqual(len(save["news_items"]), 6)
        self.assertEqual(save["news_items"][-1]["date"], "2033-09-30")

    def test_the_retirement_report_keeps_the_day_it_was_first_written(self):
        save = {"meta": {"season": "2032-33"}, "state": {"current_date": "2033-06-17"}, "news_items": []}
        sv.record_offseason_retirements(save, "2032-33", "2033-34", {"a": {"name": "A", "age": 40}}, ["a"])
        save["state"]["current_date"] = "2033-09-30"
        sv.record_offseason_retirements(save, "2032-33", "2033-34", {"b": {"name": "B", "age": 39}}, ["b"])
        report = save["retirement_reports"][-1]
        self.assertEqual((report["date"], len(report["retirements"])), ("2033-06-17", 2))

    def test_unanswered_bids_close_with_the_market_and_free_their_money(self):
        save = {"free_agency_state": {"season": "2032-33"}, "free_agent_offers": [
            {"id": "a", "status": "active", "season": "2032-33", "payment": {"amount": 90_900_000}},
            {"id": "b", "status": "accepted", "season": "2032-33", "payment": {"amount": 1}},
            {"id": "c", "status": "active", "season": "2031-32", "payment": {"amount": 2}}]}
        self.assertEqual(play.close_unanswered_bids(save), 1)
        a, b, c = save["free_agent_offers"]
        self.assertEqual((a["status"], "payment" in a), ("expired_market_closed", False))
        self.assertEqual((b["status"], c["status"]), ("accepted", "active"))
        from nba_gm_data import cap_ledger
        self.assertEqual(cap_ledger.reservations({"free_agent_offers": [a]}, None, "2033-34"), {})

    def test_the_rollover_runs_a_last_call_the_market_never_had(self):
        calls = []
        original = play.free_agency_last_call_state
        play.free_agency_last_call_state = lambda canonical, save, seed: calls.append(seed) or {"signed": []}
        try:
            save = market_save("2033-09-30", "training_camp")
            save["free_agency_state"]["player_asks_millions"] = {"p1": 40.0}
            self.assertTrue(sv.run_missed_last_call({}, save, "2032-33", 3))
            self.assertEqual((calls, save["free_agency_state"]["status"]), ([3], "completed"))
            self.assertFalse(sv.run_missed_last_call({}, save, "2032-33", 3))      # a finished market: nothing
            self.assertEqual(calls, [3])
        finally:
            play.free_agency_last_call_state = original


@unittest.skipUnless((WORKBENCH / SAVE_NAME).exists() and (WORKBENCH / HISTORY_NAME).exists(),
                     "the workbench Boston save is not here")
class CollisionOnARealSave(unittest.TestCase):
    """The Boston workbench save on June 24, 2027 (stop 1 open), moved to June 30 without closing stop 1: what a
    summer whose draft ends June 29 looks like after "Leave the draft"."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data import app_actions as aa
        cls.aa = aa
        cls.tmp = tempfile.TemporaryDirectory()
        cls.folder = Path(cls.tmp.name)
        for name in (SAVE_NAME, HISTORY_NAME):          # the same names: a renamed copy loses its history link
            shutil.copy2(WORKBENCH / name, cls.folder / name)
        cls.canonical = aa.load_app_canonical(ROOT)
        cls.path = cls.folder / SAVE_NAME
        save = sv.ensure_league_save_defaults(sv.load_save(cls.path), cls.canonical)
        assert save["state"]["phase"] == "re_signing" and save["state"]["current_date"] < "2027-06-30", save["state"]
        sv.advance_lifecycle_to(cls.canonical, save, "2027-06-30", 1)
        sv.set_save_date_phase(save, "2027-06-30")
        sv.write_save(cls.path, save)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def call(self, action, **payload):
        return self.aa.dispatch_app_action(action, {"save_path": str(self.path), **payload}, root=ROOT,
                                           save_dir=self.folder, canonical=self.canonical)

    def test_opening_the_room_closes_stop_one_once_then_the_market_days_hold(self):
        before = sv.load_save(self.path)
        self.assertEqual((before["state"]["phase"], before["free_agency_state"]["re_signing_status"]),
                         ("free_agency", "active"))
        self.assertNotIn("2027", before.get("summer_plans") or {})
        self.call("free_agency_room", team="BOS")
        opened = sv.load_save(self.path)
        state = opened["free_agency_state"]
        self.assertEqual(state["re_signing_status"], "completed")
        self.assertIn("2027", opened.get("summer_plans") or {})                    # the AI's cap-room plans were made
        team_id = opened["meta"]["user_team_id"]
        still = [r["player_id"] for r in opened.get("re_signing_rights", [])
                 if r.get("team_id") == team_id and r.get("status") == "exclusive_review_window"]
        self.assertEqual(still, [])
        self.assertTrue(any(o.get("status") == "active" for o in opened.get("free_agent_offers") or []))   # day-1 bids
        plan = opened["summer_plans"]["2027"]
        self.assertEqual(self.call("advance_re_signing", team="BOS")["status"], "open_market")
        self.assertEqual(play.close_stop_one(opened, team_id, self.canonical), [])
        self.assertEqual(sv.load_save(self.path)["summer_plans"]["2027"]["made_on"], plan["made_on"])
        with self.assertRaises(sv.MarketDaysPending):
            self.call("advance_save", next_event=True)
        self.assertEqual(sv.load_save(self.path)["state"]["current_date"], "2027-06-30")


if __name__ == "__main__":
    unittest.main()
