"""PASS61-MONEY: what a contract for one player leaves for the others (the payroll room).

Plain words: the user drafts a contract for one of his players (A) in contract talks, or picks one on the payroll
page. For each of his other players whose contract ends after this season, who can sign an extension now, or whose
rights he holds this summer (B), this works out from the game's own rule code:

- B's own limits. The most an extension may pay him today (contract_ai's first-year limit, and the game's rule that
  every extension season fits under the second apron: app_actions.extension_season_spaces, the same numbers the
  extension page and talks use). What his team's Bird rights let it pay him when his deal ends (contract_ai.bird_rights,
  checked by cap_ledger.quote, which also applies a hard cap the team has triggered).
- The team's position in the season B's new deal would start: the salary cap, the tax line, both aprons, a triggered
  hard cap, and the payroll already signed for that season, with A's draft in it and without it.
- What paying B a first-year salary would cost in luxury tax (payroll_plan.tax_cost: the tax bill, repeat-taxpayer
  rates, and the payout a team under the line receives), and what crossing each line shuts (the exceptions that need
  the team under an apron: cap_ledger.ROUTE_HARD_CAP; trades over the second apron; receiving a sign-and-trade).

Never B's asking price, the salary he would accept or the game's valuation of him: only the rules' numbers. It writes
nothing: A's draft goes into shallow copies of the league view and the save that are read and dropped.
"""
from __future__ import annotations

from typing import Any

from . import cap_ledger
from .cap_rules import cap_lines_for_season

STEP = 500_000                  # the tax table's step for B's first-year salary (dollars)
TRADE_ADD_ALLOWANCE = 250_000   # transactions.salary_matching_issue: over the second apron a trade may add at most this
LINES = (("tax_line", "Tax line"), ("first_apron", "First apron"), ("second_apron", "Second apron"))


def _m(value: float | None) -> float | None:
    return None if value is None else round(float(value) / 1_000_000, 2)


def _label(start: int) -> str:
    return f"{start}-{str(start + 1)[-2:]}"


def _start(season: str) -> int:
    return int(str(season)[:4])


def last_paid_season(seasons: list[dict[str, Any]]) -> str | None:
    paid = [str(r.get("season")) for r in seasons or [] if r.get("season") and float(r.get("salary") or 0.0) > 0]
    return max(paid) if paid else None


