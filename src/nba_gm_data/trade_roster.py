"""Healthy final-roster consequences, separate from headline asset prices."""
from copy import deepcopy
from .utils import copy_plain


def planning_save(canonical):
    meta = canonical.get('meta') or {}
    saved = canonical.get('_trade_planning_save') or {
        'meta': {'season': meta.get('active_season') or '2026-27'},
        'state': {'current_date': meta.get('current_date') or '2026-10-01'},
        'team_plans': canonical.get('team_plans') or {},
        'health_states': canonical.get('player_health_states') or [],
    }
    forecast = canonical.get('_roster_forecast_snapshot')
    return {**saved, '_forecast_season_windows': forecast.season_windows} if forecast is not None else saved


def roster_projection(canonical, team_id, outgoing_ids=(), incoming_ids=()):
    from . import transactions as tx
    from .save import ai_role_targets, ai_roster_retention_score, ROSTER_SEASON_MAXIMUM
    outgoing_ids, incoming_ids = set(outgoing_ids), set(incoming_ids)
    batch_cache = canonical.get('_trade_search_rosters')
    batch_key = (team_id, tuple(sorted(outgoing_ids)), tuple(sorted(incoming_ids)))
    if batch_cache is not None and batch_key in batch_cache:
        return copy_plain(batch_cache[batch_key])
    forecast = canonical.get('_roster_forecast_snapshot')
    if forecast is not None:
        roster = forecast.roster(team_id, outgoing_ids, incoming_ids)
    else:
        roster = [dict(p, team_id=team_id, minutes_projection=24) for p in canonical.get('players', [])
                  if not p.get('_inactive_player') and p['id'] not in outgoing_ids
                  and (p.get('team_id') == team_id or p['id'] in incoming_ids)]
    saved = planning_save(canonical)
    values = tx.player_asset_values_by_id(canonical)
    contracts = forecast.contracts if forecast is not None else {c['player_id']: c for c in canonical.get('contracts', [])}
    roster_ids = {p['id'] for p in roster}
    roster_traits = (forecast.selected_rows(forecast.traits, roster_ids) if forecast is not None else
                     [t for t in canonical.get('traits', []) if t.get('player_id') in roster_ids])
    skills = tuple((t.get('player_id'), t.get('trait_key'), t.get('value'))
                   for t in roster_traits)
    roster_health = (forecast.selected_rows(forecast.health, roster_ids) if forecast is not None else
                     [h for h in saved.get('health_states', []) if h.get('player_id') in roster_ids])
    health = tuple((h.get('player_id'), h.get('availability_status'), h.get('return_date')) for h in roster_health)
    signature = (team_id, saved['state'].get('current_date'), skills, health,
        tuple(sorted((saved.get('team_plans', {}).get(team_id) or {}).get('core_ids', []))),
        tuple(sorted((p['id'], p.get('position'), p.get('display_age', p.get('age')),
            p.get('potential'), p.get('current_ability'), p.get('rotation_priority'),
            values.get(p['id'], {}).get('on_court_value'), values.get(p['id'], {}).get('health_risk'),
            tuple(tuple(sorted((k, str(v)) for k, v in s.items()))
                  for s in contracts.get(p['id'], {}).get('seasons', []))) for p in roster)))
    cache = canonical.setdefault('_trade_roster_projection_cache', {}) if canonical.get('_allow_internal_caches') else {}
    if signature in cache:
        return copy_plain(cache[signature])
    if forecast is None:
        from .roster_forecast import ForecastSnapshot
        held = canonical.get('_finder_forecast')
        if held is not None and held.get('league') is canonical:
            forecast = held['forecast']
        else:
            forecast = ForecastSnapshot(canonical)
            if held is not None:
                held.update(league=canonical, forecast=forecast)
    saved = {**saved, '_forecast_season_windows': forecast.season_windows}
    trial = forecast.view(canonical, roster, traits=roster_traits)
    cuts, kept = [], roster
    if len(roster) > ROSTER_SEASON_MAXIMUM:
        targets, _ = ai_role_targets(trial, roster, {})
        for p in roster:
            p['minutes_projection'] = targets.get(p['id'], 0)
        score = {p['id']: ai_roster_retention_score(trial, saved, p) for p in roster}
        ordered = sorted(roster, key=lambda p: (-score[p['id']], p['id']))
        # TRADE-ROSTER-PLACES: the players the league's roster pass will really waive (contract_protection.
        # roster_cut_order: the end of the bench on a small contract first), not simply the lowest scores, so a trade
        # is priced against the cut that follows it.
        from .contract_protection import roster_cut_order
        cut_ids = {p['id'] for p in roster_cut_order(canonical, saved, team_id, roster, lambda p: score[p['id']])
                   [:len(roster) - ROSTER_SEASON_MAXIMUM]}
        cuts = [p for p in ordered if p['id'] in cut_ids]
        kept = [p for p in ordered if p['id'] not in cut_ids]
    trial['players'] = kept
    trial['_players_by_id'] = {p['id']: p for p in kept}
    rotation = tx.strategic_rotation_view(trial, team_id)
    rotation = constrain_center_opportunity(canonical, rotation)
    # When the center constraint left the chosen view untouched, its strength was just computed (same view, same team).
    strength = rotation.get('_strategic_contention')
    if strength is None:
        strength = tx.view_strength(rotation, tx.team_by_id(canonical, team_id) or {'id': team_id})
    result = {'strength': round(strength, 4), 'cuts': cuts,
              'rotation': {p['id']: p['minutes_projection'] for p in rotation['players']},
              'retained_ids': [p['id'] for p in kept]}
    # A prepared context is disposable; bound speculative search memory too.
    if len(cache) >= 128:
        cache.clear()
    cache[signature] = copy_plain(result)
    if batch_cache is not None:
        if len(batch_cache) >= 1024:
            # Retain the inexpensive, frequently reused baseline for each club.
            baselines = {key: value for key, value in batch_cache.items() if not key[1] and not key[2]}
            batch_cache.clear()
            batch_cache.update(baselines)
        batch_cache[batch_key] = cache[signature]
    return result


