"""Read-only Stage 2 sensitivity audit. Run with PYTHONPATH=src, no career required."""
from __future__ import annotations

import argparse
import csv
import hashlib
import importlib.util
import json
import math
import random
import re
import sys
from pathlib import Path

from nba_gm_data import pair_fit as pf
from nba_gm_data.box_rates import flatten_inputs
from nba_gm_data.ratings_model import load_league_inputs
from nba_gm_data.stage2.cards import build_card, means_for, _FLAT_REQUIRED
from nba_gm_data.stage2.engine import league_constants
from nba_gm_data.stage2.game import Game, TeamState, LOOP
from nba_gm_data.stage2.coach import COACH
from nba_gm_data.stage2.game_contexts import player_directory
from nba_gm_data.trait_adapter import ADAPTER_SPEC, trait_input_weights

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output/input-impact-1215"
PROTO = ROOT / ".claude/worktrees/offer-proto-1215/src/nba_gm_data/roster_fit.py"


def load_fit(path):
    # Use the original Pass 5 pair selection logic, loaded against this checkout's game code.
    spec = importlib.util.spec_from_file_location("nba_gm_data._audit_fit", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def names():
    doc = (ROOT / "docs/agents/tasks/unused-ratings.md").read_text()
    return {k: v.strip() for k, v in re.findall(r"^\| ([PTFS]\d\d(?:\.\w+)?) ([^|]+)\|", doc, re.M)}


def changed(a, b):
    if isinstance(a, (tuple, list)):
        return any(changed(i, j) for i, j in zip(a, b, strict=True))
    if isinstance(a, (int, float)):
        return abs(a - b) > 1e-11
    return a != b


def fields(a, b):
    # Never count the raw record, duplicate cumulative menu or the intermediate foul profile.
    return {k for k in a.__slots__ if k not in ("flat", "foul", "menu_cum")
            and changed(getattr(a, k), getattr(b, k))}


def play(five, other, lg, seed):
    def team(cs, tag):
        t = TeamState(tag, tag, cs, [48.] * 5, list(range(5)), [c.group for c in cs], 0., 0., lg)
        t.on = list(range(5))
        return t
    a, b = team(five, "A"), team(other, "B")
    Game(a, b, random.Random(seed), loop={"coach": 0.0}).play()
    return a.stats, b.stats, (a.points, b.points)


def cases(players, directory, n):
    rng = random.Random(1215)
    pools = {g: [p for p in players if directory[p]["group"] == g] for g in ("guard", "wing", "big")}
    for pool in pools.values():
        rng.shuffle(pool)
    for i in range(n):
        focus = ("guard", "wing", "big")[i % 3]
        pid = pools[focus][i // 3]
        team, opp = [pid], []
        for g, size in zip(pools, (2, 2, 1)):
            take = rng.sample([p for p in pools[g] if p != pid], 2 * size - int(g == focus))
            team.extend(take[size:])
            opp.extend(take[:size])
        yield team, opp


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fit", type=Path, default=PROTO)
    parser.add_argument("--seeds", type=int, default=4)
    parser.add_argument("--lineups", type=int, default=12)
    parser.add_argument("--confirm", action="store_true", help="Run after the main sweep with the same parameters")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    rf = load_fit(args.fit)
    raw = load_league_inputs(ROOT)
    target = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    directory = player_directory(ROOT)
    flat = {p: flatten_inputs(x) for p, x in raw.items()}
    players = sorted(p for p in raw if p in directory and (target.get(p, {}).get("minutes") or 0) >= 1000
                     and set(_FLAT_REQUIRED) <= flat[p].keys())
    labels = names()
    assert len(labels) == 94 and all(raw[p].keys() == labels.keys() for p in players)
    means, lg, ladder = means_for(ROOT), league_constants(ROOT), pf._ladder(ROOT)
    pairs = list(cases(players, directory, args.lineups))
    def build(p, f):
        return build_card(p, p, f, means, directory[p]["group"])
    pool = {p: build(p, flat[p]) for p in players}

    def options(five):
        members = [rf.Member(c.pid, c.name, c, 32.,
                             {k: pf._pct(ladder, k, v) for k, v in pf._traits(c).items()}) for c in five]
        return {(b, k, p): v for (b, k), providers in rf.pair_options(ROOT, members).items()
                for p, v in providers.items()}

    # Negative controls, including a swap of two different pass types that keeps mean delivery equal.
    team, opp = pairs[0]
    a, b = [[pool[p] for p in side] for side in (team, opp)]
    assert play(a, b, lg, "control") == play(a, b, lg, "control")
    k1, k2 = "F04.execution", "F06.execution"
    swapped = 0
    for p in players:
        if flat[p][k1] != flat[p][k2]:
            swap = flatten_inputs({**raw[p], k1: raw[p][k2], k2: raw[p][k1]})
            assert not fields(build(p, swap), pool[p])
            swapped += 1
    meta = dict(players=len(players), lineups=pairs, seeds=args.seeds, swaps=swapped,
                fit_sha256=hashlib.sha256(args.fit.read_bytes()).hexdigest())
    if args.confirm:
        assert json.loads((OUT / "settings.json").read_text()) == json.loads(json.dumps(meta))
        with (OUT / "coverage.csv").open() as fp:
            prior = {r["key"]: r for r in csv.DictReader(fp)}
        assert len(prior) == 94
    else:
        (OUT / "settings.json").write_text(json.dumps(meta, indent=2))
    print(len(players), "rotation players,", swapped, "distinct lob/kick swaps", flush=True)
    rows = []
    for key, name in labels.items():
        # Swap a whole observed record so mixtures retain their normalization and derived fields are rebuilt.
        comps = sorted(k for k in flat[players[0]] if k == key or k.startswith(key + "."))
        assert comps
        def span(k):
            xs = sorted(flat[p][k] for p in players)
            return xs[round(.9*(len(xs)-1))] - xs[round(.1*(len(xs)-1))]
        axis = max(comps, key=span)
        ordered = sorted(players, key=lambda p: flat[p][axis])
        donors = [ordered[round(q*(len(players)-1))] for q in (.1, .9)]
        if args.confirm:
            if int(prior[key]["changed_boxes"]):
                continue
            if not prior[key]["card"]:
                for p in players:
                    altered = build(p, flatten_inputs({**raw[p], key: raw[donors[1]][key]}))
                    assert not fields(pool[p], altered), (key, p)
                if key in ("P11", "P12"):
                    k = COACH["k_conditioning"] if key == "P11" else -COACH["k_recovery"]
                    print(key, "stint or rest multiplier", math.exp(k * span(axis) / 25))
                print(key, len(players), "cards unchanged")
                continue
            if key == "P06":
                assert LOOP["k_trans_speed"] == 0.
                continue
            assert key in {"P05", "S06"}
            gaps = []
            hits = 0
            for i, (team, opp) in enumerate(pairs):
                p = team[0]
                lo, hi = [build(p, flatten_inputs({**raw[p], key: raw[d][key]})) for d in donors]
                if key == "S06":
                    gaps.append(max(abs(1/(1+math.exp(-x)) - 1/(1+math.exp(-y)))
                                    for x, y in zip(hi.make_logit, lo.make_logit)))
                else:
                    gaps.append((hi.burst-lo.burst)*LOOP["k_beat"])
                left, right = [[c] + [pool[t] for t in team[1:]] for c in (lo, hi)]
                other = [pool[t] for t in opp]
                for j in range(20):
                    seed = f"extra1215-{i}-{j}"
                    hits += play(left, other, lg, seed) != play(right, other, lg, seed)
            print(key, hits, "of", len(pairs)*20, "additional paired games changed, range", min(gaps), max(gaps))
            continue
        touched, traits, terms = set(), set(), set()
        games = scores = tags = weights = 0
        for i, (team, opp) in enumerate(pairs):
            p = team[0]
            lo, hi = [build(p, flatten_inputs({**raw[p], key: raw[d][key]})) for d in donors]
            diff = fields(lo, hi)
            touched.update(diff)
            x, y = pf._traits(lo), pf._traits(hi)
            traits.update(k for k in x if changed(x[k], y[k]))
            left, right = [[c] + [pool[t] for t in team[1:]] for c in (lo, hi)]
            other = [pool[t] for t in opp]
            u, v = options(left), options(right)
            tags += u.keys() != v.keys()
            delta = {k for k in u.keys() | v.keys() if k not in u or k not in v or changed(u[k], v[k])}
            weights += bool(delta)
            terms.update(k[1] for k in delta)
            for j in range(args.seeds):
                seed = f"input1215-{i}-{j}"
                first, second = play(left, other, lg, seed), play(right, other, lg, seed)
                games += first != second
                scores += first[2] != second[2]
                if not diff:
                    assert first == second, key
        derived = [t for t in ADAPTER_SPEC if trait_input_weights(t).get(key)]
        row = dict(key=key, name=name, axis=axis, low=flat[donors[0]][axis], high=flat[donors[1]][axis],
                   card=" ".join(sorted(touched)), fit_traits=" ".join(sorted(traits)),
                   pair_reasons=" ".join(sorted(terms)), changed_links=tags, changed_links_or_weight=weights,
                   changed_boxes=games, changed_scores=scores, paired_games=args.seeds * len(pairs),
                   derived_traits=" ".join(derived))
        rows.append(row)
        print(key, row["card"] or "-", games, tags, flush=True)
        with (OUT / "coverage.csv").open("w") as f:
            writer = csv.DictWriter(f, fieldnames=row.keys())
            writer.writeheader()
            writer.writerows(rows)
    if not args.confirm:
        assert len(rows) == 94


if __name__ == "__main__":
    main()
