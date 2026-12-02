#!/usr/bin/env python3
"""S2-MEMORY-FORECAST: hands-off Stage 2 seasons with a memory census at every calendar phase change.

Runs ``s2_multiseason.run`` (the maintained season driver) with Python's garbage collector left ON, as in the game
window, and at each phase change records:

* the process's resident memory now and at its peak (Linux ``/proc/self/status``; peak only elsewhere), after a sweep;
* every module-level container in ``nba_gm_data`` (dicts, lists, sets, ``lru_cache`` functions): entries and an
  estimated deep size, so a cache that grows season after season shows up by name;
* optionally (``--tracemalloc``) the 25 source lines holding the most surviving memory and the change since the last
  season start.

It also writes, once a season when the coaches' expectations are set (opening night), each team's forecast inputs:
the stored expected-win share, the Four Factors projection (offense and defense ratings) and a minutes-weighted
roster rating, so a Stage 2 win forecast can be fitted afterwards against the season's final records.

Harness only: results are those of the game (the collector's timing does not change outcomes).

  PYTHONPATH=src .venv/bin/python scripts/research/memory_census.py --out output/memcensus-a --seasons 4
"""
from __future__ import annotations

import argparse
import gc
import json
import resource
import sys
import time
import tracemalloc
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

SKIP_TYPES = (type, type(sys), type(len))


def rss_mb() -> tuple[float | None, float]:
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024 if sys.platform == "darwin" else 1024)
    now = None
    try:
        for line in Path("/proc/self/status").read_text().splitlines():
            if line.startswith("VmRSS:"):
                now = int(line.split()[1]) / 1024
    except OSError:
        pass
    return now, peak


def deep_size(value: Any, seen: set[int], budget: list[int]) -> int:
    """Approximate bytes reachable from ``value`` (dicts, lists, tuples, sets, scalars); stops when the budget runs out."""
    if id(value) in seen or budget[0] <= 0:
        return 0
    seen.add(id(value))
    budget[0] -= 1
    size = sys.getsizeof(value)
    if isinstance(value, dict):
        for key, item in value.items():
            size += deep_size(key, seen, budget) + deep_size(item, seen, budget)
    elif isinstance(value, (list, tuple, set, frozenset)):
        for item in value:
            size += deep_size(item, seen, budget)
    elif hasattr(value, "__dict__") and not isinstance(value, SKIP_TYPES):
        size += deep_size(vars(value), seen, budget)
    elif hasattr(value, "__slots__"):
        for slot in getattr(value, "__slots__", ()):
            if hasattr(value, slot):
                size += deep_size(getattr(value, slot), seen, budget)
    return size


