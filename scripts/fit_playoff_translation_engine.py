#!/usr/bin/env python3
"""Fit the card's "playoff" rating (playoff_translation) to what Stage 2's playoffs actually do (PLAYOFF-TRANSLATE,
user 2026-12-07: "Yes, fit the rating").

Target: each player's share of his Game Score per 36 kept when the same 2025-26 games are played under the playoff
rules instead of the regular-season rules (scripts/research/s2_player_playoff_change.py, 40 seeds, combined file).
Predictors: league percentiles of the player's inputs, averaged in groups: the skill and body groups of
scripts/fit_playoff_translation.py plus the tendencies the playoff rules respond to (involvement, contact-seeking,
drive / pass / post / shoot choices, pull-up and catch shooting, pace, shot difficulty, offensive crashing).
Ridge regression with signs (a group that loses more in the playoffs gets a negative weight), weighted by minutes,
5-fold out-of-fold correlation reported; the out-of-fold ceiling is the target's own reliability (odd against even
seeds). Prints the signed recipe for trait_adapter.SIGNED_SPEC (weights on the percentile scale, |weights| summing
to 1; groups under MIN_SHARE dropped).

    PYTHONPATH=src .venv/bin/python scripts/fit_playoff_translation_engine.py output/playoff-translate/players_s40.json
"""
from __future__ import annotations

import json
import random
import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts"), str(ROOT / "scripts/research")]
from fit_impact_value import ridge, wcorr  # noqa: E402
from fit_playoff_translation import GROUPS as SKILL_GROUPS, scalar  # noqa: E402
from nba_gm_data.app_actions import load_app_canonical  # noqa: E402
from nba_gm_data.ratings_model import effective_inputs, install_inputs_model  # noqa: E402
from nba_gm_data.trait_adapter import _definitions, _percentile  # noqa: E402
from s2_player_playoff_report import add, measures  # noqa: E402

TENDENCY_GROUPS = {
    "involvement": ["T08"], "contact_seeking": ["T18"], "drive_choice": ["T01:drive"], "pass_choice": ["T01:pass"],
    "post_choice": ["T01:post"], "shoot_choice": ["T01:shoot"], "pull_up": ["T03:pull_up"], "catch": ["T03:catch"],
    "pace": ["T05"], "shot_difficulty": ["T04"], "crash": ["T12"],
}
GROUPS = {**SKILL_GROUPS, **TENDENCY_GROUPS}
RIDGE = 3.0
MIN_SHARE = 0.03
MIN_MINUTES = 8000.0     # minutes each way over 40 seeds (about 200 a seed)


TARGET = sys.argv[sys.argv.index("--target") + 1] if "--target" in sys.argv else "kept"   # kept | level | regular


def kept(by_seed, seeds):
    """The target: share of Game Score per 36 kept in playoff games ("kept"), or Game Score per 36 in playoff games
    ("level", --target level)."""
    reg = add(by_seed[s]["regular"] for s in seeds if s in by_seed)
    po = add(by_seed[s]["playoffs"] for s in seeds if s in by_seed)
    if not reg or not po:
        return None, 0.0
    r, p = measures(reg), measures(po)
    if TARGET == "level":
        return p["gs36"], min(reg["minutes"], po["minutes"])
    if TARGET == "regular":
        return r["gs36"], min(reg["minutes"], po["minutes"])
    if TARGET == "onc":   # filled in main(): on-court value x share kept / league share kept
        return (p["gs36"] / r["gs36"] if r["gs36"] > 4 else None), min(reg["minutes"], po["minutes"])
    return (p["gs36"] / r["gs36"] if r["gs36"] > 4 else None), min(reg["minutes"], po["minutes"])


