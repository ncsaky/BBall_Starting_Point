"""PASS7-LOCKER-ROOM scenarios (research harness; nothing here changes the game).

Each scenario copies the Washington base save (output/pass7/saves/p7_was_base.json: Dec 7 2034, 18-4, a champion
core, the user's career copied at the start of this pass) with save_copy, makes a change (a forced trade, a talk, a
promise), then sims DAYS days with the same seed as the no-trade control, so each result can be read beside the
control. Everything here runs on copies in output/pass7/saves; the live saves are never opened.

    PYTHONPATH=src python scripts/research/pass7_locker.py --only control icon friends
    PYTHONPATH=src python scripts/research/pass7_locker.py --summarize
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parents[1]
import loyalty_experiments_1215 as L  # noqa: E402

BASE = ROOT / "output/pass7/saves/p7_dec7.json"   # the Dec 7 2034 Washington copy (p7_was_base is the user's live playtest: never read it)
SAVES = ROOT / "output/pass7/saves"
OUT = ROOT / "output/pass7/experiments"
DAYS, SEED = 30, 4242
WAS = "team_was"
START = "2034-12-06"

EXPERIMENTS: dict[str, dict[str, Any]] = {
    "control": {"what": "no trade, no talks"},
    "control_late": {"what": "no trade; the base played forward nine days to Dec 16 (signings made last summer can be traded from Dec 15)", "pre_days": 9},
    "icon": {"what": "A contender trades its franchise icon: AJ Dybantsa (8 seasons, two titles here, close to four teammates)",
             "from": WAS, "to": "team_sas", "out": ["player_was-aj-dybantsa"], "back": "closest_salary", "search": True},
    "friends": {"what": "A friendship is separated: Kasparas Jakucionis (close friend of several teammates) for Oklahoma City's closest salary",
                "from": WAS, "to": "team_okc", "out": ["player_mil-kasparas-jakucionis"], "back": "closest_salary", "search": True},
    "fresh_signing": {"what": "A player is traded five months after being talked into signing: Najai Hines (signed Jul 1)",
                      "from": WAS, "to": "team_chi", "out": ["rookie_player_2028-team-lac-najai-hines"], "back": "cheapest", "pre_days": 9},
    "signed_rotation": {"what": "A rotation player is traded soon after signing: Collin Murray-Boyles (24 minutes a night, re-signed Sep 2) for the closest salary",
                        "from": WAS, "to": "team_chi", "out": ["player_tor-collin-murray-boyles"], "back": "closest_salary", "search": True,
                        "pre_days": 9},
    "granted": {"what": "A trade request granted: Remy Wallace-Rhodes had asked out (set on the copy), then moved to a team that suits him",
                "from": WAS, "to": "team_chi", "out": ["rookie_player_2034-team-was-remy-wallace-rhodes"], "back": "cheapest",
                "setup": "asked_out"},
    "ordinary": {"what": "A normal, inconsequential trade: Rocco VanDijk (16 minutes, 3 seasons) for a similar salary",
                 "from": WAS, "to": "team_det", "out": ["rookie_player_2030-team-chi-rocco-vandijk"], "back": "cheapest"},
}


def distribution(path: Path, canonical: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.app_actions import active_canonical
    from nba_gm_data.player_people import mood_score
    from nba_gm_data.save import ensure_league_save_defaults, load_save, locker_team_view
    save = ensure_league_save_defaults(load_save(path), canonical)
    active = active_canonical(canonical, path)
    teams = {}
    for team in active["teams"]:
        tid = team["id"]
        view = locker_team_view(active, save, tid) if tid else {}
        stored = (save.get("team_morale") or {}).get(tid) or {}
        teams[tid] = {"overall": round(float(view.get("overall", stored.get("overall", 55))), 1),
                      "chemistry": round(float(view.get("chemistry", stored.get("chemistry", 55))), 1),
                      "confidence": round(float(view.get("confidence", stored.get("confidence", 55))), 1),
                      "stored_overall": round(float(stored.get("overall", 55)), 1)}
    moods = sorted(round(mood_score(save, p["id"])) for p in active["players"] if p.get("team_id"))
    n = len(moods)
    ladder = ((save.get("player_people") or {}).get("ladder") or {})
    stages = {}
    for row in ladder.values():
        stages[row.get("stage") or "content"] = stages.get(row.get("stage") or "content", 0) + 1
    over = sorted(t["overall"] for t in teams.values())
    return {"date": (save.get("state") or {}).get("current_date"), "team_overall_pctiles": [over[int(n_ * (len(over) - 1))] for n_ in (0, .1, .25, .5, .75, .9, 1)],
            "teams_at_95_plus": sum(1 for v in over if v >= 95), "moods_95_plus": sum(1 for m in moods if m >= 95),
            "moods_pctiles": [moods[int(q * (n - 1))] for q in (0, .1, .25, .5, .75, .9, 1)], "moods_under_30": sum(1 for m in moods if m < 30),
            "stages": stages, "was": teams.get(WAS), "teams": teams}


def run(name: str, canonical: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.app_actions import dispatch_app_action
    from nba_gm_data.save import load_save, write_save
    from nba_gm_data.save_copy import copy_save
    spec = EXPERIMENTS[name]
    L.EXPERIMENTS[name] = spec
    SAVES.mkdir(parents=True, exist_ok=True)
    path = SAVES / f"p7_x_{name}.json"
    if path.exists():
        raise SystemExit(f"{path} exists: remove the experiment's files first")
    copy_save(BASE, path)
    teams = [WAS] + ([spec["to"]] if spec.get("to") else [])
    record: dict[str, Any] = {"name": name, "what": spec["what"], "days": DAYS, "seed": SEED}
    if spec.get("setup") == "asked_out":
        save = load_save(path)
        pid = spec["out"][0]
        save["player_people"]["ladder"][pid] = {"team_id": WAS, "stage": "wants_out", "concern": "role", "voiced": "role",
                                                "since": "2034-12-01", "months": 0, "public": False, "deadline": "2035-02-05"}
        write_save(path, save)
    if spec.get("pre_days"):
        dispatch_app_action("advance_save", {"save_name": path.name, "days": spec["pre_days"], "seed": SEED}, root=ROOT, save_dir=SAVES)
    record["before"] = L.measure(canonical, path, teams, [], START)
    if not name.startswith("control"):
        record["trade"] = L.make_trade(canonical, path, spec)
        if record["trade"]["partner"] not in teams:
            teams.append(record["trade"]["partner"])
            record["before"]["teams"][record["trade"]["partner"]] = None
        record["right_after"] = L.measure(canonical, path, teams, record["trade"]["out_ids"], START)
    record["dist_right_after"] = distribution(path, canonical)
    began = time.time()
    result = dispatch_app_action("advance_save", {"save_name": path.name, "days": DAYS, "seed": SEED}, root=ROOT, save_dir=SAVES)
    inner = result.get("result") or {}
    record["sim"] = {"status": result.get("status"), "through_date": inner.get("through_date") or result.get("through_date"),
                     "seconds": round(time.time() - began, 1)}
    record["after"] = L.measure(canonical, path, teams, (record.get("trade") or {}).get("out_ids") or [], START)
    record["dist_after"] = distribution(path, canonical)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(record, indent=1, default=str))
    return record


def summarize() -> None:
    control = json.loads((OUT / "control.json").read_text())
    print("CONTROL (no trade): WAS team numbers", control["dist_right_after"]["was"], "->", control["dist_after"]["was"])
    print("   league after:", {k: v for k, v in control["dist_after"].items() if k not in ("teams", "was")})
    print("   events (ladder steps) in control:", len(control["after"]["events"]), " news:", len(control["after"]["news"]))
    for path in sorted(OUT.glob("*.json")):
        rec = json.loads(path.read_text())
        if rec["name"].startswith("control"):
            continue
        control = json.loads((OUT / ("control_late.json" if rec.get("pre_days") or EXPERIMENTS[rec["name"]].get("pre_days") else "control.json")).read_text())
        trade = rec["trade"]
        print(f"\n== {rec['name']}: {rec['what']}")
        print(f"   out {trade['out']} back {trade['back']}; computer would accept: {trade['computer_answer']['accepted_by_all']}; promises broken: {trade['promises_broken']}")
        rows = []
        for pid, now in rec["after"]["teams"][WAS]["players"].items():
            before = rec["before"]["teams"][WAS]["players"].get(pid)
            right = rec["right_after"]["teams"][WAS]["players"].get(pid)
            base = control["after"]["teams"][WAS]["players"].get(pid)
            if not before or not right or pid in trade["out_ids"] + trade["back_ids"]:
                continue
            rows.append((round(right["mood"] - before["mood"], 1), now["name"], before["mood"], right["mood"], now["mood"],
                         (base or {}).get("mood"), now["stage"], (base or {}).get("stage")))
        print("   stayers (change on the trade day; mood before -> right after -> 30 days later (control); stage (control)):")
        for r in sorted(rows)[:9]:
            print(f"      {r[1]:<22} {r[0]:+5.1f}   {r[2]:.0f} -> {r[3]:.0f} -> {r[4]:.0f} ({r[5]})   {r[6]} ({r[7]})")
        moved = [r[0] for r in rows]
        print(f"   across {len(rows)} stayers: mean change {sum(moved) / max(1, len(moved)):+.2f}, worst {min(moved):+.1f}, untouched (|x|<0.5) {sum(1 for v in moved if abs(v) < 0.5)}")
        print("   WAS team numbers:", rec["dist_right_after"]["was"], "->", rec["dist_after"]["was"], " control:", control["dist_after"]["was"])
        base_events = {(e.get("player_id"), e.get("date"), e.get("stage")) for e in control["after"]["events"]}
        extra = [e for e in rec["after"]["events"] if (e.get("player_id"), e.get("date"), e.get("stage")) not in base_events]
        print(f"   complaint-ladder steps beyond the control: {len(extra)}; inbox items: {len(rec['after']['inbox'])} (control {len(control['after']['inbox'])})")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", nargs="*", default=list(EXPERIMENTS))
    parser.add_argument("--summarize", action="store_true")
    args = parser.parse_args()
    if args.summarize:
        summarize()
        return 0
    from nba_gm_data.app_actions import load_app_canonical
    canonical = load_app_canonical(ROOT)
    for name in args.only:
        began = time.time()
        rec = run(name, canonical)
        print(f"{name}: done in {time.time() - began:.0f}s; sim {rec['sim']}; WAS {rec['dist_after']['was']}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
