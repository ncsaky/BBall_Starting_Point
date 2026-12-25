"""The GM's rotation: Healthy, Next game and named plans (PASS2-1213, worker R).

Healthy is the usual rotation with everyone available (the save's own minutes keys: rotation_overrides,
minutes_rules, starting_lineups). Next game is what the team plans for its next game before tip-off: the plan that
applies, the coach's cover for anyone out, tonight's matchup and the eased minutes of a player back from injury. The
numbers come from the same steps the game runs before tip-off (sim.game_player_pool, absence_fill.opponent_adjusted_pool,
sim.matchup_adjusted_player_pool, sim.return_ramped_player_pool), with the team's health as it will stand on that date.
What happens after tip-off (the night's swing, fouls, fatigue, the score) is left to the coach and is not shown.
"""

from __future__ import annotations

from typing import Any

# Parts of a player's next-game minutes, in the order they are said ("yours": what the GM's own numbers for the game
# moved him by).
PARTS = ("usual", "covering", "matchup", "returning", "yours")
FULL_GAME = 48.0
TEAM_MINUTES = 240
# A player counts for choosing a plan when he usually plays at least this much (a fringe absence does not pick one).
RELEVANT_MINUTES = 10.0


# ---- Sharing minutes around the GM's numbers -------------------------------------------------------------------------

def share_minutes(base: dict[str, float], pins: dict[str, float], caps: dict[str, float] | None = None
                  ) -> tuple[dict[str, float], float, float]:
    """The GM's numbers kept, and the rest of 240 shared by everyone else in proportion to `base` (the coach's plan).

    Nobody passes his cap (48, or less: a player eased back from injury keeps at most his eased minutes); whoever
    reaches it stops and the others take the rest. Returns (minutes, over, short): `over` when the GM's numbers add
    up to more than 240, `short` when everyone else is at his cap and minutes are left. home-depth.js nextShare is the
    same rule (keep them in step)."""
    caps = caps or {}
    fixed = {pid: max(0.0, min(FULL_GAME, float(pins[pid]))) for pid in base if pid in pins}
    room = float(TEAM_MINUTES) - sum(fixed.values())
    free = [pid for pid in base if pid not in fixed]
    alloc = {pid: 0.0 for pid in free}
    active = [pid for pid in free if float(base[pid]) > 0 and caps.get(pid, FULL_GAME) > 0]
    while room > 1e-9 and active:
        weight = sum(float(base[pid]) for pid in active)
        give = {pid: room * float(base[pid]) / weight for pid in active}
        capped = [pid for pid in active if alloc[pid] + give[pid] >= min(FULL_GAME, caps.get(pid, FULL_GAME)) - 1e-9]
        if not capped:
            for pid in active:
                alloc[pid] += give[pid]
            room = 0.0
            break
        for pid in capped:
            cap = min(FULL_GAME, caps.get(pid, FULL_GAME))
            room -= cap - alloc[pid]
            alloc[pid] = cap
        active = [pid for pid in active if pid not in capped]
    minutes = {pid: (fixed[pid] if pid in fixed else alloc[pid]) for pid in base}
    return minutes, max(0.0, -room), max(0.0, room)


def whole_minutes(values: dict[str, float], total: int | None = None) -> dict[str, int]:
    """Whole minutes adding up to `total` (the rounded sum by default): largest remainders, ties to the bigger number
    and then the id (home-depth.js wholeMinutes is the same)."""
    import math
    total = int(round(sum(values.values()))) if total is None else int(total)
    floors = {pid: int(math.floor(value + 1e-9)) for pid, value in values.items()}
    left = total - sum(floors.values())
    order = sorted(values, key=lambda pid: (-(values[pid] - floors[pid]), -values[pid], str(pid)))
    for pid in order[:max(0, left)]:
        floors[pid] += 1
    return floors


def pinned_pool(pool: list[dict[str, Any]], pins: dict[str, float]) -> list[dict[str, Any]]:
    """A game's planned minutes with the GM's numbers for that game (rotation_plans next_game): his players keep
    them, the others share the rest (share_minutes); a player eased back from injury takes no more than his eased
    minutes. Numbers that cannot fit (over or short) leave the pool as the coach planned it."""
    ids = [item["player"]["id"] for item in pool]
    mine = {pid: float(minutes) for pid, minutes in (pins or {}).items() if pid in ids}
    if not mine:
        return pool
    base = {item["player"]["id"]: float(item.get("minutes") or 0.0) for item in pool}
    caps = {item["player"]["id"]: float(item.get("minutes") or 0.0) for item in pool
            if float(item.get("return_minutes_factor") or 1.0) < 1.0}
    minutes, over, short = share_minutes(base, mine, caps)
    if over > 1e-6 or short > 1e-6:
        return pool
    return [{**item, "minutes": round(minutes[item["player"]["id"]], 3),
             **({"gm_minutes": True} if item["player"]["id"] in mine else {})} for item in pool]


# ---- Named plans and the next game ------------------------------------------------------------------------------------

def team_store(save: dict[str, Any], team_id: str, create: bool = False) -> dict[str, Any]:
    """save["rotation_plans"][team]: {"plans": [plan], "next_game": entry or None}. Read-only callers get {}."""
    if create:
        store = save.setdefault("rotation_plans", {}).setdefault(team_id, {})
        store.setdefault("plans", [])
        return store
    return ((save.get("rotation_plans") or {}).get(team_id) or {})


