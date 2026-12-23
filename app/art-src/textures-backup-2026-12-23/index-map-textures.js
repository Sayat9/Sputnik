/* ----- текстуры карты (вариант А, 26.10.2026; перерисованы 22.12.2026): мелкий пиксель-арт рисуется кодом — плитка 48×48, значок 28×28, особая клетка 48×48.
   Плитка = материал (трава, земля, камень, кладка, вода, лава…) + палитра от тени к свету. Считается один раз, когда впервые нужна, и лежит в общем скрытом <svg id="px-defs">,
   поэтому перерисовка карты не раздувает разметку и картинки не мигают. Старый вариант — app/art-src/textures-backup-2026-12-22 ----- */
const PX = (() => {
  const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seedOf = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const rgb = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)], cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const ramp = s => s.split(" ").map(c => rgb("#" + c));
  // Сглаженный шум (несколько октав), растянутый на 0…1
  function fbm(w, h, cell, oct, rnd, wrap) {          // wrap — без шва (размер кратен cell)
    const out = new Float32Array(w * h); let amp = 1;
    for (let o = 0; o < oct; o++, amp *= .5) {
      const c = Math.max(1.5, cell / 2 ** o), gw = Math.ceil(w / c) + 2, gh = Math.ceil(h / c) + 2, g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = rnd(); if (wrap) { const n = Math.round(w / c); for (let i = 0; i < g.length; i++) g[i] = g[(((i / gw) | 0) % n) * gw + (i % gw) % n]; }
      for (let y = 0; y < h; y++) { const fy = y / c, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < w; x++) { const fx = x / c, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx); const k = iy * gw + ix, a = g[k] + (g[k + 1] - g[k]) * tx, b = g[k + gw] + (g[k + gw + 1] - g[k + gw]) * tx; out[y * w + x] += amp * (a + (b - a) * ty); } }
    }
    let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; } const d = hi - lo || 1; for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / d; return out;
  }
  // Камни неправильной формы: номер камня, расстояние до шва, сдвиг от середины камня
  function stones(w, h, size, rnd, jit = .75, wrap) {
    const gw = Math.ceil(w / size) + 3, gh = Math.ceil(h / size) + 3, px = new Float32Array(gw * gh), py = new Float32Array(gw * gh), b = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const k = j * gw + i; px[k] = (i - 1 + .5 + (rnd() - .5) * jit) * size; py[k] = (j - 1 + .5 + (rnd() - .5) * jit) * size; b[k] = rnd(); }
    if (wrap) { const n = Math.round(w / size), m = v => (v + n) % n; for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const a = m(i - 1), c = m(j - 1), k = j * gw + i, q = (c + 1) * gw + a + 1; if (q === k) continue; px[k] = px[q] + (i - 1 - a) * size; py[k] = py[q] + (j - 1 - c) * size; b[k] = b[q]; } }
    const id = new Int32Array(w * h), e = new Float32Array(w * h), dx = new Float32Array(w * h), dy = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ci = (x / size | 0) + 1, cj = (y / size | 0) + 1; let d1 = 1e9, d2 = 1e9, k1 = 0;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { if (i < 0 || j < 0 || i >= gw || j >= gh) continue; const k = j * gw + i, ax = x - px[k], ay = y - py[k], d = Math.sqrt(ax * ax + ay * ay); if (d < d1) { d2 = d1; d1 = d; k1 = k; } else if (d < d2) d2 = d; }
      const q = y * w + x; id[q] = k1; e[q] = d2 - d1; dx[q] = (x - px[k1]) / size; dy[q] = (y - py[k1]) / size;
    }
    return { id, e, dx, dy, b };
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16 - .5);
  // Холст из пикселей: t — свет от 0 (тень) до 1 (блик) по палитре; dith — мягкая сетка между тонами
  function Pix(w, h) {
    const d = new Uint8ClampedArray(w * h * 4);
    const P = {
      w, h, d,
      put(x, y, c, a = 1) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return; const i = (y * w + x) * 4, A = d[i + 3] / 255; if (a >= 1 || !A) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.max(d[i + 3], a * 255); return; } for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * (1 - a) + c[k] * a; d[i + 3] = Math.max(d[i + 3], a * 255); },
      tone(r, t, x, y, dith = .7) { return r[cl(Math.floor(t * r.length + BAYER[(y & 3) * 4 + (x & 3)] * dith), 0, r.length - 1)]; },
      lit(x, y, r, t, a = 1, dith = .7) { x = Math.floor(x); y = Math.floor(y); P.put(x, y, P.tone(r, t, x, y, dith), a); },
      mul(x, y, k) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; },
      has(x, y) { return x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0; },
      line(x0, y0, x1, y1, c, a = 1, wd = 1) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * (wd > 1 ? 1.6 : 1))); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (wd <= 1) P.put(Math.round(x), Math.round(y), c, a); else for (let v = 0; v < wd; v++) for (let u = 0; u < wd; u++) P.put(x - wd / 2 + u + .5, y - wd / 2 + v + .5, c, a); } },
      path(pts, c, a = 1, wd = 1) { for (let i = 1; i < pts.length; i++) P.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c, a, wd); },
      // объёмный шар/эллипс: свет сверху слева
      ball(cx, cy, rx, ry, r, lo = 0, hi = 1, a = 1) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const nx = (x + .5 - cx) / rx, ny = (y + .5 - cy) / ry, q = nx * nx + ny * ny; if (q > 1) continue; const l = cl(.52 * Math.sqrt(1 - q) - .42 * nx - .62 * ny + .12); P.lit(x, y, r, lo + (hi - lo) * l, a, .5); } },
      // многоугольник: свет идёт от t0 (слева сверху) к t1 (справа снизу)
      poly(pts, r, t0, t1 = t0, dir = [.45, .9], a = 1) {
        const pr = pts.map(p => p[0] * dir[0] + p[1] * dir[1]), a0 = Math.min(...pr), a1 = Math.max(...pr) - a0 || 1, y0 = Math.floor(Math.min(...pts.map(p => p[1]))), y1 = Math.ceil(Math.max(...pts.map(p => p[1])));
        for (let y = y0; y < y1; y++) { const cy = y + .5, xs = []; for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; if ((ay <= cy) !== (by <= cy)) xs.push(ax + (cy - ay) * (bx - ax) / (by - ay)); } xs.sort((m, n) => m - n);
          for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) P.lit(x, y, r, t0 + (t1 - t0) * (x * dir[0] + y * dir[1] - a0) / a1, a, .5); }
      },
      rect(x, y, ww, hh, r, t0, t1 = t0) { P.poly([[x, y], [x + ww, y], [x + ww, y + hh], [x, y + hh]], r, t0, t1); },
      // тонкая тёмная обводка вокруг рисунка: цвет — от соседнего пикселя, только темнее
      outline(k = .34, al = .9) { const src = d.slice(), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (at(x, y)) continue; for (const [u, v] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (at(x + u, y + v) > 200) { const i = ((y + v) * w + x + u) * 4; P.put(x, y, [src[i] * k, src[i + 1] * k, src[i + 2] * k + 4], al); break; } } },
      shadow(cx, cy, rx, ry, a = .38) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const q = ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2; if (q > 1 || P.has(x, y)) continue; P.put(x, y, [8, 6, 10], a * (q > .55 ? .55 : 1)); } },
      glow(cx, cy, r, c, a = .5) { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) { const q = Math.hypot(x + .5 - cx, y + .5 - cy) / r; if (q < 1) P.put(x, y, c, a * (1 - q) ** 1.6); } },
      url() { const c = mkCanvas(w, h), g = c.getContext("2d"), im = g.createImageData(w, h); im.data.set(d); g.putImageData(im, 0, 0); return c.toDataURL(); },
    };
    return P;
  }
  // Палитры предметов: от тени к свету
  const M = {
    stone: ramp("23252b 363940 4c5057 666b72 868b90 abafb0"), warm: ramp("2a2620 3f392f 575042 716a59 8f8772 b1a991"), violet: ramp("23212c 353241 4b475a 656074 837e90 a7a2b0"), dark: ramp("0a0809 120e10 1c1719"),
    wood: ramp("23150c 382313 51351d 6d4a2a 8b633a ab8250"), leaf: ramp("14281a 1e3d22 2b552b 3d6f35 578b44 7ba95a"), leaf2: ramp("1b2c17 2a441e 3d5d28 557836 739448 98b163"), bone: ramp("5a4f40 82765f a89b80 c9bea2 e4dcc4 f6f1e0"),
    fire: ramp("7c1f0c bb3a10 e5671c f79a35 ffcf66 fff3c0"), cloth: ramp("352313 503619 6f4e27 916b39 b38a51 d2ad73"), iron: ramp("23282e 3a4148 565f67 7a848b a5aeb2 d9dfde"), gold: ramp("4b300c 7a5215 ab7a22 d6a437 f1cf68 fff0b2"),
    crys: ramp("12414f 1c6678 2e91a3 55bccb 96e3ea e2fdff"), crysb: ramp("16305a 20508a 3478b8 5fa4dc 9dd0f4 e6f7ff"), crysv: ramp("3a1048 641b74 9a33a4 cc5cc8 f09be4 ffe2fb"), water: ramp("12303f 194a5f 24667f 3a86a0 63abc0 a5d8e2"), red: ramp("3e0f0c 681a13 97291c c44530 e27857 f7b695"),
    thatch: ramp("3f2b10 604518 87662a ad8a40 cfae60 ecd48f"), moss: ramp("1b2c17 28431f 3a5c2b 527839 71944c"), mud: ramp("1d1510 2e2219 433324 5a4632 735c43 8f7657"), reed: ramp("2a3a18 415424 5f7332 829346 a9b466"), eye: ramp("e8b83a ffe98a"),
  };
  // Плитки: k — материал, r — палитра, o — особенности. Базовые — по зоне, остальные — по месту этажа и клеткам разломов.
  const STY = {
    goblin: ["dirt", "33261a 453423 58442c 6b5536 7e6641 94794f", { straw: 3, tufts: 2 }], beast: ["grass", "1d3323 27462a 335a30 436c37 567f41 6f944f", { flowers: 1 }], undead: ["dead", "22202e 2d2a3c 3a364b 49445b 5a546c 706a80"],
    stone: ["rock", "222b34 2e3943 3b4853 4a5964 5c6b77 74848e", { size: 17, moss: .7 }], safe: ["slabs", "3c2e1e 514029 685338 7d6748 927e5c a89670", { bw: 16, bh: 12 }],
    den: ["dirt", "20170f 2e2116 3d2e1f 4d3b28 5f4b33 746042", { peb: 7 }], camp: ["dirt", "42321e 584528 6e5834 846c42 9a8151 b09866", { straw: 16, peb: 3 }], warren: ["holes", "1f170f 2d2217 3d2f21 4f3e2c 624f38 786347"],
    ruins: ["slabs", "2b2b2a 3a3a37 4b4a45 5e5c55 727066 89867a", { bw: 15, bh: 10, moss: .6, chips: 1 }], cave: ["rock", "1d1f25 292b32 373942 464952 575b65 6e727b", { size: 14 }], swamp: ["swamp", "1a251a 253322 32432b 405335 516540 677b4f"],
    void: ["void", "130f20 1d172e 2a2140 392e55 4c3e6c 665689"], web: ["web", "16231a 1f3022 2a3f2b 374f34 47603f 5a734c"], hills: ["grass", "28462c 365b34 466f3d 598347 709754 8aab66", { flowers: 3, lumps: 1 }],
    crypt: ["slabs", "191822 24222f 302d3d 3e3a4c 4e4a5d 635e72", { bw: 18, bh: 13, moss: .72, chips: 1 }], furnace: ["ash", "1c1817 292220 382f2b 493e38 5b4e47 706259"], bonefield: ["bones", "3b362f 4e483e 625b4f 766f61 8b8373 a29a88"],
    mines: ["wind", "1c2631 283442 354454 445667 566a7b 6e8393"], lake: ["water", "133248 19425c 215471 2d6988 3e809f 5c9bb6"], lava: ["lava", "160f10 211718 2e2121 3d2c2b 4e3a37 624b46"], garden: ["facets", "182c45 213f5e 2d5678 3c6e93 5288ab 74a7c4"],
    traps: ["rock", "2f271c 41362a 544736 675944 7b6c54 928268", { size: 21, dirt: 1 }],
    // клетки разломов
    sand: ["sand", "5e4a2c 77603a 8f7649 a68c5a bca26d d2bb87"], ice: ["ice", "2c4a62 3d627c 527c96 6d98b0 8fb6c9 b9d7e2"], sewer: ["slabs", "1f1218 2d1a21 3d242c 4e3038 623f47 78525a", { bw: 13, bh: 9, moss: .7 }],
    dense: ["grass", "0f1c14 16281b 1e3522 28432a 345233 43633e"], stream: ["water", "17384a 1f4a5e 2a5f75 38778d 4e92a6 74b0bf"], glade: ["grass", "35522a 476833 5b7d3d 719249 8aa658 a5ba6e", { flowers: 6 }], hollow: ["planks", "2a1a10 3b2618 4e3421 62432b 775539 8e6a4a"],
    roots: ["roots", "1b130d 281c13 36271a 453323 56412d 6a523a"], lab: ["metal", "22262e 2f343e 3e4450 4e5563 616978 7b8391"], street: ["cobble", "2c241a 40352a 554839 6a5c49 80705a 988870", { size: 9 }], alley: ["cobble", "1c1712 29231c 373027 473e33 584e40 6c6151", { size: 8 }],
    roof: ["roof", "3b1812 56241a 713224 8a4431 a35b43 bd775b"], market: ["planks", "3f2d13 5a421c 745727 8d6e35 a68647 be9f60"], tavern: ["planks", "2c1a0d 432913 5a391c 714a27 885e36 a07549"], barracks: ["slabs", "272a31 343842 434853 545a65 676d78 7e848d", { bw: 16, bh: 11 }],
    workshop: ["planks", "261f16 372e21 493e2e 5b4e3b 6f614a 86775c"], denv: ["planks", "1f1319 2e1d28 3e2937 4e3646 614558 78596d"], oil: ["dirt", "2b2410 3d3418 504521 63572b 776a38 8e8049", { oil: 1 }], palace: ["carpet", "1f1930 2c2342 3a2f56 4b3e6b 5f5180 786a98"], gate: ["slabs", "2c2540 3b3354 4c4268 5e547c 736990 8b82a6", { bw: 18, bh: 13 }],
    field: ["field", "3d3214 54461d 6c5b28 857236 9f8a48 b9a45f"], grave: ["dead", "1f241f 2a312a 363e35 434c40 525c4d 66705e"], nave: ["carpet", "2a1820 3b212c 4e2c39 623948 774b5a 8f6371"], altarf: ["slabs", "33281c 463828 5a4936 6f5c46 857159 9d8a70", { bw: 24, bh: 24 }], coffin: ["slabs", "231a24 312433 403041 513e52 634e64 796279", { bw: 22, bh: 15, chips: 1 }],
    minef: ["rock", "151a22 1e252f 29313d 353f4c 434e5c 545f6e", { size: 15 }], crst: ["cobble", "1b242d 27323d 34414e 435260 546473 697a88", { size: 10 }], cpoint: ["facets", "201533 301f4a 433063 58427c 705795 8d73b0"], cheart: ["facets", "2c1138 431a52 5d276d 793888 9750a4 b870c0"], crcamp: ["dirt", "2b261c 3b3527 4c4534 5e5642 716852 877e66", { straw: 8 }], crshop: ["planks", "2d2a1a 3f3b26 534e33 686241 7d7651 948d67"],
  };
  const N = 48, VARS = 6, WET = ramp("122b2b 193c3a 234f4a 31655c 477d70 6b9b88"), GLOW = ramp("5a1409 93260d cc4715 f27a26 ffb552 ffe9a8"), SNOW = ramp("8fb3c6 b3cfdb d2e4ea eef7f9"), WHEAT = ramp("6a4f18 957428 bf9a3e e0c063 f6e199"), DRY = ramp("4c4522 6c622f 8f8242 b3a45c");
  const tuft = (p, x, y, r, rnd, n = 4, h = 5) => { for (let i = 0; i < n; i++) { const u = x + i * 1.5 - n * .75, lean = (i - (n - 1) / 2) * .8 + (rnd() - .5), hh = h * (.65 + rnd() * .5); p.line(u, y, u + lean, y - hh, p.tone(r, .35 + rnd() * .2, 0, 0, 0)); p.put(Math.round(u + lean), Math.round(y - hh), p.tone(r, .95, 0, 0, 0)); } };
  const pebble = (p, x, y, s, r) => { for (let i = -s; i <= s; i++) p.mul(x + i + 1, y + s * .75 + 1, .62); p.ball(x, y, s + .4, s * .75 + .4, r, .1, .95); };
  const crack = (p, x, y, len, rnd, c, hi) => { let a = rnd() * 6.28; for (let i = 0; i < len; i++) { a += (rnd() - .5) * 1.1; const nx = x + Math.cos(a) * 2.2, ny = y + Math.sin(a) * 2.2; if (hi) p.line(x + 1, y + 1, nx + 1, ny + 1, hi, .35); p.line(x, y, nx, ny, c, .85); x = nx; y = ny; } };
  const bone = (p, x, y, a, l) => { const u = Math.cos(a) * l, v = Math.sin(a) * l; p.line(x - u + 1, y - v + 1, x + u + 1, y + v + 1, [20, 16, 18], .4); p.line(x - u, y - v, x + u, y + v, M.bone[3]); for (const s of [-1, 1]) { p.put(x + u * s, y + v * s, M.bone[5]); p.put(x + u * s + (Math.abs(v) > Math.abs(u) ? 1 : 0), y + v * s + (Math.abs(v) > Math.abs(u) ? 0 : 1), M.bone[4]); } };
  const skullet = (p, x, y) => { p.ball(x, y, 3.2, 2.9, M.bone, .25, 1); p.rect(x - 2, y + 2, 4, 2, M.bone, .6, .4); p.put(x - 2, y, M.dark[0]); p.put(x - 1, y, M.dark[0]); p.put(x + 1, y, M.dark[0]); p.put(x + 2 - 1, y + 1, M.dark[1]); p.put(x - 2, y + 1, M.dark[1]); };
  // Материалы. Каждый красит всю плитку, потом кладёт мелочь.
  const MAT = {
    base(p, r, rnd, lo, hi, cell = 15, oct = 4) { const f = fbm(p.w, p.h, cell, oct, rnd); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.lit(x, y, r, lo + (hi - lo) * f[y * p.w + x]); return f; },
    dirt(p, r, rnd, o) {
      MAT.base(p, r, rnd, .14, .74, 17);
      if (o.oil) for (let i = 0; i < 3; i++) { const x = 8 + rnd() * 32, y = 8 + rnd() * 32, s = 4 + rnd() * 5; p.ball(x, y, s, s * .6, ramp("14100a 1d180e 2a2416 4a4229"), .1, .9, .8); }
      for (let i = 0; i < 16; i++) p.lit(rnd() * N, rnd() * N, r, rnd() < .5 ? .05 : .95, .7);
      for (let i = 0; i < (o.peb || 4); i++) pebble(p, 5 + rnd() * 38, 5 + rnd() * 38, 1 + rnd() * 1.6, M.warm);
      for (let i = 0; i < (o.straw || 0); i++) { const x = 4 + rnd() * 40, y = 4 + rnd() * 40, a = rnd() * 3.14, l = 2 + rnd() * 2.5, u = Math.cos(a) * l, v = Math.sin(a) * l * .7; p.line(x - u, y - v + 1, x + u, y + v + 1, [30, 22, 12], .4); p.line(x - u, y - v, x + u, y + v, M.thatch[3 + Math.floor(rnd() * 2)], .9); }
      for (let i = 0; i < (o.tufts || 0); i++) if (rnd() < .6) tuft(p, 7 + rnd() * 34, 10 + rnd() * 34, M.reed, rnd, 4, 4);
    },
    grass(p, r, rnd, o) {
      const f = MAT.base(p, r, rnd, .2, .62, 18, 3);
      if (o.lumps) for (let i = 0; i < 3; i++) { const cx = 8 + rnd() * 32, cy = 10 + rnd() * 30, s = 7 + rnd() * 5; for (let y = -s; y <= s; y++) for (let x = -s * 1.3; x <= s * 1.3; x++) { const q = (x / s / 1.3) ** 2 + (y / s) ** 2; if (q < 1) { const X = Math.floor(cx + x), Y = Math.floor(cy + y); if (X >= 0 && Y >= 0 && X < N && Y < N) p.lit(X, Y, r, .3 + .3 * f[Y * N + X] - y / s * .3 * (1 - q * .4)); } } }
      for (let i = 0; i < 130; i++) { const x = Math.floor(rnd() * N), y = 2 + Math.floor(rnd() * (N - 2)), t = .2 + .42 * f[y * N + x]; p.lit(x, y, r, t - .14, 1, 0); p.lit(x, y - 1, r, t + .16, 1, 0); if (rnd() < .4) p.lit(x + (rnd() < .5 ? -1 : 1), y - 2, r, t + .26, 1, 0); }
      for (let i = 0; i < 4; i++) tuft(p, 6 + rnd() * 36, 9 + rnd() * 36, r, rnd, 4, 5);
      const fl = [["#f4e6a0", "#d99a2a"], ["#f2f0ea", "#e2bd3c"], ["#c9b4ec", "#f2df8a"]]; for (let i = 0; i < (o.flowers || 0); i++) if (o.flowers > 1 || rnd() < .75) { const x = 5 + Math.floor(rnd() * 38), y = 6 + Math.floor(rnd() * 36), c = fl[Math.floor(rnd() * 3)].map(rgb); p.put(x, y + 2, r[1]); for (const [u, v] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) p.put(x + u, y + v, c[0]); p.put(x, y, c[1]); }
    },
    dead(p, r, rnd) {
      const f = MAT.base(p, r, rnd, .14, .7, 16); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (f[y * N + x] > .74) p.lit(x, y, M.moss, .1 + (f[y * N + x] - .74) * 2, .42);
      for (let i = 0; i < 2; i++) crack(p, 6 + rnd() * 36, 6 + rnd() * 36, 5 + rnd() * 4, rnd, r[0], r[5]); for (let i = 0; i < 4; i++) pebble(p, 5 + rnd() * 38, 5 + rnd() * 38, 1 + rnd() * 1.3, M.violet);
      if (rnd() < .6) bone(p, 8 + rnd() * 30, 8 + rnd() * 30, rnd() * 3, 3); tuft(p, 8 + rnd() * 32, 12 + rnd() * 30, DRY, rnd, 3, 4);
    },
    rock(p, r, rnd, o) {
      const s = stones(N, N, o.size || 15, rnd), f = fbm(N, N, 9, 3, rnd), m = fbm(N, N, 14, 3, rnd), g = o.dirt ? ramp("241b12 33271a 443524 56442f") : null;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, l = s.dx[q] + s.dy[q], e = s.e[q]; let t = .3 + s.b[s.id[q]] * .24 + (f[q] - .5) * .34 - l * .16;
        if (g && e < 4.2) { p.lit(x, y, g, .2 + f[q] * .8 - (e > 3 && l > 0 ? .3 : 0)); continue; } if (e < 1.3) t = .03 + f[q] * .1; else if (e < 2.7 + (g ? 2.6 : 0)) t += l < 0 ? .2 : -.16; p.lit(x, y, r, t);
        if (o.moss && m[q] > o.moss && e < 4 + (m[q] - o.moss) * 22) p.lit(x, y, M.moss, .2 + f[q] * .7, .85); }
      if (rnd() < .7) crack(p, 10 + rnd() * 28, 10 + rnd() * 28, 5, rnd, r[0], r[5]); for (let i = 0; i < 3; i++) pebble(p, 5 + rnd() * 38, 5 + rnd() * 38, 1 + rnd(), g ? M.warm : M.stone);
    },
    cobble(p, r, rnd, o) { const s = stones(N, N, o.size || 9, rnd, .55), f = fbm(N, N, 6, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, e = s.e[q]; p.lit(x, y, r, e < 1.1 ? .02 + f[q] * .08 : .34 + s.b[s.id[q]] * .2 + (f[q] - .5) * .2 - (s.dx[q] * .45 + s.dy[q] * .6) + (e < 2 ? -.08 : 0)); } },
    slabs(p, r, rnd, o) {
      const f = fbm(N, N, 8, 3, rnd), m = fbm(N, N, 13, 3, rnd), bh = o.bh, off0 = Math.floor(rnd() * bh);
      for (let j = -1; j * bh - off0 < N; j++) { const y0 = j * bh - off0; let x0 = -Math.floor(rnd() * o.bw); while (x0 < N) { const bw = Math.round(o.bw * (.8 + rnd() * .5)), b = rnd(), chip = o.chips && rnd() < .35 ? 2 + rnd() * 3 : 0, cs = rnd() < .5;
          for (let y = Math.max(0, y0); y < Math.min(N, y0 + bh); y++) for (let x = Math.max(0, x0); x < Math.min(N, x0 + bw); x++) { const u = x - x0, v = y - y0, q = y * N + x; let t = .32 + b * .2 + (f[q] - .5) * .36 - (v / bh - .5) * .1; const cd = (cs ? u : bw - 1 - u) + v; if (u === bw - 1 || v === bh - 1 || (chip && cd < chip)) t = .02 + f[q] * .1; else if (u === 0 || v === 0 || (chip && cd < chip + 1.4)) t += .2; else if (u === bw - 2 || v === bh - 2) t -= .15; p.lit(x, y, r, t); if (o.moss && m[q] > o.moss && (v > bh - 5 || u < 3 || m[q] > o.moss + .16)) p.lit(x, y, M.moss, .15 + f[q] * .7, .8); }
          x0 += bw; } }
      if (o.chips) crack(p, 10 + rnd() * 28, 10 + rnd() * 28, 5, rnd, r[0], r[5]);
    },
    planks(p, r, rnd) {
      const bh = 8, off = Math.floor(rnd() * bh);
      for (let j = 0; j * bh - off < N; j++) { const y0 = j * bh - off, b = rnd(), g = fbm(N, bh, 3, 2, rnd), k = fbm(Math.ceil(N / 7) + 1, bh, 2, 2, rnd), jx = 8 + Math.floor(rnd() * 32); for (let v = 0; v < bh; v++) for (let x = 0; x < N; x++) { const y = y0 + v; if (y < 0 || y >= N) continue; let t = .3 + b * .22 + (k[v * (Math.ceil(N / 7) + 1) + (x / 7 | 0)] - .5) * .34 + (g[v * N + x] - .5) * .1; if (v === bh - 1 || x === jx) t = .03; else if (v === 0) t += .16; else if (v === bh - 2) t -= .12; p.lit(x, y, r, t, 1, .4); } for (const u of [jx - 3, jx + 3]) { p.put(u, y0 + 2, r[0]); p.put(u, y0 + 5, r[0]); } if (rnd() < .35) { const kx = 4 + rnd() * 38; p.ball(kx, y0 + 3.5, 2.4, 1.6, r, .3, .05); } }
    },
    roof(p, r, rnd) { const tw = 8, th = 8; for (let j = -1; j < 8; j++) for (let i = -1; i < 8; i++) { const x0 = i * tw + (j & 1 ? tw / 2 : 0), y0 = j * th, b = rnd(); for (let v = 0; v < th + 3; v++) for (let u = 0; u < tw; u++) { const q = Math.abs(u - (tw - 1) / 2) / (tw / 2), end = th + 2.6 - q * q * 4.5; if (v > end) continue; const x = x0 + u, y = y0 + v; if (x < 0 || y < 0 || x >= N || y >= N) continue; p.lit(x, y, r, v > end - 1.2 ? .06 : .26 + b * .24 + v / th * .2 - (u === tw - 1 || u === 0 ? .2 : 0) - (v < 2 ? .16 : 0) + (u === 2 ? .1 : 0)); } } },
    water(p, r, rnd) {
      const f = fbm(N, N, 22, 3, rnd), a = fbm(N, N, 11, 2, rnd), b = fbm(N, N, 9, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, c = 1 - Math.abs(a[q] - b[q]) * 7; p.lit(x, y, r, .14 + f[q] * .42 + (c > .45 ? (c - .45) * .5 : 0)); }
      for (let i = 0; i < 7; i++) { const x = 3 + rnd() * 34, y = 4 + rnd() * 40, l = 5 + rnd() * 6; for (let u = 0; u < l; u++) { const v = Math.round(Math.sin(u / l * 3.14) * -1.6); p.lit(x + u, y + v, r, .98, .75); p.lit(x + u, y + v + 1, r, .1, .45); } }
    },
    swamp(p, r, rnd) {
      const f = fbm(N, N, 17, 3, rnd), g = fbm(N, N, 6, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, v = f[q]; if (v < .42) p.lit(x, y, WET, .62 - v * 1.1 + (g[q] - .5) * .25); else if (v < .47) p.lit(x, y, r, .02); else p.lit(x, y, r, .22 + (v - .47) * .7 + (g[q] - .5) * .3 + (v < .52 ? .16 : 0)); }
      const wet = (x, y) => f[Math.floor(y) * N + Math.floor(x)] < .36; for (let i = 0; i < 26; i++) { const x = 5 + rnd() * 38, y = 8 + rnd() * 34; if (wet(x, y)) { if (i % 3 === 0) { p.ball(x, y, 2.6, 1.6, M.leaf2, .35, .95); p.put(x + 1, y, WET[1]); } else p.line(x - 2, y, x + 2, y, WET[5], .6); } else if (i % 4 === 0) tuft(p, x, y, M.reed, rnd, 3, 6); }
    },
    lava(p, r, rnd) {
      const s = stones(N, N, 14, rnd, .85), f = fbm(N, N, 8, 3, rnd), h = fbm(N, N, 20, 2, rnd), k = .3 + rnd() * .6; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, e = s.e[q], hot = cl(h[q] * 1.45 - .42) * k; let t = .28 + s.b[s.id[q]] * .22 + (f[q] - .5) * .4 - (s.dx[q] + s.dy[q]) * .22; if (e < 1.5) { p.lit(x, y, GLOW, .12 + hot * .84 - e * .12); continue; } if (e < 2.6) t -= .16; p.lit(x, y, r, t); if (e < 5.5) p.put(x, y, GLOW[2], hot * .34 * (1 - (e - 1.5) / 4)); }
      for (let i = 0; i < 6; i++) p.put(rnd() * N, rnd() * N, GLOW[3 + Math.floor(rnd() * 2)], .8);
    },
    ash(p, r, rnd) { MAT.base(p, r, rnd, .12, .74, 15); for (let i = 0; i < 6; i++) pebble(p, 5 + rnd() * 38, 5 + rnd() * 38, 1 + rnd() * 1.6, r); for (let i = 0; i < 9; i++) { const x = 4 + Math.floor(rnd() * 40), y = 4 + Math.floor(rnd() * 40); p.glow(x + .5, y + .5, 4, GLOW[2], .6); p.put(x, y, GLOW[5]); p.put(x + 1, y, GLOW[3]); if (i % 2) p.put(x, y + 1, GLOW[3]); } crack(p, 10 + rnd() * 28, 10 + rnd() * 28, 5, rnd, r[0], null); },
    facets(p, r, rnd) { const s = stones(N, N, 14, rnd, .9), f = fbm(N, N, 10, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, e = s.e[q], b = s.b[s.id[q]]; let t = .18 + b * .42 - (s.dx[q] * (b - .5) + s.dy[q] * .5) * .5 + (f[q] - .5) * .12; if (e < 1) t = .92; else if (e < 2) t += .12; p.lit(x, y, r, t, 1, .5); } for (let i = 0; i < 4; i++) { const x = 6 + Math.floor(rnd() * 36), y = 6 + Math.floor(rnd() * 36), w = [240, 252, 255]; p.put(x, y, w); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.put(x + u, y + v, w, .5); if (i < 2) for (const [u, v] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) p.put(x + u, y + v, w, .25); } },
    sand(p, r, rnd) { const f = fbm(N, N, 24, 2, rnd), g = fbm(N, N, 5, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x, w = Math.sin((y + x * .22 + f[q] * 20) * .78); p.lit(x, y, r, .46 + w * .15 + (f[q] - .5) * .3 + (g[q] - .5) * .16); } for (let i = 0; i < 2; i++) pebble(p, 6 + rnd() * 36, 6 + rnd() * 36, 1 + rnd(), M.warm); if (rnd() < .35) tuft(p, 10 + rnd() * 28, 14 + rnd() * 26, DRY, rnd, 4, 5); },
    ice(p, r, rnd) { const f = fbm(N, N, 20, 3, rnd), s = fbm(N, N, 15, 3, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x; p.lit(x, y, r, .2 + f[q] * .55 + ((x + y * 2 + 60) % 29 < 3 ? .1 : 0)); if (s[q] > .66) p.lit(x, y, SNOW, (s[q] - .62) * 2.6 - (s[q] < .7 ? .1 : 0), .9); } for (let i = 0; i < 3; i++) crack(p, 6 + rnd() * 36, 6 + rnd() * 36, 6 + rnd() * 4, rnd, [226, 243, 250], [30, 60, 84]); },
    web(p, r, rnd, o) {
      MAT.grass(p, r, rnd, {}); const cor = Math.floor(rnd() * 4), cx = cor % 2 ? N - 1 : 0, cy = cor > 1 ? N - 1 : 0, sx = cor % 2 ? -1 : 1, sy = cor > 1 ? -1 : 1, n = 6, L = 50, w = [226, 230, 238], pt = (i, d) => { const a = (i + .05) / (n - .9) * 1.5708; return [cx + sx * Math.cos(a) * d, cy + sy * Math.sin(a) * d]; };
      for (let i = 0; i < n; i++) p.path([[cx, cy], pt(i, L)], w, .42); for (let k = 1; k < 6; k++) for (let i = 0; i < n - 1; i++) { const d = 7 + k * 7.2 + rnd() * 1.4, [ax, ay] = pt(i, d), [bx, by] = pt(i + 1, d), [mx, my] = pt(i + .5, d * .86); p.path([[ax, ay], [mx, my], [bx, by]], w, .5 - k * .03); if (rnd() < .22) p.put(mx, my, [250, 252, 255]); }
    },
    void(p, r, rnd) { const f = MAT.base(p, r, rnd, .08, .6, 18), m = fbm(N, N, 24, 3, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = y * N + x; if (m[q] > .55) p.put(x, y, [128, 108, 172], (m[q] - .55) * .7); } for (let i = 0; i < 2; i++) crack(p, 6 + rnd() * 36, 6 + rnd() * 36, 8, rnd, r[0], r[5]); for (let i = 0; i < 5; i++) { const x = 5 + rnd() * 38, y = 5 + rnd() * 38; p.glow(x, y, 3.5, [176, 150, 236], .55); p.put(x, y, [226, 212, 255]); } },
    bones(p, r, rnd) { MAT.base(p, r, rnd, .16, .76, 16); crack(p, 8 + rnd() * 32, 8 + rnd() * 32, 6, rnd, r[0], r[5]); for (let i = 0; i < 5; i++) bone(p, 6 + rnd() * 36, 6 + rnd() * 36, rnd() * 3.14, 2 + rnd() * 2.4); if (rnd() < .6) skullet(p, 9 + Math.floor(rnd() * 30), 9 + Math.floor(rnd() * 28)); },
    wind(p, r, rnd) { MAT.rock(p, r, rnd, { size: 16 }); const c = [186, 208, 224]; for (let i = 0; i < 2; i++) { const x = 5 + rnd() * 10, y = 11 + i * 21 + rnd() * 6, l = 20 + rnd() * 9; let px = x, py = y; for (let u = 1; u <= l; u++) { const X = x + u, Y = y + Math.sin(u / l * 3.6) * 2.4; p.line(px, py, X, Y, c, .1 + .5 * Math.sin(u / l * 3.14)); px = X; py = Y; } for (let a = 0; a < 5; a += .5) p.put(px + Math.sin(a) * 3.2, py - 3.2 + Math.cos(a) * 3.2, c, .5 - a * .08); } },
    holes(p, r, rnd) { MAT.dirt(p, r, rnd, { peb: 3 }); const n = 2 + (rnd() < .5 ? 1 : 0); for (let i = 0; i < n; i++) { const x = 10 + (i % 2) * 20 + rnd() * 8, y = 11 + i * 12 + rnd() * 5, s = 4 + rnd() * 2; p.ball(x, y - .6, s + 2.6, s * .75 + 2.4, r, .35, 1); p.ball(x, y + .4, s, s * .7, M.dark, .9, 0); for (let k = 0; k < 5; k++) p.lit(x - s + rnd() * s * 2, y + s * .7 + 2 + rnd() * 2, r, .9); } },
    field(p, r, rnd) { const f = fbm(N, N, 14, 3, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p.lit(x, y, r, .3 + Math.sin(y * .785) * .2 + (f[y * N + x] - .5) * .35); for (let j = 0; j < 6; j++) for (let i = 0; i < 9; i++) { const x = 2 + i * 5.4 + rnd() * 3, y = 8 + j * 8 + rnd() * 2; p.line(x, y, x + (rnd() - .5) * 2, y - 5, WHEAT[1]); p.put(x, y - 5, WHEAT[4]); p.put(x, y - 4, WHEAT[3]); p.put(x + 1, y - 4, WHEAT[2]); } },
    carpet(p, r, rnd) { const f = fbm(N, N, 9, 2, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const e = Math.min(x, y, N - 1 - x, N - 1 - y), k = Math.abs(((x + y) % 16) - 8) + Math.abs(((x - y + 160) % 16) - 8); let t = .36 + (f[y * N + x] - .5) * .2 + ((x ^ y) & 1 ? .03 : -.03); if (e > 7) t += k < 3 ? .26 : k > 13 ? -.12 : 0; p.lit(x, y, r, t); if (e === 4 || e === 6) p.lit(x, y, M.gold, .55 + (f[y * N + x] - .5) * .5, .75); } },
    metal(p, r, rnd) { const f = fbm(N, N, 14, 3, rnd); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x % 24, v = y % 24; let t = .4 + (((x / 24 | 0) + (y / 24 | 0)) % 2 ? .08 : 0) + (f[y * N + x] - .5) * .26; if (u === 23 || v === 23) t = .03; else if (u === 0 || v === 0) t += .22; else if (u === 22 || v === 22) t -= .14; p.lit(x, y, r, t); if ((u === 3 || u === 19) && (v === 3 || v === 19)) { p.lit(x, y, r, .95); p.lit(x + 1, y + 1, r, .05); } } if (rnd() < .5) p.ball(14 + rnd() * 20, 14 + rnd() * 20, 5, 3.4, ramp("2b4a35 3c6a48 57905f 86bd83"), .1, .9, .55); },
    roots(p, r, rnd) { MAT.base(p, r, rnd, .1, .66, 15); for (let i = 0; i < 5; i++) { let x = rnd() * N, y = rnd() < .5 ? 0 : N - 1, a = (y ? -1.57 : 1.57) + (rnd() - .5); for (let k = 0; k < 16; k++) { a += (rnd() - .5) * .8; const nx = x + Math.cos(a) * 3.4, ny = y + Math.sin(a) * 3.4, w = k < 9 ? 3 : 2; p.line(x + 1, y + 2, nx + 1, ny + 2, [10, 7, 5], .5, w); p.line(x, y, nx, ny, M.wood[2], 1, w); p.line(x - .5, y - 1, nx - .5, ny - 1, M.wood[4], .8, 1); x = nx; y = ny; } } },
  };
  // Кромка: плитка слегка приподнята — светлая грань сверху и слева, тень снизу и справа, к краям темнее
  function rim(p) { const n = p.w; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const e = Math.min(x, y, n - 1 - x, n - 1 - y); let k = e < 5 ? 1 - (5 - e) * .035 : 1; if (e === 0) k *= x === 0 || y === 0 ? 1.12 : .62; else if (e === 1) k *= x === 1 || y === 1 ? 1.2 : .82; if (k !== 1) p.mul(x, y, k); } }
  function tex(style, v) { const [k, r, o] = STY[style], p = Pix(N, N), rnd = rng(seedOf(style) + v * 7919); MAT[k](p, ramp(r), rnd, o || {}); rim(p); return p.url(); }
  function texDark(v) { const p = Pix(N, N), rnd = rng(77 + v * 131); MAT.base(p, ramp("0b0a0d 0f0d12 141118 1a161e 211c25"), rnd, 0, .95, 22, 3); rim(p); return p.url(); }
  // Порода вокруг пройденных клеток: тёмный камень без шва
  function texBed() { const n = 96, p = Pix(n, n), rnd = rng(4021), r = ramp("0b0907 110d0a 17120e 1e1813 261f18"), s = stones(n, n, 24, rnd, .8, true), f = fbm(n, n, 16, 3, rnd, true); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = y * n + x, e = s.e[q], l = s.dx[q] + s.dy[q]; p.lit(x, y, r, e < 1.6 ? .02 : .26 + s.b[s.id[q]] * .22 + (f[q] - .5) * .5 - l * .2 + (e < 3 ? (l < 0 ? .16 : -.14) : 0)); } return p.url(); }
  // Значки 28×28 (стоят на плитке) и особые клетки 48×48. ink — обводка, ground — тень на земле.
  const D0 = M.dark[0], ink = (p, k) => p.outline(k), sprite = (w, fn) => { const p = Pix(w, w); fn(p, rng(w * 31 + fn.toString().length)); return p.url(); };
  const flame = (p, x, y, s) => { p.poly([[x, y - s * 1.9], [x + s * .55, y - s * .9], [x + s, y - s * .3], [x + s * .75, y + s * .5], [x - s * .75, y + s * .5], [x - s, y - s * .3], [x - s * .5, y - s * .8]], M.fire, .42, .3); p.poly([[x + s * .1, y - s * 1.2], [x + s * .6, y - s * .2], [x + s * .4, y + s * .5], [x - s * .5, y + s * .5], [x - s * .6, y - s * .2]], M.fire, .62, .7); p.poly([[x, y - s * .5], [x + s * .34, y + s * .1], [x + s * .2, y + s * .5], [x - s * .3, y + s * .5], [x - s * .34, y + s * .1]], M.fire, .95, .85); };
  const tree1 = (p, x, y, s, r = M.leaf) => { p.rect(x - s * .16, y - s * .5, s * .34, s * .55, M.wood, .7, .2); p.ball(x - s * .42, y - s * .85, s * .5, s * .42, r, 0, .8); p.ball(x + s * .42, y - s * .8, s * .48, s * .42, r, 0, .62); p.ball(x, y - s * 1.2, s * .62, s * .55, r, .05, .98); for (const [u, v, t] of [[-.5, -1, .9], [-.15, -1.45, .98], [.2, -1.1, .75], [.45, -.85, .6], [-.3, -.75, .6]]) p.lit(x + s * u, y + s * v, r, t); };
  const crys1 = (p, x, y, w, h, r, tip = .3) => { const l = x - w / 2, q = x + w / 2, m = x - w * .1; p.poly([[x - w * .05, y - h], [m, y], [l, y - 1], [l, y - h * (1 - tip)]], r, .85, .5, [0, 1]); p.poly([[x - w * .05, y - h], [q, y - h * (1 - tip)], [q, y - 1], [m, y]], r, .55, .15, [0, 1]); p.line(m, y - h + 1, m, y - 2, r[5], .8); };
  const slab = (p, x, y, w, h, r = M.violet, t0 = .75, t1 = .3) => { const c = w * .3; p.poly([[x - w / 2 + c, y - h], [x + w / 2 - c, y - h], [x + w / 2, y - h + c], [x + w / 2, y], [x - w / 2, y], [x - w / 2, y - h + c]], r, t0, t1); p.line(x - w / 2, y - h + c + 1, x - w / 2, y - 1, r[5], .7); p.line(x - w / 2 + c, y - h, x + w / 2 - c - 1, y - h, r[5], .7); };
  const wall = (p, x, y, w, h, r, rnd, bh = 4, bw = 6) => { for (let j = 0; j * bh < h; j++) { let u = -(j % 2) * bw / 2; while (u < w) { const a = Math.max(0, u), b = Math.min(w, u + bw), t = .36 + rnd() * .34; p.rect(x + a, y + j * bh, b - a, Math.min(bh, h - j * bh), r, t + .08, t - .08); p.line(x + a, y + j * bh + bh - 1, x + b - 1, y + Math.min(h, j * bh + bh) - 1, r[0], .8); p.line(x + b - 1, y + j * bh, x + b - 1, y + Math.min(h, j * bh + bh) - 1, r[0], .55); u += bw; } } };
  const skull = (p, x, y, s) => { p.ball(x, y, s, s * .9, M.bone, .22, 1); p.rect(x - s * .55, y + s * .55, s * 1.1, s * .65, M.bone, .62, .36); p.ball(x - s * .4, y + s * .05, s * .3, s * .32, M.dark, .5, 0); p.ball(x + s * .42, y + s * .05, s * .3, s * .32, M.dark, .5, 0); p.put(x, y + s * .5, D0); for (const u of [-.3, 0, .3]) p.line(x + s * u, y + s * .8, x + s * u, y + s * 1.1, M.bone[0]); };
  const eyes = (p, x, y, g, c = M.eye[0]) => { p.put(x, y, c); p.put(x + g, y, c); p.put(x, y - 1, M.eye[1], .7); p.put(x + g, y - 1, M.eye[1], .7); };
  const grass = (p, x0, x1, y, rnd, r = M.leaf2, h = 3) => { for (let x = x0; x <= x1; x += 2) if (rnd() < .75) { p.line(x, y, x + (rnd() - .5) * 2, y - h * (.5 + rnd() * .6), r[2 + Math.floor(rnd() * 3)]); } };
  const pondAt = (p, cx, cy, rx, ry, rnd) => { p.ball(cx, cy + .6, rx + 1.6, ry + 1.6, M.mud, .3, .75); for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) { const q = (x / rx) ** 2 + (y / ry) ** 2; if (q <= 1) p.lit(cx + x, cy + y, M.water, .34 + y / ry * .22 - (q > .72 && y < 0 ? .26 : 0)); } for (let i = 0; i < 3; i++) { const x = cx - rx * .5 + rnd() * rx * .7, y = cy - ry * .3 + i * ry * .4; p.line(x, y, x + 3 + rnd() * 2, y, M.water[5], .8); } };
  const cattail = (p, x, y, h) => { p.line(x, y, x + .4, y - h, M.reed[3]); p.line(x - 1, y, x - 2.5, y - h * .55, M.reed[2]); p.rect(x - .5, y - h - 2, 2, 4, M.wood, .7, .4); };
  const webAt = (p, x, y, r, a = .75) => { const c = [226, 230, 240], n = 8, pt = (i, d) => [x + Math.cos(i / n * 6.283 + .2) * d, y + Math.sin(i / n * 6.283 + .2) * d]; for (let i = 0; i < n; i++) p.path([[x, y], pt(i, r)], c, a * .6); for (const k of r > 16 ? [.3, .52, .74, .95] : [.5, .92]) for (let i = 0; i < n; i++) p.path([pt(i, r * k), pt(i + .5, r * k * .86), pt(i + 1, r * k)], c, a); };
  const S = {
    tent: p => { p.poly([[14, 4], [25, 24], [3, 24]], M.cloth, .85, .45); p.poly([[14, 4], [25, 24], [14, 24]], M.cloth, .5, .18); p.poly([[13.5, 11], [18.5, 24], [9.5, 24]], M.dark, .5, .1); p.line(9, 23, 13, 11, M.cloth[5]); p.line(14, 5, 11, 1, M.wood[4]); p.line(14, 5, 17, 1, M.wood[3]); p.line(6, 19, 9, 13, M.cloth[1], .5); p.line(21, 17, 23, 21, M.cloth[0], .6); ink(p); p.shadow(14, 24.5, 13, 2.6); },
    fire: p => { p.glow(14, 15, 13, [255, 150, 50], .34); p.line(7, 22, 20, 18, M.wood[2], 1, 3); p.line(8, 18, 21, 22, M.wood[3], 1, 3); flame(p, 14, 17, 5.6); for (const [x, y] of [[5, 22], [9, 24], [14, 25], [19, 24], [23, 22]]) p.ball(x, y, 2.4, 2, M.stone, .1, .85); p.put(9, 7, M.fire[4]); p.put(18, 5, M.fire[3]); p.put(16, 3, M.fire[4], .7); },
    bones: p => { p.line(4, 21, 20, 13, M.bone[3], 1, 2); p.line(6, 12, 22, 22, M.bone[2], 1, 2); for (const [x, y] of [[4, 21], [20, 13], [6, 12], [22, 22]]) p.ball(x, y, 2, 2, M.bone, .4, 1); skull(p, 14, 13, 5.4); ink(p); p.shadow(14, 23, 11, 2.4); },
    spear: p => { p.line(6, 24, 20, 7, M.wood[3], 1, 2); p.poly([[24, 2], [23, 9], [17, 6]], M.iron, .95, .35); p.line(17, 9, 12, 12, M.red[3], 1, 2); p.line(17, 10, 15, 15, M.red[2], 1, 2); ink(p); p.shadow(7, 24.5, 6, 1.8); },
    tufts: (p, rnd) => { for (let i = 0; i < 13; i++) { const x = 5 + i * 1.5, l = (i - 6) * .55, h = 8 + rnd() * 8; p.line(x, 24, x + l, 24 - h, DRY[Math.floor(rnd() * 3)]); p.line(x + l * .8, 24 - h * .85, x + l, 24 - h, DRY[3]); } p.shadow(14, 24.5, 11, 2, .3); },
    tree: p => { tree1(p, 14, 24, 13); ink(p); p.shadow(14, 24.5, 10, 2.8); },
    bush: p => { p.ball(8, 19, 6, 5.5, M.leaf, 0, .7); p.ball(20, 19, 6, 5.5, M.leaf, 0, .6); p.ball(14, 15, 7.6, 7, M.leaf, .05, .92); for (const [x, y] of [[8, 17], [12, 20], [18, 14], [21, 19], [13, 12]]) { p.ball(x, y, 1.5, 1.5, M.red, .4, .95); } ink(p); p.shadow(14, 24, 12, 2.6); },
    tracks: p => { for (const [x, y, s] of [[8, 7, 1], [18, 11, -1], [9, 18, 1], [19, 23, -1]]) { for (let v = -1; v <= 1; v++) for (let u = -2; u <= 2; u++) if (Math.abs(u) + Math.abs(v) < 3) p.put(x + u, y + v, D0, .6); for (const u of [-3, -1, 1, 3]) { p.put(x + u, y - (Math.abs(u) > 2 ? 2 : 4), D0, .6); p.put(x + u, y - (Math.abs(u) > 2 ? 3 : 5), D0, .5); } p.put(x, y + 2, [230, 220, 190], .12 * s + .12); } },
    rock: p => { p.poly([[4, 23], [6, 14], [12, 9], [19, 10], [24, 17], [25, 23]], M.stone, .85, .2); p.poly([[6, 14], [12, 9], [19, 10], [14, 15]], M.stone, .98, .75); p.path([[14, 15], [16, 19], [15, 23]], M.stone[0], .7); p.ball(8, 22, 4, 2, M.moss, .3, .9); ink(p); p.shadow(15, 23.5, 12.5, 2.6); },
    shroom: p => { p.rect(11, 14, 5, 10, M.bone, .95, .45); p.ball(13.5, 12, 9.4, 7.5, M.red, .1, .85); p.poly([[4, 14], [23, 14], [20, 17], [7, 17]], M.bone, .55, .3); for (const [x, y, s] of [[9, 9, 1.7], [15, 7, 1.9], [19, 11, 1.4], [13, 12, 1.2]]) p.ball(x, y, s, s * .85, M.bone, .6, 1); p.rect(20, 20, 2, 4, M.bone, .8, .5); p.ball(21, 19, 3.4, 2.6, M.red, .2, .8); ink(p); p.shadow(14, 24.5, 10, 2.2); },
    tomb: (p, rnd) => { slab(p, 14, 24, 15, 20); p.rect(13, 9, 2, 9, M.violet, .12); p.rect(10, 11, 8, 2, M.violet, .12); p.path([[19, 5], [17, 9], [19, 12]], M.violet[0], .7); ink(p); grass(p, 5, 23, 25, rnd, M.moss, 4); p.shadow(14, 25, 11, 2.3); },
    cross: (p, rnd) => { p.poly([[12, 3], [16, 3], [16, 25], [12, 25]], M.violet, .8, .3); p.poly([[5, 8], [23, 8], [23, 12], [5, 12]], M.violet, .8, .4); p.line(12, 4, 12, 24, M.violet[5], .7); p.line(5, 8, 22, 8, M.violet[5], .7); ink(p); p.ball(14, 25, 7, 2.4, M.mud, .2, .7); grass(p, 7, 21, 25, rnd, M.moss, 3); p.shadow(14, 25.5, 10, 2); },
    skull: p => { skull(p, 14, 13, 8.6); p.line(18, 6, 16, 10, M.bone[0], .8); ink(p); p.shadow(14, 23.5, 9, 2.4); },
    ribs: p => { p.line(5, 20, 23, 16, M.bone[3], 1, 2); for (let i = 0; i < 5; i++) { const x = 7 + i * 3.6, y = 19.6 - i * .8, h = 9 + Math.sin(i / 4 * 3.14) * 5; p.path([[x, y], [x - 1.6, y - h * .55], [x + .6, y - h], [x + 3, y - h - 1]], M.bone[4]); p.path([[x + 1, y], [x - .6, y - h * .55], [x + 1.4, y - h + 1]], M.bone[1]); } ink(p); p.shadow(14, 20.5, 12, 2.4); },
    crack: (p, rnd) => { const pts = [[4, 5], [9, 9], [11, 14], [16, 17], [18, 22], [24, 25]]; p.path(pts.map(q => [q[0] + 1, q[1] + 1]), [150, 146, 160], .22); p.path(pts, D0, .85, 2); p.path([[11, 14], [7, 18], [6, 23]], D0, .8); p.path([[16, 17], [21, 14], [22, 9]], D0, .8); },
    crystal: p => { p.glow(14, 16, 13, [90, 210, 230], .3); crys1(p, 20, 23, 6, 11, M.crys); crys1(p, 7, 23, 6, 13, M.crys); crys1(p, 13.5, 24, 8, 20, M.crys); ink(p, .3); p.shadow(14, 24, 11, 2.4); },
    crystal2: p => { p.glow(14, 15, 13, [130, 180, 255], .32); crys1(p, 21, 23, 5, 14, M.crysb); crys1(p, 8, 23, 7, 11, M.crysb); crys1(p, 15, 24, 7, 22, M.crysb); ink(p, .3); p.shadow(14, 24, 11, 2.4); },
    rocks: p => { p.poly([[2, 23], [4, 16], [9, 13], [14, 17], [15, 23]], M.stone, .75, .2); p.poly([[12, 24], [14, 14], [20, 11], [25, 16], [26, 24]], M.stone, .85, .22); p.poly([[14, 14], [20, 11], [25, 16], [19, 17]], M.stone, .95, .7); p.ball(9, 25, 3, 1.8, M.stone, .2, .8); ink(p); p.shadow(14, 24, 13, 2.4); },
    moss: (p, rnd) => { p.ball(10, 18, 7, 4.4, M.moss, .1, .9); p.ball(18, 16, 7, 4.8, M.moss, .1, .95); p.ball(15, 21, 6.5, 3.4, M.moss, .1, .85); for (let i = 0; i < 9; i++) p.lit(6 + rnd() * 16, 14 + rnd() * 7, M.moss, .98); p.outline(.45, .6); },
    rune: p => { p.glow(14, 14, 13, [110, 210, 230], .26); p.poly([[8, 5], [19, 4], [23, 12], [21, 24], [7, 24], [4, 13]], M.stone, .72, .24); p.path([[14, 7], [10, 13], [14, 20], [18, 13], [14, 7]], M.crys[4], .95, 1); p.line(14, 10, 14, 17, M.crys[5]); p.line(12, 13, 16, 13, M.crys[5]); ink(p); p.shadow(14, 24.5, 11, 2.2); },
    boulder: p => { p.ball(14, 15, 10.6, 9.6, M.warm, .08, .98); p.path([[15, 7], [13, 12], [17, 16], [15, 21]], M.warm[0], .7); p.path([[17, 16], [21, 17]], M.warm[0], .6); p.ball(8, 22, 4, 2, M.moss, .2, .8); ink(p); p.shadow(14, 24, 11.5, 2.8); },
    pond1: (p, rnd) => { pondAt(p, 14, 15, 11, 7, rnd); p.ball(19, 18, 2.2, 1.4, M.leaf2, .4, .95); },
    pond2: (p, rnd) => { pondAt(p, 14, 18, 10, 6, rnd); cattail(p, 6, 17, 10); cattail(p, 9, 14, 9); cattail(p, 22, 16, 11); },
    pond3: (p, rnd) => { pondAt(p, 11, 11, 7, 4.4, rnd); pondAt(p, 19, 20, 6, 3.6, rnd); p.ball(9, 21, 2.4, 1.8, M.stone, .2, .9); },
    ruin1: (p, rnd) => { wall(p, 4, 10, 20, 15, M.warm, rnd); p.poly([[4, 10], [4, 5], [10, 5], [10, 10]], M.warm, .75, .4); p.poly([[17, 10], [18, 7], [22, 7], [22, 10]], M.warm, .65, .35); p.poly([[11, 25], [11, 18], [14, 15], [17, 18], [17, 25]], M.dark, .8, .1); ink(p); grass(p, 3, 25, 26, rnd, M.moss, 3); p.shadow(14, 25, 13, 2); },
    ruin2: (p, rnd) => { p.poly([[10, 7], [18, 7], [18, 23], [10, 23]], M.warm, .85, .3, [1, .1]); for (const x of [12, 15]) p.line(x, 8, x, 22, M.warm[1], .6); p.rect(8, 23, 12, 3, M.warm, .75, .35); p.poly([[8, 7], [8, 4], [13, 4], [15, 2], [18, 5], [20, 7]], M.warm, .95, .5); ink(p); p.ball(23, 24, 3, 2, M.warm, .2, .8); grass(p, 3, 9, 26, rnd, M.moss, 3); p.shadow(14, 25.5, 11, 2); },
    ruin3: (p, rnd) => { for (const [x, y, a, b] of [[6, 22, 5, 3.4], [21, 22, 5, 3.6], [13, 20, 7, 5], [17, 15, 5, 3.6], [10, 14, 4, 3]]) p.poly([[x - a, y + b], [x - a * .8, y - b * .6], [x + a * .4, y - b], [x + a, y + b * .2], [x + a * .8, y + b]], M.warm, .85, .3); ink(p); grass(p, 3, 25, 26, rnd, M.moss, 3); p.shadow(14, 25, 13, 2); },
    ruin4: (p, rnd) => { wall(p, 3, 13, 22, 12, M.warm, rnd); p.poly([[8, 13], [9, 6], [19, 6], [20, 13]], M.warm, .7, .4); p.poly([[11, 25], [11, 14], [13, 10], [15, 10], [17, 14], [17, 25]], M.dark, .9, .1); p.path([[10, 14], [12, 9], [16, 9], [18, 14]], M.warm[5], .7); ink(p); p.shadow(14, 25.5, 13, 2); },
    hut: p => { p.rect(5, 14, 18, 10, M.wood, .85, .5); for (const x of [8, 19]) p.line(x, 15, x, 23, M.wood[1], .7); p.poly([[14, 3], [27, 15], [1, 15]], M.thatch, .85, .4); for (let i = 0; i < 6; i++) p.line(14 + (i - 2.5) * .8, 5, 3 + i * 4.4, 15, M.thatch[i % 2 ? 1 : 5], .45); p.rect(11, 16, 6, 8, M.dark, .6, .1); p.rect(6, 17, 3, 3, M.fire, .72); p.rect(19, 17, 3, 3, M.fire, .6); ink(p); p.shadow(14, 24.5, 13, 2.2); },
    bag: p => { p.ball(12, 18, 8, 6.6, M.cloth, .1, .9); p.poly([[9, 13], [15, 13], [17, 8], [7, 8]], M.cloth, .8, .45); p.line(8, 12, 16, 12, M.red[3], 1, 2); for (const [x, y] of [[20, 23], [23, 24], [22, 21], [17, 24]]) p.ball(x, y, 1.9, 1.3, M.gold, .35, 1); p.poly([[21, 5], [23, 5], [23, 15], [21, 15]], M.iron, .95, .6); p.rect(19, 15, 6, 2, M.gold, .7, .4); p.rect(21, 17, 2, 3, M.wood, .6, .3); ink(p); p.shadow(14, 24.5, 12, 2.2); },
    hole: (p, rnd) => { p.ball(14, 15, 12, 9, M.mud, .25, 1); p.ball(14, 17, 8, 6, M.dark, .8, 0); eyes(p, 11, 17, 5, [226, 160, 140]); p.outline(.4, .7); p.shadow(14, 23, 12, 2.4); },
    stalag: p => { p.poly([[4, 24], [7, 12], [9, 8], [12, 24]], M.violet, .8, .25, [1, .3]); p.poly([[9, 25], [13, 9], [15, 2], [18, 12], [20, 25]], M.violet, .95, .2, [1, .2]); p.poly([[19, 24], [21, 15], [23, 11], [25, 24]], M.violet, .7, .2, [1, .3]); p.line(14, 5, 12, 20, M.violet[5], .6); ink(p); p.shadow(14, 24.5, 13, 2.2); },
    reed: p => { for (const [x, y, h] of [[6, 24, 14], [11, 25, 18], [16, 24, 15], [21, 25, 17]]) cattail(p, x, y, h); p.ball(14, 25, 11, 2.2, M.moss, .15, .7); },
    web: p => webAt(p, 14, 14, 13),
    lily: p => { for (const [x, y, s] of [[10, 17, 5.4], [20, 13, 4], [18, 22, 3.6]]) { p.ball(x, y, s, s * .62, M.leaf2, .35, .98); p.poly([[x, y], [x + s, y - s * .4], [x + s, y + s * .2]], M.water, .2); } p.ball(10, 14, 2.6, 2.2, ramp("b8527e e58aae f8c4d6 fff0f4"), .2, 1); p.put(10, 14, M.gold[4]); p.outline(.42, .55); },
    ripple: p => { for (const [r, a] of [[4, .75], [8, .5], [12, .28]]) for (let k = 0; k < 80; k++) { const t = k / 80 * 6.283; p.put(14 + Math.cos(t) * r, 15 + Math.sin(t) * r * .55, M.water[5], a * (Math.sin(t) < 0 ? 1 : .6)); } p.put(14, 15, [240, 252, 255], .9); },
    lavacrack: p => { const q = [[4, 4], [9, 9], [11, 14], [16, 17], [19, 23], [24, 25]]; for (const [x, y] of q) p.glow(x, y, 6, GLOW[2], .4); p.path(q, GLOW[1], 1, 3); p.path(q, GLOW[3], 1, 2); p.path([[11, 14], [7, 18], [5, 23]], GLOW[2], 1); p.path([[9, 9], [11, 14], [16, 17]], GLOW[5], 1); },
    wind: p => { for (const [x, y, l, a] of [[3, 9, 16, .85], [6, 16, 17, .7], [2, 23, 12, .6]]) { let q = [x, y]; for (let u = 1; u <= l; u++) { const n = [x + u, y + Math.sin(u / l * 3.4) * 1.6]; p.line(q[0], q[1], n[0], n[1], [192, 214, 230], a * (.35 + .65 * u / l)); q = n; } for (let k = 0; k < 4.6; k += .4) p.put(q[0] + Math.sin(k) * 3, q[1] - 3 + Math.cos(k) * 3, [214, 230, 242], a * (1 - k * .14)); } },
  };
  const altar = r => p => { p.glow(24, 13, 17, r[3], .5); p.rect(5, 38, 38, 6, M.violet, .6, .3); p.rect(9, 31, 30, 7, M.violet, .75, .4); p.rect(14, 26, 20, 5, M.violet, .9, .55); for (const x of [15, 24, 32]) p.line(x, 32, x, 37, M.violet[0], .5); p.line(5, 38, 42, 38, M.violet[5], .6); p.line(9, 31, 38, 31, M.violet[5], .6); p.ball(24, 16, 8.4, 9.4, r, .1, 1); p.ball(21, 12, 2.4, 2.6, r, .95, 1); ink(p, .32); p.shadow(24, 44, 22, 3.2); };
  const B = {
    nest: (p, rnd) => { p.poly([[21, 34], [27, 34], [29, 46], [19, 46]], M.wood, .6, .2); for (let i = 0; i < 46; i++) { const x = 7 + rnd() * 34, y = 27 + rnd() * 12 - Math.abs(x - 24) * .12; p.line(x - 5, y + rnd() * 4 - 2, x + 5, y + rnd() * 4 - 2, M.wood[1 + Math.floor(rnd() * 5)]); } for (const x of [17, 23, 29]) p.ball(x, 28, 3.2, 3.8, M.bone, .3, .95); p.ball(33, 15, 7, 6, M.violet, 0, .34); p.ball(38, 9, 4, 3.6, M.violet, 0, .4); p.poly([[41, 8], [47, 10], [41, 12]], M.gold, .7, .4); p.poly([[27, 13], [16, 19], [28, 21]], M.violet, .3, .05); p.put(39, 8, [240, 230, 200]); ink(p); p.poly([[4, 12], [9, 8], [12, 11], [15, 7], [20, 11], [13, 13]], M.dark, .6, .1); p.shadow(24, 45, 13, 2.6); },
    bell: (p, rnd) => { wall(p, 12, 16, 24, 28, M.stone, rnd, 5, 8); p.poly([[24, 2], [38, 16], [10, 16]], M.violet, .75, .25); p.poly([[17, 30], [17, 23], [21, 19], [27, 19], [31, 23], [31, 30]], M.dark, .8, .1); p.poly([[21, 28], [22, 22], [26, 22], [27, 28]], M.gold, .95, .4); p.rect(20, 28, 8, 1.4, M.gold, .6); p.put(24, 30, M.gold[2]); p.poly([[20, 44], [20, 37], [24, 34], [28, 37], [28, 44]], M.dark, .8, .1); ink(p); for (const [y, a] of [[36, .3], [41, .42], [45, .5]]) p.poly([[2, y + 3], [10, y - 1], [24, y + 1], [38, y - 1], [46, y + 3], [30, y + 4], [14, y + 4]], ramp("a8b0c4 c3cad8 dfe4ec"), .4, .8, [.4, .9], a); p.shadow(24, 45, 18, 2.6); },
    cave: p => { p.poly([[2, 44], [4, 24], [11, 11], [22, 5], [34, 8], [43, 21], [46, 44]], M.warm, .9, .2); p.poly([[11, 11], [22, 5], [34, 8], [28, 14], [16, 16]], M.warm, .98, .75); p.path([[8, 22], [12, 28], [9, 36]], M.warm[0], .6); p.path([[38, 18], [36, 25], [41, 31]], M.warm[0], .6); p.poly([[12, 44], [13, 28], [19, 20], [28, 20], [35, 28], [36, 44]], M.dark, .9, 0); p.ball(24, 37, 9, 7.6, M.wood, 0, .5); p.ball(18, 30, 2.4, 2.4, M.wood, .1, .5); p.ball(30, 30, 2.4, 2.4, M.wood, .1, .5); eyes(p, 21, 35, 6); p.ball(24, 40, 3, 2, M.wood, .5, .9); p.put(24, 39, D0); ink(p); p.shadow(24, 44.5, 23, 3); },
    crypt: (p, rnd) => { wall(p, 7, 18, 34, 26, M.violet, rnd, 6, 9); p.poly([[24, 3], [45, 18], [3, 18]], M.violet, .92, .3); p.poly([[24, 7], [37, 17], [11, 17]], M.violet, .35, .2); skull(p, 24, 12.5, 3.4); p.rect(8, 18, 5, 26, M.violet, .92, .4); p.rect(35, 18, 5, 26, M.violet, .7, .2); p.poly([[17, 44], [17, 28], [21, 23], [27, 23], [31, 28], [31, 44]], M.dark, .9, 0); p.line(24, 26, 24, 43, M.iron[1], .7); p.rect(3, 43, 42, 3, M.violet, .7, .4); ink(p); p.shadow(24, 46, 23, 2); },
    kurgan: (p, rnd) => { p.poly([[2, 44], [8, 30], [18, 21], [30, 21], [40, 30], [46, 44]], M.moss, .85, .2); grass(p, 6, 42, 42, rnd, M.moss, 5); p.poly([[17, 44], [18, 34], [30, 34], [31, 44]], M.dark, .8, 0); p.rect(14, 32, 20, 4, M.stone, .85, .4); p.rect(15, 36, 3, 8, M.stone, .7, .3); p.rect(30, 36, 3, 8, M.stone, .55, .2); p.poly([[22, 25], [22, 6], [24, 2], [26, 6], [26, 25]], M.iron, .98, .45, [1, .1]); p.rect(17, 8, 14, 3, M.gold, .8, .4); p.ball(9, 40, 3, 2.6, M.bone, .3, 1); p.ball(39, 41, 2.6, 2.2, M.bone, .3, 1); ink(p); p.shadow(24, 44.5, 23, 2.6); },
    furnace: (p, rnd) => { p.glow(24, 33, 23, [255, 130, 40], .35); p.rect(30, 3, 9, 14, M.warm, .6, .25); p.rect(28, 2, 13, 3, M.warm, .85, .5); wall(p, 6, 15, 36, 29, M.warm, rnd, 6, 9); p.rect(4, 13, 40, 4, M.warm, .9, .5); p.poly([[12, 44], [12, 30], [18, 23], [30, 23], [36, 30], [36, 44]], M.dark, .9, 0); p.poly([[14, 43], [14, 35], [34, 35], [34, 43]], M.fire, .15, .35); flame(p, 24, 38, 8); flame(p, 17, 40, 4); flame(p, 31, 40, 4); p.path([[12, 43], [12, 30], [18, 23], [30, 23], [36, 30], [36, 43]], M.fire[2], .6); ink(p); p.ball(36, 0, 5, 3, M.stone, .4, .8, .5); p.shadow(24, 45, 22, 2.6); },
    camp: (p, rnd) => { p.rect(8, 24, 32, 20, M.wood, .85, .45); for (let x = 12; x < 40; x += 5) p.line(x, 25, x, 43, M.wood[1], .6); p.poly([[24, 9], [46, 26], [2, 26]], M.thatch, .9, .35); for (let i = 0; i < 12; i++) p.line(24 + (i - 5.5) * .7, 12, 5 + i * 3.5, 25, M.thatch[i % 2 ? 1 : 5], .4); p.poly([[19, 44], [19, 32], [24, 28], [29, 32], [29, 44]], M.dark, .8, 0); p.rect(11, 31, 5, 5, M.fire, .78, .6); p.rect(32, 31, 5, 5, M.fire, .7, .5); p.line(24, 12, 24, 1, M.wood[4], 1, 2); p.poly([[25, 1], [36, 2], [32, 5], [36, 8], [25, 8]], M.red, .75, .4); ink(p); for (const x of [4, 42]) { p.line(x, 45, x, 34, M.wood[3], 1, 2); p.ball(x, 32, 2.8, 2.6, M.bone, .3, 1); } p.shadow(24, 45, 22, 2.6); },
    den: p => { p.poly([[4, 44], [6, 26], [14, 15], [24, 11], [34, 15], [42, 26], [44, 44]], M.mud, .85, .2); p.line(9, 27, 38, 22, M.wood[3], 1, 3); p.poly([[14, 44], [15, 31], [21, 25], [27, 25], [33, 31], [34, 44]], M.dark, .9, 0); eyes(p, 20, 34, 7); p.line(9, 41, 39, 5, M.wood[2], 1, 2); p.line(39, 41, 9, 5, M.wood[2], 1, 2); p.poly([[36, 9], [44, 0], [41, 11]], M.iron, .98, .5); p.poly([[12, 9], [4, 0], [7, 11]], M.iron, .98, .5); p.ball(38, 42, 4.4, 3.4, M.cloth, .2, .9); for (const [x, y] of [[33, 44], [41, 45], [36, 45]]) p.ball(x, y, 1.8, 1.2, M.gold, .4, 1); ink(p); p.shadow(24, 45, 22, 2.6); },
    rats: p => { p.ball(24, 32, 21, 13, M.mud, .2, 1); p.ball(22, 35, 13, 8.4, M.dark, .8, 0); eyes(p, 14, 34, 3, [226, 120, 110]); eyes(p, 22, 38, 3, [226, 120, 110]); eyes(p, 28, 33, 3, [226, 120, 110]); p.line(39, 40, 39, 10, M.wood[3], 1, 2); p.poly([[34, 10], [44, 10], [42, 4], [36, 4]], M.gold, .9, .45); p.rect(36, 10, 7, 5, M.fire, .85, .7); p.ball(9, 18, 6, 4.6, M.stone, 0, .8); p.ball(4, 15, 2.4, 2.4, M.red, .4, .9); p.path([[14, 20], [18, 23], [22, 21]], M.red[4], .9); p.put(6, 17, D0); ink(p); p.shadow(24, 44, 22, 2.6); },
    hills: p => { p.poly([[1, 44], [5, 30], [14, 19], [24, 14], [35, 19], [43, 30], [47, 44]], M.leaf, .95, .35); p.poly([[14, 19], [24, 14], [35, 19], [24, 25]], M.leaf, .98, .7); p.poly([[10, 44], [12, 32], [18, 26], [30, 26], [36, 32], [38, 44]], M.dark, .9, 0); p.poly([[14, 17], [21, 24], [27, 24], [34, 17], [35, 31], [30, 37], [26, 44], [22, 44], [18, 37], [13, 31]], M.stone, .85, .3); p.poly([[14, 17], [18, 22], [16, 26]], M.violet, .4, .2); p.poly([[34, 17], [30, 22], [32, 26]], M.violet, .3, .1); p.poly([[21, 32], [27, 32], [26, 42], [22, 42]], M.stone, .98, .7); p.poly([[17, 30], [22, 32], [18, 33]], M.eye, .2, .9); p.poly([[31, 30], [26, 32], [30, 33]], M.eye, .2, .9); p.poly([[22, 40], [26, 40], [24, 43]], M.dark, .3, 0); ink(p); p.shadow(24, 44.5, 23, 2.6); },
    swamp: (p, rnd) => { pondAt(p, 24, 31, 20, 11, rnd); p.poly([[12, 28], [26, 18], [40, 27], [37, 30], [26, 23], [15, 31]], M.wood, .6, .2); for (const [x, y, h] of [[5, 34, 20], [10, 27, 15], [41, 29, 18], [45, 36, 14]]) cattail(p, x, y, h); skull(p, 25, 33, 5); for (const [x, y] of [[15, 37], [35, 36]]) p.ball(x, y, 3.4, 2, M.leaf2, .4, .95); p.glow(17, 14, 8, [150, 230, 170], .5); p.ball(17, 14, 1.8, 1.8, ramp("9fe8b4 e6fff0"), .4, 1); p.outline(.4, .6); },
    lair: p => { webAt(p, 24, 24, 23, .8); p.ball(24, 30, 8.4, 9, M.violet, 0, .45); p.ball(24, 19, 5.6, 5, M.violet, .02, .5); for (const s of [-1, 1]) for (const [a, b, c, d] of [[5, 17, 14, 8], [6, 20, 18, 17], [6, 23, 17, 29], [5, 26, 13, 40]]) p.path([[24 + s * a, b], [24 + s * c, (b + d) / 2 - 3], [24 + s * (c + 2), d]], M.violet[1], 1, 2); p.poly([[24, 26], [27, 30], [24, 34], [21, 30]], M.red, .85, .4); for (const [x, y] of [[21, 18], [27, 18], [23, 16], [25, 16]]) p.put(x, y, M.red[4]); p.outline(.3, .7); },
    heart: p => { p.glow(24, 22, 24, [230, 90, 210], .5); crys1(p, 9, 41, 7, 18, M.crysv); crys1(p, 39, 41, 7, 20, M.crysv); crys1(p, 32, 43, 7, 14, M.crysv); crys1(p, 16, 43, 7, 13, M.crysv); p.poly([[24, 3], [36, 14], [34, 30], [24, 42], [14, 30], [12, 14]], M.crysv, .8, .3); p.poly([[24, 3], [24, 42], [14, 30], [12, 14]], M.crysv, .98, .5, [.3, .9]); p.poly([[24, 3], [29, 15], [24, 25], [18, 15]], M.crysv, .98, .72); p.line(24, 25, 24, 40, M.crysv[5], .7); ink(p, .3); p.shadow(24, 43, 21, 3); },
    statue: p => { p.glow(24, 20, 22, [255, 226, 160], .22); p.rect(7, 38, 34, 7, M.stone, .75, .35); p.rect(11, 32, 26, 6, M.stone, .92, .5); p.line(7, 38, 40, 38, M.stone[5], .7); p.line(11, 32, 36, 32, M.stone[5], .7); p.poly([[17, 32], [19, 16], [29, 16], [31, 32]], M.stone, .98, .4, [.9, .4]); for (const x of [21, 24, 27]) p.line(x, 20, x + (x - 24) * .3, 31, M.stone[1], .5); p.poly([[19, 17], [10, 6], [13, 3], [22, 14]], M.stone, .95, .6); p.poly([[29, 17], [38, 6], [35, 3], [26, 14]], M.stone, .75, .4); p.ball(24, 10, 5.2, 5.6, M.stone, .2, 1); p.line(21, 9, 22, 9, M.stone[0]); p.line(26, 9, 27, 9, M.stone[0]); p.ball(15, 43, 4, 2, M.moss, .2, .8, .8); ink(p); p.shadow(24, 45, 21, 2.8); },
    portal: p => { p.glow(24, 24, 24, [150, 90, 230], .42); for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const dx = x - 23.5, dy = y - 23.5, d = Math.hypot(dx, dy); if (d < 16) { const a = Math.atan2(dy, dx) + d * .32, w = Math.sin(a * 3) * .5 + .5; p.lit(x, y, ramp("120a1c 1e1030 321a50 4e2c7c 7446ac a878e0"), cl(.1 + w * .5 * (d / 16) + (d > 13 ? .22 : 0)), 1); } else if (d < 20.5) p.lit(x, y, M.violet, .42 - (dx * .5 + dy * .85) / 40 + (Math.floor((Math.atan2(dy, dx) + 3.2) / .524) % 2 ? .1 : -.02) + (d < 17 ? -.2 : 0)); } for (let i = 0; i < 12; i++) { const a = i * .5236 + .04; p.line(24 + Math.cos(a) * 16.4, 24 + Math.sin(a) * 16.4, 24 + Math.cos(a) * 20, 24 + Math.sin(a) * 20, M.violet[0], .8); if (i % 3 === 1) p.ball(24 + Math.cos(a + .26) * 18.3, 24 + Math.sin(a + .26) * 18.3, 1.8, 1.8, M.crysv, .5, 1); } p.outline(.3, .9); },
    "altar-air": altar(ramp("3f6a86 5f92b0 8cbbd4 b5dcec dcf3fb ffffff")), "altar-water": altar(M.crysb), "altar-fire": altar(M.fire), "altar-earth": altar(ramp("3a2a14 5c4524 82653a a98a55 cdb27c ecdcae")),
  };
  const sets = { goblin: ["tent", "fire", "bones", "spear", "tufts"], beast: ["tree", "bush", "tracks", "rock", "shroom"], undead: ["tomb", "cross", "skull", "ribs", "crack"], stone: ["crystal", "rocks", "moss", "rune", "boulder"], pond: ["pond1", "pond2", "pond3"], ruins: ["ruin1", "ruin2", "ruin3", "ruin4"],
    den: ["bag", "bones", "spear", "tufts"], camp: ["hut", "tent", "fire", "tufts"], warren: ["hole", "bones", "tracks", "hole"], cave: ["stalag", "rock", "bones", "stalag"], swamp: ["reed", "pond1", "reed", "pond2", "shroom"],
    web: ["tree", "web", "bush", "web"], void: ["rune", "crack", "rune", "crack"], hills: ["rock", "tracks", "tufts", "bush"], crypt: ["tomb", "skull", "crack", "cross"], furnace: ["fire", "rocks", "crack", "bones"], bonefield: ["ribs", "skull", "bones", "tomb"],
    mines: ["rocks", "wind", "rune", "crack"], lake: ["lily", "ripple", "reed", "ripple"], lava: ["rocks", "rocks", "fire", "boulder"], garden: ["crystal", "crystal2", "crystal", "moss"], traps: ["bones", "spear", "rocks", "crack"], safe: ["rock"],
    ice: ["crystal2", "rocks", "crystal2"], sand: ["tufts", "rock", "ribs"], sewer: ["skull", "crack", "bones"], dense: ["tree", "tree", "shroom"], glade: ["bush"], grave: ["tomb", "cross", "skull", "tufts"], minef: ["rocks", "crystal", "stalag"] };
  // Общий склад картинок: узор плитки и значок заводятся по одному разу, карта только ссылается на них
  const NS = "http://www.w3.org/2000/svg", el = (n, a, kids = []) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); kids.forEach(k => e.appendChild(k)); return e; };
  let store = null; const made = new Set(), urls = {};
  const keep = (id, make) => { if (!store) store = el("svg", { id: "px-defs", width: 0, height: 0, "aria-hidden": "true", style: "position:absolute;overflow:hidden" }); if (!store.isConnected) (document.body || document.documentElement).appendChild(store); if (!made.has(id)) { made.add(id); store.appendChild(make()); } return id; };
  const pic = (u, x, y, w, h, soft) => el("image", { href: u, x, y, width: w, height: h, preserveAspectRatio: "none", "pointer-events": "none", style: soft ? "" : "image-rendering:pixelated" });
  const pattern = (id, name, make, soft) => `url(#${keep(id + (soft ? "-s" : ""), () => el("pattern", { id: id + (soft ? "-s" : ""), width: 1, height: 1, patternContentUnits: "objectBoundingBox" }, [pic(urls[name] ||= make(), 0, 0, 1, 1, soft)]))})`;
  const use = (name, w, fn, soft) => { const id = `px-i-${name}${soft ? "-s" : ""}`; keep(id, () => { const g = el("g", { id }); g.appendChild(pic(urls["i-" + name] ||= sprite(w, fn), -w / 2, -w / 2, w, w, soft)); return g; }); return `<use href="#${id}" pointer-events="none"/>`; };
  let ok = false; try { ok = Pix(4, 4).url().length > 30; } catch (e) {}
  return {
    ok, VARS, STY, ART: S, BIG: B, fbm, stones,          // шум и «камни» нужны и фону поля боя (battle-ui.js)
    fill: (style, h, soft) => { const s = STY[style] ? style : "goblin", v = h % VARS; return pattern(`px-${s}-${v}`, s + v, () => tex(s, v), soft); },
    dark: (h = 0, soft) => pattern(`px-dark-${h % 3}`, "dark" + h % 3, () => texDark(h % 3), soft),
    bed: () => `<rect x="-900" y="-900" width="1800" height="1800" fill="url(#${keep("px-bed", () => el("pattern", { id: "px-bed", width: 128, height: 128, patternUnits: "userSpaceOnUse" }, [pic(texBed(), 0, 0, 128, 128)]))})" pointer-events="none"/>`,          // порода вокруг пройденного
    sprite: (style, i, soft) => { const set = sets[style] || sets.goblin, name = set[i % set.length]; return `<g transform="scale(.93)">${use(name, 28, S[name], soft)}</g>`; },          // значок 26×26 вокруг 0,0
    hasSet: style => !!sets[style],
    big: (name, w = 48, soft) => (B[name] ? `<g transform="scale(${w / 48})">${use(name, 48, B[name], soft)}</g>` : ""),
    has: name => !!B[name],
  };
})();
// Стиль плитки 2 этажа — по месту (логова, топь, паучьи кроны…); на 1 этаже — по зоне.
const PLACE_STYLE = [[/Ведьмин лес/, "void"], [/Сердце этажа/, "garden"], [/^Звон$/, "mines"], [/Храм изваяний/, "crypt"], [/Лагерь орков/, "camp"], [/Зона ловушек/, "traps"], [/Пылающие земли/, "lava"], [/Охотничьи угодья/, "beast"], 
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
const tileFill = (x, y, soft) => (PX.ok ? PX.fill(tileStyle(x, y), tileHash(x, y, 5), soft) : `url(#tile-${tileZone(x, y)})`);
// Рисунки квадрата в его локальных координатах (центр 0,0); 2–3 штуки по краям, середина свободна под отряд.
function tileDeco(x, y, soft) {          // soft — сглаживать (карта этажа с мелкими клетками)
  const zone = tileZone(x, y);
  if (zone === "safe") return PX.ok ? "" : `<g opacity=".5" stroke="#2a2016" stroke-width="1.2" fill="none"><path d="M-28 -9 H28 M-28 9 H28 M-10 -28 V-9 M10 -9 V9 M-10 9 V28 M18 -28 V-9 M-18 -9 V9 M18 9 V28"/></g>`;
  const set = isWaterTile(x, y) ? DECO.pond : isRuins(x, y) ? DECO.ruins : DECO[zone], big = tileBig(x, y), webbed = PX.ok && state.run && state.run.sp && state.run.sp.web && state.run.sp.web[tkey(x, y)];
  const n = big ? 0 : PX.ok ? (soft ? 0 : 1) + tileHash(x, y, 1) % 2 : 2 + tileHash(x, y, 1) % 2, used = new Set(), out = [];          // пиксельные значки крупнее — их меньше
  if (big) out.push(`<g transform="translate(0 -2)">${PX.big(big, 54, soft)}</g>`);
  if (webbed) out.push(`<g transform="translate(-14 -14) scale(1.5)" opacity=".9">${PX.sprite("web", 1, soft)}</g>`, `<g transform="translate(16 15) scale(1.1)" opacity=".8">${PX.sprite("web", 3, soft)}</g>`);
  for (let i = 0; i < n; i++) {
    let s = tileHash(x, y, 10 + i) % DECO_SLOTS.length;
    while (used.has(s)) s = (s + 1) % DECO_SLOTS.length;
    used.add(s);
    const [dx, dy] = DECO_SLOTS[s], sc = 1 + (tileHash(x, y, 20 + i) % 4) * .1;
    if (PX.ok) { const key = isWaterTile(x, y) && tileStyle(x, y) === zone ? "pond" : tileStyle(x, y) !== zone ? tileStyle(x, y) : isRuins(x, y) ? "ruins" : zone; out.push(`<g transform="translate(${dx * .9} ${dy * .9}) scale(${(.94 + (sc - 1) * .7).toFixed(2)})">${PX.sprite(key, tileHash(x, y, 30 + i), soft)}</g>`); continue; }
    out.push(`<g transform="translate(${dx} ${dy}) scale(${sc})">${set[tileHash(x, y, 30 + i) % set.length]}</g>`);
  }
  return out.join("");
}
/* ----- иконки (рисуются вокруг 0,0) ----- */
const ICON = {
  statue: PX.ok ? PX.big("statue", 46) : `<rect x="-13" y="9" width="26" height="8" rx="1" fill="#6b6f6a"/><rect x="-9" y="4" width="18" height="6" fill="#8f938c"/>
    <path d="M-7 4 L-6 -7 Q0 -10 6 -7 L7 4Z" fill="#b5b9b2"/><circle cx="0" cy="-13" r="5" fill="#c9cdc6"/>
    <path d="M-6 -6 L-13 -14 M6 -6 L13 -14" stroke="#b5b9b2" stroke-width="2.5" stroke-linecap="round"/>`,
  portalRing: PX.ok ? PX.big("portal", 44) : `<circle r="18" fill="#1a0f22" stroke="#9a6ad8" stroke-width="2.5"/><circle r="14" fill="none" stroke="#c9a2ff" stroke-width="1.2" stroke-dasharray="3 3" opacity=".7"/>`,
  goblin: `<circle r="11" fill="#2a3a14"/><image href="${ART.monsterFace("goblin")}" x="-11" y="-11" width="22" height="22" clip-path="url(#pclip)"/>`,
  zombie: `<circle r="10" fill="#7d8f6a" stroke="#3a4430"/><path d="M-6 -4 l3 3 m0 -3 l-3 3 M3 -4 l3 3 m0 -3 l-3 3" stroke="#1d2216" stroke-width="1.5"/><path d="M-5 5 h10 M-3 3.5 v3 M0 3.5 v3 M3 3.5 v3" stroke="#1d2216" stroke-width="1.1"/>`,
  wolf: `<path d="M-10 -10 L-5 -1 L-8 4 L0 11 L8 4 L5 -1 L10 -10 L3 -4 L-3 -4Z" fill="#8a8f96" stroke="#3a3f44" stroke-width="1"/><circle cx="-3" cy="1" r="1.4" fill="#f0d060"/><circle cx="3" cy="1" r="1.4" fill="#f0d060"/><path d="M-1.5 7 h3" stroke="#222" stroke-width="1.4"/>`,
  stone: `<path d="M-10 7 L-8 -4 L-1 -10 L8 -7 L10 3 L3 9Z" fill="#8e8a80" stroke="#4a463e"/><path d="M-2 -7 L0 0 L-4 6 M0 0 L5 2" stroke="#4a463e" fill="none" stroke-width="1.1"/>`,
  moon: `<g transform="translate(18 -18) scale(.55)" opacity=".75"><path d="M6 -10 A12 12 0 1 0 6 10 A9 9 0 1 1 6 -10Z" fill="#8a7a5a"/></g>`,
  party: `<ellipse cy="13" rx="12" ry="4" fill="#000" opacity=".4"/><circle r="14" fill="#d6a64c" stroke="#1d140a" stroke-width="2"/><path d="M-10.6 -5.6 A12 12 0 0 1 10.6 -5.6" fill="none" stroke="#fff0b8" stroke-width="1.8" stroke-linecap="round" opacity=".85"/><path d="M-10.6 5.6 A12 12 0 0 0 10.6 5.6" fill="none" stroke="#8a5c1a" stroke-width="1.8" stroke-linecap="round" opacity=".8"/><path d="M0 -8 L7 -5 V1 C7 5 4 8 0 9 C-4 8 -7 5 -7 1 V-5Z" fill="#1d140a"/><path d="M0 -5.6 L4.8 -3.6 V.8 C4.8 3.6 2.8 5.7 0 6.6Z" fill="#6a4a1c"/>`,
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
  ${Object.entries(TILE_TINT).map(([k, [a, b]]) => `<radialGradient id="tile-${k}" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join("")}`;

