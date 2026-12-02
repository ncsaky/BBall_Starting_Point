"""One-file problem report for the beta (BETA-HELPERS): the tester's note, the screen details the page gathered, the
recent server log and, if they agree, a full backup of the current save, packed into one ZIP they can send by hand.
Everything stays on the computer; nothing is sent anywhere."""

from __future__ import annotations

import collections
import json
import os
import subprocess
import sys
import threading
import time
import zipfile
from pathlib import Path
from typing import Any

from .diagnostics import diagnostic_runtime

KEEP_REPORTS = 10
MAX_NOTE_CHARS = 3000
MAX_CLIENT_REPORT_BYTES = 200_000
LOG_TAIL_BYTES = 300_000
SERVER_LINES = 400

_recent: collections.deque[str] = collections.deque(maxlen=SERVER_LINES)
_guard = threading.Lock()


def record_server_event(line: str) -> None:
    """Keep the last few server log lines in memory (the game's server only writes them to the terminal)."""
    stamp = time.strftime("%Y-%m-%d %H:%M:%S")
    with _guard:
        _recent.append(f"{stamp} {str(line).rstrip()[:2000]}")


def recent_server_log() -> str:
    with _guard:
        return "\n".join(_recent) + ("\n" if _recent else "")


def reports_dir(save_dir: Path) -> Path:
    data_dir = os.environ.get("NBA_GM_USER_DATA_DIR")
    return (Path(data_dir) / "reports") if data_dir else (Path(save_dir) / "problem-reports")


def _tail(path: Path, limit: int = LOG_TAIL_BYTES) -> bytes:
    try:
        size = path.stat().st_size
        with path.open("rb") as handle:
            if size > limit:
                handle.seek(size - limit)
            return handle.read()
    except OSError:
        return b""


def _note_text(notes: dict[str, Any]) -> str:
    labels = (("summary", "What went wrong"), ("steps", "What I did before it happened"),
              ("expected", "What I expected"), ("actual", "What happened instead"))
    parts = []
    for key, label in labels:
        value = str(notes.get(key) or "").strip()[:MAX_NOTE_CHARS]
        parts.append(f"{label}:\n{value or '(left blank)'}\n")
    return "\n".join(parts)


def _reveal(path: Path) -> None:
    """Show the finished file in Finder or Explorer. Only the packaged app does this, never a developer run or a test."""
    if not getattr(sys, "frozen", False) or os.environ.get("NBA_GM_NO_REVEAL") == "1":
        return
    try:
        if sys.platform == "darwin":
            subprocess.Popen(["open", "-R", str(path)])
        elif sys.platform.startswith("win"):
            subprocess.Popen(["explorer", f"/select,{path}"])
    except OSError:
        pass


def create_problem_report(root: Path, save_dir: Path, payload: dict[str, Any], save_path: Path | None) -> dict[str, Any]:
    from .save_recovery import create_export

    notes = payload.get("notes") if isinstance(payload.get("notes"), dict) else {}
    client = payload.get("client_report")
    client_text = json.dumps(client, indent=2)[:MAX_CLIENT_REPORT_BYTES] if isinstance(client, dict) else ""
    folder = reports_dir(save_dir)
    folder.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    target = folder / f"nba-gm-problem-{stamp}.zip"
    counter = 1
    while target.exists():
        counter += 1
        target = folder / f"nba-gm-problem-{stamp}-{counter}.zip"
    include_save = bool(payload.get("include_save", True)) and save_path is not None and save_path.exists()
    save_status = "No save was open." if save_path is None else "Left out at the tester's request."
    archive_bytes = None
    if include_save:
        try:
            archive_bytes = create_export(save_path)
            save_status = f"Included: {save_path.stem}.nbagm.zip (restore it with Restore Backup on the load screen)."
        except Exception as exc:  # A damaged or huge save must not stop the report; say why it is missing.
            save_status = f"The save could not be packed: {exc}"
    runtime = diagnostic_runtime(Path(root))
    temporary = target.with_name(target.name + ".tmp")
    try:
        with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
            bundle.writestr("note.txt", _note_text(notes) + f"\nSave: {save_status}\nGame version: {runtime.get('version')}\n")
            bundle.writestr("runtime.json", json.dumps(runtime, indent=2))
            if client_text:
                bundle.writestr("screen-details.json", client_text)
            bundle.writestr("server-log-recent.txt", recent_server_log() or "(no server messages yet)\n")
            data_dir = os.environ.get("NBA_GM_USER_DATA_DIR")
            launcher = _tail(Path(data_dir) / "logs" / "launcher.log") if data_dir else b""
            if launcher:
                bundle.writestr("launcher.log", launcher)
            if archive_bytes is not None:
                bundle.writestr(f"save/{save_path.stem}.nbagm.zip", archive_bytes, compress_type=zipfile.ZIP_STORED)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
    for old in sorted(folder.glob("nba-gm-problem-*.zip"), key=lambda item: item.stat().st_mtime, reverse=True)[KEEP_REPORTS:]:
        old.unlink(missing_ok=True)
    _reveal(target)
    return {
        "status": "saved",
        "filename": target.name,
        "folder": str(folder),
        "path": str(target),
        "size": target.stat().st_size,
        "included_save": archive_bytes is not None,
        "save_note": save_status,
    }
