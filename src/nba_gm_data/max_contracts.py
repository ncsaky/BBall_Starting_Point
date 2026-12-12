"""Max contracts for stars, and the two designated maximums (STAR-CONTRACTS, 2026-12-10).

The user's playtest note: stars extended and signed for $10M or more under what real stars of their level get
("IRL franchise cornerstones sign usually for the max extension"). Real teams pay a star his maximum salary: in the
real data (data/research/contract_structure_evidence.json) six to nine stars a summer signed max extensions in
2023-2025 and two to four signed max free-agent deals, almost all with the full raises. This module holds the rules
that decide who gets the max and how large his max is. The prices themselves are in contract_ai.

**Who commands the max** (``max_star_standing``): a star by the contract model's market tier (franchise anchor or
all-star core), by a recent All-NBA, MVP or Defensive Player of the Year vote, or by standing: one of the league's
``STANDING_MAX_RANK`` best players by the game's on-court value; not older than ``MAX_STAR_AGE`` unless still one of
those best (OLDER-AWARD-RULES, below), and without an extreme health risk (``MAX_STAR_HEALTH_RISK``). Such a player's price moves toward his max once his open-market value (before the max cuts it off)
reaches ``MAX_PULL_START`` of it, and is his max from ``MAX_PULL_FULL`` on (``pulled_price``): with several teams
bidding, a star that close to the max gets it. An award or standing star counts as worth at least ``MAX_PULL_FULL``.
Past ``OLDER_AWARD_AGE`` an award counts only for one of the league's best 20; any older player who meets the award
test is paid at least ``OLDER_AWARD_SHARE`` of his max (ALL-NBA-AND-MAX, below), past ``MAX_STAR_AGE`` only in the year
right after his award season.

**The next tiers** (``standing_floor_share``): the league's 21st to 60th best players are paid at least what real
players of that standing got, a share of their max falling from 90% at rank 21 to 50% at rank 60 (one straight line
through the real medians of both bands: 80% for ranks 21-40, 60% for 41-60).

Measured (the task file, docs/agents/tasks/star-contracts.md): real 2023-2026 deals, with each real player ranked by
the game's own on-court value in a fresh 2026 save: the 20 best players without a recent award signed at their max (10
of 10), All-NBA-level players at a median 100% of it (12 of 17 at it), ranks 21-40 at a median 82% of their max (11
deals), ranks 41-60 at 61% (21 deals). Before this, the game's veteran extensions for the top 20 started at a median 74%
of the most the rules allowed and ranks 21-40 at 57%, $17M a season under real players of the same standing.

**How large his max is** (2023 NBA-NBPA collective bargaining agreement, Article II Section 7, as summarised in Larry
Coon's CBA FAQ and the Hoops Rumors glossary entries "Maximum Salary", "Designated Rookie" and "Designated Veteran
Player"):
- By years of service: 25% of the cap with 0-6, 30% with 7-9, 35% with 10 or more (cap_rules.max_salary).
- Designated rookie (the "Rose rule"): a rookie-scale extension may start at 30% instead of 25% when the player passes
  the award test. The real rule judges the last season of his rookie deal, which ends after the summer he signs (the
  contract carries an escalator); the game judges the seasons already finished when he signs.
- Designated veteran (the "supermax"): a player who passes the award test, has played for this team since his
  rookie-scale contract (drafted by it, or traded to it in his first four seasons, and never gone since), and has
  seven or eight years of service when he extends (eight or nine when he re-signs as a free agent), may start at 35%.
- The award test: named to an All-NBA team, or Defensive Player of the Year, in the last finished season or in two of
  the last three; or MVP in one of the last three.

Awards come from the save: real ones to 2025-26 (data/research/nba_awards_2004_2026.json, by name) and the save's own
``league_awards`` after that.
"""
from __future__ import annotations

from typing import Any

from .utils import maybe_float

ALL_NBA = frozenset({"ALL_NBA_1", "ALL_NBA_2", "ALL_NBA_3"})

