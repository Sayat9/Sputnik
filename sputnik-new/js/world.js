/* Мир партии: герои, предметы и правила действий. Одинаков для одиночной игры, ведущего и игрока.
   Правила считает только тот, у кого master = true (одиночная игра или ведущий): act(кто, приказ) проверяет приказ, меняет мир и возвращает событие.
   Игрок получает те же события по сети и повторяет их через take(событие). Картинка (карта) играет событие и сама ничего не решает.
   Приказы: walk {to, dash}, blow {prop}, gear {weapon}, stance {on, dir}, rest. */
(function () {
  const W = window.World = { id: "", master: true, heroes: {}, props: [], get me() { return W.heroes[W.id] || null; }, list: () => Object.values(W.heroes) };
  const far = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), fail = t => { throw new Error(t); };
  W.busy = (x, y, but) => W.props.some(p => p.x === x && p.y === y) || W.list().some(h => h.id !== but && h.x === x && h.y === y);
  // Герой из чужих рук: берём только известные поля и только допустимые значения.
  W.clean = h => {
    h = h || {}; const race = Data.race(h.race) ? h.race : "human", gender = h.gender === "f" ? "f" : "m", l = Data.looks(race, gender);
    return { race, gender, look: l.includes(h.look) ? h.look : 1, weapon: Data.weapon(h.weapon) ? h.weapon : "sword", name: String(h.name || "").replace(/\s+/g, " ").trim().slice(0, Data.NAME_MAX) || "Игрок" };
  };
  // Свободная клетка, ближайшая к началу зала.
  const spot = () => { const c = { x: 4, y: 5 }, l = []; for (let y = 0; y < GameMap.N; y++) for (let x = 0; x < GameMap.N; x++) if (!W.busy(x, y)) l.push({ x, y }); return l.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; };

  W.begin = (id, hero) => { W.id = id; W.master = true; W.heroes = {}; W.props = Props.make(); W.add(id, hero); };
  W.add = (id, hero) => { const h = W.heroes[id], c = W.clean(hero), s = Data.side(c); if (h) { h.hero = c; h.off = false; return h; } return (W.heroes[id] = { id, hero: c, ...spot(), dir: 4, hp: s.hp, mp: s.mp, stance: false, off: false }); };
  W.snapshot = () => ({ heroes: W.heroes, props: W.props.map(({ id, kind, x, y, taken }) => ({ id, kind, x, y, taken })) });
  W.load = (id, s) => { W.id = id; W.master = false; W.heroes = {}; for (const h of Object.values(s.heroes)) W.heroes[h.id] = { ...h, hero: W.clean(h.hero) }; W.props = s.props.filter(p => Props.KIND[p.kind]).map(p => ({ ...p, name: Props.KIND[p.kind].name })); };

  const RULE = {
    walk(h, { to, dash }) {
      if (dash && h.mp < Data.DASH.mp) fail("Не хватает маны."); const path = to && GameMap.reach(h, dash ? Data.DASH.cells : Data.MOVE, (x, y) => W.busy(x, y, h.id)).get(to.x + "," + to.y); if (!path) fail("Туда не пройти.");
      return { from: { x: h.x, y: h.y }, path, dash: !!dash, mp: h.mp - (dash ? Data.DASH.mp : 0) };
    },
    blow(h, { prop }) { const p = W.props.find(q => q.id === prop); if (!p || far(h, p) > Data.reach(h.hero.weapon)) fail("Не достать."); const dmg = Data.roll(h.hero.weapon); return { prop, dmg, taken: p.taken + dmg, dir: Figure.aimOf(p.x - h.x, p.y - h.y) }; },
    gear(h, { weapon }) { if (!Data.weapon(weapon)) fail("Нет такого оружия."); return { weapon }; },
    stance(h, { on, dir }) { return { on: !!on, dir: Number.isFinite(dir) ? ((dir % 8) + 8) % 8 : h.dir }; },
    rest(h) { const s = Data.side(h.hero); return { hp: s.hp, mp: s.mp }; },
  };
  W.act = (id, c) => { const h = W.heroes[id]; if (!h) fail("Героя нет на карте."); if (!c || !Object.hasOwn(RULE, c.k)) fail("Неизвестное действие."); const e = { k: c.k, id, ...RULE[c.k](h, c) }; W.take(e); return e; };
  // Событие уже решено ведущим: просто записываем итог.
  W.take = e => {
    if (e.k === "join") { W.heroes[e.h.id] = { ...e.h, hero: W.clean(e.h.hero) }; return; } if (e.k === "leave") { delete W.heroes[e.id]; return; }
    const h = W.heroes[e.id]; if (!h) return;
    if (e.k === "walk") { const l = e.path[e.path.length - 1]; h.x = l.x; h.y = l.y; h.mp = e.mp; h.stance = false; } else if (e.k === "blow") { const p = W.props.find(q => q.id === e.prop); if (p) p.taken = e.taken; h.dir = e.dir; }
    else if (e.k === "gear") h.hero.weapon = e.weapon; else if (e.k === "stance") { h.stance = e.on; h.dir = e.dir; } else if (e.k === "rest") { h.hp = e.hp; h.mp = e.mp; } else if (e.k === "off") h.off = e.off;
  };
})();
