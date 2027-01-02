/* Движок рисования фигурок: примитивы, оружие, головы, торсы, облик рас. Перенесён из Sputnik (app/assets/js/battle-top.js); звери, птицы и рой — в beasts.js.
   Фигурка — вид сверху, смотрит вверх (−y), клетка — поле 100×100 с центром в нуле. Позы тела и сборка — в figure.js. */
(function () {
  const TAU = Math.PI * 2, RAD = Math.PI / 180, sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min, O = "#171009";
  const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k), r1 = v => Math.round(v * 10) / 10;
  let c = null;                                                                       // холст, на котором рисуем сейчас
  const rnd = s => { s = (s * 7919 + 13) | 0; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6D2B79F5 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; };
  const memo = f => { const m = new Map(); return (...a) => { const k = a.join(); let v = m.get(k); if (v === undefined) { if (m.size > 3000) m.clear(); m.set(k, v = f(...a)); } return v; }; };
  const hex = memo(h => { h = h.replace(/^[!*]/, "").slice(1); if (h.length === 3) h = [...h].map(x => x + x).join(""); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); });
  const tone = memo((h, k) => { const a = hex(h), b = k > 0 ? [255, 246, 220] : [14, 9, 6], q = abs(k); return "#" + a.map((v, i) => Math.round(mix(v, b[i], q)).toString(16).padStart(2, "0")).join(""); });
  const rgba = (h, a) => { const v = hex(h); return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
  const mkGrad = (col, x, y, a, b) => { const R = max(a, b, .5); let g; if (col[0] === "*") { g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, rgba(col, .95)); g.addColorStop(.4, rgba(col, .5)); g.addColorStop(1, rgba(col, 0)); return g; }
    g = c.createRadialGradient(x - a * .24, y - b * .38, 0, x - a * .1, y - b * .2, R * 1.32); g.addColorStop(0, tone(col, .34)); g.addColorStop(.5, col); g.addColorStop(1, tone(col, -.52)); return g; };
  const GR = new Map(), grad = (col, a, b) => { const k = col + (a * 2 | 0) + "|" + (b * 2 | 0); let g = GR.get(k); if (!g) { if (GR.size > 4000) GR.clear(); GR.set(k, g = mkGrad(col, 0, 0, a, b)); } return g; };
  // Заливка: "#abc" — объёмная (свет сверху-слева), "!#abc" — ровная, "*#abc" — свечение. s — контур (0 — без), w — толщина.
  const E = (x, y, a, b, col, s = O, w = 1.5, r = 0) => { c.translate(x, y); c.beginPath(); c.ellipse(0, 0, max(.1, a), max(.1, b), r * RAD, 0, TAU); c.fillStyle = col[0] === "!" ? col.slice(1) : grad(col, a, b); c.fill(); if (s && col[0] !== "*") { c.strokeStyle = s; c.lineWidth = w; c.stroke(); } c.translate(-x, -y); };
  let once = false; const PC = new Map(), path = d => { let p = PC.get(d); if (!p) { if (PC.size > 6000) PC.clear(); const n = d.match(/-?\d*\.?\d+/g).map(Number); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i + 1 < n.length; i += 2) { x0 = min(x0, n[i]); x1 = max(x1, n[i]); y0 = min(y0, n[i + 1]); y1 = max(y1, n[i + 1]); } p = { p: new Path2D(d), x: (x0 + x1) / 2, y: (y0 + y1) / 2, a: (x1 - x0) / 2, b: (y1 - y0) / 2, g: {} }; if (!once) PC.set(d, p); } return p; };
  const P = (d, col, s = O, w = 1.5) => { const q = path(d); c.fillStyle = col[0] === "!" ? col.slice(1) : (q.g[col] ||= mkGrad(col, q.x, q.y, q.a, q.b)); c.fill(q.p); if (s) { c.strokeStyle = s; c.lineWidth = w; c.stroke(q.p); } };
  const L = (d, col, w = 1.4, op = 1) => { const g = c.globalAlpha; c.globalAlpha = g * op; c.strokeStyle = col; c.lineWidth = w; c.stroke(path(d).p); c.globalAlpha = g; };
  const LO = (d, col, w = 3, hi = 1) => { L(d, O, w + 2.8); L(d, col, w); if (hi) L(d, tone(col, .4), w * .3, .6); };
  const line = (pts, col, w, op = 1) => { const g = c.globalAlpha; c.globalAlpha = g * op; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); c.globalAlpha = g; };
  const curve = (pts, col, w, op = 1) => { const g = c.globalAlpha; c.globalAlpha = g * op; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); const e = pts[pts.length - 1]; c.lineTo(e[0], e[1]); c.stroke(); c.globalAlpha = g; };
  const cord = (pts, col, w) => { curve(pts, O, w + 2.6); curve(pts, col, w); };
  const G = (x, y, r, fn, sx = 1, sy = sx) => { c.save(); c.translate(x, y); if (r) c.rotate(r * RAD); if (sx !== 1 || sy !== 1) c.scale(sx, sy); fn(); c.restore(); };
  const A = (a, fn) => { const g = c.globalAlpha; c.globalAlpha = g * a; fn(); c.globalAlpha = g; };
  const two = fn => { fn(-1); fn(1); };
  const glow = (x, y, r, col, a = 1) => A(a, () => E(x, y, r, r, "*" + col.replace(/^[!*]/, ""), 0));
  const rag = memo((cx, cy, rx, ry, n = 13, j = .2, seed = 3) => { const r = rnd(seed), a = []; for (let i = 0; i < n * 2; i++) { const t = i / (n * 2) * TAU, k = i % 2 ? 1 + j * (.5 + r() * .8) : 1 - j * .25; a.push(`${r1(cx + cos(t) * rx * k)} ${r1(cy + sin(t) * ry * k)}`); } return "M" + a.join("L") + "Z"; });
  const limb = (pts, w, col) => { line(pts, O, w + 2.8); line(pts, col, w); line(pts.map(p => [p[0] - w * .17, p[1] - w * .12]), tone(col, .38), w * .3, .5); };
  const claws = (x, y, a, n, l, col, w = 1.6) => { for (let q = 0; q < 2; q++) { c.strokeStyle = q ? col : O; c.lineWidth = q ? w : w + 1.6; c.beginPath(); for (let i = 0; i < n; i++) { const t = a + (i - (n - 1) / 2) * .42; c.moveTo(x + cos(t) * 2, y + sin(t) * 2); c.lineTo(x + cos(t) * l, y + sin(t) * l); } c.stroke(); } };
  const eyes = (x, y, col, r = 1.6) => two(m => { E(m * x, y, r * 1.1, r, "!" + col, O, .8); }), eyesG = eyes;
  const shard = (x, y, a, l, w = 3, col = "#9a6bf0", s = O) => G(x, y, a, () => { P(`M${-w} 0L${r1(-w * .8)} ${r1(-l * .62)}L0 ${-l}L${r1(w * .8)} ${r1(-l * .62)}L${w} 0Z`, col, s, 1.1); L(`M0 ${-l}L${r1(-w * .15)} 0`, tone(col, .6), .9, .7); });
  const rivets = (pts, col = "#e2d6b8", r = .9) => { for (const [x, y] of pts) E(x, y, r, r, "!" + col, 0); };
  const WOOD = "#6f4727", STEEL = "#b4bcc2", RUST = "#8f5e40", GOLD = "#cf9f3f", grip = (l = 6, col = "#4a2c1a") => LO(`M0 -2L0 ${l}`, col, 2.6, 0), guard = (w = 6, col = "#6a5236", y = -4) => LO(`M${-w} ${y}L${w} ${y}`, col, 2.4, 0);
  const shaft = (a, b, col = WOOD, w = 2.6) => LO(`M0 ${a}L0 ${-b}`, col, w);
  const W = {
    sword: { t: "swing", d: (m = STEEL, l = 36, g) => { P(`M-2.7 -4L-2.7 ${7 - l}L0 ${-l}L2.7 ${7 - l}L2.7 -4Z`, m, O, 1.3); L(`M0 -7L0 ${9 - l}`, tone(m, .55), 1, .75); guard(6, g); grip(); } },
    great: { t: "big", d: (m = STEEL, l = 48, g) => { P(`M-4 -5L-3.6 ${10 - l}L0 ${-l}L3.6 ${10 - l}L4 -5Z`, m, O, 1.5); L(`M0 -9L0 ${13 - l}`, tone(m, .55), 1.5, .75); guard(9, g, -5); grip(9); } },
    dagger: { t: "thrust", d: (m = STEEL, l = 18) => { P(`M-2.2 -3L-2 ${5 - l}L.6 ${-l}L2.2 ${7 - l}L2.2 -3Z`, m, O, 1.2); L(`M0 -5L.3 ${4 - l}`, tone(m, .55), .9, .7); guard(3.8, "#5a4630", -3); grip(4); } },
    rapier: { t: "thrust", d: (m = STEEL, l = 40) => { LO(`M0 -4L0 ${-l}`, m, 1.7); E(0, -4, 4.6, 2.6, GOLD, O, 1.1); grip(5); } },
    axe: { t: "swing", d: (m = STEEL, l = 30, w) => { shaft(8, l, w); P(`M1 ${2 - l}Q8 ${-1 - l} 13 ${-4 - l}Q17 ${5 - l} 12 ${14 - l}Q7 ${10 - l} 1 ${10 - l}Z`, m, O, 1.4); L(`M13 ${-2 - l}Q15.6 ${5 - l} 11.6 ${12 - l}`, "#f4f6f6", 1.1, .75); } },
    gaxe: { t: "big", d: (m = STEEL, l = 40, w) => { shaft(12, l, w, 3); two(q => P(`M${q} ${2 - l}Q${q * 9} ${-2 - l} ${q * 14} ${-6 - l}Q${q * 19} ${6 - l} ${q * 13} ${17 - l}Q${q * 8} ${11 - l} ${q} ${11 - l}Z`, m, O, 1.5)); two(q => L(`M${q * 14} ${-4 - l}Q${q * 17} ${6 - l} ${q * 12.6} ${14 - l}`, "#f4f6f6", 1.1, .7)); } },
    mace: { t: "swing", d: (m = "#8d9298", l = 28) => { shaft(6, l, "#54483a"); for (let i = 0; i < 8; i++) G(0, -l, i * 45, () => P("M-1.8 -5L0 -10.5L1.8 -5Z", m, O, 1)); E(0, -l, 6.2, 6.2, m, O, 1.3); } },
    ballclub: { t: "swing", d: (m = "#7f7364", l = 30) => { shaft(8, l, WOOD, 3.2); for (let i = 0; i < 9; i++) G(0, -l, i * 40, () => P("M-2 -8L0 -14.5L2 -8Z", "#c9bda3", O, 1)); E(0, -l, 9, 9, m, O, 1.4); } },
    flail: { t: "swing", d: (m = "#7d8288", l = 16, s) => { shaft(6, 12, WOOD); const w = s ? sin(s.t * 2) * 3 + s.kk * -8 : 0; line([[0, -12], [w * .5, -16 - l * .4], [w, -14 - l]], O, 3.6); line([[0, -12], [w * .5, -16 - l * .4], [w, -14 - l]], "#a8a294", 1.6); G(w, -16 - l, 0, () => { for (let i = 0; i < 8; i++) G(0, 0, i * 45, () => P("M-1.8 -5L0 -10.5L1.8 -5Z", m, O, 1)); E(0, 0, 6, 6, m, O, 1.3); }); } },
    hammer: { t: "swing", d: (m = "#8d9298", l = 30, w) => { shaft(8, l, w); P(`M-9 ${-4 - l}L9 ${-4 - l}L9 ${5 - l}L-9 ${5 - l}Z`, m, O, 1.5); L(`M-6 ${-2.6 - l}L6 ${-2.6 - l}`, tone(m, .5), 1.2, .7); } },
    spear: { t: "pole", d: (m = STEEL, l = 40, w, wr) => { shaft(24, l, w); P(`M-3.8 ${2 - l}L0 ${-11 - l}L3.8 ${2 - l}L0 ${4 - l}Z`, m, O, 1.2); L(`M0 ${-8 - l}L0 ${1 - l}`, tone(m, .55), .9, .8); if (wr) L(`M-2 ${7 - l}L2 ${9 - l}M-2 ${10 - l}L2 ${12 - l}`, wr, 2); } },
    staff: { t: "cast", d: (m = "#5b4028", l = 34, hd = "orb", hc = "#8fd0ff", s) => { shaft(20, l, m, 2.8); (SH[hd] || SH.orb)(-l, hc, s || { t: 0, kk: 0 }); } },
    wand: { t: "cast", d: (m = "#6b4a30", l = 18, hd, hc = "#c79bff", s) => { LO(`M0 3L0 ${-l}`, m, 2); glow(0, -l - 1, 7 + (s ? s.kk * 9 : 0), hc, .7); E(0, -l - 1, 2.4, 2.4, hc, O, .9); } },
  };
  const SH = {
    orb: (y, col, s) => { glow(0, y - 3, 9 + s.kk * 12, col, .75); E(0, y - 3, 4.4, 4.4, col, O, 1.1); },
    crystal: (y, col, s) => { glow(0, y - 6, 10 + s.kk * 12, col, .7); for (const a of [-32, 32, 0]) shard(0, y + 1, a, a ? 10 : 14, 2.8, col); },
  };
  const it = v => (Array.isArray(v) ? v : [v]);
  // Щит, выставленный вперёд: чуть наклонён к хозяину, поэтому сверху видна его лицевая сторона. Враг — сверху (−y).
  const shieldF = v => {
    const [n, col = "#7a5233", rim = "#9a948a", em] = it(v), dk = tone(col, -.45), ed = tone(col, -.62);
    if (n === "tower") { P("M-20 9Q0 3 20 9L20 13Q0 7 -20 13Z", ed, O, 1.5); P("M-20 9Q0 3 20 9L18.6 -7Q0 -13 -18.6 -7Z", col, O, 1.8); L("M-18.4 7.2Q0 1.4 18.4 7.2L17.2 -5.6Q0 -11.2 -17.2 -5.6Z", rim, 2); L("M-9.4 4.4L-8.8 -8.6M9.4 4.4L8.8 -8.6", dk, 1.5, .8); E(0, -3, 4.6, 3.4, em || rim, O, 1.3); rivets([[-14, -4], [14, -4], [-14.6, 4], [14.6, 4]], tone(rim, .3), 1.1); }
    else if (n === "kite") { P("M-17.4 2Q-15.4 12.4 0 13Q15.4 12.4 17.4 2L17.4 -1L-17.4 -1Z", ed, O, 1.5); P("M-17.4 0Q-15.6 8.4 0 9Q15.6 8.4 17.4 0Q13.6 -7.4 0 -12Q-13.6 -7.4 -17.4 0Z", col, O, 1.8); P("M0 6.8Q13 6.4 15 0L0 0ZM0 0L0 -9.6Q-11.6 -5.8 -15 0Z", tone(col, .26), 0); L("M-15.2 0Q-13.4 6.4 0 7Q13.4 6.4 15.2 0Q12 -5.8 0 -9.8Q-12 -5.8 -15.2 0Z", rim, 2.1); L("M0 6.6L0 -9.4M-15 0L15 0", rim, 1.7); E(0, 0, 4.2, 3.2, em || rim, O, 1.3); E(-1, -1, 1.3, .9, "!#ffffff", 0); }
    else { const q = n === "buckler" ? .74 : 1; G(0, 0, 0, () => { E(0, 3.4, 15, 9.4, ed, O, 1.5); E(0, 0, 15, 9.4, col, O, 1.8); L("M-6 8L-6 -8M6 8L6 -8", dk, 1.4, .75); c.beginPath(); c.ellipse(0, 0, 13, 7.6, 0, 0, TAU); c.strokeStyle = rim; c.lineWidth = 2.2; c.stroke(); E(0, -1, 5, 3.6, rim, O, 1.4); E(-1.2, -2.2, 1.7, 1, "!#ffffff", 0); }, q); }
  };
  /* ===== головы: центр в нуле, радиус ~11, лицо вверх ===== */
  const noseP = "M-2.4 -10Q0 -15.4 2.4 -10Z";
  const hairD = { short: "M-11 -5Q-13.4 12 0 13Q13.4 12 11 -5Q7 -9.4 0 -8Q-7 -9.4 -11 -5Z", long: "M-11 -5Q-16 10 -13 24Q-7 21 -4 27Q0 22 5 27Q8 21 13 23Q16 10 11 -5Q7 -9.4 0 -8Q-7 -9.4 -11 -5Z", mess: "M-10 -5L-14.6 -2L-11.6 3L-14 9L-7.6 10L-5 15.6L0 11.6L6 15.4L7.6 9.6L14.4 8L11.6 2.6L14.4 -3L10 -5L6 -10L2.6 -7L-1.6 -10.6L-5 -7Z", tuft: "M-4 -10L-2 -8L0 -11L2 -8L4 -10L6 0L8 4L3 5L2 10L-1 6L-4 9L-5 4L-8 3L-5 -1Z", mohawk: "M-2.4 -12L0 -14L2.4 -12L3.6 0L2.4 12L0 16L-2.4 12L-3.6 0Z", ring: "M-11 -2Q-12.6 11.6 0 12.4Q12.6 11.6 11 -2Q9.6 7 0 8Q-9.6 7 -11 -2Z" };
  const beardP = (col, l = 1) => P(l > 1 ? "M-7.6 -8Q-7 -19 -2.6 -25Q0 -21 2.6 -25Q7 -19 7.6 -8Z" : "M-7 -8Q-6.6 -17 0 -19.4Q6.6 -17 7 -8Z", col, O, 1.3);
  const earG = (sk, b, l = 30) => two(m => { P(`M${m * 9} -4Q${m * l * .64} -8 ${m * l} ${r1(1 + b)}Q${m * l * .66} 7 ${m * 9} 4Z`, sk); P(`M${m * 12} -2Q${m * l * .62} -4 ${m * l * .83} ${r1(1 + b)}Q${m * l * .6} 3 ${m * 12} 2Z`, "!" + tone("#a8503f", -.05), 0); });
  const earE = (sk, l = 19) => two(m => P(`M${m * 9} -5L${m * l} ${-1}L${m * 9} 2Z`, sk, O, 1.3)), earT = (col, inn, k = 1) => two(m => { P(`M${m * 11} ${-3 * k}L${m * 13.6} ${9 * k}L${m * 3.4} ${4 * k}Z`, col, O, 1.4); P(`M${m * 10} 0L${m * 11.6} ${6 * k}L${m * 6} ${3.4 * k}Z`, "!" + inn, 0); });
  const HORN = {
    small: col => two(m => LO(`M${m * 6} -6Q${m * 10} -10 ${m * 9} -16`, col, 2.8)),
    back: col => two(m => LO(`M${m * 6} -2Q${m * 13} 5 ${m * 9} 16`, col, 3.6)),
    ram: col => two(m => { LO(`M${m * 6} -5Q${m * 17} -8 ${m * 18} 3Q${m * 15} 11 ${m * 10} 6`, col, 4.2); L(`M${m * 12} -6l${m * 1} 4M${m * 17} -2l${m * -3} 2M${m * 17} 5l${m * -3} -1`, tone(col, -.5), 1, .7); }),
  };
  function head(s, o) {
    const sk = o.sk || "#c99a76", hd = o.hd || "hair", hc = o.hc || "#3a281b", ey = o.eye || "#2a1a10", b = s.b;
    if (o.ears === "gob") earG(sk, b, o.el || 30); else if (o.ears === "elf") earE(sk, o.el); else if (o.ears === "round") two(m => E(m * 11, 0, 2.6, 3.6, sk, O, 1.2));
    if (o.beard) beardP(o.beard, o.bl);
    if (hd === "gob" || hd === "hair" || hd === "bald" || hd === "corpse") {
      if (hd === "gob") P("M-3 -10.5Q0 -18.6 3 -10.5Z", sk); else P(noseP, sk, O, 1.2);
      E(0, 0, hd === "gob" ? 12.4 : 11, hd === "gob" ? 13 : 12, sk);
      if (o.eg) eyesG(4.4, -9.4, ey); else eyes(4.5, -9.6, ey, hd === "gob" ? 1.9 : 1.5);
      L("M-7.6 -8L-2.6 -7M7.6 -8L2.6 -7", tone(sk, -.5), 1.5);
      if (hd === "corpse") { L("M3 5L6 0L4 -4M-6 3l3 3M-7 -1l-2 3", tone(sk, -.6), 1.2, .8); if (o.hc) P(hairD[o.hs || "ring"], hc, O, 1.1); }
      else if (hd === "bald") { L("M-6 -4Q-5 -8 -1 -8.6", tone(sk, .6), 1.6, .6); if (o.tat) L("M-5 -2Q0 6 5 -2M0 -6L0 6", o.tat, 1.6, .8); }
      else P((hairD[o.hs || (hd === "gob" ? "tuft" : "short")] || hairD.short), hc, O, 1.3);
      if (o.hs === "long" || o.hs === "short") L("M-6 -3Q-8 6 -5 11M0 -5L0 11M6 -3Q8 6 5 11", tone(hc, .3), 1, .5);
      if (o.braid) { LO("M0 9Q3 16 0 26", hc, 4.4); L("M-2 14l4 2M-1.6 19l4 1.6", tone(hc, -.4), 1.1); } if (o.knot) E(0, 5, 4.4, 4.4, hc, O, 1.2);
    } else if (hd === "hood") {
      const fc = o.face || "#120d0a"; P(o.pk ? "M-11 -9Q-14 8 -4 13L0 21L4 13Q14 8 11 -9Q0 -15 -11 -9Z" : "M-11 -9Q-14.4 9 0 14Q14.4 9 11 -9Q0 -15 -11 -9Z", hc); E(0, -9, 7.6, 5.4, "!" + tone(fc, -.2), O, 1.2); if (o.face) P("M-2 -11Q0 -16 2 -11Z", fc, O, 1);
      L("M-9 -6Q0 -10.6 9 -6M0 -6L0 11M-6 -3Q-8 4 -5 10M6 -3Q8 4 5 10", tone(hc, -.42), 1.2, .65); if (o.eye) (o.eg === 0 ? eyes : eyesG)(3.2, -10.2, ey, 1.3); if (o.trim) L("M-11 -9Q0 -15 11 -9", o.trim, 1.6);
    } else if (hd === "helm") {
      P("M-10.6 -6Q-11 -13.6 0 -15Q11 -13.6 10.6 -6Z", tone(hc, -.35)); L("M-7 -11.6Q0 -14.4 7 -11.6", "#0c0a0a", 2.4); if (o.eye) (o.eg ? eyesG : eyes)(3.8, -12.2, ey, 1.2); if (o.sk && o.open) P(noseP, o.sk, O, 1.1); E(0, 0, 11.4, 12, hc); L("M0 -11L0 11.4", tone(hc, .45), 2, .7); L("M-10.6 1Q0 5 10.6 1", tone(hc, -.4), 1.3, .7); if (o.trim) L("M-10 -6Q0 -12 10 -6", o.trim, 2.2); if (o.riv) rivets([[-7, -4], [7, -4], [-8, 4], [8, 4]], tone(hc, .5));
      if (o.plume) { P("M-3 -9Q-4 6 -5.6 19L-1.6 16L0 22L2 16L5.6 19Q4 6 3 -9Z", o.plume, O, 1.3); L("M0 -7L0 17", tone(o.plume, .35), 1.2, .7); }
    } else if (hd === "hat") {
      E(0, -9, 6, 5, sk, O, 1.2); if (o.eye) (o.eg ? eyesG : eyes)(3, -12, ey, 1.4); P(rag(0, 0, 15.6, 14.6, 11, .07, 5), hc); E(0, 1, 8, 8.4, tone(hc, .08), O, 1.3); L("M-8 2Q0 6.6 8 2", o.trim || tone(hc, -.5), 2);
    } else if (hd === "skull") {
      P("M-6.6 -8Q-6 -14.6 0 -15Q6 -14.6 6.6 -8Z", sk); L("M-3 -14v0L-3 -11.6M0 -14.6L0 -12M3 -14L3 -11.6", tone(sk, -.6), 1); E(0, 0, 10.6, 12, sk); two(m => { E(m * 4.3, -9.4, 2.6, 1.8, "!#0d1320", O, .8); glow(m * 4.3, -9.8, 4, ey, .7); E(m * 4.3, -9.7, 1.4, 1, "!" + ey, 0); }); L("M3 11L1 6L5 3L3 -1", tone(sk, -.55), 1.2, .85); L("M-7 -3Q-5 -8 0 -8.6", "#ffffff", 1.6, .55); if (o.hc) P(hairD[o.hs || "long"], hc, O, 1.1);
    } else if (hd === "metal") {
      E(0, 0, 10, 11, hc); P("M-7 -7L7 -7L5 -13L-5 -13Z", tone(hc, -.25), O, 1.2); if (o.eg === 0) L("M-5 -10L5 -10", "#0c0a0a", 2.2); else eyesG(3, -10.4, ey, 1.5); L("M-8 0L8 0M0 -6L0 10", tone(hc, -.45), 1.2, .7); rivets([[-6, 5], [6, 5], [-6, -3.6], [6, -3.6]], tone(hc, .55)); E(0, 2, 3.2, 3.2, tone(hc, .2), O, 1);
    } else if (HD[hd]) HD[hd](s, o);
    if (o.horns) { const [n, col, k] = it(o.horns); HORN[n](col || "#cdbf9c", k); }
    if (o.crown) crownP(o.crown, 1);
    if (o.band) { L("M-11 -2.6Q0 -8.6 11 -2.6", O, 4.6); L("M-11 -2.6Q0 -8.6 11 -2.6", o.band, 2.8); }
    if (o.gog) { L("M-11 -3Q0 -9 11 -3", "#3a2a1c", 3.6); two(m => { E(m * 4.2, -5.6, 3.4, 3.2, "#8a6a3a", O, 1.1); E(m * 4.2, -5.8, 1.9, 1.8, "!" + o.gog, 0); }); }
    if (o.halo) { c.beginPath(); c.arc(0, 2, 17, 0, TAU); c.strokeStyle = rgba(o.halo, .85); c.lineWidth = 1.6; c.stroke(); for (let i = 0; i < 12; i++) G(0, 2, i * 30, () => L("M0 -18.6L0 -22.6", o.halo, 1.5, .8)); }
    if (o.face2) o.face2(s);
  }
  const HD = {
    // звериная голова: hw — полуширина, hl — длина морды, sw — ширина морды
    beast: (s, o) => { const w = o.hw || 11, l = o.hl || 14, q = o.sw || 6.6, f = o.sk, d = o.hc || tone(f, -.3), j = o.hj == null ? .16 : o.hj, e = o.ear || "tri", jaw = s.k > .3 || o.maw;
      if (e === "long") two(m => { P(`M${m * 3} 4Q${m * 4} 22 ${m * 9} 26Q${m * 14} 16 ${m * 9} 2Z`, d, O, 1.4); P(`M${m * 5.6} 6Q${m * 7} 19 ${m * 9} 21Q${m * 11} 14 ${m * 8.6} 5Z`, "!" + (o.ei || "#a5674f"), 0); });
      if (o.mane) P(rag(0, 2, w + 7, w + 6, 17, .24, 8), o.mane);
      P(j ? rag(0, 0, w, w * .94, 13, j, 6) : `M${-w} 0Q${-w} ${-w} 0 ${-w}Q${w} ${-w} ${w} 0Q${w} ${w} 0 ${w}Q${-w} ${w} ${-w} 0Z`, f);
      if (e === "tri") two(m => { P(`M${m * w * .92} -2L${m * w * 1.16} ${w * .86}L${m * w * .3} ${w * .3}Z`, d, O, 1.3); P(`M${m * w * .82} .4L${m * w} ${w * .6}L${m * w * .5} ${w * .28}Z`, "!" + (o.ei || "#a5674f"), 0); }); else if (e === "round") two(m => { E(m * w * .86, w * .3, w * .36, w * .36, d, O, 1.3); E(m * w * .86, w * .3, w * .19, w * .19, "!" + (o.ei || "#a5674f"), 0); }); else if (e === "big") two(m => { E(m * w * 1.05, w * .34, w * .62, w * .56, d, O, 1.3); E(m * w * 1.05, w * .34, w * .4, w * .36, "!" + (o.ei || "#c98a7a"), 0); }); else if (e === "side") two(m => { P(`M${m * w * .7} -1Q${m * w * 1.7} -3 ${m * w * 1.75} 3Q${m * w * 1.2} 5 ${m * w * .7} 4Z`, d, O, 1.3); }); else if (e === "tuft") two(m => { P(`M${m * w * .9} -2L${m * w * 1.2} ${w * .9}L${m * w * .3} ${w * .4}Z`, d, O, 1.3); L(`M${r1(m * w * 1.18)} ${r1(w * .84)}L${r1(m * w * 1.4)} ${r1(w * 1.36)}`, "#1a120c", 1.8); });
      if (jaw) { P(`M${-q * .86} ${-w * .7}L${-q * .7} ${-w * .7 - l - 3}Q0 ${-w * .7 - l - 7} ${q * .7} ${-w * .7 - l - 3}L${q * .86} ${-w * .7}Z`, "#8e2b22", O, 1.4); L(`M${-q * .5} ${-w * .7 - l - 3}l1 4M${q * .5} ${-w * .7 - l - 3}l-1 4M${-q * .66} ${-w * .7 - l + 2}l1.4 2.6M${q * .66} ${-w * .7 - l + 2}l-1.4 2.6`, "#fff6dc", 1.5); }
      P(`M${-q} ${-w * .55}Q${-q * .9} ${-w * .5 - l * .8} ${-q * .5} ${-w * .5 - l}Q0 ${-w * .5 - l - 2.4} ${q * .5} ${-w * .5 - l}Q${q * .9} ${-w * .5 - l * .8} ${q} ${-w * .55}Q0 ${-w * .1} ${-q} ${-w * .55}Z`, o.mz || f);
      if (o.hog) { E(0, -w * .5 - l, q * .72, q * .5, "#a56a5c", O, 1.2); two(m => E(m * q * .28, -w * .5 - l, 1, 1.2, "!#2a120e", 0)); } else E(0, -w * .5 - l + .6, q * .38, q * .3, "!" + (o.nose || "#15100d"), 0);
      if (o.skullf) { L(`M0 ${-w * .5 - l + 4}L0 ${-w * .2}`, tone(f, -.6), 1.4); two(m => E(m * w * .45, -w * .62, 2.6, 2, "!#0d1320", O, .8)); } else L(`M0 ${-w * .5 - l + 4}L0 ${-w * .3}`, tone(f, -.45), 1.6, .5);
      (o.eg ? eyesG : eyes)(w * .48, -w * .68, o.eye || "#ffb52e", o.er || 1.6); if (o.wh) two(m => { for (const a of [-3, 0, 3]) L(`M${m * q * .5} ${r1(-w * .5 - l * .8)}L${m * (q + 9)} ${r1(-w * .5 - l * .8 + a)}`, "#e6dccb", .8, .8); }); },
    bird: (s, o) => { const l = o.bk || 13; P(rag(0, 0, 8.6, 9.4, 13, .12, 5), o.sk); P(`M-3.4 -7Q-3 ${-7 - l * .8} 0 ${-8 - l}Q3 ${-7 - l * .8} 3.4 -7Z`, o.beak || "#2a2622", O, 1.3); L(`M0 -8L0 ${-4 - l}`, tone(o.beak || "#2a2622", .4), 1, .6); if (o.crest) two(m => P(`M${m * 2} 0L${m * 6} 12L${m * 7} -1Z`, o.crest, O, 1)); eyes(4.6, -4.6, o.eye || "#ffd23a", 1.5); },
    drag: (s, o) => { HD.beast(s, { hw: 9, hl: 15, sw: 6, ear: "", hj: 0, ...o }); HORN.back(o.hn || "#d9caa2"); two(m => P(`M${m * 7} -2L${m * 14} 3L${m * 8} 5Z`, tone(o.sk, -.25), O, 1.1)); L("M0 -10L0 8", tone(o.sk, -.5), 1.8, .6); },
  };
  const wing = {
    feather: memo((l, j) => { const a = [`M0 -4`], n = 7; for (let i = 0; i < n; i++) { const t = (-24 + i * 17) * RAD, k = 1 - i * .075, kk = k * .84; a.push(`L${r1(cos(t) * l * k)} ${r1(sin(t) * l * k - 6 + i)}`, `L${r1(cos(t + .13) * l * kk)} ${r1(sin(t + .13) * l * kk - 4 + i)}`); } return a.join("") + "L0 11Z"; }),
    bat: memo(l => `M0 -5L${r1(l * .42)} ${r1(-l * .36)}L${l} ${r1(-l * .12)}Q${r1(l * .8)} ${r1(l * .08)} ${r1(l * .84)} ${r1(l * .32)}Q${r1(l * .62)} ${r1(l * .14)} ${r1(l * .52)} ${r1(l * .5)}Q${r1(l * .36)} ${r1(l * .2)} 0 12Z`),
  };
  const wings = (s, o) => { const [n, col, l = 40] = it(o), fast = n === "bug", gw = s.gw || 0, f = (1 - .12 * gw) * (fast ? .8 + .2 * sin(s.t * 38) : .9 + .1 * sin(s.t * 2.6) - s.w * (.14 + .2 * sin(s.p * TAU * 2)) - s.kk * .12), r = (fast ? 0 : sin(s.t * 2.6) * 2 + s.kk * -14) - gw * 40;
    two(m => G(m * 4, 2, m * r, () => {
      if (n === "bat") { P(wing.bat(l), col, O, 1.6); LO(`M0 0L${r1(l * .42)} ${r1(-l * .36)}L${l} ${r1(-l * .12)}`, tone(col, -.18), 2.2, 0); L(`M${r1(l * .42)} ${r1(-l * .36)}L${r1(l * .82)} ${r1(l * .28)}M${r1(l * .42)} ${r1(-l * .36)}L${r1(l * .5)} ${r1(l * .44)}`, tone(col, -.5), 1.4, .8); }
      else if (n === "bug") { A(.72, () => { E(l * .55, -5, l * .52, l * .2, col, tone(col, -.5), 1, -20); E(l * .42, 7, l * .4, l * .16, col, tone(col, -.5), 1, 24); }); L(`M2 -2L${r1(l * .95)} ${r1(-l * .28)}M2 3L${r1(l * .75)} ${r1(l * .3)}`, tone(col, .5), 1, .7); }
      else { P(wing.feather(l, 0), col, O, 1.6); G(0, 0, 0, () => P(wing.feather(l * .62, 0), tone(col, n === "mech" ? .16 : -.2), tone(col, -.6), 1), 1); L(`M3 -3L${r1(l * .9)} ${r1(-l * .4)}M4 0L${r1(l * .86)} ${r1(-l * .08)}M4 3L${r1(l * .74)} ${r1(l * .2)}M3 6L${r1(l * .55)} ${r1(l * .4)}`, tone(col, n === "mech" ? .5 : -.45), 1.1, .55); if (n === "mech") rivets([[6, -1], [l * .3, -l * .12], [l * .5, -l * .18]], "#ffe9b0", 1.2); }
    }, m * f, 1)); };
  const quiver = (col = "#6d4327", fl = "#b8412c") => () => G(9, 12, 28, () => { P("M-4 -7L4 -7L3 9L-3 9Z", col); for (const x of [-2.4, 0, 2.4]) { L(`M${x} -6L${x} -14`, "#caa56a", 1.3); P(`M${x - 1.7} -15L${x} -11L${x + 1.7} -15L${x} -18Z`, fl, O, .7); } });
  function bowD(s, v, lh, rh) {
    const [col = "#7a4a28", hot, big] = it(v === true ? [] : v), by = s.by, sy = s.sy, bl = (big ? 28 : 23) - s.dr * 3, y = by + 9 + s.dr * 3, d = `M${r1(-bl - 1)} ${r1(y)}Q-16 ${r1(by - 1)} -4 ${r1(by - 2)}Q9 ${r1(by - 1)} ${r1(bl - 6)} ${r1(y)}`;
    line([[-bl - 1, y], [mix(rh[0] - 5, -3, s.g || 0), sy], [bl - 6, y]], "#e9dfc4", 1, .9); L(d, O, 5.4); L(d, col, 3.2); L(d, tone(col, .45), 1, .7);
    if ((s.g || 0) > .35) return; const arrow = yy => { line([[-3, yy], [-3, yy - 27]], hot ? tone(hot, .4) : "#d8b67c", 1.7); G(-3, yy, 0, () => { P("M-2.8 -25L0 -33L2.8 -25Z", hot || "#cfd6da", O, 1); P("M-2.4 1L0 -5L2.4 1Z", hot || "#b8412c", O, .7); if (hot) glow(0, -28, 8, hot, .9); }); }, fly = s.a > .48 ? (s.a - .48) / .3 : -1;
    if (fly < 0) arrow(sy); else if (fly < 1) A(1 - fly * .6, () => arrow(by - fly * 95));
  }
  function torso(s, o, bt, bd, wd, dp, sd, sk) {
    const w = wd;
    if (bt === "rag") { P(rag(0, 3, w, dp, 13, .2, sd), bd); L(`M${-w * .74} 0L${-w * .47} 8M-4 11L-2 14M${w * .74} 0L${w * .47} 9M5 11L4 14`, tone(bd, -.55), 1.3, .7); L(`M${-w * .8} -3Q${-w * .4} -7 0 -7Q${w * .4} -7 ${w * .8} -3`, tone(bd, .35), 1.3, .5); }
    else if (bt === "robe") { P(rag(0, 8, w + 1, dp + 8, 15, o.rj || .13, sd), bd); L(`M${-w * .6} 2Q${-w * .8} 14 ${-w * .55} 23M-4 8Q-6 18 -4 27M4 8Q6 18 5 26M${w * .6} 2Q${w * .8} 14 ${w * .55} 22`, tone(bd, -.5), 1.4, .65); if (o.trim2) { L(`M0 -4L0 25`, o.trim2, 3.4); L(`M${-w * .82} -3Q0 7 ${w * .82} -3`, o.trim2, 2, .9); } }
    else if (bt === "bare") { two(m => E(m * w * .74, 3, w * .42, dp * .92, bd)); P(`M${-w * .86} 0Q${-w * .7} ${-dp} 0 ${-dp - 1}Q${w * .7} ${-dp} ${w * .86} 0Q${w * .8} ${dp + 3} ${w * .4} ${dp + 5}Q0 ${dp + 8} ${-w * .4} ${dp + 5}Q${-w * .8} ${dp + 3} ${-w * .86} 0Z`, bd); L(`M0 ${-dp + 2}L0 ${dp + 5}M${-w * .5} -3Q${-w * .3} 4 ${-w * .45} 10M${w * .5} -3Q${w * .3} 4 ${w * .45} 10`, tone(bd, -.45), 1.8, .6); if (o.lo) P(rag(0, dp + 5, w * .62, 6, 9, .34, sd + 4), o.lo); }
    else if (bt === "plate") { P(rag(0, 9, w * .8, dp, 9, .1, sd), tone(bd, -.2)); E(0, 3, w, dp, bd); L(`M${-w * .7} 6Q0 14 ${w * .7} 6M${-w * .8} 0Q0 8 ${w * .8} 0`, tone(bd, -.45), 1.5, .75); L(`M0 -7L0 13`, tone(bd, .4), 1.6, .5); if (o.riv) rivets([[-w * .5, 1], [w * .5, 1], [-w * .4, 9], [w * .4, 9]], tone(bd, .6)); }
    else if (bt === "mail") { E(0, 4, w, dp + 1, bd); for (let i = -2; i <= 2; i++) L(`M${-w * .8} ${2 + i * 4}Q0 ${8 + i * 4} ${w * .8} ${2 + i * 4}`, i % 2 ? tone(bd, -.45) : tone(bd, .3), 1.1, .6); }
    else if (bt === "bone") { P(rag(0, 6, w * .8, dp, 11, .3, sd + 9), bd); for (const [q, y] of [[9, 0], [10, 4], [9, 8]]) L(`M${-q} ${y}Q0 ${y - 5} ${q} ${y}`, O, 3.6); for (const [q, y] of [[9, 0], [10, 4], [9, 8]]) L(`M${-q} ${y}Q0 ${y - 5} ${q} ${y}`, sk, 2); L("M0 -5L0 13", sk, 2.4); }
    else if (bt === "fur") { P(rag(0, 4, w + 3, dp + 4, 21, .26, sd), bd); P(rag(0, 3, w - 3, dp - 1, 17, .24, sd + 1), tone(bd, -.24), 0); L(`M-9 -2l-2 5M-3 8l-1 5M9 -2l2 5M4 8l2 5M-13 4l-2 4M13 4l2 4`, tone(bd, .45), 1.4, .5); }
    else if (bt === "wisp") { A(.8, () => P(rag(0, 5, w, dp + 3, 13, .24, sd), bd, tone(bd, -.5), 1.2)); L(`M-8 -2Q-11 9 -6 17M0 -4Q3 8 0 18M8 -2Q11 9 6 17`, tone(bd, .55), 1.6, .55); }
    if (o.belt) L(`M${-w * .8} 7Q0 15 ${w * .8} 7`, o.belt, 2.6); if (o.strap) { L(`M${-w * .72} -4L${w * .66} 11`, O, 4.4); L(`M${-w * .72} -4L${w * .66} 11`, o.strap, 2.6); }
  }
  const wolfEars = (col, inn) => Object.assign(() => earT(col, inn || "#a5674f", 1.15), { ear: 1 });
  const LOOK = {
    human: { sk: "#d0a27e", hd: "hair", z: 1, wd: 18, cloth: "#6a5a44", v: [{ hs: "short", hc: "#5a3a24", cape: "#4a4c34" }, { hs: "mess", hc: "#2a1c14", cape: "#5a4632" }, { hs: "short", hc: "#6a5e54", beard: "#5f544a", cape: "#3f3026" }], f: [{ hs: "long", hc: "#6a4028", braid: 1, cape: "#5f4028" }, { hs: "mess", hc: "#b08a54", cape: "#7a2c22" }, { hs: "short", hc: "#a8a298", knot: 1, cape: "#3a342e" }] },
    barbarian: { sk: "#c08a64", hd: "hair", z: 1.06, wd: 21, dp: 12.6, aw: 7, cloth: "#7a5a3e", bare: 1, pad: ["#8a7252", "fur"], v: [{ hs: "long", hc: "#33221a", beard: "#33221a" }, { hd: "bald", tat: "#4a6a8a", pad: ["#6a4a34", "fur"] }, { hs: "long", hc: "#a8a094", beard: "#b4aca0", bl: 2 }], f: [{ hs: "long", hc: "#a03a1c", wd: 19 }, { hs: "long", hc: "#1f1714", tat: "#c8bcae", wd: 19, pad: ["#5a4a3c", "fur"] }, { hs: "mess", hc: "#c09a5c", wd: 19 }] },
    beastkin: { sk: "#c79a78", hd: "hair", z: 1, wd: 18, cloth: "#5f4a36", v: [{ hs: "mess", hc: "#8f877e", face2: wolfEars("#6f675f"), cape: "#6a4a30", pad: ["#a8957a", "fur"] }, { hd: "beast", sk: "#7a7068", hc: "#524a44", hw: 9.6, hl: 12, sw: 6, mane: "#8a7f74", eye: "#ffc04a", cape: "#5a4030" }, { hd: "beast", sk: "#b8824e", hc: "#7a5230", hw: 10, hl: 6, sw: 6, ear: "tuft", wh: 1, mane: "#d0a878", eye: "#e0c04a", cape: "#4a4630" }],
      f: [{ hs: "long", hc: "#b04a20", face2: wolfEars("#b04a20", "#e8c8a8"), cape: "#4a4c38" }, { hd: "beast", sk: "#3a302e", hc: "#241d1c", hw: 9.6, hl: 5, sw: 5.4, hj: .06, wh: 1, eye: "#ffc04a", cape: "#6a3024" }, { hd: "beast", sk: "#c89a6a", hc: "#a87a4e", hw: 9, hl: 6, sw: 5, hj: .06, ear: "long", eye: "#3a2414", cape: "#5a4a34" }] },
    fairy: { sk: "#e2bc98", hd: "hair", ears: "elf", el: 20, z: .97, wd: 16.4, aw: 4.6, cloth: "#55643a", v: [{ hs: "long", hc: "#d8b868", cape: "#4f6a34" }, { hs: "long", hc: "#c89a4c", band: "#c9a04a", cape: "#3f4a30" }, { hd: "hood", hc: "#445230", face: "#d8ae8a", cape: "#3a4628" }], f: [{ hs: "long", hc: "#cfc08a", cape: "#5a6a48" }, { hs: "mess", hc: "#d8a090", cape: "#64683a" }, { hs: "long", hc: "#dcdce0", band: "#4a8a78", cape: "#3f5a48" }] },
    darkfairy: { sk: "#8f80a8", hd: "hair", ears: "elf", el: 20, z: .97, wd: 16.4, aw: 4.6, cloth: "#40364e", eye: "#d8c0ff", v: [{ hs: "long", hc: "#e4e2ea", cape: "#2f2844" }, { hs: "mess", hc: "#dcdae2", cape: "#43294a" }, { hs: "short", hc: "#1f1a24", knot: 1, cape: "#322a30" }], f: [{ hs: "long", hc: "#33305a", cape: "#2f2a50", wing: ["bug", "#a88aff", 30] }, { hs: "long", hc: "#241c2a", cape: "#4a2444" }, { hs: "mess", hc: "#d0ccd8", band: "#7a3a5a", cape: "#5a2c4a" }] },
    dragon: { sk: "#c89a74", hd: "hair", z: 1.05, wd: 20, dp: 12, aw: 6.2, cloth: "#5a4632", v: [{ hs: "short", hc: "#2f211a", horns: ["ram", "#7a6852"], pad: ["#6a4c34", "fur"], cape: "#4a3424" }, { hs: "short", hc: "#2f211a", horns: ["ram", "#7a6852"], pad: ["#6a4c34", "fur"], cape: "#4a3424" }, { hd: "drag", sk: "#d6cdbe", hn: "#a8987e", beard: "#e6e2da", bl: 2, eye: "#ffc04a", cape: "#5a5238" }], f: [{ hs: "long", hc: "#a8401c", horns: ["small", "#8a6a4e"], cape: "#7a2c20" }, { hd: "drag", sk: "#4f8a54", hn: "#c8b47a", eye: "#ffd23a", cape: "#c8b88e" }, { hd: "drag", sk: "#b0402e", hn: "#6a4a3e", eye: "#ffd23a", cape: "#6a2420" }] },
    dwarf: { sk: "#c88f6c", hd: "hair", z: .94, wd: 21, dp: 13, aw: 7, cloth: "#6a4c34", v: [{ hs: "short", hc: "#8a3f1e", beard: "#9a4a22", bl: 2 }, { hd: "helm", hc: "#8a7450", open: 1, beard: "#c0601e", bl: 2, eye: "", face2: () => { glow(0, -8, 9, "#ffdf8a", .8); E(0, -8, 3, 2.6, "#ffe9a8", O, 1.1); } }, { hd: "helm", hc: "#9a958a", open: 1, trim: "#b08a4a", beard: "#b8b2a8", bl: 2, eye: "" }], f: [{ hs: "long", hc: "#a8481f", braid: 1 }, { hs: "long", hc: "#2a1d18", braid: 1, cloth: "#c8b89a" }, { hs: "short", hc: "#a8a298", knot: 1, braid: 1, cloth: "#6a2a28" }] },
    goblin: { sk: "#8b8f36", hd: "gob", ears: "gob", z: .95, wd: 17, aw: 4.8, eye: "#ffd23a", hc: "#2b1d13", ft: "#7d8131", cloth: "#5d3a22", v: [{ hs: "mohawk" }, { band: "#6d4327" }, { hs: "mohawk", band: "#4f4438", cloth: "#4d3826" }], f: [{}] },                 // монстр: 1 — с ножом, 2 — лучник, 3 — копейщик
    gnome: { sk: "#d09a78", hd: "hair", ears: "elf", el: 22, z: .84, wd: 16, aw: 4.8, cloth: "#6a4e34", v: [{ hs: "mess", hc: "#4a4038", beard: "#554a40", bl: 2, gog: "#e0b04a" }, { hs: "mess", hc: "#c0561c", gog: "#e8c060" }, { hd: "bald", beard: "#e0dcd4", bl: 2, cloth: "#a89a84" }], f: [{ hs: "mess", hc: "#a8381c", knot: 1, band: "#8a2c22" }, { hs: "mess", hc: "#7a3a8a", gog: "#e0b04a" }, { hs: "short", hc: "#a8a29c", knot: 1, cape: "#6a2424" }] },
  };
  // Всё, что нужно сборщику фигурок. use(ctx) — на каком холсте рисовать.
  window.Art = { use: ctx => { c = ctx; c.lineJoin = c.lineCap = "round"; }, O, RUST, sin, cos, abs, mix, ease, r1, tone, E, P, L, LO, G, A, two, rag, line, cord, claws, limb, rivets, grad, cx: () => c, W, shieldF, bowD, quiver, head, HD, torso, wings, it, LOOK };
})();