# ---------------------------------------------------------------------------------------------- A's draft
def hypothetical(active: dict[str, Any], save: dict[str, Any], team_id: str, player_id: str,
                 seasons: list[dict[str, Any]], signed_season: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """The league view and the save with one player's contract replaced by a draft (he is on ``team_id``). Shallow
    copies: the shared league and save are never changed."""
    old = next((c for c in active.get("contracts", []) if c.get("player_id") == player_id), None) or {}
    contract = {**old, "player_id": player_id, "team_id": team_id, "seasons": list(seasons), "signed_season": signed_season}
    contracts = [c for c in active.get("contracts", []) if c.get("player_id") != player_id] + [contract]
    players = [({**p, "team_id": team_id} if p.get("id") == player_id else p) for p in active.get("players", [])]
    view = {**active, "players": players, "contracts": contracts}
    for cache in ("_contracts_by_player_id", "_trade_financial_facts"):   # answers about the old contracts
        view.pop(cache, None)
    overrides = dict(save.get("contract_overrides") or {})
    overrides[player_id] = {**(overrides.get(player_id) or {}), "team_id": team_id, "seasons": list(seasons),
                            "signed_season": signed_season}
    rosters = dict(save.get("roster_overrides") or {})
    rosters[player_id] = team_id
    return view, {**save, "contract_overrides": overrides, "roster_overrides": rosters}


def draft_contract(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], player: dict[str, Any],
                   draft: dict[str, Any], today: str, kind: str) -> dict[str, Any]:
    """A's drafted deal as the contract seasons the game would write. ``kind`` "extension": the extension's seasons
    after his current deal (contract_ai.merge_extension_offer_with_existing_contract, as an agreed extension is
    written). A free agent (re-signing or signing): the schedule the cap ledger's quote approves (route, raises, cap
    charges: play.signing_cap_check, as the talks quote and the signing page check it); an offer the rules refuse
    comes back with their reason and changes nothing."""
    from .contract_terms import normalize_option, normalize_path
    years = max(1, min(5, int(draft.get("years") or 1)))
    aav = float(draft.get("aav") or draft.get("aav_millions") or 0.0)
    path = normalize_path(draft.get("salary_path"), "rising" if kind != "extension" else "flat")
    option = normalize_option(draft.get("option"))
    base = {"player_id": player.get("id"), "name": player.get("name"), "kind": kind, "years": years,
            "aav_millions": round(aav, 2), "salary_path": path, "option": option}
    if aav <= 0:
        return {**base, "ok": False, "reason": "No salary in the draft yet."}
    if kind == "extension":
        from .app_actions import effective_extension_start_season
        from .contract_ai import EXTENSION_MAX_RAISE, merge_extension_offer_with_existing_contract, signing_season_for_date
        contract = next((c for c in active.get("contracts", []) if c.get("player_id") == player.get("id")), None) or {}
        start = effective_extension_start_season(active, player, today)
        offer = {"years": years, "annual_salary": aav * 1_000_000, "salary_path": path, "option": option,
                 "max_raise": EXTENSION_MAX_RAISE, "start_season": start}
        merged = merge_extension_offer_with_existing_contract(
            offer, {"date": today, "current_contract_seasons": list(contract.get("seasons") or [])})
        seasons = list(merged.get("seasons") or [])
        return {**base, "ok": True, "reason": "", "start_season": str(merged.get("start_season") or start),
                "seasons": seasons, "signed_season": signing_season_for_date(today), "route": None, "label": None}
    from .app_actions import offer_raise_rate
    from .play import incumbent_bird_rights, signing_cap_check
    bird = incumbent_bird_rights(active, save, player, team["id"])
    check = signing_cap_check(active, save, str(team.get("abbrev")), aav, bird=bird, player=player, years=years,
                              raise_rate=offer_raise_rate({"salary_path": path}))
    payment = check.get("payment") or (check.get("quote") or {}).get("payment")
    if not check.get("ok") or not payment:
        return {**base, "ok": False, "reason": str(check.get("message") or "The rules refuse this offer.")}
    seasons = cap_ledger.contract_seasons({**payment, "option": option})
    return {**base, "ok": True, "reason": "", "start_season": payment["season"], "seasons": seasons,
            "signed_season": payment["season"], "route": payment.get("route"), "label": payment.get("label"),
            "payment": payment}


