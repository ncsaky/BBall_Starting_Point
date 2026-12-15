"""What a player lets our team do, and what we would lose (OFFER-PROTO-1215, the user's overnight brief, Dec 15).

One read-only description of a rotation, shared by the player card, the Trade Room and Minutes. Two kinds of line:

- Pair options: what one rotation player gets from another, only through the new-save engine's own pair mechanisms
  (pair_fit.py, traced in the engine and measured in FIT-1213): ball screens for a handler, open rolls off a pull-up
  handler, a bigger scorer drawing the other team's best on-ball defender, a shooter keeping the other team's big off a
  non-shooting star, rim protection behind a weak on-ball defender, the best stopper taking the other team's top
  scorer; and three shared costs: two high-usage players sharing the ball, two rim protectors together, two
  non-shooters crowding a non-shooting star. The gates are pair_fit's (both players stand out league-wide in the traits
  the engine uses, and the engine's own term points the same way), so an ordinary pair says nothing.
- Skill depth: for skills the engine counts across the five on the floor (shooting and creation help every shot, the
  best rim protector counts most, the best on-ball defender takes their top scorer, screening, rolling, ending
  possessions off the dribble), who in the rotation stands out league-wide (top fifth of rotation players) and who is
  next. This is a scouting read of real attributes, labelled so.

Comparing two rosters (a trade, a signing, a player in or out of the rotation) gives what each remaining rotation player
gains or loses because of the players who moved, and whether someone left covers it; an effect that does not change is
not mentioned. Nothing here changes how the game plays, and nothing predicts points, wins or minutes.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Mapping

from . import pair_fit as PF
from .stage2.cards import card_for, flat_for_player, means_for

# PASS 5 (user, Dec 15): no minutes line. A player plays if his plan gives him any minutes at all (11 minutes is not
# zero), and a player a deal brings in plays: his minutes are the coach's call, never his old team's.
STRONG = .8              # percentile among league rotation players at which a skill stands out
PLUS = ("spacing", "screens", "roll", "rim", "cover", "stopper")
COSTS = ("crowd", "share", "rim_overlap")
# Rough order of how much each mechanism moved games in the FIT-1213 experiment (spacing around a non-shooting star
# about 2 points, screens and rolls about 1; the rest from the engine's formulas, unmeasured). Ranking only: never shown.
WEIGHT = {"spacing": 3.0, "crowd": 3.0, "screens": 2.0, "roll": 2.0, "rim": 2.0, "cover": 1.5, "stopper": 1.2,
          "share": 1.0, "rim_overlap": .8}
# Skills read across the five: (trait, label, one player's noun).
JOBS = {
    "space": ("Shooting", "shooter"),
    "usage": ("Go-to scoring", "go-to scorer"),
    "create": ("Creating for teammates", "creator"),
    "handle": ("Scoring off the dribble", "shot creator"),
    "rim_d": ("Rim protection", "rim protector"),
    "contain_d": ("On-ball defense", "on-ball defender"),
    "scr_w": ("Screening", "screener"),
    "roll": ("Rolling to the rim", "roller"),
}
JOB_WHY = {
    "space": "The game counts the lineup's shooting on every shot the five take, so a shooter makes his teammates' shots a little easier too.",
    "create": "The game counts the lineup's creation on every shot the five take.",
    "usage": "The game hands each possession's shot to the five by usage, so a go-to scorer takes shots the others would.",
    "handle": "He ends many possessions on his own, off the dribble.",
    "rim_d": "The game counts a lineup's best rim protector most, so the first one matters far more than a second.",
    "contain_d": "The game puts a lineup's best on-ball defender on the other team's top scorer.",
    "scr_w": "Handlers' ball screens come from the teammates who screen often and well.",
    "roll": "His finishes off the roll depend on who handles the ball.",
}


@dataclass
class Member:
    pid: str
    name: str
    card: Any
    minutes: float
    pct: dict[str, float]
    arriving: bool = False     # brought in by the deal or the signing being read: in the rotation, minutes unknown

    @property
    def short(self) -> str:
        return PF._first(self.name)


def rotation(root: Path, active: Mapping[str, Any], team_id: str, minutes: Mapping[str, float] | None = None,
             without: Iterable[str] = (), adding: Iterable[str] = ()) -> list[Member]:
    """The team's players (outgoing ones gone, incoming ones in) with the engine's cards and league percentiles, by
    minutes. `minutes` gives each player's minutes (the plan, or the Minutes chart as it stands); a player not in it
    plays his projected minutes."""
    players = {str(p.get("id")): p for p in active.get("players", [])}
    gone = {str(i) for i in without}
    roster = [p for p in active.get("players", []) if p.get("team_id") == team_id and str(p.get("id")) not in gone]
    have = {str(p.get("id")) for p in roster}
    arriving = {i for i in map(str, adding) if i in players and i not in have and i not in gone}
    roster += [players[i] for i in map(str, adding) if i in arriving]
    means, ladder = means_for(root), PF._ladder(root)
    out = []
    for p in roster:
        pid = str(p["id"])
        flat = flat_for_player(active, p)
        if flat is None:
            continue
        mins = float((minutes or {}).get(pid, p.get("minutes_projection") or 0.0) or 0.0)
        card = card_for(pid, p.get("name", ""), flat, means, PF._group(p))
        out.append(Member(pid, str(p.get("name") or ""), card, mins,
                          {k: PF._pct(ladder, k, v) for k, v in PF._traits(card).items()}, pid in arriving))
    out.sort(key=lambda m: (-m.minutes, m.pid))
    return out


def playing(members: Iterable[Member]) -> list[Member]:
    """The rotation: every player with planned minutes, and every arrival. There is no size cap: a trade or a signing
    does not push anyone out (who the coach would bench is not ours to say, and a cut would name a player who is in no
    deal as 'gone', review Dec 15)."""
    return sorted((m for m in members if m.minutes > 0 or m.arriving), key=lambda m: (-m.minutes, m.pid))


def share(m: Member, full: float = 32.0) -> float:
    """How much a player's own minutes weigh in ordering the lines (never shown). An arrival counts in full: the deal
    is about him, and his minutes are not known."""
    return 1.0 if m.arriving else min(1.0, m.minutes / full)


def pair_options(root: Path, members: list[Member]) -> dict[tuple[str, str], dict[str, float]]:
    """{(teammate, key): {provider: engine term}} for every rotation pair, under pair_fit's gates."""
    rot = playing(members)
    lineup = [(m.pid, m.card, m.minutes) for m in rot]
    pad = PF._avg_cards(root)["wing"]
    out: dict[tuple[str, str], dict[str, float]] = {}
    for b in rot:
        for p in rot:
            if p is b:
                continue
            others = PF._likely_others(b.pid, p.pid, lineup, pad)
            t = PF.pair_terms(b.card, p.card, others, root)        # what p does for b
            B, P = b.pct, p.pct

            def add(key: str, value: float) -> None:
                out.setdefault((b.pid, key), {})[p.pid] = float(value)

            if B["handle"] >= .75 and P["scr_w"] >= STRONG and t["screens"] > 0:
                add("screens", t["screens"])
            if B["roll"] >= .85 and P["handle"] >= .7:
                r = PF.pair_terms(p.card, b.card, others, root)    # p handling, b rolling
                if r["roll"] > 0:
                    add("roll", r["roll"])
            if P["usage"] >= STRONG and p.card.usage > b.card.usage and t["stopper"] > .05:
                add("stopper", t["stopper"])
            if t["share_x"] >= .2 and B["space"] <= .3:
                if P["space"] >= STRONG:
                    add("spacing", t["space"] * 4)
                elif P["space"] <= .15:
                    add("crowd", -t["space"] * 4)
            five = [b.card, p.card, *others]
            if P["rim_d"] >= .85 and max(five, key=lambda c: c.rim_d) is p.card and B["contain_d"] <= .3 and B["rim_d"] <= .5:
                add("rim", t["rim"])
            if P["contain_d"] >= .85 and t["cover"] > 0:
                add("cover", t["cover"])
            if B["usage"] >= STRONG and P["usage"] >= STRONG:
                add("share", abs(t["share"]) * 3)
            if B["rim_d"] >= STRONG and P["rim_d"] >= STRONG:
                add("rim_overlap", t["rim_overlap"] + .01)
    return out


