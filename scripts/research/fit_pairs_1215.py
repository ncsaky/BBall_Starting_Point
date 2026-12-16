"""Pass 6.1 fit research (PASS61-FIT): which two-teammate relationships the active Stage 2 engine really plays, and
how big they are, on real rosters from a copy of the Dec 19 2034 Washington save.

Nothing here changes the engine. The games are the engine's own (stage2.game.Game) with the coach off and fixed fives
(the style of fit_pairs_1213.py); a thin subclass only records what happens:
- every shot's make chance (so a five's points can be counted as expected points: the realized points minus, for each
  ordinary shot and free throw, made-or-missed less its chance; same average, far less noise);
- every ball screen: the handler, the screener, the two defenders in the action and the coverage the defense chose;
- who guarded whom on each shot, offensive and defensive rebounds.

Commands (from the worktree root; one heavy job at a time, nice -n 10):
  PYTHONPATH=src nice -n 10 python scripts/research/fit_pairs_1215.py dump --save <copy>.json --out output/p61-fit/research
  PYTHONPATH=src nice -n 10 python scripts/research/fit_pairs_1215.py pilot --dir output/p61-fit/research
  PYTHONPATH=src nice -n 10 python scripts/research/fit_pairs_1215.py factorial --dir output/p61-fit/research --games 120
  PYTHONPATH=src nice -n 10 python scripts/research/fit_pairs_1215.py quartets --dir output/p61-fit/research --games 400
  PYTHONPATH=src nice -n 10 python scripts/research/fit_pairs_1215.py pair --dir output/p61-fit/research --games 600 \
      --five "Tyrese Haliburton,Cason Wallace,AJ Dybantsa,Collin Murray-Boyles,Walker Kessler" \
      --pair "Walker Kessler,Collin Murray-Boyles"

factorial: every five from a team's ten most-used players (252 fives) against three opponents; per five its expected
net points per 100 possessions; then each pair's interaction (how much better or worse the five does with both than
their separate values predict, centred so each player's pairs average zero), the look-alike contrasts (two similar
players beside the same teammate, averaged over every shared lineup) and per-pair mechanism diagnostics.
quartets: two similar players (A, B) beside a teammate (T1) and beside a control teammate (T2) with three fixed
others, on other teams' rosters: the difference in differences and the same diagnostics.
"""
from __future__ import annotations

import argparse
import itertools
import json
import math
import random
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

import nba_gm_data.stage2.game as G  # noqa: E402
import nba_gm_data.stage2.screens as SC  # noqa: E402
from nba_gm_data.stage2.cards import build_card, means_for  # noqa: E402
from nba_gm_data.stage2.engine import league_constants  # noqa: E402

COV = {SC.SWITCH: "switch", SC.DROP: "drop", SC.SHOW: "show", SC.BLITZ: "trap"}

# ---- probes (research only; the engine's functions are wrapped, never changed) -----------------------------------
_STACK: list[list] = []          # per open _shot call: [make chance, fouled, made]
_orig_sig = G._sig


def _sig_probe(z: float) -> float:
    v = _orig_sig(z)
    if _STACK:
        top = _STACK[-1]
        if top[0] is None:       # the first chance computed inside _shot is the make chance
            top[0] = v
    return v


_COV_ARGS: list = [None]
_orig_cov = SC.coverage_logits


def _cov_probe(handler, screener_def, ball_def, screener_is_big, s=None, star=0.0):
    _COV_ARGS[0] = (handler.pid, screener_def.pid, ball_def.pid)
    return _orig_cov(handler, screener_def, ball_def, screener_is_big, s, star)


def install_probes() -> None:
    G._sig = _sig_probe
    SC.coverage_logits = _cov_probe


