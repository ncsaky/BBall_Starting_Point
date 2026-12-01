"""Each team's projected strength over the next seasons, and its chance of being a serious contender in each
(TEAM-FIT step 2, user 2026-11-30: "look more sophisticatedly at the team's best players, how much realistic roster
talent growth/regression is expected from development and new draft picks, and ... see when, if at any point, the
team would be expected to reach serious title contention").

The AI's window labels read it (team_planning.projected_phase, since 2026-11-30). The importance tiers at the end of
this file are read-only until the user has judged them (scripts/importance_tiers_table.py).

Every table below was measured from the game's own ten hands-off seasons (TEN-SEASON-2 run ``ten-season-1129``,
seed 20261126, each season's opening-day league), so a projection agrees with how players grow, fade, re-sign and get
drafted in this game, not with outside age curves.

How a team's season is projected:
- **Players:** this season's on-court value (the AI's measure, `PlayerAssetValuation.on_court_value`) moved by the
  average yearly change for his age (AGE_CHANGE; a young player's development upside adds a little). A player under 23
  with a known potential follows the measured growth for his age and potential for three seasons instead
  (POTENTIAL_GROWTH). A player the contract model expects to have retired by then is gone.
- **Who is still there:** a player under contract that season counts in full. One whose contract has ended counts with
  the share of such players his team kept in the run (KEEP_SHARE, by age and level); the rest of his minutes go to a
  replacement-level player (the league's typical tenth man).
- **Draft picks:** each first-round pick the team holds becomes a rookie at the value a pick from that slot had in the
  run (ROOKIE_VALUE, by years since the draft). The slot comes from the original team's projected finish that season.
  Protections and swaps are not modelled yet.
- **Strength:** a fixed ten-man minutes ladder over the projected values, turned into the strength scale the window
  label uses by STRENGTH_FIT (fitted on 300 team-seasons of the run; it explains 88% of the spread, typical miss 1.1).
  Each team keeps its own offset from that fit (coach, fit, health), so season one equals today's strength exactly.
- **League level:** players who leave one team sign with another, and the run kept the league's top and spread
  steady, so each season's league average strength is held at today's.
- **Contender score:** the league-relative share the label already uses (exp((strength - best) / 3.5), normalised),
  in percent, per season, and the team's rank. A serious contender holds at least 1.3 times an average team's share.
"""
from __future__ import annotations

import math
from typing import Any

PROJECTION_SEASONS = 4

# Average one-season change in on-court value by age (players valued 45+, 4,400 player-seasons). Flat from 25 to 29,
# then a decline that steepens each year.
AGE_CHANGE = {19: 3.34, 20: 2.57, 21: 1.90, 22: 0.97, 23: 0.43, 24: 0.27, 25: 0.05, 26: 0.06, 27: -0.03, 28: -0.12,
              29: -0.14, 30: -0.69, 31: -1.36, 32: -1.72, 33: -2.08, 34: -2.70, 35: -3.47, 36: -3.50}
# At 22-23 development upside still separates players (upside 8+ gained 1.29 at 22 against 0.78 for 3-8): this much
# per point of upside away from 6, bounded.
UPSIDE_SLOPE, UPSIDE_CENTER, UPSIDE_MAX, UPSIDE_AGE = 0.08, 6.0, 0.6, 24

# Share of players whose contract ended that the same team still had the next season (players valued 50+).
STAR_VALUE, STARTER_VALUE = 66.0, 58.0
KEEP_SHARE = {
    ("young", "star"): 0.55, ("young", "starter"): 0.60, ("young", "role"): 0.29,
    ("prime", "star"): 0.68, ("prime", "starter"): 0.29, ("prime", "role"): 0.18,
    ("veteran", "star"): 0.74, ("veteran", "starter"): 0.34, ("veteran", "role"): 0.11,
    ("old", "star"): 0.44, ("old", "starter"): 0.31, ("old", "role"): 0.15,
}

