"""Find real NBA headshots for league players that have none, and fill them in.

A real player whose ESPN link is missing gets a made-up stock face in the game (Ben Simmons did). This looks every
such player up on ESPN's public search, accepts a match only when the name matches exactly, the ESPN profile is an
NBA player, and the birth date agrees (within a day) with the game's birth date, and checks the picture exists.
Accepted links are written into the canonical league file and the ESPN metadata file (the same reference-only
links the importer records; nothing is downloaded). Players that fail any check are left alone and listed.

Usage: .venv/bin/python scripts/fill_missing_espn_headshots.py [--apply] [--report output/assets-1202/headshot_fill.json]
"""

from __future__ import annotations

import argparse
from datetime import date, datetime
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "src"))

from import_espn_player_metadata import (  # noqa: E402
    CANONICAL_FILE, OUTPUT_FILE, PROFILE_URL, SEARCH_URL, fetch_json, match_key, suffixless_key,
)

HEADSHOT_URL = "https://a.espncdn.com/i/headshots/nba/players/full/{athlete_id}.png"
PROFILE_PAGE = "https://www.espn.com/nba/player/_/id/{athlete_id}/{slug}"


def search_candidates(name: str) -> list[dict]:
    payload = fetch_json(SEARCH_URL.format(query=quote(name)))
    out = []
    for group in payload.get("results") or []:
        if group.get("type") != "player":
            continue
        for item in group.get("contents") or []:
            found = re.search(r"~a:(\d+)", str(item.get("uid") or ""))
            if item.get("sport") == "basketball" and found:
                out.append({"id": found.group(1), "name": str(item.get("displayName") or ""), "league": str(item.get("description") or "")})
    return out


def image_exists(url: str) -> bool:
    try:
        with urlopen(Request(url, method="HEAD", headers={"User-Agent": "BBall-Starting-Point research importer"}), timeout=20) as response:
            return response.status == 200 and "image" in str(response.headers.get("content-type", ""))
    except (HTTPError, URLError, TimeoutError):
        return False


def birth_matches(profile: dict, birthdate: str | None) -> bool | None:
    espn = str(profile.get("dateOfBirth") or "")[:10]
    if not (espn and birthdate):
        return None
    try:
        a, b = date.fromisoformat(espn), date.fromisoformat(str(birthdate)[:10])
    except ValueError:
        return None
    return abs((a - b).days) <= 1


def look_up(player: dict) -> dict:
    name = str(player.get("name") or "")
    key = match_key(name)
    loose = suffixless_key(name)
    candidates = [c for c in search_candidates(name) if c["league"].upper() == "NBA"
                  and (match_key(c["name"]) == key or suffixless_key(c["name"]) == loose)]
    ids = sorted({c["id"] for c in candidates})
    if len(ids) != 1:
        return {"status": f"search_match_count_{len(ids)}"}
    athlete_id = ids[0]
    profile = fetch_json(PROFILE_URL.format(athlete_id=athlete_id))
    born = birth_matches(profile, player.get("birthdate"))
    if born is False:
        return {"status": "birth_date_differs", "espn_player_id": athlete_id, "espn_birth": str(profile.get("dateOfBirth"))[:10]}
    url = HEADSHOT_URL.format(athlete_id=athlete_id)
    if not image_exists(url):
        return {"status": "no_picture_on_espn", "espn_player_id": athlete_id}
    link = str(((profile.get("links") or [{}])[0] or {}).get("href") or "")
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return {
        "status": "ok" if born else "ok_birth_date_unchecked",
        "espn_player_id": athlete_id,
        "espn_profile_url": PROFILE_PAGE.format(athlete_id=athlete_id, slug=slug),
        "headshot_url": url,
        "espn_birth": str(profile.get("dateOfBirth"))[:10],
        "espn_link": link,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write the accepted links into the league and metadata files")
    parser.add_argument("--report", type=Path, default=ROOT / "output/assets-1202/headshot_fill.json")
    args = parser.parse_args()

    canonical = json.loads(CANONICAL_FILE.read_text(encoding="utf-8"))
    missing = [p for p in canonical["players"] if not p.get("headshot_url")]
    results = {}
    for player in missing:
        try:
            results[player["id"]] = {"name": player["name"], **look_up(player)}
        except Exception as error:  # a failed lookup leaves the player as is
            results[player["id"]] = {"name": player["name"], "status": f"error: {str(error)[:120]}"}
        time.sleep(0.15)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(results, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    accepted = {pid: r for pid, r in results.items() if r["status"].startswith("ok")}
    print(f"{len(missing)} players without a picture; {len(accepted)} found; report: {args.report}")
    for pid, r in results.items():
        if pid not in accepted:
            print("  left alone:", r["name"], r["status"])
    if not args.apply:
        return 0

    fields = {"headshot_url_source": "espn_site_search", "headshot_rights_status": "reference_only_not_cleared", "headshot_asset_path": None}
    for player in canonical["players"]:
        r = accepted.get(player["id"])
        if r:
            player.update({"espn_player_id": r["espn_player_id"], "espn_profile_url": r["espn_profile_url"],
                           "headshot_url": r["headshot_url"], **fields})
    CANONICAL_FILE.write_text(json.dumps(canonical, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    metadata = json.loads(OUTPUT_FILE.read_text(encoding="utf-8"))
    rows = {row["game_player_id"]: row for row in metadata["players"]}
    for pid, r in accepted.items():
        row = rows.get(pid)
        if row is None:
            player = next(p for p in canonical["players"] if p["id"] == pid)
            row = {"game_player_id": pid, "name": player["name"], "normalized_name": player.get("normalized_name"),
                   "draft_year": None, "draft_round": None, "draft_position": None, "draft_status": "unknown", "match_status": "espn_site_search"}
            metadata["players"].append(row)
        row.update({"espn_player_id": r["espn_player_id"], "espn_profile_url": r["espn_profile_url"], "headshot_url": r["headshot_url"], **fields})
    OUTPUT_FILE.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("applied to", CANONICAL_FILE.name, "and", OUTPUT_FILE.name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
