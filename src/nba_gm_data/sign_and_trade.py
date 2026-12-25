"""Sign-and-trades (FA-REAL slice 4).

A three-sided agreement: a team re-signs its own free agent and trades him at once to the team he wants to join.
The rules (2023 CBA Art. VII §§2(e), 5(b), 6(j)(5), 8(e), Art. XI §5(m); research
``docs/agents/tasks/fa-realism-research.md``):

- the player finished last season with the sending team (it still holds his rights: Bird or Non-Bird);
- before the regular season; three or four seasons (at least three before any option: the game's deals have none);
- the first season fully guaranteed; raises at most 5% of year one (the ordinary outside-team limit);
- the sending team pays with its rights to him (never the mid-level);
- the receiving team must have room for him: cap room after the trade, or salary going back under the matching rules;
  it is then **hard-capped at the first apron** for the rest of the season, and a team already over the first apron
  can't receive one;
- **base-year compensation:** when the sending team is over the cap and gives him a raise of more than 20% with full or
  Early Bird rights, the salary it sends out counts as the greater of his old salary and half his new one (the
  receiver counts the full new salary). Max Strus: $14.49M in, $7.24M out.

Salary matching for an over-the-cap team (2023 CBA, figures for 2023-24 scaled with the cap): sending out up to $7.5M,
it may take back 200% plus $250K; $7.5M-$29M, plus $7.5M; above $29M, 125% plus $250K. A team under the cap after the
trade needs no matching.

**Who has to agree** (``ai_answer``, the one test for your proposals and the computer teams' own):

- the player judges it as a signing offer from the new team: today's bar, the best rival bid, and everything that
  team means to him (role, winning, friends, loyalty, his own priorities). So he can take less for a team he likes,
  and he can't be taken off the market before it has had its say;
- an AI receiving team wants a rotation player it is already after, who is better than anyone it sends back, whom
  it can't sign outright and can pay under its hard cap and budget;
- an AI sending team isn't keeping him, and what comes back (players and picks, less the tax and the unwanted salary)
  isn't worse than losing him for nothing. It asks for no more than that: a second-round pick is enough.

**Before you propose** you see the rules and the money exactly, and only the assistant GM's guess at who would agree
(``private_read``); the answer itself comes on proposing (``propose``). A rival bid's terms are never said.

**Two tries a day.** After the player turns down two of your proposals to the same team on one game date, he won't
consider another until the date moves on. Checks, illegal proposals and a team's no cost nothing, so the teams answer
before the player does: a free no from a team never shows what he would have said.

AI teams (``RULES``) use them for the reasons Codex found in 22 real sign-and-trades (2023-2026): a team over the cap
wants a rotation free agent it can't sign directly (no room or exception big enough), and his old team, which isn't
keeping him, gets something back (a second-round pick, or cash) instead of losing him for nothing.
"""
from __future__ import annotations

import hashlib
from typing import Any

from .cap_rules import season_start
from .utils import stable_id

MIN_YEARS = 3
MAX_YEARS = 4
RAISE = 0.05
BYC_RAISE = 0.20

# Matching thresholds, 2023-24 dollars scaled to 2026-27 by the cap (164.961 / 136.021).
MATCH_SMALL_2026 = 9_096_000
MATCH_LARGE_2026 = 35_171_000
MATCH_PLUS_2026 = 303_000
MATCH_MIDDLE_PLUS_2026 = 9_096_000

RULES = {
    # A sign-and-trade candidate is a rotation player (the 22 real ones were starters and rotation players).
    "min_minutes": 18.0,
    "min_ask_millions": 6.0,
    # Receivers: his likely suitors (the market's own ranking), the first few.
    "suitors": 6,
    # What an AI receiving team will pay him, as shares of his ask (its own market bids run 0.9 to 1.2 times it).
    "salary_steps": (1.0, 1.1, 1.2),
    # A receiver wants him in its rotation: fewer than this many better players already on its roster.
    "rotation_places": 9,
    # How often a legal, wanted sign-and-trade is actually agreed on a given day. Real summers had 3-11 (2023: 3,
    # 2024: 11, 2025: 4, 2026: 4); set on the 2027 replay.
    "agree_rate": 0.35,
    # Filler: bench players (under this many projected minutes) the receiving team sends to match salary.
    "filler_max_minutes": 20.0,
    # Your proposals he will turn down for one destination on one game date before he stops listening until tomorrow.
    "player_tries": 2,
}


def _hash(*parts: Any) -> float:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()
    return int(digest[:8], 16) / 0xFFFFFFFF


def _m(value: float) -> str:
    return f"${float(value) / 1e6:.2f}M"


def _abbrev(team_id: str | None) -> str:
    return str(team_id or "").replace("team_", "").upper()


def _bird_words(bird: dict[str, Any] | None) -> str:
    from .cap_ledger import ROUTE_LABELS
    if not bird:
        return "rights"
    return ROUTE_LABELS.get(f"bird_{bird.get('level')}", "Bird rights")


def store(save: dict[str, Any]) -> list[dict[str, Any]]:
    return save.setdefault("sign_and_trades", [])


def over_first_apron(apron_payroll: float, lines: dict[str, float]) -> bool:
    """A team over the first apron cannot receive a sign-and-trade."""
    return apron_payroll > lines["first_apron"]


def matching_limit(outgoing: float, season: str) -> float:
    """The most salary an over-the-cap team below the first apron may take back for ``outgoing``."""
    from .cap_ledger import scaled
    small, large = scaled(MATCH_SMALL_2026, season), scaled(MATCH_LARGE_2026, season)
    plus, middle = scaled(MATCH_PLUS_2026, season), scaled(MATCH_MIDDLE_PLUS_2026, season)
    outgoing = float(outgoing)
    if outgoing <= 0:
        return 0.0
    if outgoing <= small:
        return outgoing * 2.0 + plus
    if outgoing <= large:
        return outgoing + middle
    return outgoing * 1.25 + plus


def window_open(save: dict[str, Any], when: str | None = None) -> bool:
    """From the day talks with other teams open (June 30) until opening night."""
    from .offseason_calendar import offseason_dates, opening_night
    when = str(when or (save.get("state") or {}).get("current_date") or "")
    phase = str((save.get("state") or {}).get("phase") or "")
    season = str((save.get("meta") or {}).get("season") or "2026-27")
    start = season_start(season)
    if phase in {"free_agency", "offseason", "training_camp"}:
        return when >= offseason_dates(start + 1, save)["market_opens"]
    if phase == "preseason":
        return when < opening_night(start, save).isoformat()
    return False


