from __future__ import annotations

import json
import math
import random
from functools import lru_cache
from heapq import nsmallest
from pathlib import Path
from statistics import median
from typing import Any

from .franchise_ties import departure_clause
from .schema import (
    CANONICAL_SEASON,
    CANONICAL_START_DATE,
    ContractNegotiation,
    ContractOffer,
    ExtensionCandidate,
    FreeAgentCandidate,
    PlayerContractMarketProfile,
    PlayerContractPreference,
    SigningDecision,
    TransactionLog,
    to_plain,
)
from .spatial import spatial_fit_batch, spatial_fit_delta
from .transactions import (
    compact_player,
    contract_active_season,
    contract_for_player,
    current_salary,
    deep_merge,
    player_by_id,
    player_position_bucket,
    resolve_player,
    resolve_team,
    salary_posture,
    team_by_id,
    team_fit_for_player,
    transaction_context_is_complete,
    with_transaction_context,
)
from .utils import clamp, maybe_float, stable_id


CONTRACT_MARKET_CONFIG_FILE = Path("data/overrides/contract_market_config.json")


def default_contract_market_config() -> dict[str, Any]:
    return {
        "version": "contract_market_ai_v1",
        "salary": {
            "minimum_salary": 1_200_000,
            "soft_cap": 154_000_000,
            "tax_line": 188_000_000,
            "midlevel_exception": 14_200_000,
        },
        "role_tier_caps": {
            "franchise_anchor": 62_000_000,
            "all_star_core": 52_000_000,
            "legacy_star": 50_000_000,
            "elite_specialist": 32_000_000,
            "high_end_starter": 38_000_000,
            "starter": 27_000_000,
            "rotation": 16_000_000,
            "depth": 6_000_000,
        },
        "years": {
            "extension_max_years": 5,
            "external_max_years": 4,
            "older_player_age": 34,
            "major_health_risk": 10,
        },
        "negotiation": {
            "player_acceptance_threshold": 68,
            "team_acceptance_threshold": 54,
            "counter_step": 0.32,
            "initial_offer_floor": 0.72,
            "max_bad_gm_overpay_multiplier": 1.11,
        },
        "notes": "Practical contract market and negotiation config. V1 uses salary comps and NBA-style guardrails without complete CBA exception/apron modeling.",
    }


def load_contract_market_config(root: str | Path = ".") -> dict[str, Any]:
    config = default_contract_market_config()
    path = Path(root) / CONTRACT_MARKET_CONFIG_FILE
    if path.exists():
        with path.open("r", encoding="utf-8") as handle:
            config = deep_merge(config, json.load(handle))
    return config


def build_contract_ai_context(canonical: dict[str, Any] | Any, config: dict[str, Any] | None = None) -> dict[str, Any]:
    canonical = with_transaction_context(canonical)
    config = config or default_contract_market_config()
    market_profiles = build_player_contract_market_profiles(canonical, config)
    preferences = build_player_contract_preferences(canonical, market_profiles, config)
    working = {
        **canonical,
        "player_contract_market_profiles": [to_plain(profile) for profile in market_profiles],
        "player_contract_preferences": [to_plain(preference) for preference in preferences],
    }
    extension_candidates = build_extension_candidates(working, market_profiles, config)
    free_agent_candidates = build_free_agent_candidates(working, market_profiles, config)
    return {
        "player_contract_market_profiles": [to_plain(profile) for profile in market_profiles],
        "player_contract_preferences": [to_plain(preference) for preference in preferences],
        "extension_candidates": [to_plain(candidate) for candidate in extension_candidates],
        "free_agent_candidates": [to_plain(candidate) for candidate in free_agent_candidates],
    }


def with_contract_context(canonical: dict[str, Any] | Any, config: dict[str, Any] | None = None) -> dict[str, Any]:
    if (
        isinstance(canonical, dict)
        and transaction_context_is_complete(canonical)
        and canonical.get("player_contract_market_profiles")
        and canonical.get("player_contract_preferences")
        and canonical.get("extension_candidates") is not None
        and canonical.get("free_agent_candidates") is not None
    ):
        return canonical
    canonical = with_transaction_context(canonical)
    if (
        canonical.get("player_contract_market_profiles")
        and canonical.get("player_contract_preferences")
        and canonical.get("extension_candidates") is not None
        and canonical.get("free_agent_candidates") is not None
    ):
        return canonical
    return {**canonical, **build_contract_ai_context(canonical, config)}


