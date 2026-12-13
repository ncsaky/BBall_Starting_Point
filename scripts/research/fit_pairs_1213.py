"""FIT-1213 step 2: which teammate interactions does the new-save engine (Stage 2) really play?

Matched swaps around different stars. Each lineup is one star, three fixed average role players and one swap slot; the
swap slot holds candidate A or candidate B, two supporting players of about the same overall value but different
profiles. Each lineup plays the same fixed opposing fives for many games (the same five all game, no substitutions, so
only the lineups differ). For each star the swap's effect is
    delta(star) = net rating with A - net rating with B   (points per 100 possessions)
and an interaction is a delta that changes from one star to another. Controls:
- placebo: candidate A and B are the same player (measures the noise floor of the comparison itself);
- additive: two wings with the same offense who differ only in defense indices the engine averages over the five
  (perimeter contest, ball pressure): the engine should give the same delta whatever the star.
Possession diagnostics per arm: the star's share of the shots, his make rate, the coverage he meets as a handler, the
usage share of the swap player, the defender assigned to the star, opponents' rim attempts and makes.

Usage: PYTHONPATH=src python scripts/research/fit_pairs_1213.py --games 1200 --workers 3 --out output/fit-1213/pairs.json
No rating is changed; the engine is played as new saves play it (Stage 2 loop, its numbers in stage2.game.LOOP).
"""
from __future__ import annotations

import argparse
import json
import math
import random
import statistics
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

STARS = {
    "pullup_guard": "player_lal-luka-doncic",          # heliocentric pull-up creator
    "rim_attacker": "player_mia-giannis-antetokounmpo",  # non-shooting downhill star
    "hub_big": "player_den-nikola-jokic",               # passing hub big
    "scoring_guard": "player_okc-shai-gilgeous-alexander",  # midrange/drive scorer
}


_LOADED = None


def _load():
    global _LOADED
    if _LOADED is not None:
        return _LOADED
    from nba_gm_data.stage2.cards import build_card, means_for
    from nba_gm_data.stage2.engine import _group, league_constants
    from nba_gm_data.stage2.game_contexts import GENERIC, league_flat_inputs
    flats = league_flat_inputs(ROOT)
    means = means_for(ROOT)
    league = league_constants(ROOT)
    targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    _LOADED = (flats, means, league, targets, build_card, GENERIC)
    return _LOADED


def _group_of(flat) -> str:
    h = float(flat.get("P01", 200.0))
    return "big" if h >= 206 else "guard" if h <= 195 else "wing"


