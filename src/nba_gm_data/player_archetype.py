"""A player's playstyle label: his archetype in one short phrase, named the way NBA 2K names builds (UI note 13).

The user (2026-12-11): "A playstyle label. Think of it as the player in one sentence ... It lists the kind of player a
player is in like 7 words or less. It's the player's archetype." 2K's build names (nba2klab.com/build-names lists all
858 of 2K26's) are made of words that each mean one defining thing: a core noun for what he mainly is ("Slasher",
"Sharpshooter", "Playmaker", "Rim Runner", "Lockdown Defender", "Glass Guardian"), a word in front for his next
strongest skill ("3PT Slasher", "Post-Scoring Point Center"), and a word for what he adds on defense or the glass
("2-Way", "Ball-Hawking", "Shot-Erasing", "Backline", "Glass-Cleaning", "Board-Hunting"). This module uses the same
words with the same meanings, and the same grammar: [defense word] [second skill] [core noun].

Everything comes from the inputs the engine plays with (ratings_model.effective_inputs: the 64 skills, 12 physical
families and 18 tendency families). Two kinds of number feed each word:

- skill: how good he is at it, as a league percentile (the mean percentile of the skill's inputs, over the same
  baseline league the player card's bars use);
- usage: how much he chooses to do it (his tendencies: shot mix and locations, catch or pull-up, screen choices,
  crashing, gambling, involvement), as a percentile among players of his size: guards, wings or bigs.

Usage is read within his size because every center posts and rolls more than every guard: what tells a post scorer
from a rim runner is how he plays next to other bigs. Skill is read against the whole league, so a word for quality
("Sharpshooter", "Lockdown") means the same for everyone, and a word that would flatter a player has a bar he must
clear ("Spot-Up Shooter" below it). The words in front name what is distinctive for his size, so they too are read
within his size group. The result is deterministic: the same inputs always give the same words.
"""
from __future__ import annotations

from bisect import bisect_left, bisect_right
from statistics import mean
from typing import Any, Mapping

from . import ratings_model
from .player_profile import extract, league_reference, pct_of

# ----------------------------------------------------------------------------------------------- the features

PASS_IDS = [f"F{n:02d}.{kind}" for n in range(1, 10) for kind in ("recognition", "execution")]

# Skills (and physical tools) as groups of inputs: each group's score is the mean league percentile of its inputs.
SKILL_GROUPS: dict[str, list[str]] = {
    "three": ["S01", "S02", "S03", "S09"],
    "catch_three": ["S01", "S03", "S26"],
    "pull_three": ["S02", "S09", "S18"],
    "mid": ["S04", "S05", "S06"],
    "touch": ["S10", "S11"],
    "aerial": ["S12", "S13", "P10"],
    "contact": ["S15", "S24", "P08"],
    "post": ["S21", "S22", "S23"],
    "handle": ["S16", "S17", "S18"],
    "drive": ["S19", "S20", "P05"],
    "passing": PASS_IDS,
    "cutting": ["S25", "S14"],
    "screening": ["S27", "S28"],
    "oreb": ["S29"],
    "dreb": ["S30", "S31", "S32"],
    "perimeter_d": ["S33", "S35", "S40", "P07"],
    "interior_d": ["S36", "S37", "P03"],
    "steal": ["S41", "S42", "S43"],
    "team_d": ["S38", "S39", "S44", "S46"],
    "size": ["P01", "P03"],
    "length": ["P02"],
    "mass": ["P04"],
    "strength": ["P08", "P04"],
    "speed": ["P05", "P06"],
    "agility": ["P07"],
    "vertical": ["P10"],
}


def _dist(ex: Mapping[str, Mapping[str, Any]], input_id: str) -> Mapping[str, float]:
    value = (ex.get(input_id) or {}).get("value")
    return value if isinstance(value, Mapping) else {}


def _num(ex: Mapping[str, Mapping[str, Any]], input_id: str) -> float:
    value = (ex.get(input_id) or {}).get("value")
    return float(value) if isinstance(value, (int, float)) else 0.0


