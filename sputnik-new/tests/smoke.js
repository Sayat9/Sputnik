/* Проверка в настоящем браузере: меню → создание → карта → ход → смена оружия. Запуск: node tests/smoke.js [папка для снимков] */
const { chromium } = require("playwright"), path = require("path"), assert = require("assert"), out = process.argv[2];
const SIZES = [["phone", 390, 844, 3], ["small", 360, 640, 2], ["desk", 1280, 800, 1], ["land", 844, 390, 2]];
const run = async ([tag, width, height, dpr]) => {
  const b = await chromium.launch(), url = "file://" + (process.env.PAGE || path.join(__dirname, "..", "index.html"));
  try {
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }), bad = []; p.on("pageerror", e => bad.push(e.message)); p.on("requestfailed", r => bad.push(r.url())); p.on("console", m => m.type() === "error" && bad.push(m.text()));
    const shot = n => out && p.screenshot({ path: `${out}/${tag}-${n}.png` }), click = s => p.click(s), S = f => p.evaluate(f), stop = () => p.waitForFunction(() => !Game.map.walking);
    await p.addInitScript(() => { const c = window.calls = []; window.LabApp = { ready: () => c.push("ready"), check: () => c.push("check"), install: () => c.push("install") }; });
    await p.goto(url); await p.evaluate(() => document.fonts.ready); assert.deepEqual(await p.$$eval(".home .btn", l => l.map(x => x.textContent)), ["Новая игра", "Сетевая игра", "Настройки", "Проверить обновление"]); await shot("1menu");
    // обновление (мост приложения подменён)
    assert.equal(await S(() => window.calls.join()), "ready"); await click("#upd"); await S(() => appUpdate("latest", "")); assert.match(await p.textContent("#updsay"), /последняя/); await click("#upd"); await S(() => appUpdate("available", "01.01.2027|Новые враги.")); assert.equal(await p.textContent("#upd"), "Установить обновление"); await shot("2upd");
    await click("#upd"); await S(() => appUpdate("progress", "40")); assert.ok(await p.$("#upd:disabled")); await S(() => appUpdate("error", "")); assert.equal(await S(() => window.calls.join()), "ready,check,check,install"); assert.ok(await p.$("#upd:not(:disabled)"));
    await click("text=Настройки"); await click("[data-set=grid]"); assert.equal(await S(() => Game.S.settings.grid), true); await click("[data-set=grid]"); await click("text=Назад");
    await click("text=Сетевая игра"); await click("[data-net=player]"); await shot("2net"); await click("text=Назад");
    await click("text=Новая игра"); await click("[data-act=start]"); assert.ok(await p.textContent("#err"));
    await click("[data-race=dwarf]"); await click("[data-gender=f]"); await click("[data-weapon=greataxe]"); await p.fill("#name", "Хельга"); await p.evaluate(() => { document.querySelector("main").scrollTop = 0; }); await shot("3create");
    for (const r of await p.$$eval("[data-race]", l => l.map(x => x.dataset.race))) for (const g of ["m", "f"]) { await click(`[data-race=${r}]`); await click(`[data-gender=${g}]`); for (let i = 0; i < 3; i++) { await click("[data-look='1']"); assert.ok(await p.$eval(".pic img", async i => { await i.decode(); return i.naturalWidth > 0; })); } }
    await click("[data-race=barbarian]"); await click("[data-gender=m]"); await click("[data-act=start]"); await p.waitForTimeout(300);
    const box = await p.evaluate(() => [document.querySelector(".stage").offsetHeight, document.querySelector(".deck").offsetHeight]); assert.ok(Math.abs(box[0] / (box[0] + box[1]) - .7) < .01, "70/30: " + box);
    await shot("4game"); const fit = await p.evaluate(() => { const a = Game.map.toScreen({ x: 0, y: 0 }), b = Game.map.toScreen({ x: 9, y: 9 }), s = document.querySelector('.stage').getBoundingClientRect(); return a.x > s.left && a.y > s.top && b.x < s.right && b.y < s.bottom; }); assert.ok(fit, "карта не помещается"); await click("[data-act=move]"); assert.equal((await S(() => Game.map.cells())).length, 21, "24 клетки минус три предмета"); assert.equal(await S(() => GameMap.reach({ x: 9, y: 0 }, 2, () => false).size), 8, "угол карты"); await p.waitForTimeout(150); await shot("5move");
    const far = await S(() => Game.map.toScreen({ x: 9, y: 9 })); await p.mouse.click(far.x, far.y); assert.deepEqual(await S(() => Game.S.pos), { x: 4, y: 5 }, "дальше двух клеток нельзя");
    const to = await S(() => Game.map.toScreen({ x: 6, y: 4 })); await p.mouse.click(to.x, to.y); await p.waitForTimeout(230); await shot("6walk"); await stop(); assert.deepEqual(await S(() => Game.S.pos), { x: 6, y: 4 });
    // пройти сквозь предмет нельзя
    await click("[data-act=move]"); assert.ok(!(await S(() => Game.map.cells())).includes("6,5"), "клетка чучела занята"); await click("[data-act=move]");
    const tap = async c => { const q = await p.evaluate(c => Game.map.toScreen(c), c); await p.mouse.click(q.x, q.y); };
    // атака: подсветка → цель → удар → выход
    await click("[data-act=attack]"); await p.waitForTimeout(260); await shot("7attack"); await tap({ x: 0, y: 8 }); assert.equal(await S(() => Game.map.target), null, "далёкая цель не выбирается");
    await tap({ x: 6, y: 5 }); assert.equal(await S(() => Game.map.target.kind), "dummy"); assert.equal(await S(() => Game.map.me.dir), 4, "герой смотрит на цель"); assert.equal(await p.textContent("#tip"), await S(() => Data.dmgText(Game.S.hero.weapon))); await p.waitForTimeout(160); await shot("8target");
    await tap({ x: 6, y: 5 }); await p.waitForFunction(() => document.querySelector(".num")); const n = -(await p.textContent(".num")).replace("−", "-"); assert.ok((await S(() => Data.rolls(Game.S.hero.weapon))).includes(n), "урон " + n); assert.equal(await S(() => Game.S.props[0].taken), n); await shot("9hit");
    await p.waitForFunction(() => !Game.map.striking); assert.ok(await S(() => Game.map.attacking)); await click("[data-act=attack]"); assert.ok(!(await S(() => Game.map.attacking)));
    // рюкзак: каждое оружие берётся и бьёт
    const ids = await S(() => Data.WEAPONS.map(w => w.id)); assert.equal(ids.length, 18);
    for (const w of ids) { await click(".round [data-win=bag]"); await click(`[data-pick=${w}]`); if (w === "staff") await shot("a-bag"); const b = await p.$(`[data-swap=${w}]:not(:disabled)`); if (b) await b.click(); await click(".wbox header button"); assert.equal(await S(() => Game.S.hero.weapon), w); await click("[data-act=attack]"); await tap({ x: 6, y: 5 }); const was = await S(() => Game.S.props[0].taken); await tap({ x: 6, y: 5 }); await p.waitForFunction(w => Game.S.props[0].taken > w, was); await p.waitForFunction(() => !Game.map.striking); await click("[data-act=attack]"); }
    // стрельба издалека
    await click(".round [data-win=bag]"); await click("[data-pick=longbow]"); await click("[data-swap=longbow]"); await click(".wbox header button"); await click("[data-act=attack]"); await tap({ x: 1, y: 1 }); await tap({ x: 1, y: 1 }); await p.waitForFunction(() => Game.S.props.find(q => q.x === 1 && q.y === 1).taken > 0); await p.waitForFunction(() => !Game.map.striking); await click("[data-act=attack]");
    await click("[data-win=status]"); assert.equal(await p.$$eval(".outfit .slot", l => l.length), 10); await shot("b-status"); await click("[data-status=host]"); assert.equal(await S(() => Game.S.status), "host"); await p.evaluate(() => { document.querySelector(".win .scroll").scrollTop = 420; }); await shot("c-stats"); await click(".wbox header button");
    await click(".round [data-win=map]"); await shot("d-map"); assert.ok(await S(() => Game.back() && !Game.S.win));
    await click("[data-panel=info]"); await shot("e-info"); await click("text=Закрыть"); await click("[data-panel=skills]"); await click("text=Закрыть"); await click("[data-panel=extra]"); await click("text=Закрыть");
    const cover = await p.evaluate(() => { const b = document.querySelector(".round").getBoundingClientRect(), c = Game.map.toScreen({ x: 0, y: 9 }), half = (Game.map.toScreen({ x: 1, y: 0 }).x - Game.map.toScreen({ x: 0, y: 0 }).x) / 2; return b.top < c.y + half - 1 && b.right > c.x - half + 1; }); assert.ok(!cover, "круглые кнопки закрывают клетки");
    const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll(".deck .pbtn, .hud *")].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || e.scrollWidth > e.clientWidth + 2; }).map(e => e.outerHTML.slice(0, 60) + e.scrollWidth + "/" + e.clientWidth).join("\n")); assert.ok(!over, "не помещается: " + over);
    assert.deepEqual(bad, []); console.log("ok", tag);
  } finally { await b.close(); }
};
Promise.allSettled(SIZES.map(run)).then(l => l.forEach((r, i) => { if (r.status === "rejected") { console.error("ОШИБКА", SIZES[i][0], r.reason); process.exitCode = 1; } }));
