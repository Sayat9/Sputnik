/* Тактический бой: ядро — утилиты, поле 7×7, юниты, статусы, движение, укрытия.
   Атаки, урон, спасброски и ход — в конце файла и в battle-act.js. См. docs/battle.md. */
(function () {
  const B = window.Battle, D = B.D;
  let W = 7, H = 7;                                       // размер поля: 7×7, на 3 этаже 10×10 (решение автора 27.10); задаётся в newBattle через B.setSize
  B.W = W; B.H = H;
  B.setSize = n => { W = H = n; B.W = B.H = n; };
  B.cfg = { fast: false };                               // fast — без пауз и анимаций (симуляции)
  B.S = null;                                            // текущий бой

  /* ===== кубики и утилиты ===== */
  const rnd = n => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); } };
  const d = s => 1 + rnd(s);
  const roll = (n, s) => { const rolls = []; let total = 0; for (let i = 0; i < n; i++) { const v = d(s); rolls.push(v); total += v; } return { rolls, total }; };
  const parseDice = str => {
    const m = /^(\d+)к(\d+)(?:([+−-])(\d+))?$/.exec(String(str).trim());
    if (!m) return { n: 0, s: 0, b: Number(str) || 0 };
    return { n: +m[1], s: +m[2], b: m[3] ? (m[3] === "+" ? 1 : -1) * +m[4] : 0 };
  };
  const fmtDice = x => `${x.n}к${x.s}${x.b ? (x.b > 0 ? "+" : "−") + Math.abs(x.b) : ""}`;
  const avgDice = x => x.n * (x.s + 1) / 2 + x.b;
  const sleep = ms => (B.cfg.fast || !ms) ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
  const amod = s => Math.floor((s - 10) / 2);
  const sg = n => (n >= 0 ? "+" : "−") + Math.abs(n);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pick = arr => arr[rnd(arr.length)];
  const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = rnd(i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  Object.assign(B, { rnd, d, roll, parseDice, fmtDice, avgDice, sleep, amod, sg, clamp, pick, shuffle });
  const ui = () => (B.UI && B.UI.active ? B.UI : null);
  B.ui = ui;
  const ABIL = ["str", "dex", "con", "int", "wis", "cha"];
  const ABIL_RU = { str: "Сила", dex: "Ловкость", con: "Телосложение", int: "Интеллект", wis: "Мудрость", cha: "Харизма" };
  B.ABIL_RU = ABIL_RU;
  const SKILL_ABIL = { athletics: "str", acrobatics: "dex", stealth: "dex", perception: "wis", medicine: "wis", survival: "wis", intimidation: "cha", deception: "cha", sleight: "dex", investigation: "int", insight: "wis" };
  const SKILL_RU = { athletics: "Атлетика", acrobatics: "Акробатика", stealth: "Скрытность", perception: "Восприятие", medicine: "Медицина", survival: "Выживание", intimidation: "Запугивание", deception: "Обман", sleight: "Ловкость рук", investigation: "Расследование", insight: "Проницательность" };
  B.SKILL_ABIL = SKILL_ABIL; B.SKILL_RU = SKILL_RU;

  /* ===== журнал ===== */
  function log(text, cls) {
    const S = B.S; if (!S) return;
    S.log.push({ r: S.round, t: text, c: cls || "" });
    if (S.log.length > 80) S.log.shift();
    const u = ui(); if (u && u.onLog) u.onLog(text, cls);
  }
  B.log = log;

  /* ===== геометрия ===== */
  const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const key = (x, y) => x + "," + y;
  const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function footprint(u, x = u.x, y = u.y) { const w = u.w || u.size || 1, h = u.h || u.size || 1, out = []; for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push([x + dx, y + dy]); return out; }          // 09.11: прямоугольные бойцы (u.w × u.h, напр. медведь 2×1)
  // Расстояние между юнитами (или юнитом в другой клетке) — минимум по клеткам, диагональ = 1.
  function dist(a, b, ax = a.x, ay = a.y) {
    let m = 99;
    for (const [x1, y1] of footprint(a, ax, ay)) for (const [x2, y2] of footprint(b)) m = Math.min(m, cheb(x1, y1, x2, y2));
    return m;
  }
  // Расстояние от юнита a до юнита b, как будто b стоит с якорем в (bx, by).
  function distAt(a, b, bx, by) {
    let m = 99;
    for (const [x1, y1] of footprint(a)) for (const [x2, y2] of footprint(b, bx, by)) m = Math.min(m, cheb(x1, y1, x2, y2));
    return m;
  }
  function distCell(u, x, y, ax = u.x, ay = u.y) { let m = 99; for (const [x1, y1] of footprint(u, ax, ay)) m = Math.min(m, cheb(x1, y1, x, y)); return m; }
  const units = () => (B.S ? B.S.units : []);
  const alive = u => u.alive && !u.fled && !u.escaped;
  const live = () => units().filter(alive);
  // Враг, затаившийся в начале боя, героям не виден: его нельзя выбрать целью, пока его не заметили (battle.js → spotHidden) или он не начал действовать.
  const isUnseen = u => { if (u.side !== "mon") return false; const h = u.conds.find(c => c.id === "hidden"); return !!(h && h.data && h.data.unseen); };
  const enemiesOf = u => live().filter(o => o.side !== u.side && !(u.side === "hero" && isUnseen(o)));
  const alliesOf = u => live().filter(o => o.side === u.side && o.id !== u.id);
  function occupant(x, y, except) { return live().find(u => u !== except && !(except && except.id === u.id) && footprint(u).some(([a, b]) => a === x && b === y)) || null; }          // except — сам юнит или его копия в другой клетке (проверка путевых точек)
  const terrain = (x, y) => (inB(x, y) ? B.S.cells[y][x] : null);
  const tinfo = (x, y) => { const t = terrain(x, y); return t ? D.terrain[t] : null; };
  const obstacleAt = (x, y) => { const t = tinfo(x, y); return !!(t && t.obstacle); };
  const leapable = (u, x, y) => { if (!u || !u.leaper) return false; const t = tinfo(x, y); return !!(t && t.obstacle && !t.hazard && !/Стена|стена|wall/.test((t.name || "") + (B.S && B.S.cells[y] ? B.S.cells[y][x] : ""))); };          // Ловкость 25+: запрыгнуть на препятствие (кроме стен)
  B.leapable = leapable;
  B.isUnseen = isUnseen;
  Object.assign(B, { inB, key, cheb, DIRS, footprint, dist, distAt, distCell, alive, live, enemiesOf, alliesOf, occupant, terrain, tinfo, obstacleAt, units });

  /* ===== создание боя ===== */
  function rr(a, b) { return a + rnd(b - a + 1); }
  function connected(cells) {
    const free = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!(cells[y][x] && D.terrain[cells[y][x]].obstacle)) free.push([x, y]);
    if (!free.length) return false;
    const seen = new Set([key(...free[0])]), q = [free[0]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (inB(nx, ny) && !seen.has(key(nx, ny)) && !(cells[ny][nx] && D.terrain[cells[ny][nx]].obstacle)) { seen.add(key(nx, ny)); q.push([nx, ny]); } } }
    return seen.size === free.length;
  }
  function genTerrain(zone, floor, water, bog, web) {
    const base = D.zones[zone] || D.zones.goblin, G = D.gen, deep = floor >= 2 && D.deep[zone];
    let zc = deep ? Object.assign({}, base, { feats: base.feats.concat(deep.feats) }) : base;
    if (water) zc = Object.assign({}, zc, { feats: zc.feats.concat([["puddle", water > 1 ? 3 : 1, water > 1 ? 5 : 3, true]]) });          // пруд: заметно больше воды; топь — чуть больше
    if (bog === "lake") zc = Object.assign({}, zc, { feats: zc.feats.concat([["deep", 7, 10, true]]) });          // бой с глубинным змеем: озеро на поле
    else if (bog) zc = Object.assign({}, zc, { feats: zc.feats.concat([["mire", 9, 13, true]]) });          // бой с болотным клыком: топь пятнами
    if (web) zc = Object.assign({}, zc, { feats: zc.feats.concat([["web", 4, 7, true]]) });          // бой на тайле паутины
    const AREA = (H * W) / 49, sc = v => Math.round(v * AREA);          // на поле 10×10 препятствий и украшений пропорционально больше
    for (let attempt = 0; attempt < 30; attempt++) {
      const cells = Array.from({ length: H }, () => Array(W).fill(null));
      const objs = [];
      // препятствия: не в двух нижних рядах (там герои), в третьем снизу — не больше одного
      let low = 0;
      const placeObst = n => {
        let put = 0;
        for (let tries = 0; put < n && tries < 60; tries++) {
          const x = rnd(W), y = rnd(H - 2);
          if (cells[y][x]) continue;
          if (y === H - 3) { if (low >= 1) continue; low++; }
          cells[y][x] = pick(zc.obst); put++;
        }
        return put;
      };
      placeObst(rr(sc(zc.nObst[0]), sc(zc.nObst[1])));
      // полное укрытие (D.gen.wallChance): стенка из 1–2 клеток в рядах 1–4 (не в рядах героев), чаще поперёк поля
      if (zc.wall && rnd(100) < G.wallChance * 100) {
        const n = rr(G.wallLen[0], G.wallLen[1]); let sx = rnd(W), sy = 1 + rnd(H - 3);
        for (let i = 0; i < n; i++) { const x = sx + i; if (x < W && !cells[sy][x]) cells[sy][x] = zc.wall; }
      }
      // украшения и опасности
      for (const [k, lo, hi, blob] of zc.feats) {
        const n = rr(sc(lo), sc(hi)); if (!n) continue;
        const ymin = k === "fire" ? 2 : 1, ymax = k === "fire" ? H - 3 : H - 2;
        let placed = 0, tries = 0, seed = null;
        while (placed < n && tries < 80) {
          tries++;
          let x, y;
          if (blob && seed && rnd(4)) { const [dx, dy] = pick(DIRS); x = seed[0] + dx; y = seed[1] + dy; if (!inB(x, y) || y < ymin || y > ymax) continue; }
          else { x = rnd(W); y = ymin + rnd(ymax - ymin + 1); }
          if (cells[y][x]) continue;
          cells[y][x] = k; placed++; if (!seed || !blob) seed = [x, y]; else if (blob && rnd(3) === 0) seed = [x, y];
        }
      }
      // «подсыпка»: иногда, если на поле нет зарослей, добавляем пятно труднопроходных зарослей с укрытием,
      // а если укрытий мало — ещё препятствий (D.gen)
      const isThicket = t => !!(t && D.terrain[t].thicket), isCover = t => !!(t && (D.terrain[t].obstacle || D.terrain[t].cover));
      const count = f => cells.reduce((a, row) => a + row.filter(f).length, 0);
      if (zc.thicket && !count(isThicket) && rnd(100) < G.thicketChance * 100) {
        const n = rr(sc(G.thicketN[0]), sc(G.thicketN[1]));
        let placed = 0, seed = null;
        for (let tries = 0; placed < n && tries < 80; tries++) {
          let x, y;
          if (seed && rnd(4)) { const [dx, dy] = pick(DIRS); x = seed[0] + dx; y = seed[1] + dy; if (!inB(x, y) || y < 1 || y > H - 2) continue; }
          else { x = rnd(W); y = 1 + rnd(H - 2); }
          if (cells[y][x]) continue;
          cells[y][x] = zc.thicket; placed++; seed = [x, y];
        }
      }
      const have = count(isCover);
      if (have < G.minCover && rnd(100) < G.coverChance * 100) placeObst(G.minCover - have + rnd(2));
      // скрытые ловушки гоблинов в нейтральной зоне
      const nT = rr(sc(zc.traps[0]), sc(zc.traps[1]));
      for (let i = 0, tries = 0; i < nT && tries < 40; tries++) {
        const x = rnd(W), y = Math.round(H * 0.3) + rnd(Math.max(1, Math.round(H * 0.4)));          // нейтральная полоса в середине поля
        if (cells[y][x] && cells[y][x] !== "mud" && cells[y][x] !== "stakes") continue;
        if (objs.some(o => o.x === x && o.y === y)) continue;
        objs.push({ id: "trap" + objs.length, kind: "trap", x, y, dc: 12, hidden: true, owner: "mon", dmg: "1к6", dt: "pierce" }); i++;
      }
      if (connected(cells)) return { cells, objs };
    }
    return { cells: Array.from({ length: H }, () => Array(W).fill(null)), objs: [] };
  }

  function parseSpeed(str) {
    const out = { walk: 0, fly: 0, climb: 0, swim: 0 }, re = /(лазание|полёт|плавание)?\s*(\d+(?:,\d+)?)\s*м/g;
    let m; const t = String(str || "");
    while ((m = re.exec(t))) { const v = parseFloat(m[2].replace(",", ".")); const k = m[1] === "полёт" ? "fly" : m[1] === "лазание" ? "climb" : m[1] === "плавание" ? "swim" : "walk"; out[k] = Math.max(out[k], v); }
    return out;
  }
  // Метры → клетки хода в бою: обычные клетки минус D.speedCut, но не меньше 1 у того, кто вообще ходит.
  const cellsOfM = m => {
    if (!(m > 0)) return 0;
    const raw = Math.floor(m / 1.5 + 1e-6), v = raw - D.speedCut - 1;          // ещё на клетку медленнее (решение автора), но не ниже 2 клеток там, где было ≥2
    return Math.max(1, v >= 2 ? v : Math.min(2, raw - D.speedCut));
  };
  function parseSkills(senses) {
    const out = {}, re = /(Скрытность|Восприятие|Атлетика|Акробатика|Выживание|Медицина|Запугивание) ([+−-]\d+)/g; let m;
    while ((m = re.exec(senses || ""))) { const k = { "Скрытность": "stealth", "Восприятие": "perception", "Атлетика": "athletics", "Акробатика": "acrobatics", "Выживание": "survival", "Медицина": "medicine", "Запугивание": "intimidation" }[m[1]]; out[k] = parseInt(m[2].replace("−", "-"), 10); }
    return out;
  }

  /* ===== юниты ===== */
  let uidSeq = 1;
  B.setUid = n => { uidSeq = n; };
  function baseUnit(side) {
    return { id: "u" + (uidSeq++), side, x: 0, y: 0, size: 1, hp: 1, maxHp: 1, temp: 0, mp: 0, maxMp: 0, ac: 10, speedC: 6, flyC: 0, abil: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      pb: 0, level: 1, skills: {}, saveB: {}, initB: 0, conds: [], cd: {}, used: {}, turnsTaken: 0, t: { move: 0, action: 0, bonus: 0, react: 1 },
      alive: true, down: false, dead: false, fled: false, escaped: false, pass: [], ess: [], flags: {}, atk: [], seq: null, vuln: [], resist: [], immune: [], ctl: "auto", blind: 0, tremor: 0, dv: false, deathSaves: { ok: 0, fail: 0 } };
  }
  function heroUnit(c) {
    if (typeof durAmulet === "function") durAmulet(c);                                      // «Амулет прочности»: временные +20 вещам носителя
    const u = baseUnit("hero"), t = totals(c), dv = derived(t, c), eb = essBonus(c), st = (state.run && state.run.status && state.run.status[c.id]) || { fat: 0 };
    Object.assign(u, { ref: c.id, hero: c, name: c.name, race: c.race, level: c.level, pb: dv.pb, ac: dv.ac, prot: dv.prot || 0, threat: typeof threatOf === "function" ? threatOf(c) : 1, maxHp: maxHp(c), hp: hpOf(c), maxMp: dv.mana, mp: mpOf(c),
      speedC: cellsOfM(dv.speed), initB: eb.init + (c.race === "beastkin" ? 2 : 0), skills: eb.skills, saveB: eb.saves, ctl: "ui", fat: st.fat || 0, face: (typeof heroFace === "function" ? heroFace(c) : typeof raceFace === "function" ? raceFace(c.race, c.gender) : ART.race(c.race)), dv: D.race[c.race] && D.race[c.race].dv });
    for (const k of ABIL) u.abil[k] = t[k].total;
    u.ess = (c.essences || []).filter(id => ESSENCES[id]);
    u.pass = [...u.ess, "race:" + c.race, "weap", "weap2"];
    if (c.saint) u.pass.push("stone-saint");          // Каменная святая (браслет, 17.11)
    if (u.ess.some(id => (ESSENCES[id].other || []).some(o => /^Тёмное зрение/.test(o)))) u.dv = true;
    essenceTraits(u);
    u.insp = c.insp ?? inspMax(c);                                                  // переброс: у каждого по одному, пока не потрачен (восстанавливает только сон)
    if (u.hp <= 0) { u.hp = 0; u.down = true; u.conds.push(mkStatus("unconscious", { k: Infinity }), mkStatus("prone", { k: Infinity })); }
    if (c.dead) { u.dead = true; u.alive = false; u.down = true; }
    if (c.tmpHp > 0) u.temp = Math.max(u.temp || 0, c.tmpHp);          // временные ОЗ таверны «Кладбища прошлого»
    // пороги характеристик (автор 15.11): Тел 25+ — регенерация 1, Лов 25+ — запрыгивать на препятствия, Мдр 25+ — восстановление маны 1 за ход
    u.regen = (eb.regen || 0) + (u.abil.con >= 25 ? 1 : 0); u.mregen = u.abil.wis >= 25 ? 1 : 0; u.leaper = u.abil.dex >= 25; u.mprot = eb.mprot || 0; u.sightMod = eb.sight || 0;
    return u;
  }
  // Строки «иное» эссенций, которые важны в бою: сопротивления, уязвимости, чувства, дальность броска, страх света и огня.
  const DT_ACC = { "огнём": "fire", "ядом": "poison", "холодом": "cold", "молнией": "lightning", "звуком": "thunder", "излучением": "radiant", "некротическим": "necrotic", "дробящим": "bludgeon", "кислотой": "acid" };
  const toCells = txt => Math.floor(parseFloat(String(txt).replace(",", ".")) / 1.5 + 1e-6);
  function essenceTraits(u) {
    u.throwBonus = 0; u.sight = 0; u.fearsLight = false; u.poorSight = false; u.extraTaken = {}; u.burrowC = 0;
    for (const id of u.ess) for (const o of (ESSENCES[id].other || [])) {
      let m;
      if ((m = /^Сопротивление урону (\S+)/.exec(o)) && DT_ACC[m[1]]) { if (!u.resist.includes(DT_ACC[m[1]])) u.resist.push(DT_ACC[m[1]]); }
      else if ((m = /^Уязвимость к урону (\S+)/.exec(o)) && DT_ACC[m[1]]) { if (!u.vuln.includes(DT_ACC[m[1]])) u.vuln.push(DT_ACC[m[1]]); }
      else if ((m = /^Чувство вибрации (\d+(?:,\d+)?) м/.exec(o))) u.tremor = Math.max(u.tremor || 0, toCells(m[1]));
      else if ((m = /^Плохое зрение \(видишь только на (\d+(?:,\d+)?) м\)/.exec(o))) u.sight = toCells(m[1]);
      else if ((m = /^Дальность метательного оружия \+(\d+(?:,\d+)?) м/.exec(o))) u.throwBonus += toCells(m[1]);
      else if ((m = /^Скорость рытья (\d+(?:,\d+)?) м/.exec(o))) u.burrowC = Math.max(u.burrowC, toCells(m[1]));
      else if (/^Плохое зрение \(помеха на Восприятие/.test(o)) u.poorSight = true;
      else if (/^Боится света/.test(o)) u.fearsLight = true;
      else if (/^Холод сковывает/.test(o)) u.coldSlow = true;
      else if (/^Нестабильность/.test(o)) u.unstable = true;
      else if ((m = /^Хрупкий кристалл \(дробящий урон по тебе \+(\d+к\d+)\)/.exec(o))) u.extraTaken.bludgeon = m[1];
      else if ((m = /^Боится огня \(урон огнём \+(\d+к\d+)\)/.exec(o))) u.extraTaken.fire = m[1];
      else if ((m = /^Холод жжёт \(урон холодом по тебе \+(\d+к\d+)\)/.exec(o)) || (m = /^Холод жжёт \(урон холодом \+(\d+к\d+)\)/.exec(o))) u.extraTaken.cold = m[1];
      else if ((m = /^Серебро жжёт \(серебряное оружие наносит (?:тебе )?\+(\d+к\d+)/.exec(o))) u.extraTaken.silver = m[1];
    }
  }
  function monUnit(id, idx) {
    const m = MONSTERS.find(x => x.id === id);
    if (!D.mon[id] && m && m.abil && m.traits && D.deriveMon) D.mon[id] = D.deriveMon(m);          // 2 этаж: боевая запись из статблока
    const cb = D.mon[id] || { atk: [], ai: { int: 1, role: "melee", focus: ["nearest"] } };
    const u = baseUnit("mon"), sp = parseSpeed(m.speed);
    Object.assign(u, { ref: id, idx, name: m.name, base: m.name, mon: m, cb, ai: cb.ai || {}, size: cb.size || (/^Огромн/.test(m.size) ? 3 : /^Большой/.test(m.size) ? 2 : 1), hp: Math.round(parseInt(m.hp, 10) * (D.monHpMult || 1)), maxHp: Math.round(parseInt(m.hp, 10) * (D.monHpMult || 1)), ac: m.dodge != null ? m.dodge : parseInt(m.ac, 10), prot: m.prot || 0,          // Уворот и Защита монстра (02.11)
     
      speedC: cellsOfM(sp.walk), flyC: cellsOfM(sp.fly), climbC: cellsOfM(sp.climb), atk: (cb.atk || []).map(a => { const dm = parseDice(a.dmg), cut = (D.monDmgCut[m.cls] || 0) - (D.monDmgPerCls || 0) * Math.max(0, 9 - (m.cls || 9)); const bo = m.boost || {}; return { ...a, hit: (a.hit || 0) + (bo.hit || 0), dmg: { ...dm, b: Math.max(0, dm.b - cut) + (bo.dmg || 0) } }; }),          // m.boost — точечное усиление (MON_BOOST)
      seq: cb.seq || null, vuln: cb.vuln || [],
      skills: parseSkills(m.senses), initB: 0, face: ART.monsterFace(id), blind: cb.blind || 0, tremor: cb.tremor || 0, dv: /Тёмное зрение/.test(m.senses || ""), shield: !!cb.shield, rare: !!m.rare, cls: m.cls });
    { const f = D.foot && D.foot[id]; if (f) { u.w = f[0]; u.h = f[1]; u.size = f[0] === f[1] ? f[0] : 2; } }
    u.mprot = m.mprot || 0;          // «Магическая броня» монстра (15.11)          // 09.11: размер на поле по таблице (1×1, 2×1, 2×2); класс размера u.size: 2×1 — «большой»
    ABIL.forEach((k, i) => { u.abil[k] = m.abil[i]; });
    if (m.carry && m.carry.arrows != null && u.atk.some(a => a.kind === "ranged")) { u.arrows = m.carry.arrows; u.atk.forEach(a => { if (a.kind === "ranged" && !/метнуть/.test(a.n)) a.ammo = true; }); }          // путник-лучник: стрелы считаются
    if (m.essences) u.ess = m.essences.filter(e => ESSENCES[e]);          // путники: до трёх эссенций
    else if (m.essence && ESSENCES[m.essence]) u.ess = [m.essence];
    u.pass = [...u.ess, "body:" + id];
    return u;
  }
  Object.assign(B, { heroUnit, monUnit, parseSpeed, cellsOfM, genTerrain, baseUnit, essenceTraits });

  /* ===== статусы ===== */
  // k — сколько границ хода владельца пройдёт до снятия (1 = до конца/начала его следующего хода), when — 'start' | 'end'.
  function mkStatus(id, o = {}) { return { id, k: o.k == null ? 1 : o.k, when: o.when || "end", src: o.src || null, data: o.data || {}, born: o.born || 0 }; }
  function has(u, id) { return u.conds.find(c => c.id === id) || null; }
  function addStatus(u, id, o = {}) {
    if (!D.status[id]) throw new Error("статус " + id);
    if (B.immuneTo && B.immuneTo(u, id, o)) return null;           // иммунитет к состоянию (пассивки и ауры эссенций)
    const ex = has(u, id);
    const st = mkStatus(id, o);
    if (st.k !== Infinity) st.k = u.turnsTaken + st.k;       // абсолютный номер хода владельца, на котором снимется
    if (ex) { if (o.refresh !== false) { ex.k = Math.max(ex.k, st.k); ex.data = { ...ex.data, ...st.data }; ex.src = st.src; } return ex; }
    u.conds.push(st);
    const g = ui(); if (g) g.refresh();
    return st;
  }
  function removeStatus(u, id) { const i = u.conds.findIndex(c => c.id === id); if (i >= 0) { u.conds.splice(i, 1); const g = ui(); if (g) g.refresh(); return true; } return false; }
  function tickStatuses(u, when) {
    const gone = [];
    u.conds = u.conds.filter(c => { if (c.when === when && c.k != null && c.k !== Infinity && u.turnsTaken >= c.k) { gone.push(c); return false; } return true; });
    return gone;
  }
  // Перезарядка способности: n раундов, в которые её нельзя применить снова (rules.md, «Перезарядка (КД)»). Счёт идёт в конце своих ходов;
  // применённая в свой ход не убавляется в конце этого же хода, так что «2 раунда» = недоступна в двух следующих раундах.
  function setCd(u, id, n) { u.cd[id] = n >= 99 ? n : Math.max(0, n + (D.cdShift || 0)); if (B.S && B.S.curId === u.id) (u.cdFresh ||= {})[id] = true; }          // D.cdShift — как читать N раундов (battle-data.js)
  Object.assign(B, { mkStatus, has, addStatus, removeStatus, tickStatuses, setCd });

  /* ===== пассивки: вызов хуков эссенций, тела монстров и рас ===== */
  // Хук — функция в B.P[id][name](u, ctx). Возвращает значение (для sum-хуков суммируется).
  function hookAll(u, name, ctx) {
    const out = [];
    for (const id of u.pass) { const P = B.P && B.P[id]; if (P && P[name]) { const r = P[name](u, ctx); if (r !== undefined) out.push(r); } }
    return out;
  }
  const hookSum = (u, name, ctx) => hookAll(u, name, ctx).reduce((a, v) => a + (+v || 0), 0);
  const hookAny = (u, name, ctx) => hookAll(u, name, ctx).some(Boolean);
  Object.assign(B, { hookAll, hookSum, hookAny });

  /* ===== скорость и движение ===== */
  function speedOf(u) {
    let sp = Math.max(u.speedC, u.flyC) + hookSum(u, "speedBonus", {});
    if (B.S && B.S.units) for (const e of enemiesOf(u)) sp -= hookSum(e, "slowAura", { u });          // «Тяжёлые цепи» палача: враги рядом теряют скорость                       // бонус к скорости («Лёгкие ноги») — до замедления, как строка статов
    for (const c of u.conds) {
      if (["grappled", "restrained", "pinned", "trapped", "spearstop", "bastion", "unconscious", "stable", "buried", "paralyzed", "underground", "mired", "encased", "sunk", "chained", "drowning", "shackled", "trolldown"].includes(c.id)) return 0;
    }
    for (const c of u.conds) { if (c.id === "packhowl" || c.id === "urged") sp += 1; if (c.id === "solution") sp -= 1; }
    for (const c of u.conds) if (c.id === "iced") sp -= 2;          // обледенение (дубина Грольфа)          // «Загонный вой» вожака гончих (03.11)
    for (const c of u.conds) if (c.id === "slowed") { if (c.data.mult != null) sp = Math.floor(sp * c.data.mult); if (c.data.add) sp += c.data.add; }
    if (B.coldSpd) sp -= B.coldSpd(u);          // холод Ледяного грота
    return Math.max(0, sp);
  }
  // Сколько движения стоит встать: половина скорости, а если сбил «Могильщик» («Глубокая яма») — всё оставшееся перемещение.
  function standCost(u) {
    const p = has(u, "prone"), by = p && p.data && p.data.by ? B.byId(p.data.by) : null;
    if (by && alive(by) && by.pass.includes("gravedigger")) return Math.max(1, u.t && u.t.move > 0 ? u.t.move : speedOf(u));
    return Math.ceil(speedOf(u) / 2);
  }
  B.standCost = standCost;
  const isFlying = u => u.flyC > 0 && u.flyC >= u.speedC;
  function stepCost(u, x, y) {
    if (isFlying(u) || (u.pass || []).includes("dread-rider")) return 1;          // «Всадник ужаса»: местность не замедляет
    let c = 1;
    for (const [fx, fy] of footprint(u, x, y)) { const t = tinfo(fx, fy); if (t && t.cost) c = Math.max(c, t.cost); }
    return c;
  }
  function canPass(u, x, y, o = {}) {
    const through = o.through || (u.pass && u.pass.some(id => B.P && B.P[id] && B.P[id].passThrough));      // «Летучий прах»: сквозь клетки других существ
    for (const [fx, fy] of footprint(u, x, y)) {
      if (!inB(fx, fy) || (obstacleAt(fx, fy) && !leapable(u, fx, fy))) return false;
      const oc = occupant(fx, fy, u);
      if (oc && oc.side !== u.side && !through) return false;
    }
    return true;
  }
  function canStand(u, x, y) {
    for (const [fx, fy] of footprint(u, x, y)) { if (!inB(fx, fy) || (obstacleAt(fx, fy) && !leapable(u, fx, fy))) return false; if (occupant(fx, fy, u)) return false; }
    return true;
  }
  // Карта достижимых клеток: key -> {x, y, cost, prev}. budget — запас движения в клетках.
  function pathMap(u, budget, o = {}) {
    const best = new Map(), start = { x: u.x, y: u.y, cost: 0, prev: null };
    best.set(key(u.x, u.y), start);
    const open = [start];
    while (open.length) {
      open.sort((a, b) => a.cost - b.cost);
      const cur = open.shift();
      if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
      for (const [dx, dy] of DIRS) {
        const nx = cur.x + dx, ny = cur.y + dy;
        if (!canPass(u, nx, ny, o)) continue;
        if (o.avoid && o.avoid(nx, ny)) continue;
        const c = cur.cost + stepCost(u, nx, ny) * (B.windMul ? B.windMul(u, dx, dy) : 1);          // ветер повелителя бурь (28.11)
        if (c > budget) continue;
        const ex = best.get(key(nx, ny));
        if (!ex || c < ex.cost) { const nd = { x: nx, y: ny, cost: c, prev: cur }; best.set(key(nx, ny), nd); open.push(nd); }
      }
    }
    return best;
  }
  function reachable(u, budget, o = {}) {
    const m = pathMap(u, budget, o), out = new Map();
    for (const [k, v] of m) if ((v.x !== u.x || v.y !== u.y) && canStand(u, v.x, v.y)) out.set(k, v);
    return out;
  }
  function pathTo(map, x, y) { const out = []; let n = map.get(key(x, y)); while (n && n.prev) { out.unshift([n.x, n.y]); n = n.prev; } return out; }
  Object.assign(B, { speedOf, isFlying, stepCost, canPass, canStand, pathMap, reachable, pathTo });

  /* ===== досягаемость, дальность, линия, укрытия ===== */
  // Досягаемость ближнего боя юнита в клетках (наибольшая по атакам ближнего боя, не меньше 1).
  function meleeReach(u) {
    let r = 1;
    if (u.side === "mon" || u.summon) { for (const a of u.atk) if (a.kind === "melee") r = Math.max(r, a.reach || 1); }
    else r = Math.max(r, B.heroReach ? B.heroReach(u) : 1);
    return r;
  }
  function center(u) { return [u.x + ((u.w || u.size) - 1) / 2, u.y + ((u.h || u.size) - 1) / 2]; }
  // Клетки, через которые проходит линия между юнитами (без их собственных клеток).
  function lineCells(a, b) {
    const [ax, ay] = center(a), [bx, by] = center(b), n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 4));
    const seen = new Set(), out = [], fa = footprint(a).map(([x, y]) => key(x, y)), fb = footprint(b).map(([x, y]) => key(x, y));
    for (let i = 1; i < n; i++) {
      const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n), k = key(x, y);
      if (seen.has(k) || fa.includes(k) || fb.includes(k)) continue;
      seen.add(k); out.push([x, y]);
    }
    return out;
  }
  // Укрытие цели от атакующего: 0, 2 (половинное) или 5 (три четверти).
  function coverBetween(a, b) {
    let n = 0; for (const [x, y] of lineCells(a, b)) if (obstacleAt(x, y)) n++;
    return n >= 2 ? 5 : n === 1 ? 2 : 0;
  }
  // Полное укрытие (terrain.block: частокол, бурелом, стена склепа, скала): за ним ничего не видно, ни стрелять, ни метать, ни колдовать.
  const sightBlockAt = (x, y) => { const t = tinfo(x, y); return !!(t && t.block); };
  const hasLOS = (a, b) => !lineCells(a, b).some(([x, y]) => sightBlockAt(x, y));
  const lineBlocked = (a, b) => !hasLOS(a, b) || lineCells(a, b).filter(([x, y]) => obstacleAt(x, y)).length >= 3;
    // Обзор: 4 клетки вокруг бойца; −1 за каждое малое препятствие на линии; возвышенность и полёт +2 (зона может сдвинуть обзор: S.sight, и отменить бонус высоты: S.noElev);
    // полное укрытие (стена) закрывает всё; туман часовни (S.fog) ограничивает обзор сверху. Команда видит то, что видит любой её боец.
  const sightRange = u => {
    const S = B.S || {}; let r = 4 + (S.sight || 0); const t = tinfo(u.x, u.y);
    if (!S.noElev && t && (t.elevated || (t.obstacle && u.leaper))) r += 2;
    if (isFlying(u)) r += 2;
    r += u.sightMod || 0;
    if (S.dark && !S.torch) r -= 2;
    if (u.pass && u.pass.includes("fog-lantern") && u.side === "hero") r += 1;          // «Фонарь проводника»          // тьма без факела: −2 к обзору (горящий факел — без штрафа)
    if (S.fog > 0) r = Math.min(r, S.fog);
    return Math.max(1, r);
  };
  const canSightCell = (w, x, y) => {
    const r = sightRange(w), d = distCell(w, x, y); if (d > r) return false;
    if (d <= 1) return true;
    const ln = lineCells(w, { x, y, size: 1, id: "cell" });
    if (ln.some(([cx, cy]) => sightBlockAt(cx, cy))) return false;
    return d <= r - ln.filter(([cx, cy]) => obstacleAt(cx, cy)).length;
  };
  const watchersOf = side => live().filter(u => u.side === side && !u.down && !u.fled && !u.escaped && !has(u, "underground") && !has(u, "blinded"));
  const watchers = () => watchersOf("hero");
  const isInvis = m => { const h = has(m, "hidden"); return !!(h && h.data && h.data.invis); };          // невидимый: чужая сторона его не видит и атаковать не может
  const seenBy = (ws, m) => !ws.length || (!(ws[0].side !== m.side && isInvis(m)) && footprint(m).some(([x, y]) => ws.some(w => canSightCell(w, x, y))));
  const seenByParty = m => seenBy(watchers(), m);
  // видит ли боец u юнит t глазами своей команды (у героев — вся партия, у монстров — все монстры)
  const visibleTo = (u, t) => !u || !t || u.side === t.side || ((B.S && B.S.phase) !== "fight") || seenBy(watchersOf(u.side), t);
  function visionCells() {
    const set = new Set(), ws = watchers();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!ws.length || ws.some(w => canSightCell(w, x, y))) set.add(key(x, y));
    return set;
  }
  // Освещённость клеток для тени: доля стоящих героев, которые видят клетку (0 — никто, 1 — все).
  function visionLevels() {
    const out = new Map(), ws = watchers();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.set(key(x, y), ws.length ? ws.filter(w => canSightCell(w, x, y)).length / ws.length : 1);
    return out;
  }
  Object.assign(B, { visionCells, seenByParty, visionLevels, visibleTo, sightRange, canSightCell });
  // Глаз (18.11, автор): видят ли героя враги — только по тем врагам, которых видит отряд; скрытый/невидимый герой глаза не получает, даже если его чуют иначе.
  const knownFoeEyes = () => live().filter(e => e.side === "mon" && !e.down && !e.fled && !has(e, "blinded") && !has(e, "underground") && !isUnseen(e) && seenByParty(e));
  B.heroSpotted = h => !!h && h.side === "hero" && alive(h) && !h.down && !has(h, "hidden") && knownFoeEyes().some(e => footprint(h).some(([x, y]) => canSightCell(e, x, y)));
  B.foeSightCells = () => { const set = new Set(), es = knownFoeEyes(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (es.some(e => canSightCell(e, x, y))) set.add(key(x, y)); return set; };
  B.uiConds = u => { const l = (u.conds || []).filter(c => D.status[c.id]); return B.S && B.S.phase === "fight" && u.hero && B.heroSpotted(u) ? [{ id: "spotted", k: Infinity }, ...l] : l; };
  // Номер у одинаковых монстров появляется, когда отряд увидел хотя бы двоих; потом не пропадает.
  B.syncNames = function () {
    const S = B.S; if (!S) return; const by = {};
    for (const m of S.units) {
      if (m.side !== "mon") continue;
      if (!m.numName && m.summon && m.base && m.name !== m.base) m.numName = m.name;          // призванные (крысы, вороны) зовутся «Крыса 4» — номер тоже прячем
      if (m.numName) (by[m.ref] ||= []).push(m);
    }
    for (const g of Object.values(by)) {
      // номер виден, только пока отряд видит сразу двоих и больше такого вида (решение автора); в итоге боя — у всех
      const vis = S.phase === "fight" ? g.filter(m => !m.dead && m.alive !== false && !m.fled && !B.isUnseen(m) && seenByParty(m)) : [];
      const show = vis.length >= 2;
      for (const m of g) m.name = S.phase === "result" || (show && vis.includes(m)) ? m.numName : m.base;
    }
  };
  Object.assign(B, { meleeReach, center, lineCells, coverBetween, lineBlocked, hasLOS, sightBlockAt });

  /* ===== свет и тьма ===== */
  function lightAt(x, y) {
    const S = B.S; if (!S.dark) return true;
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) { const t = tinfo(cx, cy); if (t && t.light && cheb(x, y, cx, cy) <= t.light) return true; }
    for (const u of live()) if (has(u, "lit") && distCell(u, x, y) <= 2) return true;
    if (S.torch) return true;
    return false;
  }
  const inDark = u => B.S.dark && !lightAt(u.x, u.y);
  // Радиус тёмного зрения в клетках: у монстра — из чувств («Тёмное зрение 18 м»), у героя — 18 м расы/эссенции + прибавки эссенций «Тёмное зрение +N м».
  function dvCells(u) {
    if (!u.dv) return 0;
    let m = 0; const mt = u.mon && /Тёмное зрение (\d+)/.exec(u.mon.senses || ""); if (mt) m = +mt[1];
    if (!m) m = 18;
    if (u.hero) for (const id of u.ess || []) for (const o of (ESSENCES[id] && ESSENCES[id].other) || []) { const x = /^Тёмное зрение \+(\d+(?:[.,]\d+)?) м/.exec(o); if (x) m += parseFloat(x[1].replace(",", ".")); }
    return Math.floor(m / 1.5);
  }
  const seesInDark = (a, t) => !!a && ((a.dv && dist(a, t) <= dvCells(a)) || (a.blind && dist(a, t) <= a.blind) || (a.tremor && dist(a, t) <= a.tremor && !B.isFlying(t)));
  Object.assign(B, { lightAt, inDark, dvCells, seesInDark });

  /* ===== состояние боя ===== */
  function newBattle(ev) {
    const zone = D.zones[ev.zone] ? ev.zone : "goblin";
    B.setSize(((ev.floor || (state.run && state.run.floor) || 1) >= 3 || ev.big10) ? 10 : 7);          // ev.big10 — поле 10×10 (Ледяной грот)          // 3 этаж — поле 10×10
    const S = { n: W, ev, zone, scene: D.sceneOf ? D.sceneOf(ev) : null, fog: ev.fog || 0, sight: ev.sight != null ? ev.sight : (ev.void ? -2 : 0), noElev: !!(ev.noElev || ev.void), ambush: !!ev.ambush, heroAmbush: !!ev.heroAmbush, dark: false, torch: false, units: [], order: [], turn: 0, round: 1, phase: "init", log: [], killed: [], objs: [], drops: [], opts: Object.assign({ showMonHp: false, autoSaves: false, autoEnd: true }, (state.settings && state.settings.battleOpts) || {}, { autoHeroes: false }), outcome: null, arrowLog: {}, zones: [], bodies: [], q: [], started: Date.now() };
    try { S.dark = typeof inDarkness === "function" && !!(state.run && isDark(state.run.pos.x, state.run.pos.y)) && !(state.run && state.run.light); S.torch = !!(state.run && state.run.light); } catch (e) { S.dark = false; }
    S.torchFixed = S.torch;          // факел, зажжённый на карте, горит весь бой; факел, зажжённый в бою, — 3 раунда (battle-act.js)
    if ((ev.list || []).includes("giant-mole")) { S.dark = true; S.torch = false; S.torchFixed = false; S.pitDark = true; }          // решение автора: дно пещеры крота — кромешная тьма
    S.floor = ev.floor || (state.run && state.run.floor) || 1;
    S.bog = (ev.list || []).includes("swamp-fang"); S.lake = (ev.list || []).includes("deep-serpent");
    const g = genTerrain(zone, S.floor, ev.water, S.lake ? "lake" : S.bog, !!ev.webTile); S.cells = g.cells; S.objs = g.objs; S.found = []; S.objHp = {};
    if (ev.place === "Храм изваяний") { let n = 2 + Math.floor(Math.random() * 2); for (let k = 0; k < 40 && n > 0; k++) { const x = Math.floor(Math.random() * B.W), y = 2 + Math.floor(Math.random() * (B.H - 4)); if (S.cells[y] && !S.cells[y][x]) { S.cells[y][x] = "statue"; n--; } } }          // храм: 2–3 изваяния на поле (их оживляет скульптор)
    if ((ev.list || []).includes("fog-lantern")) S.dark = true;          // бой с Фонарщиком: обзор 1 клетка, с факелом 2 (лес −2, тьма −2)
    if (ev.place === "Зона ловушек") { let n = 2 + Math.floor(Math.random() * 2); for (let k = 0; k < 40 && n > 0; k++) { const x = Math.floor(Math.random() * B.W), y = 2 + Math.floor(Math.random() * (B.H - 4)); if (S.cells[y] && !S.cells[y][x] && !S.objs.some(o => o.x === x && o.y === y)) { S.objs.push({ id: "zt" + k, kind: "trap", x, y, dc: 13, hidden: true, owner: "mon", by: null, dmg: "2к6", dt: "pierce", noticed: [] }); n--; } } }          // Зона ловушек: на поле уже взведено 2–3 ловушки
    if (ev.dark && !(state.run && state.run.light)) { S.dark = true; S.torch = false; }          // тёмный уровень шахты без факела
    if (ev.place === "Зелёная шахта") { const put = (t, n) => { for (let k = 0; k < 60 && n > 0; k++) { const x = Math.floor(Math.random() * B.W), y = 2 + Math.floor(Math.random() * (B.H - 5)); if (S.cells[y] && !S.cells[y][x]) { S.cells[y][x] = t; n--; } } }; put("dynamite", 2 + Math.floor(Math.random() * 2)); if (ev.mineLevel === 4) put("torchstand", 1); }          // ящики динамита; на 4-м уровне — стойка с потухшим факелом (не больше одной)
    if (ev.place === "Зыбучие пески") { let n = 4 + Math.floor(Math.random() * 3); for (let k = 0; k < 80 && n > 0; k++) { const x = Math.floor(Math.random() * B.W), y = 2 + Math.floor(Math.random() * (B.H - 5)); if (S.cells[y] && !S.cells[y][x]) { S.cells[y][x] = "quicksand"; n--; } } }          // зыбучий песок на поле
    if (ev.cold) {          // Ледяной грот: холод героев (общий объект с картой разлома), 2–3 имперские жаровни, у стража — огромная горящая жаровня
      S.cold = ev.cold;
      let n = 2 + Math.floor(Math.random() * 2); for (let k = 0; k < 60 && n > 0; k++) { const x = 1 + Math.floor(Math.random() * (B.W - 2)), y = 2 + Math.floor(Math.random() * (B.H - 5)); if (S.cells[y] && !S.cells[y][x]) { S.cells[y][x] = "brazier"; n--; } }
      if (ev.bigBrazier) { const x = Math.floor(B.W / 2), y = B.H - 1; S.cells[y][x] = "bigBrazier"; S.bigBrazier = { x, y }; }
    }
    if (ev.place === "Пылающие земли") { let n = 3 + Math.floor(Math.random() * 2); for (let k = 0; k < 40 && n > 0; k++) { const x = Math.floor(Math.random() * B.W), y = 2 + Math.floor(Math.random() * (B.H - 4)); if (S.cells[y] && !S.cells[y][x]) { S.cells[y][x] = "fire"; n--; } } }          // пылающие земли: 3–4 очага огня на поле
    if (B.placeEnv && !ev.arena) B.placeEnv(S, ev);
    uidSeq = 1;
    B.S = S;
    const heroes = (state.party || []).filter(c => !c.dead).map(heroUnit);
    heroes.forEach(h => { S.units.push(h); if (B.initUnit) B.initUnit(h); });
    const names = {};
    ev.list.forEach(id => { names[id] = (names[id] || 0) + 1; });
    const seen = {};
    ev.list.forEach((id, idx) => { const m = monUnit(id, idx); seen[id] = (seen[id] || 0) + 1; if (names[id] > 1) { m.numName = m.base + " " + seen[id]; m.name = m.base; } S.units.push(m); if (B.initUnit) B.initUnit(m);
      const tb = ev.tBoost; if (tb) { if (tb.hp) { m.maxHp = Math.round(m.maxHp * tb.hp); m.hp = m.maxHp; } if (tb.dmg || tb.hit) m.atk = (m.atk || []).map(a => ({ ...a, hit: (a.hit || 0) + (tb.hit || 0), dmg: a.dmg && typeof a.dmg === "object" ? { ...a.dmg, b: (a.dmg.b || 0) + (tb.dmg || 0) } : a.dmg })); } });          // Башня: с 10-го и 20-го уровня враги сильнее
    return S;
  }
  B.newBattle = newBattle;
  // Выстрелы героя в этом бою: сколько стрел ушло из колчана и сколько из них сломалось.
  B.arrowLog = id => { const L = B.S.arrowLog; return (L[id] ||= { shot: 0, broken: 0 }); };
  B.byId = id => units().find(u => u.id === id) || null;
  B.heroes = () => units().filter(u => u.side === "hero" && !u.summon);        // настоящие герои отряда (без призванных волков и двойников)
  B.mons = () => units().filter(u => u.side === "mon" && !u.summon);
  B.isHero = u => u.side === "hero" && !u.summon;
  B.cellFree = (u, x, y) => canStand(u, x, y);
})();
