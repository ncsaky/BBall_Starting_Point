"""'Close, but do you have anything else?' (TRADE-ANYTHING-ELSE; docs/agents/tasks/trade-anything-else.md).

User, 2026-12-11: "say that you're not particularly interested in one asset or multiple assets, but you do like the
aggregate value of it ... close, but I'm not interested in Jamal Shead. Do you have anything else? ... Make sure those
changes don't just swap picks for different years."

Looking at an AI team's offer (trade talks, or a trade the finder found), the user marks pieces coming back as
unwanted. The team searches again with them left out and answers with the package it values about the same: its own
price for the deal (``trade_market.evaluation_price``, its value over its threshold) within ALT_BAND of the one on the
table, legal, and one its own unchanged check accepts. Or it says it has nothing else.

What counts as a different package (``exclusion``, ``breaks_rule``, ``genuinely_different``):
- none of the unwanted pieces;
- no pick or swap right of the same round as an unwanted one, unless it was already in the package and not marked:
  a 2028 second-round pick cannot come back as a 2029 second, or as another team's second;
- at least one new piece (a player, or a pick of another round, or another kind of asset).

The value band keeps the user from fishing for value: an alternative is never more than ALT_BAND better for the
user (in either team's view) than the package it replaces. In talks each ask also costs one of the office's asks for
more (``trade_talks``)."""
from __future__ import annotations

from typing import Any

from . import trade_value_scale as tvs

ALT_BAND = 6.0            # the alternative's price is within this many points of the package's (times the deal scale)
ALT_USER_LOSS = 1.5       # ... and for the user at most this many bands worse (and at most one band better)
ALT_SEARCH_LIMIT = 10     # packages the one-buyer finder returns for the alternatives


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
    ``theirs`` (the pieces the team sends in the package on the table), added to ``previous``:
    {"ids": pieces kept out, "rounds": kinds and rounds of the unwanted picks ('pick:2'), "keep": picks of those rounds
    the user kept (already in the package, not marked)}."""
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
    """What ``team_id`` sends in a two-team proposal."""
    if proposal.get("from_team_id") == team_id:
        return list(proposal.get("from_assets") or [])
    if proposal.get("to_team_id") == team_id:
        return list(proposal.get("to_assets") or [])
    return []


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


def nearest(canonical: dict[str, Any], rows: list[dict[str, Any]], *, theirs: list[dict[str, Any]],
            yours: list[dict[str, Any]], base_price: float, base_user: float, width: float,
            rule: dict[str, Any]) -> dict[str, Any] | None:
    """The row the team values most like the package on the table. Each row: {"price": the team's price for it,
    "user_net": the user's net, "theirs": what the team sends, "yours": what the user sends, "item": anything}. Kept:
    the user's side as it was (only what comes back changes), the rule kept with a new piece, the team's price within
    ``width`` of ``base_price``, and for the user within ``width`` better and ALT_USER_LOSS widths worse than
    ``base_user`` (both teams value it about the same). Nearest price first, then nearest for the user. The caller
    passes only rows the team's own check accepts."""
    best, best_key = None, None
    for index, row in enumerate(rows):
        if not _same_side(row["yours"], yours):
            continue
        if not genuinely_different(canonical, row["theirs"], theirs, rule):
            continue
        gap = float(row["price"]) - base_price
        mine = float(row["user_net"]) - base_user
        if abs(gap) > width or mine > width or mine < -ALT_USER_LOSS * width:
            continue
        key = (abs(gap), abs(float(row["user_net"]) - base_user), index)
        if best_key is None or key < best_key:
            best, best_key = row, key
    return best


def closest(canonical: dict[str, Any], options: list[dict[str, Any]], original: dict[str, Any], partner: str,
            user_id: str, rule: dict[str, Any], anchor: dict[str, float] | None = None) -> dict[str, Any] | None:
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
                  width=band(original, partner), rule=rule)
    return row["item"] if row else None


def _same_side(a: list[dict[str, Any]], b: list[dict[str, Any]]) -> bool:
    return sorted(f"{x.get('kind')}:{_ident(x)}" for x in a) == sorted(f"{x.get('kind')}:{_ident(x)}" for x in b)


def search(canonical: dict[str, Any], user_abbrev: str, user_side: list[dict[str, Any]], partner_abbrev: str,
           rule: dict[str, Any], seed: int, limit: int = ALT_SEARCH_LIMIT) -> list[dict[str, Any]]:
    """The one-buyer finder for the user's side, the partner's packages following ``rule``: candidates its own check
    accepts (raw: not prepared for the screen)."""
    tx = _tx()
    specs = [{"kind": a.get("kind"), "value": _ident(a)} for a in user_side]
    try:
        report = tx.find_trade_for_assets(canonical, user_abbrev, specs, user_abbrev, limit=limit, seed=seed,
                                          buyer_team=partner_abbrev, excluded=rule)
    except (ValueError, KeyError):
        return []
    return list(report.get("candidates") or [])


def finder_alternative(canonical: dict[str, Any], original: dict[str, Any], unwanted_ids: list[str], user_id: str,
                       seed: int = 7) -> dict[str, Any]:
    """'Anything else?' on a trade the finder found (the user selling to one team). Returns
    {"status": "found", "candidate": ..., "rule": ...} or {"status": "none", "text": ...}. A package that was itself
    an answer carries ``anything_else`` (the rule so far and the first package's values): asking again adds to the
    rule and keeps the first package's value as the yardstick, so repeated asks cannot drift in value."""
    tx = _tx()
    proposal = original.get("proposal") or {}
    if proposal.get("transfers"):
        raise ValueError("Ask a three-team deal's teams one at a time in the builder.")
    partner = proposal.get("to_team_id") if proposal.get("from_team_id") == user_id else proposal.get("from_team_id")
    if not partner or user_id not in {proposal.get("from_team_id"), proposal.get("to_team_id")}:
        raise ValueError("That trade does not involve your team.")
    theirs = side_assets(proposal, partner)
    marked = {str(i) for i in unwanted_ids} & {_ident(a) for a in theirs}
    if not marked:
        raise ValueError("Pick what you don't want from their side.")
    before = original.get("anything_else") or {}
    rule = exclusion(canonical, theirs, marked, before.get("rule"))
    anchor = before.get("anchor") or {"price": round(price(original, partner), 3),
                                      "user_net": round(user_net(original, user_id), 3)}
    user_abbrev = tx.team_by_id(canonical, user_id)["abbrev"]
    partner_abbrev = tx.team_by_id(canonical, partner)["abbrev"]
    options = search(canonical, user_abbrev, side_assets(proposal, user_id), partner_abbrev, rule, seed)
    choice = closest(canonical, options, original, partner, user_id, rule, anchor)
    if choice is None:
        return {"status": "none", "rule": rule,
                "text": f"{partner_abbrev} doesn't have anything else that works for them at that value."}
    prepared = tx.prepare_ai_trade_candidate(canonical, choice, seed=seed,
                                             date=(choice.get("proposal") or {}).get("date"))
    prepared["anything_else"] = {"rule": rule, "anchor": anchor}
    return {"status": "found", "candidate": prepared, "rule": rule}
