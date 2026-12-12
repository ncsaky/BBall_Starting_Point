"""Training camp: Exhibit 10 camp deals, the 21-to-15 cutdown, and the thinning late market (FA-REAL slice 4).

The rules (2023 CBA Art. II §§3(r)-(s), 11(h), Art. VII §4(k), Art. XXIX, Exhibit A; research
``docs/agents/tasks/fa-realism-research.md``):

- **Exhibit 10** is a camp contract: one season at the player's minimum salary, not guaranteed. A team may carry six at
  once, within the 21-player offseason maximum (two-ways count toward the 21). Only a player without a real market
  takes one (``refusal``; the user's invites and the AI's use the same answer; two-way signings too). Before opening day the team may convert
  it to a two-way contract. If the team waives him before opening day and he joins its G League affiliate (and stays
  60 days), he earns a bonus of up to about $91,000 (2026-27; grown with the cap after). The game records the bonus
  when he clears waivers and joins the affiliate (modelled simply: no 60-day check).
- **The cutdown:** teams carry up to 21 players through camp and must be down to at most 15 standard players and three
  two-ways by the roster deadline, the day before opening night (offseason_calendar.roster_deadline). Waivers last 48
  hours; a player waived two days before the deadline clears before opening night, so his non-guaranteed salary is never
  owed; a later cut owes the days until he clears (contract_protection.waiver_projection already prices this). Claims go
  by worst record (previous season through November 30), paid with cap room, the minimum or an exception (waivers.py).

AI behaviour, from Codex's 2023-2026 evidence (``docs/agents/tasks/roster-edge-evidence.md``): about seven or eight
camp deals per team each summer (median 7-8, range 0-12), signed in waves from August through camp, some waived early so
the affiliate gets their rights; at the cutdown "keep everyone except players on a known Exhibit 10 deal" (85% hit rate),
then depth and guaranteed money; very few camp signees open on the standard roster (0-1 a year on the same deal); about
one in three clubs converts one camp deal to a two-way (8-14 a year). Fringe veterans who go unsigned leave for overseas
clubs with a named reason, mostly limited-minute players (22-47 a summer).

Nothing here signs anyone onto a human team's roster.
"""
from __future__ import annotations

import hashlib
from datetime import date, timedelta
from typing import Any

from .cap_rules import season_start
from .utils import stable_id

EXHIBIT_10_MAXIMUM = 6
AFFILIATE_BONUS_2026 = 91_000           # "about $91,000 in 2026-27" (the CBA's $75,000 base scaled with the cap)
GUARANTEE_DATE_MONTH_DAY = "01-10"      # standard contracts become guaranteed on January 10

RULES = {
    # Waves of AI camp invites (month-day, the roster total to fill to, how many camp deals to waive first). The waived
    # ones join the affiliate (their rights are what many camp deals are for). Together: about 7-8 deals a team.
    # Waves of invites (month-day, roster total to fill to, weakest camp deals waived to the affiliate first). Teams
    # sign in turn, one at a time, so no club takes the whole pool. Together about 7 deals a team.
    "invite_waves": (("07-16", 20, 0), ("08-15", 21, 1), ("09-15", 21, 1), ("09-28", 21, 1)),
    # Undrafted rookies who join the free-agent pool after each draft (the real summer's undrafted signings: 89-108
    # undrafted players signed two-way deals each year, and most camp deals went to undrafted or G League players).
    # OFF (0): 60 generated players a summer made every market day about 50% slower (each league view copies them);
    # camp deals and two-ways come from the existing free-agent pool instead. See the slice-4 report.
    "undrafted_class_size": 0,
    # Who takes a camp deal or a free-agent two-way (``refusal``): a player projected under this many minutes (a rotation player waits for a
    # real offer), asking at most this many times the minimum the deal would pay him, with no standard offer out to him.
    # Twice the minimum keeps the real camp pool (undrafted and G League players ask up to about that early in July).
    "invite_max_minutes": 15.0,
    "invite_max_ask_multiple": 2.0,
    # AI teams also only look at players this young (a team preference, not the player's answer).
    "invite_max_age": 32.0,
    # AI-OVER-SIGNING follow-up, late-summer veterans. After the July market an unsigned player with no standard offer
    # comes down to his minimum by mid-September: (month-day, share of his ask above the minimum he still asks).
    # Real late signers: of 19 veterans who signed in August-September 2022-2025 after a rotation season (or on $5M+),
    # 13 took the minimum and only Al Horford clearly more; the well-paid ones got 0.2-0.5 of their old salary (median
    # 0.3: Christian Wood $2.7M after $14.3M, Kelly Oubre $2.9M after $12.6M, Chris Boucher $3.3M after $10.8M), and at
    # least 8 signed deals that were not guaranteed (Malcolm Brogdon, Precious Achiuwa, Seth Curry, Landry Shamet twice,
    # Rudy Gay, Nassir Little, Marcus Morris). No asking prices were reported, so the halfway step is a judgement; the
    # end point is the evidence's. The game left Fred VanVleet, Kentavious Caldwell-Pope, Bruce Brown and Jay Huff, all
    # at or near their minimum, unsigned through camp in 2028 (docs/agents/tasks/ai-over-signing.md).
    "late_summer_asks": (("08-15", 0.5), ("09-15", 0.0)),
    # From this day until opening night a player with no standard offer takes a camp deal even if he projects as a
    # rotation player (no standard contract is coming: the late signers above signed September 12-30), and AI teams also
    # look at unsigned players of any age who rate above their weakest standard player, to compete for that place.
    "late_summer_from": "09-15",
    # At the cutdown a camp deal stays on the standard roster only if he is among the team's best N players (the same
    # deal made an opening standard roster 0-1 times a year: Horton-Tucker 2024, Diawara 2025).
    "keep_camp_deal_rank": 7,
    # ...unless he is a rotation-level player by the game's own value (among the league's best 30 x 10) whom the team's
    # keep-or-cut score rates above a teammate on a standard deal: then he competes for a place like anyone else and the
    # weakest players go (TALENT-FLOW-1202). Real camp deals go to fringe players, so the rule above is the evidence's;
    # in the game a rotation-level player sometimes reaches camp unsigned, and was cut and left unsigned all season
    # (9-26 a season by the fourth season of two four-season Stage 2 runs).
    "rotation_line_players": 300,
    # The AI cutdown happens this many days before the deadline, so the cuts clear waivers before opening night.
    "cut_days_before_deadline": 2,
    # Overseas: an unsigned veteran with limited NBA minutes (under 14 a game) aged 24-33 leaves with this chance at
    # each pass (Aug 1, Sep 15). Calibrated on the evidence's 22-47 documented overseas movers a summer.
    "overseas_max_minutes": 14.0,
    "overseas_ages": (24.0, 33.0),
    "overseas_passes": ("08-01", "09-15"),
    "overseas_rate": 0.25,
}

