"""The GM's minutes rule: one 0-100 setting from "win now" to "youth" (user, 2026-12-07).

While a rule is on, it replaces the minutes and the starting five of the user's team. The GM's own minutes stay stored
untouched underneath, so switching the rule off brings them back.

- Win now (0): the best five by today's overall start, and the bench follows by overall.
- Youth (100): every prospect plays ahead of every veteran, ordered by how good the player pages say they will be over
  the next five seasons.
- In between, the two blend: a little youth near the win-now end, mostly youth near the other.
"""

from __future__ import annotations

from itertools import permutations
from typing import Any

PROSPECT_MAX_AGE = 24
# Enough, at the youth end, to put any prospect ahead of any veteran. It grows with the cube of the setting, so the
# middle of the slider only leans towards youth.
PROSPECT_LIFT = 60.0
# At the youth end veterans keep only this much less of their minutes; the prospects take the rest, up to a full
# night each. It also grows with the cube of the setting.
VETERAN_FADE = 0.85
PROSPECT_CEILING = 36
SHORTEST_STINT = 6
FORECAST_YEARS = 5
# Everyone is forecast at the same minutes: the rule must not feed on the minutes it hands out.
FORECAST_MINUTES = 24.0
# Minutes down the ranking at each end of the slider (each adds up to 240).
WIN_NOW_MINUTES = (36, 35, 34, 32, 31, 20, 18, 16, 12, 6)
YOUTH_MINUTES = (32, 31, 30, 29, 28, 22, 20, 18, 16, 14)

_FORECASTS: dict[tuple, float] = {}
_FORECASTS_LIMIT = 4000
_FIVES: dict[tuple, dict[str, str]] = {}


def rule_for(save: dict[str, Any], team_id: str | None) -> dict[str, Any] | None:
    rule = (save.get("minutes_rules") or {}).get(team_id) if team_id else None
    return rule if isinstance(rule, dict) else None


def clean_youth(value: Any) -> int:
    return int(max(0, min(100, round(float(value)))))


def long_run_overall(canonical: dict[str, Any], player: dict[str, Any], now: float) -> float:
    """The average of the player page's projected overall over the next five seasons."""
    from .development_outlook import expected_display_path
    from .save import player_attribute_summary

    month = str((canonical.get("meta") or {}).get("current_date") or "")[:7]
    key = (player.get("id"), month, player.get("display_age", player.get("age")), round(now, 1),
           tuple(sorted((str(k), str(v)) for k, v in player_attribute_summary(canonical, player.get("id")).items())))
    if key not in _FORECASTS:
        path = expected_display_path(canonical, {**player, "minutes_projection": FORECAST_MINUTES}, FORECAST_YEARS)
        if len(_FORECASTS) >= _FORECASTS_LIMIT:
            _FORECASTS.clear()
        _FORECASTS[key] = sum(path) / len(path) if path else now
    return _FORECASTS[key]


def is_prospect(player: dict[str, Any]) -> bool:
    return float(player.get("display_age", player.get("age")) or 27) <= PROSPECT_MAX_AGE


def ranking(canonical: dict[str, Any], players: list[dict[str, Any]], youth: int) -> list[tuple[float, float, str, dict[str, Any]]]:
    """(score, overall today, name, player), best first."""
    from .save import player_display_attribute_summary

    share = clean_youth(youth) / 100.0
    rows = []
    for player in players:
        now = float(player_display_attribute_summary(canonical, player["id"]).get("overall") or 50.0)
        score = now
        if share:
            score = (1.0 - share) * now + share * long_run_overall(canonical, player, now)
            if is_prospect(player):
                score += PROSPECT_LIFT * share ** 3
        rows.append((score, now, str(player.get("name") or ""), player))
    return sorted(rows, key=lambda row: (row[0], row[1], row[2]), reverse=True)


