#!/usr/bin/env python3
"""Build data/games.js from the public exhibitor posts on geight.io, 2022-2026.

One entry per game. A game shown in several years keeps the data of its newest
year and lists every year it was shown. Run from anywhere:

    python3 G8est-prototype/g8est/tools/build_catalog.py

Behind a TLS-intercepting proxy, point SSL_CERT_FILE at its CA bundle.
"""
import html
import json
import os
import re
import unicodedata
import urllib.request

API = "https://geight.io/wp-json/wp/v2/posts"
FIELDS = "id,link,title,content,categories,translations,featured_media,jetpack_featured_media_url"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "games.js")

# Per year: the zh parent category, the en parent category (if any), and the
# zh sub-categories that decide the zone. Order inside ZONES is priority.
YEARS = {
    2026: dict(zh=602, en=609),
    2025: dict(zh=283, en=168),
    2024: dict(zh=190, en=200),
    2023: dict(zh=138, en=None),
    2022: dict(zh=47, en=None),
}
RATED = {107, 140, 198, 312, 606}
TABLETOP = {109, 142, 204}
ENTERPRISE = {162, 41, 213, 450, 595, 750, 819}
ZONE_BY_BOOTH = {"CC": "創作者專區", "EE": "企業參展", "HH": "分級遊戲"}


def fetch(cat):
    posts, page = [], 1
    while True:
        url = f"{API}?categories={cat}&per_page=100&page={page}&_fields={FIELDS}"
        req = urllib.request.Request(url, headers={"User-Agent": "g8est-catalog"})
        with urllib.request.urlopen(req, timeout=60) as r:
            posts += json.load(r)
            pages = int(r.headers.get("X-WP-TotalPages", "1"))
        if page >= pages:
            return posts
        page += 1


def title(p):
    return html.unescape(p["title"]["rendered"]).strip()


def sections(p):
    """Map each heading in the post to the plain text under it."""
    parts = re.split(r"<h[1-6][^>]*>(.*?)</h[1-6]>", p["content"]["rendered"], flags=re.S)
    out = {}
    for i in range(1, len(parts) - 1, 2):
        head = re.sub(r"<[^>]+>", "", html.unescape(parts[i])).strip()
        body = re.sub(r"<[^>]+>", "\n", html.unescape(parts[i + 1]))
        body = "\n".join(l.strip() for l in body.splitlines() if l.strip())
        out.setdefault(head, body)
    return out


def first(sec, *labels):
    for l in labels:
        for line in (sec.get(l) or "").split("\n"):
            line = line.strip()
            # skip sub-headings such as 【Introduction】 or 開發廠商：
            if line and not re.fullmatch(r"[【\[].*[】\]]|.*[:：]", line):
                return line
    return ""


def short(text, n=80):
    text = re.sub(r"\s+", " ", text).strip()
    return text[:n].rstrip() + "…" if len(text) > n else text


BOOTH = r"[A-Z]{2}-?\d+(?:-\d+)?"


def parse(t):
    """'CC-001 – Dev-《Game》' / 'SP18-4 – Dev – 《Game》' / 'Dev – 《Game》' -> (booth, dev, game)."""
    m = re.match(rf"^(?:({BOOTH})\s*[–-]\s*)?(.*?)\s*[–-]?\s*《(.+)》\s*$", t)
    if not m:
        return None
    booth, dev, game = m.groups()
    return booth or "", dev.strip(" –-"), game.strip()


def unphoton(u):
    u = html.unescape(u or "")
    u = re.sub(r"^https://i\d\.wp\.com/", "https://", u)
    return u.split("?")[0]


def image(p, year):
    srcs = [unphoton(s) for s in re.findall(r'<img[^>]+src="([^"]+)"', p["content"]["rendered"])]
    srcs = [s for s in srcs if s.startswith("http")]
    own = [s for s in srcs if s.startswith("https://geight.io/wp-content/uploads/")]
    if year == 2026:
        main = [s for s in srcs if "_main" in s or "MainVisual" in s]
        if main:
            return main[0]
    feat = unphoton(p.get("jetpack_featured_media_url"))
    if feat.startswith("https://geight.io/"):
        return feat
    # Featured images of older posts live on another host; prefer the same picture on geight.io.
    return own[0] if own else feat or (srcs[0] if srcs else "")


def norm(s, notes=True):
    s = unicodedata.normalize("NFKC", s or "").lower()
    if notes:
        s = re.sub(r"[\(（\[【].*?[\)）\]】]", "", s)  # notes such as （暫）
    return re.sub(r"[\W_]+", "", s)


def zone(p, booth):
    cats = set(p["categories"])
    if booth[:2] in ZONE_BY_BOOTH and "-" in booth:
        return ZONE_BY_BOOTH[booth[:2]]
    if cats & RATED:
        return "分級遊戲"
    if cats & TABLETOP:
        return "桌上遊戲"
    if cats & ENTERPRISE:
        return "企業參展"
    return "創作者專區"


