"""Player cards for the Stage 2 possession loop: every number the loop needs about one player, computed once.

A card is built from the player's 94 inputs (flattened, `box_rates.flatten_inputs`) and holds:
- who he is on the floor: usage weight (how often he ends a possession), turnover log-odds, the shots he takes
  (an action-and-shot menu that reproduces his shot-location habit T02 exactly), his make chance on each shot at the
  league reference defense, free-throw percentage, foul-drawing numbers (stage2.fouls), passing weight;
- on defense: perimeter contest, rim protection and ball-pressure indices, steal / block / foul weights, the rebound
  profile (stage2.rebounding).

Shooting uses the per-family conversion fitted in S2-SEAM-SHOOTING (each jumper family, layups, floaters and dunks its
own floor and slope) and adds a post/hook family (S23 post finish) and a dunk-share rule from reach + vertical + dunk
skill. Every coefficient is a conversion of the engine's own (fitted to real 2025-26 data where marked FITTED, or a
documented stand-in otherwise); no rating is ever moved here.

Cards are cached by (player id, inputs signature), so a season of games builds each card once (~0.1 ms each).
"""
from __future__ import annotations

import math
from collections import OrderedDict
from dataclasses import replace
from typing import Any, Mapping

from ..box_rates import SCREEN_ASSISTS_INPUTS, STEALS_INPUTS, flatten_inputs
from ..offense_response import OffenseCoefficients, OffensiveProfile, finishing_response, shooting_response
from . import fouls as F
from . import rebounding as R

VERSION = "stage2_cards_v1_2026_11_21"

# ---- shot kinds ------------------------------------------------------------------------------------------------
# (name, action, foul zone 0 rim / 1 short / 2 mid / 3 three, rebound miss type, points)
KINDS = (
    ("rim_drive", "drive", 0, "rim", 2),       # self-created drive to the rim (layup, contact layup, dunk)
    ("rim_finish", "roll_cut", 0, "rim", 2),   # finish off a pass: roll, cut, lob, dump-off
    ("floater", "drive", 1, "short", 2),       # drive that ends in a floater / runner
    ("hook", "post", 1, "short", 2),           # post-up hook / post finish
    ("short_finish", "roll_cut", 1, "short", 2),  # short-paint finish off a pass: short roll, cut, dump-off (S2-TENTH)
    ("short_jumper", "jumper", 1, "short", 2), # 4-14 ft jumper (turnaround, short pull-up, catch)
    ("mid_catch", "jumper", 2, "mid", 2),      # catch-and-shoot / movement midrange
    ("mid_pull", "pull_up", 2, "mid", 2),      # pull-up midrange
    ("three_corner", "jumper", 3, "three", 3), # corner catch-and-shoot three
    ("three_catch", "jumper", 3, "three", 3),  # above-the-break catch / movement three
    ("three_pull", "pull_up", 3, "three", 3),  # pull-up three
    ("putback", "putback", 0, "rim", 2),       # tip / putback right after an offensive rebound
    ("trans_rim", "transition", 0, "rim", 2),  # transition finish
    ("trans_three", "transition", 3, "three", 3),  # transition / early-offense three
    ("heave", "heave", 3, "three", 3),         # end-of-quarter heave
)
KIND_INDEX = {k[0]: i for i, k in enumerate(KINDS)}
N_KINDS = len(KINDS)
HALFCOURT_KINDS = tuple(range(11))
ACTIONS = ("drive", "roll_cut", "post", "jumper", "pull_up", "putback", "transition")

# ---- shooting conversion ---------------------------------------------------------------------------------------
# FITTED (S2-SEAM-SHOOTING, shooting_check.refit_families, held-out half within ~1 pt on every shot type).
FAMILY = {"catch3": (.2713, .2062), "pull3": (.215, .2187), "catch2": (.3213, .1012), "pull2": (.1425, .385),
          "layup": (.4125, .4525), "floater": (.1737, .4913), "dunk": (.6187, .2112)}
RANGE_PENALTY_PER_M = .0288
CONTACT_PENALTY = 0.0
CORNER_M, ATB_M, LONG_MID_M, MID_PULLUP_M, SHORT_JUMPER_M = 6.7, 7.5, 5.5, 5.0, 4.3
# Post/hook family (new here): floor + span x S23 post finish x (.9 + .1 balance) + reach above 270 cm.
# FITTED (stage2.loop_fit.fit_hook) on Basketball Index short-midrange make rates, fit half; held-out half corr .61 ->
# .65; post-heavy players' bias -3.1 -> +0.8 points.
HOOK = {"floor": .3219, "span": .275, "k_reach": .0131}
# Dunk share of rim attempts: logistic in (reach + vertical - 330 cm) per 10 cm and dunk skill (S12) per 25 points.
# FITTED (loop_fit.fit_dunk_share) to Basketball-Reference dunk shares of attempts within 3 ft (2025-26); held-out
# corr .90.
DUNK = {"base": -2.256, "k_height": .506, "k_skill": 1.031, "min_reach_cm": 310.0}
# How the dunk share varies by how the rim attempt was made (drives are mostly layups; rolls, cuts, lobs, putbacks and
# transition finishes are dunked more). Stand-in proportions; the league rim make rate is checked against real.
DUNK_BY_KIND = {"rim_drive": .65, "rim_finish": 1.2, "putback": 1.0, "trans_rim": 1.2}
TRANSITION_MAKE_LOGIT = .15   # transition shots are more open (stand-in; checked against league rim FG% and eFG)
HEAVE_MAKE = .04

