"""FIT-1213 step 7: do Together / Stagger change how much two players really share the floor, without breaking their
minutes, the coach's foul and injury calls, or the close finishes?

A real rotation (2025-26 inputs, minutes from the real minutes per game scaled to 240) plays many generated games with
the in-game coach against a fixed opponent, once per mode for the pair (same seeds across modes). Per game: the pair's
shared minutes (from the coach's on-floor log), each player's minutes against his plan, minutes with neither on the
floor, whether both closed close games, and the score. Scenarios: healthy; partner hurt during the game (leaves after
a share of his plan); partner back from an absence (shorter stints).

Usage: PYTHONPATH=src python scripts/research/fit_pair_minutes_1213.py --games 300 --out output/fit-1213/pair_minutes.json
"""
from __future__ import annotations

import argparse
import json
import random
import statistics
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _overlap(a, b):
    total = 0.0
    for s1, e1 in a:
        for s2, e2 in b:
            lo, hi = max(s1, s2), min(e1, e2)
            if hi > lo:
                total += hi - lo
    return total


def rotation(team: str, targets, flats, means, build_card, n=10):
    rows = sorted(((float(t.get("minutes") or 0), float(t.get("minutes_per_game") or 0), pid) for pid, t in targets.items()
                   if pid in flats and pid.split("_", 1)[-1].startswith(team + "-")), reverse=True)[:n]
    mpg = [r[1] for r in rows]
    scale = 240.0 / sum(mpg)
    out = []
    for _, m, pid in rows:
        flat = flats[pid]
        h = float(flat.get("P01", 200.0))
        g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
        out.append((pid, build_card(pid, (targets[pid] or {}).get("name", pid), flat, means, g), min(40.0, m * scale)))
    return out


def team_state(rot, league, abbrev, pairs=None, injury=None, rust=None, track=False):
    from nba_gm_data.stage2.engine import build_coach
    from nba_gm_data.stage2.game import TeamState
    cards = [c for _, c, _ in rot]
    targets = [m for _, _, m in rot]
    st = TeamState(abbrev, abbrev.upper(), cards, targets, [0, 1, 2, 3, 4], [c.group for c in cards], 0.0, 0.0, league)
    items = [{"player": {"id": pid}, "minutes": m,
              "health_injury_exit": (injury or {}).get(i), "health_rust": 1.0 if rust and i in rust else 0.0}
             for i, (pid, _, m) in enumerate(rot)]
    return st, items


def play(rot, opp, league, seed, pairs, injury=None, rust=None):
    import nba_gm_data.stage2.game as G
    from nba_gm_data.stage2.engine import build_coach
    home, hi = team_state(rot, league, "me", injury=injury, rust=rust)
    away, ai = team_state(opp, league, "op")
    home.coach = build_coach(home, hi, random.Random(f"{seed}:c:me"), pairs=pairs)
    away.coach = build_coach(away, ai, random.Random(f"{seed}:c:op"))
    home.stint_log = [[] for _ in rot]
    g = G.Game(home, away, random.Random(f"{seed}:g"))
    g.play()
    end = g.elapsed()
    stints = [[(a, end if b is None else b) for a, b in log] for log in home.stint_log]
    return g, home, stints


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=300)
    ap.add_argument("--team", default="lal")
    ap.add_argument("--a", default="player_lal-luka-doncic")
    ap.add_argument("--b", default="player_lal-austin-reaves")
    ap.add_argument("--opp", default="atl")
    ap.add_argument("--out", default="output/fit-1213/pair_minutes.json")
    args = ap.parse_args()
    from nba_gm_data.stage2.cards import build_card, means_for
    from nba_gm_data.stage2.engine import league_constants
    from nba_gm_data.stage2.game_contexts import league_flat_inputs
    t0 = time.time()
    flats = league_flat_inputs(ROOT)
    means = means_for(ROOT)
    league = league_constants(ROOT)
    targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    rot = rotation(args.team, targets, flats, means, build_card)
    opp = rotation(args.opp, targets, flats, means, build_card)
    ids = [pid for pid, _, _ in rot]
    ia, ib = ids.index(args.a), ids.index(args.b)
    report = {"team": [(targets[p]["name"], round(m, 1)) for p, _, m in rot], "pair": [targets[args.a]["name"],
              targets[args.b]["name"]], "scenarios": {}}
    scenarios = {
        "healthy": {},
        # B hurt during the game: leaves once he has played 40% of tonight's plan (the health model's in-game exit).
        "b_hurt_in_game": {"injury": {ib: .4}},
        # B back from an absence: rust (shorter stints, as the coach does after an absence).
        "b_back_from_absence": {"rust": {ib}},
    }
    for sname, sc in scenarios.items():
        rows = {}
        for mode in ("auto", "together", "stagger"):
            pairs = [] if mode == "auto" else [(ia, ib, mode)]
            shared, ma, mb, neither, nets, close_both, close_n, devs = [], [], [], [], [], 0, 0, []
            for k in range(args.games):
                g, home, st = play(rot, opp, league, f"fit1213:{sname}:{k}", pairs, sc.get("injury"), sc.get("rust"))
                both = _overlap(st[ia], st[ib]) / 60.0
                shared.append(both)
                ma.append(home.secs[ia] / 60.0)
                mb.append(home.secs[ib] / 60.0)
                end = g.elapsed()
                either = home.secs[ia] + home.secs[ib] - both * 60.0
                neither.append(max(0.0, end - either) / 60.0)
                poss = (home.possessions + g.away.possessions) / 2.0
                nets.append(100.0 * (home.points - g.away.points) / max(1.0, poss))
                # Close games: both on the floor in the last two minutes of regulation when within 5 entering them.
                if abs(home.points - g.away.points) <= 5:
                    close_n += 1
                    t = 2880.0 - 120.0
                    if any(a <= t < b for a, b in st[ia]) and any(a <= t < b for a, b in st[ib]):
                        close_both += 1
                for i, (pid, _, plan) in enumerate(rot):
                    if i not in (ia, ib):
                        devs.append(home.secs[i] / 60.0 - plan)
            rows[mode] = {"shared": round(statistics.fmean(shared), 2), "shared_sd": round(statistics.pstdev(shared), 2),
                          "a_minutes": round(statistics.fmean(ma), 2), "b_minutes": round(statistics.fmean(mb), 2),
                          "neither_on": round(statistics.fmean(neither), 2), "net": round(statistics.fmean(nets), 2),
                          "net_se": round(statistics.pstdev(nets) / len(nets) ** .5, 2),
                          "both_on_late_close": f"{close_both}/{close_n}",
                          "others_minutes_off_plan": round(statistics.fmean(abs(d) for d in devs), 2)}
            print(sname, mode, rows[mode], f"[{time.time() - t0:.0f}s]", flush=True)
        report["scenarios"][sname] = rows
    report["plans"] = {targets[args.a]["name"]: round(rot[ia][2], 1), targets[args.b]["name"]: round(rot[ib][2], 1)}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
