"""PASS18: over the second apron a team may not add salaries together to match; under it, doing so hard caps the team
at the second apron."""
import unittest

from nba_gm_data import cap_ledger
from nba_gm_data import transactions as tx
from nba_gm_data.cap_rules import cap_lines_for_season

from test_trade_step4 import P, SEASON, league, set_contract

LINE = cap_lines_for_season(SEASON)["second_apron"]
M = 1_000_000


def team(over_by):
    """A $over_by over (negative: under) the second apron; a7 and a8 on $12M, b0 and b1 set by the test."""
    data = league()
    for pid in ("a7", "a8"):
        set_contract(data, pid, [(SEASON, 12 * M)])
    set_contract(data, "a0", [(SEASON, M)])
    rest = tx.team_current_salary_total(data, "a") - M
    set_contract(data, "a0", [(SEASON, LINE + over_by - rest)])
    data.pop("_trade_search_exact_memo", None)
    return data


def deal(data, sends, gets, salaries):
    for pid, salary in salaries.items():
        set_contract(data, pid, [(SEASON, salary)])
    return tx.TradeProposal(id="p", from_team_id="a", to_team_id="b", from_assets=[P(x) for x in sends],
                            to_assets=[P(x) for x in gets], date="2027-01-31", status="proposed", source_ids=[],
                            notes="")


def issue(data, proposal):
    return tx.salary_matching_issue(data, proposal, tx.default_transaction_model_config())


class FitTests(unittest.TestCase):
    def test_each_arrival_fits_one_salary(self):
        def fits(out, back, spare=0.0):
            return tx.fits_without_combining([x * M for x in out], [x * M for x in back], lambda s: s, spare)
        self.assertTrue(fits([20, 10], [20, 10]))
        self.assertTrue(fits([20, 3], [11, 9]))   # two for one salary
        self.assertTrue(fits([20, 3], [20]))      # the spare goes for nothing
        self.assertFalse(fits([20, 3], [23]))
        self.assertFalse(fits([20, 10], [15, 15]))
        self.assertTrue(fits([20], [20.2], 250_000))
        self.assertFalse(fits([20], [20.3], 250_000))


class SecondApronTests(unittest.TestCase):
    def test_over_the_line_two_salaries_cannot_match_one(self):
        data = team(10 * M)
        found = issue(data, deal(data, ["a7", "a8"], ["b0"], {"b0": 23 * M}))
        self.assertIn("can't add salaries together", found)
        self.assertIn("at least $22.8M", found)

    def test_over_the_line_one_salary_may_match_alone_or_bring_two(self):
        data = team(10 * M)
        self.assertIsNone(issue(data, deal(data, ["a7", "a8"], ["b0"], {"b0": 12 * M})))
        data = team(10 * M)
        self.assertIsNone(issue(data, deal(data, ["a7"], ["b0", "b1"], {"b0": 7 * M, "b1": 5 * M})))

    def test_adding_salary_over_the_line_says_how_to_get_it_done(self):
        data = team(10 * M)
        found = issue(data, deal(data, ["a7"], ["b0"], {"b0": 14 * M}))
        self.assertIn("can't take back more salary than it sends", found)
        self.assertIn("Send out $1.8M more, or finish $12.0M lower.", found)

    def test_following_the_advice_always_works(self):
        """Review finding 6: two $12M men for $12.26M said "at least $12.0M", which both already make."""
        for back in (12.26, 12.2501, 12.349, 12.35, 13.0):
            data = team(15 * M)
            found = issue(data, deal(data, ["a7", "a8"], ["b0"], {"b0": back * M}))
            need, under = (float(part.split("M")[0]) for part in found.split("$")[1:3])
            self.assertGreater(need * M, 12 * M)
            data = team(15 * M)
            self.assertIsNone(issue(data, deal(data, ["a7"], ["b0"], {"a7": need * M, "b0": back * M})), back)
            data = team((15 - under) * M)
            self.assertIsNone(issue(data, deal(data, ["a7", "a8"], ["b0"], {"b0": back * M})), back)
        for back in (12.26, 12.31, 14.0):
            data = team(15 * M)
            found = issue(data, deal(data, ["a7"], ["b0"], {"b0": back * M}))
            if back == 12.26:
                self.assertIn("Send out $0.1M more", found)
            more, lower = (float(part.split("M")[0]) for part in found.split("$")[1:3])
            data = team(15 * M)
            self.assertIsNone(issue(data, deal(data, ["a7"], ["b0"], {"a7": (12 + more) * M, "b0": back * M})), back)
            data = team((15 - lower) * M)
            self.assertIsNone(issue(data, deal(data, ["a7"], ["b0"], {"b0": back * M})), back)

    def test_getting_under_the_line_lifts_the_ban_and_hard_caps(self):
        data = team(M)  # $1M over; sends $24M, takes $22M: ends $1M under
        proposal = deal(data, ["a7", "a8"], ["b0"], {"b0": 22 * M})
        self.assertIsNone(issue(data, proposal))
        save = {"meta": {"season": "2026-27"}, "state": {"current_date": "2027-01-31"}}
        tx.hard_cap_combiners(save, data, proposal, "2027-01-31")
        self.assertEqual("second_apron", cap_ledger.hard_cap(save, "a", SEASON)["level"])
        self.assertIsNone(cap_ledger.hard_cap(save, "b", SEASON))

    def test_under_the_line_one_salary_each_brings_no_hard_cap(self):
        data = team(-10 * M)
        self.assertEqual([], tx.teams_that_combine(data, deal(data, ["a7"], ["b0"], {"b0": 14 * M})))

    def test_a_three_team_trade_is_held_to_it(self):
        data = team(10 * M)
        set_contract(data, "b0", [(SEASON, 23 * M)])
        proposal = {"transfers": [
            {"from_team_id": "a", "to_team_id": "c", "assets": [P("a7"), P("a8")]},
            {"from_team_id": "b", "to_team_id": "a", "assets": [P("b0")]},
            {"from_team_id": "c", "to_team_id": "b", "assets": [P("c0")]}]}
        self.assertEqual(["a"], [t for t in tx.teams_that_combine(data, proposal) if t == "a"])


if __name__ == "__main__":
    unittest.main()
