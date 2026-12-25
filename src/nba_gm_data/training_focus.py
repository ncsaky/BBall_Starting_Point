"""Your development lead takes on a project (PASS87): a young player and one broad thing to work on.

A focus moves a month's growth around. The monthly growth is computed exactly as without a focus, then a share of the
expected growth in the other traits is moved into the focused ones. Nothing random is drawn here, so players without a
focus, and every computer team, get the numbers they would get anyway.

Shooting, playmaking and defense are sized so that the expected change in overall is zero. A body focus is not: overall
hardly counts the body while the games do, so it costs the other skills real growth and a little overall. It also
builds strength. The ordinary routing only grows strength along with rim protection, so a body-focused player gets
``STRENGTH_KEY``: grade points of strength itself.
"""
from __future__ import annotations

from typing import Any, Mapping

from .ratings_model import STRENGTH_FOCUS_KEY as STRENGTH_KEY

FOCUSES: dict[str, tuple[str, ...]] = {
    "shooting": ("shooting_range", "release_speed", "shot_versatility"),
    "playmaking": ("passing_reads", "handle_pressure"),
    "defense": ("defensive_effort", "screen_navigation", "rim_deterrence"),
    "body": ("foot_speed_lateral_agility", "stamina_cardio"),
}
# Rim protection is a big's work: a guard or wing working on defense must not turn into a shot blocker.
BIGS_ONLY = {"rim_deterrence"}
MAX_AGE = 24
# The share of the other traits' expected growth that moves into each focus. A focus with fewer traits takes a
# smaller share, so each is about as visible after a season (measured: docs/agents/tasks/pass87-development-focus.md).
MOVED_SHARE = {"shooting": 0.4, "playmaking": 0.3, "defense": 0.34, "body": 0.14}
# A body focus takes more from the defense traits (the body traits feed some defense back), and adds this many trait
# points to each body trait for each point of growth expected in the others.
BODY_DEFENSE_SHARE = 0.4
BODY_GAIN = 0.091
# Strength grows at this many times the slower of acceleration and conditioning per point of a body trait; over a
# season it is about as much as speed and less than conditioning (measured in the task file).
STRENGTH_PACE = 1.38
# The development lead's average rating needed for a second and a third project.
SECOND_PROJECT, THIRD_PROJECT = 63.0, 71.0


class TrainingFocusError(ValueError):
    pass


def lead_rating(lead: Mapping[str, Any]) -> float:
    traits = lead.get("skill_traits") or {}
    keys = ("skill_development", "prospect_patience", "feedback_clarity")
    return sum(float(traits.get(key, 60.0)) for key in keys) / len(keys)


def slots(lead: Mapping[str, Any] | None) -> int:
    """How many projects this lead can run at once. An empty or interim seat runs none."""
    from .staff import is_interim_staff

    if not lead or is_interim_staff(dict(lead)):
        return 0
    rating = lead_rating(lead)
    return 3 if rating >= THIRD_PROJECT else 2 if rating >= SECOND_PROJECT else 1


def team_lead(save: Mapping[str, Any], team_id: str) -> dict[str, Any] | None:
    return next((row for row in save.get("staff_slots", [])
                 if row.get("team_id") == team_id and row.get("slot") == "development_lead"), None)


def half_season(day: str) -> str:
    """July to December and January to June of one season."""
    year, month = int(day[:4]), int(day[5:7])
    return f"{year}-fall" if month >= 7 else f"{year - 1}-spring"


def eligible(player: Mapping[str, Any]) -> bool:
    age = player.get("age")
    return age is not None and float(age) <= MAX_AGE


def position_group(player: Mapping[str, Any]) -> str:
    position = str(player.get("position") or "").upper()
    if position.startswith(("C", "PF", "FC")):
        return "big"
    return "guard" if "G" in position else "wing"


def focus_traits(focus: str, player: Mapping[str, Any]) -> tuple[str, ...]:
    """The traits this focus works on for this player."""
    big = position_group(player) == "big"
    return tuple(trait for trait in FOCUSES[focus] if big or trait not in BIGS_ONLY)


