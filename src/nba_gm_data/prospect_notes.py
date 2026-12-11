"""Scouts' notes for generated draft prospects: the "Scouts like" and "Concerns" lines on the prospect card.

Real prospects carry paraphrased public scouting notes (real_prospects.py). A generated prospect gets the same kind of
short notes, read from the ratings your scouts have revealed on his card: each rating is compared with the league
average at his position, and the notes name what stands out most above and below his own level, one note per part of
the game. Size for his position and his age add a note where they matter. With little scouting there is little to say.

Display only: the notes read the card's numbers and change nothing in the game. Wording variants are chosen from the
prospect's id (a hash, not the game's random numbers), so a prospect always reads the same.
"""

from __future__ import annotations

import zlib
from typing import Any

# Each rating's part of the game: at most one note per part, so the notes cover different things.
FAMILIES: dict[str, str] = {
    "shooting": "shooting", "release": "shooting", "range": "shooting", "spacing": "shooting",
    "creation": "creation", "handle": "creation", "versatility": "creation",
    "passing": "passing", "iq": "feel", "playoff": "feel",
    "rim_pressure": "rim", "athleticism": "athleticism", "lateral_agility": "feet",
    "defense": "defense", "def_effort": "defense", "screen_nav": "defense", "scheme_iq": "defense", "steal": "hands",
    "block": "rim_protection", "rim_deterrence": "rim_protection",
    "rebounding": "rebounding", "oreb": "rebounding", "stamina": "motor", "portability": "fit",
}

STRENGTHS: dict[str, tuple[str, ...]] = {
    "shooting": ("shooting touch", "catch-and-shoot jumper", "pure stroke"),
    "release": ("quick release", "compact shooting motion"),
    "range": ("deep range", "range beyond the arc"),
    "spacing": ("floor spacing", "shooting off movement"),
    "creation": ("creates his own shot", "scoring off the dribble", "shot creation"),
    "handle": ("tight handle", "change of pace off the dribble"),
    "versatility": ("three-level scoring", "scores in a variety of ways"),
    "passing": ("court vision", "passing on the move", "pick-and-roll reads"),
    "iq": ("feel for the game", "makes the right play"),
    "playoff": ("poise late in games", "comfortable in big moments"),
    "rim_pressure": ("gets downhill", "attacks the rim", "finishing at the rim"),
    "athleticism": ("explosive leaper", "vertical pop", "fluid athlete"),
    "lateral_agility": ("quick feet", "lateral quickness"),
    "defense": ("on-ball defense", "defensive instincts"),
    "def_effort": ("competes on defense", "defensive motor"),
    "screen_nav": ("fights through screens", "navigates screens"),
    "scheme_iq": ("team defense reads", "rotates on time"),
    "steal": ("active hands", "jumps passing lanes"),
    "block": ("shot blocking", "times blocks well"),
    "rim_deterrence": ("rim protection", "protects the paint"),
    "rebounding": ("rebounding", "cleans the glass"),
    "oreb": ("offensive rebounding", "second-chance points"),
    "stamina": ("motor", "plays hard every possession"),
    "portability": ("fits any lineup", "plays well off others"),
}

CONCERNS: dict[str, tuple[str, ...]] = {
    "shooting": ("jump shot", "shooting consistency", "needs a reliable jumper"),
    "release": ("slow release", "long shooting motion"),
    "range": ("limited range", "shooting range"),
    "spacing": ("spacing the floor", "off-ball shooting"),
    "creation": ("creating his own shot", "limited shot creation"),
    "handle": ("loose handle", "ball security"),
    "versatility": ("one-dimensional scorer", "limited scoring package"),
    "passing": ("decision-making", "vision as a passer"),
    "iq": ("feel for the game", "half-court decisions"),
    "playoff": ("fades in big moments", "late-game decisions"),
    "rim_pressure": ("finishing through contact", "getting to the rim"),
    "athleticism": ("average athlete", "lacks burst"),
    "lateral_agility": ("lateral quickness", "staying in front"),
    "defense": ("defense", "on-ball defense"),
    "def_effort": ("defensive effort", "engagement on defense"),
    "screen_nav": ("navigating screens", "dies on screens"),
    "scheme_iq": ("team defense", "rotations"),
    "block": ("rim protection",),
    "rim_deterrence": ("rim protection", "protecting the paint"),
    "rebounding": ("rebounding", "boxing out"),
    "stamina": ("conditioning", "motor"),
    "portability": ("needs the ball", "fit next to stars"),
}

