"""PASSING-TURNOVER-1216: passing execution must not cost a team turnovers (or points) by itself.

Basketball requirement: a player who becomes a better passer while his usage, shot and pass choices, risk appetite,
body and teammates stay the same must not become a worse offensive player because his passing execution improved. An
ambitious passer (high risk appetite, many passes) may turn it over more; that is behaviour, and it lives in the
tendency terms of cards.TURNOVER, not in the execution grade.

Stage 2 stays off in normal gameplay; these tests drive it directly."""
import importlib.util
import math
import random
import sys
import unittest
from pathlib import Path

from nba_gm_data.box_rates import flatten_inputs
from nba_gm_data.ratings_model import load_league_inputs
from nba_gm_data.stage2 import cards as C
from nba_gm_data.stage2 import game as G
from nba_gm_data.stage2.engine import league_constants
from nba_gm_data.stage2.game_contexts import GENERIC, league_flat_inputs, player_directory

ROOT = Path(__file__).resolve().parents[1]
EXEC = tuple(f"F{i:02d}.execution" for i in range(1, 10))
# What he is good at (an ability can only lower his turnovers at the same behaviour) and what he chooses to do (a
# behaviour can only raise them).
ABILITY = ("S16", "S17", "F.execution", "S20", "S18", "P08", "P09")
BEHAVIOUR = ("log T07", "log T06", "log T01.pass")


