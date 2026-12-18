"""PASS 7.1: replay one later summer (the June 2027 re-signing window to training camp: the first summer after the 2026
research window, when the most research rows are still alive) from the same league twice: ``--mode before`` reads the
2026 research rows in every summer (the old behaviour, contract_ai.free_agent_research_applies forced True), ``--mode
after`` is the fixed game. Wraps scripts/cap_room_plan_replay.py (hands-off user team, assistant defaults).

  PYTHONPATH=src NBA_GM_HEADLESS=1 NBA_GM_SAVE_ENGINE=stage2 .venv/bin/python scripts/research/pass71_summer_replay.py \
      --mode after --snapshot output/pass71/summer2027/start.json.gz --history-from output/pass71/summer2027/hist \
      --out output/pass71/summer2027/after --team NYK
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["before", "after"], required=True)
    ap.add_argument("--snapshot", required=True)
    ap.add_argument("--history-from", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--team", default="NYK")
    ap.add_argument("--seed", default="20261126")
    args = ap.parse_args()
    from nba_gm_data import contract_ai
    if args.mode == "before":
        contract_ai.free_agent_research_applies = lambda _season: True
    import cap_room_plan_replay
    sys.argv = ["cap_room_plan_replay.py", args.snapshot, "--history-from", args.history_from, "--out", args.out,
                "--team", args.team, "--seed", args.seed]
    return cap_room_plan_replay.main()


if __name__ == "__main__":
    raise SystemExit(main())
