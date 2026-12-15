"""Five on the floor: who does what for whom, from the game's own rules (PASS 5, Dec 15).

The read behind Your Team's Fit checkbox, the constellation, the player card's Team Fit page, the Trade Room and free
agency. Three layers, kept apart and labelled:

- Links (pair effects): one named player changes a named teammate's possessions through a rule the Stage 2 engine
  really applies (docs/agents/tasks/offer-proto-1215-fit-engine.md). Four colours:
  Complement (he creates a chance for him: ball screens, open rolls off a pull-up handler, drawing their best on-ball
  defender), Cover (he takes their top scorer so a weaker defender guards someone easier), Overlap (two players doing
  the same job with diminishing returns: two rim protectors, two heavy defensive rebounders) and Competition (two players
  who both want a large share of the shots; shared demand, not a verdict).
  Team-wide skills (creation, three-point spacing, rim protection, pace) enter the engine as five-man averages or the
  five's best: they are never drawn as a link between two players.
- Notes for a five: the few team-level facts that stand out for these five (who takes the shots, who anchors the rim,
  who takes their top scorer, three-point threat and creation against typical fives), only when they are unusual. A
  preview against the GM's own five adds what changes: three-point threat against creation, and how much of the
  offense the players who stay carry. No grades, no predictions, no verdict on which five is better.
- Roles: what one player does with the ball and on defense, read from the inputs the engine uses (his half-court shot
  mix, screens, rim protection, containment, rebounding), compared with players of his size. A scouting read of
  ratings and tendencies, labelled so.

Nothing here changes how the game plays.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Mapping

from . import pair_fit as PF
from .stage2 import matchups as M
from .stage2.cards import KIND_INDEX, card_for, flat_for_player, means_for

CATS = ("Complement", "Cover", "Overlap", "Competition")
KIND_CAT = {"screens": 0, "roll": 0, "stopper": 0, "cover": 1, "rim_overlap": 2, "share": 3}
KIND_SIDE = {"screens": "off", "roll": "off", "stopper": "off", "share": "off", "cover": "def", "rim_overlap": "def"}
KIND_NAME = {"screens": "Ball screens", "roll": "Pick and roll", "stopper": "Drawing their stopper", "cover": "Toughest matchup",
             "rim_overlap": "Two rim protectors", "share": "Shot demand"}
SYMMETRIC = {"share", "rim_overlap"}
# Not drawn: two strong defensive rebounders. The rebounding rule does share boards among the five, but over every five
# of a real roster the overlap was at most 0.3% of defensive rebounds (PASS 5 check, Dec 15), too small to name.

HALF = tuple(range(11))
THREES = tuple(KIND_INDEX[k] for k in ("three_corner", "three_catch", "three_pull"))
PULLS = tuple(KIND_INDEX[k] for k in ("short_jumper", "mid_pull", "three_pull"))
DRIVES = tuple(KIND_INDEX[k] for k in ("rim_drive", "floater"))
POST = (KIND_INDEX["hook"],)
ROLLCUT = tuple(KIND_INDEX[k] for k in ("rim_finish", "short_finish"))


def _menu(card) -> list[float]:
    total = sum(card.menu[i] for i in HALF) or 1.0
    return [card.menu[i] / total for i in HALF]


def traits(card) -> dict[str, float]:
    """The individual inputs the engine reads, as single numbers (pair_fit's nine plus shot mix, screens, defense and
    rebounding)."""
    out = PF._traits(card)
    m = _menu(card)
    out.update({
        "three": sum(m[i] for i in THREES), "pullup": sum(m[i] for i in PULLS), "drive": sum(m[i] for i in DRIVES),
        "post": sum(m[i] for i in POST), "rollcut": sum(m[i] for i in ROLLCUT),
        "screen_q": card.screen_q, "onball_d": card.onball_d, "post_d": card.post_d,
        "dreb": card.reb.def_ability, "oreb": card.reb.off_ability * card.reb.profile.crash,
    })
    return out


_LADDERS: dict[str, Any] = {}


def ladders(root: Path) -> dict[str, dict[str, list[float]]]:
    """Each trait's sorted values over the league's rotation players (1,000+ real 2025-26 minutes): "all" and by size
    group (guard / wing / big), for percentiles."""
    key = str(root)
    if key in _LADDERS:
        return _LADDERS[key]
    import json
    from .stage2.cards import build_card
    from .stage2.game_contexts import GENERIC, league_flat_inputs
    flats, means = league_flat_inputs(root), means_for(root)
    try:
        targets = json.loads((Path(root) / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    except (OSError, ValueError, KeyError):
        targets = {}
    out: dict[str, dict[str, list[float]]] = {}
    for pid, flat in flats.items():
        if pid == GENERIC or float((targets.get(pid) or {}).get("minutes") or 0) < 1000:
            continue
        h = float(flat.get("P01", 200.0))
        g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
        for name, v in traits(build_card(pid, pid, flat, means, g)).items():
            out.setdefault("all", {}).setdefault(name, []).append(v)
            out.setdefault(g, {}).setdefault(name, []).append(v)
    for table in out.values():
        for values in table.values():
            values.sort()
    _LADDERS[key] = out
    return out


def league_spread(root: Path, active: Mapping[str, Any]) -> dict[str, list[float]]:
    """The five-man averages of three-point threat and creation over the fives this league's teams play: every five of
    each team's eight players with the most planned minutes (at most three guards or three bigs, at least one big, as
    coaches play), sorted. Built from the save's own players each time (about 0.15 s), so "most fives" means this
    season's league, not a fixed reference year whose players created less."""
    from itertools import combinations
    teams: dict[str, list[Mapping[str, Any]]] = {}
    for p in active.get("players", []):
        if p.get("team_id") and not p.get("_inactive_player"):
            teams.setdefault(str(p["team_id"]), []).append(p)
    rotation = [str(p.get("id")) for rows in teams.values()
                for p in sorted(rows, key=lambda p: (-float(p.get("minutes_projection") or 0), str(p.get("id"))))[:8]]
    cast = players(root, active, rotation)
    out: dict[str, list[float]] = {"space": [], "create": []}
    for rows in teams.values():
        eight = [cast[str(p.get("id"))] for p in sorted(rows, key=lambda p: (-float(p.get("minutes_projection") or 0), str(p.get("id"))))[:8]
                 if str(p.get("id")) in cast]
        for five in combinations(eight, 5):
            groups = [q.group for q in five]
            if groups.count("guard") > 3 or groups.count("big") > 3 or "big" not in groups:
                continue
            out["space"].append(sum(q.raw["space"] for q in five) / 5)
            out["create"].append(sum(q.raw["create"] for q in five) / 5)
    for values in out.values():
        values.sort()
    return out