# Mean on-court value of first-round picks by slot band and seasons since the draft (1 = his rookie season).
ROOKIE_VALUE = {
    3: (62.6, 65.0, 66.7, 67.9),
    10: (57.8, 60.1, 61.5, 62.0),
    20: (56.5, 58.0, 59.0, 59.6),
    30: (53.8, 54.6, 55.4, 56.9),
}

MINUTES_LADDER = (36, 34, 32, 30, 28, 24, 20, 16, 12, 8)
REPLACEMENT_RANK = 10        # the league's typical tenth man is the replacement level
STRENGTH_FIT = (5.20, 0.808, 0.170)   # strength = a + b * minutes-weighted value + c * best player's value
CONTENDER_SPREAD = 3.5       # team_planning's league-relative share
SERIOUS_SHARE_FACTOR = 1.3   # a serious contender: share at least 1.3 / teams (today's "peak" test). The old label also
                             # required being within 4.5 of the best team; with one dominant team (Oklahoma City 76.3)
                             # that left only three contenders, so the share alone decides.


# Young players grow with their public potential (the scouting estimate the user sees; the development model grows a
# player toward his true potential). Mean change in on-court value after 1, 2 and 3 seasons, by age and potential band,
# measured in the ten-season run (players valued 45+, 13 to 254 per cell). Potential separates growth less than its
# range suggests: at 19, 80+ grew +9.4 in three seasons against +5.0 below 68.
POTENTIAL_BANDS = (80.0, 74.0, 68.0, 0.0)
POTENTIAL_GROWTH = {
    19: ((3.62, 6.81, 9.36), (4.17, 6.83, 8.78), (2.68, 4.66, 6.94), (2.26, 3.76, 5.02)),
    20: ((3.09, 5.51, 6.61), (2.74, 4.36, 6.34), (2.32, 4.66, 6.37), (1.98, 3.36, 4.51)),
    21: ((2.44, 3.74, 4.38), (2.07, 3.57, 4.58), (2.40, 4.04, 4.24), (1.39, 2.10, 2.53)),
    22: ((1.29, 1.90, 2.53), (1.50, 2.31, 2.81), (1.60, 1.98, 2.40), (0.63, 0.99, 1.31)),
}
# The better outcomes are real: a quarter of 19-20-year-olds beat the mean path by 2.0 to 3.4 over three seasons, and
# 37% of those with potential 85+ reached 70 (about a top-30 player). The importance tiers use this upside path to ask
# whether a young player could become core (rising piece); the strength projection uses the mean path.
UPSIDE_PATH_PER_YEAR = 0.8
UPSIDE_PATH_YEARS = 3


def public_potential(player: dict[str, Any]) -> float | None:
    """The potential the user can see: the scouting estimate for a drafted prospect, else the player's potential."""
    value = (player.get("scouting_prior") or {}).get("potential") or player.get("potential")
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def potential_growth(age: float, potential: float, years: int) -> float | None:
    """Mean growth after ``years`` seasons (1-3) for a player under 23 with a known potential; None otherwise."""
    key = max(19, int(age))
    if key not in POTENTIAL_GROWTH or years <= 0:
        return None
    band = next(i for i, floor in enumerate(POTENTIAL_BANDS) if potential >= floor)
    return POTENTIAL_GROWTH[key][band][min(years, 3) - 1]


def age_change(age: float, upside: float = 0.0) -> float:
    key = max(min(AGE_CHANGE), min(max(AGE_CHANGE), int(age)))
    change = AGE_CHANGE[key]
    if age < UPSIDE_AGE:
        change += max(-UPSIDE_MAX, min(UPSIDE_MAX, (upside - UPSIDE_CENTER) * UPSIDE_SLOPE))
    return change


def projected_value(value: float, age: float, upside: float, years: int, potential: float | None = None,
                    upside_path: bool = False) -> float:
    """On-court value ``years`` seasons from now (0 = this season). A player under 23 with a known potential follows
    POTENTIAL_GROWTH for three seasons, then the age curve; ``upside_path`` adds the better-outcome path."""
    grown = potential_growth(age, potential, min(years, 3)) if potential is not None else None
    if grown is None:
        for step in range(years):
            value += age_change(age + step, upside)
    else:
        value += grown
        for step in range(3, years):
            value += age_change(age + step)
    if upside_path and age < 22:
        value += UPSIDE_PATH_PER_YEAR * min(years, UPSIDE_PATH_YEARS)
    return value