# ---- the shot menu -------------------------------------------------------------------------------------------
# Within each shot region (T02) the action comes from his tendencies:
# rim: drive (T01 drive) vs finishing a teammate's pass (cutting T09, rolling/slipping T11) vs post (T01 post);
# short paint: floater (T01 drive) vs hook (T01 post) vs short jumper (T01 shoot);
# midrange: pull-up share (T03 pull-up) vs catch; three: pull-up share (T03) vs catch, a quarter of catch threes in the
# corner (league share; the inputs carry no corner habit). Stand-in weights (MENU); T02 is reproduced exactly.
MENU = {"rim_cut": .55, "rim_roll": .65, "rim_post": .9, "short_post": 2.4, "short_shoot": .55,
        "corner_share": .25,
        # T02 is measured on ALL his shots, so its rim share already holds his putbacks and transition finishes, which
        # the loop plays as their own possessions; the half-court menu keeps this share of the rim habit.
        "rim_halfcourt": .70,
        # ...and its three share holds his transition threes (the loop's transition menu): FITTED to the league
        # three-point attempt rate (.415).
        "three_halfcourt": .92,
        # S2-USAGE: T11 is a split of what he does once he is in a ball screen (screen only, roll, pop, slip), not how
        # often he screens, so a guard's prior-level roll share gave him roll finishes he never gets. The roll part of
        # the rim split is scaled by his screening frequency (his fitted screen-assist rate, cards.scr_w, relative to the
        # league's average player) to this power. Evidence (Basketball Index 2025-26, roll-man possessions per 75, 376
        # rotation players): roll + slip share alone correlates .43 with real roll possessions, times screening .70.
        # 0 = the first menu. Kept OFF (S2-USAGE): at 1 each player's finishes match real cuts + rolls far better
        # (correlation .66 -> .77) but per-player points get worse (miss 1.47 -> 1.53 per 36), because the rollers it
        # feeds are mostly bigs whose usage is already over real (see docs/agents/tasks/s2-usage.md, ratings questions).
        "roll_screen": 0.0,
        # S2-TENTH: powers on the drive (T01 drive), cutting (T09), rolling (T11 roll + slip, after roll_screen) and post
        # (T01 post) habits inside the rim and short-paint splits. 1 = the first menu.
        "drive_pow": 1.0, "cut_pow": 1.0, "roll_pow": 1.0, "post_pow": 1.0,
        # S2-TENTH: weight of short-paint finishes off a pass (short rolls, cuts, dump-offs) in the short-paint split,
        # times the same cut + roll weight as at the rim. 0 = the first menu (a big's short-paint shots were drives,
        # post-ups or jumpers only, so rim-running centres took 3-5 post-up hooks per 36 against 0.3-1.4 real post-ups).
        "short_fin": 0.0}
# Transition menu: rim vs three by his rim / three habit (T02).
TRANS = {"rim_base": .45, "three_scale": .6}

# ---- usage, turnovers, defense ---------------------------------------------------------------------------------
# Usage weight (his share of the possessions his lineup ends): log-linear in tendencies. FITTED to real 2025-26
# usage (FGA + .44 FTA + TOV per possession on the floor) of rotation players (loop_fit.fit_all); held-out corr .95.
USAGE = {"constant": 0.19605, "log T08": 1.0104, "log T01.shoot": 0.30632, "log T01.drive": 0.01825,
         "log T01.pass": -0.20109, "log T01.post": 0.04171, "log T04": 0.12839, "log T06": 0.01686, "S16": -0.00234,
         "S19": -0.00059, "S.three_mode": -0.00036, "S10": 0.00166}