def _pct(values: list[float], v: float) -> float:
    from bisect import bisect_left
    return bisect_left(values, v) / max(1, len(values))


def _median(values: list[float]) -> float:
    return values[len(values) // 2] if values else 0.0


@dataclass
class Player:
    pid: str
    name: str
    short: str
    group: str
    position: str
    card: Any
    minutes: float
    raw: dict[str, float] = field(default_factory=dict)
    pct: dict[str, float] = field(default_factory=dict)       # league-wide
    gpct: dict[str, float] = field(default_factory=dict)      # among players of his size
    face: str = ""                                            # his headshot (a page may show any team's player)


def players(root: Path, active: Mapping[str, Any], ids: Iterable[str], minutes: Mapping[str, float] | None = None) -> dict[str, Player]:
    """The engine's card and percentiles for each id (any team's player: a trade or free-agent target too)."""
    by_id = {str(p.get("id")): p for p in active.get("players", [])}
    means, lad = means_for(root), ladders(root)
    out: dict[str, Player] = {}
    for pid in map(str, ids):
        p = by_id.get(pid)
        if p is None or pid in out:
            continue
        flat = flat_for_player(active, p)
        if flat is None:
            continue
        group = PF._group(p)
        card = card_for(pid, p.get("name", ""), flat, means, group)
        raw = traits(card)
        mins = float((minutes or {}).get(pid, p.get("minutes_projection") or 0.0) or 0.0)
        out[pid] = Player(pid, str(p.get("name") or ""), PF._first(str(p.get("name") or "")), group,
                          str(p.get("position") or ""), card, mins, raw,
                          {k: _pct(lad["all"][k], v) for k, v in raw.items() if k in lad["all"]},
                          {k: _pct(lad.get(group, lad["all"])[k], v) for k, v in raw.items() if k in lad.get(group, lad["all"])},
                          str(p.get("headshot_url") or ""))
    return out


# ------------------------------------------------------------------------------------------------------ links
def _screen_share(screener: Player, handler: Player, five: list[Player]) -> float:
    """His share of the handler's ball screens: the engine draws the screener among the other four by screen weight
    (before the 'hunt' against weak defenders, which depends on the opponent)."""
    weights = [p.card.scr_w for p in five if p.pid != handler.pid]
    return screener.card.scr_w / (sum(weights) or 1.0)


def _avg_for(root: Path, p: Player):
    avg = PF._avg_cards(root)
    return avg.get(p.group) or avg["wing"]


def on_their_star(root: Path, cards: list) -> int:
    """Which of our five guards the opposing five's top scorer (the engine's matchup rule against a typical five)."""
    return M.assign(PF._ref_offense(root), cards)[0]


def on_their_stopper(root: Path, cards: list) -> int:
    """Which of our five draws the opposing five's best on-ball defender (same rule, a typical defense)."""
    return M.assign(cards, PF._ref_defense(root)).index(0)


def shot_shares(five: list[Player]) -> list[float]:
    return PF._shares([p.card for p in five])


# Gates: percentiles among the league's rotation players, and the smallest engine effect worth a line.
# roll_show: the handler must draw a show or a trap at least this many times as often as a typical handler (league
# range about 0.12 to 0.58, typical 0.25; measured Dec 15). A handler at the typical rate gives his roller nothing
# special, whatever the roller's finishing, so the line would have no reason to name him.
GATE = {"handle": .7, "scr_w": .75, "screen_share": .25, "screens": .1, "roll": .8, "roll_handle": .6, "roll_term": .05,
        "roll_show": 1.4, "stopper_d": .6, "stopper_gap": .25, "usage": .8, "rim_d": .8, "rim_term": .02}


def links(root: Path, five: list[Player]) -> list[dict[str, Any]]:
    """Every pair effect in this five: [{a, b, kind, cat, side, strength, n}], a giving to b (for symmetric kinds a and
    b in id order). Each comes from the engine's own rule for these five players; n is a number the sentence quotes."""
    out: list[dict[str, Any]] = []
    cards = [p.card for p in five]

    def add(a: Player, b: Player, kind: str, strength: float, n: float | None = None) -> None:
        if kind in SYMMETRIC and a.pid > b.pid:
            a, b = b, a
        out.append({"a": a.pid, "b": b.pid, "kind": kind, "cat": KIND_CAT[kind], "side": KIND_SIDE[kind],
                    "strength": round(float(strength), 4), **({"n": round(float(n), 3)} if n is not None else {})})

    shares = shot_shares(five)
    for bi, b in enumerate(five):
        for pi, p in enumerate(five):
            if p is b:
                continue
            others = [c.card for c in five if c is not b and c is not p]
            t = PF.pair_terms(b.card, p.card, others, root)       # what p does for b
            if b.pct["handle"] >= GATE["handle"] and p.pct["scr_w"] >= GATE["scr_w"] and t["screens"] >= GATE["screens"]:
                share = _screen_share(p, b, five)
                if share >= GATE["screen_share"]:
                    add(p, b, "screens", t["screens"], share)
            if b.pct["roll"] >= GATE["roll"] and p.pct["handle"] >= GATE["roll_handle"]:
                show = PF._coverage(p.card, root)[1]
                if show >= GATE["roll_show"] * _typical_show(root):
                    r = PF.pair_terms(p.card, b.card, others, root)["roll"]   # p handling, b rolling
                    if r >= GATE["roll_term"]:
                        add(p, b, "roll", r, show)
            if bi < pi:
                if b.pct["usage"] >= GATE["usage"] and p.pct["usage"] >= GATE["usage"]:
                    add(p, b, "share", shares[bi] + shares[pi], shares[bi] + shares[pi])
                if b.pct["rim_d"] >= GATE["rim_d"] and p.pct["rim_d"] >= GATE["rim_d"] and t["rim_overlap"] >= GATE["rim_term"]:
                    add(p, b, "rim_overlap", t["rim_overlap"])
    # Cover: who guards their top scorer, and who would without him (him replaced by an average player of his size).
    star = on_their_star(root, cards)
    s = five[star]
    if s.pct["contain_d"] >= GATE["stopper_d"]:
        swapped = list(cards)
        swapped[star] = _avg_for(root, s)
        nxt = on_their_star(root, swapped)
        if nxt != star and s.pct["contain_d"] - five[nxt].pct["contain_d"] >= GATE["stopper_gap"]:
            add(s, five[nxt], "cover", s.pct["contain_d"] - five[nxt].pct["contain_d"])
    # Drawing their stopper: who draws their best on-ball defender, and who would draw him otherwise.
    drew = on_their_stopper(root, cards)
    d = five[drew]
    if d.pct["usage"] >= GATE["usage"]:
        swapped = list(cards)
        swapped[drew] = _avg_for(root, d)
        nxt = on_their_stopper(root, swapped)
        if nxt != drew and five[nxt].pct["usage"] >= .5:
            add(d, five[nxt], "stopper", d.pct["usage"])
    out.sort(key=lambda l: (l["cat"], -l["strength"], l["a"], l["b"]))
    return out


# ------------------------------------------------------------------------------------------------------ words
def names(items: Iterable[str]) -> str:
    items = [i for i in items if i]
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}" if items else ""


