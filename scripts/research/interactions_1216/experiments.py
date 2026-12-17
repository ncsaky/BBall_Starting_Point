"""Controlled interaction experiments on the active Stage 2 engine (INTERACTIONS-1216). Research only.

Every player is a real 2025-26 player with the opening inputs a new career starts from, except experiment `opponents`,
which uses the Washington playtest league (a dump of a copy of the Dec 19 2034 save). Where a test needs "the same
player but for one ability", whole input records are transplanted from another real player and named in brackets.

Usage (from the repository root):
    nice -n 10 .venv/bin/python -B scripts/research/interactions_1216/experiments.py all
    nice -n 10 .venv/bin/python -B scripts/research/interactions_1216/experiments.py passer_roller creators
Results: output/interactions-1216/<name>.json and a printed table. About 25 minutes for `all` on one core.
"""
from __future__ import annotations

import json
import math
import random
import sys
import time

import lab as L
from lab import P, five

N = 400_000            # possessions per opposing five per arm (three opposing fives, so 1.2M per arm)
SEED = 1216
OUT = L.ROOT / "output" / "interactions-1216"
ROWS: list[dict] = []


def row(label: str, est: float, se: float, unit: str) -> None:
    ROWS.append({"label": label, "value": round(est, 3), "se": None if se is None else round(se, 3), "unit": unit})
    z = "" if not se else f"  ({est / se:+6.1f} se)"
    print(f"  {label:<78s} {est:+9.3f}" + ("" if se is None else f" +-{se:6.3f}") + f"  {unit}{z}")


def did_rows(title: str, metric, unit: str, d: dict, c1: str, c2: str) -> None:
    row(f"{title}: beside {c1}", d["effect_1"], d["effect_1_se"], unit)
    row(f"{title}: beside {c2}", d["effect_2"], d["effect_2_se"], unit)
    row(f"{title}: INTERACTION (first minus second)", d["did"], d["did_se"], unit)


def diff(label: str, metric, a, b, unit: str) -> None:
    row(label, *L.contrast(metric, [(1, a), (-1, b)]), unit)


def lvl(label: str, metric, a, unit: str) -> None:
    row(label, *L.contrast(metric, [(1, a)]), unit)


PTS = "pts/100"
PP = "pct-points"
PER = "per 100"


# ---- 0. negative controls --------------------------------------------------------------------------------------------
def controls():
    others = ("Desmond Bane", "Herbert Jones", "Kon Knueppel")
    g, c = P("Tyrese Haliburton"), P("Daniel Gafford")
    base = L.arm(five(g, *others, c), 100_000, SEED)
    unread = L.arm(five(g, *others, c.with_from(P("Nikola Jokić"), L.UNREAD, "Jokic's unread records")), 100_000, SEED)
    row("eight 'skill' records swapped for Jokic's: possessions that differ", 0.0 if unread == base else 1.0, None,
        "0 = bit-identical")
    swapped = g.with_from(P("Cam Thomas"), L.PASSING_READS, "Cam Thomas's passing reads")
    same_exec = all(swapped.flat.get(f"{f}.execution") == g.flat.get(f"{f}.execution") for f in L.PASSING)
    changed = L.arm(five(swapped, *others, c), 100_000, SEED)
    row("nine passing READ grades swapped for Cam Thomas's: possessions that differ", 0.0 if changed == base else 1.0,
        None, "0 = bit-identical")
    row("  (check: execution grades untouched)", 1.0 if same_exec else 0.0, None, "1 = yes")
    # same players, different random streams: what "no effect" looks like at this sample size
    other = L.arm(five(g, *others, c), 100_000, SEED + 500)
    diff("same five, unrelated random seeds (an honest null)", L.ortg, other, base, PTS)