def depth(members: list[Member]) -> dict[str, list[Member]]:
    """For each skill, the rotation players who stand out league-wide in it, best first."""
    rot = playing(members)
    return {k: sorted((m for m in rot if m.pct[k] >= STRONG), key=lambda m: (-m.pct[k], m.pid)) for k in JOBS}


def best_in(members: list[Member], key: str) -> Member | None:
    rot = playing(members)
    return max(rot, key=lambda m: (m.pct[key], m.minutes)) if rot else None


# ------------------------------------------------------------------------------------------------------ words
def names(items: Iterable[str]) -> str:
    items = [i for i in items if i]
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}" if items else ""


def level(p: float) -> str:
    """A league percentile among rotation players, in plain words."""
    top = max(1, round((1 - p) * 100))
    return f"top {top}% in the league" if top <= 25 else f"better than {round(p * 100)}% in the league"


# One teammate's change, he is the subject. {x}: the players who moved (left or joined); {c}: who covers.
PAIR_TEXT = {
    ("screens", "lost"): "loses his main screener ({x})",
    ("screens", "gained"): "gets a strong screener in {x}",
    ("screens", "covered"): "still gets his screens from {c}",
    ("roll", "lost"): "loses his open rolls off {x}'s pull-up",
    ("roll", "gained"): "gets open rolls off {x}'s pull-up",
    ("roll", "covered"): "still runs the pick-and-roll with {c}",
    ("stopper", "lost"): "draws their best defender himself more ({x} drew him)",
    ("stopper", "gained"): "would have {x} drawing their best defender off him",
    ("stopper", "covered"): "still has {c} drawing their best defender",
    ("spacing", "lost"): "loses the shooting that kept the other big off him ({x})",
    ("spacing", "gained"): "would get {x}'s shooting to keep the other big off him",
    ("spacing", "covered"): "still has {c} spacing the floor for him",
    ("rim", "lost"): "loses the rim protection behind him ({x})",
    ("rim", "gained"): "would have {x} protecting the rim behind him",
    ("rim", "covered"): "still has {c} protecting the rim behind him",
    ("cover", "lost"): "takes on tougher covers ({x} took their top scorer)",
    ("cover", "gained"): "would have {x} taking their top scorer off him",
    ("cover", "covered"): "still has {c} taking their top scorer",
    ("share", "eased"): "gets more of the ball ({x} shared it)",
    ("share", "new"): "would share the ball with {x}",
    ("rim_overlap", "eased"): "no longer doubles up at the rim with {x}",
    ("rim_overlap", "new"): "would double up at the rim with {x}: the second protector adds little",
    ("crowd", "eased"): "less crowded: {x} did not shoot threes",
    ("crowd", "new"): "would be crowded by {x}: neither shoots threes",
}
# Covered only by players who arrive in the same move: not "still", but from them instead (review, Dec 15).
SWAP_TEXT = {
    "screens": "would get his screens from {c} instead",
    "roll": "would run the pick-and-roll with {c} instead",
    "stopper": "would have {c} drawing their best defender instead",
    "spacing": "would have {c} spacing the floor for him instead",
    "rim": "would have {c} protecting the rim behind him instead",
    "cover": "would have {c} taking their top scorer instead",
}
# What a provider does for teammates, he is the subject (the player card). {t}: the teammates.
GIVES_TEXT = {
    "screens": "Sets ball screens for {t}",
    "roll": "Gives {t} open rolls off his pull-up",
    "stopper": "Draws their best defender off {t}",
    "spacing": "His shooting keeps the other big off {t}",
    "rim": "Protects the rim behind {t}",
    "cover": "Takes their top scorer so {t} guards someone easier",
    "share": "Shares the ball with {t}",
    "rim_overlap": "Doubles up at the rim with {t}",
    "crowd": "Crowds {t}: neither shoots threes",
}
# The same for a player not in our rotation yet (a trade or free-agent target, a bench or injured player of ours).
GIVES_WOULD = {
    "screens": "Would set ball screens for {t}",
    "roll": "Would give {t} open rolls off his pull-up",
    "stopper": "Would draw their best defender off {t}",
    "spacing": "His shooting would keep the other big off {t}",
    "rim": "Would protect the rim behind {t}",
    "cover": "Would take their top scorer so {t} guards someone easier",
    "share": "Would share the ball with {t}",
    "rim_overlap": "Would double up at the rim with {t}",
    "crowd": "Would crowd {t}: neither shoots threes",
}
GETS_WOULD = {
    "screens": "Would get his ball screens from {p}",
    "roll": "Would get open rolls off pull-ups by {p}",
    "stopper": "{p} would draw their best defender off him",
    "spacing": "{p}'s shooting would keep the other big off him",
    "rim": "{p} would protect the rim behind him",
    "cover": "{p} would take their top scorer",
}
# What he gets from a teammate, he is the subject. {p}: the provider.
GETS_TEXT = {
    "screens": "Gets his ball screens from {p}",
    "roll": "Gets open rolls off pull-ups by {p}",
    "stopper": "{p} draws their best defender off him",
    "spacing": "{p}'s shooting keeps the other big off him",
    "rim": "{p} protects the rim behind him",
    "cover": "{p} takes their top scorer",
}
# The same with two teammates named ("Wallace and González take their top scorer").
GETS_TEXT_TWO = dict(GETS_TEXT, stopper="{p} draw their best defender off him", spacing="Shooting from {p} keeps the other big off him",
                     rim="{p} protect the rim behind him", cover="{p} take their top scorer")