def constrain_center_opportunity(canonical, rotation):
    """Pure forecast adjustment; never write the coach's actual rotation."""
    from .save import player_position_tokens
    from .trade_wants import player_facts
    players = [dict(p) for p in rotation['players']]
    centers = [p for p in players if set(player_position_tokens(p)) == {'C'}
               and player_facts(canonical, p).get('spacing', 100) < 65]
    total = sum(float(p.get('minutes_projection') or 0) for p in centers)
    if total <= 48:
        return rotation
    center_ids = {p['id'] for p in centers}
    freed = total-48
    others = [p for p in players if p['id'] not in center_ids]
    room = sum(max(0, 42-float(p.get('minutes_projection') or 0)) for p in others)
    if room < freed:
        return rotation  # Incomplete legacy fixtures cannot supply a legal alternative.
    for player in centers:
        player['minutes_projection'] = float(player['minutes_projection'])*48/total
    for player in others:
        space = max(0, 42-float(player.get('minutes_projection') or 0))
        player['minutes_projection'] += freed*space/room
    forecast = rotation.get('_roster_forecast_snapshot')
    if forecast is not None:
        view = forecast.view(rotation, players)
    else:
        view = {key: value for key, value in rotation.items() if not str(key).startswith('_')}
        view.update(players=players, _allow_internal_caches=True)
    return view


def long_absences(canonical, saved):
    """(player id, days out) for each health row that is out for at least 14 more days, in row order.

    Inside one trade search the planning save never changes, so the list is kept per search (with the rows it
    was built from) instead of re-reading every league health row for each priced package."""
    from . import transactions as tx
    rows = saved.get('health_states', [])
    stamp = saved['state'].get('current_date')
    memo = canonical.get('_trade_search_exact_memo')
    cached = memo.get('long_absences') if memo is not None else None
    if cached is not None and cached[0] is rows and cached[1] == stamp:
        return cached[2]
    today = tx.parse_iso_date(stamp)
    found = []
    for health in rows:
        end = tx.parse_iso_date(health.get('return_date'))
        days = (end-today).days if today and end else 0
        if health.get('availability_status') == 'out' and days >= 14:
            found.append((health.get('player_id'), days))
    if memo is not None:
        memo['long_absences'] = (rows, stamp, found)
    return found


ROTATION_ROLE_PICK_ALLOWANCE = 25.0
BACKUP_ROLE_MINUTES = 16.0