def tenths(x: float) -> str:
    n = max(1, round(x * 10))
    return "all" if n >= 10 else f"about {n} in 10"


WHY = {
    "screens": "Most of a handler's own shots come off a ball screen. The game picks the screener by how often each teammate screens, and a hard screen gives the handler more room when the defense drops back.",
    "roll": "Defenses show or trap a handler who can pull up instead of dropping back. A roll behind a show or a trap is open more often.",
    "stopper": "The other team matches its defenders by size first, then puts its best on-ball defender on the biggest scorer it can.",
    "cover": "Your coach matches defenders by size first, then puts the best on-ball defender on the other team's biggest scorer.",
    "rim_overlap": "The game counts a five's best rim protector most. A second one adds only a little on top.",
    "share": "Each possession's shot goes to the five by how much each player wants the ball. Shared demand is not a problem in itself.",
}




def link_text(root: Path, link: Mapping[str, Any], cast: Mapping[str, Player], explicit: bool = True) -> dict[str, str]:
    """One sentence for a link and, when there is one, a detail from the provider's inputs. The rule behind each kind
    is KIND_INFO's `why`. `explicit`: the link was read in a five the page names (the five on the map, the starting
    five), so a share of that five's screens or shots is quoted as a number; otherwise (each pair's own likely five,
    which differs between pairs) the share is said in words (PASS 6, user Dec 15)."""
    a, b, k, n = cast[link["a"]], cast[link["b"]], link["kind"], link.get("n")
    A, B = a.short, b.short
    detail = ""
    if k == "screens":
        # In words, a share never adds up across pairs read in different fives: two bigs can each be "one of his main
        # screeners" in their own five, never both "most".
        text = (f"{A} sets {tenths(n or 0)} of {B}'s ball screens." if explicit else
                f"{A} would be one of {B}'s main ball screeners." if (n or 0) >= .4 else f"{A} would set some of {B}'s ball screens.")
        if a.pct.get("screen_q", 0) >= .75:
            detail = f"{A}'s screens are hard to get around: when their big drops back, {B} has more room."
        if a.group == "big":
            detail += (" " if detail else "") + f"A switch puts a big on {B}."
    elif k == "roll":
        text = f"Defenses show or trap {A} on {tenths(n or 0)} of his ball screens, so {B}'s roll is open more often."
        detail = f"Most handlers draw a show or a trap on {tenths(_typical_show(root))} of theirs."
    elif k == "stopper":
        text = f"{A} draws their best on-ball defender, so {B} faces an easier one."
    elif k == "cover":
        text = f"{A} guards their top scorer, so {B} guards someone less dangerous."
    elif k == "rim_overlap":
        text = f"{A} and {B} both protect the rim. The second adds less than he would beside a weaker rim protector."
    else:
        text = (f"{A} and {B} both want the ball: together they take {tenths(n or 0)} of this five's shots." if explicit else
                f"{A} and {B} both want the ball: each takes a large share of the shots in any five.")
    return {"text": text, **({"detail": detail} if detail else {})}


