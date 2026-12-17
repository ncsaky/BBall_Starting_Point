"""One localized demonstration (INTERACTIONS-1216): catch shots get easier beside teammates who create.

Today the engine adds the five's average creation to every shot alike, so a creator helps a spot-up shooter's corner
three exactly as much as his own pull-up or a centre's putback. The experiment adds one term to half-court catch shots
only (catch-and-shoot threes and catch midrange):

    make log-odds += K * (creation of the shooter's four teammates, weighted by how often each has the ball - reference)

Both pieces already exist on every card (`create`, `usage`). No new input, no new random draw, no rating change. The
reference is the league's catch-shot-weighted average, so an average catch shot in an average five is unchanged.

The patch lives in this process only. Nothing under src/ is edited and no default changes.

Usage (from the repository root):
    nice -n 10 .venv/bin/python -B scripts/research/interactions_1216/demo.py lab
    nice -n 10 .venv/bin/python -B scripts/research/interactions_1216/demo.py league --games 1230
    nice -n 10 .venv/bin/python -B scripts/research/interactions_1216/demo.py speed
"""
from __future__ import annotations

import argparse
import json
import random
import time

import lab as L
from lab import P, five

G = L.G
K = 0.30
CATCH = frozenset(G.KIND_INDEX[k] for k in ("three_corner", "three_catch", "mid_catch"))
_orig_refresh = G.TeamState._refresh
_orig_shot = G.Game._shot
_orig_keys = G.TeamState.REFRESH_KEYS
_REF: float | None = None


def _gravity(cards, gamma: float) -> list[float]:
    uw = [c.usage ** gamma for c in cards]
    tot = sum(uw)
    mix = sum(u * c.create for u, c in zip(uw, cards))
    return [(mix - u * c.create) / max(1e-12, tot - u) for u, c in zip(uw, cards)]


