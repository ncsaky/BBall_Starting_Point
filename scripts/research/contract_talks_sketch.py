"""Paper sketch of the PROPOSED talks rule (not game code): what different ways of bargaining end up paying.
Ask = 1.0. His number N is hidden; a band of fixed width always contains it. He answers P offers (dots)."""
import random, statistics as st

def talk(rng, strategy, width=0.16, share=(0.86, 1.0)):
    A = 1.0
    N = rng.uniform(*share) * A
    pos = rng.uniform(0.2, 0.8)
    L = N - pos * width; H = min(A, L + width)
    P = rng.choice([2, 3, 3, 4])
    lo, counter, dots = L, A, P          # what the user knows: N in (lo, min(H, counter)]
    while True:
        hi = min(H, counter)
        v = strategy(lo, hi, dots, counter, L)
        if v == "take":                  # accept his standing counter
            return counter, False, N
        if v >= N:
            return v, False, N
        if v < L:                        # lowball: two dots, no counter
            dots -= 2
        else:
            q = (v - L) / max(N - L, 1e-9)
            conc = min(0.6, max(0.05, 0.12 + 0.28 * q + rng.uniform(-0.06, 0.06)))
            counter = counter - conc * (counter - N)
            dots -= 1
            lo = max(lo, v)
        if dots <= 0:
            return None, True, N         # talks end

strategies = {
    "Pay his ask at once":            lambda lo, hi, d, c, L: 1.0,
    "Offer the top of the range":     lambda lo, hi, d, c, L: hi,
    "Haggle, then take his counter":  lambda lo, hi, d, c, L: "take" if d == 1 else lo + 0.5 * (hi - lo),
    "Haggle low, then take counter":  lambda lo, hi, d, c, L: "take" if d == 1 else lo + 0.25 * (hi - lo),
    "Haggle and gamble the last dot": lambda lo, hi, d, c, L: lo + 0.5 * (hi - lo),
    "Gamble low on the last dot":     lambda lo, hi, d, c, L: lo + (0.25 if d == 1 else 0.5) * (hi - lo),
    "Lowball every time":             lambda lo, hi, d, c, L: L - 0.02,
}
for name, s in strategies.items():
    rng = random.Random(7)
    res = [talk(rng, s) for _ in range(40000)]
    deals = [(p, n) for p, broke, n in res if not broke]
    broke = sum(1 for _, b, _ in res if b) / len(res)
    if deals:
        print(f"{name:<32} pays {st.mean(p for p, _ in deals):.3f} of ask | {st.mean(p - n for p, n in deals) * 100:4.1f}% of ask above his number | talks end with no deal {broke:5.1%}")
    else:
        print(f"{name:<32} no deals | talks end {broke:5.1%}")
rng = random.Random(7); print("his number averages", round(st.mean(rng.uniform(0.86, 1.0) for _ in range(40000)), 3))