MAX_STAR_TIERS = frozenset({"franchise_anchor", "all_star_core"})
# Past this age only the league's ``STANDING_MAX_RANK`` best keep the max rules; everyone else is priced by the ordinary
# formula (which already takes off for age). OLDER-AWARD-RULES (user-approved, 2026-12-11): the age rule had priced every
# star past 33 by the ordinary formula, so Kawhi Leonard at 37 and 15th in the league asked $45.0M, 68% of his max. Real
# deals 2019-2026 by players past 33 (the game's age when they signed) who were still among the league's best (top 20 by
# the prior season's Game Score or by the game's on-court rank) were at or near the max: LeBron James three times (105%,
# 98%, 99% of his max), Stephen Curry twice (108%, 91%), Leonard (92%); median 98%, six of seven at 91% or more. The one
# under was Kevin Durant's 2025 extension (76%), 25th by the game's rank. Not counted: Damian Lillard's 2025 deal after
# an Achilles tear (the health rule) and LeBron's 2026 minimum at 41 (his choice). So past 33 the top 20 stay max players.
MAX_STAR_AGE = 33.0
# Only an extreme injury risk takes a star off the max. At the contract model's "major health risk" (10) the rule took
# Wembanyama (13.8), Doncic (12.4 after one season of ordinary knocks) and Embiid (14.9) off it, but real teams pay
# injury-prone stars the max: Embiid's 2021 supermax and 2024 extension, Klay Thompson's 2019 max after a torn ACL,
# the rookie maxes of Zion Williamson and Ja Morant. No top-60 player reached 20 in the two-season runs.
MAX_STAR_HEALTH_RISK = 20.0
MAX_PULL_START = 0.80        # his price starts moving toward his max at 80% of it ...
MAX_PULL_FULL = 0.90         # ... and is his max from 90% on

STANDING_MAX_RANK = 20                  # the league's 20 best players (on-court value) command the max

# ALL-NBA-AND-MAX (2026-12-11): an award makes an older player a max player only if he is also one of the league's best.
# Julius Randle, 33 and 66th in the league by on-court value, re-signed for the max (35%, $65.7M) after one All-NBA First
# Team in the user's save, because any recent All-NBA vote priced a player at his max. Real deals 2019-2026 by players
# who met the award test (data/research/contract_structure_evidence.json with nba_awards_2004_2026.json): those past 31
# who were still among the league's best signed at or near the max (Curry three times, LeBron three times, Leonard
# twice, Embiid, Lillard: 91-111% of their max; LeBron's 2026 minimum deal at 41 aside), while the older All-NBA
# players who were not signed well under it: Rudy Gobert at 33 (2024 extension, 65%), Chris Paul at 36 (2021, 68%),
# James Harden at 36 (2025, 72%). So past ``OLDER_AWARD_AGE``
# the award alone no longer commands the max (``award_commands_max``; the league's ``STANDING_MAX_RANK`` best still get
# it by rank), and such a player is paid at least ``OLDER_AWARD_SHARE`` of his max, the median of those three deals
# (``older_award_floor_share``). Younger All-NBA players keep the max (real median 100%, 12 of 17 at it). Past
# ``MAX_STAR_AGE`` the floor holds only in the year right after his award season (OLDER-AWARD-RULES, the user's choice).
OLDER_AWARD_AGE = 31.0
OLDER_AWARD_SHARE = 0.68
STANDING_FLOOR_RANKS = (21, 60)         # the next tiers ...
STANDING_FLOOR_SHARES = (0.90, 0.50)    # ... are paid at least this share of his max at rank 21 and at rank 60

ROOKIE_DESIGNATED_SHARE = 0.30
VETERAN_DESIGNATED_SHARE = 0.35
VETERAN_EXTENSION_SERVICE = (7, 8)     # years of service when he signs a designated veteran extension
VETERAN_FREE_AGENT_SERVICE = (8, 9)    # ... or re-signs with his team as a free agent


def _start(label: Any) -> int | None:
    try:
        return int(str(label)[:4])
    except (TypeError, ValueError):
        return None


