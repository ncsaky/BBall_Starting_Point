#!/usr/bin/env python3
"""Each analyst-ranked player's pull toward the analysts (RATINGS-PLAYTEST-1202; user, 2026-12-02: "pull both of those
teams towards the analysts ... you'll have to do their players individually").

The value formula (impact_value, fitted by scripts/fit_impact_value.py) aims at a target that is 60% the analysts'
order (ESPN NBA Rank, The Ringer top 100, the Nerd Sesh redraft) and 40% Basketball Index multi-year LEBRON, but it
can only reach it through the player's skill inputs. For players the analysts rank, it misses by up to 1.5 points per
100 possessions (Brunson aimed at 14th, reached 38th; Banchero 32nd -> 119th; Suggs 82nd -> 29th). This script
stores, per analyst-ranked player, the gap between that target and the formula's value at his 2025-26 inputs, split
into offense and defense. Since RATINGS-BASE-1202 (user, 2026-12-02: fix the starting ratings, not a pull that fades)
scripts/fit_base_rating_corrections.py turns each gap into a shift of his starting skills; nothing is added to the value.
The gaps are measured against the evidence-built inputs, so this script switches the starting-skill corrections off.

Who gets one: exactly the players whose fit target is analyst-led (scripts/fit_impact_value.blended_targets: an
analyst rank, 200+ minutes of 2025-26 LEBRON, not a 2025 draftee, and not ranked below his impact for age or
availability). Everyone else, every made-up player and every draftee: none.

One limit (R5-RANKINGS, 2026-12-04): the correction never moves a player away from the analysts. The target is 60%
analysts and 40% impact, so a player whose skills already rated him below the analysts' level, but whose measured impact
is far lower still, was pushed further down by a correction meant to bring him closer (Jaden McDaniels: analysts' level
3.19, 2.49 from his skills, corrected to 2.10). For those players the side carrying the wrong-way move is scaled back
until offense and defense cancel out (not_away).

Needs the local Basketball Index store and the analysts' lists (output/ratings-consensus/raw); the result is committed.

    PYTHONPATH=src .venv/bin/python scripts/fit_analyst_anchor.py [--write]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

os.environ["NBA_GM_BASE_CORRECTIONS"] = "0"     # the gap is measured against the evidence-built inputs

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import fit_impact_value as fiv  # noqa: E402
from nba_gm_data import bbi_evidence as be  # noqa: E402
from nba_gm_data.app_actions import load_app_canonical  # noqa: E402
from nba_gm_data.impact_value import ANCHOR_FILE, load_fit, predictor_row  # noqa: E402
from nba_gm_data.offense import offensive_profile  # noqa: E402
from nba_gm_data.ratings_model import effective_inputs, install_inputs_model  # noqa: E402
from nba_gm_data.save import trait_values_by_player  # noqa: E402

VERSION = "analyst_anchor_v2_2026_12_04"


def not_away(offense: float, defense: float, skills_value: float, analyst_value: float) -> tuple[float, float]:
    """The correction (offense, defense), limited so that its sum never takes a player further from the analysts'
    level than his own skills put him. The side moving him the wrong way gives up the excess."""
    net = offense + defense
    if net * (analyst_value - skills_value) >= 0:
        return offense, defense
    sign = 1.0 if net > 0 else -1.0
    wrong = sum(max(0.0, sign * x) for x in (offense, defense))
    keep = 1.0 - abs(net) / wrong
    return (offense * keep if sign * offense > 0 else offense), (defense * keep if sign * defense > 0 else defense)


def build() -> dict:
    canonical = load_app_canonical(ROOT)
    install_inputs_model(canonical, ROOT, replay_last_season=True)   # 2025-26-level inputs, as the targets are
    traits = trait_values_by_player(canonical)
    players = {p["id"]: p for p in canonical["players"]}
    table = be.collect_values(ROOT, set(fiv.TARGETS.values()))
    analyst = fiv.analyst_ranks(players.values())
    rows = []
    for pid, player in players.items():
        if pid not in traits:
            continue
        values, minutes = {}, 0.0
        for side, metric in fiv.TARGETS.items():
            cell = table.get((fiv.SEASON, metric), {}).get(pid)
            if cell:
                values[side] = cell[0]
                minutes = max(minutes, cell[1])
        if len(values) == 2 and minutes >= 200 and (player.get("draft_year") or 0) < fiv.ROOKIE_DRAFT_YEAR:
            profile = offensive_profile(canonical, player, traits[pid])
            rows.append((pid, player["name"], predictor_row(traits[pid], player, profile, effective_inputs(canonical, pid)),
                         values, minutes, float(player.get("age") or 27.0)))
    targets, _beta = fiv.blended_targets(rows, analyst, fiv.ANALYST_WEIGHT)
    analyst_level = fiv.analyst_values(rows, analyst)
    fit = load_fit(ROOT)
    out = {}
    for index, (row, (target_o, target_d, note)) in enumerate(zip(rows, targets)):
        if not (note or "").startswith("analyst"):
            continue
        pred = {}
        for side in ("offense", "defense"):
            c = fit["coefficients"][side]
            pred[side] = c["intercept"] + sum(w * (v - m) / s for w, v, m, s in zip(c["weights"], row[2], c["mean"], c["sd"]))
        offense, defense = not_away(target_o - pred["offense"], target_d - pred["defense"],
                                    pred["offense"] + pred["defense"], analyst_level[index])
        out[row[0]] = {"name": row[1], "analyst_rank": round(analyst[row[0]], 1), "target_note": note,
                       "offense": round(offense, 4), "defense": round(defense, 4)}
    return {"version": VERSION, "fit_version": fit.get("version"), "season": fiv.SEASON, "first_season": "2026-27",
            "method": "scripts/fit_analyst_anchor.py docstring", "players": out}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    result = build()
    rows = sorted(result["players"].values(), key=lambda e: e["offense"] + e["defense"])
    print(len(rows), "analyst-ranked players")
    for e in rows[:12] + rows[-12:]:
        print(f"  {e['name'][:24]:25} analysts {e['analyst_rank']:5.1f}  pull {e['offense'] + e['defense']:+.2f} "
              f"(offense {e['offense']:+.2f}, defense {e['defense']:+.2f})")
    if args.write:
        (ROOT / ANCHOR_FILE).write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
        print("wrote", ANCHOR_FILE)


if __name__ == "__main__":
    main()
