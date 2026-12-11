"""A team's playstyle identity: one short analyst phrase for its offense and one for its defense, the one or two players
the style runs through, and a few league-ranked style bars (a gift for the user, 2026-12-11).

The user's taste follows Nerd Sesh, Basketball Index and Taylor Metrics: analytics talk that tells teams apart ("five-out,
drive-and-kick", "heliocentric through Doncic", "drop coverage, protect the rim"). Every word here comes from what the
engine plays or produces (AGENTS.md rule 4):

- The season so far (box scores the engine wrote): possessions per game, where the shots come from (threes, rim
  attempts, the twos in between), assists per made shot, how much of the team's shooting and turnovers one player carries,
  offensive rebound share, turnovers forced, blocks per opposing rim attempt, opposing rim and three-point attempt shares,
  and free throws allowed.
- The engine's own inputs for the roster the coach plays now (stage2.cards, the same cards the possession loop reads,
  weighted by the coach's planned minutes): each player's pace habit, shot menu (rim, short, midrange, three; off a pass
  or self-created), usage, offensive-glass pull and crash habit, ball pressure, rim protection, defensive fouling; and the
  coverage the engine's pick-and-roll call (stage2.screens) gives this roster under its head coach's scheme
  (stage2.schemes): drop, switch, show and trap shares.

Each measure is placed against the league as a z-score among the 30 teams; the season's z-score and the inputs' z-score
are blended by games played (stats count half after GAMES_HALF games), so a team in October still has an identity and
a team in March reads from what it has done. Coverage words come only from the engine's call, since box scores do not
record coverages. Deterministic: the same save gives the same words.
"""
from __future__ import annotations

import math
from statistics import mean, pstdev
from types import SimpleNamespace
from typing import Any, Mapping

VERSION = "team_identity_v1_2026_12_11"
GAMES_HALF = 8.0          # games after which the season's numbers weigh as much as the roster's inputs
ROTATION = 10             # players in the planned rotation read for the inputs

# The measures, with the side of the ball and whether the season box scores carry them.
MEASURES = (
    "pace", "three", "rim", "mid", "ball", "heli", "oreb", "protect",
    "pressure", "rim_d", "paint", "arc", "foul", "drop", "switch", "aggr",
)
# The league-ranked bars (the style chart): key, label, what the hover says the number is.
CHART = (
    ("pace", "Pace", "possessions per game"),
    ("three", "Threes", "share of shots from three"),
    ("rim", "Rim attempts", "share of shots at the rim"),
    ("ball", "Ball movement", "assists per made shot"),
    ("oreb", "Offensive glass", "share of its misses it rebounds"),
    ("pressure", "Defensive pressure", "turnovers forced per 100 possessions"),
)

RIM_KINDS = ("rim_drive", "rim_finish", "putback")
THREE_KINDS = ("three_corner", "three_catch", "three_pull")
MID_KINDS = ("floater", "hook", "short_finish", "short_jumper", "mid_catch", "mid_pull")
PASS_KINDS = ("rim_finish", "short_finish", "mid_catch", "three_corner", "three_catch")


# ------------------------------------------------------------------------------------------------ the season so far

def _f(row: Mapping[str, Any], key: str) -> float:
    try:
        return float(row.get(key) or 0.0)
    except (TypeError, ValueError):
        return 0.0