class Probe(G.Game):
    """The engine's game, recording expected points and pair diagnostics into self.rec (a dict of lists)."""

    def __init__(self, *a, rec: dict | None = None, **k):
        super().__init__(*a, **k)
        self.rec = rec if rec is not None else {}
        self.corr = {True: 0.0, False: 0.0}      # realized minus expected, per side (home True)
        self._scr_info = None

    def _add(self, key, values) -> None:
        row = self.rec.get(key)
        if row is None:
            self.rec[key] = list(values)
        else:
            for i, v in enumerate(values):
                row[i] += v

    def _screen(self, off, de, slot, kind):
        _COV_ARGS[0] = None
        play = super()._screen(off, de, slot, kind)
        if play is None:
            self._scr_info = None
            return None
        h, sd, bd = _COV_ARGS[0]
        shooter = off.cards[off.on[slot]].pid
        if play.handler:
            handler, screener = shooter, off.cards[off.on[play.screener]].pid
        else:
            handler, screener = h, shooter
        self._scr_info = (off is self.home, handler, screener, bd, sd, COV[play.cov], play.handler)
        return play

    def _shooting_fouler(self, de, j, zone):
        if _STACK:
            _STACK[-1][1] = True
        return super()._shooting_fouler(de, j, zone)

    def _record_make(self, off, de, slot, kind):
        if _STACK:
            _STACK[-1][2] = True
        return super()._record_make(off, de, slot, kind)

    def _free_throws(self, off, de, slot, n):
        before = off.points
        made = super()._free_throws(off, de, slot, n)
        p = off.cards[off.on[slot]].ft + self.L["ft_level"]
        self.corr[off is self.home] += (off.points - before) - n * p
        return made

    def _turnover(self, off, de, slot):
        info, self._scr_info = self._scr_info, None
        if info is not None:
            home, handler, screener, bd, sd, cov, is_handler = info
            # A turnover on a screen play: 0 points, one play.
            if home:
                self._add(("hscr" if is_handler else "roll", handler, screener), (1, 0.0, 0.0, 1, cov == "drop", cov == "switch", cov == "show", cov == "trap"))
            else:
                self._add(("dscr", bd, sd, "handler" if is_handler else "roll"), (1, 0.0, 0.0, 1, cov == "drop", cov == "switch", cov == "show", cov == "trap"))
        return super()._turnover(off, de, slot)

    def _shot(self, off, de, slot, kind, *, final=False, putback=False, scr=None):
        info = self._scr_info if scr is not None else None
        self._scr_info = None
        rec = [None, False, False]
        _STACK.append(rec)
        try:
            out = super()._shot(off, de, slot, kind, final=final, putback=putback, scr=scr)
        finally:
            _STACK.pop()
        p = rec[0] if rec[0] is not None else 0.0
        pts = G.KPTS[kind]
        home = off is self.home
        if not rec[1]:
            self.corr[home] += ((1.0 if rec[2] else 0.0) - p) * pts
        ev = p * pts
        shooter = off.cards[off.on[slot]]
        j = off.defender_of[slot] if scr is None else scr.def_slot
        dcard = de.cards[de.on[j]]
        assigned = de.cards[de.on[off.defender_of[slot]]]
        if home:
            self._add(("fga", shooter.pid), (1, ev))
            # offense: how good his assigned defender is (containment), per shot
            self._add(("guarded_by", shooter.pid), (1, assigned.contain_d, assigned.rim_d))
        else:
            # defense: who our defender was and how dangerous the scorer (usage) and the shot (expected points)
            self._add(("guard", assigned.pid), (1, shooter.usage, ev))
        if info is not None:
            h, handler, screener, bd, sd, cov, is_handler = info
            row = (1, ev, 1.0 if rec[1] else 0.0, 0, cov == "drop", cov == "switch", cov == "show", cov == "trap")
            if home:
                self._add(("hscr" if is_handler else "roll", handler, screener), row)
            else:
                self._add(("dscr", bd, sd, "handler" if is_handler else "roll"), row)
        return out


