"""Trade talks as a conversation (TRADE-TALKS; docs/agents/tasks/trade-talks.md).

An AI team's offer to the user no longer arrives as a full take-it-now deal. It opens with interest, and the deal
forms over a few exchanges, like contract talks:

1. **Opener.** Buying one of your players: "DEN is looking for a starting-level guard in his mid-20s. Would you move
   A, B or C?" (A is the player in the offer the market search found; B and C are your other players who fit the same
   want). Selling you one of its players: "DEN would listen on X." You pick a player, say none of them are available,
   or ask for its best offer straight away.
2. **Offer rounds.** The AI keeps the same players on the table while negotiating the picks. An opening
   can ask for or hold back a second, and a large overpayment can earn a second back. Each "ask for more" moves one
   step toward the most it will give. How many asks it allows comes from its patience (the count it uses for counters
   in the trade window, ``trade_counters.counter_round_limit``), but its first answer is never already its final one
   (user 2026-12-10, ``round_asks``): an impatient office allows fewer asks and, once it makes its final offer, wants
   an answer within a day or two (``trade_market.final_terms``); deadline week allows one ask. Only trade deadline
   day (no tomorrow to talk), a premium for a player you took off the market, or your own "send your best" gets its
   best at once. Every final offer says why (``final_why``).
3. **Over.** You accept (the deal is checked again on today's rosters and runs through the normal trade path), walk
   away, or say the player is not available.

The AI's valuations and acceptance rules are unchanged: every package shown is one its own check accepts (the same
check the trade finder uses for the user), and a live rival bid can limit the available concessions.

"Not available" is remembered in the trade-market ledger (``save["trade_market"]["not_available"]``): for
NOT_AVAILABLE_DAYS that team's new offers involving that player are dropped before they reach your inbox, and he is
never listed in its openers. AI-vs-AI trading never reads it.

Three ways to say no to a team that wants your player (user 2026-12-04: "I keep getting offered the exact same trade"):
untouchable ("not available" league-wide), not right now (``not_now``: that team leaves him alone for
NOT_AVAILABLE_DAYS), and offer too low (``walk_away`` from a price: ``refused_prices`` keeps it, and that team only comes
back when its best beats it by BETTER_BY). The same holds for a price you find too high for its player, and a three-team
deal you turn down is not proposed again as it was.

Part 2 (TRADE-TALKS-2, docs/agents/tasks/trade-talks-2.md):
- "Not available" to this team (NOT_AVAILABLE_DAYS) or to anyone (until the summer). A player off the market league-wide
  reaches you only from a team whose top trade target he fits, and then with a deliberate premium: its best package
  plus its own picks until it pays about PREMIUM_SHARE of his value past its own price (``premium_offer``). That is
  the one place the AI pays past its own check, by design; everything else here is its unchanged check.
- Asking for more within the office's comfort (its patience count, less for poor standing) moves a step or, now and
  then, holds; after its last offer more asks are pressing: no more value, a cost in standing among GMs
  (trade_standing.py), and the GM may end the talks.
- Three-team and salary-for-picks offers are talks too ('multi'): asking for more adds the paying team's cheapest
  second-round pick, checked under the deal's own acceptance rule.
- A team shopping a player calls you ('sell' talks with origin 'shopping', ``open_shopping_talks``): its prices are
  only packages that beat the best rival bid (the market's own rule).

Part 4 (TALKS-CALLBACK, docs/agents/tasks/talks-you-call.md): talks carry across days. A near miss with no counter
gets "let us think about it"; a talk left alone for a few days is looked at again on market days, and the team calls
back when its position changed (its needs, its payroll, deadline week): a yes if its own check now accepts your last
package, else its new price. A deal whose pieces moved falls through; quiet talks lapse after TALK_IDLE_DAYS.

Part 3 (TALKS-YOU-CALL, docs/agents/tasks/talks-you-call.md):
- You call an AI team about one of its players (``place_call``): a 'sell' talk with origin 'call'. It answers from its
  real position (``call_answer``): not available (its franchise icon, its core from the importance tiers unless it is
  moving him, a player it just signed or traded for), "we're listening" (he is on its block or it is shopping him), or
  "we'd want X back" (its top trade want, else its plan). Calling again soon about a player it said is not available
  gets a shorter answer and costs standing.
- In any two-team talk you can put your own package on the table (``make_offer``). The AI answers with its own
  unchanged check: a deal, a counter (its near-miss counter, ``trade_counters.user_counter``, else its price on the
  ladder), or no. A lowball (far below its price) is free once a month per GM; each further one costs standing like
  pressing and may end the talks.

TRADE-ANYTHING-ELSE (docs/agents/tasks/trade-anything-else.md): on its offer for your player you can mark pieces you
don't want and ask "anything else?" (``_anything_else``, trade_alternatives.py): a package it values about the same
without them (never the same pick moved to another year), or "nothing else". It costs an ask for more like any ask.
ANYTHING-ELSE-EVERYWHERE (docs/agents/tasks/anything-else-everywhere.md): the same on its price for its player (you
mark pieces of yours you'd rather keep; it names another package of yours it would take) and on three-team deals (one
team's part at a time: what it sends you, or what you send it; the deal's own rule must still accept it).
"""
from __future__ import annotations

import zlib
from datetime import date
from typing import Any

from . import trade_value_scale as tvs

NOT_AVAILABLE_DAYS = 60
BETTER_BY = 8.0               # a price you refused: its next offer must be at least this much better for you
REFUSED_CHECK_DAYS = 14       # ... and whether it can beat it is worked out at most this often
LEAGUE_WIDE = "*"             # the "team" of a league-wide "not available"
PREMIUM_SHARE, PREMIUM_MIN = 0.15, 8.0  # league-wide: the buyer pays this share of his market value past its own price
PREMIUM_MAX_SHARE = 0.40      # ... and at most this share (picks come in lumps: one second-round pick can be 20+)
PREMIUM_PICK_TRIES = 6        # ... adding its own picks, cheapest first (one check each)
PREMIUM_TARGETS = 2           # ... only a team for which he fits one of its two most important trade targets
PREMIUM_CHECK_DAYS = 14       # each off-the-market player: teams that really want him are checked this often
HOLD_SAVVY = ((30.0, 0.05), (80.0, 0.40))  # chance an ask within comfort holds, by the office's savvy (straight line)
WALK_OUT = (0.40, 0.75, 1.0)  # chance the GM ends the talks on the first, second, third press past its last offer
SHOP_CALLS_PER_DAY = 1
OPTION_COUNT = 3              # players named in an opener (the one the search found, plus up to two alternatives)
OPTION_VALUE_BAND = 0.25      # an alternative's trade value is within this share of the subject's (at least 8 points)
OPTION_AGE_BAND = 4.0
LADDER_SEARCH_LIMIT = 10      # packages the one-buyer finder returns for a player
OPENING_PICK_TRIES = 6
DEADLINE_WEEK_ASKS = 1        # asks for more in deadline week (its first answer still isn't final; deadline day's is)
TALK_KINDS = ("buy", "sell")


def _tx():
    from . import transactions
    return transactions


def sale_stance(active: dict[str, Any], team_id: str | None, player: dict[str, Any] | None) -> dict[str, Any]:
    """Open, only a historic offer, or not available: what the team's own trade check will do with him
    (trade_stars.sale_stance; PASS1-1213)."""
    from .trade_stars import sale_stance as stance
    return stance(active, team_id, player)


def _subject_stance(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any]) -> dict[str, Any]:
    """The stance of the AI team's own player a 'sell' talk is about (open for every other talk)."""
    if talk.get("kind") != "sell":
        return {"stance": "open", "why": None, "terms": ""}
    player = _tx().player_by_id(active, talk.get("chosen") or talk.get("subject_id")) or {}
    if player.get("team_id") != talk.get("partner_id"):
        return {"stance": "open", "why": None, "terms": ""}  # he moved: the ownership check says so
    return sale_stance(active, talk["partner_id"], player)


def _day(value: Any) -> str:
    return str(value or "")[:10]


def _after(day: str, days: int) -> str:
    return date.fromordinal(date.fromisoformat(day).toordinal() + days).isoformat()


# ------------------------------------------------------------------------------------------------ shape of an offer


def talk_kind(offer: dict[str, Any], user_id: str | None) -> str | None:
    """'buy' when the AI team asks for one of your players, 'sell' when it offers you one of its own (or calls you
    about a player it is shopping), 'multi' for a three-team or salary-for-picks deal, else None (the plain card)."""
    proposal = offer.get("proposal") or {}
    if not user_id:
        return None
    if (offer.get("offer_context") or {}).get("source") == OFFER_SOURCE:
        return "offer"  # PASS6-NEGO: an offer you made from the Trade Builder (trade_offers.py)
    if proposal.get("transfers"):
        teams = {t for leg in proposal["transfers"] for t in (leg.get("from_team_id"), leg.get("to_team_id"))}
        return "multi" if user_id in teams and subject_id(offer, user_id) else None
    if (offer.get("offer_context") or {}).get("kind"):
        return None
    if subject_id(offer) is None:
        return None
    if proposal.get("from_team_id") == user_id and proposal.get("to_team_id"):
        return "buy"
    if proposal.get("to_team_id") == user_id and proposal.get("from_team_id"):
        return "sell"
    return None


def _legs(offer: dict[str, Any]) -> list[dict[str, Any]]:
    return list((offer.get("proposal") or {}).get("transfers") or [])


def subject_id(offer: dict[str, Any], user_id: str | None = None) -> str | None:
    """The player the offer is about. The user-offer search always puts the seller first (``from_team``) with the
    one player it is shopping or being asked for. A three-team deal: the player whose salary you would take, else the
    first player coming to you, else the first you would send, else the first in the deal."""
    legs = _legs(offer)
    if legs:
        absorbed = (offer.get("offer_context") or {}).get("absorbed_player_id")
        if absorbed:
            return str(absorbed)
        for incoming in (True, False):
            for leg in legs:
                if (leg.get("to_team_id") == user_id) == incoming and (leg.get("from_team_id") == user_id) != incoming:
                    player = next((a for a in leg.get("assets") or [] if a.get("kind") == "player" and a.get("id")), None)
                    if player:
                        return str(player["id"])
        # Only picks move through your team: the deal is about the first player in it.
        player = next((a for leg in legs for a in leg.get("assets") or [] if a.get("kind") == "player" and a.get("id")),
                      None)
        return str(player["id"]) if player else None
    for asset in (offer.get("proposal") or {}).get("from_assets") or []:
        if asset.get("kind") == "player" and asset.get("id"):
            return str(asset["id"])
    return None


def partner_id(offer: dict[str, Any], user_id: str | None) -> str | None:
    """The AI team you talk to: in a three-team deal the one paying you (the payer of a salary-for-picks deal, else
    the team sending you the most)."""
    if (offer.get("offer_context") or {}).get("source") == OFFER_SOURCE and (offer.get("talk") or {}).get("partner_id"):
        return offer["talk"]["partner_id"]
    legs = _legs(offer)
    if legs:
        payer = (offer.get("offer_context") or {}).get("payer_team_id")
        if payer and payer != user_id:
            return payer
        sending = sorted(((len(leg.get("assets") or []), leg.get("from_team_id")) for leg in legs
                          if leg.get("to_team_id") == user_id and leg.get("from_team_id") != user_id),
                         key=lambda row: (-row[0], str(row[1])))
        if sending:
            return sending[0][1]
        return next((t for leg in legs for t in (leg.get("to_team_id"), leg.get("from_team_id")) if t and t != user_id),
                    None)
    proposal = offer.get("proposal") or {}
    sides = [proposal.get("from_team_id"), proposal.get("to_team_id")]
    return next((t for t in sides if t and t != user_id), None)


def group_key(offer: dict[str, Any], user_id: str | None) -> str:
    """One inbox card per talk (an AI team and the player it is about), else per identical deal. Three-team deals
    stay one card per deal."""
    kind = talk_kind(offer, user_id)
    if kind in {"buy", "sell"}:
        return f"talk|{partner_id(offer, user_id)}|{subject_id(offer)}"
    if kind == "offer":
        return f"offer|{(offer.get('proposal') or {}).get('id') or offer.get('id')}"
    return _tx().trade_offer_fingerprint(offer)


def is_shopping_call(offer: dict[str, Any]) -> bool:
    return (offer.get("offer_context") or {}).get("source") == SHOPPING_SOURCE


SHOPPING_SOURCE = "ai_shopping_talk"
CALL_SOURCE = "user_call"     # TALKS-YOU-CALL: a talk you opened by calling an AI team
OFFER_SOURCE = "user_offer"   # PASS6-NEGO: an offer you made from the Trade Builder (trade_offers.OFFER_SOURCE)


def is_user_call(offer: dict[str, Any]) -> bool:
    return (offer.get("offer_context") or {}).get("source") == CALL_SOURCE


# ------------------------------------------------------------------------------------------------ "not available"


def _memory(save: dict[str, Any]) -> dict[str, Any]:
    from .trade_market import ledger
    return ledger(save).setdefault("not_available", {})


def _summer_after(day: str) -> str:
    """The next July 1 (a league-wide "not available" lasts the rest of the season)."""
    value = date.fromisoformat(_day(day))
    year = value.year + (1 if value.month >= 7 else 0)
    return date(year, 7, 1).isoformat()


def remember_not_available(save: dict[str, Any], team_id: str, player_ids: list[str], today: str, *,
                           league_wide: bool = False) -> None:
    book = _memory(save)
    team = LEAGUE_WIDE if league_wide else team_id
    until = _summer_after(today) if league_wide else _after(_day(today), NOT_AVAILABLE_DAYS)
    for player_id in player_ids:
        if player_id:
            book[f"{team}|{player_id}"] = {"team_id": team, "player_id": player_id, "date": _day(today),
                                           "until": until}


def remember_refused_price(save: dict[str, Any], talk: dict[str, Any], today: str) -> None:
    """You would do a deal for him, but not at the price on the table."""
    from .trade_market import ledger
    package = current_package(talk)
    if package is None or talk.get("kind") not in TALK_KINDS or talk.get("origin") in {"call", "premium"}:
        return
    player_id = talk.get("chosen") or talk["subject_id"]
    ledger(save).setdefault("refused_prices", {})[f"{talk['partner_id']}|{player_id}"] = {
        "date": _day(today), "checked": _day(today), "until": _summer_after(today),
        "user_net": float(package.get("user_net") or 0.0)}


def refused_price(save: dict[str, Any], team_id: str | None, player_id: str | None, today: str) -> dict[str, Any] | None:
    book = (save.get("trade_market") or {}).get("refused_prices") or {}
    key = f"{team_id}|{player_id}"
    return book[key] if _live(book, key, today) else None


def remember_refused_deal(save: dict[str, Any], offer: dict[str, Any], today: str) -> None:
    """A three-team deal you turned down: the same deal is not proposed again for a while."""
    from .trade_market import ledger
    ledger(save).setdefault("refused_deals", {})[_tx().trade_offer_fingerprint(offer)] = {
        "date": _day(today), "until": _after(_day(today), NOT_AVAILABLE_DAYS)}


def screen_refused_prices(active_fn, save: dict[str, Any], offers: list[dict[str, Any]], user_id: str | None,
                          today: str) -> list[dict[str, Any]]:
    """The day's offers without those from a team whose price for that player you refused, unless its best now beats
    that price by BETTER_BY (``beats_refused``: the talk then shows only such packages). Working that out runs the
    trade finder once, so it happens at most once a day, and every REFUSED_CHECK_DAYS for a refused price. Without
    ``active_fn`` such offers are dropped."""
    if not user_id or not (save.get("trade_market") or {}).get("refused_prices"):
        return offers
    out, checked, active = [], False, None
    for offer in offers:
        kind, team, player = talk_kind(offer, user_id), partner_id(offer, user_id), subject_id(offer, user_id)
        row = refused_price(save, team, player, today) if kind in TALK_KINDS else None
        if row is None or (offer.get("offer_context") or {}).get("premium_for_off_market"):
            out.append(offer)
            continue
        if checked or active_fn is None or _after(row["checked"], REFUSED_CHECK_DAYS) > _day(today):
            continue
        checked, row["checked"] = True, _day(today)
        active = active if active is not None else active_fn()
        # TRADE-VALUE-SCALE: margins in points grow by how much the star premium raised the deal's dearest player (trade_value_scale).
        from .trade_market import _player_scale
        needed = round(float(row["user_net"]) + BETTER_BY * _player_scale(active, [player]), 2)
        trial = {**offer, "offer_context": {**(offer.get("offer_context") or {}), "beats_refused": needed}}
        try:
            better = ladder(active, trial, _blank_talk(kind, team, player, today), player, user_id, 1)
        except (ValueError, KeyError):
            better = []
        if better:
            out.append(trial)
    return out


def _live(book: dict[str, Any], key: str, today: str) -> bool:
    row = book.get(key)
    return bool(row) and _day(today) <= str(row.get("until") or "")


def off_market(save: dict[str, Any], player_id: str | None, today: str) -> bool:
    """You told the whole league he is not available."""
    return _live(((save.get("trade_market") or {}).get("not_available") or {}), f"{LEAGUE_WIDE}|{player_id}", today)


def not_available(save: dict[str, Any], team_id: str | None, player_id: str | None, today: str) -> bool:
    book = (save.get("trade_market") or {}).get("not_available") or {}
    return _live(book, f"{team_id}|{player_id}", today) or _live(book, f"{LEAGUE_WIDE}|{player_id}", today)


def put_back(save: dict[str, Any], player_id: str) -> bool:
    """Back on the market: every team may ask about him again (both kinds of "not available")."""
    book = (save.get("trade_market") or {}).get("not_available") or {}
    keys = [k for k in book if k.endswith(f"|{player_id}")]
    for key in keys:
        del book[key]
    return bool(keys)


def off_market_list(save: dict[str, Any], active: dict[str, Any], today: str) -> list[dict[str, Any]]:
    """Your players off the market league-wide, for the trade offers window."""
    book = (save.get("trade_market") or {}).get("not_available") or {}
    user_id = (save.get("meta") or {}).get("user_team_id")
    rows = []
    for key, row in sorted(book.items()):
        if not key.startswith(f"{LEAGUE_WIDE}|") or not _live(book, key, today):
            continue
        player = _tx().player_by_id(active, row.get("player_id")) or {}
        if player and player.get("team_id") != user_id:
            continue
        rows.append({"player_id": row.get("player_id"), "name": player.get("name") or row.get("player_id"),
                     "until": row.get("until")})
    return rows


def _user_players(offer: dict[str, Any], user_ids: set[str]) -> list[str]:
    tx = _tx()
    return [str(a.get("id")) for leg in tx.trade_transfers(offer.get("proposal") or offer)
            if leg.get("from_team_id") in user_ids
            for a in leg.get("assets") or [] if a.get("kind") == "player"]


def offer_remembered(save: dict[str, Any], offer: dict[str, Any], today: str) -> bool:
    """A new offer from a team about a player you told it is not available (either side of the deal), or one asking
    for a player you took off the market league-wide (unless it is a premium offer, ``premium_offer``)."""
    deals = (save.get("trade_market") or {}).get("refused_deals") or {}
    if deals and _live(deals, _tx().trade_offer_fingerprint(offer), today):
        return True
    book = (save.get("trade_market") or {}).get("not_available") or {}
    if not book:
        return False
    from .save import human_controlled_team_ids
    humans = set(human_controlled_team_ids(save))
    tx = _tx()
    teams = [t for t in tx.trade_team_ids(offer) if t not in humans]
    players = [str(a.get("id")) for leg in tx.trade_transfers(offer.get("proposal") or offer)
               for a in leg.get("assets") or [] if a.get("kind") == "player"]
    if any(_live(book, f"{team}|{player}", today) for team in teams for player in players):
        return True
    if (offer.get("offer_context") or {}).get("premium_for_off_market"):
        return False
    return any(_live(book, f"{LEAGUE_WIDE}|{player}", today) for player in _user_players(offer, humans))


def prune_memory(save: dict[str, Any], today: str) -> None:
    for name in ("not_available", "refused_prices", "refused_deals"):
        book = (save.get("trade_market") or {}).get(name) or {}
        for key in [k for k, row in book.items() if _day(today) > str(row.get("until") or "")]:
            del book[key]


# ------------------------------------------------------------------------------------------------ the opener


AGE_WORDS = ((22.5, "early 20s"), (26.5, "mid-20s"), (29.5, "late 20s"), (33.5, "early 30s"))


def age_words(age: float) -> str:
    return next((words for limit, words in AGE_WORDS if age <= limit), "mid-30s")


def level_words(row: dict[str, Any]) -> str:
    minutes = float(row.get("minutes") or 0.0)
    if minutes >= 26.0 or int(row.get("minutes_rank") or 99) <= 5:
        return "starting-level"
    return "rotation" if minutes >= 15.0 else "bench"


def want(active: dict[str, Any], buyer_id: str, row: dict[str, Any]) -> tuple[str, dict[str, Any] | None]:
    """What the buying team is looking for, in its own target's words when one fits, else his profile."""
    from . import trade_targets as tt
    try:
        for target in tt.team_trade_targets(active, buyer_id):
            if tt.target_match(target, row) is not None:
                return str(target["label"]), target
    except Exception:  # a league without plans or strategy states still talks, in profile words
        pass
    bucket = tt.BUCKET_WORDS.get(row.get("bucket"), "player")
    return f"a {level_words(row)} {bucket} in his {age_words(float(row.get('age') or 27.0))}", None


def _unmovable(active: dict[str, Any], today: str) -> set[str]:
    tx = _tx()
    return set(tx.recently_traded_player_ids(active, today)) | set(tx.recently_signed_player_ids(active, today))


