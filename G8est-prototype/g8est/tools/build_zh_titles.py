#!/usr/bin/env python3
"""Build tools/zh_titles.json: Traditional Chinese titles for the games in the IGDB list.

Run it by hand now and then, look over the diff, and commit it; build_igdb.py applies it on every deploy:

    pip install opencc-python-reimplemented
    python3 G8est-prototype/g8est/tools/build_zh_titles.py

It reads the list that is live on the site. For each game the first of these wins:
  1. tools/zh_overrides.json  hand-written, {"IGDB id": "title"} ("" = keep the English title)
  2. the Steam store in Traditional Chinese (the publisher's own title, used as it is but for edition names)
  3. Wikidata zh-tw, IGDB's Traditional Chinese title, Wikidata zh-hant, zh-hk
  4. a title only known from Chinese sources without a region. When it is in simplified characters nothing says it is
     used in Taiwan: a game sold on Steam then keeps the title Steam shows (English), any other game gets the title
     converted to Traditional characters
The other Chinese titles are kept as search words.
Output: {"IGDB id": [title, search word, ...]}
"""
import csv
import io
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict

from opencc import OpenCC

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = "https://g8est.geight.io/data/igdb/"
WIKIDATA = "https://query.wikidata.org/sparql"
STEAM = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/"
S2T, T2S = OpenCC("s2tw"), OpenCC("t2s")
CJK = re.compile(r"[\u3400-\u9fff]")

# Series whose name in Taiwan differs from the one in China (or that has gone by several):
# (pattern in the English title, pattern in the Chinese title, name used in Taiwan)
SERIES = [
    (r"Assassin's Creed", "刺客信條", "刺客教條"),
    (r"Batman", "阿卡姆", "阿卡漢"),
    (r"Baldur's Gate", "博德之門", "柏德之門"),
    (r"Borderlands", "無主之地", "邊緣禁地"),
    (r"Call of Duty", "使命召喚", "決勝時刻"),
    (r"Command & Conquer", "命令與征服", "終極動員令"),
    (r"Counter-Strike", "反恐精英", "絕對武力"),
    (r"Crash ", "古惑狼", "袋狼大進擊"),
    (r"Crysis", "孤島危機", "末日之戰"),
    (r"Dark Souls", "黑暗之魂", "黑暗靈魂"),
    (r"Dead Space", "死亡空間", "絕命異次元"),
    (r"Destiny", "命運", "天命"),
    (r"Devil May Cry", "鬼泣", "惡魔獵人"),
    (r"Dragon Age", "龍騰世紀", "闇龍紀元"),
    (r"Age of Empires", "帝國時代", "世紀帝國"),
    (r"Fallout", "^輻射", "異塵餘生"),
    (r"Far Cry", "孤島驚魂", "極地戰嚎"),
    (r"Final Fantasy", "太空戰士", "最終幻想"),
    (r"Halo", "^(光環|光暈)", "最後一戰"),
    (r"Hitman", "^(殺手|代號47)", "刺客任務"),
    (r"Left 4 Dead", "求生之路", "惡靈勢力"),
    (r"Mafia", "黑手黨", "四海兄弟"),
    (r"Mario", "馬里奧|馬力歐|瑪莉歐|瑪利奧", "瑪利歐"),
    (r"Mario Kart", "卡丁車", "賽車"),
    (r"Max Payne", "英雄本色|馬克思佩恩", "江湖本色"),
    (r"Metal Gear", "特攻神諜|合金裝備", "潛龍諜影"),
    (r"Metro", "^地鐵[：:]?", "戰慄深隧："),
    (r"Metroid", "銀河戰士", "密特羅德"),
    (r"Monster Hunter", "怪物獵人", "魔物獵人"),
    (r"Need for Speed", "極品飛車", "極速快感"),
    (r"Pok[eé]mon", "神奇寶貝|口袋妖怪|精靈寶可夢|寵物小精靈", "寶可夢"),
    (r"Resident Evil", "^生化危機", "惡靈古堡"),
    (r"Silent Hill", "寂靜嶺", "沉默之丘"),
    (r"Sims", "模擬人生", "模擬市民"),
    (r"Sonic", "(刺蝟)?索尼克", "音速小子"),
    (r"Spider-Man", "蜘蛛俠", "蜘蛛人"),
    (r"Star Wars", "星球大戰", "星際大戰"),
    (r"StarCraft", "星際爭霸", "星海爭霸"),
    (r"Uncharted", "神秘海域", "秘境探險"),
    (r"Zelda", "塞爾達", "薩爾達"),
]
# Steam often sells an older game under the name of a later edition
EDITION = re.compile(r"\s*[-–—－:：]?\s*(?:N7 ?)?(?:數位)?(?:終極|豪華|傳承|決定|完整|重製|年度|經典典藏|典藏|加強|增強|高級)(?:版|合輯)$")
ENGLISH_EDITION = re.compile(r"edition|remaster|remake|deluxe|definitive|complete|collection|royal|ultimate|enhanced|redux|hd\b|goty", re.I)


