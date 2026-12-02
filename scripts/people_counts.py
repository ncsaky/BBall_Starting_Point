#!/usr/bin/env python3
"""PLAYERS-AS-PEOPLE: count what the mood ladder and the AI front offices did in a save, season by season, against the
design's reference table (docs/agents/tasks/players-as-people-design.md), plus each team's name as a place to play.

  PYTHONPATH=src .venv/bin/python scripts/people_counts.py output/people-run/   # a run folder or a save file
  ... --out output/people-run/people_counts.json

Seasons run July to June. Reads only the save.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

TARGETS = {"public_complaints": "8-15", "public_requests": "3-6", "star_public_requests": "0-2", "sit_outs": "0-1",
           "user_private": "2-5", "user_public": "0-2"}


def season_of(day: str) -> str:
    year, month = int(day[:4]), int(day[5:7])
    start = year if month >= 7 else year - 1
    return f"{start}-{str(start + 1)[-2:]}"


def find_save(path: Path) -> Path:
    if path.is_file():
        return path
    candidates = [p for p in path.rglob("*.json") if "phase_saves" not in p.parts and p.stat().st_size > 5_000_000]
    if not candidates:
        raise SystemExit(f"no save found under {path}")
    return max(candidates, key=lambda p: p.stat().st_size)


def counts(save: dict) -> dict:
    people = save.get("player_people") or {}
    seasons: dict[str, Counter] = defaultdict(Counter)
    for event in people.get("events") or []:
        day = str(event.get("date") or "")
        if not day:
            continue
        c = seasons[season_of(day)]
        user = bool(event.get("user_team"))
        kind, to, public = event.get("kind"), event.get("to"), bool(event.get("public"))
        if kind == "calmer":
            c["calmer"] += 1
            continue
        if to == "restless":
            c["private_grumbles"] += 1
            c["user_private"] += user
        elif to == "unhappy":
            c["public_complaints"] += 1
            c["user_public"] += user
            c[f"complaint_{event.get('concern')}"] += 1
        elif to == "wants_out":
            if kind == "request_public" or (public and kind in {"up", "skipped"}):
                c["public_requests"] += 1
                c["star_public_requests"] += event.get("level") == "star"
                c["user_public"] += user
            if kind != "request_public":
                c["requests"] += 1
                c["user_requests"] += user
                c[f"request_{event.get('concern')}"] += 1
            if kind == "skipped":
                c["skipped_steps"] += 1
    for row in (people.get("league") or {}).get("log") or []:
        c = seasons[season_of(str(row.get("date")))]
        c[f"ai_{row.get('kind')}"] += 1
        if row.get("kind") == "suspended" and row.get("first"):
            c["sit_outs"] += 1
        if row.get("kind") == "listed":
            c[f"ai_listed_{row.get('why')}"] += 1
    for item in save.get("news_items") or []:
        if item.get("kind") in {"player_mood", "team_place"} and item.get("date"):
            seasons[season_of(item["date"])][f"news_{item['kind']}"] += 1
    place = (people.get("place") or {}).get("teams") or {}
    words = Counter()
    from nba_gm_data.team_place import word
    table = []
    for team_id, row in sorted(place.items(), key=lambda kv: -float(kv[1].get("value") or 50)):
        words[word(float(row.get("value") or 50))] += 1
        table.append({"team": team_id, "value": row.get("value"), "word": word(float(row.get("value") or 50)),
                      "winning": row.get("winning"), "development": row.get("development"), "conduct": row.get("conduct"),
                      "recent": [e.get("why") for e in (row.get("log") or [])[-3:]]})
    why = Counter()
    for row in place.values():
        for entry in row.get("log") or []:
            text = str(entry.get("why") or "")
            why["promise" if "promise" in text else "asked out" if "asked out" in text else "new deal" if "new deal" in text
                else "quick trade" if "soon after" in text else "signed happy" if "happy" in text else text] += 1
    return {"targets": TARGETS, "seasons": {s: dict(c) for s, c in sorted(seasons.items())},
            "place_words": dict(words), "place_moves": dict(why), "place_table": table,
            "pressure_list_now": len(save.get("ai_trade_pressure_player_ids") or []),
            "news_recent": [n["headline"] for n in (save.get("news_items") or []) if n.get("kind") == "player_mood"][-40:]}


def monthly_cost(save: dict) -> dict:
    """Processor seconds for one month of each people check on this save (month gates reset on a copy)."""
    import copy
    import time
    from nba_gm_data.league_moods import ai_month
    from nba_gm_data.player_people import monthly_moods
    from nba_gm_data.save import canonical_with_save
    from nba_gm_data.storage import JSON_FILENAME, load_universe_json
    root = Path(__file__).resolve().parents[1]
    canonical = load_universe_json(root / "data" / "canonical" / JSON_FILENAME)
    active = canonical_with_save(canonical, save)
    trial = copy.deepcopy(save)
    day = "2099-01-01"
    from nba_gm_data import save as save_module
    save_module_phase = save_module.phase_for_date
    save_module.phase_for_date = lambda value: "regular_season"
    out = {}
    try:
        for name, call, gate in (("ladder", monthly_moods, ("ladder_month",)), ("ai_front_offices", ai_month, ("league", "month")),
                                 ("place", None, ("place", "month"))):
            book = trial["player_people"]
            for key in gate[:-1]:
                book = book.setdefault(key, {})
            book.pop(gate[-1], None)
            if call is None:
                from nba_gm_data.team_place import monthly_place as call
            start = time.process_time()
            call(active, trial, day)
            out[name] = round(time.process_time() - start, 3)
    finally:
        save_module.phase_for_date = save_module_phase
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("path")
    parser.add_argument("--out")
    parser.add_argument("--time", action="store_true", help="also time one month of the people checks on this save")
    args = parser.parse_args()
    path = find_save(Path(args.path))
    save = json.loads(path.read_text(encoding="utf-8"))
    result = {"save": str(path), **counts(save)}
    if args.time:
        result["monthly_seconds"] = monthly_cost(save)
    text = json.dumps(result, indent=1, default=str)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
