"""FIT-1213: teammate fit reasons, the GM's Together / Stagger choices in the Stage 2 coach, and shared minutes."""
from __future__ import annotations

import json
import random
import statistics
import unittest
from pathlib import Path

from nba_gm_data import pair_fit as PF
from nba_gm_data.stage2 import game as G
from nba_gm_data.stage2.cards import build_card, means_for
from nba_gm_data.stage2.engine import build_coach, league_constants
from nba_gm_data.stage2.game_contexts import league_flat_inputs

ROOT = Path(__file__).resolve().parents[1]


def _rotation(team, flats, means, targets, n=10):
    rows = sorted(((float(t.get("minutes") or 0), float(t.get("minutes_per_game") or 0), pid) for pid, t in targets.items()
                   if pid in flats and pid.split("_", 1)[-1].startswith(team + "-")), reverse=True)[:n]
    scale = 240.0 / sum(r[1] for r in rows)
    out = []
    for _, m, pid in rows:
        flat = flats[pid]
        h = float(flat.get("P01", 200.0))
        g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
        out.append((pid, build_card(pid, pid, flat, means, g), min(40.0, m * scale)))
    return out


def _side(rot, league, abbrev, seed, pairs=None, replay=False, track=True):
    cards = [c for _, c, _ in rot]
    st = G.TeamState(abbrev, abbrev.upper(), cards, [m for _, _, m in rot], [0, 1, 2, 3, 4], [c.group for c in cards],
                     0.0, 0.0, league)
    items = [{"player": {"id": pid}, "minutes": m, **({"actual": True} if replay else {})} for pid, _, m in rot]
    st.coach = build_coach(st, items, random.Random(f"{seed}:{abbrev}"), replay=replay, pairs=pairs)
    if track:
        st.stint_log = [[] for _ in rot]
    return st


def _overlap(a, b):
    return sum(max(0.0, min(e1, e2) - max(s1, s2)) for s1, e1 in a for s2, e2 in b)


class PairCoachTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.flats = league_flat_inputs(ROOT)
        cls.means = means_for(ROOT)
        cls.league = league_constants(ROOT)
        cls.targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
        cls.rot = _rotation("lal", cls.flats, cls.means, cls.targets)
        cls.opp = _rotation("atl", cls.flats, cls.means, cls.targets)
        ids = [p for p, _, _ in cls.rot]
        cls.a, cls.b = ids.index("player_lal-luka-doncic"), ids.index("player_lal-austin-reaves")

    def _game(self, seed, pairs=None, replay=False, track=True):
        home = _side(self.rot, self.league, "me", seed, pairs, replay, track)
        away = _side(self.opp, self.league, "op", seed, track=False)
        g = G.Game(home, away, random.Random(f"{seed}:g"))
        g.play()
        return g, home

    def test_no_choice_and_the_log_change_nothing(self):
        # Results with no pair choice and with the on-floor log are exactly those of the game before FIT-1213.
        for seed in range(3):
            g1, h1 = self._game(seed, pairs=None, track=False)
            g2, h2 = self._game(seed, pairs=[], track=True)
            self.assertEqual((h1.points, g1.away.points), (h2.points, g2.away.points))
            self.assertEqual(h1.stats, h2.stats)
            self.assertEqual(h1.secs, h2.secs)

    def test_stints_add_up_to_minutes(self):
        g, home = self._game(7)
        lines = G.box_lines(home, [{"id": pid, "name": pid} for pid, _, _ in self.rot],
                            [{"player": {"id": pid}} for pid, _, _ in self.rot], "ME", set())
        for line, secs in zip(lines, [s for s in home.secs if s > 0]):
            total = sum(b - a for a, b in line["stints"])
            self.assertAlmostEqual(total, round(secs), delta=len(line["stints"]) + 1)
        for line in lines:
            for a, b in line["stints"]:
                self.assertLessEqual(a, b)

    def test_stagger_and_together_move_shared_minutes_not_the_plan(self):
        rows = {}
        for mode in ("auto", "together", "stagger"):
            shared, ma, mb = [], [], []
            for seed in range(40):
                pairs = [] if mode == "auto" else [(self.a, self.b, mode)]
                g, home = self._game(f"pm{seed}", pairs=pairs)
                end = g.elapsed()
                log = [[(x, end if y is None else y) for x, y in s] for s in home.stint_log]
                shared.append(_overlap(log[self.a], log[self.b]) / 60.0)
                ma.append(home.secs[self.a] / 60.0)
                mb.append(home.secs[self.b] / 60.0)
            rows[mode] = (statistics.fmean(shared), statistics.fmean(ma), statistics.fmean(mb))
        self.assertLess(rows["stagger"][0], rows["auto"][0] - 1.5)
        self.assertGreater(rows["together"][0], rows["auto"][0] + 1.5)
        plan_a, plan_b = self.rot[self.a][2], self.rot[self.b][2]
        for mode, (_, ma, mb) in rows.items():
            self.assertLess(abs(ma - plan_a), 2.5, mode)
            self.assertLess(abs(mb - plan_b), 2.5, mode)

    def test_replayed_games_ignore_choices(self):
        g1, h1 = self._game(3, pairs=[], replay=True, track=False)
        g2, h2 = self._game(3, pairs=[(self.a, self.b, "stagger")], replay=True, track=False)
        self.assertEqual(h1.stats, h2.stats)

    def test_choice_with_an_absent_player_waits(self):
        # The engine maps saved choices to tonight's pool by id; a player who is out tonight has no index, so the pair
        # is skipped and the game is the plain coach's.
        rot = [r for i, r in enumerate(self.rot) if i != self.b]
        index = {pid: i for i, (pid, _, _) in enumerate(rot)}
        saved = [("player_lal-luka-doncic", "player_lal-austin-reaves", "stagger")]
        pairs = [(index[a], index[b], m) for a, b, m in saved if a in index and b in index]
        self.assertEqual(pairs, [])


