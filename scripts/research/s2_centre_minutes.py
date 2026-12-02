#!/usr/bin/env python3
"""Who plays centre, and who reaches heavy minutes, season by season in a Stage 2 multi-season run (MINUTES-CENTRE).

`run` wraps scripts/season_almanac_run.py (same arguments) and adds a research hook on every Stage 2 game: from the
in-game coach's lineup log it measures, for each five on the floor, its tallest player (the de-facto centre) and how
many listed bigs (C, PF/C) it holds; for each player it keeps tonight's planned minutes (the pre-game coach plan),
actual minutes, role and the inputs that matter for both questions (height, standing reach, offensive-rebound
technique, crash habit, rim protection, conditioning, recovery). Writes `centre_minutes.json` in --out (small; the
games log and saves are written by s2_multiseason as usual).

`report` reads one or more such files and prints the by-season tables.

    PYTHONPATH=src .venv/bin/python scripts/research/s2_centre_minutes.py run --engine stage2 --no-snapshots \
        --seasons 7 --seed 20261126 --out DIR
    PYTHONPATH=src .venv/bin/python scripts/research/s2_centre_minutes.py report label=DIR [label=DIR ...]
"""
from __future__ import annotations

import json
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

FLAT_KEYS = ("P01", "P02", "P03", "P11", "P12", "S29", "S36", "S37", "T12")


def _season(game_id: str, last: str) -> str:
    gid = str(game_id)
    if gid.startswith("sim_game_") and len(gid) >= 16:
        return gid[9:16]
    return last


def _is_made_up(pid: str) -> bool:
    return str(pid).startswith("rookie_player_")


class Collector:
    def __init__(self, out: Path) -> None:
        self.out = out
        self.last_season = "2026-27"
        self.data: dict = {}
        self.games = 0

    def season(self, s: str) -> dict:
        if s not in self.data:
            self.data[s] = {"team_games": 0, "floor_s": 0.0, "bigs_s": defaultdict(float), "centre_s": defaultdict(float),
                            "players": {}}
        return self.data[s]

    def hook(self, game, extra, game_id) -> None:
        gid = str(game_id)
        regular = gid.startswith("sim_game_")
        s = _season(gid, self.last_season)
        self.last_season = s
        if not regular:
            return
        D = self.season(s)
        end = 2880.0 + 300.0 * max(0, game.period - 4)
        for side, state in (("home", game.home), ("away", game.away)):
            players, items = extra[side]
            coach = state.coach
            D["team_games"] += 1
            n = len(state.cards)
            pids = [str((players[i] if i < len(players) else {}).get("id") or f"x{i}") for i in range(n)]
            for i in range(n):
                pid = pids[i]
                if pid.startswith("stage2-empty") or i >= len(players):
                    continue
                p = D["players"].get(pid)
                if p is None:
                    pl = players[i]
                    flat = state.cards[i].flat or {}
                    p = D["players"][pid] = {
                        "name": pl.get("name"), "team": state.abbrev, "pos": pl.get("position"), "group": state.groups[i],
                        "h_in": pl.get("height_inches"), "w_lb": pl.get("weight_lbs"), "age": pl.get("age"),
                        "made": _is_made_up(pid), "rim_d": round(float(state.cards[i].rim_d), 3),
                        **{k: round(float(flat.get(k, 0.0)), 3) for k in FLAT_KEYS},
                        "g": 0, "plan": 0.0, "min": 0.0, "g34": 0, "plan34": 0, "start": 0, "dnp": 0, "fo": 0,
                        "roles": defaultdict(int)}
                p["team"] = state.abbrev
                plan = float(state.target_s[i]) / 60.0
                mins = float(state.secs[i]) / 60.0
                if plan <= 0 and mins <= 0:
                    p["dnp"] += 1
                    continue
                p["g"] += 1
                p["plan"] += plan
                p["min"] += mins
                p["g34"] += mins >= 34.0
                p["plan34"] += plan >= 34.0
                p["start"] += i in state.starters
                p["fo"] += state.stats[i][13] >= 6
                if coach is not None:
                    p["roles"][coach.roles[i]] += 1
            if coach is None or not coach.log:
                continue
            log = coach.log
            for k, (t, five, _m) in enumerate(log):
                t_next = log[k + 1][0] if k + 1 < len(log) else end
                dur = max(0.0, t_next - t)
                if dur <= 0 or not five:
                    continue
                D["floor_s"] += dur
                D["bigs_s"][str(sum(state.groups[j] == "big" for j in five))] += dur
                c = max(five, key=lambda j: (float(state.cards[j].height), float((state.cards[j].flat or {}).get("P03", 0)), -j))
                D["centre_s"][pids[c]] += dur
        self.games += 1
        if self.games % 400 == 0:
            self.write()

    def write(self) -> None:
        def plain(o):
            if isinstance(o, defaultdict):
                return {k: plain(v) for k, v in o.items()}
            if isinstance(o, dict):
                return {k: plain(v) for k, v in o.items()}
            if isinstance(o, float):
                return round(o, 2)
            return o
        tmp = self.out / "centre_minutes.json.tmp"
        tmp.write_text(json.dumps(plain(self.data), separators=(",", ":")))
        tmp.replace(self.out / "centre_minutes.json")


