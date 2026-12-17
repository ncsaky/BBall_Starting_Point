"""Passing-turnover 1216: how stable is the sign of passing execution in the turnover fit? Resample the rotation players
(with replacement, 200 times) and refit two specifications on the cached replay trace of the unchanged production rule:
  old terms (the twelve terms of the earlier rules, every sign free) and old terms + shot / post mix (every sign free).

    PYTHONPATH=src .venv/bin/python scripts/research/turnover_1216/bootstrap.py output/turnover-1216/trace.pkl
"""
import json, pickle, random, statistics as st, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts/research"))
import s2_turnover_fit as F

trace, box, _ = pickle.loads(Path(sys.argv[1]).read_bytes())
data = F.build_data(trace, box)
rng = random.Random(1216)
out = {}
for name, terms in (("old terms", F.TERMS), ("old terms + shot/post mix", F.TERMS + F.MIX)):
    F.design(data, terms)
    beta0 = [F.C.TURNOVER["constant"]] + [F.C.TURNOVER.get(t, 0.0) for t in terms]
    if name != "old terms":
        beta0 = [-1.0] + [0.0] * len(terms)
    draws = []
    for _ in range(200):
        rows = [data[rng.randrange(len(data))] for _ in data]
        draws.append(F.fit_rule(rows, beta0, {}))
    idx = {t: i + 1 for i, t in enumerate(terms)}
    res = {}
    for t in ("F.execution", "log T07", "S20", "S16", "P08", "log T01.shoot"):
        if t in idx:
            v = sorted(b[idx[t]] for b in draws)
            res[t] = {"median": round(v[100], 5), "p05": round(v[10], 5), "p95": round(v[189], 5), "share_positive": round(sum(x > 0 for x in v) / 200, 2)}
    out[name] = res
    print(name, json.dumps(res, indent=1), flush=True)
(ROOT / "output/turnover-1216/bootstrap.json").write_text(json.dumps(out, indent=1))
