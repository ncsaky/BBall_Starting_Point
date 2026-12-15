"""PASS6-NEGO evaluation (docs/agents/tasks/pass6-1215-nego.md): private Builder checks, the assistant's read, real
offers and offer memory, measured on a copied save.

(a) 50 private checks through the real action change nothing on disk (every file of the copy hashed before/after).
(b) Stepping packages across a GM's line: where the read changes vs where his real answer changes.
(c) The read against the GM's real answer (trade_offers.make_offer on a scratch copy): agreement, worst band gap.
(d) Memory: an acceptable offer, withdrawn, then a materially worse one at once / after an injury / 10 and 30 days
    later / with a different main piece.

Run from the worktree:
  PYTHONPATH=src python scripts/research/nego_offer_eval.py --saves output/p6-nego/saves --save was_dec16.json \
      --a-save eval_a.json --out output/p6-nego/offer_eval.json
"""
from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import time
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path

from nba_gm_data import trade_offers as offers
from nba_gm_data import transactions as tx
from nba_gm_data.app_actions import (active_canonical, dispatch_app_action, ensure_league_save_defaults,
                                     load_app_canonical, load_save)
from nba_gm_data.trade_market import evaluation_price
from nba_gm_data.trade_standing import standing
from nba_gm_data.trade_value_scale import evaluation_scale

BANDS = list(offers.BAND_ORDER)


def scratch(save):
    out = dict(save)
    for key in ("user_trade_offers", "trade_market", "injury_events"):
        out[key] = deepcopy(save.get(key) or ([] if key != "trade_market" else {}))
    return out


def values(active):
    return tx.player_asset_values_by_id(active)


def roster(active, team):
    vals = values(active)
    rows = [p for p in active["players"] if p.get("team_id") == team]
    return sorted(rows, key=lambda p: -float((vals.get(p["id"]) or {}).get("player_value") or 0))


def spec(kind, ident):
    return {"kind": kind, "id": ident}


def package(user, partner, give, get):
    return {"from_team_id": user, "to_team_id": partner, "from_assets": list(give), "to_assets": list(get)}


def payload(active, pkg):
    ab = lambda t: tx.team_by_id(active, t)["abbrev"]
    return {"from_team": ab(pkg["from_team_id"]), "to_team": ab(pkg["to_team_id"]),
            "from_assets": [{"kind": a["kind"], "id": a["id"]} for a in pkg["from_assets"]],
            "to_assets": [{"kind": a["kind"], "id": a["id"]} for a in pkg["to_assets"]]}


def real_answer(active, save, pkg, user, today):
    """His real answer to this package sent as an offer, on a scratch copy of the save."""
    work = scratch(save)
    result = offers.make_offer(active, work, payload(active, pkg), user, today)
    if result["status"] == "illegal":
        return "illegal", None, work
    talk = result["talk"]
    entry = offers.entries(work, talk["partner_id"])[-1]
    return entry["answer"], talk, work


def true_band(answer, effective):
    if answer == "yes":
        return "yes"
    if answer == "rule":
        return "no"
    if answer == "short":
        return "short"
    return "close" if effective >= -4.0 else "more" if effective >= -20.0 else "short"


def measure(active, save, pkg, user, today):
    partner = pkg["to_team_id"]
    cand = offers.offer_candidate(active, pkg, today, 7)
    legal = (cand.get("legality") or {}).get("status") == "legal"
    ev = offers._evaluation(cand, partner)
    scale = evaluation_scale(ev)
    gap = float(ev.get("net_value") or 0) - float(ev.get("acceptance_threshold") or 0)
    floor = offers.floors(active, save, cand, partner, user, today, package=pkg)
    needed = floor["needed"]
    effective = gap if needed is None else min(gap, evaluation_price(ev) - needed)
    read = offers.team_read(active, save, cand, partner, user, today, needed=needed)
    row = {"partner": partner, "give": [a["id"] for a in pkg["from_assets"]], "get": [a["id"] for a in pkg["to_assets"]],
           "legal": legal, "margin": round(effective / scale, 2), "scale": round(scale, 2), "read": read["band"],
           "precision": read["precision"], "offset": round(offers.READ_SPREAD[read["precision"]] *
                                                          offers.read_offset(save, partner, user, today), 2)}
    if legal:
        answer, _talk, _work = real_answer(active, save, pkg, user, today)
        row["answer"] = answer
        row["true"] = true_band(answer, effective / scale) if offers.rule_refusal(ev) is None or answer == "rule" else "no"
    return row


