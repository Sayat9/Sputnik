/* Проверка в настоящем браузере: меню → создание → карта → ход → смена оружия. Запуск: node tests/smoke.js [папка для снимков] */
const { chromium } = require("playwright"), path = require("path"), assert = require("assert"), out = process.argv[2];
const SIZES = [["phone", 390, 844, 3], ["small", 360, 640, 2], ["desk", 1280, 800, 1], ["land", 844, 390, 2]];
const run = async ([tag, width, height, dpr]) => {
  const b = await chromium.launch(), url = "file://" + (process.env.PAGE || path.join(__dirname, "..", "index.html"));
  try {
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: dpr }), bad = []; p.on("pageerror", e => bad.push(e.message)); p.on("requestfailed", r => bad.push(r.url())); p.on("console", m => m.type() === "error" && bad.push(m.text()));
    const shot = n => out && p.screenshot({ path: `${out}/${tag}-${n}.png` }), click = s => p.click(s), S = f => p.evaluate(f), stop = () => p.waitForFunction(() => !Game.map.walking);
    await p.goto(url); await p.evaluate(() => document.fonts.ready); assert.deepEqual(await p.$$eval(".home .btn", l => l.map(x => x.textContent)), ["Новая игра", "Сетевая игра", "Настройки"]); await shot("1menu");
    await click("text=Настройки"); await click("[data-set=grid]"); assert.equal(await S(() => Game.S.settings.grid), true); await click("[data-set=grid]"); await click("text=Назад");
    await click("text=Сетевая игра"); await click("[data-net=player]"); await shot("2net"); await click("text=Назад");
    await click("text=Новая игра"); await click("[data-act=start]"); assert.ok(await p.textContent("#err"));
    await click("[data-race=dwarf]"); await click("[data-gender=f]"); await click("[data-weapon=greataxe]"); await p.fill("#name", "Хельга"); await p.evaluate(() => { document.querySelector("main").scrollTop = 0; }); await shot("3create");
    for (const r of await p.$$eval("[data-race]", l => l.map(x => x.dataset.race))) for (const g of ["m", "f"]) { await click(`[data-race=${r}]`); await click(`[data-gender=${g}]`); for (let i = 0; i < 3; i++) { await click("[data-look='1']"); assert.ok(await p.$eval(".pic img", async i => { await i.decode(); return i.naturalWidth > 0; })); } }
    await click("[data-race=barbarian]"); await click("[data-gender=m]"); await click("[data-act=start]"); await p.waitForTimeout(300);
    const box = await p.evaluate(() => [document.querySelector(".stage").offsetHeight, document.querySelector(".deck").offsetHeight]); assert.ok(Math.abs(box[0] / (box[0] + box[1]) - .7) < .01, "70/30: " + box);
    await shot("4game"); const fit = await p.evaluate(() => { const a = Game.map.toScreen({ x: 0, y: 0 }), b = Game.map.toScreen({ x: 9, y: 9 }), s = document.querySelector('.stage').getBoundingClientRect(); return a.x > s.left && a.y > s.top && b.x < s.right && b.y < s.bottom; }); assert.ok(fit, "карта не помещается"); await click("[data-act=move]"); assert.equal((await S(() => Game.map.cells())).length, 24); await p.waitForTimeout(150); await shot("5move");
    const far = await S(() => Game.map.toScreen({ x: 9, y: 9 })); await p.mouse.click(far.x, far.y); assert.deepEqual(await S(() => Game.S.pos), { x: 4, y: 5 }, "дальше двух клеток нельзя");
    const to = await S(() => Game.map.toScreen({ x: 6, y: 4 })); await p.mouse.click(to.x, to.y); await p.waitForTimeout(230); await shot("6walk"); await stop(); assert.deepEqual(await S(() => Game.S.pos), { x: 6, y: 4 });
    await click("[data-panel=extra]"); await shot("7extra"); const ids = await p.$$eval("[data-swap]", l => l.map(x => x.dataset.swap)); assert.equal(ids.length, 18); for (const w of ids) await click(`[data-swap=${w}]`); await click("[data-swap=pike]"); assert.equal(await S(() => Game.S.hero.weapon), "pike");
    await click("text=Закрыть"); await click("[data-panel=info]"); await shot("8info"); await click("text=Закрыть"); await click("[data-panel=skills]"); await click("text=Закрыть");
    await click("[data-panel=menu]"); await click("[data-status=host]"); assert.equal(await S(() => Game.S.status), "host"); await shot("9status"); await click("text=Закрыть");
    // угол карты: подсветка не выходит за поле
    for (const c of [{ x: 8, y: 2 }, { x: 9, y: 0 }]) { await click("[data-act=move]"); const q = await p.evaluate(c => Game.map.toScreen(c), c); await p.mouse.click(q.x, q.y); await stop(); } assert.deepEqual(await S(() => Game.S.pos), { x: 9, y: 0 }); await click("[data-act=move]"); assert.equal((await S(() => Game.map.cells())).length, 8); await shot("a-corner");
    const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll(".deck .pbtn, .hud *")].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || e.scrollWidth > e.clientWidth + 2; }).map(e => e.outerHTML.slice(0, 60) + e.scrollWidth + "/" + e.clientWidth).join("\n")); assert.ok(!over, "не помещается: " + over);
    assert.deepEqual(bad, []); console.log("ok", tag);
  } finally { await b.close(); }
};
Promise.allSettled(SIZES.map(run)).then(l => l.forEach((r, i) => { if (r.status === "rejected") { console.error("ОШИБКА", SIZES[i][0], r.reason); process.exitCode = 1; } }));
