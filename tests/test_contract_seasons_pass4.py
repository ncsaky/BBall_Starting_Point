"""Pass 4 (item 1): a contract reads from the season it is about, splits where a later deal begins (never at a raise)
and names option years instead of counting them. Darius Acuff Jr. in 2033-34 read "$8.0M × 10 + player option": his
2026-27 rookie salary, counted through every season of two extensions."""
from __future__ import annotations

import unittest

from nba_gm_data.app_actions import block_contract_terms, contract_summary
from nba_gm_data.save import contract_deal_starts


def row(season: str, millions: float, **extra) -> dict:
    return {"season": season, "salary": int(round(millions * 1_000_000)), **extra}


# The Washington career's real record (save was_565705397, Apr 2034): rookie deal with both rookie options exercised,
# a first extension 2030-31..2033-34 and a second, signed in 2032-33, from 2034-35 with a player option on its last year.
ACUFF = {
    "original_contract_years": 3, "signed_season": "2032-33",
    "seasons": [
        row("2026-27", 8.02164, guarantee_status="unknown_from_salary_table"),
        row("2027-28", 8.42292, guarantee_status="unknown_from_salary_table"),
        row("2028-29", 8.8236, guarantee_status="unknown_from_salary_table", option_type="team_option", option_exercised=True),
        row("2029-30", 11.205972, guarantee_status="unknown_from_salary_table", option_type="team_option", option_exercised=True),
        row("2030-31", 35.267857, guarantee_status="extension"),
        row("2031-32", 38.089286, guarantee_status="extension"),
        row("2032-33", 40.910714, guarantee_status="extension"),
        row("2033-34", 43.732143, guarantee_status="extension"),
        row("2034-35", 56.350915, guarantee_status="extension"),
        row("2035-36", 56.350915, guarantee_status="extension"),
        row("2036-37", 56.350915, guarantee_status="extension", option_type="player_option"),
    ],
}


class DealStartTests(unittest.TestCase):
    def test_acuff_two_extensions_split_where_each_begins(self):
        self.assertEqual(contract_deal_starts(ACUFF), ["2030-31", "2034-35"])

    def test_acuff_in_2033_34_reads_this_season_then_the_new_deal_and_names_the_option(self):
        terms = block_contract_terms(ACUFF, "2033-34")
        self.assertEqual([(round(t["salary"] / 1e6, 2), t["years"], t["start_season"]) for t in terms],
                         [(43.73, 1, "2033-34"), (56.35, 2, "2034-35")])
        self.assertEqual(contract_summary(ACUFF, "2033-34"), "$43.7M × 1, $56.4M × 2 + player option")

    def test_extension_signed_seasons_before_it_starts_splits_at_its_start_not_its_signing(self):
        # In 2032-33 (the season the second extension was signed) the old deal still has two years.
        self.assertEqual(contract_summary(ACUFF, "2032-33"), "$40.9M × 2, $56.4M × 2 + player option")

    def test_exercised_rookie_options_are_signed_years_of_the_rookie_deal(self):
        self.assertEqual(contract_summary(ACUFF, "2028-29"), "$8.8M × 2, $35.3M × 4, $56.4M × 2 + player option")

    def test_rookie_deal_with_options_still_to_decide(self):
        rookie = {"original_contract_years": 4, "seasons": [
            row("2026-27", 11.7), row("2027-28", 12.2), row("2028-29", 12.8, option_type="team_option"),
            row("2029-30", 15.4, option_type="team_option")]}
        self.assertEqual(contract_deal_starts(rookie), [])
        self.assertEqual(contract_summary(rookie, "2027-28"), "$12.2M × 1 + 2 team options")
        self.assertEqual(contract_summary(rookie, "2029-30"), "$15.4M + team option")

    def test_no_option_raises_are_one_deal(self):
        plain = {"original_contract_years": 4, "seasons": [row(f"20{y}-{y + 1}", 25.4 + (y - 31) * 1.27,
                                                              guarantee_status="sign_and_trade") for y in range(31, 35)]}
        self.assertEqual(contract_deal_starts(plain), [])
        self.assertEqual(contract_summary(plain, "2033-34"), "$27.9M × 2")

    def test_a_player_traded_between_teams_keeps_one_record_and_its_boundaries(self):
        # A trade changes the contract's team, not its seasons: the boundary and terms read the same for the new team.
        traded = {**ACUFF, "team_id": "team_was"}
        self.assertEqual(contract_deal_starts(traded), contract_deal_starts(ACUFF))
        self.assertEqual(contract_summary(traded, "2033-34"), contract_summary(ACUFF, "2033-34"))

    def test_real_contract_history_marks_the_new_deal(self):
        mitchell = {"original_contract_years": 4, "signed_season": "2026-27",
                    "contract_history": {"first_season": "2027-28", "kind": "reported"},
                    "seasons": [row("2026-27", 35.4), row("2027-28", 46.4), row("2028-29", 50.1), row("2029-30", 53.8),
                                row("2030-31", 57.5)]}
        self.assertEqual(contract_deal_starts(mitchell), ["2027-28"])
        self.assertEqual(contract_summary(mitchell, "2026-27"), "$35.4M × 1, $46.4M × 4")

    def test_inferred_terms_longer_than_the_schedule_are_one_deal(self):
        # backfill_contract_metadata can infer 3 years for a 2-season record: no boundary appears.
        self.assertEqual(contract_deal_starts({"original_contract_years": 3, "seasons": [row("2026-27", 9), row("2027-28", 9.5)]}), [])


if __name__ == "__main__":
    unittest.main()
