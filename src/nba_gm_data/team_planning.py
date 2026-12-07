"""League-relative windows and save-owned intent, not permanent source labels."""
from copy import deepcopy
from datetime import date, timedelta
import hashlib
import json
import math


VERSION = 2
CORE_PATIENCE = 58.0  # TRADE-FOLLOWUPS: the visible patience trait's "patient" band (front_office.PATIENCE_WORDS)
LEGACY_PHASE ={'peak': 'contending', 'entering': 'developing', 'exiting': 'retooling', 'rebuilding': 'rebuilding'}

# How much the season's results move a team's strength (trade 2b). A team's strength was its roster rating plus at most
# +-3 points for its record, so a 29-18 team could stay "rebuilding" and a 15-34 team "on the rise" all season. Now the
# record (point margin and winning percentage, as league z-scores) is blended with the roster rating. The record's
# weight grows with games played: 0.85 * games / (games + 15), so 0.42 after 15 games, 0.62 after 40, 0.69 at the
# deadline and 0.72 at season end (the roster still counts: injuries heal, trades change it). In the NBA, team point
# margin settles quickly (game-to-game noise about 12.5 points against a true-talent spread of about 4.5, so roughly
# 8 games give a half-reliable read); 15 is deliberately slower because the sim's roster rating is itself informative.
# The first two-season test with a lighter weight (at most 0.75, half at 20 games) still had Charlotte "rebuilding"
# at 35-17 on the deadline: the game's roster rating predicts its own results only loosely.
RECORD_WEIGHT_MAX = 0.85
RECORD_WEIGHT_GAMES = 15.0
# And a plain guard from the standings, after RECORD_GUARD_GAMES games in season: a team with a top-third record is
# never labelled rebuilding, and a team with a bottom-third record is never labelled contending or on the rise (it is
# rebuilding, or retooling if its core is aging).
RECORD_GUARD_GAMES = 25
# From July to September the records on file are last season's and the rosters have changed: they count for at most
# this much. Through the playoffs and the draft (to June) the finished season's record still describes the roster.
OFFSEASON_RECORD_WEIGHT = 0.3
# Labels do not flip on small moves: a team keeps its previous label unless the new one still holds with its
# strength moved 1 point (and its trend 0.3) back toward the old label.
HYSTERESIS_STRENGTH = 1.0
HYSTERESIS_TREND = 0.3
# Distance from contending, 0 to 1: how far the team's strength sits below the contender tier (the 4th-best team),
# 0 within 1 point of it and 1 at 6 points or more below. Peak teams are 0. Used to scale how much a team still values
# a veteran's current production (transactions.veteran_present_factor).
CONTEND_LINE_RANK = 4
CONTEND_GAP_FREE = 1.0
CONTEND_GAP_FULL = 6.0
# AI-TRADES-SENSE (label part removed 2026-12-02, RATINGS-PLAYTEST-1202; DEEP_RUN_ROUNDS still sets the trade-tax floor):
# a team that just went deep kept its window. The season review had Cleveland labelled "exiting" on
# July 1, right after winning the title, and trading Evan Mobley for tax savings. Real champions and conference
# finalists with their core under contract run it back (the user: "after a team wins a championship its kind of
# atypical to move such a big piece"). So until the new season's record speaks (RECORD_GUARD_GAMES), a team that won
# at least DEEP_RUN_ROUNDS playoff rounds in the latest postseason with most of that core still on the roster stays a
# contender ("peak"), unless its core is truly aging: a trend at or below DEEP_RUN_AGING_TREND (about a top five
# averaging 33 years old).
DEEP_RUN_ROUNDS = 2
DEEP_RUN_CORE_OVERLAP = 0.5
# TRADE-CORE: winning even one playoff series is a playoff run. It does not change the team's window label, but until
# the new season's record speaks the team does not sell one of its best players cheaply (trade_tax.contender_core_outgoing).
PLAYOFF_RUN_ROUNDS = 1
# CORE-RENEW: the promise to keep a core (``commit_until``) starts with the career and with a major acquisition, so
# from the second summer most computer teams had none, and a champion could trade a starter weeks after the title. The
# user's rule: champions keep their cores. A title (TITLE_ROUNDS series won) promises the core until the next June 30
# (``title_commit_until``), through that summer and the whole next season, while at least DEEP_RUN_CORE_OVERLAP of the
# players who won it are still there. It ends sooner when another champion is crowned. The injury and trade-demand
# reviews (``review_frees``) lift it like any other promise.
TITLE_ROUNDS = 4


def real_title_outcome(active, team_id, core):
    """[the title outcome] when ``team_id`` won the real title the season before the league's first season, else []."""
    from .franchise_ties import real_champions
    season = str((active.get('meta') or {}).get('season') or '')
    if not season[:4].isdigit():
        return []
    start = int(season[:4])
    previous_season = f"{start - 1}-{str(start)[-2:]}"
    abbrev = next((t.get('abbrev') for t in active.get('teams', []) if t.get('id') == team_id), None)
    if not abbrev or real_champions().get(previous_season) != abbrev:
        return []
    return [{'year': str(start), 'rounds_won': TITLE_ROUNDS, 'core_ids': list(core), 'source': 'real_champion'}]


