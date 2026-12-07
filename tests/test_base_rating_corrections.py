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

    def test_firm_defensive_claims_bound_the_defensive_shift(self):
        """STAR-DEFENSE-1206: the even defensive shift never takes a skill an analyst praised below the praise's league
        band (or a criticised one above the criticism's band); where that binds, offense carries the overall target."""
        from nba_gm_data import analyst_evidence as ae
        data = json.loads((ROOT / rm.CORRECTIONS_FILE).read_text())
        raw = rm._load_raw_keyed(ROOT)[1]
        defense = data["input_sets"]["defense"]
        pools = {iid: sorted(float(doc[iid]["value"]["grade"]) for doc in raw.values() if iid in doc) for iid in defense}
        checked = 0
        for claim in ae.load_claims(ROOT):
            pid = claim.get("player_id")
            entry = data["players"].get(pid)
            if (not entry or claim.get("not_applied") or claim.get("level") not in ae.LEVELS
                    or ae.claim_strength(claim) < data["claim_strength"]):
                continue
            band_lo, band_hi, _ = ae.LEVELS[claim["level"]]
            for iid in (i for i in ae.claim_inputs(claim) if i in defense):
                before = float(raw[pid][iid]["value"]["grade"])
                after = before + entry["defense_shift"]
                if band_lo > 0:
                    self.assertGreaterEqual(after, min(before, ae._quantile(pools[iid], band_lo)) - 1e-3, (pid, iid))
                if band_hi < 100:
                    self.assertLessEqual(after, max(before, ae._quantile(pools[iid], band_hi)) + 1e-3, (pid, iid))
                checked += 1
        self.assertGreater(checked, 20)
        # Jokic: the defender list would raise his defense, but the analysts' rim-protection and containment
        # criticism holds those skills where they are.
        self.assertIn("claim_limit", data["players"]["player_den-nikola-jokic"])
        self.assertEqual(data["players"]["player_den-nikola-jokic"]["defense_shift"], 0.0)

    def test_a_side_held_at_its_limit_leaves_the_overall_to_the_other(self):
        """When one side is held (MAX_SHIFT or the claims), the other side carries the overall target if it can."""
        data = json.loads((ROOT / rm.CORRECTIONS_FILE).read_text())
        carried = [e for e in data["players"].values() if e.get("carried_by")]
        self.assertGreater(len(carried), 10)
        for entry in carried:
            side = entry["carried_by"]
            if abs(entry[f"{side}_shift"]) >= data["max_shift"] - 1e-6:
                continue      # the carrying side ran out too
            self.assertAlmostEqual(entry["reached"]["offense"] + entry["reached"]["defense"],
                                   entry["gap"]["offense"] + entry["gap"]["defense"], places=3, msg=entry["name"])


class DefenderListTest(unittest.TestCase):
    """STAR-DEFENSE-1206: the offense/defense split of the analysts' target follows an analyst defender ranking."""

    def test_every_listed_defender_is_a_player(self):
        import sys
        sys.path.insert(0, str(ROOT / "scripts" / "research"))
        from ratings_consensus import norm, strip_suffix
        doc = json.loads((ROOT / "data/research/analyst_defense_rankings_2026.json").read_text())
        self.assertEqual([r["rank"] for r in doc["ranks"]], list(range(1, 101)))
        self.assertTrue(doc["source"]["author"] and doc["source"]["published"] and doc["source"]["urls"])
        names = set()
        for p in load_app_canonical(ROOT)["players"]:
            names |= {norm(p["name"]), strip_suffix(norm(p["name"]))}
        for row in doc["ranks"]:
            key = norm(row.get("game_name") or row["name"])
            self.assertTrue(key in names or strip_suffix(key) in names, row["name"])

    def test_split_follows_the_list_and_keeps_the_overall(self):
        anchors = json.loads((ROOT / iv.ANCHOR_FILE).read_text())
        players = anchors["players"]
        giannis, jokic = players["player_mia-giannis-antetokounmpo"], players["player_den-nikola-jokic"]
        self.assertEqual(giannis["defense_rank"], 19)
        self.assertIsNone(jokic["defense_rank"])          # left out of the top 100
        # The defender list moves defense toward Antetokounmpo's ranking and away from Jokic's impact numbers.
        self.assertGreater(giannis["defense"], giannis["split_from_lebron"][1])
        self.assertLess(jokic["defense"], jokic["split_from_lebron"][1])
        for entry in players.values():
            if "split_from_lebron" in entry:                 # analyst-ranked: only the split changes
                self.assertAlmostEqual(entry["offense"] + entry["defense"], sum(entry["split_from_lebron"]), places=3)

    def test_jokic_defends_below_antetokounmpo_on_opening_day(self):
        canonical = _league()
        fit = iv.load_fit(ROOT)
        from nba_gm_data.offense import offensive_profile
        from nba_gm_data.save import trait_values_by_player
        traits = trait_values_by_player(canonical)
        players = {p["id"]: p for p in canonical["players"]}

        def defense(pid):
            inputs = rm.effective_inputs(canonical, pid)
            profile = offensive_profile(canonical, players[pid], traits[pid])
            return iv.predict(fit, traits[pid], players[pid], profile, inputs)["defense"]

        self.assertGreater(defense("player_mia-giannis-antetokounmpo") - defense("player_den-nikola-jokic"), 0.5)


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