def with_extension_context(canonical: dict[str, Any] | Any, config: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build only the contract projections needed by extension decisions."""
    canonical = with_transaction_context(canonical)
    if (
        canonical.get("player_contract_market_profiles")
        and canonical.get("player_contract_preferences")
        and canonical.get("extension_candidates") is not None
    ):
        return canonical
    config = config or default_contract_market_config()
    market_profiles = build_player_contract_market_profiles(canonical, config)
    preferences = build_player_contract_preferences(canonical, market_profiles, config)
    working = {
        **canonical,
        "player_contract_market_profiles": [to_plain(profile) for profile in market_profiles],
        "player_contract_preferences": [to_plain(preference) for preference in preferences],
    }
    extension_candidates = build_extension_candidates(working, market_profiles, config)
    return {
        **working,
        "extension_candidates": [to_plain(candidate) for candidate in extension_candidates],
        # Extension reports and negotiations share the general context guard,
        # but do not need projected free-agent suitors.
        "free_agent_candidates": [],
    }


def build_player_contract_market_profiles(canonical: dict[str, Any] | Any, config: dict[str, Any] | None = None) -> list[PlayerContractMarketProfile]:
    canonical = with_transaction_context(canonical)
    config = config or default_contract_market_config()
    from .sim import player_feature_vector

    valuations = {value["player_id"]: value for value in canonical.get("player_asset_valuations", [])}
    comp_pool = contract_comp_pool(canonical, valuations)
    output: list[PlayerContractMarketProfile] = []
    for player in canonical.get("players", []):
        valuation = valuations.get(player["id"]) or fallback_player_valuation(player)
        # SPEED-1202: contract pricing reads only scalar features (usage); the court-zone part of the vector, the slow
        # part, is the same either way and was thrown away.
        features = player_feature_vector(canonical, player, include_spatial=False).features
        contract = contract_for_player(canonical, player["id"]) or {}
        role_tier = contract_role_tier(player, valuation, features)
        comp_player_ids, comp_summary = contract_comps(canonical, player, valuation, role_tier, prepared_pool=comp_pool)
        model_aav = model_expected_aav(player, valuation, features, contract, role_tier, config)
        if comp_summary["comp_count"] >= 3:
            expected = model_aav * 0.74 + float(comp_summary["median_aav"]) * 0.26
        else:
            expected = model_aav
        expected = clamp_salary_to_role(expected, role_tier, config)
        preferred_years, max_years = preferred_contract_years(player, valuation, role_tier, config)
        confidence = market_confidence(player, valuation, comp_summary, contract)
        range_width = 0.18 + (1.0 - confidence) * 0.18
        low = max(float(config["salary"]["minimum_salary"]), expected * (1 - range_width))
        high = clamp_salary_to_role(expected * (1 + range_width), role_tier, config)
        asking = clamp_salary_to_role(expected * asking_multiplier(player, valuation, role_tier), role_tier, config)
        minimum = max(float(config["salary"]["minimum_salary"]), expected * minimum_multiplier(player, valuation, role_tier))
        output.append(
            PlayerContractMarketProfile(
                id=stable_id("contract_market", player["id"]),
                player_id=player["id"],
                team_id=player["team_id"],
                role_tier=role_tier,
                market_aav_low=round(low, 2),
                market_aav_high=round(max(high, low), 2),
                expected_aav=round(expected, 2),
                asking_aav=round(max(asking, low), 2),
                minimum_aav=round(min(minimum, asking), 2),
                preferred_years=preferred_years,
                max_years=max_years,
                comp_player_ids=comp_player_ids,
                comp_summary=comp_summary,
                confidence=confidence,
                source_ids=["src_contract_market_config_v1", "src_transaction_model_config_v1", *list(contract.get("source_ids") or [])],
                notes="Contract market v1 estimate from startup salary comps, asset valuation, role tier, age curve, health risk, upside, scarcity, and current-contract anchor.",
            )
        )
    return sorted(output, key=lambda item: item.player_id)


def build_player_contract_preferences(
    canonical: dict[str, Any] | Any,
    market_profiles: list[PlayerContractMarketProfile] | None = None,
    config: dict[str, Any] | None = None,
) -> list[PlayerContractPreference]:
    canonical = with_transaction_context(canonical)
    market_profiles = market_profiles or build_player_contract_market_profiles(canonical, config)
    profiles = {profile.player_id: profile for profile in market_profiles}
    valuations = {value["player_id"]: value for value in canonical.get("player_asset_valuations", [])}
    output: list[PlayerContractPreference] = []
    for player in canonical.get("players", []):
        valuation = valuations.get(player["id"]) or fallback_player_valuation(player)
        profile = profiles[player["id"]]
        age = maybe_float(player.get("age")) or 27.0
        current = maybe_float(valuation.get("current_salary"))
        role = profile.role_tier
        archetype = contract_preference_archetype(player, valuation, role)
        priorities = {
            "money": 62.0,
            "role": 58.0,
            "winning": 55.0,
            "security": 58.0,
            "loyalty": 50.0,
            "market": 48.0,
            "patience": 54.0,
            "fit": 56.0,
        }
        if role in {"franchise_anchor", "all_star_core", "legacy_star"}:
            priorities["money"] += 12
            priorities["role"] += 10
            priorities["winning"] += 8
            priorities["market"] += 7
        if role == "elite_specialist":
            priorities["winning"] += 12
            priorities["fit"] += 8
            priorities["role"] -= 5
        if age <= 24:
            priorities["security"] += 12
            priorities["role"] += 8
            priorities["winning"] -= 5
            priorities["patience"] += 5
        if age >= 33:
            priorities["winning"] += 13
            priorities["security"] -= 8
            priorities["patience"] -= 5
        if current and current >= 30_000_000:
            priorities["money"] += 5
            priorities["market"] += 4
        deterministic = deterministic_rating_shift(player["id"], "contract_preferences")
        for idx, key in enumerate(priorities):
            priorities[key] = round(clamp(priorities[key] + deterministic[idx % len(deterministic)], 1, 99), 2)
        output.append(
            PlayerContractPreference(
                id=stable_id("contract_preference", player["id"]),
                player_id=player["id"],
                archetype=archetype,
                priorities=priorities,
                confidence=0.46,
                source_ids=["src_contract_market_config_v1"],
                notes="Deterministic inferred player-agency profile for negotiation logic. Public personality research is intentionally deferred in v1.",
            )
        )
    return sorted(output, key=lambda item: item.player_id)


def build_extension_candidates(
    canonical: dict[str, Any] | Any,
    market_profiles: list[PlayerContractMarketProfile] | None = None,
    config: dict[str, Any] | None = None,
) -> list[ExtensionCandidate]:
    canonical = with_transaction_context(canonical)
    market_profiles = market_profiles or build_player_contract_market_profiles(canonical, config)
    profiles = {profile.player_id: profile for profile in market_profiles}
    valuations = {value["player_id"]: value for value in canonical.get("player_asset_valuations", [])}
    output: list[ExtensionCandidate] = []
    for player in canonical.get("players", []):
        contract = contract_for_player(canonical, player["id"]) or {}
        profile = profiles[player["id"]]
        valuation = valuations.get(player["id"]) or fallback_player_valuation(player)
        window = extension_contract_window(contract, player)
        remaining = int(window["years_remaining"])
        manual = bool(window["manual_review_required"])
        eligible = bool(window["eligible"]) and player.get("team_id") is not None
        status = str(window["eligibility_status"] if player.get("team_id") is not None else "not_extension_eligible")
        priority_score, reasons = extension_priority_score(canonical, player, valuation, profile, eligible, manual)
        output.append(
            ExtensionCandidate(
                id=stable_id("extension_candidate", player["team_id"], player["id"]),
                player_id=player["id"],
                team_id=player["team_id"],
                eligible=eligible,
                eligibility_status=status,
                years_remaining=remaining,
                current_salary=current_salary(contract),
                projected_aav=profile.expected_aav,
                projected_years=profile.preferred_years,
                priority=extension_priority_label(priority_score, manual, eligible),
                manual_review_required=manual,
                reasons=reasons,
                confidence=round(min(profile.confidence, 0.7 if eligible else 0.48), 3),
                source_ids=["src_contract_market_config_v1", *list(contract.get("source_ids") or [])],
                notes="Extension eligibility follows the CBA rules in contract_ai.extension_contract_window (rookie-scale "
                      "final year; veteran deals of three or more seasons after the second or third anniversary).",
                extension_kind=window.get("extension_kind"),
                eligibility_text=window.get("eligibility_text"),
                max_new_years=int(window.get("max_new_years") or 0),
                signed_season=window.get("signed_season"),
                history_known=bool(window.get("history_known")),
            )
        )
    return sorted(output, key=lambda item: (item.priority, item.projected_aav, item.player_id), reverse=True)


# PASS 7.1 (stale free-agent research): the 353 rows in ``canonical["free_agent_candidates"]`` are the 2026 class's
# market research (price, years, tier, likely suitors), written for contracts that start in the first season and for no
# other. Before, every later summer read them too: Cason Wallace asked his 2026 figure ($25.4M) in June 2035, nine
# summers on, against a contract-model price of $64.5M, and a row's years capped every AI bid for that player forever.
# Every consumer asks this one question; after the first season a player is priced from his current circumstances
# (the contract model, his standing, his age and health) and the rows are not read.
FREE_AGENT_RESEARCH_SEASON = CANONICAL_SEASON


def free_agent_research_applies(start_season: str) -> bool:
    """True when the 2026 free-agent research is meant for contracts starting in ``start_season`` (the cap year a deal
    signed today starts in: ``play.contract_start_season_for_signing``, or the next season in a June pass)."""
    return str(start_season or "") == FREE_AGENT_RESEARCH_SEASON


def build_free_agent_candidates(
    canonical: dict[str, Any] | Any,
    market_profiles: list[PlayerContractMarketProfile] | None = None,
    config: dict[str, Any] | None = None,
) -> list[FreeAgentCandidate]:
    canonical = with_transaction_context(canonical)
    market_profiles = market_profiles or build_player_contract_market_profiles(canonical, config)
    profiles = {profile.player_id: profile for profile in market_profiles}
    output: list[FreeAgentCandidate] = []
    # Nothing below edits the league view, so each team's court-zone grids are built once, not once per candidate.
    with spatial_fit_batch(canonical):
        for player in canonical.get("players", []):
            contract = contract_for_player(canonical, player["id"]) or {}
            free_agency_type = free_agency_type_for_contract(player, contract)
            if free_agency_type == "not_projected_2026_free_agent":
                continue
            profile = profiles[player["id"]]
            manual = contract_needs_manual_review(contract)
            suitors = likely_suitors_for_player(canonical, player, profile, limit=6)
            output.append(
                FreeAgentCandidate(
                    id=stable_id("free_agent_candidate", player["id"]),
                    player_id=player["id"],
                    current_team_id=player["team_id"],
                    free_agency_type=free_agency_type,
                    market_tier=profile.role_tier,
                    projected_aav=profile.expected_aav,
                    projected_years=profile.preferred_years,
                    likely_suitors=[team["id"] for team in suitors],
                    manual_review_required=manual,
                    confidence=round(min(profile.confidence, 0.72), 3),
                    source_ids=["src_contract_market_config_v1", *list(contract.get("source_ids") or [])],
                    notes="Projected 2026 free-agent candidate from expiring/options-style contract signals. Restricted FA and exact cap holds are deferred.",
                )
            )
    return sorted(output, key=lambda item: (item.projected_aav, item.player_id), reverse=True)


def contract_market_report(canonical: dict[str, Any] | Any, player_name: str, config: dict[str, Any] | None = None) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    player = resolve_player(canonical, player_name)
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    preference = next(item for item in canonical["player_contract_preferences"] if item["player_id"] == player["id"])
    valuation = valuation_for_player(canonical, player)
    extension = next((item for item in canonical["extension_candidates"] if item["player_id"] == player["id"]), None)
    free_agent = next((item for item in canonical["free_agent_candidates"] if item["player_id"] == player["id"]), None)
    comp_players = [compact_player(player_by_id(canonical, player_id)) for player_id in profile["comp_player_ids"] if player_by_id(canonical, player_id)]
    return {
        "player": compact_player(player),
        "market_profile": profile,
        "preference": preference,
        "asset_valuation": valuation,
        "current_contract": contract_for_player(canonical, player["id"]),
        "extension_candidate": extension,
        "free_agent_candidate": free_agent,
        "comp_players": comp_players,
        "notes": "AAV values are dollars. The market range is a negotiation input, not a legal cap calculation.",
    }


def extension_candidates_report(canonical: dict[str, Any] | Any, team_query: str | None = None, config: dict[str, Any] | None = None) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    team = resolve_team(canonical, team_query) if team_query else None
    players = {player["id"]: player for player in canonical["players"]}
    candidates = canonical["extension_candidates"]
    if team:
        candidates = [candidate for candidate in candidates if candidate["team_id"] == team["id"]]
    candidates = sorted(candidates, key=lambda item: (priority_rank(item["priority"]), item["projected_aav"]), reverse=True)
    return {
        "team": team,
        "candidate_count": len(candidates),
        "candidates": [
            {
                **compact_player(players[candidate["player_id"]]),
                **candidate,
                "projected_aav_millions": round(candidate["projected_aav"] / 1_000_000, 2),
            }
            for candidate in candidates
        ],
    }


def free_agents_report(
    canonical: dict[str, Any] | Any,
    team_query: str | None = None,
    position: str | None = None,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    team = resolve_team(canonical, team_query) if team_query else None
    players = {player["id"]: player for player in canonical["players"]}
    candidates = canonical["free_agent_candidates"]
    if position:
        pos = position.strip().upper()
        candidates = [candidate for candidate in candidates if pos in str(players[candidate["player_id"]].get("position") or "").upper()]
    entries = []
    for candidate in candidates:
        player = players[candidate["player_id"]]
        fit = signing_fit_score(canonical, team["id"], player, valuation_for_player(canonical, player)) if team else None
        entries.append(
            {
                **compact_player(player),
                **candidate,
                "team_fit_score": round(fit, 2) if fit is not None else None,
                "likely_suitors_abbrev": [team_by_id(canonical, team_id)["abbrev"] for team_id in candidate.get("likely_suitors", [])],
                "projected_aav_millions": round(candidate["projected_aav"] / 1_000_000, 2),
            }
        )
    entries = sorted(entries, key=lambda item: (item["team_fit_score"] if item["team_fit_score"] is not None else 0, item["projected_aav"]), reverse=True)
    return {"team": team, "position": position, "candidate_count": len(entries), "candidates": entries}


def negotiate_extension(
    canonical: dict[str, Any] | Any,
    player_name: str,
    team_query: str,
    seed: int = 1,
    max_rounds: int = 3,
    date: str = CANONICAL_START_DATE,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    config = config or default_contract_market_config()
    player = resolve_player(canonical, player_name)
    team = resolve_team(canonical, team_query)
    if player["team_id"] != team["id"]:
        raise ValueError("Extensions can only be negotiated with the player's current team in v1.")
    candidate = next(item for item in canonical["extension_candidates"] if item["player_id"] == player["id"])
    negotiation_id = stable_id("contract_negotiation", "extension", date, team["id"], player["id"], seed, max_rounds)
    if not candidate["eligible"] or candidate["manual_review_required"]:
        negotiation = ContractNegotiation(
            id=negotiation_id,
            negotiation_type="extension",
            player_id=player["id"],
            team_id=team["id"],
            date=date,
            seed=seed,
            rounds=0,
            player_ask=extension_player_ask(canonical, player, team, config),
            team_walkaway={"status": "not_computed"},
            offers=[],
            final_decision_id=None,
            status=candidate["eligibility_status"],
            source_ids=["src_contract_market_config_v1"],
            notes="Extension negotiation blocked by v1 eligibility/manual-review guardrails.",
        )
        payload = to_plain(negotiation)
        payload["current_contract_seasons"] = list((contract_for_player(canonical, player["id"]) or {}).get("seasons") or [])
        return {"negotiation": payload, "decision": None, "candidate": candidate, "accepted": False}
    return negotiate_contract(canonical, player, team, "extension", seed, max_rounds, date, config)


def evaluate_signing(
    canonical: dict[str, Any] | Any,
    player_name: str,
    team_query: str,
    years: int,
    aav: float,
    seed: int = 1,
    date: str = CANONICAL_START_DATE,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    config = config or default_contract_market_config()
    player = resolve_player(canonical, player_name)
    team = resolve_team(canonical, team_query)
    annual_salary = normalize_aav(aav)
    negotiation_id = stable_id("contract_eval", "free_agent", date, team["id"], player["id"], years, round(annual_salary), seed)
    offer = contract_offer(
        negotiation_id,
        team["id"],
        player["id"],
        "free_agent_signing",
        1,
        years,
        annual_salary,
        role_promise_for_team(canonical, team["id"], player),
        "team_evaluated_offer",
        "User/AI supplied signing offer for v1 evaluation.",
    )
    legality = contract_legality(canonical, player, team, offer, "free_agent_signing", config)
    team_score = team_offer_score(canonical, player, team, offer, "free_agent_signing", seed, config)
    player_score, reasons = player_offer_score(canonical, player, team, offer, seed, config)
    decision = signing_decision_from_scores(legality, team_score, player_score, reasons, config)
    signing = SigningDecision(
        id=stable_id("signing_decision", negotiation_id, team["id"], player["id"]),
        negotiation_id=negotiation_id,
        player_id=player["id"],
        team_id=team["id"],
        accepted=decision["accepted"],
        decision=decision["decision"],
        accepted_offer=to_plain(offer) if decision["accepted"] else None,
        player_score=round(player_score, 3),
        team_score=round(team_score, 3),
        competing_offers=[],
        reasons=decision["reasons"],
        source_ids=["src_contract_market_config_v1"],
        notes=decision["notes"],
    )
    return {
        "offer": to_plain(offer),
        "legality": legality,
        "decision": to_plain(signing),
        "accepted_by_all": signing.accepted,
        "notes": "AAV input is interpreted as dollars when greater than one million, otherwise millions.",
    }


def simulate_free_agency(
    canonical: dict[str, Any] | Any,
    from_date: str,
    through_date: str,
    seed: int = 1,
    limit: int = 10,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    canonical = with_contract_context(canonical, config)
    config = config or default_contract_market_config()
    rng = random.Random(f"{seed}:{from_date}:{through_date}:free_agency")
    players = {player["id"]: player for player in canonical["players"]}
    candidates = sorted(canonical["free_agent_candidates"], key=lambda item: (item["projected_aav"], item["player_id"]), reverse=True)
    negotiations = []
    for candidate in candidates:
        player = players[candidate["player_id"]]
        negotiation_id = stable_id("contract_negotiation", "free_agent", from_date, through_date, player["id"], seed)
        suitors = [team_by_id(canonical, team_id) for team_id in candidate.get("likely_suitors", [])]
        rng.shuffle(suitors)
        offers = []
        for team in sorted(suitors[:5], key=lambda item: item["abbrev"]):
            offer = generate_team_offer(canonical, player, team, "free_agent_signing", seed, 1, config, negotiation_id=negotiation_id)
            legality = contract_legality(canonical, player, team, offer, "free_agent_signing", config)
            team_score = team_offer_score(canonical, player, team, offer, "free_agent_signing", seed, config)
            player_score, reasons = player_offer_score(canonical, player, team, offer, seed, config)
            offers.append({"offer": to_plain(offer), "legality": legality, "team_score": round(team_score, 3), "player_score": round(player_score, 3), "reasons": reasons})
        if not offers:
            continue
        viable = [offer for offer in offers if offer["legality"]["status"] == "legal" and offer["team_score"] >= float(config["negotiation"]["team_acceptance_threshold"])]
        chosen = max(viable or offers, key=lambda item: (item["player_score"], item["offer"]["annual_salary"], item["offer"]["years"]))
        decision = free_agency_decision(canonical, player, chosen, offers, seed, config, negotiation_id)
        negotiation = ContractNegotiation(
            id=negotiation_id,
            negotiation_type="free_agent_signing",
            player_id=player["id"],
            team_id=chosen["offer"]["team_id"],
            date=from_date,
            seed=seed,
            rounds=1,
            player_ask=free_agent_player_ask(canonical, player, config),
            team_walkaway={"multi_team_market": True},
            offers=[item["offer"] for item in offers],
            final_decision_id=decision.id,
            status="agreement" if decision.accepted else "unresolved_market",
            source_ids=["src_contract_market_config_v1"],
            notes="Deterministic v1 free-agency market simulation. Teams bid from fit, need, posture, and front-office personality; player picks by weighted priorities.",
        )
        negotiations.append({"negotiation": to_plain(negotiation), "decision": to_plain(decision), "accepted": decision.accepted})
        if len(negotiations) >= limit:
            break
    return {
        "from_date": from_date,
        "through_date": through_date,
        "seed": seed,
        "negotiation_count": len(negotiations),
        "negotiations": negotiations,
        "notes": "Generated agreements are not applied to canonical data. Use apply-contract against a save ledger after storing a pending negotiation.",
    }


def apply_contract_to_save_state(
    save: dict[str, Any],
    negotiation_id: str,
    date: str = CANONICAL_START_DATE,
) -> dict[str, Any]:
    """Apply an accepted contract negotiation to an already-loaded save."""
    pending = save.get("pending_contract_negotiations", []) or save.get("pending_contracts", [])
    negotiation = next((item for item in pending if (item.get("negotiation", {}).get("id") or item.get("id")) == negotiation_id), None)
    if not negotiation:
        return {
            "status": "not_found",
            "negotiation_id": negotiation_id,
            "notes": "No pending contract negotiation with this id exists in the save ledger.",
        }
    negotiation_payload = negotiation.get("negotiation") or negotiation
    decision = negotiation.get("decision")
    if decision and not decision.get("accepted"):
        return {
            "status": "not_applied",
            "negotiation_id": negotiation_id,
            "notes": "The pending negotiation does not have an accepted signing decision.",
        }
    # An opening/counter offer is not consent. Legacy ledgers may omit a
    # decision, but must explicitly mark both the agreement and its offer.
    accepted_offer = (
        decision.get("accepted_offer") if decision and decision.get("accepted")
        else accepted_offer_from_negotiation(negotiation_payload)
        if negotiation_payload.get("status") == "agreement" else None
    )
    issues = contract_application_issues(save, negotiation_payload, accepted_offer)
    if issues:
        return {"status": "not_applied", "negotiation_id": negotiation_id, "issues": issues, "notes": " ".join(issues)}
    if accepted_offer:
        accepted_offer = dict(accepted_offer)
        if negotiation_payload.get("negotiation_type") == "extension":
            # CONTRACT-TERMS: an extension is signed in the season of its date, not the season it starts paying.
            accepted_offer["signed_season"] = signing_season_for_date(date)
        accepted_offer.setdefault("original_contract_years", int(accepted_offer.get("years") or accepted_offer.get("term_years") or 1))
        accepted_offer.setdefault("signed_season", str(accepted_offer.get("start_season") or extension_start_season_from_date(date)))
    if accepted_offer and negotiation_payload.get("negotiation_type") == "extension":
        accepted_offer.setdefault("start_season", extension_start_season_from_date(date))
        accepted_offer.setdefault("team_id", negotiation_payload.get("team_id"))
        accepted_offer = merge_extension_offer_with_existing_contract(accepted_offer, negotiation_payload)
    # COACHES-FREE-AGENTS: a player who leaves his team says why, in the news and on the transaction.
    departed = (negotiation_payload.get("departure")
                if negotiation_payload.get("negotiation_type") != "extension" else None)
    departed_text = departure_clause(departed) if departed else None
    log = TransactionLog(
        id=stable_id("transaction_log", "contract", negotiation_id, date),
        date=date,
        transaction_type=negotiation_payload.get("negotiation_type", "contract"),
        proposal_id=negotiation_id,
        status="applied_to_save_ledger",
        teams=[negotiation_payload.get("team_id")],
        assets={"player_id": negotiation_payload.get("player_id"), "contract": accepted_offer,
                **({"departure": departed} if departed else {})},
        evaluations=[decision] if decision else [],
        source_ids=["src_contract_market_config_v1"],
        notes=(f"{negotiation_payload.get('player_name') or 'He'} signed, {departed_text}." if departed else
               "Contract applied to save ledger only. Canonical preseason data remains immutable."),
    )
    if save.get("version") == "league_save_v1":
        player_id = negotiation_payload.get("player_id")
        team_id = negotiation_payload.get("team_id")
        if player_id:
            # KEEP-STARS: re-signing with the team that holds his rights, or an extension, keeps his Bird clock.
            if team_id and accepted_offer and (
                negotiation_payload.get("negotiation_type") == "extension"
                or any(item.get("player_id") == player_id and item.get("team_id") == team_id
                       for item in save.get("re_signing_rights", []))
            ):
                keep_bird_clock(save, {"id": player_id, "name": negotiation_payload.get("player_name")}, team_id,
                                str(accepted_offer.get("signed_season") or ""))
            payment = accepted_offer.get("payment") if accepted_offer else None
            if payment and team_id and negotiation_payload.get("negotiation_type") in {"free_agency", "free_agent_signing"}:
                # FA-REAL: the contract is written year by year from its legal schedule, its payment (route, cap
                # charge, the hard cap it triggers) goes on the team's cap ledger, and it records when he can be
                # traded. One source for the offer screen, the save and the signing wire.
                from .cap_ledger import commit, contract_terms
                from .save import offer_to_contract_seasons
                accepted_offer.update(contract_terms(payment))
                accepted_offer["seasons"] = offer_to_contract_seasons(accepted_offer)
                commit(save, team_id, player_id, payment, date)
            save.setdefault("contract_overrides", {})[player_id] = accepted_offer
            if team_id and negotiation_payload.get("negotiation_type") in {"free_agency", "free_agent_signing"}:
                from .offseason_decisions import mark_signed
                mark_signed(save, player_id, team_id)   # FA-REAL slice 2: a restricted free agent's offer is settled
                save.setdefault("roster_overrides", {})[player_id] = team_id
                save.setdefault("rotation_snapshots", {}).pop(team_id, None)
                if player_id in set(save.get("free_agent_player_ids", [])):
                    save["free_agent_player_ids"] = [item for item in save.get("free_agent_player_ids", []) if item != player_id]
                if save.get("re_signing_rights"):
                    save["re_signing_rights"] = [
                        item for item in save.get("re_signing_rights", [])
                        if not (item.get("player_id") == player_id and item.get("team_id") == team_id)
                    ]
        player_label = negotiation_payload.get("player_name") or negotiation_payload.get("player_id") or "Player"
        team_label = str(team_id or "").replace("team_", "").upper()
        transaction_kind = negotiation_payload.get("negotiation_type", "contract")
        if transaction_kind == "extension":
            from .save import extension_headline_with_terms

            headline = extension_headline_with_terms(team_label, player_label, accepted_offer)
        elif departed:
            headline = f"{team_label} signs {player_label}, {departed_text}."
        else:
            headline = f"{team_label} signs {player_label}."
        from .save import add_league_event, add_news

        add_news(save, transaction_kind, headline, date_value=date)
        annual_salary = float((accepted_offer or {}).get("annual_salary") or (accepted_offer or {}).get("salary") or 0.0)
        add_league_event(
            save,
            transaction_kind,
            headline,
            date_value=date,
            team_ids=[team_id],
            player_ids=[player_id],
            importance=0.74 if annual_salary > 25_000_000 or (departed or {}).get("icon") else None,
            details={
                **({"departure": departed, "departure_text": departed_text} if departed else {}),
                "player_id": player_id,
                "team_id": team_id,
                "contract": accepted_offer or {},
                "annual_salary": annual_salary,
                "aav_millions": round(annual_salary / 1_000_000, 2) if annual_salary else 0.0,
                "years": int((accepted_offer or {}).get("original_contract_years") or (accepted_offer or {}).get("years") or 0),
            },
        )
        queue_press_event_if_user_involved(
            save,
            transaction_kind,
            headline,
            [team_id],
            date,
        )
    save.setdefault("transaction_logs", []).append(to_plain(log))
    save["pending_contract_negotiations"] = [
        item for item in save.get("pending_contract_negotiations", []) if (item.get("negotiation", {}).get("id") or item.get("id")) != negotiation_id
    ]
    if "pending_contracts" in save:
        save["pending_contracts"] = [item for item in save.get("pending_contracts", []) if (item.get("negotiation", {}).get("id") or item.get("id")) != negotiation_id]
    return {"status": "applied", "transaction_log": to_plain(log)}


def contract_application_issues(save: dict[str, Any], negotiation: dict[str, Any], offer: dict[str, Any] | None) -> list[str]:
    """Check consent and save-owned availability before any ledger mutation.

    Salary room and full eligibility still belong to the originating workflow;
    this boundary must never invent an agreement or move a now-unavailable player.
    """
    if not isinstance(offer, dict) or not offer:
        return ["The pending negotiation has no explicitly accepted contract offer."]
    issues = []
    if 'guaranteed' in offer and type(offer['guaranteed']) is not bool:
        issues.append('Guaranteed salary must be true or false.')
    player_id, team_id = negotiation.get("player_id"), negotiation.get("team_id")
    from .release_planning import reacquisition_blocked
    if reacquisition_blocked(save, team_id, player_id, str(save.get('state', {}).get('current_date') or '')):
        issues.append('The releasing team cannot reacquire this player during its stretch restriction.')
    if not player_id or not team_id:
        issues.append("The agreement must identify a player and a team.")
    for key in ("player_id", "team_id"):
        if offer.get(key) != negotiation.get(key):
            issues.append(f"Accepted offer {key} does not match the negotiation.")
    try:
        salary, years = float(offer.get("annual_salary") or 0), float(offer.get("years") or 0)
        if not math.isfinite(salary) or salary <= 0 or not math.isfinite(years) or not years.is_integer() or not 1 <= years <= 5:
            issues.append("Accepted offer must have a finite positive salary and a valid contract term.")
    except (TypeError, ValueError):
        issues.append("Accepted offer has invalid salary or term data.")
    if any(log.get("proposal_id") == negotiation.get("id") for log in save.get("transaction_logs", [])):
        issues.append("This contract agreement has already been applied.")
    if save.get("version") == "league_save_v1":
        from .waivers import pending_ids
        if player_id in pending_ids(save):
            issues.append("The player must clear waivers before signing a new contract.")
        inactive = set(save.get("retired_player_ids") or []) | set(save.get("league_exit_player_ids") or [])
        if player_id in inactive:
            issues.append("The player is no longer active in this league.")
        kind = negotiation.get("negotiation_type")
        owners = save.get("roster_overrides") or {}
        free_agents = set(save.get("free_agent_player_ids") or [])
        if kind in {"free_agency", "free_agent_signing"}:
            if player_id not in free_agents or owners.get(player_id) is not None:
                issues.append("The player is no longer available in the save's free-agent pool.")
        elif kind == "extension":
            if player_id in free_agents or (player_id in owners and owners[player_id] != team_id):
                issues.append("The player is no longer on the extending team.")
        else:
            issues.append("Unsupported contract agreement type.")
    return issues


def apply_contract_to_save(save_path: str | Path, negotiation_id: str, date: str = CANONICAL_START_DATE) -> dict[str, Any]:
    path = Path(save_path)
    if path.exists():
        with path.open("r", encoding="utf-8") as handle:
            save = json.load(handle)
    else:
        save = {"version": "save_transaction_ledger_v1", "pending_contract_negotiations": [], "transaction_logs": []}
    result = apply_contract_to_save_state(save, negotiation_id, date=date)
    if result.get("status") == "applied":
        from .save import write_save

        write_save(path, save)
    result["save"] = str(path)
    return result


def queue_press_event_if_user_involved(save: dict[str, Any], kind: str, headline: str, team_ids: list[str | None], date: str) -> None:
    from .save import queue_aggregated_press_event

    queue_aggregated_press_event(save, kind, headline, team_ids, date)


def extension_start_season_from_date(date_value: str) -> str:
    try:
        year = int(str(date_value)[:4])
        month = int(str(date_value)[5:7])
    except (ValueError, TypeError):
        year = 2025
        month = 10
    start = year + 1 if month >= 7 else year
    return f"{start}-{str(start + 1)[-2:]}"


def signing_season_for_date(date_value: str) -> str:
    """CONTRACT-TERMS: the contract season a signing on this date belongs to (from July on, the season that starts that
    year; earlier, the one that started the year before). Extensions are closed from the June 17 switch to July 6."""
    try:
        year = int(str(date_value)[:4])
        month = int(str(date_value)[5:7])
    except (TypeError, ValueError):
        return CANONICAL_SEASON
    start = year if month >= 7 else year - 1
    return f"{start}-{str(start + 1)[-2:]}"


def merge_extension_offer_with_existing_contract(offer: dict[str, Any], negotiation_payload: dict[str, Any]) -> dict[str, Any]:
    start_season = str(offer.get("start_season") or extension_start_season_from_date(str(negotiation_payload.get("date") or CANONICAL_START_DATE)))
    requested_start_year = season_start_year_for_contract(start_season)
    existing_paid_years = [
        season_start_year_for_contract(str(season.get("season")))
        for season in negotiation_payload.get("current_contract_seasons", [])
        if season.get("season") and maybe_float(season.get("salary")) and maybe_float(season.get("salary")) > 0
    ]
    latest_existing_year = max(existing_paid_years, default=None)
    if latest_existing_year is not None and latest_existing_year >= requested_start_year:
        start_season = season_label_from_start_year(latest_existing_year + 1)
        offer["start_season"] = start_season
    current_seasons = [
        dict(season)
        for season in negotiation_payload.get("current_contract_seasons", [])
        if season.get("season") and season_start_year_for_contract(str(season.get("season"))) < season_start_year_for_contract(start_season)
    ]
    extension_seasons = offer_contract_seasons(offer, start_season, "extension")
    if current_seasons or extension_seasons:
        merged = {str(season.get("season")): season for season in current_seasons}
        for season in extension_seasons:
            merged[str(season.get("season"))] = season
        offer["seasons"] = [merged[key] for key in sorted(merged)]
        offer["original_contract_years"] = len(extension_seasons)
    return offer


def season_label_from_start_year(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def offer_contract_seasons(offer: dict[str, Any], start_season: str, guarantee_status: str) -> list[dict[str, Any]]:
    years = int(offer.get("years") or offer.get("term_years") or 1)
    annual = float(offer.get("annual_salary") or offer.get("salary") or offer.get("aav") or 0.0)
    if annual and annual < 1_000_000:
        annual *= 1_000_000
    try:
        start = int(start_season.split("-")[0])
    except (ValueError, AttributeError):
        start = 2026
    # CONTRACT-TERMS: the salary path (rising, flat or declining by the extension limit, 8% of year one) when the
    # offer carries one; flat otherwise.
    from .contract_terms import apply_option, normalize_path, path_rate
    rate = path_rate(normalize_path(offer.get("salary_path"), "flat"), float(offer.get("max_raise") or EXTENSION_MAX_RAISE))
    seasons = [
        {
            "season": f"{start + offset}-{str(start + offset + 1)[-2:]}",
            "salary": int(round(annual * (1.0 + rate * offset))),
            "option_type": offer.get("option_type"),
            "guarantee_status": guarantee_status,
        }
        for offset in range(max(1, years))
    ]
    from .contract_protection import negotiated_seasons
    return apply_option(negotiated_seasons(offer, seasons), offer.get("option") or "none")


def projected_retirement_start_year(player: dict[str, Any], active_start_year: int | None = None) -> int | None:
    age = maybe_float(player.get("display_age", player.get("age"))) or 27.0
    if age < 36:
        return None
    active_start_year = active_start_year or 2025
    digest = sum(ord(char) for char in str(player.get("id") or player.get("name") or "player"))
    if age >= 42:
        years_until = 1
    elif age >= 40:
        years_until = 3
    elif age >= 39:
        years_until = 2 + digest % 2
    elif age >= 38:
        years_until = 2 + digest % 2
    elif age >= 37:
        years_until = 3 + digest % 2
    else:
        years_until = 4 + digest % 2
    if display_minutes_for_contract(player) >= 24 and age < 40:
        years_until += 1
    return active_start_year + years_until


def display_minutes_for_contract(player: dict[str, Any]) -> float:
    return float(player.get("minutes_projection") or player.get("projected_minutes") or 0.0)


def negotiate_contract(
    canonical: dict[str, Any],
    player: dict[str, Any],
    team: dict[str, Any],
    negotiation_type: str,
    seed: int,
    max_rounds: int,
    date: str,
    config: dict[str, Any],
) -> dict[str, Any]:
    negotiation_id = stable_id("contract_negotiation", negotiation_type, date, team["id"], player["id"], seed, max_rounds)
    player_ask = extension_player_ask(canonical, player, team, config) if negotiation_type == "extension" else free_agent_player_ask(canonical, player, config)
    walkaway = team_walkaway_offer(canonical, player, team, negotiation_type, seed, config)
    offers: list[dict[str, Any]] = []
    accepted_decision: SigningDecision | None = None
    current_salary = walkaway["initial_annual_salary"]
    for round_no in range(1, max(1, max_rounds) + 1):
        offer_salary = min(walkaway["max_annual_salary"], current_salary)
        offer_years = min(int(walkaway["max_years"]), int(player_ask["preferred_years"]))
        offer = contract_offer(
            negotiation_id,
            team["id"],
            player["id"],
            negotiation_type,
            round_no,
            offer_years,
            offer_salary,
            role_promise_for_team(canonical, team["id"], player),
            "counter_offer" if round_no > 1 else "opening_offer",
            contract_offer_notes(canonical, team["id"], player, offer_salary, walkaway),
        )
        legality = contract_legality(canonical, player, team, offer, negotiation_type, config)
        team_score = team_offer_score(canonical, player, team, offer, negotiation_type, seed, config)
        player_score, reasons = player_offer_score(canonical, player, team, offer, seed, config)
        offer_payload = {**to_plain(offer), "legality": legality, "team_score": round(team_score, 3), "player_score": round(player_score, 3), "player_reasons": reasons}
        offers.append(offer_payload)
        decision_info = signing_decision_from_scores(legality, team_score, player_score, reasons, config)
        if decision_info["accepted"]:
            accepted_decision = SigningDecision(
                id=stable_id("signing_decision", negotiation_id, team["id"], player["id"], round_no),
                negotiation_id=negotiation_id,
                player_id=player["id"],
                team_id=team["id"],
                accepted=True,
                decision="accept",
                accepted_offer=to_plain(offer),
                player_score=round(player_score, 3),
                team_score=round(team_score, 3),
                competing_offers=[],
                reasons=decision_info["reasons"],
                source_ids=["src_contract_market_config_v1"],
                notes=decision_info["notes"],
            )
            break
        current_salary += (walkaway["max_annual_salary"] - current_salary) * float(config["negotiation"]["counter_step"])
    if accepted_decision is None:
        last = offers[-1] if offers else {}
        accepted_decision = SigningDecision(
            id=stable_id("signing_decision", negotiation_id, team["id"], player["id"], "reject"),
            negotiation_id=negotiation_id,
            player_id=player["id"],
            team_id=team["id"],
            accepted=False,
            decision=last.get("legality", {}).get("status") if last.get("legality", {}).get("status") != "legal" else "walk_away",
            accepted_offer=None,
            player_score=round(float(last.get("player_score") or 0), 3),
            team_score=round(float(last.get("team_score") or 0), 3),
            competing_offers=[],
            reasons=list(last.get("player_reasons") or ["final_offer_below_acceptance_threshold"]),
            source_ids=["src_contract_market_config_v1"],
            notes="No agreement after deterministic v1 negotiation rounds.",
        )
    negotiation = ContractNegotiation(
        id=negotiation_id,
        negotiation_type=negotiation_type,
        player_id=player["id"],
        team_id=team["id"],
        date=date,
        seed=seed,
        rounds=len(offers),
        player_ask=player_ask,
        team_walkaway=walkaway,
        offers=offers,
        final_decision_id=accepted_decision.id,
        status="agreement" if accepted_decision.accepted else "no_agreement",
        source_ids=["src_contract_market_config_v1"],
        notes="Deterministic v1 negotiation with bounded front-office personality effects and inferred player priorities.",
    )
    payload = to_plain(negotiation)
    if negotiation_type == "extension":
        payload["current_contract_seasons"] = list((contract_for_player(canonical, player["id"]) or {}).get("seasons") or [])
    return {"negotiation": payload, "decision": to_plain(accepted_decision), "accepted": accepted_decision.accepted}


def contract_role_tier(player: dict[str, Any], valuation: dict[str, Any], features: dict[str, float]) -> str:
    minutes = float(player.get("minutes_projection") or 0)
    age = maybe_float(player.get("age")) or 27.0
    value = float(valuation.get("player_value") or 0)
    on_court = float(valuation.get("on_court_value") or 0)
    usage = float(features.get("usage") or 50)
    shot_creation = float(features.get("shot_creation") or 50)
    scoring_usage = float(features.get("scoring_usage") or usage)
    portability = float(valuation.get("portability") or 50)
    playoff = float(valuation.get("playoff_value") or 50)
    creator_star = usage >= 80 or shot_creation >= 68 or scoring_usage >= 70
    if minutes < 10:
        return "rotation" if on_court >= 58 and value >= 48 else "depth"
    if minutes < 18:
        if on_court >= 64 and (portability >= 78 or playoff >= 70):
            return "elite_specialist"
        return "rotation" if value >= 38 or float(valuation.get("development_upside") or 0) >= 6 else "depth"
    if age >= 36 and minutes >= 25 and (usage >= 72 or on_court >= 62):
        return "legacy_star"
    if value >= 84 and on_court >= 70 and minutes >= 28 and creator_star:
        return "franchise_anchor"
    if value >= 90 and minutes >= 28 and (creator_star or (age <= 21 and float(valuation.get("development_upside") or 0) >= 10)):
        return "franchise_anchor"
    if usage >= 78 and shot_creation >= 72 and minutes >= 28:
        return "franchise_anchor"
    if value >= 78 and on_court >= 65 and minutes >= 28 and creator_star:
        return "all_star_core"
    if on_court >= 66 and (minutes < 24 or not creator_star) and (portability >= 78 or playoff >= 70):
        return "elite_specialist"
    if on_court >= 61 and minutes >= 24:
        return "high_end_starter"
    if minutes >= 22 or on_court >= 54:
        return "starter"
    if minutes >= 12 or value >= 30:
        return "rotation"
    return "depth"


def contract_comp_pool(canonical: dict[str, Any], valuations: dict[str, dict[str, Any]] | None = None) -> list[tuple[str, float, float, float, float, float]]:
    """Read comparison inputs once for a batch of contract projections."""
    if valuations is None:
        valuations = {item["player_id"]: item for item in canonical.get("player_asset_valuations", [])}
    pool = []
    for other in canonical.get("players", []):
        other_value = valuations.get(other["id"])
        if not other_value:
            continue
        salary = current_salary(contract_for_player(canonical, other["id"]))
        if salary is None or salary < 1_000_000:
            continue
        pool.append((other["id"], float(other_value["player_value"]), float(other_value["on_court_value"]),
                     maybe_float(other.get("age")) or 27.0, float(other.get("minutes_projection") or 0), salary))
    return pool


def contract_comps(canonical: dict[str, Any], player: dict[str, Any], valuation: dict[str, Any], role_tier: str, *, prepared_pool: list[tuple[str, float, float, float, float, float]] | None = None) -> tuple[list[str], dict[str, Any]]:
    pool = prepared_pool if prepared_pool is not None else contract_comp_pool(canonical)
    player_age = maybe_float(player.get("age")) or 27.0
    player_minutes = float(player.get("minutes_projection") or 0)
    player_value = float(valuation["player_value"])
    on_court_value = float(valuation["on_court_value"])
    candidates: list[tuple[float, str, float]] = []
    for other_id, other_value, other_on_court, other_age, other_minutes, salary in pool:
        if other_id == player["id"]:
            continue
        distance = abs(other_value - player_value) * 1.1
        distance += abs(other_on_court - on_court_value) * 0.65
        distance += abs(other_age - player_age) * 0.55
        distance += abs(other_minutes - player_minutes) * 0.16
        if role_tier in {"franchise_anchor", "all_star_core", "legacy_star"} and other_on_court < 60:
            distance += 12
        candidates.append((distance, other_id, salary))
    top = nsmallest(8, candidates, key=lambda item: (item[0], item[1]))
    salaries = [salary for _, _, salary in top]
    summary = {
        "comp_count": len(salaries),
        "median_aav": round(median(salaries), 2) if salaries else 0.0,
        "low_aav": round(min(salaries), 2) if salaries else 0.0,
        "high_aav": round(max(salaries), 2) if salaries else 0.0,
    }
    return [player_id for _, player_id, _ in top], summary


def model_expected_aav(
    player: dict[str, Any],
    valuation: dict[str, Any],
    features: dict[str, float],
    contract: dict[str, Any],
    role_tier: str,
    config: dict[str, Any],
) -> float:
    value_signal = float(valuation["player_value"]) * 0.56 + float(valuation["on_court_value"]) * 0.44
    minutes = float(player.get("minutes_projection") or 0)
    if minutes < 18:
        value_signal = min(value_signal, float(valuation["on_court_value"]) * 0.72 + 24 + minutes * 0.45 + float(valuation.get("development_upside") or 0) * 0.4)
    base_m = 1.2
    base_m += max(0.0, value_signal - 32) * 0.62
    base_m += max(0.0, float(features.get("usage") or 50) - 70) * 0.17
    base_m += max(0.0, float(valuation.get("role_scarcity") or 0)) * 0.24
    base_m += max(0.0, float(valuation.get("playoff_value") or 50) - 60) * 0.1
    base_m += max(0.0, float(valuation.get("development_upside") or 0)) * 0.23
    base_m -= max(0.0, float(valuation.get("health_risk") or 0) - 4) * 0.26
    if role_tier == "franchise_anchor":
        base_m += max(0.0, float(valuation.get("player_value") or 0) - 82) * 0.85
        base_m += max(0.0, float(valuation.get("on_court_value") or 0) - 70) * 0.55
    elif role_tier == "all_star_core":
        base_m += max(0.0, float(valuation.get("player_value") or 0) - 78) * 0.45
    multiplier = {
        "franchise_anchor": 1.18,
        "all_star_core": 1.1,
        "legacy_star": 1.0,
        "elite_specialist": 0.88,
        "high_end_starter": 0.94,
        "starter": 0.86,
        "rotation": 0.74,
        "depth": 0.58,
    }[role_tier]
    expected = base_m * multiplier * 1_000_000
    current = current_salary(contract)
    age = maybe_float(player.get("age")) or 27.0
    if current is not None:
        current_weight = 0.18
        if role_tier in {"franchise_anchor", "all_star_core", "legacy_star"}:
            current_weight = 0.3
        if age >= 34:
            current_weight += 0.07
        if current < expected and age <= 25:
            current_weight *= 0.4
        expected = expected * (1 - current_weight) + current * current_weight
    if age >= 38:
        expected *= 0.86
    elif age >= 35:
        expected *= 0.93
    return max(float(config["salary"]["minimum_salary"]), expected)


def clamp_salary_to_role(aav: float, role_tier: str, config: dict[str, Any]) -> float:
    floor = float(config["salary"]["minimum_salary"])
    cap = float(config["role_tier_caps"][role_tier])
    return clamp(aav, floor, cap)


ELITE_VETERAN_ON_COURT = 68.0   # on-court value of a player still good enough to start for a contender


def still_elite_veteran(valuation: dict[str, Any], health: float, config: dict[str, Any]) -> bool:
    return (float(valuation.get("on_court_value") or 0) >= ELITE_VETERAN_ON_COURT
            and health < float(config["years"]["major_health_risk"]))


def preferred_contract_years(player: dict[str, Any], valuation: dict[str, Any], role_tier: str, config: dict[str, Any]) -> tuple[int, int]:
    age = maybe_float(player.get("age")) or 27.0
    health = float(valuation.get("health_risk") or 0)
    extension_max = int(config["years"]["extension_max_years"])
    if role_tier in {"franchise_anchor", "all_star_core"} and age <= 30 and health < 8:
        preferred = 5
    elif age <= 25:
        preferred = 4
    elif age >= 36:
        # STAR-FA-PRICES round 3: not one season for everyone 36+. A player still at a star's level and healthy gets
        # two, as real teams give them (LeBron James at 39, Kevin Durant at 37); everyone else one.
        preferred = 2 if still_elite_veteran(valuation, health, config) else 1
    elif age >= 33 or health >= float(config["years"]["major_health_risk"]):
        preferred = 2
    elif role_tier in {"elite_specialist", "high_end_starter", "starter"}:
        preferred = 3
    else:
        preferred = 2
    max_years = min(extension_max, max(preferred, 2 if age < 36 else 1))
    return preferred, max_years


def market_confidence(player: dict[str, Any], valuation: dict[str, Any], comp_summary: dict[str, Any], contract: dict[str, Any]) -> float:
    confidence = 0.38
    confidence += min(0.18, float(player.get("minutes_projection") or 0) / 36 * 0.18)
    confidence += min(0.16, int(comp_summary.get("comp_count") or 0) * 0.025)
    confidence += min(0.12, float(valuation.get("confidence") or 0) * 0.12)
    if current_salary(contract) is not None:
        confidence += 0.1
    if contract_needs_manual_review(contract):
        confidence -= 0.18
    return round(clamp(confidence, 0.18, 0.82), 3)


def asking_multiplier(player: dict[str, Any], valuation: dict[str, Any], role_tier: str) -> float:
    mult = 1.08
    if role_tier in {"franchise_anchor", "all_star_core"}:
        mult += 0.06
    if maybe_float(player.get("age")) and float(player["age"]) <= 24:
        mult += 0.04
    if float(valuation.get("health_risk") or 0) >= 10:
        mult -= 0.04
    return mult


def minimum_multiplier(player: dict[str, Any], valuation: dict[str, Any], role_tier: str) -> float:
    mult = 0.82
    if role_tier in {"franchise_anchor", "all_star_core", "legacy_star"}:
        mult = 0.88
    if maybe_float(player.get("age")) and float(player["age"]) >= 34:
        mult -= 0.05
    if float(valuation.get("health_risk") or 0) >= 10:
        mult -= 0.04
    return mult


def contract_preference_archetype(player: dict[str, Any], valuation: dict[str, Any], role_tier: str) -> str:
    age = maybe_float(player.get("age")) or 27.0
    if role_tier in {"franchise_anchor", "all_star_core"}:
        return "star_leverage_balancer"
    if role_tier == "legacy_star" or age >= 34:
        return "late_prime_winning_fit"
    if age <= 24:
        return "security_and_role_growth"
    if role_tier == "elite_specialist":
        return "winning_fit_specialist"
    if float(valuation.get("current_salary") or 0) < 5_000_000 and float(valuation.get("player_value") or 0) >= 45:
        return "first_big_contract_seeker"
    return "balanced_market_actor"


STAR_PRICE_TIERS = frozenset({"franchise_anchor", "all_star_core", "legacy_star", "high_end_starter"})


def years_of_service(player: dict[str, Any], season: str) -> int:
    """Seasons in the league before ``season`` (from the draft year; otherwise from age 20)."""
    start = int(str(season).split("-")[0])
    draft_year = maybe_float(player.get("draft_year"))
    if draft_year:
        return max(0, start - int(draft_year))
    age = maybe_float(player.get("display_age", player.get("age"))) or 27.0
    return max(0, int(age) - 20)


# ---------------------------------------------------------------------------------------------------------------------
# Bird rights (KEEP-STARS). The Bird clock is the first season of a player's current stint with his team: it starts
# when he signs with a team as a free agent or is drafted, keeps running through trades and through re-signings with
# the same team, and is what cap_rules.bird_level turns into full / Early / Non-Bird rights. Stored per player in
# save["bird_clocks"] as {team_id, since, contract_signed} whenever a contract keeps the clock (a re-signing or an
# extension); any other new contract starts it again at its signed season. Players on their opening contracts get the
# clock from their real team history (ESPN career seasons).

def _season_label(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


@lru_cache(maxsize=1)
def _outside_signings_2026() -> frozenset[str]:
    """Names of players who changed teams as free agents in summer 2026 (research file; partial, 48 contracts)."""
    from .resource_paths import game_resource_root
    path = game_resource_root() / "data/research/free_agent_contracts_2025_2026.json"
    try:
        rows = json.loads(path.read_text()).get("contracts") or []
    except (OSError, ValueError):
        return frozenset()
    return frozenset(str(r.get("player") or "").casefold() for r in rows
                     if int(r.get("summer") or 0) == 2026 and r.get("re_signed") is False)


def opening_bird_since(player: dict[str, Any], team_id: str | None) -> str:
    """First season of an opening-roster player's stint, from his real seasons before 2026-27.

    Seasons count back from 2025-26 while each season shares a team with the next one. A player whose 2025-26 team
    is not his opening team moved in summer 2026: by trade his clock carries over (real rule), as a free agent it
    starts in 2026-27. Approximations: an offseason trade before 2025-26 ends the chain, and free-agent moves are known
    only for the 48 summer-2026 contracts in the research file."""
    from .career_stats import career_record
    from .research import ESPN_TEAM_ID_TO_ABBREV
    base = int(CANONICAL_SEASON[:4])
    try:
        record = career_record(player) or {}
    except (OSError, ValueError, TypeError):
        record = {}
    teams_by_start: dict[int, set[str]] = {}
    for row in record.get("seasons") or []:
        try:
            start = int(str(row.get("season") or "").split("-")[0])
        except ValueError:
            continue
        teams = {ESPN_TEAM_ID_TO_ABBREV.get(str(t)) for t in row.get("team_ids") or []}
        teams |= set(row.get("team_abbrevs") or []) | ({row["team_abbrev"]} if row.get("team_abbrev") else set())
        teams_by_start[start] = {t for t in teams if t}
    last = teams_by_start.get(base - 1)
    if not last:
        return CANONICAL_SEASON
    abbrev = str(team_id or "").replace("team_", "").upper()
    if abbrev not in last and str(player.get("name") or "").casefold() in _outside_signings_2026():
        return CANONICAL_SEASON
    since, current = base - 1, last
    while since > base - 4:   # three earlier seasons are enough for full Bird rights
        earlier = teams_by_start.get(since - 1)
        if not earlier or not (earlier & current):
            break
        since, current = since - 1, earlier
    return _season_label(since)


def bird_clock_since(save: dict[str, Any], player: dict[str, Any], team_id: str | None) -> str:
    """First season of the player's current stint (see the section note)."""
    player_id = str(player.get("id") or "")
    override = (save.get("contract_overrides") or {}).get(player_id) or {}
    signed = str(override.get("signed_season") or "")
    clock = (save.get("bird_clocks") or {}).get(player_id) or {}
    if clock.get("since") and str(clock.get("contract_signed") or "") == signed:
        return str(clock["since"])
    if signed:
        return signed
    return opening_bird_since(player, team_id)


def keep_bird_clock(save: dict[str, Any], player: dict[str, Any], team_id: str | None, new_signed_season: str) -> None:
    """Record that a new contract (a re-signing or extension with the same team) keeps the player's Bird clock.
    Call before the new contract replaces the old one."""
    if not player.get("id") or not team_id:
        return
    since = bird_clock_since(save, player, team_id)
    save.setdefault("bird_clocks", {})[str(player["id"])] = {
        "team_id": team_id, "since": since, "contract_signed": str(new_signed_season)}


def bird_rights(save: dict[str, Any], player: dict[str, Any], team_id: str | None, expiring_season: str,
                contract: dict[str, Any] | None = None) -> dict[str, Any]:
    """The incumbent team's Bird rights for a free agent whose contract ended with ``expiring_season``.

    level ('full', 'early', 'non'), seasons with the team, his previous salary, and the first-year salary limit, years
    and raises his own team may offer over the cap (cap_rules)."""
    from .cap_rules import bird_level, bird_max_years, bird_raise, bird_salary_limit
    since = bird_clock_since(save, player, team_id)
    seasons = max(1, int(str(expiring_season)[:4]) - int(since[:4]) + 1)
    level = bird_level(seasons)
    previous = 0.0
    rows = [r for r in (contract or {}).get("seasons") or [] if r.get("salary") is not None]
    at_expiry = [r for r in rows if str(r.get("season")) == str(expiring_season)] or rows[-1:]
    if at_expiry:
        previous = float(at_expiry[-1].get("salary") or 0.0)
    next_season = _season_label(int(str(expiring_season)[:4]) + 1)
    limit = bird_salary_limit(level, previous, next_season, years_of_service(player, next_season))
    rights = {"level": level, "seasons": seasons, "since": since, "previous_salary": previous,
              "limit": limit, "max_years": bird_max_years(level), "raise": bird_raise(level)}
    if level == "full":
        # STAR-CONTRACTS: a designated veteran (8-9 years of service, a recent All-NBA, MVP or Defensive Player of the
        # Year vote, with this team since his rookie deal) may re-sign with it at 35% of the cap.
        from .cap_rules import cap_lines_for_season
        from .max_contracts import designated_share
        share, rule = designated_share(save, player, team_id, start_season=next_season, signing_season=next_season,
                                       kind="re_signing")
        if share:
            designated = cap_lines_for_season(next_season)["salary_cap"] * share
            rights.update(limit=max(limit, designated), designated_max=designated, designated_rule=rule)
    return rights


BIRD_LEVEL_WORDS = {"full": "full Bird rights", "early": "Early Bird rights", "non": "Non-Bird rights"}


def bird_rights_text(rights: dict[str, Any]) -> str:
    """One plain sentence for the re-signing room. PASS61-MONEY: says what the cap ledger does (cap_ledger.quote):
    Bird rights go past the cap and both aprons, never past a hard cap the team has triggered (it said "over the cap
    and the hard cap")."""
    seasons = int(rights.get("seasons") or 0)
    years = int(rights.get("max_years") or 4)
    raise_pct = round(float(rights.get("raise") or 0.05) * 100)
    limit = float(rights.get("limit") or 0.0) / 1_000_000
    return (f"{BIRD_LEVEL_WORDS.get(rights.get('level'), 'Bird rights')} ({seasons} season{'s' if seasons != 1 else ''} "
            f"with you): you can go over the cap and both aprons to re-sign him for up to ${limit:.1f}M a year, "
            f"{years} years, {raise_pct}% raises, unless you have triggered a hard cap. Other teams can offer at most "
            f"4 years with 5% raises.")


def market_pricing_player(player: dict[str, Any], valuation: dict[str, Any]) -> dict[str, Any]:
    """The player as the contract market sees him: an injured regular at his healthy minutes (STAR-FA-PRICES).

    A player out injured has no minutes in the coach's projection for that day (``apply_save_rotation_projection``),
    so ``contract_role_tier`` read him as a bench player: in a new 2026 save Jimmy Butler, Brandon Ingram and Dereck
    Lively were priced as rotation players, and Kon Knueppel after his April knee surgery. Trade values already read
    such a player at his usual minutes (``transactions.trade_value_role_minutes``); the contract price does the same."""
    from .transactions import trade_value_role_minutes
    minutes = trade_value_role_minutes(player, valuation)
    if minutes <= float(player.get("minutes_projection") or 0):
        return player
    return {**player, "minutes_projection": minutes}


def contract_model_quote(canonical: dict[str, Any], player: dict[str, Any], season: str,
                         config: dict[str, Any] | None = None,
                         tiers: frozenset[str] | None = None) -> dict[str, Any] | None:
    """The contract model's open-market read of him for a deal starting ``season`` (STAR-CONTRACTS): his market tier,
    his value before the maximum salary cuts it off (``uncapped``, millions: the contract-market formula of value, role
    tier, age, health and asking multiplier, grown with the salary cap from 2026-27), his maximum salary for his years
    in the league (``maximum``, millions, cap_rules.max_salary) and his valuation row. None when ``tiers`` is given
    and his market tier is not in it (then no price is worked out)."""
    from .cap_rules import growth_factor, max_salary
    from .sim import player_feature_vector
    config = config or default_contract_market_config()
    valuation = valuation_for_player(canonical, player)
    player = market_pricing_player(player, valuation)
    features = player_feature_vector(canonical, player, include_spatial=False).features   # scalar features only
    role_tier = market_price_tier(player, valuation, contract_role_tier(player, valuation, features))
    if tiers is not None and role_tier not in tiers:
        return None
    contract = contract_for_player(canonical, player["id"]) or {}
    expected = clamp_salary_to_role(model_expected_aav(player, valuation, features, contract, role_tier, config),
                                    role_tier, config)
    asking = clamp_salary_to_role(expected * asking_multiplier(player, valuation, role_tier), role_tier, config)
    return {"tier": role_tier, "uncapped": asking * growth_factor(season) / 1_000_000,
            "maximum": max_salary(season, years_of_service(player, season)) / 1_000_000,
            "valuation": valuation, "player": player, "rank": on_court_rank(canonical, player.get("id"))}


# Keeps the ranked list itself: a key of its id alone could match a newer list given the freed list's address.
_RANK_CACHE: dict[str, Any] = {"key": None, "rows": None, "ranks": {}}
RANKED_LEAGUE_SIZE = 150   # a league has about 450 valued players; a partial list (a test, a slice) ranks nobody


def on_court_rank(canonical: dict[str, Any], player_id: Any) -> int | None:
    """His place in the league by the game's on-court value (1 = best), or None without a whole league's valuations
    (``RANKED_LEAGUE_SIZE``; STAR-CONTRACTS: real teams pay by standing, max_contracts). One ranking per valuation
    list."""
    rows = canonical.get("player_asset_valuations") or []
    if len(rows) < RANKED_LEAGUE_SIZE:
        return None
    key = (id(rows), len(rows), rows[0].get("player_id"), rows[0].get("on_court_value"),
           rows[-1].get("player_id"), rows[-1].get("on_court_value"))
    if _RANK_CACHE["key"] != key or _RANK_CACHE["rows"] is not rows:
        order = sorted(rows, key=lambda row: (-float(row.get("on_court_value") or 0.0), str(row.get("player_id"))))
        _RANK_CACHE.update(key=key, rows=rows, ranks={row.get("player_id"): index + 1 for index, row in enumerate(order)})
    return _RANK_CACHE["ranks"].get(player_id)


def standing_floor_millions(quote: dict[str, Any]) -> float | None:
    """The least the league's 21st to 60th best player is paid (millions, first season): his standing's share of his
    max (max_contracts.standing_floor_share), for a player the max rules apply to; None otherwise."""
    from .max_contracts import priced_by_standing, standing_floor_share
    share = standing_floor_share(quote.get("rank"))
    if share is None or not priced_by_standing(quote["player"], quote["valuation"]):
        return None
    return share * float(quote["maximum"])


def older_award_floor_millions(quote: dict[str, Any], save: dict[str, Any] | None, season: str) -> float | None:
    """ALL-NBA-AND-MAX: the least a player past max_contracts.OLDER_AWARD_AGE who meets the award test is paid
    (millions, first season): ``OLDER_AWARD_SHARE`` of his max, what real older All-NBA players got
    (max_contracts.older_award_floor_share; past 33 only in the year right after his award season); None for anyone
    else or without a save."""
    from .max_contracts import older_award_share_in_save, past_award_age
    if save is None or not past_award_age(quote["player"]):
        return None
    share = older_award_share_in_save(save, quote["player"], quote["valuation"], int(str(season)[:4]))
    return share * float(quote["maximum"]) if share else None


def quote_star_standing(quote: dict[str, Any], save: dict[str, Any] | None, season: str) -> str | None:
    """Why the quoted player commands the max (max_contracts.max_star_standing): 'award' (a recent All-NBA, MVP or
    Defensive Player of the Year vote), 'tier' (his market tier), 'rank' (one of the league's 20 best), or None."""
    from .max_contracts import max_star_standing, priced_by_standing, recent_award_star
    if not priced_by_standing(quote["player"], quote["valuation"], quote.get("rank")):
        return None   # past 33 and not one of the league's 20 best, or a major health risk
    award = recent_award_star(save, quote["player"], int(str(season)[:4]))
    return max_star_standing(quote["tier"], quote["player"], quote["valuation"], award_star=award,
                             rank=quote.get("rank"))


def _contract_model_ask_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                                 tiers: frozenset[str], config: dict[str, Any] | None = None,
                                 save: dict[str, Any] | None = None, maximum: float | None = None) -> float | None:
    """The contract model's open-market ask (millions) when his market tier is in ``tiers``, else None: his value
    (``contract_model_quote``), never above the real maximum salary for his years in the league
    (``cap_rules.max_salary``). STAR-CONTRACTS: a star who commands the max asks for it once his value reaches 90% of
    it, and moves toward it from 80% (max_contracts.star_price); ``maximum``: a designated maximum his own team may
    pay (bird_rights), which he asks for once he reaches his ordinary max."""
    from .max_contracts import star_price
    quote = contract_model_quote(canonical, player, season, config, tiers)
    if quote is None:
        return None
    price = min(quote["uncapped"], quote["maximum"])
    standing = quote_star_standing(quote, save, season)
    if standing:
        price, _at_max = star_price(quote["uncapped"], quote["maximum"], award=standing in ("award", "rank"),
                                    designated_max=float(maximum) if maximum else None)
    else:
        price = max(price, standing_floor_millions(quote) or 0.0)   # the next tiers (ranks 21-60)
    # ALL-NBA-AND-MAX: an older All-NBA-level player who isn't a max star is paid what real ones got.
    price = max(price, older_award_floor_millions(quote, save, season) or 0.0)
    return round(price, 1)


