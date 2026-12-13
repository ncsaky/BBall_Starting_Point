"""Teammate fit (FIT-1213): what two players do for each other on the floor, as the game plays it, and the GM's soft
Together / Stagger choice for a pair.

Every reason here is one of the new-save engine's own pair mechanisms (Stage 2; traced in docs/agents/tasks/fit-1213.md,
checked by the matched-swap experiment scripts/research/fit_pairs_1213.py). For a selected player X and a teammate Y the
game builds X's likely five (X, Y and the three teammates who play the most beside them, under the coach's size rule)
and compares it with the same five where Y is an average player of his position group. What changes for X is what Y
means to X:
- shot share: the player who ends a possession is drawn by usage weight (stage2 usage_power) among the five, so two
  high-usage players take shots from each other;
- the stopper: the defense puts its best on-ball defender on the five's biggest scorer (stage2.matchups.assign), so a
  bigger scorer beside X takes the stopper off X;
- ball screens: X's self-created shots come off screens set by his teammates in proportion to how often and how well
  they screen (stage2.screens), and a good screen frees X's pull-up against a drop;
- the roll: a handler who shoots off the dribble is dropped against less, so his roller meets a hedge or a trap (open)
  instead of a big waiting at the rim (stage2.screens coverage);
- rim protection: the five's rim term counts its best protector 0.6 and the average 0.4, so a rim protector covers
  for a teammate who cannot protect the rim, and a second one adds little;
- spacing around a non-shooting star: the defense sends its rim protector to the five's worst shooter
  (stage2.matchups.assign), so beside another non-shooter that big sags off him and the best on-ball defender takes
  the star, while beside shooters the big has to guard the star himself. The experiment measured this one: a stretch
  big instead of a rim-protecting non-shooter was worth about 2 points a game more to Giannis than to the average of
  four stars, and a non-shooting wing instead of a shooter cost him about 1.5 more. For stars who shoot threes
  themselves, spacing and creation are plain lineup averages (every teammate gains in proportion to his shots, no
  pair effect measured), so they get no reason;
- the toughest cover: on defense our best on-ball stopper takes the other team's biggest scorer, so X guards someone
  easier when Y is the better stopper.
A reason is shown only when both players stand out league-wide in the traits the engine uses for it (percentiles over
rotation players) and the engine's own term points the same way, so ordinary pairs stay quiet. None of this changes how a team plays; the Together / Stagger choice only moves when two players are on the
floor (stage2.coach). Friendship (player_friends) is shown apart: it is about moods, not about the floor.

What happened (observed) comes from the GM's own games: shared minutes and the score while both were on the floor,
worked out from the box scores' on-floor stints (stage2 box score "stints", kept for the GM's team only) as each game
is stored (record_game), into a small per-season list in the save (box scores themselves move to the history database).
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Iterable, Mapping

from .stage2 import matchups as M
from .stage2 import screens as SC
from .stage2.cards import KIND_INDEX, Card, build_card, card_for, flat_for_player, means_for
from .stage2.game import LOOP

STORE_KEY = "rotation_pairs"
MODES = ("auto", "together", "stagger")
RECENT_GAMES = 10
LOG_KEY = "rotation_pair_log"    # {team_id: [{"g": game id, "s": season, "ids": [players], "p": [[i, j, seconds, scored, allowed]]}]}
MAX_LOGGED = 110
SELF_KINDS = tuple(KIND_INDEX[k] for k in ("rim_drive", "floater", "short_jumper", "mid_pull", "three_pull"))
RIM_FINISH = KIND_INDEX["rim_finish"]
_CACHE: dict[Any, Any] = {}


# ------------------------------------------------------------------------------------------------------ preferences
def pair_key(a: str, b: str) -> str:
    return "|".join(sorted((str(a), str(b))))


def preferences(save: Mapping[str, Any], team_id: str) -> dict[str, str]:
    """The GM's pair choices for a team: {"a|b": "together" | "stagger"} (Auto = no entry)."""
    book = (save.get(STORE_KEY) or {}).get(str(team_id)) or {}
    return {k: v.get("mode") for k, v in book.items() if isinstance(v, dict) and v.get("mode") in ("together", "stagger")}


