"""The computer coaches' starting fives and sixth men (BENCH-SCORING, docs/agents/tasks/bench-scoring.md).

Computer teams used to start whoever had the most planned minutes each night, so a heavy-minutes sixth man could not
exist (real 2025-26: nine players averaged 26+ minutes mostly off the bench; the game had none). Now each computer coach
picks a five on his healthy minutes plan and keeps it for the season; some keep a scorer back to lead the second unit.
Minutes plans are untouched: only who starts changes. An injured starter's fill-in is for that night only.

The pick is kept in save["starting_lineups"] with source "coach", so team pages show the five the games use. Human
teams are never touched.
"""
from __future__ import annotations

import zlib
from typing import Any

# Share of computer coaches who hold a scorer back when they have a fitting one (set against the real figures in
# docs/agents/tasks/bench-scoring.md with season runs).
SIXTH_MAN_SHARE = 0.6
# Never a star (see pick_five), and the sixth man is at most this many overall points better than whoever starts in his
# place.
SIXTH_MAN_OVERALL_MARGIN = 6.0
# A sixth man leads the bench: his healthy plan is at least this many minutes.
SIXTH_MAN_MINUTES = 23.0
# Nobody starts just to fill a position: starters plan at least this many minutes, while enough such players exist.
STARTER_MINUTES = 18.0
# A starter who has fallen out of this many biggest healthy plans has lost his job; the coach picks again.
STARTER_PLAN_RANK = 9


def is_computer_team(save: dict[str, Any], team_id: str) -> bool:
    """A team the computer coaches. A save with no GM at all (new-career previews) has no computer teams."""
    from .save import human_controlled_team_ids
    meta = save.get("meta") or {}
    return bool(meta.get("user_team_id")) and str(team_id) not in human_controlled_team_ids(save) \
        and not (save.get("minutes_rules") or {}).get(team_id)


def uses_sixth_man(save: dict[str, Any], team_id: str) -> bool:
    """Whether this season's coach likes a scorer off the bench: fixed for the save, season and team (no game RNG)."""
    meta = save.get("meta") or {}
    key = f"{meta.get('seed')}:{meta.get('season')}:{team_id}"
    return zlib.crc32(key.encode()) % 1000 < SIXTH_MAN_SHARE * 1000


def healthy_plan(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, float]:
    """The coach's minutes plan with everyone available."""
    from .save import team_rotation_projection
    return team_rotation_projection(canonical, {**save, "health_states": []}, team_id, integer=False)


def pick_five(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
              plan: dict[str, float]) -> tuple[dict[str, str], str | None]:
    """The season's five and the sixth man (None when this coach does not keep one).

    The five fits the positions, but the stars always start: the three biggest plans, the three best rotation players,
    and anyone who plays more than a starter while being clearly better. A coach who likes a sixth man then takes the
    best shot creator among the other regulars and starts someone else."""
    from .save import auto_starting_five, player_attribute_summary
    by_minutes = sorted(plan, key=lambda pid: (-plan[pid], pid))
    attrs = {pid: player_attribute_summary(canonical, pid) for pid in by_minutes}
    regulars = [pid for pid in by_minutes if plan[pid] >= SIXTH_MAN_MINUTES]
    stars = set(by_minutes[:3]) | set(sorted(regulars, key=lambda pid: (-attrs[pid]["overall"], pid))[:3])
    stars = set(sorted(stars, key=lambda pid: (-(plan[pid] + attrs[pid]["overall"]), pid))[:5])

    deep = {pid for pid in by_minutes if plan[pid] < STARTER_MINUTES}
    if len(by_minutes) - len(deep) < 7:
        deep = set(by_minutes[7:])

    def five_of(must: set[str], without: frozenset[str] | set[str] = frozenset()) -> dict[str, str]:
        return auto_starting_five(canonical, save, team_id, projection=plan, unavailable_ids=deep | set(without),
                                  must_start=must)

    must = set(stars)
    five = five_of(must)
    for _ in range(3):
        if len(five) < 5:
            return five, None
        least_minutes = min(plan.get(pid, 0.0) for pid in five.values())
        least_overall = min(attrs[pid]["overall"] for pid in five.values())
        benched = {pid for pid in regulars if pid not in five.values() and pid not in must
                   and plan[pid] > least_minutes and attrs[pid]["overall"] > least_overall + SIXTH_MAN_OVERALL_MARGIN}
        if not benched or len(must) >= 5:
            break
        must |= set(sorted(benched, key=lambda pid: (-attrs[pid]["overall"], pid))[:5 - len(must)])
        five = five_of(must)
    if len(five) < 5 or not uses_sixth_man(save, team_id):
        return five, None
    for candidate in sorted((pid for pid in regulars if pid not in must), key=lambda pid: (-attrs[pid]["creation"], pid)):
        if candidate not in five.values():
            return five, candidate   # the best creator already comes off the bench
        without = five_of(must, {candidate})
        incoming = [pid for pid in without.values() if pid not in five.values()]
        if len(without) < 5 or len(incoming) != 1 or not (must <= set(without.values())):
            continue
        replacement = attrs[incoming[0]]
        # The swap is only worth it for the better scorer of the two, and never for a clearly better player.
        if (attrs[candidate]["creation"] > replacement["creation"]
                and attrs[candidate]["overall"] - replacement["overall"] <= SIXTH_MAN_OVERALL_MARGIN):
            return without, candidate
    return five, None


