"""Redirect an incoming player (PASS2-1213, second priority, item 2).

The user has a deal on the table and does not want one of the players coming to them (the user's case: Minnesota's
offer of Donte DiVincenzo, Jaden Ivey and Joan Beringer for Vince Williams Jr., Feb 3 2031). This search routes that
player from his current team straight to a third team in the same transaction. Everything else in the deal stays as
it was; only the selected player's destination and the third team's part are new.

For each team that could take him it builds the three-team version and runs the normal whole-deal check (legality,
and every computer team's own acceptance, the original partner included):

1. **Salary relief, nothing else back**: the third team takes him and sends the user only a nominal piece (its cheapest
   second or a small swap right, the same nominal return ``multi_team_trades.absorber_return`` uses; a team with a full
   roster sends its least useful minimum-salary player). In a multi-team trade every team must send something, so a
   nominal piece is always there. Shown as **takes him cheaply**.
2. **A better return**: when the third team still accepts with room to spare, its best single pick or player the user
   values more is tried, best first; the first one it accepts is the **best credible return** (**offers value**).
3. **Compensation**: when the third team says no, the user's cheapest picks that cover its price (the absorber's own
   price, ``multi_team_trades.payment_picks``) are tried. Never added silently: the result names each pick as the
   cost (**requires compensation**).

No other asset of the user's or the original partner's is ever added, and no general package search runs (it adds
sweeteners). Each result shows the user's salary and roster change against the deal on the table, the exact cost and
return, and every team's verdict. Pure: deal in, ranked routes out; nothing is written.
"""
from __future__ import annotations

import time
from copy import deepcopy
from typing import Any

from .trade_pick_years import _ident, _spec_legs, _swap_grants, deal_legs, deal_rules, full_check, moved_text, STALE_MARKERS

MAX_CHECKS = 90          # whole-deal checks per search (about 15-25 ms each on a developed save)
UPGRADE_TRIES = 2        # better returns tried per kind (pick, player) for each keen team
UPGRADE_TEAMS = 5        # the keenest teams (most room above their price) asked for a better return
UPGRADE_POOL = 8         # of its assets closest to what it could afford
NOMINAL_MAX = 25.0       # a nominal return is worth less than this to the league (a full second is about 15-24)
OFFER_MARGIN = 3.0       # a team this far above its price is asked for a better return
RESULTS_PER_KIND = 3     # routes shown per group (salary relief with no player back; a player back)


def _tx():
    from . import transactions
    return transactions


def _salary(canonical, player_id, season=None) -> float:
    tx = _tx()
    contract = tx.contract_for_player(canonical, player_id)
    if season is None:
        return float(tx.current_salary(contract) or 0.0)
    return float(tx.contract_salary_for_trade_season(contract, season) or 0.0)


def _next_season(season: str) -> str:
    start = int(str(season).split("-")[0]) + 1
    return f"{start}-{str(start + 1)[-2:]}"


def user_effect(canonical: dict[str, Any], legs: list[dict[str, Any]], user_id: str) -> dict[str, Any]:
    """What the deal does to the user's payroll (this season and next) and roster count."""
    season = str((canonical.get("meta") or {}).get("active_season"))
    following = _next_season(season)
    incoming = [a["id"] for leg in legs if leg["to_team_id"] == user_id for a in leg["assets"] if a["kind"] == "player"]
    outgoing = [a["id"] for leg in legs if leg["from_team_id"] == user_id for a in leg["assets"] if a["kind"] == "player"]
    roster = sum(1 for p in canonical.get("players") or [] if p.get("team_id") == user_id and not p.get("_inactive_player"))
    return {"salary_in": round(sum(_salary(canonical, p) for p in incoming)),
            "salary_out": round(sum(_salary(canonical, p) for p in outgoing)),
            "net_salary": round(sum(_salary(canonical, p) for p in incoming) - sum(_salary(canonical, p) for p in outgoing)),
            "net_salary_next": round(sum(_salary(canonical, p, following) for p in incoming)
                                     - sum(_salary(canonical, p, following) for p in outgoing)),
            "roster_after": roster + len(incoming) - len(outgoing), "roster_now": roster,
            "players_in": incoming, "players_out": outgoing}


