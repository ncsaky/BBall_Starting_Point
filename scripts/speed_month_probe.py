#!/usr/bin/env python3
"""SPEED-1202: time one month simmed the way the game window does it, with a breakdown by part.

The GUI's month button posts advance_save {days: 31, checkpoint_days: 31, interactive: true} to the streaming endpoint,
which runs it under a progress listener (live cards every day) and then builds the dashboard. This probe does the same
in-process: same action, same listener (each event is turned into JSON, as the server does), headless switch off.

  prepare  Make a start save: a fresh save (season one) or a copy of a rollover save, advanced (untimed) to --warm-from.
  time     In a new process, load that save, optionally sim --warm-from -> --start untimed ("warm": the game server has
           just simmed the previous week), then time one month click from --start. Prints JSON with wall and processor
           seconds and stopwatch totals per part (each part's own time: a part called inside another is not counted
           twice).

  PYTHONPATH=src .venv/bin/python scripts/speed_month_probe.py prepare --folder output/speed1202/s1 [--save rollover.json]
  PYTHONPATH=src .venv/bin/python scripts/speed_month_probe.py time --folder output/speed1202/s1 [--warm] [--compare-to X]
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import json
import os
import shutil
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

# (label, module, attribute path). Exclusive time: the innermost wrapped call gets the time.
PARTS: list[tuple[str, str, str]] = [
    ("game: Stage 2 game", "nba_gm_data.save", "play_save_game"),
    ("game: prepare (context, indices)", "nba_gm_data.save", "load_sim_context"),
    ("game: prepare (context, indices)", "nba_gm_data.save", "build_sim_indices"),
    ("game: prepare (context, indices)", "nba_gm_data.save", "save_coach_ratings"),
    ("game: prepare (context, indices)", "nba_gm_data.save", "save_rotation_depths"),
    ("game: prepare (context, indices)", "nba_gm_data.save", "schedule_for_save"),
    ("game: record result", "nba_gm_data.save", "record_game_result"),
    ("game: record result", "nba_gm_data.save", "add_box_score_fatigue"),
    ("league rebuild from save", "nba_gm_data.save", "canonical_with_save"),
    ("daily: refresh league tables", "nba_gm_data.save", "refresh_active_runtime_state"),
    ("daily: health and rest", "nba_gm_data.save", "simulate_health"),
    ("daily: health and rest", "nba_gm_data.save", "merge_health_results"),
    ("daily: health and rest", "nba_gm_data.save", "attach_rest_suggestions"),
    ("daily: team plans", "nba_gm_data.team_planning", "refresh_team_plans"),
    ("daily: roles and minutes", "nba_gm_data.save", "reassess_ai_roles"),
    ("daily: roles and minutes", "nba_gm_data.save", "apply_save_rotation_projection"),
    ("daily: waivers, two-way, camp", "nba_gm_data.waivers", "process_waivers"),
    ("daily: waivers, two-way, camp", "nba_gm_data.two_way", "daily"),
    ("daily: waivers, two-way, camp", "nba_gm_data.camp", "daily"),
    ("daily: waivers, two-way, camp", "nba_gm_data.two_way", "dress_for_games"),
    ("daily: rosters (minimums, cutdowns, releases, FA signings)", "nba_gm_data.save", "ensure_roster_minimums"),
    ("daily: rosters (minimums, cutdowns, releases, FA signings)", "nba_gm_data.save", "refresh_roster_cutdowns"),
    ("daily: rosters (minimums, cutdowns, releases, FA signings)", "nba_gm_data.release_planning", "review_ai_releases"),
    ("daily: rosters (minimums, cutdowns, releases, FA signings)", "nba_gm_data.save", "process_inseason_released_free_agent_signings"),
    ("daily: rosters (minimums, cutdowns, releases, FA signings)", "nba_gm_data.save", "refresh_user_roster_minimum"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.contract_talks", "daily_update"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.player_people", "refresh_expectations"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.player_people", "prune_trade_pressure"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.player_people", "monthly_moods"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.teammates", "monthly_friction"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.league_moods", "ai_month"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.player_talks", "promise_day"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.player_talks", "request_month"),
    ("people: talks, moods, friction, promises, place", "nba_gm_data.team_place", "monthly_place"),
    ("AI: extensions", "nba_gm_data.save", "process_ai_extensions"),
    ("AI: staff, owner, GMs", "nba_gm_data.save", "simulate_ai_staff_changes"),
    ("AI: staff, owner, GMs", "nba_gm_data.save", "apply_ai_staff_recommendations"),
    ("AI: staff, owner, GMs", "nba_gm_data.save", "set_season_expectations"),
    ("AI: staff, owner, GMs", "nba_gm_data.owner", "monthly_review"),
    ("AI: staff, owner, GMs", "nba_gm_data.owner", "start_season"),
    ("AI: staff, owner, GMs", "nba_gm_data.general_managers", "update_hot_seats"),
    ("AI: staff, owner, GMs", "nba_gm_data.general_managers", "midseason_firings"),
    ("AI: trade search", "nba_gm_data.transactions", "simulate_ai_trades"),
    ("AI: trade market ledger and talks", "nba_gm_data.trade_market", "refresh_ledger"),
    ("AI: trade market ledger and talks", "nba_gm_data.trade_market", "apply_market_updates"),
    ("AI: trade market ledger and talks", "nba_gm_data.trade_talks", "talk_callbacks"),
    ("AI: trade market ledger and talks", "nba_gm_data.trade_talks", "premium_calls"),
    ("AI: trade market ledger and talks", "nba_gm_data.trade_talks", "open_shopping_talks"),
    ("AI: trade market ledger and talks", "nba_gm_data.save", "queue_user_trade_offers"),
    ("AI: queue (rest of it)", "nba_gm_data.save", "queue_ai_recommendations"),
    ("AI: apply queued actions (trades re-checked live)", "nba_gm_data.save", "process_ai_actions_in_memory"),
    ("AI: apply queued actions (trades re-checked live)", "nba_gm_data.save", "late_deadline_trade_pass"),
    ("AI: valuations (whole league)", "nba_gm_data.transactions", "with_transaction_context"),
    ("rookie options", "nba_gm_data.offseason_decisions", "decide_rookie_options"),
    ("social and news", "nba_gm_data.save", "add_monthly_social_digest"),
    ("social and news", "nba_gm_data.save", "maybe_queue_rare_drama"),
    ("social and news", "nba_gm_data.save", "dedupe_save_event_lists"),
    ("remember yesterday's league", "nba_gm_data.save", "_AdvanceRuntimeState.remember"),
    ("GUI: live progress cards", "nba_gm_data.save", "simulation_rotation_progress"),
    ("GUI: live progress cards", "nba_gm_data.save", "simulation_live_card_progress"),
    ("GUI: live progress cards", "nba_gm_data.save", "simulation_month_calendar_progress"),
    ("GUI: live progress cards", "nba_gm_data.simulation_progress", "emit_progress"),
    ("GUI: live progress cards", "nba_gm_data.save", "report_new_offers"),
    ("save: write file", "nba_gm_data.save", "write_save"),
    ("save: read and prepare", "nba_gm_data.save", "load_save"),
    ("save: read and prepare", "nba_gm_data.app_actions", "normalized_read_save"),
    ("save: read and prepare", "nba_gm_data.save", "ensure_league_save_defaults"),
    ("GUI: dashboard after the click", "nba_gm_data.app_actions", "dashboard_snapshot_payload"),
]

TOTALS: dict[str, float] = defaultdict(float)
COUNTS: dict[str, int] = defaultdict(int)
_STACK: list[list[Any]] = []   # [label, child_time]


def _wrap(label: str, fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        frame = [label, 0.0]
        _STACK.append(frame)
        start = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            spent = time.perf_counter() - start
            _STACK.pop()
            TOTALS[label] += spent - frame[1]
            COUNTS[label] += 1
            if _STACK:
                _STACK[-1][1] += spent
    wrapper._speed_probe_original = fn
    return wrapper


def install_stopwatches() -> list[str]:
    import importlib
    import pkgutil
    import nba_gm_data
    for info in pkgutil.walk_packages(nba_gm_data.__path__, "nba_gm_data."):
        if info.name.endswith(("__main__", ".gui")) or ".experiments" in info.name:
            continue
        try:
            importlib.import_module(info.name)
        except Exception:
            pass
    missing = []
    modules = [m for name, m in list(sys.modules.items()) if name.startswith("nba_gm_data") and m is not None]
    for label, module_name, attr in PARTS:
        module = sys.modules.get(module_name)
        owner = module
        parts = attr.split(".")
        try:
            for part in parts[:-1]:
                owner = getattr(owner, part)
            original = getattr(owner, parts[-1])
        except AttributeError:
            missing.append(f"{module_name}.{attr}")
            continue
        if hasattr(original, "_speed_probe_original"):
            continue
        wrapped = _wrap(label, original)
        if len(parts) > 1:
            setattr(owner, parts[-1], wrapped)
            continue
        for other in modules:   # every module that imported the function by name
            namespace = getattr(other, "__dict__", {})
            for key, value in list(namespace.items()):
                if value is original:
                    setattr(other, key, wrapped)
    return missing


def copy_start(save: Path, folder: Path) -> Path:
    manifest = json.loads(save.read_text())
    shutil.copy2(save, folder / save.name)
    db = (manifest.get("history_store") or {}).get("path")
    if db and (save.parent / db).exists():
        shutil.copy2(save.parent / db, folder / db)
    for entry in ((manifest.get("season_archive") or {}).get("seasons") or {}).values():
        if (save.parent / entry["file"]).exists():
            shutil.copy2(save.parent / entry["file"], folder / entry["file"])
    return folder / save.name


def save_in(folder: Path) -> Path:
    paths = sorted(p for p in folder.glob("*.json") if not p.name.endswith((".bak", "result.json")) and ".season-" not in p.name)
    return paths[0]


def act(canonical, folder: Path, name: str, **payload: Any) -> dict[str, Any]:
    from nba_gm_data.app_actions import dispatch_app_action
    return dispatch_app_action(name, payload, root=ROOT, save_dir=folder, canonical=canonical)


def scripted_advance(canonical, folder: Path, save_path: Path, target: str, seed: int) -> None:
    """Untimed: the soak runner's steps to a date (staff retention and cutdown answered for the hands-off user)."""
    import ten_season_soak as soak
    from nba_gm_data.save import load_save
    soak.markdown_report = lambda payload: ""
    runner = soak.SoakRunner(argparse.Namespace(root=str(ROOT), output_dir=str(folder / "runner"), seed=seed,
                                                team=json.loads(save_path.read_text())["meta"]["user_team_id"]))
    runner.payload["save_path"] = str(save_path)
    runner.save_dir = folder
    for _ in range(12):
        runner.resolve_user_staff_retention()
        runner.resolve_user_roster_cutdown()
        if load_save(save_path)["state"]["current_date"] >= target:
            return
        act(canonical, folder, "advance_save", save_path=str(save_path), to_date=target, checkpoint_days=31, seed=seed)


