"""Explicit salary protection and save-owned waiver obligations.

Unverified imported money is a disclosed planning reserve, not a declaration
that a real contract is guaranteed. Waivers never overwrite earlier debt.
"""
from copy import deepcopy
from datetime import date, timedelta
from functools import lru_cache
import hashlib
import json
import math

from .utils import normalize_name, stable_id


def guarantee_choice(value=True):
    if type(value) is not bool:
        raise ValueError('Guaranteed salary must be true or false.')
    return value


@lru_cache(maxsize=1)
def research_snapshot():
    from .resource_paths import game_resource_root
    path = game_resource_root()/'data/research/contract_guarantees_2026_10_27.json'
    if not path.exists():
        return {}
    return json.loads(path.read_text())


def initialize_protection(save, canonical):
    if 'contract_protection' in save:
        return
    source = research_snapshot()
    names = {}
    for p in canonical.get('players', []):
        names.setdefault(normalize_name(p.get('name') or ''), []).append(p['id'])
    evidence = {}
    contracts = {c['player_id']: c for c in canonical.get('contracts', [])}
    asof = str(source.get('source', {}).get('retrieved_at') or '')[:10]
    cutoff = f"{int(asof[:4]) if asof and int(asof[5:7]) >= 7 else int(asof[:4])-1}-" if asof else ''
    for row in source.get('contracts', []):
        ids = names.get(row['normalized_name'], [])
        if len(ids) != 1 or ids[0] != row.get('candidate_player_id'):
            continue
        original = contracts.get(ids[0], {})
        signature = {s['season']: s.get('salary') for s in original.get('seasons', []) if s.get('salary') is not None}
        incoming = {s['season']: s['salary'] for s in row['seasons']}
        remaining = {k: v for k, v in signature.items() if k >= cutoff}
        if not remaining or remaining != incoming:
            continue
        evidence[ids[0]] = {'seasons': exact_guarantee_split(deepcopy(row['seasons']), row.get('remaining_guaranteed')),
                            'salary_signature': signature}
    save['contract_protection'] = {'version': 1, 'evidence_as_of': source.get('source', {}).get('retrieved_at', '')[:10],
                                   'source_url': source.get('source', {}).get('url'), 'evidence': evidence}
    save.setdefault('waived_salary_obligations', [])


def january_guarantee_date(season):
    """The day a season's salary becomes guaranteed when nothing earlier is agreed: January 10 (a player still under
    contract then is owed the whole season; CBA Art. XIV)."""
    return f"{int(str(season)[:4]) + 1}-01-10"


def exact_guarantee_split(seasons, remaining):
    """FRINGE-GUARANTEES: read which seasons a real minimum-scale contract guarantees from its remaining guaranteed
    total, when the total identifies them exactly. A total equal, to the dollar, to the pay of the first N fixed
    (no-option) seasons means those N are guaranteed and the later fixed seasons are not: Will Richard's $2,150,917
    remaining is exactly his 2026-27 pay, so his 2027-28 salary is unguaranteed. That is the usual shape of
    second-round and other young players' minimum deals (14 game players in the October 2026 table), whose later
    seasons become guaranteed on January 10. Bigger contracts with the same shape (John Collins, Isaiah Hartenstein)
    often guarantee on a summer date the table doesn't give, so they stay as they were (charged in full). Any other
    shortfall stays
    unknown: it can't say which year is partly protected (the research rule: never spread a shortfall over years)."""
    from .cap_ledger import minimum_salary
    fixed = [s for s in seasons if not s.get('option_type')]
    if (remaining is None or not fixed or any(s.get('salary') is None or s.get('guaranteed_salary') is not None for s in fixed)
            or seasons[:len(fixed)] != fixed):   # the fixed seasons come first, any option years after them
        return seasons
    running = 0
    for k, row in enumerate(fixed[:-1]):   # all of them matching is the research script's own full-guarantee case
        running += row['salary']
        if running != remaining:
            continue
        later = fixed[k + 1:]
        if any(s['salary'] > minimum_salary(s['season'], 10) for s in later):
            return seasons
        for kept in fixed[:k + 1]:
            kept.update(guaranteed_salary=kept['salary'], protection_evidence='derived_from_remaining_total_prefix')
        for season in later:
            season.update(guaranteed_salary=0, guarantee_date=january_guarantee_date(season['season']),
                          protection_evidence='derived_from_remaining_total_prefix')
        return seasons
    return seasons