def set_preference(save: dict[str, Any], team_id: str, a: str, b: str, mode: str, day: str | None = None) -> None:
    if mode not in MODES:
        raise ValueError("Choose Auto, Together or Stagger.")
    book = save.setdefault(STORE_KEY, {}).setdefault(str(team_id), {})
    key = pair_key(a, b)
    if mode == "auto":
        book.pop(key, None)
    else:
        book[key] = {"mode": mode, "set": day}


def prune(save: dict[str, Any], roster_by_team: Mapping[str, set[str]]) -> list[str]:
    """Drop choices whose players are no longer teammates (a trade, a release). Runs before every game day (sim_pairs),
    so an old instruction does not come back if a player returns later (only a return before the next game day would
    keep it). Returns the dropped keys."""
    dropped = []
    for team_id, book in list((save.get(STORE_KEY) or {}).items()):
        roster = roster_by_team.get(team_id)
        if roster is None:
            continue
        for key in list(book):
            a, _, b = key.partition("|")
            if a not in roster or b not in roster:
                book.pop(key)
                dropped.append(key)
    return dropped


def sim_pairs(canonical: Mapping[str, Any], save: dict[str, Any]) -> dict[str, list[tuple[str, str, str]]]:
    """The pair choices for tonight's games (context["rotation_pairs"]): {team_id: [(a, b, mode)]}. Prunes stale ones."""
    if not save.get(STORE_KEY):
        return {}
    rosters: dict[str, set[str]] = {}
    for player in canonical.get("players", []):
        if player.get("team_id"):
            rosters.setdefault(str(player["team_id"]), set()).add(str(player.get("id")))
    for team_id in save.get(STORE_KEY) or {}:
        rosters.setdefault(team_id, set())
    prune(save, rosters)
    out = {}
    for team_id, book in (save.get(STORE_KEY) or {}).items():
        rows = [(*key.split("|", 1), row["mode"]) for key, row in book.items() if row.get("mode") in ("together", "stagger")]
        if rows:
            out[team_id] = rows
    return out


# ------------------------------------------------------------------------------------------------------ observed
def _overlap(a: list, b: list) -> float:
    total, i, j = 0.0, 0, 0
    a, b = sorted(a), sorted(b)
    while i < len(a) and j < len(b):
        lo, hi = max(a[i][0], b[j][0]), min(a[i][1], b[j][1])
        if hi > lo:
            total += hi - lo
        if a[i][1] < b[j][1]:
            i += 1
        else:
            j += 1
    return total


def _on(stints: list, second: float) -> bool:
    return any(s < second <= e for s, e in stints)


def record_game(save: dict[str, Any], result: Mapping[str, Any]) -> None:
    """Called as each game is stored: for a team whose box score has on-floor stints (the GM's team in Stage 2 games),
    keep per pair the seconds shared and the points scored and allowed while both were on. Box scores move to the
    save's history database, so this small per-season list is what the minutes chart reads (one entry a game)."""
    lines = [ln for ln in result.get("player_lines") or [] if ln.get("stints")]
    if not lines:
        return
    season = str((save.get("meta") or {}).get("season") or "")
    flow = result.get("score_flow") or []
    book = save.setdefault(LOG_KEY, {})
    for team_id in sorted({str(ln.get("team_id")) for ln in lines}):
        home = result.get("home_team_id") == team_id
        by = {str(ln["player_id"]): ln["stints"] for ln in lines if str(ln.get("team_id")) == team_id}
        keys = sorted(by)
        pairs: list[list[int]] = []
        for x in range(len(keys)):
            for y in range(x + 1, len(keys)):
                a, b = keys[x], keys[y]
                both = _overlap(by[a], by[b])
                scored = allowed = 0
                if both > 0:
                    for k in range(0, len(flow) - 1, 2):
                        second, pts = flow[k], flow[k + 1]
                        if _on(by[a], second) and _on(by[b], second):
                            mine = pts if home else -pts
                            if mine > 0:
                                scored += mine
                            else:
                                allowed -= mine
                pairs.append([x, y, int(round(both)), int(scored), int(allowed)])
        games = [g for g in book.get(team_id) or [] if g.get("s") == season and g.get("g") != result.get("game_id")]
        games.append({"g": result.get("game_id"), "s": season, "ids": keys, "p": pairs})
        book[team_id] = games[-MAX_LOGGED:]


