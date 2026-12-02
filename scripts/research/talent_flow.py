#!/usr/bin/env python3
"""TALENT-FLOW-1202: where each team's talent comes from and goes, season by season, in a multi-season save run.

Reads the phase saves an `s2_multiseason.py run` folder writes (season_NN_regular_end.json in April and
season_NN_rollover.json on the next season's first preseason day) and, optionally, a fresh save as the start.

  snapshot  For every save: each player's team, contract state and value (the engine's fitted impact per 100
            possessions from his current ratings, with the analysts' pull switched off so only ratings count). Cached
            as JSON next to the output.
  report    Team talent = the top ten players of each roster, weighted by the minutes a typical NBA rotation gives
            each rank (35, 33, 31, 29, 27, 24, 21, 17, 13, 10 = 240), in points per game against an average player.
            Between consecutive snapshots each team's change is split into channels (development by age, retirement,
            trades, free agency, waivers, draft) by replaying the moves one channel at a time, and every channel's
            pull toward the middle is measured as the slope of its change on the team's starting talent (-0.10 =
            it took a tenth of each point a team stood above average and handed it to teams below).
            Also: players on no roster and in no pool ("limbo"), and good players left unsigned or sent overseas.

  PYTHONPATH=src .venv/bin/python scripts/research/talent_flow.py report RUN_DIR [RUN_DIR ...] \
      [--start RUN_DIR=FRESH_SAVE.json] [--skip BKN] [--out output/talent-flow/report.md]

  run       For the Azure pool: play --seasons seasons with s2_multiseason.py (the game's default engine), make the
            same fresh save as the run's first day, write the report and the small snapshot cache into --out/flow,
            then delete the run's large saves so only summaries come back.

  PYTHONPATH=src .venv/bin/python scripts/research/talent_flow.py run --seed 20261126 --seasons 5 --out output/tf/a
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

os.environ.setdefault("NBA_GM_ANALYST_ANCHOR", "0")   # ratings only: the analysts' pull is a valuation layer

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

TEMPLATE = (35, 33, 31, 29, 27, 24, 21, 17, 13, 10)
PLAYER_RE = re.compile(r"player_[a-z0-9][a-z0-9\-]*")
TRADE_TYPES = {"trade", "draft_night_trade", "sign_and_trade"}
CUT_TYPES = {"roster_cut", "waiver_clearance", "buyout_agreement", "waive", "release"}
DEV_BANDS = (("dev_young", "development, 24 and under", 0, 24.99), ("dev_prime", "development, 25-29", 25, 29.99),
             ("dev_older", "aging, 30 and over", 30, 99))
OUT_CHANNELS = (("out_retired", "retired"), ("out_exit", "left the NBA (overseas, fringe exits)"),
                ("out_trade", "traded away"), ("out_cut", "waived or bought out"),
                ("out_fa", "left in free agency"))
IN_CHANNELS = (("in_draft", "drafted rookies and new players"), ("in_trade", "traded for"),
               ("in_fa", "signed in free agency"), ("in_promo", "two-way or camp player promoted"))
CHANNELS = [(k, label) for k, label, *_ in DEV_BANDS] + list(OUT_CHANNELS) + list(IN_CHANNELS)


# ----------------------------------------------------------------------------------------------- snapshots ----

def take_snapshot(path: Path, canonical: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.impact_value import player_impact
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, load_save, load_history_records
    # Load the way the game does: without the archived history. Archived development records are already in the save's
    # running development totals, so a history-loaded save would count that development twice. Archived transactions
    # are read on their own.
    save = ensure_league_save_defaults(load_save(path), canonical)
    archived_tx = load_history_records(path, save, "transaction_logs") if save.get("history_store") else []
    active = canonical_with_save(canonical, save, include_retired=True)   # departed players keep their value
    abbrev = {t["id"]: t["abbrev"] for t in active["teams"]}
    fa = set(save.get("free_agent_player_ids") or [])
    exits = set(save.get("league_exit_player_ids") or [])
    retired = set(save.get("retired_player_ids") or []) - exits
    rights = {r.get("player_id") for r in save.get("incoming_rookies", [])
              if r.get("rights_status") == "exclusive_unsigned_rights"}
    two_way = {pid: rec.get("team_id") for pid, rec in ((save.get("two_way") or {}).get("contracts") or {}).items()}
    from nba_gm_data.waivers import pending_ids
    pending = set(pending_ids(save)) | {pid for pid, row in ((save.get("two_way") or {}).get("qualifying_offers") or {}).items()
                                        if row.get("status") in {"pending", "tendered"}}
    players = {}
    for p in active["players"]:
        pid = p.get("id")
        if not pid:
            continue
        imp = player_impact(active, p)
        if p.get("team_id"):
            status = "roster"
        elif pid in two_way:
            status = "two_way"
        elif pid in exits:
            status = "exit"
        elif pid in retired:
            status = "retired"
        elif pid in fa:
            status = "fa"
        elif pid in rights:
            status = "rights"
        elif pid in pending:
            status = "pending"
        else:
            status = "limbo"
        team = p.get("team_id") or two_way.get(pid)
        players[pid] = {"name": p.get("name"), "team": abbrev.get(team), "status": status,
                        "impact": round(imp["overall"], 3) if imp else None,
                        "age": float(p.get("display_age", p.get("age")) or 0.0),
                        "draft_year": p.get("draft_year"), "prior_minutes": p.get("prior_minutes"),
                        "minutes_projection": p.get("minutes_projection")}
    tx = []
    for row in [*archived_tx, *(save.get("transaction_logs") or [])]:
        kind = str(row.get("transaction_type") or "")
        ids = sorted(set(PLAYER_RE.findall(json.dumps(row.get("assets") or {}))))
        tx.append({"date": str(row.get("date") or ""), "type": kind, "players": ids,
                   "teams": [abbrev.get(t, t) for t in (row.get("teams") or [])]})
    exits_rows = [{k: r.get(k) for k in ("player_id", "name", "date", "season", "reason", "club", "country")}
                  for r in save.get("league_exit_records") or []]
    return {"file": path.name, "date": save["state"]["current_date"], "phase": save["state"]["phase"],
            "season": save["meta"]["season"], "players": players, "tx": tx, "exits": exits_rows}


def snapshots_for(run: Path, cache: Path, start: Path | None) -> list[dict[str, Any]]:
    from nba_gm_data.app_actions import load_app_canonical
    files = ([start] if start else []) + sorted((run / "phase_saves").glob("season_*_regular_end.json")) \
        + sorted((run / "phase_saves").glob("season_*_rollover.json"))
    canonical = None
    out = []
    cache.mkdir(parents=True, exist_ok=True)
    for f in files:
        target = cache / (("start_" if f == start else "") + f.stem + ".flow.json.gz")
        if target.exists():
            out.append(json.loads(gzip.open(target, "rt").read()))
            continue
        canonical = canonical or load_app_canonical(ROOT)
        print(f"  snapshot {f.name}", flush=True)
        snap = take_snapshot(f, canonical)
        with gzip.open(target, "wt") as fh:
            fh.write(json.dumps(snap))
        out.append(snap)
    return sorted(out, key=lambda s: s["date"])


# -------------------------------------------------------------------------------------------------- talent ----

def strength(impacts: list[float]) -> float:
    top = sorted(impacts, reverse=True)[:len(TEMPLATE)]
    return sum(m * v for m, v in zip(TEMPLATE, top)) / 48.0


def rosters(snap: dict[str, Any]) -> dict[str, list[str]]:
    out = defaultdict(list)
    for pid, p in snap["players"].items():
        if p["status"] == "roster" and p["team"] and p["impact"] is not None:
            out[p["team"]].append(pid)
    return out


def team_strengths(snap: dict[str, Any]) -> dict[str, float]:
    raw = {t: strength([snap["players"][p]["impact"] for p in ids]) for t, ids in rosters(snap).items()}
    mean = statistics.fmean(raw.values())
    return {t: v - mean for t, v in raw.items()}


def slope(xs: list[float], ys: list[float]) -> float:
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    den = sum((x - mx) ** 2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else 0.0


def classify_moves(a: dict[str, Any], b: dict[str, Any], team: str, out_ids: set[str], in_ids: set[str]) \
        -> tuple[dict[str, str], dict[str, str]]:
    window = [t for t in b["tx"] if a["date"] < t["date"] <= b["date"]]
    traded = {p for t in window if t["type"] in TRADE_TYPES and team in t["teams"] for p in t["players"]}
    cut = {p for t in window if t["type"] in CUT_TYPES and team in t["teams"] for p in t["players"]}
    drafted = {p for t in window if t["type"] == "draft_selection" for p in t["players"]}
    on_roster_a = {pid for pid, p in a["players"].items() if p["status"] == "roster"}
    outs = {}
    for pid in out_ids:
        status = (b["players"].get(pid) or {}).get("status", "retired")
        if status == "retired":
            outs[pid] = "out_retired"
        elif status == "exit":
            outs[pid] = "out_exit"
        elif pid in traded:
            outs[pid] = "out_trade"
        elif pid in cut:
            outs[pid] = "out_cut"
        else:
            outs[pid] = "out_fa"
    ins = {}
    for pid in in_ids:
        pa = a["players"].get(pid)
        if pid in traded:
            ins[pid] = "in_trade"
        elif pa is None or pid in drafted or pa["status"] == "rights":
            ins[pid] = "in_draft"
        elif pa["status"] == "two_way" or (pa["status"] == "limbo" and pid not in on_roster_a):
            ins[pid] = "in_promo" if pa["team"] == team else "in_fa"
        else:
            ins[pid] = "in_fa"
    return outs, ins


def transition(a: dict[str, Any], b: dict[str, Any], skip: str) -> dict[str, Any]:
    ra, rb = rosters(a), rosters(b)
    sa, sb = team_strengths(a), team_strengths(b)
    mean_a = statistics.fmean(strength([a["players"][p]["impact"] for p in ids]) for ids in ra.values())
    mean_b = statistics.fmean(strength([b["players"][p]["impact"] for p in ids]) for ids in rb.values())
    teams = sorted(t for t in sa if t != skip and t in sb)
    contrib: dict[str, dict[str, float]] = {}
    counts = defaultdict(int)
    moved_value = defaultdict(list)

    def imp_b(pid: str) -> float:
        pb = b["players"].get(pid)
        return pb["impact"] if pb and pb["impact"] is not None else a["players"][pid]["impact"]

    for team in teams:
        ids_a, ids_b = set(ra[team]), set(rb[team])
        values = {pid: a["players"][pid]["impact"] for pid in ids_a}
        current = set(ids_a)
        steps = {}
        prev = strength([values[p] for p in current])
        for key, _, lo, hi in DEV_BANDS:
            for pid in ids_a:
                if lo <= a["players"][pid]["age"] <= hi:
                    values[pid] = imp_b(pid)
            now = strength([values[p] for p in current])
            steps[key], prev = now - prev, now
        outs, ins = classify_moves(a, b, team, ids_a - ids_b, ids_b - ids_a)
        for key, _ in OUT_CHANNELS:
            current -= {p for p, c in outs.items() if c == key}
            now = strength([values[p] for p in current])
            steps[key], prev = now - prev, now
        for pid, c in outs.items():
            counts[c] += 1
            moved_value[c].append(values[pid])
        for key, _ in IN_CHANNELS:
            for pid in (p for p, c in ins.items() if c == key):
                values[pid] = b["players"][pid]["impact"]
                current.add(pid)
                counts[key] += 1
                moved_value[key].append(values[pid])
            now = strength([values[p] for p in current])
            steps[key], prev = now - prev, now
        assert abs(prev - strength([b["players"][p]["impact"] for p in ids_b])) < 1e-6
        contrib[team] = steps
    xs = [sa[t] for t in teams]
    league_shift = mean_b - mean_a
    out = {"from": a["file"], "to": b["file"], "from_date": a["date"], "to_date": b["date"],
           "sd_from": statistics.pstdev(xs), "sd_to": statistics.pstdev(sb[t] for t in teams),
           "carry": slope(xs, [sb[t] for t in teams]), "league_shift": league_shift, "channels": {}}
    top = sorted(teams, key=lambda t: -sa[t])[:8]
    bottom = sorted(teams, key=lambda t: sa[t])[:8]
    for key, _ in CHANNELS:
        ys = [contrib[t][key] for t in teams]
        out["channels"][key] = {"slope": slope(xs, ys), "mean": statistics.fmean(ys),
                                "top8": statistics.fmean(contrib[t][key] for t in top),
                                "bottom8": statistics.fmean(contrib[t][key] for t in bottom),
                                "count": counts.get(key, 0),
                                "avg_player": statistics.fmean(moved_value[key]) if moved_value.get(key) else None}
    return out


# ---------------------------------------------------------------------------------------------- unsigned ----

def rotation_cutoff(snap: dict[str, Any]) -> float:
    """The game's own line for a rotation-level player: the 300th-best value in the league (30 teams x 10)."""
    values = sorted((p["impact"] for p in snap["players"].values()
                     if p["impact"] is not None and p["status"] in {"roster", "two_way", "fa"}), reverse=True)
    return values[min(299, len(values) - 1)]


