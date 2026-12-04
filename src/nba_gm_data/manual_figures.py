"""The numbers the in-game manual quotes (gui/manual.js, gui/manual-content.js), read from the game's own rules so the
manual never carries a figure that can go stale: the cap lines and exceptions for the contract season the save is in,
the next date of each offseason deadline, the rookie scale and the qualifying-offer percentages.

Read-only: nothing here changes a rule or a save."""
from __future__ import annotations

from datetime import date
from typing import Any

from .cap_ledger import EXCEPTION_AMOUNTS_2026, exception_amount, minimum_salary
from .cap_rules import MAX_SALARY_SHARES, cap_lines_for_season
from .offseason_calendar import contract_season, end_year_of_date, offseason_dates, rookie_option_deadline

_DATE_KEYS = (
    "lottery", "draft_round_one", "decisions_deadline", "market_opens", "league_year", "qualifying_offer_withdrawal",
    "qualifying_offers_expire", "roster_deadline", "opening_night",
)


def _millions(value: float) -> float:
    return round(float(value) / 1_000_000, 3)


def _next_dates(today: date, save: dict[str, Any]) -> dict[str, str]:
    """For each deadline, its next occurrence on or after today."""
    end_year = end_year_of_date(today.isoformat())
    out: dict[str, str] = {}
    for year in (end_year - 1, end_year, end_year + 1):
        row = offseason_dates(year, save)
        for key in _DATE_KEYS:
            if key not in out and row[key] >= today.isoformat():
                out[key] = row[key]
    for year in (today.year, today.year + 1):
        day = rookie_option_deadline(year)
        if day >= today and "rookie_option_deadline" not in out:
            out["rookie_option_deadline"] = day.isoformat()
    from .save import season_start_year_from_date, trade_deadline_date
    start = season_start_year_from_date(today.isoformat())
    deadline = trade_deadline_date(start)
    from .contract_ai import EXTENSION_OPENS_MONTH_DAY
    month, day_of = (int(part) for part in EXTENSION_OPENS_MONTH_DAY.split("-"))
    opens = date(today.year, month, day_of)
    out["extensions_open"] = (opens if opens >= today else date(today.year + 1, month, day_of)).isoformat()
    out["trade_deadline"] = deadline if deadline >= today.isoformat() else trade_deadline_date(start + 1)
    return out


def manual_figures(save: dict[str, Any]) -> dict[str, Any]:
    from .contract_ai import EXTENSION_FIRST_YEAR_SHARE, EXTENSION_MAX_RAISE
    from .draft import default_draft_model_config
    from .offseason_decisions import QO_MINIMUM_PLUS, QO_ROOKIE_PCT_FIRST, QO_ROOKIE_PCT_LAST, QO_STANDARD_RAISE
    from .trade_tax import BRACKET_SHARE_OF_TAX_LINE, NON_REPEATER_RATES
    today_text = str((save.get("state") or {}).get("current_date") or "2026-06-17")[:10]
    today = date.fromisoformat(today_text)
    season = contract_season(save, today_text)
    lines = cap_lines_for_season(season)
    scale = default_draft_model_config()["rookie_scale"]
    first = float(scale["first_pick_year1_salary"])
    last_first = max(float(scale["first_round_floor"]), first * float(scale["first_round_decay"]) ** 29)
    cap = lines["salary_cap"]
    return {
        "season": season,
        "today": today_text,
        "cap_millions": {
            "salary_cap": _millions(lines["salary_cap"]), "tax_line": _millions(lines["tax_line"]),
            "first_apron": _millions(lines["first_apron"]), "second_apron": _millions(lines["second_apron"]),
            "salary_floor": _millions(lines["salary_floor"]),
            "minimum_rookie": _millions(minimum_salary(season, 0)),
            "minimum_ten_years": _millions(minimum_salary(season, 10)),
            "two_way_salary": _millions(minimum_salary(season, 0) / 2),
            "tax_bracket": _millions(lines["tax_line"] * BRACKET_SHARE_OF_TAX_LINE),
            **{route: _millions(exception_amount(route, season)) for route in EXCEPTION_AMOUNTS_2026},
            "max_salary_young": _millions(cap * MAX_SALARY_SHARES[2][1]),
            "max_salary_mid": _millions(cap * MAX_SALARY_SHARES[1][1]),
            "max_salary_old": _millions(cap * MAX_SALARY_SHARES[0][1]),
            "rookie_first_pick": _millions(first), "rookie_last_first_round": _millions(last_first),
            "rookie_second_round_start": _millions(scale["second_round_year1_salary"]),
        },
        "rates": {
            "tax_first_bracket": NON_REPEATER_RATES[0],
            "qo_standard_percent": round(QO_STANDARD_RAISE * 100),
            "qo_minimum_plus_millions": _millions(QO_MINIMUM_PLUS),
            "qo_rookie_percent_first": round(QO_ROOKIE_PCT_FIRST * 100),
            "qo_rookie_percent_last": round(QO_ROOKIE_PCT_LAST * 100),
            "rookie_raise_percent": round(float(scale["annual_raise"]) * 100),
            "extension_first_year_percent": round(EXTENSION_FIRST_YEAR_SHARE * 100),
            "extension_raise_percent": round(EXTENSION_MAX_RAISE * 100),
        },
        "dates": _next_dates(today, save),
    }