def star_market_ask_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                             config: dict[str, Any] | None = None, save: dict[str, Any] | None = None,
                             maximum: float | None = None) -> float | None:
    """What a high-end-starter-or-better free agent asks on the market, in millions (TRADE-VOLUME-2), or None below
    that tier.

    After the opening summers (priced from precomputed market research) every free agent asked minutes x $0.48M, so
    Nikola Jokic asked $17.8M and signed for $18.9M in 2028 (Kevin Durant $15.8M, Ja Morant $17.3M). This is the
    contract model's ask (``_contract_model_ask_millions``) for the star tiers. The June re-signing pass keeps the
    players this prices (``save.annotate_star_asks``); regular starters get the same formula on the open market
    through ``starter_market_ask_millions``."""
    return _contract_model_ask_millions(canonical, player, season, STAR_PRICE_TIERS, config, save, maximum)


STARTER_PRICE_TIERS = frozenset({"starter", "elite_specialist"})


def starter_market_ask_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                                config: dict[str, Any] | None = None, save: dict[str, Any] | None = None) -> float | None:
    """What a regular starter (or a specialist under starter minutes) asks on the market, in millions, or None outside
    those tiers (STAR-FA-PRICES).

    These tiers had no price of their own and asked minutes x $0.48M, so every starter asked $10-16M whatever his
    value: Domantas Sabonis $15.6M, Jalen Green $12.9M, Jaylin Williams $9.6M; ten-season runs signed free agents rated
    60 to 70 for a flat $15M. On the 82 real veteran deals of the 2025 and 2026 summers the minutes rule left the
    $15-30M deals at 1.42 times the game's price (median); this formula, the one the star tiers use, brings that to
    1.13 (see ``docs/agents/tasks/star-fa-prices.md``). The minutes rule stays as a floor (callers)."""
    return _contract_model_ask_millions(canonical, player, season, STARTER_PRICE_TIERS, config, save)


