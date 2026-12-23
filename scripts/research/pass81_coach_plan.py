"""Pass 8.1: compare ways of building the user's coach plan on the same rosters.

    python scripts/research/pass81_coach_plan.py WAS_copy=output/previews/Coach_WAS.json OKC WAS ORL

A name=path argument loads a copied save; a team code creates a throwaway save (seed 880).
Exceptions: a player 5+ overall better than a same-position-group teammate but planned 5+ fewer minutes.
"""
import copy, sys, tempfile
from pathlib import Path

from nba_gm_data import app_actions, save as S
from nba_gm_data.input_estimator import _position
from nba_gm_data.ratings_model import MODEL_KEY

ROOT = Path(__file__).resolve().parents[2]


def load(canonical, arg):
    if "=" in arg:
        label, path = arg.split("=", 1)
        v = S.load_save(path)
    else:
        label = arg
        with tempfile.TemporaryDirectory() as d:
            v = S.create_league_save(ROOT, canonical, arg, Path(d) / "s.json", seed=880)
    S.ensure_league_save_defaults(v, canonical)
    return label, v


def neutral_view(active):
    view = {k: x for k, x in active.items() if k == MODEL_KEY or not str(k).startswith("_")}
    view["players"] = [{**p, "minutes_projection": 24} for p in active["players"]]
    view["_allow_internal_caches"] = True
    return view


def role_targets(active, save, tid, weights=None):
    """The computer planner's role targets for the user's team. weights=(overall, creation, stamina)."""
    view = neutral_view(active)
    roster = [p for p in view["players"] if p.get("team_id") == tid and not p.get("_inactive_player")]
    stamp = save["state"]["current_date"]
    year, canonical_year = int(stamp[:4]) - (stamp[5:7] < "07"), S.season_start_year(S.CANONICAL_SEASON)
    by_id = {p["id"]: p for p in active["players"]}
    priors = {p["id"]: float(save["rotation_baselines"].get(p["id"], 0) or 0) for p in roster}
    workloads = {p["id"]: max(0.0, min(42.0, float(by_id[p["id"]].get("_rotation_role_prior",
                 S.display_minutes_projection(by_id[p["id"]])))))
                 * max(0.0, min(1.0, 1 - .25 * (year - int(p.get("age_base_start_year") or canonical_year))))
                 for p in roster}
    abbrevs = {t["id"]: t.get("abbrev") for t in active["teams"]}
    newcomers = {p["id"] for p in roster if workloads[p["id"]] > 0
                 and S.carried_workload_earned_elsewhere(p, abbrevs.get(tid))}
    phase = ((save.get("team_plans") or {}).get(tid) or {}).get("window_phase")
    development = {p["id"]: b for p in roster
                   if (b := S.development_minutes_priority(p, phase, year, canonical_year))}
    from nba_gm_data.staff import coach_rotation_depth, coach_star_workload
    head = S.team_head_coach(save, tid)
    original = S.player_attribute_summary

    def weighted(canonical, pid):
        a = dict(original(canonical, pid))
        if weights:   # re-express the planner's fixed (.35, .26, .48) as other weights
            ovr, cre, sta = weights
            a["creation"] = (cre * a["creation"] + (ovr - .35) * a["overall"]) / .26
            a["stamina"] = sta * a["stamina"] / .48
        return a

    S.player_attribute_summary = weighted
    try:
        targets, _ = S.ai_role_targets(view, roster, priors, opening_workloads=workloads, newcomers=newcomers,
                                       star_workload=coach_star_workload(head), development=development,
                                       rotation_depth=coach_rotation_depth(head))
    finally:
        S.player_attribute_summary = original
    total = sum(priors.values())
    blended = {pid: t * .8 + (priors[pid] * 240 / total if total else t) * .2 for pid, t in targets.items() if t > 0}
    rows = [{"player_id": pid, "desired": blended.get(pid, 0), "minimum": 0,
             "maximum": 42 if pid in blended else 0} for pid in targets]
    return S.round_minutes_to_total(S.bounded_minutes_allocation(rows, 240), 240), targets


