"""Pass 8.1 checkpoint: how differently head coaches plan the same roster with the coach view.

    python scripts/research/pass81_spread.py WAS35=output/previews/Coach_WAS.json OKC WAS ORL [--proposed habits.json]

--proposed replaces the two existing habit tables (star workload, depth) in memory with the controlled values from
pass81_habits.py --out, to show what that correction would change. Nothing is saved.
"""
import copy, itertools, json, statistics as st, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pass81_coach_plan import ROOT, load, exceptions  # noqa: E402
from nba_gm_data import app_actions, save as S, staff as ST  # noqa: E402
from nba_gm_data.coach_view import coach_view_roles, neutral_view  # noqa: E402
from nba_gm_data.input_estimator import _position  # noqa: E402


def main(args):
    show = []
    if "--show" in args:   # names of coaches whose plans to print in full
        i = args.index("--show")
        show, args = args[i + 1].split(","), args[:i] + args[i + 2:]
    if "--proposed" in args:
        i = args.index("--proposed")
        tables = json.loads(Path(args[i + 1]).read_text())
        args = args[:i] + args[i + 2:]
        for table, key in ((ST.HEAD_COACH_STAR_WORKLOAD, "star"), (ST.HEAD_COACH_ROTATION_DEPTH, "depth")):
            for name, value in tables[key].items():
                table[ST.normalize_name(name)] = value
    canonical = app_actions.load_app_canonical(ROOT)
    _, league = load(canonical, "LAL")
    current = [s for s in league["staff_slots"] if s["slot"] == "head_coach"]
    for arg in args:
        label, save = load(canonical, arg)
        active = S.canonical_with_save(canonical, save)
        tid = save["meta"]["user_team_id"]
        neutral = neutral_view(active)
        roster = [p for p in neutral["players"] if p.get("team_id") == tid and not p.get("_inactive_player")]
        players = [{"id": p["id"], "name": p["name"], "group": _position(p),
                    "ovr": S.player_attribute_summary(neutral, p["id"])["overall"]} for p in roster]
        names = {p["id"]: p["name"] for p in players}
        market = ST.staff_market_report(active, save, slot="head_coach")["candidates"]

        def plan(head):
            v = dict(save)
            v["coach_view"] = {tid: {"roles": coach_view_roles(active, save, tid, head, neutral)}}
            return S.rotation_plans(active, v, tid)[0]

        if show:
            chosen = {c["name"]: plan({**c, "slot": "head_coach", "team_id": tid})
                      for c in current + market if c["name"] in show}
            print(f"\n-- {label} {'':12}" + " ".join(f"{n[:14]:>14s}" for n in show))
            tilt = {p: S.player_attribute_summary(neutral, p) for p in names}
            for p in sorted(players, key=lambda p: -p["ovr"]):
                if any(x.get(p["id"], 0) for x in chosen.values()):
                    a = tilt[p["id"]]
                    print(f"{p['name'][:20]:20s} {p['ovr']:3.0f} off {a['offense']:3.0f} def {a['defense']:3.0f} "
                          + " ".join(f"{chosen[n].get(p['id'], 0):14.0f}" for n in show))
        for group, coaches in (("current head coaches", current), ("opening market", market)):
            plans = {c["name"]: plan({**c, "slot": "head_coach", "team_id": tid}) for c in coaches}
            moved = {(a, b): sum(abs(plans[a].get(p, 0) - plans[b].get(p, 0)) for p in names) / 2
                     for a, b in itertools.combinations(plans, 2)}
            values = sorted(moved.values())
            print(f"\n== {label}: {len(plans)} {group}: distinct plans "
                  f"{len({tuple(sorted(x.items())) for x in plans.values()})}; minutes moved of 240: typical pair "
                  f"{st.median(values):.0f}, 9 in 10 under {values[int(.9 * len(values))]:.0f}, most different {values[-1]:.0f}; "
                  f"worst exceptions {max(len(exceptions(x, players)) for x in plans.values())}")
            worst = [len(exceptions(x, players)) for x in plans.values()]
            swing = {p: max(x.get(p, 0) for x in plans.values()) - min(x.get(p, 0) for x in plans.values()) for p in names}
            biggest = max(swing, key=swing.get)
            jumps = [f"{names[p]} 0-{max(x.get(p, 0) for x in plans.values()):.0f} (plays for "
                     f"{sum(x.get(p, 0) > 0 for x in plans.values())} of {len(plans)})" for p in names
                     if min(x.get(p, 0) for x in plans.values()) == 0 and max(x.get(p, 0) for x in plans.values()) >= 10]
            print(f"   exceptions median {st.median(worst):.0f} max {max(worst)}; biggest one-player range "
                  f"{swing[biggest]:.0f} ({names[biggest]}); players used {st.median(sum(v > 0 for v in x.values()) for x in plans.values()):.0f}")
            print("   on/off players: " + ("; ".join(jumps) or "none"))
            (a, b), _ = max(moved.items(), key=lambda kv: kv[1])
            gaps = sorted(names, key=lambda p: plans[a].get(p, 0) - plans[b].get(p, 0))
            print(f"   most different: {a} vs {b}: " + "; ".join(
                f"{names[p]} {plans[a].get(p, 0):.0f} / {plans[b].get(p, 0):.0f}" for p in gaps[:3] + gaps[-3:]))
            ranges = sorted(names, key=lambda p: -(max(x.get(p, 0) for x in plans.values())
                                                  - min(x.get(p, 0) for x in plans.values())))[:4]
            for p in ranges:
                low = min(plans, key=lambda c: plans[c].get(p, 0))
                high = max(plans, key=lambda c: plans[c].get(p, 0))
                print(f"   {names[p]}: {high} {plans[high].get(p, 0):.0f}, {low} {plans[low].get(p, 0):.0f}, "
                      f"median {st.median(x.get(p, 0) for x in plans.values()):.0f}")


if __name__ == "__main__":
    main(sys.argv[1:])
