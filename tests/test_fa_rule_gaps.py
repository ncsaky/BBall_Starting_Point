"""Free-agency rule gaps found in the 2026-11-27 UI pass: a camp invite (Exhibit 10), and likewise a two-way deal, was
accepted by any free agent, and "the most you can pay" could be a salary no legal route accepted (camp.refusal,
two_way.refusal, cap_ledger.most_payable, app_actions.free_agent_legal_terms)."""
from __future__ import annotations

import unittest
from datetime import date, timedelta
from unittest.mock import patch

from nba_gm_data import app_actions as aa, camp, cap_ledger as cl, offer_sheets as os_, two_way as tw
from tests.test_offer_sheets import rfa, world as sheet_world
from tests.test_roster_edge import SEASON, player, world

TODAY = "2027-08-01"


def opening(test):
    patcher = patch.object(camp, "opening_night", return_value="2027-10-21")
    patcher.start()
    test.addCleanup(patcher.stop)


def asking(save: dict, pid: str, millions: float) -> None:
    save.setdefault("free_agency_state", {}).setdefault("player_asks_millions", {})[pid] = millions


class CampDealsNeedNoMarket(unittest.TestCase):
    def setUp(self):
        opening(self)
        self.league, self.save = world(count=14)
        self.target = player(self.league, "fa_0")
        self.minimum = cl.minimum_salary(SEASON, cl.years_of_service(self.target, SEASON)) / 1e6

    def refused(self, words: str) -> None:
        quote = camp.invite_quote(self.league, self.save, self.target, "t", TODAY)
        self.assertFalse(quote["ok"])
        self.assertIn(words, quote["reason"])
        with self.assertRaisesRegex(ValueError, "turns it down"):
            camp.invite(self.league, self.save, self.target, "t", when=TODAY, by="user")
        self.assertNotIn("fa_0", self.save["roster_overrides"])
        self.assertIn("fa_0", self.save["free_agent_player_ids"])
        # The free-agency screen shows the same answer.
        payroll = cl.team_payroll(self.league, self.save, "t", SEASON)
        with patch.object(camp, "camp_open", return_value=True):
            context = aa.roster_edge_room_context(self.league, self.save, "t", payroll)
        shown = aa.roster_edge_candidate_view(self.league, self.save, "t", self.target, context)["camp"]
        self.assertEqual((shown["ok"], shown["reason"]), (False, quote["reason"]))
        self.assertNotIn("fa_0", [p["id"] for p in camp.invite_candidates(self.league, self.save)],
                         "AI teams get the same answer")

    def test_an_asking_price_far_above_the_minimum(self):
        asking(self.save, "fa_0", 23.0)
        self.refused("asking $23.0M")

    def test_up_to_twice_his_minimum_he_takes_it(self):
        asking(self.save, "fa_0", round(2 * self.minimum - 0.1, 1))
        self.assertTrue(camp.invite_quote(self.league, self.save, self.target, "t", TODAY)["ok"])
        asking(self.save, "fa_0", round(2 * self.minimum + 0.2, 1))
        self.refused("minimum, not guaranteed")

    def test_without_a_stored_price_the_projected_one_counts(self):
        self.target["minutes_projection"] = 14  # priced at $6.7M, far above his minimum
        self.refused("asking $6.7M")

    def test_a_rotation_player(self):
        self.target["minutes_projection"] = 24
        asking(self.save, "fa_0", 2.0)
        self.refused("24 minutes a game")

    def test_a_standard_offer_from_another_team(self):
        self.save["free_agent_offers"] = [{"player_id": "fa_0", "team_id": "u", "status": "active",
                                           "aav_millions": 3.0}]
        self.refused("another team has offered him a standard contract")
        self.assertEqual(camp.refusal(self.league, self.save, self.target, "u"), "", "the bidder's own offer")
        self.save["free_agent_offers"][0]["status"] = "player_signed_elsewhere"
        self.assertEqual(camp.refusal(self.league, self.save, self.target, "t"), "")

    def test_ai_waves_skip_him_and_still_sign_the_others(self):
        asking(self.save, "fa_0", 23.0)
        result = camp.ai_invites(self.league, self.save, TODAY, 21, 0, seed=3)
        self.assertGreater(result["signed"], 0)
        self.assertNotIn("fa_0", [row["player_id"] for row in camp.store(self.save)["signings"]])


