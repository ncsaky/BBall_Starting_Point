"""PASS3-1214 worker T3: where do trade talks end while a deal could still be made? Counts on the user's Washington
career (a copy of output/pass3-1214/base/jan31, Jan 31 2033, a week before the deadline). Nothing is written to the
save: every case works on an in-memory copy of the parts of the save a talk touches.

    PYTHONPATH=src python scripts/research/trade_talk_paths_1214.py [--phases history,inbound,shopping,calls,else]
        [--save path] [--pickle path] [--out path] [--calls N] [--seeds 1,2,3]

Phases:
- history: the save's own talks, as the user played them (their recorded threads: how each ended);
- inbound: fresh offers to Washington from the game's own inbound search (simulate_ai_trades with the human team),
  each heard ("ask_about" every player in the opener, and "best_offer");
- shopping: a shopping call for every player a team is shopping today, heard ("What would it take?");
- calls: the user calls about a sample of other teams' players and hears the price;
- else: "Anything else?" on every package on the table from the phases above, one piece marked at a time.
"""
from __future__ import annotations

import argparse
import collections
import json
import os
import pickle
import sys
import time
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
os.environ.setdefault("NBA_GM_HEADLESS", "1")
MAIN = Path("/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point")
SAVE = MAIN / "output/pass3-1214/T3/saves/jan31/was_565705397.json"
OUT = MAIN / "output/pass3-1214/T3"
WAS = "team_was"


def finder_date_fix() -> None:
    """Research only: the user-side trade finder (transactions.find_trade_for_assets and its helpers) evaluates its
    packages without a date, so the trade rules read them on 2026-07-28 (schema.CANONICAL_START_DATE) and any player
    whose contract records a trade-eligible date reads as "signed recently". This makes evaluations that pass no date
    use the league's own date, to measure what the coordinator's fix would change (see the T3 task file)."""
    from nba_gm_data import transactions as tx
    from nba_gm_data.schema import CANONICAL_START_DATE
    original = tx.evaluate_trade_decision

    def dated(canonical, from_team_query, to_team_query, from_assets, to_assets, seed=1, date=None, **kwargs):
        if date is None or date == CANONICAL_START_DATE:
            date = tx.transaction_reference_date(canonical)
        return original(canonical, from_team_query, to_team_query, from_assets, to_assets, seed=seed, date=date,
                        **kwargs)
    tx.evaluate_trade_decision = dated


def load(save_path: Path, pickle_path: Path | None):
    from nba_gm_data import ratings_model as rm
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save, ensure_league_save_defaults, load_save
    from nba_gm_data.transactions import with_transaction_context
    base = load_app_canonical(ROOT)
    save = ensure_league_save_defaults(load_save(save_path), base)
    if pickle_path and pickle_path.exists():
        with open(pickle_path, "rb") as handle:
            active = pickle.load(handle)
        rm._load_inputs_keyed(ROOT)
        return base, save, active
    active = with_transaction_context(canonical_with_save(base, save))
    if pickle_path:
        with open(pickle_path, "wb") as handle:
            pickle.dump(active, handle, protocol=5)
    return base, save, active


def light(save: dict) -> dict:
    """The parts of the save a talk writes, copied (the rest shared, read-only)."""
    out = dict(save)
    for key in ("trade_market", "general_managers", "user_trade_offers"):
        if key in save:
            out[key] = deepcopy(save[key])
    return out


def today_of(save: dict) -> str:
    return str((save.get("state") or {}).get("current_date"))[:10]


def last_them(talk: dict) -> str:
    return next((line["text"] for line in reversed(talk.get("thread") or []) if line.get("who") == "them"), "")


def name(active, pid):
    from nba_gm_data.transactions import player_by_id
    return (player_by_id(active, pid) or {}).get("name") or pid


def abbrev(active, tid):
    return next((t.get("abbrev") for t in active["teams"] if t["id"] == tid), tid)


# ------------------------------------------------------------------------------------------------ diagnosis


