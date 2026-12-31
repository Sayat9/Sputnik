/* Карта места: круглая (mini — кусок вокруг героя) и большая (big — двигать пальцем, менять масштаб щипком, колесом и кнопками).
   Обе показывают только то место, где сейчас герой. Рисунок места — Atlas.image(at): клетка 18 пикселей. */
(function () {
  const known = new Set(), found = () => [...Town.sites, ...Town.spots].filter(s => known.has(s.id));                 // места, которые герой уже видел вблизи
  const Q = 18, cache = {}, dpr = () => window.devicePixelRatio || 1;
  function image(at) {
    const n = Places[at].n; if (at === "town" && cache.town) return cache.town;
    const cv = Object.assign(document.createElement("canvas"), { width: n * Q, height: n * Q }), g = cv.getContext("2d");
    if (at === "town") { Town.paint(g, Q, 0, 0, n, n, true); for (const p of Town.dummies) { const s = Figure.prop(p.kind, Q); g.drawImage(s, Math.round((p.x + .5) * Q - s.width / 2), Math.round((p.y + .5) * Q - s.height / 2)); } return (cache.town = cv); }
    const T = ["#75664f", "#6f604b", "#7b6b54", "#6a5c48"]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { g.fillStyle = "#3a3026"; g.fillRect(i * Q, j * Q, Q, Q); g.fillStyle = T[(i * 7 + j * 5 + i * j) % 4]; g.fillRect(i * Q + 1, j * Q + 1, Q - 1, Q - 1); }
    const e = Places[at].gate; g.fillStyle = "#f4d48e"; g.fillRect(e.x * Q + 2, e.y * Q + 2, Q - 4, Q - 4); g.fillStyle = "#2f5a78"; g.fillRect(e.x * Q + 5, e.y * Q + 5, Q - 10, Q - 10);
    for (const p of World.props) { const s = Figure.prop(p.kind, Q); g.drawImage(s, Math.round((p.x + .5) * Q - s.width / 2), Math.round((p.y + .5) * Q - s.height / 2)); } return cv;
  }
  // Место на холсте x: клетка (cx, cy) — в середине, z — пикселей на клетку. pin — размер отметок.
  function draw(x, at, cx, cy, z, pin, names) {
    const W = x.canvas.width, H = x.canvas.height, X = v => (v - cx) * z + W / 2, Y = v => (v - cy) * z + H / 2, n = Places[at].n; x.fillStyle = "#0d0a08"; x.fillRect(0, 0, W, H); x.imageSmoothingEnabled = z < Q; x.imageSmoothingQuality = "high"; x.drawImage(image(at), Math.round(X(0)), Math.round(Y(0)), Math.round(n * z), Math.round(n * z)); x.imageSmoothingEnabled = false;
    const box = (c, a, b, r) => { x.fillStyle = c; x.fillRect(Math.round(a - r), Math.round(b - r), Math.round(r * 2), Math.round(r * 2)); };
    const taken = []; if (at === "town" && names) for (const s of found()) if (!s.spot) { box("#0d0a08", X(s.x + .5), Y(s.y + .5), pin * .3); box("#f4d48e", X(s.x + .5), Y(s.y + .5), pin * .19); }
    if (at === "town") for (const s of found()) {
      if (!names) { box("#0d0a08", X(s.x + .5), Y(s.y + .5), pin * .42); box("#f4d48e", X(s.x + .5), Y(s.y + .5), pin * .27); continue; }
      const [a, b, w, h] = s.r, flat = !Town.inked(s.id), my = Y(b + h / 2), u = Math.max(1, Math.round(pin * 1.5 / 12)); mid = X(a + w / 2); if (flat) { /* без значка: только название */ } else if (z * 1.35 < 12 * u) Town.emblem(x, s.id, Math.round(mid - 6 * u), Math.round(my - 9 * u), u); else Town.emblem(x, s.id, Math.round(mid - z * .67), Math.round(my - z), Math.max(1, Math.round(z * 1.35 / 12)));
      x.font = `500 ${names}px Handjet, "Kelly Slab", monospace`; x.textAlign = "center"; x.textBaseline = "top"; x.lineJoin = "round"; x.lineWidth = names / 4.5; x.strokeStyle = "#0d0a08"; const ty = my + (flat ? names * .7 : Math.max(4 * u, z * .42)), word = !s.spot && x.measureText(s.name).width > w * z * 1.4 ? s.name.split(" ")[0] : s.name, tw = x.measureText(word).width / 2 + 2, mx = Math.max(X(0) + tw, Math.min(X(n) - tw, mid)); if (!taken.some(q => Math.abs(q[0] - mx) < q[2] + tw && Math.abs(q[1] - ty) < names)) { taken.push([mx, ty, tw]); x.strokeText(word, mx, ty); x.fillStyle = "#fff2c4"; x.fillText(word, mx, ty); }
    }
    // герои: чужие — квадрат, свой — стрелка, куда смотрит
    for (const h of World.here()) if (h.id !== World.id) { const [a, b] = [X(h.x + .5), Y(h.y + .5)]; box("#0d0a08", a, b, pin * .45); box("#6fc3ff", a, b, pin * .3); }
    const m = World.me, p = window.Game && Game.map ? Game.map.where : m; x.save(); x.translate(X(p.x + .5), Y(p.y + .5)); x.rotate(m.dir * Math.PI / 4); for (const [c, k] of [["#0d0a08", 1], ["#ffffff", .72], ["#ff6a3c", .5]]) { x.fillStyle = c; x.beginPath(); x.moveTo(0, -pin * .85 * k); x.lineTo(pin * .62 * k, pin * .62 * k); x.lineTo(0, pin * .28 * k); x.lineTo(-pin * .62 * k, pin * .62 * k); x.closePath(); x.fill(); } x.restore();
  }
  // Герой подошёл на SEE клеток — место отмечено на картах. Возвращает true, если нашлось новое.
  const SEE = 5; function seek() { const m = World.me; let any = false; if (m && m.at === "town") for (const s of [...Town.sites, ...Town.spots]) if (!known.has(s.id) && Town.gap(m, s.r) <= SEE) { known.add(s.id); any = true; } return any; }
  let last = "";
  function mini(cv, force) {
    const r = Math.round(cv.clientWidth * dpr()); if (!r) return; const at = World.me.at, p = Game.map.where, key = [at, r, p.x.toFixed(2), p.y.toFixed(2), World.me.dir, World.props.length, known.size, World.here().map(h => [h.x, h.y])].join(); if (key === last && !force) return; last = key;
    if (cv.width !== r) cv.width = cv.height = r; const town = at === "town", n = Places[at].n; draw(cv.getContext("2d"), at, town ? p.x + .5 : n / 2, town ? p.y + .5 : n / 2, town ? r / 26 : r / (n * 1.42), Math.max(12, r / 7.5), 0);
  }

  /* ===== большая карта ===== */
  function big(root) {
    const cv = root.querySelector("canvas"), x = cv.getContext("2d"), at = World.me.at, n = Places[at].n; let z = 0, cx = n / 2, cy = n / 2, fit = 1, raf = 0; const pts = new Map();
    const clamp = () => { z = Math.max(fit, Math.min(Math.max(48, fit), z)); const hx = cv.clientWidth / z / 2, hy = cv.clientHeight / z / 2, c = (v, h) => (h * 2 >= n ? n / 2 : Math.max(h, Math.min(n - h, v))); cx = c(cx, hx); cy = c(cy, hy); };
    const paint = () => { raf = 0; if (!cv.isConnected || !World.me || World.me.at !== at) return; const k = dpr(); clamp(); draw(x, at, cx, cy, z * k, 13 * k, Math.round(Math.max(16, Math.min(24, z * 1.1)) * k)); }, kick = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const size = () => { const w = cv.clientWidth, h = cv.clientHeight, k = dpr(); if (!w || !h) return; cv.width = Math.round(w * k); cv.height = Math.round(h * k); const f = Math.min(w, h) / n, whole = !z || Math.abs(z - fit) < .01; fit = f; if (whole) z = f; paint(); };
    // Масштаб k раз вокруг точки (a, b) холста: клетка под ней остаётся на месте.
    const zoom = (k, a = cv.clientWidth / 2, b = cv.clientHeight / 2) => { const u = a - cv.clientWidth / 2, v = b - cv.clientHeight / 2, px = cx + u / z, py = cy + v / z; z = Math.max(fit, Math.min(Math.max(48, fit), z * k)); cx = px - u / z; cy = py - v / z; kick(); };
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); });
    cv.addEventListener("pointermove", e => { const o = pts.get(e.pointerId); if (!o) return; const p = pos(e), two = [...pts].find(([id]) => id !== e.pointerId); if (two && pts.size === 2) { const q = two[1], d0 = Math.hypot(o.x - q.x, o.y - q.y), d1 = Math.hypot(p.x - q.x, p.y - q.y); cx -= (p.x - o.x) / 2 / z; cy -= (p.y - o.y) / 2 / z; if (d0 > 8) zoom(d1 / d0, (p.x + q.x) / 2, (p.y + q.y) / 2); } else { cx -= (p.x - o.x) / z; cy -= (p.y - o.y) / z; } pts.set(e.pointerId, p); kick(); });
    for (const k of ["pointerup", "pointercancel"]) cv.addEventListener(k, e => pts.delete(e.pointerId));
    cv.parentElement.addEventListener("wheel", e => { e.preventDefault(); const p = pos(e); zoom(Math.exp(-e.deltaY * .0015), p.x, p.y); }, { passive: false });
    new ResizeObserver(size).observe(cv); size(); document.fonts.load("500 20px Handjet", "Город").then(kick, () => {});
    return { at, paint: kick, zoom, home() { const p = Game.map.where; z = Math.max(z, fit * 2.5, 18); cx = p.x + .5; cy = p.y + .5; kick(); }, get view() { return { x: cx, y: cy, z, fit }; } };
  }
  window.Atlas = { image, mini, big, seek, known };
})();