GETS_WOULD_TWO = dict(GETS_WOULD, spacing="Shooting from {p} would keep the other big off him")
WHY = {
    "screens": "The game gives a handler's ball screens to the teammates who screen often and well, and a strong screen springs his pull-up when the defense drops.",
    "roll": "Defenses drop less against a handler who can pull up, so the roller meets a hedge or a trap instead of a big waiting at the rim.",
    "stopper": "The other team puts its best on-ball defender on the lineup's biggest scorer, so the next scorer gets an easier cover.",
    "spacing": "The other team hides its big on the lineup's worst shooter. Beside a shooter that big has to guard the non-shooting star himself.",
    "rim": "The game counts a lineup's best rim protector most: drives that get past a weak on-ball defender meet him at the rim.",
    "cover": "A lineup's best on-ball defender takes the other team's top scorer, so his teammates guard someone easier.",
    "share": "The game hands a possession's shot to the five by usage, so two high-usage players take shots from each other.",
    "rim_overlap": "The game counts a lineup's best rim protector most, so together the second adds little.",
    "crowd": "With two non-shooters on, the other team's big sags off one of them and their best on-ball defender takes the star.",
}


# ------------------------------------------------------------------------------------------------------ comparing
def compare(root: Path, before: list[Member], after: list[Member],
            before_options: Mapping[tuple[str, str], Mapping[str, float]] | None = None) -> dict[str, Any]:
    """What changes between two rosters for the players in the rotation after it: pair options a moved player gave or
    gives (lost, gained, or covered by someone else), shared costs that ease or start, and skills whose standout
    players left or arrived. A player 'moved' if he is in one rotation and not the other (traded, signed, or his
    planned minutes went to or from zero). Effects between players who did not move are left out."""
    rb, ra = {m.pid: m for m in playing(before)}, {m.pid: m for m in playing(after)}
    everyone = {m.pid: m for m in [*before, *after]}
    left, joined = set(rb) - set(ra), set(ra) - set(rb)
    ob = before_options if before_options is not None else pair_options(root, before)
    oa = pair_options(root, after)
    short = lambda pid: everyone[pid].short    # noqa: E731
    rows: list[dict[str, Any]] = []
    for to, key in sorted(set(ob) | set(oa)):
        if to not in ra:
            continue                           # he left: his own options are not ours to count
        was, now = ob.get((to, key), {}), oa.get((to, key), {})
        gone = [p for p in was if p in left]
        new = [p for p in now if p in joined]
        if not gone and not new:
            continue
        weight = WEIGHT[key] * share(ra[to])
        if key in PLUS:
            if gone and now:
                status, moved, cover = "covered", gone, sorted(now, key=lambda p: -now[p])
                stay = [p for p in cover if p not in joined]
                cover = stay or cover          # a teammate who stays is named first; else only the arrivals cover it
            elif gone:
                status, moved, cover = "lost", gone, []
            elif was:
                continue                       # an arrival adds a second provider: said nowhere (it duplicates)
            else:
                status, moved, cover = "gained", new, []
        else:
            if gone and not now:
                status, moved, cover = "eased", gone, []
            elif new and not was:
                status, moved, cover = "new", new, []
            else:
                continue
        arriving = status == "covered" and all(p in joined for p in cover)
        text = (SWAP_TEXT[key] if arriving else PAIR_TEXT[(key, status)]).format(x=names(short(p) for p in moved), c=names(short(p) for p in cover[:2]),
                                               s="s" if len(cover[:2]) == 1 else "")
        rows.append({"teammate": to, "name": everyone[to].name, "key": key, "status": status, "text": text,
                     "moved": moved, "cover": cover, "why": WHY[key], "kind": "game",
                     "rank": weight * (1.0 if status in ("lost", "gained", "new") else .25)})
    jobs: list[dict[str, Any]] = []
    db, da = depth(before), depth(after)
    for key, (label, noun) in JOBS.items():
        out_strong = [m for m in db[key] if m.pid in left]
        in_strong = [m for m in da[key] if m.pid in joined]
        if not out_strong and not in_strong:
            continue
        stay = [m for m in da[key] if m.pid not in joined]
        best = best_in(after, key)
        one = lambda group, single, plural: single if len(group) == 1 else plural      # noqa: E731
        if out_strong and in_strong:
            status = "covered"
            text = f"{label}: {names(m.short for m in in_strong)} would take over from {names(m.short for m in out_strong)}"
        elif out_strong and stay:
            status = "covered"
            text = f"{label}: {names(m.short for m in stay[:2])} still {one(stay[:2], 'stands', 'stand')} out"
        elif out_strong:
            status = "lost"
            text = f"{label}: {names(m.short for m in out_strong)} {one(out_strong, 'was', 'were')} the rotation's {one(out_strong, noun, noun + 's')}" \
                   + (f"; the best left is {best.short} ({level(best.pct[key])})" if best else "")
        elif not db[key]:
            status = "gained"
            text = f"{label}: {names(m.short for m in in_strong)} would be the rotation's {one(in_strong, noun, noun + 's')}"
        else:
            status = "covered"
            text = f"{label}: {names(m.short for m in in_strong)} would join {names(m.short for m in stay[:2])}"
        top = (out_strong or in_strong)[0]
        jobs.append({"key": key, "label": label, "status": status, "text": text, "kind": "scouting",
                     "why": f"{JOB_WHY[key]} Scouting read of ratings: {top.short} is {level(top.pct[key])} among rotation players.",
                     "moved": [m.pid for m in (out_strong or in_strong)],
                     "rank": 2.5 * share(top, 30.0) * (1.0 if status != "covered" else .25)})
    rows.sort(key=lambda r: (-r["rank"], r["name"], r["key"]))
    jobs.sort(key=lambda r: (-r["rank"], r["key"]))
    return {"left": sorted(left), "joined": sorted(joined), "pairs": rows, "jobs": jobs}


