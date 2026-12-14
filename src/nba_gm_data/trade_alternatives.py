"""'Close, but do you have anything else?' (TRADE-ANYTHING-ELSE; docs/agents/tasks/trade-anything-else.md).

User, 2026-12-11: "say that you're not particularly interested in one asset or multiple assets, but you do like the
aggregate value of it ... close, but I'm not interested in Jamal Shead. Do you have anything else? ... Make sure those
changes don't just swap picks for different years."

Looking at an AI team's offer (trade talks, or a trade the finder found), the user marks pieces as unwanted. The team
searches again with them left out and answers with the package it values about the same: its own price for the deal
(``trade_market.evaluation_price``, its value over its threshold) within ALT_BAND of the one on the table, legal, and
one its own unchanged check accepts. Or it says it has nothing else.

Which pieces can be marked (one team's part at a time, ``part_of``):
- **Selling** (the first version): pieces the team sends you. It answers with something else of its own.
- **Buying** (ANYTHING-ELSE-EVERYWHERE, user 2026-12-11: "I would like to fix this"): pieces of yours the team asked
  for. It names a different package of your assets it would also take.
- **Three-team deals**: what one of the other teams sends you, or what you send it. That team's part is rebuilt
  (``multi_alternative``); the rest of the deal stays as it was, and the whole deal has to pass the rule it was made
  under (``deal_accepts``).

What counts as a different package (``exclusion``, ``breaks_rule``, ``genuinely_different``):
- none of the unwanted pieces;
- no pick or swap right of the same round as an unwanted one, unless it was already in the package and not marked:
  a 2028 second-round pick cannot come back as a 2029 second, or as another team's second;
- at least one new piece (a player, or a pick of another round, or another kind of asset).

The value band keeps the user from fishing for value: an alternative is never more than one ALT_BAND better for the
user (in either team's view) than the package it replaces. In talks each ask also costs one of the office's asks for
more (``trade_talks``).

PASS3-1214: when the one-team finder has nothing in the band, the asked pieces are also swapped directly for one or two
of the same team's other pieces nearest them in value and salary (``swap_candidates``, as three-team deals already
do), each checked in full on the day. On the Jan 31 Washington save the finder alone found 0 alternatives in 43 asks
(it judged every deal on its start date, so recent signings read as untradeable); the swaps found a legal one the
team's own check accepts, in the band, in 12 of them."""
from __future__ import annotations

import json
from copy import deepcopy
from typing import Any

from . import trade_value_scale as tvs

ALT_BAND = 6.0            # the alternative's price is within this many points of the package's (times the deal scale)
ALT_USER_LOSS = 1.5       # ... and for the user at most this many bands worse (and at most one band better)
ALT_SEARCH_LIMIT = 10     # packages the one-buyer finder returns for the alternatives
MULTI_TRIES = 10          # three-team deals: rebuilt versions of the asked team's part checked in full (one each)
SWAP_TRIES = 12           # two-team deals: direct swaps checked in full when the finder has nothing in the band


def _tx():
    from . import transactions
    return transactions


def asset_round(canonical: dict[str, Any], asset: dict[str, Any]) -> str | None:
    """'pick:2', 'pick_swap:1' for a pick or swap right (its kind and round), None for a player."""
    tx = _tx()
    kind = str(asset.get("kind") or "")
    ident = asset.get("id") or asset.get("value")
    if kind == "pick":
        pick = tx.pick_by_id(canonical, ident) or {}
        return f"pick:{int(pick.get('round') or asset.get('round') or 0)}"
    if kind == "pick_swap":
        swap = tx.pick_swap_by_id(canonical, ident) or {}
        return f"pick_swap:{int(swap.get('round') or asset.get('round') or 0)}"
    return None


def _ident(asset: dict[str, Any]) -> str:
    return str(asset.get("id") or asset.get("value") or "")


