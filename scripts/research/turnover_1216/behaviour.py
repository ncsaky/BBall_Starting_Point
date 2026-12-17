"""Passing-turnover 1216: what does each candidate turnover rule do to a team when one player's passing changes?

Uses the possession lab of the interactions research (scripts/research/interactions_1216/lab.py): the engine's own
`Game.possession`, common random numbers, paired standard errors. The rule under test is put into `cards.TURNOVER` in
this process only, so every card (his, his teammates', the opposing fives) is built with it. Nothing is written to src/.

Experiments (each in points per 100 possessions, or turnovers per 100):
  elite   six elite passers: their own passing grades against a poor passer's (Gafford's), as in the first research
  dose    +5 and +10 grade points on all nine passing execution families, for elite, moderate and weak passers, at
          different usage levels, positions and risk appetites. Passing recognition is not changed (the engine ignores it)
  skills  +10 on one other skill at a time (handle security, dribble manipulation, separation, attack recognition,
          strength, balance) for four players: no skill may start to hurt its owner's team through the refit

    PYTHONPATH=src .venv/bin/python scripts/research/turnover_1216/behaviour.py RULE [elite|dose|skills|all]
RULE is a candidate name in output/turnover-1216/fit_all.json (written by scripts/research/s2_turnover_fit.py).
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts/research/interactions_1216"))
import lab as L  # noqa: E402
from lab import P, five  # noqa: E402
from nba_gm_data.stage2 import cards as C  # noqa: E402

OUT = ROOT / "output/turnover-1216"
SEED = 1216
N = 100_000          # possessions per opposing five (three opposing fives per arm)
ELITE = ("Tyrese Haliburton", "Luka Dončić", "Cade Cunningham", "James Harden", "Trae Young", "LaMelo Ball")
SUPPORT = ("Desmond Bane", "Herbert Jones", "Kon Knueppel", "Daniel Gafford")
EXEC = tuple(f"F{i:02d}.execution" for i in range(1, 10))


def bump(player: L.Player, keys, delta: float, label: str) -> L.Player:
    """The same player with some skill grades moved by `delta` grade points (nothing else changes)."""
    inputs = dict(player.inputs)
    for k in keys:
        rec = copy.deepcopy(inputs[k])
        v = rec["value"]
        g = v["display_grade"] if "display_grade" in v else v
        g["grade"] = float(g["grade"]) + delta
        inputs[k] = rec
    return L.Player(player.pid, f"{player.name} [{label}]", player.group, inputs, (*player.edits, label))


def set_rule(name: str) -> dict:
    rule = json.loads((OUT / "fit_all.json").read_text())["candidates"][name]["rule"] if name not in ("production", "branch") \
        else dict(C.TURNOVER)
    C.TURNOVER = dict(rule)
    return rule


def team(p: L.Player, cast=SUPPORT):
    rest = [n for n in cast if n != p.name.split(" [")[0]][:4]
    return five(p, *rest)


def diff(a, b, slot=0):
    """(a - b) for team offense, team turnovers, his own turnovers and his own shots, each (estimate, paired se)."""
    return {"team_offense": L.contrast(L.ortg, [(1, a), (-1, b)]),
            "team_turnovers": L.contrast(L.per100("tov"), [(1, a), (-1, b)]),
            "his_turnovers": L.contrast(L.per100("tov", slot), [(1, a), (-1, b)]),
            "his_shots": L.contrast(L.per100("try", slot), [(1, a), (-1, b)])}


def r(x):
    return [round(x[0], 3), round(x[1], 3)]


def subjects() -> dict[str, list]:
    """Elite passers plus moderate and weak ones, and the usage / position / risk grid, picked from the league by rule."""
    from nba_gm_data.stage2 import loop_fit as LF
    rot = LF.real_rotation(ROOT)
    rows = []
    for pid, row in rot.items():
        name = row.get("name")
        if name in L._BY_NAME and L._BY_NAME[name] == pid and float(row["minutes"]) >= 1500 and name not in SUPPORT:
            p = P(name)
            f = p.flat
            rows.append({"name": name, "group": p.group, "exec": f["F.execution"], "T07": f["T07"], "usage": p.card.usage})
    by_exec = sorted(rows, key=lambda x: x["exec"])
    med = len(by_exec) // 2
    pick = {"elite": [n for n in ELITE if n not in SUPPORT]}
    tiers = {"moderate": by_exec[med - 6: med + 6], "weak": by_exec[: max(12, len(by_exec) // 8)]}
    for tier, pool in tiers.items():
        chosen, groups = [], set()
        for x in pool:
            if x["group"] not in groups or len(chosen) >= 2:
                chosen.append(x["name"])
                groups.add(x["group"])
            if len(chosen) >= 4:
                break
        pick[tier] = chosen
    grid = []
    for g in ("guard", "wing", "big"):
        pool = [x for x in rows if x["group"] == g]
        if len(pool) < 8:
            continue
        for label, key, rev in (("high usage", "usage", True), ("low usage", "usage", False),
                                ("high risk appetite", "T07", True), ("low risk appetite", "T07", False)):
            grid.append((f"{g}, {label}", sorted(pool, key=lambda x: x[key], reverse=rev)[0]["name"]))
    pick["grid"] = grid
    return pick


def run_dose(out: dict, subj: dict) -> None:
    names = [(f"elite", n) for n in subj["elite"]] + [("moderate", n) for n in subj["moderate"]] + \
            [("weak", n) for n in subj["weak"]] + [(lab, n) for lab, n in subj["grid"]]
    seen = set()
    res = {}
    for tag, name in names:
        key = f"{tag}: {name}"
        base = P(name)
        row = {"group": base.group, "exec": round(base.flat["F.execution"], 1), "T07": round(base.flat["T07"], 2),
               "usage": round(base.card.usage, 3)}
        arms = {0: L.arm(team(base), N, SEED)}
        for d in (5, 10):
            arms[d] = L.arm(team(bump(base, EXEC, d, f"+{d} passing execution")), N, SEED)
        for d in (5, 10):
            row[f"+{d}"] = {k: r(v) for k, v in diff(arms[d], arms[0]).items()}
        res[key] = row
        print(key, row["+10"]["team_offense"], flush=True)
    out["dose"] = res


def run_elite(out: dict) -> None:
    gaff = P("Daniel Gafford")
    res = {}
    for name in ELITE:
        p = P(name)
        poor = p.with_from(gaff, L.PASSING, "Gafford's passing")
        a, b = L.arm(team(p), 2 * N, SEED), L.arm(team(poor), 2 * N, SEED)
        row = {"his execution": round(p.flat["F.execution"], 1), "Gafford's": round(poor.flat["F.execution"], 1)}
        row["own passing minus Gafford's"] = {k: r(v) for k, v in diff(a, b).items()}
        res[name] = row
        print(name, row["own passing minus Gafford's"]["team_offense"], flush=True)
    out["elite"] = res


def run_skills(out: dict) -> None:
    skills = {"handle security (S17)": ("S17",), "dribble manipulation (S16)": ("S16",), "separation craft (S18)": ("S18",),
              "attack recognition (S20)": ("S20",), "strength (P08)": ("P08",), "balance (P09)": ("P09",),
              "passing execution (nine families)": EXEC}
    subj = subjects()
    names = [subj["elite"][0], subj["moderate"][0], subj["weak"][0], dict(subj["grid"])["wing, high usage"]]
    res = {}
    for name in names:
        base = P(name)
        a0 = L.arm(team(base), N, SEED)
        res[name] = {}
        for label, keys in skills.items():
            a = L.arm(team(bump(base, keys, 10, label)), N, SEED)
            res[name][label] = {k: r(v) for k, v in diff(a, a0).items()}
            print(name, label, res[name][label]["team_offense"], flush=True)
    out["skills"] = res


def main() -> int:
    rule_name = sys.argv[1]
    what = sys.argv[2] if len(sys.argv) > 2 else "all"
    rule = set_rule(rule_name)
    out = {"rule": rule_name, "coefficients": rule, "possessions_per_arm": 3 * N}
    subj = subjects()
    out["subjects"] = subj
    if what in ("elite", "all"):
        run_elite(out)
    if what in ("dose", "all"):
        run_dose(out, subj)
    if what in ("skills", "all"):
        run_skills(out)
    path = OUT / f"behaviour_{rule_name}_{what}.json"
    path.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    print("wrote", path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