# AI-TRADES-SENSE: what a first-round pick buys. The season review had first-round picks and first-round swap rights
# paid for end-of-bench players (Matisse Thybulle, Jalen Slawson, Quinten Post: 7 to 9 minutes a night after the
# trade) and Washington paying one for Adem Bona, whose option it then declined. Real teams spend a first on a player
# who takes a real rotation role or a young player with real upside; depth is bought with seconds. So an AI team
# that sends out a first-round pick or swap right (and gets no first back) needs one of: an incoming player projected
# for FIRST_ROUND_MINUTES or more on its roster, young upside of at least FIRST_ROUND_UPSIDE (development upside
# weighted by current value, as young_upside above: about a 22-year-old with 14 points of upside and a value of 30),
# or a money purpose (the tax saving or salary relief of a salary dump, when the first is the price of the dump).
FIRST_ROUND_MINUTES = 20.0
# ... and who is a rotation player now: the buyer's projection alone was too hopeful (the second test season had
# Philadelphia give a first-round swap right for Luke Kornet, a 12-minute player in San Antonio projected for 20+,
# who then played 9 minutes a night).
FIRST_ROUND_CURRENT_MINUTES = 15.0
FIRST_ROUND_UPSIDE = 8.0
FIRST_ROUND_TAX_PURPOSE = 10.0       # tax value (points) that makes the first the price of shedding salary
FIRST_ROUND_RELIEF_MILLIONS = 8.0    # or net salary relief this large


def first_round_assets(assets, canonical):
    from . import transactions as tx
    found = []
    for asset in assets:
        if asset.get('kind') == 'pick':
            if int((tx.pick_by_id(canonical, asset.get('id')) or asset).get('round') or 0) == 1:
                found.append(asset)
        elif asset.get('kind') == 'pick_swap':
            row = tx.pick_swap_by_id(canonical, asset.get('id')) or asset
            if int(row.get('round') or asset.get('round') or 0) == 1:
                found.append(asset)
    return found


def first_round_pick_purpose(canonical, team_id, incoming, draft_in, draft_out, incoming_minutes, growth, tax_saving,
                             relief):
    """True when the deal has a purpose worth a first (or no first leaves); see FIRST_ROUND_MINUTES."""
    if not first_round_assets(draft_out, canonical) or first_round_assets(draft_in, canonical):
        return True
    if not any(a.get('kind') == 'player' for a in incoming):
        return True  # picks for picks
    from . import transactions as tx
    values = tx.player_asset_values_by_id(canonical)
    current = max((tx.trade_value_role_minutes(tx.player_by_id(canonical, a.get('id')),
                                               tx.valuation_or_fallback(values, a.get('id'), tx.player_by_id(canonical, a.get('id'))))
                   for a in incoming if a.get('kind') == 'player'), default=0.0)
    rotation_player = incoming_minutes >= FIRST_ROUND_MINUTES and current >= FIRST_ROUND_CURRENT_MINUTES
    return (rotation_player or growth >= FIRST_ROUND_UPSIDE
            or tax_saving >= FIRST_ROUND_TAX_PURPOSE or relief >= FIRST_ROUND_RELIEF_MILLIONS)


def pick_investment_overspent(investment):
    """The draft spending in ``pick_investment_outlook`` isn't justified (the caller rejects the deal)."""
    if not investment:
        return False
    if not investment.get('first_round_purpose', True):
        return True
    return ((investment['incoming_rotation_minutes'] < 24 or investment['rotation_gain'] < .25)
            and investment['net_draft_value_spent'] > investment['capital_limit'])


