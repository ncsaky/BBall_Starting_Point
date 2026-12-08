"""Prospect presentation using the same skill conversion as signed rookies."""
import json
import math
from datetime import date, timedelta
from hashlib import sha256
from random import Random
from types import SimpleNamespace

from .career_stats import season_summary


# How far drafted players' best later overall ends above the one they enter the league with, in overall points, by
# scouted potential at age 20: one career in ten is worse than "poor", one in ten better than "great". Younger players
# grow more. Measured on 9,600 careers developed by the season's own monthly growth (2027-2031 classes):
# scripts/research/prospect_outcomes.py and prospect_outcomes_fit.py; rerun both when player development changes.
GROWTH_POTENTIAL = (45, 55, 65, 75, 85, 95)
GROWTH = {
    'poor': (.07, .14, .37, .76, 1.29, 1.95),
    'average': (.96, 1.27, 2.15, 3.56, 5.34, 6.56),
    'great': (2.28, 2.75, 4.51, 7.35, 9.95, 11.44),
}
GROWTH_AGE_RATE = .28


def career_growth(outcome, potential, age):
    """Overall points gained from draft night to his best season in a poor, average or great career.

    Potential is the draft model's room to grow, not an overall: it only means something through this table."""
    from .draft import _slot_value
    years = float(age) if age is not None else 20.0
    return (_slot_value(tuple(zip(GROWTH_POTENTIAL, GROWTH[outcome])), potential)
            * math.exp(-GROWTH_AGE_RATE * (years - 20.0)))


_RATINGS_CACHE = {}
_RATINGS_CACHE_LIMIT = 512   # a few classes' worth of scouting reads


def _unsigned_rookie(preview, projected, traits, slot):
    """The player record and trait rows he would have as a rookie with these scouted numbers."""
    from .draft import rookie_player_record, rookie_trait_records

    onboarding = {'draft_year': projected.get('draft_year'), 'overall_pick': slot, 'name': projected.get('name')}
    player = {**rookie_player_record(onboarding, projected, {}, SimpleNamespace(id=None)), **preview,
              'source_kind': 'generated_prospect'}
    return player, rookie_trait_records(player, projected, traits)


def _rookie_ratings(canonical, preview, projected, traits, slot):
    """His card ratings as a rookie with these scouted numbers: the 94-input estimate signed rookies get."""
    from .ratings_model import MODEL_KEY, estimate_prospect
    from .save import player_display_attribute_summary

    player, rows = _unsigned_rookie(preview, projected, traits, slot)
    model = canonical[MODEL_KEY]
    key = (tuple(model['fitted_key']), json.dumps([player, [(row['trait_key'], row['value']) for row in rows]],
                                                  sort_keys=True, default=str))
    if key not in _RATINGS_CACHE:
        if len(_RATINGS_CACHE) >= _RATINGS_CACHE_LIMIT:
            _RATINGS_CACHE.pop(next(iter(_RATINGS_CACHE)))
        context = {'meta': canonical.get('meta', {}), 'players': [player], 'traits': rows}
        _RATINGS_CACHE[key] = estimate_prospect(canonical, context,
                                                lambda: player_display_attribute_summary(context, player['id']))
    return dict(_RATINGS_CACHE[key])