def container_size(value: Any) -> int:
    """Deep size; large containers are sampled (every k-th entry) and scaled."""
    items = list(value.items()) if isinstance(value, dict) else list(value)
    if not items:
        return sys.getsizeof(value)
    step = max(1, len(items) // 400)
    seen: set[int] = set()
    budget = [2_000_000]
    sampled = sum(deep_size(item, seen, budget) for item in items[::step])
    return int(sys.getsizeof(value) + sampled * len(items) / len(items[::step]))


def module_census() -> list[dict[str, Any]]:
    rows = []
    for name, module in sorted(sys.modules.items()):
        if not name.startswith("nba_gm_data") or module is None:
            continue
        for attr, value in list(vars(module).items()):
            if isinstance(value, SKIP_TYPES):
                if hasattr(value, "cache_info"):
                    info = value.cache_info()
                    if info.currsize:
                        rows.append({"name": f"{name}.{attr}()", "entries": info.currsize, "mb": None})
                continue
            if isinstance(value, (dict, list, set)) and len(value) >= 20:
                rows.append({"name": f"{name}.{attr}", "entries": len(value),
                             "mb": round(container_size(value) / 1e6, 2)})
            elif callable(value) and hasattr(value, "cache_info"):
                info = value.cache_info()
                if info.currsize:
                    rows.append({"name": f"{name}.{attr}()", "entries": info.currsize, "mb": None})
    rows.sort(key=lambda row: -(row["mb"] or 0))
    return rows


def attribution(roots: list[tuple[str, Any]]) -> list[dict[str, Any]]:
    """Memory each holder adds beyond the holders before it (no sampling; shared objects count once, for the first
    holder that reaches them). Roots first (the base league, the inputs file), then every module-level container and
    lru cache in nba_gm_data, biggest first."""
    seen: set[int] = set()
    rows = []
    for name, value in roots:
        budget = [10**9]
        rows.append({"name": name, "mb": round(deep_size(value, seen, budget) / 1e6, 1)})
    holders = []
    for mod_name, module in sorted(sys.modules.items()):
        if not mod_name.startswith("nba_gm_data") or module is None:
            continue
        for attr, value in list(vars(module).items()):
            if isinstance(value, (dict, list, set)) and value and not attr.startswith("__"):
                holders.append((f"{mod_name}.{attr}", value))
            elif attr.startswith("_") and type(value).__name__ in {"_PackedStore", "OrderedDict"}:
                holders.append((f"{mod_name}.{attr}", value))
    for name, value in holders:
        budget = [10**9]
        size = deep_size(value, seen, budget)
        if size >= 2e6:
            rows.append({"name": name, "mb": round(size / 1e6, 1),
                         "entries": len(value) if hasattr(value, "__len__") else None})
    rows.sort(key=lambda row: -row["mb"])
    return rows


def type_census(limit: int = 15) -> list[tuple[str, int]]:
    counts: dict[str, int] = {}
    for obj in gc.get_objects():
        key = type(obj).__name__
        counts[key] = counts.get(key, 0) + 1
    return sorted(counts.items(), key=lambda kv: -kv[1])[:limit]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True)
    parser.add_argument("--seed", type=int, default=20261126)
    parser.add_argument("--team", default="BKN")
    parser.add_argument("--seasons", type=int, default=4)
    parser.add_argument("--engine", default="stage2")
    parser.add_argument("--tracemalloc", action="store_true")
    parser.add_argument("--gc-off", action="store_true", help="as the season harnesses do (default: on, as the game)")
    parser.add_argument("--no-features", action="store_true")
    parser.add_argument("--audit-flats", action="store_true",
                        help="count Stage 2 player cards built from out-of-date inputs (stage2.cards.flat_for_player)")
    parser.add_argument("--attribute", action="store_true",
                        help="exclusive memory per holder at each preseason and playoffs (slow: a few minutes each)")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    census_path, features_path = out / "memory_census.jsonl", out / "forecast_features.jsonl"
    census_path.unlink(missing_ok=True)
    features_path.unlink(missing_ok=True)

    import s2_multiseason as s2
    import ten_season_soak as soak
    from nba_gm_data import save as save_module

    if args.tracemalloc:
        tracemalloc.start(1)
    marks: dict[str, Any] = {"key": None, "season_start": None}
    started = time.monotonic()

    def census(save: dict[str, Any], runner: Any = None) -> None:
        state, season = save["state"], str(save["meta"]["season"])
        key = (season, state["phase"])
        if key == marks["key"]:
            return
        marks["key"] = key
        if not args.no_features:
            # Each finished season's final records, beside the opening-night inputs (one row per season).
            for item in save.get("season_history") or []:
                label = str(item.get("season") or "")
                if label and label not in marks.setdefault("records", set()) and item.get("team_records"):
                    marks["records"].add(label)
                    with features_path.open("a") as handle:
                        handle.write(json.dumps({"season": label, "records": item["team_records"]}) + "\n")
        t0 = time.monotonic()
        freed = gc.collect()
        now, peak = rss_mb()
        row: dict[str, Any] = {"season": season, "phase": state["phase"], "date": state["current_date"],
                               "elapsed_min": round((time.monotonic() - started) / 60, 1), "rss_mb": now,
                               "peak_mb": round(peak), "swept": freed, "modules": module_census()[:40],
                               "types": type_census()}
        if args.tracemalloc:
            snap = tracemalloc.take_snapshot().filter_traces([tracemalloc.Filter(False, tracemalloc.__file__)])
            row["traced_mb"] = round(sum(s.size for s in snap.statistics("filename")) / 1e6, 1)
            row["top_lines"] = [[str(s.traceback), round(s.size / 1e6, 2), s.count]
                                for s in snap.statistics("lineno")[:25]]
            if state["phase"] == "preseason":
                if marks["season_start"] is not None:
                    row["growth_lines"] = [[str(s.traceback), round(s.size_diff / 1e6, 2), s.count_diff]
                                           for s in snap.compare_to(marks["season_start"], "lineno")[:25]]
                marks["season_start"] = snap
        if args.attribute and runner is not None and state["phase"] in {"preseason", "playoffs"}:
            from nba_gm_data import ratings_model
            row["attribution"] = attribution([("runner.canonical (base league)", runner.canonical),
                                              ("ratings_model._INPUT_CACHE (inputs file)", ratings_model._INPUT_CACHE),
                                              ("this step's save", save)])
            print("   [attribution] " + ", ".join(f"{r['name'].replace('nba_gm_data.', '')} {r['mb']}"
                                                    for r in row["attribution"][:14]), flush=True)
        audit = marks.get("flat_audit") or {}
        if audit.get("calls"):
            row["flat_audit"] = {"calls": audit["calls"], "stale": audit["stale"],
                                 "stale_players": len(audit["stale_players"])}
            print(f"   [flat audit] {row['flat_audit']}", flush=True)
        row["census_seconds"] = round(time.monotonic() - t0, 1)
        with census_path.open("a") as handle:
            handle.write(json.dumps(row) + "\n")
        print(f"   [census] {season} {state['phase']}: rss {now and round(now):,} MB, peak {peak:,.0f} MB, "
              f"swept {freed:,}, top {[(r['name'].split('.', 1)[1], r['entries'], r['mb']) for r in row['modules'][:4]]}",
              flush=True)

    original_action = soak.SoakRunner.action

    def action(self: Any, name: str, **payload: Any) -> dict[str, Any]:
        result = original_action(self, name, **payload)
        if self.payload.get("save_path") and (name == "set_starting_five" or name.startswith(("advance_", "draft_"))):
            census(self.load(), self)
        return result

    soak.SoakRunner.action = action

    if not args.no_features:
        original_expectations = save_module.set_season_expectations

        def set_season_expectations(canonical: dict[str, Any], save: dict[str, Any]) -> None:
            season = str((save.get("meta") or {}).get("season") or "")
            had = season in (save.get("staff_season_expectations") or {})
            original_expectations(canonical, save)
            if had or season not in (save.get("staff_season_expectations") or {}):
                return
            try:
                write_features(canonical, save, season, features_path)
            except Exception as exc:  # noqa: BLE001 - harness: a failed probe must not stop the run
                print(f"   [features] failed: {exc!r}", flush=True)

        save_module.set_season_expectations = set_season_expectations

    flat_audit = {"calls": 0, "stale": 0, "stale_players": set()}
    if args.audit_flats:
        from nba_gm_data.box_rates import flatten_inputs
        from nba_gm_data.ratings_model import effective_inputs
        from nba_gm_data.stage2 import cards, engine
        original_flat = cards.flat_for_player

        def audited_flat(canonical: dict[str, Any], player: dict[str, Any]) -> Any:
            flat = original_flat(canonical, player)
            pid = player.get("id")
            inputs = effective_inputs(canonical, pid) if pid else None
            fresh = flatten_inputs(inputs) if inputs else None
            flat_audit["calls"] += 1
            if flat is not None and fresh is not None and flat != fresh:
                flat_audit["stale"] += 1
                flat_audit["stale_players"].add(pid)
            return flat

        cards.flat_for_player = engine.flat_for_player = audited_flat
    marks["flat_audit"] = flat_audit

    if args.gc_off:
        gc.disable()
    return s2.run(argparse.Namespace(engine=args.engine, seasons=args.seasons, seed=args.seed, team=args.team,
                                     checkpoint_days=31, out=str(out)))


