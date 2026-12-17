"""PASS7-LOCKER-ROOM: a hands-off sim (nobody answers anyone) counting what reaches the user, for the code in PYTHONPATH.
Usage: PYTHONPATH=<src> python scripts/research/pass7_hands_off.py <tag> <days>   (tag names the copy and the result)"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
BASE = ROOT / "output/pass7/saves/p7_was_base.json"
SAVES = ROOT / "output/pass7/saves"
OUT = ROOT / "output/pass7/hands_off"


def main() -> None:
    tag, days = sys.argv[1], int(sys.argv[2])
    from nba_gm_data.app_actions import active_canonical, dispatch_app_action, load_app_canonical
    from nba_gm_data.save import ensure_league_save_defaults, load_save
    from nba_gm_data.save_copy import copy_save
    from nba_gm_data.player_people import mood_score
    import nba_gm_data
    path = SAVES / f"p7_h_{tag}.json"
    copy_save(BASE, path)
    canonical = load_app_canonical(ROOT)
    began = time.time()
    done = 0
    while done < days:                      # a month at a time, as the GUI would
        step = min(30, days - done)
        result = dispatch_app_action("advance_save", {"save_name": path.name, "days": step, "seed": 4242 + done}, root=ROOT, save_dir=SAVES)
        done += step
    save = ensure_league_save_defaults(load_save(path), canonical)
    active = active_canonical(canonical, path)
    people = save.get("player_people") or {}
    events = [e for e in people.get("events") or [] if str(e.get("date")) > "2034-12-07"]
    stages: dict[str, int] = {}
    for e in events:
        stages[str(e.get("stage"))] = stages.get(str(e.get("stage")), 0) + 1
    news = [n for n in save.get("news_items") or [] if str(n.get("date")) > "2034-12-07" and n.get("kind") == "player_mood"]
    inbox = [i for i in save.get("inbox_items") or [] if str(i.get("date")) > "2034-12-07" and i.get("kind") == "player_mood"]
    moods = sorted(round(mood_score(save, p["id"])) for p in active["players"] if p.get("team_id"))
    n = len(moods)
    was = [p for p in active["players"] if p.get("team_id") == "team_was"]
    result = {"tag": tag, "days": days, "date": save["state"]["current_date"], "seconds": round(time.time() - began),
              "ladder_steps": len(events), "by_stage": stages, "news_player_mood": len(news), "inbox_player_mood": len(inbox),
              "public_requests": sum(1 for n in news if "asked" in n.get("headline", "") and "trade" in n.get("headline", "")),
              "moods_pctiles": [moods[int(q * (n - 1))] for q in (0, .1, .25, .5, .75, .9, 1)], "moods_95_plus": sum(1 for m in moods if m >= 95),
              "was_moods": sorted(round(mood_score(save, p["id"])) for p in was),
              "was_team_morale": (save.get("team_morale") or {}).get("team_was"), "was_record": (save.get("team_records") or {}).get("team_was"),
              "news": [n["headline"] for n in news][:25], "code": nba_gm_data.__file__}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{tag}.json").write_text(json.dumps(result, indent=1, default=str))
    print(json.dumps({k: v for k, v in result.items() if k != "news"}, default=str))


if __name__ == "__main__":
    main()
