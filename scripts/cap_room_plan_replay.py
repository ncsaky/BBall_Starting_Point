#!/usr/bin/env python3
"""CAP-ROOM-PLAN: replay one summer (offseason opening to training camp) from a saved league, with or without the
summer plans, so a before/after starts from the same league.

The hands-off user team takes the assistant's defaults, exactly as ``s2_multiseason.py`` runs do
(``overnight_market_health.select_action``). Keeps a copy of the save when the market opens and at camp.

  PYTHONPATH=src NBA_GM_HEADLESS=1 NBA_GM_SAVE_ENGINE=stage2 .venv/bin/python scripts/cap_room_plan_replay.py \
      output/cap-room-plan/base/05_2026-27_re_signing_2027-06-17.json.gz --history-from output/cap-room-plan/base \
      --out output/cap-room-plan/after-2027 [--no-plan]
"""
from __future__ import annotations

import argparse
import gzip
import json
import shutil
import sys
import time
from pathlib import Path

ROOT = Path.cwd()   # the checkout (data, schedules); run from it
sys.path.insert(0, str(Path(__file__).resolve().parent))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("snapshot", help="a save (gzipped or not) from before the market: the playoffs or the offseason")
    parser.add_argument("--history-from", required=True, help="folder holding the run's history files")
    parser.add_argument("--out", required=True)
    parser.add_argument("--team", default="BKN")
    parser.add_argument("--seed", type=int, default=20261126)
    parser.add_argument("--no-plan", action="store_true", help="summer plans off (the before side)")
    args = parser.parse_args()
    from nba_gm_data import summer_plans
    summer_plans.ENABLED = not args.no_plan
    from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
    from nba_gm_data.save import load_save
    from overnight_market_health import select_action

    out = Path(args.out).resolve()
    saves = out / "saves"
    if saves.exists():
        shutil.rmtree(saves)
    saves.mkdir(parents=True)
    save_path = saves / "s2ms_stage2.json"
    for extra in Path(args.history_from).iterdir():
        if extra.name.endswith((".history.sqlite3", ".json.gz")) and extra.resolve() != Path(args.snapshot).resolve():
            shutil.copy(extra, saves / extra.name)
    raw = Path(args.snapshot).read_bytes()
    save_path.write_bytes(gzip.decompress(raw) if args.snapshot.endswith(".gz") else raw)
    canonical = load_app_canonical(ROOT)
    start_season = str(load_save(save_path)["meta"]["season"])
    steps = []
    kept_market = False
    started = time.monotonic()
    for _ in range(80):
        save = load_save(save_path)
        state = save["state"]
        if state["phase"] == "training_camp" or str(save["meta"]["season"]) != start_season:
            break
        action, payload = select_action(save, "9999-12-31")
        payload = {**payload, "seed": args.seed}
        if "team" in payload:
            payload["team"] = args.team
        t0 = time.monotonic()
        dispatch_app_action(action, {"save_path": str(save_path), **payload}, root=ROOT, save_dir=saves,
                            canonical=canonical)
        after = load_save(save_path)
        steps.append({"action": action, "from": state["current_date"], "to": after["state"]["current_date"],
                      "phase": after["state"]["phase"], "seconds": round(time.monotonic() - t0, 1)})
        print(f"  {state['phase']:13s} {action:22s} {state['current_date']} -> {after['state']['current_date']} "
              f"{steps[-1]['seconds']:6.1f}s", flush=True)
        if after["state"]["phase"] == "free_agency" and not kept_market:
            kept_market = True
            with gzip.open(out / "market_open.json.gz", "wb", compresslevel=6) as handle:
                handle.write(save_path.read_bytes())
    with gzip.open(out / "camp.json.gz", "wb", compresslevel=6) as handle:
        handle.write(save_path.read_bytes())
    (out / "replay.json").write_text(json.dumps({"snapshot": args.snapshot, "plan": not args.no_plan,
                                                 "seconds": round(time.monotonic() - started, 1), "steps": steps},
                                                indent=1))
    print(f"done in {time.monotonic() - started:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