def alternatives(active: dict[str, Any], save: dict[str, Any], buyer_id: str, user_id: str, row: dict[str, Any],
                 target: dict[str, Any] | None, today: str, exclude: set[str] = frozenset()) -> list[str]:
    """Your other players the buyer would ask about with him: the same want (its target, or the same position group),
    a similar trade value and age, and none you told it are not available."""
    from . import trade_targets as tt
    rows = tt.player_rows(active)
    band = max(8.0 * float(row.get("scale") or 1.0), float(row["market"]) * OPTION_VALUE_BAND)
    blocked = _unmovable(active, today)
    picks = []
    for other in rows.values():
        if other["team_id"] != user_id or other["id"] == row["id"] or other["id"] in exclude or other["id"] in blocked:
            continue
        if not_available(save, buyer_id, other["id"], today):
            continue
        if abs(other["market"] - row["market"]) > band or abs(other["age"] - row["age"]) > OPTION_AGE_BAND:
            continue
        if target is not None:
            if tt.target_match(target, other) is None:
                continue
        elif other["bucket"] != row["bucket"]:
            continue
        picks.append((abs(other["market"] - row["market"]), other["id"]))
    return [player_id for _, player_id in sorted(picks)[:OPTION_COUNT - 1]]


SHOP_WANT_WORDS = {"rebuilding": "young players and picks", "retooling": "young players and picks",
                   "tax": "less salary", "contending": "players who help now"}


def shop_want(active: dict[str, Any], save: dict[str, Any], seller_id: str, player_id: str) -> str:
    """What a team shopping a player wants back, in a few words: from its reasons to sell and its plan."""
    entry = (((save.get("trade_market") or {}).get("shopping") or {}).get(player_id) or {})
    reasons = set(entry.get("reasons") or [])
    if "over_tax_line" in reasons or "negative_contract_value" in reasons:
        return SHOP_WANT_WORDS["tax"]
    state = next((s for s in active.get("team_strategic_states") or [] if s.get("team_id") == seller_id), {})
    phase = str(state.get("phase") or "")
    if "rebuild" in phase or "retool" in phase or reasons & {"older_than_team_timeline", "planned_core_retool_not_full_teardown",
                                                             "expiring_veteran_non_contender"}:
        return SHOP_WANT_WORDS["rebuilding"]
    if "contend" in phase or "win" in phase:
        return SHOP_WANT_WORDS["contending"]
    return "a fair return"


def _blank_talk(kind: str, partner: str, subject: str, today: str) -> dict[str, Any]:
    return {"kind": kind, "partner_id": partner, "subject_id": subject, "stage": "opener", "options": [subject],
            "struck": [], "chosen": None, "ladder": [], "step": 0, "asks_left": 0, "final": False, "thread": [],
            "outcome": None, "opened": _day(today), "asks_used": 0, "presses": 0}


def new_talk(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str,
             today: str) -> dict[str, Any] | None:
    """The opening of a talk for an offer (not stored until you answer)."""
    from . import trade_targets as tt
    kind = talk_kind(offer, user_id)
    subject, partner = subject_id(offer, user_id), partner_id(offer, user_id)
    if kind is None or not partner or not subject:
        return None
    abbrev = _abbrev(active, partner)
    talk = _blank_talk(kind, partner, subject, today)
    context = offer.get("offer_context") or {}
    if kind == "multi":
        talk["want"] = None
        if context.get("kind") == "absorb_salary_for_picks":
            text = f"{abbrev} needs a team to take on {_name(active, subject)}'s contract and would pay in picks. Interested?"
        else:
            others = [t for t in _tx().trade_team_ids(offer) if t not in {partner, user_id}]
            text = (f"{abbrev} and {_name_list([_abbrev(active, t) for t in others], 'and')} are putting together a "
                    f"three-team deal that needs you. Interested?")
        talk["thread"].append(_line("them", text, today))
        return talk
    row = tt.player_rows(active).get(subject)
    if row is None:
        return None
    if kind == "buy":
        words, target = want(active, partner, row)
        talk["want"] = words
        if context.get("premium_for_off_market"):
            talk["thread"].append(_line("them", f"We know {_name(active, subject)} is off the market. We'd pay a premium "
                                                "to change your mind.", today))
            return talk
        if context.get("beats_refused") is not None:
            talk["thread"].append(_line("them", f"We can do better on {_name(active, subject)} than last time.", today))
            return talk
        talk["options"] += alternatives(active, save, partner, user_id, row, target, today)
        if len(talk["options"]) > 1:  # Pass 4: their names, for words said without a league (``prune_stale_offers``)
            talk["names"] = {p: _name(active, p) for p in talk["options"]}
        names = _names(active, talk["options"])
        talk["thread"].append(_line("them", f"{abbrev} is looking for {words}. Would you move {names}?", today))
    elif _opens_closed(active, offer, talk, abbrev, today):
        return talk  # PASS1-1213: a player his team won't trade: said plainly, and nothing to negotiate
    elif is_shopping_call(offer):
        talk["want"] = shop_want(active, save, partner, subject)
        talk["origin"] = "shopping"
        talk["thread"].append(_line("them", f"{abbrev} is taking offers on {_name(active, subject)}. "
                                            f"We want {talk['want']} back.", today))
        if context.get("named_you"):   # PLAYER-FRIENDS: his trade request named your team
            talk["thread"].append(_line("them", f"{_name(active, subject)} has told us he wants to play for you.", today))
    else:
        talk["want"] = None
        if context.get("beats_refused") is not None:
            talk["thread"].append(_line("them", f"We'd take less for {_name(active, subject)} than last time.", today))
            return talk
        talk["thread"].append(_line("them", f"{abbrev} would listen on {_name(active, subject)}. Interested?", today))
    if kind == "sell" and talk.get("condition"):
        # PASS1-1213: a franchise cornerstone or icon in the rare season his owner would listen: the real price first.
        talk["thread"].append(_line("them", f"Only a historic offer moves him: {talk['condition']}.", today))
    return talk


def _opens_closed(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], abbrev: str,
                  today: str) -> bool:
    """A 'sell' opener about a player his team's own trade check would never let go (a franchise cornerstone or icon
    who has not asked out, outside the rare season his owner listens): the talk opens already over, saying so, instead
    of inviting offers that can only be refused. Calls like that are withdrawn before you see them
    (``screen_calls``); this is the fallback for one already in the inbox. Sets ``condition`` for a historic-only
    player. Returns True when the talk opened closed."""
    stance = _subject_stance(active, offer, talk)
    if stance["stance"] == "historic":
        talk["condition"] = stance["terms"]
        return False
    if stance["stance"] != "unavailable":
        return False
    from .trade_stars import stance_words
    talk["want"] = None
    talk["thread"].append(_line("them", stance_words(stance, _name(active, talk["subject_id"]), abbrev), today))
    _close(talk, UNAVAILABLE)
    return True


# ------------------------------------------------------------------------------------------------ offers and rounds


def _abbrev(active: dict[str, Any], team_id: str | None) -> str:
    team = next((t for t in active.get("teams", []) if t.get("id") == team_id), None) or {}
    return str(team.get("abbrev") or team_id or "They")


def _name(active: dict[str, Any], player_id: str | None) -> str:
    player = _tx().player_by_id(active, player_id) or {}
    return str(player.get("name") or player_id or "him")


def _names(active: dict[str, Any], ids: list[str], joiner: str = "or") -> str:
    return _name_list([_name(active, i) for i in ids], joiner)


def _name_list(names: list[str], joiner: str = "or") -> str:
    if len(names) <= 1:
        return "".join(names)
    return f"{', '.join(names[:-1])} {joiner} {names[-1]}"


def _line(who: str, text: str, today: str) -> dict[str, Any]:
    return {"who": who, "text": text, "date": _day(today)}


def _partner_eval(candidate: dict[str, Any], partner: str) -> dict[str, Any] | None:
    return next((e for e in candidate.get("evaluations") or [] if e.get("perspective_team_id") == partner), None)


def partner_price(candidate: dict[str, Any], partner: str) -> float:
    """How far over its own price the AI team is with this package (its textbook value of the deal)."""
    from .trade_market import evaluation_price
    evaluation = _partner_eval(candidate, partner)
    return evaluation_price(evaluation) if evaluation else 0.0


def _user_net(candidate: dict[str, Any], user_id: str) -> float:
    evaluation = _partner_eval(candidate, user_id) or {}
    return float(evaluation.get("net_value") or 0.0)


def _accepted_by_partner(candidate: dict[str, Any], partner: str) -> bool:
    evaluation = _partner_eval(candidate, partner)
    return bool(evaluation and evaluation.get("accepted")) and (candidate.get("legality") or {}).get("status") == "legal"


def _specs(assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"kind": a.get("kind"), "id": a.get("id"), "label": a.get("label")} for a in assets or []]


def _package(candidate: dict[str, Any], partner: str, user_id: str) -> dict[str, Any]:
    proposal = candidate.get("proposal") or {}
    return {"id": proposal.get("id"), "from_team_id": proposal.get("from_team_id"),
            "to_team_id": proposal.get("to_team_id"), "from_assets": _specs(proposal.get("from_assets")),
            "to_assets": _specs(proposal.get("to_assets")), "price": round(partner_price(candidate, partner), 2),
            "user_net": round(_user_net(candidate, user_id), 2),
            "scale": round(tvs.evaluation_scale(_partner_eval(candidate, partner) or {}), 3)}


def _sides(package: dict[str, Any], partner: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """(what the AI team sends, what you send) in a two-team package."""
    if package.get("from_team_id") == partner:
        return list(package.get("from_assets") or []), list(package.get("to_assets") or [])
    return list(package.get("to_assets") or []), list(package.get("from_assets") or [])


def _package_key(package: dict[str, Any]) -> tuple:
    def ids(assets):
        return tuple(sorted(f"{a.get('kind')}:{a.get('id')}" for a in assets or []))
    return ids(package.get("from_assets")), ids(package.get("to_assets"))


def _seed(offer: dict[str, Any]) -> int:
    return 1 + zlib.crc32(str((offer.get("proposal") or {}).get("id") or "talk").encode()) % 9973


def _available_seconds(active: dict[str, Any], team: str, today: str) -> list[dict[str, Any]]:
    tx = _tx()
    held = tx.re_trade_hold_picks(active, today)
    picks = [p for p in tx.tradeable_picks_for_team(active, team)
             if int(p.get("round") or 0) == 2 and p["id"] not in held]
    return sorted(picks, key=lambda p: (tx.pick_asset_value(p, "neutral"), p["id"]))


def _second_back(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                 base: dict[str, Any], user_id: str) -> dict[str, Any] | None:
    """A big gap even at their best price. Try giving change on the same players. Only a second,
    only out of the overpayment, and only if the office would sign it against the actual competition."""
    from .trade_alternatives import asset_round, breaks_rule
    from .trade_counters import COUNTER_OVERSHOOT
    partner = talk["partner_id"]
    theirs, yours = _sides(base, partner)
    if (base["user_net"] >= -COUNTER_OVERSHOOT or base["price"] <= (talk.get("min_price") or 0)
            or any(asset_round(active, a) == "pick:2" for a in theirs + yours)):
        return None
    today = _day((active.get("meta") or {}).get("current_date"))
    side = "from_assets" if base["from_team_id"] == partner else "to_assets"
    rule = talk.get("unwanted") if talk["kind"] == "buy" else None
    seconds = _available_seconds(active, partner, today)
    # Sample across the range even when one office has stockpiled a dozen seconds.
    for pick in reversed(_spread(seconds, OPENING_PICK_TRIES)):
        trial = deepcopy_package(base)
        trial[side].append({"kind": "pick", "id": pick["id"]})
        if breaks_rule(active, trial[side], rule):
            continue
        try:
            candidate = fresh_candidate(active, trial, today, _seed(offer))
        except (ValueError, KeyError):
            continue
        if not _partner_says_yes(candidate, partner, talk.get("min_price")):
            continue
        improved = _package(candidate, partner, user_id)
        if base["user_net"] < improved["user_net"] <= 0 and improved["price"] < base["price"]:
            return improved
    return None


def ladder(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], player_id: str, user_id: str,
           steps: int) -> list[dict[str, Any]]:
    """The packages the AI team would show for this player, from the one it likes most to the most it would give:
    every package is one its own unchanged check accepts. At most ``steps`` of them, evenly spread, always keeping
    its first and its best.

    Set on the talk by the caller: ``min_price`` (a shopped player: only packages that beat the best rival bid, the
    market's own rule) and ``tough`` (poor standing: its best package is held back). Set by "anything else?":
    ``unwanted`` (the pieces you said you don't want back, or, buying, the pieces of yours you'd rather keep, and new
    picks of their rounds, stay out: trade_alternatives)."""
    tx = _tx()
    partner, kind = talk["partner_id"], talk["kind"]
    user_abbrev, partner_abbrev = _abbrev(active, user_id), _abbrev(active, partner)
    spec = [{"kind": "player", "id": player_id}]
    rule = talk.get("unwanted") or None
    try:
        if kind == "buy":
            report = tx.find_trade_for_assets(active, user_abbrev, spec, user_abbrev, limit=LADDER_SEARCH_LIMIT,
                                              seed=_seed(offer), buyer_team=partner_abbrev, excluded=rule)
        else:
            report = tx.find_trade_for_assets(active, partner_abbrev, spec, user_abbrev, limit=LADDER_SEARCH_LIMIT,
                                              seed=_seed(offer), excluded=rule)
        found = [c for c in report.get("candidates") or [] if _accepted_by_partner(c, partner)]
    except (ValueError, KeyError):
        found = []
    if player_id == talk["subject_id"] and not is_shopping_call(offer) and not is_user_call(offer):
        # The deal the market search found is always one of its offers, priced again on today's rosters.
        original = _package(offer, partner, user_id)
        try:
            today = str((active.get("meta") or {}).get("current_date") or "")[:10] or None
            again = fresh_candidate(active, original, today, _seed(offer)) if today else None
        except (ValueError, KeyError):
            again = None
        if again is not None and _accepted_by_partner(again, partner):
            found.insert(0, again)
    packages, seen = [], set()
    for candidate in found:
        package = _package(candidate, partner, user_id)
        key = _package_key(package)
        if rule:
            from .trade_alternatives import breaks_rule
            if breaks_rule(active, _sides(package, partner)[0 if kind == "buy" else 1], rule):
                continue  # the deal the market search found, with a piece you ruled out
        if key not in seen:
            seen.add(key)
            packages.append(package)
    if talk.get("min_price") is not None:
        packages = [p for p in packages if p["price"] >= float(talk["min_price"])]
    packages = plain_steps(frontier(packages), kind, user_id)
    if packages:
        improved = _second_back(active, offer, talk, packages[-1], user_id)
        if improved:
            packages.append(improved)
    beats = (offer.get("offer_context") or {}).get("beats_refused")
    if beats is not None and player_id == talk["subject_id"]:
        packages = [p for p in packages if p["user_net"] >= float(beats)]  # better than the price you refused
    if talk.get("tough") and len(packages) > 1:
        packages = packages[:-1]  # poor standing: it keeps its best package back
    return _spread(_same_players(packages, kind, user_id), steps)


def _same_players(packages: list[dict[str, Any]], kind: str, user_id: str, *, anchor: int = -1) -> list[dict[str, Any]]:
    """The subject is fixed. Keep the players on the other side of the trade fixed too.
    Anchor on the best attainable terms so a worse opening can't lock out the best deal."""
    def players(package):
        side = _sides(package, user_id)[0 if kind == "sell" else 1]
        return {a["id"] for a in side if a["kind"] == "player"}

    if not packages:
        return []
    core = players(packages[anchor])
    return [p for p in packages if players(p) == core]


def _spread(packages: list[dict[str, Any]], steps: int) -> list[dict[str, Any]]:
    """At most ``steps`` packages, evenly spread, always keeping the first and the last (its best)."""
    steps = max(1, steps)
    if len(packages) <= steps:
        return packages
    if steps == 1:
        return [packages[-1]]
    picks = sorted({round(i * (len(packages) - 1) / (steps - 1)) for i in range(steps)})
    return [packages[i] for i in picks]


def opening_room(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], packages: list[dict[str, Any]],
                 user_id: str, today: str, steps: int) -> list[dict[str, Any]]:
    """Negotiate the price of the same players. Different personnel belong in "anything else?".
    Allow a modest opening ask, never a first thrown in just to have something to walk back."""
    from .trade_counters import COUNTER_GAP, COUNTER_OVERSHOOT
    from .trade_alternatives import asset_round

    # Only create room when the search itself left nothing to negotiate.
    if len(packages) != 1 or steps <= 1:
        return packages
    partner = talk["partner_id"]
    selling = talk["kind"] == "sell"
    yours = "from_assets" if packages[0].get("from_team_id") == user_id else "to_assets"
    theirs = "to_assets" if yours == "from_assets" else "from_assets"
    refused = (offer.get("offer_context") or {}).get("beats_refused")

    def opening(trial: dict[str, Any]) -> dict[str, Any] | None:
        try:
            candidate = fresh_candidate(active, trial, today, _seed(offer))
        except (ValueError, KeyError):
            return None
        if not _accepted_by_partner(candidate, partner):
            return None
        package = _package(candidate, partner, user_id)
        best = packages[-1]
        # A second can be a little larger than the gap. Allow the normal counter
        # tolerance but bound the whole opening loss, including the original deal.
        room = (COUNTER_GAP + COUNTER_OVERSHOOT) * max(1.0, float(best.get("scale") or 1))
        if (package["price"] <= packages[0]["price"] or package["user_net"] >= packages[0]["user_net"]
                or package["user_net"] < max(0, best["user_net"]) - room
                or (refused is not None and package["user_net"] < float(refused))):
            return None
        return package

    used = {a.get("id") for key in ("from_assets", "to_assets") for a in packages[0].get(key) or []}
    if selling and talk.get("unwanted"):
        from .trade_alternatives import excluded_pick_ids
        used |= excluded_pick_ids(active, user_id, talk["unwanted"])  # picks you said you'd rather keep
    # When paying for your player, they can hold back a second to start. Never pull a player
    # or a first out of the return, or ask for picks to cross in both directions as padding.
    own = packages[0][theirs]
    if not selling:
        for asset in own:
            if len(own) > 1 and asset_round(active, asset) == "pick:2":
                trial = deepcopy_package(packages[0])
                trial[theirs] = [a for a in own if a["id"] != asset["id"]]
                first = opening(trial)
                if first:
                    return [first, *packages]
    if any(a["kind"] != "player" for a in own) or packages[0]["user_net"] <= -COUNTER_GAP:
        return packages
    picks = [p for p in _available_seconds(active, user_id, today) if p["id"] not in used]
    for pick in picks[:OPENING_PICK_TRIES]:
        trial = deepcopy_package(packages[0])
        trial[yours].append({"kind": "pick", "id": pick["id"]})
        first = opening(trial)
        if first:
            return [first, *packages]
    return packages


def plain_steps(packages: list[dict[str, Any]], kind: str, user_id: str) -> list[dict[str, Any]]:
    """No step that reads as going backwards: talking a price down never brings back the same ask plus more, and
    talking an offer up never drops a piece from it, whatever the values say."""
    giver_is_user = kind == "sell"
    out: list[dict[str, Any]] = []
    shown: list[set] = []
    for package in packages:
        side = "from_assets" if (package.get("from_team_id") == user_id) == giver_is_user else "to_assets"
        pieces = {a.get("id") for a in package.get(side) or []}
        if any(pieces > earlier if giver_is_user else pieces < earlier for earlier in shown):
            continue
        shown.append(pieces)
        out.append(package)
    return out


def frontier(packages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The packages a real negotiation moves along: each one the AI team likes less and you like more than the one
    before it (a package worse for both sides than another is never offered). Ordered from its first offer to its
    best. Your side is the engine's own view of the deal for your team."""
    ordered = sorted(packages, key=lambda p: (-p["price"], -p["user_net"]))
    out: list[dict[str, Any]] = []
    for package in ordered:
        if out and package["user_net"] <= out[-1]["user_net"]:
            continue  # it costs the AI less but gives you no more than its last offer: skipped
        out.append(package)
    return out


def asks_allowed(active: dict[str, Any], offer: dict[str, Any], partner: str) -> int:
    """The office's patience as a count of asks for more: its counter count in the trade window (1 to 4), or none when
    the offer is already final (it arrived on deadline day, or the talks already reached its final offer) or is a
    premium for a player you took off the market. A new round of offers uses ``round_asks``."""
    context = offer.get("offer_context") or {}
    if context.get("final_offer") or context.get("premium_for_off_market"):
        return 0
    from .trade_counters import counter_round_limit
    return counter_round_limit(active, partner, 0)


def package_words(active: dict[str, Any], package: dict[str, Any], side_team: str) -> str:
    """The assets one team sends in a package, in short words: 'Peyton Watson and a 2028 first-round pick'."""
    from .trade_counters import _words
    assets = package["from_assets"] if package.get("from_team_id") == side_team else package["to_assets"]
    words = [_words(active, a) for a in assets]
    if not words:
        return "nothing"
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"


def _multi_words(active: dict[str, Any], package: dict[str, Any], user_id: str) -> tuple[str, str]:
    """What you get and what you send in a three-team package, in short words."""
    from .trade_counters import _words
    get = [_words(active, a) for leg in package.get("transfers") or [] if leg.get("to_team_id") == user_id
           for a in leg.get("assets") or []]
    give = [_words(active, a) for leg in package.get("transfers") or [] if leg.get("from_team_id") == user_id
            for a in leg.get("assets") or []]
    join = lambda words: "nothing" if not words else words[0] if len(words) == 1 else (
        f"{', '.join(words[:-1])} and {words[-1]}")
    return join(get), join(give) if give else ""


def _pick_change(active: dict[str, Any], partner: str, before: dict[str, Any],
                 after: dict[str, Any]) -> str | None:
    """Say what moved instead of reading out both rosters again. The current deal shows every asset."""
    from .trade_counters import _words

    def pick(a):
        row = _tx().pick_by_id(active, a["id"]) or {}
        origin = row.get("original_team_id")
        if not origin:
            return _words(active, a)
        user = before["to_team_id"] if before["from_team_id"] == partner else before["from_team_id"]
        owner = "our" if origin == partner else "your" if origin == user else f"{_abbrev(active, origin)}'s"
        return f"{owner} {_words(active, a).removeprefix('a ')}"

    changes = []
    for old, new in zip(_sides(before, partner), _sides(after, partner)):
        removed = [a for a in old if not any(b["id"] == a["id"] for b in new)]
        added = [a for a in new if not any(b["id"] == a["id"] for b in old)]
        if any(a["kind"] != "pick" for a in removed + added) or len(removed) > 1 or len(added) > 1:
            return None
        changes.append((removed, added))
    (kept, give), (drop, want) = changes
    if give and not drop and not want:
        if kept:
            return f"We can send {pick(give[0])} instead of {pick(kept[0])}."
        return f"We'll include {pick(give[0])}."
    if drop and not give and not kept:
        if want:
            return f"We'd take {pick(want[0])} instead of {pick(drop[0])}."
        if len(_sides(after, partner)[1]) > 1:
            return f"You can keep {pick(drop[0])}."
    return None


def _offer_line(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], *, best: bool,
                user_id: str | None = None) -> str:
    return _offer_sentence(active, talk, package, best=best, user_id=user_id).replace("Jr..", "Jr.")