def season_date(save_path: Path, month_day: str) -> str:
    """A month-day of the save's current season (July to June)."""
    current = json.loads(save_path.read_text())["state"]["current_date"]
    start_year = int(current[:4]) - (int(current[5:7]) < 7)
    return f"{start_year + (month_day < '07'):04d}-{month_day}"


def prepare(args: argparse.Namespace) -> int:
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data import save as save_module
    save_module.lottery_seed = lambda seed=None: int(seed) if seed is not None else 20270622
    canonical = load_app_canonical(ROOT)
    folder = Path(args.folder).resolve()
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    if args.save:
        save_path = copy_start(Path(args.save).resolve(), folder)
    else:
        created = act(canonical, folder, "create_save", team=args.team, seed=args.seed, save_name="speed")
        save_path = Path(created["save_path"])
        act(canonical, folder, "set_starting_five", save_path=str(save_path), team=args.team, auto=True)
    scripted_advance(canonical, folder, save_path, season_date(save_path, args.warm_from), args.seed)
    print(json.dumps({"prepared": str(save_path), "date": json.loads(save_path.read_text())["state"]["current_date"]}))
    return 0


def time_month(args: argparse.Namespace) -> int:
    os.environ.pop("NBA_GM_HEADLESS", None)   # the game window builds the dashboard and keeps the backup
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data import save as save_module
    from nba_gm_data.simulation_progress import progress_listener
    import threading
    save_module.lottery_seed = lambda seed=None: int(seed) if seed is not None else 20270622
    for spec in args.extra or []:   # "label=module:attr" (finer parts for one run)
        label, target = spec.split("=", 1)
        module_name, attr = target.split(":", 1)
        PARTS.insert(0, (label, module_name, attr))
    missing = install_stopwatches() if not args.no_stopwatch else []
    canonical = load_app_canonical(ROOT)
    source = Path(args.folder).resolve()
    work = Path(args.work or (str(source) + ("-warm" if args.warm else "-cold"))).resolve()
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    save_path = copy_start(save_in(source), work)
    start = season_date(save_path, args.start)
    if args.warm:
        scripted_advance(canonical, work, save_path, start, args.seed)
    else:
        assert json.loads(save_path.read_text())["state"]["current_date"] == start, "prepare the start save at --start"
    TOTALS.clear()
    COUNTS.clear()
    events = [0, 0]

    def sink(event):
        events[0] += 1
        events[1] += len(json.dumps({"type": "progress", "event": event}, ensure_ascii=True))

    clicks = []
    wall0, cpu0 = time.perf_counter(), time.process_time()
    profiler = None
    if args.profile:
        import cProfile
        profiler = cProfile.Profile()
        profiler.enable()
    remaining = args.days
    for _ in range(4):
        before = json.loads(save_path.read_text())["state"]["current_date"]
        t0 = time.perf_counter()
        with progress_listener(sink, stop_event=threading.Event()):
            result = act(canonical, work, "advance_save", save_path=str(save_path), days=remaining,
                         checkpoint_days=31, interactive=True)
        json.dumps(result, ensure_ascii=True, default=str)   # the server sends the result as JSON
        after = json.loads(save_path.read_text())["state"]["current_date"]
        from datetime import date
        done = (date.fromisoformat(after) - date.fromisoformat(before)).days
        clicks.append({"from": before, "to": after, "status": result.get("status"),
                       "games": (result.get("result") or {}).get("games_simulated"),
                       "seconds": round(time.perf_counter() - t0, 2)})
        remaining -= done
        if remaining <= 0 or done == 0:
            break
    wall, cpu = time.perf_counter() - wall0, time.process_time() - cpu0
    if profiler is not None:
        profiler.disable()
        profiler.dump_stats(str(work / "prof.out"))
    accounted = sum(TOTALS.values())
    parts = {label: {"seconds": round(seconds, 2), "calls": COUNTS[label]}
             for label, seconds in sorted(TOTALS.items(), key=lambda kv: -kv[1])}
    parts["(not inside any timed part)"] = {"seconds": round(wall - accounted, 2), "calls": 0}
    final = json.loads(save_path.read_text())
    out = {"save": str(save_path), "warm": bool(args.warm), "clicks": clicks, "wall_seconds": round(wall, 1),
           "cpu_seconds": round(cpu, 1), "progress_events": events[0], "progress_bytes": events[1],
           "save_mb": round(save_path.stat().st_size / 1e6, 1), "parts": parts, "missing_stopwatches": missing,
           "fingerprint": fingerprint(final)}
    (work / "probe_result.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps({k: v for k, v in out.items() if k != "fingerprint"}, indent=1))
    return 0


VOLATILE = {"history_store"}


def comparable(save: dict[str, Any]) -> dict[str, Any]:
    out = {key: value for key, value in save.items() if key not in VOLATILE}
    out["meta"] = {key: value for key, value in (save.get("meta") or {}).items()
                   if key not in {"save_snapshot_id", "canonical_hash"}}
    return out


def fingerprint(save: dict[str, Any]) -> dict[str, str]:
    data = comparable(save)
    return {key: hashlib.sha1(json.dumps(data[key], sort_keys=True, default=str).encode()).hexdigest()[:12]
            for key in sorted(data)}


def compare(args: argparse.Namespace) -> int:
    a, b = (json.loads((Path(p) / "probe_result.json").read_text())["fingerprint"] for p in args.folders)
    differing = sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))
    print(json.dumps({"identical": not differing, "differing": differing}))
    return 0 if not differing else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("prepare")
    p.add_argument("--folder", required=True)
    p.add_argument("--save")
    p.add_argument("--team", default="BKN")
    p.add_argument("--seed", type=int, default=20261126)
    p.add_argument("--warm-from", default="10-25")
    t = sub.add_parser("time")
    t.add_argument("--folder", required=True, help="a prepared folder")
    t.add_argument("--work")
    t.add_argument("--warm", action="store_true")
    t.add_argument("--start", default="11-01")
    t.add_argument("--days", type=int, default=31)
    t.add_argument("--seed", type=int, default=20261126)
    t.add_argument("--profile", action="store_true")
    t.add_argument("--no-stopwatch", action="store_true")
    t.add_argument("--extra", action="append", help='extra stopwatch "label=module:attr"')
    c = sub.add_parser("compare")
    c.add_argument("folders", nargs=2)
    args = parser.parse_args()
    return {"prepare": prepare, "time": time_month, "compare": compare}[args.command](args)


if __name__ == "__main__":
    raise SystemExit(main())