_TYPICAL_SHOW: dict[str, float] = {}


def _typical_show(root: Path) -> float:
    key = str(root)
    if key not in _TYPICAL_SHOW:
        _TYPICAL_SHOW[key] = PF._coverage(PF._avg_cards(root)["guard"], root)[1]
    return _TYPICAL_SHOW[key]


KIND_INFO = {k: {"title": KIND_NAME[k], "category": CATS[KIND_CAT[k]], "cat": KIND_CAT[k], "side": KIND_SIDE[k], "why": WHY[k]}
             for k in KIND_CAT}


# ------------------------------------------------------------------------------------------------------ five notes
NOTE_WHY = {
    "shots": "Each possession's shot goes to the five by how much each player wants the ball.",
    "threes": "Three-point threat (how many of his shots a player takes from three, times his three-point technique) is a "
              "five-man average in the game: every teammate's shot is a little easier when the five's is higher.",
    "create": "Creation (handling, separation, attack reads and passing) is a five-man average in the game: every "
              "teammate's shot is a little easier when the five's is higher.",
    "rim": "The game counts a five's best rim protector most.",
    "star": "Your coach matches defenders by size first, then puts the best on-ball defender on the other team's biggest scorer.",
}


def notes(root: Path, five: list[Player], drawn: Iterable[Mapping[str, Any]] = (),
          spread: Mapping[str, list[float]] | None = None) -> dict[str, list[dict[str, Any]]]:
    """The team-level facts that stand out for these five, at most two a side, most unusual first; none when nothing
    stands out, and none that repeats a link already drawn."""
    kinds = {l["kind"] for l in drawn}
    shares = shot_shares(five)
    order = sorted(range(5), key=lambda i: -shares[i])
    off: list[tuple[float, str, str]] = []
    top = shares[order[0]]
    if top >= .3 and "share" not in kinds:
        off.append(((top - .22) * 10, "shots", f"{five[order[0]].short} takes {tenths(top)} of this five's shots."))
    elif top <= .24:
        off.append(((.26 - top) * 20, "shots", "The shots are spread evenly across this five."))
    # Three-point threat and creation: the engine's own five-man averages, against the fives this league's teams play
    # (league_spread). Said only when this five sits in the top or bottom tenth; the players named carry it.
    for key, word, note in (("space", "three-point threat", "threes"), ("create", "creation", "create")) if spread else ():
        q = _pct(spread[key], sum(p.raw[key] for p in five) / 5)
        ranked = sorted(five, key=lambda p: -p.raw[key])
        carry = [p.short for p in ranked if p.pct[key] >= .75][:3]
        if q >= .9:
            off.append(((q - .8) * 10, note, f"More {word} than most fives" + (f": {names(carry)}." if carry else ".")))
        elif q <= .1:
            best = ranked[0]
            tail = (f": {best.short} has the most." if best.pct[key] >= .5 else
                    ": no one here is a real three-point threat." if key == "space" else ": no one here makes much for others.")
            off.append(((.2 - q) * 10, note, f"Less {word} than most fives{tail}"))
    de: list[tuple[float, str, str]] = []
    rim = max(five, key=lambda p: p.card.rim_d)
    if rim.pct["rim_d"] >= .85:
        de.append(((rim.pct["rim_d"] - .6) * 4, "rim", f"{rim.short} anchors the rim."))
    elif rim.pct["rim_d"] <= .4:
        de.append(((.6 - rim.pct["rim_d"]) * 5, "rim", f"No real rim protector: the best here is {rim.short}."))
    star = five[on_their_star(root, [p.card for p in five])]
    if "cover" not in kinds:
        if star.pct["contain_d"] >= .85:
            de.append(((star.pct["contain_d"] - .6) * 4, "star", f"{star.short} guards their top scorer."))
        elif star.pct["contain_d"] <= .4:
            de.append(((.6 - star.pct["contain_d"]) * 4, "star", f"Their top scorer gets {star.short}, not a stopper."))
    pick = lambda rows: [{"key": k, "text": t, "why": NOTE_WHY[k]} for s, k, t in sorted(rows, key=lambda r: -r[0])[:2] if s >= .6]   # noqa: E731
    return {"off": pick(off), "def": pick(de)}


