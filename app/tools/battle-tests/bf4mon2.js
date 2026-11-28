// 27.11: новые монстры Башни (9: клякса, метла, птенец; 7: ученик, грифон, каминный дух, пугало-голем; 6: смотритель, виверна, кукловод) — создание, способности, автобои;
// состав боёв Башни по уровням (автор 27.11). Запуск: NODE_PATH=$(npm root -g) node bf4mon2.js [N]. Нужен сервер на :8765.
const { chromium } = require('playwright');
const N = +process.argv[2] || 2;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 400, height: 860 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|ERR_FILE/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript((o) => { window.__only = o; localStorage.setItem('sputnik.state.v2', JSON.stringify({ party: [], sessions: [], settings: { tactical: true, master: true, monDice: false } })); }, process.env.ONLY || '');
  await p.goto(process.env.APP_URL || 'http://127.0.0.1:8765/index.html'); await p.waitForTimeout(500);
  const r = await p.evaluate(async (N) => {
    const ONLY = (window.__only || '').split(',').filter(Boolean), o = {}, IDS0 = ['ink-blot', 'living-broom', 'stone-chick', 'failed-apprentice', 'spire-griffon', 'hearth-spirit', 'scarecrow-golem', 'tower-warden', 'spire-wyvern', 'puppeteer'], IDS = IDS0;
    const mk = (id, n, lvl) => { const c = Object.assign(clone(state.example), { id, name: n, example: false, level: lvl || 6, rank: 6 }); ensureKit(c); c.hp = maxHp(c); return c; };
    state.party = [mk('p0', 'А'), mk('p1', 'Б'), mk('p2', 'В')]; newRun();
    await loadBattle(); const B = Battle; B.cfg.fast = true;
    const field = list => { state.party.forEach(c => { c.dead = false; c.hp = maxHp(c); c.mp = maxMp(c); }); const S = B.newBattle({ list, zone: 'stone', floor: 4, kind: 'hard', title: 'x' }); B.placeHeroesDefault(S); B.placeMonsters(S); B.preStart(S); S.phase = 'fight'; B.running = true;
      for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) S.cells[y][x] = null; S.dark = false; S.objs = []; S.round = 1;
      const hs = S.units.filter(u => u.side === 'hero'), ms = S.units.filter(u => u.side === 'mon'); ms.forEach(m => { B.removeStatus(m, 'hidden'); m.x = 20; m.y = 20; }); hs.forEach((h, i) => { h.x = 6; h.y = i; h.t = { move: 4, action: 1, bonus: 1, react: 1 }; });
      ms.forEach(m => { m.t = { move: 6, action: 1, bonus: 1, react: 1 }; m.cd = {}; }); return { S, hs, ms }; };
    const put = (u, x, y) => { u.x = x; u.y = y; };
    const away = hs => hs.forEach((h, i) => put(h, 9, 9 - i));
    const use = async (u, id, picks) => { u.cd = {}; u.t = { move: 6, action: 1, bonus: 1, react: 1 }; return B.useActive(u, id, picks || {}); };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // A. создание: атаки, пассивка и активка, класс, эссенция по шкале
    const bad = [];
    for (const id of IDS) { const { ms } = field([id]); const m = ms.find(x => x.ref === id), e = ESSENCES[id]; if (!m || !m.atk.length || !B.A[id] || !B.P[id] || !(m.pass || []).includes(id) || !e || !e.passive.name || !e.active.name) bad.push(id); B.running = false; B.S = null; }
    o.create = bad.length ? bad : true;
    o.marionetteHidden = MONSTERS.find(m => m.id === 'marionette').draft === true && !twPool(8).some(m => m.id === 'marionette');
    // B. способности (спасброски всегда проваливаются)
    const T = {}; const realSave = B.doSave; B.doSave = async () => ({ ok: false, total: 1 });
    { const { S, hs, ms } = field(['ink-blot']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1));
      const s0 = B.sightRange(hs[0]); B.P['ink-blot'].afterAttack(m, { res: { hit: true }, tgt: hs[0] }); T.inkSight = B.sightRange(hs[0]) === s0 - 1 || [s0, B.sightRange(hs[0])];
      B.removeStatus(hs[0], 'inked'); await B.coldTurnStart(hs[1]); T.inkBack = B.sightRange(hs[0]) === s0;
      put(hs[0], 6, 6); await use(m, 'ink-blot', { cell: [6, 4] }); T.inkZone = (S.zones || []).some(z => z.kind === 'ink');
      hs[0].t = { move: 4, action: 1, bonus: 1, react: 1 }; await B.moveAlong(hs[0], [[6, 5], [6, 4], [6, 3]], { noProvoke: true }); T.inkSlip = B.has(hs[0], 'prone') && hs[0].y === 5 || [hs[0].x, hs[0].y, hs[0].conds.map(c => c.id)];
      T.inkResist = B.P['body:ink-blot'].resist(m, { dt: 'bludgeon' }) === true; B.S = null; }
    { const { S, hs, ms } = field(['living-broom']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); await use(m, 'living-broom', { unit: hs[0] }); T.broom = B.dist(m, hs[0]) === 2 && hs[0].t.react === 0 && !!B.has(hs[0], 'noreact') || [B.dist(m, hs[0]), hs[0].t.react]; B.S = null; }
    { const { S, hs, ms } = field(['stone-chick']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); const h0 = hs[0].hp; await use(m, 'stone-chick', { unit: hs[0] });
      T.chickFall = hs[0].hp < h0 && !!B.has(hs[0], 'prone') && !!B.has(m, 'prone');
      m.hp = Math.floor(m.maxHp * 0.4); B.P['stone-chick'].onDamaged(m, {}); T.chickFright = B.has(m, 'stonefright') && B.speedOf(m) === 0; const p0 = m.prot; B.S = null; }
    { const { S, hs, ms } = field(['failed-apprentice']); const m = ms[0]; put(m, 3, 1); put(hs[0], 3, 5); put(hs[1], 4, 5); put(hs[2], 9, 9); const h0 = hs[0].hp; await use(m, 'failed-apprentice', { unit: hs[0] }); T.bolt = hs[0].hp < h0;
      let spark = 0; for (let i = 0; i < 60; i++) { const parts = [{ v: 5, dt: 'force' }]; B.P['failed-apprentice'].abilityParts(m, { tgt: hs[0], parts, o: {} }); if (parts.length > 1) spark++; } T.spark = spark > 2 && spark < 30 || spark;
      let near = 0; for (let i = 0; i < 40; i++) { m.cd = {}; const a = hs[1].hp; await use(m, 'failed-apprentice', { unit: hs[0] }); if (hs[1].hp < a) near++; hs[0].hp = hs[0].maxHp; hs[1].hp = hs[1].maxHp; } T.boltSplash = near > 0 || near; B.S = null; }
    { const { S, hs, ms } = field(['spire-griffon']); const m = ms[0]; put(m, 3, 3); put(hs[0], 5, 3); away(hs.slice(1)); B.addStatus(hs[0], 'hidden', { k: Infinity }); B.P['spire-griffon'].turnStart(m); T.keenEye = !B.has(hs[0], 'hidden');
      const x0 = hs[0].x, y0 = hs[0].y, h0 = hs[0].hp; await use(m, 'spire-griffon', { unit: hs[0] }); T.carry = (hs[0].x !== x0 || hs[0].y !== y0) && hs[0].hp < h0 && B.has(hs[0], 'prone') && B.dist(m, hs[0]) <= 1 || [hs[0].x, hs[0].y, B.dist(m, hs[0])]; B.S = null; }
    { const { S, hs, ms } = field(['hearth-spirit']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); put(hs[1], 3, 5); put(hs[2], 9, 9); B.P['hearth-spirit'].turnStart(m);
      const a = await B.applyDamage(null, hs[0], [{ v: 5, dt: 'fire', label: 't' }], {}); const c = await B.applyDamage(null, hs[2], [{ v: 5, dt: 'fire', label: 't' }], {}); T.fan = a.total === c.total + 2 || [a.total, c.total];
      m.hp = m.maxHp - 10; await B.applyDamage(null, m, [{ v: 6, dt: 'fire', label: 't' }], {}); T.fireHeals = m.hp > m.maxHp - 10 || m.hp;
      const h0 = hs[0].hp + hs[1].hp; await use(m, 'hearth-spirit', { cell: [3, 4] }); T.breath = hs[0].hp + hs[1].hp < h0; T.breathCd = D => B.D.essCd['hearth-spirit'] === 4; T.breathCd = B.D.essCd['hearth-spirit'] === 4 && ESSENCES['hearth-spirit'].active.text.includes('2к6'); B.S = null; }
    { const { S, hs, ms } = field(['scarecrow-golem']); const m = ms[0]; put(m, 3, 3); away(hs); const prot0 = m.prot, ac0 = m.ac, sp0 = B.speedOf(m);
      await B.applyDamage(null, m, [{ v: 999, dt: 'slash', label: 't' }], { pure: true }); T.unmask = B.alive(m) && !m.down && m.hp === Math.round(m.maxHp * 0.4) && m.prot === 0 && m.ac === ac0 + 2 && B.speedOf(m) >= sp0 + 2 || [m.hp, m.prot, m.ac, ac0, B.speedOf(m), sp0];
      T.unmaskDmg = B.P['body:scarecrow-golem'].dmgBonusVs(m, { o: { ctx: {} } }) === 4; await B.applyDamage(null, m, [{ v: 999, dt: 'slash', label: 't' }], { pure: true }); T.unmaskOnce = !B.alive(m) || m.down;
      B.S = null; }
    { const { S, hs, ms } = field(['scarecrow-golem']); const h = hs[0]; h.pass.push('scarecrow-golem'); away(ms); put(h, 3, 3); h.hp = Math.floor(h.maxHp * 0.4); const sp0 = B.speedOf(h); B.P['scarecrow-golem'].onDamaged(h, {}); T.frame = B.has(h, 'frameon') && B.speedOf(h) === sp0 + 1;
      h.cd = {}; h.mp = 50; h.t = { move: 4, action: 1, bonus: 1, react: 1 }; await B.useActive(h, 'scarecrow-golem', { cell: [3, 6] }); T.spring = h.y === 6 && !!B.has(h, 'springjump'); const cx = { tgt: ms[0], adv: [], mods: [] }; B.P['scarecrow-golem'].attackMods(h, cx); T.springAdv = cx.adv.length === 1 && !B.has(h, 'springjump'); B.S = null; }
    { const { S, hs, ms } = field(['tower-warden']); const m = ms[0]; put(m, 3, 1); put(hs[0], 3, 5); put(hs[1], 4, 5); put(hs[2], 9, 9); await use(m, 'tower-warden', { cell: [3, 5] }); T.rune = (S.zones || []).some(z => z.kind === 'rune' && z.owner === m.id);
      const h0 = hs[0].hp; await B.coldTurnStart(hs[0]); T.runeStart = hs[0].hp < h0; const h1 = hs[0].hp; await B.coldTurnStart(hs[0]); T.runeOnce = hs[0].hp === h1;
      put(m, 3, 4); const sc = { mods: [] }; B.P['tower-warden'].saveMods(m, sc); T.runeSave = sc.mods.some(x => x.v === 2);
      const fc = { o: { from: m }, mods: [] }; B.P['tower-warden'].foeSaveAura(m, { u: hs[0], ctx: fc }); T.lore = fc.mods.some(x => x.v === -1);
      put(m, 0, 0); put(hs[0], 1, 0); m.runeJump = null; await B.P['body:tower-warden'].turnStartAsync(m); T.runeJump = B.dist(m, hs[0]) > 1 || [m.x, m.y];
      const h = hs[2]; h.pass.push('tower-warden'); h.ess = [...(h.ess || []), 'tower-warden']; h.maxMp = 40; h.mp = 40; let spent = 0; for (let i = 0; i < 3; i++) { h.cd = {}; h.t = { move: 4, action: 1, bonus: 1, react: 1 }; const a = h.mp; await B.useActive(h, 'tower-warden', { cell: [5, 2] }); spent += a - h.mp; } T.loreFree = spent === 10 || spent; B.S = null; }
    { const { S, hs, ms } = field(['spire-wyvern']); const m = ms[0]; put(m, 2, 2); put(hs[0], 6, 6); away(hs.slice(1)); m.atk.forEach(a => a.hit = 99);
      const h0 = hs[0].hp; for (let i = 0; i < 4 && hs[0].hp === h0; i++) await use(m, 'spire-wyvern', { unit: hs[0] }); T.dive = B.dist(m, hs[0]) <= 1 && hs[0].hp < h0;          // натуральная 1 — промах: до 4 попыток
      B.P['spire-wyvern'].onHitDealt(m, { tgt: hs[0], atk: { dt: 'pierce' } }); await B.flushQueue(); T.venom = B.has(hs[0], 'spirevenom') && hs[0].pass.includes('body:spirevenom');
      const h1 = hs[0].hp; await B.P['body:spirevenom'].turnStartAsync(hs[0]); T.venomTick = hs[0].hp < h1; await B.P['body:spirevenom'].turnStartAsync(hs[0]); T.venomEnds = !B.has(hs[0], 'spirevenom'); B.S = null; }
    { const { S, hs, ms } = field(['puppeteer']); const m = ms.find(x => x.ref === 'puppeteer'), ds = ms.filter(x => x.ref === 'marionette'); T.dolls = ds.length === 2 && ds.every(d => d.noReward) || ds.length;
      put(m, 3, 3); ds.forEach((d, i) => put(d, 1 + i, 1)); const h0 = m.hp; await B.applyDamage(null, m, [{ v: 20, dt: 'slash', label: 't' }], { pure: true }); T.halfDmg = h0 - m.hp === 10 || h0 - m.hp;
      ds.forEach(d => B.kill(d, null)); const h1 = m.hp; await B.applyDamage(null, m, [{ v: 20, dt: 'slash', label: 't' }], { pure: true }); T.fullDmg = h1 - m.hp === 20 || h1 - m.hp;
      const rs = await use(m, 'puppeteer'); T.resummon = S.units.filter(x => x.ref === 'marionette' && B.alive(x)).length === 1 || [rs, B.mons().map(x => x.ref + ':' + x.alive), S.units.filter(x => x.ref === 'marionette').length];
      const h = hs[0]; h.pass.push('puppeteer'); h.mp = 30; put(h, 6, 6); h.cd = {}; h.t = { move: 4, action: 1, bonus: 1, react: 1 }; await B.useActive(h, 'puppeteer', {}); const hd = S.units.filter(x => x.ref === 'marionette' && x.owner === h.id && B.alive(x));
      T.heroDoll = hd.length === 1 && hd[0].maxHp === 5 * h.level && hd[0].side === 'hero' || [hd.length, hd[0] && hd[0].maxHp];
      put(hd[0], 6, 2); const acts = B.iceActions(h, []); const th = acts.find(a => a.id === 'threads'); T.threads = !!(th && th.enabled); if (th) await th.run(); T.swap = h.y === 2 && hd[0].y === 6; const th2 = B.iceActions(h, []).find(a => a.id === 'threads'); T.threadsOnce = !!th2 && !th2.enabled; B.S = null; }
    B.doSave = realSave; B.running = false;
    const fails = Object.entries(T).filter(([, v]) => v !== true).map(([k, v]) => k + (v !== false ? ':' + JSON.stringify(v) : '')); o.abilities = fails.length ? fails : true;
    // C. автобои без ошибок (4 героя 6 ур.; 6 класс — один, остальные — по двое)
    const err = []; const res = {};
    for (const id of (ONLY.length ? ONLY : IDS)) { const L = MONSTERS.find(m => m.id === id).cls === 6 ? [id] : [id, id]; let win = 0;
      for (let i = 0; i < N; i++) { try { state.party = [mk('p0', 'А', 6), mk('p1', 'Б', 6), mk('p2', 'В', 6), mk('p3', 'Г', 6)]; const rr = await B.sim({ list: L.slice(), zone: 'stone', floor: 4, ambush: false, kind: 'hard', title: 't' }); if (rr.outcome === 'win') win++; } catch (e) { err.push(id + ': ' + String(e && e.message).slice(0, 120)); } B.S = null; }
      res[id] = win; }
    o.sims = err.length ? err.slice(0, 5) : true; o.simWins = res;
    // D. состав боёв Башни по уровням (автор 27.11)
    const cls = id => MONSTERS.find(m => m.id === id).cls, cnt = (l, c) => l.filter(x => cls(x) === c).length, many = (type, L, n = 60) => Array.from({ length: n }, () => { const t = state.run.tower; if (t) t.shadowMet = true; return towerGroup(type, L); });
    o.lv1_5 = many('group', 3).every(l => l.length === 4 && cnt(l, 8) === 2 && cnt(l, 9) === 2);
    o.lv6_10 = many('group', 8).every(l => l.length === 5 && cnt(l, 9) === 3 && cnt(l, 8) + cnt(l, 7) === 2 && cnt(l, 7) <= 1) && many('group', 8, 80).some(l => cnt(l, 7) === 1);
    o.lv11_15 = many('group', 12).every(l => l.length === 4 && cnt(l, 9) === 1 && cnt(l, 8) === 2 && cnt(l, 7) + cnt(l, 6) === 1) && many('group', 12, 80).some(l => cnt(l, 6) === 1);
    o.lv16_20 = many('group', 18).every(l => { const kp = l.filter(x => x === 'steel-knight').length === 2, base = (kp ? [9, 8, 6] : [9, 8, 7, 6]).every(c => cnt(l, c) >= 1);          // 28.11: пара стальных рыцарей встаёт вместо 7 класса
      return base && (l.length === 4 || (l.length === 5 && cnt(l, 9) + cnt(l, 8) === 3)); }) && many('group', 18, 80).some(l => l.length === 5);
    o.noEarly7 = [1, 2, 3, 4, 5].every(L => ['fight', 'group', 'hard'].every(t => many(t, L, 20).every(l => l.every(x => cls(x) >= 8))));
    o.no6before11 = [6, 8, 10].every(L => ['fight', 'group', 'hard'].every(t => many(t, L, 20).every(l => l.every(x => cls(x) >= 7))));
    o.upTo50 = [25, 33, 44, 50].every(L => many('group', L, 10).every(l => l.length >= 5));
    o.minis = ['tower-warden', 'spire-wyvern', 'puppeteer'].every(id => TW_MINIS.includes(id));
    return o;
  }, N);
  let bad = 0; for (const [k, v] of Object.entries(r)) if (v !== true && k !== 'simWins') { bad++; console.log('  ✗', k, JSON.stringify(v)); }
  console.log('победы:', JSON.stringify(r.simWins));
  if (errs.length) { console.log('ошибки:', errs.slice(0, 5)); bad += errs.length; } console.log(`проверок: ${Object.keys(r).length - 1}, не прошли: ${bad}`); await b.close();
})();
