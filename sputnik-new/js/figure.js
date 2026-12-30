/* Сборка фигурки из двух независимых частей.
   ТЕЛО   — раса, пол, облик + одна из 5 поз (POSES). Тело ничего не знает об оружии, оно только отдаёт точку хвата.
   ОРУЖИЕ — отдельный рисунок (GEAR), который вкладывается в точку хвата. Сменить оружие = сменить слой и, если нужно, позу.
   Новое оружие: строка в GEAR с позой и рисунком. Новых рисунков тела для этого не нужно.
   Готовый кадр переводится в пиксели и кэшируется: Figure.sprite(hero, dir, state, cell). */
(function () {
  const { O, sin, cos, mix, tone, E, L, G, two, rag, line, limb, P, W, it, LOOK } = Art, TAU = Math.PI * 2, RAD = Math.PI / 180;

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

  /* ===== оружие =====
     pose — какая из 5 поз держит этот вид; draw(s) — рисунок с рукоятью в нуле, остриём вверх.
     hands — оружие надето на кисти; back — что висит за спиной; over — рисуется поверх кистей. */
  const IRON = "#a2a9ae", DULL = "#8d9298";
  const GEAR = {
    sword: { pose: "one", draw: () => W.sword.d(IRON, 37) },
    axe: { pose: "one", draw: () => W.axe.d(IRON, 30) },
    mace: { pose: "one", draw: () => W.mace.d(DULL, 28) },
    warhammer: { pose: "one", draw: () => W.hammer.d(DULL, 30) },
    morningstar: { pose: "one", draw: () => W.ballclub.d("#8a8f94", 28) },
    flail: { pose: "one", draw: s => W.flail.d(DULL, 18, s) },
    dagger: { pose: "one", draw: () => W.dagger.d(IRON, 20) },
    rapier: { pose: "one", draw: () => W.rapier.d(IRON, 42) },
    wand: { pose: "one", draw: s => W.wand.d("#6b4a30", 19, 0, "#c79bff", s) },
    greatsword: { pose: "two", draw: () => W.great.d(IRON, 50) },
    greataxe: { pose: "two", draw: () => W.gaxe.d(IRON, 40) },
    spear: { pose: "pole", draw: () => W.spear.d(IRON, 40) },
    pike: { pose: "pole", draw: () => W.spear.d(IRON, 50, "#5a3a24") },
    staff: { pose: "pole", draw: s => W.staff.d("#5b4028", 36, "crystal", "#8fd0ff", s) },
    shortbow: { pose: "bow", back: Art.quiver(), draw: s => Art.bowD({ ...s, by: 0, sy: 7, dr: .12 }, ["#7a4a28", 0, 0], [-5, 2], [2.4, 8]) },
    longbow: { pose: "bow", back: Art.quiver(), draw: s => Art.bowD({ ...s, by: 0, sy: 7, dr: .12 }, ["#7a4a28", 0, 1], [-5, 2], [2.4, 8]) },
    gloves: { pose: "guard", hands: "#7a5436", draw: () => {} },
    "tower-shield": { pose: "guard", over: 1, draw: () => G(0, -4, 0, () => Art.shieldF(["tower", "#6d4a2e", "#a8a49c"]), 1.3, 1.25) },
  };

  // Облик: общие черты расы + вариант по полу и номеру портрета.
  function lookOf(h) {
    const R = LOOK[h.race] || LOOK.human, list = h.gender === "f" ? R.f : R.v, V = list[(h.look || 1) - 1] || list[0], o = { ...R, ...V };
    const cloth = V.cloth || R.cloth; o.bt = R.bare ? "bare" : "rag"; o.bd = R.bare ? o.sk : cloth; if (R.bare) o.lo = "#5a4028";
    o.eye = V.eye === "" ? "" : V.eye || R.eye || "#2a1a10"; o.sl = tone(cloth, -.12); return o;
  }

  // Рисует фигурку на текущем холсте Art. s: { p — фаза шага 0..1, w — идёт ли 0/1, t — время }.
  function draw(h, s) {
    const o = lookOf(h), g = GEAR[h.weapon] || GEAR.gloves, wd = o.wd || 18, dp = o.dp || 11, aw = o.aw || 5.2, st = sin(s.p * TAU) * s.w, b = s.b, sh2 = wd * .86;
    const q = POSES[g.pose].at({ lx: wd - 1.4, y0: -15, wd }, st, b), skin = o.sk, glove = g.hands || skin;
    G(0, 0, 0, () => {
      two(m => E(m * wd * .45, 3 + m * st * 21, 5, 7.8, "#3a2618", O, 1.5));                                   // ноги: шаг вперёд и назад
      if (o.cape) cape(o.cape, wd * .92, st, s);
      if (o.wing) Art.wings(s, o.wing);
      G(0, 0, st * 4, () => {
        if (g.back) g.back(s);
        arm([-sh2, 2], q.le, q.lh); arm([sh2, 2], q.re, q.rh);
        const weapon = () => G(q.grip[0], q.grip[1], q.grip[2], () => g.draw(s));                                 // ← слой оружия
        if (!g.over) weapon();
        for (const p of [q.lh, q.rh]) E(p[0], p[1], aw * (g.hands ? 1.05 : .8), aw * (g.hands ? 1.05 : .8), glove, O, 1.4);
        if (g.over) weapon();
        G(0, 0, 0, () => Art.torso(s, o, o.bt, o.bd, wd, dp, 3, skin), 1 + b * .018, 1 + b * .03);
        if (o.pad) two(m => P(rag(m * wd * .82, 2, 10.6, 9.6, 13, .28, 7 + m), it(o.pad)[0]));
      });
      G(0, -5, -st * 4, () => Art.head(s, o));
    }, o.z || 1);
    function arm(a, e, k) {
      limb([a, e, k], aw, skin);
      const u = v => [mix(e[0], k[0], v), mix(e[1], k[1], v)]; line([u(.2), u(.8)], O, aw + 3); line([u(.2), u(.8)], o.sl, aw + .6);
    }
  }
  function cape(col, w, st, s) {
    const c = Art.cx(), x = sin(s.t * 1.5) * 1.6 - st * 4, l = 29 + Math.abs(st) * 4;
    c.beginPath(); c.moveTo(-w, 0); c.quadraticCurveTo(-w - 4, l * .6, -w * .8 + x, l * .9);
    for (let i = 1; i <= 6; i++) c.lineTo(mix(-w * .8, w * .8, i / 6) + x, l * (i % 2 ? 1.04 : .88));
    c.quadraticCurveTo(w + 4, l * .6, w, 0); c.closePath(); c.fillStyle = Art.grad(col, w, l); c.fill(); c.strokeStyle = O; c.lineWidth = 1.5; c.stroke();
    two(m => line([[m * w * .4, 6], [m * w * .45 + x, l * .8]], tone(col, -.5), 1.4, .6));
  }

  /* ===== перевод в пиксели ===== */
  const WALK = 8, IDLE = 4, SPAN = 2.9, SIZE = 1.45;                              // кадров шага и дыхания; холст в клетках; масштаб тела
  const cache = new Map();
  // Мягкие края становятся ровными пикселями, цвета — ступенями, вокруг силуэта — тёмный контур.
  function pixelate(x, n) {
    const im = x.getImageData(0, 0, n, n), d = im.data, solid = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) { const k = i * 4; if (d[k + 3] > 120) { solid[i] = 1; for (let j = 0; j < 3; j++) d[k + j] = Math.min(255, Math.round((d[k + j] * 1.1 + 4) / 20) * 20); d[k + 3] = 255; } else d[k + 3] = 0; }
    for (let y = 0; y < n; y++) for (let q = 0; q < n; q++) { const i = y * n + q; if (solid[i]) continue;
      if ((q && solid[i - 1]) || (q < n - 1 && solid[i + 1]) || (y && solid[i - n]) || (y < n - 1 && solid[i + n])) { const k = i * 4; d[k] = 16; d[k + 1] = 10; d[k + 2] = 8; d[k + 3] = 255; } }
    x.putImageData(im, 0, 0);
  }
  /* dir — 0..7 по 45° по часовой, 0 — вверх. state: { walk: 0..1 } — фаза шага или { idle: секунды } — дыхание.
     cell — размер клетки в пикселях рисунка. Возвращает квадратный холст, центр фигурки — в его середине. */
  function sprite(h, dir, state, cell) {
    const walking = state.walk != null, f = walking ? Math.floor(state.walk * WALK) % WALK : Math.floor((state.idle || 0) * 2.5) % IDLE;
    const key = [h.race, h.gender, h.look, h.weapon, dir, walking ? "w" : "i", f, cell].join(); let cv = cache.get(key); if (cv) return cv;
    const n = Math.round(cell * SPAN / 2) * 2, k = cell * SIZE / 100, x = (cv = Object.assign(document.createElement("canvas"), { width: n, height: n })).getContext("2d", { willReadFrequently: true });
    x.setTransform(k, 0, 0, k, n / 2, n / 2); x.rotate(dir * 45 * RAD); Art.use(x);
    const t = f / IDLE * TAU / 2.2; draw(h, { p: walking ? f / WALK : 0, w: walking ? 1 : 0, t: walking ? 0 : t, b: walking ? 0 : sin(t * 2.2), k: 0, kk: 0, a: 0, g: 0, h: 0 });
    x.setTransform(1, 0, 0, 1, 0, 0); pixelate(x, n); if (cache.size > 400) cache.clear(); cache.set(key, cv); return cv;
  }
  const poseOf = w => (GEAR[w] ? GEAR[w].pose : "guard");
  window.Figure = { POSES, GEAR, sprite, poseOf, dirOf: (dx, dy) => (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8 };
})();
