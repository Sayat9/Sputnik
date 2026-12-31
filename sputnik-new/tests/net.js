/* Сетевая партия: ведущий и два игрока в трёх окнах. node tests/net.js [папка для снимков]
   По умолчанию связь — BroadcastChannel. PEER=порт — настоящий WebRTC через свой сервер рукопожатий на этом порту (npx peer --port 9000 --host 127.0.0.1 --path /). */
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert"), out = process.argv[2], R = path.join(__dirname, ".."), PEER = +process.env.PEER || 0;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(R, decodeURIComponent(q.url.split("?")[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { "Content-Type": MIME[path.extname(f)] || "text/plain" }); r.end(d); }); }).listen(0); await new Promise(r => srv.once("listening", r));
  const b = await chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns"] }), cx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), bad = [];
  const open = async tag => { const p = await cx.newPage(); p.tag = tag; p.on("pageerror", e => bad.push(tag + ": " + e.message)); await p.goto(`http://localhost:${srv.address().port}/index.html`); await p.evaluate(PEER => { localStorage.removeItem("sputnik-new.room.v1"); if (PEER) Net.server = { host: "localhost", port: PEER, path: "/", secure: false, config: { iceServers: [] } }; else Net.transport = "loopback"; }, PEER); return p; };
  const hero = async (p, name, race, weapon) => { await p.click(`[data-race=${race}]`); await p.click(`[data-weapon=${weapon}]`); await p.fill("#name", name); await p.click("[data-act=start]"); };
  const shot = (p, n) => out && p.screenshot({ path: `${out}/net-${n}.png` }), tap = async (p, c) => { const q = await p.evaluate(c => Game.map.toScreen(c), c); await p.mouse.click(q.x, q.y); };
  const same = async (what, ps) => { const st = p => p.evaluate(() => JSON.stringify([World.list().map(h => [h.id, h.hero, h.x, h.y, h.hp, h.mp, h.off]).sort(), World.props.map(q => [q.id, q.taken])])); for (let i = 0; i < 40; i++) { const l = await Promise.all(ps.map(st)); if (l.every(s => s === l[0])) return; await ps[0].waitForTimeout(100); } assert.fail("миры разошлись: " + what); };
  const near = (p, n) => p.evaluate(n => Game.map.cells().map(k => k.split(",").map(Number)).find(([x, y]) => Math.max(Math.abs(x - Game.S.pos.x), Math.abs(y - Game.S.pos.y)) === n), n), still = p => p.waitForFunction(() => !Game.map.walking && !Game.map.waiting);
  try {
    const h = await open("ведущий"); await h.click("text=Сетевая игра"); await h.click("[data-net=host]"); await h.click("[data-act=net-start]"); await hero(h, "Бьорн", "barbarian", "greataxe");
    await h.waitForSelector("#code"); const code = await h.textContent("#code"); assert.match(code, /^[A-Z2-9]{5}$/); await shot(h, "1room"); await h.click(".wbox header button");
    const enter = async (p, name, race, w) => { await p.click("text=Сетевая игра"); await p.click("[data-net=player]"); await p.fill("#roomcode", code.toLowerCase()); await shot(p, "2enter"); await p.click("[data-act=net-start]"); await hero(p, name, race, w); await p.waitForFunction(() => Game.S.screen === "game", null, { timeout: 15000 }); };
    const a = await open("игрок А"); await enter(a, "Астрид", "fairy", "longbow"); const c = await open("игрок Б"); await enter(c, "Дурин", "dwarf", "sword"); await same("вход", [h, a, c]);
    assert.equal(await h.evaluate(() => World.list().length), 3); assert.equal(await h.$$eval(".plate", l => l.length), 3);
    // ход и рывок игрока видны всем
    await a.click("[data-act=move]"); let [x, y] = await near(a, 2); await tap(a, { x, y }); await still(a); assert.deepEqual(await a.evaluate(() => Game.S.pos), { x, y }); await same("ход", [h, a, c]);
    await c.click("[data-panel=skills]"); await c.click("[data-act=dash]"); [x, y] = await near(c, 3); await tap(c, { x, y }); await h.waitForTimeout(150); await shot(h, "3dash"); await still(c); assert.equal(await h.evaluate(() => World.list().find(q => q.hero.name === "Дурин").mp), 4); await same("рывок", [h, a, c]);
    // удар: число одно у всех; смена оружия
    await a.click("[data-act=attack]"); await tap(a, { x: 6, y: 5 }); await a.waitForSelector("#tip:not([hidden])"); await h.waitForFunction(() => World.list().find(q => q.hero.name === "Астрид").stance); await tap(a, { x: 6, y: 5 });
    const n = await Promise.all([h, a, c].map(p => p.waitForSelector(".num").then(e => e.textContent()))); assert.ok(n[0] === n[1] && n[1] === n[2], "урон " + n); await same("удар", [h, a, c]); await a.waitForFunction(() => !Game.map.striking && !Game.map.waiting); await a.click("[data-act=attack]"); await h.waitForFunction(() => !World.list().find(q => q.hero.name === "Астрид").stance);
    await a.click(".round [data-win=bag]"); await a.click("[data-pick=spear]"); await a.click("[data-swap=spear]"); await a.waitForSelector("[data-swap=spear]:disabled"); await a.click(".wbox header button"); await same("оружие", [h, a, c]);
    // ведущий не верит чужим выдумкам
    for (const cmd of [{ k: "walk", to: { x: 9, y: 0 } }, { k: "blow", prop: 9 }, { k: "gear", weapon: "лазер" }, { k: "constructor" }, null]) assert.ok(await c.evaluate(cmd => Net.callHost("cmd", cmd, 3000).then(() => false, () => true), cmd), JSON.stringify(cmd));
    // двое в одну клетку: пройдёт один
    await h.evaluate(() => { const [p, q] = World.list(); World.probe = [p.id, q.id]; }); await same("после отказов", [h, a, c]);
    await Promise.all([a, c].map(p => p.click("#chip"))); await shot(a, "4room"); await Promise.all([a, c].map(p => p.click(".wbox header button")));
    // обрыв и возвращение на то же место с той же маной
    const was = await c.evaluate(() => [World.id, Game.S.pos, World.me.mp]); await c.evaluate(() => Net.link().conn.close()); await c.evaluate(() => Net.link() && Net.link().close()); await h.waitForFunction(() => World.list().some(q => q.off)); await shot(h, "5off"); await c.waitForFunction(() => Net.status === "online", null, { timeout: 20000 }); await same("возврат", [h, a, c]); assert.deepEqual(await c.evaluate(() => [World.id, Game.S.pos, World.me.mp]), was);
    // убрать игрока, уйти самому, закрыть комнату
    await h.click("#chip"); const kick = `[data-kick="${was[0]}"]`; await h.click(kick); assert.match(await h.textContent(kick), /Точно/); await h.click(kick); await c.waitForSelector("text=Ведущий убрал тебя из комнаты."); await same("убран", [h, a]);
    await a.click("#chip"); await a.click("[data-act=quit]"); assert.equal(await a.evaluate(() => Game.S.screen), "menu"); await h.waitForFunction(() => World.list().length === 1);
    const d = await open("игрок В"); await enter(d, "Руна", "human", "staff"); await h.click("[data-act=close]"); await d.waitForSelector("text=Ведущий закрыл комнату."); assert.equal(await h.evaluate(() => Game.S.status + Game.S.screen), "sologame"); assert.ok(!(await h.$("#chip")));
    // неверный код: понятное сообщение и выход
    if (PEER) { await d.fill("#roomcode", "ZZZZZ"); await d.click("[data-act=net-start]"); await d.click("[data-act=start]"); await d.waitForFunction(() => /не отвечает/.test(document.querySelector("#joinsay").textContent), null, { timeout: 15000 }); await d.click("text=Назад"); assert.equal(await d.evaluate(() => Net.role + Net.status), "nulloff"); }
    assert.deepEqual(bad, []); console.log("ok сеть", PEER ? "WebRTC" : "");
  } finally { await b.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
