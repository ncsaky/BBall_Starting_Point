#!/usr/bin/env python3
"""Are all contract options decided? A hands-off new career through two summers (AI-CONTRACT-OPTIONS, 2026-12-01).

Counts, at the day the offseason opens (June 17) and after the autumn rookie-option deadline, every contract row that
carries a player option or team option for the season being decided: how many have a decision, how many of the AI's
have none, whether decisions reached the contracts, and whether any older option year was left undecided. Keeps a copy
of the save at each of those moments under <out>/snapshots so the counts can be redone without simulating again
(``--analyze-only``).

  PYTHONPATH=src:scripts .venv/bin/python -u scripts/probe_option_decisions.py --out output/option-probe
"""
from __future__ import annotations

import argparse
import gc
import json
from collections import Counter
from pathlib import Path
import shutil

from overnight_market_health import marker, select_action
from ten_season_soak import SoakRunner
from nba_gm_data.offseason_decisions import contract_option_rows, option_kind
from nba_gm_data.offseason_calendar import season_label
from nba_gm_data.save import canonical_with_save, human_controlled_team_ids, load_save, postseason_exit_required
from nba_gm_data.utils import clear_utility_caches

ROOT = Path(__file__).resolve().parents[1]


def report(canonical, save: dict, label: str) -> dict:
    """Option rows and decisions as the game sees them right now."""
    meta = str(save["meta"]["season"])
    today = str(save["state"]["current_date"])
    # In the summer the options being decided belong to the season about to start; in the autumn to the one after the
    # current season (rookie-scale options).
    start = int(meta[:4])
    if today >= f"{start + 1}-06-17":
        decided = season_label(start + 1)
        playing = season_label(start + 1)
    else:
        decided = season_label(start + 1)
        playing = meta
    active = canonical_with_save(canonical, save)
    users = set(human_controlled_team_ids(save))
    records = (save.get("offseason_decisions") or {}).get("options") or {}
    contracts = {}
    duplicates = Counter()
    for contract in active.get("contracts", []):
        pid = contract.get("player_id")
        if pid in contracts:
            duplicates[pid] += 1
        else:
            contracts[pid] = contract
    overrides = save.get("contract_overrides") or {}
    rows_now, rows_later, undecided_ai, undecided_user, stale, unknown = Counter(), Counter(), [], [], [], Counter()
    players = {p["id"]: p for p in active.get("players", []) if p.get("id")}
    for pid, player in players.items():
        if not player.get("team_id"):
            continue
        side = "user" if player["team_id"] in users else "ai"
        contract = contracts.get(pid) or {}
        for row in contract.get("seasons") or []:
            raw = str(row.get("option_type") or "")
            if not raw:
                continue
            kind = option_kind(player, row)
            season = str(row.get("season"))
            if kind is None:
                unknown[raw] += 1
                continue
            if season > decided:
                rows_later[f"{season} {kind}"] += 1
                continue
            record = records.get(f"{season}:{pid}")
            item = {"name": player.get("name"), "season": season, "kind": kind, "salary": row.get("salary"),
                    "side": side, "exercised": bool(row.get("option_exercised")),
                    "record": (record or {}).get("status"), "from_game_contract": pid in overrides}
            if season == decided:
                state = "exercised" if row.get("option_exercised") else (record or {}).get("status") or "undecided"
                rows_now[f"{side} {kind} {state}"] += 1
            if not row.get("option_exercised") and (not record or record.get("status") == "pending"):
                if season < playing:
                    stale.append(item)
                elif season == playing:
                    stale.append(item) if today >= f"{start}-10-15" and playing == meta else (
                        undecided_user if side == "user" else undecided_ai).append(item)
                else:
                    (undecided_user if side == "user" else undecided_ai).append(item)
    # Every decision for this season must be on the contract it was made on.
    by_status, unapplied = Counter(), []
    for record in records.values():
        if record.get("season") != decided:
            continue
        by_status[f"{record.get('kind')} {record.get('status')} by {record.get('decided_by')}"] += 1
        pid = record.get("player_id")
        contract = contracts.get(pid) or {}
        later = [r for r in contract.get("seasons") or [] if str(r.get("season")) >= decided]
        same = [r for r in later if str(r.get("season")) == decided and int(r.get("salary") or 0) == int(record.get("salary") or 0)]
        if record.get("status") == "exercised" and not any(r.get("option_exercised") for r in same):
            unapplied.append({"name": record.get("name"), "status": "exercised", "rows": later[:2]})
        if record.get("status") == "declined" and any(r.get("option_type") and not r.get("option_exercised") for r in same):
            unapplied.append({"name": record.get("name"), "status": "declined", "rows": later[:2]})
    return {"label": label, "date": today, "season": meta, "phase": save["state"]["phase"], "options_season": decided,
            "rows_for_that_season": dict(sorted(rows_now.items())), "records_for_that_season": dict(sorted(by_status.items())),
            "ai_undecided": undecided_ai, "user_undecided": undecided_user, "stale_older_rows": stale,
            "decisions_not_on_contract": unapplied, "later_option_rows": dict(sorted(rows_later.items())),
            "rows_with_other_option_words": dict(unknown), "players_with_two_contracts": len(duplicates),
            "options_on_game_made_contracts": sum(
                1 for pid in overrides for r in (contracts.get(pid) or {}).get("seasons") or [] if r.get("option_type"))}


