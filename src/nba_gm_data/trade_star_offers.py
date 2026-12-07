"""Star-priced offers when the user shops one of their own stars (TRADE-USER-FREEDOM, 2026-12-05).

User direction: "As the user you can trade anyone you want, and amazing assets should get amazing assets." The trade
finder's ordinary package search aims packages at a sum of values, so a star drew three role players or a good player
and some rookies, never the return computer teams themselves demand for a star (trade_stars: a comparable player, a top
young player or three real first-round picks). The finder now drops offers below that price
(transactions.user_star_price_issue), and this module builds the packages that meet it, in the two shapes real star
trades take:

- **A centrepiece:** the buyer's own comparable player or top young player, with salary filler.
- **A top young player and a first:** the buyer's best young player (25 or younger, real upside, priced at least
  YOUNG_PIECE_SHARE of the star) with one or two of its real first-round picks. The user approved "a top young player
  plus one pick" as enough to get a star (2026-11-27). The finder accepts this shape too (star_price_issue): a
  superstar such as Wembanyama has no comparable player anywhere.
- **Picks:** three or four of the buyer's real first-round picks (trade_stars.COUNTED_FIRST_VALUE or better), with
  salary filler (the shape of the Gobert, Mitchell and Durant trades).

A franchise cornerstone (trade_stars.is_cornerstone: Edwards, Wembanyama, Cooper Flagg) goes only for the historic
offer: a comparable star, a top young player with two firsts, or five firsts (user, 2026-12-06: three firsts and two
role players for Wembanyama is an offer "SAS should still reject").

Only the user's own sales use it (the seller is a human team), so computer-to-computer trading is unchanged. Every
package still goes through the buyer's ordinary acceptance check; the user decides.
"""
from __future__ import annotations

from itertools import combinations
from typing import Any

CENTERPIECES = 3        # the buyer's best few replacements for the star
YOUNG_PIECES = 2        # the buyer's best few young players
YOUNG_PIECE_SHARE = 0.3 # a young player priced at least this share of the star, with a first, is a star's price
                        # (0.5 before the steeper scale of TRADE-VALUE-SCALE, where shares mean a wider gap)
PICK_SETS = 3           # different sets of firsts tried per buyer
KEEP_BEST = 3           # the buyer's best players (on court) are never used as filler
FILLER_POOL = 10        # the buyer's biggest other salaries considered as filler
FILLER_OPTIONS = 3      # filler groups kept per shape (closest salary first)
SALARY_LOW, SALARY_HIGH = 0.75, 1.25   # a rough salary-matching window; the legality check is the real test
STAR_PRESCREEN_MARGIN = 20.0  # transactions.star_price_candidates skips a package the buyer prices this far above the
                              # star (times trade_value_scale.deal_scale: the margin grows with the star's price)
OLD_FOR_YOUNG_STAR = 30 # a star younger than this is not paid for with a player aged trade_stars.OLD_AGE or older


def _tx():
    from . import transactions
    return transactions


def _young_piece(canonical: dict[str, Any], star: dict[str, Any], player: dict[str, Any]) -> bool:
    from .trade_stars import _age
    tx = _tx()
    values = tx.player_asset_values_by_id(canonical)
    gone, value = values.get(star["id"]) or {}, values.get(player["id"]) or {}
    return (_age(player) <= 25 and float(value.get("on_court_value") or 0.0) >= 60
            and float(value.get("development_upside") or 0.0) >= 12
            and tx._search_market_value(canonical, player, value)
            >= YOUNG_PIECE_SHARE * tx._search_market_value(canonical, star, gone))


def _counts_for(star: dict[str, Any], player: dict[str, Any]) -> bool:
    """A 35-year-old rates close to a 25-year-old star today, but he is not a star's return for him."""
    from .trade_stars import _age, OLD_AGE
    return _age(star) >= OLD_FOR_YOUNG_STAR or _age(player) < OLD_AGE


