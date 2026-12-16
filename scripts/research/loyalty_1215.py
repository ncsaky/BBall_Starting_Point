"""PASS61-LOYALTY (investigation only): how the game responds to trading long-time, recently extended, popular and
champion players. Reads saves; never writes one.

    PYTHONPATH=src python scripts/research/loyalty_1215.py snapshots --out output/p61-loyalty/snapshots.json \
        <save.json> [<save.json> ...]
    PYTHONPATH=src python scripts/research/loyalty_1215.py feb05 --save output/p61-loyalty/backups/2035-02-05/save.json

``snapshots``: every team's stored morale, chemistry and confidence (how many sit at the 0/100 limits), the spread of
player moods, and Washington's roster in detail (morale parts, mood, complaint stage, tenure, friends on the team,
contract). ``feb05``: the Kessler and Hines for Mokoena trade replayed through the game's own trade_morale on the
league of the morning of Feb 5 2035 (nothing saved), with what else the trade would touch (owner favourites, broken
promises, the team's name as a place to play).
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
USER_TEAM = "team_was"


def load_league(path: str | Path) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """(canonical, save, active) for a raw save file (a dated backup's save.json or a save_copy copy)."""
    from nba_gm_data.app_actions import load_app_canonical
    from nba_gm_data.save import canonical_with_save
    canonical = load_app_canonical(ROOT)
    save = json.loads(Path(path).read_text(encoding="utf-8"))
    active = canonical_with_save(canonical, save)
    active["_allow_internal_caches"] = True
    return canonical, save, active


def quantiles(values: list[float]) -> dict[str, float]:
    values = sorted(values)
    if not values:
        return {}
    def q(p: float) -> float:
        return round(values[min(len(values) - 1, int(p * (len(values) - 1) + 0.5))], 1)
    return {"p10": q(0.10), "p25": q(0.25), "median": q(0.5), "p75": q(0.75), "p90": q(0.90),
            "at_100": sum(1 for v in values if v >= 99.995), "at_0": sum(1 for v in values if v <= 0.005),
            "ge_95": sum(1 for v in values if v >= 95.0), "le_5": sum(1 for v in values if v <= 5.0), "n": len(values)}


def team_table(save: dict[str, Any], active: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data import team_place
    records = save.get("team_records") or {}
    rows = []
    for team in active.get("teams", []):
        tid = team["id"]
        morale = (save.get("team_morale") or {}).get(tid) or {}
        record = records.get(tid) or {}
        rows.append({"team": tid, "wins": int(record.get("wins") or 0), "losses": int(record.get("losses") or 0),
                     "overall": float(morale.get("overall", 58.0)), "chemistry": float(morale.get("chemistry", 58.0)),
                     "confidence": float(morale.get("confidence", 56.0)),
                     "fans": float((save.get("fan_confidence") or {}).get(tid, 55.0)),
                     "place": team_place.value(save, tid)})
    limits = {}
    for field in ("overall", "chemistry", "confidence", "fans"):
        limits[field] = quantiles([row[field] for row in rows])
    limits["all_three_at_100"] = sum(1 for r in rows if min(r["overall"], r["chemistry"], r["confidence"]) >= 99.995)
    limits["all_three_ge_95"] = sum(1 for r in rows if min(r["overall"], r["chemistry"], r["confidence"]) >= 95.0)
    return {"rows": rows, "limits": limits}


def player_spread(save: dict[str, Any], active: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.player_people import mood_score
    rostered = {p["id"] for p in active.get("players", []) if p.get("team_id")}
    morale = save.get("player_morale") or {}
    out = {}
    for field in ("overall", "role_satisfaction", "team_confidence", "contract_satisfaction"):
        out[field] = quantiles([float((morale.get(pid) or {}).get(field, 55.0)) for pid in rostered if pid in morale])
    out["mood_score"] = quantiles([mood_score(save, pid) for pid in rostered])
    ladder = ((save.get("player_people") or {}).get("ladder") or {})
    stages: dict[str, int] = {}
    for pid in rostered:
        stage = (ladder.get(pid) or {}).get("stage") or "content"
        stages[stage] = stages.get(stage, 0) + 1
    out["stages"] = stages
    return out


def roster(save: dict[str, Any], active: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    from nba_gm_data.franchise_ties import championship_rings, franchise_tie
    from nba_gm_data.player_friends import ensure, friends_of
    from nba_gm_data.player_people import expected_minutes, mood_score, mood_word, personality, standing
    from nba_gm_data.save import player_attribute_summary
    ensure(active, save)
    players = [p for p in active.get("players", []) if p.get("team_id") == team_id]
    ids = {p["id"] for p in players}
    names = {p["id"]: p.get("name") for p in active.get("players", [])}
    ladder = ((save.get("player_people") or {}).get("ladder") or {})
    talks = ((save.get("contract_talks") or {}).get("talks") or {})
    rows = []
    for p in players:
        pid = p["id"]
        morale = (save.get("player_morale") or {}).get(pid) or {}
        tie = franchise_tie(save, p, team_id)
        contract = (save.get("contract_overrides") or {}).get(pid) or {}
        talk = talks.get(f"{team_id}|{pid}") or {}
        signed = (talk.get("signed") or {}).get("date")
        lad = ladder.get(pid) or {}
        expected = expected_minutes(save, pid)
        rows.append({
            "id": pid, "name": p.get("name"), "age": p.get("display_age", p.get("age")), "pos": p.get("position"),
            "overall_rating": round(float(player_attribute_summary(active, pid).get("overall") or 0.0), 1),
            "expected_minutes": expected, "standing": standing(expected),
            "morale": {k: morale.get(k) for k in ("overall", "role_satisfaction", "team_confidence", "contract_satisfaction")},
            "mood": mood_score(save, pid), "mood_word": mood_word(save, pid),
            "stage": lad.get("stage") or "content", "concern": lad.get("concern"), "months": lad.get("months"),
            "personality": {k: v for k, v in personality(pid).items() if k in ("voice", "ego", "hand_set")},
            "tie": {k: tie[k] for k in ("seasons", "drafted", "star", "icon", "loyal")},
            "rings": championship_rings(save, p),
            "friends_here": [{"name": names.get(f["id"]), "bond": f["bond"]} for f in friends_of(save, pid) if f["id"] in ids],
            "friends_elsewhere": len([f for f in friends_of(save, pid) if f["id"] not in ids]),
            "contract": {"type": contract.get("offer_type") or contract.get("status"), "aav_m": round(float(contract.get("annual_salary") or 0) / 1e6, 1) if contract.get("annual_salary") else None,
                         "signed_season": contract.get("signed_season"), "talks_signed": signed, "talks_ending": talk.get("ending")},
        })
    rows.sort(key=lambda r: -float(r["expected_minutes"] or 0.0))
    return rows


def cmd_snapshots(args: argparse.Namespace) -> None:
    out = []
    for path in args.saves:
        canonical, save, active = load_league(path)
        date = str((save.get("state") or {}).get("current_date"))
        teams = team_table(save, active)
        spread = player_spread(save, active)
        was = roster(save, active, USER_TEAM)
        from nba_gm_data import owner, team_place
        snap = {"path": str(path), "date": date, "teams": teams, "players": spread, "was_roster": was,
                "was_place": team_place.summary(save, USER_TEAM), "owner_meter": owner.meter(save) if owner.enabled(save) else None}
        out.append(snap)
        lim = teams["limits"]
        print(f"{date}: teams at 100 overall {lim['overall']['at_100']}, chemistry {lim['chemistry']['at_100']}, "
              f"confidence {lim['confidence']['at_100']}, all three {lim['all_three_at_100']}; at 0 overall {lim['overall']['at_0']}; "
              f">=95 overall {lim['overall']['ge_95']}; <=5 overall {lim['overall']['le_5']}", flush=True)
        print("   players:", json.dumps({k: spread[k] for k in ("mood_score", "team_confidence")}), spread["stages"], flush=True)
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1, default=str))
    print("wrote", args.out)


def cmd_feb05(args: argparse.Namespace) -> None:
    from nba_gm_data.trade_morale import compute_trade_morale
    canonical, save, active = load_league(args.save)
    moves = {"player_lal-walker-kessler": "team_den", "rookie_player_2028-team-lac-najai-hines": "team_den",
             "rookie_player_2030-team-bkn-yusuf-mokoena": "team_was"}
    effect = compute_trade_morale(active, save, moves)
    before = {"was": roster(save, active, USER_TEAM), "den": roster(save, active, "team_den")}
    # What else the trade touches: owner's favourites, live no-trade promises, the team's name (quick trade rule).
    from nba_gm_data import owner
    from nba_gm_data.contract_talks import no_trade_view
    plan = owner.job(save)["plans"].get(str((save.get("meta") or {}).get("season"))) or {}
    favourites = (plan.get("owner") or {}).get("favourites") or []
    out = {"date": (save.get("state") or {}).get("current_date"), "effect": effect, "before": before,
           "owner_favourites": favourites, "owner_meter": owner.meter(save), "no_trade_promises": no_trade_view(save),
           "place": ((save.get("player_people") or {}).get("place") or {}).get("deals", {}).get("player_lal-walker-kessler")}
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1, default=str))
    for row in effect["teams"]:
        print(row["team_id"], "before", row["before"], "after", row["after"], "turnover", row["rotation_turnover"], row["reasons"])
    for row in effect["players"]:
        b, a = row["before"], row["after"]
        delta = {k: round(float(a[k]) - float(b[k]), 2) for k in a if abs(float(a[k]) - float(b[k])) > 0.004}
        print(f"  {row['name']:<26} {row['team_id_before'][5:]}->{row['team_id_after'][5:]} min {row['minutes_before']}->{row['minutes_after']} {delta} {row['reasons']}")
    print("owner favourites:", favourites, "meter", out["owner_meter"])
    print("no-trade promises:", out["no_trade_promises"])
    print("wrote", args.out)