def unsigned_report(snap: dict[str, Any]) -> dict[str, Any]:
    cut = rotation_cutoff(snap)
    rank = {pid: i + 1 for i, (pid, _) in enumerate(sorted(
        ((pid, p["impact"]) for pid, p in snap["players"].items()
         if p["impact"] is not None and p["status"] in {"roster", "two_way", "fa"}), key=lambda kv: -kv[1]))}
    fa = [(pid, p) for pid, p in snap["players"].items() if p["status"] == "fa" and p["impact"] is not None]
    good = sorted(((pid, p) for pid, p in fa if p["impact"] >= cut), key=lambda kv: -kv[1]["impact"])
    limbo = [(pid, p) for pid, p in snap["players"].items() if p["status"] == "limbo"]
    season_exits = [r for r in snap["exits"] if str(r.get("season")) == str(snap["season"])
                    or str(r.get("date") or "")[:4] == snap["date"][:4]]
    exit_vals = []
    for r in season_exits:
        p = snap["players"].get(r["player_id"]) or {}
        if p.get("impact") is not None:
            exit_vals.append((p["impact"], r.get("name"), round(p.get("age") or 0), r.get("reason")))
    return {"date": snap["date"], "cutoff": cut, "fa_count": len(fa),
            "good_unsigned": [{"name": p["name"], "age": round(p["age"]), "impact": p["impact"], "rank": rank.get(pid)}
                              for pid, p in good],
            "limbo": [{"name": p["name"], "age": round(p["age"]), "impact": p["impact"], "team": p["team"]}
                      for _, p in limbo],
            "exits_this_year": len(exit_vals),
            "exits_above_cutoff": sorted([e for e in exit_vals if e[0] >= cut], reverse=True)}