def _player_salary(active: dict[str, Any], save: dict[str, Any], player_id: str, season: str) -> float:
    from .cap_ledger import cap_charge, season_row, team_contracts  # noqa: F401
    override = (save.get("contract_overrides") or {}).get(player_id)
    rows = (override or {}).get("seasons") if override else None
    if not rows:
        contract = next((c for c in active.get("contracts", []) if c.get("player_id") == player_id), {})
        rows = contract.get("seasons") or []
    row = next((r for r in rows if r.get("season") == season and r.get("salary") is not None), None)
    return float(cap_charge(row)) if row else 0.0


def quote(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str, receiver: str,
          salary: float, years: int, *, outgoing_ids: list[str] | None = None, pick_ids: list[str] | None = None,
          when: str | None = None) -> dict[str, Any]:
    """Is this sign-and-trade legal? Every rule checked and explained in plain words, with the numbers.

    ``salary``: first-year salary (dollars); ``outgoing_ids``: players the receiving team sends back (salary
    matching); ``pick_ids``: picks it sends. Returns {ok, problems, notes, schedule, base_year, ...}."""
    from . import cap_ledger
    from .cap_ledger import cap_year, incumbent_bird, raise_schedule, team_payroll, true_max_salary, years_of_service
    when = str(when or (save.get("state") or {}).get("current_date") or "")
    season = cap_year(save)
    pid = str(player["id"])
    outgoing_ids = [str(x) for x in outgoing_ids or []]
    pick_ids = [str(x) for x in pick_ids or []]
    problems: list[str] = []
    notes: list[str] = []
    years = int(years or MIN_YEARS)
    salary = float(salary)
    if not window_open(save, when):
        problems.append("Sign-and-trades happen between the start of free agency (June 30) and opening night.")
    if sender == receiver:
        problems.append("The receiving team must be a different team.")
    if pid not in set(save.get("free_agent_player_ids") or []):
        problems.append(f"{player.get('name')} is not an unsigned free agent.")
    from .offer_sheets import pending_sheet
    if pending_sheet(save, pid):
        problems.append(f"{player.get('name')} has signed an offer sheet: his team can match it or let him go.")
    bird = incumbent_bird(active, save, player, sender)
    if not bird:
        problems.append(f"{_abbrev(sender)} doesn't hold his rights (he must have finished last season with them, "
                        "and they must not have renounced him).")
    if not MIN_YEARS <= years <= MAX_YEARS:
        problems.append(f"A sign-and-trade runs {MIN_YEARS} or {MAX_YEARS} seasons.")
    service = years_of_service(player, season)
    previous = float((bird or {}).get("previous_salary") or 0.0)
    maximum = true_max_salary(season, service, previous)
    if salary > maximum + 1:
        problems.append(f"{_m(salary)} is above his maximum salary ({_m(maximum)}).")
    if bird and salary > float(bird.get("limit") or 0.0) + 1:
        problems.append(f"{_abbrev(sender)}'s {_bird_words(bird)} let it pay him at most "
                        f"{_m(float(bird.get('limit') or 0.0))} in the first year.")
    minimum = cap_ledger.minimum_salary(season, service)
    if salary < minimum:
        problems.append(f"The salary is below his minimum ({_m(minimum)}).")
    schedule = raise_schedule(salary, years, RAISE)
    seasons = [cap_ledger._label(season_start(season) + k) for k in range(years)]
    # Sending team's books.
    sender_pay = team_payroll(active, save, sender, season, today=when)
    sender_over_cap = sender_pay["cap_payroll"] - float(next((h["amount"] for h in sender_pay["holds"]
                                                              if h["player_id"] == pid), 0.0)) + salary \
        > sender_pay["lines"]["salary_cap"]
    big_raise = bool(bird) and bird.get("level") in {"full", "early"} and previous > 0 and salary > previous * (1 + BYC_RAISE)
    outgoing_salary = salary
    base_year = None
    if big_raise and sender_over_cap:
        outgoing_salary = max(previous, salary / 2.0)
        base_year = {"previous": previous, "new": salary, "counts_out": outgoing_salary,
                     "words": f"Base-year compensation: his raise is over 20% and {_abbrev(sender)} is over the cap, so "
                              f"he counts {_m(outgoing_salary)} going out (the greater of his old salary and half the "
                              f"new one) and {_m(salary)} coming in."}
        notes.append(base_year["words"])
    # Receiving team's books.
    recv_pay = team_payroll(active, save, receiver, season, today=when)
    lines = recv_pay["lines"]
    back = sum(_player_salary(active, save, x, season) for x in outgoing_ids)
    recv_tax_after = recv_pay["tax_payroll"] - back + salary
    recv_apron_after = recv_pay["apron_payroll"] - back + salary
    if over_first_apron(recv_pay["apron_payroll"], lines):
        problems.append(f"{_abbrev(receiver)} is over the first apron ({_m(lines['first_apron'])}); a team over it "
                        "can't receive a sign-and-trade.")
    if recv_apron_after > lines["first_apron"] + 1:
        problems.append(f"After the trade {_abbrev(receiver)} would be at {_m(recv_apron_after)}, over the first apron "
                        f"({_m(lines['first_apron'])}), where it would be hard-capped.")
    ceiling = recv_pay.get("hard_cap")
    if ceiling and recv_apron_after > float(ceiling["amount"]) + 1:
        problems.append(f"{_abbrev(receiver)} is hard-capped at {_m(ceiling['amount'])} already.")
    recv_cap_after = recv_pay["cap_payroll"] - back + salary
    via_room = recv_cap_after <= lines["salary_cap"] + 1
    match_limit = matching_limit(back, season)
    if via_room:
        notes.append(f"{_abbrev(receiver)} takes him into cap room (cap payroll after {_m(recv_cap_after)}, under the "
                     f"{_m(lines['salary_cap'])} cap).")
    elif salary > match_limit + 1:
        problems.append(f"{_abbrev(receiver)} is over the cap, so it must send back salary: {_m(back)} going out "
                        f"lets it take back at most {_m(match_limit)}, not {_m(salary)}.")
    else:
        notes.append(f"Salary matching: {_abbrev(receiver)} sends {_m(back)} and may take back up to {_m(match_limit)}.")
    # The sending team's side of matching (it takes back the receiver's players).
    if back > 0:
        sender_cap_after = sender_pay["cap_payroll"] - float(next((h["amount"] for h in sender_pay["holds"]
                                                                  if h["player_id"] == pid), 0.0)) + back
        if sender_cap_after > sender_pay["lines"]["salary_cap"] and back > matching_limit(outgoing_salary, season) + 1:
            problems.append(f"{_abbrev(sender)} would take back {_m(back)}, more than the {_m(matching_limit(outgoing_salary, season))} "
                            f"its {_m(outgoing_salary)} outgoing salary allows.")
        sender_ceiling = sender_pay.get("hard_cap")
        if sender_ceiling and sender_pay["apron_payroll"] + back > float(sender_ceiling["amount"]) + 1:
            problems.append(f"{_abbrev(sender)} is hard-capped and can't take back that salary.")
        # Over the second apron a trade may not add salary (transactions.adds_past_apron), here as well.
        if (sender_pay["apron_payroll"] + back > sender_pay["lines"]["second_apron"]
                and back > outgoing_salary + 250_000):
            problems.append(f"{_abbrev(sender)} is over the second apron, so it can't take back more than the "
                            f"{_m(outgoing_salary)} it sends out.")
    # Players and picks are the receiver's to send.
    roster = save.get("roster_overrides") or {}
    players = {p["id"]: p for p in active.get("players", [])}
    from . import two_way
    for x in outgoing_ids:
        team = roster.get(x, (players.get(x) or {}).get("team_id")) if x in roster else (players.get(x) or {}).get("team_id")
        if team != receiver or two_way.is_two_way(save, x):
            problems.append(f"{(players.get(x) or {}).get('name', x)} is not on {_abbrev(receiver)}'s standard roster.")
        elif cap_ledger.newly_signed_trade_block(save, x, when):
            problems.append(f"{(players.get(x) or {}).get('name', x)} signed recently and can't be traded yet.")
    picks = {p["id"]: p for p in active.get("draft_picks", [])}
    overrides = save.get("draft_pick_overrides") or {}
    for x in pick_ids:
        pick = picks.get(x)
        owner = overrides.get(x, (pick or {}).get("current_owner_team_id"))
        if not pick or owner != receiver or pick.get("_obligation_locked"):
            problems.append(f"Pick {x} is not {_abbrev(receiver)}'s to trade.")
    # Rosters after: the sender takes back players, the receiver adds one minus what it sends.
    sender_room = two_way.standard_room(active, save, sender, when)
    if len(outgoing_ids) > sender_room["open"]:
        problems.append(f"{_abbrev(sender)} has no roster room for the players coming back.")
    recv_room = two_way.standard_room(active, save, receiver, when)
    if recv_room["open"] + len(outgoing_ids) < 1:
        problems.append(f"{_abbrev(receiver)} has no roster room for him.")
    notes.append(f"{_abbrev(receiver)} becomes hard-capped at the first apron ({_m(lines['first_apron'])}) for the rest "
                 f"of {season}.")
    return {
        "ok": not problems, "problems": problems, "notes": notes, "season": season, "player_id": pid,
        "player_name": player.get("name"), "sender": sender, "receiver": receiver, "years": years,
        "salary": salary, "schedule": [{"season": s, "salary": a} for s, a in zip(seasons, schedule)],
        "bird": bird, "base_year": base_year, "outgoing_salary": outgoing_salary, "incoming_salary": salary,
        "back_salary": back, "matching_limit": match_limit, "via_room": via_room,
        "receiver_apron_after": recv_apron_after, "receiver_tax_after": recv_tax_after,
        "first_apron": lines["first_apron"], "outgoing_ids": outgoing_ids, "pick_ids": pick_ids,
        "maximum": maximum, "minimum": minimum,
    }


