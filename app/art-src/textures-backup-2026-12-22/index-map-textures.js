/* ----- оформление квадратов: цвет и мелкие рисунки по зоне (гоблины, звери, нежить, элементы) ----- */
const TILE_TINT = { goblin: ["#4c4426", "#2a2414"], beast: ["#344a26", "#1c2a14"], undead: ["#423e4a", "#221f28"], stone: ["#3c4650", "#1e242a"], safe: ["#5a4c36", "#33291c"] };
const DECO = {
  pond: [
    `<ellipse cy="2" rx="12" ry="7" fill="#3d7fa8" opacity=".9" stroke="#1d4a66" stroke-width="1.6"/><ellipse cx="-3" cy="0" rx="6" ry="3" fill="#6fb3d6" opacity=".7"/>`,
    `<ellipse cy="3" rx="9" ry="5" fill="#2f6f98" opacity=".9" stroke="#1d4a66" stroke-width="1.4"/><path d="M-5 -6l1 4M0 -7l0 5M5 -6l-1 4" stroke="#3a6a2a" stroke-width="1.4"/>`,
    `<path d="M-6 3q3-5 6 0t6 0" stroke="#9fd0ea" fill="none" stroke-width="1.6" stroke-linecap="round"/>`,
  ],
  ruins: [
    `<path d="M-9 6 V-4 h4 v-3 h3 v3 h4 v10Z" fill="#7a7468" stroke="#33302a"/><path d="M-5 6 V0 h2 V6Z" fill="#1a160f"/>`,
    `<rect x="-3" y="-8" width="6" height="15" fill="#8a8478" stroke="#33302a"/><path d="M-5 -8 h10" stroke="#33302a" stroke-width="2"/><path d="M-1 -2 l2 3" stroke="#33302a"/>`,
    `<path d="M-8 6 l3 -7 l5 3 l4 -5 l4 9Z" fill="#6a665c" stroke="#33302a"/><path d="M-2 0 l4 2" stroke="#33302a"/>`,
    `<path d="M-8 7 V1 h5 V-3 h4 v4 h6 V7Z" fill="#5d5a50" stroke="#2a2822"/><path d="M-3 7 V3 h3 v4" fill="#1a160f"/>`,
  ],
  goblin: [
    `<path d="M-9 6 L0 -9 L9 6Z" fill="#6b4a2a" stroke="#2a1a0c"/><path d="M-2 6 L0 0 L2 6Z" fill="#1a1008"/><path d="M0 -9 L-2 -13 M0 -9 L3 -12" stroke="#8a6a3a"/>`,
    `<circle r="6" fill="none" stroke="#6e6658" stroke-width="2.4" stroke-dasharray="2.5 1.5"/><path d="M0 3 C-3 0 -1 -2 0 -6 C1 -2 3 0 0 3Z" fill="#e8902c"/>`,
    `<path d="M-7 -5 L7 5 M-7 5 L7 -5" stroke="#d8ccb0" stroke-width="2.2" stroke-linecap="round"/><circle cx="-7" cy="-5" r="1.6" fill="#d8ccb0"/><circle cx="7" cy="5" r="1.6" fill="#d8ccb0"/>`,
    `<path d="M-4 7 L5 -8" stroke="#7a5a34" stroke-width="1.8"/><path d="M5 -8 L7 -12 L3 -10Z" fill="#9a9a90"/>`,
    `<path d="M-5 4 l2 -6 l1 6 l2 -7 l1 7 l2 -5 l1 5" stroke="#7a8a3a" fill="none" stroke-width="1.3"/>`,
  ],
  beast: [
    `<rect x="-1.5" y="1" width="3" height="7" fill="#4a3220"/><circle cy="-3" r="7.5" fill="#2e5a26" stroke="#173014"/><circle cx="-3" cy="-5" r="2.5" fill="#3e7232"/>`,
    `<circle cx="-4" cy="1" r="4.5" fill="#2a4e22"/><circle cx="3" cy="0" r="5" fill="#336028"/><circle cx="0" cy="-3" r="4" fill="#3c6c2e"/>`,
    `<ellipse cy="2" rx="3" ry="2.4" fill="#1a120a" opacity=".8"/><circle cx="-3.5" cy="-2.5" r="1.3" fill="#1a120a" opacity=".8"/><circle cx="-1.2" cy="-4.2" r="1.3" fill="#1a120a" opacity=".8"/><circle cx="1.2" cy="-4.2" r="1.3" fill="#1a120a" opacity=".8"/><circle cx="3.5" cy="-2.5" r="1.3" fill="#1a120a" opacity=".8"/>`,
    `<path d="M-8 4 Q-6 -4 0 -5 Q7 -4 8 4Z" fill="#6a665c" stroke="#33302a"/>`,
    `<rect x="-1" y="0" width="2" height="5" fill="#d8ccb0"/><path d="M-5 0 Q0 -7 5 0Z" fill="#a8402a"/><circle cx="-1.5" cy="-2" r=".9" fill="#f0e0c0"/>`,
  ],
  undead: [
    `<path d="M-6 8 V-4 Q-6 -10 0 -10 Q6 -10 6 -4 V8Z" fill="#7a7880" stroke="#2e2c34"/><path d="M-3 -3 H3 M0 -6 V2" stroke="#3e3c44" stroke-width="1.4"/>`,
    `<path d="M0 -10 V9 M-6 -4 H6" stroke="#6e6a72" stroke-width="3" stroke-linecap="round"/>`,
    `<circle cy="-1" r="5" fill="#d8d0bc"/><rect x="-3" y="3" width="6" height="3" fill="#d8d0bc"/><circle cx="-2" cy="-1.5" r="1.5" fill="#1a1820"/><circle cx="2" cy="-1.5" r="1.5" fill="#1a1820"/>`,
    `<path d="M-8 -2 L8 2" stroke="#d8d0bc" stroke-width="2" stroke-linecap="round"/><path d="M-6 5 L6 -5" stroke="#c8c0ac" stroke-width="1.8" stroke-linecap="round"/>`,
    `<path d="M-9 -6 L-3 -1 L-5 4 L2 9 M-3 -1 L4 -3" stroke="#14121a" stroke-width="1.3" fill="none"/>`,
  ],
  stone: [
    `<path d="M-3 6 L-5 -2 L-2 -10 L1 -2 L-1 6Z" fill="#5ab8c8" stroke="#1e5a66"/><path d="M1 6 L2 -4 L6 -1 L5 6Z" fill="#7ad0dc" stroke="#1e5a66"/>`,
    `<path d="M-8 5 L-6 -1 L-1 -2 L1 4Z" fill="#6c7078" stroke="#2a2e34"/><path d="M0 5 L2 -3 L7 -2 L8 5Z" fill="#5a5e66" stroke="#2a2e34"/>`,
    `<ellipse rx="8" ry="4" fill="#3e6a34" opacity=".85"/><ellipse cx="-3" cy="-1" rx="3" ry="1.6" fill="#5a8a44"/>`,
    `<circle r="7" fill="none" stroke="#8ac8d4" stroke-width="1" opacity=".7"/><path d="M0 -5 L4 3 L-4 3Z" fill="none" stroke="#8ac8d4" stroke-width="1" opacity=".7"/>`,
    `<path d="M-6 6 L-4 -6 L2 -8 L6 -2 L4 6Z" fill="#7a7468" stroke="#3a362e"/><path d="M-2 -4 L0 2 L3 0" stroke="#3a362e" fill="none"/>`,
  ],
};
const DECO_SLOTS = [[-17, -17], [17, -17], [-17, 17], [17, 17], [0, -19], [0, 19], [-19, 0], [19, 0]];
// Псевдослучайное, но постоянное для квадрата число: рисунки не меняются между отрисовками.
const tileHash = (x, y, k = 0) => { let h = (x * 374761393 + y * 668265263 + k * 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; };
function tileZone(x, y) {
  const z = zoneAt(x, y);
  return z.kind === "safe" ? "safe" : z.zones[tileHash(x, y, 9) % z.zones.length];
}

/* ----- пиксель-арт карты (вариант А, 26.10.2026): текстуры плиток и значки рисуются кодом на canvas 15×15 и 12×12 и растягиваются без сглаживания ----- */
const PX = (() => {
  const rng0 = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const cv = (w, h, fn) => { try { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); fn(g); return c.toDataURL(); } catch (e) { return ""; } };
  const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // Стили плиток: палитра из 4 цветов + особенность. Базовые — по зоне, остальные — по месту этажа (логова, топь, паучьи кроны, склеп, печь…).
  const STY = {
    goblin: [["#5e4e2c", "#6c5a34", "#4d3f23", "#7c6a3e"], "dirt"], beast: [["#355a2a", "#406636", "#2a4a22", "#53803c"], "grass"],
    undead: [["#494557", "#56526a", "#3a3649", "#676380"], "cracks"], stone: [["#43515d", "#506069", "#38444e", "#6a7d8b"], "veins"], safe: [["#6a5a40", "#766449", "#54462f", "#85735a"], "flags"],
    den: [["#4a3a22", "#58462a", "#3a2d1a", "#6a5634"], "dirt"], camp: [["#6a5a34", "#786640", "#54462a", "#8a7648"], "straw"], warren: [["#4a3c26", "#56462e", "#382c1c", "#64523a"], "holes"],
    ruins: [["#5a5850", "#68665c", "#48463e", "#7a786e"], "slabs"], cave: [["#4a4a4e", "#56565a", "#3a3a3e", "#68686e"], "rockcr"], swamp: [["#3a4a34", "#46583c", "#2e3c2a", "#566a46"], "water"],
    void: [["#2a2238", "#352a46", "#1e1828", "#4a3a64"], "static"],
    web: [["#2e4426", "#385030", "#243820", "#4a6a3c"], "web"], hills: [["#42703a", "#4c7e42", "#365e30", "#62964e"], "lumps"],
    crypt: [["#3c3a48", "#46445a", "#2e2c3a", "#585670"], "slabs"], furnace: [["#4a403c", "#584e4a", "#3a322e", "#6c6058"], "embers"], bonefield: [["#6a665e", "#78746a", "#56524a", "#8a867a"], "bones"],
    mines: [["#3c4a58", "#485868", "#303c48", "#5c7084"], "wind"], lake: [["#2c5878", "#366888", "#244a66", "#4c88aa"], "water2"], lava: [["#4a2a26", "#5a3430", "#3a201c", "#7a4638"], "lava"], garden: [["#3c5a78", "#486a8a", "#304a64", "#6a9ac0"], "crystals"],
  };
  const N = 15, VARS = 5;
  function tex(style, v) {
    return cv(N, N, g => {
      const [P, feat] = STY[style], rnd = rng0(style.length * 977 + v * 131 + style.charCodeAt(0) * 7 + style.charCodeAt(style.length - 1));
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = rnd(); R(g, x, y, 1, 1, r < .5 ? P[0] : r < .8 ? P[1] : r < .94 ? P[2] : P[3]); }
      const sp = (n, c, w, h) => { for (let i = 0; i < n; i++) R(g, Math.floor(rnd() * (N - w)), Math.floor(rnd() * (N - h)), w, h, c); };
      const line = (pts, c) => pts.forEach(([x, y]) => R(g, x, y, 1, 1, c));
      if (feat === "dirt") { sp(5, "#3e3219", 1, 1); sp(3, "#8a7848", 2, 1); sp(2, "#5a6a2a", 1, 2); }
      else if (feat === "grass") { for (let i = 0; i < 9; i++) { const x = Math.floor(rnd() * N), y = 1 + Math.floor(rnd() * (N - 2)); R(g, x, y - 1, 1, 2, i % 3 ? "#5f8e44" : "#243f1c"); } if (v % 2) R(g, 2 + Math.floor(rnd() * 11), 2 + Math.floor(rnd() * 11), 1, 1, "#e8d878"); }
      else if (feat === "cracks") { sp(4, "#2c2938", 1, 1); const x = 2 + Math.floor(rnd() * 8), y = 2 + Math.floor(rnd() * 10); line([[x, y], [x + 1, y + 1], [x + 2, y + 1], [x + 2, y + 2]], "#2c2938"); sp(2, "#3f6a46", 2, 1); }
      else if (feat === "veins") { const x = 3 + Math.floor(rnd() * 8); for (let i = 0; i < 6; i++) R(g, x + (i % 2), 1 + i * 2, 1, 2, "#2c363f"); sp(2, "#8ad0e0", 1, 1); sp(3, "#2c363f", 1, 1); }
      else if (feat === "flags") { for (let y = 0; y < N; y += 5) R(g, 0, y, N, 1, "#3a2f1e"); for (let y = 0; y < 3; y++) for (let x = (y % 2) * 3 + 2; x < N; x += 7) R(g, x, y * 5, 1, 5, "#3a2f1e"); }
      else if (feat === "straw") { sp(7, "#c8b060", 2, 1); sp(4, "#a08a44", 1, 1); sp(3, "#3e3219", 1, 1); }
      else if (feat === "holes") { for (let i = 0; i < 3; i++) { const x = 1 + Math.floor(rnd() * 11), y = 1 + Math.floor(rnd() * 11); R(g, x, y, 3, 2, "#120d08"); R(g, x + 1, y - 1, 1, 1, "#120d08"); R(g, x, y + 2, 3, 1, "#6a563a"); } }
      else if (feat === "slabs") { for (let y = 0; y < N; y += 4) R(g, 0, y, N, 1, "#25232c"); for (let y = 0; y < 4; y++) for (let x = (y % 2) * 3 + 2; x < N; x += 6) R(g, x, y * 4, 1, 4, "#25232c"); sp(2, "#3f6a46", 2, 1); }
      else if (feat === "rockcr") { sp(4, "#2a2a2e", 2, 1); line([[3, 2], [4, 3], [4, 4], [5, 5], [6, 5], [6, 6]], "#202024"); sp(3, "#7a7a82", 1, 1); }
      else if (feat === "water") { sp(3, "#4a90a8", 3, 2); sp(2, "#7ab8c8", 1, 1); sp(4, "#2a3a26", 1, 1); R(g, 1 + Math.floor(rnd() * 10), 1 + Math.floor(rnd() * 11), 1, 3, "#7a9a4a"); }
      else if (feat === "static") { sp(9, "#6a5a8a", 1, 1); sp(6, "#120e1a", 2, 1); sp(4, "#9a86c0", 1, 1); for (let i = 0; i < 3; i++) { const y = Math.floor(rnd() * N); R(g, 0, y, N, 1, "rgba(160,140,200,.18)"); } }
      else if (feat === "web") { const c = "#d8d8e0"; for (let i = 0; i < N; i += 1) { R(g, i, i, 1, 1, c); R(g, N - 1 - i, i, 1, 1, i % 2 ? c : "#a8a8b4"); } R(g, 7, 0, 1, N, "#c0c0cc"); R(g, 0, 7, N, 1, "#c0c0cc"); for (const r of [3, 5]) for (let a = 0; a < 8; a++) { const px = 7 + Math.round(r * Math.cos(a * Math.PI / 4)), py = 7 + Math.round(r * Math.sin(a * Math.PI / 4)); R(g, px, py, 1, 1, "#e8e8f0"); } }
      else if (feat === "lumps") { for (let i = 0; i < 4; i++) { const x = 1 + Math.floor(rnd() * 11), y = 2 + Math.floor(rnd() * 10); R(g, x, y, 3, 1, "#7ab062"); R(g, x, y + 1, 4, 1, "#2e5a28"); } sp(4, "#8ac070", 1, 1); }
      else if (feat === "embers") { sp(6, "#2a2420", 1, 1); sp(4, "#e8802c", 1, 1); sp(2, "#f0c060", 1, 1); sp(3, "#8a8078", 2, 1); }
      else if (feat === "bones") { sp(3, "#e0d8c4", 3, 1); sp(2, "#c8c0ac", 1, 2); sp(2, "#3a362e", 1, 1); R(g, 2 + Math.floor(rnd() * 9), 2 + Math.floor(rnd() * 10), 2, 2, "#e8e0cc"); }
      else if (feat === "wind") { for (let i = 0; i < 3; i++) { const y = 2 + i * 5 + Math.floor(rnd() * 2), x = Math.floor(rnd() * 5); R(g, x, y, 6, 1, "#8aa8c0"); R(g, x + 6, y - 1, 2, 1, "#8aa8c0"); R(g, x + 8, y, 1, 1, "#8aa8c0"); } sp(2, "#2c3844", 1, 1); }
      else if (feat === "water2") { for (let i = 0; i < 4; i++) { const y = 1 + i * 4, x = Math.floor(rnd() * 6); R(g, x, y, 4, 1, "#7ab8dc"); R(g, x + 5, y + 1, 3, 1, "#7ab8dc"); } sp(3, "#1c3a54", 2, 1); }
      else if (feat === "lava") { line([[2, 1], [3, 2], [3, 3], [4, 4], [5, 4], [5, 5], [6, 6], [7, 7], [7, 8], [8, 9], [9, 9], [10, 10]], "#f08030"); line([[3, 1], [4, 3], [6, 5], [8, 8]], "#ffd070"); sp(4, "#241210", 2, 1); sp(3, "#c85028", 1, 1); }
      else if (feat === "crystals") { sp(3, "#a8e0f0", 1, 2); sp(4, "#2c4a68", 1, 1); sp(2, "#f0f8ff", 1, 1); for (let i = 0; i < 2; i++) { const x = 1 + Math.floor(rnd() * 12), y = 3 + Math.floor(rnd() * 10); R(g, x, y, 1, 3, "#6ac8e0"); R(g, x, y - 1, 1, 1, "#b8f0ff"); } }
    });
  }
  const dark = cv(N, N, g => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) R(g, x, y, 1, 1, (x + y) % 2 ? "#17130e" : "#100d09"); });
  const urls = {}; for (const z of Object.keys(STY)) urls[z] = Array.from({ length: VARS }, (_, v) => tex(z, v));
  const S = fn => cv(12, 12, g => fn(g)), B = fn => cv(16, 16, g => fn(g));
  const spr = {
    tent: S(g => { R(g, 5, 1, 2, 1, "#a07a46"); R(g, 4, 2, 4, 1, "#a07a46"); R(g, 3, 3, 6, 2, "#8a6638"); R(g, 2, 5, 8, 2, "#7a5830"); R(g, 1, 7, 10, 3, "#6b4a2a"); R(g, 5, 7, 2, 3, "#1a1008"); R(g, 5, 0, 1, 1, "#c8b080"); }),
    fire: S(g => { R(g, 2, 8, 8, 2, "#5a4a3a"); R(g, 4, 7, 4, 1, "#7a6a50"); R(g, 5, 3, 2, 4, "#e8902c"); R(g, 4, 5, 4, 2, "#f0b443"); R(g, 5, 2, 1, 2, "#e8902c"); R(g, 5, 5, 2, 1, "#fff0b0"); }),
    bones: S(g => { R(g, 2, 3, 8, 1, "#d8ccb0"); R(g, 1, 2, 1, 2, "#d8ccb0"); R(g, 10, 2, 1, 2, "#d8ccb0"); R(g, 3, 8, 7, 1, "#c8bca0"); R(g, 2, 7, 1, 2, "#c8bca0"); R(g, 5, 5, 3, 2, "#e8e0cc"); R(g, 5, 5, 1, 1, "#241c10"); R(g, 7, 5, 1, 1, "#241c10"); }),
    spear: S(g => { for (let i = 0; i < 9; i++) R(g, 2 + i, 10 - i, 1, 1, "#7a5a34"); R(g, 9, 1, 2, 2, "#b0b0a8"); R(g, 10, 0, 1, 1, "#d8d8d0"); R(g, 8, 2, 1, 1, "#7a5a34"); }),
    tufts: S(g => { for (const x of [2, 4, 6, 8]) { R(g, x, 6, 1, 4, "#7a8a3a"); R(g, x + (x % 4 ? 1 : -1), 5, 1, 2, "#9aaa4a"); } R(g, 1, 10, 10, 1, "#3e3219"); }),
    tree: S(g => { R(g, 5, 8, 2, 3, "#4a3220"); R(g, 3, 1, 6, 7, "#2e5a26"); R(g, 2, 3, 8, 4, "#2e5a26"); R(g, 4, 2, 3, 2, "#4a8438"); R(g, 3, 4, 2, 2, "#3e7232"); R(g, 7, 6, 2, 1, "#1e4018"); }),
    bush: S(g => { R(g, 1, 5, 4, 5, "#2a4e22"); R(g, 5, 4, 6, 6, "#336028"); R(g, 3, 3, 5, 4, "#3c6c2e"); R(g, 4, 3, 2, 1, "#5a9a44"); R(g, 8, 6, 1, 1, "#d85a5a"); R(g, 2, 7, 1, 1, "#d85a5a"); }),
    tracks: S(g => { for (const [x, y] of [[2, 2], [7, 4], [3, 7], [8, 9]]) { R(g, x, y, 2, 2, "#1e140a"); R(g, x - 1, y - 1, 1, 1, "#1e140a"); R(g, x + 2, y - 1, 1, 1, "#1e140a"); } }),
    rock: S(g => { R(g, 2, 7, 8, 3, "#6a665c"); R(g, 3, 5, 6, 3, "#7e7a70"); R(g, 4, 4, 3, 2, "#9a968a"); R(g, 2, 10, 8, 1, "#33302a"); }),
    shroom: S(g => { R(g, 5, 7, 2, 3, "#d8ccb0"); R(g, 2, 4, 8, 3, "#a8402a"); R(g, 3, 3, 6, 1, "#a8402a"); R(g, 4, 4, 1, 1, "#f0e0c0"); R(g, 7, 5, 1, 1, "#f0e0c0"); }),
    tomb: S(g => { R(g, 3, 4, 6, 7, "#7a7880"); R(g, 4, 2, 4, 2, "#7a7880"); R(g, 3, 4, 1, 7, "#9a98a2"); R(g, 5, 5, 2, 1, "#3e3c44"); R(g, 5, 7, 2, 1, "#3e3c44"); R(g, 2, 10, 8, 1, "#2e2c34"); }),
    cross: S(g => { R(g, 5, 1, 2, 10, "#6e6a72"); R(g, 2, 4, 8, 2, "#6e6a72"); R(g, 5, 1, 1, 10, "#8a868e"); R(g, 3, 10, 6, 1, "#2e2c34"); }),
    skull: S(g => { R(g, 3, 2, 6, 5, "#d8d0bc"); R(g, 2, 3, 8, 3, "#d8d0bc"); R(g, 4, 7, 4, 2, "#d8d0bc"); R(g, 4, 4, 1, 2, "#1a1820"); R(g, 7, 4, 1, 2, "#1a1820"); R(g, 5, 7, 1, 2, "#1a1820"); R(g, 7, 7, 1, 2, "#1a1820"); }),
    ribs: S(g => { R(g, 5, 1, 2, 10, "#d8d0bc"); for (const y of [3, 5, 7]) { R(g, 2, y, 3, 1, "#c8c0ac"); R(g, 7, y, 3, 1, "#c8c0ac"); } }),
    crack: S(g => { for (const [x, y] of [[1, 1], [2, 2], [3, 3], [3, 4], [4, 5], [5, 6], [5, 7], [6, 8], [7, 8], [8, 9], [4, 3], [5, 3]]) R(g, x, y, 1, 1, "#14121a"); }),
    crystal: S(g => { R(g, 3, 3, 2, 7, "#5ab8c8"); R(g, 4, 1, 1, 3, "#7ad0dc"); R(g, 6, 5, 3, 5, "#7ad0dc"); R(g, 7, 3, 1, 3, "#a8e8f0"); R(g, 4, 3, 1, 6, "#a8e8f0"); R(g, 2, 10, 8, 1, "#1e5a66"); }),
    crystal2: S(g => { R(g, 5, 2, 2, 8, "#8ac8f0"); R(g, 6, 0, 1, 3, "#c0e8ff"); R(g, 3, 5, 2, 5, "#5a9ad0"); R(g, 8, 6, 2, 4, "#5a9ad0"); R(g, 5, 3, 1, 6, "#d8f4ff"); R(g, 2, 10, 8, 1, "#24466a"); }),
    rocks: S(g => { R(g, 1, 6, 5, 4, "#6c7078"); R(g, 6, 5, 5, 5, "#5a5e66"); R(g, 2, 5, 3, 1, "#8a8e98"); R(g, 7, 4, 3, 1, "#7a7e88"); R(g, 1, 10, 10, 1, "#2a2e34"); }),
    moss: S(g => { R(g, 2, 5, 8, 4, "#3e6a34"); R(g, 4, 4, 5, 1, "#3e6a34"); R(g, 3, 6, 3, 1, "#5a8a44"); R(g, 7, 7, 2, 1, "#5a8a44"); }),
    rune: S(g => { R(g, 5, 1, 2, 1, "#8ac8d4"); R(g, 4, 2, 1, 1, "#8ac8d4"); R(g, 7, 2, 1, 1, "#8ac8d4"); R(g, 3, 3, 1, 5, "#8ac8d4"); R(g, 8, 3, 1, 5, "#8ac8d4"); R(g, 4, 8, 4, 1, "#8ac8d4"); R(g, 5, 4, 2, 3, "#5aa0b0"); }),
    boulder: S(g => { R(g, 2, 3, 8, 7, "#7a7468"); R(g, 3, 2, 6, 1, "#7a7468"); R(g, 3, 3, 3, 2, "#9a9488"); R(g, 5, 6, 1, 3, "#3a362e"); R(g, 6, 8, 2, 1, "#3a362e"); R(g, 2, 10, 8, 1, "#2a2822"); }),
    pond1: S(g => { R(g, 1, 4, 10, 5, "#2f6f98"); R(g, 2, 3, 8, 1, "#2f6f98"); R(g, 2, 9, 8, 1, "#2f6f98"); R(g, 3, 5, 4, 1, "#6fb3d6"); R(g, 6, 7, 3, 1, "#4a90b8"); }),
    pond2: S(g => { R(g, 2, 5, 8, 4, "#2a6890"); R(g, 3, 4, 6, 1, "#2a6890"); R(g, 4, 6, 3, 1, "#6fb3d6"); R(g, 2, 1, 1, 3, "#3a6a2a"); R(g, 5, 0, 1, 4, "#3a6a2a"); R(g, 9, 1, 1, 3, "#3a6a2a"); }),
    pond3: S(g => { for (const y of [3, 6, 9]) { R(g, 1, y, 3, 1, "#9fd0ea"); R(g, 4, y - 1, 3, 1, "#9fd0ea"); R(g, 7, y, 3, 1, "#9fd0ea"); } }),
    ruin1: S(g => { R(g, 2, 5, 8, 6, "#7a7468"); R(g, 2, 3, 3, 2, "#7a7468"); R(g, 7, 4, 2, 1, "#7a7468"); R(g, 5, 7, 2, 4, "#1a160f"); R(g, 2, 11, 8, 1, "#33302a"); }),
    ruin2: S(g => { R(g, 4, 1, 4, 10, "#8a8478"); R(g, 3, 1, 6, 1, "#a09a8c"); R(g, 5, 4, 1, 3, "#33302a"); R(g, 3, 11, 6, 1, "#33302a"); }),
    ruin3: S(g => { R(g, 1, 8, 4, 3, "#6a665c"); R(g, 4, 6, 4, 5, "#7a766c"); R(g, 7, 8, 4, 3, "#6a665c"); R(g, 5, 5, 2, 1, "#8a867c"); }),
    ruin4: S(g => { R(g, 1, 6, 10, 5, "#5d5a50"); R(g, 4, 4, 3, 2, "#5d5a50"); R(g, 5, 7, 2, 4, "#1a160f"); R(g, 1, 11, 10, 1, "#2a2822"); }),
    hut: S(g => { R(g, 2, 6, 8, 4, "#8a6a3e"); R(g, 1, 5, 10, 1, "#6a4a28"); R(g, 2, 3, 8, 2, "#a8863e"); R(g, 4, 1, 4, 2, "#b8963e"); R(g, 5, 7, 2, 3, "#1a1008"); R(g, 3, 7, 1, 1, "#e8b440"); }),
    bag: S(g => { R(g, 3, 5, 6, 5, "#8a6a3e"); R(g, 4, 3, 4, 2, "#8a6a3e"); R(g, 4, 4, 4, 1, "#c8a050"); R(g, 5, 6, 2, 1, "#e8c860"); R(g, 3, 10, 6, 1, "#4a3a22"); R(g, 9, 4, 1, 5, "#c0c0c8"); R(g, 9, 3, 1, 1, "#e8e8f0"); }),
    hole: S(g => { R(g, 2, 5, 8, 4, "#5a4a30"); R(g, 3, 4, 6, 1, "#5a4a30"); R(g, 3, 5, 6, 3, "#0e0a06"); R(g, 4, 8, 4, 1, "#0e0a06"); R(g, 4, 6, 1, 1, "#e8c0a0"); R(g, 7, 6, 1, 1, "#e8c0a0"); }),
    stalag: S(g => { R(g, 3, 4, 2, 6, "#8a8a92"); R(g, 4, 1, 1, 4, "#a8a8b0"); R(g, 7, 5, 2, 5, "#7a7a82"); R(g, 8, 3, 1, 3, "#9a9aa2"); R(g, 2, 10, 8, 1, "#2a2a2e"); }),
    reed: S(g => { for (const [x, h] of [[2, 8], [4, 9], [6, 7], [8, 9]]) { R(g, x, 10 - h, 1, h, "#5a7a3a"); R(g, x, 10 - h - 1, 1, 2, "#7a4a2a"); } R(g, 1, 10, 9, 1, "#2a3a26"); }),
    web: S(g => { const c = "#e0e0ea"; for (let i = 0; i < 11; i++) { R(g, i, i, 1, 1, c); R(g, 10 - i, i, 1, 1, c); } R(g, 5, 0, 1, 11, "#c0c0cc"); R(g, 0, 5, 11, 1, "#c0c0cc"); R(g, 4, 4, 3, 3, "#f0f0f8"); }),
    lavacrack: S(g => { for (const [x, y] of [[1, 1], [2, 2], [3, 3], [3, 4], [4, 5], [5, 6], [6, 6], [7, 7], [8, 8], [9, 9]]) { R(g, x, y, 1, 1, "#f08030"); R(g, x + 1, y, 1, 1, "#a83a1c"); } R(g, 5, 5, 1, 1, "#ffd070"); }),
    wind: S(g => { R(g, 1, 3, 6, 1, "#9ab8d0"); R(g, 7, 2, 2, 1, "#9ab8d0"); R(g, 9, 3, 1, 1, "#9ab8d0"); R(g, 2, 6, 7, 1, "#7a98b0"); R(g, 9, 5, 2, 1, "#7a98b0"); R(g, 1, 9, 5, 1, "#9ab8d0"); R(g, 6, 8, 2, 1, "#9ab8d0"); }),
  };
  // Особые клетки 16×16 (рисуются крупно, одна на плитку)
  const big = {
    nest: B(g => { R(g, 3, 9, 10, 4, "#6a4a28"); R(g, 2, 10, 12, 3, "#7a5a32"); R(g, 4, 13, 8, 1, "#4a3018"); for (const x of [3, 6, 9, 12]) R(g, x, 8, 1, 2, "#8a6a3a"); R(g, 5, 6, 6, 4, "#14121a"); R(g, 4, 7, 2, 2, "#14121a"); R(g, 10, 4, 3, 3, "#14121a"); R(g, 13, 5, 2, 1, "#e0a030"); R(g, 11, 5, 1, 1, "#e8e8f0"); R(g, 7, 8, 2, 2, "#e8e0c0"); R(g, 1, 3, 1, 4, "#14121a"); R(g, 2, 2, 2, 1, "#14121a"); }),
    bell: B(g => { R(g, 6, 1, 4, 2, "#8a8a98"); R(g, 5, 3, 6, 9, "#6e6e80"); R(g, 4, 12, 8, 2, "#5a5a6c"); R(g, 6, 5, 4, 3, "#1c1c26"); R(g, 7, 6, 2, 2, "#e0b040"); R(g, 7, 8, 2, 2, "#c89a30"); R(g, 6, 10, 1, 2, "#1c1c26"); R(g, 9, 10, 1, 2, "#1c1c26"); R(g, 2, 14, 12, 1, "#a8a8bc"); R(g, 0, 12, 4, 1, "#b8b8cc"); R(g, 12, 11, 4, 1, "#b8b8cc"); R(g, 1, 9, 3, 1, "#a8a8bc"); R(g, 6, 0, 4, 1, "#9a9aa8"); }),
    cave: B(g => { R(g, 1, 4, 14, 10, "#5a5a60"); R(g, 3, 2, 10, 2, "#5a5a60"); R(g, 5, 1, 6, 1, "#70707a"); R(g, 4, 5, 8, 9, "#0e0c10"); R(g, 5, 4, 6, 1, "#0e0c10"); R(g, 6, 6, 1, 1, "#e8c0a0"); R(g, 9, 6, 1, 1, "#e8c0a0"); R(g, 3, 13, 10, 1, "#2a2a2e"); R(g, 6, 11, 4, 2, "#5a3a22"); R(g, 5, 10, 1, 1, "#5a3a22"); R(g, 7, 10, 1, 1, "#5a3a22"); R(g, 9, 10, 1, 1, "#5a3a22"); }),
    crypt: B(g => { R(g, 1, 3, 14, 11, "#6a6878"); R(g, 3, 1, 10, 2, "#6a6878"); R(g, 4, 5, 8, 9, "#16141c"); R(g, 5, 4, 6, 1, "#16141c"); R(g, 6, 7, 4, 3, "#d8d0bc"); R(g, 6, 7, 1, 2, "#1a1820"); R(g, 9, 7, 1, 2, "#1a1820"); R(g, 7, 10, 2, 1, "#d8d0bc"); R(g, 2, 14, 12, 1, "#2e2c34"); R(g, 1, 3, 1, 11, "#8a8898"); R(g, 14, 3, 1, 11, "#4a4858"); }),
    kurgan: B(g => { R(g, 1, 9, 14, 5, "#4a5a3a"); R(g, 3, 6, 10, 3, "#56683f"); R(g, 5, 4, 6, 2, "#627a48"); R(g, 7, 1, 2, 7, "#c8c8d4"); R(g, 7, 0, 2, 1, "#e8e8f4"); R(g, 5, 7, 6, 1, "#8a8a98"); R(g, 7, 8, 2, 2, "#6a4a28"); R(g, 2, 13, 12, 1, "#2a3a22"); R(g, 4, 10, 2, 1, "#d8d0bc"); R(g, 11, 11, 2, 1, "#d8d0bc"); }),
    furnace: B(g => { R(g, 2, 4, 12, 10, "#5a5048"); R(g, 4, 1, 3, 4, "#4a4038"); R(g, 5, 0, 1, 1, "#8a8078"); R(g, 4, 7, 8, 7, "#14100c"); R(g, 5, 9, 6, 4, "#e8802c"); R(g, 6, 8, 4, 2, "#f0b443"); R(g, 7, 10, 2, 3, "#fff0b0"); R(g, 3, 5, 10, 1, "#7a7068"); R(g, 2, 14, 12, 1, "#2a2420"); R(g, 12, 2, 1, 1, "#9a9088"); R(g, 13, 1, 1, 1, "#7a7068"); }),
    camp: B(g => { R(g, 2, 8, 12, 6, "#8a6a3e"); R(g, 1, 7, 14, 1, "#6a4a28"); R(g, 3, 4, 10, 3, "#a8863e"); R(g, 5, 2, 6, 2, "#b8963e"); R(g, 6, 9, 4, 5, "#1a1008"); R(g, 3, 9, 2, 2, "#e8b440"); R(g, 11, 9, 2, 2, "#e8b440"); R(g, 12, 0, 1, 5, "#7a5a34"); R(g, 13, 0, 3, 2, "#a82a1c"); R(g, 2, 14, 12, 1, "#3e2a14"); }),
    den: B(g => { R(g, 2, 7, 12, 7, "#3a2d1a"); R(g, 3, 5, 10, 2, "#4a3a22"); R(g, 5, 3, 6, 2, "#58462a"); R(g, 5, 8, 6, 6, "#0c0906"); R(g, 6, 9, 1, 1, "#e8c840"); R(g, 9, 9, 1, 1, "#e8c840"); R(g, 1, 3, 1, 6, "#c0c0c8"); R(g, 14, 3, 1, 6, "#c0c0c8"); R(g, 0, 9, 3, 1, "#7a5a34"); R(g, 13, 9, 3, 1, "#7a5a34"); R(g, 2, 14, 12, 1, "#1e160c"); }),
    rats: B(g => { R(g, 2, 8, 12, 6, "#4a3c26"); R(g, 4, 7, 8, 1, "#4a3c26"); R(g, 4, 8, 8, 5, "#0e0a06"); R(g, 5, 9, 1, 1, "#e8a0a0"); R(g, 7, 10, 1, 1, "#e8a0a0"); R(g, 10, 9, 1, 1, "#e8a0a0"); R(g, 11, 3, 1, 4, "#e8d8a0"); R(g, 10, 2, 3, 1, "#e8d8a0"); R(g, 12, 6, 2, 1, "#c0a060"); R(g, 1, 4, 3, 3, "#5a5a62"); R(g, 1, 4, 3, 1, "#8a8a92"); R(g, 2, 14, 12, 1, "#241c10"); }),
    hills: B(g => { R(g, 0, 9, 16, 5, "#3a6a34"); R(g, 2, 6, 12, 3, "#468040"); R(g, 5, 4, 6, 2, "#52964a"); R(g, 7, 3, 2, 1, "#6ab062"); R(g, 3, 7, 2, 1, "#6ab062"); R(g, 11, 9, 2, 2, "#e8d878"); R(g, 5, 10, 2, 3, "#14121a"); R(g, 5, 10, 1, 1, "#e8c040"); R(g, 4, 11, 4, 1, "#14121a"); R(g, 3, 12, 2, 1, "#14121a"); R(g, 7, 12, 2, 1, "#14121a"); R(g, 0, 14, 16, 1, "#26442a"); }),
    swamp: B(g => { R(g, 0, 8, 16, 6, "#2a3a2a"); R(g, 1, 9, 14, 3, "#3a5a48"); R(g, 3, 10, 5, 1, "#6a9a88"); R(g, 9, 11, 4, 1, "#6a9a88"); for (const [x, h] of [[2, 6], [4, 7], [12, 6], [14, 5]]) { R(g, x, 9 - h, 1, h, "#5a7a3a"); R(g, x, 9 - h - 1, 1, 2, "#7a4a2a"); } R(g, 7, 6, 3, 2, "#d8d0bc"); R(g, 7, 6, 1, 1, "#1a1820"); R(g, 9, 6, 1, 1, "#1a1820"); R(g, 7, 8, 3, 1, "#c8c0ac"); R(g, 6, 13, 6, 1, "#1a2a1c"); }),
    lair: B(g => { R(g, 0, 0, 16, 16, "rgba(0,0,0,0)"); const c = "#e0e0ea"; for (let i = 0; i < 16; i++) { R(g, i, i, 1, 1, c); R(g, 15 - i, i, 1, 1, c); } R(g, 7, 0, 2, 16, "#c0c0cc"); R(g, 0, 7, 16, 2, "#c0c0cc"); R(g, 6, 6, 4, 4, "#14121a"); R(g, 5, 7, 1, 2, "#14121a"); R(g, 10, 7, 1, 2, "#14121a"); R(g, 7, 5, 2, 1, "#14121a"); R(g, 7, 10, 2, 1, "#14121a"); R(g, 7, 7, 1, 1, "#d82a2a"); R(g, 8, 7, 1, 1, "#d82a2a"); }),
    heart: B(g => { R(g, 6, 1, 4, 3, "#e870c8"); R(g, 4, 3, 8, 8, "#c84ab0"); R(g, 5, 11, 6, 2, "#a03a90"); R(g, 7, 13, 2, 1, "#7a2a70"); R(g, 6, 3, 2, 5, "#f8a8e8"); R(g, 9, 6, 2, 4, "#e060c0"); R(g, 2, 7, 2, 4, "#a84aa0"); R(g, 12, 6, 2, 4, "#a84aa0"); R(g, 1, 14, 14, 1, "#3a1a38"); R(g, 7, 0, 2, 1, "#ffd8f4"); }),
  };
  const altar = col => B(g => { R(g, 2, 11, 12, 3, "#6a6878"); R(g, 3, 8, 10, 3, "#7e7c8c"); R(g, 5, 7, 6, 1, "#8e8c9c"); R(g, 6, 3, 4, 4, col[0]); R(g, 7, 2, 2, 1, col[1]); R(g, 7, 4, 1, 2, col[1]); R(g, 1, 14, 14, 1, "#26242e"); R(g, 4, 12, 8, 1, "#5a5868"); });
  for (const [k, c] of Object.entries({ air: ["#a0d8f0", "#e8faff"], water: ["#3a8ad0", "#a0d0ff"], fire: ["#e86020", "#ffd070"], earth: ["#9a7a4a", "#d8c090"] })) big["altar-" + k] = altar(c);
  const sets = { goblin: ["tent", "fire", "bones", "spear", "tufts"], beast: ["tree", "bush", "tracks", "rock", "shroom"], undead: ["tomb", "cross", "skull", "ribs", "crack"], stone: ["crystal", "rocks", "moss", "rune", "boulder"], pond: ["pond1", "pond2", "pond3"], ruins: ["ruin1", "ruin2", "ruin3", "ruin4"],
    den: ["bag", "bones", "spear", "tufts"], camp: ["hut", "tent", "fire", "tufts"], warren: ["hole", "bones", "tracks", "hole"], cave: ["stalag", "rock", "bones", "stalag"], swamp: ["reed", "pond1", "reed", "pond2", "shroom"],
    web: ["tree", "web", "bush", "web"], void: ["rune", "crack", "rune", "crack"], hills: ["rock", "tracks", "tufts", "bush"], crypt: ["tomb", "skull", "crack", "cross"], furnace: ["fire", "rocks", "crack", "bones"], bonefield: ["ribs", "skull", "bones", "tomb"],
    mines: ["rocks", "wind", "rune", "crack"], lake: ["pond1", "pond3", "pond2", "wind"], lava: ["lavacrack", "rocks", "fire", "lavacrack"], garden: ["crystal", "crystal2", "crystal", "moss"], safe: ["rock"] };
  const img = (u, x, y, w, h) => `<image href="${u}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" style="image-rendering:pixelated" pointer-events="none"/>`;
  return {
    ok: !!(dark && urls.goblin[0] && spr.tent && big.nest), VARS,
    defs: () => Object.entries(urls).map(([z, a]) => a.map((u, v) => `<pattern id="px-${z}-${v}" width="1" height="1" patternContentUnits="objectBoundingBox">${img(u, 0, 0, 1, 1)}</pattern>`).join("")).join("") + `<pattern id="px-dark" width="1" height="1" patternContentUnits="objectBoundingBox">${img(dark, 0, 0, 1, 1)}</pattern>`,
    fill: (style, h) => `url(#px-${STY[style] ? style : "goblin"}-${h % VARS})`,
    sprite: (style, i) => { const set = sets[style] || sets.goblin, name = set[i % set.length]; return img(spr[name], -12, -12, 24, 24); },
    big: (name, w = 48) => (big[name] ? img(big[name], -w / 2, -w / 2, w, w) : ""),
    has: name => !!big[name],
  };
})();
// Стиль плитки 2 этажа — по месту (логова, топь, паучьи кроны…); на 1 этаже — по зоне.
const PLACE_STYLE = [[/Ведьмин лес/, "void"], [/Сердце этажа/, "garden"], [/^Звон$/, "mines"], [/Храм изваяний/, "crypt"], [/Лагерь орков/, "camp"], [/Зона ловушек/, "holes"], [/Пылающие земли/, "lava"], [/Охотничьи угодья/, "beast"], 
  [/Крысиные норы|Логово крысолова/, "warren"], [/Логово воров/, "den"], [/Руины/, "ruins"], [/Поселение/, "camp"], [/Медвежья пещера/, "cave"], [/Топь/, "swamp"], [/Паучьи кроны/, "web"], [/Волчьи холмы/, "hills"],
  [/Склеп/, "crypt"], [/Пепельная печь/, "furnace"], [/Костяные поля/, "bonefield"], [/Ветряные шахты/, "mines"], [/озеро/, "lake"], [/Лавовые/, "lava"], [/Кристальный сад/, "garden"]];
