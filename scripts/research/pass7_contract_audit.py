"""PASS7 contract audit (investigation only, nothing is changed): how Cason Wallace's and Tyrese Haliburton's June 2035
re-signing asks were priced. Reads a COPY of the June 28, 2035 playtest save. Run:
PYTHONPATH=src python scripts/research/pass7_contract_audit.py"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from loyalty_1215 import load_league
from nba_gm_data import contract_ai as C
from nba_gm_data.sim import player_feature_vector

BASE = "output/pass7/saves/p7_jun28.json"
canonical, save, active = load_league(BASE)
from nba_gm_data.contract_ai import with_extension_context
active = with_extension_context(active)
by = {p["name"]: p for p in active["players"]}
season = "2035-36"
config = C.default_contract_market_config()
vals = {v["player_id"]: v for v in active["player_asset_valuations"]}
rank = {pid: i + 1 for i, (pid, _v) in enumerate(sorted(vals.items(), key=lambda kv: -float(kv[1]["on_court_value"])))}
for name in ("Cason Wallace", "Tyrese Haliburton"):
    p = by[name]
    pid = p["id"]
    v = vals[pid]
    print("=" * 70, "\n", name, "age", p.get("age"), "pos", p.get("position"), "team", p.get("team_id"), "minutes_projection", p.get("minutes_projection"))
    print(" valuation: player_value %.1f  on_court %.1f  role_scarcity %.1f  playoff %.1f  portability %.1f  upside %.1f  health_risk %.1f" % tuple(float(v.get(k) or 0) for k in ("player_value", "on_court_value", "role_scarcity", "playoff_value", "portability", "development_upside", "health_risk")))
    print(" league rank by on-court value:", rank.get(pid), "of", len(rank))
    quote = C.contract_model_quote(active, p, season)
    print(" quote: tier", quote["tier"], "uncapped %.1f  max %.1f  rank %s" % (quote["uncapped"], quote["maximum"], quote["rank"]))
    print(" contract now:", C.contract_for_player(active, pid) and {k: v2 for k, v2 in C.contract_for_player(active, pid).items() if k in ("seasons", "years", "aav")})
    feats = player_feature_vector(active, C.market_pricing_player(p, v), include_spatial=False).features
    base_tier = C.contract_role_tier(C.market_pricing_player(p, v), v, feats)
    print(" role tier before the market's re-labelling:", base_tier, "| usage", feats.get("usage"), "shot_creation", feats.get("shot_creation"))
    pool = C.contract_comp_pool(active)
    ids, summary = C.contract_comps(active, p, v, base_tier, prepared_pool=pool)
    print(" contract-model comparables (8 nearest by value, on-court, age, minutes):", summary)
    names = {q["id"]: q for q in active["players"]}
    for oid in ids:
        q = names[oid]; ov = vals[oid]
        print("    %-24s age %-4s val %.1f oc %.1f min %.1f  salary $%.1fM" % (q["name"], q.get("age"), ov["player_value"], ov["on_court_value"], float(q.get("minutes_projection") or 0), (C.current_salary(C.contract_for_player(active, oid)) or 0) / 1e6))
    print(" standing prices (role, free-agent ask):", C._extension_standing_prices(active, p, season, save))
    print(" open market price:", C.open_market_price_millions(active, p, season, save))
    print(" star standing:", C.quote_star_standing(quote, save, season), "| standing floor:", C.standing_floor_millions(quote))
    ext = C.extension_price(active, p, C.contract_for_player(active, pid), season, "veteran", save=save, team_id=p.get("team_id"))
    print(" extension_price now:", {k: ext[k] for k in ext if not isinstance(ext[k], (dict, list))})