def execute(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any], *, when: str | None = None,
            by: str = "ai", reasons: dict[str, str] | None = None) -> dict[str, Any]:
    """Carry out a legal sign-and-trade (``terms`` from ``quote``): the sending team signs him with its rights (first
    year guaranteed, 5% raises), trades him to the receiving team at once, takes back any players and picks, and the
    receiver is hard-capped at the first apron."""
    from . import cap_ledger
    if not terms.get("ok"):
        raise ValueError("; ".join(terms.get("problems") or ["Not a legal sign-and-trade."]))
    when = str(when or (save.get("state") or {}).get("current_date") or "")
    pid, sender, receiver, season = terms["player_id"], terms["sender"], terms["receiver"], terms["season"]
    schedule = terms["schedule"]
    bird = terms.get("bird") or {}
    seasons = []
    for k, row in enumerate(schedule):
        seasons.append({"season": row["season"], "salary": int(round(row["salary"])), "option_type": None,
                        "guarantee_status": "sign_and_trade", "protection_basis": "negotiated",
                        "guaranteed_salary": int(round(row["salary"]))})
    trade_date = cap_ledger.trade_eligible_date(when, season)
    save.setdefault("contract_overrides", {})[pid] = {
        "team_id": receiver, "seasons": seasons, "status": "sign_and_trade", "original_contract_years": len(seasons),
        "signed_season": season, "signed_date": when, "payment_route": "bird",
        "payment_label": f"{_abbrev(sender)}'s {_bird_words(bird)} (sign-and-trade)",
        "bird_level": bird.get("level"), "salary_schedule": [s["salary"] for s in seasons],
        "cap_charges": [s["salary"] for s in seasons], "trade_eligible_date": trade_date,
        "sign_and_trade": {"from_team_id": sender, "to_team_id": receiver, "date": when,
                           "outgoing_salary": round(terms["outgoing_salary"]),
                           "base_year_compensation": bool(terms.get("base_year"))}}
    roster = save.setdefault("roster_overrides", {})
    roster[pid] = receiver
    for x in terms["outgoing_ids"]:
        roster[x] = sender
        override = (save.get("contract_overrides") or {}).get(x)
        if override:
            override["team_id"] = sender
    from .transactions import update_retraded_pick_obligation
    for x in terms["pick_ids"]:
        save.setdefault("draft_pick_overrides", {})[x] = sender
        update_retraded_pick_obligation(save, x, sender, when)
    save["free_agent_player_ids"] = sorted(set(save.get("free_agent_player_ids") or []) - {pid})
    save["re_signing_rights"] = [r for r in save.get("re_signing_rights", []) or [] if r.get("player_id") != pid]
    for bid in save.get("free_agent_offers", []) or []:
        if bid.get("player_id") == pid and bid.get("status") == "active":
            bid["status"] = "player_signed_elsewhere"
            cap_ledger.release(bid)
    if terms.get("via_room"):
        cap_ledger.commit(save, receiver, pid, {"route": "cap_room", "season": season, "years": len(seasons),
                                                 "amount": terms["salary"], "salary": terms["salary"]}, when)
    cap_ledger.trigger_hard_cap(save, receiver, season, "first_apron", "receiving a sign-and-trade", when)
    for team in (sender, receiver):
        save.setdefault("rotation_snapshots", {}).pop(team, None)
        save.setdefault("starting_lineups", {}).pop(team, None)
    names = {p["id"]: p.get("name") for p in active.get("players", [])}
    sent_back = [names.get(x, x) for x in terms["outgoing_ids"]]
    back_words = ", ".join(sent_back + ([f"{len(terms['pick_ids'])} pick{'s' if len(terms['pick_ids']) > 1 else ''}"]
                                        if terms["pick_ids"] else []) + (["cash"] if terms.get("cash") else []))
    headline = (f"Sign-and-trade: {_abbrev(sender)} re-signed {terms['player_name']} ({len(seasons)} years, "
                f"{_m(terms['salary'])} to start) and traded him to {_abbrev(receiver)}"
                f"{' for ' + back_words if back_words else ''}.")
    record = {"id": stable_id("sign_and_trade", season, pid, when), "date": when, "season": season, "player_id": pid,
              "name": terms["player_name"], "sender": sender, "receiver": receiver, "years": len(seasons),
              "salary": round(terms["salary"]), "outgoing_salary": round(terms["outgoing_salary"]),
              "base_year": bool(terms.get("base_year")), "via_room": bool(terms.get("via_room")),
              "players_back": terms["outgoing_ids"], "picks_back": terms["pick_ids"], "cash": bool(terms.get("cash")),
              "by": by, "reasons": dict(reasons or {})}
    store(save).append(record)
    # BUG-BATCH: why he is leaving the team that re-signed him. The sending team's deal is the one "offer to stay", so
    # the reason is about where he goes (a contender, a ring, a bigger role), not about money.
    from .franchise_ties import departure, departure_clause
    mover = next((p for p in active.get("players", []) if p.get("id") == pid), None) or {"id": pid, "name": terms["player_name"]}
    deal = {"aav_millions": terms["salary"] / 1_000_000, "years": len(seasons)}
    departed = departure(active, save, mover, receiver, aav_millions=deal["aav_millions"], years=deal["years"], own_offer=deal)
    if departed:
        headline = f"{headline[:-1]}, {departure_clause(departed)}."
        record["departure"] = departed
    log = {"id": stable_id("transaction_log", "sign_and_trade", pid, when), "date": when, "transaction_type": "trade",
           "proposal_id": stable_id("sign_and_trade", season, pid, when), "status": "applied_to_save_ledger",
           "teams": [sender, receiver],
           "assets": {"from_assets": [{"kind": "player", "id": pid, "label": terms["player_name"],
                                       "sign_and_trade": True, **({"departure": departed} if departed else {})}],
                      "to_assets": [{"kind": "player", "id": x, "label": names.get(x, x)} for x in terms["outgoing_ids"]]
                      + [{"kind": "pick", "id": x} for x in terms["pick_ids"]]},
           "evaluations": [], "source_ids": ["src_contract_market_config_v1"], "sign_and_trade": True,
           "notes": "Sign-and-trade (FA-REAL slice 4)."}
    if reasons:
        log["trade_reasons"] = {_abbrev(k): v for k, v in reasons.items()}
    save.setdefault("transaction_logs", []).append(log)
    from .save import add_league_event, add_news
    add_news(save, "trade", headline, date_value=when)
    add_league_event(save, "trade", headline, date_value=when, team_ids=[sender, receiver],
                     player_ids=[pid, *terms["outgoing_ids"]], importance=0.66,
                     details={"sign_and_trade": True, "player_id": pid})
    return record