def recent_rounds(outcomes, stamp):
    """Playoff rounds won in the latest postseason, if it was the one just past (0 otherwise)."""
    if not outcomes or len(stamp) < 7:
        return 0
    year, month = int(stamp[:4]), int(stamp[5:7])
    latest = max(outcomes, key=lambda o: str(o.get('year') or ''))
    return int(latest.get('rounds_won') or 0) if str(latest.get('year')) == str(year if month >= 7 else year - 1) else 0


def title_commitment_end(outcomes, owners, team_id):
    """The date a title keeps the champion's core promised: June 30 after the title, or '' when the latest postseason on
    record was not a title or most of the players who won it have left. ``owners`` maps player id to team id."""
    if not outcomes:
        return ''
    latest = max(outcomes, key=lambda o: str(o.get('year') or ''))
    core = latest.get('core_ids') or []
    if int(latest.get('rounds_won') or 0) < TITLE_ROUNDS or not core:
        return ''
    if sum(owners.get(pid) == team_id for pid in core) / len(core) < DEEP_RUN_CORE_OVERLAP:
        return ''
    return f"{int(latest['year']) + 1}-06-30"


# INJURY-NARROW: any core player, even a reserve, 90 days from returning used to switch off the team's protections for
# everyone: the core promise, "picks cannot pay for a star" and "a competing team does not weaken its rotation". A
# reserve due back before opening night let a user buy a team's best player for a pick. Now only one of the team's
# INJURY_REVIEW_TOP best players (by on-court value) who will miss INJURY_REVIEW_SEASON_DAYS of regular season, about
# half of one, opens a review, and the review frees only him (review_frees). A stalled trade talk with a core player
# (core_trade_pressure_review) still opens the whole team, as before.
INJURY_REVIEW = 'serious_core_injury_review'
INJURY_REVIEW_TOP = 3
INJURY_REVIEW_SEASON_DAYS = 90
SEASON_OPENS, SEASON_ENDS = (10, 20), (4, 12)  # the regular season, about: (month, day)


def season_days_missed(from_day, return_day):
    """Days of regular season between two ISO dates: what an injury still costs. Summer days count for nothing."""
    start, back = date.fromisoformat(from_day), date.fromisoformat(return_day)
    return sum(max(0, (min(back, date(year + 1, *SEASON_ENDS)) - max(start, date(year, *SEASON_OPENS))).days)
               for year in range(start.year - 1, back.year + 1))


def review_frees(plan, player_ids):
    """The team's open review lets a trade that sends these players skip its protections. An injury review covers only
    trades whose players are all the injured ones; any other review covers the whole team."""
    exception = (plan or {}).get('review_exception')
    if exception != INJURY_REVIEW:
        return bool(exception)
    ids = set(player_ids)
    return bool(ids) and ids <= set(plan.get('injury_review_ids') or [])


def latest_postseason_rounds(canonical, team_id):
    """Playoff rounds the team won in the latest postseason (0 when it missed or none is on record), counted only
    while most of that postseason's core is still on the roster."""
    plan = (canonical.get('team_plans') or {}).get(team_id) or {}
    outcomes = plan.get('postseason_outcomes') or []
    if not outcomes:
        return 0
    today = str((canonical.get('meta') or {}).get('current_date') or '')
    try:
        year, month = int(today[:4]), int(today[5:7])
    except ValueError:
        return 0
    latest = max(outcomes, key=lambda o: str(o.get('year') or ''))
    recent_year = year if month >= 7 else year - 1
    try:
        if int(latest.get('year') or 0) < recent_year:
            return 0
    except (TypeError, ValueError):
        return 0
    core = set(latest.get('core_ids') or [])
    if core:
        here = sum(1 for p in canonical.get('players', []) if p.get('id') in core and p.get('team_id') == team_id)
        if here / len(core) < DEEP_RUN_CORE_OVERLAP:
            return 0
    return int(latest.get('rounds_won') or 0)


def fresh_off_playoff_run(canonical, team_id):
    """The team won a playoff series in the latest postseason (core still there) and the new season has not yet said
    otherwise: June to September, then its first RECORD_GUARD_GAMES games."""
    if latest_postseason_rounds(canonical, team_id) < PLAYOFF_RUN_ROUNDS:
        return False
    today = str((canonical.get('meta') or {}).get('current_date') or '')
    if 6 <= int(today[5:7]) <= 9:
        return True
    record = (canonical.get('save_team_records') or {}).get(team_id) or {}
    return float(record.get('wins') or 0) + float(record.get('losses') or 0) < RECORD_GUARD_GAMES


