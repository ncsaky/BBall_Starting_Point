"""The far-off first-round pick (second apron).

A team that ends a regular season over the second apron has its own first-round pick seven drafts out frozen: it
can't be traded. The next four seasons decide it. Over the line in two of them, the pick also drops to the end of
round 1; under it in three of them, the pick is free again. (Rule as summarised by cbaguide.com "Aprons" and the Hoops
Rumors glossary; secondary sources, not the CBA text.)

Only the list of teams over the line is stored, one entry per finished season: everything else is worked out from it.
"""
from __future__ import annotations

from typing import Any

YEARS_AHEAD = 7
REVIEW_SEASONS = 4
SLIDE_AFTER_OVER = 2
THAW_AFTER_UNDER = 3
# What a computer front office counts a frozen pick as, on top of the tax, when it adds salary over the line.
FROZEN_PICK_COST = 15_000_000
LABELS = {"frozen": "frozen (second apron)", "slid": "moves to the end of round 1 (second apron)"}


def statuses(history: dict[str, Any] | None) -> dict[str, dict[str, str]]:
    """{team_id: {draft_year: "frozen" | "slid"}} from {season end year: [team ids over the line]}."""
    history = history or {}
    out: dict[str, dict[str, str]] = {}
    for year in sorted(int(y) for y in history):
        for team_id in history[str(year)]:
            later = [team_id in history[str(n)] for n in range(year + 1, year + REVIEW_SEASONS + 1) if str(n) in history]
            if sum(later) >= SLIDE_AFTER_OVER:
                status = "slid"
            elif later.count(False) >= THAW_AFTER_UNDER:
                continue
            else:
                status = "frozen"
            out.setdefault(team_id, {})[str(year + YEARS_AHEAD)] = status
    return out


def mark(pick: dict[str, Any], table: dict[str, dict[str, str]]) -> None:
    """Flag and lock a team's own first-round pick (a pick already traded away is not touched)."""
    pick.pop("_apron_frozen", None)
    if not table or int(pick.get("round") or 0) != 1 or pick.get("current_owner_team_id") != pick.get("original_team_id"):
        return
    status = (table.get(pick.get("original_team_id")) or {}).get(str(pick.get("season")))
    if status:
        pick["_apron_frozen"] = status
        pick["_obligation_locked"] = True


def record_season(save: dict[str, Any], canonical: dict[str, Any]) -> list[str]:
    """Note which teams ended this regular season over the second apron (once, when the postseason starts), with one
    news line for each pick that freezes."""
    from . import cap_ledger
    from .cap_rules import cap_lines_for_season
    from .save import add_news, canonical_with_save, season_end_year
    season = str((save.get("meta") or {}).get("season") or "")
    if not season:
        return []
    year = str(season_end_year(season))
    history = save.setdefault("second_apron_seasons", {})
    if year in history:
        return history[year]
    active = canonical_with_save(canonical, save)
    line = cap_lines_for_season(season)["second_apron"]
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    over = [team["id"] for team in active.get("teams", [])
            if cap_ledger.team_payroll(active, save, team["id"], season, today=today)["apron_payroll"] > line]
    history[year] = over
    names = {team["id"]: team.get("abbrev") for team in active.get("teams", [])}
    for team_id in over:
        add_news(save, "second_apron", f"{names[team_id]} finished over the second apron: their "
                 f"{int(year) + YEARS_AHEAD} first-round pick is frozen.")
    return over


def move_to_end(order: dict[str, Any], history: dict[str, Any] | None, year: str) -> None:
    """Put slid picks at the end of round 1 (in the order they stood) and renumber the round."""
    table = statuses(history)
    rows = order.get("draft_order") or []
    first = sorted((r for r in rows if int(r.get("round") or 0) == 1), key=lambda r: int(r.get("overall_pick") or 0))
    slid = [r for r in first if r.get("current_owner_team_id") == r.get("original_team_id")
            and (table.get(r.get("original_team_id")) or {}).get(str(year)) == "slid"]
    if not slid:
        return
    moved = [r for r in first if r not in slid] + slid
    numbers = [r.get("overall_pick") for r in first]
    for row, number in zip(moved, numbers):
        row["overall_pick"] = number
    rows.sort(key=lambda r: (int(r.get("round") or 0), int(r.get("overall_pick") or 0)))
