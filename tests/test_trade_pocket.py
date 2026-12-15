"""PASS6-PLAN pocketed deals (trade_pocket.py), on the small three-team league of test_multi_team_trades (no save
needed):

- a two-team deal with a protection and a three-team routed deal with a swap right go into the pocket and come back
  for the Builder exactly as pocketed (teams in order, each asset with its team and destination, the conditions);
- a player who moved, a player who retired and a pick whose condition no longer applies are named, not dropped;
- a deal that is illegal only until a date says from when and why, and its reminder is due on that date (once);
- a closed trade window is a date too;
- the revision guard refuses a stale write;
- the page's write action changes the save's ``trade_pocket`` and nothing else;
- the calendar plan lists the sim's stops in order and marks a pocket reminder.
"""
from __future__ import annotations

import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import transactions as tx
from nba_gm_data import trade_pocket as tp
from tests.test_multi_team_trades import fixture, no_cornerstones

DAY = "2027-01-31"


def league(*, hold=None, move=None, retire=None, owner=None):
    """The fixture league with A as the user's team; ``hold`` makes a1 tradable only from that date (a signing),
    ``move`` puts a player on another team (None: a free agent), ``retire`` sets a player aside as retired,
    ``owner`` gives a pick to another team."""
    data = fixture("abc")
    data["_human_team_ids"] = ["a"]
    for contract in data["contracts"]:
        if hold and contract["player_id"] == "a1":
            contract["trade_eligible_date"] = hold
    if move:
        for row in data["players"] + data["contracts"]:
            if row.get("id", row.get("player_id")) == move[0]:
                row["team_id"] = move[1]
    if retire:
        data["retired_players"] = [p for p in data["players"] if p["id"] == retire]
        data["players"] = [p for p in data["players"] if p["id"] != retire]
    if owner:
        for pick in data["draft_picks"]:
            if pick["id"] == owner[0]:
                pick["current_owner_team_id"] = owner[1]
    return tx.with_transaction_context(data)


def career(**extra):
    return {"version": "league_save_v1", "meta": {"user_team_id": "a", "season": "2026-27"},
            "state": {"current_date": DAY, "phase": "regular_season"}, **extra}


TWO = {"transfers": [{"from_team_id": "A", "to_team_id": "B", "assets": [{"kind": "player", "value": "a1"},
                                                                       {"kind": "pick", "value": "a2028r1"}]},
                     {"from_team_id": "B", "to_team_id": "A", "assets": [{"kind": "player", "value": "b2"}]}],
       "pick_rules": [{"key": "pick-a2028r1-1", "pick_id": "a2028r1", "type": "protected_pick", "from": 1, "through": 4,
                       "fallback_pick_ids": ["a2030r1"], "enabled": True}],
       "partner": "B", "name": "Shooting for depth"}

THREE = {"transfers": [{"from_team_id": "A", "to_team_id": "B", "assets": [{"kind": "player", "value": "a1"},
                                                                         {"kind": "pick", "value": "a2028r1"}]},
                       {"from_team_id": "B", "to_team_id": "A", "assets": [{"kind": "player", "value": "b0"}]},
                       {"from_team_id": "B", "to_team_id": "C", "assets": [{"kind": "player", "value": "b1"}]},
                       {"from_team_id": "C", "to_team_id": "A", "assets": [{"kind": "pick", "value": "c2029r2"}]}],
         "pick_rules": [{"key": "pick-a2028r1-1", "pick_id": "a2028r1", "type": "pick_swap", "other_pick_id": "b2028r1",
                         "benefit": "better", "enabled": True}],
         "partner": "B", "extra_teams": ["C"]}


