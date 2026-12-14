"""Offers to the human team that start from front-office targets (OFFERS-TARGET-SEARCH, 2026-12-02).

Report: docs/agents/tasks/offers-target-search.md.

The AI-to-AI market starts from what each front office is looking for (trade_targets.py). The search for offers to
the human team was the last brute-force part: every listed player, a dozen packages for every interested team, the
full acceptance check on each (about 5,500 full checks in a January for some 40 offers, the same few repeated, none
with a reason). Here the same target design finds the human team's offers, from two directions:

- **A team wants one of your players.** Each AI front office's targets (trade_targets.team_trade_targets) are matched
  against the human team's roster, under the rules that say who a team would plausibly move (a reason to sell where
  the target needs one, young pieces kept, no cold calls for a contender's star).
- **A team has a player you need.** The human team's stated wants (trade_wants) come first, then the needs its roster
  shows (the same team_trade_targets every AI team gets), matched against players AI teams would move.

A pairing is pursued only when the buyer values the player about as much as the seller's asking price; packages are
built toward that price, priced quickly from both sides, and the few best go to the unchanged acceptance check
(transactions.evaluate_trade_decision, then ai_trade_candidate_accepted). The human team's side is priced by the same
model as before, so an offer is still one the model thinks fair to both sides; the human decides.

Each offer carries its reason in plain words (``trade_reasons``; the incoming-offer card prints it as "Why:").
Nothing here writes the league or the market ledger.
"""
from __future__ import annotations

import random
from collections import Counter
from typing import Any

from . import trade_targets as tt
from . import trade_value_scale as tvs

OFFERS_PER_PARTNER = 1   # one call a day from the same front office
WANT_RANK = 0            # the human team's stated wants are pursued with every team's first target
CALL_REST_DAYS = 7       # a front office that just called about a player does not call about him again for a week
THREE_TEAM_MISSES_KEPT = 8   # narrowly refused deals kept for a third team to complete (THREE-TEAM-USER)
THREE_TEAM_CHECKS = 4        # full three-team checks a day
THREE_TEAM_NEAR_CHECKS = 3   # closest quick-screen misses given the full two-team check, for a third team to complete


def _seller_allows(canonical: dict[str, Any], target: dict[str, Any], row: dict[str, Any], reasons: list[str],
                   held: dict[str, str]) -> bool:
    """Would this team plausibly move him for this kind of target (the AI-to-AI market's own rules)."""
    filters = target["filters"]
    if filters.get("seller_reason_required") and not reasons:
        return False
    stance = tt.team_stance(tt._state(canonical, row["team_id"]))
    stances = filters.get("seller_stances")
    if stances and stance not in stances:
        return False
    if ((tt.young_piece_kept(row, stance) or tt.recent_lottery_pick(canonical, row["player"]))
            and not tt.exposing_reasons(reasons)):
        return False
    if held.get(row["id"]) == row["team_id"] and not (stance == "rebuild" and row["age"] >= tt.FLIP_AGE):
        return False
    return True


def _cold_call_refused(canonical: dict[str, Any], buyer_id: str, row: dict[str, Any], reasons: list[str]) -> bool:
    """An unsolicited offer for a contending human team's star: only a buyer that is high on him and urgent calls
    (trade_market.SearchMarket.filter_pairings applies the same screen between AI teams). The same holds for a
    franchise-level player on any human team (one a computer team would not discuss: transactions.untouchable_standing
    or a trade_stars cornerstone):
    other teams want him and may try something big, but rarely (TRADE-USER-FREEDOM, user 2026-12-05)."""
    from .trade_market import STAR_ON_COURT, STAR_VALUE
    if reasons:
        return False
    from .trade_stars import is_cornerstone
    if not (tt._tx().untouchable_standing(canonical, row["player"]) or is_cornerstone(canonical, row["player"])):
        if tt.team_stance(tt._state(canonical, row["team_id"])) != "contend":
            return False
        if row["on_court"] < STAR_ON_COURT and row["value"] < STAR_VALUE:
            return False
    from .front_office import office, player_opinion, urgency_level
    buyer_row = office(canonical, buyer_id)
    opinion = player_opinion(canonical, buyer_id, row["id"])
    return not (buyer_row and opinion and opinion["points"] > 0 and urgency_level(buyer_row) >= 0.25)


