"""What a computer front office does about its window (TEAM-FIT step 4, the strategy layer; user 2026-11-30/12-01).

The window label says where a team is going (contending, on the rise, middle, past its peak, rebuilding). The strategy
says what the front office does about it. From the user's direction:

- **Past its peak is not selling.** A falling team chooses: push back into contention *now* (a still-elite star with
  few years left: Golden State with Curry; buys for this season and next, pays in picks and young players), push back
  *patiently* (its best players are in their prime: upgrade around them without spending the future), retool (move
  some aging pieces, keep the core that still has years), or rebuild (sell veterans for picks and young players).
- **The middle is not a place to stay.** A middle team pushes up for a while and tears down if it doesn't work. How
  long it keeps pushing is its patience clock: the front office's patience, a young star who buys time, and a star who
  may walk (unhappy, contract ending) who shortens it, and may be sold for value before he leaves.
- **Rebuilding is not tanking.** A rebuilding team develops its young players and tries to improve each year (the game
  has no rule that loses on purpose; the flatter lottery gives no reason to).
- **Franchise icons stay** (team_planning.franchise_icon_kept) whatever the strategy.
- **Last season's results don't set the strategy** (user 2026-12-07: "we don't blanket-wide want teams being called
  contenders just because they performed well last year": injuries, aging and retirements change a team). A
  champion's core is protected by the title promise instead (team_planning.title_commitment_end; a new league records
  the real 2025-26 champion, team_planning.real_title_outcome).

The plan stores the strategy and its reason (team_planning.refresh_team_plans). A computer team past its peak or in
the middle takes the trade AI's phase from it (STRATEGY_PHASE, transactions.build_team_strategic_states, user
2026-12-01: "Wire them in"); its sell pick follows it too (a team pushing back in sells nobody; an aging or departing
star it would rather trade is put up first).
"""
from __future__ import annotations

from typing import Any

STRATEGIES = ("contend", "build_up", "push_now", "push_patient", "push_up", "retool", "rebuild")
WORDS = {"contend": "contend", "build_up": "build toward its window", "push_now": "push back in now",
         "push_patient": "push back in patiently", "push_up": "push up out of the middle", "retool": "retool",
         "rebuild": "rebuild"}

# The trade AI's phase each strategy uses.
STRATEGY_PHASE = {"contend": "contending", "build_up": "developing", "push_now": "contending",
                  "push_patient": "developing", "push_up": "developing", "retool": "retooling", "rebuild": "rebuilding"}

STAR_PRIME_AGE = 30          # a middle team out of patience keeps building around a star this age or younger
YOUNG_STAR_AGE = 27          # a young star buys a middle team an extra season
MIDDLE_BASE_SEASONS = 2      # seasons a middle team keeps pushing up before it tears down
PATIENT_OFFICE = 65          # front-office patience at or above: one more season; at or below IMPATIENT_OFFICE: one less
IMPATIENT_OFFICE = 35
URGENT_OFFICE = 65           # urgency at or above: a falling team with an aging star pushes now rather than retooling
URGENT_RETOOL = 50           # urgency at or above: a falling team with two or more core-for-now players retools, not rebuilds
CORE_TIERS = ("long_term_core", "core_for_now", "rising")


def middle_seasons(middle_since: str | None, season: str) -> int:
    """Full seasons a team has already spent in the middle (0 in its first)."""
    try:
        return max(0, int(str(season)[:4]) - int(str(middle_since)[:4])) if middle_since else 0
    except ValueError:
        return 0


def choose_strategy(info: dict[str, Any]) -> tuple[str, str, dict[str, Any]]:
    """(strategy, reason in plain words, details). ``info``:

    - window: the projected window (peak, entering, middle, exiting, rebuilding); last_push: contends this season only;
    - best: the team's best player by importance {name, age, tier, star (top-30 player), unhappy, years_left} or None;
    - tiers: {tier: count} for the team's players; urgency, patience: front-office traits (0-100, 50 typical);
    - seasons_in_middle: full seasons already spent in the middle."""
    window = str(info.get("window") or "middle")
    best = info.get("best") or {}
    tiers = info.get("tiers") or {}
    urgency = float(info.get("urgency") or 50.0)
    patience = float(info.get("patience") or 50.0)
    star = bool(best.get("star"))
    name = str(best.get("name") or "its best player")
    age = float(best.get("age") or 30.0)
    walking = bool(best.get("unhappy")) and int(best.get("years_left") or 0) <= 1
    # A franchise icon or cornerstone (TRADE-USER-FREEDOM, user 2026-12-06) is not named for sale unless he has asked
    # out or this is the rare season his owner would listen (team_planning.owner_listens; team_inputs sets it).
    sellable = not best.get("protected")
    long_core = int(tiers.get("long_term_core", 0))
    young = long_core + int(tiers.get("rising", 0))
    details: dict[str, Any] = {}

    if window == "peak":
        return "contend", "a title contender: it adds to the roster to win now", details
    if window == "entering":
        return "build_up", "on the rise: it grows its core and adds selectively", details
    if window == "rebuilding":
        if star and walking and sellable:
            return "rebuild", f"rebuilding; {name} may leave, so it listens to offers for him", {"sell_star": True}
        if best.get("tier") == "core_for_now" and sellable:
            return "rebuild", (f"rebuilding: it develops its young players and would trade {name} for young players "
                               "and picks"), {"sell_star": True}
        return "rebuild", "rebuilding: it develops its young players and tries to improve each year", details
    if window == "exiting":
        if info.get("last_push"):
            return "push_now", f"a contender this season only: a last push with {name}", details
        if star and best.get("tier") == "core_for_now" and urgency >= URGENT_OFFICE:
            return "push_now", f"{name} still has a few good years and the front office won't wait", details
        if star and best.get("tier") == "long_term_core":
            # The tier already says he lasts through the projection (Jokic at 31 included).
            return "push_patient", f"{name} still has years at his best: it upgrades around him without spending the future", details
        if young:
            return "retool", "past its peak: it moves some aging pieces and keeps the core that still has years", details
        if int(tiers.get("core_for_now", 0)) >= 2 and urgency >= URGENT_RETOOL:
            return "retool", "past its peak, but the front office won't tear it down: it swaps aging pieces for younger ones", details
        return "rebuild", "past its peak with no core that lasts: it sells veterans for picks and young players", details
    # The middle: push up for a while, then tear down.
    clock = MIDDLE_BASE_SEASONS
    if patience >= PATIENT_OFFICE:
        clock += 1
    elif patience <= IMPATIENT_OFFICE:
        clock -= 1
    if star and age <= YOUNG_STAR_AGE and best.get("tier") in ("long_term_core", "rising"):
        clock += 1
    if star and walking:
        clock -= 1
        if sellable:
            details["sell_star"] = True
    used = int(info.get("seasons_in_middle") or 0)
    details.update(clock=clock, used=used, left=max(0, clock - used))
    if used < clock:
        left = clock - used
        reason = f"stuck in the middle: it pushes up for {left} more season{'s' if left != 1 else ''}"
        if details.get("sell_star"):
            reason += f"; {name} may leave, so it would rather trade him than lose him for nothing"
        return "push_up", reason, details
    if star and age <= STAR_PRIME_AGE and long_core:
        return "push_patient", f"out of patience with the middle, but {name} is in his prime: it keeps building around him", details
    if young:
        return "retool", "out of patience with the middle: it retools around its younger core", details
    return "rebuild", "out of patience with the middle: it tears down and rebuilds", details


