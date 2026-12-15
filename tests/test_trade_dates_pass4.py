"""Pass 4 (item 4): a player the trade rules hold is held for the real reason and until the real date, on every trade
path. Luka Dončić signed with Denver on Sep 30 2033 and could not be traded until Dec 30; Denver still called the GM
about him on Dec 3, and the answer said "cannot be traded until Dec. 1" (a fixed date, already past)."""
from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_near_legal as near
from nba_gm_data import trade_talks as talks
from nba_gm_data import transactions as tx
from tests.test_trade_talks import AI, USER
from tests.test_trade_talks_2 import OTHER

ROOT = Path(__file__).resolve().parents[1]
LUKA = "player_lal-luka-doncic"


def luka_save(**extra):
    """Denver's one-year signing, as the Washington save stores it (trade_eligible_date three months after Sep 30)."""
    return {"meta": {"user_team_id": USER, "current_date": "2033-12-05"},
            "contract_overrides": {LUKA: {"team_id": "team_den", "signed_season": "2033-34",
                                          "trade_eligible_date": "2033-12-30",
                                          "seasons": [{"season": "2033-34", "salary": 18_000_000}]}},
            "transaction_logs": [], **extra}


class HoldDateTests(unittest.TestCase):
    def test_luka_the_day_before_on_and_after_his_date(self):
        save = luka_save()
        for day, held in [("2033-12-05", True), ("2033-12-29", True), ("2033-12-30", False), ("2033-12-31", False)]:
            self.assertEqual(LUKA in tx.recently_signed_player_ids(save, day), held, day)
            self.assertEqual(tx.signing_trade_hold_until(save, LUKA, day), "2033-12-30" if held else None, day)
            self.assertEqual(near.tradable_from(save, LUKA, day), "2033-12-30" if held else None, day)
        self.assertEqual(tx.signed_hold_issue(save, "Luka Dončić", LUKA, "2033-12-29"),
                         "Luka Dončić signed recently and cannot be traded until Dec 30.")

    def test_the_older_december_rule_keeps_its_own_date(self):
        save = {"meta": {"current_date": "2026-07-02"}, "transaction_logs": [
            {"date": "2026-07-02", "transaction_type": "free_agent_signing", "status": "applied_to_save_ledger",
             "assets": {"player_id": "p1", "contract": {"annual_salary": 4_000_000}}}]}
        self.assertEqual(tx.signing_trade_hold_until(save, "p1", "2026-11-30"), "2026-12-01")
        self.assertIsNone(tx.signing_trade_hold_until(save, "p1", "2026-12-01"))
        self.assertEqual(tx.signed_hold_issue(save, "Gui Santos", "p1", "2026-07-02"),
                         "Gui Santos signed recently and cannot be traded until Dec 1.")

    def test_a_trade_and_a_waiver_claim_say_which_and_until_when(self):
        save = {"meta": {}, "transaction_logs": [
            {"date": "2033-11-20", "transaction_type": "trade", "status": "applied",
             "assets": {"from_assets": [{"kind": "player", "id": "t1"}], "to_assets": []},
             "from_team_id": "team_a", "to_team_id": "team_b"}],
            "waiver_wire": [{"player_id": "w1", "status": "claimed", "resolved_date": "2033-08-10"}]}
        self.assertIn("t1", tx.recently_traded_player_ids(save, "2034-01-18"))
        self.assertEqual(tx.recent_trade_hold_until(save, "t1", "2034-01-18"), ("traded", "2034-01-19"))
        self.assertEqual(tx.traded_hold_issue(save, "Tee", "t1", "2034-01-18"),
                         "Tee was traded within the last 60 days and cannot be traded until Jan 19.")
        self.assertNotIn("t1", tx.recently_traded_player_ids(save, "2034-01-19"))
        # A summer claim counts from Oct 1: 30 days, so Oct 31; it is a claim, not a trade.
        self.assertIn("w1", tx.recently_traded_player_ids(save, "2033-10-30"))
        self.assertEqual(tx.recent_trade_hold_until(save, "w1", "2033-10-30"), ("claimed", "2033-10-31"))
        self.assertEqual(tx.traded_hold_issue(save, "Wes", "w1", "2033-10-30"),
                         "Wes was claimed off waivers recently and cannot be traded until Oct 31.")
        self.assertEqual(near.tradable_from(save, "w1", "2033-10-30"), "2033-10-31")
        # Pass 4 review: a talk's refusal passes every hold's own words through (the claim lost its reason).
        for issue in (tx.traded_hold_issue(save, "Wes", "w1", "2033-10-30"),
                      tx.traded_hold_issue(save, "Tee", "t1", "2034-01-18")):
            self.assertEqual(talks.rule_words(issue), issue)

    def test_near_legal_words_read_the_new_messages(self):
        canonical = {"players": [{"id": LUKA, "name": "Luka Dončić"}, {"id": "w1", "name": "Wes"}],
                     "teams": [{"id": USER, "abbrev": "USR"}], **{k: v for k, v in luka_save().items() if k != "meta"},
                     "waiver_wire": [{"player_id": "w1", "status": "claimed", "resolved_date": "2033-12-01"}]}
        rule = near.rule_of(canonical, "Luka Dončić signed recently and cannot be traded until Dec 30.", USER, "2033-12-05")
        self.assertEqual(rule, {"kind": "hold", "text": "Luka Dončić signed recently: he can be traded from Dec 30.",
                                "date": "2033-12-30"})
        rule = near.rule_of(canonical, "Wes was claimed off waivers recently and cannot be traded until Dec 31.", USER,
                            "2033-12-05")
        self.assertEqual(rule["text"], "Wes was claimed off waivers recently: he can be traded from Dec 31.")


