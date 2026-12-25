"""Training focus measurement (PASS87), monthly growth code only, no season sims.

One new save's league; each young player is developed month by month under several seeds, with and without a focus.
The same player and seed run both ways, so the printed difference is the focus alone.

usage: PYTHONPATH=src python scripts/research/training_focus_measure.py SEASONS PLAYERS CAREERS_PER_CASE [body]
("body": the average lead, no focus against body only)
"""
import resource, sys, tempfile, time, statistics
from pathlib import Path
from nba_gm_data import app_actions, save as S, health as H, ratings_model as R, training_focus as T
from nba_gm_data.impact_value import player_impact
ROOT = Path(".").resolve()
canonical = app_actions.load_app_canonical(ROOT)
with tempfile.TemporaryDirectory() as d:
    save = S.create_league_save(ROOT, canonical, "WAS", Path(d)/"s.json", seed=880)
active = S.canonical_with_save(canonical, save)
model = active[R.MODEL_KEY]
everyone = [p for p in active["players"] if (p.get("age") or 30) <= 22 and (p.get("minutes_projection") or 0) >= 14
            and R._player_base_inputs(model, p["id"]) is not None]
everyone.sort(key=lambda p: p["id"])
YEARS = int(sys.argv[1]); N = int(sys.argv[2]); TARGET = int(sys.argv[3])
sample = everyone[:: max(1, len(everyone)//N)][:N]
SEEDS = max(1, -(-TARGET // len(sample)))
months = [f"{y}-{m:02d}" for y, m in [(2026 + (i + 6)//12, (i + 6) % 12 + 1) for i in range(12*YEARS)]]
traits = H.traits_by_player(active)
GROUPS = {"shooting": ["S01","S02","S03","S08","S09"], "playmaking": ["S16","S17","F01.execution","F02.execution","F01.recognition"],
          "defense": ["S35","S36","S37","S42","S43"], "speed": ["P05","P07"], "condition": ["P11"], "jump_cm": ["P10"], "strength": ["P08"]}
def grade(inputs, key):
    base, _, part = key.partition(".")
    value = (inputs.get(base) or {}).get("value") or {}
    if part: value = value.get(part) or {}
    if "grade" in value: return float(value["grade"])
    if "display_grade" in value: return float(value["display_grade"]["grade"])
    if value.get("measurements"): return float(value["measurements"][0]["value"])
    return None
def snapshot(player):
    deltas = model["input_deltas"].get(player["id"]) or {}
    inputs = R.apply_input_deltas(R._player_base_inputs(model, player["id"]), deltas)
    out = {}
    for name, keys in GROUPS.items():
        values = [v for v in (grade(inputs, k) for k in keys) if v is not None]
        out[name] = statistics.fmean(values) if values else 0.0
    derived = R.derived_traits_for(model, player["id"])
    out["overall"] = player_impact(active, player, traits=derived)["overall"]
    out["rim_rating"] = derived.get("rim_deterrence", 0.0)
    return out
def run(player, lead, focus, seed):
    pid = player["id"]; model["input_deltas"].pop(pid, None)
    skill = 58.0 if lead == "average" else 75.0
    staff = {"skill_development": skill, "prospect_patience": skill, "feedback_clarity": skill,
             "development_multiplier": H.clamp(1.0 + (skill-60)*0.009, 0.82, 1.28), "patience_multiplier": H.clamp(1.0 + (skill-60)*0.004, 0.9, 1.16)}
    start = snapshot(player)
    age = float(player["age"]); minutes = float(player["minutes_projection"])
    marks = {}
    for i, month in enumerate(months):
        if i and i % 12 == 0: age += 1
        p = {**player, "age": age}
        current = R.derived_traits_for(model, pid)
        focusm = H.development_trait_focus(p, staff, traits.get(pid, {}), seed, month, curve=H.INPUTS_CURVE)
        raw, expected = {}, {}
        for key in H.DEVELOPMENT_TRAITS:
            context = (traits.get(pid, {}).get(key, {}).get("components") or {}).get("career_capacity")
            args = (p, key, float(current.get(key, 50.0)), age, minutes, staff, 0.0, seed, month, float(focusm.get(key, .32)), context)
            delta = H.monthly_trait_delta(*args, season_volatility=H.DEVELOPMENT_SEASON_VOLATILITY, curve=H.INPUTS_CURVE)
            raw[key] = delta
            if focus: expected[key] = H.monthly_trait_delta(*args, expected=True, curve=H.INPUTS_CURVE)
        deltas = H.focused_deltas(active, p, focus, raw, expected) if focus else {k: round(v, 3) for k, v in raw.items() if abs(v) >= .015}
        stored = model["input_deltas"].setdefault(pid, {})
        for input_id, value in R.route_trait_deltas(R._player_base_inputs(model, pid), deltas).items():
            stored[input_id] = stored.get(input_id, 0.0) + value
        if i % 12 == 11:
            end = snapshot(player)
            marks[(i+1)//12] = {k: end[k] - start[k] for k in start}
            marks[(i+1)//12]["start"] = start
            marks[(i+1)//12]["end"] = end
    model["input_deltas"].pop(pid, None)
    return marks
t = time.time()
guards = [p for p in sample if "G" in str(p.get("position")).upper()]
print(f"players {len(sample)} (guards {len(guards)}), seeds {SEEDS}, player-seasons per case {len(sample)*SEEDS}")
cols = ["shooting","playmaking","defense","speed","condition","jump_cm","strength","overall","rim_rating"]
COLS = cols
def mean(values): return statistics.fmean(values)
def guard_line(results, focus, year):
    g = [(a, b) for a, b in zip(results[focus], results[None]) if a[0] in guards]
    return "guards, %s focus: rim protection rating %+.2f vs none (largest single gain %+.2f); strength %+.2f" % (
        focus, mean(a[1][year]["rim_rating"] - b[1][year]["rim_rating"] for a, b in g),
        max(a[1][year]["rim_rating"] - b[1][year]["rim_rating"] for a, b in g),
        mean(a[1][year]["strength"] - b[1][year]["strength"] for a, b in g))
def row(name, values): print(name.ljust(12) + "".join(values), flush=True)
ONLY_BODY = sys.argv[4:] == ["body"]
for lead in (("average",) if ONLY_BODY else ("average", "excellent")):
    results = {}
    for focus in ((None, "body") if ONLY_BODY else (None, "shooting", "playmaking", "defense", "body")):
        results[focus] = []
        for seed in range(1, SEEDS+1):
            for p in sample:
                results[focus].append((p, run(p, lead, focus, seed)))
                peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e9
                if peak > 3.0 or time.time() - t > 1180:
                    sys.exit(f"stopped: {peak:.1f} GB, {time.time()-t:.0f}s, during {lead} {focus}")
        for year in sorted({1, YEARS}):
            print(f"\n{lead} lead, after {year} season(s), {focus or 'no focus: change over the seasons'}"
                  + (", minus no focus" if focus else "") + f"  [{time.time()-t:.0f}s]")
            row("", [c.rjust(12) for c in COLS])
            if focus:
                row(focus, [f"{mean(a[1][year][c] - b[1][year][c] for a, b in zip(results[focus], results[None])):+12.2f}" for c in COLS])
                print(guard_line(results, focus, year), flush=True)
            else:
                row("none", [f"{mean(m[year][c] for _, m in results[None]):12.2f}" for c in COLS])
        if focus == "shooting":
            weak = sorted(results[focus], key=lambda a: a[1][1]["start"]["shooting"])[: len(results[focus]) // 3]
            league = sorted(snapshot(p)["shooting"] for p in active["players"] if R._player_base_inputs(model, p["id"]) is not None)
            where = lambda v: 100.0 * sum(x <= v for x in league) / len(league)
            gains = [m[1]["shooting"] for _, m in weak]
            ends = [where(m[1]["end"]["shooting"]) for _, m in weak]
            print(f"non-shooters, one year: start {mean(where(m[1]['start']['shooting']) for _, m in weak):.0f}th percentile, "
                  f"end {mean(ends):.0f}th; gain mean {mean(gains):+.1f} max {max(gains):+.1f}; best finisher {max(ends):.0f}th", flush=True)
print(f"done {time.time()-t:.0f}s, peak {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1e9:.2f} GB")