def _scouted_view(canonical, prospect, report, save):
    """What this team knows about him: his record, the numbers and traits its scouts read, and a preview player."""
    from .draft import draft_traits_for_prospect, generated_class_for_context, primary_position_label, rookie_rotation_projection
    from .real_prospects import real_entry_for
    from .talent import modeled
    identity = prospect.get('id') or prospect.get('prospect_id')
    full = next((p for p in canonical.get('draft_prospects', []) if p.get('id') == identity), {})
    saved_class = (save.get('draft_state') or {}).get('draft') or {}
    pending = next((p for p in saved_class.get('draft_prospects', []) if p.get('id') == identity), {})
    pending = pending or next((p.get('prospect') or {} for p in save.get('pending_draft_selections', [])
                    if (p.get('prospect') or {}).get('id') == identity), {})
    generated = {}
    if not full and not pending and prospect.get('draft_year') and (
            prospect.get('league') == 'generated' or real_entry_for(prospect)):
        generated = generated_class_for_context(canonical, str(prospect['draft_year']))
        full = next((p for p in generated['draft_prospects'] if p['id'] == identity), {})
    # Board payloads omit model markers and public-stat priors; recover the
    # authoritative prospect before converting it, including legacy saves.
    full = {**full, **prospect, **pending}
    projected = dict(full)
    # Prospects carry what scouts cannot see (the hidden upside tail and the scouting miss). Before he is signed
    # the user sees only what the AI drafts on: the public numbers, replaced by his own team's scouting report
    # (draft_scouting) whenever there is one - at any coverage, 100% included (draft-boards plan, step 1).
    public = full.get('scouting_prior') or {}
    if public.get('potential') is not None:
        projected['potential'] = float(public['potential'])
    for field, estimate in (('current_ability', 'estimated_current'), ('potential', 'estimated_potential')):
        mid = (report.get(estimate) or {}).get('mid')
        if mid is not None:
            projected[field] = float(mid)
    true_traits = draft_traits_for_prospect(save, identity) or [
        row for row in [*canonical.get('draft_prospect_traits', []), *generated.get('draft_prospect_traits', [])]
        if row.get('prospect_id') == identity
    ]
    estimates = report.get('trait_estimates') or {}
    traits = true_traits
    if estimates:
        traits = [{'trait_key': key, 'value': value['mid']} for key, value in estimates.items()
                  if isinstance(value, dict) and value.get('mid') is not None]
    selected = next((row for row in save.get('incoming_rookies', []) if row.get('prospect_id') == identity), {})
    slot = int(selected.get('overall_pick') or full.get('public_rank') or full.get('rank') or 60)   # boards renumber 'rank'
    minutes, _ = rookie_rotation_projection(projected, slot, talent_model=modeled(projected))
    player = {'id': f'prospect-preview:{identity}', 'position': primary_position_label(full.get('position')),
              'minutes_projection': minutes, 'source_ids': projected.get('source_ids', [])}
    return full, projected, traits, selected, slot, player


# Which scouting reads open each part of the card's ratings page (the scouts reveal traits in a fixed order).
PROFILE_GROUP_TRAITS = {
    'Shooting': {'shooting'}, 'Creation & handle': {'shot_creation'}, 'Defense': {'defense'}, 'Passing': {'passing'},
    'Finishing': {'rim_pressure', 'athleticism'}, 'Post': {'rim_pressure'}, 'Rebounding': {'rebounding'},
    'Off-ball & screens': {'feel'},
}
PROFILE_LAYER_TRAITS = {'physical': {'athleticism'}, 'tendencies': {'feel'}}


def prospect_inputs_profile(canonical, prospect, report, visible, save=None):
    """A prospect's ratings page: the same layers as a signed player's, estimated from what this team's scouts read.

    ``visible`` is the set of scouting traits revealed so far; anything that depends on more is sent as locked, with no
    values in it. None without the 94-input model or a scouting report."""
    from .player_profile import player_profile
    from .ratings_model import MODEL_KEY, estimate_prospect, uses_inputs_model

    if not uses_inputs_model(canonical) or not report.get('trait_estimates'):
        return None
    _, projected, traits, _, slot, preview = _scouted_view(canonical, prospect, report, save or {})
    player, rows = _unsigned_rookie(preview, projected, traits, slot)
    context = {'meta': canonical.get('meta', {}), 'players': [player], 'traits': rows}
    profile = estimate_prospect(canonical, context, lambda: player_profile(context, player['id']))
    if not profile:
        return None

    def locked(group):
        return {'name': group['name'], 'locked': True, 'entries': [], **({'pairs': []} if 'pairs' in group else {})}

    for layer in profile['layers']:
        needed = PROFILE_LAYER_TRAITS.get(layer['key'])
        layer['groups'] = [
            locked(group) if not (needed or PROFILE_GROUP_TRAITS.get(group['name'], set())) <= visible else group
            for group in layer['groups']]
    # No coach decides anything about him yet; only the measurements the physical rows print are kept.
    profile['coach'] = {key: profile['coach'].get(key) for key in ('weight_lbs', 'height_inches')}
    profile['prospect'] = True
    profile.pop('header', None)
    return profile


