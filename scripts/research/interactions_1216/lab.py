"""Possession lab for the active Stage 2 engine (INTERACTIONS-1216). Research only: nothing here changes the engine.

It plays single possessions of one fixed five on offense against one fixed five on defense, through the engine's own
`stage2.game.Game.possession` (finisher draw, ball screens and coverage, matchups, turnover, shot, fouls, rebounds,
second chances). Two things make small interaction effects measurable:

- Common random numbers. Possession k of every arm is seeded with (seed, k), so two arms that differ in one player
  play most possessions identically and their difference is not buried in game-to-game luck.
- Expected points. A possession's points are recorded minus (made - make chance) x shot value on every unfouled shot
  and minus (makes - expected makes) on free throws. Same mean, much less noise.

Possessions are dealt into B batches (k % B). Every statistic is computed per batch and every contrast is formed per
batch, so the reported standard error is the paired one.

No clock, coach, fatigue, score effect or substitutions: these are fixed-five half-court-and-transition possessions.
"""
from __future__ import annotations

import copy
import math
import random
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "src"))

import nba_gm_data.stage2.game as G  # noqa: E402
import nba_gm_data.stage2.screens as SC  # noqa: E402
from nba_gm_data.box_rates import flatten_inputs  # noqa: E402
from nba_gm_data.ratings_model import load_league_inputs  # noqa: E402
from nba_gm_data.stage2.cards import build_card, means_for  # noqa: E402
from nba_gm_data.stage2.engine import league_constants  # noqa: E402
from nba_gm_data.stage2.game_contexts import player_directory  # noqa: E402

_RAW = load_league_inputs(ROOT)
_DIR = player_directory(ROOT)
_BY_NAME = {info["name"]: pid for pid, info in _DIR.items() if pid in _RAW}
MEANS = means_for(ROOT)
LEAGUE = league_constants(ROOT)


# ---- players ---------------------------------------------------------------------------------------------------------
@dataclass
class Player:
    pid: str
    name: str
    group: str
    inputs: dict
    edits: tuple = ()
    _card: object = field(default=None, repr=False)

    @property
    def flat(self) -> dict:
        return flatten_inputs(self.inputs)

    @property
    def card(self):
        if self._card is None:
            self._card = build_card(self.pid, self.name, self.flat, MEANS, self.group)
        return self._card

    def with_from(self, donor: "Player", keys, label: str) -> "Player":
        """This player with some whole input records transplanted from another real player."""
        inputs = dict(self.inputs)
        for k in keys:
            inputs[k] = copy.deepcopy(donor.inputs[k])
        return Player(self.pid, f"{self.name} [{label}]", self.group, inputs, (*self.edits, label))


def P(name: str) -> Player:
    pid = _BY_NAME[name]
    return Player(pid, name, _DIR[pid]["group"], _RAW[pid])


def five(*names) -> list[Player]:
    return [n if isinstance(n, Player) else P(n) for n in names]


# Input families, by the approved model's ids.
PASSING = tuple(f"F{i:02d}.{part}" for i in range(1, 10) for part in ("recognition", "execution"))
PASSING_READS = tuple(k for k in PASSING if k.endswith("recognition"))
SHOOTING_THREES = ("S01", "S02", "S03", "T02", "T03")
CONTAINMENT = ("S33", "S34", "S41", "P07")
RIM_PROTECTION = ("S36", "S37", "P03")
# Read by no game calculation on their own (tasks/input-impact-1215.md): the negative control.
UNREAD = ("S13", "S14", "S21", "S22", "S25", "S26", "S46", "T10")

# Three real 2025-26 opposing fives.
OPPONENTS = {
    "OKC": ("Shai Gilgeous-Alexander", "Luguentz Dort", "Jalen Williams", "Chet Holmgren", "Isaiah Hartenstein"),
    "DEN": ("Jamal Murray", "Christian Braun", "Cameron Johnson", "Aaron Gordon", "Nikola Jokić"),
    "NYK": ("Jalen Brunson", "Mikal Bridges", "OG Anunoby", "Josh Hart", "Karl-Anthony Towns"),
}


