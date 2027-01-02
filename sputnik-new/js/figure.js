/* Сборка фигурки из двух независимых частей.
   ТЕЛО   — раса, пол, облик + одна из 5 поз (POSES). Тело ничего не знает об оружии, оно только отдаёт точку хвата.
   ОРУЖИЕ — отдельный рисунок (GEAR), который вкладывается в точку хвата. Сменить оружие = сменить слой и, если нужно, позу.
   Новое оружие: строка в GEAR с позой и рисунком. Новых рисунков тела для этого не нужно.
   Готовый кадр переводится в пиксели и кэшируется: Figure.sprite(hero, dir, state, cell). */
(function () {
  const { O, sin, cos, mix, tone, E, L, LO, G, two, rag, line, limb, P, W, it, LOOK } = Art, TAU = Math.PI * 2, RAD = Math.PI / 180;

  /* ===== 5 поз тела =====
     d: lx — вынос кисти вбок, y0 — вынос кисти вперёд, wd — полуширина плеч. st — фаза шага (−1..1), b — дыхание (−1..1).
     rh, lh — кисти; re, le — локти; grip — куда и под каким углом вкладывается оружие. */
  const POSES = {
    one: { name: "Одной рукой", at: ({ lx, y0, wd }, st, b) => {
      const rh = [lx + 1, y0 + st * 5 - b * .5];
      return { rh, re: [wd + 8, -3 + st * 3], lh: [-lx, y0 - st * 6 + b * .5], le: [-(wd + 8), -3 - st * 3], grip: [rh[0], rh[1], 16 + b * 2 + st * 6] };
    } },
    two: { name: "Двумя руками", at: ({ y0, wd }, st, b) => {
      const a = 34 + b * 1.6 + st * 4, rh = [9, y0 + 1 + st * 2];
      return { rh, lh: [Math.min(-3, rh[0] - sin(a * RAD) * 11), rh[1] + cos(a * RAD) * 6], re: [wd + 6, -3], le: [-(wd + 3), -8], grip: [rh[0], rh[1], a] };
    } },
    pole: { name: "Древковое", at: ({ y0, wd }, st) => {
      const a = -9 + st * 2, rh = [wd - 4, y0 + 7 + st];
      return { rh, lh: [rh[0] + sin(a * RAD) * 13 - 3, rh[1] - 12], re: [wd + 8, 1], le: [-(wd + 2), -10], grip: [rh[0], rh[1], a] };
    } },
    bow: { name: "Стрелок", at: ({ wd }, st) => {
      const y = -28 + st * 2;
      return { lh: [-5, y + 2], rh: [2.4, y + 8], re: [wd + 4, -6], le: [-wd, -12], grip: [0, y, 0] };
    } },
    guard: { name: "Стойка", at: ({ y0, wd }, st, b) => {
      const y = y0 - 5 + b * .6;
      return { rh: [9 + st, y + st * 2], lh: [-9 + st, y - st * 2], re: [wd + 7, y0 + 5], le: [-(wd + 7), y0 + 5], grip: [st * .8, y - 3, 0] };
    } },
  };

  // Шестая, мирная поза: руки пусты, опущены по бокам. Только для города, оружия в ней не бывает.
  const FREE = { at: ({ wd }, st, b) => ({ rh: [wd + 3, -3 + st * 9 - b * .5], re: [wd + 5, 3], lh: [-(wd + 3), -3 - st * 9 + b * .5], le: [-(wd + 5), 3], grip: [0, 0, 0] }) };

  /* ===== готовность и удар =====
     Кадр: r — правая кисть, ang — угол оружия, l — левая кисть (или k — левая держит то же древко на расстоянии k от правой),
     tw — разворот корпуса, dy — шаг телом вперёд, g — точка хвата, если оружие не в правой кисти, sy — где тетива.
     Удар: готовность → замах → попадание (IMPACT) → проводка → готовность. wd — полуширина плеч. */
  const IMPACT = .46;
  const ACTS = {
    swing: { ready: w => ({ r: [w + 4, -13], ang: 42, l: [-11, -25], tw: 10 }), wind: w => ({ r: [w + 11, 1], ang: 104, l: [-9, -27], tw: 30 }), hit: () => ({ r: [7, -32], ang: 4, l: [-15, -14], tw: -10, dy: -9 }), end: () => ({ r: [-9, -27], ang: -62, l: [-20, -6], tw: -30, dy: -7 }) },
    thrust: { ready: w => ({ r: [w, -9], ang: -6, l: [-12, -23], tw: 14 }), wind: w => ({ r: [w + 3, 5], ang: -2, l: [-10, -27], tw: 30 }), hit: () => ({ r: [6, -38], ang: -2, l: [-19, -3], tw: -20, dy: -14 }), end: () => ({ r: [7, -32], ang: -2, l: [-19, -5], tw: -14, dy: -9 }) },
    cast: { ready: () => ({ r: [13, -26], ang: -8, l: [-13, -21], tw: 4 }), wind: w => ({ r: [w + 5, -12], ang: 48, l: [-9, -29], tw: 18 }), hit: () => ({ r: [5, -36], ang: 0, l: [-18, -10], tw: -10, dy: -6 }), end: () => ({ r: [6, -33], ang: 0, l: [-17, -12], tw: -6, dy: -3 }) },
    big: { ready: w => ({ r: [w - 3, -17], ang: 58, k: -12, tw: 12 }), wind: w => ({ r: [w + 5, -5], ang: 112, k: -12, tw: 38 }), hit: () => ({ r: [3, -33], ang: 2, k: -12, tw: -8, dy: -10 }), end: () => ({ r: [-14, -25], ang: -76, k: -12, tw: -38, dy: -8 }) },
    lunge: { ready: w => ({ r: [w - 5, -4], ang: -11, k: 16, tw: 12 }), wind: w => ({ r: [w - 2, 8], ang: -11, k: 17, tw: 24 }), hit: () => ({ r: [6, -21], ang: -4, k: 13, tw: -14, dy: -15 }), end: () => ({ r: [8, -16], ang: -5, k: 14, tw: -8, dy: -9 }) },
    spell: { ready: () => ({ r: [12, -17], ang: -6, k: 15, tw: 6 }), wind: w => ({ r: [w, -6], ang: 26, k: 15, tw: 22 }), hit: () => ({ r: [4, -27], ang: 0, k: 14, tw: -8, dy: -7 }), end: () => ({ r: [5, -24], ang: 0, k: 14, tw: -4, dy: -4 }) },
    shoot: { ready: () => ({ g: [0, -33], l: [-5, -31], r: [2.4, -19], sy: 13, tw: 6 }), wind: () => ({ g: [0, -34], l: [-5, -32], r: [2.4, -9], sy: 24, tw: 12 }), hit: () => ({ g: [0, -34], l: [-5, -32], r: [9, -6], sy: 5, tw: 12 }), end: () => ({ g: [0, -34], l: [-5, -32], r: [15, -8], sy: 5, tw: 10 }) },
    punch: { ready: () => ({ r: [11, -23], l: [-9, -29], tw: 10 }), wind: w => ({ r: [w + 2, -8], l: [-8, -28], tw: 28 }), hit: () => ({ r: [3, -45], l: [-13, -19], tw: -26, dy: -13 }), end: () => ({ r: [5, -36], l: [-12, -22], tw: -14, dy: -7 }) },
    toss: { ready: w => ({ r: [w + 3, -7], ang: -4, l: [-10, -27], tw: 16 }), wind: w => ({ r: [w + 7, 9], ang: -3, l: [-7, -33], tw: 36 }), hit: () => ({ r: [5, -40], ang: -2, l: [-18, -4], tw: -20, dy: -13 }), end: () => ({ r: [-2, -36], ang: -20, l: [-19, -2], tw: -28, dy: -9 }) },
    bash: { ready: () => ({ g: [0, -27], r: [9, -24], l: [-9, -24], tw: 0 }), wind: () => ({ g: [0, -19], r: [9, -15], l: [-9, -15], tw: 0, dy: 7 }), hit: () => ({ g: [0, -36], r: [9, -33], l: [-9, -33], tw: 0, dy: -17 }), end: () => ({ g: [0, -32], r: [9, -29], l: [-9, -29], tw: 0, dy: -9 }) },
  };
  // Кадр → точки рук: локти подбираются сами.
  function solve(f, wd) {
    const a = (f.ang || 0) * RAD, lh = f.k ? [f.r[0] + sin(a) * f.k - 2, f.r[1] - cos(a) * f.k] : f.l, s = wd * .86, el = (h, m) => [(m * s + h[0]) / 2 + m * 8, (2 + h[1]) / 2 + 3], g = f.g || f.r;
    return { rh: f.r, lh, re: el(f.r, 1), le: el(lh, -1), grip: [g[0], g[1], f.ang || 0], tw: f.tw || 0, dy: f.dy || 0, sy: f.sy == null ? 7 : f.sy };
  }
  const lerp = (a, b, k) => { const o = {}; for (const n in b) o[n] = Array.isArray(b[n]) ? b[n].map((v, i) => mix(a[n][i], v, k)) : mix(a[n] || 0, b[n], k); return o; };
  const soft = k => k * k * (3 - 2 * k), STEPS = [[0, "ready"], [.32, "wind"], [IMPACT, "hit"], [.62, "end"], [.74, "end"], [1, "ready"]];
  function strike(act, wd, a) {
    let i = 1; while (i < STEPS.length - 1 && a > STEPS[i][0]) i++; const [t0, n0] = STEPS[i - 1], [t1, n1] = STEPS[i], k = Math.min(1, (a - t0) / (t1 - t0));
    return lerp(solve(act[n0](wd), wd), solve(act[n1](wd), wd), n1 === "hit" ? k * k : soft(k));
  }

  /* ===== оружие =====
     pose — какая из 5 поз держит этот вид; draw(s) — рисунок с рукоятью в нуле, остриём вверх.
     act — каким движением бьёт (ACTS); len — где у него остриё (для следа удара); shot — чем стреляет.
     hands — оружие надето на кисти; back — что висит за спиной; over — рисуется поверх кистей. */
  const bow = (s, big) => Art.bowD({ ...s, a: 0, by: 0, sy: s.sy, dr: Math.max(.12, (s.sy - 5) / 19), g: s.loose ? 1 : 0 }, ["#7a4a28", 0, big], [-5, 2], [2.4, s.sy + 1]);
  const IRON = "#a2a9ae", DULL = "#8d9298";
  const GEAR = {
    sword: { pose: "one", act: "swing", len: 37, draw: () => W.sword.d(IRON, 37) },
    axe: { pose: "one", act: "swing", len: 32, draw: () => W.axe.d(IRON, 30) },
    mace: { pose: "one", act: "swing", len: 30, draw: () => W.mace.d(DULL, 28) },
    warhammer: { pose: "one", act: "swing", len: 32, draw: () => W.hammer.d(DULL, 30) },
    morningstar: { pose: "one", act: "swing", len: 32, draw: () => W.ballclub.d("#8a8f94", 28) },
    flail: { pose: "one", act: "swing", len: 28, draw: s => W.flail.d(DULL, 18, s) },
    dagger: { pose: "one", act: "thrust", draw: () => W.dagger.d(IRON, 20) },
    rapier: { pose: "one", act: "thrust", draw: () => W.rapier.d(IRON, 42) },
    wand: { pose: "one", act: "cast", shot: "bolt", col: "#c79bff", draw: s => W.wand.d("#6b4a30", 19, 0, "#c79bff", s) },
    greatsword: { pose: "two", act: "big", len: 50, draw: () => W.great.d(IRON, 50) },
    greataxe: { pose: "two", act: "big", len: 42, draw: () => W.gaxe.d(IRON, 40) },
    spear: { pose: "pole", act: "lunge", draw: () => W.spear.d(IRON, 40) },
    pike: { pose: "pole", act: "lunge", draw: () => W.spear.d(IRON, 50, "#5a3a24") },
    staff: { pose: "pole", act: "spell", shot: "bolt", col: "#8fd0ff", draw: s => W.staff.d("#5b4028", 36, "crystal", "#8fd0ff", s) },
    shortbow: { pose: "bow", back: Art.quiver(), act: "shoot", shot: "arrow", draw: s => bow(s, 0) },
    longbow: { pose: "bow", back: Art.quiver(), act: "shoot", shot: "arrow", draw: s => bow(s, 1) },
    gloves: { pose: "guard", act: "punch", hands: "#7a5436", draw: () => {} },
    none: { free: 1, act: "punch", draw: () => {} },
    // оружие гоблинов: в рюкзаке героя такого не бывает
    "gob-knife": { pose: "one", act: "swing", len: 27, draw: () => { LO(`M0 5L0 -3`, "#4a2c1a", 2.6); P("M-2.6 -4L-3.4 -20L-1 -18L0 -27L3 -21L2.4 -15L3.6 -12L2.6 -4Z", Art.RUST, O, 1.3); L("M.6 -7L.8 -21", tone(Art.RUST, .5), 1, .7); } },
    "gob-spear": { pose: "pole", act: "lunge", draw: () => W.spear.d(Art.RUST, 38, "#5f4a30", "#7a2c22") },
    "gob-bow": { pose: "bow", back: Art.quiver("#5a4a30", "#7d8131"), act: "shoot", shot: "arrow", draw: s => bow(s, 0) },
    "tower-shield": { pose: "guard", act: "bash", over: 1, draw: () => G(0, -4, 0, () => Art.shieldF(["tower", "#6d4a2e", "#a8a49c"]), 1.3, 1.25) },
  };

  // Облик: общие черты расы + вариант по полу и номеру портрета.
  function lookOf(h) {
    const R = LOOK[h.race] || LOOK.human, list = h.gender === "f" ? R.f : R.v, V = list[(h.look || 1) - 1] || list[0], o = { ...R, ...V };
    const cloth = V.cloth || R.cloth; o.bt = R.bare ? "bare" : "rag"; o.bd = R.bare ? o.sk : cloth; if (R.bare) o.lo = "#5a4028";
    o.eye = V.eye === "" ? "" : V.eye || R.eye || "#2a1a10"; o.sl = tone(cloth, -.12); return o;
  }

  // Рисует фигурку на текущем холсте Art. s: { p — фаза шага 0..1, w — идёт ли 0/1, t — время }.
  function draw(h, s) {
    const act = ACTS[s.toss ? "toss" : (GEAR[h.weapon] || GEAR.gloves).act];
    const o = lookOf(h), g = GEAR[h.weapon] || GEAR.gloves, wd = o.wd || 18, dp = o.dp || 11, aw = o.aw || 5.2, st = sin(s.p * TAU) * s.w, b = s.b, sh2 = wd * .86;
    const calm = { tw: 0, dy: 0, sy: 7, ...(g.free ? FREE : POSES[g.pose]).at({ lx: wd - 1.4, y0: -15, wd }, st, b) }, skin = o.sk, glove = g.hands || skin, r = s.r || 0;
    // Обычная поза плавно переходит в готовность (r), удар (a) начинается и кончается в готовности.
    let q = s.a ? strike(act, wd, s.a) : r ? lerp(calm, solve(act.ready(wd), wd), r) : calm; if (r && !s.a) q.lh = [q.lh[0], q.lh[1] + b * .7];
    if (s.run) q = { ...q, dy: q.dy - 5 - Math.abs(st) * 2, tw: q.tw + sin(s.p * TAU * 2 + 1) * 5 };                                     // бег: корпус подан вперёд и трясётся
    s.sy = q.sy; s.loose = s.a > IMPACT - .02 && s.a < .9;
    G(0, 0, 0, () => {
      two(m => { const u = m * wd * (.45 + r * .12), v = 3 + m * (st * 21 - r * 9) + q.dy * (m < 0 ? .9 : 0), c = o.ft || "#3a2618"; if (v > q.dy + 14) { line([[u * .9, q.dy + 4], [u, v]], O, 9); line([[u * .9, q.dy + 4], [u, v]], tone(c, -.3), 6); } E(u, v, 5, 7.8, c, O, 1.5); });                 // ноги: шаг вперёд и назад; отставшая видна до колена
      if (g.len && s.a && !s.toss) trail(act, g.len, wd, s.a);
      G(0, q.dy, 0, () => {
      if (o.cape) cape(o.cape, wd * .92, st, s);
      if (o.wing) Art.wings(s, o.wing);
      G(0, 0, st * 4 + q.tw, () => {
        if (g.back) g.back(s);
        arm([-sh2, 2], q.le, q.lh); arm([sh2, 2], q.re, q.rh);
        const weapon = () => G(q.grip[0], q.grip[1], q.grip[2], () => { if (!(s.toss && s.a > IMPACT)) g.draw(s); });                                 // ← слой оружия
        if (!g.over) weapon();
        for (const p of [q.lh, q.rh]) E(p[0], p[1], aw * (g.hands ? 1.05 : .8), aw * (g.hands ? 1.05 : .8), glove, O, 1.4);
        if (g.over) weapon();
        G(0, 0, 0, () => Art.torso(s, o, o.bt, o.bd, wd, dp, 3, skin), 1 + b * .018, 1 + b * .03);
        if (o.pad) two(m => P(rag(m * wd * .82, 2, 10.6, 9.6, 13, .28, 7 + m), it(o.pad)[0]));
      });
      G(0, -5, -st * 4, () => Art.head(s, o));
      });
    }, o.z || 1);
    function arm(a, e, k) {
      limb([a, e, k], aw, skin);
      const u = v => [mix(e[0], k[0], v), mix(e[1], k[1], v)]; line([u(.2), u(.8)], O, aw + 3); line([u(.2), u(.8)], o.sl, aw + .6);
    }
  }
  // Светлый след за остриём, пока оружие летит от замаха к проводке.
  function trail(act, len, wd, a) {
    if (a < .36 || a > .66) return; const tip = v => { const q = strike(act, wd, v), g = q.grip, w = q.tw * RAD, x = g[0] + sin(g[2] * RAD) * len, y = g[1] - cos(g[2] * RAD) * len; return [x * cos(w) - y * sin(w), x * sin(w) + y * cos(w) + q.dy]; };
    for (let i = 7; i > 0; i--) { const v = a - i * .017; if (v < .33 || v > .61) continue; line([tip(v), tip(Math.min(.62, v + .018))], i > 4 ? "#b9c6cc" : "#fff6dc", 9 - i); }
  }
  function cape(col, w, st, s) {
    const c = Art.cx(), x = sin(s.t * 1.5) * 1.6 - st * 4, l = 29 + Math.abs(st) * 4;
    c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(-w - 4, l * .6, -w * .8 + x, l * .9);
    for (let i = 1; i <= 6; i++) c.lineTo(mix(-w * .8, w * .8, i / 6) + x, l * (i % 2 ? 1.04 : .88));
    c.quadraticCurveTo(w + 4, l * .6, w, 0); c.closePath(); c.fillStyle = Art.grad(col, w, l); c.fill(); c.strokeStyle = O; c.lineWidth = 1.5; c.stroke();
    two(m => line([[m * w * .4, 6], [m * w * .45 + x, l * .8]], tone(col, -.5), 1.4, .6));
  }

  /* ===== перевод в пиксели ===== */
  const WALK = 8, IDLE = 4, HITS = 18, SPAN = 2.9, SIZE = 1.45;                              // кадров шага и дыхания; холст в клетках; масштаб тела
  const cache = new Map();
  // Мягкие края становятся ровными пикселями, цвета — ступенями, вокруг силуэта — тёмный контур.
  function pixelate(x, n, m = n) {
    const im = x.getImageData(0, 0, n, m), d = im.data, solid = new Uint8Array(n * m);
    for (let i = 0; i < n * m; i++) { const k = i * 4; if (d[k + 3] > 120) { solid[i] = 1; for (let j = 0; j < 3; j++) d[k + j] = Math.min(255, Math.round((d[k + j] * 1.1 + 4) / 20) * 20); d[k + 3] = 255; } else d[k + 3] = 0; }
    for (let y = 0; y < m; y++) for (let q = 0; q < n; q++) { const i = y * n + q; if (solid[i]) continue;
      if ((q && solid[i - 1]) || (q < n - 1 && solid[i + 1]) || (y && solid[i - n]) || (y < m - 1 && solid[i + n])) { const k = i * 4; d[k] = 16; d[k + 1] = 10; d[k + 2] = 8; d[k + 3] = 255; } }
    x.putImageData(im, 0, 0);
  }
  /* dir — шаги по 45° по часовой, 0 — вверх (в бою бывают половинки). state: { walk: 0..1 } — фаза шага или { idle: секунды } — дыхание;
     ready: 0..1 — насколько встал в готовность, hit: 0..1 — фаза удара.
     cell — размер клетки в пикселях рисунка. Возвращает квадратный холст, центр фигурки — в его середине. */
  function sprite(h, dir, state, cell) {
    const r = Math.round((state.ready || 0) * 4) / 4, hit = state.hit != null ? Math.max(1, Math.round(state.hit * HITS)) : 0, walking = state.walk != null, f = hit ? 0 : walking ? Math.floor(state.walk * WALK) % WALK : Math.floor((state.idle || 0) * 2.5) % IDLE;
    const key = [h.race, h.gender, h.look, h.weapon, dir, state.toss ? "t" : "", walking ? (state.run ? "r" : "w") : "i", f, r, hit, cell].join(); let cv = cache.get(key); if (cv) return cv;
    const n = Math.round(cell * SPAN / 2) * 2, k = cell * SIZE / 100, x = (cv = Object.assign(document.createElement("canvas"), { width: n, height: n })).getContext("2d", { willReadFrequently: true });
    x.setTransform(k, 0, 0, k, n / 2, n / 2); x.rotate(dir * 45 * RAD); Art.use(x);
    const t = f / IDLE * TAU / 2.2; draw(h, { p: walking ? f / WALK : 0, w: walking ? (state.run ? 1.4 : 1) : 0, run: walking && state.run, toss: state.toss, t: walking ? 0 : t, b: walking ? 0 : sin(t * 2.2), k: 0, kk: 0, a: hit / HITS, r: hit ? 1 : r, g: 0, h: 0 });
    x.setTransform(1, 0, 0, 1, 0, 0); pixelate(x, n); if (cache.size > 700) cache.clear(); cache.set(key, cv); return cv;
  }
  const poseOf = w => (GEAR[w] ? GEAR[w].pose : "guard");
  // Предмет карты в тех же пикселях; big — размер в клетках, если он занимает не одну.
  function prop(kind, cell) {
    const key = "prop" + kind + cell; let cv = cache.get(key); if (cv) return cv; const { draw, big } = Props.ART[kind], [n, m] = (big || [1, 1]).map(v => Math.round(cell * (v + .3) / 2) * 2), k = cell * (big ? 1 : 1.12) / 100, x = (cv = Object.assign(document.createElement("canvas"), { width: n, height: m })).getContext("2d", { willReadFrequently: true });
    x.setTransform(k, 0, 0, k, n / 2, m / 2); Art.use(x); draw(); x.setTransform(1, 0, 0, 1, 0, 0); pixelate(x, n, m); cache.set(key, cv); return cv;
  }
  window.Figure = { POSES, GEAR, IMPACT, sprite, prop, poseOf, pixelate, aimOf: (dx, dy) => (Math.round(Math.atan2(dx, -dy) / (Math.PI / 8)) + 16) % 16 / 2, dirOf: (dx, dy) => (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8 };
})();