def pick_investment_outlook(canonical, team_id, incoming, outgoing, before, after, waiver_cost=0):
    """Allow price disagreement for an actual purpose, not just a pick sweetener."""
    from . import transactions as tx
    draft_in = [a for a in incoming if a.get('kind') in {'pick', 'pick_swap'}]
    draft_out = [a for a in outgoing if a.get('kind') in {'pick', 'pick_swap'}]
    if not draft_in and not draft_out:
        return None
    spend = tx.package_value_for_team(canonical, draft_out, team_id) - tx.package_value_for_team(canonical, draft_in, team_id)
    if spend <= 1.5:
        return None
    values = tx.player_asset_values_by_id(canonical)
    retained = set(after['retained_ids'])

    def young_upside(assets, eligible=None):
        total = 0.
        for asset in assets:
            if asset.get('kind') != 'player' or (eligible is not None and asset['id'] not in eligible):
                continue
            player = tx.player_by_id(canonical, asset['id']) or {}
            value = values.get(asset['id'], {})
            if float(player.get('display_age', player.get('age')) or 99) <= 25:
                total += max(0., float(value.get('development_upside') or 0)) * min(1., max(0., float(value.get('player_value') or 0))/50)
        return total

    growth = max(0., young_upside(incoming, retained)-young_upside(outgoing))
    strength = max(0., after['strength']-before['strength'])
    from .save import player_position_tokens
    players = {p['id']: p for p in canonical.get('players', [])}

    def backup_quality(projection, position):
        candidates = [float(values.get(pid, {}).get('on_court_value') or 0)
                      for pid in projection['retained_ids']
                      if position in player_position_tokens(players.get(pid, {}))]
        return sorted(candidates, reverse=True)[1] if len(candidates) >= 2 else 0.

    # Use the strongest positional backup gain, not five credits for one
    # multi-position player. Rotation impact already rewards starting quality.
    depth = max(0., max(backup_quality(after, p)-backup_quality(before, p) for p in ('PG', 'SG', 'SF', 'PF', 'C')))
    incoming_minutes = max((after['rotation'].get(a['id'], 0) for a in incoming if a.get('kind') == 'player'), default=0)
    salary_out, salary_in = tx.package_salary(canonical, outgoing), tx.package_salary(canonical, incoming)
    relief = max(0., (salary_out-salary_in)/1e6-waiver_cost) if salary_out is not None and salary_in is not None else 0.
    saved = planning_save(canonical)
    injured, absence = set(), 0
    for pid, days in long_absences(canonical, saved):
        if before['rotation'].get(pid, 0) >= 12:
            injured.add(pid)
            absence = max(absence, days)
    cover = 0.
    if injured:
        outgoing_ids = {a['id'] for a in outgoing if a.get('kind') == 'player'}
        incoming_ids = {a['id'] for a in incoming if a.get('kind') == 'player'}
        before_cut = {p['id'] for p in before['cuts']}
        after_cut = {p['id'] for p in after['cuts']}
        hurt_before = roster_projection(canonical, team_id, injured | before_cut)
        hurt_after = roster_projection(canonical, team_id, outgoing_ids | injured | after_cut, incoming_ids)
        cover = max(0., hurt_after['strength']-hurt_before['strength']-strength) * min(1., absence/60)
    limit = min(9., 1.5+strength*6+growth*.2+cover*6+(relief*.25 if relief >= 5 else 0))
    capital_limit = 8+strength*30+depth*.6+growth*1.5+cover*30+(relief*2 if relief >= 5 else 0)
    # TRADE-VOLUME-2: a player who takes a real rotation role (more than a backup's 16 minutes) is not a marginal
    # acquisition. Real teams paid one or two second-round picks for one (Isaiah Joe, Aaron Wiggins, Nique Clifford:
    # data/research/real_trades/trades_2025_2027.json); a future second is worth about 12-20 to a team in this game,
    # so the base limit of 8 refused even one. Up to about two seconds, full at 24 minutes.
    capital_limit += ROTATION_ROLE_PICK_ALLOWANCE * min(1., max(0., (incoming_minutes-BACKUP_ROLE_MINUTES)/8))
    # Trade step 4: picks paid to shed salary buy luxury-tax savings, not a rotation upgrade. Real tax teams paid one
    # to three seconds for it (Finney-Smith, LeVert, Saric); the tax saved (trade_tax, AI teams only) is a purpose.
    from .trade_tax import tax_value
    tax_saving = max(0., tax_value(canonical, team_id, incoming, outgoing))
    capital_limit += tax_saving
    limit = min(9., limit+tax_saving*.25)
    # TRADE-MARKET: front-office personality (front_office.pick_allowance). An urgent contender, or a less savvy
    # office that spends picks freely, pays a little more draft value for a player who would not start for it. Bounded
    # (at most about two seconds' worth) and stated in the evaluation notes.
    from .front_office import pick_allowance
    personality_allowance, personality_reason = pick_allowance(canonical, team_id, incoming, outgoing)
    capital_limit += personality_allowance
    first_round_purpose = first_round_pick_purpose(canonical, team_id, incoming, draft_in, draft_out,
                                                   incoming_minutes, growth, tax_saving, relief)
    return {'net_draft_value_spent': round(spend, 4), 'loss_limit': round(limit, 4),
            'first_round_purpose': first_round_purpose,
            'personality_allowance': personality_allowance, 'personality_reason': personality_reason,
            'rotation_gain': round(strength, 4), 'young_upside_gain': round(growth, 4),
            'injury_cover_gain': round(cover, 4), 'net_salary_relief_millions': round(relief, 4),
            'backup_quality_gain': round(depth, 4), 'incoming_rotation_minutes': incoming_minutes,
            'capital_limit': round(capital_limit, 4)}