def _record_strengths(canonical, rows):
    """Each team's strength implied by its record (league z-scores of point margin and win share mapped onto the
    roster-strength scale) and the weight that record gets."""
    records = canonical.get('save_team_records') or {}
    today = str((canonical.get('meta') or {}).get('current_date') or '')
    month = int(today[5:7]) if len(today) >= 7 and today[5:7].isdigit() else 0
    facts = {}
    for tid in rows:
        record = records.get(tid) or {}
        wins, losses = float(record.get('wins') or 0), float(record.get('losses') or 0)
        games = wins + losses
        if games < 1:
            continue
        margin = (float(record.get('points_for') or 0) - float(record.get('points_against') or 0)) / games
        facts[tid] = (games, wins / games, margin)
    if len(facts) < 4:
        return {}
    def z_scores(index, floor):
        values = [f[index] for f in facts.values()]
        mean = sum(values) / len(values)
        spread = max(floor, (sum((v - mean) ** 2 for v in values) / len(values)) ** 0.5)
        return {tid: (f[index] - mean) / spread for tid, f in facts.items()}
    z_win, z_margin = z_scores(1, 0.08), z_scores(2, 2.5)
    strengths = [row['strength'] for row in rows.values()]
    mean_s = sum(strengths) / len(strengths)
    sd_s = max(1.0, (sum((s - mean_s) ** 2 for s in strengths) / len(strengths)) ** 0.5)
    out = {}
    for tid, (games, _, _) in facts.items():
        weight = RECORD_WEIGHT_MAX * games / (games + RECORD_WEIGHT_GAMES)
        if 7 <= month <= 9:
            weight = min(weight, OFFSEASON_RECORD_WEIGHT)
        z = 0.6 * z_margin[tid] + 0.4 * z_win[tid]
        out[tid] = (mean_s + z * sd_s, weight, z, games if not 7 <= month <= 9 else 0.0)
    return out


def _classify_window(row, rank, share, n_teams, best, future_best):
    """The window label from a team's strength, rank, trend and core (unchanged rules; see window_assessments)."""
    young_window = (rank <= 12 and len(row['ready_young_core']) >= 2
                    and any(age <= 27 and quality >= row['_elite']-4 for age, quality in row['ready_young_core']))
    if rank <= 6 and share >= 1.3/n_teams and best-row['strength'] <= 4.5 and row['strength'] >= 60:
        return 'peak'
    if young_window:
        return 'entering'
    if row['trend'] < -.5 and (rank <= max(12, n_teams*.65) or row['credible_anchors']):
        return 'exiting'
    if row['credible_anchors'] >= 2 or rank <= 12 or (row['core_candidates'] and row['trend'] > .5 and future_best-row['future_strength'] <= 7):
        return 'entering'
    return 'rebuilding'


# TEAM-FIT step 2 (user, 2026-11-30: "Yes, switch them"): window labels come from the projected strength table
# (window_projection.py). Its five windows map onto the four labels the AI reads: "middle" (a team in the picture, or
# holding a star, neither rising nor fading) reads as "entering", the label mid-table teams already had.
PROJECTED_WINDOWS = __import__('os').environ.get('NBA_GM_OLD_WINDOWS') != '1'  # 1: today's rule, for comparison runs
PROJECTED_TO_LABEL = {'peak': 'peak', 'entering': 'entering', 'middle': 'entering', 'exiting': 'exiting',
                      'rebuilding': 'rebuilding'}


# TEAM-FIT step 3 (user 2026-12-01: "Yes, wire into core list"): a team's core is its long-term core, core-for-now and rising
# players from the importance tiers, in place of the league-wide line (within 4 of the league's 90th-percentile value,
# or a high-upside young player). Off with the old window labels (NBA_GM_OLD_WINDOWS=1).
TIERED_CORE = True
CORE_TIERS = ('long_term_core', 'core_for_now', 'rising')
# Continuity: a core player stays core while his tier is at least this (a small dip can't erase a core).
CORE_KEEP_TIERS = ('long_term_core', 'core_for_now', 'rising', 'useful')


def projected_table(canonical, rows, valuations, collect=None):
    """window_projection's table, starting from each team's assessed strength (roster blended with record)."""
    from .window_projection import project_league_windows
    view = {**canonical,
            'team_strategic_states': [{'team_id': tid, 'contention_ceiling': row['strength']} for tid, row in rows.items()],
            'player_asset_valuations': [{'player_id': v.player_id, 'on_court_value': v.on_court_value,
                                         'development_upside': v.development_upside} for v in valuations]}
    return project_league_windows(view, collect=collect) or None


def projected_phase(table, team_id, shift, n_teams):
    """(label, last push) for one team with its projected strength moved by ``shift``. A last push is a contender this
    season only (Golden State with Curry at 38): it reads "exiting", but it is not a seller."""
    from .window_projection import projected_window, shifted_rows
    rows = shifted_rows(table, team_id, shift) if shift else table[team_id]
    window = projected_window(rows, n_teams)
    if not shift:
        table[team_id][0]['_window'] = window
    return PROJECTED_TO_LABEL[window], bool(window == 'exiting' and rows[0]['serious'])


