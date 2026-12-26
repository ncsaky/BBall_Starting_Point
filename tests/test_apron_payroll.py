"""A trade's aprons and hard caps are judged on the payroll the rulebook uses (cap_ledger's apron payroll: cap charges
plus outstanding qualifying offers), and a refused trade changes nothing (independent review, Dec 24, finding 1)."""
from copy import deepcopy
import unittest
from unittest.mock import patch

from nba_gm_data import cap_consequences, cap_ledger
from nba_gm_data import offseason_decisions as od
from nba_gm_data import transactions as tx
from nba_gm_data.cap_rules import cap_lines_for_season
from nba_gm_data.multi_team_trades import evaluate_multi_team_trade
from nba_gm_data.save import canonical_with_save, refresh_active_runtime_state

from test_second_apron import LINE, M, SEASON, team
from test_trade_step4 import P, set_contract

LAST = "2025-26"
SUMMER = "2026-07-01"
FIRST = cap_lines_for_season(SEASON)["first_apron"]


def summer(over_by=-1 * M, offer=8 * M, date=SUMMER, status="tendered", human=("a",)):
    """Team a ($12M a7 and a8) $1M under the second apron, owed an answer on an $8M qualifying offer to a man who is
    not in the trade; b0 earns $24M. Returns the league's starting data and the save."""
    data = team(over_by)
    set_contract(data, "b0", [(SEASON, 24 * M)])
    data["players"].append({"id": "rfa", "name": "Ray Free", "normalized_name": "ray free", "team_id": None, "age": 23,
                            "position": "SF", "minutes_projection": 20, "overall": 72, "current_ability": 72})
    data["contracts"].append({"player_id": "rfa", "team_id": "a", "seasons": [{"season": LAST, "salary": 5 * M}]})
    save = {"version": "league_save_v1", "meta": {"season": LAST, "seed": 3, "user_team_id": human[0] if human else ""},
            "state": {"current_date": date, "phase": "free_agency"}, "free_agent_player_ids": ["rfa"],
            "roster_overrides": {p["id"]: p["team_id"] for p in data["players"]},
            "draft_pick_overrides": {p["id"]: p["current_owner_team_id"] for p in data["draft_picks"]},
            "re_signing_rights": [{"player_id": "rfa", "team_id": "a", "season": LAST}],
            "offseason_decisions": {"options": {}, "qualifying_offers": {f"{SEASON}:rfa": {
                "player_id": "rfa", "team_id": "a", "season": SEASON, "status": status, "amount": offer}}}}
    if date >= "2026-10-21":
        save["meta"]["season"] = SEASON
        save["state"]["phase"] = "regular_season"
    return data, save


def two_for_one(date=SUMMER):
    return tx.TradeProposal(id="deal", from_team_id="a", to_team_id="b", from_assets=[P("a7"), P("a8")],
                            to_assets=[P("b0")], date=date, status="proposed", source_ids=[], notes="")


def verdict(data, save, proposal=None):
    active = canonical_with_save(data, save)
    return tx.salary_matching_issue(active, proposal or two_for_one(save["state"]["current_date"]),
                                    tx.default_transaction_model_config())


def ledger(data, save, team_id="a"):
    return cap_ledger.team_payroll(canonical_with_save(data, save), save, team_id, SEASON)["apron_payroll"]