def apply_imported_protection(canonical, save):
    model = save.get('contract_protection') or {}
    today = str((save.get('state') or {}).get('current_date') or '')
    if not model.get('evidence_as_of') or today < model['evidence_as_of']:
        return
    for contract in canonical.get('contracts', []):
        pid = contract['player_id']
        if pid in (save.get('contract_overrides') or {}):
            continue
        evidence = model.get('evidence', {}).get(pid)
        if not evidence:
            continue
        signature = {s['season']: s.get('salary') for s in contract.get('seasons', []) if s.get('salary') is not None}
        if signature != evidence['salary_signature']:
            continue
        by_year = {s['season']: s for s in evidence['seasons']}
        for season in contract.get('seasons', []):
            proof = by_year.get(season['season'], {})
            if proof.get('guaranteed_salary') is not None and not season.get('option_type'):
                season['guaranteed_salary'] = proof['guaranteed_salary']
                season['protection_basis'] = proof['protection_evidence']
                if proof.get('guarantee_date'):
                    season['guarantee_date'] = proof['guarantee_date']


def negotiated_seasons(offer, seasons):
    if 'guaranteed' not in offer:
        return seasons  # Legacy agreements did not record consent to this term.
    guaranteed = guarantee_choice(offer.get('guaranteed', True))
    for row in seasons:
        row['guaranteed_salary'] = row['salary'] if guaranteed else 0
        row['protection_basis'] = 'negotiated'
        if not guaranteed:
            row['guarantee_date'] = f"{int(row['season'][:4])+1}-01-10"
    return seasons


def security_penalty(player, guaranteed):
    if guaranteed:
        return 0.0
    minutes = max(0, float(player.get('minutes_projection') or 0))
    # Strong players have bargaining power; uncertain fringe roles carry
    # greater cut risk. Both prefer protection, for different reasons.
    return round(8 + min(12, minutes*.4) + max(0, 16-minutes)*.3, 2)


def season_window(save, season):
    memo = save.get('_forecast_season_windows')
    if memo is not None:
        cached = memo.get(season)
        if cached is not None:
            return cached
    result = _uncached_season_window(save, season)
    if memo is not None:
        memo[season] = result
    return result


# First/last regular-season date per schedule list (the same list object, unchanged length). Game dates are
# never edited in place; a rebuilt schedule is a new list. Waiver costs ask for this thousands of times a day.
_WINDOW_CACHE: dict[int, tuple] = {}


def _uncached_season_window(save, season):
    games = ((save.get('season_schedules') or {}).get(season) or {}).get('games', [])
    hit = _WINDOW_CACHE.get(id(games))
    if hit is not None and hit[0] is games and hit[1] == len(games):
        return hit[2]
    dates = [g.get('gameDate') or g.get('date') for g in games if g.get('phase') == 'regular' and (g.get('gameDate') or g.get('date'))]
    result = (date.fromisoformat(min(dates)[:10]), date.fromisoformat(max(dates)[:10])) if dates else (None, None)
    if len(_WINDOW_CACHE) >= 16:
        _WINDOW_CACHE.clear()
    _WINDOW_CACHE[id(games)] = (games, len(games), result)
    return result


