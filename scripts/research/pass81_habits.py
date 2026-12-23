"""Pass 8.1: head coach minute habits, holding the roster constant (measurement only).

Real regular seasons 2015-16 to 2025-26 from the Basketball Reference pages already on disk
(output/rookie-fit-2/bbref) (team wins from summed win shares). No downloads.

    python scripts/research/pass81_habits.py --data <checkout holding output/> [--drop-bad-teams]

Expected minutes: a player's quality comes only from EARLIER seasons (box plus-minus, last two seasons, shrunk),
rookies from the average first season of their draft range. The league-average coach's minutes are then fitted from
the player's place in the team's pecking order, quality, age (also by whether the team was winning) and the games
his better teammates missed. A coach's habit is what is left over, on the 2021-22 to 2025-26 team-seasons whose
coach is known (the same list the earlier star-workload measurement used).
"""
from __future__ import annotations

import argparse
import json
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

SEASONS = list(range(2016, 2027))
MEASURED = range(2022, 2027)
BREF = {"BKN": "BRK", "CHA": "CHO", "PHX": "PHO"}
TEAM_GAMES = {2020: 71, 2021: 72}
_S = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
COACH_SEASONS = {
    "Quin Snyder": [("ATL", s) for s in _S[2:]],
    "Joe Mazzulla": [("BOS", s) for s in _S[1:]],
    "Jordi Fernandez": [("BKN", s) for s in _S[3:]],
    "Charles Lee": [("CHA", s) for s in _S[3:]],
    "Billy Donovan": [("CHI", s) for s in _S],
    "Kenny Atkinson": [("CLE", s) for s in _S[3:]],
    "Jason Kidd": [("DAL", s) for s in _S],
    "David Adelman": [("DEN", "2025-26")],
    "J.B. Bickerstaff": [("CLE", s) for s in _S[:3]] + [("DET", s) for s in _S[3:]],
    "Steve Kerr": [("GSW", s) for s in _S],
    "Ime Udoka": [("BOS", "2021-22")] + [("HOU", s) for s in _S[2:]],
    "Rick Carlisle": [("IND", s) for s in _S],
    "Tyronn Lue": [("LAC", s) for s in _S],
    "JJ Redick": [("LAL", s) for s in _S[3:]],
    "Tuomas Iisalo": [("MEM", "2025-26")],
    "Erik Spoelstra": [("MIA", s) for s in _S],
    "Taylor Jenkins": [("MEM", s) for s in _S[:4]],
    "Chris Finch": [("MIN", s) for s in _S],
    "Jamahl Mosley": [("ORL", s) for s in _S],
    "Mike Brown": [("SAC", "2022-23"), ("SAC", "2023-24"), ("NYK", "2025-26")],
    "Mark Daigneault": [("OKC", s) for s in _S],
    "Nick Nurse": [("TOR", "2021-22"), ("TOR", "2022-23")] + [("PHI", s) for s in _S[2:]],
    "Jordan Ott": [("PHX", "2025-26")],
    "Chauncey Billups": [("POR", s) for s in _S[:4]],
    "Doug Christie": [("SAC", s) for s in _S[3:]],
    "Mitch Johnson": [("SAS", s) for s in _S[3:]],
    "Darko Rajakovic": [("TOR", s) for s in _S[2:]],
    "Will Hardy": [("UTA", s) for s in _S[1:]],
    "Brian Keefe": [("WAS", s) for s in _S[3:]],
}