def _offer_sentence(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], *, best: bool,
                    user_id: str | None = None) -> str:
    partner = talk["partner_id"]
    if talk["kind"] == "multi":
        get, give = _multi_words(active, package, user_id or "")
        lead = "Our best: you'd get" if best else "You'd get"
        return f"{lead} {get}" + (f" and send {give}." if give else ".")
    if talk["kind"] == "buy":
        from .trade_counters import _words
        name = _name(active, talk["chosen"])
        lead = "Our best for" if best else "For"
        user = package["from_team_id"] if package.get("from_team_id") != partner else package["to_team_id"]
        mine = package["from_assets"] if package.get("from_team_id") == user else package["to_assets"]
        extras = [_words(active, a) for a in mine if a.get("id") != (talk.get("chosen") or talk.get("subject_id"))]
        what = _name_list([name] + extras, "and") if extras else name
        return f"{lead} {what}: {package_words(active, package, partner)}."
    user = package["to_team_id"] if package.get("from_team_id") == partner else package["from_team_id"]
    name = package_words(active, package, partner)
    if best:
        return f"Our lowest price for {name}: {package_words(active, package, user)}."
    return f"For {name} we'd want {package_words(active, package, user)}."


FINAL_WHY = {
    "asked": "That's as far as we go.",                     # you asked for its best
    "patience": "We've gone back and forth enough.",        # its patience ran out before its best
    "premium": "That's already a premium for a player you took off the market.",
}


def _value_words(talk: dict[str, Any]) -> str:
    """Why its best is its best: one step more and its own check says no."""
    return ("We can't go any lower and still make it work for us." if talk.get("kind") == "sell"
            else "We can't add any more and still make it work for us.")


def _answer_words(final: dict[str, Any]) -> str:
    when = _short_date(final["respond_by"])
    cause = final.get("cause")
    if cause == "deadline_day":
        return "It's deadline day: answer today."
    if cause == "deadline_week":
        return f"The deadline is close: answer by {when}."
    if cause == "impatient":
        return f"We don't drag talks out: answer by {when}."
    return f"It's final: answer by {when}."


def _final_words(offer: dict[str, Any], talk: dict[str, Any] | None = None, *, again: bool = False) -> str:
    """What follows a final offer: why it is final (``final_why``) and, when the office wants a quick answer, by when."""
    final = (offer.get("offer_context") or {}).get("final_offer") or {}
    when = final.get("respond_by")
    if again:
        return f" It's final: answer by {_short_date(when)}." if when else ""
    why = (talk or {}).get("final_why")
    reason = _value_words(talk or {}) if why == "value" else FINAL_WHY.get(why, "" if when else FINAL_WHY["asked"])
    if why == "patience" and final.get("cause") in {"impatient", "deadline_week", "deadline_day"}:
        reason = ""  # its answer-by words already say why it stops here
    parts = [reason, _answer_words(final) if when else ""]
    return "".join(f" {part}" for part in parts if part)


def _make_final(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], why: str, today: str) -> None:
    """The offer on the table is now its final one, for a stated reason: 'value' (one step more and its own check says
    no), 'patience' (its asks ran out before its best), 'asked' (you asked for its best), 'deadline' (deadline day,
    or an offer final on arrival), 'premium'. An office that wants a quick answer (impatient, or deadline week) puts
    an answer-by day on the offer (``trade_market.final_terms``); an unanswered one lapses."""
    talk.update(final=True, asks_left=0, final_why=why)
    context = offer.setdefault("offer_context", {})
    if context.get("final_offer") or context.get("premium_for_off_market"):
        return
    from .trade_market import final_terms
    partner = talk["partner_id"]
    terms = final_terms(partner, _abbrev(active, partner), _office_trait(active, partner, "patience"), today)
    if terms:
        context["final_offer"] = {**terms, "made_in_talks": True}


def _new_round(offer: dict[str, Any], talk: dict[str, Any]) -> None:
    """A new round of offers (another player, or back to its question): an answer-by day its own final offer set in
    these talks no longer applies."""
    talk.pop("final_why", None)
    context = offer.get("offer_context") or {}
    if (context.get("final_offer") or {}).get("made_in_talks"):
        context.pop("final_offer", None)


def round_asks(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
               today: str) -> int:
    """How many times you can ask for more in a new round of offers (its first price, or a new price after a call
    back or your own offer): its patience (``asks_allowed``), fewer for poor standing with this GM, at most
    DEADLINE_WEEK_ASKS in deadline week, and never none (user 2026-12-10: "Still every time in negotiations on the
    first round I am getting that it's the final offer"). None only at a hard end: trade deadline day, an offer that
    arrived final, or a premium offer (final as made)."""
    if _deadline_day(today) or asks_allowed(active, offer, talk["partner_id"]) <= 0:
        return 0
    asks = _comfort(active, save, offer, talk, today)
    if deadline_week(today):
        asks = min(asks, DEADLINE_WEEK_ASKS)
    return max(1, asks)


def _hard_why(offer: dict[str, Any]) -> str:
    return "premium" if (offer.get("offer_context") or {}).get("premium_for_off_market") else "deadline"


def _short_date(day: str) -> str:
    try:
        value = date.fromisoformat(str(day)[:10])
    except ValueError:
        return str(day)
    return f"{value.strftime('%b')} {value.day}"


# ------------------------------------------------------------------------------------------------ three-team steps


def _multi_accepted(active: dict[str, Any], offer: dict[str, Any], candidate: dict[str, Any] | None) -> bool:
    """The deal's own acceptance rule: the bounded rule it was made under (salary-for-picks and deals with joining
    teams), else every AI team accepting outright."""
    from .trade_alternatives import deal_accepts
    return deal_accepts(active, offer, candidate)


def _multi_package(active: dict[str, Any], candidate: dict[str, Any], partner: str, user_id: str,
                   offer: dict[str, Any]) -> dict[str, Any]:
    import json
    proposal = candidate.get("proposal") or {}
    stored = json.loads(json.dumps(candidate))
    for key in ("bounded_ai_acceptance", "joiner_team_ids", "trade_reasons", "search_route", "target_source"):
        if key in offer and key not in stored:
            stored[key] = offer[key]
    return {"id": proposal.get("id"), "transfers": [{"from_team_id": leg.get("from_team_id"),
                                                     "to_team_id": leg.get("to_team_id"),
                                                     "assets": _specs(leg.get("assets"))}
                                                    for leg in proposal.get("transfers") or []],
            "price": round(partner_price(candidate, partner), 2), "user_net": round(_user_net(candidate, user_id), 2),
            "candidate": stored}


def multi_candidate(offer: dict[str, Any], package: dict[str, Any]) -> dict[str, Any]:
    """The candidate behind a three-team package (the offer itself for its first package)."""
    if package.get("id") == (offer.get("proposal") or {}).get("id") or not package.get("candidate"):
        return offer
    return package["candidate"]


def _multi_next(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], user_id: str,
                today: str) -> dict[str, Any] | None:
    """Its next step in a three-team deal: the paying team adds its cheapest second-round pick, if the deal's own
    rule still accepts it."""
    tx = _tx()
    from .multi_team_trades import evaluate_multi_team_trade
    partner = talk["partner_id"]
    last = talk["ladder"][-1]
    legs = [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
             "assets": [{"kind": a["kind"], "value": a["id"]} for a in leg["assets"]]} for leg in last["transfers"]]
    used = {f"{a['kind']}:{a['value']}" for leg in legs for a in leg["assets"]}
    from .trade_alternatives import excluded_pick_ids, part_key
    ruled_out = excluded_pick_ids(active, partner, (talk.get("unwanted_parts") or {}).get(part_key(partner, user_id)))
    picks = sorted((p for p in tx.tradeable_picks_for_team(active, partner)
                    if int(p.get("round") or 0) == 2 and f"pick:{p['id']}" not in used and p["id"] not in ruled_out),
                   key=lambda p: (tx.pick_asset_value(p, "neutral"), p["id"]))
    if not picks:
        return None
    leg = next((leg for leg in legs if leg["from_team_id"] == partner and leg["to_team_id"] == user_id), None)
    if leg is None:
        leg = {"from_team_id": partner, "to_team_id": user_id, "assets": []}
        legs.append(leg)
    leg["assets"].append({"kind": "pick", "value": picks[0]["id"]})
    try:
        result = evaluate_multi_team_trade(active, legs, pick_rules=offer.get("pick_rules"), seed=_seed(offer),
                                           date=today, include_presentation=False, search_only=True)
    except (ValueError, KeyError, TypeError):
        return None
    if not _multi_accepted(active, offer, result):
        return None
    return _multi_package(active, result, partner, user_id, offer)


# ------------------------------------------------------------------------------------------------ moves


class TalkError(ValueError):
    pass


def _open(talk: dict[str, Any]) -> None:
    if talk.get("stage") == "over":
        raise TalkError("These talks are over.")


def _roll(offer: dict[str, Any], what: str) -> float:
    """A fixed number in [0, 1) for this talk and this moment (no game dice: the same answer every time)."""
    key = f"{what}|{(offer.get('proposal') or {}).get('id') or offer.get('id') or 'talk'}"
    return (zlib.crc32(key.encode()) % 10000) / 10000.0


def _office_trait(active: dict[str, Any], team_id: str, trait: str) -> float:
    from .front_office import office
    row = office(active, team_id) or {}
    return float(row.get(trait) if row.get(trait) is not None else 50.0)


def hold_chance(active: dict[str, Any], team_id: str) -> float:
    """How often an ask within its comfort is met with 'we like where we are': savvy offices hold more."""
    (low_savvy, low), (high_savvy, high) = HOLD_SAVVY
    savvy = _office_trait(active, team_id, "savvy")
    share = (savvy - low_savvy) / (high_savvy - low_savvy)
    return round(max(low, min(high, low + share * (high - low))), 3)


def walk_out_chance(active: dict[str, Any], team_id: str, presses: int) -> float:
    """The chance the GM ends the talks when you press after its last offer: rises with each press, sooner for an
    impatient office."""
    base = WALK_OUT[min(max(presses, 1), len(WALK_OUT)) - 1]
    patience = _office_trait(active, team_id, "patience")
    return round(max(0.0, min(1.0, base + (50.0 - patience) / 250.0)), 3)


def _holds(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any]) -> bool:
    return _roll(offer, f"hold|{talk.get('asks_used', 0)}") < hold_chance(active, talk["partner_id"])


def _walks_out(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any]) -> bool:
    presses = int(talk.get("presses") or 0)
    return _roll(offer, f"walk|{presses}") < walk_out_chance(active, talk["partner_id"], presses)


def _standing(save: dict[str, Any], team_id: str, today: str) -> float:
    from .trade_standing import standing
    try:
        return standing(save, team_id, today)
    except Exception:  # noqa: BLE001 - a save without a ledger or records: neutral
        return 0.0


# PASS3-1214: what a move in talks did to your standing with that GM, said once, in the conversation, only when it
# changed (trade_standing.change logs every change with its reason). The chip beside the team still shows the felt word
# with its reasons on hover; this says what just happened and what it now costs you.
STANDING_WHY_WORDS = {
    "pressed for more after a final offer": "you pressed after his final offer",
    "pressed for something else after a final offer": "you pressed for something else after his final offer",
    "talks ended over pressing": "he ended the talks over it",
    "walked away after asking for more": "you walked away after making him work",
    "lowball offers": "another lowball offer this month",
    "talks ended over lowball offers": "he ended the talks over it",
    "called again about a player it said is not available": "you called again about a player he said is not available",
}
# What each level costs you in dealings with that GM, from the top (trade_standing: call_chance, patience_cut,
# holds_back_best, price_premium).
STANDING_EFFECTS = ((0.0, "he'll call you a little less often"), (-6.0, "one ask fewer before his final offer"),
                    (-8.0, "he holds back his best offer and asks a higher price in any deal"),
                    (-15.0, "two asks fewer, and a still higher price in any deal"))


def standing_mark(save: dict[str, Any], team_id: str | None, today: str) -> dict[str, Any]:
    """Where your standing with that GM is now, to compare after a move (``standing_note``)."""
    from . import trade_standing as standing
    try:
        felt = standing.view(save, team_id, today)
    except Exception:  # noqa: BLE001 - a save without GM records or a ledger
        return {"total": 0.0, "words": "Good", "seen": ([], [])}
    return {"total": float(felt["total"]), "words": felt["words"],
            "seen": tuple(_standing_log(save, key) for key in (team_id, None))}


def _standing_log(save: dict[str, Any], team_id: str | None) -> list[dict[str, Any]]:
    from . import trade_standing as standing
    try:
        return list((standing._slot(save, team_id, create=False) or {}).get("log") or [])
    except Exception:  # noqa: BLE001
        return []



def standing_note(save: dict[str, Any], team_id: str | None, abbrev: str, today: str,
                  before: dict[str, Any]) -> str | None:
    """'That cost you with DEN's GM: you pressed after his final offer. Other GMs hear about it too. He's now Cool
    toward you: one ask fewer before his final offer.' None when the move changed nothing."""
    after = standing_mark(save, team_id, today)
    if abs(after["total"] - before["total"]) < 0.05:
        return None
    # The entries this move added (a log entry is never copied, only carried into the new list: trade_standing._move).
    entries = [[e for e in _standing_log(save, key) if not any(e is old for old in seen)]
               for key, seen in zip((team_id, None), before["seen"])]
    gm_why = [STANDING_WHY_WORDS.get(e.get("why"), e.get("why")) for e in entries[0] if float(e.get("delta") or 0) < 0]
    league = any(float(e.get("delta") or 0) < 0 for e in entries[1])
    if after["total"] < before["total"] and gm_why:
        text = f"That cost you with {abbrev}'s GM: {_name_list(list(dict.fromkeys(gm_why)), 'and')}."
        text += " Other GMs hear about it too." if league else ""
        # Calls thin out below zero; each other effect starts at its level (trade_standing: value <= limit).
        crossed = [words for limit, words in STANDING_EFFECTS
                   if (after["total"] < 0.0 <= before["total"] if limit == 0.0
                       else after["total"] <= limit < before["total"])]
        if after["words"] != before["words"]:
            text += f" He's now {after['words']} toward you" + (f": {crossed[-1]}." if crossed else ".")
        elif crossed:
            text += f" From here {crossed[-1]}."
        return text
    if after["words"] != before["words"]:
        return f"{abbrev}'s GM is now {after['words']} toward you."
    return None


def deal_note(save: dict[str, Any], team_id: str | None, abbrev: str, today: str,
              before: dict[str, Any]) -> str | None:
    """After a trade made in talks: how it left that GM, when the deal's grade on the day moved him
    (trade_standing.record_trade_results) or the way he feels about you changed. None otherwise (a completed trade
    always mends a little: not worth a line on its own)."""
    from . import trade_standing as standing
    after = standing_mark(save, team_id, today)
    logs = save.get("transaction_logs") or []
    person = standing._person_for(save, team_id)
    entry = ((person or {}).get(standing.RESULT_KEY) or {}).get(str((logs[-1] if logs else {}).get("id")))
    parts = []
    if entry:
        points, grade = float(entry.get("points") or 0.0), entry.get("grade")
        if points <= -1.0:
            parts.append(f"{abbrev}'s GM feels he got the worse of it ({grade} for his side)")
        elif points > 0 and float(entry.get("tax") or 0.0) >= standing.TAX_DUMP_M:
            parts.append(f"{abbrev}'s GM owes you one: you took about ${float(entry['tax']):.0f}M in tax off his books")
        elif points >= 1.0:
            parts.append(f"{abbrev}'s GM feels he came out ahead ({grade})")
    if after["words"] != before["words"]:
        who = "he" if parts else f"{abbrev}'s GM"
        parts.append(f"{who} is now {after['words']} toward you")
    if not parts:
        return None
    text = "; ".join(parts)
    return text[0].upper() + text[1:] + "."


def shop_min_price(save: dict[str, Any], offer: dict[str, Any], player_id: str) -> float | None:
    """A shopped player: the price an offer must reach to beat the best rival bid (the market's own rule)."""
    if not is_shopping_call(offer) and not is_user_call(offer):
        return None
    from .trade_market import bid_to_beat
    entry = _shopping_entry(save, player_id)
    seller = (offer.get("proposal") or {}).get("from_team_id")
    if entry.get("status") not in {"shopping", "bidding"} or entry.get("seller_id") != seller:
        return None
    return bid_to_beat(entry)


def _rival_line(active, save, player_id):
    from .trade_market import _latest_bid
    bid = _latest_bid(_shopping_entry(save, player_id)) or {}
    team = next((t for t in active.get("teams", []) if t.get("id") == bid.get("leader")), {})
    name = team.get("city") or team.get("abbrev")
    return f"{name} has an offer in." if name else "We have another bid."


def _start_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                 player_id: str, user_id: str, today: str, *, best: bool) -> None:
    from .trade_standing import holds_back_best
    if talk.get("stage") != "offer":
        _new_round(offer, talk)
    value = _standing(save, talk["partner_id"], today)
    asks = round_asks(active, save, offer, talk, today)
    talk["tough"] = holds_back_best(value)
    talk["min_price"] = shop_min_price(save, offer, player_id)
    talk["comfort"] = asks
    name = _name(active, player_id)
    hard = asks == 0  # deadline day, an offer that arrived final, or a premium offer: its best at once
    why = "asked" if best else _hard_why(offer)
    if talk["kind"] == "multi":
        first = _multi_package(active, offer, talk["partner_id"], user_id, offer)
        first["candidate"] = None  # the offer itself
        talk.update(stage="offer", chosen=player_id, ladder=[first], step=0, asks_left=asks, final=False)
        if best:
            while talk["asks_left"] > 0:
                step = _multi_next(active, offer, talk, user_id, today)
                if step is None:
                    break
                talk["ladder"].append(step)
                talk["step"] += 1
                talk["asks_left"] -= 1
        if best or hard:
            _make_final(active, offer, talk, why, today)
        line = _offer_line(active, talk, talk["ladder"][talk["step"]], best=talk["final"], user_id=user_id)
        talk["thread"].append(_line("them", line + (_final_words(offer, talk) if talk["final"] else ""), today))
        return
    if (offer.get("offer_context") or {}).get("premium_for_off_market"):
        packages = [_package(offer, talk["partner_id"], user_id)]  # its premium offer, as made: final
    else:
        steps = 1 if best or hard else asks + 1
        packages = opening_room(active, offer, talk, ladder(active, offer, talk, player_id, user_id, steps),
                                user_id, today, steps)
    if not packages:
        _no_price(active, offer, talk, player_id, today)
        return
    # Even a single package is not final at once: asking for more then hears that it is already its best.
    talk.update(stage="offer", chosen=player_id, ladder=packages, step=0, final=False,
                asks_left=0 if best or hard else min(asks, max(1, len(packages) - 1)))
    if best or hard:
        _make_final(active, offer, talk, why, today)
    line = _offer_line(active, talk, packages[0], best=talk["final"])
    if talk.get("min_price") is not None:
        line = f"{_rival_line(active, save, player_id)} {line}"
    talk["thread"].append(_line("them", line + (_final_words(offer, talk) if talk["final"] else ""), today))


def _no_price(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], player_id: str, today: str) -> None:
    """Its search found no package it would name for this player. That is not the end of the talk (PASS3-1214: on
    the user's Washington career 10 of 22 talks ended this way, right after "hear the offer", most of them because the
    finder read every recently signed contract as untradeable): you can still put your own package on the table, which
    its own unchanged check answers (``_your_offer``), or, buying, ask about the other players it named. The talk waits
    in its build stage with the player, the partner and the direction kept, and every way out stays open."""
    name = _name(active, player_id)
    talk["struck"] = list(talk.get("struck") or []) + ([player_id] if talk["kind"] == "buy" else [])
    talk["options"] = [p for p in talk["options"] if p != player_id] if talk["kind"] == "buy" else talk["options"]
    talk.update(stage="build", chosen=player_id, ladder=[], step=0, asks_left=0, final=False, priced=True, table=None)
    if talk.get("origin") == "call":
        # Your call: it has no price of its own to name, but it still hears what you offer (TALKS-YOU-CALL).
        text = f"Nothing on your roster jumps out at us for {name}. Make us an offer."
    elif talk["kind"] == "buy":
        rest = f" Or would you move {_names(active, talk['options'])}?" if talk["options"] else ""
        text = f"We can't find a package for {name} that works for us. Tell us what you'd want for him.{rest}"
    else:
        rival = " Another team has offered more." if talk.get("min_price") is not None else ""
        text = f"Nothing on your roster jumps out at us for {name}.{rival} Make us an offer."
    talk["thread"].append(_line("them", text, today))


def _close(talk: dict[str, Any], outcome: str) -> None:
    talk.update(stage="over", outcome=outcome)


