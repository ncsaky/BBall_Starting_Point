"""Print every team's projected strength and contender chances for the next seasons (TEAM-FIT step 2, read-only).

usage: PYTHONPATH=src python scripts/window_projection_table.py SAVE_PATH [--markdown]

Columns per season: strength (the window label's scale), league rank, contender share (percent; the league's shares
add to 100), and * when the team is a serious contender that season. "Today" is the window label the AI uses now;
"Projected" is the label the projected curve suggests (not used by the AI yet).
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data.app_actions import active_canonical, load_app_canonical  # noqa: E402
from nba_gm_data.window_projection import project_league_windows, projected_window  # noqa: E402

WORDS = {"peak": "contending", "entering": "on the rise", "exiting": "past its peak", "rebuilding": "rebuilding",
         "steady": "steady middle"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("save")
    parser.add_argument("--markdown", action="store_true")
    parser.add_argument("--team", help="also list this team's projected players (abbreviation)")
    args = parser.parse_args()
    active = active_canonical(load_app_canonical(ROOT), Path(args.save).resolve())
    abbrevs = {t["id"]: t["abbrev"] for t in active["teams"]}
    states = {s["team_id"]: s for s in active["team_strategic_states"]}
    by_abbrev = {t["abbrev"]: t["id"] for t in active["teams"]}
    table = project_league_windows(active, detail_team=by_abbrev.get((args.team or "").upper()))
    seasons = [row["season"] for row in next(iter(table.values()))]
    order = sorted(table, key=lambda tid: (table[tid][0]["rank"], abbrevs[tid]))
    head = ["Team", "Today", "Projected"] + seasons
    lines = []
    for tid in order:
        cells = [abbrevs[tid], WORDS.get(states[tid].get("window_phase"), "?"),
                 WORDS[projected_window(table[tid], len(table))]]
        for row in table[tid]:
            cells.append(f"{row['strength']:.1f} #{row['rank']} {row['contender_share']:.1f}%{'*' if row['serious'] else ''}")
        lines.append(cells)
    if args.markdown:
        print("| " + " | ".join(head) + " |")
        print("|" + "---|" * len(head))
        for cells in lines:
            print("| " + " | ".join(cells) + " |")
    else:
        widths = [max(len(str(r[i])) for r in [head] + lines) for i in range(len(head))]
        for cells in [head] + lines:
            print("  ".join(str(c).ljust(w) for c, w in zip(cells, widths)))
    if args.team:
        for row in table[by_abbrev[args.team.upper()]]:
            print(f"\n{args.team.upper()} {row['season']}: strength {row['strength']}")
            for name, worth, here in row.get("players", [])[:11]:
                print(f"   {name:28s} {worth:5.1f}  {'' if here >= 1 else f'(kept {here:.0%})'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