# ---- 1. does an elite passer help a roller more than a stretch big? ---------------------------------------------------
def passer_roller():
    others = ("Desmond Bane", "Herbert Jones", "Kon Knueppel")
    elite = P("Tyrese Haliburton")
    poor = elite.with_from(P("Daniel Gafford"), L.PASSING, "Gafford's passing")
    row("passing execution, elite arm", elite.flat["F.execution"], None, "grade")
    row("passing execution, poor arm", poor.flat["F.execution"], None, "grade")
    arms = {}
    for cn in ("Daniel Gafford", "Myles Turner"):
        for tag, g in (("elite", elite), ("poor", poor)):
            arms[tag, cn] = L.arm(five(g, *others, cn), N, SEED)
    a1, b1, a2, b2 = (arms["elite", "Daniel Gafford"], arms["poor", "Daniel Gafford"],
                      arms["elite", "Myles Turner"], arms["poor", "Myles Turner"])
    c1, c2 = "Gafford (roller)", "Turner (stretch)"
    for title, m, unit in (("team offense", L.ortg, PTS),
                           ("center's finishes off a pass, how many", L.per100("try", 4, {"rim_finish"}), PER),
                           ("center's finishes off a pass, make chance", L.make_pct(4, {"rim_finish"}), PP),
                           ("center's catch threes, make chance", L.make_pct(4, {"three_catch"}), PP)):
        did_rows(title, m, unit, L.did(m, a1, b1, a2, b2), c1, c2)