def keep_share(age: float, value: float) -> float:
    band = "young" if age < 25 else "prime" if age < 30 else "veteran" if age < 34 else "old"
    level = "star" if value >= STAR_VALUE else "starter" if value >= STARTER_VALUE else "role"
    return KEEP_SHARE[(band, level)]


def rookie_value(slot: float, years_since: int) -> float:
    band = next(limit for limit in sorted(ROOKIE_VALUE) if slot <= limit or limit == max(ROOKIE_VALUE))
    row = ROOKIE_VALUE[band]
    return row[min(len(row), max(1, years_since)) - 1]


STAR_RANK = 30               # a top-30 player in the league (about one a team) is a star to build around
STAR_STAY_SHARE = 0.5        # ... if he is more likely than not still on the team that season


def projected_star_line(values_desc: list[float], year: int) -> float:
    """Value of the league's STAR_RANK-th best player today. The league is held level (players leaving one team join
    another), so the same line applies in later seasons."""
    return values_desc[min(STAR_RANK, len(values_desc)) - 1] if values_desc else 99.0


# Availability for the importance tiers (the window label still counts injured players at full health, as the team's
# strength today does). Regular season length in days for a partial absence.
SEASON_DAYS = 174
NO_TIMELINE_LATER = 0.5   # out with no timeline for a return: half a chance he plays in later seasons


def availability(health: dict[str, Any] | None, start: int, today: str) -> tuple[float, float]:
    """(this season, later seasons) share of the season he is expected to play, from the injury report."""
    if not health or health.get("availability_status") != "out":
        return 1.0, 1.0
    label = str(health.get("current_injury_label") or "").lower()
    later = NO_TIMELINE_LATER if "no timeline" in label else 1.0
    if health.get("current_injury_severity") == "season_ending":
        return 0.0, later
    back = str(health.get("return_date") or "")
    try:
        from datetime import date
        days = (date.fromisoformat(back[:10]) - date.fromisoformat(today[:10])).days
    except ValueError:
        return 1.0, later
    return max(0.0, 1.0 - max(0, days) / SEASON_DAYS), later


def season_label(start_year: int) -> str:
    return f"{start_year}-{str(start_year + 1)[-2:]}"


def ladder_strength(entries: list[tuple[float, float]], replacement: float) -> tuple[float, float]:
    """(minutes-weighted value, expected best value) for (projected value, chance he is there) pairs."""
    entries = sorted(entries, key=lambda e: -e[0])
    total = weighted = 0.0
    for slot, minutes in enumerate(MINUTES_LADDER):
        value, here = entries[slot] if slot < len(entries) else (replacement, 1.0)
        weighted += minutes * (here * value + (1.0 - here) * replacement)
        total += minutes
    best = max((here * value + (1.0 - here) * replacement for value, here in entries), default=replacement)
    return weighted / total, best


def strength_from(weighted: float, best: float) -> float:
    a, b, c = STRENGTH_FIT
    return a + b * weighted + c * best


