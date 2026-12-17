"""PASS7-LOCKER-ROOM: a small promise kept and a small promise broken, through the real talk action and the real sim.

Efe Fall II (23, 13 minutes a game) asks for more: you offer him a look. In one copy nothing changes (the coach keeps
his minutes) and the look is missed; in the other his minutes are raised by hand and the look is kept. Copies only."""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
import os
BASE = ROOT / "output/pass7/saves" / os.environ.get("BASE", "p7_was_base.json")   # BASE=p7_h_new.json: the Feb 5 copy, everyone back from injury
SAVES = ROOT / "output/pass7/saves"
import os
PID = os.environ.get("PID", "rookie_player_2030-team-was-efe-fall-ii")   # Efe Fall II by default; PID=player_okc-cason-wallace for Wallace


def run(tag: str, raise_minutes: bool) -> dict:
    from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
    from nba_gm_data.player_people import mood_score
    from nba_gm_data.save import load_save, write_save
    from nba_gm_data.save_copy import copy_save
    import nba_gm_data.player_talks as pt
    path = SAVES / f"p7_x_{tag}_{PID.split('-')[-1]}.json"
    copy_save(BASE, path)
    save = load_save(path)
    save["player_people"].setdefault("ladder", {})[PID] = {"team_id": "team_was", "stage": "restless", "concern": "role", "voiced": "role",
                                                           "since": "2034-12-05", "months": 0}
    write_save(path, save)
    out = {"tag": tag}
    r = dispatch_app_action("player_talk_answer", {"save_name": path.name, "player_id": PID, "answer": "give_look"}, root=ROOT, save_dir=SAVES)
    room = r.get("result", r)
    out["thread"] = [m["text"] for m in room.get("thread", [])[-3:]]
    save = load_save(path)
    out["mood_after_talk"] = round(mood_score(save, PID), 1)
    if raise_minutes:                      # the manager gives him the look: the coach is told to play him more
        from nba_gm_data import player_people
        # the stored expectations stay; his real minutes come from the user's minutes targets
        r2 = dispatch_app_action("set_minutes_targets", {"save_name": path.name, "targets": {PID: 28}}, root=ROOT, save_dir=SAVES)
        out["minutes_action"] = str(r2)[:160]
    dispatch_app_action("advance_save", {"save_name": path.name, "days": int(os.environ.get("DAYS", 45)), "seed": 4242, "trade_deadline_confirmed": "2035-02-05"}, root=ROOT, save_dir=SAVES)
    save = load_save(path)
    book = (save.get("contract_talks") or {}).get("promises") or []
    out["promises"] = [{k: p.get(k) for k in ("kind", "status", "until", "result")} for p in book if str(p.get("player_id")) == PID]
    out["ledger"] = [e for e in (save["player_people"].get("promise_ledger") or []) if e.get("player_id") == PID]
    out["memories"] = [{k: m.get(k) for k in ("kind", "mood", "trust", "text")} for m in (save["player_people"].get("memories") or {}).get(PID, [])]
    out["mood_after_45_days"] = round(mood_score(save, PID), 1)
    st = (save.get("player_season_stats") or {}).get(PID) or {}; out["stats"] = {"games": st.get("games"), "minutes": round(float(st.get("minutes") or 0), 1)}
    return out


if __name__ == "__main__":
    results = [run("look_missed", False)]
    if "--kept" in sys.argv:
        results.append(run("look_kept", True))
    print(json.dumps(results, indent=1, default=str))
