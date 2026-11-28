// 28.11: механизмы-рыцари и воздушные монстры Башни (29 видов: 9 — подмастерье, пчела, флюгер, стриж, жук; 8 — сквайр, знаменосец, медуза, сокол, котёл, барашек, шлем, манекен;
// 7 — колесница, рупор, вестник, таран, смерч, скат, гироскоп, дракончик, орёл, оружейник, шар, щитоносец; 6 — рыцарь, певец, командор, повелитель бурь):
// создание, способности монстров и эссенций, автобои, состав боёв Башни. Запуск: NODE_PATH=$(npm root -g) node bf4mon3.js [N]. ONLY=id,id — только эти автобои. Нужен сервер на :8765.
const { chromium } = require('playwright');
const N = +process.argv[2] || 2;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 400, height: 860 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|ERR_FILE/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript((o) => { window.__only = o; localStorage.setItem('sputnik.state.v2', JSON.stringify({ party: [], sessions: [], settings: { tactical: true, master: true, monDice: false } })); }, process.env.ONLY || '');
  await p.goto(process.env.APP_URL || 'http://127.0.0.1:8765/index.html'); await p.waitForTimeout(500);
  const r = await p.evaluate(async (N) => {
    const ONLY = (window.__only || '').split(',').filter(Boolean), o = {};
    const IDS = ['clockwork-apprentice', 'shell-bee', 'vane-guard', 'spire-swift', 'gear-beetle', 'mech-squire', 'auto-bannerman', 'sky-jelly', 'mech-falcon', 'steam-boiler', 'cloud-ram', 'watcher-helm', 'tilt-dummy',
      'mech-chariot', 'faith-horn', 'herald-auto', 'siege-ram', 'whirlwind', 'sky-ray', 'gyro-sentry', 'steam-drake', 'storm-eagle', 'armorer-auto', 'balloon-bomber', 'shield-auto', 'steel-knight', 'cloud-singer', 'gear-commander', 'storm-lord'];
    const mk = (id, n, lvl) => { const c = Object.assign(clone(state.example), { id, name: n, example: false, level: lvl || 6, rank: 6 }); ensureKit(c); c.hp = maxHp(c); return c; };
    state.party = [mk('p0', 'А'), mk('p1', 'Б'), mk('p2', 'В')]; newRun();
    await loadBattle(); const B = Battle; B.cfg.fast = true;
    const field = list => { state.party.forEach(c => { c.dead = false; c.hp = maxHp(c); c.mp = maxMp(c); }); const S = B.newBattle({ list, zone: 'stone', floor: 4, kind: 'hard', title: 'x' }); B.placeHeroesDefault(S); B.placeMonsters(S); B.preStart(S); S.phase = 'fight'; B.running = true;
      for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) S.cells[y][x] = null; S.dark = false; S.objs = []; S.round = 1; S.zones = []; S.dust = [];
      const hs = S.units.filter(u => u.side === 'hero'), ms = S.units.filter(u => u.side === 'mon'); ms.forEach(m => { B.removeStatus(m, 'hidden'); m.x = 20; m.y = 20; }); hs.forEach((h, i) => { h.x = 6; h.y = i; h.t = { move: 4, action: 1, bonus: 1, react: 1 }; });
      ms.forEach(m => { m.t = { move: 6, action: 1, bonus: 1, react: 1 }; m.cd = {}; }); S.order = S.units.map(u => u.id); S.turn = 0; return { S, hs, ms }; };
    const put = (u, x, y) => { u.x = x; u.y = y; };
    const away = hs => hs.forEach((h, i) => put(h, 9, 9 - i));
    const turnOf = u => { B.S.turn = B.S.order.indexOf(u.id); };
    const use = async (u, id, picks) => { u.cd = {}; u.t = { move: 6, action: 1, bonus: 1, react: 1 }; turnOf(u); return B.useActive(u, id, picks || {}); };
    const hero = (h, id) => { if (!h.pass.includes(id)) h.pass.push(id); h.ess = [...(h.ess || []), id]; h.maxMp = 60; h.mp = 60; return h; };
    // A. создание
    const bad = [];
    for (const id of IDS) { const { ms } = field([id]); const m = ms.find(x => x.ref === id), e = ESSENCES[id]; if (!m || !m.atk.length || !B.A[id] || !B.P[id] || !(m.pass || []).includes(id) || !e || !e.passive.name || !e.active.name) bad.push(id); B.running = false; B.S = null; }
    o.create = bad.length ? bad : true;
    // B. способности (спасброски врагов всегда проваливаются)
    const T = {}; const realSave = B.doSave; B.doSave = async () => ({ ok: false, total: 1 });
    const hit = u => (u.atk || []).forEach(a => a.hit = 99);
    { const { S, hs, ms } = field(['clockwork-apprentice', 'mech-squire']); const m = ms[0], sq = ms[1]; put(m, 3, 3); put(sq, 4, 3); away(hs); sq.hp = sq.maxHp - 10; await use(m, 'clockwork-apprentice', { unit: sq }); T.appFix = sq.hp > sq.maxHp - 10;
      const h = hero(hs[0], 'clockwork-apprentice'); put(h, 6, 6); h.hp = h.maxHp - 10; await use(h, 'clockwork-apprentice', { unit: h }); T.appHero = h.hp > h.maxHp - 10;
      const c = state.party[0]; c.essences = ['clockwork-apprentice']; const a1 = repairAmount(c, Object.keys(REPAIR_BASE)[0]); c.essences = []; const a0 = repairAmount(c, Object.keys(REPAIR_BASE)[0]); T.appRepair = a1 === a0 + 1 || [a0, a1]; B.S = null; }
    { const { S, hs, ms } = field(['shell-bee']); const m = ms[0]; put(m, 3, 0); put(hs[0], 3, 5); away(hs.slice(1)); hit(m); turnOf(m); await B.P['body:shell-bee'].turnStartAsync(m); T.beeAim = !!B.has(hs[0], 'beeaim') && m.t.action === 0 || [m.t.action, hs[0].conds.map(c => c.id)];
      m.t = { move: 6, action: 1, bonus: 1, react: 1 }; const h0 = hs[0].hp; await B.P['body:shell-bee'].turnStartAsync(m); await B.flushQueue(); T.beeShot = hs[0].hp < h0 && !B.has(hs[0], 'beeaim'); T.beeDies = !B.alive(m) || m.down;
      const h = hero(hs[1], 'shell-bee'); put(h, 6, 6); const t = ms[0]; const { ms: ms2 } = { ms }; B.S = null; }
    { const { S, hs, ms } = field(['vane-guard']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 5); away(hs.slice(1)); turnOf(m); await B.P['body:vane-guard'].turnStartAsync(m); T.vanePush = B.dist(m, hs[0]) === 4 || B.dist(m, hs[0]);
      const h = hero(hs[1], 'vane-guard'); put(h, 3, 4); turnOf(h); await B.push(m, h.x, h.y, 1); T.vaneHero = B.dist(m, h) === 3 || B.dist(m, h); B.S = null; }
    { const { S, hs, ms } = field(['spire-swift']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); m.t = { move: 6, action: 1, bonus: 1, react: 1 }; B.P['body:spire-swift'].afterAttack(m, {}); T.swiftAway = m.t.disengage === true;
      const h = hero(hs[1], 'spire-swift'); put(h, 6, 6); put(hs[2], 6, 2); await use(h, 'spire-swift', { unit: hs[2] }); T.swiftLoop = !!B.has(hs[2], 'swiftloop') && B.dist(h, hs[2]) <= 1;
      const cx = { tgt: m, adv: [], mods: [], dis: [], extra: [] }; B.P['body:twbuff'].attackMods(hs[2], cx); T.swiftAdv = cx.adv.length === 1; S.round = 1; h.swiftDone = false; T.swiftFirst = B.P['spire-swift'].dmgBonusVs(h, { o: { ctx: {} } }) >= 1; B.S = null; }
    { const { S, hs, ms } = field(['gear-beetle']); const m = ms[0]; put(m, 3, 3); away(hs); B.kill(m, null); T.gearsZone = (S.zones || []).some(z => z.kind === 'gears');
      put(hs[0], 3, 6); hs[0].t = { move: 4, action: 1, bonus: 1, react: 1 }; await B.moveAlong(hs[0], [[3, 5], [3, 4]], { noProvoke: true }); T.gearsSlip = !!B.has(hs[0], 'prone');
      const { S: S2, hs: h2, ms: m2 } = field(['gear-beetle']); const bb = m2[0]; put(bb, 3, 3); put(h2[0], 3, 5); away(h2.slice(1)); await use(bb, 'gear-beetle', { unit: h2[0] }); T.gearThrow = !!B.has(h2[0], 'prone');
      put(h2[1], 3, 4); turnOf(h2[1]); await B.push(bb, 3, 4, 3); T.grip = bb.y === 2 || bb.y; B.S = null; }
    { const { S, hs, ms } = field(['mech-squire', 'tilt-dummy']); const sq = ms[0], du = ms[1]; put(sq, 3, 3); put(du, 4, 3); put(hs[0], 4, 4); away(hs.slice(1));
      const nt = await B.P['body:mech-squire'].redirectAlly(sq, { att: hs[0], tgt: du }); T.squireTake = nt === sq; const nt2 = await B.P['body:mech-squire'].redirectAlly(sq, { att: hs[0], tgt: du }); T.squireOnce = nt2 == null;
      const h = hero(hs[1], 'mech-squire'); put(h, 6, 6); put(hs[2], 6, 5); await use(h, 'mech-squire', { unit: hs[2] }); T.squireHand = !!B.has(hs[2], 'squirehand'); B.S = null; }
    { const { S, hs, ms } = field(['auto-bannerman', 'mech-squire']); const m = ms[0], sq = ms[1]; put(m, 3, 3); put(sq, 2, 3); away(hs); B.P['body:auto-bannerman'].turnStart(m); T.banner = (S.banners || []).length === 1 && S.cells[S.banners[0].y][S.banners[0].x] === 'banner';
      const cx = { mods: [], adv: [], dis: [] }; B.P['auto-bannerman'].attackAura(m, { att: sq, ctx: cx }); T.bannerAura = cx.mods.some(x => x.l === 'Знамя'); B.S = null; }
    { const { S, hs, ms } = field(['sky-jelly']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); B.P['body:sky-jelly'].onHitDealt(m, { tgt: hs[0], atk: { kind: 'melee' } }); await B.flushQueue(); T.jellyPara = !!B.has(hs[0], 'paralyzed');
      const h = hero(hs[1], 'sky-jelly'); put(h, 6, 6); put(ms[0], 6, 4); await use(h, 'sky-jelly', { unit: ms[0] }); T.jellyHero = !!B.has(ms[0], 'jellystung') && B.speedOf(ms[0]) === 0;
      T.jellyRes = B.P['sky-jelly'].dmgFlat(h, { dt: 'poison', v: 5 }) === -2; B.S = null; }
    { const { S, hs, ms } = field(['mech-falcon']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); m.t = { move: 6, action: 1, bonus: 1, react: 1, moved: 3 }; B.P['body:mech-falcon'].onHitDealt(m, { tgt: hs[0], atk: { kind: 'melee' } }); T.falconPeck = !!B.has(hs[0], 'pecked');
      hs[1].hurtRound = S.round; const cx = { tgt: hs[1], mods: [] }; B.P['mech-falcon'].attackMods(m, cx); T.falconCalc = cx.mods.some(x => x.v === 2); B.S = null; }
    { const { S, hs, ms } = field(['steam-boiler']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); const h0 = hs[0].hp; B.kill(m, null); await B.flushQueue(); T.boilerBoom = hs[0].hp < h0 && (S.dust || []).some(d => d.steam);
      const { hs: h2, ms: m2 } = field(['steam-boiler']); const bo = m2[0]; put(bo, 3, 3); put(h2[0], 3, 4); put(h2[1], 3, 5); put(h2[2], 9, 9); const a0 = h2[0].hp + h2[1].hp; await use(bo, 'steam-boiler', { cell: [3, 4] }); T.boilerJet = h2[0].hp + h2[1].hp < a0; B.S = null; }
    { const { S, hs, ms } = field(['cloud-ram']); const m = ms[0]; put(m, 3, 3); away(hs); await B.applyDamage(hs[0], m, [{ v: 3, dt: 'slash', label: 't' }], {}); T.ramFog = S.cells[3][3] === 'fog';
      m.hp = Math.floor(m.maxHp * 0.3); await use(m, 'cloud-ram', {}); T.cloudForm = !!B.has(m, 'cloudform') && B.P['body:cloudform'].resist(m, { dt: 'slash' }) === true && !B.inAttackRange(m, hs[0], m.atk[0]);
      const h = hero(hs[1], 'cloud-ram'); T.ramSoft = B.wallSoft(h) === true; B.S = null; }
    { const { S, hs, ms } = field(['watcher-helm']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 6); away(hs.slice(1)); await use(m, 'watcher-helm', { unit: hs[0] }); T.helmMark = !!B.has(hs[0], 'helmmark');
      const cx = { att: ms[0], tgt: hs[0], mods: [], adv: [], dis: [], notes: [] }; B.P['body:twbuff'].defendMods(hs[0], cx); T.helmProt = cx.protIgnore === 2; B.S = null; }
    { const { S, hs, ms } = field(['tilt-dummy']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); hit(m); const h0 = hs[0].hp; for (let i = 0; i < 4 && hs[0].hp === h0; i++) { m.tiltHit = {}; B.P['body:tilt-dummy'].onMissedBy(m, { atk: { kind: 'melee' }, att: hs[0] }); await B.flushQueue(); } T.tiltRiposte = hs[0].hp < h0 || hs[0].hp;
      const h = hero(hs[1], 'tilt-dummy'); B.P['tilt-dummy'].onMissedBy(h, { atk: { kind: 'melee' }, att: m }); B.P['tilt-dummy'].onMissedBy(h, { atk: { kind: 'melee' }, att: m }); T.tiltTrain = (B.has(h, 'tilttrain') || {}).data.n === 2; B.S = null; }
    // 7 класс
    { const { S, hs, ms } = field(['mech-chariot']); const m = ms[0]; put(m, 3, 0); put(hs[0], 3, 3); away(hs.slice(1)); const h0 = hs[0].hp; const ls = B.A['mech-chariot'].tgt(m).cells; const c = ls.find(([x, y]) => x === 3 && y > 3);
      if (c) await use(m, 'mech-chariot', { cell: c }); T.charge = !!c && hs[0].hp < h0 && !!B.has(hs[0], 'prone') && m.y > 3 || [c, m.x, m.y]; B.S = null; }
    { const { S, hs, ms } = field(['faith-horn', 'mech-squire']); const m = ms[0], sq = ms[1]; put(m, 3, 3); put(sq, 4, 3); away(hs); S.round = 2; m.hornReady = true; m.hornMoved = false; sq.hp = sq.maxHp - 10;
      B.P['body:faith-horn'].turnStart(m); T.sermon = !!B.has(m, 'sermon') && !!B.has(sq, 'sermonward') && sq.hp > sq.maxHp - 10; const sc = { mods: [] }; B.P['body:twbuff'].saveMods(sq, sc); T.sermonSave = sc.mods.some(x => x.v === 2);
      const h = hero(hs[0], 'faith-horn'); put(h, 6, 6); put(hs[1], 6, 5); hs[1].hp = hs[1].maxHp - 10; await use(h, 'faith-horn', {}); T.litany = hs[1].hp > hs[1].maxHp - 10; B.S = null; }
    { const { S, hs, ms } = field(['herald-auto']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); put(hs[1], 3, 5); put(hs[2], 9, 9); await use(m, 'herald-auto', { cell: [3, 4] }); T.trumpet = !!B.has(hs[0], 'stunned') && !!B.has(hs[1], 'stunned');
      S.round = 2; const n0 = B.mons().length; await B.P['body:herald-auto'].turnStartAsync(m); T.heraldCall = B.mons().length === n0 + 1 || [n0, B.mons().length]; T.echo = B.P['herald-auto'].dmgOut(m, { tgt: hs[0], o: { ctx: {} } }) === 2; B.S = null; }
    { const { S, hs, ms } = field(['siege-ram']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); m.t = { move: 6, action: 1, bonus: 1, react: 1, straight: 3 }; B.P['body:siege-ram'].onHitDealt(m, { tgt: hs[0], atk: { kind: 'melee' } }); await B.flushQueue(); T.ramPush = hs[0].y === 6 || hs[0].y;
      turnOf(m); T.ramWall = B.wallDice(hs[0]) === 2; B.S = null; }
    { const { S, hs, ms } = field(['whirlwind']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); const h0 = hs[0].hp; await B.coldTurnEnd(m); T.whirlFling = hs[0].hp < h0 && B.dist(m, hs[0]) !== 1 || [hs[0].hp, h0, B.dist(m, hs[0])];
      const h = hero(hs[1], 'whirlwind'); put(h, 6, 6); put(ms[0], 6, 4); await use(h, 'whirlwind', {}); T.whirlPull = B.dist(h, ms[0]) <= 1; T.whirlThrough = B.canPass(h, ms[0].x, ms[0].y, {}) === true; B.S = null; }
    { const { S, hs, ms } = field(['sky-ray']); const m = ms[0]; put(m, 0, 0); put(hs[0], 4, 4); away(hs.slice(1)); await use(m, 'sky-ray', { cell: [4, 4] }); T.rayZone = (S.zones || []).some(z => z.kind === 'rayshadow');
      const h0 = hs[0].hp; await B.P['sky-ray'].turnStartAsync(m); T.rayFall = hs[0].hp < h0 && !!B.has(hs[0], 'prone') && !(S.zones || []).some(z => z.kind === 'rayshadow'); B.S = null; }
    { const { S, hs, ms } = field(['gyro-sentry']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 7); away(hs.slice(1)); const cx = { atk: { kind: 'ranged' }, mods: [] }; B.P['body:gyro-sentry'].defendMods(m, cx); T.gyroMinus = cx.mods.some(x => x.v === -2);
      const h0 = hs[0].hp; B.P['body:gyro-sentry'].onMissedBy(m, { atk: { kind: 'ranged' }, att: hs[0] }); await B.flushQueue(); T.gyroReflect = hs[0].hp < h0;
      const h = hero(hs[1], 'gyro-sentry'); put(h, 6, 6); put(hs[2], 6, 5); await use(h, 'gyro-sentry', {}); const cg = { atk: { kind: 'ranged' }, mods: [] }; B.P['gyro-sentry'].guardAura(h, { tgt: hs[2], ctx: cg }); T.gyroSpin = cg.mods.some(x => x.v === -3); B.S = null; }
    { const { S, hs, ms } = field(['steam-drake']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); const s0 = B.sightRange(hs[0]); await use(m, 'steam-drake', { cell: [3, 4] }); T.drakeSteam = !!B.has(hs[0], 'steamed') && B.sightRange(hs[0]) === Math.max(1, s0 - 2) || [s0, B.sightRange(hs[0])];
      const h = hero(hs[1], 'steam-drake'); B.P['steam-drake'].dmgFlat(h, { dt: 'fire', v: 4 }); const cx = { tgt: m, adv: [], mods: [], extra: [] }; B.P['body:twbuff'].attackMods(h, cx); T.drakeValve = cx.extra.some(e => e.dt === 'fire'); B.S = null; }
    { const { S, hs, ms } = field(['storm-eagle']); const m = ms[0]; put(m, 3, 0); put(hs[0], 3, 5); away(hs.slice(1)); await use(m, 'storm-eagle', { unit: hs[0] }); T.eagleCharge = !!B.has(hs[0], 'charged');
      const a = await B.applyDamage(null, hs[0], [{ v: 4, dt: 'lightning', label: 't' }], {}); T.eagleDouble = a.total >= 8 || a.total; T.eagleFeather = B.P['storm-eagle'].dmgBonusVs(hero(hs[1], 'storm-eagle'), { dt: 'lightning' }) === 2; B.S = null; }
    { const { S, hs, ms } = field(['armorer-auto', 'mech-squire']); const m = ms[0], sq = ms[1]; put(m, 3, 3); put(sq, 4, 3); away(hs); await use(m, 'armorer-auto', { unit: sq }); T.hone = (B.has(sq, 'honed') || {}).data.v === 2;
      await use(m, 'armorer-auto', { unit: sq }); T.honeOnce = (B.has(sq, 'honed') || {}).data.v === 2; B.S = null; }
    { const { S, hs, ms } = field(['balloon-bomber']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 4); put(hs[1], 4, 4); put(hs[2], 9, 9); T.tooHigh = !B.inAttackRange(hs[0], m, { kind: 'melee', reach: 1 }) && B.inAttackRange(hs[0], m, { kind: 'melee', reach: 2 });
      const a0 = hs[0].hp + hs[1].hp; m.bombAt = null; await B.P['body:balloon-bomber'].turnStartAsync(m); T.bomb = hs[0].hp + hs[1].hp < a0; B.S = null; }
    { const { S, hs, ms } = field(['shield-auto']); const m = ms[0]; put(m, 3, 3); put(hs[0], 3, 7); away(hs.slice(1)); const l = B.A['shield-auto'].tgt(m).cells[0]; await use(m, 'shield-auto', { cell: l }); let n = 0; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (S.cells[y][x] === 'shields') n++; T.shieldWall = n >= 2 || n;
      S.round += 3; B.onRound(S.round); let n2 = 0; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (S.cells[y][x] === 'shields') n2++; T.shieldGone = n2 === 0; B.S = null; }
    // 6 класс
    { const { S, hs, ms } = field(['steel-knight', 'steel-knight']); const [k1, k2] = ms.filter(x => x.ref === 'steel-knight'); T.knightPair = k1.knightPairOn === true && k2.knightPairOn === true; const p0 = k2.prot; put(k1, 3, 3); put(k2, 5, 3); away(hs);
      B.kill(k1, null); T.knightRage = !!B.has(k2, 'knightrage') && k2.prot === Math.max(0, p0 - 3) || [p0, k2.prot]; T.knightDmg = B.P['body:twbuff'].dmgOut(k2, { o: { ctx: {} } }) === 3;
      const h = hero(hs[0], 'steel-knight'); put(h, 6, 6); put(hs[1], 6, 5); T.knightBond = B.protAura(hs[1]) >= 1 && B.protAura(h) >= 1; B.S = null; }
    { const { S, hs, ms } = field(['cloud-singer']); const m = ms[0]; put(m, 3, 0); put(hs[0], 3, 4); away(hs.slice(1)); const h0 = hs[0].hp; await use(m, 'cloud-singer', {}); T.singPull = hs[0].y === 2 && hs[0].hp < h0 || [hs[0].y, hs[0].hp, h0];
      const h = hero(hs[1], 'cloud-singer'); put(h, 6, 6); put(hs[2], 6, 5); T.singSpeed = B.P['body:twaura'].speedBonus(hs[2]) === 1; B.S = null; }
    { const { S, hs, ms } = field(['gear-commander', 'mech-squire']); const m = ms[0], sq = ms[1]; put(m, 3, 1); put(sq, 3, 3); put(hs[0], 3, 4); away(hs.slice(1)); hit(sq); const h0 = hs[0].hp; await B.P['body:gear-commander'].turnStartAsync(m); T.order = hs[0].hp < h0;
      const h = hero(hs[1], 'gear-commander'); const cx = { mods: [] }; const sm = { summon: true, owner: h.id, side: 'hero', pass: [] }; S.units.push(sm); B.P['body:twaura'].attackMods(sm, cx); T.commandVoice = cx.mods.some(x => x.v === 2); S.units.pop(); B.S = null; }
    { const { S, hs, ms } = field(['storm-lord']); const m = ms[0]; put(m, 3, 0); put(hs[0], 3, 6); away(hs.slice(1)); S.round = 1; m.windAt = null; B.P['body:storm-lord'].turnStart(m); T.wind = !!S.wind;
      S.wind = { dx: 0, dy: 1, until: 9 }; T.windMul = B.windMul(hs[0], 0, 1) < 1 && B.windMul(hs[0], 0, -1) > 1; T.windDis = B.windDis(hs[0], { x: 3, y: 0 }) === true && B.windDis(m, hs[0]) === false;
      const h = hero(hs[1], 'storm-lord'); T.arrowSafe = B.arrowSafe(h) === true; await use(h, 'storm-lord', { cell: [h.x + 1, h.y] }); T.heroWind = S.wind && S.wind.dx === 1; B.S = null; }
    B.doSave = realSave; B.running = false;
    const fails = Object.entries(T).filter(([, v]) => v !== true).map(([k, v]) => k + (v !== false ? ':' + JSON.stringify(v) : '')); o.abilities = fails.length ? fails : true;
    // C. автобои без ошибок (4 героя 6 ур.; 6 класс — один, остальные — по двое; рыцари — парой)
    const err = []; const res = {};
    for (const id of (ONLY.length ? ONLY : IDS)) { const c = MONSTERS.find(m => m.id === id).cls, L = id === 'steel-knight' ? [id, id] : c === 6 ? [id] : [id, id]; let win = 0;
      for (let i = 0; i < N; i++) { try { state.party = [mk('p0', 'А', 6), mk('p1', 'Б', 6), mk('p2', 'В', 6), mk('p3', 'Г', 6)]; const rr = await B.sim({ list: L.slice(), zone: 'stone', floor: 4, ambush: false, kind: 'hard', title: 't' }); if (rr.outcome === 'win') win++; } catch (e) { err.push(id + ': ' + e.message + ' ' + (e.stack || '').split('\n')[1]); } }
      res[id] = win + '/' + N; }
    o.sims = err.length ? err.slice(0, 5) : true; o.simWins = res;
    // D. состав боёв Башни
    const many = (type, L, n = 60) => Array.from({ length: n }, () => { const t = state.run.tower; if (t) t.shadowMet = true; return towerGroup(type, L); });
    o.beeLate = [3, 8, 14, 18, 20].every(L => ['group', 'hard', 'fight'].every(t => many(t, L, 40).every(l => !l.includes('shell-bee')))) && [22, 30].every(L => ['hard', 'fight'].every(t => many(t, L, 40).every(l => !l.includes('shell-bee'))));
    o.beeGroup = many('group', 22, 200).some(l => l.includes('shell-bee'));
    o.knightPairs = [18, 30, 44].every(L => many('group', L, 80).every(l => l.filter(x => x === 'steel-knight').length !== 1));
    o.newMinis = ['steel-knight', 'cloud-singer', 'gear-commander', 'storm-lord'].every(id => TW_MINIS.includes(id));
    { const room = { L: 15, type: 'mini', mini: 'gear-commander' }; towerFight(room); const l1 = dgUi.enc && dgUi.enc.list; o.commanderEscort = !!l1 && l1.filter(x => x === 'mech-squire').length === 2 || l1; dgUi.enc = null;
      const room2 = { L: 15, type: 'mini', mini: 'steel-knight' }; towerFight(room2); const l2 = dgUi.enc && dgUi.enc.list; o.knightMini = !!l2 && l2.filter(x => x === 'steel-knight').length === 2 || l2; dgUi.enc = null; }
    return o;
  }, N);
  let bad = 0; for (const [k, v] of Object.entries(r)) if (v !== true && k !== 'simWins') { bad++; console.log('  ✗', k, JSON.stringify(v)); }
  console.log('победы:', JSON.stringify(r.simWins));
  if (errs.length) { console.log('ошибки:', errs.slice(0, 5)); bad += errs.length; } console.log(`проверок: ${Object.keys(r).length - 1}, не прошли: ${bad}`); await b.close();
})();