# Real clubs that signed NBA free agents in 2023-2026 (Hoops Rumors overseas trackers), with the usual reason.
OVERSEAS_CLUBS = (
    ("Real Madrid", "Spain"), ("FC Barcelona", "Spain"), ("Panathinaikos", "Greece"), ("Olympiacos", "Greece"),
    ("Fenerbahce", "Turkey"), ("Anadolu Efes", "Turkey"), ("Hapoel Tel Aviv", "Israel"), ("Maccabi Tel Aviv", "Israel"),
    ("Bayern Munich", "Germany"), ("AS Monaco", "France"), ("Partizan", "Serbia"), ("Crvena zvezda", "Serbia"),
    ("Virtus Bologna", "Italy"), ("Olimpia Milano", "Italy"), ("Zalgiris", "Lithuania"), ("Melbourne United", "Australia"),
    ("Sydney Kings", "Australia"), ("Shanghai Sharks", "China"), ("Guangdong Southern Tigers", "China"),
    ("Alvark Tokyo", "Japan"), ("Dubai Basketball", "UAE"), ("Paris Basketball", "France"),
)
OVERSEAS_REASONS = (
    "a guaranteed contract and a starting role, which no NBA team offered",
    "more money than an NBA camp invite",
    "a bigger role than the end of an NBA bench",
    "a two-year guaranteed deal close to his NBA salary",
)


def _hash(*parts: Any) -> float:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()
    return int(digest[:8], 16) / 0xFFFFFFFF


def store(save: dict[str, Any]) -> dict[str, Any]:
    root = save.setdefault("camp", {})
    root.setdefault("version", 1)
    root.setdefault("signings", [])
    root.setdefault("bonuses", [])
    root.setdefault("conversions", [])
    root.setdefault("cuts", [])
    root.setdefault("submitted", {})
    root.setdefault("overseas", [])
    root.setdefault("passes", {})
    return root


def _today(save: dict[str, Any]) -> str:
    return str((save.get("state") or {}).get("current_date") or "")


def _season(save: dict[str, Any]) -> str:
    from .cap_ledger import cap_year
    return cap_year(save)


def affiliate_bonus(season: str) -> int:
    from .cap_ledger import scaled
    return scaled(AFFILIATE_BONUS_2026, season)


def is_camp_deal(save: dict[str, Any], player_id: str) -> bool:
    override = (save.get("contract_overrides") or {}).get(str(player_id)) or {}
    return bool(override.get("exhibit_10"))


def _camp_flag(save: dict[str, Any], player_id: str, key: str) -> Any:
    return ((((save.get("contract_overrides") or {}).get(str(player_id)) or {}).get("exhibit_10")) or {}).get(key)


def camp_deal_ids(save: dict[str, Any], team_id: str) -> list[str]:
    roster = save.get("roster_overrides") or {}
    return sorted(pid for pid, override in (save.get("contract_overrides") or {}).items()
                  if override and override.get("exhibit_10") and roster.get(pid) == team_id)


def opening_night(save: dict[str, Any]) -> str:
    """The next opening night: this season's if it is still ahead (preseason), else next season's."""
    from .offseason_calendar import opening_night as opening
    season = str((save.get("meta") or {}).get("season") or "2026-27")
    phase = str((save.get("state") or {}).get("phase") or "")
    start = season_start(season) if phase == "preseason" else season_start(season) + 1
    return opening(start, save).isoformat()


def roster_deadline(save: dict[str, Any]) -> str:
    return (date.fromisoformat(opening_night(save)) - timedelta(days=1)).isoformat()


def clear_by(save: dict[str, Any]) -> str:
    """The last day to waive a player so he clears waivers (48 hours) the day before opening night, so nothing of a
    non-guaranteed salary is owed (the real 2026 practical cut date: October 17 for an October 20 opener)."""
    return (date.fromisoformat(opening_night(save)) - timedelta(days=3)).isoformat()


def words_date(value: str) -> str:
    """'2026-10-18' -> 'October 18' (plain words for the screens)."""
    try:
        day = date.fromisoformat(str(value)[:10])
    except ValueError:
        return str(value)
    return f"{day.strftime('%B')} {day.day}"


def camp_open(save: dict[str, Any], when: str | None = None) -> bool:
    """Camp deals can be signed from the new league year (July 1) until opening night."""
    when = str(when or _today(save))
    phase = str((save.get("state") or {}).get("phase") or "")
    if phase in {"regular_season", "play_in", "playoffs", "draft", "re_signing"}:
        return False
    if phase == "free_agency" and when[5:] < "07-01":
        return False
    return when < opening_night(save)


# ---------------------------------------------------------------------------------------------------------------------
# Signing a camp deal

def refusal(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team_id: str | None = None, *,
            asking_words: str | None = None) -> str:
    """Why he turns down a camp deal from this team (plain words), or "" when he would take it. A camp deal pays his
    minimum with nothing guaranteed, so a player with a real market says no: another team has a standard offer out to
    him, his asking price is well above that minimum, or he projects as a rotation player. ``team_id`` None: any team's
    offer counts. Two-way deals use the same test (two_way.refusal) with their own ``asking_words`` for the price."""
    from .cap_ledger import minimum_salary, years_of_service
    from .play import canonical_free_agent_market_by_id, free_agency_initial_ask
    from .save import display_minutes_projection
    pid = str(player.get("id"))
    bidders = {o.get("team_id") for o in save.get("free_agent_offers", []) or []
               if o.get("player_id") == pid and o.get("status") == "active" and o.get("team_id") != team_id}
    if bidders:
        who = "another team has" if len(bidders) == 1 else f"{len(bidders)} other teams have"
        return f"He turns it down: {who} offered him a standard contract."
    season = _season(save)
    pay = minimum_salary(season, years_of_service(player, season)) / 1e6
    # The asking price the free-agency screen shows and judges standard offers against (play.user_offer_market_terms).
    ask = float(((save.get("free_agency_state") or {}).get("player_asks_millions") or {}).get(pid)
                or free_agency_initial_ask(player, canonical_free_agent_market_by_id(active).get(pid) or {}))
    if ask > float(RULES["invite_max_ask_multiple"]) * pay + 1e-9:
        compare = asking_words or f"and a camp deal pays only his ${pay:.1f}M minimum, not guaranteed"
        return f"He turns it down: he's asking ${ask:.1f}M a season, {compare}."
    minutes = display_minutes_projection(player)
    if minutes >= float(RULES["invite_max_minutes"]) and not late_summer(save):
        return (f"He turns it down: he projects for {minutes:.0f} minutes a game, and a rotation player waits for a "
                "standard contract.")
    return ""


def late_summer(save: dict[str, Any], when: str | None = None) -> bool:
    """From RULES["late_summer_from"] until opening night: no standard contract is coming for a player still unsigned."""
    when = str(when or _today(save))
    return when[5:] >= str(RULES["late_summer_from"]) and camp_open(save, when)