def last_finished_season(save: dict[str, Any] | None, fallback_start: int) -> int:
    """The start year of the last season whose awards are decided: the one that ended in June (the Finals end by
    mid-June). Without a save date, the season before ``fallback_start``."""
    date = str(((save or {}).get("state") or {}).get("current_date") or "")
    if len(date) >= 10:
        year, month_day = int(date[:4]), date[5:10]
        return year - 1 if month_day >= "06-15" else year - 2
    return fallback_start - 1


def award_seasons(save: dict[str, Any] | None, player: dict[str, Any]) -> dict[str, set[int]]:
    """{award code: season start years}: his real awards to 2025-26 and the save's own after that."""
    from .hall_of_fame import real_awards
    found: dict[str, set[int]] = {}
    for code, seasons in real_awards(player).items():
        for season in seasons:
            start = _start(season)
            if start is not None:
                found.setdefault(code, set()).add(start)
    player_id = str(player.get("id") or "")
    for row in (save or {}).get("league_awards") or []:
        if isinstance(row, dict) and str(row.get("player_id") or "") == player_id:
            start = _start(row.get("season"))
            if start is not None:
                found.setdefault(str(row.get("award") or "").upper(), set()).add(start)
    return found


def passes_award_test(awards: dict[str, set[int]], last: int) -> bool:
    """All-NBA or Defensive Player of the Year in the last finished season or two of the last three; MVP in one of the
    last three."""
    window = {last, last - 1, last - 2}
    all_nba = set().union(*(awards.get(code, set()) for code in ALL_NBA))
    dpoy = awards.get("DPOY", set())
    return (last in all_nba or len(all_nba & window) >= 2 or last in dpoy or len(dpoy & window) >= 2
            or bool(awards.get("MVP", set()) & window))


def recent_award_star(save: dict[str, Any] | None, player: dict[str, Any], fallback_start: int) -> bool:
    return passes_award_test(award_seasons(save, player), last_finished_season(save, fallback_start))


def _career_teams(save: dict[str, Any] | None, player: dict[str, Any]) -> dict[int, list[str]]:
    """{season start: team abbreviations he played for}: real seasons and the save's own."""
    from .franchise_ties import LEDGER_KEY, _career_seasons
    seasons: dict[int, list[str]] = {}
    for row in _career_seasons(player):
        start = _start(row.get("season"))
        if start is not None and row.get("games"):
            seasons.setdefault(start, []).extend(row.get("teams") or [])
    player_id = player.get("id")
    for season, entry in ((save or {}).get(LEDGER_KEY) or {}).items():
        team = (entry.get("teams") or {}).get(player_id)
        start = _start(season)
        if team and start is not None:
            seasons.setdefault(start, []).append(str(team))
    return seasons


def with_team_since_rookie_deal(save: dict[str, Any] | None, player: dict[str, Any], team_id: str | None) -> bool:
    """Whether he has played for this team since his rookie-scale contract: drafted by it or traded to it in his first
    four seasons, and with it every season since."""
    from .franchise_ties import _abbrev
    from .play import drafted_by_team
    if not team_id:
        return False
    abbrev = _abbrev(team_id)
    seasons = _career_teams(save, player)
    draft_year = int(maybe_float(player.get("draft_year")) or 0)
    if not seasons:
        return bool(save is not None and drafted_by_team(save, player) == team_id)
    with_team = sorted(start for start, teams in seasons.items() if abbrev in teams)
    if not with_team:
        return bool(save is not None and drafted_by_team(save, player) == team_id)
    first = with_team[0]
    if draft_year and first > draft_year + 3:
        return False
    return all(abbrev in seasons[start] for start in seasons if start >= first)


