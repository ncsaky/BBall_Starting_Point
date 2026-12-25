"""Contract talks with free agents (CONTRACT-TALKS slice 4; design 2.14): the June re-signing window and the market.

The talks engine is ``contract_talks``; this module supplies what is different for free agents:

- **Who.** ``talks_kind``: one of the user's own free agents while the exclusive June window is open
  (``re_signing``), or an unrestricted free agent while the market's first wave is open (``free_agent``). Everyone
  else in the pool keeps the signing page: a player asking within $1.0M of his minimum salary, a restricted free
  agent, a player waiting on waivers.
- **June.** His asking price is his market ask; his number is the ask moved by your team's pull (the same
  free-agent team-context score extensions use) and his leverage (the teams likely to bid when the market opens), by
  length. No pay-cut bar. The window's last day (June 29) is his deadline.
- **The market.** His number for each length is exactly ``play.user_offer_floor`` for a guaranteed deal (what your
  offer must reach to clear today's bar and beat the best rival bid). ``None`` means no salary wins him today; the
  reason comes from the market verdict. The numbers are recomputed each morning and the range is rebuilt around
  them (22% of his ask wide, 16% for one of your own free agents).
- **Standing bids.** ``place_bid`` turns an offer into a live market bid (``play.build_free_agency_offer_record``,
  reserved in the cap ledger exactly as AI bids are) that the existing end-of-day rule settles; ``withdraw_bid``
  takes it back. Promises count toward what the bid is worth to him (its ``terms_factor``).
- **The day.** ``market_day`` (from ``contract_talks.daily_update``) reads the settled day: his standing bid won,
  lost or still stands; he signed elsewhere; new rival bids; the morning's numbers; the first wave ending.

AI teams bid exactly as before. The only new thing the market can contain is a user's standing bid, which the market
rules have always allowed (the text-mode game works this way).
"""
from __future__ import annotations

from typing import Any

from . import contract_talks as ct

MINIMUM_ASK_MARGIN = 1.0        # a player asking within this many millions of his minimum keeps the one-click page
RIVAL_STRONG_GAP = 0.0          # a rival bid at or over today's bar shows as Strong ...
RIVAL_SOME_GAP = 12.0           # ... within this many points of it as Some, else Watching
DRIED_UP_ASK_DROP = 0.10        # his market has dried up: no rival bids and his ask down a tenth since talks ended


# ---------------------------------------------------------------------------------------------- who gets talks
def _restricted_holder(save: dict[str, Any], player_id: str) -> str | None:
    try:
        from .offseason_decisions import restricted_rights_team
        return restricted_rights_team(save, player_id)
    except Exception:
        return None


def market_open(save: dict[str, Any]) -> bool:
    state = save.get("free_agency_state") or {}
    return (str((save.get("state") or {}).get("phase") or "") == "free_agency" and state.get("status") == "active"
            and str(state.get("season") or "") == str((save.get("meta") or {}).get("season") or ""))


def _current_right(save: dict[str, Any], player_id: str, team_id: str) -> dict[str, Any] | None:
    """The team's re-signing right to him this summer. One left over from another season counts for nothing."""
    season = (save.get("meta") or {}).get("season")
    return next((r for r in save.get("re_signing_rights", []) or []
                 if r.get("team_id") == team_id and r.get("player_id") == player_id
                 and r.get("status") == "exclusive_review_window" and r.get("season") == season), None)


# From the play-in until the market opens on June 30, a team can sign only its own expiring players. The two draft days
# are a phase of their own inside the re-signing window.
SIGNING_CLOSED_PHASES = frozenset({"play_in", "playoffs", "draft_lottery", "re_signing", "draft"})


def signing_closed(save: dict[str, Any], player_id: str, team_id: str) -> str | None:
    """Why the calendar stops ``team_id`` from signing this free agent today, or None."""
    phase = str((save.get("state") or {}).get("phase") or "")
    if phase not in SIGNING_CLOSED_PHASES or _current_right(save, player_id, team_id):
        return None
    if phase == "re_signing":
        return "Only your own expiring players may negotiate during the exclusive re-signing window."
    return "Free agency hasn't opened yet. Other free agents can be signed from June 30."


