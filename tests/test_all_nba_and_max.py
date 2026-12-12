"""ALL-NBA-AND-MAX: the All-NBA vote weighs how good a player is, and an older All-NBA player who isn't one of the
league's best is paid what real ones got rather than the max (docs/agents/tasks/all-nba-and-max.md)."""
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai as ca
from nba_gm_data import max_contracts as mc
from nba_gm_data.cap_rules import cap_lines_for_season
from nba_gm_data.dashboard_metrics import (
    ALL_NBA_QUALITY_CENTRE, ALL_NBA_QUALITY_WEIGHT, all_nba_base_score, all_nba_quality_credit, game_score_per_game,
    mvp_base_score,
)


def line(points=1800, fga=1400, fgm=660, fta=420, ftm=340, rebounds=620, assists=500, steals=65, blocks=25,
         turnovers=210, games=81):
    return {"games": games, "points": points, "fga": fga, "fgm": fgm, "fta": fta, "ftm": ftm, "rebounds": rebounds,
            "assists": assists, "steals": steals, "blocks": blocks, "turnovers": turnovers}


class AllNbaScoreTests(unittest.TestCase):
    def test_the_rating_credit(self):
        self.assertEqual(all_nba_quality_credit(ALL_NBA_QUALITY_CENTRE), 0.0)
        self.assertAlmostEqual(all_nba_quality_credit(ALL_NBA_QUALITY_CENTRE + 5), 5 * ALL_NBA_QUALITY_WEIGHT)
        self.assertAlmostEqual(all_nba_quality_credit(60.0), -10 * ALL_NBA_QUALITY_WEIGHT)
        totals = line()
        self.assertAlmostEqual(all_nba_base_score(totals, 0.6, 75.0), mvp_base_score(totals, 0.6) + all_nba_quality_credit(75.0))

    def test_a_better_player_beats_a_bigger_box_score_on_the_same_team(self):
        # The Randle case: 2-3 more Game Score a game than a teammate rated ten points higher. Box score alone (the MVP
        # score) prefers him; All-NBA voters prefer the better player.
        box = line(points=1850, fgm=690)
        better = line(points=1650, fgm=610, rebounds=560)
        self.assertGreater(game_score_per_game(box) - game_score_per_game(better), 1.5)
        self.assertGreater(mvp_base_score(box, 0.646), mvp_base_score(better, 0.646))
        self.assertGreater(all_nba_base_score(better, 0.646, 70.5), all_nba_base_score(box, 0.646, 60.5))

    def test_production_still_counts_most(self):
        # A rating edge doesn't beat a much bigger season: 9 points of Game Score against 6 rating points.
        star_season = line(points=2500, fgm=900, assists=650)
        self.assertGreater(game_score_per_game(star_season) - game_score_per_game(line()), 6.0)
        self.assertGreater(all_nba_base_score(star_season, 0.6, 66.0), all_nba_base_score(line(), 0.6, 72.0))