def lower_late_summer_asks(save: dict[str, Any], keep: float) -> int:
    """After the July market: every unsigned free agent with no standard offer out to him and no restricted rights held
    asks only ``keep`` of what he asked above his minimum (RULES["late_summer_asks"]). Returns how many came down. The
    free-agency screen shows the same asking price (the user's offers are judged against it)."""
    from .offseason_decisions import restricted_player_ids
    state = save.get("free_agency_state") or {}
    asks = state.get("player_asks_millions") or {}
    bounds = state.get("fitted_ask_salary_bounds_millions") or {}
    if state.get("status") != "completed" or not asks:
        return 0
    bidders = {o.get("player_id") for o in save.get("free_agent_offers") or [] if o.get("status") == "active"}
    held = set(restricted_player_ids(save))
    lowered = 0
    for pid in save.get("free_agent_player_ids") or []:
        if pid not in asks or pid in bidders or pid in held or not bounds.get(pid):
            continue
        ask, floor = float(asks[pid]), float(bounds[pid][0])
        new = round(floor + max(0.0, ask - floor) * float(keep), 1)
        if new < ask - 0.05:
            asks[pid] = new
            lowered += 1
    return lowered


def invite_quote(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team_id: str,
                 when: str | None = None) -> dict[str, Any]:
    """Can this team sign him to a camp deal today? {ok, reason, payment, bonus}."""
    from . import two_way
    when = str(when or _today(save))
    pid = str(player.get("id"))
    if not camp_open(save, when):
        return {"ok": False, "reason": "Camp deals are signed between July 1 and opening night."}
    if pid not in set(save.get("free_agent_player_ids") or []):
        return {"ok": False, "reason": "He is not a free agent."}
    from .waivers import pending_ids
    from .offseason_decisions import restricted_player_ids
    if pid in pending_ids(save):
        return {"ok": False, "reason": "He is on waivers."}
    if pid in set(restricted_player_ids(save)) or pid in two_way.restricted_two_way_ids(save):
        return {"ok": False, "reason": "He is a restricted free agent; his team holds his rights."}
    refused = refusal(active, save, player, team_id)
    if refused:
        return {"ok": False, "reason": refused}
    if len(camp_deal_ids(save, team_id)) >= EXHIBIT_10_MAXIMUM:
        return {"ok": False, "reason": f"A team may carry {EXHIBIT_10_MAXIMUM} camp deals at once."}
    room = two_way.standard_room(active, save, team_id, when)
    if room["open"] <= 0:
        return {"ok": False, "reason": room["reason"]}
    season = _season(save)
    from .save import minimum_contract_payment
    from .cap_ledger import team_payroll
    payment = minimum_contract_payment(player, season, 1)
    payment["trade_eligible_date"] = None
    payroll = team_payroll(active, save, team_id, season, today=when)
    ceiling = payroll.get("hard_cap")
    if ceiling and payroll["apron_payroll"] + float(payment["amount"]) > float(ceiling["amount"]) + 1:
        return {"ok": False, "reason": f"Hard-capped at ${float(ceiling['amount']) / 1e6:.1f}M: even a camp deal counts "
                                       "on the payroll."}
    bonus = affiliate_bonus(season)
    return {"ok": True, "reason": "", "payment": payment, "bonus": bonus, "season": season,
            "salary_millions": round(float(payment["salary"]) / 1e6, 3),
            "words": (f"One season at his minimum (${float(payment['salary']) / 1e6:.2f}M), not guaranteed until "
                      f"January 10. Waive him before opening night and he can join your G League affiliate for a "
                      f"bonus of up to ${bonus / 1e3:,.0f}K; or convert it to a two-way before opening day.")}


def invite(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team_id: str, *,
           when: str | None = None, by: str = "ai", for_a_place: bool = False) -> dict[str, Any]:
    """Sign a camp deal (raises ValueError when not allowed). ``for_a_place``: a late-summer invite to compete for a
    standard place (place_invites); at the cutdown he is judged like any teammate, not as a fringe camp body."""
    when = str(when or _today(save))
    quote = invite_quote(active, save, player, team_id, when)
    if not quote["ok"]:
        raise ValueError(quote["reason"])
    pid = str(player["id"])
    season = quote["season"]
    payment = quote["payment"]
    from .cap_ledger import commit, contract_seasons, contract_terms
    seasons = contract_seasons(payment, status="exhibit_10", guaranteed=False)
    for row in seasons:
        row["guarantee_date"] = f"{season_start(row['season']) + 1}-{GUARANTEE_DATE_MONTH_DAY}"
        row["guarantee_status"] = "non_guaranteed"
    save.setdefault("roster_overrides", {})[pid] = team_id
    save.setdefault("contract_overrides", {})[pid] = {
        "team_id": team_id, "seasons": seasons, "status": "exhibit_10", "original_contract_years": 1,
        "signed_season": season, "signed_date": when, **contract_terms(payment),
        "exhibit_10": {"bonus": quote["bonus"], "signed_date": when, "by": by,
                       **({"for_a_place": True} if for_a_place else {})}}
    commit(save, team_id, pid, payment, when)
    save["free_agent_player_ids"] = sorted(set(save.get("free_agent_player_ids") or []) - {pid})
    released = (save.get("released_free_agents") or {}).get(pid)
    if released and released.get("status") == "available":
        released.update(status="signed", signed_team_id=team_id, signed_date=when)
    for bid in save.get("free_agent_offers", []) or []:
        if bid.get("player_id") == pid and bid.get("status") == "active":
            bid["status"] = "player_signed_elsewhere"
            from .cap_ledger import release as release_bid
            release_bid(bid)
    row = {"player_id": pid, "name": player.get("name"), "team_id": team_id, "date": when, "season": season,
           "by": by, "salary": int(payment["salary"]), "bonus": quote["bonus"]}
    store(save)["signings"].append(row)
    # BUG-BATCH: why he left the team he was a free agent from, as for every other signing (franchise_ties).
    from .franchise_ties import departure, departure_clause
    departed = departure(active, save, player, team_id, aav_millions=int(payment["salary"]) / 1_000_000, years=1)
    note = ("Camp deal to compete for a place: one season at the minimum, not guaranteed." if for_a_place
            else "Exhibit 10 camp deal: one season at the minimum, not guaranteed.")
    if departed:
        note = f"{player.get('name')} signed a camp deal, {departure_clause(departed)}. {note}"
    save.setdefault("transaction_logs", []).append({
        "id": stable_id("transaction_log", "camp_signing", when, team_id, pid), "date": when,
        "transaction_type": "camp_signing", "proposal_id": stable_id("camp_signing", when, team_id, pid),
        "status": "applied_to_save_ledger", "teams": [team_id],
        "assets": {"player_id": pid, "name": player.get("name"), **({"departure": departed} if departed else {})},
        "evaluations": [], "source_ids": ["src_contract_market_config_v1"], "notes": note})
    return row