def _best_five(canonical: dict[str, Any], rows: list[tuple]) -> dict[str, str]:
    """The five who start: the highest-ranked players who make a sensible lineup."""
    from .save import (STARTING_FIVE_SLOT_FITS, player_attribute_summary, player_height_inches,
                       player_position_tokens, put_playmaker_at_point, starting_slot_hard_violation)

    candidates = rows[:9]
    slots = ["1", "2", "3", "4", "5"][: min(5, len(candidates))]
    # Trying every order of nine takes a while and a sim asks the same question many times a day.
    key = (str((canonical.get("meta") or {}).get("current_date") or "")[:7],
           tuple((row[3]["id"], row[0], row[3].get("position")) for row in candidates))
    if key in _FIVES:
        return dict(_FIVES[key])

    def value(slot: str, row: tuple) -> float:
        player = row[3]
        tokens = player_position_tokens(player)
        if starting_slot_hard_violation(slot, player_height_inches(player), tokens):
            return -10_000.0
        fit = max(STARTING_FIVE_SLOT_FITS.get(slot, {}).get(token, 0.0) for token in tokens)
        if "G" in tokens and slot in {"1", "2"} or "F" in tokens and slot in {"3", "4"}:
            fit = max(fit, 8.0)
        return row[0] * 2.0 + fit

    values = [[value(slot, row) for row in candidates] for slot in slots]
    best = max(permutations(range(len(candidates)), len(slots)),
               key=lambda order: sum(values[index][chosen] for index, chosen in enumerate(order)), default=())
    chosen = [(row[0], 0.0, row[2], row[3], player_attribute_summary(canonical, row[3]["id"]))
              for row in (candidates[index] for index in best)]
    chosen = put_playmaker_at_point(slots, chosen)
    if len(_FIVES) >= 500:
        _FIVES.clear()
    _FIVES[key] = {slot: row[3]["id"] for slot, row in zip(slots, chosen)}
    return dict(_FIVES[key])


def _available(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
               roster: list[dict[str, Any]] | None = None,
               health_by_player: dict[Any, Any] | None = None) -> tuple[list, list]:
    from .save import player_unavailable_for_rotation

    if roster is None:
        roster = [player for player in canonical.get("players", []) if player.get("team_id") == team_id]
    if health_by_player is None:
        health_by_player = {state.get("player_id"): state for state in save.get("health_states", [])}
    return roster, [player for player in roster
                    if not player_unavailable_for_rotation(health_by_player.get(player["id"]))]


def lasting_health(save: dict[str, Any]) -> dict[Any, Any]:
    """Health states that keep a player out for good (contract only): the rule's view of the team at full strength."""
    from .contract_only import is_contract_only
    return {state.get("player_id"): state for state in save.get("health_states", []) if is_contract_only(state.get("player_id"))}


def rule_starting_five(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                       health_by_player: dict[Any, Any] | None = None) -> dict[str, str]:
    rule = rule_for(save, team_id) or {}
    _, available = _available(canonical, save, team_id, health_by_player=health_by_player)
    return _best_five(canonical, ranking(canonical, available, rule.get("youth", 0)))


def _template(youth: int, count: int) -> list[int]:
    """Whole minutes down the ranking for `count` available players, adding up to 240 (48 a player at most)."""
    share = clean_youth(youth) / 100.0
    raw = [(1.0 - share) * a + share * b for a, b in zip(WIN_NOW_MINUTES, YOUTH_MINUTES)][:count]
    if not raw:
        return []
    target = min(240, 48 * len(raw))
    scale = target / sum(raw)
    exact = [min(48.0, value * scale) for value in raw]
    minutes = [int(value) for value in exact]
    order = sorted(range(len(raw)), key=lambda index: (minutes[index] - exact[index], index))
    cursor = 0
    while sum(minutes) < target:
        index = order[cursor % len(order)]
        if minutes[index] < 48:
            minutes[index] += 1
        cursor += 1
    return minutes


def rule_minutes(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                 roster: list[dict[str, Any]] | None = None,
                 health_by_player: dict[Any, Any] | None = None) -> dict[str, int]:
    """Whole minutes for the whole roster under the team's rule: 0 for anyone out, 240 in all."""
    rule = rule_for(save, team_id) or {}
    youth = rule.get("youth", 0)
    roster, available = _available(canonical, save, team_id, roster, health_by_player)
    rows = ranking(canonical, available, youth)
    five = set(_best_five(canonical, rows).values())
    order = [row for row in rows if row[3]["id"] in five] + [row for row in rows if row[3]["id"] not in five]
    minutes = {player["id"]: 0 for player in roster}
    for row, share in zip(order, _template(youth, len(order))):
        minutes[row[3]["id"]] = share
    _fade_veterans(minutes, [row[3] for row in order], youth)
    return _with_pins(minutes, rule.get("pins") or {}, {row[3]["id"] for row in rows})