# ---- data ----------------------------------------------------------------------------------------------------------
def dump(save_path: Path, out_dir: Path) -> None:
    """Every rostered player's flat inputs, card traits and percentiles, and each team's players by planned minutes."""
    from nba_gm_data import app_actions as aa
    from nba_gm_data import fit_map as FM
    from nba_gm_data.save import (canonical_with_save, ensure_league_save_defaults, load_save,
                                  player_display_attribute_summary, rotation_plans)
    from nba_gm_data.stage2.cards import flat_for_player
    t0 = time.time()
    canonical = aa.load_app_canonical(ROOT)
    save = ensure_league_save_defaults(load_save(save_path), canonical)
    active = canonical_with_save(canonical, save)
    teams: dict[str, list] = {}
    for p in active.get("players", []):
        if p.get("team_id") and not p.get("_inactive_player"):
            teams.setdefault(str(p["team_id"]), []).append(p)
    out: dict = {"save": str(save_path), "season": save.get("meta", {}).get("season"), "players": {}, "teams": {}}
    flats = {}
    for tid, rows in teams.items():
        plan = rotation_plans(active, save, tid)[1]
        ids = [str(p["id"]) for p in rows]
        cast = FM.players(ROOT, active, ids, plan)
        out["teams"][tid] = sorted(ids, key=lambda i: -float(plan.get(i, 0) or 0))
        for pid, P in cast.items():
            p = next(r for r in rows if str(r["id"]) == pid)
            c = P.card
            summary = player_display_attribute_summary(active, pid)
            out["players"][pid] = {
                "name": P.name, "team": tid, "group": P.group, "pos": P.position, "min": round(P.minutes, 1),
                "ovr": round(float(summary.get("overall", 0)), 1), "off": round(float(summary.get("offense", 0)), 1),
                "def": round(float(summary.get("defense", 0)), 1), "age": p.get("age"),
                "raw": {k: round(v, 4) for k, v in P.raw.items()}, "pct": {k: round(v, 3) for k, v in P.pct.items()},
                "gpct": {k: round(v, 3) for k, v in P.gpct.items()},
                "card": {k: round(float(getattr(c, k)), 4) for k in (
                    "usage", "create", "space", "contain_d", "closeout_d", "onball_d", "rot_d", "post_d", "lanes_d",
                    "burst", "length", "foul_ctrl", "scr_w", "roll_share", "screen_q", "nav", "pull_threat", "rim_d",
                    "perim_d", "press_d", "height", "d_foul", "ast_w", "speed", "reach", "pace")}}
            flats[pid] = flat_for_player(active, p)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "cast.json").write_text(json.dumps(out))
    (out_dir / "flats.json").write_text(json.dumps(flats))
    print(f"dumped {len(out['players'])} players in {time.time() - t0:.1f}s", file=sys.stderr)


class Lab:
    def __init__(self, data_dir: Path):
        self.cast = json.loads((data_dir / "cast.json").read_text())
        self.flats = json.loads((data_dir / "flats.json").read_text())
        self.means = means_for(ROOT)
        self.league = league_constants(ROOT)
        self.P = self.cast["players"]
        self._cards: dict = {}

    def pid(self, name: str, team: str | None = None) -> str:
        hits = [i for i, p in self.P.items() if p["name"] == name and (team is None or p["team"] == team)]
        if len(hits) != 1:
            raise KeyError(f"{name} ({team}): {len(hits)} matches")
        return hits[0]

    def card(self, pid: str):
        c = self._cards.get(pid)
        if c is None:
            c = self._cards[pid] = build_card(pid, self.P[pid]["name"], self.flats[pid], self.means, self.P[pid]["group"])
        return c

    def team(self, ids: list[str], abbrev: str) -> G.TeamState:
        cards = [self.card(p) for p in ids]
        t = G.TeamState(abbrev, abbrev.upper(), cards, [48.0] * 5, [0, 1, 2, 3, 4], [c.group for c in cards], 0.0, 0.0,
                        self.league)
        t.on = [0, 1, 2, 3, 4]
        return t

    def play(self, ours: list[str], theirs: list[str], seed: str, rec: dict) -> tuple[float, float, float]:
        """One game: (expected net points per 100 possessions, realized net per 100, possessions per team)."""
        home, away = self.team(ours, "us"), self.team(theirs, "opp")
        g = Probe(home, away, random.Random(seed), loop={"coach": 0.0}, rec=rec)
        g.play()
        poss = (home.possessions + away.possessions) / 2.0
        ev = (home.points - g.corr[True]) - (away.points - g.corr[False])
        real = home.points - away.points
        st = lambda t, k: sum(row[k] for row in t.stats)   # noqa: E731
        for side, t, o in ((True, home, away), (False, away, home)):
            key = ("reb", "us" if side else "opp")
            rec_row = rec.get(key)
            vals = (st(t, G.S_ORB), st(o, G.S_DRB))
            if rec_row is None:
                rec[key] = list(vals)
            else:
                rec_row[0] += vals[0]
                rec_row[1] += vals[1]
        return 100.0 * ev / poss, 100.0 * real / poss, poss


def opponents(lab: Lab, teams: list[str]) -> dict[str, list[str]]:
    return {t: lab.cast["teams"][t][:5] for t in teams}


def _mean_sd(xs: list[float]) -> tuple[float, float]:
    n = len(xs)
    m = sum(xs) / n
    v = sum((x - m) ** 2 for x in xs) / max(1, n - 1)
    return m, math.sqrt(v)


