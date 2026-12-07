#!/usr/bin/env python3
"""R5-RANKINGS: the opening power rankings against real 2026-27 forecasts and what Stage 2 plays.

For one opening-night save: every estimate of team strength the game has, per team, and (--games N) the season's own
schedule played N times by the save's engine with the rosters held still. Players expected to miss more than half the
season stay out; everyone else is healthy (a season's average, without random injuries).

  PYTHONPATH=src python scripts/research/opening_rankings.py output/rk/bos.json --games 4 --out output/rk/before.json
"""
from __future__ import annotations

import argparse
import json
import statistics as st
import sys
import time
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

# Preseason win totals: Hoops Rumors recap (Oct 21 2026), BetMGM (Oct 19), TeamRankings projection (Oct 19).
WINS = {
    "NYK": (52.5, 52.5, 51.1), "BOS": (51.5, 51.5, 50.6), "PHI": (50.5, 49.5, 49.9), "TOR": (46.5, 46.5, 46.4),
    "BKN": (24.5, 24.5, 24.7), "DET": (49.5, 49.5, 47.5), "CLE": (48.5, 48.5, 47.4), "IND": (44.5, 44.5, 44.5),
    "CHI": (29.5, 29.5, 29.5), "MIL": (25.5, 25.5, 25.9), "MIA": (46.5, 46.5, 45.7), "ORL": (44.5, 43.5, 43.5),
    "ATL": (44.5, 43.5, 44.1), "CHA": (38.5, 38.5, 38.0), "WAS": (34.5, 34.5, 34.4), "OKC": (62.5, 62.5, 61.4),
    "DEN": (49.5, 49.5, 47.9), "MIN": (48.5, 48.5, 47.4), "POR": (41.5, 41.5, 41.2), "UTA": (38.5, 37.5, 38.0),
    "LAL": (46.5, 46.5, 45.1), "PHX": (40.5, 40.5, 39.2), "GSW": (39.5, 36.5, 37.3), "LAC": (30.5, 28.5, 28.1),
    "SAC": (20.5, 21.5, 21.3), "SAS": (60.5, 59.5, 59.7), "HOU": (48.5, 48.5, 48.0), "DAL": (34.5, 34.5, 33.4),
    "MEM": (29.5, 29.5, 30.1), "NOP": (28.5, 28.5, 28.8)}
# Opening-week rankings: NBA.com (Oct 19 2026), NBC Sports (Oct 19), The Big Lead (Oct 20).
RANKS = (
    "SAS OKC NYK PHI BOS HOU CLE TOR DEN DET MIN LAL MIA IND ORL ATL PHX UTA POR DAL WAS CHA MEM GSW LAC NOP CHI BKN MIL SAC",
    "NYK SAS OKC PHI CLE DET HOU LAL IND BOS MIN DEN MIA TOR ATL ORL DAL UTA PHX WAS POR CHI LAC GSW MEM CHA NOP BKN SAC MIL",
    "NYK SAS OKC PHI DEN MIN BOS CLE LAL DET MIA HOU TOR POR GSW IND ATL NOP WAS ORL UTA PHX CHI CHA DAL BKN MIL SAC LAC MEM")
BOX = ("points", "assists", "rebounds", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "turnovers", "steals", "blocks")


def corr(a: list[float], b: list[float]) -> float:
    ma, mb = st.mean(a), st.mean(b)
    return (sum((x - ma) * (y - mb) for x, y in zip(a, b))
            / (sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b)) ** .5)


def ranked(values: dict[str, float]) -> dict[str, int]:
    return {t: i for i, t in enumerate(sorted(values, key=lambda t: -values[t]), 1)}


def season_health(save: dict) -> list[dict]:
    """The save's injuries, keeping only players expected to miss more than half of the season."""
    from nba_gm_data.team_strength import season_share
    today = date.fromisoformat(str(save["state"]["current_date"])[:10])
    return [row for row in save.get("health_states") or [] if season_share(row, today) < 0.5]