def convert_to_two_way(active: dict[str, Any], save: dict[str, Any], player_id: str, *, when: str | None = None,
                       by: str = "ai") -> dict[str, Any]:
    """Convert a camp deal (or, for the team's own drafted rookie this summer, his rookie deal) to a two-way before
    opening day (raises ValueError when not allowed)."""
    from . import two_way
    when = str(when or _today(save))
    pid = str(player_id)
    override = (save.get("contract_overrides") or {}).get(pid) or {}
    team_id = (save.get("roster_overrides") or {}).get(pid)
    if not team_id:
        raise ValueError("He is not on a roster.")
    if when >= opening_night(save):
        raise ValueError("A camp deal can be converted to a two-way only before opening day.")
    draft_pick = own_draft_pick(save, pid, team_id)
    if not override.get("exhibit_10") and not draft_pick:
        raise ValueError("Only a camp deal (Exhibit 10) or this summer's draft pick can become a two-way.")
    player = next((p for p in active.get("players", []) if p.get("id") == pid), None) or {"id": pid}
    how = "converted_camp_deal" if override.get("exhibit_10") else "draft"
    years = 1 if override.get("exhibit_10") else 2
    if not two_way.eligibility(save, player, team_id, two_way.current_season(save), years, today=when)["ok"]:
        years = 1
    rec = two_way.sign(save, player, team_id, years=years, how=how, when=when, by=by)
    if override.get("exhibit_10"):
        store(save)["conversions"].append({"player_id": pid, "name": player.get("name"), "team_id": team_id,
                                           "date": when, "season": two_way.current_season(save), "by": by})
    return rec


def own_draft_pick(save: dict[str, Any], player_id: str, team_id: str) -> dict[str, Any] | None:
    """This summer's draft pick of ``team_id`` still on his rookie deal (may be signed to a two-way instead)."""
    from . import two_way
    season = two_way.current_season(save)
    year = str(season_start(season))
    return next((r for r in save.get("incoming_rookies", []) or []
                 if r.get("player_id") == player_id and r.get("team_id") == team_id
                 and str(r.get("draft_year")) == year), None)


# ---------------------------------------------------------------------------------------------------------------------
# Waivers: the affiliate bonus

def record_affiliate_bonuses(save: dict[str, Any], day: str) -> int:
    """A camp-deal player waived before opening day who clears waivers joins his team's G League affiliate and is owed
    the bonus written into his deal (recorded, paid outside the salary cap). He stays a free agent for NBA purposes,
    with the affiliate noted, so any team can still sign him."""
    root = store(save)
    seen = {row["waiver_id"] for row in root["bonuses"]}
    camp_cuts = {row.get("waiver_id"): row for row in root["cuts"] if row.get("camp_deal") and row.get("waiver_id")}
    added = 0
    for entry in save.get("waiver_wire", []) or []:
        if entry.get("status") != "cleared" or entry.get("id") in seen:
            continue
        cut = camp_cuts.get(entry.get("id"))
        bonus = (cut or {}).get("bonus") or ((entry.get("contract") or {}).get("exhibit_10") or {}).get("bonus")
        if not bonus:
            continue
        pid = entry["player_id"]
        from .cap_ledger import years_of_service  # noqa: F401  (veterans rarely report to an affiliate)
        root["bonuses"].append({"waiver_id": entry["id"], "player_id": pid, "name": entry.get("player_name"),
                                "team_id": entry.get("team_id"), "date": entry.get("resolved_date") or day,
                                "bonus": int(bonus), "status": "joined_affiliate"})
        released = (save.get("released_free_agents") or {}).get(pid)
        if released is not None:
            released["affiliate_team_id"] = entry.get("team_id")
        added += 1
    return added


# ---------------------------------------------------------------------------------------------------------------------
# AI: camp invites and the cutdown

def _value(active: dict[str, Any], player_id: str) -> float:
    from . import two_way
    return two_way.overall(active, player_id)


def invite_candidates(active: dict[str, Any], save: dict[str, Any], *, max_age: float | None = None) -> list[dict[str, Any]]:
    from .waivers import pending_ids
    from .offseason_decisions import restricted_player_ids
    from .save import players_by_id_index
    from . import two_way
    players = players_by_id_index(active)
    blocked = pending_ids(save) | set(restricted_player_ids(save)) | two_way.restricted_two_way_ids(save)
    blocked |= set(save.get("retired_player_ids") or [])
    rows = []
    for pid in save.get("free_agent_player_ids") or []:
        player = players.get(pid)
        if not player or pid in blocked or player.get("_inactive_player"):
            continue
        age = float(player.get("display_age", player.get("age")) or 27.0)
        if age > float(RULES["invite_max_age"] if max_age is None else max_age) or refusal(active, save, player):
            continue
        rows.append(player)
    return rows


def invite_score(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any], team_id: str, seed: int) -> float:
    """A camp invite goes to the fringe player a team wants a look at: his rating, prior NBA experience (the evidence's
    best single predictor of a camp deal turning into a two-way), youth, and a small team-specific taste."""
    rating = _value(active, player["id"])
    age = float(player.get("display_age", player.get("age")) or 25.0)
    nba = 1.5 if float(player.get("prior_minutes") or 0.0) > 0 else 0.0
    # Camp signees were young (median age at signing about 24-25): youth counts, a veteran past 28 much less.
    youth = max(0.0, 27.0 - age) * 0.8 - max(0.0, age - 28.0) * 1.5
    return rating + nba + youth + _hash(seed, team_id, player["id"], "camp-taste") * 3.0


def place_invites(active: dict[str, Any], save: dict[str, Any], day: str, teams: list[str],
                  canonical: dict[str, Any] | None = None) -> int:
    """Late summer (``late_summer``): each AI team in turn, before its usual camp invites, invites the best unsigned
    veteran who would win a standard place at its cutdown, to compete for it (one a team a wave; each player to one
    team). A veteran here is a player the usual invites never reach: older than RULES["invite_max_age"] or projected as
    a rotation player (RULES["invite_max_minutes"]). He must beat, on the keep-or-cut score the cutdown uses, the player
    the cutdown would cut for him plus the money that cut would waste (with 15 standard players: roster_cut_order and
    DEAD_MONEY_POINTS_PER_MILLION, as camp_deals_before_paid_cuts judges it), or the weakest standard player when a
    place is open. The real late-summer veterans signed this way (RULES["late_summer_asks"]); before, nobody over 32
    was ever invited and a rotation veteran never said yes. Two replays shaped the test: open to every unsigned player
    (44 invites a summer, mostly young fringe players the usual invites cover; 14 made a team), then judged by rating
    alone (24 invites of veterans, mostly 33-37; one made a team)."""
    from . import two_way
    from .contract_protection import DEAD_MONEY_POINTS_PER_MILLION, roster_cut_order, waiver_projection
    from .save import ai_roster_retention_score, display_minutes_projection, roster_retention_context
    from .offseason_decisions import open_tender_ids

    def veteran(player: dict[str, Any]) -> bool:
        age = float(player.get("display_age", player.get("age")) or 27.0)
        return (age > float(RULES["invite_max_age"])
                or display_minutes_projection(player) >= float(RULES["invite_max_minutes"]))
    pool = [p for p in invite_candidates(active, save, max_age=float("inf")) if veteran(p)]
    if not pool:
        return 0
    context = roster_retention_context(canonical if canonical is not None else active, save)
    people = {p["id"]: p for p in context.get("players", [])}
    scored: dict[str, float] = {}

    def score(pid: str) -> float:
        if pid not in scored:
            scored[pid] = ai_roster_retention_score(context, save, people[pid]) if pid in people else float("-inf")
        return scored[pid]
    veterans = sorted(pool, key=lambda p: (-score(p["id"]), p["id"]))
    taken: set[str] = set()
    for tid in teams:
        if len(camp_deal_ids(save, tid)) >= EXHIBIT_10_MAXIMUM or two_way.standard_room(active, save, tid, day)["open"] <= 0:
            continue
        standard = [pid for pid in two_way.standard_roster_ids(active, save, tid) if not is_camp_deal(save, pid)]
        if not standard:
            continue
        # A restricted free agent still unsigned holds one of the 15 places (RFA-BOOKKEEPING).
        if len(standard) + len(open_tender_ids(save, tid)) >= two_way.STANDARD_ROSTER_MAXIMUM:
            first = roster_cut_order(context, save, tid, [people.get(pid) or {"id": pid} for pid in standard],
                                     lambda p: score(p["id"]))[0]
            owed = float(waiver_projection(context, save, first, tid)["remaining_cost_millions"] or 0.0)
            bar = score(first["id"]) + owed * DEAD_MONEY_POINTS_PER_MILLION
        else:
            bar = min(score(pid) for pid in standard)
        for player in veterans:
            if player["id"] in taken:
                continue
            if score(player["id"]) <= bar:
                break
            try:
                invite(active, save, player, tid, when=day, by="ai", for_a_place=True)
            except ValueError:
                continue
            taken.add(player["id"])
            break
    return len(taken)


