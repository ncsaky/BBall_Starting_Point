"""What a computer team must get back before it gives up a star or a core player (TRADE-PRICE, 2026-11-27).

Offer tests on saved test seasons had computer teams selling stars and prized young players for one or two first-round
picks: a good pick is priced as high as the best players, and the older minimum return (transactions.premium_return_issue)
only covers players rated 76.5 on court, or 68 on a competing team. A test season also had New York add a pick to send
Jalen Brunson, one of its three best players, away for a bench guard because the deal cut its luxury tax
(docs/agents/tasks/trade-price.md). The user approved two rules. Both only refuse, and only for computer teams:

1. A star leaves only for a comparable player, a top young player or STAR_FIRSTS first-round picks, and each departing
   star needs a return of his own. A star is one of the STAR_LEAGUE_RANK best players on court today, or
   STAR_YOUNG_AGE or younger and priced at STAR_YOUNG_PRICE or more. A comparable player must also be priced at least
   STAR_COMPARABLE_PRICE_SHARE as high as the star: ratings alone let a deep reserve count as comparable to a prized
   young player (a test season sent Alex Condon away for D'Angelo Russell and two picks).
2. A team does not add a pick to get rid of one of its CORE_TOP best players (rated CORE_MIN_ON_COURT or better) unless
   a comparable player, a top young player or a first-round pick comes back.

Neither covers a player aged OLD_AGE or older, or one with a costly contract or a high injury risk (the older rule's two
exits). Ratings, pick values and the other trade rules are untouched.

Franchise cornerstones (TRADE-USER-FREEDOM, user 2026-12-06). Tests on a fresh save had Minnesota accept three
first-round picks and two role players for Anthony Edwards. The user: players like Edwards, Cunningham, Jokic and
Gilgeous-Alexander "almost never get traded ... they don't want to just sell their franchise cornerstone because
you'll give them 4 firsts, especially when that player will be good for all 4 of those years"; Cooper Flagg is "a
franchise cornerstone, a young one". The real league agrees: the largest pick hauls (Paul George: five firsts and
two swaps; Gobert: four and a swap; Bridges: five) bought players below that tier, and no top-eight player in his
prime has been sold for picks. So:

3. A cornerstone is one of the CORNERSTONE_RANK best players on court among those under OLD_AGE, or a player
   CORNERSTONE_YOUNG_AGE or younger whose potential is CORNERSTONE_POTENTIAL or better (the top of a draft class). A computer team does not trade one
   who has not asked out, except in the rare season its owner would listen (team_planning.owner_listens), and then
   only for a historic offer: a comparable player priced near him, a top young player with
   HISTORIC_CENTERPIECE_FIRSTS firsts, or HISTORIC_FIRSTS firsts. One who has asked out goes for the ordinary star
   price. The human team's finder holds its own cornerstones to the historic offer (trade_star_offers).
4. A franchise icon in that rare season (he is not always a star: Curry at 38) needs a historic offer too:
   an overpay of HISTORIC_ICON_OVERPAY of his value to his team, with ICON_FIRSTS firsts or a real replacement.
"""
from __future__ import annotations

from typing import Any

STAR_LEAGUE_RANK = 30
# No one rated below this on court is a star by rank, however thin the league (a full league's thirtieth best is about
# 70, so this never decides anything there).
STAR_MIN_ON_COURT = 62.0
STAR_YOUNG_AGE = 25
# Prices are on the steeper scale of TRADE-VALUE-SCALE (trade_value_scale; 2026-12-06). Before it the young-star
# price was 80, about the 27th-highest price in a fresh league; 280 is the same standing now. On the old flat scale
# "priced at least 0.8 as high" still let in a much lesser player; on the steep one a player four on-court points
# worse (the ``comparable`` test) is priced about half as high, so the shares are 0.5 for a comparable player and
# 0.35 for a young centerpiece (Gilgeous-Alexander was worth roughly that share of Paul George in 2019).
STAR_YOUNG_PRICE = 280.0
STAR_FIRSTS = 3
STAR_COMPARABLE_PRICE_SHARE = 0.5
YOUNG_CENTERPIECE_PRICE_SHARE = 0.35
CORE_TOP = 3
CORE_MIN_ON_COURT = 62.0
OLD_AGE = 34
COSTLY_CONTRACT_SURPLUS = -16.0
HIGH_HEALTH_RISK = 30.0
# A first-round pick counts only if it is worth something: an unprotected late first is worth about 28 points or more,
# so this leaves out picks whose protections make them a first in name only.
COUNTED_FIRST_VALUE = 20.0
CORNERSTONE_RANK = 10
CORNERSTONE_YOUNG_AGE = 22
CORNERSTONE_POTENTIAL = 84.0
HISTORIC_FIRSTS = 5
HISTORIC_CENTERPIECE_FIRSTS = 2
HISTORIC_ICON_OVERPAY = 0.3
HISTORIC_ICON_MIN_OVERPAY = 30.0
ICON_FIRSTS = 2


