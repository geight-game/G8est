(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const LS_MINE = "g8est.mine";
  const LS_CUSTOM = "g8est.custom";
  const LS_R18 = "g8est.r18";
  const MAX = 8;
  const CENTER = 4; // grid cell (0-8) that holds 霸姬 instead of a pick
  // 霸姬 artwork, linked by URL for now (Drive: [26_4-09] 2026 霸姬 / Ｑ版霸姬2026.png).
  // Swap in the geight.io media URL once it is uploaded there.
  const BAJI_IMG = "https://lh3.googleusercontent.com/d/16AAny1jQiYHUDkzDfgpNC6yu_gx7bpe9=s800";
  const cellOf = (i) => (i < CENTER ? i : i + 1); // pick index -> grid cell

  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let custom = load(LS_CUSTOM, []);   // games users added that aren't in the catalog
  let mine = load(LS_MINE, []);       // ordered array of game ids, max 8
  let shared = null;                  // list parsed from a share link, not yet adopted
  let showRated = load(LS_R18, false); // 18+ (HH booth) games are hidden unless turned on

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
    rows.sort((a, b) => b.points - a.points || String(a.g.year).localeCompare(String(b.g.year)));
    rows.forEach((r, i) => (r.rank = i + 1));
    return rows;
  }

  // ---------- rankings view ----------
  function renderBoard() {
    const q = $("#rank-search").value.trim().toLowerCase();
    const genre = $("#rank-genre").value;
    const rows = leaderboard();
    const top = Math.max(1, rows[0] ? rows[0].points : 1);
    const shown = rows.filter((r) => visible(r.g) && (!genre || r.g.genre === genre) && (!q || matches(r.g, q)));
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

  function fillGenres() {
    const genres = [...new Set(GAMES.map((g) => g.genre))]; // catalog order: Creators' Zone, Enterprise, Rated
    $("#rank-genre").insertAdjacentHTML("beforeend", genres.map((g) => `<option>${esc(g)}</option>`).join(""));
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
      return `<div class="slot filled" data-slot="${i}" role="button" tabindex="0" aria-label="第 ${i + 1} 名：${esc(g.title)}，點擊更換" style="background:${g.img ? `linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,0) 35%, rgba(0,0,0,0) 55%, rgba(0,0,0,.8)), url('${esc(g.img)}') center / cover, ` : ""}${gradient(g)}">
        <span class="n">${i + 1}</span>
        <div class="ctl">
          <button data-act="left" data-i="${i}" title="往前移" ${i === 0 ? "disabled" : ""}>◀</button>
          <button data-act="right" data-i="${i}" title="往後移" ${i === mine.length - 1 ? "disabled" : ""}>▶</button>
          <button data-act="remove" data-i="${i}" title="移除">✕</button>
        </div>
        <span class="t">${esc(g.title)}</span>
      </div>`;
    });
    cells.splice(CENTER, 0, `<figure class="slot baji" aria-label="霸姬">
      <img src="${BAJI_IMG}" alt="霸姬" referrerpolicy="no-referrer" onerror="this.remove()" />
      <figcaption>霸姬</figcaption></figure>`);
    $("#grid").innerHTML = cells.join("");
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
    const S = 400, GAP = 12, PAD = 36, HEAD = 120;
    const W = PAD * 2 + S * 3 + GAP * 2;
    const H = HEAD + S * 3 + GAP * 2 + PAD + 24;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#0e1016"; x.fillRect(0, 0, W, H);
    x.fillStyle = "#ffb020"; x.font = "700 22px system-ui, sans-serif"; x.textBaseline = "alphabetic";
    x.fillText("G-EIGHT 2026", PAD, 56);
    x.fillStyle = "#eceef4"; x.font = "800 40px system-ui, sans-serif";
    x.fillText("我的 G-EIGHT 前八名", PAD, 100);
    {
      const col = CENTER % 3, row = Math.floor(CENTER / 3);
      const px = PAD + col * (S + GAP), py = HEAD + row * (S + GAP);
      x.fillStyle = "#2a2208"; x.fillRect(px, py, S, S);
      if (bajiImg.complete && bajiImg.naturalWidth) {
        const r = Math.min(S / bajiImg.naturalWidth, S / bajiImg.naturalHeight);
        const w = bajiImg.naturalWidth * r, h = bajiImg.naturalHeight * r;
        x.drawImage(bajiImg, px + (S - w) / 2, py + (S - h) / 2, w, h);
      } else {
        x.fillStyle = "#ffb020"; x.font = "800 64px system-ui, sans-serif"; x.textAlign = "center";
        x.fillText("霸姬", px + S / 2, py + S / 2 + 22); x.textAlign = "start";
      }
    }
    for (let i = 0; i < MAX; i++) {
      const cell = cellOf(i), col = cell % 3, row = Math.floor(cell / 3);
      const px = PAD + col * (S + GAP), py = HEAD + row * (S + GAP);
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
      x.fillStyle = "rgba(255,255,255,.9)"; x.font = "800 40px system-ui, sans-serif";
      x.fillText(String(i + 1), px + 18, py + 52);
      x.fillStyle = "#fff"; x.font = "700 30px system-ui, sans-serif";
      const lines = wrap(x, g.title, S - 36).slice(-3);
      lines.forEach((ln, k) => x.fillText(ln, px + 18, py + S - 22 - (lines.length - 1 - k) * 36));
    }
    x.fillStyle = "#8a91a6"; x.font = "500 20px system-ui, sans-serif";
    x.fillText("G8est", PAD, H - 20);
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
  const bajiImg = new Image();
  bajiImg.crossOrigin = "anonymous";
  bajiImg.src = BAJI_IMG;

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
      a.download = "my-top-8-games.png";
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
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".slot.filled")) {
        e.preventDefault();
        openPicker(+e.target.dataset.slot);
      }
    });

    $("#grid").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) {
        const slot = e.target.closest("[data-slot]");
        if (slot && !slot.disabled) openPicker(+slot.dataset.slot);
        return;
      }
      const i = +b.dataset.i;
      if (b.dataset.act === "remove") mine.splice(i, 1);
      else {
        const j = b.dataset.act === "left" ? i - 1 : i + 1;
        if (j < 0 || j >= mine.length) return;
        [mine[i], mine[j]] = [mine[j], mine[i]];
      }
      persist();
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

  fillGenres();
  bind();
  renderGrid();
  renderBoard();
  checkHash();
})();
