#!/usr/bin/env python3
"""TEAM-STRENGTH-1202: fit a player value to what Stage 2 plays, from team_strength_s2_games.py output.

Each game's margin = home edge + sum over home players of (minutes / 48) x value - the same for the away side, where a
player's value is a weighted sum of a few per-player numbers the AI can read cheaply. Fitted by least squares on the
real-minutes replays; checked on the sandbox games (the game's own rotations on its 2026-27 opening rosters), team by
team: the season margin Stage 2 produced against the margin the fitted values predict from the same minutes.

  PYTHONPATH=src .venv/bin/python scripts/research/team_strength_fit.py output/ts/games.jsonl.gz --out output/ts/fit.json
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))


def corr(xs, ys):
    mx, my = st.mean(xs), st.mean(ys)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / ((sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys)) ** .5)


def solve(rows, ys, ridge=0.0):
    """Least squares (normal equations, Gaussian elimination); column 0 is the intercept (not shrunk)."""
    k = len(rows[0])
    a = [[0.0] * k for _ in range(k)]
    b = [0.0] * k
    for r, y in zip(rows, ys):
        for i in range(k):
            b[i] += r[i] * y
            for j in range(k):
                a[i][j] += r[i] * r[j]
    for i in range(1, k):
        a[i][i] += ridge
    for i in range(k):
        p = max(range(i, k), key=lambda r: abs(a[r][i]))
        a[i], a[p], b[i], b[p] = a[p], a[i], b[p], b[i]
        for r in range(k):
            if r != i and a[i][i]:
                f = a[r][i] / a[i][i]
                for c in range(i, k):
                    a[r][c] -= f * a[i][c]
                b[r] -= f * b[i]
    return [b[i] / a[i][i] for i in range(k)]


def player_features(canonical) -> dict[str, dict[str, float]]:
    from nba_gm_data import impact_value
    from nba_gm_data.save import player_attribute_summary
    out: dict[str, dict[str, float]] = {}
    for p in canonical["players"]:
        imp = impact_value.player_impact(canonical, p) or {}
        summary = player_attribute_summary(canonical, p["id"]) or {}
        out[p["id"]] = {"off": float(imp.get("offense") or 0.0), "def": float(imp.get("defense") or 0.0),
                        "overall": float(summary.get("overall") or 0.0),
                        "age": float(p.get("display_age", p.get("age")) or 27.0),
                        **dict(zip((*impact_value.INPUT_GROUPS, "in_involvement"),
                                   impact_value.input_features(impact_value._inputs(canonical, p))))}
    os.environ["NBA_GM_ANALYST_ANCHOR"] = "0"
    getattr(impact_value, "_ANCHORS", {}).clear()  # the fading pull was removed (RATINGS-BASE-1202)
    for p in canonical["players"]:
        imp = impact_value.player_impact(canonical, p) or {}
        out[p["id"]].update(off0=float(imp.get("offense") or 0.0), def0=float(imp.get("defense") or 0.0))
    os.environ.pop("NBA_GM_ANALYST_ANCHOR")
    getattr(impact_value, "_ANCHORS", {}).clear()  # the fading pull was removed (RATINGS-BASE-1202)
    try:
        from nba_gm_data.transactions import build_player_asset_valuations
        for v in build_player_asset_valuations(canonical):
            if v.player_id in out:
                out[v.player_id]["ocv"] = float(v.on_court_value)
    except Exception as exc:  # noqa: BLE001
        print("valuations failed:", repr(exc))
    return out


MODELS = {
    "card off+def": lambda f: [f["off"], f["def"]],
    "card off+def (skills only)": lambda f: [f["off0"], f["def0"]],
    "card sum": lambda f: [f["off"] + f["def"]],
    "AI value": lambda f: [f.get("ocv", 0.0)],
    "legacy overall": lambda f: [f["overall"]],
    "card off+def + AI value": lambda f: [f["off"], f["def"], f.get("ocv", 0.0)],
    "card skills-only + AI value": lambda f: [f["off0"], f["def0"], f.get("ocv", 0.0)],
    "card skills-only + age past 30": lambda f: [f["off0"], f["def0"], max(0.0, f.get("age", 27) - 30)],
    "card skills-only + age + involvement + creation + stars": lambda f: [
        f["off0"], f["def0"], max(0.0, f.get("age", 27) - 30), f.get("in_involvement", 0.0), f.get("in_creation", 0.0),
        max(0.0, f["off0"] + f["def0"] - 4.0)],
    "card skills-only, split by sign": lambda f: [max(0, f["off0"]), min(0, f["off0"]), max(0, f["def0"]), min(0, f["def0"])],
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("games")
    ap.add_argument("--out")
    args = ap.parse_args()
    from nba_gm_data.sim import load_sim_context
    canonical = load_sim_context(ROOT)["canonical"]
    feats = player_features(canonical)
    abbrev = {t["id"]: t["abbrev"] for t in canonical["teams"]}
    games = [json.loads(line) for line in gzip.open(args.games, "rt")]
    by_mode = defaultdict(list)
    for g in games:
        by_mode[g["mode"]].append(g)
    zero = {"off": 0, "def": 0, "off0": 0, "def0": 0, "overall": 0, "ocv": 0, "age": 27}
    # League-average player for missing ids (none expected).
    report = {}
    for name, fn in MODELS.items():
        def side(minutes):
            vec = None
            for pid, m in minutes.items():
                x = fn(feats.get(pid, zero))
                vec = [m / 48 * v for v in x] if vec is None else [a + m / 48 * v for a, v in zip(vec, x)]
            return vec
        train = by_mode["replay-real-minutes"]
        rows, ys = [], []
        for g in train:
            h, a = side(g["minutes"][g["home"]]), side(g["minutes"][g["away"]])
            rows.append([1.0] + [x - y for x, y in zip(h, a)])
            ys.append(g["home_score"] - g["away_score"])
        w = solve(rows, ys)
        pred = [sum(c * x for c, x in zip(w, r)) for r in rows]
        game_r = corr(pred, ys)
        # Team check on the sandbox games: each team's mean margin and mean predicted rating (no home edge).
        res = {}
        for mode in ("replay-real-minutes", "sandbox-sim"):
            margin, rating, n = defaultdict(float), defaultdict(float), defaultdict(int)
            for g in by_mode[mode]:
                for team, other, sign in ((g["home"], g["away"], 1), (g["away"], g["home"], -1)):
                    margin[team] += sign * (g["home_score"] - g["away_score"])
                    mine = side(g["minutes"][team])
                    rating[team] += sum(c * x for c, x in zip(w[1:], mine))
                    n[team] += 1
            teams = sorted(n)
            mm = {t: margin[t] / n[t] for t in teams}
            rr = {t: rating[t] / n[t] for t in teams}
            mean_r = st.mean(rr.values())
            rr = {t: v - mean_r for t, v in rr.items()}
            res[mode] = {"team_corr": round(corr([rr[t] for t in teams], [mm[t] for t in teams]), 4),
                         "miss": round(st.mean(abs(rr[t] - mm[t]) for t in teams), 3),
                         "teams": {abbrev.get(t, t): [round(rr[t], 2), round(mm[t], 2)] for t in teams}}
        report[name] = {"weights": [round(x, 5) for x in w], "game_corr": round(game_r, 4), **res}
        print(f"{name:32s} w={report[name]['weights']}  games r={game_r:.3f}  "
              f"real-minutes teams r={res['replay-real-minutes']['team_corr']:.3f} miss {res['replay-real-minutes']['miss']:.2f}  "
              f"sandbox teams r={res['sandbox-sim']['team_corr']:.3f} miss {res['sandbox-sim']['miss']:.2f}", flush=True)
    if args.out:
        Path(args.out).write_text(json.dumps({"models": report, "features": feats}, indent=0))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
