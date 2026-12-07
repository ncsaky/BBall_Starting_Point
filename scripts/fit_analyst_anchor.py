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

Who gets one: the players whose fit target is analyst-led (scripts/fit_impact_value.blended_targets: an analyst
rank, 200+ minutes of 2025-26 LEBRON, not a 2025 draftee, and not ranked below his impact for age or availability),
and some players on no list (below). Everyone else, every made-up player and every draftee: none.

Players on no list (RATINGS-UNLISTED-1204; user, 2026-12-04, on Porzingis rating 12th: "Yes, apply it"). Leaving a
player off all three lists counted as no opinion, so impact alone could put him among the league's best. It now counts
as ranked just outside the listed players: their level is the impact of the next player after as many as the lists
rank (analyst_values). A player on no list whose impact AND skills both rate him above that level is pulled toward it
with the same 60% weight. It only ever lowers: neither side of his value goes up. Players 35 or older stay impact only
(analysts discount age). Low minutes do not exempt him, unlike a listed player: three lists and 200+ analyst places
leaving him out is the evidence, and the exemption would have left Porzingis (769 minutes) untouched.

One limit (R5-RANKINGS, 2026-12-04): the correction never moves a player away from the analysts. The target is 60%
analysts and 40% impact, so a player whose skills already rated him below the analysts' level, but whose measured impact
is far lower still, was pushed further down by a correction meant to bring him closer (Jaden McDaniels: analysts' level
3.19, 2.49 from his skills, corrected to 2.10). For those players the side carrying the wrong-way move is scaled back
until offense and defense cancel out (not_away).

Defense follows the analysts' defender list (STAR-DEFENSE-1206; user, 2026-12-06: rely on analyst and reputable source
opinions for defense, "not just these skewed advanced statistics"). The three overall lists rank players, not their
defense, so the split of an analyst-ranked player's target used to come from multi-year D-LEBRON alone: Jokic's
defense sat with the league's best defenders while every analyst ranking of defenders leaves him out. The split now
takes the defense side from an analyst defender ranking (DEFENSE_RANKINGS: The Sporting News' top 100 defenders,
2026-27, Stephen Noh), placed on the impact scale the same way as the overall order (the list's Nth player gets the Nth
best multi-year D-LEBRON in the fit sample) and blended with his own D-LEBRON at the same ANALYST_WEIGHT. A player the
list leaves out counts as ranked just outside it, which only ever lowers: his defense target is the old one (his
D-LEBRON plus his share of the overall gap) but no higher than that level, blended in the same way when his own
D-LEBRON is above it. Offense takes the rest, so the overall target, and the overall rating, is unchanged.

In that split a short season counts by its minutes (STAR-DEFENSE-1206). One injury-shortened season moved the 2025-26
multi-year D-LEBRON a long way: Antetokounmpo's fell from the 92nd percentile to the 59th on 1,039 minutes while his
other 2025-26 defensive measures stayed near the 89th. For the defense side (his own D-LEBRON and the list levels), a
player with under FULL_SEASON_MINUTES in 2025-26 takes his 2024-25 multi-year value for the missing share (weight =
minutes / FULL_SEASON_MINUTES on 2025-26), when he has one. Overall targets, and who gets a correction, are unchanged.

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

VERSION = "analyst_anchor_v4_defense_list_2026_12_06"
DEFENSE_RANKINGS = "data/research/analyst_defense_rankings_2026.json"
FULL_SEASON_MINUTES = 2000.0
PREVIOUS_SEASON = "2024-25"


def season_blend(value: float, minutes: float, previous: float | None) -> float:
    """A short 2025-26 season counts by its minutes; the previous season's multi-year value fills the rest."""
    if previous is None or minutes >= FULL_SEASON_MINUTES:
        return value
    weight = minutes / FULL_SEASON_MINUTES
    return weight * value + (1.0 - weight) * previous


def defense_ranks(players) -> dict[str, int]:
    """Player id -> rank on the analysts' defender list (players it names)."""
    sys.path.insert(0, str(ROOT / "scripts" / "research"))
    from ratings_consensus import norm, strip_suffix
    ranks = {}
    for row in json.loads((ROOT / DEFENSE_RANKINGS).read_text())["ranks"]:
        key = norm(row.get("game_name") or row["name"])
        ranks.setdefault(key, row["rank"])
        ranks.setdefault(strip_suffix(key), row["rank"])
    out = {}
    for player in players:
        key = norm(player["name"])
        rank = ranks.get(key, ranks.get(strip_suffix(key)))
        if rank:
            out[player["id"]] = rank
    return out


def defense_levels(rows, ranks, impact) -> tuple[dict[int, float], float]:
    """Row index -> the multi-year D-LEBRON his place on the defender list stands for (the list's n-th player in the
    fit sample gets the n-th best), and the level just outside the list. impact: player id -> D-LEBRON."""
    best = sorted((impact[r[0]] for r in rows), reverse=True)
    listed = sorted((i for i, r in enumerate(rows) if r[0] in ranks), key=lambda i: (ranks[rows[i][0]], -impact[rows[i][0]]))
    return {i: best[n] for n, i in enumerate(listed)}, best[len(listed)]