# ------------------------------------------------------------------------------------------------ one player ruled out
# Pass 4 (C5, docs/agents/tasks/pass4-1214-T.md): a buyer asks about several of your players ("Would you move A, B or
# C?"). When the discussion about one of them fails (you turn down its price or say not right now or untouchable for
# him, its deal on the table falls through, or he leaves your roster), that one player leaves the talk and the team
# asks about the others still worth talking about, instead of the whole talk ending. On the user's Washington career
# two of the five talks a buyer lost this way had other players left (Milwaukee, Oct 8 2033: VanDijk and Jakučionis
# after Fall II's price; Phoenix, Feb 2 2034: González after Jakučionis's). What you said about the player is kept
# (a refused price, not right now, untouchable), and so is what walking away after asking for more cost you.
# Ending the whole talk is its own move ("End talks": ``walk_away`` with ``all``), as are the opener's no's for
# everyone it named and the team's own endings (it walked out over pressing or lowballs, the talk lapsed).


def targets_left(active: dict[str, Any], save: dict[str, Any], talk: dict[str, Any], user_id: str, today: str,
                 without: Any = ()) -> list[str]:
    """The players a buyer asked about that are still worth talking about: not ruled out in this talk, still on your
    roster, not ruled out for this team or the league, and tradeable today (the trade rules' holds)."""
    if talk.get("kind") != "buy" or talk.get("origin") == "premium":
        return []
    gone = set(without) | set(talk.get("struck") or [])
    rest = [p for p in talk.get("options") or [] if p not in gone]
    if not rest:
        return []
    tx, held = _tx(), _unmovable(active, today)
    return [p for p in rest if p not in held and (tx.player_by_id(active, p) or {}).get("team_id") == user_id
            and not not_available(save, talk["partner_id"], p, today)]


def _back_to_the_others(offer: dict[str, Any], talk: dict[str, Any], ruled_out: list[str], rest: list[str]) -> None:
    talk["struck"] = list(dict.fromkeys([*(talk.get("struck") or []), *[p for p in ruled_out if p]]))
    talk["options"] = list(rest)
    _new_round(offer, talk)
    talk.update(stage="opener", chosen=None, ladder=[], step=0, asks_left=0, final=False, table=None)
    talk.pop("priced", None)


def carry_on(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
             ruled_out: Any, user_id: str, today: str) -> str | None:
    """One player ruled out of a buyer's talk about several: the talk goes back to its question about the players
    still worth talking about (``targets_left``). Returns the question ("Would you move B or C?") for the caller to
    put after its own words, or None when no one is left (the caller ends the talk as before)."""
    ruled = [ruled_out] if isinstance(ruled_out, str) or ruled_out is None else list(ruled_out)
    rest = targets_left(active, save, talk, user_id, today, without=ruled)
    if not rest:
        return None
    _back_to_the_others(offer, talk, ruled, rest)
    return f"Would you move {_names(active, rest)}?"


def _ask_more(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
              user_id: str, today: str) -> None:
    """One ask for more. Within its comfort: a step toward its best, or now and then a hold. After its last offer:
    pressing, which never brings more value, costs standing, and may end the talks."""
    from . import trade_standing as standing
    partner, abbrev = talk["partner_id"], _abbrev(active, talk["partner_id"])
    talk["thread"].append(_line("you", "That's too much." if talk["kind"] == "sell" else "You'll have to do better.",
                                today))
    floor = talk.get("min_price")
    if talk["kind"] == "sell" and floor is not None:
        rival = _rival_line(active, save, talk["chosen"])
        if talk["ladder"][talk["step"]]["price"] < floor:
            talk["thread"].append(_line("them", f"{rival} We need a new proposal.", today))
            talk.update(stage="build", ladder=[], priced=True, asks_left=0)
            return
        if not talk["final"] and talk["ladder"][-1]["price"] < floor:
            talk["ladder"] = [p for p in talk["ladder"] if p["price"] >= floor]
            if talk["step"] == len(talk["ladder"]) - 1:
                _make_final(active, offer, talk, "value", today)
                talk["thread"].append(_line("them", f"{rival} Our price stands." +
                                            _final_words(offer, talk, again=True), today))
                return
    at_end = talk["kind"] != "multi" and talk["step"] >= len(talk["ladder"]) - 1
    if talk["final"] or talk["asks_left"] <= 0:
        talk["final"] = True
        talk["presses"] = int(talk.get("presses") or 0) + 1
        standing.change(save, partner, today, gm=standing.PRESS_GM, league=standing.PRESS_LEAGUE,
                        why="pressed for more after a final offer")
        if _walks_out(active, offer, talk):
            standing.change(save, partner, today, gm=standing.WALKED_OUT_GM, why="talks ended over pressing")
            talk["thread"].append(_line("them", f"We've told you that's our best. {abbrev} is moving on.", today))
            _close(talk, "they_walked")
        else:
            talk["thread"].append(_line("them", "That's our best offer." + _final_words(offer, talk, again=True),
                                        today))
        return
    talk["asks_used"] = int(talk.get("asks_used") or 0) + 1
    if at_end:
        # Its price was already the most it gives (a one-step talk): an ask within its patience hears so, at no cost.
        _make_final(active, offer, talk, "value", today)
        lead = (f"That's already our lowest price for {_name(active, talk['chosen'])}." if talk["kind"] == "sell"
                else f"That's already our best for {_name(active, talk['chosen'])}.")
        talk["thread"].append(_line("them", lead + _final_words(offer, talk), today))
        return
    if _holds(active, offer, talk):
        talk["asks_left"] -= 1
        if talk["asks_left"] <= 0:
            _make_final(active, offer, talk, "patience", today)
            talk["thread"].append(_line("them", "We like where we are. That's our best offer." + _final_words(offer, talk),
                                        today))
        else:
            talk["thread"].append(_line("them", "We like where we are.", today))
        return
    if talk["kind"] == "multi":
        step = _multi_next(active, offer, talk, user_id, today)
        if step is None:
            _make_final(active, offer, talk, "value", today)
            talk["thread"].append(_line("them", "That's as far as we go." + _final_words(offer, talk), today))
            return
        talk["ladder"].append(step)
    talk["step"] += 1
    talk["asks_left"] -= 1
    at_best = talk["kind"] != "multi" and talk["step"] >= len(talk["ladder"]) - 1
    last = talk["asks_left"] <= 0 or at_best
    if last:
        _make_final(active, offer, talk, "value" if at_best else "patience", today)
    package = talk["ladder"][talk["step"]]
    line = None if talk["kind"] == "multi" else _pick_change(active, partner, talk["ladder"][talk["step"] - 1], package)
    line = line or _offer_line(active, talk, package, best=last, user_id=user_id)
    talk["thread"].append(_line("them", line + (_final_words(offer, talk) if last else ""), today))


def can_ask_else(talk: dict[str, Any]) -> bool:
    """'Anything else?' is open on a package on the table from the team's own ladder: its offer for your player (you
    mark what you don't want back), its price for its player (you mark what of yours you'd rather keep), or a
    three-team deal (one team's part at a time). Not your own package or its counter to it, and not a premium offer,
    which is final as made."""
    return (talk.get("kind") in {"buy", "sell", "multi"} and talk.get("stage") == "offer" and not talk.get("table")
            and talk.get("origin") != "premium" and bool(talk.get("ladder")))


MULTI_FLAGS = ("bounded_ai_acceptance", "joiner_team_ids", "pick_rules")


def _else_ask_words(active: dict[str, Any], talk: dict[str, Any], names: str, asking: str, asked: str) -> str:
    if asking == "theirs":
        lead = f"Close, but we're not interested in {names}."
        return f"{lead} Is there anything else?" if talk["kind"] == "multi" else f"{lead} Do you have anything else?"
    who = "you" if asked == talk["partner_id"] else _abbrev(active, asked)
    return f"Close, but we'd rather keep {names}. Would {who} take anything else?"


def _else_none_words(active: dict[str, Any], talk: dict[str, Any], asked: str, asking: str) -> str:
    """Its plain no (the first sentence; what follows says whether its offer is now final)."""
    if talk["kind"] == "sell":
        return "Nothing else of yours works for us at that value."
    if talk["kind"] == "multi":
        us = asked == talk["partner_id"]
        if asking == "yours":
            return f"Nothing else of yours works for {'us' if us else _abbrev(active, asked)} at that value."
        who = "We don't" if us else f"{_abbrev(active, asked)} doesn't"
        return f"{who} have anything else that works at that value."
    return "We don't have anything else that works for us at that value."


def _else_stands_words(talk: dict[str, Any], newly_final: bool) -> str:
    if talk["kind"] == "sell":
        return " That's our lowest price." if newly_final else " Our price stands."
    if talk["kind"] == "multi":
        return " That's as far as we go." if newly_final else " The deal stands."
    return " That offer is our best." if newly_final else " Our offer stands."


def _anything_else(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                   payload: dict[str, Any], user_id: str, today: str) -> None:
    """'Close, but we're not interested in X. Do you have anything else?' (TRADE-ANYTHING-ELSE, trade_alternatives).

    Selling your player you mark pieces it sends; buying its player, pieces of yours it asked for
    (ANYTHING-ELSE-EVERYWHERE); in a three-team deal, one team's part: what it sends you or what you send it. The
    player the talk is about is never one of them.

    It costs one of the office's asks for more, like asking for more: within its patience it is free, after its final
    offer it is pressing (standing, and the GM may end the talks). The team searches again with the pieces you ruled
    out (and new picks of their rounds) left out and answers with the package it values about the same as the one on
    the table (its own price within ALT_BAND), or says it has nothing else and its offer stands. The pieces stay out
    for the rest of the talk: the steps toward its best that follow are rebuilt without them."""
    from . import trade_alternatives as alt
    from . import trade_standing as standing
    from .trade_counters import _words
    partner, abbrev = talk["partner_id"], _abbrev(active, talk["partner_id"])
    package = current_package(talk)
    if package is None:
        raise TalkError("There is no offer on the table yet.")
    kind = talk["kind"]
    subject = str(talk.get("chosen") or talk.get("subject_id") or "")
    wanted = {str(i) for i in payload.get("unwanted") or []} - {subject}
    if kind == "multi":
        current = multi_candidate(offer, package)
        try:
            part = alt.part_of(current.get("proposal") or {}, wanted, user_id)
        except ValueError as exc:
            raise TalkError(str(exc)) from exc
        asking, asked, side = part["asking"], part["asked"], part["assets"]
    else:
        theirs, yours = _sides(package, partner)
        asking, asked = ("theirs" if kind == "buy" else "yours"), partner
        side = theirs if asking == "theirs" else yours
    marked = [a for a in side if str(a.get("id")) in wanted]
    if not marked:
        raise TalkError("Pick what you don't want from their side." if asking == "theirs"
                        else "Pick what of yours you'd rather keep.")
    names = _name_list([_words(active, a) for a in marked], "or" if asking == "theirs" else "and")
    talk["thread"].append(_line("you", _else_ask_words(active, talk, names, asking, asked), today))
    pressing = bool(talk["final"]) or int(talk.get("asks_left") or 0) <= 0
    if pressing:
        talk["final"] = True
        talk["presses"] = int(talk.get("presses") or 0) + 1
        standing.change(save, partner, today, gm=standing.PRESS_GM, league=standing.PRESS_LEAGUE,
                        why="pressed for something else after a final offer")
        if _walks_out(active, offer, talk):
            standing.change(save, partner, today, gm=standing.WALKED_OUT_GM, why="talks ended over pressing")
            talk["thread"].append(_line("them", f"We've told you that's our best. {abbrev} is moving on.", today))
            _close(talk, "they_walked")
            return
    else:
        talk["asks_used"] = int(talk.get("asks_used") or 0) + 1
        talk["asks_left"] = int(talk["asks_left"]) - 1
    newly_final = not pressing and talk["asks_left"] <= 0
    marked_ids = [str(a.get("id")) for a in marked]
    if kind == "multi":
        found = _else_multi(active, offer, talk, package, current, part, user_id, today)
    else:
        found = _else_two_team(active, offer, talk, package, asking, side, marked_ids, user_id, today)
    if found is None:
        text = _else_none_words(active, talk, asked, asking)
        if newly_final:
            _make_final(active, offer, talk, "patience", today)
            text += _else_stands_words(talk, True) + _final_words(offer, talk)
        else:
            text += _else_stands_words(talk, False) + (_final_words(offer, talk, again=True) if pressing else "")
        talk["thread"].append(_line("them", text, today))
        return
    if newly_final:
        _make_final(active, offer, talk, "patience", today)
    if kind == "multi":
        line = _else_multi_line(active, talk, found, part, names, user_id)
    else:
        line = _else_line(active, talk, found, names, user_id)
    talk["thread"].append(_line("them", line + (_final_words(offer, talk) if newly_final
                                                else _final_words(offer, talk, again=True) if pressing else ""), today))


def _else_two_team(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], package: dict[str, Any],
                   asking: str, side: list[dict[str, Any]], marked_ids: list[str], user_id: str,
                   today: str | None = None) -> dict[str, Any] | None:
    """A two-team talk's answer: the package it now offers (set on the talk, with the rest of its way toward its best
    rebuilt without the pieces you ruled out), or None (nothing else at that value). PASS3-1214: when the finder has
    nothing in the band, the marked pieces swapped directly (``trade_alternatives.swap_candidates``) are tried too."""
    from . import trade_alternatives as alt
    partner = talk["partner_id"]
    theirs, yours = _sides(package, partner)
    rule = alt.exclusion(active, side, marked_ids, talk.get("unwanted"))
    fixed_key = "yours" if asking == "theirs" else "theirs"
    fixed = yours if asking == "theirs" else theirs
    beats = (offer.get("offer_context") or {}).get("beats_refused")
    width = alt.ALT_BAND * max(1.0, float(package.get("scale") or 1.0))

    def answer(candidates: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
        rows = []
        for candidate in candidates:
            if not _accepted_by_partner(candidate, partner):
                continue
            found = _package(candidate, partner, user_id)
            found_theirs, found_yours = _sides(found, partner)
            rows.append({"price": found["price"], "user_net": found["user_net"], "theirs": found_theirs,
                         "yours": found_yours, "item": found})
        if talk.get("min_price") is not None:
            rows = [r for r in rows if r["price"] >= float(talk["min_price"])]  # a shopped player: still beats the rival bid
        if beats is not None and (talk.get("chosen") or talk["subject_id"]) == talk["subject_id"]:
            rows = [r for r in rows if r["user_net"] >= float(beats)]  # still better than the price you refused
        return rows, alt.nearest(active, rows, theirs=theirs, yours=yours, base_price=float(package.get("price") or 0.0),
                                 base_user=float(package.get("user_net") or 0.0), width=width, rule=rule, asking=asking)

    rows, row = answer(alt.search(active, _abbrev(active, user_id), fixed, _abbrev(active, partner), rule,
                                  _seed(offer), asking=asking))
    if row is None and today:
        sender = partner if asking == "theirs" else user_id
        rows, row = answer(alt.swap_candidates(active, package, sender, marked_ids, rule, seed=_seed(offer), date=today,
                                               user_id=user_id))
    if row is None:
        return None
    talk["unwanted"] = rule
    choice = row["item"]
    # The rest of the way toward its best, from the same search, without the pieces you ruled out: packages the team
    # likes less and you like more than this one (``ask_more`` moves along them).
    rest = [r["item"] for r in rows if r["item"] is not choice
            and float(r["item"]["price"]) < float(choice["price"]) and float(r["item"]["user_net"]) > float(choice["user_net"])
            and not alt.breaks_rule(active, r[asking], rule) and alt._same_side(r[fixed_key], fixed)]
    rest = frontier(rest)
    if talk.get("tough") and rest:
        rest = rest[:-1]  # poor standing: it keeps its best package back
    # "Anything else?" chose new players. Further price moves should keep that choice.
    steps = plain_steps(_same_players([choice] + rest, talk["kind"], user_id, anchor=0), talk["kind"], user_id)
    talk["ladder"] = [steps[0]] + (_spread(steps[1:], max(0, int(talk["asks_left"]))) if talk["asks_left"] > 0 else [])
    talk["step"] = 0
    return choice


def _else_multi(active: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], package: dict[str, Any],
                current: dict[str, Any], part: dict[str, Any], user_id: str, today: str) -> dict[str, Any] | None:
    """A three-team talk's answer: the deal with the asked team's part rebuilt (``trade_alternatives.multi_rows``),
    accepted under the deal's own rule and about the same value to that team, or None. Asking for more afterwards
    adds the paying team's seconds as before, never one you ruled out."""
    import json
    from . import trade_alternatives as alt
    partner = talk["partner_id"]
    key = alt.part_key(part["sender"], part["receiver"])
    parts = dict(talk.get("unwanted_parts") or {})
    rule = alt.exclusion(active, part["assets"], part["marked"], parts.get(key))
    deal = {**{k: json.loads(json.dumps(offer[k])) for k in MULTI_FLAGS if k in offer},
            "proposal": current.get("proposal") or {}}
    league = {**active, "_human_team_ids": sorted(set(active.get("_human_team_ids") or []) | {user_id})}
    rows = alt.multi_rows(league, deal, part, rule, user_id, seed=_seed(offer), date=today)
    legs = alt.proposal_legs(current.get("proposal") or {})
    old_fixed = [a for leg in legs if (leg["from_team_id"], leg["to_team_id"]) != (part["sender"], part["receiver"])
                 for a in leg["assets"]]
    row = alt.nearest_row(active, rows, old_moving=part["assets"], old_fixed=old_fixed,
                          base_price=alt.price(current, part["asked"]), base_user=float(package.get("user_net") or 0.0),
                          width=alt.band(current, part["asked"]), rule=rule)
    if row is None:
        return None
    parts[key] = rule
    talk["unwanted_parts"] = parts
    choice = _multi_package(active, row["item"], partner, user_id, offer)
    talk["ladder"] = [choice]
    talk["step"] = 0
    return choice


def _else_line(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], names: str, user_id: str) -> str:
    """'Without Jamal Shead, we could do Gradey Dick and a 2029 first-round pick for Justin Champagnie.' Buying:
    'Instead of Bilal Coulibaly, we'd take Kyshawn George and a 2030 second-round pick for Herbert Jones.'"""
    from .trade_counters import _words
    partner = talk["partner_id"]
    subject = talk.get("chosen") or talk.get("subject_id")
    if talk["kind"] == "sell":
        user = package["to_team_id"] if package.get("from_team_id") == partner else package["from_team_id"]
        wants = package_words(active, package, user)
        name = package_words(active, package, partner)
        if talk.get("final"):
            return f"Instead of {names}, our lowest price for {name} is {wants}.".replace("Jr..", "Jr.")
        return f"Instead of {names}, we'd take {wants} for {name}.".replace("Jr..", "Jr.")
    _, yours = _sides(package, partner)
    extras = [_words(active, a) for a in yours if a.get("id") != subject]
    what = _name_list([_name(active, subject)] + extras, "and")
    gives = package_words(active, package, partner)
    if talk.get("final"):
        return f"Without {names}, our best for {what} is {gives}.".replace("Jr..", "Jr.")
    return f"Without {names}, we could do {gives} for {what}.".replace("Jr..", "Jr.")


def _else_multi_line(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], part: dict[str, Any],
                     names: str, user_id: str) -> str:
    """'Without Herbert Jones, NYK could send Saddiq Bey.' / 'Instead of a 2029 second-round pick, we'd take Kyle
    Anderson.' (the asked team's whole part as it now stands)."""
    from .trade_counters import _words
    asked = part["asked"]
    pieces = [_words(active, a) for leg in package.get("transfers") or []
              if (leg.get("from_team_id"), leg.get("to_team_id")) == (part["sender"], part["receiver"])
              for a in leg.get("assets") or []]
    what = _name_list(pieces, "and") or "nothing"
    we = asked == talk["partner_id"]
    if part["asking"] == "theirs":
        who = "we" if we else _abbrev(active, asked)
        line = f"Without {names}, {who} could send {what}."
    else:
        who = "we'd" if we else f"{_abbrev(active, asked)} would"
        line = f"Instead of {names}, {who} take {what}."
    return line.replace("Jr..", "Jr.")