# Turnover log-odds per possession he ends. FITTED to real 2025-26 turnovers per used possession (loop_fit.fit_all).
# S2-TOTALS-MATCHUPS refit with separation (S18), strength (P08) and balance (P09) added: a balanced body protects the
# ball (balance carries most of the gain). Held-out corr .74 -> .81, error .0217 -> .0193 per used possession; the
# high-usage creators the first rule over-charged (Banchero .202 -> .189, real .136; Cunningham .189 -> .175, real
# .148; Brown .175 -> .169, real .127) come down a little. The first rule was:
# {"constant": -1.09677, "log T07": 0.00619, "log T01.pass": 0.2983, "log T01.drive": -0.14972, "log T06": 0.25803,
#  "log T08": 0.21238, "S16": 0.00304, "S17": -0.02037, "F.execution": 0.03124, "S20": -0.01673}.
# The league level is then set by the loop's ball-pressure term and checked against turnovers per 100.
# RATINGS-FT-TOV refit (2026-11-21, scripts/research/s2_turnover_fit.py): the rule above met the game's own terms in the
# loop (level, ball pressure, transition, and the extra chances usage brings), so high-usage creators ran 30-70% over
# their real turnovers (Brown 6.5 per 36 vs 3.8). Refitted on expected turnovers in replayed games against real turnovers
# per 36, same terms: held-out half mean miss .435 -> .262 per 36, bias +.29 -> -.01, correlation .899 -> .906; top
# usage quarter miss .76 -> .31. Involvement (log T08) goes from +.50 to -.14: the chances and pressure that come with
# involvement already carry the extra turnovers. The previous rule:
# {"constant": 1.0164, "log T07": 0.20979, "log T01.pass": 0.19942, "log T01.drive": -0.11268, "log T06": 0.25375,
#  "log T08": 0.50102, "S16": 0.00405, "S17": -0.01507, "F.execution": 0.02579, "S20": -0.01366, "S18": 0.00044,
#  "P08": 0.00218, "P09": -0.03844}.
# PASSING-TURNOVER-1216 (scripts/research/s2_turnover_fit.py, candidate mix_signed): passing execution no longer RAISES
# a player's turnovers. The refit above gave F.execution +.0194 per grade point, which charged a better passer about
# +.48 log-odds per 25 grade points while he did nothing different, so swapping an elite passer's passing grades for a
# poor passer's IMPROVED his team by 0.8-1.9 points per 100 (six elite passers, possession lab). The positive sign was
# a proxy: execution is .82-.92 correlated with pass frequency, risk appetite and attack recognition, and the rule had
# no term for what he does with a possession (shoot, pass, post, drive). Adding the shot and post shares (log T01.shoot
# -.71, log T01.post -.11: a shot-first player loses the ball less per chance) halves execution's positive weight, and
# a sign limit (an ability may not raise turnovers, a behaviour may not lower them) takes it, S16, S20 and S18 to zero.
# Execution has no direct effect on his own turnover chance; ability stays in handle security (S17), balance (P09) and
# strength (P08); behaviour stays in risk appetite (T07), dribble persistence (T06), pass frequency and drive habit.
# Fit half vs held-out half (201 players): correlation .899 -> .929, mean miss .284 -> .224 per 36, bias +.096 -> +.004;
# high-usage quarter miss .374 -> .278; five-fold cross-validation .928 / .219. Replayed with it (8 seeds), turnovers per
# 36 of the 158 held-out rotation players: correlation .906 -> .933, miss .274 -> .234. The league level moved with it
# (game.LOOP to_shift .17 -> .21). A second replay-and-refit gives nearly the same rule (fixed point). The previous rule
# (REFIT 2026-11-21):
# {"constant": -0.64581, "log T07": 0.26955, "log T01.pass": 0.30257, "log T01.drive": -0.22781, "log T06": 0.27393,
#  "log T08": -0.13987, "S16": 0.00311, "S17": -0.0099, "F.execution": 0.01939, "S20": -0.00516, "S18": -0.00091,
#  "P08": 0.00145, "P09": -0.02747}.
TURNOVER = {"constant": -2.14639, "log T07": 0.34140, "log T01.pass": 0.07667, "log T01.drive": -0.16799,
            "log T06": 0.11302, "log T08": 0.07909, "log T01.shoot": -0.70691, "log T01.post": -0.10972, "S16": 0.0,
            "S17": -0.00937, "F.execution": 0.0, "S20": 0.0, "S18": 0.0, "P08": -0.00118, "P09": -0.01121}
# Assist weight (who assists a teammate's made shot; stage2.game draws the assister among the scorer's four teammates by
# this weight to LOOP ast_power). The first loop used today's per-36 assist rule (box_rates.ASSISTS_INPUTS) as is; that
# rule predicts assists per 36 beside average teammates, not a share among the four on the floor, so in the loop the
# assists spread too evenly: real assists sit with the main playmakers (the per-player miss followed involvement T08,
# correlation .64). S2-USAGE refit through the loop on the same five terms (scripts/research/s2_usage_fit.py usage
# --rule ASSISTS: replayed 2025-26 games, fit half of the rotation players, two steps): held-out half's season assists
# per 36 off by 17.9% -> 13.4% (mean miss .67 -> .51, correlation .919 -> .932). Adding post skill and height overfit
# (held-out worse). Assists are credit only: the game's flow and random draws are unchanged. The first rule:
# box_rates.ASSISTS_INPUTS {"constant": 3.05475, "log T01.pass": 0.7642, "log T08": 0.28271, "F.execution": 0.02663,
# "log T07": 0.5197, "log T01.post": 0.21179}.
ASSISTS = {"constant": 5.5204, "log T01.pass": 0.87147, "log T08": 0.82794, "F.execution": 0.01605, "log T07": 1.22548,
           "log T01.post": 0.28272}
# Blocks: log-linear weight in contest technique, interior positioning, reach, jump-contest habit, vertical and help
# commitment. FITTED to real 2025-26 blocks per 36 (targets file); held-out corr .88. It shares the team's blocks; the
# level is the loop's.
BLOCKS = {"constant": 1.24321, "S37": 0.02144, "S36": 0.0011, "P03": 0.0002, "log T16.jump": 1.4901, "P10": -0.00225,
          "log T15": 1.1563}
