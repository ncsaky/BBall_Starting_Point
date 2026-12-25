"""Contract talks (CONTRACT-TALKS slice 1): negotiating an extension with one of the user's own players.

The design is part 2 of docs/agents/tasks/contract-negotiation-design.md. In short:

- **His number** (hidden) for each contract length: his asking price (the contract model's market salary) moved by
  your team's pull (88-104% of the ask, from the free-agent team-context score), by leverage (up to 6% either way)
  and by length (shorter than he prefers costs more per season; longer costs a young player more and gives a veteran
  a small discount). His ask is the price AI teams pay (contract_ai.extension_price: his open-market price next
  summer less a 5% early-signing discount, never above the first-year limit). When that limit is clearly below his
  market value he will not extend and waits for free agency (STAR-FA-PRICES).
- **The range** (shown) for each length always contains his number, so its top always signs him. Asking what he
  wants tightens it by a third, a refused offer becomes its bottom, his counter its top; a good agency relationship
  narrows it by a quarter and a strained one widens it by a quarter.
- **His patience** (hidden, 0-100) is shown as one of five words. Every miss costs some; a lowball costs 30. He says
  he is Short before talks can end (the one-warning rule), except after a final offer.
- **His counter** stays good until the date on it and never rises while it stands.
- **Promises** (a minutes floor, no trade this season) count toward an offer's worth. The game holds you to them:
  the trade room refuses a deal that moves a promised player, and minutes are checked every month.
- **Endings**: signs happy, signs grudging, on hold, over. Each moves his morale and your relationship with his agency.

Values are kept in money worth: the first-season salary of a flat, option-free, guaranteed deal with no promises (the
reference shape the extension price is set on). An offer's worth is ``salary x value_factor(path, option, years) x
(1 + promises)`` (contract_terms.value_factor), divided by the security premium when it is not guaranteed.

Hidden values come from a fixed hash of (save seed, player, team, season, which talks this is), never from a shared
random stream. Everything the screen sees comes from ``public_talks``; hidden values stay in the save record.
"""
from __future__ import annotations

import hashlib
import math
from datetime import date as _date, timedelta
from typing import Any, Callable

BOOK_KEY = "contract_talks"

# ---------------------------------------------------------------------------------------------- starting constants
PULL_SHARE_HIGH = 1.04          # a team with little pull pays up to 104% of his ask ...
PULL_SHARE_LOW = 0.88           # ... a team with a lot of pull as little as 88%
PULL_SCORE_LOW = 55.0           # team-context scores at or under this give the high share
PULL_SCORE_HIGH = 85.0          # ... at or over this the low share (own players score about 58-83)
LEVERAGE_SWING = 0.06
RANGE_WIDTH = 0.16              # of his ask, own players
POSITION_LOW, POSITION_HIGH = 0.20, 0.80
ASK_KEEPS = 2.0 / 3.0           # asking removes a third of the range
RELATIONSHIP_WIDTH = {1: 0.75, 0: 1.0, -1: 1.25}
RELATIONSHIP_PATIENCE = {1: 6.0, 0: 0.0, -1: -8.0}
RELATIONSHIP_WORDS = {1: "Good", 0: "New", -1: "Strained"}
PATIENCE_BANDS = ((75.0, "Patient"), (55.0, "Open"), (35.0, "Cooling"), (15.0, "Short"))
MOODS = ("Patient", "Open", "Cooling", "Short", "Done")
MISS_BASE, MISS_SLOPE = 10.0, 120.0
LOWBALL_COST = 30.0
ASK_COST = 4.0
CONCESSION_BASE, CONCESSION_CLOSENESS = 0.12, 0.28     # 12% to 40% of the remaining gap
CONCESSION_JITTER = 0.06
COUNTER_DAYS = 7
ANSWER_DELAY_MAX = 3
FINAL_DISCOUNT_MAX = 0.03
HOLD_DAYS = 30
HOLD_RAISE = 0.03
OVERPAY_REOPEN = 0.15
MINUTES_PROMISE_MAX = 0.06
MINUTES_PROMISE_FULL_AT = 6.0   # minutes above the coach's projection that earn the full value
MINUTES_PROMISE_TOKEN = 0.002   # what promising what he would get anyway is worth ("almost nothing")
NO_TRADE_MAX = 0.04
MINUTES_ALLOWANCE = 2.0
MINUTES_LIMITS = {"min": 10, "max": 36, "step": 2}
HAPPY_MARGIN = 0.02
HAPPY_PATIENCE = 55.0
WAITS_TEXT = "The most an extension may pay him is well below what he can get next summer, so he waits for free agency."
ASKED_OUT_TEXT = "He has asked to be traded. He will not sign a new deal with you."   # PLAYERS-AS-PEOPLE
MINIMUM_AAV = 1.8
CALL_WEAK_LEVERAGE = 0.45       # waiting for his call: under this leverage he calls first
SILENCE_COST = 1.0              # contract satisfaction per week of waiting (1.5 when loyalty or role matters to him)
COMPARABLE_BAND = (0.75, 1.33)  # a signing between these shares of his ask counts as comparable
COMPARABLE_KINDS = frozenset({"extension", "free_agent_signing", "free_agency_signing", "free_agency"})

# Morale at the endings (player_morale is 0-100).
HAPPY_CONTRACT, HAPPY_OVERALL, HAPPY_TEAM = 12.0, 3.0, 1.0
GRUDGING_CONTRACT, GRUDGING_FUSE = -4.0, 10.0
HOLD_CONTRACT = -3.0
OVER_CONTRACT = -12.0
BROKEN_CONTRACT, BROKEN_ROLE, BROKEN_FUSE = -8.0, -6.0, 10.0
MISSED_ROLE = -3.0
# Trading a player you promised not to trade (the user decides; these are the consequences, applied once).
PROMISE_BREAK_TEAM_MORALE = -8.0         # apply_team_morale_delta on the user's team (spread to chemistry, confidence)
PROMISE_BREAK_TEAMMATE_CONFIDENCE = -4.0 # team_confidence of every teammate left on the roster
PROMISE_BREAK_CLIENT_CONTRACT = -6.0     # contract_satisfaction of the same agency's other clients on the roster
BROKEN_PATIENCE = -15.0                  # a broken agency's clients start talks with this much less patience
BROKEN_WIDTH = 1.4                       # ... and a range this much wider (Strained is 1.25)

# Four made-up agencies (temporary): the same list and hash as gui/contract-talks.js agencyFor.
AGENCIES = (
    {"id": "apex", "name": "Apex Sports Group", "style": "Top dollar", "mono": "A", "accent": "#ff8a5c"},
    {"id": "marquee", "name": "Marquee Management", "style": "Big markets", "mono": "M", "accent": "#c79bff"},
    {"id": "banner", "name": "Banner Basketball", "style": "Winning first", "mono": "B", "accent": "#86e0a2"},
    {"id": "cornerstone", "name": "Cornerstone Sports", "style": "Security", "mono": "C", "accent": "#7cc0ff"},
)
# Style changes manner, not the player: answer speed, how much they tell you, how fast patience wears, concessions.
AGENCY_STYLE = {
    "apex": {"delay": 1, "tells": 2, "wear": 1.15, "concede_years": 0.0},
    "marquee": {"delay": 0, "tells": 3, "wear": 1.0, "concede_years": 0.0},
    "banner": {"delay": 0, "tells": 3, "wear": 0.95, "concede_years": 0.0},
    "cornerstone": {"delay": 0, "tells": 3, "wear": 1.0, "concede_years": 0.08},
}
PRIORITY_LABELS = (("money", "Money"), ("role", "Role"), ("winning", "Winning"), ("security", "Security"),
                   ("loyalty", "Loyalty"), ("market", "Market"))
PRIORITY_WORDS = {"money": "the money", "role": "his role", "winning": "winning", "security": "security",
                  "loyalty": "loyalty", "market": "the market he plays in"}
PROMISE_LABELS = ("No-trade this season", "Player option", "Minutes")
NUMBER_WORDS = {1: "one year", 2: "two years", 3: "three years", 4: "four years", 5: "five years"}
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
MONTH_NAMES = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
               "November", "December")

# Short plain lines. Each kind has a few variants picked by a fixed hash.
PHRASES: dict[str, tuple[str, ...]] = {
    "you_ask": ("What does he want?", "What is he looking for?"),
    "you_offer": ("Our offer.", "Here is our offer."),
    "you_final": ("Our final offer.", "This is our final offer."),
    "you_accept": ("We'll take your number.", "We accept."),
    "you_step_away": ("Let's pick this up later.", "We'll step back for now."),
    "ask_reply": ("What matters most to him is {first}, then {second}. He would like {years}.",
                  "He cares about {first} first and {second} second. He is thinking {years}.",
                  "{First} comes first for him, then {second}. He wants {years}."),
    "ask_third": ("{Third} is third.", "After that, {third}."),
    "considering": ("Let me take this to him. We'll come back to you.", "We'll talk it over and get back to you.",
                    "Let me run it by him."),
    "counter": ("We can do {contract}.", "{contract} gets it done.", "He would sign at {contract}."),
    "counter_promise": ("Closer. The promise helps.", "The promise helps. We can do {contract}."),
    "lowball": ("That's not serious.", "That offer isn't serious.", "We're not going to answer that."),
    "lowball_warning": ("That's not serious. One more like that and he waits for free agency.",
                        "That's not close. Another offer like that and we're done."),
    "short": ("He is losing patience with this.", "We are running out of road here.", "He wants this settled soon."),
    "sign_happy": ("We have a deal.", "He's happy with this. We have a deal.", "Done. He wanted to stay."),
    "sign_grudging": ("We will take it.", "Fine. We have a deal.", "He'll sign."),
    "hold": ("We'll step back. Call us in {month}.", "Let's take a break. We can talk again in {month}."),
    "over": ("We're done.", "We're done here. He'll look at free agency."),
    "final_hold": ("He won't take that. We'll step back for now.",),
    "final_over": ("That's not close. We're done.",),
    "counter_lapsed": ("Our offer of {contract} has lapsed.", "The {contract} we offered is off the table now."),
    "call": ("He would like to get this done. {contract} works for him.",
             "We'd like to settle this. He would sign at {contract}."),
    "reopen": ("He is ready to talk again.", "We can pick this up again."),
    "deadline": ("His extension window has closed.",),
    "over_heard": ("That gets our attention. We have a deal.",),
    "promise_missed": ("He was promised {minutes} minutes. He played {mpg} a game in {month}.",),
    "promise_broken": ("He was promised {minutes} minutes and has not had them two months running. He feels the promise is broken.",),
    "cap_blocked": ("He wants more than your cap lets you pay at {years}.",),
    "ask_broken": ("We have nothing to tell you about what he wants.",),
    "you_ask_again": ("Where is he now?", "What would it take now?"),
    "ask_again": ("He is at {contract}.", "{contract}. That's where he is.", "He's looking for {contract}."),
    "not_today": ("He won't sign anything today. {reason}", "Not today. {reason}"),
    "tests_market": ("He is going to test the market.", "We'll see what the market says."),
    "you_leave": ("We'll leave our offer on the table.", "Our offer stands."),
    "bid_standing": ("He'll weigh it with the others tonight.", "Noted. He'll decide with the other offers."),
    "you_withdraw": ("We're taking our offer back.", "We withdraw our offer."),
    "bid_withdrawn": ("Understood.", "Noted."),
    "bid_blocked": ("Your offer could not stand: {reason}",),
    "signed_elsewhere": ("He signed with {team}.",),
    "market_closed": ("Free agency's market days are over.",),
    "fa_signed_happy": ("He's coming. He wanted this.", "We have a deal. He is excited."),
    "fa_signed_grudging": ("He'll sign.", "We have a deal."),
    "dried_up": ("Nobody else is calling. He would like to talk again.",),
}

MIN_LABEL_YEARS = 5
FREE_AGENT_KINDS = frozenset({"re_signing", "free_agent"})
KIND_LABELS = {"extension": "Extension", "re_signing": "Re-signing", "free_agent": "Free agent"}
# Endings after which no move is possible (the player has gone elsewhere or the window has passed).
CLOSED_ENDINGS = frozenset({"tests_market", "signed_elsewhere", "market_closed", "deadline"})
ENDING_WORDS = {"tests_market": "He is testing the market. Talk to him there.",
                "signed_elsewhere": "He has signed with another team.",
                "market_closed": "Free agency's market days are over.",
                "deadline": "His extension window has closed."}
JUNE_LOWBALL_CARRY = 12.0       # patience he starts the market with less of, for each lowball you made in June
JUNE_LOWBALL_CARRY_MAX = 24.0
OUTSIDE_RANGE_WIDTH = 0.22      # of his ask, free agents who were not yours
FACTS_VIEW_KEYS = ("factors", "priorities", "coach_minutes", "security_pct", "max_aav_by_path", "played_mpg",
                   "season_minutes", "season_games")


# ---------------------------------------------------------------------------------------------- small helpers
def _unit(*parts: Any) -> float:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()
    return int(digest[:12], 16) / float(16 ** 12)


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _day(text: str) -> _date:
    return _date.fromisoformat(str(text)[:10])


def _plus(text: str, days: int) -> str:
    return (_day(text) + timedelta(days=int(days))).isoformat()


def day_label(text: str | None) -> str:
    if not text:
        return ""
    d = _day(text)
    return f"{MONTHS[d.month - 1]} {d.day}"


def season_start_year(text: str) -> int:
    d = _day(text)
    return d.year if d.month >= 7 else d.year - 1


def season_end_date(text: str) -> str:
    """June 30 of the season the date belongs to (a no-trade promise runs to here)."""
    return f"{season_start_year(text) + 1}-06-30"


def money(value: float) -> str:
    return f"${float(value):.1f}M"


def contract_words(aav: float, years: int) -> str:
    return f"{money(aav)} × {int(years)}"


def round_up(value: float) -> float:
    return math.ceil(round(float(value) * 10, 6)) / 10


def round_down(value: float) -> float:
    return math.floor(round(float(value) * 10, 6)) / 10


def mood_word(patience: float) -> str:
    for cut, word in PATIENCE_BANDS:
        if patience > cut:
            return word
    return "Done"


def mood_index(patience: float) -> int:
    return MOODS.index(mood_word(patience))


def mood_spot(patience: float) -> float:
    """Where the marker sits on the five-word patience scale (0-100, left is patient): inside its word's fifth, in
    four coarse steps, so it slides a little as patience wears without showing the hidden number."""
    index = mood_index(patience)
    if index == len(MOODS) - 1:
        return 90.0
    top = 100.0 if index == 0 else PATIENCE_BANDS[index - 1][0]
    bottom = PATIENCE_BANDS[index][0]
    used = min(1.0, max(0.0, (top - patience) / (top - bottom)))
    step = min(3, int(used * 4))
    return index * 20.0 + 3.0 + step * (14.0 / 3)


def _fnv1a(text: str) -> int:
    """The 32-bit FNV-1a hash of gui/contract-talks.js hashOf (UTF-16 code units, first unit per code point)."""
    h = 2166136261
    for ch in str(text):
        code = ord(ch)
        unit = code if code <= 0xFFFF else 0xD800 + ((code - 0x10000) >> 10)
        h ^= unit
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def agency_for(player_id: str) -> dict[str, Any]:
    return dict(AGENCIES[_fnv1a(str(player_id)) % len(AGENCIES)])


def _pick(kind: str, *parts: Any) -> str:
    variants = PHRASES[kind]
    return variants[int(_unit("line", kind, *parts) * len(variants)) % len(variants)]


def _cap(text: str) -> str:
    return text[:1].upper() + text[1:]


# ---------------------------------------------------------------------------------------------- the book in the save
def empty_book() -> dict[str, Any]:
    return {"talks": {}, "agencies": {}, "promises": [], "fuse": {}, "attempts": {}}


def book(save: dict[str, Any]) -> dict[str, Any]:
    stored = save.get(BOOK_KEY)
    if not isinstance(stored, dict):
        stored = empty_book()
        save[BOOK_KEY] = stored
    for key, default in empty_book().items():
        stored.setdefault(key, default)
    return stored


def talks_key(team_id: str, player_id: str) -> str:
    return f"{team_id}|{player_id}"


def _asked_out(save: dict[str, Any], player_id: str) -> bool:
    from .player_people import asked_to_leave
    return asked_to_leave(save, player_id)


def _trust_patience(save: dict[str, Any], player_id: str) -> float:
    """PASS7-LOCKER-ROOM: what he has seen of how this front office treats people (traded teammates soon after new
    deals, broken promises, honoured requests) shifts his starting patience, 0.15 a point of trust (the same rate as
    the team's name as a place to play), at most 2.5 either way."""
    from .locker_room import management_trust
    return max(-2.5, min(2.5, 0.15 * management_trust(save, player_id)))


def _place_patience(save: dict[str, Any], team_id: str) -> float:
    from .team_place import patience_points
    return patience_points(save, team_id)


def _starting_level(save: dict[str, Any], team_id: str) -> int:
    """Where an agency relationship the team has not built yet stands: a step lower for a team with a bad name as a
    place to play (team_place; PLAYERS-AS-PEOPLE slice 6)."""
    from .team_place import bad_name
    return -1 if bad_name(save, team_id) else 0


def relationship_level(save: dict[str, Any], team_id: str, agency_id: str) -> int:
    row = ((save.get(BOOK_KEY) or {}).get("agencies") or {}).get(str(team_id), {}).get(agency_id)
    if row is None:
        return _starting_level(save, team_id)
    return int(_clamp(int(row.get("level") or 0), -1, 1))


def relationship_broken(save: dict[str, Any], team_id: str, agency_id: str, today: str) -> bool:
    """True while the agency has cut off talks with the team (a broken no-trade promise), through the end of the
    season after the one it was broken in."""
    row = ((save.get(BOOK_KEY) or {}).get("agencies") or {}).get(str(team_id), {}).get(agency_id) or {}
    return bool(row.get("broken_until")) and str(today)[:10] <= str(row["broken_until"])


def _move_relationship(save: dict[str, Any], team_id: str, agency_id: str, step: int, today: str, why: str) -> None:
    rows = book(save)["agencies"].setdefault(str(team_id), {})
    row = rows.setdefault(agency_id, {"level": _starting_level(save, team_id), "history": []})
    if step > 0 and relationship_broken(save, team_id, agency_id, today):
        step = 0                                      # a broken relationship cannot improve until it lapses
    row["level"] = int(_clamp(int(row.get("level") or 0) + step, -1, 1))
    row.setdefault("history", []).append({"date": today, "step": step, "why": why})


def _morale(save: dict[str, Any], player_id: str) -> dict[str, Any]:
    return save.setdefault("player_morale", {}).setdefault(
        player_id, {"overall": 56.0, "role_satisfaction": 55.0, "team_confidence": 55.0, "contract_satisfaction": 55.0})


def _bump_morale(save: dict[str, Any], player_id: str, **deltas: float) -> None:
    morale = _morale(save, player_id)
    for key, delta in deltas.items():
        morale[key] = round(_clamp(float(morale.get(key, 55.0)) + float(delta), 0.0, 100.0), 2)