def role_opportunity_outlook(canonical, team_id, incoming_ids, outgoing_ids, before, after):
    """Price a second non-spacing center as a shared role, not two full starters."""
    from .save import player_position_tokens
    from .trade_wants import player_facts
    players = {p['id']: p for p in canonical.get('players', [])}
    saved = planning_save(canonical)
    unavailable = {h.get('player_id') for h in saved.get('health_states', [])
                   if h.get('availability_status') == 'out' and h.get('return_date', '') > saved['state'].get('current_date', '')}
    def center(pid):
        player = players.get(pid, {})
        if 'C' not in player_position_tokens(player):
            return False
        facts = player_facts(canonical, player)
        return facts.get('spacing') is not None and facts['spacing'] < 65
    adjustment, conflicts = 0., []
    retained = set(before['retained_ids']) & set(after['retained_ids']) - outgoing_ids - unavailable
    for pid in sorted(incoming_ids - unavailable):
        if not center(pid) or pid not in after['retained_ids']:
            continue
        alternatives = [other for other in retained if center(other) and before['rotation'].get(other, 0) >= 20]
        if not alternatives:
            continue
        best = max(alternatives, key=lambda other: player_facts(canonical, players[other]).get('overall', 0))
        gain = player_facts(canonical, players[pid]).get('overall', 0)-player_facts(canonical, players[best]).get('overall', 0)
        minutes = after['rotation'].get(pid, 0)
        overlap = max(0, min(minutes, after['rotation'].get(best, 0)))
        penalty = min(4., overlap*.14) * max(0., 1-max(0., gain)/12)
        lost = sum(before['rotation'].get(other, 0) for other in outgoing_ids
                   if other in players and 'C' not in player_position_tokens(players[other]))
        if lost >= 20 and after['strength']-before['strength'] < .5:
            penalty += min(1., lost/32)
        adjustment -= penalty
        conflicts.append({'incoming_id': pid, 'incumbent_id': best, 'incoming_minutes': minutes,
                          'incumbent_minutes': after['rotation'].get(best, 0), 'quality_gain': round(gain, 2),
                          'complementary_minutes_lost': lost})
    return {'adjustment': round(max(-5., adjustment), 4), 'conflicts': conflicts}


# TRADE-ROSTER-PLACES. A trade during the season that takes an AI team past 15 makes it waive someone that day. Real
# deadline waivers, measured as the game measures a cut (money still owed: the rest of the season's pay plus later
# guaranteed years), against the 2025-26 cap of $154.6M (data/research/contracts_public_players_2026.json; waiver
# dates from Hoops Rumors' 2025 and 2026 deadline recaps): Pat Connaughton (Charlotte, Feb 4 2026: $4.1M of $10.7M
# plus a guaranteed $3.8M for 2026-27) about $7.95M, 5.1%; Mike Conley (Feb 5) $4.1M, 2.6%; Lonzo Ball $3.8M, 2.5%;
# Malaki Branham $1.8M, 1.1%. So a trade may force a cut owed up to 5% of the cap in season. A summer trade's cut is
# made at camp, where the camp rule (contract_protection.ROSTER_CUT_CAP_SHARE, 3%) applies.
TRADE_CUT_CAP_SHARE = 0.05
# Below that ceiling the cut is weighed. A player's price already takes his pay off his value, 0.42 points per $1M of
# salary (the contract_surplus weight in transactions.default_transaction_model_config). Waiving him loses that price
# while the team keeps paying him, so his money still owed is charged at the same rate: the team counts his whole worth
# to it, not just his price. A player who arrives in the trade and is waived is not charged again: his pay is already
# the trade's own salary cost (trade_tax.absorb_cost and the luxury-tax term).
WAIVED_PAY_POINTS_PER_MILLION = 0.42
# AI-OVER-SIGNING follow-up: in the summer the forced cut is made at camp, and the money it wastes is priced the way a
# free-agent signing's planned cut is (contract_protection.DEAD_MONEY_POINTS_PER_MILLION, 2.5 points per $1M). The
# 0.42 above is how a player's price counts his salary in a trade, not what thrown-away money is worth to a team in a
# summer when it could spend it on free agents: that market paid about $0.37M per keep-or-cut point (2.7 points per
# $1M), and for bench players a trade on-court point and a keep-or-cut point are about the same size (0.7-0.85 of one
# per point among players below the median, the after-run's October 1 2028 save). Measured in trade points directly,
# the summer market's price is 4.6-8.8 per $1M, so 2.5 is the cautious end. At 0.42 a summer trade that forced a $4M
# camp cut cost about 1.7 points against margins of 3-20; AI teams made 9 summer trades in three summers that foresaw
# a paid camp cut (the after-run of docs/agents/tasks/ai-over-signing.md). In two one-summer replays at 2.5 the
# number of summer trades was unchanged (26 and 27): one trade that foresaw a $3.3M cut gave way to another. In season
# the deadline-waiver evidence above stands: real teams do waive a player owed a few million to make a trade, so the
# in-season charge is unchanged.
SUMMER_WAIVED_PAY_POINTS_PER_MILLION = 2.5