def coach_lineup(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                 roster: set[str] | None = None) -> dict[str, Any]:
    """The computer team's stored pick, made or remade when it no longer stands: a new season, a starter or the sixth
    man gone, an arrival who plans for starter minutes, or (checked monthly) a starter who has lost his place."""
    if roster is None:
        roster = {p["id"] for p in canonical.get("players", []) if p.get("team_id") == team_id}
    season = str((save.get("meta") or {}).get("season") or "")
    month = str((save.get("state") or {}).get("current_date") or "")[:7]
    entry = (save.get("starting_lineups") or {}).get(team_id) or {}
    plan = None
    if entry.get("source") == "coach" and entry.get("season") == season:
        five = set(entry["slots"].values())
        named = five | ({entry["sixth"]} if entry.get("sixth") else set())
        known = set(entry.get("roster") or ())
        if len(five) == 5 and named <= roster:
            if entry.get("month") == month and roster == known:
                return entry
            plan = healthy_plan(canonical, save, team_id)
            lightest = min(plan.get(pid, 0.0) for pid in five)
            keeps_place = set(sorted(plan, key=lambda pid: (-plan[pid], pid))[:STARTER_PLAN_RANK])
            if five <= keeps_place and not any(plan.get(pid, 0.0) > max(lightest, SIXTH_MAN_MINUTES) for pid in roster - known):
                entry = {**entry, "month": month, "roster": sorted(roster)}
                save["starting_lineups"][team_id] = entry
                return entry
    slots, sixth = pick_five(canonical, save, team_id, plan or healthy_plan(canonical, save, team_id))
    entry = {"slots": slots, "source": "coach", "season": season, "month": month, "roster": sorted(roster), "sixth": sixth}
    save.setdefault("starting_lineups", {})[team_id] = entry
    return entry


def tonight_five(canonical: dict[str, Any], save: dict[str, Any], team_id: str, entry: dict[str, Any],
                 unavailable_ids: set[str]) -> dict[str, str]:
    """The stored five with tonight's fill-ins (nothing is saved). With a starter out the five is solved again as a
    whole (save.tonight_starting_five): his place goes to a reserve the coach plays tonight who fits, the healthy
    starters may change slots, and the sixth man stays on the bench unless nobody else fits. It used to be the reserve
    with the most minutes, dropped into the open slot whatever his position (a centre at point guard)."""
    from .save import team_rotation_projection, tonight_starting_five
    if all(pid not in unavailable_ids for pid in entry["slots"].values()) and len(entry["slots"]) == 5:
        return dict(sorted(entry["slots"].items()))
    plan = team_rotation_projection(canonical, save, team_id, integer=False)
    sixth = {entry["sixth"]} if entry.get("sixth") else set()
    return dict(sorted(tonight_starting_five(canonical, team_id, entry["slots"], unavailable_ids, plan,
                                             held_back=sixth).items()))


def refresh_coach_lineups(canonical: dict[str, Any], save: dict[str, Any]) -> set[str]:
    """Before games: every computer coach has his five, and every team's entry carries tonight's five when someone in
    it is out ("tonight", read by save.saved_starting_lineups), so the games start the five the team pages show.
    Returns the sixth men (kept on the bench when filling in)."""
    from .save import human_controlled_team_ids, starting_lineup_slots, unavailable_player_ids_for_starting_five
    rosters: dict[str, set[str]] = {}
    for player in canonical.get("players", []):
        if player.get("team_id"):
            rosters.setdefault(player["team_id"], set()).add(player["id"])
    lineups = save.setdefault("starting_lineups", {})
    sixth_men: set[str] = set()
    unavailable: set[str] | None = None
    humans = human_controlled_team_ids(save)
    for team in canonical.get("teams", []):
        team_id = team["id"]
        if not is_computer_team(save, team_id):
            if (lineups.get(team_id) or {}).get("source") == "coach":
                lineups.pop(team_id)   # a GM took the team over: back to the GM's own automatic five
            if team_id in humans and rosters.get(team_id) and not (save.get("minutes_rules") or {}).get(team_id):
                # The GM's five (his own or the automatic one) with tonight's fill-ins. A team on the minutes rule
                # already has tonight's five (minutes_rule.refresh_rule_lineups).
                tonight = starting_lineup_slots(canonical, save, team_id, persist=True)
                entry = lineups.get(team_id)
                if isinstance(entry, dict):
                    entry.pop("tonight", None)
                    if tonight and tonight != entry.get("slots"):
                        entry["tonight"] = tonight
            continue
        if rosters.get(team_id):
            entry = coach_lineup(canonical, save, team_id, rosters[team_id])
            if entry.get("sixth"):
                sixth_men.add(entry["sixth"])
            entry.pop("tonight", None)
            if unavailable is None:
                unavailable = unavailable_player_ids_for_starting_five(save)
            if any(pid in unavailable for pid in entry["slots"].values()):
                entry["tonight"] = tonight_five(canonical, save, team_id, entry, unavailable)
    return sixth_men
