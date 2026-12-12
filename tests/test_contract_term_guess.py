"""CONTRACT-TERM-GUESS: the contract model prices a rotation or depth player whose deal length is unknown at the years
the typical free agent of his age wants at his two-year price (the real-deal fit, contract_ai.CONTRACT_YEARS_FIT), not
the old fixed-dollar rule ($18M: 4 years, $8M: 3, else 2)."""
import math
import unittest

from nba_gm_data import contract_ai
from nba_gm_data.cap_rules import cap_lines_for_season

SEASON = "2028-29"


def cap_millions(season=SEASON):
    return cap_lines_for_season(season)["salary_cap"] / 1_000_000


class TermGuessTests(unittest.TestCase):
    def test_the_guess_is_the_typical_free_agents_wanted_years(self):
        """The middle lean, not restricted: the same rule free agents use (market_offer_preferred_years)."""
        for age in (21, 24, 27, 30, 33, 36, 39):
            for share in (0.012, 0.03, 0.05, 0.07, 0.1, 0.15, 0.25, 0.32):
                price = round(share * cap_millions(), 1)
                self.assertEqual(
                    contract_ai.model_term_guess(age, price, SEASON, service=6),
                    contract_ai.market_offer_preferred_years(age, price, SEASON, service=6, restricted=False, lean=0.5),
                    (age, share))

    def test_a_rotation_price_is_a_two_year_deal(self):
        """Most rotation players' two-year prices are 4-6% of the cap: the fit's typical 27-year-old wants two years
        there (the old rule guessed three from $8M)."""
        cap = cap_millions()
        for share in (0.03, 0.045, 0.06):
            self.assertEqual(contract_ai.model_term_guess(27, share * cap, SEASON, service=6), 2, share)
        self.assertEqual(contract_ai.model_term_guess(27, 0.065 * cap, SEASON, service=6), 3)
        self.assertEqual(contract_ai.model_term_guess(27, 0.30 * cap, SEASON, service=6), 4)

    def test_longer_with_price_shorter_with_age(self):
        cap = cap_millions()
        for age in (23, 27, 31, 34):
            guesses = [contract_ai.model_term_guess(age, s * cap, SEASON, service=6)
                       for s in (0.02, 0.05, 0.08, 0.12, 0.2, 0.3)]
            self.assertEqual(guesses, sorted(guesses), age)
        for share in (0.05, 0.1, 0.2, 0.3):
            guesses = [contract_ai.model_term_guess(age, share * cap, SEASON, service=6) for age in (23, 27, 31, 34)]
            self.assertEqual(guesses, sorted(guesses, reverse=True), share)

    def test_age_limits_stay(self):
        cap = cap_millions()
        self.assertLessEqual(contract_ai.model_term_guess(35, 0.3 * cap, SEASON, service=14), 2)
        self.assertEqual(contract_ai.model_term_guess(38, 0.3 * cap, SEASON, service=17), 1)

    def test_a_price_at_his_minimum_is_a_one_year_deal(self):
        floor = contract_ai.free_agent_salary_bounds_millions(SEASON, 5)[0]
        self.assertEqual(contract_ai.model_term_guess(30, floor, SEASON, service=5), 1)

    def test_a_share_of_the_cap_not_dollars(self):
        """The same dollars buy a shorter deal once the cap has grown."""
        later = "2033-34"
        self.assertGreater(cap_millions(later), cap_millions())
        price = 0.064 * cap_millions()
        self.assertEqual(contract_ai.model_term_guess(27, price, SEASON, service=6), 3)
        self.assertEqual(contract_ai.model_term_guess(27, price, later, service=6), 2)

    def test_the_salary_fit_prices_an_unknown_term_at_the_guess(self):
        coefficients = contract_ai._free_agent_salary_fit()
        for value, age, service in ((44, 24, 3), (52, 27, 6), (58, 31, 10), (48, 35, 13)):
            quoted = contract_ai.free_agent_salary_fit_millions(coefficients, value, age, service, "rotation", SEASON)
            two = contract_ai.free_agent_salary_fit_millions(coefficients, value, age, service, "rotation", SEASON,
                                                             years=2)
            term = contract_ai.model_term_guess(age, two, SEASON, service=service)
            self.assertEqual(quoted, contract_ai.free_agent_salary_fit_millions(
                coefficients, value, age, service, "rotation", SEASON, years=term), (value, age))

    def test_a_three_year_guess_from_the_old_rule_now_prices_two(self):
        """A 27-year-old rotation player with a two-year price of $8-11M in 2028-29 (the old rule: three years) is
        priced at two years: about a fifth lower (the fit's 0.22 a year on the log price)."""
        coefficients = contract_ai._free_agent_salary_fit()
        cap = cap_millions()
        found = 0
        for value in range(40, 70):
            two = contract_ai.free_agent_salary_fit_millions(coefficients, value, 27, 6, "rotation", SEASON, years=2)
            if not 8.0 <= two < 0.06 * cap:
                continue
            found += 1
            three = contract_ai.free_agent_salary_fit_millions(coefficients, value, 27, 6, "rotation", SEASON, years=3)
            quoted = contract_ai.free_agent_salary_fit_millions(coefficients, value, 27, 6, "rotation", SEASON)
            self.assertEqual(quoted, two)
            self.assertAlmostEqual(three / two, math.exp(coefficients[5]), delta=0.03)
        self.assertGreater(found, 0)

    def test_the_guess_follows_the_players_real_inputs_only(self):
        """No player id: the guess is the same for every player of the same age, price and season (his own lean
        sets the years he asks for in free agency, not his market value)."""
        self.assertNotIn("player", contract_ai.model_term_guess.__code__.co_varnames)


if __name__ == "__main__":
    unittest.main()