# ------------------------------------------------------------------------------------------------ league-wide trades
SIGNING_KINDS = ("extension", "ai_re_signing", "free_agent_signing", "ai_free_agent_signing", "camp_signing")


def all_logs(save_path: Path) -> dict[str, dict[str, Any]]:
    """Every transaction log of a save (its file and its history database), by id."""
    from nba_gm_data.history_store import load_history_records
    save = json.loads(save_path.read_text(encoding="utf-8"))
    rows = list(load_history_records(save_path, save, "transaction_logs")) + list(save.get("transaction_logs") or [])
    return {row["id"]: row for row in rows}


def _log_player(row: dict[str, Any]) -> str | None:
    assets = row.get("assets") or {}
    return assets.get("player_id") or (assets.get("contract") or {}).get("player_id")


def trade_players(row: dict[str, Any]) -> list[tuple[str, str, str]]:
    """[(player_id, from_team, to_team)] for a trade log (two-team or multi-team)."""
    assets = row.get("assets") or {}
    out = []
    if assets.get("transfers"):
        for edge in assets["transfers"]:
            for asset in edge.get("assets") or []:
                if asset.get("kind") == "player":
                    out.append((asset["id"], edge.get("from_team_id"), edge.get("to_team_id")))
        return out
    teams = row.get("teams") or []
    if len(teams) == 2:
        for asset in assets.get("from_assets") or []:
            if asset.get("kind") == "player":
                out.append((asset["id"], teams[0], teams[1]))
        for asset in assets.get("to_assets") or []:
            if asset.get("kind") == "player":
                out.append((asset["id"], teams[1], teams[0]))
    return out