# ------------------------------------------------------------------------------------------------------ changes
# A preview against the GM's own five: the five-man averages that moved enough to matter, and how much more or less of
# the offense the players who stay carry. K_SPACE and K_CREATE are the engine's own weights (stage2.game LOOP): the
# change in log-odds on every teammate's shot. CHANGE_GATE is the smallest such change worth a line (about 0.3 of a
# percentage point on a 50% shot); USAGE_GATE the smallest move in the stayers' shot share. On the October 2034
# Washington copy about one in seven one-player swaps gets no three-point/creation line and about half no shots line.
CHANGE_GATE = .012
USAGE_GATE = .04
CHANGE_WHY = {
    "mix": "Three-point threat (how many of his shots a player takes from three, times his three-point technique) and "
           "creation (handling, separation, attack reads and passing) are five-man averages in the game: each makes every "
           "teammate's shot a little easier or harder. Neither says which five wins.",
    "shots": "Each possession's shot goes to the five by how much each player wants the ball: a player who shoots less "
             "often leaves more of the shots to the others. Shared shots are not a problem in itself.",
}


def _pcts(values: Iterable[float]) -> str:
    return names([f"{round(v * 100)}%" for v in values])


def change(root: Path, before: list[Player], after: list[Player]) -> list[dict[str, Any]]:
    """Up to two lines on what this five changes against `before` (the GM's own five): three-point threat and creation
    (only the ones that move every teammate's shot by CHANGE_GATE or more, and whether the two nearly cancel), and the
    shot share the players who stay take on or give up. Facts from the game's rules, no verdict."""
    from .stage2.game import LOOP
    was = {p.pid for p in before}
    ins = [p for p in after if p.pid not in was]
    outs = [p for p in before if p.pid not in {q.pid for q in after}]
    if not ins or len(before) != 5 or len(after) != 5:
        return []
    lines: list[dict[str, Any]] = []
    ds = LOOP["k_space"] * (sum(p.raw["space"] for p in after) - sum(p.raw["space"] for p in before)) / 5
    dc = LOOP["k_create"] * (sum(p.raw["create"] for p in after) - sum(p.raw["create"] for p in before)) / 5
    parts = [(d, f"{'more' if d > 0 else 'less'} {w}") for d, w in ((ds, "three-point threat"), (dc, "creation")) if abs(d) >= CHANGE_GATE]
    who = f"{names(p.short for p in ins)} for {names(p.short for p in outs)}"
    if parts:
        text = f"{who}: {', '.join(w for _, w in parts) if len(parts) == 2 and ds * dc < 0 else ' and '.join(w for _, w in parts)}."
        if len(parts) == 2 and ds * dc < 0:
            text += (" In the game's shot formula the two nearly cancel." if abs(ds + dc) < .35 * max(abs(ds), abs(dc)) else
                     f" In the game's shot formula the {'three-point threat' if abs(ds) > abs(dc) else 'creation'} counts for more.")
        detail = ""
        if abs(ds) >= CHANGE_GATE and len(ins) == 1 and len(outs) == 1 and abs(ins[0].raw["three"] - outs[0].raw["three"]) >= .1:
            detail = (f"{ins[0].short} takes {round(ins[0].raw['three'] * 100)}% of his half-court shots from three "
                      f"({outs[0].short}: {round(outs[0].raw['three'] * 100)}%).")
        lines.append({"key": "mix", "text": text, "why": CHANGE_WHY["mix"], **({"detail": detail} if detail else {})})
    old, new = shot_shares(before), shot_shares(after)
    share_was = {p.pid: old[i] for i, p in enumerate(before)}
    stay = sorted(((new[i], p) for i, p in enumerate(after) if p.pid in was), key=lambda r: -r[0])[:2]
    moved = sum(v for v, _ in stay) - sum(share_was[p.pid] for _, p in stay)
    if stay and abs(moved) >= USAGE_GATE:
        lines.append({"key": "shots", "why": CHANGE_WHY["shots"],
                      "text": f"{'More' if moved > 0 else 'Less'} of the offense runs through {names(p.short for _, p in stay)}: "
                              f"{_pcts(v for v, _ in stay)} of the shots, from {_pcts(share_was[p.pid] for _, p in stay)}."})
    return lines