def diagnose(active, save, offer, talk, player_id, user_id):
    """Why the ladder came back empty: the search's own count, what its check accepted, and the original deal."""
    from nba_gm_data import trade_talks as talks
    from nba_gm_data import transactions as tx
    partner, kind = talk["partner_id"], talk["kind"]
    spec = [{"kind": "player", "id": player_id}]
    out = {}
    try:
        if kind == "buy":
            report = tx.find_trade_for_assets(active, abbrev(active, user_id), spec, abbrev(active, user_id),
                                              limit=talks.LADDER_SEARCH_LIMIT, seed=talks._seed(offer),
                                              buyer_team=abbrev(active, partner))
        else:
            report = tx.find_trade_for_assets(active, abbrev(active, partner), spec, abbrev(active, user_id),
                                              limit=talks.LADDER_SEARCH_LIMIT, seed=talks._seed(offer))
        cands = report.get("candidates") or []
        out["search"] = len(cands)
        accepted = [c for c in cands if talks._accepted_by_partner(c, partner)]
        out["search_accepted"] = len(accepted)
        prices = sorted(round(talks.partner_price(c, partner), 1) for c in accepted)
        out["prices"] = prices[-5:]
        out["search_note"] = report.get("summary") or report.get("message") or report.get("status")
    except (ValueError, KeyError) as exc:
        out["search_error"] = str(exc)[:120]
    if talk.get("min_price") is not None:
        out["min_price"] = round(float(talk["min_price"]), 1)
    if player_id == talk["subject_id"] and not talks.is_shopping_call(offer) and not talks.is_user_call(offer):
        original = talks._package(offer, partner, user_id)
        try:
            again = talks.fresh_candidate(active, original, today_of(save), talks._seed(offer))
            ev = talks._partner_eval(again, partner) or {}
            out["original"] = {"legal": (again.get("legality") or {}).get("status"),
                               "issues": (again.get("legality") or {}).get("issues"),
                               "accepted": ev.get("accepted"), "decision": ev.get("decision"),
                               "net": round(float(ev.get("net_value") or 0), 1),
                               "threshold": round(float(ev.get("acceptance_threshold") or 0), 1),
                               "reasons": (ev.get("reasons") or [])[:4]}
        except (ValueError, KeyError) as exc:
            out["original"] = {"error": str(exc)[:120]}
    return out


def hear(active, save, offer, user_id, player_id, move="ask_about"):
    """One 'hear the offer' on a copy: (talk after, copy of the save)."""
    from nba_gm_data import trade_talks as talks
    copy = light(save)
    item = deepcopy(offer)
    item.pop("talk", None)
    talk = talks.new_talk(active, copy, item, user_id, today_of(save))
    if talk is None:
        return None, copy, item
    item["talk"] = talk
    if talk.get("stage") == "over":
        return talk, copy, item
    payload = {"player_id": player_id} if player_id else {}
    talk = talks.act(active, copy, item, move, payload, user_id, today_of(save))
    return talk, copy, item


def case_row(active, save, offer, talk, user_id, player_id, move, label):
    from nba_gm_data import trade_talks as talks
    row = {"label": label, "move": move, "kind": talk.get("kind") if talk else None,
           "origin": (talk or {}).get("origin") or ("shopping" if talks.is_shopping_call(offer) else
                                                      "call" if talks.is_user_call(offer) else "market"),
           "partner": abbrev(active, talks.partner_id(offer, user_id)), "player": name(active, player_id),
           "stage": (talk or {}).get("stage"), "outcome": (talk or {}).get("outcome"), "said": last_them(talk or {}),
           "ladder": len((talk or {}).get("ladder") or []), "moves": talks.moves(talk) if talk else []}
    return row


# ------------------------------------------------------------------------------------------------ phases


def phase_history(active, save, user_id):
    rows = []
    for offer in save.get("user_trade_offers") or []:
        talk = offer.get("talk")
        if not talk:
            continue
        thread = talk.get("thread") or []
        heard = sum(1 for line in thread if line.get("who") == "you")
        rows.append({"id": (offer.get("proposal") or {}).get("id"), "source": (offer.get("offer_context") or {}).get("source"),
                     "kind": talk.get("kind"), "outcome": talk.get("outcome"), "opened": talk.get("opened"),
                     "your_lines": heard, "ended_after_first_hear": heard == 1 and talk.get("outcome") == "no_deal",
                     "last": last_them(talk)})
    return rows


