#!/usr/bin/env python3
"""OWNER-FOLLOWUPS: general-manager turnover in a real multi-season Stage 2 league, against real NBA history.

Run: hands-off seasons of Stage 2 (``s2_multiseason.py``'s driver; the coach decides minutes, no per-phase copies),
with the user's own owner switched off so the hands-off user is never fired: only the 29 AI general managers are
measured. Writes ``gm_summary.json`` in ``--out`` after every season and at the end.

Analyze: read one or more finished runs and print changes per season, the in-season share and month, and the spread
of tenures at exit, next to the real figures (scripts/probe_gm_turnover.py reads the research file).

  PYTHONPATH=src .venv/bin/python scripts/probe_gm_seasons.py run --out output/gm-seasons/s1 --seasons 8 --seed 11
  PYTHONPATH=src .venv/bin/python scripts/probe_gm_seasons.py analyze output/gm-seasons/s*
"""
from __future__ import annotations

import argparse
import gc
import json
import statistics
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))


def summary(save: dict[str, Any]) -> dict[str, Any]:
    """Every finished job of an AI general manager (from, to, how, when) and every change with its date."""
    value = save.get("general_managers") or {}
    jobs = []
    for person in (value.get("people") or {}).values():
        if person.get("origin") == "user":
            continue
        for job in person.get("jobs") or []:
            jobs.append({"person": person.get("name"), "origin": person.get("origin"), "team_id": job.get("team_id"),
                         "from": job.get("from"), "to": job.get("to"), "how": job.get("how"),
                         "status": person.get("status")})
    return {"season": (save.get("meta") or {}).get("season"), "date": (save.get("state") or {}).get("current_date"),
            "changes": value.get("changes") or [], "jobs": jobs, "start_season": 2026}


def run(args: argparse.Namespace) -> int:
    import s2_multiseason as s2
    import ten_season_soak as soak
    from nba_gm_data.save import load_save, write_save

    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    original = soak.SoakRunner.action
    seen = {"switched": False, "season": None}

    def action(self: Any, name: str, **payload: Any) -> dict[str, Any]:
        if name == "set_rotation_minutes":
            return {"status": "skipped", "reason": "the coach decides minutes in this run"}
        result = original(self, name, **payload)
        path = self.payload.get("save_path")
        if path and (name == "set_starting_five" or name.startswith(("advance_", "draft_"))):
            save = load_save(path)
            if not seen["switched"]:
                save.setdefault("game_settings", {})["owner_job"] = False   # measure the AI general managers only
                write_save(path, save)
                seen["switched"] = True
            season = (save.get("meta") or {}).get("season")
            if season != seen["season"]:
                seen["season"] = season
                (out / "gm_summary.json").write_text(json.dumps(summary(save), indent=1) + "\n")
                gc.collect()
        return result

    soak.SoakRunner.action = action
    gc.disable()
    code = s2.run(argparse.Namespace(engine="stage2", seasons=args.seasons, seed=args.seed, team=args.team,
                                     checkpoint_days=31, out=str(out)))
    saves = sorted(out.rglob("*.json"), key=lambda p: p.stat().st_mtime)
    for path in reversed(saves):
        try:
            save = load_save(path)
        except Exception:  # noqa: BLE001
            continue
        if save.get("general_managers"):
            (out / "gm_summary.json").write_text(json.dumps(summary(save), indent=1) + "\n")
            break
    return code


def analyze(paths: list[str]) -> int:
    from probe_gm_turnover import buckets, describe, real

    per_season, in_season, exits, months, hows = [], [], [], {}, {}
    league_seasons = 0
    for folder in paths:
        path = Path(folder) / "gm_summary.json"
        if not path.exists():
            print(f"(no summary in {folder})")
            continue
        data = json.loads(path.read_text())
        last = int(str(data["season"])[:4])
        # Seasons whose summer review has happened: the last one counts only if the run reached the summer.
        done = last - 2026 + (1 if str(data.get("date") or "")[5:7] in {"06", "07", "08", "09"} else 0)
        counts = {y: [0, 0] for y in range(2026, 2026 + done)}
        for change in data["changes"]:
            year = int(change["season"])
            if year in counts:
                counts[year][1 if change.get("midseason") else 0] += 1
                if change.get("midseason"):
                    months[str(change.get("date"))[5:7]] = months.get(str(change.get("date"))[5:7], 0) + 1
                hows[change.get("how")] = hows.get(change.get("how"), 0) + 1
        for summer, mid in counts.values():
            per_season.append(round((summer + mid) * 30 / 29, 2))       # 29 AI teams measured, scaled to 30
            in_season.append(round(mid * 30 / 29, 2))
        league_seasons += len(counts)
        for job in data["jobs"]:
            if job.get("to") is not None and job.get("from") is not None:
                exits.append(int(job["to"]) - int(job["from"]) + 1)
        print(f"{folder}: {done} seasons, {sum(sum(v) for v in counts.values())} changes "
              f"({sum(v[1] for v in counts.values())} in season)")
    if not per_season:
        return 1
    print(f"\n{league_seasons} league-seasons; changes per season and in-season counts scaled from 29 AI teams to 30")
    describe("sim (Stage 2 league)", per_season, in_season, exits)
    print(f"  in-season firings by month: {dict(sorted(months.items()))}; how: {hows}")
    real()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--out", required=True)
    r.add_argument("--seed", type=int, default=20261201)
    r.add_argument("--team", default="BKN")
    r.add_argument("--seasons", type=int, default=8)
    a = sub.add_parser("analyze")
    a.add_argument("paths", nargs="+")
    args = parser.parse_args()
    return run(args) if args.cmd == "run" else analyze(args.paths)


if __name__ == "__main__":
    raise SystemExit(main())