def ai_invites(active: dict[str, Any], save: dict[str, Any], day: str, fill_to: int, waive_count: int | None, *,
               seed: int = 1, canonical: dict[str, Any] | None = None) -> dict[str, int]:
    """One wave of AI camp invites: each team waives its ``waive_count`` weakest camp deals (they join the affiliate),
    then teams take turns signing camp deals (one each per turn, in an order drawn for the day) until their roster
    reaches ``fill_to`` players (two-ways counted) or six camp deals."""
    from .save import human_controlled_team_ids
    from . import two_way
    humans = human_controlled_team_ids(save)
    signed = waived = 0
    teams = sorted((t["id"] for t in active.get("teams", []) if t["id"] not in humans),
                   key=lambda tid: _hash(seed, day, tid, "camp-order"))
    for tid in teams:
        camp = camp_deal_ids(save, tid)
        if waive_count and camp:
            # A late-summer invite to compete for a place (place_invites) is not a camp body to send to the affiliate:
            # the cutdown judges him.
            bodies = [pid for pid in camp if not _camp_flag(save, pid, "for_a_place")]
            for pid in sorted(bodies, key=lambda pid: (_value(active, pid), pid))[:int(waive_count)]:
                if waive(active, save, pid, tid, day, reason="assigned to the affiliate before camp cuts"):
                    waived += 1
    if late_summer(save, day):
        signed += place_invites(active, save, day, teams, canonical)
    pool = invite_candidates(active, save)
    base = {p["id"]: invite_score(active, save, p, "", seed) for p in pool}
    taken: set[str] = set()
    open_teams = list(teams)
    while open_teams:
        still = []
        for tid in open_teams:
            room = two_way.standard_room(active, save, tid, day)
            if room["standard"] + room["two_way"] >= int(fill_to) or len(camp_deal_ids(save, tid)) >= EXHIBIT_10_MAXIMUM:
                continue
            best = None
            for player in pool:
                if player["id"] in taken:
                    continue
                score = base[player["id"]] + _hash(seed, tid, player["id"], "camp-taste") * 3.0
                if best is None or score > best[0]:
                    best = (score, player)
            if best is None:
                continue
            taken.add(best[1]["id"])
            try:
                invite(active, save, best[1], tid, when=day, by="ai")
                signed += 1
            except ValueError:
                pass
            still.append(tid)
        open_teams = still
    return {"signed": signed, "waived": waived}


def add_undrafted_class(save: dict[str, Any], day: str, *, seed: int = 1) -> list[str]:
    """After the draft, the best undrafted rookies join the free-agent pool (G League hopefuls: camp deals and two-way
    contracts go to players like these). Generated with the game's replacement-player generator: age 21-23, no NBA
    service, a few minutes of projected NBA value."""
    from .save import create_replacement_player, generated_replacement_traits, upsert_by_id
    import random
    season = _season(save)
    start = season_start(season)
    ids = []
    rng = random.Random(f"{seed}:{start}:undrafted-class")
    for index in range(int(RULES["undrafted_class_size"])):
        stub = {"id": None, "abbrev": f"UD{index:02d}"}
        player = create_replacement_player(stub, season, seed, 50_000 + start * 100 + index)
        player.update(team_id=None, team_abbrev="FA", age=round(21.0 + rng.random() * 2.5, 1),
                      draft_year=start, draft_status="undrafted", minutes_projection=round(2 + rng.random() * 5, 1),
                      rotation_priority="undrafted_rookie")
        save.setdefault("generated_players", []).append(player)
        for trait in generated_replacement_traits(player, seed):
            upsert_by_id(save, "generated_traits", trait)
        ids.append(player["id"])
    save["free_agent_player_ids"] = sorted(set(save.get("free_agent_player_ids") or []) | set(ids))
    store(save).setdefault("undrafted", {})[str(start)] = len(ids)
    return ids


def waive(active: dict[str, Any], save: dict[str, Any], player_id: str, team_id: str, day: str, *,
          reason: str = "") -> dict[str, Any] | None:
    from .waivers import request_waiver
    from .save import players_by_id_index
    player = dict(players_by_id_index(active).get(player_id) or {})
    if not player:
        return None
    player["team_id"] = team_id
    # The view may be older than the save's books (today's earlier signings): read the contract from the save.
    override = (save.get("contract_overrides") or {}).get(player_id)
    view = active
    if override and not any(c.get("player_id") == player_id and c.get("seasons") == override.get("seasons")
                            for c in active.get("contracts", []) or []):
        view = {**active, "contracts": [c for c in active.get("contracts", []) if c.get("player_id") != player_id]
                + [{**override, "player_id": player_id, "id": stable_id("save_contract", player_id)}]}
    try:
        entry = request_waiver(view, save, player, team_id, day)
    except ValueError:
        return None
    store(save)["cuts"].append({"player_id": player_id, "name": player.get("name"), "team_id": team_id, "date": day,
                                "camp_deal": bool((override or {}).get("exhibit_10")), "reason": reason,
                                "waiver_id": entry.get("id"),
                                "bonus": int(((override or {}).get("exhibit_10") or {}).get("bonus") or 0),
                                "owed_millions": round(sum(float(r.get("salary") or 0) - float(r.get("earned_salary") or 0)
                                                           for r in entry.get("seasons") or []) / 1e6, 3)})
    from .save import add_news
    add_news(save, "roster_cut", f"{str(team_id).replace('team_', '').upper()} waived {player.get('name')}"
                                 f"{' (' + reason + ')' if reason else ''}.", date_value=day)
    save.setdefault("transaction_logs", []).append({
        "id": stable_id("transaction_log", "camp_cut", day, team_id, player_id), "date": day,
        "transaction_type": "roster_cut", "proposal_id": stable_id("camp_cut", day, team_id, player_id),
        "status": "applied_to_save_ledger", "teams": [team_id],
        "assets": {"player_id": player_id, "name": player.get("name"), "waived_by_team_id": team_id},
        "evaluations": [], "source_ids": ["src_contract_market_config_v1"], "notes": reason or "Camp cut."})
    return entry