def by_teammate(rows: list[dict[str, Any]], limit: int = 2) -> list[dict[str, Any]]:
    """Group a comparison's pair rows by teammate (each name once), his most important changes first; a teammate
    whose only changes are covered ones is marked quiet."""
    groups: dict[str, dict[str, Any]] = {}
    for row in rows:
        g = groups.setdefault(row["teammate"], {"player_id": row["teammate"], "name": row["name"], "items": [], "rank": 0.0})
        g["items"].append(row)
        g["rank"] = max(g["rank"], row["rank"])
    out = []
    for g in groups.values():
        loud = [r for r in g["items"] if r["status"] != "covered"]
        g["quiet"] = not loud
        g["items"] = (loud or g["items"])[:limit]
        out.append(g)
    out.sort(key=lambda g: (g["quiet"], -g["rank"], g["name"]))
    return out


# ------------------------------------------------------------------------------------------------------ one player
def gives(root: Path, members: list[Member], pid: str, would: bool = False) -> list[dict[str, Any]]:
    """What one rotation player does for his teammates (pair options he provides), grouped by kind, and for each
    whether someone else in the rotation would still do it without him."""
    opts = pair_options(root, members)
    mine: dict[str, list[tuple[str, float, list[str]]]] = {}
    for (to, key), providers in opts.items():
        if pid in providers and to != pid:
            others = [p for p in providers if p != pid]
            mine.setdefault(key, []).append((to, providers[pid], others))
    rot = {m.pid: m for m in playing(members)}
    out = []
    for key, rows in mine.items():
        rows.sort(key=lambda r: -rot[r[0]].minutes)
        lost = [r for r in rows if not r[2]]
        covered = [r for r in rows if r[2]]
        rank = WEIGHT[key] * max(share(rot[r[0]]) for r in rows)
        teammates = [rot[r[0]].short for r in rows]
        out.append({"key": key, "kind": "game", "tone": "plus" if key in PLUS else "mixed",
                    "text": (GIVES_WOULD if would else GIVES_TEXT)[key].format(t=names(teammates[:3]) + (f" and {len(teammates) - 3} more" if len(teammates) > 3 else "")),
                    "teammates": [r[0] for r in rows], "why": WHY[key],
                    "without": None if key not in PLUS or would else (
                        "No one else in the rotation does this for " + names(rot[r[0]].short for r in lost) if lost and not covered
                        else f"{names(sorted({rot[o].short for r in covered for o in r[2]}))} also {'does' if len({o for r in covered for o in r[2]}) == 1 else 'do'} this"
                        + (f"; not for {names(rot[r[0]].short for r in lost)}" if lost else "")),
                    "covered": bool(covered) and not lost,
                    "rank": rank * (.35 if covered and not lost else 1.0)})
    out.sort(key=lambda r: (-r["rank"], r["key"]))
    return out


