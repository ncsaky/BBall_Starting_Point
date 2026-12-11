"""JULY-RFA-PRICES: the June price (what real players of his standing, minutes and age signed for) for an AI team's July
re-signing of its own free agent and for a restricted free agent's market figure, outside the league's top 60."""
from contextlib import ExitStack
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from nba_gm_data import contract_ai, offseason_decisions as od, play, save as sv
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.cap_ledger import minimum_salary
from nba_gm_data.cap_rules import cap_lines_for_season

ROOT = Path(__file__).resolve().parents[1]


class LastSeasonMinutesTests(unittest.TestCase):
    player = {"id": "p", "minutes_projection": 4.0}

    def save(self, games, minutes, phase="free_agency"):
        return {"state": {"phase": phase}, "player_season_stats": {"p": {"games": games, "minutes": minutes}}}

    def test_last_seasons_minutes_a_game_in_the_summer(self):
        # Mouhamed Gueye: 16.3 minutes a game over 46 games, projected for 4 once he left his roster.
        self.assertEqual(contract_ai.last_season_minutes(self.save(46, 750.0), self.player), 16.3)

    def test_too_few_games_or_no_season_and_his_projection_stands_in(self):
        self.assertEqual(contract_ai.last_season_minutes(self.save(9, 300.0), self.player), 4.0)
        self.assertEqual(contract_ai.last_season_minutes({}, self.player), 4.0)
        self.assertEqual(contract_ai.last_season_minutes(None, self.player), 4.0)

    def test_during_a_season_the_totals_are_this_seasons_so_his_projection_stands_in(self):
        self.assertEqual(contract_ai.last_season_minutes(self.save(46, 750.0, "regular_season"), self.player), 4.0)


class SummerRolePriceTests(unittest.TestCase):
    player = {"id": "p", "age": 26, "minutes_projection": 4.0, "draft_year": 2021}
    save = {"state": {"phase": "free_agency"}, "player_season_stats": {"p": {"games": 60, "minutes": 1680.0}}}

    def price(self, rank, *, ask=40.0, player=None):
        with patch.object(contract_ai, "on_court_rank", return_value=rank), \
                patch.object(contract_ai, "open_market_price_millions", return_value=ask), \
                patch("nba_gm_data.max_contracts.recent_award_star", return_value=False):
            return contract_ai.summer_role_price_millions({}, self.save, player or self.player, "2028-29")

    def test_the_june_fit_at_last_seasons_minutes(self):
        cap = cap_lines_for_season("2028-29")["salary_cap"]
        expected = contract_ai.standing_role_share(150, 28.0, 26.0) * cap / 1e6   # 1,680 minutes in 60 games
        self.assertAlmostEqual(self.price(150), round(expected, 1), places=6)

    def test_the_top_60_and_a_partial_league_keep_their_rules(self):
        self.assertIsNone(self.price(60))
        self.assertIsNone(self.price(None))

    def test_never_more_than_his_ask_and_never_under_his_minimum(self):
        self.assertEqual(self.price(150, ask=6.5), 6.5)
        bench = {**self.player, "id": "q", "age": 34, "draft_year": 2012}
        floor = minimum_salary("2028-29", 16) / 1e6
        self.assertGreaterEqual(self.price(440, player=bench), floor)
        self.assertLess(self.price(440, player=bench), floor + 0.1)


class JulyBidTests(unittest.TestCase):
    """The free-agency bid loop (play.process_ai_free_agency_offers_for_day_state) with stand-ins, as in
    tests/test_free_agency_bids.py. Team t0 holds his Bird rights."""

    def setUp(self):
        self.player = {"id": "p", "name": "Regular", "age": 26, "position": "SG", "minutes_projection": 26,
                       "team_id": None}
        self.data = {"players": [self.player], "teams": [{"id": f"t{i}", "abbrev": f"T{i}"} for i in range(4)]}
        self.save = {"meta": {"user_team_id": "human", "season": "2027-28"}, "state": {"current_date": "2028-07-02"},
                     "free_agent_player_ids": ["p"], "free_agent_offers": [],
                     "free_agency_state": {"season": "2027-28", "day": 2, "status": "active",
                                           "player_asks_millions": {"p": 20.0}}}
        self.bids: dict[str, float] = {}
        stack = ExitStack()
        self.addCleanup(stack.close)
        for name, value in (("canonical_with_save", self.data), ("with_transaction_context", self.data)):
            stack.enter_context(patch.object(play, name, return_value=value))
        stack.enter_context(patch.object(play, "canonical_free_agent_market_by_id", return_value={}))
        stack.enter_context(patch.object(play, "free_agency_player_priority", return_value=100))
        stack.enter_context(patch.object(play, "ai_free_agency_suitors", side_effect=lambda c, s, p, teams, *a: teams))
        stack.enter_context(patch.object(play, "desired_ai_offer_count", return_value=4))
        stack.enter_context(patch.object(play, "extension_safe_year_limit", return_value=4))
        stack.enter_context(patch.object(play, "incumbent_bird_rights", side_effect=lambda a, s, p, team_id: (
            {"level": "full", "max_years": 5, "limit": 1e9} if team_id == "t0" else None)))
        stack.enter_context(patch.object(play, "ai_bid_payment", side_effect=self.record))

    def record(self, active, save, team, player, aav, years, lower, bird, min_share=0.8):
        self.bids[team["id"]] = aav
        return None

    def process(self, role):
        with patch.object(contract_ai, "summer_role_price_millions", return_value=role) as price:
            play.process_ai_free_agency_offers_for_day_state(self.data, self.save, "HUMAN", 7)
        return price

    def test_his_own_team_bids_no_more_than_the_june_price(self):
        price = self.process(9.4)
        self.assertEqual(self.bids["t0"], 9.4)
        self.assertTrue(all(self.bids[t] >= 18.0 for t in ("t1", "t2", "t3")))   # his ask, 20.0, x 0.9 to 1.15
        self.assertEqual(price.call_count, 1)   # once a day per player

    def test_a_june_price_above_the_bid_never_raises_it(self):
        self.process(35.0)
        self.assertGreaterEqual(self.bids["t0"], 18.0)
        self.assertLessEqual(self.bids["t0"], 23.0)

    def test_the_top_60_keep_their_bids(self):
        self.process(None)
        self.assertGreaterEqual(self.bids["t0"], 18.0)