# Defensive indices: (grade - league mean) / 25 on the named skills (league means over the inputs file).
PERIMETER_D = ("S33", "S37", "S40", "S35")
RIM_D = ("S36", "S37")
PRESSURE_D = ("S41", "S42", "S43")
# Extra weight on the shooter's foul-drawing craft (S24) and contact seeking (T18) on top of the foul kernel's own
# shooter terms, in the loop's shot-by-shot context (the kernel's per-player spread was fitted with a coarser shot
# context). Log-odds per 25 grade points and per unit of log-odds of T18.
FOUL_EXTRA = {"k_craft": 0.0, "k_seek": 0.0}
# Offensive lineup indices: creation (dribble manipulation, separation, attack recognition, passing delivery) and
# spacing (three-point shooting as he shoots it, times how often he is out there: T02 three).
CREATION = ("S16", "S18", "S20", "F.execution")
# Player-on-player indices (S2-TOTALS-MATCHUPS; stage2.matchups uses them; grade units / 25, centred on the league):
CONTAIN_D = ("S33", "S34", "S41", "P07")     # staying in front: containment, contact leverage, anticipation, lateral
CLOSEOUT_D = ("S40", "P07", "S44")           # closing out a catch: closeout technique, lateral quickness, attention
ONBALL_D = ("S33", "S37")                     # contesting a pull-up: containment, contest technique (+ length below)
ROTATION_D = ("S38", "S39")                   # help: rotation recognition, off-ball positioning
POST_D = ("S34", "P08")                       # post defense: contact leverage, strength (+ height below)
LANES_D = ("S43", "S41")                      # passing lanes: interception technique, anticipation
BURST = ("P05", "S16", "S19")                 # getting past his man: burst, dribble manipulation, separation
# Pick-and-roll (S2-COACH; stage2.screens): screen quality (screen execution, strength, balance; body mass below) and
# screen navigation (navigation technique, lateral quickness, anticipation, attention) - the inputs the screen-navigation
# physics piece reads.
SCREEN_Q = ("S27", "P08", "P09")
NAVIGATION = ("S35", "P07", "S41", "S44")

# Cards per (player, flattened-inputs object, health penalty, settings). The entry keeps its flat object, so the id in
# the key is checked against the object it was made from (S2-MEMORY-FORECAST: flats are no longer kept forever).
_CARD_CACHE: "OrderedDict[tuple, tuple[Mapping[str, float], Card]]" = OrderedDict()
_CARD_CACHE_LIMIT = 6_000   # least recently used first; a day's games use a few hundred cards
_LEAGUE: dict[Any, Any] = {}
# S2-MEMORY-FORECAST: each player's flattened inputs, kept per effective-inputs record (ratings_model hands out shared,
# never-edited records: one per player and development state). This used to be keyed on the id of the league copy
# being played, which the game rebuilds several times a day: about 7,000 new entries a day that were never freed
# (180,000 and over a gigabyte by the end of season two), and once a league copy was freed Python could reuse its id
# for a later copy, which then read a player's inputs from an older development state. Bounded, least recently used
# goes first; the entry holds its record, so the id in the key always means the same record.
_FLAT_BY_INPUTS: "OrderedDict[int, tuple[Mapping[str, Any], dict[str, float] | None]]" = OrderedDict()
_FLAT_BY_INPUTS_LIMIT = 2_048
_FLAT_REQUIRED = ("S01", "S23", "S45", "P03", "P10", "T08", "T02.rim")


def _logit(p: float) -> float:
    p = min(max(float(p), 1e-4), 1 - 1e-4)
    return math.log(p / (1 - p))


def _sig(z: float) -> float:
    return 1.0 / (1.0 + math.exp(-z))


def log_linear(model: Mapping[str, float], flat: Mapping[str, float], default: float = 0.0) -> float:
    total = model.get("constant", 0.0)
    for key, coef in model.items():
        if key == "constant" or not coef:
            continue
        if key.startswith("log "):
            total += coef * math.log(max(1e-3, float(flat.get(key[4:], default or .2))))
        else:
            total += coef * float(flat.get(key, 50.0))
    return total


def _conversions() -> dict[str, OffenseCoefficients]:
    key = ("conv", tuple(sorted(FAMILY.items())), RANGE_PENALTY_PER_M)
    if key not in _LEAGUE:
        base = OffenseCoefficients()
        conv = {}
        for fam in ("catch3", "pull3", "catch2", "pull2"):
            conv[fam] = replace(base, shooting_floor=FAMILY[fam][0], shooting_skill_span=FAMILY[fam][1],
                                range_penalty_per_m=RANGE_PENALTY_PER_M)
        for fam in ("layup", "floater"):
            conv[fam] = replace(base, finish_floor=FAMILY[fam][0], finish_skill_span=FAMILY[fam][1],
                                contact_penalty=CONTACT_PENALTY)
        _LEAGUE[key] = conv
    return _LEAGUE[key]


def offense_profile(pid: str, flat: Mapping[str, float]) -> OffensiveProfile:
    """The shooting kernel's profile straight from flattened inputs (same numbers the shared reader compiles:
    technique grade/100, capacities grade/100, reach and vertical in cm, FT proxy /100)."""
    skills = tuple(float(flat[f"S{i:02d}"]) / 100.0 for i in range(1, 16))
    regions = [max(0.0, float(flat.get(f"T02.{r}", .25))) for r in ("rim", "short_paint", "midrange", "three")]
    tot = sum(regions) or 1.0
    locations = (regions[0] / tot, (regions[1] + regions[2]) / tot, regions[3] / tot)
    modes = tuple(float(flat.get(f"T03.{m}", 1 / 3)) for m in ("catch", "pull_up", "movement"))
    return OffensiveProfile(None, pid, skills, float(flat.get("T01.shoot", .25)), locations, modes,
                            float(flat["P03"]), float(flat["P10"]), float(flat["P08"]) / 100.0,
                            float(flat["P09"]) / 100.0, OffenseCoefficients(), VERSION, float(flat["S07"]) / 100.0,
                            "stage2_flat_inputs")


def _jumper(p: OffensiveProfile, family: str, mode: str, distance: float) -> float:
    q = replace(p, coefficients=_conversions()[family])
    return shooting_response(q, mode=mode, distance_m=distance)["make_probability"]