def last_new_deal(logs: list[dict[str, Any]], player_id: str, team_id: str, before: str) -> str | None:
    """The date of his latest new contract with this team before ``before`` (extension or re-signing)."""
    best = None
    for row in logs:
        if row.get("transaction_type") not in SIGNING_KINDS or str(row.get("date")) >= before:
            continue
        if _log_player(row) != player_id or team_id not in (row.get("teams") or [team_id]):
            continue
        kind = row.get("transaction_type")
        contract = (row.get("assets") or {}).get("contract") or {}
        if kind in ("free_agent_signing", "ai_free_agent_signing", "camp_signing") and contract.get("bird_level") is None \
                and (contract.get("payment") or {}).get("route") != "bird":
            continue   # a signing from another team, not a new deal with his own
        if best is None or str(row["date"]) > best:
            best = str(row["date"])
    return best


def titles_with(save: dict[str, Any], player_id: str, team_id: str) -> list[str]:
    from nba_gm_data.franchise_ties import LEDGER_KEY
    abbrev = team_id.replace("team_", "").upper()
    return [season for season, row in (save.get(LEDGER_KEY) or {}).items()
            if row.get("champion") == abbrev and (row.get("teams") or {}).get(player_id) == abbrev]


def _days(a: str, b: str) -> int:
    from datetime import date
    return (date.fromisoformat(b[:10]) - date.fromisoformat(a[:10])).days


def classify(save: dict[str, Any], active: dict[str, Any], logs: list[dict[str, Any]], player_id: str, team_id: str,
             day: str) -> dict[str, Any]:
    """What kind of departure this is for the team he leaves: tenure, a recent new deal, friends there, titles there,
    his standing."""
    from nba_gm_data.franchise_ties import franchise_tie
    from nba_gm_data.player_friends import friends_of
    from nba_gm_data.player_people import expected_minutes, standing
    from nba_gm_data.save import player_attribute_summary
    players = {p["id"]: p for p in active.get("players", [])}
    player = players.get(player_id) or {"id": player_id}
    roster = [p for p in active.get("players", []) if p.get("team_id") == team_id]
    ranked = sorted(roster, key=lambda p: -float(player_attribute_summary(active, p["id"]).get("overall") or 0.0))
    rank = next((i for i, p in enumerate(ranked) if p["id"] == player_id), None)
    tie = franchise_tie(save, player, team_id)
    deal = last_new_deal(logs, player_id, team_id, day)
    mates = {p["id"] for p in roster if p["id"] != player_id}
    fond = [(f["id"], f["bond"]) for mate in mates for f in friends_of(save, mate) if f["id"] == player_id]
    expected = expected_minutes(save, player_id)
    return {"tenure": tie["seasons"], "icon": tie["icon"], "loyal": tie["loyal"], "drafted": tie["drafted"],
            "star_there": tie["star"], "deal_days": _days(deal, day) if deal else None,
            "friends_there": len(fond), "bond_sum": round(sum(b for _, b in fond), 2),
            "close_there": sum(1 for _, b in fond if b >= 0.75), "titles_there": titles_with(save, player_id, team_id),
            "expected": expected, "standing": standing(expected), "team_rank": rank,
            "age": player.get("display_age", player.get("age")), "name": player.get("name")}


def kinds_of(c: dict[str, Any]) -> list[str]:
    out = []
    if c["tenure"] >= 5 or c["icon"]:
        out.append("long_tenured")
    if c["deal_days"] is not None and c["deal_days"] <= 180:
        out.append("recent_deal")
    if c["friends_there"] >= 2 or c["close_there"] >= 1:
        out.append("popular")
    if c["titles_there"]:
        out.append("champion")
    if c["team_rank"] is not None and c["team_rank"] <= 1 and float(c["expected"] or 0.0) >= 24.0:
        out.append("top_two")
    return out