def load(data: Path):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import rookie_real_lines as rl
    rl.PAGES = data / "output/rookie-fit-2/bbref"
    rows, wins = [], defaultdict(float)
    for year in SEASONS:
        page = (rl.PAGES / f"NBA_{year}_advanced.html").read_text(encoding="utf-8", errors="replace")
        for r in rl.table(page, "advanced"):
            team = r.get("team_name_abbr")
            if not r.get("_id") or not str(r.get("games", "")).isdigit() or team in ("TOT", "2TM", "3TM", "4TM", "5TM"):
                continue
            g, mp = float(r["games"]), float(r.get("mp") or 0)
            if g <= 0:
                continue
            # a team's win shares add up to about its wins
            wins[(year, team)] += float(r.get("ws") or 0) / TEAM_GAMES.get(year, 82)
            rows.append({"year": year, "team": team, "id": r["_id"], "g": g, "mp": mp, "mpg": mp / g,
                         "gs": float(r.get("games_started") or 0), "age": int(float(r.get("age") or 27)),
                         "bpm": float(r.get("bpm") or -2)})
    lines = json.loads((Path(__file__).resolve().parents[2] / "data/research/rookie_real_lines.json").read_text())
    picks = {(int(year), r["bref_id"]): r.get("pick") for year, klass in lines["classes"].items() for r in klass}
    return rows, wins, picks


def quality(rows, picks):
    """prior[(year, id)] from earlier seasons only; rookies by draft range."""
    season = defaultdict(lambda: [0.0, 0.0])
    for r in rows:
        x = season[(r["year"], r["id"])]
        x[0] += r["mp"]
        x[1] += r["mp"] * r["bpm"]
    first = {}
    for year, pid in sorted(season):
        first.setdefault(pid, year)

    def bucket(year, pid):
        p = picks.get((year, pid))
        return "none" if not p else "top5" if p <= 5 else "lottery" if p <= 14 else "first" if p <= 30 else "second"

    rook = defaultdict(lambda: [0.0, 0.0])
    for (year, pid), (mp, total) in season.items():
        if year > SEASONS[0] and first[pid] == year:
            rook[bucket(year, pid)][0] += mp
            rook[bucket(year, pid)][1] += total
    rook = {k: (t + 400 * -2.0) / (m + 400) if k == "none" else t / m for k, (m, t) in rook.items()}
    prior = {}
    for year, pid in season:
        mp = total = 0.0
        for back, weight in ((1, 1.0), (2, 0.5)):
            if (year - back, pid) in season:
                m, t = season[(year - back, pid)]
                mp += weight * m
                total += weight * t
        if mp:
            prior[(year, pid)] = (total + 400 * -2.0) / (mp + 400)
        else:
            prior[(year, pid)] = rook[bucket(year, pid)] if first[pid] == year else -2.0
    return prior


AGES = ((0, 21), (22, 23), (24, 25), (26, 28), (29, 31), (32, 99))


def build(rows, wins, picks):
    prior = quality(rows, picks)
    teams = defaultdict(list)
    for r in rows:
        if r["year"] > SEASONS[0]:
            r["q"] = prior[(r["year"], r["id"])]
            teams[(r["year"], r["team"])].append(r)
    for (year, team), squad in teams.items():
        squad = [r for r in squad if r["g"] >= 10]
        squad.sort(key=lambda r: (-r["q"], r["id"]))
        teams[(year, team)] = squad
        missed_above = 0.0
        for rank, r in enumerate(squad, 1):
            r["rank"] = min(rank, 13)
            r["missed_above"] = missed_above
            r["win"] = wins[(year, team)]
            missed_above += max(0.0, 1 - r["g"] / 82.0) * (rank <= 10)
    return teams


def features(r, squad_mean):
    kind = 0 if r["win"] < .40 else 2 if r["win"] >= .58 else 1
    age = next(i for i, (lo, hi) in enumerate(AGES) if lo <= r["age"] <= hi)
    x = [1.0]
    x += [float(r["rank"] == k) for k in range(2, 14)]
    q = r["q"]
    x += [q, q * q / 10, q - squad_mean, r["missed_above"], r["win"] - .5]
    x += [float(age == i and kind == k) for k in range(3) for i in range(len(AGES)) if not (k == 1 and i == 3)]
    x += [r["missed_above"] * (r["rank"] >= 8), float(r["year"] >= 2024)]
    return x


