#!/usr/bin/env python3
"""Do kinds of players change differently in the playoffs? (PLAYOFF-TRANSLATE, user 2026-12-07: "test playstyles")

One player's own playoff change does not repeat (RATINGS-PLAYTEST-1202; pressure-rating-research.md). This asks about
*groups*: whether a style (jump shooting, free-throw drawing, passing, ball use, rebounding, and NBA.com's play types)
predicts how a player's game changes from regular season to playoffs, across hundreds of players.

Data: data/research/player_playoff_stats.json (ESPN / Basketball Reference regular-season and playoff box totals per
season, 2013-14 to 2025-26) and data/research/nba_synergy_playtypes_2025_26.json (NBA.com play types, 2025-26 regular
season; used as each current player's style for the 2021-22 to 2025-26 seasons only).

Unit: a player-season with 150+ playoff minutes and 500+ regular-season minutes. Outcomes, playoff minus regular season
in the same season: true shooting, points per 36 (relative), free-throw rate (FTA per FGA), assists per 36 (relative),
three-point share of shots, turnovers per 36, Game Score per 36.

Style is measured from the player's OTHER seasons (regular season, minutes-weighted, 1,000+ minutes), so the same
season's regular-season luck cannot leak into both the style and the change (regression to the mean).
Each outcome is regressed on the standardized styles plus the player's level (Game Score per 36, other seasons),
weighted by playoff minutes. Honest check: fit on odd seasons, predict even seasons (and the reverse), report the
out-of-sample correlation and whether each style's sign and size hold in both halves.

    PYTHONPATH=src .venv/bin/python scripts/research/playoff_style_effects.py [--json output/playoff-translate/style_effects.json]
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOX = ROOT / "data/research/player_playoff_stats.json"
SYNERGY = ROOT / "data/research/nba_synergy_playtypes_2025_26.json"
MIN_PLAYOFF, MIN_REGULAR, MIN_OTHER = 150, 500, 1000
PLAYTYPES = ("Transition", "Isolation", "PRBallHandler", "PRRollman", "Spotup", "Cut", "Postup", "OffRebound",
             "Handoff", "OffScreen")


def gs(r):
    return (r["points"] + 0.4 * r["fgm"] - 0.7 * r["fga"] - 0.4 * (r["fta"] - r["ftm"])
            + 0.7 * r.get("offensive_rebounds", 0) + 0.3 * r.get("defensive_rebounds", 0) + r.get("steals", 0)
            + 0.7 * r.get("assists", 0) + 0.7 * r.get("blocks", 0) - 0.4 * r.get("personal_fouls", 0) - r.get("turnovers", 0))


def ts(r):
    att = r["fga"] + 0.44 * r["fta"]
    return r["points"] / (2 * att) if att else None


def per36(r, k):
    return r[k] / r["minutes"] * 36 if r["minutes"] else 0.0


def outcomes(reg, po):
    out = {}
    if ts(reg) and ts(po):
        out["true shooting"] = ts(po) - ts(reg)
    if per36(reg, "points") > 3:
        out["points per 36 (relative)"] = per36(po, "points") / per36(reg, "points") - 1
    if reg["fga"] > 50 and po["fga"] > 20:
        out["free-throw rate"] = po["fta"] / po["fga"] - reg["fta"] / reg["fga"]
        out["three-point share"] = po["fg3a"] / po["fga"] - reg["fg3a"] / reg["fga"]
    if per36(reg, "assists") > 1:
        out["assists per 36 (relative)"] = per36(po, "assists") / per36(reg, "assists") - 1
    out["turnovers per 36"] = per36(po, "turnovers") - per36(reg, "turnovers")
    out["Game Score per 36"] = gs(po) / po["minutes"] * 36 - gs(reg) / reg["minutes"] * 36
    return out


def box_style(rows):
    """Style from regular-season totals (summed)."""
    t = {}
    for r in rows:
        for k, v in r.items():
            if isinstance(v, (int, float)):
                t[k] = t.get(k, 0) + v
    if t.get("minutes", 0) < MIN_OTHER or t.get("fga", 0) < 100:
        return None
    use = (t["fga"] + 0.44 * t["fta"] + t["turnovers"]) / t["minutes"] * 36
    return {"three-point share": t["fg3a"] / t["fga"], "free-throw drawing": t["fta"] / t["fga"],
            "passing (assists per 36)": per36(t, "assists"), "ball use (shots+FT+TOV per 36)": use,
            "offensive rebounding per 36": per36(t, "offensive_rebounds"), "blocks per 36": per36(t, "blocks"),
            "level (Game Score per 36)": gs(t) / t["minutes"] * 36}


def load(use_playtypes):
    players = json.loads(BOX.read_text())["players"]
    synergy = json.loads(SYNERGY.read_text())["players"]
    by_nba_name = {}
    for pid, row in synergy.items():
        total = float(row.get("total_poss") or 0)
        if total >= 300:
            by_nba_name[row["name"]] = {f"play type: {t}": (row["types"].get(t) or [0])[0] / total for t in PLAYTYPES}
    rows = []
    for espn_id, p in players.items():
        reg = {s["season"]: s for s in (p.get("regular") or {}).get("seasons", []) if s.get("minutes")}
        po = {s["season"]: s for s in (p.get("playoffs") or {}).get("seasons", []) if s.get("minutes")}
        for season, prow in po.items():
            if season not in reg or prow["minutes"] < MIN_PLAYOFF or reg[season]["minutes"] < MIN_REGULAR:
                continue
            style = box_style([r for s, r in reg.items() if s != season])
            if not style:
                continue
            if use_playtypes:
                if season < "2021-22" or p["name"] not in by_nba_name:
                    continue
                style.update(by_nba_name[p["name"]])
            rows.append({"player": p["name"], "season": season, "weight": min(prow["minutes"], 800.0),
                         "style": style, "out": outcomes(reg[season], prow)})
    return rows


def solve(X, y, w, ridge=1.0):
    """Weighted ridge least squares (intercept unpenalized); X rows include a leading 1."""
    k = len(X[0])
    A = [[0.0] * k for _ in range(k)]
    b = [0.0] * k
    for xi, yi, wi in zip(X, y, w):
        for i in range(k):
            b[i] += wi * xi[i] * yi
            for j in range(k):
                A[i][j] += wi * xi[i] * xi[j]
    for i in range(1, k):
        A[i][i] += ridge
    for i in range(k):   # Gaussian elimination
        p = max(range(i, k), key=lambda r: abs(A[r][i]))
        A[i], A[p], b[i], b[p] = A[p], A[i], b[p], b[i]
        for r in range(i + 1, k):
            f = A[r][i] / A[i][i]
            for c in range(i, k):
                A[r][c] -= f * A[i][c]
            b[r] -= f * b[i]
    x = [0.0] * k
    for i in reversed(range(k)):
        x[i] = (b[i] - sum(A[i][c] * x[c] for c in range(i + 1, k))) / A[i][i]
    return x


def corr(a, b, w=None):
    w = w or [1.0] * len(a)
    sw = sum(w)
    ma, mb = sum(x * v for x, v in zip(w, a)) / sw, sum(x * v for x, v in zip(w, b)) / sw
    num = sum(x * (p - ma) * (q - mb) for x, p, q in zip(w, a, b))
    den = math.sqrt(sum(x * (p - ma) ** 2 for x, p in zip(w, a)) * sum(x * (q - mb) ** 2 for x, q in zip(w, b)))
    return num / den if den else 0.0


def analyse(rows, label):
    keys = list(rows[0]["style"])
    mean = {k: sum(r["style"][k] for r in rows) / len(rows) for k in keys}
    sd = {k: math.sqrt(sum((r["style"][k] - mean[k]) ** 2 for r in rows) / len(rows)) or 1.0 for k in keys}
    z = lambda r: [1.0] + [(r["style"][k] - mean[k]) / sd[k] for k in keys]
    seasons = sorted({r["season"] for r in rows})
    odd = {s for i, s in enumerate(seasons) if i % 2 == 0}
    report = {"label": label, "rows": len(rows), "players": len({r["player"] for r in rows}), "outcomes": {}}
    print(f"\n=== {label}: {len(rows)} player-seasons, {report['players']} players ===")
    outcome_keys = sorted({k for r in rows for k in r["out"]})
    for ok in outcome_keys:
        data = [r for r in rows if ok in r["out"]]
        halves = ([r for r in data if r["season"] in odd], [r for r in data if r["season"] not in odd])
        fits = [solve([z(r) for r in h], [r["out"][ok] for r in h], [r["weight"] for r in h]) for h in halves]
        oos = []
        for (train, test), fit in zip(((halves[0], halves[1]), (halves[1], halves[0])), fits):
            pred = [sum(c * v for c, v in zip(fit, z(r))) for r in test]
            oos.append(corr(pred, [r["out"][ok] for r in test], [r["weight"] for r in test]))
        full = solve([z(r) for r in data], [r["out"][ok] for r in data], [r["weight"] for r in data])
        # Bootstrap by player for the full-sample coefficients.
        by_player = {}
        for r in data:
            by_player.setdefault(r["player"], []).append(r)
        names = list(by_player)
        rng = random.Random(7)
        boots = []
        for _ in range(200):
            sample = [r for _ in names for r in by_player[rng.choice(names)]]
            boots.append(solve([z(r) for r in sample], [r["out"][ok] for r in sample], [r["weight"] for r in sample]))
        effects = []
        for i, k in enumerate(keys, start=1):
            vals = sorted(b[i] for b in boots)
            lo, hi = vals[5], vals[194]
            agree = (fits[0][i] > 0) == (fits[1][i] > 0)
            effects.append({"style": k, "effect_per_sd": full[i], "ci90": [lo, hi], "odd_half": fits[0][i],
                            "even_half": fits[1][i], "both_halves_agree": agree, "clear": agree and (lo > 0 or hi < 0)})
        report["outcomes"][ok] = {"n": len(data), "league_mean_change": full[0], "out_of_sample_r": oos,
                                  "effects": effects}
        print(f"\n{ok}: league change {full[0]:+.4f}; out-of-sample r odd->even {oos[0]:+.2f}, even->odd {oos[1]:+.2f}")
        for e in sorted(effects, key=lambda e: -abs(e["effect_per_sd"])):
            mark = "CLEAR" if e["clear"] else ("halves agree" if e["both_halves_agree"] else "")
            print(f"   {e['style']:34s} {e['effect_per_sd']:+.4f} per sd  [90% {e['ci90'][0]:+.4f}, {e['ci90'][1]:+.4f}]"
                  f"  halves {e['odd_half']:+.4f} / {e['even_half']:+.4f}  {mark}")
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--json")
    args = ap.parse_args()
    reports = [analyse(load(False), "box-score styles, 2013-14 to 2025-26"),
               analyse(load(True), "box-score styles plus 2025-26 play types, 2021-22 to 2025-26")]
    if args.json:
        Path(args.json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json).write_text(json.dumps(reports, indent=1))


if __name__ == "__main__":
    main()
