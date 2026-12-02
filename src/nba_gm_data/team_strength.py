"""The computer teams' sense of team strength in Stage 2 saves, from what Stage 2 plays (TEAM-STRENGTH-1202).

User, 2026-12-02 (answer 8 of the overnight questions): build the AI's team strength from what Stage 2 actually plays,
with injuries counted. Before this, every AI read of team strength (labels, windows, trade and signing decisions, the
league ranking it plans with) came from a hand-weighted blend of skills (transactions.contention_from_features) that
counted every player as healthy: Golden State read as the league's 6th-best team with Porzingis, out for the season,
at 37 minutes, and the Knicks 14th although Stage 2 plays them as a top-ten team.

How a team is rated:
- **A player's value** is his margin per 48 minutes in Stage 2: OFFENSE_WEIGHT x his card's offensive impact plus
  DEFENSE_WEIGHT x its defensive impact (impact_value, from his skills alone: the analysts' pull moves the card, not
  what Stage 2 plays), less AGE_WEIGHT per year past AGE_LINE. Fitted by least squares on 22,000 Stage 2 games
  (scripts/research/team_strength_fit.py on team_strength_s2_games.py output: every 2025-26 game, six times each, with
  that night's real minutes): the game's margin against both sides' minutes-weighted player values. Stage 2 rewards
  defense more than the card does (2.0 against 1.4 per point) and plays older players below their card.
- **The season's strength** (TeamStrategicState.contention_ceiling: labels, windows, rankings, signing and trade
  posture) rates the minutes the team's coach is playing now (each player's minutes_projection in the save's league:
  who Stage 2 will put on the floor, injured players already out and their minutes spread the coach's way). A player
  out now comes back for his expected share of the rest of the season (his return date, to mid-June; ruled out for the
  season counts as zero; in the summer the coming season is the one that counts), at his minutes in the AI's healthy
  rotation, taken evenly from everyone else's.
- **A trade's effect** (trade_roster.roster_projection: before and after, healthy, with the trade code's own injury
  rules on top) and a key player's worth to the season forecast (coach_review) rate the rotation the AI plans with
  (transactions.strategic_rotation_view: a healthy two-deep roster of eight to ten), now chosen by this rating.
- **Scale:** the strength scale the labels and thresholds were written for: an average team at STRENGTH_AT_LEVEL (the
  old blend's league average) and the old blend's spread (STRENGTH_PER_POINT strength points per point of rating), so
  every fixed line keeps its meaning; LEVEL_NOW and LEVEL_PLANNED are an average team's rating on the two kinds of
  minutes (the planned rotation is tighter, so it rates higher).

First-engine saves, saves on the older rating set and leagues with no save keep the old blend
(NBA_GM_OLD_TEAM_STRENGTH=1 switches Stage 2 saves back too, for comparison runs).
"""
from __future__ import annotations

import os
from datetime import date
from typing import Any

OFFENSE_WEIGHT = 1.39975
DEFENSE_WEIGHT = 2.02443
AGE_WEIGHT = 0.15906       # per year past AGE_LINE, per 48 minutes
AGE_LINE = 30.0
# Scale (opening 2026-27 league; scripts/research/team_strength_check.py; docs/agents/tasks/team-strength-1202.md).
LEVEL_NOW = 16.49          # an average team's rating on its coach's minutes
LEVEL_PLANNED = 18.49      # an average team's rating on the AI's planned rotation
STRENGTH_AT_LEVEL = 67.6   # the old blend's league average, where the labels' fixed lines sit
STRENGTH_PER_POINT = 0.61  # strength points per point of rating: the old scale's spread (sd 3.27 against 5.2-5.4)
REPLACEMENT_VALUE = 0.0    # a value for missed minutes when the roster has nobody left outside the rotation

SEASON_START_MONTH_DAY = (10, 20)   # opening night (trade_injury)
SEASON_END_MONTH_DAY = (6, 15)      # the Finals end in mid-June (trade_injury)


def switched_off() -> bool:
    return os.environ.get("NBA_GM_OLD_TEAM_STRENGTH") == "1"


def enabled_for(canonical: dict[str, Any]) -> bool:
    """Whether this league (a save's full league, with its planning save and ratings model) uses this rating."""
    if switched_off():
        return False
    saved = canonical.get("_trade_planning_save")
    if not saved:
        return False
    from .sim import SAVE_ENGINE_FALLBACK, save_game_engine
    if save_game_engine({"meta": dict(saved.get("meta") or {})}) == SAVE_ENGINE_FALLBACK:
        return False
    from . import impact_value
    return impact_value._model(canonical) is not None and impact_value.load_fit() is not None


