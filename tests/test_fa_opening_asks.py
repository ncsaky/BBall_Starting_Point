"""FA-OPENING-ASKS: the free-agency room's opening ask for a player outside the league's top 60 starts from what real
players of his standing, last season's minutes a game and age signed for, plus a margin (play.opening_market); the June
re-signing price reads last season's minutes a game, not his projected minutes (save.annotate_star_asks)."""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai, play, save as sv, summer_plans
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.cap_rules import cap_lines_for_season
from nba_gm_data.transactions import with_transaction_context

ROOT = Path(__file__).resolve().parents[1]


class MarginTests(unittest.TestCase):
    player = {"id": "p", "age": 27, "minutes_projection": 26.0, "draft_year": 2020}

    def price(self, *, margin, ask=40.0):
        with patch.object(contract_ai, "open_market_price_millions", return_value=ask), \
                patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            return contract_ai.re_signing_role_price_millions({}, self.player, "2028-29", 180, save={}, margin=margin)

    def test_the_margin_multiplies_the_real_price(self):
        cap = cap_lines_for_season("2028-29")["salary_cap"]
        real = contract_ai.standing_role_share(180, 26.0, 27.0) * cap / 1e6
        self.assertAlmostEqual(self.price(margin=1.0), round(real, 1), places=6)
        self.assertAlmostEqual(self.price(margin=contract_ai.OPENING_ASK_MARGIN),
                               round(real * contract_ai.OPENING_ASK_MARGIN, 1), places=6)

    def test_never_above_his_contract_model_ask(self):
        real = self.price(margin=1.0)
        self.assertEqual(self.price(margin=contract_ai.OPENING_ASK_MARGIN, ask=real + 0.3), real + 0.3)

    def test_a_modest_margin(self):
        self.assertGreater(contract_ai.OPENING_ASK_MARGIN, 1.0)
        self.assertLessEqual(contract_ai.OPENING_ASK_MARGIN, 1.2)

    def test_the_summer_price_passes_the_margin_on(self):
        save = {"state": {"phase": "free_agency"}, "player_season_stats": {"p": {"games": 50, "minutes": 1100.0}}}
        with patch.object(contract_ai, "on_court_rank", return_value=180), \
                patch.object(contract_ai, "re_signing_role_price_millions", return_value=7.0) as price:
            contract_ai.summer_role_price_millions({}, save, self.player, "2028-29", margin=1.1)
        self.assertEqual(price.call_args.kwargs, {"minutes": 22.0, "margin": 1.1})