def ordinary_price_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                            config: dict[str, Any] | None = None) -> float | None:
    """STAR-CONTRACTS: his price without the pull to the max or the rank floor (the contract model's value within his
    max, the price before those rules), for the star and starter tiers, else None.

    His own team steps down to it when its cap or payroll plan can't take his full price, and he takes it to stay: in
    a two-season run with the full prices alone, Jalen Brunson's and Ivica Zubac's teams let them go rather than pay the
    tax on the new price, no team had cap room, and they signed for $4.2M (save.ai_re_signing_allowed_at_fitting_price,
    play.own_team_step_down_bid)."""
    quote = contract_model_quote(canonical, player, season, config, STAR_PRICE_TIERS | STARTER_PRICE_TIERS)
    return None if quote is None else round(min(quote["uncapped"], quote["maximum"]), 1)


MARKET_STARTER_MINUTES = 24.0   # a specialist who starts (the high-end-starter tier's minutes)
MARKET_STAR_MINUTES = 26.0      # ... and one at all-star value who plays a star's minutes


def market_price_tier(player: dict[str, Any], valuation: dict[str, Any], role_tier: str) -> str:
    """The tier the open market prices him at (STAR-FA-PRICES).

    ``contract_role_tier`` calls a player an elite specialist when he is very good but not a high-usage creator
    (``creator_star``). On the 94-input ratings that catches two-way stars: in a new 2026 save 22 of the 60 best
    players by displayed overall, among them Tatum, Mobley, Adebayo, Holmgren, Mikal Bridges, Jalen Williams, Anunoby
    and Towns. The specialist tier has no star price, so their free-agent ask fell back to minutes x $0.48M (about
    $16M). Real teams pay such players like creators (Adebayo, Mobley, Holmgren and Williams all signed max or
    near-max deals). So a specialist who starts is priced on the creator ladder without the creator test: all-star
    value (``all_star_core``'s 78 player value, an on-court value of 70) and 26+ minutes as an all-star core player,
    otherwise as a high-end starter. Only the open-market star price uses this; the label itself (used for
    preferences, comparisons and extensions) is unchanged."""
    if role_tier != "elite_specialist":
        return role_tier
    minutes = float(player.get("minutes_projection") or 0)
    if minutes < MARKET_STARTER_MINUTES:
        return role_tier
    value = float(valuation.get("player_value") or 0)
    on_court = float(valuation.get("on_court_value") or 0)
    if value >= 78 and on_court >= 70 and minutes >= MARKET_STAR_MINUTES:
        return "all_star_core"
    return "high_end_starter"


FITTED_FREE_AGENT_TIERS = frozenset({"rotation", "depth"})