def waiver_projection(canonical, save, player, team_id, stamp=None):
    from .schema import CANONICAL_START_DATE
    from .offseason_calendar import opening_night
    stamp = stamp or save.get('state', {}).get('current_date') or canonical.get('meta', {}).get('current_date') or CANONICAL_START_DATE
    today = date.fromisoformat(stamp)
    clearance = today + timedelta(days=2)
    current_start = today.year if today.month >= 7 else today.year-1
    from .roster_forecast import first_player_row
    contract = first_player_row(canonical, canonical.get('contracts', []), player['id']) or {}
    rows = []
    unquantified = not contract
    health = first_player_row(canonical, save.get('health_states', []), player['id']) or {}
    injury_review = health.get('availability_status') == 'out' and (not health.get('return_date') or str(health['return_date']) > stamp)
    for row in contract.get('seasons', []):
        label, salary = str(row.get('season') or ''), row.get('salary')
        if len(label) != 7 or not label[:4].isdigit() or int(label[:4]) < current_start:
            continue
        if row.get('option_type') == 'qualifying_offer':
            continue  # An unaccepted tender is not an executed salary obligation.
        if salary is None:
            unquantified = True
            rows.append({'season': label, 'salary': None, 'protected_salary': None, 'earned_salary': 0, 'unverified_reserve': None})
            continue
        salary = float(salary)
        if not math.isfinite(salary) or salary < 0:
            raise ValueError('Invalid contract salary')
        protected = row.get('guaranteed_salary')
        if protected is None and row.get('guarantee_status') in {'guaranteed', 'fully_guaranteed'}:
            protected = salary
        if protected is None and row.get('guarantee_status') in {'non_guaranteed', 'not_guaranteed'}:
            protected = 0
        if row.get('option_type') == 'team_option' and int(label[:4]) > current_start and not row.get('option_exercised'):
            protected = 0
        guarantee_date = row.get('guarantee_date')
        if guarantee_date and clearance >= date.fromisoformat(guarantee_date):
            protected = salary
        if injury_review and int(label[:4]) == current_start and protected != salary:
            # Lack-of-skill protection is not proof that injury continuation is
            # waived. Do not create free cap room by cutting an injured player.
            protected = None
        earned = 0.0
        clearance_earned = 0.0
        first, last = season_window(save, label)
        if first and clearance >= first:
            clearance_earned = salary*min(1, ((min(clearance, last)-first).days+1)/((last-first).days+1))
        if first and today >= first:
            earned = salary*min(1, ((min(today, last)-first).days+1)/((last-first).days+1))
        elif not first and int(label[:4]) == current_start and protected != salary and today >= opening_night(current_start, save):
            # Missing schedule cannot justify deleting already-earned money. None is earned before opening night: next
            # season's schedule does not exist until rollover, and a camp deal cut on October 1 costs nothing.
            protected = None
        if protected is not None:
            if not math.isfinite(float(protected)):
                raise ValueError('Invalid protected salary')
            protected = min(salary, max(0.0, float(protected)))
        charge = salary if protected is None else max(protected, earned, clearance_earned)
        rows.append({'season': label, 'salary': round(charge, 2),
                     'protected_salary': protected, 'earned_salary': round(earned, 2),
                     'waiver_clearance_salary': round(max(0, clearance_earned-earned), 2),
                     'injury_protection_requires_review': bool(injury_review and protected is None),
                     'unverified_reserve': round(charge, 2) if protected is None else 0.0})
    if not contract:
        rows.append({'season': f'{current_start}-{str(current_start+1)[-2:]}', 'salary': None,
                     'protected_salary': None, 'earned_salary': 0, 'unverified_reserve': None})
    return {'player_id': player['id'], 'player_name': player.get('name'), 'team_id': team_id,
            'date': stamp, 'clearance_date': clearance.isoformat(), 'seasons': rows, 'unverified': unquantified or any(r['unverified_reserve'] for r in rows),
            'unquantified': unquantified,
            'remaining_cost_millions': round(sum(max(0, (r['salary'] or 0)-r['earned_salary']) for r in rows)/1_000_000, 4)}