def pick_cast(flats, means, league, targets, build_card, generic):
    """The fixed role players, the opponents and the swap pairs, chosen from the league by the engine's own card numbers
    (rotation players with 1,000+ real minutes)."""
    cards = {}
    for pid, flat in flats.items():
        if pid == generic or float((targets.get(pid) or {}).get("minutes") or 0) < 1000:
            continue
        cards[pid] = build_card(pid, (targets.get(pid) or {}).get("name", pid), flat, means, _group_of(flat))
    lg = league

    def z(c):   # distance from the league's average player on the terms that interact
        return ((c.create - lg["create_center"]) ** 2 + 4 * (c.space - lg["space_center"]) ** 2
                + (c.rim_d - lg["rimd_center"]) ** 2 + (c.contain_d - lg["contain_center"]) ** 2
                + 30 * (c.usage - .19) ** 2)

    def value(pid):   # real overall level for matching candidates: points + assists per 36 and minutes
        t = targets.get(pid) or {}
        return float(t.get("minutes_per_game") or 0)

    taken = set(STARS.values())
    fixed = []
    for g in ("guard", "wing", "big"):
        pool = sorted((c for p, c in cards.items() if c.group == g and p not in taken), key=z)
        fixed.append(pool[0].pid)
        taken.add(pool[0].pid)

    def pair(pool, key_a, key_b, label):
        pool = [c for c in pool if c.pid not in taken]
        # Rank by the contrast, then take the most contrasting pair of similar minutes (similar standing).
        best, best_v = None, -1e9
        a_list = sorted(pool, key=key_a, reverse=True)[:25]
        b_list = sorted(pool, key=key_b, reverse=True)[:25]
        for a in a_list:
            for b in b_list:
                if a.pid == b.pid:
                    continue
                gap = abs(value(a.pid) - value(b.pid))
                if gap > 4:
                    continue
                v = key_a(a) - key_a(b) + key_b(b) - key_b(a)
                if v > best_v:
                    best, best_v = (a.pid, b.pid), v
        taken.update(best)
        return {"label": label, "a": best[0], "b": best[1]}

    bigs = [c for c in cards.values() if c.group == "big"]
    wings = [c for c in cards.values() if c.group in ("wing", "guard")]
    swaps = [
        pair(bigs, lambda c: c.space, lambda c: c.rim_d - 2 * c.space, "stretch big (A) vs rim-protecting non-shooter (B)"),
        pair(bigs, lambda c: c.scr_w * c.roll_share + .5 * c.screen_q, lambda c: c.space - c.roll_share,
             "screen-and-roll big (A) vs pick-and-pop big (B)"),
        pair(wings, lambda c: c.usage + .1 * c.create, lambda c: c.space - c.usage,
             "second creator (A) vs low-usage shooter (B)"),
        pair(wings, lambda c: c.perim_d + c.press_d + c.contain_d - abs(c.usage - .17) * 10,
             lambda c: -(c.perim_d + c.press_d + c.contain_d) - abs(c.usage - .17) * 10,
             "additive control: stopper wing (A) vs weak defender wing (B)"),
    ]
    placebo = sorted((c for c in wings if c.pid not in taken), key=z)[0].pid
    swaps.append({"label": "placebo: the same player in both arms", "a": placebo, "b": placebo})
    # Opponents: four real 2025-26 starting fives (top five by minutes) of middling teams.
    by_team = defaultdict(list)
    for pid, t in targets.items():
        if pid in cards and pid not in taken:
            by_team[pid.split("_")[1].split("-")[0]].append((float(t.get("minutes") or 0), pid))
    opps = {}
    for team in ("atl", "chi", "sac", "por"):
        five = [p for _, p in sorted(by_team[team], reverse=True)[:5]]
        if len(five) == 5:
            opps[team] = five
    return cards, fixed, swaps, opps


def _team(cards_list, league, abbrev):
    from nba_gm_data.stage2.game import TeamState
    groups = [c.group for c in cards_list]
    t = TeamState(abbrev, abbrev.upper(), cards_list, [48.0] * 5, [0, 1, 2, 3, 4], groups, 0.0, 0.0, league)
    return t


