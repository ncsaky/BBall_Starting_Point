"""The head coach's own healthy rotation for a team the user runs (PASS81-COACH-PLAN).

Computer teams have their roles refreshed monthly and on roster changes (save.reassess_ai_roles). The user's team never
was, so its automatic plan ran on the roles each player had on the day he arrived. This keeps a separate, current view
on the same schedule. It only feeds the automatic plan: saved minutes, locks, zeroes, plans, the win-now / youth rule
and ``rotation_baselines`` (which price trades) are never touched.

The view ranks as computer coaches do (overall, shot creation and conditioning) in a new league, and moves to overall
alone as the real 2025-26 minutes fade: without them that mix can put a 56 ahead of a 67, and ranking on overall from
day one gave the user's coach about 2 points a game over computer coaches (docs/agents/tasks/pass81-coach-plan.md,
reviews 1 and 3). Head coach habits are
differences from an average coach, who has none: star workload, rotation depth, and two close-call leans (veterans or
young players; defence or scoring). The result is the automatic plan itself, not an input to a second planner.
"""
from __future__ import annotations

import hashlib
import json
from typing import Any

VERSION = 4
# The computer planner's mix (overall, creation, stamina) and the same total weight on overall alone.
MIXED_WEIGHTS = (.35, .26, .48)
OVERALL_WEIGHTS = (1.09, 0.0, 0.0)
# Priority per rating point of a habit's lean, the same in every season, so a coach's personality does not grow as the
# weights move to overall.
RATING_POINT = 1.09
VETERAN_AGE = 29
YOUNG_AGE = 23
# Close calls only: a player's two leans together move him at most this many rating points either way (at RATING_POINT
# each), so they never lift a player past one more than 4.4 priority points ahead of him.
LEAN_POINTS = 2.0
# Defence minus offence rating points (about one league standard deviation) from the roster's own average that counts as
# a fully defensive or scoring player.
TILT_SCALE = 15.0
# Nobody is planned for a token stint: a player either has at least this many minutes or none.
MINIMUM_STINT = 5


def history_left(season_year: int, canonical_year: int) -> float:
    """The share of the real minutes history still counted: whole in the first season, gone four seasons on."""
    return max(0.0, min(1.0, 1 - .25 * (season_year - canonical_year)))


def priority_weights(season_year: int, canonical_year: int) -> tuple[float, float, float]:
    """MIXED_WEIGHTS while the real minutes history is whole, moving to OVERALL_WEIGHTS over four seasons."""
    left = history_left(season_year, canonical_year)
    return tuple(left * mixed + (1 - left) * overall for mixed, overall in zip(MIXED_WEIGHTS, OVERALL_WEIGHTS))


def veteran_adjustments(roster: list[dict[str, Any]], lean: float) -> dict[str, float]:
    """Rating points by player under a veteran-trust lean from -1 (plays the kids) to 1 (leans on veterans)."""
    if not lean:
        return {}
    out = {}
    for player in roster:
        age = float(player.get("age") or 0)
        side = 1 if age >= VETERAN_AGE else -1 if 0 < age <= YOUNG_AGE else 0
        if side:
            out[player["id"]] = LEAN_POINTS * lean * side
    return out


def tilt_adjustments(attrs: dict[str, dict[str, float]], lean: float) -> dict[str, float]:
    """Rating points by player under a defence-or-scoring lean from -1 (scorers) to 1 (defenders), against the
    roster's own average tilt."""
    if not lean or not attrs:
        return {}
    tilt = {pid: float(a.get("defense") or 0.0) - float(a.get("offense") or 0.0) for pid, a in attrs.items()}
    centre = sum(tilt.values()) / len(tilt)
    return {pid: LEAN_POINTS * lean * max(-1.0, min(1.0, (value - centre) / TILT_SCALE)) for pid, value in tilt.items()}


def close_call_adjustments(*leans: dict[str, float]) -> dict[str, float]:
    """The leans added up, each player's total kept within LEAN_POINTS."""
    ids = set().union(*leans)
    return {pid: max(-LEAN_POINTS, min(LEAN_POINTS, sum(lean.get(pid, 0.0) for lean in leans))) for pid in sorted(ids)}


def coach_view_roles(active: dict[str, Any], save: dict[str, Any], team_id: str, head: dict[str, Any] | None,
                     neutral: dict[str, Any] | None = None) -> dict[str, float]:
    """Each player's healthy role in this head coach's eyes, in minutes summing to 240. Reads only."""
    from . import save as S
    from .staff import coach_defense_lean, coach_rotation_depth, coach_star_workload, coach_veteran_trust

    neutral = neutral or neutral_view(active)
    roster = [p for p in neutral["players"] if p.get("team_id") == team_id and not p.get("_inactive_player")]
    if len(roster) < 6:
        return {}
    stamp = str((save.get("state") or {}).get("current_date") or "")[:10]
    season_year = int(stamp[:4]) - (stamp[5:7] < "07")
    canonical_year = S.season_start_year(S.CANONICAL_SEASON)
    workloads = {
        p["id"]: S.clamp(float(p.get("_rotation_role_prior", S.display_minutes_projection(p))), 0, 42)
        * S.clamp(1 - .25 * (season_year - int(p.get("age_base_start_year") or canonical_year)), 0.0, 1.0)
        for p in roster
    }
    abbrevs = {team["id"]: team.get("abbrev") for team in active.get("teams", [])}
    newcomers = {p["id"] for p in roster if workloads[p["id"]] > 0
                 and S.carried_workload_earned_elsewhere(p, abbrevs.get(team_id))}
    phase = ((save.get("team_plans") or {}).get(team_id) or {}).get("window_phase")
    development = {p["id"]: bonus for p in roster
                   if (bonus := S.development_minutes_priority(p, phase, season_year, canonical_year))}
    baselines = save.get("rotation_baselines") or {}
    priors = {p["id"]: max(0.0, float(baselines.get(p["id"], 0) or 0)) for p in roster}
    attrs = {p["id"]: S.player_attribute_summary(neutral, p["id"]) for p in roster}
    adjustments = close_call_adjustments(veteran_adjustments(roster, coach_veteran_trust(head)),
                                         tilt_adjustments(attrs, coach_defense_lean(head)))
    targets, _ = S.ai_role_targets(
        neutral, roster, priors, opening_workloads=workloads, newcomers=newcomers,
        star_workload=coach_star_workload(head), development=development, rotation_depth=coach_rotation_depth(head),
        priority_weights=priority_weights(season_year, canonical_year),
        priority_shifts={pid: RATING_POINT * points for pid, points in adjustments.items()},
    )
    rows = [{"player_id": pid, "desired": value, "minimum": 0, "maximum": 42 if value > 0 else 0}
            for pid, value in targets.items()]
    minutes = S.round_minutes_to_total(S.bounded_minutes_allocation(rows, 240), 240)
    return without_token_stints(minutes, {pid: a["overall"] + adjustments.get(pid, 0.0) for pid, a in attrs.items()})


