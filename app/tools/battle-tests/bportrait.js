// 28.11: три портрета на расу и пол — выбор в окне героя (вкладка «Данные»), ненарисованные недоступны, портрет виден везде (окно героя, отряд, бой).
// Запуск: NODE_PATH=$(npm root -g) node bportrait.js. Нужен сервер на :8765.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 400, height: 860 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|ERR_FILE/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(() => localStorage.setItem('sputnik.state.v2', JSON.stringify({ party: [], sessions: [], settings: { tactical: true, master: true } })));
  await p.goto(process.env.APP_URL || 'http://127.0.0.1:8765/index.html'); await p.waitForTimeout(500);
  const T = await p.evaluate(async () => {
    const T = {}, mk = (id, n, race, g) => { const c = Object.assign(clone(state.example), { id, name: n, example: false, race, gender: g, level: 2 }); ensureKit(c); c.hp = maxHp(c); return c; };
    state.party = [mk('p0', 'Аня', 'human', 'f'), mk('p1', 'Борис', 'dwarf', 'm')]; state.townUnlocked = true;
    T.keys = portraitKey('human', 'm', 1) === 'races/human' && portraitKey('human', 'm', 2) === 'races/human-2' && portraitKey('human', 'f', 1) === 'races/human-f' && portraitKey('human', 'f', 3) === 'races/human-f3';
    T.default = heroFace(state.party[0]) === raceFace('human', 'f');
    openHero('p0'); await new Promise(r => setTimeout(r, 50)); heroUi.tab = 'stats'; renderHero();
    const opts = [...document.querySelectorAll('#heroov .pt-opt')]; T.three = opts.length === 3; T.firstOn = opts[0] && opts[0].classList.contains('on');
    T.locked = opts.slice(1).every(o => o.disabled) || opts.map(o => o.disabled);
    RASTER.add('races/human-f2'); renderHero(); const o2 = document.querySelectorAll('#heroov .pt-opt')[1]; T.unlocked = o2 && !o2.disabled;
    o2.click(); await new Promise(r => setTimeout(r, 50)); T.chosen = state.party[0].portrait === 2;
    T.face2 = heroFace(state.party[0]).includes('races/human-f2'); T.head = !!document.querySelector('#heroov .hero-head img[src*="human-f2"]');
    const o3 = document.querySelectorAll('#heroov .pt-opt')[2]; o3.disabled = false; o3.click(); await new Promise(r => setTimeout(r, 50)); T.noUndrawn = state.party[0].portrait === 2;
    closeHero && closeHero();
    await loadBattle(); const B = Battle; const S = B.newBattle({ list: ['goblin'], zone: 'goblin', floor: 1, kind: 'easy', title: 'x' }); const hu = S.units.find(u => u.id === 'p0' || (u.hero && u.hero.id === 'p0'));
    T.battleFace = !!hu && String(hu.face).includes('human-f2') || (hu && hu.face); B.running = false; B.S = null;
    RASTER.delete('races/human-f2'); T.fallback = heroFace(state.party[0]) === raceFace('human', 'f');
    return T; });
  let bad = 0; for (const [k, v] of Object.entries(T)) if (v !== true) { bad++; console.log('  ✗', k, JSON.stringify(v)); }
  if (errs.length) { console.log('ошибки:', errs.slice(0, 5)); bad += errs.length; }
  console.log(`проверок: ${Object.keys(T).length}, не прошли: ${bad}`); await b.close();
})();