# ---- 1b. the same question one level down: what does elite passing do to his own team at all? -------------------------
def passing_sign():
    mates = ("Desmond Bane", "Herbert Jones", "Kon Knueppel", "Daniel Gafford")
    row("passing execution of the donor (Gafford)", P("Daniel Gafford").flat["F.execution"], None, "grade")
    for name in ("Tyrese Haliburton", "Luka Dončić", "Cade Cunningham", "James Harden", "Trae Young", "LaMelo Ball"):
        p = P(name)
        poor = p.with_from(P("Daniel Gafford"), L.PASSING, "Gafford's passing")
        a, b = L.arm(five(p, *mates), N // 2, SEED), L.arm(five(poor, *mates), N // 2, SEED)
        diff(f"{name}: his own passing instead of Gafford's, team offense", L.ortg, a, b, PTS)
        diff(f"{name}:   ... team turnovers", L.per100("tov"), a, b, PER)


# ---- 2. does a catch-and-shoot specialist gain more from a creator who draws attention? -------------------------------
def shooter_creator():
    rest = ("Herbert Jones", "Draymond Green", "Jarrett Allen")
    arms = {}
    for cr in ("Luka Dončić", "Alex Caruso"):
        for sh in ("Sam Hauser", "DeMar DeRozan"):
            arms[sh, cr] = L.arm(five(cr, sh, *rest), N, SEED)
    hL, dL = arms["Sam Hauser", "Luka Dončić"], arms["DeMar DeRozan", "Luka Dončić"]
    hC, dC = arms["Sam Hauser", "Alex Caruso"], arms["DeMar DeRozan", "Alex Caruso"]
    c1, c2 = "Doncic", "Caruso"
    did_rows("Hauser instead of DeRozan, team offense", L.ortg, PTS, L.did(L.ortg, hL, dL, hC, dC), c1, c2)
    for label, kinds in (("catch three", {"three_catch"}), ("pull-up three", {"three_pull"}),
                         ("drive to the rim", {"rim_drive"})):
        diff(f"Hauser's {label} make chance, Doncic instead of Caruso", L.make_pct(1, kinds), hL, hC, PP)
    diff("Jarrett Allen's putback make chance, Doncic instead of Caruso (control)", L.make_pct(4, {"putback"}), hL, hC, PP)

    def catch_share(d):
        return 100.0 * L.total(d, "try", 1, {"three_catch", "three_corner", "mid_catch"}) / L.total(
            d, "try", 1, set(L.KIND_NAMES) - {"putback", "trans_rim", "trans_three", "heave"})
    lvl("share of Hauser's half-court shots that are catch shots, beside Doncic", catch_share, hL, "%")
    lvl("share of Hauser's half-court shots that are catch shots, beside Caruso", catch_share, hC, "%")


# ---- 3. a driver surrounded by 0..4 shooters --------------------------------------------------------------------------
def driver_shooters():
    base = [P(n) for n in ("Amen Thompson", "Dyson Daniels", "DeMar DeRozan", "Jarrett Allen")]
    shooter = P("Sam Hauser")
    ja = P("Ja Morant")
    arms = []
    for k in range(5):
        mates = [p.with_from(shooter, L.SHOOTING_THREES, "Hauser's three-point game") if i < k else p
                 for i, p in enumerate(base)]
        arms.append(L.arm([ja, *mates], N, SEED))
    drive = {"rim_drive"}

    def drive_share(d):
        return 100.0 * L.total(d, "try", 0, {"rim_drive", "floater"}) / L.total(
            d, "try", 0, set(L.KIND_NAMES) - {"putback", "trans_rim", "trans_three", "heave"})
    for k in range(5):
        lvl(f"{k} shooters: share of Morant's half-court shots that are drives", drive_share, arms[k], "%")
        lvl(f"{k} shooters: Morant's rim-drive make chance", L.make_pct(0, drive), arms[k], PP)
    for k in range(1, 5):
        diff(f"shooter #{k} adds to Morant's rim-drive make chance", L.make_pct(0, drive), arms[k], arms[k - 1], PP)
    diff("all four shooters: Morant's rim drives", L.make_pct(0, drive), arms[4], arms[0], PP)
    diff("all four shooters: Morant's pull-up threes", L.make_pct(0, {"three_pull"}), arms[4], arms[0], PP)
    diff("all four shooters: Morant's pull-up midrange", L.make_pct(0, {"mid_pull"}), arms[4], arms[0], PP)
    diff("all four shooters: Morant's putbacks", L.make_pct(0, {"putback"}), arms[4], arms[0], PP)


# ---- 4. does a third shooter change an existing pick and roll? --------------------------------------------------------
def third_shooter():
    amen = P("Amen Thompson")
    amen_s = amen.with_from(P("Sam Hauser"), L.SHOOTING_THREES, "Hauser's three-point game")
    fixed = ("Desmond Bane", "Herbert Jones")
    a = L.arm(five("Tyrese Haliburton", *fixed, amen_s, "Daniel Gafford"), N, SEED)
    b = L.arm(five("Tyrese Haliburton", *fixed, amen, "Daniel Gafford"), N, SEED)
    for who, slot, kinds in (("Haliburton's self-created shots", 0, {"rim_drive", "floater", "short_jumper", "mid_pull", "three_pull"}),
                             ("Gafford's finishes off a pass", 4, {"rim_finish"})):
        on, off = L.shot_value(slot, kinds, "_scr"), L.shot_value(slot, kinds, "_noscr")
        diff(f"third shooter, {who} WITH a ball screen (points per 100 tries)", lambda d, f=on: 100 * f(d), a, b, PTS)
        diff(f"third shooter, {who} WITHOUT a ball screen (points per 100 tries)", lambda d, f=off: 100 * f(d), a, b, PTS)
        both = lambda d, f=on, g=off: 100 * (f(d) - g(d))  # noqa: E731
        diff(f"third shooter, {who}: INTERACTION (with minus without)", both, a, b, PTS)


# ---- 5. two high-usage creators, one of them good off the ball --------------------------------------------------------
def creators():
    rest = ("Herbert Jones", "Draymond Green", "Jarrett Allen")
    arms = {}
    for star in ("Luka Dončić", "Alex Caruso"):
        for two in ("Desmond Bane", "James Harden"):
            arms[two, star] = L.arm(five(star, two, *rest), N, SEED)
    bL, hL = arms["Desmond Bane", "Luka Dončić"], arms["James Harden", "Luka Dončić"]
    bC, hC = arms["Desmond Bane", "Alex Caruso"], arms["James Harden", "Alex Caruso"]
    did_rows("Bane (off-ball) instead of Harden (on-ball), team offense", L.ortg, PTS, L.did(L.ortg, bL, hL, bC, hC),
             "Doncic", "Caruso")

    # the same player with his catch-and-shoot game taken away: is it worth more next to a ball-dominant star?
    bane = P("Desmond Bane")
    no_catch = bane.with_from(P("DeMar DeRozan"), ("S01", "S03"), "DeRozan's catch and movement threes")
    nL = L.arm(five("Luka Dončić", no_catch, *rest), N, SEED)
    nC = L.arm(five("Alex Caruso", no_catch, *rest), N, SEED)
    did_rows("Bane's catch-and-shoot skill, team offense", L.ortg, PTS, L.did(L.ortg, bL, nL, bC, nC), "Doncic", "Caruso")

    def catch_share(d):
        return 100.0 * L.total(d, "try", 1, {"three_catch", "three_corner", "mid_catch"}) / L.total(
            d, "try", 1, set(L.KIND_NAMES) - {"putback", "trans_rim", "trans_three", "heave"})
    for two, x, y in (("Bane", bL, bC), ("Harden", hL, hC)):
        lvl(f"share of {two}'s half-court shots that are catch shots, beside Doncic", catch_share, x, "%")
        lvl(f"share of {two}'s half-court shots that are catch shots, beside Caruso", catch_share, y, "%")


# ---- 6. is a rim protector worth more behind weak perimeter defenders? -------------------------------------------------
def rim_behind():
    base = [P(n) for n in ("Coby White", "Malik Monk", "Kon Knueppel", "Herbert Jones")]
    good = [p.with_from(P("Dyson Daniels"), L.CONTAINMENT, "Daniels's containment") for p in base]
    weak = [p.with_from(P("Jordan Clarkson"), L.CONTAINMENT, "Clarkson's containment") for p in base]
    rim = P("Rudy Gobert")
    plain = rim.with_from(P("Alperen Sengun"), L.RIM_PROTECTION, "Sengun's rim protection")
    a1, b1 = L.defense_arm([*weak, rim], N, SEED), L.defense_arm([*weak, plain], N, SEED)
    a2, b2 = L.defense_arm([*good, rim], N, SEED), L.defense_arm([*good, plain], N, SEED)
    for title, m, unit in (("Gobert's rim protection, opponents' offense", L.ortg, PTS),
                           ("Gobert's rim protection, opponents' rim-drive make chance", L.make_pct(None, {"rim_drive"}), PP)):
        did_rows(title, m, unit, L.did(m, a1, b1, a2, b2), "weak perimeter", "strong perimeter")

    def rim_share(d):
        kinds = set(L.KIND_NAMES) - {"putback", "trans_rim", "trans_three", "heave"}
        return 100.0 * L.total(d, "try", None, {"rim_drive", "rim_finish"}) / L.total(d, "try", None, kinds)
    lvl("opponents' share of half-court shots at the rim, against Gobert", rim_share, a1, "%")
    lvl("opponents' share of half-court shots at the rim, against Gobert [Sengun's rim protection]", rim_share, b1, "%")


# ---- 7. do versatile defenders make switching work? -------------------------------------------------------------------
def switching():
    base = [P(n) for n in ("Coby White", "Malik Monk", "Kon Knueppel", "Herbert Jones", "Jarrett Allen")]
    mobile = [p.with_from(P("Dyson Daniels"), L.CONTAINMENT, "Daniels's containment") for p in base]
    slow = [p.with_from(P("Jordan Clarkson"), L.CONTAINMENT, "Clarkson's containment") for p in base]
    hi, lo = (0.0, 2.5), (0.0, -2.5)
    a1, b1 = L.defense_arm(mobile, N, SEED, scheme=hi), L.defense_arm(mobile, N, SEED, scheme=lo)
    a2, b2 = L.defense_arm(slow, N, SEED, scheme=hi), L.defense_arm(slow, N, SEED, scheme=lo)
    did_rows("switching instead of not, opponents' offense (same five, only mobility changed)", L.ortg, PTS,
             L.did(L.ortg, a1, b1, a2, b2), "five mobile defenders", "five slow defenders")
    lvl("switch share, mobile five told to switch", L.coverage_share("switch"), a1, "%")
    lvl("switch share, slow five told to switch", L.coverage_share("switch"), a2, "%")
    real_v = five("Dyson Daniels", "Alex Caruso", "Amen Thompson", "Draymond Green", "Bam Adebayo")
    real_i = five("Trae Young", "Malik Monk", "Duncan Robinson", "DeMar DeRozan", "Brook Lopez")
    did_rows("switching instead of not, opponents' offense (two real fives)", L.ortg, PTS,
             L.did(L.ortg, L.defense_arm(real_v, N, SEED, scheme=hi), L.defense_arm(real_v, N, SEED, scheme=lo),
                   L.defense_arm(real_i, N, SEED, scheme=hi), L.defense_arm(real_i, N, SEED, scheme=lo)),
             "Daniels-Caruso-Amen-Draymond-Bam", "Trae-Monk-Robinson-DeRozan-Lopez")


# ---- 8. redundant beside one big, complementary beside another (also the positive control) ----------------------------
def redundancy():
    rest = ("Coby White", "Malik Monk", "Kon Knueppel")
    mob = P("Evan Mobley")
    plain = mob.with_from(P("Alperen Sengun"), L.RIM_PROTECTION, "Sengun's rim protection")
    a1, b1 = L.defense_arm(five(*rest, mob, "Brook Lopez"), N, SEED), L.defense_arm(five(*rest, plain, "Brook Lopez"), N, SEED)
    a2, b2 = L.defense_arm(five(*rest, mob, "Alperen Sengun"), N, SEED), L.defense_arm(five(*rest, plain, "Alperen Sengun"), N, SEED)
    did_rows("Mobley's rim protection, opponents' offense", L.ortg, PTS, L.did(L.ortg, a1, b1, a2, b2), "Brook Lopez", "Sengun")


# ---- 9. does a stretch five pull the other team's shot blocker away from the rim? -------------------------------------
def five_out():
    turner = P("Myles Turner")
    nonshooting = turner.with_from(P("Daniel Gafford"), L.SHOOTING_THREES, "Gafford's shot diet")
    mates = ("Desmond Bane", "Herbert Jones", "Cameron Johnson")
    d_rest = ("Coby White", "Malik Monk", "Kon Knueppel", "Herbert Jones")
    gobert = P("Rudy Gobert")
    plain = gobert.with_from(P("Alperen Sengun"), L.RIM_PROTECTION, "Sengun's rim protection")

    def run(center, rim):
        return L.possessions(five("Ja Morant", *mates, center), five(*d_rest, rim), 3 * N, SEED)
    a1, b1, a2, b2 = run(turner, gobert), run(nonshooting, gobert), run(turner, plain), run(nonshooting, plain)
    for title, m, unit in (("stretch five instead of non-shooting five, team offense", L.ortg, PTS),
                           ("stretch five instead of non-shooting five, Morant's rim-drive make chance", L.make_pct(0, {"rim_drive"}), PP)):
        did_rows(title, m, unit, L.did(m, a1, b1, a2, b2), "their center is Gobert", "their center can't protect the rim")


# ---- 10. who is the "roller"? ----------------------------------------------------------------------------------------
class SavePlayer:
    def __init__(self, pid, row_, flat):
        self.pid, self.name, self.group = pid, row_["name"], row_["group"]
        self.card = L.build_card(pid, self.name, flat, L.MEANS, self.group)


def _save_league():
    cast = json.loads((OUT / "cast.json").read_text())
    flats = json.loads((OUT / "flats.json").read_text())

    def get(pid):
        return SavePlayer(pid, cast["players"][pid], flats[pid])
    return cast, get


def rollers():
    cast, get = _save_league()
    teams = sorted(cast["teams"])
    counts: dict[str, float] = {}
    for i, t in enumerate(teams):
        o = [get(p) for p in cast["teams"][t][:5]]
        d = [get(p) for p in cast["teams"][teams[(i + 7) % len(teams)]][:5]]
        for b in L.possessions(o, d, 40_000, SEED + i):
            for k, v in b.items():
                if k[0] == "roller_group":
                    counts[k[1]] = counts.get(k[1], 0.0) + v
    tot = sum(counts.values())
    for g in ("big", "wing", "guard"):
        row(f"share of pick-and-roll 'roll' finishes where the roller is a {g}", 100.0 * counts.get(g, 0) / tot, None,
            "% (30 current fives, Washington save)")


# ---- 11. does the best lineup depend on the opponent? -----------------------------------------------------------------
def opponents():
    """12 Washington fives against 12 opposing fives from the same save. Every cell has its own random stream, so the
    odd and even batches are two independent measurements of the same matrix; a real lineup-by-opponent interaction has
    to show up in both."""
    cast, get = _save_league()
    ten = cast["teams"]["team_was"][:10]
    rng = random.Random(SEED)
    fives_ = set()
    while len(fives_) < 12:
        f = tuple(sorted(rng.sample(ten, 5), key=ten.index))
        g = [cast["players"][p]["group"] for p in f]
        if g.count("big") >= 1 and g.count("guard") >= 1:
            fives_.add(f)
    fives_ = sorted(fives_)
    opp_teams = sorted(t for t in cast["teams"] if t != "team_was")
    rng.shuffle(opp_teams)
    opp_teams = opp_teams[:12]
    n = 240_000
    halves = [[[0.0] * 12 for _ in fives_] for _ in range(2)]
    for i, f in enumerate(fives_):
        us = [get(p) for p in f]
        for j, t in enumerate(opp_teams):
            them = [get(p) for p in cast["teams"][t][:5]]
            o = L.possessions(us, them, n, SEED + 1000 + 24 * i + j)
            d = L.possessions(them, us, n, SEED + 50_000 + 24 * i + j)
            for h in (0, 1):
                bs = range(h, L.B, 2)
                halves[h][i][j] = sum(L.ortg(o[b]) - L.ortg(d[b]) for b in bs) / len(bs)
        print(f"   five {i + 1}/12", file=sys.stderr)

    def parts(M):
        r = [sum(x) / 12 for x in M]
        c = [sum(M[i][j] for i in range(12)) / 12 for j in range(12)]
        m = sum(r) / 12
        res = [[M[i][j] - r[i] - c[j] + m for j in range(12)] for i in range(12)]
        return [x - m for x in r], [x - m for x in c], res
    (r0, c0, e0), (r1, c1, e1) = parts(halves[0]), parts(halves[1])
    cov = lambda a, b: sum(x * y for x, y in zip(a, b)) / len(a)  # noqa: E731
    flat0, flat1 = [x for rr in e0 for x in rr], [x for rr in e1 for x in rr]
    v_five = cov(r0, r1) * 12 / 11
    v_opp = cov(c0, c1) * 12 / 11
    v_int = cov(flat0, flat1) * 144 / 121
    corr = cov(flat0, flat1) / math.sqrt(cov(flat0, flat0) * cov(flat1, flat1))
    tot = v_five + v_opp + max(0.0, v_int)
    row("how much Washington's fives differ (sd of net rating)", math.sqrt(max(0, v_five)), None, PTS)
    row("how much the 12 opponents differ (sd)", math.sqrt(max(0, v_opp)), None, PTS)
    row("lineup-by-opponent interaction beyond those two (sd)", math.sqrt(max(0, v_int)), None, PTS)
    row("interaction share of all real variation", 100 * max(0, v_int) / tot, None, "%")
    row("split-half correlation of the interaction (0 = noise)", corr, None, "r")
    full = [[(halves[0][i][j] + halves[1][i][j]) / 2 for j in range(12)] for i in range(12)]
    best_overall = max(range(12), key=lambda i: sum(full[i]))
    # choose the five on one half of the data, score it on the other: no credit for picking noise
    gain = 0.0
    changed = 0
    for j in range(12):
        for pick, score in ((0, 1), (1, 0)):
            tailored = max(range(12), key=lambda i: halves[pick][i][j])
            fixed = max(range(12), key=lambda i: sum(halves[pick][i]))
            gain += halves[score][tailored][j] - halves[score][fixed][j]
            changed += tailored != fixed
    row("how often the best five for an opponent is not the best five overall", 100 * changed / 24, None, "%")
    row("what tailoring the five to the opponent is worth, scored out of sample", gain / 24, None, PTS)
    row("best Washington five overall (average net)", sum(full[best_overall]) / 12, None, PTS)


EXPERIMENTS = {f.__name__: f for f in (controls, passer_roller, passing_sign, shooter_creator, driver_shooters, third_shooter, creators,
                                       rim_behind, switching, redundancy, five_out, rollers, opponents)}


def main(names: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in list(EXPERIMENTS) if names in ([], ["all"]) else names:
        ROWS.clear()
        t0 = time.time()
        print(f"\n== {name}", flush=True)
        EXPERIMENTS[name]()
        (OUT / f"{name}.json").write_text(json.dumps({"experiment": name, "n_per_opponent": N, "seed": SEED,
                                                      "seconds": round(time.time() - t0, 1), "rows": ROWS}, indent=1))
        print(f"   ({time.time() - t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
