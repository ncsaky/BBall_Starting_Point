"""Playoff level: a player's level in Stage 2's playoff games, for the card and the AI (PLAYOFF-TRANSLATE, user
2026-12-07: "Build team-aware level").

Stage 2 plays playoff games under their own rules (stage2.playoffs): defenses key on the main options (by a shooter's
share of his five's shots), a tighter whistle on contact plays and heavy foul-drawers, crashers boxed out, tougher
closeouts on threes. So how much of his game a player keeps depends on his style and, most of all, on his role on his
team. This module predicts that share from the numbers the engine itself reads: his Stage 2 card (foul-drawing edge,
three-point tendency, crash tendency, passing weight, transition preference) and his share of his team's shots (his
card usage against his rotation teammates', as the game picks shooters). The coefficients (KEPT_FIT) were fitted by
scripts/fit_playoff_level.py to the share of Game Score per 36 each player kept when every 2025-26 game was played
both ways in Stage 2 (40 seeds, scripts/research/s2_player_playoff_change.py).

Playoff level = his overall moved by that share, above a replacement base:
    level = BASE + (overall - BASE) x kept / LEAGUE_KEPT
so a player who keeps the league's typical share keeps his overall, a team's first option who keeps less drops, and a
role player who keeps more rises a little. It changes when he is traded or his role changes, as his playoff games do.
"""
from __future__ import annotations

import math
from typing import Any, Mapping

BASE = 40.0
ROTATION = 9                     # teammates counted for his share of the team's shots (most projected minutes)

# Fitted by scripts/fit_playoff_level.py on a new seed-7 save (2026-12-07): 413 players, out-of-fold r 0.80 against the
# target's own reliability 0.91 (a skills-only rating reached 0.56-0.69: the role on the team is most of it). Share kept
# falls 0.94 per point of shot share (a first option at 0.35 against an even 0.2: about -0.14), less for a high-usage
# passer (share x passing), with heavy crashers, foul-drawers and three-point shooters lower and transition players and
# good rebounders higher. Measured share kept / predicted: Curry 0.81 / 0.81, Doncic 0.80 / 0.81, Jokic 0.86 / 0.82,
# Brunson 0.87 / 0.84, Harden 0.89 / 0.85, Anunoby 0.94 / 0.93, Draymond Green 0.94 / 0.96.
KEPT_FIT: dict[str, float] = {
    "intercept": 1.1982, "share": -0.93741, "foul_s": -0.09102, "three": -0.06538, "crash": -0.36037, "ast_w": -0.01762,
    "trans_pref": 0.1261, "off_reb": 0.04589, "def_reb": 0.02377, "share_x_ast": 0.10033,
}
LEAGUE_KEPT = 0.9187
# A player with no team (a free agent, a retired player) is measured against an average rotation: the minutes-weighted
# mean of usage ** usage_power over every team's top-9 rotation (same seed-7 save). Measured once so his card doesn't
# depend on which other teamless players a league view happens to hold.
LEAGUE_MATE_WEIGHT = 0.1598
KEPT_RANGE = (0.70, 1.05)


def _root():
    from .resource_paths import game_resource_root
    return game_resource_root()


def card(canonical: Mapping[str, Any], player: Mapping[str, Any]):
    """The player's Stage 2 card (the same one the game builds), or None without inputs."""
    from .stage2.cards import card_for, flat_for_player, means_for
    from .stage2.engine import _group
    flat = flat_for_player(canonical, player)
    if not flat:
        return None
    # With his position group, as everyone else asks: one card is kept per player, so asked for here first without it, a
    # big man was a wing on the fit map until the game was restarted.
    return card_for(player.get("id") or "", player.get("name") or "", flat, means_for(_root()), _group(dict(player)))


def _usage_power() -> float:
    from .stage2.game import LOOP
    return float(LOOP["usage_power"])


def _rotation(canonical: Mapping[str, Any], team_id: Any) -> list[Mapping[str, Any]]:
    # A league the app only reads (app_actions.dashboard_read_context) keeps each team's rotation: every player shown
    # asked for his own team's again, a scan of the whole league each time. Kept with the player list it was read from,
    # so a what-if league with other rosters never uses it.
    if canonical.get("_read_only_league"):
        kept = canonical.get("_playoff_rotations")
        if kept is None or kept[0] is not canonical.get("players"):
            kept = canonical["_playoff_rotations"] = (canonical.get("players"), {})
        if team_id not in kept[1]:
            kept[1][team_id] = _read_rotation(canonical, team_id)
        return kept[1][team_id]
    return _read_rotation(canonical, team_id)