def act(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], move: str, payload: dict[str, Any],
        user_id: str, today: str) -> dict[str, Any]:
    """Apply one of your moves to the talk on ``offer`` (stored on the offer as ``talk``) and return the talk. Moves:
    ask_about (player_id), best_offer (player_id, optional), ask_more, anything_else (unwanted: ids of the pieces you
    rule out: what it sends you, or, buying, what of yours it asked for; in a three-team deal one team's part),
    not_available (player_id, or all; scope 'team' or 'league'), not_now, walk_away (from a
    price: it is too low). Accepting runs in app_actions (it needs the league to run the trade)."""
    from . import trade_standing as standing
    talk = offer.get("talk") or new_talk(active, save, offer, user_id, today)
    if talk is None:
        raise TalkError("This offer is not a conversation.")
    _open(talk)
    talk.pop("called_back", None)  # TALKS-CALLBACK: you answered its call ...
    talk.pop("thinking", None)     # ... and a new move replaces what it was thinking over
    partner = talk["partner_id"]
    abbrev = _abbrev(active, partner)
    before = standing_mark(save, partner, today)  # PASS3-1214: what this move does to your standing, said if it changes
    player_id = str(payload.get("player_id") or "") or None
    if (is_shopping_call(offer) or is_user_call(offer)) and move in {"ask_more", "anything_else", "make_offer"}:
        talk["min_price"] = shop_min_price(save, offer, talk.get("chosen") or talk["subject_id"])
    if move in {"ask_about", "best_offer"}:
        named = player_id
        player_id = player_id or talk.get("chosen") or talk["subject_id"]
        if not named and player_id not in talk["options"] and talk["options"]:
            player_id = talk["options"][0]  # "its best offer" after the player it first asked about was ruled out
        if player_id not in talk["options"]:
            raise TalkError("That player is not part of these talks.")
        if move == "best_offer":
            talk["thread"].append(_line("you", "Just send your best offer.", today))
        elif talk["kind"] == "buy":
            talk["thread"].append(_line("you", f"What would you give for {_name(active, player_id)}?", today))
        else:
            talk["thread"].append(_line("you", "What are the terms?" if talk["kind"] == "multi"
                                        else "What would it take?", today))
        _start_offer(active, save, offer, talk, player_id, user_id, today, best=move == "best_offer")
    elif move == "ask_more":
        if talk["stage"] != "offer":
            raise TalkError("There is no offer on the table yet.")
        if talk.get("table"):
            raise TalkError("Change your offer instead.")
        _ask_more(active, save, offer, talk, user_id, today)
    elif move == "anything_else":
        if not can_ask_else(talk):
            raise TalkError("There is no offer of theirs on the table to ask about.")
        _anything_else(active, save, offer, talk, payload, user_id, today)
    elif move == "make_offer" and talk["kind"] == "offer":
        if talk["stage"] not in {"build", "offer"} or not can_counter(talk):
            raise TalkError("You can't change this offer here.")
        from .trade_offers import reoffer
        reoffer(active, save, offer, talk, payload, user_id, today)
    elif move == "walk_away" and talk["kind"] == "offer":
        from .trade_offers import withdraw
        withdraw(active, save, offer, talk, today)
    elif talk["kind"] == "offer":
        raise TalkError("That move is not part of your offer talks.")
    elif move == "make_offer":
        if talk["stage"] not in {"build", "offer"} or not can_counter(talk):
            raise TalkError("You can't make your own offer in these talks.")
        _talk_offer(active, save, offer, talk, payload, user_id, today)
    elif move == "not_now" and talk["kind"] == "buy":
        ids = list(talk["options"]) if talk["stage"] == "opener" else [talk.get("chosen") or talk["subject_id"]]
        remember_not_available(save, partner, ids, today)
        talk["thread"].append(_line("you", "Not right now.", today))
        # Pass 4: not right now for the one player it priced; the others it named are still worth talking about.
        ask = carry_on(active, save, offer, talk, ids, user_id, today) if talk["stage"] != "opener" else None
        if ask:
            talk["thread"].append(_line("them", f"Understood. We'll check back on {_name(active, ids[0])} in a couple "
                                                f"of months. {ask}", today))
        else:
            talk["thread"].append(_line("them", "Understood. We'll check back in a couple of months.", today))
            _close(talk, "not_now")
    elif move == "not_available" and talk["kind"] in {"sell", "multi"}:
        if talk["kind"] == "multi":
            remember_refused_deal(save, offer, today)
        if talk["kind"] == "sell" and talk.get("origin") != "call":
            remember_not_available(save, partner, [talk["subject_id"]], today)
        talk["thread"].append(_line("you", "Not interested.", today))
        talk["thread"].append(_line("them", "Understood. We won't ask again for a while." if talk["kind"] == "sell"
                                    else "Understood.", today))
        _close(talk, "not_available")
    elif move == "not_available":
        league_wide = payload.get("scope") == "league"
        everyone = payload.get("all") or (talk["stage"] == "opener" and not player_id)
        ids = list(talk["options"]) if everyone else [player_id or talk.get("chosen") or talk["subject_id"]]
        remember_not_available(save, partner, ids, today, league_wide=league_wide)
        names = _names(active, ids, "and")
        verb = "is" if len(ids) == 1 else "are"
        talk["thread"].append(_line("you", f"{names} {verb} off the market." if league_wide
                                    else f"{names} {verb} not available.", today))
        ask = carry_on(active, save, offer, talk, ids, user_id, today)  # the others still worth talking about
        if ask:
            talk["thread"].append(_line("them", f"Understood. {ask}", today))
        else:
            talk["options"] = [p for p in talk["options"] if p not in ids]
            talk["struck"] = list(talk.get("struck") or []) + ids
            talk["thread"].append(_line("them", "Understood." if league_wide
                                        else "Understood. We won't ask again for a while.", today))
            _close(talk, "not_available")
    elif move == "walk_away":
        if talk["stage"] == "offer" and int(talk.get("asks_used") or 0) + int(talk.get("presses") or 0) > 0:
            standing.change(save, partner, today, gm=standing.WALK_AFTER_ASKS_GM, why="walked away after asking for more")
        if talk["kind"] == "multi":
            remember_refused_deal(save, offer, today)
        remember_refused_price(save, talk, today)
        ruled = talk.get("chosen") or talk["subject_id"]
        # Pass 4: turning down its price for one of the players it named leaves the others in the talk; "End talks"
        # (``all``, or any walk away before a price) ends all of it.
        whole = bool(payload.get("all")) or talk["stage"] != "offer"
        refused = talk["stage"] != "opener" and refused_price(save, partner, ruled, today) is not None
        ask = None if whole else carry_on(active, save, offer, talk, ruled, user_id, today)
        if refused and not (whole and payload.get("all")):
            talk["thread"].append(_line("you", "That's not enough for him." if talk["kind"] == "buy"
                                        else "That's too much for him.", today))
        else:
            talk["thread"].append(_line("you", "We'll pass.", today))
        if ask:
            lead = f"Understood. We'll call if we can do better on {_name(active, ruled)}." if refused else "Understood."
            talk["thread"].append(_line("them", f"{lead} {ask}", today))
        else:
            if refused and not payload.get("all"):
                talk["thread"].append(_line("them", "Understood. We'll call if we can do better.", today))
            else:
                talk["thread"].append(_line("them", f"Understood. {abbrev} will keep looking." if talk["kind"] == "buy"
                                            else "Understood. Call us if that changes.", today))
            _close(talk, "walked_away")
    else:
        raise TalkError(f"Unknown move: {move}")
    if talk.get("stage") != "over" and talk.get("kind") != "offer":
        remember_position(active, talk, today)  # TALKS-CALLBACK: what a callback compares against
    note = standing_note(save, partner, abbrev, today, before)
    if note and talk.get("thread"):
        talk["thread"][-1]["note"] = note
    offer["talk"] = talk
    return talk


PACKAGE_KEYS = ("from_team_id", "to_team_id", "from_assets", "to_assets", "transfers", "pick_rules")


def table_package(package: dict[str, Any]) -> dict[str, Any]:
    """Just the deal of a package on the table (its teams, assets and pick conditions), without its bookkeeping (the
    yes or counter mark, its memory entry, prices, a three-team step's stored candidate)."""
    from copy import deepcopy
    return {key: deepcopy(package[key]) for key in PACKAGE_KEYS if package.get(key)}


def theirs_on_table(talk: dict[str, Any]) -> dict[str, Any] | None:
    """The deal the other side has on the table now (its price, its counter, a three-team step of its own), or None
    (nothing on the table, or the table is your own package it said yes to)."""
    package = current_package(talk)
    if package is None or (talk.get("table") or {}).get("agreed"):
        return None
    return package


def note_original(talk: dict[str, Any] | None) -> None:
    """PASS61-DESK: the first deal the other side put on the table in this conversation, kept as it was. The trade
    workspace shows it beside the thread, loads it back into the deal and pockets it. Called before every change to
    what is on the table (your moves, a callback), so a later price never takes its place."""
    if not talk or talk.get("original"):
        return
    package = theirs_on_table(talk)
    if package is not None:
        talk["original"] = table_package(package)


def original_of(talk: dict[str, Any]) -> dict[str, Any] | None:
    """Their first deal in the talk: kept, else the one on the table now (it becomes the kept one at your next move)."""
    if talk.get("original"):
        return talk["original"]
    package = theirs_on_table(talk)
    return table_package(package) if package is not None else None


def current_package(talk: dict[str, Any]) -> dict[str, Any] | None:
    if talk.get("stage") != "offer":
        return None
    if talk.get("table"):
        return talk["table"]  # TALKS-YOU-CALL: the deal or counter from your own package
    if not talk.get("ladder"):
        return None
    return talk["ladder"][min(talk["step"], len(talk["ladder"]) - 1)]


def fresh_candidate(active: dict[str, Any], package: dict[str, Any], today: str, seed: int) -> dict[str, Any]:
    """The package checked again on today's rosters (the exact deal that runs if you accept it). PASS61-DESK: a
    package with pick conditions or three teams (your counter from the trade workspace) is checked the way that trade
    runs (``trade_offers.offer_candidate``: conditions compiled, three teams under the multi-team check)."""
    if package.get("transfers") or package.get("pick_rules"):
        from .trade_offers import offer_candidate
        return offer_candidate(active, table_package(package), today, seed)
    tx = _tx()
    return tx.evaluate_trade(active, package["from_team_id"], package["to_team_id"],
                             [{"kind": a["kind"], "value": a["id"]} for a in package["from_assets"]],
                             [{"kind": a["kind"], "value": a["id"]} for a in package["to_assets"]],
                             seed=seed, date=today, context_ready=True)


def moves(talk: dict[str, Any]) -> list[str]:
    """The moves open to you now (the GUI draws exactly these). Asking for more stays open after its last offer:
    that is pressing (trade_standing.py), and the GUI says so."""
    stage = talk.get("stage")
    if talk.get("kind") == "offer":  # PASS6-NEGO: your offer from the Builder: accept his yes or counter, change, withdraw
        if stage == "offer":
            return ["accept"] + (["make_offer"] if can_counter(talk) else []) + ["walk_away"]
        if stage == "build":
            return (["make_offer"] if can_counter(talk) else []) + ["walk_away"]
        return []
    if stage == "opener":
        out = ["ask_about", "not_available", "best_offer"] + (["not_now"] if talk.get("kind") == "buy" else [])
        # Pass 4: back to the question after one player was ruled out: a plain way to end the whole talk too.
        return out + (["walk_away"] if talk.get("kind") == "buy" and talk.get("struck") else [])
    if stage == "build":  # TALKS-YOU-CALL: your call, before a price is on the table
        if talk.get("origin") == "call" or talk.get("kind") not in TALK_KINDS:
            return ["make_offer", "walk_away"] if talk.get("priced") else ["make_offer", "ask_about", "walk_away"]
        # PASS3-1214: a talk its search found no price for (``_no_price``): your own offer, the other players it named
        # (buying), and its usual ways out.
        out = ["make_offer"] + (["ask_about"] if talk.get("kind") == "buy" and talk.get("options") else [])
        return out + (["not_available", "not_now", "walk_away"] if talk.get("kind") == "buy"
                      else ["not_available", "walk_away"])
    if stage == "offer":
        out = ["accept"] + ([] if talk.get("table") else ["ask_more"])
        if can_ask_else(talk):
            out.append("anything_else")  # TRADE-ANYTHING-ELSE: "Close, but do you have anything else?"
        # "Not available" ends the talks and makes the team stop asking about the player; a three-team or salary deal
        # has nothing to remember, so walking away is its one way out.
        out += ["walk_away"] if talk.get("origin") == "call" or talk.get("kind") == "multi" else ["not_available", "walk_away"]
        if talk.get("kind") == "buy":
            out.append("not_now")
        if can_counter(talk):
            out.append("make_offer")
        return out
    return []


def can_counter(talk: dict[str, Any]) -> bool:
    """Your own package can go on the table (not a premium offer, which is final as made). PASS61-DESK: in three-team
    talks too, from the trade workspace: a three-team package gets a yes or a no (``trade_offers.three_team_offer``)."""
    if talk.get("kind") == "offer":
        return True
    return talk.get("kind") in {"buy", "sell", "multi"} and talk.get("origin") != "premium"


# ------------------------------------------------------------------------------------------------ league-wide premium


def premium_needed(row: dict[str, Any]) -> float:
    """The premium for a league-wide off-the-market player: the buyer pays at least this much past its own price for
    him (15% of his market value, at least 8 points; a first-round pick is worth about 30 to 60)."""
    market = float(row.get("market") or 0.0)
    return round(max(PREMIUM_MIN * float(row.get("scale") or 1.0), PREMIUM_SHARE * market), 2)


def premium_cap(row: dict[str, Any]) -> float:
    """... and at most this much (40% of his market value, never below the least premium plus 6)."""
    market = float(row.get("market") or 0.0)
    return round(max(premium_needed(row) + 6.0 * float(row.get("scale") or 1.0), PREMIUM_MAX_SHARE * market), 2)


def really_wants(active: dict[str, Any], buyer_id: str, row: dict[str, Any]) -> bool:
    """He fits one of the buyer's most important trade targets (its top two needs)."""
    from . import trade_targets as tt
    try:
        targets = list(tt.team_trade_targets(active, buyer_id))[:PREMIUM_TARGETS]
    except Exception:  # noqa: BLE001 - a league without plans: no premium offers
        return False
    return any(tt.target_match(target, row) is not None for target in targets)


def sweeten(active: dict[str, Any], package: dict[str, Any], buyer: str, user_id: str, needed: float, today: str,
            seed: int, cap: float | None = None) -> dict[str, Any] | None:
    """The buyer's best package plus its own picks (cheapest first) until it pays at least ``needed`` past its own
    price, and no more than ``cap``. None when its picks can't land there legally."""
    cap = needed + 6.0 if cap is None else cap
    tx = _tx()
    base = float(package["price"])
    buyer_side = "to_assets" if package.get("from_team_id") == user_id else "from_assets"
    used = {f"{a.get('kind')}:{a.get('id')}" for side in ("from_assets", "to_assets") for a in package.get(side) or []}
    picks = sorted((p for p in tx.tradeable_picks_for_team(active, buyer) if f"pick:{p['id']}" not in used),
                   key=lambda p: (tx.pick_asset_value(p, "neutral"), p["id"]))
    current = deepcopy_package(package)
    for pick in picks[:PREMIUM_PICK_TRIES]:
        trial = deepcopy_package(current)
        trial[buyer_side].append({"kind": "pick", "id": pick["id"], "label": pick.get("label")})
        try:
            candidate = fresh_candidate(active, trial, today, seed)
        except (ValueError, KeyError):
            continue
        if (candidate.get("legality") or {}).get("status") != "legal":
            continue
        overpay = base - partner_price(candidate, buyer)
        if overpay > cap:
            continue  # too big a pick: try the next one on its own
        current = trial
        if overpay >= needed:
            candidate["_premium_overpay"] = round(overpay, 2)
            return candidate
    return None


def deepcopy_package(package: dict[str, Any]) -> dict[str, Any]:
    return {**package, "from_assets": [dict(a) for a in package.get("from_assets") or []],
            "to_assets": [dict(a) for a in package.get("to_assets") or []]}


def premium_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str,
                  today: str) -> dict[str, Any] | None:
    """For an AI offer asking for a player you took off the market league-wide: if he fits the buyer's top target, its
    best package with a deliberate premium on top (its own picks, 15% to 40% of his value past its own price), marked so it reaches your inbox; else None (dropped). The one place the AI pays past its own check, by
    design (user 2026-12-01: "unless a team REALLY wants him and is VERY willing to pay a premium")."""
    if talk_kind(offer, user_id) != "buy":
        return None
    subject, buyer = subject_id(offer), partner_id(offer, user_id)
    from . import trade_targets as tt
    row = tt.player_rows(active).get(subject)
    if row is None or not really_wants(active, buyer, row):
        return None
    stub = _blank_talk("buy", buyer, subject, today)
    packages = ladder(active, offer, stub, subject, user_id, 1)
    if not packages:
        return None
    needed = premium_needed(row)
    candidate = sweeten(active, packages[-1], buyer, user_id, needed, today, _seed(offer), premium_cap(row))
    if candidate is None:
        return None
    overpay = candidate.pop("_premium_overpay", needed)
    candidate = _tx().mark_ai_trade_accepted(candidate)
    for evaluation in candidate.get("evaluations") or []:
        if evaluation.get("perspective_team_id") == buyer:
            evaluation["accepted"] = True
            evaluation["decision"] = "accept_premium_off_market"
    candidate["offer_context"] = {**(offer.get("offer_context") or {}), "premium_for_off_market": True,
                                  "premium": {"needed": needed, "cap": premium_cap(row), "overpay": overpay,
                                              "base_price": packages[-1]["price"],
                                              "market_value": round(float(row.get("market") or 0.0), 2),
                                              "scale": round(float(row.get("scale") or 1.0), 4),
                                              "user_net_before": packages[-1]["user_net"],
                                              "user_net": round(_user_net(candidate, user_id), 2)}}
    return candidate


def premium_still_good(offer: dict[str, Any], candidate: dict[str, Any], buyer: str) -> bool:
    """Accepting a premium offer: legal, and the buyer still within its premium of its own price on today's rosters."""
    premium = (offer.get("offer_context") or {}).get("premium") or {}
    if (candidate.get("legality") or {}).get("status") != "legal" or not premium:
        return False
    scale = max(1.0, float(premium.get("scale") or 1.0))
    cap = float(premium.get("cap") or float(premium.get("needed") or 0.0) + 6.0 * scale)
    floor = float(premium.get("base_price") or 0.0) - cap - 1.0 * scale
    return partner_price(candidate, buyer) >= floor


def screen_off_market(active_fn, save: dict[str, Any], offers: list[dict[str, Any]], user_id: str | None,
                      today: str) -> list[dict[str, Any]]:
    """The day's offers with those asking for a league-wide off-the-market player replaced by a premium offer or
    dropped. At most one premium check (one trade-finder run) a day. ``active_fn`` builds the league only if needed."""
    if not user_id or not any(k.startswith(f"{LEAGUE_WIDE}|")
                              for k in ((save.get("trade_market") or {}).get("not_available") or {})):
        return offers
    humans = {user_id}
    out, checked, active = [], False, None
    for offer in offers:
        hit = [p for p in _user_players(offer, humans) if off_market(save, p, today)]
        if not hit:
            out.append(offer)
            continue
        if checked:
            continue
        checked = True
        if active is None:
            active = active_fn()
        try:
            premium = premium_offer(active, save, offer, user_id, today)
        except (ValueError, KeyError):
            premium = None
        if premium is not None:
            out.append(premium)
    return out


def premium_calls(active_fn, save: dict[str, Any], user_id: str | None, today: str) -> list[dict[str, Any]]:
    """Teams that really want a player you took off the market league-wide call with a premium offer. Each such player
    is checked every PREMIUM_CHECK_DAYS, at most one a market day (one trade-finder run): the team whose top needs he
    fits, first by id, gets its premium offer built (``premium_offer``). Returns the offers to queue (usually none)."""
    book = (save.get("trade_market") or {}).get("not_available") or {}
    if not user_id:
        return []
    due = [row for key, row in sorted(book.items()) if key.startswith(f"{LEAGUE_WIDE}|") and _live(book, key, today)
           and (not row.get("premium_checked") or _after(row["premium_checked"], PREMIUM_CHECK_DAYS) <= _day(today))]
    if not due:
        return []
    row = due[0]
    row["premium_checked"] = _day(today)
    active = active_fn()
    from . import trade_targets as tt
    player = tt.player_rows(active).get(str(row.get("player_id")))
    if player is None or player.get("team_id") != user_id:
        return []
    humans = set(active.get("_human_team_ids") or []) | {user_id}
    for team in sorted(active.get("teams") or [], key=lambda t: t["id"]):
        if team["id"] in humans or not really_wants(active, team["id"], player):
            continue
        call_id = f"premium-{player['id']}-{team['id']}-{_day(today)}"
        stub = {"id": call_id, "proposal": {"id": call_id, "from_team_id": user_id, "to_team_id": team["id"],
                                            "from_assets": [{"kind": "player", "id": player["id"],
                                                             "label": player.get("name")}], "to_assets": []},
                "offer_context": {}}
        try:
            made = premium_offer(active, save, stub, user_id, today)
        except (ValueError, KeyError):
            made = None
        return [made] if made is not None else []
    return []


# ------------------------------------------------------------------------------------------------ shopping calls


def _refused_lately(save: dict[str, Any], entry: dict[str, Any], today: str) -> bool:
    row = refused_price(save, entry.get("seller_id"), entry.get("player_id"), today)
    return row is not None and _day(today) <= _after(row["date"], NOT_AVAILABLE_DAYS)


def open_shopping_talks(save: dict[str, Any], today: str, values: dict[str, float] | None = None,
                        active_fn=None) -> int:
    """A team that starts shopping a player calls you about him (at most SHOP_CALLS_PER_DAY a market day, standing
    permitting); calls about a player no longer on the market end. No league is built: the call opens when you read
    it. ``active_fn`` (PASS1-1213, optional): builds the league, only when a team starts shopping today, so a player
    his team's own trade check would never let go (trade_stars.sale_stance) is not called about at all and one it
    would move only for a historic offer is called about with that condition. Without it the same screen runs later
    the same market day (``screen_calls``, from ``talk_callbacks``)."""
    from .trade_market import TERMINAL_SHOPPING
    from .trade_standing import call_passes
    expire_calls(save, today)  # TALKS-YOU-CALL: your quiet calls lapse
    user_id = (save.get("meta") or {}).get("user_team_id")
    shopping = (save.get("trade_market") or {}).get("shopping") or {}
    offers = save.setdefault("user_trade_offers", [])
    ended = 0
    for item in offers:
        context = item.get("offer_context") or {}
        if context.get("source") != SHOPPING_SOURCE or context.get("status") != "pending_user_review":
            continue
        entry = shopping.get(subject_id(item) or "") or {}
        if entry.get("status") in TERMINAL_SHOPPING or entry.get("status") == "agreed" or not entry:
            context["status"] = "shopping_over"
            context["responded_date"] = _day(today)
            ended += 1
    if not user_id or not shopping:
        return 0
    called = {(item.get("offer_context") or {}).get("shopping_key") for item in offers}
    from .save import human_controlled_team_ids
    humans = set(human_controlled_team_ids(save))
    fresh = [e for e in shopping.values() if e.get("status") in {"shopping", "bidding"} and e.get("started") == _day(today)
             and e.get("seller_id") not in humans and f"{e.get('player_id')}|{e.get('started')}" not in called
             and not not_available(save, e.get("seller_id"), e.get("player_id"), today)
             and not _refused_lately(save, e, today)]
    if fresh:
        # Pass 4: no call about a player who can't be traded today (Denver called about Luka Dončić on Dec 3 2033;
        # his signing held him until Dec 30, so every offer the call invited was refused by the trade rules).
        tx = _tx()
        held = tx.recently_signed_player_ids(save, today) | tx.recently_traded_player_ids(save, today)
        fresh = [e for e in fresh if e.get("player_id") not in held]
    stances: dict[str, dict[str, Any]] = {}
    if fresh and active_fn is not None:
        active = active_fn()
        tx = _tx()
        stances = {e["player_id"]: sale_stance(active, e["seller_id"], tx.player_by_id(active, e["player_id"]))
                   for e in fresh}
        fresh = [e for e in fresh if stances[e["player_id"]]["stance"] != "unavailable"]
    # TRADE-RESULTS: a GM who is friendly with you (or owes you) calls first, ahead of the day's limit.
    from .trade_standing import first_call
    friends = {e.get("seller_id") for e in fresh if first_call(_standing(save, e.get("seller_id"), today))}
    # PLAYER-FRIENDS: a player who named your team in his trade request: his team calls you first, whatever your
    # standing (you are his market).
    from .player_friends import wish_marks
    wished = {pid for pid, teams in wish_marks(save).items() if user_id in teams}
    fresh.sort(key=lambda e: (e.get("player_id") not in wished, e.get("seller_id") not in friends,
                              -(values or {}).get(e.get("player_id"), 0.0), str(e.get("player_id"))))
    made = counted = 0
    for entry in fresh:
        first = entry.get("seller_id") in friends or entry.get("player_id") in wished
        if counted >= SHOP_CALLS_PER_DAY and not first:
            break
        seller, player = entry["seller_id"], entry["player_id"]
        call_id = f"shop-{player}-{entry.get('started')}"
        offer = {"id": call_id,
                 "proposal": {"id": call_id, "from_team_id": seller, "to_team_id": user_id,
                              "from_assets": [{"kind": "player", "id": player, "label": entry.get("player_name")}],
                              "to_assets": []},
                 "offer_context": {"source": SHOPPING_SOURCE, "status": "pending_user_review", "created_date": _day(today),
                                   "last_proposed_date": _day(today), "shopping_key": f"{player}|{entry.get('started')}",
                                   "decide_by": entry.get("decide_by")},
                 "repeat_count": 1, "repeat_dates": [_day(today)]}
        if player in wished:
            offer["offer_context"]["named_you"] = True
        elif not call_passes(save, offer, seller, today):
            continue
        if player in stances:
            offer["offer_context"]["screened"] = _day(today)  # screen_calls has nothing left to check
        if (stances.get(player) or {}).get("stance") == "historic":
            offer["offer_context"]["condition"] = stances[player]["terms"]
        offers.append(offer)
        made += 1
        counted += not first
    return made


