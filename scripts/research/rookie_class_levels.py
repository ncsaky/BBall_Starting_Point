#!/usr/bin/env python3
"""ROOKIE-EVIDENCE-1203: do made-up draft classes enter the league at the level real rookies do?

Day-one ability on one scale (LEBRON points per 100) by pick range: generated classes as the game rates them, the real
2026 class as the game rates it, and real draftees 2009-2025 (what the pre-NBA projection says each was worth if he
played, and what those who played 300+ minutes really did).

    PYTHONPATH=src python3 scripts/research/rookie_class_levels.py [--seeds 1,2,3]
"""
from __future__ import annotations

import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
for p in ("scripts/research", "scripts", "src"):
    sys.path.insert(0, str(ROOT / p))

import build_player_inputs as bpi  # noqa: E402
import prospect_realism as pr  # noqa: E402
import rookie_fit as rf  # noqa: E402
import rookie_fit2 as r2  # noqa: E402
from nba_gm_data.impact_value import player_impact  # noqa: E402


def main() -> None:
    seeds = [int(s) for s in (sys.argv[sys.argv.index("--seeds") + 1] if "--seeds" in sys.argv else "1,2,3").split(",")]
    years = list(range(2027, 2037))
    league, rows = pr.build_generated("inputs", years, seeds)
    gen = {r["id"]: r for r in rows}
    values = {p["id"]: v for p in league["players"] if (v := player_impact(league, p)) is not None}
    universe = {"players": [p for p in league["players"] if p["id"] not in gen]}
    lines = bpi._value_lines(values, universe, ROOT)
    print("value lines (game value = a + b x LEBRON):", lines)

    def ability(pid):
        return tuple((values[pid][s] - lines[s][0]) / lines[s][1] for s in ("offense", "defense"))

    groups: dict[str, list] = {"made-up 2030+": [], "real names 2027-29": [], "real 2026 class": []}
    for pid, r in gen.items():
        if pid in values:
            groups["made-up 2030+" if r["year"] >= 2030 else "real names 2027-29"].append((r["pick"], *ability(pid)))
    for p in universe["players"]:
        pick = p.get("draft_position") or p.get("overall_pick")
        if str(p.get("draft_year")) == "2026" and p["id"] in values and pick and str(pick).isdigit():
            groups["real 2026 class"].append((int(pick), *ability(p["id"])))
    examples, _, _, _ = rf.assemble()
    r2.attach_boards(examples, r2.load_board_history())
    cols = r2.MODELS["college_slot"]
    po, pd = (r2.loyo_pred(examples, f, cols, 30) for f in ("o", "d"))
    groups["2009-25 projected"] = [(e["pick"], po[id(e)][1], pd[id(e)][1]) for e in examples]
    groups["2009-25 projected, all in"] = [(e["pick"], po[id(e)][0], pd[id(e)][0]) for e in examples]
    groups["2009-25 real, 300+ min"] = [(e["pick"], e["o"], e["d"]) for e in examples
                                        if e["o"] is not None and e["minutes"] >= 300]
    bands = [(n, lo, hi) for n, lo, hi in pr.PICK_RANGES]
    for label, fn in (("total", lambda r: r[1] + r[2]), ("offense", lambda r: r[1]), ("defense", lambda r: r[2])):
        print(f"\n{label}: mean (spread), n")
        print("  " + " " * 27 + "".join(f"{b[0]:>20}" for b in bands))
        for name, rs in groups.items():
            cells = []
            for _, lo, hi in bands:
                v = [fn(r) for r in rs if lo <= int(r[0]) <= hi]
                cells.append(f"{st.fmean(v):+.2f} ({st.pstdev(v):.2f}) n{len(v)}" if len(v) > 1 else "-")
            print(f"  {name:<27}" + "".join(f"{c:>20}" for c in cells))


if __name__ == "__main__":
    main()