# ------------------------------------------------------------------------------------------------------ roles
ROLE_TEXT = {
    "three": ("shot mix", "Takes {x}% of his half-court shots from three"),
    "rollcut": ("shot mix", "Finishes rolls and cuts: {x}% of his half-court shots"),
    "post": ("shot mix", "Posts up: {x}% of his half-court shots are hooks"),
    "pullup": ("shot mix", "Pulls up: {x}% of his half-court shots"),
    "drive": ("shot mix", "Drives: {x}% of his half-court shots"),
    "scr_w": ("screens", "Sets a lot of ball screens"),
    "usage": ("usage", "One of the league's biggest shot shares"),
    "rim_d": ("defense", "Protects the rim"),
    "contain_d": ("defense", "Stays in front of scorers"),
    "post_d": ("defense", "Strong post defender"),
    "dreb": ("glass", "Cleans the defensive glass"),
    "oreb": ("glass", "Crashes the offensive glass"),
}
GROUP_WORD = {"big": "bigs", "wing": "wings", "guard": "guards"}


def roles(root: Path, p: Player, limit: int = 3) -> list[dict[str, Any]]:
    """What he does, read from his own inputs: the ones where he stands out (top fifth), shot mix judged against
    players of his size, skills against the league. Most unusual first."""
    lad = ladders(root)
    rows = []
    for key, (kind, words) in ROLE_TEXT.items():
        if kind == "shot mix":
            score, typical = p.gpct.get(key, 0), _median(lad.get(p.group, lad["all"]).get(key, []))
            if score < .85 or p.raw[key] < .12:
                continue
            text = words.format(x=round(p.raw[key] * 100)) + f" ({GROUP_WORD[p.group]}: {round(typical * 100)}%)"
        else:
            score = p.pct.get(key, 0)
            if score < .85:
                continue
            text = words
        rows.append({"key": key, "kind": kind, "text": text, "score": round(score, 3)})
    rows.sort(key=lambda r: -r["score"])
    return rows[:limit]