# ------------------------------------------------------------------------------------------------ you call them
# TALKS-YOU-CALL (docs/agents/tasks/talks-you-call.md). Nothing here changes how an AI team values a deal: every deal
# it agrees to is one its own unchanged check accepts (``_partner_says_yes``), its counters come from its own counter
# rule or its price ladder, and standing only ever makes it tougher on you. AI-vs-AI trading reads none of it.

CALL_DAYS = 7                 # a call nobody answers for this long lapses
REPEAT_CALL_DAYS = 30         # calling again this soon about a player it said is not available: shorter, and a dent
LOWBALL_GAP = 20.0            # an offer this far below its price is a lowball (beyond the reach of a counter)
LOWBALL_MEMORY_DAYS = 30      # the first lowball to a GM in this many days is free; each further one is like pressing
CALL_REASON_WORDS = {
    "goat": "{name} isn't going anywhere.",
    "icon": "{name} is the face of this franchise. He's not available.",
    "cornerstone": "{name} is a franchise cornerstone. He's not available.",
    "core": "{name} is part of what we're building. He's not available.",
    # Trade rules, not a stance: said with the day he can be traded (Pass 4).
    "signed": "We just signed {name}. He can't be traded until {until}.",
    "traded": "We just traded for {name}. He can't be traded until {until}.",
    "claimed": "We just claimed {name} off waivers. He can't be traded until {until}.",
}
HOLD_REASONS = ("signed", "traded", "claimed")   # call refusals that end on a date (the trade rules' holds)


def _hold_until(active: dict[str, Any], player_id: str, today: str) -> str | None:
    """The first day a player the trade rules hold (just signed, traded or claimed) can be traded, or None."""
    from .trade_near_legal import tradable_from
    return tradable_from(active, player_id, today)


def _days_between(a: str, b: str) -> int:
    return date.fromisoformat(_day(b)).toordinal() - date.fromisoformat(_day(a)).toordinal()


def _shopping_entry(save: dict[str, Any], player_id: str) -> dict[str, Any]:
    return (((save.get("trade_market") or {}).get("shopping") or {}).get(player_id) or {})


def call_answer(active: dict[str, Any], save: dict[str, Any], partner: str, player_id: str,
                today: str) -> tuple[str, str]:
    """How an AI team answers a call about one of its players, from its real position:
    ("not_available", reason) for LeBron (one of one), its franchise icon or a franchise cornerstone (unless he asked
    out: trade_stars.sale_stance, the same rule its trade check refuses every offer by), its core from the importance
    tiers (unless it is moving him), a player it just signed or traded for; ("historic", terms) in the rare season its
    owner would hear a historic offer for such a player (said up front: nothing less gets a yes); ("listening", "")
    when he is on its block or it is shopping him; else ("wants", words) with what it would want back (its top trade
    want, else its plan)."""
    tx = _tx()
    from . import trade_targets as tt
    from .team_planning import core_commitment
    player = tx.player_by_id(active, player_id) or {}
    if tx.goat_exception_player(player):
        return "not_available", "goat"
    stance = sale_stance(active, partner, player)
    if stance["stance"] == "unavailable":
        return "not_available", stance["why"]
    if stance["stance"] == "historic":
        return "historic", stance["terms"]
    if player_id in tx.recently_signed_player_ids(active, today):
        return "not_available", "signed"
    if player_id in tx.recently_traded_player_ids(active, today):
        hold = tx.recent_trade_hold_until(active, player_id, today)
        return "not_available", "claimed" if hold and hold[0] == "claimed" else "traded"
    shopping = _shopping_entry(save, player_id)
    shopped = shopping.get("status") in {"shopping", "bidding"} and shopping.get("seller_id") == partner
    try:
        selling = player_id in tt.team_sell_reasons(active, partner)
    except Exception:  # noqa: BLE001 - a league without plans: no sell reasons
        selling = False
    plan = (active.get("team_plans") or {}).get(partner) or {}
    moving = shopped or selling or plan.get("retool_candidate_id") == player_id
    if not moving and (core_commitment(active, partner, player_id) or player_id in set(plan.get("core_ids") or [])):
        return "not_available", "core"
    if moving:
        return "listening", ""
    return "wants", call_want(active, save, partner, player_id)


def call_want(active: dict[str, Any], save: dict[str, Any], partner: str, player_id: str) -> str:
    """What the team would want back for him, in its own words: its top trade want ("a wing for our top six"),
    else its plan ("young players and picks")."""
    from . import trade_targets as tt
    try:
        targets = list(tt.team_trade_targets(active, partner))
    except Exception:  # noqa: BLE001
        targets = []
    # "a proven player from a team that is selling" describes where it shops, not what it wants from you.
    targets = [t for t in targets if t.get("key") != "seller_veteran"]
    if targets:
        return str(targets[0]["label"]).replace(" its ", " our ")
    words = shop_want(active, save, partner, player_id)
    return "salary relief" if words == SHOP_WANT_WORDS["tax"] else words


def _refusals(save: dict[str, Any]) -> dict[str, Any]:
    from .trade_market import ledger
    return ledger(save).setdefault("call_refusals", {})


def _lowballs(save: dict[str, Any]) -> dict[str, Any]:
    from .trade_market import ledger
    return ledger(save).setdefault("lowballs", {})


def open_call(save: dict[str, Any], partner: str, player_id: str, user_id: str) -> dict[str, Any] | None:
    """A talk already waiting with this team about this player (yours or its own), to reopen instead of calling."""
    key = f"talk|{partner}|{player_id}"
    return next((item for item in save.get("user_trade_offers") or []
                 if (item.get("offer_context") or {}).get("status") == "pending_user_review"
                 and group_key(item, user_id) == key), None)


def place_call(active: dict[str, Any], save: dict[str, Any], partner: str, player_id: str, user_id: str,
               today: str) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """You call ``partner`` about one of its players. Returns (offer, talk): the offer is stored in your inbox while
    the talk is open; a "not available" answer ends the call at once (offer None). A talk already waiting with this
    team about him is reopened instead."""
    from . import trade_standing as standing
    from .trade_market import record_dealing
    tx = _tx()
    player = tx.player_by_id(active, player_id) or {}
    if not player or player.get("team_id") != partner:
        raise TalkError("He is not on that team.")
    if partner == user_id or partner in set(active.get("_human_team_ids") or []):
        raise TalkError("You can only call computer-run teams.")
    waiting = open_call(save, partner, player_id, user_id)
    if waiting is not None:
        if waiting.get("talk") is None:
            waiting["talk"] = new_talk(active, save, waiting, user_id, today)
        return waiting, waiting["talk"]
    record_dealing(save, partner, today, "offer")
    call_id = f"call-{player_id}-{partner}-{_day(today)}"
    offer = {"id": call_id,
             "proposal": {"id": call_id, "from_team_id": partner, "to_team_id": user_id,
                          "from_assets": [{"kind": "player", "id": player_id, "label": player.get("name")}],
                          "to_assets": []},
             "offer_context": {"source": CALL_SOURCE, "status": "pending_user_review", "created_date": _day(today),
                               "last_proposed_date": _day(today)},
             "repeat_count": 1, "repeat_dates": [_day(today)]}
    talk = _blank_talk("sell", partner, player_id, today)
    talk["origin"] = "call"
    name = _name(active, player_id)
    talk["thread"].append(_line("you", f"Would you move {name}?", today))
    key = f"{partner}|{player_id}"
    refused = _refusals(save).get(key)
    if refused and refused.get("reason") in HOLD_REASONS and not _hold_until(active, player_id, today):
        refused = None   # it said no because of a trade rule that has since run out: a fresh call
    if refused and _days_between(refused["date"], today) <= REPEAT_CALL_DAYS:
        # It told you already: a shorter answer, and it costs you a little with that GM.
        before = standing_mark(save, partner, today)
        standing.change(save, partner, today, gm=standing.PRESS_GM, league=standing.PRESS_LEAGUE,
                        why="called again about a player it said is not available")
        talk["thread"].append(_line("them", "We told you. He's not available.", today))
        note = standing_note(save, partner, _abbrev(active, partner), today, before)
        if note:
            talk["thread"][-1]["note"] = note
        _refusals(save)[key] = {"date": _day(today), "reason": refused.get("reason"), "again": True}
        _close(talk, "not_available")
        return None, talk
    answer, detail = call_answer(active, save, partner, player_id, today)
    if answer == "not_available":
        _refusals(save)[key] = {"date": _day(today), "reason": detail}
        until = _hold_until(active, player_id, today) if detail in HOLD_REASONS else None
        words = CALL_REASON_WORDS[detail].format(name=name, until=tx.trade_hold_date_words(until))
        if detail in HOLD_REASONS and not until:
            words = words.split(" He can't", 1)[0] + " He can't be traded yet."
        talk["thread"].append(_line("them", words, today))
        _close(talk, "not_available")
        return None, talk
    talk["stage"] = "build"
    if answer == "historic":
        # PASS1-1213: the rare season its owner would listen. The real condition comes first, not after your offer.
        talk["want"] = None
        talk["condition"] = detail
        talk["thread"].append(_line("them", f"We'd move {name} only for a historic offer: {detail}. "
                                            "What are you offering?", today))
        remember_position(active, talk, today)
        offer["talk"] = talk
        save.setdefault("user_trade_offers", []).append(offer)
        return offer, talk
    talk["want"] = detail or None
    talk["thread"].append(_line("them", "We're listening. What are you offering?" if answer == "listening"
                                else f"We'd want {detail} in return. What are you offering?", today))
    remember_position(active, talk, today)
    offer["talk"] = talk
    save.setdefault("user_trade_offers", []).append(offer)
    return offer, talk


def expire_calls(save: dict[str, Any], today: str) -> int:
    """Your calls that went quiet for CALL_DAYS lapse (nobody waits on a phone forever)."""
    lapsed = 0
    for item in save.get("user_trade_offers") or []:
        context = item.get("offer_context") or {}
        if context.get("source") != CALL_SOURCE or context.get("status") != "pending_user_review":
            continue
        if (item.get("talk") or {}).get("thinking"):
            continue  # it owes you an answer
        thread = (item.get("talk") or {}).get("thread") or []
        last = max([str(line.get("date") or "") for line in thread] + [str(context.get("created_date") or ""),
                                                                       str(context.get("idle_from") or "")])
        if last and _days_between(last, today) >= CALL_DAYS:
            context["status"] = "call_lapsed"
            context["responded_date"] = _day(today)
            lapsed += 1
    return lapsed


# ------------------------------------------------------------------------------------------------ your own package


def _asset_spec(asset: Any) -> dict[str, Any] | None:
    if not isinstance(asset, dict):
        return None
    kind, ident = str(asset.get("kind") or ""), str(asset.get("id") or asset.get("value") or "")
    if kind not in {"player", "pick", "pick_swap"} or not ident:
        return None
    return {"kind": kind, "id": ident, "label": asset.get("label")}


def your_package(active: dict[str, Any], talk: dict[str, Any], user_id: str, send: list[Any],
                 receive: list[Any], rules: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """The package you put on the table: the player the talk is about stays in it, on his side; ``send`` is what you
    add from your team, ``receive`` what you ask for from theirs. Raises TalkError for assets that are not there.
    There is no cap on pieces a side (the user, 2026-12-11: a counter of more than five was refused): the trade rules'
    own check (roster places, salaries) still decides whether it can go through. PASS61-DESK: ``rules`` are the pick
    conditions you put on picks in the trade workspace (protections, swap rights); they go with the package."""
    tx = _tx()
    partner, subject = talk["partner_id"], talk.get("chosen") or talk["subject_id"]
    picks = {team: {p["id"] for p in tx.tradeable_picks_for_team(active, team)} for team in (user_id, partner)}

    def owned(asset: dict[str, Any], team: str) -> bool:
        if asset["kind"] == "player":
            return (tx.player_by_id(active, asset["id"]) or {}).get("team_id") == team
        if asset["kind"] == "pick":
            return asset["id"] in picks[team]
        return any(s.get("id") == asset["id"] for s in tx.tradeable_pick_swaps_for_team(active, team))

    def side(assets: list[Any], team: str) -> list[dict[str, Any]]:
        out, seen = [], {subject}
        for raw in assets or []:
            asset = _asset_spec(raw)
            if asset is None or asset["id"] in seen:
                continue
            if not owned(asset, team):
                raise TalkError("Part of that package is not theirs to trade.")
            seen.add(asset["id"])
            out.append(asset)
        return out

    mine, theirs = side(send, user_id), side(receive, partner)
    lead = [{"kind": "player", "id": subject, "label": _name(active, subject)}]
    if talk["kind"] == "buy":
        package = {"from_team_id": user_id, "to_team_id": partner, "from_assets": lead + mine, "to_assets": theirs}
    else:
        package = {"from_team_id": partner, "to_team_id": user_id, "from_assets": lead + theirs, "to_assets": mine}
    if not package["from_assets"] or not package["to_assets"]:
        raise TalkError("Put something on both sides.")
    if rules:
        from copy import deepcopy
        package["pick_rules"] = deepcopy(list(rules))
    return package


def _your_words(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], user_id: str) -> str:
    give = package_words(active, package, user_id)
    get = package_words(active, package, talk["partner_id"])
    conditions = condition_words(active, package)
    return f"How about {give} for {get}?" + (f" Conditions: {conditions}." if conditions else "")


def condition_words(active: dict[str, Any], package: dict[str, Any]) -> str:
    """PASS61-DESK: a package's pick conditions in short words ('a 2037 first-round pick protected 1-10'), or ''."""
    from .trade_counters import _words
    out = []
    for rule in package.get("pick_rules") or []:
        if not isinstance(rule, dict) or rule.get("enabled") is False:
            continue
        pick = _words(active, {"kind": "pick", "id": rule.get("pick_id"), "label": rule.get("pick_id")})
        if rule.get("type") == "protected_pick":
            out.append(f"{pick} protected {rule.get('from')}-{rule.get('through')}")
        elif rule.get("type") == "pick_swap":
            out.append(f"{pick} as a swap right" if rule.get("benefit") == "better" else f"{pick} as a less favorable swap")
    return "; ".join(out)


def _partner_eval_of(candidate: dict[str, Any], partner: str) -> dict[str, Any]:
    return _partner_eval(candidate, partner) or {}


def _needed_price(save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], today: str) -> float | None:
    """What its price must reach besides its own check: the best rival bid for a shopped player (the market's rule)
    and, with poor standing, the trade window's standing premium (trade_standing.price_premium)."""
    from .trade_standing import price_premium
    rival = shop_min_price(save, offer, talk.get("chosen") or talk["subject_id"])
    premium = price_premium(_standing(save, talk["partner_id"], today)) or None
    values = [v for v in (rival, premium) if v is not None]
    return max(values) if values else None


def _partner_says_yes(candidate: dict[str, Any], partner: str, needed: float | None) -> bool:
    """Its own unchanged acceptance check (plus the market's and standing's floors above, which only make it tougher)."""
    if not _accepted_by_partner(candidate, partner):
        return False
    return needed is None or partner_price(candidate, partner) >= needed


def _table_says_yes(active: dict[str, Any], save: dict[str, Any], candidate: dict[str, Any], package: dict[str, Any],
                    partner: str, needed: float | None) -> bool:
    """PASS61-DESK: a three-team package needs every computer team's yes (as the trade itself does); two teams, its own
    check and floors."""
    if package.get("transfers"):
        from .trade_offers import _all_yes, _human_ids
        return _all_yes(candidate, _human_ids(save, active))
    return _partner_says_yes(candidate, partner, needed)


def _yes_table(candidate: dict[str, Any], package: dict[str, Any], partner: str, user_id: str) -> dict[str, Any]:
    """The deal that goes on the table when it says yes to your package: the checked deal, or, for a package with pick
    conditions or three teams, your package as you sent it (the check compiles conditions into its own pieces)."""
    mine = _package(candidate, partner, user_id)
    if package.get("pick_rules") or package.get("transfers"):
        for key in ("from_team_id", "to_team_id", "from_assets", "to_assets"):
            mine.pop(key, None)
        mine.update(table_package(package))
    return mine


def _comfort(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
             today: str) -> int:
    from .trade_standing import patience_cut
    return max(0, asks_allowed(active, offer, talk["partner_id"]) - patience_cut(_standing(save, talk["partner_id"], today)))


def _lowball_cost(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                  today: str) -> bool:
    """A lowball: free the first time in LOWBALL_MEMORY_DAYS with this GM; after that, like pressing (standing, and
    the GM may end the talks). Returns True when the GM ends the talks."""
    from . import trade_standing as standing
    partner = talk["partner_id"]
    book = _lowballs(save)
    recent = [d for d in book.get(partner) or [] if 0 <= _days_between(d, today) <= LOWBALL_MEMORY_DAYS]
    book[partner] = (recent + [_day(today)])[-8:]
    talk["lowballs"] = int(talk.get("lowballs") or 0) + 1
    if not recent:
        return False
    standing.change(save, partner, today, gm=standing.PRESS_GM, league=standing.PRESS_LEAGUE,
                    why="lowball offers")
    talk["presses"] = int(talk.get("presses") or 0) + 1
    if _roll(offer, f"lowball|{talk['presses']}|{_day(today)}") < walk_out_chance(active, partner, talk["presses"]):
        standing.change(save, partner, today, gm=standing.WALKED_OUT_GM, why="talks ended over lowball offers")
        return True
    return False


def _talk_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                payload: dict[str, Any], user_id: str, today: str) -> None:
    """Your own package in a talk (``_your_offer``), remembered by that GM with his answer (PASS6-NEGO,
    trade_offers.py). A materially worse version of an offer he would have taken, while he remembers it, gets his
    reaction: he points to the earlier offer, and it costs you a little with him. PASS61-DESK: a three-team package
    (``transfers``: a counter whose incoming player you redirected to a third team) is a real offer to every team in
    it, with a yes or a no (``trade_offers.three_team_offer``); pick conditions (``pick_rules``) go with a two-team one."""
    from . import trade_offers as offers
    from . import trade_standing as standing
    if talk.get("chosen") is None:
        talk["chosen"] = talk["subject_id"]
    if payload.get("transfers") or talk.get("kind") == "multi":
        if not payload.get("transfers"):
            raise TalkError("This deal is about three teams: keep the third team in it.")
        offers.three_team_offer(active, save, offer, talk, payload, user_id, today)
        return
    package = your_package(active, talk, user_id, payload.get("send") or [], payload.get("receive") or [],
                           payload.get("pick_rules"))
    seen: dict[str, Any] = {}
    memory = _your_offer(active, save, offer, talk, payload, user_id, today, seen=seen)
    if seen.get("candidate") is not None:
        offers.record_talk_offer(active, save, offer, talk, package, seen["candidate"], user_id, today)
    if memory and memory.get("worse"):
        standing.change(save, talk["partner_id"], today, gm=round(offers.MEMORY_GM * memory["strength"], 2),
                        why="went back on a better offer")
        last = next((line for line in reversed(talk.get("thread") or []) if line.get("who") == "them"), None)
        if last is not None:
            last["text"] = f"{offers._memory_lead(memory, today)} {last['text']}"