def _finish(p: OffensiveProfile, kind: str) -> float:
    family = "floater" if kind == "floater" else "layup"
    q = replace(p, coefficients=_conversions()[family])
    return finishing_response(q, kind, contact=1.0 if kind == "contact_layup" else 0.0, delivery_quality=.95)["make_probability"]


def dunk_share(flat: Mapping[str, float]) -> float:
    """Share of his rim attempts he dunks (before the by-kind factor): zero below the reach + vertical needed."""
    height = float(flat["P03"]) + float(flat["P10"])
    if height < DUNK["min_reach_cm"]:
        return 0.0
    return _sig(DUNK["base"] + DUNK["k_height"] * (height - 330.0) / 10.0 + DUNK["k_skill"] * (float(flat["S12"]) - 50.0) / 25.0)


def make_table(pid: str, flat: Mapping[str, float]) -> list[float]:
    """Make probability for every shot kind at the league reference defense."""
    p = offense_profile(pid, flat)
    catch, pull, move = (max(1e-6, float(flat.get(f"T03.{m}", 1 / 3))) for m in ("catch", "pull_up", "movement"))
    cm = catch + move
    layup = _finish(p, "layup")
    contact = _finish(p, "contact_layup")
    layup_mix = (2 * layup + contact) / 3.0
    dunk_line = min(.98, FAMILY["dunk"][0] + FAMILY["dunk"][1] * p.skill(12))
    ds = dunk_share(flat)

    def rim(kind: str) -> float:
        d = min(.92, ds * DUNK_BY_KIND[kind])
        return d * dunk_line + (1 - d) * layup_mix

    catch3_atb = (catch * _jumper(p, "catch3", "catch", ATB_M) + move * _jumper(p, "catch3", "movement", ATB_M)) / cm
    catch2_mid = (catch * _jumper(p, "catch2", "catch", LONG_MID_M) + move * _jumper(p, "catch2", "movement", LONG_MID_M)) / cm
    pull_share = pull / (pull + cm)
    short_j = (1 - pull_share) * _jumper(p, "catch2", "catch", SHORT_JUMPER_M) + pull_share * _jumper(p, "pull2", "pull_up", SHORT_JUMPER_M)
    hook = HOOK["floor"] + HOOK["span"] * float(flat["S23"]) / 100.0 * (.9 + .1 * p.balance) \
        + HOOK["k_reach"] * (float(flat["P03"]) - 270.0) / 10.0
    table = [0.0] * N_KINDS
    table[KIND_INDEX["rim_drive"]] = rim("rim_drive")
    table[KIND_INDEX["rim_finish"]] = rim("rim_finish")
    table[KIND_INDEX["floater"]] = _finish(p, "floater")
    table[KIND_INDEX["hook"]] = min(.85, max(.15, hook))
    # A short-paint finish off a pass (push shot, short hook or floater on the roll): halfway between his post finish
    # and his floater (stand-in; the league's short-paint make rate is checked against real).
    table[KIND_INDEX["short_finish"]] = .5 * (table[KIND_INDEX["hook"]] + table[KIND_INDEX["floater"]])
    table[KIND_INDEX["short_jumper"]] = short_j
    table[KIND_INDEX["mid_catch"]] = catch2_mid
    table[KIND_INDEX["mid_pull"]] = _jumper(p, "pull2", "pull_up", MID_PULLUP_M)
    table[KIND_INDEX["three_corner"]] = _jumper(p, "catch3", "catch", CORNER_M)
    table[KIND_INDEX["three_catch"]] = catch3_atb
    table[KIND_INDEX["three_pull"]] = _jumper(p, "pull3", "pull_up", ATB_M)
    table[KIND_INDEX["putback"]] = rim("putback")
    table[KIND_INDEX["trans_rim"]] = _sig(_logit(rim("trans_rim")) + TRANSITION_MAKE_LOGIT)
    table[KIND_INDEX["trans_three"]] = _sig(_logit(catch3_atb) + TRANSITION_MAKE_LOGIT * .5)
    table[KIND_INDEX["heave"]] = HEAVE_MAKE
    return table


def screen_rel(flat: Mapping[str, float], means: Mapping[str, float] | None) -> float:
    """His screening frequency relative to the league's average player, to MENU roll_screen (1 when off)."""
    k = MENU["roll_screen"]
    if not k or not means or not means.get("scr_w"):
        return 1.0
    return (math.exp(log_linear(SCREEN_ASSISTS_INPUTS, flat)) / means["scr_w"]) ** k