class QualifyingOfferTests(unittest.TestCase):
    def test_the_offer_counts_against_the_second_apron(self):
        data, save = summer()
        self.assertAlmostEqual(LINE + 7 * M, ledger(data, save))
        found = verdict(data, save)
        self.assertIn("A is over the second apron, so it can't add salaries together", found)
        self.assertIn("$8.0M qualifying offer to Ray Free", found)
        self.assertIn("Withdrawing it would fix this", found)

    def test_the_same_trade_is_legal_once_the_offer_is_withdrawn(self):
        data, save = summer()
        self.assertTrue(od.withdraw_qualifying_offer(save, "rfa")["ok"])
        self.assertIsNone(verdict(data, save))

    def test_the_words_do_not_promise_a_fix_that_would_not_work(self):
        data, save = summer(over_by=5 * M)        # over the line even without the offer
        found = verdict(data, save)
        self.assertIn("can't add salaries together", found)
        self.assertNotIn("qualifying offer", found)

    def test_offers_stop_counting_once_the_season_starts(self):
        data, save = summer(date="2027-01-15")
        self.assertAlmostEqual(LINE - M, ledger(data, save))
        self.assertIsNone(verdict(data, save))

    def test_an_offer_made_withdrawn_or_accepted_is_seen_by_a_league_already_built(self):
        data, save = summer(status="not_tendered")
        active = canonical_with_save(data, save)
        config, record = tx.default_transaction_model_config(), save["offseason_decisions"]["qualifying_offers"][f"{SEASON}:rfa"]

        def fresh():
            refresh_active_runtime_state(active, save)
            return tx.salary_matching_issue(tx.trade_search_context(active), two_for_one(), config)
        self.assertIsNone(fresh())
        record["status"] = "tendered"
        self.assertIsNotNone(fresh())
        record["status"] = "withdrawn"
        self.assertIsNone(fresh())

    def test_accepted_he_counts_as_a_salary_and_not_twice(self):
        data, save = summer()
        self.assertTrue(od.accept_qualifying_offer(data, save, "rfa", "test"))
        active = canonical_with_save(data, save)
        self.assertAlmostEqual(LINE + 7 * M, tx.team_apron_total(active, "a"))
        self.assertAlmostEqual(LINE + 7 * M, tx.team_current_salary_total(active, "a"))
        self.assertIn("can't add salaries together", verdict(data, save))

    def test_a_three_team_trade_is_held_to_it(self):
        data, save = summer()
        legs = [{"from_team_id": "a", "to_team_id": "c", "assets": [P("a7"), P("a8")]},
                {"from_team_id": "b", "to_team_id": "a", "assets": [P("b0")]},
                {"from_team_id": "c", "to_team_id": "b", "assets": [P("c0")]}]

        def issues():
            return " ".join(evaluate_multi_team_trade(canonical_with_save(data, save), deepcopy(legs), date=SUMMER,
                                                      search_only=True)["legality"]["issues"])
        self.assertIn("can't add salaries together", issues())
        od.withdraw_qualifying_offer(save, "rfa")
        self.assertNotIn("add salaries together", issues())

    def test_a_team_hard_capped_by_the_mid_level(self):
        """$3M under its first-apron cap by salaries alone; the $8M offer leaves no room to add $1M."""
        data, save = summer(over_by=FIRST - LINE - 3 * M)
        cap_ledger.trigger_hard_cap(save, "a", SEASON, "first_apron", "using the mid-level", SUMMER)
        set_contract(data, "b0", [(SEASON, 13 * M)])
        one = tx.TradeProposal(id="one", from_team_id="a", to_team_id="b", from_assets=[P("a7")], to_assets=[P("b0")],
                               date=SUMMER, status="proposed", source_ids=[], notes="")
        found = verdict(data, save, one)
        self.assertIn("A is hard-capped at", found)
        self.assertIn("Withdrawing it would fix this", found)
        od.withdraw_qualifying_offer(save, "rfa")
        self.assertIsNone(verdict(data, save, one))

    def test_a_computer_team_keeps_roster_room_beside_its_offer(self):
        """Combining caps it at the second apron; $2M under with 13 men, it needs room for two minimum contracts."""
        data, save = summer(over_by=-10 * M, offer=9 * M, human=())
        self.assertIn("fill its roster", verdict(data, save) or "")
        od.withdraw_qualifying_offer(save, "rfa")
        self.assertIsNone(verdict(data, save))


class CapChargeTests(unittest.TestCase):
    def test_a_minimum_man_counts_at_his_cap_charge(self):
        data, save = summer(status="not_tendered", over_by=1 * M)
        contract = next(c for c in data["contracts"] if c["player_id"] == "a0")
        contract["seasons"][0]["cap_charge"] = contract["seasons"][0]["salary"] - 2 * M
        self.assertAlmostEqual(LINE - M, ledger(data, save))
        self.assertIsNone(verdict(data, save))        # under the line by the money the rule counts


class PreviewTests(unittest.TestCase):
    def test_no_room_is_not_shown_as_zero_left(self):
        data, save = summer()
        note = cap_consequences.for_trade(canonical_with_save(data, save), save, "a",
                                          {"from_team_id": "a", "to_team_id": "b", "from_assets": [P("a7"), P("a8")],
                                           "to_assets": [P("b0")]})
        self.assertNotIn("$0.0M left", " ".join((note or {}).get("lines") or []))
        capped = {"can": {}, "hard_cap": {"level": "second_apron", "amount": LINE}, "apron_payroll": LINE + 7 * M,
                  "second_apron": LINE, "frozen_year": 2034, "tax_bill": 0.0}
        said = " ".join(cap_consequences.note({**capped, "hard_cap": None}, capped)["lines"])
        self.assertIn("$7.0M over it after this", said)

    def test_what_you_may_still_do_counts_the_offer(self):
        data, save = summer()
        can = cap_consequences.standing(canonical_with_save(data, save), save, "a", SEASON, SUMMER)["can"]
        self.assertFalse(can["combine"])
        self.assertFalse(can["add_salary"])


class SettlementTests(unittest.TestCase):
    def settle(self, save, data):
        payload = {"id": "deal", "date": SUMMER, "from_team_id": "a", "to_team_id": "b",
                   "from_assets": [P("a7"), P("a8")], "to_assets": [P("b0")]}
        save["pending_trade_proposals"] = [{"proposal": payload, "accepted_by_all": True, "evaluations": [],
                                            "legality": {"status": "legal", "issues": [], "manual_review": []}}]
        with patch("nba_gm_data.trade_roster.live_roster_issues", return_value=[]):
            return tx.apply_trade_to_state(save, "deal", SUMMER, canonical=data)

    def test_an_approved_deal_is_refused_and_the_save_is_untouched(self):
        data, save = summer()
        save["pending_trade_proposals"] = []
        before = deepcopy(save)
        result = self.settle(save, data)
        self.assertEqual("not_applied_salary_legality", result["status"])
        self.assertIn("qualifying offer", " ".join(result["issues"]))
        save["pending_trade_proposals"] = []
        self.assertEqual(before, save)

    def test_without_the_offer_it_goes_through_under_its_new_hard_cap(self):
        data, save = summer()
        od.withdraw_qualifying_offer(save, "rfa")
        self.assertEqual("applied", self.settle(save, data)["status"])
        self.assertEqual("second_apron", cap_ledger.hard_cap(save, "a", SEASON)["level"])
        self.assertLessEqual(ledger(data, save), LINE)
        self.assertEqual("a", save["roster_overrides"]["b0"])


if __name__ == "__main__":
    unittest.main()