def _your_offer(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                payload: dict[str, Any], user_id: str, today: str,
                seen: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """You put your own package on the table. The AI answers with its own unchanged check: yes (the deal is on the
    table for you to accept), a counter (its near-miss counter, else its price on its ladder), or no. PASS6-NEGO:
    what he remembers of a better offer of yours about this player joins the floors (``trade_offers.memory_check``);
    returns that memory check (None when there is none)."""
    from .trade_counters import package_key, user_counter
    from .trade_market import record_dealing
    partner, abbrev = talk["partner_id"], _abbrev(active, talk["partner_id"])
    if talk.get("chosen") is None:
        talk["chosen"] = talk["subject_id"]
    package = your_package(active, talk, user_id, payload.get("send") or [], payload.get("receive") or [],
                           payload.get("pick_rules"))
    talk["thread"].append(_line("you", _your_words(active, talk, package, user_id), today))
    record_dealing(save, partner, today, "offer")
    seed = _seed(offer)
    candidate = fresh_candidate(active, package, today, seed)
    legality = candidate.get("legality") or {}
    if legality.get("status") != "legal":
        issue = rule_words(next(iter(legality.get("issues") or []), ""))
        talk["thread"].append(_line("them", "That one can't go through." + (f" {issue}" if issue else ""), today))
        return None
    if seen is not None:
        seen["candidate"] = candidate
    needed = _needed_price(save, offer, talk, today)
    from .trade_offers import memory_check
    memory = memory_check(active, save, partner, user_id, package, partner_price(candidate, partner),
                          tvs.evaluation_scale(_partner_eval_of(candidate, partner)), today)
    if memory and memory.get("floor") is not None:
        needed = memory["floor"] if needed is None else max(needed, memory["floor"])
    beaten = talk.get("min_price") is not None and partner_price(candidate, partner) < talk["min_price"]
    rival = _rival_line(active, save, talk["chosen"]) if beaten else ""
    chain = talk.setdefault("chain", [])
    key = package_key(package["from_assets"], package["to_assets"])
    if _partner_says_yes(candidate, partner, needed):
        mine = _yes_table(candidate, package, partner, user_id)  # PASS61-DESK: with its pick conditions
        talk.update(stage="offer", table={**mine, "agreed": True}, final=True, asks_left=0)
        talk["thread"].append(_line("them", "You have a deal.", today))
        return memory
    chain.append({"package": key})
    evaluation = _partner_eval_of(candidate, partner)
    gap = float(evaluation.get("net_value") or 0.0) - float(evaluation.get("acceptance_threshold") or 0.0)
    scale = tvs.evaluation_scale(evaluation)
    lowball = gap < -LOWBALL_GAP * scale
    if lowball and _lowball_cost(active, save, offer, talk, today):
        talk["thread"].append(_line("them", f"We're not getting anywhere. {abbrev} is moving on.", today))
        _close(talk, "they_walked")
        return memory
    counters = sum(1 for c in chain if c.get("asking_net") is not None)
    counter = None
    # PASS61-DESK: a package with pick conditions gets a yes or a no, never a near-miss counter (as your own offers).
    if not lowball and not package.get("pick_rules") and counters <= _comfort(active, save, offer, talk, today):
        try:
            counter = user_counter(active, candidate, user_id, seed=seed, date=today, chain=chain,
                                   required_margin=needed, fixed={("player", talk["chosen"])})
        except (ValueError, KeyError, TypeError):
            counter = None
    if counter is not None and _partner_says_yes(counter, partner, needed):
        mine = _package(counter, partner, user_id)
        info = counter.get("counter") or {}
        chain.append({"package": info.get("package") or package_key(mine["from_assets"], mine["to_assets"]),
                      "asking_net": info.get("asking_net")})
        final = bool(info.get("final_offer"))
        talk.update(stage="offer", table={**mine, "counter": True}, final=final, asks_left=0)
        lead = "Close. We'd do it as" if not final else "Our final word:"
        change = _pick_change(active, partner, package, mine)
        answer = change or f"{lead} {_table_words(active, talk, mine, user_id)}."
        if change and final:
            answer += " That's our final offer."
        talk["thread"].append(_line("them", (rival + " " if beaten else "") + answer, today))
        return memory
    # A rejected follow-up shouldn't reset a negotiated deal to the opening price.
    if talk.get("table"):
        try:
            standing = fresh_candidate(active, talk["table"], today, seed)
        except (ValueError, KeyError):
            standing = None
        if standing and _partner_says_yes(standing, partner, needed):
            talk["thread"].append(_line("them", "No. Our last offer stands.", today))
            return memory
        talk.update(table=None, stage="build")
    # TALKS-CALLBACK: a near miss it has no counter for: it takes a few days to think it over and calls you back
    # (``talk_callbacks``), with a yes only if its own check accepts your package then.
    if (not beaten and not lowball and gap >= -THINK_GAP * scale and not talk.get("thinking") and not _deadline_day(today)
            and int(talk.get("thoughts") or 0) < MAX_THOUGHTS):
        talk["thinking"] = {"date": _day(today), "package": package}
        talk["thoughts"] = int(talk.get("thoughts") or 0) + 1
        talk["thread"].append(_line("them", "Let us think about it. We'll get back to you.", today))
        return memory
    # No deal and no near-miss counter: it points you to its price on its own ladder (which only moves when you ask
    # for more, within its patience), or says no when it has nothing that works.
    newly_final = False
    if talk.get("min_price") is not None and talk.get("ladder") and talk["ladder"][talk["step"]]["price"] < talk["min_price"]:
        talk["ladder"] = []
    if not talk.get("ladder"):
        from .trade_standing import holds_back_best
        talk["tough"] = holds_back_best(_standing(save, partner, today))
        asks = 0 if talk.get("final") else round_asks(active, save, offer, talk, today)
        steps = asks + 1
        talk["ladder"] = opening_room(active, offer, talk, ladder(active, offer, talk, talk["chosen"], user_id, steps),
                                      user_id, today, steps)
        talk["step"] = 0
        talk["asks_left"] = 0 if talk.get("final") else min(asks, max(1, len(talk["ladder"]) - 1))
        talk["comfort"] = talk["asks_left"]
        newly_final = bool(talk["ladder"]) and not talk.get("final") and talk["asks_left"] <= 0
    if talk.get("ladder"):
        talk["table"] = None
        talk["stage"] = "offer"
        if newly_final:
            _make_final(active, offer, talk, _hard_why(offer), today)
        talk["final"] = talk.get("final") or talk["asks_left"] <= 0
        package = talk["ladder"][min(talk["step"], len(talk["ladder"]) - 1)]
        line = rival or ("That's well short." if lowball else "That doesn't work for us.")
        tail = _final_words(offer, talk) if newly_final else ""
        talk["thread"].append(_line("them", f"{line} {_offer_line(active, talk, package, best=talk['final'])}{tail}",
                                    today))
        return memory
    talk["stage"] = "build"
    answer = "That's well short. We don't see a deal there." if lowball else "That doesn't work for us."
    if talk.get("condition"):
        answer += f" Only a historic offer moves him: {talk['condition']}."  # PASS1-1213: the condition, again
    talk["thread"].append(_line("them", f"{rival} We'd need more." if beaten else answer, today))
    return memory


def _table_words(active: dict[str, Any], talk: dict[str, Any], package: dict[str, Any], user_id: str) -> str:
    """'Jalen Duren and a 2028 second-round pick for Mikal Bridges' (what you send for what you get)."""
    return f"{package_words(active, package, user_id)} for {package_words(active, package, talk['partner_id'])}"


def rule_words(issue: str) -> str:
    """A trade-rule refusal in everyday words (the rule check's own text is written for the engine)."""
    text = str(issue or "")
    low = text.lower()
    team = text.split(" ", 1)[0] if text[:3].isupper() else ""
    if "apron" in low or "hard-cap" in low:
        return f"It would put {team or 'a team'} over the apron."
    if "salary" in low and ("match" in low or "tolerance" in low):
        return "The salaries don't match."
    if "roster minimum" in low or "roster hard maximum" in low:
        return f"It would leave {team or 'a team'} with too few or too many players."
    if "stepien" in low:
        return "It would leave a team without a first-round pick in back-to-back years."
    # PASS4-1214 review: the waiver-claim hold (transactions.traded_hold_issue) names its own reason and date too.
    if ("signed recently" in low or "acquired by trade" in low or "traded within" in low
            or "claimed off waivers recently" in low):
        return text
    return ""


# ------------------------------------------------------------------------------------------------ talks across days
# TALKS-CALLBACK (docs/agents/tasks/talks-you-call.md, part 4). A talk you engaged in remembers the team's position at
# your last move (``remember_position``: its top trade want, its payroll, deadline week). On market days, a talk left
# alone for CALLBACK_AFTER_DAYS, or one it is thinking over for THINK_DAYS, is looked at again (``talk_callbacks``).
# The team calls back only with something new: a yes when its own unchanged check now accepts the package you left
# (or the one it was thinking over), or a new price from its ladder when its position changed. A deal whose pieces
# have moved falls through. Standing applies as in part 2 (patience, its best held back, fewer calls). No game dice;
# AI-vs-AI trading reads none of it.

CALLBACK_AFTER_DAYS = 3       # a talk left alone this long may get a callback
THINK_DAYS = 3                # "let us think about it": it calls back about this many days later
THINK_GAP = 10.0              # a refusal at most this far below its price can be thought over (no counter fitted)
MAX_THOUGHTS = 2              # times one talk can end up "thinking it over"
MAX_CALLBACKS = 3             # callbacks one talk can get
CALLBACKS_PER_DAY = 2         # talks looked at again on one market day (each may run the one-team trade finder)
TALK_IDLE_DAYS = 14           # a talk (or an offer you never answered) left alone this long lapses
CAP_CHANGE = 2_000_000        # a payroll move this large is a changed cap picture
CHANGE_WORDS = {"deadline": "The deadline is close.", "cap": "Our cap picture has changed.",
                "needs": "Our needs have shifted.", "dropped": "Here's where we are now."}


def _deadline_day(today: str) -> bool:
    from .trade_market import is_deadline_day
    try:
        return is_deadline_day(date.fromisoformat(_day(today)))
    except ValueError:
        return False


def deadline_week(today: str) -> bool:
    from .trade_market import _deadline, in_season
    try:
        day = date.fromisoformat(_day(today))
    except ValueError:
        return False
    return in_season(day) and 0 <= (_deadline(day) - day).days <= 6


def position(active: dict[str, Any], team_id: str, today: str) -> dict[str, Any]:
    """What a callback compares: the team's top trade want, its payroll, and whether it is deadline week."""
    from . import trade_targets as tt
    try:
        targets = [t for t in tt.team_trade_targets(active, team_id) if t.get("key") != "seller_veteran"]
    except Exception:  # noqa: BLE001 - a league without plans: no wants to compare
        targets = []
    try:
        payroll = round(float(_tx().team_current_salary_total(active, team_id)))
    except Exception:  # noqa: BLE001
        payroll = None
    return {"want": str(targets[0]["key"]) if targets else "", "payroll": payroll, "deadline_week": deadline_week(today)}


def remember_position(active: dict[str, Any], talk: dict[str, Any], today: str) -> None:
    try:
        talk["seen"] = {**position(active, talk["partner_id"], today), "date": _day(today)}
    except Exception:  # noqa: BLE001 - never let the memory stop a move
        talk.pop("seen", None)


def position_change(active: dict[str, Any], talk: dict[str, Any], today: str) -> str | None:
    """'deadline', 'cap' or 'needs' when the team's position moved since your last move, else None."""
    seen = talk.get("seen")
    if not seen:
        return None
    now = position(active, talk["partner_id"], today)
    if now["deadline_week"] and not seen.get("deadline_week"):
        return "deadline"
    if now["payroll"] is not None and seen.get("payroll") is not None and abs(now["payroll"] - seen["payroll"]) >= CAP_CHANGE:
        return "cap"
    if now["want"] != seen.get("want"):
        return "needs"
    return None


def last_active(offer: dict[str, Any]) -> str:
    context = offer.get("offer_context") or {}
    dates = [str(line.get("date") or "") for line in (offer.get("talk") or {}).get("thread") or []]
    dates += [str(context.get("created_date") or ""), str(context.get("last_proposed_date") or ""),
              str(context.get("idle_from") or "")]   # PASS 6: a calendar jump's end (hold_through_jump)
    return max(d for d in dates + [""] if d is not None)[:10]


def callback_due(offer: dict[str, Any], today: str) -> bool:
    """Cheap check, no league: a talk you engaged in that it may call back about today."""
    context = offer.get("offer_context") or {}
    talk = offer.get("talk") or {}
    if context.get("status") != "pending_user_review" or talk.get("kind") not in {"buy", "sell"}:
        return False
    if talk.get("stage") not in {"build", "offer"} or talk.get("origin") == "premium":
        return False
    if int(talk.get("callbacks") or 0) >= MAX_CALLBACKS or talk.get("checked") == _day(today):
        return False
    thinking = talk.get("thinking")
    if thinking:
        return _days_between(thinking["date"], today) >= THINK_DAYS
    if not talk.get("seen"):
        return False
    quiet = _days_between(last_active(offer), today)
    since_check = _days_between(talk.get("checked") or last_active(offer), today)
    return quiet >= CALLBACK_AFTER_DAYS and since_check >= CALLBACK_AFTER_DAYS


def _pieces_in_place(active: dict[str, Any], package: dict[str, Any]) -> bool:
    """Every piece of a package is still with the team that would send it (players, picks; two or three teams)."""
    tx = _tx()
    picks: dict[str, set[str]] = {}
    for team, assets in _sides_of(package):
        for asset in assets:
            if asset.get("kind") == "player":
                if (tx.player_by_id(active, asset.get("id")) or {}).get("team_id") != team:
                    return False
            elif asset.get("kind") == "pick":
                if team not in picks:
                    picks[team] = {p["id"] for p in tx.tradeable_picks_for_team(active, team)}
                if asset.get("id") not in picks[team]:
                    return False
    return True


def _off_the_table(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any],
                   user_id: str, today: str) -> bool:
    """The talk can't go on: the player it is about, or a piece of the deal on the table, has moved."""
    tx = _tx()
    subject = talk.get("chosen") or talk["subject_id"]
    owner = (tx.player_by_id(active, subject) or {}).get("team_id")
    if owner != (user_id if talk["kind"] == "buy" else talk["partner_id"]):
        return True
    package = current_package(talk)
    return package is not None and not _pieces_in_place(active, package)


def callback(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str,
             today: str) -> str:
    """Look at one waiting talk again. Returns what happened: 'off' (its pieces moved: over), 'agreed' (its own
    check now accepts your package), 'still_no' (it thought it over: no), 'new_position' (a new price), 'moved_on'
    (nothing on its ladder any more: over), 'others' (Pass 4: either of those, but a buyer that named other players
    asks about them instead), or 'quiet' (nothing new: no call)."""
    talk = offer["talk"]
    partner, abbrev = talk["partner_id"], _abbrev(active, talk["partner_id"])
    talk["checked"] = _day(today)
    note_original(talk)  # PASS61-DESK: their first deal stays as it was, whatever this call changes
    name = _name(active, talk.get("chosen") or talk["subject_id"])
    if _off_the_table(active, save, offer, talk, user_id, today):
        lead = "Things have changed on our end. That deal is off the table."
        ask = carry_on(active, save, offer, talk, talk.get("chosen") or talk["subject_id"], user_id, today)
        if ask:  # Pass 4: a buyer that asked about others too asks about them
            return _called(talk, offer, today, f"{lead} {ask}", "others")
        talk["thread"].append(_line("them", lead, today))
        _close(talk, "changed")
        return "off"
    needed = _needed_price(save, offer, talk, today)
    seed = _seed(offer)
    thinking = talk.get("thinking")
    change = position_change(active, talk, today)

    def passes(package: dict[str, Any] | None) -> dict[str, Any] | None:
        """Its own check of a package on today's rosters: the checked deal when it says yes."""
        if not package or not _pieces_in_place(active, package):
            return None
        try:
            candidate = fresh_candidate(active, package, today, seed)
        except (ValueError, KeyError):
            return None
        ok = (candidate.get("legality") or {}).get("status") == "legal" and _table_says_yes(
            active, save, candidate, package, partner, needed)
        return candidate if ok else None

    if thinking:
        candidate = passes(thinking.get("package"))
        if candidate is not None:
            mine = _yes_table(candidate, thinking["package"], partner, user_id)
            talk.update(stage="offer", table={**mine, "agreed": True}, final=True, asks_left=0)
            talk.pop("thinking", None)
            return _called(talk, offer, today,
                           f"We've thought it over. We'll do it: {_table_words(active, talk, mine, user_id)}.", "agreed")
    dropped = False
    if talk.get("table"):
        if passes(talk["table"]) is not None:
            if change != "deadline":
                return "quiet"  # the deal on the table still stands
            respond_by = min(_after(_day(today), 2), _deadline_iso(today))
            offer.setdefault("offer_context", {})["final_offer"] = {"respond_by": respond_by, "maker_id": partner,
                                                                    "text": f"Final offer from {abbrev}."}
            talk.update(final=True, asks_left=0)
            return _called(talk, offer, today, f"The deadline is close. The deal on the table stands until "
                                               f"{_short_date(respond_by)}.", "nudge")
        talk["table"] = None  # the deal you left no longer passes its check
        talk["thread"].append(_line("them", "We can't do that deal anymore.", today))
        dropped = True
    if change is None and dropped:
        change = "dropped"
    if change is None:
        if thinking:
            talk.pop("thinking", None)
            return _called(talk, offer, today, "We've thought it over. It's still a no.", "still_no")
        return "quiet"
    from .trade_standing import holds_back_best
    value = _standing(save, partner, today)
    talk["tough"] = holds_back_best(value)
    talk["min_price"] = shop_min_price(save, offer, talk.get("chosen") or talk["subject_id"])
    final = change == "deadline" or deadline_week(today)
    comfort = 0 if final else round_asks(active, save, offer, talk, today)
    wanted, steps = talk.get("chosen") or talk["subject_id"], 1 if final else comfort + 1
    packages = opening_room(active, offer, talk, ladder(active, offer, talk, wanted, user_id, steps),
                            user_id, today, steps)
    talk.pop("thinking", None)
    lead = CHANGE_WORDS[change]
    if not packages:
        if talk.get("stage") == "build":
            # Your call, still waiting on your offer: it has no price of its own to name.
            if thinking:
                return _called(talk, offer, today, "We've thought it over. It's still a no.", "still_no")
            return "quiet"
        ask = carry_on(active, save, offer, talk, wanted, user_id, today)
        if ask:  # Pass 4: nothing on its ladder for him any more, but the others it named are still worth asking about
            return _called(talk, offer, today, f"{lead} We can't make it work on {name} anymore. {ask}", "others")
        talk["thread"].append(_line("them", f"{lead} We can't make it work on {name} anymore.", today))
        _close(talk, "they_moved_on")
        return "moved_on"
    talk.update(stage="offer", table=None, ladder=packages, step=0, final=final or comfort == 0,
                asks_left=0 if final else min(comfort, max(1, len(packages) - 1)), comfort=comfort)
    talk["final"] = talk["final"] or talk["asks_left"] <= 0
    if talk["final"]:
        talk["final_why"] = "deadline"
    if final:
        respond_by = min(_after(_day(today), 2), _deadline_iso(today))
        offer.setdefault("offer_context", {})["final_offer"] = {"respond_by": respond_by, "maker_id": partner,
                                                                "text": f"Final offer from {abbrev}."}
    line = _offer_line(active, talk, packages[0], best=talk["final"])
    tail = f" It's final: answer by {_short_date(respond_by)}." if final else ""
    return _called(talk, offer, today, f"{lead} {line}{tail}", "new_position")


def _deadline_iso(today: str) -> str:
    from .trade_market import _deadline
    return _deadline(date.fromisoformat(_day(today))).isoformat()


def _called(talk: dict[str, Any], offer: dict[str, Any], today: str, text: str, outcome: str) -> str:
    talk["thread"].append(_line("them", text, today))
    talk["callbacks"] = int(talk.get("callbacks") or 0) + 1
    talk["called_back"] = _day(today)
    offer.setdefault("offer_context", {})["callback_date"] = _day(today)
    return outcome


def talk_callbacks(active_fn, save: dict[str, Any], today: str) -> list[str]:
    """Market day: waiting talks it may call back about (at most CALLBACKS_PER_DAY looked at, oldest first). A GM
    whose standing with you is poor calls back less (trade_standing.call_passes, seeded on the talk and the day).
    ``active_fn`` builds the league only if a talk is due. Returns each look's outcome."""
    from .trade_standing import call_passes
    user_id = (save.get("meta") or {}).get("user_team_id")
    if not user_id:
        return []
    built: list[dict[str, Any]] = []

    def league() -> dict[str, Any]:
        if not built:
            built.append(active_fn())
        return built[0]

    screen_calls(league, save, today)
    due = sorted((o for o in save.get("user_trade_offers") or [] if callback_due(o, today)),
                 key=lambda o: (last_active(o), str((o.get("proposal") or {}).get("id"))))[:CALLBACKS_PER_DAY]
    if not due:
        return []
    active = league()
    outcomes = []
    for offer in due:
        talk = offer["talk"]
        key = {"id": f"callback|{(offer.get('proposal') or {}).get('id')}|{_day(today)}"}
        if not talk.get("thinking") and not call_passes(save, key, talk["partner_id"], today):
            talk["checked"] = _day(today)
            outcomes.append("skipped")
            continue
        try:
            outcome = callback(active, save, offer, user_id, today)
        except (ValueError, KeyError, TypeError):
            talk["checked"] = _day(today)
            outcome = "error"
        if talk.get("stage") == "over":
            key = group_key(offer, user_id)
            for item in save.get("user_trade_offers") or []:  # the whole card (folded repeats too)
                context = item.setdefault("offer_context", {})
                if item is offer or (context.get("status") == "pending_user_review" and group_key(item, user_id) == key):
                    context["status"] = "talk_lapsed"
                    context["responded_date"] = _day(today)
        elif outcome not in {"quiet", "error"}:
            remember_position(active, talk, today)
        outcomes.append(outcome)
    return outcomes


def screen_calls(active_fn, save: dict[str, Any], today: str) -> int:
    """PASS1-1213: shopping calls made without a league (``open_shopping_talks``) checked against the seller's real
    stance before you read them. A call about a player its own trade check would never let go (a franchise cornerstone
    or icon who has not asked out, outside the rare season his owner listens) is withdrawn; one he would be moved for
    only in a historic offer carries that condition. Builds the league only when such a call waits. Returns calls
    withdrawn."""
    waiting = [o for o in save.get("user_trade_offers") or []
               if is_shopping_call(o) and o.get("talk") is None
               and (o.get("offer_context") or {}).get("status") == "pending_user_review"
               and not (o.get("offer_context") or {}).get("screened")]
    if not waiting:
        return 0
    from .trade_stars import stance_words
    active, tx, withdrawn = active_fn(), _tx(), 0
    for offer in waiting:
        context = offer["offer_context"]
        context["screened"] = _day(today)
        seller, player_id = (offer.get("proposal") or {}).get("from_team_id"), subject_id(offer)
        stance = sale_stance(active, seller, tx.player_by_id(active, player_id))
        if stance["stance"] == "unavailable":
            context.update(status="withdrawn", responded_date=_day(today),
                           unavailable_reason=stance_words(stance, _name(active, player_id), _abbrev(active, seller)))
            withdrawn += 1
        elif stance["stance"] == "historic":
            context["condition"] = stance["terms"]
    return withdrawn