def plan_contract(active: dict[str, Any], save: dict[str, Any], team: dict[str, Any], player: dict[str, Any],
                  draft: dict[str, Any], today: str, ext: dict[str, Any] | None, *, ahead: bool = False) -> dict[str, Any]:
    """The payroll page's planner: his next deal at a flat first-year salary, by the first way the rules allow it.
    One of your free agents now: the signing check (as above). Otherwise an extension now when it fits the extension
    page's limit (his first-year limit, every season under the second apron) and he is willing to extend; else his
    Bird rights when his deal ends after this season (cap_ledger.quote for that season, a triggered hard cap
    included). Anything else comes back refused with the rule's own words. ``ahead`` (keep_both): a deal ending next
    season is also planned as a Bird re-signing when it ends."""
    from .contract_talks_fa import talks_kind
    kind = talks_kind(save, str(player.get("id")))[0]
    flat = {**draft, "salary_path": "flat"}
    if kind in {"re_signing", "free_agent"}:
        return draft_contract(active, save, team, player, flat, today, kind)
    years = max(1, min(5, int(draft.get("years") or 1)))
    aav = float(draft.get("aav") or 0.0)
    base = {"player_id": player.get("id"), "name": player.get("name"), "kind": "plan", "years": years,
            "aav_millions": round(aav, 2), "salary_path": "flat", "option": "none"}
    if aav <= 0:
        return {**base, "ok": False, "reason": "No salary in the plan yet."}
    team_id = str(team["id"])
    now = _extension_now(active, save, team_id, str(player.get("id")), ext)
    fits_extension = bool(now and now["eligible"] and not now["waits"] and now.get("most_millions") is not None
                          and years <= int((ext or {}).get("safe_years") or 0) and aav <= float(now["most_millions"]) + 0.005)
    if fits_extension:
        out = draft_contract(active, save, team, player, flat, today, "extension")
        return {**out, "kind": "plan", "route_text": "Extension now"}
    seasons = dict(cap_ledger.team_contracts(active, save, team_id)).get(str(player.get("id"))) or []
    last = last_paid_season(seasons)
    cap_season = cap_ledger.cap_year(save)
    ext_words = (f"An extension can pay him at most ${now['most_millions']:.1f}M now" if now and now["eligible"]
                 and now.get("most_millions") is not None and not now["waits"] else
                 "He won't extend now" if now and now["waits"] else "He can't extend now")
    if not last or _start(last) > _start(cap_season) + (1 if ahead else 0):
        return {**base, "ok": False, "reason": f"{ext_words}, and his deal runs through {last or 'later seasons'}."}
    from .contract_ai import bird_rights
    season = _label(_start(last) + 1)
    rights = bird_rights(save, player, team_id, last, {"player_id": player.get("id"), "seasons": seasons})
    q = cap_ledger.quote(active, save, team_id, player, aav * 1_000_000, years, season=season, route="bird",
                         bird=rights, raise_rate=0.0, today=today, team_abbrev=str(team.get("abbrev") or ""))
    if not q.get("ok"):
        return {**base, "ok": False, "reason": f"{ext_words}. {q.get('message') or 'His Bird rights do not reach this.'}"}
    payment = q["payment"]
    return {**base, "ok": True, "reason": "", "start_season": payment["season"],
            # The years still to run on his current deal stay: replacing them took his salary out of those seasons.
            "seasons": [r for r in seasons if str(r.get("season")) < str(payment["season"])]
                       + cap_ledger.contract_seasons({**payment, "option": "none"}), "signed_season": payment["season"],
            "route": payment.get("route"), "label": payment.get("label"), "payment": payment,
            "route_text": f"Re-signing next summer with {payment.get('label')}"}


# ---------------------------------------------------------------------------------------------- who B is
def others(active: dict[str, Any], save: dict[str, Any], team_id: str, today: str,
           extension_rows: dict[str, dict[str, Any]], exclude: str | None) -> list[dict[str, Any]]:
    """The user's players a new deal is coming up for: his own free agents this summer (their rights held: a hold),
    players whose deal ends after this contract season, and players who can extend today. Each with the season his
    new deal would start (``season``) and his Bird rights for it."""
    from .contract_ai import bird_rights
    cap_season = cap_ledger.cap_year(save)
    index = {p.get("id"): p for p in active.get("players", [])}
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    holds_on, _ = cap_ledger.offseason_window(cap_season, today)
    for hold in cap_ledger.team_holds(active, save, team_id, cap_season) if holds_on else []:
        pid = str(hold["player_id"])
        player = index.get(pid)
        if not player or pid == exclude:
            continue
        seen.add(pid)
        rights = cap_ledger.incumbent_bird(active, save, player, team_id)
        rows.append({"player": player, "kind": "free_agent", "season": cap_season, "bird": rights,
                     "restricted": bool(hold.get("restricted")), "qualifying_offer": float(hold.get("qualifying_offer") or 0.0),
                     "ends": _label(_start(cap_season) - 1), "salary": float(hold.get("previous_salary") or 0.0)})
    for pid, seasons in cap_ledger.team_contracts(active, save, team_id):
        if pid in seen or pid == exclude or pid not in index:
            continue
        last = last_paid_season(seasons)
        ext = extension_rows.get(pid) or {}
        if not last:
            continue
        ends_now = _start(last) <= _start(cap_season)
        if not ends_now and not ext.get("eligible"):
            continue
        player = index[pid]
        contract = {"player_id": pid, "seasons": seasons}
        season = _label(max(_start(last) + 1, _start(cap_season)))
        rights = bird_rights(save, player, team_id, last, contract)
        now = cap_ledger.season_row(seasons, cap_season) or cap_ledger.season_row(seasons, last) or {}
        rows.append({"player": player, "kind": "expiring" if ends_now else "extension", "season": season, "bird": rights,
                     "restricted": False, "qualifying_offer": 0.0, "ends": last, "salary": float(now.get("salary") or 0.0)})
    return rows


