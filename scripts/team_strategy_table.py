"""Print every computer team's strategy from its latest plan (TEAM-FIT step 4, read-only).

usage: PYTHONPATH=src python scripts/team_strategy_table.py SAVE_PATH [--markdown]

Columns: team, window label, strategy, the front office's reason, its best player (and his tier), the office's
urgency and patience, and for a middle team its patience clock.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import active_canonical, load_app_canonical  # noqa: E402
from nba_gm_data.save import load_save  # noqa: E402
from nba_gm_data.team_strategy import WORDS, choose_strategy, team_inputs  # noqa: E402
from nba_gm_data.transactions import with_transaction_context  # noqa: E402
from nba_gm_data.window_projection import STAR_RANK  # noqa: E402

LABELS = {"peak": "contending", "entering": "on the rise", "middle": "middle", "exiting": "past its peak",
          "rebuilding": "rebuilding"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("save")
    parser.add_argument("--markdown", action="store_true")
    args = parser.parse_args()
    path = Path(args.save).resolve()
    save = load_save(path)
    active = active_canonical(load_app_canonical(ROOT), path)
    context = with_transaction_context(active)
    values = {v["player_id"]: v for v in context.get("player_asset_valuations", [])}
    owners = {p["id"]: p.get("team_id") for p in active["players"]}
    ranked = sorted((float(v.get("on_court_value") or 0) for pid, v in values.items() if owners.get(pid)), reverse=True)
    star_line = ranked[min(STAR_RANK, len(ranked)) - 1]
    abbrevs = {t["id"]: t["abbrev"] for t in active["teams"]}
    plans = save.get("team_plans") or {}
    rows = []
    for state in sorted(context["team_strategic_states"], key=lambda s: abbrevs[s["team_id"]]):
        tid = state["team_id"]
        if tid in set(active.get("_human_team_ids") or []):
            continue
        inputs = team_inputs(context, save, state, values, plans.get(tid) or {}, star_line)
        strategy, reason, details = choose_strategy(inputs)
        best = inputs["best"] or {}
        clock = f"{details['left']} of {details['clock']}" if "clock" in details else ""
        rows.append([abbrevs[tid], LABELS.get(inputs["window"], str(inputs["window"])), WORDS[strategy], reason,
                     f"{best.get('name', '-')} ({best.get('tier') or '-'}{', star' if best.get('star') else ''})",
                     f"{float(inputs['urgency'] or 50):.0f}/{float(inputs['patience'] or 50):.0f}", clock])
    head = ["Team", "Window", "Strategy", "Why", "Best player", "Urgency/patience", "Middle seasons left"]
    if args.markdown:
        print("| " + " | ".join(head) + " |")
        print("|" + "---|" * len(head))
        for row in rows:
            print("| " + " | ".join(row) + " |")
    else:
        for row in rows:
            print("  ".join(row))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