def _label(canonical, asset) -> str:
    tx = _tx()
    kind, ident = asset["kind"], _ident(asset)
    if kind == "player":
        return (tx.player_by_id(canonical, ident) or {}).get("name") or ident
    if kind == "pick":
        return tx.pick_label(canonical, tx.pick_by_id(canonical, ident) or {}).split("\n")[0]
    swap = tx.pick_swap_by_id(canonical, ident) or {}
    return str(swap.get("label") or ident).split("\n")[0]


def _value(canonical, asset, team_id) -> float:
    tx = _tx()
    return float(tx.package_value_for_team(canonical, [{"kind": asset["kind"], "id": _ident(asset)}], team_id))


def league_value_inputs(canonical, user_id):
    """What ``league_value`` reads, worked out once per search (kept on the search's own copy of the league)."""
    tx = _tx()
    from .trade_pick_years import _phase_counts
    return _phase_counts(canonical, user_id), tx.player_asset_values_by_id(canonical)


def league_value(canonical, asset, user_id) -> float:
    """What the rest of the league thinks an asset is worth: a pick or swap right at the average of every computer
    team's own price for it, a player at the league's valuation of him. Costs and returns are ranked and shown by this
    (Washington, the user's team, has no front office of its own: the GM is the user)."""
    tx = _tx()
    from .trade_pick_years import league_pick_value
    phases, players = canonical.get("_league_value_inputs") or league_value_inputs(canonical, user_id)
    ident = _ident(asset)
    if asset["kind"] == "pick":
        return league_pick_value(canonical, ident, user_id, phases)
    if asset["kind"] == "player":
        player = tx.player_by_id(canonical, ident) or {}
        return float(tx.valuation_or_fallback(players, ident, player).get("player_value") or 0.0)
    swap = tx.pick_swap_by_id(canonical, ident) or {}
    total = sum(phases.values()) or 1
    return sum(n * float(tx.pick_swap_asset_value(canonical, swap, phase)) for phase, n in phases.items()) / total


def _evaluation(result, team_id):
    return next((e for e in result.get("evaluations") or [] if e.get("perspective_team_id") == team_id), {}) or {}


def _upgrade_pool(canonical, third_id, user_id, used, afford):
    """The third team's single assets it could plausibly part with for him, best for the user first: its picks and
    swap rights, and players outside its core who play little, priced by the third team at or under ``afford``."""
    tx = _tx()
    from .team_planning import core_commitment
    rows = []
    for pick in tx.tradeable_picks_for_team(canonical, third_id):
        if f"pick:{pick['id']}" not in used:
            rows.append({"kind": "pick", "id": pick["id"]})
    for swap in tx.tradeable_pick_swaps_for_team(canonical, third_id):
        if f"pick_swap:{swap['id']}" not in used:
            rows.append({"kind": "pick_swap", "id": swap["id"]})
    for player in canonical.get("players") or []:
        if (player.get("team_id") != third_id or player.get("_inactive_player") or f"player:{player['id']}" in used
                or core_commitment(canonical, third_id, player["id"]) or tx.effectively_untouchable(canonical, player)
                or tx.goat_exception_player(player)):  # AGENTS.md rule 11
            continue
        rows.append({"kind": "player", "id": player["id"]})
    priced = []
    for asset in rows:
        cost = _value(canonical, asset, third_id)
        if cost <= afford:
            priced.append((league_value(canonical, asset, user_id), cost, asset))
    priced.sort(key=lambda r: (-r[0], r[1], r[2]["id"]))
    return priced[:UPGRADE_POOL]