def run(argv: list[str]) -> int:
    """Default: scripts/season_almanac_run.py (the coach decides every team's minutes, the user team's too; pass
    --no-snapshots for long runs). With --typed-plan: s2_multiseason.py run (the user team gets a typed plan)."""
    from nba_gm_data.stage2 import coach as C
    from nba_gm_data.stage2 import engine as E
    out = Path(argv[argv.index("--out") + 1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    col = Collector(out)
    C.TRACE = True
    E.GAME_HOOK = col.hook
    if "--typed-plan" in argv:
        import s2_multiseason as runner
        sys.argv = ["s2_multiseason.py", "run", *[a for a in argv if a != "--typed-plan"]]
    else:
        import season_almanac_run as runner
        sys.argv = ["season_almanac_run.py", *argv]
    try:
        return runner.main()
    finally:
        col.write()


# ---- report ---------------------------------------------------------------------------------------------------------
def _real_reference() -> dict:
    """Real 2025-26: minutes share by listed position group and the minutes-weighted size of listed centres."""
    targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
    uni = {p["id"]: p for p in json.loads((ROOT / "data/canonical/universe_2025_26_preseason.json").read_text())["players"]}
    tot = big = 0.0
    hs = []
    for pid, row in targets.items():
        m = float(row.get("minutes") or 0.0)
        p = uni.get(pid)
        if not p or m <= 0:
            continue
        tot += m
        if p.get("position") in ("C", "PF/C", "C/PF"):
            big += m
            if p.get("height_inches"):
                hs.append((m, float(p["height_inches"])))
    return {"big_share": big / tot if tot else 0.0,
            "c_height": sum(m * h for m, h in hs) / sum(m for m, _ in hs) if hs else 0.0}


def report(pairs: list[str]) -> int:
    runs = []
    for pair in pairs:
        label, d = pair.split("=", 1)
        runs.append((label, json.loads((Path(d) / "centre_minutes.json").read_text())))
    try:
        ref = _real_reference()
        print(f"Real 2025-26: listed bigs (C) hold {100 * ref['big_share']:.1f}% of player minutes "
              f"(= {5 * ref['big_share']:.2f} on the floor at a time); listed centres' height {ref['c_height']:.1f} in")
    except Exception as exc:  # noqa: BLE001
        print("(real reference unavailable:", exc, ")")
    print()
    print("Who plays centre (the tallest of each five on the floor), share of floor time:")
    print("| Season | Run | Listed bigs on floor | 0 bigs | 1 big | 2+ bigs | Centre real C | real non-C | made-up C "
          "| made-up non-C | Centre height in | reach cm | O-reb tech | crash | rim prot. | C share of big minutes made-up |")
    print("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    seasons = sorted({s for _, r in runs for s in r})
    for s in seasons:
        for label, r in runs:
            D = r.get(s)
            if not D or not D["floor_s"]:
                continue
            F = D["floor_s"]
            bs = D["bigs_s"]
            avg_bigs = sum(int(k) * v for k, v in bs.items()) / F
            sh = lambda keys: sum(bs.get(k, 0.0) for k in keys) / F  # noqa: E731
            P = D["players"]
            cat = defaultdict(float)
            wsum = defaultdict(float)
            for pid, secs in D["centre_s"].items():
                p = P.get(pid)
                if not p:
                    continue
                big = p["group"] == "big"
                cat[("made" if p["made"] else "real", big)] += secs
                for k in ("h_in", "P03", "S29", "T12", "S36"):
                    v = p.get(k)
                    if v is not None:
                        wsum[k] += secs * float(v)
                wsum["n"] += secs
            n = wsum["n"] or 1.0
            big_min = [p for p in P.values() if p["group"] == "big"]
            bm_made = sum(p["min"] for p in big_min if p["made"]) / max(1e-9, sum(p["min"] for p in big_min))
            print(f"| {s} | {label} | {avg_bigs:.2f} | {100*sh(['0']):.0f}% | {100*sh(['1']):.0f}% | "
                  f"{100*sh(['2','3','4','5']):.0f}% | {100*cat[('real',True)]/F:.0f}% | {100*cat[('real',False)]/F:.0f}% | "
                  f"{100*cat[('made',True)]/F:.0f}% | {100*cat[('made',False)]/F:.0f}% | {wsum['h_in']/n:.1f} | "
                  f"{wsum['P03']/n:.0f} | {wsum['S29']/n:.1f} | {wsum['T12']/n:.2f} | {wsum['S36']/n:.1f} | {100*bm_made:.0f}% |")
    print()
    print("Listed-centre minutes a game, per team (real 2025-26 box scores: mean 41.2, 10th/25th/50th/75th/90th "
          "percentile 20.8 / 37.3 / 44.4 / 48.5 / 57.9)")
    print("| Season | Run | Mean | p10 | p25 | p50 | p75 | p90 |")
    print("|---|---|---:|---:|---:|---:|---:|---:|")
    for s in seasons:
        for label, r in runs:
            D = r.get(s)
            if not D:
                continue
            tot, cen = defaultdict(float), defaultdict(float)
            for p in D["players"].values():
                tot[p["team"]] += p["min"]
                if p["group"] == "big":
                    cen[p["team"]] += p["min"]
            xs = sorted(240.0 * cen[t] / tot[t] for t in tot if tot[t] > 0)
            if not xs:
                continue
            q = lambda f: xs[min(len(xs) - 1, int(f * len(xs)))]  # noqa: E731
            print(f"| {s} | {label} | {st.fmean(xs):.1f} | {q(.1):.1f} | {q(.25):.1f} | {q(.5):.1f} | {q(.75):.1f} | {q(.9):.1f} |")
    print()
    print("Heavy minutes (players with 20+ games): actual and planned (pre-game coach plan) minutes a game")
    print("| Season | Run | 34+ actual | 34+ planned | 32+ actual | Team #1 actual / plan | #1 real | #1 made-up (n) "
          "| #1 P11 real / made-up | Plan minus actual, #1 | #2 actual / plan |")
    print("|---|---|---:|---:|---:|---|---|---|---|---:|---|")
    for s in seasons:
        for label, r in runs:
            D = r.get(s)
            if not D:
                continue
            P = {pid: p for pid, p in D["players"].items() if p["g"] >= 20}
            act = {pid: p["min"] / p["g"] for pid, p in P.items()}
            pl = {pid: p["plan"] / p["g"] for pid, p in P.items()}
            teams = defaultdict(list)
            for pid, p in P.items():
                teams[p["team"]].append(pid)
            r1, r2 = [], []
            for t, ids in teams.items():
                ids.sort(key=lambda x: -act[x])
                r1.append(ids[0])
                if len(ids) > 1:
                    r2.append(ids[1])
            f = lambda xs, d: f"{st.fmean(d[x] for x in xs):.1f}" if xs else "-"  # noqa: E731
            real1 = [x for x in r1 if not P[x]["made"]]
            made1 = [x for x in r1 if P[x]["made"]]
            p11 = lambda xs: f"{st.fmean(P[x]['P11'] for x in xs):.1f}" if xs else "-"  # noqa: E731
            print(f"| {s} | {label} | {sum(v >= 34 for v in act.values())} | {sum(v >= 34 for v in pl.values())} | "
                  f"{sum(v >= 32 for v in act.values())} | {f(r1, act)} / {f(r1, pl)} | {f(real1, act)} / {f(real1, pl)} | "
                  f"{f(made1, act)} / {f(made1, pl)} ({len(made1)}) | {p11(real1)} / {p11(made1)} | "
                  f"{st.fmean(pl[x] - act[x] for x in r1):+.1f} | {f(r2, act)} / {f(r2, pl)} |")
    return 0


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in ("run", "report"):
        print(__doc__)
        return 2
    if sys.argv[1] == "run":
        return run(sys.argv[2:])
    return report(sys.argv[2:])


if __name__ == "__main__":
    raise SystemExit(main())
