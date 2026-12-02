"""What the New Save team picker shows about each franchise before a league exists (UI-SCREENS-1202).

Everything comes from the opening-day league the game starts from: the same ratings model a new save installs (so the
overalls here are the numbers the first screen of a career shows), the engine's own starting-lineup choice, the same
cap ledger, and the real general managers, head coaches and governors. Built once per server run (about three seconds)
and kept; no save is read or written.
"""
from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

_LOCK = threading.Lock()
_CACHE: dict[str, dict[str, Any]] = {}


def team_previews(root: str | Path, canonical: dict[str, Any]) -> dict[str, Any]:
    key = str(Path(root).resolve())
    with _LOCK:
        if key not in _CACHE:
            _CACHE[key] = _build(Path(root), canonical)
        return _CACHE[key]


def _build(root: Path, canonical: dict[str, Any]) -> dict[str, Any]:
    from .general_managers import REAL_GMS
    from .ratings_model import install_inputs_model
    from .save import (contract_salary_for_season, player_display_attribute_summary,
                       starting_lineup_slots, team_cap_summary)
    from .schema import CANONICAL_SEASON

    # The same opening league a new save builds: input-derived ratings on a copy, so the shared league is untouched.
    league = {**canonical, "traits": [dict(trait) for trait in canonical.get("traits", [])]}
    install_inputs_model(league, root)
    stub = {"meta": {}, "state": {"current_date": f"{CANONICAL_SEASON[:4]}-10-20", "phase": "preseason"}}
    players = {p["id"]: p for p in league.get("players", [])}
    contracts = {c.get("player_id"): c for c in league.get("contracts", [])}
    heads = {s.get("team_id"): s for s in league.get("staff_profiles", []) if s.get("role") == "head_coach" and s.get("name")}
    style = {s.get("team_id"): s for s in league.get("gameplay_staff_slots", []) if s.get("slot") == "head_coach"}
    teams: dict[str, Any] = {}
    for team in league.get("teams", []):
        tid, abbrev = team["id"], team.get("abbrev")
        lineup = starting_lineup_slots(league, stub, tid, persist=False)
        five = []
        for slot, pid in sorted(lineup.items(), key=lambda item: int(item[0])):
            player = players.get(pid)
            if not player:
                continue
            ratings = player_display_attribute_summary(league, pid)
            five.append({"id": pid, "name": player.get("name"), "position": player.get("position"), "age": player.get("age"),
                         "overall": ratings.get("overall"), "headshot_url": player.get("headshot_url")})
        roster = [p for p in league.get("players", []) if p.get("team_id") == tid]
        segments = []
        for player in roster:
            salary = contract_salary_for_season(contracts.get(player["id"]) or {}, CANONICAL_SEASON) if contracts.get(player["id"]) else None
            if salary and float(salary) > 0:
                segments.append({"name": player.get("name"), "millions": round(float(salary) / 1e6, 1)})
        segments.sort(key=lambda row: (-row["millions"], row["name"] or ""))
        cap = team_cap_summary(league, stub, tid, CANONICAL_SEASON)
        ledger = cap.get("ledger") or {}
        dead = float(ledger.get("dead_millions") or 0)
        if dead > 0:
            segments.append({"name": "Dead money", "millions": round(dead, 1), "dead": True})
        head = heads.get(tid)
        background = {}
        for staff in league.get("staff_profiles", []):
            if staff.get("team_id") == tid:
                background = ((staff.get("traits") or {}).get("background") or background)
                if background:
                    break
        gm = REAL_GMS.get(abbrev, (None, None))[0] or background.get("General Manager")
        owner = background.get("Governor(s)")
        teams[abbrev] = {
            "starters": five,
            "payroll": {"total_millions": round(float(ledger.get("cap_payroll_millions") or cap.get("salary_total_millions") or 0), 1),
                        "cap_millions": cap.get("salary_cap_millions"), "tax_millions": cap.get("tax_line_millions"),
                        "first_apron_millions": cap.get("first_apron_millions"), "second_apron_millions": cap.get("second_apron_millions"),
                        "floor_millions": cap.get("salary_floor_millions"), "season": CANONICAL_SEASON, "segments": segments},
            "front_office": {"general_manager": gm, "head_coach": (head or {}).get("name"),
                             "coach_style": (style.get(tid) or {}).get("archetype"), "owner": owner},
        }
    return {"teams": teams, "season": CANONICAL_SEASON}