def cmd_trades(args: argparse.Namespace) -> None:
    """Trades between the first and last snapshot, replayed through trade_morale on the snapshot just before each."""
    from nba_gm_data.player_people import CONCERN_FIELDS, CONCERNS, _priorities, concern_lines
    from nba_gm_data.trade_morale import compute_trade_morale
    current = Path(args.current)
    logs_by_id = all_logs(current)
    logs = list(logs_by_id.values())
    snaps = []
    for path in args.snapshots:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        snaps.append((str(raw["state"]["current_date"])[:10], path, {row.get("id") for row in raw.get("transaction_logs") or []}))
        del raw
    snaps.sort()
    trades = sorted((row for row in logs if row.get("transaction_type") == "trade"
                     and snaps[0][0] <= str(row.get("date")) <= args.end), key=lambda r: (str(r["date"]), r["id"]))
    plan: dict[str, list[dict[str, Any]]] = {}
    for row in trades:
        day = str(row["date"])[:10]
        usable = [s for s in snaps if s[0] <= day and row["id"] not in s[2]]
        if usable:
            plan.setdefault(usable[-1][1], []).append(row)
    out = []
    for path, rows in plan.items():
        canonical, save, active = load_league(path)
        from nba_gm_data.player_friends import ensure
        ensure(active, save)
        team_of = {p["id"]: p.get("team_id") for p in active.get("players", [])}
        priorities = _priorities(active)
        players = {p["id"]: p for p in active.get("players", [])}
        for row in rows:
            day = str(row["date"])[:10]
            legs = trade_players(row)
            moves = {pid: dest for pid, origin, dest in legs if team_of.get(pid) == origin}
            unmatched = [pid for pid, origin, dest in legs if team_of.get(pid) != origin]
            if not moves:
                out.append({"id": row["id"], "date": day, "teams": row.get("teams"), "snapshot": str(path), "skipped": "rosters moved"})
                continue
            effect = compute_trade_morale(active, save, moves)
            departures = []
            for pid, origin, dest in legs:
                if pid not in moves:
                    continue
                c = classify(save, active, logs, pid, origin, day)
                departures.append({"player_id": pid, "from": origin, "to": dest, **c, "kinds": kinds_of(c)})
            teams = {t["team_id"]: t for t in effect["teams"]}
            survivors = []
            crossed = []
            for prow in effect["players"]:
                if prow["player_id"] in moves:
                    continue
                b, a = prow["before"], prow["after"]
                delta = {k: round(float(a[k]) - float(b[k]), 2) for k in a if abs(float(a[k]) - float(b[k])) > 0.004}
                survivors.append({"player_id": prow["player_id"], "name": prow["name"], "team": prow["team_id_after"],
                                  "delta": delta, "reasons": prow["reasons"]})
                player = players.get(prow["player_id"])
                if player is None:
                    continue
                from nba_gm_data.player_people import expected_minutes
                lines = concern_lines(player, expected_minutes(save, prow["player_id"]), priorities.get(prow["player_id"]))
                for concern in CONCERNS:
                    field = CONCERN_FIELDS[concern]
                    if float(b[field]) >= lines[concern] > float(a[field]):
                        crossed.append({"player_id": prow["player_id"], "name": prow["name"], "concern": concern,
                                        "before": b[field], "after": a[field], "line": round(lines[concern], 1)})
            out.append({"id": row["id"], "date": day, "teams": row.get("teams"), "snapshot": str(path),
                        "unmatched": unmatched, "departures": departures,
                        "team_effects": {tid: {"before": t["before"], "after": t["after"], "turnover": t["rotation_turnover"],
                                               "reasons": t["reasons"]} for tid, t in teams.items()},
                        "survivors": survivors, "crossed_lines": crossed})
            kinds = sorted({k for d in departures for k in d["kinds"]})
            print(day, row.get("teams"), [d["name"] for d in departures], kinds,
                  {tid: (t["before"]["chemistry"], t["after"]["chemistry"], t["after"]["overall"] - t["before"]["overall"]) for tid, t in teams.items()},
                  "survivors hit:", sum(1 for s in survivors if s["delta"].get("team_confidence", 0) < 0), "crossed:", len(crossed), flush=True)
        del canonical, save, active
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1, default=str))
    print("wrote", args.out, len(out))


def _season_of(day: str) -> str:
    year = int(day[:4])
    start = year if day[5:7] >= "07" else year - 1
    return f"{start}-{str(start + 1)[2:]}"