def current_record(save: dict[str, Any], team_id: str, player_id: str, today: str, kind: str | None = None) -> dict[str, Any] | None:
    """The talks record for this player this season (a finished record from an earlier season does not count)."""
    record = ((save.get(BOOK_KEY) or {}).get("talks") or {}).get(talks_key(team_id, player_id))
    if not record:
        return None
    if kind is not None and (record.get("kind") or "extension") != kind and record.get("status") in {"signed", "over", "before"}:
        return None                                   # June talks are done and the market talks are new ones
    if int(record.get("season") or 0) != season_start_year(today) and record.get("status") in {"signed", "over"}:
        return None
    return record


# ---------------------------------------------------------------------------------------------- facts from the league
def _bird_next(active: dict[str, Any], save: dict[str, Any], player_id: str, team_id: str) -> dict[str, Any] | None:
    """What his team's Bird rights would let it pay him as its free agent, after the contract he is on ends. Shown
    beside the extension's limit for a player who waits for free agency; nothing in the talks is decided by it."""
    from . import cap_ledger
    from .contract_ai import bird_rights
    from .payroll_room import last_paid_season
    seasons = next((rows for pid, rows in cap_ledger.team_contracts(active, save, team_id) if str(pid) == str(player_id)), None)
    last = last_paid_season(seasons) if seasons else None
    player = next((p for p in active.get("players", []) if str(p.get("id")) == str(player_id)), None)
    rights = bird_rights(save, player, team_id, last, {"player_id": player_id, "seasons": seasons}) if last and player else None
    if not rights or not float(rights.get("limit") or 0.0) > 0:
        return None
    start = int(str(last)[:4]) + 1
    return {"level": rights.get("level"), "most": round(float(rights["limit"]) / 1e6, 1),
            "season": f"{start}-{(start + 1) % 100:02d}"}


def gather_facts(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], team: dict[str, Any],
                 today: str, *, retire_years: int) -> dict[str, Any]:
    """Everything the rules read about one extension candidate, from the league as it is today (read-only).

    ``active`` is the league with extension context (contract_ai.with_extension_context), ``candidate`` one row of
    app_actions.extension_room_payload."""
    from .contract_ai import signing_fit_score, valuation_for_player
    from .contract_protection import security_penalty
    from .play import free_agency_offer_context_score
    from .save import player_unavailable_for_rotation, team_rotation_projection

    player_id = str(candidate.get("player_id"))
    team_id = str(team.get("id"))
    players = {str(p.get("id")): p for p in active.get("players", [])}
    departed = {str(p.get("id")): p for p in active.get("retired_players") or []}   # named only as comparables
    player = players.get(player_id) or {}
    age = float(player.get("display_age", player.get("age")) or candidate.get("age") or 27.0)
    prefs = next((p for p in active.get("player_contract_preferences", []) if p.get("player_id") == player_id), {})
    priorities = {k: float(v) for k, v in (prefs.get("priorities") or {}).items()}
    for key in ("money", "role", "winning", "security", "loyalty", "market", "patience", "fit"):
        priorities.setdefault(key, 55.0)
    seasons = list(candidate.get("current_contract_seasons") or [])
    # The contract season the game counts in today: it moves on June 17 (offseason_calendar.contract_season), before
    # the calendar's July 1, so a season just finished is not his salary now or one of his years left (pass 4, from
    # worker K's review). The same as the calendar's season on every other day.
    from .offseason_calendar import contract_season
    current_season = contract_season(save, today)
    paid = [r for r in seasons if float(r.get("salary") or 0.0) > 0]
    salary_now = next((float(r.get("salary") or 0.0) / 1e6 for r in paid if str(r.get("season")) == current_season),
                      (float(paid[0].get("salary") or 0.0) / 1e6) if paid else 0.0)
    years_left = sum(1 for r in paid if str(r.get("season") or "") >= current_season)
    preferred = int(candidate.get("preferred_years") or 3)
    cba_years = int(candidate.get("max_new_years") or 0) or 5
    # The team's pull: the free-agent team-context score at the length he prefers.
    try:
        pull = float(free_agency_offer_context_score(active, save, player, team, preferred, "user").get("context_score") or 70.0)
    except Exception:   # a thin test league without the context the score reads
        pull = 70.0
    rotation = team_rotation_projection(active, save, team_id, integer=True) or {}
    coach = float(rotation.get(player_id, candidate.get("minutes_projection") or 0.0) or 0.0)
    ranked = sorted(rotation.items(), key=lambda item: (-float(item[1] or 0.0), item[0]))
    top_five = player_id in [pid for pid, _ in ranked[:5]]
    stats = (save.get("player_season_stats") or {}).get(player_id) or {}
    games = int(stats.get("games") or 0)
    played_mpg = round(float(stats.get("minutes") or 0.0) / games, 1) if games else None
    morale = dict((save.get("player_morale") or {}).get(player_id) or {})
    agency = agency_for(player_id)
    teams = {str(t.get("id")): t for t in active.get("teams", [])}

    # Leverage: likely suitors next summer (the engine's team-fit ranking), trade interest, replacement, age, injury.
    suitors: list[dict[str, Any]] = []
    valuation = valuation_for_player(active, player) if player else {}
    try:
        fits = sorted(((signing_fit_score(active, str(t["id"]), player, valuation), str(t.get("abbrev")))
                       for t in active.get("teams", []) if str(t.get("id")) != team_id), key=lambda x: (-x[0], x[1]))
    except Exception:
        fits = []
    for fit, abbrev in fits[:3]:
        suitors.append({"team": abbrev, "interest": 3 if fit >= 75 else 2 if fit >= 62 else 1, "fit": round(fit, 1)})
    asked = sorted(trade_interest_teams(save, teams, team_id, player_id, since=f"{season_start_year(today)}-07-01"))
    valuations = {str(v.get("player_id")): v for v in active.get("player_asset_valuations", [])}
    mine = float((valuations.get(player_id) or {}).get("on_court_value") or 0.0)
    position = str(player.get("position") or "")
    mates = [p for p in active.get("players", []) if str(p.get("team_id")) == team_id and str(p.get("id")) != player_id]
    same = [p for p in mates if str(p.get("position") or "") == position] or \
           [p for p in mates if position and str(p.get("position") or "")[:1] == position[:1]]
    replacement = max(same, key=lambda p: (float((valuations.get(str(p.get("id"))) or {}).get("on_court_value") or 0.0),
                                           str(p.get("id"))), default=None)
    health = next((h for h in save.get("health_states", []) if h.get("player_id") == player_id), None)
    injured = bool(health and health.get("current_injury_id") and player_unavailable_for_rotation(health))
    injury_days = float((health or {}).get("days_left") or (health or {}).get("expected_days_remaining") or 0.0) if injured else 0.0
    deadline = str(candidate.get("extension_deadline") or season_end_date(today))
    lev = 0.5
    notes: list[list[Any]] = []   # what pushed it: [text, +1 when it helps him, -1 when it helps you]
    if suitors:
        step = 0.2 * _clamp((suitors[0]["fit"] - 55.0) / 30.0, 0.0, 1.0) - 0.1
        lev += step
        notes.append([f"{suitors[0]['team']} would be a strong landing spot" if step > 0 else "No team is a great fit for him", 1 if step > 0 else -1])
    if asked:
        lev += min(0.15, 0.05 * len(asked))
        notes.append([f"{len(asked)} {'team has' if len(asked) == 1 else 'teams have'} asked about him in trades", 1])
    if replacement is not None:
        diff = float((valuations.get(str(replacement.get("id"))) or {}).get("on_court_value") or 0.0) - mine
        step = -0.10 if diff >= -3 else -0.05 if diff >= -8 else 0.05
        notes.append([f"{replacement.get('name')} can fill his spot" if step < 0 else "Nobody on your roster replaces him", 1 if step > 0 else -1])
    else:
        step = 0.05
        notes.append(["Nobody on your roster replaces him", 1])
    lev += step
    if age >= 31:
        lev -= min(0.15, 0.04 * (age - 30))
        notes.append([f"Age {int(age)}: fewer teams will pay him", -1])
    elif age <= 25:
        lev += 0.05
        notes.append([f"Age {int(age)}: teams want him long term", 1])
    if injured:
        lev -= 0.15 if injury_days > 30 else 0.10
        notes.append(["He is injured", -1])
    if (_day(deadline) - _day(today)).days <= 7:
        lev -= 0.05
        notes.append(["His deadline is close", -1])
    lev = round(_clamp(lev, 0.05, 0.95), 3)

    def face(p: dict[str, Any] | None) -> dict[str, Any] | None:
        return {"name": p.get("name"), "headshot": p.get("headshot_url") or ""} if p else None

    also = [face(p) for p in mates if agency_for(str(p.get("id")))["id"] == agency["id"]][:2]
    # STAR-FA-PRICES: the extension price AI teams pay (contract_ai.extension_price, set by extension_room_payload).
    ask = float(candidate.get("extension_price_millions") or candidate.get("projected_aav_millions") or 0.0)
    comparables = []
    for event in reversed(save.get("league_events") or []):
        if len(comparables) >= 3 or str(event.get("date") or "") < f"{season_start_year(today) - 1}-07-01":
            break
        details = event.get("details") or {}
        aav = float(details.get("aav_millions") or 0.0)
        other = players.get(str(details.get("player_id") or "")) or departed.get(str(details.get("player_id") or ""))
        if (event.get("kind") in COMPARABLE_KINDS and other and str(other.get("id")) != player_id and ask
                and COMPARABLE_BAND[0] * ask <= aav <= COMPARABLE_BAND[1] * ask):
            comparables.append({"name": other.get("name"), "headshot": other.get("headshot_url") or "",
                                "aav": round(aav, 1), "years": int(details.get("years") or 0) or 1})
    cap_rows = []
    for row in (candidate.get("cap_table") or [])[:4]:
        cap_rows.append({"season": str(row.get("season") or "")[2:], "payroll": row.get("salary_total_millions"),
                         "salary": float(row.get("player_salary_millions") or 0.0) or None,
                         "taxRoom": row.get("tax_space_millions")})
    facts = {
        "player_id": player_id, "team_id": team_id, "team_abbrev": team.get("abbrev"), "name": candidate.get("name") or player.get("name"),
        "headshot": player.get("headshot_url") or "", "age": age, "ask": ask,
        "market": float(candidate.get("extension_market_millions") or 0.0) or ask,
        "waits_for_free_agency": bool(candidate.get("waits_for_free_agency")),
        "bird_next": _bird_next(active, save, player_id, team_id) if candidate.get("waits_for_free_agency") else None,
        "asked_out": _asked_out(save, player_id),
        "salary_now": salary_now, "years_left": years_left, "priorities": priorities,
        "preferred_years": preferred, "safe_years": int(candidate.get("safe_years") or 0), "cba_years": cba_years,
        "retire_years": int(retire_years), "max_aav_by_path": candidate.get("max_aav_by_path") or {},
        "first_year_limit": float(candidate.get("first_year_limit_millions") or 0.0),
        "first_year_rule": candidate.get("first_year_rule") or "",
        "factors": candidate.get("terms_factors") or {}, "deadline": deadline, "start_season": candidate.get("start_season"),
        # STAR-CONTRACTS: a star's price is the first season of a deal with full raises; a max deal is his max.
        "reference": candidate.get("extension_price_reference") or "flat",
        "max_deal": bool(candidate.get("extension_max_deal")),
        "eligible": bool(candidate.get("eligible")), "eligibility_reason": candidate.get("eligibility_reason"),
        "extension_kind": candidate.get("extension_kind") or "veteran",
        "security_pct": float(security_penalty(candidate, False)), "pull_score": pull, "leverage": lev, "leverage_notes": notes,
        "coach_minutes": coach, "played_mpg": played_mpg, "season_minutes": float(stats.get("minutes") or 0.0),
        "season_games": games, "top_five": top_five, "morale": morale, "agency": agency,
        "relationship": relationship_level(save, team_id, agency["id"]),
        "place_patience": _place_patience(save, team_id) + _trust_patience(save, player_id),
        "relationship_broken": relationship_broken(save, team_id, agency["id"], today),
        "fuse": float(((save.get(BOOK_KEY) or {}).get("fuse") or {}).get(player_id) or 0.0),
        "seed": int((save.get("meta") or {}).get("seed") or 1), "injury_id": (health or {}).get("current_injury_id") if injured else None,
        "display": {"suitors": [{"team": s["team"], "interest": s["interest"]} for s in suitors],
                    "asked": asked, "comparables": comparables, "also": also, "replacement": face(replacement),
                    "capRows": cap_rows},
    }
    from .talk_reasons import reason, staying_counts_less
    facts["staying_counts_less"] = (not facts["max_deal"]) and staying_counts_less(active, save, player, team, preferred, pull)
    facts["why"] = reason(save, facts, today)
    return facts


def trade_interest_teams(save: dict[str, Any], teams: dict[str, Any], team_id: str, player_id: str, *,
                         since: str = "", after: str | None = None, through: str | None = None) -> set[str]:
    """Abbreviations of teams that asked about him in the trade market (an open market negotiation, or an offer to
    you that includes him), opened on or after ``since`` (and after ``after``, and on or before ``through``, when
    given)."""
    out: set[str] = set()
    negotiations = ((save.get("trade_market") or {}).get("negotiations") or {}).values()
    for neg in negotiations:
        opened = str(neg.get("opened") or "")
        if (neg.get("player_id") == player_id and neg.get("seller_id") == team_id and opened >= since
                and (after is None or opened > after) and (through is None or opened[:10] <= through)):
            out.add(str((teams.get(str(neg.get("buyer_id"))) or {}).get("abbrev") or neg.get("buyer_id")))
    for offer in save.get("user_trade_offers") or []:
        created = str((offer.get("offer_context") or {}).get("created_date") or "")
        if created < since or (after is not None and created <= after) or (through is not None and created[:10] > through):
            continue
        if not _moves_player(offer.get("proposal") or offer, player_id):
            continue
        for other in _proposal_team_ids(offer.get("proposal") or offer):
            if other != team_id:
                out.add(str((teams.get(other) or {}).get("abbrev") or other))
    return out


def _moves_player(payload: Any, player_id: str, depth: int = 0) -> bool:
    if depth > 6:
        return False
    if isinstance(payload, dict):
        if payload.get("kind") == "player" and str(payload.get("id")) == player_id:
            return True
        return any(_moves_player(v, player_id, depth + 1) for v in payload.values() if isinstance(v, (dict, list)))
    if isinstance(payload, list):
        return any(_moves_player(v, player_id, depth + 1) for v in payload)
    return False


def _proposal_team_ids(proposal: Any) -> list[str]:
    try:
        from .transactions import trade_team_ids
        return [str(t) for t in trade_team_ids(proposal)]
    except Exception:
        return []


# ---------------------------------------------------------------------------------------------- his number
def pull_share(score: float) -> float:
    return PULL_SHARE_HIGH - (PULL_SHARE_HIGH - PULL_SHARE_LOW) * _clamp((float(score) - PULL_SCORE_LOW) / (PULL_SCORE_HIGH - PULL_SCORE_LOW), 0.0, 1.0)


def leverage_pct(leverage: float) -> float:
    return _clamp((float(leverage) - 0.5) / 0.45, -1.0, 1.0) * LEVERAGE_SWING


def waits_for_free_agency(facts: dict[str, Any]) -> bool:
    """The AI rule (contract_ai.extension_price): the first-year limit is under 90% of his market value."""
    return bool(facts.get("waits_for_free_agency"))


def length_factor(facts: dict[str, Any], years: int) -> float:
    """His price per season at this length against the length he prefers."""
    preferred = int(facts.get("preferred_years") or 3)
    security = _clamp((float(facts["priorities"].get("security", 55.0)) - 30.0) / 60.0, 0.0, 1.0)
    age = float(facts.get("age") or 27.0)
    if years < preferred:
        return 1.0 + (0.02 + 0.06 * security) * (preferred - years)
    if years > preferred:
        extra = years - preferred
        if age >= 30:
            return 1.0 - 0.02 * security * extra      # a veteran takes a little less for the extra security
        if age <= 26:
            return 1.0 + 0.03 * extra                 # a young player still improving wants more
        return 1.0 + 0.01 * extra
    return 1.0


def closed_lengths(facts: dict[str, Any]) -> dict[int, str]:
    closed = {}
    maxima = (facts.get("max_aav_by_path") or {}).get("flat") or {}
    for years in range(1, MIN_LABEL_YEARS + 1):
        if years > int(facts.get("cba_years") or 5):
            closed[years] = "Longer than the rules allow"
        elif years > int(facts.get("retire_years") or 0) or years > int(facts.get("safe_years") or 0):
            closed[years] = "Not interested"
        elif maxima and str(years) not in maxima:
            closed[years] = "Not interested"
    return closed


def _talks_seed(facts: dict[str, Any], season: int, attempt: int) -> tuple:
    return ("talks", facts.get("seed"), facts["player_id"], facts["team_id"], season, attempt)


def range_position(seed: Any, player_id: str, team_id: str, today: str, attempt: int = 1) -> float:
    """Where his number sits in the range he is shown: the same draw his talks record makes."""
    key = _talks_seed({"seed": int(seed), "player_id": player_id, "team_id": team_id}, season_start_year(today), attempt)
    return POSITION_LOW + (POSITION_HIGH - POSITION_LOW) * _unit(*key, "position")


def band(number: float, ask: float, width_share: float, position: float) -> tuple[float, float]:
    """The range around his number: ``width_share`` of his ask (or of his number when that is larger) wide, his number
    ``position`` of the way up."""
    width = width_share * max(ask, number)
    low = max(MINIMUM_AAV, number - position * width)
    return low, max(number, low + width)


