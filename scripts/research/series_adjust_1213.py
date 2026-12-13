"""FIT-1213 item 4: a playoff coach trapping a hot ball handler (series_adjust.py). Two questions:

1. What does the adjustment do, and what does it cost? Real 2025-26 rotations (LAL with Doncic against OKC), the in-game
   coach on, the playoff game (stage2.playoffs), common seeds; OKC's defense leans its coverage on Doncic from drop to
   trap by 0, 0.6 or 1.2 (the cap). Per game: traps he met, his points, scoring attempts, points per attempt and
   turnovers; the Lakers' other players' points and rim attempts (the roll and the four-on-three are where the cost
   shows); both scores.
2. Does it fire on noise? Many seven-game series between the same teams with the adjustment logic live for both
   coaches, where each handler's baseline is his own average in this matchup (so no one is truly beating his level):
   how often an adjustment starts, in which game, and how big.

Usage: PYTHONPATH=src python scripts/research/series_adjust_1213.py --games 600 --series 300
"""
from __future__ import annotations

import argparse
import json
import random
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "research"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=600)
    ap.add_argument("--series", type=int, default=300)
    ap.add_argument("--team", default="lal")
    ap.add_argument("--opp", default="okc")
    ap.add_argument("--target", default="player_lal-luka-doncic")
    ap.add_argument("--out", default="output/fit-1213/series_adjust.json")
    ap.add_argument("--skip-effect", action="store_true")
    ap.add_argument("--z-on", type=float, default=None)
    ap.add_argument("--min-games", type=int, default=None)
    ap.add_argument("--top", type=int, default=0, help="only each team's top N handlers by usage (0 = every handler)")
    args = ap.parse_args()

    import fit_pair_minutes_1213 as H
    import nba_gm_data.stage2.game as G
    from nba_gm_data import pair_fit as PF
    from nba_gm_data import series_adjust as SA
    from nba_gm_data.stage2.cards import build_card, means_for
    from nba_gm_data.stage2.engine import build_coach, league_constants
    from nba_gm_data.stage2.game_contexts import league_flat_inputs
    from nba_gm_data.stage2.playoffs import playoff_loop

    flats, means, league = league_flat_inputs(ROOT), means_for(ROOT), league_constants(ROOT)
    targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    me = H.rotation(args.team, targets, flats, means, build_card)
    op = H.rotation(args.opp, targets, flats, means, build_card)
    loop = playoff_loop()
    ladder = PF._ladder(ROOT)
    handlers = {pid for pid, c, _ in me + op if PF._pct(ladder, "handle", PF._traits(c)["handle"]) >= SA.HANDLE_PCT}
    if args.top:
        keep = set()
        for rot in (me, op):
            ranked = sorted((-c.usage, pid) for pid, c, _ in rot if pid in handlers)
            keep |= {pid for _, pid in ranked[:args.top]}
        handlers = keep
    if args.z_on is not None:
        SA.Z_ON = args.z_on
    if args.min_games is not None:
        SA.MIN_GAMES = args.min_games
    t_index = [pid for pid, _, _ in me].index(args.target)

    def game(seed, me_lean=None, op_lean=None):
        """me_lean / op_lean: {pool index of the OTHER team's player: lean} for that team's defense."""
        home, hi = H.team_state(me, league, args.team)
        away, ai = H.team_state(op, league, args.opp)
        home.coach = build_coach(home, hi, random.Random(f"{seed}:c:me"))
        away.coach = build_coach(away, ai, random.Random(f"{seed}:c:op"))
        if me_lean:
            home.trap_on = dict(me_lean)
        if op_lean:
            away.trap_on = dict(op_lean)
        g = G.Game(home, away, random.Random(f"{seed}:g"), loop=loop)
        g.play()
        return g, home, away

    S = {k: getattr(G, k) for k in dir(G) if k.startswith("S_")}

    def line(team, i):
        st = team.stats[i]
        return st[S["S_PTS"]], st[S["S_FGA"]], st[S["S_FTA"]], st[S["S_TOV"]], st[S["S_AST"]]

    # ---- 1. effect and cost
    effect = {}
    for lean in () if args.skip_effect else (0.0, 0.6, 1.2, 2.0):
        rows = []
        for n in range(args.games):
            g, home, away = game(f"fx{n}", op_lean={t_index: lean} if lean else None)
            pts, fga, fta, tov, ast = line(home, t_index)
            others = sum(home.stats[i][S["S_PTS"]] for i in range(len(me)) if i != t_index)
            rows.append({"traps": home.traps[t_index], "pts": pts, "att": fga + .44 * fta, "tov": tov, "ast": ast,
                         "others": others, "rim_att": home.zones[0], "me": home.points, "op": away.points,
                         "min": home.secs[t_index] / 60.0})
        avg = lambda k: statistics.fmean(r[k] for r in rows)   # noqa: E731
        nets = [r["me"] - r["op"] for r in rows]
        effect[str(lean)] = {
            "traps": round(avg("traps"), 2), "points": round(avg("pts"), 2), "attempts": round(avg("att"), 2),
            "points_per_attempt": round(sum(r["pts"] for r in rows) / sum(r["att"] for r in rows), 3),
            "turnovers": round(avg("tov"), 2), "assists": round(avg("ast"), 2), "minutes": round(avg("min"), 1),
            "others_points": round(avg("others"), 2), "team_rim_attempts": round(avg("rim_att"), 2),
            "team_points": round(avg("me"), 2), "opp_points": round(avg("op"), 2),
            "margin": round(statistics.fmean(nets), 2), "margin_se": round(statistics.pstdev(nets) / len(nets) ** .5, 2)}
        print(f"lean {lean}: {effect[str(lean)]}", flush=True)

    # ---- 2. noise: series with the logic live, each handler's baseline his own average in this matchup
    base_rows: dict[str, list[float]] = {}
    for n in range(min(args.games, 300)):
        g, home, away = game(f"bl{n}")
        for team, rot in ((home, me), (away, op)):
            for i, (pid, _, _) in enumerate(rot):
                pts, fga, fta, _, _ = line(team, i)
                b = base_rows.setdefault(pid, [0.0, 0.0, 0.0])
                b[0] += pts; b[1] += fga; b[2] += fta
    stats = {pid: {"points": v[0], "fga": v[1], "fta": v[2]} for pid, v in base_rows.items()}
    SA._handlers = lambda root, active, ids: {pid for pid in ids if pid in handlers}   # harness: no save roster
    SA.PRIOR_ATTEMPTS = 0.0          # the baseline here is exact (his own average in this matchup)
    started, starts_at, leans, targets_hit = 0, [], [], {}
    me_ids, op_ids = [pid for pid, _, _ in me], [pid for pid, _, _ in op]
    for n in range(args.series):
        save = {"meta": {"season": "x"}, "player_season_stats": stats}
        fired = False
        for gno in range(1, 8):
            ctx = SA.context_for(save, f"s{n}:g{gno}")
            me_lean = {op_ids.index(r["target"]): r["bias"] for t, r in ctx.items() if t == args.team and r["target"] in op_ids}
            op_lean = {me_ids.index(r["target"]): r["bias"] for t, r in ctx.items() if t == args.opp and r["target"] in me_ids}
            g, home, away = game(f"se{n}:{gno}", me_lean=me_lean, op_lean=op_lean)
            lines = []
            for team, rot, tid in ((home, me, args.team), (away, op, args.opp)):
                for i, (pid, _, _) in enumerate(rot):
                    pts, fga, fta, _, _ = line(team, i)
                    lines.append({"player_id": pid, "team_id": tid, "minutes": team.secs[i] / 60.0, "points": pts,
                                  "fga": fga, "fta": fta})
            SA.record(save, f"s{n}:g{gno}", {"home_team_id": args.team, "away_team_id": args.opp, "player_lines": lines},
                      None, {})
            for t, r in (save[SA.MEMORY_KEY][f"x|s{n}"]["active"]).items():
                if r["since"] == gno + 1:
                    starts_at.append(gno + 1)
                    leans.append(r["bias"])
                    targets_hit[r["target"]] = targets_hit.get(r["target"], 0) + 1
                    fired = True
        started += fired
    noise = {"series": args.series, "series_with_an_adjustment": started,
             "share": round(started / max(1, args.series), 3),
             "adjustments": len(starts_at), "first_game_affected": {str(k): starts_at.count(k) for k in sorted(set(starts_at))},
             "mean_lean": round(statistics.fmean(leans), 2) if leans else None, "targets": targets_hit,
             "handlers": sorted(handlers)}
    print("noise:", noise, flush=True)
    out = ROOT / args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"effect": effect, "noise": noise, "team": args.team, "opp": args.opp,
                               "target": args.target}, indent=1) + "\n")
    print("wrote", out)


if __name__ == "__main__":
    main()
