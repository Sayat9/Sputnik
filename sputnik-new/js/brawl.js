/* Монстры в большом мире и бои с ними. Дополняет World; считает всё это только ведущий (или одиночная игра), игрок получает готовые события.
   crowd — кто появился и пропал, clash — кто с кем дерётся, step — одно действие монстра в его ход, tick — жизнь вне боя (бродят, возвращаются в логова). Каждая функция сама применяет свои события и возвращает их.
   Когда делать следующий шаг, решает Party: span — сколько миллисекунд карта показывает событие. */
(function () {
  const W = World, { far, kit } = W, { r1 } = Data, foes = () => Object.values(W.foes), key = (x, y) => x + "," + y, apply = e => { W.take(e); return e; };
  W.spawn = true;                                                                           // false — монстры сами не появляются (для проверок)
  const fighters = () => W.list().filter(h => h.at === "land" && !h.down && W.there(h) && !Town.inside(h));                 // город — убежище: там в бой не попадают

  /* ===== бой начинается и кончается =====
     Герой и монстр связаны, если между ними не больше NEAR клеток; уже дерущиеся — пока не разойдутся дальше LOOSE. Стая держится вместе. Все, кто связан хоть через кого-то, — один бой. */
  const LOOSE = 13;
  W.clash = () => {
    const H = fighters(), F = foes().filter(W.awake), all = [...H, ...F], up = new Map(all.map(u => [u, u])), top = u => { while (up.get(u) !== u) u = up.get(u); return u; }, tie = (a, b) => up.set(top(a), top(b)), kin = {};
    for (const f of F) if (kin[f.den]) tie(f, kin[f.den]); else kin[f.den] = f; for (const h of H) for (const f of F) if (far(h, f) <= (h.brawl && h.brawl === f.brawl ? LOOSE : W.NEAR)) tie(h, f);
    const groups = new Map(); for (const u of all) { const r = top(u); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(u); }
    const set = {}, used = new Set(); for (const u of W.crew("land")) if (u.brawl && !up.has(u)) set[u.id] = ""; for (const h of W.list()) if (h.brawl && h.at !== "land") set[h.id] = "";
    for (const g of groups.values()) {
      if (!g.some(u => u.hero) || !g.some(u => !u.hero)) { for (const u of g) if (u.brawl) set[u.id] = ""; continue; }
      const votes = {}; for (const u of g) if (W.brawls[u.brawl] && !used.has(u.brawl)) votes[u.brawl] = (votes[u.brawl] || 0) + 1; const bid = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || "b" + W.next(); used.add(bid);                 // бои слились — остаётся тот, где больше участников
      for (const u of g) if (u.brawl !== bid) { if (u.brawl && W.acted(u.brawl).has(u.id)) W.acted(bid).add(u.id); set[u.id] = bid; }
    }
    const out = Object.keys(set).length ? [apply({ k: "brawl", set })] : [];
    for (const [bid, b] of Object.entries(W.brawls)) { const u = W.unit(b.id); if (!u || u.brawl !== bid || u.down || u.hero && !W.there(u)) out.push(...W.pass(bid)); }                 // новый бой или ход у выбывшего
    return out;
  };

  /* ===== логова =====
     Монстры есть только там, где мир загружен: подошёл герой — стая на месте, ушёл — её нет. Стая пропадает целиком: когда выгружены и логово, и все её звери. Вырезанная стая возвращается через BACK, когда рядом (ближе AWAY клеток) никого. */
  const BACK = 5 * 60000, AWAY = 24, TEAM = 40;
  W.crowd = () => {
    if (!W.spawn) return []; const home = new Set(foes().filter(f => f.brawl || W.awake(f) || W.awake(Foes.DENS.get(f.den))).map(f => f.den)), del = foes().filter(f => !home.has(f.den)).map(f => f.id), add = [], H = W.list().filter(h => h.at === "land" && !h.off);
    for (const d of Foes.DENS.values()) {
      if (home.has(d.key) || !W.awake(d)) continue; let q = W.dens[d.key]; if (q && q.t && W.clock() - q.t > BACK && !H.some(h => far(h, d) < AWAY)) q = W.dens[d.key] = { g: q.g + 1, dead: [] }; const g = q ? q.g : 0, dead = q ? q.dead : [];
      const l = Foes.pack(d, g, H.filter(h => far(h, d) < TEAM).length).map((kind, n) => ({ kind, n })).filter(o => !dead.includes(o.n)); if (!l.length) continue;
      const taken = W.taken("", "land"), v = (k, s) => Town.hash(d.i * 31 + k, g, 330 + s), cells = []; for (let r = 0; r < 4 && cells.length < l.length * 2; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.max(Math.abs(x), Math.abs(y)) === r && !Land.solid(d.x + x, d.y + y) && !taken.has(key(d.x + x, d.y + y))) cells.push({ x: d.x + x, y: d.y + y }); cells.sort((a, b) => v(a.x - d.x + 9 * (a.y - d.y), 1) - v(b.x - d.x + 9 * (b.y - d.y), 1));
      l.forEach(({ kind, n }, k) => { if (cells[k]) add.push({ id: "f" + W.next(), kind, at: "land", ...cells[k], dir: Math.floor(v(n, 2) * 8), hp: Foes.KIND[kind].hp, stuck: 0, den: d.key, n, tie: v(n, 3), brawl: "" }); });
    }
    return add.length || del.length ? [apply({ k: "foes", add, del })] : [];
  };
  const solid = Land.solid, blocked = (f, taken) => (x, y) => Town.inside({ x, y }) || (Foes.fly(f) ? false : solid(x, y) || taken.has(key(x, y)));
  // Куда монстр дойдёт за n шагов: клетка → путь. Летун минует всё, но сесть может только на свободную клетку.
  const paths = (f, n) => { const taken = W.taken(f.id, "land"), fly = Foes.fly(f), m = GameMap.reach(f, n, blocked(f, taken), Land.N, fly ? false : solid); if (fly) for (const k of m.keys()) { const [x, y] = k.split(",").map(Number); if (taken.has(k) || solid(x, y)) m.delete(k); } return m; };
  const end = p => p[p.length - 1];

  // Вне боя: бродят у логова, отставшие возвращаются. К герою сами не подходят — бой начинает он.
  const LAIR = 3, SHOWN = 20;
  W.tick = () => {
    W.refresh(); const out = W.wild(), H = fighters(), list = [], claim = new Set(); for (const f of foes()) {
      const d = Foes.DENS.get(f.den); if (!d || f.brawl || !W.awake(f) || !W.list().some(h => h.at === "land" && far(h, f) <= SHOWN)) continue; const lost = far(f, d) > LAIR + 1; if (!lost && W.rand() > .4) continue;
      const l = [...paths(f, lost ? 6 : 1 + Math.floor(W.rand() * 3)).values()].filter(p => !claim.has(key(end(p).x, end(p).y)) && (lost ? far(end(p), d) < far(f, d) : far(end(p), d) <= LAIR) && p.every(c => !H.some(h => far(h, c) <= W.NEAR + 1))); if (!l.length) continue;
      const path = lost ? l.sort((a, b) => far(end(a), d) - far(end(b), d) || a.length - b.length)[0] : l[Math.floor(W.rand() * l.length)]; claim.add(key(end(path).x, end(path).y)); list.push({ id: f.id, from: { x: f.x, y: f.y }, path });
    }
    if (list.length) out.push(apply({ k: "roam", list })); return out;
  };

  /* ===== ход монстра =====
     step вызывают раз за разом, пока ход не кончится: каждый вызов — одно действие (пройти, ударить, отскочить). plan помнит, что в этом ходу уже сделано. */
  const plans = {};
  W.step = bid => {
    const b = W.brawls[bid], f = b && W.foes[b.id]; if (!f) return []; let p = plans[bid]; if (!p || p.id !== f.id || p.round !== b.round) p = plans[bid] = { id: f.id, round: b.round, left: Foes.of(f).sp, n: 0 };
    const e = p.n++ < 12 && think(f, p); if (e) return [apply(e), ...W.settle()]; delete plans[bid]; return W.pass(bid);
  };
  const hits = (f, c, t, r) => far(c, t) <= r && (r < 2 || !W.sight({ at: "land", id: f.id, x: c.x, y: c.y }, t).full);
  const walk = (f, path, o) => ({ k: "walk", id: f.id, from: { x: f.x, y: f.y }, path, run: true, me: { x: end(path).x, y: end(path).y }, ...o });
  // Разбег кабана: цель на прямой (или ровно по диагонали), путь до неё чист.
  function rush(f, T) {
    for (const t of T) { const dx = t.x - f.x, dy = t.y - f.y, n = far(f, t); if (n < 3 || n > 7 || (dx && dy && Math.abs(dx) !== Math.abs(dy))) continue; const a = Math.sign(dx), b = Math.sign(dy), taken = W.taken(f.id, "land"), stop = blocked(f, taken), path = []; let c = f;
      for (let k = 1; k < n; k++) { const q = { x: c.x + a, y: c.y + b }; if (stop(q.x, q.y) || (a && b && (solid(q.x, c.y) || solid(c.x, q.y)))) break; path.push(q); c = q; } if (path.length === n - 1) return { t, path }; }
    return null;
  }
  function think(f, p) {
    const K = Foes.of(f), T = W.list().filter(h => h.brawl === f.brawl && !h.down && !h.off), r = f.bare ? 1 : K.reach; if (!T.length) return null; const near = c => Math.min(...T.map(t => far(c, t)));
    const fled = { k: "foes", del: [f.id], fled: f.kind, bid: f.brawl, x: f.x, y: f.y }, retreat = (n, o) => { const l = [...paths(f, n).values()].map(q => [near(end(q)), q]).filter(q => q[0] > near(f)).sort((a, b) => b[0] - a[0] || a[1].length - b[1].length)[0]; return l ? walk(f, l[1], o) : null; };
    // Уже ударил: второй укус, отскок.
    if (p.done) return null;
    if (p.hit) { const t = W.heroes[p.hit]; if (p.more > 0 && t && !t.down) { p.more--; return strike(f, t, { ...p, again: true }); } p.done = true; return K.hop ? retreat(K.hop, { skill: 1 }) : null; }
    // Последний из стаи и раненый трус убегают; загнанный в угол дерётся.
    if (p.ran) { p.done = true; return near(f) >= 6 ? fled : null; }
    if ((K.coward && f.hp <= K.hp * K.coward) || (K.last && W.dens[f.den] && W.dens[f.den].dead.length && !foes().some(o => o !== f && o.den === f.den))) { const e = retreat(K.sp * 2); if (e) { p.ran = true; return e; } }
    const aim = (t, o) => { p.hit = t.id; p.more = (K.hits || 1) - 1; Object.assign(p, o); return strike(f, t, p); };
    if (p.goal) { const t = W.heroes[p.goal]; p.goal = ""; if (t && !t.down && hits(f, f, t, p.toss ? K.spear[0] : r)) return aim(t); }
    if (K.dive && f.low) { p.done = true; const e = retreat(K.sp); return e ? { ...e, me: { ...e.me, low: false } } : null; }                 // сокол набирает высоту
    if (K.charge && p.left === K.sp) { const c = rush(f, T); if (c) { Object.assign(p, { left: 0, goal: c.t.id, mul: K.charge, push: true }); return walk(f, c.path, { skill: 1 }); } }
    const cells = [[], ...paths(f, p.left).values()].map(q => [q.length ? end(q) : f, q]), best = (R, keep) => { let b = null; for (const [c, q] of cells) for (const t of T) if (hits(f, c, t, R)) { const v = -Math.min(near(c), keep) * 100 + q.length + t.hp / 100; if (!b || v < b.v) b = { v, t, q }; } return b; };
    const move = (b, o) => { p.left -= b.q.length; Object.assign(p, o); if (!b.q.length) return aim(b.t); p.goal = b.t.id; return walk(f, b.q, K.keep && near(f) < K.keep ? { skill: 1 } : {}); };
    const b = best(r, K.keep || 0); if (b) return move(b, K.dive && far(f, b.t) >= 3 ? { mul: K.dive } : {});
    if (K.spear && !f.bare) { const q = best(K.spear[0], 0); if (q) return move(q, { toss: true }); }
    // Не достаёт: бежит к ближайшему герою, вдвое дальше обычного, но без удара.
    p.done = true; const all = paths(f, 20); let to = null; for (const q of all.values()) { const c = end(q), d = near(c), v = d <= r && T.some(t => hits(f, c, t, r)) ? q.length : 100 + d * 10 + q.length; if (!to || v < to.v) to = { v, q }; } if (!to || (to.v >= 100 && near(end(to.q)) >= near(f))) return null;
    const q = to.q.slice(0, Math.max(1, K.sp * 2 - (K.sp - p.left))); while (q.length && !all.has(key(end(q).x, end(q).y))) q.pop(); return q.length ? walk(f, q) : null;
  }
  // Удар монстра. p: mul — множитель (разбег, пике), push — отбрасывает, toss — бросает копьё, again — второй укус.
  function strike(f, t, p) {
    const K = Foes.of(f), S = Data.side(t.hero), shot = p.toss || (!f.bare && K.reach > 2), [a, b] = p.toss ? K.spear.slice(1) : f.bare ? [1, 2] : K.dmg, wall = shot && W.sight(f, t).part.find(o => o.wall && W.rand() < Data.GRAZE), gang = K.gang && foes().some(o => o !== f && o.kind === f.kind && o.brawl === f.brawl && far(o, t) === 1) ? K.gang : 0;
    const miss = !!wall || W.rand() * 100 < S.dodge, raw = Math.ceil((a + Math.floor(W.rand() * (b - a + 1)) + gang) * (p.mul || 1)), dmg = miss ? 0 : r1(Math.max(1, raw - S.armor * (t.guard ? 1 + Data.GUARD : 1))), hp = r1(Math.max(0, t.hp - dmg)), drop = []; let stuck = t.stuck;
    const e = { k: "blow", id: f.id, t: { hero: t.id }, x: t.x, y: t.y, name: t.hero.name, by: K.name, was: t.hp, hp, dmg, miss, crit: false, toss: !!p.toss, graze: !!wall, weapon: Foes.weapon(f), stuck0: t.stuck, me: { dir: Figure.aimOf(t.x - f.x, t.y - f.y) } };
    if (p.toss) { kit.put(drop, "spear", 1, miss ? kit.beyond(t, f) : kit.front(t, f), "land"); e.me.bare = true; } else if (shot && (miss || W.rand() >= Data.BREAK)) { if (miss) kit.put(drop, "arrow", 1, kit.beyond(t, f), "land"); else stuck++; }
    if (K.dive) e.me.low = true; if (!miss) {
      if (K.poison && hp) e.ill = K.poison; if (K.steal && t.gold) e.steal = Math.min(t.gold, 1 + Math.floor(W.rand() * K.steal));
      if (p.push && hp) { const c = { x: t.x + Math.sign(t.x - f.x), y: t.y + Math.sign(t.y - f.y) }; if (Land.inside(c.x, c.y) && !W.busy(c.x, c.y, t.id, "land")) e.push = c; }
      if (!hp) { if (stuck) { kit.put(drop, "arrow", stuck, t, "land"); stuck = 0; } const g = t.gold - (e.steal || 0); e.loss = { gold: Math.ceil(g * Data.LOSS.gold), xp: Math.ceil(t.xp * Data.LOSS.xp) }; }                 // павший теряет часть золота и опыта
    }
    if (gang || p.toss || p.again || e.ill || e.steal || p.mul) e.skill = 1; e.stuck = stuck; if (drop.length) e.drop = drop; return e;
  }

  // Сколько миллисекунд карта показывает событие: раньше этого следующий шаг монстра делать рано.
  W.span = e => {
    const u = W.unit(e.id); if (e.k === "walk") return e.path.length * (e.run || e.dash ? 140 : 210) + 60; if (e.k === "blow") return 760 + (e.toss || e.weapon && Figure.GEAR[e.weapon].shot ? 40 + 55 * (u ? Math.hypot(e.x - u.x, e.y - u.y) : 0) : 0) + (e.hp ? 0 : 350);
    return { brawl: 700, turn: 180, foes: e.fled ? 300 : 0, roam: 0 }[e.k] ?? 120;
  };
})();
