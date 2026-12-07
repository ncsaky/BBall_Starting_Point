"""A college prospect's season as the save has reached it, for his player page (user, 2026-12-05).

Display only: nothing here feeds ratings, the draft or the league, and nothing is stored in the save. Each game is
drawn from its own seed (save, player, season, game number), so games already played never change as the calendar
moves on. Real seasons before the first season the game plays stay as they were.
"""
from datetime import date, timedelta
from hashlib import sha256
from random import Random

from .career_stats import season_summary

FIRST_PLAYED_SEASON = 2026  # a new career starts in the 2026 offseason
REGULAR_GAMES = 31
OPENING = (11, 3)
REGULAR_DAYS = 125  # early November to early March
MISS_CHANCE = 0.015  # per game: a knock or illness that costs one to four games
BENCH_MINUTES = 12.0
BENCH_SIT_CHANCE = 0.12  # a deep-bench player the coach leaves out


def label(start):
    return f'{start}-{(start + 1) % 100:02d}'


def season_start(day):
    """The college season in progress on `day`, or the one that finished last."""
    return day.year if (day.month, day.day) >= OPENING else day.year - 1


def _rng(*parts):
    return Random(int.from_bytes(sha256(':'.join(str(p) for p in ('college-season-v1', *parts)).encode()).digest()[:8], 'big'))


def schedule(seed, school, start):
    """The school's game dates, the same for every player there: the regular season, then its conference tournament."""
    rng = _rng(seed, school, start)
    opening = date(start, *OPENING)
    step = REGULAR_DAYS / (REGULAR_GAMES - 1)
    dates = [opening + timedelta(days=round(i * step) + (rng.randrange(2) if 0 < i < REGULAR_GAMES - 1 else 0))
             for i in range(REGULAR_GAMES)]
    tournament = date(start + 1, 3, 11)
    return dates + [tournament + timedelta(days=i) for i in range(rng.randint(1, 3))]


def _number(value, fallback=0.0):
    return fallback if value is None else float(value)


def expected_line(seasons, profile, start):
    """Per-game expectations: his real college numbers where there are any, otherwise estimated from his rates."""
    played = [row for row in seasons if int(row.get('games') or 0) > 0]
    line = {}
    if played:
        latest = played[0]
        older = played[1] if len(played) > 1 else None
        weight = int(latest['games']) / (int(latest['games']) + 6) if older else 1.0
        for key in ('mpg', 'ppg', 'rpg', 'apg', 'spg', 'bpg', 'topg', 'fga_per_game', 'fg3a_per_game', 'fta_per_game',
                    'fg3m_per_game', 'fg_pct'):
            now = _number(latest.get(key))
            line[key] = now if older is None else weight * now + (1 - weight) * _number(older.get(key), now)
    else:
        mpg = 40 * _number(profile.get('min_pct'), 55) / 100
        share = mpg / 40
        fga = _number(profile.get('usg'), 20) / 100 * 70 * 0.8 * share
        fta = fga * _number(profile.get('ftr'), 30) / 100
        turnover = min(0.4, _number(profile.get('tov_pct'), 16) / 100)
        line = {
            'mpg': mpg, 'fga_per_game': fga, 'fg3a_per_game': fga * _number(profile.get('three_rate'), 0.35),
            'fta_per_game': fta, 'rpg': (_number(profile.get('orb_pct'), 5) + _number(profile.get('drb_pct'), 13)) * 0.36 * share,
            'apg': _number(profile.get('ast_pct'), 13) * 0.24 * share, 'spg': _number(profile.get('stl_pct'), 1.8) * 0.7 * share,
            'bpg': _number(profile.get('blk_pct'), 2) * 0.35 * share,
            'topg': (fga + 0.44 * fta) * turnover / (1 - turnover), 'fg3m_per_game': 0.0, 'fg_pct': 45.0, 'ppg': 0.0,
        }
        line['fg3m_per_game'] = line['fg3a_per_game'] * _number(profile.get('three_pct'), 0.33)
    # A returning player does a bit more each year.
    grown = 1 + 0.06 * max(0, start - FIRST_PLAYED_SEASON)
    for key in ('ppg', 'rpg', 'apg', 'fga_per_game', 'fg3a_per_game', 'fta_per_game', 'fg3m_per_game'):
        line[key] = line.get(key, 0.0) * grown
    line['mpg'] = min(36.0, line['mpg'] * grown)

    # Shooting percentages: a few early games say little, so lean on his longer record.
    games = int(played[0]['games']) if played else 0
    threes, attempts = line['fg3a_per_game'], line['fga_per_game']
    three_prior = _number(profile.get('three_pct'), 0.33)
    seen = threes * games
    three = (line['fg3m_per_game'] / threes if threes else three_prior)
    three = (three * seen + three_prior * 60) / (seen + 60)
    twos = max(0.0, attempts - threes)
    made_twos = max(0.0, line['fg_pct'] / 100 * attempts - line['fg3m_per_game'] / max(1, grown))
    two = made_twos / twos if twos and played else 0.5
    seen = twos * games
    two = (min(0.75, two) * seen + 0.5 * 90) / (seen + 90)
    free_prior = _number(profile.get('ft_pct'), 0.72)
    free = _number(played[0].get('ft_pct'), free_prior * 100) / 100 if played else free_prior
    seen = line['fta_per_game'] * games
    free = (free * seen + free_prior * 50) / (seen + 50)
    line.update(three=three, two=two, free=free)
    return line


