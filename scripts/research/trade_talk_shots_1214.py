"""PASS3-1214 T3: put three talks into a COPY of the Jan 31 save for the browser screens (never a user's save).

- DEN shopping Will Richard: its search finds no price on Washington's roster (talk waits for your offer).
- NYK shopping Dyson Daniels: it names a price (ask, press: the standing note, or it walks and the card stays).
- NOP asking about Bogoljub Marković: the Jan 8 offer sent again (its own full check no longer takes it, so hearing it
  finds no package: the talk waits for your price instead of ending).

Usage: PYTHONPATH=src python scripts/research/trade_talk_shots_1214.py <copy>/was_565705397.json"""
from __future__ import annotations

import sys
from copy import deepcopy
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def main(path: Path) -> None:
    if "output/pass3-1214/T3/saves" not in str(path):
        raise SystemExit("Only a T3 save copy.")
    from nba_gm_data.save import load_save, write_save
    from trade_talk_paths_1214 import shopping_offer
    save = load_save(path)
    user = save["meta"]["user_team_id"]
    today = str((save.get("state") or {}).get("current_date"))[:10]
    shopping = save["trade_market"]["shopping"]
    offers = save.setdefault("user_trade_offers", [])
    keep = [o for o in offers if not str(o.get("id") or (o.get("proposal") or {}).get("id")).startswith("shots-")]
    for pid in ("player_gsw-will-richard", "player_atl-dyson-daniels"):
        offer = shopping_offer(save, shopping[pid], user, today)
        offer["id"] = offer["proposal"]["id"] = f"shots-{offer['id']}"
        keep.append(offer)
    nop = next(o for o in offers if "team-nop" in o["proposal"]["id"] and "2033-01-08" in o["proposal"]["id"])
    again = deepcopy(nop)
    again.pop("talk", None)
    again["id"] = again["proposal"]["id"] = "shots-nop-markovic"
    again["offer_context"] = {**(again.get("offer_context") or {}), "status": "pending_user_review",
                              "created_date": today, "last_proposed_date": today}
    for key in ("responded_date", "response", "user_response"):
        again["offer_context"].pop(key, None)
    keep.append(again)
    save["user_trade_offers"] = keep
    write_save(path, save, restore_point=False)
    print("added", [o["proposal"]["id"] for o in keep if str(o["proposal"]["id"]).startswith("shots-")])


if __name__ == "__main__":
    main(Path(sys.argv[1]))
