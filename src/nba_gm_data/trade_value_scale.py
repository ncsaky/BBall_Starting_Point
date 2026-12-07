"""The steep top of the trade-value scale (TRADE-VALUE-SCALE, user go-ahead 2026-12-06).

Trades are judged by adding prices up. The price formula adds a few points for age, contract and upside to "how good
he is on court", and that number runs from about 82 for the best player to 73 for the tenth, 69.5 for the thirtieth
and 60 for the 150th. So the best player was priced 113.6, the tenth 88 and a typical first-round pick 61.5: three
ordinary firsts out-valued Anthony Edwards, and the six real blockbuster trades the probe scores
(scripts/trade_value_scale_probe.py: Paul George, Gobert, Bridges, Bane, Mitchell, Durant) all read as the buyer
paying 4.4 to 4.9 times too much. The refusal rules in trade_stars stop the bad sales; this makes the scale itself
steep, the way real teams price players.

Four pieces, all used by transactions:

1. **Star premium** (``star_premium``): points added to the ordinary price, zero at PREMIUM_START on court (about
   the 130th-best player) and multiplying by e every PREMIUM_STEP points (doubling about every four). Quality is the
   on-court value, nudged by at most PLAYOFF_NUDGE_MAX for the playoff value (the older superstar floors, which this
   replaces, also needed both). A young player's premium is the average over the next WINDOW_SEASONS seasons of what
   the game's own development forecast says he will be, each later season counting WINDOW_DISCOUNT as much as the
   one before. An older player keeps a share of it (AGE_SHARES: real sales of stars aged 33 to 36 fetched a half to
   a quarter of a prime star's price). Above the premium of an on-court quality of TOP_KNEE_QUALITY (Anthony
   Edwards's level, about the eighth-highest price) the premium keeps rising but far more slowly (``flatten_top``):
   left alone, the curve priced Wembanyama at 2,543, about 42 ordinary firsts and nearly five times Edwards; the
   user asked for it to be flattened so he is nearer 15 firsts (2026-12-06). It is one smooth, always-rising curve
   with no cap, and it is applied to the finished premium, so the order of the players does not change. No ratings
   change, and nothing is clipped: the best players stay apart.
2. **Top of the draft** (``draft_slot_premium``, ``slot_premium``): a top-five pick is priced as at least a
   borderline star in the season he is drafted, whatever his first rating says (AJ Dybantsa, the first pick of 2026,
   starts rated 50 on court); picks six to ten carry a small premium that tapers to nothing, so there is no cliff
   after the fifth pick. The slot is a prior that gives way to what he has shown: half of it is left in his second
   season and none after (Zaccharie Risacher, the first pick of 2024, rated 49.9 on court in his third season, was
   priced 186.6 by a three-season floor: above De'Aaron Fox). The pick itself carries the same premium, so the
   pick and the player it becomes are priced alike at every step: in full once the slot is known, by the odds of
   each slot while it is a forecast (a bad team's next first is a real chance at a top-five pick), and
   FORECAST_TAPER as much for each draft further out.
3. **Pile discount** (``pile_adjustment``): in one deal the two best first-round picks or swap rights count in full
   and each further one for less, so a hoard of picks does not add up to a top-ten player.
4. **Deal scale** (``premium_scale``, ``evaluation_scale``): the margins written in points across the trade code
   (a side may be 9 short, a counter closes a gap of 20, ...) were sized for the old prices. In a deal that involves
   a player with a premium they grow by the same factor his price did (his price over his ordinary price; the
   largest such factor among the deal's players), so every deal keeps the relative tolerance it had before. A deal
   of ordinary players has a scale of exactly 1 and is judged exactly as before.

Players rated PREMIUM_START or lower on court (about 320 of 450) and every pick keep the price they had.
"""
from __future__ import annotations

import math