GUARDS, BIGS = {"PG", "SG"}, {"PF", "C"}
# Heights (inches) below which scouts call him small for his spot, and above which his size is a plus.
SMALL_AT = {"guard": 74, "wing": 77, "big": 80}
BIG_AT = {"guard": 78, "wing": 81, "big": 84}
STANDS_OUT = 2.5     # rating points away from his own level before a scout mentions it
MOST_NOTES = 3
FEWEST_NOTES = 2     # his best two and worst two parts of the game are named even when nothing stands far out


def _variant(prospect_id: str, key: str, options: tuple[str, ...]) -> str:
    return options[zlib.crc32(f"{prospect_id}:{key}".encode()) % len(options)]


def _role(position: Any) -> str:
    parts = [part.strip() for part in str(position or "").upper().replace("-", "/").split("/") if part.strip()]
    first = parts[0] if parts else ""
    return "guard" if first in GUARDS else "big" if first in BIGS else "wing"


def generated_scouting_notes(
    prospect: dict[str, Any], ratings: dict[str, Any], reference: dict[str, Any],
) -> dict[str, list[str]]:
    """Strengths and concerns for a prospect from his revealed card ratings, each against his position's average."""
    prospect_id = str(prospect.get("id") or prospect.get("prospect_id") or prospect.get("name") or "")
    gaps: dict[str, float] = {}
    for key, value in (ratings or {}).items():
        try:
            gaps[key] = float(value) - float(reference[key])
        except (KeyError, TypeError, ValueError):
            continue
    strengths: list[str] = []
    concerns: list[str] = []
    if gaps:
        # Against his own level: a teenager sits below NBA averages almost everywhere, so what scouts single out is
        # what stands above or below the rest of his game.
        level = sum(gaps.values()) / len(gaps)
        relative = sorted(((gap - level, key) for key, gap in gaps.items()), reverse=True)
        # Nothing far from his level still leaves his best and worst part of the game to name.
        used: set[str] = set()
        for edge, key in relative:
            if len(strengths) >= MOST_NOTES or edge <= 0 or (edge < STANDS_OUT and len(strengths) >= FEWEST_NOTES):
                break
            family = FAMILIES.get(key, key)
            if family in used or key not in STRENGTHS:
                continue
            used.add(family)
            strengths.append(_variant(prospect_id, f"like:{key}", STRENGTHS[key]))
        used = set()
        for edge, key in reversed(relative):
            if len(concerns) >= MOST_NOTES or edge >= 0 or (edge > -STANDS_OUT and len(concerns) >= FEWEST_NOTES):
                break
            family = FAMILIES.get(key, key)
            if family in used or key not in CONCERNS:
                continue
            used.add(family)
            concerns.append(_variant(prospect_id, f"concern:{key}", CONCERNS[key]))
    role = _role(prospect.get("position"))
    try:
        height = float(prospect.get("height_inches") or 0)
    except (TypeError, ValueError):
        height = 0
    if height and height < SMALL_AT[role]:
        concerns.insert(0, f"small for a {role}" if role != "big" else "undersized for the frontcourt")
    elif height and height >= BIG_AT[role]:
        strengths.insert(0, f"size for a {role}" if role != "big" else "size and length inside")
    try:
        age = float(prospect.get("age") or 0)
    except (TypeError, ValueError):
        age = 0
    if age and age < 19:
        strengths.append("young for the class")
    elif age >= 22:
        concerns.append("older prospect")
    return {"strengths": strengths[:MOST_NOTES + 1], "weaknesses": concerns[:MOST_NOTES + 1]}
