"""PASS7-LOCKER-ROOM: the same complaint, two players, every answer on offer, on a copy of the Washington base.
Prints each player's opening line, the answers offered, and what each answer does to him (the copy is thrown away
after each answer). Nothing here changes the game."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parents[1]
from loyalty_1215 import load_league  # noqa: E402

BASE = ROOT / "output/pass7/saves/p7_was_base.json"
PLAYERS = {"vet": "player_bos-jayson-tatum", "young": "rookie_player_2034-team-was-remy-wallace-rhodes",
           "star": "player_tor-collin-murray-boyles", "mid": "rookie_player_2028-team-lac-najai-hines"}


def main() -> None:
    from nba_gm_data import player_talks as pt, locker_room as lr
    from nba_gm_data.player_people import mood_score, personality
    canonical, save, active = load_league(str(BASE))
    lr.settle_once(save)
    names = {p["id"]: p for p in active["players"]}
    for tag, pid in PLAYERS.items():
        base = copy.deepcopy(save)
        base["player_people"].setdefault("ladder", {})[pid] = {"team_id": "team_was", "stage": "restless", "concern": "role", "voiced": "role",
                                                               "since": "2034-12-01", "months": 0}
        room = pt.talk_room(active, base, pid)
        who = names[pid]
        print(f"\n=== {tag}: {who['name']} (age {who['age']:.0f}) {personality(pid)}")
        print("  HE:", room["thread"][-1]["text"])
        print("  options:", [(o["key"], o.get("hint")) for o in room["options"]])
        for option in room["options"]:
            if option.get("disabled"):
                continue
            trial = copy.deepcopy(base)
            kw = {"minutes": 24} if option.get("minutes") else {}
            try:
                out = pt.answer(active, trial, pid, option["key"], **kw)
            except Exception as error:   # an answer that is not allowed
                print(f"  [{option['key']}] error: {error}")
                continue
            thread = out["thread"]
            you = next((m["text"] for m in reversed(thread) if m["who"] == "you"), "")
            him = thread[-1]["text"] if thread[-1]["who"] == "him" else ""
            row = trial["player_people"]["ladder"][pid]
            print(f"  [{option['key']}] YOU: {you}")
            print(f"        HIM: {him}")
            print(f"        mood {mood_score(base, pid):.0f} -> {mood_score(trial, pid):.0f}; stage {row.get('stage')}; closed {out.get('answered')}"
                  f"; calm_until {row.get('calm_until')}; revisit {row.get('revisit')}; promises {out.get('promises')}")


if __name__ == "__main__":
    main()