def without_token_stints(minutes: dict[str, float], standing: dict[str, float]) -> dict[str, int]:
    """The same 240 minutes with nobody between 1 and MINIMUM_STINT - 1: the token minutes are pooled, the coach's best
    of those players get whole stints from them, and what is left goes a minute at a time to the lightest regulars."""
    out = {pid: int(value) for pid, value in minutes.items()}
    short = sorted((pid for pid, value in out.items() if 0 < value < MINIMUM_STINT),
                   key=lambda pid: (-standing.get(pid, 0.0), pid))
    pool = sum(out[pid] for pid in short)
    for pid in short:
        out[pid] = MINIMUM_STINT if pool >= MINIMUM_STINT else 0
        pool -= out[pid]
    regulars = [pid for pid, value in out.items() if value >= MINIMUM_STINT]
    while pool > 0 and regulars:
        pid = min(regulars, key=lambda key: (out[key], -standing.get(key, 0.0), key))
        out[pid] += 1
        pool -= 1
    return out


def neutral_view(active: dict[str, Any]) -> dict[str, Any]:
    """Ratings without the workload bonus, so a role never grades itself (as reassess_ai_roles does)."""
    from .ratings_model import MODEL_KEY

    view = {key: value for key, value in active.items() if key == MODEL_KEY or not str(key).startswith("_")}
    view["players"] = [{**p, "minutes_projection": 24} for p in active["players"]]
    view["_allow_internal_caches"] = True
    return view


def read_current(active: dict[str, Any], save: dict[str, Any], team_id: str) -> bool:
    """Before a screen shows the coach's plan: a hire, firing, re-signing, trade or signing since the last game day
    makes him read the roster again. True when the stored view changed; the same coach and roster change nothing."""
    from . import save as S

    if team_id != (save.get("meta") or {}).get("user_team_id"):
        return False
    before = (save.get("coach_view") or {}).get(team_id)
    refresh_coach_views(active, save, str((save.get("state") or {}).get("current_date") or "")[:10], calendar=False)
    return (save.get("coach_view") or {}).get(team_id) != before


def forecast(hypothetical: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any]:
    """The save as the coach would see a hypothetical roster (a trade or signing forecast): a newcomer is ranked with
    everyone else, not on the role he had elsewhere. Teams without a view, and the real save, are left alone."""
    from . import save as S

    views = save.get("coach_view") or {}
    if team_id not in views or team_id not in S.human_controlled_team_ids(save):
        return save
    roles = coach_view_roles(hypothetical, save, team_id, S.team_head_coach(save, team_id))
    if not roles:
        return save
    return {**save, "coach_view": {**views, team_id: {**views[team_id], "roles": roles}}}


def refresh_coach_views(active: dict[str, Any], save: dict[str, Any], stamp: str, *, calendar: bool = True) -> list[str]:
    """Update the user teams' coach views on simulation dates: a new month, a roster change, a new head coach
    or a new team direction.

    Returns the teams whose automatic plan is in use and changed, so the caller rebuilds the league view."""
    from . import save as S

    changed: list[str] = []
    neutral = None
    for team_id in sorted(S.human_controlled_team_ids(save)):
        roster = sorted((p["id"], p.get("position") or "") for p in active.get("players", [])
                        if p.get("team_id") == team_id and not p.get("_inactive_player"))
        if len(roster) < 6:
            continue
        head = S.team_head_coach(save, team_id)
        # The team's direction too: it favours young players on a rebuild, and a new save sets it after the first view.
        signature = hashlib.sha256(json.dumps(
            [roster, (head or {}).get("name"), (head or {}).get("personality_traits"),
             ((save.get("team_plans") or {}).get(team_id) or {}).get("window_phase")], sort_keys=True,
            default=str).encode()).hexdigest()
        clock = (save.get("coach_view") or {}).get(team_id) or {}
        if clock.get("through_date", "") > stamp:
            continue
        if clock.get("version") == VERSION and clock.get("signature") == signature and not (
                calendar and clock.get("period") != stamp[:7]):
            continue
        neutral = neutral or neutral_view(active)
        roles = coach_view_roles(active, save, team_id, head, neutral)
        if not roles:
            continue
        save.setdefault("coach_view", {})[team_id] = {
            "version": VERSION, "through_date": stamp, "period": stamp[:7], "signature": signature, "roles": roles}
        in_use = not (save.get("rotation_overrides") or {}).get(team_id)
        if in_use and roles != clock.get("roles"):
            changed.append(team_id)
    return changed