class NoCallAboutAHeldPlayerTests(unittest.TestCase):
    def test_a_team_shopping_a_player_it_cannot_trade_today_does_not_call(self):
        save = luka_save(trade_market={"shopping": {
            LUKA: {"player_id": LUKA, "player_name": "Luka Dončić", "seller_id": AI, "started": "2033-12-03",
                   "status": "shopping", "decide_by": "2033-12-06", "reasons": []},
            "a2": {"player_id": "a2", "player_name": "Eve", "seller_id": OTHER, "started": "2033-12-03",
                   "status": "shopping", "decide_by": "2033-12-06", "reasons": []}}})
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertEqual(talks.open_shopping_talks(save, "2033-12-03"), 1)
        self.assertEqual([talks.subject_id(call) for call in save["user_trade_offers"]], ["a2"])

    def test_calling_about_him_names_his_date_and_a_later_call_is_fresh(self):
        active = {"players": [{"id": LUKA, "name": "Luka Dončić", "team_id": AI}], "teams": [],
                  **{k: v for k, v in luka_save().items() if k != "meta"}}
        save = {"meta": {"user_team_id": USER}}
        with patch("nba_gm_data.trade_talks.call_answer", return_value=("not_available", "signed")), \
             patch("nba_gm_data.trade_market.record_dealing"):
            offer, talk = talks.place_call(active, save, AI, LUKA, USER, "2033-12-05")
        self.assertIsNone(offer)
        self.assertEqual(talk["thread"][-1]["text"], "We just signed Luka Dončić. He can't be traded until Dec 30.")
        # Still held on Dec 20: the short repeat answer. After his date the earlier "no" was the rule, not the team:
        # a new call gets the team's own answer (here: he is part of its core), not "We told you."
        with patch("nba_gm_data.trade_talks.call_answer", return_value=("not_available", "core")), \
             patch("nba_gm_data.trade_market.record_dealing"), patch("nba_gm_data.trade_standing.change"):
            _, held = talks.place_call(active, save, AI, LUKA, USER, "2033-12-20")
            _, after = talks.place_call(active, save, AI, LUKA, USER, "2033-12-31")
        self.assertIn("We told you", held["thread"][-1]["text"])
        self.assertEqual(after["thread"][-1]["text"], "Luka Dončić is part of what we're building. He's not available.")


class FinderDateRegressionTests(unittest.TestCase):
    """The Trade Finder reads contracts on the league's date in a later season (commit ae844b63: it read every deal on
    July 28 2026, so a player signed since then was "signed recently" for the whole save)."""

    def test_finder_checks_use_the_league_date_in_a_later_season(self):
        from nba_gm_data.app_actions import load_app_canonical, trade_finder_unavailable_from
        league = tx.with_transaction_context(load_app_canonical(ROOT))
        league["meta"]["current_date"] = "2028-01-10"
        was = next(t for t in league["teams"] if t["abbrev"] == "WAS")
        league["_human_team_ids"] = [was["id"]]
        player = tx.resolve_player(league, "Bub Carrington")
        # Signed in the summer of 2027: tradeable from Dec 15 2027, so on Jan 10 2028 he can be traded.
        tx.contract_for_player(league, player["id"])["trade_eligible_date"] = "2027-12-15"
        self.assertNotIn(player["id"], tx.recently_signed_player_ids(league))
        self.assertIn(player["id"], tx.recently_signed_player_ids(league, "2026-07-28"))  # what the old default read
        self.assertEqual(trade_finder_unavailable_from(league, [{"kind": "player", "id": player["id"]}], "2028-01-10"), [])
        seen: list[str] = []
        real = tx.evaluate_trade_decision

        def recording(*args, **kwargs):
            seen.append(str(kwargs.get("date")))
            return real(*args, **kwargs)

        with patch.object(tx, "evaluate_trade_decision", side_effect=recording):
            report = tx.find_trade_for_assets(league, "WAS", [{"kind": "player", "value": player["id"]}], "WAS",
                                              limit=2, seed=7)
        self.assertTrue(seen, "the finder checked at least one deal")
        self.assertEqual(set(seen), {"2028-01-10"})
        for candidate in report.get("candidates") or []:
            issues = (candidate.get("legality") or {}).get("issues") or []
            self.assertFalse([issue for issue in issues if "signed recently" in issue], issues)


if __name__ == "__main__":
    unittest.main()
