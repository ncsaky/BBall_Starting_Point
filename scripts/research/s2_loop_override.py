"""Run any script with Stage 2 LOOP overrides (research before/after runs on one checkout).

    PYTHONPATH=src .venv/bin/python scripts/research/s2_loop_override.py k_lead_generated=.007 -- \
        scripts/season_almanac_run.py --engine stage2 --out output/x
"""
import runpy, sys
i = sys.argv.index("--")
from nba_gm_data.stage2 import game as G
for a in sys.argv[1:i]:
    k, v = a.split("="); G.LOOP[k] = float(v)
sys.argv = sys.argv[i + 1:]
runpy.run_path(sys.argv[0], run_name="__main__")