def least_squares(X, y, w):
    """Weighted least squares by the normal equations (standard library only; a hair of ridge for empty columns)."""
    n = len(X[0])
    A = [[0.0] * n for _ in range(n)]
    b = [0.0] * n
    for row, value, weight in zip(X, y, w):
        nz = [i for i in range(n) if row[i]]
        for i in nz:
            b[i] += weight * row[i] * value
            for j in nz:
                A[i][j] += weight * row[i] * row[j]
    for i in range(n):
        A[i][i] += 1e-6
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(A[r][col]))
        A[col], A[pivot], b[col], b[pivot] = A[pivot], A[col], b[pivot], b[col]
        for r in range(col + 1, n):
            f = A[r][col] / A[col][col]
            if f:
                b[r] -= f * b[col]
                A[r] = [a - f * c for a, c in zip(A[r], A[col])]
    beta = [0.0] * n
    for i in range(n - 1, -1, -1):
        beta[i] = (b[i] - sum(A[i][j] * beta[j] for j in range(i + 1, n))) / A[i][i]
    return beta


def predict(beta, row):
    return sum(a * b for a, b in zip(beta, row))


def fit(teams):
    X, y, w, flat = [], [], [], []
    for squad in teams.values():
        mean_q = st.mean(r["q"] for r in squad[:10])
        for r in squad:
            X.append(features(r, mean_q))
            y.append(r["mpg"])
            w.append(r["g"])
            flat.append(r)
    beta = least_squares(X, y, w)
    for r, row in zip(flat, X):
        r["res"] = r["mpg"] - predict(beta, row)
    return beta, (sum(r["res"] ** 2 * r["g"] for r in flat) / sum(w)) ** .5


def weighted(rows, key="res"):
    total = sum(r["g"] for r in rows)
    return sum(r[key] * r["g"] for r in rows) / total if total else None


def team_habits(teams):
    """Per team-season: star, depth, veteran, sixth."""
    out, depth_rows = {}, {}
    for key, squad in teams.items():
        star = [r for r in squad[:2] if r["g"] >= 20]
        old = [r for r in squad if r["age"] >= 29]
        young = [r for r in squad if r["age"] <= 23]
        vet = None
        if sum(r["g"] for r in old) >= 60 and sum(r["g"] for r in young) >= 60:
            vet = weighted(old) - weighted(young)
        nightly = sum(r["g"] for r in squad if r["mpg"] >= 12) / 82.0
        regulars = [r for r in squad[:6] if r["g"] >= 30]
        sixth = sum(1 for r in regulars if r["gs"] / r["g"] < .35 and r["mpg"] >= 24) if regulars else 0
        out[key] = {"star": weighted(star) if star else None, "veteran": vet, "sixth": float(sixth > 0)}
        missed = sum(max(0.0, 1 - r["g"] / 82.0) for r in squad[:8])
        q = [r["q"] for r in squad]
        gap = st.mean(q[:5]) - st.mean(q[5:11]) if len(q) > 8 else 0.0
        depth_rows[key] = (nightly, [1.0, missed, squad[0]["win"], len(squad), gap, float(key[0] >= 2024)])
    keys = list(depth_rows)
    beta = least_squares([depth_rows[k][1] for k in keys], [depth_rows[k][0] for k in keys], [1.0] * len(keys))
    for k in keys:
        out[k]["depth"] = depth_rows[k][0] - predict(beta, depth_rows[k][1])
    return out


def corr(pairs):
    if len(pairs) < 4:
        return float("nan")
    a, b = zip(*pairs)
    return st.correlation(a, b) if len(set(a)) > 1 and len(set(b)) > 1 else float("nan")


