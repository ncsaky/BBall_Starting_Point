"""Trade help on the page (PASS2-1213, second priority): "Find pick years" and "Send <player> elsewhere".

Both are read-only previews. Nothing is offered, written or executed here: the page shows the proposals, and "Use
this" puts one into the Trade Builder, where it is asked and accepted like any deal the GM builds (the same
``evaluate_trade`` and ``apply_trade_candidate`` checks, including the inbox competition and a GM's asking price
where those apply). A proposal that has gone stale fails there with the game's own reason and changes nothing.

Costs and returns are shown by league value (how the rest of the league prices a pick or player) with each pick's
likely range. Washington, the user's team, has no front office of its own: the GM is the user.
"""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from typing import Any


def _short(label) -> str:
    """A pick or player label on one line, without the "(own pick)" note (a pick is its own team's unless it says)."""
    return str(label or "").split("\n")[0].replace(" (own pick)", "").strip()


def trade_help_action(action: str, canonical: dict[str, Any], save_path: Path, payload: dict[str, Any]) -> dict[str, Any]:
    from .app_actions import AppActionError, dashboard_read_context, transaction_read_active
    # The league the page's other trade reads share, built once per save revision (reading the whole save again
    # cost 1.5-2.5 s a click on a five-season career). The searches only read it.
    context = dashboard_read_context(canonical, save_path)
    save = context["save"]
    user_id = (save.get("meta") or {}).get("user_team_id")
    if not user_id:
        raise AppActionError("Trade help needs a team you control.")
    active = transaction_read_active(context)
    day = str((save.get("state") or {}).get("current_date") or (active.get("meta") or {}).get("current_date") or "")
    if action == "trade_help_check":
        # "Use this" asks first whether the proposal still stands, so a stale one says what moved and loads nothing.
        from .trade_pick_years import moved_asset
        legs = [{"from_team_id": _team_ref(active, leg.get("from_team_id")), "assets": [_asset(a) for a in leg.get("assets") or []]}
                for leg in payload.get("legs") or []]
        if not legs:
            raise AppActionError("Trade help needs a deal.")
        text = moved_asset(active, legs)
        return {"fresh": not text, "text": text}
    deal = deal_from_payload(active, payload, day)
    if not deal["proposal"].get("transfers") and not deal["proposal"].get("from_assets") and not deal["proposal"].get("to_assets"):
        raise AppActionError("Trade help needs a deal.")
    try:
        if action == "trade_pick_years":
            return pick_years_view(active, deal, user_id, day)
        if action == "trade_redirect":
            player_id = str(payload.get("player_id") or "")
            if not player_id:
                raise AppActionError("Say which player to send elsewhere.")
            return redirect_view(active, deal, user_id, player_id, day)
    except (KeyError, TypeError) as exc:  # a deal the page sent in a shape the search can't read
        raise AppActionError(f"This deal can't be read: {exc}") from exc
    raise AppActionError(f"Unknown trade help action: {action}")


def _team_ref(canonical: dict[str, Any], ref: Any) -> str:
    """A team id from what the page sends (an id or an abbreviation)."""
    text = str(ref or "")
    teams = canonical.get("teams") or []
    if any(t.get("id") == text for t in teams):
        return text
    found = next((t["id"] for t in teams if str(t.get("abbrev") or "").upper() == text.upper()), None)
    return found or text


def _asset(spec: dict[str, Any]) -> dict[str, Any]:
    return {"kind": str(spec.get("kind") or "player"), "id": str(spec.get("id") or spec.get("value") or "")}


def deal_from_payload(canonical: dict[str, Any], payload: dict[str, Any], day: str) -> dict[str, Any]:
    """The deal on the table as the engines read it: from the builder (``transfers`` or from/to assets, with
    ``pick_rules``) or from an offer or counter (``candidate`` with its ``proposal``)."""
    source = payload.get("candidate") if isinstance(payload.get("candidate"), dict) else payload
    proposal = source.get("proposal") if isinstance(source.get("proposal"), dict) else source
    rules = deepcopy(source.get("ui_pick_rules") or payload.get("pick_rules") or source.get("pick_rules") or [])
    if proposal.get("transfers"):
        legs = [{"from_team_id": _team_ref(canonical, leg.get("from_team_id")),
                 "to_team_id": _team_ref(canonical, leg.get("to_team_id")),
                 "assets": [_asset(a) for a in leg.get("assets") or []]} for leg in proposal["transfers"]]
        return {"proposal": {"transfers": legs, "date": day}, "ui_pick_rules": rules}
    from_team = _team_ref(canonical, proposal.get("from_team_id") or proposal.get("from_team"))
    to_team = _team_ref(canonical, proposal.get("to_team_id") or proposal.get("to_team"))
    return {"proposal": {"from_team_id": from_team, "to_team_id": to_team, "date": day,
                         "from_assets": [_asset(a) for a in proposal.get("from_assets") or []],
                         "to_assets": [_asset(a) for a in proposal.get("to_assets") or []]},
            "ui_pick_rules": rules}


