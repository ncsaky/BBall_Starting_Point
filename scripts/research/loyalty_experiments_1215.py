"""PASS61-LOYALTY controlled experiments (investigation only; nothing here changes the game).

Each experiment copies the pristine Feb 5 2035 base (the morning of the trade deadline, before the Kessler trade) with
save_copy, makes one trade, then sims 28 days with the same seed as a no-trade control (so the month's first-day checks
on Mar 1, the complaint ladder, the AI front offices' answers and the team's name as a place to play, all run). The
trade is forced through (accepted for both sides, as the test suite does) so that the consequences can be measured for
trades the computer would or would not take; the computer's own answer is recorded beside it.

    PYTHONPATH=src python scripts/research/loyalty_experiments_1215.py --only control kessler icon promise dump det_icon

Writes output/p61-loyalty/experiments/<name>.json and a summary line per experiment.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
BASE = Path("/Users/noahtyler/Developer/BBall_data/BBall_Starting_Point/.claude/worktrees/pass61-1215/output/p61/base/p61_was_feb05.json")
SAVES = ROOT / "output/p61-loyalty/saves"
OUT = ROOT / "output/p61-loyalty/experiments"
DAYS, SEED = 28, 4242
WAS = "team_was"

# name: (description, from_team, [players out], to_team, how to pick the return, extra assets out)
EXPERIMENTS: dict[str, dict[str, Any]] = {
    "control": {"what": "no trade"},
    "kessler": {"what": "the real Feb 5 trade: Kessler (extended 50 days ago, a 2034 champion here) and Hines with three "
                        "firsts and two seconds for Mokoena",
                "from": WAS, "to": "team_den", "out": ["player_lal-walker-kessler", "rookie_player_2028-team-lac-najai-hines"],
                "out_picks": ["pick_future-ind-2037-1-own", "pick_future-was-2037-1-own", "pick_future-was-2039-1-own",
                              "pick_future-ind-2035-2-own", "pick_future-was-2040-2-own"],
                "back": ["rookie_player_2030-team-bkn-yusuf-mokoena"]},
    "icon": {"what": "AJ Dybantsa (8 seasons, franchise icon, two titles here, close friend of four teammates, the "
                     "owner's favourite) for San Antonio's closest salary", "from": WAS, "to": "team_sas",
             "out": ["player_was-aj-dybantsa"], "back": "closest_salary", "search": True},
    "promise": {"what": "Kasparas Jakucionis (extended Dec 21 with a no-trade promise, close friend of five) for "
                        "Oklahoma City's closest salary", "from": WAS, "to": "team_okc",
                "out": ["player_mil-kasparas-jakucionis"], "back": "closest_salary", "search": True},
    "dump": {"what": "Efe Fall II (drafted here, four seasons, close friend of five, $18.5M) for Chicago's cheapest "
                     "player: a salary dump", "from": WAS, "to": "team_chi",
             "out": ["rookie_player_2030-team-was-efe-fall-ii"], "back": "cheapest"},
    "det_icon": {"what": "an AI team below the limits: Detroit's longest-serving star for New York's closest salary",
                 "from": "team_det", "to": "team_nyk", "out": "longest_star", "back": "closest_salary", "search": True},
}


def salary(active: dict[str, Any], player_id: str, season: str) -> float:
    for contract in active.get("contracts", []) or []:
        if contract.get("player_id") == player_id:
            for row in contract.get("seasons") or []:
                if row.get("season") == season:
                    return float(row.get("salary") or 0.0)
    return 0.0


def roster(active: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    return [p for p in active.get("players", []) if p.get("team_id") == team_id]


def measure(canonical: dict[str, Any], path: Path, focus_teams: list[str], extra_ids: list[str], since: str) -> dict[str, Any]:
    from nba_gm_data import owner, team_place
    from nba_gm_data.app_actions import active_canonical
    from nba_gm_data.player_people import mood_score, mood_word
    from nba_gm_data.save import ensure_league_save_defaults, load_save
    save = ensure_league_save_defaults(load_save(path), canonical)
    active = active_canonical(canonical, path)
    ladder = ((save.get("player_people") or {}).get("ladder") or {})
    teams = {}
    for tid in focus_teams:
        ids = [p["id"] for p in roster(active, tid)]
        players = {}
        for pid in ids + [x for x in extra_ids if x not in ids]:
            morale = (save.get("player_morale") or {}).get(pid) or {}
            row = ladder.get(pid) or {}
            players[pid] = {"name": next((p.get("name") for p in active["players"] if p["id"] == pid), pid),
                            "team": next((p.get("team_id") for p in active["players"] if p["id"] == pid), None),
                            **{k: morale.get(k) for k in ("overall", "role_satisfaction", "team_confidence", "contract_satisfaction")},
                            "mood": mood_score(save, pid), "word": mood_word(save, pid),
                            "stage": row.get("stage") or "content", "concern": row.get("concern"), "public": row.get("public")}
        record = (save.get("team_records") or {}).get(tid) or {}
        teams[tid] = {"morale": (save.get("team_morale") or {}).get(tid), "fans": (save.get("fan_confidence") or {}).get(tid),
                      "record": [record.get("wins"), record.get("losses")], "place": team_place.summary(save, tid),
                      "players": players}
    people = save.get("player_people") or {}
    events = [e for e in people.get("events") or [] if str(e.get("date")) > since]
    news = [n for n in save.get("news_items") or [] if str(n.get("date")) > since
            and n.get("kind") in ("player_mood", "team_place", "contract_talks", "owner_job", "teammates")]
    inbox = [i for i in save.get("inbox_items") or [] if str(i.get("date")) > since and i.get("kind") in ("player_mood",)]
    job = owner.job(save) if owner.enabled(save) else {}
    agencies = {a: r for a, r in (((save.get("contract_talks") or {}).get("agencies") or {}).get(WAS) or {}).items()}
    return {"date": (save.get("state") or {}).get("current_date"), "teams": teams, "events": events,
            "news": [{"date": n["date"], "kind": n["kind"], "headline": n["headline"]} for n in news],
            "inbox": [{"date": i["date"], "headline": i["headline"]} for i in inbox],
            "owner_meter": owner.meter(save) if owner.enabled(save) else None,
            "owner_events": [e for e in (job.get("events") or []) if str(e.get("date")) > since],
            "agencies": agencies, "league_log": [e for e in (people.get("league") or {}).get("log") or [] if str(e.get("date")) > since]}


def make_trade(canonical: dict[str, Any], path: Path, spec: dict[str, Any]) -> dict[str, Any]:
    """Build the trade on today's league, record the trade room's forecast and the computer's answer, then force it."""
    from nba_gm_data.app_actions import active_canonical
    from nba_gm_data.franchise_ties import franchise_tie
    from nba_gm_data.save import ensure_league_save_defaults, load_save, write_save
    from nba_gm_data.trade_morale import project_trade_morale
    from nba_gm_data.trade_pick_terms import compile_pick_rules
    from nba_gm_data.transactions import apply_trade_to_state, evaluate_trade
    save = ensure_league_save_defaults(load_save(path), canonical)
    active = active_canonical(canonical, path)
    today = str(save["state"]["current_date"])[:10]
    season = str(save["meta"]["season"])
    src, dst = spec["from"], spec["to"]
    out_ids = spec["out"]
    if out_ids == "longest_star":
        rows = [(franchise_tie(save, p, src), p) for p in roster(active, src)]
        rows = [(tie, p) for tie, p in rows if tie["star"]]
        out_ids = [max(rows, key=lambda r: (r[0]["seasons"], r[1]["id"]))[1]["id"]]
    out_salary = sum(salary(active, pid, season) for pid in out_ids)
    back = spec.get("back")
    if back == "closest_salary" and spec.get("search"):
        # The first partner (the named team, then the rest) whose closest salary makes a trade the cap rules allow:
        # the trade is forced past the computer's answer, never past the salary rules (apply re-checks them).
        order = [dst] + sorted(t["id"] for t in active.get("teams", []) if t["id"] not in (src, dst))
        found = None
        for team_id in order:
            for player in sorted(roster(active, team_id), key=lambda p: (abs(salary(active, p["id"], season) - out_salary), p["id"]))[:2]:
                specs = [{"team": src, "recipient": team_id, "assets": [{"kind": "player", "id": x} for x in out_ids]},
                         {"team": team_id, "recipient": src, "assets": [{"kind": "player", "id": player["id"]}]}]
                act2, assets2, _ = compile_pick_rules(active, [], specs)
                trial = evaluate_trade(act2, src, team_id, assets2[0], assets2[1], seed=1, date=today, context_ready=True)
                if (trial.get("legality") or {}).get("status") == "legal":
                    found = (team_id, player["id"])
                    break
            if found:
                break
        if not found:
            raise SystemExit(f"no legal closest-salary partner for {out_ids}")
        dst, back = found[0], [found[1]]
    elif back == "closest_salary":
        back = [min(roster(active, dst), key=lambda p: (abs(salary(active, p["id"], season) - out_salary), p["id"]))["id"]]
    elif back == "cheapest":
        back = [min((p for p in roster(active, dst) if salary(active, p["id"], season) > 0),
                    key=lambda p: (salary(active, p["id"], season), p["id"]))["id"]]
    from_specs = [{"kind": "player", "id": pid} for pid in out_ids] + [{"kind": "pick", "id": pk} for pk in spec.get("out_picks", [])]
    to_specs = [{"kind": "player", "id": pid} for pid in back]
    active2, assets, _terms = compile_pick_rules(active, [], [{"team": src, "recipient": dst, "assets": from_specs},
                                                              {"team": dst, "recipient": src, "assets": to_specs}])
    candidate = evaluate_trade(active2, src, dst, assets[0], assets[1], seed=1, date=today, context_ready=True)
    forecast = project_trade_morale(active, save, candidate["proposal"])
    answer = {"accepted_by_all": candidate.get("accepted_by_all"), "legality": candidate.get("legality"),
              "decisions": [{k: e.get(k) for k in ("perspective_team_id", "decision", "incoming_value", "outgoing_value", "accepted")}
                            for e in candidate.get("evaluations") or []]}
    candidate["accepted_by_all"] = True
    candidate["legality"] = {"status": "legal", "issues": [], "forced_over": (answer["legality"] or {}).get("issues")}
    save.setdefault("pending_trade_proposals", []).append(candidate)
    result = apply_trade_to_state(save, candidate["proposal"]["id"], date=today, canonical=canonical, save_label=str(path))
    if result.get("status") == "applied":
        write_save(path, save)
    names = {p["id"]: p.get("name") for p in active["players"]}
    return {"partner": dst, "out": [names.get(x, x) for x in out_ids], "out_ids": out_ids, "back": [names.get(x, x) for x in back],
            "back_ids": back, "out_salary": out_salary, "back_salary": sum(salary(active, x, season) for x in back),
            "computer_answer": answer, "status": result.get("status"), "promises_broken": result.get("promises_broken"),
            "forecast": forecast}