# NBA/NBPA 2023 collective bargaining agreement, Exhibit C (Year 1), and
# Article I(jj). The scale rises with the salary cap from its 2022-23 baseline.
_MINIMUM_SALARY_BASE_CAP = 123_655_000
_MINIMUM_SALARY_SCALE = (
    1_017_781, 1_637_966, 1_836_090, 1_902_133, 1_968_175, 2_133_278,
    2_298_385, 2_463_490, 2_628_597, 2_641_682, 2_905_851,
)


def free_agent_salary_bounds_millions(season: str, service: int, *, salary_cap: float | None = None) -> tuple[float, float]:
    """First-year signing limits expressed on the open market's $0.1M offer grid."""
    from .cap_rules import cap_lines_for_season, max_salary, max_salary_share

    if salary_cap is None:
        salary_cap = cap_lines_for_season(season)["salary_cap"]
        maximum = max_salary(season, service)
    else:
        # Historical research uses the official cap for each signing summer.
        maximum = salary_cap * max_salary_share(service)
    minimum = _MINIMUM_SALARY_SCALE[min(service, 10)] * salary_cap / _MINIMUM_SALARY_BASE_CAP
    return math.ceil(minimum / 100_000) / 10, math.floor(maximum / 100_000) / 10


# FA-CONTRACT-YEARS (2026-12-11): how many years a free agent wants. Real free-agent deals of the 2023-2026 summers
# (data/research/contract_structure_evidence.json; own-team re-signings and new-team deals, rookie-scale deals and
# extensions left out; 387 deals) were fitted by an ordered logit (scripts/research/fit_contract_years.py). Length,
# counted 1, 2, 3 or 4+ years, rises with his price as a share of the cap and falls with age; a deal at the minimum is
# nearly always one or two years (78% one), and a restricted free agent signs longer (his young team keeps him: real
# deals 6% / 12% / 37% / 45% when not at the minimum). Once price, age and restricted status are counted, rank, last
# season's minutes and re-signing with his own team add nothing (log-likelihood gains of 0.0 to 1.4). Fitted on
# 2023-2024, it predicts the 2025-2026 new-team deals at 32 / 35 / 19 / 15% (real 35 / 34 / 17 / 14). The weights, on
#     the minimum, ln(share of the cap / 5%) (0 at the minimum), (age - 30, if older) / 5, (26 - age, if younger) / 5,
#     restricted,
# give his score; P(years <= k) = 1 / (1 + exp(score - cut_k)). Real players at the same price and age differ: each
# player's own lean (``contract_years_lean``) picks his place in that spread, so the league's lengths follow the real
# shares. The old rule (an ask of $18M or more: 4 years, $8M or more: 3, else 2) was set when free agents asked about
# twice real prices; with asks at real prices (FA-OPENING-ASKS) it put 80% of open-market deals for players ranked
# 61-450 at two years (real: 35%) and never grew with the cap. The age limits stay: real players 35 and older almost
# never sign for three years or more (1 of 43 deals).
CONTRACT_YEARS_FIT = (-3.68, 1.00, -1.01, 0.26, 1.54)   # minimum, ln(share/5%), older, younger, restricted
CONTRACT_YEARS_CUTS = (-2.53, 0.22, 1.72)               # 1|2, 2|3, 3|4+
CONTRACT_YEARS_SHARE_BASE = 0.05
CONTRACT_YEARS_AGE_LIMITS = ((38.0, 1), (35.0, 2))     # from this age, at most this many years


def contract_years_lean(player_id: Any) -> float:
    """How strongly he leans toward a long deal, between 0 and 1 (0.5 is typical): the fixed draw that also sets the
    "security" priority of his contract preferences (``build_player_contract_preferences``, the fourth priority), so a
    player who shows more interest in security in contract talks wants more years at the same price."""
    shift = deterministic_rating_shift(str(player_id), "contract_preferences")[3]
    return (shift + 6.5) / 13.0


def wanted_contract_years(age: float, share: float, *, minimum: bool, restricted: bool = False,
                          lean: float = 0.5) -> int:
    """The years (1-4) a free agent wants at this first-season share of the cap (``CONTRACT_YEARS_FIT``)."""
    w_minimum, w_share, w_older, w_younger, w_restricted = CONTRACT_YEARS_FIT
    age = float(age)
    score = (w_minimum * float(minimum)
             + (0.0 if minimum else w_share * math.log(max(float(share), 1e-4) / CONTRACT_YEARS_SHARE_BASE))
             + w_older * max(0.0, age - 30.0) / 5.0 + w_younger * max(0.0, 26.0 - age) / 5.0
             + w_restricted * float(restricted))
    lean = clamp(float(lean), 0.01, 0.99)
    years = 1 + sum(score + math.log(lean / (1.0 - lean)) > cut for cut in CONTRACT_YEARS_CUTS)
    limit = next((most for since, most in CONTRACT_YEARS_AGE_LIMITS if age >= since), 4)
    return min(years, limit)


def market_offer_preferred_years(age: float, ask_millions: float, season: str, *, service: int,
                                 restricted: bool = False, lean: float = 0.5, salary_cap: float | None = None) -> int:
    """The years a free agent asking ``ask_millions`` for a deal starting ``season`` wants (``wanted_contract_years``):
    his ask as a share of that season's cap, at the minimum when it is his minimum salary (by years of service)."""
    from .cap_rules import cap_lines_for_season

    cap = salary_cap if salary_cap is not None else cap_lines_for_season(season)["salary_cap"]
    floor = free_agent_salary_bounds_millions(season, service, salary_cap=salary_cap)[0]
    ask = float(ask_millions)
    return wanted_contract_years(age, ask * 1_000_000 / cap, minimum=ask <= floor + 0.05, restricted=restricted,
                                 lean=lean)


def free_agent_salary_fit_features(value: float, age: float, service: int, tier: str, years: int) -> tuple[float, ...]:
    """Features in the order used by free_agent_salary_fit.json."""
    return (
        1.0, (value - 55) / 10, (age - 27) / 5, max(0.0, age - 32) / 5,
        (service - 7) / 5, years - 2.0, float(tier not in FITTED_FREE_AGENT_TIERS),
        float(tier not in FITTED_FREE_AGENT_TIERS and tier != "starter"),
    )


@lru_cache(maxsize=1)
def _free_agent_salary_fit() -> tuple[float, ...]:
    from .resource_paths import game_resource_root

    path = game_resource_root() / "data/canonical/free_agent_salary_fit.json"
    return tuple(json.loads(path.read_text())["coefficients"])


def free_agent_salary_fit_millions(
    coefficients: tuple[float, ...], value: float, age: float, service: int, tier: str, season: str,
    *, years: int | None = None, salary_cap: float | None = None,
) -> float:
    """Turn the fitted cap share into an opening ask. Infer term when the deal is still unknown."""
    from .cap_rules import cap_lines_for_season

    cap = salary_cap if salary_cap is not None else cap_lines_for_season(season)["salary_cap"]
    lower, upper = free_agent_salary_bounds_millions(season, service, salary_cap=salary_cap)

    def quote(term: int) -> float:
        features = free_agent_salary_fit_features(value, age, service, tier, term)
        log_share = sum(coef * feature for coef, feature in zip(coefficients, features, strict=True))
        return clamp(round(math.exp(log_share) * cap / 1_000_000, 1), lower, upper)

    if years is None:
        years = model_term_guess(age, quote(2), season, service=service, salary_cap=salary_cap)
    return quote(years)


def model_term_guess(age: float, two_year_millions: float, season: str, *, service: int,
                     salary_cap: float | None = None) -> int:
    """The term the contract model prices an unresearched rotation or depth player at when the deal is still unknown
    (``free_agent_salary_fit_millions``): the years the typical free agent of his age wants at his two-year price
    (``market_offer_preferred_years`` at the middle lean, not restricted: the real-deal fit, ``CONTRACT_YEARS_FIT``).

    CONTRACT-TERM-GUESS (2026-12-11, docs/agents/tasks/contract-term-guess.md): before, the old free-agent years rule
    in fixed dollars (a two-year price of $18M or more: 4 years, $8M or more: 3, else 2), which FA-CONTRACT-YEARS
    replaced for the years free agents want. This price was the open-market value of rotation and depth players
    (``open_market_price_millions``): extension prices, the market value option decisions weigh
    (``offseason_decisions.market_values``), and the cap on the June price and the opening ask (MARKET-VALUE,
    2026-12-12: now only for those in the league's top 60 or in a partial league; the rest are priced from the
    real-price fit, ``standing_market_price_millions``). Most of these players'
    two-year prices are $8-12M, where the old rule guessed three years and the fit's typical player wants two, so their
    price falls about a fifth. On the salary fit's own held-out real deals the guess misses real salaries by a mean
    $6.7M (rotation and depth players $3.0M), against $6.9M ($3.1M) for the old rule. Downstream, in three summers of
    a three-season run: 2 of 145 option decisions change, the June price or opening ask of 4 to 9 of about 700 players
    a summer, at most 1 of 106 extensions is priced this way, and no rookie-scale option. The price at the average years
    (over every lean) was measured too: it raises young players' prices and cut rookie-scale option declines, already
    below real, from 7 to 3 over two autumns."""
    return market_offer_preferred_years(age, two_year_millions, season, service=service, salary_cap=salary_cap)


def _fitted_tier_player(canonical: dict[str, Any], player: dict[str, Any]) -> tuple[dict[str, Any], float, str] | None:
    """(the player as the market sees him, his on-court value, his market tier) for a rotation or depth player, else
    None (another tier, or no on-court value)."""
    from .sim import player_feature_vector

    valuation = valuation_for_player(canonical, player)
    value = maybe_float(valuation.get("on_court_value"))
    if value is None:
        return None
    player = market_pricing_player(player, valuation)
    tier = contract_role_tier(player, valuation, player_feature_vector(canonical, player, include_spatial=False).features)
    return (player, value, tier) if tier in FITTED_FREE_AGENT_TIERS else None


def fitted_free_agent_ask_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                                   save: dict[str, Any] | None = None) -> float | None:
    """The open-market ask (millions, first season) of a rotation or depth player for a deal starting ``season``, or
    None for the other tiers.

    MARKET-VALUE (2026-12-12): outside the league's top 60, what real players of his standing, minutes and age signed
    for plus the opening margin (``standing_market_price_millions``). Before, every one of them was priced by the
    84-deal salary fit below, which reads on-court value, age and years in the league but not standing or minutes: for
    ranks 121-450 a median 1.6-2.2 times what real players like them signed for, everyone ranked 200-450 between $8M and
    $10M whatever his minutes. The top 60 (and a partial league, which ranks nobody) keep the salary fit.
    ``save``: for last season's minutes a game in the summer (``standing_market_price_millions``)."""
    found = _fitted_tier_player(canonical, player)
    if found is None:
        return None
    player, value, tier = found
    standing = _standing_market_price(canonical, player, season, save)
    if standing is not None:
        return standing
    age = maybe_float(player.get("age")) or 27.0
    service = years_of_service(player, season)
    return free_agent_salary_fit_millions(_free_agent_salary_fit(), value, age, service, tier, season)


# MARKET-VALUE (2026-12-12): real extensions of players the game ranks 61-450 (2023-2026, 51 deals: 36 veteran, 15
# rookie-scale; data/research/contract_structure_evidence.json, ranked in a fresh 2026 save) paid a median 1.68 times
# what real free agents of the same rank, last season's minutes a game and age signed for, as an average salary over
# the deal (``standing_role_share`` is a first season's share; their first seasons: 1.58, veteran 1.60, rookie-scale
# 1.46; real free-agent deals of these players 1.24 first season, 1.30 average). A team pays to keep a player it
# believes in before he reaches the market. A rotation or depth player's extension is priced there
# (``extension_price``), as the average salary of a flat deal like other non-star extensions.
# CONTRACT-GAPS (2026-12-12): the extra shrinks as the price grows. On the same 51 deals the ratio falls with the real
# free-agent price (elasticity -0.20, two standard errors from zero; the same sign with any one summer left out): deals
# where real free agents like him got under 6% of the cap paid a median 2.05 times that (21 deals: Naz Reid, Daniel
# Gafford, Payton Pritchard), 6-9% 1.80 (10), 9-13% 1.39 (13), 13% and up 1.39 and 1.25 (7: Lauri Markkanen, Mikal
# Bridges, Josh Hart). One ratio for all (1.68) priced the busiest players ranked 61-120 at 1.3 times what real teams
# paid them (real 1.29 for the ten who played 28+ minutes a game), the ratio below brings that to 1.19 and leaves the
# other cells within 3-6% (``extension_standing_ratio``; median 1.68 at a 7% free-agent price, as before).
EXTENSION_STANDING_RATIO = 1.68
EXTENSION_RATIO_SHARE = 0.07               # the free-agent price (share of the cap) the ratio is 1.68 at
EXTENSION_RATIO_ELASTICITY = -0.20         # ... and how it moves with that price
EXTENSION_RATIO_SHARES = (0.02, 0.22)      # the real deals' range of free-agent prices: no extrapolation past it


def extension_standing_ratio(share: float) -> float:
    """CONTRACT-GAPS: what real extensions of players outside the top 60 paid (average salary) as a multiple of what
    real free agents of the same rank, minutes and age signed for, when those free agents got ``share`` of the cap:
    about 2.2 for a bench player's price (2%), 1.68 at 7%, 1.34 for a busy starter's (22%)."""
    low, high = EXTENSION_RATIO_SHARES
    return EXTENSION_STANDING_RATIO * (clamp(float(share), low, high) / EXTENSION_RATIO_SHARE) ** EXTENSION_RATIO_ELASTICITY


def standing_market_price_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                                   save: dict[str, Any] | None = None, *, margin: float | None = None) -> float | None:
    """MARKET-VALUE: a rotation or depth player's open-market price for a deal starting ``season`` (millions, first
    season) when he is outside the league's top 60: what real players of his standing (his rank by on-court value),
    minutes and age signed for (``standing_role_share``, the June price) times ``margin`` (default
    ``OPENING_ASK_MARGIN``: his opening ask in the free-agency room), within his minimum and maximum salary. Minutes:
    last season's minutes a game in the summer, else his projected minutes at full health (``last_season_minutes``).
    None for the other tiers, the top 60 or without a whole league's valuations. (The award rules that keep an
    All-NBA-level player on star prices apply to the star and starter tiers; an older one's floor still applies to his
    extension, ``extension_price``.)"""
    found = _fitted_tier_player(canonical, player)
    return None if found is None else _standing_market_price(canonical, found[0], season, save, margin)


def extension_standing_price_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                                      save: dict[str, Any] | None = None) -> float | None:
    """CONTRACT-GAPS (2026-12-12): the extension price (millions, the average salary of a flat deal starting ``season``)
    of any player outside the league's top 60 who is not at All-NBA level, whatever his contract tier: what real
    extensions of his standing, minutes and age paid (``extension_standing_ratio`` times what real free agents like him
    signed for: about 2 for a bench player, 1.68 at the median, 1.3-1.4 for a busy starter). None for the top 60, an
    All-NBA-level player (the award test keeps him on star prices) or without a whole league's valuations.

    MARKET-VALUE priced only the rotation and depth tiers this way. A player projected for 18 or more minutes is a
    "starter" to the contract model, which values players ranked 121-450 at 1.75-2.44 times what real players of their
    rank, minutes and age sign for, so his extension was quoted from that (Beckham Black, ranked 376th, $30.7M against
    about $6M for real players like him). The 51 real extensions behind the ratio were picked by rank (61-450), not by
    tier, and option decisions and the free-agency room already price every tier outside the top 60 by standing."""
    prices = _extension_standing_prices(canonical, player, season, save)
    return None if prices is None else prices[0]


def _extension_standing_prices(canonical: dict[str, Any], player: dict[str, Any], season: str,
                               save: dict[str, Any] | None) -> tuple[float, float] | None:
    """(his extension price, his free-agent opening ask) for ``extension_standing_price_millions``, or None."""
    from .max_contracts import STANDING_FLOOR_RANKS, recent_award_star
    if save is not None and recent_award_star(save, player, int(str(season)[:4])):
        return None
    rank = on_court_rank(canonical, player.get("id"))
    if rank is None or rank <= STANDING_FLOOR_RANKS[1]:
        return None
    player = market_pricing_player(player, valuation_for_player(canonical, player))   # an injured one: his healthy role
    share = standing_role_share(rank, last_season_minutes(save, player), maybe_float(player.get("age")) or 27.0)
    extension = _standing_market_price(canonical, player, season, save, extension_standing_ratio(share))
    free_agent = _standing_market_price(canonical, player, season, save)
    return None if extension is None or free_agent is None else (extension, free_agent)


def _standing_market_price(canonical: dict[str, Any], player: dict[str, Any], season: str,
                           save: dict[str, Any] | None, margin: float | None = None) -> float | None:
    from .cap_rules import cap_lines_for_season
    from .max_contracts import STANDING_FLOOR_RANKS
    rank = on_court_rank(canonical, player.get("id"))
    if rank is None or rank <= STANDING_FLOOR_RANKS[1]:
        return None
    age = maybe_float(player.get("age")) or 27.0
    share = standing_role_share(rank, last_season_minutes(save, player), age)
    margin = OPENING_ASK_MARGIN if margin is None else float(margin)
    lower, upper = free_agent_salary_bounds_millions(season, years_of_service(player, season))
    return round(clamp(share * margin * cap_lines_for_season(season)["salary_cap"] / 1_000_000, lower, upper), 1)


def valuation_for_player(canonical: dict[str, Any], player: dict[str, Any]) -> dict[str, Any]:
    return next(
        (item for item in canonical.get("player_asset_valuations", []) if item.get("player_id") == player.get("id")),
        fallback_player_valuation(player),
    )


def fallback_player_valuation(player: dict[str, Any]) -> dict[str, Any]:
    minutes = float(player.get("minutes_projection") or 0.0)
    if minutes > 80:
        minutes = minutes / 82.0
    age = maybe_float(player.get("age")) or 24.0
    value = clamp(18.0 + minutes * 1.35 + max(0.0, 25.0 - age) * 0.8, 5, 62)
    return {
        "id": stable_id("fallback_asset_valuation", player.get("id")),
        "player_id": player.get("id"),
        "team_id": player.get("team_id"),
        "player_value": round(value, 2),
        "contract_surplus": 0.0,
        "contract_drag": 0.0,
        "age_curve": round(clamp(62 - max(0.0, age - 27) * 2.2 + max(0.0, 24 - age) * 2.0, 25, 82), 2),
        "health_risk": 4.0,
        "role_scarcity": 38.0,
        "portability": 42.0,
        "playoff_value": round(max(20.0, value - 4.0), 2),
        "development_upside": round(clamp(max(0.0, 27.0 - age) * 4.0, 0, 48), 2),
        "current_salary": None,
        "confidence": 0.22,
        "source_ids": ["src_contract_market_config_v1"],
        "notes": "Fallback save-state valuation for generated rookies/replacement players without canonical asset valuation.",
    }