def exclusion(canonical: dict[str, Any], theirs: list[dict[str, Any]], unwanted_ids: list[str] | set[str],
              previous: dict[str, Any] | None = None) -> dict[str, Any]:
    """The rule a team's next packages follow once the user has said it does not want ``unwanted_ids`` among
    ``theirs`` (the pieces on the side being asked about: what the team sends, or what you send it), added to
    ``previous``: {"ids": pieces kept out, "rounds": kinds and rounds of the unwanted picks ('pick:2'), "keep": picks
    of those rounds the user kept (already in the package, not marked)}."""
    unwanted = {str(i) for i in unwanted_ids}
    ids = set((previous or {}).get("ids") or ()) | unwanted
    rounds = set((previous or {}).get("rounds") or ())
    for asset in theirs:
        if _ident(asset) in unwanted:
            which = asset_round(canonical, asset)
            if which:
                rounds.add(which)
    keep = set((previous or {}).get("keep") or ()) - unwanted
    for asset in theirs:
        if _ident(asset) not in unwanted and asset_round(canonical, asset) in rounds:
            keep.add(_ident(asset))
    return {"ids": sorted(ids), "rounds": sorted(rounds), "keep": sorted(keep)}


def breaks_rule(canonical: dict[str, Any], assets: list[dict[str, Any]], rule: dict[str, Any] | None) -> bool:
    """True when a package side holds a piece the user ruled out: an unwanted piece, or a new pick of an unwanted
    pick's round."""
    if not rule:
        return False
    ids, rounds, keep = set(rule.get("ids") or ()), set(rule.get("rounds") or ()), set(rule.get("keep") or ())
    for asset in assets or []:
        ident = _ident(asset)
        if ident in ids:
            return True
        if rounds and ident not in keep and asset_round(canonical, asset) in rounds:
            return True
    return False


def excluded_pick_ids(canonical: dict[str, Any], team_id: str, rule: dict[str, Any] | None) -> set[str]:
    """The team's picks and swap rights its packages leave out under ``rule`` (for the package search)."""
    if not rule:
        return set()
    tx = _tx()
    ids, rounds, keep = set(rule.get("ids") or ()), set(rule.get("rounds") or ()), set(rule.get("keep") or ())
    out = {i for i in ids}
    if rounds:
        for pick in tx.tradeable_picks_for_team(canonical, team_id):
            if pick["id"] not in keep and f"pick:{int(pick.get('round') or 0)}" in rounds:
                out.add(pick["id"])
        for swap in tx.tradeable_pick_swaps_for_team(canonical, team_id):
            if swap["id"] not in keep and f"pick_swap:{int(swap.get('round') or 0)}" in rounds:
                out.add(swap["id"])
    return out


def genuinely_different(canonical: dict[str, Any], new: list[dict[str, Any]], old: list[dict[str, Any]],
                        rule: dict[str, Any]) -> bool:
    """The new side keeps the rule and brings at least one piece that was not in the old one."""
    if breaks_rule(canonical, new, rule):
        return False
    old_ids = {_ident(a) for a in old or []}
    return any(_ident(a) not in old_ids for a in new or [])


def side_assets(proposal: dict[str, Any], team_id: str) -> list[dict[str, Any]]:
    """What ``team_id`` sends in a proposal (every leg it sends, in a three-team deal)."""
    if proposal.get("transfers"):
        return [a for leg in proposal["transfers"] if leg.get("from_team_id") == team_id for a in leg.get("assets") or []]
    if proposal.get("from_team_id") == team_id:
        return list(proposal.get("from_assets") or [])
    if proposal.get("to_team_id") == team_id:
        return list(proposal.get("to_assets") or [])
    return []


def proposal_legs(proposal: dict[str, Any]) -> list[dict[str, Any]]:
    """Directed legs {from_team_id, to_team_id, assets} of a two- or three-team proposal (legs with nothing left out)."""
    if proposal.get("transfers"):
        return [{"from_team_id": leg.get("from_team_id"), "to_team_id": leg.get("to_team_id"),
                 "assets": list(leg.get("assets") or [])} for leg in proposal["transfers"] if leg.get("assets")]
    out = []
    for sender, receiver, key in (("from_team_id", "to_team_id", "from_assets"), ("to_team_id", "from_team_id", "to_assets")):
        if proposal.get(key):
            out.append({"from_team_id": proposal.get(sender), "to_team_id": proposal.get(receiver),
                        "assets": list(proposal.get(key) or [])})
    return out