# ---- recording -------------------------------------------------------------------------------------------------------
_STACK: list[list] = []
_orig_sig = G._sig


def _sig_probe(z: float) -> float:
    v = _orig_sig(z)
    if _STACK and _STACK[-1][0] is None:   # the first chance computed inside _shot is the make chance
        _STACK[-1][0] = v
    return v


G._sig = _sig_probe
KIND_NAMES = [k[0] for k in G.KINDS]


class Rec(G.Game):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.acc: dict = {}
        self.corr = 0.0
        self.sig: list = []

    def add(self, key, value: float = 1.0) -> None:
        self.acc[key] = self.acc.get(key, 0.0) + value

    def _screen(self, off, de, slot, kind):
        play = super()._screen(off, de, slot, kind)
        if play is not None:
            cov = SC.COVERAGE_NAMES[play.cov]
            role = "handler" if play.handler else "roll"
            self.add(("screen", role, cov))
            if not play.handler:
                self.add(("roller_group", off.groups[off.on[slot]]))
        return play

    def _free_throws(self, off, de, slot, n):
        before = off.points
        made = super()._free_throws(off, de, slot, n)
        self.corr += (off.points - before) - n * off.cards[off.on[slot]].ft
        self.add(("fta", slot), n)
        return made

    def _turnover(self, off, de, slot):
        self.add(("tov", slot))
        return super()._turnover(off, de, slot)

    def _shot(self, off, de, slot, kind, *, final=False, putback=False, scr=None):
        rec = [None, False, False]
        _STACK.append(rec)
        try:
            out = super()._shot(off, de, slot, kind, final=final, putback=putback, scr=scr)
        finally:
            _STACK.pop()
        p = rec[0]
        pts = G.KPTS[kind]
        if not rec[1]:
            self.corr += ((1.0 if rec[2] else 0.0) - p) * pts
        name = KIND_NAMES[kind]
        self.add(("try", slot, name))
        self.add(("p", slot, name), p)
        self.add(("ev", slot, name), p * pts)
        if rec[1]:
            self.add(("foul", slot, name))
        if kind in G.SELF_KINDS or kind == G.RIM_FINISH:
            tag = "scr" if scr is not None else "noscr"
            self.add(("try_" + tag, slot, name))
            self.add(("ev_" + tag, slot, name), p * pts)
            if scr is not None:
                cov = SC.COVERAGE_NAMES[scr.cov]
                self.add(("try_cov", cov))
                self.add(("ev_cov", cov), p * pts)
        return out

    def _shooting_fouler(self, de, j, zone):
        if _STACK:
            _STACK[-1][1] = True
        return super()._shooting_fouler(de, j, zone)

    def _record_make(self, off, de, slot, kind):
        if _STACK:
            _STACK[-1][2] = True
        return super()._record_make(off, de, slot, kind)


_STARTS = ["made"] * 40 + ["dreb"] * 33 + ["steal"] * 8 + ["dead"] * 19
B = 40


def _team(players: list[Player], tag: str) -> G.TeamState:
    cards = [p.card for p in players]
    t = G.TeamState(tag, tag, cards, [48.0] * 5, list(range(5)), [p.group for p in players], 0.0, 0.0, LEAGUE)
    t.on = [0, 1, 2, 3, 4]
    return t