def nominal_return(canonical, third_id, user_id, used, mover_salary=None):
    """The third team's nominal piece back (every team in a multi-team deal must send something): the absorber's own
    nominal return (``multi_team_trades.absorber_return``: its cheapest second or a small swap right, or with a full
    roster its least useful minimum-salary player). When that finds nothing: a small pick if its roster has room, else
    its least useful player outside the rotation who earns no more than the player it takes."""
    tx = _tx()
    from .multi_team_trades import (absorber_return, facilitator_return_options, ROSTER_LIMIT, _team_players)
    from .team_planning import core_commitment
    option = absorber_return(canonical, third_id, user_id, set(used), NOMINAL_MAX)
    if option is not None:
        return option
    players = _team_players(canonical, third_id)
    if len(players) < ROSTER_LIMIT:
        for row in facilitator_return_options(canonical, third_id, user_id, set(used)):
            if row["asset"]["kind"] != "player" and row["value"] < NOMINAL_MAX:
                return row
    values = tx.player_asset_values_by_id(canonical)
    cap = float(mover_salary or 0.0)
    spare = [p for p in players if f"player:{p['id']}" not in used
             and (tx.current_salary(tx.contract_for_player(canonical, p['id'])) or 0) <= max(cap, 3_000_000)
             and tx.display_minutes_projection(p) < 12.0 and not core_commitment(canonical, third_id, p['id'])
             and not tx.effectively_untouchable(canonical, p) and not tx.goat_exception_player(p)]
    if not spare:
        return None
    player = min(spare, key=lambda p: (float(tx.valuation_or_fallback(values, p['id'], p).get('player_value') or 0), p['id']))
    return {"asset": {"kind": "player", "value": player["id"]}, "rules": []}


def payment_options(canonical, user_id, third_id, need, used, limit=2):
    """The user's cheapest plain picks the third team values at ``need`` or more, cheapest for the user first: one
    pick, else two seconds. Picks tied to a swap, a protection or collateral are never used (moving them would break
    the obligation)."""
    tx = _tx()
    from .trade_pick_years import condition_key, _phase
    phase = _phase(canonical, third_id)
    plain = [p for p in tx.tradeable_picks_for_team(canonical, user_id)
             if f"pick:{p['id']}" not in used and condition_key(canonical, p) is not None and not condition_key(canonical, p)[2]]
    priced = sorted(((tx.pick_asset_value(p, phase), league_value(canonical, {"kind": "pick", "id": p["id"]}, user_id), p["id"])
                     for p in plain), key=lambda r: (r[1], r[2]))
    out = [[pid] for theirs, _mine, pid in priced if theirs >= need][:limit]
    if len(out) < limit:
        seconds = [r for r in priced if int((tx.pick_by_id(canonical, r[2]) or {}).get("round") or 0) == 2]
        pairs = sorted(((a[1] + b[1], [a[2], b[2]]) for i, a in enumerate(seconds) for b in seconds[i + 1:]
                        if a[0] + b[0] >= need), key=lambda r: (r[0], r[1]))
        out += [ids for _cost, ids in pairs[:limit - len(out)]]
    return sorted(out, key=lambda ids: (sum(league_value(canonical, {"kind": "pick", "id": i}, user_id) for i in ids), ids))


def own_verdict(canonical: dict[str, Any], legs: list[dict[str, Any]], team_id: str, *, seed: int = 1,
                date: str | None = None, config: dict[str, Any] | None = None,
                cache: dict | None = None) -> tuple[bool, float]:
    """One team's own answer to a multi-team route (accepted, margin over its price), as the whole-deal check would
    give it: a team's verdict reads only what it sends and receives (``trade_pick_years.team_verdict``). ``legs``:
    [{from_team_id, to_team_id, assets: [{kind, id}]}]; ``canonical`` already carries the transaction context."""
    tx = _tx()
    from types import SimpleNamespace
    from .trade_pick_years import team_verdict
    cache = {} if cache is None else cache
    config = config or tx.default_transaction_model_config()

    def norm(owner, asset):
        key = (owner, f"{asset['kind']}:{_ident(asset)}")
        if key not in cache:
            cache[key] = tx.normalize_assets(canonical, tx.team_by_id(canonical, owner),
                                             [{"kind": asset["kind"], "value": _ident(asset)}])[0]
        return dict(cache[key])

    probe = [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
              "assets": [norm(leg["from_team_id"], a) for a in leg["assets"]]} for leg in legs]
    proposal = SimpleNamespace(id="redirect_probe", date=date, transfers=probe, format="multi_team_v1",
                               team_ids=tx.trade_team_ids(SimpleNamespace(transfers=probe)))
    try:
        ok, evaluation = team_verdict(canonical, proposal, team_id, seed, config)
    except (ValueError, KeyError, TypeError):
        return False, -99.0
    return ok, float(evaluation.net_value) - float(evaluation.acceptance_threshold)