def active_projects(save: Mapping[str, Any], players: Mapping[str, Mapping[str, Any]], team_id: str) -> list[str]:
    """This team's running projects, oldest first, as many as its lead can handle now."""
    rows = [(row["set_on"], pid) for pid, row in (save.get("training_focus") or {}).items()
            if row.get("team_id") == team_id and row.get("focus") in FOCUSES
            and (players.get(pid) or {}).get("team_id") == team_id and eligible(players[pid])]
    return [pid for _, pid in sorted(rows)][:slots(team_lead(save, team_id))]


def set_focus(save: dict[str, Any], players: Mapping[str, Mapping[str, Any]], team_id: str, player_id: str,
              focus: str | None) -> dict[str, Any]:
    """Start, change or (focus None) end a project. One change a player each half season."""
    from .save import human_controlled_team_ids

    player = players.get(player_id)
    if team_id not in human_controlled_team_ids(save) or not player or player.get("team_id") != team_id:
        raise TrainingFocusError("That player is not on your team.")
    if focus is not None and focus not in FOCUSES:
        raise TrainingFocusError("Pick shooting, playmaking, defense or body.")
    if not eligible(player):
        raise TrainingFocusError(f"Projects are for players {MAX_AGE} or younger.")
    day = str((save.get("state") or {}).get("current_date") or "")[:10]
    records = save.get("training_focus") or {}
    old = records.get(player_id) or {}
    mine = old.get("team_id") == team_id
    if (old.get("focus") if mine else None) == focus:
        return old
    if mine and old.get("half") == half_season(day):
        raise TrainingFocusError(f"{player.get('name')}'s focus already changed this half season.")
    running = active_projects(save, players, team_id)
    room = slots(team_lead(save, team_id))
    if focus is not None and player_id not in running and len(running) >= room:
        raise TrainingFocusError("Your development lead has no room for another project." if room
                                 else "You need a development lead to take on a project.")
    save.setdefault("training_focus", {})[player_id] = row = {
        "team_id": team_id, "focus": focus, "set_on": day, "half": half_season(day)}
    return row


def monthly_projects(save: Mapping[str, Any], players: Mapping[str, Mapping[str, Any]]) -> dict[str, str]:
    """player id -> focus for every project running now (human teams only)."""
    from .save import human_controlled_team_ids

    records = save.get("training_focus") or {}
    if not records:
        return {}
    return {pid: records[pid]["focus"] for team_id in human_controlled_team_ids(dict(save))
            for pid in active_projects(save, players, team_id)}


def overall_weights(canonical: Mapping[str, Any], player: Mapping[str, Any]) -> dict[str, float]:
    """What one more point of each trait does to this player's overall."""
    from .health import DEVELOPMENT_TRAITS
    from .impact_value import player_impact
    from .ratings_model import MODEL_KEY, derived_traits_for, route_trait_deltas, _player_base_inputs

    pid = player["id"]
    model = canonical[MODEL_KEY]
    base = _player_base_inputs(model, pid)
    current = (model.get("input_deltas") or {}).get(pid) or {}

    def overall(extra: Mapping[str, float]) -> float:
        moved = dict(current)
        for key, value in extra.items():
            moved[key] = moved.get(key, 0.0) + value
        view = {**canonical, MODEL_KEY: {**model, "input_deltas": {**model.get("input_deltas", {}), pid: moved}}}
        return player_impact(view, player, traits=derived_traits_for(view[MODEL_KEY], pid))["overall"]

    now = overall({})
    # A step of several points: the ratings are rounded, so one point alone can read as no change at all.
    step = 4.0
    return {trait: (overall(route_trait_deltas(base, {trait: step})) - now) / step for trait in DEVELOPMENT_TRAITS}


def strength_per_point(base_inputs: Mapping[str, Any]) -> float:
    """Grade points of strength for each trait point a body focus adds: a share of what that point does for
    acceleration or conditioning, whichever is slower."""
    from .ratings_model import route_trait_deltas

    routed = route_trait_deltas(base_inputs, {trait: 1.0 for trait in FOCUSES["body"]})
    paces = [routed[key] for key in ("P05", "P11") if routed.get(key, 0.0) > 0]
    return STRENGTH_PACE * min(paces) if paces else 0.0