class TwoWaysNeedNoMarket(unittest.TestCase):
    def setUp(self):
        opening(self)
        self.league, self.save = world(count=14)
        self.target = player(self.league, "fa_0")

    def shown(self) -> dict:
        payroll = cl.team_payroll(self.league, self.save, "t", SEASON)
        context = aa.roster_edge_room_context(self.league, self.save, "t", payroll)
        return aa.roster_edge_candidate_view(self.league, self.save, "t", self.target, context)["two_way"]

    def pool(self) -> list[str]:
        return [p["id"] for p in tw.eligible_free_agents(self.league, self.save, SEASON, TODAY)]

    def test_a_player_with_a_market_turns_it_down_everywhere(self):
        self.assertTrue(tw.eligibility(self.save, self.target, "t", SEASON, today=TODAY)["ok"], "the rules allow it")
        self.assertTrue(self.shown()["ok"])
        self.assertIn("fa_0", self.pool())
        asking(self.save, "fa_0", 18.0)
        reason = tw.refusal(self.league, self.save, self.target, "t")
        self.assertIn("asking $18.0M", reason)
        self.assertIn(f"a two-way pays (${tw.pay(SEASON) / 1e6:.2f}M)", reason)
        shown = self.shown()
        self.assertEqual((shown["ok"], shown["two_years"], shown["reason"]), (False, False, reason))
        self.assertNotIn("fa_0", self.pool(), "AI teams and the roster screen's suggestions skip him")
        signed = tw.ai_fill(self.league, self.save, TODAY, 3, seed=3)
        self.assertTrue(signed)
        self.assertNotIn("fa_0", [row["player_id"] for row in signed])

    def test_the_users_signing_is_refused_with_the_reason(self):
        asking(self.save, "fa_0", 18.0)
        with patch.object(aa, "ensure_league_save_defaults", return_value=self.save), \
                patch.object(aa, "load_save", return_value=self.save), \
                patch.object(aa, "canonical_with_save", return_value=self.league):
            result = aa.roster_edge_action("two_way_sign", None, self.league, None,
                                           {"team": "T", "player_id": "fa_0"})
        self.assertEqual(result["status"], "blocked")
        self.assertIn("turns it down", result["reason"])
        self.assertFalse(tw.is_two_way(self.save, "fa_0"))

    def test_his_own_camp_deal_can_still_become_a_two_way(self):
        camp.invite(self.league, self.save, self.target, "t", when=TODAY)
        asking(self.save, "fa_0", 18.0)
        camp.convert_to_two_way(self.league, self.save, "fa_0", when="2027-10-01")
        self.assertEqual(tw.two_way_team(self.save, "fa_0"), "t")


class PlacesEmptyAfterOpeningNightAreFilled(unittest.TestCase):
    def setUp(self):
        self.league, self.save = world(today="2027-10-21", phase="regular_season", count=14)
        self.save["meta"]["season"] = SEASON
        self.save["season_schedules"] = {SEASON: {"games": [{"phase": "regular", "gameDate": "2027-10-21"},
                                                           {"phase": "regular", "gameDate": "2028-04-12"}]}}

    def run_days(self, first: str, last: str) -> None:
        day = date.fromisoformat(first)
        while day <= date.fromisoformat(last):
            self.save["state"]["current_date"] = day.isoformat()
            tw.daily({}, self.save, day.isoformat(), lambda: self.league, seed=3)
            day += timedelta(days=1)

    def test_filled_on_the_first_monday_a_week_later(self):
        self.run_days("2027-10-21", "2027-10-31")
        self.assertEqual(tw.team_two_ways(self.save, "t"), [], "a week must pass first")
        self.run_days("2027-11-01", "2027-11-01")
        self.assertEqual(len(tw.team_two_ways(self.save, "t")), 3)
        self.assertNotIn("t", tw.store(self.save)["open_since"])

    def test_the_users_places_are_left_alone(self):
        self.save["meta"]["user_team_id"] = "t"
        self.run_days("2027-10-21", "2027-11-15")
        self.assertEqual(tw.team_two_ways(self.save, "t"), [])
        self.assertTrue(tw.team_two_ways(self.save, "u"), "the AI team fills")

    def test_a_player_with_a_market_still_says_no(self):
        for pid in list(self.save["free_agent_player_ids"]):
            asking(self.save, pid, 18.0)
        self.run_days("2027-10-21", "2027-11-15")
        self.assertEqual(tw.contracts(self.save), {})
        self.assertIn("t", tw.store(self.save)["open_since"], "it keeps looking")

    def test_nothing_after_march_4(self):
        self.run_days("2028-03-06", "2028-03-31")
        self.assertEqual(tw.contracts(self.save), {})