def _load_fit_module():
    path = ROOT / "scripts/research/s2_turnover_fit.py"
    spec = importlib.util.spec_from_file_location("s2_turnover_fit_under_test", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


class PassingTurnoverRuleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        every = league_flat_inputs(ROOT)
        cls.generic = every[GENERIC]
        cls.flats = {k: v for k, v in every.items() if k != GENERIC}
        cls.means = C.means_for(ROOT)

    def test_rule_signs_follow_ability_and_behaviour(self):
        for term in ABILITY:
            self.assertLessEqual(C.TURNOVER.get(term, 0.0), 0.0, term)    # skill never raises his turnovers
        for term in BEHAVIOUR:
            self.assertGreaterEqual(C.TURNOVER.get(term, 0.0), 0.0, term)  # risk, dribbling, passing never lower them
        self.assertEqual(C.TURNOVER.get("F.execution", 0.0), 0.0)         # no direct effect of passing execution
        self.assertLess(C.TURNOVER["log T01.shoot"], 0.0)                 # a shot-first player loses it less per chance

    def test_better_passing_execution_changes_nothing_in_his_turnover_chance(self):
        for pid in list(self.flats)[:60]:
            flat = dict(self.flats[pid])
            low = C.build_card(pid, pid, dict(flat, **{"F.execution": 40.0}), self.means)
            high = C.build_card(pid, pid, dict(flat, **{"F.execution": 80.0}), self.means)
            self.assertEqual(low.to_logit, high.to_logit)

    def test_other_skills_do_not_acquire_perverse_effects(self):
        base = dict(self.generic)
        ref = C.build_card("r", "r", base, self.means).to_logit
        for term in ABILITY:
            better = C.build_card("b", "b", dict(base, **{term: base[term] + 10.0}), self.means).to_logit
            self.assertLessEqual(better, ref + 1e-12, f"+10 {term} must not raise his turnover chance")
        for term in BEHAVIOUR:
            key = term[4:]
            riskier = C.build_card("b", "b", dict(base, **{key: min(.95, base[key] * 1.3)}), self.means).to_logit
            self.assertGreaterEqual(riskier, ref - 1e-12, f"more {key} must not lower his turnover chance")

    def test_shot_first_players_turn_it_over_less_per_chance(self):
        base = dict(self.generic)
        shooter = C.build_card("s", "s", dict(base, **{"T01.shoot": base["T01.shoot"] * 1.5}), self.means)
        ref = C.build_card("r", "r", base, self.means)
        self.assertLess(shooter.to_logit, ref.to_logit)


class _Counting(G.Game):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.tov = 0

    def _turnover(self, off, de, slot):
        self.tov += 1
        return super()._turnover(off, de, slot)


class PassingTurnoverGameTest(unittest.TestCase):
    """A real elite passer against the same passer with a poor passer's execution grades, through the possession loop."""
    N = 40_000

    @classmethod
    def setUpClass(cls):
        cls.raw = load_league_inputs(ROOT)
        cls.dir = player_directory(ROOT)
        cls.by_name = {info["name"]: pid for pid, info in cls.dir.items() if pid in cls.raw}
        cls.means = C.means_for(ROOT)
        cls.league = league_constants(ROOT)

    def _card(self, name, execution_from=None):
        pid = self.by_name[name]
        inputs = dict(self.raw[pid])
        if execution_from is not None:
            donor = self.raw[self.by_name[execution_from]]
            for k in EXEC:
                inputs[k] = donor[k]
        return C.build_card(pid, name, flatten_inputs(inputs), self.means, self.dir[pid]["group"]), self.dir[pid]["group"]

    def _team(self, tag, cards):
        t = G.TeamState(tag, tag, [c for c, _ in cards], [48.0] * 5, list(range(5)), [g for _, g in cards], 0.0, 0.0,
                        self.league)
        t.on = [0, 1, 2, 3, 4]
        return t

    def _play(self, passer, execution_from):
        mates = ("Desmond Bane", "Herbert Jones", "Kon Knueppel", "Daniel Gafford")
        opp = ("Jamal Murray", "Christian Braun", "Cameron Johnson", "Aaron Gordon", "Nikola Jokić")
        off = self._team("off", [self._card(passer, execution_from)] + [self._card(n) for n in mates])
        de = self._team("def", [self._card(n) for n in opp])
        rng = random.Random(0)
        g = _Counting(off, de, rng, loop={"coach": 0.0})
        g.period = 2
        g._matchups()
        points = 0
        starts = ["made"] * 40 + ["dreb"] * 33 + ["steal"] * 8 + ["dead"] * 19
        for k in range(self.N):
            rng.seed(1216 * 10_000_019 + k)
            g.t_left = 600.0
            g.pending_sub = False
            g.dead = False
            off.points = de.points = 0
            off.team_fouls = off.fouls_late = de.fouls_late = 0
            de.team_fouls = k % 7
            for t in (off, de):
                t.out.clear()
                for row in t.stats:
                    row[G.S_PF] = 0
            g.possession(off, de, starts[(k * 37) % 100])
            points += off.points
        return 100.0 * points / self.N, 100.0 * g.tov / self.N

    def test_elite_passer_is_not_worse_than_the_same_man_with_poor_passing(self):
        own_pts, own_tov = self._play("Luka Dončić", None)
        poor_pts, poor_tov = self._play("Luka Dončić", "Daniel Gafford")
        # Before the correction his own passing cost his team about 1.9 points and 2.2 turnovers per 100.
        self.assertGreater(own_pts - poor_pts, -0.3)
        self.assertLess(own_tov - poor_tov, 0.6)


class SignLimitedFitTest(unittest.TestCase):
    """The fitting procedure keeps an ability from raising turnovers even when the data pushes it up."""

    def test_limited_term_stays_in_its_box(self):
        fit = _load_fit_module()
        rng = random.Random(7)
        rows = []
        for i in range(120):
            skill = rng.uniform(30, 90)
            risk = rng.uniform(.2, .8)
            # Truth: turnovers rise with risk AND (through a hidden role) with the skill grade.
            z = -1.9 + 1.2 * risk + 0.02 * (skill - 60)
            p = 1 / (1 + math.exp(-z))
            rows.append({"x": [1.0, risk, skill], "n": 1000, "pts": [0.0] * fit.BINS, "minutes": 2000.0,
                         "real36": 36 * 1000 * p / 2000.0, "w": 2000.0})
        free = fit.fit_rule(rows, [-1.0, 0.0, 0.0], {})
        limited = fit.fit_rule(rows, [-1.0, 0.0, 0.0], {2: (-math.inf, 0.0)})
        zeroed = fit.fit_rule(rows, [-1.0, 0.0, 0.0], {2: (0.0, 0.0)})
        self.assertGreater(free[2], 0.01)       # the data does push the skill term up
        self.assertLessEqual(limited[2], 0.0)   # the limit holds
        self.assertEqual(zeroed[2], 0.0)


if __name__ == "__main__":
    unittest.main()