def build_year(year, cfg):
    zh = fetch(cfg["zh"])
    en = fetch(cfg["en"]) if cfg["en"] else []
    en_by_id = {p["id"]: p for p in en}
    en_by_media = {p["featured_media"]: p for p in en if p["featured_media"]}
    games = []
    for p in zh:
        t = title(p)
        sec = sections(p)
        got = parse(t)
        if got:
            booth, dev, game = got
        elif year == 2022:  # '開發團隊 遊戲名' without 《》
            dev = first(sec, "開發團隊")
            game = (t[len(dev):] if dev and t.startswith(dev) else t).strip(" –-")
            booth = ""
        else:
            continue  # sponsors and partners without a game
        e = en_by_id.get((p.get("translations") or {}).get("en")) or (
            en_by_media.get(p["featured_media"]) if year == 2024 and p["featured_media"] else None
        )
        ep = parse(title(e)) if e else None
        exh = first(sec, "參展單位", "參展單位名稱", "公司名稱")
        games.append(dict(
            yr=year, booth=booth, post=p["id"],
            zh=game, en=ep[2] if ep and ep[2] != game else "",
            dev=dev or first(sec, "開發者", "開發團隊"), devEn=ep[1] if ep and ep[1] != dev else "",
            rated=bool(set(p["categories"]) & RATED) or booth.startswith("HH"),
            url=p["link"], img=image(p, year),
            exh=exh if exh not in (dev, ep[1] if ep else None) else "",
            intro=short(first(sec, "作品介紹", "遊戲介紹", "產品介紹")),
            zone=zone(p, booth),
            key2026=(re.search(r"/2026_([A-Z]{2}-[0-9]+(?:-[0-9]+)?)_main", p["content"]["rendered"]) or [None, None])[1],
        ))
    print(year, len(zh), "posts ->", len(games), "games")
    return games


def booth_sort(g):
    m = re.match(r"([A-Z]{2})-?(\d+)(?:-(\d+))?", g["booth"] or "")
    if not m:
        return (9, 0, 0, g["post"])
    return ({"CC": 0, "EE": 1, "HH": 2}.get(m[1], 3), int(m[2]), int(m[3] or 0), 0)


def main():
    rows = []
    for year, cfg in YEARS.items():  # newest first
        rows += sorted(build_year(year, cfg), key=booth_sort)

    # ids: 2026 keeps the ids saved lists already use (booth key, -2/-3 for posts sharing one)
    used = {}
    for g in rows:
        if g["yr"] == 2026:
            k = (g["key2026"] or g["booth"]).lower()
            used[k] = used.get(k, 0) + 1
            g["id"] = k + (f"-{used[k]}" if used[k] > 1 else "")
        else:
            g["id"] = f"{g['yr']}-{g['post']}"

    # one entry per game; rows are newest first, so the first one seen wins
    games, seen = [], {}
    for g in rows:
        keys = {k for k in (norm(g["zh"]), norm(g["en"])) if k}
        hit = next((seen[k] for k in keys if k in seen), None)
        if hit and hit["yr"] == g["yr"]:
            # posts of one year are separate entries (e.g. all-ages and 18+ editions) unless the titles match exactly
            if not ({norm(g["zh"], False), norm(g["en"], False)} & {norm(hit["zh"], False), norm(hit["en"], False)} - {""}):
                hit = None
        if hit:
            if g["yr"] not in hit["years"]:
                hit["years"].append(g["yr"])
            if hit["yr"] == g["yr"] and g["booth"] and g["booth"] not in hit["booth"]:
                hit["booth"] += " / " + g["booth"]  # same game at two booths in one year
            for k in keys:
                seen.setdefault(k, hit)
            continue
        g["years"] = [g["yr"]]
        games.append(g)
        for k in keys:
            seen[k] = g

    cols = ["id", "yr", "years", "booth", "zone", "zh", "en", "dev", "devEn", "rated", "url", "img", "exh", "intro"]
    lines = ",\n".join("    " + json.dumps([int(g[c]) if c == "rated" else g[c] for c in cols], ensure_ascii=False) for g in games)
    js = f"""// G-EIGHT exhibitor games 2022-2026, read from the public posts on geight.io by tools/build_catalog.py.
// One entry per game: a game shown in several years keeps its newest post, and `years` lists every year.
// Row: {json.dumps(cols)}
// Images are linked straight from the posts. There are no shared votes yet, so every game starts at 0 points.
(function () {{
  const COLS = {json.dumps(cols)};
  const RAW = [
{lines}
  ];
  window.GAMES = RAW.map((r) => {{
    const o = Object.fromEntries(COLS.map((c, i) => [c, r[i]]));
    return {{
      id: o.id,
      title: o.zh || o.en,
      en: o.en,
      dev: o.dev || o.devEn,
      yr: o.yr,
      years: o.years,              // every year it was shown, newest first
      booth: o.booth,
      year: [o.yr, o.booth].filter(Boolean).join(" "), // year and booth, shown under the title
      genre: o.zone,
      rated: !!o.rated,
      url: o.url,
      img: o.img,
      exh: o.exh,                  // exhibitor, when it is not the developer
      intro: o.intro,
      seed: 0,                     // no votes yet
    }};
  }});
  window.slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}})();
"""
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(js)
    by = {}
    for g in games:
        by[g["yr"]] = by.get(g["yr"], 0) + 1
    print(len(rows), "rows ->", len(games), "games; newest year per game:", by)


if __name__ == "__main__":
    main()
