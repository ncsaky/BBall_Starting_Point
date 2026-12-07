"""The play-in and playoffs' own game (RATINGS-PLAYTEST-1202): the same for every player, set from real games.

Stage 2 played a playoff game exactly like a regular-season game between the same two teams (two ten-season runs,
1,793 playoff games against 10,720 regular-season games between that season's playoff teams: pace, scoring, fouls and
assists all within half a point). Real playoffs differ. 2025-26 ESPN team box scores, 73 playoff games against 338
regular-season games between the 16 playoff teams (the same level of opponent), with bootstrap standard errors:

    possessions a game      -2.5 (0.7)     free throws per 100   +1.8 (0.6)    assists per 100       -1.7 (0.4)
    points per 100          -2.9 (1.1)     fouls called per 100  +2.5 (0.4)    fast-break pts / 100  -2.2 (0.5)
    true shooting           -1.3 pts (0.6) two-point %           -1.8 (0.7)    free-throw %          -1.5 (0.9)
    turnovers, steals, offensive rebounds, three-point share: no clear change.

The same players' playoff lines against their own regular seasons, 2013-14 to 2025-26, agree on the direction every
season: fouls up 2.8 per 100 (all 13 seasons up), assists down 2.6, free-throw % down 1.2, free throws per shot about
level (+0.005). So the whistle does not get swallowed in the totals: more fouls are called, mostly away from the shot
(free throws per shot barely move while fouls rise), the game slows down, runs out less, moves the ball less and
shoots worse.

The knobs (scripts/research/s2_playoff_fit.py set them so Stage 2's playoff-minus-regular differences match the real
ones on the 2025-26 games between playoff teams; ``SHIFTS`` below): half-court possessions a little longer, fewer
transition chances, a league-wide shot-making and free-throw shift, more non-shooting fouls, fewer assisted baskets.
Each team gets the same change, so who wins is decided as before; only the kind of game changes.

Result (600 games each way, playoff minus regular season; real 2025-26 in brackets): possessions -2.5 (-2.5), points
per 100 -2.0 (-2.9, standard error 1.1), true shooting -1.2 points (-1.3), fouls per 100 +2.6 (+2.5), free throws per
shot +.012 (+.024 in 2025-26, +.005 over 13 seasons), free-throw % -1.5 (-1.5), assists per 100 -2.0 (-1.7; -2.6 over
13 seasons). Before: every difference within 0.1.

Kinds of players (PLAYOFF-TRANSLATE, 2026-12-07): defenses key on the main options and the whistle is tighter on
contact plays and on heavy foul-drawers, so styles translate differently (the style terms in SHIFTS); no player gets
a personal playoff change.

Per-player playoff changes were tried and dropped (user, 2026-12-02: too little data). Measured over the 2025-26
season against the 16 playoff teams instead, a player's own scoring gap against good teams does not repeat at all
(odd against even games: correlation -0.03 for points, 0.00 for free throws, 197 players), so every player gets the
same playoff game.
"""
from __future__ import annotations

from typing import Any, Mapping

from .game import LOOP

TRANSITION_KEYS = ("trans_dreb", "trans_steal", "trans_made", "trans_dead")
SHIFTS: dict[str, tuple[str, float]] = {
    "hc_mean": ("add", 0.35),          # seconds on the half-court mean: slower, set play
    **{k: ("mul", 0.85) for k in TRANSITION_KEYS},   # fewer fast breaks
    "make_level": ("add", 0.05),       # shot-making (make log-odds, every shot; -0.035 before the style terms, which
                                       # take their own share: po_three, po_key, po_draw_make)
    "ft_level": ("add", -0.015),       # free-throw make chance
    "ns_per_poss": ("mul", 1.45),      # non-shooting fouls called
    "ast_scale": ("mul", 0.93),        # assisted share of made baskets
    # Style terms (PLAYOFF-TRANSLATE, user 2026-12-07): kinds of players change differently in real playoffs
    # (scripts/research/playoff_style_effects.py: 783 player-seasons 2013-14 to 2025-26, style from other seasons, held
    # out by season). Set with s2_player_playoff_change.py + s2_style_effects.py (three Azure rounds) so Stage 2's group
    # effects come near the real ones (per standard step of the style, Game Score per 36; engine / real):
    #   heavy ball use -0.46 / -0.63 (scoring -2.9% / -3.0%); offensive rebounding -0.33 / -0.47;
    #   three-point share -0.28 / -0.38; free-throw drawing -0.14 / -0.31 (true shooting -0.38 / -0.67);
    #   passing -0.07 / +0.17 (not reproduced: no clean mechanism). make_level above is moved with po_three so league
    #   playoff shooting stays at the real level.
    "po_key": ("add", 1.6),            # make log-odds per point of shot share above an even fifth: defenses key on stars
    "po_drive_foul": ("add", -0.1),    # shooting fouls on drives and post-ups (log-odds): a tighter whistle on contact
    "po_draw_foul": ("add", 0.6),      # share of a foul-drawer's own shooting-foul edge the playoff whistle takes back
    "po_crash": ("add", 2.75),         # offensive rebounds moved away from heavy crashers (team total unchanged)
    "po_three": ("add", 0.18),         # tougher closeouts: make log-odds on three-point shots
    "po_draw_make": ("add", 0.6),      # drives and post-ups: make log-odds per point of the shooter's foul-drawing edge
}


def playoff_loop(loop: Mapping[str, Any] | None = None, shifts: Mapping[str, tuple[str, float]] | None = None) -> dict:
    """The loop settings for a play-in or playoff game: the regular-season settings (LOOP with any overrides) moved
    by ``shifts``."""
    base = dict(LOOP, **(loop or {}))
    out = dict(loop or {})
    for key, (how, amount) in (SHIFTS if shifts is None else shifts).items():
        out[key] = base[key] + amount if how == "add" else base[key] * amount
    return out
