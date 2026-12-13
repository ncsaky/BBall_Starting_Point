"""MISUSED-1213. Read old research logs and replay games with fixed abilities in a disposable career.

Run from the project root with PYTHONPATH=src .venv/bin/python scripts/probe_misused_1213.py
Historical samples are optional. Their compact_game schema is documented in scripts/s2_multiseason.py.
"""
from __future__ import annotations

import argparse
import gzip
import json
import random
import statistics
import tempfile
from collections import defaultdict
from copy import deepcopy
from itertools import groupby
from pathlib import Path

from nba_gm_data import app_actions, front_office, save, sim, trade_roster, transactions as tx
from nba_gm_data.stage2.cards import flat_for_player

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/misused-1213"
FIELDS = ("minutes", "points", "assists", "turnovers", "fga", "fta")


def rates(lines):
    total = {k: sum(row[k] for row in lines) for k in FIELDS}
    minutes = total["minutes"]
    attempts = total["fga"] + .44 * total["fta"]
    return {"games": len(lines), "mpg": minutes / len(lines), "ppg": total["points"] / len(lines),
            "apg": total["assists"] / len(lines), "ts": total["points"] / (2 * attempts) if attempts else None,
            **{k + "36": total[k] * 36 / minutes for k in FIELDS[1:]}}


def archived(path):
    rows = defaultdict(list)
    with gzip.open(path, "rt") as stream:
        for record in stream:
            game = json.loads(record)
            if game["kind"] != "regular":
                continue
            date = game["date"]
            year = int(date[:4]) - (int(date[5:7]) < 7)
            for line in game["lines"]:
                pid, name, team, minutes = line[:4]
                if pid and minutes > 0:
                    stats = dict(zip(FIELDS, [line[i] for i in (3, 4, 6, 9, 10, 14)], strict=True))
                    rows[year, pid].append((date, team, name, stats))
    moves = []
    for (year, pid), games in rows.items():
        stints = [list(group) for _, group in groupby(sorted(games, key=lambda g: g[0]), key=lambda g: g[1])]
        if len(stints) != 2 or min(map(len, stints)) < 15:
            continue
        before, after = [rates([g[3] for g in stint]) for stint in stints]
        moves.append({"run": path.parent.name, "year": year, "pid": pid, "name": games[0][2],
                      "from": stints[0][0][1], "to": stints[1][0][1], "debut": stints[1][0][0],
                      "before": before, "after": after})
    return moves


def history():
    moves = []
    for tag in ("a", "b"):
        source = ROOT / f"output/s2-ten-1201{tag}/games.jsonl.gz"
        if source.exists():
            moves.extend(archived(source))
    return moves


# Player legs of three observed deals from the logs. Rebuild one basketball swap at a
# time on today's opening rosters. These are not claims about trade legality or acceptance.
CASES = (
    ("player_okc-nikola-topic", "player_chi-drew-peterson"),
    ("player_phi-anfernee-simons", "player_sac-daeqwon-plowden"),
    ("player_bos-luka-garza", "player_gsw-gary-payton-ii"),
)
# Follow up the largest positive change in planned minutes and the biggest
# overestimate from the roster forecast in the seeded depth-swap screen.
FOLLOW_UP = (
    ("player_nop-jordan-poole", "player_mia-tim-hardaway-jr"),
    ("player_dal-marcus-sasser", "player_sac-daeqwon-plowden"),
)


def healthy_view(canonical, opening, changes):
    career = deepcopy(opening)
    career["roster_overrides"].update(changes)
    career["injury_events"] = []
    career["health_states"] = [dict(player_id=p["id"], availability_status="active",
                                     fatigue=0., rust=0.) for p in canonical["players"]]
    active = save.canonical_with_save(canonical, career)
    active["injury_events"] = []
    # Use the same reassessment date on both sides. No advancing the calendar, aging,
    # training, injuries or trades during this experiment.
    save.reassess_ai_roles(active, career, "2026-11-01")
    save.apply_save_rotation_projection(active, career)
    return active, career


def find(active, pid):
    return next(p for p in active["players"] if p["id"] == pid)


def set_target(players, pid, minutes):
    # Hold the player's *plan* constant, redistributing the remaining minutes pro rata.
    others = [p for p in players if p["id"] != pid and p["minutes_projection"] > 0]
    scale = (240 - minutes) / sum(p["minutes_projection"] for p in others)
    for p in others:
        p["minutes_projection"] *= scale
    next(p for p in players if p["id"] == pid)["minutes_projection"] = minutes
    assert abs(sum(p["minutes_projection"] for p in players) - 240) < .01
    assert max(p["minutes_projection"] for p in players) <= 42


def fixtures(active, team, opponents, rounds):
    ids = {v["id"]: k for k, v in sim.espn_team_id_map(active).items()}
    for repeat in range(rounds):
        for i, opponent in enumerate(opponents):
            for road in (False, True):
                home, away = (opponent, team) if road else (team, opponent)
                # All games are independent on the same date. No varying rest advantage.
                yield dict(gameDate="2026-11-01", phase="regular", homeTeamId=ids[home], awayTeamId=ids[away],
                           externalGameId=f"misused-{repeat}-{i}-{int(road)}")