def possessions(offense: list[Player], defense: list[Player], n: int, seed: int, *, scheme=(0.0, 0.0),
                game_cls=Rec) -> list[dict]:
    """n possessions of `offense` against `defense`; returns B dicts of summed counters (one per batch)."""
    off, de = _team(offense, "off"), _team(defense, "def")
    de.scheme = scheme
    rng = random.Random(0)
    g = game_cls(off, de, rng, loop={"coach": 0.0})
    g.period = 2
    g._matchups()
    batches = [dict() for _ in range(B)]
    for k in range(n):
        rng.seed(seed * 10_000_019 + k)
        g.acc = batches[k % B]
        g.corr = 0.0
        g.t_left = 600.0
        g.pending_sub = False
        g.dead = False
        off.points = de.points = 0
        off.team_fouls = off.fouls_late = de.fouls_late = 0
        de.team_fouls = (k // B) % 7
        for t in (off, de):
            t.out.clear()
            for row in t.stats:
                row[G.S_PF] = 0
        o0, d0 = sum(r[G.S_ORB] for r in off.stats), sum(r[G.S_DRB] for r in de.stats)
        g.possession(off, de, _STARTS[(k * 37 + k // B) % 100])
        g.add(("poss",))
        g.add(("pts_raw",), off.points)
        g.add(("pts",), off.points - g.corr)
        g.add(("orb",), sum(r[G.S_ORB] for r in off.stats) - o0)
        g.add(("drb",), sum(r[G.S_DRB] for r in de.stats) - d0)
    return batches


def merge(*runs: list[dict]) -> list[dict]:
    """Pool several runs (e.g. the same five against three opponents) batch by batch."""
    out = [dict() for _ in range(B)]
    for run in runs:
        for b, d in enumerate(run):
            for k, v in d.items():
                out[b][k] = out[b].get(k, 0.0) + v
    return out


def arm(offense: list[Player], n: int, seed: int, opponents=OPPONENTS, **kw) -> list[dict]:
    return merge(*(possessions(offense, five(*names), n, seed + i, **kw) for i, names in enumerate(opponents.values())))


def defense_arm(defense: list[Player], n: int, seed: int, opponents=OPPONENTS, **kw) -> list[dict]:
    """The same three real fives on offense against `defense`."""
    return merge(*(possessions(five(*names), defense, n, seed + i, **kw) for i, names in enumerate(opponents.values())))


# ---- statistics ------------------------------------------------------------------------------------------------------
def total(d: dict, head: str, slot=None, kinds=None) -> float:
    s = 0.0
    for k, v in d.items():
        if k[0] == head and (slot is None or k[1] == slot) and (kinds is None or k[2] in kinds):
            s += v
    return s


def ortg(d):
    return 100.0 * d[("pts",)] / d[("poss",)]


def per100(head, slot=None, kinds=None):
    return lambda d: 100.0 * total(d, head, slot, kinds) / d[("poss",)]


def make_pct(slot=None, kinds=None):
    def f(d):
        t = total(d, "try", slot, kinds)
        return 100.0 * total(d, "p", slot, kinds) / t if t else math.nan
    return f


def shot_value(slot=None, kinds=None, head=""):
    def f(d):
        t = total(d, "try" + head, slot, kinds)
        return total(d, "ev" + head, slot, kinds) / t if t else math.nan
    return f


def coverage_share(cov):
    def f(d):
        t = total(d, "screen")
        s = sum(v for k, v in d.items() if k[0] == "screen" and k[2] == cov)
        return 100.0 * s / t if t else math.nan
    return f


def summary(vals: list[float]) -> tuple[float, float]:
    vals = [v for v in vals if not math.isnan(v)]
    n = len(vals)
    if n < 2:
        return math.nan, math.nan
    m = sum(vals) / n
    var = sum((v - m) ** 2 for v in vals) / (n - 1)
    return m, math.sqrt(var / n)


def contrast(metric, terms: list[tuple[float, list[dict]]]) -> tuple[float, float]:
    """Sum of weight x metric(arm), formed per batch: (estimate, paired standard error)."""
    return summary([sum(w * metric(a[b]) for w, a in terms) for b in range(B)])


def level(metric, a: list[dict]) -> float:
    return contrast(metric, [(1.0, a)])[0]


def did(metric, a1, b1, a2, b2) -> dict:
    """(A - B beside context 1) - (A - B beside context 2)."""
    e1, s1 = contrast(metric, [(1, a1), (-1, b1)])
    e2, s2 = contrast(metric, [(1, a2), (-1, b2)])
    d, sd = contrast(metric, [(1, a1), (-1, b1), (-1, a2), (1, b2)])
    return {"effect_1": e1, "effect_1_se": s1, "effect_2": e2, "effect_2_se": s2, "did": d, "did_se": sd}