def main():
    data = json.loads(Path(sys.argv[1]).read_text())
    seeds = sorted({s for by in data["totals"].values() for s in by}, key=int)
    canonical = load_app_canonical(ROOT)
    install_inputs_model(canonical, ROOT)
    defs = _definitions()
    keys = sorted({k for g in GROUPS.values() for k in g})
    players = [p for p in canonical["players"] if p.get("team_id")]
    raw = {}
    for p in players:
        inputs = effective_inputs(canonical, p["id"]) or {}
        raw[p["id"]] = {k: scalar(defs, inputs, k) for k in keys}
    tables = {k: sorted(v[k] for v in raw.values() if v[k] is not None) for k in keys}

    def pct(pid, k):
        v = raw[pid].get(k)
        return 0.5 if v is None or not tables.get(k) else _percentile(tables[k], v)

    def feats(pid):
        return [statistics.fmean(pct(pid, k) for k in g) for g in GROUPS.values()]

    rows = []
    odd = [s for s in seeds if int(s) % 2]
    even = [s for s in seeds if not int(s) % 2]
    for pid, by in data["totals"].items():
        if pid not in raw:
            continue
        y, minutes = kept(by, seeds)
        if y is None or minutes < MIN_MINUTES:
            continue
        rows.append((pid, data["names"][pid][0], feats(pid), y, minutes, kept(by, odd)[0], kept(by, even)[0]))
    if TARGET == "onc":
        # Playoff level = the player's evidence-based on-court value (the card's overall) x the share of his game he
        # keeps under Stage 2's playoff rules, relative to the league's share (PLAYOFF-TRANSLATE).
        onc = json.loads((ROOT / "output/playoff-translate/on_court_values.json").read_text())
        mean_kept = sum(r[3] * r[4] for r in rows) / sum(r[4] for r in rows)
        rows = [(r[0], r[1], r[2], onc[r[0]] * r[3] / mean_kept, r[4], r[5], r[6]) for r in rows if r[0] in onc]
        print(f"target: on-court value x share kept / {mean_kept:.3f}")
    halves = [(r[5], r[6]) for r in rows if r[5] is not None and r[6] is not None]
    split = wcorr([a for a, _ in halves], [b for _, b in halves], [1.0] * len(halves))
    reliability = 2 * split / (1 + split)
    w = [m / (m + 8000.0) for *_, m, _, _ in [(r[0], r[1], r[2], r[3], r[4], r[5], r[6]) for r in rows]]
    w = [r[4] / (r[4] + 8000.0) for r in rows]
    y = [r[3] for r in rows]
    X = [r[2] for r in rows]
    mu = [statistics.fmean(c) for c in zip(*X)]
    sd = [statistics.pstdev(c) or 1.0 for c in zip(*X)]
    Z = [[1.0, *[(v - m) / s for v, m, s in zip(x, mu, sd)]] for x in X]
    idx = list(range(len(rows)))
    random.Random(5).shuffle(idx)
    oof = [0.0] * len(rows)
    for fold in (idx[i::5] for i in range(5)):
        held = set(fold)
        train = [i for i in idx if i not in held]
        c = ridge([Z[i] for i in train], [y[i] for i in train], [w[i] for i in train], RIDGE)
        for i in fold:
            oof[i] = sum(a * b for a, b in zip(Z[i], c))
    coef = ridge(Z, y, w, RIDGE)
    names = list(GROUPS)
    raw_w = {g: c / s for g, c, s in zip(names, coef[1:], sd)}
    total = sum(abs(v) for v in raw_w.values())
    recipe = {g: v / total for g, v in raw_w.items() if abs(v) / total >= MIN_SHARE}
    t2 = sum(abs(v) for v in recipe.values())
    recipe = {g: round(v / t2, 3) for g, v in sorted(recipe.items(), key=lambda kv: -abs(kv[1]))}
    print(f"{len(rows)} players; target reliability (odd vs even seeds, full sample) {reliability:.2f}; "
          f"out-of-fold r = {wcorr(y, oof, w):.3f}")
    print("signed recipe:", recipe)
    score = {r[0]: sum(wt * statistics.fmean(pct(r[0], k) for k in GROUPS[g]) for g, wt in recipe.items()) for r in rows}
    order = sorted(score, key=lambda k: -score[k])
    target_order = sorted(rows, key=lambda r: -r[3])
    print("best by recipe:", [data["names"][k][0] for k in order[:15]])
    print("worst by recipe:", [data["names"][k][0] for k in order[-15:]])
    watch = ["James Harden", "Jalen Brunson", "OG Anunoby", "Nikola Jokić", "Luka Dončić", "Shai Gilgeous-Alexander",
             "Stephen Curry", "Giannis Antetokounmpo", "Draymond Green", "Chris Paul", "Jimmy Butler III",
             "Anthony Edwards", "Kawhi Leonard", "Victor Wembanyama", "Trae Young", "Donovan Mitchell"]
    rank_t = {r[0]: i + 1 for i, r in enumerate(target_order)}
    for nm in watch:
        r = next((r for r in rows if r[1] == nm), None)
        if r:
            print(f"  {nm:26s} engine target {r[3]:7.3f} (rank {rank_t[r[0]]:3d})   recipe rank {order.index(r[0]) + 1:3d} of {len(rows)}")
    out = ROOT / f"output/playoff-translate/engine_recipe_{TARGET}.json"
    out.write_text(json.dumps({"oof": {r[0]: o for r, o in zip(rows, oof)}, "target": {r[0]: r[3] for r in rows},
                               "recipe": recipe, "groups": {g: GROUPS[g] for g in recipe}, "players": len(rows),
                               "oof_r": round(wcorr(y, oof, w), 3), "target_reliability": round(reliability, 3)}, indent=1))


if __name__ == "__main__":
    main()