def reference() -> float:
    """The league's average of the term, weighted by catch-shot attempts (fives drawn as engine.league_constants does)."""
    global _REF
    if _REF is None:
        from nba_gm_data.stage2.cards import card_for
        from nba_gm_data.stage2.game_contexts import GENERIC, league_flat_inputs
        flats = league_flat_inputs(L.ROOT)
        targets = json.loads((L.ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
        cards, weights = [], []
        for pid, flat in flats.items():
            w = float((targets.get(pid) or {}).get("minutes") or 0.0)
            if pid != GENERIC and w > 0:
                cards.append(card_for(pid, pid, flat, L.MEANS))
                weights.append(w)
        rng = random.Random(20261216)
        num = den = 0.0
        gamma = G.LOOP["usage_power"]
        for _ in range(20_000):
            f = []
            while len(f) < 5:
                c = rng.choices(cards, weights)[0]
                if c not in f:
                    f.append(c)
            for c, g in zip(f, _gravity(f, gamma)):
                w = c.usage ** gamma * sum(c.menu[k] for k in CATCH)
                num += w * g
                den += w
        _REF = num / den
    return _REF


def install(k: float) -> None:
    ref = reference()

    def _refresh(self):
        _orig_refresh(self)
        cs = [self.cards[i] for i in self.on]
        self.grav = [k * (g - ref) for g in _gravity(cs, G.LOOP["usage_power"])]
        self.shift_base = self.off_shift

    def _shot(self, off, de, slot, kind, **kw):
        outer = off.off_shift
        off.off_shift = off.shift_base + (off.grav[slot] if kind in CATCH else 0.0)
        try:
            return _orig_shot(self, off, de, slot, kind, **kw)
        finally:
            off.off_shift = outer

    G.TeamState.REFRESH_KEYS = (*_orig_keys, "grav", "shift_base")
    G.TeamState._refresh = _refresh
    G.Game._shot = _shot


def uninstall() -> None:
    G.TeamState.REFRESH_KEYS = _orig_keys
    G.TeamState._refresh = _orig_refresh
    G.Game._shot = _orig_shot


# ---- the basketball test ---------------------------------------------------------------------------------------------
def lab_test(n: int) -> None:
    rest = ("Herbert Jones", "Draymond Green", "Jarrett Allen")
    seed = 1216
    out: dict = {"K": K, "reference": reference(), "n_per_opponent": n, "rows": []}

    def row(label, est, se, unit):
        out["rows"].append({"label": label, "value": round(est, 3), "se": round(se, 3), "unit": unit})
        print(f"  {label:<80s} {est:+8.3f} +-{se:6.3f}  {unit}")

    for k, tag in ((None, "OFF"), (K, "ON")):
        if k is not None:
            install(k)
        print(f"\n== {tag}")
        arms = {}
        for cr in ("Luka Dončić", "Alex Caruso"):
            for two in ("Sam Hauser", "DeMar DeRozan", "Desmond Bane", "James Harden"):
                arms[two, cr] = L.arm(five(cr, two, *rest), n, seed)
        for title, a, b in (("Hauser instead of DeRozan", "Sam Hauser", "DeMar DeRozan"),
                            ("Bane instead of Harden", "Desmond Bane", "James Harden")):
            d = L.did(L.ortg, arms[a, "Luka Dončić"], arms[b, "Luka Dončić"], arms[a, "Alex Caruso"], arms[b, "Alex Caruso"])
            row(f"{tag} {title}, beside Doncic", d["effect_1"], d["effect_1_se"], "pts/100")
            row(f"{tag} {title}, beside Caruso", d["effect_2"], d["effect_2_se"], "pts/100")
            row(f"{tag} {title}: INTERACTION", d["did"], d["did_se"], "pts/100")
        for label, kinds, slot in (("Hauser's catch three", {"three_catch"}, 1), ("Hauser's pull-up three", {"three_pull"}, 1),
                                   ("Hauser's drive to the rim", {"rim_drive"}, 1), ("Jarrett Allen's putback", {"putback"}, 4)):
            e, se = L.contrast(L.make_pct(slot, kinds), [(1, arms["Sam Hauser", "Luka Dončić"]), (-1, arms["Sam Hauser", "Alex Caruso"])])
            row(f"{tag} {label} make chance, Doncic instead of Caruso", e, se, "pct-points")
    uninstall()
    (L.ROOT / "output/interactions-1216/demo_lab.json").write_text(json.dumps(out, indent=1))


# ---- is the league disturbed? full coached games, real schedule, same seeds -------------------------------------------
def league_test(games: int, seed: int) -> None:
    from nba_gm_data.calibration_targets import aggregate_from_results, compare, format_report, load_targets
    from nba_gm_data.schema import to_plain
    from nba_gm_data.sim import build_sim_indices, load_sim_context, sim_game_with_context
    targets = load_targets(str(L.ROOT / "data/calibration/nba_2025_26_targets.json"))
    out: dict = {"games": games, "seed": seed, "K": K}
    for tag in ("off", "on"):
        if tag == "on":
            install(K)
        context = load_sim_context(L.ROOT)
        context["indices"] = build_sim_indices(context)
        sched = sorted((g for g in context["schedule"] if str(g.get("phase", "regular")) in ("regular", "None", "")),
                       key=lambda g: str(g.get("externalGameId")))
        picked = sched[::max(1, len(sched) // games)][:games]
        t0 = time.time()
        results = [to_plain(sim_game_with_context(context, str(g["externalGameId"]), mode="replay-real-minutes",
                                                  seed=seed, engine="stage2")) for g in picked]
        agg = aggregate_from_results(results)
        report = compare(agg["league_totals"], agg["player_lines"], targets, min_sim_games=3, sim_texture=agg["texture"])
        text = format_report(report)
        print(f"\n===== {tag.upper()}  ({len(results)} games, {time.time() - t0:.0f}s)\n{text}", flush=True)
        tot = {"pts": 0, "fga": 0, "fgm": 0, "fg3a": 0, "fg3m": 0, "tov": 0, "games": len(results)}
        players: dict = {}
        for r in results:
            for line in r["player_lines"]:
                tot["pts"] += line["points"]
                tot["fga"] += line["fga"]
                tot["fgm"] += line["fgm"]
                tot["fg3a"] += line["fg3a"]
                tot["fg3m"] += line["fg3m"]
                tot["tov"] += line["turnovers"]
                p = players.setdefault(line["player_id"], [line["player_name"], 0.0, 0, 0, 0])
                p[1] += line["minutes"]
                p[2] += line["points"]
                p[3] += line["fg3m"]
                p[4] += line["fg3a"]
        err = n_ = 0.0
        for pid, (name, mins, pts, _m, _a) in players.items():
            t = targets.get("players", {}).get(pid) if isinstance(targets, dict) else None
            if t and t.get("points_per36") and mins >= 500 and (t.get("minutes") or 0) >= 1000:
                err += abs(36 * pts / mins - t["points_per36"])
                n_ += 1
        out[tag] = {"report": text, "totals": tot, "points_per36_miss": err / n_ if n_ else None, "players_scored": int(n_),
                    "players": players}
    uninstall()
    (L.ROOT / f"output/interactions-1216/demo_league_{games}_seed{seed}.json").write_text(json.dumps(out, indent=1))
    for tag in ("off", "on"):
        t = out[tag]["totals"]
        print(f"{tag}: points per team game {t['pts'] / (2 * t['games']):.2f}  3P% {100 * t['fg3m'] / t['fg3a']:.3f}  "
              f"FG% {100 * t['fgm'] / t['fga']:.3f}  player points/36 miss {out[tag]['points_per36_miss']}")


# ---- the other scorecard: betting odds, same games, same seeds --------------------------------------------------------
def odds_test(runs: int, seed: int) -> None:
    from nba_gm_data.sim import validate_season_probabilities
    out: dict = {"runs_per_game": runs, "seed": seed, "K": K}
    for tag in ("off", "on"):
        if tag == "on":
            install(K)
        t0 = time.time()
        summary = validate_season_probabilities(L.ROOT, runs=runs, seed=seed, engine="stage2")["summary"]
        summary.pop("probability_buckets", None)
        out[tag] = summary
        print(f"{tag.upper()} ({time.time() - t0:.0f}s) {json.dumps(summary, indent=1)}", flush=True)
    uninstall()
    (L.ROOT / f"output/interactions-1216/demo_odds_{runs}_seed{seed}.json").write_text(json.dumps(out, indent=1))


# ---- cost ------------------------------------------------------------------------------------------------------------
def speed_test() -> None:
    """Full coached games, processor seconds, alternating off and on."""
    from nba_gm_data.sim import build_sim_indices, load_sim_context, sim_game_with_context
    context = load_sim_context(L.ROOT)
    context["indices"] = build_sim_indices(context)
    sched = sorted((g for g in context["schedule"] if str(g.get("phase", "regular")) in ("regular", "None", "")),
                   key=lambda g: str(g.get("externalGameId")))
    picked = [str(g["externalGameId"]) for g in sched[::6]][:200]
    for gid in picked:   # warm the card and context caches
        sim_game_with_context(context, gid, mode="replay-real-minutes", seed=1, engine="stage2")
    times: dict = {"off": [], "on": []}
    for _ in range(5):
        for tag in ("off", "on"):
            if tag == "on":
                install(K)
            t0 = time.process_time()
            for gid in picked:
                sim_game_with_context(context, gid, mode="replay-real-minutes", seed=1, engine="stage2")
            times[tag].append(time.process_time() - t0)
            uninstall()
    med = {t: sorted(v)[2] for t, v in times.items()}
    out = {"games": len(picked), "cpu_seconds": times, "median": med, "change_pct": 100 * (med["on"] / med["off"] - 1)}
    print(json.dumps(out, indent=1))
    (L.ROOT / "output/interactions-1216/demo_speed.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("what", choices=["lab", "league", "odds", "speed"])
    ap.add_argument("--games", type=int, default=1230)
    ap.add_argument("--runs", type=int, default=20)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("-n", type=int, default=400_000)
    a = ap.parse_args()
    {"lab": lambda: lab_test(a.n), "league": lambda: league_test(a.games, a.seed), "odds": lambda: odds_test(a.runs, a.seed), "speed": speed_test}[a.what]()