def trade_roster_outlook(canonical, team_id, incoming, outgoing):
    from . import transactions as tx
    from .contract_protection import ROSTER_CUT_CAP_SHARE, roster_cut_ceiling_millions, waiver_projection
    from .two_way import in_season_limits
    incoming_ids = {a['id'] for a in incoming if a.get('kind') == 'player'}
    outgoing_ids = {a['id'] for a in outgoing if a.get('kind') == 'player'}
    roster = [p for p in canonical.get('players', []) if p.get('team_id') == team_id and not p.get('_inactive_player')]
    # Legacy unit/CLI projections may contain only the traded players.
    if len(roster) < 5 or not incoming_ids | outgoing_ids:
        return None
    before = roster_projection(canonical, team_id)
    after = roster_projection(canonical, team_id, outgoing_ids, incoming_ids)
    baseline_cut_ids = {p['id'] for p in before['cuts']}
    incremental_cuts = [p for p in after['cuts'] if p['id'] not in baseline_cut_ids]
    discarded = incoming_ids & {p['id'] for p in after['cuts']}
    retained_incoming = [a for a in incoming if a.get('kind') != 'player' or a['id'] not in discarded]
    lost_credit = max(0., tx.package_value_for_team(canonical, incoming, team_id, outgoing)
                      - tx.package_value_for_team(canonical, retained_incoming, team_id, outgoing)) if discarded else 0.
    lost_owned = [{'kind': 'player', 'id': p['id']} for p in incremental_cuts if p['id'] not in incoming_ids]
    if lost_owned:
        lost_credit += max(0., tx.package_value_for_team(canonical, lost_owned, team_id))
    saved = planning_save(canonical)
    debts = [waiver_projection(canonical, saved, p, team_id) for p in incremental_cuts]
    share = TRADE_CUT_CAP_SHARE if debts and in_season_limits(saved) else ROSTER_CUT_CAP_SHARE
    cost = sum(d['remaining_cost_millions'] for d in debts)
    state = next((s for s in canonical.get('team_strategic_states', []) if s.get('team_id') == team_id), {})
    phase = state.get('window_phase')
    competitive = phase in {'peak', 'entering'} or state.get('phase') in {'contending', 'contending_with_future_upside'}
    delta = after['strength']-before['strength']
    # AI-TRADES-SENSE: an incoming player out for much of the season counts in the projected rotation only for the
    # part of it he will play (trade_injury.missed_shares).
    from .trade_injury import missed_shares
    hurt_in = {pid: missed_shares(canonical, pid)[0] for pid in incoming_ids}
    hurt_in = {pid: share for pid, share in hurt_in.items() if share > 0}
    if hurt_in and delta > 0:
        healthy_after = roster_projection(canonical, team_id, outgoing_ids, incoming_ids - set(hurt_in))
        missed = max(hurt_in.values())
        delta = (1 - missed) * delta + missed * min(delta, healthy_after['strength']-before['strength'])
        after = {**after, 'strength': before['strength'] + delta}
    money_charge = sum(d['remaining_cost_millions'] for d in debts if d.get('player_id') not in incoming_ids) \
        * (WAIVED_PAY_POINTS_PER_MILLION if in_season_limits(saved) else SUMMER_WAIVED_PAY_POINTS_PER_MILLION)
    adjustment = delta*(4 if competitive else 1) - lost_credit - money_charge
    system_fit = system_fit_discount(canonical, team_id, incoming, delta, state)
    adjustment -= system_fit
    role_opportunity = role_opportunity_outlook(canonical, team_id, incoming_ids, outgoing_ids, before, after)
    adjustment += role_opportunity['adjustment']
    plan = canonical.get('team_plans', {}).get(team_id, {})
    values = tx.player_asset_values_by_id(canonical)
    best_departing = max((float(values.get(pid, {}).get('on_court_value') or 0) for pid in outgoing_ids), default=0)
    principal_ids = [pid for pid in outgoing_ids if float(values.get(pid, {}).get('on_court_value') or 0) >= best_departing-4]
    from .team_planning import review_frees
    reviewing = bool(review_frees(plan, principal_ids) or plan.get('route') == 'review_core_ceiling_and_retool_alternatives')
    burdened = bool(principal_ids) and all(float(values.get(pid, {}).get('contract_surplus') or 0) <= -16
                   or float(values.get(pid, {}).get('health_risk') or 0) >= 30 for pid in principal_ids)
    salary_relief = (tx.package_salary(canonical, outgoing) or 0)-(tx.package_salary(canonical, incoming) or 0)
    financial_exit = burdened and salary_relief >= 5_000_000
    departure_price = max((float(values.get(pid, {}).get('player_value') or 0) for pid in principal_ids), default=0)
    credible_young_return = False
    for pid in incoming_ids:
        player, value = tx.player_by_id(canonical, pid), values.get(pid, {})
        if (player and float(player.get('display_age', player.get('age')) or 99) <= 25
                and float(value.get('on_court_value') or 0) >= max(60, best_departing-18)
                and float(value.get('development_upside') or 0) >= 12
                and float(value.get('player_value') or 0) >= departure_price*.6):
            credible_young_return = True
    timeline_exchange = phase == 'entering' and credible_young_return
    issue = None
    if competitive and delta < -.75 and not reviewing and not financial_exit and not timeline_exchange:
        issue = 'Trade materially weakens the competing rotation without an injury, core-review or costly-contract exit.'
    elif any(d['unquantified'] for d in debts):
        issue = 'Required final-roster cuts have unresolved salary obligations.'
    elif debts and max(d['remaining_cost_millions'] for d in debts) > roster_cut_ceiling_millions(saved, share):
        # TRADE-ROSTER-PLACES: the forced cut is the end of the bench; when even that player is owed more than real
        # teams have waived after a trade (or, in summer, at camp), the team doesn't make the trade.
        issue = f'Making room would mean waiving a player still owed more than {share:.0%} of the cap.'
    investment = pick_investment_outlook(canonical, team_id, incoming, outgoing, before, after, cost)
    if investment and not investment.get('first_round_purpose', True):
        issue = issue or ('A first-round pick buys a rotation player or real young upside, not depth '
                          'this deal would not play.')
    if pick_investment_overspent(investment):
        issue = issue or 'Draft spending exceeds the rotation, depth, upside, injury-cover and salary benefits of this marginal acquisition.'
    return {'before_strength': before['strength'], 'after_strength': after['strength'],
            'strength_delta': round(delta, 4), 'adjustment': round(adjustment, 4), 'issue': issue,
            'cuts': deepcopy(debts), 'discarded_incoming_ids': sorted(discarded),
            'lost_asset_credit': round(lost_credit, 4), 'waiver_cost_millions': round(cost, 4),
            'waiver_money_charge': round(money_charge, 4),
            'before_rotation': before['rotation'], 'after_rotation': after['rotation'],
            'role_opportunity': role_opportunity,
            'pick_investment': investment, 'system_fit_discount': round(system_fit, 4)}


