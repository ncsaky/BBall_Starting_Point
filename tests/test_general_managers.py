"""General managers as people (OWNER-JOB-REPUTATION step 2) and their reputation (step 3)."""

from __future__ import annotations

import os
import unittest
from unittest import mock

from nba_gm_data import general_managers as gm
from nba_gm_data.reputation import executive_of_the_year, person_reputation

ABBREVS = ["OKC", "MIA", "BOS", "SAC"]
TEAMS = [{"id": f"team_{a.lower()}", "abbrev": a} for a in ABBREVS]


def trait_row(abbrev: str, savvy: float, biases=()) -> dict:
    return {"abbrev": abbrev, "savvy": savvy, "urgency": 50.0, "patience": 50.0, "loyalty": 50.0,
            "biases": [{"key": k, "why": None, "sources": []} for k in biases], "connections": [],
            "from_reputation": ["savvy"], "why": {}, "sources": {}}


def league_save(engine: str = "stage2") -> dict:
    return {
        "meta": {"season": "2026-27", "seed": 7, "user_team_id": "team_bos", "user_team_abbrev": "BOS",
                 "game_engine": engine},
        "state": {"current_date": "2027-06-10", "phase": "playoffs"},
        "front_office_traits": {"base_season": 2026, "seed": 7, "teams": {
            "team_okc": trait_row("OKC", 90.0, ["values_picks"]),
            "team_mia": trait_row("MIA", 70.0, ["spends_tax"]),
            "team_bos": trait_row("BOS", 60.0),
            "team_sac": trait_row("SAC", 40.0, ["overpays_veterans", "tax_averse"]),
        }},
        "team_records": {"team_okc": {"wins": 64, "losses": 18}, "team_mia": {"wins": 40, "losses": 42},
                         "team_bos": {"wins": 50, "losses": 32}, "team_sac": {"wins": 20, "losses": 62}},
        "staff_preseason_expectations": {"2026-27": {"team_okc": 0.70, "team_mia": 0.5, "team_bos": 0.55, "team_sac": 0.5}},
        "playoff_state": {"status": "completed", "champion_team_id": "team_okc",
                          "series": [{"winner_team_id": "team_okc"}, {"winner_team_id": "team_okc"}]},
        "news_items": [],
    }