def new_record(facts: dict[str, Any], today: str, attempt: int) -> dict[str, Any]:
    """A fresh talks record (status "before"), with his hidden number per length, range and patience."""
    season = season_start_year(today)
    seed = _talks_seed(facts, season, attempt)
    ask = float(facts.get("ask") or 0.0)
    share = pull_share(facts.get("pull_score") or 70.0)
    lev = float(facts.get("leverage") or 0.5)
    lev_pct = leverage_pct(lev)
    closed = closed_lengths(facts)
    numbers: dict[str, float] = {}
    ranges: dict[str, list[float]] = {}
    rel = int(facts.get("relationship") or 0)
    broken = bool(facts.get("relationship_broken"))
    width_factor = BROKEN_WIDTH if broken else RELATIONSHIP_WIDTH.get(rel, 1.0)
    base_width = float(facts.get("range_width") or RANGE_WIDTH)
    # One position for every length: the bands then move with his number, so a dearer length never looks cheaper.
    position = POSITION_LOW + (POSITION_HIGH - POSITION_LOW) * _unit(*seed, "position")
    market = facts.get("market_numbers")            # open market: the market's own price per length (None: not today)
    not_today: dict[str, str] = {}
    for years in range(1, MIN_LABEL_YEARS + 1):
        if years in closed:
            continue
        if market is not None:
            value = market.get(str(years))
            if value is None:
                not_today[str(years)] = str(facts.get("not_today_reason") or "No salary wins him today.")
                continue
            number = max(float(value), MINIMUM_AAV)
        elif facts.get("max_deal"):
            number = ask   # STAR-CONTRACTS: a max player takes his max at any length, and the rules allow no more
        else:
            number = max(ask * share * (1.0 + lev_pct) * length_factor(facts, years), MINIMUM_AAV)
        low, high = (number, number) if facts.get("max_deal") and market is None else band(
            number, ask, base_width * width_factor, position)
        numbers[str(years)] = number
        ranges[str(years)] = [low, high]
    priorities = facts["priorities"]
    morale = facts.get("morale") or {}
    patience = (74.0 + (priorities.get("patience", 55.0) - 55.0) * 0.6
                + (float(morale.get("contract_satisfaction", 55.0)) - 55.0) * 0.3
                + (float(morale.get("role_satisfaction", 55.0)) - 55.0) * 0.2
                + (BROKEN_PATIENCE if broken else RELATIONSHIP_PATIENCE.get(rel, 0.0)) + (_unit(*seed, "patience") * 16.0 - 8.0)
                - float(facts.get("fuse") or 0.0) - float(facts.get("patience_carry") or 0.0)
                + float(facts.get("place_patience") or 0.0))   # the team's name as a place to play (team_place)
    patience = round(_clamp(patience, 40.0, 95.0), 3)   # he never starts Short (the one-warning rule)
    return {
        "why": facts.get("why"),   # PASS14: the stored reason behind these numbers (talk_reasons)
        "kind": facts.get("kind") or "extension", "position": position, "width": base_width * width_factor,
        "not_today": not_today, "market_day": facts.get("market_day"), "calendar_end": facts.get("calendar_end"),
        "refreshed_on": today if market is not None else None, "rivals_seen": list(facts.get("rival_team_ids") or []),
        "key": talks_key(facts["team_id"], facts["player_id"]), "player_id": facts["player_id"],
        "team_id": facts["team_id"], "team_abbrev": facts.get("team_abbrev"), "player_name": facts.get("name"),
        "season": season, "attempt": attempt, "opened": None, "status": "before", "stance": None,
        "agency": facts["agency"]["id"], "agency_broken": broken, "preferred_years": int(facts.get("preferred_years") or 3),
        "closed": {str(k): v for k, v in closed.items()}, "ask_m": ask,
        "reference": facts.get("reference") or "flat", "max_deal": bool(facts.get("max_deal")),
        "waits_for_free_agency": waits_for_free_agency(facts) or bool(facts.get("asked_out")),
        "waits_text": ASKED_OUT_TEXT if facts.get("asked_out") else None, "rookie_scale": facts.get("extension_kind") == "rookie_scale",
        "top_five": bool(facts.get("top_five")), "deadline": facts.get("deadline"),
        "loyalty_role": max(float(facts["priorities"].get("loyalty", 50.0)), float(facts["priorities"].get("role", 55.0))),
        "hidden": {"numbers": numbers, "patience": patience, "patience_start": patience, "share": share,
                   "lev_pct": lev_pct},
        "ranges": ranges, "leverage": lev, "asked": False, "learned": [], "stated_ask": None,
        "counters": {}, "counter_years": None, "last_offer": None, "offers": 0, "lowballs": 0, "warned": False,
        "holds": 0, "pending": None, "hold": None, "call_wait": None, "thread": [], "last_day": None,
        "interested": list(dict.fromkeys([s["team"] for s in (facts.get("display") or {}).get("suitors", [])
                                          if s["interest"] >= 2] + list((facts.get("display") or {}).get("asked") or []))),
        "outcome": None, "ending": None, "over": None, "signed": None, "last_update": today,
        "seen_injury": facts.get("injury_id"), "minutes_at_open": facts.get("played_mpg"),
    }


# ---------------------------------------------------------------------------------------------- offers and worth
def normalize_terms(raw: dict[str, Any] | None, default_path: str = "flat") -> dict[str, Any]:
    """Terms from the screen: {aav_millions | aav, years, salary_path, option, guaranteed,
    promises: {minutes, no_trade} | ["No-trade this season", "Player option", "Minutes"], minutes}."""
    from .contract_terms import normalize_option, normalize_path
    raw = dict(raw or {})
    promises = raw.get("promises") or {}
    option = normalize_option(raw.get("option"))
    minutes = None
    no_trade = False
    if isinstance(promises, (list, tuple)):
        labels = {str(p) for p in promises}
        no_trade = "No-trade this season" in labels
        if "Player option" in labels:
            option = "player"
        if "Minutes" in labels and raw.get("minutes") is not None:
            minutes = int(float(raw.get("minutes")))
    else:
        no_trade = bool(promises.get("no_trade"))
        if promises.get("minutes") is not None:
            minutes = int(float(promises.get("minutes")))
    guaranteed = raw.get("guaranteed", True)
    return {
        "aav": round(float(raw.get("aav_millions", raw.get("aav")) or 0.0), 2),
        "years": int(raw.get("years") or 0),
        "salary_path": normalize_path(raw.get("salary_path"), default_path),
        "option": option,
        "guaranteed": guaranteed,
        "promises": {"minutes": minutes, "no_trade": no_trade},
    }


def default_path(facts: dict[str, Any]) -> str:
    """The salary path an offer has when the screen sends none: flat for extensions (their reference shape), rising
    for free agents (theirs: what AI bids offer) and for a star's extension (STAR-CONTRACTS: priced like a free
    agent's)."""
    return "rising" if facts.get("kind") in FREE_AGENT_KINDS or facts.get("reference") == "rising" else "flat"


def terms_problem(facts: dict[str, Any], record: dict[str, Any], terms: dict[str, Any]) -> str | None:
    """The limits submit_extension_offer_action checks, plus the promise limits, in plain words (None when legal)."""
    from .contract_terms import option_problem
    years = int(terms["years"])
    if type(terms.get("guaranteed")) is not bool:
        return "Guaranteed salary must be true or false."
    if years < 1 or years > MIN_LABEL_YEARS:
        return "Choose a contract of one to five seasons."
    reason = (record.get("closed") or {}).get(str(years))
    if reason == "Longer than the rules allow":
        return f"The rules do not allow an extension of {NUMBER_WORDS[years]} for him."
    if reason or years > int(facts.get("safe_years") or 0):
        return "That term extends beyond the player's safe retirement window."
    problem = option_problem(years, terms["option"])
    if problem:
        return problem
    path_limits = (facts.get("max_aav_by_path") or {}).get(terms["salary_path"]) or {}
    maximum = float(path_limits.get(str(years)) or 0.0)
    if not maximum:
        return f"Your cap does not let you pay him anything at {NUMBER_WORDS.get(years, years)}."
    if terms["aav"] < MINIMUM_AAV or terms["aav"] > maximum + 0.001:
        top = math.floor(maximum * 10 + 1e-6) / 10    # the $0.1M step at or below the limit, as the screen shows it
        return f"The first-year salary must be between $1.8M and ${top:.1f}M for {years} year(s) on this salary path."
    minutes = terms["promises"].get("minutes")
    if minutes is not None and not MINUTES_LIMITS["min"] <= int(minutes) <= MINUTES_LIMITS["max"]:
        return f"A minutes promise must be between {MINUTES_LIMITS['min']} and {MINUTES_LIMITS['max']} minutes a game."
    return None


def promise_worth(facts: dict[str, Any], promises: dict[str, Any]) -> float:
    """What the promises add to an offer, as a share of its money (hidden)."""
    priorities = facts["priorities"]
    worth = 0.0
    minutes = promises.get("minutes")
    if minutes is not None:
        coach = float(facts.get("coach_minutes") or 0.0)
        role = _clamp((float(priorities.get("role", 55.0)) - 30.0) / 50.0, 0.0, 1.0)
        above = max(0.0, float(minutes) - coach)
        token = MINUTES_PROMISE_TOKEN if float(minutes) >= coach - MINUTES_ALLOWANCE else 0.0
        worth += max(MINUTES_PROMISE_MAX * role * min(1.0, above / MINUTES_PROMISE_FULL_AT), token)
    if promises.get("no_trade"):
        care = _clamp((max(float(priorities.get("security", 55.0)), float(priorities.get("loyalty", 50.0))) - 30.0) / 50.0, 0.0, 1.0)
        worth += NO_TRADE_MAX * care
    return worth


def value_factor_for(facts: dict[str, Any], terms: dict[str, Any]) -> float:
    table = facts.get("factors") or {}
    value = ((table.get(terms["salary_path"]) or {}).get(terms["option"]) or {}).get(str(terms["years"]))
    if value is None:
        from .contract_ai import EXTENSION_MAX_RAISE
        from .contract_terms import value_factor
        value = value_factor(terms["years"], terms["salary_path"], terms["option"], EXTENSION_MAX_RAISE,
                             facts.get("reference") or "flat")
    return float(value)


def offer_worth(facts: dict[str, Any], terms: dict[str, Any]) -> float:
    worth = terms["aav"] * value_factor_for(facts, terms) * (1.0 + promise_worth(facts, terms["promises"]))
    if not terms.get("guaranteed", True):
        worth /= 1.0 + float(facts.get("security_pct") or 0.0) / 100.0
    return worth


def aav_for_worth(facts: dict[str, Any], terms: dict[str, Any], worth: float) -> float:
    """The first-season salary on these terms that is worth ``worth`` to him (rounded up to the $0.1M step)."""
    divisor = value_factor_for(facts, terms) * (1.0 + promise_worth(facts, terms["promises"]))
    if not terms.get("guaranteed", True):
        divisor /= 1.0 + float(facts.get("security_pct") or 0.0) / 100.0
    return round_up(worth / max(divisor, 1e-9))


def standing_counter(record: dict[str, Any], years: int, today: str) -> dict[str, Any] | None:
    counter = (record.get("counters") or {}).get(str(years))
    if counter and str(counter.get("until") or "") >= today:
        return counter
    return None


def final_discount(record: dict[str, Any]) -> float:
    if record.get("kind") == "free_agent":
        return 0.0                                    # the market's price is the market's: no discount on a final offer
    patience = float(record["hidden"]["patience"])
    weak = max(_clamp((HAPPY_PATIENCE - patience) / 40.0, 0.0, 1.0), _clamp((0.5 - float(record.get("leverage") or 0.5)) / 0.4, 0.0, 1.0))
    return FINAL_DISCOUNT_MAX * weak


def decide(record: dict[str, Any], facts: dict[str, Any], terms: dict[str, Any], worth: float, today: str, *,
           final: bool = False) -> dict[str, Any]:
    """His answer to one offer (decided when it is made; shown when it comes due)."""
    years = str(terms["years"])
    number = float(record["hidden"]["numbers"][years])
    # PASS 5: the bottom of the range as the page shows it (rounded down to the tenth), so an offer the page calls
    # "Low" is never answered as not serious.
    low, high = record["ranges"][years]
    shown_low = public_range(record, terms["years"])[0]
    standing = standing_counter(record, terms["years"], today)
    line = min(number, float(standing["worth"])) if standing else number
    if final:
        line = min(line, number * (1.0 - final_discount(record)))
    if worth >= line - 1e-9:
        return {"result": "sign"}
    if final:
        return {"result": "hold" if worth >= shown_low - 1e-9 else "over", "final": True}
    style = AGENCY_STYLE.get(record.get("agency"), AGENCY_STYLE["marquee"])
    n = int(record.get("offers") or 0)
    if worth < shown_low - 1e-9:
        return {"result": "lowball", "cost": LOWBALL_COST * style["wear"]}
    ask = max(float(record.get("ask_m") or 0.0), 0.1)
    cost = (MISS_BASE + MISS_SLOPE * (number - worth) / ask) * style["wear"]
    closeness = _clamp((worth - low) / max(number - low, 1e-9), 0.0, 1.0)
    share = CONCESSION_BASE + CONCESSION_CLOSENESS * closeness + (_unit(record["key"], record["season"], record["attempt"], "concede", n) - 0.5) * 2 * CONCESSION_JITTER
    if terms["years"] >= int(record.get("preferred_years") or 3):
        share += style["concede_years"]
    share = _clamp(share, 0.05, 0.6)
    start = float(standing["worth"]) if standing else max(high, number)
    counter = start - share * (start - number)
    if standing:
        counter = min(counter, float(standing["worth"]))    # he never raises a counter while it stands
    return {"result": "counter", "cost": cost, "counter_worth": counter}


def _counter_until(record: dict[str, Any], today: str) -> str:
    """The last day his counter stands: COUNTER_DAYS from today, or his extension deadline if that comes first (a
    counter is never shown as good past the day the window closes)."""
    if record.get("kind") == "free_agent":
        return today                                  # on the open market a counter is good for today only
    until = _plus(today, COUNTER_DAYS)
    deadline = str(record.get("deadline") or "")
    return min(until, deadline) if deadline and deadline >= today else until


def answer_delay(record: dict[str, Any], today: str) -> int:
    """0-3 days: his agency's pace and his patience. On his deadline day he answers at once. A free agent answers at
    once: on the open market as the market does today; in the June window because the windowed game moves from the
    draft to the market in one step, so there is no next day to answer on."""
    if record.get("kind") in FREE_AGENT_KINDS:
        return 0
    deadline = str(record.get("deadline") or "")
    if deadline and today >= deadline:
        return 0
    style = AGENCY_STYLE.get(record.get("agency"), AGENCY_STYLE["marquee"])
    delay = int(_unit(record["key"], record["season"], record["attempt"], "delay", record.get("offers") or 0) * 3) + style["delay"]
    if mood_index(record["hidden"]["patience"]) >= 2:
        delay -= 1                                    # a player running out of patience answers quicker
    delay = int(_clamp(delay, 0, ANSWER_DELAY_MAX))
    if deadline:
        delay = min(delay, max(0, (_day(deadline) - _day(today)).days))
    return delay


# ---------------------------------------------------------------------------------------------- the thread
def _say(record: dict[str, Any], today: str, entry: dict[str, Any]) -> dict[str, Any]:
    if record.get("last_day") != today:
        record["thread"].append({"kind": "day", "label": day_label(today), "date": today})
        record["last_day"] = today
    entry = {**entry, "date": today}
    record["thread"].append(entry)
    return entry


def _line(record: dict[str, Any], kind: str, **values: Any) -> str:
    text = _pick(kind, record["key"], record["season"], record["attempt"], len(record["thread"]))
    return text.format(**values)


def public_promises(terms: dict[str, Any]) -> tuple[list[str], int | None]:
    labels = []
    if terms["promises"].get("no_trade"):
        labels.append("No-trade this season")
    if terms.get("option") == "player":
        labels.append("Player option")
    minutes = terms["promises"].get("minutes")
    if minutes is not None:
        labels.append("Minutes")
    return labels, minutes


def public_offer(terms: dict[str, Any], aav: float | None = None) -> dict[str, Any]:
    labels, minutes = public_promises(terms)
    out = {"aav": round(float(aav if aav is not None else terms["aav"]), 1), "years": int(terms["years"]),
           "promises": labels, "salary_path": terms["salary_path"], "option": terms["option"]}
    if minutes is not None:
        out["minutes"] = minutes
    return out


def _mood_change(record: dict[str, Any], before: float) -> dict[str, Any] | None:
    old, new = mood_index(before), mood_index(record["hidden"]["patience"])
    if old == new:
        return None
    return {"dir": "down" if new > old else "up", "mood": new}


# ---------------------------------------------------------------------------------------------- moves
class TalksError(ValueError):
    pass


class TalksStale(TalksError):
    """The window that sent a move was drawn before the talks last moved (a new day, his answer, a lapsed counter): the
    move is not applied, and the caller shows the talks as they stand now (PASS1-1213: no obsolete terms are ever
    accepted, and a fresh offer is never sent from an old picture)."""


def stage_of(record: dict[str, Any]) -> str:
    """The talks' stage as the screen saw it: status, offers made and thread length (public_talks ``stage``)."""
    status = record.get("status") or "before"
    if record.get("waits_for_free_agency") and status == "before":
        status = "over"
    return f"{status}:{int(record.get('offers') or 0)}:{len(record.get('thread') or [])}"


def same_terms(a: dict[str, Any], b: dict[str, Any]) -> bool:
    """Two offers with the same salary (to the $0.1M step), length, salary path, option, guarantee and promises."""
    pa, pb = a.get("promises") or {}, b.get("promises") or {}
    return (round(float(a.get("aav") or 0.0), 1) == round(float(b.get("aav") or 0.0), 1)
            and int(a.get("years") or 0) == int(b.get("years") or 0)
            and a.get("salary_path") == b.get("salary_path") and a.get("option") == b.get("option")
            and bool(a.get("guaranteed", True)) == bool(b.get("guaranteed", True))
            and pa.get("minutes") == pb.get("minutes") and bool(pa.get("no_trade")) == bool(pb.get("no_trade")))


def path_words(terms: dict[str, Any]) -> str:
    return {"rising": "rising", "flat": "flat", "declining": "declining"}.get(str(terms.get("salary_path") or ""), "flat")


def check_seen(record: dict[str, Any], payload: dict[str, Any], today: str) -> None:
    """A move sent with ``seen`` ({stage, date}: what the window showed) is refused when the talks have moved since."""
    seen = payload.get("seen")
    if not isinstance(seen, dict) or not seen:
        return
    if seen.get("date") and str(seen["date"])[:10] != str(today)[:10]:
        raise TalksStale(f"It is now {day_label(today)}. Here is where the talks stand today.")
    if seen.get("stage") and str(seen["stage"]) != stage_of(record):
        raise TalksStale("The talks moved since this window was drawn. Here is where they stand now.")