def outlook_note(outlook):
    """The final-roster part of a trade evaluation's notes: the strength change and, when the trade takes the team past
    15, whom it would waive, the value it loses with them and the charge for the money they are still owed."""
    cuts = outlook.get('cuts') or []
    waived = (f" (waives {', '.join(str(c.get('player_name') or c.get('player_id')) for c in cuts)}: value lost "
              f"{outlook['lost_asset_credit']:.1f}, money still owed {outlook.get('waiver_money_charge', 0):.1f})"
              if cuts else '')
    return (f" Final roster: strength {outlook['strength_delta']:+.2f}; incremental waiver cost "
            f"${outlook['waiver_cost_millions']:.2f}M{waived}. {outlook['issue'] or ''}")


SYSTEM_FIT_FULL_DELTA = 0.5  # a projected rotation loss this large removes the whole generic fit credit


def system_fit_discount(canonical, team_id, incoming, delta, state):
    """How much of the generic fit credit for incoming players the engine's own projection takes back (TRADE-DEADLINE).

    The fit credit in a player's price (transactions.team_fit_for_player) comes from the team's phase, listed needs and
    position depth: it never looks at the players already there or how the team plays. The user's principle: a front
    office works with the hand it's dealt, so the current core and the coach's system define fit, and only a team
    starting a full rebuild picks a new identity. The engine already projects the team's rotation strength after the
    trade from its own team model (the same features the game simulation uses: spacing, creation, defense, rebounding,
    rim protection of the players who would actually play); when that projection says the rotation gets worse, the
    need the generic credit assumed is not really met. So that credit is taken back in proportion to the projected
    loss, all of it at SYSTEM_FIT_FULL_DELTA. Modest and one-sided: it never adds value, it applies only to deals that
    reach the full check (the projection is cached there), and rebuilding teams keep their generic credit. Example
    (2027 deadline save): Jonathan Kuminga to Golden State carries +9.6 of generic fit, but the projection says Golden
    State's rotation gets 0.26 worse with him (Sam Hauser: 0.68 better), so about 5.1 of it is taken back."""
    if delta >= 0 or not incoming or state.get('window_phase') == 'rebuilding' or state.get('phase') == 'rebuilding':
        return 0.0
    from . import transactions as tx
    values = tx.player_asset_values_by_id(canonical)
    credit = 0.0
    for asset in incoming:
        if asset.get('kind') != 'player':
            continue
        player = tx.player_by_id(canonical, asset.get('id'))
        if not player:
            continue
        valuation = tx.valuation_or_fallback(values, player['id'], player)
        credit += max(0.0, tx.scaled_team_fit(canonical, player, valuation, state))   # the credit the ledger gave
    return credit * min(1.0, -delta / SYSTEM_FIT_FULL_DELTA)


