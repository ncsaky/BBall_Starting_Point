"""PASS7-LOCKER-ROOM: clearly named showcase copies for the playable preview (copies only; the live saves are never opened).

    PYTHONPATH=src python scripts/research/pass7_showcase.py

p7_SHOW_icon_traded      Dec 7 2034, Washington (18-4). AJ Dybantsa was just traded to San Antonio. Open the roster and the players' cards.
p7_SHOW_friend_traded    Same day; Kasparas Jakucionis (close friend of several teammates) was just traded to Oklahoma City.
p7_SHOW_unhappy          Same day; three players have spoken up about minutes: a veteran, an outspoken mid player and a 21-year-old.
p7_SHOW_quiet_hurt       Same day; a recent trade left a content player carrying a grievance (talk to him from his card).
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parents[1]
import loyalty_experiments_1215 as L  # noqa: E402

BASE = ROOT / "output/pass7/saves/p7_was_base.json"
SAVES = ROOT / "output/pass7/saves"
WAS = "team_was"
TRADES = {
    "p7_SHOW_icon_traded": {"from": WAS, "to": "team_sas", "out": ["player_was-aj-dybantsa"], "back": "closest_salary", "search": True},
    "p7_SHOW_friend_traded": {"from": WAS, "to": "team_okc", "out": ["player_mil-kasparas-jakucionis"], "back": "closest_salary", "search": True},
    "p7_SHOW_quiet_hurt": {"from": WAS, "to": "team_det", "out": ["rookie_player_2030-team-chi-rocco-vandijk"], "back": "cheapest"},
}
UNHAPPY = ["player_bos-jayson-tatum", "rookie_player_2028-team-lac-najai-hines", "rookie_player_2034-team-was-remy-wallace-rhodes"]


def main() -> None:
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import load_save, write_save
    from nba_gm_data.save_copy import copy_save
    canonical = load_app_canonical(ROOT)
    for name, spec in TRADES.items():
        path = SAVES / f"{name}.json"
        if path.exists():
            print("exists:", name)
            continue
        copy_save(BASE, path)
        out = L.make_trade(canonical, path, {**spec, "what": name})
        print(name, out["status"], out["out"], "->", out["back"])
    path = SAVES / "p7_SHOW_unhappy.json"
    if not path.exists():
        copy_save(BASE, path)
        save = load_save(path)
        for pid in UNHAPPY:
            save["player_people"].setdefault("ladder", {})[pid] = {"team_id": WAS, "stage": "restless", "concern": "role", "voiced": "role",
                                                                    "since": "2034-12-05", "months": 0}
            save.setdefault("inbox_items", []).append({"id": f"p7-show-{pid}", "kind": "player_mood", "player_id": pid, "status": "unread",
                                                       "date": "2034-12-07", "stage": "restless", "headline": "A player wants to talk about his role."})
        write_save(path, save)
        print("p7_SHOW_unhappy made")


if __name__ == "__main__":
    main()