def rotation_line(active: dict[str, Any], save: dict[str, Any]) -> float:
    """The game's own line for a rotation-level player: the value of the league's RULES["rotation_line_players"]-th
    best player among those on a team or in the free-agent pool."""
    pool = set(save.get("free_agent_player_ids") or [])
    values = sorted((_value(active, p["id"]) for p in active.get("players", [])
                     if p.get("id") and not p.get("_inactive_player") and (p.get("team_id") or p["id"] in pool)),
                    reverse=True)
    if not values:
        return float("inf")
    return values[min(int(RULES["rotation_line_players"]), len(values)) - 1]


def camp_deals_worth_a_place(camp: list[str], standard: list[str], scores: dict[str, float], values: dict[str, float],
                             line: float, for_a_place: set[str] | frozenset[str] = frozenset()) -> set[str]:
    """Camp deals who compete for a standard place at the cutdown instead of being waived first: rotation-level by
    value (at or above `line`), or invited late in the summer to compete for a place (``for_a_place``: place_invites),
    and rated by the team's keep-or-cut score above at least one teammate who is not on a camp deal (the score already
    counts guaranteed money)."""
    others = [scores.get(pid, 0.0) for pid in standard if pid not in camp]
    if not others:
        return set()
    floor = min(others)
    return {pid for pid in camp if (values.get(pid, float("-inf")) >= line or pid in for_a_place)
            and scores.get(pid, 0.0) > floor}


def camp_deals_before_paid_cuts(cut: list[str], kept_camp: list[str], scores: dict[str, float], owed) -> list[str]:
    """AI-OVER-SIGNING: a camp deal who earned a place (camp_deals_worth_a_place) keeps it only if he is worth more than
    the player he pushes out plus the money that cut would waste (DEAD_MONEY_POINTS_PER_MILLION); otherwise the camp
    deal goes, for nothing, in his place. The game kept Jaxson Hayes, a Clippers camp invite one point above the tenth
    man, and waived Bradley Beal with $38.8M still owed. ``owed(pid)``: money still owed if waived ($M)."""
    from .contract_protection import DEAD_MONEY_POINTS_PER_MILLION, PAID_CUT_MILLIONS
    out = list(cut)
    spare = sorted((pid for pid in kept_camp if pid not in out), key=lambda pid: (scores.get(pid, 0.0), pid))
    for index, pid in enumerate(out):
        if not spare or pid in kept_camp:
            continue
        money = float(owed(pid) or 0.0)
        if money < PAID_CUT_MILLIONS:
            continue
        if scores.get(spare[0], 0.0) < scores.get(pid, 0.0) + money * DEAD_MONEY_POINTS_PER_MILLION:
            out[index] = spare.pop(0)
    return out


def ai_cutdown(canonical: dict[str, Any], save: dict[str, Any], day: str, active: dict[str, Any] | None = None) -> dict[str, int]:
    """Each AI team gets to at most 15 standard players: first it converts its best eligible camp deal to a two-way if a
    two-way place is open, then waives its camp deals (keeping one only if he is among its RULES["keep_camp_deal_rank"]
    best players, or a rotation-level player who outscores a teammate: camp_deals_worth_a_place), then, if still over 15,
    in contract_protection.roster_cut_order: bench players owed little first, then by the roster-retention score. A
    camp deal who earned a place gives it up rather than force a paid cut worth more than he is
    (camp_deals_before_paid_cuts), and a second-round pick still owed money goes to a two-way place instead of being
    cut (second_round_pick_to_two_way)."""
    from .save import (ai_roster_retention_score, canonical_with_save, human_controlled_team_ids,
                       roster_retention_context)
    from .contract_protection import roster_cut_order, waiver_projection
    from . import two_way
    humans = human_controlled_team_ids(save)
    active = active if active is not None else canonical_with_save(canonical, save)
    counts = {"converted": 0, "waived_camp": 0, "waived_other": 0, "camp_kept_rotation": 0, "pick_to_two_way": 0}
    context = None
    line = None
    for team in sorted(active.get("teams", []), key=lambda t: t["id"]):
        tid = team["id"]
        if tid in humans:
            continue
        camp = camp_deal_ids(save, tid)
        # Convert the best eligible camp deal into an open two-way place.
        while camp and two_way.open_places(save, tid) > 0:
            eligible = [pid for pid in camp
                        if two_way.eligibility(save, next((p for p in active["players"] if p["id"] == pid), {"id": pid}),
                                               tid, two_way.current_season(save), 1, today=day)["ok"]]
            if not eligible:
                break
            best = max(eligible, key=lambda pid: (_value(active, pid), pid))
            try:
                convert_to_two_way(active, save, best, when=day, by="ai")
                counts["converted"] += 1
            except ValueError:
                break
            camp = [pid for pid in camp if pid != best]
        standard = two_way.standard_roster_ids(active, save, tid)
        if not camp and len(standard) <= two_way.STANDARD_ROSTER_MAXIMUM:
            continue
        if context is None:
            context = roster_retention_context(canonical, save)
        players = {p["id"]: p for p in context.get("players", [])}
        scores = {pid: ai_roster_retention_score(context, save, players[pid]) if pid in players else 0.0
                  for pid in standard}
        ranked = sorted(standard, key=lambda pid: (-scores[pid], pid))
        keep_line = set(ranked[:int(RULES["keep_camp_deal_rank"])])
        if line is None:
            line = rotation_line(active, save)
        places = {pid for pid in camp if _camp_flag(save, pid, "for_a_place")}
        strong = camp_deals_worth_a_place(camp, standard, scores, {pid: _value(active, pid) for pid in camp}, line, places)
        counts["camp_kept_rotation"] += len(strong)
        # A camp deal who kept his place at this camp's first cutdown has won it: the deadline pass (two days later) does
        # not judge him again as a camp body against a teammate list that the first cut changed. In a replay New
        # Orleans waived DeAndre Jordan ($4.07M owed) to keep Kentavious Caldwell-Pope, then waived Caldwell-Pope.
        strong |= {pid for pid in camp if _camp_flag(save, pid, "kept_at_cutdown")}
        for pid in camp:
            if pid in strong:
                continue   # competes below with everyone else for the 15 places
            if pid in keep_line and len(standard) <= two_way.STANDARD_ROSTER_MAXIMUM:
                continue
            if waive(active, save, pid, tid, day, reason="camp cut"):
                counts["waived_camp"] += 1
                standard = [p for p in standard if p != pid]
        over = len(standard) - two_way.STANDARD_ROSTER_MAXIMUM
        if over > 0:
            # OVER-SIGNING-CUTS: the end of the bench on a small contract goes first, not a veteran owed $36M.
            order = roster_cut_order(context, save, tid, [players.get(pid) or {"id": pid} for pid in standard],
                                     lambda p: scores.get(p["id"], 0.0))
            cut = camp_deals_before_paid_cuts(
                [p["id"] for p in order[:over]], [pid for pid in strong if pid in standard], scores,
                lambda pid: waiver_projection(context, save, players.get(pid) or {"id": pid}, tid)["remaining_cost_millions"])
            for pid in cut:
                if second_round_pick_to_two_way(active, context, save, tid, pid, day):
                    counts["pick_to_two_way"] += 1
                    continue
                if waive(active, save, pid, tid, day, reason="cut to reach the 15-player limit"):
                    counts["waived_other"] += 1
        owners = save.get("roster_overrides") or {}
        for pid in camp:
            if owners.get(pid) == tid and pid in standard:
                ((save.get("contract_overrides") or {}).get(pid) or {}).get("exhibit_10", {}).setdefault("kept_at_cutdown", day)
    return counts