def window_assessments(canonical, states, valuations):
    players = {p['id']: p for p in canonical.get('players', [])}
    team_ids = {s.team_id for s in states}
    by_team = {}
    for v in valuations:
        if players.get(v.player_id, {}).get('team_id') in team_ids and not players[v.player_id].get('_inactive_player'):
            by_team.setdefault(v.team_id, []).append(v)
    league_quality = sorted(v.on_court_value for v in valuations
                            if players.get(v.player_id, {}).get('team_id') in team_ids
                            and not players[v.player_id].get('_inactive_player'))
    elite = league_quality[int((len(league_quality)-1)*.90)] if league_quality else 70
    rows = {}
    for state in states:
        values = sorted(by_team.get(state.team_id, []), key=lambda v: (-v.on_court_value, v.player_id))
        core = []
        future_deltas = []
        ready_young_core = []
        for v in values:
            p = players.get(v.player_id, {})
            age = float(p.get('display_age', p.get('age')) or 27)
            credible_project = age <= 25 and v.development_upside >= 10 and v.on_court_value >= elite-12
            if v.on_court_value >= elite-4 or credible_project:
                core.append(v.player_id)
            if age <= 28 and v.on_court_value >= elite-5:
                ready_young_core.append((age, v.on_court_value))
            if len(future_deltas) < 5 and (p.get('minutes_projection') != 0 or p.get('_trade_value_unavailable')):
                growth = min(5, v.development_upside*.20) if age <= 26 else 0
                decline = max(0, age-29)*.65 + max(0, v.health_risk-12)*.08
                future_deltas.append(growth-decline)
        # A strong ordinary starter isn't automatically a franchise foundation.
        delta = sum(future_deltas)/len(future_deltas) if future_deltas else -3
        rows[state.team_id] = {'strength': state.contention_ceiling, 'roster_strength': state.contention_ceiling,
                               'trend': delta, 'core_candidates': core,
                               'ready_young_core': ready_young_core,
                               'credible_anchors': sum(v.on_court_value >= elite for v in values[:5]),
                               '_elite': elite}
    if not rows:
        return rows
    # The season's results (trade 2b): blend the record-implied strength into the roster rating.
    record_facts = _record_strengths(canonical, rows)
    standing = {tid: 1 + sum(f[2] > fact[2] for f in record_facts.values()) for tid, fact in record_facts.items()}
    for tid, (record_strength, weight, _, _) in record_facts.items():
        row = rows[tid]
        row['strength'] = (1 - weight) * row['roster_strength'] + weight * record_strength
        row['record_weight'] = round(weight, 3)
    for row in rows.values():
        row['future_strength'] = row['strength'] + row['trend']
    plans = canonical.get('team_plans') or {}
    best = max(r['strength'] for r in rows.values())
    future_best = max(r['future_strength'] for r in rows.values())
    mass = sum(math.exp((r['strength']-best)/3.5) for r in rows.values())
    ordered = sorted((r['strength'] for r in rows.values()), reverse=True)
    contend_line = ordered[min(CONTEND_LINE_RANK, len(ordered)) - 1]
    n_teams = len(rows)

    def classify(row, strength, trend):
        trial = dict(row, strength=strength, trend=trend, future_strength=strength + trend)
        rank = 1 + sum(r['strength'] > strength for t, r in rows.items() if r is not row)
        share = math.exp((strength-best)/3.5)/mass
        return _classify_window(trial, rank, share, n_teams, best, future_best), rank, share

    collected = {}
    projected = (projected_table(canonical, rows, valuations, collect=collected)
                 if PROJECTED_WINDOWS and n_teams >= 4 else None)
    for tid, row in rows.items():
        # One aging star can make near-term strength decline while a capable
        # young foundation is still entering its window. Keep both signals.
        phase, rank, share = classify(row, row['strength'], row['trend'])
        previous = (plans.get(tid) or {}).get('window_phase')
        last_push = False
        if projected is not None and tid in projected:
            # TEAM-FIT: the window from each team's projected strength over the next seasons (window_projection),
            # in place of the hard young-core line. Same no-flip rule: the previous label stays if it still holds
            # with this team's projected strength moved HYSTERESIS_STRENGTH either way.
            phase, last_push = projected_phase(projected, tid, 0.0, n_teams)
            if previous and previous != phase and previous in LEGACY_PHASE:
                if any(projected_phase(projected, tid, s * HYSTERESIS_STRENGTH, n_teams)[0] == previous for s in (-1, 1)):
                    phase, last_push = previous, False
        elif previous and previous != phase and previous in LEGACY_PHASE and len(rows) >= 4:
            if any(classify(row, row['strength'] + s * HYSTERESIS_STRENGTH, row['trend'] + t * HYSTERESIS_TREND)[0] == previous
                   for s in (-1, 0, 1) for t in (-1, 0, 1)):
                phase = previous
        fact = record_facts.get(tid)
        if fact and fact[3] >= RECORD_GUARD_GAMES:
            if standing[tid] <= n_teams / 3 and phase == 'rebuilding':
                phase = 'exiting' if row['trend'] < -.5 else 'entering'
            elif standing[tid] > n_teams * 2 / 3 and phase in {'peak', 'entering'}:
                phase = 'exiting' if row['trend'] < -.5 else 'rebuilding'
        # RATINGS-PLAYTEST-1202 (user, 2026-12-02: champions should not be held up as contenders by a special rule): the
        # deep-run label guard (a team two rounds deep stayed "peak" until the new season's record spoke) is gone. Five
        # hands-off Stage 2 seasons without it: every champion's label the next summer came from its own strength (four
        # "peak", one 13th-ranked "entering"), none "exiting" or "rebuilding", and one top-five player traded in the year
        # after a title (as with the guard). The title promise (title_commitment_end) and the price floor on a deep
        # team's top three (trade_tax.contender_core_outgoing) still apply.
        gap = contend_line - row['strength']
        distance = 0.0 if phase == 'peak' else min(1.0, max(0.0, (gap - CONTEND_GAP_FREE) / (CONTEND_GAP_FULL - CONTEND_GAP_FREE)))
        row.update(window_phase=phase, league_rank=rank, contender_index=round(share*100, 3),
                   contend_distance=round(distance, 3), last_push=bool(last_push and phase == 'exiting'))
        if projected is not None and tid in projected:
            row['projected_window'] = projected[tid][0].get('_window')
        row['strength'] = round(row['strength'], 3)
        row['roster_strength'] = round(row['roster_strength'], 3)
        row['future_strength'] = round(row['future_strength'], 3)
        row['trend'] = round(row['trend'], 3)
        row.pop('_elite', None)
    if TIERED_CORE and projected is not None and collected.get('teams'):
        from .window_projection import player_importance
        tiers = player_importance(canonical, labels={tid: row['window_phase'] for tid, row in rows.items()},
                                  collected=collected)
        for tid, row in rows.items():
            team = tiers.get(tid) or {}
            row['importance_tiers'] = {pid: entry['tier'] for pid, entry in team.items()}
            row['core_candidates'] = [pid for pid, entry in sorted(team.items(), key=lambda kv: (-kv[1]['weighted'], kv[0]))
                                      if entry['tier'] in CORE_TIERS]
    return rows