def part_a(root, saves, name, canonical, active, user, today, packages):
    folder = Path(saves)
    stem = Path(name).stem

    def snapshot():
        out = {}
        for path in sorted(folder.iterdir()):
            if path.name.startswith(stem + ".") or path.name.startswith("." + stem):
                out[path.name] = (hashlib.sha256(path.read_bytes()).hexdigest(), path.stat().st_mtime_ns)
        return out

    before = snapshot()
    reads, started = [], time.time()
    for pkg in packages[:50]:
        res = dispatch_app_action("evaluate_trade", {**payload(active, pkg), "save_name": name, "seed": 7}, root=root,
                                  save_dir=saves, canonical=canonical)
        partner_rows = [e for e in res.get("evaluations") or [] if e.get("perspective_team_id") != user]
        leaked = sorted({k for e in partner_rows for k in offers.HIDDEN_FIELDS + ("accepted", "decision") if k in e})
        reads.append({"read": (res.get("private_read") or {}).get("word"), "leaked_fields": leaked,
                      "counter": "counter_offer" in res})
    after = snapshot()
    changed = sorted(k for k in set(before) | set(after) if before.get(k) != after.get(k))
    return {"checks": len(reads), "files_hashed": len(before), "files_changed": changed,
            "identical": not changed, "seconds": round(time.time() - started, 1),
            "any_leaked_fields": sorted({f for r in reads for f in r["leaked_fields"]}),
            "any_counter": any(r["counter"] for r in reads), "reads": sorted({r["read"] for r in reads if r["read"]})}


def salary(active, pid):
    return float(tx.current_salary(tx.contract_for_player(active, pid)) or 0.0)


def build_packages(active, user, partner, today, per_target=12, targets=4):
    """Salary-matched offers for several of his players: your players nearest each one's salary, alone, with one or
    two of your picks, or in pairs; only packages the trade rules allow, up to ``per_target`` each."""
    mine = [p["id"] for p in roster(active, user)[1:14]]
    picks = [p["id"] for p in tx.tradeable_picks_for_team(active, user)][:4]
    out = []
    used = 0
    for target in [p["id"] for p in roster(active, partner)[1:12]]:
        if used >= targets:
            break
        pay = salary(active, target)
        near = sorted(mine, key=lambda m: abs(salary(active, m) - pay))[:5]
        combos = [(m,) for m in near] + [(m, pk) for m in near for pk in picks[:3]] + [
            (m, a, b) for m in near[:3] for a, b in itertools.combinations(picks, 2)] + [
            pair for pair in itertools.combinations(near[:4], 2)]
        kept = []
        for combo in combos:
            give = [spec("pick" if c.startswith("pick_") else "player", c) for c in combo]
            pkg = package(user, partner, give, [spec("player", target)])
            cand = offers.offer_candidate(active, pkg, today, 7)
            if (cand.get("legality") or {}).get("status") != "legal":
                continue
            if offers.rule_refusal(offers._evaluation(cand, partner)) and kept:
                break  # a player he will not move: one row says so, then the next player
            kept.append(pkg)
            if len(kept) >= per_target:
                break
        if kept:
            used += 1
            out += kept
    return out


