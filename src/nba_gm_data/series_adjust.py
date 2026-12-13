"""Coaches adjusting within a playoff series (FIT-1213, brief item 4): one small, complete example. OFF (ENABLED).

Why it is off (scripts/research/series_adjust_1213.py, output/fit-1213/series_adjust.json, 600 playoff games a
setting, Lakers 2025-26 against Oklahoma City): the lean does what it says (Doncic met 3.1 traps a game, 4.2 at lean
0.6, 5.2 at the 1.2 cap, 6.1 at 2.0), but in this engine the traps barely matter. At 2.0 he scored 0.5 fewer points
on the same efficiency (1.099 -> 1.094 a scoring attempt), 0.2 more turnovers, and his teammates scored no more (the
open roll and the four-on-three show up nowhere: their points and the team's rim attempts did not move); the margin
moved 0.5 against a 0.6 standard error. And the trigger is too loose: in 300 seven-game series where no one was truly
hot (each handler's baseline his own average in this matchup), 74% of series saw a coach adjust, mostly to bench
guards (seven handlers checked after every game). An adjustment the game explains but cannot feel would break "what
the user sees matches what the engine uses", so normal playoff games do not use it. A stricter trigger is measured
(series_adjust_strict.json: only each team's top creator, three games, Z_ON 2.0): false alarms fall to 10% of series
(31 of 300), all on Doncic or Gilgeous-Alexander. Next step: make a trap matter in the engine (what real trapping does
to a star's shots, passes and turnovers, and what the roll man and the four-on-three get), adopt the stricter trigger,
measure again, and switch it on.

After each game of a series, each coach looks at the opponent's ball handlers over the series so far. When one of them
has been scoring clearly above his own regular-season efficiency, the defense sends more traps at him on ball screens
next game (stage2 game.py: the coverage call for that handler leans from drop to trap). Nothing else changes; the cost
is the engine's own: a trap leaves the screener rolling open (k_open_roll, less the five's rotation) and the ball goes
four-on-three, while the drop it replaces would have let the handler's pull-up go (screens.py).

Restraint, so one hot night is not a pattern:
- no adjustment before two games of the series have been played;
- the excess must be large against chance: points above what his regular-season efficiency gives on the same
  attempts, divided by the spread of points per attempt (about 1.15) times the square root of the attempts, at least
  Z_ON (1.5, roughly one series in fifteen for an average night's luck over two games);
- the trap lean grows with the evidence and is capped (B_MAX), and it is dropped again once the excess falls under
  Z_OFF (he cooled off, or the traps worked);
- only ball handlers (the engine's handling trait, top quarter of rotation players), since traps are a ball-screen
  answer; one target per defense.
Every series starts fresh (the memory is keyed by season and series). Both teams' coaches decide the same way; the GM's
team is coached too, with no prompt and nothing to set.

The target's box line carries a Coach's Call ("trapped", the traps he met tonight, the game the adjustment began),
which the game-night page explains in plain words.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Mapping

ENABLED = False     # see the docstring: off until a trap matters in the engine
MEMORY_KEY = "series_adjustments"
MIN_GAMES = 2
Z_ON = 1.5
Z_OFF = 0.5
B_K = 0.6          # trap lean (coverage log-odds) per unit of evidence above 1.0
B_MAX = 1.2
PTS_SD = 1.15      # spread of points per scoring attempt (one shot or 0.44 of a free-throw trip)
PRIOR_ATTEMPTS = 150.0
LEAGUE_PPA = 1.15  # league points per scoring attempt, the shrink target for a short regular season
HANDLE_PCT = .75


def series_of(key: str) -> tuple[str, int] | None:
    """("series id", game number) from a playoff game key "series:gN"; None for play-in games."""
    sid, sep, g = str(key or "").rpartition(":g")
    if not sep or not g.isdigit():
        return None
    return sid, int(g)


def _book(save: dict[str, Any], sid: str) -> dict[str, Any]:
    season = str((save.get("meta") or {}).get("season") or "")
    store = save.setdefault(MEMORY_KEY, {})
    for key in [k for k in store if not k.startswith(season + "|")]:
        store.pop(key)            # last season's series are over
    return store.setdefault(f"{season}|{sid}", {"games": [], "active": {}})


def context_for(save: dict[str, Any], key: str) -> dict[str, dict[str, Any]]:
    """Tonight's adjustments for the engine: {defending team id: {"target", "bias", "since"}}."""
    found = series_of(key)
    if not found:
        return {}
    book = (save.get(MEMORY_KEY) or {}).get(f"{(save.get('meta') or {}).get('season') or ''}|{found[0]}")
    if not book:
        return {}
    return {team: dict(row) for team, row in (book.get("active") or {}).items() if row.get("bias")}