class MostYouCanPayIsLegal(unittest.TestCase):
    def terms(self, league: dict, save: dict, who: dict, team: str = "t") -> tuple[float, dict]:
        payroll = cl.team_payroll(league, save, team, SEASON, include_reservations=True)
        floors = {"rule": {"ask_millions": 20.0}, "default": {"guaranteed": 20.0}}
        record = next(t for t in league["teams"] if t["id"] == team)
        return aa.free_agent_legal_terms(league, save, who, record, payroll, floors)["most_you_can_pay_millions"], payroll

    def accepted(self, league: dict, save: dict, who: dict, millions: float, team: str = "t") -> bool:
        return any(cl.quote(league, save, team, who, millions * 1e6, years, season=SEASON)["ok"] for years in (1, 2))

    def team_at(self, over_first_apron: float) -> tuple[dict, dict, dict]:
        apron = cl.cap_lines_for_season(SEASON)["first_apron"]
        league, save = world(count=14, payroll=apron + over_first_apron)
        who = {"id": "star", "name": "Star", "team_id": None, "age": 27, "draft_year": 2019, "minutes_projection": 30}
        league["players"].append(who)
        save["free_agent_player_ids"].append("star")
        return league, save, who

    def test_over_the_first_apron_the_full_mid_level_is_not_offered(self):
        league, save, who = self.team_at(2e6)
        most, payroll = self.terms(league, save, who)
        self.assertGreater(payroll["exceptions"]["non_taxpayer_mle"]["balance"], cl.exception_amount("taxpayer_mle", SEASON))
        self.assertLessEqual(most * 1e6, cl.exception_amount("taxpayer_mle", SEASON))
        self.assertGreater(most * 1e6, cl.exception_amount("taxpayer_mle", SEASON) - 100_000, "the taxpayer mid-level")
        self.assertTrue(self.accepted(league, save, who, most))
        self.assertFalse(self.accepted(league, save, who, most + 0.1), "and nothing larger is")

    def test_room_under_the_apron_limits_the_full_mid_level(self):
        # $10.35M under the first apron: less than the full mid-level, more than the smaller exceptions.
        league, save, who = self.team_at(-10.35e6)
        most, _ = self.terms(league, save, who)
        self.assertEqual(most, 10.3, "rounded down to the $0.1M steps offers are made in")
        self.assertTrue(self.accepted(league, save, who, most))
        self.assertFalse(self.accepted(league, save, who, most + 0.1))

    def test_past_every_line_only_the_minimum_is_left(self):
        league, save, who = self.team_at(60e6)
        most, _ = self.terms(league, save, who)
        self.assertAlmostEqual(most, cl.minimum_salary(SEASON, cl.years_of_service(who, SEASON)) / 1e6, places=3)
        self.assertTrue(self.accepted(league, save, who, most))

    def test_a_hard_cap_limits_bird_rights(self):
        league, save, _ = self.team_at(-15e6)
        mine = player(league, "t_0")
        mine.update(team_id=None)
        bird = {"level": "full", "limit": 40e6, "previous_salary": 20e6, "max_years": 5, "raise": 0.08}
        cl.trigger_hard_cap(save, "t", SEASON, "first_apron", "test")
        payroll = cl.team_payroll(league, save, "t", SEASON)
        ceiling = float(payroll["hard_cap"]["amount"]) - payroll["apron_payroll"]
        self.assertLess(ceiling, 40e6)
        most = aa.most_payable_salary(league, save, mine, {"id": "t", "abbrev": "T"}, payroll, bird)
        self.assertLessEqual(most, ceiling + 1)
        self.assertGreater(most, ceiling - 2_000)

    def test_a_restricted_free_agent_is_limited_to_a_legal_offer_sheet(self):
        league, save = sheet_world()
        who = rfa(league)
        most, _ = self.terms(league, save, who, team="b")
        sheet = os_.sheet_terms(save, who, most * 1e6, 3, season=SEASON)
        self.assertTrue(sheet["ok"], sheet)
        self.assertTrue(os_.bidder_quote(league, save, "b", who, sheet)["ok"])
        over = os_.sheet_terms(save, who, (most + 0.1) * 1e6, 3, season=SEASON)
        self.assertFalse(over["ok"] and os_.bidder_quote(league, save, "b", who, over)["ok"])


if __name__ == "__main__":
    unittest.main()