def run(name: str, canonical: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.app_actions import dispatch_app_action
    from nba_gm_data.save_copy import copy_save
    spec = EXPERIMENTS[name]
    SAVES.mkdir(parents=True, exist_ok=True)
    path = SAVES / f"p61_loyalty_{name}.json"
    if path.exists():
        raise SystemExit(f"{path} exists: remove the experiment's files first")
    copy_save(BASE, path)
    start = "2035-02-04"   # events dated the base day count (the trade and the first sim day are both Feb 5)
    teams = [WAS] + ([spec["to"]] if spec.get("to") and spec.get("to") != WAS else [])
    if spec.get("from") and spec["from"] not in teams:
        teams.insert(0, spec["from"])
    if name == "control":   # the no-trade baseline measures every team an experiment touches (searched partners too)
        partners = {json.loads(f.read_text()).get("trade", {}).get("partner") for f in OUT.glob("*.json")} if OUT.exists() else set()
        teams = sorted({t for e in EXPERIMENTS.values() for t in (e.get("from"), e.get("to")) if t} | {WAS} | {t for t in partners if t})
    record: dict[str, Any] = {"name": name, "what": spec["what"], "days": DAYS, "seed": SEED}
    record["before"] = measure(canonical, path, teams, [], start)
    if name != "control":
        record["trade"] = make_trade(canonical, path, spec)
        if record["trade"]["partner"] not in teams:     # a searched partner: measure it from here on
            teams.append(record["trade"]["partner"])
            record["before"]["teams"][record["trade"]["partner"]] = None
        record["right_after"] = measure(canonical, path, teams, record["trade"]["out_ids"], start)
    began = time.time()
    # The base day (Feb 5 2035) is the trade deadline: the sim stops there until the deadline is confirmed, as the
    # GUI's "continue past the deadline" button does. Confirmation only counts on the deadline day itself.
    payload = {"save_name": path.name, "days": DAYS, "seed": SEED, "trade_deadline_confirmed": "2035-02-05"}
    result = dispatch_app_action("advance_save", payload, root=ROOT, save_dir=SAVES)
    inner = result.get("result") or {}
    record["sim"] = {"status": result.get("status"), "through_date": inner.get("through_date") or result.get("through_date"),
                     "games": inner.get("games_simulated"), "seconds": round(time.time() - began, 1)}
    record["after"] = measure(canonical, path, teams, (record.get("trade") or {}).get("out_ids") or [], start)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(record, indent=1, default=str))
    return record