_TX = None


def _tx():
    # The module once loaded (SPEED-1202: an import statement here ran several hundred thousand times a month).
    global _TX
    if _TX is None:
        from . import transactions
        _TX = transactions
    return _TX


def _age(player: dict[str, Any]) -> float:
    return float(player.get("display_age", player.get("age")) or 27)


def _on_court(values: dict[str, Any], player_id: str) -> float:
    return float((values.get(player_id) or {}).get("on_court_value") or 0.0)


def comparable(canonical: dict[str, Any], departing: dict[str, Any], arriving: dict[str, Any]) -> bool:
    """The arriving player rates close to the departing one, on court and in the playoffs."""
    values = _tx().player_asset_values_by_id(canonical)
    gone, value = values.get(departing["id"]) or {}, values.get(arriving["id"]) or {}
    return (float(value.get("on_court_value") or 0.0) >= float(gone.get("on_court_value") or 0.0) - 4
            and float(value.get("playoff_value") or 0.0) >= float(gone.get("playoff_value") or 50.0) - 8)


def young_centerpiece(canonical: dict[str, Any], departing: dict[str, Any], arriving: dict[str, Any]) -> bool:
    """The arriving player is young (25 or younger) with real upside, already decent and priced near the departing one."""
    tx = _tx()
    values = tx.player_asset_values_by_id(canonical)
    gone, value = values.get(departing["id"]) or {}, values.get(arriving["id"]) or {}
    return (_age(arriving) <= 25
            and float(value.get("on_court_value") or 0.0) >= max(60, float(gone.get("on_court_value") or 0.0) - 18)
            and float(value.get("development_upside") or 0.0) >= 12
            and tx.market_trade_target_value(arriving, value)
            >= tx.market_trade_target_value(departing, gone) * YOUNG_CENTERPIECE_PRICE_SHARE)


def replaces(canonical: dict[str, Any], departing: dict[str, Any], arriving: dict[str, Any]) -> bool:
    """The arriving player is a real return for the departing one: comparable, or a young centerpiece."""
    return comparable(canonical, departing, arriving) or young_centerpiece(canonical, departing, arriving)


def comparable_star(canonical: dict[str, Any], star: dict[str, Any], arriving: dict[str, Any]) -> bool:
    """The arriving player rates close to the star and is priced near him."""
    if not comparable(canonical, star, arriving):
        return False
    tx = _tx()
    values = tx.player_asset_values_by_id(canonical)
    price = lambda p: tx._search_market_value(canonical, p, values.get(p["id"]) or {})
    return price(arriving) >= STAR_COMPARABLE_PRICE_SHARE * price(star)


def replaces_star(canonical: dict[str, Any], star: dict[str, Any], arriving: dict[str, Any]) -> bool:
    """As ``replaces``, but a comparable player must also be priced near the star."""
    return young_centerpiece(canonical, star, arriving) or comparable_star(canonical, star, arriving)


def _covered(player: dict[str, Any], value: dict[str, Any]) -> bool:
    return (_age(player) < OLD_AGE
            and float(value.get("contract_surplus") or 0.0) > COSTLY_CONTRACT_SURPLUS
            and float(value.get("health_risk") or 0.0) < HIGH_HEALTH_RISK)