def usage_values(ex: Mapping[str, Mapping[str, Any]]) -> dict[str, float]:
    """What he chooses to do, as raw shares and rates from his tendencies (placed against his size group later)."""
    t01, t02, t03, t11 = _dist(ex, "T01"), _dist(ex, "T02"), _dist(ex, "T03"), _dist(ex, "T11")
    involvement = _num(ex, "T08")
    shoot = float(t01.get("shoot", 0.0))
    return {
        "involvement": involvement,
        "three_rate": involvement * shoot * float(t02.get("three", 0.0)),
        "three_share": float(t02.get("three", 0.0)),
        "mid_rate": involvement * shoot * float(t02.get("midrange", 0.0)),
        "mid_share": float(t02.get("midrange", 0.0)),
        "rim_share": float(t02.get("rim", 0.0)),
        "drive_rate": involvement * float(t01.get("drive", 0.0)),
        "pass_rate": float(t01.get("pass", 0.0)),
        "post_rate": involvement * float(t01.get("post", 0.0)),
        "pull_up": float(t03.get("pull_up", 0.0)),
        "movement": float(t03.get("movement", 0.0)) + 0.5 * _num(ex, "T10"),
        "roll": float(t11.get("roll", 0.0)) + float(t11.get("slip", 0.0)),
        "pop": float(t11.get("pop", 0.0)),
        "cut_rate": _num(ex, "T09"),
        "crash": _num(ex, "T12"),
        "gamble": _num(ex, "T14"),
        "contact_seek": _num(ex, "T18"),
        "pace": _num(ex, "T05"),
    }


BIG_ROLES = frozenset({"Rollman", "Versatile Big"})


def size_class(position: str, size_pct: float, off_role: str | None = None) -> str:
    """guard (PG, SG), big (C; a PF his coach uses as a big, rolling or working inside; or a PF among the league's
    tallest and longest who does not shoot) or wing (the rest)."""
    pos = str(position or "").upper()
    if pos.startswith("C") or pos.endswith("-C"):
        return "big"
    if pos.startswith("PF") and (off_role in BIG_ROLES or (off_role is None and size_pct >= 85)):
        return "big"
    if pos.startswith(("PG", "SG", "G")):
        return "guard"
    return "wing"


def _pct_sorted(values: list[float], x: float) -> float:
    lo, hi = bisect_left(values, x), bisect_right(values, x)
    return 100.0 * (lo + 0.5 * (hi - lo)) / max(1, len(values))


def _raw(ex: Mapping[str, Mapping[str, Any]], ref: Mapping[str, Any]) -> dict[str, float]:
    """Skill-group league percentiles and raw usage values for one player's extracted inputs."""
    pct = {iid: pct_of(ref, iid, ex[iid]["value"]) for iid in ref["scalar_ids"] if iid in ex}
    out = {name: mean(pct[i] for i in ids if i in pct) for name, ids in SKILL_GROUPS.items()}
    out.update({f"u_{key}": value for key, value in usage_values(ex).items()})
    return out


_TABLES: dict[str, dict[str, Any]] = {}


def _tables(inputs_key: str, ref: Mapping[str, Any]) -> dict[str, Any]:
    """The baseline league's values, sorted, for the whole league and for each size group (built once per inputs
    file, like the card's own league tables)."""
    table = _TABLES.get(inputs_key)
    if table is None:
        import json
        from pathlib import Path
        from .player_profile import UNIVERSE_FILE
        universe = json.loads((Path(inputs_key).parent / UNIVERSE_FILE).read_text())
        roles = {p["id"]: p.get("primary_off_role") for p in universe.get("players", [])}
        rows = []
        for pid in ref["pids"]:
            raw = _raw(ref["ex"][pid], ref)
            rows.append((size_class(ref["position"].get(pid, ""), raw["size"], roles.get(pid)), raw))
        keys = list(rows[0][1])
        table = {"league": {key: sorted(raw[key] for _, raw in rows) for key in keys}}
        for group in ("guard", "wing", "big"):
            members = [raw for size, raw in rows if size == group]
            table[group] = {key: sorted(raw[key] for raw in members) for key in keys}
        _TABLES[inputs_key] = table
    return table