# ------------------------------------------------------------------------------------------------ offers that went stale
# PASS1-1213 (the Keyshawn George flow: an offer about a player you have since traded stayed actionable). A window can
# stay on screen while the league moves on, so every move you make in a talk and every accept is checked again first
# (``unavailable_check``): the offer's own state (closed, lapsed, expired, replaced), the player it is about and the
# deal on the table (every piece still with the side giving it), and, for a player of theirs, the team's stance. At an
# accept the trade rules are checked too (the handlers). When it no longer applies the answer is status "unavailable"
# with a plain reason ("Keyshawn George is no longer on your roster: he went to the Atlanta Hawks in your trade with
# them"), nothing else changes, and the offer closes. After a trade, ``prune_stale_offers`` closes the talks whose
# pieces moved, from the save's own roster and pick records (no league built); offers about other players stay.

UNAVAILABLE = "unavailable"

STATE_WORDS = {
    "accepted_executed": "You already made this trade.",
    "duplicate_offer_accepted": "You already accepted this offer.",
    "rejected_by_user": "You already answered this offer.",
    "expired_trade_deadline": "The trade deadline has passed.",
    "expired_final_offer": "Its final offer expired.",
    "talk_lapsed": "These talks lapsed.",
    "call_lapsed": "This call lapsed.",
    "shopping_over": "{abbrev} is no longer taking offers on {name}.",
    "off_market": "You took him off the market.",
    "stale_asset_moved": "Part of this deal has moved.",
    "withdrawn": "{abbrev} withdrew this call.",
    UNAVAILABLE: "This offer no longer applies.",
}
OUTCOME_WORDS = {
    "accepted": "You already made this trade.",
    "they_walked": "{abbrev} ended these talks.",
    "they_moved_on": "{abbrev} moved on.",
    "walked_away": "You walked away from these talks.",
    "not_available": "You told {abbrev} he is not available.",
    "not_now": "You told {abbrev} not right now.",
    "no_deal": "{abbrev} found no deal there.",
    "changed": "{abbrev} took that deal off the table.",
}


def team_names(league: dict[str, Any] | None) -> dict[str, str]:
    """Team id -> 'the Atlanta Hawks' (the abbreviation when a league has no names)."""
    out = {}
    for team in (league or {}).get("teams") or []:
        name = team.get("name") or team.get("abbrev") or team.get("id")
        out[team.get("id")] = f"the {name}" if team.get("name") else str(name)
    return out


def _team_word(names: dict[str, str] | None, team_id: str | None) -> str:
    if team_id in (names or {}):
        return names[team_id]
    return str(team_id or "another team").removeprefix("team_").upper()


def _asset_word(asset: dict[str, Any]) -> str:
    if asset.get("kind") == "player":
        return str(asset.get("label") or asset.get("name") or _name_from_id(asset.get("id")) or "A player")
    import re
    found = re.search(r"(\d{4})[-_](\d)", str(asset.get("id") or ""))
    if asset.get("kind") == "pick" and found:
        rounds = {"1": "first-round", "2": "second-round"}
        return f"the {found.group(1)} {rounds.get(found.group(2), 'draft')} pick"
    return "a pick swap" if asset.get("kind") == "pick_swap" else "a draft pick"


def _holder(save: dict[str, Any], asset: dict[str, Any]) -> tuple[bool, str | None]:
    """(recorded, holder) from the save's own records: a player's team (None: no team), a pick's owner. Not recorded:
    the asset never moved in this career (or is a kind the records don't follow, a pick swap)."""
    book = (save.get("roster_overrides") if asset.get("kind") == "player"
            else save.get("draft_pick_overrides") if asset.get("kind") == "pick" else None) or {}
    ident = asset.get("id")
    return (True, book[ident]) if ident in book else (False, None)


def moved_in_save(save: dict[str, Any], asset: dict[str, Any], sender: str | None) -> bool:
    recorded, holder = _holder(save, asset)
    return recorded and holder != sender


def _last_trade(save: dict[str, Any], asset: dict[str, Any], sender: str | None) -> dict[str, Any] | None:
    """The latest trade that took this asset from ``sender``: {'to', 'teams'}, from the save's transaction log."""
    tx = _tx()
    for log in reversed(save.get("transaction_logs") or []):
        if log.get("transaction_type") != "trade":
            continue
        try:
            flows = tx.transaction_log_flows(log)
        except (KeyError, TypeError, IndexError):
            continue
        out = next((o for team, o, _ in flows if team == sender), None)
        if not out or not any(a.get("id") == asset.get("id") for a in out):
            continue
        to = next((team for team, _, inc in flows if any(a.get("id") == asset.get("id") for a in inc)), None)
        return {"to": to, "teams": [team for team, _, _ in flows]}
    return None


def gone_words(save: dict[str, Any], asset: dict[str, Any], sender: str | None, user_id: str | None,
               names: dict[str, str] | None = None) -> str:
    """Why a piece of a deal is no longer with the team that would send it, in plain words."""
    recorded, holder = _holder(save, asset)
    trade = _last_trade(save, asset, sender)
    what, yours = _asset_word(asset), sender == user_id
    if asset.get("kind") == "player":
        if not yours and holder == user_id:
            return f"{what} is already on your roster."
        lead = f"{what} is no longer on your roster" if yours else f"{what} is no longer with {_team_word(names, sender)}"
        if trade and trade.get("to"):
            where = _team_word(names, trade["to"])
            if user_id in trade["teams"]:
                tail = f"he went to {where} in your trade with them" if yours else f"he went to {where} in your trade"
            else:
                tail = f"he went to {where} in a trade"
        elif recorded and holder is None:
            tail = "you waived him" if yours else "he was waived"
        elif recorded and holder:
            tail = f"he is now with {_team_word(names, holder)}"
        else:
            tail = ""
        return f"{lead}: {tail}." if tail else f"{lead}."
    team = _team_word(names, sender).removeprefix("the ")
    whose = "Your" if yours else team + ("'" if team.endswith("s") else "'s")
    if holder == "used_draft_pick":
        return f"{whose} {what.removeprefix('the ')} has been used."
    if trade and trade.get("to"):
        where = _team_word(names, trade["to"])
        how = "in your trade with them" if user_id in trade["teams"] and trade["to"] != user_id else "in a trade"
        if trade["to"] == user_id:
            return f"{whose} {what.removeprefix('the ')} is already yours."
        return f"{whose} {what.removeprefix('the ')} is gone: it went to {where} {how}."
    return f"{whose} {what.removeprefix('the ')} is no longer {'yours' if yours else 'theirs'} to trade."


def _sides_of(package: dict[str, Any]) -> list[tuple[str | None, list[dict[str, Any]]]]:
    """(sending team, assets) for each side of a package, two-team or three-team."""
    if package.get("transfers"):
        return [(leg.get("from_team_id"), list(leg.get("assets") or [])) for leg in package["transfers"]]
    return [(package.get("from_team_id"), list(package.get("from_assets") or [])),
            (package.get("to_team_id"), list(package.get("to_assets") or []))]


def live_pieces(offer: dict[str, Any], user_id: str | None, *, whole: bool = False) -> list[tuple[dict[str, Any], str]]:
    """(asset, sending team) for every piece the offer still depends on as it stands. A talk depends on the player it
    is about and the deal on the table (its ladder rebuilds the rest when asked); an offer answered as made (a plain
    card, a three-team deal before talks, or ``whole``: accepting the offer itself) on every piece of its deal."""
    talk = offer.get("talk") or {}
    kind = talk_kind(offer, user_id)
    proposal = offer.get("proposal") or {}
    if kind == "offer":  # PASS6-NEGO: the deal on the table, else your last offer
        package = current_package(talk) or talk.get("last_package") or proposal
        return [(a, team) for team, assets in _sides_of(package) for a in assets if a.get("id")]
    if whole or kind is None or (kind == "multi" and talk.get("stage") != "offer"):
        return [(a, team) for team, assets in _sides_of(proposal) for a in assets if a.get("id")]
    pieces = []
    package = current_package(talk) if talk else None
    if package is not None:
        pieces += [(a, team) for team, assets in _sides_of(package) for a in assets if a.get("id")]
    if kind in TALK_KINDS and talk.get("stage") != "opener":  # an opener depends on its list (``option_pieces``)
        subject = (talk.get("chosen") or talk.get("subject_id")) if talk else subject_id(offer, user_id)
        if subject and not any(a.get("id") == subject for a, _ in pieces):
            pieces.append(({"kind": "player", "id": subject, "label": _label_of(offer, subject)},
                           _option_sender(offer, kind, user_id)))
    return pieces


def _option_sender(offer: dict[str, Any], kind: str | None, user_id: str | None) -> str | None:
    return user_id if kind == "buy" else partner_id(offer, user_id)


def option_pieces(offer: dict[str, Any], user_id: str | None) -> list[tuple[dict[str, Any], str | None]]:
    """The players an opener asks about (or offers), each with the team that would send him: the talk goes on while
    any of them is still there."""
    talk = offer.get("talk") or {}
    kind = talk_kind(offer, user_id)
    if kind not in TALK_KINDS or talk.get("stage") != "opener":
        return []
    sender = _option_sender(offer, kind, user_id)
    return [({"kind": "player", "id": p, "label": _label_of(offer, p)}, sender) for p in talk.get("options") or []]


def _label_of(offer: dict[str, Any], player_id: str) -> str:
    for _, assets in _sides_of(offer.get("proposal") or {}):
        for asset in assets:
            if asset.get("id") == player_id and asset.get("label"):
                return str(asset["label"])
    return _name_from_id(player_id)


def _name_from_id(player_id: str) -> str:
    """'player_was-kyshawn-george' -> 'Kyshawn George' (for words written without a league)."""
    import re
    slug = re.sub(r"^.*?(?:team-[a-z]{3}-|player_[a-z]{3}-)", "", str(player_id or ""))
    return " ".join(part.capitalize() for part in slug.split("-") if part) or str(player_id)


def _league_moved(active: dict[str, Any], save: dict[str, Any], asset: dict[str, Any], sender: str | None) -> bool:
    """This piece is no longer the sender's: a player on another team (or none) in the league, a pick the save
    records with another owner (or used). Whether a pick can be traded today is the trade rules' check, at accept."""
    if asset.get("kind") == "player":
        return (_tx().player_by_id(active, asset.get("id")) or {}).get("team_id") != sender
    return moved_in_save(save, asset, sender)


def state_reason(active: dict[str, Any] | None, save: dict[str, Any], offer: dict[str, Any],
                  user_id: str | None, names: dict[str, str] | None) -> str | None:
    """Why an offer that is no longer waiting for you can't be acted on (None while it waits)."""
    context = offer.get("offer_context") or {}
    status = context.get("status")
    talk = offer.get("talk") or {}
    partner = partner_id(offer, user_id)
    abbrev = _abbrev(active, partner) if active else _team_word(None, partner)
    name = _label_of(offer, subject_id(offer, user_id) or "")
    if status == "pending_user_review":
        if talk.get("stage") == "over":
            last = next((line.get("text") for line in reversed(talk.get("thread") or []) if line.get("who") == "them"),
                        None)
            if talk.get("outcome") == UNAVAILABLE and last:
                return str(last)  # it opened closed: what it said is the reason
            return OUTCOME_WORDS.get(talk.get("outcome"), "These talks are over.").format(abbrev=abbrev)
        return None
    if context.get("unavailable_reason"):
        return str(context["unavailable_reason"])
    if status in {"stale_asset_moved", UNAVAILABLE}:
        moved = next(((a, s) for a, s in live_pieces(offer, user_id, whole=True) if moved_in_save(save, a, s)), None)
        if moved is not None:
            return gone_words(save, moved[0], moved[1], user_id, names)
    if status == "rejected_by_user" and talk.get("outcome") in OUTCOME_WORDS:
        return OUTCOME_WORDS[talk["outcome"]].format(abbrev=abbrev)
    return STATE_WORDS.get(status, "This offer is closed.").format(abbrev=abbrev, name=name)


def unavailable_check(active: dict[str, Any], save: dict[str, Any], offer: dict[str, Any], user_id: str | None,
                      today: str, move: str = "", payload: dict[str, Any] | None = None, *,
                      whole: bool = False) -> dict[str, Any] | None:
    """{'reason': plain words, 'close': bool} when this move on this offer can no longer go ahead, else None.
    ``close``: the offer itself no longer applies (it closes and leaves the inbox); False: only this move is out of date
    (a player you asked about or put in your package has moved) and the talk goes on. ``whole``: the move accepts the
    offer as made, so every piece of its deal must still be in place."""
    payload = payload or {}
    names = team_names(active)
    reason = state_reason(active, save, offer, user_id, names)
    if reason:
        return {"reason": reason, "close": True}
    talk = offer.get("talk") or {}
    for asset, sender in live_pieces(offer, user_id, whole=whole):
        if _league_moved(active, save, asset, sender):
            return {"reason": gone_words(save, asset, sender, user_id, names), "close": True}
    options = [] if whole else option_pieces(offer, user_id)
    if options and all(_league_moved(active, save, a, s) for a, s in options):
        return {"reason": gone_words(save, options[0][0], options[0][1], user_id, names), "close": True}
    kind = talk_kind(offer, user_id)
    if kind == "sell":
        stance = _subject_stance(active, offer, talk or {"kind": "sell", "partner_id": partner_id(offer, user_id),
                                                         "subject_id": subject_id(offer, user_id)})
        if stance["stance"] == "unavailable":
            from .trade_stars import stance_words
            partner = partner_id(offer, user_id)
            return {"reason": stance_words(stance, _name(active, subject_id(offer, user_id)), _abbrev(active, partner)),
                    "close": True}
    partner = partner_id(offer, user_id)
    if move in {"ask_about", "best_offer"} and payload.get("player_id") and kind in TALK_KINDS:
        asked = {"kind": "player", "id": str(payload["player_id"]), "label": _name(active, str(payload["player_id"]))}
        sender = _option_sender(offer, kind, user_id)
        if _league_moved(active, save, asked, sender):
            return {"reason": gone_words(save, asked, sender, user_id, names), "close": False}
    if move == "make_offer":
        pieces = [(a, user_id) for a in payload.get("send") or []] + [(a, partner) for a in payload.get("receive") or []]
        for leg in payload.get("transfers") or []:  # PASS61-DESK: a three-team package, each piece with its sender
            try:
                sender = _tx().resolve_team(active, str(leg.get("from_team_id")))["id"]
            except (KeyError, ValueError, TypeError, AttributeError):
                continue
            pieces += [(a, sender) for a in leg.get("assets") or []]
        for raw, sender in pieces:
            asset = _asset_spec(raw)
            if asset is None:
                continue
            if asset["kind"] == "player" and not asset.get("label"):
                asset["label"] = _name(active, asset["id"])
            if _league_moved(active, save, asset, sender):
                return {"reason": gone_words(save, asset, sender, user_id, names), "close": False}
    return None


def close_unavailable(save: dict[str, Any], offer: dict[str, Any], reason: str, today: str,
                      user_id: str | None) -> int:
    """Close an offer that no longer applies, with its reason, and the folded repeats of the same card. Returns how
    many offers closed (an offer already closed keeps its own status)."""
    key = group_key(offer, user_id)
    closed = 0
    for item in save.get("user_trade_offers") or []:
        context = item.setdefault("offer_context", {})
        if item is not offer and not (context.get("status") == "pending_user_review" and group_key(item, user_id) == key):
            continue
        if context.get("status") != "pending_user_review":
            continue
        context.update(status=UNAVAILABLE, responded_date=_day(today), unavailable_reason=reason)
        talk = item.get("talk")
        if talk and talk.get("stage") != "over":
            _close(talk, UNAVAILABLE)
        closed += 1
    return closed


def prune_stale_offers(save: dict[str, Any], today: str, names: dict[str, str] | None = None) -> int:
    """After a trade (yours or a computer team's) or a release: close the waiting offers and talks that depend on a
    piece no longer with the side giving it, and drop moved players from a talk's list of players it asked about. Read
    from the save's own roster and pick records (no league is built), so it runs after every trade you make and at the
    start of every day. Offers about other players are untouched. Returns how many offers closed."""
    user_id = (save.get("meta") or {}).get("user_team_id")
    closed = 0
    for offer in save.get("user_trade_offers") or []:
        context = offer.get("offer_context") or {}
        if context.get("status") != "pending_user_review":
            continue
        talk = offer.get("talk")
        options = option_pieces(offer, user_id)
        gone = [a["id"] for a, sender in options if moved_in_save(save, a, sender)]
        if gone and len(gone) < len(options):  # the opener goes on about the players still there
            talk["options"] = [p for p in talk["options"] if p not in gone]
            talk["struck"] = list(talk.get("struck") or []) + gone
        if talk and talk.get("stage") == "offer" and not talk.get("table") and len(talk.get("ladder") or []) > 1:
            # A later step of its price that lost a piece is dropped; the step on the table is checked below.
            ladder, step = talk["ladder"], int(talk.get("step") or 0)
            keep = next((i for i in range(step + 1, len(ladder))
                         if any(moved_in_save(save, a, team) for team, assets in _sides_of(ladder[i]) for a in assets)),
                        len(ladder))
            talk["ladder"] = ladder[:keep]
        moved = next(((a, s) for a, s in live_pieces(offer, user_id) if moved_in_save(save, a, s)), None)
        if moved is None and options and len(gone) == len(options):
            moved = options[0]
        if moved is not None:
            his = bool(talk) and moved[0].get("kind") == "player" and moved[0].get("id") == (
                talk.get("chosen") or talk.get("subject_id"))
            ask = _carry_on_saved(save, offer, talk, user_id, today) if talk else None
            if ask:  # Pass 4: the deal about one player is off; a buyer that named others asks about them
                lead = (f"With {_saved_name(talk, offer, moved[0]['id'])} gone, that deal is off." if his
                        else "Things have changed on our end. That deal is off the table.")
                talk["thread"].append(_line("them", f"{lead} {ask}", today))
                talk["called_back"] = context["callback_date"] = _day(today)
                continue
            closed += close_unavailable(save, offer, gone_words(save, moved[0], moved[1], user_id, names), today, user_id)
    return closed


def _saved_name(talk: dict[str, Any], offer: dict[str, Any], player_id: str) -> str:
    """A player's name without a league: as the talk stored it when it opened, else from the offer or his id."""
    return str((talk.get("names") or {}).get(player_id) or _label_of(offer, player_id))


def _carry_on_saved(save: dict[str, Any], offer: dict[str, Any], talk: dict[str, Any], user_id: str | None,
                    today: str) -> str | None:
    """``carry_on`` without a league (``prune_stale_offers``): the deal about the player on the table is off (he or a
    piece of it moved); the others the buyer named that are still yours by the save's own records, and not ruled out
    for this team, stay in the talk."""
    if (talk.get("kind") != "buy" or talk.get("origin") == "premium" or talk.get("stage") not in {"offer", "build"}
            or not user_id):
        return None
    ruled = talk.get("chosen") or talk.get("subject_id")
    gone = {ruled, *(talk.get("struck") or [])}
    rest = [p for p in talk.get("options") or [] if p not in gone
            and not moved_in_save(save, {"kind": "player", "id": p}, user_id)
            and not not_available(save, talk.get("partner_id"), p, today)]
    if not rest:
        return None
    _back_to_the_others(offer, talk, [ruled], rest)
    return f"Would you move {_name_list([_saved_name(talk, offer, p) for p in rest])}?"


def hold_through_jump(save: dict[str, Any], day: str) -> int:
    """PASS 6: the calendar's jumps (the end of free agency to September 1, the preseason to October 1) skip the days
    a GM could answer on. Every open talk, offer and call stands from the jump's end: its quiet days count from `day`
    (``last_active``, ``expire_calls``), and a final offer whose answer-by day the jump passed gets its usual two days
    from `day`. Before this, an offer that came on July 14 lapsed on the first day after the jump, unseen. Returns how
    many were held."""
    day = _day(day)
    held = 0
    for offer in save.get("user_trade_offers") or []:
        context = offer.get("offer_context") or {}
        if context.get("status") != "pending_user_review":
            continue
        context["idle_from"] = max(str(context.get("idle_from") or ""), day)
        final = context.get("final_offer") or {}
        if final.get("respond_by") and str(final["respond_by"])[:10] < day:
            old = str(final["respond_by"])[:10]
            final["respond_by"] = _after(day, 2)
            if final.get("text"):
                final["text"] = str(final["text"]).replace(old, final["respond_by"])
        held += 1
    return held


def lapse_idle_talks(save: dict[str, Any], today: str) -> int:
    """Talks and offers left alone for TALK_IDLE_DAYS lapse (your calls sooner: CALL_DAYS); one it is thinking over
    waits for its answer. Before this, an unanswered AI offer waited until the trade deadline (or all summer).
    PASS1-1213: first, talks a trade or a release has overtaken close (``prune_stale_offers``)."""
    prune_stale_offers(save, today)
    lapsed = expire_calls(save, today)
    for offer in save.get("user_trade_offers") or []:
        context = offer.get("offer_context") or {}
        if context.get("status") != "pending_user_review" or is_user_call(offer) or is_shopping_call(offer):
            continue  # your calls lapse sooner (expire_calls); a shopping call ends with the shopping
        if (offer.get("talk") or {}).get("thinking"):
            continue
        if _days_between(last_active(offer) or _day(today), today) >= TALK_IDLE_DAYS:
            context["status"] = "talk_lapsed"
            context["responded_date"] = _day(today)
            lapsed += 1
    return lapsed