def star_bar(canonical: dict[str, Any]) -> float:
    """The on-court value of the league's STAR_LEAGUE_RANK-th best rostered player (infinite in a league too small to
    have a top thirty). Kept until the players or their valuations are replaced."""
    players, valuations = canonical.get("players"), canonical.get("player_asset_valuations")
    memo = canonical.get("_star_bar_memo")
    if memo is not None and memo[0] is players and memo[1] is valuations:
        return memo[2]
    values = _tx().player_asset_values_by_id(canonical)
    ranked = sorted((_on_court(values, p["id"]) for p in players or []
                     if p.get("team_id") and not p.get("_inactive_player")), reverse=True)
    bar = ranked[STAR_LEAGUE_RANK - 1] if len(ranked) > STAR_LEAGUE_RANK else float("inf")
    canonical["_star_bar_memo"] = (players, valuations, bar)
    return bar


def is_star(canonical: dict[str, Any], player: dict[str, Any]) -> bool:
    tx = _tx()
    value = tx.player_asset_values_by_id(canonical).get(player["id"]) or {}
    if not value or not _covered(player, value):
        return False
    if float(value.get("on_court_value") or 0.0) >= max(STAR_MIN_ON_COURT, star_bar(canonical)):
        return True
    return _age(player) <= STAR_YOUNG_AGE and tx._search_market_value(canonical, player, value) >= STAR_YOUNG_PRICE


def cornerstone_bar(canonical: dict[str, Any]) -> float:
    """The on-court value of the league's CORNERSTONE_RANK-th best player among those the rules cover (under OLD_AGE,
    no costly contract, no high injury risk); infinite in a league too small. Kept like star_bar."""
    players, valuations = canonical.get("players"), canonical.get("player_asset_valuations")
    memo = canonical.get("_cornerstone_bar_memo")
    if memo is not None and memo[0] is players and memo[1] is valuations:
        return memo[2]
    tx = _tx()
    values = tx.player_asset_values_by_id(canonical)
    ranked = sorted((_on_court(values, p["id"]) for p in players or []
                     if p.get("team_id") and not p.get("_inactive_player") and not tx.goat_exception_player(p)
                     and values.get(p["id"]) and _covered(p, values[p["id"]])), reverse=True)
    bar = ranked[CORNERSTONE_RANK - 1] if len(ranked) > STAR_LEAGUE_RANK else float("inf")
    canonical["_cornerstone_bar_memo"] = (players, valuations, bar)
    return bar


def is_cornerstone(canonical: dict[str, Any], player: dict[str, Any]) -> bool:
    """A player a franchise is built around: one of the league's best players on court who is not yet old, or a very
    young player with the potential of the top of a draft class."""
    tx = _tx()
    value = tx.player_asset_values_by_id(canonical).get(player["id"]) or {}
    if not value or not _covered(player, value) or tx.goat_exception_player(player):
        return False
    if _age(player) <= CORNERSTONE_YOUNG_AGE and float(player.get("potential") or 0.0) >= CORNERSTONE_POTENTIAL:
        return True
    return float(value.get("on_court_value") or 0.0) >= max(STAR_MIN_ON_COURT, cornerstone_bar(canonical))


def historic_icon_offer(canonical: dict[str, Any], icon: dict[str, Any], incoming_assets: list[dict[str, Any]],
                        net: float, outgoing_value: float) -> bool:
    """The offer an owner would hear for a franchise icon in his rare listening season: a large overpay in the
    team's own values, carrying real firsts or a real replacement."""
    if net < max(HISTORIC_ICON_MIN_OVERPAY, HISTORIC_ICON_OVERPAY * outgoing_value):
        return False
    return (counted_firsts(canonical, incoming_assets) >= ICON_FIRSTS
            or any(replaces(canonical, icon, p) for p in _players(canonical, incoming_assets)))


def counted_firsts(canonical: dict[str, Any], assets: list[dict[str, Any]]) -> int:
    """Different first-round picks among the assets that are worth at least COUNTED_FIRST_VALUE."""
    tx = _tx()
    found = 0
    for pick_id in {a.get("id") for a in assets if a.get("kind") == "pick"}:
        pick = tx.pick_by_id(canonical, pick_id) or {}
        if pick.get("round") == 1 and tx.pick_asset_value(pick, "balanced") >= COUNTED_FIRST_VALUE:
            found += 1
    return found