def features_from_inputs(inputs: Mapping[str, Any], ref: Mapping[str, Any], inputs_key: str,
                         position: str, off_role: str | None = None) -> dict[str, Any]:
    """{"size": size group, "f": league percentiles, "c": percentiles within his size group} (all 0-100).

    Skills in "f" are the mean league percentile of their inputs; usage in "f" is the league percentile of the raw
    value. "c" places every value (skill and usage) among the baseline players of his size group."""
    ex = {iid: extract(iid, record) for iid, record in inputs.items()}
    raw = _raw(ex, ref)
    tables = _tables(inputs_key, ref)
    size = size_class(position, raw["size"], off_role)
    league = {key: (value if not key.startswith("u_") else _pct_sorted(tables["league"][key], value))
              for key, value in raw.items()}
    group = {key: _pct_sorted(tables[size][key], value) for key, value in raw.items()}
    return {"size": size, "f": league, "c": group, "position": str(position or "")}


def _reference(active: Mapping[str, Any]) -> tuple[dict[str, Any], str] | None:
    model = active.get(ratings_model.MODEL_KEY) or {}
    if not model:
        return None
    inputs_key = model["inputs_key"]
    return league_reference(inputs_key, ratings_model._base_inputs(model)), inputs_key


def player_features(active: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """The features for a player in this league, from the inputs the engine is using now (None without them)."""
    current = ratings_model.effective_inputs(active, player_id)
    reference = _reference(active)
    if not current or reference is None:
        return None
    ref, inputs_key = reference
    player = next((p for p in active.get("players", []) if str(p.get("id")) == str(player_id)), {})
    return features_from_inputs(current, ref, inputs_key, str(player.get("position") or ""),
                                player.get("primary_off_role"))


# --------------------------------------------------------------------------------------------- the vocabulary

def _w(values: Mapping[str, float], **weights: float) -> float:
    total = sum(weights.values())
    return sum(values[key] * weight for key, weight in weights.items()) / total


def offense_cores(feat: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Every offensive core noun he qualifies for, with a score (0-100ish) for how well it describes him.

    Scores blend skill (league) with usage (his size group); "family" keeps the front word from repeating the
    core's own skill."""
    f, c, size = feat["f"], feat["c"], feat["size"]
    cores: list[dict[str, Any]] = []

    def add(key, family, score, noun, why):
        cores.append({"key": key, "family": family, "score": round(score, 3), "noun": noun, "why": why})

    if size != "big" and min(f["passing"], f["handle"]) >= 85 and max(f["three"], f["mid"]) >= 90 and c["u_involvement"] >= 85:
        add("engine", "playmaking", _w({**f, **{"inv": c["u_involvement"]}}, passing=1, handle=1, three=0.5, mid=0.5, inv=1) + 6,
            "Offensive Engine", "runs the offense: an elite passer, ball handler and shooter with the ball in his hands")
    three_level = min(f["three"], f["mid"], f["touch"]) >= 80 and c["u_involvement"] >= 70 and c["u_mid_share"] >= 35
    if three_level:
        add("three_level", "scoring", _w({**f, "inv": c["u_involvement"]}, three=1, mid=1, touch=1, inv=1) + (3 if size != "big" else -2),
            "3-Level Scorer", "scores from three, the midrange and at the rim, and looks for his shot")
    # Shooting.
    if size == "big":
        if f["three"] >= 55 and c["u_three_rate"] >= 70:
            pick_pop = c["u_pop"] >= 85 and f["three"] >= 70
            noun = "Pick & Popper" if pick_pop else ("Stretch Four" if feat["position"].upper().startswith("PF") else "Stretch Five")
            add("stretch", "shooting", _w({**c, "three_l": f["three"]}, three_l=0.4, u_three_rate=0.4, u_pop=0.2), noun,
                "a big who spaces the floor: shoots threes" + (", popping off screens" if pick_pop else ""))
    else:
        shooter = _w({**f, "rate": c["u_three_rate"]}, three=0.45, catch_three=0.2, rate=0.35)
        if f["three"] >= 80 and c["u_movement"] >= 85:
            add("shooter", "shooting", shooter, "Off-Screen Shooter", "an elite three-point shooter who shoots on the move")
        elif f["three"] >= 80 and c["u_three_rate"] >= 55:
            add("shooter", "shooting", shooter, "Sharpshooter", "an elite three-point shooter who takes a lot of them")
        elif f["three"] >= 62 and c["u_three_rate"] >= 75 and c["u_involvement"] >= 75:
            add("shooter", "shooting", shooter - 4, "3PT Shot Hunter", "hunts threes, on the catch and off the dribble")
        elif f["three"] >= 40 and c["u_three_share"] >= 50 and c["u_involvement"] < 75:
            add("shooter", "shooting", shooter - 6, "Spot-Up Shooter", "spaces the floor and shoots threes on the catch")
    # Creating his own shot off the dribble.
    if size != "big" and f["handle"] >= 70 and max(f["pull_three"], f["mid"]) >= 70:
        add("creator", "creation", _w({**f, "pull": c["u_pull_up"], "inv": c["u_involvement"]},
                                      handle=0.35, pull_three=0.15, mid=0.15, pull=0.2, inv=0.15),
            "Shot Creator", "makes his own shot off the dribble")
    # Midrange.
    if f["mid"] >= 80 and c["u_mid_share"] >= 75 and not three_level:
        add("midrange", "midrange", _w({"mid": f["mid"], "share": c["u_mid_share"]}, mid=0.5, share=0.5),
            "Mid-Range Menace", "lives in the midrange")
    # Playmaking.
    if size == "big":
        if f["passing"] >= 75 and c["passing"] >= 90:
            add("playmaker", "playmaking", _w({**c, "pl": f["passing"]}, passing=0.5, pl=0.25, u_pass_rate=0.25) + 5,
                "Point Center" if not feat["position"].upper().startswith("PF") else "Point Four",
                "a big the offense runs through as a passer")
    elif f["passing"] >= 80:
        add("playmaker", "playmaking", _w({**f, "rate": c["u_pass_rate"]}, passing=0.55, handle=0.2, rate=0.25),
            "Playmaker" if size == "guard" else "Point Forward", "a passer the offense runs through")
    elif f["passing"] >= 62 and c["u_pass_rate"] >= 65:
        add("playmaker", "playmaking", _w({**f, "rate": c["u_pass_rate"]}, passing=0.55, handle=0.2, rate=0.25) - 6,
            "Table Setter", "keeps the ball moving with the simple, right pass")
    # Finishing.
    driving_big = size == "big" and f["drive"] >= 75 and c["u_drive_rate"] >= 85
    if size != "big" or driving_big:
        slasher = _w({**f, "rate": c["u_drive_rate"]}, drive=0.35, touch=0.25, speed=0.15, rate=0.25)
        if f["drive"] >= 60 and c["u_drive_rate"] >= 55:
            add("slasher", "finishing", slasher, "Slasher", "attacks the rim off the dribble")
        if c["strength"] >= 85 and f["contact"] >= 80 and c["u_contact_seek"] >= 60 and c["u_drive_rate"] >= 70:
            add("bulldozer", "finishing", _w({**f, "seek": c["u_contact_seek"], "rate": c["u_drive_rate"]},
                                             contact=0.3, strength=0.25, seek=0.2, rate=0.25),
                "Bulldozer", "powers through contact on his way to the rim")
    if size == "big":
        runner = _w(c, aerial=0.3, u_roll=0.35, u_rim_share=0.2, u_cut_rate=0.15)
        lob = c["aerial"] >= 85 and c["vertical"] >= 70
        add("rim_runner", "finishing", runner, "Lob Threat" if lob else "Rim Runner",
            "rolls to the rim and finishes above it" if lob else "rolls to the rim and finishes plays")
        if c["strength"] >= 75 and c["contact"] >= 75 and c["u_involvement"] >= 50:
            add("power", "finishing", _w(c, contact=0.4, strength=0.3, u_contact_seek=0.3) - 3, "Power Finisher",
                "finishes through contact around the basket")
    # Role players: the energy and off-ball words.
    if size != "guard" and c["oreb"] >= 90 and c["u_crash"] >= 85 and f["oreb"] >= 70:
        add("putback", "glass", _w(c, oreb=1, u_crash=1) - 14, "Putback Pro", "crashes the offensive glass for second chances")
    if size != "big" and f["cutting"] >= 55 and c["u_cut_rate"] >= 75:
        add("cutter", "finishing", _w({"cut": f["cutting"], "rate": c["u_cut_rate"]}, cut=1, rate=1) - 10, "Cutter",
            "scores off the ball, cutting behind the defense")
    # Post.
    post_game = (c["u_post_rate"] >= 85 and c["post"] >= 70 and c["u_involvement"] >= 70) if size == "big" else (
        size == "wing" and c["u_post_rate"] >= 92 and c["post"] >= 85)
    if post_game:
        add("post", "post", _w(c, post=0.4, u_post_rate=0.6), "Post Bully" if c["strength"] >= 85 else "Post Scorer",
            "scores with his back to the basket" + (", through contact" if c["strength"] >= 85 else ""))
    return cores


def defense_cores(feat: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Defensive core nouns (for a player whose defense or rebounding defines him more than his offense)."""
    f, c, size = feat["f"], feat["c"], feat["size"]
    cores: list[dict[str, Any]] = []

    def add(key, score, noun, why):
        cores.append({"key": key, "family": "defense", "score": round(score, 3), "noun": noun, "why": why})

    perim, steal = f["perimeter_d"], f["steal"]
    if size != "big":
        if perim >= 85 and steal >= 88:
            add("clamp_thief", _w(f, perimeter_d=1, steal=1), "Clamp Thief", "locks up ball handlers and takes the ball away")
        elif perim >= 85:
            add("lockdown", perim, "Lockdown Defender", "shuts down the man in front of him")
        if 72 <= perim < 85:
            add("perimeter", perim - 8, "Perimeter Defender", "a solid defender on the perimeter")
        if perim >= 78 and f["interior_d"] >= 78 and size == "wing":
            add("versatile", _w(f, perimeter_d=1, interior_d=1) - 2, "Versatile Defender", "guards every position, outside and in")
        if steal >= 90 and c["u_gamble"] >= 70 and perim < 85:
            add("ball_hawk", _w({**f, "gamble": c["u_gamble"]}, steal=1, gamble=0.5), "Ball Hawk",
                "jumps passing lanes and pokes balls loose")
        if c["dreb"] >= 92:
            noun = "Lock & Board" if perim >= 80 else "Board Enforcer"
            add("boards", _w({**c, "perim": perim}, dreb=1, perim=0.5 if perim >= 80 else 0.0001), noun,
                "defends and ends the play with the rebound" if perim >= 80 else "owns the defensive glass for his size")
    else:
        if c["interior_d"] >= 70 and c["dreb"] >= 70:
            add("glass_guardian", _w(c, interior_d=1, dreb=1), "Glass Guardian", "protects the rim and owns the defensive glass")
        if c["interior_d"] >= 75:
            add("rim_protector", c["interior_d"] - 3, "Rim Protector", "protects the rim")
        if c["dreb"] >= 85:
            add("boards", c["dreb"] - 4, "Board Enforcer", "owns the defensive glass")
        if c["perimeter_d"] >= 85 and c["interior_d"] >= 60:
            add("versatile", _w(c, perimeter_d=1, interior_d=1), "Versatile Defender", "a big who can switch onto guards")
    return cores


def defense_prefixes(feat: Mapping[str, Any]) -> list[tuple[float, str, str]]:
    """The words in front naming what he adds on defense or the glass, for offense-first players. Each has a bar (a
    percentile within his size group); the one he clears by the most is used."""
    c, size = feat["c"], feat["size"]
    found = []
    if c["perimeter_d"] >= 85:
        bonus = 4.0 if feat["f"]["perimeter_d"] >= 85 else 0.0
        found.append((c["perimeter_d"] - 85 + bonus, "2-Way", "a real defender on the perimeter too"))
    if c["steal"] >= 90:
        found.append((c["steal"] - 90, "Ball-Hawking", "jumps passing lanes and pokes balls loose"))
    if c["interior_d"] >= 85 and (size == "big" or feat["f"]["interior_d"] >= 80):
        word = "Backline" if size == "big" else "Shot-Erasing"
        found.append((c["interior_d"] - 85, word, "anchors the defense at the rim" if size == "big" else "blocks and alters shots"))
    if c["dreb"] >= 90:
        found.append((c["dreb"] - 90, "Glass-Cleaning", "an elite defensive rebounder for his size"))
    if c["oreb"] >= 88 and c["u_crash"] >= 75:
        found.append((min(c["oreb"] - 88, c["u_crash"] - 75), "Board-Hunting", "crashes the offensive glass"))
    return sorted(found, key=lambda item: (-item[0], item[1]))


def offense_modifier(core: Mapping[str, Any], second: Mapping[str, Any] | None, feat: Mapping[str, Any]) -> tuple[str, str] | None:
    """The front word naming his second offensive skill (by that skill's family)."""
    if second is None:
        return None
    f, size, family = feat["f"], feat["size"], second["family"]
    if family == "shooting":
        if size == "big" or core["key"] in {"rim_runner", "power", "post", "glass_guardian", "rim_protector", "boards"}:
            return ("Stretch", "stretches the floor with his shooting")
        return ("3PT", "a three-point threat")
    if family == "midrange":
        return ("Mid-Post", "scores from the midrange too") if core["family"] == "post" else ("Mid-Range", "a midrange scorer")
    if family == "scoring":
        return ("3-Level", "scores from three, the midrange and at the rim")
    if family == "creation":
        return ("Shot-Creating", "makes his own shot")
    if family == "playmaking":
        return ("Playmaking", "a real passer")
    if family == "post":
        return ("Post-Scoring", "scores in the post")
    if family == "finishing":
        if second["key"] == "rim_runner":
            return ("Rim-Running", "rolls hard to the rim")
        if second["key"] in {"bulldozer", "power"}:
            return ("Bulldozing" if size != "big" else "Power-Finishing", "finishes through contact")
        if f["aerial"] >= 85:
            return ("High-Flying", "finishes above the rim")
        return ("Slashing", "attacks the rim off the dribble")
    return None


# A player who clears no bar is named by his strongest area for his size, in the plainer words (mostly young players
# whose skills have not separated yet).
FALLBACK_WORDS = (
    ("three", "shooting", "Spot-Up Shooter", "his three is the strongest part of his game so far"),
    ("drive", "finishing", "Slasher", "attacking the rim is the strongest part of his game so far"),
    ("passing", "playmaking", "Table Setter", "passing is the strongest part of his game so far"),
    ("perimeter_d", "defense", "Perimeter Defender", "perimeter defense is the strongest part of his game so far"),
    ("cutting", "finishing", "Cutter", "cutting off the ball is the strongest part of his game so far"),
    ("oreb", "glass", "Putback Pro", "offensive rebounding is the strongest part of his game so far"),
    ("mid", "midrange", "Mid-Range Shooter", "his midrange shot is the strongest part of his game so far"),
)
BIG_FALLBACK_WORDS = (
    ("aerial", "finishing", "Rim Runner", "finishing at the rim is the strongest part of his game so far"),
    ("interior_d", "defense", "Rim Protector", "protecting the rim is the strongest part of his game so far"),
    ("dreb", "defense", "Board Enforcer", "rebounding is the strongest part of his game so far"),
    ("three", "shooting", "Stretch Big", "his three is the strongest part of his game so far"),
    ("passing", "playmaking", "Passing Big", "passing is the strongest part of his game so far"),
)


def fallback_core(feat: Mapping[str, Any]) -> dict[str, Any]:
    c, size = feat["c"], feat["size"]
    words = BIG_FALLBACK_WORDS if size == "big" else FALLBACK_WORDS
    # Offensive rebounding is a narrower identity: it names him only when it clearly leads.
    key, family, noun, why = max(words, key=lambda item: (c[item[0]] - (25 if item[0] == "oreb" else 0), item[0]))
    if c[key] < 55:
        return {"key": "role", "family": "role", "score": 0.0,
                "noun": {"guard": "Combo Guard", "wing": "Utility Wing", "big": "Backup Big"}[size],
                "why": "no single skill stands out yet"}
    return {"key": f"lean_{key}", "family": family, "score": 0.0, "noun": noun, "why": why}


SECOND_MIN = 65.0           # a second skill must reach this score to be named
DEFENSE_FIRST_MARGIN = 3.0  # how much a defensive identity must beat his offensive one


def _excluded_pair(core: Mapping[str, Any], other: Mapping[str, Any]) -> bool:
    """Second skills that repeat what the core already says."""
    if other["family"] == core["family"]:
        return True
    if core["key"] in {"three_level"} and other["family"] in {"shooting", "midrange", "creation"}:
        return True
    if core["key"] == "engine" and other["family"] in {"creation", "shooting", "midrange"}:
        return True
    if core["family"] == "shooting" and other["family"] == "midrange":
        return True
    return False


def classify(feat: Mapping[str, Any]) -> dict[str, Any]:
    """The label for one player's features: {"label", "words": [{"word", "meaning"}], "side", "size"}."""
    f, c, size = feat["f"], feat["c"], feat["size"]
    offense = sorted(offense_cores(feat), key=lambda core: (-core["score"], core["key"]))
    defense = sorted(defense_cores(feat), key=lambda core: (-core["score"], core["key"]))
    if not offense:
        offense = [fallback_core(feat)]
    best_off = offense[0]
    # A player who rarely touches the ball is defined less by his offense.
    off_weight = 0.85 + 0.15 * min(1.0, c["u_involvement"] / 50.0)
    defense_first = (bool(defense) and c["u_involvement"] < 85
                     and defense[0]["score"] >= best_off["score"] * off_weight + DEFENSE_FIRST_MARGIN)
    words: list[dict[str, str]] = []
    if defense_first:
        core = defense[0]
        shooting = next((item for item in offense if item["family"] == "shooting"), None)
        perimeter = core["key"] in {"clamp_thief", "lockdown", "versatile", "ball_hawk"} and size != "big"
        if perimeter and shooting and f["three"] >= 55 and shooting["score"] >= SECOND_MIN - 8 and c["u_involvement"] < 75:
            # The 3-and-D player: a perimeter stopper who spaces the floor.
            if f["steal"] >= 88:
                words.append({"word": "Ball-Hawking", "meaning": "jumps passing lanes and pokes balls loose"})
            elif c["interior_d"] >= 85 and f["interior_d"] >= 80:
                words.append({"word": "Shot-Erasing", "meaning": "blocks and alters shots"})
            words.append({"word": "3 & D Guard" if size == "guard" else "3 & D Wing",
                          "meaning": "a perimeter stopper who spaces the floor with his three"})
        else:
            second = next((item for item in offense if item["score"] >= SECOND_MIN and item["key"] not in {"role"}
                           and item["family"] != "glass"
                           and item["noun"] != "Table Setter"), None)
            if core["key"] == "rim_protector" and second and second["family"] in {"finishing", "post", "playmaking"}:
                # 2K's grammar for a rim-protecting big: "Backline" in front of what he does on offense.
                words.append({"word": "Backline", "meaning": "anchors the defense at the rim"})
                words.append({"word": second["noun"], "meaning": second["why"]})
            elif core["key"] == "rim_protector" and second and second["family"] == "shooting":
                words.append({"word": "Stretch Anchor", "meaning": "protects the rim and stretches the floor with his shooting"})
            else:
                mod = offense_modifier(core, second, feat) if second else None
                if mod:
                    words.append({"word": mod[0], "meaning": mod[1]})
                words.append({"word": core["noun"], "meaning": core["why"]})
    else:
        core = best_off
        second = next((item for item in offense[1:] if item["score"] >= SECOND_MIN and not _excluded_pair(core, item)
                       and item["noun"] != "Table Setter"), None)
        if core["key"] == "playmaker" and size == "big" and min(f["three"], f["mid"], f["touch"]) >= 80:
            second = {"key": "three_level", "family": "scoring", "noun": "", "score": 0.0}
        prefix = [item for item in defense_prefixes(feat) if not (core["key"] == "putback" and item[1] == "Board-Hunting")]
        if prefix:
            words.append({"word": prefix[0][1], "meaning": prefix[0][2]})
        mod = offense_modifier(core, second, feat)
        noun = core["noun"]
        if mod and mod[0] == "Mid-Post":
            noun = noun.replace("Post ", "")   # "Mid-Post Scorer", "Mid-Post Bully"
        if mod:
            words.append({"word": mod[0], "meaning": mod[1]})
        words.append({"word": noun, "meaning": core["why"]})
    return {"label": " ".join(item["word"] for item in words), "words": words,
            "side": "defense" if defense_first else "offense", "size": size}


def player_archetype(active: Mapping[str, Any], player_id: str) -> dict[str, Any] | None:
    """The playstyle label for a player in this league, or None when the league has no inputs for him."""
    feat = player_features(active, player_id)
    return classify(feat) if feat else None
