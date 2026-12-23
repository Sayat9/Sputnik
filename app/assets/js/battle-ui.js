/* Тактический бой: интерфейс — поле 7×7, фон по зоне, местность, токены с ОЗ/маной, иконки статусов, эффекты, расстановка.
   Меню действий и выбор целей — в battle-menu.js. См. docs/battle.md. */
(function () {
  const B = window.Battle, D = B.D;
  const UI = (B.UI = { active: false, mode: "idle", hl: new Map(), pick: null, busy: false, turnUnit: null, pendingFx: [] });
  const sleep = ms => (B.cfg.fast ? Promise.resolve() : new Promise(r => setTimeout(r, ms)));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ico = (name, cls = "") => `<svg class="bi ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D.ico[name] || ""}</svg>`;
  const stIco = id => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(D.status[id] || {}).ico || ""}</svg>`;
  UI.esc = esc; UI.ico = ico; UI.stIco = stIco; UI.sleep = sleep;
  let root = null, board = null, cell = 52, cellEls = [], tokenEls = new Map(), raf = 0;
  UI.cell = () => cell; UI.root = () => root;
  // 09.11: свернуть бой и посмотреть другой экран (справочник): бой прячется, поверх — кнопка «Вернуться в бой»; бой при этом не прерывается.
  UI.peek = function (hash = "ref") {
    if (!root) return;
    UI.peekBack = location.hash.slice(1); document.body.classList.add("bt-peek");
    let btn = document.getElementById("bt-back");
    if (!btn) { btn = document.createElement("button"); btn.id = "bt-back"; btn.className = "fx-btn primary"; btn.type = "button"; btn.textContent = "⚔ Вернуться в бой"; btn.onclick = () => UI.unpeek(); document.body.appendChild(btn); }
    btn.hidden = false;
    if (location.hash.slice(1) !== hash) location.hash = hash; else if (typeof rerender === "function") rerender();
  };
  // Окна «Меню» и «Настройки» приложения не должны оставаться поверх боя (13.11: «обезьяна» находила два окна сразу).
  const closeAppMenus = () => { for (const id of ["setov", "menuov", "iteminfo"]) { const el = document.getElementById(id); if (el) el.hidden = true; } if (typeof closeSheet === "function") try { closeSheet(); } catch (e) {} if (typeof closeHero === "function" && typeof heroUi !== "undefined" && heroUi) try { closeHero(); } catch (e) {} };          // 14.11: и лист справочника (#sheet) — иначе он оставался поверх боя после «Вернуться в бой»
  UI.unpeek = function () {
    closeAppMenus();
    document.body.classList.remove("bt-peek"); const btn = document.getElementById("bt-back"); if (btn) btn.hidden = true;
    if (window.NetGlue && typeof isMaster === "function" && !isMaster()) NetGlue.follow = true;          // игрок снова следит за экраном ведущего
    const back = UI.peekBack; UI.peekBack = null; if (back != null && location.hash.slice(1) !== back) location.hash = back;
    if (UI.refreshNow) try { UI.refreshNow(); } catch (e) {}
  };

  /* ===== фон по зоне ===== */
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /* ===== фон поля (22.12): земля сцены рисуется на холсте — светотень, трава, камни, трещины; один раз за бой ===== */
  // k — материал, r — палитра от тени к свету, остальное — что и сколько положить сверху. Луж, огня и прочих «правильных» клеток в фоне нет, чтобы их не путать с местностью.
  const GROUND = {
    goblin: { r: "2a2012 3a2c19 4b3a22 5d492c 6e5838", patch: "262c15 353d1e 474f29", pebble: 26, straw: 34, tuft: 30, tc: ["#5d6a2c", "#97a04e"], step: 8 },
    beast: { r: "16261a 1f3722 294829 365a33 476c3d", patch: "12211a 1a2e20 24402a", pebble: 7, tuft: 120, tc: ["#3f6e36", "#84ae58"], leaf: 34, flower: 14 },
    undead: { r: "1c1a26 272433 332f42 403b50 4e485f", patch: "1f2a22 2a382b 384836", pebble: 24, tuft: 26, tc: ["#5a5a3c", "#8f8a5a"], crack: 9, bone: 9 },
    stone: { r: "1a222a 26303a 333f4a 414e5a 50606c", stone: 82, moss: .68, pebble: 22, crack: 5, tuft: 10, tc: ["#41683a", "#79a052"] },
    desert: { r: "57452a 6d5736 846b45 997e55 ad9268", dune: 1, pebble: 14, tuft: 14, tc: ["#7c6a34", "#c3aa62"], crack: 0 },
    ice: { r: "1f384a 2b4c61 3a6279 4c7a91 6090a6", snow: .64, crack: 9, cc: "#d9eef7", pebble: 8, spark: 20 },
    cave: { r: "15191f 1f252d 2a323b 37414b 46515c", stone: 66, pebble: 26, crack: 7, moss: .82 },
    swamp: { r: "141b11 1f2918 2b3821 394a2c 495c38", patch: "101a17 172521 20332c", pebble: 5, tuft: 90, tc: ["#53702f", "#9aaa52"], leaf: 14, duck: 60 },
    crypt: { r: "181620 23202c 302c3b 3e3a4b 4d485c", slab: 1, moss: .74, crack: 7, pebble: 12, bone: 6 },
    ember: { r: "120c0c 1e1413 2b1d1b 392825 493530", stone: 58, glow: 1, pebble: 14, ash: 40 },
    lake: { r: "18272e 22353e 2e4650 3c5761 4c6871", patch: "3b382c 4c4839 5f5a47", stone: 26, round: 1, pebble: 14, tuft: 16, tc: ["#3f6f52", "#7fae74"], spark: 8 },
    forest: { r: "13241a 1b3320 264426 34562f 44683a", patch: "0f1d17 16291d 1f3825", pebble: 9, tuft: 105, tc: ["#3a6a34", "#7aa652"], leaf: 60, flower: 8, shade: 1 },
  };
  function drawGround(zone, seed, scene, cells) {
    if (typeof PX === "undefined" || !PX.ok || !PX.fbm) return null;
    const G = GROUND[scene] || GROUND[zone] || GROUND.goblin, N = 560, q = N / (cells || 7), r = mulberry(seed), P = (a, b) => a + r() * (b - a), cv = document.createElement("canvas"); cv.width = cv.height = N; const g = cv.getContext("2d");
    const lut = s => { const c = s.split(" ").map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))), o = new Uint8Array(256 * 3); for (let i = 0; i < 256; i++) { const t = i / 255 * (c.length - 1), k = Math.min(c.length - 2, t | 0), f = t - k; for (let j = 0; j < 3; j++) o[i * 3 + j] = c[k][j] + (c[k + 1][j] - c[k][j]) * f; } return o; };
    // земля считается в половинном размере и растягивается сглаженно — быстро и мягко; мелочь рисуется уже поверх в полном
    const n = N / 2, im = g.createImageData(n, n), d = im.data, A = lut(G.r), PT = G.patch && lut(G.patch), MS = G.moss && lut("1c2c1a 2c4424 42602f 5c7c3e"), SN = G.snow && lut("7fa6ba a6c6d4 cde0e9 e8f3f7"), HOT = G.glow && lut("3a120a 8a2a0e d85a1c ffab4a");
    const f = PX.fbm(n, n, 70, 5, r), m = PX.fbm(n, n, 58, 3, r), z = PX.fbm(n, n, 5, 2, r), S = G.stone ? PX.stones(n, n, G.stone / 2, r, G.round ? .6 : .82) : null, h = q / 2, off = Array.from({ length: 24 }, () => r());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, mv = m[Math.max(0, Math.min(n - 1, y + ((z[i] - .5) * 5 + (f[(i + 97) % (n * n)] - .5) * 44) | 0)) * n + Math.max(0, Math.min(n - 1, x + ((f[i] - .5) * 52) | 0))]; let t = .2 + f[i] * .5 + (z[i] - .5) * .16, L = A;
      if (G.dune) t = .5 + Math.sin((y + x * .3 + f[i] * 95) * .16) * .16 + (f[i] - .5) * .34 + (z[i] - .5) * .1;
      if (S) { const e = S.e[i], l = S.dx[i] + S.dy[i], b = S.b[S.id[i]]; if (G.round) t = .38 + b * .16 - l * .3 + (f[i] - .5) * .3 + (z[i] - .5) * .16 - (e < 2.6 ? .24 : 0); else { t = .26 + b * .22 + (f[i] - .5) * .34 + (z[i] - .5) * .2 - l * .16; if (e < 1.3) t = .03; else if (e < 3) t += l < 0 ? .13 : -.12; } if (HOT && e < 5) { const w = mv * 1.5 - .5; if (w > 0) { if (e < 1.5) { L = HOT; t = .15 + w * .8; } else t += w * .16 * (1 - e / 5); } } }
      if (G.slab) { const cy = Math.floor(y / h), two = off[(cy * 5) % 24] < .5, w = two ? h : h * 1.5, X = x + off[cy % 24] * h * (two ? 0 : 1.5), cx = Math.floor(X / w), u = X - cx * w, v = y - cy * h, b = off[(cx * 7 + cy * 11) % 24]; t = .28 + b * .2 + (f[i] - .5) * .3 + (z[i] - .5) * .22; if (u < 1 || v < 1) t = .02; else if (u < 2.4 || v < 2.4) t += .15; else if (u > w - 1.6 || v > h - 1.6) t -= .15; }
      const c = Math.max(0, Math.min(255, t * 255 | 0)) * 3, j = i * 4; let R = L[c], Gg = L[c + 1], Bb = L[c + 2];
      const mix = (T, k, a) => { const s = Math.max(0, Math.min(255, k * 255 | 0)) * 3; a = Math.max(0, Math.min(1, a)); R += (T[s] - R) * a; Gg += (T[s + 1] - Gg) * a; Bb += (T[s + 2] - Bb) * a; };
      if (PT && mv > .52) mix(PT, .1 + f[i] * .8 + (z[i] - .5) * .3, (mv - .52 + (z[i] - .5) * .1) * 5);
      if (MS) { const w = mv - G.moss + (S && S.e[i] < 6 ? .07 * (1 - S.e[i] / 6) : 0) + (z[i] - .5) * .05; if (w > 0) mix(MS, .1 + f[i] * .3 + z[i] * .45, Math.min(.5, w * 6)); }
      if (SN && mv > G.snow) mix(SN, .1 + (mv - G.snow) * 1.9 + (z[i] - .5) * .25, Math.min(.7, (mv - G.snow + (z[i] - .5) * .03) * 4.5));
      const dx = x / n - .5, dy = y / n - .46, k = 1.13 - (dx * dx + dy * dy) * 1.15; d[j] = R * k; d[j + 1] = Gg * k; d[j + 2] = Bb * k; d[j + 3] = 255;
    }
    const half = document.createElement("canvas"); half.width = half.height = n; half.getContext("2d").putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(half, 0, 0, N, N);
    g.lineCap = "round"; g.lineJoin = "round"; const line = (pts, c, w, a) => { g.strokeStyle = c; g.lineWidth = w; g.globalAlpha = a; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); g.globalAlpha = 1; };
    const many = (k, fn) => { for (let i = 0; i < (k || 0); i++) fn(P(8, N - 8), P(8, N - 8), i); };
    if (G.shade) many(9, (x, y) => { const R = P(50, 110), s = g.createRadialGradient(x, y, 0, x, y, R); s.addColorStop(0, "rgba(6,14,8,.34)"); s.addColorStop(1, "rgba(6,14,8,0)"); g.fillStyle = s; g.fillRect(x - R, y - R, R * 2, R * 2); });
    many(G.crack, (x, y) => { const p = [[x, y]]; let a = P(0, 6.28); for (let k = 0; k < P(5, 9); k++) { a += P(-.7, .7); x += Math.cos(a) * P(7, 14); y += Math.sin(a) * P(7, 14); p.push([x, y]); } line(p.map(v => [v[0] + 1.4, v[1] + 1.4]), G.cc ? "#12303f" : "#fff", 1.2, G.cc ? .35 : .1); line(p, G.cc || "#08070a", G.cc ? 1.5 : 1.9, G.cc ? .5 : .55); if (p[3]) line([p[2], [p[2][0] + P(-16, 16), p[2][1] + P(8, 18)]], G.cc || "#08070a", 1.2, .42); });
    many(G.step, (x, y) => { g.fillStyle = "#130d06"; g.globalAlpha = .2; for (const s of [0, 1]) { g.beginPath(); g.ellipse(x + s * 11, y + s * 13, 3.4, 5.6, .5, 0, 7); g.fill(); } g.globalAlpha = 1; });
    many(G.duck, (x, y) => { if (r() < .4) return; g.fillStyle = r() < .5 ? "#6f8f3e" : "#4f7434"; g.globalAlpha = .45; g.beginPath(); g.ellipse(x, y, P(1.4, 2.8), P(1, 1.9), P(0, 3), 0, 7); g.fill(); g.globalAlpha = 1; });
    many(G.ash, (x, y) => { g.fillStyle = r() < .3 ? "#ff9a4a" : "#8a7a70"; g.globalAlpha = P(.25, .6); g.beginPath(); g.arc(x, y, P(.7, 1.7), 0, 7); g.fill(); g.globalAlpha = 1; });
    many(G.pebble, (x, y) => { const R = P(2, 5.4), c = A, k = 3 * 214, e = 3 * 80; g.fillStyle = "rgba(0,0,0,.36)"; g.beginPath(); g.ellipse(x + 1.4, y + R * .55, R * 1.12, R * .7, 0, 0, 7); g.fill(); const s = g.createRadialGradient(x - R * .4, y - R * .4, 0, x, y, R * 1.2); s.addColorStop(0, `rgb(${Math.min(255, c[k] * 1.5)},${Math.min(255, c[k + 1] * 1.5)},${Math.min(255, c[k + 2] * 1.5)})`); s.addColorStop(1, `rgb(${c[e]},${c[e + 1]},${c[e + 2]})`); g.fillStyle = s; g.beginPath(); g.ellipse(x, y, R, R * .74, P(-.4, .4), 0, 7); g.fill(); });
    many(G.straw, (x, y) => { const a = P(0, 3.14), l = P(5, 11), u = Math.cos(a) * l, v = Math.sin(a) * l * .7; line([[x - u, y - v + 1.5], [x + u, y + v + 1.5]], "#000", 1.6, .25); line([[x - u, y - v], [x + u, y + v]], r() < .5 ? "#c9ab5c" : "#a4884a", 1.5, .7); });
    many(G.bone, (x, y) => { const a = P(0, 3.14), l = P(5, 9), u = Math.cos(a) * l, v = Math.sin(a) * l; line([[x - u, y - v + 1.6], [x + u, y + v + 1.6]], "#000", 3, .3); line([[x - u, y - v], [x + u, y + v]], "#b9ad94", 2.6, .55); g.fillStyle = "#cbbfa6"; g.globalAlpha = .6; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + u * s, y + v * s, 2.3, 0, 7); g.fill(); } g.globalAlpha = 1; });
    many(G.leaf, (x, y) => { const c = ["#7f9a3e", "#a5823a", "#5f8a3e", "#8a5a30"][Math.floor(r() * 4)], a = P(0, 6.28), s = P(3, 5.4); g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = .28; g.fillStyle = "#000"; g.beginPath(); g.ellipse(1, 1.6, s, s * .5, 0, 0, 7); g.fill(); g.globalAlpha = .72; g.fillStyle = c; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * .8, s, 0); g.quadraticCurveTo(0, s * .8, -s, 0); g.fill(); g.globalAlpha = .35; g.strokeStyle = "#1a1608"; g.lineWidth = .8; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); g.restore(); });
    many(G.tuft, (x, y) => { const k = 3 + Math.floor(r() * 4), hh = P(6, 13), al = P(.45, .85); g.fillStyle = "rgba(0,0,0,.16)"; g.beginPath(); g.ellipse(x, y, k * 1.6, 2.2, 0, 0, 7); g.fill(); g.globalAlpha = al; for (let i = 0; i < k; i++) { const u = x + (i - (k - 1) / 2) * 2.2, l = (i - (k - 1) / 2) * 1.7 + P(-1.5, 1.5), H = hh * P(.65, 1); const s = g.createLinearGradient(0, y, 0, y - H); s.addColorStop(0, G.tc[0]); s.addColorStop(1, G.tc[1]); g.strokeStyle = s; g.lineWidth = 1.5; g.beginPath(); g.moveTo(u, y); g.quadraticCurveTo(u + l * .2, y - H * .6, u + l, y - H); g.stroke(); } g.globalAlpha = 1; });
    many(G.flower, (x, y) => { const c = ["#efe7cf", "#e9cf72", "#bda6e2"][Math.floor(r() * 3)]; g.globalAlpha = .8; g.fillStyle = c; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.257) * 1.9, y + Math.sin(k * 1.257) * 1.9, 1.35, 0, 7); g.fill(); } g.fillStyle = "#c98a2a"; g.beginPath(); g.arc(x, y, 1.1, 0, 7); g.fill(); g.globalAlpha = 1; });
    many(G.spark, (x, y) => { line([[x - 3, y], [x + 3, y]], "#eefaff", 1, .6); line([[x, y - 3], [x, y + 3]], "#eefaff", 1, .6); });
    for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) if ((x + y) % 2) { g.fillStyle = "rgba(0,0,0,.075)"; g.fillRect(x * q, y * q, q, q); }          // еле заметная «шахматка» — клетки считаются на глаз
    cv.setAttribute("aria-hidden", "true"); return cv;
  }
  // Прежний фон схемой — запасной, если холст недоступен
  function bgSvg(zone, seed, scene) {
    const z = D.zones[zone] || D.zones.goblin, sc = scene && D.scenes && D.scenes[scene], c = sc ? { base: sc.base, base2: sc.base2, dots: sc.dots, tufts: sc.tufts } : z.bg, r = mulberry(seed), N = 700, out = [];
    const P = (a, b) => a + r() * (b - a);
    out.push(`<defs><radialGradient id="bgg" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="${c.base}"/><stop offset="1" stop-color="${c.base2}"/></radialGradient></defs><rect width="${N}" height="${N}" fill="url(#bgg)"/>`);
    const dot = () => c.dots[Math.floor(r() * c.dots.length)];
    for (let i = 0; i < 46; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(14, 60)}" ry="${P(8, 30)}" fill="${dot()}" opacity="${P(.12, .3)}"/>`);
    for (let i = 0; i < 70; i++) { const x = P(0, N), y = P(0, N), h = P(5, 13); out.push(`<path d="M${x} ${y} l${P(-3, 3)} ${-h} M${x + 3} ${y} l${P(-3, 3)} ${-h * .8} M${x - 3} ${y} l${P(-3, 3)} ${-h * .7}" stroke="${c.tufts}" stroke-width="1.6" opacity="${P(.3, .65)}" fill="none" stroke-linecap="round"/>`); }
    if (sc) {          // украшения сцены по месту боя
      if (scene === "cave") { for (let i = 0; i < 16; i++) { const x = P(0, N), w = P(14, 34), h = P(26, 70); out.push(`<path d="M${x - w / 2} 0 L${x} ${h} L${x + w / 2} 0Z" fill="#1a2028" opacity="${P(.35, .6)}"/>`); } for (let i = 0; i < 12; i++) { let x = P(0, N), y = P(0, N), d = `M${x} ${y}`; for (let k = 0; k < 4; k++) { x += P(-26, 26); y += P(8, 30); d += ` L${x} ${y}`; } out.push(`<path d="${d}" stroke="#0e1318" stroke-width="2.2" fill="none" opacity=".5"/>`); } }
      else if (scene === "forest") { for (let i = 0; i < 10; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(50, 120)}" ry="${P(30, 70)}" fill="#0c1a0a" opacity="${P(.12, .26)}"/>`); for (let i = 0; i < 60; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(5, 9)}" ry="${P(3, 5)}" fill="${["#7a9a3a", "#a8863a", "#5a8a3a", "#8a5a2a"][Math.floor(r() * 4)]}" opacity="${P(.25, .6)}" transform="rotate(${P(0, 180)} ${N / 2} ${N / 2})"/>`); }
      else if (scene === "swamp") { for (let i = 0; i < 14; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(30, 90)}" ry="${P(16, 40)}" fill="#1c3a30" opacity="${P(.3, .55)}"/>`); for (let i = 0; i < 10; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(60, 140)}" ry="${P(20, 40)}" fill="#a8c8b0" opacity="${P(.05, .12)}"/>`); }
      else if (scene === "crypt") { for (let y = 0; y < N; y += 70) out.push(`<path d="M0 ${y} H${N}" stroke="#14121c" stroke-width="2" opacity=".45"/>`); for (let x = 0; x < N; x += 70) out.push(`<path d="M${x} 0 V${N}" stroke="#14121c" stroke-width="2" opacity=".35"/>`); for (let i = 0; i < 20; i++) out.push(`<circle cx="${P(0, N)}" cy="${P(0, N)}" r="${P(1.5, 4)}" fill="#9a96b0" opacity=".25"/>`); }
      else if (scene === "ember") { for (let i = 0; i < 16; i++) { let x = P(0, N), y = P(0, N), d = `M${x} ${y}`; for (let k = 0; k < 5; k++) { x += P(-30, 30); y += P(10, 34); d += ` L${x} ${y}`; } out.push(`<path d="${d}" stroke="#ff7a2a" stroke-width="2.6" fill="none" opacity="${P(.35, .7)}"/>`); } for (let i = 0; i < 30; i++) out.push(`<circle cx="${P(0, N)}" cy="${P(0, N)}" r="${P(1.5, 3.5)}" fill="#ffb060" opacity="${P(.25, .6)}"/>`); }
      else if (scene === "lake") { for (let i = 0; i < 18; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(30, 90)}" ry="${P(8, 20)}" fill="none" stroke="#9ac4d8" stroke-width="2" opacity="${P(.12, .3)}"/>`); }
    }
    if (zone === "goblin") for (let i = 0; i < 16; i++) { const x = P(20, N - 20), y = P(20, N - 20); out.push(`<path d="M${x} ${y} l14 3 M${x + 2} ${y + 6} l14 3" stroke="#d6c28a" stroke-width="1.6" opacity=".45" stroke-linecap="round"/>`); out.push(`<ellipse cx="${x}" cy="${y}" rx="5" ry="3" fill="#2a2010" opacity=".35"/>`); }
    if (zone === "beast") for (let i = 0; i < 40; i++) out.push(`<ellipse cx="${P(0, N)}" cy="${P(0, N)}" rx="${P(5, 9)}" ry="${P(3, 5)}" fill="${["#7a9a3a", "#a8863a", "#5a8a3a", "#8a5a2a"][Math.floor(r() * 4)]}" opacity="${P(.25, .6)}" transform="rotate(${P(0, 180)} ${N / 2} ${N / 2})"/>`);
    if (zone === "undead") { for (let i = 0; i < 14; i++) { let x = P(0, N), y = P(0, N), d = `M${x} ${y}`; for (let k = 0; k < 4; k++) { x += P(-30, 30); y += P(10, 34); d += ` L${x} ${y}`; } out.push(`<path d="${d}" stroke="#14121c" stroke-width="2.4" fill="none" opacity=".55"/>`); } for (let i = 0; i < 9; i++) out.push(`<path d="M${P(0, N)} ${P(0, N)} l${P(10, 22)} ${P(-8, 8)}" stroke="#d6ccb4" stroke-width="3.5" stroke-linecap="round" opacity=".28"/>`); }
    if (zone === "stone") { for (let i = 0; i < 14; i++) { let x = P(0, N), y = P(0, N), d = `M${x} ${y}`; for (let k = 0; k < 4; k++) { x += P(-26, 26); y += P(8, 30); d += ` L${x} ${y}`; } out.push(`<path d="${d}" stroke="#12181e" stroke-width="2.2" fill="none" opacity=".5"/>`); } for (let i = 0; i < 40; i++) out.push(`<circle cx="${P(0, N)}" cy="${P(0, N)}" r="${P(2, 6)}" fill="${["#7c8ea0", "#5a6a78", "#9ab0c4"][Math.floor(r() * 3)]}" opacity="${P(.25, .55)}"/>`); for (let i = 0; i < 8; i++) out.push(`<circle cx="${P(0, N)}" cy="${P(0, N)}" r="${P(1.2, 2.2)}" fill="#8fe6f2" opacity=".6"/>`); }
    return `<svg viewBox="0 0 ${N} ${N}" preserveAspectRatio="none" aria-hidden="true">${out.join("")}</svg>`;
  }

  /* ===== сборка ===== */
  UI.open = function () {
    if (UI.active) return;
    root = document.createElement("div"); root.id = "battle"; root.className = "bt-root"; root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Бой");
    root.innerHTML = `<div class="bt-top"><div class="bt-round"><small>Раунд</small><b>1</b></div><div class="bt-order" aria-label="Порядок ходов"></div>
        <button class="bt-iconbtn" data-bt="menu" aria-label="Меню боя">${ico("menu")}</button></div>
      <div class="bt-banner" aria-live="polite"></div>
      <div class="bt-boardwrap"><div class="bt-board"><div class="bt-bg"></div><div class="bt-cells"></div><div class="bt-zonelay"></div><div class="bt-objs"></div><canvas class="bt-shadow" aria-hidden="true"></canvas><div class="bt-tokens"></div><div class="bt-marks"></div><svg class="bt-pathsvg" aria-hidden="true"></svg><div class="bt-fx"></div></div>
        <div class="bt-zone"></div><div class="bt-toast" hidden></div></div>
      <div class="bt-panel"></div><div class="bt-modal" hidden></div>`;
    closeAppMenus();
    if (!document.getElementById("bt-defs")) document.body.insertAdjacentHTML("beforeend", `<svg id="bt-defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${D.TER_DEFS}</defs></svg>`);          // общие градиенты рисунков местности
    document.body.appendChild(root); document.body.classList.add("forge-open", "bt-active"); if (window.Sfx) Sfx.setMusic("battle");
    board = root.querySelector(".bt-board");
    UI.active = true; UI.mode = "idle"; UI.hl = new Map(); UI.pick = null; UI.busy = false; UI.turnUnit = null; UI.built = false; UI.cat = null;
    window.addEventListener("resize", fit); fit();
    root.addEventListener("click", onClick);
    board.addEventListener("pointerdown", onHoldDown); board.addEventListener("pointermove", onHoldMove); board.addEventListener("pointerup", onHoldUp); board.addEventListener("pointercancel", onHoldUp);
    board.addEventListener("contextmenu", e => e.preventDefault());
    // Кнопка «Назад» не выходит из боя: отменяет текущий шаг или открывает меню боя.
    try { history.pushState({ btBattle: 1 }, ""); UI._pushed = true; } catch (e) { UI._pushed = false; }
    window.addEventListener("popstate", onPop);
  };
  function onPop() {
    if (!UI.active) return;
    UI._pushed = false;
    try { history.pushState({ btBattle: 1 }, ""); UI._pushed = true; } catch (e) {}
    if (UI.onBack) UI.onBack();
  }
  // Портрет не загрузился (слабая связь, обновление файлов): одна повторная попытка, затем силуэт по типу — пустой квадрат не остаётся.
  document.addEventListener("error", e => {
    const im = e.target; if (!im || im.tagName !== "IMG" || !/assets\/monsters\//.test(im.getAttribute("src") || "")) return;
    const src = im.getAttribute("src");
    if (!im.dataset.retry) { im.dataset.retry = "1"; setTimeout(() => { im.src = src.split("?")[0] + "?r=" + Date.now(); }, 600); return; }
    if (im.dataset.retry === "1") { im.dataset.retry = "2"; const m = /monsters\/(.+?)-(face|full)\./.exec(src), mon = m && window.MONSTERS && MONSTERS.find(x => x.id === m[1]); im.src = "assets/monsters/ph-" + ((mon && mon.ph) || (mon && /Нежить|нежить/.test(mon.type || "") ? "undead" : "beast")) + "-" + (m ? m[2] : "face") + ".svg"; }
  }, true);
  UI.close = function () {
    if (!UI.active) return;
    window.removeEventListener("resize", fit); window.removeEventListener("popstate", onPop);
    if (UI._pushed) { UI._pushed = false; try { history.back(); } catch (e) {} }
    document.body.classList.remove("bt-peek"); { const bb = document.getElementById("bt-back"); if (bb) bb.hidden = true; }
    if (root) root.remove(); root = null; board = null; cellEls = []; tokenEls = new Map(); UI.active = false; UI.built = false; if (B.Top) B.Top.clear();
    document.body.classList.remove("forge-open", "bt-active"); if (window.Sfx) Sfx.setMusic(null);
  };
  function fit() {
    if (!root) return;
    const h = sel => { const e = root.querySelector(sel); return e ? e.offsetHeight : 0; };
    const topH = (h(".bt-top") || 56) + (h(".bt-banner") || 26) + 24, panelMin = innerHeight < 700 ? 240 : 270;
    const side = innerWidth >= 760 && innerWidth > innerHeight;                      // альбомный режим: панель рядом с полем
    const size = side ? Math.max(210, Math.min(innerWidth - 400 - 24, innerHeight - topH - 8, 640)) : Math.max(210, Math.min(innerWidth - 10, innerHeight - topH - panelMin, 560));
    const N = B.W; cell = Math.floor(size / N); const wpx = cell * N;
    root.style.setProperty("--cell", cell + "px"); root.style.setProperty("--bw", wpx + "px"); root.style.setProperty("--n", N);
    if (UI.built) UI.refresh();
  }
  function build(S) {
    fit();                                                                           // размер поля (7×7 или 10×10) мог измениться
    const bg = root.querySelector(".bt-bg"); S.bgSeed = S.bgSeed || Math.floor(Math.random() * 1e9);
    { const cv = drawGround(S.zone, S.bgSeed, S.scene, B.W); if (cv) bg.replaceChildren(cv); else bg.innerHTML = bgSvg(S.zone, S.bgSeed, S.scene); }
    const have = S.scene ? 0 : (D.bgImages || {})[S.zone] || 0; if (have) { const n = 1 + (S.bgSeed % have), im = new Image(), src = `assets/bg/${S.zone}-${n}.webp`; im.onload = () => { bg.style.backgroundImage = `url(${src})`; bg.style.backgroundSize = "cover"; bg.style.backgroundPosition = "center"; const sv = bg.querySelector("svg, canvas"); if (sv) sv.style.opacity = "0"; }; im.src = src; }          // нарисованный фон поля (assets/bg/<зона>-1..3.webp), если файл есть; иначе рисуется схемой
    root.querySelector(".bt-zone").textContent = (S.scene && D.scenes[S.scene] ? D.scenes[S.scene].name : (D.zones[S.zone] || {}).name) || "";
    root.dataset.zone = S.zone; root.classList.toggle("dark", !!S.dark && !S.torch);
    const cells = root.querySelector(".bt-cells"); cells.innerHTML = ""; cellEls = [];
    for (let y = 0; y < B.H; y++) { cellEls[y] = []; for (let x = 0; x < B.W; x++) { const c = document.createElement("div"); c.className = "bt-cell"; c.dataset.x = x; c.dataset.y = y; c.dataset.t = ""; cells.appendChild(c); cellEls[y][x] = c; } }
    UI.built = true; tokenEls = new Map(); root.querySelector(".bt-tokens").innerHTML = "";
  }

  /* ===== отрисовка ===== */
  const terArt = (t, x, y) => { const a = D.SVG_ALT[t]; return a ? a[((Math.imul(x * 31 + y * 17 + 5, 2654435761) >>> 0) >>> 13) % a.length] : D.SVG[t] || ""; };
  function renderCells(S) {
    const vis = S.phase === "fight" || S.phase === "result" ? B.visionCells() : null;
    for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) {
      const el = cellEls[y][x], t = S.cells[y][x] || "";
      const nb = (dx, dy) => ((S.cells[y + dy] || [])[x + dx] || "") === t, pool = t && D.POOL[t], top = figsOn(), join = pool || (top && B.Top.JOIN.has(t)), tk = (top ? "^" + cell : "") + (join ? t + [-1, 0, 1].map(v => [-1, 0, 1].map(u => +nb(u, v)).join("")).join("") : t);          // лужи, пятна и стены сливаются с соседними клетками
      if (el.dataset.k !== tk) { el.dataset.k = tk; el.dataset.t = t; if (!t || !top || !B.Top.cell(el, t, x, y, nb, cell)) el.innerHTML = t ? `<svg class="bt-ter t-${t}" viewBox="0 0 100 100" aria-hidden="true">${pool ? D.pool(t, x, y, nb) : terArt(t, x, y)}</svg>` : ""; }
      const classes = (UI.hl.get(x + "," + y) || []).slice(); if (vis && !vis.has(x + "," + y)) classes.push("fogged"); const key = classes.join(" ");
      if (el.dataset.h !== key) { el.dataset.h = key; el.className = "bt-cell" + (key ? " " + key : ""); }
    }
  }
  const hpColor = f => (f > 0.6 ? "#7cc05a" : f > 0.3 ? "#e0b13c" : "#d6523f");
  function statusIcons(u) {
    const list = B.uiConds(u); if (u.dead) return "";
    const shown = list.slice(0, 4), extra = list.length - shown.length;
    return shown.map(c => `<i class="bt-st ${D.status[c.id].good ? "good" : "bad"}" data-sid="${c.id}" data-uid="${u.id}" title="${esc(D.status[c.id].name)}">${stIco(c.id)}</i>`).join("") + (extra > 0 ? `<i class="bt-st more">+${extra}</i>` : "");
  }
  // «Чутьё» волка (6 клеток) и «По следу» костяной гончей (ближайший раненый в 18 м): раненых врагов отмечает сердечком.
  function sensedWounded(S, u) {
    if (u.hp >= u.maxHp / 2) return false;
    if (B.heroes().some(h => B.alive(h) && h.pass.includes("wolf") && B.dist(h, u) <= 6)) return true;
    return B.heroes().some(h => {
      if (!B.alive(h) || !h.pass.includes("bone-hound")) return false;
      const near = B.enemiesOf(h).filter(e => e.hp < e.maxHp / 2).sort((a, b) => B.dist(h, a) - B.dist(h, b))[0];
      return near === u && B.dist(h, u) <= 12;
    });
  }
  function renderTokens(S) {
    const layer = root.querySelector(".bt-tokens"), seen = new Set();
    root.classList.toggle("noanim", !animOn());          // настройка «Анимации»: без неё эффекты состояний на фишках не показываются
    for (const u of S.units) {
      seen.add(u.id);
      let el = tokenEls.get(u.id);
      if (!el) {
        el = document.createElement("div"); el.className = "bt-token"; el.dataset.id = u.id;
        el.innerHTML = `<div class="bt-bars"><i class="hp"><b></b><b class="tmp"></b></i><i class="mp"><b></b></i></div><div class="bt-face"><img alt="" draggable="false"></div><div class="bt-stfx" aria-hidden="true"></div><div class="bt-name"></div><div class="bt-sts"></div><div class="bt-wound" hidden>${ico("heart")}</div>`;
        el.querySelector("img").src = u.face || ""; layer.appendChild(el); tokenEls.set(u.id, el);
        el.style.left = u.x * cell + "px"; el.style.top = u.y * cell + "px";
      }
      const gone = u.fled || u.escaped || (!u.alive && (u.side === "mon" || u.summon)) || (u.side === "mon" && (S.hideMons || B.isUnseen(u) || (S.phase === "fight" && !B.seenByParty(u))));
      el.hidden = gone;
      const fw = (u.w || u.size) * cell, fh = (u.h || u.size) * cell;
      el.style.width = fw + "px"; el.style.height = fh + "px"; el.style.left = u.x * cell + "px"; el.style.top = u.y * cell + "px";
      const cur = S.order[S.turn] === u.id && S.phase === "fight";
      el.className = `bt-token ${u.side}${u.size > 1 ? " big" : ""}${(u.w || u.size) !== (u.h || u.size) ? " wide" : ""}${cur ? " cur" : ""}${u.down ? " down" : ""}${u.dead ? " dead" : ""}${has(u, "hidden") ? " hidden-st" : ""}${has(u, "underground") ? " under" : ""}${u.summon ? " summon k-" + u.kind : ""}${u.spectral ? " ghost" : ""}${UI.targetIds && UI.targetIds.has(u.id) ? " target" : ""}${UI.selIds && UI.selIds.has(u.id) ? " sel" : ""}${stfxSync(el, u)}${el.classList.contains("shake") ? " shake" : ""}${el.classList.contains("lunge") ? " lunge" : ""}${el.classList.contains("dying") && !u.alive ? " dying" : ""}${figsOn() ? B.Top.sync(el, u, cell) : ""}`;          // идущие анимации удара, выпада и гибели перерисовка не обрывает
      const showHp = u.side === "hero" || S.opts.showMonHp;
      const bars = el.querySelector(".bt-bars"); bars.hidden = !showHp;
      if (showHp) {
        const f = u.maxHp ? u.hp / u.maxHp : 0, hp = bars.querySelector(".hp b"); hp.style.width = Math.round(f * 100) + "%";
        const tb = bars.querySelector(".hp b.tmp"); if (tb) tb.style.width = (u.temp > 0 && u.maxHp ? Math.max(4, Math.round(Math.min(u.temp / u.maxHp, 1) * 100)) : 0) + "%";          // временные ОЗ — светлый штрихованный отрезок (цвет ОЗ — в battle.css, 09.11)
        const mpEl = bars.querySelector(".mp"); mpEl.hidden = u.side !== "hero" || !u.maxMp; if (u.side === "hero") mpEl.querySelector("b").style.width = Math.round((u.maxMp ? u.mp / u.maxMp : 0) * 100) + "%";
        bars.title = `${u.name}: ОЗ ${u.hp}/${u.maxHp}${u.side === "hero" ? ` · мана ${u.mp}/${u.maxMp}` : ""}`;
        const tmp = u.temp > 0 ? ` +${u.temp}` : ""; bars.dataset.tmp = tmp;
      }
      el.querySelector(".bt-sts").innerHTML = statusIcons(u);
      const w = el.querySelector(".bt-wound"); w.hidden = !(u.side === "mon" && u.alive && !S.opts.showMonHp && sensedWounded(S, u));
      const nm = el.querySelector(".bt-name"); nm.textContent = u.summon ? (u.kind === "double" ? "Д" : "В" + (/\d$/.test(u.name) ? u.name.slice(-1) : "")) : u.side === "hero" ? u.name.split(" ")[0] : (/\d$/.test(u.name) ? u.name.slice(-1) : ""); nm.className = "bt-name" + (u.side === "hero" && !u.summon ? "" : " num"); nm.hidden = !nm.textContent;
    }
    for (const [id, el] of tokenEls) if (!seen.has(id)) { el.remove(); tokenEls.delete(id); }
  }
  const has = (u, id) => B.has(u, id);
  // Зоны эссенций: рой паучат (куб 3 м) и белая пыль (сфера вокруг пепельника) подсвечивают клетки на поле.
  function renderZones(S) {
    const l = root.querySelector(".bt-zonelay"); if (!l) return;
    let h = "";
    const vis = S.phase === "fight" || S.phase === "result" ? B.visionCells() : null;
    for (const z of S.zones || []) { const ow = z.owner ? B.byId(z.owner) : null; if (vis && ow && ow.side === "mon" && !B.seenByParty(ow)) continue; for (const [x, y] of B.zoneCells(z)) if (!vis || vis.has(x + "," + y)) h += `<div class="bt-zcell k-${z.kind}" style="left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px"></div>`; }          // зона невидимого монстра не показывается
    if (S.cold) {          // Ледяной грот: тёплые клетки — у горящих жаровен; горящая огромная жаровня греет всё поле
      const bb = S.bigBrazier, bigOn = bb && S.cells[bb.y][bb.x] === "bigBrazier", warm = new Set();
      for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (S.cells[y] && S.cells[y][x] === "brazierLit") for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (B.inB(x + dx, y + dy)) warm.add((x + dx) + "," + (y + dy));
      if (bigOn) h += `<div class="bt-warmall"></div>`;
      for (const k of warm) { const [x, y] = k.split(",").map(Number); h += `<div class="bt-zcell k-warm" style="left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px"></div>`; }
    }
    if (S.wind && S.wind.until >= S.round) { const ang = Math.round(Math.atan2(S.wind.dy, S.wind.dx) * 180 / Math.PI); h += `<div class="bt-wind" title="Ветер" style="--wa:${ang}deg"><i></i><b>ветер</b></div>`; }          // ветер повелителя бурь (28.11)
    if (UI.foeSight && S.phase === "fight") for (const k of B.foeSightCells()) { const [x, y] = k.split(",").map(Number); h += `<div class="bt-zcell k-foesight" style="left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px"></div>`; }
    l.innerHTML = h;
  }
  // Мягкая тень от полных укрытий и тумана: тёмный слой по клеткам (чем меньше героев видят клетку, тем гуще), размытый, чтобы края были с полутенью.
  let shadowKey = "";
  function renderShadow(S) {
    const cv = root.querySelector(".bt-shadow"); if (!cv) return;
    const lv = S.phase === "fight" || S.phase === "result" ? B.visionLevels() : null;
    const dpr = Math.min(2, window.devicePixelRatio || 1), m = 1, px = cell * (B.W + 2 * m);
    const sig = (lv ? [...lv.values()].map(v => Math.round(v * 20)).join(",") : "-") + "|" + cell + "|" + dpr;
    if (sig === shadowKey) return; shadowKey = sig;
    cv.width = Math.round(px * dpr); cv.height = Math.round(px * dpr); const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, px, px);
    if (!lv) return;
    for (let y = -m; y < B.H + m; y++) for (let x = -m; x < B.W + m; x++) {
      const v = lv.get(Math.max(0, Math.min(B.W - 1, x)) + "," + Math.max(0, Math.min(B.H - 1, y))); if (v == null || v >= 1) continue;
      const a = v <= 0 ? 0.88 : 0.1 + (1 - v) * 0.5;                                              // никто не видит — густая тень, видят не все — полутень
      c.fillStyle = `rgba(3,3,9,${a.toFixed(3)})`; c.fillRect((x + m) * cell, (y + m) * cell, cell + 0.5, cell + 0.5);
    }
  }
  function renderObjs(S) {
    const l = root.querySelector(".bt-objs"); let h = "";
    const visAll = S.phase === "fight" || S.phase === "result" ? B.visionCells() : null, seenAt = o => !visAll || visAll.has(o.x + "," + o.y);          // за полным укрытием и в тумане ничего не видно
    for (const o of S.objs) if (seenAt(o) && o.kind === "trap" && (!o.hidden || o.owner === "hero")) h += `<div class="bt-obj trap" style="left:${o.x * cell}px;top:${o.y * cell}px;width:${cell}px;height:${cell}px">${figsOn() ? B.Top.pic("trap", o.x, o.y, cell, .86) : `<svg viewBox="0 0 100 100">${D.SVG.trap}</svg>`}</div>`;
    for (const o of S.objs) if (seenAt(o) && o.kind === "find" && typeof FINDS !== "undefined" && FINDS[o.fid]) { const f = FINDS[o.fid]; const col = findKnownNow(o.fid) ? f.color : ({ herb: "#8fbf6a", mush: "#cfc6b0", stone: "#9aa7b5" }[f.kind] || "#aab"); h += `<div class="bt-obj find" style="left:${o.x * cell}px;top:${o.y * cell}px;width:${cell}px;height:${cell}px"><i>${figsOn() && B.Top.OB[f.kind] ? B.Top.pic(f.kind, o.x, o.y, cell, .9, col) : FIND_KIND[f.kind].icon(col)}</i></div>`; }          // неизвестная находка одного цвета на весь вид: по цвету не угадать
    for (const o of S.objs) if (seenAt(o) && o.kind === "illusion") h += `<div class="bt-obj illusion" title="Иллюзия «Морока»" style="left:${o.x * cell}px;top:${o.y * cell}px;width:${cell}px;height:${cell}px">${ico("eye")}</div>`;
    for (const b of S.bodies || []) if (!b.eaten && seenAt(b)) h += `<div class="bt-obj body" title="Павший: ${esc(b.name)}" style="left:${b.x * cell}px;top:${b.y * cell}px;width:${cell}px;height:${cell}px">${figsOn() ? B.Top.pic("body", b.x, b.y, cell, .62) : ico("skull")}</div>`;
    l.innerHTML = h;
    // Брошенное оружие и стрелы на земле: значки в углу клетки поверх фишек.
    const m = root.querySelector(".bt-marks"), byCell = new Map();
    for (const w of S.drops) { if (!seenAt(w)) continue; const k = w.x + "," + w.y, e = byCell.get(k) || { x: w.x, y: w.y, weapons: [], arrows: 0 }; if (w.kind === "weapon") e.weapons.push(w); else e.arrows++; byCell.set(k, e); }
    m.innerHTML = [...byCell.values()].map(e => {
      const wp = e.weapons.map(w => { const it = itemOf(w.item), hh = B.byId && B.heroes().find(u => u.hero && u.hero.id === w.hero); const tu = UI.turnUnit, can = tu && tu.hero && tu.hero.id === w.hero, here = can && tu.x === w.x && tu.y === w.y; const dim = tu && tu.hero && !can; return `<span class="mk w${can ? " can" : ""}${here ? " here" : ""}${dim ? " dim" : ""}" title="${esc((it ? it.name : "Оружие") + (hh ? " — " + hh.name : ""))} лежит на земле${can ? (here ? ": можно подобрать" : ": встаньте на клетку, чтобы подобрать") : ""}">${ico("throwing")}</span>`; }).join("");
      const ar = e.arrows ? `<span class="mk a" title="Стрелы на земле: ${e.arrows}">${ico("arrow")}<b>${e.arrows}</b></span>` : "";
      return `<div class="bt-mark" style="left:${e.x * cell}px;top:${e.y * cell}px;width:${cell}px;height:${cell}px">${wp}${ar}</div>`;
    }).join("");
  }
  const findKnownNow = fid => { try { const hs = B.heroes(); return typeof findKnown === "function" ? hs.some(h => h.hero && findKnown(h.hero, fid)) : true; } catch (e) { return true; } };
  function renderOrder(S) {
    const el = root.querySelector(".bt-order"), rd = root.querySelector(".bt-round b"); if (rd) rd.textContent = S.round;
    if (!S.order.length) { el.innerHTML = ""; return; }
    el.innerHTML = S.order.map((id, i) => {
      const u = B.byId(id); if (!u || u.fled || u.escaped || (!u.alive && (u.side === "mon" || u.summon || u.gone)) || B.isUnseen(u) || (u.side === "mon" && S.hideMons) || (u.side === "mon" && S.phase === "fight" && !B.seenByParty(u))) return "";
      const cur = i === S.turn && S.phase === "fight";
      return `<button class="bt-ord ${u.side}${cur ? " cur" : ""}${u.down ? " down" : ""}${u.summon ? " sm" : ""}${u.spectral ? " ghost" : ""}" data-bt="inspect" data-id="${u.id}" title="${esc(u.name)}"><img src="${u.face}" alt=""></button>`;
    }).join("");
    const c = el.querySelector(".cur"); if (c && c.scrollIntoView) { try { c.scrollIntoView({ inline: "center", block: "nearest" }); } catch (e) {} }
  }
  UI.refresh = function () {
    if (B.Net && B.Net.onRefresh) B.Net.onRefresh();                                  // онлайн: игрок шлёт ведущему снимок, ведущий — игрокам
    if (window.NetGlue && NetGlue.schedule) NetGlue.schedule();
    if (!UI.active || !B.S || !root) return;
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; UI.refreshNow(); });
  };
  UI.refreshNow = function () {
    const S = B.S; if (!UI.active || !S || !root) return;
    if (B.Net && B.Net.onRefresh) B.Net.onRefresh();                                  // ход игрока: снимок уходит ведущему и после перемещений, которые обновляют экран напрямую
    if (B.syncNames) B.syncNames();
    if (!UI.built) build(S);
    root.classList.toggle("dark", !!S.dark && !S.torch);
    renderCells(S); renderZones(S); renderTokens(S); renderObjs(S); renderShadow(S); renderOrder(S);
    if (UI.renderPanel) UI.renderPanel();
    UI.drawPath();
  };
  UI.setHl = function (map) { UI.hl = map || new Map(); UI.targetIds = UI.targetIds || null; if (B.S && UI.built) { renderCells(B.S); } };
  UI.hlAdd = (map, x, y, cls) => { const k = x + "," + y; const a = map.get(k) || []; if (!a.includes(cls)) a.push(cls); map.set(k, a); };
  UI.setTraj = list => { UI.traj = list && list.length ? list : null; UI.drawPath(); };
  UI.drawPath = function () {
    const svg = root && root.querySelector(".bt-pathsvg"); if (!svg) return;
    const p = UI.pathPreview, ways = UI.pathWays || [], tr = UI.traj || [];
    if ((!p || !p.length) && !ways.length && !tr.length) { svg.innerHTML = ""; return; }
    svg.setAttribute("viewBox", `0 0 ${cell * B.W} ${cell * B.W}`);
    let h = "";
    if (p && p.length) {
      const start = UI.pathStart ? [UI.pathStart] : [];
      const pts = [...start, ...p].map(([x, y]) => `${(x + 0.5) * cell},${(y + 0.5) * cell}`).join(" "), last = p[p.length - 1];
      h += `<polyline points="${pts}" fill="none" stroke="#f4d48e" stroke-width="${Math.max(3, cell * 0.08)}" stroke-dasharray="${cell * 0.12} ${cell * 0.12}" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/><circle cx="${(last[0] + 0.5) * cell}" cy="${(last[1] + 0.5) * cell}" r="${cell * 0.16}" fill="#f4d48e"/>`;
    }
    // траектория выстрела: от стрелка к цели; кружки — клетки на пути, где снаряд может кого-то задеть
    for (const sg of tr) {
      const [ax, ay] = B.center(sg.a), [bx, by] = B.center(sg.b), X = v => (v + 0.5) * cell;
      h += `<line x1="${X(ax)}" y1="${X(ay)}" x2="${X(bx)}" y2="${X(by)}" stroke="${sg.faint ? "#f08a6a" : "#ff6a4a"}" stroke-width="${Math.max(2, cell * (sg.faint ? 0.035 : 0.06))}" stroke-dasharray="${cell * 0.1} ${cell * 0.09}" stroke-linecap="round" opacity="${sg.faint ? 0.5 : 0.95}"/>`;
      if (!sg.faint) {
        h += `<circle cx="${X(bx)}" cy="${X(by)}" r="${cell * 0.12}" fill="#ff6a4a"/>`;
        for (const [cx, cy] of B.lineCells(sg.a, sg.b)) { const blk = B.occupant(cx, cy) || B.obstacleAt(cx, cy); if (blk) h += `<circle cx="${(cx + 0.5) * cell}" cy="${(cy + 0.5) * cell}" r="${cell * 0.4}" fill="none" stroke="#ffd36a" stroke-width="${Math.max(2, cell * 0.04)}" stroke-dasharray="${cell * 0.06} ${cell * 0.06}"/>`; }
      }
    }
    // путевые точки: булавки с номерами — герой обязательно пройдёт через них
    ways.forEach(([x, y], i) => { h += `<g><circle cx="${(x + 0.5) * cell}" cy="${(y + 0.5) * cell}" r="${cell * 0.24}" fill="#2a6f4a" stroke="#bff0b4" stroke-width="${Math.max(2, cell * 0.05)}"/><text x="${(x + 0.5) * cell}" y="${(y + 0.5) * cell + cell * 0.09}" text-anchor="middle" font-size="${cell * 0.28}" font-weight="700" fill="#effff0" font-family="sans-serif">${i + 1}</text></g>`; });
    svg.innerHTML = h;
  };

  /* ===== позиции клеток по касанию ===== */
  function cellAt(e) {
    const r = board.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / (r.width / B.W)), y = Math.floor((e.clientY - r.top) / (r.height / B.H));
    return B.inB(x, y) ? [x, y] : null;
  }
  // Долгое нажатие (≈0,45 с) по клетке: в выборе движения — путевая точка, в остальное время — окно с эффектами клетки (battle-menu.js).
  const HOLD_MS = 450;
  let hold = null;
  function onHoldDown(e) {
    if (!UI.active || (e.pointerType === "mouse" && e.button !== 0) || (B.Dice && B.Dice.isOpen && B.Dice.isOpen())) return;
    const c = cellAt(e); if (!c) return;
    clearTimeout(hold && hold.t);
    hold = { x: e.clientX, y: e.clientY, c, t: setTimeout(() => {
      if (!hold) return; const [cx, cy] = hold.c; hold = null; UI._noClickUntil = Date.now() + 700;
      try { if (navigator.vibrate) navigator.vibrate(16); } catch (err) {}
      if (UI.onCellHold) UI.onCellHold(cx, cy);
    }, HOLD_MS) };
  }
  // Зажатие значка состояния (на жетоне, в панели, в окне бойца) — сноска: что делает и сколько осталось.
  let stHold = null;
  document.addEventListener("pointerdown", e => {
    if (!UI.active) return; const el = e.target.closest && e.target.closest("[data-sid]"); if (!el) return;
    clearTimeout(stHold && stHold.t);
    stHold = { x: e.clientX, y: e.clientY, t: setTimeout(() => { const h = stHold; stHold = null; if (!h) return; UI._noClickUntil = Date.now() + 700; try { if (navigator.vibrate) navigator.vibrate(16); } catch (err) {}
      if (el.dataset.sid === "spotted") { UI.foeSight = true; document.body.classList.add("bt-foesight"); if (B.S) renderZones(B.S); return; }          // глаз: пока держишь — подсветка того, что видят враги
      if (UI.statusNote) UI.statusNote(el.dataset.uid, el.dataset.sid); }, HOLD_MS) };
  }, true);
  const foeSightOff = () => { if (UI.foeSight) { UI.foeSight = false; document.body.classList.remove("bt-foesight"); if (B.S) renderZones(B.S); } };
  document.addEventListener("pointerup", foeSightOff, true); document.addEventListener("pointercancel", foeSightOff, true);
  document.addEventListener("pointermove", e => { if (stHold && Math.hypot(e.clientX - stHold.x, e.clientY - stHold.y) > 10) { clearTimeout(stHold.t); stHold = null; } }, true);
  document.addEventListener("pointerup", () => { if (stHold) { clearTimeout(stHold.t); stHold = null; } }, true);
  function onHoldMove(e) { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) { clearTimeout(hold.t); hold = null; } }
  function onHoldUp() { if (hold) { clearTimeout(hold.t); hold = null; } }
  function onClick(e) {
    const t = e.target;
    if (t.closest(".bt-panel, .bt-modal, .bd-ov")) return;                         // панель и окна обрабатывает battle-menu.js
    if (UI._noClickUntil && Date.now() < UI._noClickUntil && board && board.contains(t)) { UI._noClickUntil = 0; return; }          // клик после долгого нажатия не считается
    const btn = t.closest("[data-bt]");
    if (btn) { UI.onBtn && UI.onBtn(btn.dataset.bt, btn); return; }
    if (board && board.contains(t)) { const c = cellAt(e); if (c && UI.onCell) UI.onCell(c[0], c[1], e); }
  }

  /* ===== эффекты ===== */
  const centerOf = u => ({ x: (u.x + (u.w || u.size) / 2) * cell, y: (u.y + (u.h || u.size) / 2) * cell });
  // 12.11 (автор): настройки «Анимации атак» и «Числа над бойцами» (включены, пока не выключили).
  const setOf = () => ((typeof state !== "undefined" && state && state.settings) || {});
  const animOn = () => setOf().anim !== false, numsOn = () => setOf().dmgNums !== false, figsOn = () => !!B.Top && setOf().figs !== false;          // figs — вид боя: фигурки и предметы сверху или прежние портреты
  UI.animOn = animOn; UI.numsOn = numsOn; UI.figsOn = figsOn;
  UI.figsSync = () => { if (!UI.active || !root) return; if (!figsOn() && B.Top) B.Top.off(); if (UI.built) (UI.refreshNow || UI.refresh)(); };          // вид боя переключили посреди боя
  const floatSlots = new Map();          // несколько надписей над одним бойцом подряд не накладываются: каждая следующая — выше
  function floatText(u, text, cls, big) {
    if (!UI.active || !root) return;
    const fx = root.querySelector(".bt-fx"), c = centerOf(u), el = document.createElement("span");
    el.className = "bt-float " + (cls || "") + (big ? " big" : ""); el.textContent = text;
    const now = Date.now(), k = u.id || (u.x + "," + u.y), sl = floatSlots.get(k), n = sl && now - sl.t < 700 ? sl.n + 1 : 0; floatSlots.set(k, { t: now, n });
    const fw = fx.clientWidth || B.W * cell, x = Math.max(26, Math.min(fw - 26, c.x + (n ? (n % 2 ? 14 : -14) : 0)));          // у края поля надпись не уходит за границу
    el.style.left = x + "px"; el.style.top = Math.max(4, c.y - (u.h || u.size) * cell * (/\bnum\b/.test(cls || "") ? 0.5 : 0.35) - n * (/\bnum\b/.test(cls || "") ? 22 : 17)) + "px";
    fx.appendChild(el); setTimeout(() => el.remove(), 1500);
  }
  const defer = fn => { if (B.Dice && B.Dice.isOpen && B.Dice.isOpen()) UI.pendingFx.push(fn); else fn(); };
  // Отложенные эффекты (копились, пока было открыто окно броска): если эффект вернул число — это пауза в мс до следующих (анимация удара идёт раньше числа урона).
  UI.flushFx = () => { const l = UI.pendingFx.splice(0); let wait = 0; l.forEach(f => { const run = () => { try { return f(); } catch (e) {} }; if (wait) setTimeout(run, wait); else { const r = run(); if (typeof r === "number") wait += r; } }); };
  UI.fxHit = (u, n, dt, crit) => defer(() => {
    if (numsOn()) floatText(u, "−" + n, "num dmg dt-" + dt, crit);
    if (B.Top) B.Top.hit(u); const el = tokenEls.get(u.id); if (el) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); setTimeout(() => el.classList.remove("shake"), 420); }
    UI.refresh();
  });
  UI.fxHeal = (u, n) => defer(() => { if (numsOn()) floatText(u, "+" + n, "num heal"); UI.refresh(); });
  UI.fxMana = (u, n) => defer(() => { if (numsOn() && n) floatText(u, (n > 0 ? "+" : "−") + Math.abs(n), "num mana" + (n < 0 ? " spent" : "")); UI.refresh(); });          // мана: синие числа
  UI.fxText = (u, text, cls) => defer(() => { if (cls === "miss" && B.Top) B.Top.block(u); floatText(u, text, cls || ""); });
  UI.fxDeath = u => defer(() => { const el = tokenEls.get(u.id); if (el) el.classList.add("dying"); floatText(u, u.side === "mon" ? "повержен" : "погиб", "dmg", true); setTimeout(() => UI.refresh(), 450); });
  UI.fxEscape = u => defer(() => { floatText(u, "уходит", "good"); UI.refresh(); });
  // Минимальный эффект способности монстра: кольцо вокруг колдующего, кольца на целях и подпись с названием.
  UI.fxAbility = (u, name, targets) => defer(() => {
    const fx = root && root.querySelector(".bt-fx"); if (!fx) return;
    const mk = (t, cls) => { const el = document.createElement("div"); el.className = cls; el.style.cssText = `left:${t.x * cell}px;top:${t.y * cell}px;width:${(t.w || t.size || 1) * cell}px;height:${(t.h || t.size || 1) * cell}px`; fx.appendChild(el); setTimeout(() => el.remove(), 1200); };
    const unseen = u.side === "mon" && B.S && B.S.phase === "fight" && !B.seenByParty(u);          // невидимый монстр: ни вспышки на его клетке, ни названия
    if (!unseen) mk(u, "bt-cast"); for (const t of targets || []) if (t && t.id !== u.id && (!unseen || B.seenByParty(t) || t.side === "hero")) mk(t, "bt-cast tgt");
    if (!unseen && B.Top) B.Top.act(u, (targets || []).find(t => t && t.id !== u.id && (B.seenByParty(t) || t.side === "hero")), { cast: true });
    UI.banner(unseen ? "Враг во мраке применяет способность" : `${u.name}: ${name}`, 1500);
  });
  UI.fxCube = (ax, ay, size) => defer(() => {
    const fx = root.querySelector(".bt-fx"), el = document.createElement("div"); el.className = "bt-cube"; el.style.cssText = `left:${ax * cell}px;top:${ay * cell}px;width:${size * cell}px;height:${size * cell}px`;
    fx.appendChild(el); setTimeout(() => el.remove(), 900);
  });
  UI.banner = function (text, ms = 1600) {
    if (!UI.active || !root) return; const b = root.querySelector(".bt-banner"); b.textContent = text; b.classList.add("on");
    clearTimeout(UI._bt); UI._bt = setTimeout(() => b.classList.remove("on"), ms);
  };
  UI.toast = function (msg) {
    if (!UI.active || !root) return; const t = root.querySelector(".bt-toast"); t.textContent = msg; t.hidden = false; t.classList.remove("show"); void t.offsetWidth; t.classList.add("show");
    clearTimeout(UI._tt); UI._tt = setTimeout(() => { t.hidden = true; }, 2300);
  };
  UI.animMove = async function (u, from, to) {
    if (!UI.active || B.cfg.fast) return;
    UI.refreshNow(); await sleep(150);
  };
  /* ===== анимации состояний на фишке (13.11, автор) =====
     Частые состояния видны на самой фишке: отравление — зелёные вспышки и потёки, кровотечение — капли крови, горение — язычки огня, оглушение — звёзды над головой,
     сбит с ног — фишка лежит на боку, страх — дрожь, холод — иней, хватка и путы — кольцо цепи, промок — капли, слепота — повязка, сон — «z», слабость — тёмная дымка.
     У каждого вида свой слой и своя область фишки, вспышки разнесены по времени — несколько состояний сразу не мешают друг другу. */
  const STFX = { poisoned: "poison", bleeding: "bleed", burning: "burn", prone: "prone", stunned: "stun", shaken: "stun", quaked: "stun", paralyzed: "stun", frightened: "fear",
    slowed: "cold", iced: "cold", chilled: "cold", frostbite: "cold", grappled: "held", restrained: "held", pinned: "held", trapped: "held", chained: "held", sunk: "held", mired: "held", spearstop: "held", coiled: "held",
    wet: "wet", blinded: "blind", dazzled: "blind", buried: "blind", sleepy: "sleep", unconscious: "sleep", stable: "sleep", weakened: "weak", cursed: "weak", noheal: "weak", dodging: "guard", fistblock: "guard", bastion: "guard", moonguard: "guard", curled: "guard" };
  const STFX_ORDER = ["guard", "weak", "cold", "wet", "poison", "bleed", "burn", "blind", "held", "stun", "sleep"];          // порядок слоёв снизу вверх
  const STFX_HTML = {
    guard: `<i class="sf sf-guard"><u></u></i>`,          // оборона: в виде «портреты» — кольцо щита, у фигурок — своя стойка (battle-top.js)
    poison: `<i class="sf sf-poison"><u></u><b class="d1"></b><b class="d2"></b><b class="d3"></b></i>`,
    bleed: `<i class="sf sf-bleed"><u></u><b class="d1"></b><b class="d2"></b><b class="d3"></b></i>`,
    burn: `<i class="sf sf-burn"><u></u><b class="d1"></b><b class="d2"></b><b class="d3"></b></i>`,
    cold: `<i class="sf sf-cold"><u></u><b class="d1"></b><b class="d2"></b></i>`,
    wet: `<i class="sf sf-wet"><b class="d1"></b><b class="d2"></b><b class="d3"></b></i>`,
    weak: `<i class="sf sf-weak"><u></u></i>`,
    blind: `<i class="sf sf-blind"><u></u></i>`,
    held: `<i class="sf sf-held"><u></u></i>`,
    stun: `<i class="sf sf-stun"><b class="d1">✦</b><b class="d2">✦</b><b class="d3">✦</b></i>`,
    sleep: `<i class="sf sf-sleep"><b class="d1">z</b><b class="d2">z</b></i>`,
  };
  UI.statusFxKinds = u => { const ks = new Set(); for (const c of u.conds || []) { const k = c.id === "stunned" && c.data && c.data.sleep ? "sleep" : STFX[c.id]; if (k) ks.add(k); } return ks; };
  // Обновляет слой эффектов фишки (только когда набор состояний изменился — чтобы анимации не начинались заново при каждой перерисовке) и возвращает классы для самой фишки.
  function stfxSync(el, u) {
    const lay = el.querySelector(".bt-stfx"); if (!lay) return "";
    const ks = u.alive && !u.dead ? UI.statusFxKinds(u) : new Set(), list = STFX_ORDER.filter(k => ks.has(k)), sig = list.join(",");
    if (lay.dataset.sig !== sig) { lay.dataset.sig = sig; lay.innerHTML = list.map(k => STFX_HTML[k]).join(""); }
    return (ks.has("prone") && !u.down ? " sfx-prone" : "") + (ks.has("fear") ? " sfx-fear" : "") + (ks.has("sleep") && !u.down ? " sfx-sleep" : "");
  }

  /* ===== анимации атак (12.11, автор): короткая вспышка на поле — своя для вида оружия и для монстров (клыки, когти, замах), взрыв, магия ===== */
  const W_STYLE = { sword: "slash", greatsword: "sweep", axe: "chop", greataxe: "chop", dagger: "stab", rapier: "thrust", spear: "thrust", pike: "thrust", mace: "blunt", warhammer: "blunt", staff: "blunt", wand: "blunt",
    gloves: "punch", "tower-shield": "blunt", shield: "blunt", morningstar: "chain", flail: "chain" };
  const EL_DT = ["fire", "cold", "poison", "lightning", "thunder", "necrotic", "radiant", "psychic", "acid", "earth"];
  function strikeStyle(att, atk) {
    if (!atk) return "blunt";
    if (atk.magic || atk.dt === "arcane") return "magic";
    if (atk.kind === "ranged") return EL_DT.includes(atk.dt) ? "el-" + atk.dt : atk.tdagger || (atk.thrown && atk.w && atk.w.id === "dagger") ? "knife" : "arrow";
    if (EL_DT.includes(atk.dt) && !(atk.w && W_STYLE[atk.w.id])) return "el-" + atk.dt;
    if (atk.id === "fist") return "punch";
    if (atk.id === "torchhit") return "el-fire";
    if (atk.w && W_STYLE[atk.w.id]) return W_STYLE[atk.w.id];
    const n = String(atk.n || "").toLowerCase();
    if (/укус|клык|челюст|жвал|пасть|зуб|грыз/.test(n)) return "bite";
    if (/когт|лап|цап|рва/.test(n)) return "claws";
    if (/жал|рог|бод|клюв|игл|шип|копь|пик|укол|рапир|кинжал|нож|стрел/.test(n)) return "thrust";
    if (/цеп|кнут|хлёст|хлыст|хвост/.test(n)) return "chain";
    if (/топор|секир|алебард|коса|серп|тесак/.test(n)) return "chop";
    if (/меч|сабл|клин|ятаган|лезв/.test(n)) return "slash";
    if (/дубин|молот|кулак|таран|булав|щит|камн|удар|топот|лоб/.test(n)) return "blunt";
    const beast = att && att.mon && typeof monCat === "function" && ["beast", "monster"].includes(monCat(att.mon));
    return atk.dt === "slash" ? (beast ? "claws" : "slash") : atk.dt === "pierce" ? (beast ? "bite" : "thrust") : "blunt";
  }
  UI.strikeStyle = strikeStyle;
  const P = (d, cls) => `<path class="${cls || "d"}" pathLength="100" d="${d}"/>`;
  const STRIKE_SVG = {
    slash: P("M14 80 Q46 4 88 28"),
    sweep: P("M4 62 Q50 -6 96 62", "d w"),
    chop: P("M74 6 Q18 38 38 94", "d w"),
    stab: P("M6 44 L58 44") + P("M14 60 L66 60", "d d2"),
    thrust: P("M-18 50 L56 50", "d w") + `<path class="tip" d="M52 38 L78 50 L52 62 Z"/>`,
    blunt: `<circle class="ring" cx="50" cy="50" r="18"/>` + [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path class="ray" pathLength="100" d="M50 50 L50 14" transform="rotate(${a} 50 50)"/>`).join(""),
    punch: `<circle class="ring" cx="50" cy="50" r="13"/>` + [20, 110, 200, 290].map(a => `<path class="ray" pathLength="100" d="M50 50 L50 22" transform="rotate(${a} 50 50)"/>`).join(""),
    chain: `<path class="links" pathLength="100" d="M-30 50 L44 50"/><circle class="ball" cx="56" cy="50" r="13"/>` + [0, 60, 120, 180, 240, 300].map(a => `<path class="spike" d="M56 33 L52 39 L60 39 Z" transform="rotate(${a} 56 50)"/>`).join(""),
    claws: P("M26 12 Q40 50 22 88") + P("M50 8 Q64 50 46 92", "d d2") + P("M74 12 Q88 50 70 88", "d d3"),
    bite: `<g class="jaw up"><path d="M12 6 L22 44 L32 10 L42 48 L52 10 L62 48 L72 10 L82 44 L90 6 Z"/></g><g class="jaw dn"><path d="M12 94 L22 56 L32 90 L42 52 L52 90 L62 52 L72 90 L82 56 L90 94 Z"/></g>`,
    magic: `<circle class="ring" cx="50" cy="50" r="16"/><path class="star" d="M50 14 L57 43 L86 50 L57 57 L50 86 L43 57 L14 50 L43 43 Z"/>`,
    el: `<circle class="ring" cx="50" cy="50" r="18"/><circle class="core" cx="50" cy="50" r="14"/>`,
    hit: `<circle class="ring" cx="50" cy="50" r="10"/>`,
  };
  const DIRECTED = ["stab", "thrust", "chain"];          // рисуются вдоль линии удара
  // Вспышка удара на цели. Возвращает, через сколько миллисекунд удар «достигает» цели (тогда и показывать число урона).
  function strike(att, tgt, atk) {
    if (!UI.active || !root || !animOn() || !tgt) return 0;
    const fx = root.querySelector(".bt-fx"); if (!fx) return 0;
    const style = strikeStyle(att, atk), a = att ? centerOf(att) : null, t = centerOf(tgt), ranged = !!(atk && atk.kind === "ranged" && a);
    const ang = a ? Math.atan2(t.y - a.y, t.x - a.x) : 0, far = a ? Math.hypot(t.x - a.x, t.y - a.y) : 0;
    let lead = 0;
    if (ranged || (style === "chain" && far > cell * 1.6)) {          // снаряд или цепь летит от атакующего к цели
      const p = document.createElement("div"), k = style === "magic" ? "magic" : style.startsWith("el-") ? style.slice(3) : style === "knife" ? "knife" : style === "chain" ? "chainp" : "arrow";
      p.className = "bt-proj k-" + k; p.style.left = a.x + "px"; p.style.top = a.y + "px"; fx.appendChild(p);
      lead = Math.max(260, Math.min(620, far * 2.4)); p.style.transitionDuration = lead + "ms";
      p.style.transform = `rotate(${ang}rad)`;          // снаряд сразу смотрит на цель и летит по прямой
      void p.offsetWidth; p.style.transform = `translate(${t.x - a.x}px, ${t.y - a.y}px) rotate(${ang}rad)`; setTimeout(() => p.remove(), lead + 20);
      if (k === "magic") setTimeout(() => {          // магический снаряд посоха/палочки взрывается на цели
        const b = document.createElement("div"), sz = cell * 1.9; b.className = "bt-boom arc"; b.style.cssText = `left:${t.x}px;top:${t.y}px;width:${sz}px;height:${sz}px`;
        b.innerHTML = `<i class="flash"></i><i class="ball"></i><i class="ring"></i>` + [0, 60, 120, 180, 240, 300].map((g, i) => `<i class="shard" style="--a:${g}deg;--d:${0.34 + (i % 3) * 0.06}"></i>`).join("");
        fx.appendChild(b); setTimeout(() => b.remove(), 800);
      }, lead - 20);
    }
    const kind = ranged ? (style === "magic" ? "magic" : style.startsWith("el-") ? "el" : "hit") : style.startsWith("el-") ? "el" : style;
    const el = document.createElement("div"), sz = Math.max(cell * 1.5, (tgt.w || tgt.size || 1) * cell * 1.15);
    el.className = "bt-strike s-" + kind + (style.startsWith("el-") ? " c-" + style.slice(3) : "") + (atk && atk.dt ? " dt-" + atk.dt : "");
    el.style.cssText = `left:${t.x}px;top:${t.y}px;width:${sz}px;height:${sz}px;--rot:${DIRECTED.includes(kind) ? ang * 180 / Math.PI : 0}deg`;
    el.innerHTML = `<svg viewBox="0 0 100 100">${STRIKE_SVG[kind] || STRIKE_SVG.blunt}</svg>`;
    const show = () => { fx.appendChild(el); setTimeout(() => el.remove(), 950); };
    if (lead) setTimeout(show, lead - 30); else show();
    return lead + 260;
  }
  UI.fxStrike = (att, tgt, atk) => { if (B.Top && att) B.Top.act(att, tgt, { ranged: !!(atk && atk.kind === "ranged") }); return strike(att, tgt, atk); };
  // Взрыв: вспышка, огненный шар и кольцо на r клеток вокруг центра.
  UI.fxBoom = (cx, cy, r = 1) => defer(() => {
    if (!UI.active || !root || !animOn()) return 0;
    const fx = root.querySelector(".bt-fx"); if (!fx) return 0;
    const el = document.createElement("div"), sz = (2 * r + 1) * cell * 1.1; el.className = "bt-boom";
    el.style.cssText = `left:${(cx + 0.5) * cell}px;top:${(cy + 0.5) * cell}px;width:${sz}px;height:${sz}px`;
    el.innerHTML = `<i class="flash"></i><i class="ball"></i><i class="ring"></i>` + [0, 40, 85, 130, 170, 215, 260, 305].map((a, i) => `<i class="shard" style="--a:${a}deg;--d:${0.38 + (i % 3) * 0.06}"></i>`).join("");
    fx.appendChild(el); setTimeout(() => el.remove(), 800);
    if (board) { board.classList.remove("quake"); void board.offsetWidth; board.classList.add("quake"); setTimeout(() => board.classList.remove("quake"), 380); }
    return 240;
  });
  UI.fxCross = (cx, cy) => defer(() => {          // «Крест» посоха: подсветка пяти клеток
    if (!UI.active || !root || !animOn()) return; const fx = root.querySelector(".bt-fx"); if (!fx) return;
    for (const [dx, dy] of [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) { const x = cx + dx, y = cy + dy; if (!B.inB(x, y)) continue; const el = document.createElement("div"); el.className = "bt-crosscell"; el.style.cssText = `left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px`; fx.appendChild(el); setTimeout(() => el.remove(), 700); }
  });
  function lungeTok(att, tgt) {
    const ea = tokenEls.get(att.id); if (!ea) return;
    const a = centerOf(att), t = centerOf(tgt), dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1;
    ea.style.setProperty("--lx", (dx / d) * cell * 0.38 + "px"); ea.style.setProperty("--ly", (dy / d) * cell * 0.38 + "px");
    ea.classList.remove("lunge"); void ea.offsetWidth; ea.classList.add("lunge"); setTimeout(() => ea.classList.remove("lunge"), 240);
  }
  UI.animAttack = async function (att, tgt, atk, kind) {
    if (!UI.active || B.cfg.fast) return;
    const play = () => { if (!animOn()) return 0; const melee = !(atk && atk.kind === "ranged"); if (B.Top) B.Top.act(att, tgt, { ranged: !melee }); if (melee) lungeTok(att, tgt); return strike(att, tgt, atk); };
    if (B.Dice && B.Dice.isOpen && B.Dice.isOpen()) { UI.pendingFx.push(play); return; }          // окно броска закрывает поле: вспышка сыграет сразу после него, перед числом урона
    const ms = play(); if (ms) await sleep(Math.min(ms, 520));
  };
  UI.focusUnit = function (u) { UI.refresh(); };
  UI.onLog = function (text, cls) { if (UI.renderLogTicker) UI.renderLogTicker(); };

  /* ===== расстановка героев ===== */
  UI.placement = function (S) {
    return new Promise(resolve => {
      S.hideMons = !S.ambush && !S.heroAmbush; if (!UI.built) build(S); UI.refreshNow();
      if (S.ambush) {
        UI.mode = "ambush"; UI.banner("Засада! Герои застигнуты врасплох", 3000);
        UI.panelPlace = { ambush: true, done: resolve }; if (UI.renderPanel) UI.renderPanel(); return;
      }
      UI.mode = "place"; UI.placeSel = B.heroes().filter(h => !h.dead)[0]?.id || null;
      UI.panelPlace = { ambush: false, done: resolve }; UI.paintPlace(); if (UI.renderPanel) UI.renderPanel();
      UI.banner(S.heroAmbush ? "Вы напали из засады! Враги стоят в линию: расставьте героев" : "Расставьте героев в трёх нижних рядах", 3200);
    });
  };
  // Онлайн: расстановка по очереди инициативы — на поле двигается только герой, чья очередь; «Готово» передаёт очередь дальше.
  UI.placeOne = function (u) {
    return new Promise(resolve => {
      const S = B.S; S.hideMons = !S.ambush && !S.heroAmbush; if (!UI.built) build(S);          // засада отряда: враги видны и при расстановке по очереди
      UI.mode = "place"; UI.placeSel = u.id; UI.placeOnly = u.id;
      UI.panelPlace = { ambush: false, done: () => { UI.placeOnly = null; UI.panelPlace = null; UI.mode = "idle"; UI.setHl(new Map()); if (UI.renderPanel) UI.renderPanel(); resolve(); } }; UI.paintPlace(); UI.refreshNow(); if (UI.renderPanel) UI.renderPanel();
      UI.banner(`Расстановка: ${u.name}`, 2200);
    });
  };
  UI.paintPlace = function () {
    const S = B.S, map = new Map();
    for (let y = B.H - 3; y < B.H; y++) for (let x = 0; x < B.W; x++) { const hero = B.byId(UI.placeSel); const occ = B.occupant(x, y, hero); if (hero && !B.obstacleAt(x, y) && !occ) UI.hlAdd(map, x, y, "hl-place"); }
    UI.setHl(map);
  };
  UI.placeDone = function () { UI.setHl(new Map()); UI.mode = "idle"; const p = UI.panelPlace; UI.panelPlace = null; if (p) p.done(); };
  UI.reveal = async function (S) { S.hideMons = false; UI.refreshNow(); const names = B.mons().filter(m => !has(m, "hidden") && B.seenByParty(m)).map(m => m.name).join(", "); UI.banner(names ? `Враги: ${names}` : "Врагов пока не видно", 2600); await sleep(1000); };
  UI.start = async function (S) { UI.refreshNow(); UI.banner(S.ambush ? "Засада! Монстры ходят первыми" : S.heroAmbush ? "Засада отряда! Герои ходят первыми" : "Бой начался!", 1600); await sleep(600); };
  UI.turnStart = async function (u) { UI.refreshNow(); UI.banner(u.side === "hero" ? `Ход: ${u.name}` : `Ходит: ${u.name}`, 1100); if (u.side === "mon") await sleep(350); };
  UI.turnEnd = function (u) { UI.refresh(); };
})();
