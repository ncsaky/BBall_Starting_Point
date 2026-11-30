"""Print every team's importance tiers: how much the team's projected strength falls without each player, over the
seasons the team is playing for (TEAM-FIT step 3, read-only).

usage: PYTHONPATH=src python scripts/importance_tiers_table.py SAVE_PATH [--markdown] [--team ABBR ...] [--all]

By default each team lists its players above "replaceable". --all lists every rostered player; --team limits it to
those teams and adds each player's drop season by season.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import active_canonical, load_app_canonical  # noqa: E402
from nba_gm_data.window_projection import TIER_ORDER, TIER_WORDS, player_importance  # noqa: E402

LABELS = {"peak": "contending", "entering": "on the rise", "exiting": "past its peak", "rebuilding": "rebuilding"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("save")
    parser.add_argument("--markdown", action="store_true")
    parser.add_argument("--team", nargs="*", default=[])
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args()
    active = active_canonical(load_app_canonical(ROOT), Path(args.save).resolve())
    abbrevs = {t["id"]: t["abbrev"] for t in active["teams"]}
    players = {p["id"]: p for p in active["players"]}
    labels = {s["team_id"]: s.get("window_phase") for s in active["team_strategic_states"]}
    importance = player_importance(active)
    wanted = {a.upper() for a in args.team}
    for tid in sorted(importance, key=lambda t: abbrevs[t]):
        if wanted and abbrevs[tid] not in wanted:
            continue
        rows = sorted(importance[tid].items(), key=lambda kv: (TIER_ORDER.index(kv[1]["tier"]), -kv[1]["weighted"]))
        if not (args.all or wanted):
            rows = [kv for kv in rows if kv[1]["tier"] != "replaceable"]
        if args.markdown and not wanted:
            groups = {}
            for pid, row in rows:
                groups.setdefault(row["tier"], []).append(players[pid]["name"])
            cells = "; ".join(f"**{TIER_WORDS[t]}**: {', '.join(groups[t])}" for t in TIER_ORDER if t in groups)
            print(f"| {abbrevs[tid]} | {LABELS.get(labels.get(tid), '?')} | {cells} |")
            continue
        print(f"\n{abbrevs[tid]} ({LABELS.get(labels.get(tid), '?')})")
        for pid, row in rows:
            player = players[pid]
            seasons = " ".join(f"{d:4.2f}" for d in row["by_season"]) if wanted else ""
            print(f"  {TIER_WORDS[row['tier']]:15s} {player['name']:26s} {float(player.get('age') or 0):4.0f}  "
                  f"over horizon {row['weighted']:4.2f}  now {row['now']:4.2f}  later {row['later']:4.2f}  {seasons}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
