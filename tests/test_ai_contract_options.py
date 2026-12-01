"""Every contract option is decided at its time and the decision reaches the contract (AI-CONTRACT-OPTIONS)."""
from __future__ import annotations

from copy import deepcopy
import unittest
from unittest.mock import patch

from nba_gm_data import contract_terms, offseason_decisions as od


def player(pid: str, team: str, *, draft_year: int = 2019, age: float = 27.0, minutes: float = 26.0) -> dict:
    return {"id": pid, "name": pid.title(), "team_id": team, "draft_year": draft_year, "draft_round": 2,
            "draft_position": 40, "age": age, "minutes_projection": minutes}


def signed_in_the_game(pid: str, first: str, salary: float, option: str) -> dict:
    """A two-season contract as the game writes it: the option marked on the last season."""
    start = int(first[:4])
    seasons = [{"season": f"{year}-{(year + 1) % 100:02d}", "salary": int(salary), "option_type": None}
               for year in (start, start + 1)]
    return {"player_id": pid, "seasons": contract_terms.apply_option(seasons, option)}


class EveryOptionIsDecided(unittest.TestCase):
    def setUp(self):
        self.players = [player("opts_out", "ai"), player("stays", "ai"), player("kept", "ai"),
                        player("bench", "ai"), player("mine", "human")]
        # All five signed two-season deals in the game in 2027, so their options come due in the second summer.
        shapes = {"opts_out": ("player", 10e6), "stays": ("player", 10e6), "kept": ("team", 10e6),
                  "bench": ("team", 10e6), "mine": ("team", 10e6)}
        self.league = {"players": self.players,
                       "contracts": [signed_in_the_game(pid, "2027-28", salary, option)
                                     for pid, (option, salary) in shapes.items()]}
        self.market = {"opts_out": 18e6, "stays": 5e6, "kept": 14e6, "bench": 14e6, "mine": 14e6}
        minutes = {"opts_out": 2200, "stays": 2200, "kept": 1800, "bench": 150, "mine": 1800}
        self.save = {"meta": {"season": "2027-28", "user_team_id": "human", "seed": 17},
                     "state": {"current_date": "2028-06-17", "phase": "re_signing"},
                     "player_season_stats": {pid: {"minutes": value} for pid, value in minutes.items()}}

    def active(self, canonical, save):
        league = deepcopy(self.league)
        od.apply_contract_options(league, save)
        return league

    def decide(self):
        with patch("nba_gm_data.save.canonical_with_save", self.active), \
                patch.object(od, "market_values", lambda *args: dict(self.market)), \
                patch("nba_gm_data.contract_ai.bird_rights", lambda *args, **kwargs: {"level": "full"}), \
                patch.object(od, "announce_option", lambda *args: None), \
                patch("nba_gm_data.save.add_news", lambda *args, **kwargs: None):
            return {record["player_id"]: record for record in od.decide_veteran_options({}, self.save, "2028-29")}

    def test_second_summer_options_on_game_made_contracts_follow_the_money_and_the_role(self):
        records = self.decide()
        self.assertEqual({pid: (record["status"], record["decided_by"]) for pid, record in records.items()}, {
            "opts_out": ("declined", "player"), "stays": ("exercised", "player"),
            "kept": ("exercised", "team"), "bench": ("declined", "team"), "mine": ("pending", "user")})

    def test_the_decision_is_on_the_contract(self):
        self.decide()
        contracts = {c["player_id"]: c["seasons"] for c in self.active({}, self.save)["contracts"]}
        for pid in ("opts_out", "bench"):
            self.assertEqual([row["season"] for row in contracts[pid]], ["2027-28"], pid)
        for pid in ("stays", "kept"):
            self.assertTrue(contracts[pid][-1]["option_exercised"], pid)
        self.assertFalse(contracts["mine"][-1].get("option_exercised"), "the user's option waits for the user")

    def test_nothing_is_decided_twice_or_early(self):
        self.assertEqual(len(self.decide()), 5)
        self.assertEqual(self.decide(), {})
        self.save["offseason_decisions"]["options"].clear()
        with patch("nba_gm_data.save.canonical_with_save", self.active):
            self.assertEqual(od.decide_veteran_options({}, self.save, "2029-30"), [], "no option falls in that season")


if __name__ == "__main__":
    unittest.main()