def season_measures(team_logs: list[dict[str, Any]], player_logs: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Per team: {"games", "values": {measure: number}, "carry": {player_id: share of the team's load},
    "minutes": {player_id: minutes}} from this season's team and player game logs."""
    team_game: dict[tuple[str, str], dict[str, float]] = {}
    players: dict[str, dict[str, dict[str, float]]] = {}
    for row in player_logs:
        tid, gid = str(row.get("team_id") or ""), str(row.get("game_id") or "")
        if not tid or not gid:
            continue
        acc = team_game.setdefault((gid, tid), {})
        for key in ("fga", "fg3a", "fgm", "fta", "assists", "turnovers", "rim_attempts", "blocks", "steals"):
            acc[key] = acc.get(key, 0.0) + _f(row, key)
        pid = str(row.get("player_id") or "")
        p = players.setdefault(tid, {}).setdefault(pid, {"load": 0.0, "assists": 0.0, "minutes": 0.0})
        p["load"] += _f(row, "fga") + .44 * _f(row, "fta") + _f(row, "turnovers")
        p["assists"] += _f(row, "assists")
        p["minutes"] += _f(row, "minutes")
    by_game: dict[str, list[dict[str, Any]]] = {}
    for row in team_logs:
        by_game.setdefault(str(row.get("game_id") or ""), []).append(row)
    totals: dict[str, dict[str, float]] = {}
    for gid, rows in by_game.items():
        if len(rows) != 2:
            continue
        for me, them in ((rows[0], rows[1]), (rows[1], rows[0])):
            tid, oid = str(me.get("team_id")), str(them.get("team_id"))
            t = totals.setdefault(tid, {})
            mine, theirs = team_game.get((gid, tid), {}), team_game.get((gid, oid), {})
            add = {
                "games": 1.0, "poss": _f(me, "possessions"), "opp_poss": _f(them, "possessions"),
                "oreb": _f(me, "offensive_rebounds"), "opp_dreb": _f(them, "defensive_rebounds"),
                "tov": _f(me, "turnovers"), "opp_tov": _f(them, "turnovers"), "opp_fta": _f(them, "fta"),
                "opp_fga": _f(them, "fga"),
                "fga": mine.get("fga", 0.0), "fg3a": mine.get("fg3a", 0.0), "fgm": mine.get("fgm", 0.0),
                "ast": mine.get("assists", 0.0), "rim": mine.get("rim_attempts", 0.0), "blk": mine.get("blocks", 0.0),
                "opp_rim": theirs.get("rim_attempts", 0.0), "opp_fg3a": theirs.get("fg3a", 0.0),
                "opp_pfga": theirs.get("fga", 0.0),
            }
            for key, value in add.items():
                t[key] = t.get(key, 0.0) + value
    out: dict[str, dict[str, Any]] = {}
    for tid, t in totals.items():
        g = t["games"]
        fga, pfga = max(1.0, t["fga"]), max(1.0, t["opp_pfga"])
        load = {pid: p["load"] + .5 * p["assists"] for pid, p in players.get(tid, {}).items()}
        total_load = sum(load.values()) or 1.0
        carry = sorted((share / total_load for share in load.values()), reverse=True)
        values = {
            "pace": t["poss"] / g,
            "three": t["fg3a"] / fga,
            "rim": t["rim"] / fga,
            "mid": max(0.0, 1.0 - (t["fg3a"] + t["rim"]) / fga),
            "ball": t["ast"] / max(1.0, t["fgm"]),
            "heli": carry[0] + .5 * (carry[1] if len(carry) > 1 else 0.0) if carry else 0.0,
            "oreb": t["oreb"] / max(1.0, t["oreb"] + t["opp_dreb"]),
            "protect": -100.0 * t["tov"] / max(1.0, t["poss"]),
            "pressure": 100.0 * t["opp_tov"] / max(1.0, t["opp_poss"]),
            "rim_d": t["blk"] / max(1.0, t["opp_rim"]),
            "paint": -t["opp_rim"] / pfga,
            "arc": -t["opp_fg3a"] / pfga,
            "foul": t["opp_fta"] / max(1.0, t["opp_fga"]),
        }
        out[tid] = {"games": int(g), "values": values,
                    "carry": {pid: v / total_load for pid, v in load.items()},
                    "minutes": {pid: p["minutes"] for pid, p in players.get(tid, {}).items()}}
    return out


# ------------------------------------------------------------------------------------------------ the engine's inputs

def _menu_shares(card) -> dict[str, float]:
    from .stage2.cards import KINDS
    total = sum(card.menu) or 1.0
    by_kind = {KINDS[i][0]: w / total for i, w in enumerate(card.menu)}
    return {
        "rim": sum(by_kind.get(k, 0.0) for k in RIM_KINDS),
        "three": sum(by_kind.get(k, 0.0) for k in THREE_KINDS),
        "mid": sum(by_kind.get(k, 0.0) for k in MID_KINDS),
        "pass": sum(by_kind.get(k, 0.0) for k in PASS_KINDS),
    }


def coverage_mix(cards: list[tuple[Any, float, str]], scheme: tuple[float, float]) -> dict[str, float]:
    """The engine's pick-and-roll coverage call (stage2.screens.coverage_probabilities) for this roster, averaged over
    its screen pairs weighted by minutes: a big's screen is defended by the team's bigs (or its biggest players), the
    ball by its guards and wings, against a league-average handler. {"switch", "drop", "show", "blitz"} shares."""
    from .stage2 import screens as SC
    bigs = [(c, w) for c, w, g in cards if g == "big"] or sorted(((c, w) for c, w, _ in cards), key=lambda x: -x[0].height)[:2]
    smalls = [(c, w) for c, w, g in cards if g != "big"] or [(c, w) for c, w, _ in cards]
    handler = SimpleNamespace(pull_threat=0.0)
    acc = {"switch": 0.0, "drop": 0.0, "show": 0.0, "blitz": 0.0}
    weight = 0.0
    for screener_def, ws in bigs:
        for ball_def, wb in smalls:
            w = ws * wb
            if w <= 0:
                continue
            probs = SC.coverage_probabilities(handler, screener_def, ball_def, True, scheme=scheme)
            for key, p in zip(("switch", "drop", "show", "blitz"), probs):
                acc[key] += w * p
            weight += w
    return {key: value / weight for key, value in acc.items()} if weight else {key: .25 for key in acc}


def input_measures(root, active: Mapping[str, Any], save: Mapping[str, Any], team_id: str,
                   coach=None, team_abbrev: str = "") -> dict[str, Any]:
    """The measures from the cards the engine plays with, for the roster the coach plans to play now."""
    from .stage2.cards import card_for, flat_for_player, generic_flat, means_for
    from .stage2.engine import _group
    from .stage2.schemes import scheme_for
    means, generic = means_for(root), generic_flat(root)
    plan = dict((save.get("rotation_snapshots") or {}).get(team_id) or {})
    roster = [p for p in active.get("players", []) if p.get("team_id") == team_id and not p.get("_inactive_player")]
    baselines = save.get("rotation_baselines") or {}
    def planned(p):
        value = plan.get(p["id"])
        return float(value if value is not None else baselines.get(p["id"], 0.0) or 0.0)
    roster.sort(key=lambda p: (-planned(p), str(p.get("id"))))
    rows = []
    for p in roster[:ROTATION]:
        minutes = planned(p)
        if minutes <= 0:
            continue
        flat = flat_for_player(active, p) or generic
        rows.append((p, card_for(p.get("id") or p.get("name"), p.get("name", ""), flat, means, _group(p)), minutes, _group(p)))
    if not rows:
        return {"values": {}, "carry": {}}
    total_min = sum(m for _, _, m, _ in rows)
    w = {id(c): m / total_min for _, c, m, _ in rows}
    load = {p["id"]: c.usage * m for p, c, m, _ in rows}
    total_load = sum(load.values()) or 1.0
    shot_w = {p["id"]: c.usage * m / total_load for p, c, m, _ in rows}
    shares = {p["id"]: _menu_shares(c) for p, c, _, _ in rows}
    def shot_mean(key):
        return sum(shot_w[pid] * shares[pid][key] for pid in shares)
    def minute_mean(fn):
        return sum(w[id(c)] * fn(c) for _, c, _, _ in rows)
    carry = sorted((v / total_load for v in load.values()), reverse=True)
    bigs = [(c, m) for _, c, m, g in rows if g == "big"]
    rim_d = (sum(c.rim_d * m for c, m in bigs) / sum(m for _, m in bigs)) if bigs else minute_mean(lambda c: c.rim_d)
    scheme = scheme_for(coach, team_abbrev)
    cov = coverage_mix([(c, m, g) for _, c, m, g in rows], scheme)
    values = {
        "pace": minute_mean(lambda c: c.pace + .5 * c.trans_pref),
        "three": shot_mean("three"),
        "rim": shot_mean("rim"),
        "mid": shot_mean("mid"),
        "ball": shot_mean("pass"),
        "heli": carry[0] + .5 * (carry[1] if len(carry) > 1 else 0.0),
        "oreb": minute_mean(lambda c: math.log(max(1e-6, c.reb.off_ability)) + 2.0 * float(c.flat.get("T12", .3))),
        "protect": -minute_mean(lambda c: c.to_logit * c.usage),
        "pressure": minute_mean(lambda c: c.press_d + .5 * math.log(max(1e-6, c.stl_w))),
        "rim_d": rim_d + .3 * minute_mean(lambda c: math.log(max(1e-6, c.blk_w))),
        "paint": rim_d,
        "arc": minute_mean(lambda c: c.closeout_d),
        "foul": minute_mean(lambda c: c.d_foul),
        "drop": cov["drop"],
        "switch": cov["switch"],
        "aggr": cov["show"] + 2.0 * cov["blitz"],
    }
    return {"values": values, "carry": {pid: v / total_load for pid, v in load.items()}, "coverage": cov,
            "scheme": scheme}


# ------------------------------------------------------------------------------------------------ blending and words

def _z(values: dict[str, float]) -> dict[str, float]:
    if len(values) < 2:
        return {k: 0.0 for k in values}
    mu, sd = mean(values.values()), pstdev(values.values())
    return {k: (v - mu) / sd if sd > 1e-12 else 0.0 for k, v in values.items()}


def blend(season: Mapping[str, Mapping[str, Any]], inputs: Mapping[str, Mapping[str, Any]]) -> dict[str, dict[str, float]]:
    """{team_id: {measure: blended z}}: the season's z-score and the inputs' z-score, weighted by games played."""
    teams = sorted(set(season) | set(inputs))
    out: dict[str, dict[str, float]] = {tid: {} for tid in teams}
    for key in MEASURES:
        zs = _z({tid: s["values"][key] for tid, s in season.items() if key in s.get("values", {})})
        zi = _z({tid: i["values"][key] for tid, i in inputs.items() if key in i.get("values", {})})
        for tid in teams:
            g = float((season.get(tid) or {}).get("games") or 0)
            ws = g / (g + GAMES_HALF) if tid in zs else 0.0
            if tid not in zi:
                ws = 1.0 if tid in zs else 0.0
            if tid not in zs and tid not in zi:
                continue
            out[tid][key] = ws * zs.get(tid, 0.0) + (1.0 - ws) * zi.get(tid, 0.0)
    return out


def short_name(name: str) -> str:
    parts = [p for p in str(name or "").split() if p.rstrip(".").lower() not in {"jr", "sr", "ii", "iii", "iv"}]
    return parts[-1] if parts else str(name or "")


# Each candidate is (score, phrase, measures it speaks for, lead): scores are in z units. A strong style leads; a lead
# of False marks a word that only finishes a phrase ("crash the offensive glass") unless nothing else fits. Milder
# phrases (a lower bar, a lower score) give every team words of its own without overclaiming.
Candidate = tuple[float, str, frozenset, bool]


def offense_candidates(z: Mapping[str, float], hub: Mapping[str, Any] | None) -> list[Candidate]:
    g = lambda k: float(z.get(k, 0.0))
    c: list[Candidate] = []
    add = lambda score, phrase, keys, lead=True: c.append((score, phrase, frozenset(keys), lead))
    who = short_name(hub.get("name")) if hub else ""
    if hub and g("heli") > .7:
        big = hub.get("size") == "big"
        post = big and any(w in (hub.get("label") or "") for w in ("Post", "Point Center", "Hub"))
        if post:
            phrase = f"Post-hub through {who}"
        elif big:
            phrase = f"Big-man hub through {who}"
        else:
            phrase = f"Heliocentric through {who}" if g("heli") > 1.2 else f"Runs through {who}"
        add(9.0 + g("heli"), phrase, {"heli", "ball"})   # the hub always leads when there is one
    if g("pace") > .5 and g("three") > .3:
        add(min(g("pace"), g("three")) + .6, "Pace-and-space", {"pace", "three"})
    if g("three") > .3 and g("rim") > .1 and g("mid") < -.2:
        add((g("three") + g("rim") - g("mid")) / 3 + .5, "Five-out, drive-and-kick", {"three", "rim", "mid"})
    if g("three") > 1.0:
        add(g("three"), "Let it fly from three", {"three"})
    elif g("three") > .3:
        add(g("three") * .7, "Spread the floor", {"three"})
    if g("rim") > .6 and g("three") < .2:
        add(g("rim") + .1, "Paint-first, attack the rim", {"rim", "three"})
    elif g("rim") > .3:
        add(g("rim") * .7, "Attack the rim", {"rim"})
    # The midrange is what is left after threes and rim attempts, so it is often high when nothing else is: it counts
    # a little less than the shot choices that define a style.
    if g("mid") > .7:
        add(g("mid") * .8, "Midrange shot-makers", {"mid"})
    elif g("mid") > .3:
        add(g("mid") * .6, "Live in the midrange", {"mid"})
    if g("ball") > .6 and g("heli") < .3:
        add(g("ball") + .1, "Share-the-ball motion", {"ball", "heli"})
    elif g("ball") > .3:
        add(g("ball") * .7, "Move the ball", {"ball"})
    if g("pace") > 1.0:
        add(g("pace"), "Push in transition", {"pace"})
    elif g("pace") > .4:
        add(g("pace") * .6, "Up-tempo", {"pace"})
    if g("pace") < -.7:
        add(-g("pace"), "Grind-it-out half court", {"pace"}, lead=False)
    if g("oreb") > .7:
        add(g("oreb"), "Crash the offensive glass", {"oreb"}, lead=g("oreb") > 1.3)
    if g("protect") > 1.0:
        add(g("protect") - .2, "take care of the ball", {"protect"}, lead=False)
    if g("three") < -1.0:
        add(-g("three") - .2, "Inside-out, few threes", {"three"})
    return c


def defense_candidates(z: Mapping[str, float]) -> list[Candidate]:
    g = lambda k: float(z.get(k, 0.0))
    c: list[Candidate] = []
    add = lambda score, phrase, keys, lead=True: c.append((score, phrase, frozenset(keys), lead))
    if g("drop") > .4:
        if g("rim_d") > .4:
            add((g("drop") + g("rim_d")) / 2 + .2, "Drop coverage, protect the rim", {"drop", "rim_d", "switch", "aggr"})
        else:
            add(g("drop"), "Drop coverage", {"drop", "switch", "aggr"})
    if g("switch") > 1.4:
        add(g("switch") + .2, "Switch-everything", {"switch", "drop"})
    elif g("switch") > .7:
        add(g("switch"), "Switch-heavy", {"switch", "drop"})
    if g("aggr") > .6:
        add(g("aggr"), "Blitz and hedge ball screens", {"aggr", "drop"})
    elif g("aggr") > .3:
        add(g("aggr") * .7, "Show and recover", {"aggr", "drop"})
    if g("pressure") > .6:
        add(g("pressure") + .1, "Ball-pressure, force turnovers", {"pressure"})
    elif g("pressure") > .3:
        add(g("pressure") * .7, "Active hands", {"pressure"})
    if g("rim_d") > .8:
        add(g("rim_d"), "Shot-blocking backline", {"rim_d"})
    elif g("rim_d") > .3:
        add(g("rim_d") * .7, "Protect the rim", {"rim_d"})
    if g("paint") > .7:
        concede = g("arc") < -.3
        add(g("paint"), "Pack the paint, concede threes" if concede else "Wall off the paint",
            {"paint", "arc"} if concede else {"paint"})
    if g("arc") > .8:
        add(g("arc"), "Run shooters off the line", {"arc"})
    elif g("arc") > .3:
        add(g("arc") * .7, "Close out hard", {"arc"})
    if g("foul") < -.9:
        add(-g("foul") - .1, "no free throws", {"foul"}, lead=False)
    if g("foul") > 1.0:
        add(g("foul") - .1, "foul-prone, physical", {"foul"}, lead=False)
    return c


def compose(candidates: list[Candidate], fallback: str) -> str:
    """The best phrase that can lead, then the best one that speaks for other measures, as long as the whole keeps to
    one comma ("Heliocentric through Doncic, pace-and-space")."""
    ranked = sorted(candidates, key=lambda c: (-c[0], c[1]))
    leads = [cand for cand in ranked if cand[3]] or ranked
    if not leads:
        return fallback
    first = leads[0]
    lead = first[1][0].upper() + first[1][1:]
    if "," in lead:
        return lead
    for score, phrase, keys, _ in ranked:
        if (score, phrase) == (first[0], first[1]) or keys & first[2] or score < .45:
            continue
        tail = phrase.split(",")[0]   # a two-part phrase follows by its first half ("paint-first", "drop coverage")
        if len(lead) + len(tail) > 52:
            continue
        return f"{lead}, {tail[0].lower() + tail[1:]}"
    return lead


def describe(z: Mapping[str, float], hub: Mapping[str, Any] | None) -> dict[str, str]:
    return {"offense": compose(offense_candidates(z, hub), "Balanced half court"),
            "defense": compose(defense_candidates(z), "Stay home, no frills")}


def ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


# ------------------------------------------------------------------------------------------------ the league table

def league_identities(root, active: Mapping[str, Any], save: Mapping[str, Any],
                      player_logs: list[dict[str, Any]], label_for=None) -> dict[str, dict[str, Any]]:
    """{team_id: identity} for every team: offense and defense phrases, the players it is built around, and the
    style chart's league ranks. label_for(player_id) gives a player's playstyle label (player_archetype)."""
    from .history_store import active_season_floor
    from .save import save_coach_ratings
    floor = active_season_floor(dict(save))
    team_logs = [row for row in save.get("team_game_logs") or [] if str(row.get("date") or "") >= floor]
    logs = [row for row in player_logs if str(row.get("date") or "") >= floor]
    season = season_measures(team_logs, logs)
    coaches = save_coach_ratings(dict(active), dict(save))
    teams = {t["id"]: t for t in active.get("teams", [])}
    inputs = {tid: input_measures(root, active, save, tid, coaches.get(tid), t.get("abbrev", "")) for tid, t in teams.items()}
    z = blend(season, inputs)
    players = {p["id"]: p for p in active.get("players", [])}
    out: dict[str, dict[str, Any]] = {}
    for tid in teams:
        zt = z.get(tid, {})
        s, i = season.get(tid) or {}, inputs.get(tid) or {}
        games = int(s.get("games") or 0)
        ws = games / (games + GAMES_HALF)
        # Who the style runs through: the current roster's share of the load (shots, free throws, turnovers and half
        # the assists), the season's blended with the inputs' the same way as the measures.
        carry: dict[str, float] = {}
        for pid, share in (s.get("carry") or {}).items():
            if (players.get(pid) or {}).get("team_id") == tid:
                carry[pid] = carry.get(pid, 0.0) + ws * share
        for pid, share in (i.get("carry") or {}).items():
            carry[pid] = carry.get(pid, 0.0) + (1.0 - ws) * share
        order = sorted(carry.items(), key=lambda kv: (-kv[1], kv[0]))
        built = []
        for pid, share in order[:2]:
            if built and share < .72 * built[0]["share"]:
                break
            p = players.get(pid) or {}
            label = label_for(pid) if label_for else None
            from .stage2.engine import _group
            built.append({"id": pid, "name": p.get("name"), "share": round(share, 3), "label": (label or {}).get("label"),
                          "size": _group(p), "headshot_url": p.get("headshot_url"), "position": p.get("position")})
        hub = built[0] if built else None
        words = describe(zt, hub)
        ranks = {}
        for key, label, unit in CHART:
            ordered = sorted((t for t in z if key in z[t]), key=lambda t: (-z[t][key], t))
            rank = ordered.index(tid) + 1 if tid in ordered else None
            value = (s.get("values") or {}).get(key) if games else None
            ranks[key] = {"label": label, "rank": rank, "of": len(ordered), "value": value, "unit": unit}
        out[tid] = {"version": VERSION, "offense": words["offense"], "defense": words["defense"], "built_around": built,
                    "chart": [ranks[key] | {"key": key} for key, _, _ in CHART], "games": games,
                    "season_weight": round(ws, 2), "z": {k: round(v, 3) for k, v in zt.items()},
                    "coverage": {k: round(v, 3) for k, v in (i.get("coverage") or {}).items()}}
    return out
