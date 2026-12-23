"""One rotation question for the head coach, derived from the existing Stage 2 pair log."""
from .pair_fit import LOG_KEY, pair_key, preferences

WINDOW = 15


def shared_sample(game, a, b):
    """Score and time with at least one creator vs neither, for a game both played.

    Five on court gives ten pairs and four partners per player. Inclusion-exclusion
    counts each point once, even on a possession where both were on. Discard partial logs.
    """
    ids = game.get("ids") or []
    pairs = game.get("p") or []
    if a not in ids or b not in ids or len(pairs) != len(ids) * (len(ids) - 1) // 2:
        return None
    i, j = sorted((ids.index(a), ids.index(b)))
    total = points = one = scored = overlap = together = 0
    active = set()
    for x, y, seconds, pts, _ in pairs:
        total += seconds
        points += pts
        for index in (i, j):
            if index in (x, y):
                one += seconds
                scored += pts
                if seconds:
                    active.add(index)
        if (x, y) == (i, j):
            overlap, together = seconds, pts
    # Pair seconds are rounded per stint record. Points must balance exactly.
    if len(active) != 2 or points % 10 or scored % 4:
        return None
    duration = total / 10
    if duration < 2870 or abs(duration - 2880 - 300 * round((duration - 2880) / 300)) > 10:
        return None
    on, made = one / 4 - overlap, scored // 4 - together
    off, rest = duration - on, points // 10 - made
    if min(made, rest) < 0 or off < -3:
        return None
    return on, made, max(0, off), rest, overlap


def rotation_note(save, team, rows):
    """Pick the two active rotation players with most assists/game before looking at scores."""
    season = save["meta"]["season"]
    games = [g for g in (save.get(LOG_KEY) or {}).get(team, []) if g.get("s") == season]
    base = dict(season=season, games=len(games))
    if len(games) < 5:
        return base
    def available(row):
        return (row.get("plan_minutes", 0) >= 15 and not row.get("next_out") and not row.get("out_reason")
                and (row.get("next_minutes") is None or row["next_minutes"] >= 12)
                and (row.get("assists_per_game") or 0) >= 2 and (row.get("games") or 0) >= 5)
    eligible = sorted((r for r in rows if available(r)), key=lambda r: (-r["assists_per_game"], r["id"]))
    if len(eligible) < 2:
        return base
    a, b = [row["id"] for row in eligible[:2]]
    samples = [sample for g in games[-WINDOW:] if (sample := shared_sample(g, a, b))]
    if len(samples) < 5:
        return base
    on, made, off, rest, both = map(sum, zip(*samples))
    if min(on, off) < 30 * 60:
        return base
    rates = [round(points * 2880 / seconds, 1) for points, seconds in ((made, on), (rest, off))]
    n = len(samples)
    return dict(base, ids=[a, b], sample=n, window=min(len(games), WINDOW),
                mode=preferences(save, team).get(pair_key(a, b), "auto"),
                minutes=[round(on / 60, 1), round(off / 60, 1)], points=[made, rest], rates=rates,
                together=round(both / 60 / n, 1), neither=round(off / 60 / n, 1),
                suggest=rates[0] - rates[1] >= 8 and min(off, both) >= 180 * n)
