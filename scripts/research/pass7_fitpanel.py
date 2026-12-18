"""PASS7: how much the trade room's team-rating estimates would move if its minutes read the healthy roster and no named
plan (what the trade morale forecast now reads) instead of today's injuries and next-game plan. Measurement only: the
trade room is not changed. Run: PYTHONPATH=src python scripts/research/pass7_fitpanel.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from loyalty_1215 import load_league
from nba_gm_data.save import arrivals_view, team_identity_report
from nba_gm_data.trade_morale import healthy_view
from nba_gm_data.ratings_model import MODEL_KEY

BASE = "output/pass7/saves/p7_dec7.json"
canonical, save, active = load_league(BASE)
by = {p["name"]: p for p in active["players"]}
CASES = {
    "friends (Jakucionis to OKC)": {by["Kasparas Jakučionis"]["id"]: "team_okc"},
    "granted (Wallace-Rhodes to CHI)": {by["Remy Wallace-Rhodes"]["id"]: "team_chi"},
    "star in (Haliburton out to DET)": {by["Tyrese Haliburton"]["id"]: "team_det"},
}
KEYS = ("overall", "offense", "defense", "depth")


def run(view_name, view_save, moves):
    involved = []
    for pid, dest in moves.items():
        for t in (by_id[pid]["team_id"], dest):
            if t not in involved:
                involved.append(t)
    before = team_identity_report(active, view_save)
    hyp = {k: v for k, v in active.items() if k == MODEL_KEY or not str(k).startswith("_")}
    hyp["players"] = [{**p, "team_id": moves[p["id"]]} if p["id"] in moves else p for p in active["players"]]
    after_save = view_save
    for t in involved:
        after_save = arrivals_view(hyp, after_save, t)
    after = team_identity_report(hyp, after_save)
    return {t: {k: (before[t]["metrics"][k], after[t]["metrics"][k]) for k in KEYS} for t in involved}


by_id = {p["id"]: p for p in active["players"]}
from nba_gm_data.ratings_model import MODEL_KEY
for name, moves in CASES.items():
    print("==", name)
    a = run("today", save, moves)
    b = run("healthy", healthy_view(save), moves)
    for t in a:
        row = []
        for k in KEYS:
            da, db = a[t][k][1] - a[t][k][0], b[t][k][1] - b[t][k][0]
            row.append(f"{k} {da:+.2f} vs {db:+.2f}")
        print(f"  {t}: change today's-view vs healthy-view:", "; ".join(row))
