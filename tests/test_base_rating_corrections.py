"""RATINGS-BASE-1202: the analysts' correction lives in each analyst-ranked player's starting skills (no fading pull)."""
import json
import os
import unittest
from pathlib import Path

from nba_gm_data import impact_value as iv
from nba_gm_data import ratings_model as rm
from nba_gm_data.app_actions import load_app_canonical

ROOT = Path(__file__).resolve().parents[1]
BANCHERO, SUGGS, BRUNSON = "player_orl-paolo-banchero", "player_orl-jalen-suggs", "player_nyk-jalen-brunson"


def _league(env_off: bool = False, season: str | None = None):
    old = os.environ.get("NBA_GM_BASE_CORRECTIONS")
    if env_off:
        os.environ["NBA_GM_BASE_CORRECTIONS"] = "0"
    try:
        canonical = load_app_canonical(ROOT)
        if season:
            canonical["meta"] = {**canonical.get("meta", {}), "season": season, "active_season": season}
        rm.install_inputs_model(canonical, ROOT)
    finally:
        if env_off:
            if old is None:
                del os.environ["NBA_GM_BASE_CORRECTIONS"]
            else:
                os.environ["NBA_GM_BASE_CORRECTIONS"] = old
    return canonical


class CorrectionFileTest(unittest.TestCase):
    def test_players_on_no_list_are_only_ever_lowered(self):
        """RATINGS-UNLISTED-1204: on no list counts as ranked just outside the lists."""
        anchors = json.loads((ROOT / iv.ANCHOR_FILE).read_text())["players"]
        unlisted = {pid: e for pid, e in anchors.items() if e["analyst_rank"] is None}
        self.assertIn("player_gsw-kristaps-porzingis", unlisted)
        for entry in unlisted.values():
            self.assertLessEqual(entry["offense"], 0.0)
            self.assertLessEqual(entry["defense"], 0.0)
            self.assertLess(entry["offense"] + entry["defense"], 0.0)

    def test_analyst_ranked_players_and_unlisted_stars_with_limited_even_shifts(self):
        data = json.loads((ROOT / rm.CORRECTIONS_FILE).read_text())
        anchors = json.loads((ROOT / iv.ANCHOR_FILE).read_text())["players"]
        self.assertEqual(set(data["players"]), set(anchors))
        sets = data["input_sets"]
        # Directly measured shooting, rebounding, physical tools and tendencies never move.
        for iid in ("S01", "S02", "S03", "S07", "S10", "S29", "S30", "S31", "S32", "P05", "T08", "T02"):
            self.assertNotIn(iid, sets["offense"] + sets["defense"])
        for entry in data["players"].values():
            self.assertLessEqual(abs(entry["offense_shift"]), data["max_shift"])
            self.assertLessEqual(abs(entry["defense_shift"]), data["max_shift"])
        self.assertGreater(data["players"][BANCHERO]["offense_shift"], 3)
        self.assertLess(data["players"][SUGGS]["offense_shift"], -5)


class StartingSkillsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.on = _league()
        cls.off = _league(env_off=True)
        cls.players = {p["id"]: p for p in cls.on["players"]}
        cls.table = rm.base_corrections(ROOT)

    def test_corrected_skills_are_the_starting_inputs(self):
        on = rm.effective_inputs(self.on, BRUNSON)
        off = rm.effective_inputs(self.off, BRUNSON)
        shift = self.table[BRUNSON]["S16"]
        self.assertAlmostEqual(on["S16"]["value"]["grade"], off["S16"]["value"]["grade"] + shift, places=4)
        self.assertEqual(on["S02"], off["S02"])                     # measured pull-up shooting untouched
        self.assertEqual(on["T08"], off["T08"])                     # involvement (a tendency) untouched
        self.assertIn("analyst_consensus", on["S16"]["evidence"][-1]["method"])
        # The card's base inputs are the corrected ones, so nothing reads as development on day one.
        self.assertIs(rm._base_inputs(self.on[rm.MODEL_KEY])[BRUNSON], on)

    def test_only_corrected_players_change(self):
        for p in self.on["players"]:
            if p["id"] in self.table or p["id"] not in rm._base_inputs(self.on[rm.MODEL_KEY]):
                continue
            self.assertEqual(rm.effective_inputs(self.on, p["id"]), rm.effective_inputs(self.off, p["id"]))
        for pid in ("player_bos-jayson-tatum", "player_okc-shai-gilgeous-alexander", "player_min-rudy-gobert",
                    "player_nyk-miles-mcbride"):
            if pid in self.table or pid not in self.players:
                continue
            on, off = iv.player_impact(self.on, self.players[pid]), iv.player_impact(self.off, self.players[pid])
            self.assertAlmostEqual(on["overall"], off["overall"], places=9)

    def test_magic_and_knicks_follow_the_analysts(self):
        value = {pid: iv.player_impact(self.on, self.players[pid])["overall"] for pid in (BANCHERO, SUGGS, BRUNSON)}
        before = {pid: iv.player_impact(self.off, self.players[pid])["overall"] for pid in (BANCHERO, SUGGS, BRUNSON)}
        self.assertGreater(value[BANCHERO], value[SUGGS])
        self.assertLess(before[BANCHERO], before[SUGGS])
        self.assertGreater(value[BRUNSON], before[BRUNSON] + 0.5)

    def test_no_season_dependence(self):
        """Second season on: no residual pull, the value follows the skills alone."""
        later = _league(season="2028-29")
        players = {p["id"]: p for p in later["players"]}
        for pid in (BANCHERO, SUGGS, BRUNSON):
            now = iv.player_impact(self.on, self.players[pid])
            then = iv.player_impact(later, players[pid])
            self.assertAlmostEqual(now["offense"], then["offense"], places=9)
            self.assertAlmostEqual(now["defense"], then["defense"], places=9)

    def test_replay_keeps_the_correction(self):
        replay_key, replay = rm._replay_keyed(ROOT)
        table = self.table[BANCHERO]
        raw = rm.replay_last_season_inputs({BANCHERO: rm._load_raw_keyed(ROOT)[1][BANCHERO]})[BANCHERO]
        self.assertAlmostEqual(replay[BANCHERO]["S19"]["value"]["grade"],
                               raw["S19"]["value"]["grade"] + table["S19"], places=4)

    def test_development_moves_from_the_corrected_base(self):
        model = self.on[rm.MODEL_KEY]
        base = rm._base_inputs(model)[BANCHERO]
        model["input_deltas"][BANCHERO] = {"S19": 1.5}
        try:
            moved = rm.effective_inputs(self.on, BANCHERO)
            self.assertAlmostEqual(moved["S19"]["value"]["grade"], base["S19"]["value"]["grade"] + 1.5, places=2)   # development rounds to 0.001
        finally:
            model["input_deltas"].pop(BANCHERO, None)


if __name__ == "__main__":
    unittest.main()
