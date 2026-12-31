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
    const x = canvas.getContext("2d"), me = new Proxy({}, { get: (o, k) => World.me[k], set: (o, k, v) => { World.me[k] = v; return true; } }), vis = new Map(), shakes = new Map(), ghosts = new Map(), veiled = new Set(); let raf = 0, last = 0, base = null, C = 32, ox = 0, oy = 0, S = 1, dpr = 1, move = null, dash = false, wait = false, dead = false, atk = null, bits = [];
    // ghosts — разрушенные предметы, пока удар не дошёл; veiled — лежащее, которое ещё не упало.
    const V = id => vis.get(id) || (vis.set(id, { walk: null, blow: null, ready: 0, side: 0, hold: null }), vis.get(id)), mine = () => V(World.id);                 // что показывает карта: ходьба, удар, стойка каждого героя
    const blocked = (x, y) => World.busy(x, y, World.id), propAt = p => World.props.find(q => q.x === p.x && q.y === p.y) || World.list().find(h => h.id !== World.id && !h.down && h.x === p.x && h.y === p.y), far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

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
      if (atk) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const p of atk.cells) if (!propAt(p)) mark(ox + p.x * C, oy + p.y * C, 0, RED); for (const p of [...World.props, ...World.list().filter(h => h.id !== World.id && !h.down)]) if (inReach(p)) mark(ox + p.x * C, oy + p.y * C, on || p === atk.target, p === atk.target ? GOLD : HOT); }
      if (all.length > 1) for (const h of all) { const v = V(h.id); if (h.id === World.turn.id && !v.walk) mark(ox + h.x * C, oy + h.y * C, 0, TURN); }
      for (const h of all) if (h.guard && !V(h.id).blow) mark(ox + h.x * C, oy + h.y * C, 0, GUARD);
      for (const p of World.props) drawProp(p, now); for (const p of ghosts.values()) drawProp(p, now); for (const i of World.items) if (!veiled.has(i.id)) star(i, t);
      all.sort((a, b) => b.down - a.down); const at = all.map(h => [h, V(h.id), now, t, dt]).map(a => drawHero(...a)); if (atk && atk.target && atk.shot && !mine().blow) lane(atk.target, t); effects(now, dt); onDraw(at.map((p, i) => ({ ...p, h: all[i], v: V(all[i].id) }))); kick();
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
      if (v.blow) { const toss = v.blow.toss; st = { hit: blowStep(h, v, now), toss }; if (st.hit == null) st = { idle: t, ready: v.ready }; }
      const down = h.down && !(v.hold && !v.hold.down), key = "h" + h.id; if (shakes.has(key)) { const k = (now - shakes.get(key)) / 320; if (k >= 1) shakes.delete(key); else jx += Math.round(Math.sin(k * 26) * (1 - k) * C * .1); }
      if (h.off || down) x.globalAlpha = .55; if (down) x.filter = "grayscale(1) brightness(.6)"; const s = Figure.sprite(v.blow ? { ...h.hero, weapon: v.blow.weapon } : h.hero, h.dir, down ? { idle: 0 } : st, C); x.drawImage(s, cx - s.width / 2 + jx, cy - s.height / 2 + jy); x.globalAlpha = 1; x.filter = "none"; if (!down) quills(v.hold ? v.hold.stuck : h.stuck, cx + jx, cy + jy, h.dir); return { x: px, y: py };
    }
    // Стрелы, застрявшие в герое (рисуются не больше пяти), и блёклая звёздочка над тем, что лежит на земле.
    function quills(n, cx, cy, dir) { const u = Math.max(1, Math.round(C / 26)); for (let i = 0; i < Math.min(5, n); i++) { const a = (i * 137 + 25 + dir * 45) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a); for (const [w, o] of [[2, 1], [0, 0]]) for (let k = 0; k <= 10; k++) { const r = C * (.12 + k * .042); x.fillStyle = o ? "#1a0f08" : k > 7 ? "#e2603f" : "#ecd09a"; x.fillRect(Math.round(cx + dx * r) - o, Math.round(cy + dy * r) - o, u + w, u + w); } } }
    function star(i, t) {
      const u = Math.max(1, Math.round(C / 19)), on = World.busy(i.x, i.y), a = Math.round(ox + (i.x + (on ? .82 : .5)) * C), b = Math.round(oy + (i.y + (on ? .82 : .5)) * C), k = settings().anim ? (Math.sin(t * 2.6 + i.x * 1.7 + i.y) + 1) / 2 : .6, l = k > .55 ? 3 : 2;
      x.fillStyle = "#fff2c4"; x.globalAlpha = .1 + k * .12; x.fillRect(a - 2 * u, b - 2 * u, 5 * u, 5 * u); x.globalAlpha = .4 + k * .4; x.fillRect(a - l * u, b, (l * 2 + 1) * u, u); x.fillRect(a, b - l * u, u, (l * 2 + 1) * u); x.globalAlpha = .3 + k * .3; x.fillRect(a - u, b - u, 3 * u, 3 * u); x.globalAlpha = 1;
    }
    const GRAZE = ["rgba(255,150,40,.28)", "", "#ffb04a", ""], TURN = ["rgba(244,212,142,.12)", "", "#f4d48e", ""], GUARD = ["rgba(120,170,210,.2)", "", "#a9cfe8", ""], BLUE = ["rgba(98,190,255,.32)", "rgba(98,190,255,.42)", "#8fd0ff", "#dff4ff"], RED = ["rgba(214,64,44,.24)", "rgba(214,64,44,.24)", "#b8503c", "#b8503c"], HOT = ["rgba(236,72,44,.5)", "rgba(236,72,44,.62)", "#ff9a7a", "#ffd9c8"], GOLD = ["rgba(255,190,60,.55)", "rgba(255,190,60,.55)", "#ffe08a", "#fff6dc"];
    const inReach = p => atk.keys.has(p.x + "," + p.y);
    // Траектория: пунктир от героя к цели; преграды, которые она цепляет углом, обведены оранжевым.
    function lane(o, t) {
      const dx = o.x - me.x, dy = o.y - me.y, l = Math.hypot(dx, dy), u = Math.max(1, Math.round(C / 18)), n = Math.round(l * 5), run = settings().anim ? (t * 1.6) % 1 : 0, part = atk.shot ? World.sight(me, o).part : [];
      for (const p of part) mark(ox + p.x * C, oy + p.y * C, 0, GRAZE);
      for (let i = 0; i < n; i++) { const k = (i + run) / n * l; if (k < .45 || k > l - .3) continue; const a = Math.round(ox + (me.x + .5 + dx / l * k) * C - u / 2), b = Math.round(oy + (me.y + .5 + dy / l * k) * C - u / 2); x.fillStyle = "#1a0f08"; x.fillRect(a - 1, b - 1, u + 2, u + 2); x.fillStyle = part.length ? "#ffb04a" : "#fff2c4"; x.fillRect(a, b, u, u); }
    }
    function drawProp(p, now) {
      const s = Figure.prop(p.kind, C); let dx = 0, lit = 0;
      const key = "p" + p.id; if (shakes.has(key)) { const k = (now - shakes.get(key)) / 320; if (k >= 1) shakes.delete(key); else { dx = Math.round(Math.sin(k * 26) * (1 - k) * C * .09); lit = k < .3; } }
      const a = Math.round(ox + (p.x + .5) * C - s.width / 2) + dx, b = Math.round(oy + (p.y + .5) * C - s.height / 2); x.fillStyle = "rgba(0,0,0,.3)"; x.fillRect(Math.round(ox + (p.x + .16) * C), Math.round(oy + (p.y + .78) * C), Math.round(C * .7), Math.max(1, Math.round(C * .12)));
      x.drawImage(s, a, b); if (lit) { x.globalCompositeOperation = "lighter"; x.globalAlpha = .6; x.drawImage(s, a, b); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; }
    }
    // Удар: фаза 0..1; в точке IMPACT оружие достаёт цель или вылетает снаряд. null — удар кончился.
    const BLOW = 720;
    function blowStep(h, v, now) {
      const blow = v.blow;
      const u = Math.max(0, now - blow.t0) / BLOW, shot = blow.toss || Figure.GEAR[blow.weapon].shot;
      if (u >= Figure.IMPACT && !blow.fly) { blow.fly = now; blow.time = shot ? 40 + 55 * Math.hypot(blow.p.x - h.x, blow.p.y - h.y) : 0; }
      if (blow.fly && !blow.done && now - blow.fly >= blow.time) land(h, blow);
      if (u >= 1 && blow.done) { v.blow = null; onState(api); return null; } return Math.min(1, u);
    }
    // Удар дошёл: только теперь показываем урон, разрушение, гибель и упавшие стрелы.
    function land(h, blow) {
      blow.done = true; const p = blow.p, e = blow.e, foe = e.t.hero != null, key = foe ? "h" + e.t.hero : "p" + e.t.prop; if (foe) V(e.t.hero).hold = null; else ghosts.delete(e.t.prop); for (const id of blow.fresh) veiled.delete(id);
      if (settings().anim && !e.miss) { shakes.set(key, performance.now()); for (let i = 0; i < (e.hp ? 12 : 30); i++) { const a = Math.random() * 6.3, v = 1.2 + Math.random() * 2.2; bits.push({ x: p.x + .5, y: p.y + .5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: .25 + Math.random() * (e.hp ? .25 : .45), c: (foe ? ["#ff9a7a", "#c23a2a", "#7a2418"] : ["#fff6dc", "#d8b67c", "#8a7a60"])[i % 3] }); } } onHit(e, h);
    }
    function effects(now, dt) {
      const u = Math.max(1, Math.round(C / 24)), dot = (c, a, b, w) => { x.fillStyle = c; x.fillRect(Math.round(ox + a * C - w / 2), Math.round(oy + b * C - w / 2), w, w); };
      for (const h of World.list()) { const blow = V(h.id).blow; if (!blow || !blow.fly || blow.done) continue;
        const g = blow.toss ? { shot: "spear" } : Figure.GEAR[blow.weapon], k = Math.min(1, (now - blow.fly) / blow.time), dx = blow.p.x - h.x, dy = blow.p.y - h.y, l = Math.hypot(dx, dy), q = (.6 + (l - .9) * k) / l;
        if (blow.toss) for (let i = 0; i < 18; i++) { const v = q + (.3 - i * .06) / l; dot(i < 3 ? "#eef3f5" : "#8a6238", h.x + .5 + dx * v, h.y + .5 + dy * v, i === 1 || i === 2 ? u * 2 : u); }
        else for (let i = 0; i < 7; i++) { const v = q - i * .07 / l; dot(g.shot === "arrow" ? (i ? (i > 4 ? "#b8412c" : "#d8b67c") : "#eef3f5") : i < 2 ? "#ffffff" : g.col, h.x + .5 + dx * v, h.y + .5 + dy * v, g.shot === "arrow" ? u * (i ? 1 : 2) : u * Math.max(1, 5 - i)); }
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
    const left = () => (dash ? Data.dash(World.me.hero) : Data.speed(World.me.hero)) - World.me.moved;
    const stop = () => { if (atk) stance(false); atk = null; };
    function aim(p) {
      if (!atk || !idle()) return false; const o = propAt(p); if (!o || !inReach(o)) return false;
      if (atk.target !== o) { atk.target = o; me.dir = Figure.aimOf(o.x - me.x, o.y - me.y); stance(true); last = 0; onState(api); return true; }
      order({ k: "blow", [o.hero ? "hero" : "prop"]: o.id, toss: atk.toss }); return true;
    }
    // Событие мира: World уже знает итог, карта показывает, как это было.
    let lying = new Set(World.items.map(i => i.id));
    function play(e) {
      const v = e.id && V(e.id), t0 = settings().anim ? performance.now() : -1e9, own = e.id === World.id;
      if (v && v.blow && !v.blow.done && (e.k === "leave" || e.k === "blow")) land(World.heroes[e.id] || { id: e.id }, v.blow);
      if (e.k === "leave") vis.delete(e.id); else if (e.k === "walk") v.walk = { path: e.path, from: e.from, run: e.dash, t0 };
      else if (e.k === "blow") {
        const fresh = e.items.filter(i => !lying.has(i.id)).map(i => i.id); fresh.forEach(i => veiled.add(i)); v.blow = { p: { x: e.x, y: e.y }, e, fresh, weapon: e.weapon, toss: e.toss, t0 };
        if (e.t.hero != null) V(e.t.hero).hold = { hp: e.was, stuck: e.stuck0, down: false }; else if (!e.hp) ghosts.set(e.t.prop, { id: e.t.prop, kind: e.kind, x: e.x, y: e.y });
      }
      if (e.items) lying = new Set(e.items.map(i => i.id));
      if (own && ["blow", "guard", "rest", "end"].includes(e.k)) { atk = move = null; if (me.dir % 1 && e.k !== "blow") me.dir = Math.round(me.dir) % 8; } if (e.k === "turn" && !own) atk = move = null;
      if (move && !own && World.mine) move = reach(me, left(), blocked);
      last = 0; onState(api); kick();
    }
    canvas.addEventListener("click", e => { const p = cellAt(e); if (atk) aim(p); else go(p); });
    const ro = new ResizeObserver(() => { layout(); kick(); }); ro.observe(canvas.parentElement);
    const api = {
      N, me, go, play, get moving() { return !!move; }, get dashing() { return !!move && dash; }, get waiting() { return wait; }, get walking() { return !!mine().walk; }, get attacking() { return !!atk; }, get striking() { return !!mine().blow; }, get risk() { return atk && atk.target && atk.shot ? World.sight(me, atk.target).part : []; }, get tossing() { return !!atk && atk.toss; }, get target() { return atk && atk.target; }, aim,
      startAttack(range, toss) { if (!idle()) return; move = null; const cells = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const d = far(me, { x: i, y: j }); if (d > 0 && d <= range && !World.sight(me, { x: i, y: j }).full) cells.push({ x: i, y: j }); } atk = { toss: !!toss, shot: Data.shot(World.me.hero, toss), cells, keys: new Set(cells.map(c => c.x + "," + c.y)), target: null }; stance(true); last = 0; kick(); onState(api); }, cells: () => (move ? [...move.keys()] : []),
      startMove(run) { if (!idle()) return; stop(); dash = !!run; move = reach(me, left(), blocked); last = 0; onState(api); }, cancel() { move = null; stop(); last = 0; onState(api); },
      toScreen: p => { const r = canvas.getBoundingClientRect(); return { x: r.left + (ox + (p.x + .5) * C) * S / dpr, y: r.top + (oy + (p.y + .5) * C) * S / dpr }; },
      get cell() { return C * S / dpr; }, reset() { vis.clear(); ghosts.clear(); veiled.clear(); move = atk = null; last = 0; onState(api); kick(); },
      redraw() { last = 0; kick(); }, destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(raf); },
    };
    layout(); kick(); return api;
  }
  window.GameMap = { create, reach, inside, N };
})();
