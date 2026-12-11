"""Closest players: the three players in the league most like a given player (UI note 12).

The user (2026-12-11): "a section for 'Closest player to' and a list a couple players that are the closest to a player
in terms of size, skill, playstyle, and maybe production (I worry if we emphasize production to much it will wash out
the similarities across players used in different places). Closest 3 players would be fine".

The measure
-----------
Every player is described by four blocks of numbers, each a league percentile (0-100) from the inputs the engine
plays with (player_archetype's features, the same ones behind the playstyle label):

- size and body (7): height and reach, wingspan, mass, strength, speed, agility, vertical;
- skill (17): three-point shooting, midrange, touch, finishing above the rim, finishing through contact, post play,
  handle, driving, passing, cutting, screening, offensive and defensive rebounding, perimeter defense, rim defense,
  steals, team defense;
- playstyle (16): how much he has the ball, where his shots come from (threes, midrange, rim), how often he drives,
  passes, posts up, pulls up, shoots on the move, rolls, pops, cuts, crashes, gambles, seeks contact, pushes the pace;
- production (5): points, rebounds, assists and steals plus blocks per 36 minutes, and true shooting, this season
  (or his last season with enough games), as league percentiles.

The distance between two players is the root-mean-square gap within each block (in percentile points), and the
blocks are combined with weights size 1, skill 1, playstyle 1 and production 0.35: production counts about a tenth of
the whole, enough to separate two otherwise similar players by how their games have actually turned out but not
enough to pull together players used in different ways. When either player has no production yet (a rookie before
his first games), that block is left out and the others carry the distance. The closest three are the smallest
distances; ties go by player id, so the answer is the same every time for the same league.

The shown "likeness" is 100 minus the distance (in percentile points), so 100 would be an identical profile.
"""
from __future__ import annotations

import math
from typing import Any, Mapping

from .player_archetype import player_features

SIZE_KEYS = ("size", "length", "mass", "strength", "speed", "agility", "vertical")
SKILL_KEYS = ("three", "mid", "touch", "aerial", "contact", "post", "handle", "drive", "passing", "cutting",
              "screening", "oreb", "dreb", "perimeter_d", "interior_d", "steal", "team_d")
STYLE_KEYS = ("u_involvement", "u_three_share", "u_mid_share", "u_rim_share", "u_drive_rate", "u_pass_rate",
              "u_post_rate", "u_pull_up", "u_movement", "u_roll", "u_pop", "u_cut_rate", "u_crash", "u_gamble",
              "u_contact_seek", "u_pace")
PRODUCTION_KEYS = ("pts36", "reb36", "ast36", "stocks36", "ts")
BLOCK_WEIGHTS = {"size": 1.0, "skill": 1.0, "style": 1.0, "production": 0.35}
MIN_GAMES = 8          # a season counts for production from this many games
MIN_MINUTES = 80.0     # ... and this many minutes


def _production_line(totals: Mapping[str, Any] | None) -> dict[str, float] | None:
    if not totals:
        return None
    games = float(totals.get("games") or 0)
    minutes = float(totals.get("minutes") or 0)
    if games < MIN_GAMES or minutes < MIN_MINUTES:
        return None
    per36 = 36.0 / minutes
    fga, fta = float(totals.get("fga") or 0), float(totals.get("fta") or 0)
    points = float(totals.get("points") or 0)
    shots = 2 * (fga + 0.44 * fta)
    return {
        "pts36": points * per36,
        "reb36": float(totals.get("rebounds") or 0) * per36,
        "ast36": float(totals.get("assists") or 0) * per36,
        "stocks36": (float(totals.get("steals") or 0) + float(totals.get("blocks") or 0)) * per36,
        "ts": points / shots if shots > 0 else 0.0,
    }


def production_lines(active: Mapping[str, Any], save: Mapping[str, Any]) -> dict[str, dict[str, float]]:
    """{player id: raw per-36 line}: this season in the save when he has played enough, else his last real season."""
    from .career_stats import career_record
    current = save.get("player_season_stats") or {}
    out: dict[str, dict[str, float]] = {}
    for player in active.get("players", []):
        player_id = str(player.get("id") or "")
        line = _production_line(current.get(player_id))
        if line is None:
            seasons = [row for row in (career_record(player) or {}).get("seasons") or [] if isinstance(row, dict)]
            for row in sorted(seasons, key=lambda row: str(row.get("season") or ""), reverse=True):
                line = _production_line(row)
                if line is not None:
                    break
        if line is not None:
            out[player_id] = line
    return out


def _percentiles(values: dict[str, float]) -> dict[str, float]:
    ordered = sorted(values.values())
    from bisect import bisect_left, bisect_right
    n = max(1, len(ordered))
    return {key: 100.0 * (bisect_left(ordered, x) + 0.5 * (bisect_right(ordered, x) - bisect_left(ordered, x))) / n
            for key, x in values.items()}


def profile_from_features(feat: Mapping[str, Any]) -> dict[str, Any]:
    """One player's size, skill and playstyle blocks from player_archetype features (production is added later)."""
    f = feat["f"]
    return {"size": [f[key] for key in SIZE_KEYS], "skill": [f[key] for key in SKILL_KEYS],
            "style": [f[key] for key in STYLE_KEYS], "production": None}


def profiles(active: Mapping[str, Any], save: Mapping[str, Any]) -> dict[str, dict[str, Any]]:
    """{player id: {"size": [...], "skill": [...], "style": [...], "production": [...] or None}} for every active
    league player the engine has inputs for."""
    out: dict[str, dict[str, Any]] = {}
    for player in active.get("players", []):
        if player.get("_inactive_player"):
            continue
        player_id = str(player.get("id") or "")
        feat = player_features(active, player_id)
        if feat is None:
            continue
        out[player_id] = profile_from_features(feat)
    lines = {pid: line for pid, line in production_lines(active, save).items() if pid in out}
    if lines:
        columns = {key: _percentiles({pid: line[key] for pid, line in lines.items()}) for key in PRODUCTION_KEYS}
        for pid in lines:
            out[pid]["production"] = [columns[key][pid] for key in PRODUCTION_KEYS]
    return out


def distance(a: Mapping[str, Any], b: Mapping[str, Any]) -> float:
    """The weighted gap between two profiles, in percentile points (0 = identical)."""
    total, weight = 0.0, 0.0
    for block, block_weight in BLOCK_WEIGHTS.items():
        left, right = a.get(block), b.get(block)
        if left is None or right is None:
            continue
        gap = sum((x - y) ** 2 for x, y in zip(left, right)) / len(left)
        total += block_weight * gap
        weight += block_weight
    return math.sqrt(total / weight) if weight else float("inf")


def closest(table: Mapping[str, Mapping[str, Any]], player_id: str, count: int = 3) -> list[tuple[str, float]]:
    """The `count` nearest other players to `player_id`: [(id, distance)], nearest first, ties by id."""
    mine = table.get(str(player_id))
    if mine is None:
        return []
    scored = [(distance(mine, other), pid) for pid, other in table.items() if pid != str(player_id)]
    scored.sort()
    return [(pid, round(gap, 2)) for gap, pid in scored[:count]]
