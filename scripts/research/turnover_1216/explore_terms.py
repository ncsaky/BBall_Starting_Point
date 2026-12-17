"""Passing-turnover 1216: which specifications keep player-level accuracy when passing execution carries no direct
penalty?  Fits on the cached replay trace (s2_turnover_fit.py --cache) in seconds; research only.

    PYTHONPATH=src .venv/bin/python scripts/research/turnover_1216/explore_terms.py output/turnover-1216/trace.pkl
"""
import math, pickle, statistics, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts/research"))
import s2_turnover_fit as F
from nba_gm_data.stage2 import loop_fit as LF

BASE = list(F.TERMS)
NEG = (-math.inf, 0.0); POS = (0.0, math.inf); ZERO = (0.0, 0.0)

def logv(k): return lambda f: math.log(max(1e-3, float(f.get(k, .2))))
def lin(k): return lambda f: float(f.get(k, 50.0))
EXTRA = {
    "log T01.post": logv("T01.post"), "log T04": logv("T04"), "log T01.shoot": logv("T01.shoot"),
    "risk x slack": lambda f: float(f["T07"]) * (60.0 - float(f["F.execution"])) / 25.0,   # hard passes thrown by a weaker passer
    "S19": lin("S19"), "S27": lin("S27"),
}
def getter(t):
    return EXTRA[t] if t in EXTRA else (lambda f, t=t: LF._value(f, t))

def evaluate(name, terms, bounds):
    data = F.build_data(*pickle.loads(Path(sys.argv[1]).read_bytes())[:2])
    for d in data:
        d["x"] = [1.0] + [getter(t)(d["flat"]) for t in terms]
    beta0 = [-0.2] + [0.0] * len(terms)
    idx = {t: i + 1 for i, t in enumerate(terms)}
    bd = {idx[t]: b for t, b in bounds.items() if t in idx}
    # start from production values where they exist
    for t in terms:
        if t in F.C.TURNOVER: beta0[idx[t]] = F.C.TURNOVER[t]
    fit0 = F.fit_rule([d for d in data if d["half"] == 0], beta0, bd)
    held = [d for d in data if d["half"] == 1]
    h = F.breakdown(held, {d["pid"]: F.per36(d, fit0) for d in held})
    cv = {}
    betas = [F.fit_rule([d for d in data if d["fold"] != f], beta0, bd) for f in range(F.FOLDS)]
    cv = F.breakdown(data, {d["pid"]: F.per36(d, betas[d["fold"]]) for d in data})
    fitall = F.fit_rule(data, beta0, bd)
    coefs = {t: round(b, 4) for t, b in zip(["const"] + terms, fitall)}
    print(f"{name:34} held r {h['all']['corr']:.3f} mae {h['all']['mean_abs']:.3f} hi-use {h['high-usage quarter']['mean_abs']:.3f}"
          f" | cv r {cv['all']['corr']:.3f} mae {cv['all']['mean_abs']:.3f} bias {cv['all']['bias']:+.3f} hi {cv['high-usage quarter']['mean_abs']:.3f}")
    return coefs

SIGNED = {**{t: NEG for t in F.ABILITY}, **{t: POS for t in F.BEHAVIOUR}}
noexec = [t for t in BASE if t != "F.execution"]
MIX = ["log T01.post", "log T04", "log T01.shoot"]
runs = [
    ("A production terms, free", BASE, {}),
    ("B no exec + action mix, free", noexec + MIX, {}),
    ("C exec free + action mix", BASE + MIX, {}),
    ("D exec<=0 + action mix", BASE + MIX, {"F.execution": NEG}),
    ("E abilities<=0, exec=0, behaviours>=0, mix free", BASE + MIX, {**SIGNED, "F.execution": ZERO}),
    ("F as E, T04 dropped", BASE + ["log T01.post", "log T01.shoot"], {**SIGNED, "F.execution": ZERO}),
    ("G as E, T04+post dropped", BASE + ["log T01.shoot"], {**SIGNED, "F.execution": ZERO}),
    ("H as E but S16,S20 dropped", [t for t in BASE if t not in ("S16", "S20")] + MIX, {**SIGNED, "F.execution": ZERO}),
]
out = {}
for n, t, b in runs:
    out[n] = evaluate(n, t, b)
for n, c in out.items():
    print(n, c)
