"""FA-CONTRACT-YEARS: the years a free agent wants come from a fit on real deals (contract_ai.wanted_contract_years):
his price as a share of the cap, his age, a deal at the minimum and restricted status, with each player's own lean
toward long deals (the draw behind his "security" priority) placing him in the real spread."""
import math
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai, play
from nba_gm_data.cap_rules import cap_lines_for_season

LEANS = [(k + 0.5) / 13 for k in range(13)]   # every value contract_years_lean takes


def years(share, age=27.0, *, minimum=False, restricted=False, lean=0.5):
    return contract_ai.wanted_contract_years(age, share, minimum=minimum, restricted=restricted, lean=lean)


def fitted_probabilities(share, age, *, minimum=False, restricted=False):
    """The ordered fit's own probabilities of 1, 2, 3 and 4+ years, before the age limits."""
    w_min, w_share, w_old, w_young, w_restricted = contract_ai.CONTRACT_YEARS_FIT
    score = (w_min * minimum + (0.0 if minimum else w_share * math.log(share / contract_ai.CONTRACT_YEARS_SHARE_BASE))
             + w_old * max(0.0, age - 30) / 5 + w_young * max(0.0, 26 - age) / 5 + w_restricted * restricted)
    cum = [1 / (1 + math.exp(score - cut)) for cut in contract_ai.CONTRACT_YEARS_CUTS] + [1.0]
    return [cum[0], cum[1] - cum[0], cum[2] - cum[1], cum[3] - cum[2]]


class WantedYearsTests(unittest.TestCase):
    def test_a_higher_price_wants_a_longer_deal(self):
        shares = (0.015, 0.03, 0.05, 0.08, 0.12, 0.2, 0.3)
        for lean in LEANS:
            got = [years(s, lean=lean) for s in shares]
            self.assertEqual(got, sorted(got), lean)
        self.assertEqual([years(s) for s in shares], [2, 2, 2, 3, 3, 3, 4])

    def test_a_minimum_deal_is_one_or_two_years(self):
        for age in (22, 26, 30, 34):
            got = [years(0.01, age, minimum=True, lean=lean) for lean in LEANS]
            self.assertLessEqual(max(got), 2, age)
            self.assertGreaterEqual(got.count(1), 8, age)   # real minimum deals: 78% one year
        self.assertEqual(years(0.01, 30, minimum=True), 1)

    def test_older_players_want_fewer_years(self):
        for lean in LEANS:
            for share in (0.04, 0.1, 0.25):
                self.assertLessEqual(years(share, 34, lean=lean), years(share, 28, lean=lean))
                self.assertLessEqual(years(share, 35, lean=lean), 2)
                self.assertEqual(years(share, 38, lean=lean), 1)

    def test_restricted_free_agents_want_longer_deals(self):
        longer = 0
        for lean in LEANS:
            plain, restricted = years(0.03, 23, lean=lean), years(0.03, 23, restricted=True, lean=lean)
            self.assertGreaterEqual(restricted, plain)
            longer += restricted > plain
        self.assertGreaterEqual(longer, 5)

    def test_the_leans_spread_players_like_the_real_deals(self):
        """Across the 13 leans the shares of 1-4 years follow the fit's own probabilities (real players at the same
        price and age differ), within the steps of a 13-level draw."""
        for share, age, minimum, restricted in ((0.04, 27, False, False), (0.1, 29, False, False),
                                                (0.25, 26, False, False), (0.02, 31, True, False),
                                                (0.05, 23, False, True)):
            got = [years(share, age, minimum=minimum, restricted=restricted, lean=lean) for lean in LEANS]
            spread = [got.count(k) / len(got) for k in (1, 2, 3, 4)]
            for have, want in zip(spread, fitted_probabilities(share, age, minimum=minimum, restricted=restricted)):
                self.assertAlmostEqual(have, want, delta=0.08, msg=(share, age, minimum, restricted, spread))

    def test_the_lean_is_the_draw_behind_his_security_priority(self):
        for player_id in ("player_bos-jayson-tatum", "player_chi-buddy-hield", "p", "generated_2031_17"):
            shift = contract_ai.deterministic_rating_shift(player_id, "contract_preferences")[3]
            self.assertAlmostEqual(contract_ai.contract_years_lean(player_id), (shift + 6.5) / 13)
            self.assertIn(round(contract_ai.contract_years_lean(player_id), 6), [round(v, 6) for v in LEANS])


