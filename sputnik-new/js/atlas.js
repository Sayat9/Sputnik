/* Карта: круглая (mini — кусок вокруг героя) и большая (big — двигать пальцем, менять масштаб щипком, колесом и кнопками).
   В зале — весь зал. В большом мире — только открытое героем (Land.seen), остальное закрыто туманом.
   Монстры — красные точки, но только рядом с героем (ALARM клеток).
   Вблизи мир рисуется плитками-областями 50×50 (tile, Q пикселей на клетку), издалека — точка на клетку (small). fog — туман, точка на клетку. */
(function () {
  const Q = 16, TILES = 14, NEAR = 5, ALARM = 14, rest = () => World.here().filter(u => (u.hero ? u.id !== World.id : World.far(u, World.me) <= ALARM)), dpr = () => window.devicePixelRatio || 1, sheet = (w, h = w) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  function hall() {
    const n = Places.hall.n, cv = sheet(n * Q), g = cv.getContext("2d"), T = ["#75664f", "#6f604b", "#7b6b54", "#6a5c48"]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { g.fillStyle = "#3a3026"; g.fillRect(i * Q, j * Q, Q, Q); g.fillStyle = T[(i * 7 + j * 5 + i * j) % 4]; g.fillRect(i * Q + 1, j * Q + 1, Q - 1, Q - 1); }
    const e = Places.hall.gate; g.fillStyle = "#f4d48e"; g.fillRect(e.x * Q + 2, e.y * Q + 2, Q - 4, Q - 4); g.fillStyle = "#2f5a78"; g.fillRect(e.x * Q + 5, e.y * Q + 5, Q - 10, Q - 10);
    for (const p of World.props) { const s = Figure.prop(p.kind, Q); g.drawImage(s, Math.round((p.x + .5) * Q - s.width / 2), Math.round((p.y + .5) * Q - s.height / 2)); } return cv;
  }

  /* ===== открытая часть мира ===== */
  const { N, O, M } = Land, edge = O % M, col = v => Math.floor((v - edge) / M), tiles = new Map(); let small, fog, sg, fg, owner = null, parts = new Map(), built = new Set(), late = false, count = 0;
  // Точечная карта собирается квадратами тумана 32×32 и только там, куда смотрят: built — готовые. parts — области, где что-то открыто: сколько клеток и их середина (туда ставится название).
  const open = (x, y) => { sg.fillStyle = Land.tint(x, y); sg.fillRect(x, y, 1, 1); fg.clearRect(x, y, 1, 1); const k = col(x) + "," + col(y), p = parts.get(k) || { n: 0, x: 0, y: 0 }; p.n++; p.x += x; p.y += y; parts.set(k, p); count++; };
  Land.onOpen = (h, x, y) => { if (owner && h.seen === owner) { if (built.has((x >> 5) + "," + (y >> 5))) open(x, y); else count++; } };
  // Собрать квадраты в клетках [a0, a1) × [b0, b1), не дольше 8 мс за кадр. true — осталось ещё.
  const build = (a0, b0, a1, b1) => { const t = performance.now(); for (let j = b0 >> 5; j <= (b1 - 1) >> 5; j++) for (let i = a0 >> 5; i <= (a1 - 1) >> 5; i++) { const k = i + "," + j; if (built.has(k) || !owner[k]) continue; if (performance.now() - t > 8) return true; built.add(k); Land.opened(owner, k, open); } return false; };
  // Другой герой или загруженное сохранение — собираем заново.
  function sync() {
    const h = World.me; if (owner && h.seen === owner) return; if (!small) { small = sheet(N); fog = sheet(N); sg = small.getContext("2d"); fg = fog.getContext("2d"); }
    owner = h.seen || (h.seen = {}); parts = new Map(); built = new Set(); count = 0; sg.clearRect(0, 0, N, N); fg.fillStyle = "#0d0a08"; fg.fillRect(0, 0, N, N);
  }
  // Плитка области; за один кадр рисуется не больше одной новой, пока её нет — видна точечная карта.
  function tile(k) {
    let cv = tiles.get(k); if (cv) { tiles.delete(k); tiles.set(k, cv); return cv; } if (late) return null; late = true; const [i, j] = k.split(",").map(Number), x = i * M + edge, y = j * M + edge, g = (cv = sheet(M * Q)).getContext("2d"); Land.paint(g, Q, x, y, x + M, y + M, true);
    for (const p of Town.dummies) if (col(p.x) === i && col(p.y) === j) { const s = Figure.prop(p.kind, Q); g.drawImage(s, Math.round((p.x - x + .5) * Q - s.width / 2), Math.round((p.y - y + .5) * Q - s.height / 2)); }
    tiles.set(k, cv); if (tiles.size > TILES) tiles.delete(tiles.keys().next().value); return cv;
  }
  function world(x, cx, cy, z, X, Y) {
    sync(); late = false; const W = x.canvas.width, H = x.canvas.height, sx = cx - W / z / 2, sy = cy - H / z / 2, list = [];
    // точечный рисунок: только видимая часть, с запасом в две клетки — для мягких краёв
    const a0 = Math.max(0, Math.floor(sx) - 2), b0 = Math.max(0, Math.floor(sy) - 2), a1 = Math.min(N, Math.ceil(sx + W / z) + 2), b1 = Math.min(N, Math.ceil(sy + H / z) + 2), dots = img => { if (a1 > a0 && b1 > b0) x.drawImage(img, a0, b0, a1 - a0, b1 - b0, X(a0), Y(b0), (a1 - a0) * z, (b1 - b0) * z); };
    let wait = a1 > a0 && b1 > b0 && build(...[a0, b0].map(v => Math.max(0, col(v) * M + edge)), ...[a1, b1].map(v => Math.min(N, (col(v - 1) + 1) * M + edge)));                 // области целиком: иначе середина, где стоит название, прыгала бы
    for (let j = col(sy); j <= col(sy + H / z); j++) for (let i = col(sx); i <= col(sx + W / z); i++) if (parts.has(i + "," + j)) list.push([i + "," + j, i * M + edge, j * M + edge]);
    x.imageSmoothingEnabled = false; dots(small); x.strokeStyle = "#3a2c1c"; x.lineWidth = Math.max(1, dpr()); x.strokeRect(X(0), Y(0), N * z, N * z); if (z < NEAR || list.length > TILES) return wait;
    x.imageSmoothingEnabled = z < Q; x.imageSmoothingQuality = "high"; for (const [k, a, b] of list) { const cv = tile(k); if (!cv) { wait = true; continue; } const l = Math.round(X(a)), t = Math.round(Y(b)); x.drawImage(cv, l, t, Math.round(X(a + M)) - l, Math.round(Y(b + M)) - t); }
    x.imageSmoothingEnabled = true; dots(fog); x.imageSmoothingEnabled = false; return wait;
  }

  /* ===== место на холсте x: клетка (cx, cy) — в середине, z — пикселей на клетку. pin — размер отметок, names — размер надписей (0 — без них). Возвращает true, если дорисовано не всё ===== */
  function draw(x, at, cx, cy, z, pin, names) {
    const W = x.canvas.width, H = x.canvas.height, X = v => (v - cx) * z + W / 2, Y = v => (v - cy) * z + H / 2, n = Places[at].n, me = World.me; x.fillStyle = "#0d0a08"; x.fillRect(0, 0, W, H); let wait = false;
    const box = (c, a, b, r) => { x.fillStyle = c; x.fillRect(Math.round(a - r), Math.round(b - r), Math.round(r * 2), Math.round(r * 2)); };
    if (at === "hall") { x.imageSmoothingEnabled = z < Q; x.imageSmoothingQuality = "high"; x.drawImage(hall(), Math.round(X(0)), Math.round(Y(0)), Math.round(n * z), Math.round(n * z)); x.imageSmoothingEnabled = false; }
    else {
      wait = world(x, cx, cy, z, X, Y); const close = z * M > 190 * dpr(), list = close ? [...Town.sites, ...Town.spots].filter(s => Land.seen(me, Math.floor(s.x), Math.floor(s.y))) : [];                 // места города видны, пока город на карте не мельче ~190 пикселей
      const taken = [], word = (text, mid, ty, size) => { x.font = `500 ${size}px Handjet, "Kelly Slab", monospace`; x.textAlign = "center"; x.textBaseline = "top"; x.lineJoin = "round"; x.lineWidth = size / 4.5; x.strokeStyle = "#0d0a08"; const tw = x.measureText(text).width / 2 + 2, mx = Math.max(X(0) + tw, Math.min(X(n) - tw, mid)); if (taken.some(q => Math.abs(q[0] - mx) < q[2] + tw && Math.abs(q[1] - ty) < size)) return; taken.push([mx, ty, tw]); x.strokeText(text, mx, ty); x.fillStyle = "#fff2c4"; x.fillText(text, mx, ty); };
      if (!names) for (const s of list) { box("#0d0a08", X(s.x + .5), Y(s.y + .5), pin * .42); box("#f4d48e", X(s.x + .5), Y(s.y + .5), pin * .27); }
      else {
        for (const s of list) if (!s.spot) { box("#0d0a08", X(s.x + .5), Y(s.y + .5), pin * .3); box("#f4d48e", X(s.x + .5), Y(s.y + .5), pin * .19); }
        for (const s of list) {
          const [a, b, w, h] = s.r, mid = X(a + w / 2), my = Y(b + h / 2), flat = !Town.inked(s.id), u = Math.max(1, Math.round(pin * 1.5 / 12)); if (!flat) { if (z * 1.35 < 12 * u) Town.emblem(x, s.id, Math.round(mid - 6 * u), Math.round(my - 9 * u), u); else Town.emblem(x, s.id, Math.round(mid - z * .67), Math.round(my - z), Math.max(1, Math.round(z * 1.35 / 12))); }
          x.font = `500 ${names}px Handjet, "Kelly Slab", monospace`; word(!s.spot && x.measureText(s.name).width > w * z * 1.4 ? s.name.split(" ")[0] : s.name, mid, my + (flat ? names * .7 : Math.max(4 * u, z * .42)), names);
        }
        // названия областей — посреди того, что в них открыто
        for (const q of Land.ZONES) { const p = parts.get(col(O + q.i * M) + "," + col(O + q.j * M)); if (!p || p.n < 40 || (q.id === "town" && close)) continue; word(q.name, X(p.x / p.n + .5), Y(p.y / p.n + .5) - names * .6, Math.round(names * 1.1)); }
      }
    }
    // герои: чужие — квадрат, свой — стрелка, куда смотрит
    for (const h of rest()) { const [a, b] = [X(h.x + .5), Y(h.y + .5)], k = h.hero ? 1 : .78; box("#0d0a08", a, b, pin * .45 * k); box(h.hero ? "#6fc3ff" : "#f0563c", a, b, pin * .3 * k); }
    const p = window.Game && Game.map ? Game.map.where : me; x.save(); x.translate(X(p.x + .5), Y(p.y + .5)); x.rotate(me.dir * Math.PI / 4); for (const [c, k] of [["#0d0a08", 1], ["#ffffff", .72], ["#ff6a3c", .5]]) { x.fillStyle = c; x.beginPath(); x.moveTo(0, -pin * .85 * k); x.lineTo(pin * .62 * k, pin * .62 * k); x.lineTo(0, pin * .28 * k); x.lineTo(-pin * .62 * k, pin * .62 * k); x.closePath(); x.fill(); } x.restore(); return wait;
  }
  let last = "";
  function mini(cv, force) {
    const r = Math.round(cv.clientWidth * dpr()); if (!r) return; const at = World.me.at, p = Game.map.where, key = [at, r, p.x.toFixed(2), p.y.toFixed(2), World.me.dir, World.props.length, count, rest().map(h => [h.x, h.y])].join(); if (key === last && !force) return;
    if (cv.width !== r) cv.width = cv.height = r; const wide = at === "land", n = Places[at].n; last = draw(cv.getContext("2d"), at, wide ? p.x + .5 : n / 2, wide ? p.y + .5 : n / 2, wide ? r / 26 : r / (n * 1.42), Math.max(12, r / 7.5), 0) ? "" : key;
  }

  /* ===== большая карта: открывается на герое, отдалить можно до всего мира ===== */
  function big(root) {
    const cv = root.querySelector("canvas"), x = cv.getContext("2d"), at = World.me.at, n = Places[at].n, here = Game.map.where, wide = at === "land"; let z = 0, cx = wide ? here.x + .5 : n / 2, cy = wide ? here.y + .5 : n / 2, fit = 1, raf = 0; const pts = new Map();
    const clamp = () => { z = Math.max(fit, Math.min(Math.max(48, fit), z)); const hx = cv.clientWidth / z / 2, hy = cv.clientHeight / z / 2, c = (v, h) => (h * 2 >= n ? n / 2 : Math.max(h, Math.min(n - h, v))); cx = c(cx, hx); cy = c(cy, hy); };
    const paint = () => { raf = 0; if (!cv.isConnected || !World.me || World.me.at !== at) return; const k = dpr(); clamp(); if (draw(x, at, cx, cy, z * k, 13 * k, Math.round(Math.max(16, Math.min(24, z * 1.1)) * k))) kick(); }, kick = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const size = () => { const w = cv.clientWidth, h = cv.clientHeight, k = dpr(); if (!w || !h) return; cv.width = Math.round(w * k); cv.height = Math.round(h * k); const f = Math.min(w, h) / n, first = !z, whole = first || Math.abs(z - fit) < .01; fit = f; if (whole) z = wide && first ? Math.min(w, h) / 56 : f; paint(); };
    // Масштаб k раз вокруг точки (a, b) холста: клетка под ней остаётся на месте.
    const zoom = (k, a = cv.clientWidth / 2, b = cv.clientHeight / 2) => { const u = a - cv.clientWidth / 2, v = b - cv.clientHeight / 2, px = cx + u / z, py = cy + v / z; z = Math.max(fit, Math.min(Math.max(48, fit), z * k)); cx = px - u / z; cy = py - v / z; kick(); };
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); });
    cv.addEventListener("pointermove", e => { const o = pts.get(e.pointerId); if (!o) return; const p = pos(e), two = [...pts].find(([id]) => id !== e.pointerId); if (two && pts.size === 2) { const q = two[1], d0 = Math.hypot(o.x - q.x, o.y - q.y), d1 = Math.hypot(p.x - q.x, p.y - q.y); cx -= (p.x - o.x) / 2 / z; cy -= (p.y - o.y) / 2 / z; if (d0 > 8) zoom(d1 / d0, (p.x + q.x) / 2, (p.y + q.y) / 2); } else { cx -= (p.x - o.x) / z; cy -= (p.y - o.y) / z; } pts.set(e.pointerId, p); kick(); });
    for (const k of ["pointerup", "pointercancel"]) cv.addEventListener(k, e => pts.delete(e.pointerId));
    cv.parentElement.addEventListener("wheel", e => { e.preventDefault(); const p = pos(e); zoom(Math.exp(-e.deltaY * .0015), p.x, p.y); }, { passive: false });
    new ResizeObserver(size).observe(cv); size(); document.fonts.load("500 20px Handjet", "Город").then(kick, () => {});
    return { at, paint: kick, zoom, home() { const p = Game.map.where; z = Math.max(z, wide ? 12 : Math.max(fit * 2.5, 18)); cx = p.x + .5; cy = p.y + .5; kick(); }, get view() { return { x: cx, y: cy, z, fit }; } };
  }
  window.Atlas = { mini, big };
})();