def _priced(canonical: dict[str, Any], buyer_id: str, target: dict[str, Any], rank: int, row: dict[str, Any],
            reasons: list[str], score: float, excluded: set[str], config: dict[str, Any],
            direction: str) -> dict[str, Any] | None:
    """The pairing, if the two prices can meet (trade_targets.target_pairings' zone test)."""
    tx = tt._tx()
    if tx.effectively_untouchable(canonical, row["player"]):
        return None
    ask = tt.asking_price(canonical, row["team_id"], row["id"], config)
    value = tt.buyer_value(canonical, buyer_id, row["id"], config)
    zone = value - ask["ask"]
    # TRADE-VALUE-SCALE: margins in points grow by how much the star premium raised the deal's dearest player (trade_value_scale).
    scale = float(row.get("scale") or 1.0)
    if zone < (-tt.ZONE_TOLERANCE - 40.0) * scale:
        return None
    zone += tt.trade_surplus(canonical, buyer_id, row["team_id"], row["id"], excluded, config)
    if zone < -tt.ZONE_TOLERANCE * scale:
        return None
    return {"buyer_id": buyer_id, "target": target, "rank": rank, "row": row, "reasons": reasons, "ask": ask,
            "buyer_value": value, "zone": zone, "buyer_minutes": tt.buyer_minutes(canonical, buyer_id, row),
            "priority": score + min(zone, 10.0) * 0.5, "direction": direction}


def stated_want_targets(canonical: dict[str, Any], user_id: str) -> list[dict[str, Any]]:
    """The human team's own published wants (player profiles and roster upgrades) as targets."""
    from .trade_wants import wants_for_team
    stance = tt.team_stance(tt._state(canonical, user_id))
    targets = []
    for want in wants_for_team(canonical, user_id):
        if want.get("kind") not in {"player", "upgrade"}:
            continue   # a picks want shapes what comes back in a sale (the evaluation's wants term), not who to buy
        targets.append({"id": f"{user_id}:want:{want['id']}", "team_id": user_id, "stance": stance,
                        "key": "stated_want", "label": "a player matching a want it listed",
                        "reason": "it listed this kind of player as a want", "filters": {}, "want": want})
    return targets


def _target_score(canonical: dict[str, Any], target: dict[str, Any], row: dict[str, Any]) -> float | None:
    want = target.get("want")
    if want is None:
        return tt.target_match(target, row)
    if row["health"] >= 30.0:
        return None
    from .trade_wants import match_want
    match = match_want(canonical, target["team_id"], want, {"kind": "player", "id": row["id"]})
    if not match["score"]:
        return None
    return round(8.0 * float(match["score"]) + row["on_court"] * 0.05, 3)