def designated_share(save: dict[str, Any] | None, player: dict[str, Any], team_id: str | None, *,
                     start_season: str, signing_season: str, kind: str) -> tuple[float | None, str]:
    """His designated maximum share of the cap for a deal with ``team_id`` (None when none applies) and its name.

    ``kind``: 'rookie_scale' (a rookie-scale extension), 'veteran' (a veteran extension) or 're_signing' (his own team
    re-signing him as a free agent). ``signing_season`` is the season the deal is signed in (its years of service
    count); ``start_season`` the season the new salary starts."""
    from .cap_rules import max_salary_share
    from .contract_ai import years_of_service
    start = _start(start_season) or 0
    base = max_salary_share(years_of_service(player, start_season))
    if kind == "rookie_scale":
        if base < ROOKIE_DESIGNATED_SHARE and recent_award_star(save, player, start):
            return ROOKIE_DESIGNATED_SHARE, "designated rookie (30% max)"
        return None, ""
    if base >= VETERAN_DESIGNATED_SHARE:
        return None, ""
    service = years_of_service(player, signing_season if kind == "veteran" else start_season)
    allowed = VETERAN_EXTENSION_SERVICE if kind == "veteran" else VETERAN_FREE_AGENT_SERVICE
    if (allowed[0] <= service <= allowed[1] and recent_award_star(save, player, start)
            and with_team_since_rookie_deal(save, player, team_id)):
        return VETERAN_DESIGNATED_SHARE, "designated veteran (35% supermax)"
    return None, ""


def _age(player: dict[str, Any]) -> float:
    return float(maybe_float(player.get("display_age", player.get("age"))) or 27.0)


def priced_by_standing(player: dict[str, Any], valuation: dict[str, Any], rank: int | None = None) -> bool:
    """Whether the max and standing rules apply to him at all: not older than ``MAX_STAR_AGE`` unless still one of the
    league's ``STANDING_MAX_RANK`` best by on-court value (``rank``; real older stars of that standing got the max), and
    without an extreme health risk (other older or very injury-prone players keep the ordinary formula, which already
    takes off for both)."""
    if float(valuation.get("health_risk") or 0.0) >= MAX_STAR_HEALTH_RISK:
        return False
    return _age(player) <= MAX_STAR_AGE or (rank is not None and rank <= STANDING_MAX_RANK)


def past_award_age(player: dict[str, Any]) -> bool:
    """Older than ``OLDER_AWARD_AGE``: a recent award alone no longer makes him a max player."""
    return _age(player) > OLDER_AWARD_AGE


def award_commands_max(player: dict[str, Any], award_star: bool, rank: int | None) -> bool:
    """Whether his recent award makes him a max player: always up to ``OLDER_AWARD_AGE``; past it only when he is also
    one of the league's ``STANDING_MAX_RANK`` best by on-court value (or no league ranking is at hand)."""
    return bool(award_star) and (not past_award_age(player) or rank is None or rank <= STANDING_MAX_RANK)


def award_in_last_season(save: dict[str, Any] | None, player: dict[str, Any], fallback_start: int) -> bool:
    """Named All-NBA, Defensive Player of the Year or MVP in the last finished season (the one that ended in June)."""
    awards = award_seasons(save, player)
    last = last_finished_season(save, fallback_start)
    return any(last in awards.get(code, set()) for code in (*ALL_NBA, "DPOY", "MVP"))


def older_award_floor_share(player: dict[str, Any], valuation: dict[str, Any], award_star: bool,
                            award_last_season: bool = True) -> float | None:
    """The least share of his max a player past ``OLDER_AWARD_AGE`` who meets the award test is paid
    (``OLDER_AWARD_SHARE``, what real older All-NBA players got), or None (younger, no recent award, or an extreme
    health risk). Past ``MAX_STAR_AGE`` only in the year right after his award season (``award_last_season``,
    OLDER-AWARD-RULES, the user's choice): Chris Paul (36) and James Harden (36) signed the summer after their All-NBA
    teams; without it Kevin Durant, 40 and 98th in the league, asked 68% of his max on teams one and two seasons back."""
    if not award_star or not past_award_age(player):
        return None
    if _age(player) > MAX_STAR_AGE and not award_last_season:
        return None
    return OLDER_AWARD_SHARE if float(valuation.get("health_risk") or 0.0) < MAX_STAR_HEALTH_RISK else None