def find_redirects(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, player_id: str, *, seed: int = 1,
                   date: str | None = None, max_checks: int = MAX_CHECKS) -> dict[str, Any]:
    """Routes that send ``player_id`` (coming to the user in ``deal``) straight to a third team. Returns
    {"status": found | none | stale | not_incoming | partner_refuses, "routes": [...], "original": ..., "search": ...}."""
    started = time.perf_counter()
    tx = _tx()
    from . import trade_targets as tt
    canonical = tx.with_transaction_context(canonical)
    canonical = {**canonical, "_human_team_ids": sorted(set(canonical.get("_human_team_ids") or []) | {user_id})}
    canonical["_league_value_inputs"] = league_value_inputs(canonical, user_id)
    date = date or (deal.get("proposal") or {}).get("date") or (canonical.get("meta") or {}).get("current_date")
    config = tx.default_transaction_model_config()
    names = {t["id"]: t.get("abbrev") for t in canonical.get("teams") or []}
    rules = deal_rules(deal)
    grants = _swap_grants(deal)
    legs = [{**leg, "assets": [{"kind": "pick", "id": grants[a["id"]]} if a["kind"] == "pick_swap" and a["id"] in grants
                               else a for a in leg["assets"]]} for leg in deal_legs(deal)]
    checks = {"full": 0, "notes": [], "info": []}

    def finish(payload):
        # notes: the search stopped short (the page says so); info: how it works by design (reports only).
        payload["search"] = {"full_checks": checks["full"], "team_checks": checks.get("screens", 0),
                             "limited": bool(checks["notes"]), "notes": checks["notes"], "info": checks["info"],
                             "seconds": round(time.perf_counter() - started, 3)}
        return payload

    sender = next((leg["from_team_id"] for leg in legs if leg["to_team_id"] == user_id
                   and any(a["kind"] == "player" and a["id"] == player_id for a in leg["assets"])), None)
    name = (tx.player_by_id(canonical, player_id) or {}).get("name") or player_id
    if sender is None:
        return finish({"status": "not_incoming", "text": f"{name} isn't coming to you in this deal."})
    multi = bool((deal.get("proposal") or deal).get("transfers"))
    try:
        original = full_check(canonical, _spec_legs(legs), rules, multi=multi, user_id=user_id, seed=seed, date=date,
                              deal=deal)
    except (ValueError, KeyError, TypeError) as exc:
        return finish({"status": "stale", "text": moved_text(canonical, legs), "issues": [str(exc)]})
    checks["full"] += 1
    issues = (original.get("legality") or {}).get("issues") or []
    if any(any(m in issue for m in STALE_MARKERS) for issue in issues):
        return finish({"status": "stale", "text": moved_text(canonical, legs), "issues": issues})
    base = deepcopy(legs)
    for leg in base:
        if leg["from_team_id"] == sender and leg["to_team_id"] == user_id:
            leg["assets"] = [a for a in leg["assets"] if not (a["kind"] == "player" and a["id"] == player_id)]
    base = [leg for leg in base if leg["assets"]]
    in_deal = set(tx.trade_team_ids(_shape(legs)))
    before = user_effect(canonical, legs, user_id)
    head = {"player_id": player_id, "player": name, "from_team_id": sender, "from_team": names.get(sender),
            "original": {"accepted": bool(original.get("_ok")), "user": before,
                         "partner_accepts": bool(_evaluation(original, sender).get("accepted"))}}
    if not head["original"]["partner_accepts"]:
        # The partner's answer reads only what it sends and gets, which a reroute leaves as it is: no route can work.
        return finish({**head, "status": "partner_refuses", "routes": [], "no_suitor": {},
                       "text": f"{names.get(sender)} doesn't take this deal as it stands, so no reroute can work."})

    salary = _salary(canonical, player_id)
    season = str((canonical.get("meta") or {}).get("active_season") or tx.CANONICAL_SEASON)
    tax_line = tx.cap_lines_for_season(season)["tax_line"]
    used_base = tx.proposal_asset_identity_keys({"proposal": {"transfers": legs}})
    tally = {"over_tax": [], "nothing_to_send": [], "turned_down": [], "too_dear": [], "partner_balks": []}
    candidates = []
    for team in canonical.get("teams") or []:
        tid = team["id"]
        if tid in in_deal or tid in canonical["_human_team_ids"]:
            continue
        if tx.team_current_salary_total(canonical, tid) + salary > tax_line:
            tally["over_tax"].append(names.get(tid))
            continue
        try:
            prior = tt.quick_net(canonical, tid, [{"kind": "player", "id": player_id}], [], config)
        except Exception:  # noqa: BLE001 - ordering only
            prior = 0.0
        candidates.append((-prior, tid))
    candidates.sort()

    def check(route_legs, route_rules):
        checks["full"] += 1
        try:
            return full_check(canonical, _spec_legs(route_legs), route_rules, multi=True, user_id=user_id, seed=seed,
                              date=date, deal={})
        except (ValueError, KeyError, TypeError):
            return None

    normalized: dict[tuple[str, str], dict[str, Any]] = {}

    def screen(route_legs, route_rules, third):
        """The third team's own verdict (accepted, margin): only its own flows decide it (``own_verdict``). A route
        carrying a new swap rule is checked in full instead."""
        checks["screens"] = checks.get("screens", 0) + 1
        if route_rules != rules:
            result = check(route_legs, route_rules)
            mine = _evaluation(result or {}, third)
            return bool(mine.get("accepted")), float(mine.get("net_value") or -99) - float(mine.get("acceptance_threshold") or 0)
        return own_verdict(canonical, route_legs, third, seed=seed, date=date, config=config, cache=normalized)

    # Phase 1: each third team's own answer to the nominal route, then a better return from the keenest few, or your
    # payment (each a check of that team's own evaluation only).
    options, keen = [], []
    for _prior, third in candidates:
        nominal = nominal_return(canonical, third, user_id, used_base, salary)
        if nominal is None:
            tally["nothing_to_send"].append(names.get(third))
            continue
        moved = base + [{"from_team_id": sender, "to_team_id": third, "assets": [{"kind": "player", "id": player_id}]}]
        back = {"kind": nominal["asset"]["kind"], "id": _ident(nominal["asset"])}
        nominal_rules = rules + deepcopy(nominal.get("rules") or [])
        route = moved + [{"from_team_id": third, "to_team_id": user_id, "assets": [back]}]
        ok, margin = screen(route, nominal_rules, third)
        used = used_base | {f"{back['kind']}:{back['id']}"}
        cheap = {"kind": "takes_cheaply", "legs": route, "rules": nominal_rules, "returns": [back], "cost": [],
                 "third": third}
        if ok:
            options.append(cheap)
            if margin >= OFFER_MARGIN:
                keen.append((-margin, third, moved, back, used, cheap))
            continue
        # Compensation: the user's cheapest plain picks that cover the third team's price, named as the cost.
        payments = payment_options(canonical, user_id, third, -margin + 1.0, used)
        if not payments:
            tally["too_dear"].append(names.get(third))
            continue
        for ids in payments:
            paid = moved + [{"from_team_id": user_id, "to_team_id": third,
                             "assets": [{"kind": "pick", "id": i} for i in ids]},
                            {"from_team_id": third, "to_team_id": user_id, "assets": [back]}]
            if screen(paid, nominal_rules, third)[0]:
                options.append({"kind": "requires_compensation", "legs": paid, "rules": nominal_rules, "third": third,
                                "returns": [back], "cost": [{"kind": "pick", "id": i} for i in ids]})
                break
        else:
            tally["turned_down"].append(names.get(third))
    keen.sort(key=lambda row: (row[0], row[1]))
    if len(keen) > UPGRADE_TEAMS:
        checks["info"].append(f"Better returns were asked of the {UPGRADE_TEAMS} keenest of {len(keen)} teams "
                               "with room to spare; the others are shown taking him cheaply.")
    for neg_margin, third, moved, back, used, cheap in keen[:UPGRADE_TEAMS]:
        afford = -neg_margin + _value(canonical, back, third)
        floor = league_value(canonical, back, user_id) + 0.5
        pool = _upgrade_pool(canonical, third, user_id, used, afford)
        found = []
        for want_player in (False, True):  # the best pick (no player back), then the best player
            tried = 0
            for user_value, _cost, asset in pool:
                if (asset["kind"] == "player") != want_player:
                    continue
                if tried >= UPGRADE_TRIES or user_value <= floor:
                    break
                tried += 1
                better = moved + [{"from_team_id": third, "to_team_id": user_id, "assets": [asset]}]
                if screen(better, rules, third)[0]:
                    found.append({"kind": "offers_value", "legs": better, "rules": rules, "returns": [asset],
                                  "cost": [], "third": third, "fallback": cheap})
                    break
        if found:
            options.remove(cheap)
            options += found

    order = {"offers_value": 0, "takes_cheaply": 1, "requires_compensation": 2}

    def group(option):
        return "player_back" if any(a["kind"] == "player" for a in option["returns"]) else "salary_relief"

    def rank(option):
        returns = sum(league_value(canonical, a, user_id) for a in option["returns"])
        cost = sum(league_value(canonical, a, user_id) for a in option["cost"])
        money = sum(_salary(canonical, _ident(a)) for a in option["returns"] if a["kind"] == "player")
        return (group(option) != "salary_relief", order[option["kind"]], cost, -returns, money,
                names.get(option["third"]) or "")

    options.sort(key=rank)
    # Phase 2: the whole-deal check (legality, the original partner and every team), best first, until each group
    # (salary relief with no player back; a player back) has its few routes. A route the whole deal refuses is
    # dropped (that team's nominal route may stand instead).
    routes, confirmed = [], {"salary_relief": 0, "player_back": 0}
    queue = list(options)
    while queue:
        option = queue.pop(0)
        if confirmed[group(option)] >= RESULTS_PER_KIND:
            continue
        if checks["full"] >= max_checks:
            checks["notes"].append(f"Stopped after {max_checks} whole-deal checks.")
            break
        result = check(option["legs"], option["rules"])
        if result is not None and result.get("_ok"):
            routes.append({**_route(canonical, {**option, "result": result}, option["third"], user_id, sender, names,
                                    before), "group": group(option)})
            confirmed[group(option)] += 1
            continue
        if result is not None and not _evaluation(result, sender).get("accepted"):
            tally["partner_balks"].append(names.get(option["third"]))
        fallback = option.get("fallback")
        if fallback and not any(o is fallback for o in queue) and not any(
                r["team_id"] == option["third"] for r in routes):
            queue.append(fallback)
            queue.sort(key=rank)
    kept = routes  # already in rank order: salary relief first, then a player back; within each, kind then value
    counts = {k: sum(1 for o in options if o["kind"] == k) for k in order}
    status = "found" if kept else "none"
    payload = {**head, "status": status, "routes": kept,
               "counts": counts,
               "no_suitor": {k: sorted(v) for k, v in tally.items() if v}}
    if not kept:
        payload["text"] = (f"No team will take {name} in this deal: "
                           + "; ".join(f"{len(v)} {_why(k)}" for k, v in tally.items() if v) + ".")
    return finish(payload)