def act(save: dict[str, Any], facts: dict[str, Any], move: str, payload: dict[str, Any], today: str, *,
        agreement: Callable[[dict[str, Any]], dict[str, Any]] | None = None) -> dict[str, Any]:
    """Apply one of the user's moves to the talks record in ``save``.

    Returns {"record", "sign": None | {"terms", "worth", "kind", "agreement"}}. When ``sign`` is set the caller
    applies the extension (``agreement`` is the pending contract entry ``agreement(terms)`` built) and then calls
    ``complete_signing``. ``agreement`` is also called for an offer that signs but is answered on a later day; that
    entry waits in the record and the daily update applies it."""
    stored = book(save)
    record = current_record(save, facts["team_id"], facts["player_id"], today, facts.get("kind") or "extension")
    if record is None:
        attempt_key = f"{facts['team_id']}|{facts['player_id']}|{season_start_year(today)}"
        record = new_record(facts, today, int(stored["attempts"].get(attempt_key) or 0) + 1)
    status = record.get("status")
    move = str(move or "").strip().lower()
    if status == "signed":
        raise TalksError("He has already signed.")
    if record.get("waits_for_free_agency"):
        raise TalksError(record.get("waits_text") or WAITS_TEXT)
    if not facts.get("eligible") and status != "over":
        raise TalksError(str(facts.get("eligibility_reason") or "He is not extension eligible."))
    if status == "over" and record.get("ending") in CLOSED_ENDINGS:
        raise TalksError(ENDING_WORDS.get(record.get("ending"), "Talks are over."))
    if status == "over" and move not in {"offer", "reopen"}:
        raise TalksError("Talks are over.")
    result: dict[str, Any] = {"record": record, "sign": None}
    if move in {"offer", "final_offer", "accept_counter", "ask"}:
        check_seen(record, payload, today)
    if move == "open":
        if status != "before":
            raise TalksError("Talks are already open.")
        _open(stored, record, facts, str(payload.get("stance") or "offer"), today)
    elif move in {"offer", "final_offer"}:
        if status == "before":
            _open(stored, record, facts, "final" if move == "final_offer" else "offer", today)
            status = record["status"]
        if status in {"waiting"}:
            raise TalksError("Wait for his answer to your last offer.")
        if status == "on-hold":
            raise TalksError(f"Talks are on hold until {day_label(record['hold']['until'])}.")
        if status == "signed":
            raise TalksError("He has already signed.")
        terms = normalize_terms(payload.get("terms") or payload, default_path(facts))
        problem = terms_problem(facts, record, terms)
        if problem:
            raise TalksError(problem)
        if status == "over":
            result["sign"] = _over_offer(record, facts, terms, today, agreement)
        else:
            result["sign"] = _offer(record, facts, terms, today, final=move == "final_offer", agreement=agreement)
    elif move == "accept_counter":
        if status != "open":
            raise TalksError("There is no counter to take.")
        years = record.get("counter_years")
        counter = standing_counter(record, int(years), today) if years else None
        expect = payload.get("expect") if isinstance(payload.get("expect"), dict) else None
        if not counter:
            if expect:
                shown = normalize_terms(expect, default_path(facts))
                raise TalksStale(f"His counter of {contract_words(shown['aav'], shown['years'])} is no longer on the table. Make a new offer.")
            raise TalksError("His counter has lapsed. Make a new offer.")
        terms = dict(counter["terms"], aav=counter["aav"])
        if expect:
            # Take exactly the counter the window showed, or nothing (never terms the user has not seen).
            shown = normalize_terms(expect, terms["salary_path"])
            if not same_terms(shown, terms):
                raise TalksStale(f"His counter is now {contract_words(terms['aav'], terms['years'])} ({path_words(terms)}), "
                                 f"not {contract_words(shown['aav'], shown['years'])} ({path_words(shown)}). Look again before you take it.")
        problem = terms_problem(facts, record, terms)
        if problem:
            raise TalksError(problem)
        _say(record, today, {"kind": "you", "text": _line(record, "you_accept"), "offer": public_offer(terms), "tag": "accept"})
        record["last_offer"] = {"terms": terms, "date": today, "final": False}
        result["sign"] = {"terms": terms, "worth": float(counter["worth"]), "kind": _sign_kind(record, float(counter["worth"]), terms),
                          "agreement": agreement(terms) if agreement else None}
    elif move == "step_away":
        if status not in {"open", "waiting"}:
            raise TalksError("Talks are not open.")
        _say(record, today, {"kind": "you", "text": _line(record, "you_step_away"), "tag": "step_away"})
        record.update(status="on-hold", pending=None, call_wait=None, counters={}, counter_years=None,
                      hold={"until": today, "reason": "stepped_away"})
    elif move == "reopen":
        _reopen_move(save, record, facts, today)
    elif move == "ask":
        _ask_again(save, record, facts, today)
    else:
        raise TalksError("Unknown move.")
    record["last_update"] = max(str(record.get("last_update") or today), today)
    stored["talks"][record["key"]] = record
    apply_pending_effects(save, record)
    return result


def _open(stored: dict[str, Any], record: dict[str, Any], facts: dict[str, Any], stance: str, today: str) -> None:
    stance = stance if stance in {"ask", "offer", "final", "wait"} else "offer"
    attempt_key = f"{record['team_id']}|{record['player_id']}|{record['season']}"
    stored["attempts"][attempt_key] = max(int(stored["attempts"].get(attempt_key) or 0), int(record["attempt"]))
    record.update(status="open", stance=stance, opened=today)
    if stance == "ask":
        _ask(record, facts, today)
    elif stance == "wait":
        calls_on = None
        if float(record.get("leverage") or 0.5) < CALL_WEAK_LEVERAGE:
            calls_on = _plus(today, 3 + int(_unit(record["key"], record["season"], record["attempt"], "call") * 8))
            if record.get("deadline") and calls_on >= str(record["deadline"]):
                calls_on = _plus(str(record["deadline"]), -1) if str(record["deadline"]) > today else None
        record["call_wait"] = {"since": today, "calls_on": calls_on, "weeks": 0}
        if record.get("kind") == "free_agent":
            record["call_wait"].update(calls_on=None, ask=record.get("ask_m"))   # he calls when his market dries up


def _ask(record: dict[str, Any], facts: dict[str, Any], today: str) -> None:
    style = AGENCY_STYLE.get(record.get("agency"), AGENCY_STYLE["marquee"])
    priorities = facts["priorities"]
    if record.get("agency_broken"):
        # The agency has cut off talks with the team: asking costs patience and tells you nothing.
        record["asked"] = True
        before = record["hidden"]["patience"]
        record["hidden"]["patience"] = before - ASK_COST
        _say(record, today, {"kind": "you", "text": _line(record, "you_ask"), "tag": "ask"})
        entry = {"kind": "agent", "text": _line(record, "ask_broken"), "tag": "asked_nothing"}
        change = _mood_change(record, before)
        if change:
            entry["moodChange"] = change
        _say(record, today, entry)
        return
    order = sorted((key for key, _ in PRIORITY_LABELS), key=lambda k: (-float(priorities.get(k, 0.0)), k))
    told = order[:style["tells"]]
    record["asked"] = True
    record["learned"] = list(dict.fromkeys(record.get("learned", []) + told))
    before = record["hidden"]["patience"]
    record["hidden"]["patience"] = before - ASK_COST
    for years, (low, high) in record["ranges"].items():
        number = record["hidden"]["numbers"][years]
        record["ranges"][years] = [number - (number - low) * ASK_KEEPS, number + (high - number) * ASK_KEEPS]
    preferred = str(record["preferred_years"])
    if preferred in record["ranges"]:
        record["stated_ask"] = {"years": int(preferred), "worth": record["ranges"][preferred][1]}
    _say(record, today, {"kind": "you", "text": _line(record, "you_ask"), "tag": "ask"})
    years_words = NUMBER_WORDS.get(int(preferred), f"{preferred} years")
    text = _line(record, "ask_reply", first=PRIORITY_WORDS[told[0]], second=PRIORITY_WORDS[told[1]],
                 First=_cap(PRIORITY_WORDS[told[0]]), years=years_words)
    if len(told) > 2:
        third = PRIORITY_WORDS[told[2]]
        text += " " + _line(record, "ask_third", third=third, Third=_cap(third))
    entry = {"kind": "agent", "text": text, "tag": "asked"}
    change = _mood_change(record, before)
    if change:
        entry["moodChange"] = change
    _say(record, today, entry)


def ask_allowed(record: dict[str, Any], today: str) -> bool:
    """PASS61-TALKS: asking his price once talks are open, when no counter of his stands and no answer or bid of yours
    is pending. On the open market an ask he has stated is renewed every day (contract_talks_fa.refresh_market), so
    there it is offered only until he has stated one."""
    if record.get("status") != "open" or record.get("pending") or record.get("bid"):
        return False
    years = record.get("counter_years")
    if years and standing_counter(record, int(years), today):
        return False
    return not (record.get("kind") == "free_agent" and record.get("stated_ask"))


def _ask_again(save: dict[str, Any], record: dict[str, Any], facts: dict[str, Any], today: str) -> None:
    """Ask his price during the talks (PASS61-TALKS), for example after his counter has lapsed. It costs what asking
    always costs (ASK_COST), taken by the one-warning rule, and a patience that runs out ends the talks as a refused
    offer would. Asked for the first time, it is the opening ask: the range tightens once and he says what matters to
    him. Asked again, he only restates: today's top of his range for the length of his lapsed counter (else the length
    he asked for), which is his last counter's figure as it stands today. Nothing tightens again and nothing new is
    learned, so asking over and over cannot close in on his number."""
    if not ask_allowed(record, today):
        if record.get("status") != "open":
            raise TalksError("Talks are not open.")
        if record.get("bid"):
            raise TalksError("Your offer is on the table. Withdraw it first.")
        if record.get("kind") == "free_agent" and record.get("stated_ask"):
            raise TalksError("He has told you his price; it is shown with today's market.")
        raise TalksError("His counter stands. Take it or make an offer.")
    hidden = record["hidden"]
    before = float(hidden["patience"])
    record["call_wait"] = None                          # asking ends waiting for his call
    lapsed = record.pop("lapsed", None)
    if record.get("agency_broken"):
        _patience_after(record, ASK_COST)
        _say(record, today, {"kind": "you", "text": _line(record, "you_ask"), "tag": "ask"})
        entry = {"kind": "agent", "text": _line(record, "ask_broken"), "tag": "asked_nothing"}
    elif not record.get("asked"):
        # The opening ask, made late: the same tightening and the same things learned, charged by the warning rule.
        _ask(record, facts, today)
        hidden["patience"] = before
        _patience_after(record, ASK_COST)
        last = record["thread"][-1]
        change = _mood_change(record, before)
        if change:
            last["moodChange"] = change
        else:
            last.pop("moodChange", None)
        _end_if_done(save, record, facts, today, change)
        return
    else:
        years = str(int((lapsed or {}).get("years") or (record.get("stated_ask") or {}).get("years") or record["preferred_years"]))
        if years not in record["ranges"]:
            years = str(record["preferred_years"]) if str(record["preferred_years"]) in record["ranges"] else sorted(record["ranges"])[0]
        worth = float(record["ranges"][years][1])
        record["stated_ask"] = {"years": int(years), "worth": worth}
        _patience_after(record, ASK_COST)
        _say(record, today, {"kind": "you", "text": _line(record, "you_ask_again"), "tag": "ask"})
        terms = {"aav": round_up(worth), "years": int(years), "salary_path": default_path(facts), "option": "none",
                 "guaranteed": True, "promises": {"minutes": None, "no_trade": False}}
        entry = {"kind": "agent", "text": _line(record, "ask_again", contract=contract_words(terms["aav"], int(years))),
                 "offer": public_offer(terms), "tag": "asked_again"}
    change = _mood_change(record, before)
    if change:
        entry["moodChange"] = change
    _say(record, today, entry)
    _end_if_done(save, record, facts, today, change)


def _end_if_done(save: dict[str, Any], record: dict[str, Any], facts: dict[str, Any], today: str,
                 change: dict[str, Any] | None) -> None:
    """A patience that has run out ends the talks, as after a refused offer (_reveal)."""
    if mood_word(record["hidden"]["patience"]) != "Done":
        return
    _end(save, record, "over" if int(record.get("lowballs") or 0) or int(record.get("holds") or 0) >= 1 else "hold", today, facts=facts)
    if change and record["thread"]:
        record["thread"][-1]["moodChange"] = change


def _offer(record: dict[str, Any], facts: dict[str, Any], terms: dict[str, Any], today: str, *, final: bool,
           agreement: Callable[[dict[str, Any]], dict[str, Any]] | None) -> dict[str, Any] | None:
    worth = offer_worth(facts, terms)
    record["call_wait"] = None
    record.pop("lapsed", None)
    _say(record, today, {"kind": "you", "text": _line(record, "you_final" if final else "you_offer"),
                         "offer": public_offer(terms), "tag": "final_offer" if final else "offer"})
    reason = (record.get("not_today") or {}).get(str(terms["years"]))
    if reason:
        # The market: no salary wins him today at this length. Nothing is decided and nothing is lost.
        record["last_offer"] = {"terms": terms, "date": today, "final": final}
        _say(record, today, {"kind": "agent", "text": _line(record, "not_today", reason=reason), "tag": "not_today"})
        return None
    record["last_offer"] = {"terms": terms, "date": today, "final": final, "worth_lands": how_it_lands_worth(record, terms["years"], worth)}
    answer = decide(record, facts, terms, worth, today, final=final)
    # Promises he values show you a priority you had not learned.
    if terms["promises"].get("minutes") is not None and "role" not in record["learned"] and promise_worth(facts, {"minutes": terms["promises"]["minutes"]}) > 0.005:
        record["learned"].append("role")
    if terms["promises"].get("no_trade"):
        key = "security" if facts["priorities"].get("security", 0) >= facts["priorities"].get("loyalty", 0) else "loyalty"
        if key not in record["learned"] and promise_worth(facts, {"no_trade": True}) > 0.005:
            record["learned"].append(key)
    if final:
        record["offers"] = int(record.get("offers") or 0) + 1
        if answer["result"] == "sign":
            return {"terms": terms, "worth": worth, "kind": _sign_kind(record, worth, terms),
                    "agreement": agreement(terms) if agreement else None}
        _say(record, today, {"kind": "agent", "text": _line(record, "final_hold" if answer["result"] == "hold" else "final_over"),
                             "tag": "final_refused"})
        _end(None, record, "hold" if answer["result"] == "hold" else "over", today, facts=facts)
        return None
    delay = answer_delay(record, today)
    # What the answer needs on its day (the save record keeps it; never returned to the screen).
    view = {k: facts.get(k) for k in FACTS_VIEW_KEYS}
    pending = {"due": _plus(today, delay), "terms": terms, "worth": worth, "answer": answer, "facts_view": view}
    if answer["result"] == "sign":
        pending["kind"] = _sign_kind(record, worth, terms)
        pending["agreement"] = agreement(terms) if agreement else None
    record["offers"] = int(record.get("offers") or 0) + 1
    if delay == 0:
        if answer["result"] == "sign":
            return {"terms": terms, "worth": worth, "kind": pending["kind"], "agreement": pending.get("agreement")}
        _reveal(None, record, pending, today, facts=facts)
        return None
    record["pending"] = pending
    record["status"] = "waiting"
    _say(record, today, {"kind": "agent", "text": _line(record, "considering"), "tag": "considering"})
    return None


def _over_offer(record: dict[str, Any], facts: dict[str, Any], terms: dict[str, Any], today: str,
                agreement: Callable[[dict[str, Any]], dict[str, Any]] | None) -> dict[str, Any] | None:
    """After talks are over, only a clear overpay is heard: 15% over the top of his last range."""
    if record.get("ending") == "deadline":
        raise TalksError("His extension window has closed.")
    worth = offer_worth(facts, terms)
    top = float(((record.get("over") or {}).get("top") or {}).get(str(terms["years"])) or record["ranges"][str(terms["years"])][1])
    if worth < top * (1.0 + OVERPAY_REOPEN) - 1e-9:
        raise TalksError(f"Talks are over. Only an offer worth at least {money(top * (1 + OVERPAY_REOPEN))} a season is heard.")
    _say(record, today, {"kind": "you", "text": _line(record, "you_offer"), "offer": public_offer(terms), "tag": "overpay"})
    record["last_offer"] = {"terms": terms, "date": today, "final": False}
    return {"terms": terms, "worth": worth, "kind": "grudging" if record.get("lowballs") else _sign_kind(record, worth, terms),
            "agreement": agreement(terms) if agreement else None, "heard": True}


def _reopen_move(save: dict[str, Any], record: dict[str, Any], facts: dict[str, Any], today: str) -> None:
    status = record.get("status")
    if status == "on-hold":
        until = str((record.get("hold") or {}).get("until") or today)
        if until > today:
            raise TalksError(f"Talks reopen on {day_label(until)}.")
        _reopen(record, today, line=(record.get("hold") or {}).get("reason") != "stepped_away")
        return
    if status == "over":
        if record.get("ending") == "deadline":
            raise TalksError("His extension window has closed.")
        rows = {row["key"]: row for row in come_back_rows(record, facts, save)}
        if not any(row.get("met") for row in rows.values()):
            raise TalksError("Nothing has changed enough for him to talk again.")
        _reopen(record, today, line=True, from_over=True)
        return
    raise TalksError("Talks are not on hold.")


def _reopen(record: dict[str, Any], today: str, *, line: bool, from_over: bool = False) -> None:
    hidden = record["hidden"]
    if (record.get("hold") or {}).get("reason") != "stepped_away" or from_over:
        hidden["patience"] = max(float(hidden["patience"]), float(hidden["patience_start"]) - 15.0 * max(1, int(record.get("holds") or 0)))
        hidden["patience"] = max(hidden["patience"], 36.0)
        record["warned"] = False
    if from_over:
        record.update(lowballs=0, holds=0, over=None, ending=None, outcome=None)
    record.update(status="open", hold=None, pending=None)
    if line:
        _say(record, today, {"kind": "agent", "text": _line(record, "reopen"), "tag": "reopened"})


def _sign_kind(record: dict[str, Any], worth: float, terms: dict[str, Any]) -> str:
    number = float(record["hidden"]["numbers"].get(str(terms["years"])) or worth)
    margin = worth / max(number, 1e-9) - 1.0
    happy = int(record.get("lowballs") or 0) == 0 and (margin >= HAPPY_MARGIN - 1e-9 or float(record["hidden"]["patience"]) > HAPPY_PATIENCE)
    return "happy" if happy else "grudging"


def _patience_after(record: dict[str, Any], cost: float) -> None:
    """Take patience, applying the one-warning rule: he is Short (and says so) before he can be Done."""
    hidden = record["hidden"]
    new = float(hidden["patience"]) - float(cost)
    if new <= 15.0 and not record.get("warned"):
        new = 15.5
    hidden["patience"] = round(new, 3)
    if mood_word(new) == "Short":
        record["warned"] = True


def _reveal(save: dict[str, Any] | None, record: dict[str, Any], pending: dict[str, Any], today: str, *,
            facts: dict[str, Any] | None = None, stands_from: str | None = None) -> dict[str, Any] | None:
    """Show his answer to a refused offer: a counter or "that's not serious", patience, and maybe the end of talks.
    Returns the counter he made (None for none). ``stands_from``: the day his counter's time starts counting, when
    that is not the day he made it (PASS6-CALL: an answer that came inside a calendar jump stands for its full time
    from the jump's end)."""
    made = None
    answer = pending["answer"]
    terms = pending["terms"]
    worth = float(pending["worth"])
    years = str(terms["years"])
    hidden = record["hidden"]
    number = float(hidden["numbers"][years])
    before = float(hidden["patience"])
    was_warned = bool(record.get("warned"))
    record["pending"] = None
    record["status"] = "open"
    if answer["result"] == "lowball":
        record["lowballs"] = int(record.get("lowballs") or 0) + 1
        _patience_after(record, answer["cost"])
        done = mood_word(hidden["patience"]) == "Done"
        text = _line(record, "lowball_warning" if mood_word(hidden["patience"]) == "Short" else "lowball")
        entry = {"kind": "agent", "text": text, "tag": "lowball"}
    else:
        _patience_after(record, answer["cost"])
        done = mood_word(hidden["patience"]) == "Done"
        low, high = record["ranges"][years]
        if worth < number:
            low = max(low, worth)                         # a refused offer becomes the bottom of the range
        counter_worth = float(answer["counter_worth"])
        entry = {"kind": "agent", "tag": "counter"}
        if not done:
            counter_terms = dict(terms)
            aav = aav_for_worth(facts, counter_terms, counter_worth) if facts else round_up(counter_worth)
            limit = float(((facts or {}).get("max_aav_by_path") or {}).get(terms["salary_path"], {}).get(years) or 1e9)
            if aav > limit + 0.001:
                entry.update(text=_line(record, "cap_blocked", years=NUMBER_WORDS.get(int(years), years)), tag="cap_blocked")
            else:
                if counter_worth >= number:
                    high = min(high, counter_worth)       # his counter becomes the top of the range
                counter_terms["aav"] = aav
                made = record["counters"][years] = {"worth": counter_worth, "aav": aav, "terms": counter_terms,
                                                    "until": _counter_until(record, max(today, stands_from or today)),
                                                    "date": today}
                record["counter_years"] = int(years)
                helped = bool(facts and (terms["promises"].get("minutes") is not None or terms["promises"].get("no_trade"))
                              and promise_worth(facts, terms["promises"]) > 0.01)
                kind = "counter_promise" if helped else "counter"
                entry.update(text=_line(record, kind, contract=contract_words(aav, int(years))), offer=public_offer(counter_terms, aav))
        record["ranges"][years] = [low, max(high, number)]
        if not done and mood_word(hidden["patience"]) == "Short" and not was_warned:
            entry["text"] = f"{entry.get('text', '')} {_line(record, 'short')}".strip()
    change = _mood_change(record, before)
    if change:
        entry["moodChange"] = change
    if entry.get("text"):
        _say(record, today, entry)
    if done:
        _end(save, record, "over" if int(record.get("lowballs") or 0) or int(record.get("holds") or 0) >= 1 else "hold", today, facts=facts)
        if change and record["thread"]:
            record["thread"][-1]["moodChange"] = change
    return made


