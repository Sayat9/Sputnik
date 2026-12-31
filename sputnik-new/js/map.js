/* Карта: поле 10×10, стены вокруг, предметы, фигурки героев, подсветка хода, ходьба, рывок и удары. Правила — в world.js: карта шлёт приказы (send) и играет события (play).
   Рисуется в пикселях рисунка (art px): один такой пиксель — целое число пикселей экрана, поэтому картинка чёткая. */
(function () {
  const N = 10, TOP = 54, LOW = 108, SIDE = 58;                                  // клеток по стороне; место под имя сверху и под круглые кнопки (снизу или слева), css px
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const noise = (x, y, k = 0) => { let h = (x * 7919 + y * 104729 + k * 31337 + 17) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
  // Клетки, куда можно дойти за steps шагов (диагональ — тоже один шаг, как в бою Sputnik), и путь к каждой.
  function reach(from, steps, blocked) {
    const seen = new Map([[from.x + "," + from.y, []]]); let edge = [from];
    for (let i = 0; i < steps; i++) { const next = []; for (const p of edge) for (const [dx, dy] of DIRS) { const x = p.x + dx, y = p.y + dy, k = x + "," + y; if (!inside(x, y) || blocked(x, y) || seen.has(k)) continue; seen.set(k, [...seen.get(p.x + "," + p.y), { x, y }]); next.push({ x, y }); } edge = next; }
    seen.delete(from.x + "," + from.y); return seen;
  }

  function create(canvas, { settings, send, onState, onHit, onDraw }) {
    const x = canvas.getContext("2d"), me = new Proxy({}, { get: (o, k) => World.me[k], set: (o, k, v) => { World.me[k] = v; return true; } }), vis = new Map(), shakes = new Map(); let raf = 0, last = 0, base = null, C = 32, ox = 0, oy = 0, S = 1, dpr = 1, move = null, dash = false, wait = false, dead = false, atk = null, bits = [];
    const V = id => vis.get(id) || (vis.set(id, { walk: null, blow: null, ready: 0, side: 0 }), vis.get(id)), mine = () => V(World.id);                 // что показывает карта: ходьба, удар, стойка каждого героя
    const blocked = (x, y) => World.busy(x, y, World.id), propAt = p => World.props.find(q => q.x === p.x && q.y === p.y), far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

    function layout() {
      const r = canvas.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; dpr = window.devicePixelRatio || 1;
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr), top = TOP * dpr, low = LOW * dpr, side = SIDE * dpr;
      // Круглые кнопки не должны закрывать клетки: место под них — снизу или слева, где зал выйдет крупнее.
      const under = Math.min(W / (N + .5), (H - top - low) / (N + .4)), beside = Math.min((W - side) / (N + .5), (H - top) / (N + 1)), left = beside > under, cell = Math.max(under, beside);
      S = Math.max(1, Math.round(cell / 38)); C = Math.max(12, Math.floor(cell / S)); canvas.width = Math.ceil(W / S); canvas.height = Math.ceil(H / S);
      canvas.style.setProperty("--w", canvas.width * S / dpr + "px"); canvas.style.setProperty("--h", canvas.height * S / dpr + "px");
      ox = Math.max(Math.round((canvas.width - C * N) / 2), left ? Math.ceil(side / S) : 0); const free = canvas.height - (top + (left ? 0 : low)) / S; oy = Math.round(top / S + (free - C * N) / 2); base = ground(); last = 0;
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
      raf = 0; if (dead) return; const all = World.list(), gap = shakes.size || bits.length || all.some(h => { const v = V(h.id); return v.walk || v.blow || (h.stance ? v.ready < 1 : v.ready > 0); }) ? 16 : 110, dt = Math.min(.1, (now - last) / 1000); if (now - last < gap && last) return kick(); last = now; if (!base) { layout(); if (!base) return kick(); }
      const t = now / 1000; x.imageSmoothingEnabled = false; x.drawImage(base, 0, 0); torch(2.5, t); torch(7.5, t);
      if (settings().grid) { x.fillStyle = "rgba(20,12,6,.55)"; for (let i = 0; i <= N; i++) { x.fillRect(ox + i * C - (i ? 1 : 0), oy, 1, C * N); x.fillRect(ox, oy + i * C - (i ? 1 : 0), C * N, 1); } }
      if (move) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const k of move.keys()) { const [i, j] = k.split(",").map(Number); mark(ox + i * C, oy + j * C, on, BLUE); } }
      if (atk) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const p of atk.cells) if (!propAt(p)) mark(ox + p.x * C, oy + p.y * C, 0, RED); for (const p of World.props) if (inReach(p)) mark(ox + p.x * C, oy + p.y * C, on || p === atk.target, p === atk.target ? GOLD : HOT); }
      for (const p of World.props) drawProp(p, now);
      const at = all.map(h => [h, V(h.id), now, t, dt]).map(a => drawHero(...a)); effects(now, dt); onDraw(at.map((p, i) => ({ ...p, h: all[i], v: V(all[i].id) }))); kick();
    }
    function drawHero(h, v, now, t, dt) {
      v.ready = settings().anim ? Math.max(0, Math.min(1, v.ready + (h.stance ? dt : -dt) * 6)) : h.stance ? 1 : 0;
      let px = h.x, py = h.y, st = { idle: settings().anim ? t : 0, ready: v.ready }, jx = 0, jy = 0; const walk = v.walk;
      if (walk) {
        const u = Math.max(0, now - walk.t0) / (walk.run ? 140 : 300), i = Math.floor(u);
        if (i >= walk.path.length) { v.walk = null; onState(api); }
        else { const a = i ? walk.path[i - 1] : walk.from, b = walk.path[i], k = u - i; h.dir = Figure.dirOf(b.x - a.x, b.y - a.y); px = a.x + (b.x - a.x) * k; py = a.y + (b.y - a.y) * k; st = { walk: (u * (walk.run ? .75 : .5)) % 1, run: walk.run };
          if (walk.run) { const s = Math.floor(now / 35), q = Math.max(1, C / 26); jx = Math.round((noise(s, 1) - .5) * 2 * q); jy = Math.round((noise(s, 2) - .5) * 2 * q); if (s !== walk.s) { walk.s = s; bits.push({ x: px + .5 - (b.x - a.x) * .3 + jx / C, y: py + .5 - (b.y - a.y) * .3 + .1, vx: -(b.x - a.x) * .8, vy: -(b.y - a.y) * .8, t: .28, c: s % 2 ? "#b9a684" : "#8a7a60" }); } } }
      }
      const cx = Math.round(ox + (px + .5) * C), cy = Math.round(oy + (py + .5) * C);
      x.fillStyle = "rgba(0,0,0,.34)"; for (let v = -3; v <= 3; v++) { const w = Math.round(C * .4 * Math.sqrt(1 - v * v / 12)); x.fillRect(cx - w, cy + Math.round(C * .12) + v * Math.round(C / 14), w * 2, Math.round(C / 14)); }
      if (v.blow) { st = { hit: blowStep(h, v, now) }; if (st.hit == null) st = { idle: t, ready: v.ready }; }
      if (h.off) x.globalAlpha = .5; const s = Figure.sprite(h.hero, h.dir, st, C); x.drawImage(s, cx - s.width / 2 + jx, cy - s.height / 2 + jy); x.globalAlpha = 1; return { x: px, y: py };
    }
    const BLUE = ["rgba(98,190,255,.32)", "rgba(98,190,255,.42)", "#8fd0ff", "#dff4ff"], RED = ["rgba(214,64,44,.24)", "rgba(214,64,44,.24)", "#b8503c", "#b8503c"], HOT = ["rgba(236,72,44,.5)", "rgba(236,72,44,.62)", "#ff9a7a", "#ffd9c8"], GOLD = ["rgba(255,190,60,.55)", "rgba(255,190,60,.55)", "#ffe08a", "#fff6dc"];
    const inReach = p => far(me, p) > 0 && far(me, p) <= atk.reach;
    function drawProp(p, now) {
      const s = Figure.prop(p.kind, C); let dx = 0, lit = 0;
      if (shakes.has(p.id)) { const k = (now - shakes.get(p.id)) / 320; if (k >= 1) shakes.delete(p.id); else { dx = Math.round(Math.sin(k * 26) * (1 - k) * C * .09); lit = k < .3; } }
      const a = Math.round(ox + (p.x + .5) * C - s.width / 2) + dx, b = Math.round(oy + (p.y + .5) * C - s.height / 2); x.fillStyle = "rgba(0,0,0,.3)"; x.fillRect(Math.round(ox + (p.x + .16) * C), Math.round(oy + (p.y + .78) * C), Math.round(C * .7), Math.max(1, Math.round(C * .12)));
      x.drawImage(s, a, b); if (lit) { x.globalCompositeOperation = "lighter"; x.globalAlpha = .6; x.drawImage(s, a, b); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; }
    }
    // Удар: фаза 0..1; в точке IMPACT оружие достаёт цель или вылетает снаряд. null — удар кончился.
    const BLOW = 720;
    function blowStep(h, v, now) {
      const blow = v.blow;
      const u = Math.max(0, now - blow.t0) / BLOW, shot = Figure.GEAR[blow.weapon].shot;
      if (u >= Figure.IMPACT && !blow.fly) { blow.fly = now; blow.time = shot ? 40 + 55 * Math.hypot(blow.p.x - h.x, blow.p.y - h.y) : 0; }
      if (blow.fly && !blow.done && now - blow.fly >= blow.time) land(h, blow);
      if (u >= 1 && blow.done) { v.blow = null; onState(api); return null; } return Math.min(1, u);
    }
    function land(h, blow) { blow.done = true; const p = blow.p; shakes.set(p.id, performance.now()); if (settings().anim) for (let i = 0; i < 12; i++) { const a = Math.random() * 6.3, v = 1.2 + Math.random() * 2.2; bits.push({ x: p.x + .5, y: p.y + .5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: .25 + Math.random() * .25, c: ["#fff6dc", "#d8b67c", "#8a7a60"][i % 3] }); } else shakes.delete(p.id); onHit(p, blow.dmg, h); }
    function effects(now, dt) {
      const u = Math.max(1, Math.round(C / 24)), dot = (c, a, b, w) => { x.fillStyle = c; x.fillRect(Math.round(ox + a * C - w / 2), Math.round(oy + b * C - w / 2), w, w); };
      for (const h of World.list()) { const blow = V(h.id).blow; if (!blow || !blow.fly || blow.done) continue;
        const g = Figure.GEAR[blow.weapon], k = Math.min(1, (now - blow.fly) / blow.time), dx = blow.p.x - h.x, dy = blow.p.y - h.y, l = Math.hypot(dx, dy), q = (.6 + (l - .9) * k) / l;
        for (let i = 0; i < 7; i++) { const v = q - i * .07 / l; dot(g.shot === "arrow" ? (i ? (i > 4 ? "#b8412c" : "#d8b67c") : "#eef3f5") : i < 2 ? "#ffffff" : g.col, h.x + .5 + dx * v, h.y + .5 + dy * v, g.shot === "arrow" ? u * (i ? 1 : 2) : u * Math.max(1, 5 - i)); }
      }
      bits = bits.filter(b => (b.t -= dt) > 0); for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; dot(b.c, b.x, b.y, u * 2); }
    }
    function mark(a, b, on, col) {
      x.fillStyle = col[on ? 1 : 0]; x.fillRect(a + 1, b + 1, C - 2, C - 2); x.fillStyle = col[on ? 3 : 2]; const l = Math.round(C / 4), w = Math.max(1, Math.round(C / 24)), z = C - 1;
      for (const [u, v, m, n] of [[1, 1, l, w], [1, 1, w, l], [z - l, 1, l, w], [z - w, 1, w, l], [1, z - w, l, w], [1, z - l, w, l], [z - l, z - w, l, w], [z - w, z - l, w, l]]) x.fillRect(a + u, b + v, m, n);
    }
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    const cellAt = e => { const r = canvas.getBoundingClientRect(), k = dpr / S; return { x: Math.floor(((e.clientX - r.left) * k - ox) / C), y: Math.floor(((e.clientY - r.top) * k - oy) / C) }; };

    // Приказ ушёл — ждём ответа (по сети он идёт к ведущему), второй раз не шлём.
    const order = c => { wait = true; onState(api); return send(c).catch(() => {}).finally(() => { wait = false; if (!dead) { last = 0; onState(api); kick(); } }); };
    const idle = () => { const v = mine(); return !wait && !v.walk && !v.blow; };
    function go(p) { if (!move || !move.has(p.x + "," + p.y) || !idle()) return false; const run = dash; move = null; dash = false; order({ k: "walk", to: { x: p.x, y: p.y }, dash: run }); return true; }
    const stance = on => { if (me.dir % 1 && !on) me.dir = Math.round(me.dir) % 8; if (on || me.stance) { me.stance = on; send({ k: "stance", on, dir: me.dir }).catch(() => {}); } };
    // Режим атаки: первое нажатие выбирает цель и поворачивает героя, второе по той же цели — удар.
    const stop = () => { if (atk) stance(false); atk = null; };
    function aim(p) {
      if (!atk || !idle()) return false; const o = propAt(p); if (!o || !inReach(o)) return false;
      if (atk.target !== o) { atk.target = o; me.dir = Figure.aimOf(o.x - me.x, o.y - me.y); stance(true); last = 0; onState(api); return true; }
      order({ k: "blow", prop: o.id }); return true;
    }
    // Событие мира: World уже знает итог, карта показывает, как это было.
    function play(e) {
      const v = e.id && V(e.id), t0 = settings().anim ? performance.now() : -1e9, h = World.heroes[e.id];
      if (e.k === "leave") vis.delete(e.id); else if (e.k === "walk") v.walk = { path: e.path, from: e.from, run: e.dash, t0 }; else if (e.k === "blow") v.blow = { p: World.props.find(p => p.id === e.prop), dmg: e.dmg, weapon: h.hero.weapon, t0 };
      if (move && e.id !== World.id && (e.k === "walk" || e.k === "join" || e.k === "leave")) move = reach(me, dash ? Data.DASH.cells : Data.MOVE, blocked);
      last = 0; onState(api); kick();
    }
    canvas.addEventListener("click", e => { const p = cellAt(e); if (atk) aim(p); else go(p); });
    const ro = new ResizeObserver(() => { layout(); kick(); }); ro.observe(canvas.parentElement);
    const api = {
      N, me, go, play, get moving() { return !!move; }, get dashing() { return !!move && dash; }, get waiting() { return wait; }, get walking() { return !!mine().walk; }, get attacking() { return !!atk; }, get striking() { return !!mine().blow; }, get target() { return atk && atk.target; }, aim,
      startAttack(range) { if (!idle()) return; move = null; const cells = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = far(me, { x: i, y: j }); if (d > 0 && d <= range) cells.push({ x: i, y: j }); } atk = { reach: range, cells, target: null }; stance(true); last = 0; kick(); onState(api); }, cells: () => (move ? [...move.keys()] : []),
      startMove(run) { if (!idle()) return; stop(); dash = !!run; move = reach(me, dash ? Data.DASH.cells : Data.MOVE, blocked); last = 0; onState(api); }, cancel() { move = null; stop(); last = 0; onState(api); },
      toScreen: p => { const r = canvas.getBoundingClientRect(); return { x: r.left + (ox + (p.x + .5) * C) * S / dpr, y: r.top + (oy + (p.y + .5) * C) * S / dpr }; },
      get cell() { return C * S / dpr; }, reset() { vis.clear(); move = atk = null; last = 0; onState(api); kick(); },
      redraw() { last = 0; kick(); }, destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(raf); },
    };
    layout(); kick(); return api;
  }
  window.GameMap = { create, reach, N };
})();
