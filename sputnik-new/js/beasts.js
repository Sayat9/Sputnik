/* Звери, птицы, змея и рой: рисунки и движения монстров, вид сверху, морда вверх (−y), клетка — поле 100×100 с центром в нуле.
   quad (зверь), bird (птица) и worm (змея) перенесены из Sputnik (battle-top.js), рой ос нарисован здесь. Гоблины собираются как герои — в figure.js.
   Состояние s: p — фаза шага или взмаха 0..1, w — сила шага, t — время, b — дыхание −1..1, k — ход удара (замах −0,35 → бросок 1 → возврат), kk — то же без замаха.
   Новый зверь = строка в KIND. Готовый кадр в пикселях — Beasts.sprite(вид, направление, состояние, клетка), как у Figure.sprite. */
(function () {
  const { O, sin, cos, abs, mix, ease, r1, tone, E, P, L, LO, G, A, two, rag, line, cord, claws, grad, wings, it, HD } = Art, TAU = Math.PI * 2;
  const strike = a => (!a ? 0 : a < .35 ? -.35 * ease(a / .35) : a < .5 ? mix(-.35, 1, ease((a - .35) / .15)) : a < .62 ? 1 : 1 - ease((a - .62) / .38));

  /* ===== зверь на четырёх лапах ===== */
  const TAIL = {
    bush: (s, y, col, l = 24, tip) => { const c = Art.cx(), x = 7 * sin(s.p * TAU) * s.w + s.b * 3; c.beginPath(); c.moveTo(-3, y); c.quadraticCurveTo(-9 + x * .4, y + l * .45, x, y + l); c.quadraticCurveTo(9 + x * .5, y + l * .5, 3, y); c.closePath(); c.fillStyle = grad(col, 9, 60); c.fill(); c.strokeStyle = O; c.lineWidth = 1.5; c.stroke(); line([[0, y + 4], [x * .9, y + l - 4]], tone(col, .35), 1.6, .5); if (tip) P(`M${r1(x * .8 - 4)} ${r1(y + l * .72)}L${r1(x)} ${r1(y + l)}L${r1(x * .8 + 4)} ${r1(y + l * .72)}L${r1(x * .8)} ${r1(y + l * .62)}Z`, tip, 0); },
    thin: (s, y, col, l = 28, w = 2.6) => { const x = sin(s.p * TAU) * 5 * s.w + s.b * 4; cord([[0, y], [x * .4, y + l * .35], [-x * .6 + 3, y + l * .7], [x + 4, y + l]], col, w); },
    tuft: (s, y, col, l = 26, w = 2.8) => { const x = sin(s.p * TAU) * 5 * s.w + s.b * 4; cord([[0, y], [x * .4, y + l * .4], [x, y + l]], col, w); G(x, y + l + 2, 0, () => P(rag(0, 0, 4, 5.6, 7, .3, 3), tone(col, -.4), O, 1.2)); },
  };
  function quad(s, o) {
    const st = sin(s.p * TAU) * s.w, k = s.k, kk = s.kk, b = s.b, L0 = o.len || 18, wd = o.wd || 14, f = o.fur, d = o.dk, j = o.j == null ? .15 : o.j, lg = o.lg || f, y = -k * 11, pw = o.pw || 4.4;
    const paw = (x, yy, fr) => { E(x, yy, pw, pw * 1.5, lg, O, 1.5); if (o.hoof) P(`M${r1(x - pw)} ${r1(yy - 2)}Q${r1(x)} ${r1(yy - pw * 2.4)} ${r1(x + pw)} ${r1(yy - 2)}Z`, o.hoof, O, 1.2); else claws(x, yy - pw * .8, -Math.PI / 2, 3, fr ? 5.6 : 4.6, "#d8ccb2", 1.3); };
    const [tn, tc, tl, tt] = it(o.tail || ["bush", d]); TAIL[tn](s, L0 + 7, tc || d, tl, tt);
    // на бегу лапы идут парами: задние отталкиваются, передние выбрасываются
    const hind = m => (s.run ? st * 9 : -m * st * 8), fore = m => (s.run ? -st * 11 : m * st * 9);
    two(m => paw(m * wd, L0 + 4 + hind(m))); two(m => paw(m * (wd + 1.5), -12 + fore(m) + y - kk * 8, 1));
    G(0, y * .5, s.run ? 0 : st * 3, () => {
      P(rag(0, L0 - 5, wd - 1, L0 * .92, 15, j, 19), f); P(rag(0, 0, wd + 2, wd * .96, 13, j, 9), f); P(rag(0, 1, wd - .5, wd * .8, 13, j * .7, 9), f, 0);
      if (!o.nm) P(rag(0, L0 * .34, wd * .4, L0 * 1.18, 17, .42, 4), d, 0); L(`M-9 -4l-3 6M9 -2l3 6M-10 10l-2 6M10 12l2 6M-8 ${L0 + 3}l-1 5M8 ${L0 + 3}l1 5`, tone(f, .5), 1.5, .5);
      if (o.on) o.on(s, wd, L0);
    }, 1 + b * .02, s.run ? 1 + st * .05 : 1);
    G(0, -16 + y, -st * (s.run ? 0 : 5), () => { const q = { sk: f, hc: d, ...o.h }; HD.beast(s, q); if (q.face2) q.face2(s); });
  }
  const spine = (col, l = 8, n = 6) => (s, wd, L0) => { for (let i = 0; i < n; i++) { const y = -9 + i * (L0 + 16) / (n - 1); two(m => G(m * 3, y, m * 40, () => P(`M-2 2L0 ${-l}L2 2Z`, col, O, 1))); P(`M-1.8 ${r1(y)}L0 ${r1(y + l)}L1.8 ${r1(y)}Z`, col, O, 1); } };
  const tusks = () => two(m => LO(`M${m * 7} -14Q${m * 14} -15 ${m * 11.5} -23`, "#e8dcb8", 2.6));

  /* ===== птица: всегда в воздухе, машет крыльями ===== */
  function bird(s, o) {
    const col = o.col, d = o.dk, y = -s.k * 12, bw = 8, bl = 14, n = 3, dive = Math.max(0, s.kk);
    G(0, y + sin(s.p * TAU) * 1.2, 0, () => {
      for (let i = -n + 1; i < n; i++) G(0, bl - 4, i * (11 - dive * 5), () => P(`M-3 0L-3.6 ${20 - abs(i) * 2}L0 ${23 - abs(i) * 2}L3.6 ${20 - abs(i) * 2}L3 0Z`, i % 2 ? d : col, O, 1.1));
      wings({ ...s, w: 1, p: s.p / 2, t: 0, gw: dive * .7 }, ["feather", d, o.wl]);
      if (o.feet && dive > .15) two(m => claws(m * 5, -bl, -1.57 + m * .2, 3, 11, "#e2c67a", 2));
      P(rag(0, 0, bw, bl, 17, .16, 9), col); L(`M-3 -6l-1 5M3 -6l1 5M-4 2l-1 5M4 2l1 5M0 -2l0 5`, tone(col, .4), 1.3, .5); if (o.on) o.on(s);
      G(0, -bl - 1, 0, () => HD.bird(s, { sk: col, hc: d, ...o.h }));
    });
  }

  /* ===== змея: цепочка колец от хвоста к голове ===== */
  const curveW = (p, col, g) => { for (let i = 1; i < p.length; i++) line([p[i - 1], p[i]], col, (p[i - 1][2] + p[i][2]) + g * 2); };
  function worm(s, o) {
    const n = 15, w = o.w, ph = s.p * TAU, pts = []; for (let i = 0; i < n; i++) { const u = i / (n - 1); pts.push([sin(u * 5.4 + ph) * o.am * (1 - u * .72) * (.75 + .25 * sin(u * 3)), mix(o.y1, o.y2 - s.k * 17, u), w * (.16 + .9 * sin(.1 + u * 2.3)), u]); }
    curveW(pts, O, 1.8); curveW(pts, o.col, 0);
    pts.forEach((p, i) => { if (i < n - 1) { const q = pts[i + 1], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2; E(x + (i % 2 ? 1 : -1) * p[2] * .34, y, p[2] * .46, p[2] * .34, "!" + o.mark, 0); } });
    const h = pts[n - 1]; G(h[0], h[1] - 2, (h[0] - pts[n - 3][0]) * 2, () => o.hd(s));
  }
  // Голова гадюки: треугольная, высовывает язык; в броске раскрывает пасть.
  const viper = o => s => {
    if (s.kk < .3 && (s.p < .3 || s.w)) { L("M0 -18L0 -25L-2.6 -29M0 -25L2.6 -29", O, 3.4); L("M0 -18L0 -25L-2.6 -29M0 -25L2.6 -29", "#c8402e", 1.8); }
    if (s.kk > .3) { P("M-5 -7L-4.4 -20Q0 -25 4.4 -20L5 -7Z", "#9c3528", O, 1.3); two(m => L(`M${m * 2.8} -20L${m * 2.2} -14`, "#fff6dc", 1.8)); }
    P("M-4 -17Q0 -21 4 -17Q9 -8 9.4 -1Q8 7 0 9Q-8 7 -9.4 -1Q-9 -8 -4 -17Z", o.sk, O, 1.5); P("M0 -12L4 -2L0 6L-4 -2Z", o.hc, 0); two(m => E(m * 5.4, -6.4, 1.9, 1.7, "!#ffd23a", O, .8));
  };

  /* ===== рой ос: каждая летает по своей петле вокруг середины, в броске все сбиваются вперёд ===== */
  const WASP = [[-20, -17, 0, 9], [17, -24, 2.1, 8], [25, 9, 4, 10], [-3, 4, 1, 7], [-24, 20, 5.2, 9], [9, 29, 3.1, 8]];                 // где держится, с какого места петли начинает, её размах
  function wasp(f) {
    two(m => E(m * 6, f ? 2 : -2, 5.6, 2.2, "!#9fb2bc", "#4f5f68", .9, m * (f ? 30 : -24)));
    E(0, 6.5, 4.4, 7.4, "#f0b22a", O, 1.4); L("M-3.6 3.6L3.6 3.6M-4 7.6L4 7.6M-2.6 11.2L2.6 11.2", "#21150a", 2.2); E(0, -2.6, 3.8, 3.8, "#4a3317", O, 1.3); E(0, -7.4, 3, 2.6, "#f0b22a", O, 1.2);
  }
  const swarm = s => WASP.forEach(([X, Y, a, r], i) => {
    const q = a + s.p * TAU * (i % 2 ? 1 : -1), k = s.kk; G(mix(X + cos(q) * r, X * .5, k), mix(Y + sin(q) * r * .7, Y * .55, k) - s.k * 22, mix((cos(q) * (i % 2 ? 1 : -1)) * 46, X * -.5, k), () => wasp((Math.round(s.p * 8) + i) % 2), 1.06);
  });

  const KIND = {
    rat: s => G(0, 0, 0, () => quad(s, { fur: "#6b5c50", dk: "#3f342c", wd: 10, len: 14, h: { hw: 8, hl: 11, sw: 4, ear: "round", ei: "#c98a7a", nose: "#c98a7a", eye: "#ffb04a", wh: 1 }, tail: ["thin", "#b07d70", 34], pw: 3.4 }), .8),
    wolf: s => quad(s, { fur: "#766c62", dk: "#443a32", h: { hc: "#4a4038" } }),
    fox: s => G(0, 0, 0, () => quad(s, { fur: "#b85a28", dk: "#5a2814", wd: 11, len: 15, nm: 1, lg: "#2e1a12", h: { hw: 9.6, hl: 13, sw: 4.6, hc: "#2e1a12", mz: "#d9b48a", eye: "#ffc04a" }, tail: ["bush", "#b85a28", 32, "#efe2cc"] }), .92),
    boar: s => G(0, 0, 0, () => quad(s, { fur: "#5f4a38", dk: "#33261b", wd: 17, len: 18, j: .24, hoof: "#2a2018", on: spine("#3a2b1f", 9, 6), h: { hw: 12, hl: 13, sw: 8, hog: 1, hc: "#3c2e22", eye: "#ff8a3a", face2: tusks }, tail: ["tuft", "#5f4a38", 14] }), 1.06),
    crow: s => G(0, 0, 0, () => bird(s, { col: "#30323c", dk: "#1f2029", wl: 36, h: { bk: 12, eye: "#e8e8ff", beak: "#4a4640" } }), .86),
    falcon: s => bird(s, { col: "#97704a", dk: "#664831", wl: 43, feet: 1, h: { beak: "#d8a83a", bk: 8, eye: "#ffb02a", crest: "#4a2a1c" }, on: () => { for (const [x, y] of [[-4, -4], [4, -1], [-3.4, 4], [3, 8]]) L(`M${x} ${y}l0 3`, "#e6d3b0", 1.6, .8); } }),
    snake: s => worm(s, { col: "#8a8048", mark: "#4f4526", w: 6.4, am: 17, y1: 41, y2: -20, hd: viper({ sk: "#948a50", hc: "#4f4526" }) }),
    wasps: swarm,
  };
  const FLY = { crow: 1, falcon: 1, wasps: 1 };

  /* ===== кадры ===== */
  const WALK = 8, IDLE = 4, HITS = 14, SPAN = 2.3, SIZE = 1.45, cache = new Map();                 // кадров шага (взмаха), дыхания и удара; холст в клетках; масштаб, как у героев
  function sprite(kind, dir, state, cell) {
    const hit = state.hit != null ? Math.max(1, Math.round(state.hit * HITS)) : 0, walk = state.walk != null, live = FLY[kind] || kind === "snake", run = walk && !!state.run && !live;
    const n = walk || live ? WALK : IDLE, f = hit ? 0 : Math.floor((walk ? state.walk : (state.idle || 0) * (FLY[kind] ? 1.4 : live ? .45 : .62)) * n) % n, key = [kind, dir, hit ? "h" + hit : walk ? (run ? "r" : "w") : "i", f, cell].join(); let cv = cache.get(key); if (cv) return cv;
    const z = Math.round(cell * SPAN / 2) * 2, k = cell * SIZE / 100, x = (cv = Object.assign(document.createElement("canvas"), { width: z, height: z })).getContext("2d", { willReadFrequently: true }), a = hit / HITS, K = strike(a);
    x.setTransform(k, 0, 0, k, z / 2, z / 2); x.rotate(dir * Math.PI / 4); Art.use(x); KIND[kind]({ p: walk || live ? f / n : 0, w: walk ? (run ? 1.3 : 1) : 0, run, t: 0, b: walk || hit || live ? 0 : sin(f / n * TAU), a, k: K, kk: Math.max(0, K) });
    x.setTransform(1, 0, 0, 1, 0, 0); Figure.pixelate(x, z); if (cache.size > 600) cache.clear(); cache.set(key, cv); return cv;
  }
  window.Beasts = { KIND, FLY, sprite, strike };
})();