def team_inputs(active: dict[str, Any], save: dict[str, Any], state: dict[str, Any], values: dict[str, dict[str, Any]],
                previous: dict[str, Any], star_line: float, last_rounds: int = 0,
                traits: dict[str, Any] | None = None, context: dict[str, Any] | None = None) -> dict[str, Any]:
    """choose_strategy's inputs for one team from the league, its strategy record, the valuations and its last plan."""
    from .front_office import office
    tid = state["team_id"]
    tiers = state.get("importance_tiers") or {}
    counts: dict[str, int] = {}
    for tier in tiers.values():
        counts[tier] = counts.get(tier, 0) + 1
    players = {p["id"]: p for p in active.get("players", []) if p.get("team_id") == tid}
    ranked = sorted((pid for pid in players if tiers.get(pid) in CORE_TIERS),
                    key=lambda pid: (-float((values.get(pid) or {}).get("on_court_value") or 0.0), pid))
    if not ranked:
        ranked = sorted(players, key=lambda pid: (-float((values.get(pid) or {}).get("on_court_value") or 0.0), pid))
    best = None
    if ranked:
        pid = ranked[0]
        player = players[pid]
        value = float((values.get(pid) or {}).get("on_court_value") or 0.0)
        best = {"id": pid, "name": player.get("name"), "age": float(player.get("display_age", player.get("age")) or 27.0),
                "tier": tiers.get(pid), "star": value >= star_line, "unhappy": _unhappy(save, pid),
                "protected": protected_player(active, context or active, tid, pid),
                "years_left": _years_left(active, pid, str((active.get("meta") or {}).get("season") or ""))}
    traits = traits or office(active, tid) or {}
    season = str((save.get("meta") or {}).get("season") or (active.get("meta") or {}).get("season") or "")
    return {"window": state.get("projected_window") or state.get("window_phase"), "last_push": bool(state.get("last_push")),
            "best": best, "tiers": counts, "urgency": traits.get("urgency"), "patience": traits.get("patience"),
            "seasons_in_middle": middle_seasons(previous.get("middle_since"), season), "season": season,
            "last_rounds": int(last_rounds or 0)}


def protected_player(active: dict[str, Any], context: dict[str, Any], team_id: str, player_id: str) -> bool:
    """A franchise icon or cornerstone his team won't trade this season: he has not asked out, and this is not the
    rare season his owner would listen to a historic offer (TRADE-USER-FREEDOM's rules)."""
    try:
        from .team_planning import asked_out, franchise_icon_kept, owner_listens
        from .trade_stars import is_cornerstone
        player = next((p for p in context.get("players", []) if p.get("id") == player_id), None)
        protected = franchise_icon_kept(active, team_id, player_id) or bool(player and is_cornerstone(context, player))
        return bool(protected) and not (asked_out(active, player_id) or owner_listens(active, team_id, player_id))
    except Exception:   # a league without valuations or the planning save view (test fixtures)
        return False


def _unhappy(save: dict[str, Any], player_id: str) -> bool:
    try:
        from .player_people import mood_word
        return mood_word(save, player_id) not in ("Happy", "Fine")
    except Exception:   # a league without the people store
        return False


def _years_left(active: dict[str, Any], player_id: str, season: str) -> int:
    contract = next((c for c in active.get("contracts", []) if c.get("player_id") == player_id), None) or {}
    seasons = [str(r.get("season") or "") for r in contract.get("seasons") or []]
    return sum(1 for s in seasons if s >= season) if season else len(seasons)
