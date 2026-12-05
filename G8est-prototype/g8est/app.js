(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const LS_MINE = "g8est.mine";
  const LS_CUSTOM = "g8est.custom";
  const LS_R18 = "g8est.r18";
  const LS_NAME = "g8est.name";
  const LS_VIEW = "g8est.view";     // ranking view: "list" or "kv" (key-visual grid)
  const LS_LAYOUT = "g8est.layout"; // top-8 layout: "grid" (3x3) or "pyramid" (1-3-5)
  const LS_CENTER = "g8est.center"; // the player's own centre image (data URL), replaces 霸姬
  const MAX = 8;
  const CENTER = 4; // grid cell (0-8) that holds 霸姬 instead of a pick
  // 霸姬 artwork, linked by URL for now (Drive: [26_4-09] 2026 霸姬 / Ｑ版霸姬2026.png).
  // Swap in the geight.io media URL once it is uploaded there.
  const BAJI_IMG = "https://lh3.googleusercontent.com/d/16AAny1jQiYHUDkzDfgpNC6yu_gx7bpe9=s800";

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let custom = load(LS_CUSTOM, []);   // games users added that aren't in the catalog
  let mine = load(LS_MINE, []);       // ordered array of game ids, max 8
  let shared = null;                  // list parsed from a share link, not yet adopted
  let showRated = load(LS_R18, false); // 18+ (HH booth) games are hidden unless turned on
  let myName = load(LS_NAME, "");
  let centerImg = load(LS_CENTER, "");   // "" = use 霸姬
  let view = load(LS_VIEW, "list");
  let layout = load(LS_LAYOUT, "grid");

  const all = () => [...GAMES, ...custom];
  const byId = (id) => all().find((g) => g.id === id);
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
    ? `<img src="${esc(g.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}</div>`;
  // Secondary line: English title (if different), developer, zone, booth
  const sub = (g) => [g.en, g.dev, g.genre === "Custom" ? "自訂" : g.genre, g.year].filter(Boolean).map(esc).join(" · ");
  const visible = (g) => showRated || !g.rated || mine.includes(g.id);
  const matches = (g, ql) => [g.title, g.en, g.dev, g.year].some((v) => v && String(v).toLowerCase().includes(ql));

  // ---------- scoring ----------
  function leaderboard() {
    const rows = all().map((g) => ({ g, points: g.seed, lists: Math.round(g.seed / 4.5), inMine: false }));
    const map = new Map(rows.map((r) => [r.g.id, r]));
    mine.forEach((id, i) => {
      const r = map.get(id);
      if (r) { r.points += MAX - i; r.lists += 1; r.inMine = true; }
    });
    rows.sort((a, b) => b.points - a.points); // ties keep catalog order: newest year first, then booth
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  }

  // ---------- rankings view ----------
  function renderBoard() {
    const q = $("#rank-search").value.trim().toLowerCase();
    const genre = $("#rank-genre").value;
    const yr = Number($("#rank-year").value);
    const rows = leaderboard();
    const top = Math.max(1, rows[0] ? rows[0].points : 1);
    const shown = rows.filter((r) => visible(r.g) && (!genre || r.g.genre === genre) && (!yr || (r.g.years || []).includes(yr)) && (!q || matches(r.g, q)));
    $("#board").classList.toggle("kv", view === "kv");
    if (view === "kv") {
      $("#board").innerHTML = shown.length ? shown.map(kvCard).join("") : `<li class="empty">找不到符合的遊戲。</li>`;
      return;
    }
    $("#board").innerHTML = shown.length
      ? shown.map((r) => `
        <li class="row${r.inMine ? " mine" : ""}">
          <div class="rk">${r.rank}</div>
          ${r.g.url ? `<a class="cover-link" href="${esc(r.g.url)}" target="_blank" rel="noopener" aria-label="${esc(r.g.title)} 官網頁面">${cover(r.g)}</a>` : cover(r.g)}
          <div class="meta">
            ${r.g.url
              ? `<a class="title" href="${esc(r.g.url)}" target="_blank" rel="noopener" title="到 G-EIGHT 官網看《${esc(r.g.title)}》">${esc(r.g.title)} <span class="ext">↗</span></a>`
              : `<b title="${esc(r.g.title)}">${esc(r.g.title)}</b>`}
            <small>${sub(r.g)}${r.inMine ? " · 在你的清單" : ""}</small>
            <div class="bar"><i style="width:${r.points ? Math.max(2, (r.points / top) * 100) : 0}%"></i></div>
          </div>
          <div class="score"><b>${r.points}</b><small>${r.lists} 份清單</small></div>
        </li>`).join("")
      : `<li class="empty">找不到符合的遊戲。</li>`;
  }

  // Key-visual card for the ranking grid; the overlay with exhibitor info shows on hover / keyboard focus
  function kvCard(r) {
    const g = r.g;
    const facts = [
      ["開發者", g.dev],
      ["參展單位", g.exh],
      ["參展年份", (g.years || []).join("、")],
      ["攤位", [g.booth, g.genre].filter(Boolean).join(" · ")],
    ].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
    const inner = `
      <div class="kv-img" style="background:${gradient(g)}"><span class="ini">${esc(initials(g.title))}</span>${g.img
        ? `<img src="${esc(g.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />` : ""}</div>
      <span class="kv-rank">${r.rank}</span>
      <div class="kv-foot"><b>${esc(g.title)}</b><span class="kv-pts">${r.points} 分</span></div>
      <div class="kv-info">
        <b>${esc(g.title)}</b>${g.en ? `<small>${esc(g.en)}</small>` : ""}
        <dl>${facts}</dl>
        ${g.intro ? `<p>${esc(g.intro)}</p>` : ""}
        ${g.url ? `<span class="go">前往官網 ↗</span>` : ""}
      </div>`;
    return `<li class="kv-card${r.inMine ? " mine" : ""}">${g.url
      ? `<a href="${esc(g.url)}" target="_blank" rel="noopener" aria-label="第 ${r.rank} 名 ${esc(g.title)}，到 G-EIGHT 官網">${inner}</a>`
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
    // Centre: the player's own picture if they uploaded one, else 霸姬
    cells.splice(CENTER, 0, `<div class="slot baji${centerImg ? " own" : ""}">
      <label class="center-pick" title="${centerImg ? "更換中間的圖片" : "上傳自己的圖片取代霸姬"}">
        <img src="${centerImg ? esc(centerImg) : BAJI_IMG}" alt="${centerImg ? "我的圖片" : "霸姬"}" crossorigin="anonymous" referrerpolicy="no-referrer" onerror="this.remove()" />
        ${centerImg ? "" : "<span class=\"cap\">霸姬</span>"}
        <span class="center-hint">${centerImg ? "更換圖片" : "上傳自己的圖片"}</span>
        <input id="center-file" type="file" accept="image/*" />
      </label>
      ${centerImg ? `<button class="center-reset" type="button" title="改回霸姬" aria-label="改回霸姬">✕</button>` : ""}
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
    $("#clear").disabled = mine.length === 0;
  }

  // ---------- picker popup ----------
  let target = -1; // slot index the picker fills; equal to mine.length means "append"

  function renderResults() {
    const q = $("#game-search").value.trim();
    const ul = $("#results");
    const ql = q.toLowerCase();
    const current = mine[target];
    const pool = all().filter(visible);
    // Empty query: browse the whole catalog in booth order
    const found = (q ? pool.filter((g) => matches(g, ql)) : pool).slice(0, q ? 50 : 300);
    let html = found.map((g) => {
      const isCur = g.id === current;
      const has = mine.includes(g.id);
      return `<li class="${has ? "disabled" : ""}" data-id="${esc(g.id)}">
        ${cover(g)}
        <div class="meta"><b>${esc(g.title)}</b><small>${sub(g)}</small></div>
        <span class="add">${isCur ? "目前" : has ? "已選" : current ? "換上" : "+ 選擇"}</span></li>`;
    }).join("");
    if (q && !found.length) html = `<li class="disabled none">找不到「${esc(q)}」。</li>`;
    const exact = all().some((g) => g.title.toLowerCase() === ql || (g.en && g.en.toLowerCase() === ql));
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
  const encodeList = (ids) => ids.map((id) => {
    const g = byId(id);
    return g && g.genre === "Custom" ? "~" + encodeURIComponent(g.title) : id;
  }).join(",");

  function decodeList(str) {
    const out = [];
    for (const part of str.split(",").filter(Boolean).slice(0, MAX)) {
      if (part.startsWith("~")) {
        let title; try { title = decodeURIComponent(part.slice(1)).slice(0, 80); } catch { continue; }
        out.push({ custom: title });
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
    const tmpCustom = custom;
    custom = [...custom, ...list.filter((x) => x.custom).map((x) => ({ id: slug(x.custom), title: x.custom, year: "", genre: "Custom", seed: 0 }))];
    showTab("editor");
    renderGrid();
    $("#grid").style.pointerEvents = "none"; // preview only until adopted or dismissed
    // restore after preview render; adoption re-applies
    mine = saved; custom = tmpCustom;
  }

  function adoptShared() {
    if (!shared) return;
    mine = [];
    for (const x of shared) {
      if (x.custom) {
        const id = slug(x.custom) || "game";
        if (!byId(id)) custom.push({ id, title: x.custom, year: "", genre: "Custom", seed: 0 });
        mine.push(id);
      } else mine.push(x.id);
    }
    shared = null;
    $("#shared-banner").hidden = true;
    $("#grid").style.pointerEvents = "";
    history.replaceState(null, "", location.pathname);
    persist();
    say("已存成你的清單。");
  }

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
    x.fillStyle = "#0e1016"; x.fillRect(0, 0, W, H);
    x.fillStyle = "#ffb020"; x.font = "700 30px system-ui, sans-serif"; x.textBaseline = "alphabetic";
    x.fillText("G-EIGHT", PAD, 130);
    x.fillStyle = "#eceef4";
    const title = titleText();
    let fs = 76; // shrink a long name until the title fits on one line
    do { x.font = `800 ${fs}px system-ui, sans-serif`; } while (x.measureText(title).width > W - PAD * 2 && (fs -= 4) > 28);
    x.fillText(title, PAD, 225);
    for (const { id, x: px, y: py, S } of boxes) {
     if (id === "c") {
      x.fillStyle = "#2a2208"; x.fillRect(px, py, S, S);
      const ci = centerCanvasImg();
      if (ci && ci.complete && ci.naturalWidth) {
        // own picture fills the square; 霸姬 is fitted whole
        const r = (centerImg ? Math.max : Math.min)(S / ci.naturalWidth, S / ci.naturalHeight);
        const w = ci.naturalWidth * r, h = ci.naturalHeight * r;
        x.save(); x.beginPath(); x.rect(px, py, S, S); x.clip();
        x.drawImage(ci, px + (S - w) / 2, py + (S - h) / 2, w, h);
        x.restore();
      } else {
        x.fillStyle = "#ffb020"; x.font = `800 ${Math.round(S / 6)}px system-ui, sans-serif`; x.textAlign = "center";
        x.fillText("霸姬", px + S / 2, py + S / 2 + S / 18); x.textAlign = "start";
      }
      continue;
     }
      const i = id;
      const g = byId(mine[i]);
      if (!g) {
        x.strokeStyle = "#262b38"; x.lineWidth = 3; x.setLineDash([10, 8]);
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
    x.fillStyle = "#8a91a6"; x.font = "500 26px system-ui, sans-serif";
    x.fillText("G8est · G-EIGHT 歷屆參展遊戲", PAD, H - 80);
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

  // CORS copy of 霸姬 for the canvas. If the host refuses CORS it simply doesn't load,
  // and the image shows the name instead (a non-CORS image would block the export).
  let bajiImg = new Image();
  bajiImg.crossOrigin = "anonymous";
  bajiImg.src = BAJI_IMG;
  let ownImg = null; // decoded copy of the uploaded centre picture
  function centerCanvasImg() {
    if (!centerImg) return bajiImg;
    if (!ownImg || ownImg.src !== centerImg) { ownImg = new Image(); ownImg.src = centerImg; }
    return ownImg;
  }
  const titleText = () => `${myName.trim() || "我"}的G8 est`;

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

  async function download() {
    say("產生圖片中…");
    const kv = {};
    // 霸姬 is loaded once at start; if that attempt failed, try again now
    if (!centerImg && bajiImg.complete && !bajiImg.naturalWidth) {
      bajiImg = new Image();
      bajiImg.crossOrigin = "anonymous";
      bajiImg.src = BAJI_IMG;
    }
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
    canvas.toBlob((blob) => {
      if (!blob) return say("無法產生圖片。");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "g8est.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  }

  // ---------- misc UI ----------
  let statusTimer;
  function say(msg) {
    const el = $("#status");
    el.textContent = msg;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (el.textContent = ""), 3000);
  }

  function showTab(name) {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("is-active", p.id === name));
    window.scrollTo({ top: 0 });
  }

  function bind() {
    document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    document.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.goto)));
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
    seg("#layout-seg", "layout", () => layout, (v) => { layout = v; store(LS_LAYOUT, v); renderGrid(); });
    document.querySelectorAll(".r18").forEach((c) => {
      c.checked = showRated;
      c.addEventListener("change", () => {
        showRated = c.checked;
        document.querySelectorAll(".r18").forEach((o) => (o.checked = showRated));
        store(LS_R18, showRated);
        renderBoard();
        renderResults();
      });
    });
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
    const fitName = () => {
      mirror.textContent = $("#name").value || $("#name").placeholder;
      $("#name").style.width = mirror.offsetWidth + 12 + "px";
    };
    fitName();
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
    linked: "已連結 Steam 帳號。",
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
    box.querySelector(".steam-out").hidden = on;
    box.querySelector(".steam-in").hidden = !on;
    if (!on) return;
    $("#steam-avatar").src = me.avatar || "";
    $("#steam-avatar").hidden = !me.avatar;
    $("#steam-name").textContent = me.name || me.steamid;
    $("#steam-name").href = me.profileUrl || `https://steamcommunity.com/profiles/${me.steamid}`;
    const wl = me.wishlist || {};
    $("#steam-wl-on").checked = !!wl.consent;
    $("#steam-wl-info").textContent = !wl.consent ? "未授權讀取願望清單。"
      : wl.status === "ok" ? `已讀取 ${wl.count} 款願望清單遊戲。`
      : wl.status === "private" ? "讀不到願望清單：請到 Steam 隱私設定把「遊戲詳細資料」設為公開，再重新勾選。"
      : "暫時讀不到願望清單，稍後再試。";
  }

  function steamUnavailable(text) {
    $("#steam-login").classList.add("is-disabled");
    $("#steam-login").setAttribute("aria-disabled", "true");
    $("#steam-login").removeAttribute("href");
    $("#steam-wl").disabled = true;
    $("#steam-msg").textContent = text;
  }

  async function initSteam() {
    const m = location.hash.match(/^#steam=(\w+)$/);
    if (m) {
      $("#steam-msg").textContent = STEAM_MSG[m[1]] || "";
      history.replaceState(null, "", location.pathname);
      showTab("editor");
    }
    $("#steam-wl").addEventListener("change", (e) => {
      $("#steam-login").href = "api/steam/login.php" + (e.target.checked ? "?wishlist=1" : "");
    });
    $("#steam-wl-on").addEventListener("change", async (e) => {
      try { renderSteam(await steamPost("api/steam/wishlist.php", "consent=" + (e.target.checked ? 1 : 0))); }
      catch { $("#steam-msg").textContent = "無法更新願望清單設定。"; }
    });
    $("#steam-logout").addEventListener("click", async () => {
      try { renderSteam(await steamPost("api/steam/logout.php")); $("#steam-msg").textContent = "已登出 Steam。"; }
      catch { $("#steam-msg").textContent = "登出失敗，請再試一次。"; }
    });
    $("#steam-forget").addEventListener("click", async () => {
      if (!confirm("解除 Steam 連結，並刪除我們存的帳號名稱、頭像和願望清單？")) return;
      try { renderSteam(await steamPost("api/steam/logout.php?forget=1")); $("#steam-msg").textContent = "已解除連結並刪除資料。"; }
      catch { $("#steam-msg").textContent = "刪除失敗，請再試一次。"; }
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

  fillGenres();
  bind();
  initSteam();
  renderGrid();
  renderBoard();
  checkHash();
})();