def june_right(save: dict[str, Any], player_id: str, team_id: str) -> dict[str, Any] | None:
    # The June window, with the two draft days inside it: they are a phase of their own, and his talks go on through them.
    if str((save.get("state") or {}).get("phase") or "") not in {"re_signing", "draft"}:
        return None
    return _current_right(save, player_id, team_id)


def talks_kind(save: dict[str, Any], player_id: str) -> tuple[str | None, str | None]:
    """("re_signing" | "free_agent" | "extension", None), or (None, reason) for a free agent who keeps the signing
    page. "extension" is the default for a player who is not a free agent (the extension rules then decide)."""
    team_id = str((save.get("meta") or {}).get("user_team_id") or "")
    if june_right(save, player_id, team_id):
        return "re_signing", None
    pool = set(save.get("free_agent_player_ids") or [])
    if player_id not in pool:
        return "extension", None
    from .waivers import pending_ids
    if player_id in pending_ids(save):
        return None, "He is on waivers. Teams can claim him before he becomes a free agent."
    holder = _restricted_holder(save, player_id)
    if holder:
        return None, ("He is your restricted free agent. Use his signing page." if holder == team_id
                      else "He is a restricted free agent: you can only sign him to an offer sheet.")
    if str((save.get("state") or {}).get("phase") or "") == "re_signing":
        return None, "Only teams with his rights can talk to him until the market opens on June 30."
    closed = signing_closed(save, player_id, team_id)
    if closed:
        return None, closed
    if not market_open(save):
        return None, "Free agency's market days are over. Use his signing page."
    return "free_agent", None


# ---------------------------------------------------------------------------------------------- the market's numbers
def market_numbers(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any]
                   ) -> dict[str, Any]:
    """His number today for each length (``play.user_offer_floor``, guaranteed, the usual rising shape) and, when no
    salary wins him today at a length, the reason from the market verdict."""
    from .play import (user_offer_contexts, user_offer_effective_salary, user_offer_floor, user_offer_interest,
                       user_offer_market_terms, user_offer_verdict)
    terms = user_offer_market_terms(active, save, player, team)
    contexts = user_offer_contexts(active, save, player, team)
    numbers = {str(y): user_offer_floor(player, y, True, terms, contexts[y], 1.0) for y in range(1, 6)}
    reason = None
    if any(v is None for v in numbers.values()):
        bounds = terms.get("salary_bounds_millions") or (0.0, terms["ask_millions"] * 1.3)
        top = float(bounds[1]) if bounds[1] != float("inf") else terms["ask_millions"] * 1.3
        years = int(terms["preferred_years"])
        interest = user_offer_interest(player, top, years, True, terms, contexts[years], 1.0)
        verdict = user_offer_verdict(interest, top, terms, user_offer_effective_salary(player, top, True, 1.0), 1.0)
        reason = {"prefers_rival_bid": "Another team's offer leads by more than you can pay today.",
                  "outside_salary_bounds": "No salary inside the league's limits wins him today."}.get(
            verdict, "It is too early: he is waiting for more offers, and his price comes down each day.")
    return {"numbers": numbers, "reason": reason, "terms": terms, "contexts": contexts}


def rival_rows(save: dict[str, Any], player_id: str, team_id: str, teams: dict[str, Any], bar: float | None) -> list[dict[str, Any]]:
    """Real active rival bids as {team, interest 1..3}: never a salary or an interest score."""
    from .play import active_offers_for_player
    rows = {}
    for offer in active_offers_for_player(save, player_id):
        if offer.get("team_id") == team_id:
            continue
        score = float(offer.get("interest_score") or 0.0)
        level = 3 if bar is not None and score >= bar - RIVAL_STRONG_GAP else 2 if bar is not None and score >= bar - RIVAL_SOME_GAP else 1
        abbrev = str((teams.get(str(offer.get("team_id"))) or {}).get("abbrev") or offer.get("team_id"))
        rows[abbrev] = max(rows.get(abbrev, 0), level)
    return [{"team": abbrev, "interest": level} for abbrev, level in sorted(rows.items(), key=lambda kv: (-kv[1], kv[0]))]


