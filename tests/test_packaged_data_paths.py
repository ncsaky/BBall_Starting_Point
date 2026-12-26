"""The packaged app keeps its data in a `game` folder, not beside the code. A module that works out the data folder from
its own location finds it in a checkout but not in a package, where it silently falls back to simpler rules."""

import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "src/nba_gm_data"
# Mac and Windows ship the same data; the Windows recipe loads without the Mac packaging tools.
spec = importlib.util.spec_from_file_location("windows_build_paths", ROOT / "packaging/windows/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

# Runs inside the imitation package: loads each file the way the game does and reports what came back, plus every
# lookup under a `data` folder outside `game`.
PROBE = r"""
import json, os, sys
from pathlib import Path
frameworks = Path(sys.argv[1])
sys.path.insert(0, str(frameworks))
sys.frozen, sys._MEIPASS = True, str(frameworks)
stray = set()
def note(path):
    text = str(path)
    if text.startswith((str(frameworks.parent / "data"), str(frameworks / "data"))):
        stray.add(text)
sys.addaudithook(lambda event, args: note(args[0]) if event == "open" and isinstance(args[0], (str, os.PathLike)) else None)
for name in ("exists", "is_file"):
    def wrap(original):
        def check(self, *args, **kwargs):
            note(self)
            return original(self, *args, **kwargs)
        return check
    setattr(Path, name, wrap(getattr(Path, name)))

from nba_gm_data import (baselines, health, impact_value, injury_model, lineup_fit, ratings_model, rest_model,
                         season_slides, spatial)
from nba_gm_data.resource_paths import game_resource_root
impact_value.orb_per75(50.0)
found = {
    "player impact": bool(impact_value.load_fit()),
    "offensive rebounding": len(impact_value._ORB_KNOTS) > 2,
    "lineup fit": lineup_fit.fit_coefficients(lineup_fit.FIT_PATH)["version"] != "none",
    "injury model": bool(injury_model._load(str(injury_model._PACKAGE_ROOT / injury_model.MODEL_FILE))),
    "development spread": bool(ratings_model._spread_table()),
    "tendency scale": bool(ratings_model._scale_map(None)),
    "arenas and travel": bool(rest_model.arenas()),
    "last real season": bool(season_slides.real_season_summary()),
    "baselines": baselines.DIRECTORY.is_dir(),
    "shot zones": spatial.OFFICIAL_SPATIAL_PRIORS_FILE.is_file(),
    "opening-night injuries": bool(health.load_opening_night_list("/nowhere", "2026-27")),
}
print(json.dumps({"root": str(game_resource_root()), "found": found, "stray": sorted(stray)}))
"""


class PackagedDataPathTests(unittest.TestCase):
    def test_no_module_finds_data_from_its_own_location(self):
        pattern = re.compile(r"__file__\s*\)(\.resolve\(\)|\.absolute\(\))?(\.parents\[[1-9]\]|\.parent\.parent)")
        offenders = [f"{path.name}:{number}" for path in sorted(PACKAGE.rglob("*.py")) if path.name != "resource_paths.py"
                     for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1) if pattern.search(line)]
        self.assertEqual(offenders, [], "use resource_paths.game_resource_root(): this folder is wrong in the packaged app")

    def test_packaged_layout_finds_every_data_file(self):
        with tempfile.TemporaryDirectory() as folder:
            frameworks = Path(folder).resolve() / "Contents/Frameworks"
            shutil.copytree(PACKAGE, frameworks / "nba_gm_data", ignore=shutil.ignore_patterns("gui", "__pycache__"))
            for path in (ROOT / "data").rglob("*"):
                if path.suffix in {".json", ".csv", ".txt", ".gz"} and path.is_file() and build.is_shipped_data(path, ROOT):
                    link = frameworks / "game" / path.relative_to(ROOT)
                    link.parent.mkdir(parents=True, exist_ok=True)
                    os.symlink(path, link)
            env = {key: value for key, value in os.environ.items() if key != "PYTHONPATH"}
            done = subprocess.run([sys.executable, "-c", PROBE, str(frameworks)], capture_output=True, text=True,
                                  cwd=folder, env={**env, "PYTHONDONTWRITEBYTECODE": "1"}, timeout=120)
            self.assertEqual(done.returncode, 0, done.stderr[-2000:])
            report = json.loads(done.stdout.splitlines()[-1])
            self.assertEqual(report["root"], str(frameworks / "game"))
            self.assertEqual([name for name, ok in report["found"].items() if not ok], [])
            self.assertEqual(report["stray"], [])


if __name__ == "__main__":
    unittest.main()