def user_offer_pairings(canonical: dict[str, Any], user_ids: list[str], excluded: set[str], depth: int,
                        config: dict[str, Any], rng) -> list[dict[str, Any]]:
    """Every pairing worth pursuing with the human team(s), the two directions taking turns."""
    tx = tt._tx()
    from .team_planning import core_commitment
    rows = tt.player_rows(canonical)
    human = set(canonical.get("_human_team_ids") or []) | set(user_ids)
    ai_ids = [team["id"] for team in sorted(canonical.get("teams", []), key=lambda t: t["id"]) if team["id"] not in human]
    alternatives = tt.ALTERNATIVES[min(2, depth)]
    held = tx.re_trade_hold(canonical)
    wanted, offered = [], []   # an AI team wants a human player / an AI team has a player the human team needs
    for user_id in user_ids:
        user_rows = [row for row in rows.values() if row["team_id"] == user_id and row["id"] not in excluded]
        sell_reasons = tt.team_sell_reasons(canonical, user_id)
        for buyer_id in ai_ids:
            for rank, target in enumerate(tt.team_trade_targets(canonical, buyer_id)):
                matches = []
                for row in user_rows:
                    score = tt.target_match(target, row)
                    if score is None:
                        continue
                    reasons = sell_reasons.get(row["id"], [])
                    if not _seller_allows(canonical, target, row, reasons, held):
                        continue
                    if _cold_call_refused(canonical, buyer_id, row, reasons):
                        continue
                    matches.append((score + 4.0 * tt.sell_strength(reasons), row, reasons))
                matches.sort(key=lambda m: (-m[0], m[1]["id"]))
                kept = 0
                for score, row, reasons in matches[:tt.MATCHES_SCANNED]:
                    pairing = _priced(canonical, buyer_id, target, rank, row, reasons, score, excluded, config, "wanted")
                    if pairing is None:
                        continue
                    wanted.append(pairing)
                    kept += 1
                    if kept >= alternatives:
                        break
        wanted.extend(_opinion_pairings(canonical, user_id, ai_ids, user_rows, sell_reasons, held, excluded, config,
                                        {(p["buyer_id"], p["row"]["id"]) for p in wanted}))
        own_targets = stated_want_targets(canonical, user_id)
        needs = [(WANT_RANK, target) for target in own_targets]
        needs += [(rank + (1 if own_targets else 0), target)
                  for rank, target in enumerate(tt.team_trade_targets(canonical, user_id))]
        for rank, target in needs:
            matches = []
            for row in rows.values():
                if row["team_id"] in human or row["id"] in excluded:
                    continue
                score = _target_score(canonical, target, row)
                if score is None or core_commitment(canonical, row["team_id"], row["id"]):
                    continue
                reasons = tt.team_sell_reasons(canonical, row["team_id"]).get(row["id"], [])
                if not _seller_allows(canonical, target, row, reasons, held):
                    continue
                matches.append((score + 4.0 * tt.sell_strength(reasons), row, reasons))
            matches.sort(key=lambda m: (-m[0], m[1]["id"]))
            kept = 0
            for score, row, reasons in matches[:tt.MATCHES_SCANNED]:
                pairing = _priced(canonical, user_id, target, rank, row, reasons, score, excluded, config, "offered")
                if pairing is None:
                    continue
                offered.append(pairing)
                kept += 1
                if kept >= alternatives:
                    break
    # Best first within each direction (every team's first target before anyone's second, with the market's small
    # seeded shuffle so the same pairing does not lead every day), then the two directions take turns.
    for group in (wanted, offered):
        jitter = {id(p): rng.random() for p in group}
        group.sort(key=lambda p: (p["rank"], -(p["priority"] + jitter[id(p)] * 4.0), p["buyer_id"], p["row"]["id"]))
    first, second = (wanted, offered) if rng.random() < 0.5 else (offered, wanted)
    ordered = []
    for index in range(max(len(first), len(second))):
        ordered.extend(group[index] for group in (first, second) if index < len(group))
    return ordered


def _opinion_pairings(canonical: dict[str, Any], user_id: str, ai_ids: list[str], user_rows: list[dict[str, Any]],
                      sell_reasons: dict[str, list[str]], held: dict[str, str], excluded: set[str],
                      config: dict[str, Any], have: set[tuple[str, str]]) -> list[dict[str, Any]]:
    """An AI office calls about a human-team player its scouts have always liked, even when he fits none of its
    targets (the personality layer; trade_market.SearchMarket.opinion_pairings does the same between AI teams, under
    the same limits: only a player with a reason to be moved, one who would play for the buyer, and a rebuilding or
    retooling buyer does not chase veterans). After every target, as there."""
    from . import trade_market as tm
    from .front_office import _office_leans, office, player_opinion
    by_id = {row["id"]: row for row in user_rows}
    out = []
    for buyer_id in ai_ids:
        if not office(canonical, buyer_id):
            continue
        stance = tt.team_stance(tt._state(canonical, buyer_id))
        table = _office_leans(canonical, buyer_id)
        liked = sorted((pid for pid, lean in table["leans"].items() if lean >= table["high"] and pid in by_id),
                       key=lambda pid: (-table["leans"][pid], pid))
        kept = 0
        for pid in liked:
            row = by_id[pid]
            reasons = sell_reasons.get(pid, [])
            if not reasons or (buyer_id, pid) in have:
                continue
            target = {"id": f"opinion:{buyer_id}:{pid}", "team_id": buyer_id, "key": "opinion", "filters": {},
                      "label": "a player its scouts have always liked",
                      "reason": ((player_opinion(canonical, buyer_id, pid) or {}).get("why") or "its scouts like his") + " game"}
            if not _seller_allows(canonical, target, row, reasons, held):
                continue
            if stance in {"rebuild", "retool"} and row["age"] > tm.OPINION_REBUILD_MAX_AGE:
                continue
            if tt.buyer_minutes(canonical, buyer_id, row) < tm.OPINION_MIN_MINUTES:
                continue
            pairing = _priced(canonical, buyer_id, target, tm.OPINION_RANK, row, reasons, 0.0, excluded, config, "wanted")
            if pairing is None:
                continue
            out.append(pairing)
            kept += 1
            if kept >= tm.OPINION_PAIRINGS_PER_BUYER:
                break
    return out


