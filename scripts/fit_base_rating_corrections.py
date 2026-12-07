#!/usr/bin/env python3
"""Starting-skill corrections toward the analysts (RATINGS-BASE-1202; user, 2026-12-02: "I wanted you to fix the
base ratings of players for the start of a save. How those players evolve over time is up to our game's logic.").

Evidence: the value formula (impact_value, scripts/fit_impact_value.py) aims at a target that is 60% the analysts' order
(ESPN NBA Rank, The Ringer top 100, the Nerd Sesh redraft) and 40% Basketball Index multi-year LEBRON. For the
analyst-ranked players, and for high-impact players on no list (counted as ranked just outside the lists), scripts/fit_analyst_anchor.py stores how far the formula's value at his 2025-26 inputs falls
short of that target, as offense and defense (data/canonical/analyst_anchor.json).

Correction: this script finds, per player, one even shift of his offensive technique skills and one of his defensive
technique skills (grade points, the same for every skill in the set) that makes the formula's value at his 2025-26
inputs equal the target, offense and defense separately. ratings_model applies the shifts to his starting inputs, so the
card, Stage 2's games and the computer teams all read the corrected skills, and from then on development alone moves
him. An even shift says "his offensive (defensive) skills as a whole are better (worse) than the evidence behind each
one showed", without picking which skill carries it.

Which skills move:
- offense: every technique skill except the directly measured ones (catch-and-shoot, pull-up and movement threes, free
  throws, layups: tracked attempts), the ones whose outcome the box score counts (foul drawing: free-throw rate;
  passing reads and delivery: assists) and rebounding (rebounds, its own layer): midrange, release and range
  technique, floaters, dunks, catching, contact finishing, handling, separation, driving, attack reads, post play,
  cutting, relocation and screening.
- defense: all fourteen defensive technique skills.
Physical tools, tendencies (shot choices, involvement) and body measures never move: those are separate layers
(AGENTS.md rule 7), and involvement and the observed shooting profile are measured directly.

A shift is limited to MAX_SHIFT grade points (about 0.7 of a skill's league spread; each skill grade's league standard
deviation is about 14). A player who would need more keeps the limit, and the report lists him with the part of the
target left unreached, unless the other side can carry it: when one side is held at its limit, the other side takes
the rest of the overall target (within its own limit), so the player's overall still matches the analysts.

Analyst claims bound the defensive shift (STAR-DEFENSE-1206). The analysts' order says how good a player is overall;
it does not say whether the gap is offense or defense, and the multi-year LEBRON split it borrows can be off for one
player (Antetokounmpo's 2025-26 defensive number came from a 1,039-minute injury season). Where the analysts said
something specific about his defense (data/research/analyst_claims_2026.json, the claims analyst_evidence applies to
the skills), the defensive shift may not take a claimed skill past that claim's league band: a praised skill
("elite help defender", "strong rim protector") is not lowered below the praise's floor and a criticised one is not
raised above the criticism's ceiling. The limit never moves a skill toward a claim; analyst_evidence already did that.
Only firm claims count (CLAIM_STRENGTH: both hosts, or one host on the regular season; not disputed, generic one-host
or one-host playoff remarks). When the limit binds, offense carries the rest of the analysts' overall target (still
within MAX_SHIFT), so the player's overall is unchanged and only the offense/defense split follows the analysts.

    PYTHONPATH=src .venv/bin/python scripts/fit_base_rating_corrections.py [--write]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

os.environ["NBA_GM_BASE_CORRECTIONS"] = "0"     # solve against the file's own (uncorrected) inputs

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data import analyst_evidence as ae  # noqa: E402
from nba_gm_data import impact_value as iv  # noqa: E402
from nba_gm_data import ratings_model as rm  # noqa: E402
from nba_gm_data.app_actions import load_app_canonical  # noqa: E402
from nba_gm_data.offense import offensive_profile  # noqa: E402
from nba_gm_data.save import trait_values_by_player  # noqa: E402
from nba_gm_data.trait_adapter import derive_traits  # noqa: E402

VERSION = "base_rating_corrections_v4_claims_2026_12_06"
# Skills left as measured: those whose own evidence is a direct measurement (catch-and-shoot, pull-up and movement threes
# and free throws from thousands of tracked attempts, layups from tracked rim attempts) and those whose outcome the box
# score counts directly: foul drawing (free-throw rate) and passing reads and delivery (assists). Earlier versions moved
# them: raising foul drawing for poor free-throw shooters (Antetokounmpo, Williamson, Duren, Allen) took the league's
# free-throw percentage out of its real band (.773 -> .770), and lowering passing with the rest of an over-rated offense
# cut Jokic's assists (9.4 per 36, real 11.1) and put Jalen Williams ahead of Gilgeous-Alexander at point guard. Leaving
# every shooting and finishing skill out as well was tried: eleven players then needed more than MAX_SHIFT on offense.
DIRECTLY_MEASURED = ("S01", "S02", "S03", "S07", "S10", "S24")
OFFENSE_INPUTS = [f"S{n:02d}" for n in range(1, 29) if f"S{n:02d}" not in DIRECTLY_MEASURED]
DEFENSE_INPUTS = [f"S{n:02d}" for n in range(33, 47)]
MAX_SHIFT = 10.0
STEP = 2.0
# A claim bounds the defensive shift when its strength (analyst_evidence.claim_strength) is at least this: both hosts
# (1.0, or 0.5 on the playoffs only or as a generic remark) or one host on the season (0.6). Disputed claims (0.35) and
# one host's generic or playoff-only remarks (0.3) still inform the skills but do not bound the correction.
CLAIM_STRENGTH = 0.5


class Solver:
    def __init__(self) -> None:
        self.canonical = load_app_canonical(ROOT)
        rm.install_inputs_model(self.canonical, ROOT, replay_last_season=True)   # 2025-26 level, as the targets are
        self.model = self.canonical[rm.MODEL_KEY]
        self.fitted = rm._FITTED_CACHE[tuple(self.model["fitted_key"])]
        self.fit = iv.load_fit(ROOT)
        self.players = {p["id"]: p for p in self.canonical["players"]}
        self.traits = trait_values_by_player(self.canonical)
        # The starting inputs the shifts are applied to, and the league pool each claim's band is read against
        # (every rostered player's grade, as analyst_evidence reads it).
        self.league = rm.load_league_inputs(ROOT)
        self.pools = {iid: sorted(float(doc[iid]["value"]["grade"]) for doc in self.league.values()
                                  if isinstance((doc.get(iid) or {}).get("value", {}).get("grade"), (int, float)))
                      for iid in DEFENSE_INPUTS}
        self.claims: dict[str, list[dict]] = {}
        for claim in ae.load_claims(ROOT):
            if (claim.get("not_applied") or claim.get("level") not in ae.LEVELS
                    or ae.claim_strength(claim) < CLAIM_STRENGTH):
                continue
            if any(iid in DEFENSE_INPUTS for iid in ae.claim_inputs(claim)):
                self.claims.setdefault(claim.get("player_id"), []).append(claim)

    def defense_range(self, pid: str) -> tuple[float, float, list[str]]:
        """The defensive shifts his claims allow: no praised skill below the praise's floor, no criticised skill above
        the criticism's ceiling. A skill already past its band may not be moved further past it; 0 is always allowed."""
        lo, hi, used = -MAX_SHIFT, MAX_SHIFT, []
        for claim in self.claims.get(pid, ()):
            band_lo, band_hi, _ = ae.LEVELS[claim["level"]]
            for iid in ae.claim_inputs(claim):
                record = (self.league.get(pid) or {}).get(iid)
                if iid not in DEFENSE_INPUTS or not record:
                    continue
                grade = float(record["value"]["grade"])
                if band_lo > 0:
                    lo = max(lo, min(0.0, ae._quantile(self.pools[iid], band_lo) - grade))
                if band_hi < 100:
                    hi = min(hi, max(0.0, ae._quantile(self.pools[iid], band_hi) - grade))
            used.append(str(claim.get("id")))
        return lo, hi, used

    def value(self, pid: str, offense_shift: float, defense_shift: float) -> tuple[float, float]:
        deltas = {**{i: offense_shift for i in OFFENSE_INPUTS}, **{i: defense_shift for i in DEFENSE_INPUTS}}
        inputs = rm._corrected_inputs(rm._player_base_inputs(self.model, pid), deltas)
        traits = derive_traits(inputs, self.fitted)
        # The observed shooting profile stays as observed: in a save its anchors are rebased to the corrected
        # starting ratings (ratings_model._rebase_offensive_profile_anchors), so the correction is not development.
        profile = offensive_profile(self.canonical, self.players[pid], self.traits[pid])
        out = iv.predict(self.fit, traits, self.players[pid], profile, inputs)
        return out["offense"], out["defense"]

    def solve(self, pid: str, gap: tuple[float, float]) -> dict:
        base = self.value(pid, 0.0, 0.0)
        target = (base[0] + gap[0], base[1] + gap[1])
        shift = [0.0, 0.0]
        for _ in range(10):
            now = self.value(pid, *shift)
            miss = (target[0] - now[0], target[1] - now[1])
            if abs(miss[0]) < 1e-4 and abs(miss[1]) < 1e-4:
                break
            o = self.value(pid, shift[0] + STEP, shift[1])
            d = self.value(pid, shift[0], shift[1] + STEP)
            a, b = (o[0] - now[0]) / STEP, (d[0] - now[0]) / STEP
            c, e = (o[1] - now[1]) / STEP, (d[1] - now[1]) / STEP
            det = a * e - b * c
            shift = [shift[0] + (miss[0] * e - b * miss[1]) / det, shift[1] + (a * miss[1] - c * miss[0]) / det]
        wanted = list(shift)
        lo, hi, claims = self.defense_range(pid)
        limit = None
        if not lo <= max(-MAX_SHIFT, min(MAX_SHIFT, shift[1])) <= hi:     # the claims bind, not only MAX_SHIFT
            limit = {"defense_range": [round(lo, 3), round(hi, 3)], "unlimited_defense_shift": round(shift[1], 3),
                     "unlimited_offense_shift": round(shift[0], 3), "claims": claims}
        bounds =((-MAX_SHIFT, MAX_SHIFT), (max(lo, -MAX_SHIFT), min(hi, MAX_SHIFT)))
        held = [max(b[0], min(b[1], x)) for x, b in zip(shift, bounds)]
        carried = None
        if held != shift:
            # A side held at its limit (MAX_SHIFT, or the claims for defense): the other side carries the rest of the
            # overall target (offense + defense value), within its own limits. Defense held -> offense carries;
            # only offense held -> defense carries.
            carried = 0 if held[1] != shift[1] else 1
            shift = held
            total = target[0] + target[1]
            lo_c, hi_c = bounds[carried]
            for _ in range(20):
                now = self.value(pid, *shift)
                miss = total - now[0] - now[1]
                if abs(miss) < 1e-4:
                    break
                trial = list(shift)
                trial[carried] += STEP
                up = self.value(pid, *trial)
                slope = (up[0] + up[1] - now[0] - now[1]) / STEP
                shift[carried] = max(lo_c, min(hi_c, shift[carried] + miss / slope))
        reached = self.value(pid, *shift)
        row = {"offense_shift": round(shift[0], 3), "defense_shift": round(shift[1], 3),
               "wanted_shift": [round(x, 2) for x in wanted],
               "gap": {"offense": round(gap[0], 4), "defense": round(gap[1], 4)},
               "reached": {"offense": round(reached[0] - base[0], 4), "defense": round(reached[1] - base[1], 4)}}
        if limit:
            row["claim_limit"] = limit
        if carried is not None:
            row["carried_by"] = ("offense", "defense")[carried]
        return row


