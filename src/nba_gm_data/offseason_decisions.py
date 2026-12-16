"""Offseason decisions (FA-REAL slice 2): options, early terminations, rookie-scale options and qualifying offers.

Plain words:
- An **option** is a final contract year that one side may keep or drop. A **player option** is the player's choice; a
  **team option** the team's; an **early termination** lets a veteran end his deal a year early.
- **Rookie-scale options** are the team options in the third and fourth years of a first-round pick's rookie deal.
  They are decided in the autumn before (October 31, or the next weekday).
- A **qualifying offer** is a one-year offer a team sends to its young free agent by June 29. It makes him a
  **restricted free agent**: the team keeps the right to keep him. He may sign it (a one-year bet on himself, then he
  is unrestricted), negotiate a longer deal, or wait until October 1.

Restricted free agency (slice 3, ``offer_sheets``): other teams may sign a restricted free agent to an offer sheet,
which his team matches or passes on by the end of the next day. Otherwise he negotiates with his own team, accepts the
qualifying offer, or waits; on October 1 an unsigned one accepts it. Other teams can't sign him to an ordinary
contract.

Where the data comes from:
- Options are read from the contract data: the Basketball-Reference contract table already in the save
  (``contract_protection`` evidence, matched by season and salary) and the game's own rookie deals (``draft.py``).
  Options for seasons up to 2026-27 were decided in real life and count as exercised.
- Every number a decision uses is in ``RULES`` below. They are sized from the research's counts and named examples
  (``docs/agents/tasks/fa-realism-research.md``) and the CBA formulas; refit them when OFFSEASON-DECISIONS-EVIDENCE
  (``data/research/offseason_decisions_2023_2026.json``) is merged.
"""
from __future__ import annotations

import hashlib
from typing import Any

from .franchise_ties import departure_text
from .offseason_calendar import (
    offseason_dates, rookie_option_deadline, season_label,
)

OPTION_TYPES = ("player_option", "team_option", "early_termination")
FIRST_DECIDED_SEASON = "2026-27"   # options for this season and earlier were decided in real life (exercised)

# ----------------------------------------------------------------------------------------------------------------------
# RULES: every threshold the AI uses for these decisions, in one place. Fitted by OFFSEASON-DECISIONS-EVIDENCE
# (main c19849b: docs/agents/tasks/offseason-decisions-evidence.md, data/research/offseason_decisions_2023_2026.json,
# scripts/research/offseason_decisions_fit.py), each rule checked by predicting one summer from the other three.
RULES: dict[str, dict[str, float]] = {
    # Player options (2023-26: 45 kept, 45 declined). Opt out when his market price is at least ``opt_out_ratio`` of
    # the option (the fits chose 0.8-1.1), with a lower bar at 30 and older; 51 of 90 right against 41 for the baseline.
    # The evidence is weak, so a close call (within ``close_band``) goes to context: full Bird rights with a team
    # that keeps its regulars tilts him to opt out and re-sign longer (Kyrie Irving 2025: $43M option for 3 years and
    # $119M); an injury into next season keeps him in (Lonzo Ball 2024).
    "player_option": {
        "opt_out_ratio": 0.95,
        "opt_out_ratio_30_plus": 0.85,
        "close_band": 0.10,
        "regular_minutes": 24.0,
        # CONTRACT-TERMS: CONTRACT-STRUCTURE-EVIDENCE's best held-out player rule (28 of 41 right on 2025-26 against
        # 20 for "keep" and 21 for the market rule): he opts out after 1,000 or more minutes per 82 games the season
        # before; an injury into next season keeps him in (Lonzo Ball 2024). Real players kept 93 of 177 (2019-26).
        # Alone it declined 45 of 59 options in the two-summer probe (76%; the rule also over-calls opt-outs on the
        # evidence's held-out seasons, 26 predicted against 21 real), because option holders are mostly regulars. So
        # the regular must also have a market at least 0.8x his option: 26 of 59 declined (44%, real 47%).
        # MARKET-VALUE (2026-12-12): the market alone decides. The minutes bar stood in for a market price that read
        # every bench player at $7-10M; with every player outside the top 60 valued at the room's real-price ask
        # (market_values) it no longer needs to, and it kept every player under 1,000 minutes in his option (real
        # players 2023-2026: 14 of 38 opted out, mostly near-minimum options). The bar moves from 0.8 to 0.75 because
        # the room's ask is lower than the starter model's figure the old bar was set against. Replayed on six summers
        # of two three-season runs (195 player options; under 500 / 500-1,000 / 1,000-1,500 / 1,500-2,000 / 2,000+
        # minutes last season): 5/17, 18/38, 18/30, 23/41, 30/61 opt out (94, 48%; real 5/15, 9/23, 8/17, 11/15, 12/20,
        # 45 of 90, 50%); 0.7: 103 (53%); 0.8: 84 (43%); before, with the minutes bar: 79 (41%).
        "opt_out_market_ratio": 0.75,
    },
    # Veteran team options (2023-26: 63 exercised, 68 declined). Exercise when his market price is at least
    # ``exercise_value_ratio`` of the option (fits: 1.2-1.5), or when the year is cheap to keep and cut later (a
    # minimum-level salary); 76 of 131 right against 68.
    "team_option": {
        "exercise_value_ratio": 1.2,
        "cheap_salary_minimums": 1.5,     # an option at or below 1.5x his minimum salary is kept (cheap to cut)
        # CONTRACT-TERMS: CONTRACT-STRUCTURE-EVIDENCE's held-out rule (2019-24 fit, tested on 2025-26: 54 of 85
        # right against 44 for the baseline; docs/agents/tasks/contract-structure-evidence.md section 4): pick up the
        # option when his market pay is at least 130% of it, or 105% for a player with 500 prior minutes per 82
        # games. Real clubs kept 89 of 186 standard team options (2019-26). Replaces the two rules above.
        "evidence_market_ratio": 1.30,
        "evidence_regular_ratio": 1.05,
        "evidence_regular_minutes": 500.0,
        # The evidence's market test does not carry over: the game's market price for a fringe player never falls
        # near a cheap option (free-agent asks start around $5M; Bronny James $5.7M against a $2.5M option), so the
        # two-summer probe kept 31 of 38 AI team options (82%; real 48%). Minutes decide instead: keep a player with
        # 1,000 minutes last season who is worth at least the option. Minutes >= 1,000 alone: 49 of 85 right on the
        # evidence's held-out 2025-26 seasons (750 minutes: 45); with the worth test the probe keeps 19 of 38 (50%).
        # MARKET-VALUE (2026-12-12): with every player outside the top 60 valued at the room's real-price ask the rule
        # still holds: replayed on six summers of two three-season runs it keeps 44 of 99 (44%; before 49; real 63 of
        # 131, 48%). The market alone would keep about three in four: most of the game's team options are near-minimum
        # deals, which every player's market covers.
        "keep_minutes": 1000.0,
        "keep_market_ratio": 1.0,
    },
    # Rookie-scale options: the third year is kept almost always (116 of 120); the fourth is declined only for a
    # player under about ``decline_prior_minutes`` last season with replacement-level value (fits: 700-1,000 minutes).
    "rookie_option": {
        # MARKET-VALUE (2026-12-12): 850 -> 1,000 minutes (inside the fits' range). With every player outside the top
        # 60 valued at the room's real-price ask (market_values; injured players at their healthy role), the game's
        # computer teams decline 23 of 31 fourth-year options of players under 850 minutes (real 22 of 37), but fewer
        # of the game's fourth-year players sit under that bar (23% against 32%). Re-decided at the October deadline of
        # three autumns in each of two three-season runs (134 options): 850 minutes declines 23 (17%), 1,000 declines
        # 30 (22%); real 28 of 116 (24%; under 1,000 minutes 24 of 44, over 4 of 72). Before this task: 8 (6%).
        "decline_prior_minutes": 1000.0,
        # "Replacement level" in the game: his market price is below the option salary (the room's asks for young
        # players start near $5M, so a minimum-based bar never fired: 0 of 46 declined in autumn 2026, real 10 of 59).
        "replacement_value_share": 1.0,
        "first_autumn_games": 60.0,          # a new career has no archived season: projected minutes x 60 games
    },
    # Qualifying offers, standard contracts (2023-26: 47 of 100 sent). Send one to a player who logged about
    # ``tender_prior_minutes`` last season (three folds chose 1,000, one 500), and to an injured rotation player
    # (Indiana and Isaiah Jackson after his Achilles injury); 74 of 100 right against 53. Two-way offers are slice 4.
    "qualifying_offer": {
        "tender_prior_minutes": 1000.0,
        # CONTRACT-GAPS (2026-12-12): an offer about the size of his minimum salary (a second-round or undrafted
        # player's: his minimum plus $200,000, or 135% of a small salary) costs a team almost nothing to make, and real
        # teams sent one after about 800 minutes; a first-round pick's offer ($6-13M) went to players near 1,000. Real
        # 2023-26 (99 decisions with minutes): minimum-level offers by minutes last season under 500 / 500-800 /
        # 800-1,000 / 1,000+: 2 of 29, 3 of 9, 5 of 6, 12 of 14 sent; first-round offers 2 of 6 (both injured), 1 of 3,
        # 0 of 6, 21 of 26. Two bars (1,000 and 800) get 84 of 99 right with each summer predicted from the other three,
        # against 79 for one bar; the 800 bar sends 20 minimum-level offers (real 22), the one bar 14. A minimum-level
        # offer: at most ``minimum_offer_multiple`` times his minimum salary (every real second-round or undrafted
        # player's offer but six: four $5.2M offers to second-round starters past 1,000 minutes, Ajay Mitchell's $4.05M
        # and Miles Bridges's carried-over first-round offer).
        # In the game the 1,000-minute bar alone sent 6 of 41 minimum-level offers (15%; real 22 of 58, 38%) in three
        # summers of a three-season run: the game's second-round and undrafted players log 500-1,000 minutes more
        # often than real ones (24 of 41; real 15 of 58).
        "minimum_offer_minutes": 800.0,
        "minimum_offer_multiple": 1.5,
        "injured_rotation_minutes": 18.0,
        "regular_minutes": 24.0,          # a tendered regular is kept like a franchise player (KEEP-STARS budget)
        # The talks: his team offers his market price; he holds out for his price plus his belief in himself
        # (0 to 16%, more for 23 and younger), and gives up ``belief_fade`` of his price as the summer goes
        # (``RFA_STAGES``). Real restricted summers are slow (Kuminga and Giddey 2025 signed in late September;
        # Duren 2026 in October) and few take the one-year offer (0-2 a summer).
        "team_offer_share": 1.0,
        # When the owner won't pay his full price, the team offers less in steps (no lower than the qualifying offer)
        # and on October 1 he takes a multi-year deal worth at least ``deadline_take_share`` of his price rather than
        # the one-year offer (Kuminga 2025, Duren 2026 signed below their asks).
        "team_offer_steps": (1.0, 0.9, 0.8),
        "deadline_take_share": 0.75,
        "belief_max": 0.12,
        "belief_young_bonus": 0.04,       # 23 or younger
        "belief_fade": 0.20,
    },
}

