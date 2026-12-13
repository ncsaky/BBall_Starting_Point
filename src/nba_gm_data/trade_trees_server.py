"""Local, GET-only companion to NBA GM. Serves projections, never save files."""
from __future__ import annotations

import argparse
import json
import mimetypes
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .trade_trees import read_forest

HERE = Path(__file__).resolve().parent
UI = HERE / "trade_trees_ui"
ASSETS = HERE / "gui" / "assets"


def games(folder):
    files = [p for p in folder.glob("*.json") if p.is_file() and not p.is_symlink()]
    return sorted(files, key=lambda p: p.stat().st_mtime_ns, reverse=True)


def version(path):
    stat = path.stat()
    return f"{stat.st_ino}-{stat.st_mtime_ns}-{stat.st_size}"


def universe_at(root):
    data = json.loads((root / "data/canonical/universe_2026_27_offseason.json").read_bytes())
    return {k: data[k] for k in ("teams", "players")}


class Viewer(BaseHTTPRequestHandler):
    def reply(self, data, content_type="application/json", code=200):
        if not isinstance(data, bytes):
            data = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store" if content_type == "application/json" else "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "img-src 'self' https://a.espncdn.com data:; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        port = self.server.server_port
        if self.headers.get("Host") not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            return self.reply({}, code=403)
        path = urlsplit(self.path).path
        try:
            if path == "/careers":
                return self.reply([dict(name=p.stem, version=version(p)) for p in games(self.server.folder)])
            if path.startswith("/career/"):
                for p in games(self.server.folder):
                    if unquote(path) == "/career/" + p.stem:
                        stamp = version(p)
                        result = read_forest(p, self.server.universe)
                        if version(p) != stamp:
                            return self.reply({}, code=409)
                        return self.reply(dict(result, version=stamp))
            if path in ("/", "/trees.css", "/trees.js", "/tree.svg"):
                file = UI / (path[1:] or "index.html")
            elif path.startswith(("/assets/arenas/", "/assets/team_logos/", "/assets/headshots/")):
                file = (ASSETS / path.removeprefix("/assets/")).resolve()
                if not file.is_relative_to(ASSETS) or file.suffix not in {".png", ".avif", ".jpg"}:
                    return self.reply({}, code=404)
            else:
                return self.reply({}, code=404)
            if not file.is_file():
                return self.reply({}, code=404)
            self.reply(file.read_bytes(), mimetypes.guess_type(file)[0] or "image/avif")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (ValueError, KeyError, OSError, TypeError):
            self.reply({}, code=409)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save-dir", type=Path, default=Path("output/saves-work"))
    parser.add_argument("--port", type=int, default=8793)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Viewer)
    except OSError:
        if not args.open:
            raise
        # No port available. The launcher can still build an up-to-date edition.
        from .trade_trees_export import export
        print("Live refresh unavailable. Opening a new snapshot instead.", flush=True)
        webbrowser.open(export(Path.cwd(), args.save_dir).as_uri())
        return
    with server:
        server.folder = args.save_dir.resolve()
        server.universe = universe_at(Path.cwd())
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"Trade Trees • {url}", flush=True)
        if args.open:
            webbrowser.open(url)
        server.serve_forever()


if __name__ == "__main__":
    main()
