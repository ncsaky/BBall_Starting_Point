"""Pass 11: "can I keep both?" Several of your own next deals at once, and what they do to the team's money.

A sketch on shallow copies of the league and save; nothing is written and nothing reaches the player. Each ticked player
is planned by the payroll room's own rules (payroll_room.plan_contract) on top of the ones before him, soonest new deal
first, and any exception it uses is recorded on the copy as a real signing records it (cap_ledger.commit). The figures
are the game's own: the tax as record_season_payrolls charges it, the aprons from cap_ledger.team_payroll.

The price is never exact: a range, the one his talks would open with, or the same width around the game's own price
for him (app_actions.keep_price_ranges).
"""
from __future__ import annotations

import hashlib
import re
from copy import deepcopy
from typing import Any, Callable

from . import cap_ledger, payroll_room
from .contract_only import is_contract_only
from .cap_rules import cap_lines_for_season

DEFAULT_YEARS = 3
LINE_ORDER = ("tax_line", "first_apron", "second_apron")


def _m(value: float | None) -> float | None:
    return None if value is None else round(float(value) / 1_000_000, 2)


def _option(row: dict[str, Any]) -> str | None:
    kind = str(row.get("option_type") or "")
    return "PO" if "player" in kind else "TO" if "team" in kind else None


def players(active: dict[str, Any], save: dict[str, Any], team_id: str, today: str,
            ranges: Callable[[str, str, float], tuple[float, float, int, bool] | None],
            overall: Callable[[str], float]) -> list[dict[str, Any]]:
    """Your players whose deal ends this season or next (your free agents this summer included), with what a new one
    should cost. ``ranges(player_id, start_season, most)``: (low, high) in millions, the length it is for, and whether
    the rules hold his price at ``most``."""
    cap_season = cap_ledger.cap_year(save)
    next_season = payroll_room._label(payroll_room._start(cap_season) + 1)
    index = {str(p.get("id")): p for p in active.get("players", [])}
    found: dict[str, dict[str, Any]] = {}
    holds_on, _ = cap_ledger.offseason_window(cap_season, today)
    for hold in cap_ledger.team_holds(active, save, team_id, cap_season) if holds_on else []:
        found[str(hold["player_id"])] = {"seasons": [], "start": cap_season, "free": True,
                                         "ends": payroll_room._label(payroll_room._start(cap_season) - 1),
                                         "salary": float(hold.get("previous_salary") or 0.0), "option": None}
    for pid, seasons in cap_ledger.team_contracts(active, save, team_id):
        pid = str(pid)
        last = payroll_room.last_paid_season(seasons)
        if pid in found or not last or last > next_season or last < cap_season:
            continue
        now = cap_ledger.season_row(seasons, cap_season) or cap_ledger.season_row(seasons, last) or {}
        option = next((f"{_option(r)} {r['season'][2:]}" for r in seasons   # one still to be decided (this season's are settled in June)
                       if (str(r.get("season")) > cap_season or today[5:7] == "06" and str(r.get("season")) == cap_season)
                       and _option(r)), None)
        found[pid] = {"seasons": seasons, "start": payroll_room._label(payroll_room._start(last) + 1), "free": False,
                      "ends": last, "salary": float(now.get("salary") or 0.0), "option": option}
    rows = []
    for pid, row in found.items():
        player = index.get(pid)
        # A contract-only player (the user's choice: a roster spot, never plays) has no price worth showing.
        if (not player or is_contract_only(player)
                or "two_way" in str(player.get("contract_type") or player.get("roster_status") or "")):
            continue
        start = row["start"]
        service = cap_ledger.years_of_service(player, start)
        minimum = float(cap_ledger.minimum_salary(start, service))
        most = cap_ledger.true_max_salary(start, service, row["salary"])
        ovr = float(overall(pid))
        age = float(player.get("display_age", player.get("age")) or 27)
        quote = ranges(pid, start, _m(most))
        low, high, years, capped = quote if quote else (None, None, DEFAULT_YEARS, False)
        if quote:   # never more than the rules let you pay him; at that limit there is no range to show
            low, high = (_m(most), _m(most)) if capped else (round(min(low, _m(most)), 1), round(min(high, _m(most)), 1))
        price = (low + high) / 2 if quote else _m(max(row["salary"], minimum))
        rows.append({"player_id": pid, "name": player.get("name"), "position": player.get("position"),
                     "headshot_url": player.get("headshot_url") or "", "age": int(age), "overall": round(ovr),
                     "ends": row["ends"], "start": start, "free_agent": row["free"], "salary_millions": _m(row["salary"]),
                     "option": row["option"], "low_millions": low, "high_millions": high, "capped": capped,
                     "price_millions": round(min(float(price), _m(most)), 1),
                     "min_millions": _m(minimum), "max_millions": _m(most), "years": years})
    rows.sort(key=lambda r: (r["start"], -(r["salary_millions"] or 0.0), str(r["name"])))
    return rows