def star_price_issue(canonical: dict[str, Any], incoming_assets: list[dict[str, Any]],
                     outgoing_assets: list[dict[str, Any]]) -> str | None:
    """Why this return is below a star's price for the stars among the outgoing players, or None: the computer teams'
    own rule (trade_stars), or one star for a top young player and a real first. A franchise cornerstone goes only
    for trade_stars' historic offer. An old player does not pay for a young star (_counts_for)."""
    from .team_planning import asked_out
    from .trade_stars import _players, _star_issue, is_cornerstone, is_star, counted_firsts
    tx = _tx()
    sent = _players(canonical, outgoing_assets)
    if not sent:
        return None
    stars = [p for p in sent if is_star(canonical, p) or is_cornerstone(canonical, p)]
    if stars:
        incoming_assets = [a for a in incoming_assets if a.get("kind") != "player"
                           or all(_counts_for(star, tx.player_by_id(canonical, a.get("id")) or {}) for star in stars)]
    issue = _star_issue(canonical, incoming_assets, sent)
    if not issue:
        return None
    if any(is_cornerstone(canonical, p) and not asked_out(canonical, p["id"]) for p in stars):
        return issue
    arriving = _players(canonical, incoming_assets)
    if (len(stars) == 1 and counted_firsts(canonical, incoming_assets) >= 1
            and any(_young_piece(canonical, stars[0], p) for p in arriving)):
        return None
    return issue