def phase_inbound(active, save, user_id, seeds):
    """Fresh offers to Washington from the game's own inbound search, heard."""
    from nba_gm_data import trade_talks as talks
    from nba_gm_data.transactions import simulate_ai_trades
    from nba_gm_data.trade_review import MarketReview
    today = today_of(save)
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
    rows, tables = [], []
    for offer in offers:
        kind = talks.talk_kind(offer, user_id)
        opener = talks.new_talk(active, light(save), deepcopy(offer), user_id, today)
        options = list((opener or {}).get("options") or []) if kind != "multi" else [talks.subject_id(offer, user_id)]
        for player_id in options:
            talk, copy, item = hear(active, save, offer, user_id, player_id)
            row = case_row(active, save, offer, talk, user_id, player_id, "ask_about", "inbound")
            row["is_subject"] = player_id == talks.subject_id(offer, user_id)
            if talk and talk.get("stage") in {"over", "opener", "build"} and talk.get("outcome") != "unavailable":
                if talk.get("stage") != "offer" and (talk.get("struck") or talk.get("stage") == "over"):
                    row["why"] = diagnose(active, copy, item, talk, player_id, user_id)
            rows.append(row)
            if talk and talk.get("stage") == "offer":
                tables.append(("inbound", offer, item, copy))
        talk, copy, item = hear(active, save, offer, user_id, talks.subject_id(offer, user_id), "best_offer")
        rows.append(case_row(active, save, offer, talk, user_id, talks.subject_id(offer, user_id), "best_offer", "inbound"))
    return rows, tables, offers


def shopping_offer(save, entry, user_id, today):
    from nba_gm_data import trade_talks as talks
    player = entry["player_id"]
    call_id = f"shop-{player}-{entry.get('started')}"
    return {"id": call_id,
            "proposal": {"id": call_id, "from_team_id": entry["seller_id"], "to_team_id": user_id,
                         "from_assets": [{"kind": "player", "id": player, "label": entry.get("player_name")}],
                         "to_assets": []},
            "offer_context": {"source": talks.SHOPPING_SOURCE, "status": "pending_user_review", "created_date": today,
                              "last_proposed_date": today, "shopping_key": f"{player}|{entry.get('started')}",
                              "decide_by": entry.get("decide_by")},
            "repeat_count": 1, "repeat_dates": [today]}


def phase_shopping(active, save, user_id):
    from nba_gm_data import trade_talks as talks
    today = today_of(save)
    rows, tables = [], []
    shopping = (save.get("trade_market") or {}).get("shopping") or {}
    for entry in shopping.values():
        if entry.get("status") not in {"shopping", "bidding"} or entry.get("seller_id") == user_id:
            continue
        offer = shopping_offer(save, entry, user_id, today)
        talk, copy, item = hear(active, save, offer, user_id, entry["player_id"])
        row = case_row(active, save, offer, talk, user_id, entry["player_id"], "ask_about", "shopping")
        row["status"] = entry.get("status")
        if talk and talk.get("stage") != "offer" and talk.get("outcome") != "unavailable":
            row["why"] = diagnose(active, copy, item, talk, entry["player_id"], user_id)
        rows.append(row)
        if talk and talk.get("stage") == "offer":
            tables.append(("shopping", offer, item, copy))
    return rows, tables


def call_sample(active, user_id, count):
    """Per AI team, the players a GM would plausibly call about: its two most valuable non-rookie-scale players below
    its very top, and one rotation player (deterministic)."""
    from nba_gm_data import trade_targets as tt
    rows = tt.player_rows(active)
    by_team = collections.defaultdict(list)
    for row in rows.values():
        if row["team_id"] and row["team_id"] != user_id:
            by_team[row["team_id"]].append(row)
    picks = []
    for team in sorted(by_team):
        ranked = sorted(by_team[team], key=lambda r: -float(r["market"]))
        for index in (2, 6):
            if index < len(ranked):
                picks.append(ranked[index]["id"])
    return picks[:count]


def phase_calls(active, save, user_id, count):
    from nba_gm_data import trade_talks as talks
    from nba_gm_data.transactions import player_by_id
    today = today_of(save)
    rows, tables = [], []
    for player_id in call_sample(active, user_id, count):
        copy = light(save)
        team = (player_by_id(active, player_id) or {}).get("team_id")
        try:
            offer, talk = talks.place_call(active, copy, team, player_id, user_id, today)
        except talks.TalkError as exc:
            rows.append({"label": "call", "player": name(active, player_id), "error": str(exc)})
            continue
        row = {"label": "call", "move": "call", "partner": abbrev(active, team), "player": name(active, player_id),
               "stage": talk.get("stage"), "outcome": talk.get("outcome"), "said": last_them(talk)}
        if offer is not None:
            talk = talks.act(active, copy, offer, "ask_about", {"player_id": player_id}, user_id, today)
            row.update(heard_stage=talk.get("stage"), heard_outcome=talk.get("outcome"), heard_said=last_them(talk),
                       moves=talks.moves(talk))
            if talk.get("stage") == "offer":
                tables.append(("call", offer, offer, copy))
        rows.append(row)
    return rows, tables