def deterministic_rating_shift(*parts: str) -> list[int]:
    text = "|".join(parts)
    seed = sum(ord(char) for char in text)
    return [((seed + idx * 17) % 13) - 6 for idx in range(8)]


def salary_seasons_remaining(contract: dict[str, Any]) -> int:
    active_season = contract_active_season(contract)
    return sum(1 for season in contract.get("seasons", []) if str(season.get("season", "")) >= active_season and season.get("salary") is not None)


# ---------------------------------------------------------------------------------------------------------------------
# Extension eligibility (CONTRACT-TERMS part 1), from the 2023 CBA as summarised in docs/agents/tasks/fa-realism-research.md
# and the Hoops Rumors veteran-extension glossary (https://www.hoopsrumors.com/2024/12/hoops-rumors-glossary-veteran-contract-extension-4.html):
# - Rookie scale: a first-round pick can extend only in the summer before the fourth and last year of his rookie deal
#   (July 6 to the day before opening night), for up to five new seasons, first year up to his max.
# - Veteran: a contract that covers only one or two seasons can't be extended. A three- or four-season deal can be
#   extended from the second anniversary of its signing, a five- or six-season deal from the third. The extension may
#   reach five seasons including the current one; its first year is at most 140% of the greater of his last salary
#   and the league's estimated average salary (and his max); raises up to 8% of the first year.
# - Timing: from July 6 (the end of the July moratorium); a player with more than one season left must sign by the day
#   before opening night; one in the last season of his deal can extend all season (the game's contract season
#   switches on June 17, so through June 16; the real league year ends June 30).
# The old game rule "the last two seasons of the contract" was a stand-in for the anniversary rule; it is kept only
# when the signing date of a real contract is not on record (contract_history), where it is the rule for a four-season
# deal, the most common veteran length.
EXTENSION_ELIGIBLE_MAX_REMAINING_SEASONS = 2       # fallback only (see above)
EXTENSION_MAX_TOTAL_SEASONS = 5                    # veteran: including the current season
ROOKIE_EXTENSION_MAX_NEW_SEASONS = 5
EXTENSION_FIRST_YEAR_SHARE = 1.40                  # 140% of the greater of last salary and the average salary
EXTENSION_MAX_RAISE = 0.08
EXTENSION_OPENS_MONTH_DAY = "07-06"
ROOKIE_SCALE_SEASONS = 4

EXTENSION_REASONS = {
    "eligible_rookie_scale": "Rookie-scale extension: first-round picks can extend in the summer before the last year of their rookie deal, until the day before opening night.",
    "eligible_extension_window": "Veteran extension: {anniversary} of his {length}-season deal (signed {signed}) has passed.",
    "not_in_extension_window_unknown": "His deal has run at least {length} seasons and when it was signed isn't on record, so the game uses the rule for a four-season deal: he can extend only in its last two seasons.",
    "eligible_history_unknown": "When his deal was signed isn't on record (it has run at least {min_years} seasons), so the game uses the rule for a four-season deal: he can extend in its last two seasons.",
    "rookie_scale_not_final_year": "First-round picks can extend only in the summer before the last year of their rookie deal ({final}).",
    "rookie_option_declined": "His team declined his rookie-scale option, so he becomes a free agent when this deal ends and can't extend it.",
    "original_contract_shorter_than_three_years": "A contract of one or two seasons can't be extended; he can re-sign when it ends.",
    "not_in_extension_window": "A {length}-season deal can be extended from {anniversary} of its signing ({signed}): from {opens}.",
    "term_full": "His deal already runs {remaining} seasons from this one; an extension may reach at most five including this season.",
    "no_salary_seasons_remaining": "His contract has no seasons left to extend.",
    "manual_review_required": "His current contract is not fully known, so the game cannot extend it.",
    "not_extension_eligible": "He is not eligible for an extension.",
}


def _first_round_pick(player: dict[str, Any] | None) -> bool:
    player = player or {}
    if player.get("draft_round") not in (None, ""):
        return int(maybe_float(player.get("draft_round")) or 0) == 1
    pick = int(maybe_float(player.get("overall_pick") or player.get("draft_pick") or player.get("draft_position")) or 0)
    return 1 <= pick <= 30


def _season_number(label: Any) -> int | None:
    text = str(label or "")[:4]
    return int(text) if len(text) == 4 and text.isnumeric() else None


def _paid_seasons(contract: dict[str, Any]) -> list[str]:
    return sorted(str(r.get("season")) for r in contract.get("seasons", [])
                  if r.get("salary") is not None and _season_number(r.get("season")) is not None
                  and r.get("option_type") != "qualifying_offer")


def is_rookie_scale_contract(contract: dict[str, Any] | None, player: dict[str, Any] | None) -> bool:
    """A first-round pick's rookie-scale deal: from the real draft (contract_history) or the game's own draft (a
    first-round pick's four-season deal signed in his draft season)."""
    contract = contract or {}
    history = contract.get("contract_history") or {}
    if history.get("kind") == "rookie_scale":
        return True
    if history:
        return False
    if not _first_round_pick(player):
        return False
    draft_year = int(maybe_float((player or {}).get("draft_year")) or 0)
    signed = str(contract.get("signed_season") or "")
    paid = _paid_seasons(contract)
    return (bool(draft_year) and signed[:4] == str(draft_year)
            and int(contract.get("original_contract_years") or 0) == ROOKIE_SCALE_SEASONS
            and bool(paid) and int(paid[-1][:4]) <= draft_year + ROOKIE_SCALE_SEASONS - 1)


def _anniversary_words(years_needed: int) -> str:
    return "the third anniversary" if years_needed >= 3 else "the second anniversary"


def extension_contract_window(contract: dict[str, Any] | None, player: dict[str, Any] | None = None) -> dict[str, Any]:
    """Whether this contract can be extended this contract season, and on what terms (see the section notes).

    Keys: eligible, eligibility_status, eligibility_text (plain words), extension_kind ('rookie_scale' or 'veteran'),
    years_remaining (including this season), max_new_years, original_contract_years, signed_season,
    history_known (whether the signing season is on record), manual_review_required."""
    contract = contract or {}
    remaining = salary_seasons_remaining(contract)
    manual = contract_needs_manual_review(contract)
    original_years = contract.get("original_contract_years")
    active = contract_active_season(contract)
    current = int(active[:4])
    paid = _paid_seasons(contract)
    last = int(paid[-1][:4]) if paid else current - 1
    history = contract.get("contract_history") or {}
    signed = str(contract.get("signed_season") or "")
    result: dict[str, Any] = {
        "eligible": False, "years_remaining": remaining, "original_contract_years": original_years,
        "signed_season": signed or None, "history_known": True, "manual_review_required": manual,
        "extension_kind": "veteran", "max_new_years": 0,
    }

    def done(status: str, **words: Any) -> dict[str, Any]:
        result["eligibility_status"] = status
        result["eligible"] = status.startswith("eligible")
        try:
            result["eligibility_text"] = EXTENSION_REASONS[status].format(**words)
        except (KeyError, IndexError):
            result["eligibility_text"] = EXTENSION_REASONS.get(status, "")
        if not result["eligible"]:
            result["max_new_years"] = 0
        return result

    if manual:
        return done("manual_review_required")
    if remaining < 1:
        return done("no_salary_seasons_remaining")
    if is_rookie_scale_contract(contract, player):
        result["extension_kind"] = "rookie_scale"
        draft_year = int(maybe_float((player or {}).get("draft_year")) or history.get("draft_year")
                         or _season_number(signed) or current)
        final = draft_year + ROOKIE_SCALE_SEASONS - 1
        if history.get("option_declined") or last < final:
            return done("rookie_option_declined")
        if current != final:
            return done("rookie_scale_not_final_year", final=season_label_from_start_year(final))
        result["max_new_years"] = ROOKIE_EXTENSION_MAX_NEW_SEASONS
        return done("eligible_rookie_scale")
    result["max_new_years"] = max(0, EXTENSION_MAX_TOTAL_SEASONS - remaining)
    # The signing season: exact, or a range when the evidence only bounds it (contract_history).
    earliest = _season_number(history.get("signed_season_earliest") or signed)
    latest = _season_number(history.get("signed_season_latest") or signed)
    if earliest is None or latest is None:
        # No history at all (e.g. an unlabelled scaffold contract): the game's long-standing last-two-seasons rule.
        result["history_known"] = False
        if int(original_years or 0) and int(original_years or 0) < 3:
            return done("original_contract_shorter_than_three_years")
        if remaining > EXTENSION_ELIGIBLE_MAX_REMAINING_SEASONS:
            done("not_in_extension_window_unknown", length=remaining)
            result["eligibility_status"] = "not_in_extension_window"
            return result
        return done("eligible_history_unknown", min_years=max(remaining, int(original_years or remaining)))
    outcomes = []
    for signed_start in range(earliest, latest + 1):
        length = last - signed_start + 1
        needed = 3 if length >= 5 else 2
        outcomes.append((length >= 3 and current - signed_start >= needed, signed_start, length, needed))
    if len(outcomes) > 1:
        result["history_known"] = False
    if all(ok for ok, *_ in outcomes):
        if result["max_new_years"] <= 0:
            return done("term_full", remaining=remaining)
        _ok, signed_start, length, needed = outcomes[-1]
        return done("eligible_extension_window", anniversary=_anniversary_words(needed),
                    length=length, signed=season_label_from_start_year(signed_start))
    if not any(ok for ok, *_ in outcomes):
        _ok, signed_start, length, needed = outcomes[-1]
        if length < 3:
            return done("original_contract_shorter_than_three_years")
        return done("not_in_extension_window", length=length, anniversary=_anniversary_words(needed),
                    signed=season_label_from_start_year(signed_start),
                    opens=f"the {season_label_from_start_year(signed_start + needed)} season")
    # The evidence allows both answers: the signing date isn't on record.
    if remaining > EXTENSION_ELIGIBLE_MAX_REMAINING_SEASONS:
        _ok, signed_start, length, needed = outcomes[-1]
        done("not_in_extension_window_unknown", length=length)
        result["eligibility_status"] = "not_in_extension_window"
        return result
    if result["max_new_years"] <= 0:
        return done("term_full", remaining=remaining)
    return done("eligible_history_unknown",
                min_years=int(history.get("original_contract_years_min") or (last - latest + 1)))


def _last_contract_salary(contract: dict[str, Any] | None) -> float:
    rows = [r for r in (contract or {}).get("seasons", []) if r.get("salary") is not None
            and _season_number(r.get("season")) is not None]
    return float(sorted(rows, key=lambda r: str(r.get("season")))[-1].get("salary") or 0.0) if rows else 0.0


def extension_max_salary(contract: dict[str, Any] | None, player: dict[str, Any] | None, start_season: str,
                         share: float | None = None) -> float:
    """His maximum salary (dollars) for an extension starting ``start_season``: his share of the cap by years of
    service, or ``share`` when a designated maximum applies (max_contracts.designated_share), or 105% of his last
    salary if that is higher (cap_rules.max_salary)."""
    from .cap_rules import cap_lines_for_season, max_salary
    last_salary = _last_contract_salary(contract)
    ceiling = max_salary(start_season, years_of_service(player or {}, start_season), last_salary)
    if share:
        ceiling = max(ceiling, cap_lines_for_season(start_season)["salary_cap"] * float(share))
    return ceiling


def extension_first_year_limit(contract: dict[str, Any] | None, player: dict[str, Any] | None, start_season: str,
                               kind: str = "veteran", share: float | None = None) -> float:
    """The most an extension's first season may pay (CBA): his max (``extension_max_salary``; ``share``: a designated
    maximum), and for a veteran also 140% of the greater of his last salary and the league's estimated average
    salary. A designated veteran extension (the 35% supermax) has no 140% limit: real supermax extensions rose far more
    (Jokic 2022, Brown 2023, Tatum 2024: over 40% above their last salaries)."""
    from .cap_rules import AVERAGE_SALARY_CAP_SHARE, cap_lines_for_season
    ceiling = extension_max_salary(contract, player, start_season, share)
    if kind == "rookie_scale" or share:
        return ceiling
    average = cap_lines_for_season(start_season)["salary_cap"] * AVERAGE_SALARY_CAP_SHARE
    return min(ceiling, EXTENSION_FIRST_YEAR_SHARE * max(_last_contract_salary(contract), average))


def extension_first_year_rule(contract: dict[str, Any] | None, player: dict[str, Any] | None, start_season: str,
                              kind: str = "veteran", share: float | None = None) -> str:
    """Which limit sets ``extension_first_year_limit``, in plain words (contract talks name it on the page)."""
    from .cap_rules import AVERAGE_SALARY_CAP_SHARE, cap_lines_for_season
    if share:
        return "his designated maximum salary"
    if kind == "rookie_scale":
        return "his maximum salary"
    average = cap_lines_for_season(start_season)["salary_cap"] * AVERAGE_SALARY_CAP_SHARE
    last = _last_contract_salary(contract)
    if EXTENSION_FIRST_YEAR_SHARE * max(last, average) >= extension_max_salary(contract, player, start_season, share):
        return "his maximum salary"
    share_text = f"{round(EXTENSION_FIRST_YEAR_SHARE * 100)}%"
    return (f"{share_text} of the league's average salary" if average >= last
            else f"{share_text} of his current salary")


def extension_designated_share(save: dict[str, Any] | None, player: dict[str, Any], team_id: str | None,
                               start_season: str, kind: str, signing_season: str | None = None) -> tuple[float | None, str]:
    """STAR-CONTRACTS: the designated maximum his extension may start at with ``team_id`` (the 30% rookie max or the
    35% supermax, max_contracts.designated_share), or (None, "") when none applies or there is no save to read awards
    from. ``signing_season`` defaults to the season before ``start_season``."""
    if save is None:
        return None, ""
    from .max_contracts import designated_share
    signing = signing_season or _season_label(int(str(start_season)[:4]) - 1)
    return designated_share(save, player, team_id or player.get("team_id"), start_season=start_season,
                            signing_season=signing, kind="rookie_scale" if kind == "rookie_scale" else "veteran")


# STAR-FA-PRICES (user decision 2026-11-29): an extension is priced from what he could expect on next summer's open
# market, less a small discount for signing early; he waits for free agency only when the most the extension rules let
# his team pay is clearly below that market value. One rule for AI teams (save.process_ai_extensions), contract talks
# and the old extension builder (app_actions.extension_offer_terms). It replaced a no-pay-cut bar (95% of current pay
# under 31, 80% from 31) and a 1.45x correction for the contract model's low asks.
EXTENSION_EARLY_DISCOUNT = 0.05   # a year of security and no injury risk before free agency (see the task file)
EXTENSION_WAIT_SHARE = 0.90       # he waits when the team's best legal price is under 90% of his market value


def open_market_price_millions(canonical: dict[str, Any], player: dict[str, Any], season: str,
                               save: dict[str, Any] | None = None) -> float:
    """His asking price on the open market for ``season`` (millions): the free-agency ask rules of
    play.with_star_market_ask for a player without researched prices: the contract model's price for star and starter
    tiers when it is above the minutes rule, else the fitted price for rotation and depth players (MARKET-VALUE: outside
    the top 60, the real-price fit for his standing, minutes and age plus the opening margin, as the free-agency room
    opens him), else minutes x $0.48M."""
    from .transactions import display_minutes_projection
    minutes = display_minutes_projection(player)
    floor = round(max(1.8, minutes * 0.48), 1)
    try:
        model = star_market_ask_millions(canonical, player, season, save=save)
        if model is None:
            model = starter_market_ask_millions(canonical, player, season, save=save)
        if model is not None:
            return model if model > minutes * 0.48 else floor
        fitted = fitted_free_agent_ask_millions(canonical, player, season, save)
    except (KeyError, ValueError, TypeError):   # missing inputs: the same fallback the market uses
        return floor
    return fitted if fitted is not None else floor


# JUNE-RESIGN-PRICES (2026-12-11): what an AI team pays its own free agent in June when he is outside the league's top
# 60 players. Before, the price was the higher of a minutes rule in fixed dollars ($2.2M + $0.52M a projected minute +
# a scoring bonus, up to $32M) and his opening asking price, so any 28-33 minute player got $19-23M whatever his
# standing (Sabonis, ranked 304th, $20.0M; Ingram, 178th, $21.6M). Against real players of the same rank, minutes and
# age, players ranked 121-200 were paid 1.4 times as much and those past 200 twice as much; ranks 61-120 were about
# right (docs/agents/tasks/june-resign-prices.md).
# The price is now what real players of his standing, role and age signed for: a fit on the 182 real free-agent deals
# of the 2025 and 2026 summers by players past the 40 best (own-team re-signings and new-team deals, minimum deals at
# the minimum, rookie-scale deals left out; data/research/contract_structure_evidence.json), each real player ranked
# by the game's own on-court value in a fresh 2026 save, with last season's minutes a game and his age. The log of the
# first season's share of the cap is
#     -2.61 - 0.44 ln(rank/100) + 0.927 m - 0.148 (age - 31, if older)/5 - 0.309 ln(rank/100) m,   m = (minutes - 25)/10
# (scripts/research/fit_re_signing_price.py). Minutes are worth more the better the player: real teams pay a 30-minute
# player ranked 100th about 12% of the cap, one ranked 250th about 7%. Fitted on the 2025 summer it misses the 2026
# deals by a median 3%; own-team re-signings came out about 5% dearer than new-team deals, too little to keep.
RE_SIGNING_PRICE_FIT = (-2.61, -0.44, 0.927, -0.148, -0.309)
RE_SIGNING_PRICE_MAX_MINUTES = 36.0   # the most minutes a game among the real deals: no extrapolation past them


def standing_role_share(rank: int, minutes: float, age: float) -> float:
    """The first-season share of the cap real players of this rank (the game's on-court value), minutes and age signed
    for (``RE_SIGNING_PRICE_FIT``)."""
    intercept, log_rank, per_minutes, per_age, cross = RE_SIGNING_PRICE_FIT
    lr = math.log(max(1, int(rank)) / 100.0)
    m = (min(max(0.0, float(minutes)), RE_SIGNING_PRICE_MAX_MINUTES) - 25.0) / 10.0
    return math.exp(intercept + log_rank * lr + per_minutes * m + per_age * max(0.0, float(age) - 31.0) / 5.0
                    + cross * lr * m)


