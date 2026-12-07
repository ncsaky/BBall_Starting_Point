#!/bin/sh
# Move the finished-game copy (../BBall_final, served on port 8766) to the latest main, then restart its server.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FINAL="$(dirname "$ROOT")/BBall_final"
git -C "$ROOT" fetch -q origin main
if [ -d "$FINAL" ]; then git -C "$FINAL" checkout -q --detach origin/main; else git -C "$ROOT" worktree add -q --detach "$FINAL" origin/main; fi
git -C "$FINAL" log -1 --format='final is now at %h %s'
