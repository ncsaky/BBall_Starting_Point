"""Passing-turnover 1216: does the corrected turnover rule treat generated prospects differently from original players?

Reads the league dump of a copy of the late-career Washington save (output/interactions-1216/flats.json + cast.json:
194 original players and 254 generated rookies, Dec 2034). For each player, under the original rule (cards.TURNOVER as
of c657cf0c, to_shift .17) and the corrected rule (branch, to_shift .21):
  1. the shot / post / pass shares and risk appetite (distributions and outliers, generated vs original);
  2. the card's turnover probability per chance at a typical defence (league-average pressure);
  3. simulated turnovers: each player in slot 0 of one fixed support five against three real fives, same random numbers.
Research only; the save is never opened for writing.

    PYTHONPATH=src .venv/bin/python scripts/research/turnover_1216/generated_check.py
"""
import json, math, statistics as st, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts/research/interactions_1216"))
import lab as L
from lab import Player, five
from nba_gm_data.stage2 import cards as C, game as G

OUT = ROOT / "output/turnover-1216"
N = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
flats = json.loads((ROOT / "output/interactions-1216/flats.json").read_text())
cast = json.loads((ROOT / "output/interactions-1216/cast.json").read_text())["players"]
NEW = dict(C.TURNOVER); NEW_SHIFT = G.LOOP["to_shift"]
OLD = {k: v for k, v in json.loads((OUT / "fit_all.json").read_text())["candidates"]["production"]["rule"].items()}
OLD_SHIFT = 0.17
assert NEW_SHIFT == 0.21 and OLD["F.execution"] > 0.019
kind = {p: ("generated" if p.startswith("rookie_") else "original") for p in flats}
group = {p: cast[p]["group"] for p in flats}
sig = lambda z: 1 / (1 + math.exp(-z))

def q(v, ps=(0, .05, .25, .5, .75, .95, 1)):
    s = sorted(v); return [round(s[min(len(s) - 1, int(p * (len(s) - 1) + .5))], 3) for p in ps]

# ---- 1. action mix -----------------------------------------------------------------------------------------------
res = {"n": {k: sum(1 for p in kind.values() if p == k) for k in ("original", "generated")}}
res["inputs"] = {}
for t in ("T01.shoot", "T01.post", "T01.pass", "T01.drive", "T07", "T06", "T08", "S17", "P09"):
    res["inputs"][t] = {k: q([flats[p][t] for p in flats if kind[p] == k]) for k in ("original", "generated")}
print("quantiles [min, 5%, 25%, 50%, 75%, 95%, max]")
for t, d in res["inputs"].items():
    print(f"{t:10} original {d['original']}\n{'':10} generated {d['generated']}")

# ---- 2. card turnover probability ---------------------------------------------------------------------------------
def card(p, rule, shift):
    C.TURNOVER = dict(rule)
    return C.build_card(p, p, flats[p], L.MEANS, group[p])
cards = {}
for tag, rule in (("old", OLD), ("new", NEW)):
    cards[tag] = {p: card(p, rule, None) for p in flats}
