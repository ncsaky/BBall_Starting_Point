"""Fit prospect_cards.GROWTH to prospect_outcomes.py's results: how far a prospect's best later overall ends above his
overall on entering the league, by public potential and age (a poor career, the average and a great one).

    python3 scripts/research/prospect_outcomes_fit.py output/prospect-outcomes/s*.json
"""
import json
import math
import sys

KNOTS = (45, 55, 65, 75, 85, 95)
WIDTH = 10.0
POOR, GREAT = 0.10, 0.90


def quantile(pairs, p):
    pairs = sorted(pairs)
    total, seen = sum(w for _, w in pairs), 0.0
    for value, weight in pairs:
        seen += weight
        if seen >= p * total:
            return value
    return pairs[-1][0]


def at(table, potential):
    x = min(max(potential, KNOTS[0]), KNOTS[-1])
    for (x0, y0), (x1, y1) in zip(zip(KNOTS, table), list(zip(KNOTS, table))[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)


rows = [row for path in sys.argv[1:] for row in json.load(open(path))]
data = [(row["public"], row["age"], max(row["path"][1:]) - row["path"][0]) for row in rows]
print(len(data), "careers")
shared = None   # the average's age rate, used for all three so they keep their order
for name, p in (("average", None), ("poor", POOR), ("great", GREAT)):
    best = None
    for rate in [i / 50 for i in range(0, 31)] if shared is None else [shared]:
        table = []
        for knot in KNOTS:
            near = [(gain * math.exp(rate * (age - 20)), (1 - abs(pot - knot) / WIDTH) * math.exp(-rate * (age - 20)))
                    for pot, age, gain in data if abs(pot - knot) < WIDTH]
            table.append(sum(g * w for g, w in near) / sum(w for _, w in near) if p is None else quantile(near, p))
        loss = 0.0
        for pot, age, gain in data:
            miss = gain - at(table, pot) * math.exp(-rate * (age - 20))
            loss += miss * miss if p is None else max(p * miss, (p - 1) * miss)
        if best is None or loss < best[0]:
            best = (loss, rate, [round(v, 2) for v in table])
    shared = best[1]
    print(name, "age rate", best[1], dict(zip(KNOTS, best[2])))
    for low, high in ((40, 50), (50, 60), (60, 70), (70, 80), (80, 90), (90, 100)):
        near = [(gain, at(best[2], pot) * math.exp(-best[1] * (age - 20))) for pot, age, gain in data if low <= pot < high]
        print("  ", low, len(near), "share of careers below:", round(sum(g < f for g, f in near) / len(near), 3),
              "mean gain", round(sum(g for g, _ in near) / len(near), 2), "line", round(sum(f for _, f in near) / len(near), 2))