def cmd_history(args: argparse.Namespace) -> None:
    """Every trade of the career (2026-27 on): what kind of players left, and whether the players they left behind
    climbed the complaint ladder over "direction" in the next 120 days (the only channel a trade's effect on confidence
    can reach a later decision through)."""
    from nba_gm_data.franchise_ties import LEDGER_KEY, franchise_tie
    from nba_gm_data.player_friends import build
    current = Path(args.current)
    logs = list(all_logs(current).values())
    canonical, save, active = load_league(current)
    players = {p["id"]: p for p in active.get("players", [])}
    for p in active.get("retired_players", []) or []:
        players.setdefault(p["id"], p)
    ledger = save.get(LEDGER_KEY) or {}
    events = (save.get("player_people") or {}).get("events") or []
    trades = sorted((r for r in logs if r.get("transaction_type") == "trade"), key=lambda r: (str(r["date"]), r["id"]))
    books: dict[str, dict[str, Any]] = {}
    out = []
    for row in trades:
        day = str(row["date"])[:10]
        season = _season_of(day)
        past = {label: entry for label, entry in ledger.items() if label < season}
        view = {**save, LEDGER_KEY: past}
        if season not in books:
            books[season] = build(active, view, season)
        friends = books[season].get("players") or {}
        legs = trade_players(row)
        moved = {pid for pid, _o, _d in legs}
        end = ledger.get(season)
        for pid, origin, dest in legs:
            player = players.get(pid) or {"id": pid}
            abbrev = str(origin or "").replace("team_", "").upper()
            if end:
                mates = {m for m, team in (end.get("teams") or {}).items() if team == abbrev and m not in moved}
            else:
                mates = {p["id"] for p in active.get("players", []) if p.get("team_id") == origin and p["id"] not in moved}
            tie = franchise_tie(view, player, origin)
            deal = last_new_deal(logs, pid, origin, day)
            fond = [f["bond"] for m in mates for f in friends.get(m, []) if f["id"] == pid]
            titles = [label for label, entry in past.items() if entry.get("champion") == abbrev and (entry.get("teams") or {}).get(pid) == abbrev]
            c = {"tenure": tie["seasons"], "icon": tie["icon"], "loyal": tie["loyal"], "deal_days": _days(deal, day) if deal else None,
                 "friends_there": len(fond), "close_there": sum(1 for b in fond if b >= 0.75), "titles_there": titles,
                 "team_rank": None, "expected": None}
            kinds = kinds_of(c)
            later = [e for e in events if e.get("player_id") in mates and day < str(e.get("date")) <= _plus(day, 120)
                     and e.get("kind") in ("up", "skipped")]
            direction = [e for e in later if e.get("concern") == "direction"]
            out.append({"date": day, "season": season, "player_id": pid, "name": player.get("name"), "from": origin, "to": dest,
                        "user_team": "team_was" in (origin, dest), "kinds": kinds, **c, "survivors": len(mates),
                        "later_up": len(later), "later_direction": len(direction),
                        "later_direction_friends": len([e for e in direction if any(f["id"] == pid for f in friends.get(e["player_id"], []))])})
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, indent=1, default=str))
    # Summary by kind.
    groups: dict[str, list[dict[str, Any]]] = {}
    for r in out:
        for k in r["kinds"] or ["none"]:
            groups.setdefault(k, []).append(r)
    print("departures:", len(out), "trades:", len(trades))
    for k, rows in sorted(groups.items()):
        surv = sum(r["survivors"] for r in rows) or 1
        print(f"  {k:<13} departures {len(rows):>4}  (user team {sum(1 for r in rows if r['user_team'])})  "
              f"survivors {surv:>5}  direction steps within 120 days {sum(r['later_direction'] for r in rows):>3} "
              f"({100.0 * sum(r['later_direction'] for r in rows) / surv:.1f}% of survivors), by his friends {sum(r['later_direction_friends'] for r in rows)}")
    print("wrote", args.out)


# ------------------------------------------------------------------------------- the PROPOSAL, dry-run (not game code)
# What the players who stay read into a trade, as recommended in docs/agents/tasks/pass61-1215-loyalty.md. Every size
# here is judgement, to be tuned on hands-off seasons; the game's own scales they are set against: the "direction"
# complaint line (46 for a star, 43 rotation, 38 bench, +-4 for voice, +3 if winning comes first), the league's median
# belief in the team (55), a close friend traded away today (-6), a broken no-trade promise today (-4 to every teammate).
READ = {
    "fresh_deal": 2.0, "fresh_full_days": 60, "fresh_end_days": 180,     # traded soon after a new deal with this team
    "tenure_per_season": 0.4, "tenure_from": 3, "tenure_cap": 2.5,        # long service: 0.4 a season past 3, at most 2.5
    "icon": 2.5,                                                           # a franchise icon (franchise_ties)
    "title_together": 1.0,                                                 # to a teammate who won a title here with him
    "popular_per_fan": 0.4, "popular_cap": 1.5,                            # to the rest: 0.4 per teammate who counts him a friend
    "left_standing": {"star": 1.5, "rotation": 1.0, "bench": 0.5},        # who left
    "asked_wish": 0.25, "asked_elsewhere": 0.5,                            # he had asked out: understood
    "upgrade_soften": 0.6, "upgrade_lift": 1.0,                            # a winning team clearly got better (no lift if a star
                                                                           # arrives: the game's +2 already covers it)
    "dump": 1.5,                                                           # a .500-or-better team shed salary for less talent
    "same_boat": 1.5,                                                      # a teammate who just signed here, or whose deal ends
    "survivor_standing": {"star": 1.0, "rotation": 1.0, "bench": 0.6},
    "read_cap": 5.0, "combined_cap": 9.0,                                  # per trade; with the friend rule, under 10 (sharp drop)
}
CAP_2034 = 277_140_000.0


def _fresh_fade(days: int | None) -> float:
    if days is None or days >= READ["fresh_end_days"]:
        return 0.0
    if days <= READ["fresh_full_days"]:
        return 1.0
    return (READ["fresh_end_days"] - days) / (READ["fresh_end_days"] - READ["fresh_full_days"])


def proposed_hurt(dep: dict[str, Any], mate: dict[str, Any]) -> tuple[float, dict[str, float]]:
    """(how much one departure hurts one teammate who stays, before the per-trade cap; the pieces) for the proposal.
    The trade's purpose (an upgrade's lift, a salary dump) is applied once per trade in ``trade_read``."""
    fresh = READ["fresh_deal"] * _fresh_fade(dep["deal_days"]) * (READ["same_boat"] if mate["same_boat"] else 1.0)
    service = READ["icon"] if dep["icon"] else min(READ["tenure_cap"],
                                                   READ["tenure_per_season"] * max(0, dep["tenure"] - READ["tenure_from"]))
    title = READ["title_together"] if mate["title_together"] else 0.0
    popular = 0.0 if mate["bond"] > 0 else min(READ["popular_cap"], READ["popular_per_fan"] * dep["friends_there"])
    scale = READ["left_standing"][dep["standing"]]
    pieces = {"fresh_deal": fresh * scale, "service": service * scale, "title": title * scale, "popular": popular * scale}
    hurt = sum(pieces.values())
    if dep["asked"]:
        hurt *= READ["asked_wish"] if dep["asked"] == "wish" else READ["asked_elsewhere"]
    if dep["purpose"] == "upgrade":
        hurt *= READ["upgrade_soften"]
    return hurt * mate["person"], {k: round(v, 2) for k, v in pieces.items()}


