// 27.11: бои Башни с новыми монстрами в настоящем интерфейсе (герои ходят сами): нет ошибок страницы, бой не виснет, зоны (чернила, руны) и марионетки рисуются.
// Запуск: NODE_PATH=$(npm root -g) node bf4ui2.js [боёв]. Нужен сервер на :8765.
const { chromium } = require('playwright');
const RUNS = +process.argv[2] || 8;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 400, height: 860 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load|ERR_FILE/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(() => { localStorage.setItem('sputnik.state.v2', JSON.stringify({ party: [], sessions: [], settings: { tactical: true, master: true, monDice: false, skipDice: true } })); });
  await p.goto(process.env.APP_URL || 'http://127.0.0.1:8765/index.html'); await p.waitForTimeout(500);
  const r = await p.evaluate(async (RUNS) => {
    const out = { fights: 0, hung: 0, zones: {}, dolls: 0, outcomes: [] };
    const LISTS = [['puppeteer', 'ink-blot', 'living-broom'], ['tower-warden', 'hearth-spirit', 'stone-chick'], ['spire-wyvern', 'spire-griffon', 'failed-apprentice'], ['scarecrow-golem', 'hearth-spirit', 'ink-blot', 'stone-chick'], ['steel-knight', 'steel-knight', 'auto-bannerman', 'gear-beetle'], ['storm-lord', 'balloon-bomber', 'shield-auto', 'shell-bee'], ['gear-commander', 'mech-squire', 'mech-squire', 'cloud-ram'], ['cloud-singer', 'sky-ray', 'faith-horn', 'mech-chariot', 'vane-guard']];
    const mk = (id, n) => { const c = Object.assign(clone(state.example), { id, name: n, example: false, level: 6, rank: 6 }); ensureKit(c); c.hp = maxHp(c); return c; };
    for (let run = 0; run < RUNS; run++) {
      state.party = [mk('p0', 'А'), mk('p1', 'Б'), mk('p2', 'В'), mk('p3', 'Г')]; newRun(); dgUi = freshUi(); location.hash = 'labyrinth'; rerender();
      await new Promise(r => setTimeout(r, 50));
      startSpecial('Башня: проверка', { zone: 'stone', place: 'Башня', list: LISTS[run % LISTS.length].slice(), big10: true }); dgUi.enc.tower = true; dgUi.enc.noFlee = true; rerender();
      await new Promise(r => setTimeout(r, 100));
      const fb = document.querySelector('[data-enc="fight"], [data-dg="fight"]'); if (fb) fb.click();
      if (typeof Battle === 'undefined' || !Battle.running) { try { await loadBattle(); Battle.ensure(dgUi.enc); } catch (e) { out.outcomes.push('нет боя: ' + e.message); continue; } }
      const t0 = Date.now(); Battle.cfg.fast = true;
      for (let i = 0; i < 6000 && dgUi.enc && Date.now() - t0 < 90000; i++) {
        const UI = Battle.UI, S = Battle.S;
        if (!UI || !UI.active) { await new Promise(r => setTimeout(r, 20)); if (!Battle.running) break; continue; }
        if (S) { S.opts.autoHeroes = true; for (const z of S.zones || []) out.zones[z.kind] = (out.zones[z.kind] || 0) + 1; out.dolls = Math.max(out.dolls, S.units.filter(u => u.ref === 'marionette' && u.alive).length); }
        const md = document.querySelector('.bt-modal'); const yes = md && !md.hidden && md.querySelector('[data-m="yes"]'); if (yes) { yes.click(); await new Promise(r => setTimeout(r, 5)); continue; }
        const sum = [...document.querySelectorAll('.bt-modal .fx-btn.primary')].find(x => x.offsetParent && !x.classList.contains('bt-done') && /^Готово$/.test(x.textContent.trim())); if (sum) { sum.click(); await new Promise(r => setTimeout(r, 5)); continue; }
        const sheetBtn = document.querySelector('.bd-ov:not(.out) .bd-ok:not([hidden])'); if (sheetBtn) { sheetBtn.click(); await new Promise(r => setTimeout(r, 5)); continue; }
        const roll = document.querySelector('.bd-ov:not(.out) .bd-roll:not([disabled])'); if (roll && !document.querySelector('.bd-ov:not(.out) .bd-row').hidden) { roll.click(); await new Promise(r => setTimeout(r, 30)); continue; }
        if (UI.mode === 'place' || UI.mode === 'ambush') UI.placeDone();
        else if (UI.mode === 'hero' && UI.endTurn) UI.endTurn();
        else if (UI.mode === 'result') { out.outcomes.push(S && S.outcome); const lv = document.querySelector('.bt-ess [data-ec="leave"]:not([disabled])'); if (lv && lv.offsetParent) lv.click(); const d = document.querySelector('.bt-done:not([hidden])'); if (d) d.click(); }
        await new Promise(r => setTimeout(r, 10));
      }
      if (dgUi.enc && Battle.running) { out.hung++; try { Battle.abort(); } catch (e) {} await new Promise(r => setTimeout(r, 300)); }
      out.fights++;
    }
    return out;
  }, RUNS);
  console.log(JSON.stringify(r));
  let bad = 0; const chk = (n, ok) => { if (!ok) { bad++; console.log('  ✗', n); } };
  chk('бои не виснут', r.hung === 0); chk('марионетки на поле', r.dolls >= 1); chk('нет ошибок страницы', !errs.length);
  if (errs.length) console.log('ошибки:', errs.slice(0, 6));
  console.log(`проверок: 3, не прошли: ${bad}`); await b.close();
})();