# CBA Exhibit B: a first-round pick's qualifying offer adds a percentage of his fourth-year salary that rises with the
# draft slot, from about 30% (No. 1) to 50% (No. 30). Interpolated linearly (checked on 2024 offers: Patrick Williams,
# pick 4, 32.5%; Isaac Okoro, pick 5, 32.6%; Precious Achiuwa, pick 20, 44.4%). Approximation, labeled for refitting.
QO_ROOKIE_PCT_FIRST, QO_ROOKIE_PCT_LAST = 0.30, 0.50
QO_STANDARD_RAISE = 1.35            # other standard contracts: 135% of the previous salary ...
QO_MINIMUM_PLUS = 200_000           # ... or his new minimum plus $200,000, whichever is greater
PRICE_ROUNDING_DOLLARS = 50_000     # offers are priced to $0.1M: at most this far above the amount meant
STARTER_GAMES, STARTER_MINUTES = 41, 2000   # the starter criteria (year four; the year 3-4 average is not tracked)


def _season_start(season: str) -> int:
    return int(str(season)[:4])


def _m(value: float) -> str:
    return f"${float(value) / 1e6:.1f}M"


def store(save: dict[str, Any]) -> dict[str, Any]:
    root = save.setdefault("offseason_decisions", {})
    root.setdefault("options", {})
    root.setdefault("qualifying_offers", {})
    return root


def _key(season: str, player_id: str) -> str:
    return f"{season}:{player_id}"


def _today(save: dict[str, Any]) -> str:
    return str((save.get("state") or {}).get("current_date") or "")


def _user_team_ids(save: dict[str, Any]) -> set[str]:
    from .save import human_controlled_team_ids
    return set(human_controlled_team_ids(save))


def _hash_unit(*parts: Any) -> float:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()[:8]
    return int(digest, 16) / 0xFFFFFFFF


# ----------------------------------------------------------------------------------------------------------------------
# Options on contracts

def option_kind(player: dict[str, Any], row: dict[str, Any]) -> str | None:
    """'player_option', 'early_termination', 'team_option' or 'rookie_option' (a rookie-scale team option)."""
    kind = str(row.get("option_type") or "")
    if kind not in OPTION_TYPES:
        return None
    if kind == "team_option":
        try:
            years_in = _season_start(row["season"]) - int(player.get("draft_year") or 0)
        except (TypeError, ValueError):
            years_in = -1
        from .contract_ai import _first_round_pick
        if _first_round_pick(player) and years_in in (2, 3):
            return "rookie_option"
    return kind


def option_deadline(kind: str, season: str) -> str:
    """When the option for ``season`` must be decided."""
    start = _season_start(season)
    if kind == "rookie_option":
        return rookie_option_deadline(start - 1).isoformat()
    return offseason_dates(start)["decisions_deadline"]


def apply_contract_options(canonical: dict[str, Any], save: dict[str, Any]) -> None:
    """Write option years and their decisions onto the contracts of a working league (``canonical_with_save``), so the
    screens, the cap math, waivers and trades all see the same contracts (rule 4).

    - Option years from the contract data (matched by season and salary) on contracts the save hasn't replaced.
    - Options for 2026-27 and earlier were decided in real life: exercised.
    - A decision taken in the game: exercised (the year is guaranteed) or declined (the contract ends before it)."""
    evidence = ((save.get("contract_protection") or {}).get("evidence") or {})
    decisions = (save.get("offseason_decisions") or {}).get("options") or {}
    if not evidence and not decisions:
        return
    overrides = save.get("contract_overrides") or {}
    by_player: dict[str, list[dict[str, Any]]] = {}
    for record in decisions.values():
        if record.get("status") in {"exercised", "declined"}:
            by_player.setdefault(str(record.get("player_id")), []).append(record)
    for contract in canonical.get("contracts", []) or []:
        pid = str(contract.get("player_id") or "")
        rows = contract.get("seasons") or []
        if pid not in overrides:
            proof = evidence.get(pid)
            if proof:
                by_season = {s.get("season"): s for s in proof.get("seasons") or []}
                for row in rows:
                    source = by_season.get(row.get("season")) or {}
                    if (source.get("option_type") in OPTION_TYPES and not row.get("option_type")
                            and source.get("salary") == row.get("salary")):
                        row["option_type"] = source["option_type"]
                        if str(row.get("season")) <= FIRST_DECIDED_SEASON:
                            row["option_exercised"] = True
                            row["option_decision"] = "exercised_before_the_game"
        for record in by_player.get(pid, []):
            target = next((row for row in rows if row.get("season") == record.get("season")
                           and row.get("option_type") and int(row.get("salary") or 0) == int(record.get("salary") or 0)), None)
            if target is None:
                continue
            if record["status"] == "exercised":
                target["option_exercised"] = True
                target["option_decision"] = "exercised"
                target["guaranteed_salary"] = target.get("salary")
            else:
                contract["seasons"] = [row for row in rows if str(row.get("season")) < str(record["season"])]
                contract["option_declined"] = {"season": record["season"], "kind": record.get("kind"),
                                               "salary": record.get("salary")}
                rows = contract["seasons"]


def contract_option_rows(active: dict[str, Any], player: dict[str, Any]) -> list[dict[str, Any]]:
    """The undecided option years on a player's current contract."""
    contract = next((c for c in active.get("contracts", []) if c.get("player_id") == player.get("id")), None) or {}
    out = []
    for row in contract.get("seasons") or []:
        kind = option_kind(player, row)
        if kind and not row.get("option_exercised") and row.get("salary") is not None:
            out.append({**row, "kind": kind})
    return out


def declined_rookie_option(save: dict[str, Any], player_id: str) -> dict[str, Any] | None:
    """A declined rookie-scale option: he becomes an unrestricted free agent, and his old team may pay him at most the
    option's salary in the first year (CBA Art. XI §1(e))."""
    return ((save.get("offseason_decisions") or {}).get("declined_rookie_options") or {}).get(player_id)


def record_option(save: dict[str, Any], player: dict[str, Any], row: dict[str, Any], kind: str, team_id: str | None,
                  status: str, by: str, reason: str, market: float | None = None) -> dict[str, Any]:
    record = {
        "player_id": player["id"], "name": player.get("name"), "team_id": team_id, "season": row["season"],
        "kind": kind, "salary": int(row.get("salary") or 0), "status": status, "decided_by": by,
        "reason": reason, "deadline": option_deadline(kind, row["season"]), "date": _today(save),
        "market_millions": round(float(market) / 1e6, 2) if market is not None else None,
    }
    root = store(save)
    root["options"][_key(row["season"], player["id"])] = record
    declined = root.setdefault("declined_rookie_options", {})
    if kind == "rookie_option" and status == "declined":
        declined[player["id"]] = record
    else:
        declined.pop(player["id"], None)
    return record


# ----------------------------------------------------------------------------------------------------------------------
# What a player is worth on the market (the same asks the free-agency room uses)

def market_values(active: dict[str, Any], save: dict[str, Any], canonical: dict[str, Any],
                  players: list[dict[str, Any]]) -> dict[str, float]:
    """Expected first-year market salary (dollars) per player: the free-agency room's opening ask.

    MARKET-VALUE (2026-12-12): the same opening ask the room gives him (play.opening_market without the July
    restricted-free-agent case): outside the league's top 60, what real players of his standing, last season's minutes a
    game and age signed for plus the opening margin (play.with_standing_ask), whatever his contract tier; the top 60
    and All-NBA-level players keep the star and starter prices. Before, rotation and depth players read the 84-deal
    salary fit (or the 2026 research figure, in every summer) and players with 18 or more projected minutes the starter
    model, so a bench player ranked 200-450 was worth $8-30M whatever his minutes and almost no young player was "worth
    less than his option": fourth-year rookie options were declined 3% of the time against 24% in the real league.
    A player out injured is valued at his healthy role (contract_ai.market_pricing_player): in the autumn his minutes
    are the coach's projection, which is zero while he is out (Kyshawn George and Matas Buzelis, out at the October
    deadline, read as $2.5M players)."""
    if not players:
        return {}
    from .contract_ai import market_pricing_player, valuation_for_player
    from .play import (canonical_free_agent_market_by_id, free_agency_initial_ask, with_standing_ask,
                       with_star_market_ask)
    from .transactions import with_transaction_context
    priced = with_transaction_context(active)
    by_id = {p.get("id"): p for p in priced.get("players", [])}
    report = canonical_free_agent_market_by_id(canonical)
    out = {}
    for player in players:
        row = by_id.get(player["id"], player)
        research = report.get(player["id"]) or {}
        try:
            row = market_pricing_player(row, valuation_for_player(priced, row))
            market = (with_standing_ask(priced, save, row, research)
                      or with_star_market_ask(priced, save, row, research))
            out[player["id"]] = float(free_agency_initial_ask(row, market)) * 1_000_000
        except (KeyError, ValueError, TypeError):
            continue
    return out


def _minutes(player: dict[str, Any]) -> float:
    from .save import display_minutes_projection
    return float(display_minutes_projection(player))


def _age(player: dict[str, Any]) -> float:
    try:
        return float(player.get("display_age", player.get("age")) or 27.0)
    except (TypeError, ValueError):
        return 27.0


def injured_through_opening(save: dict[str, Any], player_id: str, season: str) -> bool:
    opening = offseason_dates(_season_start(season))["opening_night"]
    for state in save.get("health_states", []) or []:
        if state.get("player_id") == player_id and state.get("availability_status") == "out":
            return str(state.get("return_date") or "") > opening
    return False


def role_words(player: dict[str, Any]) -> str:
    """'a 31-year-old starter' (CONTRACT-TERMS: option reasons name his role and age)."""
    minutes = _minutes(player)
    role = "starter" if minutes >= 28 else "rotation player" if minutes >= 18 else "bench player"
    return f"a {round(_age(player))}-year-old {role}"


