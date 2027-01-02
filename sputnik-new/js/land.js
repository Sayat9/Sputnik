/* Большой мир (Land): 1000×1000 клеток, город ровно в середине, вокруг — области 50×50. Дальше пока пусто: заполняем по ходу.
   Координаты общие для всего мира; город (town.js) внутри себя считает от своего угла, наружу отдаёт общие.
   Ничего не хранится в таблицах: что лежит на клетке, считают soil (земля) и thing (предмет) — одинаково у всех игроков.
   Новая область = строка в ZONES + её земля в soil. Приметы внутри областей (дом фермера, озеро, лагерь) — в sights.js. Туман: seen у героя — открытые клетки, ими же рисуются карты (atlas.js). */
(function () {
  const N = 1000, O = Town.O, M = Town.N, SIGHT = 8, { hash, brush } = Town;
  // Мир поделён на куски PART×PART клеток; загружены только куски не дальше RING кусков от героя (см. World.live): хотя бы 30 клеток в каждую сторону. around — их границы: [столбец, ряд, столбец, ряд].
  const PART = 10, RING = 3, rim = v => Math.max(0, Math.min(N / PART - 1, v)), around = p => { const i = Math.floor(p.x / PART), j = Math.floor(p.y / PART); return [rim(i - RING), rim(j - RING), rim(i + RING), rim(j + RING)]; };
  window.Places = {
    hall: { name: "Тестовая комната", n: 10, start: { x: 4, y: 5 }, gate: { x: 4, y: 9 } },                 // gate — плитка, с которой входят в город
    land: { name: "Мир", n: N, start: { x: O + 24, y: O + 27 } },                                        // игра начинается на площади у фонтана
  };

  /* ===== области: [id, название, столбец, ряд] — в квадратах 50×50, считая от города ===== */
  const ZONES = [
    ["town", "Город", 0, 0], ["north", "Пшеничные поля", 0, -1], ["east", "Восточные поля", 1, 0], ["west", "Западные поля", -1, 0], ["south", "Каменистая земля", 0, 1],
    ["nw", "Северо-западная окраина", -1, -1], ["ne", "Северо-восточная окраина", 1, -1], ["sw", "Юго-западная окраина", -1, 1], ["se", "Юго-восточная окраина", 1, 1],
  ].map(([id, name, i, j]) => ({ id, name, i, j }));
  const WILD = { id: "wild", name: "Неизведанные земли" }, part = v => Math.floor((v - O) / M), grid = new Map(ZONES.map(z => [z.i + "," + z.j, z]));
  const zone = (x, y) => grid.get(part(x) + "," + part(y)) || WILD;
  const place = h => (h.at === "hall" ? Places.hall.name : h.at === "town" ? "Город" : zone(h.x, h.y).name);                 // at town — из сохранений до большого мира

  /* ===== земля =====
     w — пшеница, m — межа между наделами, g — луг, r — камни, d — дорога от ворот, v — пусто; у примет ещё e, s, a, p, b, o (см. sights.js). В городе — "". */
  const wave = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
  function soil(x, y) {
    const i = part(x), j = part(y), p = x - O, q = y - O; if (!i && !j) return ""; if (Math.abs(i) > 1 || Math.abs(j) > 1) return "v"; const own = Sights.soil(x, y); if (own) return own;
    const out = (v, s) => (s > 0 ? v - M + 1 : -v);                                                       // сколько клеток от города
    if ((!i && (p === 24 || p === 25) && out(q, j) < 46 + hash(x, y, 21) * 5) || (!j && (q === 24 || q === 25) && out(p, i) < 46 + hash(x, y, 21) * 5)) return "d";
    let k = !i ? (j < 0 ? "w" : "r") : "g";
    // Угол — переход: чем ближе к северной или южной области, тем больше её земли; граница рваная, пятнами.
    if (i && j) { const a = out(p, i), b = out(q, j), share = (b / (a + b) - .5) * 1.15 + .5; if (wave(x / 6, y / 6, 31) * .7 + wave(x / 2.5, y / 2.5, 32) * .3 < share) k = j < 0 ? "w" : "r"; }
    return k === "w" && (x % 13 === 0 || y % 10 === 0) ? "m" : k;
  }
  const plot = (x, y) => { const v = hash(Math.floor(x / 13), Math.floor(y / 10), 51); return v < .2 ? 2 : v < .42 ? 1 : 0; };                 // надел: 0 — спелый, 1 — зелёный, 2 — сжатый
  // Предмет на клетке — не больше одного на квадрат 5×5 и не у его края: два предмета никогда не касаются, и запереть проход они не могут.
  function thing(x, y) {
    const own = Sights.thing(x, y); if (own != null) return own; const i = Math.floor(x / 5), j = Math.floor(y / 5); if (x - i * 5 !== 1 + Math.floor(hash(i, j, 41) * 3) || y - j * 5 !== 1 + Math.floor(hash(i, j, 42) * 3)) return "";
    const v = hash(i, j, 43); switch (soil(x, y)) { case "g": return v < .32 ? "tree" : v < .36 ? "stump" : ""; case "r": return v < .28 ? "boulder" : v < .5 ? "stones" : ""; case "w": return plot(x, y) === 2 && v < .7 ? "hay" : ""; default: return ""; }
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < N && y < N, solid = (x, y) => !inside(x, y) || (Town.inside({ x, y }) ? Town.solid(x, y) : !!thing(x, y));
  const tall = (x, y) => solid(x, y) && (!inside(x, y) || Town.inside({ x, y }) || !Sights.LOW.has(thing(x, y)));                 // закрывает выстрел: над водой и забором стрела пролетает

  /* ===== отрисовка: клетки [x0, x1) × [y0, y1) мира на холст g, C пикселей на клетку. plain — для карты: без значков на крышах ===== */
  const WHEAT = [["#8f6a24", ["#c2933a", "#d2a546", "#b3842f"], "#efcf78"], ["#6c682a", ["#8f8b38", "#a19a44", "#7f7a30"], "#c9bd62"]], FLOWERS = { west: ["#d8c45c", "#e6dac0"], other: ["#c9d0d8", "#b9789a"] };
  const COAT = { g: 4, w: 3, r: 2, s: 1.5, m: 1, d: 1, e: 1, b: 1, o: 1, v: 0, a: 0, p: 1 }, FRINGE = { g: "#4d5a33", w: "#b3842f", r: "#6d675d", s: "#bda269", m: "#75603f", d: "#75603f" };                 // чья кромка ложится поверх соседа
  function paint(g, C, x0, y0, x1, y1, plain) {
    const B = brush(g, C), { px, u, fine, grass, dirt, tree, hay } = B, X = x => (x - x0) * C, Y = y => (y - y0) * C, w = x1 - x0 + 2, map = []; for (let j = y0 - 1; j <= y1; j++) for (let i = x0 - 1; i <= x1; i++) map.push(inside(i, j) ? soil(i, j) : "#"); const at = (i, j) => map[(j - y0 + 1) * w + i - x0 + 1];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const a = X(i), b = Y(j), k = at(i, j); if (!k) continue;
      if (k === "#") px("#0d0a08", a, b, C, C); else if (Sights.SOIL[k]) Sights.SOIL[k](B, C, i, j, a, b);
      else if (k === "g") {
        grass(i, j, a, b); const v = wave(i / 7, j / 7, 61), c = FLOWERS[i < O ? "west" : "other"][hash(Math.floor(i / 9), Math.floor(j / 9), 62) > .5 ? 1 : 0];
        if (v > .6) for (let n = 0; n < (fine ? 4 : 1); n++) { const A = a + hash(i * 5 + n, j, 63) * (C - 3 * u), B = b + hash(i, j * 5 + n, 64) * (C - 4 * u); px("#3c4828", A + u / 2, B + u, u, u * 2); px(c, A, B, u * 2, u * 2); }
        else if (fine && v < .36) for (let n = 0; n < 4; n++) { const A = a + hash(i * 5 + n, j, 65) * (C - 4 * u), B = b + hash(i, j * 5 + n, 66) * (C - 5 * u); px("#75854a", A, B + u, u, u * 3); px("#64733f", A + u, B, u, u * 4); px("#75854a", A + 2 * u, B + u, u, u * 3); }
      } else if (k === "w") {
        const p = plot(i, j); if (p === 2) { px("#8a7040", a, b, C, C); const n = fine ? 5 : 2; for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) px(hash(i * n + q, j * n + r, 52) > .4 ? "#b39556" : "#6f5a34", a + (q + hash(i * n + q, j * n + r, 53) * .5) * C / n, b + (r + .2) * C / n, u * 2, u); continue; }
        const [base, T, ear] = WHEAT[p], R = fine ? 4 : 2, n = fine ? 6 : 2, h = C / R; px(base, a, b, C, C);
        for (let r = 0; r < R; r++) for (let q = 0; q < n; q++) { const v = hash(i * n + q, j * R + r, 54), A = a + (q + v * .5) * C / n, B = b + r * h + hash(i * n + q, j * R + r, 55) * h * .3; px(T[Math.floor(v * 3)], A, B, Math.max(u, C / n * .62), h * .78); if (fine) px(ear, A + (v > .5 ? u : 0), B, u, u * 2); }
      } else if (k === "r") {
        const v = wave(i / 5, j / 5, 71); px(v > .55 ? "#6f6454" : v > .35 ? "#6d675d" : "#656159", a, b, C, C);
        for (let n = 0; n < (fine ? 7 : 2); n++) { const s = u * (1 + Math.floor(hash(n, i, j) * 3)), A = a + hash(i * 9 + n, j, 72) * (C - s * 2), B = b + hash(i, j * 9 + n, 73) * (C - s - u); if (fine) px("#4d473e", A, B + s, s * 1.6, u); px(hash(i + n, j, 74) > .5 ? "#8b857a" : "#7c766b", A, B, s * 1.6, s); }
        if (fine && hash(i, j, 75) > .84) { let A = a + C * .2, B = b + C * hash(i, j, 76); for (let n = 0; n < 9; n++) { px("#403b33", A, Math.max(b, Math.min(b + C - u, B)), C * .08, u); A += C * .07; B += (hash(n, i, j + 3) - .5) * u * 4; } } else if (fine && hash(i, j, 77) > .87) for (let n = 0; n < 3; n++) px("#8d8350", a + C * (.3 + n * .12), b + C * .5 - (n % 2) * u, u, u * 3);
      } else if (k === "d" || k === "m") { dirt(i, j, a, b); if (k === "m" && fine) for (let n = 0; n < 5; n++) px(n % 2 ? "#64733f" : "#4d5a33", a + hash(i * 5 + n, j, 56) * (C - 2 * u), b + hash(i, j * 5 + n, 57) * (C - 2 * u), u * 2, u * 2); }
      else { px(["#4a4337", "#473f34", "#4d463a"][Math.floor(hash(i, j, 81) * 3)], a, b, C, C); for (let n = 0; n < (fine ? 4 : 1); n++) px(hash(n, i, j) > .5 ? "#564e40" : "#3d372d", a + hash(i * 4 + n, j, 82) * (C - 2 * u), b + hash(i, j * 4 + n, 83) * (C - u), u * 2, u); }
    }
    // рваный край: земля «старше» заходит на соседнюю
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = at(i, j); if (!k || k === "#") continue; for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const o = at(i + dx, j + dy); if (!o || o === "#" || !(COAT[o] > COAT[k]) || !FRINGE[o]) continue; for (let n = 0; n < (fine ? 7 : 2); n++) { const v = hash(i * 7 + n, j * 7 + dx * 2 + dy, 91) * (C - 3 * u), z = u * (1 + Math.floor(hash(n, i, j) * (fine ? 5 : 2))); px(FRINGE[o], dx ? X(i) + (dx > 0 ? C - z : 0) : X(i) + v, dy ? Y(j) + (dy > 0 ? C - z : 0) : Y(j) + v, dx ? z : 3 * u, dy ? z : 3 * u); } } }
    for (let j = y0 - 1; j <= y1; j++) for (let i = x0 - 1; i <= x1; i++) { const t = inside(i, j) && at(i, j) && thing(i, j); if (!t) continue; const a = X(i), b = Y(j); if (t === "tree") tree(i, j, a, b); else if (t === "hay") hay(a, b); else if (t === "fence") Sights.fence(B, C, i, j, a, b); else { const q = Sights.look(t, i, j), s = q && Figure.prop(q, C); if (s) g.drawImage(s, Math.round(a + C / 2 - s.width / 2), Math.round(b + C / 2 - s.height / 2)); } }
    Sights.paint(g, B, C, x0, y0, x1, y1); const a = Math.max(x0, O), b = Math.max(y0, O), c = Math.min(x1, O + M), d = Math.min(y1, O + M); if (a >= c || b >= d) return;
    g.save(); g.beginPath(); g.rect(X(a), Y(b), (c - a) * C, (d - b) * C); g.clip(); g.translate(X(a), Y(b)); Town.paint(g, C, a - O, b - O, c - O, d - O, plain); g.restore();
  }
  // Цвет клетки одной точкой — для карты издалека.
  const TINT = { g: "#4f5c35", r: "#6d675d", m: "#7a673f", d: "#8a7450", v: "#453e32" }, LUMP = { tree: "#33431f", stump: "#6b5a35", boulder: "#8f8a80", stones: "#857f74", hay: "#dcb95f" };
  const tint = (x, y) => { if (Town.inside({ x, y })) return Town.tint(x, y); const own = Sights.tint(x, y); if (own) return own; const t = thing(x, y), k = soil(x, y); return t ? LUMP[t] : k === "w" ? ["#bd9138", "#8c8738", "#957b48"][plot(x, y)] : TINT[k]; };

  /* ===== туман =====
     seen — квадраты 32×32: «столбец,ряд» → 32 числа (бит = клетка) или 1, если квадрат открыт весь. Открывают шаги героя (World.take), поэтому у ведущего и игрока выходит одно и то же.
     onOpen — сюда карта подписывается на только что открытые клетки. */
  const DISC = []; for (let y = -SIGHT; y <= SIGHT; y++) for (let x = -SIGHT; x <= SIGHT; x++) if (x * x + y * y <= (SIGHT + .4) ** 2) DISC.push([x, y]);
  const seen = (h, x, y) => { const c = h.seen && h.seen[(x >> 5) + "," + (y >> 5)]; return c === 1 || (!!c && (c[y & 31] >>> (x & 31) & 1) === 1); };
  function reveal(h, cx, cy) {
    const s = h.seen || (h.seen = {}); for (const [dx, dy] of DISC) {
      const x = cx + dx, y = cy + dy; if (!inside(x, y)) continue; const key = (x >> 5) + "," + (y >> 5), r = y & 31, b = 1 << (x & 31); let c = s[key]; if (c === 1) continue; if (!c) c = s[key] = Array(32).fill(0); if (c[r] & b) continue;
      c[r] |= b; if (c[r] === -1 && c.every(v => v === -1)) s[key] = 1; if (Land.onOpen) Land.onOpen(h, x, y);
    }
  }
  // Открытые клетки одного квадрата k — по одной в f.
  const opened = (seen, k, f) => { const c = seen[k], [i, j] = k.split(",").map(Number); if (c) for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if ((c === 1 || c[y] >>> x & 1) && inside(i * 32 + x, j * 32 + y)) f(i * 32 + x, j * 32 + y); };

  window.Land = { N, O, M, PART, SIGHT, around, ZONES, WILD, zone, place, soil, thing, solid, tall, sight: Sights.covers, DENS: Sights.dens, inside, paint, tint, seen, reveal, opened, onOpen: null };
})();