def shift(chosen: tuple[str, ...], expected: Mapping[str, float], weights: Mapping[str, float],
          strength_rate: float = 0.0, body: bool = False, share: float = 0.4) -> dict[str, float]:
    """The month's move: trait points (and strength grade points) to add. Worth nothing in overall altogether, except
    for a body focus, whose gain is set by BODY_GAIN and which gives up more overall than it gets."""
    weight = {key: max(0.0, value) for key, value in weights.items()}
    # A body focus builds strength, which otherwise rides on rim protection: leave that trait's growth where it is.
    kept = {"rim_deterrence"} if body else set()
    taken = {trait: (BODY_DEFENSE_SHARE if body and trait in FOCUSES["defense"] else share) * max(0.0, value)
             for trait, value in expected.items()
             if trait not in chosen and trait not in kept and weight.get(trait, 0.0) > 0}
    if body:
        points = BODY_GAIN * sum(max(0.0, value) for trait, value in expected.items() if trait not in chosen)
        if points <= 0:
            return {}
        out = {trait: -value for trait, value in taken.items()}
        out.update({trait: points for trait in chosen})
        out[STRENGTH_KEY] = points * strength_rate
        return out
    pool = sum(weight[trait] * value for trait, value in taken.items())
    worth = sum(weight.get(trait, 0.0) for trait in chosen)
    if pool <= 0 or worth <= 0:
        return {}
    points = pool / worth
    # Never more points into each focused trait than the growth taken out of the rest would make one for one.
    most = sum(taken.values()) / len(chosen)
    scale = min(1.0, most / points)
    points = min(points, most)
    out = {trait: -value * scale for trait, value in taken.items()}
    out.update({trait: points for trait in chosen})
    return out


LABELS = {"shooting": "Shooting", "playmaking": "Playmaking", "defense": "Defense", "body": "Body"}
# What a focus gives up, in plain words (no numbers, no promised outcome): the chooser says it once for all four, and
# the body's own extra price on its line.
COST = "Other skills grow more slowly."
EXTRA_COSTS = {"body": "Overall may slip a little."}
# The inputs on his card (page 2) that each focus is about.
CARD_INPUTS = {
    "shooting": tuple(f"S{n:02d}" for n in range(1, 10)),
    "playmaking": ("S16", "S17", "S20", *(f"F{n:02d}.{kind}" for n in range(1, 10)
                                         for kind in ("recognition", "execution"))),
    "defense": tuple(f"S{n:02d}" for n in range(33, 47)),
    "body": ("P05", "P06", "P07", "P10", "P11"),
}
PEER_AGE_GAP = 2