def part_bc(active, save, user, today, partners):
    rows = []
    for abbrev in partners:
        partner = tx.resolve_team(active, abbrev)["id"]
        for pkg in build_packages(active, user, partner, today):
            try:
                rows.append({**measure(active, save, pkg, user, today), "abbrev": abbrev})
            except Exception as exc:  # noqa: BLE001 - a package the engine refuses to build: skip it
                rows.append({"abbrev": abbrev, "error": str(exc)[:120]})
    legal = [r for r in rows if r.get("legal") and r.get("answer")]
    gaps = [abs(BANDS.index(r["read"]) - BANDS.index(r["true"])) for r in legal]
    yes_read = [r for r in legal if r["read"] == "yes"]
    yes_real = [r for r in legal if r["answer"] == "yes"]
    by_precision = {}
    for r in legal:
        bucket = by_precision.setdefault(r["precision"], {"n": 0, "same": 0})
        bucket["n"] += 1
        bucket["same"] += r["read"] == r["true"]
    summary = {"packages": len(rows), "legal_answered": len(legal),
               "same_band": sum(g == 0 for g in gaps), "one_band_off": sum(g == 1 for g in gaps),
               "worst_gap": max(gaps or [0]),
               "read_yes_then_real_yes": f"{sum(r['answer'] == 'yes' for r in yes_read)}/{len(yes_read)}",
               "real_yes_read_yes": f"{sum(r['read'] == 'yes' for r in yes_real)}/{len(yes_real)}",
               "real_yes_read_close": sum(r["read"] == "close" for r in yes_real),
               "by_precision": by_precision,
               "answers": {a: sum(r["answer"] == a for r in legal) for a in sorted({r["answer"] for r in legal})}}
    near = [r for r in legal if abs(r["margin"]) <= 10.0 and r["true"] != "no"]
    summary["near_line"] = {"n": len(near), "same_band": sum(r["read"] == r["true"] for r in near),
                            "yes_answers": sum(r["answer"] == "yes" for r in near),
                            "yes_answers_read_likely": sum(r["answer"] == "yes" and r["read"] == "yes" for r in near)}
    # (b) stepping: per partner, the packages in margin order, where the read and the answer flip.
    stepping = {}
    for abbrev in partners:
        team = sorted([r for r in legal if r["abbrev"] == abbrev and r["true"] != "no"], key=lambda r: r["margin"])
        if not team:
            continue
        flip_answer = next((r["margin"] for r in team if r["answer"] == "yes"), None)
        flip_read = next((r["margin"] for r in team if r["read"] == "yes"), None)
        close = [r for r in team if r["read"] == "close"]
        stepping[abbrev] = {"offset": team[0]["offset"], "precision": team[0]["precision"],
                            "first_yes_answer_at_margin": flip_answer, "first_likely_read_at_margin": flip_read,
                            "close_reads": len(close), "close_reads_answered_yes": sum(r["answer"] == "yes" for r in close),
                            "close_margin_range": [min((r["margin"] for r in close), default=None),
                                                   max((r["margin"] for r in close), default=None)],
                            "steps": [(r["margin"], r["read"], r["answer"]) for r in team]}
    return summary, stepping, rows


def part_step(save, user, today, partner_ids):
    """Stepping one package in tiny amounts across a GM's line (margin -10 to +10 in steps of 0.25, in the deal's
    star-scale units): where his read changes in this two-week stretch and the next three, against his line at 0."""
    out = {}
    for partner in partner_ids:
        rows = []
        for period in range(4):
            day = (date.fromisoformat(today) + timedelta(days=14 * period)).isoformat()
            spread = offers.READ_SPREAD[offers.read_precision(save, partner)]
            shift = spread * offers.read_offset(save, partner, user, day)
            steps = [round(-10 + 0.25 * i, 2) for i in range(81)]
            bands = [offers.band_for(m + shift) for m in steps]
            flips = [steps[i] for i in range(1, len(steps)) if bands[i] != bands[i - 1]]
            same = all(offers.band_for(m + shift) == b for m, b in zip(steps, bands))  # a second pass: same reads
            rows.append({"from": day, "read_changes_at_margin": flips, "repeat_same": same,
                         "close_window": [m for m, b in zip(steps, bands) if b == "close"][:1] +
                                         [m for m, b in zip(steps, bands) if b == "close"][-1:]})
        out[partner] = {"precision": offers.read_precision(save, partner), "stretches": rows}
    return out


