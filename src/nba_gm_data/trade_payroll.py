"""Dollar amounts behind the trade builder's live salary check.

The contract table rounds to tenths of millions. The transaction check uses
unrounded salaries, and only the guaranteed part counts for matching.
"""
from . import transactions as tx
from .cap_ledger import AI_HARD_CAP_ROSTER_FILL, minimum_salary, years_of_service


def builder_payroll(active: dict, team_id: str, players: list[dict]) -> dict:
    season = str(active.get("meta", {}).get("active_season") or tx.CANONICAL_SEASON)
    start = tx.season_start_from_label(season)
    future = [f"{year}-{(year + 1) % 100:02d}" for year in range(start + 1, start + 4)]
    lines = tx.cap_lines_for_season(season)
    human = team_id in (active.get("_human_team_ids") or [])
    triggered = (active.get("triggered_hard_caps") or {}).get(team_id)
    rules = tx.default_transaction_model_config()["salary_matching"]
    # Keep the figures on the player. When he moves to the other side of a
    # two- or multi-team deal that team needs his full salary, not his credit.
    for player in players:
        contract = tx.contract_for_player(active, player["id"])
        player["trade_pay"] = {
            "salary": tx.current_salary(contract),
            "credit": tx.package_matching_credit(active, [player]),
            "charge": tx.player_cap_charge(active, player["id"], season),   # what the aprons and hard caps count
            "future": [tx.contract_salary_for_trade_season(contract, year) for year in future],
            # A minimum contract comes in under its own exception, so it never needs salaries added together.
            "minimum": (tx.current_salary(contract) or 0) <= minimum_salary(season, years_of_service(player, season)),
        }
    return {
        "season": season,
        "payroll": tx.team_current_salary_total(active, team_id),
        # The aprons and hard caps go by this one: cap charges and qualifying offers still out (tx.team_apron_total).
        "apron": tx.team_apron_total(active, team_id),
        "offers": tx.offers_total(active, team_id),
        "tax": lines["tax_line"],
        "hard": lines["hard_cap"],
        "second": lines["second_apron"],
        "cap": lines["salary_cap"],
        "slack": tx.APRON_SLACK,
        "triggered": float(triggered) if triggered else None,
        "minimum": rules.get("minimum_roster", 12),
        "maximum": None if human else rules.get("temporary_hard_maximum", 24),
        "floor": rules["salary_floor"],
        "multiplier": rules["incoming_multiplier"],
        "plus": min(rules["incoming_plus"], 5_000_000),
        "reserve": None if human or not triggered else {
            "places": AI_HARD_CAP_ROSTER_FILL,
            "salary": minimum_salary(season, 0),
            "active": sum(p.get("team_id") == team_id and not p.get("_inactive_player")
                          for p in active["players"]),
        },
        "unresolved": any(row.get("salary") is None
                          for item in active.get("waived_salary_obligations", []) if item["team_id"] == team_id
                          for row in item["seasons"] if row["season"] >= season),
        "future": [
            {"season": year, "payroll": tx.team_salary_total_for_season(active, team_id, year),
             "hard": tx.cap_lines_for_season(year)["hard_cap"]}
            for year in future
        ],
    }