TWO_WORD_NICKNAMES = ("Trail Blazers",)
SHARED_PLACES = frozenset({"Los Angeles"})      # two teams: use the full name


def _team_place(team: dict[str, Any] | None) -> str:
    """The team's place for a thread line ("Miami has made an offer"); the full name where two teams share it."""
    team = team or {}
    name = str(team.get("city") or team.get("name") or "")
    if not name:
        return str(team.get("abbrev") or "Another team")
    nickname = next((n for n in TWO_WORD_NICKNAMES if name.endswith(" " + n)), None)
    place = name[: -len(nickname) - 1] if nickname else name.rsplit(" ", 1)[0]
    return name if place in SHARED_PLACES or not place else place


# ---------------------------------------------------------------------------------------------- facts
def gather_fa_facts(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any],
                    today: str, kind: str) -> dict[str, Any]:
    """Everything the talks rules read about one free agent today (read-only). ``active`` carries the extension
    context (player preferences) and the transaction context (team states)."""
    from . import cap_ledger
    from .contract_ai import signing_fit_score, valuation_for_player
    from .contract_protection import security_penalty
    from .contract_terms import factor_table
    from .offseason_calendar import offseason_dates
    from .play import (active_offers_for_player, contract_start_season_for_signing, extension_safe_year_limit,
                       free_agency_offer_context_score, incumbent_bird_rights)
    player_id, team_id = str(player["id"]), str(team["id"])
    season = contract_start_season_for_signing(save)
    service = cap_ledger.years_of_service(player, season)
    bird = incumbent_bird_rights(active, save, player, team_id)
    previous = float((bird or {}).get("previous_salary") or 0.0) or cap_ledger.player_previous_salary(active, save, player, season)
    maximum = cap_ledger.true_max_salary(season, service, previous) / 1e6
    minimum = cap_ledger.minimum_salary(season, service) / 1e6
    payable_by_years = most_you_can_pay(active, save, player, team, bird, minimum, maximum)
    market = market_numbers(active, save, player, team)
    terms = market["terms"]
    ask = float(terms["ask_millions"])
    preferred = int(terms["preferred_years"])
    max_years = int(bird["max_years"]) if bird else 4
    retire = int(extension_safe_year_limit(player, season, 5))
    safe = max(0, min(max_years, retire))
    prefs = next((p for p in active.get("player_contract_preferences", []) if p.get("player_id") == player_id), {})
    priorities = {k: float(v) for k, v in (prefs.get("priorities") or {}).items()}
    for key in ("money", "role", "winning", "security", "loyalty", "market", "patience", "fit"):
        priorities.setdefault(key, 55.0)
    context = free_agency_offer_context_score(active, save, player, team, preferred, "user")
    projected = float(context.get("projected_minutes") or 0.0)
    teams = {str(t.get("id")): t for t in active.get("teams", [])}
    agency = ct.agency_for(player_id)
    own = bool(bird) or kind == "re_signing"
    end_year = season_start_year_label(save) + 1
    dates = offseason_dates(end_year, save)
    state = save.get("free_agency_state") or {}
    rivals = rival_rows(save, player_id, team_id, teams, terms.get("bar") if terms.get("mode") == "market" else None)
    # Leverage: June reads the teams likely to bid when the market opens (the engine's team-fit ranking); on the
    # market it reads the rival bids themselves (his number there is the market's own price; this is the bar's
    # summary).
    suitors = []
    notes: list[list[Any]] = []   # what pushed his leverage: [text, +1 helps him, -1 helps you]
    if kind == "re_signing":
        valuation = valuation_for_player(active, player)
        try:
            fits = sorted(((signing_fit_score(active, str(t["id"]), player, valuation), str(t.get("abbrev")))
                           for t in active.get("teams", []) if str(t.get("id")) != team_id), key=lambda x: (-x[0], x[1]))
        except Exception:
            fits = []
        suitors = [{"team": a, "interest": 3 if f >= 75 else 2 if f >= 62 else 1, "fit": f} for f, a in fits[:3]]
        step = 0.2 * ct._clamp((suitors[0]["fit"] - 55.0) / 30.0, 0.0, 1.0) - 0.1 if suitors else 0.0
        lev = 0.5 + step
        if suitors:
            notes.append([f"{suitors[0]['team']} would be a strong landing spot" if step > 0 else "No team is a great fit for him", 1 if step > 0 else -1])
    else:
        lev = 0.4 + 0.1 * min(4, len(rivals)) + (0.05 if any(r["interest"] == 3 for r in rivals) else 0.0)
        if rivals:
            notes.append([f"{len(rivals)} {'team is' if len(rivals) == 1 else 'teams are'} bidding for him", 1])
        if any(r["interest"] == 3 for r in rivals):
            notes.append(["A rival is very interested", 1])
    age = float(player.get("display_age", player.get("age")) or 27.0)
    if age >= 31:
        lev -= min(0.15, 0.04 * (age - 30))
        notes.append([f"Age {int(age)}: fewer teams will pay him", -1])
    elif age <= 25:
        lev += 0.05
        notes.append([f"Age {int(age)}: teams want him long term", 1])
    lev = round(ct._clamp(lev, 0.05, 0.95), 3)
    mates = [p for p in active.get("players", []) if str(p.get("team_id")) == team_id and str(p.get("id")) != player_id]
    valuations = {str(v.get("player_id")): v for v in active.get("player_asset_valuations", [])}
    position = str(player.get("position") or "")
    same = [p for p in mates if str(p.get("position") or "") == position]
    replacement = max(same, key=lambda p: (float((valuations.get(str(p.get("id"))) or {}).get("on_court_value") or 0.0), str(p.get("id"))), default=None)
    face = lambda p: {"name": p.get("name"), "headshot": p.get("headshot_url") or ""} if p else None
    also = [face(p) for p in mates if ct.agency_for(str(p.get("id")))["id"] == agency["id"]][:2]
    stats = (save.get("player_season_stats") or {}).get(player_id) or {}
    games = int(stats.get("games") or 0)
    carry = ct.june_carry(save, team_id, player_id) if kind == "free_agent" else 0.0
    facts = {
        "kind": kind, "player_id": player_id, "team_id": team_id, "team_abbrev": team.get("abbrev"),
        "name": player.get("name"), "headshot": player.get("headshot_url") or "", "age": age, "ask": ask,
        "salary_now": round(previous / 1e6, 1), "years_left": 0, "priorities": priorities,
        "preferred_years": preferred, "safe_years": safe, "cba_years": max_years, "retire_years": retire,
        "max_aav_by_path": {p: {str(y): payable_by_years[y] for y in range(1, safe + 1) if payable_by_years.get(y)}
                            for p in ("rising", "flat", "declining")},
        "min_salary_millions": round(minimum, 3), "max_salary_millions": round(maximum, 2),
        "most_you_can_pay_by_years": {str(y): v for y, v in payable_by_years.items()},
        "rival_team_ids": sorted({str(o.get("team_id")) for o in active_offers_for_player(save, player_id) if o.get("team_id") != team_id}),
        "salary_bounds_millions": terms.get("salary_bounds_millions"),
        "factors": factor_table(0.08 if bird else 0.05, "rising"), "bird": bird,
        "deadline": dates["decisions_deadline"] if kind == "re_signing" else None,
        "calendar_end": dates["market_opens"] if kind == "re_signing" else dates.get("market_wave_ends"),
        "start_season": season, "eligible": True, "eligibility_reason": None, "extension_kind": None,
        "security_pct": float(security_penalty(player, False)), "pull_score": float(context.get("context_score") or 70.0),
        "leverage": lev, "leverage_notes": notes, "coach_minutes": projected, "played_mpg": round(float(stats.get("minutes") or 0.0) / games, 1) if games else None,
        "season_minutes": float(stats.get("minutes") or 0.0), "season_games": games, "top_five": projected >= 28.0,
        "morale": dict((save.get("player_morale") or {}).get(player_id) or {}), "agency": agency,
        "relationship": ct.relationship_level(save, team_id, agency["id"]),
        "place_patience": ct._place_patience(save, team_id),
        "asked_out": bool(own) and ct._asked_out(save, player_id),   # he asked you for a trade: he won't re-sign
        "relationship_broken": ct.relationship_broken(save, team_id, agency["id"], today),
        "fuse": float(((save.get(ct.BOOK_KEY) or {}).get("fuse") or {}).get(player_id) or 0.0),
        "seed": int((save.get("meta") or {}).get("seed") or 1), "injury_id": None,
        "range_width": ct.RANGE_WIDTH if own else ct.OUTSIDE_RANGE_WIDTH, "patience_carry": carry,
        "market_day": int(state.get("day") or 1) if kind == "free_agent" else None,
        "market_day_count": int(state.get("day_count") or 5) if kind == "free_agent" else None,
        "display": {"suitors": [{"team": s["team"], "interest": s["interest"]} for s in suitors] if kind == "re_signing" else list(rivals),
                    "rivals": rivals, "asked": [], "comparables": [], "also": also, "replacement": face(replacement), "capRows": []},
    }
    if kind == "free_agent":
        facts["market_numbers"] = market["numbers"]
        facts["not_today_reason"] = market["reason"]
    from .talk_reasons import reason, staying_counts_less
    facts["staying_counts_less"] = bool(own) and staying_counts_less(
        active, save, player, team, preferred, float(context.get("context_score") or 70.0), open_market=kind == "free_agent")
    facts["why"] = reason(save, facts, today, trust=False)
    return facts