def part_key(sender: str, receiver: str) -> str:
    return f"{sender}>{receiver}"


def part_of(proposal: dict[str, Any], unwanted_ids, user_id: str) -> dict[str, Any]:
    """The one team's part the marked pieces belong to: {"sender", "receiver", "asked" (the AI team asked), "asking"
    ('theirs': it sends them to you; 'yours': you send them to it), "assets" (the whole part), "marked" (ids)}.
    Only parts that involve you can be asked about, and one at a time."""
    wanted = {str(i) for i in unwanted_ids or []}
    parts: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for leg in proposal_legs(proposal):
        if user_id not in {leg["from_team_id"], leg["to_team_id"]}:
            continue
        parts.setdefault((leg["from_team_id"], leg["to_team_id"]), []).extend(leg["assets"])
    hit = [pair for pair, assets in parts.items() if wanted & {_ident(a) for a in assets}]
    if not hit:
        raise ValueError("Pick what you don't want from their side.")
    if len(hit) > 1:
        raise ValueError("Ask about one team's part at a time.")
    sender, receiver = hit[0]
    assets = parts[hit[0]]
    asking = "theirs" if receiver == user_id else "yours"
    return {"sender": sender, "receiver": receiver, "asked": sender if asking == "theirs" else receiver,
            "asking": asking, "assets": assets, "marked": sorted(wanted & {_ident(a) for a in assets})}


