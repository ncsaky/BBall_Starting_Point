#!/usr/bin/env python3
"""Fit playoff_level.KEPT_FIT (PLAYOFF-TRANSLATE): each player's share of Game Score per 36 kept in Stage 2's playoff
games, from his Stage 2 card and his share of his team's shots.

Target: scripts/research/s2_player_playoff_change.py's combined file (every 2025-26 game both ways, 40 seeds).
Features: playoff_level.features on a new save (today's rosters and projected minutes, as the sandbox games used).
Weighted least squares (weight = minutes / (minutes + 8,000)), 5-fold out-of-fold correlation, against the target's
own reliability (odd against even seeds). Prints KEPT_FIT and LEAGUE_KEPT to paste into playoff_level.py.

    PYTHONPATH=src .venv/bin/python scripts/fit_playoff_level.py SAVE_PATH output/playoff-translate/players_final.json
"""
from __future__ import annotations

import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts"), str(ROOT / "scripts/research")]
from fit_impact_value import ridge, wcorr  # noqa: E402
from nba_gm_data import playoff_level as pl  # noqa: E402
from nba_gm_data.app_actions import active_canonical, load_app_canonical  # noqa: E402
from s2_player_playoff_report import add, measures  # noqa: E402

KEYS = ("share", "foul_s", "three", "crash", "ast_w", "trans_pref", "off_reb", "def_reb", "share_x_ast")


def kept(by, seeds):
    reg = add(by[s]["regular"] for s in seeds if s in by and "regular" in by[s])
    po = add(by[s]["playoffs"] for s in seeds if s in by and "playoffs" in by[s])
    if not reg or not po or min(reg["minutes"], po["minutes"]) < 1.0:
        return None, 0.0
    r, p = measures(reg), measures(po)
    return (p["gs36"] / r["gs36"] if r["gs36"] > 4 else None), min(reg["minutes"], po["minutes"])


def main():
    save, combined = Path(sys.argv[1]).resolve(), Path(sys.argv[2])
    canonical = active_canonical(load_app_canonical(ROOT), save)
    players = {p["id"]: p for p in canonical["players"]}
    data = json.loads(combined.read_text())
    seeds = sorted({s for by in data["totals"].values() for s in by}, key=int)
    odd, even = [s for s in seeds if int(s) % 2], [s for s in seeds if not int(s) % 2]
    rows = []
    for pid, by in data["totals"].items():
        if pid not in players:
            continue
        y, minutes = kept(by, seeds)
        if y is None or minutes < 8000:
            continue
        f = pl.features(canonical, players[pid])
        if f is None:
            continue
        rows.append((pid, players[pid]["name"], [f[k] for k in KEYS], y, minutes, kept(by, odd)[0], kept(by, even)[0]))
    halves = [(r[5], r[6]) for r in rows if r[5] is not None and r[6] is not None]
    split = wcorr([a for a, _ in halves], [b for _, b in halves], [1.0] * len(halves))
    w = [r[4] / (r[4] + 8000.0) for r in rows]
    y = [r[3] for r in rows]
    X = [r[2] for r in rows]
    mu = [sum(c) / len(c) for c in zip(*X)]
    sd = [(sum((v - m) ** 2 for v in c) / len(c)) ** 0.5 or 1.0 for c, m in zip(zip(*X), mu)]
    Z = [[1.0, *[(v - m) / s for v, m, s in zip(x, mu, sd)]] for x in X]
    idx = list(range(len(rows)))
    random.Random(5).shuffle(idx)
    oof = [0.0] * len(rows)
    for fold in (idx[i::5] for i in range(5)):
        held = set(fold)
        train = [i for i in idx if i not in held]
        c = ridge([Z[i] for i in train], [y[i] for i in train], [w[i] for i in train], 1.0)
        for i in fold:
            oof[i] = sum(a * b for a, b in zip(Z[i], c))
    coef = ridge(Z, y, w, 1.0)
    raw = {k: c / s for k, c, s in zip(KEYS, coef[1:], sd)}
    intercept = coef[0] - sum(raw[k] * m for k, m in zip(KEYS, mu))
    league = sum(wi * yi for wi, yi in zip(w, y)) / sum(w)
    print(f"{len(rows)} players; target reliability {2 * split / (1 + split):.2f}; out-of-fold r = {wcorr(y, oof, w):.3f}")
    print("KEPT_FIT = " + json.dumps({"intercept": round(intercept, 5), **{k: round(v, 5) for k, v in raw.items()}}))
    print(f"LEAGUE_KEPT = {league:.4f}")
    pred = {r[0]: intercept + sum(raw[k] * v for k, v in zip(KEYS, r[2])) for r in rows}
    for nm in ("Stephen Curry", "Luka Dončić", "James Harden", "Jalen Brunson", "OG Anunoby", "Nikola Jokić",
               "Shai Gilgeous-Alexander", "Kyrie Irving", "Draymond Green", "Rudy Gobert", "Chris Paul", "Donovan Mitchell"):
        r = next((r for r in rows if r[1] == nm), None)
        if r:
            print(f"  {nm:26s} share {r[2][0]:.3f}  predicted kept {pred[r[0]]:.3f}  engine kept {r[3]:.3f}")


if __name__ == "__main__":
    main()