def write_features(canonical: dict[str, Any], save: dict[str, Any], season: str, path: Path) -> None:
    """Forecast inputs at opening night (state is read only; nothing is written to the save)."""
    from nba_gm_data.four_factor_projection import project_league_four_factors
    from nba_gm_data.roster_forecast import ForecastSnapshot
    from nba_gm_data.save import player_attribute_summary, team_rotation_projection
    from nba_gm_data.transactions import contention_ceiling

    t0 = time.monotonic()
    expected = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    base = {**canonical, "_roster_forecast_snapshot": ForecastSnapshot(canonical)}
    ceilings = {team["id"]: contention_ceiling(base, team, []) for team in canonical["teams"]}
    four = project_league_four_factors(canonical, save)
    rows = {}
    for team in canonical["teams"]:
        team_id = team["id"]
        minutes = team_rotation_projection(canonical, save, team_id, integer=False)
        overall = {pid: float(player_attribute_summary(canonical, pid).get("overall") or 0) for pid in minutes}
        total = sum(minutes.values()) or 1.0
        top = sorted(overall.values(), reverse=True)
        payload = four.get(team_id) or {}
        rows[team_id] = {
            "expected_pct": expected.get(team_id), "ceiling": round(ceilings[team_id], 3),
            "ortg": payload.get("offensive_rating"), "drtg": payload.get("defensive_rating"),
            "net": payload.get("net_rating"),
            "minutes_overall": round(sum(minutes[pid] * overall[pid] for pid in minutes) / total, 3),
            "top3_overall": round(sum(top[:3]) / max(1, len(top[:3])), 3),
            "top8_overall": round(sum(top[:8]) / max(1, len(top[:8])), 3),
            "window_phase": ((save.get("team_plans") or {}).get(team_id) or {}).get("window_phase"),
        }
    with path.open("a") as handle:
        handle.write(json.dumps({"season": season, "date": save["state"]["current_date"], "teams": rows,
                                 "seconds": round(time.monotonic() - t0, 1)}) + "\n")
    print(f"   [features] {season}: {len(rows)} teams in {time.monotonic() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