# ---------------------------------------------------------------------------------------------------------------------
# Choosing what goes back

def filler_options(active: dict[str, Any], save: dict[str, Any], receiver: str, needed: float, season: str,
                   when: str, *, for_player: str | None = None) -> list[str] | None:
    """The fewest bench players (and least salary) the receiving team can send so that ``needed`` incoming salary
    matches; None if no such package of up to two players exists. ``for_player``: nobody rated above him is offered."""
    from . import cap_ledger, two_way
    from .save import display_minutes_projection, player_attribute_summary
    from .transactions import goat_exception_player
    overall = lambda x: float(player_attribute_summary(active, x).get("overall") or 0.0)
    most = overall(for_player) if for_player else None
    core = set(((save.get("team_plans") or {}).get(receiver) or {}).get("core_ids") or [])
    players = {p["id"]: p for p in active.get("players", [])}
    bench = []
    for pid in two_way.standard_roster_ids(active, save, receiver):
        player = players.get(pid)
        if not player or pid in core or goat_exception_player(player):
            continue
        if display_minutes_projection(player) >= float(RULES["filler_max_minutes"]):
            continue
        if cap_ledger.newly_signed_trade_block(save, pid, when):
            continue
        if most is not None and overall(pid) > most:
            continue
        salary = _player_salary(active, save, pid, season)
        if salary > 0:
            bench.append((salary, pid))
    bench.sort()
    for salary, pid in bench:
        if matching_limit(salary, season) >= needed:
            return [pid]
    for i in range(len(bench)):
        for j in range(i + 1, len(bench)):
            total = bench[i][0] + bench[j][0]
            if matching_limit(total, season) >= needed:
                return [bench[i][1], bench[j][1]]
    return None


def second_round_pick(active: dict[str, Any], save: dict[str, Any], team_id: str, season: str) -> str | None:
    """The receiving team's own unprotected future second-round pick to send (a departing free agent's usual price)."""
    overrides = save.get("draft_pick_overrides") or {}
    next_draft = season_start(season) + 1
    options = []
    for pick in active.get("draft_picks", []):
        owner = overrides.get(pick["id"], pick.get("current_owner_team_id"))
        if (owner == team_id and pick.get("original_team_id") == team_id and int(pick.get("round") or 0) == 2
                and not pick.get("protections") and not pick.get("_obligation_locked")
                and str(pick.get("status") or "") not in {"used_draft_pick", "forfeited"}
                and str(pick.get("season") or "").isdigit() and int(pick["season"]) >= next_draft):
            options.append((int(pick["season"]), pick["id"]))
    return sorted(options)[0][1] if options else None