def observed(save: Mapping[str, Any], team_id: str, player_ids: Iterable[str]) -> dict[str, Any]:
    """What really happened this season in the GM's own Stage 2 games (from record_game): per pair, games both played,
    shared minutes (all games and the last RECENT_GAMES of them), and the score while both were on the floor."""
    ids = set(map(str, player_ids))
    season = str((save.get("meta") or {}).get("season") or "")
    games = [g for g in ((save.get(LOG_KEY) or {}).get(str(team_id)) or []) if g.get("s") == season]
    rows: dict[str, dict[str, Any]] = {}
    for n, game in enumerate(games):
        recent = n >= len(games) - RECENT_GAMES
        names, rows_in = game.get("ids") or [], game.get("p")
        if not isinstance(rows_in, list):
            continue                     # an entry from before the compact format: skipped, not misread
        for x, y, both, scored, allowed in rows_in:
            a, b = names[x], names[y]
            if a not in ids or b not in ids:
                continue
            row = rows.setdefault(pair_key(a, b), {"games": 0, "seconds": 0.0, "recent_seconds": 0.0, "recent_games": 0,
                                        "for": 0, "against": 0})
            row["games"] += 1
            row["seconds"] += both
            row["for"] += scored
            row["against"] += allowed
            if recent:
                row["recent_games"] += 1
                row["recent_seconds"] += both
    for row in rows.values():
        row["minutes"] = round(row["seconds"] / 60.0, 1)
        row["per_game"] = round(row["recent_seconds"] / 60.0 / row["recent_games"], 1) if row["recent_games"] else None
        row["plus_minus"] = row["for"] - row["against"]
    return {"pairs": rows, "games": len(games)}


# ------------------------------------------------------------------------------------------------------ the engine's terms
def _group(player: Mapping[str, Any]) -> str:
    from .stage2.engine import _group as g
    return g(dict(player))


def _league(root: Path) -> dict[str, Any]:
    from .stage2.engine import league_constants
    return league_constants(root)


def _avg_cards(root: Path) -> dict[str, Card]:
    """An average player of each position group: the median inputs of the league's rotation players in that group."""
    key = ("avg", str(root))
    if key not in _CACHE:
        from statistics import median
        from .stage2.game_contexts import GENERIC, league_flat_inputs
        flats = league_flat_inputs(root)
        means = means_for(root)
        groups: dict[str, list] = {}
        for pid, flat in flats.items():
            if pid == GENERIC:
                continue
            h = float(flat.get("P01", 200.0))
            g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
            groups.setdefault(g, []).append(flat)
        out = {}
        for g, rows in groups.items():
            keys = set.intersection(*(set(r) for r in rows))
            flat = {k: median(r[k] for r in rows) for k in keys}
            out[g] = build_card(f"average-{g}", f"an average {g}", flat, means, g)
        _CACHE[key] = out
    return _CACHE[key]


def _rim(cards: list[Card]) -> float:
    rims = sorted((c.rim_d for c in cards), reverse=True)
    return .6 * rims[0] + .4 * sum(rims) / len(rims)


def _shares(cards: list[Card]) -> list[float]:
    g = LOOP["usage_power"]
    w = [c.usage ** g for c in cards]
    t = sum(w) or 1.0
    return [x / t for x in w]