def recent_calls(save: dict[str, Any], date_value: str, days: int = CALL_REST_DAYS) -> set[tuple[str, str]]:
    """(other team, player) pairs the human team was called about in the last ``days`` days, from its offer inbox.
    The old search sent the same idea again and again (in one January, Golden State offered the same player for the
    same return seven times); a front office that just called waits before calling about the same player again."""
    from datetime import date
    try:
        today = date.fromisoformat(str(date_value)[:10])
    except ValueError:
        return set()
    user_id = (save.get("meta") or {}).get("user_team_id")
    out = set()
    for offer in save.get("user_trade_offers") or []:
        context = offer.get("offer_context") or {}
        stamp = str(context.get("last_proposed_date") or context.get("created_date") or "")[:10]
        try:
            age = (today - date.fromisoformat(stamp)).days
        except ValueError:
            continue
        if not 0 <= age < days:
            continue
        proposal = offer.get("proposal") or {}
        teams = {proposal.get("from_team_id"), proposal.get("to_team_id")} - {None, user_id}
        named = (offer.get("trade_reasons") or {}).get("player_id")
        players = [named] if named else [asset.get("id") for side in ("from_assets", "to_assets")
                                         for asset in proposal.get(side) or [] if asset.get("kind") == "player"]
        out.update((team, pid) for team in teams for pid in players if pid)
    return out


def offer_reasons(canonical: dict[str, Any], pairing: dict[str, Any]) -> dict[str, Any]:
    """Why the other team called, in plain words (the incoming-offer card prints ``text``)."""
    tx = tt._tx()
    buyer = tx.team_by_id(canonical, pairing["buyer_id"])
    seller = tx.team_by_id(canonical, pairing["row"]["team_id"])
    target, name = pairing["target"], pairing["row"]["name"]
    words = [tt.SELL_REASON_WORDS.get(r, r.replace("_", " ")) for r in pairing["reasons"]]
    if pairing["direction"] == "wanted":
        text = (f"{buyer['abbrev']} ({tt.stance_words(canonical, buyer['id'])}) is looking for {target['label']}: "
                f"{target['reason']}. It asked about {name}.")
    else:
        selling = (f"is open to moving {name} ({words[0]})" if words
                   else f"had no plan to move {name} but would at its own price")
        fit = ("he matches a want you listed" if target["key"] == "stated_want"
               else f"it sees you looking for {target['label']}")
        text = f"{seller['abbrev']} ({tt.stance_words(canonical, seller['id'])}) {selling}; {fit}."
        # PASS1-1213: a franchise cornerstone or icon in the rare season his owner would listen: the price up front
        # (only such an offer passes the team's check, so every offer that reaches you already is one).
        from .trade_stars import sale_stance
        stance = sale_stance(canonical, seller["id"], tx.player_by_id(canonical, pairing["row"]["id"]))
        if stance["stance"] == "historic":
            text += f" Only a historic offer moves him: {stance['terms']}."
    return {"buyer_team_id": buyer["id"], "seller_team_id": seller["id"], "target_id": target["id"],
            "target_key": target["key"], "target_label": target["label"], "target_reason": target["reason"],
            "player_id": pairing["row"]["id"], "seller_reasons": list(pairing["reasons"]),
            "asking_price": round(pairing["ask"]["ask"], 2), "buyer_value": round(pairing["buyer_value"], 2),
            "user_offer_direction": pairing["direction"], "text": text}