def plans_of(save: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    return [plan for plan in team_store(save, team_id).get("plans") or [] if isinstance(plan, dict)]


def played_ids(save: dict[str, Any]) -> set[str]:
    return {str(game_id) for game_id in (save.get("schedule_state") or {}).get("simulated_game_ids") or []}


def is_for_game(entry: dict[str, Any] | None, game_id: Any) -> bool:
    """Whether a stored next-game change belongs to this game. A change made while the opponent was unknown
    (playoff_wait) lists every first game that series could turn out to be."""
    return bool(entry) and (str(entry.get("game_id")) == str(game_id) or str(game_id) in (entry.get("game_ids") or []))


def next_game_entry(save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """The GM's change for one game ({"game_id", "date", "plan", "pins"}), until that game is played or its day has
    passed without it (a playoff game a series never needed): then it is over, and nothing rewrites it into Healthy."""
    entry = team_store(save, team_id).get("next_game")
    if not isinstance(entry, dict) or not entry.get("game_id"):
        return None
    if played_ids(save).intersection([str(entry["game_id"]), *(entry.get("game_ids") or [])]):
        return None
    today = str((save.get("state") or {}).get("current_date") or "")[:10]
    if today and entry.get("date") and str(entry["date"])[:10] < today:
        return None
    return entry


def clean_expired(save: dict[str, Any], team_id: str) -> None:
    store = team_store(save, team_id)
    if store.get("next_game") and not next_game_entry(save, team_id):
        store["next_game"] = None


def _new_id(plans: list[dict[str, Any]]) -> str:
    used = {str(plan.get("id")) for plan in plans}
    number = len(plans) + 1
    while f"plan-{number}" in used:
        number += 1
    return f"plan-{number}"


def plan_minutes_from_game(view: dict[str, Any]) -> dict[str, int]:
    """"Save as plan": the next game's minutes as a plan, as they stand before the game's own steps for its opponent
    (the fill-ins' lean, the coach's matchup nudges) and the ease-in after injury: every later game takes those steps
    again for its own opponent, so the plan must not hold them twice. The GM's own numbers for the game stay.
    Without those numbers (an older view) the eased players are worked back to their full number."""
    pins = {pid: float(value) for pid, value in (view.get("pins") or {}).items()}
    if view.get("planned"):
        base = {pid: float(view["planned"].get(pid, 0.0)) for pid in view["exact"]}
    else:
        base = {pid: (float(value) / float(view["factors"][pid]) if pid in view.get("factors", {}) and pid not in pins else float(value))
                for pid, value in view["exact"].items()}
    shared, over, short = share_minutes(base, pins)
    if over or short:
        shared = base
    return whole_minutes(shared, TEAM_MINUTES)


def default_name(canonical: dict[str, Any], without: list[str]) -> str:
    names = {player["id"]: str(player.get("name") or "") for player in canonical.get("players", [])}
    last = [(names.get(pid) or pid).split(" ", 1)[-1] for pid in without]
    if not last:
        return "Plan"
    return "Without " + (" and ".join(last) if len(last) <= 2 else f"{last[0]}, {last[1]} +{len(last) - 2}")


def create_plan(canonical: dict[str, Any], save: dict[str, Any], team_id: str, without: list[str],
                minutes: dict[str, float], name: str | None = None) -> dict[str, Any]:
    """A named plan for when `without` are out: the minutes it plays (whole, 240 among the others; the absent players
    hold 0). Creating one rests nobody: it is used only when all its absences are real."""
    store = team_store(save, team_id, create=True)
    roster = {player["id"] for player in canonical.get("players", []) if player.get("team_id") == team_id}
    without = [str(pid) for pid in dict.fromkeys(without) if str(pid) in roster]
    if not without:
        raise ValueError("Choose who the plan is for.")
    cleaned = {pid: int(round(float(minutes.get(pid, 0)))) for pid in roster}
    for pid in without:
        cleaned[pid] = 0
    if sum(cleaned.values()) != TEAM_MINUTES or any(value < 0 or value > FULL_GAME for value in cleaned.values()):
        raise ValueError("A plan's minutes add up to 240, 48 at most for a player.")
    plan = {"id": _new_id(store["plans"]), "name": (name or "").strip()[:40] or default_name(canonical, without),
            "without": without, "minutes": cleaned,
            "created": str((save.get("state") or {}).get("current_date") or "")[:10], "order": len(store["plans"])}
    store["plans"].append(plan)
    return plan


def update_plan(save: dict[str, Any], team_id: str, plan_id: str, *, name: str | None = None,
                minutes: dict[str, float] | None = None, remove: bool = False) -> dict[str, Any] | None:
    store = team_store(save, team_id, create=True)
    plan = next((item for item in store["plans"] if item.get("id") == plan_id), None)
    if plan is None:
        raise ValueError("That plan is gone.")
    if remove:
        store["plans"] = [item for item in store["plans"] if item.get("id") != plan_id]
        entry = store.get("next_game")
        if isinstance(entry, dict) and entry.get("plan") == plan_id:
            entry["plan"] = None
        return None
    if name is not None:
        plan["name"] = name.strip()[:40] or plan["name"]
    if minutes is not None:
        cleaned = {pid: int(round(float(minutes.get(pid, 0)))) for pid in plan["minutes"]}
        for pid in plan["without"]:
            cleaned[pid] = 0
        if sum(cleaned.values()) != TEAM_MINUTES or any(value < 0 or value > FULL_GAME for value in cleaned.values()):
            raise ValueError("A plan's minutes add up to 240, 48 at most for a player.")
        plan["minutes"] = cleaned
    return plan


def applicable_plans(save: dict[str, Any], team_id: str, out_ids: set[str], roster_ids: set[str]) -> list[dict[str, Any]]:
    """Plans whose named absences are all out and all still on the team (a plan naming a player who was traded or
    released never applies)."""
    return [plan for plan in plans_of(save, team_id)
            if plan.get("without") and set(plan["without"]) <= out_ids and set(plan["without"]) <= roster_ids]


def choose_plan(save: dict[str, Any], team_id: str, out_ids: set[str], roster_ids: set[str],
                usual: dict[str, float], game_id: str | None = None) -> dict[str, Any] | None:
    """The plan for a game, or None (Healthy with the coach's cover).

    The GM's own pick for that game wins if it still applies. Otherwise: an exact match for the absences that matter
    (players who usually play at least RELEVANT_MINUTES), else the applicable plan that covers the most usual minutes,
    then the one naming more players, then the older one."""
    candidates = applicable_plans(save, team_id, out_ids, roster_ids)
    entry = next_game_entry(save, team_id)
    if entry and entry.get("plan") and (game_id is None or is_for_game(entry, game_id)):
        if entry["plan"] == "healthy":
            return None
        picked = next((plan for plan in candidates if plan.get("id") == entry["plan"]), None)
        if picked:
            return picked
    if not candidates:
        return None
    relevant = {pid for pid in out_ids if float(usual.get(pid, 0.0)) >= RELEVANT_MINUTES}
    exact = [plan for plan in candidates if set(plan["without"]) == relevant]
    if exact:
        return min(exact, key=lambda plan: int(plan.get("order") or 0))
    return min(candidates, key=lambda plan: (-sum(float(usual.get(pid, 0.0)) for pid in plan["without"]),
                                             -len(plan["without"]), int(plan.get("order") or 0)))


def usual_minutes(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                  roster: list[dict[str, Any]]) -> dict[str, float]:
    """Each player's Healthy minutes (everyone available), to judge which absences matter."""
    from .minutes_rule import lasting_health, rule_for, rule_minutes
    if rule_for(save, team_id):
        return {pid: float(value) for pid, value in rule_minutes(canonical, save, team_id, roster, lasting_health(save)).items()}
    own = (save.get("rotation_overrides") or {}).get(team_id)
    if isinstance(own, dict) and own:
        return {pid: float(value or 0.0) for pid, value in own.items()}
    baselines = save.get("rotation_baselines") or {}
    return {player["id"]: float(baselines.get(player["id"], player.get("minutes_projection") or 0.0) or 0.0) for player in roster}


def plan_for_projection(canonical: dict[str, Any], save: dict[str, Any], team_id: str, roster: list[dict[str, Any]],
                        out_ids: set[str], game_id: str | None = None) -> dict[str, Any] | None:
    """The plan the team plays with when `out_ids` are out (None: Healthy). Cheap when the team has no plans."""
    if not plans_of(save, team_id):
        return None
    roster_ids = {player["id"] for player in roster}
    return choose_plan(save, team_id, out_ids, roster_ids, usual_minutes(canonical, save, team_id, roster), game_id)


def with_plan(save: dict[str, Any], team_id: str, plan: dict[str, Any]) -> dict[str, Any]:
    """A view of the save in which the plan's minutes are the GM's minutes (the coach covers absences it does not
    name, as for Healthy). The save itself is not changed."""
    overrides = dict(save.get("rotation_overrides") or {})
    overrides[team_id] = dict(plan["minutes"])
    locked = dict(save.get("rotation_locked_player_ids") or {})
    locked[team_id] = [pid for pid, minutes in plan["minutes"].items() if minutes > 0]
    rules = dict(save.get("minutes_rules") or {})
    rules.pop(team_id, None)
    stores = dict(save.get("rotation_plans") or {})
    stores[team_id] = {**(stores.get(team_id) or {}), "plans": []}   # no plan inside a plan
    return {**save, "rotation_overrides": overrides, "rotation_locked_player_ids": locked, "minutes_rules": rules,
            "rotation_plans": stores}


def set_next_game(save: dict[str, Any], team_id: str, game: dict[str, Any], *, pins: dict[str, float] | None = None,
                  plan: str | None = None) -> dict[str, Any] | None:
    """The GM's change for one game: his numbers (`pins`) and/or the plan to use. Empty: back to the usual choice."""
    store = team_store(save, team_id, create=True)
    entry = next_game_entry(save, team_id)
    if not is_for_game(entry, game["game_id"]):
        entry = {"game_id": str(game["game_id"]), "date": str(game["date"])[:10], "plan": None, "pins": {}}
        if game.get("game_ids"):
            entry["game_ids"] = list(game["game_ids"])
    if pins is not None:
        entry["pins"] = {str(pid): int(round(float(value))) for pid, value in pins.items()}
    if plan is not None:
        entry["plan"] = plan or None
        entry["pins"] = {} if pins is None else entry["pins"]   # a different plan starts from its own numbers
    store["next_game"] = entry if (entry.get("pins") or entry.get("plan")) else None
    return store["next_game"]


def team_next_game(root: Any, active: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """The team's next game not yet played (today's included), or None (no game scheduled: none is invented). After
    the regular season: its next play-in or playoff game (postseason_next_game)."""
    from .save import next_team_games

    played = played_ids(save)
    for game in next_team_games(root, active, save, team_id, limit=3, include_current=True):
        if str(game.get("game_id")) not in played:
            return game
    return postseason_next_game(active, save, team_id) or waiting_next_game(active, save, team_id)


def postseason_next_game(active: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """The team's next play-in or playoff game, with the id, date and home team the game will be played with
    (save.simulate_play_in_day / simulate_playoff_day). Only a game that is scheduled: a series' next game while the
    series is open (game 5 only once game 4 is played and nobody has four wins), a play-in game once both teams are
    known, a first-round series once the play-in is over. None otherwise."""
    import copy
    from datetime import timedelta
    from .save import (game_loser_team_id, game_winner_team_id, next_postseason_date, parse_date,
                       playoff_game_fixture, playoff_next_game_date)

    state = save.get("playoff_state") or {}
    if not state or state.get("status") == "completed":
        return None
    # next_postseason_date repairs the bracket and remembers the play-in's shift: read it on a copy.
    probe = {**save, "playoff_state": copy.deepcopy(state)}
    day = next_postseason_date(probe)
    if not day:
        return None
    state = probe["playoff_state"]
    fixture = None
    if state.get("round") == "play_in":
        results = {str(r.get("game_id")): r for r in [*save.get("game_result_summaries", []), *save.get("game_results", [])]}
        for conference, payload in (state.get("play_in") or {}).items():
            if payload.get("status") == "completed":
                continue
            teams = payload.get("teams") or {}
            prior = [results.get(str(game_id)) for game_id in payload.get("games") or []]
            if any(result is None for result in prior) or len(prior) > 2:
                continue
            stage = len(prior)
            away, home = ((teams.get("8"), teams.get("7")) if stage == 0 else (teams.get("10"), teams.get("9")) if stage == 1
                          else (game_winner_team_id(prior[1]), game_loser_team_id(prior[0])))
            if team_id in (away, home):
                fixture = (away, home, day, f"{conference}:{('7v8', '9v10', '8seed')[stage]}")
                break
    else:
        open_series = [s for s in state.get("series", []) if s.get("round") == state.get("round") and s.get("status") != "completed"]
        if open_series:
            # The whole round moves together when the calendar is past its first open game (simulate_playoff_day).
            earliest = min(playoff_next_game_date(state, s) for s in open_series)
            shift = (parse_date(day) - parse_date(earliest)).days
            for series in open_series:
                if team_id not in (series.get("team_ids") or []) or max((series.get("wins") or {}).values(), default=0) >= 4:
                    continue
                a, b = series["team_ids"]
                number = len(series.get("game_ids") or []) + 1
                home = a if number in {1, 2, 5, 7} else b
                when = (parse_date(playoff_next_game_date(state, series)) + timedelta(days=max(0, shift))).isoformat()
                fixture = (b if home == a else a, home, when, f"{series['id']}:g{number}")
                break
    if not fixture:
        return None
    away, home, when, key = fixture
    game = playoff_game_fixture(active, away, home, when, key)
    if str(game["externalGameId"]) in played_ids(save):
        return None
    teams = {team["id"]: team for team in active.get("teams", [])}
    opponent = away if home == team_id else home
    return {"game_id": str(game["externalGameId"]), "date": when, "phase": state.get("round"),
            "away_team": (teams.get(away) or {}).get("abbrev"), "home_team": (teams.get(home) or {}).get("abbrev"),
            "away_team_id": away, "home_team_id": home, "opponent_team_id": opponent,
            "opponent_team": (teams.get(opponent) or {}).get("abbrev"), "is_home": home == team_id}


def playoff_wait(save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """A team still in the playoffs whose next game is not set yet: {"round", "conference", "candidates"} (the teams it
    could meet, one once known), or None (eliminated, champion, or it has a game)."""
    from .save import game_loser_team_id, game_winner_team_id, next_playoff_round

    state = save.get("playoff_state") or {}
    if not state or state.get("status") == "completed":
        return None

    def wait(round_name: str, conference: str, candidates: list[Any]) -> dict[str, Any] | None:
        found = [str(team) for team in dict.fromkeys(candidates) if team and str(team) != team_id]
        return {"round": round_name, "conference": conference, "candidates": found} if found else None

    if state.get("round") == "play_in":
        results = {str(r.get("game_id")): r for r in [*save.get("game_result_summaries", []), *save.get("game_results", [])]}
        for conference, payload in (state.get("play_in") or {}).items():
            locked = (state.get("locked_seeds") or {}).get(conference) or {}
            teams = payload.get("teams") or {}
            prior = [results.get(str(game_id)) for game_id in payload.get("games") or []]
            seven = payload.get("seed_7_team_id") or (game_winner_team_id(prior[0]) if prior and prior[0] else None)
            eight = payload.get("seed_8_team_id")
            seed = next((int(key) for key, team in locked.items() if team == team_id), None)
            if seed is not None:
                if seed > 2:
                    return wait("first_round", conference, [locked.get(str(9 - seed))])
                if seed == 2:
                    return wait("first_round", conference, [seven] if seven else [teams.get("7"), teams.get("8")])
                open_field = [team for key, team in teams.items() if team != seven]
                return wait("first_round", conference, [eight] if eight else open_field)
            if team_id not in teams.values():
                continue
            if team_id in (seven, eight):
                return wait("first_round", conference, [locked.get("2" if team_id == seven else "1")])
            if len(prior) >= 1 and prior[0] and game_loser_team_id(prior[0]) == team_id:
                nine = game_winner_team_id(prior[1]) if len(prior) > 1 and prior[1] else None
                return wait("play_in", conference, [nine] if nine else [teams.get("9"), teams.get("10")])
            if len(prior) >= 2 and prior[1] and game_winner_team_id(prior[1]) == team_id:
                loser = game_loser_team_id(prior[0]) if prior[0] else None
                return wait("play_in", conference, [loser] if loser else [teams.get("7"), teams.get("8")])
            return None
        return None

    current = [s for s in state.get("series", []) if s.get("round") == state.get("round")]
    mine = next((s for s in current if team_id in (s.get("team_ids") or [])), None)
    if not mine or mine.get("winner_team_id") != team_id or state.get("round") == "finals":
        return None
    advancing = next_playoff_round(state.get("round"))
    conference = mine.get("conference")
    if advancing == "finals":
        others = [s for s in current if s.get("conference") != conference]
    else:
        side = sorted((s for s in current if s.get("conference") == conference),
                      key=lambda s: s.get("bracket_slot", current.index(s)))
        at = side.index(mine) ^ 1
        others = side[at:at + 1]
    candidates = [team for s in others
                  for team in ([s["winner_team_id"]] if s.get("winner_team_id") else s.get("team_ids") or [])]
    return wait(advancing, "Finals" if advancing == "finals" else conference, candidates)


def waiting_next_game(active: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any] | None:
    """The next game while the opponent is unknown (playoff_wait), so minutes can be set for it: no date, and every id
    that game could be played under, so the numbers reach whichever one is scheduled."""
    from .save import playoff_game_fixture, playoff_series_record

    waiting = playoff_wait(save, team_id)
    if not waiting:
        return None
    day = str((save.get("state") or {}).get("current_date") or "")[:10]
    conference, round_name, candidates = waiting["conference"], waiting["round"], waiting["candidates"]
    ids = []
    for other in candidates:
        if round_name == "play_in":
            keys = [f"{conference}:8seed"]
        else:
            keys = [f"{playoff_series_record(conference, round_name, a, b)['id']}:g1"
                    for a, b in ((team_id, other), (other, team_id))]
        ids.extend(str(playoff_game_fixture(active, away, home, day, key)["externalGameId"])
                   for key in keys for away, home in ((team_id, other), (other, team_id)))
    teams = {team["id"]: team for team in active.get("teams", [])}
    only = candidates[0] if len(candidates) == 1 else None
    return {"game_id": f"wait:{day[:4]}:{round_name}", "game_ids": ids, "date": "", "waiting": candidates,
            "phase": round_name, "opponent_team_id": only, "opponent_team": (teams.get(only) or {}).get("abbrev"),
            "is_home": None}


def _five_of(active: dict[str, Any], save: dict[str, Any], team_id: str, game_date: str,
             pool: list[dict[str, Any]]) -> list[str]:
    five = five_without(active, save, team_id, health_on(active, save, team_id, game_date))
    minutes = {item["player"]["id"]: float(item["minutes"]) for item in pool}
    return as_the_game_starts(five, minutes) if five else []


# ---- Players who have left ------------------------------------------------------------------------------------------

def departed_ids(save: dict[str, Any], team_id: str, roster_ids: set[str]) -> set[str]:
    """Ids the team's rotation settings still hold for players no longer on the team (traded, released)."""
    held: set[str] = set()
    held.update(str(pid) for pid in ((save.get("rotation_overrides") or {}).get(team_id) or {}))
    held.update(str(pid) for pid in ((save.get("rotation_locked_player_ids") or {}).get(team_id) or []))
    for plan in plans_of(save, team_id):
        held.update(str(pid) for pid in plan.get("minutes") or {})
        held.update(str(pid) for pid in plan.get("without") or [])
    entry = team_store(save, team_id).get("next_game")
    if isinstance(entry, dict):
        held.update(str(pid) for pid in entry.get("pins") or {})
    return held - set(roster_ids)


def drop_departed(save: dict[str, Any], team_id: str, roster_ids: set[str]) -> bool:
    """Forget players who left the team, when the GM next changes his rotation: their numbers in the Healthy minutes,
    in each plan and in the next game's numbers go. A plan that names one of them as an absence stays (marked on the
    chart: it no longer applies, applicable_plans) until the GM removes it. The game already ignores these ids, so
    nothing it plays changes. True when something was dropped."""
    roster_ids = {str(pid) for pid in roster_ids}
    changed = False
    overrides = (save.get("rotation_overrides") or {}).get(team_id)
    if isinstance(overrides, dict) and any(str(pid) not in roster_ids for pid in overrides):
        save["rotation_overrides"][team_id] = {pid: value for pid, value in overrides.items() if str(pid) in roster_ids}
        changed = True
    locked = (save.get("rotation_locked_player_ids") or {}).get(team_id)
    if isinstance(locked, list) and any(str(pid) not in roster_ids for pid in locked):
        save["rotation_locked_player_ids"][team_id] = [pid for pid in locked if str(pid) in roster_ids]
        changed = True
    for plan in plans_of(save, team_id):
        minutes = plan.get("minutes") or {}
        if any(str(pid) not in roster_ids for pid in minutes):
            plan["minutes"] = {pid: value for pid, value in minutes.items() if str(pid) in roster_ids}
            changed = True
    entry = team_store(save, team_id).get("next_game")
    if isinstance(entry, dict) and any(str(pid) not in roster_ids for pid in entry.get("pins") or {}):
        entry["pins"] = {pid: value for pid, value in entry["pins"].items() if str(pid) in roster_ids}
        changed = True
    return changed


def left_note(names: list[str]) -> str:
    """The chart's words for a plan that names a player who has left."""
    last = [name.split(" ", 1)[-1] if " " in name else name for name in names]
    who = last[0] if len(last) == 1 else " and ".join([", ".join(last[:-1]), last[-1]])
    return f"{who} {'has' if len(last) == 1 else 'have'} left: this plan no longer applies"


def health_on(active: dict[str, Any], save: dict[str, Any], team_id: str, game_date: str) -> dict[str, Any]:
    """Each of the team's players' availability for a game on `game_date`, as the projection reads it: {player_id:
    state}, where a state the projection counts as out is {"availability_status": "out"} and one it counts as available
    is {} (player_unavailable_for_rotation). The same tests as the game's own player pool
    (health.sandbox_health_adjusted_pool): an injury still running on that date, the GM's rest, the coach's rest for
    that date (a rest for a game already played is over), a shutdown. Players out for good keep their own state."""
    from .contract_only import is_contract_only
    from .health import active_injury_event_on_date, injury_events_by_player, parse_date, player_available_on_date

    day = parse_date(game_date[:10])
    states = {state.get("player_id"): state for state in save.get("health_states", [])}
    events = injury_events_by_player(active)
    view: dict[str, Any] = {}
    for player in active.get("players", []):
        if player.get("team_id") != team_id:
            continue
        pid = player["id"]
        state = states.get(pid) or {}
        if is_contract_only(pid):
            view[pid] = state
            continue
        own = events.get(pid, [])
        out = bool(active_injury_event_on_date(own, day))
        if not own and state and not player_available_on_date(state, day):
            out = True
        if state.get("user_rest") or state.get("rest_shutdown"):
            out = True
        if state.get("rest_game_id") and str(state.get("rest_date") or "")[:10] == game_date[:10]:
            out = True
        view[pid] = {"player_id": pid, "availability_status": "out"} if out else {"player_id": pid}
    return view


def out_reason(state: dict[str, Any] | None, game_date: str, injured: bool) -> str | None:
    """Why a player misses the game: "injury", "gm_rest", "rest" (the coach's), "shutdown", "contract_only"."""
    from .contract_only import is_contract_only

    state = state or {}
    if is_contract_only(state.get("player_id")):
        return "contract_only"
    if injured:
        return "injury"
    if state.get("rest_shutdown"):
        return "shutdown"
    if state.get("user_rest"):
        return "gm_rest"
    if state.get("rest_game_id") and str(state.get("rest_date") or "")[:10] == game_date[:10]:
        return "rest"
    return "injury"


def active_injury_free(state: dict[str, Any] | None, game_date: str) -> bool:
    """True when nothing but rest keeps him out on `game_date` (his injury, if any, is over by then)."""
    state = state or {}
    if not state.get("current_injury_id"):
        return True
    return bool(state.get("return_date")) and str(state["return_date"])[:10] <= game_date[:10]


def _returning(item: dict[str, Any], state: dict[str, Any], game_date: str) -> dict[str, Any]:
    """His return from injury as the game-day health pass will leave it (health.advance_return_ramp): a player back from
    an absence counts one more game played since his return if his last ramped game is before this date; a player whose
    injury ends before the game comes back from it then (health: return_absence_games = the games he missed)."""
    if item.get("health_return_absence"):
        last = str(state.get("ramp_last_game") or "")
        if last and last < game_date[:10]:
            return {**item, "health_games_since_return": int(item.get("health_games_since_return") or 0) + 1}
        return item
    missed = int(state.get("current_absence_games") or 0)
    if state.get("current_injury_id") and missed > 0:
        return {**item, "health_return_absence": missed, "health_games_since_return": 0}
    return item


def _whole_parts(parts: dict[str, float], total: int) -> dict[str, int]:
    """Whole-minute parts that add up to `total` (largest remainders), so the sentence adds up to the number."""
    floors = {key: int(value // 1) for key, value in parts.items()}
    short = total - sum(floors.values())
    order = sorted(parts, key=lambda key: -(parts[key] - floors[key]))
    for key in order[:max(0, short)]:
        floors[key] += 1
    if short < 0:
        for key in sorted(parts, key=lambda key: parts[key] - floors[key])[:-short]:
            floors[key] -= 1
    return floors


def _rust(state: dict[str, Any]) -> float:
    """Rust he carries into the game: what he has now, or, if he comes back for it, what the return will give him
    (health.py sets rust = injury_model.return_rust(games missed) on the day he is back)."""
    if state.get("current_injury_id") and int(state.get("current_absence_games") or 0) > 0:
        from .injury_model import return_rust
        return float(return_rust(int(state.get("current_absence_games") or 0)))
    return float(state.get("rust") or 0.0)


def five_without(active: dict[str, Any], save: dict[str, Any], team_id: str, health: dict[str, Any],
                 store: dict[str, Any] | None = None) -> dict[str, str]:
    """The five the game starts with the team's players as available as `health` says ({player_id: state}, as
    health_on gives it): the game's own choice, save.starting_lineup_slots (the GM's five, the computer coach's or the
    Auto rule's, with anyone out replaced as a whole), on a view of the save with that health. `store`: the team's
    plans as the game should read them (a plan tab: only that plan). The Next game tab and every plan tab use this.
    Nothing is saved."""
    from .save import starting_lineup_slots
    roster = {player["id"] for player in active.get("players", []) if player.get("team_id") == team_id}
    states = [state for state in save.get("health_states", []) if state.get("player_id") not in roster]
    states += [{**health[pid], "player_id": pid} for pid in roster if health.get(pid)]   # available: no state
    view = {**save, "health_states": states, "starting_lineups": dict(save.get("starting_lineups") or {})}
    if store is not None:
        view["rotation_plans"] = {**(save.get("rotation_plans") or {}), team_id: store}
    return starting_lineup_slots(active, view, team_id, persist=False)


def as_the_game_starts(five: dict[str, str], minutes: dict[str, float]) -> list[str]:
    """The five in slot order as the game will start it (sim.game_starters): a player in it who plays no minutes
    tonight doesn't start, and his place goes to whoever plays most of the rest, in his slot. It happens when a five's
    player is given nothing (a plan's zero, or the game's matchup step leaving a coach's 8-minute starter out)."""
    from .sim import game_starters
    order = [five[key] for key in sorted(five, key=int)]
    pool = [{"player": {"id": pid}, "minutes": float(value or 0.0)} for pid, value in minutes.items()]
    starting = game_starters(pool, order, "sandbox-sim")
    if not order or set(order) == starting:
        return order
    newcomers = sorted((pid for pid in starting if pid not in order), key=lambda pid: (-float(minutes.get(pid) or 0.0), str(pid)))
    return [pid if pid in starting else (newcomers.pop(0) if newcomers else pid) for pid in order]


def plan_five(active: dict[str, Any], save: dict[str, Any], team_id: str, plan: dict[str, Any]) -> list[str]:
    """A plan's five in slot order: the five the game would start with the plan's players out and this plan in use."""
    without = {str(pid) for pid in plan.get("without") or []}
    roster = [player["id"] for player in active.get("players", []) if player.get("team_id") == team_id]
    health = {pid: ({"availability_status": "out"} if pid in without else {}) for pid in roster}
    five = five_without(active, save, team_id, health, store={"plans": [plan], "next_game": None})
    return as_the_game_starts(five, {pid: float(value) for pid, value in (plan.get("minutes") or {}).items()})


def healthy_five(active: dict[str, Any], save: dict[str, Any], team_id: str, game_date: str) -> list[str]:
    """Another team's starting five as of `game_date`, chosen the way pregame chooses an opponent's."""
    from .sim import game_player_pool

    team = next((item for item in active.get("teams", []) if item["id"] == team_id), None)
    if not team:
        return []
    context = {"canonical": active, "indices": {}, "sim_cache": {}}
    pool = game_player_pool(context, f"five:{game_date}", team, "sandbox-sim", game_date=game_date)
    return _five_of(active, save, team_id, game_date, pool)


def pregame(root: Any, active: dict[str, Any], save: dict[str, Any], team_id: str,
            game: dict[str, Any] | None = None, *, opponent_five: bool = False) -> dict[str, Any] | None:
    """The team's plan for its next game before tip-off. None when no game is scheduled.

    {"game": {id, date, opponent, home, tonight}, "minutes": {pid: planned minutes (one decimal)},
     "parts": {pid: {usual, covering, matchup, returning}} (whole minutes adding up to the rounded number),
     "out": {pid: reason}, "limited": {pid: share of his minutes the coach plays him}, "five": [pid x5] (slot order)}"""
    from .absence_fill import opponent_adjusted_pool
    from .save import rotation_plans, save_coach_ratings, team_rotation_projection
    from .sim import (coaches_on_date, game_player_pool, matchup_adjusted_player_pool, return_ramped_player_pool)

    game = game or team_next_game(root, active, save, team_id)
    if not game:
        return None
    # A player who joined since the GM set his minutes has the coach's minutes by then (save.seed_user_rotation_arrivals
    # runs on the game day); the save itself is not changed.
    from .save import arrivals_view
    save = arrivals_view(active, save, team_id)
    game_id, game_date = str(game["game_id"]), str(game["date"])[:10]
    teams = {team["id"]: team for team in active.get("teams", [])}
    opponent_id = game.get("opponent_team_id")
    team, opponent = teams.get(team_id), teams.get(opponent_id)
    waiting = game.get("waiting")
    if not team or not (opponent or waiting):
        return None
    if waiting:
        game_date = str((save.get("state") or {}).get("current_date") or "")[:10]
        opponent = None   # not known for certain: no matchup steps
    roster = [player for player in active.get("players", []) if player.get("team_id") == team_id]
    health = health_on(active, save, team_id, game_date)
    # The plan for this game's absences (the projection below picks the same one from the same health view).
    out_now = {pid for pid, state in health.items() if state.get("availability_status") == "out"}
    roster_ids = {player["id"] for player in roster}
    chosen = plan_for_projection(active, save, team_id, roster, out_now, game_id)
    choices = applicable_plans(save, team_id, out_now, roster_ids)
    fills: dict[str, dict[str, float]] = {}
    projection = team_rotation_projection(active, save, team_id, integer=False, fill_out=fills,
                                          _roster=roster, _health_by_player=health)
    healthy = rotation_plans(active, save, team_id)[1]
    usual = {pid: float(value) for pid, value in chosen["minutes"].items()} if chosen else healthy
    # The team's players as the game will read them: tonight's projection and the coach's fill-in notes.
    mine = []
    for player in roster:
        copy = {**player, "minutes_projection": round(float(projection.get(player["id"], 0.0)), 2)}
        fill = fills.get(player["id"])
        copy.pop("_absence_fill", None)
        copy.pop("_fill_size", None)
        if fill:
            copy["_absence_fill"], copy["_fill_size"] = round(fill["minutes"], 2), round(fill["size"], 3)
        mine.append(copy)
    ids = {player["id"] for player in mine}
    view = {**active, "players": [player for player in active.get("players", []) if player["id"] not in ids] + mine}
    context = {"canonical": view, "indices": {}, "sim_cache": {}}
    seed = int((save.get("meta") or {}).get("seed") or 1)
    coach_by_team = coaches_on_date(context, save_coach_ratings(active, save), game_date)
    pool = game_player_pool(context, game_id, team, "sandbox-sim", game_date=game_date)
    other = game_player_pool(context, game_id, opponent, "sandbox-sim", game_date=game_date) if opponent else []
    # A player whose injury ends before the game is back from it then: the coach eases him in like the game will.
    states = {state.get("player_id"): state for state in save.get("health_states", [])}
    pool = [_returning(item, states.get(item["player"]["id"]) or {}, game_date) for item in pool]
    step1 = {item["player"]["id"]: float(item["minutes"]) for item in pool}
    # The game's own order (stage2.engine._prepare_pools, sim.sim_game_with_context): both teams' fill-ins lean for
    # the other's unadjusted pool; then the home team's matchup nudges read the away team's leaned pool, and the away
    # team's read the home team's pool after its nudges.
    leaned = opponent_adjusted_pool(view, pool, other) if opponent else pool
    other_leaned = opponent_adjusted_pool(view, other, pool) if opponent else []
    step2 = {item["player"]["id"]: float(item["minutes"]) for item in leaned}
    if opponent and not game.get("is_home"):
        other_leaned = matchup_adjusted_player_pool(view, other_leaned, leaned, coach_by_team.get(opponent_id), game_id, seed)
    matched = (matchup_adjusted_player_pool(view, leaned, other_leaned, coach_by_team.get(team_id), game_id, seed)
               if opponent else leaned)
    step3 = {item["player"]["id"]: float(item["minutes"]) for item in matched}
    ramped = return_ramped_player_pool(matched, coach_by_team.get(team_id))
    step4 = {item["player"]["id"]: float(item["minutes"]) for item in ramped}
    # The GM's own numbers for this game, as the game applies them (sim.pinned_game_pool -> pinned_pool).
    entry = next_game_entry(save, team_id)
    # A number for a player who has left is never shown or sent back (the game ignores it: pinned_pool).
    pins = ({pid: value for pid, value in (entry.get("pins") or {}).items() if pid in roster_ids}
            if is_for_game(entry, game_id) else {})
    pinned = pinned_pool(ramped, pins)
    final = {item["player"]["id"]: float(item["minutes"]) for item in pinned}
    # Numbers that no longer fit (someone got hurt since) are dropped by the game as here: none of them is "yours".
    applied = {pid for pid in pins if any(item.get("gm_minutes") and item["player"]["id"] == pid for item in pinned)}
    factors = {item["player"]["id"]: float(item["return_minutes_factor"]) for item in ramped if item.get("return_minutes_factor")}
    whole = whole_minutes(final, TEAM_MINUTES)
    parts: dict[str, dict[str, int]] = {}
    for pid, minutes in final.items():
        if pid in applied:
            parts[pid] = {"yours": whole[pid]}
            continue
        base = float(usual.get(pid, 0.0))
        # His own eased minutes are "returning"; what the coach then shares out of everyone's eased minutes is cover.
        returning = step3[pid] * (factors[pid] - 1.0) if pid in factors else 0.0
        raw = {"usual": base, "covering": step2[pid] - base + (step4[pid] - step3[pid] - returning),
               "matchup": step3[pid] - step2[pid], "returning": returning, "yours": final[pid] - step4[pid]}
        parts[pid] = _whole_parts(raw, whole[pid])
    injured = {pid for pid, state in health.items() if state.get("availability_status") == "out"
               and not active_injury_free(states.get(pid), game_date)}
    out = {pid: out_reason(states.get(pid), game_date, pid in injured)
           for pid, state in health.items() if state.get("availability_status") == "out" or (
               (states.get(pid) or {}).get("player_id") and pid not in final and float(healthy.get(pid, 0.0)) > 0)}
    # Tonight's five: the game's own choice (save.starting_lineup_slots) with the health on the game's date.
    five = five_without(active, save, team_id, health)
    return {
        "game": ({"id": game_id, "date": "", "opponent": None, "home": None, "tonight": False,
                  "waiting": [(teams.get(other_id) or {}).get("abbrev") for other_id in waiting]} if waiting else
                 {"id": game_id, "date": game_date, "opponent": opponent.get("abbrev"), "home": bool(game.get("is_home")),
                  "tonight": game_date == str((save.get("state") or {}).get("current_date") or "")[:10]}),
        # Whole minutes adding up to 240, as the chart shows them; "exact" as the game holds them.
        "minutes": whole,
        "exact": {pid: round(value, 3) for pid, value in final.items()},
        # Before the game's steps for this opponent and the ease-in ("Save as plan" keeps these: plan_minutes_from_game).
        "planned": {pid: round(value, 3) for pid, value in step1.items()},
        # Before the GM's numbers, and who cannot take more than that (eased back from injury): home-depth.js shares
        # the rest from these exactly as pinned_pool does.
        "base": {pid: round(value, 3) for pid, value in step4.items()},
        "caps": {pid: round(step4[pid], 3) for pid, factor in factors.items() if factor < 1.0 and pid in step4},
        "pins": pins,
        "factors": {pid: round(factor, 4) for pid, factor in factors.items()},
        "plan": ({"id": chosen["id"], "name": chosen["name"]} if chosen else None),
        "choices": [{"id": item["id"], "name": item["name"]} for item in choices],
        "picked": (entry or {}).get("plan") if is_for_game(entry, game_id) else None,
        "parts": parts,
        "out": out,
        "limited": {pid: round(factor, 3) for pid, factor in factors.items() if round(float((parts.get(pid) or {}).get("returning", 0)))},
        # Rust is separate from the minutes: it lowers his play for a few games after a return (health.py "rust").
        "rust": {pid: round(_rust(states.get(pid) or {}), 1) for pid in final if _rust(states.get(pid) or {}) >= 1.0},
        "five": as_the_game_starts(five, final) if five else [],
        # The other side's starting five, chosen the same way (the playoff bracket's next matchup).
        **({"opponent_five": _five_of(active, save, opponent_id, game_date, other_leaned)}
           if opponent_five and opponent else {}),
    }