def gets(root: Path, members: list[Member], pid: str, would: bool = False) -> list[dict[str, Any]]:
    """What one rotation player gets from teammates (the plus mechanisms), most important first."""
    opts = pair_options(root, members)
    rot = {m.pid: m for m in playing(members)}
    out = []
    for (to, key), providers in opts.items():
        if to != pid or key not in GETS_TEXT:
            continue
        best = sorted(providers, key=lambda p: -providers[p])
        two = len(best) > 1
        words = (GETS_WOULD_TWO if two else GETS_WOULD) if would else (GETS_TEXT_TWO if two else GETS_TEXT)
        out.append({"key": key, "kind": "game", "text": words[key].format(p=names(rot[p].short for p in best[:2])),
                    "providers": best, "why": WHY[key], "rank": WEIGHT[key]})
    out.sort(key=lambda r: (-r["rank"], r["key"]))
    return out


def standouts(members: list[Member], pid: str, would: bool = False) -> list[dict[str, Any]]:
    """The skills where he stands out league-wide, with his place among the rotation's standouts and who is next."""
    me = next((m for m in members if m.pid == pid), None)
    if me is None:
        return []
    rot = playing(members)
    out = []
    for key, (label, noun) in JOBS.items():
        if me.pct[key] < STRONG:
            continue
        others = sorted((m for m in rot if m.pid != pid), key=lambda m: -m.pct[key])
        strong = [m for m in others if m.pct[key] >= STRONG]
        better = [m for m in strong if m.pct[key] > me.pct[key]]
        place = "the rotation's best " + noun if not better else f"one of the rotation's {noun}s, behind {names(m.short for m in better[:2])}"
        place = ("Would be " if would else "") + place
        place = place[0].upper() + place[1:]
        nxt = others[0] if others else None
        beside = [m.short for m in others if key == "space" and m.pct["space"] <= .25 and m.minutes >= 20]
        out.append({"key": key, "label": label, "kind": "scouting", "pct": round(me.pct[key], 3), "level": level(me.pct[key]),
                    "beside": f"{'Would play' if would else 'Plays'} beside {names(beside[:3])}, {'who doesn' if len(beside[:3]) == 1 else 'who don'}'t shoot threes" if beside else None,
                    "text": f"{label}: {place}",
                    "depth": [m.short for m in strong],
                    "next": None if not nxt or better else {"name": nxt.short, "level": level(nxt.pct[key]), "strong": nxt.pct[key] >= STRONG},
                    "why": JOB_WHY[key], "rank": me.pct[key] * (1.5 if not better else 1.0) * (1.4 if not strong else 1.0)})
    out.sort(key=lambda r: (-r["rank"], r["key"]))
    return out


