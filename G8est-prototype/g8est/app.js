(() => {
  const VERSION = (document.currentScript?.src.match(/\?v=(\w+)/) || ["", ""])[1]; // stamped by the deploy workflow
  const $ = (s, el = document) => el.querySelector(s);
  const LS_MINE = "g8est.mine";
  const LS_CUSTOM = "g8est.custom";
  const LS_WORLD = "g8est.world";   // details of the PC / console games in the player's list
  const LS_NAME = "g8est.name";
  const LS_VIEW = "g8est.view";     // ranking view: "list" or "kv" (key-visual grid)
  const LS_LAYOUT = "g8est.layout"; // top-8 layout: "grid" (3x3) or "pyramid" (1-3-5)
  const LS_CENTER = "g8est.center"; // the player's own centre image (data URL), replaces the key visual
  const MAX = 8;
  const CENTER = 4; // grid cell (0-8) that holds the centre picture instead of a pick
  // Default centre picture: the square G-EIGHT 2026 key visual on geight.io (sent with CORS, so it can go into the share image)
  const DEFAULT_CENTER_IMG = "https://geight.io/wp-content/uploads/2026/03/GEIGHT2026-%E6%96%B9%E5%BD%A2%E6%B5%B7%E5%A0%B11300x1300.webp";

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let custom = load(LS_CUSTOM, []);   // games users added that aren't in the catalog
  let mine = load(LS_MINE, []);       // ordered array of game ids, max 8
  let shared = null;                  // list parsed from a share link, not yet adopted
  let myName = load(LS_NAME, "");
  let centerImg = load(LS_CENTER, "");   // "" = use the 2026 key visual
  let view = load(LS_VIEW, "kv");
  let layout = load(LS_LAYOUT, "grid");

  // PC and console games from IGDB (data/igdb/, built by tools/build_igdb.py). The list is only downloaded when the
  // picker opens; the games a player picked are saved with their details, so showing a list never needs it.
  const PLATFORM = { C: "PC", P: "PlayStation", X: "Xbox", N: "Nintendo" };
  const platforms = (s) => [...s].map((p) => PLATFORM[p]).filter(Boolean).join(" / ");
  const igdbImg = (cover, size) => `https://images.igdb.com/igdb/image/upload/t_${size}/${cover}.jpg`;
  const worldGame = (id, title, cover, { en = "", year = 0, plats = "", also = [], rated = 0 } = {}) => ({
    id, title, en, cover, also, rated: !!rated, world: true,
    genre: rated ? "分級遊戲" : "",
    released: year ? String(year) : "",
    plats: platforms(plats),
    year: [year || "", platforms(plats)].filter(Boolean).join(" · "), // shown under the title
    img: cover ? igdbImg(cover, "cover_big_2x") : "",
    thumb: cover ? igdbImg(cover, "cover_small") : "",
  });
  let picks = load(LS_WORLD, []);     // PC / console games in my list
  let world = [];                     // the whole list, most rated first; empty until loaded
  let worldById = new Map();
  let worldState = "idle";            // idle | loading | ready | none

  const all = () => [...GAMES, ...custom];
  const byId = (id) => all().find((g) => g.id === id) || worldById.get(id) || picks.find((g) => g.id === id);
  mine = mine.filter((id) => byId(id)).slice(0, MAX);

  // ---------- visuals ----------
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const gradient = (g) => {
    const h = hue(g.id);
    return `linear-gradient(135deg, hsl(${h} 60% 42%), hsl(${(h + 50) % 360} 65% 28%))`;
  };
  const initials = (t) => {
    t = t.replace(/^the\s+/i, "").replace(/[《》「」『』"“”]/g, "").trim();
    if (/^[\u3040-\u30ff\u3400-\u9fff]/.test(t)) return [...t].slice(0, 2).join(""); // CJK: first two characters
    return t.split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
  };
  // Square cover: key visual from geight.io when there is one, else a coloured tile with initials
  const cover = (g) => `<div class="cover" style="background:${gradient(g)}">${esc(initials(g.title))}${g.img
    ? `<img src="${esc(g.thumb || g.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}</div>`;
  // Secondary line: English title (if different), developer, zone, booth
  const sub = (g) => [g.en, g.dev, g.genre === "Custom" ? "自訂" : g.genre, g.year].filter(Boolean).map(esc).join(" · ");
  // Rated (18+) games are hidden by default: they show only when asked for (the 分級遊戲 zone, or a search in the picker)
  // and when they are already in the player's list.
  const visible = (g, ask = false) => ask || !g.rated || mine.includes(g.id);
  const matches = (g, ql) => [g.title, g.en, g.dev, g.year].some((v) => v && String(v).toLowerCase().includes(ql));

  // ---------- game list ----------
  // Catalog order (newest year first, then booth), no ranking or scores; games in my list are marked.
  // `source` picks the list: "g8" = the games shown at G-EIGHT, "world" = the popular PC / console games from IGDB
  let source = "g8";
  function gameRows() {
    return all().map((g) => ({ g, inMine: mine.includes(g.id) }));
  }

  // Rows are added in pages as the visitor scrolls (see #board-more), so 700+ games don't render at once.
  const PAGE = 30;
  const board = { shown: [], count: 0, key: "" };

  function rowItem(r) {
    return `
        <li class="row${r.inMine ? " mine" : ""}">
          ${r.g.url ? `<a class="cover-link" href="${esc(r.g.url)}" target="_blank" rel="noopener" aria-label="${esc(r.g.title)} 官網頁面">${cover(r.g)}</a>` : cover(r.g)}
          <div class="meta">
            ${r.g.url
              ? `<a class="title" href="${esc(r.g.url)}" target="_blank" rel="noopener" title="到 G-EIGHT 官網看《${esc(r.g.title)}》">${esc(r.g.title)} <span class="ext">↗</span></a>`
              : `<b title="${esc(r.g.title)}">${esc(r.g.title)}</b>`}
            <small>${sub(r.g)}${r.inMine ? " · 在你的清單" : ""}</small>
          </div>
        </li>`;
  }

  function renderBoard() {
    const q = $("#rank-search").value.trim().toLowerCase();
    const genre = $("#rank-genre").value;
    const yr = Number($("#rank-year").value);
    const popular = source === "world";
    $("#rank-year").hidden = $("#rank-genre").hidden = popular; // exhibition year and zone
    $("#rank-search").placeholder = popular ? "搜尋熱門遊戲…" : "搜尋遊戲、開發者或攤位…";
    $("#board-credit").hidden = !popular || worldState !== "ready";
    if (popular) {
      const qs = keysOf(q).filter(Boolean);
      const found = !q ? world : byCloseness(searchWorld(qs));
      board.shown = found.filter((g) => visible(g)).map((g) => ({ g, inMine: mine.includes(g.id) }));
    } else board.shown = gameRows().filter((r) => visible(r.g, genre === "分級遊戲") && (!genre || r.g.genre === genre) && (!yr || (r.g.years || []).includes(yr)) && (!q || matches(r.g, q)));
    // new filters or view start again at the top; anything else (a changed list) keeps what is loaded
    const key = [source, worldState, view, q, genre, yr].join("|");
    if (key !== board.key) { board.key = key; board.count = PAGE; }
    board.count = Math.min(Math.max(board.count, PAGE), board.shown.length);
    $("#board").classList.toggle("kv", view === "kv");
    $("#board").innerHTML = board.shown.length
      ? board.shown.slice(0, board.count).map(view === "kv" ? kvCard : rowItem).join("")
      : `<li class="empty">${!popular || worldState === "ready" ? "找不到符合的遊戲。"
        : worldState === "none" ? "熱門遊戲暫時無法載入，請稍後再試。" : "正在載入熱門遊戲…"}</li>`;
    $("#board-more").hidden = board.count >= board.shown.length;
    requestAnimationFrame(fillBoardView);
  }

  // The observer only reports changes, so on a tall screen keep loading while the end is still near.
  function fillBoardView() {
    const more = $("#board-more");
    if (!more.hidden && more.getBoundingClientRect().top < innerHeight + 800) loadMoreBoard();
  }

  function loadMoreBoard() {
    if (board.count >= board.shown.length) return;
    const next = board.shown.slice(board.count, board.count + PAGE);
    board.count += next.length;
    $("#board").insertAdjacentHTML("beforeend", next.map(view === "kv" ? kvCard : rowItem).join(""));
    $("#board-more").hidden = board.count >= board.shown.length;
    requestAnimationFrame(fillBoardView);
  }

  function watchBoardEnd() {
    const more = $("#board-more");
    if ("IntersectionObserver" in window) {
      // start loading a little before the end comes into view
      new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) loadMoreBoard(); }, { rootMargin: "800px 0px" }).observe(more);
    }
    more.querySelector("button").addEventListener("click", loadMoreBoard);
  }

  // Key-visual card for the game list; the overlay with exhibitor info shows on hover / keyboard focus
  function kvCard(r) {
    const g = r.g;
    const facts = [
      ["開發者", g.dev],
      ["參展單位", g.exh],
      ["參展年份", (g.years || []).join("、")],
      ["攤位", g.world ? "" : [g.booth, g.genre].filter(Boolean).join(" · ")],
      ["年份", g.world ? g.released : ""],
      ["平台", g.world ? g.plats : ""],
    ].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
    const inner = `
      <div class="kv-img" style="background:${gradient(g)}"><span class="ini">${esc(initials(g.title))}</span>${g.img
        ? `<img src="${esc(g.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}</div>
      <div class="kv-foot"><b>${esc(g.title)}</b></div>
      <div class="kv-info">
        <b>${esc(g.title)}</b>${g.en ? `<small>${esc(g.en)}</small>` : ""}
        <dl>${facts}</dl>
        ${g.intro ? `<p>${esc(g.intro)}</p>` : ""}
        ${g.url ? `<span class="go">前往官網 ↗</span>` : ""}
      </div>`;
    return `<li class="kv-card${r.inMine ? " mine" : ""}${g.world ? " tall" : ""}">${g.url
      ? `<a href="${esc(g.url)}" target="_blank" rel="noopener" aria-label="${esc(g.title)}，到 G-EIGHT 官網">${inner}</a>`
      : `<div tabindex="0">${inner}</div>`}</li>`;
  }

  function fillGenres() {
    const genres = [...new Set(GAMES.map((g) => g.genre))]; // catalog order: Creators' Zone, Enterprise, Rated
    $("#rank-genre").insertAdjacentHTML("beforeend", genres.map((g) => `<option>${esc(g)}</option>`).join(""));
    const years = [...new Set(GAMES.flatMap((g) => g.years || []))].sort((a, b) => b - a);
    $("#rank-year").insertAdjacentHTML("beforeend", years.map((y) => `<option value="${y}">${y}</option>`).join(""));
  }

  // ---------- editor ----------
  function renderGrid() {
    const cells = Array.from({ length: MAX }, (_, i) => {
      const g = byId(mine[i]);
      if (!g) {
        // Any empty box opens the picker; the game lands in the next free slot (highlighted)
        const next = i === mine.length;
        return `<button class="slot empty${next ? " next" : ""}" data-slot="${i}" type="button"
          aria-label="新增遊戲到第 ${mine.length + 1} 格"><span class="n">${i + 1}</span><span class="plus">+</span></button>`;
      }
      return `<div class="slot filled" data-slot="${i}" role="button" tabindex="0" aria-label="第 ${i + 1} 名：${esc(g.title)}。點擊更換，拖曳調整名次（鍵盤：Alt＋方向鍵）" style="background:${g.img ? `linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,0) 35%, rgba(0,0,0,0) 55%, rgba(0,0,0,.8)), url('${esc(g.img)}') center / cover, ` : ""}${gradient(g)}">
        <span class="n">${i + 1}</span>
        <div class="ctl">
          <button data-act="remove" data-i="${i}" title="移除">✕</button>
        </div>
        <span class="t">${esc(g.title)}</span>
      </div>`;
    });
    // Centre: the player's own picture if they uploaded one, else the 2026 key visual
    cells.splice(CENTER, 0, `<div class="slot baji${centerImg ? " own" : ""}">
      <label class="center-pick" title="${centerImg ? "更換中間的圖片" : "上傳自己的圖片取代主視覺"}">
        <img src="${centerImg ? esc(centerImg) : DEFAULT_CENTER_IMG}" alt="${centerImg ? "我的圖片" : "G-EIGHT 2026 主視覺"}" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.remove()" />
        ${centerImg ? "" : "<span class=\"cap\">G-EIGHT</span>"}
        <span class="center-hint">${centerImg ? "更換圖片" : "上傳自己的圖片"}</span>
        <input id="center-file" type="file" accept="image/*" />
      </label>
      ${centerImg ? `<button class="center-reset" type="button" title="改回主視覺" aria-label="改回主視覺">✕</button>` : ""}
    </div>`);
    const grid = $("#grid");
    grid.classList.toggle("pyramid", layout === "pyramid");
    if (layout === "pyramid") {
      // 1-3-5: centre picture on top, ranks 1-3, then ranks 4-8
      const centre = cells.splice(CENTER, 1)[0];
      grid.innerHTML = `<div class="prow r1">${centre}</div><div class="prow r2">${cells.slice(0, 3).join("")}</div><div class="prow r3">${cells.slice(3).join("")}</div>`;
    } else grid.innerHTML = cells.join("");
    $("#download").disabled = mine.length === 0;
    $("#copy-link").disabled = mine.length === 0;
    document.querySelectorAll("#share-row [data-share]").forEach((b) => (b.disabled = mine.length === 0));
    $("#clear").disabled = mine.length === 0;
  }

  // ---------- PC / console games ----------
  // Compare names without case, accents, spaces or punctuation: "pokemon" finds "Pokémon", "nier automata" "NieR:Automata"
  const plain = (s) => String(s).normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // The same with Roman numerals as digits, so "Baldur's Gate 3" finds "Baldur's Gate III" and the other way round
  const ROMAN = ["", "", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi"];
  const digits = (s) => plain(String(s).normalize("NFKC").replace(/\b[ivx]{1,5}\b/gi, (m) => { const n = ROMAN.indexOf(m.toLowerCase()); return n > 1 ? n : m; }));
  const keysOf = (...names) => [...new Set(names.filter(Boolean).flatMap((n) => [plain(n), digits(n)]))];

  async function loadWorld() {
    if (worldState !== "idle") return;
    worldState = "loading";
    try {
      const get = async (url) => { const r = await fetch(url); if (!r.ok) throw r.status; return r.json(); };
      // The manifest is asked for once a day and after each deploy; the list's own name changes with its content, so browsers keep it.
      const { file } = await get(`data/igdb/manifest.json?d=${new Date().toISOString().slice(0, 10)}${VERSION}`);
      world = (await get(`data/igdb/${encodeURIComponent(file)}`)).map(([id, name, zh, year, plats, cover, also, rated]) => {
        const g = worldGame(`w:${id}`, zh || name, cover, { en: zh ? name : "", year, plats, also, rated });
        g.keys = keysOf(g.title, g.en, ...also);
        return g;
      });
      worldById = new Map(world.map((g) => [g.id, g]));
      worldState = "ready";
      // games picked earlier take over a title or cover that has changed since
      picks = picks.map((g) => { const now = worldById.get(g.id); if (!now) return g; const { keys, ...rest } = now; return rest; });
      store(LS_WORLD, picks);
      if (!shared) renderGrid(); // a shared list is only previewed; leave it as it is
    } catch { // no list on this server, or no connection: only the G-EIGHT games are offered, and the next opening tries again
      worldState = "none";
    }
    $("#picker-credit").hidden = worldState !== "ready";
    if (target >= 0) renderResults();
    if (source === "world") renderBoard();
  }

  // 0 = the whole name, 1 = its beginning, 2 = somewhere else
  const closeness = (keys, qs) => Math.min(...keys.flatMap((k) => qs.map((q) => (k === q ? 0 : k.startsWith(q) ? 1 : 2))));
  const hasKey = (g, qs) => g.keys.some((k) => qs.some((q) => k.includes(q)));
  const searchWorld = (qs) => world.filter((g) => hasKey(g, qs)).map((g) => ({ g, n: closeness(g.keys, qs) }));
  const byCloseness = (hits) => hits.sort((a, b) => a.n - b.n).map((h) => h.g);

  // Best match first; on a tie the G-EIGHT games come before the others, which are in order of popularity
  function searchGames(q) {
    const ql = q.toLowerCase(), qs = keysOf(q).filter(Boolean);
    const hits = all().filter((g) => matches(g, ql)).map((g) => ({ g, n: closeness(keysOf(g.title, g.en), qs) }));
    return byCloseness([...hits, ...searchWorld(qs)]).slice(0, 50);
  }

  // ---------- picker popup ----------
  let target = -1; // slot index the picker fills; equal to mine.length means "append"

  function renderResults() {
    const q = $("#game-search").value.trim();
    const ul = $("#results");
    const ql = q.toLowerCase();
    const current = mine[target];
    // Empty query: browse the whole G-EIGHT catalog in booth order
    const found = q ? searchGames(q) : all().filter((g) => visible(g)).slice(0, 300);
    let html = found.map((g) => {
      const isCur = g.id === current;
      const has = mine.includes(g.id);
      return `<li class="${has ? "disabled" : ""}" data-id="${esc(g.id)}">
        ${cover(g)}
        <div class="meta"><b>${esc(g.title)}</b><small>${sub(g)}</small></div>
        <span class="add">${isCur ? "目前" : has ? "已選" : current ? "換上" : "+ 選擇"}</span></li>`;
    }).join("");
    if (q && worldState === "loading") html += `<li class="disabled none">正在載入更多遊戲…</li>`;
    else if (q && !found.length) html = `<li class="disabled none">找不到「${esc(q)}」。</li>`;
    const exact = [...all(), ...found].some((g) => g.title.toLowerCase() === ql || (g.en && g.en.toLowerCase() === ql));
    const boothQuery = /^[a-z]{2}-?\d+$/i.test(q); // a booth number, not a game name
    if (q && !exact && !boothQuery) {
      html += `<li data-new="${esc(q)}"><div class="cover" style="background:#2b3042">+</div>
        <div class="meta"><b>新增「${esc(q)}」</b><small>不在參展名單中的遊戲</small></div>
        <span class="add">+ 新增</span></li>`;
    }
    ul.innerHTML = html;
  }

  function persist() {
    store(LS_MINE, mine);
    store(LS_CUSTOM, custom);
    picks = mine.filter((id) => id.startsWith("w:")).map(byId).map(({ keys, ...g }) => g);
    store(LS_WORLD, picks);
    renderGrid();
    renderResults();
    renderBoard();
  }

  function addGame(id) {
    if (mine.includes(id) || !byId(id)) return;
    if (target >= 0 && target < mine.length) mine[target] = id; // replace the game in that box
    else if (mine.length < MAX) mine.push(id);
    else return;
    persist();
  }

  // Move the game at rank i to rank j; the others shift to make room
  function moveGame(i, j) {
    if (i === j || i < 0 || j < 0 || i >= mine.length) return;
    const [id] = mine.splice(i, 1);
    mine.splice(j, 0, id);
    persist();
  }

  function openPicker(i) {
    target = Math.min(i, mine.length);
    const g = byId(mine[target]);
    $("#picker-title").textContent = g ? `第 ${target + 1} 名：更換《${g.title}》` : `第 ${target + 1} 名：選擇遊戲`;
    $("#game-search").value = "";
    if (worldState === "none") worldState = "idle"; // the last download failed: try again
    loadWorld();
    renderResults();
    const d = $("#picker");
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    $("#results").scrollTop = 0;
    $("#game-search").focus();
  }

  function closePicker() {
    const d = $("#picker");
    if (d.close) d.close(); else d.removeAttribute("open");
    target = -1;
  }

  function addCustom(title) {
    title = title.trim().slice(0, 80);
    if (!title) return;
    let id = slug(title) || "game";
    const existing = byId(id);
    if (existing && existing.title.toLowerCase() === title.toLowerCase()) return addGame(id);
    if (existing) id += "-" + (custom.length + 1);
    custom.push({ id, title, year: "", genre: "Custom", seed: 0 });
    addGame(id);
  }

  // ---------- share link ----------
  // A PC / console game carries its cover and title (w:<id>~<cover>~<title>), so opening a link needs no game list.
  const encodeList = (ids) => ids.map((id) => {
    const g = byId(id);
    if (g && g.world) return `${id}~${g.cover}~${encodeURIComponent(g.title)}`;
    return g && g.genre === "Custom" ? "~" + encodeURIComponent(g.title) : id;
  }).join(",");

  function decodeList(str) {
    const out = [];
    for (const part of str.split(",").filter(Boolean).slice(0, MAX)) {
      if (part.startsWith("~")) {
        let title; try { title = decodeURIComponent(part.slice(1)).slice(0, 80); } catch { continue; }
        out.push({ custom: title });
      } else if (part.startsWith("w:")) {
        const m = part.match(/^(w:\d+)~([a-z0-9]*)~(.+)$/);
        let title; try { title = m && decodeURIComponent(m[3]).slice(0, 120); } catch { continue; }
        if (title) out.push({ id: m[1], world: worldGame(m[1], title, m[2]) });
      } else if (GAMES.some((g) => g.id === part)) out.push({ id: part });
    }
    return out;
  }

  function shareUrl() {
    return location.origin + location.pathname + "#l=" + encodeList(mine);
  }

  function checkHash() {
    const m = location.hash.match(/^#l=(.*)$/);
    if (!m) return;
    const list = decodeList(m[1]);
    if (!list.length) return;
    shared = list;
    $("#shared-banner").hidden = false;
    // Preview the shared list in the grid without touching the saved one
    const saved = mine;
    mine = list.map((x) => x.id || slug(x.custom));
    const tmpCustom = custom, tmpPicks = picks;
    picks = [...picks, ...list.filter((x) => x.world).map((x) => x.world)];
    custom = [...custom, ...list.filter((x) => x.custom).map((x) => ({ id: slug(x.custom), title: x.custom, year: "", genre: "Custom", seed: 0 }))];
    showTab("editor");
    renderGrid();
    $("#grid").style.pointerEvents = "none"; // preview only until adopted or dismissed
    // restore after preview render; adoption re-applies
    mine = saved; custom = tmpCustom; picks = tmpPicks;
  }

  function adoptShared() {
    if (!shared) return;
    mine = [];
    for (const x of shared) {
      if (x.custom) {
        const id = slug(x.custom) || "game";
        if (!byId(id)) custom.push({ id, title: x.custom, year: "", genre: "Custom", seed: 0 });
        mine.push(id);
      } else {
        if (x.world && !byId(x.id)) picks.push(x.world);
        mine.push(x.id);
      }
    }
    shared = null;
    $("#shared-banner").hidden = true;
    $("#grid").style.pointerEvents = "";
    history.replaceState(null, "", location.pathname);
    persist();
    say("已存成你的清單。");
  }

  const hasWorld = () => mine.some((id) => id.startsWith("w:"));

  // ---------- image export ----------
  function drawImage(kv = {}) { // kv: game id -> CORS-loaded key visual
    // 3:4 portrait: 1200 x 1600
    const W = 1200, H = 1600, GAP = 12, PAD = 48, HEAD = 290;
    // Box positions: "c" = centre picture, 0-7 = ranks
    const boxes = [];
    if (layout === "pyramid") {
      // three box sizes, widest rows nearly edge to edge, filling the 3:4 height
      const rows = [[460, ["c"]], [310, [0, 1, 2]], [220, [3, 4, 5, 6, 7]]];
      let y = HEAD + 20;
      for (const [S, ids] of rows) {
        const rowW = ids.length * S + (ids.length - 1) * GAP;
        ids.forEach((id, k) => boxes.push({ id, x: (W - rowW) / 2 + k * (S + GAP), y, S }));
        y += S + 30;
      }
    } else {
      const S = 360;
      for (let cell = 0; cell < 9; cell++) {
        const id = cell === CENTER ? "c" : cell < CENTER ? cell : cell - 1;
        boxes.push({ id, x: PAD + (cell % 3) * (S + GAP), y: HEAD + Math.floor(cell / 3) * (S + GAP), S });
      }
    }
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    const bg = x.createLinearGradient(0, 0, 0, H); // snowy sky of the 2026 key visual
    bg.addColorStop(0, "#cbd5dc"); bg.addColorStop(.35, "#e6ebee"); bg.addColorStop(1, "#f4f5f4");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = "#4a68a6"; x.font = "700 30px system-ui, sans-serif"; x.textBaseline = "alphabetic";
    x.fillText("G-EIGHT", PAD, 130);
    // ININ and DIDI stand beside the name, as they do next to the name field on the page
    let castW = 0;
    for (const [im, h] of [[CAST.inin, 150], [CAST.didi, 132]]) {
      if (!(im.complete && im.naturalWidth)) continue;
      const w = im.naturalWidth * h / im.naturalHeight;
      castW += w + 18;
      x.drawImage(im, W - PAD - castW + 18, 250 - h, w, h);
    }
    x.fillStyle = "#34424d";
    const title = titleText();
    let fs = 76; // shrink a long name until the title fits on one line
    do { x.font = `800 ${fs}px system-ui, sans-serif`; } while (x.measureText(title).width > W - PAD * 2 - castW - 12 && (fs -= 4) > 28);
    x.fillText(title, PAD, 225);
    for (const { id, x: px, y: py, S } of boxes) {
     if (id === "c") {
      x.fillStyle = "#dfe6ea"; x.fillRect(px, py, S, S);
      const ci = centerCanvasImg();
      if (ci && ci.complete && ci.naturalWidth) {
        // fill the square (cover)
        const r = Math.max(S / ci.naturalWidth, S / ci.naturalHeight);
        const w = ci.naturalWidth * r, h = ci.naturalHeight * r;
        x.save(); x.beginPath(); x.rect(px, py, S, S); x.clip();
        x.drawImage(ci, px + (S - w) / 2, py + (S - h) / 2, w, h);
        x.restore();
      } else {
        x.fillStyle = "#4a68a6"; x.font = `800 ${Math.round(S / 6)}px system-ui, sans-serif`; x.textAlign = "center";
        x.fillText("G-EIGHT", px + S / 2, py + S / 2 + S / 18); x.textAlign = "start";
      }
      continue;
     }
      const i = id;
      const g = byId(mine[i]);
      if (!g) {
        x.strokeStyle = "#b9c4cb"; x.lineWidth = 3; x.setLineDash([10, 8]);
        x.strokeRect(px + 1.5, py + 1.5, S - 3, S - 3); x.setLineDash([]);
        continue;
      }
      const h = hue(g.id);
      const grad = x.createLinearGradient(px, py, px + S, py + S);
      grad.addColorStop(0, `hsl(${h} 60% 42%)`); grad.addColorStop(1, `hsl(${(h + 50) % 360} 65% 28%)`);
      x.fillStyle = grad; x.fillRect(px, py, S, S);
      const im = kv[g.id];
      if (im) {
        // cover-fit the key visual, then darken top and bottom so the rank and title stay readable
        const r = Math.max(S / im.naturalWidth, S / im.naturalHeight);
        const w = im.naturalWidth * r, hh = im.naturalHeight * r;
        x.save(); x.beginPath(); x.rect(px, py, S, S); x.clip();
        x.drawImage(im, px + (S - w) / 2, py + (S - hh) / 2, w, hh);
        const shade = x.createLinearGradient(0, py, 0, py + S);
        shade.addColorStop(0, "rgba(0,0,0,.45)"); shade.addColorStop(.3, "rgba(0,0,0,0)");
        shade.addColorStop(.55, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(0,0,0,.85)");
        x.fillStyle = shade; x.fillRect(px, py, S, S);
        x.restore();
      }
      // text scales with the box (pyramid boxes come in three sizes)
      const m = Math.round(S * 0.05), nf = Math.round(S * 0.11), tf = Math.max(18, Math.round(S * 0.08));
      x.fillStyle = "rgba(255,255,255,.9)"; x.font = `800 ${nf}px system-ui, sans-serif`;
      x.fillText(String(i + 1), px + m, py + m + nf * 0.85);
      x.fillStyle = "#fff"; x.font = `700 ${tf}px system-ui, sans-serif`;
      const lines = wrap(x, g.title, S - m * 2).slice(-3);
      lines.forEach((ln, k) => x.fillText(ln, px + m, py + S - m - (lines.length - 1 - k) * tf * 1.2));
    }
    x.fillStyle = "#7a8891"; x.font = "500 26px system-ui, sans-serif";
    x.fillText(hasWorld() ? "G8est · 部分遊戲封面來自 IGDB.com" : "G8est · G-EIGHT 歷屆參展遊戲", PAD, H - 80);
    return c;
  }

  function wrap(ctx, text, maxW) {
    // CJK titles have no spaces: break them per character
    const words = /\s/.test(text) ? text.split(/\s+/) : [...text], lines = [];
    const sep = /\s/.test(text) ? " " : "";
    let cur = "";
    for (const w of words) {
      const t = cur ? cur + sep + w : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // CORS copy of the default centre picture for the canvas. If the host refuses CORS it simply doesn't load,
  // and the image shows the name instead (a non-CORS image would block the export).
  const CAST = Object.fromEntries(["inin", "didi"].map((n) => {
    const im = new Image(); im.src = `assets/chars/${n}.png`; return [n, im];
  }));
  let defaultImg = new Image();
  defaultImg.crossOrigin = "anonymous";
  defaultImg.src = DEFAULT_CENTER_IMG;
  let ownImg = null; // decoded copy of the uploaded centre picture
  function centerCanvasImg() {
    if (!centerImg) return defaultImg;
    if (!ownImg || ownImg.src !== centerImg) { ownImg = new Image(); ownImg.src = centerImg; }
    return ownImg;
  }
  const titleText = () => `${myName.trim() || "我"}的G8est`;

  // Shrink an uploaded picture so it fits in localStorage (longest side 800px)
  async function readCenterFile(file) {
    if (!file || !file.type.startsWith("image/")) return say("請選擇圖片檔。");
    try {
      const url = URL.createObjectURL(file);
      const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const r = Math.min(1, 800 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * r); c.height = Math.round(im.naturalHeight * r);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let data = c.toDataURL("image/webp", 0.85);
      if (!data.startsWith("data:image/webp")) data = c.toDataURL("image/jpeg", 0.85); // Safari can't encode WebP
      centerImg = data;
      store(LS_CENTER, centerImg);
      try { if (localStorage.getItem(LS_CENTER) === null) say("圖片已換上，但瀏覽器無法記住它。"); } catch { /* no storage */ }
      renderGrid();
    } catch { say("無法讀取這張圖片。"); }
  }

  // Key visuals for the share image, loaded with CORS (geight.io sends Access-Control-Allow-Origin).
  // A game whose image fails or takes too long keeps its coloured tile.
  const kvCache = new Map();
  function loadCors(url) {
    if (!kvCache.has(url)) {
      kvCache.set(url, new Promise((done) => {
        const im = new Image();
        im.crossOrigin = "anonymous";
        const t = setTimeout(() => done(null), 15000);
        im.onload = () => { clearTimeout(t); done(im); };
        im.onerror = () => { clearTimeout(t); kvCache.delete(url); done(null); };
        im.src = url;
      }));
    }
    return kvCache.get(url);
  }

  async function makeBlob() {
    const kv = {};
    // the default picture is loaded once at start; if that attempt failed, try again now
    if (!centerImg && defaultImg.complete && !defaultImg.naturalWidth) {
      defaultImg = new Image();
      defaultImg.crossOrigin = "anonymous";
      defaultImg.src = DEFAULT_CENTER_IMG;
    }
    await Promise.all(Object.values(CAST).map((im) => im.decode().catch(() => {})));
    const ci = centerCanvasImg();
    if (ci && !(ci.complete && ci.naturalWidth)) {
      await new Promise((ok) => { ci.addEventListener("load", ok); ci.addEventListener("error", ok); setTimeout(ok, 10000); });
    }
    await Promise.all(mine.map(async (id) => {
      const g = byId(id);
      if (g && g.img) { const im = await loadCors(g.img); if (im) kv[id] = im; }
    }));
    let canvas = drawImage(kv);
    try { canvas.toDataURL(); } catch { canvas = drawImage(); } // a tainted canvas can't be exported
    // JPEG, at the best quality that keeps the file at or under 1 MB (smaller size only as a last resort)
    const MAX = 1024 * 1024;
    const jpeg = (cv, q) => new Promise((ok) => cv.toBlob(ok, "image/jpeg", q));
    let blob = null;
    for (const q of [0.92, 0.85, 0.78, 0.7, 0.6, 0.5]) {
      blob = await jpeg(canvas, q);
      if (!blob || blob.size <= MAX) return blob;
    }
    for (const r of [0.85, 0.7, 0.55]) {
      const small = document.createElement("canvas");
      small.width = Math.round(canvas.width * r); small.height = Math.round(canvas.height * r);
      small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
      blob = await jpeg(small, 0.8);
      if (!blob || blob.size <= MAX) return blob;
    }
    return blob;
  }

  async function download() {
    say("產生圖片中…");
    const blob = await makeBlob();
    {
      if (!blob) return say("無法產生圖片。");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "g8est.jpg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  }

  // ---------- share to social media ----------
  function shareText() {
    const names = mine.map(byId).filter(Boolean).map((g) => g.title);
    const top = names.slice(0, 3).join("、") + (names.length > 3 ? "…" : "");
    return `${titleText()}：${top}\n你最愛的${hasWorld() ? "" : " G-EIGHT "}遊戲是哪款？ #G8est #GEIGHT`;
  }
  // Facebook, X, LINE and Threads share the list link. Instagram takes no links, so it gets the picture instead.
  // On a phone these https links are the ones the apps claim (universal / app links), so a tap opens the
  // installed app with the post filled in; without the app they open the same page in the browser.
  const SHARE = {
    facebook: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`,
    x: (u, t) => `https://x.com/intent/post?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}`,
    line: (u, t, phone) => phone
      ? `https://line.me/R/share?text=${encodeURIComponent(t + "\n" + u)}` // LINE's own app link
      : `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}`,
    threads: (u, t) => `https://www.threads.net/intent/post?text=${encodeURIComponent(t + "\n" + u)}`,
  };
  const isPhone = () => matchMedia("(pointer: coarse)").matches;
  const canShareFiles = () => isPhone() && !!navigator.canShare &&
    navigator.canShare({ files: [new File([""], "t.jpg", { type: "image/jpeg" })] });

  function shareTo(where) {
    if (!mine.length) return say("先選幾款遊戲再分享。");
    if (where === "instagram") return shareInstagram();
    const phone = isPhone();
    const url = SHARE[where](shareUrl(), shareText(), phone);
    if (phone) {
      // A plain link tap, not a sized pop-up window: phones hand app links to the installed app only then.
      const a = document.createElement("a");
      a.href = url; a.target = "_blank"; a.rel = "noopener";
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    const tab = window.open(url, "_blank", "width=640,height=640");
    if (tab) tab.opener = null;
    else say("瀏覽器擋住了分享視窗，請允許彈出視窗後再試一次。", 6000);
  }

  // Instagram has no web share link: on a phone the system share sheet hands the picture to the app;
  // on a computer the picture is downloaded and Instagram opens, with the caption copied.
  async function shareInstagram() {
    const text = shareText();
    const copied = navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
    const mobile = canShareFiles();
    const tab = mobile ? null : window.open("https://www.instagram.com/", "_blank");
    if (tab) tab.opener = null;
    say("產生圖片中…");
    const blob = await makeBlob();
    if (!blob) return say("無法產生圖片。");
    if (mobile) {
      try {
        await navigator.share({ files: [new File([blob], "g8est.jpg", { type: "image/jpeg" })], text });
        say((await copied) ? "說明文字已複製，可在 Instagram 貼上。" : "", 6000);
      } catch (e) { if (e.name !== "AbortError") say("無法分享，請改用下載圖片。"); }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "g8est.jpg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say(`圖片已下載${(await copied) ? "、說明文字已複製" : ""}，在 Instagram 發文時選這張圖${tab ? "" : "（請自行開啟 Instagram）"}。`, 9000);
  }

  // ---------- misc UI ----------
  let statusTimer;
  function say(msg, ms = 3000) {
    const el = $("#status");
    el.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (el.textContent = ""), ms);
  }

  let fitName = () => {};

  // ---------- landing page ----------
  // Shown on each visit until the visitor signs in with Steam or picks 不登入繼續 (remembered for this tab
  // session). Share links and the return from Steam skip it.
  const SS_ENTERED = "g8est.entered";
  function leaveLanding(tab = "editor") {
    try { sessionStorage.setItem(SS_ENTERED, "1"); } catch {}
    if (!document.body.classList.contains("landing-on")) return;
    document.body.classList.remove("landing-on");
    showTab(tab);
  }
  function initLanding() {
    let entered = false;
    try { entered = sessionStorage.getItem(SS_ENTERED) === "1"; } catch {}
    if (entered || /^#l=/.test(location.hash)) document.body.classList.remove("landing-on");
    $("#landing-skip").addEventListener("click", () => leaveLanding());
  }

  function showTab(name) {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("is-active", p.id === name));
    window.scrollTo({ top: 0 });
    if (name === "editor") fitName(); // a hidden field measures 0 wide, so size it once it shows
  }

  function bind() {
    document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    $("#rank-search").addEventListener("input", renderBoard);
    $("#rank-genre").addEventListener("change", renderBoard);
    $("#rank-year").addEventListener("change", renderBoard);
    // segmented switches: ranking view and top-8 layout
    const seg = (sel, attr, get, set) => {
      const sync = () => document.querySelectorAll(`${sel} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === get())));
      document.querySelectorAll(`${sel} button`).forEach((b) => b.addEventListener("click", () => { set(b.dataset[attr]); sync(); }));
      sync();
    };
    seg("#view-seg", "view", () => view, (v) => { view = v; store(LS_VIEW, v); renderBoard(); });
    seg("#source-seg", "source", () => source, (v) => {
      source = v;
      if (v === "world") { if (worldState === "none") worldState = "idle"; loadWorld(); }
      renderBoard();
    });
    seg("#layout-seg", "layout", () => layout, (v) => { layout = v; store(LS_LAYOUT, v); renderGrid(); });
    $("#game-search").addEventListener("input", renderResults);
    $("#game-search").addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const first = $("#results li:not(.disabled)");
      if (first) first.click();
    });

    $("#results").addEventListener("click", (e) => {
      const li = e.target.closest("li");
      if (!li || li.classList.contains("disabled")) return;
      if (li.dataset.new !== undefined) addCustom(li.dataset.new); else addGame(li.dataset.id);
      closePicker();
    });
    $("#picker-close").addEventListener("click", closePicker);
    $("#picker").addEventListener("close", () => (target = -1));
    // Click on the dimmed backdrop closes the popup
    $("#picker").addEventListener("click", (e) => { if (e.target === e.currentTarget) closePicker(); });

    $("#grid").addEventListener("keydown", (e) => {
      if (!e.target.matches(".slot.filled")) return;
      const i = +e.target.dataset.slot;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPicker(i); return; }
      // Alt + arrow keys move a game up or down the ranking
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (e.altKey && step) {
        e.preventDefault();
        const j = i + step;
        if (j < 0 || j >= mine.length) return;
        moveGame(i, j);
        $(`#grid .slot.filled[data-slot="${j}"]`)?.focus();
      }
    });

    // Drag a filled box onto another box to change its rank (pointer events: mouse, pen and touch)
    let drag = null, justDragged = false;
    const endDrag = () => {
      if (!drag) return;
      drag.ghost?.remove();
      drag.el.classList.remove("dragging");
      document.querySelectorAll("#grid .drop").forEach((d) => d.classList.remove("drop"));
      drag = null;
    };
    const dropTarget = (x, y) => {
      const t = document.elementFromPoint(x, y)?.closest("#grid [data-slot]");
      return t && t !== drag.el ? t : null;
    };
    $("#grid").addEventListener("pointerdown", (e) => {
      const el = e.target.closest(".slot.filled");
      if (!el || e.target.closest("button") || e.button > 0) return;
      drag = { el, i: +el.dataset.slot, x0: e.clientX, y0: e.clientY, on: false };
    });
    window.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
        drag.on = true;
        const r = drag.el.getBoundingClientRect();
        drag.dx = drag.x0 - r.left; drag.dy = drag.y0 - r.top;
        drag.ghost = drag.el.cloneNode(true);
        drag.ghost.classList.add("ghost");
        Object.assign(drag.ghost.style, { width: r.width + "px", height: r.height + "px" });
        document.body.append(drag.ghost);
        drag.el.classList.add("dragging");
      }
      e.preventDefault();
      drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(-3deg)`;
      const t = dropTarget(e.clientX, e.clientY);
      document.querySelectorAll("#grid .drop").forEach((d) => d !== t && d.classList.remove("drop"));
      t?.classList.add("drop");
    });
    window.addEventListener("pointerup", (e) => {
      if (!drag) return;
      if (drag.on) {
        const t = dropTarget(e.clientX, e.clientY);
        const from = drag.i;
        endDrag();
        justDragged = true; setTimeout(() => (justDragged = false), 0); // swallow the click that follows
        if (t) moveGame(from, Math.min(+t.dataset.slot, mine.length - 1));
      } else drag = null;
    });
    window.addEventListener("pointercancel", endDrag);

    $("#grid").addEventListener("change", (e) => {
      if (e.target.id === "center-file") readCenterFile(e.target.files[0]);
    });

    $("#name").value = myName;
    // Size the name field to its text (or placeholder) using a hidden mirror with the same font
    const mirror = document.createElement("span");
    mirror.className = "name-mirror";
    $("#name").after(mirror);
    fitName = () => {
      mirror.textContent = $("#name").value || $("#name").placeholder;
      $("#name").style.width = mirror.offsetWidth + 26 + "px"; // + padding and border
    };
    fitName();
    if (document.fonts) document.fonts.ready.then(fitName);
    $("#name").addEventListener("input", () => { myName = $("#name").value; store(LS_NAME, myName); fitName(); });

    $("#grid").addEventListener("click", (e) => {
      if (justDragged) return;
      if (e.target.closest(".center-reset")) { centerImg = ""; store(LS_CENTER, ""); renderGrid(); return; }
      const b = e.target.closest("button[data-act]");
      if (!b) {
        const slot = e.target.closest("[data-slot]");
        if (slot && !slot.disabled) openPicker(+slot.dataset.slot);
        return;
      }
      if (b.dataset.act === "remove") { mine.splice(+b.dataset.i, 1); persist(); }
    });

    $("#download").addEventListener("click", download);
    document.querySelectorAll("#share-row [data-share]").forEach((b) => b.addEventListener("click", () => shareTo(b.dataset.share)));
    $("#clear").addEventListener("click", () => { mine = []; persist(); });
    $("#copy-link").addEventListener("click", async () => {
      const url = shareUrl();
      try { await navigator.clipboard.writeText(url); say("已複製連結。"); }
      catch { say("無法複製，請手動複製網址列。"); }
    });
    $("#use-shared").addEventListener("click", adoptShared);
    $("#dismiss-shared").addEventListener("click", () => {
      shared = null;
      $("#shared-banner").hidden = true;
      $("#grid").style.pointerEvents = "";
      history.replaceState(null, "", location.pathname);
      renderGrid();
    });
  }

  // ---------- Steam account link (server: api/steam/*.php) ----------
  // Only the server can verify a Steam sign-in, so on a static preview the panel just says it is unavailable.
  const STEAM_MSG = {
    cancelled: "已取消 Steam 登入。",
    expired: "登入逾時，請再試一次。",
    error: "Steam 登入沒有成功，請再試一次。",
  };
  const steamPost = (url, body = "") => fetch(url, {
    method: "POST", credentials: "same-origin", body,
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-G8est": "1" },
  }).then((r) => r.json());

  function renderSteam(me) {
    const box = $("#steam");
    const on = !!(me && me.linked);
    box.querySelector(".steam-in").hidden = !on;
    box.hidden = !on && !$("#steam-msg").textContent;
    if (!on) return;
    leaveLanding(); // signed in: straight to picking the top eight
    $("#steam-avatar").src = me.avatar || "";
    $("#steam-avatar").hidden = !me.avatar;
    $("#steam-name").textContent = me.name || me.steamid;
    $("#steam-name").href = me.profileUrl || `https://steamcommunity.com/profiles/${me.steamid}`;
  }

  function steamUnavailable(text) {
    $("#steam-login").classList.add("is-disabled");
    $("#steam-login").setAttribute("aria-disabled", "true");
    $("#steam-login").removeAttribute("href");
    $("#landing-msg").textContent = text;
  }
  const steamSay = (text) => { $("#steam-msg").textContent = text; $("#steam").hidden = false; };

  async function initSteam() {
    const m = location.hash.match(/^#steam=(\w+)$/);
    if (m) {
      history.replaceState(null, "", location.pathname);
      if (m[1] === "linked") leaveLanding(); // the panel itself shows the account
      else $("#landing-msg").textContent = STEAM_MSG[m[1]] || ""; // cancelled or failed: back on the landing page
    }
    $("#steam-logout").addEventListener("click", async () => {
      try { steamSay("已登出 Steam。"); renderSteam(await steamPost("api/steam/logout.php")); }
      catch { steamSay("登出失敗，請再試一次。"); }
    });
    $("#steam-forget").addEventListener("click", async () => {
      if (!confirm("解除 Steam 連結，並刪除我們存的帳號名稱、頭像和願望清單？")) return;
      try { steamSay("已解除連結並刪除資料。"); renderSteam(await steamPost("api/steam/logout.php?forget=1")); }
      catch { steamSay("刪除失敗，請再試一次。"); }
    });
    try {
      const r = await fetch("api/steam/me.php", { credentials: "same-origin" });
      const me = await r.json(); // a static host returns the PHP source or a 404 page: not JSON
      if (!r.ok) return steamUnavailable(me.message || "Steam 連結暫時無法使用。");
      renderSteam(me);
    } catch {
      steamUnavailable("這個預覽沒有伺服器，無法連結 Steam。部署到 g8est.geight.io 後才能使用。");
    }
  }

  initLanding();
  fillGenres();
  bind();
  watchBoardEnd();
  initSteam();
  renderGrid();
  renderBoard();
  checkHash();
})();
