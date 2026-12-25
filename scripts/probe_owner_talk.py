#!/usr/bin/env python3
"""Does the January talk keep a poor general manager in the job? (PASS 12; no game simulated.)

The real owner.py code (plans, the talk, monthly steps, the verdict, firing) runs made-up careers. Each season has a
random forecast, a win gap for the general manager's quality, sometimes an injury hit, and a noisy January pace.
Every policy sees the same careers.

  PYTHONPATH=src .venv/bin/python scripts/probe_owner_talk.py
  PYTHONPATH=src .venv/bin/python scripts/probe_owner_talk.py --lowered -100 0 6
"""
from __future__ import annotations

import argparse
import random
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from nba_gm_data import owner  # noqa: E402

TEAM = "team_probe"
SEASONS = 10
MONTHS = (("11-30", 18), ("12-31", 33), ("01-10", 37), ("01-31", 48), ("02-28", 58), ("03-31", 72), ("04-15", 82))
QUALITY = {"poor": -6.0, "ordinary": 0.0, "good": 4.0}     # mean wins over the forecast
NEEDS = {"title": 61, "conference_finals": 55, "playoff_round": 49, "playoffs": 42, "play_in": 37}
POLICIES = ("no talk", "always asks", "sensible")


def label(year: int) -> str:
    return f"{year}-{str(year + 1)[-2:]}"


def draws(seed: int, mean: float) -> tuple[float, list[dict]]:
    rng = random.Random(seed)
    patience = max(15.0, min(90.0, rng.gauss(52.0, 16.0)))
    seasons = []
    for _ in range(SEASONS):
        expected = max(22.0, min(60.0, rng.gauss(41.0, 8.0)))
        hit = rng.uniform(4.0, 12.0) if rng.random() < 0.18 else 0.0
        gap = rng.gauss(mean, 7.0) - hit
        seasons.append({"expected": expected, "hit": hit, "gap": gap, "noise": rng.gauss(0.0, 5.0),
                        "star": hit > 0 and rng.random() < 0.35, "developed": rng.random() < 0.7})
    return patience, seasons


def wants(plan: dict, talk: dict, policy: str, projected: float) -> bool:
    if policy == "always asks":
        return True
    now, then = NEEDS.get(talk["from"], plan["wins_bar"]), NEEDS.get(talk["to"], plan["wins_bar"])
    if talk["kind"] == "ahead":
        return projected >= then + 4
    return projected < now and (talk["to"] == "develop" or projected >= then - 3)


def worth(save: dict, plan: dict, talk: dict, met, now: dict, tally: dict) -> None:
    """Points at the season's end for holding against asking, for an owner who would say yes, knowing how it ends."""
    if not owner.talk_reply(talk["kind"], plan["owner"]["patience"], owner.job(save).get("stage") or "secure",
                            talk["reading"])[0]:
        return
    old, new = (owner.make_option(talk[k], plan["expected_wins"]) for k in ("from", "to"))

    def reached(o: dict) -> bool:
        return now["developed"] if o["id"] == "develop" else met(None, None, o["judged_by"], o["value"])

    def miss(d: float) -> float:
        return -(6.0 + 2.0 * (5.0 - d))

    hold = 6 + 4 * old["difficulty"] if reached(old) else miss(old["difficulty"])
    if talk["kind"] == "behind":
        points = owner.LOWERED_MET_POINTS
        paid = 6 + 4 * new["difficulty"] if points == -100 else points
        ask = paid if reached(new) else miss(min(old["difficulty"], new["difficulty"]))
    elif reached(new):
        ask = 6 + 4 * new["difficulty"]
    else:
        ask = miss(new["difficulty"] if reached(old) else old["difficulty"])
    tally.setdefault(talk["kind"], []).append(ask - hold)


