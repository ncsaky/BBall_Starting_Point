#!/usr/bin/env python3
"""Stage 2: refit the turnover rule (cards.TURNOVER) on expected turnovers in replayed games.

Why: the card rule was fitted to real turnovers per used possession, as if every player met the same game. In the loop
the same rule meets the game's own terms: the league level, the defence's ball pressure (his own man's and the five's),
transition, and how many chances his usage gives him. High-usage creators meet the most pressure and get the most
chances, so they ended up 30-70% above their real turnovers (Brown 6.5 per 36 against 3.8) even where their card rate
was close (RATINGS-FT-TOV follow-up, 2026-11-21).

How: replay every 2025-26 game once (real availability and minutes) with stage2.game.TO_TRACE set. Each turnover chance
records its terms outside the card rule (penalty, level, pressure, transition). For any setting of the rule's
coefficients, a player's expected turnovers are then sum over his chances of logistic(card rule + recorded terms),
without replaying. The coefficients are fitted by damped Gauss-Newton on the fit half of rotation players (the fixed hash
of the other Stage 2 checks) against real 2025-26 turnovers per 36 at his replayed minutes (weights = minutes, capped at
2000), and scored on the held-out half. The league level comes out of the fit's constant (the loop's to_shift is
unchanged). Players' inputs are never changed (rule 1).

PASSING-TURNOVER-1216 additions
- Candidates (CANDIDATES below) differ in which terms are free, fixed at zero, or limited to one sign. A skill (handle
  security, attack recognition, passing execution, strength, balance...) may not RAISE turnovers at the same
  behaviour; a behaviour (risk appetite, dribble persistence, pass frequency) may not lower them. Ability is kept apart
  from behaviour: an ambitious passer who attempts hard passes can turn it over more than a conservative one, and that
  shows in the risk-appetite and pass-frequency terms, not in his execution grade.
- Checks beyond the fixed half: the same fit on the other half, 5-fold cross-validation (every player scored by a model
  that never saw him), usage quarters, position groups, and the spread of predictions.
- `--cache FILE` keeps the replayed trace so candidates can be refitted in seconds.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_turnover_fit.py [--runs 1] [--cache output/turnover-1216/trace.pkl]
        [--candidates production,free,no_exec,...] [--write-json] [--apply NAME]    (--apply prints the candidate's rule, fitted on the fit half like the shipped one)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import pickle
import statistics
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.sim import load_sim_context, sim_game_with_context, validation_game_ids  # noqa: E402
from nba_gm_data.stage2 import cards as C  # noqa: E402
from nba_gm_data.stage2 import game as G  # noqa: E402
from nba_gm_data.stage2 import loop_fit as LF  # noqa: E402
from nba_gm_data.stage2.game_contexts import league_flat_inputs, player_directory, split_half  # noqa: E402

MIX = ("log T01.post", "log T01.shoot")
TERMS = tuple(t for t in LF.TURNOVER_TERMS if t not in MIX)   # the twelve terms of the earlier rules; candidates add MIX
BINS = 40
FOLDS = 5
NAMED = ["player_phi-jaylen-brown", "player_orl-paolo-banchero", "player_det-cade-cunningham", "player_por-deni-avdija",
         "player_lal-luka-doncic", "player_cle-james-harden", "player_okc-shai-gilgeous-alexander",
         "player_nyk-jalen-brunson", "player_chi-josh-giddey", "player_den-nikola-jokic"]

# What each input is, for the sign limits: abilities can only lower turnovers at the same behaviour; behaviours can only
# raise them (more risk, more dribbling, more passes thrown). The rest stay free (shot-choice mix and involvement carry
# exposure the loop already counts through usage).
ABILITY = ("S16", "S17", "F.execution", "S20", "S18", "P08", "P09")
BEHAVIOUR = ("log T07", "log T06", "log T01.pass")
FREE = (-math.inf, math.inf)
SIGNED = {**{t: (-math.inf, 0.0) for t in ABILITY}, **{t: (0.0, math.inf) for t in BEHAVIOUR}}
ZERO = (0.0, 0.0)
# The shot-or-pass mix of his possessions (T01): a shot-first player loses the ball less per chance than one who hands
# it on, whatever his passing grade. Without these two terms passing execution carried that difference (it is 0.8-0.9
# correlated with pass frequency and risk appetite).
CANDIDATES: dict[str, dict] = {
    "production": {"fit": False, "bounds": {}, "extra": tuple(k for k in C.TURNOVER if k != "constant" and k not in TERMS)},
    # ^ cards.TURNOVER exactly as this checkout has it (not fitted)
    "free": {"fit": True, "bounds": {}},                                          # same terms, refitted
    "no_exec": {"fit": True, "bounds": {"F.execution": ZERO}},                    # passing execution has no direct effect
    "signed": {"fit": True, "bounds": SIGNED},                                    # abilities <= 0, behaviours >= 0
    "mix_free": {"fit": True, "bounds": {}, "extra": MIX},                        # + shot-or-pass mix, every sign free
    "mix_signed": {"fit": True, "bounds": {**SIGNED, "F.execution": ZERO}, "extra": MIX},   # PREFERRED
}


def sig(z: float) -> float:
    return 1 / (1 + math.exp(-z)) if z > -30 else 0.0


def collect(runs: int):
    ctx = load_sim_context(ROOT)
    ids = validation_game_ids(ctx, None, False)
    G.TO_TRACE = {}
    box = defaultdict(lambda: [0.0, 0.0, 0.0])   # minutes, turnovers, assists
    for gid in ids:
        for r in range(runs):
            res = sim_game_with_context(ctx, gid, mode="replay-real-minutes", seed=1 + r, engine="stage2")
            for ln in res.player_lines:
                b = box[str(ln["player_id"])]
                b[0] += float(ln.get("minutes") or 0)
                b[1] += float(ln.get("turnovers") or 0)
                b[2] += float(ln.get("assists") or 0)
    trace, G.TO_TRACE = G.TO_TRACE, None
    return trace, {k: list(v) for k, v in box.items()}, len(ids) * runs


def compress(offsets: list[float]) -> list[float]:
    """Equal-count quantile points of a player's recorded terms (the sum over chances is BINS x mean over points)."""
    s = sorted(offsets)
    n = len(s)
    return [s[min(n - 1, int((i + .5) * n / BINS))] for i in range(BINS)]