C.TURNOVER = dict(NEW)
usage = {p: cards["new"][p].usage for p in flats}
us = sorted(usage.values()); t1, t2 = us[len(us) // 3], us[2 * len(us) // 3]
tier = {p: "low" if usage[p] < t1 else "mid" if usage[p] < t2 else "high" for p in flats}
prob = {tag: {p: sig(cards[tag][p].to_logit + s) for p in flats} for tag, s in (("old", OLD_SHIFT), ("new", NEW_SHIFT))}
res["probability_per_chance"] = {}
print("\nturnover probability per chance at neutral pressure (old rule -> new rule), mean and spread")
for k in ("original", "generated"):
    ids = [p for p in flats if kind[p] == k]
    o, n = [prob["old"][p] for p in ids], [prob["new"][p] for p in ids]
    d = [b - a for a, b in zip(o, n)]
    res["probability_per_chance"][k] = {"old": q(o), "new": q(n), "change_mean": st.fmean(d), "change_sd": st.pstdev(d)}
    print(f"{k:9} old {q(o)}  new {q(n)}  change mean {st.fmean(d):+.4f} sd {st.pstdev(d):.4f}")
print("\nmean probability by position group and usage tier (old -> new), original | generated")
res["by_cell"] = {}
for g in ("guard", "wing", "big"):
    for tr in ("low", "mid", "high"):
        row = {}
        for k in ("original", "generated"):
            ids = [p for p in flats if kind[p] == k and group[p] == g and tier[p] == tr]
            row[k] = (len(ids), st.fmean(prob["old"][p] for p in ids) if ids else None, st.fmean(prob["new"][p] for p in ids) if ids else None)
        res["by_cell"][f"{g}/{tr}"] = row
        f = lambda r: f"n={r[0]:3} {r[1]:.3f}->{r[2]:.3f}" if r[0] else "n=  0"
        print(f"{g:5} {tr:4} {f(row['original'])} | {f(row['generated'])}")
d = sorted(flats, key=lambda p: prob["new"][p] - prob["old"][p])
name = lambda p: f"{cast[p]['name']} ({kind[p][:3]}, {group[p]})"
print("\nbiggest drops:", [(name(p), round(prob['old'][p], 3), round(prob['new'][p], 3)) for p in d[:6]])
print("biggest rises:", [(name(p), round(prob['old'][p], 3), round(prob['new'][p], 3)) for p in d[-6:]])
print("highest new probability:", [(name(p), round(prob['new'][p], 3)) for p in sorted(flats, key=lambda p: -prob['new'][p])[:6]])
print("lowest new probability:", [(name(p), round(prob['new'][p], 3)) for p in sorted(flats, key=lambda p: prob['new'][p])[:6]])
res["outliers"] = {"drops": [(name(p), prob["old"][p], prob["new"][p]) for p in d[:6]], "rises": [(name(p), prob["old"][p], prob["new"][p]) for p in d[-6:]]}

# ---- 3. simulated turnovers in a matched situation ---------------------------------------------------------------
SUPPORT = ("Desmond Bane", "Herbert Jones", "Kon Knueppel", "Daniel Gafford")
def sim(rule, shift, tag):
    C.TURNOVER = dict(rule); G.LOOP["to_shift"] = shift
    mates = five(*SUPPORT)
    for m in mates: m._card = None
    out = {}
    for p in flats:
        c = C.build_card(p, p, flats[p], L.MEANS, group[p])
        me = Player(p, cast[p]["name"], group[p], {}, (), _card=c)
        a = L.arm([me, *mates], N, 1216)
        poss = sum(b[("poss",)] for b in a)
        tov = sum(L.total(b, "tov", 0) for b in a); shots = sum(L.total(b, "try", 0) for b in a)
        out[p] = (100 * tov / poss, 100 * shots / poss)
    return out
simo, simn = sim(OLD, OLD_SHIFT, "old"), sim(NEW, NEW_SHIFT, "new")
C.TURNOVER = dict(NEW); G.LOOP["to_shift"] = NEW_SHIFT
print("\nsimulated own turnovers per 100 team possessions, same fixed support five (old -> new) and his turnover share of (turnovers + shots)")
res["simulated"] = {}
for g in ("guard", "wing", "big"):
    for tr in ("low", "mid", "high"):
        row = {}
        for k in ("original", "generated"):
            ids = [p for p in flats if kind[p] == k and group[p] == g and tier[p] == tr]
            if not ids: row[k] = (0, 0, 0); continue
            row[k] = (len(ids), st.fmean(simo[p][0] for p in ids), st.fmean(simn[p][0] for p in ids))
        res["simulated"][f"{g}/{tr}"] = row
        f = lambda r: f"n={r[0]:3} {r[1]:.2f}->{r[2]:.2f} ({100 * (r[2] / r[1] - 1):+.1f}%)" if r[0] else "n=  0"
        print(f"{g:5} {tr:4} {f(row['original'])} | {f(row['generated'])}")
for k in ("original", "generated"):
    ids = [p for p in flats if kind[p] == k]
    o, n = [simo[p][0] for p in ids], [simn[p][0] for p in ids]
    rel = [b / a - 1 for a, b in zip(o, n) if a > 0]
    res[f"simulated_all_{k}"] = {"old_mean": st.fmean(o), "new_mean": st.fmean(n), "relative_change_mean": st.fmean(rel), "relative_change_sd": st.pstdev(rel),
                                 "worst_rise": max(rel), "worst_drop": min(rel)}
    print(f"{k:9} all: {st.fmean(o):.2f} -> {st.fmean(n):.2f} per 100 possessions; per-player relative change mean {100 * st.fmean(rel):+.1f}% sd {100 * st.pstdev(rel):.1f}% range {100 * min(rel):+.0f}% to {100 * max(rel):+.0f}%")
o_ids = [p for p in flats if kind[p] == "original"]; g_ids = [p for p in flats if kind[p] == "generated"]
print("shots per 100 (usage unchanged by the rule): original", round(st.fmean(simn[p][1] for p in o_ids), 2), "generated", round(st.fmean(simn[p][1] for p in g_ids), 2))
(OUT / "generated_check.json").write_text(json.dumps(res, indent=1, default=float))