def older_award_share_in_save(save: dict[str, Any] | None, player: dict[str, Any], valuation: dict[str, Any],
                              fallback_start: int) -> float | None:
    """``older_award_floor_share`` with his awards read from the save (real ones and the save's own)."""
    if not past_award_age(player):
        return None
    award_star = recent_award_star(save, player, fallback_start)
    last_season = _age(player) <= MAX_STAR_AGE or award_in_last_season(save, player, fallback_start)
    return older_award_floor_share(player, valuation, award_star, last_season)


def max_star_standing(tier: str | None, player: dict[str, Any], valuation: dict[str, Any], *,
                      award_star: bool, rank: int | None = None) -> str | None:
    """Why he commands the max: 'award' (a recent All-NBA, MVP or Defensive Player of the Year vote; past
    ``OLDER_AWARD_AGE`` only with a top-``STANDING_MAX_RANK`` rank, ``award_commands_max``), 'tier' (the contract
    model's franchise-anchor or all-star tiers), 'rank' (one of the league's ``STANDING_MAX_RANK`` best players by
    on-court value), or None (not a max player, or too old for his standing, or too injury-prone)."""
    if not priced_by_standing(player, valuation, rank):
        return None
    if award_commands_max(player, award_star, rank):
        return "award"
    if rank is not None and rank <= STANDING_MAX_RANK:
        return "rank"
    return "tier" if tier in MAX_STAR_TIERS else None


def standing_floor_share(rank: int | None) -> float | None:
    """The least share of his max the league's 21st to 60th best player is paid (real players of that standing), or
    None outside those ranks: ``STANDING_FLOOR_SHARES`` at the two ends, a straight line between."""
    low, high = STANDING_FLOOR_RANKS
    if rank is None or not low <= rank <= high:
        return None
    first, last = STANDING_FLOOR_SHARES
    return first + (last - first) * (rank - low) / (high - low)


def star_price(value: float, maximum: float, *, award: bool, discount: float = 0.0,
               designated_max: float | None = None, true_max: float | None = None) -> tuple[float, bool]:
    """A max star's price (first season of a deal with full raises) and whether it is a max deal.

    ``value``: his value before the max cuts it off; ``maximum``: his ordinary max (his share of the cap by years of
    service). His price is his value (less ``discount``) pulled toward that max (``pulled_price``). ``award``: a recent
    award winner or one of the league's best 20 counts as worth at least ``MAX_PULL_FULL`` of it (real teams pay them
    the max). Once he reaches
    his max he gets the larger of it and his designated max (the 30% rookie max or the 35% supermax), or more when his
    value is higher still and the 105%-of-his-salary rule (``true_max``) allows it."""
    pull_value = max(value, MAX_PULL_FULL * maximum) if award else value
    ordinary = min(value, maximum) * (1.0 - discount)
    if pull_weight(pull_value, maximum) < 1.0:
        return pulled_price(ordinary, pull_value, maximum), False
    target = max(maximum, float(designated_max or 0.0))
    return max(target, min(value * (1.0 - discount), max(target, float(true_max or 0.0)))), True


def pull_weight(value: float, maximum: float) -> float:
    """How far a star's price moves from his value to his max (0 to 1) at this value."""
    if maximum <= 0:
        return 0.0
    share = value / maximum
    if share >= MAX_PULL_FULL:
        return 1.0
    if share <= MAX_PULL_START:
        return 0.0
    return (share - MAX_PULL_START) / (MAX_PULL_FULL - MAX_PULL_START)


def pulled_price(price: float, value: float, maximum: float) -> float:
    """A star's price pulled toward his max: ``price`` (his ordinary price) below ``MAX_PULL_START`` of the max, his
    max from ``MAX_PULL_FULL`` on, in between a straight line; never above the max."""
    weight = pull_weight(value, maximum)
    return min(maximum, price + weight * (maximum - price))
