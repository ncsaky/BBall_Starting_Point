#!/bin/sh
# Double-click in Finder to view the work game's trades. Closing this window leaves the game running.
set -eu
cd "$(dirname "$0")/.."
if curl -fsS --max-time 2 http://127.0.0.1:8793/tree.svg 2>/dev/null | grep -q 'Trade Trees'; then
  open http://127.0.0.1:8793/
else
  PYTHONPATH=src exec .venv/bin/python -m nba_gm_data.trade_trees_server --open
fi
