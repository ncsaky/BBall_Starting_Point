"""A camp deal cut before the season costs nothing beyond what it guarantees, even before next season's schedule
exists (it is made at rollover, after the October 1 cuts)."""
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import camp, contract_protection as cp, save as sv
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
import test_waivers

ROOT = Path(__file__).resolve().parents[1]
SALARY = 2_000_000


def camp_seasons(season):
    return [{"season": season, "salary": SALARY, "guaranteed_salary": 0, "guarantee_status": "non_guaranteed",
             "option_type": None, "guarantee_date": f"{int(season[:4]) + 1}-01-10"}]


class CampCutTests(unittest.TestCase):
    def cost(self, day, seasons):
        data, saved, player = test_waivers.WaiverTests().fixture()
        saved["state"] = {"current_date": day, "phase": "preseason"}
        next(c for c in data["contracts"] if c["player_id"] == player["id"])["seasons"] = seasons
        return cp.waiver_projection(data, saved, player, "human")["remaining_cost_millions"]

    def test_a_camp_deal_costs_the_same_on_september_28_and_october_1(self):
        self.assertEqual(self.cost("2037-09-28", camp_seasons("2037-38")), 0)
        self.assertEqual(self.cost("2037-10-01", camp_seasons("2037-38")), 0)

    def test_a_guaranteed_deal_cut_on_october_1_still_counts_in_full(self):
        seasons = [{"season": "2037-38", "salary": SALARY, "guaranteed_salary": SALARY}]
        self.assertEqual(self.cost("2037-10-01", seasons), 2)

    def test_without_a_schedule_money_is_still_held_once_the_season_has_started(self):
        self.assertEqual(self.cost("2037-11-15", camp_seasons("2037-38")), 2)


class UserCutTests(unittest.TestCase):
    def test_the_users_cut_and_the_automatic_cutdown_cost_nothing_for_a_camp_deal(self):
        canonical = load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            path = Path(dispatch_app_action("create_save", {"team": "MIA", "seed": 5, "save_name": "cut"},
                                            root=ROOT, save_dir=folder, canonical=canonical)["save_path"])
            saved = sv.load_save(path)
            mine = [p["id"] for p in sv.canonical_with_save(canonical, saved)["players"]
                    if p.get("team_id") == "team_mia"][-2:]
            for player_id in mine:
                saved.setdefault("contract_overrides", {})[player_id] = {
                    "team_id": "team_mia", "seasons": camp_seasons("2027-28"), "status": "exhibit_10",
                    "exhibit_10": {"bonus": 90_000, "by": "user", "signed_date": "2027-08-01"}}
            saved["state"].update(current_date="2027-10-01", phase="preseason")
            sv.write_save(path, saved)
            dispatch_app_action("waive_player", {"save_path": str(path), "player_id": mine[0]},
                                root=ROOT, save_dir=folder, canonical=canonical)
            saved = sv.load_save(path)
            camp.waive(sv.canonical_with_save(canonical, saved), saved, mine[1], "team_mia", "2027-10-01",
                       reason="camp cut")
            rows = {r["player_id"]: r for r in saved["waived_salary_obligations"]}
            for player_id in mine:
                self.assertEqual(rows[player_id]["remaining_cost_millions"], 0, player_id)


if __name__ == "__main__":
    unittest.main()
