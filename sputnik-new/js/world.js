/* Мир партии: герои, предметы, ходы и правила действий. Одинаков для одиночной игры, ведущего и игрока.
   Правила считает только тот, у кого master = true (одиночная игра или ведущий): act(кто, приказ) проверяет приказ, меняет мир и возвращает список событий.
   Игрок получает те же события по сети и повторяет их через take(событие). Картинка (карта) играет событие и сама ничего не решает.
   Ход: шаги (по скорости), одно доп. действие (рывок, смена оружия, подбор) и одно основное (атака, бросок, защита, отдых). Основное завершает ход.
   Каждый герой — в своём месте (at): hall — тестовая комната, где ходят по очереди всегда; land — большой мир 1000×1000 с городом посередине. В мире герой ходит свободно, пока в NEAR клетках нет монстров; с ними начинается бой (brawls), и по очереди ходят только его участники.
   На тренировочной площадке города бьют манекены: стрелы и копьё там не тратятся. Игра начинается в городе.
   Монстры: кто они — foes.js; где появляются, как ходят и дерутся — brawl.js.
   Приказы: go {to} (перейти в другое место), walk {to, dash, run} (run — бегом: в большом мире, ничего не стоит), blow {prop | hero | foe, toss}, guard, rest, gear {weapon}, pick {item}, end, stance {on, dir}, rise. */