def _end(save: dict[str, Any] | None, record: dict[str, Any], kind: str, today: str, *, facts: dict[str, Any] | None = None) -> None:
    """On hold or over (morale and agency changes are applied by ``apply_pending_effects`` when no save is at hand)."""
    hidden = record["hidden"]
    if record.get("kind") == "re_signing":
        close_to_market(record, today, why="talks")      # June: talks that end without a deal send him to the market
        return
    if record.get("kind") == "free_agent":
        kind = "over"                                    # the market: talks with you are over for the summer
    if kind == "hold" and int(record.get("holds") or 0) >= 1:
        kind = "over"                                    # on hold twice: talks are over
    record.update(pending=None, call_wait=None, counters={}, counter_years=None)
    if kind == "hold":
        until = _plus(today, HOLD_DAYS)
        if record.get("deadline") and until > str(record["deadline"]):
            until = str(record["deadline"])
        record.update(status="on-hold", hold={"until": until, "reason": "patience"}, holds=int(record.get("holds") or 0) + 1, ending="hold")
        for years in list(hidden["numbers"]):
            hidden["numbers"][years] *= 1.0 + HOLD_RAISE
            low, high = record["ranges"][years]
            record["ranges"][years] = [low * (1.0 + HOLD_RAISE), high * (1.0 + HOLD_RAISE)]
        _say(record, today, {"kind": "agent", "text": _line(record, "hold", month=MONTH_NAMES[_day(until).month - 1]), "tag": "on_hold"})
        effects = [("morale", {"contract_satisfaction": HOLD_CONTRACT})]
    else:
        record.update(status="over", ending="over", hold=None,
                      over={"date": today, "top": {y: r[1] for y, r in record["ranges"].items()}, "ask": record.get("ask_m"),
                            "mpg": (facts or {}).get("played_mpg"), "minutes": (facts or {}).get("season_minutes"),
                            "games": (facts or {}).get("season_games"), "rounds_won": None})
        _say(record, today, {"kind": "agent", "text": _line(record, "over"), "tag": "over"})
        effects = [("morale", {"contract_satisfaction": OVER_CONTRACT}), ("agency", -1)]
    record.setdefault("effects", []).extend([{"type": t, "value": v, "date": today} for t, v in effects])
    if save is not None:
        apply_pending_effects(save, record)


def close_to_market(record: dict[str, Any], today: str, *, why: str) -> None:
    """June talks without a deal: he tests the market (no morale change by itself). His June lowballs stay on the
    record and cost him patience for you when market talks open (JUNE_LOWBALL_CARRY)."""
    if record.get("status") == "signed":
        return
    record.update(status="over", ending="tests_market", pending=None, counters={}, counter_years=None,
                  call_wait=None, hold=None, closed_by=why,
                  carry_lowballs=int(record.get("lowballs") or 0))
    _say(record, today, {"kind": "agent", "text": _line(record, "tests_market"), "tag": "tests_market"})


def window_closed(save: dict[str, Any], team_id: str, today: str) -> None:
    """The June re-signing window has closed (the market opens): the team's June talks without a deal close as "he
    tests the market". A no-op without talks."""
    stored = save.get(BOOK_KEY)
    if not stored:
        return
    for record in (stored.get("talks") or {}).values():
        if record.get("kind") == "re_signing" and record.get("team_id") == team_id and \
                record.get("status") in {"open", "waiting", "on-hold", "before"}:
            close_to_market(record, today or str(record.get("last_update") or ""), why="window")


def june_carry(save: dict[str, Any], team_id: str, player_id: str) -> float:
    """Patience a free agent starts market talks with you without, for lowballs in June talks this summer."""
    record = ((save.get(BOOK_KEY) or {}).get("talks") or {}).get(talks_key(team_id, player_id)) or {}
    if record.get("kind") != "re_signing" or record.get("ending") != "tests_market":
        return 0.0
    return min(JUNE_LOWBALL_CARRY_MAX, JUNE_LOWBALL_CARRY * int(record.get("carry_lowballs") or 0))


def apply_pending_effects(save: dict[str, Any], record: dict[str, Any]) -> None:
    """Morale and agency changes a move queued on the record (moves can run before the save's morale is at hand)."""
    effects = record.pop("effects", None) or []
    for effect in effects:
        if effect["type"] == "morale":
            _bump_morale(save, record["player_id"], **effect["value"])
        elif effect["type"] == "agency":
            _move_relationship(save, record["team_id"], record["agency"], int(effect["value"]), effect["date"], record.get("ending") or "talks")
        elif effect["type"] == "team_morale":
            from .save import apply_team_morale_delta
            apply_team_morale_delta(save, record["team_id"], float(effect["value"]))
        elif effect["type"] == "fuse":
            fuse = book(save)["fuse"]
            fuse[record["player_id"]] = float(effect["value"]) if effect.get("set") else round(float(fuse.get(record["player_id"]) or 0.0) + float(effect["value"]), 2)
    if record.get("ending") == "over" and record.get("over") and record["over"].get("rounds_won") is None:
        record["over"]["rounds_won"] = playoff_rounds_won(save, record["team_id"])


def complete_signing(save: dict[str, Any], team_id: str, player_id: str, sign: dict[str, Any], today: str) -> dict[str, Any]:
    """After the extension is in the save: mark the talks signed, apply the ending's morale and agency changes, and
    write the promises. Returns the record."""
    record = book(save)["talks"][talks_key(team_id, player_id)]
    terms = sign["terms"]
    kind = sign.get("kind") or "grudging"
    record.update(status="signed", ending=kind, pending=None, call_wait=None, hold=None, counters={}, counter_years=None)
    free_agent = record.get("kind") in FREE_AGENT_KINDS
    happy_line, grudging_line = ("fa_signed_happy", "fa_signed_grudging") if free_agent else ("sign_happy", "sign_grudging")
    text = _line(record, "over_heard") if sign.get("heard") else _line(record, happy_line if kind == "happy" else grudging_line)
    _say(record, today, {"kind": "agent", "text": text, "offer": public_offer(terms), "tag": "signed"})
    contract = (save.get("contract_overrides") or {}).get(player_id) or {}
    start = str((save.get("contract_overrides") or {}).get(player_id, {}).get("start_season") or "")
    rows = [{"season": f"{str(r.get('season'))[2:4]}-{str(r.get('season'))[-2:]}", "salary": round(float(r.get("salary") or 0.0) / 1e6, 1)}
            for r in contract.get("seasons") or [] if str(r.get("season") or "") >= start and float(r.get("salary") or 0.0) > 0][-int(terms["years"]):]
    promise_words = []
    minutes = terms["promises"].get("minutes")
    if minutes is not None:
        promise_words.append(f"{minutes} minutes a game")
    if terms["promises"].get("no_trade"):
        promise_words.append("No-trade this season")
    record["signed"] = {"terms": terms, "date": today, "rows": rows, "promises": promise_words}
    if kind == "happy":
        effects = [("morale", {"contract_satisfaction": HAPPY_CONTRACT, "overall": HAPPY_OVERALL}), ("agency", 1)]
        if record.get("top_five"):
            effects.append(("team_morale", HAPPY_TEAM))
        record.setdefault("effects", []).append({"type": "fuse", "value": 0.0, "set": True, "date": today})
        morale = {"player": round(HAPPY_CONTRACT / 15.0, 2), "locker": round(HAPPY_TEAM / 4.0, 2) if record.get("top_five") else 0.0}
    else:
        effects = [("morale", {"contract_satisfaction": GRUDGING_CONTRACT}), ("fuse", GRUDGING_FUSE)]
        morale = {"player": round(GRUDGING_CONTRACT / 15.0, 2), "locker": 0.0}
    record.setdefault("effects", []).extend([{"type": t, "value": v, "date": today} for t, v in effects])
    # OFFER-PROTO-1215: "× 3" is the first season times the length; a deal whose pay rises or falls says so.
    shape = {"rising": ", rising", "declining": ", declining"}.get(str(terms.get("salary_path") or ""), "") if int(terms["years"]) > 1 else ""
    line = contract_words(terms["aav"], terms["years"]) + shape + (f" · {minutes} minutes promised" if minutes is not None else "")
    headline_word = {"re_signing": "RE-SIGNED", "free_agent": "SIGNED"}.get(record.get("kind"), "EXTENSION SIGNED")
    record["outcome"] = {"kind": kind, "headline": headline_word, "line": line,
                         "quote": "This is where I want to be." if kind == "happy" else "He signs. He thinks he left money on the table.",
                         "morale": morale, "fuse": kind != "happy"}
    apply_pending_effects(save, record)
    _write_promises(save, record, terms, today)
    return record


def _write_promises(save: dict[str, Any], record: dict[str, Any], terms: dict[str, Any], today: str) -> None:
    promises = book(save)["promises"]
    until = season_end_date(today)
    base = {"player_id": record["player_id"], "player_name": record.get("player_name"), "team_id": record["team_id"],
            "agency": record.get("agency"), "made": today, "until": until, "status": "live"}
    if terms["promises"].get("no_trade"):
        promises.append({**base, "id": f"no_trade|{record['key']}|{today}", "kind": "no_trade"})
    minutes = terms["promises"].get("minutes")
    if minutes is not None:
        stats = (save.get("player_season_stats") or {}).get(record["player_id"]) or {}
        promises.append({**base, "id": f"minutes|{record['key']}|{today}", "kind": "minutes", "minutes": int(minutes),
                         "month": today[:7], "snap": {"minutes": float(stats.get("minutes") or 0.0), "games": int(stats.get("games") or 0)},
                         "hurt_days": 0, "misses": 0, "checks": []})


# ---------------------------------------------------------------------------------------------- the daily update
def daily_update(canonical: dict[str, Any] | None, save: dict[str, Any], day: str,
                 apply_agreement: Callable[[dict[str, Any], dict[str, Any], str], dict[str, Any]] | None = None) -> None:
    """One calendar day for the user's talks and promises: answers that come due, counters that lapse, league events,
    on-hold reopening, waiting for his call, his deadline, and the monthly minutes check. A no-op when nothing is
    live. Reads only the save (and team and player names from ``canonical``)."""
    stored = save.get(BOOK_KEY)
    if not stored:
        return
    day = str(day)[:10]
    talks = stored.get("talks") or {}
    live = [r for r in talks.values() if _live(r)]
    promises = [p for p in stored.get("promises") or [] if p.get("status") == "live"]
    if not live and not promises:
        return
    context: dict[str, Any] = {}                     # the free-agent market's league view, built once if needed
    for record in live:
        if str(record.get("last_update") or "") >= day:
            continue
        if record.get("kind") == "free_agent":
            from .contract_talks_fa import market_day
            market_day(canonical, save, record, day, context)
            record["last_update"] = day
        else:
            _record_days(canonical, save, record, day, apply_agreement)
    if promises:
        _promise_day(save, promises, day)


def _live(record: dict[str, Any]) -> bool:
    """Talks the calendar still moves: open, waiting, on hold, or over after a bad ending (an injury can bring him back)."""
    return record.get("status") in {"open", "waiting", "on-hold"} or (record.get("status") == "over" and record.get("ending") == "over")


CATCH_UP_DAYS = 400                                  # a longer gap is taken in one step (as before day-by-day catch-up)


def _record_days(canonical: dict[str, Any] | None, save: dict[str, Any], record: dict[str, Any], day: str,
                 apply_agreement: Callable[[dict[str, Any], dict[str, Any], str], dict[str, Any]] | None) -> None:
    """Every day from the record's last update through ``day``, one at a time (UI notes Dec 10: an answer due Sep 4
    never came). The offseason's calendar jumps (late summer to September 1, September to opening week) skip the
    daily update; played day by day afterwards, his answer still comes on its own date, a counter lapses on its
    date and his deadline falls in order. One step when the update runs every day, as the season's days do.

    PASS6-CALL: an offer from his side that comes on one of those skipped days (his call, his answer with a counter)
    is dated on its own day but stands for its full time counted from ``day``, the jump's end, and is announced then
    (``offer_waiting``): the user never had a day inside the jump to answer it."""
    last = str(record.get("last_update") or "")
    step = _plus(last, 1) if last and last < day and (_day(day) - _day(last)).days <= CATCH_UP_DAYS else day
    while True:
        _record_day(canonical, save, record, step, apply_agreement, present=step >= day, now=day)
        record["last_update"] = step
        if step >= day or not _live(record):
            break
        step = _plus(step, 1)
    record["last_update"] = day


def behind(save: dict[str, Any], player_id: str, today: str) -> bool:
    """True when this player's extension talks have days the daily update has not played yet (a calendar jump)."""
    record = ((save.get(BOOK_KEY) or {}).get("talks") or {}).get(
        talks_key(str((save.get("meta") or {}).get("user_team_id") or ""), str(player_id)))
    return bool(record and record.get("kind") != "free_agent" and _live(record)
                and str(record.get("last_update") or "") < str(today)[:10])


def catch_up(canonical: dict[str, Any] | None, save: dict[str, Any], today: str, *, player_id: str | None = None) -> bool:
    """Bring the user's extension talks up to ``today``: the days since their last update, one at a time. For the
    calendar's jumps, which skip the daily update, and for the talks screen after one (an answer due on the way is
    there, dated on its day). Promises and free-agent market talks keep their own daily step. Returns whether any
    talks moved."""
    stored = save.get(BOOK_KEY)
    if not stored:
        return False
    today = str(today)[:10]
    moved = False
    for record in (stored.get("talks") or {}).values():
        if record.get("kind") == "free_agent" or not _live(record) or str(record.get("last_update") or "") >= today:
            continue
        if player_id is not None and record.get("player_id") != player_id:
            continue
        _record_days(canonical, save, record, today, None)
        moved = True
    return moved


def _record_day(canonical: dict[str, Any] | None, save: dict[str, Any], record: dict[str, Any], day: str,
                apply_agreement: Callable[[dict[str, Any], dict[str, Any], str], dict[str, Any]] | None,
                *, present: bool = True, now: str | None = None) -> None:
    """One day of one record. ``present`` is False for the earlier days of a catch-up: the save's health is today's,
    so injuries are only read on the last day. ``now`` is the catch-up's last day (the jump's end): an offer made on
    an earlier day stands from it and is announced on it."""
    now = max(str(now or day), day)
    deadline = str(record.get("deadline") or "")
    last = str(record.get("last_update") or day)
    if record.get("kind") == "re_signing":
        # June: answers come at once; the window's last day is his deadline, and then he tests the market.
        if deadline and day > deadline and record.get("status") in {"open", "waiting", "on-hold", "before"}:
            close_to_market(record, day, why="window")
        return
    pending = record.get("pending")
    if pending and str(pending.get("due") or "") <= day:
        if pending["answer"]["result"] == "sign":
            entry = pending.get("agreement")
            applied = apply_agreement(save, entry, day) if (apply_agreement and entry) else _apply_agreement_in_save(save, entry, day)
            if applied.get("status") == "applied":
                complete_signing(save, record["team_id"], record["player_id"], {**pending, "terms": pending["terms"]}, day)
                announce_signed(save, record, day, delivered=now)   # PASS61-MONEY: a notice (the league's line is the news)
                return
            record.update(pending=None, status="open")
            _say(record, day, {"kind": "agent", "text": "The deal could not be completed. " + str(applied.get("notes") or ""), "tag": "failed"})
            announce_failed(save, record, day, str(applied.get("notes") or ""), delivered=now)
        else:
            counter = _reveal(save, record, pending, day, facts=pending.get("facts_view"), stands_from=now)
            if counter:      # PASS6-CALL: his counter is an offer waiting for the user
                offer_waiting(save, record, day, "counter", counter=counter, delivered=now)
            else:
                announce_answer(save, record, day, delivered=now)   # PASS61-MONEY: no counter (open, on hold or over)
    if record.get("status") in {"signed"}:
        return
    if deadline and day > deadline and record.get("status") != "signed":
        talking = record.get("status") in {"open", "waiting", "on-hold"}
        record.update(status="over", ending="deadline", pending=None, counters={}, counter_years=None, call_wait=None, hold=None)
        _say(record, day, {"kind": "agent", "text": _line(record, "deadline"), "tag": "deadline"})
        if talking:      # PASS61-MONEY: talks already over end without a second word
            announce_deadline(save, record, day, delivered=now)
        return
    for years, counter in list((record.get("counters") or {}).items()):
        if str(counter.get("until") or "") < day:
            del record["counters"][years]
            if str(record.get("counter_years")) == years:
                record["counter_years"] = None
                record["lapsed"] = {"aav": counter["aav"], "years": int(years), "until": counter.get("until")}
            if record.get("status") == "open":
                _say(record, day, {"kind": "agent", "text": _line(record, "counter_lapsed", contract=contract_words(counter["aav"], int(years))), "tag": "counter_lapsed"})
                announce_lapsed(save, record, day, counter, delivered=now)   # PASS61-MONEY
    if record.get("status") in {"open", "waiting"}:
        _league_events(canonical, save, record, last, day, present=present)
    hold = record.get("hold") or {}
    if record.get("status") == "on-hold" and hold.get("reason") != "stepped_away" and str(hold.get("until") or "") <= day:
        _reopen(record, day, line=True)
        announce_reopened(save, record, day, delivered=now)   # PASS61-MONEY
    wait = record.get("call_wait")
    if record.get("status") == "open" and wait:
        weeks = (_day(day) - _day(wait["since"])).days // 7
        while int(wait.get("weeks") or 0) < weeks:
            wait["weeks"] = int(wait.get("weeks") or 0) + 1
            cost = SILENCE_COST * (1.5 if float(record.get("loyalty_role") or 0.0) >= 60 else 1.0)
            _bump_morale(save, record["player_id"], contract_satisfaction=-cost)
        if wait.get("calls_on") and str(wait["calls_on"]) <= day:
            offer_waiting(save, record, day, "his_call", counter=_his_call(record, day, stands_from=now), delivered=now)
    if present and record.get("status") == "over" and record.get("ending") == "over":
        health = next((h for h in save.get("health_states", []) if h.get("player_id") == record["player_id"]), None)
        injury = (health or {}).get("current_injury_id")
        days = float((health or {}).get("days_left") or (health or {}).get("expected_days_remaining") or 0.0)
        if injury and injury != record.get("seen_injury") and days >= 30:
            record["seen_injury"] = injury
            record["called_back"] = day                  # his market collapsed: he calls you
            _reopen(record, day, line=False, from_over=True)
            _say(record, day, {"kind": "agent", "text": _line(record, "reopen"), "tag": "he_called"})
            offer_waiting(save, record, day, "he_called", delivered=now)


