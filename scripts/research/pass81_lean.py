"""Pass 8.1: does a head coach trust defence or scoring more than usual in close calls? (measurement only)

    python scripts/research/pass81_lean.py --data <checkout holding output/>

Same rows, pecking order and coach list as pass81_habits.py. A player's tilt is defensive minus offensive box
plus-minus from EARLIER seasons only, centred on his team. The league-average taste for it is part of expected
minutes; a coach-season's lean is the slope of the minutes left over on that tilt. The habit counts only if a coach's
other seasons predict a held-out one better than "average coach" does, with the shrinkage fitted without the held-out
year, and better than shuffled coach names usually manage.
"""
import argparse
import random
import statistics as st
from collections import defaultdict
from pathlib import Path

import pass81_habits as H


def tilts(data):
    """(year, id) -> defensive minus offensive box plus-minus from the two earlier seasons, shrunk toward 0."""
    import rookie_real_lines as rl
    rl.PAGES = data / "output/rookie-fit-2/bbref"
    season = defaultdict(lambda: [0.0, 0.0])
    for year in H.SEASONS:
        page = (rl.PAGES / f"NBA_{year}_advanced.html").read_text(encoding="utf-8", errors="replace")
        for r in rl.table(page, "advanced"):
            if not r.get("_id") or r.get("team_name_abbr") in ("TOT", "2TM", "3TM", "4TM", "5TM"):
                continue
            try:
                mp, gap = float(r.get("mp") or 0), float(r["dbpm"]) - float(r["obpm"])
            except (KeyError, TypeError, ValueError):
                continue
            x = season[(year, r["_id"])]
            x[0] += mp
            x[1] += mp * gap
    out = {}
    for year, pid in season:
        mp = total = 0.0
        for back, weight in ((1, 1.0), (2, 0.5)):
            if (year - back, pid) in season:
                m, t = season[(year - back, pid)]
                mp += weight * m
                total += weight * t
        if mp:
            out[(year, pid)] = total / (mp + 400)
    return out


def coach_slopes(teams, tilt, wins):
    centred = {}
    for key, squad in teams.items():
        known = [tilt[(r["year"], r["id"])] for r in squad if (r["year"], r["id"]) in tilt]
        mean = st.mean(known) if known else 0.0
        for r in squad:
            t = tilt.get((r["year"], r["id"]))
            r["tilt"] = 0.0 if t is None else t - mean      # no earlier season: no opinion either way
        centred[key] = squad
    rows = [r for s in centred.values() for r in s]
    league = sum(r["g"] * r["tilt"] * r["res"] for r in rows) / sum(r["g"] * r["tilt"] ** 2 for r in rows)
    for r in rows:
        r["res2"] = r["res"] - league * r["tilt"]
    slopes = {}
    for coach, seasons in H.COACH_SEASONS.items():
        for team, season in seasons:
            key = (int(season[:4]) + 1, H.BREF.get(team, team))
            squad = centred.get(key) or []
            den = sum(r["g"] * r["tilt"] ** 2 for r in squad)
            if den:
                slopes[(coach, key[0])] = sum(r["g"] * r["tilt"] * r["res2"] for r in squad) / den
    return league, slopes


def components(slopes):
    by = defaultdict(list)
    for (coach, _), v in slopes.items():
        by[coach].append(v)
    multi = [v for v in by.values() if len(v) >= 2]
    sigma2 = sum((x - st.mean(v)) ** 2 for v in multi for x in v) / sum(len(v) - 1 for v in multi)
    means = [st.mean(v) for v in by.values()]
    tau2 = max(0.0, st.pvariance(means) - sigma2 / st.mean(len(v) for v in by.values()))
    return by, sigma2, tau2


def held_out(slopes):
    """Squared error of each season predicted from the coach's other seasons, against "average", year by year."""
    habit = average = 0.0
    n = 0
    for year in sorted({y for _, y in slopes}):
        rest = {k: v for k, v in slopes.items() if k[1] != year}
        by, sigma2, tau2 = components(rest)
        centre = st.mean(rest.values())
        for (coach, y), value in slopes.items():
            if y != year or coach not in by:
                continue
            m = len(by[coach])
            weight = m * tau2 / (m * tau2 + sigma2) if tau2 else 0.0
            habit += (value - centre - weight * (st.mean(by[coach]) - centre)) ** 2
            average += (value - centre) ** 2
            n += 1
    return habit / n, average / n, n


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--drop-bad-teams", action="store_true")
    args = ap.parse_args()
    rows, wins, picks = H.load(args.data)
    teams = H.build(rows, wins, picks)
    H.fit(teams)
    if args.drop_bad_teams:
        teams = {k: v for k, v in teams.items() if wins[k] >= .35}
    league, slopes = coach_slopes(teams, tilts(args.data), wins)
    by, sigma2, tau2 = components(slopes)
    habit, average, n = held_out(slopes)
    print(f"league taste: {league:+.2f} minutes per point of (defensive - offensive) box plus-minus")
    print(f"{len(slopes)} coach-seasons; between coaches sd {tau2 ** .5:.2f}, one season around a coach {sigma2 ** .5:.2f}")
    print(f"held out ({n} seasons): squared error {habit:.3f} with the habit, {average:.3f} assuming average "
          f"({(average - habit) / average:+.1%})")
    rng, keys, values, better = random.Random(1), list(slopes), list(slopes.values()), 0
    real = average - habit
    for _ in range(500):
        rng.shuffle(values)
        h, a, _n = held_out(dict(zip(keys, values)))
        better += (a - h) >= real
    print(f"shuffled seasons did as well or better in {better} of 500 tries")
    centre = st.mean(slopes.values())
    print("; ".join(f"{c} {len(v) * tau2 / (len(v) * tau2 + sigma2) * (st.mean(v) - centre) if tau2 else 0:+.2f} ({len(v)})"
                    for c, v in sorted(by.items(), key=lambda kv: -st.mean(kv[1]))))