def most_you_can_pay(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team: dict[str, Any],
                     bird: dict[str, Any] | None, minimum: float, maximum: float) -> dict[int, float | None]:
    """The largest first-year salary (rising, $0.1M steps) the team can pay him for each length by any legal route
    today: the cap ledger's own check (play.signing_cap_check), searched. None: not even his minimum."""
    from .play import signing_cap_check
    abbrev = str(team.get("abbrev"))
    out: dict[int, float | None] = {}
    for years in range(1, 6):
        ok = lambda aav: bool(signing_cap_check(active, save, abbrev, aav, bird=bird, player=player, years=years).get("ok"))
        low, high = round(minimum, 1), round(maximum, 1)
        if not ok(max(low, minimum)):
            out[years] = None
            continue
        if ok(high):
            out[years] = high
            continue
        while high - low > 0.1 + 1e-9:
            mid = round((low + high) / 2, 1)
            if mid in (low, high):
                break
            low, high = (mid, high) if ok(mid) else (low, mid)
        out[years] = low
    return out


def season_start_year_label(save: dict[str, Any]) -> int:
    return int(str((save.get("meta") or {}).get("season") or "2026-27")[:4])


def refresh_market(record: dict[str, Any], facts: dict[str, Any], today: str) -> None:
    """The morning's numbers: his number per length is today's market price, and the range is rebuilt around it with
    the record's own position and width (asking keeps its tightening; a refused offer or a counter only counts for the
    day it happened). Counters on the market are good for today only."""
    if record.get("kind") != "free_agent" or record.get("status") == "signed":
        return
    if "rivals_seen" not in record:
        record["rivals_seen"] = list(facts.get("rival_team_ids") or [])   # bids before talks opened are not news
    if record.get("refreshed_on") == today:
        return
    record["refreshed_on"] = today
    numbers = facts.get("market_numbers") or {}
    ask = float(facts.get("ask") or 0.0)
    record["ask_m"] = ask
    hidden = record["hidden"]
    ranges, not_today, kept = {}, {}, {}
    for years in range(1, ct.MIN_LABEL_YEARS + 1):
        key = str(years)
        if key in (record.get("closed") or {}):
            continue
        value = numbers.get(key)
        if value is None:
            not_today[key] = str(facts.get("not_today_reason") or "No salary wins him today.")
            continue
        number = max(float(value), ct.MINIMUM_AAV)
        low, high = ct.band(number, ask, float(record.get("width") or ct.OUTSIDE_RANGE_WIDTH), float(record.get("position") or 0.5))
        if record.get("stated_ask"):
            low, high = number - (number - low) * ct.ASK_KEEPS, number + (high - number) * ct.ASK_KEEPS
        kept[key] = number
        ranges[key] = [low, high]
    hidden["numbers"] = kept
    record["ranges"] = ranges
    record["not_today"] = not_today
    if record.get("stated_ask") and str(record["stated_ask"]["years"]) in ranges:
        record["stated_ask"]["worth"] = ranges[str(record["stated_ask"]["years"])][1]
    for years, counter in list((record.get("counters") or {}).items()):
        if str(counter.get("until") or "") < today:
            del record["counters"][years]
            if str(record.get("counter_years")) == years:
                record["counter_years"] = None
    record["leverage"] = facts.get("leverage", record.get("leverage"))
    record["interested"] = [r["team"] for r in facts.get("display", {}).get("rivals") or []]


