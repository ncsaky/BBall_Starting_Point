#!/usr/bin/env python3
"""STAR-FA-PRICES: replay one summer's free agency from a hands-off run's snapshot with today's code.

Copies a ``free_agency`` snapshot from ``season_almanac_run.py`` into ``--out``, runs the market to its end and on to
the September roster pass (as the run does: ``advance_free_agency`` mode end, then ``advance_save`` to the next event),
and writes the save back as ``<out>/snapshots/NN_<season>_training_camp_<date>.json.gz`` and a preseason copy, so
``star_fa_report.py <out>`` reads it like a run.

  PYTHONPATH=src .venv/bin/python scripts/star_fa_replay.py output/star-fa-before/snapshots/17_2027-28_free_agency_2028-06-30.json.gz \\
      --out output/star-fa-replay-2028 [--seed 20261126] [--team BKN]
"""
from __future__ import annotations

import argparse
import gzip
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("snapshot")
    parser.add_argument("--out", required=True)
    parser.add_argument("--seed", type=int, default=20261126)
    parser.add_argument("--team", default="BKN")
    parser.add_argument("--history-from", help="the run's saves/ folder: its history database and season archives "
                                               "are copied next to the replayed save (the save refuses to load without them)")
    args = parser.parse_args()
    from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
    from nba_gm_data.save import load_save
    out = Path(args.out).resolve()
    saves = out / "saves"
    snaps = out / "snapshots"
    saves.mkdir(parents=True, exist_ok=True)
    snaps.mkdir(parents=True, exist_ok=True)
    save_path = saves / "s2ms_current.json"
    if args.history_from:
        # The run's save name (s2ms_current, or s2ms_stage2 for a Stage 2 run): the history file is named after it.
        named = sorted(Path(args.history_from).glob("*.json"))
        if named:
            save_path = saves / named[0].name
        for extra in Path(args.history_from).iterdir():
            if extra.name.endswith((".history.sqlite3", ".json.gz")) and extra.name.startswith(save_path.stem):
                shutil.copy(extra, saves / extra.name)
    with gzip.open(args.snapshot, "rb") as handle:
        save_path.write_bytes(handle.read())
    shutil.copy(args.snapshot, snaps / Path(args.snapshot).name)
    canonical = load_app_canonical(ROOT)

    def act(name: str, **payload):
        return dispatch_app_action(name, {"save_path": str(save_path), **payload}, root=ROOT, save_dir=saves,
                                   canonical=canonical)

    def keep(tag: str) -> None:
        save = load_save(save_path)
        name = f"{tag}_{save['meta']['season']}_{save['state']['phase']}_{save['state']['current_date']}.json.gz"
        with gzip.open(snaps / name, "wb", compresslevel=6) as handle:
            handle.write(save_path.read_bytes())
        print("kept", name, flush=True)

    act("advance_free_agency", team=args.team, mode="end", seed=args.seed)
    keep("90")
    act("advance_save", next_event=True, seed=args.seed)
    keep("91")
    return 0


if __name__ == "__main__":
    sys.exit(main())