def second_round_pick_to_two_way(active: dict[str, Any], context: dict[str, Any], save: dict[str, Any], team_id: str,
                                 player_id: str, day: str) -> bool:
    """AI-OVER-SIGNING: a second-round pick the team is about to waive while he is still owed money (his first season is
    guaranteed) goes to a two-way place instead, releasing the team's weakest two-way player if every place is taken.
    A two-way deal is not guaranteed, so that release costs nothing; the pick stays only when he is worth more than the
    two-way player plus the money a cut would waste (DEAD_MONEY_POINTS_PER_MILLION). Real teams kept all 48
    second-rounders they signed to standard deals in 2023-2026 and put the other 49 on two-ways; the game cut 3-5 such
    rookies a camp, about $1.7M each. A two-way player signed today is not released (no same-day churn)."""
    from . import two_way
    from .contract_protection import DEAD_MONEY_POINTS_PER_MILLION, PAID_CUT_MILLIONS, waiver_projection
    # This summer's pick only (CONTRACT-GAPS trace: the list keeps every year's draft, so a third-year player once taken
    # in the second round, cut while owed a guaranteed salary, was moved to a two-way deal and the money vanished).
    year = str(season_start(two_way.current_season(save)))
    rookie = next((r for r in save.get("incoming_rookies") or []
                   if r.get("player_id") == player_id and str(r.get("draft_year")) == year), None)
    if (not rookie or int(rookie.get("overall_pick") or rookie.get("pick") or 0) <= 30
            or two_way.is_two_way(save, player_id)):
        return False
    player = next((p for p in context.get("players", []) if p.get("id") == player_id), None)
    if not player:
        return False
    owed = float(waiver_projection(context, save, player, team_id)["remaining_cost_millions"])
    if owed < PAID_CUT_MILLIONS:
        return False
    season = two_way.current_season(save)
    years = next((y for y in (2, 1) if two_way.eligibility(save, player, team_id, season, y, today=day)["ok"]), 0)
    if not years:
        return False
    if two_way.open_places(save, team_id) <= 0:
        candidates = [rec for rec in two_way.team_two_ways(save, team_id) if rec.get("signed_date") != day]
        weakest = min(candidates, key=lambda rec: (_value(active, rec["player_id"]), rec["player_id"]), default=None)
        if weakest is None or (_value(active, weakest["player_id"])
                               >= _value(active, player_id) + owed * DEAD_MONEY_POINTS_PER_MILLION):
            return False
        two_way.release(save, weakest["player_id"], when=day, by="ai",
                        reason=f"Released to make room for draft pick {player.get('name') or player_id}.")
    try:
        two_way.sign(save, player, team_id, years=years, how="draft", when=day)
    except ValueError:
        return False
    return True


# ---------------------------------------------------------------------------------------------------------------------
# The late market: overseas departures

def overseas_pass(active: dict[str, Any], save: dict[str, Any], day: str, *, seed: int = 1) -> list[dict[str, Any]]:
    """Unsigned veterans with limited NBA roles sign with clubs abroad (22-47 documented each summer, median age
    26-28, mostly limited-minute players). Each leaves with the club's name and his reason; he is out of the NBA pool."""
    from .save import display_minutes_projection, players_by_id_index
    from .waivers import pending_ids
    from .offseason_decisions import restricted_player_ids
    players = players_by_id_index(active)
    blocked = pending_ids(save) | set(restricted_player_ids(save)) | set(save.get("retired_player_ids") or [])
    low, high = RULES["overseas_ages"]
    gone = []
    for pid in sorted(save.get("free_agent_player_ids") or []):
        player = players.get(pid)
        if not player or pid in blocked:
            continue
        age = float(player.get("display_age", player.get("age")) or 27.0)
        minutes = display_minutes_projection(player)
        if not (low <= age <= high) or minutes >= float(RULES["overseas_max_minutes"]):
            continue
        if float(player.get("prior_minutes") or 0.0) <= 0 and not player.get("draft_year"):
            continue
        roll = _hash(seed, day[:4], pid, "overseas", day[5:])
        if roll >= float(RULES["overseas_rate"]):
            continue
        club, country = OVERSEAS_CLUBS[int(_hash(seed, pid, "club") * len(OVERSEAS_CLUBS)) % len(OVERSEAS_CLUBS)]
        reason = OVERSEAS_REASONS[int(_hash(seed, pid, "reason") * len(OVERSEAS_REASONS)) % len(OVERSEAS_REASONS)]
        row = {"id": stable_id("overseas", day, pid), "player_id": pid, "name": player.get("name"), "date": day,
               "club": club, "country": country, "reason": reason, "age": round(age, 1),
               "minutes_projection": minutes}
        gone.append(row)
    if gone:
        ids = {row["player_id"] for row in gone}
        save["free_agent_player_ids"] = sorted(set(save.get("free_agent_player_ids") or []) - ids)
        save["retired_player_ids"] = sorted(set(save.get("retired_player_ids") or []) | ids)
        save["league_exit_player_ids"] = sorted(set(save.get("league_exit_player_ids") or []) | ids)
        records = save.setdefault("league_exit_records", [])
        from .save import add_news
        for row in gone:
            records.append({**row, "reason": "signed_overseas", "reason_words": row["reason"],
                            "season": str((save.get("meta") or {}).get("season") or "")})
            store(save)["overseas"].append(row)
            add_news(save, "free_agency", f"{row['name']} signed with {row['club']} ({row['country']}): "
                                          f"{row['reason']}.", date_value=day)
    return gone


# ---------------------------------------------------------------------------------------------------------------------
# The daily hook