# ---------------------------------------------------------------------------------------------- standing bids
def place_bid(active: dict[str, Any], save: dict[str, Any], facts: dict[str, Any], record: dict[str, Any],
              terms: dict[str, Any], today: str, *, route: str | None = None, seed: int = 1) -> dict[str, Any]:
    """Leave an offer on the table: a live market bid, reserved in the cap ledger as AI bids are, settled tonight by
    the end-of-day rule. One standing bid per player (a new one replaces the old). Returns {"ok", "message"}."""
    from .cap_ledger import release, reserve
    from .contract_ai import EXTENSION_MAX_RAISE  # noqa: F401  (raise limits come from the route)
    from .play import build_free_agency_offer_record, signing_cap_check, user_offer_shape
    from .app_actions import offer_raise_rate
    if not terms.get("guaranteed", True):
        return {"ok": False, "message": "A standing offer on the market is always guaranteed."}
    team = next(t for t in active.get("teams", []) if str(t.get("id")) == facts["team_id"])
    player = next(p for p in active.get("players", []) if str(p.get("id")) == facts["player_id"])
    raise_rate = offer_raise_rate({"salary_path": terms["salary_path"]})
    check = signing_cap_check(active, save, str(team.get("abbrev")), float(terms["aav"]), bird=facts.get("bird"),
                              player=player, years=int(terms["years"]), route=route, raise_rate=raise_rate)
    if not check.get("ok"):
        return {"ok": False, "message": check.get("message") or "Your cap does not allow this offer."}
    shape = user_offer_shape(check.get("payment"), facts.get("bird"), int(terms["years"]), terms["salary_path"], terms["option"])
    worth_factor = float(shape["factor"]) * (1.0 + ct.promise_worth(facts, terms["promises"]))
    offer = build_free_agency_offer_record(active, save, player, team, int(terms["years"]), float(terms["aav"]),
                                           float(facts["ask"]), seed, "user",
                                           terms={**shape, "factor": worth_factor})
    reserve(offer, check["payment"])
    offer["contract_talks"] = {"key": record["key"], "promises": dict(terms["promises"])}
    old = record.get("bid")
    for item in save.get("free_agent_offers", []) or []:
        if old and item.get("id") == old.get("id") and item.get("status") == "active":
            item["status"] = "replaced_by_user_offer"
            release(item)
    save.setdefault("free_agent_offers", []).append(offer)
    worth = ct.offer_worth(facts, terms)
    record["bid"] = {"id": offer["id"], "terms": terms, "worth": worth, "date": today, "route": check.get("route")}
    record["last_offer"] = {"terms": terms, "date": today, "final": False}
    ct._say(record, today, {"kind": "you", "text": ct._line(record, "you_leave"), "offer": ct.public_offer(terms), "tag": "leave_on_table"})
    ct._say(record, today, {"kind": "agent", "text": ct._line(record, "bid_standing"), "tag": "bid_standing"})
    return {"ok": True, "message": "", "offer_id": offer["id"]}