def get(url, accept="application/json"):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "g8est-catalog/1.0", "Accept": accept})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode()
        except OSError as e:
            if attempt == 3:
                raise
            time.sleep(65 if getattr(e, "code", 0) == 429 else 3 * 2 ** attempt)  # Wikidata allows 1 request a minute when busy


def sparql(name, query):
    """The answer is kept in $WIKIDATA_CACHE/<name>.csv when that folder is given, so a second run asks nothing."""
    folder = os.environ.get("WIKIDATA_CACHE")
    path = folder and os.path.join(folder, name + ".csv")
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            text = f.read()
    else:
        text = get(WIKIDATA + "?" + urllib.parse.urlencode({"query": query}), "text/csv")
        if path:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
    return list(csv.DictReader(io.StringIO(text)))


def slugs(name):
    """The names IGDB may use in the game's address; it has treated apostrophes in two ways."""
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower().replace("&", " and ")
    return list(dict.fromkeys(re.sub(r"[^a-z0-9]+", "-", s.replace("'", q)).strip("-") for q in ("", "-")))


def traditional(s):
    """Convert only text that is written in simplified characters."""
    if T2S.convert(s) != s:
        return s
    # The converter writes 裡 in transcribed names (奧裡, 馬裡奧), where it is always 里
    return re.sub(r"裡(?!面|的|$)", "里", S2T.convert(s))


def taiwan(title, english, from_steam=False):
    for en, zh, tw in SERIES:
        if (not from_steam or en == "Final Fantasy") and re.search(en, english, re.I):
            title = re.sub(zh, tw, title)
    if not ENGLISH_EDITION.search(english):
        title = EDITION.sub("", title)
    return title.strip(" -–—－:：")


def clean(s):
    s = re.sub(r"[™®©]|\((?:TM|R)\)", "", unicodedata.normalize("NFC", s or ""))
    s = re.sub(r"\s*[（(](?:\d{4}年?)?(?:电子游戏|電子遊戲|遊戲|游戏|電玩|视频游戏)[)）]", "", s)
    s = re.sub(r"^《([^《》]+)》.*$", r"\1", s.strip())
    s = re.sub(r"(?<=\S)\s*[（(][^()（）]*[)）]$", "", s)  # a note at the end: (2008年), (主程式), (Machinarium)
    return re.sub(r"\s+", " ", s).strip()


def wikidata():
    has = "?i wdt:P5794 [] . "
    by_slug, steam, year, label = defaultdict(list), {}, {}, defaultdict(dict)
    for r in sparql("base", "SELECT ?i ?g ?s WHERE { ?i wdt:P5794 ?g . OPTIONAL { ?i wdt:P1733 ?s } }"):
        if r["i"] not in by_slug[r["g"]]:
            by_slug[r["g"]].append(r["i"])
        if r["s"].isdigit():  # several ids: the lowest is normally the original release
            steam[r["i"]] = min(int(r["s"]), steam.get(r["i"], 1 << 60))
    for r in sparql("year", f"SELECT ?i (MIN(YEAR(?d)) AS ?y) WHERE {{ {has} ?i wdt:P577 ?d }} GROUP BY ?i"):
        if r["y"]:
            year[r["i"]] = int(r["y"])
    for r in sparql("zh", f"SELECT ?i ?l (LANG(?l) AS ?g) WHERE {{ {has} ?i rdfs:label ?l . "
                    'FILTER(LANG(?l) IN ("zh-tw","zh-hant","zh-hk","zh")) }'):
        label[r["i"]][r["g"]] = clean(r["l"])
    return by_slug, steam, year, label