class GeneralManagerTests(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_real_people_take_the_jobs_and_the_user_is_one_of_them(self):
        save = league_save()
        value = gm.ensure_general_managers(save, {"teams": TEAMS})
        self.assertEqual(value["people"][value["teams"]["team_okc"]]["name"], "Sam Presti")
        self.assertEqual(value["people"][value["teams"]["team_okc"]]["since"], 2007)
        self.assertEqual(value["teams"]["team_bos"], gm.USER_PERSON_ID)
        self.assertEqual(value["people"][gm.USER_PERSON_ID]["name"], "You")
        # The person carries the office's habits, not the owner's spending.
        keys = [b["key"] for b in value["people"][value["teams"]["team_sac"]]["traits"]["biases"]]
        self.assertEqual(keys, ["overpays_veterans"])
        self.assertGreaterEqual(sum(1 for p in value["people"].values() if p["status"] == "available"), gm.POOL_SIZE)

    def test_todays_engine_has_no_general_managers(self):
        save = league_save(engine="current")
        self.assertIsNone(gm.ensure_general_managers(save, {"teams": TEAMS}))
        self.assertNotIn(gm.STORE, save)

    def test_a_new_general_manager_brings_his_habits_and_the_owner_keeps_his(self):
        save = league_save()
        gm.ensure_general_managers(save, {"teams": TEAMS})
        save["trade_market"] = {"dealings": {"team_sac": {"count": 4}}}
        old = gm.person_for_team(save, "team_sac")

        def chance(gap, **kwargs):
            return 1.0 if gap < -20 else 0.0

        with mock.patch.object(gm, "firing_chance", side_effect=chance), \
                mock.patch.object(gm, "retire_chance", return_value=0.0):
            changes = gm.season_review({"teams": TEAMS}, save, 7)
        self.assertEqual([c["team_id"] for c in changes], ["team_sac"])
        new = gm.person_for_team(save, "team_sac")
        self.assertNotEqual(new["id"], old["id"])
        self.assertEqual(save[gm.STORE]["people"][old["id"]]["status"], "available")
        row = save["front_office_traits"]["teams"]["team_sac"]
        self.assertEqual(row["savvy"], new["traits"]["savvy"])
        self.assertIn("tax_averse", [b["key"] for b in row["biases"]])          # the owner's habit stays
        self.assertNotIn("team_sac", save["trade_market"]["dealings"])          # the read on the office starts over
        self.assertTrue(any("SAC fires general manager" in n["headline"] for n in save["news_items"]))
        # Runs once a season.
        self.assertEqual(gm.season_review({"teams": TEAMS}, save, 7), [])

    def test_champion_is_safe_and_long_serving_champions_near_unfireable(self):
        self.assertEqual(gm.firing_chance(-20.0, seasons=5, titles_here=1, since_title=0, second_poor=True), 0.0)
        self.assertEqual(gm.firing_chance(-8.0, seasons=12, titles_here=2, since_title=6, second_poor=False), 0.0)
        self.assertLess(gm.firing_chance(-8.0, seasons=1, titles_here=0, since_title=None, second_poor=False),
                        gm.firing_chance(-8.0, seasons=4, titles_here=0, since_title=None, second_poor=False))
        self.assertGreater(gm.firing_chance(-13.0, seasons=4, titles_here=0, since_title=None, second_poor=False),
                           gm.firing_chance(3.0, seasons=4, titles_here=0, since_title=None, second_poor=False))

    def test_reputation_and_executive_of_the_year(self):
        save = league_save()
        gm.ensure_general_managers(save, {"teams": TEAMS})
        presti = gm.person_for_team(save, "team_okc")
        before = person_reputation(presti)
        with mock.patch.object(gm, "firing_chance", return_value=0.0), \
                mock.patch.object(gm, "retire_chance", return_value=0.0):
            gm.season_review({"teams": TEAMS}, save, 7)
        self.assertGreater(person_reputation(presti), before)        # a title and wins above expectation
        winner = save[gm.STORE]["executive_of_the_year"][-1]
        self.assertEqual(winner["team_id"], "team_okc")
        self.assertIsNone(executive_of_the_year(save, "2026-27"))    # once a season
        table = gm.league_table(save, {"teams": TEAMS})
        self.assertEqual(table["rows"][0]["name"], "Sam Presti")
        self.assertTrue(any(r["user"] for r in table["rows"]))


if __name__ == "__main__":
    unittest.main()


class HotSeatTests(unittest.TestCase):
    def setUp(self):
        self._env = mock.patch.dict(os.environ, {"NBA_GM_SAVE_ENGINE": ""})
        self._env.start()

    def tearDown(self):
        self._env.stop()

    def test_composure_decides_desperate_or_decisive_within_the_limits(self):
        from nba_gm_data.front_office import traits_view
        save = league_save()
        gm.ensure_general_managers(save, {"teams": TEAMS})
        sac = gm.person_for_team(save, "team_sac")
        sac["since"] = 2020
        save["team_records"]["team_sac"] = {"wins": 8, "losses": 32}
        sac["composure"] = 20.0
        seats = gm.update_hot_seats({"teams": TEAMS}, save, "2027-01-01")
        self.assertEqual(seats["team_sac"]["style"], "desperate")
        row = traits_view(save)["team_sac"]
        base = save["front_office_traits"]["teams"]["team_sac"]
        self.assertGreater(row["urgency"], base["urgency"])
        self.assertLess(row["savvy"], base["savvy"])
        self.assertLessEqual(row["urgency"], 95.0)
        self.assertTrue(any("hot seat" in n["headline"] for n in save["news_items"]))
        sac["composure"] = 80.0
        gm.update_hot_seats({"teams": TEAMS}, save, "2027-02-01")
        row = traits_view(save)["team_sac"]
        self.assertLess(row["patience"], base["patience"])
        self.assertEqual(row["savvy"], base["savvy"])            # decisive: same judgement
        # A first season in the job is never a hot seat.
        sac["since"] = 2026
        self.assertNotIn("team_sac", gm.update_hot_seats({"teams": TEAMS}, save, "2027-03-01"))