# ---- pilot: how noisy is one five ------------------------------------------------------------------------------------
def pilot(lab: Lab, games: int) -> None:
    ours = lab.cast["teams"]["team_was"][:5]
    opp = lab.cast["teams"]["team_okc"][:5]
    ev, real = [], []
    t0 = time.time()
    rec: dict = {}
    for g in range(games):
        e, r, _ = lab.play(ours, opp, f"pilot:{g}", rec)
        ev.append(e)
        real.append(r)
    me, se = _mean_sd(ev)
    mr, sr = _mean_sd(real)
    print(f"{games} games in {time.time() - t0:.1f}s; expected net {me:+.2f} (sd {se:.1f}); realized {mr:+.2f} (sd {sr:.1f})")


# ---- factorial ---------------------------------------------------------------------------------------------------
def _solve(A: list[list[float]], b: list[float], ridge: float = 1e-8) -> list[float]:
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for i in range(n):
        M[i][i] += ridge
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c]))
        M[c], M[piv] = M[piv], M[c]
        d = M[c][c]
        if abs(d) < 1e-15:
            continue
        for k in range(c, n + 1):
            M[c][k] /= d
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c]
                for k in range(c, n + 1):
                    M[r][k] -= f * M[c][k]
    return [M[i][n] for i in range(n)]


def pair_interactions(ids: list[str], fives: dict[tuple, float]) -> dict[tuple, float]:
    """Least squares y = sum a_i + sum b_ij over each five; b centred so each player's pairs sum to zero (the part
    of a pair's result that his and his partner's other pairings do not explain)."""
    n = len(ids)
    pairs = list(itertools.combinations(range(n), 2))
    cols = n + len(pairs)
    idx = {p: n + k for k, p in enumerate(pairs)}
    XtX = [[0.0] * cols for _ in range(cols)]
    Xty = [0.0] * cols
    for five, y in fives.items():
        on = [ids.index(p) for p in five]
        xs = on + [idx[tuple(sorted(q))] for q in itertools.combinations(on, 2)]
        for a in xs:
            Xty[a] += y
            for b in xs:
                XtX[a][b] += 1.0
    beta = _solve(XtX, Xty, 1e-6)
    b = {p: beta[idx[p]] for p in pairs}
    r = [sum(b[tuple(sorted((i, j)))] for j in range(n) if j != i) for i in range(n)]
    C = -sum(r) / (2 * (n - 1))
    c = [-(r[i] + C) / (n - 2) for i in range(n)]
    out = {}
    for (i, j), v in b.items():
        out[(ids[i], ids[j])] = v + c[i] + c[j]
    return out


def factorial(lab: Lab, team: str, games: int, opps: list[str], out_path: Path) -> None:
    ids = lab.cast["teams"][team][:10]
    O = opponents(lab, opps)
    fives: dict[tuple, dict] = {}
    diag: dict[tuple, dict] = {}
    t0 = time.time()
    combos = list(itertools.combinations(ids, 5))
    for n_done, five in enumerate(combos):
        per_opp = {}
        rec: dict = {}
        for o, theirs in O.items():
            ev, real, poss = [], [], []
            for g in range(games):
                e, r, p = lab.play(list(five), theirs, f"{o}:{g}", rec)
                ev.append(e)
                real.append(r)
                poss.append(p)
            me, sde = _mean_sd(ev)
            per_opp[o] = {"ev": me, "ev_sd": sde, "real": sum(real) / len(real), "poss": sum(poss) / len(poss)}
        y = sum(v["ev"] for v in per_opp.values()) / len(per_opp)
        se = math.sqrt(sum(v["ev_sd"] ** 2 for v in per_opp.values()) / len(per_opp) ** 2 / games)
        fives[five] = {"ev": y, "se": se, "real": sum(v["real"] for v in per_opp.values()) / len(per_opp),
                       "per_opp": per_opp}
        diag[five] = {"|".join(k): v for k, v in ((tuple(map(str, key)), val) for key, val in rec.items())}
        if n_done % 20 == 0:
            el = time.time() - t0
            print(f"{n_done + 1}/{len(combos)} fives, {el:.0f}s (eta {el / (n_done + 1) * (len(combos) - n_done - 1):.0f}s)",
                  file=sys.stderr)
    inter = pair_interactions(ids, {f: v["ev"] for f, v in fives.items()})
    out = {"team": team, "ids": ids, "names": {i: lab.P[i]["name"] for i in ids}, "games": games, "opponents": O,
           "fives": [{"five": list(f), **v, "diag": diag[f]} for f, v in fives.items()],
           "interactions": [{"a": a, "b": b, "v": v} for (a, b), v in inter.items()]}
    out_path.write_text(json.dumps(out))
    print(f"factorial done in {time.time() - t0:.0f}s -> {out_path}", file=sys.stderr)


