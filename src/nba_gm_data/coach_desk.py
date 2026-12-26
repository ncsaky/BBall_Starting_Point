"""The coach's plan screen (PASS81-COACH-PLAN): a candidate's plan, why it differs, and handing him the loose minutes.

Plans come from coach_view. Nothing here changes a saved minute except ``hand_over`` and ``undo``, which only run on a
click and only touch players who are neither locked nor at zero."""
from __future__ import annotations

from typing import Any

from .coach_view import coach_view_roles, neutral_view, tilt_adjustments, veteran_adjustments
from .staff import coach_defense_lean, coach_rotation_depth, coach_star_workload, coach_veteran_trust

# An average coach: every habit that moves planned minutes at its middle.
AVERAGE = {"star_workload": 50.0, "rotation_depth": 50.0, "veteran_trust": 0.0, "defense_lean": 0.0}
HABITS = {
    "star_workload": (coach_star_workload, "Rides his stars", "Spreads the load"),
    "rotation_depth": (coach_rotation_depth, "Goes deep", "Keeps a short bench"),
    "veteran_trust": (coach_veteran_trust, "Trusts veterans", "Plays the young players"),
    "defense_lean": (coach_defense_lean, "Leans to defenders", "Leans to scorers"),
}
# A difference smaller than this is not worth a sentence.
NOTICEABLE = 3


def _with_habits(head: dict[str, Any], keep: str | None = None) -> dict[str, Any]:
    """This coach with an average coach's habits, apart from ``keep``. His other traits stay his."""
    traits = {**(head.get("personality_traits") or {})}
    for trait, middle in AVERAGE.items():
        if trait != keep:
            traits[trait] = middle
    return {**head, "personality_traits": traits}


