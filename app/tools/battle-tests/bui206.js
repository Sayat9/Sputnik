// v206: панель хода на невысоких экранах (все 8 кнопок и ≥ 2 варианта в списке), нажатие на карточку героя, «?» в «Данных», цвет маны, фильтры библиотеки в светлой теме.
const L = require('./bui_lib.js'), F = require('./bui_flow.js');
(async () => {
  let n = 0, bad = 0; const ok = (t, c, x) => { n++; if (!c) bad++; console.log(`  ${c ? '✓' : '✗'} ${t}${c ? '' : ' — ' + JSON.stringify(x)}`); };
  const fight = async (W, H, min) => {
    const { b, p } = await L.launch(W, H), T = `${W}×${H}`; p.on('pageerror', e => ok(T + ': ошибка страницы', false, e.message));
    await L.setup(p, { heroes: ['barb2', 'archer', 'fairy'] }); await L.startFightPage(p, { list: ['goblin', 'goblin', 'wolf'] }); await L.sleep(600);
    await p.evaluate(() => [...document.querySelectorAll('button')].find(x => /В бой/.test(x.textContent) && x.offsetParent).click());
    await F.waitHero(p); const got = await p.evaluate(() => !!document.querySelector('.bt-dock'));
    ok(T + ': дошли до хода героя', got); if (!got) { await b.close(); return; }
    const m = () => p.evaluate(() => { const P = document.querySelector('.bt-panel'), r = P.getBoundingClientRect(), vis = e => { const q = e.getBoundingClientRect(); return q.top >= r.top - 1 && q.bottom <= Math.min(r.bottom, innerHeight) + 1; }; return { dock: [...P.querySelectorAll('.bt-dk')].filter(vis).length, all: P.querySelectorAll('.bt-dk').length, opts: [...P.querySelectorAll('.bt-opt')].filter(vis).length, minW: Math.min(...[...P.querySelectorAll('.bt-dk')].map(d => d.offsetWidth)) }; });
    await p.evaluate(() => { const u = Battle.UI.turnUnit; u.name = 'Александр Железнобокий'; u.temp = 12; u.conds = [...(u.conds || []), ...Object.keys(Battle.D.status).slice(0, 5).map(id => ({ id, k: 2 }))]; Battle.UI.renderPanel(); });
    const a = await m(); ok(T + ': все кнопки хода видны без прокрутки (длинное имя, эффекты)', a.dock === 8 && a.all === 8, a);
    await p.evaluate(() => document.querySelector('.bt-dk[data-id="other"]').click()); await L.sleep(250);
    const c = await m(); ok(T + `: в списке видно вариантов ≥ ${min}, кнопки на месте`, c.opts >= min && c.dock === 8 && c.minW >= 32, c);
    ok(T + ': у значков остались названия', await p.evaluate(() => [...document.querySelectorAll('.bt-dk small')].every(s => s.textContent.trim())));
    await b.close();
  };
  const pages = async () => {
    const { b, p } = await L.launch(390, 844); p.on('pageerror', e => ok('ошибка страницы', false, e.message)); await p.emulateMedia({ colorScheme: 'light' });
    await L.setup(p, { heroes: ['barb2', 'archer', 'fairy'] }); await p.evaluate(() => { const j = journal(); j.unlocked = true; j.tiers = [9]; state.townUnlocked = true; state.run = null; location.hash = 'town'; rerender(); openLibrary(); }); await L.sleep(300);
    const chip = await p.evaluate(() => { const lum = c => { const f = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }; return [...document.querySelectorAll('#libov .chip')].map(e => { const cs = getComputedStyle(e), a = cs.backgroundColor.match(/[\d.]+/g).map(Number); return { dark: a.length > 3 && a[3] < .5, l: lum(cs.color), on: e.getAttribute('aria-pressed') === 'true' }; }); });
    ok('библиотека, светлая тема: светлый текст фильтров на тёмном окне', chip.length > 3 && chip.filter(c => !c.on).every(c => c.dark && c.l > .5) && chip.some(c => c.on && c.l < .1), chip.slice(0, 3));
    await p.evaluate(() => { document.getElementById('libov').hidden = true; }); await p.locator('.pc').first().click(); await L.sleep(300);
    ok('нажатие на карточку героя открывает его меню', await p.evaluate(() => !document.getElementById('heroov').hidden && heroUi && heroUi.id === state.party[0].id));
    const h = await p.evaluate(() => { const q = s => getComputedStyle(document.querySelector('#heroov ' + s)); return { hp: q('.lrow b.hp').color, mp: q('.lrow b.mp').color, bar: q('.lbar i.mp').backgroundImage, hlp: document.querySelectorAll('#heroov .hlp').length, q: document.querySelectorAll('#heroov .hq').length }; });
    ok('мана не красная: число и полоса', h.mp !== h.hp && /245/.test(h.bar), h); ok('пояснения скрыты, «?» на месте', h.hlp === 0 && h.q === 8, h);
    const t = await p.evaluate(() => { for (const k of [...document.querySelectorAll('#heroov .hq')].map(b => b.dataset.h)) document.querySelector(`#heroov [data-h="${k}"]`).click(); const o = document.querySelectorAll('#heroov .hlp').length; for (const k of [...document.querySelectorAll('#heroov .hq')].map(b => b.dataset.h)) document.querySelector(`#heroov [data-h="${k}"]`).click(); return [o, document.querySelectorAll('#heroov .hlp').length]; });
    ok('«?» открывает и закрывает каждое пояснение', t[0] === 8 && t[1] === 0, t); await b.close();
  };
  await Promise.all([fight(360, 640, 2), fight(360, 740, 2), fight(390, 844, 3), pages()].map(x => x.catch(e => ok('сбой', false, e.message.split('\n')[0]))));
  console.log(`проверок: ${n}, не прошли: ${bad}`); process.exit(bad ? 1 : 0);
})();
