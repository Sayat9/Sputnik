/* Карта. Зал: поле 10×10, стены вокруг, предметы, фигурки героев и монстров, подсветка хода, ходьба, рывок и удары. Правила — в world.js: карта шлёт приказы (send) и играет события (play).
   Большой мир (land.js) больше экрана: камера идёт за героем, пальцем её можно сдвинуть, масштаб тот же, что в зале. Враги за краем экрана отмечены стрелками (hints).
   Рисуется в пикселях рисунка (art px): один такой пиксель — целое число пикселей экрана, поэтому картинка чёткая. */
(function () {
  const N = 10, TOP = 54, LOW = 108, SIDE = 58;                                  // клеток по стороне; место под имя сверху и под круглые кнопки (снизу или слева), css px
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
  const noise = (x, y, k = 0) => { let h = (x * 7919 + y * 104729 + k * 31337 + 17) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const WIND = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];                 // стороны света по часовой, с севера
  const inside = (x, y, n = N) => x >= 0 && y >= 0 && x < n && y < n;
  // Клетки, куда можно дойти за steps шагов (диагональ — тоже один шаг, как в бою Sputnik), и путь к каждой.
  // n — размер места; tight — не срезать углы: true — любых занятых клеток, функция — только тех, на которые она укажет.
  function reach(from, steps, blocked, n = N, tight = false) {
    const seen = new Map([[from.x + "," + from.y, []]]), corner = typeof tight === "function" ? tight : blocked; let edge = [from];
    for (let i = 0; i < steps; i++) { const next = []; for (const p of edge) for (const [dx, dy] of DIRS) { const x = p.x + dx, y = p.y + dy, k = x + "," + y; if (!inside(x, y, n) || seen.has(k) || blocked(x, y) || (tight && dx && dy && (corner(p.x + dx, p.y) || corner(p.x, p.y + dy)))) continue; seen.set(k, [...seen.get(p.x + "," + p.y), { x, y }]); next.push({ x, y }); } edge = next; }
    seen.delete(from.x + "," + from.y); return seen;
  }

  function create(canvas, { settings, send, onState, onHit, onDraw, room = () => 0 }) {
    const x = canvas.getContext("2d"), me = new Proxy({}, { get: (o, k) => World.me[k], set: (o, k, v) => { World.me[k] = v; return true; } }), vis = new Map(), shakes = new Map(), ghosts = new Map(), corpses = new Map(), veiled = new Set(); let raf = 0, last = 0, base = null, C = 32, ox = 0, oy = 0, S = 1, dpr = 1, move = null, dash = false, wait = false, dead = false, atk = null, bits = [];
    // ghosts — разрушенные предметы, пока удар не дошёл; corpses — монстры, которых в мире уже нет: убитый ждёт удара (t0 пуст) и рассыпается, сбежавший тает; veiled — лежащее, которое ещё не упало.
    const V = id => vis.get(id) || (vis.set(id, { walk: null, blow: null, ready: 0, side: 0, hold: null }), vis.get(id)), mine = () => V(World.id);                 // что показывает карта: ходьба, удар, стойка каждого героя
    const wide = () => !!World.me && World.me.at === "land", props = () => World.things(World.me ? World.me.at : "hall"), PART = Land.PART, chunks = new Map(), cam = { x: 0, y: 0, free: false, chase: false }; let drag = null, cw = 0, ch = 0;
    const far = World.far, beast = u => World.foes[u.id] === u, war = () => wide() && !!World.me.brawl;                 // war — бой с монстрами
    const rivals = () => (wide() ? World.here().filter(u => u.brawl && u.brawl === World.me.brawl && beast(u)) : World.here().filter(h => h.id !== World.id && !h.down)), propAt = p => [...props(), ...rivals()].find(q => q.x === p.x && q.y === p.y);                 // по кому можно бить

    function layout() {
      const r = canvas.parentElement.getBoundingClientRect(); if (!r.width || !r.height) return; dpr = window.devicePixelRatio || 1;
      const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr), top = TOP * dpr, low = LOW * dpr, side = SIDE * dpr, high = wide() ? top : Math.max(top, room() * dpr);                 // room — место под круглую карту сверху
      // Круглые кнопки не должны закрывать клетки: место под них — снизу или слева, где зал выйдет крупнее.
      const under = Math.min(W / (N + .5), (H - high - low) / (N + .4)), beside = Math.min((W - side) / (N + .5), (H - top) / (N + 1)), left = beside > under, cell = Math.max(under, beside); canvas.parentElement.classList.toggle("beside", left && !wide());
      S = Math.max(1, Math.round(cell / 38)); C = Math.max(12, Math.floor(cell / S)); canvas.width = Math.ceil(W / S); canvas.height = Math.ceil(H / S);
      canvas.style.setProperty("--w", canvas.width * S / dpr + "px"); canvas.style.setProperty("--h", canvas.height * S / dpr + "px");
      cw = canvas.width; ch = canvas.height; canvas.style.touchAction = wide() ? "none" : ""; if (wide()) { base = true; chunks.clear(); look(0, performance.now()); last = 0; return; }
      ox = Math.max(Math.round((canvas.width - C * N) / 2), left ? Math.ceil(side / S) : 0); const up = left ? top : high, free = canvas.height - (up + (left ? 0 : low)) / S; oy = Math.round(up / S + (free - C * N) / 2); base = ground(); last = 0;
    }

    // Где герой на экране: в пути — между клетками.
    const PACE = v => (v.run ? 140 : v.idle ? 330 : v.wide ? 210 : 300), GAIT = v => (v.run ? .75 : .5), ends = w => (w ? w.t0 + w.path.length * PACE(w) : 0);                 // миллисекунд на клетку; шагов ногами на клетку; когда дойдёт
    function where(h, now = performance.now()) { const v = V(h.id), w = v.walk; if (!w) return v.hold && v.hold.at || { x: h.x, y: h.y }; const u = Math.max(0, now - w.t0) / PACE(w), i = Math.floor(u); if (i >= w.path.length) return { x: h.x, y: h.y }; const a = i ? w.path[i - 1] : w.from, b = w.path[i], k = u - i; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; }
    // Камера большого мира: за героем, а после сдвига пальцем — где оставили, но не дальше загруженных кусков. У края мира чуть заходит за него, чтобы имя и кнопки не закрывали клетки.
    function look(dt, now) {
      const p = where(World.me, now), T = TOP * dpr / S, L = LOW * dpr / S, [i0, j0, i1, j1] = Land.around(World.me), end = Math.ceil(Land.N / PART) - 1;
      if (!cam.free) { const d = Math.hypot(p.x - cam.x, p.y - cam.y); if (cam.chase && settings().anim && d > .12 && d < 40) { const k = Math.min(1, dt * 9 + .02); cam.x += (p.x - cam.x) * k; cam.y += (p.y - cam.y) * k; } else { cam.x = p.x; cam.y = p.y; cam.chase = false; } }
      const fit = (c, size, from, to, a, b) => { const lo = size - (to + 1) * PART * C - (to === end ? b : 0), hi = (from ? 0 : a) - from * PART * C; return lo > hi ? c : Math.max(lo, Math.min(hi, c)); }, my = (T + ch - L * .5) / 2; ox = Math.round(fit(cw / 2 - (cam.x + .5) * C, cw, i0, i1, C * .5, C * .5)); oy = Math.round(fit(my - (cam.y + .5) * C, ch, j0, j1, T, L));
      if (cam.free) held();
    }
    // Камера встаёт ровно туда, что сейчас на экране (у края города она упирается).
    const held = () => { const T = TOP * dpr / S, L = LOW * dpr / S; cam.x = (cw / 2 - ox) / C - .5; cam.y = ((T + ch - L * .5) / 2 - oy) / C - .5; };
    // Мир рисуется загруженными кусками (World.live), каждый — один раз. Соседние с экраном готовятся заранее, по одному за кадр, чтобы бег не дёргался; дальние забываются.
    const part = (i, j) => { const k = i + "," + j; let cv = chunks.get(k); if (!cv) { cv = Object.assign(document.createElement("canvas"), { width: PART * C, height: PART * C }); Land.paint(cv.getContext("2d"), C, i * PART, j * PART, i * PART + PART, j * PART + PART); chunks.set(k, cv); } return cv; };
    function ground2() {
      x.fillStyle = "#0d0a08"; x.fillRect(0, 0, cw, ch); const on = (i, j) => World.live.has(i + "," + j), a0 = Math.floor(-ox / C / PART), b0 = Math.floor(-oy / C / PART), a1 = Math.ceil((cw - ox) / C / PART) - 1, b1 = Math.ceil((ch - oy) / C / PART) - 1, size = chunks.size;
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) if (on(i, j)) x.drawImage(part(i, j), ox + i * PART * C, oy + j * PART * C);
      if (chunks.size === size) ahead: for (let j = b0 - 1; j <= b1 + 1; j++) for (let i = a0 - 1; i <= a1 + 1; i++) if (on(i, j) && !chunks.has(i + "," + j)) { part(i, j); break ahead; }
      if (chunks.size > (a1 - a0 + 5) * (b1 - b0 + 5)) for (const k of chunks.keys()) { const [i, j] = k.split(",").map(Number); if (i < a0 - 2 || j < b0 - 2 || i > a1 + 2 || j > b1 + 2) chunks.delete(k); }
    }
    // Светящаяся плитка: вход в город и двери десяти мест.
    function pad(p, t, col) {
      const a = ox + p.x * C, b = oy + p.y * C; if (a < -C || b < -C || a > cw || b > ch) return; const k = settings().anim ? (Math.sin(t * 2.4 + p.x) + 1) / 2 : .5, w = Math.max(1, Math.round(C / 18)), o = Math.round(C * .12), z = C - o * 2;
      x.fillStyle = col[0]; x.globalAlpha = .16 + k * .16; x.fillRect(a + 1, b + 1, C - 2, C - 2); x.globalAlpha = 1; for (const [c, d] of [["#17100b", w], [col[1], 0]]) for (const [u, v, m, n] of [[0, 0, z, w], [0, z - w, z, w], [0, 0, w, z], [z - w, 0, w, z]]) { x.fillStyle = c; x.fillRect(a + o + u + d, b + o + v + d, m, n); }
      const c = Math.round(C / 2), l = Math.round(C * (.1 + k * .05)); x.fillStyle = col[1]; x.globalAlpha = .55 + k * .45; for (let d = -l; d <= l; d++) x.fillRect(a + c - (l - Math.abs(d)), b + c + d, (l - Math.abs(d)) * 2 + 1, 1); x.globalAlpha = 1;
    }
    const SITE = ["#ffcf6a", "#ffe08a"], SHUT = ["#8a7a5c", "#c4b08a"], GATE = ["#6fc3ff", "#bfe6ff"];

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
      raf = 0; if (dead || !World.me) return; const city = wide(), fight = war(), all = World.here(), gap = (city && (cam.chase || drag || steer || nudge)) || shakes.size || bits.length || corpses.size || all.some(h => { const v = V(h.id); return v.walk || v.blow || (h.stance ? v.ready < 1 : v.ready > 0); }) ? 16 : 110, dt = Math.min(.1, (now - last) / 1000); if (now - last < gap && last) return kick(); last = now; if (!base) { layout(); if (!base) return kick(); }
      const t = now / 1000; x.imageSmoothingEnabled = false; if (city) { drive(now); look(dt, now); ground2(); Sights.alive(x, C, v => ox + v * C, v => oy + v * C, settings().anim ? t : 0, -ox / C, -oy / C, (cw - ox) / C, (ch - oy) / C); for (const s of Town.sites) pad(s, t, Town.TALKS.includes(s.id) ? SITE : SHUT); } else { x.drawImage(base, 0, 0); torch(2.5, t); torch(7.5, t); pad(Places.hall.gate, t, GATE); }
      if (settings().grid) { x.fillStyle = "rgba(20,12,6,.55)"; if (city) { for (let i = Math.ceil(-ox / C); i * C + ox < cw; i++) x.fillRect(ox + i * C - 1, 0, 1, ch); for (let i = Math.ceil(-oy / C); i * C + oy < ch; i++) x.fillRect(0, oy + i * C - 1, cw, 1); } else for (let i = 0; i <= N; i++) { x.fillRect(ox + i * C - (i ? 1 : 0), oy, 1, C * N); x.fillRect(ox, oy + i * C - (i ? 1 : 0), C * N, 1); } }
      if (move) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const k of move.keys()) { const [i, j] = k.split(",").map(Number); mark(ox + i * C, oy + j * C, city && !fight ? 0 : on, city && !fight ? SOFT : BLUE); } }
      if (atk) { const on = settings().anim ? Math.floor(t * 2.5) % 2 : 0; for (const p of atk.cells) if (!propAt(p)) mark(ox + p.x * C, oy + p.y * C, 0, RED); for (const p of [...props(), ...rivals()]) if (inReach(p)) mark(ox + p.x * C, oy + p.y * C, on || p === atk.target, p === atk.target ? GOLD : HOT); }
      if (all.length > 1) for (const h of all) { const v = V(h.id); if (World.goes(h) && !v.walk) mark(ox + h.x * C, oy + h.y * C, 0, TURN); }
      for (const h of all) if (h.guard && !V(h.id).blow) mark(ox + h.x * C, oy + h.y * C, 0, GUARD);
      for (const p of props()) drawProp(p, now); for (const p of ghosts.values()) drawProp(p, now); for (const i of World.lying(World.me.at)) if (!veiled.has(i.id)) star(i, t);
      const tier = u => (u.down ? 0 : beast(u) && Foes.fly(u) ? 2 : 1); all.sort((a, b) => tier(a) - tier(b)); const list = all.map(h => [h, V(h.id)]), dying = []; for (const [id, c] of corpses) { const k = c.t0 ? (now - c.t0) / 420 : 0; if (k >= 1) corpses.delete(id); else if (c.t0) drawUnit(c.u, c.v, now, t, dt, 1 - Math.max(0, k)); else dying.push([c.u, c.v]); }
      const at = [...dying, ...list].map(([h, v]) => ({ ...drawUnit(h, v, now, t, dt), h, v })); if (atk && atk.target && atk.shot && !mine().blow) lane(atk.target, t); effects(now, dt); if (fight) hints(); onDraw(at.filter(p => p.on)); kick();
    }
    // Герой или монстр (K — его вид). fade — непрозрачность: тающий монстр. Возвращает, где он на экране; on — виден ли.
    function drawUnit(h, v, now, t, dt, fade = 1) {
      const K = h.hero ? null : Foes.of(h), fly = K && K.fly, air = K && settings().anim ? h.tie * 5 : 0; v.ready = settings().anim ? Math.max(0, Math.min(1, v.ready + (h.stance ? dt : -dt) * 6)) : h.stance || (K && h.brawl) ? 1 : 0; if (K && h.brawl) v.ready = 1;
      let px = h.x, py = h.y, st = { idle: settings().anim ? t + air : 0, ready: v.ready }, jx = 0, jy = 0, lift = fly ? .3 + (settings().anim ? Math.sin(t * 3 + air) * .04 : 0) : 0; const walk = v.walk; if (v.hold && v.hold.at) { px = v.hold.at.x; py = v.hold.at.y; }
      if (walk) {
        const u = Math.max(0, now - walk.t0) / PACE(walk), i = Math.floor(u);
        if (i >= walk.path.length) { v.walk = null; onState(api); }
        else { const a = i ? walk.path[i - 1] : walk.from, b = walk.path[i], k = u - i; px = a.x + (b.x - a.x) * k; py = a.y + (b.y - a.y) * k; if (!walk.slide) { h.dir = Figure.dirOf(b.x - a.x, b.y - a.y); st = { walk: (((walk.ph || 0) + u * GAIT(walk)) % 1 + 1) % 1, run: walk.run }; }
          if (walk.run && !fly) { const s = Math.floor(now / 35), q = Math.max(1, C / 26); jx = Math.round((noise(s, 1) - .5) * 2 * q); jy = Math.round((noise(s, 2) - .5) * 2 * q); if (s !== walk.s) { walk.s = s; bits.push({ x: px + .5 - (b.x - a.x) * .3 + jx / C, y: py + .5 - (b.y - a.y) * .3 + .1, vx: -(b.x - a.x) * .8, vy: -(b.y - a.y) * .8, t: .28, c: s % 2 ? "#b9a684" : "#8a7a60" }); } } }
      }
      const cx = Math.round(ox + (px + .5) * C), blow = v.blow; let cy = Math.round(oy + (py + .5) * C);
      if (blow) { st = { hit: blowStep(h, v, now), toss: blow.toss }; if (st.hit == null) st = { idle: t, ready: v.ready }; else if (K && !K.weapon) { const k = Math.max(0, Beasts.strike(st.hit)), l = Math.hypot(blow.p.x - px, blow.p.y - py) || 1; jx = Math.round((blow.p.x - px) / l * k * C * .34); jy = Math.round((blow.p.y - py) / l * k * C * .34); lift *= 1 - k * .7; } }                 // зверь бросается на цель
      const out = { x: px, y: py, lift, on: cx > -C && cy > -C && cx < cw + C && cy < ch + C }; if (!out.on) return out;
      const sz = C * .4 * (K ? K.size : 1); x.globalAlpha = fade; x.fillStyle = fly ? "rgba(0,0,0,.24)" : "rgba(0,0,0,.34)"; for (let v = -3; v <= 3; v++) { const w = Math.round(sz * Math.sqrt(1 - v * v / 12)), q = Math.max(1, Math.round(sz / 5.6)); x.fillRect(cx - w, cy + Math.round(sz * .3) + v * q, w * 2, q); } x.globalAlpha = 1; cy -= Math.round(lift * C);
      const down = h.down && !(v.hold && !v.hold.down), key = "h" + h.id; if (shakes.has(key)) { const k = (now - shakes.get(key)) / 320; if (k >= 1) shakes.delete(key); else jx += Math.round(Math.sin(k * 26) * (1 - k) * C * .1); }
      if (h.off || down) x.globalAlpha = .55; if (fade < 1) x.globalAlpha = fade; if (down) x.filter = "grayscale(1) brightness(.6)"; const s = K ? Foes.sprite(blow && blow.e.toss ? { ...h, bare: false } : h, h.dir, st, C) : Figure.sprite(v.blow ? { ...h.hero, weapon: v.blow.weapon } : World.calm({ at: h.at, x: Math.round(px), y: Math.round(py) }) ? { ...h.hero, weapon: "none" } : h.hero, h.dir, down ? { idle: 0 } : st, C); x.drawImage(s, cx - s.width / 2 + jx, cy - s.height / 2 + jy); x.globalAlpha = 1; x.filter = "none"; if (!down) quills(v.hold ? v.hold.stuck : h.stuck, cx + jx, cy + jy, h.dir);
      if (h.ill && !down) for (let i = 0; i < 3; i++) { const q = (t * .7 + i / 3) % 1, u = Math.max(1, Math.round(C / 20)); x.globalAlpha = 1 - q; x.fillStyle = i % 2 ? "#c6ee6a" : "#8fc43a"; x.fillRect(Math.round(cx + (i - 1) * C * .2 + Math.sin(t * 3 + i * 2) * u), Math.round(cy - C * (.1 + q * .5)), u * 2, u * 2); } x.globalAlpha = 1; return out;                 // яд: зелёные пузырьки
    }
    // Враги моего боя за краем экрана: стрелка у края и сколько до врага клеток.
    const DIGIT = ["75557", "26227", "71747", "71717", "55711", "74717", "74757", "71111", "75757", "75717"].map(s => [...s].map(Number));
    function hints() {
      const u = Math.max(1, Math.round(C / 19)), L = SIDE * dpr / S * .3, T = TOP * dpr / S * 1.15, mx = cw / 2, my = ch / 2;
      for (const f of rivals()) {
        const p = where(f), dx = ox + (p.x + .5) * C - mx, dy = oy + (p.y + .5) * C - my; if (Math.abs(dx) < mx - C * .2 && dy > T * .6 - my && dy < my - C * .2) continue;
        const k = Math.min(dx ? (mx - L) / Math.abs(dx) : 9, dy ? (dy < 0 ? my - T : my - L) / Math.abs(dy) : 9), a = Math.round(mx + dx * k), b = Math.round(my + dy * k), r = Math.atan2(dy, dx), R = u * 5;
        x.save(); x.translate(a, b); x.rotate(r); for (const [c, g] of [["#1a0f08", 2 * u], ["#f0563c", 0]]) { x.fillStyle = c; x.beginPath(); x.moveTo(R + g * 1.3, 0); x.lineTo(-R * .7 - g * .6, -R * .9 - g); x.lineTo(-R * .7 - g * .6, R * .9 + g); x.closePath(); x.fill(); } x.restore();
        const s = String(far(f, World.me)), w = s.length * 4 * u - u, A = Math.round(Math.max(u, Math.min(cw - w - u, a - Math.cos(r) * R * 2.3 - w / 2))), B = Math.round(Math.max(u, Math.min(ch - 6 * u, b - Math.sin(r) * R * 2.3 - 2.5 * u))); for (const [c, g] of [["#1a0f08", u], ["#ffe3d6", 0]]) { x.fillStyle = c; [...s].forEach((d, i) => DIGIT[d].forEach((row, j) => { for (let q = 0; q < 3; q++) if (row >> (2 - q) & 1) x.fillRect(A + (i * 4 + q) * u - g, B + j * u - g, u + g * 2, u + g * 2); })); }
      }
    }
    // Стрелы, застрявшие в герое (рисуются не больше пяти), и блёклая звёздочка над тем, что лежит на земле.
    function quills(n, cx, cy, dir) { const u = Math.max(1, Math.round(C / 26)); for (let i = 0; i < Math.min(5, n); i++) { const a = (i * 137 + 25 + dir * 45) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a); for (const [w, o] of [[2, 1], [0, 0]]) for (let k = 0; k <= 10; k++) { const r = C * (.12 + k * .042); x.fillStyle = o ? "#1a0f08" : k > 7 ? "#e2603f" : "#ecd09a"; x.fillRect(Math.round(cx + dx * r) - o, Math.round(cy + dy * r) - o, u + w, u + w); } } }
    function star(i, t) {
      const p = ox + i.x * C, q = oy + i.y * C; if (p < -C || q < -C || p > cw || q > ch) return; const u = Math.max(1, Math.round(C / 19)), on = World.busy(i.x, i.y), a = Math.round(ox + (i.x + (on ? .82 : .5)) * C), b = Math.round(oy + (i.y + (on ? .82 : .5)) * C), k = settings().anim ? (Math.sin(t * 2.6 + i.x * 1.7 + i.y) + 1) / 2 : .6, l = k > .55 ? 3 : 2;
      x.fillStyle = "#fff2c4"; x.globalAlpha = .1 + k * .12; x.fillRect(a - 2 * u, b - 2 * u, 5 * u, 5 * u); x.globalAlpha = .4 + k * .4; x.fillRect(a - l * u, b, (l * 2 + 1) * u, u); x.fillRect(a, b - l * u, u, (l * 2 + 1) * u); x.globalAlpha = .3 + k * .3; x.fillRect(a - u, b - u, 3 * u, 3 * u); x.globalAlpha = 1;
    }
    const GRAZE = ["rgba(255,150,40,.28)", "", "#ffb04a", ""], TURN = ["rgba(244,212,142,.12)", "", "#f4d48e", ""], GUARD = ["rgba(120,170,210,.2)", "", "#a9cfe8", ""], SOFT = ["rgba(98,190,255,.27)", "", "", ""], BLUE = ["rgba(98,190,255,.32)", "rgba(98,190,255,.42)", "#8fd0ff", "#dff4ff"], RED = ["rgba(214,64,44,.24)", "rgba(214,64,44,.24)", "#b8503c", "#b8503c"], HOT = ["rgba(236,72,44,.5)", "rgba(236,72,44,.62)", "#ff9a7a", "#ffd9c8"], GOLD = ["rgba(255,190,60,.55)", "rgba(255,190,60,.55)", "#ffe08a", "#fff6dc"];
    const inReach = p => atk.keys.has(p.x + "," + p.y);
    // Траектория: пунктир от героя к цели; преграды, которые она цепляет углом, обведены оранжевым.
    function lane(o, t) {
      const dx = o.x - me.x, dy = o.y - me.y, l = Math.hypot(dx, dy), u = Math.max(1, Math.round(C / 18)), n = Math.round(l * 5), run = settings().anim ? (t * 1.6) % 1 : 0, part = atk.shot ? World.risk(World.me, o) : [];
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
      const u = Math.max(0, now - blow.t0) / BLOW, shot = blow.toss || (blow.weapon && Figure.GEAR[blow.weapon].shot);
      if (u >= Figure.IMPACT && !blow.fly) { blow.fly = now; blow.time = shot ? 40 + 55 * Math.hypot(blow.p.x - h.x, blow.p.y - h.y) : 0; }
      if (blow.fly && !blow.done && now - blow.fly >= blow.time) land(h, blow);
      if (u >= 1 && blow.done) { v.blow = null; onState(api); return null; } return Math.min(1, u);
    }
    // Удар дошёл: только теперь показываем урон, разрушение, гибель и упавшие стрелы.
    function land(h, blow) {
      blow.done = true; const p = blow.p, e = blow.e, id = e.t.hero != null ? e.t.hero : e.t.foe, foe = id != null, key = foe ? "h" + id : "p" + e.t.prop; if (foe) V(id).hold = null; else ghosts.delete(e.t.prop); const c = e.t.foe && corpses.get(e.t.foe); if (c) { c.v.hold = null; c.t0 = performance.now(); } if (e.push) V(id).walk = { path: [e.push], from: { x: e.x, y: e.y }, run: true, slide: true, wide: true, t0: settings().anim ? performance.now() : -1e9, ph: 0 }; for (const id of blow.fresh) veiled.delete(id);
      if (settings().anim && !e.miss) { shakes.set(key, performance.now()); for (let i = 0; i < (e.hp ? 12 : 30); i++) { const a = Math.random() * 6.3, v = 1.2 + Math.random() * 2.2; bits.push({ x: p.x + .5, y: p.y + .5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: .25 + Math.random() * (e.hp ? .25 : .45), c: (foe ? ["#ff9a7a", "#c23a2a", "#7a2418"] : ["#fff6dc", "#d8b67c", "#8a7a60"])[i % 3] }); } } onHit(e, h);
    }
    function effects(now, dt) {
      const u = Math.max(1, Math.round(C / 24)), dot = (c, a, b, w) => { x.fillStyle = c; x.fillRect(Math.round(ox + a * C - w / 2), Math.round(oy + b * C - w / 2), w, w); };
      for (const h of World.here()) { const blow = V(h.id).blow; if (!blow || !blow.fly || blow.done) continue;
        const g = blow.toss ? { shot: "spear" } : Figure.GEAR[blow.weapon] || {}, k = Math.min(1, (now - blow.fly) / blow.time), dx = blow.p.x - h.x, dy = blow.p.y - h.y, l = Math.hypot(dx, dy), q = (.6 + (l - .9) * k) / l;
        if (blow.toss) for (let i = 0; i < 18; i++) { const v = q + (.3 - i * .06) / l; dot(i < 3 ? "#eef3f5" : "#8a6238", h.x + .5 + dx * v, h.y + .5 + dy * v, i === 1 || i === 2 ? u * 2 : u); }
        else for (let i = 0; i < 7; i++) { const v = q - i * .07 / l; dot(g.shot === "arrow" ? (i ? (i > 4 ? "#b8412c" : "#d8b67c") : "#eef3f5") : i < 2 ? "#ffffff" : g.col, h.x + .5 + dx * v, h.y + .5 + dy * v, g.shot === "arrow" ? u * (i ? 1 : 2) : u * Math.max(1, 5 - i)); }
      }
      bits = bits.filter(b => (b.t -= dt) > 0); for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; dot(b.c, b.x, b.y, u * 2); }
    }
    function mark(a, b, on, col) {
      if (a <= -C || b <= -C || a >= cw || b >= ch) return;
      x.fillStyle = col[on ? 1 : 0]; x.fillRect(a + 1, b + 1, C - 2, C - 2); if (!col[on ? 3 : 2]) return; x.fillStyle = col[on ? 3 : 2]; const l = Math.round(C / 4), w = Math.max(1, Math.round(C / 24)), z = C - 1;
      for (const [u, v, m, n] of [[1, 1, l, w], [1, 1, w, l], [z - l, 1, l, w], [z - w, 1, w, l], [1, z - w, l, w], [1, z - l, w, l], [z - l, z - w, l, w], [z - w, z - l, w, l]]) x.fillRect(a + u, b + v, m, n);
    }
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    const cellAt = e => { const r = canvas.getBoundingClientRect(), k = dpr / S; return { x: Math.floor(((e.clientX - r.left) * k - ox) / C), y: Math.floor(((e.clientY - r.top) * k - oy) / C) }; };

    // Приказ ушёл — ждём ответа (по сети он идёт к ведущему), второй раз не шлём.
    const order = c => { wait = true; onState(api); return send(c).catch(() => {}).finally(() => { wait = false; if (!dead) { last = 0; onState(api); kick(); } }); };
    const idle = () => { const v = mine(); return !wait && !v.walk && !v.blow; };
    function go(p) { if (!move || !move.has(p.x + "," + p.y) || !idle()) return false; const run = dash; move = null; dash = false; if (wide()) { cam.free = false; cam.chase = true; } order({ k: "walk", to: { x: p.x, y: p.y }, dash: run }); return true; }
    /* Свободная ходьба (большой мир вне боя): steer — куда тянут джойстик или держат стрелку, nudge — одна клетка. Приказы идут по клетке, следующий — чуть раньше, чем герой дошёл, чтобы он не спотыкался;
       на медленной связи (rtt — сколько ждём ответа) — сразу по две-три клетки. Упёрся — скользит вдоль стены в ближайшую открытую сторону. */
    let steer = null, nudge = null, sent = false, rtt = 0, due = 0, rest = 0; const roam = () => wide() && !me.down && !World.fight(me);
    const open = (px, py, [dx, dy]) => !World.busy(px + dx, py + dy, World.id, "land") && !(dx && dy && (Land.solid(px + dx, py) || Land.solid(px, py + dy)));
    const course = a => WIND.map((d, i) => [Math.abs(((i - a) % 8 + 12) % 8 - 4), d]).filter(q => q[0] < 1.7).sort((p, q) => p[0] - q[0]).map(q => q[1]).find(d => open(me.x, me.y, d));
    function drive(now) {
      const w = nudge || steer; if (!w || sent || wait || now < rest || mine().blow) return; if (!roam()) { steer = nudge = null; return; }
      if ((settings().anim ? ends(mine().walk) : due) - now > Math.min(400, rtt * 1.2 + 40)) return;
      const d = course(w.a), run = !nudge && w.run, far = nudge ? 1 : Math.min(3, Math.ceil((rtt + 40) / PACE({ run, wide: true }))); nudge = null; if (!d) { if (!mine().walk) me.dir = Math.round(w.a) % 8; return; }
      const c = { x: me.x + d[0], y: me.y + d[1] }; for (let n = 1; n < far && !World.risky(c) && open(c.x, c.y, d); n++) { c.x += d[0]; c.y += d[1]; }
      cam.free = false; cam.chase = true; sent = true; const t = performance.now(); send({ k: "walk", to: c, run }, true).then(() => { rtt = rtt * .6 + (performance.now() - t) * .4; }, () => { rest = performance.now() + 250; }).finally(() => { sent = false; kick(); });
    }
    // Новый отрезок пути: идущий герой продолжает без остановки, даже если сменил шаг на бег.
    function stride(v, e, t0) {
      const w = v.walk, run = !!(e.dash || e.run), idle = !!e.idle, now = performance.now(), end = w && w.path[w.path.length - 1]; if (e.id === World.id) due = now + e.path.length * PACE({ run, wide: wide() });
      if (!w || !wide() || t0 < 0 || w.slide || now > ends(w) + 60 || end.x !== e.from.x || end.y !== e.from.y) { v.walk = { path: [...e.path], from: e.from, run, idle, wide: wide(), t0, ph: 0 }; return; }
      if (w.run !== run || w.idle !== idle) { const u = (now - w.t0) / PACE(w), i = Math.min(w.path.length, Math.floor(u)), k = u - i; if (i) w.from = w.path[i - 1]; w.path = w.path.slice(i); w.ph += u * GAIT(w); w.run = run; w.idle = idle; w.ph -= k * GAIT(w); w.t0 = now - k * PACE(w); }
      w.path.push(...e.path);
    }
    const stance = on => { if (me.dir % 1 && !on) me.dir = Math.round(me.dir) % 8; if (on || me.stance) { me.stance = on; send({ k: "stance", on, dir: me.dir }).catch(() => {}); } };
    // Режим атаки: первое нажатие выбирает цель и поворачивает героя, второе по той же цели — удар.
    const mayWalk = () => (World.table(World.me) ? World.mine : wide());
    const stop = () => { if (atk) stance(false); atk = null; };
    function aim(p) {
      if (!atk || !idle()) return false; const o = propAt(p); if (!o || !inReach(o)) return false;
      if (atk.target !== o) { atk.target = o; me.dir = Figure.aimOf(o.x - me.x, o.y - me.y); stance(true); last = 0; onState(api); return true; }
      order({ k: "blow", [o.hero ? "hero" : beast(o) ? "foe" : "prop"]: o.id, toss: atk.toss }); return true;
    }
    // Событие мира: World уже знает итог, карта показывает, как это было.
    let lying = new Set(World.items.map(i => i.id)); const met = new Map(Object.entries(World.foes));                 // met — монстры, как их видела карта: убитого в World уже нет
    function play(e) {
      const v = e.id && V(e.id), t0 = settings().anim ? performance.now() : -1e9, own = e.id === World.id;
      if (e.k === "go" || (e.k === "rise" && wide())) { vis.delete(e.id); if (own) { vis.clear(); ghosts.clear(); corpses.clear(); veiled.clear(); shakes.clear(); bits = []; atk = move = null; cam.free = cam.chase = false; base = null; layout(); } last = 0; onState(api); return kick(); }
      const who = World.unit(e.id), news = lying; lying = new Set(World.items.map(i => i.id)); if (["walk", "blow"].includes(e.k) && who && who.at !== World.me.at) return;                 // это случилось в другом месте
      if (v && v.blow && !v.blow.done && (e.k === "leave" || e.k === "blow")) land(who || { id: e.id }, v.blow);
      if (e.k === "foes") { for (const f of e.add || []) met.set(f.id, World.foes[f.id]); for (const id of e.del || []) { const u = met.get(id); if (u && e.fled && settings().anim) corpses.set(id, { u, v: V(id), t0: performance.now() }); vis.delete(id); met.delete(id); } }
      else if (e.k === "roam") { for (const { id, from, path } of e.list) stride(V(id), { id, from, path, idle: true }, t0); } else if (e.k === "brawl") { if (World.id in e.set) { atk = move = null; if (e.set[World.id]) { steer = nudge = null; if (wide()) { cam.free = false; cam.chase = true; } } } }
      if (e.k === "leave") vis.delete(e.id); else if (e.k === "walk") stride(v, e, t0);
      else if (e.k === "blow") {
        const fresh = (e.drop || []).map(i => i.id).filter(i => !news.has(i)); fresh.forEach(i => veiled.add(i)); v.blow = { p: { x: e.x, y: e.y }, e, fresh, weapon: e.weapon, toss: e.toss, t0 }; const id = e.t.hero != null ? e.t.hero : e.t.foe;
        if (id != null) V(id).hold = { hp: e.was, stuck: e.stuck0, down: false, at: e.push ? { x: e.x, y: e.y } : null }; else if (!e.hp) ghosts.set(e.t.prop, { id: e.t.prop, kind: e.kind, x: e.x, y: e.y });
        if (e.t.foe && !e.hp) { const u = met.get(id) || { id, kind: e.kind, x: e.x, y: e.y, dir: 4, tie: 0, stuck: 0 }; corpses.set(id, { u, v: V(id), t0: 0 }); vis.delete(id); met.delete(id); }
      }
      if (own && ["blow", "guard", "rest", "end"].includes(e.k)) { atk = move = null; if (me.dir % 1 && e.k !== "blow") me.dir = Math.round(me.dir) % 8; } if (e.k === "turn" && !own && (e.bid ? e.bid === World.me.brawl : !wide())) atk = move = null;
      if (move && !own && mayWalk()) move = World.routes(World.me, dash);
      last = 0; onState(api); kick();
    }
    // Город двигается пальцем; после сдвига нажатие не считается выбором клетки.
    let slid = false;
    canvas.addEventListener("pointerdown", e => { slid = false; if (wide() && e.isPrimary) drag = { x: e.clientX, y: e.clientY, on: false }; });
    canvas.addEventListener("pointermove", e => { if (!drag || !e.isPrimary) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.on) { if (Math.hypot(dx, dy) < 9) return; drag.on = slid = true; held(); canvas.setPointerCapture(e.pointerId); } cam.free = true; cam.chase = false; cam.x -= dx * dpr / S / C; cam.y -= dy * dpr / S / C; drag.x = e.clientX; drag.y = e.clientY; last = 0; kick(); });
    for (const k of ["pointerup", "pointercancel"]) canvas.addEventListener(k, () => { drag = null; });
    canvas.addEventListener("click", e => { if (slid) return; const p = cellAt(e); if (atk) aim(p); else go(p); });
    const ro = new ResizeObserver(() => { layout(); kick(); }); ro.observe(canvas.parentElement);
    const api = {
      N, me, go, play, steer(s) { steer = s; if (s) last = 0; kick(); }, step(a) { nudge = { a }; last = 0; kick(); }, get moving() { return !!move; }, get dashing() { return !!move && dash; }, get waiting() { return wait; }, get walking() { return !!mine().walk; }, walks: id => !!V(id).walk, get attacking() { return !!atk; }, get striking() { return !!mine().blow; }, get held() { return !!mine().hold; }, get risk() { return atk && atk.target && atk.shot ? World.risk(World.me, atk.target) : []; }, get tossing() { return !!atk && atk.toss; }, get target() { return atk && atk.target; }, aim,
      startAttack(range, toss) { if (!idle()) return; move = null; const cells = [], [x0, y0, w, h] = !wide() ? [0, 0, N, N] : Town.yard(me) ? Town.yardRect : [me.x - range, me.y - range, range * 2 + 1, range * 2 + 1]; if (wide()) { cam.free = false; cam.chase = true; } for (let j = y0; j < y0 + h; j++) for (let i = x0; i < x0 + w; i++) { const d = far(me, { x: i, y: j }); if (d > 0 && d <= range && !(war() && Land.solid(i, j)) && !World.sight(World.me, { x: i, y: j }).full) cells.push({ x: i, y: j }); } atk = { toss: !!toss, shot: Data.shot(World.me.hero, toss), cells, keys: new Set(cells.map(c => c.x + "," + c.y)), target: null }; stance(true); last = 0; kick(); onState(api); }, cells: () => (move ? [...move.keys()] : []),
      startMove(run) { if (!idle() || !mayWalk()) return; stop(); dash = !!run; move = World.routes(World.me, dash); last = 0; onState(api); }, cancel() { move = null; stop(); last = 0; onState(api); },
      foes: rivals, toScreen: p => { const r = canvas.getBoundingClientRect(); return { x: r.left + (ox + (p.x + .5) * C) * S / dpr, y: r.top + (oy + (p.y + .5) * C) * S / dpr }; },
      get where() { return where(World.me); }, get panned() { return cam.free; }, relayout() { layout(); kick(); }, get cell() { return C * S / dpr; }, reset() { base = null; vis.clear(); ghosts.clear(); corpses.clear(); veiled.clear(); met.clear(); for (const f of Object.values(World.foes)) met.set(f.id, f); lying = new Set(World.items.map(i => i.id)); move = atk = null; last = 0; onState(api); kick(); },
      redraw() { last = 0; kick(); }, destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(raf); },
    };
    layout(); kick(); return api;
  }
  window.GameMap = { create, reach, inside, N };
})();