def prospect_rating_projection(canonical, prospect, report, coverage, save=None):
    from .draft import rookie_trait_records
    from .save import player_display_attribute_summary
    from .ratings_model import uses_inputs_model

    save = save or {}
    full, projected, traits, selected, slot, player = _scouted_view(canonical, prospect, report, save)
    # OVR / OFF / DEF on the one display scale the league's players use (OVERALL-SCALE, 2026-11-21).
    if uses_inputs_model(canonical):
        ratings = _rookie_ratings(canonical, player, projected, traits, slot)
    else:
        context = {'meta': canonical.get('meta', {}), 'players': [player],
                   'traits': rookie_trait_records(player, projected, traits)}
        ratings = player_display_attribute_summary(context, player['id'], reference=canonical)
    from .save import league_holding, players_by_id_index
    holder = league_holding(canonical, selected.get('player_id'))   # drafted since; in the league or already out of it
    signed = selected.get('player_id') if holder else None
    age = full.get('age')
    if signed:
        ratings = player_display_attribute_summary(holder, signed)
        current = players_by_id_index(holder).get(signed) or {}
        age = current.get('display_age') or current.get('age') or age
    # Floor, expected peak and ceiling are his overall today plus what players like him go on to gain. Scouts unsure of
    # his potential give a wider range: the floor takes the low end of their read, the ceiling the high end.
    now = ratings['overall']
    potential = float(projected.get('potential') or 0)
    read = report.get('estimated_potential') or {}

    def grown(outcome, value):
        return round(now + career_growth(outcome, potential if value is None else float(value), age), 1)

    return {'now': now, 'ratings': ratings, 'potential': grown('average', potential),
            'floor': grown('poor', read.get('low')), 'ceiling': grown('great', read.get('high'))}


def college_production(prospect, today=None):
    identity = str(prospect.get('id') or prospect.get('name') or 'prospect')
    year = int(prospect.get('draft_year') or 2027)
    rng = Random(int.from_bytes(sha256(f'college-v1:{identity}:{year}'.encode()).digest()[:8], 'big'))
    big = str(prospect.get('position') or '') in {'C', 'PF'}
    guard = str(prospect.get('position') or '') in {'PG', 'SG'}
    games = rng.randint(25, 35)
    usage = rng.uniform(.65, 1.3)
    mpg = rng.uniform(22, 35)
    fga = rng.uniform(8, 15) * usage
    three_share = rng.uniform(.05, .35) if big else rng.uniform(.25, .58)
    fg2 = rng.uniform(.47, .64) if big else rng.uniform(.42, .57)
    fg3 = rng.uniform(.26, .43)
    ft = rng.uniform(.58, .89)
    opponents = ['Duke', 'Kentucky', 'Kansas', 'UConn', 'Gonzaga', 'Baylor', 'Houston', 'Arizona', 'UCLA', 'Michigan', 'Alabama', 'Auburn']
    logs = []
    for index in range(games):
        attempts = max(2, round(rng.gauss(fga, 3)))
        threes = min(attempts, max(0, round(rng.gauss(attempts * three_share, 1.5))))
        threes_made = sum(rng.random() < fg3 for _ in range(threes))
        twos_made = sum(rng.random() < fg2 for _ in range(attempts - threes))
        fta = max(0, round(rng.gauss(4 * usage, 2.5)))
        ftm = sum(rng.random() < ft for _ in range(fta))
        row = {
            'date': (date(year - 1, 11, 5) + timedelta(days=round(index * 120 / max(1, games - 1)))).isoformat(),
            'college_opponent': opponents[(index + rng.randrange(len(opponents))) % len(opponents)],
            'minutes': round(min(40, max(10, rng.gauss(mpg, 4))), 1),
            'points': twos_made * 2 + threes_made * 3 + ftm,
            'rebounds': max(0, round(rng.gauss(8 if big else 4, 2.5))),
            'assists': max(0, round(rng.gauss(4.5 if guard else 1.8, 1.8))),
            'steals': max(0, round(rng.gauss(1.3, 1))),
            'blocks': max(0, round(rng.gauss(1.8 if big else .3, .8))),
            'turnovers': max(0, round(rng.gauss(2.5 * usage, 1.3))),
            'fga': attempts, 'fgm': twos_made + threes_made,
            'fg3a': threes, 'fg3m': threes_made, 'fta': fta, 'ftm': ftm,
        }
        row['game_score'] = round(max(0, row['points'] + 1.2 * row['rebounds'] + 1.5 * row['assists'] + 3 * row['steals'] + 3 * row['blocks'] - 1.5 * row['turnovers']), 1)
        logs.append(row)
    if today is not None:  # only the games the save's calendar has reached
        logs = [row for row in logs if row['date'] < today.isoformat()]
        games = len(logs)
    fields = ['minutes', 'points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fga', 'fgm', 'fg3a', 'fg3m', 'fta', 'ftm']
    totals = {'games': games, **{key: sum(row[key] for row in logs) for key in fields}}
    summary = season_summary(totals, f'{year-1}-{str(year)[-2:]}', games)
    summary['college_team'] = prospect.get('source_team') or 'College'
    return summary, logs