def option_market(priced: dict[str, Any], player: dict[str, Any], season: str, market: float | None) -> float | None:
    """The market price (dollars) a player weighs his option against: his opening ask, but never above his ordinary
    price (contract_ai.ordinary_price_millions) for a star or starter (STAR-CONTRACTS).

    The opt-out rule was fitted on the ordinary prices (CONTRACT-STRUCTURE-EVIDENCE, 26 of 59 declined against 47%
    real). Judged on his max ask, Karl-Anthony Towns left a $61M option in a two-season run, his team could fit only
    his ordinary price under its payroll plan, and he re-signed for $27M. On the ordinary price the worst a player who
    opts out meets is 80% of his option (his team steps down no lower: save.ai_re_signing_allowed_at_fitting_price)."""
    if not market:
        return market
    from .contract_ai import ordinary_price_millions
    try:   # ``priced``: the league with its valuations (transactions.with_transaction_context)
        ordinary = ordinary_price_millions(priced, player, season)
    except (KeyError, ValueError, TypeError):
        return market
    return min(float(market), ordinary * 1_000_000) if ordinary else market


def decide_player_option(save: dict[str, Any], player: dict[str, Any], row: dict[str, Any], market: float | None,
                         bird_level: str | None) -> tuple[str, str]:
    """(status, reason) for a player option or early termination: the player's own choice. The reason names what
    decided it: the money available, his role and age, an injury (CONTRACT-TERMS). He opts out when the market pays him
    at least ``opt_out_market_ratio`` of his option a year (MARKET-VALUE: whatever his minutes), unless he is injured
    into next season."""
    rules = RULES["player_option"]
    option = float(row.get("salary") or 0.0)
    age = _age(player)
    who = role_words(player)
    if injured_through_opening(save, player["id"], row["season"]):
        return "exercised", f"He is injured into next season, so he keeps his guaranteed {_m(option)} ({who})."
    played = prior_season_minutes(save, player["id"], player)
    money = f"about {_m(market)} a year on the market" if market else "no clear market price"
    if float(market or 0.0) >= option * rules["opt_out_market_ratio"]:
        why = (f"as {who} who played {round(played):,} minutes last season he expects {money} and a longer deal "
               f"than his {_m(option)} option" + (" (his team holds his full Bird rights)" if bird_level == "full" else ""))
        return "declined", f"He becomes a free agent: {why}."
    return "exercised", (f"He keeps his {_m(option)} option: {round(played):,} minutes last season leave {who} with "
                         f"{money}" + (", and at his age a guaranteed year is worth more" if age >= 30 else "") + ".")


def decide_team_option_ai(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], row: dict[str, Any],
                          kind: str, market: float | None) -> tuple[str, str]:
    option = float(row.get("salary") or 0.0)
    value = float(market or 0.0)
    minutes = _minutes(player)
    del minutes
    from .cap_ledger import minimum_salary, years_of_service
    minimum = float(minimum_salary(row["season"], years_of_service(player, row["season"])))
    if kind == "rookie_option":
        rules = RULES["rookie_option"]
        try:
            fourth_year = _season_start(row["season"]) - int(player.get("draft_year") or 0) == 3
        except (TypeError, ValueError):
            fourth_year = False
        prior = prior_season_minutes(save, player["id"], player)
        if (fourth_year and prior < rules["decline_prior_minutes"]
                and value < option * rules["replacement_value_share"]):
            return "declined", (f"The team declines his {_m(option)} fourth-year option: {round(prior)} minutes last "
                                f"season and a replacement-level price (about {_m(value)}).")
        return "exercised", f"The team keeps his {_m(option)} rookie-scale option."
    rules = RULES["team_option"]
    del minimum
    played = prior_season_minutes(save, player["id"], player)
    if played >= rules["keep_minutes"] and value >= option * rules["keep_market_ratio"]:
        return "exercised", (f"The team keeps him at {_m(option)}: a regular ({round(played):,} minutes last season) "
                             f"worth about {_m(value)}.")
    if played < rules["keep_minutes"]:
        return "declined", (f"The team declines his {_m(option)} option: {round(played):,} minutes last season, "
                            "not enough of a role to guarantee the year.")
    return "declined", f"The team declines his {_m(option)} option: he is worth about {_m(value)}."


def prior_season_minutes(save: dict[str, Any], player_id: str, player: dict[str, Any] | None = None) -> float:
    """Minutes in the last completed regular season: this season's totals in the summer, the archived season in
    the autumn (the save starts a new season's totals at rollover)."""
    phase = str((save.get("state") or {}).get("phase") or "")
    if phase in {"re_signing", "draft", "free_agency", "offseason", "training_camp", "playoffs", "play_in"}:
        return float(((save.get("player_season_stats") or {}).get(player_id) or {}).get("minutes") or 0.0)
    history = save.get("season_history") or []
    if not history:
        # The first autumn of a new career: no archived season; his projected role over a season stands in.
        if player is not None:
            return _minutes(player) * RULES["rookie_option"]["first_autumn_games"]
        return float(((save.get("player_season_stats") or {}).get(player_id) or {}).get("minutes") or 0.0)
    return float(((history[-1].get("player_season_stats") or {}).get(player_id) or {}).get("minutes") or 0.0)


def decide_veteran_options(canonical: dict[str, Any], save: dict[str, Any], next_season: str) -> list[dict[str, Any]]:
    """At the start of stop 1 (the day the offseason opens): every player option and early termination for
    ``next_season`` is decided by the player, and AI teams decide their veteran team options. The user's team options
    wait for the user (deadline June 29). Returns the new records."""
    from .save import add_news, canonical_with_save
    active = canonical_with_save(canonical, save)
    users = _user_team_ids(save)
    taken = store(save)["options"]
    todo: list[tuple[dict[str, Any], dict[str, Any], str]] = []
    for player in active.get("players", []) or []:
        if not player.get("team_id"):
            continue
        for row in contract_option_rows(active, player):
            if row.get("season") != next_season or row["kind"] == "rookie_option":
                continue
            if _key(next_season, player["id"]) in taken:
                continue
            todo.append((player, row, row["kind"]))
    if not todo:
        return []
    values = market_values(active, save, canonical, [p for p, _, _ in todo])
    from .contract_ai import bird_rights
    expiring = season_label(_season_start(next_season) - 1)
    contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
    priced = None
    made = []
    for player, row, kind in todo:
        team_id = player.get("team_id")
        market = values.get(player["id"])
        if kind in {"player_option", "early_termination"}:
            bird = bird_rights(save, player, team_id, expiring, contracts.get(player["id"]))
            if priced is None:
                from .transactions import with_transaction_context
                priced = with_transaction_context(active)
            status, reason = decide_player_option(save, player, row, option_market(priced, player, next_season, market),
                                                  bird.get("level"))
            record = record_option(save, player, row, kind, team_id, status, "player", reason, market)
        elif team_id in users:
            record = record_option(save, player, row, kind, team_id, "pending", "user",
                                   "Your decision: keep him for next season at this salary, or let him become a free agent.",
                                   market)
        else:
            status, reason = decide_team_option_ai(active, save, player, row, kind, market)
            record = record_option(save, player, row, kind, team_id, status, "team", reason, market)
        made.append(record)
        if record["status"] == "declined" and (market or 0) >= 8_000_000:
            add_news(save, "free_agency", f"{player.get('name')} becomes a free agent: "
                     f"{'he declined his' if record['decided_by'] == 'player' else 'his team declined the'} "
                     f"{_m(record['salary'])} option.", date_value=_today(save))
        announce_option(save, player, record, users)
    return made


OPTION_KIND_WORDS = {"player_option": "player option", "early_termination": "early termination option",
                     "team_option": "team option", "rookie_option": "rookie-scale option"}
NOTABLE_OPTION_SALARY = 10_000_000   # the league wire carries option decisions of $10M and up (and all of yours)


def option_headline(player: dict[str, Any], record: dict[str, Any]) -> str:
    from .save import team_id_to_abbrev
    team = team_id_to_abbrev(record.get("team_id")) if record.get("team_id") else ""
    kind = OPTION_KIND_WORDS.get(record.get("kind"), "option")
    money = _m(record.get("salary") or 0)
    if record.get("status") == "pending":
        return f"{team} must decide {player.get('name')}'s {money} {kind} by {record.get('deadline')}."
    if record.get("decided_by") == "player":
        verb = "picks up" if record["status"] == "exercised" else "declines"
        return f"{player.get('name')} {verb} his {money} {kind} with {team}."
    verb = "keeps" if record["status"] == "exercised" else "declines"
    return f"{team} {verb} {player.get('name')}'s {money} {kind}."


def announce_option(save: dict[str, Any], player: dict[str, Any], record: dict[str, Any], users: set[str]) -> None:
    """CONTRACT-TERMS: put a decided option on the league wire when it is notable ($10M and up) or the user's."""
    if record.get("status") not in {"exercised", "declined"}:
        return
    mine = record.get("team_id") in users
    if not mine and max(float(record.get("salary") or 0), float(record.get("market_millions") or 0) * 1e6) < NOTABLE_OPTION_SALARY:
        return
    from .save import add_league_event
    add_league_event(save, "option_decision", option_headline(player, record), date_value=_today(save),
                     team_ids=[record.get("team_id")], player_ids=[player.get("id")],
                     importance=0.72 if float(record.get("salary") or 0) >= 25_000_000 else None,
                     details={"player_id": player.get("id"), "team_id": record.get("team_id"), "kind": record.get("kind"),
                              "status": record.get("status"), "decided_by": record.get("decided_by"),
                              "salary": record.get("salary"), "season": record.get("season"),
                              "reason": record.get("reason"), "user_team": mine})


