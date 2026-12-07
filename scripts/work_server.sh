#!/bin/sh
# The work server: the game from this checkout (port 8765) with the annotation layer in front (port 8781).
# Open http://localhost:8781. Saves: output/saves-work. Notes: output/ui-notes.
# The finished game ("final", port 8766) runs from ../BBall_final; scripts/update_final.sh moves it to main.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PY="$ROOT/.venv/bin/python"
mkdir -p "$ROOT/output/saves-work"
PYTHONPATH="$ROOT/src" "$PY" -m nba_gm_data.app_server --root "$ROOT" --save-dir "$ROOT/output/saves-work" --port 8765 &
GAME=$!
trap 'kill $GAME 2>/dev/null' EXIT INT TERM
exec_status=0
"$PY" "$ROOT/scripts/annotate_preview.py" --target 8765 --port 8781 --out "$ROOT/output/ui-notes" || exec_status=$?
exit $exec_status