def best_player(active: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """The team's highest-rated player: the one "Without ..." leaves out."""
    from . import save as S

    neutral = neutral_view(active)
    roster = [p for p in neutral["players"] if p.get("team_id") == team_id and not p.get("_inactive_player")]
    return max(roster, key=lambda p: (S.player_attribute_summary(neutral, p["id"]).get("overall", 0.0), p["id"]),
               default=None)


def without_player(active: dict[str, Any], player_id: str) -> dict[str, Any]:
    """The league with one player out: a copy for planning minutes, never saved."""
    from .ratings_model import MODEL_KEY

    view = {key: value for key, value in active.items() if key == MODEL_KEY or not str(key).startswith("_")}
    view["players"] = [{**p, "team_id": None} if p.get("id") == player_id else p for p in active.get("players", [])]
    from .save import share_trait_index
    return share_trait_index(view, active)


def plan_for(active: dict[str, Any], save: dict[str, Any], team_id: str, head: dict[str, Any],
             neutral: dict[str, Any] | None = None) -> dict[str, float]:
    """The coach plan the Minutes chart would show if ``head`` were the head coach. Reads only."""
    from . import save as S

    head = {**head, "team_id": team_id, "slot": "head_coach"}
    roles = coach_view_roles(active, save, team_id, head, neutral)
    if not roles:
        return {}
    views = save.get("coach_view") or {}
    probe = {
        **save,
        "coach_view": {**views, team_id: {**(views.get(team_id) or {}), "roles": roles}},
        "staff_slots": [slot for slot in save.get("staff_slots") or []
                        if not (slot.get("team_id") == team_id and slot.get("slot") == "head_coach")] + [head],
    }
    return S.rotation_plans(active, probe, team_id)[0]


def _says_so(neutral: dict[str, Any], team_id: str, names: dict[str, str], before: dict[str, float],
             after: dict[str, float]):
    """Whether a habit's sentence is true of a player's change. Minutes move around a whole plan, so a habit can move
    someone its own words do not describe: a new man on a short bench, a rookie under a coach who trusts veterans."""
    from . import save as S

    roster = [p for p in neutral["players"] if p["id"] in names]
    attrs = {p["id"]: S.player_attribute_summary(neutral, p["id"]) for p in roster}
    stars = lambda plan: set(sorted(names, key=lambda pid: (-plan.get(pid, 0), names[pid]))[:3])
    stars_before, stars_after = stars(before), stars(after)

    def check(trait: str, lean: float, pid: str, change: int) -> bool:
        if trait == "star_workload":   # riding them: a star gains; spreading the load: a star gives minutes up
            return change < 0 or pid in stars_after if lean > 0 else change > 0 or pid in stars_before
        if trait == "rotation_depth":  # deep drops nobody from the rotation; short brings nobody into it
            return change > 0 or after.get(pid, 0) > 0 if lean > 0 else change < 0 or before.get(pid, 0) > 0
        push = (veteran_adjustments(roster, lean) if trait == "veteran_trust" else tilt_adjustments(attrs, lean))
        return push.get(pid, 0.0) * change > 0
    return check


def reasons(active: dict[str, Any], save: dict[str, Any], team_id: str, head: dict[str, Any],
            names: dict[str, str], before: dict[str, float], after: dict[str, float],
            other: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Why the changes on screen (``before`` to ``after``, ``after`` being ``head``'s plan) happen, where that is true.

    ``other`` is the coach ``head`` is compared with (a candidate against yours); without him the habits are read
    against an average coach. A player is named under a habit only when that habit on its own moves him NOTICEABLE
    minutes and the change shown for him goes the same way, and under one habit at most. The biggest change shown,
    when no habit covers it, is explained by who the coach puts ahead of him, or not at all."""
    neutral = neutral_view(active)
    base = other or head
    average = plan_for(active, save, team_id, _with_habits(base), neutral)
    shown = {pid: int(round(after.get(pid, 0))) - int(round(before.get(pid, 0))) for pid in names}
    moving = [pid for pid in names if abs(shown[pid]) >= NOTICEABLE]
    says_so = _says_so(neutral, team_id, names, before, after)
    credit: dict[str, tuple[float, str]] = {}
    for trait, (read, more, less) in HABITS.items():
        lean = read({**head, "slot": "head_coach"})
        difference = lean - (read({**other, "slot": "head_coach"}) if other else 0)
        # The sentence has to be true of this coach and a difference from the one he is compared with.
        if not moving or not lean or lean * difference <= 0:
            continue
        alone = plan_for(active, save, team_id, _with_habits(head, trait), neutral)
        start = plan_for(active, save, team_id, _with_habits(other, trait), neutral) if other else average
        for pid in moving:
            own = alone.get(pid, 0.0) - start.get(pid, 0.0)
            if (abs(own) >= NOTICEABLE and (own > 0) == (shown[pid] > 0) and abs(own) > credit.get(pid, (0, ""))[0]
                    and says_so(trait, lean, pid, shown[pid])):
                credit[pid] = (abs(own), more if lean > 0 else less)
    grouped: dict[str, list[str]] = {}
    for pid, (_, habit) in credit.items():
        grouped.setdefault(habit, []).append(pid)
    rows = sorted(grouped.items(), key=lambda item: (-sum(abs(shown[pid]) for pid in item[1]), item[0]))[:2]
    named = lambda pid: {"id": pid, "name": names[pid], "minutes": shown[pid]}
    found = [{"habit": habit, "players": [named(pid) for pid in
                                          sorted(players, key=lambda pid: (-abs(shown[pid]), names[pid]))[:3]]}
             for habit, players in rows]
    return found + _ranked_ahead(active, save, team_id, head, neutral, names, before, after, shown,
                                 {player["id"] for row in found for player in row["players"]})


def _ranked_ahead(active: dict[str, Any], save: dict[str, Any], team_id: str, head: dict[str, Any],
                  neutral: dict[str, Any], names: dict[str, str], before: dict[str, float],
                  after: dict[str, float], shown: dict[str, int], covered: set[str]) -> list[dict[str, Any]]:
    """One row for the biggest change shown: the players who pass him (or whom he passes) in this coach's plan."""
    if not names:
        return []
    pid = min(names, key=lambda key: (-abs(shown[key]), shown[key], names[key]))
    if abs(shown[pid]) < NOTICEABLE or pid in covered:
        return []
    roles = coach_view_roles(active, save, team_id, {**head, "team_id": team_id, "slot": "head_coach"}, neutral)
    down = shown[pid] < 0
    way = 1 if down else -1
    was = lambda key: int(round(before.get(key, 0)))
    now = lambda key: int(round(after.get(key, 0)))
    # Others who end up across him: behind (or level) before, ahead in his plan and his roles.
    passed = [other for other in names if other != pid and other not in covered
              and (was(other) - was(pid)) * way <= 0 and (now(other) - now(pid)) * way > 0
              and (roles.get(other, 0) - roles.get(pid, 0)) * way > 0]
    if not passed:
        return []
    passed.sort(key=lambda key: (-way * shown[key], -way * now(key), names[key]))
    return [{"habit": None, "player": {"id": pid, "name": names[pid], "minutes": shown[pid]},
             "others": [{"id": key, "name": names[key]} for key in passed[:2]]}]


def free_players(save: dict[str, Any], team_id: str, roster_ids: list[str]) -> list[str]:
    """The players the coach may set: in the GM's minutes, above zero and not locked."""
    override = (save.get("rotation_overrides") or {}).get(team_id) or {}
    locked = set((save.get("rotation_locked_player_ids") or {}).get(team_id, list(override)))
    return [pid for pid in roster_ids if pid not in locked and float(override.get(pid, 0) or 0) > 0]


def hand_over_minutes(active: dict[str, Any], save: dict[str, Any], team_id: str) -> tuple[dict[str, int], str]:
    """The GM's minutes with the free players' share moved the coach's way. ({}, reason) when there is nothing to do.

    Minutes only move from free players he would play less to free players he would play more, the same amount each
    way, so the total holds and nobody ends beyond the coach's own number."""
    from . import save as S
    from .minutes_rule import rule_for

    if rule_for(save, team_id):
        return {}, "The win-now / youth slider is setting your minutes."
    override = (save.get("rotation_overrides") or {}).get(team_id) or {}
    if not override:
        return {}, "He is already setting your minutes."
    roster = [p["id"] for p in active.get("players", []) if p.get("team_id") == team_id]
    free = free_players(save, team_id, roster)
    if not free:
        return {}, "Every player is locked or at zero."
    before = {pid: int(round(float(override.get(pid, 0) or 0))) for pid in roster}
    coach = S.rotation_plans(active, save, team_id)[0]
    gaps = {pid: int(round(coach.get(pid, 0.0))) - before[pid] for pid in free}
    more = {pid: gap for pid, gap in gaps.items() if gap > 0}
    less = {pid: -gap for pid, gap in gaps.items() if gap < 0}
    move = min(sum(more.values()), sum(less.values()))
    if not move:
        return {}, "His changes would need minutes from a locked or zeroed player."
    after = dict(before)
    for side, sign in ((more, 1), (less, -1)):
        total = sum(side.values())
        shares = {pid: move * gap // total for pid, gap in side.items()}
        left = move - sum(shares.values())
        for pid in sorted(side, key=lambda key: (-(move * side[key] % total), key))[:left]:
            shares[pid] += 1
        for pid, share in shares.items():
            after[pid] += sign * share
    return after, ""


def hand_over(active: dict[str, Any], save: dict[str, Any], team_id: str) -> str:
    """Write the coach's split into the free players' saved minutes. Locks, zeroes, plans and the five stay. Returns
    why nothing was done, or an empty string."""
    from . import save as S

    after, reason = hand_over_minutes(active, save, team_id)
    if reason:
        return reason
    overrides = save["rotation_overrides"]
    before = dict(overrides[team_id])
    locks = list((save.get("rotation_locked_player_ids") or {}).get(team_id, list(before)))
    overrides[team_id] = dict(after)
    tonight = S.team_rotation_projection(active, save, team_id, integer=True)
    if int(round(sum(tonight.values()))) != 240:
        overrides[team_id] = before
        return "There are not enough healthy players to fill 240 minutes that way."
    save.setdefault("rotation_locked_player_ids", {})[team_id] = locks
    save.setdefault("coach_handover", {})[team_id] = {"before": before, "after": dict(after)}
    return ""


def can_undo(save: dict[str, Any], team_id: str) -> bool:
    """True while the GM's minutes are exactly what the last hand-over wrote."""
    record = (save.get("coach_handover") or {}).get(team_id)
    return bool(record) and (save.get("rotation_overrides") or {}).get(team_id) == record["after"]


def undo(save: dict[str, Any], team_id: str) -> str:
    if not can_undo(save, team_id):
        return "Your minutes have changed since, so there is nothing to undo."
    save["rotation_overrides"][team_id] = save["coach_handover"].pop(team_id)["before"]
    return ""