def _evaluation(candidate: dict[str, Any], team_id: str) -> dict[str, Any]:
    return next((e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") == team_id), {}) or {}


def price(candidate: dict[str, Any], team_id: str) -> float:
    from .trade_market import evaluation_price
    evaluation = _evaluation(candidate, team_id)
    return evaluation_price(evaluation) if evaluation else 0.0


def user_net(candidate: dict[str, Any], user_id: str) -> float:
    return float(_evaluation(candidate, user_id).get("net_value") or 0.0)


def accepted(candidate: dict[str, Any], team_id: str) -> bool:
    return (candidate.get("legality") or {}).get("status") == "legal" and bool(_evaluation(candidate, team_id).get("accepted"))


def band(candidate: dict[str, Any], team_id: str) -> float:
    return ALT_BAND * tvs.evaluation_scale(_evaluation(candidate, team_id))


def in_band(row_price: float, row_user: float, base_price: float, base_user: float, width: float) -> bool:
    """The team values it within ``width`` of the package on the table, and for the user it is at most ``width``
    better and ALT_USER_LOSS widths worse (no fishing for value, no lowball either)."""
    gap = float(row_price) - float(base_price)
    mine = float(row_user) - float(base_user)
    return abs(gap) <= width and mine <= width and mine >= -ALT_USER_LOSS * width


def nearest_row(canonical: dict[str, Any], rows: list[dict[str, Any]], *, old_moving: list[dict[str, Any]],
                old_fixed: list[dict[str, Any]], base_price: float, base_user: float, width: float,
                rule: dict[str, Any]) -> dict[str, Any] | None:
    """The row the team values most like the package on the table. Each row: {"price", "user_net", "moving" (the
    part being asked about), "fixed" (everything else in the deal), "item"}. Kept: the rest of the deal as it was,
    the rule kept with a new piece, and the value band (``in_band``). Nearest price first, then nearest for the user.
    The caller passes only rows the deal's own check accepts."""
    best, best_key = None, None
    for index, row in enumerate(rows):
        if not _same_side(row["fixed"], old_fixed):
            continue
        if not genuinely_different(canonical, row["moving"], old_moving, rule):
            continue
        if not in_band(row["price"], row["user_net"], base_price, base_user, width):
            continue
        key = (abs(float(row["price"]) - base_price), abs(float(row["user_net"]) - base_user), index)
        if best_key is None or key < best_key:
            best, best_key = row, key
    return best


def nearest(canonical: dict[str, Any], rows: list[dict[str, Any]], *, theirs: list[dict[str, Any]],
            yours: list[dict[str, Any]], base_price: float, base_user: float, width: float,
            rule: dict[str, Any], asking: str = "theirs") -> dict[str, Any] | None:
    """``nearest_row`` for a two-team package. Each row: {"price": the team's price for it, "user_net": the user's
    net, "theirs": what the team sends, "yours": what the user sends, "item": anything}. ``asking`` is the side the
    user marked: 'theirs' (selling: only what comes back changes) or 'yours' (buying: only what you send changes)."""
    moving, fixed = ("theirs", "yours") if asking == "theirs" else ("yours", "theirs")
    shaped = [{**row, "moving": row[moving], "fixed": row[fixed]} for row in rows]
    return nearest_row(canonical, shaped, old_moving=theirs if asking == "theirs" else yours,
                       old_fixed=yours if asking == "theirs" else theirs, base_price=base_price,
                       base_user=base_user, width=width, rule=rule)


def closest(canonical: dict[str, Any], options: list[dict[str, Any]], original: dict[str, Any], partner: str,
            user_id: str, rule: dict[str, Any], anchor: dict[str, float] | None = None,
            asking: str = "theirs") -> dict[str, Any] | None:
    """``nearest`` for finder candidates: the candidate (legal, accepted by the team) it picks, or None. ``anchor``
    holds the first package's values when the user asks again, so repeated asks cannot drift in value."""
    proposal = original.get("proposal") or {}
    anchor = anchor or {"price": price(original, partner), "user_net": user_net(original, user_id)}
    rows = [{"price": price(c, partner), "user_net": user_net(c, user_id),
             "theirs": side_assets(c.get("proposal") or {}, partner), "yours": side_assets(c.get("proposal") or {}, user_id),
             "item": c}
            for c in options if not (c.get("proposal") or {}).get("transfers") and accepted(c, partner)]
    row = nearest(canonical, rows, theirs=side_assets(proposal, partner), yours=side_assets(proposal, user_id),
                  base_price=float(anchor["price"]), base_user=float(anchor["user_net"]),
                  width=band(original, partner), rule=rule, asking=asking)
    return row["item"] if row else None


def _same_side(a: list[dict[str, Any]], b: list[dict[str, Any]]) -> bool:
    return sorted(f"{x.get('kind')}:{_ident(x)}" for x in a) == sorted(f"{x.get('kind')}:{_ident(x)}" for x in b)


def search(canonical: dict[str, Any], user_abbrev: str, fixed_side: list[dict[str, Any]], partner_abbrev: str,
           rule: dict[str, Any], seed: int, limit: int = ALT_SEARCH_LIMIT, asking: str = "theirs") -> list[dict[str, Any]]:
    """The one-team finder around the side that stays (``fixed_side``), the asked side following ``rule``:
    candidates the partner's own check accepts (raw: not prepared for the screen). Selling ('theirs'): the partner's
    packages for what you send. Buying ('yours'): your packages for what the partner sends."""
    tx = _tx()
    specs = [{"kind": a.get("kind"), "value": _ident(a)} for a in fixed_side]
    try:
        if asking == "yours":
            report = tx.find_trade_for_assets(canonical, partner_abbrev, specs, user_abbrev, limit=limit, seed=seed,
                                              excluded=rule)
        else:
            report = tx.find_trade_for_assets(canonical, user_abbrev, specs, user_abbrev, limit=limit, seed=seed,
                                              buyer_team=partner_abbrev, excluded=rule)
    except (ValueError, KeyError):
        return []
    return list(report.get("candidates") or [])


def swap_candidates(canonical: dict[str, Any], proposal: dict[str, Any], sender: str, marked_ids: list[str] | set[str],
                    rule: dict[str, Any], *, seed: int, date: str | None,
                    tries: int = SWAP_TRIES, user_id: str | None = None) -> list[dict[str, Any]]:
    """Real two-team packages the one-team finder can miss: the marked pieces of ``sender``'s side out, one or two of
    its other pieces nearest them in league value and salary in (``replacement_packages``), the rest of the deal as it
    was. The ``tries`` nearest genuinely different ones are checked in full on ``date`` (``evaluate_trade``: the same
    check that runs when the deal is accepted); legal ones are returned as raw candidates. The caller keeps those the
    partner's own check accepts and that sit in the value band: nothing here buffs acceptance or adds value.
    With ``user_id``, a swap the finder would hide from the user is dropped too (too good for the user, a far better
    player for clearly less, or one of the user's stars below a star's price: the finder's own screens), so a swap
    never shows a deal the finder keeps out of sight (Pass 3 review)."""
    tx = _tx()
    key = "from_assets" if proposal.get("from_team_id") == sender else "to_assets"
    side = list(proposal.get(key) or [])
    marked = {str(i) for i in marked_ids}
    try:
        outgoing = tx.normalize_assets(canonical, tx.team_by_id(canonical, sender),
                                       [{"kind": a.get("kind"), "value": _ident(a)} for a in side if _ident(a) in marked])
        in_deal = {_ident(a) for k in ("from_assets", "to_assets") for a in proposal.get(k) or []}
        packages = replacement_packages(canonical, sender, outgoing, in_deal | set(rule.get("ids") or ()),
                                        excluded_pick_ids(canonical, sender, rule) | in_deal, date)
    except (ValueError, KeyError, TypeError, AttributeError):
        return []
    kept = [a for a in side if _ident(a) not in marked]
    out, tried = [], 0
    for added in packages:
        if tried >= tries:
            break
        new_side = kept + [{"kind": a["kind"], "id": a["id"], "label": a.get("label")} for a in added]
        if not genuinely_different(canonical, new_side, side, rule):
            continue
        tried += 1
        trial = {**proposal, key: new_side}
        try:
            candidate = tx.evaluate_trade(canonical, trial["from_team_id"], trial["to_team_id"],
                                          [{"kind": a.get("kind"), "value": _ident(a)} for a in trial["from_assets"]],
                                          [{"kind": a.get("kind"), "value": _ident(a)} for a in trial["to_assets"]],
                                          seed=seed, date=date, context_ready=True)
        except (ValueError, KeyError, TypeError):
            continue
        if (candidate.get("legality") or {}).get("status") != "legal":
            continue
        if user_id and (tx.user_facing_trade_candidate_issue(canonical, candidate, user_id) in {"too_high", "lopsided"}
                        or tx.user_star_price_issue(canonical, candidate, user_id)):
            continue
        out.append(candidate)
    return out


def _previous(original: dict[str, Any], key: str, partner_to_user: str | None) -> dict[str, Any]:
    """What the user ruled out on this part in earlier asks (a package that was itself an answer)."""
    before = original.get("anything_else") or {}
    parts = before.get("parts") or {}
    if key in parts:
        return parts[key]
    if before.get("rule") and key == partner_to_user:  # the first version kept one rule, for the team's side
        return {"rule": before["rule"]}
    return {}


def _anchor(original: dict[str, Any], user_id: str) -> dict[str, Any]:
    """The first package's values (every other team's price and the user's net): asking again on an answer measures
    against these, so repeated asks cannot drift in value."""
    before = (original.get("anything_else") or {}).get("anchor")
    if before:
        if "prices" not in before and "price" in before:
            return {"prices": {}, "price": before["price"], "user_net": before["user_net"]}
        return before
    prices = {str(e.get("perspective_team_id")): round(price(original, e.get("perspective_team_id")), 3)
              for e in original.get("evaluations") or [] if e.get("perspective_team_id") != user_id}
    return {"prices": prices, "user_net": round(user_net(original, user_id), 3)}


def _anchor_price(anchor: dict[str, Any], team_id: str, original: dict[str, Any]) -> float:
    prices = anchor.get("prices") or {}
    if team_id in prices:
        return float(prices[team_id])
    if "price" in anchor:
        return float(anchor["price"])
    return price(original, team_id)


def none_text(abbrev: str, asking: str) -> str:
    if asking == "yours":
        return f"Nothing else of yours works for {abbrev} at that value."
    return f"{abbrev} doesn't have anything else that works for them at that value."


def finder_alternative(canonical: dict[str, Any], original: dict[str, Any], unwanted_ids: list[str], user_id: str,
                       seed: int = 7) -> dict[str, Any]:
    """'Anything else?' on a trade the finder found. Returns {"status": "found", "candidate": ..., "rule": ...} or
    {"status": "none", "text": ...}. Selling, the marked pieces are the team's; buying, they are yours; in a
    three-team deal, one team's part (``multi_alternative``). A package that was itself an answer carries
    ``anything_else`` (what was ruled out on each part, and the first package's values): asking again adds to the
    rule and keeps the first package's value as the yardstick, so repeated asks cannot drift in value."""
    tx = _tx()
    proposal = original.get("proposal") or {}
    if user_id not in set(tx.trade_team_ids(original)):
        raise ValueError("That trade does not involve your team.")
    part = part_of(proposal, unwanted_ids, user_id)
    if proposal.get("transfers"):
        return multi_alternative(canonical, original, part, user_id, seed=seed)
    partner, asking = part["asked"], part["asking"]
    key = part_key(part["sender"], part["receiver"])
    before = original.get("anything_else") or {}
    rule = exclusion(canonical, part["assets"], part["marked"],
                     _previous(original, key, part_key(partner, user_id)).get("rule"))
    anchor = _anchor(original, user_id)
    user_abbrev = tx.team_by_id(canonical, user_id)["abbrev"]
    partner_abbrev = tx.team_by_id(canonical, partner)["abbrev"]
    fixed = side_assets(proposal, user_id) if asking == "theirs" else side_assets(proposal, partner)
    options = search(canonical, user_abbrev, fixed, partner_abbrev, rule, seed, asking=asking)
    yardstick = {"price": _anchor_price(anchor, partner, original), "user_net": anchor["user_net"]}
    choice = closest(canonical, options, original, partner, user_id, rule, yardstick, asking=asking)
    if choice is None:  # PASS3-1214: the marked pieces swapped directly, checked in full on the day
        # Today's date first: a deal found before a sim is checked as it stands now (Pass 3 review).
        day = (canonical.get("meta") or {}).get("current_date") or proposal.get("date")
        swaps = swap_candidates(canonical, proposal, part["sender"], part["marked"], rule, seed=seed, date=day,
                                user_id=user_id)
        choice = closest(canonical, swaps, original, partner, user_id, rule, yardstick, asking=asking)
    if choice is None:
        return {"status": "none", "rule": rule, "text": none_text(partner_abbrev, asking)}
    prepared = tx.prepare_ai_trade_candidate(canonical, choice, seed=seed,
                                             date=(choice.get("proposal") or {}).get("date"))
    prepared["anything_else"] = {"parts": {**(before.get("parts") or {}), key: {"rule": rule}}, "anchor": anchor}
    return {"status": "found", "candidate": prepared, "rule": rule}


# ------------------------------------------------------------------------------------------------ three-team deals


def deal_accepts(canonical: dict[str, Any], deal: dict[str, Any], candidate: dict[str, Any] | None) -> bool:
    """A three-team deal's own acceptance rule (as trade talks use it): the bounded rule it was made under
    (salary-for-picks, deals with joining teams), else every computer team accepting outright."""
    if candidate is None or (candidate.get("legality") or {}).get("status") != "legal":
        return False
    human = set(canonical.get("_human_team_ids") or [])
    joiners = set(deal.get("joiner_team_ids") or [])
    if deal.get("bounded_ai_acceptance") or joiners:
        from .multi_team_trades import bounded_multi_team_accept
        return bounded_multi_team_accept(canonical, candidate, joiners)
    return all(e.get("accepted") for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") not in human)


def _leg_specs(legs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
             "assets": [{"kind": a.get("kind"), "value": _ident(a)} for a in leg["assets"]]} for leg in legs]


MULTI_POOL = 12           # the sender's single assets nearest the marked pieces that make up the trial packages


def replacement_packages(canonical: dict[str, Any], sender: str, marked: list[dict[str, Any]], excluded: set[str],
                         excluded_picks: set[str], date: str | None) -> list[list[dict[str, Any]]]:
    """Packages of the sender's other assets that could stand in for ``marked`` (normalized), nearest first: one or
    two pieces (players, picks, swap rights) close to the marked pieces' league value and salary. Players who can't be
    traded now, pieces already in the deal and pieces the user ruled out are never used. Each still has to pass the
    full check."""
    tx = _tx()
    from .trade_finance_search import unavailable_players
    held = set(unavailable_players(canonical, date or (canonical.get("meta") or {}).get("current_date")))
    worth = tx.asset_package_value(canonical, marked)
    pay = float(tx.asset_package_salary(canonical, marked) or 0.0)
    pool: list[tuple[float, float, dict[str, Any]]] = []
    for player in canonical.get("players") or []:
        if player.get("team_id") != sender or player["id"] in excluded or player["id"] in held or player.get("_inactive_player"):
            continue
        asset = {"kind": "player", "id": player["id"], "label": player.get("name")}
        salary = float(tx.current_salary(tx.contract_for_player(canonical, player["id"])) or 0.0)
        pool.append((tx.asset_package_value(canonical, [asset]), salary, asset))
    for pick in tx.tradeable_picks_for_team(canonical, sender):
        if pick["id"] not in excluded_picks:
            asset = {"kind": "pick", "id": pick["id"], "label": pick.get("label")}
            pool.append((tx.asset_package_value(canonical, [asset]), 0.0, asset))
    for swap in tx.tradeable_pick_swaps_for_team(canonical, sender):
        if swap["id"] not in excluded_picks:
            asset = {"kind": "pick_swap", "id": swap["id"], "label": swap.get("label")}
            pool.append((tx.asset_package_value(canonical, [asset]), 0.0, asset))
    scale_value, scale_pay = max(5.0, worth), max(2_000_000.0, pay)

    def miss(value: float, salary: float) -> float:
        return abs(value - worth) / scale_value + 0.5 * abs(salary - pay) / scale_pay

    pool.sort(key=lambda row: (miss(row[0], row[1]), row[2]["id"]))
    pool = [row for row in pool if row[0] <= 1.6 * worth + 8.0][:MULTI_POOL]
    trials = [(miss(v, s), [a]) for v, s, a in pool]
    for i, (v1, s1, a1) in enumerate(pool):
        for v2, s2, a2 in pool[i + 1:]:
            trials.append((miss(v1 + v2, s1 + s2) + 0.05, [a1, a2]))  # two pieces for one: a little less natural
    trials.sort(key=lambda row: (row[0], [a["id"] for a in row[1]]))
    return [assets for _, assets in trials]


def multi_rows(canonical: dict[str, Any], deal: dict[str, Any], part: dict[str, Any], rule: dict[str, Any],
               user_id: str, *, seed: int, date: str | None = None,
               tries: int = MULTI_TRIES) -> list[dict[str, Any]]:
    """Three-team deals with the asked part rebuilt: the marked pieces out, a package of the sender's other assets in
    (``replacement_packages``), everything else as it was. The ``tries`` nearest are checked in full; only those the
    deal's own rule accepts are returned, as rows for ``nearest_row`` (price: the asked team's)."""
    tx = _tx()
    from .multi_team_trades import evaluate_multi_team_trade
    proposal = deal.get("proposal") or {}
    sender, receiver, asked = part["sender"], part["receiver"], part["asked"]
    legs = proposal_legs(proposal)
    marked = set(part["marked"])
    try:
        outgoing = tx.normalize_assets(canonical, tx.team_by_id(canonical, sender),
                                       [{"kind": a.get("kind"), "value": _ident(a)} for a in part["assets"]
                                        if _ident(a) in marked])
    except (ValueError, KeyError):
        return []
    in_deal = {_ident(a) for leg in legs for a in leg["assets"]}
    packages = replacement_packages(canonical, sender, outgoing, in_deal | set(rule.get("ids") or ()),
                                    excluded_pick_ids(canonical, sender, rule) | in_deal, date)
    rows, tried = [], 0
    old_fixed = [a for leg in legs if (leg["from_team_id"], leg["to_team_id"]) != (sender, receiver) for a in leg["assets"]]
    for added in packages:
        if tried >= tries:
            break
        new_part = [a for a in part["assets"] if _ident(a) not in marked] + added
        if not genuinely_different(canonical, new_part, part["assets"], rule):
            continue
        tried += 1
        new_legs, placed = [], False
        for leg in legs:
            if (leg["from_team_id"], leg["to_team_id"]) == (sender, receiver):
                if placed:
                    continue  # one leg per pair: the whole part goes in the first
                placed = True
                new_legs.append({**leg, "assets": new_part})
            else:
                new_legs.append(leg)
        try:
            result = evaluate_multi_team_trade(canonical, _leg_specs(new_legs), pick_rules=deal.get("pick_rules"),
                                               seed=seed, date=date, include_presentation=False, search_only=True)
        except (ValueError, KeyError, TypeError):
            continue
        if not deal_accepts(canonical, deal, result):
            continue
        rows.append({"price": price(result, asked), "user_net": user_net(result, user_id), "moving": new_part,
                     "fixed": old_fixed, "item": result})
    return rows


def as_deal(deal: dict[str, Any], result: dict[str, Any], human: set[str]) -> dict[str, Any]:
    """The rebuilt three-team deal, carrying the rule it was made under (as ``user_deal_repairs`` marks its deals),
    so accepting it checks it again the same way."""
    out = json.loads(json.dumps(result))
    for key in ("bounded_ai_acceptance", "joiner_team_ids", "search_route", "target_source", "pick_rules"):
        if key in deal and key not in out:
            out[key] = deepcopy(deal[key])
    out["accepted_by_all"] = True
    if out.get("bounded_ai_acceptance"):
        for evaluation in out.get("evaluations") or []:
            if evaluation.get("perspective_team_id") not in human and not evaluation.get("accepted"):
                evaluation["accepted"] = True
                evaluation["decision"] = "accept_bounded_ai_discretion"
                evaluation.setdefault("reasons", []).append("bounded_ai_discretion")
    reasons = deal.get("trade_reasons")
    if reasons:
        names = {str(a.get("label") or a.get("name") or "") for leg in proposal_legs(deal.get("proposal") or {})
                 for a in leg["assets"]} - {str(a.get("label") or a.get("name") or "") for leg in
                                            proposal_legs(out.get("proposal") or {}) for a in leg["assets"]} - {""}
        text = json.dumps(reasons)
        if not any(name in text for name in names):
            out["trade_reasons"] = deepcopy(reasons)  # still true of the new deal (it names nothing that left)
    return out


def multi_alternative(canonical: dict[str, Any], original: dict[str, Any], part: dict[str, Any], user_id: str,
                      seed: int = 7) -> dict[str, Any]:
    """'Anything else?' on one team's part of a three-team deal the finder found."""
    tx = _tx()
    canonical = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
    key = part_key(part["sender"], part["receiver"])
    before = original.get("anything_else") or {}
    rule = exclusion(canonical, part["assets"], part["marked"], _previous(original, key, None).get("rule"))
    anchor = _anchor(original, user_id)
    asked = part["asked"]
    abbrev = tx.team_by_id(canonical, asked)["abbrev"]
    date = (original.get("proposal") or {}).get("date") or (canonical.get("meta") or {}).get("current_date")
    rows = multi_rows(canonical, original, part, rule, user_id, seed=seed, date=date)
    legs = proposal_legs(original.get("proposal") or {})
    old_fixed = [a for leg in legs if (leg["from_team_id"], leg["to_team_id"]) != (part["sender"], part["receiver"])
                 for a in leg["assets"]]
    row = nearest_row(canonical, rows, old_moving=part["assets"], old_fixed=old_fixed,
                      base_price=_anchor_price(anchor, asked, original), base_user=float(anchor["user_net"]),
                      width=band(original, asked), rule=rule)
    if row is None:
        return {"status": "none", "rule": rule, "text": none_text(abbrev, part["asking"])}
    deal = as_deal(original, row["item"], set(canonical["_human_team_ids"]))
    prepared = tx.prepare_ai_trade_candidate(canonical, deal, seed=seed, date=(deal.get("proposal") or {}).get("date"))
    prepared["anything_else"] = {"parts": {**(before.get("parts") or {}), key: {"rule": rule}}, "anchor": anchor}
    return {"status": "found", "candidate": prepared, "rule": rule}