def play(active, career, reference, pid, opponents, rounds):
    team = find(active, pid)["team_id"]
    context = sim.load_sim_context(ROOT, active, reference=reference, indices=False)
    context["schedule"] = list(fixtures(active, team, opponents, rounds))
    context["indices"] = sim.build_sim_indices(context)
    context["indices"]["coach_by_team"] = save.save_coach_ratings(active, career)
    context["indices"]["rotation_depth_by_team"] = save.save_rotation_depths(active, career)
    save.refresh_rule_lineups(active, career)
    context["sixth_men"] = save.refresh_coach_lineups(active, career)
    context["starting_lineups"] = save.saved_starting_lineups(career)
    lines = []
    for game in context["schedule"]:
        result = save.play_save_game(context, game["externalGameId"], 1213, career)
        line = next((r for r in result["player_lines"] if r["player_id"] == pid), None)
        if line:
            assert line["team_id"] == team
        lines.append({k: float((line or {}).get(k) or 0) for k in FIELDS})
    return lines


def study(canonical, opening, reference, pid, other, rounds):
    baseline = save.canonical_with_save(canonical, deepcopy(opening))
    source, dest = (find(baseline, name)["team_id"] for name in (pid, other))
    assert source != dest and source and dest
    opponents = sorted(t["id"] for t in baseline["teams"] if t["id"] not in (source, dest))
    out = {"player": pid, "other": other, "source": source, "destination": dest}
    inputs = None
    for side, changes in (("before", {}), ("after", {pid: dest, other: source})):
        active, career = healthy_view(canonical, opening, changes)
        player = find(active, pid)
        team = player["team_id"]
        assert team == (dest if changes else source)
        flat = flat_for_player(active, player)
        assert flat and (inputs is None or inputs == flat)
        inputs = dict(flat)
        plan = player["minutes_projection"]
        roster = [p for p in active["players"] if p["team_id"] == team]
        stats = {"plan": plan}
        for condition in ("auto", "same_target"):
            if condition == "same_target":
                set_target(roster, pid, 24)
            games = play(active, deepcopy(career), reference, pid, opponents, rounds)
            assert inputs == flat_for_player(active, player)
            stats[condition] = {"lines": games, "played": sum(g["minutes"] > 0 for g in games),
                                "rates": rates(games) if sum(g["minutes"] for g in games) else None}
        out[side] = stats
    return out


def price_checks(league, p, value):
    def price(**changes):
        return tx.market_trade_target_value({**p, **changes}, value)

    # A sensitivity check on one pricing function. Hold the asset evaluation, age,
    # salary, teammates, development forecast and everything else fixed.
    def box(mpg, ppg):
        return price(_save_stats=dict(games=30, minutes=30 * mpg, points=30 * ppg))

    return {"base": price(), "low_scoring": box(24, 8), "high_scoring": box(24, 18),
            "fringe": box(5, 2), "plan_8": price(minutes_projection=8), "plan_24": price(minutes_projection=24),
            "opinions": {team["abbrev"]: opinion["points"] for team in league["teams"]
                         if (opinion := front_office.player_opinion(league, team["id"], p["id"]))}}


def role_proxy(league, p, dest, outgoing):
    # Reconstruct the acquiring team's role assumption before the multiplier
    # saturates. Verify against the real package calculation for every row.
    pid = p["id"]
    values = tx.player_asset_values_by_id(league)
    quality = values[pid]["on_court_value"]
    rank = 1 + sum(values[q["id"]]["on_court_value"] > quality for q in league["players"]
                   if q["team_id"] == dest and q["id"] not in (outgoing, pid))
    base = tx.expected_minutes_for_destination_rank(rank)
    minutes = min(36., max(base, min(tx.display_minutes_projection(p), base + 3)))
    mult = tx.destination_role_multipliers(league, [{"kind": "player", "id": pid}], dest,
                                           [{"kind": "player", "id": outgoing}])[pid]
    assert mult == round(min(1.22, max(.12, (minutes / 28) ** 1.8)), 3)
    rotation = trade_roster.roster_projection(league, dest, [outgoing], [pid])["rotation"]
    return {"rank": rank, "role_minutes": minutes, "multiplier": mult, "forecast": rotation.get(pid, 0.)}


def depth_swaps(league, career):
    """Disjoint one-for-one swaps in each batch. Synthetic basketball test, no negotiation."""
    rosters = defaultdict(list)
    for p in league["players"]:
        team = p.get("team_id")
        if (team and team not in save.human_controlled_team_ids(career)
                and not tx.is_contract_only(p) and not tx.goat_exception_player(p)):
            rosters[team].append(p)
    for players in rosters.values():
        players.sort(key=lambda p: (-p["minutes_projection"], p["id"]))
    rng = random.Random(1213)
    for index in range(4, 12):
        teams = sorted(t for t in rosters if len(rosters[t]) > index)
        rng.shuffle(teams)
        yield [(rosters[a][index]["id"], rosters[b][index]["id"])
               for a, b in zip(teams[::2], teams[1::2])]