class OlderAwardMaxTests(unittest.TestCase):
    def test_an_award_commands_the_max_past_31_only_for_the_best_20(self):
        self.assertTrue(mc.award_commands_max({"age": 27}, True, 76))      # younger: any rank
        self.assertTrue(mc.award_commands_max({"age": 31}, True, 59))      # 31 is not past 31
        self.assertFalse(mc.award_commands_max({"age": 33}, True, 59))     # Randle
        self.assertTrue(mc.award_commands_max({"age": 33}, True, 7))       # Giannis
        self.assertTrue(mc.award_commands_max({"age": 32}, True, 20))
        self.assertFalse(mc.award_commands_max({"age": 32}, True, 21))
        self.assertTrue(mc.award_commands_max({"age": 33}, True, None))    # no league ranking at hand
        self.assertFalse(mc.award_commands_max({"age": 27}, False, 3))

    def test_standing(self):
        standing = lambda tier, age, rank: mc.max_star_standing(tier, {"age": age}, {}, award_star=True, rank=rank)  # noqa: E731
        self.assertIsNone(standing("high_end_starter", 33, 59))
        self.assertEqual(standing("high_end_starter", 30, 76), "award")
        self.assertEqual(standing("high_end_starter", 33, 7), "award")
        self.assertEqual(standing("all_star_core", 33, 40), "tier")       # his market tier still counts, by value
        # OLDER-AWARD-RULES: past 33 only the league's 20 best keep the max rules (real older stars got the max)
        self.assertEqual(standing("high_end_starter", 36, 5), "award")
        self.assertIsNone(standing("high_end_starter", 36, 25))
        self.assertIsNone(standing("all_star_core", 36, 25))              # past 33 his market tier alone doesn't
        self.assertIsNone(mc.max_star_standing("high_end_starter", {"age": 37}, {"health_risk": 25}, award_star=True,
                                               rank=5))                   # the health rule still holds

    def test_the_older_award_floor(self):
        self.assertEqual(mc.older_award_floor_share({"age": 33}, {}, True), mc.OLDER_AWARD_SHARE)
        self.assertEqual(mc.older_award_floor_share({"age": 36}, {"health_risk": 8}, True), mc.OLDER_AWARD_SHARE)
        self.assertIsNone(mc.older_award_floor_share({"age": 31}, {}, True))
        self.assertIsNone(mc.older_award_floor_share({"age": 33}, {}, False))
        self.assertIsNone(mc.older_award_floor_share({"age": 33}, {"health_risk": 25}, True))
        # OLDER-AWARD-RULES: past 33 only in the year right after his award season
        self.assertIsNone(mc.older_award_floor_share({"age": 36}, {}, True, award_last_season=False))
        self.assertEqual(mc.older_award_floor_share({"age": 33}, {}, True, award_last_season=False), mc.OLDER_AWARD_SHARE)

    def test_award_in_last_season_reads_the_saves_own_awards(self):
        player = {"id": "p_old", "name": "Older Forward"}
        save = {"state": {"current_date": "2028-06-20"},
                "league_awards": [{"player_id": "p_old", "season": "2027-28", "award": "ALL_NBA_3"}]}
        self.assertTrue(mc.award_in_last_season(save, player, 2028))
        save["state"]["current_date"] = "2029-06-20"                     # a season later: not the last one
        self.assertFalse(mc.award_in_last_season(save, player, 2029))
        save["league_awards"][0]["award"] = "DPOY"
        save["league_awards"][0]["season"] = "2028-29"
        self.assertTrue(mc.award_in_last_season(save, player, 2029))
        # the median of the real older All-NBA deals outside the best: Gobert 65%, Paul 68%, Harden 72%
        self.assertAlmostEqual(mc.OLDER_AWARD_SHARE, 0.68)