# ---------------------------------------------------------------------------------------------- the numbers for one B
def line_effects(save: dict[str, Any], season: str) -> list[dict[str, Any]]:
    """What crossing each line shuts, in the game's own terms (the ledger's exceptions by hard-cap level, the trade
    guardrail, the sign-and-trade rule). Bird rights and minimum contracts stay open over both aprons."""
    from .payroll_plan import expected_payout_share
    by_level: dict[str, list[str]] = {}
    for route, level in cap_ledger.ROUTE_HARD_CAP.items():
        by_level.setdefault(level, []).append(cap_ledger.ROUTE_LABELS[route].replace(" exception", ""))
    words = lambda names: " or ".join(names) if len(names) < 3 else ", ".join(names[:-1]) + " or " + names[-1]
    payout = _m(expected_payout_share(save, season))
    return [
        {"line": "tax_line", "label": "Tax line",
         "text": f"Pays luxury tax on every dollar over, and gives up its share of the tax payout (about ${payout:.1f}M)."},
        {"line": "first_apron", "label": "First apron",
         "text": f"Can't use {words(by_level.get('first_apron', []))}, or take in a player by sign-and-trade."},
        {"line": "second_apron", "label": "Second apron",
         "text": f"Can't use {words(by_level.get('second_apron', []))}, and a trade can't add salaries together "
                 f"or add salary (more than ${TRADE_ADD_ALLOWANCE / 1e6:.2f}M)."},
    ]


def _extension_now(view: dict[str, Any], hsave: dict[str, Any], team_id: str, pid: str,
                   ext: dict[str, Any] | None) -> dict[str, Any] | None:
    """The most an extension may pay him today (first season, flat deal, best length), with the draft in the
    payroll: the extension page's own rule (his first-year limit, every season under the second apron)."""
    if not ext:
        return None
    out = {"eligible": bool(ext.get("eligible")), "reason": "" if ext.get("eligible") else str(ext.get("eligibility_reason") or ""),
           "start_season": ext.get("start_season"), "deadline": ext.get("extension_deadline"),
           "rule_limit_millions": ext.get("first_year_limit_millions"), "rule": ext.get("first_year_rule"),
           "waits": bool(ext.get("waits_for_free_agency"))}
    before = [float(v) for v in ((ext.get("max_aav_by_path") or {}).get("flat") or {}).values()]
    out["most_before_millions"] = round(max(before), 2) if before else None
    safe = int(ext.get("safe_years") or 0)
    if not out["eligible"] or safe < 1 or ext.get("first_year_limit_millions") is None:
        out.update(most_millions=None, most_before_millions=None)
        return out
    from .app_actions import extension_max_aav_by_path, extension_season_spaces
    spaces = extension_season_spaces(view, hsave, team_id, pid, str(ext.get("start_season")), safe)
    by_path = extension_max_aav_by_path(float(ext["first_year_limit_millions"]), spaces, safe)
    best = max(float(v) for v in by_path["flat"].values())
    out["most_millions"] = round(best, 2)
    out["apron_bound"] = best < float(ext["first_year_limit_millions"]) - 0.005
    return out