def core_commitment(canonical, team_id, player_id):
    if team_id in canonical.get('_human_team_ids', []):
        return False
    if franchise_icon_kept(canonical, team_id, player_id):
        # In the rare season its owner would hear a historic offer (owner_listens), searches may raise his name;
        # the trade evaluation still demands that offer (transactions.evaluate_trade_for_team).
        return not owner_listens(canonical, team_id, player_id)
    plan = canonical.get('team_plans', {}).get(team_id, {})
    today = str(canonical.get('meta', {}).get('current_date') or '')
    until = max(str(plan.get('commit_until') or ''), str(plan.get('title_commit_until') or ''))
    return bool(player_id in plan.get('core_ids', []) and today and today <= until
                and not review_frees(plan, [player_id]))


# TEAM-FIT (user, 2026-11-30): a computer team does not trade its franchise icon unless he asks out. "There is extreme
# owner loyalty to Steph Curry ... moving him without him demanding it would basically result in the city rioting."
# An icon is franchise_ties' icon (10+ seasons with the team, or 8 as its star, or a homegrown star with 7) who has also
# been a star there (an All-NBA-level season: franchise_ties.STAR_AWARDS or STAR_VALUE; user, 2026-12-07, it used to be
# 18 points a game, which let Nikola Vučević in and kept Draymond Green out): Dwight Powell's twelve Dallas seasons make him an icon on tenure
# alone, and no owner refuses to move a backup center. He asks out through a trade demand this season (the game's
# existing demand, which states its reason in the news) or a trade request on the mood ladder (league_moods.stage_cap
# lets an icon reach it only for a serious reason: a badly losing team in his prime, or past his prime with no route
# back to contention; TRADE-USER-FREEDOM, 2026-12-05, the request used to be invisible here). The protection works through core_commitment, so
# trade searches, counter-offers and trade blocks leave him out, and the trade evaluation refuses any return for him
# (franchise_icon_outgoing). The human team's own icons are the user's call.
ICON_PROTECTION = True
_ICON_MEMO: dict = {}


# "Almost no way" beats "never" (user, 2026-12-06): "The Warriors will never want to move Curry; it's not that teams
# will never try to acquire Curry, but realistic behaviour makes those attempts rare, extremely circumstantial, and
# serious in terms of asset payment." So a protected player (a franchise icon here, a franchise cornerstone in
# trade_stars) has a small seeded chance each season that his owner would hear a historic offer. The chance grows
# when the stars align: the team has no route to contention, he is past 32, or he has complained in public. Real
# cases are about one a decade (Dallas trading Doncic in 2025). LeBron James never (product rule 11). The price in
# that season is trade_stars' historic offer, far above an ordinary star's.
LISTEN_BASE = 0.005           # a season, for each protected player: a content star in his prime on a good team,
                              # about one such season a decade across the league's twenty-odd protected players
LISTEN_NO_ROUTE = 3.0         # the team's window reads rebuilding or middle, and he is LISTEN_PRIME_AGE or older
LISTEN_PRIME_AGE = 28.0       # (a rebuilding team does not shop the young player it is rebuilding around)
LISTEN_OLD_AGE = 32.0
LISTEN_OLD = 3.0
LISTEN_UNHAPPY = 3.0          # he has complained in public (the mood ladder's Unhappy)
LISTEN_CAP = 0.15             # all three together: 13.5%
LISTEN_NO_ROUTE_WINDOWS = frozenset({'rebuilding', 'middle'})


def asked_out(canonical, player_id):
    """He has asked for a trade this season (a trade demand, or the mood ladder's request)."""
    source = (canonical.get('_trade_planning_save') or {}).get('franchise_icons')
    return bool(source) and player_id in source['trade_demand_ids']