def re_signing_role_price_millions(canonical: dict[str, Any], player: dict[str, Any], season: str, rank: int | None,
                                   save: dict[str, Any] | None = None, *, minutes: float | None = None,
                                   margin: float = 1.0) -> float | None:
    """JUNE-RESIGN-PRICES: his June re-signing price (millions, first season) when he is outside the league's top 60
    (``max_contracts.STANDING_FLOOR_RANKS``), else None (the star rules price him). What real players of his standing,
    minutes and age signed for (``standing_role_share``), never more than his own open-market asking price
    (``open_market_price_millions``: a player doesn't take more from his team than he asks for) or his max. That ask
    is the same fit plus the opening margin for a rotation or depth player (MARKET-VALUE), so it limits only the star
    and starter tiers' price (before, the 84-deal salary fit sat under the real price for some rotation players and
    pulled it down: Mouhamed Gueye $12.1M to $9.7M, real players like him $12.4M). An All-NBA-level player (the award
    test) keeps the star rules at any rank. The caller sets the minimum.
    ``minutes``: the minutes a game to price him at (default: his projected minutes; the June pass passes last
    season's minutes a game, ``last_season_minutes``). ``margin``: a multiple of the real price, before the ask and max
    limits (FA-OPENING-ASKS: the free-agency room's opening ask, ``OPENING_ASK_MARGIN``)."""
    from .cap_rules import cap_lines_for_season, max_salary
    from .max_contracts import STANDING_FLOOR_RANKS, recent_award_star
    if rank is None or rank <= STANDING_FLOOR_RANKS[1]:
        return None
    if save is not None and recent_award_star(save, player, int(str(season)[:4])):
        return None
    from .transactions import display_minutes_projection
    age = maybe_float(player.get("age")) or 27.0
    minutes = display_minutes_projection(player) if minutes is None else float(minutes)
    price = standing_role_share(rank, minutes, age) * float(margin) * cap_lines_for_season(season)["salary_cap"]
    price = min(price / 1_000_000, open_market_price_millions(canonical, player, season, save),
                max_salary(season, years_of_service(player, season)) / 1_000_000)
    return round(price, 1)


# JULY-RFA-PRICES (2026-12-11): the June price, for the two summer deals the June pass doesn't make.
# - A July re-signing: his team bids for its own free agent after he reached the market (play.py, the free-agency
#   bids and the market's last call). It bid his asking price like any other team, but only his team can go over the cap
#   with his Bird rights, so it usually won: players ranked 61-450 re-signed in July for 1.2 to 2.5 times what real
#   players of their rank, minutes and age got (Mouhamed Gueye, ranked 92nd, 16 minutes a game, $13.6M; Nic Claxton,
#   342nd, $16.5M). Real own-team re-signings cost what new-team deals cost once rank and minutes are counted (the fit's
#   own-team deals miss it by a median 1%), so his team now bids no more than the fit's price.
# - A restricted free agent: his price (the qualifying offer's market figure, offseason_decisions) came from the 2026
#   research file in every summer, or from the star tiers' ask (Tristen Newton, ranked 303rd, $18.5M).
# Both are priced in the summer after the player has left his roster (or is about to), so his rank is among every valued
# player and his minutes are last season's minutes a game, the fit's own measure (``last_season_minutes``): a free
# agent's projected minutes are the role he had when he left the roster (0 for Moses Moody, injured at the end of a
# 28.5-minute season).
RE_SIGNING_MINUTES_MIN_GAMES = 10   # with fewer games last season, his projected minutes stand in
SUMMER_STATS_PHASES = frozenset({"playoffs", "play_in", "re_signing", "draft", "free_agency", "offseason",
                                 "training_camp"})   # the save's season totals are the season just played


def last_season_minutes(save: dict[str, Any] | None, player: dict[str, Any]) -> float:
    """JULY-RFA-PRICES: his minutes a game in the season just played (the save's season totals, in the summer), when he
    played at least ``RE_SIGNING_MINUTES_MIN_GAMES`` games; else his projected minutes."""
    from .transactions import display_minutes_projection
    phase = str(((save or {}).get("state") or {}).get("phase") or "")
    if phase and phase not in SUMMER_STATS_PHASES:
        return display_minutes_projection(player)
    totals = ((save or {}).get("player_season_stats") or {}).get(player.get("id")) or {}
    games = int(totals.get("games") or 0)
    if games >= RE_SIGNING_MINUTES_MIN_GAMES:
        return round(float(totals.get("minutes") or 0.0) / games, 1)
    return display_minutes_projection(player)


def summer_role_price_millions(priced: dict[str, Any], save: dict[str, Any] | None, player: dict[str, Any],
                               season: str, *, margin: float = 1.0) -> float | None:
    """JULY-RFA-PRICES: the June price (``re_signing_role_price_millions``) of a free agent outside the league's top 60
    for a deal starting ``season``, at his rank among every valued player (``on_court_rank``) and last season's minutes
    a game (``last_season_minutes``), never under his minimum; None for the top 60, an All-NBA-level player, or without a
    whole league's valuations. ``priced``: the league with its valuations (transactions.with_transaction_context).
    ``margin``: as in ``re_signing_role_price_millions`` (``OPENING_ASK_MARGIN`` for the opening ask)."""
    from .cap_ledger import minimum_salary
    rank = on_court_rank(priced, player.get("id"))
    if rank is None:
        return None
    try:
        price = re_signing_role_price_millions(priced, player, season, rank, save,
                                               minutes=last_season_minutes(save, player), margin=margin)
    except (KeyError, ValueError, TypeError):
        return None
    if price is None:
        return None
    floor = math.ceil(minimum_salary(season, years_of_service(player, season)) / 100_000) / 10
    return max(price, floor)


# FA-OPENING-ASKS (2026-12-11): the free-agency room's opening ask for a player outside the league's top 60 is the June
# price (what real players of his standing, last season's minutes a game and age signed for, ``summer_role_price_
# millions``) times this margin, never above his contract-model ask or his max, never under his minimum
# (play.with_standing_ask). Before, the ask was the 2026 research file's figure (reused unchanged in every later summer)
# or the contract model's ask: for players ranked 61-450 a median 1.8 to 2.3 times what real players like them signed
# for. Deals still ended near real prices, because few teams could pay the asks, but the user negotiated against them.
# No public record gives real opening asks, so the margin follows the market's own rules: a free agent never signs for
# less than 90% of his current ask (play.USER_OFFER_MIN_SHARE_OF_ASK), so at 1.10 the least he takes is the real price
# (0.9 x 1.10 = 0.99); computer teams bid 0.9 to about 1.2 times the ask, so a wanted player signs a little above the
# real price, and an unwanted one's ask falls 10% a day to the real price by the second day. The contract model's own
# asking margin is 8% (``asking_multiplier``).
OPENING_ASK_MARGIN = 1.10


def extension_price(canonical: dict[str, Any], player: dict[str, Any], contract: dict[str, Any] | None,
                    start_season: str, kind: str = "veteran", *, save: dict[str, Any] | None = None,
                    team_id: str | None = None, signing_season: str | None = None) -> dict[str, Any]:
    """His extension price for a deal starting ``start_season`` (millions).

    ``market_millions``: his open-market price next summer; ``price_millions``: that less the early-signing discount,
    and never above the first-year limit; ``waits_for_free_agency``: the limit is under 90% of his market value.
    ``reference``: the deal shape the price is a first-season salary of. For most players a flat deal (a deal with
    raises starts lower and is worth the same).

    STAR-CONTRACTS: a star who commands the max (max_contracts.max_star) is priced like a free agent, as the first
    season of a deal with full raises, from his value before the max cuts it off, and pulled to his max once that value
    nears it (max_contracts.pulled_price): ``max_deal`` marks a deal at his max (the designated 30% rookie max or 35%
    supermax when he qualifies, ``max_rule``). Before, every price was a flat deal's salary, so a star at his max got a
    first season 12-14% under it once raises were added, and the early-signing discount took 5% more. The league's
    21st to 60th best players are priced the same way, never under what real players of their standing got
    (``standing_floor_millions``). MARKET-VALUE: a rotation or depth player outside the top 60 is priced at what real
    extensions of his standing, minutes and age paid (``EXTENSION_STANDING_RATIO``); CONTRACT-GAPS: so is any other
    player outside the top 60 below All-NBA level (``extension_standing_price_millions``), whatever his tier."""
    from .cap_rules import cap_lines_for_season
    from .max_contracts import star_price
    kind = kind or "veteran"
    share, rule = extension_designated_share(save, player, team_id, start_season, kind, signing_season)
    limit = extension_first_year_limit(contract, player, start_season, kind, share) / 1_000_000
    reference, max_deal, value = "flat", False, None
    try:
        role_prices = _extension_standing_prices(canonical, player, start_season, save)
    except (KeyError, ValueError, TypeError):
        role_prices = None
    role_price, free_agent_ask = role_prices or (None, None)
    quote = None
    if role_price is None:
        market = open_market_price_millions(canonical, player, start_season, save)
        price = market * (1.0 - EXTENSION_EARLY_DISCOUNT)
        try:
            quote = contract_model_quote(canonical, player, start_season)
        except (KeyError, ValueError, TypeError):
            quote = None
    else:
        # MARKET-VALUE: a rotation or depth player outside the top 60 extends for what real extensions of his standing,
        # minutes and age paid (``extension_standing_ratio``, an average salary: a deal with raises starts lower, about
        # what real extensions started at). His market value next summer is the free-agent price (the fit plus the
        # opening margin), below that; the value his team weighs it against is the price before the early discount.
        # CONTRACT-GAPS: the same for every tier outside the top 60 (a "starter" there was quoted from the contract
        # model's starter price, about twice real; the star rules below never reach him: the award test already
        # left All-NBA-level players out, and the max and rank floors start inside the top 60).
        price = role_price
        market = role_price / (1.0 - EXTENSION_EARLY_DISCOUNT)
    standing = quote_star_standing(quote, save, start_season) if quote is not None else None
    floor = (standing_floor_millions(quote) if quote is not None and not standing
             and quote["tier"] in STAR_PRICE_TIERS | STARTER_PRICE_TIERS else None)
    # ALL-NBA-AND-MAX: an older All-NBA-level player who isn't a max star: at least what real ones got (their deals'
    # first seasons, extensions among them, so no early discount either).
    older = older_award_floor_millions(quote, save, start_season) if quote is not None else None
    if older and not standing:
        floor = max(floor or 0.0, older)
    if floor:
        # The next tiers (ranks 21-60): priced like his free-agent ask, the first season of a deal with raises, at least
        # what real players of his standing got (that floor is real extensions' first seasons: no early discount).
        value = max(float(quote["uncapped"]), floor)
        reference, price = "rising", max(floor, market * (1.0 - EXTENSION_EARLY_DISCOUNT))
        market = max(market, floor)
    if standing:
        value = float(quote["uncapped"])
        designated = cap_lines_for_season(start_season)["salary_cap"] * share / 1_000_000 if share else None
        first, max_deal = star_price(value, float(quote["maximum"]), award=standing in ("award", "rank"),
                                     discount=EXTENSION_EARLY_DISCOUNT, designated_max=designated,
                                     true_max=extension_max_salary(contract, player, start_season, share) / 1_000_000)
        first = max(first, older or 0.0)   # a star by his market tier alone, past 31, valued under the floor
        reference, price = "rising", first
        max_deal = bool(max_deal and (limit <= 0 or limit >= first - 0.05))
        rule = rule if max_deal and designated and first >= designated - 0.05 else ""
        market = max(market, min(value, float(quote["maximum"])))
    if limit > 0:
        price = min(price, limit)
    # He waits for free agency when his team's best legal offer is clearly under what free agency would pay him. For
    # a player priced by standing that is his free-agent opening ask, not his extension value (CONTRACT-GAPS: real
    # extensions pay well above the free-agent price, so against that value 19 of the 28 players ranked 61-120 who
    # played 28+ minutes a game in a 2028 league would wait, against 9 with the contract model's price; against his
    # free-agent ask 10 do).
    wait_market = market if free_agent_ask is None else free_agent_ask
    return {"market_millions": round(market, 2), "price_millions": round(max(price, 1.8), 2),
            "limit_millions": round(limit, 2) if limit > 0 else None,
            "waits_for_free_agency": bool(limit > 0 and limit < wait_market * EXTENSION_WAIT_SHARE),
            "reference": reference, "max_deal": bool(max_deal), "max_rule": rule if max_deal else "",
            "star_standing": standing,
            "designated_share": share, "value_millions": round(value, 2) if value is not None else None}


def extension_deadline_for(contract: dict[str, Any] | None, player: dict[str, Any] | None, season_start_year: int,
                           save: dict[str, Any] | None = None) -> str:
    """The last day he can sign an extension this contract season (see the section notes): the day before opening
    night for a rookie-scale deal or a deal with more than one season left; else June 16, the day before the game's
    contract-season switch."""
    from .offseason_calendar import roster_deadline
    window = extension_contract_window(contract, player)
    if window.get("extension_kind") == "rookie_scale" or int(window.get("years_remaining") or 0) > 1:
        return roster_deadline(int(season_start_year), save).isoformat()
    return f"{int(season_start_year) + 1}-06-16"


def extension_window_open_on(day: str) -> bool:
    """Extensions can be signed from July 6 (after the moratorium) until the June 17 contract-season switch."""
    month_day = str(day)[5:10]
    return not ("06-17" <= month_day < EXTENSION_OPENS_MONTH_DAY)


def contract_needs_manual_review(contract: dict[str, Any] | None) -> bool:
    if not contract:
        return True
    if contract.get("status") in {"manual_research_pending", "research_pending"}:
        return True
    return current_salary(contract) is None


def option_status_in_remaining_window(contract: dict[str, Any]) -> str | None:
    start_year = int(contract_active_season(contract).split("-")[0])
    remaining_window = {
        f"{year}-{str(year + 1)[-2:]}"
        for year in range(start_year, start_year + 3)
    }
    for season in contract.get("seasons", []):
        if season.get("season") in remaining_window and season.get("option_type"):
            return str(season.get("option_type"))
    return None


def extension_priority_score(
    canonical: dict[str, Any],
    player: dict[str, Any],
    valuation: dict[str, Any],
    profile: PlayerContractMarketProfile,
    eligible: bool,
    manual: bool,
) -> tuple[float, list[str]]:
    state = next(
        (item for item in canonical["team_strategic_states"] if item["team_id"] == player.get("team_id")),
        {"phase": "free_agent", "salary_posture": "unrostered", "pressure": 50, "contention_ceiling": 50},
    )
    age = maybe_float(player.get("age")) or 27.0
    score = 0.0 if eligible else -20.0
    reasons: list[str] = []
    score += float(valuation.get("player_value") or 0) * 0.5
    score += max(0.0, float(valuation.get("contract_surplus") or 0)) * 0.35
    if age <= 25 and float(valuation.get("development_upside") or 0) >= 5:
        score += 15
        reasons.append("young_upside_retention")
    if state["phase"] in {"contending", "contending_with_future_upside"} and float(valuation.get("playoff_value") or 0) >= 62:
        score += 12
        reasons.append("playoff_fit_retention")
    if state["phase"] in {"rebuilding", "developing"} and age >= 31 and profile.expected_aav >= 18_000_000:
        score -= 18
        reasons.append("older_than_team_timeline")
    if profile.role_tier in {"franchise_anchor", "all_star_core"}:
        score += 18
        reasons.append("core_player")
    if profile.role_tier == "elite_specialist":
        score += 8
        reasons.append("portable_specialist")
    if manual:
        reasons.append("manual_contract_review_required")
    if not player.get("team_id"):
        reasons.append("not_on_current_team")
    if not eligible and not manual:
        reasons.append("not_near_extension_window")
    if not reasons:
        reasons.append("standard_retention_review")
    return score, sorted(dict.fromkeys(reasons))


def extension_priority_label(score: float, manual: bool, eligible: bool) -> str:
    if manual:
        return "manual_review"
    if not eligible:
        return "not_current_priority"
    if score >= 70:
        return "core_priority"
    if score >= 48:
        return "value_dependent"
    return "low_priority"


def free_agency_type_for_contract(player: dict[str, Any], contract: dict[str, Any]) -> str:
    if contract_needs_manual_review(contract):
        return "manual_review_projected_free_agent"
    active_season = contract_active_season(contract)
    salary_seasons = [season for season in contract.get("seasons", []) if season.get("salary") is not None and str(season.get("season", "")) >= active_season]
    if not salary_seasons:
        return "manual_review_projected_free_agent"
    last = max(salary_seasons, key=lambda item: str(item.get("season")))
    option = last.get("option_type")
    if last.get("season") == active_season:
        if (maybe_float(player.get("age")) or 27) <= 25:
            return "restricted_or_young_expiring_proxy"
        return "unrestricted_expiring"
    next_season = f"{int(active_season.split('-')[0]) + 1}-{str(int(active_season.split('-')[0]) + 2)[-2:]}"
    if last.get("season") == next_season and option == "player_option":
        return "player_option_watch"
    if last.get("season") == next_season and option == "team_option":
        return "team_option_watch"
    return "not_projected_2026_free_agent"


def likely_suitors_for_player(canonical: dict[str, Any], player: dict[str, Any], profile: PlayerContractMarketProfile, limit: int = 6) -> list[dict[str, Any]]:
    valuation = valuation_for_player(canonical, player)
    scored = []
    for team in canonical["teams"]:
        fit = signing_fit_score(canonical, team["id"], player, valuation)
        if team["id"] == player["team_id"]:
            fit += 7
        if profile.role_tier in {"franchise_anchor", "all_star_core"}:
            fit += float(next(item for item in canonical["front_office_profiles"] if item["team_id"] == team["id"]).get("star_chasing") or 55) * 0.05
        scored.append((fit, team))
    return [team for _, team in sorted(scored, key=lambda item: (item[0], item[1]["abbrev"]), reverse=True)[:limit]]


def signing_fit_score(canonical: dict[str, Any], team_id: str, player: dict[str, Any], valuation: dict[str, Any]) -> float:
    state = next(item for item in canonical["team_strategic_states"] if item["team_id"] == team_id)
    front = next(item for item in canonical["front_office_profiles"] if item["team_id"] == team_id)
    # TEAM-FIT: canonical lets the fit read the team's listed skill needs; court fit is added just below at its own cap.
    fit = team_fit_for_player(player, valuation, state, canonical, include_spatial=False) * 4.0
    fit += spatial_fit_delta(canonical, team_id, player, cap=2.0) * 4.0
    age = maybe_float(player.get("age")) or 27.0
    position_bucket = player_position_bucket(player)
    if f"{position_bucket}_depth" in state.get("needs", []):
        fit += 8
    if state["phase"] in {"rebuilding", "developing"} and age <= 25:
        fit += 12
    if state["phase"] in {"rebuilding", "developing"} and age >= 31:
        fit -= 4 if state.get('window_phase') == 'entering' else 16
    if state["phase"] in {"contending", "contending_with_future_upside"} and float(valuation.get("playoff_value") or 0) >= 62:
        fit += 10
    if state["salary_posture"].startswith("expensive"):
        fit -= 5 + max(0.0, float(front.get("financial_discipline") or 55) - 55) * 0.07
    if state["salary_posture"].startswith("flexible"):
        fit += 4
    return clamp(50 + fit, 1, 99)