class LastCallTests(unittest.TestCase):
    """The market's last call (play.free_agency_last_call_state): his own team's price is capped the same way."""

    def test_his_own_team_offers_no_more_than_the_june_price(self):
        player = {"id": "p", "name": "Regular", "age": 26, "position": "SG", "minutes_projection": 26, "team_id": None}
        data = {"players": [player], "teams": [{"id": f"t{i}", "abbrev": f"T{i}"} for i in range(3)]}
        save = {"meta": {"user_team_id": "human", "season": "2027-28"}, "state": {"current_date": "2028-07-06"},
                "free_agent_player_ids": ["p"], "free_agent_offers": [],
                "free_agency_state": {"season": "2027-28", "day": 5, "player_asks_millions": {"p": 20.0}}}
        prices = {}

        def record(active, save, team, player, aav, years, lower, bird, min_share=0.8):
            prices[team["id"]] = aav
            return None
        with patch.object(play, "canonical_with_save", return_value=data), \
                patch.object(play, "with_transaction_context", return_value=data), \
                patch.object(play, "canonical_free_agent_market_by_id", return_value={}), \
                patch.object(play, "free_agency_player_priority", return_value=100), \
                patch.object(play, "ai_free_agency_suitors", side_effect=lambda c, s, p, teams, *a: teams), \
                patch.object(play, "extension_safe_year_limit", return_value=4), \
                patch.object(play, "origin_team", return_value="t0"), \
                patch.object(play, "incumbent_bird_rights", side_effect=lambda a, s, p, team_id: (
                    {"level": "full", "max_years": 5, "limit": 1e9} if team_id == "t0" else None)), \
                patch.object(play, "ai_bid_payment", side_effect=record), \
                patch.object(play, "ai_minimum_payment", return_value=None), \
                patch.object(contract_ai, "summer_role_price_millions", return_value=8.2):
            play.free_agency_last_call_state({}, save, 7)
        self.assertEqual(prices["t0"], 8.2)
        self.assertEqual({prices["t1"], prices["t2"]}, {20.0})