# ------------------------------------------------------------------------------------------------------ payloads
def five_payload(root: Path, cast: Mapping[str, Player], ids: list[str], base: list[str] | None = None,
                 spread: Mapping[str, list[float]] | None = None) -> dict[str, Any]:
    """One five: its links (with sentences), its notes and, when `base` (the GM's own five) differs, what changes."""
    five = [cast[i] for i in ids if i in cast]
    if len(five) != 5 or len({p.pid for p in five}) != 5:
        return {"ids": list(ids), "links": [], "notes": {"off": [], "def": []}, "incomplete": True}
    sub = {p.pid: p for p in five}
    rows = links(root, five)
    for row in rows:
        row.update(link_text(root, row, sub))
    out = {"ids": [p.pid for p in five], "links": rows, "notes": notes(root, five, rows, spread)}
    before = [cast[i] for i in (base or []) if i in cast]
    if len(before) == 5 and {p.pid for p in before} != set(sub):
        out["change"] = change(root, before, five)
    return out


def likely_five(x: Player, y: Player, pool: list[Player]) -> list[Player]:
    """The five two teammates most likely share: the two plus the three others with the most minutes in the shown
    plan, under the coach's size rule (at most three guards or three bigs). An average wing fills a short roster."""
    chosen: list[Player] = []
    count = {"big": 0, "guard": 0, "wing": 0}
    for p in (x, y):
        count[p.group] = count.get(p.group, 0) + 1
    for p in sorted(pool, key=lambda q: (-q.minutes, q.pid)):
        if p.pid in (x.pid, y.pid) or len(chosen) == 3 or p.minutes <= 0:
            continue
        if p.group in ("big", "guard") and count[p.group] >= 3:
            continue
        chosen.append(p)
        count[p.group] = count.get(p.group, 0) + 1
    return [x, y, *chosen]