def brief(result: dict) -> str:
    keys = ("rows_for_that_season", "records_for_that_season", "later_option_rows")
    lines = [f"== {result['label']} ({result['date']}, {result['phase']}) options for {result['options_season']}"]
    lines += [f"  {key}: {result[key]}" for key in keys]
    for key in ("ai_undecided", "user_undecided", "stale_older_rows", "decisions_not_on_contract"):
        names = [f"{r.get('name')} {r.get('season', '')} {r.get('kind', '')}".strip() for r in result[key]]
        lines.append(f"  {key}: {len(names)} {names[:12]}")
    lines.append(f"  other option words: {result['rows_with_other_option_words']}; players with two contracts: "
                 f"{result['players_with_two_contracts']}; option years on game-made contracts: "
                 f"{result['options_on_game_made_contracts']}")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=17)
    parser.add_argument("--team", default="GSW")
    parser.add_argument("--summers", type=int, default=2)
    parser.add_argument("--analyze-only", action="store_true")
    args = parser.parse_args()
    out = args.out.resolve()
    snapshots = out / "snapshots"
    snapshots.mkdir(parents=True, exist_ok=True)
    runner = SoakRunner(argparse.Namespace(root=str(ROOT), output_dir=str(out / "career"), seed=args.seed, team=args.team))
    results = []

    def record(save, label):
        result = report(runner.canonical, save, label)
        results.append(result)
        (out / "report.json").write_text(json.dumps(results, indent=1, default=str) + "\n")
        print(brief(result), flush=True)

    if args.analyze_only:
        for path in sorted(snapshots.glob("*.json")):
            record(load_save(path), path.stem)
        return
    live = out / "career/saves/probe.json"
    runner.payload["save_path"] = str(live)
    runner.action("create_save", team=args.team, seed=args.seed, save_name="probe")
    # (date to stop at, snapshot name): the autumn after the rookie-option deadline and the week the offseason opens.
    stops = []
    for summer in range(args.summers):
        year = 2026 + summer
        stops += [(f"{year}-11-03", f"{summer * 2}_autumn_{year}"), (f"{year + 1}-06-17", f"{summer * 2 + 1}_summer_{year + 1}")]
    for target, name in stops:
        while True:
            runner.resolve_user_staff_retention()
            runner.resolve_user_roster_cutdown()
            save = runner.load()
            if save["state"]["current_date"] >= target:
                break
            if postseason_exit_required(save):
                shutil.copy(live, snapshots / f"{name}_before.json")
                record(save, f"{name}_before_offseason_opens")
            action, payload = select_action(save, target)
            print(save["state"]["current_date"], save["state"]["phase"], action, flush=True)
            runner.action(action, save_path=str(live), seed=args.seed, **payload)
            after = runner.load()
            if marker(save) == marker(after):
                raise RuntimeError(f"No progress: {action}")
            del save, after
            clear_utility_caches()
            gc.collect()
        shutil.copy(live, snapshots / f"{name}.json")
        record(runner.load(), name)


if __name__ == "__main__":
    main()