def play_cell(job):
    """One arm (star, swap, candidate) against every opponent: n games each, common seeds across arms."""
    import nba_gm_data.stage2.game as G
    from nba_gm_data.stage2 import screens as SC
    star, swap_label, cand, five_ids, opps, n, seed0 = job
    flats, means, league, targets, build_card, generic = _load()
    mk = lambda pid, k=None: build_card(pid if k is None else f"{pid}#{k}", pid, flats[pid], means, _group_of(flats[pid]))  # noqa: E731
    stats = defaultdict(float)
    nets = []
    for opp_name, opp_ids in opps.items():
        for g in range(n):
            mine = [mk(p) for p in five_ids]
            theirs = [mk(p) for p in opp_ids]
            home, away = _team(mine, league, "me"), _team(theirs, league, opp_name)
            home.on, away.on = [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]
            rng = random.Random(f"{seed0}:{opp_name}:{g}")
            game = G.Game(home, away, rng, loop={"coach": 0.0})
            game.play()
            poss = (home.possessions + away.possessions) / 2.0
            net = 100.0 * (home.points - away.points) / max(1.0, poss)
            nets.append(net)
            st = home.stats
            fga = sum(s[G.S_FGA] for s in st)
            fta = sum(s[G.S_FTA] for s in st)
            stats["poss"] += poss
            stats["pts_for"] += home.points
            stats["pts_against"] += away.points
            stats["star_fga"] += st[0][G.S_FGA]
            stats["star_fta"] += st[0][G.S_FTA]
            stats["star_pts"] += st[0][G.S_PTS]
            stats["team_fga"] += fga
            stats["team_fta"] += fta
            stats["swap_fga"] += st[4][G.S_FGA]
            stats["swap_pts"] += st[4][G.S_PTS]
            stats["team_tov"] += sum(s[G.S_TOV] for s in st)
            stats["opp_rim_att"] += away.zones[0]
            stats["opp_rim_make"] += away.zones[1]
            stats["opp_three_att"] += away.zones[6]
            stats["opp_three_make"] += away.zones[7]
            stats["opp_fga"] += sum(s[G.S_FGA] for s in away.stats)
            stats["opp_tov"] += sum(s[G.S_TOV] for s in away.stats)
            stats["star_ast"] += st[0][G.S_AST]
            for k, v in enumerate(game.cov_count):
                stats[f"cov_{k}"] += v
            # Who guards the star with this five (the assignment for the one pairing this game used).
            d = away.cards[away.on[home.defender_of[0]]] if hasattr(home, "defender_of") else None
            if d is not None:
                stats["star_defender_contain"] += d.contain_d
    games = len(nets)
    out = {k: v / games for k, v in stats.items()}
    out["net"] = statistics.fmean(nets)
    out["net_sd"] = statistics.pstdev(nets)
    out["games"] = games
    return star, swap_label, cand, out, nets


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=600, help="games per opponent per arm")
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--out", default="output/fit-1213/pairs.json")
    args = ap.parse_args()
    t0 = time.time()
    flats, means, league, targets, build_card, generic = _load()
    cards, fixed, swaps, opps = pick_cast(flats, means, league, targets, build_card, generic)
    names = {p: (targets.get(p) or {}).get("name", p) for p in cards}
    jobs = []
    for skey, star in STARS.items():
        for si, sw in enumerate(swaps):
            for cand in ("a", "b"):
                pid = sw[cand]
                five = [star] + fixed + [pid]
                if sw["a"] == sw["b"] and cand == "b":
                    five = [star] + fixed + [pid]   # same player; a different seed stream tests the noise floor
                seed = f"fit1213:{skey}:{si}" + (":placebo-b" if sw["a"] == sw["b"] and cand == "b" else "")
                jobs.append((skey, sw["label"], cand, five, opps, args.games, seed))
    results = defaultdict(dict)
    nets_by = {}
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        for skey, label, cand, out, nets in ex.map(play_cell, jobs):
            results[(skey, label)][cand] = out
            nets_by[(skey, label, cand)] = nets
            print(f"{skey:14s} {label[:40]:40s} {cand} net {out['net']:+6.2f}  [{time.time() - t0:5.0f}s]", flush=True)
    report = {"stars": {k: names.get(v, v) for k, v in STARS.items()},
              "fixed": [names.get(p, p) for p in fixed],
              "opponents": {k: [names.get(p, p) for p in v] for k, v in opps.items()},
              "swaps": [{"label": s["label"], "a": names.get(s["a"], s["a"]), "b": names.get(s["b"], s["b"])} for s in swaps],
              "cells": []}
    for (skey, label), arms in results.items():
        a, b = arms["a"], arms["b"]
        na, nb = nets_by[(skey, label, "a")], nets_by[(skey, label, "b")]
        diffs = [x - y for x, y in zip(na, nb)]   # common seeds: paired differences
        se = statistics.pstdev(diffs) / math.sqrt(len(diffs))
        report["cells"].append({"star": skey, "swap": label, "delta": a["net"] - b["net"], "se": se,
                                "a": a, "b": b})
    # Interactions: each swap's delta for each star against the average over stars.
    inter = []
    for sw in swaps:
        cells = [c for c in report["cells"] if c["swap"] == sw["label"]]
        mean = statistics.fmean(c["delta"] for c in cells)
        for c in cells:
            inter.append({"swap": sw["label"], "star": c["star"], "delta": round(c["delta"], 2), "se": round(c["se"], 2),
                          "vs_average_star": round(c["delta"] - mean, 2)})
    report["interactions"] = inter
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(report, indent=1))
    print(json.dumps(inter, indent=1))
    print(f"done in {time.time() - t0:.0f}s -> {args.out}")


if __name__ == "__main__":
    main()