def _read_rotation(canonical: Mapping[str, Any], team_id: Any) -> list[Mapping[str, Any]]:
    return sorted((p for p in canonical.get("players", []) if p.get("team_id") == team_id and not p.get("_inactive_player")),
                  key=lambda p: (-float(p.get("minutes_projection") or 0.0), str(p.get("id"))))[:ROTATION]


def team_share(canonical: dict[str, Any], player: Mapping[str, Any], cards: Mapping[str, Any] | None = None) -> float:
    """His share of his five's shots when he plays: his usage weight against four average rotation teammates'
    (minutes-weighted, the ROTATION players with the most projected minutes). 0.2 is an even share. ``cards`` (player
    id -> card) saves rebuilding cards when many players are scored."""
    get = (lambda p: cards.get(p.get("id"))) if cards is not None else (lambda p: card(canonical, p))
    me = get(player)
    if me is None:
        return 0.2
    gamma = _usage_power()
    own = me.usage ** gamma
    if not player.get("team_id"):
        return own / (own + 4.0 * LEAGUE_MATE_WEIGHT)
    weights = total = 0.0
    for mate in _rotation(canonical, player.get("team_id")):
        if mate.get("id") == player.get("id"):
            continue
        c = get(mate)
        w = float(mate.get("minutes_projection") or 0.0)
        if c is None or w <= 0:
            continue
        weights += w * c.usage ** gamma
        total += w
    mean = weights / total if total else own
    return own / (own + 4.0 * mean)


def features(canonical: dict[str, Any], player: Mapping[str, Any], cards: Mapping[str, Any] | None = None
             ) -> dict[str, float] | None:
    c = cards.get(player.get("id")) if cards is not None else card(canonical, player)
    if c is None:
        return None
    share = team_share(canonical, player, cards)
    ast = math.log(max(1e-3, c.ast_w))
    return {"share": share, "foul_s": max(0.0, c.foul_s), "three": c.three, "crash": c.reb.profile.crash, "ast_w": ast,
            "trans_pref": c.trans_pref, "off_reb": math.log(max(1e-3, c.reb.off_ability)),
            "def_reb": math.log(max(1e-3, c.reb.def_ability)), "share_x_ast": share * ast}


def kept_share(canonical: dict[str, Any], player: Mapping[str, Any], cards: Mapping[str, Any] | None = None) -> float:
    """The share of his Game Score per 36 he is expected to keep in playoff games (league about LEAGUE_KEPT)."""
    f = features(canonical, player, cards)
    if f is None:
        return LEAGUE_KEPT
    value = KEPT_FIT["intercept"] + sum(KEPT_FIT.get(k, 0.0) * v for k, v in f.items())
    return min(KEPT_RANGE[1], max(KEPT_RANGE[0], value))


def level(overall: float, kept: float, base: float = BASE) -> float:
    return base + (float(overall) - base) * kept / LEAGUE_KEPT


def playoff_level(canonical: dict[str, Any], player: Mapping[str, Any], overall: float) -> float:
    """The card's Playoff level: his displayed overall moved by the share of his game he keeps in playoff games."""
    return level(overall, kept_share(canonical, player))


AI_BASE = 52.0   # replacement level on the AI's on-court value scale (window_projection's typical tenth man)


def ai_playoff_values(canonical: dict[str, Any], on_court: Mapping[str, float], scale_values: Mapping[str, float]
                      ) -> dict[str, float]:
    """The AI's playoff value for every player in ``on_court``: ordered by Playoff level (his on-court value moved by
    the share he keeps), placed on the scale the AI's playoff rules were written for (the league's ``scale_values``,
    the playoff_translation ratings, by rank). Empty for small or rating-less leagues (callers keep the rating)."""
    players = {p.get("id"): p for p in canonical.get("players", []) if p.get("id") in on_court and p.get("team_id")}
    if len(players) < 30 or not scale_values:
        return {}
    cards = {pid: card(canonical, p) for pid, p in players.items()}
    for team_id in {p.get("team_id") for p in players.values()}:
        for mate in _rotation(canonical, team_id):
            if mate.get("id") not in cards:
                cards[mate.get("id")] = card(canonical, mate)
    # Each team's rotation is read once for all its players (a league-wide search per player).
    rosters = {"players": canonical.get("players", []), "_read_only_league": True}
    levels = {pid: level(on_court[pid], kept_share(rosters, p, cards), AI_BASE) for pid, p in players.items()}
    scale = sorted(float(v) for v in scale_values.values())
    order = sorted(levels, key=lambda pid: (levels[pid], pid))
    n, m = len(order), len(scale)
    return {pid: scale[min(m - 1, int(round(i * (m - 1) / max(1, n - 1))))] for i, pid in enumerate(order)}