def trade_read(hurts: list[float], purpose: str | None, star_arrives: bool, mate: dict[str, Any]) -> float:
    """One teammate's whole read of one trade: the departures' hurt (capped), a salary dump's, and an upgrade's lift."""
    hurt = sum(hurts)
    if purpose == "dump":
        hurt += READ["dump"] * (1.5 if mate["winning_first"] else 1.0) * mate["person"]
    lift = 0.0
    if purpose == "upgrade" and not star_arrives:     # a star's arrival already lifts everyone by 2 in the game today
        lift = READ["upgrade_lift"] * (1.5 if mate["winning_first"] else 1.0)
    return round(-min(READ["read_cap"], hurt) + lift, 2)


def experiment_rows(paths: list[str], save: dict[str, Any], active: dict[str, Any],
                    logs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The controlled experiments' trades (loyalty_experiments_1215.py) as replay rows on the Feb 5 morning, the same
    shape ``trades`` writes: today's effects from trade_morale, and each departure's circumstances."""
    from nba_gm_data.trade_morale import compute_trade_morale
    out = []
    for path in paths:
        rec = json.loads(Path(path).read_text(encoding="utf-8"))
        trade = rec.get("trade") or {}
        if trade.get("status") != "applied" or rec["name"] == "kessler":   # the real trade is already in the window
            continue
        team_of = {p["id"]: p.get("team_id") for p in active.get("players", [])}
        src = team_of[trade["out_ids"][0]]
        partner = trade.get("partner") or team_of[trade["back_ids"][0]]
        moves = {**{pid: partner for pid in trade["out_ids"]}, **{pid: src for pid in trade["back_ids"]}}
        effect = compute_trade_morale(active, save, moves)
        departures = []
        for pid, dest in moves.items():
            c = classify(save, active, logs, pid, team_of[pid], "2035-02-05")
            departures.append({"player_id": pid, "from": team_of[pid], "to": dest, **c, "kinds": kinds_of(c)})
        survivors = []
        for prow in effect["players"]:
            if prow["player_id"] in moves:
                continue
            b, a = prow["before"], prow["after"]
            survivors.append({"player_id": prow["player_id"], "name": prow["name"], "team": prow["team_id_after"],
                              "delta": {k: round(float(a[k]) - float(b[k]), 2) for k in a if abs(float(a[k]) - float(b[k])) > 0.004},
                              "reasons": prow["reasons"]})
        out.append({"id": f"experiment:{rec['name']}", "date": "2035-02-05", "teams": [src, partner],
                    "snapshot": "experiment", "departures": departures, "survivors": survivors, "experiment": rec["name"]})
    return out


def cmd_design(args: argparse.Namespace) -> None:
    """Dry-run the proposal on the trades replayed by ``trades`` (same snapshots), next to what the game does today:
    for every teammate who stays, his margin over his "direction" complaint line before, after today's effects, and after
    today's effects plus the proposal; and the league's margins on each snapshot."""
    from nba_gm_data.player_friends import ensure, friends_of
    from nba_gm_data.player_people import (PRIORITY_KEYS, STORE_KEY, _priorities, concern_lines, expected_minutes,
                                           personality, standing)
    from nba_gm_data.save import player_attribute_summary
    window = json.loads(Path(args.window).read_text(encoding="utf-8"))
    logs = list(all_logs(Path(args.current)).values())
    by_snapshot: dict[str, list[dict[str, Any]]] = {}
    for row in window:
        if row.get("departures"):
            by_snapshot.setdefault(row["snapshot"], []).append(row)
    out: dict[str, Any] = {"read": READ, "trades": [], "margins": {}}
    for path in sorted(set(by_snapshot) | set(args.margins or [])):
        canonical, save, active = load_league(path)
        ensure(active, save)
        if not active.get("player_contract_preferences"):
            from nba_gm_data.contract_ai import with_extension_context
            active = with_extension_context(active)
            active["_allow_internal_caches"] = True
        priorities = _priorities(active)
        season = str(save["meta"]["season"])
        players = {p["id"]: p for p in active.get("players", [])}
        morale = save.get("player_morale") or {}
        ladder = ((save.get(STORE_KEY) or {}).get("ladder") or {})
        records = save.get("team_records") or {}

        def salary(pid: str) -> float:
            for contract in active.get("contracts", []) or []:
                if contract.get("player_id") == pid:
                    for r in contract.get("seasons") or []:
                        if r.get("season") == season:
                            return float(r.get("salary") or 0.0)
            return 0.0

        def ends_now(pid: str) -> bool:
            for contract in active.get("contracts", []) or []:
                if contract.get("player_id") == pid:
                    seasons = [str(r.get("season")) for r in contract.get("seasons") or [] if float(r.get("salary") or 0) > 0]
                    return bool(seasons) and max(seasons) == season
            return False

        def rating(pid: str) -> float:
            return float(player_attribute_summary(active, pid).get("overall") or 0.0)

        def line_of(pid: str) -> float:
            return concern_lines(players[pid], expected_minutes(save, pid), priorities.get(pid))["direction"]

        def winning_first(pid: str) -> bool:
            mine = priorities.get(pid) or {}
            if not mine:
                return False
            ranked = sorted(((float(mine.get(key) or 0.0), concern) for concern, key in PRIORITY_KEYS.items()), reverse=True)
            return ranked[0][1] == "direction"

        def win_share(team_id: str) -> float:
            r = records.get(team_id) or {}
            games = int(r.get("wins") or 0) + int(r.get("losses") or 0)
            return int(r.get("wins") or 0) / games if games else 0.5

        # The league's margins over the direction line, by how the team is doing.
        margins = {"all": [], "winning": [], "losing": []}
        for pid, p in players.items():
            if not p.get("team_id") or pid not in morale:
                continue
            m = float(morale[pid].get("team_confidence", 55.0)) - line_of(pid)
            margins["all"].append(m)
            share = win_share(p["team_id"])
            if share >= 0.6:
                margins["winning"].append(m)
            elif share <= 0.4:
                margins["losing"].append(m)
        out["margins"][str(save["state"]["current_date"])[:10]] = {
            k: {**quantiles(v), **{f"within_{x}": round(sum(1 for m in v if 0 <= m <= x) / max(1, len(v)), 3) for x in (2, 4, 6, 9)},
                "under": round(sum(1 for m in v if m < 0) / max(1, len(v)), 3)} for k, v in margins.items()}
        rows_here = list(by_snapshot.get(path, []))
        if args.experiments and str(save["state"]["current_date"])[:10] == "2035-02-05":
            rows_here += experiment_rows(args.experiments, save, active, logs)
        for row in rows_here:
            day = row["date"]
            moved = {d["player_id"] for d in row["departures"]}
            existing = {s["player_id"]: float(s["delta"].get("team_confidence", 0.0)) for s in row["survivors"]}
            teams = sorted({d["from"] for d in row["departures"]})
            trade_out = {"date": day, "teams": row["teams"], "departures": [], "mates": [], "experiment": row.get("experiment")}
            purposes = {}
            for team_id in teams:
                outs = [d["player_id"] for d in row["departures"] if d["from"] == team_id]
                ins = [d["player_id"] for d in row["departures"] if d["to"] == team_id]
                best_out = max((rating(x) for x in outs if x in players), default=0.0)
                best_in = max((rating(x) for x in ins if x in players), default=0.0)
                shed = sum(salary(x) for x in outs) - sum(salary(x) for x in ins)
                # "Going for it": a winning team (.550+) that got a clearly better player back (3+ rating points; the
                # game would use its own trade valuation). A dump: a .500+ team shedding 8% of the cap for less talent.
                purpose = ("upgrade" if best_in >= best_out + 3.0 and win_share(team_id) >= 0.55 else
                           "dump" if shed >= 0.08 * CAP_2034 and best_in < best_out - 2.0 and win_share(team_id) >= 0.5 else None)
                purposes[team_id] = {"purpose": purpose, "best_out": round(best_out, 1), "best_in": round(best_in, 1),
                                     "shed_m": round(shed / 1e6, 1), "win_share": round(win_share(team_id), 3)}
            trade_out["purposes"] = purposes
            reads: dict[str, list[tuple[float, dict[str, float], str]]] = {}
            mates: dict[str, dict[str, Any]] = {}
            arrivals: dict[str, bool] = {}
            for d in row["departures"]:
                lad = ladder.get(d["player_id"]) or {}
                wish = [w.get("team_id") for w in lad.get("wish") or []] if lad.get("stage") == "wants_out" else None
                asked = None if wish is None else ("wish" if d["to"] in wish else "elsewhere")
                arrivals[d["from"]] = any("a star arrives" in r for s2 in row["survivors"] if s2.get("team") == d["from"]
                                          for r in s2.get("reasons") or [])
                dep = {**d, "asked": asked, "purpose": purposes[d["from"]]["purpose"]}
                trade_out["departures"].append({k: dep.get(k) for k in ("name", "from", "to", "tenure", "icon", "deal_days",
                                                                         "friends_there", "titles_there", "standing", "kinds",
                                                                         "asked", "purpose")})
                for p in active.get("players", []):
                    pid = p["id"]
                    if p.get("team_id") != d["from"] or pid in moved or pid not in morale:
                        continue
                    deal = last_new_deal(logs, pid, d["from"], day)
                    mine = priorities.get(pid) or {}
                    loyalty = float(mine.get("loyalty", 50.0))
                    voice = personality(pid)["voice"]
                    rank = standing(expected_minutes(save, pid))
                    mate = {"standing": rank,
                            "bond": next((f["bond"] for f in friends_of(save, pid) if f["id"] == d["player_id"]), 0.0),
                            "title_together": bool(set(titles_with(save, pid, d["from"])) & set(d["titles_there"])),
                            "same_boat": (deal is not None and _days(deal, day) <= 180) or ends_now(pid),
                            "winning_first": winning_first(pid),
                            "person": READ["survivor_standing"][rank] * (1.25 if loyalty >= 70 else 0.8 if loyalty <= 40 else 1.0)
                                      * {"outspoken": 1.1, "patient": 0.9}.get(voice, 1.0)}
                    mates[pid] = mate
                    value, pieces = proposed_hurt(dep, mate)
                    reads.setdefault(pid, []).append((round(value, 2), pieces, d["name"]))
            for pid, rows in reads.items():
                team_id = players[pid].get("team_id")
                total = trade_read([r[0] for r in rows], purposes[team_id]["purpose"], arrivals.get(team_id, False), mates[pid])
                now = existing.get(pid, 0.0)
                if total < 0 and now + total < -READ["combined_cap"]:
                    total = min(0.0, -READ["combined_cap"] - now)
                before = float(morale[pid].get("team_confidence", 55.0))
                line = line_of(pid)
                trade_out["mates"].append({
                    "name": players[pid].get("name"), "team": team_id, "line": round(line, 1),
                    "before": round(before, 2), "existing": round(now, 2), "proposal": round(total, 2),
                    "margin_before": round(before - line, 2), "margin_existing": round(before + now - line, 2),
                    "margin_with_proposal": round(before + now + total - line, 2),
                    "crossed_existing": before >= line > before + now,
                    "crossed_with_proposal": before >= line > before + now + total,
                    "pieces": [{"left": r[2], "hurt": r[0], **r[1]} for r in rows],
                    "stage": (ladder.get(pid) or {}).get("stage") or "content"})
            out["trades"].append(trade_out)
            hit = [m for m in trade_out["mates"] if m["proposal"] < -0.05]
            print(day, row["teams"], [d["name"] for d in row["departures"]], purposes,
                  f"teammates read it: {len(hit)}, mean {sum(m['proposal'] for m in hit) / max(1, len(hit)):.2f},"
                  f" worst {min((m['proposal'] for m in hit), default=0):.2f};"
                  f" crossed today {sum(m['crossed_existing'] for m in trade_out['mates'])},"
                  f" with the proposal {sum(m['crossed_with_proposal'] for m in trade_out['mates'])}", flush=True)
        del canonical, save, active
    Path(args.out).write_text(json.dumps(out, indent=1, default=str))
    print("wrote", args.out)


def cmd_design_summary(args: argparse.Namespace) -> None:
    """Totals for the dry run: how many teammates the proposal moves and by how much, by the kind of departure, and
    how many it brings to (or over) their complaint line, next to today's rules."""
    data = json.loads(Path(args.dryrun).read_text(encoding="utf-8"))
    groups: dict[str, list[float]] = {}
    near_now = near_new = cross_now = cross_new = moved = 0
    for t in data["trades"]:
        kinds = sorted({k for d in t["departures"] for k in (d.get("kinds") or [])}) or ["none"]
        label = ("experiment " + t["experiment"]) if t.get("experiment") else "+".join(kinds)
        for m in t["mates"]:
            if abs(m["proposal"]) > 0.05:
                moved += 1
                groups.setdefault(label, []).append(m["proposal"])
            cross_now += m["crossed_existing"]
            cross_new += m["crossed_with_proposal"]
            near_now += 0 <= m["margin_existing"] < 3
            near_new += 0 <= m["margin_with_proposal"] < 3
    print(f"teammates moved by the proposal: {moved}")
    for label, values in sorted(groups.items(), key=lambda kv: min(kv[1])):
        down = [v for v in values if v < 0]
        print(f"   {label:<45} n {len(values):>3}  down {len(down):>3}  mean {sum(values) / len(values):>6.2f}  worst {min(values):>6.2f}  best {max(values):>5.2f}")
    print(f"pushed under a complaint line on the day: today's rules {cross_now}, with the proposal {cross_new}")
    print(f"left within 3 points of the line (not under): today's rules {near_now}, with the proposal {near_new}")


def _plus(day: str, days: int) -> str:
    from datetime import date, timedelta
    return (date.fromisoformat(day[:10]) + timedelta(days=days)).isoformat()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    snap = sub.add_parser("snapshots")
    snap.add_argument("saves", nargs="+")
    snap.add_argument("--out", default=str(ROOT / "output/p61-loyalty/snapshots.json"))
    feb = sub.add_parser("feb05")
    feb.add_argument("--save", default=str(ROOT / "output/p61-loyalty/backups/2035-02-05/save.json"))
    feb.add_argument("--out", default=str(ROOT / "output/p61-loyalty/feb05_trade.json"))
    tr = sub.add_parser("trades")
    tr.add_argument("snapshots", nargs="+")
    tr.add_argument("--current", default=str(ROOT / "output/p61-loyalty/current/p6_was_dec16.json"))
    tr.add_argument("--end", default="2035-04-30")
    tr.add_argument("--out", default=str(ROOT / "output/p61-loyalty/trades_window.json"))
    hi = sub.add_parser("history")
    hi.add_argument("--current", default=str(ROOT / "output/p61-loyalty/current/p6_was_dec16.json"))
    hi.add_argument("--out", default=str(ROOT / "output/p61-loyalty/trades_history.json"))
    de = sub.add_parser("design", help="dry-run the proposed locker-room read on the replayed trades")
    de.add_argument("--window", default=str(ROOT / "output/p61-loyalty/trades_window.json"))
    de.add_argument("--current", default=str(ROOT / "output/p61-loyalty/current/p6_was_dec16.json"))
    de.add_argument("--margins", nargs="*", help="also report the league's margins on these saves")
    de.add_argument("--experiments", nargs="*", help="also dry-run these controlled experiments (Feb 5 morning)")
    de.add_argument("--out", default=str(ROOT / "output/p61-loyalty/design_dryrun.json"))
    ds = sub.add_parser("design-summary", help="totals for the dry run")
    ds.add_argument("--dryrun", default=str(ROOT / "output/p61-loyalty/design_dryrun.json"))
    args = parser.parse_args(argv)
    {"snapshots": cmd_snapshots, "feb05": cmd_feb05, "trades": cmd_trades, "history": cmd_history,
     "design": cmd_design, "design-summary": cmd_design_summary}[args.cmd](args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