# A player's value reads only his ratings, his inputs (one shared record per base and development, see
# ratings_model._effective), his age and body and his frozen offensive evidence, which change a few times a season,
# while the AI rebuilds its league view many times a month. So values are kept per those inputs; the inputs record
# is compared by identity and the evidence by equality.
_VALUES: dict[tuple, tuple[Any, Any, float]] = {}
_VALUES_LIMIT = 20_000
_BODY = ("age", "display_age", "height_inches", "weight_lbs", "wingspan_inches", "position")


def player_value(canonical: dict[str, Any], player: dict[str, Any], traits: dict[str, float] | None) -> float | None:
    """His Stage 2 margin per 48 minutes (see the module notes); None when the ratings model can't value him."""
    from . import impact_value
    if impact_value._BUILDING or not traits:
        return None
    fit = impact_value.load_fit()
    if fit is None:
        return None
    inputs = impact_value._inputs(canonical, player)
    prior = ((canonical.get("meta") or {}).get("offensive_profiles") or {}).get(player["id"])
    key = (player["id"], tuple(sorted(traits.items())), tuple(player.get(k) for k in _BODY), id(fit))
    entry = _VALUES.get(key)
    if entry is not None and entry[0] is inputs and entry[1] == prior:
        return entry[2]
    prediction = impact_value.predict(fit, traits, player, impact_value._profile(canonical, player, traits),
                                      inputs, impact_value.NO_ANCHOR)
    age = float(player.get("display_age", player.get("age")) or 27.0)
    value = (OFFENSE_WEIGHT * float(prediction["offense"]) + DEFENSE_WEIGHT * float(prediction["defense"])
             - AGE_WEIGHT * max(0.0, age - AGE_LINE))
    if len(_VALUES) >= _VALUES_LIMIT:
        _VALUES.pop(next(iter(_VALUES)))
    _VALUES[key] = (inputs, prior, value)
    return value


def strength_from_rating(rating: float, level: float = LEVEL_PLANNED) -> float:
    return STRENGTH_AT_LEVEL + STRENGTH_PER_POINT * (rating - level)


def rating(minutes: dict[str, float], values: dict[str, float]) -> float:
    """Minutes-weighted value of a rotation ({player id: minutes})."""
    return sum(float(m) / 48.0 * values.get(pid, REPLACEMENT_VALUE) for pid, m in minutes.items())


def season_share(health: dict[str, Any] | None, today: date | None) -> float:
    """Share of the rest of the season (opening night or today, whichever is later, to mid-June) he is expected to
    play. In the summer (July on) the coming season counts."""
    if not health or health.get("availability_status") != "out" or today is None:
        return 1.0
    finish_year = today.year + 1 if today.month >= 7 else today.year
    start = max(today, date(finish_year - 1, *SEASON_START_MONTH_DAY))
    end = date(finish_year, *SEASON_END_MONTH_DAY)
    try:
        back = date.fromisoformat(str(health.get("return_date") or "")[:10])
    except ValueError:
        return 0.0 if health.get("current_injury_severity") == "season_ending" else 1.0
    remaining = max(1, (end - start).days)
    return 1.0 - max(0.0, min(1.0, (min(back, end) - start).days / remaining))


def season_rating(coach_minutes: dict[str, float], planned_minutes: dict[str, float], values: dict[str, float],
                  shares: dict[str, float]) -> float:
    """The rest of the season's rating: the coach's minutes now, plus each player out now (``shares`` below 1) back
    for his share of the season at his planned minutes, taken evenly from everyone playing now."""
    playing = {pid: float(m) for pid, m in coach_minutes.items() if float(m) > 0.0}
    back = {pid: shares[pid] * float(planned_minutes.get(pid, 0.0)) for pid in coach_minutes
            if pid not in playing and shares.get(pid, 1.0) < 1.0}
    total = sum(playing.values())
    returned = min(total, sum(back.values()))
    scale = (total - returned) / total if total > 0 else 0.0
    return (sum(m * scale / 48.0 * values.get(pid, REPLACEMENT_VALUE) for pid, m in playing.items())
            + sum(m / 48.0 * values.get(pid, REPLACEMENT_VALUE) for pid, m in back.items()))