def live_roster_issues(canonical, saved, proposal, *, candidate=None, config=None, _materialization=None):
    from . import transactions as tx
    from .save import canonical_with_save, human_controlled_team_ids
    canonical = tx.canonical_mapping(canonical)
    participants = set(tx.trade_team_ids(proposal))-human_controlled_team_ids(saved)
    if not participants or not any(sum(p.get('team_id') == tid for p in canonical.get('players', [])) >= 5 for tid in participants):
        return []
    active = tx.with_transaction_context(
        _materialization.active() if _materialization is not None
        else canonical_with_save(canonical, copy_plain(saved)))
    candidate = candidate or {}
    active = tx.canonical_with_pending_pick_terms(active, candidate.get('pick_obligation_terms'))
    # Fresh league-wide valuations/ranks/pick context above remain mandatory.
    # Share only forecasts inside this validation, never a search approval or
    # an index from before this (or a preceding) transaction.
    from .roster_forecast import ForecastSnapshot
    active['_roster_forecast_snapshot'] = ForecastSnapshot(active)
    issues = []
    # CAP-ROOM-PLAN: a team clearing room for its named free-agent target (summer_plans.salary_dump) gives salary and
    # picks for nothing on purpose; its roster outlook can't see the free agent, so only the receiving side is
    # re-checked.
    context = candidate.get('free_agency_context') or {}
    planner = context.get('team_id') if context.get('kind') == 'summer_plan_room' else None
    for tid, outgoing, incoming in tx.trade_team_flows(proposal):
        if tid not in participants or tid == planner:
            continue
        outlook = trade_roster_outlook(active, tid, incoming, outgoing)
        if outlook and outlook['issue']:
            issues.append(f"{tx.team_by_id(active, tid)['abbrev']}: {outlook['issue']}")
        elif outlook and outlook.get('pick_investment'):
            from types import SimpleNamespace
            evaluation = tx.evaluate_trade_for_team(active,
                SimpleNamespace(**{**proposal, 'id': candidate.get('evaluation_proposal_id') or proposal['id']}), tid, incoming, outgoing,
                {'status': 'legal', 'issues': [], 'manual_review': []},
                candidate.get('evaluation_seed', 1), config or tx.default_transaction_model_config())
            if evaluation.decision == 'reject_pick_investment':
                issues.append(f"{tx.team_by_id(active, tid)['abbrev']}: Draft-asset overpayment is not justified by this roster's benefits.")
    return issues