def signed_copy(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], today: str,
                rows: list[dict[str, Any]], picks: list[dict[str, Any]],
                ext_rows: dict[str, dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]]]:
    """(league, save, results) with each ticked deal in place, one after another."""
    team_id = str(team["id"])
    index = {str(p.get("id")): p for p in active.get("players", [])}
    wanted = {str(p.get("player_id")): p for p in picks or []}
    view = active
    hsave = {**save, "cap_ledger": deepcopy(save.get("cap_ledger") or {"version": 1, "seasons": {}})}
    results = []
    for row in rows:
        pick = wanted.get(row["player_id"])
        if pick is None:
            continue
        player = next((p for p in view.get("players", []) if str(p.get("id")) == row["player_id"]), index[row["player_id"]])
        draft = {"aav": float(pick.get("aav") or row["price_millions"]), "years": int(pick.get("years") or row["years"])}
        deal = payroll_room.plan_contract(view, hsave, team, player, draft, today, ext_rows.get(row["player_id"]), ahead=True)
        out = {"player_id": row["player_id"], "ok": bool(deal["ok"]), "reason": deal.get("reason") or "",
               "aav_millions": deal.get("aav_millions"), "years": deal.get("years"),
               "route_text": deal.get("route_text") or deal.get("label") or "", "seasons": []}
        if deal["ok"]:
            view, hsave = payroll_room.hypothetical(view, hsave, team_id, row["player_id"], deal["seasons"], deal["signed_season"])
            if deal.get("payment"):
                cap_ledger.commit(hsave, team_id, row["player_id"], deal["payment"], today)
            first = str(deal.get("start_season") or row["start"])
            out["start_season"] = first
            out["seasons"] = [{"season": r.get("season"), "salary_millions": _m(r.get("salary")),
                               "option": _option(r)} for r in deal["seasons"]
                              if float(r.get("salary") or 0.0) > 0 and str(r.get("season")) >= first]
        results.append(out)
    return view, hsave, results


def figures(view: dict[str, Any], hsave: dict[str, Any], team_id: str, season: str, today: str) -> dict[str, Any]:
    """One season's money as the game counts it (dollars)."""
    from .payroll_plan import is_repeater
    from .player_talks import docked_total
    from .trade_tax import luxury_tax_bill
    from .transactions import team_salary_total_for_season

    total = team_salary_total_for_season(view, team_id, season)
    pay = cap_ledger.team_payroll(view, hsave, team_id, season, today=today)
    taxed = float(pay["tax_payroll"] if total is None else total) - docked_total(hsave, team_id=team_id, season=season)
    apron = float(pay["apron_payroll"])
    lines = cap_lines_for_season(season)
    over = [name for name in LINE_ORDER if (taxed if name == "tax_line" else apron) > float(lines[name]) + 0.5]
    ceiling = pay.get("hard_cap")
    return {"payroll": taxed, "apron_payroll": apron, "tax_bill": luxury_tax_bill(taxed, season, is_repeater(hsave, team_id, season)),
            "over": over, "signed": pay["roster_count"],
            "past_hard_cap": bool(ceiling) and apron > float(ceiling["amount"]) + 0.5}