PREMIUM_START = 62.0
PREMIUM_STEP = 6.0
PREMIUM_SIZE = 69.0
# The premium of this on-court quality is where the top of the curve starts to flatten, and TOP_SPREAD sets how fast:
# a premium p above the knee k counts k + TOP_SPREAD x ln(1 + (p - k) / TOP_SPREAD). Its slope is 1 at the knee (no
# kink) and it never stops rising. On a fresh league: Wembanyama 2,543 -> about 900, Gilgeous-Alexander 1,517 -> 813,
# Jokic 1,171 -> 760, Doncic 919 -> 706, Cunningham 673 -> 624, Antetokounmpo 637 -> 604; Edwards (527) and everyone
# below him unchanged.
TOP_KNEE_QUALITY = 74.0
TOP_SPREAD = 128.0
PLAYOFF_NEUTRAL = 70.0
PLAYOFF_NUDGE_RATE = 0.10
PLAYOFF_NUDGE_MAX = 1.5
WINDOW_SEASONS = 8
WINDOW_DISCOUNT = 0.85
GROWTH_PEAK_AGE = 25.0          # transactions.UPSIDE_PEAK_AGE: the forecast's growth arrives by this age
FULL_ROLE_MINUTES = 28.0        # below this the premium shrinks with the role, as the ordinary price does
# The share of the premium a player keeps by age (straight lines between the points).
AGE_SHARES = ((27.0, 1.0), (28.0, 0.95), (29.0, 0.88), (30.0, 0.80), (31.0, 0.70), (32.0, 0.60), (33.0, 0.50),
              (34.0, 0.40), (35.0, 0.32), (36.0, 0.25), (37.0, 0.20), (38.0, 0.15))
# On-court quality a top-ten pick is priced at, at least, in the season he is drafted. With the pick table a known
# first pick is about 319, the fifth 169, the sixth 141, the tenth 97 and the eleventh 84 (the table alone).
DRAFT_SLOT_QUALITY = {1: 70.0, 2: 69.0, 3: 68.0, 4: 67.0, 5: 66.0, 6: 65.0, 7: 64.5, 8: 64.0, 9: 63.5, 10: 63.0}
# The share of that slot premium a drafted player keeps: all of it in his draft season, half in his second, none after.
DRAFT_FLOOR_SHARES = (1.0, 0.5)
# A forecast pick's slot premium counts this much less for each draft beyond the coming one.
FORECAST_TAPER = 0.6
# What each further first-round pick or swap right in one package counts for, best first.
PILE_SHARES = (1.0, 1.0, 0.8, 0.65, 0.5, 0.4)
PILE_REST = 0.3
ORDINARY_PRICE_FLOOR = 30.0     # a low ordinary price (a star in a small role) does not blow the deal scale up

_WEIGHTS = tuple(WINDOW_DISCOUNT ** season for season in range(WINDOW_SEASONS))
_WEIGHT_SUM = sum(_WEIGHTS)


def quality_premium(quality: float) -> float:
    """Premium points for one season at this on-court quality (before the top of the curve is flattened)."""
    if quality <= PREMIUM_START:
        return 0.0
    return PREMIUM_SIZE * (math.exp((quality - PREMIUM_START) / PREMIUM_STEP) - 1.0)


_TOP_KNEE = quality_premium(TOP_KNEE_QUALITY)


def flatten_top(premium: float) -> float:
    """The premium with the top of the curve flattened (see TOP_KNEE_QUALITY): unchanged up to the knee, then rising
    by the logarithm of what is above it. Smooth and always rising; no ceiling."""
    knee = _TOP_KNEE
    if premium <= knee:
        return premium
    return knee + TOP_SPREAD * math.log1p((premium - knee) / TOP_SPREAD)


def age_share(age: float) -> float:
    if age <= AGE_SHARES[0][0]:
        return 1.0
    for (low_age, low), (high_age, high) in zip(AGE_SHARES, AGE_SHARES[1:]):
        if age <= high_age:
            return low + (high - low) * (age - low_age) / (high_age - low_age)
    return AGE_SHARES[-1][1]


def role_share(minutes: float) -> float:
    if minutes >= FULL_ROLE_MINUTES:
        return 1.0
    return min(1.0, max(0.36, (max(4.0, minutes) / FULL_ROLE_MINUTES) ** 1.22))