# ---- quartets ------------------------------------------------------------------------------------------------------
QUARTETS = [
    # (key, what it tests, A, B, T1, T2, fixed three) - names with their 2034-35 team
    ("det_guards_duren", "pull-up guard vs non-pull-up guard beside a screen-and-roll big (Detroit)",
     ("Darius Garland", "team_det"), ("Cameron Carr", "team_det"), ("Jalen Duren", "team_det"),
     ("Julian Chukwu", "team_gsw"),
     [("Cade Cunningham", "team_det"), ("Niko Reed", "team_det"), ("Alonzo Ellis", "team_det")]),
    ("cha_bigs_okafor", "heavy screener vs light screener beside a guard who creates (Charlotte)",
     ("Patrick Ngongba II", "team_cha"), ("Alex Sarr", "team_cha"), ("Bennett Okafor", "team_cha"),
     ("Tadej Walters", "team_cha"),
     [("Christian Anderson", "team_cha"), ("Malik Fofana", "team_cha"), ("Brandon Miller", "team_cha")]),
    ("tor_wings_screens", "screening wing vs non-screening wing beside a guard who creates (Toronto)",
     ("Zion Williamson", "team_tor"), ("Kyshawn George", "team_tor"), ("Immanuel Quickley", "team_tor"),
     ("Ikenna Sissoko", "team_tor"),
     [("Scottie Barnes", "team_tor"), ("Allen Graves", "team_tor"), ("Lewis Uvwo", "team_tor")]),
    ("atl_wings_lively", "pull-up wing vs non-pull-up wing beside a screen-and-roll big (Atlanta)",
     ("Bennett Petrovic-Lundqvist", "team_atl"), ("Deni Avdija", "team_atl"), ("Dereck Lively II", "team_atl"),
     ("Chris Cenac Jr.", "team_atl"),
     [("Kingston Flemings", "team_atl"), ("Donovan Andersson", "team_atl"), ("Jalen Johnson", "team_atl")]),
]


def quartets(lab: Lab, games: int, opps: list[str], out_path: Path) -> None:
    O = opponents(lab, opps)
    results = []
    t0 = time.time()
    for key, what, A, B, T1, T2, fixed in QUARTETS:
        a, b, t1, t2 = (lab.pid(*x) for x in (A, B, T1, T2))
        F = [lab.pid(*x) for x in fixed]
        arms = {}
        for cand, part in ((a, t1), (b, t1), (a, t2), (b, t2)):
            rec: dict = {}
            vals: dict[str, list] = {}
            for o, theirs in O.items():
                vals[o] = [lab.play(F + [cand, part], theirs, f"{key}:{o}:{g}", rec)[0] for g in range(games)]
            arms[(cand, part)] = {"vals": vals, "diag": {"|".join(map(str, k)): v for k, v in rec.items()}}
        # paired difference in differences per (opponent, game)
        dd = []
        for o in O:
            for g in range(games):
                dd.append(arms[(a, t1)]["vals"][o][g] - arms[(b, t1)]["vals"][o][g]
                          - arms[(a, t2)]["vals"][o][g] + arms[(b, t2)]["vals"][o][g])
        m, sd = _mean_sd(dd)
        res = {"key": key, "what": what, "A": a, "B": b, "T1": t1, "T2": t2, "fixed": F,
               "names": {i: lab.P[i]["name"] for i in [a, b, t1, t2] + F},
               "did": m, "did_se": sd / math.sqrt(len(dd)),
               "arms": {f"{c}|{p}": {"ev": sum(sum(v) for v in arm["vals"].values()) / (games * len(O)),
                                     "diag": arm["diag"]} for (c, p), arm in arms.items()}}
        results.append(res)
        print(f"{key}: DiD {m:+.2f} +- {sd / math.sqrt(len(dd)):.2f} per 100 ({time.time() - t0:.0f}s)", file=sys.stderr)
    out_path.write_text(json.dumps({"games": games, "opponents": O, "quartets": results}))