def shut_words() -> dict[str, str]:
    """What being over each apron shuts, in a few words (the ledger's exceptions by hard-cap level, and the trade rule)."""
    names: dict[str, list[str]] = {}
    for route, level in cap_ledger.ROUTE_HARD_CAP.items():
        name = cap_ledger.ROUTE_LABELS[route].replace(" exception", "").lower().removeprefix("the ")
        names.setdefault(level, []).append(name)
    either = lambda found: " or ".join(found)
    first, second = either(names.get("first_apron", [])), either(names.get("second_apron", []))
    return {"first_apron": f"no {first}, no sign-and-trade", "second_apron": f"no {second}, no combining salaries in trades",
            "tax_line": ""}


def short_reason(reason: str) -> str:
    """A refusal in a few words for a row; the full sentence stays on hover."""
    limit = re.findall(r"limit \((\$[0-9.]+M)\)", reason)
    if limit:
        return f"most you can pay {limit[-1]}"
    if "runs through" in reason:
        return "can't extend yet"
    return reason.split(". ")[0].rstrip(".")


def cost(active: dict[str, Any], view: dict[str, Any], hsave: dict[str, Any], team_id: str, deal: dict[str, Any],
         today: str, signed: dict[str, Any]) -> tuple[float, bool]:
    """(dollars, taxed): what letting this one go would save in his new deal's first season, salary and tax together,
    with the other ticked players signed. ``signed``: that season's figures with all of them."""
    pid, season = deal["player_id"], deal["start_season"]
    old = next((c for c in active.get("contracts", []) if str(c.get("player_id")) == pid), None) or {}
    kept = [r for r in old.get("seasons") or [] if str(r.get("season")) < season]
    bare = next(c for c in view["contracts"] if str(c.get("player_id")) == pid)
    without = figures(*payroll_room.hypothetical(view, hsave, team_id, pid, kept, bare.get("signed_season")),
                      team_id, season, today)
    tax = signed["tax_bill"] - without["tax_bill"]
    return signed["payroll"] - without["payroll"] + tax, tax > 0.5


def stamp(active: dict[str, Any], save: dict[str, Any], team_id: str, today: str) -> str:
    """Changes when the date does or a deal of the team's is signed: a sketch older than that is dropped."""
    deals = sorted((str(pid), [(r.get("season"), r.get("salary"), r.get("option_type")) for r in seasons])
                   for pid, seasons in cap_ledger.team_contracts(active, save, team_id))
    return f"{today}:{hashlib.sha1(repr(deals).encode()).hexdigest()[:12]}"


def build(save: dict[str, Any], active: dict[str, Any], team: dict[str, Any], today: str,
          extension_candidates: list[dict[str, Any]], picks: list[dict[str, Any]],
          ranges: Callable[[str, str, float], tuple[float, float, int, bool] | None],
          overall: Callable[[str], float]) -> dict[str, Any]:
    team_id = str(team["id"])
    ext_rows = {str(c.get("player_id")): c for c in extension_candidates or []}
    rows = players(active, save, team_id, today, ranges, overall)
    view, hsave, results = signed_copy(active, save, team, today, rows, picks, ext_rows)
    seasons = sorted({r["start_season"] for r in results if r["ok"]})
    signed = {season: figures(view, hsave, team_id, season, today) for season in seasons}
    for deal in results:
        if deal["ok"]:
            saved, taxed = cost(active, view, hsave, team_id, deal, today, signed[deal["start_season"]])
            deal["cost_millions"], deal["cost_taxed"] = _m(saved), taxed
        else:
            deal["short_reason"] = short_reason(deal["reason"])
    out = []
    for season in seasons:
        before, after = figures(active, save, team_id, season, today), signed[season]
        out.append({"season": season, "signed": after["signed"], "over": after["over"],
                    "crossed": [name for name in after["over"] if name not in before["over"]],
                    "tax_bill_millions": _m(after["tax_bill"]), "tax_bill_before_millions": _m(before["tax_bill"]),
                    "payroll_millions": _m(after["payroll"]), "apron_payroll_millions": _m(after["apron_payroll"]),
                    "past_hard_cap": after["past_hard_cap"]})
    return {"date": today, "stamp": stamp(active, save, team_id, today), "players": rows, "deals": results, "seasons": out, "shut": shut_words()}