def project_league_windows(canonical: dict[str, Any], seasons: int = PROJECTION_SEASONS,
                           detail_team: str | None = None,
                           collect: dict[str, Any] | None = None) -> dict[str, list[dict[str, Any]]]:
    """{team_id: [{season, strength, rank, contender_share, serious}, ...]} for this season and the next ones.
    ``canonical`` needs the transaction context (valuations and team strategic states). ``detail_team`` adds that
    team's projected players to its rows (name, value, chance he is there), for checking a projection by hand.
    ``collect``, when given, is filled with each team's projected ladder per season for the importance tiers:
    {"replacement": value, "teams": {team_id: [[(player_id or None for a pick, value, chance he is there), ...], ...]}}."""
    from .contract_ai import projected_retirement_start_year
    from .transactions import maybe_float
    states = {s["team_id"]: s for s in canonical.get("team_strategic_states", [])}
    teams = [tid for tid in (t["id"] for t in canonical.get("teams", [])) if tid in states]
    values = {v["player_id"]: v for v in canonical.get("player_asset_valuations", [])}
    season = str((canonical.get("meta") or {}).get("active_season") or (canonical.get("meta") or {}).get("season") or "")
    if not season[:4].isdigit() or not teams:
        return {}       # a league without a season (some test leagues): no projection; the label keeps today's rule
    start = int(season[:4])
    rosters: dict[str, list[tuple[dict, dict]]] = {tid: [] for tid in teams}
    for player in canonical.get("players", []):
        tid = player.get("team_id")
        if tid in rosters and not player.get("_inactive_player") and player.get("id") in values:
            rosters[tid].append((player, values[player["id"]]))
    tenth = sorted(sorted((float(v["on_court_value"]) for _, v in roster), reverse=True)[REPLACEMENT_RANK - 1]
                   for roster in rosters.values() if len(roster) >= REPLACEMENT_RANK)
    replacement = tenth[len(tenth) // 2] if tenth else 52.0
    if collect is not None:
        from .transactions import player_position_bucket
        today = str((canonical.get("meta") or {}).get("current_date") or f"{start}-10-20")
        health = {h.get("player_id"): h for h in canonical.get("player_health_states", [])}
        ranked = sorted((float(v["on_court_value"]) for roster in rosters.values() for _, v in roster), reverse=True)
        collect.update({"replacement": replacement, "teams": {tid: [] for tid in teams},
                        "core_value_line": ranked[min(CORE_RANK, len(ranked)) - 1] if ranked else 99.0,
                        "players": {}})
        for roster in rosters.values():
            for player, value in roster:
                minutes = float(player.get("minutes_projection") or 0.0)
                if player.get("_trade_value_unavailable"):
                    minutes = max(minutes, float(player.get("_trade_value_minutes_projection") or 0.0))
                collect["players"][player["id"]] = {
                    "bucket": player_position_bucket(player),
                    "availability": availability(health.get(player["id"]), start, today),
                    "minutes": minutes,
                    "injured": bool(player.get("_trade_value_unavailable"))
                               or (health.get(player["id"]) or {}).get("availability_status") == "out",
                    "age": float(maybe_float(player.get("display_age", player.get("age"))) or 27.0),
                }

    contracts = {c.get("player_id"): c for c in canonical.get("contracts", []) if c.get("player_id")}

    def contract_end(player_id: str) -> int:
        rows = (contracts.get(player_id) or {}).get("seasons") or []
        years = [int(str(r.get("season"))[:4]) for r in rows if str(r.get("season") or "")[:4].isdigit()]
        return max(years) if years else start

    entries = {tid: [] for tid in teams}       # per team: (player, value row, contract end, retirement year)
    for tid, roster in rosters.items():
        for player, value in roster:
            entries[tid].append((player, value, contract_end(player["id"]),
                                 projected_retirement_start_year(player, start)))
    picks = [p for p in canonical.get("draft_picks", []) if int(p.get("round") or 0) == 1]

    out: dict[str, list[dict[str, Any]]] = {tid: [] for tid in teams}
    previous_rank: dict[str, float] = {}
    base_model: dict[str, float] = {}
    for year in range(seasons):
        label = season_label(start + year)
        model = {}
        details = []
        stars: dict[str, float] = {}
        for tid in teams:
            rows = []
            ids: list[str | None] = []
            upside_worth: dict[str, float] = {}
            for player, value, end, retire in entries[tid]:
                if retire is not None and retire <= start + year:
                    continue
                age = float(maybe_float(player.get("display_age", player.get("age"))) or 27.0)
                potential = public_potential(player) if age < 23 else None
                worth = projected_value(float(value["on_court_value"]), age, float(value.get("development_upside") or 0.0),
                                        year, potential)
                here = 1.0 if end >= start + year else keep_share(age + year, worth)
                rows.append((worth, here))
                ids.append(player["id"])
                if collect is not None:
                    upside_worth[player["id"]] = projected_value(
                        float(value["on_court_value"]), age, float(value.get("development_upside") or 0.0), year,
                        potential, upside_path=True)
                if tid == detail_team:
                    details.append((str(player.get("name")), round(worth, 1), here))
            for pick in picks:
                draft_year = int(str(pick.get("season") or "0")[:4])
                owner = pick.get("current_owner_team_id") or pick.get("team_id")
                if owner != tid or not start < draft_year <= start + year:
                    continue
                # A pick in the June draft of `draft_year` comes from the season that ends then.
                origin_rank = previous_rank.get(f"{pick.get('original_team_id')}:{draft_year - 1}")
                slot = (len(teams) + 1 - origin_rank) if origin_rank else float(pick.get("projected_pick_slot") or 15.5)
                rows.append((rookie_value(slot, start + year - draft_year + 1), 1.0))
                ids.append(None)
                if tid == detail_team:
                    details.append((f"{draft_year} pick (slot {slot:.0f})", rows[-1][0], 1.0))
            model[tid] = strength_from(*ladder_strength(rows, replacement))
            if collect is not None:
                collect["teams"][tid].append([(pid, worth, here, upside_worth.get(pid, worth) if pid else worth)
                                              for pid, (worth, here) in zip(ids, rows)])
            stars[tid] = max((worth for worth, here in rows if here >= STAR_STAY_SHARE), default=0.0)
        if year == 0:
            base_model = model
        strengths = {tid: float(states[tid]["contention_ceiling"]) + model[tid] - base_model[tid] for tid in teams}
        # Players who leave one team in free agency sign with another, and the ten-season run kept the league's top
        # and spread steady (best team about 76 every season): so the league's average strength is held at today's.
        drift = (sum(base_model.values()) - sum(model.values())) / len(teams)
        strengths = {tid: value + drift for tid, value in strengths.items()}
        # The league's STAR_RANK-th best projected player that season: a team with one at or above it who is likely
        # still there has a star to build around (Haliburton, Giannis), whatever its share.
        all_values = sorted((float(v["on_court_value"]) for v in values.values()), reverse=True)
        star_line = projected_star_line(all_values, year)
        best = max(strengths.values())
        mass = sum(math.exp((s - best) / CONTENDER_SPREAD) for s in strengths.values())
        for tid in teams:
            rank = 1 + sum(other > strengths[tid] for other in strengths.values())
            previous_rank[f"{tid}:{start + year}"] = rank
            share = math.exp((strengths[tid] - best) / CONTENDER_SPREAD) / mass
            out[tid].append({
                "season": label, "strength": round(strengths[tid], 2), "rank": rank,
                "contender_share": round(share * 100, 2),
                "serious": bool(share >= SERIOUS_SHARE_FACTOR / len(teams)),
                "has_star": bool(stars[tid] >= star_line),
            })
            if tid == detail_team:
                out[tid][-1]["players"] = sorted(details, key=lambda d: -d[1])
    return out


CLEAR_CONTENDER_FACTOR = 2.0  # twice an average team's share: a contender now whatever comes next
RISING_FACTOR = 1.25          # a later season's contender share this much above today's: on the rise
FADING_FACTOR = 0.75          # the last season's share this far below today's: past its peak
RELEVANT_SHARE = 2.0          # percent; below this a team is out of the title picture
RISING_SHARE = 3.0            # percent; rising to at least this (about a top-ten team) counts as on the rise


def projected_window(rows: list[dict[str, Any]], n_teams: int = 30) -> str:
    """The window the projected curve suggests (shown beside today's label for the user to judge; not used by the AI
    yet). peak: a serious contender this season and next, or a clear one now. entering: a serious contender in a later
    season, or clearly rising toward it. exiting: a contender this season only, or in the picture now and fading. middle: in the picture, or
    holding a star to build around, neither rising nor fading: it has to move up or tear down. rebuilding: out of the
    picture with no star, and not rising into it."""
    if not rows:
        return "rebuilding"
    now = rows[0]["contender_share"]
    later = [row["contender_share"] for row in rows[1:]]
    if rows[0]["serious"] and (len(rows) == 1 or rows[1]["serious"] or now >= CLEAR_CONTENDER_FACTOR * 100 / n_teams):
        return "peak"
    if rows[0]["serious"]:
        return "exiting"      # a contender this season only: the window is closing (Golden State with Curry at 38)
    if any(row["serious"] for row in rows[1:]) or (later and max(later) >= max(now * RISING_FACTOR, RISING_SHARE)):
        return "entering"
    if now >= RELEVANT_SHARE and later and max(later) <= now and later[-1] <= now * FADING_FACTOR:
        return "exiting"
    # The middle is not a place to stay (user, 2026-11-30): a team in the picture, or with a star to build around now
    # and next season (Indiana with Haliburton, Miami with Giannis), has to move up or tear down; its strategy decides
    # which and how patiently. Rebuilding is for a team out of the picture with no star.
    if now >= RELEVANT_SHARE or (rows[0].get("has_star") and (len(rows) == 1 or rows[1].get("has_star"))):
        return "middle"
    return "rebuilding"


def shifted_rows(table: dict[str, list[dict[str, Any]]], team_id: str, shift: float) -> list[dict[str, Any]]:
    """One team's rows with its projected strength moved by ``shift`` every season, the rest of the league fixed:
    its share, rank and contender test recomputed (for the label's no-flip rule)."""
    out = []
    n_teams = len(table)
    for year, row in enumerate(table[team_id]):
        mine = row["strength"] + shift
        others = [rows[year]["strength"] for tid, rows in table.items() if tid != team_id]
        best = max(others + [mine])
        mass = sum(math.exp((s - best) / CONTENDER_SPREAD) for s in others) + math.exp((mine - best) / CONTENDER_SPREAD)
        share = math.exp((mine - best) / CONTENDER_SPREAD) / mass
        out.append({**row, "strength": round(mine, 2), "rank": 1 + sum(s > mine for s in others),
                    "contender_share": round(share * 100, 2), "serious": bool(share >= SERIOUS_SHARE_FACTOR / n_teams)})
    return out


# ---------------------------------------------------------------------------------------------------------------------
# Importance tiers inside a team (TEAM-FIT step 3, user 2026-11-30: judge each player "relative to other assets on the
# team" to decide who is core long term and who the team re-signs, and how hard).
#
# What a tier means: how much the team needs this player on the court in the seasons it is playing for, given who else
# could do his job. It is not his price; decisions read the tier and the contract's value for money together.
#
# A player's weight to his team in a season is how much the team's projected strength falls without him. His minutes go
# first to the next teammate at his position (guard, wing, big), the rest of the rotation moving up behind, and a
# replacement-level player fills the last spot; with nobody at his position behind him, everyone moves up one place.
# So the same player counts for less behind better ones or with a good younger player at his spot, and the measure
# includes who is coming (young players growing toward their potential, draft picks). He is counted as if he stays,
# since the question is what keeping him is worth, but only for the share of each season he is expected to play.
#
# User review (2026-11-30) fixes: injuries count (Porziņģis, out with no timeline, is not core); young players grow
# with their potential and a young player who could become core is a rising piece (Peterson); position (Hartenstein,
# with younger centres behind him); and no team is forced to have a core: core also needs a player good enough to build
# around league-wide who gets real minutes from the coach (Paul Reed plays five).

# How much each projected season counts for what the team is playing for, by its window label.
IMPORTANCE_HORIZON = {
    "peak": (0.5, 0.3, 0.15, 0.05),        # this season and next
    "exiting": (0.6, 0.3, 0.1, 0.0),       # a last push, or getting value before the fall
    "entering": (0.2, 0.3, 0.3, 0.2),      # the seasons it is rising into
    "middle": (0.3, 0.3, 0.2, 0.2),
    "rebuilding": (0.1, 0.2, 0.3, 0.4),    # the seasons it is building for
}

# Tiers. Weights are in team strength points (the window label's scale).
CORE_LINE = 0.9           # a player whose loss costs at least this much matters like a core player
FADING_SHARE = 0.6        # core whose loss in the last projected seasons falls below this share of today's: core for now
USEFUL_LINE = 0.15        # over the team's horizon
RISING_USEFUL_LINE = 0.3  # in the last projected seasons
CORE_RANK = 60            # good enough to build around: at least the league's 60th-best on-court value (two a team)
CORE_MINUTES = 20.0       # ... and a real rotation player for his coach (before an injury)
RISING_MAX_AGE = 24       # a rising piece is a young player growing into a core role
TIER_ORDER = ("long_term_core", "core_for_now", "rising", "useful", "replaceable")
TIER_WORDS = {"long_term_core": "long-term core", "core_for_now": "core for now", "rising": "rising piece",
              "useful": "useful piece", "replaceable": "replaceable"}


def importance_tier(row: dict[str, Any]) -> str:
    """Long-term core: matters over the team's horizon and still does in the last projected seasons. Core for now:
    matters now or over the horizon but fades (Curry, Leonard, Durant), or a younger player at his spot closes the gap.
    Rising piece: a young player who could become core by the last seasons on his better path. Useful piece: a real
    part of the rotation. Replaceable: the rest. Both core tiers also need a player good enough to build around who
    plays real minutes (``row["builds"]``: good enough now and plays; ``row["builds_later"]``: good enough in the last
    seasons; ``row["plays"]``: real minutes now, so a young star like Flagg is long-term core); missing keys count as met."""
    weighted, now, later = float(row["weighted"]), float(row["now"]), float(row["later"])
    builds, builds_later = row.get("builds", True), row.get("builds_later", True)
    if (weighted >= CORE_LINE and later >= CORE_LINE and later >= FADING_SHARE * now and builds_later
            and row.get("plays", True)):
        return "long_term_core"
    if (weighted >= CORE_LINE or now >= CORE_LINE) and builds:
        return "core_for_now"
    if row.get("could_rise", False):
        return "rising"
    if weighted >= USEFUL_LINE or later >= RISING_USEFUL_LINE:
        return "useful"
    return "replaceable"


def ordered_strength(entries: list[tuple[float, float]], replacement: float) -> float:
    """Team strength for (value, chance he plays) pairs already in minutes order."""
    total = weighted = 0.0
    for slot, minutes in enumerate(MINUTES_LADDER):
        value, here = entries[slot] if slot < len(entries) else (replacement, 1.0)
        weighted += minutes * (here * value + (1.0 - here) * replacement)
        total += minutes
    best = max((here * value + (1.0 - here) * replacement for value, here in entries), default=replacement)
    return strength_from(weighted / total, best)


def strength_without(rows: list[tuple], player_id: str, replacement: float,
                     info: dict[str, dict[str, Any]] | None = None, later: bool = False,
                     worth_override: float | None = None) -> float:
    """How much the team's strength falls without ``player_id``, counting him as staying (for the share of the season
    he is expected to play). Rows are (player id or None for a pick, value, chance he is there[, upside value]).
    ``info`` gives each player's position bucket and availability; without it the removal is position-blind and
    everyone is fully available."""
    info = info or {}
    if not any(row[0] == player_id for row in rows):
        return 0.0

    def avail(pid: str | None) -> float:
        a = (info.get(pid) or {}).get("availability", (1.0, 1.0)) if pid else (1.0, 1.0)
        return a[1] if later else a[0]

    entries = []
    for row in rows:
        pid, worth, here = row[0], row[1], row[2]
        if pid == player_id:
            entries.append((pid, worth if worth_override is None else worth_override, avail(pid)))
        else:
            entries.append((pid, worth, here * avail(pid)))
    # Minutes order by what each player is expected to give (a player out for the season does not hold a slot).
    entries.sort(key=lambda e: -(e[2] * e[1] + (1.0 - e[2]) * replacement))
    k = next(i for i, e in enumerate(entries) if e[0] == player_id)
    with_him = ordered_strength([(v, h) for _, v, h in entries], replacement)
    bucket = (info.get(player_id) or {}).get("bucket")
    successor = next((i for i in range(k + 1, len(entries))
                      if bucket and entries[i][0] and (info.get(entries[i][0]) or {}).get("bucket") == bucket), None)
    if successor is None:
        rest = entries[:k] + entries[k + 1:]
    else:
        rest = entries[:k] + [entries[successor]] + entries[k + 1:successor] + entries[successor + 1:]
    return max(0.0, with_him - ordered_strength([(v, h) for _, v, h in rest], replacement))


def player_importance(canonical: dict[str, Any], labels: dict[str, str] | None = None,
                      collected: dict[str, Any] | None = None) -> dict[str, dict[str, dict[str, Any]]]:
    """{team_id: {player_id: {"by_season": [strength drop per season], "weighted": drop over the team's horizon,
    "now": this season's drop, "later": mean drop in the last two projected seasons, "value_now", "value_later",
    "tier": importance_tier}}}. Read-only for now: no AI decision reads the tier yet. ``labels`` maps team id to a
    window label (default: the team strategic states' window_phase)."""
    if collected is None:
        collected = {}
        project_league_windows(canonical, collect=collected)
    if not collected.get("teams"):
        return {}
    replacement = collected["replacement"]
    info = collected.get("players") or {}
    line = float(collected.get("core_value_line", 0.0))
    if labels is None:
        labels = {s["team_id"]: str(s.get("window_phase") or "middle") for s in canonical.get("team_strategic_states", [])}
    out: dict[str, dict[str, dict[str, Any]]] = {}
    for tid, seasons in collected["teams"].items():
        weights = IMPORTANCE_HORIZON.get(labels.get(tid, "middle"), IMPORTANCE_HORIZON["middle"])[:len(seasons)]
        ids = [row[0] for row in seasons[0] if row[0]] if seasons else []
        team: dict[str, dict[str, Any]] = {}
        for pid in ids:
            drops = [strength_without(rows, pid, replacement, info, later=year > 0) for year, rows in enumerate(seasons)]
            tail = range(max(0, len(seasons) - 2), len(seasons))
            later = [drops[y] for y in tail]
            worth = {y: next((row[1] for row in seasons[y] if row[0] == pid), None) for y in range(len(seasons))}
            upside = {y: next((row[3] for row in seasons[y] if row[0] == pid and len(row) > 3), worth[y])
                      for y in range(len(seasons))}
            later_worth = [worth[y] for y in tail if worth[y] is not None]
            upside_later = [upside[y] for y in tail if upside[y] is not None]
            meta = info.get(pid) or {}
            plays = meta.get("minutes", CORE_MINUTES) >= CORE_MINUTES or (meta.get("injured") and not meta.get("minutes"))
            value_now = worth[0] if worth[0] is not None else 0.0
            value_later = sum(later_worth) / len(later_worth) if later_worth else 0.0
            upside_value = sum(upside_later) / len(upside_later) if upside_later else 0.0
            # A rising player is judged on the last projected season, while he is still growing.
            final = len(seasons) - 1
            upside_final = upside[final] if upside[final] is not None else 0.0
            upside_drop = strength_without(seasons[final], pid, replacement, info, later=True,
                                           worth_override=upside_final) if final >= 0 else 0.0
            row = {
                "by_season": [round(d, 3) for d in drops],
                "weighted": round(sum(w * d for w, d in zip(weights, drops)) / (sum(weights) or 1.0), 3),
                "now": round(drops[0], 3) if drops else 0.0,
                "later": round(sum(later) / len(later), 3) if later else 0.0,
                "value_now": round(value_now, 2), "value_later": round(value_later, 2),
                "upside_later": round(upside_value, 2),
                "builds": bool(value_now >= line and plays),
                "builds_later": bool(value_later >= line),
                "plays": bool(plays),
                "could_rise": bool(meta.get("age", 30.0) <= RISING_MAX_AGE and upside_final >= line
                                   and upside_drop >= CORE_LINE),
            }
            row["tier"] = importance_tier(row)
            team[pid] = row
        out[tid] = team
    return out