def record_waiver(canonical, save, player, team_id, stamp):
    initialize_protection(save, canonical)
    projection = waiver_projection(canonical, save, player, team_id, stamp)
    contract = next((c for c in canonical.get('contracts', []) if c['player_id'] == player['id']), {})
    signature = hashlib.sha256(json.dumps([contract.get('agreement_id'), contract.get('seasons', [])], sort_keys=True).encode()).hexdigest()[:16]
    key = stable_id('waived_salary', team_id, player['id'], stamp, signature)
    ledger = save.setdefault('waived_salary_obligations', [])
    existing = next((r for r in ledger if r['id'] == key), None)
    if existing:
        return existing
    entry = {**projection, 'id': key, 'contract_id': contract.get('id'),
             'relief_status': 'no_claim_buyout_setoff_or_stretch_applied'}
    ledger.append(entry)
    return entry


def waived_total(context, team_id, season):
    return sum(float(s.get('salary') or 0) for r in context.get('waived_salary_obligations', [])
               if r['team_id'] == team_id for s in r['seasons'] if s['season'] == season)


_WAIVED_KINDS = {
    'cap_stretched_total_obligation_preserved': 'Waived and stretched',
    'fixed_buyout_applied_after_clearance': 'Bought out',
}
# A stretch the game applied (release_planning) or a real one imported with a player (contract_imports).
_STRETCHED_STATUSES = {'cap_stretched_total_obligation_preserved', 'gross_stretch_reserve_pending_verified_setoff'}


def waived_items(context, team_id, season):
    """The waived, bought-out and stretched contracts counted against a team's payroll in ``season``, by player, so
    screens can say whose money it is and what kind. Amounts in dollars (``None`` when a source gives no figure)."""
    items = []
    for r in context.get('waived_salary_obligations', []):
        if r.get('team_id') != team_id:
            continue
        row = next((x for x in r.get('seasons', []) if x.get('season') == season), None)
        if row is None:
            continue
        # The stretch statuses by name: every plain waiver's status, 'no_claim_buyout_setoff_or_stretch_applied', also
        # contains the word "stretch", and was labelled stretched when nothing was.
        stretched = r.get('type') == 'imported_waived_stretch' or r.get('relief_status') in _STRETCHED_STATUSES
        kind = 'Waived and stretched' if stretched else _WAIVED_KINDS.get(r.get('relief_status'), 'Waived')
        schedule = [{'season': x['season'], 'amount': x.get('salary')} for x in r.get('seasons', [])]
        items.append({'player_id': r.get('player_id'), 'name': r.get('player_name'), 'kind': kind,
                      'amount': row.get('salary'), 'last_season': schedule[-1]['season'] if schedule else season,
                      'schedule': schedule, 'unverified': bool(row.get('unverified_reserve'))})
    items.sort(key=lambda i: (-float(i['amount'] or 0), str(i['name'])))
    return items


# OVER-SIGNING-CUTS: real teams waive guaranteed money to open a roster place only when it is small. Of 695 players
# cut at the 2023-2026 camp cutdowns, five were on fully guaranteed standard contracts (Kobe Bufkin, Dariq Whitehead,
# Spencer Dinwiddie in 2025; Walter Clayton Jr., Micah Peavy in 2026), owed 1.3-2.9% of that season's cap
# (data/research/roster_edge_2023_2026.json; salaries in contracts_public_players_2026.json). A bigger contract is
# traded first (roster_space) or the extra player is not signed. The cuts come from the end of the bench: Memphis cut
# Clayton Jr. and Peavy, not a veteran on a big deal (the game had cut Jerami Grant, $36.4M, and Gary Trent Jr., $48.8M).
ROSTER_CUT_CAP_SHARE = 0.03
ROSTER_CUT_ROTATION = 10   # a ten-man rotation, as camp.RULES["rotation_line_players"] (30 teams x 10)
# AI-OVER-SIGNING: what a dollar owed to a waived player is worth in the keep-or-cut score
# (save.ai_roster_retention_score). The summer market buys that score at about $0.4M a point: the slope of first-year
# pay on the score over 99 free-agent deals under $20M in the 2027 and 2028 markets of the FA-CONTRACT-YEARS run
# (median pay $4.8M at scores 55-60, $7.0M at 60-65, $7.7M at 65-70). So $1M paid to a player the team waived is
# about 2.5 points it could have bought: a cut owed $3M costs the team 7.5 points on top of the player himself.
DEAD_MONEY_POINTS_PER_MILLION = 2.5
# A cut owed less than this is free in practice (the measure the camp-cut reports use).
PAID_CUT_MILLIONS = 0.5