def listen_chance(canonical, team_id, player):
    """This season's chance that the owner would hear a historic offer for this protected player."""
    from .transactions import goat_exception_player
    source = (canonical.get('_trade_planning_save') or {}).get('franchise_icons') or {}
    if not player or goat_exception_player(player) or not source.get('roll_seed'):
        return 0.0
    chance = LISTEN_BASE
    age = float(player.get('display_age', player.get('age')) or 27.0)
    window = ((canonical.get('team_plans') or {}).get(team_id) or {}).get('window_phase')
    if window in LISTEN_NO_ROUTE_WINDOWS and age >= LISTEN_PRIME_AGE:
        chance *= LISTEN_NO_ROUTE
    if age >= LISTEN_OLD_AGE:
        chance *= LISTEN_OLD
    if player.get('id') in (source.get('unhappy_ids') or ()):
        chance *= LISTEN_UNHAPPY
    return min(LISTEN_CAP, chance)


def owner_listens(canonical, team_id, player_id):
    """True in the rare season this AI team's owner would hear a historic offer for the player (same answer all
    season: a seeded roll on the save, the season, the team and the player)."""
    source = (canonical.get('_trade_planning_save') or {}).get('franchise_icons') or {}
    if not source.get('roll_seed') or not team_id or team_id in canonical.get('_human_team_ids', []):
        return False
    from .transactions import player_by_id
    chance = listen_chance(canonical, team_id, player_by_id(canonical, player_id))
    if chance <= 0.0:
        return False
    import hashlib
    token = f"{source['roll_seed']}:{source['meta']['season']}:{team_id}:{player_id}:owner_listens"
    roll = int.from_bytes(hashlib.sha256(token.encode()).digest()[:8], 'big') / 2 ** 64
    return roll < chance


def franchise_icon_source(save):
    """What franchise_icon_kept reads from the save, for the trade code's planning view (references, read-only)."""
    season = str((save.get('meta') or {}).get('season') or '')
    opened = f"{season[:4]}-07-01" if season[:4].isdigit() else ''
    demands = {pid for event in save.get('league_events') or []
               if event.get('kind') == 'trade_demand' and str(event.get('date') or '') >= opened
               for pid in event.get('player_ids') or []}
    ladder = ((save.get('player_people') or {}).get('ladder') or {})
    demands = sorted(demands | {pid for pid, row in ladder.items() if (row or {}).get('stage') == 'wants_out'})
    meta = save.get('meta') or {}
    roll_seed = f"{meta.get('id')}:{meta.get('seed')}" if meta.get('id') or meta.get('seed') is not None else ''
    return {'franchise_ledger': save.get('franchise_ledger') or {}, 'incoming_rookies': save.get('incoming_rookies') or [],
            'trade_demand_ids': demands, 'meta': {'season': season}, 'roll_seed': roll_seed,
            'unhappy_ids': sorted(pid for pid, row in ladder.items() if (row or {}).get('stage') == 'unhappy')}


def franchise_icon_kept(canonical, team_id, player_id):
    """An AI team's franchise icon who has not asked out this season (see ICON_PROTECTION)."""
    source = (canonical.get('_trade_planning_save') or {}).get('franchise_icons')
    if not ICON_PROTECTION or not source or not team_id or not player_id:
        return False
    if team_id in canonical.get('_human_team_ids', []) or player_id in source['trade_demand_ids']:
        return False
    key = (player_id, team_id, source['meta']['season'], len(source['franchise_ledger']), len(source['incoming_rookies']))
    kept = _ICON_MEMO.get(key)
    if kept is None:
        from .transactions import player_by_id
        from .franchise_ties import franchise_tie
        player = player_by_id(canonical, player_id)
        if player is None:
            return False
        tie = franchise_tie(source, player, team_id)
        kept = bool(tie['icon'] and tie['star'])
        if len(_ICON_MEMO) >= 50_000:
            _ICON_MEMO.clear()
        _ICON_MEMO[key] = kept
    return kept


def kept_icons_outgoing(canonical, team_id, assets):
    """The kept franchise icons among the players this team would send."""
    from .transactions import player_by_id
    found = (player_by_id(canonical, a.get('id')) for a in assets or []
             if a.get('kind') == 'player' and franchise_icon_kept(canonical, team_id, a.get('id')))
    return [player for player in found if player]


def franchise_icon_outgoing(canonical, team_id, assets):
    """The name of a kept franchise icon among the players this team would send, or ''."""
    for asset in assets or []:
        if asset.get('kind') == 'player' and franchise_icon_kept(canonical, team_id, asset.get('id')):
            from .transactions import player_by_id
            return str((player_by_id(canonical, asset.get('id')) or {}).get('name') or 'He')
    return ''


def title_promise(canonical, team_id):
    """The team's core promise currently rests on its title (used to say why it refuses)."""
    plan = canonical.get('team_plans', {}).get(team_id, {})
    today = str(canonical.get('meta', {}).get('current_date') or '')
    return bool(today and today <= str(plan.get('title_commit_until') or ''))