# ---------------------------------------------------------------------------------------------------------------------
# Who agrees

def _player_row(active: dict[str, Any], player_id: str) -> dict[str, Any]:
    from .save import players_by_id_index
    return players_by_id_index(active).get(player_id) or {"id": player_id}


def _ask(save: dict[str, Any], player_id: str) -> float:
    """His current asking price, in dollars (0 when none is on record)."""
    asks = (save.get("free_agency_state") or {}).get("player_asks_millions") or {}
    return float(asks.get(player_id) or 0.0) * 1e6


def _years(player: dict[str, Any]) -> int:
    return MAX_YEARS if float(player.get("display_age", player.get("age")) or 27) <= 29 else MIN_YEARS


def _refuse(who: str, reason: str) -> dict[str, Any]:
    return {"ok": False, "who": who, "reason": reason}


def suitor_ids(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str) -> list[str]:
    """The AI teams pursuing him, best first (the market's own ranking), a team that planned this trade ahead."""
    from .play import ai_free_agency_suitors, market_research_by_id
    from .save import human_controlled_team_ids
    from .summer_plans import sign_and_trade_planner
    humans = human_controlled_team_ids(save)
    teams = [t for t in active.get("teams", []) if t["id"] not in humans and t["id"] != sender]
    market = market_research_by_id(active, save).get(player["id"]) or {}
    seed = int((save.get("meta") or {}).get("seed") or 1)
    ids = [t["id"] for t in ai_free_agency_suitors(active, save, player, teams, market, seed, 9)][:int(RULES["suitors"])]
    planner = sign_and_trade_planner(save, player["id"])
    if planner and planner != sender and planner not in humans:
        ids = [planner] + [t for t in ids if t != planner]
    return ids


def player_answer(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any]) -> dict[str, Any]:
    """The player judges a sign-and-trade as a signing offer from the new team (play.user_offer_verdict, the rule your
    own free-agent offers meet): today's bar, the best rival bid, and what that team means to him. His old team's bid
    is not a rival here: it is the other party to this deal (an AI team still bidding refuses it itself). Reads only."""
    from . import play
    player = _player_row(active, terms["player_id"])
    team = next((t for t in active.get("teams", []) if t["id"] == terms["receiver"]), {"id": terms["receiver"]})
    salary, years = terms["salary"] / 1e6, int(terms["years"])
    market = play.user_offer_market_terms(active, save, player, team, ignore_team_ids={terms["sender"]})
    context = play.user_offer_context(active, save, player, team, years)
    interest = play.user_offer_interest(player, salary, years, True, market, context)
    verdict = play.user_offer_verdict(interest, salary, market)
    name, club = terms["player_name"], _abbrev(terms["receiver"])
    if verdict == "accept":
        return {"ok": True, "who": "", "reason": ""}
    # A rival's terms stay his business (the words a direct offer gets). Which reason is said does not move with your
    # terms, so changing them cannot work out the rival's.
    if verdict != "outside_salary_bounds" and _rival_leads(market):
        return _refuse("player", f"{name} likes {_abbrev(market['best_rival']['team_id'])}'s offer better. More money, "
                                 "or the length he prefers, may beat it.")
    if verdict == "outside_salary_bounds":
        return _refuse("rules", f"That salary is outside what {name}'s contract can be.")
    if salary < play.USER_OFFER_MIN_SHARE_OF_ASK * market["ask_millions"]:
        return _refuse("player", f"{name} won't go that far below his asking price.")
    state = save.get("free_agency_state") or {}
    if market["mode"] == "market" and int(market["day"]) < int(state.get("day_count") or 5):
        return _refuse("player", f"{name} isn't ready to commit to {club} on day {market['day']} of free agency: he "
                                 "wants to hear from the market first. A better offer or a few days may change that.")
    return _refuse("player", f"This offer doesn't interest {name} enough to join {club}.")


def _rival_leads(market: dict[str, Any]) -> bool:
    """A rival bid is what he is holding your offer against (it asks more of you than the day's bar does)."""
    rival = market.get("best_rival")
    return bool(rival) and float(rival["interest"]) >= float(market["bar"])


def receiver_answer(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any]) -> dict[str, Any]:
    """An AI receiving team's basketball and money reasons for making this trade."""
    from . import cap_ledger, two_way
    from .payroll_plan import payroll_check, plain_words
    from .play import live_ai_bids
    from .save import display_minutes_projection, player_attribute_summary
    pid, receiver, season, salary = terms["player_id"], terms["receiver"], terms["season"], terms["salary"]
    player = _player_row(active, pid)
    club, name = _abbrev(receiver), terms["player_name"]
    ask = _ask(save, pid)
    if display_minutes_projection(player) < float(RULES["min_minutes"]) or ask < float(RULES["min_ask_millions"]) * 1e6:
        return _refuse("receiver", f"{club} won't give anything up for a player in {name}'s role.")
    if receiver not in suitor_ids(active, save, player, terms["sender"]):
        return _refuse("receiver", f"{club} isn't pursuing {name}.")
    overall = lambda x: float(player_attribute_summary(active, x).get("overall") or 0.0)
    ability = overall(pid)
    if any(overall(x) > ability for x in terms["outgoing_ids"]):
        return _refuse("receiver", f"{club} won't send back a better player than {name}.")
    better = sum(1 for other in two_way.standard_roster_ids(active, save, receiver)
                 if other not in terms["outgoing_ids"] and overall(other) > ability)
    if better >= int(RULES["rotation_places"]):
        return _refuse("receiver", f"{club} doesn't see a rotation place for {name}.")
    if salary > ask * max(RULES["salary_steps"]) + 1:
        return _refuse("receiver", f"{club} won't pay {name} that much.")
    if cap_ledger.quote(active, save, receiver, player, salary, int(terms["years"]), season=season, bird=None).get("ok"):
        return _refuse("receiver", f"{club} can sign {name} outright, so it has no reason to give anything up.")
    # It must still be able to fill its roster to the minimum under the hard cap the trade triggers (two replays left
    # receivers at 10-11 players, unable to add a minimum contract), with its own live bids still fitting under it
    # (Memphis and Detroit each bid the mid-level on Kelly Oubre in the 2028 test market, then took a sign-and-trade
    # whose hard cap made those bids illegal).
    standard_after = two_way.standard_roster_count(active, save, receiver) + 1 - len(terms["outgoing_ids"])
    fill = max(0, 15 - standard_after) * float(cap_ledger.minimum_salary(season, 2))
    live = sum(float(o.get("aav_millions") or 0.0) for o in live_ai_bids(save, receiver, exclude_player_id=pid))
    if terms["receiver_apron_after"] + fill + live * 1_000_000 > terms["first_apron"] + 1:
        return _refuse("receiver", f"{club} couldn't fill out its roster under the hard cap this would set.")
    check = payroll_check(active, save, receiver, season, add_salary=salary, remove_salary=terms["back_salary"],
                          roster_delta=1 - len(terms["outgoing_ids"]), minutes=display_minutes_projection(player),
                          kind="free_agency", age=player.get("display_age", player.get("age")))
    if not check["ok"]:
        return _refuse("receiver", f"{club} says no: {plain_words(check)}")
    return {"ok": True, "who": "", "reason": ""}