def defense_target(real_defense: float, old_target: float, level: float | None, outside: float) -> float:
    """His defense target: toward his place on the defender list, or for a player it leaves out, no higher than the
    level just outside it (blended toward that level when his own D-LEBRON is above it)."""
    if level is not None:
        return real_defense + fiv.ANALYST_WEIGHT * (level - real_defense)
    cap = outside if real_defense <= outside else real_defense + fiv.ANALYST_WEIGHT * (outside - real_defense)
    return min(old_target, cap)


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


def unlisted_gap(offense: float, defense: float, target_offense: float, target_defense: float
                 ) -> tuple[float, float] | None:
    """The correction (offense, defense) for a player on no list, from his skills' value (offense, defense) to his
    target: None unless it lowers him overall; a side that would go up stays, and the other carries the whole drop."""
    gap_offense, gap_defense = target_offense - offense, target_defense - defense
    net = gap_offense + gap_defense
    if net >= 0:
        return None
    if gap_offense > 0:
        return 0.0, net
    if gap_defense > 0:
        return net, 0.0
    return gap_offense, gap_defense


def build() -> dict:
    canonical = load_app_canonical(ROOT)
    install_inputs_model(canonical, ROOT, replay_last_season=True)   # 2025-26-level inputs, as the targets are
    traits = trait_values_by_player(canonical)
    players = {p["id"]: p for p in canonical["players"]}
    table = be.collect_values(ROOT, set(fiv.TARGETS.values()))
    analyst = fiv.analyst_ranks(players.values())
    rows = []
    defense_impact: dict[str, float] = {}     # 2025-26 multi-year D-LEBRON, a short season counted by its minutes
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
            before = table.get((PREVIOUS_SEASON, fiv.TARGETS["defense"]), {}).get(pid)
            defense_impact[pid] = season_blend(values["defense"], minutes, before[0] if before else None)
            profile = offensive_profile(canonical, player, traits[pid])
            rows.append((pid, player["name"], predictor_row(traits[pid], player, profile, effective_inputs(canonical, pid)),
                         values, minutes, float(player.get("age") or 27.0)))
    targets, beta_o = fiv.blended_targets(rows, analyst, fiv.ANALYST_WEIGHT)
    analyst_level = fiv.analyst_values(rows, analyst)
    defense_rank = defense_ranks(players.values())
    defense_level, defense_outside = defense_levels(rows, defense_rank, defense_impact)
    totals = sorted((r[3]["offense"] + r[3]["defense"] for r in rows), reverse=True)
    outside = totals[len(analyst_level)]     # "just outside the lists"
    fit = load_fit(ROOT)
    out = {}
    for index, (row, (target_o, target_d, note)) in enumerate(zip(rows, targets)):
        pid, name, real, age = row[0], row[1], row[3], row[5]
        total = real["offense"] + real["defense"]
        unlisted = pid not in analyst and age < fiv.AGE_DISCOUNT and total > outside
        if not (unlisted or (note or "").startswith("analyst")):
            continue
        pred = {}
        for side in ("offense", "defense"):
            c = fit["coefficients"][side]
            pred[side] = c["intercept"] + sum(w * (v - m) / s for w, v, m, s in zip(c["weights"], row[2], c["mean"], c["sd"]))
        if unlisted:
            drop = fiv.ANALYST_WEIGHT * (outside - total)
            gap = unlisted_gap(pred["offense"], pred["defense"], real["offense"] + drop * beta_o,
                               real["defense"] + drop * (1 - beta_o))
            if gap and pred["offense"] + pred["defense"] > outside:
                out[pid] = {"name": name, "analyst_rank": None, "target_note": "on no list: just outside the lists",
                            "offense": round(gap[0], 4), "defense": round(gap[1], 4)}
            continue
        offense, defense = not_away(target_o - pred["offense"], target_d - pred["defense"],
                                    pred["offense"] + pred["defense"], analyst_level[index])
        # Defense follows the defender list; offense keeps the overall gap (see the docstring).
        split_was = [round(offense, 4), round(defense, 4)]
        total_gap = offense + defense
        defense = defense_target(defense_impact[pid], target_d, defense_level.get(index), defense_outside) - pred["defense"]
        offense = total_gap - defense
        out[row[0]] = {"name": row[1], "analyst_rank": round(analyst[row[0]], 1), "target_note": note,
                       "defense_rank": defense_rank.get(pid), "split_from_lebron": split_was,
                       "offense": round(offense, 4), "defense": round(defense, 4)}
    return {"version": VERSION, "fit_version": fit.get("version"), "season": fiv.SEASON, "first_season": "2026-27",
            "outside_lists_level": round(outside, 4), "defense_rankings": DEFENSE_RANKINGS,
            "outside_defense_list_level": round(defense_outside, 4),
            "method": "scripts/fit_analyst_anchor.py docstring", "players": out}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    result = build()
    rows = sorted(result["players"].values(), key=lambda e: e["offense"] + e["defense"])
    print(len(rows), "players,", sum(e["analyst_rank"] is None for e in rows), "of them on no list")
    for e in rows[:12] + rows[-12:]:
        print(f"  {e['name'][:24]:25} analysts {e['analyst_rank'] or 0:5.1f}  pull {e['offense'] + e['defense']:+.2f} "
              f"(offense {e['offense']:+.2f}, defense {e['defense']:+.2f})")
    if args.write:
        (ROOT / ANCHOR_FILE).write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
        print("wrote", ANCHOR_FILE)


if __name__ == "__main__":
    main()
