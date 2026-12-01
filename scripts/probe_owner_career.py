#!/usr/bin/env python3
"""OWNER-JOB-REPUTATION: a hands-off career with the owner switched on (Stage 2), end to end.

Plays a fresh Stage 2 save season by season with the hands-off driver (scripts/overnight_market_health.select_action)
and records what the owner-and-job system did:

- each season's plan (offered, chosen), the meter month by month, stage changes, an ultimatum, a firing;
- between jobs: the offers, accepting the first one (hands-off), then the new team;
- every general-manager change in the league, Executives of the Year, hot seats;
- the time each sim step took (speed budget: a month in about 10-20 s).

With --pressure the user starts on thin ice (meter 36, first season not protected) and picks the hardest plan each
season, so a short run reaches an ultimatum and a firing.

  PYTHONPATH=src .venv/bin/python scripts/probe_owner_career.py --seasons 2 --team WAS --pressure --out output/owner-proof/career
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "src"))


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--seasons", type=int, default=2)
    p.add_argument("--seed", type=int, default=20261202)
    p.add_argument("--team", default="WAS")
    p.add_argument("--pressure", action="store_true")
    p.add_argument("--out", required=True)
    args = p.parse_args()
    os.environ["NBA_GM_SAVE_ENGINE"] = "stage2"
    os.environ.setdefault("NBA_GM_HEADLESS", "1")
    import ten_season_soak as soak
    from overnight_market_health import marker, select_action
    from nba_gm_data import save as save_module
    from nba_gm_data.app_actions import invalidate_read_cache
    from nba_gm_data.job_market import answer_offer, out_of_work, skip_step
    from nba_gm_data.owner import PLAN_TARGETS, choose_plan, job, meter
    from nba_gm_data.save import write_save

    save_module.lottery_seed = lambda seed=None: int(seed) if seed is not None else 20270622
    soak.markdown_report = lambda payload: "(see owner-career results.json)\n"
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    runner = soak.SoakRunner(argparse.Namespace(root=str(ROOT), output_dir=str(out), seed=args.seed, team=args.team,
                                                save_name="owner_career", checkpoint_days=31, resume=False,
                                                seasons=args.seasons))
    results: dict[str, Any] = {"seed": args.seed, "team": args.team, "pressure": args.pressure, "steps": [],
                               "meter": [], "jobs": [], "plans": [], "crash": None}
    started = time.monotonic()

    def path() -> str:
        return runner.payload["save_path"]

    def write(save: dict[str, Any]) -> None:
        write_save(path(), save)
        invalidate_read_cache(Path(path()))

    def checkpoint() -> None:
        save = runner.load()
        value = save.get("general_managers") or {}
        results["runtime_seconds"] = round(time.monotonic() - started, 1)
        results["gm_changes"] = value.get("changes") or []
        results["executives_of_the_year"] = value.get("executive_of_the_year") or []
        results["hot_seats_now"] = value.get("hot_seats") or {}
        state = save.get("owner_job") or {}
        results["owner_events"] = state.get("events") or []
        results["stage_history"] = state.get("stage_history") or []
        results["out_of_work_now"] = (save.get("meta") or {}).get("out_of_work")
        results["job_history"] = (save.get("meta") or {}).get("job_history") or []
        (out / "results.json").write_text(json.dumps(results, indent=1, default=str) + "\n")

    try:
        runner.create()
        save = runner.load()
        if args.pressure:
            team_id = save["meta"]["user_team_id"]
            save.setdefault("owner_confidence", {})[team_id] = 36.0
            job(save)["protected_until"] = "2025-26"
            write(save)
        end = f"{2026 + args.seasons + 1}-07-15"
        last_month = ""
        for _ in range(900):
            save = runner.load()
            today = save["state"]["current_date"]
            if today >= end:
                break
            gone = out_of_work(save)
            if gone:
                live = [o for o in gone.get("offers") or [] if o.get("status") == "open"]
                if live:
                    result = answer_offer(runner.canonical, save, live[0]["team_id"], True)
                    write(save)
                    results["jobs"].append({"date": today, "accepted": live[0]["team_id"], "offer": live[0],
                                            "result": result.get("status")})
                    continue
                action, payload = skip_step(save)
            else:
                runner.resolve_user_staff_retention()
                runner.resolve_user_roster_cutdown()
                save = runner.load()
                season = str(save["meta"]["season"])
                plan = (job(save)["plans"] or {}).get(season)
                if plan and plan.get("chosen_by") == "default" and args.pressure:
                    hardest = plan["options"][0]["id"]
                    choose_plan(save, hardest)
                    write(save)
                    results["plans"].append({"season": season, "team": save["meta"]["user_team_id"], "chosen": hardest,
                                             "options": [o["id"] for o in plan["options"]],
                                             "expected": plan["expected_wins"], "money": plan.get("money_line"),
                                             "ask": plan.get("ask")})
                    save = runner.load()
                action, payload = select_action(save, end)
                if "team" in payload:
                    payload["team"] = save["meta"].get("user_team_abbrev")
            before = runner.load()
            t0 = time.monotonic()
            runner.action(action, save_path=path(), **{**payload, "seed": args.seed})
            seconds = round(time.monotonic() - t0, 1)
            after = runner.load()
            results["steps"].append({"phase": before["state"]["phase"], "action": action, "from": today,
                                     "to": after["state"]["current_date"], "seconds": seconds,
                                     "out_of_work": bool(out_of_work(before))})
            print(f"{before['state']['phase']:15s} {action:22s} {today} -> {after['state']['current_date']} {seconds:6.1f}s"
                  f"{'  (between jobs)' if out_of_work(before) else ''}", flush=True)
            if after["state"]["current_date"][:7] != last_month:
                last_month = after["state"]["current_date"][:7]
                state = after.get("owner_job") or {}
                results["meter"].append({"date": after["state"]["current_date"], "team": after["meta"].get("user_team_id"),
                                         "meter": meter(after), "stage": state.get("stage"),
                                         "out_of_work": bool(out_of_work(after))})
            if marker(before) == marker(after):
                raise RuntimeError(f"No progress: {action} {payload} at {before['state']}")
            checkpoint()
    except Exception as exc:  # noqa: BLE001
        results["crash"] = {"error": repr(exc), "traceback": traceback.format_exc()[-4000:]}
        print(traceback.format_exc(), flush=True)
    checkpoint()
    months = [s for s in results["steps"] if s["phase"] == "regular_season" and s["action"] == "advance_save"]
    print(json.dumps({"regular_season_steps": len(months),
                      "median_step_seconds": sorted(s["seconds"] for s in months)[len(months) // 2] if months else None,
                      "gm_changes": len(results.get("gm_changes") or []), "jobs": results["jobs"],
                      "stages": results.get("stage_history"), "crash": bool(results["crash"])}, indent=1, default=str))
    return 1 if results["crash"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