def plans(active, save, tid):
    save = {k: x for k, x in save.items() if k != "coach_view"}   # each column sets its own roles
    def coach(baselines):
        v = dict(save)
        v["rotation_baselines"] = {**save["rotation_baselines"], **baselines}
        return S.rotation_plans(active, v, tid)[0]

    def computer(roles):
        v = dict(save)
        v["rotation_baselines"] = {**save["rotation_baselines"], **roles}
        v["meta"] = {**save["meta"], "human_team_ids": [], "out_of_work": True}
        v["rotation_overrides"] = {k: x for k, x in (save.get("rotation_overrides") or {}).items() if k != tid}
        v["ai_role_state"] = {**(save.get("ai_role_state") or {}), tid: {"version": 1}}
        return S.rotation_plans(active, v, tid)[0]

    out = {"today": coach({})}
    blended, _ = role_targets(active, save, tid)
    out["current"] = coach(blended)
    out["computer"] = computer(blended)
    _, pure = role_targets(active, save, tid)
    out["cur-pure"] = coach(pure)   # current roles with none of the stale role blended in
    for name, w in (("ovr", (1.09, 0.0, 0.0)), ("ovr+some", (0.85, 0.12, 0.12)), ("ovr.6", (0.60, 0.26, 0.10))):
        _, pure = role_targets(active, save, tid, w)
        out[name] = coach(pure)
    from nba_gm_data.coach_view import coach_view_roles   # the shipped view, with the team's current head coach
    v = dict(save)
    v["coach_view"] = {tid: {"roles": coach_view_roles(active, save, tid, S.team_head_coach(save, tid))}}
    out["new"] = S.rotation_plans(active, v, tid)[0]
    return out


def exceptions(plan, players):
    rows = []
    for x in players:
        for y in players:
            if x["group"] == y["group"] and x["ovr"] >= y["ovr"] + 5 and plan.get(x["id"], 0) <= plan.get(y["id"], 0) - 5:
                rows.append((x["ovr"] - y["ovr"], x, y))
    worst = {}
    for gap, x, y in sorted(rows, key=lambda r: -r[0]):
        worst.setdefault(x["id"], (x, y))
    return list(worst.values())


def main(args):
    canonical = app_actions.load_app_canonical(ROOT)
    for arg in args:
        label, save = load(canonical, arg)
        active = S.canonical_with_save(canonical, save)
        tid = save["meta"]["user_team_id"]
        roster = [p for p in active["players"] if p.get("team_id") == tid and not p.get("_inactive_player")]
        view = neutral_view(active)
        players = [{"id": p["id"], "name": p["name"], "group": _position(p),
                    "ovr": S.player_attribute_summary(view, p["id"])["overall"],
                    "sta": S.player_attribute_summary(view, p["id"])["stamina"]} for p in roster]
        result = plans(active, save, tid)
        print(f"\n===== {label}  ({save['state']['current_date']})")
        print(f"{'player':22s} {'group':5s} ovr  sta " + " ".join(f"{n:>9s}" for n in result))
        for pl in sorted(players, key=lambda p: -p["ovr"]):
            print(f"{pl['name'][:22]:22s} {str(pl['group'])[:5]:5s} {pl['ovr']:3.0f}  {pl['sta']:3.0f} "
                  + " ".join(f"{result[n].get(pl['id'], 0):9.0f}" for n in result))
        for name, plan in result.items():
            bad = exceptions(plan, players)
            print(f"  {name}: total {sum(plan.values()):.0f}, exceptions {len(bad)}: " + "; ".join(
                f"{x['name'].split()[-1]} {x['ovr']:.0f}({plan.get(x['id'], 0):.0f}) behind "
                f"{y['name'].split()[-1]} {y['ovr']:.0f}({plan.get(y['id'], 0):.0f})" for x, y in bad))


if __name__ == "__main__":
    main(sys.argv[1:])