# -------------------------------------------------------------------------------------------------- games ----

def season_srs(run: Path, skip: str) -> dict[int, dict[str, float]]:
    sys.path.insert(0, str(ROOT / "scripts" / "research"))
    from s2_margin_shape import team_ratings
    by = defaultdict(list)
    path = run / "games.jsonl.gz"
    if not path.exists():
        return {}
    for line in gzip.open(path, "rt"):
        g = json.loads(line)
        if g.get("kind") != "regular":
            continue
        y, m = int(g["date"][:4]), int(g["date"][5:7])
        by[y if m >= 8 else y - 1].append((g["home"], g["away"], g["home_score"] - g["away_score"]))
    def abbrev(team_id: str) -> str:
        return str(team_id).removeprefix("team_").upper()
    return {season: {abbrev(t): v for t, v in team_ratings(games)[0].items()} for season, games in by.items()}


# ------------------------------------------------------------------------------------------------- report ----

def report(args: argparse.Namespace) -> int:
    starts = dict(s.split("=", 1) for s in args.start or [])
    lines = ["# Talent flow", ""]
    pooled = defaultdict(lambda: defaultdict(list))
    summary_rows = []
    for run_name in args.runs:
        run = Path(run_name)
        start = Path(starts[run_name]) if run_name in starts else None
        snaps = snapshots_for(run, Path(args.cache) / run.name, start)
        srs = season_srs(run, args.skip)
        lines += [f"## {run.name}", "", "| Snapshot | Date | Talent spread | Games spread (that season) | "
                  "Talent vs games (corr) | Limbo | Good players unsigned | Left the NBA this year (rotation-level) |",
                  "|---|---|---:|---:|---:|---:|---:|---:|"]
        for snap in snaps:
            st = team_strengths(snap)
            teams = [t for t in st if t != args.skip]
            year = int(snap["date"][:4]) - (0 if int(snap["date"][5:7]) >= 8 else 1)
            games = srs.get(year) or {}
            common = [t for t in teams if t in games]
            corr = statistics.correlation([st[t] for t in common], [games[t] for t in common]) if len(common) > 5 \
                and snap["phase"] not in {"preseason"} else float("nan")
            gsd = statistics.pstdev(games[t] for t in common) if common else float("nan")
            u = unsigned_report(snap)
            lines.append(f"| {snap['file'].replace('.json', '')} | {snap['date']} | {statistics.pstdev(st[t] for t in teams):.2f}"
                         f" | {gsd:.2f} | {corr:.2f} | {len(u['limbo'])} | {len(u['good_unsigned'])} |"
                         f" {u['exits_this_year']} ({len(u['exits_above_cutoff'])}) |")
            summary_rows.append((run.name, snap, u))
        lines.append("")
        lines += ["| From -> to | Spread | Carry-over | League shift | " + " | ".join(label for _, label in CHANNELS) + " |",
                  "|---|---|---:|---:|" + "---:|" * len(CHANNELS)]
        for a, b in zip(snaps, snaps[1:]):
            tr = transition(a, b, args.skip)
            kind = "summer" if b["phase"] == "preseason" else "season"
            for key, _ in CHANNELS:
                pooled[kind][key].append(tr["channels"][key])
            pooled[kind]["_"].append(tr)
            lines.append(f"| {a['date']} -> {b['date']} ({kind}) | {tr['sd_from']:.2f} -> {tr['sd_to']:.2f} | "
                         f"{tr['carry']:.2f} | {tr['league_shift']:+.2f} | "
                         + " | ".join(f"{tr['channels'][k]['slope']:+.3f}" for k, _ in CHANNELS) + " |")
        lines.append("")
    lines += ["## Pooled over runs: pull toward the middle by channel", "",
              "Slope = change from that channel per point of starting talent above average (negative pulls teams "
              "together). Top 8 / bottom 8 = average change for the eight best and eight worst teams at the start.",
              "", "| Channel | Kind | Slope | Top 8 | Bottom 8 | Moves per transition | Average value moved |",
              "|---|---|---:|---:|---:|---:|---:|"]
    for kind in ("season", "summer"):
        for key, label in CHANNELS:
            rows = pooled[kind][key]
            if not rows:
                continue
            avg = [r["avg_player"] for r in rows if r["avg_player"] is not None]
            lines.append(f"| {label} | {kind} | {statistics.fmean(r['slope'] for r in rows):+.3f} | "
                         f"{statistics.fmean(r['top8'] for r in rows):+.2f} | {statistics.fmean(r['bottom8'] for r in rows):+.2f} | "
                         f"{statistics.fmean(r['count'] for r in rows):.1f} | "
                         f"{(statistics.fmean(avg) if avg else float('nan')):+.2f} |")
        trs = pooled[kind]["_"]
        if trs:
            lines.append(f"| **all channels** | {kind} | {statistics.fmean(t['carry'] - 1 for t in trs):+.3f} | | | | |")
    lines += ["", "## Good players unsigned and limbo, by snapshot", ""]
    for run_name, snap, u in summary_rows:
        if u["good_unsigned"] or u["limbo"] or u["exits_above_cutoff"]:
            lines.append(f"- {run_name} {snap['date']} (rotation line {u['cutoff']:+.2f}): unsigned "
                         + (", ".join(f"{g['name']} ({g['age']}, {g['impact']:+.2f}, #{g['rank']})" for g in u["good_unsigned"]) or "none")
                         + "; limbo " + (", ".join(f"{g['name']} ({g['team']})" for g in u["limbo"]) or "none")
                         + "; left the NBA above the line "
                         + (", ".join(f"{e[1]} ({e[2]}, {e[0]:+.2f}, {e[3]})" for e in u["exits_above_cutoff"]) or "none"))
    text = "\n".join(lines) + "\n"
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(text)
    print(text)
    return 0