def fold_of(pid: str) -> int:
    return int(hashlib.sha256(("turnover-fold|" + pid).encode()).hexdigest(), 16) % FOLDS


def build_data(trace, box, extra_terms=()) -> list[dict]:
    flats = league_flat_inputs(ROOT)
    real = LF.real_rotation(ROOT)
    group = {pid: info.get("group", "?") for pid, info in player_directory(ROOT).items()}
    data = []
    for pid, row in real.items():
        offs = trace.get(pid)
        mins, sim_tov, sim_ast = box.get(pid, (0.0, 0.0, 0.0))
        if not offs or mins < 200:
            continue
        data.append({"pid": pid, "name": row.get("name", pid), "flat": flats[pid], "n": len(offs), "pts": compress(offs),
                     "minutes": mins, "real36": float(row["turnovers_per36"]), "sim36": 36 * sim_tov / mins,
                     "w": min(2000.0, float(row["minutes"])), "half": split_half(pid), "fold": fold_of(pid),
                     "group": group.get(pid, "?"), "chances36": len(offs) * 36 / mins})
    return data


def design(data: list[dict], terms) -> None:
    for d in data:
        d["x"] = [1.0] + [LF._value(d["flat"], t) for t in terms]


def per36(d, beta):
    z = sum(b * v for b, v in zip(beta, d["x"]))
    return 36 * d["n"] * statistics.fmean(sig(z + o) for o in d["pts"]) / d["minutes"]