def _with_pins(minutes: dict[str, int], pins: dict[str, Any], available: set[str]) -> dict[str, int]:
    """PASS2-1213: Auto minutes stays editable. A player the GM pinned keeps his number; the rule's other players share
    the rest in proportion to the rule's own minutes (rotation_plans.share_minutes, 48 at most). A pinned player who
    is out is left to the rule. Numbers that cannot fit leave the rule's minutes as they are."""
    mine = {pid: float(value) for pid, value in pins.items() if pid in available and pid in minutes}
    if not mine:
        return minutes
    from .rotation_plans import share_minutes, whole_minutes
    base = {pid: float(value) for pid, value in minutes.items() if pid in available}
    shared, over, short = share_minutes(base, mine)
    if over or short:
        return minutes
    whole = whole_minutes(shared, 240)
    return {pid: (whole[pid] if pid in whole else 0) for pid in minutes}


def _fade_veterans(minutes: dict[str, int], order: list[dict[str, Any]], youth: int) -> None:
    """Towards the youth end, move veterans' minutes to the prospects who have room for them."""
    fade = VETERAN_FADE * (clean_youth(youth) / 100.0) ** 3
    prospects = [player["id"] for player in order if is_prospect(player) and minutes[player["id"]]]
    veterans = [player["id"] for player in order if not is_prospect(player) and minutes[player["id"]]]
    room = sum(max(0, PROSPECT_CEILING - minutes[player_id]) for player_id in prospects)
    freed = 0
    for player_id in reversed(veterans):   # the last in the ranking give way first
        kept = int(round(minutes[player_id] * (1.0 - fade)))
        if kept < SHORTEST_STINT:
            kept = 0
        give = min(minutes[player_id] - kept, room - freed)
        minutes[player_id] -= give
        freed += give
    cursor = 0
    while freed > 0:
        player_id = prospects[cursor % len(prospects)]
        if minutes[player_id] < PROSPECT_CEILING:
            minutes[player_id] += 1
            freed -= 1
        cursor += 1


def refresh_rule_lineups(canonical: dict[str, Any], save: dict[str, Any]) -> None:
    """Before games: a team on a rule starts the rule's five of tonight's healthy players."""
    for team_id, rule in (save.get("minutes_rules") or {}).items():
        if not isinstance(rule, dict):
            continue
        slots = rule_starting_five(canonical, save, team_id)
        if slots:
            save.setdefault("starting_lineups", {})[team_id] = {"slots": slots, "source": "rule"}


def apply_plan(canonical: dict[str, Any], save: dict[str, Any], team_id: str, mode: str, youth: Any = None,
               pins: dict[str, Any] | None = None) -> None:
    """Change how the team's minutes are decided.

    "rule": switch the rule on (or move it), remembering the starting five it replaces.
    "off": switch it off; the GM's own minutes and five come back.
    "reset": forget the GM's minutes and five; the coach decides again.
    """
    rules = dict(save.get("minutes_rules") or {})
    lineups = dict(save.get("starting_lineups") or {})
    old = rules.pop(team_id, None)
    if mode == "rule":
        previous = old.get("previous_lineup") if isinstance(old, dict) else lineups.get(team_id)
        # The players the GM pinned stay pinned when the rule moves, unless new pins are given ({} releases them all).
        kept = (old or {}).get("pins") if isinstance(old, dict) else None
        chosen = kept if pins is None else pins
        rules[team_id] = {"youth": clean_youth(youth), "previous_lineup": previous,
                          **({"pins": {str(pid): int(round(float(value))) for pid, value in chosen.items()}} if chosen else {})}
        save["minutes_rules"] = rules
        slots = rule_starting_five(canonical, save, team_id)
        lineups[team_id] = {"slots": slots, "source": "rule"}
    elif mode == "off":
        if isinstance(old, dict):
            if old.get("previous_lineup"):
                lineups[team_id] = old["previous_lineup"]
            else:
                lineups.pop(team_id, None)
    elif mode == "reset":
        lineups.pop(team_id, None)
        for key in ("rotation_overrides", "rotation_locked_player_ids"):
            values = dict(save.get(key) or {})
            values.pop(team_id, None)
            save[key] = values
    else:
        raise ValueError(f"Unknown minutes plan {mode!r}.")
    save["minutes_rules"] = rules
    save["starting_lineups"] = lineups


def release_rule(canonical: dict[str, Any], save: dict[str, Any], team_id: str) -> None:
    """The GM takes over by hand: the rule goes off and its minutes stay, as the GM's own, until they are changed."""
    if not rule_for(save, team_id):
        return
    # The rule's minutes with everyone available: a player who is out keeps his (UI notes Dec 11).
    minutes = rule_minutes(canonical, save, team_id, health_by_player=lasting_health(save))
    save.setdefault("rotation_overrides", {})[team_id] = minutes
    save.setdefault("rotation_locked_player_ids", {})[team_id] = []
    save["minutes_rules"].pop(team_id, None)