def roster_cut_ceiling_millions(save, share=ROSTER_CUT_CAP_SHARE):
    """The most guaranteed money (millions, all seasons left) an AI team will waive to open a roster place: ``share``
    of the cap (the camp rule by default; trade_roster.TRADE_CUT_CAP_SHARE for a trade during the season)."""
    from .cap_rules import cap_lines_for_season
    from .save import save_active_contract_season
    return cap_lines_for_season(save_active_contract_season(save))['salary_cap']/1_000_000*share


def young_first_rounder(player, season_start):
    """A first-round pick in his first two seasons (his rookie-scale years that are always guaranteed). Teams keep
    them: 238 of 240 such players at the 2023-2026 camps opened the season with their team, and the two cut were in
    their second season (Dillon Jones 2025, Walter Clayton Jr. 2026; roster_edge_2023_2026.json)."""
    try:
        since = int(season_start) - int(player.get('draft_year'))
        round_, pick = player.get('draft_round'), player.get('draft_position') or player.get('draft_pick')
        first = int(round_) == 1 if round_ is not None else pick is not None and int(pick) <= 30
    except (TypeError, ValueError):
        return False
    return 0 <= since <= 1 and first


def roster_cut_order(context, save, team_id, players, value):
    """The order an AI team over a roster limit cuts in: players outside its best ROSTER_CUT_ROTATION by ``value``
    (the keep-or-cut score) owed no more than roster_cut_ceiling_millions first, then everyone else. First-round picks
    in their first two seasons count with the rotation (young_first_rounder), and so does a player who took his
    qualifying offer this season (real teams almost never cut one who has just accepted). Within the end of the bench the team cuts
    whoever costs it least: his score plus the money it would still owe him (DEAD_MONEY_POINTS_PER_MILLION), so a
    player whose deal isn't guaranteed goes before a slightly weaker one owed $2M (AI-OVER-SIGNING: Utah cut Jeremiah
    Wilkinson, owed $1.7M, and kept KJ Lewis, owed nothing, half a point better). Weakest first in the other groups.
    The camp cutdown, the league's roster pass, trade checks and free-agent signing plans all use it."""
    from .save import save_active_contract_season
    rotation = {p['id'] for p in sorted(players, key=lambda p: (-value(p), p['id']))[:ROSTER_CUT_ROTATION]}
    ceiling = roster_cut_ceiling_millions(save)
    season_start = str(save_active_contract_season(save))[:4]
    from .offseason_decisions import took_qualifying_offer

    def key(p):
        bench = (p['id'] not in rotation and not young_first_rounder(p, season_start)
                 and not took_qualifying_offer(save, p['id']))
        if not bench:
            return (True, False, value(p), p['id'])
        owed = waiver_projection(context, save, p, team_id)['remaining_cost_millions']
        if owed > ceiling:
            return (False, True, value(p), p['id'])
        return (False, False, value(p)+owed*DEAD_MONEY_POINTS_PER_MILLION, p['id'])
    return sorted(players, key=key)


