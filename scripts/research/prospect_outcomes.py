"""How good do drafted prospects become in the game? Develops whole draft classes with the season's own monthly
development and records each player's overall (the number on his card) every summer.

    PYTHONPATH=src:scripts/research .venv/bin/python scripts/research/prospect_outcomes.py --years 2027,2028 \
        --seeds 1,2 --dev-seeds 11,12 --out output/prospect-outcomes/a.json
"""
from __future__ import annotations

import argparse
import json
import time
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace

import prospect_realism as pr
from nba_gm_data import draft, ratings_model, save
from nba_gm_data.impact_value import display_rating, player_impact
from nba_gm_data.prospect_cards import prospect_rating_projection
from nba_gm_data.schema import to_plain

SEASONS = 9
_summary_card = pr.card


def card(league, pid):
    """The league-rank summary (minutes come from it), plus the overall the user sees."""
    out = _summary_card(league, pid)
    player = save.players_by_id_index(league)[pid]
    out["shown"] = round(display_rating("overall", player_impact(league, player)["overall"]), 2)
    out["minutes"] = player.get("minutes_projection")
    return out


def build(year: int, seed: int):
    league = json.loads(pr.UNIVERSE.read_text())
    teams = sorted(t["id"] for t in league["teams"])
    records = to_plain(draft.generate_draft_class_records(str(year), seed, talent_model=True, real_prospects=True))
    traits_by = defaultdict(list)
    for trait in records["draft_prospect_traits"]:
        traits_by[trait["prospect_id"]].append(trait)
    rows = []
    for pick, prospect in enumerate(sorted(records["draft_prospects"], key=lambda p: int(p["rank"])), start=1):
        team = {"id": teams[(pick * 7 + seed + year) % len(teams)], "abbrev": "GEN"}
        onboarding = {"draft_year": str(year), "overall_pick": pick, "name": prospect["name"],
                      "source_ids": prospect.get("source_ids")}
        player = draft.rookie_player_record(onboarding, prospect, team, SimpleNamespace(id=f"c_{year}_{seed}_{pick}"))
        player["id"] = f"gen_{year}_{seed}_{pick:02d}"
        player["team_id"] = team["id"]
        league["players"].append(player)
        league["traits"].extend(draft.rookie_trait_records(player, prospect, traits_by[prospect["id"]]))
        prior = prospect.get("scouting_prior") or {}
        rows.append({"id": player["id"], "year": year, "seed": seed, "pick": pick, "age": float(player["age"]),
                     "position": prospect["position"], "current": prospect["current_ability"],
                     "potential": prospect["potential"], "public": prior.get("potential", prospect["potential"]),
                     "prospect": prospect, "traits": traits_by[prospect["id"]]})
    ratings_model.install_inputs_model(league, pr.ROOT)
    for row in rows:
        prospect, traits = row.pop("prospect"), row.pop("traits")
        view = {**league, "draft_prospects": [prospect], "draft_prospect_traits": traits}
        row["preview"] = prospect_rating_projection(view, prospect, {}, 100)["now"]
    return league, rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", default="2027")
    parser.add_argument("--seeds", default="1")
    parser.add_argument("--dev-seeds", default="11")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    pr.card = card
    thresholds = pr.league_thresholds(pr.load_league("inputs"))
    started, out = time.time(), []
    for year in map(int, args.years.split(",")):
        for seed in map(int, args.seeds.split(",")):
            league, rows = build(year, seed)
            print(year, seed, "built", round(time.time() - started, 1), "s", flush=True)
            for dev in map(int, args.dev_seeds.split(",")):
                history = pr.develop(league, rows, thresholds, SEASONS, dev)["history"]
                for row in rows:
                    path = history[row["id"]]
                    out.append({**row, "dev": dev, "path": [h["shown"] for h in path],
                                "minutes": [h["minutes"] for h in path], "summary": [round(h["overall"], 1) for h in path]})
                print(year, seed, dev, round(time.time() - started, 1), "s", flush=True)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out))


if __name__ == "__main__":
    main()