def shot_menu(flat: Mapping[str, float], means: Mapping[str, float] | None = None) -> list[float]:
    """Probability of each half-court shot kind given he shoots (sums to 1). Reproduces T02 apart from the rim share,
    which leaves room for his putbacks and transition finishes (MENU rim_halfcourt)."""
    regions = [max(0.0, float(flat.get(f"T02.{r}", .25))) for r in ("rim", "short_paint", "midrange", "three")]
    regions[0] *= MENU["rim_halfcourt"]
    regions[3] *= MENU["three_halfcourt"]
    tot = sum(regions) or 1.0
    rim, short, mid, three = (r / tot for r in regions)
    drive = max(1e-3, float(flat.get("T01.drive", .15)))
    post = max(1e-3, float(flat.get("T01.post", .03)))
    shoot = max(1e-3, float(flat.get("T01.shoot", .25)))
    cut = float(flat.get("T09", .3))
    roll = (float(flat.get("T11.roll", .2)) + float(flat.get("T11.slip", .1))) * screen_rel(flat, means)
    dp, pp = MENU["drive_pow"], MENU["post_pow"]
    if dp != 1.0 or pp != 1.0 or MENU["cut_pow"] != 1.0 or MENU["roll_pow"] != 1.0:
        drive, post = drive ** dp, post ** pp
        cut, roll = max(1e-3, cut) ** MENU["cut_pow"], max(1e-3, roll) ** MENU["roll_pow"]
    w_rim = (drive, MENU["rim_cut"] * cut * .5 + MENU["rim_roll"] * roll * .5, MENU["rim_post"] * post)
    s = sum(w_rim)
    w_short = (drive, MENU["short_post"] * post, MENU["short_shoot"] * shoot,
               MENU["short_fin"] * (MENU["rim_cut"] * cut * .5 + MENU["rim_roll"] * roll * .5))
    ss = sum(w_short)
    catch, pull, move = (max(1e-6, float(flat.get(f"T03.{m}", 1 / 3))) for m in ("catch", "pull_up", "movement"))
    pull_share = pull / (catch + pull + move)
    menu = [0.0] * N_KINDS
    menu[KIND_INDEX["rim_drive"]] = rim * w_rim[0] / s
    menu[KIND_INDEX["rim_finish"]] = rim * w_rim[1] / s
    # A post finish at the rim is a short post-up; it is resolved as a hook-zone post finish at the rim's make rate.
    menu[KIND_INDEX["rim_drive"]] += rim * w_rim[2] / s * .5
    menu[KIND_INDEX["rim_finish"]] += rim * w_rim[2] / s * .5
    menu[KIND_INDEX["floater"]] = short * w_short[0] / ss
    menu[KIND_INDEX["hook"]] = short * w_short[1] / ss
    menu[KIND_INDEX["short_jumper"]] = short * w_short[2] / ss
    menu[KIND_INDEX["short_finish"]] = short * w_short[3] / ss
    menu[KIND_INDEX["mid_pull"]] = mid * pull_share
    menu[KIND_INDEX["mid_catch"]] = mid * (1 - pull_share)
    menu[KIND_INDEX["three_pull"]] = three * pull_share
    menu[KIND_INDEX["three_corner"]] = three * (1 - pull_share) * MENU["corner_share"]
    menu[KIND_INDEX["three_catch"]] = three * (1 - pull_share) * (1 - MENU["corner_share"])
    return menu


def transition_menu(flat: Mapping[str, float]) -> list[float]:
    regions = [max(0.0, float(flat.get(f"T02.{r}", .25))) for r in ("rim", "short_paint", "midrange", "three")]
    tot = sum(regions) or 1.0
    rim = TRANS["rim_base"] + regions[0] / tot + .5 * regions[1] / tot
    three = TRANS["three_scale"] * regions[3] / tot
    mid = .3 * regions[2] / tot
    s = rim + three + mid
    menu = [0.0] * N_KINDS
    menu[KIND_INDEX["trans_rim"]] = rim / s
    menu[KIND_INDEX["trans_three"]] = three / s
    menu[KIND_INDEX["mid_pull"]] = mid / s
    return menu


def league_means(flats: Mapping[str, Mapping[str, float]]) -> dict[str, float]:
    keys = (set(PERIMETER_D) | set(RIM_D) | set(PRESSURE_D) | set(CREATION) | {"P01", "P02", "P03", "P06"} | set(CONTAIN_D)
            | set(CLOSEOUT_D) | set(ONBALL_D) | set(ROTATION_D) | set(POST_D) | set(LANES_D) | set(BURST) | {"S45"}
            | set(SCREEN_Q) | set(NAVIGATION) | {"P04", "S02"})
    out = {}
    for k in keys:
        vals = [float(f[k]) for f in flats.values() if k in f]
        out[k] = sum(vals) / len(vals) if vals else 50.0
    # S2-USAGE: the average player's screening frequency (fitted screen-assist rate) and shot-difficulty habit (log T04).
    scr = [math.exp(log_linear(SCREEN_ASSISTS_INPUTS, f)) for f in flats.values() if "T11.screen" in f]
    out["scr_w"] = sum(scr) / len(scr) if scr else 1.0
    t04 = [math.log(max(1e-3, float(f["T04"]))) for f in flats.values() if "T04" in f]
    out["log_T04"] = sum(t04) / len(t04) if t04 else math.log(.276)
    return out


def _index(flat: Mapping[str, float], keys: tuple, means: Mapping[str, float]) -> float:
    return sum((float(flat.get(k, means.get(k, 50.0))) - means.get(k, 50.0)) for k in keys) / (25.0 * len(keys))


class Card:
    """Precomputed numbers for one player (plain attributes; the loop reads them in tight code)."""
    __slots__ = ("pid", "name", "group", "height", "usage", "to_logit", "menu", "menu_cum", "trans_cum", "make_logit",
                 "ft", "ast_w", "foul", "foul_s", "and1", "ns_draw", "off_foul_w", "d_foul", "ns_mult", "stl_w",
                 "blk_w", "perim_d", "rim_d", "press_d", "reb", "pace", "trans_pref", "penalty", "flat", "create",
                 "space", "contain_d", "closeout_d", "onball_d", "rot_d", "post_d", "lanes_d", "burst", "length",
                 "foul_ctrl", "craft", "scr_w", "roll_share", "screen_q", "nav", "pull_threat", "speed", "reach",
                 "diff", "three")

    def actions(self) -> dict[str, float]:
        out = {a: 0.0 for a in ACTIONS}
        for i, w in enumerate(self.menu):
            out[KINDS[i][1]] = out.get(KINDS[i][1], 0.0) + w
        return out