def roster_signing_plan(canonical, save, player, team_id, annual_millions, years):
    """A cheap healthy-rotation counterfactual, not a future-season simulation."""
    from .save import ai_role_targets, ai_roster_retention_score, offer_to_contract_seasons
    # Day resolution shares a prepared skills view. Earlier accepted deals must
    # still change this counterfactual before the next agreement is applied.
    owners = save.get('roster_overrides') or {}
    # Each player with his team as of now; only the few players the trial holds are copied (this ran a copy of the
    # whole league per signing weighed, some 1,400 times on a July day).
    effective = [(p, owners.get(p['id'], p.get('team_id'))) for p in canonical.get('players', [])]
    contracts = {c['player_id']: c for c in canonical.get('contracts', [])}
    for pid, override in (save.get('contract_overrides') or {}).items():
        if override:
            contracts[pid] = {**contracts.get(pid, {}), 'player_id': pid,
                              'seasons': override.get('seasons') or offer_to_contract_seasons(override)}
    roster = [dict(p, team_id=team, minutes_projection=24) for p, team in effective
              if team == team_id and p['id'] != player['id'] and not p.get('_inactive_player')]
    pending = {o['player_id'] for o in save.get('free_agent_offers', [])
               if o.get('team_id') == team_id and o.get('status') == 'active' and o['player_id'] != player['id']}
    existing = {p['id'] for p in roster}
    bidding = pending-existing
    roster += [dict(p, team_id=team_id, minutes_projection=24) for p, _ in effective if p['id'] in bidding]
    # RFA-BOOKKEEPING: a restricted free agent still unsigned takes a place, and the plan never cuts him. When the
    # signing is one of them, the team is keeping its own and the others don't count against him.
    from .offseason_decisions import open_tender_ids
    held = open_tender_ids(save, team_id)
    held = set() if player['id'] in held else held
    tendered = held - existing - pending
    roster += [dict(p, team_id=team_id, minutes_projection=24) for p, _ in effective if p['id'] in tendered]
    newcomer = dict(player, team_id=team_id, minutes_projection=24)
    trial = {k: v for k, v in canonical.items() if not str(k).startswith('_')}
    trial['players'] = roster+[newcomer]
    trial['contracts'] = list(contracts.values())
    trial['_allow_internal_caches'] = True
    # The trial shares the league's trait rows (the same list), so it shares their value index too, as roster
    # forecast views do. Rebuilding it per counterfactual scanned every trait in the league each time.
    from .save import trait_values_by_player
    trial['_trait_values_by_player'] = trait_values_by_player(canonical)
    targets, _ = ai_role_targets(trial, trial['players'], {})
    for p in trial['players']:
        p['minutes_projection'] = targets.get(p['id'], 0)
    # Each score looks up the player's contract and health row; index both lists once (MONTH-SPEED-2).
    from .roster_forecast import first_row_index
    trial['_first_row_index'] = first_row_index(trial['contracts'], save.get('health_states', []))
    # Nothing below changes the trial, the save or a player, so each player's score is computed once
    # (the two rankings and the gain used to score the same players again).
    scores = {}

    def value(p):
        key = id(p)
        if key not in scores:
            scores[key] = (p, ai_roster_retention_score(trial, save, p))
        return scores[key][1]
    places = 15 - len(held)
    ranked = sorted((p for p in trial['players'] if p['id'] not in held), key=lambda p: (-value(p), p['id']))
    if any(p['id'] == player['id'] for p in ranked[places:]):
        return {'ok': False, 'reason': 'signing_not_expected_to_survive_cutdown', 'cuts': []}
    if any(p['id'] in pending-existing for p in ranked[places:]):
        return {'ok': False, 'reason': 'existing_bid_would_lose_final_roster_place', 'cuts': []}
    # OVER-SIGNING-CUTS: the team plans the cut it would make at the cutdown (roster_cut_order: the end of the bench
    # on a small contract first), not simply its lowest-rated player, who may be owed $40M.
    order = [p for p in roster_cut_order(trial, save, team_id, trial['players'], value)
             if p['id'] in existing and p['id'] not in held]
    baseline_cut = {p['id'] for p in order[:max(0, len(roster)-15)]}
    cut = order[:max(0, len(trial['players'])-15)]
    cuts = [waiver_projection(trial, save, p, team_id) for p in cut if p['id'] not in baseline_cut]
    costs = sum(p['remaining_cost_millions'] for p in cuts)
    if any(p['unquantified'] for p in cuts):
        return {'ok': False, 'reason': 'replacement_obligation_requires_salary_review', 'cuts': cuts}
    displaced = next((p for p in cut if p['id'] not in baseline_cut), None)
    gain = value(newcomer)-value(displaced) if displaced else value(newcomer)
    rotation_minutes = targets.get(player['id'], 0)
    strategy = next((s for s in canonical.get('team_strategic_states', []) if s.get('team_id') == team_id), {})
    phase = str(strategy.get('phase') or '')
    # Contenders can spend for a useful upgrade; rebuilders value flexibility.
    cost_weight = .16 if 'contending' in phase else .28 if 'rebuilding' in phase else .22
    threshold = costs*cost_weight
    if cuts and gain < threshold:
        return {'ok': False, 'reason': 'waiver_cost_exceeds_marginal_upgrade', 'cuts': cuts,
                'waiver_cost_millions': round(costs, 3), 'upgrade': round(gain, 3)}
    # However big the upgrade, a team doesn't sign a player it would have to cut a well-paid one for (it tries to
    # trade him first: roster_space). The game had Memphis sign Taylor Hendricks for the minimum planning to waive
    # Daniel Gafford's $37M.
    if any(c['remaining_cost_millions'] > roster_cut_ceiling_millions(save) for c in cuts):
        return {'ok': False, 'reason': 'guaranteed_cut_too_large', 'cuts': cuts,
                'waiver_cost_millions': round(costs, 3), 'upgrade': round(gain, 3)}
    # AI-OVER-SIGNING: in the summer a front office plans its 15 places. A signing that would mean waiving a
    # guaranteed contract at camp has to improve the rotation (beat the team's tenth man, the player who loses his
    # place) by more than the money thrown away (DEAD_MONEY_POINTS_PER_MILLION); an upgrade on the 15th man is not
    # worth it. Otherwise the team leaves the place to the player it has, tries to make room by trade first
    # (roster_space), or signs someone it can cut for nothing. Real camps cut five guaranteed contracts in four years
    # (2023-2026); the game's AI cut 15-19 a camp, nearly all after summer signings planned this cut.
    from .two_way import in_season_limits
    paid = [c for c in cuts if c['remaining_cost_millions'] >= PAID_CUT_MILLIONS]
    if paid and not in_season_limits(save):
        others = sorted((p for p in trial['players'] if p['id'] != player['id']), key=lambda p: (-value(p), p['id']))
        tenth = others[ROSTER_CUT_ROTATION-1] if len(others) >= ROSTER_CUT_ROTATION else displaced
        rotation_gain = max(0.0, value(newcomer)-value(tenth)) if tenth is not None else value(newcomer)
        dead_points = sum(c['remaining_cost_millions'] for c in paid)*DEAD_MONEY_POINTS_PER_MILLION
        if rotation_gain < dead_points:
            return {'ok': False, 'reason': 'no_guaranteed_place', 'cuts': cuts,
                    'waiver_cost_millions': round(costs, 3), 'upgrade': round(gain, 3),
                    'rotation_gain': round(rotation_gain, 3), 'dead_money_points': round(dead_points, 3)}
    # Paid zero-minute duplication is not insurance at any price.
    age = float(player.get('display_age', player.get('age')) or 27)
    development_role = age < 25 and float(player.get('potential') or 0)-float(player.get('current_ability') or 0) >= 5
    if rotation_minutes < 4 and not development_role and annual_millions*years > 4 and len(roster) >= 15:
        return {'ok': False, 'reason': 'paid_depth_without_rotation_or_development_role', 'cuts': cuts}
    return {'ok': True, 'reason': 'rotation_or_depth_upgrade', 'cuts': cuts,
            'waiver_cost_millions': round(costs, 3), 'upgrade': round(gain, 3),
            'surplus_player_ids': [p['id'] for p in roster if p['id'] in existing and targets.get(p['id'], 0) < 8],
            'projected_minutes': round(rotation_minutes, 2)}