def grad36(d, beta):
    z = sum(b * v for b, v in zip(beta, d["x"]))
    dp = statistics.fmean(sig(z + o) * (1 - sig(z + o)) for o in d["pts"])
    scale = 36 * d["n"] / d["minutes"]
    return [scale * dp * v for v in d["x"]]


def fit_rule(rows, beta0, bounds, iters=80):
    """Damped Gauss-Newton with box limits (bounds: index -> (lo, hi)); limited coefficients that want to leave their
    box stay on it and drop out of that step's system."""
    k = len(beta0)
    lo = [bounds.get(i, FREE)[0] for i in range(k)]
    hi = [bounds.get(i, FREE)[1] for i in range(k)]
    beta = [min(max(b, l), h) for b, l, h in zip(beta0, lo, hi)]
    lam = 1.0

    def loss(b):
        return sum(d["w"] * (per36(d, b) - d["real36"]) ** 2 for d in rows)

    current = loss(beta)
    for _ in range(iters):
        a = [[0.0] * k for _ in range(k)]
        g = [0.0] * k
        for d in rows:
            r = per36(d, beta) - d["real36"]
            j = grad36(d, beta)
            for i in range(k):
                g[i] += d["w"] * j[i] * r
                for m in range(k):
                    a[i][m] += d["w"] * j[i] * j[m]
        pinned = [(beta[i] <= lo[i] and g[i] > 0) or (beta[i] >= hi[i] and g[i] < 0) or lo[i] == hi[i] for i in range(k)]
        free = [i for i in range(k) if not pinned[i]]
        improved = False
        for _ in range(12):
            aa = [[a[i][m] * (1 + lam if i == m else 1) for m in free] for i in free]
            step = _solve(aa, [-g[i] for i in free])
            trial = list(beta)
            for i, s in zip(free, step):
                trial[i] = min(max(beta[i] + s, lo[i]), hi[i])
            new = loss(trial)
            if new < current:
                moved = sum(abs(t - b) for t, b in zip(trial, beta))
                beta, current, lam, improved = trial, new, max(lam / 3, 1e-6), True
                break
            lam *= 4
        if not improved or moved < 1e-8:
            break
    return beta


def score(rows, pred):
    """pred: pid -> predicted turnovers per 36."""
    if len(rows) < 3:
        return None
    p = [pred[d["pid"]] for d in rows]
    r = [d["real36"] for d in rows]
    w = [d["w"] for d in rows]
    return {"players": len(rows), "corr": round(statistics.correlation(p, r), 3),
            "mean_abs": round(sum(abs(a - b) for a, b in zip(p, r)) / len(rows), 3),
            "bias": round(sum(wi * (a - b) for a, b, wi in zip(p, r, w)) / sum(w), 3),
            "sd_ratio": round(statistics.pstdev(p) / statistics.pstdev(r), 2)}