def star_premium(on_court: float, upside: float, playoff: float, age: float, minutes: float = FULL_ROLE_MINUTES,
                 floor_premium: float = 0.0) -> float:
    """Points added to a player's ordinary price for how good he is, and is forecast to be.

    ``upside``: the development forecast's gain by GROWTH_PEAK_AGE (transactions.player_development_upside).
    ``floor_premium``: a top-ten pick's draft-slot premium (draft_slot_premium), which does not shrink with his role.
    """
    nudge = max(-PLAYOFF_NUDGE_MAX, min(PLAYOFF_NUDGE_MAX, PLAYOFF_NUDGE_RATE * (playoff - PLAYOFF_NEUTRAL)))
    quality = on_court + nudge
    if upside <= 0.0:
        earned = quality_premium(quality)
    elif quality + upside <= PREMIUM_START:
        earned = 0.0
    else:
        years = max(1.0, GROWTH_PEAK_AGE - age)
        earned = sum(weight * quality_premium(quality + upside * min(1.0, season / years))
                     for season, weight in enumerate(_WEIGHTS)) / _WEIGHT_SUM
    share = age_share(age)
    return flatten_top(max(earned * share * role_share(minutes), floor_premium * share))


def slot_premium(slot: float) -> float:
    """What a first-round slot is worth above the pick table: the star premium of the player a top-ten pick becomes
    on draft night. A slot between two whole numbers (a projection) is priced between them; 0 from the eleventh."""
    low = int(slot)
    share = slot - low
    here = quality_premium(DRAFT_SLOT_QUALITY.get(low, 0.0))
    if share <= 0:
        return here
    return here + (quality_premium(DRAFT_SLOT_QUALITY.get(low + 1, 0.0)) - here) * share


known_slot_premium = slot_premium


def draft_slot_premium(overall_pick: int, seasons_since_draft: int) -> float:
    """The slot premium a drafted player keeps as a floor: all of it in his draft season, half in his second, none
    after (DRAFT_FLOOR_SHARES)."""
    if not 0 <= seasons_since_draft < len(DRAFT_FLOOR_SHARES):
        return 0.0
    return slot_premium(float(int(overall_pick))) * DRAFT_FLOOR_SHARES[seasons_since_draft]


def expected_slot_premium(odds) -> float:
    """The slot premium of a forecast pick: each slot's premium by the chance the pick lands there (``odds``: chance
    of positions 1, 2, 3, ... within the round)."""
    return sum(chance * slot_premium(float(position)) for position, chance in enumerate(odds[:len(DRAFT_SLOT_QUALITY)], start=1)
               if chance)


def forecast_taper(drafts_ahead: int) -> float:
    """1 for the coming draft (and a draft already ordered), FORECAST_TAPER as much for each draft beyond it."""
    return FORECAST_TAPER ** max(0, int(drafts_ahead) - 1)


def pile_adjustment(first_round_values: list[float]) -> float:
    """The (negative) adjustment for a pile of first-round picks and swap rights in one package. Only positive
    values count; a swap right that favours the other side is a cost and is never discounted."""
    values = sorted((value for value in first_round_values if value > 0), reverse=True)
    if len(values) <= 2:
        return 0.0
    kept = sum(value * (PILE_SHARES[index] if index < len(PILE_SHARES) else PILE_REST)
               for index, value in enumerate(values))
    return kept - sum(values)


def premium_scale(price: float, premium: float) -> float:
    """How many times his ordinary price a player's price is: 1 for a player with no premium."""
    if premium <= 0.0:
        return 1.0
    return max(1.0, price / max(ORDINARY_PRICE_FLOOR, price - premium))


def evaluation_scale(evaluation) -> float:
    """The deal scale a trade evaluation carries (transactions.evaluate_trade_for_team writes it): the largest
    premium_scale among the players in the deal. 1 for a deal of ordinary players, and for a record without one."""
    value = evaluation.get("deal_scale") if isinstance(evaluation, dict) else getattr(evaluation, "deal_scale", None)
    try:
        return max(1.0, float(value or 1.0))
    except (TypeError, ValueError):
        return 1.0
