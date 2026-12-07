#!/usr/bin/env python3
"""Worked table for the job-security meter's starting value (OWNER-FOLLOWUPS, no game simulated).

Runs the real owner.py meter code (monthly steps, the season's verdict, stages, the ultimatum, firing) through a few
made-up careers: each season is a win gap against the forecast (wins per 82) and whether the owner's middle plan was
met. Prints, for each starting value, the stage after every season and the season the user is fired.

  PYTHONPATH=src .venv/bin/python scripts/probe_owner_meter.py
  PYTHONPATH=src .venv/bin/python scripts/probe_owner_meter.py --starts 56 60 66 --seasons 8
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from nba_gm_data import owner  # noqa: E402

TEAM = "team_probe"
EXPECTED = 41.0
MONTHS = (("11-30", 18), ("12-31", 33), ("01-31", 48), ("02-28", 58), ("03-31", 72), ("04-15", 82))
SCENARIOS = {
    "misses by a little every year": [(-3.0, False)] * 8,
    "misses badly every year": [(-7.0, False)] * 8,
    "average (misses, meets, misses...)": [(0.0, i % 2 == 1) for i in range(8)],
    "two bad years, then good": [(-6.0, False), (-6.0, False)] + [(4.0, True)] * 6,
    "good every year": [(4.0, True)] * 8,
}
SHORT = {"secure": "S", "review": "R", "ultimatum": "U"}


def label(year: int) -> str:
    return f"{year}-{str(year + 1)[-2:]}"


def career(start: float, seasons: list[tuple[float, bool]], first_year: int = 2026,
           adjust: float = 0.0) -> tuple[list[str], int | None]:
    save = {"meta": {"user_team_id": TEAM, "season": label(first_year)}, "game_settings": {},
            "owner_confidence": {TEAM: start}, "state": {"current_date": f"{first_year}-10-01"}}
    state = owner.job(save)
    state["protected_until"] = label(first_year)
    if adjust:
        save["owner_confidence"][TEAM] = start + adjust
    fired: list[str] = []
    current: dict = {}

    def review(_canonical, _save, _team, _pct, _losses=None):
        games = current["games"]
        wins = round(games * (EXPECTED + current["gap"]) / 82)
        return {"wins": wins, "losses": games - wins, "games": games, "expected_wins": EXPECTED, "gap": current["gap"]}

    def met(_save, _team, kind, _target):
        return current["met"]

    def fire(_canonical, _save, reason):
        fired.append(save["meta"]["season"])
        return {"fired": reason}

    stages = []
    with patch.object(owner, "enabled", lambda _s: True), \
            patch("nba_gm_data.coach_review.team_review", review), \
            patch.object(owner, "plan_met", met), patch.object(owner, "money_verdict", lambda *a: None), \
            patch.object(owner, "fire_user", fire), patch.object(owner, "_deadline_day", lambda *a: False), \
            patch("nba_gm_data.save.add_news", lambda *a, **k: None):
        for k, (gap, ok) in enumerate(seasons):
            year = first_year + k
            season = label(year)
            save["meta"]["season"] = season
            save["staff_preseason_expectations"] = {season: {TEAM: EXPECTED / 82}}
            plan_ids = ["playoff_round", "playoffs", "play_in"]
            state["plans"][season] = {"season": season, "expected_wins": EXPECTED, "chosen": "playoffs",
                                      "options": [owner.make_option(p, EXPECTED) for p in plan_ids],
                                      "money_line": None, "owner": {"favourites": []}, "result": None}
            current.update(gap=gap, met=ok)
            for day, games in MONTHS:
                current["games"] = games
                yy = year if day[:2] in {"11", "12"} else year + 1
                save["state"]["current_date"] = f"{yy}-{day}"
                owner.monthly_review(None, save, f"{yy}-{day}")
                if fired:
                    break
            if not fired:
                save["state"]["current_date"] = f"{year + 1}-06-01"
                owner.season_end(None, save)
            value = owner.meter(save)
            stages.append(f"{SHORT.get(state.get('stage'), '?')}{value:.0f}")
            if fired:
                return stages, k + 1
    return stages, None


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--starts", type=float, nargs="+", default=[56.0, 60.0, 66.0])
    p.add_argument("--seasons", type=int, default=8)
    args = p.parse_args()
    print("Stage after each season: S secure (45+), R under review (30-45), U ultimatum (under 30); number = meter.")
    for name, seasons in SCENARIOS.items():
        print(f"\n{name}")
        for start in args.starts:
            stages, fired = career(start, seasons[: args.seasons])
            print(f"  start {start:>4.0f}: {' '.join(stages):<48} {'fired after season ' + str(fired) if fired else 'never fired'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