class PocketTest(unittest.TestCase):
    def setUp(self):
        rule = no_cornerstones()
        rule.start()
        self.addCleanup(rule.stop)

    def pocket(self, payload, active=None, save=None, **extra):
        save = save if save is not None else career()
        active = active or league()
        deal = tp.pocket_deal(save, active, {**deepcopy(payload), **extra}, DAY)
        return save, active, deal

    def test_two_team_round_trip_with_a_protection(self):
        save, active, deal = self.pocket(TWO, revision=0)
        self.assertEqual(save["trade_pocket"]["a"]["revision"], 1)
        self.assertEqual(deal["name"], "Shooting for depth")
        self.assertEqual(deal["partner_id"], "b")
        back = tp.restore_view(active, save, deal["id"], DAY)
        builder = back["builder"]
        self.assertEqual(builder["partner"], "B")
        self.assertEqual(builder["extra_teams"], [])
        self.assertEqual(builder["sides"], {"A": [{"kind": "player", "id": "a1"}, {"kind": "pick", "id": "a2028r1"}],
                                            "B": [{"kind": "player", "id": "b2"}]})
        self.assertEqual(builder["routes"], {"A:player:a1": "B", "A:pick:a2028r1": "B", "B:player:b2": "A"})
        self.assertEqual(builder["pick_rules"], [{"pick_id": "a2028r1", "type": "protected_pick", "from": 1, "through": 4,
                                                  "fallback_pick_ids": ["a2030r1"]}])
        self.assertEqual((back["gone"], back["rule_flags"]), ([], []))
        self.assertIn(back["legality"]["state"], {"legal", "illegal"})
        listed = tp.pocket_view(active, save, DAY)["deals"][0]
        self.assertEqual([a["label"] for a in listed["gives"]], ["a1", "2028 R1 A"])
        self.assertEqual([a["label"] for a in listed["gets"]], ["b2"])
        self.assertEqual(listed["title"], "Shooting for depth")

    def test_multi_team_round_trip_with_a_swap(self):
        save, active, deal = self.pocket(THREE)
        back = tp.restore_view(active, save, deal["id"], DAY)
        builder = back["builder"]
        self.assertEqual((builder["partner"], builder["extra_teams"]), ("B", ["C"]))
        self.assertEqual(builder["routes"], {"A:player:a1": "B", "A:pick:a2028r1": "B", "B:player:b0": "A",
                                             "B:player:b1": "C", "C:pick:c2029r2": "A"})
        self.assertEqual(builder["pick_rules"], [{"pick_id": "a2028r1", "type": "pick_swap", "other_pick_id": "b2028r1",
                                                  "benefit": "better"}])
        self.assertTrue(back["multi"])
        self.assertEqual(back["title"], "Deal with B and C")
        self.assertEqual(back["rule_flags"], [])

    def test_a_moved_player_is_named_not_dropped(self):
        save, _, deal = self.pocket(TWO)
        moved = league(move=("b2", "c"))
        status = tp.deal_status(moved, save, deal, DAY)
        self.assertEqual((status["state"], status["words"]), ("moved", "Asset moved"))
        self.assertEqual(status["because"], "b2 is now with C.")
        back = tp.restore_view(moved, save, deal["id"], DAY)
        self.assertEqual([(g["id"], g["team"], g["words"]) for g in back["gone"]], [("b2", "B", "b2 is now with C.")])
        self.assertEqual(back["builder"]["sides"]["B"], [])
        self.assertEqual(tp.deal_status(league(move=("b2", None)), save, deal, DAY)["because"], "b2 is a free agent now.")

    def test_a_retired_player(self):
        save, _, deal = self.pocket(TWO)
        status = tp.deal_status(league(retire="b2"), {**save, "retired_player_ids": ["b2"]}, deal, DAY)
        self.assertEqual((status["state"], status["because"]), ("retired", "b2 has retired."))

    def test_a_condition_that_no_longer_applies_is_flagged(self):
        save, _, deal = self.pocket(TWO)
        # The fallback pick of the protection now belongs to C: the pick in the deal is still A's, its condition fails.
        status = tp.deal_status(league(owner=("a2030r1", "c")), save, deal, DAY)
        self.assertEqual(status["state"], "changed")
        self.assertRegex(status["because"], r"^The protection on 2028 R1 A no longer applies: ")
        back = tp.restore_view(league(owner=("a2030r1", "c")), save, deal["id"], DAY)
        self.assertEqual(back["builder"]["pick_rules"], [])
        self.assertEqual(len(back["rule_flags"]), 1)

    def test_illegal_until_a_date_and_its_reminder(self):
        held = league(hold="2027-02-03")
        save, _, deal = self.pocket(TWO, active=held, remind=True)
        status = tp.deal_status(held, save, deal, DAY)
        self.assertEqual((status["state"], status["words"], status["legal_from"]), ("waiting", "Legal from Feb 3", "2027-02-03"))
        self.assertEqual(status["because"], "a1 signed recently: he can be traded from Feb 3.")
        self.assertEqual(deal["remind_date"], "2027-02-03")
        self.assertEqual(tp.reminders_due(save, "2027-02-02", held), [])
        due = tp.reminders_due(save, "2027-02-03", held)
        self.assertEqual([(n["deal_id"], n["state"]) for n in due], [(deal["id"], "legal")])
        self.assertEqual(due[0]["text"], "Your pocketed deal “Shooting for depth” is legal now.")
        added = tp.post_reminders(save, due, "2027-02-03")
        self.assertEqual([item["kind"] for item in added], ["pocket_reminder"])
        self.assertEqual(save["trade_pocket"]["a"]["deals"][0]["reminded_on"], "2027-02-03")
        self.assertEqual(tp.reminders_due(save, "2027-02-04", held), [])   # once
        self.assertNotIn("league_events", save)                            # private: no league event

    def test_a_due_reminder_stops_a_watched_sim_once(self):
        # PASS6-1215 integration: at a sim day's end (save.py) a due reminder posts its news line and the sim watch's
        # notice, and a sim someone is watching stops; a scripted run (no Stop button) does not; it fires once.
        import threading
        from nba_gm_data.simulation_progress import progress_listener, simulation_stop_requested
        from nba_gm_data.sim_watch import talk_stops
        held = league(hold="2027-02-03")
        for watched in (True, False):
            save, _, deal = self.pocket(TWO, active=held, remind=True)
            events = []
            with patch("nba_gm_data.save.canonical_with_save", lambda canonical, save: held), \
                    patch("nba_gm_data.transactions.with_transaction_context", lambda league: league), \
                    progress_listener(events.append, stop_event=threading.Event() if watched else None):
                self.assertEqual(tp.remind_day({}, save, "2027-02-02"), [])
                notices = tp.remind_day({}, save, "2027-02-03")
                self.assertEqual([n["deal_id"] for n in notices], [deal["id"]])
                self.assertEqual(simulation_stop_requested(), watched)
                stops = talk_stops()
                self.assertEqual([(s["what"], s["deal_id"]) for s in stops], [("pocket", deal["id"])])
                self.assertEqual(tp.remind_day({}, save, "2027-02-04"), [])
            self.assertTrue(any(e.get("talk_offers") for e in events))
            self.assertEqual([n["kind"] for n in save.get("news_items", [])], ["pocket_reminder"])

    def test_a_pick_with_its_draft_slot_is_still_a_pick_and_a_settling_swap_still_counts(self):
        # Review, Dec 15: after the lottery each pick of the coming draft has its slot; it is not "used" until drafted.
        slotted = league()
        for pick in slotted["draft_picks"]:
            if pick["id"] == "a2028r1":
                pick["overall_pick"] = 7
        save, _, deal = self.pocket(TWO, active=slotted)
        self.assertEqual([g["id"] for g in tp.deal_status(slotted, save, deal, DAY).get("gone") or []], [])
        used = league()
        for pick in used["draft_picks"]:
            if pick["id"] == "a2028r1":
                pick.update(overall_pick=7, status="used_draft_pick")
        status = tp.deal_status(used, save, deal, DAY)
        self.assertIn("a2028r1", [g["id"] for g in status.get("gone") or []])

    def test_a_reminder_held_by_a_new_hold_moves_to_its_date(self):
        # Review, Dec 15: a due reminder still waiting on a later date moved on to it, so the league is not rebuilt
        # every sim day until then.
        save, _, deal = self.pocket(TWO, active=league(hold="2027-02-03"), remind=True)
        later = league(hold="2027-02-09")   # past the deadline: legal again when the window reopens
        self.assertEqual(tp.reminders_due(save, "2027-02-03", later), [])
        self.assertEqual(save["trade_pocket"]["a"]["deals"][0]["remind_date"], "2027-06-17")
        self.assertFalse(tp.reminders_due(save, "2027-02-04"))
        self.assertTrue(tp.reminders_due(save, "2027-06-17"))

    def test_a_hold_past_the_deadline_waits_for_the_window(self):
        held = league(hold="2027-02-10")
        save, _, deal = self.pocket(TWO, active=held)
        status = tp.deal_status(held, save, deal, DAY)
        self.assertEqual((status["state"], status["legal_from"]), ("waiting", "2027-06-17"))
        self.assertIn("Trading is closed until Jun 17.", [r["text"] for r in status["reasons"]])
        closed = tp.deal_status(league(), {**save, "state": {"current_date": "2027-03-01"}}, deal, "2027-03-01")
        self.assertEqual((closed["state"], closed["because"]), ("waiting", "Trading is closed until Jun 17."))

    def test_revision_guard(self):
        save, active, _ = self.pocket(TWO, revision=0)
        with self.assertRaisesRegex(tp.PocketError, "changed"):
            tp.pocket_deal(save, active, {**deepcopy(TWO), "revision": 0}, DAY)
        deal = save["trade_pocket"]["a"]["deals"][0]
        tp.update_deal(save, active, {"id": deal["id"], "name": "New name", "revision": 1}, DAY)
        self.assertEqual(save["trade_pocket"]["a"]["deals"][0]["name"], "New name")
        with self.assertRaisesRegex(tp.PocketError, "changed"):
            tp.remove_deal(save, {"id": deal["id"], "revision": 1})
        tp.remove_deal(save, {"id": deal["id"], "revision": 2})
        self.assertEqual(save["trade_pocket"]["a"]["deals"], [])

    def test_bad_deals_are_refused_in_words(self):
        with self.assertRaisesRegex(tp.PocketError, "at least one"):
            self.pocket({"transfers": []})
        with self.assertRaisesRegex(tp.PocketError, "Your team"):
            self.pocket({"transfers": [{"from_team_id": "B", "to_team_id": "C", "assets": [{"kind": "player", "value": "b1"}]}]})

    def test_the_page_action_writes_only_the_pocket(self):
        from nba_gm_data import app_actions as aa
        from nba_gm_data.save import load_save, write_save
        active = league()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "career.json"
            write_save(path, career(transaction_logs=[], roster_overrides={}, contract_overrides={},
                                    draft_pick_overrides={}, news_items=[]))
            before = load_save(path)
            context = {"save": deepcopy(before)}
            with patch.object(aa, "dashboard_read_context", return_value=context), \
                    patch.object(aa, "transaction_read_active", return_value=active):
                result = tp.trade_pocket_action("trade_pocket_save", {}, path, {**deepcopy(TWO), "revision": 0})
            after = load_save(path)
        self.assertEqual(result["revision"], 1)
        self.assertEqual(result["deals"][0]["id"], result["saved_id"])
        self.assertEqual(len(after["trade_pocket"]["a"]["deals"]), 1)
        bookkeeping = {"save_revision", "save_snapshot_id"}
        strip = lambda save: {**{k: v for k, v in save.items() if k not in {"trade_pocket", "meta", "history_store"}},  # noqa: E731
                              "meta": {k: v for k, v in save["meta"].items() if k not in bookkeeping}}
        self.assertEqual(strip(after), strip(before))

    def test_calendar_plan_stops_and_marks(self):
        save, active, deal = self.pocket(TWO, active=league(hold="2027-02-03"), remind=True)
        plan = tp.calendar_plan({}, save, DAY, active)
        kinds = [s["kind"] for s in plan["stops"]]
        self.assertEqual(kinds[0], "trade_deadline")
        self.assertEqual(plan["first_stop"]["date"], "2027-02-05")
        self.assertIn("postseason", kinds)
        self.assertEqual([s["date"] for s in plan["stops"]], sorted(s["date"] for s in plan["stops"]))
        pocket = [m for m in plan["marks"] if m["kind"] == "pocket"]
        self.assertEqual([(m["date"], m["deal_id"]) for m in pocket], [("2027-02-03", deal["id"])])
        after_deadline = tp.calendar_plan({}, {**save, "state": {"current_date": "2027-02-20"}}, "2027-02-20", active)
        self.assertEqual(after_deadline["first_stop"]["kind"], "postseason")


if __name__ == "__main__":
    unittest.main()