(function () {
  // heroes и foes (монстры загруженных мест) — по id; brawls — бои большого мира: id боя → {id: чей ход, round}; turn — то же для зала; dens — что стало с логовами (знает только ведущий).
  const W = window.World = { id: "", master: true, heroes: {}, foes: {}, brawls: {}, dens: {}, props: [], items: [], turn: { id: "", round: 1 }, rand: Math.random, clock: () => Date.now(), get me() { return W.heroes[W.id] || null; }, list: () => Object.values(W.heroes), get mine() { return !!W.me && W.goes(W.me) && !W.me.down; } };
  W.unit = id => W.heroes[id] || W.foes[id]; W.table = u => (u.at === "hall" ? W.turn : W.brawls[u.brawl] || null); W.goes = u => { const t = W.table(u); return !!t && t.id === u.id; };                 // герой или монстр по id; где он стоит в очереди (null — ходит свободно); его ли ход
  W.crew = at => [...W.list().filter(h => h.at === at), ...(at === "land" ? Object.values(W.foes) : [])]; W.here = () => (W.me ? W.crew(W.me.at) : []);                 // все, кто в этом месте; кто рядом со мной
  const far = W.far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), fail = t => { throw new Error(t); }, { r1 } = Data; let done = {}, seq = 1; W.next = () => seq++;                 // done: бой ("" — зал) → кто уже ходил в этом круге
  const GOODS = W.GOODS = { arrow: n => (n === 1 ? "стрела" : `стрелы ×${n}`), spear: n => "копьё" + (n > 1 ? " ×" + n : "") }; for (const g of Object.values(Foes.GOODS)) GOODS[g.id] = n => g.name.toLowerCase() + (n > 1 ? " ×" + n : "");
  const stone = (x, y, at = "hall") => (at === "land" ? Land.solid(x, y) : W.props.some(p => p.x === x && p.y === y)), within = (x, y, at) => (at === "land" ? Land.inside(x, y) : GameMap.inside(x, y));
  W.busy = (x, y, but, at = W.me ? W.me.at : "hall") => stone(x, y, at) || W.crew(at).some(u => u.id !== but && !u.down && u.x === x && u.y === y);
  W.taken = (but, at) => new Set(W.crew(at).filter(u => u.id !== but && !u.down).map(u => u.x + "," + u.y)); W.lying = at => W.items.filter(i => i.at === at);                 // клетки, где кто-то стоит; что лежит на земле в этом месте
  /* ===== загруженный мир =====
     Загружены только куски мира (Land.PART) вокруг героев, которые сейчас в нём: у ведущего — вокруг всех, кто на связи, у игрока — вокруг него самого. live — эти куски, «столбец,ряд».
     Остального будто нет: не рисуется, карту туда не утащить; враги появляются, ходят и считаются только в загруженных кусках (awake). */
  W.WAIT = 15000; W.there = h => !h.off || W.clock() - (h.since || 0) < W.WAIT;                 // сколько ждать пропавшего игрока; на связи ли он (или пропал только что)
  W.live = new Set(); W.awake = p => W.live.has(Math.floor(p.x / Land.PART) + "," + Math.floor(p.y / Land.PART));
  W.refresh = () => { const l = W.live = new Set(); for (const h of W.list()) if (h.at === "land" && (W.master ? W.there(h) : h.id === W.id)) { const [a, b, c, d] = Land.around(h); for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) l.add(i + "," + j); } };
  /* ===== бой =====
     В зале бой всегда, на тренировочной площадке — с манекенами, в остальном мире — пока герой участвует в бою (brawl). risky — в этой клетке герой попадёт в бой: в NEAR клетках монстр. В город монстры не заходят.
     calm — герой в городе и не в бою: оружие убрано. */
  W.NEAR = 10; W.fight = h => h.at === "hall" || !!h.brawl || Town.yard(h); W.calm = h => h.at === "land" && Town.inside(h) && !W.fight(h);
  W.risky = p => !Town.inside(p) && Object.values(W.foes).some(f => far(f, p) <= W.NEAR && W.awake(f));
  /* Куда герой может дойти сейчас: клетка → путь. Ход в бою — на остаток шагов, обходя всех. Свободно в большом мире — на steps клеток: других обходить не надо, но встать на занятую клетку нельзя.
     Углы домов, деревьев и камней в большом мире не срезаются. */
  W.routes = (h, dash, steps = Town.STEPS) => {
    const land = h.at === "land", taken = W.taken(h.id, h.at); if (!W.table(h)) { const m = GameMap.reach(h, steps, Land.solid, Land.N, true); for (const k of taken) m.delete(k); return m; }
    return GameMap.reach(h, (dash ? Data.dash(h.hero) : Data.speed(h.hero)) - h.moved, (x, y) => stone(x, y, h.at) || taken.has(x + "," + y), land ? Land.N : undefined, land && Land.solid);
  };
  // Герой из чужих рук: берём только известные поля и только допустимые значения.
  W.clean = h => {
    h = h || {}; const race = Data.race(h.race) ? h.race : "human", gender = h.gender === "f" ? "f" : "m", l = Data.looks(race, gender);
    return { race, gender, look: l.includes(h.look) ? h.look : 1, weapon: Data.weapon(h.weapon) ? h.weapon : "sword", name: String(h.name || "").replace(/\s+/g, " ").trim().slice(0, Data.NAME_MAX) || "Игрок" };
  };
  // Свободная клетка места at, ближайшая к c (по умолчанию — к началу).
  const spot = (at = "hall", c = Places[at].start) => { const n = Places[at].n, l = []; for (let r = 0, end = n; r < end; r++) for (let y = Math.max(0, c.y - r); y <= Math.min(n - 1, c.y + r); y++) for (let x = Math.max(0, c.x - r); x <= Math.min(n - 1, c.x + r); x++) if (far({ x, y }, c) === r && !W.busy(x, y, "", at)) { l.push({ x, y }); end = Math.min(end, Math.ceil(r * 1.5) + 1); } return l.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; };                 // кольцами от c: мир большой

  const LOAD = () => ({ gold: 0, xp: 0, goods: {}, lore: {}, ill: 0, brawl: "" });                 // золото, опыт, трофеи {вид: сколько}, бестиарий (см. learn), сколько ходов ещё действует яд, в каком он бою
  W.begin = (id, hero) => { W.id = id; W.master = true; W.heroes = {}; W.foes = {}; W.brawls = {}; W.dens = {}; W.props = Props.make(); W.items = []; done = {}; W.turn = { id: "", round: 1 }; W.add(id, hero); W.settle(); };
  // Вернувшийся игрок получает своего героя как есть; новый герой с тем же id заменяет только облик и имя.
  W.add = (id, hero) => {
    const h = W.heroes[id], c = W.clean(hero), s = Data.side(c); if (h) { h.off = false; W.refresh(); if (["race", "gender", "look", "name"].some(k => h.hero[k] !== c[k])) h.hero = { ...c, weapon: h.hero.weapon }; return h; }
    const n = (W.heroes[id] = { id, hero: c, at: "land", ...spot("land"), dir: 4, seen: {}, hp: s.hp, mp: s.mp, moved: 0, main: false, bonus: false, guard: false, stance: false, off: false, down: false, stuck: 0, arrows: Data.ARROWS, bag: Data.WEAPONS.map(w => w.id), tie: W.rand(), ...LOAD() }); Land.reveal(n, n.x, n.y); W.refresh(); return n;                 // seen — открытая часть карты
  };
  // Мир для игрока id: открытая карта — только его собственная, чужие ему не нужны. Без id — всё целиком, для сохранения.
  W.card = h => ({ ...h, seen: {} }); W.snapshot = id => ({ heroes: id ? Object.fromEntries(W.list().map(h => [h.id, h.id === id ? h : W.card(h)])) : W.heroes, foes: W.foes, brawls: W.brawls, props: W.props.map(({ id, kind, x, y, hp }) => ({ id, kind, x, y, hp })), items: W.items, turn: W.turn });
  W.load = (id, s) => { W.id = id; W.master = false; W.heroes = {}; for (const h of Object.values(s.heroes)) W.heroes[h.id] = { ...LOAD(), ...h, hero: W.clean(h.hero) }; W.foes = s.foes || {}; W.brawls = s.brawls || {}; W.props = s.props.filter(p => Props.KIND[p.kind]).map(p => ({ ...p, name: Props.KIND[p.kind].name })); W.items = s.items.filter(i => GOODS[i.kind]).map(i => ({ at: "hall", ...i })); W.turn = s.turn; W.refresh(); };

  // Сохранение: весь мир одним объектом и обратно. Город мог измениться с новой версией — кто оказался в стене, встаёт рядом. Остальные герои ждут своих игроков.
  W.pack = () => ({ ...W.snapshot(), dens: W.dens, done: Object.fromEntries(Object.entries(done).map(([k, l]) => [k, [...l]])), seq });
  W.unpack = (id, s) => {
    W.load(id, JSON.parse(JSON.stringify(s))); W.master = true; W.dens = JSON.parse(JSON.stringify(s.dens || {})); done = Object.fromEntries(Object.entries(Array.isArray(s.done) ? { "": s.done } : s.done).map(([k, l]) => [k, new Set(l)])); seq = s.seq;                 // done списком — сохранения до монстров
    for (const f of Object.values(W.foes)) if (!Foes.KIND[f.kind] || !Foes.DENS.has(f.den) || Land.solid(f.x, f.y)) delete W.foes[f.id]; W.items = W.items.filter(i => i.at === "hall" || !Land.solid(i.x, i.y));
    for (const h of W.list()) { if (h.at === "town") { h.at = "land"; h.x += Land.O; h.y += Land.O; } if (!Object.hasOwn(Places, h.at)) h.at = "hall"; h.seen = h.seen || {};                 // town — сохранения версии 10: город был отдельным местом
      h.off = h.id !== id; h.stance = false; h.bag = h.bag.filter(k => Data.weapon(k)); if (!h.down && W.busy(h.x, h.y, h.id, h.at)) Object.assign(h, spot(h.at, { x: h.x, y: h.y })); if (h.at === "land") Land.reveal(h, h.x, h.y); } W.refresh(); W.settle();
  };

  /* ===== линия атаки =====
     Прямая между центрами клеток. Если она идёт через занятую клетку насквозь (отрезок внутри клетки длиннее CORE), путь закрыт: full — ближайшая преграда.
     Если цепляет только угол — part: выстрел с шансом Data.GRAZE попадёт в эту преграду. Преграды — предметы и все, кто стоит; в большом мире ещё деревья, камни и стены (wall), но не вода и не забор. */
  const CORE = .6;
  const things = W.things = at => (at === "land" ? Town.dummies : W.props);
  const walls = (a, b) => { const l = []; for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) if (Land.tall(x, y)) l.push({ x, y, wall: true, name: "Преграда" }); return l; };
  W.sight = (a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), l = [], stand = a.at === "hall" || !Town.inside(a) ? W.crew(a.at).filter(u => !u.down && u.id !== a.id) : [];
    for (const o of a.at === "hall" ? [...W.props, ...stand] : Town.inside(a) ? Town.dummies : [...walls(a, b), ...stand]) {
      if ((o.x === a.x && o.y === a.y) || (o.x === b.x && o.y === b.y)) continue; let t0 = 0, t1 = 1;
      for (const [s, d, c] of [[a.x, dx, o.x], [a.y, dy, o.y]]) { if (!d) { if (Math.abs(s - c) >= .5) t1 = -1; continue; } const p = (c - .5 - s) / d, q = (c + .5 - s) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
      const chord = (t1 - t0) * len; if (chord > .01) l.push({ o, t: t0, chord });
    }
    l.sort((p, q) => p.t - q.t); const full = l.find(q => q.chord > CORE); return { full: full ? full.o : null, part: l.filter(q => q.chord <= CORE && (!full || q.t < full.t)).map(q => q.o) };
  };

  // Что может задеть выстрел от a к b: друзья в большом мире расступаются.
  W.risk = (a, b) => W.sight(a, b).part.filter(o => !(a.at === "land" && o.hero));

  /* ===== очередь: сначала быстрые, при равной скорости — ловкие, при равной ловкости — по жребию ===== */
  const pace = u => (u.hero ? [Data.speed(u.hero), Data.core(u.hero).dex] : [Foes.of(u).sp, Foes.of(u).dex]);
  W.order = (bid = "") => W.crew(bid ? "land" : "hall").filter(u => !u.down && !u.off && (!bid || u.brawl === bid)).map(u => [u, ...pace(u)]).sort((a, b) => b[1] - a[1] || b[2] - a[2] || b[0].tie - a[0].tie).map(q => q[0]);                 // bid — бой; без него — зал
  W.acted = bid => done[bid] || (done[bid] = new Set());
  // Передать ход следующему. Возвращает события. В начале своего хода отравленный герой теряет 1 здоровья, но насмерть яд не убивает.
  W.pass = (bid = "") => {
    const t = bid ? W.brawls[bid] : W.turn, past = W.acted(bid); if (t.id) past.add(t.id); const all = W.order(bid); let l = all.filter(u => !past.has(u.id)), round = t.round; if (!l.length) { past.clear(); l = all; round++; }
    const u = l[0], e = { k: "turn", id: u ? u.id : "", round }; if (bid) e.bid = bid;
    if (u && u.hero) { const s = Data.side(u.hero), hurt = u.ill ? Math.min(1, Math.max(0, u.hp - 1)) : 0; e.hp = r1(Math.min(s.hp, u.hp + s.regen) - hurt); e.mp = r1(Math.min(s.mp, u.mp + s.mregen)); if (u.ill) { e.ill = u.ill - 1; e.hurt = hurt; } } W.take(e); return [e];
  };
  // Привести мир в порядок после перемен: ход у того, кого уже нет (ушёл, пал, нет связи), переходит дальше; монстры появляются и пропадают вместе с кусками мира; бои начинаются, сливаются и кончаются.
  W.settle = () => { const h = W.heroes[W.turn.id]; return [...(h && h.at === "hall" && !h.down && !h.off ? [] : W.order().length ? W.pass() : []), ...W.wild()]; }; W.wild = () => [...W.crowd(), ...W.clash()];

  // Положить на землю: в событие (drop) идёт новый предмет или прежняя кучка с новым числом.
  const put = (drop, kind, n, c, at) => { const same = q => q.kind === kind && q.x === c.x && q.y === c.y && q.at === at, i = drop.find(same), o = W.items.find(same); if (i) i.n += n; else drop.push(o ? { ...o, n: o.n + n } : { id: "i" + seq++, kind, n, x: c.x, y: c.y, at }); };
  // Клетка перед целью со стороны стрелка; если там предмет — ближайшая к стрелку свободная рядом с целью.
  const front = (t, from) => { const l = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = { x: t.x + i, y: t.y + j }; if ((i || j) && within(c.x, c.y, from.at) && !stone(c.x, c.y, from.at)) l.push(c); } const d = c => Math.hypot(c.x - from.x, c.y - from.y); return l.sort((a, b) => d(a) - d(b))[0] || { x: from.x, y: from.y }; };
  // Промах: пролетает на клетку дальше, если там не стена и не предмет.
  const beyond = (t, from) => { const c = { x: t.x + Math.sign(t.x - from.x), y: t.y + Math.sign(t.y - from.y) }; return within(c.x, c.y, from.at) && !stone(c.x, c.y, from.at) ? c : { x: t.x, y: t.y }; };
  W.kit = { put, front, beyond }; const needBonus = h => { if (h.bonus) fail("Доп. действие в этом ходу уже потрачено."); };

  const RULE = {
    walk(h, { to, dash, run }) {
      const free = !W.table(h); if (dash) { if (free) fail("Рывок нужен только в бою по ходам."); needBonus(h); if (h.mp < Data.DASH.mp) fail("Не хватает маны."); }
      const key = to && to.x + "," + to.y; let path = to && ((free && far(h, to) === 1 && W.routes(h, false, 1).get(key)) || W.routes(h, dash).get(key)); if (!path) fail("Туда не пройти.");
      // Свободный путь обрывается там, где рядом окажется монстр: дальше уже бой.
      if (free) { const k = path.findIndex(W.risky), taken = W.taken(h.id, "land"); if (k >= 0) { path = path.slice(0, k + 1); while (path.length && taken.has(path[path.length - 1].x + "," + path[path.length - 1].y)) path.pop(); if (!path.length) fail("Туда не пройти."); } const end = path[path.length - 1]; return { from: { x: h.x, y: h.y }, path, dash: false, run: !!run, me: { x: end.x, y: end.y, stance: false } }; }
      return { from: { x: h.x, y: h.y }, path, dash: !!dash, me: { x: to.x, y: to.y, moved: dash ? 99 : h.moved + path.length, mp: r1(h.mp - (dash ? Data.DASH.mp : 0)), bonus: h.bonus || !!dash, stance: false } };
    },
    // Вход в город — с особой плитки зала в свой ход; обратно — в любой момент. Ушедший из зала ход теряет.
    go(h, { to }) {
      if (to === h.at || !Object.hasOwn(Places, to)) fail("Туда не попасть."); const g = Places.hall.gate; if (h.at === "hall" && (h.x !== g.x || h.y !== g.y)) fail("Сначала встань на плитку входа.");
      return { from: h.at, me: { at: to, ...spot(to, to === "hall" ? g : undefined), dir: 0, moved: 0, main: false, bonus: false, guard: false, stance: false } };
    },
    // Герой бьёт: в зале — предметы и других героев, на площадке — манекены, в бою большого мира — монстров. live — цель живая (герой или монстр), beast — монстр.
    blow(h, { prop, hero, foe, toss }) {
      const H = h.hero, W0 = H.weapon, bow = Data.isBow(W0), at = h.at, yard = at === "land" && !h.brawl, get = (o, id) => (id != null && Object.hasOwn(o, id) ? o[id] : null); let t = (at === "hall" && get(W.heroes, hero)) || (h.brawl && get(W.foes, foe)) || (!h.brawl && things(at).find(q => q.id === prop)); toss = !!toss;
      if (!t || t === h || t.down || t.at && t.at !== at || t.brawl && t.brawl !== h.brawl) fail("Цели больше нет."); if (toss && W0 !== "spear") fail("Нужно копьё в руках."); if (bow && !yard && h.arrows < 1) fail("Стрелы кончились."); if (far(h, t) > Data.reach(H, toss)) fail("Не достать."); const way = W.sight(h, t); if (way.full) fail("Путь закрыт преградой.");
      const graze = Data.shot(H, toss) && W.risk(h, t).find(() => W.rand() < Data.GRAZE); if (graze) t = graze;                 // задел преграду: удар достаётся ей; друга стрела не заденет
      const beast = W.foes[t.id] === t, live = !!t.hero || beast, wall = !!t.wall, S = live && (beast ? Foes.side(t) : Data.side(t.hero)), my = Data.side(H), miss = wall || live && W.rand() * 100 < S.dodge, crit = !miss && W.rand() * 100 < my.crit, l = Data.dmg(H), raw = l[Math.floor(W.rand() * l.length)] * (crit ? 1 + my.critd / 100 : 1);
      const was = wall ? 1 : t.hp, dmg = miss ? 0 : r1(Math.max(1, raw - (live ? S.armor * (t.guard ? 1 + Data.GUARD : 1) : 0))), hp = r1(Math.max(0, was - dmg)), e = { t: wall ? {} : beast ? { foe: t.id } : live ? { hero: t.id } : { prop: t.id }, x: t.x, y: t.y, kind: t.kind, stuck0: t.stuck || 0, name: beast ? Foes.of(t).name : live ? t.hero.name : t.name, was, hp, dmg, miss, crit, toss, graze: !!graze, weapon: W0, me: { dir: Figure.aimOf(t.x - h.x, t.y - h.y), main: true, stance: false } };
      if (yard) { e.hp = t.hp; delete e.me.main; return e; }                                   // манекен цел, стрелы и копьё остаются у героя
      const drop = [], fall = kind => put(drop, kind, 1, wall ? front(t, h) : miss ? beyond(t, h) : !live && !hp ? t : front(t, h), at); let stuck = live ? t.stuck : 0;
      if (bow) { e.me.arrows = h.arrows - 1; if (miss || W.rand() >= Data.BREAK) { if (live && !miss) stuck++; else fall("arrow"); } else e.broke = true; }                 // целая стрела застревает в цели, а от предмета падает на землю
      if (toss) { fall("spear"); const bag = h.bag.slice(); bag.splice(bag.indexOf("spear"), 1); e.me.bag = bag; e.me.weapon = bag.includes("spear") ? "spear" : "gloves"; }
      if (live && !hp && stuck) { put(drop, "arrow", stuck, t, at); stuck = 0; }                                                                                               // цель пала: стрелы выпадают
      // Монстр убит: опыт — каждому участнику боя, золото — поровну, добыча остаётся на земле.
      if (beast && !hp) { const k = Foes.of(t), loot = k.loot.filter(q => W.rand() < q[1]); for (const [kind, , n] of loot) put(drop, kind, n || 1, t, at); e.win = { xp: k.xp, gold: k.gold[0] + Math.floor(W.rand() * (k.gold[1] - k.gold[0] + 1)) + (t.purse || 0), loot: loot.map(q => q[0]), to: W.list().filter(q => q.brawl === h.brawl && !q.down).map(q => q.id) }; }
      e.stuck = stuck; if (drop.length) e.drop = drop; return e;
    },
    guard: () => ({ me: { main: true, guard: true, stance: true } }),
    // Отдых: в зале и на воле — всё здоровье и мана, в бою с монстрами — только часть (Data.REST). На воле герой ещё и вынимает застрявшие стрелы.
    rest(h) { const s = Data.side(h.hero), R = Data.REST; if (h.brawl) { const hp = r1(Math.min(s.hp, h.hp + Math.ceil(s.hp * R.hp))); return { heal: r1(hp - h.hp), me: { hp, mp: r1(Math.min(s.mp, h.mp + R.mp)), main: true, stance: false } }; } return { heal: r1(s.hp - h.hp), me: { hp: s.hp, mp: s.mp, stance: false, ...(h.at === "hall" ? { main: true } : { ill: 0, stuck: 0, arrows: h.arrows + h.stuck }) } }; },
    gear(h, { weapon }) { if (!h.bag.includes(weapon)) fail("Этого оружия нет в рюкзаке."); if (weapon === h.hero.weapon) fail("Уже в руках."); needBonus(h); return { me: { weapon, bonus: !!W.table(h) } }; },
    // Подбор: в зале — одна кучка, в большом мире — всё, что лежит под ногами и на соседних клетках.
    pick(h, { item }) {
      const i = W.lying(h.at).find(q => q.id === item); if (!i || far(h, i) > 1) fail("Предмет слишком далеко."); needBonus(h); const l = h.at === "hall" ? [i] : W.lying(h.at).filter(q => far(h, q) < 2), me = { bonus: !!W.table(h), arrows: h.arrows, bag: [...h.bag], goods: { ...h.goods } };
      for (const { kind, n } of l) if (kind === "arrow") me.arrows += n; else if (!Foes.GOODS[kind]) { me.bag.push(...Array(n).fill(kind)); if (h.hero.weapon === "gloves") me.weapon = kind; } else me.goods[kind] = (me.goods[kind] || 0) + n;
      return { name: l.map(q => GOODS[q.kind](q.n)).join(", "), me, gone: l.map(q => q.id) };
    },
    stance(h, { on, dir }) { return { me: { stance: !!on, dir: Number.isFinite(dir) ? ((dir % 8) + 8) % 8 : h.dir } }; },
    end: () => ({ me: { stance: false } }),
    // Павший в зале встаёт там же, павший в большом мире просыпается в городе у фонтана.
    rise(h) { const s = Data.side(h.hero); return { me: { ...spot(h.at), hp: s.hp, mp: s.mp, ill: 0, down: false, dir: 4 } }; },
  };
  W.act = (id, c) => {
    const h = W.heroes[id]; if (!h) fail("Героя нет на карте."); if (!c || !Object.hasOwn(RULE, c.k)) fail("Неизвестное действие.");
    if (c.k === "rise") { if (!h.down) fail("Герой и так на ногах."); } else if (h.down) fail("Герой пал."); else if (W.table(h)) { if (!W.goes(h)) fail("Сейчас не твой ход."); if (h.brawl && c.k === "go") fail("Из боя так не уйти."); }
    else if (c.k === "gear" ? W.calm(h) : !(["walk", "go", "rest", "pick"].includes(c.k) || (["blow", "stance"].includes(c.k) && Town.yard(h)))) fail(W.calm(h) ? "В городе можно только ходить." : "Вне боя так нельзя.");
    const bid = h.brawl, e = { k: c.k, id, ...RULE[c.k](h, c) }, over = () => h.main || c.k === "end"; W.take(e); if (c.k === "rise" && h.at === "hall") W.acted("").add(id); if (h.at === "hall" && c.k !== "rise" && c.k !== "go") return over() ? [e, ...W.pass()] : [e];
    const l = [e, ...W.settle()]; return bid && over() && W.brawls[bid] && W.brawls[bid].id === id ? [...l, ...W.pass(bid)] : l;
  };
  /* Бестиарий героя: lore[вид] = {at {область: 1} — где встречал, n — сколько убито в его боях, dmg — видел удар, skill — видел повадку, loot {что: 1}}. Узнаёт всё, что случилось в бою, где он участвует. */
  const learn = (bid, kind, f) => { if (bid && Foes.KIND[kind]) for (const h of W.list()) if (h.brawl === bid) f(h.lore[kind] || (h.lore[kind] = { n: 0, at: {}, loot: {} })); };
  // Монстра больше нет: убит или сбежал. Ведущий помнит, кто выбыл из логова.
  const lose = id => { const f = W.foes[id]; if (!f) return; delete W.foes[id]; if (W.master && f.den) { const d = W.dens[f.den] || (W.dens[f.den] = { g: 0, dead: [] }); d.dead.push(f.n); d.t = W.clock(); } };
  const SCRAPS = 150;                                                                       // столько кучек может лежать в большом мире; старые пропадают
  // Событие уже решено ведущим: просто записываем итог. me — что изменилось у того, кто действовал.
  W.take = e => {
    if (e.k === "join") { const o = W.heroes[e.h.id]; W.heroes[e.h.id] = { ...e.h, hero: W.clean(e.h.hero), seen: o ? o.seen : e.h.seen }; W.refresh(); return; } if (e.k === "leave") { delete W.heroes[e.id]; W.refresh(); return; }
    const fresh = { moved: 0, main: false, bonus: false, guard: false, stance: false }, open = (h, l) => { W.refresh(); if (h.at === "land" && (W.master || h.id === W.id)) for (const p of l) Land.reveal(h, p.x, p.y); };
    // foes: add — появились, del — пропали; fled — сбежал из боя bid. roam — монстры бродят. brawl: set {id: бой или ""} — кто вступил в бой и кто вышел.
    if (e.k === "foes") { for (const f of e.add || []) W.foes[f.id] = { ...f }; for (const id of e.del || []) if (e.fled) { learn(e.bid, e.fled, q => { q.skill = 1; }); lose(id); } else delete W.foes[id]; return; }
    if (e.k === "roam") { for (const { id, path } of e.list) if (W.foes[id]) { const { x, y } = path[path.length - 1]; Object.assign(W.foes[id], { x, y }); } return; }
    if (e.k === "brawl") {
      for (const [id, bid] of Object.entries(e.set)) { const u = W.unit(id); if (!u) continue; if (bid && !W.brawls[bid]) W.brawls[bid] = { id: "", round: 1 }; if (u.hero && !(u.brawl && bid)) Object.assign(u, fresh, { ill: 0 }); if (!u.hero && !bid) Object.assign(u, { hp: Foes.side(u).hp, bare: false, low: false }); u.brawl = bid; }                 // вышедший из боя монстр зализывает раны
      for (const bid of Object.keys(W.brawls)) { const l = W.crew("land").filter(u => u.brawl === bid); if (!l.length) { delete W.brawls[bid]; delete done[bid]; } for (const f of l) if (!f.hero) learn(bid, f.kind, q => { q.at[Land.zone(f.x, f.y).id] = 1; }); } return;
    }
    if (e.k === "turn") { if (!e.bid) W.turn = { id: e.id, round: e.round }; else if (W.brawls[e.bid]) W.brawls[e.bid] = { id: e.id, round: e.round }; } const u = W.unit(e.id); if (!u) return;
    if (e.k === "off") { u.off = e.off; if (W.master) u.since = W.clock(); W.refresh(); } if (e.k === "turn" && u.hero) Object.assign(u, fresh, { hp: e.hp, mp: e.mp, ill: e.ill || 0 }); if (e.skill) learn(u.brawl, u.kind, q => { q.skill = 1; });
    if (e.me) { const { weapon, ...o } = e.me; Object.assign(u, o); if (weapon) u.hero.weapon = weapon; if (o.x != null && u.hero) open(u, e.path || [u]); }
    if (e.gone) W.items = W.items.filter(i => !e.gone.includes(i.id)); if (e.drop) { W.items = [...W.items.filter(i => !e.drop.some(q => q.id === i.id)), ...e.drop.map(i => ({ ...i }))]; const l = W.lying("land"); if (l.length > SCRAPS) { const old = new Set(l.slice(0, l.length - SCRAPS)); W.items = W.items.filter(i => !old.has(i)); } }
    if (e.k !== "blow") return; const { hero, foe, prop } = e.t, h = W.heroes[hero], f = W.foes[foe], p = W.props.find(q => q.id === prop);
    if (h) {
      Object.assign(h, { hp: e.hp, stuck: e.stuck }); if (e.ill) h.ill = e.ill; if (e.steal) { h.gold -= e.steal; u.purse = (u.purse || 0) + e.steal; } if (e.push) { h.x = e.push.x; h.y = e.push.y; open(h, [h]); } if (!u.hero) learn(u.brawl, u.kind, q => { q.dmg = 1; });
      if (!e.hp) { h.down = true; h.guard = h.stance = false; h.ill = 0; if (e.loss) { h.gold -= e.loss.gold; h.xp -= e.loss.xp; } }
    }
    if (f) { Object.assign(f, { hp: e.hp, stuck: e.stuck }); if (!e.hp) { learn(f.brawl, f.kind, q => { q.n++; for (const k of e.win.loot) q.loot[k] = 1; }); for (const id of e.win.to) if (W.heroes[id]) { W.heroes[id].xp += e.win.xp; W.heroes[id].gold += Math.ceil(e.win.gold / e.win.to.length); } lose(f.id); } }
    if (p && !f && !h) { p.hp = e.hp; if (!e.hp) W.props = W.props.filter(q => q !== p); }
  };
})();