def build() -> dict:
    solver = Solver()
    anchors = json.loads((ROOT / iv.ANCHOR_FILE).read_text())
    out = {}
    for pid, entry in sorted(anchors["players"].items()):
        if pid not in solver.players:
            continue
        row = solver.solve(pid, (float(entry["offense"]), float(entry["defense"])))
        out[pid] = {"name": entry["name"], "analyst_rank": entry.get("analyst_rank"), **row}
    return {"version": VERSION, "evidence": iv.ANCHOR_FILE, "evidence_version": anchors.get("version"),
            "fit_version": solver.fit.get("version"), "season": anchors.get("season"),
            "method": "scripts/fit_base_rating_corrections.py docstring", "max_shift": MAX_SHIFT,
            "claims": ae.CLAIMS_FILE, "claim_strength": CLAIM_STRENGTH,
            "input_sets": {"offense": OFFENSE_INPUTS, "defense": DEFENSE_INPUTS}, "players": out}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    result = build()
    rows = sorted(result["players"].values(), key=lambda e: -max(abs(e["offense_shift"]), abs(e["defense_shift"])))
    print(len(rows), "players")
    for e in rows:
        limited = " (limited)" if max(abs(x) for x in e["wanted_shift"]) > MAX_SHIFT else ""
        if e.get("claim_limit"):
            limited += f" (claims: defense would be {e['claim_limit']['unlimited_defense_shift']:+.2f})"
        print(f"  {e['name'][:24]:25} offense {e['offense_shift']:+6.2f} defense {e['defense_shift']:+6.2f}{limited}  "
              f"gap {e['gap']['offense']:+.2f}/{e['gap']['defense']:+.2f} reached {e['reached']['offense']:+.2f}/"
              f"{e['reached']['defense']:+.2f}")
    print(sum(1 for e in rows if e.get("claim_limit")), "defensive shifts bounded by analyst claims")
    if args.write:
        (ROOT / rm.CORRECTIONS_FILE).write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
        print("wrote", rm.CORRECTIONS_FILE)


if __name__ == "__main__":
    main()
