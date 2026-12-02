#!/usr/bin/env python3
"""TEAM-STRENGTH-1202: a hands-off Stage 2 run that keeps copies of the league for testing team-strength estimates.

Plays --seasons seasons with scripts/s2_multiseason.py (games logged to games.jsonl.gz) and writes the save, gzipped,
to <out>/snapshots/ at three points a season:

* ``<season>_opening.json.gz``: opening night, the moment the season's win forecast is set (in memory, before the
  first game), the inputs every opening-night estimate sees.
* ``<season>_dec.json.gz`` and ``<season>_feb.json.gz``: the first checkpoint on or after Dec 20 and Feb 10 (after the
  trade deadline), with that day's injuries, for "rest of the season" checks.

Read them back with ``json.load(gzip.open(path))`` and ``save.canonical_with_save(load_app_canonical(ROOT), save)``.

  PYTHONPATH=src .venv/bin/python scripts/research/team_strength_census.py --out output/tsc-a --seed 20261202
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))


def dump(save: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8", compresslevel=6) as handle:
        json.dump({k: v for k, v in save.items() if not str(k).startswith("_")}, handle,
                  separators=(",", ":"), default=str)
    print(f"   [snapshot] {path.name} {path.stat().st_size / 1e6:.1f} MB", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True)
    parser.add_argument("--seed", type=int, default=20261202)
    parser.add_argument("--team", default="BKN")
    parser.add_argument("--seasons", type=int, default=4)
    parser.add_argument("--engine", default="default")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    snaps = out / "snapshots"

    import s2_multiseason as s2
    import ten_season_soak as soak
    from nba_gm_data import save as save_module

    original_expectations = save_module.set_season_expectations

    def set_season_expectations(canonical: dict[str, Any], save: dict[str, Any]) -> None:
        season = str((save.get("meta") or {}).get("season") or "")
        had = season in (save.get("staff_season_expectations") or {})
        original_expectations(canonical, save)
        if not had and season in (save.get("staff_season_expectations") or {}):
            try:
                dump(save, snaps / f"{season}_opening.json.gz")
            except Exception as exc:  # noqa: BLE001 - harness: a failed snapshot must not stop the run
                print(f"   [snapshot] failed: {exc!r}", flush=True)

    save_module.set_season_expectations = set_season_expectations

    original_action = soak.SoakRunner.action
    taken: set[str] = set()

    def action(self: Any, name: str, **payload: Any) -> dict[str, Any]:
        result = original_action(self, name, **payload)
        if self.payload.get("save_path") and name.startswith("advance_"):
            save = self.load()
            state, season = save["state"], str(save["meta"]["season"])
            if state.get("phase") == "regular_season":
                day = str(state.get("current_date") or "")
                start = int(season[:4])
                for tag, threshold in (("dec", f"{start}-12-20"), ("feb", f"{start + 1}-02-10")):
                    key = f"{season}_{tag}"
                    if key not in taken and day >= threshold:
                        taken.add(key)
                        dump(save, snaps / f"{key}.json.gz")
        return result

    soak.SoakRunner.action = action
    return s2.run(argparse.Namespace(engine=args.engine, seasons=args.seasons, seed=args.seed, team=args.team,
                                     checkpoint_days=31, out=str(out)))


if __name__ == "__main__":
    raise SystemExit(main())