class RestrictedMarketFigureTests(unittest.TestCase):
    def test_standing_market_values_keep_only_players_past_60(self):
        players = [{"id": "a"}, {"id": "b"}]
        with patch("nba_gm_data.transactions.with_transaction_context", side_effect=lambda active: active), \
                patch.object(contract_ai, "summer_role_price_millions",
                             side_effect=lambda priced, save, player, season: 7.7 if player["id"] == "a" else None):
            self.assertEqual(od.standing_market_values({"players": players}, {}, players, "2028-29"), {"a": 7_700_000})

    def test_the_qualifying_offer_records_the_standing_figure(self):
        save = {"meta": {"season": "2027-28", "human_team_ids": []}, "state": {"current_date": "2028-06-17"}}
        players = [{"id": "a", "team_id": "t1", "name": "A"}, {"id": "b", "team_id": "t1", "name": "B"}]
        with patch.object(od, "qualifying_offer_terms", return_value={"eligible": True, "amount": 2_900_000}), \
                patch.object(od, "market_values", return_value={"a": 18_500_000, "b": 30_000_000}), \
                patch.object(od, "standing_market_values", return_value={"a": 6_100_000}), \
                patch.object(od, "ai_tender_choice", return_value=(True, "tendered")), \
                patch.object(od, "injured_through_opening", return_value=False), \
                patch.object(od, "prior_season_minutes", return_value=1500.0), \
                patch("nba_gm_data.save.add_news"):
            od.prepare_qualifying_offers({}, save, {"contracts": []}, players, "2028-29")
        a, b = od.qo_record(save, "2028-29", "a"), od.qo_record(save, "2028-29", "b")
        self.assertEqual((a["market_millions"], a["market_basis"]), (6.1, "standing"))
        self.assertEqual((b["market_millions"], b["market_basis"]), (30.0, "market"))   # a top-60 player keeps his ask
        self.assertEqual(od.standing_market_ask(save, "a", "2028-29"), 6.1)
        self.assertIsNone(od.standing_market_ask(save, "b", "2028-29"))
        a["status"] = "not_tendered"
        self.assertIsNone(od.standing_market_ask(save, "a", "2028-29"))

    def test_the_market_opens_his_ask_at_the_standing_figure(self):
        save = {"meta": {"season": "2027-28"}, "state": {"current_date": "2028-06-30"}, "free_agency_state": {}}
        player = {"id": "a", "draft_year": 2024, "minutes_projection": 30.0}
        with patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=6.1), \
                patch.object(play, "with_star_market_ask") as old:
            ask = play.seed_free_agency_ask({}, save, player, {"projected_aav_millions": 18.5})
        self.assertEqual(ask, 6.1)
        self.assertFalse(old.called)
        self.assertIn("a", save["free_agency_state"]["fitted_ask_salary_bounds_millions"])
        with patch("nba_gm_data.offseason_decisions.standing_market_ask", return_value=None):
            ask = play.seed_free_agency_ask({}, save, player, {"projected_aav_millions": 18.5})
        self.assertEqual(ask, 18.5)   # anyone else: the old ask (here a researched one)


class RealLeagueTests(unittest.TestCase):
    """A new league's 2027 expiring contracts: the qualifying offers and the June prices of restricted regulars."""

    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        cls.folder = tempfile.TemporaryDirectory()
        response = dispatch_app_action("create_save", {"team": "BKN", "seed": 7, "save_name": "rfa"}, root=ROOT,
                                       save_dir=Path(cls.folder.name), canonical=cls.canonical)
        cls.saved = sv.ensure_league_save_defaults(sv.load_save(response["save_path"]), cls.canonical)
        active = sv.canonical_with_save(cls.canonical, cls.saved)
        contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
        cls.expiring = [p for p in active["players"] if p.get("team_id")
                        and (sv.contract_last_season(contracts.get(p["id"])) or "9999") < "2027-28"]

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def test_restricted_free_agents_past_60_get_the_june_price(self):
        save = deepcopy(self.saved)
        active = sv.canonical_with_save(self.canonical, save)
        rows = od.prepare_qualifying_offers(self.canonical, save, active, self.expiring, "2027-28")
        self.assertGreater(len(rows), 5)
        from nba_gm_data.transactions import with_transaction_context
        priced = with_transaction_context(active)
        by_id = {p["id"]: p for p in priced["players"]}
        standing = [r for r in rows if r["market_basis"] == "standing"]
        self.assertGreater(len(standing), 3)
        for record in rows:
            rank = contract_ai.on_court_rank(priced, record["player_id"])
            price = contract_ai.summer_role_price_millions(priced, save, by_id[record["player_id"]], "2027-28")
            if record["market_basis"] == "standing":
                self.assertGreater(rank, 60)
                self.assertAlmostEqual(record["market_millions"], price, places=2)
            else:
                self.assertIsNone(price)

    def test_a_restricted_regulars_june_price_is_his_market_figure(self):
        save = deepcopy(self.saved)
        active = sv.canonical_with_save(self.canonical, save)
        contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
        regular = next(p for p in self.expiring if sv.display_minutes_projection(p) >= 24.0)
        key = od._key("2027-28", regular["id"])
        od.store(save)["qualifying_offers"][key] = {"player_id": regular["id"], "season": "2027-28",
                                                     "team_id": regular["team_id"], "status": "tendered",
                                                     "amount": 3_000_000, "market_millions": 7.7,
                                                     "market_basis": "standing"}
        sv.annotate_star_asks(active, contracts, "2027-28", save, self.canonical.get("free_agent_candidates"))
        row = next(p for p in active["players"] if p["id"] == regular["id"])
        self.assertTrue(row["_restricted"])
        self.assertEqual((row["_market_ask_millions"], row["_role_price_millions"]), (7.7, 7.7))
        self.assertEqual(sv.ai_re_signing_contract_terms(save, row, "2027-28")["salary"], 7_700_000)
        # A tendered top-60 player (the old figure): his ask stands and no June price is set.
        od.store(save)["qualifying_offers"][key]["market_basis"] = "market"
        active = sv.canonical_with_save(self.canonical, save)
        sv.annotate_star_asks(active, contracts, "2027-28", save, self.canonical.get("free_agent_candidates"))
        row = next(p for p in active["players"] if p["id"] == regular["id"])
        self.assertTrue(row["_restricted"])
        self.assertIsNone(row.get("_role_price_millions"))


if __name__ == "__main__":
    unittest.main()