def acquisition_date(canonical, team_id, core_ids, values):
    from .transactions import transaction_log_flows
    found = ''
    for log in canonical.get('transaction_logs', []):
        if log.get('transaction_type') != 'trade' or log.get('status') not in {'applied', 'applied_to_save_ledger'}:
            continue
        if str(log.get('date') or '') > str(canonical.get('meta', {}).get('current_date') or ''):
            continue
        flows = next((r for r in transaction_log_flows(log) if r[0] == team_id), None)
        if flows is None:
            continue
        _, outgoing, incoming = flows
        premium_arrival = any(a.get('kind') == 'player' and a.get('id') in core_ids
                              and float(values.get(a['id'], {}).get('player_value') or 0) >= 60 for a in incoming)
        investment = any(a.get('kind') in {'pick', 'pick_swap'} or
                         float(values.get(a.get('id'), {}).get('player_value') or 0) >= 35 for a in outgoing)
        if premium_arrival and investment:
            found = max(found, str(log.get('date') or ''))
    return found


def refresh_team_plans(active, save, stamp):
    """Review on date/roster/injury milestones; never from dashboard reads."""
    from .transactions import with_transaction_context
    if save.get('team_plan_review_date', '') > stamp:
        return False
    signature = hashlib.sha256(json.dumps([
        VERSION, stamp[:7], sorted((p['id'], p.get('team_id')) for p in active.get('players', [])),
        sorted((h.get('player_id'), h.get('return_date')) for h in save.get('health_states', [])
               if h.get('availability_status') == 'out' and h.get('return_date')
               and (date.fromisoformat(h['return_date'])-date.fromisoformat(stamp)).days >= 90),
        save.get('ai_trade_pressure_player_ids', []),
        (save.get('playoff_state') or {}).get('status'),
        len(save.get('transaction_logs', [])),
    ], sort_keys=True).encode()).hexdigest()
    if save.get('team_plan_review_signature') == signature:
        return False
    context = with_transaction_context(active)
    values = {v['player_id']: v for v in context.get('player_asset_valuations', [])}
    owners = {p['id']: p.get('team_id') for p in active.get('players', [])}
    players = {p['id']: p for p in active.get('players', [])}
    plans = save.setdefault('team_plans', {})
    from .front_office import traits_view
    offices = traits_view(save)
    from .window_projection import STAR_RANK
    on_team = sorted((float(v.get('on_court_value') or 0.0) for pid, v in values.items()
                      if owners.get(pid) and not players.get(pid, {}).get('_inactive_player')), reverse=True)
    star_line = on_team[min(STAR_RANK, len(on_team)) - 1] if on_team else 99.0
    for state in context.get('team_strategic_states', []):
        tid = state['team_id']
        previous = plans.get(tid, {})
        candidates = list(state.get('core_candidates') or [])
        old_core = [pid for pid in previous.get('core_ids', []) if owners.get(pid) == tid]
        # Continuity has slack; a small rating fluctuation cannot erase a core. With the importance tiers, a core
        # player stays while he is at least a useful piece (TEAM-FIT); otherwise while his value is 52 or more.
        tiers = state.get('importance_tiers') or {}
        if tiers:
            kept = {pid for pid in old_core if tiers.get(pid) in CORE_KEEP_TIERS}
        else:
            kept = {pid for pid in old_core if float(values.get(pid, {}).get('on_court_value') or 0) >= 52}
        core = sorted(set(candidates) | kept)
        acquired = max(acquisition_date(context, tid, core, values), previous.get('major_acquisition_date', ''))
        until = previous.get('commit_until')
        if not previous:
            start_year = int(stamp[:4]) if int(stamp[5:7]) >= 7 else int(stamp[:4])-1
            until = f'{start_year+1}-06-30'
        if acquired and acquired > previous.get('major_acquisition_date', ''):
            until = max(until or '', (date.fromisoformat(acquired)+timedelta(days=365)).isoformat())
        best = sorted((pid for pid, owner in owners.items() if owner == tid and not players[pid].get('_inactive_player')),
                      key=lambda pid: (-float(values.get(pid, {}).get('on_court_value') or 0), pid))[:INJURY_REVIEW_TOP]
        injured = sorted({h['player_id'] for h in save.get('health_states', [])
                          if h.get('player_id') in core and h.get('player_id') in best
                          and h.get('availability_status') == 'out' and h.get('return_date')
                          and season_days_missed(stamp, h['return_date']) >= INJURY_REVIEW_SEASON_DAYS})
        exception = INJURY_REVIEW if injured else None
        if any(pid in set(save.get('ai_trade_pressure_player_ids') or []) for pid in core):
            exception = 'core_trade_pressure_review'
        overlap = len(set(old_core) & set(core))/max(1, len(old_core))
        outcomes = deepcopy(previous.get('postseason_outcomes', [])) if overlap >= .5 else []
        if not previous:
            # TEAM-FIT: a new league remembers last season's real champion (data/research/nba_champions.json): the
            # Knicks won the 2025-26 title, so they start as champions keeping their core (title commitment, strategy).
            outcomes += real_title_outcome(active, tid, core)
        postseason = save.get('playoff_state') or {}
        year = str(postseason.get('year') or '')
        if postseason.get('status') == 'completed' and year and not any(o['year'] == year for o in outcomes):
            rounds = sum(s.get('winner_team_id') == tid for s in postseason.get('series', []))
            outcomes.append({'year': year, 'rounds_won': rounds, 'core_ids': core})
        # TRADE-FOLLOWUPS: the front office's visible patience (front_office.py), not the old hidden profile field.
        # A patient office (front_office.PATIENCE_WORDS: "patient ... with its core") gives a core three playoff
        # disappointments before reviewing it, others two.
        patience = float((offices.get(tid) or {}).get('patience') or 55)
        required = 3 if patience >= CORE_PATIENCE else 2
        stalled = len(outcomes) >= required and all(o['rounds_won'] <= 1 for o in outcomes[-required:])
        phase = state.get('window_phase') or 'rebuilding'
        route = {'peak': 'extend_peak', 'entering': 'patient_growth_then_selective_upgrade',
                 'exiting': 'retool_before_teardown', 'rebuilding': 'acquire_and_develop_foundations'}[phase]
        title_until = title_commitment_end(outcomes, owners, tid)
        title_until = title_until if title_until >= stamp else ''
        held = max(until or '', title_until)
        if stalled and phase != 'peak' and float(state.get('window_trend') or 0) <= .5 and stamp > held:
            route = 'review_core_ceiling_and_retool_alternatives'
        # TEAM-FIT step 4: what the front office does about its window (team_strategy.choose_strategy); the trade
        # AI's phase follows it (transactions.build_team_strategic_states, STRATEGY_WIRED).
        strategy = reason = None
        sell_star = None
        middle_since = None
        if state.get('importance_tiers'):
            from .team_strategy import choose_strategy, team_inputs
            inputs = team_inputs(active, save, state, values, previous, star_line,
                                 last_rounds=recent_rounds(outcomes, stamp), traits=offices.get(tid))
            strategy, reason, details = choose_strategy(inputs)
            if details.get('sell_star') and inputs.get('best') and not franchise_icon_kept(active, tid, inputs['best']['id']):
                sell_star = inputs['best']['id']
            if inputs['window'] == 'middle':
                middle_since = previous.get('middle_since') or inputs['season'] or None
        retool = None
        # TEAM-FIT: a team making a last push (a contender this season only) is not selling its core.
        last_push = bool(state.get('last_push'))
        # TEAM-FIT step 4: a team pushing back in (now or patiently) isn't selling either; a middle team out of patience
        # that retools or rebuilds is.
        pushing = strategy in ('push_now', 'push_patient', 'contend')
        tearing_down = strategy in ('retool', 'rebuild') and phase != 'rebuilding'
        if (len(core) > 1 and stamp > held and not last_push and not pushing
                and (route == 'review_core_ceiling_and_retool_alternatives' or phase == 'exiting' or tearing_down)):
            # TEAM-FIT: never the franchise icon (ICON_PROTECTION); today's rule picked Curry, the oldest core player.
            eligible = [pid for pid in core if (route.startswith('review_') or
                        float(players[pid].get('display_age', players[pid].get('age')) or 27) >= 30)
                        and not franchise_icon_kept(active, tid, pid)]
            if eligible:
                retool = max(eligible, key=lambda pid: (
                    float(players[pid].get('display_age', players[pid].get('age')) or 27)
                    + float(values.get(pid, {}).get('health_risk') or 0)*.15
                    - float(values.get(pid, {}).get('on_court_value') or 0)*.12, pid))
        if sell_star and stamp > held and sell_star in {p for p, o in owners.items() if o == tid}:
            retool = sell_star   # TEAM-FIT step 4: an aging or departing star it would rather trade than lose
        entry = {'version': VERSION, 'reviewed_on': stamp, 'core_ids': core,
                 # TEAM-FIT: each player's importance tier, read by June re-signing and extensions (save.py).
                 'importance_tiers': dict(state.get('importance_tiers') or {}),
                 'strategy': strategy, 'strategy_reason': reason, 'middle_since': middle_since,
                 'window_phase': phase, 'league_rank': state.get('league_rank'),
                 'contender_index': state.get('contender_index'), 'window_trend': state.get('window_trend'),
                 'commit_until': until, 'major_acquisition_date': acquired,
                 'review_exception': exception, 'route': route, 'postseason_outcomes': outcomes[-4:],
                 'retool_candidate_id': retool,
                 'assessment_note': 'Relative fit/strength and bounded development scenario; not calibrated championship odds.'}
        if injured:
            entry['injury_review_ids'] = injured
        if title_until:
            entry['title_commit_until'] = title_until
        plans[tid] = entry
    save['team_plan_review_signature'] = signature
    save['team_plan_review_date'] = stamp
    active['team_plans'] = deepcopy(plans)
    active.pop('_strategy_model_version', None)
    from .trade_wants import refresh_ai_wants
    # Only intent changed above: roster/traits/health/contracts/records/picks
    # and every valuation/league assessment input are unchanged. Wants consume
    # the fresh plans plus the already-built values/states, not trade blocks.
    # Keep active invalidated so a subsequent market search still rebuilds its
    # block with the new commitments. No approval is reused at settlement.
    refresh_ai_wants({**context, 'team_plans': active['team_plans']}, save, stamp)
    active['team_trade_wants'] = deepcopy(save['team_trade_wants'])
    return True