def _cum(weights: list[float]) -> list[float]:
    out, acc = [], 0.0
    total = sum(weights) or 1.0
    for w in weights:
        acc += w / total
        out.append(acc)
    out[-1] = 1.0
    return out


def build_card(pid: str, name: str, flat: Mapping[str, float], means: Mapping[str, float], group: str = "wing",
               penalty: float = 0.0) -> Card:
    c = Card()
    c.pid, c.name, c.group, c.flat = pid, name, group, flat
    c.height = float(flat.get("P01", 200.0))
    c.penalty = penalty
    c.usage = math.exp(log_linear(USAGE, flat)) * (1.0 - .01 * penalty)
    c.to_logit = log_linear(TURNOVER, flat) + .01 * penalty
    c.menu = shot_menu(flat, means)
    c.menu_cum = _cum(c.menu)
    c.trans_cum = _cum(transition_menu(flat))
    # Tonight's tired legs or rust (health penalty points, as today's engine computes them) cost a little touch.
    c.make_logit = [_logit(p) - .03 * penalty for p in make_table(pid, flat)]
    c.ft = min(.98, max(.2, float(flat["S07"]) / 100.0))
    c.ast_w = math.exp(log_linear(ASSISTS, flat))
    prof = F.profile_from_flat(pid, flat)
    c.foul = prof
    fc = F.FITTED
    c.foul_s = (fc.k_craft * (prof.craft - 50) / 25 + fc.k_seek * prof.seek + fc.k_finish * (prof.contact_finish - 50) / 25
                + fc.k_strength * (prof.strength - 50) / 25
                + FOUL_EXTRA["k_craft"] * (prof.craft - 50) / 25 + FOUL_EXTRA["k_seek"] * (prof.seek - _logit(.45)))
    c.and1 = [F.and_one_probability(prof, z, fc) for z in range(4)]
    c.ns_draw = max(1e-3, prof.involvement) ** fc.k_ns_involvement * math.exp(fc.k_ns_craft * (prof.craft - 50) / 25 + fc.k_ns_seek * prof.seek)
    c.off_foul_w = max(1e-3, prof.involvement) * math.exp(fc.k_off_seek * prof.seek) + fc.k_off_screen * prof.screen * .2
    c.d_foul = -fc.k_control * (prof.control - 50) / 25 + fc.k_contest * (prof.contest - 50) / 25 + fc.k_jump * prof.jump
    c.ns_mult = F.defender_nonshooting_multiplier(prof, fc)
    c.stl_w = math.exp(log_linear(STEALS_INPUTS, flat))
    c.blk_w = math.exp(log_linear(BLOCKS, flat))
    c.perim_d = _index(flat, PERIMETER_D, means)
    c.rim_d = _index(flat, RIM_D, means) + .5 * (float(flat["P03"]) - means.get("P03", 265.0)) / 25.0
    c.press_d = _index(flat, PRESSURE_D, means) + .3 * (_logit(float(flat.get("T14", .3))) - _logit(.3))
    c.reb = R.prepare(R.profile_from_flat(pid, flat), R.FITTED)
    c.pace = float(flat.get("T05", .5))
    c.trans_pref = float(flat.get("T17.transition", .2))
    c.create = _index(flat, CREATION, means)
    c.space = float(flat.get("T02.three", .4)) * float(flat.get("S.three_mode", 50.0)) / 100.0
    c.contain_d = _index(flat, CONTAIN_D, means)
    c.closeout_d = _index(flat, CLOSEOUT_D, means)
    c.length = (float(flat.get("P02", means.get("P02", 209.0))) - c.height) / 10.0   # wingspan beyond height, per 10 cm
    c.onball_d = _index(flat, ONBALL_D, means)
    c.rot_d = _index(flat, ROTATION_D, means)
    c.post_d = _index(flat, POST_D, means)
    c.lanes_d = _index(flat, LANES_D, means)
    c.burst = _index(flat, BURST, means)
    c.foul_ctrl = _index(flat, ("S45",), means)
    c.craft = (prof.craft - 50.0) / 25.0          # foul-drawing craft (S24), for the loop's action-specific foul terms
    # Pick-and-roll (stage2.screens): how often and how well he screens (the fitted screen-assist rate per 36), the share
    # of his finishes off a pass that are rolls or slips (the shot menu's own split against cuts), screen quality with
    # body mass (per 15 kg), screen navigation, and the pull-up threat a defense weighs before dropping.
    c.scr_w = math.exp(log_linear(SCREEN_ASSISTS_INPUTS, flat))
    roll = (float(flat.get("T11.roll", .2)) + float(flat.get("T11.slip", .1))) * screen_rel(flat, means)
    cut = float(flat.get("T09", .3))
    if MENU["cut_pow"] != 1.0 or MENU["roll_pow"] != 1.0:
        cut, roll = max(1e-3, cut) ** MENU["cut_pow"], max(1e-3, roll) ** MENU["roll_pow"]
    c.roll_share = MENU["rim_roll"] * roll / max(1e-6, MENU["rim_roll"] * roll + MENU["rim_cut"] * cut)
    c.screen_q = _index(flat, SCREEN_Q, means) + .5 * (float(flat.get("P04", means.get("P04", 100.0)))
                                                      - means.get("P04", 100.0)) / 15.0
    c.nav = _index(flat, NAVIGATION, means)
    c.pull_threat = (float(flat.get("S02", 50.0)) - means.get("S02", 50.0)) / 25.0 \
        + 1.5 * (float(flat.get("T03.pull_up", .3)) - .3)
    # S2-USAGE: straight-line speed (P06, per 10 points) and standing reach (P03, per 10 cm) against the league's
    # average player, for who finishes a transition chance and who puts back an offensive rebound; and his
    # shot-difficulty habit (log T04 against the league's), for how contested his shots are (stage2.game).
    c.speed = (float(flat.get("P06", means.get("P06", 54.0))) - means.get("P06", 54.0)) / 10.0
    c.reach = (float(flat.get("P03", means.get("P03", 265.0))) - means.get("P03", 265.0)) / 10.0
    c.diff = math.log(max(1e-3, float(flat.get("T04", .276)))) - means.get("log_T04", math.log(.276))
    regions = [max(0.0, float(flat.get(f"T02.{r}", .25))) for r in ("rim", "short_paint", "midrange", "three")]
    c.three = regions[3] / (sum(regions) or 1.0)   # his three-point share of shots (T02), for heaves and must-have threes
    return c