def breakdown(rows, pred):
    out = {"all": score(rows, pred)}
    by_use = sorted(rows, key=lambda d: -d["chances36"])
    q = max(3, len(rows) // 4)
    out["high-usage quarter"] = score(by_use[:q], pred)
    out["low-usage quarter"] = score(by_use[-q:], pred)
    for g in sorted({d["group"] for d in rows}):
        out[f"group {g}"] = score([d for d in rows if d["group"] == g], pred)
    return out


def run_candidate(name, spec, data, terms, beta0):
    """Fit (fixed half, swapped half, 5 folds) and score. Returns (final beta fitted on the fit half, report)."""
    terms = tuple(dict.fromkeys(tuple(terms) + tuple(spec.get("extra", ()))))
    if spec.get("drop"):
        terms = tuple(t for t in terms if t not in spec["drop"])
    design(data, terms)
    beta0 = [C.TURNOVER["constant"]] + [C.TURNOVER.get(t, 0.0) for t in terms]
    idx = {t: i + 1 for i, t in enumerate(terms)}
    bounds = {idx[t]: b for t, b in spec["bounds"].items() if t in idx}
    if not spec["fit"]:
        betas = {"fit0": beta0, "fit1": beta0, **{f"cv{f}": beta0 for f in range(FOLDS)}}
    else:
        betas = {"fit0": fit_rule([d for d in data if d["half"] == 0], beta0, bounds),
                 "fit1": fit_rule([d for d in data if d["half"] == 1], beta0, bounds)}
        for f in range(FOLDS):
            betas[f"cv{f}"] = fit_rule([d for d in data if d["fold"] != f], beta0, bounds)
    held = [d for d in data if d["half"] == 1]
    swapped = [d for d in data if d["half"] == 0]
    pred_h = {d["pid"]: per36(d, betas["fit0"]) for d in held}
    pred_s = {d["pid"]: per36(d, betas["fit1"]) for d in swapped}
    pred_cv = {d["pid"]: per36(d, betas[f"cv{d['fold']}"]) for d in data}
    return terms, betas["fit0"], {
        "held-out half (fit on the fit half)": breakdown(held, pred_h),
        "swapped (fit on the held half, scored on the fit half)": score(swapped, pred_s),
        "5-fold cross-validation (all players)": breakdown(data, pred_cv),
        "fit-half in-sample": score([d for d in data if d["half"] == 0], {d["pid"]: per36(d, betas["fit0"]) for d in data}),
        "fold coefficient range": {t: [round(min(betas[f"cv{f}"][i] for f in range(FOLDS)), 5),
                                       round(max(betas[f"cv{f}"][i] for f in range(FOLDS)), 5)]
                                   for t, i in idx.items()},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--cache", default="")
    ap.add_argument("--candidates", default=",".join(CANDIDATES))
    ap.add_argument("--write-json", action="store_true")
    ap.add_argument("--apply", default="", help="print the rule of this candidate (fit half, as shipped)")
    args = ap.parse_args()
    t0 = time.time()
    cache = Path(args.cache) if args.cache else None
    if cache and cache.exists():
        trace, box, games = pickle.loads(cache.read_bytes())
    else:
        trace, box, games = collect(args.runs)
        if cache:
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_bytes(pickle.dumps((trace, box, games)))
    data = build_data(trace, box)
    beta0 = None

    out = {"games": games, "runs": args.runs, "players": len(data), "seconds": round(time.time() - t0, 1),
           "replayed (rule as shipped)": {"held": score([d for d in data if d["half"] == 1], {d["pid"]: d["sim36"] for d in data})},
           "candidates": {}}
    named = {}
    applied = None
    for name in args.candidates.split(","):
        spec = CANDIDATES[name]
        terms, beta, rep = run_candidate(name, spec, data, TERMS, beta0)
        rule = {"constant": round(beta[0], 5), **{t: round(b, 5) for t, b in zip(terms, beta[1:])}}
        out["candidates"][name] = {"rule": rule, **rep}
        for d in data:
            if d["pid"] in NAMED:
                named.setdefault(d["name"], {"real": d["real36"], "replayed": round(d["sim36"], 2)})[name] = round(per36(d, beta), 2)
        if name == args.apply:
            applied = rule
    out["named"] = named
    if applied:
        out["apply"] = applied
    print(json.dumps(out, indent=1, ensure_ascii=False))
    if args.write_json:
        path = ROOT / "output/stage2/turnover_fit.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    return 0


def _solve(a: list[list[float]], b: list[float]) -> list[float]:
    n = len(b)
    if n == 0:
        return []
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        m[col], m[piv] = m[piv], m[col]
        if abs(m[col][col]) < 1e-15:
            continue
        for r in range(n):
            if r != col:
                f = m[r][col] / m[col][col]
                for c in range(col, n + 1):
                    m[r][c] -= f * m[col][c]
    return [m[i][n] / m[i][i] if abs(m[i][i]) > 1e-15 else 0.0 for i in range(n)]


if __name__ == "__main__":
    raise SystemExit(main())
