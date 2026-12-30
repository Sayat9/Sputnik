/* Карта: поле 10×10, стены вокруг, фигурка героя, подсветка хода и ходьба.
   Рисуется в пикселях рисунка (art px): один такой пиксель — целое число пикселей экрана, поэтому картинка чёткая. */
(function () {
  const N = 10, TOP = 54;                                                       // клеток по стороне; высота полосы с именем (css px)
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const noise = (x, y, k = 0) => { let h = (x * 7919 + y * 104729 + k * 31337 + 17) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  // Карта пустая. Когда появятся стены и враги — вернуть true для занятой клетки.
  const blocked = () => false;

  // Клетки, куда можно дойти за steps шагов (диагональ — тоже один шаг, как в бою Sputnik), и путь к каждой.
  function reach(from, steps) {
    const seen = new Map([[from.x + "," + from.y, []]]); let edge = [from];
    for (let i = 0; i < steps; i++) { const next = []; for (const p of edge) for (const [dx, dy] of DIRS) { const x = p.x + dx, y = p.y + dy, k = x + "," + y; if (!inside(x, y) || blocked(x, y) || seen.has(k)) continue; seen.set(k, [...seen.get(p.x + "," + p.y), { x, y }]); next.push({ x, y }); } edge = next; }
    seen.delete(from.x + "," + from.y); return seen;
  }

  function create(canvas, { hero, pos, settings, onArrive, onState }) {
    const x = canvas.getContext("2d"), me = { x: pos.x, y: pos.y, dir: 4 }; let raf = 0, last = 0, base = null, C = 32, ox = 0, oy = 0, S = 1, dpr = 1, move = null, walk = null, dead = false;

    function layout() {
      const r = canvas.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; dpr = window.devicePixelRatio || 1;
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr), top = TOP * dpr, cell = Math.min(W / (N + .5), (H - top) / (N + 1));
      S = Math.max(1, Math.round(cell / 38)); C = Math.max(12, Math.floor(cell / S)); canvas.width = Math.ceil(W / S); canvas.height = Math.ceil(H / S);
      canvas.style.setProperty("--w", canvas.width * S / dpr + "px"); canvas.style.setProperty("--h", canvas.height * S / dpr + "px");
      ox = Math.round((canvas.width - C * N) / 2); oy = Math.round(top / S + (canvas.height - top / S - C * N) / 2); base = ground(); last = 0;
    }

    // Пол и стены рисуются один раз на размер экрана.
    function ground() {
      const cv = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }), g = cv.getContext("2d"), px = (c, a, b, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
      px("#0d0a08", 0, 0, cv.width, cv.height);
      // кладка вокруг: чем дальше от зала, тем темнее
      const bh = Math.max(5, Math.round(C / 5)), bw = bh * 2, SH = ["#5a4c3d", "#4a3e32", "#382e25", "#271f19", "#19140f", "#110d0a"];
      for (let j = -1; j * bh < cv.height; j++) for (let i = -1; i * bw < cv.width + bw; i++) {
        const a = i * bw + (j % 2 ? bh : 0), b = j * bh, dx = Math.max(ox - a - bw / 2, a + bw / 2 - ox - C * N, 0), dy = Math.max(oy - b - bh / 2, b + bh / 2 - oy - C * N, 0), d = Math.hypot(dx, dy) / C, k = Math.min(5, Math.floor(d * 1.5 + noise(i, j) * .9));
        px(SH[k], a, b, bw - 1, bh - 1); if (k < 4) { px(SH[Math.max(0, k - 1)], a, b, bw - 1, 1); if (noise(i, j, 3) > .7) px(SH[k + 1], a + 2 + Math.floor(noise(i, j, 4) * (bw - 5)), b + 2, 2, 1); }
      }
      px("#15100c", ox - 2, oy - 2, C * N + 4, C * N + 4);
      const T = ["#75664f", "#6f604b", "#7b6b54", "#6a5c48"];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = ox + i * C, b = oy + j * C, t = T[Math.floor(noise(i, j) * 4)]; px("#3a3026", a, b, C, C); px(t, a + 1, b + 1, C - 2, C - 2); px("#8c7b61", a + 1, b + 1, C - 2, 1); px("#8c7b61", a + 1, b + 1, 1, C - 2); px("#54483a", a + 1, b + C - 2, C - 2, 1); px("#54483a", a + C - 2, b + 1, 1, C - 2);
        for (let k = 0; k < C / 2; k++) px(noise(i * 31 + k, j) > .5 ? "#82725a" : "#605341", a + 3 + Math.floor(noise(i * 50 + k, j, 1) * (C - 7)), b + 3 + Math.floor(noise(i, j * 50 + k, 2) * (C - 7)), noise(k, i, j) > .7 ? 2 : 1, 1);
        if (noise(i, j, 9) > .84) { let u = a + Math.floor(C * .3), v = b + Math.floor(C * .25); for (let k = 0; k < C * .5; k++) { px("#463a2d", u, v); v++; if (noise(k, i, j + 5) > .5) u += noise(i, k, j) > .5 ? 1 : -1; } }
      }
      // тень от стен по краю зала
      g.globalAlpha = .28; px("#000", ox, oy, C * N, Math.round(C * .22)); g.globalAlpha = .16; px("#000", ox, oy, Math.round(C * .14), C * N); px("#000", ox + C * N - Math.round(C * .14), oy, Math.round(C * .14), C * N); g.globalAlpha = 1; return cv;
    }

    function torch(i, t) {
      const a = Math.round(ox + i * C), b = oy - Math.round(C * .28), f = settings().anim ? Math.floor(t * 8 + i) % 4 : 0, h = [5, 6, 4, 6][f], w = Math.max(1, Math.round(C / 32)), q = (c, u, v, m, n) => { x.fillStyle = c; x.fillRect(a + u * w, b + v * w, m * w, n * w); };
      for (const [r, al] of [[1.5, .05], [1, .07], [.6, .09]]) { x.globalAlpha = al; x.fillStyle = "#ffb347"; const R = Math.round(C * r), z = Math.max(2, Math.round(C / 12)); for (let v = -R; v < R; v += z) { const m = Math.round(Math.sqrt(R * R - v * v) / z) * z; x.fillRect(a - m, b + v, m * 2, z); } } x.globalAlpha = 1;
      q("#2a1a10", -1, 0, 3, 6); q("#7a5233", 0, 0, 1, 5); q("#d8541c", -2, -h + 1, 5, h - 1); q("#ff9a2a", -1, -h, 3, h); q("#ffe58a", 0, -h + 2, 1, h - 2);
    }

    function frame(now) {
      raf = 0; if (dead) return; const gap = walk ? 16 : 110; if (now - last < gap && last) return kick(); last = now; if (!base) { layout(); if (!base) return kick(); }
      const t = now / 1000; x.imageSmoothingEnabled = false; x.drawImage(base, 0, 0); torch(2.5, t); torch(7.5, t);
      if (settings().grid) { x.fillStyle = "rgba(20,12,6,.55)"; for (let i = 0; i <= N; i++) { x.fillRect(ox + i * C - (i ? 1 : 0), oy, 1, C * N); x.fillRect(ox, oy + i * C - (i ? 1 : 0), C * N, 1); } }
      if (move) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const k of move.keys()) { const [i, j] = k.split(",").map(Number); mark(ox + i * C, oy + j * C, on); } }
      let px = me.x, py = me.y, st = { idle: settings().anim ? t : 0 };
      if (walk) {
        const u = Math.max(0, now - walk.t0) / 300, i = Math.floor(u);
        if (i >= walk.path.length) { const e = walk.path[walk.path.length - 1]; me.x = px = e.x; me.y = py = e.y; walk = null; onArrive({ x: e.x, y: e.y }); onState(api); }
        else { const a = i ? walk.path[i - 1] : walk.from, b = walk.path[i], v = u - i; me.dir = Figure.dirOf(b.x - a.x, b.y - a.y); px = a.x + (b.x - a.x) * v; py = a.y + (b.y - a.y) * v; st = { walk: (u * .5) % 1 }; }
      }
      const cx = Math.round(ox + (px + .5) * C), cy = Math.round(oy + (py + .5) * C);
      x.fillStyle = "rgba(0,0,0,.34)"; for (let v = -3; v <= 3; v++) { const w = Math.round(C * .4 * Math.sqrt(1 - v * v / 12)); x.fillRect(cx - w, cy + Math.round(C * .12) + v * Math.round(C / 14), w * 2, Math.round(C / 14)); }
      const s = Figure.sprite(hero(), me.dir, st, C); x.drawImage(s, cx - s.width / 2, cy - s.height / 2); kick();
    }
    function mark(a, b, on) {
      x.fillStyle = on ? "rgba(98,190,255,.42)" : "rgba(98,190,255,.32)"; x.fillRect(a + 1, b + 1, C - 2, C - 2); x.fillStyle = on ? "#dff4ff" : "#8fd0ff"; const l = Math.round(C / 4), w = Math.max(1, Math.round(C / 24)), z = C - 1;
      for (const [u, v, m, n] of [[1, 1, l, w], [1, 1, w, l], [z - l, 1, l, w], [z - w, 1, w, l], [1, z - w, l, w], [1, z - l, w, l], [z - l, z - w, l, w], [z - w, z - l, w, l]]) x.fillRect(a + u, b + v, m, n);
    }
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    const cellAt = e => { const r = canvas.getBoundingClientRect(), k = dpr / S; return { x: Math.floor(((e.clientX - r.left) * k - ox) / C), y: Math.floor(((e.clientY - r.top) * k - oy) / C) }; };

    function go(p) {
      const path = move && move.get(p.x + "," + p.y); if (!path) return false; move = null; walk = { path, from: { x: me.x, y: me.y }, t0: performance.now() };
      if (!settings().anim) walk.t0 = -1e9; onState(api); last = 0; kick(); return true;
    }
    canvas.addEventListener("click", e => go(cellAt(e)));
    const ro = new ResizeObserver(() => { layout(); kick(); }); ro.observe(canvas.parentElement);
    const api = {
      N, me, go, get moving() { return !!move; }, get walking() { return !!walk; }, cells: () => (move ? [...move.keys()] : []),
      startMove(steps) { if (walk) return; move = reach(me, steps); last = 0; onState(api); }, cancel() { move = null; last = 0; onState(api); },
      toScreen: p => { const r = canvas.getBoundingClientRect(); return { x: r.left + (ox + (p.x + .5) * C) * S / dpr, y: r.top + (oy + (p.y + .5) * C) * S / dpr }; },
      redraw() { last = 0; kick(); }, destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(raf); },
    };
    layout(); kick(); return api;
  }
  window.GameMap = { create, reach, N };
})();