EMPTY_ID = "stage2-empty-spot"


def empty_card(flat: Mapping[str, float], means: Mapping[str, float], n: int = 0) -> Card:
    """An empty spot on the floor (S2-TENTH): a team with fewer than five available players plays four (or fewer) against
    five, as today's engine does, instead of the loop failing. The spot never ends a possession, passes, rebounds,
    screens, steals or blocks, and defends as badly as the scale allows, so the scorer it is matched with is left open.
    It is built on league-median inputs only so every number the loop reads exists; it is never in the box score."""
    c = build_card(f"{EMPTY_ID}-{n}", "Empty spot", flat, means, "guard")
    tiny = 1e-9
    c.usage = c.ast_w = c.stl_w = c.blk_w = c.ns_draw = c.off_foul_w = c.scr_w = tiny
    c.ft, c.three, c.height = .2, tiny, 150.0
    for k in ("perim_d", "rim_d", "press_d", "contain_d", "closeout_d", "onball_d", "rot_d", "post_d", "lanes_d", "nav",
              "create", "burst", "screen_q", "foul_ctrl"):
        setattr(c, k, -4.0)
    c.space = 0.0
    c.reb = replace(c.reb, off_ability=tiny, def_ability=tiny, profile=replace(c.reb.profile, height_cm=150.0))
    return c


def card_for(pid: str, name: str, flat: Mapping[str, float], means: Mapping[str, float], group: str = "wing",
             penalty: float = 0.0) -> Card:
    key = (pid, id(flat), round(penalty, 2), _settings_key())
    entry = _CARD_CACHE.get(key)
    if entry is not None and entry[0] is flat:
        _CARD_CACHE.move_to_end(key)
        return entry[1]
    entry = (flat, build_card(pid, name, flat, means, group, penalty))
    _CARD_CACHE[key] = entry
    _CARD_CACHE.move_to_end(key)
    while len(_CARD_CACHE) > _CARD_CACHE_LIMIT:
        _CARD_CACHE.popitem(last=False)
    return entry[1]


def _settings_key() -> tuple:
    """Cards depend on the module's conversion settings; research fits change them, so the cache keys on them."""
    return (tuple(sorted(USAGE.items())), tuple(sorted(TURNOVER.items())), tuple(sorted(HOOK.items())),
            tuple(sorted(DUNK.items())), tuple(sorted(MENU.items())), tuple(sorted(BLOCKS.items())),
            tuple(sorted(DUNK_BY_KIND.items())), TRANSITION_MAKE_LOGIT, tuple(sorted(FOUL_EXTRA.items())),
            tuple(sorted(TRANS.items())), tuple(sorted(ASSISTS.items())))


def flat_for_player(canonical: Mapping[str, Any], player: Mapping[str, Any]) -> dict[str, float] | None:
    """The player's flattened inputs as the engine currently uses them (development included), or None."""
    from ..ratings_model import effective_inputs
    pid = player.get("id")
    inputs = effective_inputs(canonical, pid) if pid else None
    if not inputs:
        return None
    entry = _FLAT_BY_INPUTS.get(id(inputs))
    if entry is not None and entry[0] is inputs:
        _FLAT_BY_INPUTS.move_to_end(id(inputs))
        return entry[1]
    flat = flatten_inputs(inputs)
    if not all(k in flat for k in _FLAT_REQUIRED):
        flat = None
    if len(_FLAT_BY_INPUTS) >= _FLAT_BY_INPUTS_LIMIT:
        _FLAT_BY_INPUTS.popitem(last=False)
    _FLAT_BY_INPUTS[id(inputs)] = (inputs, flat)
    return flat


def generic_flat(root) -> dict[str, float]:
    """League-median inputs (stand-in for players with no inputs, e.g. replayed players who left the league)."""
    key = ("generic", str(root))
    if key not in _LEAGUE:
        from .game_contexts import GENERIC, league_flat_inputs
        flats = league_flat_inputs(root)
        _LEAGUE[key] = flats[GENERIC]
        _LEAGUE[("means", str(root))] = league_means({k: v for k, v in flats.items() if k != GENERIC})
    return _LEAGUE[key]


def means_for(root) -> dict[str, float]:
    generic_flat(root)
    return _LEAGUE[("means", str(root))]