def standings(active: Mapping[str, Any], player_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Where each player stands at the four, against others at his position and about his age, on the current ratings
    on his card: {"better_than": {focus: percent}, "pick": the focus where he trails most, "group": "wings"}. The pick
    is the lead's own view and may be ignored."""
    from .player_profile import extract
    from .ratings_model import effective_inputs

    players = {row["id"]: row for row in active.get("players", []) if row.get("age") is not None}
    levels: dict[str, dict[str, float] | None] = {}

    def level(pid: str) -> dict[str, float] | None:
        if pid not in levels:
            inputs = effective_inputs(active, pid)
            row = {}
            for focus, keys in CARD_INPUTS.items():
                values = [float(extract(key, inputs[key])["value"]) for key in keys if inputs and key in inputs]
                if values:
                    row[focus] = sum(values) / len(values)
            levels[pid] = row if len(row) == len(CARD_INPUTS) else None
        return levels[pid]

    out = {}
    for pid in player_ids:
        player, mine = players.get(pid), level(pid)
        if not player or mine is None:
            continue
        group = position_group(player)
        peers = [level(other) for other, row in players.items()
                 if other != pid and position_group(row) == group
                 and abs(float(row["age"]) - float(player["age"])) <= PEER_AGE_GAP]
        peers = [row for row in peers if row]
        if not peers:
            continue
        better = {focus: int(100 * sum(row[focus] < mine[focus] for row in peers) / len(peers)) for focus in CARD_INPUTS}
        out[pid] = {"better_than": better, "pick": min(CARD_INPUTS, key=better.get), "group": f"{group}s"}
    return out


def next_half_opens(day: str) -> str:
    """When a focus set on this day can change again."""
    year, month = int(day[:4]), int(day[5:7])
    return f"January {year + 1}" if month >= 7 else f"July {year}"


def _record(save: Mapping[str, Any], team_id: str, player_id: str) -> dict[str, Any]:
    row = (save.get("training_focus") or {}).get(player_id) or {}
    return row if row.get("team_id") == team_id else {}


def _locked_until(save: Mapping[str, Any], team_id: str, player_id: str) -> str | None:
    row = _record(save, team_id, player_id)
    day = str((save.get("state") or {}).get("current_date") or "")[:10]
    return next_half_opens(day) if row and row.get("half") == half_season(day) else None


def _options() -> list[dict[str, str]]:
    return [{"key": key, "label": LABELS[key], "extra_cost": EXTRA_COSTS.get(key, "")} for key in FOCUSES]


def _person(active: Mapping[str, Any], player: Mapping[str, Any], stands: Mapping[str, Any]) -> dict[str, Any]:
    """Who he is in the chooser: age, position, the overall on his card, and where he stands at the four."""
    from .save import player_display_attribute_summary

    pid = player["id"]
    return {"player_id": pid, "name": player.get("name"), "age": player.get("display_age", player.get("age")),
            "position": player.get("position"),
            "overall": player_display_attribute_summary(active, pid).get("overall"),
            "pick": None, "better_than": {}, "group": "", **stands.get(pid, {})}


def card(active: Mapping[str, Any], save: Mapping[str, Any], team_id: str) -> dict[str, Any]:
    """The Projects table on your development lead's card: the slots, who is in them and who could be."""
    players = {row["id"]: row for row in active.get("players", [])}
    lead = team_lead(save, team_id)
    running = active_projects(save, players, team_id)
    young = sorted((row for row in players.values() if row.get("team_id") == team_id and eligible(row)),
                   key=lambda row: (-float(row.get("minutes_projection") or 0), row["id"]))
    stands = standings(active, [row["id"] for row in young])
    paused = [pid for pid, row in (save.get("training_focus") or {}).items()
              if row.get("team_id") == team_id and row.get("focus") in FOCUSES and pid not in running
              and (players.get(pid) or {}).get("team_id") == team_id and eligible(players[pid])]

    def person(pid: str) -> dict[str, Any]:
        row = players[pid]
        return {**_person(active, row, stands), "locked_until": _locked_until(save, team_id, pid)}

    rows = [{**person(pid), "focus": save["training_focus"][pid]["focus"], "since": save["training_focus"][pid]["set_on"],
             "paused": pid in paused} for pid in [*running, *paused]]
    taken = {*running, *paused}
    return {"slots": slots(lead), "rows": rows, "focuses": _options(), "cost": COST,
            "candidates": [person(row["id"]) for row in young if row["id"] not in taken],
            "lock_note": next_half_opens(str((save.get("state") or {}).get("current_date") or "")[:10])}


def player_line(active: Mapping[str, Any], save: Mapping[str, Any], team_id: str, player_id: str) -> dict[str, Any] | None:
    """The one line on a young player's card, or None when there is nothing to say or start."""
    players = {row["id"]: row for row in active.get("players", [])}
    player = players.get(player_id)
    lead = team_lead(save, team_id)
    if not player or player.get("team_id") != team_id or not eligible(player) or not slots(lead):
        return None
    running = active_projects(save, players, team_id)
    focus = _record(save, team_id, player_id).get("focus") if player_id in running else None
    locked = _locked_until(save, team_id, player_id)
    can_start = not focus and not locked and len(running) < slots(lead)
    if not focus and not can_start:
        return None
    return {**_person(active, player, standings(active, [player_id])), "lead_name": lead.get("name"), "focus": focus,
            "locked_until": locked, "can_start": can_start, "focuses": _options(), "cost": COST, "lock_note": next_half_opens(str((save.get("state") or {}).get("current_date") or "")[:10])}
