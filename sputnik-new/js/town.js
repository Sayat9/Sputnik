/* Город (Town) посреди большого мира (land.js): план 50×50, особые точки, отрисовка кусками и значки мест.
   План и отрисовка — в клетках самого города (от его угла), а всё, что отдаётся наружу в window.Town, — в общих клетках мира: O — где город начинается.
   Город мирный: оружие убрано, ходов нет, можно только ходить (по STEPS клеток за раз).
   Исключение — тренировочная площадка: там оружие в руках, а манекены не ломаются.
   Сменить план: HOUSES (дома), SITES (здания с названиями), SPOTS (места без крыши), HATCHES (люки), PROPS (мелочи на улицах). Всё остальное строится само. */
(function () {
  const N = 50, O = 475, STEPS = 10;
  const hash = (x, y, k = 0) => { let h = (x * 7919 + y * 104729 + k * 31337 + 17) | 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  /* ===== план =====
     Здание: [x, y, ширина, высота, сторона двери n|e|s|w, цвет крыши]. Перед дверью — клетка входа.
     Улицы: главный крест (23–26), площадь (18–31), малые улицы (11–12 и 37–38), дорога вдоль стены (1–2 и 47–48). */
  const RED = "#8e4a34", BROWN = "#7a5636", SLATE = "#56636f", MOSS = "#68704a", STRAW = "#a08548", PLUM = "#6d4a5e";
  const SITES = [
    ["smith", "Кузница", 5, 28, 6, 5, "e", "#4b4643"], ["church", "Церковь", 29, 4, 6, 7, "s", "#5f6d84"], ["academy", "Академия", 28, 32, 8, 4, "s", "#4a5d80"], ["arena", "Арена", 3, 14, 8, 8, "e", "#8d7a5c"],
    ["auction", "Аукцион", 32, 27, 5, 4, "w", "#a58a3e"], ["tavern", "Таверна", 13, 27, 5, 6, "e", "#a0602f"], ["guild", "Гильдия авантюристов", 28, 13, 7, 5, "s", "#4d6a5a"],
  ];
  // Места без крыши: [id, название, x, y, ширина, высота]. yard — площадка, где можно бить манекены.
  const SPOTS = [["board", "Доска объявлений", 28, 18, 2, 1], ["fountain", "Фонтан", 24, 24, 2, 2], ["north", "Северный выход", 24, 0, 2, 1], ["south", "Южный выход", 24, 49, 2, 1], ["west", "Западный выход", 0, 24, 1, 2], ["east", "Восточный выход", 49, 24, 1, 2], ["yard", "Тренировочная площадка", 27, 37, 10, 10]];
  const HATCHES = [[12, 25], [38, 11], [25, 35], [11, 38], [38, 42]], DUMMIES = [[29, 39], [33, 39], [31, 41], [34, 43], [29, 44]];
  const HOUSES = [
    [3, 3, 4, 4, "n", BROWN], [8, 3, 3, 4, "e", RED], [3, 8, 4, 3, "s", SLATE], [8, 8, 3, 3, "e", MOSS],
    [13, 3, 4, 3, "n", BROWN], [18, 3, 5, 3, "n", RED], [13, 7, 4, 4, "s", SLATE], [18, 7, 5, 4, "s", BROWN], [39, 3, 4, 4, "w", RED], [44, 3, 3, 4, "n", STRAW], [39, 8, 3, 3, "s", BROWN], [43, 8, 4, 3, "s", MOSS],
    [13, 13, 4, 5, "w", STRAW], [18, 13, 5, 4, "s", RED], [13, 19, 4, 4, "w", RED], [33, 19, 4, 4, "e", BROWN], [39, 13, 4, 4, "w", BROWN], [44, 13, 3, 4, "e", SLATE], [39, 21, 4, 2, "w", SLATE], [44, 20, 3, 3, "e", STRAW], [3, 34, 4, 3, "w", BROWN], [8, 34, 3, 3, "e", MOSS],
    [13, 34, 4, 3, "s", PLUM], [18, 33, 5, 4, "s", RED], [39, 27, 4, 4, "w", STRAW], [44, 27, 3, 5, "e", RED], [39, 32, 4, 5, "w", BROWN], [44, 33, 3, 4, "e", PLUM],
    [3, 39, 4, 4, "n", RED], [8, 39, 3, 3, "e", STRAW], [3, 44, 4, 3, "s", BROWN], [8, 43, 3, 4, "e", SLATE], [39, 39, 4, 3, "n", BROWN], [44, 39, 3, 4, "e", RED], [39, 43, 4, 4, "w", MOSS], [44, 44, 3, 3, "s", BROWN],
  ];
  // Мелочи, которые занимают клетку: l — фонарь, m — прилавок, F — фонтан (2×2), a — вода, b — бочка, c — ящик, h — стог, n — доска объявлений, u — манекен.
  const PROPS = { l: [[22, 22], [27, 22], [22, 27], [27, 27], [23, 8], [26, 8], [23, 15], [26, 15], [23, 35], [26, 35], [23, 44], [26, 47], [10, 24], [39, 24]], m: [[20, 20], [21, 20], [28, 20], [29, 20], [20, 29], [21, 29], [28, 29], [29, 29]], F: [[24, 24], [25, 24], [24, 25], [25, 25]], a: [], b: [[18, 32], [3, 31], [4, 31], [31, 26]], c: [[3, 29], [4, 29], [37, 33]], h: [[43, 25], [46, 19]], n: [[28, 18], [29, 18]], u: DUMMIES };
  for (let y = 40; y < 45; y++) for (let x = 15; x < 21; x++) if (Math.hypot((x - 17.5) / 3, (y - 42) / 2.4) < 1) PROPS.a.push([x, y]);

  // Клетки: s — улица, q — площадь, d — тропа, g — трава, W — стена, G — ворота (открыты), y — площадка, B — здание, T — дерево и мелочи из PROPS.
  const cell = Array.from({ length: N }, () => Array(N).fill("g")), fill = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) cell[j][i] = c; };
  for (const [a, w] of [[1, 2], [11, 2], [23, 4], [37, 2], [47, 2]]) { fill(a, 1, w, N - 2, "s"); fill(1, a, N - 2, w, "s"); }
  fill(18, 18, 14, 14, "q"); for (const [x, y, w, h] of [[0, 0, N, 1], [0, N - 1, N, 1], [0, 0, 1, N], [N - 1, 0, 1, N]]) fill(x, y, w, h, "W"); fill(24, 0, 2, 1, "G"); fill(24, N - 1, 2, 1, "G"); fill(0, 24, 1, 2, "G"); fill(N - 1, 24, 1, 2, "G");
  const door = ([x, y, w, h, s]) => ({ n: { x: x + (w >> 1), y: y - 1 }, s: { x: x + (w >> 1), y: y + h }, w: { x: x - 1, y: y + (h >> 1) }, e: { x: x + w, y: y + (h >> 1) } }[s]);
  const sites = SITES.map(([id, name, ...r]) => ({ id, name, r, ...door(r) })), builds = [...HOUSES.map(r => ({ r, ...door(r) })), ...sites];
  const spots = SPOTS.map(([id, name, ...r]) => ({ id, name, r, spot: true, x: r[0] + (r[2] - 1) / 2, y: r[1] + (r[3] - 1) / 2 })), Y = spots.find(s => s.id === "yard").r, yardR = Y, yard = p => p.x >= Y[0] && p.y >= Y[1] && p.x < Y[0] + Y[2] && p.y < Y[1] + Y[3]; fill(...Y, "y");
  for (const b of builds) fill(...b.r.slice(0, 4), "B");
  for (const b of builds) { let { x, y } = b; const [dx, dy] = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[b.r[4]]; while (cell[y][x] === "g") { cell[y][x] = "d"; x += dx; y += dy; } }                 // тропа от двери до улицы
  for (const [k, l] of Object.entries(PROPS)) for (const [x, y] of l) cell[y][x] = k;
  const WALK = "sqdgyG", open = (x, y) => WALK.includes(cell[y][x]);
  // Деревья — на траве, но так, чтобы не запереть проход: у дерева не больше одного занятого соседа по сторонам.
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) if (cell[y][x] === "g" && hash(x, y, 5) > .55 && [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([a, b]) => !open(x + a, y + b)).length < 2) cell[y][x] = "T";
  const solid = (x, y) => x < 0 || y < 0 || x >= N || y >= N || !open(x, y);

  // Клочки травы, куда не попасть, зарастают деревьями: подсветка не обещает лишнего.
  { const q = [[24, 45]], seen = new Set(["24,45"]); while (q.length) { const [x, y] = q.pop(); for (const [a, b] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const k = x + a + "," + (y + b); if (!solid(x + a, y + b) && !seen.has(k)) { seen.add(k); q.push([x + a, y + b]); } } } for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (cell[y][x] === "g" && !seen.has(x + "," + y)) cell[y][x] = "T"; }

  /* ===== значки мест 12×12 ===== */
  const ART = {
    church: [".....##.....", "....#oo#....", "....#oo#....", ".####oo####.", ".#oooooooo#.", ".####oo####.", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo#....", ".....##....."],
    guild: ["##........##", "#o#......#o#", ".#o#....#o#.", "..#o#..#o#..", "...#o##o#...", "....#oo#....", "....#oo#....", "...#o##o#...", ".##o#..#o##.", ".#++#..#++#.", "#+##....##+#", "##........##"],
    tavern: ["............", ".########...", "#oooooooo#..", "#oooooooo###", "##########o#", "#++++++++#o#", "#+#+#+#++#o#", "#+#+#+#++#o#", "#+#+#+#+###.", "#++++++++#..", "#++++++++#..", ".########..."],
    auction: ["......##....", ".....#oo#...", "....#oooo#..", "...#oooooo#.", "....#oooo#..", "...#+#oo#...", "..#+#.##....", ".#+#........", "#+#.........", "##..#######.", "....#ooooo#.", "....#######."],
    yard: ["....####....", "..##oooo##..", ".#oo++++oo#.", ".#o+oooo+o#.", "#o+oo++oo+o#", "#o+o+##+o+o#", "#o+o+##+o+o#", "#o+oo++oo+o#", ".#o+oooo+o#.", ".#oo++++oo#.", "..##oooo##..", "....####...."],
    smith: ["............", "############", "#oooooooooo#", ".###ooooooo#", "...#oooooo#.", "....#oooo#..", "....#oooo#..", ".....#oo#...", "....#oooo#..", "..##oooooo##", "..#oooooooo#", "..##########"],
    academy: ["............", ".####..####.", "#oooo##oooo#", "#o++o##o++o#", "#oooo##oooo#", "#o++o##o++o#", "#oooo##oooo#", "#o++o##o++o#", "#oooo##oooo#", "#oooo##oooo#", ".####oo####.", ".....##....."],
    arena: ["############", "#ooooo+++++#", "#ooooo+++++#", "#ooooo+++++#", "#++++#ooooo#", "#+++##ooooo#", "#++++#ooooo#", ".#+++ooooo#.", ".#+++ooooo#.", "..#++oooo#..", "...##oo##...", ".....##....."],
  };
  const INKS = { church: ["#f4d48e", "#fff2c4"], guild: ["#dfe7ea", "#d6a64c"], tavern: ["#fff2dc", "#e2a03c"], auction: ["#b9824a", "#e8c98a"], yard: ["#f2e6cc", "#d2492f"], smith: ["#b9c2c7", "#fff"], academy: ["#efe2c2", "#7a5a3a"], arena: ["#c9574a", "#e9ddc4"] };
  const emblem = (g, id, x, y, u) => { const [o, p] = INKS[id]; ART[id].forEach((r, j) => [...r].forEach((c, i) => { if (c === ".") return; g.fillStyle = c === "#" ? "#17100b" : c === "o" ? o : p; g.fillRect(x + i * u, y + j * u, u, u); })); };

  /* ===== отрисовка =====
     Рисует клетки [x0, x1) × [y0, y1) на холст g; клетка (x0, y0) — в его углу, C — пикселей на клетку. Соседние куски стыкуются без швов. */
  const shade = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
  // Кисть: px — прямоугольник, u — «пиксель» рисунка, fine — крупно ли (рисовать ли мелочи); grass, dirt, tree, hay — клетка (i, j) с углом в (a, b); roof — крыша дома b, X и Y переводят клетку в пиксель. Ею же рисуют land.js и sights.js.
  const flue = ([x, y, w, h]) => { const wide = w >= h, l = Math.max(w, h) * (hash(x * 50 + y, 1) > .5 ? .22 : .74); return [x + (wide ? l : w * .2) + .2, y + (wide ? h * .16 : l) + .2]; };                 // где на крыше труба
  const brush = (g, C) => {
    const px = (c, a, b, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(Math.round(a), Math.round(b), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }, u = Math.max(1, Math.round(C / 24)), fine = C > 12;
    const grass = (i, j, a, b) => { px(["#4d5a33", "#47542f", "#525f37", "#4a5732"][Math.floor(hash(i, j) * 4)], a, b, C, C); for (let k = 0; k < (fine ? 9 : 2); k++) px(hash(i * 9 + k, j, 6) > .5 ? "#64733f" : "#3c4828", a + hash(i * 40 + k, j, 1) * (C - 2 * u), b + hash(i, j * 40 + k, 2) * (C - 3 * u), u, u * (hash(k, i, j) > .5 ? 2 : 1)); if (fine && hash(i, j, 8) > .9) px(hash(i, j, 9) > .5 ? "#d8c45c" : "#c9d0d8", a + C * .3, b + C * .6, u * 2, u * 2); };
    const dirt = (i, j, a, b) => { px("#75603f", a, b, C, C); for (let k = 0; k < (fine ? 7 : 1); k++) px(hash(k, i, j) > .5 ? "#8a7450" : "#5f4d32", a + hash(i * 30 + k, j) * (C - 2 * u), b + hash(i, j * 30 + k) * (C - u), u * 2, u); };
    const tree = (i, j, a, b) => { const cx = a + C / 2, cy = b + C / 2, R = C * (.46 + hash(i, j, 7) * .12), z = Math.max(1, u), t = [["#2b3a20", "#3f5429", "#587036"], ["#31371c", "#4d5527", "#6c7435"], ["#3d2f1a", "#6b4a22", "#8f6a2c"]][hash(i, j, 11) > .88 ? 2 : hash(i, j, 11) > .5 ? 1 : 0], blob = (c, r, ox) => { for (let d = -r; d < r; d += z) { const m = Math.sqrt(r * r - d * d) * (.88 + hash(i + d, j, r | 0) * .2); px(c, cx - m + ox, cy + d + ox, m * 2, z); } }; blob("rgba(8,6,4,.3)", R, C * .12); blob("#17100b", R, 0); blob(t[0], R - z, 0); blob(t[1], R * .75, -C * .06); blob(t[2], R * .4, -C * .13); };
    const hay = (a, b) => { px("#17100b", a + C * .06, b + C * .1, C * .88, C * .8); for (let r = 0; r < 8; r++) px(["#c9a24c", "#dcb95f", "#b28c3c"][r % 3], a + C * .1, b + C * (.14 + r * .09), C * .8, C * .09); };
    function step(b, X, Y) { const s = b.r[4], a = X(b.x), q = Y(b.y), t = Math.round(C * .3), l = Math.round(C * .7), o = (C - l) / 2; const [A, B, w, h] = { n: [a + o, q + C - t, l, t], s: [a + o, q, l, t], w: [a + C - t, q + o, t, l], e: [a, q + o, t, l] }[s]; px("#17100b", A - 1, B - 1, w + 2, h + 2); px("#a5895a", A, B, w, h); px("#7c6340", s === "e" || s === "w" ? A + w / 2 : A, s === "e" || s === "w" ? B : B + h / 2, s === "e" || s === "w" ? 1 : w, s === "e" || s === "w" ? h : 1); }
    // Двускатная крыша: конёк вдоль длинной стороны, свет слева сверху.
    function roof(b, X, Y) {
      const [x, y, w, h, , col] = b.r, a = X(x), q = Y(y), W = w * C, H = h * C, wide = w >= h, L = wide ? W : H, D = wide ? H : W, seed = x * 50 + y, put = (c, l, d, m, n) => (wide ? px(c, a + l, q + d, m, n) : px(c, a + d, q + l, n, m)), row = Math.max(2, Math.round(C / 6)), i = Math.max(1, Math.round(C / 12));
      step(b, X, Y); px("#17100b", a, q, W, H); px(shade(col, .55), a + 1, q + 1, W - 2, H - 2);
      for (let d = i, r = 0; d < D - i; d += row, r++) { const up = d + row / 2 < D / 2, k = (up ? 1.12 : .8) * (1 - Math.abs(d / D - .5) * (up ? .25 : -.15)), n = Math.min(row, D - i - d); put(shade(col, k), i, d, L - i * 2, n - 1); if (fine) for (let l = i + (r % 2 ? row * .8 : 0), t = 0; l < L - i; l += row * 1.6, t++) { const v = hash(seed + r, t, 4); if (v > .72) put(shade(col, k * (v > .86 ? 1.14 : .84)), l, d, Math.min(row * 1.6, L - i - l), n - 1); put(shade(col, k * .72), l, d, 1, n - 1); } }
      put(shade(col, 1.45), i, D / 2 - u, L - i * 2, u * 2); put(shade(col, .45), i, D / 2 + u, L - i * 2, u); for (const l of [0, L - i]) put(shade(col, .4), l, 0, i, D);
      if (b.id === "church") { const m = C * 1.9, A = a + W / 2 - m / 2; px("#17100b", A, q, m, H); for (let d = 0; d < m - 2; d += u) px(shade(col, d < m / 2 ? 1.25 : .85), A + 1 + d, q + 1, u, H - 2); px(shade(col, 1.6), A + m / 2 - u, q + 1, u * 2, H - 2); }
      if (!b.id || ["smith", "tavern"].includes(b.id)) { const f = flue(b.r), A = X(f[0] - .2), B = Y(f[1] - .2), z = Math.round(C * (b.id === "smith" ? .62 : .4)); px("#17100b", A - 1, B - 1, z + 2, z + 2); px("#8b8177", A, B, z, z); px("#a89d91", A, B, z, u); px(b.id === "smith" ? "#ff9a2a" : "#1d1713", A + z * .25, B + z * .25, z * .5, z * .5); if (b.id === "smith") px("#ffe58a", A + z * .4, B + z * .4, z * .22, z * .22); }
    }
    return { px, u, fine, grass, dirt, tree, hay, step, roof };
  };
  function paint(g, C, x0, y0, x1, y1, plain) {
    const Y0 = yardR, { px, u, fine, grass, dirt, tree, hay, step, roof } = brush(g, C), X = x => (x - x0) * C, Y = y => (y - y0) * C;
    const stones = (i, j, a, b, base, T, n) => { px(base, a, b, C, C); const s = C / n; for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const v = hash(i * n + p, j * n + q, 3), off = ((j * n + q) % 2) * s * .5, A = a + p * s + off, w = Math.min(s, a + C - A); px(T[Math.floor(v * T.length)], A, b + q * s, w - 1, s - 1); if (off && !p) px(T[Math.floor(hash(i * n - 1, j * n + q, 3) * T.length)], a, b + q * s, off - 1, s - 1); if (fine) px("rgba(255,240,205,.13)", A, b + q * s, w - 1, 1); } };
    for (let j = Math.max(0, y0 - 1); j < Math.min(N, y1 + 1); j++) for (let i = Math.max(0, x0 - 1); i < Math.min(N, x1 + 1); i++) {
      const a = X(i), b = Y(j), c = cell[j][i], paved = i > 17 && i < 32 && j > 17 && j < 32;
      if (c === "W" || c === "G") {
        const edge = j === 0 || j === N - 1, m = Math.round(C / 4);
        if (c === "G") {
          stones(i, j, a, b, "#3d352c", ["#6f6454", "#675c4d", "#776b5a", "#60564a"], 3); px("rgba(8,6,4,.34)", a, b, C, C); const first = (edge ? i : j) === 24, t = C * .2, leaf = (p, q, w, h) => { px("#17100b", p, q, w, h); px("#7d5732", p + 1, q + 1, w - 2, h - 2); for (const v of [.2, .7]) edge ? px("#a8a49c", p, q + h * v, w, u * 2) : px("#a8a49c", p + w * v, q, u * 2, h); };
          edge ? leaf(first ? a : a + C - t, b, t, C) : leaf(a, first ? b : b + C - t, C, t);
        } else {
          stones(i, j, a, b, "#2a2622", ["#6b655d", "#625c55", "#746e65"], 2); px("#15110e", a, edge ? (j ? b + C - m : b) : b, edge ? C : m, edge ? m : C); if (!edge && i) px("#15110e", a + C - m, b, m, C);
          // столбы ворот с огнём
          if ((edge ? i : j) === 23 || (edge ? i : j) === 26) { px("#17100b", a, b, C, C); px("#7d766c", a + 1, b + 1, C - 2, C - 2); px("#948c80", a + 1, b + 1, C - 2, u * 2); px("#5d574f", a + C * .2, b + C * .2, C * .6, C * .6); px("#17100b", a + C * .32, b + C * .32, C * .36, C * .36); px("#ff9a2a", a + C * .38, b + C * .38, C * .24, C * .24); px("#ffe58a", a + C * .45, b + C * .45, C * .1, C * .1); }
        } continue;
      }
      if (paved) stones(i, j, a, b, "#4b4338", ["#8d8069", "#867963", "#948770"], 2); else if (c === "s" || c === "l" && (i > 22 && i < 27)) stones(i, j, a, b, "#3d352c", ["#6f6454", "#675c4d", "#776b5a", "#60564a"], 3);
      else if (c === "y" || c === "u") {
        px("#8f7a52", a, b, C, C); for (let k = 0; k < (fine ? 9 : 2); k++) px(["#a38d62", "#7d6a45", "#99845a"][Math.floor(hash(k, i, j) * 3)], a + hash(i * 30 + k, j) * (C - 3 * u), b + hash(i, j * 30 + k) * (C - u), u * 3, u);
        const e = Math.max(2, Math.round(C / 9)), side = (p, q, w, h) => { px("#17100b", a + p, b + q, w, h); px("#8a6238", a + p + 1, b + q + 1, w - 2, h - 2); }; if (i === Y0[0]) side(0, 0, e, C); if (i === Y0[0] + Y0[2] - 1) side(C - e, 0, e, C); if (j === Y0[1]) side(0, 0, C, e); if (j === Y0[1] + Y0[3] - 1) side(0, C - e, C, e);
      } else if (c === "d") dirt(i, j, a, b); else grass(i, j, a, b);
    }
    for (const [i, j] of HATCHES) if (i >= x0 - 1 && i <= x1 && j >= y0 - 1 && j <= y1) { const cx = X(i) + C / 2, cy = Y(j) + C / 2, d = (c, R) => { for (let q = -R; q < R; q += u) { const m = Math.sqrt(Math.max(0, R * R - q * q)); px(c, cx - m, cy + q, m * 2, u); } }; d("#17100b", C * .4); d("#7b7f82", C * .36); d("#4e5356", C * .29); for (const v of [-.16, 0, .16]) px("#15191b", cx - C * .18, cy + C * v - u, C * .36, u * 2); px("#a5abae", cx - C * .2, cy - C * .31, C * .4, u); }
    // мягкий край: трава заходит на мостовую
    if (fine) for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (cell[j] && "sd".includes(cell[j][i])) for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const n = cell[j + dy] && cell[j + dy][i + dx]; if (n !== "g" && n !== "T") continue; for (let k = 0; k < 6; k++) { const v = hash(i * 6 + k, j * 6 + dx * 2 + dy, 12) * (C - 3 * u), z = u * (1 + Math.floor(hash(k, i, j) * 3)); px("#4d5a33", dx ? X(i) + (dx > 0 ? C - z : 0) : X(i) + v, dy ? Y(j) + (dy > 0 ? C - z : 0) : Y(j) + v, dx ? z : 3 * u, dy ? z : 3 * u); } }
    const near = (x, y, w = 1, h = 1) => x + w > x0 - 2 && y + h > y0 - 2 && x < x1 + 2 && y < y1 + 2, all = k => PROPS[k].filter(([x, y]) => near(x, y));
    // пруд и фонтан
    for (const [i, j] of all("a")) { const a = X(i), b = Y(j), wet = (x, y) => cell[y][x] === "a"; px("#2f5a68", a, b, C, C); for (let k = 0; k < 3; k++) px("#4f8594", a + hash(i, j, k) * C * .6, b + hash(j, i, k) * (C - u), C * .3, u); const e = u * 3; if (!wet(i, j - 1)) px("#8b7a58", a, b, C, e); if (!wet(i, j + 1)) px("#6d5f43", a, b + C - e, C, e); if (!wet(i - 1, j)) px("#8b7a58", a, b, e, C); if (!wet(i + 1, j)) px("#6d5f43", a + C - e, b, e, C); }
    if (near(24, 24, 2, 2)) { const a = X(24), b = Y(24), D = C * 2, disk = (c, r) => { for (let q = -r; q < r; q += u) { const w = Math.sqrt(Math.max(0, r * r - q * q)); px(c, a + C - w, b + C + q, w * 2, u); } }; px("rgba(0,0,0,.25)", a + u * 2, b + D * .85, D * .9, D * .16); disk("#17100b", C * .97); disk("#a39b8d", C * .91); disk("#c4bcac", C * .82); disk("#2f6478", C * .7); disk("#4f93a8", C * .5); disk("#8a8274", C * .28); disk("#d8d0c0", C * .2); disk("#dff4ff", C * .1); for (let k = 0; k < 8; k++) px("#cfeaf4", a + C + Math.cos(k * .785) * C * .42, b + C + Math.sin(k * .785) * C * .42, u * 2, u * 2); }
    const drop = (x, y, w, h) => px("rgba(8,6,4,.38)", X(x) + C * .16, Y(y) + C * .2, w * C, h * C);
    for (const b of builds) if (near(...b.r) && b.id !== "arena") drop(...b.r); for (const b of builds) if (near(...b.r)) { if (b.id === "arena") ring(b); else { roof(b, X, Y); if (b.id) badge(b); } }
    // Арена: круглая стена, ряды скамей и песок посередине.
    function ring(b) { const [x, y, w, , , col] = b.r, r = w * C / 2, cx = X(x) + r, cy = Y(y) + r, z = Math.max(1, u), disk = (f, R, o = 0) => { for (let d = -R; d < R; d += z) { const m = Math.sqrt(Math.max(0, R * R - d * d)); px(f, cx - m + o, cy + d + o, m * 2, z); } }; disk("rgba(8,6,4,.38)", r, C * .18); step(b, X, Y); disk("#17100b", r); disk("#9a9082", r - 1); disk("#6c655b", r * .92); disk("#17100b", r * .87); for (let k = 0; k < 4; k++) { disk(shade(col, .62 + k * .16), r * (.85 - k * .09)); disk(shade(col, .4), r * (.785 - k * .09)); } disk("#17100b", r * .49); disk("#b39a68", r * .47); disk("#c2aa77", r * .36);
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + .26, p = cx + Math.cos(a) * r * .94, q = cy + Math.sin(a) * r * .94, m = C * .13; px("#17100b", p - m, q - m, m * 2, m * 2); px(k % 2 ? "#a8432f" : "#d6a64c", p - m + 1, q - m + 1, m * 2 - 2, m * 2 - 2); } badge(b); }
    function badge(b) { const [x, y, w, h] = b.r, k = Math.max(1, Math.round(C * 1.35 / 12)), s = 12 * k; if (!fine || plain) return; emblem(g, b.id, Math.round(X(x) + w * C / 2 - s / 2), Math.round(Y(y) + h * C / 2 - s * .72), k); }
    for (const [i, j] of all("n")) { const a = X(i), b = Y(j), l = i === 28; px("rgba(8,6,4,.35)", a + C * .1, b + C * .5, C, C * .4); px("#17100b", a + (l ? C * .06 : 0), b + C * .04, C * .94, C * .7); px("#6d4a2a", a + (l ? C * .06 + 1 : 0), b + C * .04 + 1, C * .94 - 1, C * .7 - 2); px("#a5895a", a + (l ? C * .16 : 0), b + C * .14, C * .84, C * .48); for (let k = 0; k < 3; k++) px("#8d7348", a + C * (.2 + k * .26), b + C * .14, u, C * .48); px("#3a2618", a + C * (l ? .16 : .72), b + C * .74, C * .12, C * .2); }
    for (const k of ["b", "c", "h"]) for (const [i, j] of all(k)) { const kind = { b: "barrel", c: "crate" }[k]; if (k === "h") { hay(X(i), Y(j)); continue; } const s = Figure.prop(kind, C); g.drawImage(s, Math.round(X(i) + C / 2 - s.width / 2), Math.round(Y(j) + C / 2 - s.height / 2)); }
    for (const [i, j] of all("m")) { const col = (i < 25) === (j < 25) ? "#a8432f" : "#3f6d86"; px("rgba(8,6,4,.35)", X(i) + C * .1, Y(j) + C * .2, C, C); px("#17100b", X(i), Y(j) + C * .05, C, C * .9); for (let k = 0; k < 4; k++) px(k % 2 ? "#e6dac0" : col, X(i) + k * C / 4 + (k ? 0 : 1), Y(j) + C * .05 + 1, C / 4, C * .9 - 2); px("rgba(0,0,0,.25)", X(i), Y(j) + C * .5, C, C * .42); }
    for (const [i, j] of all("l")) { const cx = X(i) + C / 2, cy = Y(j) + C / 2; for (const [r, al] of [[1.5, .06], [1, .09], [.6, .13]]) { const R = C * r, z = Math.max(1, u * 2); for (let d = -R; d < R; d += z) { const m = Math.sqrt(R * R - d * d); px(`rgba(255,190,90,${al})`, cx - m, cy + d, m * 2, z); } } const q = (c, r) => px(c, cx - C * r, cy - C * r, C * r * 2, C * r * 2); q("#17100b", .24); q("#4b4643", .2); q("#ffb347", .14); q("#fff0b0", .07); }
    // деревья — поверх всего: кроны чуть больше клетки
    for (let j = Math.max(0, y0 - 1); j < Math.min(N, y1 + 1); j++) for (let i = Math.max(0, x0 - 1); i < Math.min(N, x1 + 1); i++) if (cell[j][i] === "T") tree(i, j, X(i), Y(j));
  }
  // Цвет клетки одной точкой — для карты издалека.
  const TINT = { s: "#6a5f4f", q: "#8a7d66", d: "#75603f", g: "#4d5a33", T: "#33431f", W: "#57514a", G: "#7d5732", y: "#8f7a52", u: "#c9574a", F: "#4f93a8", a: "#2f5a68", l: "#d6a64c", m: "#a8432f", n: "#a5895a", b: "#7a4f2a", c: "#8a6238", h: "#dcb95f" };
  const tint = (x, y) => { const c = cell[y - O][x - O], b = c === "B" && builds.find(({ r: [i, j, w, h] }) => x - O >= i && y - O >= j && x - O < i + w && y - O < j + h); return b ? b.r[5] : TINT[c]; };

  /* ===== наружу: всё ниже — в общих клетках мира ===== */
  const out = s => ({ ...s, x: s.x + O, y: s.y + O, r: [s.r[0] + O, s.r[1] + O, ...s.r.slice(2)] }), SITE = sites.map(out), SPOT = spots.map(out), HATCH = HATCHES.map(([x, y]) => [x + O, y + O]), yardRect = SPOT.find(s => s.id === "yard").r.slice(0, 4);
  const inside = p => p.x >= O && p.y >= O && p.x < O + N && p.y < O + N, yardAt = p => yard({ x: p.x - O, y: p.y - O });
  // Что рядом с героем: у здания — вход и клетка вокруг него, у остального — клетка рядом. Первым — то, с чем можно взаимодействовать.
  const gap = (p, [x, y, w, h]) => Math.max(x - p.x, p.x - x - w + 1, y - p.y, p.y - y - h + 1, 0), hatch = { id: "hatch", name: "Канализационный люк" };
  const near = p => { const l = [...SITE, ...SPOT].filter(s => (s.id === "yard" ? yardAt(p) : s.spot ? gap(p, s.r) < (GATES.includes(s.id) ? 3 : 2) : Math.max(Math.abs(s.x - p.x), Math.abs(s.y - p.y)) < 2)); return l.find(s => TALKS.includes(s.id)) || l[0] || (HATCH.some(([x, y]) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) < 2) ? hatch : null); };
  const GATES = ["north", "south", "west", "east"], TALKS = ["smith", "board"], dummies = DUMMIES.map(([x, y], i) => ({ id: "m" + i, kind: "target", name: "Манекен", x: x + O, y: y + O, hp: 1 }));                 // TALKS — с кем можно взаимодействовать; манекены вечные
  // paint — единственное, что принимает клетки города: его зовёт Land.paint
  window.Town = { N, O, STEPS, TALKS, sites: SITE, spots: SPOT, dummies, yard: yardAt, yardRect, hatches: HATCH, inside, solid: (x, y) => solid(x - O, y - O), paint, brush, door, flue, hash, tint, emblem, near, gap, inked: id => !!ART[id] };
})();