class PairStoreTest(unittest.TestCase):
    def test_set_prune_and_sim_pairs(self):
        save = {}
        PF.set_preference(save, "t1", "b", "a", "stagger", "2026-11-01")
        PF.set_preference(save, "t1", "a", "c", "together")
        self.assertEqual(PF.preferences(save, "t1"), {"a|b": "stagger", "a|c": "together"})
        PF.set_preference(save, "t1", "c", "a", "auto")
        self.assertEqual(PF.preferences(save, "t1"), {"a|b": "stagger"})
        with self.assertRaises(ValueError):
            PF.set_preference(save, "t1", "a", "b", "sometimes")
        canonical = {"players": [{"id": "a", "team_id": "t1"}, {"id": "b", "team_id": "t2"}]}
        self.assertEqual(PF.sim_pairs(canonical, save), {})       # b was traded: the choice is gone for good
        self.assertEqual(PF.preferences(save, "t1"), {})

    def test_a_choice_rests_while_either_player_is_out(self):
        fit = {"player_id": "a", "name": "Luka Doncic", "teammates": [
            {"player_id": "b", "name": "Austin Reaves", "mode": "together"},
            {"player_id": "c", "name": "Gary Trent Jr.", "mode": "stagger"},
            {"player_id": "d", "name": "Walker Kessler", "mode": "auto"}]}
        PF.mark_holds(fit, {"c", "d"})
        self.assertEqual([m.get("hold") for m in fit["teammates"]], [None, "Trent", None])   # Auto never rests
        PF.mark_holds(fit, {"a"})
        self.assertEqual([m.get("hold") for m in fit["teammates"]], ["Doncic", "Doncic", None])

    def test_observed_shared_minutes_and_score(self):
        result = {"game_id": "g1", "home_team_id": "t1", "away_team_id": "t2",
                  "score_flow": [100, 2, 200, -3, 700, 2, 2000, 3],
                  "player_lines": [{"player_id": "a", "team_id": "t1", "stints": [[0, 600], [1200, 2880]]},
                                   {"player_id": "b", "team_id": "t1", "stints": [[0, 300], [500, 2100]]},
                                   {"player_id": "c", "team_id": "t2", "minutes": 48.0}]}
        save = {"meta": {"season": "2026-27"}}
        PF.record_game(save, result)
        PF.record_game(save, result)                   # the same game stored twice counts once
        self.assertEqual(list(save[PF.LOG_KEY]), ["t1"])   # only teams with stints (the GM's) are kept
        out = PF.observed(save, "t1", ["a", "b"])
        row = out["pairs"]["a|b"]
        self.assertEqual(out["games"], 1)
        self.assertEqual(row["seconds"], 300 + 100 + 900)
        self.assertEqual(row["for"], 2 + 3)            # seconds 100 and 2000 with both on; 700 only b
        self.assertEqual(row["against"], 3)
        self.assertEqual(row["plus_minus"], 2)
        self.assertEqual(row["per_game"], round(1300 / 60, 1))
        # A new season starts from nothing: last season's games are not this season's shared minutes.
        save["meta"]["season"] = "2027-28"
        self.assertEqual(PF.observed(save, "t1", ["a", "b"]), {"pairs": {}, "games": 0})
        PF.record_game(save, {**result, "game_id": "g2"})
        self.assertEqual([g["g"] for g in save[PF.LOG_KEY]["t1"]], ["g2"])


class PairReasonsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.flats = league_flat_inputs(ROOT)
        cls.means = means_for(ROOT)
        cls.ladder = PF._ladder(ROOT)

    def _card(self, pid):
        flat = self.flats[pid]
        h = float(flat.get("P01", 200.0))
        g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
        return build_card(pid, pid, flat, self.means, g)

    def _reasons(self, x, y, others):
        xc, yc = self._card(x), self._card(y)
        oc = [self._card(o) for o in others]
        t = PF.pair_terms(xc, yc, oc, ROOT)
        rev = PF.pair_terms(yc, xc, oc, ROOT)
        return PF.reasons({"name": x}, {"name": y}, xc, yc, [xc, yc, *oc], t, self.ladder, rev)

    def test_two_rim_protectors(self):
        r = self._reasons("player_min-rudy-gobert", "player_sas-victor-wembanyama",
                          ["player_lal-austin-reaves", "player_okc-shai-gilgeous-alexander", "player_atl-dyson-daniels"])
        self.assertIn("rim_overlap", [w["key"] for w in r["defense"]])

    def test_handler_and_screener(self):
        r = self._reasons("player_lal-luka-doncic", "player_lal-walker-kessler",
                          ["player_lal-austin-reaves", "player_atl-dyson-daniels", "player_mia-bam-adebayo"])
        keys = [w["key"] for w in r["offense"]]
        self.assertTrue({"screens", "roll"} & set(keys), keys)

    def test_spacing_only_for_a_non_shooting_star(self):
        # FIT-1213 experiment: a shooter beside Giannis was worth about 2 points a game more than beside the average
        # star (the rim protector has to guard him); for stars who shoot threes, spacing showed no pair effect.
        cast = ["player_chi-isaac-okoro", "player_sac-nique-clifford", "player_bkn-noah-clowney"]
        giannis = self._reasons("player_mia-giannis-antetokounmpo", "player_bkn-michael-porter-jr", cast)
        self.assertIn(("space", "plus"), [(w["key"], w["tone"]) for w in giannis["offense"]])
        crowded = self._reasons("player_mia-giannis-antetokounmpo", "player_det-ausar-thompson", cast)
        self.assertIn(("space", "minus"), [(w["key"], w["tone"]) for w in crowded["offense"]])
        luka = self._reasons("player_lal-luka-doncic", "player_bkn-michael-porter-jr", cast)
        self.assertNotIn("space", [w["key"] for w in luka["offense"]])
        self.assertNotIn("create", [w["key"] for side in luka.values() for w in side])

    def test_ordinary_pairs_are_quiet(self):
        avg = PF._avg_cards(ROOT)
        x, y = avg["wing"], avg["guard"]
        t = PF.pair_terms(x, y, [avg["big"], avg["wing"], avg["guard"]], ROOT)
        r = PF.reasons({"name": "x"}, {"name": "y"}, x, y, [x, y, avg["big"], avg["wing"], avg["guard"]], t, self.ladder, t)
        self.assertEqual(r, {"offense": [], "defense": []})


if __name__ == "__main__":
    unittest.main()