def decide_rookie_options(canonical: dict[str, Any], save: dict[str, Any], day: str) -> list[dict[str, Any]]:
    """Rookie-scale team options for next season, due October 31 (or the next weekday): AI teams decide on the deadline;
    the user's wait for the user (a stop on the deadline day). Runs on any day; does work only on or after the
    deadline of an undecided option."""
    from .save import canonical_with_save
    season = str((save.get("meta") or {}).get("season") or "")
    if not season:
        return []
    start = _season_start(season)
    deadline = rookie_option_deadline(start).isoformat()
    if str(day) < deadline or str(day) > f"{start + 1}-06-16":
        return []
    option_season = season_label(start + 1)
    taken = store(save)["options"]
    if store(save).get("rookie_options_done") == f"{option_season}:{'lapsed' if str(day) > deadline else 'ai'}":
        return []
    active = canonical_with_save(canonical, save)
    users = _user_team_ids(save)
    todo = []
    lapsed = []
    for player in active.get("players", []) or []:
        if not player.get("team_id"):
            continue
        for row in contract_option_rows(active, player):
            if row.get("season") != option_season or row["kind"] != "rookie_option" or _key(option_season, player["id"]) in taken:
                continue
            if player.get("team_id") in users:
                if str(day) > deadline:
                    lapsed.append((player, row))
            else:
                todo.append((player, row))
    made = []
    for player, row in lapsed:
        made.append(record_option(save, player, row, "rookie_option", player.get("team_id"), "declined", "default",
                                  f"Not exercised by {deadline}: the option lapsed (his deal ends after this season)."))
        from .save import add_news
        add_news(save, "contract", f"{player.get('name')}'s rookie-scale option lapsed: his deal ends after this season.",
                 date_value=str(day))
    if todo:
        values = market_values(active, save, canonical, [p for p, _ in todo])
        for player, row in todo:
            status, reason = decide_team_option_ai(active, save, player, row, "rookie_option", values.get(player["id"]))
            made.append(record_option(save, player, row, "rookie_option", player.get("team_id"), status, "team", reason,
                                      values.get(player["id"])))
            if status == "declined":
                announce_option(save, player, made[-1], users)   # declined rookie options are news
    store(save)["rookie_options_done"] = f"{option_season}:{'lapsed' if str(day) > deadline else 'ai'}"
    return made


def user_pending_options(canonical: dict[str, Any], save: dict[str, Any], *, active: dict[str, Any] | None = None,
                         kinds: set[str] | None = None) -> list[dict[str, Any]]:
    """The user's team options waiting for a decision (veteran ones recorded at stop 1; rookie-scale ones due this
    autumn, listed from the contracts)."""
    from .save import canonical_with_save
    users = _user_team_ids(save)
    out = [dict(r) for r in store(save)["options"].values() if r.get("status") == "pending" and r.get("team_id") in users]
    season = str((save.get("meta") or {}).get("season") or "")
    if season and (kinds is None or "rookie_option" in kinds):
        start = _season_start(season)
        option_season = season_label(start + 1)
        today = _today(save)
        if today < f"{start + 1}-06-17":
            active = active if active is not None else canonical_with_save(canonical, save)
            taken = store(save)["options"]
            for player in active.get("players", []) or []:
                if player.get("team_id") not in users:
                    continue
                for row in contract_option_rows(active, player):
                    if row.get("season") == option_season and row["kind"] == "rookie_option" and _key(option_season, player["id"]) not in taken:
                        out.append({"player_id": player["id"], "name": player.get("name"), "team_id": player.get("team_id"),
                                    "season": option_season, "kind": "rookie_option", "salary": int(row.get("salary") or 0),
                                    "status": "pending", "decided_by": "user",
                                    "deadline": option_deadline("rookie_option", option_season),
                                    # Named seasons: "after next season" read as one year too late (user, 2026-12-06).
                                    "reason": f"Your decision: keep him for {option_season}, or decline and his contract "
                                              f"ends after {season} (he would be an unrestricted free agent)."})
    if kinds is not None:
        out = [r for r in out if r.get("kind") in kinds]
    return sorted(out, key=lambda r: (r.get("deadline") or "", -int(r.get("salary") or 0)))


def user_decide_option(canonical: dict[str, Any], save: dict[str, Any], player_id: str, exercise: bool) -> dict[str, Any]:
    """The user keeps (exercises) or declines one of his team options. A declined veteran option during the offseason
    makes the player a free agent at once, with his team holding his Bird rights."""
    from .save import canonical_with_save
    pending = {r["player_id"]: r for r in user_pending_options(canonical, save)}
    record = pending.get(player_id)
    if record is None:
        return {"ok": False, "reason": "That option is not waiting for your decision."}
    active = canonical_with_save(canonical, save)
    player = next((p for p in active.get("players", []) if p.get("id") == player_id), None) or {"id": player_id}
    row = {"season": record["season"], "salary": record["salary"]}
    status = "exercised" if exercise else "declined"
    reason = (f"You kept him at {_m(record['salary'])} for {record['season']}." if exercise
              else f"You declined his {_m(record['salary'])} option.")
    saved = record_option(save, player, row, record["kind"], record.get("team_id"), status, "user", reason,
                          (record.get("market_millions") or 0) * 1e6 if record.get("market_millions") else None)
    if not exercise and record["kind"] != "rookie_option":
        make_free_agent_with_rights(save, player_id, str(record.get("team_id")))
    announce_option(save, player, saved, _user_team_ids(save))   # CONTRACT-TERMS: your decision goes on the wire
    return {"ok": True, "option": saved}