def star_price_packages(canonical: dict[str, Any], buyer: dict[str, Any], seller: dict[str, Any],
                        outgoing_assets: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Packages from ``buyer`` that meet the star price for the star among ``outgoing_assets`` (empty when none of
    them is a star, or more than one is)."""
    from .team_planning import asked_out
    from .trade_stars import (_players, is_cornerstone, is_star, replaces_star, comparable_star, young_centerpiece,
                              counted_firsts, COUNTED_FIRST_VALUE, STAR_FIRSTS, HISTORIC_FIRSTS,
                              HISTORIC_CENTERPIECE_FIRSTS)
    tx = _tx()
    sent = _players(canonical, outgoing_assets)
    stars = [p for p in sent if is_star(canonical, p) or is_cornerstone(canonical, p)]
    if len(stars) != 1:
        return []   # one star at a time; a two-star sale is left to the ordinary search
    star = stars[0]
    # A cornerstone goes only for the historic offer: a comparable star, a top young player with two firsts, or
    # five firsts (trade_stars rule 3).
    historic = is_cornerstone(canonical, star) and not asked_out(canonical, star["id"])
    target_salary = sum(tx.current_salary(tx.contract_for_player(canonical, p["id"])) or 0.0 for p in sent)
    date = (canonical.get("meta") or {}).get("current_date") or tx.CANONICAL_START_DATE
    excluded = tx.recently_traded_player_ids(canonical, date)
    excluded |= {pid for pid, tid in tx.re_trade_hold(canonical, date).items() if tid == buyer["id"]}
    values = tx.player_asset_values_by_id(canonical)
    roster = [p for p in canonical.get("players", []) if p.get("team_id") == buyer["id"]
              and p["id"] not in excluded and not p.get("_inactive_player") and not tx.is_contract_only(p)]
    salary = {p["id"]: tx.current_salary(tx.contract_for_player(canonical, p["id"])) or 0.0 for p in roster}
    on_court = lambda p: float((values.get(p["id"]) or {}).get("on_court_value") or 0.0)
    price = lambda p: tx._search_market_value(canonical, p, values.get(p["id"]) or {})
    best = {p["id"] for p in sorted(roster, key=lambda p: (-on_court(p), p["id"]))[:KEEP_BEST]}

    def fillers(base: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
        """Up to FILLER_OPTIONS groups of zero to two other players bringing the salary near the star's: the closest
        salary first (both teams' cap lines are then most likely met), fewer and lesser players breaking ties."""
        used = {p["id"] for p in base}
        pool = sorted((p for p in roster if p["id"] not in used and p["id"] not in best and salary[p["id"]] > 0),
                      key=lambda p: (-salary[p["id"]], p["id"]))[:FILLER_POOL]
        have = sum(salary[p["id"]] for p in base)
        options = []
        for count in range(0, 3):
            for group in combinations(pool, count):
                total = have + sum(salary[p["id"]] for p in group)
                if target_salary and not (target_salary * SALARY_LOW <= total <= target_salary * SALARY_HIGH):
                    continue
                gap = round(abs(total - target_salary) / 1_000_000)
                options.append((gap, count, sum(on_court(p) for p in group), [p["id"] for p in group], list(group)))
        options.sort(key=lambda item: item[:4])
        return [group for *_, group in options[:FILLER_OPTIONS]]

    def spaced(picks: list[dict[str, Any]], count: int, start: int = 0) -> list[dict[str, Any]]:
        """``count`` firsts from ``picks`` (in order, from ``start``) with no two of the buyer's own in adjacent
        seasons (the Stepien rule the legality check enforces)."""
        chosen: list[dict[str, Any]] = []
        for pick in picks[start:]:
            own = pick.get("original_team_id") == buyer["id"]
            year = int(str(pick.get("season") or "0")[:4] or 0)
            if own and any(c.get("original_team_id") == buyer["id"]
                           and abs(int(str(c.get("season") or "0")[:4] or 0) - year) <= 1 for c in chosen):
                continue
            chosen.append(pick)
            if len(chosen) == count:
                return chosen
        return []

    as_assets = lambda players: [{"kind": "player", "value": p["id"]} for p in players]
    held = tx.re_trade_hold_picks(canonical, date)
    firsts = sorted((pick for pick in tx.tradeable_picks_for_team(canonical, buyer["id"])
                     if int(pick.get("round") or 2) == 1 and held.get(pick["id"]) != buyer["id"]
                     and tx.pick_asset_value(pick, "balanced") >= COUNTED_FIRST_VALUE),
                    key=lambda pick: (tx.pick_asset_value(pick, "balanced"), pick["id"]))
    pick_assets = lambda picks: [{"kind": "pick", "value": pick["id"]} for pick in picks]
    packages: list[list[dict[str, Any]]] = []
    replaces_him = comparable_star if historic else replaces_star
    centerpieces = sorted((p for p in roster if replaces_him(canonical, star, p) and _counts_for(star, p)),
                          key=lambda p: (on_court(p), p["id"]))[:CENTERPIECES]
    for piece in centerpieces:
        for group in fillers([piece]):
            packages.append(as_assets([piece, *group]))
    is_young = young_centerpiece if historic else _young_piece
    young = sorted((p for p in roster if p not in centerpieces and is_young(canonical, star, p)),
                   key=lambda p: (-price(p), p["id"]))[:YOUNG_PIECES]
    for piece in young:
        for count in ((HISTORIC_CENTERPIECE_FIRSTS, HISTORIC_CENTERPIECE_FIRSTS + 1) if historic else (1, 2)):
            chosen = spaced(firsts, count)
            if not chosen:
                continue
            for group in fillers([piece]):
                packages.append([*as_assets([piece, *group]), *pick_assets(chosen)])
    firsts_needed = HISTORIC_FIRSTS if historic else STAR_FIRSTS
    sets = [spaced(firsts, firsts_needed),                              # its least valuable real firsts
            spaced(firsts, firsts_needed + 1),                          # one more first
            spaced(list(reversed(firsts)), firsts_needed)]              # its best firsts
    for pick_set in [chosen for chosen in sets if chosen][:PICK_SETS]:
        if counted_firsts(canonical, [{"kind": "pick", "id": pick["id"]} for pick in pick_set]) < firsts_needed:
            continue
        for group in fillers([]):
            if group or not target_salary:
                packages.append([*as_assets(group), *pick_assets(pick_set)])
    unique, seen = [], set()
    for package in packages:
        key = tuple(sorted(str(a["value"]) for a in package))
        if key not in seen:
            seen.add(key)
            unique.append(package)
    return unique