class OpeningMarketTests(unittest.TestCase):
    save = {"meta": {"season": "2027-28"}, "state": {"current_date": "2028-06-30"}}
    player = {"id": "a", "draft_year": 2022, "minutes_projection": 22.0, "age": 26}
    research = {"projected_aav_millions": 16.0}

    def market(self, *, summer=None, standing=None, save=None):
        with patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=standing), \
                patch.object(contract_ai, "summer_role_price_millions", return_value=summer) as price:
            return play.opening_market({}, save or self.save, self.player, self.research), price

    def test_past_60_the_research_figure_gives_way_to_the_real_price_plus_the_margin(self):
        market, price = self.market(summer=7.3)
        self.assertEqual((market["projected_aav_millions"], market["ask_source"]), (7.3, "standing_fit"))
        self.assertIn("salary_bounds_millions", market)
        self.assertEqual(play.free_agency_initial_ask(self.player, market), 7.3)
        self.assertEqual(price.call_args.kwargs, {"margin": contract_ai.OPENING_ASK_MARGIN})
        self.assertEqual(price.call_args.args[3], "2028-29")   # the season his new deal starts

    def test_the_top_60_keep_their_ask(self):
        market, _ = self.market(summer=None)
        self.assertEqual(market, self.research)   # the star rules or the research figure, unchanged
        self.assertEqual(play.free_agency_initial_ask(self.player, market), 16.0)

    def test_a_restricted_free_agent_opens_at_his_qualifying_offers_market_figure(self):
        market, price = self.market(summer=7.3, standing=6.1)
        self.assertEqual((market["projected_aav_millions"], market["ask_source"]), (6.1, "restricted_standing"))
        self.assertFalse(price.called)

    def test_never_under_his_minimum(self):
        market, _ = self.market(summer=0.4)
        self.assertEqual(market["projected_aav_millions"], market["salary_bounds_millions"][0])

    def test_the_market_seeds_and_stores_the_ask(self):
        save = deepcopy(self.save)
        with patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=None), \
                patch.object(contract_ai, "summer_role_price_millions", return_value=7.3):
            ask = play.seed_free_agency_ask({}, save, self.player, self.research)
        self.assertEqual(ask, 7.3)
        self.assertEqual(save["free_agency_state"]["player_asks_millions"]["a"], 7.3)
        self.assertIn("a", save["free_agency_state"]["fitted_ask_salary_bounds_millions"])

    def test_summer_plans_price_targets_by_the_same_rule(self):
        with patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=None), \
                patch.object(contract_ai, "summer_role_price_millions", return_value=7.3):
            self.assertEqual(summer_plans.market_price_millions({}, self.save, self.player, self.research), 7.3)
            on_file = {**self.save, "free_agency_state": {"player_asks_millions": {"a": 9.9}}}
            self.assertEqual(summer_plans.market_price_millions({}, on_file, self.player, self.research), 9.9)