def _his_call(record: dict[str, Any], day: str, *, stands_from: str | None = None) -> dict[str, Any]:
    """Waiting for his call: his leverage is weak, he calls first, and opens lower than the top of his range. Returns
    the counter he calls with (``stands_from``: as in ``_reveal``)."""
    record["call_wait"] = None
    years = str(record["preferred_years"]) if str(record["preferred_years"]) in record["ranges"] else sorted(record["ranges"])[0]
    number = float(record["hidden"]["numbers"][years])
    low, high = record["ranges"][years]
    worth = number + 0.35 * (high - number)
    terms = {"aav": round_up(worth), "years": int(years), "salary_path": "rising" if record.get("kind") in FREE_AGENT_KINDS
             or record.get("reference") == "rising" else "flat",
             "option": "none", "guaranteed": True, "promises": {"minutes": None, "no_trade": False}}
    counter = record["counters"][years] = {"worth": worth, "aav": terms["aav"], "terms": terms, "date": day,
                                           "until": _counter_until(record, max(day, stands_from or day))}
    record["counter_years"] = int(years)
    record["ranges"][years] = [low, max(number, worth)]
    _say(record, day, {"kind": "agent", "text": _line(record, "call", contract=contract_words(terms["aav"], int(years))),
                       "offer": public_offer(terms), "tag": "his_call"})
    return counter


def _move_number(record: dict[str, Any], lev_delta: float) -> None:
    """A league event moved his leverage: his number and the range move together (the range always holds it)."""
    hidden = record["hidden"]
    old = float(record.get("leverage") or 0.5)
    new = _clamp(old + lev_delta, 0.05, 0.95)
    if new == old:
        return
    record["leverage"] = round(new, 3)
    factor = (1.0 + leverage_pct(new)) / (1.0 + float(hidden.get("lev_pct") or 0.0))
    hidden["lev_pct"] = leverage_pct(new)
    for years in list(hidden["numbers"]):
        number = max(float(hidden["numbers"][years]) * factor, MINIMUM_AAV)
        moved = number / float(hidden["numbers"][years])
        hidden["numbers"][years] = number
        low, high = record["ranges"][years]
        record["ranges"][years] = [min(low * moved, number), max(high * moved, number)]


def _league_events(canonical: dict[str, Any] | None, save: dict[str, Any], record: dict[str, Any], last: str, day: str,
                   *, present: bool = True) -> None:
    teams = {str(t.get("id")): t for t in (canonical or {}).get("teams", [])}
    asked = trade_interest_teams(save, teams, record["team_id"], record["player_id"], after=last, through=day)
    for abbrev in sorted(asked):
        if abbrev in record.get("interested", []):
            continue
        record.setdefault("interested", []).append(abbrev)
        _say(record, day, {"kind": "wire", "text": f"{abbrev} has asked about him", "team": abbrev, "tag": "trade_interest"})
        _move_number(record, 0.05)
    health = next((h for h in save.get("health_states", []) if h.get("player_id") == record["player_id"]), None) if present else None
    injury = (health or {}).get("current_injury_id")
    if injury and injury != record.get("seen_injury"):
        record["seen_injury"] = injury
        days = int(float((health or {}).get("days_left") or (health or {}).get("expected_days_remaining") or 0.0))
        text = f"He is out injured, about {days} days" if days else "He is out injured"
        _say(record, day, {"kind": "wire", "text": text, "team": record.get("team_abbrev"), "tag": "injury"})
        _move_number(record, -0.15 if days > 30 else -0.10)
    ask = float(record.get("ask_m") or 0.0)
    players = None
    for event in reversed(save.get("league_events") or []):
        when = str(event.get("date") or "")
        if when <= last:
            break
        if when > day or event.get("kind") not in COMPARABLE_KINDS:
            continue
        details = event.get("details") or {}
        aav = float(details.get("aav_millions") or 0.0)
        other = str(details.get("player_id") or "")
        if not ask or other == record["player_id"] or not COMPARABLE_BAND[0] * ask <= aav <= COMPARABLE_BAND[1] * ask:
            continue
        if players is None:   # a comparable signer may have left the league since
            players = {str(p.get("id")): p for p in (*((canonical or {}).get("retired_players") or []),
                                                     *(canonical or {}).get("players", []))}
        name = (players.get(other) or {}).get("name") or details.get("player_name") or "A comparable player"
        team = str((teams.get(str(details.get("team_id") or (event.get("team_ids") or [""])[0])) or {}).get("abbrev") or "")
        years = int(details.get("years") or 0) or 1
        _say(record, day, {"kind": "wire", "text": f"{name} signed for {contract_words(aav, years)}", "team": team, "tag": "comparable"})
        number = float(record["hidden"]["numbers"].get(str(record["preferred_years"])) or ask)
        _move_number(record, 0.03 if aav > number else -0.03)
        break                                         # one comparable a day is enough news
    wait = record.get("call_wait")
    if wait and not wait.get("calls_on") and float(record.get("leverage") or 0.5) < CALL_WEAK_LEVERAGE:
        calls_on = _plus(day, 2 + int(_unit(record["key"], record["season"], record["attempt"], "call", day) * 5))
        if not record.get("deadline") or calls_on < str(record["deadline"]):
            wait["calls_on"] = calls_on


def _apply_agreement_in_save(save: dict[str, Any], entry: dict[str, Any] | None, day: str) -> dict[str, Any]:
    if not entry:
        return {"status": "not_applied", "notes": "No agreement was prepared."}
    from .contract_ai import apply_contract_to_save_state
    save.setdefault("pending_contract_negotiations", []).append(entry)
    return apply_contract_to_save_state(save, str(entry["negotiation"]["id"]), date=day)


def _news(save: dict[str, Any], headline: str, day: str) -> None:
    from .save import add_news
    add_news(save, "contract_talks", headline, date_value=day)


# ---------------------------------------------------------------------------------------------- an offer is waiting
# PASS6-CALL (Washington, Sep 2034: Kasparas Jakucionis called on Sep 7 with $29.3M x 2, open through Sep 14, and the
# offer lapsed on Sep 15 with no news, no notice and no stop). Whenever his side makes the user an offer the user did
# not just ask for (his call, his answer to an offer when it comes on a later day, a free agent calling back, talks a
# player reopens himself), it is announced: a news line with who, the terms and the last day it stands, an alert kept
# in the talks book, and the sim watch's notice (sim_watch.watch_talk_offer), which stops a sim someone is watching at
# the end of that day.
ALERTS_KEPT = 30
WAITING_KINDS = ("his_call", "counter", "he_called", "dried_up")


def offer_waiting(save: dict[str, Any], record: dict[str, Any], arrived: str, what: str, *,
                  counter: dict[str, Any] | None = None, delivered: str | None = None) -> dict[str, Any]:
    """Announce an offer (or a reopening) from his side that is waiting for the user. ``arrived`` is the day it came
    (its day in the thread); ``delivered`` the day the user can first see it (a calendar jump's end), which the news
    line carries. ``what``: his_call | counter | he_called | dried_up. Returns the alert."""
    arrived = str(arrived)[:10]
    delivered = max(str(delivered or arrived)[:10], arrived)
    name = str(record.get("player_name") or "He")
    when = f" on {day_label(arrived)}" if arrived != delivered else ""
    offer, until = None, None
    if counter:
        terms = counter["terms"]
        offer = public_offer(terms, counter["aav"])
        until = str(counter.get("until") or delivered)
        stands = "good today only" if until <= delivered else f"open through {day_label(until)}"
        deal = contract_words(counter["aav"], int(terms["years"]))
        text = (f"{name}'s agent answered your offer{when}: he would sign at {deal}, {stands}." if what == "counter"
                else f"{name}'s agent called{when}: {deal}, {stands}.")
    elif what == "dried_up":
        text = f"{name}'s agent called{when}: nobody else is bidding, and he would like to talk again."
    else:
        text = f"{name}'s agent called{when}: he is ready to talk again."
    alert = {"id": f"{record.get('key')}|{what}|{arrived}|{len(record.get('thread') or [])}",
             "player_id": record.get("player_id"), "name": name, "team_id": record.get("team_id"),
             "talks": record.get("kind") or "extension", "what": what, "date": arrived, "delivered": delivered,
             "offer": offer, "until": until, "untilLabel": day_label(until) if until else None, "text": text}
    alerts = book(save).setdefault("alerts", [])
    alerts.append(alert)
    del alerts[:-ALERTS_KEPT]
    # His terms are the GM's to know: a news line only, no league event (review, Dec 15; multiplayer leagues share
    # their events).
    from .utils import stable_id
    news = save.setdefault("news_items", [])
    item = {"id": stable_id("news", "contract_talks", delivered, text), "date": delivered, "kind": "contract_talks",
            "headline": text, "status": "unread", "team_ids": [record.get("team_id")] if record.get("team_id") else []}
    if all(row.get("id") != item["id"] for row in news):
        news.append(item)
    from .sim_watch import watch_talk_offer
    watch_talk_offer(save, alert)
    return alert


def alert_ids(save: dict[str, Any]) -> set[str]:
    """The alerts already in the book (to tell which ones a step added: ``new_alerts``)."""
    return {str(a.get("id")) for a in ((save.get(BOOK_KEY) or {}).get("alerts") or [])}


def new_alerts(save: dict[str, Any], before: set[str]) -> list[dict[str, Any]]:
    return [dict(a) for a in ((save.get(BOOK_KEY) or {}).get("alerts") or []) if str(a.get("id")) not in before]


def next_offer_date(save: dict[str, Any], after: str, before: str) -> str | None:
    """The first day after ``after`` and before ``before`` on which the user's extension talks are due to bring him
    an offer already known to be coming, or an answer he must act on: his scheduled call, or his answer (a counter or a
    no) to an offer he is thinking over. None when nothing is scheduled. (A call a league event brings on only appears
    as those days are played.)"""
    stored = save.get(BOOK_KEY) or {}
    days = []
    for record in (stored.get("talks") or {}).values():
        if record.get("kind") in FREE_AGENT_KINDS or not _live(record):
            continue
        calls_on = str((record.get("call_wait") or {}).get("calls_on") or "")
        if record.get("status") == "open" and calls_on:
            days.append(calls_on)
        pending = record.get("pending") or {}
        # PASS61-MONEY: his answer to an offer stops there too unless it is a yes (a signing only tells).
        if record.get("status") == "waiting" and pending.get("due") and (pending.get("answer") or {}).get("result") != "sign":
            days.append(str(pending["due"])[:10])
    days = [d for d in days if str(after)[:10] < d < str(before)[:10]]
    return min(days) if days else None


# ---------------------------------------------------------------------------------------------- a result while days pass
# PASS61-MONEY (user, Dec 15: "Delayed signings currently generate news without reliable direct notification. Fix this
# for all relevant contract outcomes, with one clear notification per result and appropriate simulation stops for
# actionable events."). Each result the days bring in the user's talks is announced once: one news line (for a
# signing, the league's own line about the deal), an alert kept with the offers above (``result``) and the sim watch's
# notice (sim_watch.watch_talk_result). ``stops``: a result the user can act on while it matters (his answer without
# a counter while talks are open, an agreed deal that could not be completed, a free agent's bid withdrawn, a two-way
# player at his game limit) also stops a watched sim at the end of that day, as his call does. The rest only tell: a
# signing, a lapse, a deadline, a hold that ends, the market closing, a minutes promise missed or broken, an offer
# sheet settled, a qualifying offer taken. Inside a calendar jump a result keeps its own day and is announced at the
# jump's end (``delivered``). Nothing private: his terms only when they are a deal or his own offer.
RESULT_STOPS = frozenset({"failed", "answered", "bid_blocked", "two_way_limit"})
RESULT_BUTTONS = {"signed": "See the deal", "promise_missed": "See him", "promise_broken": "See him", "sheet_won": "See him",
                  "sheet_matched": "See him", "sheet_lapsed": "See him", "qo_signed": "See him", "two_way_limit": "See him"}


def contract_result(save: dict[str, Any], who: dict[str, Any], arrived: str, what: str, text: str, *, title: str = "",
                    line: str = "", delivered: str | None = None, offer: dict[str, Any] | None = None,
                    news: bool = True) -> dict[str, Any]:
    """Announce a result in the user's talks. ``who``: the talks record (or a promise, ``kind`` "promise"); ``text``
    the news line (also the alert's sentence); ``title`` and ``line`` the notice's heading and short line; ``offer``
    the public terms it is about. ``news`` False when another line already says it. Returns the alert."""
    arrived = str(arrived)[:10]
    delivered = max(str(delivered or arrived)[:10], arrived)
    name = str(who.get("player_name") or "He")
    key = who.get("key") or talks_key(str(who.get("team_id") or ""), str(who.get("player_id") or ""))
    alert = {"id": f"{key}|{what}|{arrived}|{len(who.get('thread') or [])}", "player_id": who.get("player_id"),
             "name": name, "team_id": who.get("team_id"), "talks": who.get("kind") or "extension", "what": what,
             "result": True, "stops": what in RESULT_STOPS, "date": arrived, "delivered": delivered, "offer": offer,
             "until": None, "untilLabel": None, "title": title or name, "line": line, "text": text,
             "button": RESULT_BUTTONS.get(what, "Open talks")}
    alerts = book(save).setdefault("alerts", [])
    alerts.append(alert)
    del alerts[:-ALERTS_KEPT]
    if news:
        from .utils import stable_id
        items = save.setdefault("news_items", [])
        item = {"id": stable_id("news", "contract_talks", delivered, text), "date": delivered, "kind": "contract_talks",
                "headline": text, "status": "unread", "team_ids": [who.get("team_id")] if who.get("team_id") else []}
        if all(row.get("id") != item["id"] for row in items):
            items.append(item)
    from .sim_watch import watch_talk_result
    watch_talk_result(save, alert)
    return alert


def _came(arrived: str, delivered: str | None) -> str:
    """" on Sep 7" for a result announced after the day it came (a calendar jump), else ""."""
    return f" on {day_label(arrived)}" if delivered and str(delivered)[:10] > str(arrived)[:10] else ""


def _agent_words(record: dict[str, Any]) -> str:
    entry = next((e for e in reversed(record.get("thread") or []) if e.get("kind") == "agent"), None)
    return str((entry or {}).get("text") or "")


def announce_signed(save: dict[str, Any], record: dict[str, Any], day: str, *, delivered: str | None = None) -> dict[str, Any]:
    """He agreed on a later day and the contract is in the save. The league's news line about the deal stands as the
    news; this adds the notice."""
    name = str(record.get("player_name") or "He")
    terms = ((record.get("signed") or {}).get("terms")) or {}
    deal = str((record.get("outcome") or {}).get("line") or "")
    word = {"re_signing": "re-signed", "free_agent": "signed"}.get(str(record.get("kind")), "agreed to an extension")
    return contract_result(save, record, day, "signed", f"{name} {word}{_came(day, delivered)}: {deal}.",
                           title=f"{name} signed", line="extension" if record.get("kind") == "extension" else "",
                           delivered=delivered, offer=public_offer(terms) if terms else None, news=False)


def announce_failed(save: dict[str, Any], record: dict[str, Any], day: str, notes: str, *,
                    delivered: str | None = None) -> dict[str, Any]:
    name = str(record.get("player_name") or "He")
    why = f": {notes.strip().rstrip('.')}" if notes.strip() else ""
    return contract_result(save, record, day, "failed",
                           f"{name} agreed to your offer{_came(day, delivered)}, but the deal could not be completed{why}.",
                           title=f"{name}'s deal fell through", line=f"It could not be completed{why}. Talks are open.",
                           delivered=delivered)


def announce_answer(save: dict[str, Any], record: dict[str, Any], day: str, *, delivered: str | None = None) -> dict[str, Any]:
    """His answer came without a counter: talks stay open (a stop: it is the user's move), or he put them on hold or
    ended them (the answer used up his patience)."""
    name = str(record.get("player_name") or "He")
    came = _came(day, delivered)
    words = _agent_words(record)
    if record.get("status") == "on-hold":
        until = str((record.get("hold") or {}).get("until") or "")
        return contract_result(save, record, day, "talks_paused",
                               f"{name}'s agent answered your offer{came}: talks are on hold until {day_label(until)}.",
                               title=f"{name}'s talks are on hold", line=words, delivered=delivered)
    if record.get("status") == "over":
        return contract_result(save, record, day, "talks_over", f"{name}'s agent answered your offer{came}: talks are over.",
                               title=f"{name}'s talks are over", line=words, delivered=delivered)
    return contract_result(save, record, day, "answered",
                           f"{name}'s agent answered your offer{came} without a counter. Talks are still open.",
                           title=f"{name}'s agent answered", line=words or "No counter. Talks are still open.",
                           delivered=delivered)


def announce_lapsed(save: dict[str, Any], record: dict[str, Any], day: str, counter: dict[str, Any], *,
                    delivered: str | None = None) -> dict[str, Any]:
    name = str(record.get("player_name") or "He")
    terms = counter.get("terms") or {}
    years = int(terms.get("years") or record.get("counter_years") or 1)
    until = str(counter.get("until") or "")
    return contract_result(save, record, day, "counter_lapsed",
                           f"{name}'s offer of {contract_words(counter['aav'], years)} lapsed{_came(day, delivered)}: "
                           f"it was open through {day_label(until)}.",
                           title=f"{name}'s offer lapsed", line=f"open through {day_label(until)}",
                           delivered=delivered, offer=public_offer(terms, counter["aav"]) if terms else None)


def announce_deadline(save: dict[str, Any], record: dict[str, Any], day: str, *, delivered: str | None = None) -> dict[str, Any]:
    name = str(record.get("player_name") or "He")
    return contract_result(save, record, day, "deadline",
                           f"{name}'s extension talks ended{_came(day, delivered)}: his extension window closed without a deal.",
                           title=f"{name}'s talks ended", line="His extension window closed without a deal.",
                           delivered=delivered)


def announce_reopened(save: dict[str, Any], record: dict[str, Any], day: str, *, delivered: str | None = None) -> dict[str, Any]:
    name = str(record.get("player_name") or "He")
    return contract_result(save, record, day, "talks_open",
                           f"{name} is ready to talk again{_came(day, delivered)}: the break in his talks is over.",
                           title=f"{name} will talk again", line="The break is over. Talks are open.", delivered=delivered)


