/* Мир партии: герои, предметы, ходы и правила действий. Одинаков для одиночной игры, ведущего и игрока.
   Правила считает только тот, у кого master = true (одиночная игра или ведущий): act(кто, приказ) проверяет приказ, меняет мир и возвращает список событий.
   Игрок получает те же события по сети и повторяет их через take(событие). Картинка (карта) играет событие и сама ничего не решает.
   Ход: шаги (по скорости), одно доп. действие (рывок, смена оружия, подбор) и одно основное (атака, бросок, защита, отдых). Основное завершает ход.
   Каждый герой — в своём месте (at: hall — зал с ходами и боем, land — большой мир 1000×1000 с городом посередине, без ходов; на тренировочной площадке города можно бить манекены, стрелы и копьё там не тратятся). Игра начинается в городе. Предметы, лежащее и очередь есть только в зале.
   Приказы: go {to} (перейти в другое место), walk {to, dash, run} (run — бегом: в большом мире, ничего не стоит), blow {prop | hero, toss}, guard, rest, gear {weapon}, pick {item}, end, stance {on, dir}, rise. */
(function () {
  const W = window.World = { id: "", master: true, heroes: {}, props: [], items: [], turn: { id: "", round: 1 }, rand: Math.random, get me() { return W.heroes[W.id] || null; }, list: () => Object.values(W.heroes), get mine() { return !!W.me && W.goes(W.me) && !W.me.down; } };
  W.goes = h => h.at === "hall" && h.id === W.turn.id; W.here = () => W.list().filter(h => W.me && h.at === W.me.at);                 // чей ход; кто рядом со мной
  const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), fail = t => { throw new Error(t); }, { r1 } = Data; let done = new Set(), seq = 1;
  const GOODS = W.GOODS = { arrow: n => (n === 1 ? "стрела" : `стрелы ×${n}`), spear: () => "копьё" };
  const stone = (x, y, at = "hall") => (at === "land" ? Land.solid(x, y) : W.props.some(p => p.x === x && p.y === y));
  W.busy = (x, y, but, at = W.me ? W.me.at : "hall") => stone(x, y, at) || W.list().some(h => h.id !== but && h.at === at && !h.down && h.x === x && h.y === y);
  /* ===== загруженный мир =====
     Загружены только куски мира (Land.PART) вокруг героев, которые сейчас в нём: у ведущего — вокруг всех, кто на связи, у игрока — вокруг него самого. live — эти куски, «столбец,ряд».
     Остального будто нет: не рисуется, карту туда не утащить; враги появляются, ходят и считаются только в загруженных кусках (awake). */
  W.live = new Set(); W.awake = p => W.live.has(Math.floor(p.x / Land.PART) + "," + Math.floor(p.y / Land.PART));
  W.refresh = () => { const l = W.live = new Set(); for (const h of W.list()) if (h.at === "land" && (W.master ? !h.off : h.id === W.id)) { const [a, b, c, d] = Land.around(h); for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) l.add(i + "," + j); } };
  /* ===== бой =====
     В зале бой всегда. В большом мире — если в NEAR клетках есть враг, и на тренировочной площадке. Манекены врагами не считаются. foes — враги мира {id, x, y, …}, пока их нет.
     calm — герой в городе и не в бою: оружие убрано. */
  W.foes = []; W.NEAR = 10; W.fight = h => h.at === "hall" || Town.yard(h) || W.foes.some(f => far(f, h) <= W.NEAR && W.awake(f)); W.calm = h => h.at === "land" && Town.inside(h) && !W.fight(h);
  // Куда герой может дойти сейчас: клетка → путь. В большом мире — на Town.STEPS клеток; других обходить не надо, но встать на занятую клетку нельзя, и углы домов не срезаются.
  W.routes = (h, dash, steps = Town.STEPS) => {
    if (h.at === "land") { const m = GameMap.reach(h, steps, Land.solid, Land.N, true); for (const o of W.list()) if (o.at === "land" && o.id !== h.id) m.delete(o.x + "," + o.y); return m; }
    return GameMap.reach(h, (dash ? Data.dash(h.hero) : Data.speed(h.hero)) - h.moved, (x, y) => W.busy(x, y, h.id, "hall"));
  };
  // Герой из чужих рук: берём только известные поля и только допустимые значения.
  W.clean = h => {
    h = h || {}; const race = Data.race(h.race) ? h.race : "human", gender = h.gender === "f" ? "f" : "m", l = Data.looks(race, gender);
    return { race, gender, look: l.includes(h.look) ? h.look : 1, weapon: Data.weapon(h.weapon) ? h.weapon : "sword", name: String(h.name || "").replace(/\s+/g, " ").trim().slice(0, Data.NAME_MAX) || "Игрок" };
  };
  // Свободная клетка места at, ближайшая к c (по умолчанию — к началу).
  const spot = (at = "hall", c = Places[at].start) => { const n = Places[at].n, l = []; for (let r = 0, end = n; r < end; r++) for (let y = Math.max(0, c.y - r); y <= Math.min(n - 1, c.y + r); y++) for (let x = Math.max(0, c.x - r); x <= Math.min(n - 1, c.x + r); x++) if (far({ x, y }, c) === r && !W.busy(x, y, "", at)) { l.push({ x, y }); end = Math.min(end, Math.ceil(r * 1.5) + 1); } return l.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; };                 // кольцами от c: мир большой

  W.begin = (id, hero) => { W.id = id; W.master = true; W.heroes = {}; W.props = Props.make(); W.items = []; done = new Set(); W.turn = { id: "", round: 1 }; W.add(id, hero); };
  // Вернувшийся игрок получает своего героя как есть; новый герой с тем же id заменяет только облик и имя.
  W.add = (id, hero) => {
    const h = W.heroes[id], c = W.clean(hero), s = Data.side(c); if (h) { h.off = false; W.refresh(); if (["race", "gender", "look", "name"].some(k => h.hero[k] !== c[k])) h.hero = { ...c, weapon: h.hero.weapon }; return h; }
    const n = (W.heroes[id] = { id, hero: c, at: "land", ...spot("land"), dir: 4, seen: {}, hp: s.hp, mp: s.mp, moved: 0, main: false, bonus: false, guard: false, stance: false, off: false, down: false, stuck: 0, arrows: Data.ARROWS, bag: Data.WEAPONS.map(w => w.id), tie: W.rand() }); Land.reveal(n, n.x, n.y); W.refresh(); return n;                 // seen — открытая часть карты
  };
  // Мир для игрока id: открытая карта — только его собственная, чужие ему не нужны. Без id — всё целиком, для сохранения.
  W.card = h => ({ ...h, seen: {} }); W.snapshot = id => ({ heroes: id ? Object.fromEntries(W.list().map(h => [h.id, h.id === id ? h : W.card(h)])) : W.heroes, props: W.props.map(({ id, kind, x, y, hp }) => ({ id, kind, x, y, hp })), items: W.items, turn: W.turn });
  W.load = (id, s) => { W.id = id; W.master = false; W.heroes = {}; for (const h of Object.values(s.heroes)) W.heroes[h.id] = { ...h, hero: W.clean(h.hero) }; W.props = s.props.filter(p => Props.KIND[p.kind]).map(p => ({ ...p, name: Props.KIND[p.kind].name })); W.items = s.items; W.turn = s.turn; W.refresh(); };

  // Сохранение: весь мир одним объектом и обратно. Город мог измениться с новой версией — кто оказался в стене, встаёт рядом. Остальные герои ждут своих игроков.
  W.pack = () => ({ ...W.snapshot(), done: [...done], seq });
  W.unpack = (id, s) => {
    W.load(id, JSON.parse(JSON.stringify(s))); W.master = true; done = new Set(s.done); seq = s.seq;
    for (const h of W.list()) { if (h.at === "town") { h.at = "land"; h.x += Land.O; h.y += Land.O; } if (!Object.hasOwn(Places, h.at)) h.at = "hall"; h.seen = h.seen || {};                 // town — сохранения версии 10: город был отдельным местом
      h.off = h.id !== id; h.stance = false; h.bag = h.bag.filter(k => Data.weapon(k)); if (!h.down && W.busy(h.x, h.y, h.id, h.at)) Object.assign(h, spot(h.at, { x: h.x, y: h.y })); if (h.at === "land") Land.reveal(h, h.x, h.y); } W.refresh(); W.settle();
  };

  /* ===== линия атаки =====
     Прямая между центрами клеток. Если она идёт через занятую клетку насквозь (отрезок внутри клетки длиннее CORE), путь закрыт: full — ближайшая преграда.
     Если цепляет только угол — part: выстрел с шансом Data.GRAZE попадёт в эту преграду. Преграды — предметы и стоящие герои. */
  const CORE = .6;
  const things = W.things = at => (at === "land" ? Town.dummies : W.props);
  W.sight = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), l = [];
    for (const o of a.at === "land" ? Town.dummies : [...W.props, ...W.list().filter(h => h.at === "hall" && !h.down)]) {
      if ((o.x === a.x && o.y === a.y) || (o.x === b.x && o.y === b.y)) continue; let t0 = 0, t1 = 1;
      for (const [s, d, c] of [[a.x, dx, o.x], [a.y, dy, o.y]]) { if (!d) { if (Math.abs(s - c) >= .5) t1 = -1; continue; } const p = (c - .5 - s) / d, q = (c + .5 - s) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      const chord = (t1 - t0) * len; if (chord > .01) l.push({ o, t: t0, chord });
    }
    l.sort((p, q) => p.t - q.t); const full = l.find(q => q.chord > CORE); return { full: full ? full.o : null, part: l.filter(q => q.chord <= CORE && (!full || q.t < full.t)).map(q => q.o) };
  };

  /* ===== очередь: сначала быстрые, при равной скорости — ловкие, при равной ловкости — по жребию ===== */
  W.order = () => W.list().filter(h => h.at === "hall" && !h.down && !h.off).sort((a, b) => Data.speed(b.hero) - Data.speed(a.hero) || Data.core(b.hero).dex - Data.core(a.hero).dex || b.tie - a.tie);
  // Передать ход следующему. Возвращает события.
  W.pass = () => {
    if (W.turn.id) done.add(W.turn.id); const all = W.order(); let l = all.filter(h => !done.has(h.id)), round = W.turn.round; if (!l.length) { done.clear(); l = all; round++; }
    const h = l[0], e = { k: "turn", id: h ? h.id : "", round }; if (h) { const s = Data.side(h.hero); e.hp = r1(Math.min(s.hp, h.hp + s.regen)); e.mp = r1(Math.min(s.mp, h.mp + s.mregen)); } W.take(e); return [e];
  };
  // Ход у того, кого уже нет (ушёл, пал, нет связи), переходит дальше.
  W.settle = () => { const h = W.heroes[W.turn.id]; return h && h.at === "hall" && !h.down && !h.off ? [] : W.order().length ? W.pass() : []; };

  const copy = () => W.items.map(i => ({ ...i })), put = (list, kind, n, c) => { const i = list.find(q => q.kind === kind && q.x === c.x && q.y === c.y); if (i) i.n += n; else list.push({ id: "i" + seq++, kind, n, x: c.x, y: c.y }); };
  // Клетка перед целью со стороны стрелка; если там предмет — ближайшая к стрелку свободная рядом с целью.
  const front = (t, from) => { const l = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = { x: t.x + i, y: t.y + j }; if ((i || j) && GameMap.inside(c.x, c.y) && !stone(c.x, c.y)) l.push(c); } const d = c => Math.hypot(c.x - from.x, c.y - from.y); return l.sort((a, b) => d(a) - d(b))[0] || { x: from.x, y: from.y }; };
  // Промах: пролетает на клетку дальше, если там не стена и не предмет.
  const beyond = (t, from) => { const c = { x: t.x + Math.sign(t.x - from.x), y: t.y + Math.sign(t.y - from.y) }; return GameMap.inside(c.x, c.y) && !stone(c.x, c.y) ? c : { x: t.x, y: t.y }; };
  const needBonus = h => { if (h.bonus) fail("Доп. действие в этом ходу уже потрачено."); };

  const RULE = {
    walk(h, { to, dash, run }) {
      const wide = h.at === "land"; if (dash) { if (wide) fail("Рывок нужен только в бою по ходам."); needBonus(h); if (h.mp < Data.DASH.mp) fail("Не хватает маны."); }
      const key = to && to.x + "," + to.y, path = to && ((wide && far(h, to) === 1 && W.routes(h, false, 1).get(key)) || W.routes(h, dash).get(key)); if (!path) fail("Туда не пройти."); if (wide) return { from: { x: h.x, y: h.y }, path, dash: false, run: !!run, me: { x: to.x, y: to.y, stance: false } };
      return { from: { x: h.x, y: h.y }, path, dash: !!dash, me: { x: to.x, y: to.y, moved: dash ? 99 : h.moved + path.length, mp: r1(h.mp - (dash ? Data.DASH.mp : 0)), bonus: h.bonus || !!dash, stance: false } };
    },
    // Вход в город — с особой плитки зала в свой ход; обратно — в любой момент. Ушедший из зала ход теряет.
    go(h, { to }) {
      if (to === h.at || !Object.hasOwn(Places, to)) fail("Туда не попасть."); const g = Places.hall.gate; if (h.at === "hall" && (h.x !== g.x || h.y !== g.y)) fail("Сначала встань на плитку входа.");
      return { from: h.at, me: { at: to, ...spot(to, to === "hall" ? g : undefined), dir: 0, moved: 0, main: false, bonus: false, guard: false, stance: false } };
    },
    blow(h, { prop, hero, toss }) {
      const H = h.hero, W0 = H.weapon, bow = Data.isBow(W0), aimed = hero != null && Object.hasOwn(W.heroes, hero) ? W.heroes[hero] : null, yard = h.at === "land"; let foe = aimed, t = foe || things(h.at).find(q => q.id === prop); toss = !!toss;
      if (!t || t === h || t.down || (foe && foe.at !== "hall")) fail("Цели больше нет."); if (toss && W0 !== "spear") fail("Нужно копьё в руках."); if (bow && !yard && h.arrows < 1) fail("Стрелы кончились."); if (far(h, t) > Data.reach(H, toss)) fail("Не достать."); const way = W.sight(h, t); if (way.full) fail("Путь закрыт преградой.");
      const graze = Data.shot(H, toss) && way.part.find(() => W.rand() < Data.GRAZE); if (graze) { t = graze; foe = graze.hero ? graze : null; }                 // задел преграду: удар достаётся ей
      const my = Data.side(H), foeS = foe && Data.side(foe.hero), miss = !!foe && W.rand() * 100 < foeS.dodge, crit = !miss && W.rand() * 100 < my.crit, l = Data.dmg(H), raw = l[Math.floor(W.rand() * l.length)] * (crit ? 1 + my.critd / 100 : 1);
      const dmg = miss ? 0 : r1(Math.max(1, raw - (foe ? foeS.armor * (foe.guard ? 1 + Data.GUARD : 1) : 0))), hp = r1(Math.max(0, t.hp - dmg)), e = { t: foe ? { hero: foe.id } : { prop: t.id }, x: t.x, y: t.y, kind: t.kind, stuck0: t.stuck || 0, name: foe ? foe.hero.name : t.name, was: t.hp, hp, dmg, miss, crit, toss, graze: !!graze, weapon: W0, me: { dir: Figure.aimOf(t.x - h.x, t.y - h.y), main: true, stance: false } };
      if (yard) { e.hp = t.hp; delete e.me.main; return e; }                                   // манекен цел, стрелы и копьё остаются у героя
      const items = copy(); let stuck = foe ? foe.stuck : 0;
      const land = kind => put(items, kind, 1, miss ? beyond(t, h) : !foe && !hp ? t : front(t, h));
      if (bow) { e.me.arrows = h.arrows - 1; if (miss || W.rand() >= Data.BREAK) { if (foe && !miss) stuck++; else land("arrow"); } else e.broke = true; }                 // целая стрела застревает в герое, а от предмета падает на землю
      if (toss) { land("spear"); const bag = h.bag.slice(); bag.splice(bag.indexOf("spear"), 1); e.me.bag = bag; e.me.weapon = bag.includes("spear") ? "spear" : "gloves"; }
      if (foe && !hp && stuck) { put(items, "arrow", stuck, t); stuck = 0; }                                                                                               // герой пал: стрелы выпадают
      e.stuck = stuck; e.items = items; return e;
    },
    guard: () => ({ me: { main: true, guard: true, stance: true } }),
    rest(h) { const s = Data.side(h.hero); return { me: { hp: s.hp, mp: s.mp, main: true, stance: false } }; },
    gear(h, { weapon }) { if (!h.bag.includes(weapon)) fail("Этого оружия нет в рюкзаке."); if (weapon === h.hero.weapon) fail("Уже в руках."); needBonus(h); return { me: { weapon, bonus: h.at === "hall" } }; },
    pick(h, { item }) {
      const i = W.items.find(q => q.id === item); if (!i || far(h, i) > 1) fail("Предмет слишком далеко."); needBonus(h); const me = { bonus: true };
      if (i.kind === "arrow") me.arrows = h.arrows + i.n; else { me.bag = [...h.bag, ...Array(i.n).fill(i.kind)]; if (h.hero.weapon === "gloves") me.weapon = i.kind; } return { name: GOODS[i.kind](i.n), me, items: copy().filter(q => q.id !== item) };
    },
    stance(h, { on, dir }) { return { me: { stance: !!on, dir: Number.isFinite(dir) ? ((dir % 8) + 8) % 8 : h.dir } }; },
    end: () => ({ me: { stance: false } }),
    rise(h) { const s = Data.side(h.hero); return { me: { ...spot(), hp: s.hp, mp: s.mp, down: false, dir: 4 } }; },
  };
  W.act = (id, c) => {
    const h = W.heroes[id]; if (!h) fail("Героя нет на карте."); if (!c || !Object.hasOwn(RULE, c.k)) fail("Неизвестное действие.");
    if (c.k === "rise") { if (!h.down) fail("Герой и так на ногах."); } else if (h.down) fail("Герой пал."); else if (h.at !== "hall") { if (c.k === "gear" ? W.calm(h) : !(["walk", "go"].includes(c.k) || (["blow", "stance"].includes(c.k) && W.fight(h)))) fail(W.calm(h) ? "В городе можно только ходить." : "Вне боя можно только ходить."); } else if (W.turn.id !== id) fail("Сейчас не твой ход.");
    const e = { k: c.k, id, ...RULE[c.k](h, c) }; W.take(e); if (c.k === "rise") { done.add(id); return [e, ...W.settle()]; } if (c.k === "go") return [e, ...W.settle()]; if (h.at !== "hall") return [e]; return h.main || c.k === "end" ? [e, ...W.pass()] : [e];
  };
  // Событие уже решено ведущим: просто записываем итог. me — что изменилось у того, кто действовал.
  W.take = e => {
    if (e.k === "join") { const o = W.heroes[e.h.id]; W.heroes[e.h.id] = { ...e.h, hero: W.clean(e.h.hero), seen: o ? o.seen : e.h.seen }; W.refresh(); return; } if (e.k === "leave") { delete W.heroes[e.id]; W.refresh(); return; }
    if (e.k === "turn") W.turn = { id: e.id, round: e.round }; const h = W.heroes[e.id]; if (!h) return;
    if (e.k === "off") { h.off = e.off; W.refresh(); } if (e.k === "turn") Object.assign(h, { hp: e.hp, mp: e.mp, moved: 0, main: false, bonus: false, guard: false, stance: false });
    if (e.me) { const { weapon, ...o } = e.me; Object.assign(h, o); if (weapon) h.hero.weapon = weapon; if (o.x != null) { W.refresh(); if (h.at === "land" && (W.master || e.id === W.id)) for (const p of e.path || [h]) Land.reveal(h, p.x, p.y); } } if (e.items) W.items = e.items;
    if (e.k === "blow") { if (e.t.hero != null) { const f = W.heroes[e.t.hero]; if (f) { f.hp = e.hp; f.stuck = e.stuck; if (!e.hp) { f.down = true; f.guard = f.stance = false; } } } else { const p = W.props.find(q => q.id === e.t.prop); if (p) { p.hp = e.hp; if (!e.hp) W.props = W.props.filter(q => q !== p); } } }
  };
})();