class RealLeagueTests(unittest.TestCase):
    """A new league (preseason 2026, 158 free agents): every free agent's opening ask, and the June price of an expiring
    player injured at the season's end."""

    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.folder = tempfile.TemporaryDirectory()
        response = dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "asks"}, root=ROOT,
                                       save_dir=Path(cls.folder.name), canonical=cls.canonical)
        cls.saved = sv.ensure_league_save_defaults(sv.load_save(response["save_path"]), cls.canonical)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def test_opening_asks_past_60_start_from_the_real_price(self):
        save = deepcopy(self.saved)
        priced = with_transaction_context(sv.canonical_with_save(self.canonical, save))
        season = play.contract_start_season_for_signing(save)
        report = play.canonical_free_agent_market_by_id(self.canonical)
        by_id = {p["id"]: p for p in priced["players"]}
        fitted = replaced = 0
        for pid in save["free_agent_player_ids"]:
            player = by_id[pid]
            old = play.free_agency_initial_ask(player, play.with_star_market_ask(priced, save, player, report.get(pid) or {}))
            ask = play.seed_free_agency_ask(priced, save, player, report.get(pid) or {})
            rank = contract_ai.on_court_rank(priced, pid)
            real = contract_ai.summer_role_price_millions(priced, save, player, season)
            if real is None:
                self.assertEqual(ask, old, pid)   # the top 60 (none in this pool) and unranked players: unchanged
                continue
            fitted += 1
            self.assertGreater(rank, 60)
            low, high = save["free_agency_state"]["fitted_ask_salary_bounds_millions"][pid]
            self.assertTrue(low <= ask <= high, pid)
            self.assertGreaterEqual(ask, real, pid)   # never under what his own team bids in July
            self.assertLessEqual(ask, round(real * contract_ai.OPENING_ASK_MARGIN, 1) + 0.15, pid)
            self.assertLessEqual(ask, contract_ai.open_market_price_millions(priced, player, season, save) + 0.05, pid)
            replaced += float((report.get(pid) or {}).get("projected_aav_millions") or 0.0) > 0 and ask != old
        self.assertGreater(fitted, 50)
        self.assertGreater(replaced, 10)   # the 2026 research figures past 60 are no longer the ask

    def test_june_prices_an_injured_regular_at_last_seasons_minutes(self):
        save = deepcopy(self.saved)
        save["state"]["phase"] = "re_signing"
        active = sv.canonical_with_save(self.canonical, save)
        contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
        priced = with_transaction_context(active)
        expiring = [p for p in active["players"] if p.get("team_id")
                    and (sv.contract_last_season(contracts.get(p["id"])) or "9999") < "2027-28"
                    and 120 <= (contract_ai.on_court_rank(priced, p["id"]) or 0) <= 400]
        self.assertTrue(expiring)
        player = expiring[0]
        player["minutes_projection"] = 0.0   # out at the season's end
        save["player_season_stats"] = {player["id"]: {"games": 64, "minutes": 1920.0}}   # 30 minutes a game
        sv.annotate_star_asks(active, contracts, "2027-28", save, self.canonical.get("free_agent_candidates"))
        rank = player["_value_rank"]
        priced = with_transaction_context(active)
        row = next(p for p in priced["players"] if p["id"] == player["id"])
        at_30 = contract_ai.re_signing_role_price_millions(priced, row, "2027-28", rank, save, minutes=30.0)
        at_0 = contract_ai.re_signing_role_price_millions(priced, row, "2027-28", rank, save, minutes=0.0)
        self.assertEqual(player["_role_price_millions"], at_30)
        self.assertGreater(at_30, at_0)

    def june_star(self, last_season_minutes: float | None, shut_down: bool = True) -> dict:
        """A top-20 player, his contract ending this season, after the June pass (save.annotate_star_asks); his coach
        shut him down for the season's end (projected 0 minutes) after ``last_season_minutes`` a game over 70 games."""
        save = deepcopy(self.saved)
        save["state"]["phase"] = "re_signing"
        priced = with_transaction_context(sv.canonical_with_save(self.canonical, save))
        star = next(p for p in sorted(priced["players"], key=lambda p: contract_ai.on_court_rank(priced, p["id"]) or 999)
                    if p.get("team_id") and contract_ai.star_market_ask_millions(priced, p, "2027-28", save=save))
        if shut_down:
            states = [s for s in save["health_states"] if s.get("player_id") != star["id"]]
            save["health_states"] = states + [{"player_id": star["id"], "availability_status": "active",
                                               "rest_shutdown": True}]
        if last_season_minutes is not None:
            save["player_season_stats"] = {star["id"]: {"games": 70, "minutes": 70 * last_season_minutes}}
        active = sv.canonical_with_save(self.canonical, save)
        contracts = {c.get("player_id"): deepcopy(c) for c in active.get("contracts", [])}
        contract = contracts.setdefault(star["id"], {"player_id": star["id"], "seasons": []})
        contract["seasons"] = [s for s in contract.get("seasons", []) if str(s.get("season")) < "2027-28"] or [
            {"season": "2026-27", "salary": 30_000_000}]
        sv.annotate_star_asks(active, contracts, "2027-28", save, self.canonical.get("free_agent_candidates"))
        return next(p for p in active["players"] if p["id"] == star["id"])

    def test_june_keeps_the_star_price_of_a_star_shut_down_at_the_seasons_end(self):
        # Indiana shut Tyrese Haliburton down in March 2029 and the June pass re-signed him at his minimum.
        healthy = self.june_star(34.0, shut_down=False)
        shut = self.june_star(34.0)
        self.assertGreaterEqual(healthy["minutes_projection"], 24.0)
        self.assertEqual(shut["minutes_projection"], 0.0)   # the coach shut him down
        self.assertTrue(healthy.get("_star_ask_millions"))
        self.assertAlmostEqual(shut.get("_star_ask_millions") or 0.0, healthy["_star_ask_millions"], delta=0.05)
        self.assertLessEqual(shut["_value_rank"], 20)

    def test_a_player_who_barely_played_still_gets_no_star_price(self):
        # The higher of projected and last season's minutes: 10 minutes a game is under the star line either way.
        self.assertFalse(self.june_star(10.0).get("_star_ask_millions"))


if __name__ == "__main__":
    unittest.main()
