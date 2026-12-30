#!/usr/bin/env python3
"""Build the PC / console game list (data/igdb/) from IGDB.

The deploy workflow runs this; the result is not committed. By hand:

    IGDB_CLIENT_ID=... IGDB_CLIENT_SECRET=... python3 G8est-prototype/g8est/tools/build_igdb.py

The id and secret come from a Twitch developer application (https://dev.twitch.tv/console).
Writes list-<hash>.json (its name changes only when the content does, so browsers can keep it)
and manifest.json, which names the current list. On any error nothing is written and the exit code is 1.
"""
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

TOKEN_URL = os.environ.get("IGDB_TOKEN_URL", "https://id.twitch.tv/oauth2/token")
API = os.environ.get("IGDB_API", "https://api.igdb.com/v4")
# Traditional Chinese titles, {"IGDB id": [title, other search words...]}, made by build_zh_titles.py
TITLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "zh_titles.json")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "igdb")
LIMIT = int(os.environ.get("IGDB_LIMIT", "10000"))      # games to keep, most rated first
MINIMUM = int(os.environ.get("IGDB_MINIMUM", "5000"))   # fewer than this means something went wrong
PAGE = 500    # the most IGDB returns per request
PAUSE = 0.3   # IGDB allows 4 requests per second

# game_type: main game, standalone expansion, remake, remaster, expanded game (no DLC, bundles, mods, ports)
WHERE = "game_type = (0,4,8,9,10) & version_parent = null & cover != null & total_rating_count > 0"
FIELDS = ("name,first_release_date,cover.image_id,platforms,themes,"
          "alternative_names.name,alternative_names.comment")
EROTIC = 42   # IGDB theme
PLATFORMS = {  # IGDB platform ids -> the letter app.js turns into a label
    "C": {3, 6, 13, 14},                                                # Linux, Windows, DOS, Mac
    "P": {7, 8, 9, 38, 46, 48, 165, 167, 390},                          # PlayStation family
    "X": {11, 12, 49, 169},                                             # Xbox family
    "N": {4, 5, 18, 19, 20, 21, 22, 24, 33, 37, 41, 87, 99, 130, 137, 508},  # Nintendo family
}
NOT_CONSOLE = {34, 39, 82}  # Android, iOS, web browser: a game only on these is left out


def post(url, body, headers=None):
    for attempt in range(5):
        req = urllib.request.Request(url, data=body.encode(), headers={"User-Agent": "g8est-catalog", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if (e.code != 429 and e.code < 500) or attempt == 4:
                raise SystemExit(f"{urllib.parse.urlsplit(url).path}: HTTP {e.code} {e.read()[:300].decode(errors='replace')}")
        except OSError as e:  # timeouts and dropped connections
            if attempt == 4:
                raise SystemExit(f"{urllib.parse.urlsplit(url).path}: {e}")
        time.sleep(2 ** attempt)


def names(game, titles):
    """(Traditional Chinese title or "", other names people search for)."""
    trad, simp, short = [], [], []
    for a in game.get("alternative_names") or []:
        name, note = (a.get("name") or "").strip(), (a.get("comment") or "").lower()
        if not name:
            continue
        if "chinese" in note and re.search(r"[\u3400-\u9fff]", name):
            (trad if "traditional" in note else simp).append(name)
        elif "acronym" in note or "abbreviation" in note:
            short.append(name)
    # A game newer than zh_titles.json shows IGDB's Traditional title if it has one; simplified ones only help the search.
    title, *words = titles.get(str(game["id"])) or [trad[0] if trad else ""]
    also = dict.fromkeys(words + short[:4] + trad + simp)
    return title, [w for w in also if w not in (title, game["name"])][:10]


def row(game, titles):
    plats = set(game.get("platforms") or [])
    cover = (game.get("cover") or {}).get("image_id", "")
    if not game.get("name") or not cover or (plats and plats <= NOT_CONSOLE):
        return None
    zh, also = names(game, titles)
    released = game.get("first_release_date")
    return [
        game["id"], game["name"].strip(), zh,
        time.gmtime(released).tm_year if released is not None else 0,
        "".join(k for k, ids in PLATFORMS.items() if plats & ids),
        cover, also, int(EROTIC in (game.get("themes") or [])),
    ]


def main():
    cid, secret = os.environ.get("IGDB_CLIENT_ID", "").strip(), os.environ.get("IGDB_CLIENT_SECRET", "").strip()
    if not cid or not secret:
        raise SystemExit("IGDB_CLIENT_ID and IGDB_CLIENT_SECRET are not set")
    with open(TITLES, encoding="utf-8") as f:
        titles = json.load(f)
    token = post(TOKEN_URL, urllib.parse.urlencode(
        {"client_id": cid, "client_secret": secret, "grant_type": "client_credentials"}))["access_token"]
    headers = {"Client-ID": cid, "Authorization": f"Bearer {token}", "Accept": "application/json"}

    rows, offset = {}, 0
    while len(rows) < LIMIT:
        page = post(f"{API}/games", f"fields {FIELDS}; where {WHERE}; sort total_rating_count desc; "
                                    f"limit {PAGE}; offset {offset};", headers)
        for g in page:
            r = row(g, titles)
            if r and len(rows) < LIMIT:
                rows.setdefault(r[0], r)
        if len(page) < PAGE:
            break
        offset += PAGE
        time.sleep(PAUSE)
    if len(rows) < MINIMUM:
        raise SystemExit(f"only {len(rows)} games (expected at least {MINIMUM}); keeping the old list")

    text = json.dumps(list(rows.values()), ensure_ascii=False, separators=(",", ":"))
    name = f"list-{hashlib.sha256(text.encode()).hexdigest()[:10]}.json"
    os.makedirs(OUT, exist_ok=True)
    for old in os.listdir(OUT):
        os.remove(os.path.join(OUT, old))
    for fn, data in ((name, text), ("manifest.json", json.dumps({"file": name, "count": len(rows)}))):
        with open(os.path.join(OUT, fn), "w", encoding="utf-8") as f:
            f.write(data)
    zh = sum(1 for r in rows.values() if r[2])
    print(f"{len(rows)} games ({zh} with a Chinese title), {len(text.encode()) // 1024} KB -> {name}")


if __name__ == "__main__":
    main()