def brute_alternatives(active, talk, package, piece_id, user_id, today, seed, tries=16):
    """Real, legal alternatives the search may miss: the marked piece swapped for one or two of the same team's other
    assets nearest it in value and salary (trade_alternatives.replacement_packages), the rest of the deal as it was,
    each checked in full on today's date. Returns counts: tried, legal, accepted, in band and genuinely different."""
    from nba_gm_data import trade_alternatives as alt
    from nba_gm_data import trade_talks as talks
    from nba_gm_data import transactions as tx
    partner = talk["partner_id"]
    theirs, yours = talks._sides(package, partner)
    asking = "theirs" if talk["kind"] == "buy" else "yours"
    side = theirs if asking == "theirs" else yours
    sender = partner if asking == "theirs" else user_id
    rule = alt.exclusion(active, side, [piece_id], talk.get("unwanted"))
    marked = [a for a in side if str(a.get("id")) == str(piece_id)]
    try:
        normal = tx.normalize_assets(active, tx.team_by_id(active, sender),
                                     [{"kind": a.get("kind"), "value": a.get("id")} for a in marked])
    except (ValueError, KeyError):
        return {"error": "normalize"}
    in_deal = {str(a.get("id")) for a in theirs + yours}
    packs = alt.replacement_packages(active, sender, normal, in_deal | set(rule.get("ids") or ()),
                                     alt.excluded_pick_ids(active, sender, rule) | in_deal, today)
    counts = collections.Counter()
    width = alt.ALT_BAND * max(1.0, float(package.get("scale") or 1.0))
    examples = []
    for added in packs[:tries]:
        new_side = [a for a in side if str(a.get("id")) != str(piece_id)] + [{"kind": a["kind"], "id": a["id"]} for a in added]
        if not alt.genuinely_different(active, new_side, side, rule):
            counts["not_different"] += 1
            continue
        trial = deepcopy(package)
        key = "from_assets" if (trial["from_team_id"] == sender) else "to_assets"
        trial[key] = new_side
        counts["tried"] += 1
        try:
            cand = talks.fresh_candidate(active, trial, today, seed)
        except (ValueError, KeyError):
            counts["error"] += 1
            continue
        if (cand.get("legality") or {}).get("status") != "legal":
            counts["illegal"] += 1
            continue
        if not talks._accepted_by_partner(cand, partner):
            counts["refused"] += 1
            continue
        price, net = talks.partner_price(cand, partner), talks._user_net(cand, user_id)
        if not alt.in_band(price, net, float(package["price"]), float(package["user_net"]), width):
            counts["out_of_band"] += 1
            continue
        counts["found"] += 1
        examples.append([a.get("label") or a.get("id") for a in added])
    return {**counts, "examples": examples[:3]}