const tileStyle = (x, y) => {
  const r = state.run;
  if (r && r.floor >= 2) { const pl = FL().variant.placeAt(x, y); if (pl) for (const [re, s] of PLACE_STYLE) if (re.test(pl.name)) return s; }
  return tileZone(x, y);
};
// Особая клетка (крупный рисунок на плитке): фиксированные места по варианту + гнездо ворон и часовня-колокольня, которые стоят случайно.
const tileBig = (x, y) => {
  const r = state.run; if (!PX.ok || !r || r.floor !== 2) return "";
  const k = tkey(x, y), sp = r.sp && r.sp.v === r.variant ? r.sp : null;
  const seen = (r.visited || []).includes(k) || tkey(r.pos.x, r.pos.y) === k;          // случайные места видны, только когда отряд там побывал
  if (sp && sp.nest && sp.nest.at === k && seen) return "nest";
  if (sp && sp.chapel && sp.chapel.at === k && seen) return "bell";
  const fixed = { goblin: { "1,5": "rats", "1,1": "den", "8,2": "camp" }, beast: { "0,0": "cave", "10,10": "swamp", "9,5": "lair", "5,4": "hills" }, undead: { "7,3": "kurgan", "0,0": "crypt", "10,10": "furnace" },
    stone: { "0,0": "altar-air", "10,5": "altar-water", "10,10": "altar-fire", "5,5": "heart" } };
  if (r.variant === "stone" && sp && sp.stone && sp.stone.earth === k) return "altar-earth";
  return (fixed[r.variant] || {})[k] || "";
};
const tileFill = (x, y) => (PX.ok ? PX.fill(tileStyle(x, y), tileHash(x, y, 5)) : `url(#tile-${tileZone(x, y)})`);
// Рисунки квадрата в его локальных координатах (центр 0,0); 2–3 штуки по краям, середина свободна под отряд.
function tileDeco(x, y) {
  const zone = tileZone(x, y);
  if (zone === "safe") return `<g opacity=".5" stroke="#2a2016" stroke-width="1.2" fill="none"><path d="M-28 -9 H28 M-28 9 H28 M-10 -28 V-9 M10 -9 V9 M-10 9 V28 M18 -28 V-9 M-18 -9 V9 M18 9 V28"/></g>`;
  const set = isWaterTile(x, y) ? DECO.pond : isRuins(x, y) ? DECO.ruins : DECO[zone], big = tileBig(x, y), webbed = PX.ok && state.run && state.run.sp && state.run.sp.web && state.run.sp.web[tkey(x, y)];
  const n = big ? 0 : PX.ok ? 1 + tileHash(x, y, 1) % 2 : 2 + tileHash(x, y, 1) % 2, used = new Set(), out = [];          // пиксельные значки крупнее — их меньше
  if (big) out.push(`<g transform="translate(0 -2)">${PX.big(big, 54)}</g>`);
  if (webbed) out.push(`<g transform="translate(-14 -14) scale(1.5)" opacity=".9">${PX.sprite("web", 1)}</g>`, `<g transform="translate(16 15) scale(1.1)" opacity=".8">${PX.sprite("web", 3)}</g>`);
  for (let i = 0; i < n; i++) {
    let s = tileHash(x, y, 10 + i) % DECO_SLOTS.length;
    while (used.has(s)) s = (s + 1) % DECO_SLOTS.length;
    used.add(s);
    const [dx, dy] = DECO_SLOTS[s], sc = 1 + (tileHash(x, y, 20 + i) % 4) * .1;
    if (PX.ok) { const key = isWaterTile(x, y) && tileStyle(x, y) === zone ? "pond" : tileStyle(x, y) !== zone ? tileStyle(x, y) : isRuins(x, y) ? "ruins" : zone; out.push(`<g transform="translate(${dx} ${dy}) scale(${(sc * 1.05).toFixed(2)})">${PX.sprite(key, tileHash(x, y, 30 + i))}</g>`); continue; }
    out.push(`<g transform="translate(${dx} ${dy}) scale(${sc})">${set[tileHash(x, y, 30 + i) % set.length]}</g>`);
  }
  return out.join("");
}
/* ----- иконки (рисуются вокруг 0,0) ----- */
const ICON = {
  statue: `<rect x="-13" y="9" width="26" height="8" rx="1" fill="#6b6f6a"/><rect x="-9" y="4" width="18" height="6" fill="#8f938c"/>
    <path d="M-7 4 L-6 -7 Q0 -10 6 -7 L7 4Z" fill="#b5b9b2"/><circle cx="0" cy="-13" r="5" fill="#c9cdc6"/>
    <path d="M-6 -6 L-13 -14 M6 -6 L13 -14" stroke="#b5b9b2" stroke-width="2.5" stroke-linecap="round"/>`,
  portalRing: `<circle r="18" fill="#1a0f22" stroke="#9a6ad8" stroke-width="2.5"/><circle r="14" fill="none" stroke="#c9a2ff" stroke-width="1.2" stroke-dasharray="3 3" opacity=".7"/>`,
  goblin: `<circle r="11" fill="#2a3a14"/><image href="${ART.monsterFace("goblin")}" x="-11" y="-11" width="22" height="22" clip-path="url(#pclip)"/>`,
  zombie: `<circle r="10" fill="#7d8f6a" stroke="#3a4430"/><path d="M-6 -4 l3 3 m0 -3 l-3 3 M3 -4 l3 3 m0 -3 l-3 3" stroke="#1d2216" stroke-width="1.5"/><path d="M-5 5 h10 M-3 3.5 v3 M0 3.5 v3 M3 3.5 v3" stroke="#1d2216" stroke-width="1.1"/>`,
  wolf: `<path d="M-10 -10 L-5 -1 L-8 4 L0 11 L8 4 L5 -1 L10 -10 L3 -4 L-3 -4Z" fill="#8a8f96" stroke="#3a3f44" stroke-width="1"/><circle cx="-3" cy="1" r="1.4" fill="#f0d060"/><circle cx="3" cy="1" r="1.4" fill="#f0d060"/><path d="M-1.5 7 h3" stroke="#222" stroke-width="1.4"/>`,
  stone: `<path d="M-10 7 L-8 -4 L-1 -10 L8 -7 L10 3 L3 9Z" fill="#8e8a80" stroke="#4a463e"/><path d="M-2 -7 L0 0 L-4 6 M0 0 L5 2" stroke="#4a463e" fill="none" stroke-width="1.1"/>`,
  moon: `<g transform="translate(18 -18) scale(.55)" opacity=".75"><path d="M6 -10 A12 12 0 1 0 6 10 A9 9 0 1 1 6 -10Z" fill="#8a7a5a"/></g>`,
  party: `<circle r="14" fill="#d6a64c" stroke="#1d140a" stroke-width="2"/><path d="M0 -8 L7 -5 V1 C7 5 4 8 0 9 C-4 8 -7 5 -7 1 V-5Z" fill="#1d140a"/>`,
};
const portalIcon = kind => ICON.portalRing + ICON[kind];
// Портал клетки: на 1 этаже — по зоне, на 2 этаже вход (значок своей зоны) и выход (стрелка вверх).
function portalIconAt(x, y) {
  const k = FL().portals[tkey(x, y)];
  if (k === "f3in") return ICON.portalRing + `<path d="M0 -8 V8 M-6 2 L0 9 L6 2" fill="none" stroke="#c9a2ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (k === "f3next") return `<g opacity=".55">${ICON.portalRing}<path d="M0 8 V-8 M-6 -2 L0 -9 L6 -2" fill="none" stroke="#8a7a9a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  if (k === "exit") return ICON.portalRing + `<path d="M0 8 V-8 M-6 -2 L0 -9 L6 -2" fill="none" stroke="#c9a2ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  return portalIcon(k === "entry" ? FL().variant.portalKind : k);
}
function portalName(x, y) {
  const k = FL().portals[tkey(x, y)];
  return k === "entry" ? "Портал на 1 этаж" : k === "exit" ? "Портал на 3 этаж" : k === "f3in" ? "Портал на 2 этаж" : k === "f3next" ? "Портал дальше (не активен)" : PORTAL_NAME[k];
}
function tileIcon(x, y) {
  const t = tileType(x, y);
  if (t === "statue") return ICON.statue;
  if (t === "portal") return portalIconAt(x, y);
  return "";
}
const ICON_DEFS = `<clipPath id="pclip"><circle r="11"/></clipPath>
  <radialGradient id="torchGlow"><stop offset="0" stop-color="#f0b443" stop-opacity=".28"/><stop offset="1" stop-color="#f0b443" stop-opacity="0"/></radialGradient>
  <pattern id="wallHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V8" stroke="#3a2d1e" stroke-width="3"/></pattern>
  <radialGradient id="tileFloor" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#4a3c2a"/><stop offset="1" stop-color="#2a2016"/></radialGradient>
  ${PX.ok ? PX.defs() : ""}
  ${Object.entries(TILE_TINT).map(([k, [a, b]]) => `<radialGradient id="tile-${k}" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join("")}`;

/* ----- интерфейс захода ----- */
const freshUi = () => ({ phase: "menu", path: [], inv: false, sup: false, gm: false, map: false, zoom: 1, rest: null, kickCompass: false, justLit: false });
let dgUi = freshUi();

// Квадраты, которые можно выбрать в фазе движения: соседи (в тумане, знакомые или стена — стена выглядит как туман).
function candidates() {
  const r = state.run, from = dgUi.path.length ? dgUi.path[dgUi.path.length - 1] : r.pos;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: from.x + dx, y: from.y + dy }))
    .filter(t => !(t.x === r.pos.x && t.y === r.pos.y) && !dgUi.path.some(p => p.x === t.x && p.y === t.y));
}

function stageSvg() {
