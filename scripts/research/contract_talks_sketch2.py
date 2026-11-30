"""Paper sketch of the talks rules in docs/agents/tasks/contract-negotiation-design.md, part 2 (not game code).
Ask = 1.0. Hidden: his number N and his patience (0-100). Shown: a range that contains N and a patience word."""
import random, statistics as st

BANDS = ((75, "Patient"), (55, "Open"), (35, "Cooling"), (15, "Short"), (-1, "Done"))
word = lambda p: next(w for cut, w in BANDS if p > cut)

def talk(rng, play, width=0.16):
    A = 1.0
    N = rng.uniform(0.88, 1.0)
    pos = rng.uniform(0.2, 0.8)
    L = N - pos * width; H = min(A, L + width)
    P = rng.uniform(55, 92)
    lo, counter, lowballs, days, asked = L, A, 0, 0, False
    while True:
        hi = min(H, counter)
        move = play(dict(lo=lo, hi=hi, word=word(P), counter=counter, L=L, asked=asked))
        if move == "ask":                       # learn his priorities: the range tightens by a third, a little patience
            asked = True; P -= 4
            L2 = N - (N - L) * 0.67; H = N + (H - N) * 0.67; lo = max(lo, L2); L = L2
            continue
        if move == "take":
            v = counter
        else:
            v = move
        days += rng.choice([0, 1, 1, 2, 3])
        for _ in range(days and 1):             # a league event while you wait: his number can move
            r = rng.random()
            if r < 0.10: N *= 1.03; H = max(H, N)
            elif r < 0.16: N *= 0.98
        if v >= N - 1e-9:
            margin = (v - N) / N
            happy = lowballs == 0 and (margin >= 0.02 or P >= 55)
            return dict(price=v, N=N, end="happy" if happy else "grudging", days=days)
        if v < L:
            P -= 30; lowballs += 1
        else:
            gap = (N - v) / A
            P -= 10 + 120 * gap
            q = (v - L) / max(N - L, 1e-9)
            counter -= min(0.6, max(0.05, 0.12 + 0.28 * q + rng.uniform(-0.06, 0.06))) * (counter - N)
            lo = max(lo, v)
        if P <= 15:
            return dict(price=None, N=N, end="over" if lowballs else "hold", days=days)

mid = lambda s, f: s["lo"] + f * (s["hi"] - s["lo"])
plays = {
    "Offer the top of the range at once": lambda s: s["hi"],
    "Ask, then offer high in the range": lambda s: "ask" if not s["asked"] else mid(s, 0.8),
    "Ask, haggle, take his counter when he is Cooling": lambda s: "ask" if not s["asked"] else ("take" if s["word"] in ("Cooling", "Short") else mid(s, 0.5)),
    "Squeeze: haggle until he is Short, then take it": lambda s: "take" if s["word"] == "Short" else mid(s, 0.4),
    "Squeeze and never take his counter": lambda s: mid(s, 0.4),
    "Lowball": lambda s: s["L"] - 0.02,
}
print(f"{'':52}{'pays over':>10}{'happy':>8}{'grudging':>10}{'on hold':>9}{'over':>7}{'days':>6}")
for name, play in plays.items():
    rng = random.Random(11)
    res = [talk(rng, play) for _ in range(30000)]
    deals = [r for r in res if r["price"]]
    share = lambda e: sum(r["end"] == e for r in res) / len(res)
    over = st.mean((r["price"] - r["N"]) / r["N"] for r in deals) * 100 if deals else float("nan")
    print(f"{name:<52}{over:>9.1f}%{share('happy'):>8.0%}{share('grudging'):>10.0%}{share('hold'):>9.0%}{share('over'):>7.0%}{st.mean(r['days'] for r in res):>6.1f}")