def priority_rank(priority: str) -> int:
    return {"core_priority": 4, "value_dependent": 3, "manual_review": 2, "low_priority": 1, "not_current_priority": 0}.get(priority, 0)


def extension_player_ask(canonical: dict[str, Any], player: dict[str, Any], team: dict[str, Any], config: dict[str, Any]) -> dict[str, Any]:
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    preference = next(item for item in canonical["player_contract_preferences"] if item["player_id"] == player["id"])
    loyalty_discount = max(0.0, float(preference["priorities"].get("loyalty", 50)) - 60) * 0.001
    asking = profile["asking_aav"] * (1 - loyalty_discount)
    return {
        "annual_salary": round(asking, 2),
        "aav_millions": round(asking / 1_000_000, 2),
        "preferred_years": min(int(profile["preferred_years"]), int(config["years"]["extension_max_years"])),
        "minimum_annual_salary": profile["minimum_aav"],
        "role_tier": profile["role_tier"],
        "notes": "Current-team extension ask with a small loyalty discount when inferred loyalty is high.",
    }


def free_agent_player_ask(canonical: dict[str, Any], player: dict[str, Any], config: dict[str, Any]) -> dict[str, Any]:
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    return {
        "annual_salary": profile["asking_aav"],
        "aav_millions": round(profile["asking_aav"] / 1_000_000, 2),
        "preferred_years": min(int(profile["preferred_years"]), int(config["years"]["external_max_years"])),
        "minimum_annual_salary": profile["minimum_aav"],
        "role_tier": profile["role_tier"],
        "notes": "Open-market ask from contract market profile. Competition can move accepted offers above or below this ask.",
    }


def team_walkaway_offer(canonical: dict[str, Any], player: dict[str, Any], team: dict[str, Any], negotiation_type: str, seed: int, config: dict[str, Any]) -> dict[str, Any]:
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    valuation = valuation_for_player(canonical, player)
    front = next(item for item in canonical["front_office_profiles"] if item["team_id"] == team["id"])
    state = next(item for item in canonical["team_strategic_states"] if item["team_id"] == team["id"])
    fit = signing_fit_score(canonical, team["id"], player, valuation)
    rng = random.Random(f"{seed}:{team['id']}:{player['id']}:{negotiation_type}:walkaway")
    competence = float(front.get("competence") or 55)
    pressure = float(state.get("pressure") or front.get("owner_pressure") or 55)
    noise_window = (100 - competence) * 0.0018 + max(0.0, pressure - 65) * 0.0012
    multiplier = 0.96
    multiplier += (fit - 55) * 0.0028
    multiplier += (float(front.get("aggressiveness") or 55) - 55) * 0.0016
    multiplier += (float(front.get("star_chasing") or 55) - 55) * 0.0013 if profile["role_tier"] in {"franchise_anchor", "all_star_core", "legacy_star"} else 0
    multiplier -= (float(front.get("financial_discipline") or 55) - 55) * 0.0014
    multiplier += rng.uniform(-noise_window, noise_window)
    if negotiation_type == "extension":
        multiplier += 0.04
    if state["phase"] in {"rebuilding", "developing"} and (maybe_float(player.get("age")) or 27) >= 31:
        # A rebuild pays little for a player 31+; a team entering its window (labelled "developing") only a little
        # less, as signing_fit_score already treats it (STAR-FA-PRICES round 3: Golden State, entering its window
        # with Curry, would pay Jimmy Butler only 0.72 of his market value under the full rebuild cut).
        entering = state["phase"] == "developing" and state.get("window_phase") in {None, "entering"}
        multiplier -= 0.04 if entering else 0.18
    if state["phase"] in {"contending", "contending_with_future_upside"} and float(valuation.get("playoff_value") or 50) >= 65:
        multiplier += 0.06
    max_overpay = float(config["negotiation"]["max_bad_gm_overpay_multiplier"])
    multiplier = clamp(multiplier, 0.72, max_overpay)
    max_salary = profile["asking_aav"] * multiplier
    max_salary = clamp_salary_to_role(max_salary, profile["role_tier"], config)
    initial_ratio = float(config["negotiation"]["initial_offer_floor"]) + max(0.0, fit - 55) * 0.0015 + (float(front.get("aggressiveness") or 55) - 55) * 0.001
    initial_salary = max(profile["minimum_aav"] * 0.98, min(max_salary, max_salary * clamp(initial_ratio, 0.74, 0.95)))
    max_years = min(int(profile["max_years"]), int(config["years"]["extension_max_years"] if negotiation_type == "extension" else config["years"]["external_max_years"]))
    return {
        "max_annual_salary": round(max_salary, 2),
        "max_aav_millions": round(max_salary / 1_000_000, 2),
        "initial_annual_salary": round(initial_salary, 2),
        "initial_aav_millions": round(initial_salary / 1_000_000, 2),
        "max_years": max_years,
        "fit_score": round(fit, 2),
        "personality_multiplier": round(multiplier, 4),
        "notes": f"{team['abbrev']} walk-away blends fit, phase, pressure, financial discipline, and bounded competence noise.",
    }


def generate_team_offer(
    canonical: dict[str, Any],
    player: dict[str, Any],
    team: dict[str, Any],
    offer_type: str,
    seed: int,
    round_no: int,
    config: dict[str, Any],
    negotiation_id: str | None = None,
) -> ContractOffer:
    walkaway = team_walkaway_offer(canonical, player, team, offer_type, seed, config)
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    years = min(int(walkaway["max_years"]), int(profile["preferred_years"]))
    return contract_offer(
        negotiation_id or stable_id("contract_negotiation", offer_type, team["id"], player["id"], seed),
        team["id"],
        player["id"],
        offer_type,
        round_no,
        years,
        walkaway["initial_annual_salary"],
        role_promise_for_team(canonical, team["id"], player),
        "market_bid",
        walkaway["notes"],
    )


def contract_offer(
    negotiation_id: str,
    team_id: str,
    player_id: str,
    offer_type: str,
    round_no: int,
    years: int,
    annual_salary: float,
    role_promise: str,
    status: str,
    notes: str,
) -> ContractOffer:
    return ContractOffer(
        id=stable_id("contract_offer", negotiation_id, team_id, player_id, round_no, round(annual_salary)),
        negotiation_id=negotiation_id,
        team_id=team_id,
        player_id=player_id,
        offer_type=offer_type,
        round=round_no,
        years=max(1, int(years)),
        annual_salary=round(annual_salary, 2),
        total_value=round(annual_salary * max(1, int(years)), 2),
        option_type=None,
        guarantee_level="fully_guaranteed",
        role_promise=role_promise,
        status=status,
        notes=notes,
    )


def contract_offer_notes(canonical: dict[str, Any], team_id: str, player: dict[str, Any], offer_salary: float, walkaway: dict[str, Any]) -> str:
    team = team_by_id(canonical, team_id)
    return f"{team['abbrev']} offer at ${offer_salary / 1_000_000:.2f}M AAV vs ${walkaway['max_aav_millions']:.2f}M walk-away."


def role_promise_for_team(canonical: dict[str, Any], team_id: str, player: dict[str, Any]) -> str:
    valuation = valuation_for_player(canonical, player)
    fit = signing_fit_score(canonical, team_id, player, valuation)
    minutes = float(player.get("minutes_projection") or 0)
    if fit >= 72 and minutes >= 28:
        return "featured_core_role"
    if fit >= 65 and minutes >= 20:
        return "closing_rotation_role"
    if fit >= 55:
        return "regular_rotation_role"
    return "depth_or_competition_role"


def contract_legality(canonical: dict[str, Any], player: dict[str, Any], team: dict[str, Any], offer: ContractOffer, offer_type: str, config: dict[str, Any]) -> dict[str, Any]:
    issues: list[str] = []
    manual: list[str] = []
    salary_min = float(config["salary"]["minimum_salary"])
    max_years = int(config["years"]["extension_max_years"] if offer_type == "extension" else config["years"]["external_max_years"])
    if offer.years < 1 or offer.years > max_years:
        issues.append(f"Offer years {offer.years} exceed practical v1 maximum {max_years}.")
    if offer.annual_salary < salary_min:
        issues.append("Offer is below practical minimum salary.")
    if offer_type == "extension" and player["team_id"] != team["id"]:
        issues.append("Extension offer is not from player's current team.")
    contract = contract_for_player(canonical, player["id"]) or {}
    if contract_needs_manual_review(contract):
        manual.append("Current contract status or salary requires manual review before execution.")
    if offer_type == "extension":
        candidate = next((item for item in canonical.get("extension_candidates", []) if item["player_id"] == player["id"]), None)
        if candidate and not candidate.get("eligible"):
            manual.append(f"Extension eligibility is {candidate.get('eligibility_status')}.")
        start_label = extension_start_season_from_date(str((canonical.get("meta") or {}).get("current_date") or CANONICAL_START_DATE))
    else:
        start_label = str((canonical.get("meta") or {}).get("active_season") or CANONICAL_SEASON)
    start_year = season_start_year_for_contract(start_label)
    retirement_start = projected_retirement_start_year(player, start_year)
    if retirement_start is not None and retirement_start <= start_year + int(offer.years) - 1:
        issues.append(
            f"{player.get('name', 'Player')} is projected to retire before this {offer.years}-year deal would finish."
        )
    if offer_type != "extension" and not any(item["player_id"] == player["id"] for item in canonical.get("free_agent_candidates", [])):
        manual.append("Player is not in the projected v1 free-agent pool.")
    roster_count = sum(1 for p in canonical["players"] if p["team_id"] == team["id"])
    if offer_type != "extension" and team["id"] != player["team_id"] and roster_count >= 21:
        manual.append("Offseason roster count is at/above practical v1 limit before corresponding cuts.")
    posture = salary_posture(canonical, team["id"])
    # An uncertain teammate salary should not veto an otherwise-known
    # extension; the save layer checks every proposed extension year against
    # the hard cap before applying it. External signings still require the
    # broader team salary picture to be complete.
    if offer_type != "extension" and "unresolved_contracts" in posture["posture"]:
        manual.append("Team salary posture includes unresolved contract rows.")
    if issues:
        status = "illegal"
    elif manual:
        status = "manual_review_required"
    else:
        status = "legal"
    return {"status": status, "issues": issues, "manual_review": manual, "salary_posture": posture}


def season_start_year_for_contract(season: str) -> int:
    try:
        return int(str(season).split("-")[0])
    except (TypeError, ValueError):
        return 2025


def team_offer_score(canonical: dict[str, Any], player: dict[str, Any], team: dict[str, Any], offer: ContractOffer, offer_type: str, seed: int, config: dict[str, Any]) -> float:
    valuation = valuation_for_player(canonical, player)
    front = next(item for item in canonical["front_office_profiles"] if item["team_id"] == team["id"])
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    fit = signing_fit_score(canonical, team["id"], player, valuation)
    over_market_m = max(0.0, (offer.annual_salary - profile["expected_aav"]) / 1_000_000)
    age = maybe_float(player.get("age")) or 27.0
    years_risk = max(0, offer.years - 2) * max(0.0, age - 32) * 1.2
    score = float(valuation.get("player_value") or 0) * 0.48 + fit * 0.42
    score -= over_market_m * (1.25 + max(0.0, float(front.get("financial_discipline") or 55) - 55) * 0.018)
    score -= years_risk
    if offer_type == "extension" and team["id"] == player["team_id"]:
        score += 4
    score += personality_contract_adjustment(canonical, team["id"], player["id"], seed, "team_score")
    return clamp(score, 1, 99)


def player_offer_score(canonical: dict[str, Any], player: dict[str, Any], team: dict[str, Any], offer: ContractOffer, seed: int, config: dict[str, Any]) -> tuple[float, list[str]]:
    profile = next(item for item in canonical["player_contract_market_profiles"] if item["player_id"] == player["id"])
    preference = next(item for item in canonical["player_contract_preferences"] if item["player_id"] == player["id"])
    valuation = valuation_for_player(canonical, player)
    state = next(item for item in canonical["team_strategic_states"] if item["team_id"] == team["id"])
    priorities = preference["priorities"]
    money_score = clamp((offer.annual_salary / max(1.0, profile["asking_aav"])) * 82, 1, 99)
    if offer.annual_salary >= profile["asking_aav"]:
        money_score = clamp(86 + min(12, (offer.annual_salary - profile["asking_aav"]) / 1_000_000), 1, 99)
    security_score = clamp((offer.years / max(1, int(profile["preferred_years"]))) * 78, 1, 99)
    if offer.years >= int(profile["preferred_years"]):
        security_score = min(99, security_score + 12)
    role_score = role_promise_score(offer.role_promise)
    winning_score = clamp(float(state.get("contention_ceiling") or 50), 1, 99)
    loyalty_score = 82 if team["id"] == player["team_id"] else 42
    market_score = team_market_desirability(team)
    fit_score = signing_fit_score(canonical, team["id"], player, valuation)
    components = {
        "money": money_score,
        "role": role_score,
        "winning": winning_score,
        "security": security_score,
        "loyalty": loyalty_score,
        "market": market_score,
        "patience": 100 - float(priorities.get("patience", 54)) * 0.35,
        "fit": fit_score,
    }
    total_weight = sum(float(priorities[key]) for key in components)
    score = sum(components[key] * float(priorities[key]) for key in components) / total_weight
    score += personality_contract_adjustment(canonical, team["id"], player["id"], seed, "player_score") * 0.35
    reasons = player_offer_reasons(components, offer, profile, team)
    return clamp(score, 1, 99), reasons


def signing_decision_from_scores(legality: dict[str, Any], team_score: float, player_score: float, reasons: list[str], config: dict[str, Any]) -> dict[str, Any]:
    if legality["status"] == "illegal":
        return {"accepted": False, "decision": "illegal_reject", "reasons": legality["issues"], "notes": "Contract cannot be executed under v1 practical legality."}
    if legality["status"] == "manual_review_required":
        return {"accepted": False, "decision": "manual_review_required", "reasons": legality["manual_review"], "notes": "Contract needs manual review before execution."}
    team_ok = team_score >= float(config["negotiation"]["team_acceptance_threshold"])
    player_ok = player_score >= float(config["negotiation"]["player_acceptance_threshold"])
    if team_ok and player_ok:
        return {"accepted": True, "decision": "accept", "reasons": reasons, "notes": "Both team and player clear v1 acceptance thresholds."}
    decision = "team_walk_away" if not team_ok else "player_reject"
    return {"accepted": False, "decision": decision, "reasons": reasons, "notes": f"Team score {team_score:.2f}, player score {player_score:.2f}; no agreement."}


def free_agency_decision(
    canonical: dict[str, Any],
    player: dict[str, Any],
    chosen: dict[str, Any],
    offers: list[dict[str, Any]],
    seed: int,
    config: dict[str, Any],
    negotiation_id: str,
) -> SigningDecision:
    offer = chosen["offer"]
    legality = chosen["legality"]
    decision = signing_decision_from_scores(legality, chosen["team_score"], chosen["player_score"], chosen["reasons"], config)
    return SigningDecision(
        id=stable_id("signing_decision", negotiation_id, offer["team_id"], player["id"]),
        negotiation_id=negotiation_id,
        player_id=player["id"],
        team_id=offer["team_id"],
        accepted=decision["accepted"],
        decision=decision["decision"],
        accepted_offer=offer if decision["accepted"] else None,
        player_score=round(float(chosen["player_score"]), 3),
        team_score=round(float(chosen["team_score"]), 3),
        competing_offers=[item["offer"] for item in offers],
        reasons=decision["reasons"],
        source_ids=["src_contract_market_config_v1"],
        notes=decision["notes"],
    )


def personality_contract_adjustment(canonical: dict[str, Any], team_id: str, player_id: str, seed: int, channel: str) -> float:
    front = next(item for item in canonical["front_office_profiles"] if item["team_id"] == team_id)
    rng = random.Random(f"{seed}:{team_id}:{player_id}:{channel}:contract_personality")
    competence = float(front.get("competence") or 55)
    pressure = float(front.get("owner_pressure") or 55)
    window = (100 - competence) * 0.045 + max(0.0, pressure - 65) * 0.035
    noise = rng.uniform(-window, window)
    aggression = (float(front.get("aggressiveness") or 55) - 55) * 0.025
    discipline = (float(front.get("financial_discipline") or 55) - 55) * -0.02
    return clamp(noise + aggression + discipline, -7, 7)


def player_offer_reasons(components: dict[str, float], offer: ContractOffer, profile: dict[str, Any], team: dict[str, Any]) -> list[str]:
    reasons: list[str] = []
    if offer.annual_salary >= profile["asking_aav"]:
        reasons.append("meets_or_exceeds_asking_aav")
    elif offer.annual_salary < profile["minimum_aav"]:
        reasons.append("below_player_minimum")
    if components["winning"] >= 65:
        reasons.append("strong_winning_context")
    if components["role"] >= 70:
        reasons.append("clear_role_promise")
    if components["loyalty"] >= 75:
        reasons.append("current_team_continuity")
    if components["fit"] >= 68:
        reasons.append("strong_team_fit")
    if components["market"] >= 70:
        reasons.append("desirable_market")
    if not reasons:
        reasons.append(f"{team['abbrev']}_offer_balances_money_role_and_fit")
    return sorted(dict.fromkeys(reasons))


def role_promise_score(role_promise: str) -> float:
    return {
        "featured_core_role": 88,
        "closing_rotation_role": 76,
        "regular_rotation_role": 62,
        "depth_or_competition_role": 42,
    }.get(role_promise, 55)


def team_market_desirability(team: dict[str, Any]) -> float:
    large = {"LAL", "LAC", "NYK", "BKN", "GSW", "MIA", "CHI", "BOS", "PHI", "DAL"}
    medium = {"ATL", "HOU", "PHX", "TOR", "WAS", "DEN"}
    if team["abbrev"] in large:
        return 74
    if team["abbrev"] in medium:
        return 62
    return 52 + (sum(ord(char) for char in team["abbrev"]) % 9) - 4


def normalize_aav(value: float) -> float:
    value = float(value)
    if value < 1_000_000:
        return value * 1_000_000
    return value


def accepted_offer_from_negotiation(negotiation: dict[str, Any]) -> dict[str, Any] | None:
    for offer in negotiation.get("offers", []):
        if offer.get("status") in {"accepted", "agreement"}:
            return offer
    return None