def phase_else(active, user_id, tables, today):
    """'Anything else?' on each package on the table, one piece of the asked side marked at a time."""
    from nba_gm_data import trade_talks as talks
    rows = []
    for label, offer, item, copy in tables:
        talk = item.get("talk") or {}
        if not talks.can_ask_else(talk):
            continue
        package = talks.current_package(talk)
        subject = str(talk.get("chosen") or talk.get("subject_id"))
        if talk["kind"] == "multi":
            current = talks.multi_candidate(item, package)
            from nba_gm_data.trade_alternatives import proposal_legs
            pieces = [a for leg in proposal_legs(current.get("proposal") or {}) if user_id in (leg["from_team_id"], leg["to_team_id"])
                      for a in leg["assets"] if str(a.get("id")) != subject]
        else:
            theirs, yours = talks._sides(package, talk["partner_id"])
            pieces = [a for a in (theirs if talk["kind"] == "buy" else yours) if str(a.get("id")) != subject]
        for piece in pieces:
            save2 = light(copy)
            item2 = deepcopy(item)
            before = deepcopy(item2["talk"])
            started = time.time()
            try:
                after = talks.act(active, save2, item2, "anything_else", {"unwanted": [piece["id"]]}, user_id, today)
            except talks.TalkError as exc:
                rows.append({"label": label, "error": str(exc)})
                continue
            new = talks.current_package(after) if after.get("stage") == "offer" else None
            found = new is not None and talks._package_key(new) != talks._package_key(package)
            still = None
            if found:
                try:
                    cand = talks.fresh_candidate(active, new, today, talks._seed(item2))
                    still = talks._accepted_by_partner(cand, talk["partner_id"])
                except (ValueError, KeyError):
                    still = False
            from nba_gm_data.trade_alternatives import asset_round
            brute = None
            if not found and talk["kind"] in {"buy", "sell"}:
                brute = brute_alternatives(active, talk, package, piece["id"], user_id, today, talks._seed(item))
            rows.append({"brute": brute,"label": label, "kind": talk["kind"], "partner": abbrev(active, talk["partner_id"]),
                         "subject": name(active, subject), "piece_kind": piece.get("kind"),
                         "piece_round": asset_round(active, piece), "piece": piece.get("label") or piece.get("id"),
                         "side": "theirs" if talk["kind"] == "buy" else "yours" if talk["kind"] == "sell" else "part",
                         "final_before": bool(before.get("final")), "asks_left_before": before.get("asks_left"),
                         "found": found, "still_acceptable": still, "stage": after.get("stage"),
                         "said": last_them(after), "seconds": round(time.time() - started, 1)})
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phases", default="history,inbound,shopping,calls,else")
    parser.add_argument("--save", default=str(SAVE))
    parser.add_argument("--pickle", default=str(OUT / "jan31_league.pickle"))
    parser.add_argument("--out", default=str(OUT / "talk_paths_1214.json"))
    parser.add_argument("--calls", type=int, default=30)
    parser.add_argument("--seeds", default="11,23,37")
    parser.add_argument("--finder-date-fix", action="store_true")
    args = parser.parse_args()
    if args.finder_date_fix:
        finder_date_fix()
    phases = set(args.phases.split(","))
    started = time.time()
    base, save, active = load(Path(args.save), Path(args.pickle) if args.pickle else None)
    user_id = save["meta"]["user_team_id"]
    today = today_of(save)
    print(f"league ready in {time.time() - started:.1f}s ({today})", flush=True)
    result, tables = {}, []
    if "history" in phases:
        result["history"] = phase_history(active, save, user_id)
    if "inbound" in phases:
        rows, more, offers = phase_inbound(active, save, user_id, [int(s) for s in args.seeds.split(",")])
        result["inbound"] = rows
        tables += more
        with open(OUT / "inbound_offers_1214.json", "w") as handle:
            json.dump(offers, handle)
    if "shopping" in phases:
        rows, more = phase_shopping(active, save, user_id)
        result["shopping"] = rows
        tables += more
    if "calls" in phases:
        rows, more = phase_calls(active, save, user_id, args.calls)
        result["calls"] = rows
        tables += more
    if "else" in phases:
        result["else"] = phase_else(active, user_id, tables, today)
    with open(args.out, "w") as handle:
        json.dump(result, handle, indent=1, default=str)
    summarize(result)
    print(f"done in {time.time() - started:.1f}s -> {args.out}")


def summarize(result: dict) -> None:
    for phase, rows in result.items():
        print(f"\n== {phase}: {len(rows)} rows")
        if phase == "history":
            print(collections.Counter((r["kind"], r["source"], r["outcome"]) for r in rows))
            print("ended right after the first 'hear':", sum(r["ended_after_first_hear"] for r in rows))
        elif phase == "else":
            print(collections.Counter((r.get("kind"), r.get("piece_kind"), r.get("piece_round"), r.get("found"),
                                       r.get("still_acceptable")) for r in rows))
        elif phase == "calls":
            print(collections.Counter((r.get("stage"), r.get("outcome"), r.get("heard_stage"), r.get("heard_outcome"))
                                      for r in rows))
        else:
            print(collections.Counter((r.get("kind"), r.get("move"), r.get("stage"), r.get("outcome")) for r in rows))


if __name__ == "__main__":
    main()