class MarketYearsTests(unittest.TestCase):
    def test_the_rule_reads_the_share_of_the_cap_not_dollars(self):
        for season in ("2027-28", "2031-32"):
            cap = cap_lines_for_season(season)["salary_cap"] / 1e6
            self.assertEqual(contract_ai.market_offer_preferred_years(27, round(0.09 * cap, 1), season, service=6), 3)
        early, late = cap_lines_for_season("2027-28")["salary_cap"], cap_lines_for_season("2031-32")["salary_cap"]
        self.assertGreater(late, early)
        # The same dollars are a smaller share of a later, larger cap.
        dollars = 0.055 * early / 1e6
        self.assertGreaterEqual(contract_ai.market_offer_preferred_years(27, dollars, "2027-28", service=6),
                                contract_ai.market_offer_preferred_years(27, dollars, "2031-32", service=6))

    def test_an_ask_at_his_minimum_salary_is_a_minimum_deal(self):
        floor = contract_ai.free_agent_salary_bounds_millions("2028-29", 5)[0]
        self.assertEqual(contract_ai.market_offer_preferred_years(30, floor, "2028-29", service=5), 1)
        self.assertEqual(contract_ai.market_offer_preferred_years(30, floor + 0.1, "2028-29", service=5), 2)

    def test_the_contract_models_term_guess_is_unchanged(self):
        """The contract model keeps its own term guess (it also prices extensions and option decisions)."""
        self.assertEqual([contract_ai.model_term_guess(27, ask) for ask in (5.0, 8.0, 17.9, 18.0)], [2, 3, 3, 4])
        self.assertEqual([contract_ai.model_term_guess(age, 20.0) for age in (34, 35, 38)], [4, 2, 1])
        coefficients = contract_ai._free_agent_salary_fit()
        quoted = contract_ai.free_agent_salary_fit_millions(coefficients, 52, 25, 4, "rotation", "2028-29")
        two = contract_ai.free_agent_salary_fit_millions(coefficients, 52, 25, 4, "rotation", "2028-29", years=2)
        self.assertEqual(quoted, contract_ai.free_agent_salary_fit_millions(
            coefficients, 52, 25, 4, "rotation", "2028-29", years=contract_ai.model_term_guess(25, two)))


class FreeAgencyHelperTests(unittest.TestCase):
    player = {"id": "p", "age": 23, "draft_year": 2024}
    save = {"meta": {"season": "2027-28"}, "state": {"current_date": "2028-07-02"}}

    def test_it_reads_restricted_status_and_his_lean(self):
        save = {**self.save, "offseason_decisions": {"options": {}, "qualifying_offers": {}}}
        season = play.contract_start_season_for_signing(save)
        ask = round(0.03 * cap_lines_for_season(season)["salary_cap"] / 1e6, 1)
        lean = contract_ai.contract_years_lean("p")
        plain = play.free_agency_preferred_years(self.player, ask, save)
        self.assertEqual(plain, years(ask * 1e6 / cap_lines_for_season(season)["salary_cap"], 23, lean=lean))
        with patch("nba_gm_data.offseason_decisions.restricted_player_ids", return_value={"p": "t1"}):
            restricted = play.free_agency_preferred_years(self.player, ask, save)
        self.assertEqual(restricted, years(ask * 1e6 / cap_lines_for_season(season)["salary_cap"], 23,
                                           restricted=True, lean=lean))

    def test_reading_his_years_writes_nothing_to_the_save(self):
        save = {key: dict(value) for key, value in self.save.items()}
        play.free_agency_preferred_years(self.player, 5.0, save)
        self.assertEqual(save, self.save)


if __name__ == "__main__":
    unittest.main()
