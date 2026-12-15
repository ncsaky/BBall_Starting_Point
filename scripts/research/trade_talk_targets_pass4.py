"""Pass 4 worker T: a buyer asking about several of your players, and what is left of the talk when the discussion
about one of them fails. Runs on a copy of the user's Washington career (default: output/pass4-1214/T/saves-dec,
a copy of base/dec05, Dec 5 2033, in season). Nothing is written to the save: each case works on an in-memory copy.

    PYTHONPATH=<checkout>/src python scripts/research/trade_talk_targets_pass4.py [--save path] [--seeds 1,2,3]
        [--out path] [--keep path]

Run it with the old code (the main checkout's src) and the new (the worktree's src) to compare. For every fresh offer
to Washington from the game's own inbound search (``simulate_ai_trades`` with the human team) that opens as a buyer
asking about two or more players, it hears the price for the player the search found and then answers each of the
three per-player no's (offer too low, not right now, untouchable) and the whole-talk exit, one per copy. It reports
what the team said next and which players are still in the talk. ``--keep`` writes the offers it found (to inject one
into a save copy for the recording).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from copy import deepcopy
from pathlib import Path

os.environ.setdefault("NBA_GM_HEADLESS", "1")
MAIN = Path("/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point")
SAVE = MAIN / "output/pass4-1214/T/saves-dec/was_565705397.json"
OUT = MAIN / "output/pass4-1214/T"

NOES = (("walk_away", {}), ("not_now", {}), ("not_available", {"scope": "league"}), ("walk_away", {"all": True}))


def load(save_path: Path):
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, load_save
    from nba_gm_data.transactions import with_transaction_context
    import nba_gm_data
    base = load_app_canonical(MAIN)
    save = ensure_league_save_defaults(load_save(save_path), base)
    active = with_transaction_context(canonical_with_save(base, save))
    print("code:", Path(nba_gm_data.__file__).parent, flush=True)
    return base, save, active


def light(save: dict) -> dict:
    out = dict(save)
    for key in ("trade_market", "general_managers", "user_trade_offers"):
        if key in save:
            out[key] = deepcopy(save[key])
    return out


def name(active, pid):
    from nba_gm_data.transactions import player_by_id
    return (player_by_id(active, pid) or {}).get("name") or pid


def abbrev(active, tid):
    return next((t.get("abbrev") for t in active["teams"] if t["id"] == tid), tid)


def inbound(active, save, user_id, seeds):
    from nba_gm_data.trade_review import MarketReview
    from nba_gm_data.transactions import simulate_ai_trades
    today = str(save["state"]["current_date"])[:10]
    offers, seen = [], set()
    for seed in seeds:
        review = MarketReview()
        started = time.time()
        payload = simulate_ai_trades(active, today, today, seed=seed, limit=24, search_depth=2,
                                     involving_team_ids={user_id}, review=review, offers_wanted=8)
        review.close()
        found = [p for p in payload.get("proposals") or []
                 if p.get("accepted_by_all") and (p.get("legality") or {}).get("status") == "legal"]
        print(f"  inbound seed {seed}: {len(found)} offers in {time.time() - started:.1f}s", flush=True)
        for proposal in found:
            pid = (proposal.get("proposal") or {}).get("id")
            if pid in seen:
                continue
            seen.add(pid)
            proposal = deepcopy(proposal)
            proposal["offer_context"] = {**(proposal.get("offer_context") or {}), "source": "ai_trade_offer_to_user",
                                         "status": "pending_user_review", "created_date": today}
            offers.append(proposal)
    return offers


def after_no(active, save, offer, user_id, move, extra):
    """Hear the price for the player the search found, then answer one 'no'. Returns what is left of the talk."""
    from nba_gm_data import trade_talks as talks
    today = str(save["state"]["current_date"])[:10]
    copy, item = light(save), deepcopy(offer)
    item.pop("talk", None)
    talk = talks.new_talk(active, copy, item, user_id, today)
    item["talk"] = talk
    subject = talks.subject_id(item, user_id)
    talk = talks.act(active, copy, item, "ask_about", {"player_id": subject}, user_id, today)
    heard = {"stage": talk["stage"], "said": talk["thread"][-1]["text"]}
    if talk["stage"] not in {"offer", "build"}:
        return heard, None
    before = list(talk["options"])
    try:
        talk = talks.act(active, copy, item, move, {"player_id": subject, **extra}, user_id, today)
    except talks.TalkError as exc:
        return heard, {"error": str(exc)}
    them = [line["text"] for line in talk["thread"] if line["who"] == "them"]
    return heard, {"stage": talk["stage"], "outcome": talk.get("outcome"), "said": them[-1] if them else "",
                   "options_before": [name(active, p) for p in before],
                   "still_asked_about": [name(active, p) for p in talk.get("options") or []] if talk["stage"] != "over" else [],
                   "moves": talks.moves(talk)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--save", default=str(SAVE))
    parser.add_argument("--seeds", default="1,2,3")
    parser.add_argument("--out", default=str(OUT / "targets.json"))
    parser.add_argument("--keep", default="")
    args = parser.parse_args()
    from nba_gm_data import trade_talks as talks
    started = time.time()
    _, save, active = load(Path(args.save))
    user_id = save["meta"]["user_team_id"]
    today = str(save["state"]["current_date"])[:10]
    print(f"loaded {today} in {time.time() - started:.0f}s", flush=True)
    offers = inbound(active, save, user_id, [int(s) for s in args.seeds.split(",")])
    rows = []
    for offer in offers:
        kind = talks.talk_kind(offer, user_id)
        opener = talks.new_talk(active, light(save), deepcopy(offer), user_id, today) if kind == "buy" else None
        print(f"  offer {offer['proposal']['id']}: {kind} {abbrev(active, talks.partner_id(offer, user_id))} "
              f"about {name(active, talks.subject_id(offer, user_id))}; asks about "
              f"{[name(active, p) for p in (opener or {}).get('options') or []]}", flush=True)
        if not opener or len(opener.get("options") or []) < 2:
            continue
        row = {"team": abbrev(active, talks.partner_id(offer, user_id)), "opener": opener["thread"][-1]["text"],
               "asked_about": [name(active, p) for p in opener["options"]],
               "subject": name(active, talks.subject_id(offer, user_id)), "proposal_id": offer["proposal"]["id"]}
        for move, extra in NOES:
            label = move + ("_all" if extra.get("all") else "")
            heard, after = after_no(active, save, offer, user_id, move, extra)
            row["heard"] = heard
            row[label] = after
        rows.append(row)
    summary = {"date": today, "offers": len(offers), "multi_target_buyers": len(rows)}
    for move, extra in NOES:
        label = move + ("_all" if extra.get("all") else "")
        priced = [r[label] for r in rows if r.get(label) and "error" not in r[label]]
        summary[label] = {"answered": len(priced), "talk_went_on": sum(1 for a in priced if a["stage"] != "over"),
                          "talk_ended": sum(1 for a in priced if a["stage"] == "over")}
    print(json.dumps(summary, indent=1))
    for row in rows:
        print(f"\n{row['team']}: {row['opener']}\n  heard ({row['subject']}): {row['heard']['said']}")
        for move, extra in NOES:
            label = move + ("_all" if extra.get("all") else "")
            a = row.get(label)
            if a:
                print(f"  {label:16s} -> {a.get('stage')}/{a.get('outcome')}: {a.get('said')}  still: {a.get('still_asked_about')}")
    Path(args.out).write_text(json.dumps({"summary": summary, "rows": rows}, indent=1))
    if args.keep:
        keep = [o for o in offers if o["proposal"]["id"] in {r["proposal_id"] for r in rows}]
        Path(args.keep).write_text(json.dumps(keep))
    print(f"done in {time.time() - started:.0f}s -> {args.out}")


if __name__ == "__main__":
    main()