def _baseline(save: Mapping[str, Any], pid: str) -> float:
    row = (save.get("player_season_stats") or {}).get(pid) or {}
    pts = float(row.get("points") or 0.0)
    att = float(row.get("fga") or 0.0) + .44 * float(row.get("fta") or 0.0)
    return (pts + PRIOR_ATTEMPTS * LEAGUE_PPA) / (att + PRIOR_ATTEMPTS)


def _handlers(root: Path | None, active: Mapping[str, Any], ids: set[str]) -> set[str]:
    """The ball handlers among `ids` by the engine's own handling trait (pair_fit's ladder)."""
    if root is None:
        return set()
    from .pair_fit import _group, _ladder, _pct, _traits
    from .stage2.cards import card_for, flat_for_player, means_for
    means, ladder = means_for(root), _ladder(root)
    out = set()
    for p in active.get("players", []):
        pid = str(p.get("id"))
        if pid not in ids:
            continue
        flat = flat_for_player(active, p)
        if flat is None:
            continue
        card = card_for(pid, p.get("name", ""), flat, means, _group(p))
        if _pct(ladder, "handle", _traits(card)["handle"]) >= HANDLE_PCT:
            out.add(pid)
    return out


def evidence(save: Mapping[str, Any], games: list[dict[str, Any]], team_id: str, pid: str) -> tuple[float, float]:
    """(z, attempts): how far above his own efficiency a player has scored over these games."""
    pts = att = 0.0
    for g in games:
        line = ((g.get("lines") or {}).get(team_id) or {}).get(pid)
        if line:
            pts += line[0]
            att += line[1] + .44 * line[2]
    if att < 1:
        return 0.0, 0.0
    return (pts - att * _baseline(save, pid)) / (PTS_SD * math.sqrt(att)), att


def record(save: dict[str, Any], key: str, result: Mapping[str, Any], root: Path | None, active: Mapping[str, Any]) -> None:
    """After a playoff game: keep the two teams' scoring lines and decide each defense's adjustment for the next game."""
    found = series_of(key)
    if not found:
        return
    sid, game_no = found
    book = _book(save, sid)
    lines: dict[str, dict[str, list[float]]] = {}
    for line in result.get("player_lines") or []:
        if float(line.get("minutes") or 0.0) <= 0:
            continue
        lines.setdefault(str(line.get("team_id")), {})[str(line.get("player_id"))] = [
            float(line.get("points") or 0.0), float(line.get("fga") or 0.0), float(line.get("fta") or 0.0)]
    book["games"] = [g for g in book["games"] if g.get("g") != game_no] + [{"g": game_no, "lines": lines}]
    teams = [str(result.get("home_team_id")), str(result.get("away_team_id"))]
    if len(book["games"]) < MIN_GAMES:
        return
    for defense, offense in (teams, teams[::-1]):
        seen = {pid for g in book["games"] for pid in ((g.get("lines") or {}).get(offense) or {})}
        current = book["active"].get(defense)
        best = None
        for pid in _handlers(root, active, seen):
            z, att = evidence(save, book["games"], offense, pid)
            if best is None or z > best[0]:
                best = (z, pid, att)
        if current:
            z, att = evidence(save, book["games"], offense, current["target"])
            if z < Z_OFF:
                book["active"].pop(defense)
                current = None
            else:
                current.update(bias=round(min(B_MAX, B_K * max(0.0, z - 1.0)), 3), z=round(z, 2))
        if current is None and best and best[0] >= Z_ON:
            book["active"][defense] = {"target": best[1], "bias": round(min(B_MAX, B_K * (best[0] - 1.0)), 3),
                                       "z": round(best[0], 2), "since": game_no + 1}