def summarize() -> None:
    """Print each experiment against the no-trade control: team numbers, the source team's players who stayed, the
    traded players, and anything that reached a later decision (complaint-ladder steps, news, owner, agencies)."""
    control = json.loads((OUT / "control.json").read_text())
    for path in sorted(OUT.glob("*.json")):
        rec = json.loads(path.read_text())
        if rec["name"] == "control":
            continue
        trade = rec["trade"]
        src = EXPERIMENTS[rec["name"]]["from"]
        print(f"\n== {rec['name']}: {rec['what']}")
        print(f"   out {trade['out']} (salary {trade['out_salary'] / 1e6:.1f}M) back {trade['back']} "
              f"({trade['back_salary'] / 1e6:.1f}M); computer would accept: {trade['computer_answer']['accepted_by_all']}; "
              f"promises broken: {trade['promises_broken']}; sim {rec['sim']}")
        for tid, team in rec["after"]["teams"].items():
            base = control["after"]["teams"].get(tid) or {}
            first = rec["before"]["teams"].get(tid) or {}     # a searched partner was not measured before the trade
            print(f"   {tid}: morale {first.get('morale')} -> {rec['right_after']['teams'][tid]['morale']}"
                  f" -> {team['morale']} (control {base.get('morale')}); record {team['record']} (control {base.get('record')});"
                  f" place {(first.get('place') or {}).get('value')} -> {(team['place'] or {}).get('value')}"
                  f" (control {(base.get('place') or {}).get('value')})")
            notes = [r for r in (team["place"] or {}).get("recent") or [] if r.get("date", "") > "2035-02-04"]
            if notes:
                print(f"      place notes: {notes}")
        rows = []
        for pid, now in rec["after"]["teams"][src]["players"].items():
            before = rec["before"]["teams"][src]["players"].get(pid)
            right = rec["right_after"]["teams"][src]["players"].get(pid)
            base = (control["after"]["teams"].get(src) or {}).get("players", {}).get(pid)
            if not before or not right or pid in trade["out_ids"]:
                continue
            hit = {k: round((right[k] or 0) - (before[k] or 0), 2) for k in ("team_confidence", "overall", "role_satisfaction")}
            gap = {k: round((now[k] or 0) - ((base or {}).get(k) or 0), 2) for k in ("team_confidence", "overall", "mood")} if base else {}
            rows.append((hit["team_confidence"], now["name"], hit, before["mood"], right["mood"], now["mood"],
                         (base or {}).get("mood"), now["stage"], (base or {}).get("stage"), gap))
        print("   players who stayed (trade-day change; mood before -> right after -> after 28 days (control); stage (control); after minus control):")
        for row in sorted(rows):
            print(f"      {row[1]:<24} {row[2]}  mood {row[3]} -> {row[4]} -> {row[5]} ({row[6]})  {row[7]} ({row[8]})  {row[9]}")
        for pid in trade["out_ids"] + trade["back_ids"]:
            b = next((t["players"].get(pid) for t in rec["before"]["teams"].values() if t and pid in t["players"]), None)
            r = next((t["players"].get(pid) for t in rec["right_after"]["teams"].values() if pid in t["players"]), None)
            a = next((t["players"].get(pid) for t in rec["after"]["teams"].values() if pid in t["players"]), None)
            if b and r and a:
                print(f"   moved {a['name']:<22} confidence {b['team_confidence']} -> {r['team_confidence']} -> {a['team_confidence']};"
                      f" mood {b['mood']} -> {r['mood']} -> {a['mood']}; stage {a['stage']} ({a['concern']})")
        base_events = {(e.get("player_id"), e.get("date"), e.get("stage")) for e in control["after"]["events"]}
        extra = [e for e in rec["after"]["events"] if (e.get("player_id"), e.get("date"), e.get("stage")) not in base_events]
        print(f"   complaint-ladder steps not in the control: {len(extra)}")
        for e in extra[:12]:
            print(f"      {json.dumps(e, default=str)[:220]}")
        news = [n for n in rec["after"]["news"] if n not in control["after"]["news"]]
        print(f"   news not in the control: {news[:8]}")
        print(f"   owner meter {rec['after']['owner_meter']} (control {control['after']['owner_meter']}); "
              f"owner events {rec['after']['owner_events']}; agencies changed: "
              f"{rec['after']['agencies'] != control['after']['agencies']}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", nargs="*", default=list(EXPERIMENTS))
    parser.add_argument("--summarize", action="store_true", help="compare the finished experiments with the control")
    args = parser.parse_args()
    if args.summarize:
        summarize()
        return 0
    from nba_gm_data.app_actions import load_app_canonical
    canonical = load_app_canonical(ROOT)
    for name in args.only:
        began = time.time()
        rec = run(name, canonical)
        was = rec["after"]["teams"][WAS]
        print(f"{name}: {rec['what']}", flush=True)
        if rec.get("trade"):
            t = rec["trade"]
            print(f"   trade {t['status']}: out {t['out']} back {t['back']}; computer would accept: {t['computer_answer']['accepted_by_all']}; "
                  f"promises broken {t['promises_broken']}", flush=True)
        print(f"   WAS after {DAYS} days: morale {was['morale']} record {was['record']} place {(was['place'] or {}).get('value')}; "
              f"owner {rec['after']['owner_meter']}; sim {rec['sim']}; took {time.time() - began:.0f}s", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
