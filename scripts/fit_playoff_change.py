#!/usr/bin/env python3
"""Each real player's own playoff change, from his real playoff record (RATINGS-PLAYTEST-1202).

Evidence: data/research/player_playoff_stats.json (ESPN + Basketball Reference regular-season and playoff box totals,
2013-14..2025-26). For every player-season with playoff minutes, the playoff line is compared with the same player's
regular season that year:
- shot load: (FGA + 0.44 FTA + TOV) per 36 minutes, as a log ratio playoff / regular season;
- shooting: true shooting, playoff minus regular season.
Every player's figures are pooled over his playoff seasons and measured against the league's own pooled change (the
playoffs are harder for everyone: league true shooting falls about 1.7 points). Only the part that is his own is kept.

How much of a player's own change is real, not luck: the seasons are split in two (even and odd years) and the two
halves compared. Their covariance is the variance of the true personal change (tau^2); the rest of a half's variance
is noise that shrinks with volume (s^2 / n). Each player keeps tau^2 / (tau^2 + s^2 / n) of his measured change
(n = his playoff shot attempts for shooting, his playoff minutes for shot load): a long playoff record keeps most of
it, a short one almost none. Players with no playoff record (and every made-up player) change by nothing.

Writes data/canonical/playoff_change.json: per player id, the shrunk change in shot load (a multiplier) and in true
shooting, plus the raw numbers behind them. Read by nba_gm_data.stage2 (playoff games only).

    PYTHONPATH=src .venv/bin/python scripts/fit_playoff_change.py [--write]
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data/research/player_playoff_stats.json"
OUT = ROOT / "data/canonical/playoff_change.json"
MIN_HALF = {"load": 150.0, "shooting": 100.0}   # minutes / shot attempts a half needs to enter the reliability estimate


def _totals(seasons, only=None):
    out: dict[str, float] = {}
    for s in seasons:
        if only is not None and s.get("season") not in only:
            continue
        for key in ("minutes", "points", "fga", "fta", "turnovers"):
            out[key] = out.get(key, 0.0) + float(s.get(key) or 0.0)
    return out


def _load(t):
    return (t["fga"] + 0.44 * t["fta"] + t["turnovers"]) / t["minutes"] * 36.0


def _ts(t):
    attempts = t["fga"] + 0.44 * t["fta"]
    return t["points"] / (2.0 * attempts) if attempts else None


def _pairs(player):
    """[(season, regular totals, playoff totals)] for seasons with both."""
    regular = {s["season"]: s for s in (player.get("regular") or {}).get("seasons", [])}
    out = []
    for s in (player.get("playoffs") or {}).get("seasons", []):
        r = regular.get(s.get("season"))
        if r and float(s.get("minutes") or 0) > 0 and float(r.get("minutes") or 0) > 0 \
                and float(s.get("fga") or 0) + float(s.get("fta") or 0) > 0:
            out.append((s["season"], _totals([r]), _totals([s])))
    return out


def _measure(pairs):
    """(log load ratio, true-shooting change, playoff minutes, playoff shot attempts) pooled over the given seasons."""
    reg = {k: sum(p[1][k] for p in pairs) for k in pairs[0][1]}
    po = {k: sum(p[2][k] for p in pairs) for k in pairs[0][2]}
    if not reg["minutes"] or not po["minutes"] or _ts(reg) is None or _ts(po) is None:
        return None
    return (math.log(_load(po) / _load(reg)), _ts(po) - _ts(reg), po["minutes"], po["fga"] + 0.44 * po["fta"])


def fit(source: Path = SOURCE) -> dict:
    data = json.loads(source.read_text())
    players = data["players"]
    pairs = {pid: _pairs(p) for pid, p in players.items()}
    pairs = {pid: rows for pid, rows in pairs.items() if rows}
    league = _measure([row for rows in pairs.values() for row in rows])
    base = {"load": league[0], "shooting": league[1]}
    # Reliability from split halves (even / odd season start years).
    halves = {"load": [], "shooting": []}
    for rows in pairs.values():
        a = [r for r in rows if int(r[0][:4]) % 2 == 0]
        b = [r for r in rows if int(r[0][:4]) % 2 == 1]
        if not a or not b:
            continue
        ma, mb = _measure(a), _measure(b)
        if ma is None or mb is None:
            continue
        for key, index, volume in (("load", 0, 2), ("shooting", 1, 3)):
            if ma[volume] >= MIN_HALF[key] and mb[volume] >= MIN_HALF[key]:
                halves[key].append((ma[index] - base[key], mb[index] - base[key], ma[volume], mb[volume]))
    noise = {}
    for key, rows in halves.items():
        tau2 = max(0.0, statistics.covariance([r[0] for r in rows], [r[1] for r in rows]))
        second = statistics.fmean([r[0] ** 2 for r in rows] + [r[1] ** 2 for r in rows])
        inv_n = statistics.fmean([1.0 / r[2] for r in rows] + [1.0 / r[3] for r in rows])
        s2 = max(1e-12, (second - tau2) / inv_n)
        noise[key] = {"tau2": tau2, "s2": s2, "pairs": len(rows),
                      "split_half_corr": round(statistics.correlation([r[0] for r in rows], [r[1] for r in rows]), 3)}
    out = {}
    for espn_id, rows in pairs.items():
        m = _measure(rows)
        if m is None:
            continue
        entry = {"name": players[espn_id]["name"], "espn_player_id": espn_id, "playoff_seasons": len(rows),
                 "playoff_minutes": round(m[2]), "playoff_shot_attempts": round(m[3], 1)}
        for key, index, volume in (("load", 0, 2), ("shooting", 1, 3)):
            raw = m[index] - base[key]
            keep = noise[key]["tau2"] / (noise[key]["tau2"] + noise[key]["s2"] / m[volume])
            entry[f"{key}_raw"] = round(raw, 4)
            entry[f"{key}_kept"] = round(keep, 3)
            entry[f"{key}_change"] = round(raw * keep, 4)
        entry["load_multiplier"] = round(math.exp(entry.pop("load_change")), 4)
        entry["true_shooting_change"] = entry.pop("shooting_change")
        out[espn_id] = entry
    return {"version": "playoff_change_v1_2026_12_02",
            "source": "data/research/player_playoff_stats.json (ESPN + Basketball Reference box totals, 2013-14..2025-26)",
            "method": "scripts/fit_playoff_change.py docstring",
            "league_change": {"load_log_ratio": round(base["load"], 4), "true_shooting": round(base["shooting"], 4)},
            "reliability": {k: {kk: (round(vv, 8) if isinstance(vv, float) else vv) for kk, vv in v.items()}
                            for k, v in noise.items()},
            "players": out}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    result = fit()
    print("league change:", result["league_change"])
    for key, row in result["reliability"].items():
        half = {"load": 1000.0, "shooting": 500.0}[key]
        keep = row["tau2"] / (row["tau2"] + row["s2"] / half)
        print(f"{key}: split-half corr {row['split_half_corr']}, {row['pairs']} players; "
              f"true personal spread {math.sqrt(row['tau2']):.4f}; kept at {half:.0f}: {keep:.2f}")
    players = sorted(result["players"].values(), key=lambda e: -e["playoff_minutes"])
    for e in players[:40]:
        print(f"  {e['name'][:24]:25}{e['playoff_minutes']:6} min  load x{e['load_multiplier']:.3f} "
              f"(raw {math.exp(e['load_raw']):.3f}, kept {e['load_kept']:.2f})  TS {e['true_shooting_change']:+.4f} "
              f"(raw {e['shooting_raw']:+.4f}, kept {e['shooting_kept']:.2f})")
    if args.write:
        OUT.write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
        print("wrote", OUT.relative_to(ROOT), len(result["players"]), "players")


if __name__ == "__main__":
    main()