def _assets(terms: dict[str, Any]) -> list[dict[str, str]]:
    return ([{"kind": "player", "id": x} for x in terms["outgoing_ids"]]
            + [{"kind": "pick", "id": x} for x in terms["pick_ids"]])


def return_value(active: dict[str, Any], terms: dict[str, Any]) -> float:
    """What the players and picks coming back are worth to the sending team, on the trade market's own scale: their
    value, the luxury tax they add or save, and the cost of salary that buys no minutes. The player it is sending is
    not on its books, so none of that salary is offset: the alternative is losing him for nothing (value 0)."""
    from .trade_tax import money_value
    from .transactions import package_value_for_team
    back = _assets(terms)
    return package_value_for_team(active, back, terms["sender"]) + money_value(active, terms["sender"], back, [])


def _sender_block(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any]) -> str | None:
    """Why an AI sending team won't consider it at all, whatever comes back: plain facts, said as they are."""
    from .offseason_decisions import restricted_player_ids
    pid, sender, club = terms["player_id"], terms["sender"], _abbrev(terms["sender"])
    if "offseason_decisions" in save and pid in restricted_player_ids(save):
        return f"{club} can match any offer to {terms['player_name']} and isn't ready to let him go."
    if any(o.get("player_id") == pid and o.get("team_id") == sender and o.get("status") == "active"
           for o in save.get("free_agent_offers", []) or []):
        return f"{club} is still trying to re-sign him."
    # A receiver with no second-round pick of its own sends cash instead.
    if not terms["pick_ids"] and not terms["outgoing_ids"] and second_round_pick(active, save, terms["receiver"],
                                                                                 terms["season"]):
        return f"{club} wants something back: add a pick."
    return None


def sender_answer(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any]) -> dict[str, Any]:
    """An AI sending team: does it give up on keeping him, and is the return better than nothing?"""
    block = _sender_block(active, save, terms)
    if block:
        return _refuse("sender", block)
    if (terms["pick_ids"] or terms["outgoing_ids"]) and return_value(active, terms) < 0:
        return _refuse("sender", f"{_abbrev(terms['sender'])} won't take on that salary, even to get something for a "
                                 "player it is losing.")
    return {"ok": True, "who": "", "reason": ""}


def ai_answer(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any], user_team: str | None) -> dict[str, Any]:
    """Would the player and the AI side(s) agree? ``user_team`` decides for itself (None for two AI teams). Reads
    only: asking has no consequences.

    With a person on one side the teams answer first and the player last (``propose``: a team's no is free, so it must
    not depend on whether he would have said yes). Between two AI teams he goes first, which is the cheaper order."""
    from .transactions import with_transaction_context
    active = with_transaction_context(active)   # team values need it; a no-op when the caller already added it
    teams = [check for check, side in ((receiver_answer, terms["receiver"]), (sender_answer, terms["sender"]))
             if side != user_team]
    answer: dict[str, Any] = {"ok": True}
    for check in ([player_answer, *teams] if user_team is None else [*teams, player_answer]):
        answer = check(active, save, terms)
        if not answer["ok"]:
            break
    return answer if not answer["ok"] else {"ok": True, "who": "", "reason": "Everyone agrees."}


def _read(band: str, line: str) -> dict[str, str]:
    from .trade_offers import BAND_WORDS
    return {"band": band, "word": BAND_WORDS[band], "line": line}


def private_read(active: dict[str, Any], save: dict[str, Any], terms: dict[str, Any], user_team: str) -> dict[str, str]:
    """The assistant GM's guess at whether it would happen, in the Trade Builder's words. Never the yes or no: that
    comes when it is proposed. A plain fact (a team not pursuing him, a team still bidding) is said outright; whatever
    turns on a price is blurred by a hidden offset that stays put for two weeks, so checking again teaches nothing."""
    from . import play
    from . import trade_offers as offers
    from .transactions import with_transaction_context
    active = with_transaction_context(active)
    if terms["receiver"] != user_team:
        answer = receiver_answer(active, save, terms)
        if not answer["ok"]:
            return _read("no", answer["reason"])
    if terms["sender"] != user_team:
        block = _sender_block(active, save, terms)
        if block:
            return _read("no", block)
    player = _player_row(active, terms["player_id"])
    team = next((t for t in active.get("teams", []) if t["id"] == terms["receiver"]), {"id": terms["receiver"]})
    salary, years = terms["salary"] / 1e6, int(terms["years"])
    market = play.user_offer_market_terms(active, save, player, team, ignore_team_ids={terms["sender"]})
    name, club = terms["player_name"], _abbrev(terms["receiver"])
    bounds = market.get("salary_bounds_millions")
    if bounds and not bounds[0] <= salary <= bounds[1]:
        return _read("no", f"That salary is outside what {name}'s contract can be.")
    context = play.user_offer_context(active, save, player, team, years)
    interest = play.user_offer_interest(player, salary, years, True, market, context)
    rival = market["best_rival"]
    needed = max(float(market["bar"]), float(rival["interest"]) if rival else 0.0)
    ask = float(market["ask_millions"])
    # In interest points, as offer_interest_score counts salary against his ask (52 of them per whole ask).
    margin = min(interest - needed, (salary - play.USER_OFFER_MIN_SHARE_OF_ASK * ask) * 52.0 / ask)
    today = str((save.get("state") or {}).get("current_date") or "")
    shift = offers.READ_SPREAD["reputation"] * offers.read_offset(save, f"snt:{player['id']}", user_team, today)
    if _rival_leads(market):
        words = (f"{name} likes {_abbrev(rival['team_id'])}'s offer better right now. More money, or the length he "
                 "prefers, may beat it.")
    elif market["mode"] == "market" and int(market["day"]) < int((save.get("free_agency_state") or {}).get("day_count")
                                                                  or 5):
        words = f"{name} is holding out early in free agency. More money, or the length he prefers, may change that."
    else:
        words = f"{name} wants more to join {club}: more money, or the length he prefers."
    sides = [(offers.band_for(margin + shift), words)]
    if terms["sender"] != user_team and (terms["pick_ids"] or terms["outgoing_ids"]):
        sides.append((offers.band_for(return_value(active, terms) + shift),
                      f"{_abbrev(terms['sender'])} isn't keen on what would come back."))
    band, line = min(sides, key=lambda side: offers.BAND_ORDER.index(side[0]))
    if band == "yes":
        line = "Looks good on all sides. You'll know when you propose it."
    return _read(band, line)