def run(args: argparse.Namespace) -> int:
    import shutil
    import subprocess
    out = Path(args.out)
    run_dir = out / "run"
    subprocess.run([sys.executable, str(ROOT / "scripts" / "s2_multiseason.py"), "run", "--engine", "default",
                    "--seasons", str(args.seasons), "--seed", str(args.seed), "--team", args.team,
                    "--out", str(run_dir)], check=True, env={**os.environ, "PYTHONPATH": str(ROOT / "src")})
    from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
    start_dir = out / "start"
    created = dispatch_app_action("create_save", {"team": args.team, "seed": args.seed, "save_name": "start"},
                                  root=ROOT, save_dir=start_dir, canonical=load_app_canonical(ROOT))
    flow = out / "flow"
    code = report(argparse.Namespace(runs=[str(run_dir)], start=[f"{run_dir}={created['save_path']}"],
                                     skip=args.team, cache=str(flow / "cache"), out=str(flow / "report.md")))
    pay = subprocess.run([sys.executable, str(ROOT / "scripts" / "research" / "talent_pay.py"), str(run_dir),
                          "--cache", str(flow / "cache"), "--skip", args.team], capture_output=True, text=True,
                         env={**os.environ, "PYTHONPATH": str(ROOT / "src")})
    (flow / "pay.md").write_text(pay.stdout + pay.stderr)
    for name in ("soak_audit.md", "soak_audit.json", "run_meta.json"):
        if (run_dir / name).exists():
            shutil.copy(run_dir / name, flow / name)
    shutil.copy(run_dir / "games.jsonl.gz", flow / "games.jsonl.gz")
    if not args.keep_saves:
        shutil.rmtree(run_dir / "phase_saves", ignore_errors=True)
        shutil.rmtree(run_dir / "saves", ignore_errors=True)
        shutil.rmtree(start_dir, ignore_errors=True)
    return code


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("report")
    p.add_argument("runs", nargs="+")
    p.add_argument("--start", action="append", help="RUN_DIR=fresh_save.json: the run's first day as a snapshot")
    p.add_argument("--skip", default="BKN", help="the user team (left out of the team numbers)")
    p.add_argument("--cache", default=str(ROOT / "output" / "talent-flow" / "cache"))
    p.add_argument("--out", default=str(ROOT / "output" / "talent-flow" / "report.md"))
    r = sub.add_parser("run")
    r.add_argument("--seed", type=int, required=True)
    r.add_argument("--seasons", type=int, default=5)
    r.add_argument("--team", default="BKN")
    r.add_argument("--out", required=True)
    r.add_argument("--keep-saves", action="store_true")
    args = parser.parse_args()
    return run(args) if args.cmd == "run" else report(args)


if __name__ == "__main__":
    raise SystemExit(main())
