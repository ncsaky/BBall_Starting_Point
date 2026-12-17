"""Print the behaviour results (output/turnover-1216/behaviour_<rule>_all.json) as side-by-side tables.

    .venv/bin/python scripts/research/turnover_1216/tables.py production no_exec mix_signed
"""
import json, sys
from pathlib import Path
OUT = Path(__file__).resolve().parents[3] / "output/turnover-1216"
rules = sys.argv[1:] or ["production", "no_exec", "mix_signed"]
data = {}
for r in rules:
    for what in ("all", "elite"):
        p = OUT / f"behaviour_{r}_{what}.json"
        if p.exists():
            data.setdefault(r, {}).update(json.loads(p.read_text()))

def cell(x): return f"{x[0]:+.2f}±{x[1]:.2f}"
def block(title, getter, keys):
    print(f"\n### {title}\n| | " + " | ".join(rules) + " |\n|---|" + "---|" * len(rules))
    for k in keys:
        print(f"| {k} | " + " | ".join(getter(data[r], k) if r in data else "-" for r in rules) + " |")

first = next(iter(data.values()))
if "elite" in first:
    for metric in ("team_offense", "team_turnovers"):
        block(f"Elite passers: own passing minus a poor passer's (Gafford's), {metric} per 100",
              lambda d, k, m=metric: cell(d["elite"][k]["own passing minus Gafford's"][m]) if "elite" in d else "-", list(first["elite"]))
if "dose" in first:
    for delta in ("+5", "+10"):
        for metric in ("team_offense", "his_turnovers", "team_turnovers"):
            block(f"{delta} passing execution, {metric} per 100", lambda d, k, dl=delta, m=metric: cell(d["dose"][k][dl][m]) if "dose" in d else "-", list(first["dose"]))
if "skills" in first:
    for name in first["skills"]:
        for metric in ("team_offense", "his_turnovers"):
            block(f"+10 on one skill, {name}: {metric}", lambda d, k, n=name, m=metric: cell(d["skills"][n][k][m]) if "skills" in d else "-", list(first["skills"][name]))