def asset_names(active: dict[str, Any], terms: dict[str, Any]) -> list[str]:
    """What the receiving team gives up, by name: the confirmation says exactly this."""
    from .transactions import pick_display_label
    picks = {p["id"]: p for p in active.get("draft_picks", [])}
    names = [str(_player_row(active, pid).get("name") or pid) for pid in terms["outgoing_ids"]]
    names += [pick_display_label(active, picks[pid]) if pid in picks else str(pid) for pid in terms["pick_ids"]]
    return names or ["cash"]


def _salaries(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str) -> list[float]:
    """The salaries a receiving team goes through, lowest first: his ask, then a step or two up (as far as his old
    team can re-sign him to)."""
    from . import cap_ledger
    ask = _ask(save, player["id"])
    bird = cap_ledger.incumbent_bird(active, save, player, sender) or {}
    ceiling = float(bird.get("limit") or 0.0) or ask * max(RULES["salary_steps"])
    return sorted({min(ask * step, max(ask, ceiling)) for step in RULES["salary_steps"]})


def _proposal(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str, receiver: str,
              salary: float, when: str) -> tuple[dict[str, Any] | None, str]:
    """``receiver``'s terms at this salary, with the bench salary and second-round pick it sends."""
    from . import cap_ledger
    pid, season = player["id"], cap_ledger.cap_year(save)
    pay = cap_ledger.team_payroll(active, save, receiver, season, today=when)
    outgoing: list[str] = []
    if pay["cap_payroll"] + salary > pay["lines"]["salary_cap"]:
        outgoing = filler_options(active, save, receiver, salary, season, when, for_player=pid) or []
    pick = second_round_pick(active, save, receiver, season)
    terms = quote(active, save, player, sender, receiver, salary, _years(player), outgoing_ids=outgoing,
                  pick_ids=[pick] if pick else [], when=when)
    if terms["ok"]:
        return terms, ""
    why = (terms["problems"] or ["No deal."])[0]
    if not outgoing and "send back salary" in why:
        why = (f"{_abbrev(receiver)} is over the cap and has no bench salary it would send back to match "
               f"{player.get('name')}.")
    return None, why


def receiver_deal(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str, receiver: str,
                  user_team: str | None, when: str) -> tuple[dict[str, Any] | None, str]:
    """The sign-and-trade an AI ``receiver`` would make: the lowest of its salary steps that everyone agrees to.
    Returns (terms, "") or (None, why not)."""
    reason = "No deal."
    for salary in _salaries(active, save, player, sender):
        terms, why = _proposal(active, save, player, sender, receiver, salary, when)
        if not terms:
            reason = why
            continue
        answer = ai_answer(active, save, terms, user_team)
        if answer["ok"]:
            return terms, ""
        reason = answer["reason"]
    return None, reason


def team_offer(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], sender: str, receiver: str,
               when: str) -> tuple[dict[str, Any] | None, str]:
    """What an AI ``receiver`` puts to you for your free agent: the most it would go to, and what it sends for him. It
    is the team's own decision only, so seeing it says nothing about whether the player agrees."""
    reason = "No deal."
    for salary in reversed(_salaries(active, save, player, sender)):
        terms, why = _proposal(active, save, player, sender, receiver, salary, when)
        if not terms:
            reason = why
            continue
        answer = receiver_answer(active, save, terms)
        if answer["ok"]:
            return terms, ""
        reason = answer["reason"]
    return None, reason


def settle(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], terms: dict[str, Any], user_team: str,
           when: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """What happens when you propose it: (the terms that go through, the answer). When you are trading your own free
    agent the salary shown is the most the team goes to: he signs at the lowest step of it that wins him, with the same
    players and pick coming to you."""
    from .transactions import with_transaction_context
    active = with_transaction_context(active)
    if terms["sender"] == user_team and terms["receiver"] != user_team:
        for salary in _salaries(active, save, player, user_team):
            if salary >= terms["salary"] - 1:
                break
            lower = quote(active, save, player, user_team, terms["receiver"], salary, int(terms["years"]),
                          outgoing_ids=terms["outgoing_ids"], pick_ids=terms["pick_ids"], when=when)
            if lower["ok"]:
                answer = ai_answer(active, save, lower, user_team)
                if answer["ok"]:
                    return lower, answer
    return terms, ai_answer(active, save, terms, user_team)


# ---------------------------------------------------------------------------------------------------------------------
# Two tries a day

def tries(save: dict[str, Any], player_id: str, receiver: str, player_name: str) -> dict[str, Any]:
    """Where you stand with him on joining ``receiver`` today: how often he has said no, whether he has stopped
    listening, and the words for it (None before the first no)."""
    today = str((save.get("state") or {}).get("current_date") or "")
    row = (save.get("sign_and_trade_refusals") or {}).get(f"{player_id}|{receiver}") or {}
    used = int(row.get("count") or 0) if row.get("date") == today else 0
    closed = used >= int(RULES["player_tries"])
    note = None
    if used:
        club = _abbrev(receiver)
        note = (f"{player_name} won't consider another sign-and-trade to {club} until tomorrow." if closed else
                f"{player_name} will hear one more sign-and-trade to {club} today. If he turns that one down too, he "
                "won't look at another until tomorrow.")
        market = save.get("free_agency_state") or {}
        if (str((save.get("state") or {}).get("phase") or "") == "free_agency" and market.get("status") == "active"
                and int(market.get("day") or 1) >= int(market.get("day_count") or 5)):
            note += " This is the last day of free agency, so he may sign elsewhere before then."
    return {"used": used, "closed": closed, "note": note}