def career(seed: int, mean: float, policy: str, tally: dict) -> tuple[int, bool]:
    patience, seasons = draws(seed, mean)
    save = {"meta": {"user_team_id": TEAM, "season": label(2026), "seed": seed}, "game_settings": {},
            "owner_confidence": {TEAM: owner.START_METER}, "state": {"current_date": "2026-10-01"}}
    state = owner.job(save)
    state["protected_until"] = label(2026)
    fired: list[bool] = []
    now: dict = {}

    def pace() -> float:
        return now["gap"] + (now["noise"] if now["games"] < 50 else 0.0)

    def review(*_args):
        games = now["games"]
        wins = round(games * max(0.0, min(82.0, now["expected"] + pace())) / 82)
        return {"wins": wins, "losses": games - wins, "games": games,
                "expected_wins": now["expected"] - now["hit"], "gap": pace() + now["hit"]}

    def reading(_canonical, _save, _team, plan):
        option = owner.chosen_option(plan)
        planned = option["value"] if option["judged_by"] == "wins" else plan["expected_wins"]
        row = review()
        return {"wins": row["wins"], "losses": row["losses"], "pace": round(now["expected"] + pace() - planned, 1),
                "injury_wins": now["hit"], "star_out": "a star" if now["star"] else None}

    def met(_save, _team, kind, target):
        wins = now["expected"] + now["gap"]
        need = {"wins": target, "series_wins": {1: 49, 2: 55, 4: 61}.get(target), "playoffs": 42, "seed": 37}[kind]
        return wins >= need

    with patch.object(owner, "enabled", lambda _s: True), patch.object(owner, "talk_reading", reading), \
            patch("nba_gm_data.coach_review.team_review", review), patch.object(owner, "plan_met", met), \
            patch.object(owner, "development_met", lambda *a: now["developed"]), \
            patch.object(owner, "money_verdict", lambda *a: None), \
            patch.object(owner, "fire_user", lambda *a: fired.append(True)), \
            patch.object(owner, "_deadline_day", lambda *a: False), patch("nba_gm_data.save.add_news", lambda *a, **k: None):
        for k, season_draw in enumerate(seasons):
            year, season = 2026 + k, label(2026 + k)
            now.clear()
            now.update(season_draw, games=0)
            save["meta"]["season"] = season
            save["staff_preseason_expectations"] = {season: {TEAM: now["expected"] / 82}}
            phase = "rebuilding" if now["expected"] < 35 else None
            ids = owner.offered_plans(now["expected"], phase, {"patience": patience})
            plan = {"season": season, "expected_wins": now["expected"], "chosen": ids[len(ids) // 2],
                    "wins_bar": round(now["expected"]) + owner.WINS_PLAN_MARGIN,
                    "options": [owner.make_option(p, now["expected"]) for p in ids], "money_line": None,
                    "owner": {"patience": patience, "favourites": []}, "result": None}
            state["plans"][season] = plan
            tally["seasons"] += 1
            for day, games in MONTHS:
                now["games"] = games
                when = f"{year if day[:2] in {'11', '12'} else year + 1}-{day}"
                save["state"]["current_date"] = when
                talk = owner.offer_talk(None, save, when)
                if talk and not talk["answer"]:
                    tally["offers"] += 1
                    if policy != "no talk":
                        asked = wants(plan, talk, policy, now["expected"] + pace())
                        if policy == "always asks":
                            worth(save, plan, talk, met, now, tally)
                        answered = owner.answer_talk(save, asked)
                        tally[answered["talk"]["answer"]] += 1
                owner.monthly_review(None, save, when)
                if fired:
                    return k + 1, True
            now["games"] = 82
            save["state"]["current_date"] = f"{year + 1}-06-01"
            owner.season_end(None, save)
            if fired:
                return k + 1, True
    return SEASONS, False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--careers", type=int, default=3000)
    parser.add_argument("--lowered", type=float, nargs="+", default=[None],
                        help="points for meeting a plan lowered in January; -100 means pay what the lower plan pays")
    args = parser.parse_args()
    for lowered in args.lowered:
        points = owner.LOWERED_MET_POINTS if lowered is None else lowered
        full = points == -100
        print(f"\nlowered plan met: {'the lower plan pays in full' if full else f'{points:+.0f}'}")
        print(f"  {'manager':<9} {'policy':<12} {'fired in 10':>11} {'seasons kept':>13} {'talks':>6} {'agreed':>7}")
        for name, mean in QUALITY.items():
            for policy in POLICIES:
                tally = {"seasons": 0, "offers": 0, "yes": 0, "no": 0, "hold": 0}
                # "In full": the lowered plan is judged like any other (the talk record is read only for the marker).
                patches = [patch.object(owner, "LOWERED_MET_POINTS", points)]
                if full:
                    real = owner.answer_talk

                    def unmarked(save, ask, real=real):
                        out = real(save, ask)
                        if out["talk"]["kind"] == "behind":
                            out["talk"]["kind"] = "plain"
                        return out
                    patches.append(patch.object(owner, "answer_talk", unmarked))
                for p in patches:
                    p.start()
                try:
                    results = [career(seed, mean, policy, tally) for seed in range(args.careers)]
                finally:
                    patch.stopall()
                fired = sum(f for _, f in results) / len(results)
                kept = sum(s for s, _ in results) / len(results)
                print(f"  {name:<9} {policy:<12} {fired:>10.0%} {kept:>13.2f} {tally['offers'] / tally['seasons']:>6.0%} "
                      f"{tally['yes'] / max(1, tally['yes'] + tally['no']):>7.0%}")
                for kind, gains in ((k, tally.get(k)) for k in ("behind", "ahead")):
                    if gains:
                        print(f"      asking {'down' if kind == 'behind' else 'up'}: better {sum(g > 0 for g in gains) / len(gains):.0%}, "
                              f"same {sum(g == 0 for g in gains) / len(gains):.0%}, worse {sum(g < 0 for g in gains) / len(gains):.0%}, "
                              f"average {sum(gains) / len(gains):+.1f} points")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