def _why(key: str) -> str:
    return {"over_tax": "would go over the tax", "nothing_to_send": "have nothing small to send back",
            "turned_down": "turned it down even with your picks", "too_dear": "ask more than your picks cover",
            "partner_balks": "routes lose the original partner"}[key]


def _shape(legs):
    from types import SimpleNamespace
    return SimpleNamespace(transfers=legs)


def _route(canonical, best, third, user_id, sender, names, before):
    """One route as the page would show it."""
    effect = user_effect(canonical, best["legs"], user_id)
    result = best["result"]
    returns = [{"kind": a["kind"], "id": _ident(a), "label": _label(canonical, a),
                "league_value": round(league_value(canonical, a, user_id), 2)} for a in best["returns"]]
    cost = [{"kind": a["kind"], "id": _ident(a), "label": _label(canonical, a),
             "league_value": round(league_value(canonical, a, user_id), 2)} for a in best["cost"]]
    from .trade_pick_years import exposure
    teams = [{"team_id": e.get("perspective_team_id"), "team": names.get(e.get("perspective_team_id")),
              "accepted": bool(e.get("accepted")) if e.get("perspective_team_id") != user_id else None,
              "net": round(float(e.get("net_value") or 0), 2), "needs": round(float(e.get("acceptance_threshold") or 0), 2)}
             for e in result.get("evaluations") or []]
    return {"kind": best["kind"], "team_id": third, "team": names.get(third),
            "player_back": any(a["kind"] == "player" for a in best["returns"]),
            "returns": returns, "return_value": round(sum(r["league_value"] for r in returns), 2),
            "cost": cost, "cost_value": round(sum(c["league_value"] for c in cost), 2),
            "cost_exposure": [exposure(canonical, c["id"]) for c in cost if c["kind"] == "pick"],
            "user": effect,
            "salary_change": effect["net_salary"] - before["net_salary"],
            "salary_change_next": effect["net_salary_next"] - before["net_salary_next"],
            "roster_change": effect["roster_after"] - before["roster_after"],
            "partner_accepts": bool(_evaluation(result, sender).get("accepted")),
            "teams": teams, "legs": _spec_legs(best["legs"]), "pick_rules": best["rules"],
            "candidate": {k: v for k, v in result.items() if k != "_ok"}}