def propose(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], terms: dict[str, Any],
            user_team: str, when: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """You propose it: ``settle``, within his limit. Only his own no counts; a team's no leaves you free to change
    what you offer it. Counted in the save, so it holds after a reload."""
    pid, receiver, name = player["id"], terms["receiver"], terms["player_name"]
    before = tries(save, pid, receiver, name)
    if before["closed"]:
        return terms, _refuse("closed", before["note"])
    went, answer = settle(active, save, player, terms, user_team, when)
    if not answer["ok"] and answer["who"] == "player":
        today = str((save.get("state") or {}).get("current_date") or "")
        book = save.setdefault("sign_and_trade_refusals", {})
        for key in [k for k, row in book.items() if row.get("date") != today]:
            del book[key]
        book[f"{pid}|{receiver}"] = {"date": today, "count": before["used"] + 1}
    return went, answer


# ---------------------------------------------------------------------------------------------------------------------
# AI

def ai_pass(active: dict[str, Any], save: dict[str, Any], when: str, *, seed: int = 1, day_key: str = "") -> list[dict[str, Any]]:
    """AI sign-and-trades for one market day (see the module notes for the reasons)."""
    from . import cap_ledger
    from .save import display_minutes_projection, human_controlled_team_ids, players_by_id_index
    from .offseason_decisions import restricted_player_ids
    from .summer_plans import sign_and_trade_planner
    if not window_open(save, when):
        return []
    humans = human_controlled_team_ids(save)
    season = cap_ledger.cap_year(save)
    players = players_by_id_index(active)
    restricted = restricted_player_ids(save)
    rights = {}
    for right in save.get("re_signing_rights", []) or []:
        rights.setdefault(right.get("player_id"), right.get("team_id"))
    done = []
    for pid in sorted(save.get("free_agent_player_ids") or []):
        player = players.get(pid)
        sender = rights.get(pid)
        if not player or not sender or sender in humans or pid in restricted:
            continue
        # Cheap screens before any team is asked (the same answers come from ai_answer).
        if display_minutes_projection(player) < float(RULES["min_minutes"]):
            continue
        if _ask(save, pid) < float(RULES["min_ask_millions"]) * 1e6:
            continue
        if any(o.get("player_id") == pid and o.get("team_id") == sender and o.get("status") == "active"
               for o in save.get("free_agent_offers", []) or []):
            continue   # his team is still trying to keep him
        if not cap_ledger.incumbent_bird(active, save, player, sender):
            continue
        # CAP-ROOM-PLAN: a team that planned this sign-and-trade before the market goes first and skips the daily
        # chance draw (summer_plans.sign_and_trade_planner).
        planner = sign_and_trade_planner(save, pid)
        for receiver in suitor_ids(active, save, player, sender):
            terms, _ = receiver_deal(active, save, player, sender, receiver, None, when)
            if not terms:
                continue
            if receiver != planner and _hash(seed, season, pid, receiver, day_key, "sign-and-trade") >= float(RULES["agree_rate"]):
                continue
            pick, outgoing = bool(terms["pick_ids"]), terms["outgoing_ids"]
            terms["cash"] = not pick
            reasons = {
                receiver: (f"{'had made him its summer target' if receiver == planner else 'wanted'} "
                           f"{player.get('name')} ({display_minutes_projection(player):.0f} minutes) but had no "
                           f"room or exception big enough to sign him outright"),
                sender: (f"wasn't keeping him and got {'a second-round pick' if pick else 'cash'}"
                         f"{' and salary that matched' if outgoing else ''} instead of losing him for nothing"),
            }
            done.append(execute(active, save, terms, when=when, by="ai", reasons=reasons))
            break
    return done


def user_options(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], user_team: str) -> dict[str, Any]:
    """What the room shows for a sign-and-trade involving this free agent and the user's team: as the sending team
    (your own free agent: what each team pursuing him would do), or as the receiving team (another team's free
    agent). Reads only."""
    from . import cap_ledger
    ask = _ask(save, player["id"]) / 1e6
    rights = next((r.get("team_id") for r in save.get("re_signing_rights", []) or [] if r.get("player_id") == player["id"]), None)
    if not window_open(save) or not rights:
        return {"available": False, "reason": "No sign-and-trade: he has no team holding his rights, or the window is closed."}
    season = cap_ledger.cap_year(save)
    years = _years(player)
    when = str((save.get("state") or {}).get("current_date") or "")
    if rights == user_team:
        abbrevs = {t["id"]: t.get("abbrev") for t in active.get("teams", [])}
        rows = []
        for receiver in suitor_ids(active, save, player, user_team):
            terms, why = team_offer(active, save, player, user_team, receiver, when)
            rows.append({"team_id": receiver, "abbrev": abbrevs.get(receiver), "ok": bool(terms),
                         "problems": [why] if why else [], "notes": (terms or {}).get("notes", []),
                         "read": private_read(active, save, terms, user_team) if terms else None,
                         "assets": asset_names(active, terms) if terms else [],
                         "tries": tries(save, player["id"], receiver, str(player.get("name") or "He")),
                         "outgoing_ids": (terms or {}).get("outgoing_ids", []),
                         "pick_ids": (terms or {}).get("pick_ids", []),
                         "salary_millions": round(terms["salary"] / 1e6, 4) if terms else ask,
                         "years": years, "schedule": (terms or {}).get("schedule", []),
                         "base_year": (terms or {}).get("base_year")})
        return {"available": True, "role": "sender", "ask_millions": ask, "years": years, "receivers": rows}
    from . import two_way
    from .save import display_minutes_projection
    players = {p["id"]: p for p in active.get("players", [])}
    bench = []
    for pid in two_way.standard_roster_ids(active, save, user_team):
        player_row = players.get(pid) or {}
        salary = _player_salary(active, save, pid, season)
        if salary <= 0 or cap_ledger.newly_signed_trade_block(save, pid, when):
            continue
        bench.append({"player_id": pid, "name": player_row.get("name"), "salary_millions": round(salary / 1e6, 2),
                      "minutes": display_minutes_projection(player_row)})
    bench.sort(key=lambda row: (row["minutes"], row["salary_millions"]))
    return {"available": True, "role": "receiver", "sender": rights, "sender_abbrev": _abbrev(rights),
            "ask_millions": ask, "years": years, "year_choices": [MIN_YEARS, MAX_YEARS], "bench": bench[:14],
            "pick_id": second_round_pick(active, save, user_team, season),
            "tries": tries(save, player["id"], user_team, str(player.get("name") or "He"))}
