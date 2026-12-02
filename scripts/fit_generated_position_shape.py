#!/usr/bin/env python3
"""Fit draft.PROSPECT_POSITION_SHAPE: how drafted players' converted draft profiles sit off real players by position.

A made-up (drafted) player's inputs come from the real players nearest him in ability, position and his converted
draft profile (the fifteen legacy traits draft.nba_trait_values_from_prospect makes from his prospect values). Those
converted profiles had the wrong shape by position: made-up big men's offensive rebounding sat 14 points above their
ability against 30 for real bigs, rim deterrence 14 against 33, while their handle and shooting sat far below real bigs'
(S2-BIGS-MINUTES, 2026-12-01). So made-up bigs were matched with real players who crash and protect the rim far less,
and the league's offensive-rebound share slid as they took over.

For each position family (guard, wing, big as input_estimator._position defines them) and trait, this prints
    (real mean of trait minus ability - real mean of all traits minus ability)
  - (made-up mean of trait minus ability - made-up mean of all traits minus ability)
over the real reference players and the top 60 prospects of fresh generated classes (the shift switched off). Each
row of the table sums to zero: it moves what a made-up player is good at to real players' shape for his position and
leaves his overall level unchanged (a level lift for bigs matched their skill grades to real bigs' but pushed made-up
picks 11-30 past the real draft-outcome bands in tests/test_prospect_realism.py). Real college and international prospects (the 2027-29 classes) get their own table: their\ncollege-based profiles sit off in different amounts. Paste the printed tables into draft.PROSPECT_POSITION_SHAPE.

    PYTHONPATH=src .venv/bin/python scripts/fit_generated_position_shape.py [--years 2030,...] [--seeds 4] [--top 60]
"""
from __future__ import annotations

import argparse
import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data import draft, input_estimator as ie  # noqa: E402
from nba_gm_data.resource_paths import game_resource_root  # noqa: E402

FAMILIES = ("guard", "wing", "big")


def real_offsets() -> dict[tuple[str, str], list[float]]:
    rows: dict[tuple[str, str], list[float]] = {}
    for _, player, ability, traits, _ in ie._real_reference_players(str(game_resource_root())):
        for key, value in traits.items():
            rows.setdefault((ie._position(player), key), []).append(value - ability)
    return rows


def prospect_offsets(origin: str, years: list[str], seeds: int, top: int) -> dict[tuple[str, str], list[float]]:
    """Converted trait minus ability for one origin's prospects, with the correction switched off. Made-up prospects:
    the top `top` of fully generated classes; real prospects: every real one in the classes that hold them."""
    saved = draft.PROSPECT_POSITION_SHAPE
    draft.PROSPECT_POSITION_SHAPE = {}
    try:
        rows: dict[tuple[str, str], list[float]] = {}
        for year in years:
            for seed in range(1, seeds + 1):
                records = draft.generate_draft_class_records(year, seed=seed, talent_model=True,
                                                             real_prospects=origin == "real_prospect")
                values: dict[str, dict[str, float]] = {}
                for trait in records["draft_prospect_traits"]:
                    values.setdefault(trait.prospect_id, {})[trait.trait_key] = trait.value
                for prospect in sorted(records["draft_prospects"], key=lambda p: p.rank)[:top]:
                    plain = {"source_ids": list(prospect.source_ids)}
                    if draft.prospect_origin(plain) != origin:
                        continue
                    converted = draft.nba_trait_values_from_prospect(
                        values[prospect.id], prospect.current_ability, prospect.potential, prospect.position,
                        prospect.archetype, talent_model=True, origin=origin)
                    family = ie._position({"position": prospect.position})
                    for key, value in converted.items():
                        rows.setdefault((family, key), []).append(value - prospect.current_ability)
        return rows
    finally:
        draft.PROSPECT_POSITION_SHAPE = saved


# Left as the generator makes it: stamina sets conditioning (P11), which for real players is measured from their own
# minutes per game (correlation .91 over 138 real players with 30+ games), so it carries their role. Made-up players have
# no minutes to measure; the generator's high stamina leaves them about 2 points of conditioning above real players of
# the same ability, and made-up team leaders still play about a minute a game less than real ones. Matching stamina to
# real players' shape would cost made-up players another 3 points of conditioning; that belongs with a fix that ties
# conditioning to the workload a player carries (S2-BIGS-MINUTES report). The other traits sum to zero among themselves.
EXCLUDED = ("stamina_cardio",)


def table(real: dict, made: dict, label: str) -> None:
    keys = sorted({key for _, key in made})
    print(f'    "{label}": {{')
    for family in FAMILIES:
        real_mean = st.fmean(st.fmean(real[(family, k)]) for k in keys)
        made_mean = st.fmean(st.fmean(made[(family, k)]) for k in keys)
        shifts = {k: (st.fmean(real[(family, k)]) - real_mean) - (st.fmean(made[(family, k)]) - made_mean)
                  for k in keys}
        others = [k for k in keys if k not in EXCLUDED]
        offset = st.fmean(shifts[k] for k in others)
        shifts = {k: 0.0 if k in EXCLUDED else shifts[k] - offset for k in keys}
        body = ", ".join(f'"{k}": {v:.1f}' for k, v in shifts.items())
        print(f'        "{family}": {{{body}}},')
        print(f"        # {len(made[(family, keys[0])])} prospects, {len(real[(family, keys[0])])} real players; "
              f"mean trait minus ability {made_mean:+.1f} prospects, {real_mean:+.1f} real")
    print("    },")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--years", default="2030,2031,2032,2033,2034", help="fully generated classes")
    parser.add_argument("--real-years", default="2027,2028,2029", help="classes holding real prospects")
    parser.add_argument("--real-prospects", action="store_true", help="also print the real prospects' offsets")
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--top", type=int, default=60)
    args = parser.parse_args()
    real = real_offsets()
    print("PROSPECT_POSITION_SHAPE = {")
    table(real, prospect_offsets("generated", args.years.split(","), args.seeds, args.top), "generated")
    if args.real_prospects:
        # Measured only: draft.PROSPECT_POSITION_SHAPE leaves real prospects uncorrected (see the comment there).
        table(real, prospect_offsets("real_prospect", args.real_years.split(","), args.seeds, args.top), "real_prospect")
    print("}")


if __name__ == "__main__":
    main()