def audit(canonical, opening, cases):
    active, career = healthy_view(canonical, opening, {})
    league = tx.with_transaction_context(active)
    values = tx.player_asset_values_by_id(league)
    prices = {}
    for p in league["players"]:
        if p.get("team_id") and p["team_id"] not in save.human_controlled_team_ids(career) and not tx.is_contract_only(p):
            prices[p["id"]] = price_checks(league, p, values[p["id"]])
    assert any(row["opinions"] for row in prices.values()), "Front-office traits missing"
    swaps = []
    for batch, pairs in enumerate([list(cases), *depth_swaps(league, career)]):
        changes = {}
        targets = []
        for pid, other in pairs:
            source, dest = (find(league, name)["team_id"] for name in (pid, other))
            assert source != dest and {source, dest}.isdisjoint(changes.values())
            changes.update({pid: dest, other: source})
            targets.extend([(pid, other, dest), (other, pid, source)])
        changed, _ = healthy_view(canonical, opening, changes)
        for player, sent, target in targets:
            p = find(league, player)
            swaps.append({"pid": player, "team": target, "sent": sent, "batch": batch,
                          "original": p["minutes_projection"], **role_proxy(league, p, target, sent),
                          "coach": find(changed, player)["minutes_projection"]})
    return {"prices": prices, "swaps": swaps}


def summarize(result):
    """Show the comparisons in the task note without rerunning any games."""
    moves = result["archive"]
    if moves:
        jumps = [r for r in moves if r["after"]["ppg"] - r["before"]["ppg"] >= 4]
        # Split the change in the product minutes * scoring rate symmetrically.
        def minutes_share(row):
            a, b = row["before"], row["after"]
            return (b["mpg"] - a["mpg"]) * (a["points36"] + b["points36"]) / 72 / (b["ppg"] - a["ppg"])

        print("Archived moves, +4 PPG, mostly minutes, scoring rate flat/down:", len(moves), len(jumps),
              sum(minutes_share(r) > .5 for r in jumps),
              sum(r["after"]["points36"] <= r["before"]["points36"] for r in jumps))
    prices = list(result["market"]["prices"].values())
    print("Player prices:", len(prices))
    for a, b in (("low_scoring", "high_scoring"), ("low_scoring", "fringe"), ("plan_8", "plan_24")):
        changes = [row[b] - row[a] for row in prices]
        print(a, "to", b, "changed:", sum(x != 0 for x in changes), "median change:", round(statistics.median(changes), 2))
    opinions = [[0, *r["opinions"].values()] for r in prices]
    print("Players with any opinion, with both signs:", sum(any(v) for v in opinions),
          sum(min(v) < 0 < max(v) for v in opinions))
    sample = [row for row in result["market"]["swaps"] if row["batch"]]
    print("Synthetic incoming players:", len(sample))
    for field in ("role_minutes", "forecast"):
        gaps = [r[field] - r["coach"] for r in sample]
        print(field, "over/under by 10+:", sum(x >= 10 for x in gaps), sum(x <= -10 for x in gaps),
              "mean absolute difference:", round(statistics.mean(map(abs, gaps)), 2))
    for trial in result["tests"]:
        print(trial["player"], "team, plan, appeared, minutes/points per team game, 24-target PTS/AST/FGA per 36")
        for side, key in (("before", "source"), ("after", "destination")):
            row = trial[side]
            auto, fixed = row["auto"], row["same_target"]["rates"]
            print(trial[key], row["plan"], auto["played"],
                  *[round((auto["rates"] or {}).get(k, 0), 2) for k in ("mpg", "ppg")],
                  *[round(fixed[k], 2) for k in ("points36", "assists36", "fga36")])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=3, help="Home/away cycles per opponent")
    parser.add_argument("--summary", action="store_true", help="Print previous results only")
    args = parser.parse_args()
    if args.summary:
        summarize(json.loads((OUT / "results.json").read_text()))
        return
    if args.rounds < 1:
        parser.error("Use at least one cycle")
    OUT.mkdir(exist_ok=True, parents=True)
    moves = history()
    print(f"{len(moves)} historical moves with 15+ appearances at each club", flush=True)
    canonical = app_actions.load_app_canonical(ROOT)
    with tempfile.TemporaryDirectory() as folder:
        opening = save.create_league_save(ROOT, canonical, "BKN", Path(folder) / "probe.json", seed=1213)
    save.ensure_league_save_defaults(opening, canonical)
    assert sim.save_game_engine(opening) == "stage2"
    reference = sim.load_sim_reference(ROOT)
    result = {"archive": moves, "rounds": args.rounds, "market": audit(canonical, opening, CASES), "tests": []}
    for pid, other in CASES + FOLLOW_UP:
        trial = study(canonical, opening, reference, pid, other, args.rounds)
        result["tests"].append(trial)
        print("Finished", pid, flush=True)
    (OUT / "results.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    summarize(result)


if __name__ == "__main__":
    main()