def _ref_offense(root: Path) -> list[Card]:
    """A typical opposing five for our defensive assignment: an average guard, wing and big plus a high-usage scorer."""
    avg = _avg_cards(root)
    key = ("ref_star", str(root))
    if key not in _CACHE:
        from .stage2.game_contexts import GENERIC, league_flat_inputs
        flats = league_flat_inputs(root)
        means = means_for(root)
        ranked = sorted((pid for pid in flats if pid != GENERIC), key=lambda p: -float(flats[p].get("T08", 0)))
        pid = ranked[len(ranked) // 12]      # a top-tenth usage scorer, not the league's very top
        _CACHE[key] = build_card(pid, pid, flats[pid], means, "wing")
    return [_CACHE[key], avg["guard"], avg["wing"], avg["wing"], avg["big"]]


def _ref_defense(root: Path) -> list[Card]:
    """A typical defense: average players and one on-ball stopper (top-tenth containment)."""
    avg = _avg_cards(root)
    key = ("ref_stopper", str(root))
    if key not in _CACHE:
        from .stage2.game_contexts import GENERIC, league_flat_inputs
        flats = league_flat_inputs(root)
        means = means_for(root)
        cards = [build_card(p, p, f, means, "wing") for p, f in flats.items() if p != GENERIC
                 and 195 < float(f.get("P01", 200)) < 206]
        cards.sort(key=lambda c: -c.contain_d)
        _CACHE[key] = cards[len(cards) // 10]
    return [_CACHE[key], avg["guard"], avg["wing"], avg["big"], avg["big"]]


def _coverage(handler: Card, root: Path) -> tuple[float, float]:
    """(drop, show-or-trap) chances when this handler runs a ball screen with an average big screening, against an
    average big and an average guard (stage2.screens personnel part, no team scheme)."""
    avg = _avg_cards(root)
    star = max(0.0, (handler.usage - .28) / .06)
    p = SC.coverage_probabilities(handler, avg["big"], avg["guard"], True, star=star)
    return p[1], p[2] + p[3]


def pair_terms(x: Card, y: Card, others: list[Card], root: Path) -> dict[str, float]:
    """What teammate y does for x in their likely five (x, y and `others`), against y replaced by an average player of
    his group. Positive = good for x (or the team, on defense). All from the engine's own rules."""
    lg = _league(root)
    base_y = _avg_cards(root).get(y.group) or _avg_cards(root)["wing"]
    five, base = [x, y, *others], [x, base_y, *others]
    L = LOOP
    k = L["strength"]
    out: dict[str, float] = {}
    sx, sx0 = _shares(five)[0], _shares(base)[0]
    out["share"] = sx - sx0                                  # change in x's share of the five's shots
    out["share_x"] = sx
    # The stopper: the defender the reference defense puts on x (his containment, league index units).
    d = _ref_defense(root)
    def_on_x = lambda f: d[M.assign(f, d)[0]].contain_d     # noqa: E731
    out["stopper"] = def_on_x(base) - def_on_x(five)          # positive: y takes the stopper off x
    # Spacing and creation: log-odds on every shot of x, times his share (who gains).
    out["space"] = k * L["k_space"] * (y.space - base_y.space) / 5.0 * sx * 10.0
    out["create"] = k * L["k_create"] * (y.create - base_y.create) / 5.0 * sx * 10.0
    # Ball screens for x: y's share of x's screens (screen frequency among the other four) times the screen's edge.
    self_share = sum(x.menu[i] for i in SELF_KINDS) / (sum(x.menu) or 1.0)
    w = [c.scr_w for c in [y, *others]]
    w0 = [c.scr_w for c in [base_y, *others]]
    nav = _avg_cards(root)["guard"].nav
    edge = lambda c: max(0.0, SC.screen_edge(c, type("N", (), {"nav": nav})()))   # noqa: E731
    out["screens"] = sx * self_share * (w[0] / sum(w) * (1.0 + edge(y)) - w0[0] / sum(w0) * (1.0 + edge(base_y))) * 10.0
    # The roll: y's rolls (his rim finishes off a screen) with x the likely handler; a pull-up threat is dropped less.
    roll = y.menu[RIM_FINISH] / (sum(y.menu) or 1.0) * y.roll_share
    roll0 = base_y.menu[RIM_FINISH] / (sum(base_y.menu) or 1.0) * base_y.roll_share
    hx = x.usage / (x.usage + sum(c.usage for c in others) or 1.0)
    drop_x, open_x = _coverage(x, root)
    drop_a, open_a = _coverage(_avg_cards(root)["guard"], root)
    out["roll"] = (roll - roll0) * hx * ((open_x - open_a) - .5 * (drop_x - drop_a)) * 100.0
    # Rim protection: what y adds to the five's rim term, and whether x needs it (x below an average rim protector).
    out["rim"] = k * L["k_rim"] * (_rim(five) - _rim(base))
    out["rim_x"] = x.rim_d - base_y.rim_d if x.group == y.group else x.rim_d - _avg_cards(root)["big"].rim_d
    # Redundancy: what y's rim protection is worth beside x against beside an average player in x's place.
    base_x = _avg_cards(root).get(x.group) or _avg_cards(root)["wing"]
    out["rim_overlap"] = k * L["k_rim"] * ((_rim([base_x, y, *others]) - _rim([base_x, base_y, *others]))
                                           - (_rim(five) - _rim(base)))
    # The toughest cover: the scorer x guards on defense (his usage threat) with y on the floor and without.
    o = _ref_offense(root)
    threat = lambda f: math.log(max(1e-3, o[M.assign(o, f).index(0)].usage))   # noqa: E731
    out["cover"] = threat(base) - threat(five)               # positive: x guards a smaller threat with y on
    return out


def _likely_others(x_id: str, y_id: str, rotation: list[tuple[str, Card, float]], pad: Card | None = None) -> list[Card]:
    """The three teammates who play the most beside x and y, under the coach's size rule (at most three bigs or guards).
    A short roster is filled with `pad` (an average wing)."""
    chosen: list[Card] = []
    groups = {pid: c.group for pid, c, _ in rotation}
    count = {"big": 0, "guard": 0, "wing": 0}
    for pid in (x_id, y_id):
        g = groups.get(pid, "wing")
        count[g] = count.get(g, 0) + 1
    for pid, card, minutes in sorted(rotation, key=lambda r: -r[2]):
        if pid in (x_id, y_id) or len(chosen) == 3:
            continue
        g = card.group
        if g in ("big", "guard") and count[g] >= 3:
            continue
        chosen.append(card)
        count[g] = count.get(g, 0) + 1
    while len(chosen) < 3 and pad is not None:
        chosen.append(pad)
    return chosen


# ------------------------------------------------------------------------------------------------------ gates
TRAITS = ("usage", "space", "create", "scr_w", "roll", "rim_d", "contain_d", "pull_threat", "handle")


def _traits(c: Card) -> dict[str, float]:
    total = sum(c.menu) or 1.0
    return {"usage": c.usage, "space": c.space, "create": c.create, "scr_w": c.scr_w,
            "roll": c.menu[RIM_FINISH] / total * c.roll_share, "rim_d": c.rim_d, "contain_d": c.contain_d,
            "pull_threat": c.pull_threat, "handle": c.usage * sum(c.menu[i] for i in SELF_KINDS) / total}


def _ladder(root: Path) -> dict[str, list[float]]:
    """Each trait's sorted values over the league's rotation players (1,000+ real 2025-26 minutes), for percentiles."""
    key = ("ladder", str(root))
    if key in _CACHE:
        return _CACHE[key]
    import json
    from .stage2.game_contexts import GENERIC, league_flat_inputs
    flats = league_flat_inputs(root)
    means = means_for(root)
    try:
        targets = json.loads((Path(root) / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    except (OSError, ValueError, KeyError):
        targets = {}
    values: dict[str, list[float]] = {t: [] for t in TRAITS}
    for pid, flat in flats.items():
        if pid == GENERIC or float((targets.get(pid) or {}).get("minutes") or 0) < 1000:
            continue
        h = float(flat.get("P01", 200.0))
        g = "big" if h >= 206 else "guard" if h <= 195 else "wing"
        for name, v in _traits(build_card(pid, pid, flat, means, g)).items():
            values[name].append(v)
    for v in values.values():
        v.sort()
    _CACHE[key] = values
    return values


def _pct(ladder: Mapping[str, list[float]], name: str, value: float) -> float:
    from bisect import bisect_left
    vals = ladder[name]
    return bisect_left(vals, value) / max(1, len(vals))


# ------------------------------------------------------------------------------------------------------ words
SUFFIXES = {"jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v"}


def _first(name: str) -> str:
    """The short name used in reasons: the family name, skipping a suffix (Porter Jr. -> Porter)."""
    parts = str(name or "").split()
    while len(parts) > 1 and parts[-1].lower() in SUFFIXES:
        parts.pop()
    return parts[-1] if parts else "him"


# A reason's mirror when the same pair is read from the other player's side (y's screens for x = x freed by y).
MIRROR = {"screens": "screens_for", "screens_for": "screens", "roll": "roll_for", "roll_for": "roll"}
SYMMETRIC = {"share", "rim_overlap"}


# A chip sits beside the teammate and reads with him as the subject ("Freed by Kessler's screens"). What the selected
# player does for that teammate is reworded so (the sentence behind it already names both).
FROM_SELECTED = {
    ("stopper", "plus"): "Easier cover beside {x}",
    ("space", "plus"): "Spaced by {x}",
    ("space", "minus"): "Crowded by {x}",
    ("rim", "plus"): "Covered at the rim by {x}",
    ("cover", "plus"): "Spared the tough cover",
}


def both_ways(xid: str, yid: str, xy: Mapping[str, list], yx: Mapping[str, list], x_name: str = "") -> dict[str, list[dict[str, Any]]]:
    """One pair's reasons from both sides (x's view first, then what x does for y that x's view does not say), each
    tagged with who provides it ("by": a player id, or "both" for shared traits). At most two on offense, one on
    defense."""
    out: dict[str, list[dict[str, Any]]] = {}
    for side in ("offense", "defense"):
        rows: list[dict[str, Any]] = []
        keys: set[str] = set()
        for r in xy.get(side, []):
            by = "both" if r["key"] in SYMMETRIC else xid if r["key"] in ("screens_for", "roll_for") else yid
            rows.append({**r, "by": by})
            keys.add(r["key"])
        for r in yx.get(side, []):
            if r["key"] in keys or MIRROR.get(r["key"]) in keys:
                continue
            by = "both" if r["key"] in SYMMETRIC else yid if r["key"] in ("screens_for", "roll_for") else xid
            text = FROM_SELECTED.get((r["key"], r["tone"]))
            rows.append({**r, "by": by, **({"text": text.format(x=_first(x_name))} if text and by == xid else {})})
            keys.add(r["key"])
        out[side] = rows[:2 if side == "offense" else 1]
    return out


def reasons(x: Mapping[str, Any], y: Mapping[str, Any], xc: Card, yc: Card, five: list[Card], t: Mapping[str, float],
            ladder: Mapping[str, list[float]], rev: Mapping[str, float] | None = None) -> dict[str, list[dict[str, Any]]]:
    """Plain words for what is notable only: each reason needs both players to stand out league-wide in the traits the
    engine uses for it (percentiles over rotation players), and the engine's own term to point the same way. At most two
    on offense and one on defense, the engine's largest terms first."""
    xn, yn = _first(x.get("name")), _first(y.get("name"))
    px = {k: _pct(ladder, k, v) for k, v in _traits(xc).items()}
    py = {k: _pct(ladder, k, v) for k, v in _traits(yc).items()}
    off: list[tuple[float, dict]] = []
    de: list[tuple[float, dict]] = []
    share_x = t["share_x"]
    if px["handle"] >= .75 and py["scr_w"] >= .8 and t["screens"] > 0:
        off.append((t["screens"], {"key": "screens", "tone": "plus", "text": f"Screens free {xn}",
                                   "why": f"{yn} sets many of {xn}'s ball screens, and a strong screen springs {xn}'s "
                                          f"pull-up when the defense drops."}))
    if py["roll"] >= .85 and px["handle"] >= .7 and t["roll"] > 0:
        off.append((t["roll"], {"key": "roll", "tone": "plus", "text": f"Open rolls off {xn}",
                                "why": f"Defenses drop less against {xn}'s pull-up, so {yn}'s rolls meet a hedge or a "
                                       f"trap instead of a big waiting at the rim."}))
    if py["usage"] >= .8 and yc.usage > xc.usage and t["stopper"] > .05:
        off.append((t["stopper"], {"key": "stopper", "tone": "plus", "text": f"Draws the stopper off {xn}",
                                   "why": f"{yn} is the bigger threat, so the other team's best on-ball defender takes "
                                          f"{yn} and {xn} gets an easier cover."}))
    if px["usage"] >= .8 and py["usage"] >= .8:
        off.append((abs(t["share"]) * 3, {"key": "share", "tone": "mixed", "text": "Shares the ball",
                                          "why": f"Both end a lot of possessions: with {yn} on, {xn} takes about "
                                                 f"{round(100 * -t['share'])} fewer of every 100 shots. Staggering gives "
                                                 f"each his own stretch."}))
    # Spacing only matters as a pair for a star who does not shoot threes himself (the experiment: no pair effect for
    # the shooting stars). Creation is a plain lineup average in the engine, so it never makes a pair reason.
    if share_x >= .2 and px["space"] <= .3 and py["space"] >= .8:
        off.append((t["space"] * 4, {"key": "space", "tone": "plus", "text": f"Spacing for {xn}",
                                     "why": f"{xn} rarely shoots threes. With {yn} shooting, the other team's big has "
                                            f"to guard {xn} instead of sagging off a non-shooter."}))
    elif share_x >= .2 and px["space"] <= .3 and py["space"] <= .15:
        off.append((-t["space"] * 4, {"key": "space", "tone": "minus", "text": f"Crowds {xn}'s floor",
                                      "why": f"Neither shoots threes much: the other team's big sags off {yn} and "
                                             f"their best on-ball defender takes {xn}."}))
    best_rim = max(five, key=lambda c: c.rim_d) is yc
    if py["rim_d"] >= .85 and best_rim and px["contain_d"] <= .3 and px["rim_d"] <= .5:
        de.append((t["rim"], {"key": "rim", "tone": "plus", "text": f"Protects the rim behind {xn}",
                              "why": f"Drives that get past {xn} meet {yn} at the rim: the defense counts its best rim "
                                     f"protector most."}))
    if px["rim_d"] >= .8 and py["rim_d"] >= .8:
        de.append((t["rim_overlap"] + .01, {"key": "rim_overlap", "tone": "mixed", "text": "Two rim protectors",
                                            "why": f"The defense counts its best rim protector most, so together the "
                                                   f"second adds little. Staggering keeps one of {xn} and {yn} at the "
                                                   f"rim longer."}))
    if py["contain_d"] >= .85 and t["cover"] > 0:
        de.append((t["cover"], {"key": "cover", "tone": "plus", "text": "Takes the tough cover",
                                "why": f"{yn} guards the other team's top scorer, so {xn} guards someone easier."}))
    if rev is not None:
        # What x does for y, for the two mechanisms with a giver and a taker (y's screens and rolls).
        if py["handle"] >= .75 and px["scr_w"] >= .8 and rev["screens"] > 0:
            off.append((rev["screens"], {"key": "screens_for", "tone": "plus", "text": f"Freed by {xn}'s screens",
                                         "why": f"{xn} sets many of {yn}'s ball screens, and a strong screen springs "
                                                f"{yn}'s pull-up when the defense drops."}))
        if px["roll"] >= .85 and py["handle"] >= .7 and rev["roll"] > 0:
            off.append((rev["roll"], {"key": "roll_for", "tone": "plus", "text": f"Opens {xn}'s rolls",
                                      "why": f"Defenses drop less against {yn}'s pull-up, so {xn}'s rolls meet a hedge "
                                             f"or a trap instead of a big waiting at the rim."}))
    off.sort(key=lambda r: -abs(r[0]))
    de.sort(key=lambda r: -abs(r[0]))
    return {"offense": [r for _, r in off[:2]], "defense": [r for _, r in de[:1]]}


# ------------------------------------------------------------------------------------------------------ the payload
def team_fit(root: Path, active: Mapping[str, Any], save: Mapping[str, Any], team_id: str, player_id: str, *,
             minutes: Mapping[str, float] | None = None, without: Iterable[str] = (), adding: Iterable[str] = (),
             observed_rows: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """The selected player's fit with each teammate: reasons (the game's projection from ratings), the GM's choice for
    the pair, what happened (shared minutes, the score together) and friendship, apart. `without` / `adding` build a
    hypothetical roster (a trade or a signing): outgoing players leave first, incoming ones join."""
    from .player_friends import friends_of, is_close
    players = {str(p.get("id")): p for p in active.get("players", [])}
    gone = set(map(str, without))
    roster = [p for p in active.get("players", []) if p.get("team_id") == team_id and str(p.get("id")) not in gone]
    roster += [players[i] for i in map(str, adding) if i in players and i not in {str(p.get("id")) for p in roster}]
    means = means_for(root)
    rotation = []
    for p in roster:
        flat = flat_for_player(active, p)
        if flat is None:
            continue
        mins = float((minutes or {}).get(str(p["id"]), p.get("minutes_projection") or 0.0) or 0.0)
        rotation.append((str(p["id"]), card_for(str(p["id"]), p.get("name", ""), flat, means, _group(p)), mins))
    rotation.sort(key=lambda r: -r[2])
    cards = {pid: c for pid, c, _ in rotation}
    x = cards.get(str(player_id))
    if x is None:
        return {"player_id": player_id, "teammates": [], "status": "no_inputs"}
    ladder = _ladder(root)
    prefs = preferences(save, team_id)
    seen = observed_rows if observed_rows is not None else observed(save, team_id, cards)
    friends = {row["id"]: row for row in friends_of(save, player_id)}
    mins = {pid: m for pid, _, m in rotation}
    out = []
    playing = [r for r in rotation if r[2] > 0][:10]
    for yid, y, ym in rotation:
        if yid == str(player_id):
            continue
        others = _likely_others(str(player_id), yid, playing or rotation, _avg_cards(root)["wing"])
        t = pair_terms(x, y, others, root)
        rev = pair_terms(y, x, others, root)
        px_row, py_row = players.get(str(player_id), {}), players.get(yid, {})
        words = both_ways(str(player_id), yid, reasons(px_row, py_row, x, y, [x, y, *others], t, ladder, rev),
                          reasons(py_row, px_row, y, x, [y, x, *others], rev, ladder, t), px_row.get("name", ""))
        key = pair_key(player_id, yid)
        seen_row = (seen.get("pairs") or {}).get(key)
        friend = friends.get(yid)
        out.append({
            "player_id": yid, "name": players.get(yid, {}).get("name"),
            "offense": words["offense"], "defense": words["defense"],
            "with": [c.name for c in others],
            "mode": prefs.get(key, "auto"),
            "minutes": round(ym), "can_pair": mins.get(str(player_id), 0) > 0 and ym > 0,
            "observed": None if not seen_row else {
                "games": seen_row["games"], "minutes": seen_row["minutes"], "per_game": seen_row["per_game"],
                "recent_games": seen_row["recent_games"], "plus_minus": seen_row["plus_minus"],
                "for": seen_row["for"], "against": seen_row["against"]},
            "friend": None if not friend else {"close": is_close(friend), "bond": round(float(friend.get("bond") or 0), 2)},
        })
    return {"player_id": str(player_id), "name": players.get(str(player_id), {}).get("name"), "team_id": team_id,
            "teammates": out, "tracked_games": seen.get("games", 0),
            "hypothetical": bool(gone or list(adding))}


def mark_holds(fit: dict[str, Any], out_ids: Iterable[str]) -> dict[str, Any]:
    """A Together / Stagger choice rests while either player is out (the coach plays those nights without it, see
    stage2 coach._pair_claim); `hold` names who is out (family names), for the chart's "On hold" note."""
    outs = set(map(str, out_ids))
    owner = str(fit.get("player_id"))
    for mate in fit.get("teammates") or []:
        if mate.get("mode") not in ("together", "stagger"):
            continue
        who = [_first(name) for pid, name in ((owner, fit.get("name")), (str(mate.get("player_id")), mate.get("name")))
               if pid in outs]
        if who:
            mate["hold"] = " and ".join(who)
    return fit


def move_fit(root: Path, active: Mapping[str, Any], save: Mapping[str, Any], team_id: str, *, without: Iterable[str] = (),
             adding: Iterable[str] = (), minutes: Mapping[str, float] | None = None) -> dict[str, Any]:
    """The basketball side of a trade or a signing for one team. `incoming`: each arriving player's fit with the roster
    as it will be (the outgoing players gone, the other arrivals in). `leaving`: the fit each outgoing player has now
    with the teammates who stay. Only teammates with something to say are listed (a reason or a friendship), so an
    ordinary fit is an empty list."""
    gone, new = [str(i) for i in without], [str(i) for i in adding]
    players = {str(p.get("id")): p for p in active.get("players", [])}

    def notable(fit: Mapping[str, Any], skip: set[str]) -> list[dict[str, Any]]:
        return [{k: row[k] for k in ("player_id", "name", "offense", "defense", "friend")}
                for row in fit.get("teammates", []) if row["player_id"] not in skip
                and (row["offense"] or row["defense"] or row["friend"])]

    incoming = []
    for pid in new:
        if pid not in players:
            continue
        fit = team_fit(root, active, save, team_id, pid, minutes=minutes, without=gone, adding=new, observed_rows={})
        incoming.append({"player_id": pid, "name": players[pid].get("name"), "teammates": notable(fit, set(new) - {pid})})
    leaving = []
    for pid in gone:
        if pid not in players:
            continue
        fit = team_fit(root, active, save, team_id, pid, minutes=minutes, observed_rows={})
        # What leaves is what he did for the teammates who stay (not what they did for him).
        rows = []
        for row in notable(fit, set(gone)):
            kept = {side: [r for r in row[side] if r.get("by") == pid] for side in ("offense", "defense")}
            if kept["offense"] or kept["defense"] or row["friend"]:
                rows.append({**row, **kept})
        leaving.append({"player_id": pid, "name": players[pid].get("name"), "teammates": rows})
    return {"team_id": team_id, "without": gone, "adding": new, "incoming": incoming, "leaving": leaving}


def warm(root: Path) -> None:
    """Build the league tables the fit reasons read (percentile ladders, average players, the reference lineups), so
    the first Fit press does not wait for them. The server's background warm-up calls this."""
    _ladder(root)
    _avg_cards(root)
    _ref_defense(root)
    _ref_offense(root)
    _league(root)
