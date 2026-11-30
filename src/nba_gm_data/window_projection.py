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
  average yearly change for his age (AGE_CHANGE; a young player's development upside adds a little). A player the
  contract model expects to have retired by then is gone.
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


def age_change(age: float, upside: float = 0.0) -> float:
    key = max(min(AGE_CHANGE), min(max(AGE_CHANGE), int(age)))
    change = AGE_CHANGE[key]
    if age < UPSIDE_AGE:
        change += max(-UPSIDE_MAX, min(UPSIDE_MAX, (upside - UPSIDE_CENTER) * UPSIDE_SLOPE))
    return change


def projected_value(value: float, age: float, upside: float, years: int) -> float:
    """On-court value ``years`` seasons from now (0 = this season)."""
    for step in range(years):
        value += age_change(age + step, upside)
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
        collect.update({"replacement": replacement, "teams": {tid: [] for tid in teams}})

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
            for player, value, end, retire in entries[tid]:
                if retire is not None and retire <= start + year:
                    continue
                age = float(maybe_float(player.get("display_age", player.get("age"))) or 27.0)
                worth = projected_value(float(value["on_court_value"]), age, float(value.get("development_upside") or 0.0), year)
                here = 1.0 if end >= start + year else keep_share(age + year, worth)
                rows.append((worth, here))
                ids.append(player["id"])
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
                collect["teams"][tid].append([(pid, worth, here) for pid, (worth, here) in zip(ids, rows)])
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
# A player's weight to his team in a season is how much the team's projected strength falls without him: the players
# behind him move up the minutes ladder and a replacement-level player fills the last spot. So a good player behind
# better ones counts for less than the same player who is the team's best, and the measure already includes who is
# coming (young players growing, draft picks). He is counted as if he stays (an expiring player at full weight), since
# the question is what keeping him is worth. Positions are not modelled yet: the ladder is position-blind.

# How much each projected season counts for what the team is playing for, by its window label.
IMPORTANCE_HORIZON = {
    "peak": (0.5, 0.3, 0.15, 0.05),        # this season and next
    "exiting": (0.6, 0.3, 0.1, 0.0),       # a last push, or getting value before the fall
    "entering": (0.2, 0.3, 0.3, 0.2),      # the seasons it is rising into
    "middle": (0.3, 0.3, 0.2, 0.2),
    "rebuilding": (0.1, 0.2, 0.3, 0.4),    # the seasons it is building for
}


# Tiers. The lines are in team strength points (the window label's scale), set from the spread on a new seed-7 save
# (450 rostered players: 10% of them cost their team 1.3 or more, 20% 0.74, half 0.09 or less).
CORE_LINE = 0.9           # a player whose loss costs at least this much is core (about the league's top 12%)
FADING_SHARE = 0.6        # core whose loss in the last projected seasons falls below this share of today's: core for now
USEFUL_LINE = 0.15        # over the team's horizon
RISING_USEFUL_LINE = 0.3  # in the last projected seasons
TIER_ORDER = ("long_term_core", "core_for_now", "rising", "useful", "replaceable")
TIER_WORDS = {"long_term_core": "long-term core", "core_for_now": "core for now", "rising": "rising piece",
              "useful": "useful piece", "replaceable": "replaceable"}


def importance_tier(row: dict[str, Any]) -> str:
    """Long-term core: matters over the team's horizon and still does in the last projected seasons. Core for now:
    matters now or over the horizon but fades (Curry, Leonard, Durant). Rising piece: not yet, but core by the last
    seasons (a young player growing into it). Useful piece: a real part of the rotation. Replaceable: the rest."""
    weighted, now, later = float(row["weighted"]), float(row["now"]), float(row["later"])
    if weighted >= CORE_LINE and later >= CORE_LINE and later >= FADING_SHARE * now:
        return "long_term_core"
    if weighted >= CORE_LINE or now >= CORE_LINE:
        return "core_for_now"
    if later >= CORE_LINE:
        return "rising"
    if weighted >= USEFUL_LINE or later >= RISING_USEFUL_LINE:
        return "useful"
    return "replaceable"


def strength_without(rows: list[tuple[str | None, float, float]], player_id: str, replacement: float) -> float:
    """Team strength (on the fitted scale, without the team's own offset) with and without ``player_id``, counting him
    as staying. Returns the drop."""
    kept = [(worth, 1.0 if pid == player_id else here) for pid, worth, here in rows]
    if not any(pid == player_id for pid, _, _ in rows):
        return 0.0
    without = [(worth, here) for pid, worth, here in rows if pid != player_id]
    return strength_from(*ladder_strength(kept, replacement)) - strength_from(*ladder_strength(without, replacement))


def player_importance(canonical: dict[str, Any], labels: dict[str, str] | None = None,
                      collected: dict[str, Any] | None = None) -> dict[str, dict[str, dict[str, Any]]]:
    """{team_id: {player_id: {"by_season": [strength drop per season], "weighted": drop over the team's horizon,
    "now": this season's drop, "later": mean drop in the last two projected seasons, "tier": importance_tier}}}.
    Read-only for now: no AI decision reads the tier yet. ``labels`` maps team id to a
    window label (default: the team strategic states' window_phase)."""
    if collected is None:
        collected = {}
        project_league_windows(canonical, collect=collected)
    if not collected.get("teams"):
        return {}
    replacement = collected["replacement"]
    if labels is None:
        labels = {s["team_id"]: str(s.get("window_phase") or "middle") for s in canonical.get("team_strategic_states", [])}
    out: dict[str, dict[str, dict[str, Any]]] = {}
    for tid, seasons in collected["teams"].items():
        weights = IMPORTANCE_HORIZON.get(labels.get(tid, "middle"), IMPORTANCE_HORIZON["middle"])[:len(seasons)]
        ids = [pid for pid, _, _ in seasons[0] if pid] if seasons else []
        team: dict[str, dict[str, Any]] = {}
        for pid in ids:
            drops = [strength_without(rows, pid, replacement) for rows in seasons]
            later = drops[-2:] if len(drops) >= 2 else drops
            team[pid] = {
                "by_season": [round(d, 3) for d in drops],
                "weighted": round(sum(w * d for w, d in zip(weights, drops)) / (sum(weights) or 1.0), 3),
                "now": round(drops[0], 3) if drops else 0.0,
                "later": round(sum(later) / len(later), 3) if later else 0.0,
            }
            team[pid]["tier"] = importance_tier(team[pid])
        out[tid] = team
    return out
