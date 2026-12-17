"""Compare paired league replays of two labels (scorecards.py league --label X --seed N), seeds 1..8.

    PYTHONPATH=src .venv/bin/python scripts/research/turnover_1216/compare_league.py base final
Prints: league totals (paired differences over seeds, mean +- standard error), calibration counts, per-player
turnovers / assists / points per 36 against the real season (all rotation players, by usage quarter and position
group, systematic bias), and named creators.
"""
import json, re, statistics as st, sys
from collections import defaultdict
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "src"))
from nba_gm_data.stage2.game_contexts import player_directory

A, B = sys.argv[1], sys.argv[2]
SEEDS = range(1, 9)
OUT = ROOT / "output/turnover-1216"
real = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
group = {pid: i.get("group", "?") for pid, i in player_directory(ROOT).items()}
runs = {l: {s: json.loads((OUT / f"score_league_{l}_seed{s}.json").read_text()) for s in SEEDS} for l in (A, B)}

def mean_se(v): return st.fmean(v), (st.stdev(v) / len(v) ** .5 if len(v) > 1 else 0.0)
print("== league totals per team game (B - A, paired by seed)")
games = runs[A][1]["games"]
rows = {"points": lambda t: t["pts"], "FG%": lambda t: 100 * t["fgm"] / t["fga"], "3P%": lambda t: 100 * t["fg3m"] / t["fg3a"],
        "FT%": lambda t: 100 * t["ftm"] / t["fta"], "FGA": lambda t: t["fga"], "3PA": lambda t: t["fg3a"], "FTA": lambda t: t["fta"],
        "turnovers": lambda t: t["tov"], "assists": lambda t: t["ast"], "steals": lambda t: t["stl"], "rebounds": lambda t: t["reb"]}
for name, f in rows.items():
    per = (lambda t: f(t) / (2 * games)) if name in ("points", "FGA", "3PA", "FTA", "turnovers", "assists", "steals", "rebounds") else f
    a = [per(runs[A][s]["totals"]) for s in SEEDS]; b = [per(runs[B][s]["totals"]) for s in SEEDS]
    d = mean_se([y - x for x, y in zip(a, b)])
    print(f"{name:10} {st.fmean(a):8.3f} -> {st.fmean(b):8.3f}   diff {d[0]:+.3f} +- {d[1]:.3f}")
print("\n== real-stat calibration (within band, per seed): ", end="")
for l in (A, B):
    c = [int(re.search(r"(\d+)/21 league", runs[l][s]["report"]).group(1)) for s in SEEDS]
    print(l, c, end="   ")
print()
def metric(l, key, s):
    m = re.search(rf"^{key}\s+([-\d.]+)", runs[l][s]["report"], re.M); return float(m.group(1)) if m else float("nan")
print("league metrics (mean of 8 seeds; target in report):")
for key in ("tov_per100", "stl_per100", "points_per_game", "off_rating", "ast_per100", "fg3_pct", "ft_pct", "efg_pct"):
    print(f"  {key:16} {A} {st.fmean(metric(A, key, s) for s in SEEDS):8.3f}  {B} {st.fmean(metric(B, key, s) for s in SEEDS):8.3f}")

def pooled(l):
    agg = defaultdict(lambda: {"min": 0.0, "tov": 0.0, "ast": 0.0, "pts": 0.0, "fga": 0.0})
    for s in SEEDS:
        for pid, p in runs[l][s]["players"].items():
            for k in ("min", "tov", "ast", "pts", "fga"): agg[pid][k] += p[k]
            agg[pid]["name"] = p["name"]
    return agg
P = {l: pooled(l) for l in (A, B)}
def table(label, rows_, stat, real_key):
    out = {}
    for l in (A, B):
        e = [(36 * P[l][p][stat] / P[l][p]["min"], float(real[p][real_key]), P[l][p]["min"]) for p in rows_]
        sim = [x[0] for x in e]; re_ = [x[1] for x in e]; w = [x[2] for x in e]
        out[l] = (round(st.correlation(sim, re_), 3), round(sum(abs(a - b) for a, b, _ in e) / len(e), 3),
                  round(sum(wi * (a - b) for a, b, wi in e) / sum(w), 3), round(st.pstdev(sim) / st.pstdev(re_), 2))
    print(f"  {label:34} n={len(rows_):3}  " + "   ".join(f"{l}: r {v[0]} miss {v[1]} bias {v[2]:+.3f} spread {v[3]}" for l, v in out.items()))
rot = [p for p in P[A] if p in real and float(real[p].get("minutes") or 0) >= 1000 and P[A][p]["min"] > 3000 and real[p].get("turnovers_per36") is not None]
print(f"\n== per-player per-36 vs the real season, {len(rot)} rotation players, 8 seeds pooled")
for stat, key in (("tov", "turnovers_per36"), ("ast", "assists_per36"), ("pts", "points_per36")):
    print(stat)
    table("all rotation players", rot, stat, key)
    use = sorted(rot, key=lambda p: -P[A][p]["fga"] / P[A][p]["min"]); q = len(use) // 4
    table("highest-usage quarter", use[:q], stat, key)
    table("lowest-usage quarter", use[-q:], stat, key)
    for g in ("guard", "wing", "big"):
        sub = [p for p in rot if group.get(p) == g]
        if len(sub) > 10: table(f"position: {g}", sub, stat, key)
print("\n== named creators, turnovers per 36 (real / A / B)")
for n in ("Luka Dončić", "James Harden", "Cade Cunningham", "Tyrese Haliburton", "Trae Young", "LaMelo Ball", "Nikola Jokić", "Jalen Brunson", "Shai Gilgeous-Alexander", "Jaylen Brown", "LeBron James", "Paolo Banchero", "Alperen Sengun", "Daniel Gafford", "Rudy Gobert"):
    pid = next((p for p in P[A] if P[A][p]["name"] == n), None)
    if pid and pid in real:
        print(f"  {n:24} {float(real[pid]['turnovers_per36']):.2f} / " + " / ".join(f"{36 * P[l][pid]['tov'] / P[l][pid]['min']:.2f}" for l in (A, B)) + f"   assists {float(real[pid]['assists_per36']):.2f} / " + " / ".join(f"{36 * P[l][pid]['ast'] / P[l][pid]['min']:.2f}" for l in (A, B)))