def describe(result: dict[str, Any]) -> list[str]:
    """Plain lines for a report (the page builds its own)."""
    if result.get("status") != "found":
        return [str(result.get("text") or result.get("status"))]
    lines = []
    word = {"offers_value": "offers value", "takes_cheaply": "takes him cheaply",
            "requires_compensation": "requires compensation"}
    for r in result["routes"]:
        back = ", ".join(x["label"] for x in r["returns"]) or "nothing"
        cost = ", ".join(x["label"] for x in r["cost"])
        money = r["salary_change"] / 1e6
        lines.append(f"[{'no player back' if r.get('group') == 'salary_relief' else 'player back'}] "
                     f"{r['team']} {word[r['kind']]}: you get {back}"
                     + (f"; it costs you {cost}" if cost else "")
                     + f"; your payroll {money:+.1f}M this season ({r['salary_change_next'] / 1e6:+.1f}M next), "
                       f"roster {r['roster_change']:+d} vs the deal on the table; "
                     + ("original partner still accepts" if r["partner_accepts"] else "ORIGINAL PARTNER BALKS"))
    counts = result.get("counts") or {}
    lines.append(f"(teams: {counts.get('offers_value', 0)} offer value, {counts.get('takes_cheaply', 0)} take him "
                 f"cheaply, {counts.get('requires_compensation', 0)} need compensation; "
                 f"no: {json_counts(result.get('no_suitor') or {})}; search {result['search']})")
    return lines


def json_counts(tally):
    return ", ".join(f"{k} {len(v)}" for k, v in tally.items())
