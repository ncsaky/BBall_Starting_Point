"""PASS 7.1: one later summer's free agency, run on an isolated copy of a June save, with the 2026 research rows read as
before the fix (``--mode before``) or not at all after the first season (``--mode after``). Same seed, same save, same
code otherwise; the asks are cleared first so both runs seed them afresh. Never touches the source save.

    PYTHONPATH=src .venv/bin/python scripts/research/pass71_fa_compare.py run --mode after --seed 1 \
        --src output/pass71/saves/p7_jun28.json --work output/pass71/run_after --out output/pass71/after_s1.json
    PYTHONPATH=src .venv/bin/python scripts/research/pass71_fa_compare.py report output/pass71/before_s1.json output/pass71/after_s1.json
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
os.environ.setdefault("NBA_GM_HEADLESS", "1")


def copy_family(src: Path, work: Path) -> Path:
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)
    stem = src.name[: -len(".json")]
    for item in src.parent.iterdir():
        if item.name.startswith(stem + ".") and ".backup-" not in item.name and ".previous" not in item.name:
            shutil.copy2(item, work / item.name)
    return work / src.name


def snapshot(canonical, save):
    from nba_gm_data.save import canonical_with_save
    from nba_gm_data.save import player_attribute_summary  # noqa: F401  (kept for parity with other probes)
    active = canonical_with_save(canonical, save)
    return active


def contract_rows(save):
    out = {}
    for pid, c in (save.get("contract_overrides") or {}).items():
        seasons = [s for s in (c.get("seasons") or []) if s.get("salary") is not None]
        if not seasons:
            continue
        out[pid] = {"start": c.get("signed_date") or c.get("start_season") or seasons[0].get("season"),
                    "first": float(seasons[0]["salary"]) / 1e6, "years": len(seasons),
                    "total": sum(float(s["salary"]) for s in seasons) / 1e6}
    return out


def run(args):
    from nba_gm_data import contract_ai, play
    from nba_gm_data.app_actions import advance_free_agency_action, advance_re_signing_action, load_app_canonical
    from nba_gm_data.save import load_save, write_save, canonical_with_save
    from nba_gm_data import cap_ledger

    path = copy_family(Path(args.src), Path(args.work))
    if args.mode == "before":
        contract_ai.free_agent_research_applies = lambda _season: True   # the old behaviour: every summer reads the rows
    canonical = load_app_canonical(ROOT)
    save = load_save(path)
    state = save["free_agency_state"]
    for key in ("player_asks_millions", "fitted_ask_salary_bounds_millions", "player_ask_changes_millions"):
        state[key] = {}
    write_save(path, save)
    pool_before = list(save.get("free_agent_player_ids") or [])
    contracts_before = contract_rows(save)
    team = (save.get("meta") or {}).get("user_team_abbrev") or "WAS"
    payload = {"team": team, "seed": args.seed, "mode": "day"}
    out = advance_re_signing_action(canonical, path, payload, root=ROOT)
    print("re-signing step:", out.get("status"), flush=True)
    result = advance_free_agency_action(canonical, path, {**payload, "mode": "end", "follow_advice": True}, root=ROOT)
    print("free agency end:", {k: v for k, v in result.items() if not isinstance(v, (dict, list))}, flush=True)
    save = load_save(path)
    active = canonical_with_save(canonical, save)
    from nba_gm_data.transactions import with_transaction_context
    priced = with_transaction_context(active)
    players = {p["id"]: p for p in active["players"]}
    vals = {v["player_id"]: v for v in priced["player_asset_valuations"]}
    rank = {pid: i + 1 for i, (pid, _v) in enumerate(sorted(vals.items(), key=lambda kv: -float(kv[1]["on_court_value"])))}
    after = contract_rows(save)
    signed = []
    for pid, row in after.items():
        old = contracts_before.get(pid)
        if old and abs(old["first"] - row["first"]) < 1e-6 and old["years"] == row["years"]:
            continue
        p = players.get(pid) or {}
        signed.append({"id": pid, "name": p.get("name"), "age": p.get("age"), "rank": rank.get(pid), "team": p.get("team_id"),
                       "was_pool": pid in pool_before, **row})
    unsigned = []
    for pid in save.get("free_agent_player_ids") or []:
        p = players.get(pid) or {}
        unsigned.append({"id": pid, "name": p.get("name"), "age": p.get("age"), "rank": rank.get(pid),
                         "ask": (save["free_agency_state"].get("player_asks_millions") or {}).get(pid)})
    asks = {pid: a for pid, a in (save["free_agency_state"].get("player_asks_millions") or {}).items()}
    season = play.contract_start_season_for_signing(save)
    payrolls = {}
    for team_row in active["teams"]:
        try:
            pay = cap_ledger.team_payroll(active, save, team_row["id"], season)
            payrolls[team_row["id"]] = {"cap_payroll": pay["cap_payroll"] / 1e6, "tax_line": pay["lines"].get("tax_line", 0) / 1e6
                                        if "tax_line" in pay["lines"] else None}
        except Exception as exc:  # pragma: no cover
            payrolls[team_row["id"]] = {"error": str(exc)}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps({"mode": args.mode, "seed": args.seed, "signed": signed, "unsigned": unsigned,
                                          "asks": asks, "payrolls": payrolls, "pool_before": len(pool_before),
                                          "lines": (cap_ledger.team_payroll(active, save, active["teams"][0]["id"], season)["lines"])},
                                         indent=1, default=str))
    print("wrote", args.out, "signed", len(signed), "unsigned", len(unsigned), flush=True)


def report(args):
    a, b = (json.loads(Path(p).read_text()) for p in (args.before, args.after))
    def stats(rows, key):
        v = sorted(r[key] for r in rows if r.get(key) is not None)
        return "n=%d total=%.0f mean=%.1f median=%.1f p90=%.1f max=%.1f" % (
            len(v), sum(v), statistics.mean(v) if v else 0, statistics.median(v) if v else 0, v[int(len(v) * .9)] if v else 0, v[-1] if v else 0)
    for label, d in (("BEFORE", a), ("AFTER", b)):
        pool_signed = [r for r in d["signed"] if r["was_pool"]]
        print("==", label, "pool", d["pool_before"], "| signed from pool", len(pool_signed), "| unsigned left", len(d["unsigned"]))
        print("   first-year salary $M:", stats(pool_signed, "first"))
        print("   years:", {y: sum(1 for r in pool_signed if r["years"] == y) for y in range(1, 6)})
        top = [r for r in pool_signed if (r.get("rank") or 999) <= 100]
        print("   top-100 signings:", len(top), "| first-year", stats(top, "first"))
        left_top = [r for r in d["unsigned"] if (r.get("rank") or 999) <= 150]
        print("   unsigned in the league's top 150:", len(left_top), [(r["name"], r["rank"]) for r in left_top[:8]])
        print("   asks: ", stats([{"v": v} for v in d["asks"].values()], "v"))
    names = {r["id"]: r for r in a["signed"]}
    print("\n== biggest per-player differences in first-year salary (after - before), players signed in both")
    diffs = []
    for r in b["signed"]:
        o = names.get(r["id"])
        if o:
            diffs.append((r["first"] - o["first"], r, o))
    diffs.sort(key=lambda t: -abs(t[0]))
    for d, r, o in diffs[: args.top]:
        print("  %-24s rank %-4s age %-4s before %5.1fM x%d -> after %5.1fM x%d" % (r["name"], r["rank"], r["age"], o["first"], o["years"], r["first"], r["years"]))
    print("  players signed in only one run: before-only %d, after-only %d" % (
        len({r['id'] for r in a['signed']} - {r['id'] for r in b['signed']}), len({r['id'] for r in b['signed']} - {r['id'] for r in a['signed']})))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--mode", choices=["before", "after"], required=True)
    r.add_argument("--seed", type=int, default=1)
    r.add_argument("--src", required=True)
    r.add_argument("--work", required=True)
    r.add_argument("--out", required=True)
    r.set_defaults(fn=run)
    q = sub.add_parser("report")
    q.add_argument("before")
    q.add_argument("after")
    q.add_argument("--top", type=int, default=25)
    q.set_defaults(fn=report)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