def _count(rng, mean):
    return max(0, round(rng.gauss(mean, 0.9 * max(mean, 0.15) ** 0.5))) if mean > 0 else 0


def _made(rng, attempts, chance):
    return sum(rng.random() < chance for _ in range(attempts))


def _game(rng, line):
    mpg = max(1.0, line['mpg'])
    minutes = min(40.0, max(2.0, rng.gauss(mpg, 3.5)))
    scale = minutes / mpg
    attempts = _count(rng, line['fga_per_game'] * scale)
    threes = min(attempts, _count(rng, line['fg3a_per_game'] * scale))
    free = _count(rng, line['fta_per_game'] * scale)
    form = rng.gauss(0, 0.05)
    threes_made = _made(rng, threes, line['three'] + form)
    twos_made = _made(rng, attempts - threes, line['two'] + form)
    free_made = _made(rng, free, line['free'])
    return {
        'minutes': round(minutes, 1), 'points': 2 * twos_made + 3 * threes_made + free_made,
        'fga': attempts, 'fgm': twos_made + threes_made, 'fg3a': threes, 'fg3m': threes_made, 'fta': free, 'ftm': free_made,
        'rebounds': _count(rng, line['rpg'] * scale), 'assists': _count(rng, line['apg'] * scale),
        'steals': _count(rng, line['spg'] * scale), 'blocks': _count(rng, line['bpg'] * scale),
        'turnovers': _count(rng, line['topg'] * scale),
    }


FIELDS = ('minutes', 'points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fga', 'fgm', 'fg3a', 'fg3m', 'fta', 'ftm')


def season_to_date(seed, player_id, school, line, start, today):
    """One simulated season's per-game line: the games before `today`, out of the school's games before `today`."""
    dates = [day for day in schedule(seed, school, start) if day < today]
    totals = {'games': 0, **{key: 0 for key in FIELDS}}
    out_for = 0
    for number, _ in enumerate(dates):
        rng = _rng(seed, player_id, start, number)
        if out_for:
            out_for -= 1
            continue
        if rng.random() < MISS_CHANCE:
            out_for = rng.randrange(4)
            continue
        if line['mpg'] < BENCH_MINUTES and rng.random() < BENCH_SIT_CHANCE:
            continue
        game = _game(rng, line)
        totals['games'] += 1
        for key in FIELDS:
            totals[key] += game[key]
    return {**season_summary(totals, label(start), len(dates)), 'college_team': school}


def real_prospect_seasons(college, real_seasons, player_id, seed, today, draft_year):
    """Season rows, newest first, for a real college prospect as of `today`."""
    earlier = [row for row in real_seasons if int(str(row.get('season') or '0')[:4]) < FIRST_PLAYED_SEASON]
    current = season_start(today)
    last = min(current, int(draft_year) - 1) if str(draft_year or '').isdigit() else current
    school = college.get('team') or 'College'
    profile = college.get('profile') or {}
    played = [season_to_date(seed, player_id, school, expected_line(real_seasons, profile, start), start, today)
              for start in range(FIRST_PLAYED_SEASON, last + 1)]
    return [*reversed(played), *earlier]