def play(base: dict, save: dict, runs: int, seed: int) -> tuple[dict, dict, dict, dict]:
    from nba_gm_data.save import (build_sim_indices, canonical_with_save, load_sim_context, play_save_game,
                                  save_coach_ratings, save_rotation_depths, saved_starting_lineups, schedule_for_save)
    league = canonical_with_save(base, save)
    context = load_sim_context(ROOT, league, indices=False)
    context["schedule"] = schedule_for_save(ROOT, save)
    context["indices"] = build_sim_indices(context)
    context["indices"]["coach_by_team"] = save_coach_ratings(league, save)
    context["indices"]["rotation_depth_by_team"] = save_rotation_depths(league, save)
    context["starting_lineups"] = saved_starting_lineups(save)
    games = [g for g in context["schedule"] if str(g.get("gameDate") or "") >= "2026-10-20"]
    wins, margin, played = defaultdict(float), defaultdict(float), defaultdict(int)
    scored: dict = defaultdict(lambda: [0.0, 0.0, 0.0])   # points, opponents' points, possessions
    box: dict = defaultdict(lambda: defaultdict(float))
    started = time.monotonic()
    for run in range(runs):
        for game in games:
            try:
                r = play_save_game(context, str(game.get("externalGameId")), seed + run, save)
            except (KeyError, ValueError) as exc:
                if not run:
                    print("skipped", game.get("externalGameId"), repr(exc)[:80])
                continue
            d = float(r["home_score"]) - float(r["away_score"])
            for team, mine, theirs in ((r["home_team_id"], "home_score", "away_score"),
                                       (r["away_team_id"], "away_score", "home_score")):
                for i, value in enumerate((r[mine], r[theirs], r["possessions"])):
                    scored[team][i] += float(value)
            for team, edge in ((r["home_team_id"], d), (r["away_team_id"], -d)):
                wins[team] += edge > 0
                margin[team] += edge
                played[team] += 1
            for line in r["player_lines"]:
                for key in ("minutes", *BOX):
                    box[line["player_id"]][key] += float(line.get(key) or 0) / runs
        print(f"run {run}: {time.monotonic() - started:.0f}s", flush=True)
    return ({t: 82 * wins[t] / played[t] for t in played}, {t: margin[t] / played[t] for t in played}, box,
            {t: (100 * v[0] / v[2], 100 * v[1] / v[2]) for t, v in scored.items()})


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("save")
    ap.add_argument("--games", type=int, default=0, help="times to play the season's schedule")
    ap.add_argument("--seed", type=int, default=7001)
    ap.add_argument("--out")
    args = ap.parse_args()
    from nba_gm_data import transactions as tx
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.four_factor_projection import project_league_four_factors
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, team_identity_report
    from nba_gm_data.season_slides import build_preseason_outlook
    base = load_app_canonical(ROOT)
    save = ensure_league_save_defaults(json.loads(Path(args.save).read_text()), base)
    league = canonical_with_save(base, save)
    ab = {t["id"]: t["abbrev"] for t in league["teams"]}
    cols: dict[str, dict[str, float]] = {}
    slide = next(s for s in build_preseason_outlook(base, save)["slides"] if s["key"] == "power")
    cols["screen"] = {r["team"]["abbrev"]: -float(r["rank"]) for r in slide["rows"]}
    shown = team_identity_report(league, save)
    cols["off"] = {ab[t]: row["metrics"]["offense"] for t, row in shown.items()}
    cols["def"] = {ab[t]: row["metrics"]["defense"] for t, row in shown.items()}
    states = tx.with_transaction_context(league)["team_strategic_states"]
    cols["ai"] = {ab[s["team_id"]]: float(s["contention_ceiling"]) for s in states}
    season_save = {**save, "health_states": season_health(save)}
    nets = project_league_four_factors(canonical_with_save(base, season_save), season_save)
    cols["net"] = {ab[t]: r["net_rating"] for t, r in nets.items()}
    cols["real"] = {t: st.mean(v) for t, v in WINS.items()}
    ranks = [{t: i for i, t in enumerate(s.split(), 1)} for s in RANKS]
    cols["press"] = {t: -st.mean(r[t] for r in ranks) for t in WINS}
    players: dict = {}
    if args.games:
        wins, margin, players, per100 = play(base, season_save, args.games, args.seed)
        cols["simwins"] = {ab[t]: v for t, v in wins.items()}
        cols["margin"] = {ab[t]: v for t, v in margin.items()}
        cols["ortg"] = {ab[t]: v[0] for t, v in per100.items()}
        cols["drtg"] = {ab[t]: -v[1] for t, v in per100.items()}
    rank = {k: ranked(v) for k, v in cols.items()}
    keys = list(cols)
    print("team " + " ".join(f"{k:>13s}" for k in keys))
    for t in sorted(WINS, key=lambda t: rank["real"][t]):
        print(f"{t:4s} " + " ".join(f"{cols[k][t]:8.1f} #{rank[k][t]:<3d}" for k in keys))
    print("\ncorrelations")
    for a in keys:
        print(f"{a:8s}" + " ".join(f"{b}={corr([cols[a][t] for t in WINS], [cols[b][t] for t in WINS]):.2f}"
                                   for b in keys if b != a))
    if args.out:
        names = {p["id"]: (p["name"], ab.get(p.get("team_id"))) for p in league["players"]}
        Path(args.out).write_text(json.dumps({"cols": cols, "players": {
            p: {"name": names.get(p, ("?", "?"))[0], "team": names.get(p, ("?", "?"))[1], **row}
            for p, row in players.items()}}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