def target_driven_user_offers(canonical: dict[str, Any], from_date: str, through_date: str, *, seed: int, limit: int,
                              config: dict[str, Any] | None, search_depth: int, user_ids: set[str],
                              offers_wanted: int | None = None,
                              rested_calls: set[tuple[str, str]] | None = None) -> dict[str, Any]:
    """Offers to the human team(s). ``offers_wanted``: how many the caller will use; the search stops there (every
    caller keeps the first few in search order, so offers found after that were always thrown away).
    ``rested_calls``: (other team, player) pairs already called about in the last week (``recent_calls``)."""
    tx = tt._tx()
    from .trade_finance_search import TradeSearchIntent
    config = config or tx.default_transaction_model_config()
    depth = 2 if search_depth > 1 else 1
    rng = random.Random(f"{seed}:{from_date}:{through_date}:user_offers:targets")
    excluded = tx.recently_traded_player_ids(canonical, through_date)
    work = Counter({"participant_reports." + c: 0 for c in ("legal", "repairable", "unresolved", "terminal", "presentation")})
    canonical["_search_work_counts"] = work
    diagnostics = {"targets": 0, "buyers": 0, "packages": 0, "illegal": 0, "declined": 0, "asset_conflicts": 0,
                   "facilitator_attempts": 0, "facilitator_agreements": 0, "pairings": 0, "prescreened_out": 0,
                   "user_offer_search": "targets"}
    wanted = max(1, min(limit, offers_wanted) if offers_wanted else limit)
    human = frozenset(canonical.get("_human_team_ids") or []) | frozenset(user_ids)
    pairings = user_offer_pairings(canonical, sorted(user_ids), excluded, depth, config, rng)
    diagnostics["pairings"] = len(pairings)
    diagnostics["pairings_wanted"] = sum(1 for p in pairings if p["direction"] == "wanted")
    proposals, snapshots, misses, near = [], {}, [], []
    players_done, partner_calls = set(), Counter()
    for pairing in pairings:
        if len(proposals) >= wanted:
            break
        row = pairing["row"]
        partner = pairing["buyer_id"] if pairing["direction"] == "wanted" else row["team_id"]
        if row["id"] in players_done or partner_calls[partner] >= OFFERS_PER_PARTNER:
            continue
        if rested_calls and (partner, row["id"]) in rested_calls:
            diagnostics["rested_calls_skipped"] = diagnostics.get("rested_calls_skipped", 0) + 1
            continue
        buyer = tx.team_by_id(canonical, pairing["buyer_id"])
        seller = tx.team_by_id(canonical, row["team_id"])
        player = row["player"]
        diagnostics["targets"] += 1
        diagnostics["buyers"] += 1
        intent = TradeSearchIntent(seller["id"], buyer["id"],
                                   ({"kind": "player", "id": player["id"], "label": player["name"]},), through_date, config)
        target_salary = tx.current_salary(tx.contract_for_player(canonical, player["id"]))
        options = tx.buyer_offer_packages_for_value(
            canonical, buyer, seller, max(1.0, pairing["ask"]["ask"]), target_salary, seed, {player["id"]},
            max_results=24 if depth > 1 else 12, max_player_options=9 if depth > 1 else 6, return_options=True,
            allow_new_pick_swaps=True, intent=intent, repair_options=None,
            seller_view_outgoing=[{"kind": "player", "id": player["id"]}])
        # Every package that clears the two-sided price screen, fairest first; the usual number go to the full check.
        packages = tt.ranked_packages(canonical, pairing, options, config, len(options), near=near, plan_exempt=human)
        diagnostics["prescreened_out"] += len(options) - len(packages)
        if not packages:
            # Packages aimed at the seller's asking price keep the buyer from sending much value, which leaves no
            # way to match salary when that price is low (a team shedding salary asks little for a paid player).
            # Then build toward his market value, as the old search did; the same two-sided screen picks from them.
            market_options = tx.buyer_offer_package_options(
                canonical, buyer, seller, player, seed, max_results=24 if depth > 1 else 12,
                max_player_options=9 if depth > 1 else 6, allow_new_pick_swaps=True, financial_search=True,
                date=through_date, config=config)
            packages = tt.ranked_packages(canonical, pairing, market_options, config, len(market_options),
                                          near=near, plan_exempt=human)
            diagnostics["market_value_builds"] = diagnostics.get("market_value_builds", 0) + 1
            diagnostics["prescreened_out"] += len(market_options) - len(packages)
        checks_left = tt.PACKAGES_EVALUATED[depth]
        pick_cap = None   # once the buyer's own plan refuses a pick spend, only packages with fewer picks are sent
        for package in packages:
            if checks_left <= 0:
                break
            pick_count = sum(1 for asset in package.get("assets") or [] if asset.get("kind") in {"pick", "pick_swap"})
            if pick_cap is not None and pick_count >= pick_cap:
                diagnostics["pick_spend_skipped"] = diagnostics.get("pick_spend_skipped", 0) + 1
                continue
            checks_left -= 1
            diagnostics["packages"] += 1
            pick_terms = package.get("pick_obligation_terms") or []
            league = tx.canonical_with_pending_pick_terms(canonical, pick_terms) if pick_terms else canonical
            report = tx.evaluate_trade_decision(
                league, seller["abbrev"], buyer["abbrev"], [{"kind": "player", "value": player["id"]}],
                package.get("assets") or [], seed=seed, date=through_date, config=config, context_ready=True,
                search_only=True)
            if pick_terms:
                report = tx.trade_result_with_pick_terms(report, pick_terms)
            candidate = tx.candidate_from_decision(report)
            if candidate.get("legality", {}).get("status") != "legal":
                diagnostics["illegal"] += 1
                continue
            if not tx.ai_trade_candidate_accepted(canonical, candidate):
                diagnostics["declined"] += 1
                if len(misses) < THREE_TEAM_MISSES_KEPT:
                    misses.append({**candidate, "trade_reasons": offer_reasons(canonical, pairing)})
                if pick_count and any(e.get("decision") == "reject_pick_investment"
                                      for e in candidate.get("evaluations") or []):
                    # "Too much draft capital for the role he would play": the same answer waits for every package
                    # with as many picks, so the next one sent offers fewer (a player swap instead of picks).
                    pick_cap = pick_count
                continue
            if pairing["direction"] == "wanted" and tx.user_star_price_issue(canonical, candidate, seller["id"]):
                # A call about one of the human team's stars comes with a star's price or not at all.
                diagnostics["below_star_price"] = diagnostics.get("below_star_price", 0) + 1
                continue
            candidate = tx.mark_ai_trade_accepted(candidate)
            candidate["target_source"] = "front_office_target"
            candidate["trade_reasons"] = offer_reasons(canonical, pairing)
            proposals.append(candidate)
            snapshots[candidate["proposal"]["id"]] = league
            players_done.add(row["id"])
            partner_calls[partner] += 1
            break
    # THREE-TEAM-USER (user 2026-12-07: "more 3 team deals ... teams coming to the user"): a deal an AI team narrowly
    # refused may close with a third team (the piece it wanted, or a team taking a contract). At most one a day, and
    # it takes the last place, so the day's offers include it.
    # Pairings whose packages all missed the quick price screen: their closest misses get the full check, so a
    # third team can be tried on the ones that really are close.
    for item in sorted(near, key=lambda n: -min(n["nets"].values()))[:THREE_TEAM_NEAR_CHECKS]:
        seller = tx.team_by_id(canonical, item["seller_id"])
        buyer = tx.team_by_id(canonical, item["buyer_id"])
        report = tx.evaluate_trade_decision(
            canonical, seller["abbrev"], buyer["abbrev"], [{"kind": "player", "value": item["target"][0]["id"]}],
            [{"kind": a["kind"], "value": a["id"]} for a in item["assets"]], seed=seed, date=through_date,
            config=config, context_ready=True)  # every team's full verdict: the repair needs who is short, by how much
        candidate = tx.candidate_from_decision(report)
        diagnostics["three_team_near_checks"] = diagnostics.get("three_team_near_checks", 0) + 1
        if (candidate.get("legality") or {}).get("status") == "legal" and not tx.ai_trade_candidate_accepted(canonical, candidate):
            misses.append({**candidate, "trade_reasons": offer_reasons(canonical, item["pairing"])})
    open_misses = [m for m in misses
                   if not tx.proposal_asset_identity_keys(m) & set().union(*(tx.proposal_asset_identity_keys(p) for p in proposals))]
    if open_misses:
        from .multi_team_trades import user_deal_repairs
        for repaired in user_deal_repairs(canonical, open_misses, seed=seed, date=through_date, config=config, limit=1,
                                          budget=THREE_TEAM_CHECKS, diagnostics=diagnostics):
            proposals = proposals[:max(0, wanted - 1)] + [repaired]
            snapshots[repaired["proposal"]["id"]] = canonical
    proposals = tx.prepare_retained_offers(canonical, proposals, snapshots, diagnostics, seed=seed, date=through_date,
                                           config=config)
    from .front_office import with_market_reasons
    proposals = [with_market_reasons(canonical, candidate) for candidate in proposals]
    return {
        "from_date": from_date,
        "through_date": through_date,
        "seed": seed,
        "proposal_count": len(proposals),
        "proposals": proposals,
        "search_diagnostics": {**diagnostics, "financial_work": dict(work)},
        "notes": "Offers to the human team from front-office targets: a team wants one of its players, or has a "
                 "player it needs. The acceptance check is unchanged.",
    }
