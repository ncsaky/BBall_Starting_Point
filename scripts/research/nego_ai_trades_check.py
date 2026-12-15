"""PASS6-NEGO evaluation (e): AI-to-AI trading is unchanged by the private Builder / real offers / offer memory work.

Runs a fixed-seed stretch of days on a copied save with whatever source is on PYTHONPATH and writes what the league did
(every trade in order, the offers that reached your inbox, and a fingerprint of the trade-market ledger) to a JSON
file. Run it once with the base commit's source and once with the new source on two copies of the same save, then
compare the two files (``--compare a.json b.json``).

    PYTHONPATH=<src> python scripts/research/nego_ai_trades_check.py --root <worktree> --saves <dir> \
        --save sim_base.json --days 30 --seed 4242 --out output/p6-nego/ai_trades_base.json
    python scripts/research/nego_ai_trades_check.py --compare base.json new.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path


def _trade_rows(logs: list[dict], since: str) -> list[dict]:
    rows = []
    for log in logs:
        if str(log.get("transaction_type") or "") != "trade" or str(log.get("date") or "") < since:
            continue
        rows.append({"date": log.get("date"), "id": log.get("id"), "teams": log.get("teams"),
                     "assets": json.dumps(log.get("assets") or log.get("details") or {}, sort_keys=True)[:4000]})
    return rows


def run(args) -> None:
    from nba_gm_data.app_actions import dispatch_app_action
    from nba_gm_data.save import load_save
    from nba_gm_data.history_store import load_history_records
    saves = Path(args.saves)
    path = saves / args.save
    before = load_save(path)
    start = str(before["state"]["current_date"])[:10]
    started = time.time()
    result = dispatch_app_action("advance_save", {"save_name": args.save, "days": args.days, "seed": args.seed},
                                 root=Path(args.root), save_dir=saves)
    took = time.time() - started
    after = load_save(path)
    logs = list(after.get("transaction_logs") or [])
    try:
        logs += list(load_history_records(path, after, "transaction_logs", event_date_from=start))
    except Exception as exc:  # noqa: BLE001
        print("history read failed:", exc, file=sys.stderr)
    trades = _trade_rows(logs, start)
    seen, ordered = set(), []
    for row in sorted(trades, key=lambda r: (str(r["date"]), str(r["id"]))):
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        ordered.append(row)
    user = after["meta"].get("user_team_id")
    ai_trades = [r for r in ordered if user not in (r.get("teams") or [])]
    offers = [{"id": (o.get("proposal") or {}).get("id") or o.get("id"),
               "status": (o.get("offer_context") or {}).get("status"),
               "created": (o.get("offer_context") or {}).get("created_date")}
              for o in after.get("user_trade_offers") or []]
    ledger = dict(after.get("trade_market") or {})
    ledger.pop("offer_memory", None)  # PASS6-NEGO's own key (never written by a sim)
    out = {"start": start, "end": str(after["state"]["current_date"])[:10], "days": args.days, "seed": args.seed,
           "seconds": round(took, 1), "status": result.get("status"), "trades": ordered, "ai_trades": len(ai_trades),
           "user_offers": offers,
           "ledger_hash": hashlib.sha256(json.dumps(ledger, sort_keys=True, default=str).encode()).hexdigest()}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1))
    print(json.dumps({k: out[k] for k in ("start", "end", "seconds", "status", "ai_trades", "ledger_hash")}))
    print("trades:", len(ordered), "inbox offers:", len(offers))


def compare(a_path: str, b_path: str) -> int:
    a, b = json.loads(Path(a_path).read_text()), json.loads(Path(b_path).read_text())
    same_trades = a["trades"] == b["trades"]
    same_offers = a["user_offers"] == b["user_offers"]
    same_ledger = a["ledger_hash"] == b["ledger_hash"]
    print(f"days {a['start']} -> {a['end']} (seed {a['seed']}): base {len(a['trades'])} trades "
          f"({a['ai_trades']} AI-to-AI), new {len(b['trades'])} trades ({b['ai_trades']} AI-to-AI)")
    print(f"same trades in the same order: {same_trades}; same inbox offers: {same_offers}; "
          f"same trade-market ledger: {same_ledger}")
    if not same_trades:
        for x, y in zip(a["trades"], b["trades"]):
            if x != y:
                print("first difference:", x["date"], x["id"], "vs", y["date"], y["id"])
                break
    return 0 if (same_trades and same_offers and same_ledger) else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=".")
    parser.add_argument("--saves", default="output/p6-nego/saves")
    parser.add_argument("--save")
    parser.add_argument("--days", type=int, default=30)
    parser.add_argument("--seed", type=int, default=4242)
    parser.add_argument("--out")
    parser.add_argument("--compare", nargs=2)
    parsed = parser.parse_args()
    if parsed.compare:
        sys.exit(compare(*parsed.compare))
    run(parsed)
