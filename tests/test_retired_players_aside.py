"""Players who retired or left the league are not in the live league (LATE-SEASON-SPEED, 2026-11-30).

They used to stay in the league's player list for good, flagged inactive: by the tenth season four in ten listed
players had retired, every day's work walked them, and trade value and injury risk (set by rank in that list) were
measured against them. They now sit beside the league for history pages. The ratings fit and the overall tables
still come from the opening-day league, whoever has retired since and whichever league a session builds first.
"""
from __future__ import annotations

import gc
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from nba_gm_data import impact_value
from nba_gm_data import save as sv
from nba_gm_data.app_actions import load_app_canonical
from nba_gm_data.transactions import with_transaction_context

ROOT = Path(__file__).resolve().parents[1]
MADE_UP_ID = "rookie_player_test-made-up"


class RetiredPlayersAsideTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.was_gc = gc.isenabled()
        gc.disable()
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.base = sv.create_league_save(ROOT, cls.canonical, "GSW", Path(cls.tmp.name) / "base.json", seed=17)
        league = sv.canonical_with_save(cls.canonical, cls.base)
        rostered = sorted((p for p in league["players"] if p.get("team_id")), key=lambda p: p["id"])
        # Two veterans with full records: one retires, one stays.
        cls.veteran = next(p["id"] for p in rostered if p["name"] == "Al Horford")
        template = next(p for p in cls.canonical["players"] if p["name"] == "Stephen Curry")
        cls.made_up = {**deepcopy(template), "id": MADE_UP_ID, "name": "Made Up", "league": "generated",
                       "source_kind": "generated_prospect", "current_ability": 52.0, "potential": 70.0, "seed": 4242,
                       "team_id": None, "team_abbrev": "FA", "draft_year": 2027}
        cls.made_up_traits = [{**deepcopy(t), "player_id": MADE_UP_ID}
                              for t in cls.canonical["traits"] if t["player_id"] == template["id"]]

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()
        if cls.was_gc:
            gc.enable()

    def save_with_departures(self) -> dict:
        save = deepcopy(self.base)
        save.setdefault("generated_players", []).append(deepcopy(self.made_up))
        save.setdefault("generated_traits", []).extend(deepcopy(self.made_up_traits))
        save.setdefault("roster_overrides", {})[self.veteran] = None
        save["retired_player_ids"] = sorted({self.veteran, MADE_UP_ID})
        return save

    def test_the_live_league_lists_current_players_only(self) -> None:
        active = sv.canonical_with_save(self.canonical, self.save_with_departures())
        gone = {self.veteran, MADE_UP_ID}
        self.assertTrue(gone.isdisjoint(p["id"] for p in active["players"]))
        for table in ("traits", "contracts", "roster_slots", "player_health_profiles", "player_health_states"):
            self.assertTrue(gone.isdisjoint(row.get("player_id") for row in active.get(table) or []), table)
        self.assertEqual({p["id"] for p in active["retired_players"]}, gone)
        self.assertTrue(all(p.get("_inactive_player") for p in active["retired_players"]))
        self.assertEqual({row["player_id"] for row in active["retired_traits"]}, gone)
        # No index built during the rebuild still points at them.
        for key, value in active.items():
            if str(key).startswith("_") and isinstance(value, dict) and key != "_ratings_model":
                self.assertTrue(gone.isdisjoint(value), key)
        valued = {row["player_id"] for row in with_transaction_context(active)["player_asset_valuations"]}
        self.assertTrue(gone.isdisjoint(valued))

    def test_a_retirement_moves_nobody_elses_ratings_or_roles(self) -> None:
        before = sv.canonical_with_save(self.canonical, self.base)
        after = sv.canonical_with_save(self.canonical, self.save_with_departures())
        stayed = {p["id"] for p in after["players"]}
        self.assertEqual(stayed, {p["id"] for p in before["players"]} - {self.veteran})

        def ratings(league: dict) -> dict:
            return {(t["player_id"], t["trait_key"]): t["value"] for t in league["traits"] if t["player_id"] in stayed}

        self.assertEqual(ratings(before), ratings(after))
        for field in ("primary_off_role", "primary_def_role"):
            self.assertEqual({p["id"]: p.get(field) for p in before["players"] if p["id"] in stayed},
                             {p["id"]: p.get(field) for p in after["players"]}, field)
        sample = sorted(stayed)[::40]
        self.assertEqual({pid: sv.player_attribute_summary(before, pid) for pid in sample},
                         {pid: sv.player_attribute_summary(after, pid) for pid in sample})

    def test_a_refreshed_league_matches_a_rebuilt_one(self) -> None:
        save = self.save_with_departures()
        active = sv.canonical_with_save(self.canonical, save)
        rebuilt = sorted(row["player_id"] for row in active["player_health_states"])
        sv.refresh_active_runtime_state(active, save)
        self.assertEqual(sorted(row["player_id"] for row in active["player_health_states"]), rebuilt)
        self.assertNotIn(self.veteran, rebuilt)

    def test_a_past_player_keeps_the_rating_he_left_with(self) -> None:
        save = self.save_with_departures()
        active = sv.canonical_with_save(self.canonical, save)
        everyone = sv.canonical_with_save(self.canonical, save, include_retired=True)
        self.assertIn(self.veteran, {p["id"] for p in everyone["players"]})
        self.assertEqual(everyone["retired_players"], [])
        for pid in (self.veteran, MADE_UP_ID):
            self.assertIsNone(sv.players_by_id_index(active).get(pid))
            self.assertEqual(sv.player_past_or_present(active, pid)["id"], pid)
            self.assertEqual(sv.player_display_attribute_summary(sv.league_holding(active, pid), pid),
                             sv.player_display_attribute_summary(everyone, pid))
        current = next(p["id"] for p in active["players"] if p.get("team_id"))
        self.assertIs(sv.league_holding(active, current), active)
        self.assertIsNone(sv.league_holding(active, "player_nobody"))

    def test_overall_tables_come_from_the_opening_day_league_whichever_league_is_built_first(self) -> None:
        from nba_gm_data.ratings_model import install_inputs_model

        impact_value._TABLE_CACHE.clear()
        opening_day = {**self.canonical, "traits": [dict(t) for t in self.canonical["traits"]],
                       "players": [dict(p) for p in self.canonical["players"]]}
        install_inputs_model(opening_day, ROOT)
        (key, expected), = impact_value._TABLE_CACHE.items()
        impact_value._TABLE_CACHE.clear()
        # A session whose first league is a career in progress (a made-up player, a retired veteran).
        sv.canonical_with_save(self.canonical, self.save_with_departures())
        self.assertEqual(impact_value._TABLE_CACHE, {key: expected})


if __name__ == "__main__":
    unittest.main()
