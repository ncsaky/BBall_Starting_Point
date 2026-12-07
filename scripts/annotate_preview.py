#!/usr/bin/env python3
"""Put an annotation layer in front of a running game preview.

    python scripts/annotate_preview.py --target 8771 --port 8781 --out <checkout>/output/ui-notes

Open http://localhost:<port>. The page is the same game with a Notes bar: click things or drag boxes, write a
note for each, then "Copy notes" puts the whole batch on the clipboard to paste into a chat. Each note keeps a
screenshot, the HTML and the matching CSS rules. The game's own files are not touched. Standard library only.
"""
from __future__ import annotations

import argparse
import http.client
import json
import queue
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SCRIPT = Path(__file__).with_suffix(".js")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
HOP_HEADERS = {"connection", "keep-alive", "transfer-encoding", "host", "origin", "accept-encoding", "content-length"}
MAX_BODY = 60 * 1024 * 1024


class Notes:
    """The unsent notes (kept on disk, so a reload loses nothing) and the sent batches."""

    def __init__(self, out: Path, port: int) -> None:
        self.out, self.port = out, port
        self.draft = out / "draft"
        self.draft.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.jobs: queue.Queue[str] = queue.Queue()
        threading.Thread(target=self._render_loop, daemon=True).start()

    def all(self) -> list[dict]:
        with self.lock:
            return [json.loads(p.read_text()) for p in sorted(self.draft.glob("*.json"))]

    def path(self, note_id: str, ext: str) -> Path:
        if not re.fullmatch(r"[0-9]{13}-[0-9a-f]{6}", note_id):
            raise ValueError("Unknown note.")
        return self.draft / f"{note_id}.{ext}"

    def add(self, data: dict) -> str:
        note_id = f"{int(time.time() * 1000)}-{secrets.token_hex(3)}"
        snapshot = data.pop("snapshot", "")
        data["id"] = note_id
        with self.lock:
            self.path(note_id, "html").write_text(snapshot)
            self.path(note_id, "json").write_text(json.dumps(data))
        self.jobs.put(note_id)
        return note_id

    def edit(self, note_id: str, text: str) -> None:
        with self.lock:
            path = self.path(note_id, "json")
            path.write_text(json.dumps({**json.loads(path.read_text()), "text": text}))

    def delete(self, note_id: str) -> None:
        with self.lock:
            for ext in ("json", "html", "png"):
                self.path(note_id, ext).unlink(missing_ok=True)

    def crop(self, note: dict) -> dict:
        r, v = note["rect"], note["viewport"]
        w = min(v["w"], max(r["w"] + 240, 760))
        h = min(v["h"], max(r["h"] + 180, 460))
        x = min(max(0, r["x"] + r["w"] / 2 - w / 2), v["w"] - w)
        y = min(max(0, r["y"] + r["h"] / 2 - h / 2), v["h"] - h)
        return {"x": round(x), "y": round(y), "w": round(w), "h": round(h)}

    def shot_page(self, note_id: str) -> str:
        note = json.loads(self.path(note_id, "json").read_text())
        c, r, v = self.crop(note), note["rect"], note["viewport"]
        return (
            "<!doctype html><style>html,body{margin:0;overflow:hidden;background:#fff}iframe,i{position:absolute}"
            "iframe{border:0}i{box-sizing:border-box;border:3px solid #ff2d87;border-radius:3px}</style>"
            f'<iframe src="/__notes/snap/{note_id}" style="left:{-c["x"]}px;top:{-c["y"]}px;width:{v["w"]}px;'
            f'height:{v["h"]}px"></iframe><i style="left:{r["x"] - c["x"] - 4}px;top:{r["y"] - c["y"] - 4}px;'
            f'width:{r["w"] + 8}px;height:{r["h"] + 8}px"></i>'
        )

    def _render_loop(self) -> None:
        while True:
            note_id = self.jobs.get()
            try:
                self._render(note_id)
            except Exception as exc:  # A missing picture must not lose the note.
                print(f"Screenshot failed for {note_id}: {exc}", flush=True)
            finally:
                self.jobs.task_done()

    def _render(self, note_id: str) -> None:
        source = self.path(note_id, "json")
        if not source.exists() or not Path(CHROME).exists():
            return
        c = self.crop(json.loads(source.read_text()))
        scale = min(2.0, max(1.0, 1500 / c["w"]))
        target = self.path(note_id, "png")
        profile = tempfile.mkdtemp(prefix="ui-notes-")
        try:
            process = subprocess.Popen(
                [CHROME, "--headless=new", f"--user-data-dir={profile}", "--no-first-run", "--hide-scrollbars",
                 "--disable-extensions", "--mute-audio", f"--force-device-scale-factor={scale}",
                 f"--window-size={c['w']},{c['h']}", "--timeout=8000", f"--screenshot={target}",
                 f"http://localhost:{self.port}/__notes/shot/{note_id}"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                process.wait(25)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        finally:
            shutil.rmtree(profile, ignore_errors=True)

    def wait_for_pictures(self, seconds: float) -> None:
        deadline = time.time() + seconds
        while self.jobs.unfinished_tasks and time.time() < deadline:
            time.sleep(0.1)

    def send(self) -> dict:
        self.wait_for_pictures(60)
        with self.lock:
            notes = self.all()
            if not notes:
                raise ValueError("There are no notes to copy yet.")
            batch = self.out / time.strftime("batch-%Y%m%d-%H%M%S")
            batch.mkdir()
            lines = ["# UI notes", "", "The pink outline in each screenshot marks what the user selected. The text in"
                     " **bold** is the user's note; the rest is captured from the page for reference.", ""]
            summary = [f"Apply these UI notes. Screenshots, HTML and CSS for each one: {batch / 'notes.md'}", ""]
            for n, note in enumerate(notes, 1):
                picture = self.path(note["id"], "png")
                lines += [f"## Note {n}", "", f"**{note['text']}**", ""]
                if picture.exists():
                    shutil.move(picture, batch / f"{n}.png")
                    lines.append(f"- Screenshot: `{batch / f'{n}.png'}`")
                else:
                    lines.append("- Screenshot: could not be made")
                lines += [f"- Page: {note.get('page', '')}",
                          f"- Window: {note['viewport']['w']}x{note['viewport']['h']}; selected area: {note['rect']}", ""]
                for part in note.get("parts", []):
                    lines += [f"### {part['role']}: `{part['selector']}`", "", "```html", part["html"], "```", "",
                              "```css", part["css"], "```", ""]
                summary.append(f"{n}. {note['text']} [{note.get('label', '')}]")
            (batch / "notes.md").write_text("\n".join(lines))
            for note in notes:
                self.delete(note["id"])
        text = "\n".join(summary)
        (batch / "message.txt").write_text(text)
        copied = False
        if shutil.which("pbcopy"):
            copied = subprocess.run(["pbcopy"], input=text.encode(), env={"LANG": "en_US.UTF-8"}).returncode == 0
        return {"count": len(notes), "copied": copied, "text": text}


class Handler(BaseHTTPRequestHandler):
    notes: Notes
    target: int
    protocol_version = "HTTP/1.0"

    def log_message(self, *args) -> None:
        pass

    def allowed(self) -> bool:
        """Only this computer's own page may use the layer, as with the game server."""
        hosts = {f"{name}:{self.server.server_address[1]}" for name in ("localhost", "127.0.0.1")}
        host, origin = self.headers.get("Host", ""), self.headers.get("Origin")
        return host in hosts and (origin is None or origin == f"http://{host}")

    def reply(self, body: bytes | str, kind: str = "application/json", status: int = 200, **headers: str) -> None:
        body = body.encode() if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(body)

    def handle_any(self) -> None:
        if not self.allowed():
            return self.reply('{"error":"Not allowed."}', status=403)
        try:
            if self.path.startswith("/__notes/"):
                self.notes_request()
            else:
                self.forward()
        except (BrokenPipeError, ConnectionResetError):
            pass

    do_GET = do_POST = do_HEAD = handle_any

    def notes_request(self) -> None:
        route, _, note_id = self.path[len("/__notes/"):].partition("?")[0].partition("/")
        try:
            if self.command == "GET":
                if route == "app.js":
                    return self.reply(SCRIPT.read_bytes(), "text/javascript; charset=utf-8")
                if route == "list":
                    keep = ("id", "text", "label", "page")
                    return self.reply(json.dumps([{k: n.get(k, "") for k in keep} for n in self.notes.all()]))
                if route == "shot":
                    return self.reply(self.notes.shot_page(note_id), "text/html; charset=utf-8")
                if route == "snap":
                    nonce = secrets.token_hex(8)
                    page = self.notes.path(note_id, "html").read_text().replace("__NOTES_NONCE__", nonce)
                    return self.reply(page, "text/html; charset=utf-8",
                                      Content_Security_Policy=f"script-src 'nonce-{nonce}'")
                return self.reply('{"error":"Not found."}', status=404)
            # A custom header cannot be sent by another site's page.
            length = int(self.headers.get("Content-Length") or 0)
            if self.headers.get("X-Notes") != "1" or length > MAX_BODY:
                return self.reply('{"error":"Not allowed."}', status=403)
            data = json.loads(self.rfile.read(length) or b"{}")
            if route == "add":
                result: dict = {"id": self.notes.add(data)}
            elif route == "edit":
                result = {}
                self.notes.edit(data["id"], data["text"])
            elif route == "delete":
                result = {}
                self.notes.delete(data["id"])
            elif route == "send":
                result = self.notes.send()
            else:
                return self.reply('{"error":"Not found."}', status=404)
            self.reply(json.dumps(result))
        except (ValueError, KeyError, OSError) as exc:
            self.reply(json.dumps({"error": str(exc)}), status=400)

    def forward(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP_HEADERS}
        headers["Host"] = f"127.0.0.1:{self.target}"
        if self.headers.get("Origin"):
            headers["Origin"] = f"http://127.0.0.1:{self.target}"
        is_page = self.path.partition("?")[0] in {"/", "/index.html"}
        if is_page:  # Always fetch the page whole, so the Notes script can be added.
            headers = {k: v for k, v in headers.items() if k.lower() not in {"if-none-match", "range"}}
        connection = http.client.HTTPConnection("127.0.0.1", self.target, timeout=900)
        try:
            try:
                connection.request(self.command, self.path, body=body, headers=headers)
                response = connection.getresponse()
            except OSError:
                return self.reply(f"The game preview on port {self.target} is not running.", "text/plain", 502)
            page = None
            if is_page and self.command == "GET" and response.status == 200:
                page = response.read().replace(b"<head>", b'<head><script src="/__notes/app.js"></script>', 1)
            self.send_response(response.status)
            for name, value in response.getheaders():
                if name.lower() in {"connection", "transfer-encoding", "server", "date"}:
                    continue
                if page is not None and name.lower() in {"content-length", "etag"}:
                    continue
                self.send_header(name, value)
            if page is not None:
                self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            if page is not None:
                self.wfile.write(page)
                return
            while chunk := response.read1(64 * 1024):  # Simulation progress arrives piece by piece.
                self.wfile.write(chunk)
                self.wfile.flush()
        finally:
            connection.close()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--target", type=int, default=8771, help="port of the running game preview")
    parser.add_argument("--port", type=int, default=8781)
    parser.add_argument("--out", type=Path, default=Path("output/ui-notes"))
    args = parser.parse_args()
    Handler.target = args.target
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    Handler.notes = Notes(args.out.resolve(), args.port)
    print(f"Notes layer: http://localhost:{args.port} (game preview on {args.target})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