def _with_faces(rows: list[dict[str, Any]], active: dict[str, Any] | None,
                save: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Headshot and overall (the one display scale) on every row about a player, for the tables (playtest
    2026-11-22: headshots and rating bars in every player table). With `save`, each row also carries `asset`: the
    lines the page's "show for each player" boxes read (ratings, roles, minutes, contract years, this season's stats),
    in the same field names the offers pop-up uses (user, 2026-12-09)."""
    if not active:
        return rows
    from .save import (display_minutes_projection, per_game_stat, player_display_attribute_summary,
                       player_option_table, player_salary_table)
    players = {p.get("id"): p for p in active.get("players", [])}
    for row in rows:
        player = players.get(row.get("player_id"))
        if not player:
            continue
        row.setdefault("headshot_url", player.get("headshot_url"))
        shown = player_display_attribute_summary(active, player["id"])
        overall = shown.get("overall")
        row["overall"] = round(float(overall), 1) if overall is not None else None
        if save is not None:
            totals = (save.get("player_season_stats") or {}).get(player["id"]) or {}
            row["asset"] = {
                "id": player["id"], "age": player.get("display_age", player.get("age")),
                "ratings": {key: shown.get(key) for key in ("overall", "offense", "defense")},
                "primary_off_role": player.get("primary_off_role"), "primary_def_role": player.get("primary_def_role"),
                "minutes_projection": display_minutes_projection(player),
                "salary_by_year": player_salary_table(active, player["id"]),
                "option_by_year": player_option_table(active, player),
                "games": int(totals.get("games") or 0),
                "points_per_game": per_game_stat(totals, "points"),
                "rebounds_per_game": per_game_stat(totals, "rebounds"),
                "assists_per_game": per_game_stat(totals, "assists"),
            }
    return rows


def option_decisions_view(canonical: dict[str, Any], save: dict[str, Any], team_id: str, *,
                          active: dict[str, Any] | None = None, kinds: set[str] | None = None) -> dict[str, Any]:
    """CONTRACT-TERMS part 3: the option decisions of the current offseason (or autumn, for rookie-scale options),
    for the "Option Decisions" card: yours (the player's choice with his reason; your team options with Keep/Decline)
    and the notable ones around the league. Reads the same records the engine writes (rule 4)."""
    from .save import team_id_to_abbrev
    root = store(save)
    today = _today(save)
    meta = str((save.get("meta") or {}).get("season") or "")
    start = _season_start(meta) if meta else 0
    # Summer: options for next season (decided June 17-29); autumn: rookie-scale options for next season too.
    season = season_label(start + 1) if start else ""
    records = [dict(r) for r in root["options"].values() if r.get("season") == season]
    pending = [r for r in user_pending_options(canonical, save, active=active) if r.get("team_id") == team_id
               and r.get("season") == season]
    seen = {(r["player_id"], r["kind"]) for r in pending}
    yours = pending + [r for r in records if r.get("team_id") == team_id and (r["player_id"], r["kind"]) not in seen
                       and r.get("status") != "pending"]
    if kinds is not None:
        yours = [r for r in yours if r.get("kind") in kinds]
    def row(r: dict[str, Any]) -> dict[str, Any]:
        return {"player_id": r.get("player_id"), "name": r.get("name"), "team_abbrev": team_id_to_abbrev(r.get("team_id")) if r.get("team_id") else "",
                "kind": r.get("kind"), "kind_words": OPTION_KIND_WORDS.get(r.get("kind"), "option"),
                "salary_millions": round(float(r.get("salary") or 0) / 1e6, 2), "season": r.get("season"),
                "status": r.get("status"), "decided_by": r.get("decided_by"), "deadline": r.get("deadline"),
                "market_millions": r.get("market_millions"), "reason": r.get("reason"), "date": r.get("date")}
    league = [r for r in records if r.get("team_id") != team_id and r.get("status") in {"exercised", "declined"}
              and (kinds is None or r.get("kind") in kinds)]
    league.sort(key=lambda r: -max(float(r.get("salary") or 0), float(r.get("market_millions") or 0) * 1e6))
    counts = {"player_opted_in": sum(1 for r in records if r.get("decided_by") == "player" and r["status"] == "exercised"),
              "player_opted_out": sum(1 for r in records if r.get("decided_by") == "player" and r["status"] == "declined"),
              "team_kept": sum(1 for r in records if r.get("decided_by") in {"team", "user"} and r["status"] == "exercised"),
              "team_declined": sum(1 for r in records if r.get("decided_by") in {"team", "user", "default"} and r["status"] == "declined")}
    return {"season": season, "today": today,
            "yours": _with_faces([row(r) for r in sorted(yours, key=lambda r: (r.get("status") != "pending", -float(r.get("salary") or 0)))], active, save),
            "league": _with_faces([row(r) for r in league[:12]], active, save), "counts": counts,
            "deadlines": {"summer": offseason_dates(start + 1, save)["decisions_deadline"] if start else None,
                          "rookie": rookie_option_deadline(start).isoformat() if start else None}}


def make_free_agent_with_rights(save: dict[str, Any], player_id: str, team_id: str) -> None:
    """His contract has ended this offseason: he leaves the roster for the free-agent pool and his team keeps his
    rights (what the June re-signing pass does for every expiring contract)."""
    from .save import add_re_signing_right
    season = str((save.get("meta") or {}).get("season") or "")
    add_re_signing_right(save, season, player_id, team_id)
    save.setdefault("roster_overrides", {})[player_id] = None
    pool = set(save.get("free_agent_player_ids") or [])
    pool.add(player_id)
    save["free_agent_player_ids"] = sorted(pool)


# ----------------------------------------------------------------------------------------------------------------------
# Qualifying offers

def _rookie_scale_fourth_year(pick: int) -> float:
    """The game's first-round scale (draft.py), fourth year, for pick ``pick`` (rookie deals are signed at it)."""
    from .draft import default_draft_model_config
    cfg = default_draft_model_config()["rookie_scale"]
    year_one = max(float(cfg["first_round_floor"]),
                   float(cfg["first_pick_year1_salary"]) * float(cfg["first_round_decay"]) ** max(0, pick - 1))
    return year_one * (1.0 + float(cfg["annual_raise"])) ** 3


def qo_rookie_pct(pick: int) -> float:
    pick = max(1, min(30, int(pick or 30)))
    return QO_ROOKIE_PCT_FIRST + (QO_ROOKIE_PCT_LAST - QO_ROOKIE_PCT_FIRST) * (pick - 1) / 29.0


def starter_criteria(save: dict[str, Any], player_id: str) -> bool:
    """41 starts or 2,000 minutes in the season just finished (the CBA's year-four test)."""
    totals = (save.get("player_season_stats") or {}).get(player_id) or {}
    return int(totals.get("games_started") or 0) >= STARTER_GAMES or float(totals.get("minutes") or 0.0) >= STARTER_MINUTES


def qualifying_offer_terms(save: dict[str, Any], player: dict[str, Any], contract: dict[str, Any] | None,
                           expiring_season: str) -> dict[str, Any]:
    """Whether his team can make him a restricted free agent, and the qualifying offer's amount (CBA Art. XI §1(e))."""
    from .cap_ledger import minimum_salary, true_max_salary, years_of_service
    next_season = season_label(_season_start(expiring_season) + 1)
    try:
        draft_year = int(player.get("draft_year") or 0)
    except (TypeError, ValueError):
        draft_year = 0
    credited = _season_start(expiring_season) - draft_year + 1 if draft_year else years_of_service(player, next_season)
    rows = [r for r in (contract or {}).get("seasons") or [] if r.get("salary") is not None]
    previous = float(next((r["salary"] for r in rows if str(r.get("season")) == str(expiring_season)),
                          rows[-1]["salary"] if rows else 0.0) or 0.0)
    first_round = int(player.get("draft_round") or 0) == 1
    pick = int(player.get("draft_position") or 30) if first_round else 0
    starter = starter_criteria(save, player["id"])
    base = {"player_id": player["id"], "name": player.get("name"), "season": next_season,
            "previous_salary": int(previous), "years_of_service": credited, "starter_criteria": starter}
    if declined_rookie_option(save, player["id"]):
        return {**base, "eligible": False, "reason": "His rookie-scale option was declined: he is unrestricted."}
    if first_round and credited == 4:
        amount = previous * (1.0 + qo_rookie_pct(pick))
        note = f"his fourth-year salary plus {round(qo_rookie_pct(pick) * 100)}% (pick {pick})"
        if starter and pick > 9:
            nine = _rookie_scale_fourth_year(9) * 1.2 * (1.0 + qo_rookie_pct(9))
            if nine > amount:
                amount, note = nine, "the No. 9 pick's offer: he met the starter criteria"
        elif not starter and pick <= 14:
            fifteen = _rookie_scale_fourth_year(15) * 1.2 * (1.0 + qo_rookie_pct(15))
            if fifteen < amount:
                amount, note = fifteen, "the No. 15 pick's offer: he missed the starter criteria"
        maximum = true_max_salary(next_season, credited)
        floor = minimum_salary(next_season, credited) + QO_MINIMUM_PLUS   # never below a standard offer's floor
        if amount < floor:
            amount, note = floor, "his minimum plus $200,000 (his rookie salary was below the scale)"
        return {**base, "eligible": True, "route": "rookie_scale", "amount": int(round(amount)), "basis": note,
                "max_qo_amount": int(round(maximum)), "max_qo_years": 5}
    if credited <= 3:
        minimum = minimum_salary(next_season, credited)
        amount = max(previous * QO_STANDARD_RAISE, minimum + QO_MINIMUM_PLUS)
        note = ("135% of his salary" if previous * QO_STANDARD_RAISE >= minimum + QO_MINIMUM_PLUS
                else "his minimum plus $200,000")
        if starter and not first_round and credited in (2, 3):
            twenty_one = _rookie_scale_fourth_year(21) * (1.0 + qo_rookie_pct(21))
            if twenty_one > amount:
                amount, note = twenty_one, "the No. 21 pick's offer: he met the starter criteria"
        return {**base, "eligible": True, "route": "standard", "amount": int(round(amount)), "basis": note}
    return {**base, "eligible": False, "reason": "Four or more years in the league: he is unrestricted."}


def qo_record(save: dict[str, Any], season: str, player_id: str) -> dict[str, Any] | None:
    return store(save)["qualifying_offers"].get(_key(season, player_id))


def minimum_level_offer(terms: dict[str, Any]) -> bool:
    """Whether the qualifying offer is about the size of his minimum salary (CONTRACT-GAPS: at most
    ``minimum_offer_multiple`` times it), the offer a second-round or undrafted player gets."""
    from .cap_ledger import minimum_salary
    season, service = terms.get("season"), terms.get("years_of_service")
    if not season or service is None:
        return False
    limit = RULES["qualifying_offer"]["minimum_offer_multiple"] * minimum_salary(str(season), int(service))
    return float(terms["amount"]) <= limit


def ai_tender_choice(player: dict[str, Any], terms: dict[str, Any], market: float | None,
                     can_pay_market: bool = True, *, prior_minutes: float | None = None,
                     injured: bool = False) -> tuple[bool, str]:
    """An AI team's qualifying-offer choice (the evidence's rule): send one to a player who played about 1,000 minutes
    last season (800 for an offer about the size of his minimum salary), or to an injured rotation player."""
    del can_pay_market, market
    rules = RULES["qualifying_offer"]
    amount = float(terms["amount"])
    minutes = float(prior_minutes if prior_minutes is not None else 0.0)
    bar = rules["minimum_offer_minutes"] if minimum_level_offer(terms) else rules["tender_prior_minutes"]
    if minutes >= bar:
        return True, (f"He played {round(minutes)} minutes last season: the {_m(amount)} offer keeps the right to "
                      "keep him.")
    if injured and _minutes(player) >= rules["injured_rotation_minutes"]:
        return True, f"An injured rotation player: the team keeps the right to keep him for {_m(amount)}."
    return False, (f"{round(minutes)} minutes last season: no qualifying offer ({_m(amount)}); he becomes an "
                   "unrestricted free agent.")


def prepare_qualifying_offers(canonical: dict[str, Any], save: dict[str, Any], active: dict[str, Any],
                              expiring: list[dict[str, Any]], next_season: str,
                              values: dict[str, float] | None = None) -> list[dict[str, Any]]:
    """Stop 1: record every expiring player who can be made a restricted free agent; AI teams tender or not now, the
    user's wait for the user (deadline June 29)."""
    from .save import add_news
    contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
    expiring_season = season_label(_season_start(next_season) - 1)
    users = _user_team_ids(save)
    rows = []
    eligible = []
    for player in expiring:
        if qo_record(save, next_season, player["id"]):
            continue
        terms = qualifying_offer_terms(save, player, contracts.get(player["id"]), expiring_season)
        if terms.get("eligible"):
            eligible.append((player, terms))
    if not eligible:
        return []
    if values is None:
        values = market_values(active, save, canonical, [p for p, _ in eligible])
    standing = standing_market_values(active, save, [p for p, _ in eligible], next_season)
    deadline = offseason_dates(_season_start(next_season))["decisions_deadline"]
    for player, terms in eligible:
        team_id = player.get("team_id")
        record = {**terms, "team_id": team_id, "deadline": deadline, "date": _today(save),
                  "market_millions": round(standing.get(player["id"], values.get(player["id"], 0.0)) / 1e6, 2),
                  "market_basis": "standing" if player["id"] in standing else "market"}
        if team_id in users:
            record.update(status="pending", decided_by="user",
                          reason="Your decision: send the qualifying offer to keep the right to keep him, or let him "
                                 "become an unrestricted free agent.")
        else:
            tender, reason = ai_tender_choice(
                player, terms, values.get(player["id"]), prior_minutes=prior_season_minutes(save, player["id"]),
                injured=injured_through_opening(save, player["id"], next_season)
                or any(s.get("player_id") == player["id"] and s.get("availability_status") == "out"
                       for s in save.get("health_states", []) or []))
            record.update(status="tendered" if tender else "not_tendered", decided_by="team", reason=reason)
            if tender and values.get(player["id"], 0.0) >= 10_000_000:
                add_news(save, "free_agency", f"{player.get('name')} receives a qualifying offer and becomes a "
                         "restricted free agent.", date_value=_today(save))
        store(save)["qualifying_offers"][_key(next_season, player["id"])] = record
        rows.append(record)
    return rows


def standing_market_values(active: dict[str, Any], save: dict[str, Any], players: list[dict[str, Any]],
                           next_season: str) -> dict[str, float]:
    """JULY-RFA-PRICES: a restricted free agent's market figure (dollars, first season of a deal starting
    ``next_season``) when he is outside the league's top 60: what real players of his standing, minutes and age signed
    for (contract_ai.summer_role_price_millions, the June price). Before, the figure was the free-agency room's opening
    ask: the 2026 research file's figure in every summer, or the star tiers' ask (Tristen Newton, ranked 303rd, $18.5M).
    The top 60 and All-NBA-level players keep that ask (not in the result)."""
    if not players:
        return {}
    from .contract_ai import summer_role_price_millions
    from .transactions import with_transaction_context
    priced = with_transaction_context(active)
    by_id = {p.get("id"): p for p in priced.get("players", [])}
    out = {}
    for player in players:
        price = summer_role_price_millions(priced, save, by_id.get(player["id"], player), next_season)
        if price:
            out[player["id"]] = price * 1_000_000
    return out


def standing_market_ask(save: dict[str, Any], player_id: str, season: str | None = None) -> float | None:
    """JULY-RFA-PRICES: a restricted free agent's asking price (millions) when his qualifying offer's market figure is
    the June price for his standing (``standing_market_values``), else None. The June pass pays it
    (save.annotate_star_asks) and the free-agency room opens his ask there (play.seed_free_agency_ask), so his team's
    offers, his own price and outside offer sheets all start from it. ``season``: the season his new deal starts
    (default: the cap year today)."""
    from .cap_ledger import cap_year
    record = qo_record(save, season or cap_year(save), player_id)
    if not record or record.get("status") != "tendered" or record.get("market_basis") != "standing":
        return None
    return float(record.get("market_millions") or 0.0) or None


def restricted_rights_team(save: dict[str, Any], player_id: str, season: str | None = None) -> str | None:
    """The team holding a restricted free agent (a live qualifying offer, rights not renounced), else None."""
    from .cap_ledger import cap_year
    season = season or cap_year(save)
    record = qo_record(save, season, player_id)
    if not record or record.get("status") != "tendered":
        return None
    team_id = record.get("team_id")
    meta = str((save.get("meta") or {}).get("season") or "")
    if not any(r.get("player_id") == player_id and r.get("team_id") == team_id and str(r.get("season")) == meta
               for r in save.get("re_signing_rights", []) or []):
        return None
    if player_id not in set(save.get("free_agent_player_ids") or []):
        return None
    return team_id


def restricted_player_ids(save: dict[str, Any]) -> dict[str, str]:
    """player_id -> rights team, for every live restricted free agent this offseason."""
    from .cap_ledger import cap_year
    season = cap_year(save)
    out = {}
    for record in store(save)["qualifying_offers"].values():
        if record.get("season") == season and record.get("status") == "tendered":
            team = restricted_rights_team(save, record["player_id"], season)
            if team:
                out[record["player_id"]] = team
    return out


def open_tender_ids(save: dict[str, Any], team_id: str) -> set[str]:
    """This team's restricted free agents still unsigned. Nearly all of them re-sign or take the one-year offer, so
    the team plans a roster place for each (RFA-BOOKKEEPING: Portland kept five draft picks and signed two players
    while Amari Allen's offer was open, and he was chosen at the cut to 15 after he accepted)."""
    if "offseason_decisions" not in save:
        return set()
    from .cap_ledger import cap_year
    season = cap_year(save)
    return {record["player_id"] for record in store(save)["qualifying_offers"].values()
            if record.get("season") == season and record.get("team_id") == team_id and record.get("status") == "tendered"
            and restricted_rights_team(save, record["player_id"], season) == team_id}


def took_qualifying_offer(save: dict[str, Any], player_id: str) -> bool:
    """He signed his one-year qualifying offer for this contract season."""
    contract = (save.get("contract_overrides") or {}).get(player_id) or {}
    if contract.get("status") != "qualifying_offer_accepted":
        return False
    from .cap_ledger import cap_year
    return contract.get("signed_season") == cap_year(save)


def renounce_withdraws_offer(save: dict[str, Any], team_id: str, player_id: str, season: str) -> None:
    """Renouncing a player takes back the qualifying offer too (RFA-BOOKKEEPING: the Clippers renounced Asa Newell
    after sending him one, and his record still said the offer was out)."""
    record = qo_record(save, season, player_id)
    if not record or record.get("team_id") != team_id or record.get("status") not in {"pending", "tendered"}:
        return
    record.update(status="withdrawn", date=_today(save),
                  reason="The team renounced him: the qualifying offer is withdrawn and he is an unrestricted free agent.")


def qualifying_offer_baseline(save: dict[str, Any], player_id: str, season: str, price_millions: float) -> float:
    """What a team keeping its restricted free agent pays him anyway this season: his qualifying offer (dollars). Its
    price is rounded to $0.1M, so a price within that of the offer is the offer's own money, not new money
    (RFA-BOOKKEEPING: Thomas Sorber, priced $11.0M against a $10.96M offer, was refused by the owner's payroll limit
    over $38K and took the one year)."""
    amount = float((qo_record(save, season, player_id) or {}).get("amount") or 0.0)
    price = price_millions * 1_000_000
    return price if amount and price - amount <= PRICE_ROUNDING_DOLLARS else amount


def blocked_for_team(save: dict[str, Any], player_id: str, team_id: str | None) -> str | None:
    """Why ``team_id`` can't sign this player to an ordinary contract now, else None. A restricted free agent signs
    with another team only through an offer sheet (``offer_sheets``); while a sheet is pending nobody can sign him."""
    from .save import team_id_to_abbrev
    from .offer_sheets import pending_sheet
    sheet = pending_sheet(save, player_id)
    if sheet:
        return (f"He signed an offer sheet with {team_id_to_abbrev(sheet['bidder_team_id'])}; "
                f"{team_id_to_abbrev(sheet['rights_team_id'])} has until {sheet['match_deadline']} to match.")
    holder = restricted_rights_team(save, player_id)
    if holder and holder != team_id:
        return (f"He is a restricted free agent of {team_id_to_abbrev(holder)} (it sent him a qualifying offer): sign "
                f"him to an offer sheet, which {team_id_to_abbrev(holder)} may match.")
    return None


def user_tender(save: dict[str, Any], player_id: str, tender: bool, *, maximum: bool = False) -> dict[str, Any]:
    from .cap_ledger import cap_year
    season = cap_year(save)
    record = qo_record(save, season, player_id)
    users = _user_team_ids(save)
    if not record or record.get("team_id") not in users:
        return {"ok": False, "reason": "He can't receive a qualifying offer from you."}
    if record.get("status") not in {"pending", "tendered", "not_tendered"}:
        return {"ok": False, "reason": "This qualifying offer is already settled."}
    if _today(save) > record.get("deadline", ""):
        return {"ok": False, "reason": "The June 29 deadline for qualifying offers has passed."}
    if tender:
        record.update(status="tendered", decided_by="user", date=_today(save),
                      maximum=bool(maximum and record.get("max_qo_amount")),
                      reason=f"You sent him a {_m(record['amount'])} qualifying offer: he is a restricted free agent.")
    else:
        record.update(status="not_tendered", decided_by="user", date=_today(save), maximum=False,
                      reason="No qualifying offer: he becomes an unrestricted free agent (you keep his Bird rights).")
    return {"ok": True, "qualifying_offer": dict(record)}


def withdraw_qualifying_offer(save: dict[str, Any], player_id: str) -> dict[str, Any]:
    """Pull a sent qualifying offer. Through July 13 the team keeps his Bird rights; later, withdrawing also gives up
    his rights (CBA Art. XI §4(c))."""
    from .cap_ledger import cap_year, renounce
    season = cap_year(save)
    record = qo_record(save, season, player_id)
    if not record or record.get("status") != "tendered":
        return {"ok": False, "reason": "There is no live qualifying offer to withdraw."}
    cutoff = offseason_dates(_season_start(season))["qualifying_offer_withdrawal"]
    record.update(status="withdrawn", date=_today(save))
    if _today(save) > cutoff:
        renounce(save, str(record.get("team_id")), player_id, by="qualifying_offer_withdrawn")
        record["reason"] = "Withdrawn after July 13: his rights are renounced too."
    else:
        record["reason"] = "Withdrawn: he is an unrestricted free agent; the team keeps his Bird rights."
    return {"ok": True, "qualifying_offer": dict(record)}


def accept_qualifying_offer(canonical: dict[str, Any], save: dict[str, Any], player_id: str, why: str) -> bool:
    """He signs his one-year qualifying offer with his team (a bet on himself; he is unrestricted next summer)."""
    from .cap_ledger import cap_year, commit, trade_eligible_date
    from .contract_ai import keep_bird_clock
    from .save import add_news, canonical_with_save, team_id_to_abbrev
    season = cap_year(save)
    record = qo_record(save, season, player_id)
    team_id = restricted_rights_team(save, player_id, season)
    from .offer_sheets import pending_sheet
    if not record or not team_id or pending_sheet(save, player_id):
        return False      # a signed offer sheet binds him until his team matches or passes
    amount = int(record.get("amount") or 0)
    years = 1
    salaries = [amount]
    if record.get("maximum") and record.get("max_qo_amount"):
        years = int(record.get("max_qo_years") or 5)
        first = int(record["max_qo_amount"])
        salaries = [int(round(first * (1.0 + 0.08 * k))) for k in range(years)]
    start = _season_start(season)
    active = canonical_with_save(canonical, save)
    player = next((p for p in active.get("players", []) if p.get("id") == player_id), {"id": player_id})
    keep_bird_clock(save, player, team_id, season)
    today = _today(save)
    seasons = [{"season": season_label(start + k), "salary": s, "option_type": None,
                "guarantee_status": "qualifying_offer", "guaranteed_salary": s, "protection_basis": "negotiated"}
               for k, s in enumerate(salaries)]
    save.setdefault("contract_overrides", {})[player_id] = {
        "team_id": team_id, "seasons": seasons, "status": "qualifying_offer_accepted",
        "original_contract_years": years, "signed_season": season, "payment_route": "bird",
        "payment_label": "his qualifying offer", "salary_schedule": salaries, "cap_charges": salaries,
        "trade_eligible_date": trade_eligible_date(today, season),
    }
    save.setdefault("roster_overrides", {})[player_id] = team_id
    save["free_agent_player_ids"] = [pid for pid in save.get("free_agent_player_ids") or [] if pid != player_id]
    commit(save, team_id, player_id, {"route": "bird", "amount": salaries[0], "years": years, "season": season})
    record.update(status="accepted", date=today, reason=why)
    save.setdefault("transaction_logs", []).append({
        "id": f"transaction_log_qo_{season}_{player_id}", "date": today, "transaction_type": "qualifying_offer_accepted",
        "status": "applied_to_save_ledger", "teams": [team_id],
        "assets": {"player_id": player_id, "name": player.get("name"), "salary": salaries[0], "years": years},
        "notes": why,
    })
    headline = (f"{player.get('name')} signs his qualifying offer with {team_id_to_abbrev(team_id)}: "
                f"{_m(salaries[0])} for one year.")
    add_news(save, "free_agent_signing", headline, date_value=today)
    if team_id in _user_team_ids(save):      # PASS61-MONEY: your restricted free agent: a notice beside the headline
        from .contract_talks import contract_result
        contract_result(save, {"player_id": player_id, "player_name": player.get("name"), "team_id": team_id,
                               "kind": "qualifying_offer"}, today, "qo_signed", headline,
                        title=f"{player.get('name')} took his qualifying offer", line=f"{_m(salaries[0])} for one year",
                        news=False)
    for offer in save.get("free_agent_offers", []) or []:
        if offer.get("player_id") == player_id and offer.get("status") == "active":
            offer["status"] = "rejected_player_accepted_qualifying_offer"
    return True


def rfa_belief(save: dict[str, Any], player: dict[str, Any]) -> float:
    """How much more than his market price a restricted free agent believes he is worth (0 to about 16%), fixed per
    player and career."""
    rules = RULES["qualifying_offer"]
    seed = (save.get("meta") or {}).get("seed") or 1
    belief = rules["belief_max"] * _hash_unit(seed, player.get("id"), "rfa_belief")
    if _age(player) <= 23:
        belief += rules["belief_young_bonus"]
    return belief


# How far the summer has gone for a restricted free agent's talks (0 at the Finals, 1 on October 1).
RFA_STAGES = {"june": 0.25, "market_day": 0.05, "late_summer": 0.8, "deadline": 1.0}


def rfa_reservation(save: dict[str, Any], player: dict[str, Any], market: float, stage: float) -> float:
    """What he will take from his team: his market price plus his belief, less ``belief_fade`` of it as the summer
    goes (``stage`` from 0 to 1, ``RFA_STAGES``)."""
    rules = RULES["qualifying_offer"]
    return market * (1.0 + rfa_belief(save, player) - rules["belief_fade"] * max(0.0, min(1.0, stage)))


def rfa_market_price(save: dict[str, Any], player_id: str, active: dict[str, Any] | None = None) -> float:
    """His price in dollars: today's ask in the free-agency room, else the market value recorded with his offer.
    From the market's opening (``active`` given, slice 3) no more than the most another team could pay him in an offer
    sheet today (offer_sheets.leverage_price): above that he has no outside leverage."""
    asks = (save.get("free_agency_state") or {}).get("player_asks_millions") or {}
    from .cap_ledger import cap_year
    if asks.get(player_id):
        price = float(asks[player_id]) * 1e6
    else:
        record = qo_record(save, cap_year(save), player_id) or {}
        price = float(record.get("market_millions") or 0.0) * 1e6
    if active is not None and price:
        from .offer_sheets import leverage_price, sheets_open
        if sheets_open(save) or str((save.get("state") or {}).get("phase") or "") == "free_agency":
            price = leverage_price(active, save, player_id, price)
    return price


def restricted_market_day(canonical: dict[str, Any], save: dict[str, Any], day: int) -> int:
    """Each first-wave market day, AI teams and their unsigned restricted free agents talk again: the team offers his
    price, and he signs when it meets what he will take that day. Returns the number signed."""
    from .save import canonical_with_save
    from .offer_sheets import pending_sheet
    held = {pid: team for pid, team in restricted_player_ids(save).items()
            if team not in _user_team_ids(save) and not pending_sheet(save, pid)}
    if not held:
        return 0
    stage = RFA_STAGES["june"] + RFA_STAGES["market_day"] * max(1, int(day))
    active = canonical_with_save(canonical, save)
    players = {p["id"]: p for p in active.get("players", [])}
    signed = 0
    for player_id, team_id in sorted(held.items()):
        player = players.get(player_id)
        market = rfa_market_price(save, player_id, active=active)
        if not player or not market:
            continue
        if rfa_negotiate(canonical, save, active, player, team_id, market, stage):
            signed += 1
            active = canonical_with_save(canonical, save)
            players = {p["id"]: p for p in active.get("players", [])}
    return signed


def restricted_summer_pass(canonical: dict[str, Any], save: dict[str, Any], *, final: bool) -> dict[str, int]:
    """Late summer (August 1) and the October 1 deadline for unsigned restricted free agents.

    - AI teams make their own offer (market price less a little leverage, through the cap calculator and the owner's
      payroll plan); he signs if it meets what he will take now.
    - On October 1 (``final``) anyone still unsigned accepts his qualifying offer.
    - Before that, a player whose team has made no offer at all and won't (it can't fit him) accepts it too."""
    from .save import canonical_with_save
    from .offer_sheets import pending_sheet, resolve_due
    if final:
        # FA-REAL slice 3: sheets still pending on October 1 are settled first (AI teams decide; a user's sheet whose
        # deadline passed goes to the bidder, the real rule when time runs out).
        resolve_due(canonical, save, force_ai=True, expire_user=True)
    held = {pid: team for pid, team in restricted_player_ids(save).items() if not pending_sheet(save, pid)}
    if not held:
        return {"signed": 0, "accepted_qualifying_offers": 0}
    users = _user_team_ids(save)
    active = canonical_with_save(canonical, save)
    players = {p["id"]: p for p in active.get("players", [])}
    stage = RFA_STAGES["deadline" if final else "late_summer"]
    signed = accepted = 0
    for player_id, team_id in sorted(held.items()):
        player = players.get(player_id) or {"id": player_id}
        market = rfa_market_price(save, player_id, active=active)
        offer = market * RULES["qualifying_offer"]["team_offer_share"]
        if team_id not in users and market and rfa_negotiate(canonical, save, active, player, team_id, market, stage,
                                                              final=final):
            signed += 1
            active = canonical_with_save(canonical, save)
            players = {p["id"]: p for p in active.get("players", [])}
            continue
        if final:
            if accept_qualifying_offer(canonical, save, player_id,
                                       "No long-term deal by October 1: he takes the one-year qualifying offer."):
                accepted += 1
            continue
        if team_id in users or not market:
            continue
        if not rfa_team_can_pay(active, save, player, team_id, offer):
            if accept_qualifying_offer(canonical, save, player_id,
                                       "His team could not fit a long-term deal: he takes the one-year qualifying "
                                       "offer and bets on himself."):
                accepted += 1
    return {"signed": signed, "accepted_qualifying_offers": accepted}


def rfa_negotiate(canonical: dict[str, Any], save: dict[str, Any], active: dict[str, Any], player: dict[str, Any],
                  team_id: str, market: float, stage: float, *, final: bool = False) -> bool:
    """One round of talks between an AI team and its restricted free agent: the team offers his price, or less in
    steps when its owner won't pay that much (never below the qualifying offer); he signs when an offer reaches what
    he will take now (on October 1: at least ``deadline_take_share`` of his price, else the one-year offer)."""
    from .cap_ledger import cap_year
    rules = RULES["qualifying_offer"]
    record = qo_record(save, cap_year(save), player["id"]) or {}
    floor = float(record.get("amount") or 0.0)
    want = rfa_reservation(save, player, market, stage)
    if final:
        want = min(want, max(floor, market * rules["deadline_take_share"]))
    for share in rules["team_offer_steps"]:
        price = max(floor, market * share * rules["team_offer_share"])
        if price < want:
            break
        if rfa_team_signs(canonical, save, active, player, team_id, price):
            return True
    return False


def rfa_team_can_pay(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team_id: str,
                     salary: float) -> bool:
    from .cap_ledger import cap_year, incumbent_bird, quote
    bird = incumbent_bird(active, save, player, team_id)
    result = quote(active, save, team_id, player, salary, 3, season=cap_year(save), bird=bird, include_reservations=False)
    return bool(result.get("ok"))


def rfa_team_signs(canonical: dict[str, Any], save: dict[str, Any], active: dict[str, Any], player: dict[str, Any],
                   team_id: str, salary: float) -> bool:
    """An AI team signs its restricted free agent at ``salary`` (dollars) through the free-agency signing path."""
    from .play import build_free_agency_offer_record, ai_bid_payment, apply_free_agency_offer_state
    from .cap_ledger import incumbent_bird, reserve
    team = next((t for t in active.get("teams", []) if t.get("id") == team_id), {"id": team_id})
    bird = incumbent_bird(active, save, player, team_id)
    years = 4 if _age(player) <= 26 else 3
    paid = ai_bid_payment(active, save, team, player, round(salary / 1e6, 1), years, 1.0, bird)
    if paid is None:
        return False
    offer = build_free_agency_offer_record(active, save, player, team, paid["years"], paid["aav"],
                                           paid["aav"], int((save.get("meta") or {}).get("seed") or 1), "ai")
    offer["restricted_re_signing"] = True
    reserve(offer, paid["quote"]["payment"])
    save.setdefault("free_agent_offers", []).append(offer)
    result = apply_free_agency_offer_state(canonical, save, offer["id"], int((save.get("meta") or {}).get("seed") or 1),
                                           prepared_active=active)
    if result.get("status") == "applied":
        mark_signed(save, player["id"], team_id)
        return True
    if offer.get("status") == "active":
        offer["status"] = "withdrawn"
    return False


def mark_signed(save: dict[str, Any], player_id: str, team_id: str | None) -> None:
    """A restricted free agent signed a new contract (any path): his qualifying offer is settled."""
    from .cap_ledger import cap_year
    record = qo_record(save, cap_year(save), player_id)
    if record and record.get("status") in {"tendered", "pending"}:
        record.update(status="signed", date=_today(save),
                      reason="He signed a new contract with his team." if team_id == record.get("team_id")
                      else "He signed elsewhere.")


def finalize_stop_one(canonical: dict[str, Any], save: dict[str, Any]) -> list[str]:
    """When stop 1 closes (the market opens): the user's undecided items take their default (a team option lapses:
    declined; no qualifying offer). Returns plain sentences for the news."""
    notes = []
    from .cap_ledger import cap_year
    season = cap_year(save)
    for record in user_pending_options(canonical, save, kinds={"team_option"}):
        result = user_decide_option(canonical, save, record["player_id"], False)
        if result.get("ok"):
            notes.append(f"{record.get('name')}'s team option lapsed: he is a free agent.")
    users = _user_team_ids(save)
    for record in store(save)["qualifying_offers"].values():
        if record.get("season") == season and record.get("team_id") in users and record.get("status") == "pending":
            record.update(status="not_tendered", decided_by="default", date=_today(save),
                          reason="No qualifying offer was sent by June 29: he is an unrestricted free agent.")
            notes.append(f"{record.get('name')} received no qualifying offer: he is unrestricted.")
    return notes


# ----------------------------------------------------------------------------------------------------------------------
# The user's checklists

def stop_one_checklist(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                       active: dict[str, Any] | None = None) -> dict[str, Any]:
    """Stop 1, "decide who to keep": one list sorted by deadline (options, qualifying offers, own free agents with
    Bird rights, cap holds), plus the dates around it."""
    from .cap_ledger import cap_year, incumbent_bird, team_payroll
    from .contract_ai import bird_rights_text
    from .save import canonical_with_save
    active = active if active is not None else canonical_with_save(canonical, save)
    season = cap_year(save)
    end_year = _season_start(season)
    dates = offseason_dates(end_year, save)
    players = {p["id"]: p for p in active.get("players", [])}
    items: list[dict[str, Any]] = []
    for record in user_pending_options(canonical, save, active=active):
        if record.get("team_id") != team_id:
            continue
        items.append({"kind": "team_option" if record["kind"] != "rookie_option" else "rookie_option",
                      "player_id": record["player_id"], "name": record.get("name"), "deadline": record["deadline"],
                      "salary_millions": round(record["salary"] / 1e6, 2), "season": record["season"],
                      "market_millions": record.get("market_millions"), "status": "pending",
                      "text": record.get("reason"), "default": "Declined if you do nothing."})
    for record in store(save)["options"].values():
        if record.get("team_id") == team_id and record.get("season") == season and record.get("decided_by") == "player":
            items.append({"kind": "player_option_result", "player_id": record["player_id"], "name": record.get("name"),
                          "deadline": record["deadline"], "salary_millions": round(record["salary"] / 1e6, 2),
                          "status": record["status"], "text": record.get("reason"), "season": record["season"]})
        elif (record.get("team_id") == team_id and record.get("season") == season and record.get("decided_by") == "user"
              and record.get("status") in {"exercised", "declined"}):
            items.append({"kind": "team_option", "player_id": record["player_id"], "name": record.get("name"),
                          "deadline": record["deadline"], "salary_millions": round(record["salary"] / 1e6, 2),
                          "status": record["status"], "text": record.get("reason"), "season": record["season"]})
    for record in store(save)["qualifying_offers"].values():
        if record.get("team_id") != team_id or record.get("season") != season:
            continue
        items.append({"kind": "qualifying_offer", "player_id": record["player_id"], "name": record.get("name"),
                      "deadline": record["deadline"], "status": record.get("status"),
                      "amount_millions": round(float(record.get("amount") or 0) / 1e6, 2),
                      "basis": record.get("basis"), "route": record.get("route"),
                      "max_qo_millions": round(float(record.get("max_qo_amount") or 0) / 1e6, 2) or None,
                      "market_millions": record.get("market_millions"), "text": record.get("reason"),
                      "maximum": bool(record.get("maximum")),
                      "default": "No offer if you do nothing: he becomes unrestricted."})
    # FA-REAL slice 4: two-way qualifying offers for players whose two-way deals just ended (two_way.py).
    for record in (((save.get("two_way") or {}).get("qualifying_offers")) or {}).values():
        if record.get("team_id") != team_id or record.get("season") != season:
            continue
        terms = record.get("terms") or {}
        items.append({"kind": "two_way_qualifying_offer", "player_id": record["player_id"], "name": record.get("name"),
                      "deadline": f"{_season_start(season)}-06-29", "status": record.get("status"),
                      "amount_millions": round(float(terms.get("salary") or 0) / 1e6, 3) if terms else None,
                      "text": (record.get("reason") or "His two-way contract ended. Send a two-way qualifying offer "
                               "(one more two-way season) to keep his rights; he takes it on July 1."),
                      "default": "No offer if you do nothing: he becomes a free agent."})
    meta_season = str((save.get("meta") or {}).get("season") or "")
    qo_ids = {i["player_id"] for i in items if i["kind"] == "qualifying_offer" and i.get("status") == "tendered"}
    payroll = team_payroll(active, save, team_id, season)
    holds = {h["player_id"]: h for h in payroll.get("holds") or []}
    departed: list[dict[str, Any]] = []
    for right in save.get("re_signing_rights", []) or []:
        pid = right.get("player_id")
        if right.get("team_id") != team_id or str(right.get("season")) != meta_season or pid not in players:
            continue
        if players[pid].get("team_id"):
            if players[pid]["team_id"] != team_id:
                from .save import team_id_to_abbrev
                departed.append({"player_id": pid, "name": players[pid].get("name"),
                                 "team_abbrev": team_id_to_abbrev(players[pid]["team_id"]),
                                 "departure_text": departure_text(save, pid, team_id)})
            continue
        bird = incumbent_bird(active, save, players[pid], team_id)
        hold = holds.get(pid)
        items.append({"kind": "own_free_agent", "player_id": pid, "name": players[pid].get("name"),
                      "deadline": dates["market_opens"], "status": "restricted" if pid in qo_ids else "free_agent",
                      "bird_level": (bird or {}).get("level"), "text": bird_rights_text(bird) if bird else
                      "You gave up his rights: you can sign him only with cap room or an exception.",
                      "hold_millions": round(float(hold["amount"]) / 1e6, 2) if hold else None,
                      "default": "Other teams can talk to him from June 30."})
    items.sort(key=lambda i: (i.get("deadline") or "", {"team_option": 0, "rookie_option": 0, "qualifying_offer": 1,
                                                        "player_option_result": 2, "own_free_agent": 3}.get(i["kind"], 4),
                              str(i.get("name") or "")))
    pending = sum(1 for i in items if i.get("status") == "pending")
    _with_faces(items, active, save)
    return {"season": season, "dates": dates, "items": items, "pending_count": pending, "departed": departed,
            "cap_room_millions": round(float(payroll.get("cap_room") or 0) / 1e6, 2),
            "holds_millions": round(sum(float(h["amount"]) for h in holds.values()) / 1e6, 2),
            # CONTRACT-TERMS: the option decisions card (yours and around the league).
            "option_decisions": option_decisions_view(canonical, save, team_id, active=active)}


def stop_four_checklist(canonical: dict[str, Any], save: dict[str, Any], team_id: str,
                        active: dict[str, Any] | None = None) -> dict[str, Any]:
    """Stop 4, "set the roster": the count to get to 15, rookie-scale extensions (due the day before opening night),
    rookie options (due October 31 or the next weekday), and restricted free agents still waiting."""
    from .save import ROSTER_SEASON_MAXIMUM, canonical_with_save
    active = active if active is not None else canonical_with_save(canonical, save)
    season = str((save.get("meta") or {}).get("season") or "")
    start = _season_start(season)
    roster = [p for p in active.get("players", []) if p.get("team_id") == team_id]
    extension_ids = rookie_extension_candidates(active, save, team_id)
    items = []
    deadline = offseason_dates(start, save)["roster_deadline"]
    # FA-REAL slice 4: the 21-to-15 cutdown counts standard players only; the two-way places are separate.
    from . import camp, two_way
    camp_deals = camp.camp_deal_ids(save, team_id)
    submitted = ((camp.store(save)["submitted"].get(two_way.current_season(save)) or {}).get(team_id)
                 if save.get("camp") else None)
    items.append({"kind": "roster", "deadline": deadline, "count": len(roster), "target": ROSTER_SEASON_MAXIMUM,
                  "status": "pending" if len(roster) > ROSTER_SEASON_MAXIMUM else ("done" if submitted else "open"),
                  "text": (f"{len(roster)} standard players{f' ({len(camp_deals)} on camp deals)' if camp_deals else ''}: "
                           f"cut to {ROSTER_SEASON_MAXIMUM} by {camp.words_date(deadline)}, then submit your opening "
                           f"roster. Waive by {camp.words_date(camp.clear_by(save))} so a cut player clears waivers "
                           "before opening night.")})
    places = two_way.team_two_ways(save, team_id)
    items.append({"kind": "two_way_places", "deadline": deadline, "count": len(places), "target": two_way.TWO_WAY_SLOTS,
                  "status": "done" if len(places) >= two_way.TWO_WAY_SLOTS else "open",
                  "text": (f"{len(places)} of {two_way.TWO_WAY_SLOTS} two-way places filled"
                           + (f" ({', '.join(r.get('name') or '' for r in places)})" if places else "")
                           + ". Two-way players don't count toward the 15 or the salary cap.")})
    for pid in extension_ids:
        player = next((p for p in roster if p["id"] == pid), {})
        items.append({"kind": "rookie_extension", "player_id": pid, "name": player.get("name"), "deadline": deadline,
                      "status": "open", "text": "Entering the last year of his rookie deal: extend him by the deadline, "
                                                "or he becomes a restricted free agent next summer."})
    for record in user_pending_options(canonical, save, active=active, kinds={"rookie_option"}):
        if record.get("team_id") == team_id:
            items.append({"kind": "rookie_option", "player_id": record["player_id"], "name": record.get("name"),
                          "deadline": record["deadline"], "status": "pending",
                          "salary_millions": round(record["salary"] / 1e6, 2), "season": record["season"],
                          "text": record.get("reason")})
    items.sort(key=lambda i: (i.get("deadline") or "", i["kind"]))
    _with_faces(items, active, save)
    return {"season": season, "items": items, "roster_deadline": deadline,
            "rookie_option_deadline": rookie_option_deadline(start).isoformat(),
            "pending_count": sum(1 for i in items if i.get("status") == "pending"),
            # CONTRACT-TERMS: rookie-scale option decisions (yours and around the league).
            "option_decisions": option_decisions_view(canonical, save, team_id, active=active, kinds={"rookie_option"})}


def rookie_extension_candidates(active: dict[str, Any], save: dict[str, Any], team_id: str) -> list[str]:
    """First-round picks entering the fourth and last year of their rookie deal who can still extend: the same rule
    the extension screen applies (contract_ai.extension_contract_window), within his deadline (the day before opening
    night), so a player listed here is never refused there (CONTRACT-TERMS)."""
    from .contract_ai import extension_contract_window
    from .save import extension_window_closed_for_player
    today = str((save.get("state") or {}).get("current_date") or "")
    contracts = {c.get("player_id"): c for c in active.get("contracts", [])}
    out = []
    for player in active.get("players", []):
        if player.get("team_id") != team_id:
            continue
        window = extension_contract_window(contracts.get(player["id"]), player)
        if not window.get("eligible") or window.get("extension_kind") != "rookie_scale":
            continue
        if today and extension_window_closed_for_player(save, active, player, today):
            continue
        out.append(player["id"])
    return out


def is_rookie_scale_final_year(player: dict[str, Any], contract: dict[str, Any] | None, season_start: int) -> bool:
    """A first-round pick in the fourth season of his rookie deal (the deal ends with this season). Uses the
    contract's evidence-based history for real contracts (contract_history) and the game's draft for its own."""
    from .contract_ai import is_rookie_scale_contract
    if not is_rookie_scale_contract(contract, player):
        return False
    history = (contract or {}).get("contract_history") or {}
    try:
        draft_year = int(player.get("draft_year") or history.get("draft_year") or 0)
    except (TypeError, ValueError):
        return False
    if season_start - draft_year != 3:
        return False
    last = max((str(r.get("season")) for r in (contract or {}).get("seasons") or [] if r.get("salary") is not None),
               default="")
    return last == season_label(season_start)