def pair_links(root: Path, cast: Mapping[str, Player], ids: list[str], five_ids: list[str],
               focus: Iterable[str] | None = None, shown: Mapping[str, Any] | None = None) -> list[dict[str, Any]]:
    """Links between every two of `ids` (the icons when one player is picked), or only the pairs with a `focus` player
    (a free agent, a trade's incoming players). Two players of the shown five are read in that five (`read_in` "five":
    a share of its screens or shots is a number); any other pair in the five they most likely share under the shown
    minutes (`read_in` "likely", `with` names the other three: that five differs from pair to pair, so a share is said
    in words). A pair who cannot share a full five (a short roster) has no links. `shown`: the shown five's payload,
    when the caller has it."""
    pool = [cast[i] for i in ids if i in cast]
    five = set(five_ids)
    keep = set(map(str, focus)) if focus else None
    wanted = lambda a, b: keep is None or a in keep or b in keep   # noqa: E731
    if shown is None:
        shown = five_payload(root, cast, five_ids) if len(five) == 5 else {"links": []}
    out = [dict(row, read_in="five", **{"with": [i for i in five_ids if i not in (row["a"], row["b"])]})
           for row in shown.get("links", []) if wanted(row["a"], row["b"])]
    for i, x in enumerate(pool):
        for y in pool[i + 1:]:
            if (x.pid in five and y.pid in five) or not wanted(x.pid, y.pid):
                continue
            group = likely_five(x, y, pool)
            if len(group) != 5:
                continue
            sub = {p.pid: p for p in group}
            for row in links(root, group):
                if {row["a"], row["b"]} == {x.pid, y.pid}:
                    row.update(link_text(root, row, sub, explicit=False))
                    row["with"] = [p.pid for p in group[2:]]
                    row["read_in"] = "likely"
                    out.append(row)
    return out


def plan_text(starts: bool, minutes: float) -> str:
    """A player's role in a plan or a projection, in words (PASS 6): "Starts, about 31 min", "Bench, about 18 min",
    "Out of the rotation"."""
    if minutes < .5:
        return "Out of the rotation"
    return f"{'Starts' if starts else 'Bench'}, about {round(minutes)} min"


def player_rows(root: Path, cast: Mapping[str, Player], five_ids: Iterable[str] = ()) -> dict[str, Any]:
    """Each player: name, size group, position, minutes as shown, his scouting roles and his role in the shown plan
    (`plan`: starts in the shown five or not, and the minutes)."""
    five = set(five_ids)
    return {p.pid: {"name": p.name, "short": p.short, "group": p.group, "position": p.position, "headshot_url": p.face,
                    "minutes": round(p.minutes, 1), "roles": roles(root, p),
                    "plan": {"starts": p.pid in five, "minutes": round(p.minutes, 1), "text": plan_text(p.pid in five, p.minutes)}}
            for p in cast.values()}


def read(root: Path, active: Mapping[str, Any], ids: list[str], five_ids: list[str], minutes: Mapping[str, float],
         swaps: bool = True, focus: Iterable[str] | None = None, base: list[str] | None = None,
         leaving: Iterable[str] = ()) -> dict[str, Any]:
    """Everything a page needs for one roster as shown: each player's roles, the shown five, every one-player
    substitution from the rest of `ids` (so a bench preview is instant), and every pair's links for the icons. Each
    five other than `base` (the GM's own five; the shown five when not given) says what it changes against it.

    PASS 6: a move (a trade, a signing) compares two fives, each read on its own: `base` (the GM's five now, which may
    hold players the move sends away: `leaving`, read for that five only, never on the bench or in a pair with the
    roster after the move) and the shown five. `base_five` is the base's own payload when the two differ."""
    leaving = [str(i) for i in leaving if str(i) not in ids]
    cast = players(root, active, [*ids, *leaving], minutes)
    known = [i for i in ids if i in cast]
    five_ids = [i for i in five_ids if i in known]
    base = [i for i in (base or five_ids) if i in cast]
    spread = league_spread(root, active)
    shown = five_payload(root, cast, five_ids, base, spread)
    rows = player_rows(root, cast, five_ids)
    for pid in leaving:
        if pid in rows:
            rows[pid]["leaving"] = True
            rows[pid]["plan"] = {"starts": False, "minutes": 0.0, "text": "Leaves in the deal"}
    out: dict[str, Any] = {"players": rows, "five": shown, "pairs": pair_links(root, cast, known, five_ids, focus, shown),
                           "kinds": KIND_INFO, "swaps": {}}
    if len(base) == 5 and set(base) != set(five_ids):
        out["base_five"] = five_payload(root, cast, base, None, spread)
    if swaps and len(five_ids) == 5:
        bench = [i for i in known if i not in five_ids]
        out["swaps"] = {f"{s}>{b}": five_payload(root, cast, [b if x == s else x for x in five_ids], base, spread)
                        for s in five_ids for b in bench}
    return out