def report(habits, wins, drop_bad):
    by_coach = defaultdict(dict)
    for coach, seasons in COACH_SEASONS.items():
        for team, season in seasons:
            year = int(season[:4]) + 1
            key = (year, BREF.get(team, team))
            if key in habits and not (drop_bad and wins[key] < .35):
                by_coach[coach][key] = habits[key]
    tables = {}
    for name in ("star", "depth", "veteran", "sixth"):
        values = {c: {k: h[name] for k, h in v.items() if h[name] is not None} for c, v in by_coach.items()}
        values = {c: v for c, v in values.items() if v}
        league = st.mean(x for v in values.values() for x in v.values())
        values = {c: {k: x - league for k, x in v.items()} for c, v in values.items()}
        multi = [list(v.values()) for v in values.values() if len(v) >= 2]
        sigma2 = sum((x - st.mean(v)) ** 2 for v in multi for x in v) / sum(len(v) - 1 for v in multi)
        means = [st.mean(v.values()) for v in values.values()]
        nbar = st.mean(len(v) for v in values.values())
        tau2 = max(0.0, st.pvariance(means) - sigma2 / nbar)
        shrunk = {c: len(v) * tau2 / (len(v) * tau2 + sigma2) * st.mean(v.values()) if tau2 else 0.0
                  for c, v in values.items()}
        # next season, same coach and team
        repeat = [(v[k], v[(k[0] + 1, k[1])]) for v in values.values() for k in v if (k[0] + 1, k[1]) in v]
        # held out: the coach's other seasons predict the one left out
        held = [(st.mean(x for j, x in v.items() if j != k), v[k])
                for v in values.values() if len(v) >= 2 for k in v]
        n_c = len(held)
        err_zero = sum(a * a for _, a in held) / n_c
        err_hab = sum((a - p * (tau2 * 3 / (tau2 * 3 + sigma2) if tau2 else 0)) ** 2 for p, a in held) / n_c
        # a coach who changed teams: does it follow him?
        moved = []
        for v in values.values():
            squads = defaultdict(list)
            for (year, team), x in v.items():
                squads[team].append((year, x))
            ordered = sorted(squads.values(), key=lambda s: min(s))
            if len(ordered) == 2:
                moved.append(tuple(st.mean(x for _, x in s) for s in ordered))
        # the team he left: same team before and after a coaching change
        coached = {k: (c, x) for c, v in values.items() for k, x in v.items()}
        stayed = [(x, coached[(k[0] + 1, k[1])][1]) for k, (c, x) in coached.items()
                  if (k[0] + 1, k[1]) in coached and coached[(k[0] + 1, k[1])][0] != c]
        print(f"\n== {name}: {sum(len(v) for v in values.values())} team-seasons")
        print(f"   between coaches sd {tau2 ** .5:.2f}, one season around a coach {sigma2 ** .5:.2f}")
        print(f"   next season same coach+team r={corr(repeat):.2f} ({len(repeat)} pairs)")
        print(f"   held-out season r={corr(held):.2f}; squared error {err_hab:.3f} using habit vs {err_zero:.3f} assuming average")
        print(f"   coach changed teams r={corr(moved):.2f} ({len(moved)}): " + " ".join(f"{a:+.1f}/{b:+.1f}" for a, b in moved))
        print(f"   team changed coach r={corr(stayed):.2f} ({len(stayed)})")
        ranked = sorted(shrunk, key=lambda c: -shrunk[c])
        print("   " + "; ".join(f"{c} {shrunk[c]:+.2f} ({len(values[c])})" for c in ranked))
        tables[name] = {c: round(shrunk[c], 2) for c in ranked}
    return tables


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=Path(__file__).resolve().parents[2])
    ap.add_argument("--drop-bad-teams", action="store_true")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    rows, wins, picks = load(args.data)
    teams = build(rows, wins, picks)
    beta, rmse = fit(teams)
    print(f"{sum(len(s) for s in teams.values())} player-seasons; typical miss {rmse:.1f} minutes")
    tables = report(team_habits(teams), wins, args.drop_bad_teams)
    if args.out:
        args.out.write_text(json.dumps(tables, indent=1))
