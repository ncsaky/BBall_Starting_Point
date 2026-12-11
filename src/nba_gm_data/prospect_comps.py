"""A draft prospect's playstyle label, now and at his peak, and the NBA players he projects to play like.

Draft culture runs on comparisons ("plays like a young Mikal Bridges") and archetypes. The game already names an NBA
player's playstyle (player_archetype) and finds his closest players (player_similarity); this module does both for a
prospect, from the same numbers the engine will use for him.

What he is now
--------------
A prospect is rated the way a signed rookie is (prospect_cards._scouted_view and ratings_model.estimate_prospect):
the 94 inputs the engine would give him if he signed today, estimated from what this team's scouts have read of him.
His label now is player_archetype.classify on those inputs, so it follows the scouting fog: better scouting can change
it, and it never reads his hidden true numbers.

What he projects to be
----------------------
The game projects a player's development with development_outlook (the Player Development graph's middle line and the
AI's development upside): the season's own monthly development function, healthy, at his projected minutes, routed
through the 94 inputs. His peak profile is that forecast run from the summer he is drafted to age PEAK_AGE (at least
MIN_YEARS seasons), when the game's development curve has almost run out (health.INPUTS_AGE_FACTOR). His peak label is
classify on the forecast inputs.

Plays like
----------
The three current league players in their prime (ages PRIME_AGES) closest to his peak profile in size, skill and
playstyle (player_similarity's blocks and weights). Young players are left out because their own numbers are not
their peak yet (a comparison of one rookie with another says little), old ones because their bodies have aged. A prospect has no NBA production, so that block is left out, as it is for a rookie before his
first games. Ties go by player id: the same prospect and scouting read always give the same three.

Spreading a class out
---------------------
Some kinds of player are scarce among prime-age veterans (rim-running bigs especially), so asking prospect by prospect
sent a dozen centers to the same two or three veterans. class_plays_like therefore hands the comparisons out across
the whole class at once: the closest prospect-and-veteran pairs are settled first, and a veteran can be named for at
most CLASS_CAP prospects; a prospect who loses a slot takes the next-closest veteran instead.
"""
from __future__ import annotations

import json
from typing import Any, Mapping

PEAK_AGE = 26
MIN_YEARS = 3
PRIME_AGES = (23, 32)     # the comparison pool: players this old, inclusive
CLASS_CAP = 3              # one veteran is named for at most this many prospects of a class
STEP_MONTHS = 3            # the forecast's step (the AI's development upside uses the same quarterly steps)
_CACHE: dict[Any, dict[str, Any] | None] = {}
_CACHE_LIMIT = 512         # a few classes' worth of scouting reads


def peak_years(age: Any) -> int:
    """Seasons from his draft to his peak profile."""
    try:
        years = round(PEAK_AGE - float(age))
    except (TypeError, ValueError):
        years = PEAK_AGE - 20
    return max(MIN_YEARS, int(years))


def _forecast(context: dict[str, Any], player: dict[str, Any], draft_year: str) -> tuple[dict, dict | None, int]:
    """(features now, features at his peak or None, peak age) for the one unsigned prospect in `context`, read while
    estimate_prospect has his inputs installed."""
    from .development_outlook import _expected_totals, future_ratings
    from .player_archetype import player_features
    from .ratings_model import MODEL_KEY

    pid = player["id"]
    now = player_features(context, pid)
    age = float(player.get("age") or 20)
    years = peak_years(age)
    if now is None:
        return None, None, int(age) + years
    rows = {row["trait_key"]: row for row in context.get("traits", []) if row.get("player_id") == pid}
    # Ages step each July, as the save's do; his first season is the one after his draft.
    start = f"{int(draft_year or 2027):04d}-07"
    _, totals = _expected_totals(context, player, rows, 12 * years, start, 1, step_months=STEP_MONTHS)[-1]
    future = future_ratings(context, player, totals)
    peak = player_features({**context, MODEL_KEY: future[0]}, pid) if future else None
    return now, peak, int(age) + years