def _pick_row(row: dict[str, Any]) -> dict[str, Any]:
    """A pick's likely range, in words the page shows as is."""
    out = {"label": _short(row.get("label")), "season": row.get("season"), "round": row.get("round")}
    if row.get("known"):
        out["range_text"] = f"pick {row['expected_pick']}"
    elif row.get("range"):
        low, high = row["range"]
        out["range_text"] = f"likely #{low}-{high}"
    else:
        out["range_text"] = "too far out to say"
    if row.get("chance_top_10") is not None:
        out["top_10"] = row["chance_top_10"]
    return out


def _team_answers(rows: list[dict[str, Any]], user_id: str) -> list[dict[str, Any]]:
    return [{"team": r["team"], "accepted": r["accepted"], "margin": round(r["net"] - r["needs"], 1)}
            for r in rows if r.get("team_id") != user_id]


def pick_years_view(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, day: str) -> dict[str, Any]:
    from .trade_pick_years import find_pick_years
    result = find_pick_years(canonical, deal, user_id, date=day)
    original = result.get("original") or {}
    view = {"status": result["status"], "text": result.get("text") or "",
            "original": {"accepted": original.get("accepted"), "cost": original.get("cost"),
                         "refusals": [{"team": r.get("team"), "margin": round(r["net"] - r["needs"], 1) if "net" in r else None,
                                       "reasons": r.get("reasons") or []} for r in original.get("refusals") or []]},
            "proposals": [], "search": _search(result)}
    for proposal in result.get("proposals") or []:
        view["proposals"].append({
            "summary": proposal["summary"],
            "changes": [{"team": c["team"], "out": _short(c["out_label"]),
                         "in": _short(c["in_label"]) if c.get("in_label") else None}
                        for c in proposal["changes"]],
            "cost": proposal["cost"], "cost_change": proposal["cost_change"], "edits": proposal["edits"],
            "picks": [_pick_row(row) for row in proposal["exposure"]],
            "teams": _team_answers(proposal["teams"], user_id),
            "legs": proposal["legs"], "pick_rules": proposal["pick_rules"],
        })
    return view


def _money(value: float) -> str:
    return f"{'+' if value > 0 else '−' if value < 0 else ''}${abs(value) / 1e6:.1f}M"


# Why a team said no, as the page's short labels (the search's own sentence wording stays in trade_redirect._why).
_NO_REASON = {"over_tax": "Over the tax", "nothing_to_send": "Nothing small to send back",
              "turned_down": "No, even with your picks", "too_dear": "Asks more than your picks cover",
              "partner_balks": "The original partner says no"}


def redirect_view(canonical: dict[str, Any], deal: dict[str, Any], user_id: str, player_id: str, day: str) -> dict[str, Any]:
    from .trade_redirect import find_redirects, _why
    from .trade_pick_years import exposure
    result = find_redirects(canonical, deal, user_id, player_id, date=day)
    view = {"status": result["status"], "text": result.get("text") or "", "player": result.get("player"),
            "from_team": result.get("from_team"), "routes": [], "search": _search(result)}
    original = (result.get("original") or {}).get("user") or {}
    # Payroll and roster are the whole deal's effect on the GM's team (what the builder shows once it is loaded);
    # the offer as it stands is listed first, so the relief reads straight off the column.
    view["original"] = {"roster_after": original.get("roster_after"),
                        "net_salary": original.get("net_salary"), "net_salary_next": original.get("net_salary_next"),
                        "salary_text": _money(original.get("net_salary") or 0),
                        "salary_next_text": _money(original.get("net_salary_next") or 0)}
    for route in result.get("routes") or []:
        user = route["user"]
        view["routes"].append({
            "group": route["group"], "kind": route["kind"], "team": route["team"],
            "returns": [{"label": _short(r["label"]), "kind": r["kind"], "league_value": r["league_value"]} for r in route["returns"]],
            "cost": [{"label": _short(c["label"]), "league_value": c["league_value"]} for c in route["cost"]],
            "cost_picks": [_pick_row(row) for row in route["cost_exposure"]],
            "return_picks": [_pick_row(exposure(canonical, r["id"])) for r in route["returns"] if r["kind"] == "pick"],
            "salary_change": route["salary_change"], "salary_change_next": route["salary_change_next"],
            "net_salary": user["net_salary"], "net_salary_next": user["net_salary_next"],
            "salary_text": _money(user["net_salary"]), "salary_next_text": _money(user["net_salary_next"]),
            "roster_after": user["roster_after"], "roster_change": route["roster_change"],
            "legs": route["legs"], "pick_rules": route["pick_rules"],
        })
    view["no_suitor"] = [{"reason": _NO_REASON.get(reason) or _why(reason), "teams": list(dict.fromkeys(teams))}
                         for reason, teams in (result.get("no_suitor") or {}).items() if teams]
    if result["status"] == "none":  # the reasons are listed under it
        view["text"] = f"No team takes {result.get('player') or 'him'} in this deal."
    return view


def _search(result: dict[str, Any]) -> dict[str, Any]:
    search = result.get("search") or {}
    return {"limited": bool(search.get("limited")), "notes": list(search.get("notes") or []),
            "seconds": search.get("seconds")}