def _players(canonical: dict[str, Any], assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    tx = _tx()
    found = (tx.player_by_id(canonical, a.get("id")) for a in assets if a.get("kind") == "player")
    return [player for player in found if player]


def _best_players(canonical: dict[str, Any], team_id: str) -> set[str]:
    tx = _tx()
    values = tx.player_asset_values_by_id(canonical)
    rows = tx._search_team_rows(canonical, team_id)
    roster = [p for p in (canonical.get("players", []) if rows is None else rows)
              if p.get("team_id") == team_id and not p.get("_inactive_player")]
    ranked = sorted(roster, key=lambda p: (-_on_court(values, p["id"]), p["id"]))
    return {p["id"] for p in ranked[:CORE_TOP]}


def _star_issue(canonical, incoming_assets, outgoing, team_id=None):
    """``team_id``: the computer team sending the players; None for the human team's own sale (its finder), where a
    cornerstone is always open to a historic offer because the user is the one asking."""
    stars = [p for p in outgoing if is_star(canonical, p) or is_cornerstone(canonical, p)]
    if not stars:
        return None
    from .team_planning import asked_out, owner_listens
    values = _tx().player_asset_values_by_id(canonical)
    spare = _players(canonical, incoming_assets)
    firsts = counted_firsts(canonical, incoming_assets)
    by_weakest = lambda: sorted(spare, key=lambda p: (_on_court(values, p["id"]), p["id"]))
    # The best star first; each takes the weakest arrival that replaces him, so a better one stays for the next.
    for star in sorted(stars, key=lambda p: (-_on_court(values, p["id"]), p["id"])):
        name = star.get("name", "This player")
        if is_cornerstone(canonical, star) and not asked_out(canonical, star["id"]):
            if team_id is not None and not owner_listens(canonical, team_id, star["id"]):
                return f"{name} is a franchise cornerstone who has not asked out; the team is not trading him."
            match = next((p for p in by_weakest() if comparable_star(canonical, star, p)), None)
            young = next((p for p in by_weakest() if young_centerpiece(canonical, star, p)), None)
            if match is not None:
                spare.remove(match)
            elif young is not None and firsts >= HISTORIC_CENTERPIECE_FIRSTS:
                spare.remove(young)
                firsts -= HISTORIC_CENTERPIECE_FIRSTS
            elif firsts >= HISTORIC_FIRSTS:
                firsts -= HISTORIC_FIRSTS
            else:
                return (f"{name} is a franchise cornerstone: it takes a comparable star, a top young player with two "
                        "first-round picks, or five first-round picks.")
            continue
        match = next((p for p in by_weakest() if replaces_star(canonical, star, p)), None)
        if match is not None:
            spare.remove(match)
        elif firsts >= STAR_FIRSTS:
            firsts -= STAR_FIRSTS
        else:
            return (f"{name} is a star: it takes a comparable player, a top young player "
                    "or three first-round picks.")
    return None


def _pay_to_move_issue(canonical, team_id, incoming_assets, outgoing_assets, outgoing):
    if not any(a.get("kind") in {"pick", "pick_swap"} for a in outgoing_assets):
        return None
    if counted_firsts(canonical, incoming_assets):
        return None
    values = _tx().player_asset_values_by_id(canonical)
    arriving = _players(canonical, incoming_assets)
    best = None
    for player in outgoing:
        value = values.get(player["id"]) or {}
        if float(value.get("on_court_value") or 0.0) < CORE_MIN_ON_COURT or not _covered(player, value):
            continue
        best = _best_players(canonical, team_id) if best is None else best
        if player["id"] in best and not any(replaces(canonical, player, p) for p in arriving):
            return (f"The team will not add a pick to give away {player.get('name', 'this player')}, "
                    "one of its three best players.")
    return None


#: PASS1-1213 (the Clippers called the user about Keaton Wagler, a franchise cornerstone their own trade check would
#: never let go, and refused every offer). What a computer team's trade check will do with one of its players, read
#: before anyone makes an offer: "open" (the ordinary rules, a star's price included), "historic" (a cornerstone or a
#: franchise icon in the rare season his owner would listen: only a historic offer) or "unavailable" (a cornerstone or
#: icon who has not asked out, in any other season: every return is refused). The same rules as ``_star_issue`` and
#: the icon refusal in transactions.evaluate_trade_for_team; nothing here changes what a team accepts.
STANCE_OPEN, STANCE_HISTORIC, STANCE_UNAVAILABLE = "open", "historic", "unavailable"
_COUNT_WORDS = {1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six"}


def historic_terms(why: str) -> str:
    """The historic offer, in plain words."""
    if why == "icon":
        return (f"far more than his value, with {_COUNT_WORDS.get(ICON_FIRSTS, ICON_FIRSTS)} first-round picks or a "
                "real replacement")
    return (f"a comparable star, a top young player with {_COUNT_WORDS.get(HISTORIC_CENTERPIECE_FIRSTS)} first-round "
            f"picks, or {_COUNT_WORDS.get(HISTORIC_FIRSTS, HISTORIC_FIRSTS)} first-round picks")


def sale_stance(canonical: dict[str, Any], team_id: str | None, player: dict[str, Any] | None) -> dict[str, Any]:
    """{'stance': open | historic | unavailable, 'why': None | 'cornerstone' | 'icon', 'terms': the historic offer in
    words or ''} for a computer team's player. Human teams' players are always open (the user decides)."""
    open_ = {"stance": STANCE_OPEN, "why": None, "terms": ""}
    if not player or not team_id or team_id in (canonical.get("_human_team_ids") or ()):
        return open_
    try:
        from .team_planning import asked_out, franchise_icon_kept, owner_listens
        player_id = player.get("id")
        if franchise_icon_kept(canonical, team_id, player_id):
            why = "icon"
        elif is_cornerstone(canonical, player) and not asked_out(canonical, player_id):
            why = "cornerstone"
        else:
            return open_
        if owner_listens(canonical, team_id, player_id):
            return {"stance": STANCE_HISTORIC, "why": why, "terms": historic_terms(why)}
        return {"stance": STANCE_UNAVAILABLE, "why": why, "terms": ""}
    except Exception:  # noqa: BLE001 - a league without valuations or the planning view (test fixtures): open
        return open_


def stance_words(stance: dict[str, Any], name: str, abbrev: str) -> str:
    """The stance in one plain sentence (empty for an open player)."""
    if stance.get("stance") == STANCE_UNAVAILABLE:
        what = "the face of the franchise" if stance.get("why") == "icon" else "a franchise cornerstone"
        return f"{name} is {what}. {abbrev} won't trade him unless he asks out."
    if stance.get("stance") == STANCE_HISTORIC:
        return f"{abbrev} would move {name} only for a historic offer: {stance['terms']}."
    return ""


def value_line_refusal(evaluation: dict[str, Any] | None) -> str | None:
    """PASS1-1213: a value meter must never read as a yes. When a team's evaluation clears its value line but the team
    still refuses (a franchise cornerstone or icon, a star's price, a core it is keeping, its roster plan, a trade
    rule), the refusal's own reason; else None. For screens that draw the value margin next to the verdict."""
    if not evaluation or evaluation.get("accepted"):
        return None
    try:
        margin = float(evaluation.get("net_value")) - float(evaluation.get("acceptance_threshold") or 0.0)
    except (TypeError, ValueError):
        return None
    if margin < 0:
        return None
    for reason in evaluation.get("decision_reasons") or evaluation.get("reasons") or []:
        text = str(reason or "").strip()
        if text and not text.lower().startswith("net value"):
            return text.removeprefix("Core commitment: ").strip()
    return "The value is there, but the team still says no."


def return_issue(canonical: dict[str, Any], team_id: str, incoming_assets: list[dict[str, Any]],
                 outgoing_assets: list[dict[str, Any]]) -> str | None:
    """Why a computer team refuses this return for the players it sends, or None. The caller skips human teams."""
    outgoing = _players(canonical, outgoing_assets)
    if not outgoing:
        return None
    return (_star_issue(canonical, incoming_assets, outgoing, team_id)
            or _pay_to_move_issue(canonical, team_id, incoming_assets, outgoing_assets, outgoing))