# ------------------------------------------------------------------------------------------------------ evidence
def shooting_evidence(save: Mapping[str, Any], save_path: Any, player: Mapping[str, Any], limit: int = 3) -> list[dict[str, Any]]:
    """His three-point seasons on real volume (20+ games, a three a game or more), newest first: the stat line a
    scout reads beside the shooting rating. From the save's own season totals and its season archives."""
    from .career_stats import player_career_seasons, season_summary
    label = str((save.get("meta") or {}).get("season") or "")
    current = season_summary((save.get("player_season_stats") or {}).get(player.get("id"), {}), label)
    try:
        rows = player_career_seasons(dict(player), dict(save), current, save_path)
    except Exception:              # an archive that cannot be read: the line is left out, never guessed
        return []
    out = []
    for row in rows:
        att, pct = row.get("fg3a_per_game"), row.get("fg3_pct")
        if int(row.get("games") or 0) >= 20 and att is not None and float(att) >= 1.0 and pct is not None:
            out.append({"season": row["season"], "pct": round(float(pct), 1), "attempts": round(float(att), 1),
                        "games": int(row["games"])})
        if len(out) == limit:
            break
    return out


def seen_together(save: Mapping[str, Any], team_id: str, pid: str, others: Iterable[str]) -> dict[str, Any]:
    """Minutes he really shared with each teammate in the GM's own games (pair_fit's per-game log), this season, or
    last season before ten games are in: {"season", "games", "pairs": {teammate: minutes a game together}}."""
    log = (save.get(PF.LOG_KEY) or {}).get(str(team_id)) or []
    label = str((save.get("meta") or {}).get("season") or "")
    seasons = sorted({str(g.get("s")) for g in log if g.get("s")}, reverse=True)
    season = label if sum(1 for g in log if g.get("s") == label) >= 10 else next((s for s in seasons if s < label), label)
    games = [g for g in log if g.get("s") == season and isinstance(g.get("p"), list)]
    wanted = set(map(str, others))
    shared: dict[str, list[float]] = {}
    for g in games:
        ids = g.get("ids") or []
        if pid not in ids:
            continue
        for x, y, both, *_ in g["p"]:
            a, b = ids[x], ids[y]
            mate = b if a == pid else a if b == pid else None
            if mate in wanted:
                shared.setdefault(mate, []).append(both / 60.0)
    pairs = {m: round(sum(v) / len(v), 1) for m, v in shared.items() if len(v) >= 5}
    played = sum(1 for g in games if pid in (g.get("ids") or []))
    return {"season": season, "games": played,
            "pairs": dict(sorted(pairs.items(), key=lambda kv: -kv[1]))}