def player_room(view: dict[str, Any], hsave: dict[str, Any], base_view: dict[str, Any], base_save: dict[str, Any],
                team_id: str, today: str, other: dict[str, Any], ext: dict[str, Any] | None,
                drafted: bool, team_abbrev: str) -> dict[str, Any]:
    """One B: his limits, the team's lines and payroll in the season his new deal starts (with and without A's
    draft), the tax his first-year salary would cost, and the salary at which each line is crossed."""
    from .payroll_plan import expected_payout_share, is_repeater, tax_cost
    player, season, rights = other["player"], other["season"], other.get("bird")
    pid = str(player.get("id"))
    lines = cap_lines_for_season(season)
    pay = cap_ledger.team_payroll(view, hsave, team_id, season, today=today)
    pay_before = cap_ledger.team_payroll(base_view, base_save, team_id, season, today=today) if drafted else pay
    own_qo = float(other.get("qualifying_offer") or 0.0)
    tax_base, apron_base = float(pay["tax_payroll"]), float(pay["apron_payroll"]) - own_qo
    service = cap_ledger.years_of_service(player, season)
    minimum = float(cap_ledger.minimum_salary(season, service))
    bird = None
    most = None
    if rights:
        limit = float(rights.get("limit") or 0.0)
        years = 2 if rights.get("level") == "early" else 1

        def legal(salary: float) -> bool:
            return bool(cap_ledger.quote(view, hsave, team_id, player, salary, years, season=season, bird=rights,
                                         route="bird", payroll=pay, today=today, team_abbrev=team_abbrev)["ok"])

        most = limit if legal(limit) else cap_ledger.largest_accepted(legal, minimum, limit)
    # Any legal way to pay him (room, an exception, his Bird rights): more than his Bird limit only for a player whose
    # rights are small (Non-Bird: 120% of his salary), when cap room or an exception reaches further.
    anyway = cap_ledger.most_payable(view, hsave, team_id, player, season=season, bird=rights, payroll=pay, team_abbrev=team_abbrev)
    other_way = None
    if anyway is not None and anyway > float(most or 0.0) + 50_000:
        q = cap_ledger.quote(view, hsave, team_id, player, anyway, 2, season=season, bird=rights, payroll=pay, today=today,
                             team_abbrev=team_abbrev)
        if not q["ok"]:
            q = cap_ledger.quote(view, hsave, team_id, player, anyway, 1, season=season, bird=rights, payroll=pay, today=today,
                                 team_abbrev=team_abbrev)
        other_way = {"most_millions": _m(anyway), "label": q.get("label"), "locks": q.get("locks")} if q["ok"] else None
    if rights:
        bird = {"level": rights.get("level"), "label": cap_ledger.ROUTE_LABELS.get("bird_" + str(rights.get("level")), "Bird rights"),
                "seasons": rights.get("seasons"), "limit_millions": _m(limit), "most_millions": _m(most),
                "max_years": rights.get("max_years"), "raise_pct": round(float(rights.get("raise") or 0.0) * 100),
                "previous_millions": _m(rights.get("previous_salary")), "designated": bool(rights.get("designated_max"))}
    extension = _extension_now(view, hsave, team_id, pid, ext)
    # The bar runs to the most any of his limits allows (his Bird limit, his extension limit, his salary now).
    top = max(float((rights or {}).get("limit") or 0.0), float((extension or {}).get("rule_limit_millions") or 0.0) * 1_000_000,
              float(other.get("salary") or 0.0)) or (max(0.0, float(lines["second_apron"]) - apron_base) + 5_000_000)
    steps = int(-(-top // STEP))
    repeater = is_repeater(hsave, team_id, season)
    tax_table = [_m(tax_cost(hsave, team_id, season, tax_base, tax_base + k * STEP)["total"]) for k in range(steps + 1)]
    crossings = {name: _m(max(0.0, float(lines[name]) - (tax_base if name == "tax_line" else apron_base))) for name, _ in LINES}
    ceiling = pay.get("hard_cap")
    return {
        "player_id": pid, "name": player.get("name"), "position": player.get("position"),
        "headshot_url": player.get("headshot_url") or "",
        "kind": other["kind"], "ends": other.get("ends"), "season": season, "restricted": bool(other.get("restricted")),
        "salary_millions": _m(other.get("salary")),
        "extension": extension, "bird": bird, "other_way": other_way,
        "lines": {"salary_cap": _m(lines["salary_cap"]), "tax_line": _m(lines["tax_line"]),
                  "first_apron": _m(lines["first_apron"]), "second_apron": _m(lines["second_apron"])},
        "payroll_millions": _m(tax_base), "apron_payroll_millions": _m(apron_base),
        "payroll_before_millions": _m(pay_before["tax_payroll"]), "roster_count": pay["roster_count"],
        "hard_cap": ({"level": ceiling["level"], "words": cap_ledger.HARD_CAP_WORDS.get(ceiling["level"]),
                      "amount_millions": _m(ceiling["amount"]), "trigger": ceiling.get("trigger")} if ceiling else None),
        "crossings": crossings,
        "repeater": repeater,
        # The tax his first-year salary adds (index k: k steps of STEP), the tax payout given up included once the
        # salary takes the team over the line (from ``payout_from_millions``; None: over it already).
        "tax_step_millions": STEP / 1_000_000, "tax_table": tax_table,
        "payout_millions": _m(expected_payout_share(hsave, season)),
        "payout_from_millions": crossings["tax_line"] if tax_base < float(lines["tax_line"]) else None,
    }


# ---------------------------------------------------------------------------------------------- the whole room
def build(save: dict[str, Any], active: dict[str, Any], team: dict[str, Any], today: str,
          extension_candidates: list[dict[str, Any]], *, player_id: str | None = None,
          draft: dict[str, Any] | None = None, kind: str | None = None) -> dict[str, Any]:
    """The payroll room: A's draft (if any) and, for each other player a new deal is coming up for, what it leaves.
    ``extension_candidates``: the extension page's rows for the team (app_actions.extension_room_payload), read for
    the extension limits only (their prices are never passed on)."""
    team_id = str(team["id"])
    ext_rows = {str(c.get("player_id")): c for c in extension_candidates or []}
    view, hsave = active, save
    drafted = None
    if player_id and draft:
        player = next((p for p in active.get("players", []) if str(p.get("id")) == str(player_id)), None)
        if player is not None and kind == "plan":
            drafted = plan_contract(active, save, team, player, draft, today, ext_rows.get(str(player_id)))
        elif player is not None:
            if kind is None:
                from .contract_talks_fa import talks_kind
                kind = talks_kind(save, str(player_id))[0] or "free_agent"
            drafted = draft_contract(active, save, team, player, draft, today, kind)
        if drafted and drafted["ok"]:
            view, hsave = hypothetical(active, save, team_id, str(player_id), drafted["seasons"], drafted["signed_season"])
    used = bool(drafted and drafted.get("ok"))
    rows = [player_room(view, hsave, active, save, team_id, today, other, ext_rows.get(str(other["player"].get("id"))),
                        used, str(team.get("abbrev") or ""))
            for other in others(active, save, team_id, today, ext_rows, str(player_id) if player_id else None)]
    rows.sort(key=lambda r: (r["season"], -(r["salary_millions"] or 0.0), str(r["name"])))
    public_draft = None
    if drafted:
        public_draft = {k: v for k, v in drafted.items() if k not in {"seasons", "signed_season", "payment"}}
        first = str(drafted.get("start_season") or "")
        public_draft["seasons"] = [{"season": r.get("season"), "salary_millions": _m(r.get("salary"))}
                                   for r in drafted.get("seasons") or []
                                   if float(r.get("salary") or 0.0) > 0 and str(r.get("season")) >= first]
    seasons = sorted({r["season"] for r in rows})
    return {"date": today, "team": {"id": team_id, "abbrev": team.get("abbrev")},
            "draft": public_draft, "players": rows,
            "effects": {season: line_effects(hsave, season) for season in seasons}}