def prospect_style(canonical: Mapping[str, Any], prospect: Mapping[str, Any], report: Mapping[str, Any],
                   save: Mapping[str, Any] | None = None) -> dict[str, Any] | None:
    """{"now": label, "peak": label or None, "peak_age", "peak_profile"} for a prospect as this team's scouts read him
    (labels as player_archetype.classify gives them). None without the 94-input model or a scouting report."""
    from .player_archetype import classify
    from .player_similarity import profile_from_features
    from .prospect_cards import _scouted_view, _unsigned_rookie
    from .ratings_model import MODEL_KEY, estimate_prospect, uses_inputs_model

    if not uses_inputs_model(canonical) or not (report or {}).get("trait_estimates"):
        return None
    full, projected, traits, _, slot, preview = _scouted_view(canonical, dict(prospect), dict(report), dict(save or {}))
    player, rows = _unsigned_rookie(preview, projected, traits, slot)
    draft_year = str(full.get("draft_year") or prospect.get("draft_year") or "2027")
    key = (tuple(canonical[MODEL_KEY]["fitted_key"]), draft_year,
           json.dumps([player, [(row["trait_key"], row["value"]) for row in rows]], sort_keys=True, default=str))
    if key in _CACHE:
        return _CACHE[key]
    context = {"meta": canonical.get("meta", {}), "players": [player], "traits": rows}
    now, peak, peak_age = estimate_prospect(canonical, context, lambda: _forecast(context, player, draft_year))
    result = None
    if now is not None:
        result = {"now": classify(now), "peak": classify(peak) if peak else None, "peak_age": peak_age,
                  "peak_profile": profile_from_features(peak or now)}
    if len(_CACHE) >= _CACHE_LIMIT:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[key] = result
    return result


def prime_pool(active: Mapping[str, Any]) -> set[str]:
    """Ids of the league's players in their prime (PRIME_AGES)."""
    low, high = PRIME_AGES
    out = set()
    for player in active.get("players", []):
        try:
            age = float(player.get("display_age", player.get("age")))
        except (TypeError, ValueError):
            continue
        if low <= age <= high:
            out.add(str(player.get("id")))
    return out


def plays_like(table: Mapping[str, Mapping[str, Any]], profile: Mapping[str, Any], count: int = 3,
               pool: set[str] | None = None) -> list[tuple[str, float]]:
    """The `count` league players nearest a prospect's profile, [(player id, distance)], nearest first, ties by id.
    `pool` limits who can be named (prime_pool). Production is left out: he has none."""
    from .player_similarity import distance
    mine = {**profile, "production": None}
    scored = sorted((distance(mine, other), pid) for pid, other in table.items() if pool is None or pid in pool)
    return [(pid, round(gap, 2)) for gap, pid in scored[:count]]



def class_plays_like(table: Mapping[str, Mapping[str, Any]], profiles: Mapping[str, Mapping[str, Any]],
                     count: int = 3, pool: set[str] | None = None, cap: int = CLASS_CAP) -> dict[str, list[tuple[str, float]]]:
    """{prospect id: [(player id, distance)] nearest first} for a whole class, with no veteran named for more than
    `cap` prospects. Pairs are settled closest first (ties by prospect id, then player id), so the best likenesses keep
    their slots and the same class always gives the same answer."""
    from .player_similarity import distance
    pairs = []
    for prospect_id, profile in profiles.items():
        mine = {**profile, "production": None}
        for pid, other in table.items():
            if pool is None or pid in pool:
                pairs.append((distance(mine, other), str(prospect_id), pid))
    pairs.sort()
    used: dict[str, int] = {}
    out: dict[str, list[tuple[str, float]]] = {str(pid): [] for pid in profiles}
    for gap, prospect_id, pid in pairs:
        if len(out[prospect_id]) < count and used.get(pid, 0) < cap:
            out[prospect_id].append((pid, round(gap, 2)))
            used[pid] = used.get(pid, 0) + 1
    return out