def daily(canonical: dict[str, Any], save: dict[str, Any], day: str, active_factory, *, seed: int = 1) -> bool:
    """Date-driven camp work (once per calendar day, from save.advance_lifecycle_to). True when rosters changed."""
    from .offseason_calendar import roster_deadline as deadline_for
    phase = str((save.get("state") or {}).get("phase") or "")
    season_label = str((save.get("meta") or {}).get("season") or "2026-27")
    start = season_start(season_label)
    root = store(save)
    done = root["passes"]
    changed = False
    md = day[5:]

    def once(key: str) -> bool:
        if done.get(key) is not None:
            return False
        done[key] = day
        return True

    if record_affiliate_bonuses(save, day):
        pass
    if phase in {"free_agency", "offseason", "training_camp"} and day[:4] == str(start + 1):
        for month_day, keep in RULES["late_summer_asks"]:
            if md >= month_day and once(f"asks:{start + 1}:{month_day}"):
                lower_late_summer_asks(save, keep)
        if int(RULES["undrafted_class_size"]) and md >= "07-02" and once(f"undrafted:{start + 1}"):
            add_undrafted_class(save, day, seed=seed)
            changed = True
        for month_day, fill_to, waive_count in RULES["invite_waves"]:
            if md >= month_day and once(f"invite:{start + 1}:{month_day}"):
                result = ai_invites(active_factory(), save, day, fill_to, waive_count, seed=seed, canonical=canonical)
                changed |= bool(result["signed"] or result["waived"])
        for month_day in RULES["overseas_passes"]:
            if md >= month_day and once(f"overseas:{start + 1}:{month_day}"):
                changed |= bool(overseas_pass(active_factory(), save, day, seed=seed))
    if phase == "preseason":
        deadline = deadline_for(start, save)
        cut_day = (deadline - timedelta(days=int(RULES["cut_days_before_deadline"]))).isoformat()
        if day >= cut_day and once(f"cutdown:{start}"):
            counts = ai_cutdown(canonical, save, day, active_factory())
            root.setdefault("cutdown_counts", {})[str(start)] = counts
            changed = True
        if day >= deadline.isoformat() and once(f"deadline:{start}"):
            # Anyone still over (a claim or a late signing): cut again on the deadline itself.
            ai_cutdown(canonical, save, day, active_factory())
            submit_roster(save, None, day, auto=True)
            changed = True
    return changed


# ---------------------------------------------------------------------------------------------------------------------
# The user's opening roster

def roster_view(active: dict[str, Any], save: dict[str, Any], team_id: str) -> dict[str, Any]:
    """The 21-to-15 view: counts, deadlines, each player's guarantee and waiver-clear date, the two-way places."""
    from . import two_way
    today = _today(save)
    standard = two_way.standard_roster_ids(active, save, team_id)
    in_season = two_way.in_season_limits(save, today)
    deadline = roster_deadline(save)
    camp = set(camp_deal_ids(save, team_id))
    season = _season(save)
    return {
        "season": season,
        "standard_count": len(standard),
        "standard_limit": two_way.STANDARD_ROSTER_MAXIMUM,
        "two_way_count": len(two_way.team_two_ways(save, team_id)),
        "two_way_limit": two_way.TWO_WAY_SLOTS,
        "offseason_total": len(standard) + len(two_way.team_two_ways(save, team_id)),
        "offseason_limit": two_way.OFFSEASON_ROSTER_MAXIMUM,
        "camp_deal_count": len(camp),
        "camp_deal_limit": EXHIBIT_10_MAXIMUM,
        "in_season_limits": in_season,
        "roster_deadline": deadline,
        "opening_night": opening_night(save),
        "clear_by": clear_by(save),
        "two_ways": two_way.view_rows(active, save, team_id),
        "submitted": (store(save)["submitted"].get(season) or {}).get(team_id),
        "legal": len(standard) <= two_way.STANDARD_ROSTER_MAXIMUM and len(two_way.team_two_ways(save, team_id)) <= 3,
        "affiliate_bonus": affiliate_bonus(season),
    }


def guarantee_words(contract_seasons: list[dict[str, Any]], season: str, *, camp_deal: bool = False) -> dict[str, Any]:
    """This season's guarantee in plain words, from the contract the save holds."""
    row = next((r for r in contract_seasons or [] if r.get("season") == season and r.get("salary") is not None), None)
    if row is None:
        return {"kind": "none", "words": "No salary this season"}
    salary = float(row.get("salary") or 0.0)
    protected = row.get("guaranteed_salary")
    if protected is None and row.get("guarantee_status") in {"guaranteed", "fully_guaranteed"}:
        protected = salary
    if protected is None and row.get("guarantee_status") in {"non_guaranteed", "not_guaranteed", "exhibit_10"}:
        protected = 0.0
    if camp_deal:
        return {"kind": "camp", "words": "Not guaranteed", "guaranteed": 0.0}
    if protected is None:
        return {"kind": "unknown", "words": "Guaranteed (assumed)", "guaranteed": salary}
    protected = float(protected)
    if protected >= salary - 1:
        return {"kind": "full", "words": "Fully guaranteed", "guaranteed": salary}
    if protected <= 0:
        when = row.get("guarantee_date")
        return {"kind": "none", "words": f"Not guaranteed{' until ' + when if when else ''}", "guaranteed": 0.0}
    return {"kind": "partial", "words": f"${protected / 1e6:.2f}M guaranteed", "guaranteed": protected}


def submit_roster(save: dict[str, Any], team_id: str | None, day: str, *, auto: bool = False,
                  active: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Record a team's opening roster (the user's "Submit roster" step; AI teams and an unsubmitted legal user roster
    are submitted on the deadline)."""
    season = _season(save) if team_id else str((save.get("meta") or {}).get("season") or "")
    root = store(save)["submitted"].setdefault(season, {})
    if team_id is None:
        return None
    row = {"team_id": team_id, "date": day, "auto": auto}
    if active is not None:
        from . import two_way
        row["standard"] = len(two_way.standard_roster_ids(active, save, team_id))
        row["two_way"] = len(two_way.team_two_ways(save, team_id))
    root[team_id] = row
    return row


# ---------------------------------------------------------------------------------------------------------------------
# Roster minimums under a hard cap

def minimum_fits_hard_cap(active: dict[str, Any], save: dict[str, Any], team_id: str, player: dict[str, Any],
                          season: str) -> dict[str, Any]:
    """Can the team add a one-year minimum without passing a hard cap it triggered? {ok, payment, reason}."""
    from .save import minimum_contract_payment
    from .cap_ledger import team_payroll
    payment = minimum_contract_payment(player, season, 1)
    payroll = team_payroll(active, save, team_id, season)
    ceiling = payroll.get("hard_cap")
    if ceiling and payroll["apron_payroll"] + float(payment["amount"]) > float(ceiling["amount"]) + 1:
        return {"ok": False, "payment": payment,
                "reason": f"a minimum contract would pass its hard cap (${float(ceiling['amount']) / 1e6:.1f}M); "
                          "it must cut or trade salary first"}
    return {"ok": True, "payment": payment, "reason": ""}