# ---------------------------------------------------------------------------------------------- promises
def no_trade_view(save: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """{player_id: {"name", "until", "team_id"}} for live no-trade promises (read by trade legality)."""
    stored = save.get(BOOK_KEY) or {}
    today = str((save.get("state") or {}).get("current_date") or "")
    out = {}
    for promise in stored.get("promises") or []:
        if promise.get("kind") == "no_trade" and promise.get("status") == "live" and (not today or today <= str(promise.get("until"))):
            out[str(promise["player_id"])] = {"name": promise.get("player_name"), "until": promise.get("until"), "team_id": promise.get("team_id")}
    return out


def _promised_moves(promised: dict[str, Any], proposal: Any) -> list[str]:
    """Ids of promised players this proposal moves off the team that made the promise."""
    if not promised:
        return []
    try:
        from .transactions import trade_team_flows
        flows = trade_team_flows(proposal.get("proposal") or proposal if isinstance(proposal, dict) else proposal)
    except Exception:
        return []
    moved = []
    for team_id, outgoing, _ in flows:
        for asset in outgoing:
            pid = str(asset.get("id") or "")
            if asset.get("kind") == "player" and pid in promised and str(promised[pid].get("team_id")) == str(team_id):
                moved.append(pid)
    return list(dict.fromkeys(moved))


def promise_warning_text(name: str) -> str:
    return f"You promised {name} you would not trade him this season. Trading him breaks that promise."


def promise_warnings(save: dict[str, Any], proposal: Any) -> list[dict[str, Any]]:
    """For a trade proposal: each player it moves whom the user promised not to trade, with one plain sentence.
    The trade stays legal; the user decides (CONTRACT-TALKS). Empty, and free, when no promise is live."""
    promised = no_trade_view(save) if save.get(BOOK_KEY) else {}
    return [{"player_id": pid, "name": promised[pid].get("name"), "until": promised[pid].get("until"),
             "text": promise_warning_text(promised[pid].get("name") or "him")}
            for pid in _promised_moves(promised, proposal)]


def contract_promises_view(save: dict[str, Any], team_id: str) -> dict[str, dict[str, Any]]:
    """{player_id: {"no_trade_until", "minutes"}} for the team's live promises (for a mark beside his name)."""
    today = str((save.get("state") or {}).get("current_date") or "")
    out: dict[str, dict[str, Any]] = {}
    for promise in (save.get(BOOK_KEY) or {}).get("promises") or []:
        if promise.get("status") != "live" or str(promise.get("team_id")) != str(team_id):
            continue
        if today and today > str(promise.get("until") or ""):
            continue
        row = out.setdefault(str(promise["player_id"]), {"no_trade_until": None, "minutes": None})
        if promise.get("kind") == "no_trade":
            row["no_trade_until"] = promise.get("until")
        elif promise.get("kind") == "minutes":
            row["minutes"] = promise.get("minutes")
    # PLAYERS-AS-PEOPLE: promises made in a conversation with an unhappy player (starting spot, talks by a date, ...).
    from .player_talks import promise_lines_for_marks
    for player_id, lines in promise_lines_for_marks(save, team_id).items():
        out.setdefault(player_id, {"no_trade_until": None, "minutes": None})["lines"] = lines
    return out


def _team_roster_ids(save: dict[str, Any], canonical: dict[str, Any] | None, team_id: str) -> list[str]:
    """Players on the team in the save after a trade: the starting rosters with the save's moves applied."""
    overrides = save.get("roster_overrides") or {}
    gone = set(save.get("free_agent_player_ids") or []) | set(save.get("retired_player_ids") or []) | set(save.get("league_exit_player_ids") or [])
    ids = [pid for pid, owner in overrides.items() if owner == team_id]
    players = (canonical or {}).get("players") or []
    if not players:
        players = [{"id": pid, "team_id": row.get("team_id")} for pid, row in (save.get("player_season_stats") or {}).items()]
    ids += [str(p.get("id")) for p in players if str(p.get("id")) not in overrides and p.get("team_id") == team_id]
    return sorted(pid for pid in dict.fromkeys(ids) if pid not in gone)


def break_promises_for_trade(save: dict[str, Any], proposal: Any, day: str, canonical: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """A trade that moved a player the user promised not to trade has been applied: the promise is broken, once.
    The locker room's morale drops, every teammate loses team confidence, the agency's other clients on the roster
    lose contract satisfaction, and the agency cuts off talks with the team (worst level, marked broken until the
    end of the following season). Returns the broken promises. Free when no promise is live."""
    stored = save.get(BOOK_KEY)
    if not stored or not stored.get("promises"):
        return []
    live = {}
    for promise in stored["promises"]:
        if promise.get("kind") == "no_trade" and promise.get("status") == "live" and str(day)[:10] <= str(promise.get("until") or ""):
            live[str(promise["player_id"])] = promise
    view = {pid: {"name": p.get("player_name"), "until": p.get("until"), "team_id": p.get("team_id")} for pid, p in live.items()}
    moved = _promised_moves(view, proposal)
    if not moved:
        return []
    if canonical is None and save.get("version") == "league_save_v1":
        try:
            from .resource_paths import game_resource_root
            from .storage import JSON_FILENAME, load_universe_json
            canonical = load_universe_json(game_resource_root() / "data" / "canonical" / JSON_FILENAME)
        except (OSError, ValueError):
            canonical = None
    from .save import apply_team_morale_delta
    teams = {str(t.get("id")): t for t in (canonical or {}).get("teams", [])}
    broken = []
    day = str(day)[:10]
    for pid in moved:
        promise = live[pid]
        team_id = str(promise["team_id"])
        agency_id = promise.get("agency") or agency_for(pid)["id"]
        agency = next((a for a in AGENCIES if a["id"] == agency_id), AGENCIES[0])
        promise.update(status="broken", broken=day, broken_by="trade")
        for other in stored["promises"]:       # his minutes promise ends with him leaving (no further checks)
            if other is not promise and str(other.get("player_id")) == pid and other.get("status") == "live":
                other.update(status="ended", ended=day, ended_by="traded")
        apply_team_morale_delta(save, team_id, PROMISE_BREAK_TEAM_MORALE)
        for mate in _team_roster_ids(save, canonical, team_id):
            if mate == pid:
                continue
            deltas = {"team_confidence": PROMISE_BREAK_TEAMMATE_CONFIDENCE}
            if agency_for(mate)["id"] == agency_id:
                deltas["contract_satisfaction"] = PROMISE_BREAK_CLIENT_CONTRACT
            _bump_morale(save, mate, **deltas)
        rows = book(save)["agencies"].setdefault(team_id, {})
        row = rows.setdefault(agency_id, {"level": 0, "history": []})
        row["level"] = -1
        row["broken_until"] = f"{season_start_year(day) + 2}-06-30"
        row["broken_since"] = day
        row.setdefault("history", []).append({"date": day, "step": "broken", "why": f"traded {promise.get('player_name') or pid} after a no-trade promise"})
        team = teams.get(team_id) or {}
        place = team.get("city") or team.get("abbrev") or "Your team"
        from .save import add_news
        add_news(save, "contract_talks",
                 f"{place} traded {promise.get('player_name') or 'a player'} after promising not to. "
                 f"{agency['name']} has cut off talks with the team.", date_value=day)
        broken.append({"player_id": pid, "name": promise.get("player_name"), "agency": agency_id,
                       "agency_name": agency["name"], "broken_until": row["broken_until"]})
    return broken


def moves_promised_player(offer: dict[str, Any], promised: dict[str, Any]) -> bool:
    return any(_moves_player(offer.get("proposal") or offer, pid) for pid in promised)


def _promise_day(save: dict[str, Any], promises: list[dict[str, Any]], day: str) -> None:
    for promise in promises:
        if day > str(promise.get("until") or ""):
            promise["status"] = "kept"                 # a broken promise has left the live list already
            continue
        if promise.get("kind") != "minutes":
            continue
        health = next((h for h in save.get("health_states", []) if h.get("player_id") == promise["player_id"]), None)
        if health and health.get("current_injury_id"):
            promise["hurt_days"] = int(promise.get("hurt_days") or 0) + 1
        if day[:7] != str(promise.get("month") or day[:7]):
            _month_check(save, promise, day)


def _month_check(save: dict[str, Any], promise: dict[str, Any], day: str) -> None:
    """The monthly minutes check: minutes a game in the games he played last month, with a two-minute allowance.
    A month he was hurt (out more than a week) or played fewer than four games does not count."""
    stats = (save.get("player_season_stats") or {}).get(promise["player_id"]) or {}
    minutes, games = float(stats.get("minutes") or 0.0), int(stats.get("games") or 0)
    snap = promise.get("snap") or {}
    if games < int(snap.get("games") or 0) or minutes < float(snap.get("minutes") or 0.0):
        snap = {"minutes": 0.0, "games": 0}            # a new season's totals
    played = games - int(snap.get("games") or 0)
    month = str(promise.get("month"))
    month_name = MONTH_NAMES[int(month[5:7]) - 1]
    promise["snap"] = {"minutes": minutes, "games": games}
    promise["month"] = day[:7]
    hurt = int(promise.get("hurt_days") or 0)
    promise["hurt_days"] = 0
    if played < 4 or hurt > 7:
        promise.setdefault("checks", []).append({"month": month, "result": "not_counted", "games": played, "hurt_days": hurt})
        return
    mpg = (minutes - float(snap.get("minutes") or 0.0)) / played
    target = int(promise["minutes"])
    record = ((save.get(BOOK_KEY) or {}).get("talks") or {}).get(talks_key(promise["team_id"], promise["player_id"]))
    if mpg >= target - MINUTES_ALLOWANCE:
        promise["misses"] = 0
        promise.setdefault("checks", []).append({"month": month, "result": "kept", "mpg": round(mpg, 1), "games": played})
        return
    promise["misses"] = int(promise.get("misses") or 0) + 1
    if promise["misses"] >= 2:
        promise.update(status="broken", broken=day)
        promise.setdefault("checks", []).append({"month": month, "result": "broken", "mpg": round(mpg, 1), "games": played})
        _bump_morale(save, promise["player_id"], contract_satisfaction=BROKEN_CONTRACT, role_satisfaction=BROKEN_ROLE)
        _move_relationship(save, promise["team_id"], promise.get("agency") or agency_for(promise["player_id"])["id"], -1, day, "broken promise")
        fuse = book(save)["fuse"]
        fuse[promise["player_id"]] = round(float(fuse.get(promise["player_id"]) or 0.0) + BROKEN_FUSE, 2)
        text = PHRASES["promise_broken"][0].format(minutes=target)
        contract_result(save, {**promise, "kind": "promise"}, day, "promise_broken",   # PASS61-MONEY: news and a notice
                        f"{promise.get('player_name')} says the minutes promise to him is broken.", line=text)
    else:
        promise.setdefault("checks", []).append({"month": month, "result": "missed", "mpg": round(mpg, 1), "games": played})
        _bump_morale(save, promise["player_id"], role_satisfaction=MISSED_ROLE)
        text = PHRASES["promise_missed"][0].format(minutes=target, mpg=f"{mpg:.0f}", month=month_name)
        contract_result(save, {**promise, "kind": "promise"}, day, "promise_missed",   # PASS61-MONEY: news and a notice
                        f"{promise.get('player_name')}'s agent says he did not get the minutes he was promised in {month_name}.",
                        line=text)
    if record is not None:
        _say(record, day, {"kind": "agent", "text": text, "tag": "promise_broken" if promise.get("status") == "broken" else "promise_missed"})


# ---------------------------------------------------------------------------------------------- reading the talks
def playoff_rounds_won(save: dict[str, Any], team_id: str) -> int:
    series = (save.get("playoff_state") or {}).get("series") or []
    return sum(1 for s in series if s.get("winner_team_id") == team_id)


def come_back_rows(record: dict[str, Any], facts: dict[str, Any], save: dict[str, Any] | None) -> list[dict[str, Any]]:
    """What would bring him back after talks are over, each row checked against the save."""
    over = record.get("over") or {}
    rows = []
    if record.get("kind") == "free_agent":
        years = str(record.get("counter_years") or record.get("preferred_years"))
        top = float((over.get("top") or {}).get(years) or (record["ranges"].get(years) or [0, 0])[1])
        if not top and (over.get("top") or {}):
            years, top = next(iter(sorted(over["top"].items())))
            top = float(top)
        overpay = round_up(top * (1.0 + OVERPAY_REOPEN)) if top else None
        rows.append({"key": "overpay", "label": "A clear overpay",
                     "now": f"{money(overpay)} or more" if overpay else "Not today", "met": False,
                     "action": ({"label": "Make that offer", "call": "offer",
                                 "arg": {"aav": overpay, "years": int(years), "promises": [], "minutes": None}} if overpay else None)})
        rows.append({"key": "market", "label": "His market dries up",
                     "now": "No other offers and his asking price down a tenth: he would call you",
                     "met": bool(record.get("called_back")), "action": None})
        return rows
    games_then, minutes_then = int(over.get("games") or 0), float(over.get("minutes") or 0.0)
    games_now, minutes_now = int(facts.get("season_games") or 0), float(facts.get("season_minutes") or 0.0)
    mpg_then = over.get("mpg") or facts.get("coach_minutes") or 0.0
    since = games_now - games_then
    recent = (minutes_now - minutes_then) / since if since >= 5 and minutes_now >= minutes_then else None
    want = float(mpg_then) + 4.0
    rows.append({"key": "role", "label": "A bigger role",
                 "now": (f"{recent:.0f} min since talks ended, wants {want:.0f}" if recent is not None else f"{float(mpg_then):.0f} min when talks ended, wants {want:.0f}"),
                 "met": bool(recent is not None and recent >= want),
                 "action": {"label": "Minutes", "call": "goTo", "arg": "minutes"}})
    then = over.get("rounds_won")
    now = playoff_rounds_won(save, record["team_id"]) if save is not None else facts.get("rounds_won")
    met_run = then is not None and now is not None and int(now) > int(then)
    rows.append({"key": "run", "label": "A deeper playoff run", "now": "Met" if met_run else "Decided in the playoffs",
                 "met": met_run, "action": None})
    years = str(record.get("counter_years") or record.get("preferred_years"))
    top = float((over.get("top") or {}).get(years) or (record["ranges"].get(years) or [0, 0])[1])
    overpay = round_up(top * (1.0 + OVERPAY_REOPEN))
    rows.append({"key": "overpay", "label": "A clear overpay", "now": f"{money(overpay)} or more", "met": False,
                 "action": {"label": "Make that offer", "call": "offer",
                            "arg": {"aav": overpay, "years": int(years), "promises": [], "minutes": None}}})
    rows.append({"key": "market", "label": "His market collapses", "now": "He would call you", "met": bool(record.get("called_back")), "action": None})
    for row in rows:
        if row["met"] and row["key"] in {"role", "run"}:
            row["action"] = {"label": "Reopen talks", "call": "reopen", "arg": None}
    return rows


def how_it_lands_worth(record: dict[str, Any], years: int, worth: float) -> str:
    """"How it lands" from the shown range only: below, low, fair, strong."""
    low, high = public_range(record, years)
    if worth < low:
        return "below"
    if worth < low + (high - low) * 0.4:
        return "low"
    if worth < high * 0.985:
        return "fair"
    return "strong"


def public_range(record: dict[str, Any], years: int) -> tuple[float, float]:
    low, high = record["ranges"][str(years)]
    return round_down(low), round_up(high)


def _focus_years(record: dict[str, Any]) -> int:
    for value in ((record.get("last_offer") or {}).get("terms", {}).get("years"), record.get("counter_years"),
                  record.get("preferred_years") if record.get("stated_ask") else None):
        if value and str(value) in record["ranges"]:
            return int(value)
    opened = sorted(int(y) for y in record["ranges"])
    return min(opened, key=lambda y: (abs(y - 3), y)) if opened else 1


def limit_note(record: dict[str, Any], facts: dict[str, Any]) -> str | None:
    """UI note Dec 11 ("Why can't I afford his number?"): what sets the most an extension's first season may pay, in
    plain words. The first-year limit when it is what stops the largest open length, else the room under the hard cap
    in the seasons the deal covers (app_actions.extension_season_spaces). None for free agents, who pay from room or
    an exception that the offer's own quote names."""
    if (record.get("kind") or "extension") != "extension":
        return None
    flat = (facts.get("max_aav_by_path") or {}).get("flat") or {}
    tops = [float(value) for years, value in flat.items() if str(years) in (record.get("ranges") or {}) and value]
    if not tops:
        return None
    top, limit, rule = max(tops), float(facts.get("first_year_limit") or 0.0), str(facts.get("first_year_rule") or "")
    if limit > 0 and rule and top >= limit - 0.01:
        return f"The rules let an extension's first season pay at most {money(limit)}: {rule}."
    return f"Your room under the hard cap lets his first season pay at most {money(top)}."


def _max_raise(record: dict[str, Any], facts: dict[str, Any]) -> float:
    """The raise a rising deal uses in these talks (the factor table's): Bird rights 8%, other free agents 5%, an
    extension the extension raise."""
    if (record.get("kind") or "extension") in FREE_AGENT_KINDS:
        return 0.08 if facts.get("bird") else 0.05
    from .contract_ai import EXTENSION_MAX_RAISE
    return EXTENSION_MAX_RAISE


def _salaries(record: dict[str, Any], facts: dict[str, Any], aav: float, years: int, path: str) -> list[float]:
    """The salary season by season for a first-season salary on this path (PASS1-1213: exact terms on screen)."""
    from .contract_terms import schedule
    try:
        return [round(v / 1e6, 1) for v in schedule(float(aav) * 1e6, max(1, int(years)), path, _max_raise(record, facts))]
    except Exception:   # a thin test record without the contract rules
        return [round(float(aav), 1)] * max(1, int(years))


def _terms_view(record: dict[str, Any], facts: dict[str, Any], terms: dict[str, Any], aav: float | None = None) -> dict[str, Any]:
    out = public_offer(terms, aav)
    out["guaranteed"] = bool(terms.get("guaranteed", True))
    out["salaries"] = _salaries(record, facts, out["aav"], out["years"], out["salary_path"])
    return out


def _why_line(record: dict[str, Any], facts: dict[str, Any], status: str) -> str | None:
    """PASS14: the line shown while there is still a talk to have. A talk that will not happen already says why, and a
    line about the relationship goes when the relationship is back to ordinary."""
    why = record.get("why")
    if not why or status in {"over", "signed"} or record.get("waits_for_free_agency"):
        return None
    if why.get("about") == "relationship" and not (facts.get("relationship") or facts.get("relationship_broken")):
        return None
    return why["text"]


def public_talks(record: dict[str, Any], facts: dict[str, Any], today: str, save: dict[str, Any] | None = None) -> dict[str, Any]:
    """The `talks` object the screen renders (gui/contract-talks.js). The only thing the room action returns: it
    holds the shown range, the patience word and real events, never his number or his patience value."""
    status = record.get("status") or "before"
    if record.get("waits_for_free_agency") and status == "before":
        status = "over"                                  # he will not extend: nothing to open
    display = facts.get("display") or {}
    patience = float(record["hidden"]["patience"])
    mood = mood_index(patience)
    agency = dict(facts.get("agency") or agency_for(record["player_id"]))
    style_text = agency.get("style")
    by_years = []
    for years in range(1, MIN_LABEL_YEARS + 1):
        if str(years) in record["ranges"]:
            low, high = public_range(record, years)
            state = "preferred" if record.get("stated_ask") and years == int(record["preferred_years"]) else "open"
            by_years.append({"years": years, "low": low, "high": high, "state": state})
        elif str(years) in (record.get("not_today") or {}):
            by_years.append({"years": years, "low": None, "high": None, "state": "not_today",
                             "reason": record["not_today"][str(years)]})
        else:
            by_years.append({"years": years, "low": None, "high": None, "state": "no",
                             "reason": (record.get("closed") or {}).get(str(years), "Not interested")})
    focus = _focus_years(record)
    low, high = public_range(record, focus) if str(focus) in record["ranges"] else (None, None)
    counter_years = record.get("counter_years")
    counter = standing_counter(record, int(counter_years), today) if counter_years else None
    last = record.get("last_offer")
    stated = record.get("stated_ask")
    path = default_path(facts)
    lapsed = record.get("lapsed")
    priorities = [{"key": key, "label": label,
                   "value": round(float(facts["priorities"].get(key, 50.0)) / 100.0, 2) if key in record.get("learned", []) else None}
                  for key, label in PRIORITY_LABELS]
    waiting = record.get("pending") if status == "waiting" else None
    hold = record.get("hold") if status == "on-hold" else None
    headline, assistant = _headline(record, facts, counter, today)
    played = facts.get("played_mpg")
    coach = round(float(facts.get("coach_minutes") or 0.0), 1)
    talks = {
        "id": record["key"],
        "stage": f"{status}:{int(record.get('offers') or 0)}:{len(record.get('thread') or [])}",
        "status": status,
        "date": today,
        "player": {"id": record["player_id"], "name": facts.get("name") or record.get("player_name"), "headshot": facts.get("headshot") or "",
                   "age": facts.get("age"), "salary": round(float(facts.get("salary_now") or 0.0), 1),
                   "years": int(facts.get("years_left") or 0), "team": facts.get("team_abbrev") or record.get("team_abbrev")},
        "agency": {"id": agency["id"], "name": agency["name"], "style": style_text, "mono": agency["mono"], "accent": agency["accent"]},
        "relationship": "Broken" if facts.get("relationship_broken") else RELATIONSHIP_WORDS.get(int(facts.get("relationship") or 0), "New"),
        "also": [a for a in display.get("also") or [] if a],
        "range": {"low": low, "high": high, "years": focus},
        # His ask, range and "What he'd sign for" are first-season salaries of a deal on ``defaultPath`` with no option,
        # guaranteed (his worth scale): the screen converts them to the terms being drafted (PASS1-1213).
        "ask": ({"aav": round_up(float(stated["worth"])), "years": int(stated["years"]), "salary_path": path, "option": "none",
                 "promises": [], "salaries": _salaries(record, facts, round_up(float(stated["worth"])), int(stated["years"]), path)}
                if stated else None),
        # A free agent's market ask, the one the free-agent table shows (pass 4, phase 3): "His ask" before he states
        # what he wants from you. Extensions have no public ask; asking him is how you learn it.
        "marketAsk": ({"aav": round(float(facts["ask"]), 1), "years": int(facts.get("preferred_years") or 1)}
                      if record.get("kind") in FREE_AGENT_KINDS and float(facts.get("ask") or 0.0) > 0 else None),
        "counter": ({**_terms_view(record, facts, counter["terms"], counter["aav"]), "until": day_label(counter["until"]),
                     "untilDate": counter["until"], "since": day_label(counter.get("date")), "sinceDate": counter.get("date")}
                    if counter and status == "open" else None),
        "lastOffer": ({**_terms_view(record, facts, last["terms"]), "lands": last.get("worth_lands"), "final": bool(last.get("final")),
                       "on": day_label(last.get("date")), "onDate": last.get("date")} if last else None),
        "lapsed": ({"aav": round(float(lapsed["aav"]), 1), "years": int(lapsed["years"]), "until": day_label(lapsed["until"]),
                    "untilDate": lapsed["until"]} if lapsed and status == "open" and not counter else None),
        "securityPct": round(float(facts.get("security_pct") or 0.0), 2),
        "minutes": {"now": played if played is not None else coach, "coach": coach, **MINUTES_LIMITS},
        "priorities": priorities,
        "leverage": round(float(record.get("leverage") or 0.5), 2),
        "leverageNotes": [list(n) for n in facts.get("leverage_notes") or []],
        "interested": list(record.get("interested") or []),
        "mood": mood,
        "why": _why_line(record, facts, status),
        "moodAt": round(mood_spot(patience), 1),
        "headline": headline,
        "thread": [{k: v for k, v in entry.items() if k != "date"} for entry in record.get("thread") or []],
        # Never a past date: a jump's skipped days are played before the screen reads the talks (catch_up).
        "waiting": ({"until": day_label(max(str(waiting["due"]), today)), "untilDate": max(str(waiting["due"]), today)}
                    if waiting else None),
        "waitingCall": ({"since": day_label(record["call_wait"]["since"])} if record.get("call_wait") and status == "open" else None),
        "hold": {"until": day_label(hold["until"]), "untilDate": hold["until"], "reason": hold.get("reason")} if hold else None,
        "outcome": record.get("outcome") if status == "signed" else None,
        "promises": list(PROMISE_LABELS),
        "capRows": _cap_rows(display.get("capRows") or [], record),
        "comeBack": ([{k: v for k, v in row.items() if k != "key"} for row in come_back_rows(record, facts, save)]
                     if status == "over" and record.get("ending") == "over" else []),
        "brief": {"years": int(record["preferred_years"]) if record.get("stated_ask") else None,
                  "now": round(float(facts.get("salary_now") or 0.0), 1),
                  "ask": {"aav": round_up(float(stated["worth"])), "years": int(stated["years"])} if stated else None,
                  "byYears": by_years, "suitors": list(display.get("suitors") or []),
                  "comparables": list(display.get("comparables") or [])},
        "calendar": (_market_calendar(record, today, counter) if record.get("kind") in FREE_AGENT_KINDS
                     else _calendar(record, today, waiting, counter, hold, facts.get("start_season"))),
        "replacement": display.get("replacement"),
        "deal": {"rows": record["signed"]["rows"], "promises": record["signed"]["promises"]} if status == "signed" and record.get("signed") else None,
        "payroll": None,
        "assistant": assistant,
        # Additions beyond the mock-up's shape.
        "deadline": {"date": record.get("deadline"), "label": day_label(record.get("deadline"))},
        "moves": allowed_moves(record, today),
        "termsFactors": facts.get("factors") or {},
        "defaultPath": default_path(facts),
        "maxRaise": _max_raise(record, facts),      # a rising or declining season's change, a share of year one
        "maxDeal": bool(record.get("max_deal")),
        "maxAavByPath": facts.get("max_aav_by_path") or {},
        "limitNote": limit_note(record, facts),
        "waitsForFreeAgency": bool(record.get("waits_for_free_agency")),
        "birdNext": facts.get("bird_next") if record.get("waits_for_free_agency") else None,
        "ending": record.get("ending"),
        # Free agents (CONTRACT-TALKS slice 4).
        "kind": record.get("kind") or "extension",
        "kindLabel": KIND_LABELS.get(record.get("kind") or "extension", "Extension"),
        "rivals": list(display.get("rivals") or []) if record.get("kind") == "free_agent" else [],
        "notToday": (next(iter(record["not_today"].values())) if record.get("not_today") and not record["ranges"] else None),
        "standingBid": ({**public_offer(record["bid"]["terms"]), "since": day_label(record["bid"]["date"]), "sinceDate": record["bid"]["date"]}
                        if record.get("bid") else None),
        "market": ({"day": facts.get("market_day"), "dayCount": facts.get("market_day_count"),
                    "waveEnds": day_label(record.get("calendar_end")), "waveEndsDate": record.get("calendar_end")}
                   if record.get("kind") == "free_agent" else None),
        "signedWith": record.get("signed_with"),
    }
    return talks


def _market_calendar(record: dict[str, Any], today: str, counter: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Free agents: June talks show today, the window's last day and the day the market opens; market talks show
    today and the day the first wave of free agency ends."""
    start = str(record.get("opened") or today)
    end = str(record.get("calendar_end") or today)
    if end < today:
        end = today
    span = max(1, (_day(end) - _day(start)).days)
    at = lambda d: round(_clamp((_day(d) - _day(start)).days / span * 100.0, 0.0, 100.0), 1)
    items = [{"label": day_label(today), "at": at(today), "tone": "today"}]
    if record.get("kind") == "re_signing":
        deadline = str(record.get("deadline") or "")
        if deadline and deadline >= today:
            items.append({"label": "Window closes today" if deadline == today else f"{day_label(deadline)} window closes",
                          "at": at(deadline), "tone": "due"})
        if end > deadline:
            items.append({"label": f"{day_label(end)} market opens", "at": at(end), "tone": "info"})
    else:
        if counter and counter.get("until") == today:
            items[0]["label"] = f"{day_label(today)} (counter today only)"
        if end > today:
            items.append({"label": f"{day_label(end)} last market day", "at": at(end), "tone": "due"})
    return items


def _cap_rows(rows: list[dict[str, Any]], record: dict[str, Any]) -> list[dict[str, Any]]:
    out = [dict(r) for r in rows]
    signed = record.get("signed") if record.get("status") == "signed" else None
    if signed:
        by_season = {r["season"]: r["salary"] for r in signed.get("rows") or []}
        for row in out:
            if row["season"] in by_season:
                row["salary"] = by_season[row["season"]]
    return out


WINDOW_SHARE = 70.0                  # of the Key dates strip, for the days up to his extension deadline


def _calendar(record: dict[str, Any], today: str, waiting: dict[str, Any] | None, counter: dict[str, Any] | None,
              hold: dict[str, Any] | None, start_season: Any = None) -> list[dict[str, Any]]:
    start = min(str(record.get("opened") or today), today)
    end = season_end_date(today)
    # His current deal ends the summer before the extension would start (start_season "2028-29": June 30, 2028).
    text = str(start_season or "")
    if text[:4].isdigit() and f"{text[:4]}-06-30" > end:
        end = f"{text[:4]}-06-30"
    deadline = record.get("deadline")
    at = _strip_scale(start, end, str(deadline or ""))
    items = [{"label": day_label(today), "at": at(today), "tone": "today"}]
    if waiting and str(waiting["due"]) >= today:      # a past answer date is never shown
        items.append({"label": f"{day_label(waiting['due'])} answer", "at": at(waiting["due"]), "tone": "due"})
    if counter:
        items.append({"label": f"{day_label(counter['until'])} counter ends", "at": at(counter["until"]), "tone": "due"})
    if hold and hold.get("until") and hold["until"] > today:
        items.append({"label": f"{day_label(hold['until'])} reopen", "at": at(hold["until"]), "tone": "due"})
    if deadline and deadline >= today and deadline < end:
        items.append({"label": "Window closes tonight" if deadline == today else f"{day_label(deadline)} window closes", "at": at(deadline),
                      "tone": "due" if record.get("status") in {"open", "waiting", "before"} else "info"})
    end_label = day_label(end) if end[:4] == season_end_date(today)[:4] else f"{day_label(end)}, {end[:4]}"
    items.append({"label": f"{end_label} free agent" if not record.get("rookie_scale") else f"{end_label} restricted free agent",
                  "at": at(end), "tone": "info"})
    return items


def _strip_scale(start: str, end: str, deadline: str) -> Callable[[str], float]:
    """Where a date sits on the Key dates strip, 0-100. With his extension deadline inside the strip, the days up to
    it take WINDOW_SHARE of the width and the months after it the rest (UI notes Dec 10: on a strip running to next
    June, the answer, today and the deadline five weeks apart sat in its first sixth, their labels under one
    another). Otherwise the strip is even."""
    first, last = _day(start), _day(end)
    span = max(1, (last - first).days)
    if not (deadline and start < deadline < end):
        return lambda d: round(_clamp((_day(d) - first).days / span * 100.0, 0.0, 100.0), 1)
    cut = _day(deadline)
    before, after = max(1, (cut - first).days), max(1, (last - cut).days)

    def at(d: str) -> float:
        day = _day(d)
        if day <= cut:
            return round(_clamp((day - first).days / before * WINDOW_SHARE, 0.0, WINDOW_SHARE), 1)
        return round(_clamp(WINDOW_SHARE + (day - cut).days / after * (100.0 - WINDOW_SHARE), WINDOW_SHARE, 100.0), 1)
    return at


def allowed_moves(record: dict[str, Any], today: str) -> list[str]:
    status = record.get("status")
    if record.get("waits_for_free_agency") or record.get("ending") in CLOSED_ENDINGS:
        return []
    if record.get("kind") == "free_agent" and status in {"open", "on-hold", "over"}:
        moves = list(_base_moves(record, today, status))
        if status == "open" and record.get("last_offer"):
            moves.append("leave_on_table")
        if record.get("bid"):
            moves.append("withdraw")
        return moves
    return _base_moves(record, today, status)


def _base_moves(record: dict[str, Any], today: str, status: str | None) -> list[str]:
    if status == "before":
        return ["open", "offer", "final_offer"]
    if status == "open":
        moves = ["offer", "final_offer", "step_away"]
        years = record.get("counter_years")
        if years and standing_counter(record, int(years), today):
            moves.insert(1, "accept_counter")
        if ask_allowed(record, today):
            moves.append("ask")
        return moves
    if status == "waiting":
        return ["step_away"]
    if status == "on-hold":
        return ["reopen"] if str((record.get("hold") or {}).get("until") or "") <= today else []
    if status == "over" and record.get("ending") == "over":
        return ["offer", "reopen"]
    return []


def _headline(record: dict[str, Any], facts: dict[str, Any], counter: dict[str, Any] | None, today: str) -> tuple[dict[str, Any] | None, str]:
    status = record.get("status")
    patience = float(record["hidden"]["patience"])
    if record.get("waits_for_free_agency"):
        if record.get("waits_text"):
            return ({"text": "He will not sign with you", "tone": "bad"}, record["waits_text"])
        return ({"text": "He will wait for free agency", "tone": "bad"},
                WAITS_TEXT)
    closes_today = str(record.get("deadline") or "") == today
    if status == "before":
        if record.get("kind") == "re_signing" and closes_today:
            return None, "Only you can talk to him until tonight. I would start by asking him what he wants."
        if record.get("kind") == "free_agent":
            return None, ("Other teams are bidding. I would start by asking him what he wants." if (facts.get("display") or {}).get("rivals")
                          else "I would start by asking him what he wants.")
        return None, ("His extension window closes tonight." if closes_today else "I would start by asking him what he wants.")
    if status == "waiting":
        return {"text": "Waiting for his answer", "tone": "warn"}, "Nothing to do until he answers."
    if status == "on-hold":
        until = (record.get("hold") or {}).get("until")
        if (record.get("hold") or {}).get("reason") == "stepped_away":
            return {"text": "You stepped away", "tone": "warn"}, "You can reopen talks when you are ready."
        return {"text": f"On hold until {day_label(until)}", "tone": "warn"}, f"He will pick this up again on {day_label(until)}."
    if status == "signed":
        kind = record.get("ending")
        return {"text": "Signed", "tone": "good"}, ("That is a good deal for both sides." if kind == "happy" else "He may remember this at the next one.")
    if status == "over" and record.get("ending") == "tests_market":
        return {"text": "He is testing the market", "tone": "warn"}, "You keep his Bird rights. You can bid for him when the market opens."
    if status == "over" and record.get("ending") == "signed_elsewhere":
        team = record.get("signed_with") or {}
        return ({"text": f"He signed with {team.get('name') or team.get('abbrev') or 'another team'}", "tone": "bad"},
                "He is gone. There are other players on the market.")
    if status == "over" and record.get("ending") == "market_closed":
        return {"text": "The market days are over", "tone": "warn"}, "He can still be signed from the free-agent page."
    if status == "over" and record.get("kind") == "free_agent":
        return {"text": "Talks are over", "tone": "bad"}, "He will not talk to you again this summer unless something changes."
    if status == "over":
        if record.get("ending") == "deadline":
            return {"text": "His extension window has closed", "tone": "bad"}, "He can be re-signed when his contract ends."
        return ({"text": "Talks are over", "tone": "bad"},
                "He will be a restricted free agent next summer." if record.get("rookie_scale") else "He will test the market next summer.")
    if mood_word(patience) == "Short":
        return ({"text": "Final warning", "tone": "bad"},
                "Another low offer will end the talks." if record.get("lowballs") else "He is close to stepping away.")
    if record.get("call_wait"):
        return {"text": "Waiting for his call", "tone": "warn"}, "He may call if his market cools. Each week of silence wears on him."
    if record.get("kind") == "free_agent":
        if record.get("bid"):
            return {"text": "Your offer is on the table", "tone": "accent"}, "It is settled tonight with the other offers. You can still change it."
        if record.get("not_today") and not record["ranges"]:
            return {"text": "Not today", "tone": "warn"}, next(iter(record["not_today"].values()))
        if counter:
            return {"text": "His counter is on the table", "tone": "accent"}, "His counter is good for today only."
        return {"text": "Your turn", "tone": "accent"}, "The top of the range signs him today."
    if counter:
        return {"text": "His counter is on the table", "tone": "accent"}, f"His counter stands until {day_label(counter['until'])}."
    if record.get("kind") == "re_signing" and closes_today:
        return {"text": "Your turn", "tone": "accent"}, "The window closes today. The top of the range will sign him."
    return {"text": "Your turn", "tone": "accent"}, "The top of the range will sign him."


def roster_status(save: dict[str, Any], team_id: str, player_id: str, today: str) -> dict[str, Any] | None:
    """Where talks with one of your players stand, for Home's roster rows and the depth chart's contract line (Pass 4):
    read from the stored talks only, so it costs nothing to send with every row.
    - {"state": "talks", "title": ...}: talks are under way (open, or waiting for his answer);
    - {"state": "closed", "word": ..., "title": ...}: he won't talk now (on hold to a date, talks ended, or he waits
      for free agency); the word is short ("On hold", "Talks over", "Won't extend") to fit a depth chart card, and
      the date or reason is in the hover;
    - {"state": "paused", "title": ...}: you stepped away; you can reopen any day (a note in the hover, no mark);
    - None: no talks this season, not begun, or signed (the contract line shows the deal itself)."""
    record = current_record(save, team_id, player_id, today)
    if not record:
        return None
    status, hold = record.get("status"), record.get("hold") or {}
    if status in {"open", "waiting"}:
        return {"state": "talks", "title": "Talks under way: waiting for his answer" if status == "waiting" else "Talks under way"}
    if status == "on-hold" and hold.get("reason") == "stepped_away":
        return {"state": "paused", "title": "You stepped away from talks. You can reopen them any day."}
    # A hold he put on lapses on its date (daily_update and the reopen check), so it holds only while the date is ahead.
    if status == "on-hold" and str(hold.get("until") or "") > today:
        return {"state": "closed", "word": "On hold",
                "title": f"Talks are on hold. You can talk again on {day_label(hold['until'])}."}
    if status == "over":
        return {"state": "closed", "word": "Talks over",
                "title": ENDING_WORDS.get(str(record.get("ending") or ""), "He ended talks. He'll look at free agency.")}
    if status == "before" and record.get("waits_for_free_agency"):
        return {"state": "closed", "word": "Won't extend", "title": str(record.get("waits_text") or WAITS_TEXT)}
    return None


def preview_record(save: dict[str, Any], facts: dict[str, Any], today: str) -> dict[str, Any]:
    """The record talks would open with today (read-only: not stored)."""
    stored = save.get(BOOK_KEY) or {}
    attempt_key = f"{facts['team_id']}|{facts['player_id']}|{season_start_year(today)}"
    return new_record(facts, today, int((stored.get("attempts") or {}).get(attempt_key) or 0) + 1)