def steam_names(ids):
    out = {}
    for n in range(0, len(ids), 100):
        q = {"ids": [{"appid": i} for i in ids[n:n + 100]], "context": {"language": "tchinese", "country_code": "TW"},
             "data_request": {}}
        res = json.loads(get(STEAM + "?" + urllib.parse.urlencode({"input_json": json.dumps(q)})))
        for it in res["response"].get("store_items", []):
            if it.get("success") == 1 and it.get("name"):
                out[it["appid"]] = clean(it["name"])
        time.sleep(0.3)
    return out


def main():
    games = json.loads(get(SITE + json.loads(get(SITE + "manifest.json"))["file"]))
    with open(os.path.join(HERE, "zh_overrides.json"), encoding="utf-8") as f:
        overrides = json.load(f)
    by_slug, steam, year, label = wikidata()

    item = {}
    for gid, name, _, yr, *_ in games:
        found = []
        for s in slugs(name):
            for k in [s] + [f"{s}--{n}" for n in range(1, 6)]:  # games that share a name: base, base--1, ...
                for i in by_slug.get(k, []):
                    gap = abs(year[i] - yr) if yr and i in year else 1
                    if gap <= 1:
                        found.append((gap, i))
        if found:
            item[gid] = min(found, key=lambda f: f[0])[1]
    on_steam = steam_names(sorted({steam[i] for i in item.values() if i in steam}))

    out, source = {}, defaultdict(int)
    for gid, name, igdb_zh, yr, plats, cover, also, *_ in games:
        i = item.get(gid)
        lab = label.get(i, {})
        igdb = [clean(s) for s in [igdb_zh, *also] if CJK.search(s or "") and not re.search(r"[\u3040-\u30ff]", s)]
        is_trad = [s for s in igdb if T2S.convert(s) != s]
        order = [("steam", on_steam.get(steam.get(i)))] + [("zh-tw", lab.get("zh-tw"))] + [("igdb", s) for s in is_trad] + [
            ("zh-hant", lab.get("zh-hant")), ("zh-hk", lab.get("zh-hk")), ("zh", lab.get("zh"))] + [("igdb-cn", s) for s in igdb]
        order = [(k, s) for k, s in order if s and CJK.search(taiwan(traditional(s), name, k == "steam"))]
        if str(gid) in overrides:
            order.insert(0, ("override", overrides[str(gid)]))
        if not order:
            continue
        kind, first = order[0]
        words = []
        title = first if kind == "override" else taiwan(traditional(first), name, kind == "steam")
        if kind in ("zh", "igdb-cn") and T2S.convert(first) == first and S2T.convert(first) != first and steam.get(i) in on_steam \
                and not any(re.fullmatch(re.escape(tw) + r"[\sIVX\d]*", title) for _, _, tw in SERIES):  # a known series + number
            words, title, kind = [title], "", "steam, in English"
        for _, s in order:
            for v in (s, T2S.convert(s)):
                if "Final Fantasy" in name:  # findable under both names
                    words += [w for w in [re.sub("最[終终]幻想", "太空戰士", v)] if w != v and w not in words]
                if v and v != title and v not in words:
                    words.append(v)
        out[str(gid)] = [title, *words[:6]]
        source[kind] += 1
    with open(os.path.join(HERE, "zh_titles.json"), "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in out.items()) + "\n}\n")
    for n in (300, 1000, 3000, len(games)):
        print(f"top {n}: {sum(1 for g in games[:n] if out.get(str(g[0]), [''])[0])} with a Traditional Chinese title")
    print(dict(source))


if __name__ == "__main__":
    main()
