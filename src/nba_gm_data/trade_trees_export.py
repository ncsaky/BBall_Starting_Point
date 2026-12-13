"""Create one portable, interactive edition from the saved careers, with no web server."""
from __future__ import annotations

import base64
import json
import mimetypes
from pathlib import Path

from .trade_trees import read_forest
from .trade_trees_server import ASSETS, UI, games, universe_at


def _image(path):
    mime = mimetypes.guess_type(path)[0] or "image/avif"
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def render(forests):
    artwork = {}
    for forest in forests.values():
        for team in forest["teams"]:
            for name in (f"team_logos/{team}.png", f"arenas/{team}.jpg"):
                if name not in artwork and (ASSETS / name).is_file():
                    artwork[name] = _image(ASSETS / name)
        for deal in forest["deals"].values():
            for side in deal["sides"].values():
                for item in side["got"] + side["sent"]:
                    face = (item.get("draft") or item).get("face") or ""
                    if face.startswith("/assets/headshots/"):
                        name = face.removeprefix("/assets/")
                        path = (ASSETS / name).resolve()
                        if (name not in artwork and path.is_relative_to(ASSETS / "headshots")
                                and path.is_file() and path.suffix in {".avif", ".png", ".jpg"}):
                            artwork[name] = _image(path)
    page = (UI / "index.html").read_text().replace("tree.svg", _image(UI / "tree.svg"))
    style = (UI / "trees.css").read_text()
    script = (UI / "trees.js").read_text()
    data = json.dumps(dict(careers=forests, images=artwork), separators=(",", ":")).replace("<", "\\u003c")
    page = page.replace('<link rel="stylesheet" href="trees.css">', f"<style>{style}</style>")
    page = page.replace('<script src="trees.js" defer></script>', "")
    return page.replace("</body>", f"<script>window.edition={data};\n{script}</script></body>")


def export(root, folder):
    universe = universe_at(root)
    careers = {p.stem: read_forest(p, universe) for p in games(folder)}
    destination = root / "output/Trade-Trees.html"
    destination.parent.mkdir(exist_ok=True)
    temp = destination.with_suffix(".tmp")
    temp.write_text(render(careers))
    temp.replace(destination)
    return destination


if __name__ == "__main__":
    print(export(Path.cwd(), Path("output/saves-work")))