class OlderAwardPriceTests(unittest.TestCase):
    """Julius Randle in the user's save, June 2028: 33, ranked 59th, his value $37.1M, his 35% max $65.7M."""

    maximum = 65.7

    def ask(self, age=33, rank=59, uncapped=37.1, award=True, tier="high_end_starter", last_season=True, health=4):
        player = {"id": "r", "name": "Older Forward", "age": age, "minutes_projection": 34}
        quote = {"tier": tier, "uncapped": uncapped, "maximum": self.maximum, "valuation": {"health_risk": health},
                 "player": player, "rank": rank}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=award), \
             patch("nba_gm_data.max_contracts.award_in_last_season", return_value=award and last_season):
            return ca.star_market_ask_millions({}, player, "2028-29", save={})

    def test_randle_is_paid_like_real_older_all_nba_players_not_the_max(self):
        self.assertEqual(self.ask(), round(mc.OLDER_AWARD_SHARE * self.maximum, 1))    # $44.7M, was $65.7M

    def test_true_stars_and_younger_all_nba_players_keep_the_max(self):
        self.assertEqual(self.ask(rank=7), self.maximum)
        self.assertEqual(self.ask(age=30, rank=76), self.maximum)

    def test_never_below_his_own_value_and_no_floor_without_the_award(self):
        self.assertEqual(self.ask(uncapped=55.0), 55.0)
        self.assertEqual(self.ask(award=False), 37.1)

    def test_past_33_the_floor_only_right_after_the_award(self):
        # Chris Paul and James Harden were 36 when they signed for 68-72% of their max, the summer after All-NBA.
        self.assertEqual(self.ask(age=36, uncapped=28.1), round(mc.OLDER_AWARD_SHARE * self.maximum, 1))
        self.assertEqual(self.ask(age=36, uncapped=28.1, award=False), 28.1)
        # Kevin Durant in the baseline, June 2028: 40, 98th, All-NBA one and two seasons back: his own price
        self.assertEqual(self.ask(age=40, rank=98, uncapped=27.4, last_season=False), 27.4)
        # from 31 to 33 the floor stays whenever he meets the award test
        self.assertEqual(self.ask(age=33, last_season=False), round(mc.OLDER_AWARD_SHARE * self.maximum, 1))

    def test_older_stars_among_the_best_20_keep_the_max(self):
        # OLDER-AWARD-RULES: Kawhi Leonard at 37, 15th, asked $45.0M (68%); real older stars of that standing got
        # 91-108% of their max (LeBron, Curry, Leonard).
        self.assertEqual(self.ask(age=37, rank=15, uncapped=45.0, award=False), self.maximum)
        self.assertEqual(self.ask(age=37, rank=15, uncapped=45.0, award=False, health=25), 45.0)   # the health rule
        self.assertEqual(self.ask(age=37, rank=25, uncapped=40.0, award=False), 40.0)   # 21st on: ordinary formula

    def test_an_extension_is_the_floor_as_a_rising_deal_not_a_max_deal(self):
        season = "2029-30"
        maximum = cap_lines_for_season(season)["salary_cap"] / 1e6 * 0.35
        player = {"id": "r", "name": "Older Forward", "age": 33, "draft_year": 2014, "minutes_projection": 34,
                  "team_id": "team_bos"}
        contract = {"seasons": [{"season": "2028-29", "salary": 60_000_000}]}   # 140% of it clears his max
        quote = {"tier": "high_end_starter", "uncapped": 0.55 * maximum, "maximum": maximum,
                 "valuation": {"health_risk": 4}, "player": player, "rank": 59}
        with patch.object(ca, "contract_model_quote", return_value=quote), \
             patch.object(ca, "open_market_price_millions", return_value=0.55 * maximum), \
             patch("nba_gm_data.max_contracts.recent_award_star", return_value=True):
            priced = ca.extension_price({}, player, contract, season, "veteran", save={}, team_id="team_bos",
                                        signing_season="2028-29")
            quote["rank"] = 12
            star = ca.extension_price({}, player, contract, season, "veteran", save={}, team_id="team_bos",
                                      signing_season="2028-29")
        self.assertFalse(priced["max_deal"])
        self.assertEqual(priced["reference"], "rising")
        self.assertAlmostEqual(priced["price_millions"], round(mc.OLDER_AWARD_SHARE * maximum, 2), places=1)
        self.assertTrue(star["max_deal"])
        self.assertAlmostEqual(star["price_millions"], round(maximum, 2), places=1)

    def test_an_older_stars_extension(self):
        # OLDER-AWARD-RULES: Leonard at 37 and 15th extends at his max; at 36 and 46th, a season after his last
        # All-NBA team, a player gets no floor.
        season = "2029-30"
        maximum = cap_lines_for_season(season)["salary_cap"] / 1e6 * 0.35
        player = {"id": "k", "name": "Older Star", "age": 37, "draft_year": 2011, "minutes_projection": 30,
                  "team_id": "team_tor"}
        contract = {"seasons": [{"season": "2028-29", "salary": 60_000_000}]}
        quote = {"tier": "high_end_starter", "uncapped": 0.68 * maximum, "maximum": maximum,
                 "valuation": {"health_risk": 6}, "player": player, "rank": 15}

        def price(rank, award, last_season):
            quote["rank"] = rank
            with patch.object(ca, "contract_model_quote", return_value=quote), \
                 patch.object(ca, "open_market_price_millions", return_value=0.45 * maximum), \
                 patch("nba_gm_data.max_contracts.recent_award_star", return_value=award), \
                 patch("nba_gm_data.max_contracts.award_in_last_season", return_value=last_season):
                return ca.extension_price({}, player, contract, season, "veteran", save={}, team_id="team_tor",
                                          signing_season="2028-29")

        star = price(15, False, False)
        self.assertTrue(star["max_deal"])
        self.assertAlmostEqual(star["price_millions"], round(maximum, 2), places=1)
        older = price(46, True, False)
        self.assertFalse(older["max_deal"])
        self.assertLess(older["price_millions"], mc.OLDER_AWARD_SHARE * maximum - 1.0)
        right_after = price(46, True, True)
        self.assertAlmostEqual(right_after["price_millions"], round(mc.OLDER_AWARD_SHARE * maximum, 2), places=1)


if __name__ == "__main__":
    unittest.main()
