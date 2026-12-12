"""Expectations against results (GIFT-EXPECTATIONS, 2026-12-12). Display only: nothing here writes to the save or draws.

The preseason figure is the one the game already keeps for every season in ``staff_preseason_expectations`` (set at
the season's first review by coach_review.set_season_expectations): the owner's meeting announces 82 times it as the
team's expected wins. Every judgment of a season (owner, coach, general manager) then moves it for injuries and
departures (coach_review.team_review), so the in-season pace line and the user's own recap row show that figure too.
"""
from __future__ import annotations

from typing import Any

from .coach_review import team_review

PACE_MIN_GAMES = 10   # before this a pace says nothing
SHOWN_EACH_WAY = 5    # overachievers and underachievers on the recap slide


def season_rows(save: dict[str, Any], season: str, records: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Every team with a preseason forecast and a record: forecast wins (over the games it played), wins, and the
    difference. Biggest overachiever first; empty when the season has no stored forecast."""
    forecasts = (save.get("staff_preseason_expectations") or {}).get(season) or {}
    rows = []
    for team_id, record in (records or {}).items():
        if team_id not in forecasts or not isinstance(record, dict):
            continue
        wins, losses = int(record.get("wins") or 0), int(record.get("losses") or 0)
        if not wins + losses:
            continue
        forecast = round(float(forecasts[team_id]) * (wins + losses))
        rows.append({"team_id": str(team_id), "forecast": forecast, "wins": wins, "losses": losses,
                     "diff": wins - forecast})
    rows.sort(key=lambda row: (-row["diff"], -row["wins"], row["team_id"]))
    return rows


def records_for(save: dict[str, Any], season: str) -> dict[str, Any]:
    """A season's regular-season records: the live ones for the season being played, else its history entry's."""
    entry = next((row for row in reversed(save.get("season_history") or []) if str(row.get("season")) == season), None)
    if entry and entry.get("team_records"):
        return entry["team_records"]
    if season == str((save.get("meta") or {}).get("season") or ""):
        return save.get("team_records") or {}
    return {}


def judged_wins(canonical: dict[str, Any], save: dict[str, Any], season: str, team_id: str) -> int | None:
    """The injury-adjusted wins the season was judged against: the summer review's figure where it is kept, or the same
    sum for the season still in the save."""
    review = ((save.get("staff_season_review") or {}).get(season) or {}).get(team_id)
    if not review and season == str((save.get("meta") or {}).get("season") or ""):
        forecast = ((save.get("staff_preseason_expectations") or {}).get(season) or {}).get(team_id)
        review = team_review(canonical, save, team_id, float(forecast)) if forecast is not None else None
    return round(float(review["expected_wins"])) if review else None


def recap_slide(canonical: dict[str, Any], save: dict[str, Any], season: str, team_ref) -> dict[str, Any] | None:
    """The year-end recap's "Expectations vs. reality" slide. ``team_ref(team_id)``: the slideshow's team fields."""
    rows = season_rows(save, season, records_for(save, season))
    if not rows:
        return None
    user = str((save.get("meta") or {}).get("user_team_id") or "")
    rows = [{**row, "team": team_ref(row["team_id"]), "is_user": row["team_id"] == user} for row in rows]
    mine = next((row for row in rows if row["is_user"]), None)
    if mine:
        judged = judged_wins(canonical, save, season, user)
        mine = {**mine, "judged": judged if judged is not None and judged != mine["forecast"] else None}
    return {"key": "expectations", "title": "Expectations vs. reality",
            "over": [row for row in rows if row["diff"] > 0][:SHOWN_EACH_WAY],
            "under": [row for row in reversed(rows) if row["diff"] < 0][:SHOWN_EACH_WAY],
            "mine": mine}


def with_recap_slide(canonical: dict[str, Any], save: dict[str, Any], recap: dict[str, Any], team_ref) -> dict[str, Any]:
    """The recap as shown: the slide added after the standings. Recaps are stored without it, so seasons finished before
    this slide existed get it too, and nothing in the save changes."""
    slides = [row for row in recap.get("slides") or [] if row.get("key") != "expectations"]
    slide = recap_slide(canonical, save, str(recap.get("season") or ""), team_ref)
    if not slide:
        return recap
    after = next((index + 1 for index, row in enumerate(slides) if row.get("key") == "standings"), len(slides))
    return {**recap, "slides": [*slides[:after], slide, *slides[after:]]}


def biggest_surprise(save: dict[str, Any], season: str, records: dict[str, Any]) -> dict[str, Any] | None:
    """The team that beat its preseason forecast by the most."""
    rows = season_rows(save, season, records)
    return rows[0] if rows and rows[0]["diff"] > 0 else None


def on_pace(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """During the regular season: the wins a team is on pace for against what it is judged on today."""
    if (save.get("state") or {}).get("phase") != "regular_season":
        return None
    season = str((save.get("meta") or {}).get("season") or "")
    forecast = ((save.get("staff_preseason_expectations") or {}).get(season) or {}).get(team_id)
    if forecast is None:
        return None
    review = team_review(canonical, save, team_id, float(forecast))
    if not review or review["games"] < PACE_MIN_GAMES:
        return None
    pace = round(82 * review["wins"] / review["games"])
    expected = round(review["expected_wins"])
    return {"pace": pace, "expected": expected, "forecast": round(82 * float(forecast)), "diff": pace - expected}