def part_d(active, save, user, today, partner_abbrev, rows):
    """An acceptable offer A, withdrawn; then a materially worse B about the same player, in five situations."""
    partner = tx.resolve_team(active, partner_abbrev)["id"]
    yes = sorted([r for r in rows if r.get("abbrev") == partner_abbrev and r.get("answer") == "yes"],
                 key=lambda r: r["margin"])
    pair = None
    for a in yes:
        for b in yes:
            if b["get"] == a["get"] and b["margin"] < a["margin"] - 6.0 and b["margin"] >= 0:
                pair = (a, b)
                break
        if pair:
            break
    if not pair:
        return {"error": "no pair of acceptable offers far enough apart"}
    a, b = pair
    to_pkg = lambda r: package(user, partner, [spec("pick" if i.startswith("pick_") else "player", i) for i in r["give"]],
                               [spec("player", i) for i in r["get"]])
    pa, pb = to_pkg(a), to_pkg(b)
    other_target = next((p["id"] for p in roster(active, partner)[2:9] if p["id"] not in a["get"]), None)

    def run(case, *, days=0, injure=None, different=False):
        work = scratch(save)
        res = offers.make_offer(active, work, payload(active, pa), user, today)
        talk = res["talk"]
        first = talk["thread"][-1]["text"]
        offers.withdraw(active, work, res["offer"], talk, today)
        (res["offer"].get("offer_context") or {})["status"] = "rejected_by_user"
        when = (date.fromisoformat(today) + timedelta(days=days)).isoformat()
        if injure:
            work["injury_events"].append({"player_id": injure, "start_date": when, "return_date":
                                          (date.fromisoformat(when) + timedelta(days=20)).isoformat(), "injury": "test"})
        pkg = pb
        if different and other_target:
            pkg = package(user, partner, pb["from_assets"], [spec("player", other_target)])
        before = standing(work, partner, when)
        memory = offers.memory_check(active, work, partner, user, pkg, None, 1.0, when)
        res2 = offers.make_offer(active, work, payload(active, pkg), user, when)
        after = standing(work, partner, when)
        entry = offers.entries(work, partner)[-1]
        return {"case": case, "first_answer": first, "second_answer": entry["answer"],
                "second_words": res2["talk"]["thread"][-1]["text"], "standing_change": round(after - before, 2),
                "memory_strength": (memory or {}).get("strength"), "memory_why": (memory or {}).get("why"),
                "retabled": bool((res2["talk"].get("table") or {}).get("memory_n") == 1 and res2["talk"]["stage"] == "offer")}

    main = a["get"][0]
    cases = [run("at once"), run("main player hurt since", injure=main), run("10 days later", days=10),
             run("20 days later", days=20), run("30 days later", days=30),
             run("different player asked for", different=True)]
    control = scratch(save)
    plain = offers.make_offer(active, control, payload(active, pb), user, today)
    return {"partner": partner_abbrev, "offer_a": {"give": a["give"], "get": a["get"], "margin": a["margin"]},
            "offer_b": {"give": b["give"], "get": b["get"], "margin": b["margin"]},
            "b_without_history": plain["talk"]["thread"][-1]["text"], "cases": cases}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=".")
    parser.add_argument("--saves", required=True)
    parser.add_argument("--save", required=True)
    parser.add_argument("--a-save", required=True)
    parser.add_argument("--partners", default="BKN,BOS,DET,MIA")
    parser.add_argument("--memory-partner", default="")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    root, saves = Path(args.root), Path(args.saves)
    canonical = load_app_canonical(root)
    active = active_canonical(canonical, saves / args.save)
    save = ensure_league_save_defaults(load_save(saves / args.save), canonical)
    user = save["meta"]["user_team_id"]
    today = save["state"]["current_date"][:10]
    partners = [p for p in args.partners.split(",") if p]
    started = time.time()
    summary, stepping, rows = part_bc(active, save, user, today, partners)
    print("(b,c)", json.dumps(summary), round(time.time() - started, 1), "s", flush=True)
    for abbrev, row in stepping.items():
        print(" ", abbrev, {k: v for k, v in row.items() if k != "steps"}, flush=True)
    step = part_step(save, user, today, [tx.resolve_team(active, a)["id"] for a in partners[:3]])
    print("(b) stepping", json.dumps(step), flush=True)
    memory = {}
    for abbrev in ([args.memory_partner] if args.memory_partner else partners):
        memory = part_d(active, save, user, today, abbrev, rows)
        if "error" not in memory:
            break
    print("(d)", json.dumps(memory, indent=1), flush=True)
    a_packages = [package(user, tx.resolve_team(active, r["abbrev"])["id"],
                          [spec("pick" if i.startswith("pick_") else "player", i) for i in r["give"]],
                          [spec("player", i) for i in r["get"]]) for r in rows if r.get("give")][::2]
    part = part_a(root, saves, args.a_save, canonical, active_canonical(canonical, saves / args.a_save), user, today,
                  a_packages)
    print("(a)", json.dumps({k: v for k, v in part.items()}), flush=True)
    Path(args.out).write_text(json.dumps({"a": part, "bc": summary, "stepping": stepping, "step": step, "d": memory,
                                         "rows": rows},
                                         indent=1))


if __name__ == "__main__":
    main()