def withdraw_bid(save: dict[str, Any], record: dict[str, Any], today: str) -> dict[str, Any]:
    from .cap_ledger import release
    bid = record.get("bid")
    if not bid:
        return {"ok": False, "message": "You have no offer on the table for him."}
    for item in save.get("free_agent_offers", []) or []:
        if item.get("id") == bid.get("id") and item.get("status") == "active":
            item["status"] = "withdrawn_by_user"
            release(item)
    record["bid"] = None
    ct._say(record, today, {"kind": "you", "text": ct._line(record, "you_withdraw"), "tag": "withdraw"})
    ct._say(record, today, {"kind": "agent", "text": ct._line(record, "bid_withdrawn"), "tag": "bid_withdrawn"})
    return {"ok": True, "message": ""}


# ---------------------------------------------------------------------------------------------- the market day
def market_day(canonical: dict[str, Any] | None, save: dict[str, Any], record: dict[str, Any], day: str,
               context: dict[str, Any]) -> None:
    """One market day for a free agent's talks, read after the day is settled: his standing bid won, lost or still
    stands; he signed elsewhere; new rival bids; the first wave ending; his market drying up; the morning's numbers."""
    from .cap_ledger import release
    player_id, team_id = record["player_id"], record["team_id"]
    teams = {str(t.get("id")): t for t in (canonical or {}).get("teams", [])}
    offers = save.get("free_agent_offers", []) or []
    bid = record.get("bid")
    if bid:
        offer = next((o for o in offers if o.get("id") == bid.get("id")), None)
        status = str((offer or {}).get("status") or "")
        if status == "accepted":
            record["bid"] = None
            kind = ct._sign_kind(record, float(bid["worth"]), bid["terms"])
            ct.complete_signing(save, team_id, player_id, {"terms": bid["terms"], "worth": bid["worth"], "kind": kind}, day)
            # PASS61-MONEY: one notification: the league's news line ("WAS signs ...") and the market's "He signed with
            # you" pop-up after the day (app-free-agency.js); no second news line.
            return
        if status.startswith("withdrawn") and status != "withdrawn_by_user":
            record["bid"] = None
            reason = {"withdrawn_cap_blocked": "your cap no longer allows it.",
                      "withdrawn_retirement_risk": "he expects to retire before it would end."}.get(status, "it could not be completed.")
            ct._say(record, day, {"kind": "agent", "text": ct._line(record, "bid_blocked", reason=reason), "tag": "bid_blocked"})
            name = str(record.get("player_name") or "He")
            ct.contract_result(save, record, day, "bid_blocked", f"Your offer to {name} was withdrawn: {reason}",   # PASS61-MONEY
                               title=f"Your offer to {name} was withdrawn", line=reason[:1].upper() + reason[1:])
        elif status != "active":
            record["bid"] = None
    pool = set(save.get("free_agent_player_ids") or [])
    if player_id not in pool:
        winner = next((o for o in offers if o.get("player_id") == player_id and o.get("status") == "accepted"), None)
        owner = str((winner or {}).get("team_id") or (save.get("roster_overrides") or {}).get(player_id) or "")
        if owner == team_id:
            record.update(status="signed", ending=record.get("ending") or "signed")
            return
        _signed_elsewhere(record, teams.get(owner) or {"id": owner, "abbrev": owner}, day)
        return
    if not market_open(save):
        talking = record.get("status") in {"open", "waiting", "on-hold"}
        if record.get("bid"):
            for item in offers:
                if item.get("id") == record["bid"]["id"] and item.get("status") == "active":
                    item["status"] = "withdrawn_market_closed"
                    release(item)
            record["bid"] = None
        record.update(status="over", ending="market_closed", pending=None, counters={}, counter_years=None)
        ct._say(record, day, {"kind": "agent", "text": ct._line(record, "market_closed"), "tag": "market_closed"})
        if talking:      # PASS61-MONEY: talks that were still going (talks already over end without a second word)
            name = str(record.get("player_name") or "He")
            ct.contract_result(save, record, day, "market_closed", f"Talks with {name} ended: the market closed without a deal.",
                               title=f"{name}'s talks ended", line="The market closed without a deal.")
        return
    from .play import active_offers_for_player
    seen = set(record.get("rivals_seen") or [])
    for offer in active_offers_for_player(save, player_id):
        tid = str(offer.get("team_id") or "")
        if tid == team_id or tid in seen:
            continue
        seen.add(tid)
        team = teams.get(tid) or {"abbrev": tid}
        if record.get("status") in {"open", "on-hold"}:
            ct._say(record, day, {"kind": "wire", "text": f"{_team_place(team)} has made an offer", "team": team.get("abbrev"), "tag": "rival_bid"})
    record["rivals_seen"] = sorted(seen)
    if "active" not in context:
        from .save import canonical_with_save
        from .transactions import with_transaction_context
        context["active"] = with_transaction_context(canonical_with_save(canonical or {}, save))
    active = context["active"]
    player = next((p for p in active.get("players", []) if str(p.get("id")) == player_id), None)
    team = next((t for t in active.get("teams", []) if str(t.get("id")) == team_id), None)
    if not player or not team:
        return
    market = market_numbers(active, save, player, team)
    ask = float(market["terms"]["ask_millions"])
    rivals = rival_rows(save, player_id, team_id, {str(t.get("id")): t for t in active.get("teams", [])}, market["terms"].get("bar"))
    if record.get("status") == "over" and record.get("ending") == "over":
        then = float((record.get("over") or {}).get("ask") or record.get("ask_m") or ask)
        if not rivals and ask <= then * (1.0 - DRIED_UP_ASK_DROP) + 1e-9:
            record["called_back"] = day                  # his market dried up: he calls you
            ct._reopen(record, day, line=False, from_over=True)
            ct._say(record, day, {"kind": "agent", "text": ct._line(record, "dried_up"), "tag": "he_called"})
            ct.offer_waiting(save, record, day, "dried_up")   # PASS6-CALL: news, alert, the sim watch's notice
    light = {"market_numbers": market["numbers"], "not_today_reason": market["reason"], "ask": ask,
             "leverage": record.get("leverage"), "display": {"rivals": rivals}}
    refresh_market(record, light, day)
    wait = record.get("call_wait")
    if wait and record.get("status") == "open":
        # Waiting for his call on the market: when his market dries up (no rival bids, his ask down a tenth since you
        # started waiting) he calls with an offer a little under the top of his range, good for today.
        wait.setdefault("ask", float(wait.get("ask") or ask))
        if not rivals and record["ranges"] and ask <= float(wait["ask"]) * (1.0 - DRIED_UP_ASK_DROP) + 1e-9:
            # PASS6-CALL: good for today, the day the user is shown (simulate_free_agency_to_end stops after it).
            ct.offer_waiting(save, record, day, "his_call", counter=ct._his_call(record, day))


def _signed_elsewhere(record: dict[str, Any], team: dict[str, Any], day: str) -> None:
    record.update(status="over", ending="signed_elsewhere", pending=None, counters={}, counter_years=None, bid=None,
                  signed_with={"id": team.get("id"), "abbrev": team.get("abbrev"), "name": _team_place(team)})
    ct._say(record, day, {"kind": "agent", "text": ct._line(record, "signed_elsewhere", team=_team_place(team)),
                          "team": team.get("abbrev"), "tag": "signed_elsewhere"})


def stub_facts(record: dict[str, Any], save: dict[str, Any]) -> dict[str, Any]:
    """Facts enough to show a finished free-agent record after he has left the pool (read-only)."""
    agency = ct.agency_for(record["player_id"])
    return {"kind": record.get("kind"), "player_id": record["player_id"], "team_id": record["team_id"],
            "team_abbrev": record.get("team_abbrev"), "name": record.get("player_name"), "headshot": "", "age": None,
            "priorities": {}, "agency": agency, "relationship": ct.relationship_level(save, record["team_id"], agency["id"]),
            "relationship_broken": False, "display": {}, "factors": {}, "max_aav_by_path": {}}