# ---- one pair in one five (review, Dec 15) ---------------------------------------------------------------------------
def pair_in_five(lab: Lab, games: int, opps: list[str], five_names: list[str], pair_names: list[str], team: str,
                 out_path: Path) -> None:
    """The quantity the fit map shows for a pair in a five: what the two are worth together less what each is worth
    beside an average player of the other's size (both, A replaced, B replaced, both replaced; the three others fixed),
    in expected net points per 100 possessions, against the opponents' real fives; and the map's formula for it."""
    from nba_gm_data import fit_map as FM
    from nba_gm_data import pair_fit as PF
    avg = PF._avg_cards(ROOT)
    for g, card in avg.items():
        lab._cards[f"average-{g}"] = card
    five = [lab.pid(n, team) for n in five_names]
    a, b = (lab.pid(n, team) for n in pair_names)
    ra, rb = f"average-{lab.card(a).group}", f"average-{lab.card(b).group}"
    swap = lambda rep: [rep.get(p, p) for p in five]   # noqa: E731
    arms = {"both": swap({}), "a_avg": swap({a: ra}), "b_avg": swap({b: rb}), "both_avg": swap({a: ra, b: rb})}
    O = opponents(lab, opps)
    vals: dict[str, list[float]] = {k: [] for k in arms}
    t0 = time.time()
    for name, ours in arms.items():
        rec: dict = {}
        for o, theirs in O.items():
            vals[name] += [lab.play(ours, theirs, f"pair:{o}:{g}", rec)[0] for g in range(games)]
    dd = [x - y - z + w for x, y, z, w in zip(vals["both"], vals["a_avg"], vals["b_avg"], vals["both_avg"])]
    m, sd = _mean_sd(dd)
    cards = [lab.card(p) for p in five]
    i, j = five.index(a), five.index(b)
    def size(f):
        return FM._pair_size(f, cards, i, j, avg[cards[i].group], avg[cards[j].group])
    formula = {"rim": size(lambda cs: FM._rim_value(ROOT, cs)),
               "matchups_def": -size(lambda cs: FM._matchup_value(ROOT, PF._ref_offense(ROOT), cs)),
               "matchups_off": size(lambda cs: FM._matchup_value(ROOT, cs, PF._ref_defense(ROOT))),
               "shot_share": size(lambda cs: FM._share_value(cs))}
    res = {"five": five, "pair": [a, b], "games_per_arm": games * len(O), "opponents": O, "measured": m,
           "measured_se": sd / math.sqrt(len(dd)), "formula": formula,
           "arms": {k: sum(v) / len(v) for k, v in vals.items()}}
    out_path.write_text(json.dumps(res, indent=1))
    print(f"{' + '.join(pair_names)} in {five_names}: measured {m:+.2f} +- {sd / math.sqrt(len(dd)):.2f} per 100; formula "
          + ", ".join(f"{k} {v:+.2f}" for k, v in formula.items()) + f" ({time.time() - t0:.0f}s)", file=sys.stderr)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    d = sub.add_parser("dump")
    d.add_argument("--save", type=Path, required=True)
    d.add_argument("--out", type=Path, required=True)
    for name in ("pilot", "factorial", "quartets", "pair"):
        s = sub.add_parser(name)
        s.add_argument("--dir", type=Path, required=True)
        s.add_argument("--games", type=int, default=200)
        s.add_argument("--team", default="team_was")
        s.add_argument("--opps", default="team_okc,team_den,team_nyk")
        s.add_argument("--out", type=Path)
        s.add_argument("--five", default="", help="pair: the five, comma-separated names on --team")
        s.add_argument("--pair", default="", help="pair: the two players, comma-separated names")
    args = ap.parse_args()
    if args.cmd == "dump":
        dump(args.save, args.out)
        return
    install_probes()
    lab = Lab(args.dir)
    opps = args.opps.split(",")
    if args.cmd == "pilot":
        pilot(lab, args.games)
    elif args.cmd == "pair":
        tag = "_".join(n.split()[-1].lower() for n in args.pair.split(","))
        pair_in_five(lab, args.games, opps, args.five.split(","), args.pair.split(","), args.team,
                     args.out or args.dir / f"pair_{tag}.json")
    elif args.cmd == "factorial":
        factorial(lab, args.team, args.games, opps, args.out or args.dir / f"factorial_{args.team}.json")
    else:
        quartets(lab, args.games, opps, args.out or args.dir / "quartets.json")


if __name__ == "__main__":
    main()
