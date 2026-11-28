/* Тактический бой: эссенции 2 этажа (Лес гоблинов, Волчья чаща, Могильник белой пыли). B.P — пассивки (хуки), B.A — активные способности.
   Тексты и числа — ../campaign/rules.md, перезарядки — D.essCd (battle-data.js), допущения и вопросы автору — ../campaign/drafts.md.
   Общая механика (призванные существа, зоны, концентрация, тела, перенаправление атак) — battle-ext.js. См. docs/battle.md. */
(function () {
  const B = window.Battle, D = B.D;
  const { roll, amod, sg, log, dist, distCell, footprint, alive, live, enemiesOf, alliesOf, has, addStatus, removeStatus, speedOf, canAct, fmtDice } = B;
  const { atkFor, attackRider, saveArea, specUnit, within, around, cellsAround, durEnd, save, dcOf } = B.ess;
  const A = B.A, P = B.P;
  const ui = () => (B.UI && B.UI.active ? B.UI : null);
  const fx = (u, text, cls) => { const g = ui(); if (g) g.fxText(u, text, cls || ""); };
  const manual = u => B.ctlOf(u) === "ui" && !!ui();                                  // выбор делает игрок (иначе — игра, как у монстров и в авто-бое)
  const TMP = u => ({ size: 1, side: u.side, id: "tmp" });                            // пробная фигура для поиска свободных клеток
  const bonusMana = id => ESSENCES[id].active.mana;

  /* ===== общие помощники ===== */
  // Выбор одной цели из списка: игрок нажимает на поле, иначе берём самую раненую.
  async function chooseTarget(u, ts, prompt, kind) {
    if (!ts.length) return null;
    if (ts.length === 1) return ts[0];
    if (manual(u)) { const t = await B.UI.pickUnit({ prompt, units: ts.map(x => x.id), cells: [], kind: kind || "attack" }); if (t) return t; }
    return ts.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  }
  // Перемещение по свободной клетке на часть скорости. Игрок выбирает клетку, игра — сама (o.auto(cells) → клетка). Возвращает true, если сдвинулись.
  async function stepMove(u, budget, o = {}) {
    if (budget <= 0 || !canAct(u) || speedOf(u) <= 0) return false;                      // опутанный или схваченный не двигается
    const map = B.pathMap(u, budget, {});
    const cells = [...map.values()].filter(v => (v.x !== u.x || v.y !== u.y) && B.canStand(u, v.x, v.y));
    if (!cells.length) return false;
    let dest = null;
    if (manual(u)) {
      const ch = await B.UI.pickCell({ prompt: o.prompt || "Перемещение (без атак по возможности)", cells: cells.map(v => [v.x, v.y]), kind: "move", path: map, optional: true });
      if (Array.isArray(ch)) dest = { x: ch[0], y: ch[1] };
    } else if (o.auto) dest = o.auto(cells);
    if (!dest) return false;
    const r = await B.moveAlong(u, B.pathTo(map, dest.x, dest.y), { noProvoke: o.provoke ? false : true });
    u.t.moved += r.spent;                                                                    // перемещение способностью — сверх обычного (решение автора), обычное не тратится
    return r.spent > 0;
  }
  // Клетка, дальше всего от врагов (для отхода ИИ), с небольшой любовью к укрытиям.
  function farthestSpot(u, cells) {
    const es = enemiesOf(u); if (!es.length) return null;
    let best = null;
    for (const v of cells) {
      const ghost = { ...u, x: v.x, y: v.y };
      const sc = Math.min(...es.map(e => dist(e, ghost))) * 2 + (B.hideSpot(ghost) ? 1.5 : 0) - (B.tinfo(v.x, v.y) && B.tinfo(v.x, v.y).hazard ? 9 : 0) - v.cost * 0.05;
      if (!best || sc > best.sc) best = { v, sc };
    }
    return best ? best.v : null;
  }
  // Лучшая клетка рядом с врагом для атаки (для ИИ): ближе к цели, чем сейчас.
  function nearestToFoe(u, cells) {
    const es = enemiesOf(u).filter(e => !has(e, "underground")); if (!es.length) return null;
    const cur = Math.min(...es.map(e => dist(e, u)));
    let best = null;
    for (const v of cells) {
      const ghost = { ...u, x: v.x, y: v.y }, dd = Math.min(...es.map(e => dist(e, ghost)));
      const sc = -dd * 2 - v.cost * 0.1 - (B.tinfo(v.x, v.y) && B.tinfo(v.x, v.y).hazard ? 9 : 0);
      if (dd < cur && (!best || sc > best.sc)) best = { v, sc };
    }
    return best ? best.v : null;
  }
  // «Обманут»: следующая атака и следующая проверка Восприятия или Проницательности — с помехой (rules.md → «Ключевые слова сборок»).
  function fool(t, by, o = {}) {
    if (!alive(t)) return;
    const st = addStatus(t, "fooled", { k: o.k || 1, when: "end", data: { by: by ? by.id : null, atkUsed: false, chkUsed: false, ...(o.data || {}) } });
    if (st) fx(t, "обманут", "bad");
  }
  B.fool = fool;
  // Прямые линии для рывков: клетки по прямой (8 направлений) на скорость юнита с учётом стоимости местности. Сквозь существ и препятствия не пройти.
  function straightLines(u) {
    const out = [], sp = speedOf(u);
    for (const [dx, dy] of B.DIRS) {
      const path = []; let cost = 0;
      for (let i = 1; i <= sp; i++) {
        const x = u.x + dx * i, y = u.y + dy * i;
        if (!B.inB(x, y) || !B.canPass(u, x, y, {}) || B.occupant(x, y, u)) break;
        cost += B.stepCost(u, x, y); if (cost > sp) break;
        path.push([x, y]); out.push({ end: [x, y], path: path.slice(), cost });
      }
    }
    return out;
  }
  // Рывок с атакой («Рывок с тараном», «Пике», «Рывок мертвеца»): движение по прямой на скорость, затем рукопашная атака подходящим оружием.
  // cfg: name, dt (тип урона оружия), weapon, pred(атака, юнит), need (текст, если оружия нет), noProvoke, extra {n,s}, abil/save/onFail/onOk, afterHit(u, res).
  function charge(cfg) {
    const atkOf = u => { const a = atkFor(u, "melee", cfg.dt, cfg.weapon !== false); return a && (!cfg.pred || cfg.pred(a, u)) ? a : null; };
    const lines = u => {
      const a = atkOf(u); if (!a || speedOf(u) <= 0) return [];
      return straightLines(u).filter(l => enemiesOf(u).some(e => !has(e, "underground") && dist(u, e, l.end[0], l.end[1]) <= (a.reach || 1)));
    };
    return {
      time: "action",
      tgt(u) { const ls = lines(u); return { type: "cell", prompt: `${cfg.name}: выберите, докуда бежать по прямой`, cells: ls.map(l => l.end), kind: "move", lines: ls }; },
      can(u) { if (!atkOf(u)) return cfg.need; if (speedOf(u) <= 0) return "скорость 0"; return lines(u).length ? true : "нет цели на прямой"; },
      async run(u, pk, ctl) {
        const a = atkOf(u); if (!a) return false;
        const line = lines(u).find(l => l.end[0] === pk.cell[0] && l.end[1] === pk.cell[1]); if (!line) return false;
        ctl.commit();
        const mv = await B.moveAlong(u, line.path, { noProvoke: !!cfg.noProvoke });
        u.t.moved += mv.spent;
        if (!alive(u) || u.down || !canAct(u)) return true;
        const ts = B.attackTargets(u, a); if (!ts.length) { log(`${u.name} добегает, но цели рядом нет.`); return true; }
        const tgt = await chooseTarget(u, ts, `${cfg.name}: кого бить?`);
        const extra = cfg.extra ? [{ n: cfg.extra.n, s: cfg.extra.s, b: 0, dt: a.dt, label: cfg.extra.label || cfg.name, critDouble: true }] : null;
        const dc = cfg.abil ? dcOf(u, cfg.abil) : 0;
        const res = await B.doAttack(u, tgt, a, { extra, cancelable: false, onCommit: () => B.commitAttack(u, a, tgt, { free: true }), rider: async r => {
          const t = r.tgt; if (!alive(t) && !t.down) return;
          if (cfg.save) { const sv = await save(t, cfg.save, dc, cfg.name, cfg.tags, u); if (!sv.ok) await cfg.onFail(t, u, sv, r); else if (cfg.onOk) await cfg.onOk(t, u, sv, r); }
          else if (cfg.onHit) await cfg.onHit(t, u, r);
        } });
        if (cfg.afterHit) await cfg.afterHit(u, res);
        return true;
      },
      ai(u) {
        const a = atkOf(u); if (!a) return null;
        let best = null;
        for (const l of lines(u)) {
          const ghost = { ...u, x: l.end[0], y: l.end[1] };
          for (const t of enemiesOf(u)) {
            if (has(t, "underground") || dist(ghost, t) > (a.reach || 1)) continue;
            const sc = B.AI.scoreAttack(ghost, a, t, B.AI.profileOf(u)) + (cfg.extra ? cfg.extra.n * (cfg.extra.s + 1) / 2 : 0) + 2;
            if (!best || sc > best.score) best = { cell: l.end, score: sc };
          }
        }
        return best;
      },
    };
  }
  // Сеть и паутина: спасбросок, провал — опутан (скорость 0, атаки по нему с преимуществом, его — с помехой). Освободиться: действие и проверка Силы или 5 урона по путам.
  function netAbility(cfg) {
    const targets = u => enemiesOf(u).filter(t => t.size <= 2 && !has(t, "underground") && !has(t, "restrained") && dist(u, t) <= cfg.far && !B.lineBlocked(u, t));
    return {
      time: "action",
      tgt(u) { return specUnit(u, `${cfg.name}: на кого?`, targets(u), B.cellsWithin(u, cfg.far), "debuff"); },
      can(u) { return targets(u).length ? true : "нет подходящих целей"; },
      async run(u, pk, ctl) {
        ctl.commit(); const t = pk.unit, dc = dcOf(u, cfg.abil);
        const adv = cfg.near != null && dist(u, t) > cfg.near ? ["издали бросать трудно"] : [];          // «3/9 м»: дальше первого числа цель спасается с преимуществом
        const sv = await B.doSave(t, cfg.save, dc, { label: cfg.name, tags: ["net"], adv, from: u });
        if (!sv.ok) { addStatus(t, "restrained", { k: cfg.turns || Infinity, when: "end", data: { dc, by: u.id, net: { hp: 5, web: !!cfg.web }, web: !!cfg.web } }); log(`${t.name} опутан: ${cfg.web ? "паутина" : "сеть"}.`, "skill"); fx(t, "опутан", "bad"); }
        else if (cfg.slowOnOk) { addStatus(t, "slowed", { k: 1, when: "end", data: { mult: 0.5 } }); fx(t, "замедлен", "bad"); }
        return true;
      },
      ai(u) {
        const ts = targets(u); if (!ts.length) return null;
        const t = ts.sort((a, b) => B.avgDice((B.attacksOf(b)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg) - B.avgDice((B.attacksOf(a)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg))[0];
        return { unit: t, score: 3.5 };
      },
    };
  }
  // Яма, топь: клетка с водой или грязью.
  const inWater = u => { const t = B.tinfo(u.x, u.y); return !!(t && t.wet) || B.terrain(u.x, u.y) === "mud"; };
  const soilHere = () => !!(D.zones[B.S.zone] && D.zones[B.S.zone].soil);
  const bodiesNear = u => (B.S.bodies || []).filter(b => !b.eaten && distCell(u, b.x, b.y) <= 1);
  const weaponAttacks = a => B.attacksOf(a).filter(x => !x.offhand && !x.thrown && x.id !== "torchhit" && !(a.hero && x.id === "fist"));

  /* ================================================================== */
  /*                         ЛЕС ГОБЛИНОВ (11)                          */
  /* ================================================================== */

  /* ----- Гоблин-шаман (9): «Под защитой духов», «Целебный наговор» ----- */
  P["goblin-shaman"] = {
    // «Знаток трав» (решение автора): преимущество и 2–3 штуки при сборе трав и грибов, опознаёт их (battle-env.js, findKnown в index.html); боевых хуков нет          // два шамана рядом не складываются
  };
  const healables = u => live().filter(t => dist(u, t) <= 6 && !t.dead && !t.fled && !has(t, "underground") && !B.lineBlocked(u, t) && (t.hp < t.maxHp || t.down) && (t.side === u.side || t.id === u.id) && (t.id === u.id || B.canSeeUnit(u, t)));          // «которое ты видишь»
  A["goblin-shaman"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Целебный наговор: кого лечить?", healables(u), B.cellsWithin(u, 6), "heal"); },
    can(u) { return healables(u).length ? true : "некого лечить"; },
    async run(u, pk, ctl) {
      const t = pk.unit, bonus = amod(u.abil.wis);
      const ses = B.session(u, { kind: "heal", u, title: "Целебный наговор", sub: `${u.name} → ${t.name}` });
      const r = await ses.dice({ label: `Лечение 1к6${bonus ? " " + sg(bonus) : ""}`, n: 1, s: 6, bonus, heal: true, cancel: true, reroll: B.rerollOptions(u, "heal") });
      if (!r) { ses.close(); return false; }
      ctl.commit();
      const got = B.heal(t, Math.max(0, r.sum + bonus), u);
      await ses.finish({ text: got ? `Восстановлено ${got} ОЗ` : "Лечение не подействовало", heal: true, tgt: t, dmg: got });
      return true;
    },
    ai(u) {
      const ts = healables(u).filter(t => t.down || t.hp <= t.maxHp * 0.7); if (!ts.length) return null;
      const t = ts.sort((a, b) => (a.down ? -1 : 0) - (b.down ? -1 : 0) || a.hp / a.maxHp - b.hp / b.maxHp)[0];
      return { unit: t, score: 3 + (1 - t.hp / t.maxHp) * 4 + (t.down ? 3 : 0) };
    },
  };

  /* ----- Гоблин-ассасин (8): «Нож в спину», «Уход в тень» ----- */
  // Лёгкое оружие — со свойством «Лёгкое» (кинжал; решение автора: ассасин держит максимум два лёгких клинка).
  const lightWeapon = a => a.kind === "melee" && !a.thrown && !a.offhand && a.id !== "fist" && a.id !== "torchhit" && (!a.w || (a.w.props || []).includes("Лёгкое"));          // у героя — только оружие со свойством «Лёгкое» (кинжал); атаки монстров — любые
  P["goblin-assassin"] = {
    attackMods(att, ctx) {
      if (att.cd.stab > 0 || !lightWeapon(ctx.atk)) return;
      const t = ctx.tgt, unaware = ctx.adv.includes("атакует из укрытия") || ctx.adv.includes("цель потеряла вас из виду") || has(t, "blinded") || has(t, "buried");
      if (!unaware) return;
      ctx.extra.push({ n: 1, s: 6, b: 0, dt: ctx.atk.dt, label: "Нож в спину", critDouble: true }); ctx.stab = true;
    },
    attackDone(att, ctx) { if (ctx.stab) { B.setCd(att, "stab", D.stabCd); if (ctx.res.hit) fx(att, "нож в спину", "good"); } },          // «первая атака» — перезарядка идёт и после промаха, и после убийства
  };
  // Клетки для «ухода в тень»: половина скорости; «hideSpot» — рядом укрытие, в котором можно спрятаться.
  const shadowPath = u => { const map = B.pathMap(u, Math.floor(speedOf(u) / 2), {}); return { map, cells: [...map.values()].filter(v => (v.x !== u.x || v.y !== u.y) && B.canStand(u, v.x, v.y)) }; };
  A["goblin-assassin"] = {
    time: "bonus",
    tgt(u) { const sp = shadowPath(u); if (!sp.cells.length) return { type: "self" };          // 09.11: двигаться некуда (окружён, скорость 0) — уходит в тень на месте
      return { type: "cell", prompt: "Уход в тень: куда (половина скорости, без атак по возможности)", cells: sp.cells.map(v => [v.x, v.y]), kind: "move", path: sp.map, optional: true }; },
    can(u) { return true; },          // 09.11: можно и стоя на месте (без перемещения)
    async run(u, pk, ctl) {
      ctl.commit();
      if (pk.cell) { const sp = shadowPath(u), path = B.pathTo(sp.map, pk.cell[0], pk.cell[1]); const r = await B.moveAlong(u, path, { noProvoke: true }); u.t.moved += r.spent; }
      if (alive(u) && !u.down && B.hideSpot(u, { near: true })) await B.hideRoll(u, { seen: true, near: true, cancel: false, toast: false, title: "Уход в тень" });          // укрытие рядом (кусты, деревья, тень); прятаться можно, даже если видели
      else log(`${u.name} уходит в тень, но спрятаться негде.`);
      return true;
    },
    ai(u) {
      if (has(u, "hidden") || !enemiesOf(u).length) return null;
      const sp = shadowPath(u); let best = null;
      for (const v of sp.cells) {
        const ghost = { ...u, x: v.x, y: v.y }; if (!B.hideSpot(ghost, { near: true })) continue;
        const es = enemiesOf(u), sc = Math.min(...es.map(e => dist(e, ghost))) + (B.tinfo(v.x, v.y) && B.tinfo(v.x, v.y).hazard ? -9 : 0);
        if (!best || sc > best.sc) best = { v, sc };
      }
      if (!best) return null;
      const near = enemiesOf(u).filter(e => dist(e, u) <= 1).length;
      return { cell: [best.v.x, best.v.y], score: 2.5 + near * 1.5 };
    },
  };

  /* ----- Гоблин-зверолов (8): «Охотничий глаз», «Ловчая сеть» ----- */
  P["goblin-trapper"] = { trapImmune(u, c) { return c.trap.dc <= 12; } };                 // простые ловушки (Сл не выше 12) не срабатывают; выслеживание вне боя
  A["goblin-trapper"] = netAbility({ name: "Ловчая сеть", abil: "dex", save: "str", near: 2, far: 6, slowOnOk: true, turns: 2 });          // сеть держит не дольше 2 ходов цели (правка автора 02.11)          // успех: скорость вдвое меньше до конца её следующего хода

  /* ----- Главный шаман (8): «Голос старейшины», «Проклятие предков» ----- */
  P["goblin-elder"] = {
    saveAura(a, c) { if (canAct(a) && c.u.id !== a.id && dist(a, c.u) <= 6 && c.ctx.tags.includes("frightened")) c.ctx.adv.push("Голос старейшины"); },
  };
  const curseTargets = u => enemiesOf(u).filter(t => !has(t, "underground") && !has(t, "cursed") && !B.lineBlocked(u, t));
  A["goblin-elder"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Проклятие предков: на кого?", curseTargets(u), B.cellsWithin(u, 12), "debuff"); },
    can(u) { return curseTargets(u).length ? true : "нет подходящих целей"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, dc = dcOf(u, "wis");
      const sv = await B.doSave(t, "wis", dc, { label: "Проклятие предков", tags: ["curse"], from: u });
      if (sv.ok) { fx(t, "устоял", ""); return true; }
      addStatus(t, "cursed", { k: Infinity, data: { dc, by: u.id } }); fx(t, "проклят", "bad"); log(`${t.name} проклят предками.`, "skill");
      B.startConc(u, "goblin-elder", why => {
        const c = has(t, "cursed"); if (c && c.data.by === u.id) removeStatus(t, "cursed");
        B.setCd(u, "goblin-elder", D.essCd["goblin-elder"]); log(`Проклятие на ${t.name} спадает (${why}).`);          // перезарядка идёт после окончания проклятия
      });
      u.conc.target = t.id; u.conc.until = B.S.round + 10; B.setCd(u, "goblin-elder", 999);
      return true;
    },
    state(u) { return u.conc && u.conc.key === "goblin-elder" ? { why: "проклятие ещё действует", cd: 999 } : { cd: D.essCd["goblin-elder"] }; },
    ready(u) { return u.side === "mon" && u.conc && u.conc.key === "goblin-elder" ? false : null; },
    ai(u) {
      const ts = curseTargets(u); if (!ts.length || (u.conc && u.conc.key === "goblin-elder")) return null;
      const dmg = t => Math.max(0, ...B.attacksOf(t).map(a => B.avgDice(a.dmg)));
      return { unit: ts.sort((a, b) => dmg(b) - dmg(a) || b.hp - a.hp)[0], score: 4.5 };
    },
  };

  /* ----- Хобгоблин-громила (8): «Тяжёлая рука», «Сокрушительный замах» ----- */
  P["hobgoblin-brute"] = {
    onHitDealt(att, ctx) {
      if (!ctx.melee || !ctx.res.hit || ctx.atk.dt !== "bludgeon" || !(ctx.atk.w || att.side === "mon")) return;
      const t = ctx.tgt; if (!t.alive || t.down || t.size > 1) return;                      // Средний размер или меньше
      ctx.res.post.push(async () => { if (!alive(t) || t.down) return; const n = await B.push(t, att.x, att.y, 1); if (n) { log(`${att.name} отталкивает ${t.name}.`); fx(t, "отброшен", "bad"); } });
    },
  };
  A["hobgoblin-brute"] = attackRider({ name: "Сокрушительный замах", kind: "melee", dt: "bludgeon", weapon: true, weaponText: "нужно дробящее оружие", abil: "str", save: "str", aiBonus: 3.5,
    onFail: async (t, u, sv, res) => {
      const r = roll(res.crit ? 2 : 1, 8).total; log(`Сокрушительный замах: +${r} урона, ${t.name} сбит с ног.`, "skill");
      await B.applyDamage(u, t, [{ v: r, dt: res.atk.dt, label: "Сокрушительный замах" }], { skill: true });
      if (alive(t) || t.down) { B.knock(t, u); fx(t, "сбит с ног", "bad"); }
    } });

  /* ----- Хобгоблин-метатель (8): «Полная перевязь», «Двойной бросок» ----- */
  // Метание из рюкзака, +1 урона и дальность +3 м реализованы в battle-act.js (atkFrom, heroAttacks); здесь — «Двойной бросок».
  P["hobgoblin-thrower"] = {};
  const throwPair = u => B.throwEntries(u).sort((a, b) => B.avgDice(b.dmg) - B.avgDice(a.dmg)).slice(0, 2);
  const throwTargets = u => { const pair = throwPair(u); return enemiesOf(u).filter(t => !has(t, "underground") && pair.some(a => B.inAttackRange(u, t, a))); };
  A["hobgoblin-thrower"] = {
    time: "action",
    tgt(u) { const ts = throwTargets(u), maxR = Math.max(...throwPair(u).map(a => a.range[1])); return { type: "units", prompt: "Двойной бросок: одна цель (оба броска в неё) или две", units: ts.map(x => x.id), cells: B.cellsWithin(u, maxR), min: 1, max: 2, kind: "attack" }; },
    can(u) { if (throwPair(u).length < 2) return "нужно два метательных оружия"; return throwTargets(u).length ? true : "нет целей"; },
    async run(u, pk, ctl) {
      const pair = throwPair(u); if (pair.length < 2) return false;
      const ts = (pk.units || []).filter(t => alive(t)); if (!ts.length) return false;
      let started = false;
      for (let i = 0; i < 2; i++) {
        let atk = pair[i], t = ts.length > 1 ? ts[i] : ts[0];
        if (!alive(t) && !t.down) {                                                      // цель пала от первого броска — второй летит в новую цель, выбранную в момент броска
          const left = enemiesOf(u).filter(x => !has(x, "underground") && (alive(x) || x.down) && B.inAttackRange(u, x, atk));
          t = left.length ? await chooseTarget(u, left, "Двойной бросок: цель пала — кого теперь?", "attack") : null;
          if (!t) { log(`${u.name}: цель уже пала, бросок пропадает.`); continue; }
        }
        if (!B.inAttackRange(u, t, atk)) { const other = pair[1 - i]; if (other && !other.used && B.inAttackRange(u, t, other)) atk = other; else { log(`${u.name}: до ${t.name} не добросить.`); continue; } }
        atk.used = true;
        const r = await B.doAttack(u, t, atk, { cancelable: !started, onCommit: () => { B.commitAttack(u, atk, t, { free: true }); if (!started) { started = true; ctl.commit(); } } });
        if (r.cancelled) return false;
        if (!alive(u) || u.down) break;
      }
      return started;
    },
    ai(u) {
      const pair = throwPair(u), ts = throwTargets(u); if (pair.length < 2 || !ts.length) return null;
      const pr = B.AI.profileOf(u), best = ts.map(t => ({ t, s: pair.reduce((a, k) => a + (B.inAttackRange(u, t, k) ? B.AI.scoreAttack(u, k, t, pr) : 0), 0) })).sort((a, b) => b.s - a.s)[0];
      return { units: [best.t], score: best.s * 0.6 + 1 };
    },
  };

  /* ----- Хобгоблин-загонщик (8): «Длинная рука», «Подгонять» ----- */
  P["hobgoblin-driver"] = {};                                                            // досягаемость кнута и цепа +1,5 м — в battle-act.js (longArm)
  // Куда лучше всего встать союзнику (в пределах cells), чтобы потом ударить: ИИ-выбор клетки.
  function bestSpot(a, cells) {
    const AI = B.AI, pr = AI.profileOf(a), atks = weaponAttacks(a), ox = a.x, oy = a.y; let best = null;
    for (const c of [{ x: ox, y: oy, cost: 0 }, ...cells].filter(c => !has(a, "frightened") || !B.frightenOK || B.frightenOK(a, c.x, c.y))) {          // испуганный не подходит к тому, кого боится
      a.x = c.x; a.y = c.y; let sc = -c.cost * 0.05;
      for (const atk of atks) for (const t of B.attackTargets(a, atk)) sc = Math.max(sc, AI.scoreAttack(a, atk, t, pr) - c.cost * 0.05);
      if (!best || sc > best.sc) best = { c, sc };
    }
    a.x = ox; a.y = oy;
    return best;
  }
  const drivable = u => alliesOf(u).filter(a => canAct(a) && a.t && a.t.react > 0 && dist(u, a) <= 6 && !has(a, "underground") && weaponAttacks(a).length);
  A["hobgoblin-driver"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Подгонять: кого?", drivable(u), B.cellsWithin(u, 6), "help"); },
    can(u) { return drivable(u).length ? true : "некого подгонять (нужен союзник с реакцией и оружием)"; },
    async run(u, pk, ctl) {
      const a = pk.unit; ctl.commit();
      log(`${u.name} подгоняет ${a.name}!`, "skill"); const g = ui(); if (g) g.banner(`${u.name} подгоняет ${a.name}!`);
      const budget = Math.floor(speedOf(a) / 2);
      if (budget > 0) {                                                                   // 1) перемещение на половину скорости (обычное, с атаками по возможности)
        const map = B.pathMap(a, budget, {}), cells = new Map();
        for (const [k, v] of map) if ((v.x !== a.x || v.y !== a.y) && B.canStand(a, v.x, v.y)) cells.set(k, v);
        let dest = null;
        if (cells.size) {
          if (manual(a)) { const ch = await B.UI.pickMove({ unit: a, cells, standCost: 0, budget }); if (ch && !ch.stay && ch.x != null) dest = ch; }
          else { const b = bestSpot(a, [...cells.values()]); if (b && (b.c.x !== a.x || b.c.y !== a.y)) dest = b.c; }
        }
        if (dest) await B.moveAlong(a, dest.path || B.pathTo(map, dest.x, dest.y));          // игрок мог проложить путь точками
      }
      if (!alive(a) || a.down || !canAct(a) || !(a.t.react > 0)) return true;           // 2) реакцией — одна атака оружием
      const atks = weaponAttacks(a).filter(x => B.attackTargets(a, x).length);
      if (!atks.length) { log(`${a.name} не дотягивается до врагов.`); return true; }
      let atk = atks[0];
      if (manual(a) && atks.length > 1) { const ch = await B.UI.choose({ title: `${a.name}: чем бить?`, options: atks.map(x => ({ id: x.id, label: x.n })) }); if (ch) atk = atks.find(x => x.id === ch) || atk; }
      const tgt = await chooseTarget(a, B.attackTargets(a, atk), `${a.name}: кого бить?`);
      a.t.react = 0;
      await B.doAttack(a, tgt, atk, { reaction: true, cancelable: false, onCommit: () => { if (a.hero) B.commitAttack(a, atk, tgt, { free: true }); } });
      return true;
    },
    ai(u) {
      let best = null;
      for (const a of drivable(u)) {
        const map = B.pathMap(a, Math.floor(speedOf(a) / 2), {}), cells = [...map.values()].filter(v => (v.x !== a.x || v.y !== a.y) && B.canStand(a, v.x, v.y)), b = bestSpot(a, cells);
        if (b && b.sc > 0 && (!best || b.sc > best.sc)) best = { a, sc: b.sc };
      }
      return best ? { unit: best.a, score: 2.5 + best.sc * 0.5 } : null;
    },
  };

  /* ----- Хобгоблин-щитоносец (8): «Живая стена», «Принять удар» ----- */
  // «Живая стена»: половинное укрытие союзникам позади — в B.wallCover (battle-ext.js), учтено в КД и в спасбросках Ловкости.
  P["hobgoblin-shield"] = {
    async redirectAlly(a, c) {
      const eb = ESSENCES["hobgoblin-shield"].active;
      if (!canAct(a) || !(a.t.react > 0) || dist(a, c.tgt) > 1) return null;
      if (a.side === "hero") {
        if (a.mp < eb.mana || a.cd["hobgoblin-shield"] > 0) return null;
        if (!(await B.promptReaction({ unit: a, title: "Принять удар", text: `${c.att.name} атакует ${c.tgt.name}. Принять удар на себя? (${eb.mana} маны)` }))) return null;
        B.setMp(a, a.mp - eb.mana); B.setCd(a, "hobgoblin-shield", D.essCd["hobgoblin-shield"]);
      } else { if (a.cd["hobgoblin-shield"] > 0) return null; B.setCd(a, "hobgoblin-shield", D.essCd["hobgoblin-shield"] || 2); }
      a.t.react = 0;
      log(`${a.name} принимает удар вместо ${c.tgt.name}!`, "skill"); const g = ui(); if (g) g.banner(`${a.name} принимает удар!`);
      if (B.hasTowerShield(a)) c.o.reduce = { dice: "1к6", label: "ростовой щит" };
      return a;
    },
  };
  A["hobgoblin-shield"] = { time: "reaction", reaction: true, ai() { return null; }, tgt() { return { type: "self" }; }, run: async () => false };

  /* ----- Король гоблинов (7): «Пока король жив», «Боевой рёв» ----- */
  P["goblin-king"] = {
    immuneAura(k, c) { return c.id === "frightened" && canAct(k) && c.u.id !== k.id && dist(k, c.u) <= 12 && !B.lineBlocked(k, c.u); },
    attackAura(k, c) { if (canAct(k) && c.att.id !== k.id && dist(k, c.att) <= 12 && !B.lineBlocked(k, c.att) && !c.ctx.mods.some(m => m.l === "Пока король жив")) c.ctx.mods.push({ l: "Пока король жив", v: 1 }); },          // два короля не складываются
  };
  const roarPool = u => live().filter(o => o.id !== u.id && dist(u, o) <= 6 && !o.dead && !has(o, "underground"));
  A["goblin-king"] = {
    time: "bonus",
    tgt(u) { return { type: "units", prompt: "Боевой рёв: выберите существ в 9 м (враги пугаются, союзники получают временные ОЗ)", units: roarPool(u).map(x => x.id), cells: cellsAround(u, 6), min: 1, max: 9, kind: "area" }; },
    can(u) { return roarPool(u).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      const ts = (pk.units || []).filter(t => alive(t)); if (!ts.length) return false;
      ctl.commit(); const g = ui(); if (g) g.banner(`${u.name}: Боевой рёв!`);
      const dc = dcOf(u, "cha");
      const foes = ts.filter(t => t.side !== u.side), fsv = foes.length ? await B.massSave(foes, "wis", dc, { label: "Боевой рёв", title: "Боевой рёв", tags: ["frightened"], from: u }) : [];
      for (const t of ts) {
        if (t.side === u.side) { const r = roll(1, 6).total; if (r > (t.temp || 0)) { t.temp = r; t.tempSrc = "roar"; } addStatus(t, "roar", { k: Infinity, data: durEnd(u, 1) }); log(`${t.name}: ${r} временных ОЗ.`, "good"); fx(t, `+${r} врем. ОЗ`, "good"); }
        else { const sv = fsv[foes.indexOf(t)]; if (!sv.ok) { if (addStatus(t, "frightened", { k: Infinity, data: { by: u.id, ...durEnd(u, 1) } })) fx(t, "испуган", "bad"); } }
      }
      return true;
    },
    ai(u) {
      const pool = roarPool(u), foes = pool.filter(t => t.side !== u.side), friends = pool.filter(t => t.side === u.side && !t.down);
      if (!foes.length) return null;
      return { units: pool.filter(t => !t.down || t.side !== u.side), score: 1.5 + foes.length * 2 + friends.length * 0.8 };
    },
  };

  /* ----- Гоблин-подрывник (8→7): «Свои не горят», «Самодельная бомба» ----- */
  // Сфера радиусом 3 м = 2 клетки вокруг центра. Огонь по рою паучат уничтожает его.
  const BOMB_R = 2;
  const bombVictims = (cx, cy) => live().filter(x => !has(x, "underground") && distCell(x, cx, cy) <= BOMB_R);
  async function bombRoll(u, title) {
    const bonus = B.hookSum(u, "abilityDmg", { dt: "fire" });
    const ses = B.session(u, { kind: "damage", u, title, sub: `${u.name}: 3к6 огнём${bonus ? ` ${sg(bonus)}` : ""}` });
    const r = await ses.dice({ label: `Урон 3к6${bonus ? " " + sg(bonus) : ""}`, n: 3, s: 6, bonus, dt: "fire", cancel: false, reroll: B.rerollOptions(u, "damage", { melee: false }) });
    const total = r.sum + bonus; await ses.finish({ text: `${total} урона огнём`, anim: "fire", dmg: total, tgt: u });
    return total;
  }
  // Взрыв: cx, cy — центр, inHands — взорвалась в руках подрывника (он получает полный урон без спасброска).
  async function bombBlast(u, cx, cy, inHands) {
    const g = ui(); if (g) g.banner(inHands ? `${u.name}: бомба рвётся в руках!` : `${u.name}: бомба!`);
    { const gb = ui(); if (gb && gb.fxBoom) gb.fxBoom(cx, cy, 2); }
    log(inHands ? `${u.name}: бомба взрывается в руках!` : `Самодельная бомба взрывается в клетке ${cx + 1}:${cy + 1}.`, "skill");
    const total = await bombRoll(u, "Самодельная бомба"), dc = dcOf(u, "dex");
    const cells = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= BOMB_R) cells.push([x, y]);
    if (B.fireAtCells) B.fireAtCells(cells);
    if (B.blastCells) { const bc = []; for (let yy = cy - 2; yy <= cy + 2; yy++) for (let xx = cx - 2; xx <= cx + 2; xx++) if (B.inB(xx, yy) && Math.max(Math.abs(xx - cx), Math.abs(yy - cy)) <= 2) bc.push([xx, yy]); B.blastCells(bc, total, "fire", u); }          // взрыв ломает камни и кристаллы
    for (const t of bombVictims(cx, cy)) {
      if (inHands && t.id === u.id) { await B.applyDamage(u, t, [{ v: total, dt: "fire", label: "Бомба в руках" }], { skill: true }); continue; }          // себе — полный урон без спасброска
      const sv = await save(t, "dex", dc, "Самодельная бомба", ["fire"], { x: cx, y: cy, size: 1, id: "blast" });
      await B.applyDamage(u, t, [{ v: sv.ok ? Math.floor(total / 2) : total, dt: "fire", label: "Бомба" }], { skill: true });
      if (!sv.ok && (alive(t) || t.down) && t.id !== u.id) { B.knock(t, u); fx(t, "сбит с ног", "bad"); }
      else if (!sv.ok && t.id === u.id && alive(t)) { B.knock(t, u); }
    }
  }
  P["goblin-bomber"] = {
    abilityDmg(u, c) { return c.dt === "fire" ? 2 : 0; },                                // «Урон огнём от твоих способностей и бомб +2»
    async hitTaken(u, c) { if (c.fused && c.res.hit) { removeStatus(u, "fuse"); await bombBlast(u, u.x, u.y, true); } },          // любое попадание по подрывнику с горящим фитилём
  };
  const bombCenters = () => { const out = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) out.push([x, y]); return out; };
  A["goblin-bomber"] = {
    time: "action",
    state(u) { return has(u, "fuse") ? { label: "Бросить бомбу", mana: 0, cd: 1, note: "фитиль горит" } : { label: "Поджечь фитиль", mana: bonusMana("goblin-bomber"), cd: 0, note: "затем бросок в свой следующий ход" }; },
    ready(u) { return has(u, "fuse") ? B.timeOK(u, "action") : null; },
    tgt(u) { return has(u, "fuse") ? { type: "cell", prompt: "Самодельная бомба: центр взрыва (радиус 3 м)", cells: bombCenters(u), kind: "trap", radius: BOMB_R } : { type: "self" }; },
    can() { return true; },
    async run(u, pk, ctl) {
      ctl.commit();
      if (!has(u, "fuse")) { addStatus(u, "fuse", { k: Infinity }); log(`${u.name} поджигает фитиль самодельной бомбы.`, "skill"); fx(u, "фитиль горит", "bad"); return true; }
      // бросок: сначала к20 — на 1–2 бомба рвётся в руках
      const ses = B.session(u, { kind: "check", u, title: "Нестабильная смесь", sub: `${u.name}: на 1–2 бомба рвётся в руках` });
      const r = await ses.d20({ label: "к20: на 1–2 бомба рвётся в руках", mods: [], adv: [], dis: [], vs: null, reroll: B.rerollOptions(u, "check"), cancel: false });
      const boom = r.nat <= 2;
      await ses.finish({ text: boom ? "Фитиль не выдержал!" : "Бомба летит", save: true, ok: !boom });
      removeStatus(u, "fuse");
      if (boom) await bombBlast(u, u.x, u.y, true); else await bombBlast(u, pk.cell[0], pk.cell[1], false);
      return true;
    },
    ai(u) {
      if (!has(u, "fuse")) { const es = enemiesOf(u).filter(e => dist(e, u) <= 6); return es.length ? { score: 2.5 + es.length * 0.5 } : null; }
      let best = null;
      for (const [x, y] of bombCenters(u)) {
        const vs = bombVictims(x, y), foes = vs.filter(t => t.side !== u.side), mine = vs.filter(t => t.side === u.side);
        const sc = foes.length * 3 + foes.filter(t => t.hp < t.maxHp / 2).length - mine.length * 4;
        if (foes.length && (!best || sc > best.score)) best = { cell: [x, y], score: sc };
      }
      return best && best.score >= 2 ? best : null;
    },
  };

  /* ----- Гоблин-вор (7): «Лёгкие ноги» и «Жадность», «Срезать кошель» ----- */
  const lootNames = ["ration", "potion", "torch"];
  const thiefRun = u => { u.flags.thief = true; };          // украл: дальше решает ИИ (battle-ai.js `shouldFlee`): ОЗ > 50 % — остаётся красть ещё, ≤ 50 % — бежит к краю и уходит на следующем ходу (автор 03.11)
  P["goblin-thief"] = {
    speedBonus() { return 1; },                                                          // «Лёгкие ноги»: скорость +1,5 м
    // «Жадность»: в начале хода рядом лежит выпавшее оружие — спасбросок Мудрости Сл 12, провал: всё перемещение и действие уходят на то, чтобы это схватить.
    async turnStartAsync(u) {
      if (!canAct(u)) return;
      const items = B.S.drops.filter(w => w.kind === "weapon" && !w.holder && distCell(u, w.x, w.y) <= 2);
      if (!items.length) return;
      const sv = await B.doSave(u, "wis", 12, { label: "Жадность" });
      if (sv.ok) return;
      log(`${u.name}: жадность берёт верх!`, "bad"); fx(u, "жадность", "bad");
      const w = items.sort((a, b) => distCell(u, a.x, a.y) - distCell(u, b.x, b.y))[0], map = B.pathMap(u, u.t.move, {});
      let best = null;
      for (const v of map.values()) { if (!B.canStand(u, v.x, v.y) && !(v.x === u.x && v.y === u.y)) continue; const dd = Math.max(Math.abs(v.x - w.x), Math.abs(v.y - w.y)); if (!best || dd < best.dd || (dd === best.dd && v.cost < best.v.cost)) best = { v, dd }; }
      if (best && (best.v.x !== u.x || best.v.y !== u.y)) await B.moveAlong(u, B.pathTo(map, best.v.x, best.v.y));
      u.t.move = 0; u.t.action = 0;
      if (alive(u) && !u.down && distCell(u, w.x, w.y) <= 1) { w.holder = u.id; w.x = u.x; w.y = u.y; log(`${u.name} хватает ${((typeof itemOf === "function" && itemOf(w.item)) || { name: "оружие" }).name.toLowerCase()}.`, "skill"); if (u.side === "mon" && !u.summon) thiefRun(u); }
    },
  };
  A["goblin-thief"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Срезать кошель: у кого?", within(u, 1), cellsAround(u, 1), "debuff"); },
    can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit;
      const sv = await save(t, "dex", dcOf(u, "dex"), "Срезать кошель", ["steal"], u);
      if (sv.ok) { fx(t, "не вышло", ""); log(`${u.name} пытается срезать кошель у ${t.name}, но не выходит.`); return true; }
      // добыча (правка автора 02.11): у героя — оружие из руки (кроме щитов и перчаток) или один незакреплённый предмет из рюкзака (зелье, паёк, факел);
      // монстр-вор берёт оружие, если оно есть, и сразу удирает («Срезал и бежит»); у монстров предметов нет
      let got = null;
      if (t.hero) {
        const c = t.hero, hand = [["main", !t.disarmed], ["off", !t.disarmedOff]].filter(([sl, free]) => free && c.equip[sl] && !c.equip[sl].broken).map(([sl]) => [sl, itemOf(c.equip[sl])])
          .filter(([, it]) => it && it.kindOf === "weapon" && it.group !== "shield" && !["tower-shield", "gloves"].includes(it.id));
        const opts = (c.bag || []).filter(e => e.t === "g" && lootNames.includes(e.id));
        if (hand.length && (u.side === "mon" || !opts.length || B.rnd(2) === 0)) {
          const [sl, it] = hand.find(([s]) => s === "main") || hand[0];
          B.S.drops.push({ kind: "weapon", hero: c.id, slot: sl, item: c.equip[sl], x: u.x, y: u.y, holder: u.id });
          if (sl === "off") t.disarmedOff = true; else t.disarmed = true;
          got = it.name.toLowerCase();
        } else if (opts.length) { const e = opts[B.rnd(opts.length)]; if (takeGear(c, e.id, 1)) { got = GEAR[e.id].name.toLowerCase(); (u.loot ||= []).push({ id: e.id, from: c.id }); } }
      }
      if (got && u.side === "mon" && !u.summon) thiefRun(u);
      log(got ? `${u.name} срезает у ${t.name}: ${got}!` : `${u.name} ловко шарит по ${t.name}, но брать нечего.`, "skill"); fx(u, got ? "украл" : "пусто", got ? "good" : "");
      await stepMove(u, Math.floor(speedOf(u) / 2), { prompt: "Срезать кошель: куда отскочить (половина скорости, без атак по возможности)", auto: cells => farthestSpot(u, cells) });
      return true;
    },
    ai(u) { const ts = within(u, 1); if (!ts.length) return null; return { unit: ts[0], score: 3 }; },
  };

  /* ================================================================== */
  /*                         ВОЛЧЬЯ ЧАЩА (11)                           */
  /* ================================================================== */

  /* ----- Рогатый заяц (9): «Петляет», «Рывок с тараном» ----- */
  P["horned-hare"] = {
    // после рукопашной атаки, перед которой пробежал по прямой не меньше 6 м (4 клетки), можно отскочить на 3 м (2 клетки) без атак по возможности
    attackDone(u, c) {
      if (!c.melee || !u.t || u.t.straight < 4 || B.S.curId !== u.id) return;                   // бег перед атакой — в свой ход, не атака по возможности в чужой
      u.t.straight = 0; u.t.sdir = null;
      c.res.post.push(async () => {
        if (!alive(u) || u.down) return;
        const ok = await stepMove(u, 2, { prompt: "Петляет: отскочить на 3 м (без атак по возможности)", auto: cells => farthestSpot(u, cells), free: true });
        if (ok) log(`${u.name} петляет и отскакивает.`, "skill");
      });
    },
  };
  A["horned-hare"] = charge({ name: "Рывок с тараном", dt: "pierce", need: "нужно колющее оружие (копьё, пика)", noProvoke: false, extra: { n: 1, s: 6, label: "Таран" }, abil: "dex", save: "con", tags: ["bleed"],
    onFail: async (t, u) => { addStatus(t, "bleeding", { k: 10, when: "end", src: u.id, data: { dice: "1к4" } }); log(`${t.name} истекает кровью.`, "skill"); fx(t, "кровотечение", "bad"); } });

  /* ----- Болотная жаба (9): «Скользкая кожа», «Липкий язык» ----- */
  P["swamp-toad"] = {
    checkMods(u, c) { if (c.tags.includes("grapple")) c.adv.push("Скользкая кожа"); if (c.skill === "stealth" && inWater(u)) c.mods.push({ l: "Скрытность в топи", v: 1 }); },
    saveMods(u, c) { if (c.tags.includes("grapple")) c.adv.push("Скользкая кожа"); },
  };
  const tongueTargets = u => enemiesOf(u).filter(t => t.size <= 1 && !has(t, "underground") && !has(t, "grappled") && dist(u, t) <= 3 && !B.lineBlocked(u, t));
  A["swamp-toad"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Липкий язык: кого притянуть?", tongueTargets(u), B.cellsWithin(u, 3), "attack"); },
    can(u) { return tongueTargets(u).length ? true : "нет подходящих целей"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, dc = dcOf(u, "dex");
      const sv = await save(t, "str", dc, "Липкий язык", ["grapple"], u);
      if (sv.ok) return true;
      if (dist(u, t) > 1) await B.pullAdjacent(t, u);
      if (alive(t) && dist(u, t) <= 1) { addStatus(t, "grappled", { k: Infinity, data: { by: u.id, dc } }); log(`${u.name} притягивает ${t.name} языком.`, "skill"); fx(t, "схвачен", "bad"); }
      else log(`${t.name} не удаётся притянуть вплотную.`);
      return true;
    },
    ai(u) { const ts = tongueTargets(u).filter(t => dist(u, t) > 1); if (!ts.length) return null; return { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 3.5 }; },
  };

  /* ----- Потайной землекоп (9): «Ямокоп», «Нырок под землю» ----- */
  P.burrower = {
    passivePerception() { return -5; },                                                  // плохое зрение: помеха на пассивное Восприятие
    checkMods(u, c) { if (c.skill === "perception") c.dis.push("плохое зрение"); },
    attackMods(att, ctx) { if (has(att, "emerged")) { ctx.adv.push("вынырнул из-под земли"); ctx.consume.push([att, "emerged"]); } },
    // Вынырнуть в начале своего хода: клетка в пределах 4,5 м (3 клетки), первая атака — с преимуществом
    async turnStartAsync(u) {
      if (!has(u, "underground")) return;
      removeStatus(u, "underground");
      const cells = B.cellsWithin(u, 3).filter(([x, y]) => B.canStand(u, x, y) && !(B.tinfo(x, y) && B.tinfo(x, y).hazard));
      let dest = null;
      if (cells.length) {
        if (manual(u)) { const ch = await B.UI.pickCell({ prompt: "Вынырнуть: выберите клетку в 4,5 м", cells, kind: "move" }); if (Array.isArray(ch)) dest = ch; }
        if (!dest) {
          const es = enemiesOf(u).filter(e => !has(e, "underground"));
          dest = es.length ? cells.map(c => ({ c, dd: Math.min(...es.map(e => dist(e, { ...u, x: c[0], y: c[1] }))) })).sort((a, b) => a.dd - b.dd)[0].c : cells[0];
        }
      }
      if (dest && (dest[0] !== u.x || dest[1] !== u.y)) await B.teleport(u, dest[0], dest[1]);
      u.t.move = speedOf(u);
      addStatus(u, "emerged", { k: 0, when: "end" }); log(`${u.name} выныривает из-под земли.`, "skill"); fx(u, "вынырнул", "good");          // k: 0 — преимущество только в этот ход
    },
  };
  A.burrower = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { if (speedOf(u) <= 0) return "скорость 0: схвачен или опутан"; return soilHere() ? true : "здесь нет рыхлого грунта"; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "underground", { k: Infinity }); log(`${u.name} закапывается.`, "skill"); fx(u, "под землёй", "good"); return true; },
    ai(u) {
      if (!soilHere() || !enemiesOf(u).length) return null;
      const near = enemiesOf(u).filter(e => dist(e, u) <= 2).length;
      return u.hp < u.maxHp * 0.6 || near >= 2 ? { score: 3 } : null;
    },
  };

  /* ----- Ворона (9): «Налёт», «В глаза» ----- */
  P.crow = {
    noProvoke(u) { return !!(u.t && u.t.meleeAttacked); },                               // после рукопашной атаки отход не провоцирует
    attackMods(att, ctx) { if (ctx.melee && has(att, "eyepeck")) { ctx.consume.push([att, "eyepeck"]); ctx.eyepeck = true; } },
    onHitDealt(att, ctx) { if (ctx.eyepeck && ctx.res.hit && (ctx.tgt.alive || ctx.tgt.down)) { if (addStatus(ctx.tgt, "dazzled", { k: 1, when: "end" })) fx(ctx.tgt, "клюнули в глаза", "bad"); } },
  };
  A.crow = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { if (has(u, "eyepeck")) return "уже готов"; return B.attacksOf(u).some(a => a.kind === "melee") ? true : "нужна атака ближнего боя"; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "eyepeck", { k: 0, when: "end" }); fx(u, "клюв наготове", "good"); return true; },          // «следующая рукопашная атака в этот ход»
    ai(u) { if (has(u, "eyepeck") || !enemiesOf(u).length || u.t.action < 1) return null; return { score: 3 }; },
  };

  /* ----- Матёрый волк (8): «Хватка стаи», «Сбить с ног» ----- */
  P["dire-wolf"] = { attackMods(att, ctx) { if (alliesOf(att).some(a => canAct(a) && dist(a, ctx.tgt) <= 1)) ctx.adv.push("Хватка стаи"); } };
  // «Укус в ноги» (правка автора 02.11): провал — 2 хода цели каждые 2 пройденные клетки проверка Телосложения, провал — 1к4 (в moveAlong, статус hamstrung)
  A["dire-wolf"] = attackRider({ name: "Укус в ноги", kind: "melee", abil: "str", save: "str", tags: [], aiBonus: 3,
    onFail: async (t, u) => { addStatus(t, "hamstrung", { k: 2, when: "end", src: u.id, data: { by: u.id, dc: dcOf(u, "str"), cells: 0 } }); log(`${u.name} прокусывает ноги ${t.name}: каждые 2 клетки пути — проверка Телосложения.`, "skill"); fx(t, "укус в ноги", "bad"); } });

  /* ----- Паук-сетепряд (8): «Паучья хватка», «Паутина» ----- */
  P["web-spider"] = { immune(u, c) { return c.id === "restrained" && !!(c.data && c.data.web); } };          // паутина не сковывает; лазание по стенам — вне боя
  A["web-spider"] = netAbility({ name: "Паутина", abil: "dex", save: "dex", far: 6, web: true });

  /* ----- Волколак (7): «Стая вокруг», «Зов луны» ----- */
  P.werewolf = {
    dmgOut(u) { return Math.min(3, alliesOf(u).filter(a => !a.down && dist(a, u) <= 2).length); },          // +1 за каждого союзника в 3 м, не больше +3
    dmgAura(a, c) { return !a.down && c.src.id !== a.id && dist(a, c.src) <= 6 ? 1 : 0; },                    // союзники в 9 м бьют сильнее
  };
  A.werewolf = {
    time: "action",
    tgt() { return { type: "self" }; },
    can(u) { return B.freeCellsNear(u, 6, TMP(u)).length ? true : "некуда позвать волков"; },
    async run(u, pk, ctl) {
      ctl.commit(); const n = roll(1, 3).total;
      log(`${u.name} воет: на зов приходят волки (${n}).`, "skill"); const g = ui(); if (g) g.banner(`${u.name} воет — на зов бегут волки!`);
      B.spawnWolves(u, n); return true;
    },
    ai(u) { return enemiesOf(u).length ? { score: 6 } : null; },
  };

  /* ----- Крот-исполин (7): «Чует шаги», «Сотрясение» ----- */
  // Чувство вибрации 18 м, плохое зрение (3 м) и страх яркого света — через essenceTraits (battle-core.js) и attackCtx.
  P["giant-mole"] = { noSurprise(u) { return enemiesOf(u).some(e => !B.isFlying(e)); },
    // 09.11: «Под землёй» (особенность вида) — закапывается действием (ИИ: battle-ai.js, moleDig), в начале своего хода выныривает в 4,5 м, первая атака с преимуществом
    attackMods(att, ctx) { if (has(att, "emerged")) { ctx.adv.push("вынырнул из-под земли"); ctx.consume.push([att, "emerged"]); } },
    async turnStartAsync(u) { if (has(u, "underground") && P.burrower) await P.burrower.turnStartAsync(u); } };          // существо на земле в 18 м (всё поле) не застанет врасплох: засада не отнимает у крота первый ход
  A["giant-mole"] = saveArea({ name: "Сотрясение", radius: 3, side: "all", ground: true, abil: "str", save: "dex", dmg: "3к6", dt: "bludgeon", half: true, anim: "blunt", tags: ["prone"],
    onFail: async (t, u) => { B.knock(t, u); addStatus(t, "slowed", { k: 1, when: "end", data: { mult: 0.5 } }); fx(t, "сбит с ног", "bad"); } });

  /* ----- Болотный клык (7) -----
     Эссенция: пассивка «Удар из маскировки» (атака по возможности из маскировки +5 и шанс кровотечения) и активка «Слиться с топью» (невидимость после трёх ходов без движения).
     Особенности самого монстра (P["body:swamp-fang"]): «Из-под воды» и уход под воду в топи, «Мёртвая хватка» — атака, раз за бой (решение автора 27.10: это особенность вида, не навык эссенции). */
  P["swamp-fang"] = {
    attackMods(att, ctx) {
      if (!(ctx.o && ctx.o.reaction)) return;                                                // только атака по возможности (враг отходит от тебя)
      if (!has(att, "hidden")) return;                                                       // только из маскировки: скрыт или невидим
      ctx.mods.push({ l: "Удар из маскировки", v: 5 }); ctx.ambushBleed = true;
    },
    async afterAttack(u, c) {
      if (!c.ambushBleed || !c.res || !c.res.hit || !c.tgt || c.tgt.isObj || c.tgt.side === u.side || !alive(c.tgt) || (B.noBlood && B.noBlood(c.tgt))) return;
      const sv = await B.doSave(c.tgt, "con", dcOf(u, "str"), { label: `кровотечение (${u.name})` });
      if (!sv.ok) { addStatus(c.tgt, "bleeding", { k: 3, when: "end", src: u.id }); log(`${c.tgt.name} истекает кровью (3 хода).`, "skill"); fx(c.tgt, "кровотечение", "bad"); }
    },
  };
  A["swamp-fang"] = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { const h = has(u, "hidden"); if (h && h.data.invis) return "уже невидим"; return (u.still || 0) >= 3 ? true : `нужно простоять три хода без движения (сейчас ${u.still || 0})`; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "hidden", { k: Infinity, data: { invis: true, swampStill: true } }); fx(u, "слился с топью", "good"); log(`${u.name} сливается с топью и становится невидимым.`, "skill"); return true; },
    ai(u) { return (u.still || 0) >= 3 && !has(u, "hidden") && enemiesOf(u).length ? { score: 3 } : null; },
  };
  P["body:swamp-fang"] = {
    attackMods(att, ctx) {
      if (has(att, "emerged")) { ctx.adv.push("атака с тыла"); ctx.consume.push([att, "emerged"]); }
      const f = has(att, "firstblood"); if (f) { ctx.consume.push([att, "firstblood"]); if (inWater(att)) ctx.adv.push("Из-под воды"); }
      if (ctx.atk && ctx.atk.n === "Мёртвая хватка") ctx.extra.push({ n: 2, s: 6, b: 0, dt: ctx.atk.dt, label: "Мёртвая хватка", critDouble: true });
    },
    async afterAttack(u, c) {
      if (!c.atk || c.atk.n !== "Мёртвая хватка") return;
      (u.used ||= {})["atk:" + c.atk.id] = true;                                              // раз за бой
      const t = c.tgt; if (!c.res || !c.res.hit || !t || t.isObj || t.side === u.side || !(alive(t) || t.down) || !alive(t)) return;
      const dc = dcOf(u, "str"), sv = await B.doSave(t, "str", dc, { label: "Мёртвая хватка", tags: ["grapple"] });
      if (!sv.ok) { addStatus(t, "grappled", { k: Infinity, data: { by: u.id, dc, skill: "athletics", dmg: "1к6", dt: c.atk.dt, tick: "holder" } }); log(`${u.name} вцепляется в ${t.name} мёртвой хваткой.`, "skill"); fx(t, "схвачен", "bad"); }
    },
    // Решение автора: в бою в топи клык каждый ход уходит под воду и выныривает у цели с тыла (дальше от остальных героев и ближе к их краю поля), если никого не держит
    async turnStartAsync(u) {
      if (!B.S.bog || u.side !== "mon" || live().some(o => has(o, "grappled") && has(o, "grappled").data.by === u.id)) return;
      const es = enemiesOf(u).filter(e => !e.down && !has(e, "underground")); if (!es.length) return;
      const best = [];
      for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) {
        if (!B.canStand(u, x, y) || !(B.tinfo(x, y) && B.tinfo(x, y).bog)) continue;
        const near = es.filter(e => B.distAt(e, { ...u, x, y }, x, y) <= 1 || dist(e, { ...u, x, y }) <= 1); if (!near.length) continue;
        const t = near[0], others = es.filter(e => e !== t);
        const behind = (y + 0) - t.y;                                                                                             // «тыл» героев — нижний край поля
        const sc = behind * 2 + (others.length ? Math.min(...others.map(o => dist(o, { ...u, x, y }))) : 0) + (t.hp < t.maxHp ? 0.5 : 0);
        best.push({ x, y, sc });
      }
      if (!best.length) return;
      best.sort((a, b) => b.sc - a.sc); const d = best[0];
      if (d.x === u.x && d.y === u.y) return;
      log(`${u.name} уходит под воду и выныривает с тыла.`, "skill"); fx(u, "из топи", "good");
      await B.teleport(u, d.x, d.y); u.t.move = speedOf(u);
      addStatus(u, "emerged", { k: 0, when: "end" });
    },
  };

  /* ----- Паучиха-матка (7): «Мать роя», «Рой паучат» ----- */
  P["spider-queen"] = {
    attackMods(att, ctx) { const t = ctx.tgt, web = has(t, "restrained"); if ((web && web.data.web) || B.zonesAt(t, "swarm").some(z => z.owner === att.id)) ctx.adv.push("Мать роя"); },
  };
  const cubeAnchors = u => { const out = []; for (let y = 0; y < B.H - 1; y++) for (let x = 0; x < B.W - 1; x++) if (distCell(u, x, y) <= 6) out.push([x, y]); return out; };
  A["spider-queen"] = {
    time: "action",
    tgt(u) { return { type: "cube", prompt: "Рой паучат: выберите куб 2×2 клетки", anchors: cubeAnchors(u), size: 2, kind: "area", okLabel: "Выпустить рой" }; },
    can() { return true; },
    async run(u, pk, ctl) {
      ctl.commit(); const [ax, ay] = pk.cell;
      B.addZone({ kind: "swarm", owner: u.id, cells: [[ax, ay], [ax + 1, ay], [ax, ay + 1], [ax + 1, ay + 1]], until: B.S.round + 10, dc: dcOf(u, "con") });
      log(`${u.name} выпускает рой паучат.`, "skill"); const g = ui(); if (g) g.fxCube(ax, ay, 2);
      return true;
    },
    ai(u) {
      let best = null;
      for (const [x, y] of cubeAnchors(u)) {
        const inCube = o => footprint(o).some(([fx2, fy2]) => fx2 >= x && fx2 < x + 2 && fy2 >= y && fy2 < y + 2);
        const foes = enemiesOf(u).filter(inCube).length, mine = alliesOf(u).filter(inCube).length + (inCube(u) ? 1 : 0);
        const sc = foes * 3 - mine * 4; if (sc > 0 && (!best || sc > best.score)) best = { cell: [x, y], score: sc };
      }
      return best;
    },
  };

  /* ----- Чернокрыл (7): «Вожак стаи», «Пике» ----- */
  P.blackwing = {
    onHitDealt(att, ctx) {
      if (!ctx.res.hit || !(ctx.tgt.alive || ctx.tgt.down)) return;
      const key = B.S.round + ":" + B.S.curId; if (att.flags.packTurn === key) return; att.flags.packTurn = key;          // раз в ход — в любой, в том числе в чужой
      addStatus(ctx.tgt, "packmark", { k: Infinity, data: { by: att.id, endAtStartOf: att.id } }); fx(ctx.tgt, "метка вожака", "bad");
    },
  };
  A.blackwing = charge({ name: "Пике", dt: "pierce", need: "нужно колющее оружие ближнего боя (копьё, рапира)", noProvoke: true, extra: { n: 2, s: 6, label: "Пике" },
    afterHit: async (u, res) => { if (res && res.ctx && res.ctx.adv.includes("атакует из укрытия") && alive(u) && !u.down) { u.t.action = 1; log(`${u.name} бьёт из скрытности — ещё одно действие!`, "skill"); fx(u, "ещё действие", "good"); } } });

  /* ================================================================== */
  /*                     МОГИЛЬНИК БЕЛОЙ ПЫЛИ (13)                      */
  /* ================================================================== */

  /* ----- Серая тень (9): «Тень в тени», «Растворение» ----- */
  const shadowSpot = u => (B.S.dark && !B.brightAt(u)) || B.terrain(u.x, u.y) === "fog";          // тусклый свет, тьма или туман; яркий свет (факел, костёр, кристалл) — нет
  P["grey-shade"] = {
    actions(u) {
      const hid = has(u, "hidden"), foesNear = enemiesOf(u).some(e => canAct(e) && dist(e, u) <= 1), bon = B.timeOK(u, "bonus");
      return [{ id: "shadowhide", cat: "skill", label: "Спрятаться в тени", ico: "hide", sub: "доп. действие · в тени или тумане укрытие не нужно", time: "bonus",
        enabled: bon && shadowSpot(u) && !hid && !foesNear, why: !bon ? "доп. действие потрачено" : !shadowSpot(u) ? "здесь не тень и не туман" : hid ? "уже скрыт" : "враг рядом",
        run: async () => !!(await B.hideRoll(u, { time: "bonus", anywhere: true, cancel: true, title: "Тень в тени" })) }];
    },
    async aiBonus(u) {
      if (!B.timeOK(u, "bonus") || has(u, "hidden") || !shadowSpot(u) || enemiesOf(u).some(e => canAct(e) && dist(e, u) <= 1) || !enemiesOf(u).length) return;
      await B.hideRoll(u, { time: "bonus", anywhere: true, cancel: false, toast: false, title: "Тень в тени" });
    },
  };
  A["grey-shade"] = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { const h = has(u, "hidden"); return h && h.data.invis ? "уже невидим" : true; },
    async run(u, pk, ctl) { ctl.commit(); const was = has(u, "hidden"); addStatus(u, "hidden", { k: Infinity, data: { invis: true, endAtStartOf: u.id, was: !!was && !was.data.invis } }); fx(u, "невидим", "good"); log(`${u.name} растворяется в воздухе.`, "skill"); return true; },          // was: до этого уже прятался — обычная скрытность переживёт невидимость
    ai(u) { return !has(u, "hidden") && enemiesOf(u).length ? { score: 3 } : null; },
  };

  /* ----- Морок (9): «Ложный образ», «Морок» ----- */
  P.morok = { onMissedBy(tgt, c) { fool(c.att, tgt); } };
  const illusionCells = u => { const out = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (distCell(u, x, y) <= 6 && B.canStand(TMP(u), x, y)) out.push([x, y]); return out; };
  A.morok = {
    time: "action",
    tgt(u) { return { type: "cell", prompt: "Морок: где появится иллюзия (предмет, звук или существо до Среднего)?", cells: illusionCells(u), kind: "trap" }; },
    can(u) { return illusionCells(u).length ? true : "некуда"; },
    async run(u, pk, ctl) {
      ctl.commit(); const [x, y] = pk.cell, dc = dcOf(u, "cha"), pt = { x, y, size: 1, id: "ill" };
      B.S.objs.push({ id: "ill" + B.rnd(1e6), kind: "illusion", x, y, owner: u.side, by: u.id, until: B.S.round + 10, dc, seen: [] });
      log(`${u.name} создаёт морок.`, "skill"); const g = ui(); if (g) { g.refresh(); g.banner(`${u.name} создаёт иллюзию`); }
      for (const t of enemiesOf(u)) await B.illusionCheck(t);                            // кто видит иллюзию — проверка Проницательности против Сл; остальные — когда увидят впервые (см. battle-ext.js)
      return true;
    },
    ai(u) {
      const es = enemiesOf(u).filter(e => !has(e, "underground")); if (!es.length) return null;
      let best = null;
      for (const c of illusionCells(u)) { const pt = { x: c[0], y: c[1], size: 1, id: "ill" }; const n = es.filter(e => !B.lineBlocked(e, pt) && !has(e, "fooled")).length; const sc = n * 2 - dist(u, { x: c[0], y: c[1], size: 1 }) * 0.1; if (n && (!best || sc > best.score)) best = { cell: c, score: sc }; }
      return best;
    },
  };

  /* ----- Шептун (8): «Шёпот в ухо», «Чужой голос» ----- */
  P.whisperer = {
    attackMods(att, ctx) { if (has(ctx.tgt, "fooled")) ctx.extra.push({ n: 1, s: 4, b: 0, dt: ctx.atk.dt, label: "Шёпот в ухо", critDouble: true }); },          // от обманутого можно прятаться без укрытия — в B.hideSpot
  };
  const lureTargets = u => enemiesOf(u).filter(t => !has(t, "underground") && !has(t, "lured"));
  A.whisperer = {
    time: "action",
    tgt(u) { return specUnit(u, "Чужой голос: чей разум обмануть?", lureTargets(u), B.cellsWithin(u, 12), "debuff"); },
    can(u) { return lureTargets(u).length ? true : "нет подходящих целей"; },
    async run(u, pk, ctl) {
      const t = pk.unit;
      const cells = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (B.canStand(t, x, y) && !(B.tinfo(x, y) && B.tinfo(x, y).obstacle)) cells.push([x, y]);
      let to = null;
      if (manual(u)) { const ch = await B.UI.pickCell({ prompt: `Чужой голос: куда ${t.name} пойдёт на зов?`, cells, kind: "move" }); if (!Array.isArray(ch)) return false; to = ch; }
      else {                                                                             // ИИ: зовёт подальше от своих, лучше на опасную клетку
        const mine = alliesOf(u).concat([u]);
        to = cells.map(c => ({ c, sc: Math.min(...mine.map(m => distCell(m, c[0], c[1]))) * 1.5 + ((B.tinfo(c[0], c[1]) || {}).hazard ? 4 : 0) + (B.S.objs.some(o => o.kind === "trap" && o.owner === u.side && o.x === c[0] && o.y === c[1]) ? 4 : 0) })).sort((a, b) => b.sc - a.sc)[0].c;
      }
      ctl.commit(); const dc = dcOf(u, "cha");
      const sv = await save(t, "wis", dc, "Чужой голос", ["charm"], u);
      if (!sv.ok) { fool(t, u, { k: 10 }); addStatus(t, "lured", { k: 10, when: "end", data: { to, dc, by: u.id } }); log(`${t.name} слышит чужой голос и идёт на зов.`, "skill"); fx(t, "манит голос", "bad"); }
      return true;
    },
    ai(u) { const ts = lureTargets(u).filter(t => !has(t, "fooled")); if (!ts.length) return null; return { unit: ts.sort((a, b) => b.hp - a.hp)[0], score: 3 }; },
  };

  /* ----- Зеркальный мертвец (8): «Кто из нас?», «Отражение» ----- */
  P["mirror-dead"] = {
    redirect(tgt, c) {
      const ds = B.doublesOf(tgt).filter(d => dist(d, tgt) <= 6); if (!ds.length) return null;
      const r = roll(1, 6).total; log(`${c.att.name} бросает к6 против ${tgt.name}: ${r}.`);
      if (r > 2) return null;
      log(`Атака уходит в двойника!`, "skill"); fx(tgt, "в двойника", "good");
      return ds.sort((a, b) => dist(c.att, a) - dist(c.att, b))[0];
    },
  };
  A["mirror-dead"] = {
    time: "bonus",
    tgt(u) { return { type: "cell", prompt: "Отражение: где появится двойник (рядом)?", cells: B.freeCellsNear(u, 1, TMP(u)).map(c => [c[0], c[1]]), kind: "trap" }; },
    can(u) { if (B.doublesOf(u).some(d => !d.bell)) return "двойник уже есть"; return B.freeCellsNear(u, 1, TMP(u)).length ? true : "некуда поставить двойника"; },
    async run(u, pk, ctl) { ctl.commit(); B.makeDouble(u, pk.cell); return true; },
    ai(u) {
      if (B.doublesOf(u).some(d => !d.bell) || !enemiesOf(u).length) return null;
      const cs = B.freeCellsNear(u, 1, TMP(u)); if (!cs.length) return null;
      const es = enemiesOf(u), c = cs.sort((a, b) => Math.min(...es.map(e => distCell(e, a[0], a[1]))) - Math.min(...es.map(e => distCell(e, b[0], b[1]))))[0];
      return { cell: [c[0], c[1]], score: 4 };
    },
  };

  /* ----- Безликий звонарь (7): «Подмена», «Колокол теней» ----- */
  P["faceless-ringer"] = {
    async reactHit(tgt, c) {
      const ds = B.doublesOf(tgt).filter(d => dist(d, tgt) <= 6);
      if (!ds.length || !canAct(tgt) || !(tgt.t.react > 0) || tgt.flags.swapRound === B.S.round) return false;          // раз в раунд реакцией
      if (manual(tgt) && !(await B.promptReaction({ unit: tgt, title: "Подмена", text: `${c.att.name} попадает по вам. Поменяться местами с двойником, и пусть удар примет он?` }))) return false;
      const dbl = ds.sort((a, b) => dist(c.att, a) - dist(c.att, b))[0];
      tgt.t.react = 0; tgt.flags.swapRound = B.S.round;
      const px = tgt.x, py = tgt.y; tgt.x = dbl.x; tgt.y = dbl.y; dbl.x = px; dbl.y = py;
      log(`${tgt.name} меняется местами с двойником: удар попадает в иллюзию.`, "skill"); fool(c.att, tgt);
      B.vanish(dbl, "принимает удар и рассеивается");
      await B.terrainEnter(tgt);                                                         // новая клетка — её местность (костёр, ловушка) действует
      return "swap";
    },
    doubleAttacked(owner, c) { fool(c.att, owner); },                                    // кто атаковал двойника — обманут
  };
  A["faceless-ringer"] = {
    time: "action", blindOK: true,          // звонит и до того, как увидел героев (туман часовни)
    tgt() { return { type: "self" }; },
    can(u) { return B.freeCellsNear(u, 1, TMP(u)).length ? true : "некуда поставить двойников"; },
    async run(u, pk, ctl) {
      ctl.commit(); let n = 0;
      const grp = (u.bellSeq = (u.bellSeq || 0) + 1);                                       // номер звона: отдача — когда исчезает последний двойник именно этого звона
      for (let i = 0; i < 2; i++) { const cs = B.freeCellsNear(u, 1, TMP(u)); if (!cs.length) break; B.makeDouble(u, [cs[0][0], cs[0][1]], { bell: grp }); n++; }
      if (n) (u.bellLeft ||= {})[grp] = n;
      log(`${u.name}: звон колокола — двойников ${n}!`, "skill"); const g = ui(); if (g) g.banner(`${u.name}: Колокол теней!`);
      if (n && alive(u) && !u.down) await B.hideRoll(u, { anywhere: true, seen: true, cancel: false, toast: false, title: "Колокол теней" });          // сразу пытается спрятаться, даже без укрытия
      return true;
    },
    ai(u) { return enemiesOf(u).length && !B.doublesOf(u).length ? { score: 40 } : null; },          // 09.11: раньше оценка 4 всегда проигрывала удару — звонарь не звонил вовсе; теперь звонит, когда двойников нет (перезарядка 6)
  };

  /* ----- Пыльный ползун (9): «Упорство мертвеца», «Горсть пыли» ----- */
  P["dust-crawler"] = {
    async beforeZero(u, c) {                                                             // раз за бой; не работает против излучения и критов
      const o = c.o || {}; if (u.flags.deadwill || o.crit || o.dt === "radiant") return false;
      u.flags.deadwill = true;                                                           // раз за бой — спасбросок, а не успешное спасение: отметка до броска
      const sv = await save(u, "con", 5 + (o.taken || c.left), "Упорство мертвеца");
      if (!sv.ok) return false;
      log(`${u.name}: упорство мертвеца — остаётся на ногах!`, "good"); fx(u, "упорство мертвеца", "good"); return true;
    },
  };
  A["dust-crawler"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Горсть пыли: кому в глаза?", within(u, 1), cellsAround(u, 1), "debuff"); },
    can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; const sv = await save(t, "dex", dcOf(u, "dex"), "Горсть пыли", ["blind"], u); if (!sv.ok) { addStatus(t, "blinded", { k: 1, when: "end" }); fx(t, "ослеплён", "bad"); } return true; },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "blinded")); return ts.length ? { unit: ts[0], score: 3 } : null; },
  };

  /* ----- Костяная гончая (9): «По следу», «Загон» ----- */
  P["bone-hound"] = {};                                                                  // выслеживание — вне боя; чутьё на раненых — отметка на поле (battle-ui.js)
  const houndTargets = u => live().filter(t => t.id !== u.id && !t.dead && !has(t, "underground") && !B.lineBlocked(u, t));
  function houndStep(u, t) {
    const map = B.pathMap(u, Math.floor(speedOf(u) / 2), {});
    const cells = [...map.values()].filter(v => (v.x !== u.x || v.y !== u.y) && B.canStand(u, v.x, v.y));
    let best = null;
    for (const v of cells) { const dd = dist(t, { ...u, x: v.x, y: v.y }); if (!best || dd < best.dd || (dd === best.dd && v.cost < best.v.cost)) best = { v, dd }; }
    return best && best.dd < dist(u, t) ? { map, v: best.v } : null;
  }
  A["bone-hound"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Загон: к кому метнуться?", houndTargets(u).filter(t => houndStep(u, t)), B.cellsWithin(u, 12), "attack"); },
    can(u) { return houndTargets(u).some(t => houndStep(u, t)) ? true : "некуда сближаться"; },
    async run(u, pk, ctl) {
      const st = houndStep(u, pk.unit); if (!st) return false;
      ctl.commit(); const r = await B.moveAlong(u, B.pathTo(st.map, st.v.x, st.v.y), { noProvoke: true }); u.t.moved += r.spent; return true;
    },
    ai(u) {
      const es = enemiesOf(u).filter(e => !has(e, "underground") && dist(e, u) > 1 && houndStep(u, e)); if (!es.length) return null;
      return { unit: es.sort((a, b) => dist(u, a) - dist(u, b))[0], score: 3 };
    },
  };

  /* ----- Могильщик (8): «Глубокая яма», «Похоронить заживо» ----- */
  P.gravedigger = {};                                                                    // «Глубокая яма»: цена подъёма — B.standCost, кто сбил — B.knock
  const buryTargets = u => within(u, 1).filter(t => t.size <= 1 && !has(t, "buried"));
  A.gravedigger = {
    time: "action",
    tgt(u) { return specUnit(u, "Похоронить заживо: кого засыпать?", buryTargets(u), cellsAround(u, 1), "attack"); },
    can(u) { return buryTargets(u).length ? true : "никого подходящего рядом"; },
    async run(u, pk, ctl) {
      const t = pk.unit;
      const r = await B.contest(u, "athletics", t, B.bestDef(t), { title: "Похоронить заживо", cancel: true, onCommit: () => ctl.commit(), labelA: `засыпать: ${t.name}` });
      if (!r) return false;
      if (r.win) { addStatus(t, "buried", { k: 1, when: "end", data: { dc: r.a.total + 1, by: u.id } }); log(`${u.name} засыпает ${t.name} землёй.`, "skill"); fx(t, "засыпан", "bad"); }
      else fx(t, "устоял", "");
      return true;
    },
    ai(u) { const ts = buryTargets(u); return ts.length ? { unit: ts.sort((a, b) => B.avgDice((B.attacksOf(b)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg) - B.avgDice((B.attacksOf(a)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg))[0], score: 3 } : null; },
  };

  /* ----- Чумной толстяк (8): «Гнилая кровь», «Облако гнили» ----- */
  P["plague-fat"] = {
    async hitTaken(u, c) {                                                               // раз в ход (чей угодно), когда попадают рукопашной атакой
      const turnKey = B.S.round + ":" + B.S.curId;
      if (!c.melee || !c.res.hit || !(u.alive || u.down) || u.flags.rotTurn === turnKey) return;
      u.flags.rotTurn = turnKey;
      const sv = await save(c.att, "con", 10, "Гнилая кровь", ["poison"]);
      if (!sv.ok && alive(c.att)) { addStatus(c.att, "poisoned", { k: 1, when: "end" }); fx(c.att, "отравлен", "bad"); }
    },
  };
  A["plague-fat"] = saveArea({ name: "Облако гнили", radius: 2, side: "all", abil: "con", save: "con", dmg: "1к6", dt: "poison", half: true, anim: "poison", tags: ["poison"],
    onFail: async t => { addStatus(t, "poisoned", { k: 1, when: "end" }); fx(t, "отравлен", "bad"); } });

  /* ----- Пепельный дух (8): «Летучий прах», «Рассыпаться пеплом» ----- */
  P["ash-spirit"] = { passThrough: true };                                               // сквозь клетки других существ; падение вреда не наносит (падений в бою нет)
  const ashCells = u => { const out = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if ((x !== u.x || y !== u.y) && distCell(u, x, y) <= 6 && B.canStand(u, x, y) && !B.lineBlocked(u, { x, y, size: 1, id: "pt" })) out.push([x, y]); return out; };
  A["ash-spirit"] = {
    time: "action",
    tgt(u) { return { type: "cell", prompt: "Рассыпаться пеплом: где собраться (9 м, видимая клетка)?", cells: ashCells(u), kind: "move", radius: 1 }; },
    can(u) { return ashCells(u).length ? true : "некуда"; },
    async run(u, pk, ctl) {
      ctl.commit(); const [x, y] = pk.cell;
      log(`${u.name} рассыпается пеплом.`, "skill"); await B.teleport(u, x, y);
      if (!alive(u) || u.down) return true;
      const vs = live().filter(o => o.id !== u.id && !has(o, "underground") && dist(u, o) <= 1);
      if (!vs.length) return true;
      const bonus = B.hookSum(u, "abilityDmg", { dt: "fire" });
      const ses = B.session(u, { kind: "damage", u, title: "Рассыпаться пеплом", sub: `${u.name}: 1к6 огнём` });
      const r = await ses.dice({ label: `Урон 1к6${bonus ? " " + sg(bonus) : ""}`, n: 1, s: 6, bonus, dt: "fire", cancel: false, reroll: B.rerollOptions(u, "damage", {}) });
      const total = r.sum + bonus; await ses.finish({ text: `${total} урона огнём`, anim: "fire", dmg: total, tgt: vs[0] });
      const dc = dcOf(u, "dex");
      for (const t of vs) { const sv = await save(t, "dex", dc, "Рассыпаться пеплом", ["fire"], u); await B.applyDamage(u, t, [{ v: sv.ok ? Math.floor(total / 2) : total, dt: "fire", label: "Пепел" }], { skill: true }); }
      return true;
    },
    ai(u) {
      let best = null;
      for (const [x, y] of ashCells(u)) {
        const ghost = { ...u, x, y }, foes = enemiesOf(u).filter(e => dist(ghost, e) <= 1), mine = alliesOf(u).filter(a => dist(ghost, a) <= 1);
        const sc = foes.length * 2.5 - mine.length * 3 - ((B.tinfo(x, y) || {}).hazard ? 9 : 0) + (foes.length ? 0 : -9);
        if (foes.length && (!best || sc > best.score)) best = { cell: [x, y], score: sc };
      }
      return best && best.score > 1 ? best : null;
    },
  };

  /* ----- Костяной рыцарь (7): «Латы из костей», «Рывок мертвеца» ----- */
  P["bone-knight"] = {
    dmgFlat(u, c) {                                                                      // немагическое оружие: колющий и рубящий урон меньше на 2 (один раз на удар)
      if ((c.dt !== "pierce" && c.dt !== "slash") || !c.o || !(c.o.ctx || c.o.weapon) || c.memo.knight) return 0;
      c.memo.knight = 1; return -2;
    },
  };
  const SWORDS = ["sword", "greatsword", "shortsword", "longsword"];
  A["bone-knight"] = charge({ name: "Рывок мертвеца", dt: null, need: "нужен меч", noProvoke: true, pred: (a, u) => (u && u.side === "mon" && !u.hero) || SWORDS.includes(a.w ? a.w.id : a.id), extra: { n: 2, s: 6, label: "Рывок мертвеца" }, abil: "str", save: "str", tags: ["prone"],
    onFail: async (t, u) => { if (alive(t) || t.down) { await B.push(t, u.x, u.y, 2); B.knock(t, u); log(`${t.name} отброшен и сбит с ног.`, "skill"); fx(t, "отброшен", "bad"); } } });

  /* ----- Трупоед (7): «Пожиратель», «Парализующий укус» ----- */
  async function gnaw(u, o = {}) {
    const bs = bodiesNear(u); if (!bs.length) return false;
    const ses = B.session(u, { kind: "heal", u, title: "Пожиратель", sub: `${u.name} вгрызается в ${bs[0].name}` });
    const r = await ses.dice({ label: "Лечение 1к8", n: 1, s: 8, bonus: 0, heal: true, cancel: !!o.cancel, reroll: B.rerollOptions(u, "heal") });
    if (!r) { ses.close(); return false; }
    B.spendTime(u, "bonus"); bs[0].eaten = true;
    const got = B.heal(u, r.sum, u);
    await ses.finish({ text: got ? `Восстановлено ${got} ОЗ` : "Раны не затянулись", heal: true, tgt: u, dmg: got });
    return true;
  }
  P["corpse-eater"] = {
    actions(u) {
      const bs = bodiesNear(u), bon = B.timeOK(u, "bonus");
      return [{ id: "gnaw", cat: "skill", label: "Пожрать павшего", ico: "heart", sub: "доп. действие · 1к8 ОЗ, с одного тела один раз", time: "bonus", enabled: bon && bs.length > 0, why: !bon ? "доп. действие потрачено" : "нет павшего рядом", run: () => gnaw(u, { cancel: true }) }];
    },
    async aiBonus(u) { if (B.timeOK(u, "bonus") && bodiesNear(u).length && u.hp <= u.maxHp - 3) await gnaw(u); },
  };
  A["corpse-eater"] = attackRider({ name: "Парализующий укус", kind: "melee", abil: "con", save: "con", tags: ["paralysis"], extra: { n: 1, s: 6 }, aiBonus: 4,
    onFail: async (t, u) => { if (addStatus(t, "paralyzed", { k: 10, when: "end", data: { dc: dcOf(u, "con"), abil: "con", by: u.id } })) { log(`${t.name} парализован!`, "skill"); fx(t, "парализован", "bad"); } } });

  /* ----- Пепельник (7): «Тлеющее тело», «Белая пыль» ----- */
  P["ash-wraith"] = {
    async auraTurnStart(a, u) {                                                          // начинающий ход в 1,5 м от пепельника получает 1к4 огнём
      if (!canAct(a) || dist(a, u) > 1) return;
      const r = roll(1, 4).total + B.hookSum(a, "abilityDmg", { dt: "fire" }); log(`${u.name} обжигается о тлеющее тело ${a.name}: ${r}.`);
      await B.applyDamage(a, u, [{ v: r, dt: "fire", label: "Тлеющее тело" }], {});
    },
  };
  A["ash-wraith"] = {
    time: "action",
    tgt() { return { type: "self" }; },
    can(u) { return (B.S.zones || []).some(z => z.kind === "dust" && z.owner === u.id) ? "пыль уже висит" : true; },
    async run(u, pk, ctl) {
      ctl.commit(); B.addZone({ kind: "dust", owner: u.id, follow: u.id, radius: 3, until: B.S.round + 10, dc: dcOf(u, "con") });
      log(`${u.name} поднимает белую пыль.`, "skill"); const g = ui(); if (g) g.banner(`${u.name}: Белая пыль!`);
      return true;
    },
    ai(u) { const es = enemiesOf(u).filter(e => dist(e, u) <= 6); return es.length && !(B.S.zones || []).some(z => z.kind === "dust" && z.owner === u.id) ? { score: 3 } : null; },
  };

  /* ===== Звон (3 этаж; решения автора 27.10) =====
     B.noise(u, n, why) — монстр или событие в бою поднимает шум; шкала общая с картой (f3Noise в index.html). Дошла до 20 — на поле приходит Хранитель Тишины (B.summonKeeper). */
  B.NOISE_BY_CLS = { 9: 1, 8: 2, 7: 4, 6: 7 };
  B.noise = function (u, n, why) {
    const S = B.S; if (!S || (S.floor || 1) < 3 || !(n > 0)) return;
    log(`${u.name}: звон! ${why || ""} (шум +${n})`, "skill"); fx(u, "звон", "bad");
    if (typeof f3Noise === "function") f3Noise(n, `${u.name}${why ? ": " + why : ""}`);
  };
  B.summonKeeper = function () {
    const S = B.S; if (!S) return null;
    const idx = S.units.filter(x => x.side === "mon").length, k = B.monUnit("silence-keeper", idx), tmp = { size: k.size, w: k.w, h: k.h, side: "mon", id: "tmpkeeper" };
    const cells = []; for (let y = 0; y < Math.min(3, B.H); y++) for (let x = 0; x < B.W; x++) if (B.canStand(k, x, y) && !live().some(o => o.x === x && o.y === y)) cells.push([x, y]);
    const c = cells.length ? cells[Math.floor(cells.length / 2)] : (B.freeCellsNear({ x: Math.floor(B.W / 2), y: 0, size: 1, side: "mon", id: "x" }, 4, tmp)[0] || [0, 0]);
    k.x = c[0]; k.y = c[1]; k.startCell = [k.x, k.y];
    if (S.ev && Array.isArray(S.ev.list)) S.ev.list.push("silence-keeper");
    B.addUnit(k, S.order[S.turn]);
    log("Из тишины выходит Хранитель Тишины: шум Звона созвал его.", "bad"); const g = ui(); if (g) { g.banner("Приходит Хранитель Тишины!"); g.fxText(k, "приходит", "bad"); }
    return k;
  };
  // Хранитель Тишины: ослабев (< 40 % ОЗ), за 3 своих хода не убитый — звонит (+7 шума); счёт идёт заново.
  P["body:silence-keeper"] = {
    turnEnd(u) {
      if (u.hp * 100 >= u.maxHp * 40 || !alive(u)) { if (u.flags) u.flags.keeperT = 0; return; }
      u.flags = u.flags || {}; u.flags.keeperT = (u.flags.keeperT || 0) + 1;
      if (u.flags.keeperT >= 3) { u.flags.keeperT = 0; B.noise(u, B.NOISE_BY_CLS[6], "ослабевший хранитель звонит"); }
    },
  };

  /* ===== свет и стартовые состояния ===== */
  const prevInit = B.initUnit;
  B.initUnit = function (u) {
    if (prevInit) prevInit(u);
    if (u.ref === "swamp-fang") addStatus(u, "firstblood", { k: Infinity });               // особенность вида: первая атака в бою из воды — с преимуществом (у героя с эссенцией её нет)
    if (u.ess.includes("ash-wraith")) addStatus(u, "lit", { k: Infinity });               // светится тусклым светом на 3 м
  };


  /* ===================== Кристальный разлом (элементали, черновик campaign/drafts.md) ===================== */
  const ELEM = { fire: { dt: "fire", ru: "огонь" }, water: { dt: "cold", ru: "вода" }, lightning: { dt: "lightning", ru: "молния" }, wind: { dt: "thunder", ru: "ветер" }, earth: { dt: "bludgeon", ru: "камень" } };
  const ELEM_IDS = Object.keys(ELEM);
  const ignite = (t, src) => { if (has(t, "wet") || has(t, "burning")) return false; addStatus(t, "burning", { k: Infinity, data: { by: src ? src.id : null } }); fx(t, "горит", "bad"); return true; };
  const makeWet = t => { addStatus(t, "wet", { k: 1, when: "end" }); fx(t, "промок", ""); removeStatusSafe(t, "burning"); };
  const removeStatusSafe = (t, id) => { if (has(t, id)) removeStatus(t, id); };
  const turnKey = () => B.S.round + ":" + B.S.curId;
  const waterAt = u => { const t = B.tinfo(u.x, u.y); return !!(t && t.wet) || B.terrain(u.x, u.y) === "mud"; };
  const nearFire = u => {
    const S = B.S;
    for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) { const t = B.tinfo(x, y); if (t && t.hazard === "fire" && distCell(u, x, y) <= 2) return true; }
    if (S.torch && S.torchBy) { const h = B.byId(S.torchBy); if (h && dist(u, h) <= 2) return true; }
    return live().some(o => has(o, "burning") && dist(u, o) <= 1);
  };

  /* Капля (9) */
  P.drop = { defendMods(t, ctx) { if (ctx.o && ctx.o.reaction && ctx.melee) ctx.dis.push("Текучесть"); } };
  A.drop = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Обливание: на кого?", within(u, 1), cellsAround(u, 1), "debuff"); },
    can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, sv = await save(t, "dex", dcOf(u, "con"), "Обливание");
      if (!sv.ok) {
        makeWet(t); const S = B.S;
        if (S.torch && !S.torchFixed && S.torchBy === t.id) { S.torch = false; log(`Факел ${t.name} гаснет.`, "bad"); if (ui()) ui().refresh(); }          // горящий факел гаснет
      }
      return true;
    },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "wet")); return ts.length ? { unit: ts.sort((a, b) => (B.S.torchBy === b.id) - (B.S.torchBy === a.id))[0], score: 3 } : null; },
  };

  /* Пыльный вихрь (9) */
  P["dust-whirl"] = { defendMods(t, ctx) { if (!ctx.melee && t.t && t.t.moved >= 2) ctx.dis.push("Сквозняк"); } };
  const gustLine = (u, t) => { const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y), out = []; for (let k = 1; k <= 3; k++) out.push([u.x + dx * k, u.y + dy * k]); return out; };
  const gustVictims = (u, t) => { const cells = gustLine(u, t); return enemiesOf(u).filter(e => e.size <= 1 && !has(e, "underground") && footprint(e).some(([fx0, fy0]) => cells.some(([cx, cy]) => cx === fx0 && cy === fy0))); };
  A["dust-whirl"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Порыв: в какую сторону?", within(u, 3).filter(e => e.size <= 1), cellsAround(u, 3), "attack"); },
    can(u) { return within(u, 3).some(e => e.size <= 1) ? true : "никого на линии"; },
    async run(u, pk, ctl) {
      ctl.commit(); const cells = gustLine(u, pk.unit), vs = gustVictims(u, pk.unit), dc = dcOf(u, "dex");
      for (const [cx, cy] of cells) if (B.S.cells[cy] && B.S.cells[cy][cx] === "fire") B.S.cells[cy][cx] = null;          // гасит открытое пламя
      if (ui()) ui().banner(`${u.name}: Порыв!`);
      for (const t of vs) { const sv = await save(t, "str", dc, "Порыв", [], u); if (!sv.ok && alive(t)) await B.push(t, u.x, u.y, 2); }
      return true;
    },
    ai(u) { const ts = within(u, 3).filter(e => e.size <= 1); if (!ts.length) return null; const best = ts.map(t => ({ t, n: gustVictims(u, t).length })).sort((a, b) => b.n - a.n)[0]; return { unit: best.t, score: 2.5 + best.n }; },
  };

  /* Магмовый пёс (8) */
  P["magma-hound"] = { attackMods(att, ctx) { if (nearFire(att)) ctx.mods.push({ l: "Жаролюб", v: 1 }); } };
  A["magma-hound"] = attackRider({ name: "Огненный укус", kind: "melee", abil: "con", save: "con", extra: { n: 1, s: 6, dt: "fire", label: "Огненный укус" }, aiBonus: 3,
    onFail: async (t, u) => { ignite(t, u); } });

  /* Кристаллоид (8) */
  P.crystalloid = { dmgFlat(u, c) { return c.dt === "fire" || c.dt === "radiant" ? -2 : 0; } };
  A.crystalloid = saveArea({ name: "Вспышка граней", radius: 2, side: "enemies", abil: "con", save: "con", tags: ["blind"],
    onFail: async t => { addStatus(t, "blinded", { k: 1, when: "end" }); fx(t, "ослеплён", "bad"); } });

  /* Озёрный дух (8) */
  P["lake-spirit"] = {
    attackMods(att, ctx) { if (ctx.melee && att.flags.iceTurn !== turnKey() && ctx.atk && !ctx.atk.thrown) ctx.atk.dt = "cold"; },
    onHitDealt(att, c) {
      if (!c.melee || att.flags.iceTurn === turnKey() || !c.res.hit || c.res.hit === false) return;
      att.flags.iceTurn = turnKey(); const t = c.tgt; if (!t || !(alive(t) || t.down)) return;
      addStatus(t, "slowed", { k: 1, when: "end", data: { add: -2 } }); fx(t, "холод", "bad");
    },
  };
  const grabTargets = u => within(u, 6).filter(t => !has(t, "restrained") && !B.lineBlocked(u, t));
  A["lake-spirit"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Ледяная хватка: на кого?", grabTargets(u), B.cellsWithin(u, 6), "debuff"); },
    can(u) { return grabTargets(u).length ? true : "никого в 9 м"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, dc = dcOf(u, "wis");
      const sv = await B.doSave(t, "str", dc, { label: "Ледяная хватка", dis: has(t, "wet") ? ["промок"] : [], from: u });
      const d = roll(1, 6).total, v = sv.ok ? Math.floor(d / 2) : d;
      await B.applyDamage(u, t, [{ v, dt: "cold", label: "Ледяная хватка" }], { skill: true });
      if (!sv.ok && (alive(t) || t.down)) { addStatus(t, "restrained", { k: Infinity, data: durEnd(t, 1) }); fx(t, "вмёрз", "bad"); }
      return true;
    },
    ai(u) { const ts = grabTargets(u); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 3 } : null; },
  };

  /* Магмовый голем (7) */
  P["magma-golem"] = {
    async hitTaken(u, c) {
      if (!c.melee || !c.res.hit || !c.atk || !(c.atk.dt === "slash" || c.atk.dt === "pierce") || !alive(c.att)) return;
      await B.applyDamage(u, c.att, [{ v: roll(1, 4).total, dt: "fire", label: "Брызги лавы" }], {});
    },
  };
  A["magma-golem"] = saveArea({ name: "Извержение", radius: 2, side: "enemies", abil: "con", save: "dex", dmg: "3к6", dt: "fire", half: true, anim: "fire",
    onFail: async (t, u) => { ignite(t, u); } });

  /* Глубинный змей (7) */
  P["deep-serpent"] = {
    speedBonus(u) { const tt = B.tinfo(u.x, u.y); let b = tt && tt.deep ? 2 : waterAt(u) ? 0 : -2; if (has(u, "coiled")) b -= Math.floor(Math.max(u.speedC, u.flyC) / 2); return b; },
    attackMods(att, ctx) {
      const c = has(att, "coiled"); if (!c || !ctx.atk || ctx.atk.thrown) return;
      ctx.mods.push({ l: "Бросок из кольца", v: 2 }); ctx.extra.push({ n: 1, s: 8, b: 0, dt: ctx.atk.dt, label: "Бросок из кольца", critDouble: true }); ctx.consume.push([att, "coiled"]); att.flags.coilFull = true;
    },
    async afterAttack(att, c) {
      if (!c.res || !c.res.hit || !c.atk || c.atk.kind !== "melee" || att.flags.slideTurn === turnKey()) return;
      const reach = c.atk.reach || 1, ts = enemiesOf(att).filter(e => e.id !== c.tgt.id && alive(e) && !has(e, "underground") && dist(e, c.tgt) <= reach);
      if (!ts.length) { att.flags.coilFull = false; return; }
      att.flags.slideTurn = turnKey();
      const t = ts.sort((a, b) => a.hp - b.hp)[0], full = att.flags.coilFull; att.flags.coilFull = false;
      const v = Math.max(1, full ? c.res.dealt : Math.floor(c.res.dealt / 2));
      log(`${att.name}: скользящий удар задевает ${t.name}.`, "skill");
      await B.applyDamage(att, t, [{ v, dt: c.atk.dt, label: "Скользящий удар" }], { melee: true, src: att });
    },
  };
  // Решение автора: в бою с глубинным змеем на поле озеро; вода подступает (каждый второй раунд одна соседняя клетка уходит под воду); змей, начавший ход в глубокой воде, бьёт внезапно (преимущество).
  const prevRoundLake = B.onRound;
  B.onRound = function (round) {
    if (prevRoundLake) prevRoundLake.apply(this, arguments);
    const S = B.S; if (!S || !S.lake || round % 2 !== 0) return;
    const cand = [];
    for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) {
      if (S.cells[y][x] || B.obstacleAt(x, y)) continue;
      let near = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < B.W && Y < B.H && S.cells[Y][X] === "deep") near = true; }
      if (near && !live().some(o => o.x === x && o.y === y)) cand.push([x, y]);
    }
    if (!cand.length) return; const [cx, cy] = cand[B.rnd(cand.length)]; S.cells[cy][cx] = "deep";
    log("Вода подступает: ещё одна клетка уходит под воду.", "skill"); if (ui()) ui().refresh();
  };
  P["deep-serpent"].turnStartAsync = async function (u) { const tt = B.tinfo(u.x, u.y); if (u.side === "mon" && tt && tt.deep) { addStatus(u, "emerged", { k: 0, when: "end" }); fx(u, "из воды", "good"); } };
  P["deep-serpent"].attackMods = (function (old) { return function (att, ctx) { old(att, ctx); if (has(att, "emerged")) { ctx.adv.push("бьёт из воды"); ctx.consume.push([att, "emerged"]); } }; })(P["deep-serpent"].attackMods);
  A["deep-serpent"] = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { return has(u, "coiled") ? "уже свёрнут" : speedOf(u) > 0 ? true : "не может двигаться"; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "coiled", { k: Infinity }); log(`${u.name} сворачивается в кольца.`, "skill"); fx(u, "свернулся", "good"); return true; },
    ai(u) { if (has(u, "coiled")) return null; const es = enemiesOf(u); const near = Math.min(...es.map(e => dist(u, e))); return es.length && near >= 2 && near <= 4 ? { score: 3 } : null; },
  };

  /* Кристальный колосс (7) */
  P["crystal-colossus"] = { acAura(a, c) { return a.id !== c.tgt.id && dist(a, c.tgt) <= 6 ? 1 : 0; } };
  const cageTargets = u => within(u, 6).filter(t => !has(t, "encased") && !B.lineBlocked(u, t));
  A["crystal-colossus"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Кристальная тюрьма: на кого?", cageTargets(u), B.cellsWithin(u, 6), "debuff"); },
    can(u) { return cageTargets(u).length ? true : "никого в 9 м"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, sv = await save(t, "dex", dcOf(u, "con"), "Кристальная тюрьма", [], u);
      if (!sv.ok) { addStatus(t, "encased", { k: Infinity, data: { hp: 10, ...durEnd(t, 1) } }); log(`${t.name} заключён в кристалл.`, "skill"); fx(t, "в кристалле", "bad"); }
      else { addStatus(t, "slowed", { k: 1, when: "end", data: { mult: 0.5 } }); fx(t, "замедлен", "bad"); }
      return true;
    },
    ai(u) { const ts = cageTargets(u); return ts.length ? { unit: ts.sort((a, b) => B.avgDice((B.attacksOf(b)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg) - B.avgDice((B.attacksOf(a)[0] || { dmg: { n: 0, s: 0, b: 0 } }).dmg))[0], score: 3.5 } : null; },
  };

  /* Дух бури (7) */
  P["storm-spirit"] = {
    async hitTaken(u, c) { if (!c.melee || !c.res.hit || !alive(c.att)) return; await B.applyDamage(u, c.att, [{ v: roll(1, 4).total, dt: "lightning", label: "Грозовой заряд" }], {}); },          // у промокшего «промок» добавит ещё 1к4
  };
  const chainTargets = u => enemiesOf(u).filter(t => dist(u, t) <= 12 && !has(t, "underground") && !B.lineBlocked(u, t));
  A["storm-spirit"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Цепная молния: первая цель?", chainTargets(u), B.cellsWithin(u, 12), "attack"); },
    can(u) { return chainTargets(u).length ? true : "никого в 18 м"; },
    async run(u, pk, ctl) {
      ctl.commit(); const first = pk.unit, dc = dcOf(u, "wis"); if (ui()) ui().banner(`${u.name}: Цепная молния!`);
      const dis = t => (has(t, "wet") ? ["промок"] : []);
      let sv = await B.doSave(first, "dex", dc, { label: "Цепная молния", dis: dis(first), from: u }), d = roll(2, 8).total;
      await B.applyDamage(u, first, [{ v: sv.ok ? Math.floor(d / 2) : d, dt: "lightning", label: "Цепная молния" }], { skill: true });
      const next = enemiesOf(u).filter(t => t.id !== first.id && dist(t, first) <= 2 && !has(t, "underground")).sort((a, b) => dist(a, first) - dist(b, first)).slice(0, 2);
      for (const t of next) {
        sv = await B.doSave(t, "dex", dc, { label: "Цепная молния (скачок)", dis: dis(t), from: u });
        if (!sv.ok) await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "lightning", label: "Цепная молния" }], { skill: true });
      }
      return true;
    },
    ai(u) { const ts = chainTargets(u); if (!ts.length) return null; const sc = ts.map(t => ({ t, n: enemiesOf(u).filter(o => o.id !== t.id && dist(o, t) <= 2).length + (has(t, "wet") ? 1 : 0) })).sort((a, b) => b.n - a.n)[0]; return { unit: sc.t, score: 3 + sc.n }; },
  };

  /* Сердце разлома (7, особый) */
  const elemEffect = async (t, el, src, cx, cy) => {
    if (!(alive(t) || t.down)) return;
    if (el === "fire") ignite(t, src);
    else if (el === "water") makeWet(t);
    else if (el === "lightning") { if (t.t) t.t.noReact = true; addStatus(t, "slowed", { k: 1, when: "end", data: { add: -2 } }); fx(t, "без реакций, медленнее", "bad"); }          // решение автора: молния ещё и замедляет (−3 м)
    else if (el === "wind") await B.push(t, cx, cy, 2);
    else if (el === "earth") { B.knock(t, src); fx(t, "сбит с ног", "bad"); }
  };
  P["rift-heart"] = {
    turnStart(u) { if (u.side === "mon") { const el = ELEM_IDS[B.rnd(5)]; u.flags.heartEl = el; log(`${u.name} выбирает стихию: ${ELEM[el].ru}.`, "skill"); fx(u, ELEM[el].ru, ""); } },
    attackMods(att, ctx) {
      if (!ctx.atk || ctx.atk.thrown) return;
      if (att.side === "mon") { const el = att.flags.heartEl; if (el) { ctx.extra.push({ n: 1, s: 4, b: 0, dt: ELEM[el].dt, label: "Стихия: " + ELEM[el].ru, critDouble: true }); ctx.heartEl = el; } }
      else { const t = ctx.tgt, vul = ELEM_IDS.find(e => t.vuln.includes(ELEM[e].dt)) || (has(t, "wet") ? "water" : "fire"); ctx.atk.dt = ELEM[vul].dt; ctx.heartEl = vul; }          // у героя игра сама берёт стихию, к которой цель уязвима (иначе огонь; по промокшему — холод)
    },
    async onHitDealt(att, c) {
      if (!c.heartEl || !c.res.hit || att.flags.elemTurn === turnKey()) return; att.flags.elemTurn = turnKey();
      const t = c.tgt; if (!t || !(alive(t) || t.down)) return;
      if (c.heartEl === "water") { addStatus(t, "slowed", { k: 1, when: "end", data: { add: -2 } }); fx(t, "холод", "bad"); }
      else if (c.heartEl === "wind") await B.push(t, att.x, att.y, 1);
      else if (c.heartEl !== "earth") await elemEffect(t, c.heartEl, att, att.x, att.y);
    },
  };
  const stormTargets = u => enemiesOf(u).filter(t => dist(u, t) <= 12 && !has(t, "underground") && !B.lineBlocked(u, t));
  A["rift-heart"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Шторм стихий: центр сферы?", stormTargets(u), B.cellsWithin(u, 12), "attack"); },
    can(u) { return stormTargets(u).length ? true : "никого в 18 м"; },
    async run(u, pk, ctl) {
      ctl.commit(); const c = pk.unit, el = u.flags.heartEl || ELEM_IDS[B.rnd(5)], dc = dcOf(u, "cha");
      const vs = live().filter(o => o.id !== u.id && !has(o, "underground") && dist(o, c) <= 2 && (o.side !== u.side || o.id === c.id));
      if (ui()) ui().banner(`${u.name}: Шторм стихий (${ELEM[el].ru})!`);
      const d = roll(2, 6).total;
      for (const t of vs.filter(x => x.side !== u.side)) {
        const sv = await save(t, "dex", dc, "Шторм стихий", [], u);
        await B.applyDamage(u, t, [{ v: sv.ok ? Math.floor(d / 2) : d, dt: ELEM[el].dt, label: "Шторм стихий" }], { skill: true });
        if (!sv.ok) await elemEffect(t, el, u, c.x, c.y);
      }
      return true;
    },
    ai(u) { const ts = stormTargets(u); if (!ts.length) return null; const sc = ts.map(t => ({ t, n: enemiesOf(u).filter(o => dist(o, t) <= 2).length })).sort((a, b) => b.n - a.n)[0]; return { unit: sc.t, score: 3 + sc.n * 1.5 }; },
  };
  // Нестабильность: в начале боя уязвимость к одной стихии (сопротивление к ней не действует).
  const prevInitRift = B.initUnit;
  B.initUnit = function (u) {
    if (prevInitRift) prevInitRift(u);
    if (!u.unstable) return;
    const dt = ["fire", "cold", "lightning", "thunder"][B.rnd(4)];
    u.resist = u.resist.filter(x => x !== dt); if (!u.vuln.includes(dt)) u.vuln.push(dt); u.unstableDt = dt;
    log(`${u.name}: нестабильность — уязвимость к урону «${dt === "thunder" ? "ветром" : (D.DT[dt] || dt)}».`, "skill");
  };


  /* ===================== Лес гоблинов: крысы, крысиный король, гоблин-крысолов (черновик campaign/drafts.md) ===================== */
  const ratsOf = o => B.summonsOf(o).filter(s => s.kind === "rat");
  function spawnRat(owner, cell) {
    const S = B.S, w = B.monUnit("rat", -1); S.ratSeq = Math.max((S.ratSeq || 0), S.units.filter(x => x.ref === "rat").length) + 1;          // номер после крыс из списка встречи
    Object.assign(w, { summon: true, kind: "rat", owner: owner.id, side: owner.side, idx: null, ess: [], pass: ["body:rat"], auto: true, name: "Крыса " + S.ratSeq, base: "Крыса" });          // auto: призванные крысы ходят сами (ИИ), игрок их не водит
    w.ai = Object.assign({}, w.ai, { noFlee: true, fleeHp: null, morale: null, role: "swarm", focus: ["nearest", "weak"] });
    w.x = cell[0]; w.y = cell[1]; B.addUnit(w, owner.id); return w;
  }
  const tmpRat = owner => ({ size: 1, side: owner.side, id: "tmprat" });
  // n крыс в свободных клетках рядом с хозяином
  function summonRats(owner, n, r = 2) {
    const out = [], cells = B.freeCellsNear(owner, r, tmpRat(owner));
    for (let i = 0; i < n && i < cells.length; i++) out.push(spawnRat(owner, cells[i]));
    return out;
  }
  // «Стена крыс»: три крысы в ряд перед хозяином, лицом к ближайшему врагу
  function summonWall(owner, n) {
    const es = enemiesOf(owner); if (!es.length) return [];
    const e = es.sort((a, b) => dist(owner, a) - dist(owner, b))[0], dx = Math.sign(e.x - owner.x), dy = Math.sign(e.y - owner.y);
    const fx = owner.x + (dx || 0), fy = owner.y + (dy || 0), px = dy !== 0 && dx === 0 ? 1 : dx !== 0 && dy === 0 ? 0 : -dy, py = dy !== 0 && dx === 0 ? 0 : dx !== 0 && dy === 0 ? 1 : dx;
    const want = [[fx, fy], [fx + px, fy + py], [fx - px, fy - py]], out = [], t = tmpRat(owner), used = new Set();
    for (const [x, y] of want) if (out.length < n && B.inB(x, y) && B.canStand(t, x, y) && !live().some(o => o.x === x && o.y === y)) { out.push(spawnRat(owner, [x, y])); used.add(x + "," + y); }
    for (const c of B.freeCellsNear(owner, 3, t)) { if (out.length >= n) break; if (!used.has(c[0] + "," + c[1])) out.push(spawnRat(owner, c)); }
    return out;
  }
  // Зов дудки (особенность монстра, не часть эссенции): каждый свой ход бонусным действием ещё две крысы, пока рядом их меньше шести
  B.callRats = async function (u) {
    const have = ratsOf(u).length; if (have >= 6 || !B.timeOK(u, "bonus")) return false;
    const got = summonRats(u, Math.min(2, 6 - have), 3); if (!got.length) return false;
    B.spendTime(u, "bonus"); log(`${u.name} играет на дудке: прибегают крысы (${have + got.length}).`, "skill"); fx(u, "зов дудки", "good");
    if (ui()) ui().refresh(); return true;
  };

  /* Крыса (9) */
  P.rat = { resist(u, c) { return c.dt === "poison"; } };
  A.rat = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { return speedOf(u) > 0 ? true : "не может двигаться"; },
    async run(u, pk, ctl) { ctl.commit(); const ok = await stepMove(u, 2, { prompt: "Юркий рывок: на 3 м без атак по возможности", auto: cells => farthestSpot(u, cells), free: true }); if (ok) log(`${u.name} юркает в сторону.`, "skill"); return true; },
    ai(u) { return speedOf(u) > 0 && u.hp < u.maxHp * 0.6 && enemiesOf(u).some(e => dist(e, u) <= 1) ? { score: 2.5 } : null; },
  };
  /* Крысиный король (8) */
  P["rat-king"] = { defendMods(t, ctx) { if (ctx.o && ctx.o.reaction && alliesOf(t).filter(a => dist(a, t) <= 1 && alive(a) && !a.down).length >= 2) ctx.dis.push("Не тронь короля"); } };
  A["rat-king"] = {
    time: "action",
    tgt() { return { type: "self" }; },
    can(u) { return ratsOf(u).length < 2 ? true : "уже 2 крысы"; },
    async run(u, pk, ctl) { ctl.commit(); const got = summonRats(u, 2 - ratsOf(u).length); if (ui()) ui().banner(`${u.name}: Призыв стаи!`); log(`${u.name} зовёт крыс (${got.length}).`, "skill"); return true; },
    ai(u) { return ratsOf(u).length < 2 && enemiesOf(u).length ? { score: 3 } : null; },
  };
  /* Гоблин-крысолов (7): «Флейта» — вне боя (приложение), «Стена крыс» */
  P["rat-catcher"] = {};
  A["rat-catcher"] = {
    time: "action",
    tgt() { return { type: "self" }; },
    can(u) { return !enemiesOf(u).length ? "нет врагов" : ratsOf(u).length < 3 ? true : "уже 3 крысы"; },
    async run(u, pk, ctl) { ctl.commit(); const got = summonWall(u, 3 - ratsOf(u).length); if (ui()) ui().banner(`${u.name}: Стена крыс!`); log(`${u.name} выставляет стену крыс (${got.length}).`, "skill"); return true; },
    ai(u) { return ratsOf(u).length < 3 && enemiesOf(u).length ? { score: 3.5 } : null; },
  };
  const prevDownRats = B.onDown;
  B.onDown = function (u, dead) {
    if (prevDownRats) prevDownRats.apply(this, arguments);
    if (u.ref === "rat-catcher" && (dead || !u.alive)) {          // убили крысолова — крысы разбегаются
      const rs = live().filter(o => o.kind === "rat" && o.owner === u.id); rs.forEach(o => { o.flags.fleeing = true; });
      if (rs.length) log("Крысы разбегаются без своего крысолова.", "flee");
    }
  };

  /* ===== 3 этаж: Лагерь орков (утверждено автором 01.11; тексты — ESSENCES в index.html) ===== */
  Object.assign(D.essCd, { "orc-wolf": 2, "orc-falcon": 3, "orc-scout": 3, "orc-spear": 2, "orc-thrower": 3, "orc-guard": 4, "orc-shaman": 4, "orc-executioner": 3, "orc-chief": 4 });
  Object.assign(D.status, {
    shieldwall: { name: "Сомкнутый строй", good: true, ico: '<path d="M4 5h7v14H4zM13 5h7v14h-7z"/>', desc: "+2 к КД до начала хода вожака стражи." },
    warcry:     { name: "Боевой клич", good: true, ico: '<path d="M4 9v6h4l6 4V5L8 9z"/><path d="M17 8a5 5 0 010 8"/>', desc: "Преимущество на первую атаку." },
    hamstrung:  { name: "Прокушены ноги", good: false, ico: '<path d="M8 4v8l-3 8M14 4v8l3 8M6 12h10"/>', desc: "2 хода: за каждые 2 пройденные клетки — проверка Телосложения, провал — 1к4 урона." },
    hounded:    { name: "Загнан", good: false, ico: '<path d="M4 18l4-6 3 3 4-7 5 10"/>', desc: "Пока рядом загнавший волк, скорость вдвое меньше." },
    hawkmark:   { name: "Метка сокола", good: false, ico: '<path d="M12 3l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z"/>', desc: "Атаки по этой цели (со стороны метившего) получают +2 к попаданию." },
  });
  Object.assign(D.monTune, {
    "orc-wolf": { role: "swarm", circle: true, focus: ["weak", "nearest"], fleeHp: 0.3 },
    "orc-falcon": { role: "skirmisher", hitRun: true, flitter: true, focus: ["weak", "nearest"], fleeHp: 0.4 },
    "orc-scout": { role: "skirmisher", focus: ["weak", "hidden", "nearest"], fleeHp: 0.25 },
    "orc-spear": { role: "secondLine", focus: ["nearest"], fleeHp: 0.2 },
    "orc-thrower": { role: "ranged", keep: 2, ranged: "ifNoMelee", focus: ["weak", "nearest"], fleeHp: 0.2 },
    "orc-guard": { role: "brute", focus: ["attacker", "nearest"], noFlee: true },
    "orc-shaman": { role: "ranged", keep: 3, focus: ["cluster", "weak"], noFlee: true },
    "orc-executioner": { role: "brute", focus: ["runner", "weak", "nearest"], noFlee: true },
    "orc-chief": { role: "brute", focus: ["attacker", "nearest"], noFlee: true },
  });
  const allies = u => live().filter(o => o.side === u.side && o.id !== u.id && alive(o) && !o.down);
  const thrownAtk = u => B.attacksOf(u).find(a => a.thrown || / \(метнуть\)$/.test(a.n || "")) || null;

  /* Ездовой волк (9): «Погоня», «Рывок» */
  P["orc-wolf"] = { attackMods(att, ctx) { if (ctx.melee && att.t && att.t.moved >= 2) ctx.extra.push({ n: 1, s: 4, b: 0, dt: ctx.atk.dt, label: "Погоня" }); } };
  // «Загнать»: пока загнанный стоит рядом с волком, его скорость вдвое меньше (считается в speedOf через slowAura волка)
  P["orc-wolf"].slowAura = (e, { u }) => { const h = has(u, "hounded"); return h && h.data.by === e.id && alive(e) && !e.down && dist(e, u) <= 1 ? Math.ceil(Math.max(u.speedC, u.flyC) / 2) : 0; };
  A["orc-wolf"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Загнать: кого?", within(u, 1).filter(t => !has(t, "hounded")), cellsAround(u, 1), "debuff"); },
    can(u) { return within(u, 1).some(t => !has(t, "hounded")) ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, sv = await save(t, "wis", dcOf(u, "dex"), "Загнать", ["slow"], u);
      if (!sv.ok) { addStatus(t, "hounded", { k: 2, when: "end", src: u.id, data: { by: u.id } }); log(`${u.name} загоняет ${t.name}: рядом с волком скорость вдвое меньше.`, "skill"); fx(t, "загнан", "bad"); }
      return true;
    },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "hounded")); return ts.length ? { unit: ts.sort((a, b) => (b.ranged ? 1 : 0) - (a.ranged ? 1 : 0))[0], score: 2.5 } : null; },
  };

  /* Сокол-разведчик (9): «Взгляд с высоты» (+1 к пассивному Восприятию; на карте — в приложении), «Метка с высоты» */
  P["orc-falcon"] = { passivePerception() { return 1; } };
  A["orc-falcon"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Метка с высоты: на кого?", within(u, 6), cellsAround(u, 6), "debuff"); },
    can(u) { return within(u, 6).length ? true : "некого метить"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit; addStatus(t, "hawkmark", { k: 2, when: "end", data: { side: u.side, by: u.id } });
      log(`${u.name} метит ${t.name}: атаки по нему +2.`, "skill"); fx(t, "метка", "bad"); return true;
    },
    ai(u) { const ts = within(u, 6).filter(t => !has(t, "hawkmark")); return ts.length && allies(u).length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 2.5 } : null; },
  };

  /* Орк-разведчик (8): «Тропа орков» (Скрытность с преимуществом у укрытия), «Бросок из тени» */
  const coverNear = u => { for (let y = u.y - 1; y <= u.y + 1; y++) for (let x = u.x - 1; x <= u.x + 1; x++) { const t = B.tinfo(x, y); if (t && (t.obstacle || t.cover || t.thicket || t.blocksSight)) return true; } return false; };
  P["orc-scout"] = { checkMods(u, ctx) { if (ctx.skill === "stealth" && coverNear(u)) ctx.adv.push("Тропа орков"); } };
  A["orc-scout"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Бросок из тени: на кого?", within(u, 3), cellsAround(u, 3), "attack"); },
    can(u) { return atkFor(u, "melee") ? (within(u, 3).length ? true : "никого в 3 клетках") : "нужна атака ближнего боя"; },
    async run(u, pk, ctl) {
      const t = pk.unit, a = atkFor(u, "melee"); if (!a) return false;
      const wasHidden = !!has(u, "hidden");
      if (dist(u, t) > 1) await stepMove(u, 2, { prompt: "Бросок из тени: куда прыгнуть?", auto: cells => cells.filter(c => distCell(t, c.x, c.y) <= 1).sort((p, q) => distCell(t, p.x, p.y) - distCell(t, q.x, q.y))[0] || cells.sort((p, q) => distCell(t, p.x, p.y) - distCell(t, q.x, q.y))[0] });
      if (dist(u, t) > 1 || !alive(t)) { ctl.commit(); log(`${u.name}: до цели не допрыгнуть.`); return true; }
      const r = await B.doAttack(u, t, a, { adv: wasHidden ? ["из тени"] : [], onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } });
      return !r.cancelled;
    },
    ai(u) { const a = atkFor(u, "melee"), ts = within(u, 3).filter(t => dist(u, t) > 1 || has(u, "hidden")); if (!ts.length || !a) return null; return { atk: a, targets: ts, bonus: has(u, "hidden") ? 4 : 2, attackAbility: true }; },          // прыжок к тем, до кого не дотянуться, или удар из скрытности
  };

  /* Орк-копейщик (8): «Частокол», «Отгон» */
  P["orc-spear"] = {
    async reactEnter(e, mover, from) {
      const a = atkFor(e, "melee"); if (!a) return; const r = a.reach || 1, S = B.S;
      if (dist(e, mover) > r || (from && B.distAt(e, mover, from[0], from[1]) <= r)) return;
      if (e.palisade === S.round) return; e.palisade = S.round;
      const v = roll(1, 4).total; log(`${e.name}: частокол — ${mover.name} напарывается (${v}).`, "skill");
      await B.applyDamage(e, mover, [{ v, dt: "pierce", label: "Частокол" }], { src: e });
    },
  };
  A["orc-spear"] = attackRider({ name: "Отгон", kind: "melee", aiBonus: 2.5,
    onHit: async (t, u) => { if (alive(t) && !t.down && t.size <= u.size) { await B.push(t, u.x, u.y, 1); fx(t, "отброшен", "bad"); } } });

  /* Орк-метатель топоров (8): «Широкий замах» (+2 клетки к метанию), «Град топоров» */
  const prevAttacksOf = B.attacksOf;
  B.attacksOf = u => { const list = prevAttacksOf(u); if (!u.pass || !u.pass.includes("orc-thrower")) return list;
    return list.map(a => (a.thrown || / \(метнуть\)$/.test(a.n || "")) && a.range ? { ...a, range: [a.range[0] + 2, a.range[1] + 2] } : a); };
  P["orc-thrower"] = {};
  A["orc-thrower"] = {
    time: "action",
    tgt(u) { const a = thrownAtk(u); const ts = a ? B.attackTargets(u, a) : []; return specUnit(u, "Град топоров: первая цель", ts, a ? B.rangeCells(u, a) : [], "attack"); },
    can(u) { const a = thrownAtk(u); if (!a) return "нужно метательное оружие"; return B.attackTargets(u, a).length ? true : "нет целей"; },
    async run(u, pk, ctl) {
      const a = thrownAtk(u); if (!a) return false; let committed = false;
      const commitOnce = () => { if (!committed) { committed = true; ctl.commit(); } };
      const r1 = await B.doAttack(u, pk.unit, { ...a, thrown: false }, { onCommit: commitOnce });
      if (r1.cancelled && !committed) return false;
      const ts = B.attackTargets(u, a); if (!ts.length) return true;
      const t2 = ts.includes(pk.unit) && !manual(u) ? pk.unit : await chooseTarget(u, ts, "Град топоров: второй бросок", "attack");
      if (t2) await B.doAttack(u, t2, { ...a, thrown: false }, { onCommit: commitOnce });
      return true;
    },
    ai(u) { const a = thrownAtk(u); if (!a) return null; const ts = B.attackTargets(u, a); return ts.length ? { atk: a, targets: ts, bonus: 4, attackAbility: true } : null; },
  };

  /* Вожак стражи (7): «Строй» (союзники в 2 клетках +1 КД), «Сомкнуть строй» */
  P["orc-guard"] = { acAura(a, { tgt }) { return tgt.id !== a.id && dist(a, tgt) <= 2 && alive(a) && !a.down ? 1 : 0; } };
  A["orc-guard"] = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can() { return true; },
    async run(u, pk, ctl) {
      ctl.commit(); const who = [u, ...allies(u).filter(o => dist(u, o) <= 1)];
      for (const o of who) addStatus(o, "shieldwall", { k: 1, when: "start", src: u.id, data: { endAtStartOf: u.id } });
      log(`${u.name}: сомкнуть строй! +2 КД (${who.length}).`, "skill"); if (ui()) ui().banner(`${u.name}: Сомкнуть строй!`); return true;
    },
    ai(u) { const n = allies(u).filter(o => dist(u, o) <= 1).length; return enemiesOf(u).some(e => dist(u, e) <= 3) && n >= 1 ? { score: 2 + n } : null; },
  };

  /* Шаманка костров (7): «Угли в руках» (+1к4 к огненным атакам), «Костёр» */
  P["orc-shaman"] = { dmgOut(src, { o }) { const dt = o && o.ctx && o.ctx.atk && o.ctx.atk.dt; return dt === "fire" ? roll(1, 4).total : 0; } };
  const bonfireCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].filter(([cx, cy]) => B.inB(cx, cy) && !(B.tinfo(cx, cy) || {}).obstacle);
  A["orc-shaman"] = {
    time: "action",
    tgt(u) { const cells = cellsAround(u, 6); return { type: "cell", prompt: "Костёр: левый верхний угол квадрата 2 × 2", cells, kind: "area" }; },
    can() { return true; },
    async run(u, pk, ctl) {
      if (!pk.cell) return false; ctl.commit(); const S = B.S, cells = bonfireCells(pk.cell[0], pk.cell[1]);
      const rec = { until: S.round + 10, cells: cells.map(([x, y]) => ({ x, y, prev: S.cells[y][x] })) };
      for (const c of rec.cells) S.cells[c.y][c.x] = "fire";
      (S.bonfires ||= []).push(rec);
      for (const o of live()) if (cells.some(([x, y]) => footprint(o).some(([fx0, fy0]) => fx0 === x && fy0 === y))) { const h = has(o, "hidden"); if (h && h.data && h.data.invis) { removeStatus(o, "hidden"); log(`${o.name}: огонь выдаёт невидимку.`); } }
      log(`${u.name} разжигает костёр.`, "skill"); if (ui()) { ui().banner(`${u.name}: Костёр!`); ui().refresh(); } return true;
    },
    ai(u) {
      const es = enemiesOf(u).filter(e => dist(u, e) <= 6); if (!es.length) return null;
      let best = null; for (const e of es) for (const [ox, oy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const x = e.x + ox, y = e.y + oy, cs = bonfireCells(x, y);
        const hit = enemiesOf(u).filter(o => cs.some(([cx, cy]) => o.x === cx && o.y === cy)).length, own = allies(u).filter(o => cs.some(([cx, cy]) => o.x === cx && o.y === cy)).length;
        if (hit && !own && (!best || hit > best.hit)) best = { cell: [x, y], hit }; }
      return best ? { cell: best.cell, score: 4 + best.hit * 4 } : null;
    },
  };
  const prevRoundOrc = B.onRound;
  B.onRound = function (round) {
    if (prevRoundOrc) prevRoundOrc.apply(this, arguments);
    const S = B.S; if (!S || !S.bonfires) return;
    S.bonfires = S.bonfires.filter(r => { if (S.round < r.until) return true; for (const c of r.cells) if (S.cells[c.y][c.x] === "fire") S.cells[c.y][c.x] = c.prev || null; log("Костёр шаманки догорел."); return false; });
  };

  /* Цепной палач (7): «Тяжёлые цепи» (враги в 2 клетках −1 клетка скорости), «Захват цепью» */
  P["orc-executioner"] = { slowAura(e, { u }) { return alive(e) && !e.down && dist(e, u) <= 2 ? 1 : 0; } };
  A["orc-executioner"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Захват цепью: кого?", within(u, 2).filter(t => !has(t, "grappled")), cellsAround(u, 2), "debuff"); },
    can(u) { return within(u, 2).some(t => !has(t, "grappled")) ? true : "некого достать"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit; if (ui()) ui().banner(`${u.name}: Захват цепью!`);
      const sv = await save(t, "str", dcOf(u, "str"), "Захват цепью", ["grapple"], u);
      if (sv.ok) { log(`${t.name} сбрасывает цепь.`); return true; }
      if (dist(u, t) > 1 && t.size <= u.size) {
        const spots = B.freeCellsNear(u, 1, t).sort((p, q) => distCell(t, p[0], p[1]) - distCell(t, q[0], q[1]));
        if (spots.length) { t.x = spots[0][0]; t.y = spots[0][1]; fx(t, "притянут", "bad"); }
      }
      addStatus(t, "grappled", { k: Infinity, data: { by: u.id, dc: dcOf(u, "str") } }); log(`${u.name} притягивает ${t.name} цепью и держит.`, "skill");
      if (ui()) ui().refresh(); return true;
    },
    ai(u) { const ts = within(u, 2).filter(t => !has(t, "grappled")); if (!ts.length) return null; const far = ts.filter(t => dist(u, t) > 1); const t = (far.length ? far : ts).sort((a, b) => b.hp - a.hp)[0]; return { unit: t, score: far.length ? 12 : 7 }; },          // притянуть дальнего — важнее удара
  };

  // Сокол-одиночка: если его не убили до его первого хода, он зовёт орков (2–3 с верхнего края поля). Решение автора 26.10.
  B.spawnFoes = function (ids, near) {
    const S = B.S, got = [];
    for (const id of ids) {
      const m = B.monUnit(id, S.ev.list.length), tmp = { size: m.size, w: m.w, h: m.h, side: "mon", id: "tmp" };
      const cells = []; for (let y = 0; y < Math.min(2, B.H); y++) for (let x = 0; x < B.W; x++) if (B.canStand(tmp, x, y) && !live().some(o => footprint(o).some(([fx0, fy0]) => fx0 === x && fy0 === y))) cells.push([x, y]);
      const c = cells.length ? cells[Math.floor(Math.random() * cells.length)] : (B.freeCellsNear(near || { x: Math.floor(B.W / 2), y: 0, size: 1, side: "mon", id: "x" }, 3, tmp)[0]);
      if (!c) continue; m.x = c[0]; m.y = c[1]; S.ev.list.push(id); B.addUnit(m, S.order[S.turn]); got.push(m);
    }
    if (ui()) ui().refresh(); return got;
  };
  P["body:orc-falcon"] = {
    async turnStartAsync(u) {
      const S = B.S; if (!S.ev || !S.ev.falconAlone || S.falconCalled || u.side !== "mon") return; S.falconCalled = true;
      const n = 2 + (Math.random() < .5 ? 1 : 0), pool = ["orc-scout", "orc-spear", "orc-spear", "orc-thrower"], ids = []; for (let i = 0; i < n; i++) ids.push(pool[Math.floor(Math.random() * pool.length)]);
      log(`${u.name} пронзительно кричит — на зов бегут орки!`, "bad"); if (ui()) ui().banner("Сокол зовёт орков!");
      const got = B.spawnFoes(ids, u); log(`Прибежали: ${got.map(m => m.name).join(", ")}.`, "bad");
      if (u.t) u.t.action = 0;          // зов — это его действие
    },
  };
  /* Вождь орков (6): «Железная воля», «Боевой клич» */
  P["orc-chief"] = { saveMods(u, ctx) { if ((ctx.tags || []).some(t => /fright|fear|stun/.test(t))) ctx.adv.push("Железная воля"); } };
  A["orc-chief"] = {
    time: "bonus",
    tgt() { return { type: "self" }; },
    can(u) { return allies(u).some(o => dist(u, o) <= 4) ? true : "нет союзников рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const who = allies(u).filter(o => dist(u, o) <= 4);
      for (const o of who) addStatus(o, "warcry", { k: 2, when: "end", src: u.id });
      log(`${u.name}: боевой клич! (${who.length})`, "skill"); if (ui()) ui().banner(`${u.name}: Боевой клич!`); return true;
    },
    ai(u) { const n = allies(u).filter(o => dist(u, o) <= 4).length; return n >= 1 && enemiesOf(u).length ? { score: 2 + n } : null; },
  };


  /* ===================== 3 этаж: Звон и Хор мёртвых, Храм изваяний (03.11; тексты — ESSENCES в index.html, допущения — campaign/drafts.md) ===================== */
  Object.assign(D.essCd, { "toll-beetle": 3, "echo-jackal": 2, "toll-rat": 2, "toll-guard": 4, shrieker: 3, "toll-bull": 3, "bell-ringer": 99, "toll-hunter": 99, "choir-dead": 4,
    "stone-acolyte": 2, "dust-cherub": 3, caryatid: 4, "marble-halberdier": 2, "marble-guardian": 4, "marble-saint": 3, "faceless-sculptor": 3 });
  Object.assign(D.status, {
    shieldhum: { name: "Гул щита", good: true, ico: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>', desc: "+2 к КД." },
    tollhum:   { name: "Гул", good: true, ico: '<path d="M5 12a7 7 0 0114 0M8 12a4 4 0 018 0"/>', desc: "+1 к КД до своего хода." },
    screeched: { name: "Оглушён визгом", good: false, atkDis: true, ico: '<path d="M4 9v6h4l6 4V5L8 9z"/><path d="M18 6l3 3M18 12h3M18 18l3-3"/>', desc: "Атакует с помехой." },
    sanded:    { name: "Песок в глазах", good: false, atkDis: true, ico: '<circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M4 18h16"/>', desc: "Следующая атака с помехой." },
    choirjoin: { name: "Единение хора", good: true, ico: '<circle cx="7" cy="12" r="3"/><circle cx="17" cy="12" r="3"/><path d="M10 12h4"/>', desc: "+1 к КД, пока стоишь вплотную к участнику хора." },
    faithwall: { name: "Стена веры", good: true, ico: '<path d="M4 20V8l8-5 8 5v12z"/>', desc: "Сопротивление колющему, рубящему и дробящему урону." },
  });
  Object.assign(D.monTune, {
    "toll-beetle": { role: "swarm", focus: ["nearest"], fleeHp: 0.3 }, "echo-jackal": { role: "swarm", circle: true, focus: ["weak", "nearest"], fleeHp: 0.35 },
    "toll-rat": { role: "skirmisher", hitRun: true, focus: ["weak", "nearest"], fleeHp: 0.4 }, "toll-guard": { role: "brute", focus: ["nearest"], noFlee: true },
    shrieker: { role: "ranged", keep: 3, focus: ["cluster", "weak"], fleeHp: 0.3 }, "toll-bull": { role: "brute", focus: ["ranged", "weak", "nearest"], noFlee: true },
    "bell-ringer": { role: "secondLine", focus: ["weak", "nearest"], noFlee: true }, "toll-hunter": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "choir-dead": { role: "secondLine", keep: 3, focus: ["cluster", "nearest"], noFlee: true },
    "stone-acolyte": { role: "swarm", focus: ["nearest"], noFlee: true }, "dust-cherub": { role: "skirmisher", hitRun: true, flitter: true, focus: ["weak", "nearest"], fleeHp: 0.3 },
    caryatid: { role: "guardian", leash: 2, focus: ["nearest"], noFlee: true }, "marble-halberdier": { role: "secondLine", focus: ["nearest"], noFlee: true },
    "marble-guardian": { role: "brute", focus: ["attacker", "nearest"], noFlee: true }, "marble-saint": { role: "secondLine", focus: ["weak", "nearest"], noFlee: true },
    "faceless-sculptor": { role: "brute", focus: ["attacker", "nearest"], noFlee: true },
  });
  const friends = u => live().filter(o => o.side === u.side && o.id !== u.id && alive(o) && !o.down);
  const PHYS = ["pierce", "slash", "bludgeon"];

  /* Звонкий жучок (9): «Гудящий хитин» — первый полученный за бой урон −2; «Гул» — реакцией +1 КД до своего хода */
  P["toll-beetle"] = {
    dmgFlat(u, { v }) { if (u.flags.hitin || !(v > 0)) return 0; u.flags.hitin = true; return -Math.min(2, v); },
    defendMods(t, ctx) { if (t.side !== "mon" || has(t, "tollhum") || (t.cd && t.cd["toll-beetle"] > 0) || !t.t || !t.t.react) return; addStatus(t, "tollhum", { k: 1, when: "start" }); t.t.react = 0; B.setCd && B.setCd(t, "toll-beetle", D.essCd["toll-beetle"]); },
    acBonus(u) { return has(u, "tollhum") ? 1 : 0; },
  };
  A["toll-beetle"] = { time: "bonus", tgt() { return { type: "none" }; }, can(u) { return has(u, "tollhum") ? "уже гудит" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "tollhum", { k: 1, when: "start" }); log(`${u.name} гудит: +1 КД.`, "skill"); fx(u, "гул", "good"); return true; }, ai() { return null; } };

  /* Эхо-шакал (9): «Чуткий слух» (не застать врасплох), «Эхо» — союзник попал, шакал бьёт ту же цель вполсилы (реакция) */
  P["echo-jackal"] = {
    async allyHitAsync(a, att, tgt) {
      if (a.side !== "mon" || !a.t || !a.t.react || (a.cd && a.cd["echo-jackal"] > 0) || !alive(tgt) || tgt.down || !B.canSeeUnit(a, tgt)) return;
      const k = atkFor(a, "melee"); if (!k || dist(a, tgt) > (k.reach || 1)) return;
      a.t.react = 0; if (B.setCd) B.setCd(a, "echo-jackal", D.essCd["echo-jackal"]); log(`${a.name}: эхо — бьёт следом.`, "skill");
      await B.doAttack(a, tgt, k, { scale: 0.5, echo: true, noRedirect: true });
    },
  };
  A["echo-jackal"] = { time: "react", tgt() { return { type: "none" }; }, can() { return "срабатывает само, когда союзник попадает"; }, async run() { return false; }, ai() { return null; } };

  /* Колокольная крыса (9): «Чуткие усы» (ловушки рядом видны), «Колокольчик на хвосте» — спасбросок Мудрости, провал: без реакций до конца своего хода */
  P["toll-rat"] = {};
  Object.assign(D.status, { bellnoise: { name: "Отвлечён звоном", good: false, ico: '<path d="M12 4a5 5 0 015 5v4l2 3H5l2-3V9a5 5 0 015-5zM10 19a2 2 0 004 0"/>', desc: "Не может совершать реакции до конца своего хода." } });
  A["toll-rat"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Колокольчик на хвосте: кого отвлечь?", within(u, 4).filter(t => !has(t, "bellnoise")), cellsAround(u, 4), "debuff"); },
    can(u) { return within(u, 4).some(t => !has(t, "bellnoise")) ? true : "некого отвлечь"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit, sv = await save(t, "wis", dcOf(u, "dex"), "Колокольчик на хвосте", ["sound"], u);
      if (!sv.ok) { addStatus(t, "bellnoise", { k: 1, when: "end" }); if (t.t) t.t.react = 0; log(`${t.name} оборачивается на звон: без реакций до конца своего хода.`, "skill"); fx(t, "отвлечён", "bad"); } return true; },
    ai(u) { const ts = within(u, 4).filter(t => !has(t, "bellnoise")); return ts.length ? { unit: ts.sort((a, b) => dist(u, a) - dist(u, b))[0], score: 2 } : null; },
  };
  /* Гулкий страж (8): «Тяжёлая стойка» (не сдвинуть, не сбить), «Гул щита» +2 КД на 2 раунда */
  P["toll-guard"] = { immune(u, { id }) { return id === "prone"; }, saveMods(u, ctx) { if ((ctx.tags || []).some(t => ["shove", "push", "grapple"].includes(t))) ctx.adv.push("тяжёлая стойка"); }, acBonus(u) { return has(u, "shieldhum") ? 2 : 0; } };          // автор 03.11: сбить с ног нельзя, против сдвига — преимущество
  A["toll-guard"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return has(u, "shieldhum") ? "щит уже гудит" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "shieldhum", { k: 2, when: "end" }); log(`${u.name}: гул щита — +2 КД на 2 раунда.`, "skill"); fx(u, "гул щита", "good"); return true; },
    ai(u) { return !has(u, "shieldhum") && within(u, 1).length && u.hp < u.maxHp * 0.85 ? { score: 14 } : null; } };

  /* Визгун-голос (8): «Звонкий голос» (+2 клетки звуковым атакам), «Визг» — 2к6 звуком, спасбросок Мудрости Сл 12: провал — помеха на атаки */
  P["shrieker"] = {};
  A["shrieker"] = {
    time: "action",
    tgt(u) { const r = u.pass.includes("shrieker") ? 8 : 6; return specUnit(u, "Визг: в кого?", within(u, r), cellsAround(u, r), "attack"); },
    can(u) { const r = u.pass.includes("shrieker") ? 8 : 6; return within(u, r).length ? true : "нет целей"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, sv = await save(t, "wis", 12, "Визг", ["sound"], u), d = roll(2, 6).total, v = sv.ok ? Math.floor(d / 2) : d;
      log(`${u.name} визжит на ${t.name}: ${v} звуком${sv.ok ? "" : ", атаки с помехой"}.`, "skill");
      await B.applyDamage(u, t, [{ v, dt: "thunder", label: "Визг" }], { src: u });
      if (!sv.ok && alive(t)) { addStatus(t, "screeched", { k: 1, when: "end" }); fx(t, "оглушён визгом", "bad"); }
      return true;
    },
    ai(u) { const ts = within(u, 8); return ts.length ? { unit: ts.sort((a, b) => b.hp - a.hp)[0], score: 3 } : null; },
  };

  /* Бронзовый бык (8): «Крепкий лоб» (разгон не прерывается), «Бронзовый разгон» — до 4 клеток по прямой, 2к6 + Сил, спасбросок Силы Сл 12 или сбит */
  P["toll-bull"] = {};
  A["toll-bull"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Бронзовый разгон: на кого?", within(u, 5).filter(t => dist(u, t) >= 2), cellsAround(u, 5), "attack"); },
    can(u) { return within(u, 5).some(t => dist(u, t) >= 2) ? true : "нужен разбег (цель в 2–5 клетках)"; },
    async run(u, pk, ctl) {
      const t = pk.unit; ctl.commit();
      await stepMove(u, 4, { prompt: "Разгон: куда?", auto: cells => cells.filter(c => distCell(t, c.x, c.y) <= 1).sort((p, q) => q.cost - p.cost)[0] || nearestToFoe(u, cells) });
      if (dist(u, t) > 1 || !alive(t)) { log(`${u.name}: разгон мимо.`); return true; }
      const v = roll(2, 6).total + amod(u.abil.str), sv = await save(t, "str", 12, "Бронзовый разгон", ["prone"], u);
      log(`${u.name} врезается в ${t.name}: ${v} дробящего${sv.ok ? "" : ", сбит с ног"}.`, "skill");
      await B.applyDamage(u, t, [{ v, dt: "bludgeon", label: "Разгон" }], { src: u, melee: true });
      if (!sv.ok && alive(t)) addStatus(t, "prone", { k: Infinity });
      return true;
    },
    ai(u) { const ts = within(u, 5).filter(t => dist(u, t) >= 2); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 4 } : null; },
  };

  /* Звонарь (7): «Эхо двойника» (+1 КД, пока жив двойник), «Резонанс колоколов» — два двойника с 1/3 ОЗ, раз за бой */
  P["bell-ringer"] = { acBonus(u) { return B.summonsOf(u).some(s => s.kind === "bellecho") ? 1 : 0; } };
  A["bell-ringer"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return u.kind === "bellecho" ? "двойник не зовёт двойников" : true; },
    async run(u, pk, ctl) {
      ctl.commit(); const cells = B.freeCellsNear(u, 2, { size: 1, side: u.side, id: "tmpb" }).slice(0, 2);
      for (const c of cells) {
        const d = B.monUnit(u.ref || "bell-ringer", -1), hp = Math.max(1, Math.ceil(u.maxHp / 3));
        Object.assign(d, { summon: true, kind: "bellecho", owner: u.id, side: u.side, idx: null, x: c[0], y: c[1] }); B.addUnit(d, u.id);
        Object.assign(d, { noReward: true, ess: [], pass: [], name: "Отзвук звонаря", base: "Отзвук звонаря", hp, maxHp: hp, seq: null, prot: 0, ac: Math.max(8, (d.ac || 10) - 2) });          // после addUnit (initUnit пересобирает бойца)
        d.atk = (d.atk || []).filter(k => k.kind === "melee").map(k => ({ ...k, dmg: { ...k.dmg, b: Math.max(0, (k.dmg.b || 0) - 3) } }));          // отзвук слабее: только ближний удар, урон −3 (мой подбор, 03.11)
        d.ai = Object.assign({}, d.ai, { noFlee: true, fleeHp: null, morale: null });
      }
      log(`${u.name}: резонанс колоколов — рядом встают ${cells.length} двойника.`, "skill"); fx(u, "двойники", "good"); return true;
    },
    ai(u) { return u.kind !== "bellecho" ? { score: 30 } : null; },
  };

  /* Охотник за звоном (7): эссенция работает вне боя (шум); в бою — обычный боец */
  P["toll-hunter"] = {};
  A["toll-hunter"] = { time: "action", tgt() { return { type: "none" }; }, can() { return "работает вне боя (шум Звона)"; }, async run() { return false; }, ai() { return null; } };

  /* Хор мёртвых (7): строй (+1 КД за каждого поющего вплотную, до +3), «Резонанс» (цепочка попаданий +1…+4), «Единение хора» */
  const choirN = u => friends(u).filter(o => dist(o, u) <= 1 && (o.ref === "choir-dead" || has(o, "choirjoin"))).length;
  P["body:choir-dead"] = { acBonus(u) { return Math.min(3, choirN(u)); } };
  const chainBonus = (src, tgt, o) => {
    if (o && o.__chain != null) return o.__chain;
    const S = B.S; let c = S.chain && S.chain[src.side], v = 0;
    if (c && c.tgt === tgt.id) { c.n = Math.min(4, c.n + 1); v = c.n; c.mem[src.id] = 1; }
    else if (c && c.mem[src.id]) { S.chain[src.side] = null; }
    if (o) o.__chain = v; return v;
  };
  P["choir-dead"] = {
    dmgOut(u, { tgt, o }) { const S = B.S; S.chain = S.chain || {}; const c = S.chain[u.side]; if (c && c.tgt === tgt.id) return chainBonus(u, tgt, o); S.chain[u.side] = { tgt: tgt.id, n: 0, mem: { [u.id]: 1 } }; if (o) o.__chain = 0; return 0; },
    dmgAura(a, { src, tgt, o }) { return chainBonus(src, tgt, o); },
    acBonus(u) { return has(u, "choirjoin") && u.ref !== "choir-dead" && friends(u).some(o => dist(o, u) <= 1 && has(o, "choirjoin")) ? 1 : 0; },
  };
  A["choir-dead"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const g = [u, ...friends(u).filter(o => dist(o, u) <= 1)]; for (const o of g) addStatus(o, "choirjoin", { k: 3, when: "end" }); log(`${u.name}: единение хора (${g.length}).`, "skill"); fx(u, "хор", "good"); return true; },
    ai(u) { const n = friends(u).filter(o => dist(o, u) <= 1 && !has(o, "choirjoin")).length; return n ? { score: 1.5 + n } : null; },
  };

  /* ===== Храм изваяний ===== */
  const rubbleAt = (x, y, rounds) => { const S = B.S; if (!S.cells[y] || S.cells[y][x]) return; S.cells[y][x] = "rubble"; (S.rubble ||= []).push({ x, y, until: S.round + rounds }); };
  const prevRoundF3 = B.onRound;
  B.onRound = function (round) { if (prevRoundF3) prevRoundF3(round); const S = B.S; if (!S) return;
    if (S.rubble) S.rubble = S.rubble.filter(r => { if (r.until >= round) return true; if (S.cells[r.y] && S.cells[r.y][r.x] === "rubble") S.cells[r.y][r.x] = null; return false; });
    if (S.dust) S.dust = S.dust.filter(d => d.until >= round);
    for (const s of live()) if (s.expires && s.expires < round && alive(s)) { s.alive = false; s.gone = true; log(`${s.name} рассыпается.`); }
  };

  /* Каменный служка (9): «Каменная крошка» (крит по тебе −2), «Осколочный бросок» — 4 клетки, 1к6 + Сил, клетка цели — щебень на 2 раунда */
  P["stone-acolyte"] = { dmgFlat(u, { o, v }) { return o && o.crit && v > 1 ? -Math.min(2, v - 1) : 0; } };
  A["stone-acolyte"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Осколочный бросок: в кого?", within(u, 4).filter(t => dist(u, t) >= 2), cellsAround(u, 4), "attack"); },
    can(u) { return within(u, 4).some(t => dist(u, t) >= 2) ? true : "нет цели в 2–4 клетках"; },
    async run(u, pk, ctl) {
      const base = atkFor(u, "melee"), a = { id: "shard", n: "Осколочный бросок", hit: base ? base.hit : 3, dmg: { n: 1, s: 6, b: amod(u.abil.str) }, dt: "bludgeon", kind: "ranged", range: [4, 4] };
      const r = await B.doAttack(u, pk.unit, a, { onCommit: () => ctl.commit() });
      if (r && r.hit && alive(pk.unit)) { const t = pk.unit; for (const [x, y] of [[t.x + 1, t.y], [t.x - 1, t.y], [t.x, t.y + 1], [t.x, t.y - 1]]) rubbleAt(x, y, 2); }
      return !(r && r.cancelled);
    },
    ai(u) { const ts = within(u, 4).filter(t => dist(u, t) >= 2); return ts.length && !within(u, 1).length ? { unit: ts[0], score: 2 } : null; },
  };

  /* Пыльный херувим (9): «Песок в глаза» (первый попавший вблизи — помеха на следующую атаку), «Пыльная завеса» 2 × 2 на 2 раунда */
  P["dust-cherub"] = { onDamaged(u, { src, o }) { if (u.flags.sand || !src || !o || !o.melee) return; u.flags.sand = true; addStatus(src, "sanded", { k: 1, when: "end" }); fx(src, "песок в глаза", "bad"); } };
  A["dust-cherub"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) {
      ctl.commit(); const fr = friends(u).concat([u]).sort((a, b) => within(b, 1).length - within(a, 1).length)[0] || u, x0 = Math.min(B.W - 2, fr.x), y0 = Math.min(B.H - 2, fr.y);
      (B.S.dust ||= []).push({ cells: [[x0, y0], [x0 + 1, y0], [x0, y0 + 1], [x0 + 1, y0 + 1]], until: B.S.round + 2 });
      log(`${u.name} поднимает пыльную завесу.`, "skill"); fx(fr, "пыль", ""); const g = ui(); if (g) g.refresh(); return true;
    },
    ai(u) { return friends(u).some(o => within(o, 1).length) ? { score: 2.5 } : null; },
  };

  /* Кариатида (8): «Опора» (не двигалась в ход — +1 КД), «Обрушить свод» — радиус 1, Лов, 2к6 и сбит, щебень на 3 раунда */
  P["caryatid"] = { turnEnd(u) { u.flags.still = !(u.t && u.t.moved > 0); }, acBonus(u) { return u.flags.still ? 1 : 0; } };
  A["caryatid"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const dc = dcOf(u, "str");
      for (const t of within(u, 1)) { const sv = await save(t, "dex", dc, "Обрушить свод", ["prone"], u), d = roll(2, 6).total, v = sv.ok ? Math.floor(d / 2) : d;
        await B.applyDamage(u, t, [{ v, dt: "bludgeon", label: "Обрушить свод" }], { src: u }); if (!sv.ok && alive(t)) addStatus(t, "prone", { k: Infinity }); }
      for (let y = u.y - 1; y <= u.y + 1; y++) for (let x = u.x - 1; x <= u.x + 1; x++) if (!live().some(o => o.x === x && o.y === y)) rubbleAt(x, y, 3);
      log(`${u.name} обрушивает свод.`, "skill"); return true;
    },
    ai(u) { const n = within(u, 1).length; return n >= 2 ? { score: 4 + n } : null; },
  };

  /* Мраморный алебардист (8): «Стойка» (вошедший в досягаемость: спасбросок Силы или остановлен), «Перехват древком» (реакция) */
  P["marble-halberdier"] = {
    async reactEnter(e, mover, from) {
      const a = atkFor(e, "melee"); if (!a || e.side === mover.side) return; const r = a.reach || 1;
      if (dist(e, mover) > r || (from && B.distAt(e, mover, from[0], from[1]) <= r) || e.stanceRound === B.S.round) return; e.stanceRound = B.S.round;
      const sv = await save(mover, "str", dcOf(e, "str"), "Стойка алебардиста", ["stop"], e);
      if (!sv.ok && mover.t) { mover.t.move = Math.max(0, (mover.t.move || 0) - 2); if (!mover.t.move) mover.halted = true; log(`${e.name}: стойка — ${mover.name} теряет 2 клетки движения.`, "skill"); fx(mover, "−2 клетки", "bad"); }          // автор 03.11: провал — −2 клетки движения
    },
  };
  const prevRedirect = B.redirectAttack;
  B.redirectAttack = async function (att, tgt, atk, o) {
    if (atk && atk.kind === "melee" && !o.echo) for (const h of friends(tgt)) {
      if (!h.pass.includes("marble-halberdier") || !h.t || !h.t.react || (h.cd && h.cd["marble-halberdier"] > 0)) continue;
      const k = atkFor(h, "melee"); if (!k || dist(h, att) > (k.reach || 1) || !B.canSeeUnit(h, att)) continue;
      h.t.react = 0; if (B.setCd) B.setCd(h, "marble-halberdier", D.essCd["marble-halberdier"]); log(`${h.name}: перехват древком!`, "skill");
      const r = await B.doAttack(h, att, k, { echo: true, noRedirect: true });
      if (r && r.hit) { o.dis = (o.dis || []).concat(["перехват древком"]); }
      if (!alive(att) || att.down) return null;
      break;
    }
    return prevRedirect ? prevRedirect(att, tgt, atk, o) : null;
  };
  A["marble-halberdier"] = { time: "react", tgt() { return { type: "none" }; }, can() { return "срабатывает само, когда враг в досягаемости бьёт союзника"; }, async run() { return false; }, ai() { return null; } };

  /* Мраморный страж (7): «Обет защиты» (раз в раунд половина урона союзника рядом — на себя), «Стена веры» */
  B.shareDamage = async function (src, tgt, total, o) {
    for (const g of friends(tgt)) {
      if (!g.pass.includes("marble-guardian") || dist(g, tgt) > 1 || g.vowRound === B.S.round || g.id === tgt.id) continue;
      g.vowRound = B.S.round; const k = Math.floor(total / 2); if (k <= 0) break;
      log(`${g.name}: обет защиты — принимает ${k} урона за ${tgt.name}.`, "skill");
      await B.applyDamage(src, g, [{ v: k, dt: "bludgeon", label: "Обет защиты" }], { src, shared: true, pure: true });
      return total - k;
    }
    return total;
  };
  P["marble-guardian"] = {};
  A["marble-guardian"] = {
    time: "action", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const ally = friends(u).filter(o => dist(o, u) <= 1).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      addStatus(u, "faithwall", { k: 1, when: "start" }); if (ally) addStatus(ally, "faithwall", { k: 1, when: "start", data: { by: u.id } });
      log(`${u.name}: стена веры${ally ? " — и " + ally.name : ""}.`, "skill"); fx(u, "стена веры", "good"); return true; },
    ai(u) { return !has(u, "faithwall") && within(u, 1).length >= (friends(u).some(o => dist(o, u) <= 1) ? 1 : 2) ? { score: 18 } : null; },
  };

  /* Мраморная дева (7): «Ореол» (+1 к спасброскам союзников рядом), «Исцеляющий свет» 2к6 + Инт в 4 клетках */
  P["marble-saint"] = { saveAura(a, { u, ctx }) { if (u !== a && u.side === a.side && dist(a, u) <= 1) ctx.mods.push({ l: "Ореол", v: 1 }); } };
  A["marble-saint"] = {
    time: "action",
    tgt(u) { const fs = friends(u).concat([u]).filter(o => dist(o, u) <= 4 && o.hp < o.maxHp); return specUnit(u, "Исцеляющий свет: кого?", fs, cellsAround(u, 4), "buff"); },
    can(u) { return friends(u).concat([u]).some(o => dist(o, u) <= 4 && o.hp < o.maxHp) ? true : "все целы"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit, v = roll(2, 6).total + amod(u.abil.int), got = B.heal(t, v, u); log(`${u.name}: исцеляющий свет — ${t.name} +${got} ОЗ.`, "good"); fx(t, "+" + got, "good"); return true; },
    ai(u) { const t = friends(u).concat([u]).filter(o => dist(o, u) <= 4 && o.hp <= o.maxHp * 0.6).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; return t ? { unit: t, score: 16 } : null; },
  };

  /* Безликий скульптор (6): «Резец мастера» (призванные +3 ОЗ, +1 КД), «Изваять» — служка на 3 раунда; у камня/изваяния — кариатида */
  P["faceless-sculptor"] = {};
  const nearStone = u => { for (let y = u.y - 1; y <= u.y + 1; y++) for (let x = u.x - 1; x <= u.x + 1; x++) { const t = B.tinfo(x, y); if (t && (t.obstacle && /Изваяние|Валун|Сталагмит/.test(t.name || ""))) return [x, y]; } return null; };
  A["faceless-sculptor"] = {
    time: "action", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) {
      ctl.commit(); const st = nearStone(u), id = st ? "caryatid" : "stone-acolyte";
      const c = st && B.S.cells[st[1]] && B.S.cells[st[1]][st[0]] === "statue" ? (B.S.cells[st[1]][st[0]] = null, st) : B.freeCellsNear(u, 1, { size: 1, side: u.side, id: "tmps" })[0]; if (!c) return true;
      const m = B.monUnit(id, -1), mk = u.pass.includes("faceless-sculptor");
      Object.assign(m, { summon: true, kind: "carved", owner: u.id, side: u.side, idx: null, x: c[0], y: c[1], expires: B.S.round + 3 }); B.addUnit(m, u.id);
      const nm = id === "caryatid" ? "Ожившая кариатида" : "Изваянный служка"; Object.assign(m, { name: nm, base: nm, ess: [], noReward: true });
      if (mk) { m.maxHp += 3; m.hp += 3; m.ac += 1; }
      m.ai = Object.assign({}, m.ai, { noFlee: true, fleeHp: null, morale: null });
      log(`${u.name} изваивает: ${m.name} (3 раунда).`, "skill"); fx(m, "ожил", "bad"); return true;
    },
    ai(u) { const n = B.summonsOf(u).length; return n < 2 ? { score: n ? 18 : 40 } : null; },
  };

  /* ===== 2 этаж: гоблины под Угрозу (03.11) ===== */
  Object.assign(D.essCd, { "nasty-goblin": 2, "goblin-provoker": 4 });
  Object.assign(D.status, {
    taunted:  { name: "Раздразнён", good: false, ico: '<path d="M4 6h16v9H9l-5 4z"/><path d="M9 10h.01M15 10h.01"/>', desc: "Насмешник для него угрожающе важен: монстр скорее бьёт его, герой атакует других с помехой." },
    threatup: { name: "Задира", good: true, ico: '<path d="M4 9v6h4l6 4V5L8 9z"/>', desc: "Угроза +1: враги скорее бьют его." },
  });
  Object.assign(D.monTune, { "nasty-goblin": { role: "skirmisher", focus: ["weak", "nearest"], fleeHp: 0.4 }, "goblin-provoker": { role: "melee", focus: ["nearest"], fleeHp: 0.25 } });
  /* Противный гоблин (9): «Ловко на ногах», «Шутовская насмешка» */
  P["nasty-goblin"] = { saveMods(u, ctx) { if ((ctx.tags || []).includes("prone")) ctx.adv.push("ловко на ногах"); }, checkMods(u, ctx) { if ((ctx.tags || []).includes("prone")) ctx.adv.push("ловко на ногах"); } };
  A["nasty-goblin"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Шутовская насмешка: кого дразнить?", within(u, 6).filter(t => !has(t, "taunted")), cellsAround(u, 6), "debuff"); },
    can(u) { return within(u, 6).some(t => !has(t, "taunted")) ? true : "некого дразнить"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit, r = await save(t, "int", dcOf(u, "dex"), "Шутовская насмешка", ["taunt"], u);          // проверка Интеллекта — бросок Интеллекта против Сл
      if (r && r.ok) { log(`${t.name} не ведётся на насмешку ${u.name}.`); return true; }
      addStatus(t, "taunted", { k: 2, when: "end", data: { by: u.id, add: 1 } }); log(`${u.name} дразнит ${t.name}: Угроза насмешника для него +1 на 2 хода.`, "skill"); fx(t, "раздразнён", "bad"); return true;
    },
    ai(u) { const ts = within(u, 6).filter(t => !has(t, "taunted")); return ts.length ? { unit: ts.sort((a, b) => b.hp - a.hp)[0], score: 3 } : null; },
  };
  /* Гоблин-провокатор (8): «Вертлявый» (раз в раунд 16+ на к20 — попадание становится промахом), «Задиристый ор» */
  P["goblin-provoker"] = { async reactHit(u, ctx) { if (u.dodgeRound === B.S.round || (ctx.res && ctx.res.crit)) return false; u.dodgeRound = B.S.round; const d = roll(1, 20).total; if (d >= 16) { log(`${u.name} вертится и уходит от удара (${d}).`, "skill"); fx(u, "увернулся", "good"); return true; } return false; } };
  A["goblin-provoker"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can(u) { return within(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) {
      ctl.commit(); const es = within(u, 2);
      for (const t of es) { const v = roll(1, 4).total; await B.applyDamage(u, t, [{ v, dt: "thunder", label: "Задиристый ор" }], { src: u }); if (alive(t) && u.side === "mon") addStatus(t, "taunted", { k: 2, when: "end", data: { by: u.id, add: 1 } }); }
      addStatus(u, "threatup", { k: 2, when: "end", data: { add: 1 } });
      log(`${u.name} задиристо орёт: ${es.length} ${es.length === 1 ? "враг" : "врага"} получают звуком, Угроза +1 на 2 хода.`, "skill"); fx(u, "задира", "good"); return true;
    },
    ai(u) { return within(u, 2).length ? { score: 3 } : null; },
  };

  /* ===== 3 этаж: Охотничьи угодья (03.11) ===== */
  Object.assign(D.essCd, { "bone-ranger": 3, "thorn-hound": 3, "grey-vulture": 2, "pack-leader": 4, "stone-elk": 3, "iron-fox": 2, "glen-warden": 4, "tracker-hunter": 3, "keen-raven": 3, "silent-predator": 99 });
  Object.assign(D.status, {
    thornguard: { name: "Шипы наружу", good: true, ico: '<path d="M12 2l2 6 6-2-4 5 5 4-6 1 1 6-4-4-4 4 1-6-6-1 5-4-4-5 6 2z"/>', desc: "Защита +2 до начала своего хода." },
    packmark:   { name: "Цель стаи", good: false, ico: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>', desc: "Стая бьёт с преимуществом." },
    packhowl:   { name: "Загонный вой", good: true, ico: '<path d="M4 9v6h4l6 4V5L8 9z"/>', desc: "+1 клетка скорости и +1 к попаданию." },
    elkwall:    { name: "Стеной", good: true, ico: '<path d="M4 20V6h16v14z"/>', desc: "Защита +2, не сдвинуть; соседям +2 Уворот от дальних атак." },
    irondust:   { name: "Железная пыль", good: false, ico: '<circle cx="8" cy="9" r="1"/><circle cx="14" cy="7" r="1"/><circle cx="12" cy="13" r="1"/><circle cx="17" cy="12" r="1"/>', desc: "−2 к попаданию." },
    trailmark:  { name: "На следу", good: false, ico: '<path d="M7 18c0-3 2-4 2-7M15 18c0-3 2-4 2-7"/><circle cx="9" cy="8" r="2"/><circle cx="17" cy="8" r="2"/>', desc: "Следующая дальняя атака союзника следопыта по нему +2." },
    weakscent:  { name: "Чует слабого", good: true, ico: '<path d="M12 4c4 4 4 12 0 16-4-4-4-12 0-16z"/>', desc: "+2 к попаданию по целям с половиной ОЗ и меньше." },
  });
  Object.assign(D.monTune, {
    "bone-ranger": { role: "ranged", keep: 3, focus: ["weak", "nearest"], fleeHp: 0.3 }, "thorn-hound": { role: "swarm", circle: true, focus: ["weak", "nearest"], fleeHp: 0.3 },
    "grey-vulture": { role: "skirmisher", hitRun: true, focus: ["wounded", "weak"], fleeHp: 0.35 }, "pack-leader": { role: "swarm", focus: ["weak", "nearest"], fleeHp: 0.2 },
    "stone-elk": { role: "brute", focus: ["nearest"], noFlee: true }, "iron-fox": { role: "skirmisher", focus: ["weak", "nearest"], fleeHp: 0.3 },
    "glen-warden": { role: "brute", focus: ["attacker", "nearest"], noFlee: true }, "tracker-hunter": { role: "ranged", keep: 4, focus: ["weak", "nearest"], noFlee: true },
    "keen-raven": { role: "ranged", keep: 4, focus: ["weak", "nearest"], fleeHp: 0.25 }, "silent-predator": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true, hide: true },
  });
  const rangedAtk = u => B.attacksOf(u).find(a => a.kind === "ranged") || null;
  /* Костяной егерь (9) */
  P["bone-ranger"] = {
    turnEnd(u) { u.flags.shotLast = !!(u.t && u.t.shot); },
    attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind === "ranged") { if (!u.flags.shotLast) ctx.mods.push({ l: "Терпеливый прицел", v: 2 }); if (u.t) u.t.shot = true; } },
  };
  A["bone-ranger"] = attackRider({ name: "Стрела в сустав", kind: "ranged", aiBonus: 2.5, onHit: async (t, u) => { if (!alive(t) || t.down) return; const sv = await save(t, "con", dcOf(u, "dex"), "Стрела в сустав", ["slow"], u); if (!sv.ok) { addStatus(t, "slowed", { k: 2, when: "end", data: { add: -2 } }); fx(t, "хромает", "bad"); } } });
  /* Шипастая гончая (9) */
  P["thorn-hound"] = {
    async onDamaged(u, { src, o }) {
      if (!src || !o || !o.melee || o.thorns || !alive(src)) return;
      await B.applyDamage(u, src, [{ v: 1, dt: "pierce", label: "Шипастая шкура" }], { src: u, thorns: true });
      const es = within(u, 1); if (es.length >= 2 && alive(u) && !u.down && !(u.cd && u.cd["thorn-hound"] > 0) && u.t && u.t.react) {
        u.t.react = 0; B.setCd(u, "thorn-hound", D.essCd["thorn-hound"]); addStatus(u, "thornguard", { k: 1, when: "start", data: { prot: 2 } }); log(`${u.name}: шипы наружу!`, "skill");
        for (const e of es) await B.applyDamage(u, e, [{ v: roll(1, 4).total, dt: "pierce", label: "Шипы наружу" }], { src: u, thorns: true });
      }
    },
  };
  A["thorn-hound"] = { time: "react", tgt() { return { type: "none" }; }, can() { return "срабатывает само, когда тебя окружили"; }, async run() { return false; }, ai() { return null; } };
  /* Сизый гриф (9) */
  P["grey-vulture"] = {
    dmgOut(u) { const t = B.tinfo(u.x, u.y); return (t && t.elevated) || B.isFlying(u) ? 2 : 0; },
    attackMods(u, ctx) { if (has(u, "weakscent") && ctx.tgt && ctx.tgt.hp <= ctx.tgt.maxHp / 2) ctx.mods.push({ l: "Чует слабого", v: 2 }); },
  };
  A["grey-vulture"] = { time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "weakscent", { k: 1, when: "end" }); fx(u, "чует слабого", "good"); return true; },
    ai(u) { return enemiesOf(u).some(e => e.hp <= e.maxHp / 2 && dist(u, e) <= 6) ? { score: 3 } : null; } };
  /* Вожак гончих (8) */
  P["pack-leader"] = {
    onHitDealt(u, { tgt }) { if (!tgt || (u.flags.packRound != null && B.S.round - u.flags.packRound < 3)) return; u.flags.packRound = B.S.round; addStatus(tgt, "packmark", { k: 1, when: "end", data: { by: u.id } }); fx(tgt, "цель стаи", "bad"); },
    attackAura(a, { att, tgt, ctx }) { const m = has(tgt, "packmark"); if (m && m.data && m.data.by === a.id && att.id !== a.id) ctx.adv.push("цель стаи"); if (has(att, "packhowl")) ctx.mods.push({ l: "Загонный вой", v: 1 }); },
  };
  A["pack-leader"] = { time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const g = friends(u).filter(o => dist(o, u) <= 4); for (const o of g) addStatus(o, "packhowl", { k: 1, when: "end" }); log(`${u.name} воет: стая быстрее и точнее (${g.length}).`, "skill"); fx(u, "вой", "good"); return true; },
    ai(u) { return friends(u).filter(o => dist(o, u) <= 4).length >= 2 ? { score: 3 } : null; } };
  /* Каменный лось (8) */
  P["stone-elk"] = {
    async attackDone(u, { tgt, res, atk }) { if (res && res.hit && atk && atk.kind === "melee" && u.t && u.t.straight >= 2 && alive(tgt) && !tgt.down && tgt.size <= u.size) { await B.push(tgt, u.x, u.y, 1); fx(tgt, "отброшен", "bad"); } },
    saveMods(u, ctx) { if (has(u, "elkwall") && (ctx.tags || []).some(t => ["prone", "shove", "push"].includes(t))) ctx.adv.push("стеной"); },
    acAura(a, { tgt, ctx }) { return has(a, "elkwall") && tgt !== a && dist(a, tgt) <= 1 && ctx && ctx.atk && ctx.atk.kind !== "melee" ? 2 : 0; },
  };
  A["stone-elk"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return has(u, "elkwall") ? "уже стоит стеной" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "elkwall", { k: 1, when: "start", data: { prot: 2 } }); log(`${u.name} встаёт стеной.`, "skill"); fx(u, "стеной", "good"); return true; },
    ai(u) { return within(u, 1).length >= 2 && u.hp < u.maxHp * 0.7 ? { score: 12 } : null; } };
  /* Железная лиса (8) */
  P["iron-fox"] = {
    onMissedBy(u, { att, atk }) { if (atk && atk.kind === "melee" && att) u.flags.feint = att.id; },
    attackMods(u, ctx) { if (ctx.tgt && u.flags.feint === ctx.tgt.id) { ctx.adv.push("обманный финт"); u.flags.feint = null; } },
  };
  A["iron-fox"] = { time: "bonus",
    tgt(u) { return specUnit(u, "Железная пыль: в кого?", within(u, 3).filter(t => !has(t, "irondust")), cellsAround(u, 3), "debuff"); },
    can(u) { return within(u, 3).some(t => !has(t, "irondust")) ? true : "нет цели"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit, sv = await save(t, "con", dcOf(u, "dex"), "Железная пыль", ["blind"], u); if (!sv.ok) { addStatus(t, "irondust", { k: 1, when: "end", data: { atkMod: -2 } }); fx(t, "пыль в глазах", "bad"); } return true; },
    ai(u) { const ts = within(u, 3).filter(t => !has(t, "irondust")); return ts.length ? { unit: ts[0], score: 2.5 } : null; } };
  /* Рогатый страж лощин (7) */
  P["glen-warden"] = {
    attackMods(u, ctx) { if (u.t && !(u.t.moved > 0)) ctx.mods.push({ l: "Корни лощины", v: 1 }); },
    dmgOut(u) { return u.t && !(u.t.moved > 0) ? 1 : 0; },
  };
  A["glen-warden"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const dc = dcOf(u, "str");
      for (const t of within(u, 1)) { const v = roll(2, 8).total + amod(u.abil.str), sv = await save(t, "str", dc, "Ветвистый удар", ["prone"], u); await B.applyDamage(u, t, [{ v, dt: "pierce", label: "Ветвистый удар" }], { src: u, melee: true }); if (!sv.ok && alive(t)) addStatus(t, "prone", { k: Infinity }); }
      log(`${u.name}: ветвистый удар.`, "skill"); return true; },
    ai(u) { const n = within(u, 1).length; return n >= 2 ? { score: 10 + n * 4 } : null; } };
  /* Следопыт-охотник (7) */
  P["tracker-hunter"] = { attackAura(a, { att, tgt, ctx }) { const m = has(tgt, "trailmark"); if (m && m.data && m.data.by === a.id && att.id !== a.id && ctx.atk && ctx.atk.kind === "ranged") { ctx.mods.push({ l: "На следу", v: 2 }); removeStatus(tgt, "trailmark"); } } };
  A["tracker-hunter"] = attackRider({ name: "Выстрел в след", kind: "ranged", aiBonus: 3, onHit: async (t, u) => { if (alive(t) && !t.down) { addStatus(t, "trailmark", { k: 2, when: "end", data: { by: u.id } }); fx(t, "на следу", "bad"); } } });
  /* Зоркий ворон (7): «Сторожевой» (у монстра — всегда; у героя — в Обороне), «Взгляд сверху» */
  P["keen-raven"] = {
    async reactEnter(e, mover, from) {
      if (e.side === mover.side || (e.side === "hero" && !has(e, "dodging")) || e.watchRound === B.S.round) return;
      const a = rangedAtk(e); if (!a || !mover.t || mover.t.startX == null) return;
      const d0 = B.distAt(e, mover, mover.t.startX, mover.t.startY); if (d0 <= 2 || d0 > (a.range ? a.range[0] : 6) || dist(e, mover) > (a.range ? a.range[0] : 6)) return;
      e.watchRound = B.S.round; e.t.react = 0; log(`${e.name}: сторожевой — перо в спину.`, "skill");
      await B.doAttack(e, mover, a, { bonusHit: -3, bonusLabel: "Сторожевой", echo: true, noRedirect: true });
    },
  };
  A["keen-raven"] = { time: "action", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); let n = 0;
      for (const e of enemiesOf(u)) if (dist(u, e) <= 4 && has(e, "hidden")) { removeStatus(e, "hidden"); n++; }
      for (const o of B.S.objs || []) if (o.kind === "trap" && o.owner !== u.side && Math.max(Math.abs(o.x - u.x), Math.abs(o.y - u.y)) <= 4) { o.noticed = o.noticed || []; for (const f of live().filter(x => x.side === u.side)) if (!o.noticed.includes(f.id)) o.noticed.push(f.id); o.hidden = false; n++; }
      log(`${u.name}: взгляд сверху — открыто ${n}.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { return enemiesOf(u).some(e => dist(u, e) <= 4 && has(e, "hidden")) ? { score: 8 } : null; } };
  /* Тихий хищник (6): «Удар из тишины» */
  P["silent-predator"] = {
    turnEnd(u) { u.flags.stillLast = !(u.t && u.t.moved > 0); },
    attackMods(u, ctx) { if (has(u, "hidden") && ctx.tgt && ctx.tgt.flags && ctx.tgt.flags.stillLast) { ctx.autoCrit = true; ctx.notes.push("удар из тишины"); } },
  };
  A["silent-predator"] = { time: "action", tgt() { return { type: "none" }; }, can() { return "работает вне боя"; }, async run() { return false; }, ai() { return null; } };

  /* ===== 3 этаж: Пылающие земли (03.11; черновик) ===== */
  Object.assign(D.essCd, { "coal-beetle": 3, "ember-salamander": 2, "ash-executioner": 3, "brazier-golem": 4, "ember-reaper": 3, "magma-wyrm": 4, "forge-smith": 4 });
  Object.assign(D.monTune, {
    "coal-beetle": { role: "ranged", keep: 2, focus: ["nearest"], fleeHp: 0.3 }, "ember-salamander": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, "ash-executioner": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "brazier-golem": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "ember-reaper": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "magma-wyrm": { role: "brute", focus: ["nearest"], noFlee: true }, "forge-smith": { role: "brute", focus: ["attacker", "nearest"], noFlee: true },
  });
  const fireAt = (x, y, rounds) => { const S = B.S; if (!S.cells[y] || x < 0 || x >= B.W) return; const c = S.cells[y][x]; if (c && c !== "fire" && !(D.terrain[c] || {}).flammable && c !== "rubble") return; S.cells[y][x] = "fire"; (S.tmpFire ||= []).push({ x, y, until: S.round + rounds }); };
  const fireNear = (u, r) => { for (let y = u.y - r; y <= u.y + r; y++) for (let x = u.x - r; x <= u.x + r; x++) if (B.S.cells[y] && B.S.cells[y][x] === "fire") return [x, y]; return null; };
  const prevRoundFire = B.onRound;
  B.onRound = function (round) { if (prevRoundFire) prevRoundFire(round); const S = B.S; if (!S || !S.tmpFire) return; S.tmpFire = S.tmpFire.filter(f => { if (f.until >= round) return true; if (S.cells[f.y] && S.cells[f.y][f.x] === "fire") S.cells[f.y][f.x] = null; return false; }); };
  const saveDmg = async (u, t, abil, dc, dice, dt, label, tags) => { const sv = await save(t, abil, dc, label, tags || [], u), d = roll(dice[0], dice[1]).total + (dice[2] || 0), v = sv.ok ? Math.floor(d / 2) : d; await B.applyDamage(u, t, [{ v, dt, label }], { src: u }); return sv; };
  /* Угольный жук (9): «Жаропрочный», «Плевок углём» */
  P["coal-beetle"] = { resist(u, { dt }) { return dt === "fire"; }, immune(u, { id }) { return id === "burning"; } };
  A["coal-beetle"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Плевок углём: в кого?", within(u, 4), cellsAround(u, 4), "attack"); },
    can(u) { return within(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) {
      const base = atkFor(u, "melee"), a = { id: "coal", n: "Плевок углём", hit: base ? base.hit : 3, dmg: { n: 1, s: 6, b: amod(u.abil.con) }, dt: "fire", kind: "ranged", range: [4, 4] };
      const r = await B.doAttack(u, pk.unit, a, { onCommit: () => ctl.commit() }); if (r && r.hit && pk.unit) fireAt(pk.unit.x, pk.unit.y, 2); const g = ui(); if (g) g.refresh(); return !(r && r.cancelled);
    },
    ai(u) { const ts = within(u, 4).filter(t => dist(u, t) >= 2); return ts.length ? { unit: ts[0], score: 3 } : null; },
  };
  /* Огненная саламандра (9): «Огненный след», «Хлёст хвостом» */
  P["ember-salamander"] = { turnStart(u) { u.trailFrom = [u.x, u.y]; }, turnEnd(u) { const f = u.trailFrom; u.trailFrom = null; if (f && (f[0] !== u.x || f[1] !== u.y)) { fireAt(f[0], f[1], 1); const g = ui(); if (g) g.refresh(); } } };
  A["ember-salamander"] = {
    time: "bonus",
    tgt(u) { return specUnit(u, "Хлёст хвостом: кого?", within(u, 1), cellsAround(u, 1), "attack"); },
    can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit || within(u, 1)[0]; if (!t) return true;
      const sv = await save(t, "dex", dcOf(u, "dex"), "Хлёст хвостом", ["push"], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "fire", label: "Хлёст хвостом" }], { src: u }); if (alive(t) && B.push) await B.push(t, u.x, u.y, 1); }
      log(`${u.name} хлещет хвостом.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts[0], score: 4 } : null; },
  };
  /* Жаровня-голем (8): «Угли в чреве», «Опрокинуть жаровню» */
  P["brazier-golem"] = { turnStart(u) { if (fireNear(u, 1) && u.hp < u.maxHp) { B.heal(u, 2, u); fx(u, "+2", "good"); } } };
  A["brazier-golem"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 2).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = within(u, 2).sort((a, b) => dist(u, a) - dist(u, b))[0]; const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y);
      const cells = [[u.x + dx, u.y + dy], dx && dy ? [u.x + dx, u.y] : [u.x + dx + (dy ? 1 : 0), u.y + dy + (dx ? 1 : 0)], dx && dy ? [u.x, u.y + dy] : [u.x + dx - (dy ? 1 : 0), u.y + dy - (dx ? 1 : 0)]];
      for (const [x, y] of cells) { fireAt(x, y, 3); for (const e of enemiesOf(u).filter(e => footprint(e).some(([a, b]) => a === x && b === y))) await saveDmg(u, e, "dex", dcOf(u, u.hero ? "int" : "con"), [2, 6], "fire", "Опрокинуть жаровню"); }          // у героя — от Интеллекта (эссенция под мага)
      log(`${u.name} опрокидывает жаровню.`, "skill"); const g = ui(); if (g) g.refresh(); return true;
    },
    ai(u) { return within(u, 1).length ? { score: 10 + within(u, 1).length * 3 } : null; },
  };
  /* Жнец углей (7): «Жатва жара», «Пепельная коса» */
  P["ember-reaper"] = { onHitDealt(u, { tgt }) { if (tgt && (tgt.down || !alive(tgt))) { u.temp = Math.max(u.temp || 0, 5); fx(u, "жатва", "good"); } } };
  A["ember-reaper"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) {
      const a = atkFor(u, "melee"); if (!a) return false; ctl.commit();
      for (const t of within(u, 1).slice(0, 2)) { const r = await B.doAttack(u, t, a, { extra: [{ n: 1, s: 6, b: 0, dt: "fire", label: "Пепельная коса" }], noRedirect: true }); if (r && r.hit && alive(t)) addStatus(t, "burning", { k: 2, when: "end" }); }
      return true;
    },
    ai(u) { return within(u, 1).length >= 2 ? { score: 20 } : null; },
  };
  /* Магмовый змей (7): «Раскалённая чешуя», «Лавовый плевок» */
  P["magma-wyrm"] = { onDamaged(u, { src, o }) { if (!src || !src.hero || !o || !o.melee || !o.ctx || !o.ctx.atk || src.scaleRound === B.S.round) return; src.scaleRound = B.S.round; if (B.wearWeapon) { B.wearWeapon(src, o.ctx.atk, 1); log(`${src.name}: оружие тупится о раскалённую чешую.`); } } };
  A["magma-wyrm"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Лавовый плевок: в сторону кого?", within(u, 4), cellsAround(u, 4), "attack"); },
    can(u) { return within(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) {
      ctl.commit(); const cells = B.lineCells(u, pk.unit).slice(0, 4).concat([[pk.unit.x, pk.unit.y]]);
      const hit = new Set(); for (const [x, y] of cells) { fireAt(x, y, 2); for (const e of enemiesOf(u)) if (!hit.has(e.id) && footprint(e).some(([a, b]) => a === x && b === y)) { hit.add(e.id); await saveDmg(u, e, "dex", dcOf(u, "con"), [2, 8], "fire", "Лавовый плевок"); } }
      log(`${u.name} плюётся лавой.`, "skill"); const g = ui(); if (g) g.refresh(); return true;
    },
    ai(u) { const ts = within(u, 4); return ts.length ? { unit: ts.sort((a, b) => b.hp - a.hp)[0], score: 14 } : null; },
  };
  /* Пепельный палач (7): «Палаческий замах», «Приговор» */
  const twoHandAtk = (u, a) => !!a && a.kind === "melee" && (u.hero ? !!(a.w && a.w.group !== "ranged" && typeof isTwoHandedWeapon === "function" && isTwoHandedWeapon(a.w)) : true);
  P["ash-executioner"] = { attackMods(u, ctx) { if (twoHandAtk(u, ctx.atk)) { ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; ctx.notes && ctx.notes.push("палаческий замах: +2 урона"); } } };
  A["ash-executioner"] = {
    time: "action",
    tgt(u) { return specUnit(u, "Приговор: кого?", within(u, 1), cellsAround(u, 1), "attack"); },
    can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false;
      const low = t.hp <= t.maxHp / 2; const r = await B.doAttack(u, t, a, { extra: low ? [{ n: 2, s: 6, b: 0, dt: a.dt || "slash", label: "Приговор" }] : [], onCommit: () => ctl.commit() });
      return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1).filter(t => t.hp <= t.maxHp / 2); return ts.length ? { unit: ts[0], score: 18 } : null; },
  };
  /* Кузнец горнила (6): «Закалённый удар», «Удар о наковальню» */
  P["forge-smith"] = {
    attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind === "melee" && ctx.atk.dt === "bludgeon") ctx.extra.push({ n: 1, s: 4, b: 0, dt: "fire", label: "Закалённый удар" }); },
    onHitDealt(u, { tgt, res }) { if (res && res.crit && tgt && alive(tgt) && !tgt.down) addStatus(tgt, "prone", { k: Infinity }); },
  };
  A["forge-smith"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); for (const t of within(u, 2)) { const sv = await saveDmg(u, t, "con", dcOf(u, "str"), [2, 6], "bludgeon", "Удар о наковальню", ["stun"]); if (!sv.ok && alive(t)) addStatus(t, "stunned", { k: 1, when: "end" }); } log(`${u.name} бьёт о наковальню.`, "skill"); return true; },
    ai(u) { const n = within(u, 2).length; return n >= 2 ? { score: 12 + n * 4 } : null; },
  };

  /* ===== 3 этаж: Зона ловушек (03.11) ===== */
  Object.assign(D.essCd, { "trap-crab": 3, "wire-spider": 2, "bolt-golem": 3, "trap-master": 2, "boulder-beetle": 3, "trap-queen": 3 });
  Object.assign(D.monTune, {
    "trap-crab": { role: "brute", focus: ["nearest"], fleeHp: 0.25 }, "wire-spider": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 },
    "bolt-golem": { role: "ranged", keep: 3, focus: ["weak", "nearest"], noFlee: true }, "trap-master": { role: "ranged", keep: 3, focus: ["weak", "nearest"], fleeHp: 0.25 },
    "boulder-beetle": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "trap-queen": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  const freeTrapCells = (u, r) => cellsAround(u, r).filter(([x, y]) => B.canStand({ ...u, size: 1, x, y, id: "tmp" }, x, y) && !B.S.objs.some(o => o.x === x && o.y === y) && !B.tinfo(x, y)?.obstacle);
  const setTrap = (u, x, y, o = {}) => { const tr = { id: "t" + Math.random().toString(36).slice(2, 7), kind: "trap", x, y, dc: o.dc || dcOf(u, "dex"), hidden: true, owner: u.side, by: u.id, dmg: o.dmg || "2к6", dt: "pierce", noticed: [], ...(o.wire ? { wire: true } : {}) };
    if (u.side === "hero") for (const e of enemiesOf(u)) if (B.passivePerceptionOf(e) >= tr.dc + 2) tr.noticed.push(e.id);
    B.S.objs.push(tr); return tr; };
  const myTraps = u => B.S.objs.filter(o => o.kind === "trap" && o.by === u.id);
  const nearestFoeCell = (u, cells) => { const es = enemiesOf(u); if (!es.length || !cells.length) return null; const near = es.reduce((a, b) => (dist(u, a) < dist(u, b) ? a : b)); return cells.sort((a, b) => distCell(near, a[0], a[1]) - distCell(near, b[0], b[1]))[0]; };
  /* Капкан-краб (9): «Вросший капкан», «Хват клешнёй» */
  P["trap-crab"] = {
    async reactEnter(e, mover, from) {
      if (e.side === mover.side || e.crabUsed || dist(e, mover) > 1 || (from && B.distAt(e, mover, from[0], from[1]) <= 1)) return; e.crabUsed = true;
      const sv = await save(mover, "dex", dcOf(e, "str"), "Вросший капкан", ["restrain"], e);
      if (!sv.ok && alive(mover)) { addStatus(mover, "restrained", { k: 1, when: "end" }); if (mover.t) mover.t.move = 0; mover.halted = true; log(`${e.name}: капкан защёлкнулся на ${mover.name}.`, "skill"); fx(mover, "в капкане", "bad"); }
    },
  };
  A["trap-crab"] = {
    time: "action", tgt(u) { return specUnit(u, "Хват клешнёй: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"); if (!a || !pk.unit) return false; const r = await B.doAttack(u, pk.unit, a, { onCommit: () => ctl.commit() }); if (r && r.hit && alive(pk.unit)) { addStatus(pk.unit, "restrained", { k: 2, when: "end" }); fx(pk.unit, "схвачен", "bad"); } return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "restrained")); return ts.length ? { unit: ts[0], score: 8 } : null; },
  };
  /* Проволочный паук (9): «Чуткие нити», «Растяжка» */
  P["wire-spider"] = { attackMods(u, ctx) { const t = ctx.tgt; if (t && (has(t, "prone") || has(t, "restrained") || has(t, "trapped"))) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  A["wire-spider"] = {
    time: "bonus", secret: true,
    tgt(u) { return { type: "cell", prompt: "Растяжка: в какую клетку?", cells: freeTrapCells(u, 2) }; },
    can(u) { return myTraps(u).length >= 3 ? "уже 3 растяжки" : freeTrapCells(u, 2).length ? true : "нет места"; },
    async run(u, pk, ctl) { ctl.commit(); const [x, y] = pk.cell; setTrap(u, x, y, { dmg: "1к4", wire: true }); log(u.side === "hero" ? `${u.name} натягивает растяжку.` : `${u.name} возится у камней.`); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { if (myTraps(u).length >= 3) return null; const cell = nearestFoeCell(u, freeTrapCells(u, 2)); return cell ? { cell, score: 4 } : null; },
  };
  /* Самострел-голем (8): «Станковая стрельба», «Залп»; тело — «Неповоротливый» */
  P["bolt-golem"] = { turnStart(u) { u.standFrom = [u.x, u.y]; }, attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind === "ranged" && u.standFrom && u.standFrom[0] === u.x && u.standFrom[1] === u.y) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  P["body:bolt-golem"] = { defendMods(t, ctx) { if (ctx.atk && ctx.atk.kind === "melee") ctx.adv.push("неповоротлив вблизи"); } };
  A["bolt-golem"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 6).length ? true : "нет целей в 6 клетках"; },
    async run(u, pk, ctl) { const a = atkFor(u, "ranged"); if (!a) return false; ctl.commit(); for (const t of within(u, 6).slice(0, 3)) await B.doAttack(u, t, a, { noRedirect: true }); log(`${u.name}: залп.`, "skill"); return true; },
    ai(u) { const n = within(u, 6).length; return n >= 2 ? { score: 10 + n * 3 } : null; },
  };
  /* Мастер ловушек (7): «Скрытые механизмы», «Взвести ловушку»; монстр в начале боя прячет 3 ловушки */
  P["trap-master"] = { trapBonus() { return true; } };
  P["body:trap-master"] = { turnStart(u) { if (u.side !== "mon" || u.fieldSet) return; u.fieldSet = true; const es = enemiesOf(u); for (let k = 0; k < 3; k++) { const cells = []; for (const e of es) for (const c of cellsAround(e, 2)) if (B.canStand({ ...u, size: 1, x: c[0], y: c[1], id: "tmp" }, c[0], c[1]) && !B.S.objs.some(o => o.x === c[0] && o.y === c[1]) && dist({ x: c[0], y: c[1] }, e) >= 1) cells.push(c); if (!cells.length) break; const [x, y] = cells[Math.floor(Math.random() * cells.length)]; setTrap(u, x, y, { dmg: "2к6", dc: dcOf(u, "int") }); } log(`${u.name} что-то прячет в траве.`); } };
  A["trap-master"] = {
    time: "bonus", secret: true,
    tgt(u) { return { type: "cell", prompt: "Взвести ловушку: в какую клетку?", cells: freeTrapCells(u, 2) }; },
    can(u) { return myTraps(u).length >= 3 + (u.side === "mon" ? 3 : 0) ? "уже 3 ловушки" : freeTrapCells(u, 2).length ? true : "нет места"; },
    async run(u, pk, ctl) { ctl.commit(); const [x, y] = pk.cell; setTrap(u, x, y, { dmg: "2к6", dc: dcOf(u, "int") }); log(u.side === "hero" ? `${u.name} взводит ловушку.` : `${u.name} возится у земли.`); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { if (myTraps(u).length >= 6) return null; const cell = nearestFoeCell(u, freeTrapCells(u, 2)); return cell ? { cell, score: 3 } : null; },
  };
  /* Валун-жук (7): «Инерция», «Кувырок-таран» */
  P["boulder-beetle"] = { turnStart(u) { u.rollFrom = [u.x, u.y]; }, attackMods(u, ctx) { if (!ctx.atk || ctx.atk.kind !== "melee" || !u.rollFrom) return; const n = Math.min(4, Math.max(Math.abs(u.x - u.rollFrom[0]), Math.abs(u.y - u.rollFrom[1]))); if (n) ctx.dmgPlus = (ctx.dmgPlus || 0) + n; } };
  A["boulder-beetle"] = {
    time: "action", tgt(u) { return specUnit(u, "Кувырок-таран: на кого?", within(u, 5), cellsAround(u, 5), "attack"); }, can(u) { return within(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) {
      ctl.commit(); const t = pk.unit; if (!t) return true; const line = B.lineCells(u, t).slice(0, 4), hit = new Set(); let last = null;
      for (const [x, y] of line) { const foes = enemiesOf(u).filter(e => !hit.has(e.id) && footprint(e).some(([a, b]) => a === x && b === y)); for (const e of foes) { hit.add(e.id); const sv = await saveDmg(u, e, "str", dcOf(u, "con"), [2, 6], "bludgeon", "Кувырок-таран"); if (!sv.ok && alive(e) && !e.down) addStatus(e, "prone", { k: Infinity }); } if (!foes.length && B.canStand(u, x, y)) last = [x, y]; else if (foes.length) break; }
      if (last) { u.x = last[0]; u.y = last[1]; } log(`${u.name} катится тараном.`, "skill"); const g = ui(); if (g) g.refresh(); return true;
    },
    ai(u) { const ts = within(u, 5).filter(t => dist(u, t) >= 2); return ts.length ? { unit: ts[0], score: 14 } : null; },
  };
  /* Королева ловушек (6): «Знаток механизмов», «Ловчий механизм»; тело — «Сменные механизмы» и 4 ловушки на старте */
  P["trap-queen"] = { trapImmune() { return true; } };
  P["body:trap-queen"] = {
    turnStart(u) {
      if (u.side === "mon" && !u.fieldSet) { u.fieldSet = true; const es = enemiesOf(u); for (let k = 0; k < 4; k++) { const e = es[k % Math.max(1, es.length)]; if (!e) break; const cells = cellsAround(e, 2).filter(([x, y]) => B.canStand({ ...u, size: 1, x, y, id: "tmp" }, x, y) && !B.S.objs.some(o => o.x === x && o.y === y)); if (!cells.length) continue; const [x, y] = cells[Math.floor(Math.random() * cells.length)]; setTrap(u, x, y, { dmg: "2к6", dc: dcOf(u, "int") }); } }
      removeStatus(u, "queenshell"); removeStatus(u, "queenlegs");
      if (B.S.round % 2) { addStatus(u, "queenshell", { k: 1, when: "start", data: { prot: 2 } }); fx(u, "панцирь", ""); } else { addStatus(u, "queenlegs", { k: 1, when: "start", data: { atkMod: 2 } }); fx(u, "паучьи лапы", ""); }
    },
  };
  A["trap-queen"] = {
    time: "action", tgt() { return { type: "none" }; },
    can(u) { return B.S.objs.some(o => o.kind === "trap") || u.side === "hero" ? true : "ловушек нет"; },
    async run(u, pk, ctl) {
      ctl.commit(); const traps = B.S.objs.filter(o => o.kind === "trap"), hit = new Set();
      for (const tr of traps) for (const e of enemiesOf(u)) if (!hit.has(e.id) && footprint(e).some(([x, y]) => Math.max(Math.abs(x - tr.x), Math.abs(y - tr.y)) <= 1)) { hit.add(e.id); await saveDmg(u, e, "dex", dcOf(u, "int"), [2, 6], "pierce", "Ловчий механизм"); }
      B.S.objs = B.S.objs.filter(o => !(o.kind === "trap" && traps.includes(o) && o.owner !== u.side));
      for (let k = 0; k < 2; k++) { const cell = nearestFoeCell(u, freeTrapCells(u, 3)); if (cell) setTrap(u, cell[0], cell[1], { dmg: "2к6", dc: dcOf(u, "int") }); }
      log(`${u.name}: щелчок — все механизмы срабатывают разом.`, "skill"); const g = ui(); if (g) g.refresh(); return true;
    },
    ai(u) { const traps = B.S.objs.filter(o => o.kind === "trap"); const n = enemiesOf(u).filter(e => traps.some(tr => Math.max(Math.abs(e.x - tr.x), Math.abs(e.y - tr.y)) <= 1)).length; return n ? { score: 10 + n * 6 } : null; },
  };

  /* ===== 3 этаж: Ведьмин лес (04.11) ===== */
  Object.assign(D.essCd, { mourner: 3, changeling: 2, "lost-trail": 3, "lost-wanderer": 3, scarecrow: 4, "witch-owl": 3, "failed-specimen": 3, "maid-shade": 3, "witch-cat": 3, "fog-lantern": 3 });
  Object.assign(D.monTune, {
    mourner: { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, changeling: { role: "swarm", circle: true, focus: ["nearest"], noFlee: true },
    "lost-trail": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, "lost-wanderer": { role: "brute", focus: ["attacker", "nearest"], noFlee: true },
    scarecrow: { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "witch-owl": { role: "skirmish", focus: ["weak"], fleeHp: 0.3 },
    "failed-specimen": { role: "brute", focus: ["nearest"], noFlee: true }, "maid-shade": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true },
    "witch-cat": { role: "skirmish", focus: ["weak"], fleeHp: 0.25 }, "fog-lantern": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  const freeCellsIn = (x0, y0, r, u) => { const out = []; for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) if (x >= 0 && y >= 0 && x < B.W && y < B.H && B.canStand(u, x, y)) out.push([x, y]); return out; };
  const jumpTo = (u, cells) => { if (!cells.length) return false; const [x, y] = cells[Math.floor(Math.random() * cells.length)]; u.x = x; u.y = y; return true; };
  /* Плакальщица (9): «Привычка к скорби», «Плач по живым» */
  P.mourner = { saveMods(u, ctx) { if ((ctx.tags || []).includes("fear")) ctx.adv.push("привычка к скорби"); } };
  A.mourner = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); for (const t of within(u, 2)) { const sv = await save(t, "wis", dcOf(u, "wis"), "Плач по живым", ["fear"], u); if (!sv.ok && alive(t)) addStatus(t, "mourned", { k: 1, when: "end" }); } log(`${u.name} воет.`, "skill"); return true; },
    ai(u) { const n = within(u, 2).length; return n ? { score: 6 + n * 3 } : null; },
  };
  /* Подкидыш (9): «Едкая кровь», «Лопнуть пузырь»; тело — лопается при гибели */
  P.changeling = { async onDamaged(u, { src, o }) { if (!src || !o || !o.melee || u.acidRound === B.S.round || !alive(src)) return; u.acidRound = B.S.round; await B.applyDamage(u, src, [{ v: roll(1, 4).total, dt: "acid", label: "Едкая кровь" }], { src: u }); } };
  P["body:changeling"] = { onDeath(u) { for (const e of enemiesOf(u).filter(e => alive(e) && dist(u, e) <= 1)) B.applyDamage(u, e, [{ v: roll(1, 4).total, dt: "acid", label: "Слизь подкидыша" }], { src: u }); log(`${u.name} лопается едкой слизью.`); } };
  A.changeling = {
    time: "bonus", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); for (const t of within(u, 1)) await saveDmg(u, t, "dex", dcOf(u, "con"), [1, 6], "acid", "Лопнуть пузырь"); return true; },
    ai(u) { const n = within(u, 1).length; return n ? { score: 4 + n * 2 } : null; },
  };
  /* Потерявшийся след (8): «Знаток троп» (вне боя), «Ложная тропа» */
  A["lost-trail"] = {
    time: "bonus", tgt(u) { return specUnit(u, "Ложная тропа: кого увести?", within(u, 4), cellsAround(u, 4), "attack"); }, can(u) { return within(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; const sv = await save(t, "wis", dcOf(u, "wis"), "Ложная тропа", ["charm"], u);
      if (!sv.ok && alive(t) && B.push) { const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]][Math.floor(Math.random() * 8)]; await B.push(t, t.x - dx, t.y - dy, 2); log(`${t.name} уходит не туда.`); }
      const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = within(u, 4); return ts.length ? { unit: ts[0], score: 5 } : null; },
  };
  /* Заблудший путник (8): «Чужая память», «Тень удара» */
  P["lost-wanderer"] = {
    onDamaged(u, { src, o }) { if (!src || src === u) return; u.grudge = src.id; if (o && o.ctx && o.ctx.atk) u.lastHit = { src: src.id, atk: o.ctx.atk }; },
    attackMods(u, ctx) { if (ctx.tgt && ctx.tgt.id === u.grudge) { ctx.mods.push({ l: "Чужая память", v: 2 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; u.grudge = null; } },
  };
  A["lost-wanderer"] = {
    time: "action", tgt() { return { type: "none" }; },
    can(u) { const h = u.lastHit, s = h && B.S.units.find(x => x.id === h.src); return s && alive(s) ? true : "по тебе ещё не били"; },
    async run(u, pk, ctl) { const h = u.lastHit, s = h && B.S.units.find(x => x.id === h.src); if (!s) return false; ctl.commit(); log(`${u.name} возвращает удар ${s.name}.`, "skill"); await B.doAttack(u, s, { ...h.atk, n: "Тень удара" }, { noRedirect: true }); return true; },
    ai(u) { const h = u.lastHit, s = h && B.S.units.find(x => x.id === h.src); return s && alive(s) && (h.atk.kind !== "melee" || dist(u, s) <= 1) ? { score: 12 } : null; },
  };
  /* Соломенное пугало (8): «Набито соломой», «Ужас полей» */
  P.scarecrow = { beforeZero(u, { o }) { if (u.strawUsed || (o && o.dt === "fire")) return false; u.strawUsed = true; log(`${u.name} поднимается: солома держит его.`, "skill"); fx(u, "встаёт", ""); return Math.max(1, Math.floor(u.maxHp / 2)); }, vulnerable(u, { dt }) { return dt === "fire"; } };
  A.scarecrow = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); for (const t of within(u, 2)) { const sv = await save(t, "wis", dcOf(u, "wis"), "Ужас полей", ["fear"], u); if (!sv.ok && alive(t)) addStatus(t, "frightened", { k: 1, when: "end", data: { by: u.id } }); } log(`${u.name} нагоняет ужас.`, "skill"); return true; },
    ai(u) { const n = within(u, 2).length; return n >= 2 ? { score: 8 + n * 3 } : null; },
  };
  /* Ведьмина сова (8): «Ночной дозор» (вне боя), «Метка совы» */
  A["witch-owl"] = {
    time: "bonus", tgt(u) { return specUnit(u, "Метка совы: кого?", within(u, 6), cellsAround(u, 6), "attack"); }, can(u) { return within(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); if (pk.unit) { addStatus(pk.unit, "owlmark", { k: 1, when: "end" }); fx(pk.unit, "метка", "bad"); log(`${u.name} метит ${pk.unit.name}.`, "skill"); } return true; },
    ai(u) { const ts = within(u, 6).filter(t => !has(t, "owlmark")); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 7 } : null; },
  };
  /* Неудачный образец (8): «Нестабильная плоть», «Выплеск» */
  P["failed-specimen"] = {
    turnStart(u) { removeStatus(u, "mutarmor"); removeStatus(u, "packhowl"); u.mutDmg = false; u.mutAcid = false; const k = Math.floor(Math.random() * 4);
      if (k === 0) addStatus(u, "mutarmor", { k: 1, when: "start", data: { prot: 2 } }); else if (k === 1) addStatus(u, "packhowl", { k: 1, when: "start" }); else if (k === 2) u.mutDmg = true; else u.mutAcid = true;
      fx(u, ["наросты", "длинные ноги", "когти", "кислотная кожа"][k], ""); },
    attackMods(u, ctx) { if (u.mutDmg && ctx.atk && ctx.atk.kind === "melee") ctx.extra.push({ n: 1, s: 4, b: 0, dt: ctx.atk.dt || "slash", label: "Мутация" }); },
    resist(u, { dt }) { return dt === "acid" && u.mutAcid; },
  };
  A["failed-specimen"] = {
    time: "action", tgt(u) { return specUnit(u, "Выплеск: в сторону кого?", within(u, 3), cellsAround(u, 3), "attack"); }, can(u) { return within(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; const cells = B.lineCells(u, t).slice(0, 3).concat([[t.x, t.y]]), hit = new Set();
      for (const [x, y] of cells) for (const e of enemiesOf(u)) if (!hit.has(e.id) && footprint(e).some(([a, b]) => a === x && b === y)) { hit.add(e.id); await saveDmg(u, e, "dex", dcOf(u, "con"), [2, 6], "acid", "Выплеск"); }
      log(`${u.name} выплёскивает кислоту.`, "skill"); return true; },
    ai(u) { const ts = within(u, 3); return ts.length ? { unit: ts[0], score: 11 } : null; },
  };
  /* Тень служанки (7): «Сквозь стены», «Касание без тепла» */
  P["maid-shade"] = { passThrough: true };
  A["maid-shade"] = {
    time: "action", tgt(u) { return specUnit(u, "Касание без тепла: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { onCommit: () => ctl.commit() }); if (r && r.hit && alive(t) && !has(t, "chilled")) { addStatus(t, "chilled", { k: Infinity }); fx(t, "без тепла", "bad"); } return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "chilled")); return ts.length ? { unit: ts[0], score: 12 } : null; },
  };
  /* Ведьмин кот (7): «Девять жизней», «Тень за спиной»; тело — фамильяр (+2 к попаданию союзникам), невидим до первого удара */
  P["witch-cat"] = {
    async reactHit(u, ctx) { if ((u.lives ?? 2) <= 0 || (ctx.res && ctx.res.crit)) return false; u.lives = (u.lives ?? 2) - 1; const src = ctx.att || ctx.src;
      const cells = cellsAround(u, 1).filter(([x, y]) => B.canStand(u, x, y)).sort((a, b) => (src ? distCell(src, b[0], b[1]) - distCell(src, a[0], a[1]) : 0)); if (cells[0]) { u.x = cells[0][0]; u.y = cells[0][1]; }
      log(`${u.name} отскакивает — удар мимо (осталось уходов: ${u.lives}).`, "skill"); fx(u, "увернулся", "good"); const g = ui(); if (g) g.refresh(); return true; },
    attackMods(u, ctx) { if (ctx.tgt && u.pounceOn === ctx.tgt.id) { ctx.extra.push({ n: 1, s: 6, b: 0, dt: (ctx.atk && ctx.atk.dt) || "slash", label: "Тень за спиной" }); u.pounceOn = null; } },
  };
  P["body:witch-cat"] = {
    turnStart(u) { if (u.side === "mon" && !u.catHid) { u.catHid = true; addStatus(u, "hidden", { k: Infinity, data: { invis: true } }); } },
    attackMods(u) { removeStatus(u, "hidden"); },
    attackAura(a, { att, ctx }) { if (att && att !== a && att.side === a.side && a.side === "mon" && ctx && ctx.mods) ctx.mods.push({ l: "Фамильяр ведьмы", v: 2 }); },
  };
  A["witch-cat"] = {
    time: "bonus", tgt(u) { return specUnit(u, "Тень за спиной: к кому?", within(u, 4), cellsAround(u, 4), "attack"); }, can(u) { return within(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; const cells = cellsAround(t, 1).filter(([x, y]) => B.canStand(u, x, y)).sort((a, b) => distCell(u, b[0], b[1]) - distCell(u, a[0], a[1]));
      if (cells[0]) { u.x = cells[0][0]; u.y = cells[0][1]; } u.pounceOn = t.id; log(`${u.name} оказывается за спиной ${t.name}.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = within(u, 4).filter(t => dist(u, t) > 1); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 6 } : null; },
  };
  /* Мимик (6): «Бездонная пасть» (рюкзак +5, вне боя), «Клад мимика» (вне боя, один раз); тело — «Липкая шкура»: ударивший в ближнем бою прилипает */
  P.mimic = {};
  P["body:mimic"] = { async onDamaged(u, { src, o }) { if (!src || src.side === u.side || !o || !o.melee || !alive(src) || has(src, "restrained")) return; const sv = await save(src, "str", dcOf(u, "str"), "Липкая шкура", ["restrain"], u); if (!sv.ok && alive(src)) { addStatus(src, "restrained", { k: 1, when: "end" }); fx(src, "прилип", "bad"); log(`${src.name} прилипает к мимику.`); } } };
  /* Фонарщик тумана (6): «Фонарь проводника» (обзор, факел не нужен), «Шаг в туман»; тело — переносит себя и героев */
  A["fog-lantern"] = {
    time: "action", tgt(u) { return specUnit(u, "Шаг в туман: кого перенести?", within(u, 3), cellsAround(u, 3), "attack"); }, can(u) { return within(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; if (jumpTo(t, freeCellsIn(t.x, t.y, 3, t))) { if (t.t) t.t.react = 0; log(`${t.name} проваливается в туман.`, "skill"); fx(t, "в тумане", "bad"); } const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = within(u, 3); return ts.length ? { unit: ts[0], score: 5 } : null; },
  };
  P["body:fog-lantern"] = {
    turnStart(u) { if (u.side !== "mon") return; jumpTo(u, freeCellsIn(u.x, u.y, 4, u)); const hs = enemiesOf(u).filter(e => alive(e) && !e.down).sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2));
      for (const h of hs) if (jumpTo(h, freeCellsIn(h.x, h.y, 4, h))) fx(h, "туман переставил", "bad");
      log(`${u.name} шагает в туман: поле сместилось.`, "skill"); const g = ui(); if (g) g.refresh(); },
  };

  /* ===== Разлом «Кровавая крепость» (07.11) ===== */
  Object.assign(D.essCd, { "blood-slave": 3, "blood-bat": 3, "blood-ghoul": 3, "vampire-servant": 3, "blood-priest": 3, "blood-puddle": 3, "flesh-golem": 3, abomination: 4, "death-knight": 4 });
  Object.assign(D.monTune, {
    "blood-slave": { role: "swarm", circle: true, focus: ["nearest"], noFlee: true }, "blood-bat": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 },
    "blood-ghoul": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "vampire-servant": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "blood-priest": { role: "ranged", keep: 2, focus: ["nearest"], fleeHp: 0.3 }, "blood-puddle": { role: "brute", focus: ["nearest"], noFlee: true },
    "flesh-golem": { role: "brute", focus: ["nearest"], noFlee: true }, abomination: { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "death-knight": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  /* Раб крови (9) */
  P["blood-slave"] = { onDeath(u) { const a = alliesOf(u).filter(x => alive(x) && x !== u && dist(u, x) <= 1)[0]; if (a) { B.heal(a, roll(1, 6).total, u); fx(a, "подношение", "good"); } } };
  A["blood-slave"] = {
    time: "action", tgt(u) { return specUnit(u, "Укус отчаяния: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { extra: u.hp < u.maxHp / 2 ? [{ n: 1, s: 6, b: 0, dt: a.dt || "pierce", label: "Укус отчаяния" }] : [], onCommit: () => ctl.commit() }); return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length && u.hp < u.maxHp / 2 ? { unit: ts[0], score: 9 } : null; },
  };
  /* Летучая мышь-кровосос (9) */
  P["blood-bat"] = { onHitDealt(u) { if (u.suckRound === B.S.round) return; u.suckRound = B.S.round; B.heal(u, roll(1, 4).total, u); }, defendMods(t, ctx) { if (t.wingRound != null && t.wingRound >= B.S.round - 0 && t.wingUntil === B.S.round) ctx.dis.push("облако крыльев"); } };
  A["blood-bat"] = { time: "bonus", tgt() { return { type: "none" }; }, can() { return true; }, async run(u, pk, ctl) { ctl.commit(); u.wingRound = B.S.round; u.wingUntil = B.S.round; P["blood-bat"].turnStart = P["blood-bat"].turnStart || null; fx(u, "облако крыльев", "good"); return true; }, ai(u) { return u.hp < u.maxHp * 0.7 ? { score: 4 } : null; } };
  /* Кровавый гуль (8) */
  P["blood-ghoul"] = { async onHitDealt(u, { tgt, res }) { if (!tgt || !alive(tgt) || tgt.down || !(res && res.atk && res.atk.kind === "melee") || u.pinRound === B.S.round) return; u.pinRound = B.S.round; const sv = await save(tgt, "con", dcOf(u, "con"), "Парализующие когти", ["paralyze"], u); if (!sv.ok && alive(tgt)) { addStatus(tgt, "pinned", { k: 1, when: "end" }); fx(tgt, "оцепенел", "bad"); } } };
  A["blood-ghoul"] = {
    time: "action", tgt(u) { return specUnit(u, "Пожирание: кого?", within(u, 1).filter(t => t.hp < t.maxHp / 2), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).some(t => t.hp < t.maxHp / 2) ? true : "рядом нет раненых"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { extra: [{ n: 2, s: 6, b: 0, dt: a.dt || "slash", label: "Пожирание" }], onCommit: () => ctl.commit() }); if (r && r.hit) B.heal(u, 5, u); return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1).filter(t => t.hp < t.maxHp / 2); return ts.length ? { unit: ts[0], score: 16 } : null; },
  };
  /* Слуга вампиров (8) */
  P["vampire-servant"] = { attackMods(u, ctx) { if (B.S.round <= 2) { ctx.mods.push({ l: "Жажда", v: 2 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } } };
  A["vampire-servant"] = {
    time: "action", tgt(u) { return specUnit(u, "Вытягивание жизни: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { extra: [{ n: 1, s: 8, b: 0, dt: "necrotic", label: "Вытягивание жизни" }], onCommit: () => ctl.commit() }); if (r && r.hit) B.heal(u, roll(1, 8).total, u); return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts[0], score: u.hp < u.maxHp * 0.7 ? 14 : 8 } : null; },
  };
  /* Жрец крови (8): пассивка «Кровавая печать» (сама, откат 3 раунда), активка «Жертвенное лечение» (v116, решение автора) */
  P["blood-priest"] = { foeBloodied(u, { tgt }) {
    if (!tgt || !alive(tgt) || tgt.down || dist(u, tgt) > 4 || has(tgt, "noheal")) return;
    if (u.sealRound != null && B.S.round - u.sealRound < 3) return;
    u.sealRound = B.S.round; addStatus(tgt, "noheal", { k: 1, when: "end" }); fx(tgt, "печать крови", "bad"); log(`Кровавая печать: ${tgt.name} не может лечиться до конца своего следующего хода (${u.name}).`, "skill");
  } };
  const priestTargets = u => alliesOf(u).filter(x => alive(x) && !x.dead && x !== u && dist(u, x) <= 3 && (x.hp < x.maxHp || x.down));
  A["blood-priest"] = {
    time: "bonus", tgt(u) { return specUnit(u, "Жертвенное лечение: кого лечить?", priestTargets(u), B.cellsWithin(u, 3), "heal"); },
    can(u) { return u.hp <= 3 ? "слишком мало ОЗ" : priestTargets(u).length ? true : "некого лечить в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); B.setHp(u, u.hp - 3); fx(u, "−3", "bad"); const h = roll(2, 4).total; B.heal(t, h, u); fx(t, `+${h}`, "good"); log(`${u.name} отдаёт 3 ОЗ своей крови: ${t.name} восстанавливает ${h}.`, "skill"); return true; },
    ai(u) { if (u.hp <= 8) return null; const ts = priestTargets(u).filter(x => x.hp < x.maxHp * 0.6).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp); return ts.length ? { unit: ts[0], score: 12 } : null; },
  };
  /* Кровавая лужа (8) */
  P["blood-puddle"] = { resist(u, { dt }) { return dt === "slash" || dt === "pierce"; } };
  A["blood-puddle"] = {
    time: "action", tgt(u) { return specUnit(u, "Поглотить: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; const sv = await save(t, "str", dcOf(u, "con"), "Поглотить", ["restrain"], u); if (!sv.ok && alive(t)) { addStatus(t, "restrained", { k: 2, when: "end" }); await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "acid", label: "Поглотить" }], { src: u }); fx(t, "поглощён", "bad"); } return true; },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "restrained")); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Голем плоти (7): «Сшитая плоть» — 5 временных ОЗ, не складываются, а обновляются до 5 в начале хода, если с прошлого хода не было урона огнём или кислотой (v116) */
  P["flesh-golem"] = { dmgFlat(u, { dt }) { if (dt === "fire" || dt === "acid") u.fleshBurned = true; return 0; },          // отмечаем огонь/кислоту даже если урон целиком съели временные ОЗ
    turnStart(u) { if (u.fleshBurned) { u.fleshBurned = false; fx(u, "плоть не срастается", "bad"); return; } if ((u.temp || 0) < 5) { u.temp = 5; u.tempSrc = "flesh"; fx(u, "5 врем. ОЗ", "good"); } } };
  A["flesh-golem"] = {
    time: "action", tgt(u) { return specUnit(u, "Мясной таран: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const t = pk.unit; if (!t) return true; const sv = await saveDmg(u, t, "str", dcOf(u, "str"), [2, 6], "bludgeon", "Мясной таран"); if (!sv.ok && alive(t) && B.push) await B.push(t, u.x, u.y, 2); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts[0], score: 11 } : null; },
  };
  /* Поганище (7): «Смрад» (пассивка), «Мясницкий крюк» (v116): бросок крюка на 3 клетки — спасбросок Ловкости (провал — попал, 2к6 колющего), затем Силы (провал — притянут вплотную и ещё 1к8) */
  P.abomination = { resist(u, { dt }) { return dt === "poison"; },
    async turnStartAsync(u) { for (const t of within(u, 1)) { if (!alive(t) || t.down) continue; const sv = await save(t, "con", dcOf(u, "con"), "Смрад", ["poison"], u); if (!sv.ok && alive(t)) addStatus(t, "poisoned", { k: 1, when: "end" }); } } };
  const hookTargets = u => enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= 3 && !B.lineBlocked(u, t) && (!B.visibleTo || B.visibleTo(u, t)));
  A.abomination = {
    time: "action", tgt(u) { return specUnit(u, "Мясницкий крюк: в кого?", hookTargets(u), B.cellsWithin(u, 3), "attack"); }, can(u) { return hookTargets(u).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const dc = dcOf(u, "str");
      log(`${u.name} швыряет мясницкий крюк в ${t.name}.`, "skill");
      const s1 = await save(t, "dex", dc, "Мясницкий крюк: увернуться", [], u);
      if (s1.ok || !alive(t)) { fx(t, "увернулся", ""); return true; }
      await B.applyDamage(u, t, [{ v: roll(2, 6).total + Math.max(0, amod(u.abil.str)), dt: "pierce", label: "Мясницкий крюк" }], { src: u });
      if (!alive(t) || t.down) return true;
      const s2 = await save(t, "str", dc, "Мясницкий крюк: удержаться", ["push"], u);
      if (!s2.ok && alive(t)) { const mv = dist(u, t) > 1 ? await B.pullAdjacent(t, u) : 0; await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "pierce", label: "Крюк рвёт плоть" }], { src: u }); if (mv) fx(t, "притянут", "bad"); }
      return true; },
    ai(u) { const ts = hookTargets(u).sort((a, b) => dist(u, b) - dist(u, a)); return ts.length ? { unit: ts[0], score: 13 + (dist(u, ts[0]) > 1 ? 4 : 0) } : null; },
  };
  /* Мордрейн, низший рыцарь смерти (7, страж) */
  P["death-knight"] = { attackAura(a, { att, ctx }) { if (att && att !== a && att.side === a.side && dist(a, att) <= 2 && ctx) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  A["death-knight"] = {
    time: "action", tgt(u) { return specUnit(u, "Удар смерти: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const ex = roll(2, 8).total; const r = await B.doAttack(u, t, a, { extra: [{ n: 0, s: 0, b: ex, dt: "necrotic", label: "Удар смерти" }], onCommit: () => ctl.commit() }); if (r && r.hit) B.heal(u, Math.floor(ex / 2), u); return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 15 } : null; },
  };

  /* ===== Разлом «Ледяной грот» (07.11): холод, жаровни, 7 монстров ===== */
  // Холод героя хранится в общем объекте S.cold (по id героя) — он же у карты разлома. Растёт от ударов холодом ледяных тварей грота.
  const coldKey = u => u && u.side === "hero" && u.hero ? u.hero.id : null;
  const coldOf = u => { const k = coldKey(u); return k && B.S && B.S.cold ? (B.S.cold[k] || 0) : 0; };
  B.coldInit = u => { const c = coldOf(u); return c >= 8 ? -2 : c >= 4 ? -1 : 0; };
  B.coldSpd = u => { const c = coldOf(u); return c >= 8 ? 2 : c >= 6 ? 1 : 0; };
  const litNear = (u, r) => { const S = B.S; if (!S || u.x == null) return false; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = u.x + dx, y = u.y + dy; if (B.inB(x, y) && S.cells[y] && S.cells[y][x] === "brazierLit") return true; } return false; };
  const bigLit = () => { const S = B.S; return !!(S && S.bigBrazier && S.cells[S.bigBrazier.y][S.bigBrazier.x] === "bigBrazier"); };
  const syncFrost = u => { const c = coldOf(u); const st = has(u, "frost"); if (c > 0) { if (st) st.data.n = c; else addStatus(u, "frost", { k: Infinity, data: { n: c } }); } else if (st) removeStatus(u, "frost"); };
  B.addCold = async (u, n, why) => {
    const k = coldKey(u); if (!k || !B.S || !B.S.cold || !alive(u) || u.down) return;
    if (n > 0 && (litNear(u, 1) || bigLit())) return;          // у горящей жаровни холод не растёт; огромная жаровня греет всё поле
    let c = B.S.cold[k] || 0, dmg = 0; const cloak = gearOn(u, "back", "hide-cloak");
    for (let i = 0; i < Math.abs(n); i++) { if (n < 0) { c = Math.max(0, c - 1); continue; }
      if (cloak) { const ck = k + "~3", m = (B.S.cold[ck] || 0) + 1; B.S.cold[ck] = m % 3; if (m >= 3) { log(`${u.name}: плащ толстой шкуры удержал тепло.`, "good"); continue; } }          // каждый 3-й холод не прибавляется
      if (c >= 10) { dmg++; continue; } c++; if (c === 10) dmg++; }
    const was = B.S.cold[k] || 0; B.S.cold[k] = c; syncFrost(u);
    if (c !== was) { const st = [[4, "инициатива −1"], [6, "−1 клетка движения"], [8, "инициатива −2, движение −2"], [10, "окоченение"]].find(([t]) => was < t && c >= t); if (st) { log(`${u.name}: холод ${c}/10 — ${st[1]}.`, "bad"); fx(u, `холод ${c}`, "bad"); } }
    if (dmg) { log(`${u.name} коченеет: ${dmg} урона холодом${why ? " (" + why + ")" : ""}.`, "bad"); await B.applyDamage(null, u, [{ v: dmg, dt: "cold", label: "Окоченение" }], { pure: true }); }
  };
  B.coldHit = async (src, tgt, parts) => {
    if (!src || src.side !== "mon" || !src.mon || src.mon.rift !== "ice" || !B.S || !B.S.cold) return;
    if (!parts.some(p => p.dt === "cold")) return;
    await B.addCold(tgt, 1, src.name);
  };
  const prevColdHit = B.coldHit;
  B.coldHit = async (src, tgt, parts) => {          // Грольф: каждое его попадание +2 холода, любым уроном (автор 07.11)
    if (src && src.ref === "half-troll" && src.side === "mon" && B.S && B.S.cold) { await B.addCold(tgt, 2, src.name); return; }
    return prevColdHit(src, tgt, parts);
  };
  // Огромная жаровня у стража (автор 07.11): горит 2 раунда и гаснет; разжечь — действие героя рядом и 1 факел из его рюкзака; разожжённая снимает каждому герою 2 холода.
  const bigLight = async (S, who) => { const bb = S.bigBrazier; S.cells[bb.y][bb.x] = "bigBrazier"; bb.litRound = S.round; log(`${who ? who + " разжигает" : "Пылает"} огромную жаровню: тепло на 2 раунда, холод −2.`, "good"); for (const h of B.heroes()) if (alive(h) && !h.down) await B.addCold(h, -2); const g = ui(); if (g) g.refresh(); };
  B.iceActions = (u, out) => {          // подключается в battle-env.js (battle-weap.js переопределяет B.weapActions позже)
    const S = B.S, bb = S && S.bigBrazier;
    if (u.side === "hero" && u.hero && bb && S.cells[bb.y][bb.x] === "bigBrazierOut" && footprint(u).some(([x, y]) => Math.max(Math.abs(x - bb.x), Math.abs(y - bb.y)) <= 1)) {
      const torches = typeof countGear === "function" ? countGear(u.hero, "torch") : 0, act = B.timeOK(u, "action");
      out.push({ id: "bigbrazier", cat: "other", label: "Разжечь огромную жаровню", ico: "attack", sub: `действие и 1 факел (у героя: ${torches}): тепло на 2 раунда, всем героям −2 холода`, time: "action", enabled: !!act && torches > 0, why: !act ? "действие потрачено" : "нет факелов",
        run: async () => { if (!(typeof takeGear === "function" && takeGear(u.hero, "torch", 1))) return false; B.spendTime(u, "action"); await bigLight(S, u.name); return true; } });
    }
    return out;
  };
  B.coldTurnStart = async u => {
    const S = B.S; if (!S) return;
    for (const e of enemiesOf(u)) if (alive(e) && !e.down && e.pass && e.pass.includes("ice-spirit") && dist(u, e) <= 1) {          // «Морозная аура» (и у героя с эссенцией)
      await B.applyDamage(e, u, [{ v: roll(1, 4).total, dt: "cold", label: "Морозная аура" }], { src: e }); if (!alive(u) || u.down) return; }
    if (u.side === "hero") syncFrost(u);
    if (u.side !== "mon" || !u.mon || u.mon.rift !== "ice") return;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = u.x + dx, y = u.y + dy; if (B.inB(x, y) && S.cells[y] && S.cells[y][x] === "brazierLit") { S.cells[y][x] = "brazier"; log(`${u.name} дышит стужей на жаровню — пламя гаснет.`, "bad"); fx(u, "гасит жаровню", "bad"); } }
  };
  const prevColdTS = B.coldTurnStart;
  B.coldTurnStart = async u => {
    const S = B.S, bb = S && S.bigBrazier;
    if (bb) { if (bb.litRound == null && bigLit()) await bigLight(S); if (bigLit() && S.round - bb.litRound >= 2) { S.cells[bb.y][bb.x] = "bigBrazierOut"; log("Огромная жаровня прогорела и гаснет — нужен факел, чтобы разжечь её снова.", "bad"); const g = ui(); if (g) { g.banner("Жаровня погасла"); g.refresh(); } } }
    if (u.side === "hero" && S && S.opts && S.opts.autoHeroes && bb && S.cells[bb.y][bb.x] === "bigBrazierOut" && alive(u) && !u.down && B.iceActions) {          // прогон: герой рядом разжигает огромную жаровню
      const act = B.iceActions(u, []).find(a => a.id === "bigbrazier" && a.enabled); if (act) await act.run(); }
    if (has(u, "iced") && alive(u) && !u.down) { const st = has(u, "iced"); const sv = await save(u, "con", st.data.dc || 13, "Обледенение: стряхнуть лёд", [], null); if (sv.ok) { removeStatus(u, "iced"); log(`${u.name} стряхивает лёд.`, "good"); } }
    return prevColdTS(u);
  };
  const gearOn = (u, slot, id) => !!(u && u.hero && u.hero.equip && u.hero.equip[slot] && u.hero.equip[slot].id === id && !u.hero.equip[slot].broken);
  B.gearOn = gearOn;
  B.coldTurnEnd = async u => {
    if (u.side !== "hero" || !B.S || !B.S.cold) return;
    if (gearOn(u, "hands", "frost-gloves") || gearOn(u, "hands2", "frost-gloves")) { const gk = u.hero.id + "~g", m = (B.S.cold[gk] || 0) + 1; B.S.cold[gk] = m % 2; if (m >= 2) await B.addCold(u, -1); }          // рукавицы северянина: раз в 2 хода −1 холод
    const bb = B.S.bigBrazier;
    if (litNear(u, 1)) await B.addCold(u, -1);
  };
  // нарисованные картинки факелов и жаровен (assets/field/*.webp), когда они появятся в RASTER, заменяют SVG на поле боя
  for (const [t, f] of [["brazier", "brazier-off"], ["brazierLit", "brazier-on"], ["bigBrazier", "big-brazier-on"], ["bigBrazierOut", "big-brazier-off"]]) D.SVG[t] = `<image href="${typeof artPath === "function" ? artPath("field/" + f) : "assets/field/" + f + ".svg"}" x="0" y="0" width="100" height="100"/>`;          // рисунки assets/field/*.svg (07.11)
  Object.assign(D.essCd, { "ice-imp": 3, "frost-beetle": 3, "snow-hunter": 3, "ice-spirit": 3, "mammoth-calf": 3, "ice-deer": 4, "half-troll": 4 });
  Object.assign(D.monTune, {
    "ice-imp": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 }, "frost-beetle": { role: "brute", focus: ["cluster", "nearest"], noFlee: true },
    "snow-hunter": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, "ice-spirit": { role: "ranged", keep: 2, focus: ["nearest"], noFlee: true },
    "mammoth-calf": { role: "brute", focus: ["nearest"], noFlee: true }, "ice-deer": { role: "skirmish", focus: ["cluster", "nearest"], noFlee: true }, "half-troll": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  const foesIn = (u, r) => enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= r && !B.lineBlocked(u, t) && (!B.visibleTo || B.visibleTo(u, t)));
  /* Ледяной бесёнок (9) */
  P["ice-imp"] = { async onDamagedAsync(u, { src, o }) { if (!src || !alive(src) || !(o && o.melee) || u.spikeRound === B.S.round) return; u.spikeRound = B.S.round; await B.applyDamage(u, src, [{ v: roll(1, 4).total, dt: "cold", label: "Колючий иней" }], { src: u }); } };
  A["ice-imp"] = {
    time: "action", tgt(u) { return specUnit(u, "Ледяной плевок: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} плюётся льдом в ${t.name}.`, "skill"); const sv = await save(t, "dex", dcOf(u, "dex"), "Ледяной плевок", [], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "cold", label: "Ледяной плевок" }], { src: u }); if (alive(t)) addStatus(t, "slowed", { k: 2, when: "end", data: { add: -2 } }); } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => dist(u, t) > 1); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Инеевый жук (9) */
  P["frost-beetle"] = { dmgFlat(u, { v }) { if (!B.S || v <= 0 || u.shellRound === B.S.round) return 0; u.shellRound = B.S.round; return -2; } };
  A["frost-beetle"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); log(`${u.name} выдыхает морозное облако.`, "skill"); for (const t of within(u, 1)) { const sv = await saveDmg(u, t, "con", dcOf(u, "con"), [1, 6], "cold", "Морозное облако"); if (!sv.ok && alive(t)) addStatus(t, "frostbite", { k: 2, when: "end", data: { atkMod: -1 } }); } return true; },
    ai(u) { const n = within(u, 1).length; return n ? { score: 6 + n * 4 } : null; },
  };
  /* Снежный охотник (8) */
  P["snow-hunter"] = { defendMods(t, ctx) { if (B.S && B.S.round === 1 && ctx && ctx.dis) ctx.dis.push("белая маскировка"); } };
  A["snow-hunter"] = {
    time: "action", tgt(u) { return specUnit(u, "Прыжок из засады: на кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} прыгает на ${t.name}.`, "skill"); if (dist(u, t) > 1) await B.pullAdjacent(u, t); const sv = await save(t, "dex", dcOf(u, "dex"), "Прыжок из засады", [], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 10).total + Math.max(0, amod(u.abil.dex)), dt: "pierce", label: "Прыжок из засады" }], { src: u }); if (alive(t)) { addStatus(t, "slowed", { k: 2, when: "end", data: { mult: 0 } }); fx(t, "прижат к земле", "bad"); } } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => !has(t, "slowed")); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 11 } : null; },
  };
  /* Ледяной дух (8): «Морозная аура» — в B.coldTurnStart */
  P["ice-spirit"] = { resist(u, { dt }) { return dt === "cold"; } };
  P["body:ice-spirit"] = { vulnerable(u, { dt }) { return dt === "fire"; } };
  A["ice-spirit"] = {
    time: "action", tgt(u) { return specUnit(u, "Ледяное копьё: в кого?", foesIn(u, 6), B.cellsWithin(u, 6), "attack"); }, can(u) { return foesIn(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} мечет ледяное копьё в ${t.name}.`, "skill"); const sv = await saveDmg(u, t, "con", dcOf(u, "int"), [2, 6], "cold", "Ледяное копьё"); if (!sv.ok && alive(t)) addStatus(t, "slowed", { k: 2, when: "end", data: { mult: 0.5 } }); return true; },
    ai(u) { const ts = foesIn(u, 6); return ts.length ? { unit: ts[0], score: 12 } : null; },
  };
  /* Детёныш мамонта (7): сборка «тяжёлое двуручное + холод» (v118, автор) */
  const heavyMelee = (u, atk) => !!atk && atk.kind === "melee" && (u.side !== "hero" || (atk.w && B.wprops && B.wprops(atk.w).two));
  P["mammoth-calf"] = { resist(u, { dt }) { return dt === "cold"; },
    attackMods(u, ctx) { if (!heavyMelee(u, ctx.atk)) return; ctx.extra.push({ n: 1, s: 6, b: 0, dt: "cold", label: "Морозный размах" });
      if (has(u, "icecharge")) ctx.extra.push({ n: 2, s: 6, b: 0, dt: "cold", label: "Ледяной натиск" }); },
    onHitDealt(u, { tgt, atk }) { if (!has(u, "icecharge") || !heavyMelee(u, atk) || !tgt || !alive(tgt) || tgt.down) return; B.queue(async () => { if (!alive(tgt) || tgt.down) return; const sv = await save(tgt, "str", dcOf(u, "str"), "Ледяной натиск", ["prone"], u); if (!sv.ok && alive(tgt)) { addStatus(tgt, "prone", { k: Infinity }); fx(tgt, "сбит с ног", "bad"); } }); } };
  A["mammoth-calf"] = {
    time: "bonus", tgt() { return { type: "none" }; },
    can(u) { if (has(u, "icecharge")) return "уже действует"; if (u.side === "hero") { const a = (B.heroAttacks ? B.heroAttacks(u) : []).find(x => heavyMelee(u, x)); if (!a) return "нужно двуручное оружие ближнего боя"; } return true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "icecharge", { k: Infinity, data: { endAtEndOf: u.id, endTurnNo: u.turnsTaken } }); fx(u, "ледяной натиск", "good"); log(`${u.name}: оружие покрывается льдом — до конца хода удары тяжёлым оружием +2к6 холодом и сбивают с ног.`, "skill"); return true; },
    ai(u) { return within(u, 1).length && !has(u, "icecharge") ? { score: 12 } : null; },
  };
  /* Сребророг (7): эссенция — доход (камни), монстр — осколки рогов (тело) */
  P["body:ice-deer"] = { onMissedBy(u, { att, atk }) { if (!att || !atk || atk.kind !== "melee" || !alive(att)) return; B.queue(async () => { if (alive(att)) await B.applyDamage(u, att, [{ v: roll(1, 4).total, dt: "pierce", label: "Хрустальные рога" }], { src: u }); }); } };
  P["ice-deer"] = {};          // «Рога-самоцветы» — вне боя (index.html: находки камней +1, лавочник платит за камни +10 %)
  A["ice-deer"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); log(`${u.name} ревёт — по пещере звенит лёд.`, "skill"); for (const t of foesIn(u, 2)) { const sv = await save(t, "wis", dcOf(u, "wis"), "Ледяной рёв", ["fear"], u); if (!sv.ok && alive(t)) { addStatus(t, "frightened", { k: 2, when: "end", data: { by: u.id } }); if (u.mon && u.mon.rift === "ice") await B.addCold(t, 1, "ледяной рёв"); } } return true; },
    ai(u) { const n = foesIn(u, 2).length; return n >= 1 ? { score: 8 + n * 4 } : null; },
  };
  /* Грольф, дикий полутролль (7, страж) */
  P["half-troll"] = { resist(u, { dt }) { return dt === "cold"; }, dmgFlat(u, { dt }) { if (dt === "fire") u.trollBurned = true; return 0; },
    turnStart(u) { if (u.trollBurned) { u.trollBurned = false; fx(u, "не срастается", "bad"); return; } if (u.hp < u.maxHp) { B.heal(u, 5, u); fx(u, "+5", "good"); } } };
  A["half-troll"] = {
    time: "action", tgt(u) { return specUnit(u, "Ледяная дубина: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { extra: [{ n: 2, s: 6, b: 0, dt: "cold", label: "Ледяная дубина" }], onCommit: () => ctl.commit() });
      if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "con", dcOf(u, "str"), "Ледяная дубина", [], u); if (!sv.ok && alive(t)) { addStatus(t, "iced", { k: Infinity, data: { dc: dcOf(u, "str") } }); fx(t, "обледенение", "bad"); log(`${t.name} покрывается льдом: −2 клетки движения, помеха на Силу и Ловкость, пока не стряхнёт (Телосложение в начале хода).`, "bad"); } } return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 15 } : null; },
  };
  /* ===== Разлом «Зыбучие пески» (07.11): зыбучий песок, урон «земля», 9 монстров ===== */
  // Зыбучий песок: вошёл — Ловкость Сл 12, провал — увяз до конца следующего хода; 3 хода подряд в песке — 1к6.
  B.sandEnter = async u => { if (!alive(u) || u.down || has(u, "sunk")) return; const sv = await save(u, "dex", 12, "Зыбучий песок", [], null); if (!sv.ok && alive(u)) { addStatus(u, "sunk", { k: 2, when: "end" }); fx(u, "увяз", "bad"); log(`${u.name} увязает в зыбучем песке.`, "bad"); } };
  const prevColdTE2 = B.coldTurnEnd;
  B.coldTurnEnd = async u => {
    const t = B.tinfo && B.tinfo(u.x, u.y);
    if (t && t.sand && !B.isFlying(u) && alive(u) && !u.down) { u.sandTurns = (u.sandTurns || 0) + 1; if (u.sandTurns >= 3) { log(`${u.name} тонет в песке.`, "bad"); await B.applyDamage(null, u, [{ v: roll(1, 6).total, dt: "bludgeon", label: "Зыбучий песок" }], { pure: true }); } }
    else u.sandTurns = 0;
    return prevColdTE2(u);
  };
  const prevRoundSand = B.onRound;
  B.onRound = function (round) { if (prevRoundSand) prevRoundSand.apply(this, arguments); const S = B.S; if (!S || !S.tmpSand) return;
    for (const [k, v] of Object.entries(S.tmpSand)) { if (--v.left <= 0) { const [x, y] = k.split(",").map(Number); if (S.cells[y] && S.cells[y][x] === "quicksand") S.cells[y][x] = v.old || ""; delete S.tmpSand[k]; } } };
  const freeNear = (u, t) => { for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2], [2, 0], [-2, 0], [0, -2]]) { const x = t.x + dx, y = t.y + dy; if (B.inB(x, y) && B.canStand(u, x, y)) return [x, y]; } return null; };
  Object.assign(D.essCd, { "sand-vulture": 3, "sand-scorpion": 3, "worm-larva": 3, "sand-worm": 3, "big-stinger": 3, "pseudo-cactus": 5, "mirage-scorpion": 4, "dead-vulture": 3, "kel-worm": 4 });
  Object.assign(D.monTune, {
    "sand-vulture": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, "sand-scorpion": { role: "brute", focus: ["nearest"], fleeHp: 0.25 },
    "worm-larva": { role: "brute", focus: ["nearest"], hide: true, still: true, noFlee: true }, "sand-worm": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "big-stinger": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "pseudo-cactus": { role: "brute", focus: ["nearest"], hide: true, still: true, noFlee: true },
    "mirage-scorpion": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, "dead-vulture": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "kel-worm": { role: "brute", focus: ["cluster", "nearest"], noFlee: true },
  });
  /* Стервятник-падальщик (9) */
  P["sand-vulture"] = { attackMods(u, ctx) { if (ctx.tgt && ctx.tgt.hp < ctx.tgt.maxHp / 2 && ctx.adv) ctx.adv.push("чуткий нюх"); } };
  A["sand-vulture"] = {
    time: "action", tgt(u) { return specUnit(u, "Клевок в глаза: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { onCommit: () => ctl.commit() }); if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "con", dcOf(u, "dex"), "Клевок в глаза", [], u); if (!sv.ok) { addStatus(t, "pecked", { k: 2, when: "end" }); fx(t, "клевок в глаза", "bad"); } } return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Малый скорпион (9) */
  P["sand-scorpion"] = { dmgFlat(u, { o, v }) { return o && o.ctx && o.ctx.atk && o.ctx.atk.kind === "ranged" && v > 0 ? -1 : 0; } };
  A["sand-scorpion"] = {
    time: "action", tgt(u) { return specUnit(u, "Ядовитое жало: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; const r = await B.doAttack(u, t, a, { extra: [{ n: 1, s: 6, b: 0, dt: "poison", label: "Ядовитое жало" }], onCommit: () => ctl.commit() }); if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "con", dcOf(u, "con"), "Ядовитое жало", ["poison"], u); if (!sv.ok && alive(t)) addStatus(t, "poisoned", { k: 2, when: "end" }); } return !(r && r.cancelled); },
    ai(u) { const ts = within(u, 1); return ts.length ? { unit: ts[0], score: 10 } : null; },
  };
  /* Личинка песчаного червя (9) — «Спячка в песке»: монстр прячется в начале боя (hide), герой с эссенцией — тоже (battle.js preStart) */
  P["worm-larva"] = {};
  A["worm-larva"] = {
    time: "action", tgt(u) { return specUnit(u, "Плевок песком: в кого?", foesIn(u, 3), B.cellsWithin(u, 3), "attack"); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "con"), "Плевок песком", [], u); if (!sv.ok && alive(t)) { addStatus(t, "blinded", { k: 2, when: "end" }); fx(t, "ослеплён", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 3).filter(t => !has(t, "blinded")); return ts.length ? { unit: ts[0], score: 8 } : null; },
  };
  /* Взрослый песчаный червь (8): пассивка эссенции «Сейсмическое чутьё»; у монстра — уход под песок (особенность) */
  P["sand-worm"] = { noSurprise() { return true; }, defendMods(t, ctx) { if (ctx && ctx.adv && ctx.att && dist(t, ctx.att) <= 3) ctx.adv = ctx.adv.filter(a => !/затаил|скрыт|невидим|маскир|из укрытия|не замечен/i.test(String(a))); } };
  const wormJump = async (u, t) => { const c = freeNear(u, t); if (!c) return false; removeStatus(u, "underground"); await B.teleport(u, c[0], c[1]); return true; };
  P["body:sand-worm"] = { async turnStartAsync(u) {
    const S = B.S; if (has(u, "underground")) { const ts = enemiesOf(u).filter(e => alive(e) && !e.down); const t = ts.sort((a, b) => a.hp - b.hp)[0]; if (t && await wormJump(u, t)) log(`${u.name} выныривает из песка рядом с ${t.name}!`, "bad"); else removeStatus(u, "underground"); u.wormOut = S.round; return; }
    if (S.round >= 2 && S.round - (u.wormOut || 0) >= 2 && !within(u, 1).length) { addStatus(u, "underground", { k: Infinity }); log(`${u.name} уходит под песок.`, "skill"); fx(u, "под песком", ""); B.spendTime(u, "action"); B.spendTime(u, "bonus"); if (u.t) u.t.move = 0; } } };
  A["sand-worm"] = {
    time: "action", tgt(u) { return specUnit(u, "Песчаный рывок: к кому?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); if (dist(u, t) > 1 && !(await wormJump(u, t))) { log(`${u.name}: рядом с ${t.name} негде вынырнуть.`); return true; }
      log(`${u.name} выныривает из песка под ${t.name}.`, "skill"); await B.applyDamage(u, t, [{ v: roll(2, 6).total, dt: "bludgeon", label: "Песчаный рывок" }], { src: u }); if (alive(t) && !t.down) { const sv = await save(t, "str", dcOf(u, "str"), "Песчаный рывок", ["prone"], u); if (!sv.ok && alive(t)) addStatus(t, "prone", { k: Infinity }); } return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => dist(u, t) > 1); return ts.length ? { unit: ts[0], score: 12 } : null; },
  };
  /* Большое жало (8) */
  P["big-stinger"] = { onHitDealt(u, { tgt }) { if (tgt && has(tgt, "poisoned") && !has(tgt, "slowed")) addStatus(tgt, "slowed", { k: 2, when: "end", data: { add: -1 } }); } };
  P["body:big-stinger"] = { onHitDealt(u, { tgt, atk }) { if (!tgt || !alive(tgt) || tgt.down || !atk || atk.kind !== "melee") return; B.queue(async () => { if (!alive(tgt) || tgt.down) return; await B.applyDamage(u, tgt, [{ v: roll(1, 6).total, dt: "poison", label: "Яд хвоста" }], { src: u, noAbilParts: true }); if (!alive(tgt) || tgt.down) return; const sv = await save(tgt, "con", dcOf(u, "con"), "Яд хвоста", ["poison"], u); if (!sv.ok && alive(tgt)) addStatus(tgt, "poisoned", { k: 2, when: "end" }); }); } };
  A["big-stinger"] = {
    time: "action", tgt(u) { return specUnit(u, "Пронзающий хвост: кого?", foesIn(u, 2), B.cellsWithin(u, 2), "attack"); }, can(u) { return foesIn(u, 2).length ? true : "нет цели в 2 клетках"; },
    async run(u, pk, ctl) { const a0 = atkFor(u, "melee"), t = pk.unit; if (!a0 || !t) return false; const a = { ...a0, reach: Math.max(2, a0.reach || 1), n: "Пронзающий хвост" }; u.pierceTail = true; const r = await B.doAttack(u, t, a, { onCommit: () => ctl.commit() }); u.pierceTail = false; return !(r && r.cancelled); },
    ai(u) { const ts = foesIn(u, 2); return ts.length ? { unit: ts.sort((a, b) => (b.prot || 0) - (a.prot || 0))[0], score: 11 } : null; },
  };
  const prevStingAtk = P["big-stinger"].attackMods;
  P["big-stinger"].attackMods = function (u, ctx) { if (prevStingAtk) prevStingAtk(u, ctx); if (u.pierceTail) ctx.protIgnore = (ctx.protIgnore || 0) + 2; };
  /* Псевдокактус (8) */
  P["pseudo-cactus"] = {
    async onDamagedAsync(u, { src, o, total }) {
      if (has(u, "spinestance") && o && (o.splash || o.area || (o.parts && o.parts.some(p => p.dt === "fire")) || (o.ctx && o.ctx.total >= 20))) { removeStatus(u, "spinestance"); log(`Колючая стойка ${u.name} сбита.`, "good"); }
      if (!src || !alive(src) || !(o && o.melee) || u.spikeRound2 === B.S.round) return; u.spikeRound2 = B.S.round; await B.applyDamage(u, src, [{ v: roll(1, 4).total, dt: "pierce", label: "Колючки" }], { src: u, noAbilParts: true }); },
    async hitTaken(u, { att, res }) { if (has(u, "spinestance") && res && res.total >= 20) { removeStatus(u, "spinestance"); log(`Колючая стойка ${u.name} сбита сильным ударом.`, "good"); } },
    attackDone: null,
  };
  // ответный удар в стойке: любой, кто атаковал кактус и стоит в его досягаемости, получает обычную атаку оружием
  const prevMissed = P["pseudo-cactus"].onMissedBy;
  const spineCounter = (u, att) => { if (!has(u, "spinestance") || !att || !alive(att) || att.side === u.side) return; B.queue(async () => { if (!alive(u) || u.down || !alive(att) || att.down || !has(u, "spinestance")) return; const a = atkFor(u, "melee"); if (!a || dist(u, att) > (a.reach || 1)) return; log(`${u.name} отвечает ударом из колючей стойки.`, "skill"); await B.doAttack(u, att, a, {}); }); };
  P["pseudo-cactus"].onMissedBy = function (u, c) { if (prevMissed) prevMissed(u, c); spineCounter(u, c && c.att); };
  const prevHT = P["pseudo-cactus"].hitTaken;
  P["pseudo-cactus"].hitTaken = async function (u, c) { await prevHT(u, c); spineCounter(u, c && c.att); };
  A["pseudo-cactus"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return has(u, "spinestance") ? "уже в стойке" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "spinestance", { k: Infinity, data: { prot: 3, endAtEndOf: u.id, endTurnNo: u.turnsTaken + 1 } }); fx(u, "колючая стойка", "good"); log(`${u.name} ощетинивается иглами: +3 Защиты и ответный удар каждому, кто атакует.`, "skill"); return true; },
    ai(u) { return within(u, 1).length >= 1 && !has(u, "spinestance") ? { score: 13 } : null; },
  };
  /* Миражный скорпион (7, минибосс): под скрытность + копьё/посох */
  P["mirage-scorpion"] = {
    reactHit(u, ctx) { if (u.mirageUsed) return false; u.mirageUsed = true; log(`${u.name}: удар уходит в песчаного двойника!`, "good"); fx(u, "мираж", "good"); return true; },
    attackMods(u, ctx) { const w = ctx.atk && ctx.atk.w; if (has(u, "hidden") && (u.side !== "hero" || (w && /spear|staff|pike/.test(w.id || "")))) ctx.mods.push({ l: "Песчаный двойник", v: 2 }); },
  };
  A["mirage-scorpion"] = {
    time: "bonus", tgt(u) { return { type: "cell", prompt: "Обманка: куда перенестись?", cells: B.cellsWithin(u, 3).filter(([x, y]) => B.canStand(u, x, y)), kind: "move" }; }, can() { return true; },
    async run(u, pk, ctl) { let c = pk.cell; if (!c) { const cs = B.cellsWithin(u, 3).filter(([x, y]) => B.canStand(u, x, y)); c = cs[Math.floor(Math.random() * cs.length)]; } if (!c) return false; ctl.commit(); await B.teleport(u, c[0], c[1]); addStatus(u, "hidden", { k: Infinity, data: { unseen: true, dc: 10 + dcOf(u, "dex") - 8 } }); fx(u, "растворился в мареве", "good"); log(`${u.name} растворяется в мареве.`, "skill"); return true; },
    ai(u) { return !has(u, "hidden") && u.hp < u.maxHp * 0.7 ? { score: 9 } : null; },
  };
  /* Стервятник мёртвых земель (7, минибосс): тяжёлое оружие с замахом */
  P["dead-vulture"] = {
    onHitDealt(u, { tgt, atk }) {
      if (!tgt || !heavyMelee(u, atk)) return;
      if (has(u, "hookreach") && alive(tgt) && !tgt.down && dist(u, tgt) > 1) B.queue(async () => { if (alive(tgt) && !tgt.down && dist(u, tgt) > 1) { if (await B.pullAdjacent(tgt, u)) fx(tgt, "притянут", "bad"); } });
      const side = enemiesOf(u).find(e => e !== tgt && alive(e) && !e.down && dist(e, tgt) <= 1); if (!side || u.stormRound === B.S.round) return; u.stormRound = B.S.round;
      B.queue(async () => { if (alive(side) && !side.down) await B.applyDamage(u, side, [{ v: Math.max(1, Math.floor(roll(atk.dmg ? atk.dmg.n || 1 : 1, atk.dmg ? atk.dmg.s || 6 : 6).total / 2 + 1)), dt: atk.dt || "slash", label: "Крылья бури" }], { src: u, noAbilParts: true }); });
    },
  };
  A["dead-vulture"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can(u) { return has(u, "hookreach") ? "уже действует" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "hookreach", { k: Infinity, data: { endAtEndOf: u.id, endTurnNo: u.turnsTaken } }); fx(u, "когти-крючья", "good"); log(`${u.name}: до конца хода досягаемость +1, задетого издалека притянет.`, "skill"); return true; },
    ai(u) { return !has(u, "hookreach") && !within(u, 1).length && foesIn(u, 6).length ? { score: 10 } : null; },          // 09.11: враг в пределах рывка (раньше — ровно в 3 м до движения, почти не срабатывало)
  };
  const prevAttacksOfSand = B.attacksOf;
  B.attacksOf = u => { const list = prevAttacksOfSand(u); return has(u, "hookreach") ? list.map(a => a.kind === "melee" ? { ...a, reach: (a.reach || 1) + 1 } : a) : list; };
  /* Кель адской пустыни (7, страж): эссенция — маг земли; монстр — ныряет и выныривает по подсвеченной зоне */
  P["kel-worm"] = { abilityParts(u, { tgt, parts, o }) { if (!tgt || tgt === u || tgt.side === u.side || o.kelDone || !parts.some(p => p.v > 0)) return; o.kelDone = true; parts.push({ v: roll(1, 6).total, dt: "earth", label: "Сердце пустыни" }); if (alive(tgt)) addStatus(tgt, "slowed", { k: 1, when: "end", data: { add: -1 } }); } };
  const kelZone = (S, cx, cy) => { const cells = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (B.inB(cx + dx, cy + dy)) cells.push([cx + dx, cy + dy]); return cells; };
  P["body:kel-worm"] = { async turnStartAsync(u) {
    const S = B.S;
    if (has(u, "underground") && u.kelMark) {
      const { x: cx, y: cy, cells } = u.kelMark; S.zones = (S.zones || []).filter(z => z.id !== "kel" + u.id); u.kelMark = null; removeStatus(u, "underground");
      let spot = null; for (let r = 1; r <= 4 && !spot; r++) for (let oy = -r; oy <= r && !spot; oy++) for (let ox = -r; ox <= r && !spot; ox++) { const x = cx - 1 + ox, y = cy - 1 + oy; if (x >= 0 && y >= 0 && B.canStand(u, x, y)) spot = [x, y]; }
      const victims = live().filter(o => o !== u && cells.some(([x, y]) => footprint(o).some(([fx2, fy]) => fx2 === x && fy === y)));
      if (spot) await B.teleport(u, spot[0], spot[1]);
      log(`${u.name} вырывается из песка!`, "bad"); const g = ui(); if (g) g.banner("Кель вынырнул!");
      for (const t of victims) if (alive(t) && t !== u) await saveDmg(u, t, "dex", dcOf(u, "str"), [3, 8], "bludgeon", "Кель выныривает");
      for (const t of live().filter(o => o !== u && o.side !== u.side && dist(u, o) <= 1)) if (alive(t)) await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "bludgeon", label: "Удар телом" }], { src: u, splash: true, noAbilParts: true });
      u.kelOut = S.round; return;
    }
    if (S.round >= 2 && S.round - (u.kelOut || 0) >= 2 && !has(u, "underground")) {
      const ts = enemiesOf(u).filter(e => alive(e) && !e.down); if (!ts.length) return; const t = ts[Math.floor(Math.random() * ts.length)];
      const cells = kelZone(S, t.x, t.y); u.kelMark = { x: t.x, y: t.y, cells }; (S.zones ||= []).push({ id: "kel" + u.id, kind: "kel", cells });
      addStatus(u, "underground", { k: Infinity }); log(`${u.name} уходит под песок — земля дрожит у ${t.name} (подсвечено, где он вынырнет).`, "bad");
      B.spendTime(u, "action"); B.spendTime(u, "bonus"); if (u.t) u.t.move = 0;
    } } };
  A["kel-worm"] = {
    time: "action", tgt(u) { return specUnit(u, "Разлом земли: в сторону кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const S = B.S, c = B.center ? B.center(u) : { x: u.x, y: u.y }; const sx = Math.sign(t.x - u.x), sy = Math.sign(t.y - u.y); const cells = [];
      let x = u.x, y = u.y; for (let i = 0; i < 4; i++) { x += sx; y += sy; if (!B.inB(x, y)) break; cells.push([x, y]); }
      log(`${u.name} раскалывает землю!`, "skill");
      for (const o of live().filter(o => o !== u && o.side !== u.side && cells.some(([cx, cy]) => footprint(o).some(([fx2, fy]) => fx2 === cx && fy === cy)))) await saveDmg(u, o, "dex", dcOf(u, "int"), [3, 6], "earth", "Разлом земли");
      for (const [cx, cy] of cells) { const cur = S.cells[cy] && S.cells[cy][cx]; const ti = cur ? D.terrain[cur] : null; if (ti && ti.obstacle) continue; (S.tmpSand ||= {})[cx + "," + cy] = { old: cur || "", left: 2 }; S.cells[cy][cx] = "quicksand"; }
      const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const ts = foesIn(u, 4); return ts.length >= 1 ? { unit: ts[0], score: 11 } : null; },
  };
  /* ===== Разлом «Зелёная шахта» (07.11): 13 монстров ===== */
  Object.assign(D.essCd, { "goblin-miner": 3, kobold: 3, slime: 3, "kobold-guard": 3, "goblin-blaster": 4, "acid-slime": 3, "stone-slime": 3, "split-slime": 4, "mine-ghost": 3, "cart-mimic": 3, "kobold-captain": 4, "goblin-foreman": 5, rimuru: 4 });
  Object.assign(D.monTune, {
    "goblin-miner": { role: "brute", focus: ["nearest"], fleeHp: 0.3 }, kobold: { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, slime: { role: "brute", focus: ["nearest"], noFlee: true },
    "kobold-guard": { role: "brute", focus: ["nearest"], noFlee: true }, "goblin-blaster": { role: "ranged", keep: 3, focus: ["cluster", "nearest"], fleeHp: 0.3 }, "acid-slime": { role: "brute", focus: ["nearest"], noFlee: true },
    "stone-slime": { role: "brute", focus: ["nearest"], noFlee: true }, "split-slime": { role: "brute", focus: ["nearest"], noFlee: true }, "mine-ghost": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true },
    "cart-mimic": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "kobold-captain": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "goblin-foreman": { role: "ranged", keep: 2, focus: ["cluster", "nearest"], noFlee: true }, rimuru: { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  const lineFrom = (u, t, n) => { const sx = Math.sign(t.x - u.x), sy = Math.sign(t.y - u.y), out = []; let x = u.x, y = u.y; for (let i = 0; i < n; i++) { x += sx; y += sy; if (!B.inB(x, y)) break; out.push([x, y]); } return out; };
  const unitsOn = (cells, side) => live().filter(o => o.side !== side && cells.some(([cx, cy]) => footprint(o).some(([fx2, fy]) => fx2 === cx && fy === cy)));
  /* Гоблин-шахтёр (9): «Шахтёрская сноровка» — вне боя (index.html digShouldWear) */
  P["goblin-miner"] = {};
  A["goblin-miner"] = {
    time: "action", tgt(u) { return specUnit(u, "Обвал кирки: в сторону кого?", foesIn(u, 2), B.cellsWithin(u, 2), "attack"); }, can(u) { return foesIn(u, 2).length ? true : "нет цели в 2 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} обрушивает свод киркой.`, "skill"); for (const o of unitsOn(lineFrom(u, t, 2), u.side)) { const sv = await saveDmg(u, o, "dex", dcOf(u, "str"), [1, 6], "bludgeon", "Обвал кирки"); if (!sv.ok && alive(o)) addStatus(o, "prone", { k: Infinity }); } return true; },
    ai(u) { const ts = foesIn(u, 2); return ts.length ? { unit: ts[0], score: 8 } : null; },
  };
  /* Кобольд (9) */
  P.kobold = { attackMods(u, ctx) { if (ctx.tgt && ctx.adv && alliesOf(u).some(a => a !== u && alive(a) && !a.down && dist(a, ctx.tgt) <= 1)) ctx.adv.push("стайная тактика"); } };
  A.kobold = {
    time: "action", tgt(u) { const cs = B.cellsWithin(u, 2).filter(([x, y]) => !B.occupant(x, y) && !(B.terrain(x, y))); return { type: "cell", prompt: "Камнепад: куда поставить ловушку?", cells: cs, kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { let c = pk.cell; if (!c) { const cs = B.cellsWithin(u, 2).filter(([x, y]) => !B.occupant(x, y) && !B.terrain(x, y)); c = cs[Math.floor(Math.random() * cs.length)]; } if (!c) return false; ctl.commit(); setTrap(u, c[0], c[1], { dmg: "1к6" }); log(`${u.name} возится у стены штольни.`, "skill"); return true; },
    ai(u) { return foesIn(u, 4).length && !within(u, 1).length ? { score: 5 } : null; },
  };
  /* Слизь (9) */
  P.slime = { resist(u, { dt }) { return dt === "bludgeon"; } };
  A.slime = {
    time: "action", tgt(u) { return specUnit(u, "Липкий плевок: в кого?", foesIn(u, 3), B.cellsWithin(u, 3), "attack"); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "con"), "Липкий плевок", ["restrain"], u); if (!sv.ok && alive(t)) { addStatus(t, "restrained", { k: 2, when: "end" }); fx(t, "прилип", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 3).filter(t => !has(t, "restrained")); return ts.length ? { unit: ts[0], score: 8 } : null; },
  };
  /* Кобольд-страж (8) */
  P["kobold-guard"] = { slowAura(e, { u }) { return dist(e, u) <= 1 ? 1 : 0; }, immune(u, c) { return c && c.id === "push" && (u.side !== "hero" || (B.offOf && B.offOf(u) && /shield/.test(B.offOf(u).id || ""))); } };
  A["kobold-guard"] = {
    time: "action", tgt(u) { return specUnit(u, "Таран щитом: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "str", dcOf(u, "str"), "Таран щитом", ["push"], u); if (!sv.ok && alive(t)) { if (B.push) await B.push(t, u.x, u.y, 1); if (alive(t)) addStatus(t, "prone", { k: Infinity }); fx(t, "сбит", "bad"); } return true; },
    ai(u) { const ts = within(u, 1).filter(t => !has(t, "prone")); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Гоблин-подрывник (8) */
  P["goblin-blaster"] = { abilityParts(u, { tgt, parts, o }) { if (!tgt || tgt.side === u.side || o.fuseDone || !parts.some(p => p.dt === "fire" && p.v > 0)) return; o.fuseDone = true; parts.push({ v: roll(1, 4).total, dt: "fire", label: "Короткий фитиль" }); } };
  const blast = async (u, t, dice, label) => { const cx = t.x, cy = t.y; log(`${u.name} швыряет ${label.toLowerCase()}.`, "skill"); const g = ui(); if (g && g.fxAbility) try { g.fxAbility(u, label); } catch (e) {}
    for (const o of live().filter(o => o !== u && footprint(o).some(([fx2, fy]) => Math.max(Math.abs(fx2 - cx), Math.abs(fy - cy)) <= 1))) await saveDmg(u, o, "dex", dcOf(u, "dex"), dice, "fire", label);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (B.inB(cx + dx, cy + dy) && B.terrain(cx + dx, cy + dy) === "dynamite" && B.hitObject) {} };
  A["goblin-blaster"] = {
    time: "action", tgt(u) { return specUnit(u, "Динамитная шашка: в кого?", foesIn(u, 3), B.cellsWithin(u, 3), "attack"); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); await blast(u, t, [1, 6, 2], "Динамитная шашка"); return true; },
    ai(u) { const ts = foesIn(u, 3).filter(t => dist(u, t) >= 2); return ts.length ? { unit: ts.sort((a, b) => live().filter(o => o.side === a.side && dist(o, a) <= 1).length - live().filter(o => o.side === b.side && dist(o, b) <= 1).length).pop(), score: 11 } : null; },
  };
  /* Кислотная слизь (8) */
  P["acid-slime"] = { async onDamagedAsync(u, { src, o }) { if (!src || !alive(src) || !(o && o.melee) || u.acidRound === B.S.round) return; u.acidRound = B.S.round; await B.applyDamage(u, src, [{ v: roll(1, 4).total, dt: "acid", label: "Едкая плоть" }], { src: u, noAbilParts: true }); } };
  A["acid-slime"] = {
    time: "action", tgt(u) { return specUnit(u, "Кислотный плевок: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "con"), "Кислотный плевок", [], u); if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "acid", label: "Кислотный плевок" }], { src: u }); if (alive(t)) { const c = has(t, "corroded"); if (c) c.data.prot = (c.data.prot || 0) - 1; else addStatus(t, "corroded", { k: Infinity, data: { prot: -1 } }); fx(t, "броня разъедена", "bad"); } } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 4); return ts.length ? { unit: ts.sort((a, b) => (b.prot || 0) - (a.prot || 0))[0], score: 10 } : null; },
  };
  /* Каменная слизь (8) */
  P["stone-slime"] = { speedBonus() { return -1; }, turnStart(u) { if (!has(u, "stonecrust")) addStatus(u, "stonecrust", { k: Infinity, data: { prot: 2 } }); } };
  A["stone-slime"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return has(u, "faithwall") ? "уже окаменел" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "faithwall", { k: Infinity, data: { endAtStartOf: u.id } }); addStatus(u, "slowed", { k: Infinity, data: { mult: 0, endAtStartOf: u.id } }); fx(u, "окаменел", "good"); log(`${u.name} каменеет: до своего хода физический урон вполовину.`, "skill"); return true; },
    ai(u) { return u.hp < u.maxHp * 0.6 && within(u, 1).length ? { score: 9 } : null; },
  };
  /* Делящаяся слизь (8): эссенция «Второе тело»; монстр делится от удара 8+ */
  P["split-slime"] = { beforeZero(u) { if (u.side !== "hero" || u.secondBody) return false; u.secondBody = true; log(`${u.name}: второе тело — встаёт с 5 ОЗ!`, "good"); fx(u, "второе тело", "good"); return 5; } };
  P["body:split-slime"] = { onDamaged(u, { total }) { if (total < 8 || !alive(u) || (u.splits || 0) >= 2) return; u.splits = (u.splits || 0) + 1; B.queue(async () => { if (!alive(u)) return; const m = B.monUnit("slime", -1), c = B.freeCellsNear(u, 1, m)[0]; if (!c) return; m.x = c[0]; m.y = c[1]; if (u.side === "hero") m.noReward = true; B.addUnit(m, B.S.order[B.S.turn]); log(`От ${u.name} отделяется малая слизь.`, "bad"); }); } };
  A["split-slime"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return B.freeCellsNear(u, 1, { size: 1, side: u.side, id: "x" }).length ? true : "нет места рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const m = B.monUnit("slime", -1), c = B.freeCellsNear(u, 1, m)[0]; if (!c) return true; m.x = c[0]; m.y = c[1]; m.noReward = true;
      if (u.side === "hero") { m.side = "hero"; m.summon = true; m.auto = true; m.kind = "slime"; m.threat = 3; m.name = "Слизень-приманка"; }
      B.addUnit(m, B.S.order[B.S.turn]); if (u.side === "hero") { m.side = "hero"; m.threat = 3; } log(`${u.name} отпочковывает слизня.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { return (u.buds || 0) < 1 && within(u, 1).length ? (u.buds = (u.buds || 0) + 1, { score: 6 }) : null; },
  };
  /* Рудничный призрак (8) */
  P["mine-ghost"] = { defendMods(t, ctx) { const S = B.S; if (S && S.dark && !S.torch && ctx && ctx.dis) ctx.dis.push("свет погибели"); } };
  P["body:mine-ghost"] = { attackMods(u, ctx) { const S = B.S; if (S && (S.torch || !S.dark) && ctx.dis) ctx.dis.push("боится света"); } };
  A["mine-ghost"] = {
    time: "action", tgt(u) { return specUnit(u, "Шёпот обвала: кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "wis", dcOf(u, "cha"), "Шёпот обвала", ["fear"], u); if (!sv.ok && alive(t)) { addStatus(t, "frightened", { k: 2, when: "end", data: { by: u.id } }); fx(t, "испуган", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => !has(t, "frightened")); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Вагонетка-мимик (8): «Двойное дно» — рюкзак (index.html bagSize); у монстра — руда при гибели */
  P["cart-mimic"] = {};
  P["body:cart-mimic"] = { onDeath(u) { const S = B.S; if (S) { (S.found ||= []).push({ t: "g", id: "stone-8", qty: 2 }); log("Из кузова вагонетки высыпается руда: 2 камня.", "good"); } } };
  A["cart-mimic"] = {
    time: "action", tgt(u) { return specUnit(u, "Наезд: на кого?", foesIn(u, 4).filter(t => dist(u, t) >= 2), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).some(t => dist(u, t) >= 2) ? true : "нет цели в 2–4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const cells = lineFrom(u, t, 4), vic = unitsOn(cells, u.side); log(`${u.name} с грохотом наезжает!`, "skill");
      for (const o of vic) { const sv = await save(o, "dex", dcOf(u, "str"), "Наезд", ["prone"], u); if (!sv.ok && alive(o)) { await B.applyDamage(u, o, [{ v: roll(1, 8).total, dt: "bludgeon", label: "Наезд" }], { src: u }); if (alive(o)) addStatus(o, "prone", { k: Infinity }); } }
      const c = freeNear(u, t); if (c) await B.teleport(u, c[0], c[1]); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => dist(u, t) >= 2); return ts.length ? { unit: ts[0], score: 11 } : null; },
  };
  /* Глава стражи кобольдов (7, минибосс): танк */
  P["kobold-captain"] = { saveAura(a, { u, ctx }) { if (u !== a && u.side === a.side && dist(a, u) <= 2 && ctx && ctx.mods) ctx.mods.push({ l: "Командир штольни", v: 1 }); } };
  A["kobold-captain"] = {
    time: "action", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); for (const a of [u, ...alliesOf(u).filter(x => x !== u && alive(x) && dist(u, x) <= 1)]) { addStatus(a, "shieldlock", { k: Infinity, data: { prot: 2, endAtStartOf: u.id } }); fx(a, "щиты сомкнуты", "good"); } log(`${u.name}: «Сомкнуть щиты!»`, "skill"); return true; },
    ai(u) { const n = alliesOf(u).filter(x => x !== u && alive(x) && dist(u, x) <= 1).length; return within(u, 1).length && !has(u, "shieldlock") ? { score: 8 + n * 3 } : null; },
  };
  /* Главный прораб (7, минибосс): доход (вне боя) + призыв */
  P["goblin-foreman"] = {};
  P["body:goblin-foreman"] = { attackMods() {} };
  A["goblin-foreman"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return B.freeCellsNear(u, 2, { size: 1, side: u.side, id: "x" }).length ? true : "нет места рядом"; },
    async run(u, pk, ctl) { ctl.commit(); log(`${u.name}: «Свистать всех!»`, "skill"); const g = ui(); if (g) g.banner("Свистать всех!");
      if (u.side !== "hero") { const got = B.spawnFoes(["goblin-miner", "goblin-miner"], u);  return true; }
      const m = B.monUnit("goblin-miner", -1), c = B.freeCellsNear(u, 1, m)[0]; if (!c) return true; m.x = c[0]; m.y = c[1]; m.side = "hero"; m.summon = true; m.auto = true; m.kind = "miner"; m.noReward = true; m.name = "Шахтёр-помощник"; B.addUnit(m, B.S.order[B.S.turn]); m.side = "hero"; if (g) g.refresh(); return true; },
    ai(u) { return (u.calls || 0) < 1 ? (u.calls = 1, { score: 14 }) : null; },
  };
  /* Римуру, король слизи (7, страж) */
  P.rimuru = { dmgFlat(u, { dt, v }) { return (dt === "poison" || dt === "acid") && v > 0 ? -v : 0; }, turnStart(u) { if (u.hp < u.maxHp) { B.heal(u, 3, u); fx(u, "+3", "good"); } } };
  const rimBodies = u => B.S.units.filter(o => o !== u && !alive(o) && !o.fled && o.ref !== undefined && o.x != null && dist(u, o) <= 1 && !o.eaten);
  A.rimuru = {
    time: "action", tgt(u) { const bs = rimBodies(u); return { type: "none", prompt: bs.length ? `Поглотить: ${bs[0].name}` : "" }; }, can(u) { return rimBodies(u).length ? true : "рядом нет павших"; },
    async run(u, pk, ctl) { const b = rimBodies(u)[0]; if (!b) return false; ctl.commit(); b.eaten = true; const pid = b.ref && P[b.ref] ? b.ref : null; if (pid && !u.pass.includes(pid)) u.pass.push(pid);
      u.temp = Math.max(u.temp || 0, 5); log(`${u.name} поглощает ${b.name}${pid ? " и перенимает его силу" : ""}: +5 временных ОЗ.`, "skill"); fx(u, "поглощение", "good"); return true; },
    ai(u) { return rimBodies(u).length ? { score: 13 } : null; },
  };
  /* ===== Пылающие земли и Зона ловушек: новые 8 класса (07.11) — незавершённый клинок, пепельный сыч, заводной апельсин, маятниковый страж ===== */
  Object.assign(D.essCd, { "unfinished-blade": 3, "ash-owl": 4, "clockwork-orange": 4, "pendulum-guard": 3 });
  Object.assign(D.monTune, { "unfinished-blade": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, "ash-owl": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 },
    "clockwork-orange": { role: "brute", focus: ["nearest"], noFlee: true }, "pendulum-guard": { role: "brute", focus: ["nearest"], noFlee: true } });
  const isBlade = (u, atk) => atk && atk.kind === "melee" && (u.side !== "hero" || (atk.w && /sword|dagger|rapier|scimitar|saber|blade|меч|кинжал|рапир|сабл|клин/i.test(`${atk.w.id} ${atk.w.name || ""}`)));
  P["unfinished-blade"] = {
    attackMods(u, ctx) { if (!isBlade(u, ctx.atk) || !ctx.tgt) return; if (u.ubTgt === ctx.tgt.id && u.ubStack) ctx.dmgPlus = (ctx.dmgPlus || 0) + Math.min(3, u.ubStack); },
    onHitDealt(u, { tgt, atk }) { if (!tgt || !isBlade(u, atk)) return; if (u.ubTgt === tgt.id) u.ubStack = Math.min(3, (u.ubStack || 0) + 1); else { u.ubTgt = tgt.id; u.ubStack = 1; } },
  };
  P["body:unfinished-blade"] = { attackMods(u, ctx) { if (B.S && B.S.round <= 3 && ctx.extra) ctx.extra.push({ n: 1, s: 4, b: 0, dt: "fire", label: "Раскалённый металл" }); }, vulnerable(u, { dt }) { return dt === "bludgeon" && B.S && B.S.round > 3; } };
  A["unfinished-blade"] = {
    time: "action", tgt(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= 4 && (!B.visibleTo || B.visibleTo(u, t))); return specUnit(u, "Раскалённый выпад: на кого?", ts, B.cellsWithin(u, 4), "attack"); },
    can(u) { return enemiesOf(u).some(t => alive(t) && !t.down && dist(u, t) <= 4) ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); if (dist(u, t) > 1) await B.pullAdjacent(u, t); if (dist(u, t) > 1) { log(`${u.name} не дотягивается до ${t.name}.`); return true; }
      const r = await B.doAttack(u, t, a, { extra: [{ n: 1, s: 6, b: 0, dt: "fire", label: "Раскалённый выпад" }] }); return true; },
    ai(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) >= 2 && dist(u, t) <= 4); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 12 } : null; },
  };
  P["ash-owl"] = { defendMods(t, ctx) { if (ctx && ctx.atk && ctx.atk.kind === "ranged" && t.t && (t.t.moved || 0) > 0 && ctx.dis) ctx.dis.push("пепельные крылья"); } };
  A["ash-owl"] = {
    time: "bonus", tgt(u) { return { type: "cell", prompt: "Пепельный вихрь: центр облака", cells: B.cellsWithin(u, 4), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { let c = pk.cell; if (!c) { const t = enemiesOf(u).filter(e => alive(e) && !e.down && dist(u, e) <= 4).sort((a, b) => (b.atk && b.atk.some ? 0 : 0) - 0)[0]; if (!t) return false; c = [t.x, t.y]; } ctl.commit();
      const cells = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (B.inB(c[0] + dx, c[1] + dy)) cells.push([c[0] + dx, c[1] + dy]);
      (B.S.dust ||= []).push({ cells, until: B.S.round + 2 }); log(`${u.name} поднимает вихрь пепла.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { return enemiesOf(u).some(e => alive(e) && !e.down && dist(u, e) <= 4) && !(B.S.dust || []).some(d => d.until >= B.S.round) ? { score: 7 } : null; },
  };
  const orangeBoom = async (u, dice, label) => { if (u.boomed) return; u.boomed = true; const g = ui(); if (g) { g.banner(label); if (g.fxBoom) g.fxBoom(u.x, u.y, 1); } log(`${u.name} взрывается!`, "bad");
    for (const o of live().filter(o => o !== u && dist(u, o) <= 1)) if (alive(o)) await saveDmg(u, o, "dex", dcOf(u, "dex"), dice, "fire", label); };
  P["clockwork-orange"] = { initBonus() { return 2; }, speedBonus(u) { return B.S && B.S.round === 1 ? 2 : 0; } };
  P["body:clockwork-orange"] = {
    async turnStartAsync(u) { if (alive(u) && !u.down && enemiesOf(u).some(e => alive(e) && !e.down && dist(u, e) <= 1)) { await orangeBoom(u, [2, 6], "Заводной апельсин взрывается"); if (alive(u)) B.kill(u, null); } },
    onDeath(u) { if (u.boomed) return; B.queue(async () => { await orangeBoom(u, [1, 6], "Хлопок механизма"); }); },
  };
  A["clockwork-orange"] = {
    time: "action", tgt(u) { return specUnit(u, "Заводная бомба: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} выпускает заводную бомбу — она семенит к ${t.name}.`, "skill");
      for (const o of live().filter(o => o !== u && o.side !== u.side && footprint(o).some(([fx2, fy]) => Math.max(Math.abs(fx2 - t.x), Math.abs(fy - t.y)) <= 1))) if (alive(o)) await saveDmg(u, o, "dex", dcOf(u, "int"), [1, 6, 2], "fire", "Заводная бомба");
      return true; },
    ai(u) { return null; },
  };
  P["pendulum-guard"] = { async reactEnter(u, mover) { if (!mover || mover.side === u.side || !alive(mover) || mover.down || !alive(u) || u.down || u.pendRound === B.S.round) return; u.pendRound = B.S.round; const a = atkFor(u, "melee"); if (!a || dist(u, mover) > (a.reach || 1)) return; log(`${u.name} рубит маятником вошедшего ${mover.name}.`, "skill"); await B.doAttack(u, mover, a, {}); } };
  A["pendulum-guard"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { ctl.commit(); log(`${u.name} раскручивает лезвия.`, "skill"); for (const t of within(u, 1)) { const sv = await saveDmg(u, t, "dex", dcOf(u, "str"), [2, 6], "slash", "Режущий оборот"); if (!sv.ok && alive(t) && !(B.noBlood && B.noBlood(t))) addStatus(t, "bleeding", { k: 10, when: "end", src: u.id, data: { dice: "1к4" } }); } return true; },
    ai(u) { const n = within(u, 1).length; return n >= 1 ? { score: 7 + n * 4 } : null; },
  };
  /* ===== Разлом «Чаща прошлого» (08.11): монстры 9–7 класса ===== */
  Object.assign(D.essCd, { "moss-hedgehog": 4, "firefly-swarm": 4, "branded-critter": 3, "tree-lynx": 3, "chimera-hound": 3, homunculus: 4, "alch-intern": 3, "lab-direwolf": 4, "senior-alch": 3, "mutant-boar": 3, "fled-chimera": 4, "swarm-mother": 5 });
  Object.assign(D.monTune, {
    "moss-hedgehog": { role: "brute", focus: ["nearest"], noFlee: true }, "firefly-swarm": { role: "skirmish", focus: ["cluster", "nearest"], noFlee: true }, "branded-critter": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true },
    "tree-lynx": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 }, "chimera-hound": { role: "brute", focus: ["nearest"], noFlee: true }, homunculus: { role: "ranged", keep: 3, focus: ["nearest"], fleeHp: 0.3 },
    "alch-intern": { role: "ranged", keep: 3, focus: ["cluster", "nearest"], fleeHp: 0.3 }, "lab-direwolf": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "senior-alch": { role: "ranged", keep: 3, focus: ["cluster", "nearest"], fleeHp: 0.2 },
    "mutant-boar": { role: "brute", focus: ["nearest"], noFlee: true }, "fled-chimera": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "swarm-mother": { role: "ranged", keep: 2, focus: ["nearest"], noFlee: true },
  });
  Object.assign(D.status, {
    curled: { name: "Клубок", good: true, ico: '<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', desc: "+3 Защиты, нельзя сбить с ног, скорость 0." },
    glare: { name: "Мерцание роя", good: false, ico: '<circle cx="12" cy="12" r="2"/><circle cx="6" cy="8" r="1.4"/><circle cx="18" cy="9" r="1.4"/><circle cx="8" cy="17" r="1.4"/><circle cx="17" cy="16" r="1.4"/>', desc: "−1 к атакам." },
    roar: { name: "Львиный рык", good: true, ico: '<path d="M4 9v6h4l6 4V5L8 9z"/><path d="M17 8a5 5 0 010 8"/>', desc: "+2 к урону." },
    mutagen: { name: "Мутаген", good: true, ico: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3"/>', desc: "Мутаген в крови." },
  });
  const dualWield = u => u.side === "hero" && B.attacksOf(u).some(a => a.offhand);
  const pastHeavy = (u, a) => a && a.kind === "melee" && !a.offhand && (u.side !== "hero" || !a.w || (a.w.props || []).some(p => /Двуруч|Тяжёл/.test(p)));
  const temp = (u, rounds) => B.S.round + rounds;
  // зелья лечения: бонусы эссенций (гомункул, интерн, старший алхимик) — B.potionBonus вызывается из usePotion (battle-act.js)
  B.potionBonus = (u, t) => { let v = 0; const pas = id => (u.pass || []).includes(id), out = [];
    if (pas("homunculus") && t && t !== u) { const d = roll(1, 4).total; v += d; out.push(`ассистент +${d}`); }
    if (pas("senior-alch")) { const d = roll(1, 6).total; v += d; out.push(`мастер зелий +${d}`); }
    if (pas("alch-intern") && t === u) { const d4 = roll(1, 4).total; if (d4 === 1) { v -= 2; out.push("неопытная рука −2"); } else if (d4 === 4) { const d = roll(1, 6).total; v += d; out.push(`неопытная рука +${d}`); } }
    if (out.length) log(`${u.name}: ${out.join(", ")}.`, "skill"); return v; };
  B.potionReach = u => ((u.pass || []).includes("homunculus") ? 2 : 1);
  /* Мшистый ёж (9) */
  P["moss-hedgehog"] = { async onDamagedAsync(u, { src, o }) { if (!src || !alive(src) || !(o && o.melee)) return; const v = has(u, "dodging") || has(u, "curled") ? 3 : 1; await B.applyDamage(u, src, [{ v, dt: "pierce", label: "Иглы" }], { src: u }); },
    immune(u, { id }) { return id === "prone" && !!has(u, "curled"); } };
  A["moss-hedgehog"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "curled", { k: 1, when: "start", data: { prot: 3 } }); addStatus(u, "slowed", { k: 1, when: "start", data: { mult: 0 } }); fx(u, "клубок", "good"); log(`${u.name} сворачивается в колючий клубок.`, "skill"); return true; },
    ai(u) { return u.hp < u.maxHp * 0.6 && within(u, 1).length && !has(u, "curled") ? { score: 8 } : null; },
  };
  /* Светлячковый рой (9): боится огня и широких ударов */
  P["firefly-swarm"] = {};
  P["body:firefly-swarm"] = { vulnerable(u, { dt }) { return dt === "fire"; } };
  A["firefly-swarm"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Слепящее мерцание"); log(`${u.name}: слепящее мерцание.`, "skill");
      for (const t of foesIn(u, 2)) { const sv = await save(t, "con", dcOf(u, "dex"), "Слепящее мерцание", ["blind"], u); if (!sv.ok && alive(t)) { addStatus(t, "dazzled", { k: 1, when: "end" }); fx(t, "ослеплён", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 2).length; return n ? { score: 6 + n * 3 } : null; },
  };
  /* Клеймёный зверёк (9) */
  P["branded-critter"] = { dmgFlat(u, { dt, v }) { return (dt === "poison" || dt === "acid") && v > 0 ? -Math.min(2, v) : 0; }, saveMods(u, ctx) { if (ctx.tags.some(t => /poison|acid/.test(t)) || /яд|кисл/i.test(ctx.label || "")) ctx.mods.push({ l: "Подопытный", v: 2 }); } };
  P["body:branded-critter"] = { onDeath(u) { B.queue(async () => { log(`${u.name} лопается кислотой!`, "bad"); for (const o of live().filter(o => o !== u && dist(u, o) <= 1)) if (alive(o)) await saveDmg(u, o, "dex", dcOf(u, "con"), [1, 6], "acid", "Кислотный хлопок"); }); } };
  A["branded-critter"] = {
    time: "action", tgt(u) { return specUnit(u, "Едкая слюна: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "con"), "Едкая слюна", ["acid"], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "acid", label: "Едкая слюна" }], { src: u }); if (alive(t)) { addStatus(t, "corroded", { k: 2, when: "end", data: { prot: -1 } }); fx(t, "броня разъедена", "bad"); } } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => dist(u, t) > 1); return ts.length ? { unit: ts[0], score: 9 } : null; },
  };
  /* Древесная рысь (8): «Из крон» — первая атака в 1-м раунде */
  P["tree-lynx"] = {
    attackMods(u, ctx) { if (B.S.round === 1 && !u.lynxDone && ctx.adv) ctx.adv.push("из крон"); },
    async attackDone(u, { tgt, res }) { if (B.S.round !== 1 || u.lynxDone) return; u.lynxDone = true; if (res && res.hit && tgt && alive(tgt) && !tgt.down) { const sv = await save(tgt, "str", dcOf(u, "dex"), "Из крон", ["prone"], u); if (!sv.ok && alive(tgt)) { B.knock(tgt, u); fx(tgt, "сбит с ног", "bad"); } } },
  };
  A["tree-lynx"] = {
    time: "bonus", tgt(u) { return { type: "cell", prompt: "Рысий прыжок: куда?", cells: B.cellsWithin(u, 3).filter(([x, y]) => B.canStand(u, x, y)), kind: "move" }; }, can() { return true; },
    async run(u, pk, ctl) { let c = pk.cell; if (!c) { const t = enemiesOf(u).filter(e => alive(e) && !e.down).sort((a, b) => a.hp - b.hp)[0]; const cs = B.cellsWithin(u, 3).filter(([x, y]) => B.canStand(u, x, y)); c = t ? cs.sort((p, q) => Math.max(Math.abs(p[0] - t.x), Math.abs(p[1] - t.y)) - Math.max(Math.abs(q[0] - t.x), Math.abs(q[1] - t.y)))[0] : cs[0]; } if (!c) return false; ctl.commit(); await B.teleport(u, c[0], c[1]); fx(u, "прыжок", "good"); log(`${u.name} прыгает.`, "skill"); return true; },
    ai(u) { return !within(u, 1).length && enemiesOf(u).some(e => alive(e) && !e.down && dist(u, e) <= 4) ? { score: 7 } : null; },
  };
  /* Пёс-химера (8) */
  P["chimera-hound"] = { attackMods(u, ctx) { if (ctx.melee && u.hp < u.maxHp / 2) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  A["chimera-hound"] = {
    time: "action", tgt(u) { return specUnit(u, "Двойной укус: в кого?", within(u, 1), cellsAround(u, 1), "attack"); },
    can(u) { if (dualWield(u)) return "только с одним оружием"; return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); log(`${u.name}: двойной укус.`, "skill"); await B.doAttack(u, t, a, {});
      const t2 = alive(t) && !t.down ? t : within(u, 1).find(o => alive(o) && !o.down); if (t2) await B.doAttack(u, t2, { ...a, hit: (a.hit || 0) - 2 }, { noPass: true }); return true; },
    ai(u) { return within(u, 1).length ? { unit: within(u, 1)[0], score: 11 } : null; },
  };
  /* Гомункул-лаборант (8) */
  P.homunculus = {};
  A.homunculus = {
    time: "bonus", tgt(u) { const al = [u, ...alliesOf(u)].filter(a => alive(a) && !a.down && dist(u, a) <= 3); return { type: "unit", prompt: "Укрепляющий раствор: кому?", units: al.map(a => a.id), cells: [], kind: "heal", includeSelf: true }; }, can() { return true; },
    async run(u, pk, ctl) { const t = pk.unit || [u, ...alliesOf(u)].filter(a => alive(a) && !a.down && dist(u, a) <= 3).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (!t) return false; ctl.commit();
      const v = roll(1, 6).total + Math.max(0, amod(u.abil.int)); t.temp = Math.max(t.temp || 0, v); B.tmpPass(t, "past-solution", 2); fx(t, `+${v} врем. ОЗ`, "good"); log(`${u.name}: укрепляющий раствор — ${t.name} +${v} врем. ОЗ и +1 к атакам.`, "skill"); return true; },
    ai(u) { const al = alliesOf(u).filter(a => alive(a) && !a.down && dist(u, a) <= 3 && a.hp < a.maxHp * 0.8); return al.length ? { unit: al[0], score: 9 } : null; },
  };
  // временные «пассивки» на N раундов (баффы без собственных статусов)
  B.tmpPass = (t, id, rounds) => { if (!t.pass.includes(id)) t.pass.push(id); (t.tmpPass ||= {})[id] = B.S.round + rounds; };
  const tmpOn = (u, id) => !!(u.tmpPass && u.tmpPass[id] >= B.S.round);
  P["past-solution"] = { attackMods(u, ctx) { if (tmpOn(u, "past-solution")) ctx.mods.push({ l: "Раствор", v: 1 }); } };
  P["past-roar"] = { attackMods(u, ctx) { if (tmpOn(u, "past-roar")) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  /* Склянки алхимиков: случайный эффект в 3×3 */
  const vialArea = c => { const out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push([c[0] + dx, c[1] + dy]); return out; };
  const inArea = (o, cells) => footprint(o).some(([x, y]) => cells.some(([cx, cy]) => cx === x && cy === y));
  const vial = async (u, c, big) => { const k = rnd3(), cells = vialArea(c), who = live().filter(o => alive(o) && inArea(o, cells)), g = ui();
    const name = ["огненная", "кислотная", "сонная"][k]; if (g) g.banner(`Склянка: ${name}`); log(`${u.name} бросает склянку — ${name}!`, "skill");
    for (const o of who) {
      if (k === 0) await saveDmg(u, o, "dex", dcOf(u, "int"), big ? [3, 6] : [2, 6], "fire", "Огненная склянка");
      else if (k === 1) { const sv = await saveDmg(u, o, "dex", dcOf(u, "int"), big ? [2, 6] : [2, 4], "acid", "Кислотная склянка"); if (!sv.ok && alive(o)) { addStatus(o, "corroded", { k: 2, when: "end", data: { prot: big ? -2 : -1 } }); fx(o, "броня разъедена", "bad"); } }
      else { const sv = await save(o, "con", dcOf(u, "int"), "Сонный газ", ["poison"], u); if (!sv.ok && alive(o)) { addStatus(o, "stunned", { k: 1, when: "end" }); fx(o, "уснул", "bad"); } }
    } return true; };
  const rnd3 = () => Math.floor(Math.random() * 3);
  const vialAI = (u, r) => { const ts = foesIn(u, r); if (!ts.length) return null; let best = null, bn = 0; for (const t of ts) { const n = enemiesOf(u).filter(o => alive(o) && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) <= 1).length - alliesOf(u).filter(o => alive(o) && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) <= 1).length * 2; if (n > bn) { bn = n; best = t; } } return best ? { cell: [best.x, best.y], score: 7 + bn * 3 } : null; };
  P["alch-intern"] = {};
  A["alch-intern"] = {
    time: "action", tgt(u) { return { type: "cell", prompt: "Склянка наугад: куда?", cells: B.cellsWithin(u, 3), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); return vial(u, c, false); }, ai(u) { return vialAI(u, 3); },
  };
  /* Старший алхимик (7): в беде пьёт мутаген */
  P["senior-alch"] = {};
  P["body:senior-alch"] = { turnStart(u) { if (!u.mutDone && u.hp < u.maxHp / 2) { u.mutDone = true; addStatus(u, "mutagen", { k: Infinity }); fx(u, "мутаген!", "bad"); log(`${u.name} пьёт мутаген и звереет: +2 к урону.`, "skill"); } }, attackMods(u, ctx) { if (has(u, "mutagen")) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  A["senior-alch"] = {
    time: "action", tgt(u) { return { type: "cell", prompt: "Склянка: куда?", cells: B.cellsWithin(u, 5), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); return vial(u, c, true); }, ai(u) { return vialAI(u, 5); },
  };
  /* Лютоволк (7) */
  P["lab-direwolf"] = {
    attackMods(u, ctx) { if (ctx.melee && ctx.tgt && has(ctx.tgt, "bleeding") && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "pierce", label: "Рвущие клыки" }); },
    attackDone(u, { tgt, res }) { if (res && res.crit && tgt && alive(tgt) && !(B.noBlood && B.noBlood(tgt))) addStatus(tgt, "bleeding", { k: 10, when: "end", src: u.id, data: { dice: "1к4" } }); },
  };
  P["body:lab-direwolf"] = { onHitDealt(u, { tgt }) { if (tgt && alive(tgt) && !has(tgt, "bleeding") && !(B.noBlood && B.noBlood(tgt))) { addStatus(tgt, "bleeding", { k: 10, when: "end", src: u.id, data: { dice: "1к4" } }); fx(tgt, "кровотечение", "bad"); } } };
  A["lab-direwolf"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 3).length ? true : "никого в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Вой лаборатории"); log(`${u.name} воет.`, "skill");
      for (const t of foesIn(u, 3)) { const sv = await save(t, "wis", dcOf(u, "str"), "Вой лаборатории", ["frightened"], u); if (!sv.ok && alive(t)) { addStatus(t, "frightened", { k: 1, when: "end", data: { by: u.id } }); fx(t, "испуган", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 3).length; return n >= 2 && !u.howled ? (u.howled = true, { score: 10 + n * 2 }) : null; },
  };
  /* Вепрь-мутант (7) */
  P["mutant-boar"] = { attackMods(u, ctx) { if (pastHeavy(u, ctx.atk)) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; }, immune(u, { id }) { return id === "prone"; } };
  A["mutant-boar"] = {
    time: "action", tgt(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= 4 && (!B.visibleTo || B.visibleTo(u, t))); return specUnit(u, "Таран бивнем: на кого?", ts, B.cellsWithin(u, 4), "attack"); },
    can(u) { return enemiesOf(u).some(t => alive(t) && !t.down && dist(u, t) <= 4) ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); if (dist(u, t) > 1) await B.pullAdjacent(u, t); if (dist(u, t) > 1) { log(`${u.name} не добегает до ${t.name}.`); return true; }
      log(`${u.name}: таран бивнем!`, "skill"); const r = await B.doAttack(u, t, a, { dmgPlus: 1 });
      if (r && r.hit && alive(t) && !t.down) { const n = await B.push(t, u.x, u.y, 1); if (n) fx(t, "отброшен", "bad"); else { await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "bludgeon", label: "Удар о препятствие" }], { src: u }); const self = 1 + Math.floor(Math.random() * 2); await B.applyDamage(u, u, [{ v: self, dt: "bludgeon", label: "Отдача тарана" }], {}); fx(t, "врезался", "bad"); } }
      return true; },
    ai(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) >= 1 && dist(u, t) <= 4); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 12 } : null; },
  };
  /* Беглая химера (7): хвост кусает тех, кто закончил ход рядом */
  P["fled-chimera"] = {};
  const prevHAA = B.hookAllAsync;
  B.hookAllAsync = async function (u, name, ctx) { const out = await prevHAA(u, name, ctx);
    if (name === "turnEndAsync" && B.S && alive(u) && !u.down) for (const c of enemiesOf(u).filter(o => alive(o) && !o.down && (o.pass || []).includes("fled-chimera") && dist(o, u) <= 1 && o.tailRound !== B.S.round)) {
      c.tailRound = B.S.round; log(`Змеиный хвост ${c.name} кусает ${u.name}.`, "skill"); const sv = await saveDmg(c, u, "con", dcOf(c, "con"), [1, 6], "poison", "Змеиный хвост"); if (!sv.ok && alive(u)) { addStatus(u, "poisoned", { k: 1, when: "end" }); fx(u, "отравлен", "bad"); } }
    return out; };
  A["fled-chimera"] = {
    time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Львиный рык"); log(`${u.name}: львиный рык!`, "skill");
      for (const o of [u, ...alliesOf(u)].filter(o => alive(o) && !o.down && dist(u, o) <= 2)) { B.tmpPass(o, "past-roar", 2); addStatus(o, "roar", { k: 2, when: "end" }); fx(o, "+2 урона", "good"); } return true; },
    ai(u) { return !u.roared && within(u, 2).length ? (u.roared = true, { score: 9 }) : null; },
  };
  /* Матка роя (7) */
  P["swarm-mother"] = { turnEnd(u) { for (const t of enemiesOf(u).filter(o => alive(o) && dist(u, o) <= 1)) addStatus(t, "glare", { k: 1, when: "end", data: { atkMod: -1 } }); } };
  P["past-timed"] = { turnStart(u) { if (u.dieAt && B.S.round >= u.dieAt && alive(u)) { log(`${u.name} рассеивается.`); B.kill(u, null); } } };
  A["swarm-mother"] = {
    time: "action", tgt() { return { type: "none" }; }, can(u) { return B.freeCellsNear(u, 2, { size: 1, side: u.side, id: "x" }).length ? true : "нет места рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Призыв роя"); log(`${u.name} выпускает рой светлячков.`, "skill");
      if (u.side !== "hero") { const got = B.spawnFoes(["firefly-swarm", "firefly-swarm"], u); got.forEach(m => { m.dieAt = B.S.round + 3; m.pass.push("past-timed"); }); return true; }
      for (let i = 0; i < 2; i++) { const m = B.monUnit("firefly-swarm", -1), c = B.freeCellsNear(u, 1, m)[0]; if (!c) break; m.x = c[0]; m.y = c[1]; m.side = "hero"; m.summon = true; m.auto = true; m.noReward = true; m.name = "Рой-помощник"; m.dieAt = B.S.round + 3; m.pass.push("past-timed"); B.addUnit(m, B.S.order[B.S.turn]); m.side = "hero"; }
      if (g) g.refresh(); return true; },
    ai(u) { return (u.calls || 0) < 2 && B.S.round % 2 === 1 ? (u.calls = (u.calls || 0) + 1, { score: 11 }) : null; },
  };
  /* ===== Чаща прошлого: стражи 6 класса (хранитель, натуралист), Луна, корни, диалоги (08.11) ===== */
  Object.assign(D.essCd, { "fallen-keeper": 4, naturalist: 5, luna: 2 });
  Object.assign(D.monTune, { "fallen-keeper": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, naturalist: { role: "brute", focus: ["weak", "nearest"], noFlee: true }, luna: { role: "brute", focus: ["weak", "nearest"], noFlee: true } });
  D.terrain.roots = { name: "Корни", cost: 2, flammable: true, note: "Труднопроходимы. Горючие." };
  D.SVG.roots = '<path d="M10 90 Q30 60 18 20 M38 94 Q46 60 36 12 M64 94 Q56 58 70 14 M88 88 Q72 60 84 22 M14 54 Q50 40 88 58 M10 76 Q50 66 92 78" stroke="#7a4e24" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M20 34 Q50 26 80 36" stroke="#5a3616" stroke-width="5" fill="none"/>';
  const rootsAt = (x, y, rounds) => { const S = B.S; if (!S.cells[y] || x < 0 || x >= B.W) return; const c = S.cells[y][x]; if (c && c !== "bush" && c !== "roots" && !(D.terrain[c] || {}).thicket) return; S.cells[y][x] = "roots"; (S.tmpRoots ||= []).push({ x, y, until: S.round + rounds, prev: c === "roots" ? null : c }); };
  const clearRoots = (x, y) => { const S = B.S; if (S.cells[y] && S.cells[y][x] === "roots") { const rec = (S.tmpRoots || []).find(r => r.x === x && r.y === y); S.cells[y][x] = rec ? rec.prev || null : null; S.tmpRoots = (S.tmpRoots || []).filter(r => !(r.x === x && r.y === y)); } };
  const prevRoundRoots = B.onRound;
  B.onRound = function (round) { if (prevRoundRoots) prevRoundRoots(round); const S = B.S; if (!S || !S.tmpRoots) return; for (const r of S.tmpRoots.slice()) if (r.until < round) clearRoots(r.x, r.y); };
  const rootedBy = u => { const c = has(u, "restrained"); return c && c.data && c.data.roots ? c : null; };
  B.pastRoots = function (u, opts) { if (!u.hero || u.summon || !B.S) return opts;
    const near = []; for (let y = u.y - 1; y <= u.y + 1; y++) for (let x = u.x - 1; x <= u.x + 1; x++) if (B.S.cells[y] && B.S.cells[y][x] === "roots") near.push([x, y]);
    const stuck = [u, ...alliesOf(u).filter(a => dist(u, a) <= 1)].filter(a => rootedBy(a));
    if (!near.length && !stuck.length) return opts;
    const blade = B.attacksOf(u).some(a => a.kind === "melee" && a.dt === "slash"), fire = has(u, "lit") || B.attacksOf(u).some(a => a.dt === "fire");
    const act = B.timeOK(u, "action") ? null : "действие потрачено", why = act || (blade || fire ? null : "нужно режущее оружие или огонь");
    opts.push({ id: "cut-roots", cat: "item", label: "Срубить корни", ico: "search", sub: "освобождает тебя и соседей, расчищает клетки рядом", time: "action", enabled: !why, why, run: async () => {
      B.spendTime(u, "action"); for (const [x, y] of near) clearRoots(x, y); for (const a of stuck) removeStatus(a, "restrained"); log(`${u.name} ${blade ? "рубит" : "жжёт"} корни.`, "skill"); fx(u, "корни срублены", "good"); const g = ui(); if (g) g.refresh(); return true; } });
    return opts; };
  // «Шприц мутагена» (эксклюзив сундука лаборатории): раз в день в бою, доп. действие
  B.pastSyr = function (u, opts) { const c = u.hero, r = typeof state !== "undefined" && state.run; if (!c || u.summon || !r || !(typeof countGear === "function" && countGear(c, "mutagen-syringe") > 0)) return opts;
    const day = `${r.floor}:${r.day}`, used = r.syrDay === day, bon = B.timeOK(u, "bonus") ? null : "доп. действие потрачено", why = used ? "уже использован сегодня" : bon;
    opts.push({ id: "syringe", cat: "item", label: "Шприц мутагена", ico: "potion", sub: "+2 Силы, регенерация 3 или тёмное зрение до конца боя", time: "bonus", enabled: !why, why, run: async () => {
      let ch = "str"; if (manual(u)) { const x = await B.UI.choose({ title: "Шприц мутагена: что вколоть?", options: [{ id: "str", label: "+2 к Силе" }, { id: "regen", label: "Регенерация 3 ОЗ в начале хода" }, { id: "dv", label: "Тёмное зрение" }] }); if (!x) return false; ch = x; }
      B.spendTime(u, "bonus"); r.syrDay = day;
      if (ch === "str") u.abil.str += 2; else if (ch === "regen") B.tmpPass(u, "past-syrregen", 99); else { u.dv = Math.max(u.dv || 0, 12); }
      log(`${u.name} вкалывает мутаген: ${({ str: "+2 к Силе", regen: "регенерация", dv: "тёмное зрение" })[ch]}.`, "skill"); fx(u, "мутаген", "good");
      if (Math.floor(Math.random() * 6) === 0) { const v = roll(1, 6).total; await B.applyDamage(u, u, [{ v, dt: "poison", label: "Побочный эффект мутагена" }], {}); }
      const g = ui(); if (g) g.refresh(); return true; } });
    return opts; };
  B.pastActions = (u, out) => B.pastSyr(u, B.pastRoots(u, out));          // подключается в конце battle-env.js (он переопределяет B.envActions позже)
  P["past-syrregen"] = { turnStart(u) { if (tmpOn(u, "past-syrregen") && alive(u) && !u.down && u.hp < u.maxHp) { B.heal(u, 3, u); fx(u, "+3", "good"); } } };
  /* Падший хранитель чащи (6, страж) */
  P["fallen-keeper"] = {};
  P["body:fallen-keeper"] = { dmgFlat(u, { dt }) { if (dt === "fire" && B.S) u.burnR = B.S.round; return 0; }, turnStart(u) { if (!alive(u) || u.hp >= u.maxHp) return; if (u.burnR != null && B.S.round - u.burnR <= 1) { fx(u, "огонь не даёт срастись", "bad"); return; } B.heal(u, 4, u); fx(u, "+4", "good"); } };
  A["fallen-keeper"] = {
    time: "action", tgt(u) { return { type: "cell", prompt: "Оплетающие корни: центр 3×3", cells: B.cellsWithin(u, 5), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const g = ui(); if (g) g.banner("Оплетающие корни"); log(`${u.name}: из земли рвутся корни!`, "skill");
      const cells = vialArea(c); for (const [x, y] of cells) rootsAt(x, y, 2);
      for (const o of live().filter(o => alive(o) && o.side !== u.side && inArea(o, cells))) { const sv = await saveDmg(u, o, "str", dcOf(u, "wis"), [2, 6], "bludgeon", "Оплетающие корни"); if (!sv.ok && alive(o)) { addStatus(o, "restrained", { k: 2, when: "end", data: { roots: true } }); fx(o, "опутан корнями", "bad"); } }
      if (g) g.refresh(); return true; },
    ai(u) { return vialAI(u, 5); },
  };
  /* Натуралист-химеролог (6, страж): три фазы; у героя — «Мутаген» на выбор */
  const natSay = (t) => B.say && B.say("naturalist", t);
  P.naturalist = {};
  P["body:naturalist"] = {
    turnStart(u) { const f = u.hp / u.maxHp, g = ui();
      if ((u.phase || 1) < 2 && f < 0.66) { u.phase = 2; B.heal(u, 8, u); if (g) g.banner("Натуралист вкалывает мутаген: полузверь"); log(`${u.name} вкалывает себе мутаген и обрастает шерстью.`, "bad"); fx(u, "полузверь", "bad"); }
      if ((u.phase || 1) < 3 && f < 0.33) { u.phase = 3; if (!u.pass.includes("fled-chimera")) u.pass.push("fled-chimera"); B.heal(u, 10, u); if (g) g.banner("Натуралист становится химерой"); log(`${u.name} превращается в химеру: змеиный хвост, львиная пасть.`, "bad"); fx(u, "химера", "bad"); } },
    attackMods(u, ctx) { if (ctx.melee || ctx.atk) ctx.dmgPlus = (ctx.dmgPlus || 0) + ((u.phase || 1) >= 3 ? 3 : (u.phase || 1) >= 2 ? 1 : 0); },
    speedBonus(u) { return (u.phase || 1) >= 2 ? 2 : 0; },
    onDeath(u) { natSay("мой мой малыш... он завершеннн"); },
  };
  P["past-claws"] = { attackMods(u, ctx) { if (tmpOn(u, "past-claws") && ctx.melee && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "slash", label: "Когти мутагена" }); } };
  P["past-regen"] = { turnStart(u) { if (tmpOn(u, "past-regen") && alive(u) && u.hp < u.maxHp) { B.heal(u, 5, u); fx(u, "+5", "good"); } } };
  P["past-mutend"] = { async turnStartAsync(u) { if (u.mutEnd && B.S.round >= u.mutEnd) { u.mutEnd = 0; const v = roll(1, 4).total; await B.applyDamage(u, u, [{ v, dt: "poison", label: "Отходняк мутагена" }], {}); log(`${u.name}: мутаген выветрился (−${v} ОЗ).`); } } };
  A.naturalist = {
    time: "bonus", tgt(u) { return u.side === "hero" ? { type: "none" } : { type: "cell", prompt: "Склянка: куда?", cells: B.cellsWithin(u, 5), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) {
      if (u.side !== "hero") { const c = pk.cell; if (!c) return false; ctl.commit(); return vial(u, c, true); }
      let ch = "claws"; if (manual(u)) { const r = await B.UI.choose({ title: "Мутаген: что выбрать?", options: [{ id: "claws", label: "Когти: +1к6 к ближнему урону" }, { id: "hide", label: "Шкура: +2 Защиты" }, { id: "regen", label: "Регенерация: 5 ОЗ в начале хода" }] }); if (!r) return false; ch = r; } else ch = u.hp < u.maxHp * 0.5 ? "regen" : "claws";
      ctl.commit(); if (ch === "hide") addStatus(u, "mutagen", { k: 3, when: "end", data: { prot: 2 } }); else { addStatus(u, "mutagen", { k: 3, when: "end" }); B.tmpPass(u, ch === "claws" ? "past-claws" : "past-regen", 3); }
      u.mutEnd = B.S.round + 3; if (!u.pass.includes("past-mutend")) u.pass.push("past-mutend"); fx(u, "мутаген", "good"); log(`${u.name} вкалывает мутаген: ${({ claws: "когти", hide: "шкура", regen: "регенерация" })[ch]}.`, "skill"); return true; },
    ai(u) { return u.side === "hero" ? (u.hp < u.maxHp * 0.6 ? { score: 8 } : null) : vialAI(u, 5); },
  };
  /* Луна (6, финальный страж): оборотень ↔ огромный волк; регенерация, кроме раунда, когда ранили огнём */
  P.luna = { dmgFlat(u, { dt }) { if ((dt === "fire" || dt === "silver") && B.S) u.noRegenR = B.S.round; return 0; }, turnStart(u) { if (!alive(u) || u.down || u.hp >= u.maxHp || u.noRegenR === B.S.round) return; B.heal(u, 3, u); fx(u, "+3", "good"); } };
  P["body:luna"] = {
    turnStart(u) { const g = ui(); u.form ||= "were";
      if (!u.wolfOnce && u.hp <= u.maxHp / 2) { u.wolfOnce = true; u.form = "wolf"; u.formAt = B.S.round; if (g) g.banner("Луна становится огромным волком"); log(`${u.name} рвёт на себе остатки человеческого — перед вами огромный волк.`, "bad"); fx(u, "огромный волк", "bad"); }
      else if (u.wolfOnce && B.S.round - u.formAt >= 2) { u.form = u.form === "wolf" ? "were" : "wolf"; u.formAt = B.S.round; fx(u, u.form === "wolf" ? "волк" : "оборотень", "bad"); } },
    attackMods(u, ctx) { if (u.form === "wolf" && ctx.melee) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; },
    speedBonus(u) { return u.form === "wolf" ? 2 : 0; },
    async attackDone(u, { tgt, res, atk }) { if (!tgt || !atk || atk.kind !== "melee") return;
      if (u.form === "wolf") { if (res && res.hit && alive(tgt) && !tgt.down) { const sv = await save(tgt, "str", dcOf(u, "str"), "Укус волка", ["prone"], u); if (!sv.ok && alive(tgt)) { B.knock(tgt, u); fx(tgt, "сбит с ног", "bad"); } } return; }
      if (res && res.hit && u.xtraR !== B.S.round && alive(tgt) && !tgt.down) { u.xtraR = B.S.round; await B.doAttack(u, tgt, { ...atk, hit: (atk.hit || 0) - 2 }, {}); } },          // вторые когти — только после попадания, −2
  };
  // форма героя (эссенция Луны): на 1 ход; до 10 очков Силы ↔ Ловкости, не ниже 9
  P["past-lunaform"] = {
    turnEnd(u) { const L = u.lunaT; if (!L) return; u.abil.str -= L.ds; u.abil.dex -= L.dd; u.lunaT = null; fx(u, "форма спала", ""); },
    speedBonus(u) { return u.lunaT && u.lunaT.form === "wolf" ? 1 : 0; },
    attackMods(u, ctx) { const L = u.lunaT; if (L && L.form === "were" && ctx.melee && dualWield(u)) ctx.mods.push({ l: "Оборотень (два оружия)", v: 2 }); },
    async attackDone(u, { tgt, res, atk }) { const L = u.lunaT; if (!L || !tgt || !atk || atk.kind !== "melee") return;
      if (L.form === "wolf" && res && res.hit && alive(tgt) && !tgt.down) { const sv = await save(tgt, "str", dcOf(u, "str"), "Укус волка", ["prone"], u); if (!sv.ok && alive(tgt)) { B.knock(tgt, u); fx(tgt, "сбит с ног", "bad"); } }
      if (L.form === "were" && !dualWield(u) && !L.extra && !atk.offhand && lightWeapon(atk) && alive(tgt) && !tgt.down) { L.extra = true; log(`${u.name}: вторая атака когтями оборотня.`, "skill"); await B.doAttack(u, tgt, atk, {}); } },
  };
  A.luna = {
    time: "bonus", tgt() { return { type: "none" }; }, can(u) { return u.side === "hero" ? (u.lunaT ? "форма уже принята" : true) : false; },
    async run(u, pk, ctl) { let form = u.abil.str >= u.abil.dex ? "wolf" : "were";
      if (manual(u)) { const r = await B.UI.choose({ title: "Трансформация: какая форма?", options: [{ id: "wolf", label: `Огромный волк: Ловкость → Сила (${Math.max(0, Math.min(10, u.abil.dex - 9))})` }, { id: "were", label: `Оборотень: Сила → Ловкость (${Math.max(0, Math.min(10, u.abil.str - 9))})` }] }); if (!r) return false; form = r; }
      ctl.commit(); const amt = Math.max(0, Math.min(10, (form === "wolf" ? u.abil.dex : u.abil.str) - 9)), ds = form === "wolf" ? amt : -amt, dd = -ds;
      u.abil.str += ds; u.abil.dex += dd; u.lunaT = { form, ds, dd }; if (!u.pass.includes("past-lunaform")) u.pass.push("past-lunaform");
      fx(u, form === "wolf" ? "огромный волк" : "оборотень", "good"); log(`${u.name}: трансформация — ${form === "wolf" ? `огромный волк (Сила +${amt})` : `оборотень (Ловкость +${amt})`} до конца хода.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { return u.side === "hero" && within(u, 1).length ? { score: 9 } : null; },
  };
  /* Диалог как в новеллах (автор 08.11): портрет слева, текст справа; видят все (и мастер, и игроки по сети), каждый закрывает касанием */
  const DLG_START = { "nat-start": "ВЫ ПРИШЛИ ПОМЕШАТЬ МОЕМУ ШЕДЕВРУ!?", "king-start": "ГРАКХ ПОСТРОИЛ ЭТОТ ГОРОД НА ВАШИХ КОСТЯХ!" };
  B.say = (who, text) => { const S = B.S; if (!S) return; S.dlgKey ||= Math.random().toString(36).slice(2, 8); (S.dialogs ||= []).push({ n: S.dialogs.length + 1, who, text }); B.showDialogs(); };
  const dlgSeen = new Set(), dlgQ = [];
  const dlgOpen = () => { if (!dlgQ.length) return; if (typeof vnShow === "function") { const items = dlgQ.splice(0).map(d => { const m = (typeof MONSTERS !== "undefined" && MONSTERS.find(x => x.id === d.who)) || { name: d.who }; return { name: m.name, face: typeof ART !== "undefined" ? ART.monsterFace(d.who) : "", text: d.text }; }); vnShow(items); } };
  B.showDialogs = () => { const S = B.S; if (!S || !S.dialogs) return; for (const d of S.dialogs) { const k = `${S.dlgKey}:${d.n}`; if (dlgSeen.has(k)) continue; dlgSeen.add(k); dlgQ.push(d); } dlgOpen(); };
  if (typeof setInterval === "function" && typeof document !== "undefined") setInterval(() => { const S = B.S; if (!S || !B.running) return;
    if (S.phase === "fight" && S.ev && S.ev.dialog && !S.dlgStarted && !(B.Net && B.Net.mirroring)) { S.dlgStarted = true; B.say(S.ev.dialog.who, DLG_START[S.ev.dialog.start] || ""); }
    if (S.dialogs) B.showDialogs(); }, 400);
  /* ===== Гоблинград (08.11): монстры 9–6 класса ===== */
  Object.assign(D.essCd, { "goblin-merchant": 3, "goblin-lamplighter": 4, "city-hyena": 3, "goblin-pickpocket": 3, "goblin-arsonist": 3, "mad-goblin": 4, "city-guard": 3, "roof-archer": 4, "clockwork-hound": 3, "goblin-herald": 4, "temple-shaman": 3, "slum-thug": 3, "hob-sergeant": 4, "trollgob-porter": 3, "mad-berserker": 3, "city-captain": 4, "chief-engineer": 4, "mad-pyromancer": 4, "gob-founder": 4 });
  Object.assign(D.monTune, {
    "goblin-merchant": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.5 }, "goblin-lamplighter": { role: "brute", focus: ["nearest"], fleeHp: 0.3 }, "city-hyena": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 },
    "goblin-pickpocket": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.4 }, "goblin-arsonist": { role: "ranged", keep: 3, focus: ["cluster", "nearest"], fleeHp: 0.3 }, "mad-goblin": { role: "brute", focus: ["nearest"], noFlee: true },
    "city-guard": { role: "brute", focus: ["nearest"], noFlee: true }, "roof-archer": { role: "ranged", keep: 3, focus: ["weak", "nearest"], fleeHp: 0.25 }, "clockwork-hound": { role: "brute", focus: ["nearest"], noFlee: true },
    "goblin-herald": { role: "ranged", keep: 2, focus: ["nearest"], fleeHp: 0.3 }, "temple-shaman": { role: "ranged", keep: 3, focus: ["nearest"], fleeHp: 0.3 }, "slum-thug": { role: "brute", focus: ["weak", "nearest"], fleeHp: 0.25 },
    "hob-sergeant": { role: "brute", focus: ["nearest"], noFlee: true }, "trollgob-porter": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "mad-berserker": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "city-captain": { role: "brute", focus: ["nearest"], noFlee: true }, "chief-engineer": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "mad-pyromancer": { role: "ranged", keep: 3, focus: ["cluster", "nearest"], noFlee: true }, "gob-founder": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
  });
  Object.assign(D.status, { gcstand: { name: "Последний рубеж", good: true, ico: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>', desc: "+3 Защиты." } });
  // кто последним ударил цель в этом раунде («Кровь основателя», «Корона основателя»)
  const prevDoAtk = B.doAttack;
  B.doAttack = async function (att, tgt, atk, o) { const r = await prevDoAtk(att, tgt, atk, o); if (r && r.hit && tgt && B.S) { tgt.lastHitR = B.S.round; tgt.lastHitBy = att.id; } return r; };
  const hitByAlly = (u, t) => t && B.S && t.lastHitR === B.S.round && t.lastHitBy && t.lastHitBy !== u.id && alliesOf(u).some(a => a.id === t.lastHitBy);
  B.initAura = u => ([u, ...alliesOf(u)].some(a => alive(a) && (a.pass || []).includes("hob-sergeant")) ? 2 : 0);          // «Муштра» (battle-rules.js, инициатива)
  B.protAura = t => ([t, ...alliesOf(t)].some(a => alive(a) && !a.down && (a.pass || []).includes("city-captain") && dist(a, t) <= 1 && a.hero && a.hero.equip && a.hero.equip.off && /shield/.test(a.hero.equip.off.id || "")) ? 1 : 0);          // «Щит и строй»
  const lineCells = (u, c, n) => { const dx = Math.sign(c[0] - u.x), dy = Math.sign(c[1] - u.y), out = []; for (let i = 1; i <= n; i++) { const x = u.x + dx * i, y = u.y + dy * i; if (B.inB(x, y)) out.push([x, y]); } return out; };
  const inCells = (o, cells) => footprint(o).some(([x, y]) => cells.some(([cx, cy]) => cx === x && cy === y));
  /* Гоблин-торговец (9) */
  P["goblin-merchant"] = {};
  A["goblin-merchant"] = { time: "bonus", tgt(u) { return specUnit(u, "Монетой в глаз: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "dex"), "Монетой в глаз", [], u); if (!sv.ok && alive(t)) { addStatus(t, "dazzled", { k: 1, when: "end" }); fx(t, "монета в глаз", "bad"); } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 4); return ts.length ? { unit: ts[0], score: 7 } : null; } };
  /* Фонарщик (9) */
  P["goblin-lamplighter"] = {};
  A["goblin-lamplighter"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Масло на мостовую: в какую сторону?", cells: cellsAround(u, 1).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = lineCells(u, c, 3); for (const [x, y] of cells) fireAt(x, y, 2); log(`${u.name} разливает горящее масло.`, "skill");
      for (const o of live().filter(o => alive(o) && o.side !== u.side && inCells(o, cells))) await B.applyDamage(u, o, [{ v: roll(1, 6).total, dt: "fire", label: "Горящее масло" }], { src: u }); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const t = foesIn(u, 3)[0]; return t ? { cell: [u.x + Math.sign(t.x - u.x), u.y + Math.sign(t.y - u.y)], score: 8 } : null; } };
  /* Сторожевая гиена (9) */
  P["city-hyena"] = { attackMods(u, ctx) { if (ctx.tgt && (has(ctx.tgt, "prone") || has(ctx.tgt, "restrained")) && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "pierce", label: "Добить упавшего" }); } };
  P["body:city-hyena"] = { async attackDone(u, { tgt, res }) { if (res && res.hit && tgt && alive(tgt) && !tgt.down && !has(tgt, "prone") && Math.random() < .4) { B.knock(tgt, u); fx(tgt, "сбит с ног", "bad"); } } };
  A["city-hyena"] = { time: "action", tgt(u) { return specUnit(u, "Хватка: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); const r = await B.doAttack(u, t, a, {}); if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "str", dcOf(u, "dex"), "Хватка", ["grapple"], u); if (!sv.ok && alive(t)) { addStatus(t, "grappled", { k: 1, when: "end", data: { by: u.id } }); fx(t, "схвачен", "bad"); } } return true; },
    ai(u) { return within(u, 1).length ? { unit: within(u, 1)[0], score: 8 } : null; } };
  /* Карманник (9): крадёт зелье, отдаёт при гибели */
  P["goblin-pickpocket"] = {};
  P["gc-nobonus"] = { turnStart(u) { if (tmpOn(u, "gc-nobonus") && u.t) { u.t.bonus = 0; fx(u, "без доп. действия", "bad"); } } };
  P["body:goblin-pickpocket"] = { onHitDealt(u, { tgt }) { const c = tgt && tgt.hero; if (!c || u.stole || typeof countGear !== "function") return; for (const id of ["potion-good", "potion", "torch"]) if (countGear(c, id) > 0 && takeGear(c, id, 1)) { u.stole = id; log(`${u.name} вытаскивает у ${tgt.name}: ${id === "torch" ? "факел" : "зелье"}!`, "bad"); fx(tgt, "обокрали", "bad"); break; } },
    onDeath(u) { if (u.stole && typeof giveParty === "function") { const id = u.stole; u.stole = null; B.queue(async () => { log(`Украденное возвращено: ${giveParty({ t: "g", id, qty: 1 })}.`); }); } } };
  A["goblin-pickpocket"] = { time: "action", tgt(u) { return specUnit(u, "Обчистить: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "dex"), "Обчистить", [], u); if (!sv.ok && alive(t)) { B.tmpPass(t, "gc-nobonus", 1); fx(t, "обчистили", "bad"); } else fx(t, "заметил", ""); return true; },
    ai(u) { return within(u, 1).length ? { unit: within(u, 1)[0], score: 6 } : null; } };
  /* Гоблин-поджигатель (9) */
  P["goblin-arsonist"] = { resist(u, { dt }) { return dt === "fire"; } };
  A["goblin-arsonist"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Бутылка с маслом: куда?", cells: B.cellsWithin(u, 4), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); fireAt(c[0], c[1], 2); log(`${u.name} швыряет горящую бутылку.`, "skill"); for (const o of live().filter(o => alive(o) && inCells(o, [c]))) await saveDmg(u, o, "dex", dcOf(u, "dex"), [1, 8], "fire", "Бутылка с маслом"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const t = foesIn(u, 4)[0]; return t ? { cell: [t.x, t.y], score: 9 } : null; } };
  /* Безумный гоблин (9) */
  P["mad-goblin"] = { immune(u, { id }) { return id === "frightened"; } };
  A["mad-goblin"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 2).length ? true : "никого в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); log(`${u.name} безумно хохочет.`, "skill"); for (const t of foesIn(u, 2)) { const sv = await save(t, "wis", dcOf(u, "cha"), "Безумный хохот", ["frightened"], u); if (!sv.ok && alive(t)) { addStatus(t, "frightened", { k: 1, when: "end", data: { by: u.id } }); fx(t, "испуган", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 2).length; return n >= 2 && !u.laughed ? (u.laughed = true, { score: 9 }) : null; } };
  /* Городской стражник (8) */
  P["city-guard"] = { attackMods(u, ctx) { if (u.t && !(u.t.moved > 0)) ctx.mods.push({ l: "На посту", v: 2 }); } };
  A["city-guard"] = { time: "action", tgt(u) { const a = atkFor(u, "melee"), r = (a && a.reach) || 1; const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= Math.max(r, u.side === "hero" ? r : 2)); return specUnit(u, "Подсечка: кого?", ts, B.cellsWithin(u, 2), "attack"); },
    can(u) { return enemiesOf(u).some(t => alive(t) && !t.down && dist(u, t) <= 2) ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); const r = await B.doAttack(u, t, { ...a, reach: Math.max(a.reach || 1, u.side === "hero" ? (a.reach || 1) : 2) }, {}); if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "str", dcOf(u, "str"), "Подсечка алебардой", ["prone"], u); if (!sv.ok && alive(t)) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } } return true; },
    ai(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= 2 && !has(t, "prone")); return ts.length ? { unit: ts[0], score: 10 } : null; } };
  /* Крышный лучник (8) */
  P["roof-archer"] = { attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind === "ranged" && ctx.tgt && dist(u, ctx.tgt) > 1) ctx.mods.push({ l: "С высоты", v: 1 }); } };
  P["body:roof-archer"] = { attackMods(u, ctx) { if (B.S.round === 1 && ctx.atk && ctx.atk.kind === "ranged" && ctx.adv) ctx.adv.push("с крыши"); } };
  A["roof-archer"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Град стрел: центр 3×3", cells: B.cellsWithin(u, 8), kind: "attack" }; }, can(u) { return u.side !== "hero" || B.attacksOf(u).some(a => a.kind === "ranged" && a.w && a.w.group === "ranged") ? true : "нужен лук"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = vialArea(c); log(`${u.name}: град стрел!`, "skill"); for (const o of live().filter(o => alive(o) && o.side !== u.side && inArea(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "dex"), [1, 8], "pierce", "Град стрел"); return true; },
    ai(u) { return vialAI(u, 8); } };
  /* Механический пёс (8) */
  P["clockwork-hound"] = { dmgFlat(u, { v }) { return v > 0 ? -1 : 0; } };
  P["body:clockwork-hound"] = { onDeath(u) { B.queue(async () => { log(`${u.name} разлетается шестернями!`, "bad"); for (const o of live().filter(o => o !== u && dist(u, o) <= 1)) if (alive(o)) await saveDmg(u, o, "dex", dcOf(u, "con"), [1, 6], "pierce", "Шестерни"); }); } };
  A["clockwork-hound"] = { time: "bonus", tgt(u) { return { type: "cell", prompt: "Рывок на пружинах: куда?", cells: B.cellsWithin(u, 4).filter(([x, y]) => (x === u.x || y === u.y || Math.abs(x - u.x) === Math.abs(y - u.y)) && B.canStand(u, x, y)), kind: "move" }; }, can() { return true; },
    async run(u, pk, ctl) { let c = pk.cell; if (!c) { const t = enemiesOf(u).filter(e => alive(e) && !e.down).sort((a, b) => dist(u, a) - dist(u, b))[0]; if (!t) return false; c = B.freeCellsNear(t, 1, u)[0]; } if (!c) return false; ctl.commit(); await B.teleport(u, c[0], c[1]); fx(u, "рывок", "good"); return true; },
    ai(u) { return !within(u, 1).length && enemiesOf(u).some(e => alive(e) && !e.down && dist(u, e) <= 5) ? { score: 7 } : null; } };
  /* Гоблин-глашатай (8) */
  P["goblin-herald"] = { saveAura(a, { u, ctx }) { if (a !== u && dist(a, u) <= 3 && ctx && ctx.tags && ctx.tags.some(t => t === "frightened" || t === "charm")) ctx.mods.push({ l: "Голос площади", v: 1 }); } };
  P["gc-horn"] = { attackMods(u, ctx) { if (tmpOn(u, "gc-horn")) ctx.mods.push({ l: "Сигнал рога", v: 1 }); } };
  A["goblin-herald"] = { time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Сигнал рога"); log(`${u.name} трубит в рог!`, "skill"); for (const o of [u, ...alliesOf(u)].filter(o => alive(o) && dist(u, o) <= 3)) B.tmpPass(o, "gc-horn", 2); if (B.S.ev) B.S.ev.gcHorn = true; return true; },
    ai(u) { return !u.horned ? (u.horned = true, { score: 10 }) : null; } };
  /* Шаман-жрец храма (8) */
  P["temple-shaman"] = {};
  P["gc-curse"] = { saveMods(u, ctx) { if (tmpOn(u, "gc-curse")) ctx.mods.push({ l: "Проклятие слабости", v: -2 }); } };
  P["body:temple-shaman"] = { turnStart(u) { if (B.S.round % 2) return; const al = alliesOf(u).filter(a => alive(a) && !a.down && dist(u, a) <= 4 && a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (al) { const v = roll(1, 8).total + 2; B.heal(al, v, u); fx(al, `+${v}`, "good"); log(`${u.name} лечит ${al.name} (+${v}).`, "skill"); } } };
  A["temple-shaman"] = { time: "action", tgt(u) { return specUnit(u, "Проклятие слабости: на кого?", foesIn(u, 5), B.cellsWithin(u, 5), "attack"); }, can(u) { return foesIn(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "wis", dcOf(u, "wis"), "Проклятие слабости", ["curse"], u); if (!sv.ok && alive(t)) { B.tmpPass(t, "gc-curse", 2); fx(t, "проклят", "bad"); } else fx(t, "устоял", ""); return true; },
    ai(u) { const ts = foesIn(u, 5).filter(t => !tmpOn(t, "gc-curse")); return ts.length ? { unit: ts[0], score: 8 } : null; } };
  /* Головорез (8) */
  P["slum-thug"] = { attackMods(u, ctx) { if (ctx.melee && ctx.extra && ctx.tgt && (B.S.round === 1 || (B.visibleTo && !B.visibleTo(ctx.tgt, u)))) ctx.extra.push({ n: 1, s: 8, b: 0, dt: "bludgeon", label: "Исподтишка" }); } };
  A["slum-thug"] = { time: "action", tgt(u) { return specUnit(u, "Оглушить: кого?", within(u, 1), cellsAround(u, 1), "attack"); }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); const r = await B.doAttack(u, t, a, {}); if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "con", dcOf(u, "str"), "Оглушить", ["stun"], u); if (!sv.ok && alive(t)) { addStatus(t, "stunned", { k: 1, when: "end" }); fx(t, "оглушён", "bad"); } } return true; },
    ai(u) { return within(u, 1).length ? { unit: within(u, 1)[0], score: 10 } : null; } };
  /* Хобгоблин-сержант (7) */
  P["hob-sergeant"] = { attackMods(u, ctx) { if (B.S.round === 1) ctx.mods.push({ l: "Муштра", v: 1 }); }, attackAura(a, { att, ctx }) { if (B.S.round === 1 && att !== a && ctx) ctx.mods.push({ l: "Муштра", v: 1 }); } };
  A["hob-sergeant"] = { time: "bonus", tgt(u) { const al = alliesOf(u).filter(a => alive(a) && !a.down && dist(u, a) <= 3 && enemiesOf(a).some(e => alive(e) && !e.down && dist(a, e) <= 1)); return { type: "unit", prompt: "В атаку! Кто бьёт?", units: al.map(a => a.id), cells: [], kind: "buff" }; },
    can(u) { return alliesOf(u).some(a => alive(a) && !a.down && dist(u, a) <= 3 && enemiesOf(a).some(e => alive(e) && !e.down && dist(a, e) <= 1)) ? true : "нет союзника рядом с врагом"; },
    async run(u, pk, ctl) { const a = pk.unit || alliesOf(u).find(x => alive(x) && !x.down && dist(u, x) <= 3 && enemiesOf(x).some(e => alive(e) && !e.down && dist(x, e) <= 1)); if (!a) return false; const atk = atkFor(a, "melee"), t = enemiesOf(a).find(e => alive(e) && !e.down && dist(a, e) <= 1); if (!atk || !t) return false; ctl.commit(); log(`${u.name}: «В атаку!» — ${a.name} бьёт.`, "skill"); await B.doAttack(a, t, atk, {}); return true; },
    ai(u) { return this.can(u) === true ? { score: 9 } : null; } };
  /* Тролегоблин-носильщик (7) */
  P["trollgob-porter"] = { dmgFlat(u, { dt, v }) { if (!(v > 0)) return 0; return dt === "fire" ? roll(1, 6).total : -2; } };
  P["body:trollgob-porter"] = { dmgFlat(u, { dt }) { if (dt === "fire" && B.S) u.burnR = B.S.round; return 0; }, turnStart(u) { if (!alive(u) || u.hp >= u.maxHp || (u.burnR != null && B.S.round - u.burnR <= 1)) return; B.heal(u, 3, u); fx(u, "+3", "good"); } };
  A["trollgob-porter"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return within(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"); if (!a) return false; ctl.commit(); log(`${u.name}: размах засовом!`, "skill"); for (const t of within(u, 1).slice()) if (alive(t) && !t.down) await B.doAttack(u, t, a, {}); return true; },
    ai(u) { return within(u, 1).length >= 2 ? { score: 12 } : null; } };
  /* Безумный берсерк (7) */
  P["mad-berserker"] = { attackMods(u, ctx) { if (ctx.melee) { const q = Math.min(3, Math.floor((u.maxHp - u.hp) / (u.maxHp / 4))); if (q > 0) ctx.dmgPlus = (ctx.dmgPlus || 0) + q; } } };
  A["mad-berserker"] = { time: "action", tgt(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) <= 4); return specUnit(u, "Кровавый рывок: на кого?", ts, B.cellsWithin(u, 4), "attack"); }, can(u) { return enemiesOf(u).some(t => alive(t) && !t.down && dist(u, t) <= 4) ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const a = atkFor(u, "melee"), t = pk.unit; if (!a || !t) return false; ctl.commit(); if (dist(u, t) > 1) await B.pullAdjacent(u, t); if (dist(u, t) > 1) return true; await B.doAttack(u, t, a, { extra: [{ n: 1, s: 8, b: 0, dt: "slash", label: "Кровавый рывок" }] }); await B.applyDamage(u, u, [{ v: roll(1, 4).total, dt: "slash", label: "Кровавый рывок" }], {}); return true; },
    ai(u) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && dist(u, t) >= 2 && dist(u, t) <= 4); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 11 } : null; } };
  /* Капитан городской стражи (6, страж) */
  P["city-captain"] = {};
  P["body:city-captain"] = { turnStart(u) { if (B.S.round === 2 && !u.called) { u.called = true; const got = B.spawnFoes(["city-guard"], u);  log(`${u.name} зовёт стражника!`, "bad"); }
    if (!u.stand && u.hp < u.maxHp / 2) { u.stand = true; addStatus(u, "gcstand", { k: Infinity, data: { prot: 2 } }); fx(u, "последний рубеж", "bad"); log(`${u.name} уходит в глухую оборону: +2 Защиты.`, "bad"); } } };
  A["city-captain"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return u.side === "hero" ? true : false; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "gcstand", { k: 1, when: "start", data: { prot: 3 } }); addStatus(u, "threatup", { k: 1, when: "start" }); fx(u, "последний рубеж", "good"); log(`${u.name}: последний рубеж!`, "skill"); return true; },
    ai(u) { return u.side === "hero" && within(u, 1).length >= 2 ? { score: 8 } : null; } };
  /* Главный инженер (6, страж): шагоход = временные ОЗ */
  P["chief-engineer"] = {};
  P["body:chief-engineer"] = { turnStart(u) { if (!u.walker) { u.walker = true; u.temp = Math.max(u.temp || 0, 20); fx(u, "шагоход 20", "bad"); log(`${u.name} сидит в шагоходе: 20 временных ОЗ.`, "bad"); }
    if (B.S.round === 3 && !u.called) { u.called = true; const got = B.spawnFoes(["clockwork-hound"], u);  log(`${u.name} выпускает механического пса!`, "bad"); } } };
  A["chief-engineer"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Залп шагохода: центр 3×3", cells: B.cellsWithin(u, 6), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = vialArea(c), g = ui(); if (g) g.banner("Залп шагохода"); for (const o of live().filter(o => alive(o) && o.side !== u.side && inArea(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "int"), [2, 6], "fire", "Залп шагохода"); return true; },
    ai(u) { return vialAI(u, 6); } };
  /* Безумный пиромант (6, страж, необязательный) */
  P["mad-pyromancer"] = { attackMods(u, ctx) { if (ctx.atk && ctx.atk.dt === "fire" && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "fire", label: "Чистое пламя" }); }, dmgFlat(u, { dt, v }) { return dt === "fire" && v > 0 ? -v : 0; }, immune(u, { id }) { return id === "burning"; } };
  P["body:mad-pyromancer"] = {
    turnStart(u) { const heroes = enemiesOf(u).filter(e => alive(e) && !e.down); for (let i = 0; i < 1 && heroes.length; i++) { const h = heroes[rnd(heroes.length)], c = cellsAround(h, 1)[Math.floor(Math.random() * 8)]; if (c) fireAt(c[0], c[1], 2); }
      if (!u.selfLit && u.hp < u.maxHp / 2) { u.selfLit = true; fx(u, "поджигает себя", "bad"); log(`${u.name} поджигает сам себя и хохочет!`, "bad"); } const g = ui(); if (g) g.refresh(); },
    async turnEndAsync(u) { if (!u.selfLit) return; for (const o of enemiesOf(u).filter(o => alive(o) && dist(u, o) <= 1)) await B.applyDamage(u, o, [{ v: roll(1, 4).total, dt: "fire", label: "Аура огня" }], { src: u }); },
  };
  A["mad-pyromancer"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Огненный вал: в какую сторону?", cells: cellsAround(u, 1).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = lineCells(u, c, 4), g = ui(); if (g) g.banner("Огненный вал"); for (const [x, y] of cells) fireAt(x, y, 2);
      for (const o of live().filter(o => alive(o) && o.side !== u.side && inCells(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "int"), [2, 6], "fire", "Огненный вал"); if (g) g.refresh(); return true; },
    ai(u) { const t = foesIn(u, 4).sort((a, b) => dist(u, a) - dist(u, b))[0]; return t ? { cell: [u.x + Math.sign(t.x - u.x), u.y + Math.sign(t.y - u.y)], score: 11 } : null; } };
  /* Вождь Гракх Основатель (6, финальный страж) */
  P["gob-founder"] = { attackMods(u, ctx) { if (ctx.tgt && ctx.extra && hitByAlly(u, ctx.tgt)) ctx.extra.push({ n: 1, s: 8, b: 0, dt: ctx.atk && ctx.atk.dt || "slash", label: "Кровь основателя" }); } };
  P["gc-clich"] = { attackMods(u, ctx) { if (tmpOn(u, "gc-clich")) { ctx.mods.push({ l: "Клич Гракха", v: 1 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } } };
  P["body:gob-founder"] = { attackAura(a, { att, ctx }) { if (att !== a && ctx && alive(a)) ctx.dmgPlus = (ctx.dmgPlus || 0) + 1; },
    turnStart(u) { if (!u.guard && u.hp < u.maxHp / 2) { u.guard = true; const got = B.spawnFoes(["hobgoblin-shield"], u);  log(`${u.name} зовёт личную гвардию!`, "bad"); } },
    onDeath(u) { if (B.say) B.say("gob-founder", "город… будет… помнить…"); } };
  A["gob-founder"] = { time: "bonus", tgt() { return { type: "none" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Клич Гракха"); log(`${u.name}: клич Гракха!`, "skill"); for (const o of alliesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 3)) { B.tmpPass(o, "gc-clich", 2); fx(o, "клич", "good"); } return true; },
    ai(u) { return !u.cried && alliesOf(u).some(o => alive(o) && dist(u, o) <= 3) ? (u.cried = true, { score: 10 }) : null; } };
  /* ===== Кладбище прошлого, часть 2 (13.11): склеп, церковь, дух смерти, Азик. Числа — черновик ===== */
  Object.assign(D.essCd, { "candle-acolyte": 3, "penitent-dead": 2, "dead-templar": 4, "buried-priest": 4, "lesser-death": 3, "night-abbot": 4, "azik-lich": 3 });
  Object.assign(D.monTune, {
    "candle-acolyte": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, "penitent-dead": { role: "brute", focus: ["nearest"], noFlee: true }, "dead-templar": { role: "brute", focus: ["nearest"], noFlee: true },
    "buried-priest": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "lesser-death": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, "night-abbot": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "azik-lich": { role: "ranged", keep: 2, focus: ["weak", "nearest"], noFlee: true },
  });
  Object.assign(DLG_START, { "azik-start": "Ох, зря вы сюда полезли…", "alch-start": "Эффективность… вот что ценит империя. Вы — неэффективны." });
  const gyUndead = t => !!(t && t.mon && typeof monCat === "function" && ["undead", "spirit"].includes(monCat(t.mon)));
  const gyDarkFight = () => !!(B.S && B.S.dark && !B.S.torch);
  /* Свечной служка (9) */
  P["candle-acolyte"] = { attackMods(u, ctx) { if (gyDarkFight()) { ctx.mods.push({ l: "Огонёк во тьме", v: 1 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 1; } } };
  P["body:candle-acolyte"] = { onDeath(u) { if (B.inB(u.x, u.y)) { fireAt(u.x, u.y, 2); log(`${u.name} роняет свечу — пол загорается.`, "bad"); } } };
  A["candle-acolyte"] = { time: "bonus", tgt(u) { return specUnit(u, "Горячий воск: в кого?", foesIn(u, 2), B.cellsWithin(u, 2), "attack"); }, can(u) { return foesIn(u, 2).length ? true : "нет цели в 2 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} плещет горячим воском в ${t.name}.`, "skill"); await B.applyDamage(u, t, [{ v: roll(1, 4).total, dt: "fire", label: "Горячий воск" }], { src: u }); if (alive(t) && !t.down) { const sv = await save(t, "dex", dcOf(u, "dex"), "Горячий воск", [], u); if (!sv.ok) { addStatus(t, "fumbled", { k: 2, when: "end" }); fx(t, "воск в глаза", "bad"); } } return true; },
    ai(u) { const ts = foesIn(u, 2).filter(t => !has(t, "fumbled")); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  /* Кающийся мертвец (8) */
  P["penitent-dead"] = { attackMods(u, ctx) { if (u.hp < u.maxHp / 2 && ctx.atk && ctx.atk.kind !== "ranged") ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; if (u.scourge === B.S.round && ctx.extra) { ctx.extra.push({ n: 1, s: 8, b: 0, dt: ctx.atk && ctx.atk.dt || "slash", label: "Бичевание" }); u.scourge = -1; } } };
  A["penitent-dead"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return u.hp > 3 ? true : "слишком мало ОЗ"; },
    async run(u, pk, ctl) { ctl.commit(); await B.applyDamage(null, u, [{ v: 3, dt: "slash", label: "Бичевание" }], { noAbilParts: true, self: true }); if (alive(u) && !u.down) { u.scourge = B.S.round; fx(u, "бичевание", "skill"); } return true; },
    ai(u) { return u.hp > 8 && foesIn(u, 1).length && u.scourge !== B.S.round ? { score: 7 } : null; } };
  /* Мёртвый храмовник (7) */
  P["dead-templar"] = { attackMods(u, ctx) { if (ctx.tgt && ctx.extra && ctx.atk && u.hero && gyUndead(ctx.tgt)) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "radiant", label: "Освящённая сталь" }); } };
  A["dead-templar"] = { time: "bonus", tgt(u) { return specUnit(u, "Вызов на поединок: кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); log(`${u.name} вызывает ${t.name} на поединок!`, "skill"); const sv = await save(t, "wis", dcOf(u, "str"), "Вызов на поединок", ["charm"], u); if (!sv.ok && alive(t)) { addStatus(t, "taunted", { k: 2, when: "end", data: { by: u.id } }); fx(t, "вызов", "bad"); } else fx(t, "устоял", ""); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => !has(t, "taunted")).sort((a, b) => b.maxHp - a.maxHp); return ts.length ? { unit: ts[0], score: 8 } : null; } };
  /* Погребённый священник (6, склеп) */
  const gyKnell = async (u, r, dice, dt, label, fear) => { const g = ui(); if (g) g.banner(label); log(`${u.name}: ${label}!`, "skill");
    for (const o of enemiesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= r)) { const sv = await saveDmg(u, o, "wis", dcOf(u, "wis"), dice, dt, label, ["fear"]); if (fear && !sv.ok && alive(o) && !o.down) { addStatus(o, "frightened", { k: 1, when: "end", data: { by: u.id } }); fx(o, "испуг", "bad"); } } };
  P["buried-priest"] = {};
  P["body:buried-priest"] = { async turnStartAsync(u) { if (!alive(u) || u.down) return; const near = enemiesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 1); if (!near.length) return; log(`Кадило ${u.name} чадит могильным дымом.`, "bad"); for (const o of near) await B.applyDamage(u, o, [{ v: roll(1, 6).total, dt: "necrotic", label: "Кадило" }], { src: u, noAbilParts: true }); } };
  A["buried-priest"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return enemiesOf(u).some(o => alive(o) && !o.down && dist(u, o) <= 3) ? true : "нет врагов в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); await gyKnell(u, 3, [2, 6, 2], u.hero ? "radiant" : "necrotic", "Заупокойная", true); for (const o of [u, ...alliesOf(u)].filter(o => alive(o) && !o.down && dist(u, o) <= 3 && o.hp < o.maxHp)) { B.heal(o, roll(1, 6).total, u); fx(o, "заупокойная", "good"); } return true; },
    ai(u) { const n = enemiesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 3).length; return n >= 2 ? { score: 9 + n * 2 } : null; } };
  /* Младший дух смерти (6, свет на кладбище) */
  P["lesser-death"] = { attackMods(u, ctx) { const t = ctx.tgt; if (t && !t.isObj && ctx.extra && t.hp < t.maxHp / 2) { ctx.extra.push({ n: 1, s: 8, b: 0, dt: "necrotic", label: "Последний вздох" }); ctx.critMin = Math.min(ctx.critMin || 20, 19); }
    if (u.beyond === B.S.round && ctx.adv) { const sneak = has(u, "hidden") || ctx.adv.some(a => /из укрытия|потеряла вас/.test(a)); ctx.adv.push("Шаг за грань"); if (ctx.extra) ctx.extra.push({ n: 1, s: 8, b: sneak ? 2 : 0, dt: "necrotic", label: sneak ? "Шаг за грань из скрытности" : "Шаг за грань" }); u.beyond = -1; } } };
  P["body:lesser-death"] = { resist(u, { dt }) { return ["pierce", "slash", "bludgeon"].includes(dt); },
    async turnStartAsync(u) { if (!alive(u) || u.down || enemiesOf(u).some(o => alive(o) && !o.down && dist(u, o) <= 1)) return; const t = enemiesOf(u).filter(o => alive(o) && !o.down).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (!t) return; const c = B.freeCellsNear(t, 1, u)[0]; if (c) { log(`${u.name} скользит сквозь тьму к ${t.name}.`, "bad"); await B.teleport(u, c[0], c[1]); } } };
  A["lesser-death"] = { time: "bonus", tgt(u) { return specUnit(u, "Шаг за грань: к кому?", foesIn(u, 4).filter(t => B.freeCellsNear(t, 1, u).length), B.cellsWithin(u, 4), "attack"); }, can(u) { return u.side === "hero" && foesIn(u, 4).some(t => B.freeCellsNear(t, 1, u).length) ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; const c = dist(u, t) <= 1 ? [u.x, u.y] : B.freeCellsNear(t, 1, u)[0]; if (!c) return false; ctl.commit(); if (c[0] !== u.x || c[1] !== u.y) await B.teleport(u, c[0], c[1]); u.beyond = B.S.round; fx(u, "шаг за грань", "skill"); return true; },
    ai(u) { if (u.t && !u.t.action) return null; const ts = foesIn(u, 4).filter(t => B.freeCellsNear(t, 1, u).length).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp); return ts.length ? { unit: ts[0], score: 7 } : null; } };
  /* Настоятель Вечной ночи (6, страж разлома) */
  P["night-abbot"] = { turnStart(u) { if (!alive(u) || u.down || !B.S || B.S.phase !== "fight") return; const t = [u, ...alliesOf(u)].filter(o => alive(o) && !o.down && dist(u, o) <= 3 && o.hp < o.maxHp && !has(o, "noheal")).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (t) { B.heal(t, roll(1, 4).total + 1, u); fx(t, "служба", "good"); } } };
  P["body:night-abbot"] = { turnStart(u) { if (!u.flock && u.hp < u.maxHp / 2) { u.flock = true; B.spawnFoes(["candle-acolyte", "candle-acolyte"], u); log(`${u.name} поднимает свою паству!`, "bad"); const g = ui(); if (g) g.banner("Паства"); } } };
  A["night-abbot"] = { time: "action", tgt(u) { return specUnit(u, "Анафема: на кого?", foesIn(u, 5), B.cellsWithin(u, 5), "attack"); }, can(u) { return foesIn(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Анафема"); const sv = await saveDmg(u, t, "wis", dcOf(u, "wis"), [3, 8], "necrotic", "Анафема", ["curse"]); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "noheal", { k: 2, when: "end" }); fx(t, "анафема", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 5).filter(t => !has(t, "noheal")).sort((a, b) => b.hp - a.hp); return ts.length ? { unit: ts[0], score: 12 } : null; } };
  /* Азик, низший владыка мёртвых (6, секретный босс; эссенции нет) */
  P["body:azik-lich"] = { turnStart(u) { if (!alive(u) || u.down) return; const S = B.S; if (S.round >= 2 && S.round % 3 === 2 && u.raised !== S.round) { u.raised = S.round; if (enemiesOf(u).length && alliesOf(u).filter(o => alive(o)).length < 4) { B.spawnFoes(["skeleton", "zombie"], u); log(`${u.name} поднимает мертвецов из земли!`, "bad"); const g = ui(); if (g) g.banner("Владыка мёртвых"); } } },
    onDeath(u) { if (B.say) B.say("azik-lich", "вечность… была… так близко…"); } };
  P["azik-lich"] = { async afterAttack(u, ctx) { const r = ctx.res; if (!r || !r.hit || !(r.dealt > 0) || !alive(u) || u.down || !ctx.tgt || ctx.tgt.isObj || ctx.tgt.side === u.side || u.hp >= u.maxHp) return; const n = Math.max(1, Math.floor(r.dealt / 4)); B.heal(u, n, u); fx(u, `+${n} ОЗ`, "good"); } };
  A["azik-lich"] = { time: "action", tgt(u) { return specUnit(u, "Хватка могилы: на кого?", foesIn(u, 5), B.cellsWithin(u, 5), "attack"); }, can(u) { return foesIn(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Хватка могилы"); const hp0 = t.hp;
      const sv = await saveDmg(u, t, "con", u.hero ? dcOf(u, "int") : 8 + (u.pb || 3) + amod(u.abil.int), [2, 8], "necrotic", "Хватка могилы", []);
      const got = Math.max(0, hp0 - Math.max(0, t.hp)); if (got > 0 && alive(u) && !u.down && u.hp < u.maxHp) { const n = Math.max(1, Math.floor(got / 2)); B.heal(u, n, u); fx(u, `+${n} ОЗ`, "good"); }
      if (!sv.ok && alive(t) && !t.down) { addStatus(t, "restrained", { k: 1, when: "end" }); fx(t, "хватка", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 5).filter(t => !has(t, "restrained")).sort((a, b) => dist(u, b) - dist(u, a)); return ts.length ? { unit: ts[0], score: 11 } : null; } };
  // «Отпевание» и «Последний вздох»: гибель врага рядом с носителем эссенции / добивание
  { const prevReg = B.regKill; B.regKill = function (u, by) {
      try { if (u && u.side === "mon" && B.S && B.S.phase === "fight") {
        for (const p of live().filter(h => h.side === "hero" && alive(h) && !h.down && (h.pass || []).includes("buried-priest") && dist(h, u) <= 3)) { for (const o of [p, ...alliesOf(p)].filter(o => alive(o) && !o.down && dist(p, o) <= 3)) B.heal(o, roll(1, 6).total, p); log(`Отпевание: ${p.name} и союзники рядом переводят дух.`, "good"); }
        const k = by && by.summon && by.owner ? B.byId(by.owner) : by; if (k && k.side === "hero" && alive(k) && (k.pass || []).includes("lesser-death") && k.maxMp) { B.setMp(k, k.mp + 2); fx(k, "+2 маны", "good"); }
      } } catch (e) { console.error("gy kill hook:", e); }
      return prevReg.apply(this, arguments); }; }
  /* ===== Кладбище прошлого: монстры мест (14.11, одобрено автором; числа — черновик) ===== */
  Object.assign(D.essCd, { "night-dweller": 4, "well-drowned": 3, "ghoul-digger": 3, "tomb-guardian": 4, "grave-mold": 3, "crypt-worm": 3, "keyholder": 3 });
  Object.assign(D.monTune, {
    "night-dweller": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 }, "well-drowned": { role: "brute", focus: ["nearest"], noFlee: true },
    "ghoul-digger": { role: "skirmish", focus: ["weak", "nearest"], noFlee: true }, "tomb-guardian": { role: "brute", focus: ["nearest"], noFlee: true }, "grave-mold": { role: "brute", focus: ["nearest"], noFlee: true },
    "crypt-worm": { role: "brute", focus: ["nearest"], noFlee: true }, "keyholder": { role: "brute", focus: ["nearest"], noFlee: true },
  });
  Object.assign(D.status, {
    drowning: { name: "Душат", ico: '<path d="M4 14c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2M4 19c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2"/>', desc: "Схвачен утопленницей: не двигаться; в начале её хода — вырваться Силой или получить урон." },
    shackled: { name: "Прикован", ico: '<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/>', desc: "Прикован цепью: не может двигаться." },
  });
  const ghosted = t => t && (has(t, "restrained") || has(t, "shackled") || has(t, "grappled") || has(t, "drowning") || has(t, "chained"));
  /* Ночной жилец (8). Монстр: «Притворство» — первая атака с преимуществом и +1к6. Герой: «Чужое лицо» — враги не выбирают его целью, пока он не атакует или не применит способность */
  P["body:night-dweller"] = { attackMods(u, ctx) { if (u.faceUsed || !ctx.tgt || ctx.tgt.isObj || ctx.tgt.side === u.side) return; u.faceUsed = true; ctx.adv.push("Притворство"); if (ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: ctx.atk && ctx.atk.dt || "slash", label: "Притворство" }); } };
  P["night-dweller"] = {};
  B.disguised = t => !!(t && t.side === "hero" && (t.pass || []).includes("night-dweller") && !t.unmasked && alive(t) && !t.down);
  { const prevAtk = B.doAttack; B.doAttack = async function (att, tgt, atk, o) { if (att && att.side === "hero" && tgt && tgt.side !== att.side && !tgt.isObj) att.unmasked = true; return prevAtk.apply(this, arguments); }; }
  { const prevUse = B.useActive; B.useActive = async function (u, id, pk, o) { const r = await prevUse.apply(this, arguments); if (r && u && u.side === "hero" && id !== "night-dweller") u.unmasked = true; return r; }; }
  A["night-dweller"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return u.side !== "hero" ? "только у героя" : u.unmasked ? true : "враги и так не видят в тебе противника"; },
    async run(u, pk, ctl) { ctl.commit(); u.unmasked = false; fx(u, "чужое лицо", "skill"); log(`${u.name} снова надевает чужое лицо — враги отводят взгляд.`, "skill"); return true; },
    ai(u) { return u.side === "hero" && u.unmasked && u.hp < u.maxHp / 2 ? { score: 6 } : null; } };
  /* Колодезная утопленница (7): утянуть и душить */
  const drownPull = async (u, t, heroVer) => {
    const sv = await save(t, "str", dcOf(u, "str"), "Утянуть", ["grapple"], u); if (sv.ok || !alive(t)) { fx(t, "вырвался", ""); return; }
    if (dist(u, t) > 1 && B.pullAdjacent) await B.pullAdjacent(u, t);
    if (heroVer) { await B.applyDamage(u, t, [{ v: roll(2, 6).total, dt: "bludgeon", label: "Утянуть" }], { src: u }); if (alive(t) && !t.down) addStatus(t, "restrained", { k: 1, when: "end" }); }
    else if (alive(t) && !t.down && dist(u, t) <= 1) { addStatus(t, "drowning", { k: Infinity, data: { by: u.id } }); fx(t, "душат", "bad"); log(`${u.name} утягивает ${t.name} и держит под водой!`, "bad"); } };
  P["well-drowned"] = { slowAura(e, { u }) { return alive(e) && !e.down && dist(e, u) <= 1 ? 1 : 0; } };
  P["body:well-drowned"] = { async turnStartAsync(u) { if (!alive(u) || u.down) return;
      for (const t of B.units().filter(o => { const d = has(o, "drowning"); return d && d.data.by === u.id; })) {
        if (!alive(t) || t.down || dist(u, t) > 1) { removeStatus(t, "drowning"); continue; }
        const sv = await save(t, "str", dcOf(u, "str"), "Вырваться", ["grapple"], u); if (sv.ok) { removeStatus(t, "drowning"); fx(t, "вырвался", "good"); log(`${t.name} вырывается из хватки утопленницы.`); continue; }
        await B.applyDamage(u, t, [{ v: roll(1, 8).total + 2, dt: "bludgeon", label: "Удушье" }], { src: u, noAbilParts: true }); } },
    onDeath(u) { for (const t of B.units()) { const d = has(t, "drowning"); if (d && d.data.by === u.id) removeStatus(t, "drowning"); } } };
  A["well-drowned"] = { time: "action", tgt(u) { return specUnit(u, "Утянуть: кого?", foesIn(u, 3), B.cellsWithin(u, 3), "attack"); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Утянуть"); await drownPull(u, t, u.side === "hero"); return true; },
    ai(u) { if (B.units().some(o => { const d = has(o, "drowning"); return d && d.data.by === u.id; })) return null; const ts = foesIn(u, 3).filter(t => !has(t, "drowning")).sort((a, b) => dist(u, b) - dist(u, a)); return ts.length ? { unit: ts[0], score: 12 } : null; } };
  /* Могильщик-упырь (8) */
  P["ghoul-digger"] = { attackMods(u, ctx) { const t = ctx.tgt; if (t && !t.isObj && t.side !== u.side && t.hp < t.maxHp / 2) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; if (u.digAdv && ctx.adv) { ctx.adv.push("Из-под земли"); u.digAdv = false; } if (u.venom === B.S.round) { ctx.venom = true; u.venom = -1; } },
    onHitDealt(u, ctx) { if (ctx.venom && ctx.res && ctx.res.hit && (ctx.tgt.alive || ctx.tgt.down) && !B.noBlood?.(ctx.tgt)) { addStatus(ctx.tgt, "poisoned", { k: 2, when: "end", src: u.id }); fx(ctx.tgt, "трупный яд", "bad"); } } };
  P["body:ghoul-digger"] = { async turnStartAsync(u) { const S = B.S; if (!alive(u) || u.down || S.round < 2 || S.round % 2 !== 0 || u.dugR === S.round) return; u.dugR = S.round;
      const t = enemiesOf(u).filter(e => alive(e) && !e.down && !e.isObj).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]; if (!t || dist(u, t) <= 1) return;
      const c = B.freeCellsNear(t, 1, u)[0]; if (!c) return; log(`${u.name} зарывается в землю и выныривает рядом с ${t.name}!`, "bad"); await B.teleport(u, c[0], c[1]); u.digAdv = true; } };
  A["ghoul-digger"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return u.side === "hero" ? true : "только у героя"; },
    async run(u, pk, ctl) { ctl.commit(); u.venom = B.S.round; fx(u, "трупный яд", "skill"); return true; },
    ai(u) { return u.side === "hero" && foesIn(u, 1).length && u.venom !== B.S.round ? { score: 6 } : null; } };
  /* Надгробный страж (7): «Каменный заслон» — поверх общего B.shareDamage */
  { const prevShare = B.shareDamage; B.shareDamage = async function (src, tgt, total, o) {
      if (total > 0 && o && o.ctx && !o.shared) for (const g of alliesOf(tgt)) { if (!(g.pass || []).includes("tomb-guardian") || !alive(g) || g.down || dist(g, tgt) > 1) continue;
        const k = Math.min(3, total); log(`${g.name}: каменный заслон — принимает ${k} урона за ${tgt.name}.`, "skill"); await B.applyDamage(src, g, [{ v: k, dt: "bludgeon", label: "Каменный заслон" }], { src, shared: true, pure: true }); total -= k; break; }
      return prevShare ? prevShare.call(this, src, tgt, total, o) : total; }; }
  P["tomb-guardian"] = {};
  A["tomb-guardian"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Поднять плиту: где?", cells: B.cellsWithin(u, 1).filter(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.S.cells[y][x]), kind: "move" }; },
    can(u) { return B.cellsWithin(u, 1).some(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.S.cells[y][x]) ? true : "нет свободной клетки рядом"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); B.S.cells[c[1]][c[0]] = "grave"; (B.S.tmpGrave ||= []).push({ x: c[0], y: c[1], until: B.S.round + 3 }); log(`${u.name} поднимает надгробную плиту.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { if (u.side !== "hero") return null; const foe = enemiesOf(u).filter(e => alive(e) && !e.down).sort((a, b) => dist(u, a) - dist(u, b))[0]; if (!foe || dist(u, foe) <= 1) return null; const c = B.cellsWithin(u, 1).filter(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.S.cells[y][x]).sort((p, q) => (Math.abs(p[0] - foe.x) + Math.abs(p[1] - foe.y)) - (Math.abs(q[0] - foe.x) + Math.abs(q[1] - foe.y)))[0]; return c ? { cell: c, score: 4 } : null; } };
  { const prevRound = B.onRound; B.onRound = function () { const S = B.S; if (S && S.tmpGrave) S.tmpGrave = S.tmpGrave.filter(g => { if (S.round < g.until) return true; if (S.cells[g.y] && S.cells[g.y][g.x] === "grave") S.cells[g.y][g.x] = ""; return false; }); return prevRound ? prevRound.apply(this, arguments) : undefined; }; }
  /* Гробовая плесень (9) */
  P["grave-mold"] = { onDamaged(u, { src, o }) { if (!src || src.side === u.side || !o || !o.melee || !alive(src) || src.down) return; B.queue(async () => { if (!alive(src) || src.down) return; const sv = await save(src, "con", dcOf(u, "con"), "Споры", ["poison"], u); if (!sv.ok && !B.noBlood?.(src)) { addStatus(src, "poisoned", { k: 1, when: "end", src: u.id }); fx(src, "споры", "bad"); } }); } };
  P["body:grave-mold"] = { vulnerable(u, { dt }) { return dt === "fire"; },
    async turnStartAsync(u) { if (!alive(u) || u.down) return; const near = enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 1); for (const t of near) { const sv = await save(t, "con", dcOf(u, "con"), "Споры", ["poison"], u); if (!sv.ok) { await B.applyDamage(u, t, [{ v: roll(1, 4).total, dt: "poison", label: "Споры" }], { src: u, noAbilParts: true }); if (alive(t) && !t.down) addStatus(t, "poisoned", { k: 1, when: "end", src: u.id }); } } } };
  A["grave-mold"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return u.side === "hero" && enemiesOf(u).some(o => alive(o) && !o.down && dist(u, o) <= 1) ? true : "нет врагов рядом"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Облако спор"); for (const o of enemiesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 1)) { const sv = await save(o, "con", dcOf(u, "con"), "Облако спор", ["poison"], u); if (!sv.ok && !B.noBlood?.(o)) { addStatus(o, "poisoned", { k: 2, when: "end", src: u.id }); fx(o, "споры", "bad"); } } return true; },
    ai(u) { return u.side === "hero" && enemiesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 1 && !has(o, "poisoned")).length >= 1 ? { score: 6 } : null; } };
  /* Склепный червь (8) */
  P["crypt-worm"] = { attackMods(u, ctx) { if (u.feast) ctx.dmgPlus = (ctx.dmgPlus || 0) + u.feast; if (u.swallow === B.S.round && ctx.extra) { ctx.extra.push({ n: 1, s: 6, b: 0, dt: "pierce", label: "Заглотить" }); ctx.swallow = true; u.swallow = -1; } },
    onHitDealt(u, ctx) { if (ctx.swallow && ctx.res && ctx.res.hit && alive(ctx.tgt) && !ctx.tgt.down) { addStatus(ctx.tgt, "restrained", { k: 1, when: "end" }); fx(ctx.tgt, "заглочен", "bad"); } },
    async afterAttack(u, ctx) { if (u.side === "hero" && ctx.res && ctx.res.killed && ctx.tgt && !ctx.tgt.isObj && (u.feast || 0) < 3) { u.feast = (u.feast || 0) + 1; fx(u, `ненасытный +${u.feast}`, "good"); } } };
  A["crypt-worm"] = { time: "action", tgt(u) { return specUnit(u, "Заглотить: кого?", foesIn(u, 1), B.cellsWithin(u, 1), "attack"); }, can(u) { return u.side === "hero" && foesIn(u, 1).length ? true : "нет врага рядом"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; const atk = B.attacksOf(u).filter(a => a.kind !== "ranged")[0]; if (!atk) return false; ctl.commit(); u.swallow = B.S.round; await B.doAttack(u, t, atk, {}); u.swallow = -1; return true; },
    ai(u) { const ts = foesIn(u, 1); return u.side === "hero" && ts.length ? { unit: ts[0], score: 7 } : null; } };
  /* Ключник (7) */
  P["keyholder"] = { attackMods(u, ctx) { if (ctx.tgt && ctx.extra && ghosted(ctx.tgt)) ctx.extra.push({ n: 1, s: 6, b: 0, dt: ctx.atk && ctx.atk.dt || "bludgeon", label: "Хватка цепи" }); } };
  A["keyholder"] = { time: "action", tgt(u) { return specUnit(u, "Цепь ключника: кого?", foesIn(u, 3), B.cellsWithin(u, 3), "attack"); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Цепь ключника"); const sv = await save(t, "dex", dcOf(u, "dex"), "Цепь ключника", ["grapple"], u); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "shackled", { k: 1, when: "end" }); fx(t, "прикован", "bad"); log(`${u.name} приковывает ${t.name} цепью.`, "bad"); } else fx(t, "увернулся", ""); return true; },
    ai(u) { const ts = foesIn(u, 3).filter(t => !ghosted(t)).sort((a, b) => dist(u, b) - dist(u, a)); return ts.length ? { unit: ts[0], score: 10 } : null; } };
  // склепный червь-монстр: гибель любого существа рядом (2 клетки) — лечение 1к8 и рост (до +3 к урону)
  { const prevKill = B.kill; B.kill = function (u, by) { const was = u && u.alive; const r = prevKill.apply(this, arguments);
      try { if (was && u && !u.alive && B.S) for (const w of B.units().filter(o => o.side === "mon" && alive(o) && !o.down && o.id !== u.id && (o.pass || []).includes("body:crypt-worm") && dist(o, u) <= 2)) { B.heal(w, roll(1, 8).total, w); if ((w.feast || 0) < 3) w.feast = (w.feast || 0) + 1; log(`${w.name} пожирает павшего и растёт.`, "bad"); fx(w, "пожирает", "bad"); } } catch (e) { console.error("worm:", e); }
      return r; }; }
  /* ===== Чаща прошлого: подвал лаборатории (14.11, автор; числа — черновик) ===== */
  Object.assign(D.essCd, { "lab-janitor": 3, "half-mech": 3, "alpha01": 3 });
  Object.assign(D.monTune, { "lab-janitor": { role: "brute", focus: ["nearest"], noFlee: true }, "half-mech": { role: "brute", focus: ["nearest"], noFlee: true }, "alpha01": { role: "brute", focus: ["weak", "nearest"], noFlee: true } });
  const cellarLine = (u, c, n) => { const dx = Math.sign(c[0] - u.x), dy = Math.sign(c[1] - u.y), out = []; for (let i = 1; i <= n; i++) { const x = u.x + dx * i, y = u.y + dy * i; if (B.inB(x, y)) out.push([x, y]); } return out; };
  const cellarIn = (o, cells) => footprint(o).some(([x, y]) => cells.some(([cx, cy]) => cx === x && cy === y));
  /* Голем-уборщик (9) */
  P["lab-janitor"] = { turnStart(u) { for (const st of ["poisoned", "bleeding", "burning"]) if (has(u, st)) { removeStatus(u, st); fx(u, "санобработка", "good"); break; } } };
  A["lab-janitor"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Кислотная струя: в какую сторону?", cells: cellsAround(u, 1).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can(u) { return foesIn(u, 3).length ? true : "нет врагов в 3 клетках"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = cellarLine(u, c, 3); const g = ui(); if (g) g.banner("Кислотная струя"); for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && cellarIn(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "con"), [1, 8], "acid", "Кислотная струя"); return true; },
    ai(u) { const t = foesIn(u, 3).sort((a, b) => dist(u, a) - dist(u, b))[0]; if (!t || (t.x !== u.x && t.y !== u.y && Math.abs(t.x - u.x) !== Math.abs(t.y - u.y))) return null; return { cell: [u.x + Math.sign(t.x - u.x), u.y + Math.sign(t.y - u.y)], score: 8 }; } };
  /* Недоделанный экземпляр (8) */
  const piston = async (u, t) => { if (!alive(t) || t.down || t.isObj || u.pistonR === B.S.round) return; u.pistonR = B.S.round; const n = await B.push(t, u.x, u.y, 1); if (n) fx(t, "отброшен", "bad"); };
  P["half-mech"] = { async afterAttack(u, ctx) { const r = ctx.res; if (r && r.hit && ctx.melee !== false && ctx.atk && ctx.atk.kind !== "ranged" && ctx.tgt && ctx.tgt.side !== u.side) await piston(u, ctx.tgt); },
    attackMods(u, ctx) { if (u.overload === B.S.round) { ctx.mods.push({ l: "Перегрузка", v: 2 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } },
    async turnEndAsync(u) { if (u.overload === B.S.round && alive(u)) { u.overload = -1; await B.applyDamage(null, u, [{ v: roll(1, 6).total, dt: "lightning", label: "Перегрузка" }], { noAbilParts: true, self: true }); } } };
  P["body:half-mech"] = { async turnStartAsync(u) { if (!alive(u) || u.down || Math.random() >= 0.25) return; log(`${u.name} искрит — сбой!`, "bad"); fx(u, "сбой", "bad");
      await B.applyDamage(null, u, [{ v: roll(1, 6).total, dt: "lightning", label: "Сбой" }], { noAbilParts: true, self: true });
      for (const o of live().filter(o => alive(o) && !o.isObj && o.id !== u.id && dist(u, o) <= 1)) await B.applyDamage(u, o, [{ v: roll(1, 6).total, dt: "lightning", label: "Сбой" }], { src: u, noAbilParts: true }); } };
  A["half-mech"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return u.side === "hero" ? true : "только у героя"; },
    async run(u, pk, ctl) { ctl.commit(); u.overload = B.S.round; fx(u, "перегрузка", "skill"); return true; },
    ai(u) { return u.side === "hero" && foesIn(u, 1).length && u.hp > u.maxHp / 2 ? { score: 6 } : null; } };
  /* Прототип Альфа-01 (6, секретный босс) */
  Object.assign(D.status, { protocol: { name: "Боевой протокол", good: true, ico: '<path d="M4 12h4l2-5 4 10 2-5h4"/>', desc: "+2 к урону и +1 Защиты." } });
  P["alpha01"] = { attackMods(u, ctx) { if (u.hp < u.maxHp / 2) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; },
    turnStart(u) { if (u.side === "hero" && alive(u) && !u.down && u.hp < u.maxHp / 2) { B.heal(u, 2, u); fx(u, "+2 плоть", "good"); } },
    onDamaged(u) { if (alive(u) && u.hp < u.maxHp / 2 && !has(u, "protocol")) { addStatus(u, "protocol", { k: Infinity, data: { prot: 1 } }); fx(u, "боевой протокол", "skill"); log(`${u.name}: боевой протокол!`, u.side === "hero" ? "skill" : "bad"); } } };
  P["body:alpha01"] = { turnStart(u) { if (!alive(u) || u.down) return; if (u.noRegen === B.S.round || u.noRegen === B.S.round - 1) return; if (u.hp < u.maxHp) { B.heal(u, 4, u); fx(u, "+4 ремонт", "good"); } } };
  A["alpha01"] = { time: "action", tgt(u) { return specUnit(u, "Ракетный кулак: в кого?", foesIn(u, 4), B.cellsWithin(u, 4), "attack"); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Ракетный кулак");
      const atk = { ...(B.attacksOf(u).filter(a => a.kind !== "ranged")[0] || {}), id: "rocket", n: "Ракетный кулак", dmg: { n: 2, s: 8, b: amod(u.abil.str) }, dt: "bludgeon" };
      const r = await B.doAttack(u, t, atk, {}); if (r && r.hit && alive(t) && !t.down) await B.push(t, u.x, u.y, 2); return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => dist(u, t) >= 2).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 12 } : null; } };
  P["body:alpha01"].dmgFlat = (u, { dt }) => { if (dt === "lightning" && B.S) u.noRegen = B.S.round; return 0; };

  /* ===== Кристальный рудник прошлого (14.11, автор; числа — черновик) ===== */
  Object.assign(D.essCd, { "petrified-miner": 3, "crystal-rat": 2, "mine-pony": 3, "crystal-smith": 3, "rockfall": 3, "crystal-innkeeper": 3, "crystal-overseer": 3, "shard-hunter": 3, "foreman-gorn": 4, "singing-crystal": 4, "primal-crystal": 4, "crystal-greed": 3, "crystal-alchemist": 3 });
  Object.assign(D.monTune, { "petrified-miner": { role: "brute", focus: ["nearest"] }, "crystal-rat": { role: "skirmish", focus: ["weak"] }, "mine-pony": { role: "brute", focus: ["nearest"] }, "crystal-smith": { role: "brute", focus: ["nearest"] },
    "rockfall": { role: "brute", focus: ["nearest"] }, "crystal-innkeeper": { role: "support", focus: ["nearest"] }, "crystal-overseer": { role: "brute", focus: ["weak"] }, "shard-hunter": { role: "ranged", focus: ["weak"] },
    "foreman-gorn": { role: "brute", focus: ["nearest"], noFlee: true }, "singing-crystal": { role: "ranged", focus: ["weak"], noFlee: true }, "primal-crystal": { role: "brute", focus: ["nearest"], noFlee: true }, "crystal-greed": { role: "brute", focus: ["weak"], noFlee: true }, "crystal-alchemist": { role: "ranged", focus: ["weak"], noFlee: true } });
  Object.assign(D.status, {
    cracked: { name: "Расколота броня", ico: '<path d="M12 3l-2 6 4 3-3 9"/>', desc: "Защита снижена." },
    anvil: { name: "Раскалённое оружие", good: true, ico: '<path d="M4 14h16l-3 5H7z"/><path d="M12 4v6"/>', desc: "Атаки наносят +1к6 огнём." },
    stonechest: { name: "Каменная грудь", good: true, ico: '<rect x="6" y="6" width="12" height="12" rx="2"/>', desc: "+1 Защиты." },
    bottled: { name: "Оглушён бутылкой", atkDis: true, ico: '<path d="M10 3h4v4l2 3v11H8V10l2-3z"/>', desc: "Помеха на атаки." },
    urged: { name: "Подогнан", good: true, ico: '<path d="M4 12h12M12 6l6 6-6 6"/>', desc: "+1 клетка движения и +2 урона." },
    crystalshell: { name: "Кристальный панцирь", good: true, ico: '<path d="M12 2l7 5v8l-7 7-7-7V7z"/>', desc: "Защита растёт с каждым ударом." },
    coinchime: { name: "Звон монет", atkDis: true, ico: '<circle cx="12" cy="12" r="6"/><path d="M12 9v6"/>', desc: "Помеха на атаки." },
    crystalform: { name: "Кристальная форма", good: true, ico: '<path d="M12 2l6 6-2 10-4 4-4-4-2-10z"/>', desc: "+2 Защиты." },
    solution: { name: "Кристальный раствор", ico: '<path d="M8 4h8M10 4v6l-5 10h14l-5-10V4"/>', desc: "−1 клетка движения." },
  });
  const crIn = (o, cells) => footprint(o).some(([x, y]) => cells.some(([cx, cy]) => cx === x && cy === y));
  const crBox = (cx, cy, r) => { const out = []; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (B.inB(cx + dx, cy + dy)) out.push([cx + dx, cy + dy]); return out; };
  const crLight = a => a && (a.kind !== "ranged") && (!a.w || (a.w.props || []).some(p => /Лёгк/.test(p)) || /укус|bite/i.test(a.n || ""));
  const crBestBox = (u, reach, r, n0) => { let best = null; for (const [x, y] of B.cellsWithin(u, reach)) { if (!B.inB(x, y)) continue; const cells = crBox(x, y, r), foes = enemiesOf(u).filter(o => alive(o) && !o.down && crIn(o, cells)).length, mine = alliesOf(u).filter(o => alive(o) && crIn(o, cells)).length + (crIn(u, cells) ? 1 : 0); const sc = foes - mine * 1.5; if (foes >= (n0 || 1) && (!best || sc > best.sc)) best = { cell: [x, y], sc }; } return best; };
  /* Окаменевший рудокоп (9) */
  P["petrified-miner"] = { turnStart(u) { if (!u.crustDone) { u.crustDone = true; u.temp = Math.max(u.temp || 0, 3); fx(u, "+3 врем. ОЗ", "good"); } } };
  A["petrified-miner"] = { time: "action", tgt(u) { return specUnit(u, "Раскол киркой: кого?", foesIn(u, 1), B.cellsWithin(u, 1), "attack"); }, can(u) { return foesIn(u, 1).length ? true : "нет врага рядом"; },
    async run(u, pk, ctl) { const t = pk.unit, a = B.attacksOf(u).filter(x => x.kind !== "ranged")[0]; if (!t || !a) return false; const r = await B.doAttack(u, t, a, { onCommit: () => ctl.commit() });
      if (r && r.hit && alive(t)) { const c = has(t, "cracked"); if (!c) addStatus(t, "cracked", { k: Infinity, data: { prot: -1 } }); else if (c.data.prot > -2) c.data.prot--; fx(t, "броня треснула", "bad"); } return !(r && r.cancelled); },
    ai(u) { const ts = foesIn(u, 1).filter(t => (t.prot || 0) > 0); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  /* Кристальная крыса (9) */
  P["crystal-rat"] = { attackMods(u, ctx) { if (u.side !== "hero" || crLight(ctx.atk)) ctx.protIgnore = (ctx.protIgnore || 0) + 1; } };
  const ratHops = u => B.cellsWithin(u, 2).filter(([x, y]) => B.inB(x, y) && B.canStand(u, x, y) && !B.occupant(x, y) && Math.max(Math.abs(x - u.x), Math.abs(y - u.y)) >= 1);
  A["crystal-rat"] = { time: "bonus", tgt(u) { return { type: "cell", prompt: "Искрой в сторону: куда?", cells: ratHops(u), kind: "move" }; }, can(u) { return ratHops(u).length ? true : "некуда отскочить"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); await B.teleport(u, c[0], c[1]); fx(u, "отскок", "skill"); return true; },
    ai(u) { if (!foesIn(u, 1).length || u.hp > u.maxHp / 2) return null; const f = enemiesOf(u).filter(e => alive(e) && !e.down); const c = ratHops(u).sort((p, q) => Math.min(...f.map(e => Math.abs(e.x - q[0]) + Math.abs(e.y - q[1]))) - Math.min(...f.map(e => Math.abs(e.x - p[0]) + Math.abs(e.y - p[1]))))[0]; return c ? { cell: c, score: 5 } : null; } };
  /* Рудничный пони (9): «Кристальный таран» — рывок до 3 клеток по прямой, всем в 3×3 вокруг точки остановки 1 урона */
  const ponyCells = u => { const out = []; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { for (let i = 1; i <= 3; i++) { const x = u.x + dx * i, y = u.y + dy * i; if (!B.inB(x, y) || !B.canStand(u, x, y) || (B.occupant(x, y) && B.occupant(x, y) !== u)) break; out.push([x, y]); } } return out; };
  A["mine-pony"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Кристальный таран: где остановиться?", cells: ponyCells(u), kind: "attack" }; }, can(u) { return ponyCells(u).length ? true : "нет прямого пути"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const g = ui(); if (g) g.banner("Кристальный таран"); await B.teleport(u, c[0], c[1]);
      for (const o of live().filter(o => alive(o) && o !== u && !o.isObj && crIn(o, crBox(c[0], c[1], 1)))) await B.applyDamage(u, o, [{ v: 1, dt: "bludgeon", label: "Кристальный таран" }], { src: u, splash: true, noAbilParts: true }); return true; },
    ai(u) { let best = null; for (const c of ponyCells(u)) { const cells = crBox(c[0], c[1], 1), f = enemiesOf(u).filter(o => alive(o) && !o.down && crIn(o, cells)).length, a = alliesOf(u).filter(o => alive(o) && crIn(o, cells)).length; if (f >= 2 && f - a > 0 && (!best || f - a > best.sc)) best = { cell: c, sc: f - a }; } return best ? { cell: best.cell, score: 4 + best.sc } : null; } };
  /* Кристальный кузнец (8) */
  P["crystal-smith"] = { attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind !== "spell") ctx.dmgPlus = (ctx.dmgPlus || 0) + 1; if (has(u, "anvil") && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "fire", label: "Раскалённая наковальня" }); } };
  P["cr-anvil"] = { attackMods(u, ctx) { if (has(u, "anvil") && ctx.extra && !(u.pass || []).includes("crystal-smith")) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "fire", label: "Раскалённая наковальня" }); } };
  const smithTs = u => [u, ...alliesOf(u)].filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 2 && !has(o, "anvil"));
  A["crystal-smith"] = { time: "bonus", tgt(u) { return specUnit(u, "Раскалённая наковальня: кому?", smithTs(u), B.cellsWithin(u, 2), "buff"); }, can(u) { return smithTs(u).length ? true : "нет союзника в 2 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); addStatus(t, "anvil", { k: 2, when: "end" }); B.tmpPass(t, "cr-anvil", 2); fx(t, "раскалённое оружие", "good"); log(`${u.name} раскаляет оружие ${t.name}.`, "skill"); return true; },
    ai(u) { const ts = smithTs(u).filter(o => o !== u && foesIn(o, 1).length); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  /* Обвальник (8) */
  P["rockfall"] = { turnStart(u) { u.rfStart = [u.x, u.y]; },
    async turnEndAsync(u) { if (u.rfStart && u.rfStart[0] === u.x && u.rfStart[1] === u.y && alive(u) && !has(u, "stonechest")) addStatus(u, "stonechest", { k: 1, when: "start", data: { prot: 1 } }); } };
  P["body:rockfall"] = { async turnStartAsync(u) { const m = u.rfMark; if (!m || !alive(u)) return; u.rfMark = null; B.S.zones = (B.S.zones || []).filter(z => z.id !== "rf" + u.id); const g = ui(); if (g) g.banner("Свод рушится!");
      for (const o of live().filter(o => alive(o) && o !== u && !o.isObj && crIn(o, m))) await saveDmg(u, o, "dex", dcOf(u, "str"), [2, 6], "bludgeon", "Свод рушится", ["splash"]); } };
  A["rockfall"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Свод рушится: центр области 3×3", cells: B.cellsWithin(u, 4).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can(u) { return u.rfMark ? "обвал уже готовится" : true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const cells = crBox(c[0], c[1], 1); u.rfMark = cells; (B.S.zones ||= []).push({ id: "rf" + u.id, kind: "kel", cells }); if (!(u.pass || []).includes("body:rockfall")) B.tmpPass(u, "body:rockfall", 2); log(`${u.name} расшатывает свод — здесь рухнет камень (подсвечено).`, "skill"); return true; },
    ai(u) { if (u.rfMark) return null; const b = crBestBox(u, 4, 1, 1); return b ? { cell: b.cell, score: 5 + b.sc } : null; } };
  /* Кристальная трактирщица (8) */
  const innTs = u => foesIn(u, 4);
  A["crystal-innkeeper"] = { time: "bonus", tgt(u) { return specUnit(u, "Бутылкой!: в кого?", innTs(u), B.cellsWithin(u, 4), "attack"); }, can(u) { return innTs(u).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Бутылкой!");
      await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "bludgeon", label: "Бутылка" }], { src: u, noAbilParts: true });
      if (alive(t) && !t.down) { const sv = await save(t, "con", dcOf(u, "cha"), "Бутылкой!", [], u); if (!sv.ok) { addStatus(t, "bottled", { k: 1, when: "end" }); fx(t, "помеха", "bad"); } }
      if (u.side !== "hero") for (const o of alliesOf(u).filter(o => alive(o) && !o.down && dist(u, o) <= 2 && o.hp < o.maxHp)) { const v = roll(1, 6).total; B.heal(o, v, u); fx(o, `+${v}`, "good"); }
      return true; },
    ai(u) { const ts = innTs(u); return ts.length ? { unit: ts.sort((a, b) => a.hp - b.hp)[0], score: 7 } : null; } };
  /* Кристальный надсмотрщик (7) */
  P["crystal-overseer"] = { attackAura(k, { att, ctx }) { if (alive(k) && !k.down && att.id !== k.id && dist(k, att) <= 3 && !ctx.mods.some(m => m.l === "Окрик")) ctx.mods.push({ l: "Окрик", v: 1 }); } };
  P["cr-urged"] = { attackMods(u, ctx) { if (has(u, "urged")) ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; } };
  const urgeTs = u => alliesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 3 && !has(o, "urged"));
  A["crystal-overseer"] = { time: "bonus", tgt(u) { return specUnit(u, "Подогнать: кого?", urgeTs(u), B.cellsWithin(u, 3), "buff"); }, can(u) { return urgeTs(u).length ? true : "нет союзника в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); addStatus(t, "urged", { k: Infinity, data: durEnd(t, 1) }); B.tmpPass(t, "cr-urged", 2); fx(t, "подогнан", "good"); log(`${u.name} подгоняет ${t.name}.`, "skill"); return true; },
    ai(u) { const ts = urgeTs(u); return ts.length ? { unit: ts[0], score: 5 } : null; } };
  /* Осколочный охотник (7) */
  P["shard-hunter"] = { attackMods(u, ctx) { if (ctx.atk && ctx.atk.kind === "ranged") { ctx.dmgPlus = (ctx.dmgPlus || 0) + 1; ctx.protIgnore = (ctx.protIgnore || 0) + 1; } } };
  A["shard-hunter"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Сквозной выстрел: направление", cells: cellsAround(u, 1).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can(u) { return foesIn(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const g = ui(); if (g) g.banner("Сквозной выстрел"); const cells = cellarLine(u, c, 5);
      for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && crIn(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "dex"), [2, 6], "pierce", "Сквозной выстрел"); return true; },
    ai(u) { let best = null; for (const c of cellsAround(u, 1)) { const cells = cellarLine(u, c, 5), n = enemiesOf(u).filter(o => alive(o) && !o.down && crIn(o, cells)).length; if (n && (!best || n > best.n)) best = { cell: c, n }; } return best && best.n >= 2 ? { cell: best.cell, score: 6 + best.n } : null; } };
  /* Бригадир Горн (6) */
  P["foreman-gorn"] = { onDamaged(u, { src, o }) { if (!src || src.side === u.side || !alive(u) || !o || !o.ctx) return; const st = has(u, "crystalshell"); if (!st) addStatus(u, "crystalshell", { k: Infinity, data: { prot: 1 } }); else if (st.data.prot < 3) st.data.prot++; else return; fx(u, "панцирь крепнет", u.side === "hero" ? "good" : "bad"); } };
  A["foreman-gorn"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 2).length ? true : "нет врагов в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Раскол земли");
      for (const t of enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 2)) { const sv = await saveDmg(u, t, "dex", dcOf(u, "str"), [2, 8], "bludgeon", "Раскол земли", ["splash"]); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "prone", { k: Infinity }); fx(t, "сбит с ног", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 2).length; return n >= 2 || (n === 1 && u.side !== "hero") ? { score: 6 + n * 2 } : null; } };
  /* Поющий кристалл (6) */
  const singWave = async u => { const g = ui(); if (g) g.banner("Звенящая мана");
    for (const t of B.units().filter(o => alive(o) && !o.down && !o.isObj && o.side !== u.side && dist(u, o) <= 2)) await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "thunder", label: "Звенящая мана" }], { src: u, splash: true, noAbilParts: true, pierceSpectral: true }); };
  { const prevMp = B.setMp; B.setMp = function (u, v) { const old = u && u.mp; const r = prevMp.apply(this, arguments);
      try { if (u && B.S && B.S.phase === "fight" && (u.pass || []).includes("singing-crystal") && old - u.mp >= 3 && u.singTurn !== (u.turnsTaken || 0) + ":" + B.S.round) { u.singTurn = (u.turnsTaken || 0) + ":" + B.S.round; B.queue(() => singWave(u)); } } catch (e) { console.error("sing:", e); }
      return r; }; }
  P["body:singing-crystal"] = { async turnStartAsync(u) { if (!alive(u) || u.down || B.S.round < 2 || B.S.round % 2) return; const g = ui(); if (g) g.banner("Песнь кристалла");
      for (const t of enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj)) { const sv = await saveDmg(u, t, "con", dcOf(u, "cha"), [2, 6], "thunder", "Песнь", ["splash"]); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "stunned", { k: Infinity, data: durEnd(t, 1) }); fx(t, "оглушён", "bad"); } } } };
  A["singing-crystal"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 3).length ? true : "нет врагов в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner("Высокая нота");
      for (const t of enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 3)) { const sv = await saveDmg(u, t, "con", dcOf(u, "cha"), [3, 6], "thunder", "Высокая нота", ["splash"]); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "stunned", { k: Infinity, data: durEnd(t, 0) }); fx(t, "оглушён", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 3).length; return u.side === "hero" && n >= 1 ? { score: 5 + n * 2 } : null; } };
  /* Первородный кристалл (6, страж) */
  P["primal-crystal"] = { dmgTotal(u, { total, src }) { if (!B.S || !src || src.side === u.side || total <= 0 || u.skinRound === B.S.round) return total; u.skinRound = B.S.round; fx(u, "кристаллическая кожа", "skill"); return Math.floor(total / 2); } };
  P["body:primal-crystal"] = { onDamaged(u) { if (!u.shardsOut && alive(u) && u.hp <= u.maxHp / 2) { u.shardsOut = true; log(`От ${u.name} откалываются осколки — две кристальные крысы!`, "bad"); B.queue(async () => { B.spawnFoes(["crystal-rat", "crystal-rat"], u); const g = ui(); if (g) g.refresh(); }); } } };
  const crystTs = u => foesIn(u, 4).filter(t => !has(t, "encased"));
  A["primal-crystal"] = { time: "action", tgt(u) { return specUnit(u, "Кристаллизация: кого?", crystTs(u), B.cellsWithin(u, 4), "attack"); }, can(u) { return crystTs(u).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const g = ui(); if (g) g.banner("Кристаллизация");
      const sv = await saveDmg(u, t, "con", dcOf(u, "con"), [3, 8], "earth", "Кристаллизация"); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "encased", { k: Infinity, data: { hp: 10, ...durEnd(t, 1) } }); fx(t, "закристаллизован", "bad"); log(`${t.name} закристаллизован.`, "bad"); } return true; },
    ai(u) { const ts = crystTs(u).sort((a, b) => b.hp - a.hp); return ts.length ? { unit: ts[0], score: 9 } : null; } };
  /* Кристаллизованная жадность (7, особый) */
  P["body:crystal-greed"] = { onHitDealt(u, ctx) { const t = ctx.tgt; if (!t || !t.hero || !ctx.res || !ctx.res.hit) return; const have = typeof goldOf === "function" ? goldOf(t.hero) : (t.hero.gold || 0), n = Math.min(have, roll(1, 6).total + 2); if (n <= 0) return;
      t.hero.gold = have - n; B.S.ev.greedGold = (B.S.ev.greedGold || 0) + n; fx(t, `−${n} мон.`, "bad"); log(`${u.name} выхватывает у ${t.name} ${n} мон.`, "bad"); } };
  const chimeTs = u => foesIn(u, 3).filter(t => !has(t, "coinchime"));
  A["crystal-greed"] = { time: "bonus", tgt(u) { return specUnit(u, "Звон монет: кого?", chimeTs(u), B.cellsWithin(u, 3), "debuff"); }, can(u) { return chimeTs(u).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "wis", dcOf(u, "cha"), "Звон монет", [], u); if (!sv.ok) { addStatus(t, "coinchime", { k: Infinity, data: durEnd(t, 1) }); fx(t, "засмотрелся", "bad"); } else fx(t, "устоял", ""); return true; },
    ai(u) { const ts = chimeTs(u).sort((a, b) => dist(u, a) - dist(u, b)); return ts.length ? { unit: ts[0], score: 5 } : null; } };
  /* Мастер-алхимик Дитрих Вейл (6, секретный босс) */
  P["body:crystal-alchemist"] = { onDamaged(u) { if (alive(u) && u.hp <= u.maxHp / 2 && !has(u, "crystalform")) { addStatus(u, "crystalform", { k: Infinity, data: { prot: 2 } }); fx(u, "кристальная форма", "bad"); log(`Кристалл покрывает тело ${u.name}.`, "bad"); } } };
  A["crystal-alchemist"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Кристальный раствор: центр области 3×3", cells: B.cellsWithin(u, 5).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; }, can(u) { return foesIn(u, 6).length ? true : "нет врагов рядом"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const g = ui(); if (g) g.banner("Кристальный раствор"); const cells = crBox(c[0], c[1], 1);
      for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && crIn(o, cells))) { const sv = await saveDmg(u, o, "dex", dcOf(u, "int"), [2, 8], "acid", "Кристальный раствор", ["splash"]); if (!sv.ok && alive(o) && !o.down) addStatus(o, "solution", { k: 2, when: "end" }); } return true; },
    ai(u) { const b = crBestBox(u, 5, 1, 1); return b ? { cell: b.cell, score: 7 + b.sc * 2 } : null; } };
  { const prevPB = B.potionBonus; B.potionBonus = (u, t) => { let v = prevPB ? prevPB(u, t) : 0; const pas = id => (u.pass || []).includes(id);
      if (t === u && pas("crystal-innkeeper")) { v += 2; log(`${u.name}: хмельной кураж +2.`, "skill"); }
      if (t === u && pas("crystal-alchemist")) { const d = roll(1, 4).total + 2; v += d; log(`${u.name}: имперская эффективность +${d}.`, "skill"); }
      return v; }; }
  /* «Камертон резонанса» (артефакт 7 класса): урон звуком от носителя — стак на цели; раз за бой «Камертон» по одной цели: n + n×1к4 звуком */
  const forkOn = u => !!(u && u.hero && u.hero.equip && Object.values(u.hero.equip).some(e => e && e.id === "resonance-fork" && !e.broken));
  P["cr-fork"] = { dmgBonusVs(src, { dt, tgt, o }) { if (dt !== "thunder" || !tgt || tgt.isObj || tgt.side === src.side || !forkOn(src) || (o && (o.forkPop || o.forkSeen))) return 0; if (o) o.forkSeen = true; tgt.forkStacks = (tgt.forkStacks || 0) + 1; fx(tgt, `резонанс ${tgt.forkStacks}`, "skill"); return 0; } };
  { const prevIA = B.iceActions; B.iceActions = (u, out) => { out = prevIA ? prevIA(u, out) : out;
      if (u.side === "hero" && forkOn(u) && !u.forkUsed) { const ts = enemiesOf(u).filter(t => alive(t) && !t.down && (t.forkStacks || 0) > 0 && (!B.visibleTo || B.visibleTo(u, t))).sort((a, b) => b.forkStacks - a.forkStacks), t = ts[0];
        out.push({ id: "fork", cat: "other", label: "Камертон", ico: "attack", sub: t ? `${t.name}: резонанс ${t.forkStacks} — ${t.forkStacks} + ${t.forkStacks}×1к4 звуком, раз за бой` : "нет цели с резонансом", enabled: !!t && B.timeOK(u, "action"),
          run: async () => { if (!t || !alive(t)) return false; B.spendTime(u, "action"); u.forkUsed = true; const n = t.forkStacks; let v = n; for (let i = 0; i < n; i++) v += roll(1, 4).total; t.forkStacks = 0; const g = ui(); if (g) g.banner("Камертон резонанса");
            log(`${u.name} ударяет камертоном: ${t.name} — ${v} звуком (${n} стак.).`, "skill"); await B.applyDamage(u, t, [{ v, dt: "thunder", label: "Камертон" }], { src: u, noAbilParts: true, forkPop: true }); return true; } }); }
      return out; }; }

  /* ===== 5 класс: Пещерный тролль (14.11, автор; числа — черновик) ===== */
  Object.assign(D.essCd, { troll: 2 }); Object.assign(D.monTune, { troll: { role: "brute", focus: ["weak", "nearest"], noFlee: true } });
  Object.assign(D.status, { trolldown: { name: "Повержен (встаёт)", ico: '<path d="M4 18h16M7 14l5-6 5 6"/>', desc: "Лежит без движения; в начале своего хода встанет, если регенерация не остановлена." },
    trollburn: { name: "Регенерация остановлена", ico: '<path d="M12 3c3 4 5 6 5 10a5 5 0 0 1-10 0c0-4 2-6 5-10z"/>', desc: "Огонь или кислота: регенерация не работает до конца его следующего хода." },
    trollrage: { name: "Ярость тролля", good: true, ico: '<path d="M5 19l7-14 7 14"/>', desc: "+2 к попаданию, удары не учитывают Защиту, лишний удар когтями." } });
  const isTroll = u => (u.pass || []).includes("troll") || (u.pass || []).includes("body:troll");
  const trollBlocked = u => { const st = has(u, "trollburn"); return !!st; };
  const trollBurn = (u, dt, v) => { if ((dt !== "fire" && dt !== "acid") || !(v > 0) || !B.S) return 0; removeStatus(u, "trollburn"); addStatus(u, "trollburn", { k: Infinity, data: durEnd(u, 1) }); fx(u, "регенерация остановлена", u.side === "hero" ? "bad" : "good"); log(`${u.name}: огонь/кислота — регенерация остановлена.`, "skill"); return 0; };
  P.troll = { dmgFlat(u, { dt, v }) { return trollBurn(u, dt, v); }, turnStart(u) { if (u.side !== "hero" || !alive(u) || u.down || trollBlocked(u) || u.hp >= u.maxHp) return; B.heal(u, 7, u); fx(u, "+7 тролья кровь", "good"); },
    beforeZero(u) { if (u.side !== "hero" || u.trollRip || (u.mp || 0) < 6) return false; u.trollRip = true; B.setMp(u, u.mp - 6); log(`${u.name} вырывает плоть из лап смерти и встаёт!`, "good"); fx(u, "вырвать плоть", "good"); return Math.max(1, Math.floor(u.maxHp / 2)); } };
  // «Размах дубиной» (автор 15.11): область 2×2 вплотную к троллю в одну сторону
  const fpSet = u => new Set(footprint(u).map(([x, y]) => x + "," + y));
  const clubBoxes = u => { const fp = fpSet(u), out = []; for (let y = u.y - 2; y <= u.y + (u.h || 1); y++) for (let x = u.x - 2; x <= u.x + (u.w || 1); x++) { const cells = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].filter(([a, b]) => B.inB(a, b)); if (!cells.length || cells.some(([a, b]) => fp.has(a + "," + b))) continue; /* у края поля квадрат обрезается (21.11: раньше такие квадраты отбрасывались, и у края тролль задевал меньше врагов) */ if (!cells.some(([a, b]) => footprint(u).some(([fx, fy]) => Math.max(Math.abs(fx - a), Math.abs(fy - b)) === 1))) continue; out.push(cells); } return out; };
  const boxFoes = (u, cells) => enemiesOf(u).filter(t => alive(t) && !t.down && !t.isObj && footprint(t).some(([x, y]) => cells.some(([a, b]) => a === x && b === y)));
  const bestBox = u => { let best = null; for (const c of clubBoxes(u)) { const n = boxFoes(u, c).length; if (n && (!best || n > best.n)) best = { cells: c, n }; } return best; };
  A.troll = { time: "action", tgt(u) { return { type: "none" }; }, can(u) { if (u.side === "hero") return u.trollRip ? "уже было в этом бою" : "срабатывает само на 0 ОЗ (6 маны)"; return bestBox(u) ? true : "никого рядом"; },
    async run(u, pk, ctl) { if (u.side === "hero") return false; const club = (u.atk || []).find(a => /Дубина/.test(a.n)), bb = bestBox(u); if (!club || !bb) return false; ctl.commit(); const g = ui(); if (g) g.banner("Размах дубиной");
      for (const t of boxFoes(u, bb.cells)) if (alive(t) && !t.down) await B.doAttack(u, t, club, {}); return true; },
    ai(u) { if (u.side === "hero") return null; const bb = bestBox(u); return bb && bb.n >= 2 ? { score: 8 + bb.n * 4 } : null; } };
  P["body:troll"] = { dmgFlat(u, { dt, v }) { return trollBurn(u, dt, v); },
    async turnStartAsync(u) { if (!alive(u)) return; const down = has(u, "trolldown");
      if (down) { removeStatus(u, "trolldown"); removeStatus(u, "prone"); if (u.t) u.t.move = B.speedOf(u); log(`${u.name} поднимается!`, "bad"); fx(u, "встаёт", "bad"); }
      if (!trollBlocked(u) && u.hp < u.maxHp) { B.heal(u, 25, u); fx(u, "+25 регенерация", "bad"); }
      if (u.hp < u.maxHp / 2 && !has(u, "trollrage")) { addStatus(u, "trollrage", { k: Infinity }); log(`${u.name} впадает в ярость!`, "bad"); } else if (u.hp >= u.maxHp / 2 && has(u, "trollrage")) removeStatus(u, "trollrage"); },
    beforeZero(u) { if (trollBlocked(u)) return false; if (!has(u, "trolldown")) { addStatus(u, "trolldown", { k: Infinity }); addStatus(u, "prone", { k: Infinity }); log(`${u.name} падает… но рана уже затягивается.`, "bad"); fx(u, "повержен?", ""); } return 1; },
    onDamaged(u, { src, o }) { if (!src || src.side === u.side || !o || !o.melee || !alive(u)) return; B.queue(async () => { const g = ui(); for (const t of live().filter(t => alive(t) && !t.down && !t.isObj && t !== u && dist(u, t) <= 1 && t.side !== u.side)) await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "acid", label: "Едкая кровь" }], { src: u, noAbilParts: true, splash: true }); }); },
    attackMods(u, ctx) { if (has(u, "trollrage")) { ctx.mods.push({ l: "Ярость тролля", v: 2 }); ctx.protIgnore = 99; } },
    async afterAttack(u, ctx) { if (!has(u, "trollrage") || u.rageR === B.S.round || u.rageBusy) return; const t = ctx.tgt; if (!t || !alive(t) || t.down) return; const claws = (u.atk || []).find(a => /Когти/.test(a.n)); if (!claws) return;
      u.rageR = B.S.round; u.rageBusy = true; log(`${u.name} в ярости бьёт ещё раз!`, "bad"); try { await B.doAttack(u, t, claws, {}); } finally { u.rageBusy = false; } } };

  /* ===== 5 класс: огр, мать-кладка, пожиратель магии, наездник ужаса, вечный страж руин (15.11, автор; числа — черновик) ===== */
  Object.assign(D.essCd, { ogre: 4, "brood-mother": 4, "mana-devourer": 99, "dread-rider": 3, "ruin-guardian": 3 });
  Object.assign(D.monTune, { ogre: { role: "brute", focus: ["nearest"], noFlee: true }, "brood-mother": { role: "guardian", leash: 0, focus: ["nearest"], noFlee: true }, "brood-larva": { role: "brute", focus: ["nearest"], noFlee: true },
    "mana-devourer": { role: "brute", focus: ["weak"], noFlee: true }, "dread-rider": { role: "brute", focus: ["weak", "nearest"], noFlee: true }, "ruin-guardian": { role: "brute", focus: ["nearest"], noFlee: true } });
  Object.assign(D.status, { deathmark: { name: "Метка смерти", ico: '<circle cx="12" cy="10" r="5"/><path d="M9 20l3-4 3 4"/>', desc: "Наездник ужаса бьёт по тебе с удвоенными костями урона. Снимает лечение или урон излучением." },
    runeweak: { name: "Оглушён руной", ico: '<path d="M6 4l6 16 6-16"/>', desc: "−2 к попаданию." , data: {} },
    beamaim: { name: "Готовит рунный луч", ico: '<path d="M3 12h18"/>', desc: "В начале следующего хода выстрелит по подсвеченной линии." } });
  const isLight = a => a && a.w && ((a.w.props || []).some(p => /Лёгк/.test(p)) || a.w.kind === "Лёгкое");
  /* Огр */
  P["body:ogre"] = { dmgFlat(u, { o }) { const a = o && o.ctx && o.ctx.atk; return isLight(a) ? -5 : 0; },
    saveMods(u, ctx) { if (ctx && (ctx.abil === "str" || ctx.abil === "dex")) { (ctx.adv ||= []).push("Непоколебимый"); } },
    async afterAttack(u, ctx) { const r = ctx.res; if (r && r.hit && ctx.tgt && alive(ctx.tgt) && !ctx.tgt.down && ctx.atk && /Дубина/.test(ctx.atk.n)) { const n = await B.push(ctx.tgt, u.x, u.y, 2); if (n) fx(ctx.tgt, "отброшен", "bad"); } } };
  P.ogre = { dmgFlat(u, { o }) { const a = o && o.ctx && o.ctx.atk; return u.side === "hero" && isLight(a) ? -3 : 0; } };
  A.ogre = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 2).length ? true : "нет врагов в 2 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); const g = ui(); if (g) g.banner(u.side === "hero" ? "Удар-землетрясение" : "Землетрясение");
      for (const t of enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 2)) { const sv = await saveDmg(u, t, "dex", dcOf(u, "str"), [2, 8, u.side === "hero" ? amod(u.abil.str) : 0], "bludgeon", u.side === "hero" ? "Удар-землетрясение" : "Землетрясение", ["splash"]); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "prone", { k: Infinity }); fx(t, "сбит с ног", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 2).length; return n >= 2 || (u.side !== "hero" && n >= 1 && Math.random() < .4) ? { score: 7 + n * 3 } : null; } };
  /* Мать-кладка и личинки */
  const larvae = u => live().filter(o => alive(o) && o.ref === "brood-larva" && o.owner === u.id);
  const spawnLarva = (u, n, side, rounds) => { let got = 0; for (let i = 0; i < n; i++) { const c = B.freeCellsNear(u, 2, { size: 1, side, id: "tmpl" })[0]; if (!c) break; const m = B.monUnit("brood-larva", -1);
      Object.assign(m, { summon: true, kind: "larva", owner: u.id, side, idx: null, x: c[0], y: c[1], noReward: true, auto: true, ess: [], name: "Личинка", base: "Личинка", ...(rounds ? { expires: B.S.round + rounds } : {}) }); B.addUnit(m, u.id); m.ai = Object.assign({}, m.ai, { noFlee: true, fleeHp: null });
      if (side === "hero" && (u.pass || []).includes("brood-mother")) { m.maxHp += 10; m.hp += 10; m.atk = m.atk.map(a => ({ ...a, dmg: { ...a.dmg, b: (a.dmg.b || 0) + 2 } })); } got++; } const g = ui(); if (g) g.refresh(); return got; };
  B.spawnLarva = spawnLarva;
  P["body:brood-mother"] = { async turnStartAsync(u) { if (!alive(u) || u.side !== "mon") return; const k = Math.max(0, Math.min(2, 6 - larvae(u).length)); if (k && spawnLarva(u, k, u.side, 0)) log(`${u.name} откладывает личинок.`, "bad"); } };
  { const prevShare = B.shareDamage; B.shareDamage = async function (src, tgt, total, o) {
      if (total > 0 && tgt && (tgt.pass || []).includes("body:brood-mother") && !(o && o.shared)) { const l = larvae(tgt).filter(x => !x.down && dist(x, tgt) <= 1)[0];
        if (l) { log(`${tgt.name}: личинка принимает удар (${total}).`, "skill"); await B.applyDamage(src, l, [{ v: total, dt: "bludgeon", label: "Живой щит" }], { src, shared: true, pure: true }); return 0; } }
      return prevShare ? prevShare.call(this, src, tgt, total, o) : total; }; }
  // «Плодовитость» у героя: гибель своего призванного — +2 маны
  { const prevKill = B.kill; B.kill = function (u, by) { const was = u && u.alive; const r = prevKill.apply(this, arguments);
      try { if (was && u && !u.alive && u.summon && u.owner && B.S) { const ow = B.byId(u.owner); if (ow && ow.side === "hero" && alive(ow) && (ow.pass || []).includes("brood-mother")) { B.setMp(ow, ow.mp + 2); fx(ow, "+2 маны", "good"); } } } catch (e) { console.error("brood:", e); }
      return r; }; }
  P["brood-mother"] = {};
  A["brood-mother"] = { time: "action", tgt(u) { return u.side === "hero" ? { type: "none" } : { type: "cell", prompt: "Кислотный выдох: центр 3×3", cells: B.cellsWithin(u, 4).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; },
    can(u) { return u.side === "hero" ? (B.freeCellsNear(u, 2, { size: 1, side: u.side, id: "tmpl" }).length ? true : "нет места") : foesIn(u, 5).length ? true : "нет врагов"; },
    async run(u, pk, ctl) { if (u.side === "hero") { ctl.commit(); spawnLarva(u, 2, u.side, 3); log(`${u.name} призывает выводок.`, "skill"); return true; }
      const c = pk.cell; if (!c) return false; ctl.commit(); const g = ui(); if (g) g.banner("Кислотный выдох"); const cells = crBox(c[0], c[1], 1);
      for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && crIn(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "con"), [3, 8], "acid", "Кислотный выдох", ["splash"]); return true; },
    ai(u) { if (u.side === "hero") return foesIn(u, 4).length ? { score: 6 } : null; const b = crBestBox(u, 4, 1, 1); return b ? { cell: b.cell, score: 7 + b.sc * 3 } : null; } };
  // «Плодовитость»: призванные героя-матери сильнее (общий хук для любых призывов героя)
  { const prevAdd = B.addUnit; B.addUnit = function (m, after) { const r = prevAdd.apply(this, arguments); try { const ow = m && m.summon && m.owner && B.byId && B.byId(m.owner); if (ow && ow.side === "hero" && (ow.pass || []).includes("brood-mother") && m.ref !== "brood-larva" && !m.broodBuff) { m.broodBuff = true; m.maxHp += 10; m.hp += 10; if (m.atk) m.atk = m.atk.map(a => ({ ...a, dmg: a.dmg && typeof a.dmg === "object" ? { ...a.dmg, b: (a.dmg.b || 0) + 2 } : a.dmg })); } } catch (e) {} return r; }; }
  /* Пожиратель магии */
  const abilCls = (src, o) => { if (!src) return null; if (src.side === "mon" && src.mon) return src.mon.cls; const lbl = o && (o.abilLabel || o.label); for (const id of src.ess || []) { const e = ESSENCES[id]; if (e && e.active && (!lbl || e.active.name === lbl)) return e.cls; } return null; };
  P["body:mana-devourer"] = {
    dmgTotal(u, { total, o, src }) { if (!src || src.side === u.side || (o && o.ctx) || (o && o.pure) || total <= 0) return total;
      if (!u.gulped && B.S) { u.gulped = true; log(`${u.name} глотает способность и возвращает её!`, "bad"); const v = total; B.queue(async () => { if (alive(src)) await B.applyDamage(u, src, [{ v, dt: "arcane", label: "Глоток" }], { src: u, noAbilParts: true, pure: true }); }); return 0; }
      const cl = abilCls(src, o); if (cl != null && cl >= 8) { fx(u, "не берёт", "skill"); return 0; } if (cl === 7) return Math.floor(total / 2); return total; },
    async turnStartAsync(u) { if (!alive(u) || u.down) return; let got = 0; for (const h of enemiesOf(u).filter(o => alive(o) && o.side === "hero" && dist(u, o) <= 4 && (o.mp || 0) > 0)) { const k = Math.min(4, h.mp); B.setMp(h, h.mp - k); got += k; fx(h, `−${k} маны`, "bad"); }
      if (got) { B.heal(u, got, u); log(`${u.name} пьёт ману: −${got} у героев.`, "bad"); } } };
  P["mana-devourer"] = { abilityParts(u, { parts }) { if (u.side === "hero" && u.mp >= u.maxMp && parts && parts.length) parts.push({ v: 2, dt: parts[0].dt, label: "Сытый голод" }); } };
  A["mana-devourer"] = { time: "reaction", tgt() { return { type: "self" }; }, can() { return "срабатывает само"; }, async run() { return false; }, ai() { return null; } };
  // «Сытый голод» и «Поглотить чары» у героя: способность врага рядом
  { const prevApply = B.applyDamage; B.applyDamage = async function (src, tgt, parts, o) {
      try { if (o && !o.ctx && parts && parts[0] && parts[0].label && !o.abilLabel) o.abilLabel = parts[0].label; } catch (e) {}
      try { if (src && tgt && B.S && src.side !== "hero" && tgt.side === "hero" && !(o && (o.ctx || o.pure || o.self))) {
        for (const h of live().filter(x => alive(x) && !x.down && x.side === "hero" && (x.pass || []).includes("mana-devourer"))) {
          if (dist(h, src) <= 3 && h.hungerTurn !== B.S.round) { h.hungerTurn = B.S.round; B.setMp(h, h.mp + 2); fx(h, "+2 маны", "good"); }
          if (dist(h, tgt) <= 2 && h.absorbR !== B.S.round && h.t && h.t.react > 0 && h.mp >= 4) { h.absorbR = B.S.round; h.t.react = 0; log(`${h.name}: «Поглотить чары» — способность гаснет у ${tgt.name}.`, "good"); fx(tgt, "погашено", "good"); return { total: 0, absorbed: 0, notes: ["поглощено"] }; } } } } catch (e) { console.error("devour:", e); }
      return prevApply.apply(this, arguments); }; }
  /* Наездник ужаса */
  P["dread-rider"] = { noProvoke(u) { return !!(u.t && u.t.moved >= 3); },
    attackMods(u, ctx) { if (u.side === "hero" && u.t && u.t.moved >= 3 && !u.t.riderHit && ctx.extra) { u.t.riderHit = true; ctx.extra.push({ n: 1, s: 8, b: 0, dt: ctx.atk && ctx.atk.dt || "pierce", label: "Всадник ужаса" }); } } };
  P["body:dread-rider"] = {
    turnStart(u) { if (!alive(u) || u.side !== "mon") return; if (!live().some(h => alive(h) && has(h, "deathmark"))) { const hs = enemiesOf(u).filter(h => alive(h) && !h.down && h.side === "hero"); const h = hs[Math.floor(Math.random() * hs.length)]; if (h) { addStatus(h, "deathmark", { k: Infinity, data: { by: u.id } }); log(`${u.name} отмечает ${h.name} меткой смерти.`, "bad"); } } },
    attackMods(u, ctx) { const m = ctx.tgt && has(ctx.tgt, "deathmark"); if (m && ctx.extra && ctx.atk && ctx.atk.dmg) ctx.extra.push({ n: ctx.atk.dmg.n, s: ctx.atk.dmg.s, b: 0, dt: ctx.atk.dt, label: "Метка смерти" }); },
    noProvoke(u) { return !!(u.t && u.t.moved >= 3); } };
  { const prevAH = B.afterHeal; B.afterHeal = (t, v, by) => { if (prevAH) prevAH(t, v, by); if (t && v > 0 && has(t, "deathmark") && !(by && (by.pass || []).includes("body:dread-rider"))) { removeStatus(t, "deathmark"); log(`Метка смерти снята с ${t.name}.`, "good"); } }; }
  const riderLine = (u, dx, dy) => { const out = []; let x = u.x, y = u.y; for (let i = 0; i < 12; i++) { x += dx; y += dy; if (!B.inB(x, y) || !B.inB(x + (u.w || 1) - 1, y + (u.h || 1) - 1)) break; out.push([x, y]); } return out; };
  const riderDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const riderPlan = (u, dx, dy) => { let left = B.speedOf(u) || u.speedC || 4, hit = [], stop = null, passed = 0; const me = { ...u };
    for (const [x, y] of riderLine(u, dx, dy)) { if (left <= 0) break; const cells = footprint({ ...u, x, y }); if (cells.some(([a, b]) => B.S.cells[b] && D.terrain[B.S.cells[b][a]] && D.terrain[B.S.cells[b][a]].obstacle)) break;
      const foes = live().filter(o => alive(o) && !o.isObj && o.side !== u.side && !hit.includes(o) && footprint(o).some(([a, b]) => cells.some(([c, d]) => c === a && d === b))); passed++; left--;
      for (const f of foes) { hit.push({ f, at: passed }); left--; }
      if (!live().some(o => o !== u && alive(o) && footprint(o).some(([a, b]) => cells.some(([c, d]) => c === a && d === b)))) stop = [x, y]; }
    return { hit, stop }; };
  A["dread-rider"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Пролёт: направление", cells: riderDirs.map(([dx, dy]) => [u.x + dx, u.y + dy]).filter(([x, y]) => B.inB(x, y)), kind: "attack" }; },
    can(u) { return riderDirs.some(([dx, dy]) => riderPlan(u, dx, dy).stop) ? true : "некуда мчаться"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const dx = Math.sign(c[0] - u.x), dy = Math.sign(c[1] - u.y); const pl = riderPlan(u, dx, dy); if (!pl.stop) return false; ctl.commit(); const g = ui(); if (g) g.banner("Пролёт");
      for (const { f, at } of pl.hit) { if (!alive(f)) continue; if (at <= 3 && f.t && f.t.react > 0 && canAct(f) && alive(u)) { const a = B.attacksOf(f).filter(a => a.kind !== "ranged")[0]; if (a) { f.t.react = 0; log(`${f.name} бьёт проносящегося ${u.name}.`, "skill"); await B.doAttack(f, u, a, { reaction: true }); } }
        if (alive(u) && alive(f)) await B.applyDamage(u, f, [{ v: roll(u.side === "hero" ? 2 : 3, u.side === "hero" ? 8 : 6).total, dt: "bludgeon", label: "Пролёт" }], { src: u, noAbilParts: true }); }
      if (alive(u)) { await B.teleport(u, pl.stop[0], pl.stop[1]); if (u.t) u.t.moved += Math.max(Math.abs(pl.stop[0] - c[0]), Math.abs(pl.stop[1] - c[1])) + 1; } return true; },
    ai(u) { let best = null; for (const [dx, dy] of riderDirs) { const pl = riderPlan(u, dx, dy); if (pl.stop && pl.hit.length && (!best || pl.hit.length > best.n)) best = { cell: [u.x + dx, u.y + dy], n: pl.hit.length }; } return best ? { cell: best.cell, score: 6 + best.n * 4 } : null; } };
  { const prevApply2 = B.applyDamage; B.applyDamage = async function (src, tgt, parts, o) { try { if (tgt && has(tgt, "deathmark") && (parts || []).some(p => p && p.dt === "radiant" && p.v > 0)) { removeStatus(tgt, "deathmark"); log(`Свет снимает метку смерти с ${tgt.name}.`, "good"); } } catch (e) {} return prevApply2.apply(this, arguments); }; }
  /* Вечный страж руин */
  const runeCells = () => (B.S && B.S.runes) || [];
  const onRune = u => runeCells().some(([x, y]) => footprint(u).some(([a, b]) => a === x && b === y));
  const placeRunes = g => { const S = B.S; const free = (x, y) => B.inB(x, y) && !(S.cells[y] && S.cells[y][x] && D.terrain[S.cells[y][x]] && D.terrain[S.cells[y][x]].obstacle) && !live().some(o => alive(o) && footprint(o).some(([a, b]) => a === x && b === y));
    const near = []; for (const [fx, fy] of footprint(g)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = fx + dx, y = fy + dy; if (free(x, y) && !near.some(c => c[0] === x && c[1] === y)) near.push([x, y]); }
    const far = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) if (free(x, y) && dist({ x, y, w: 1, h: 1 }, g) >= 3) far.push([x, y]);
    const pick = (a, n) => { const out = []; while (a.length && out.length < n) out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]); return out; };
    S.runes = [...pick(near, 2), ...pick(far, 2)]; S.zones = (S.zones || []).filter(z => z.id !== "runes"); S.zones.push({ id: "runes", kind: "warm", cells: S.runes }); const gu = ui(); if (gu) gu.refresh(); };
  P["body:ruin-guardian"] = {
    dmgTotal(u, { total, o }) { if (total <= 0) return total; const att = o && o.ctx && o.ctx.att; if (o && o.ctx && (o.ctx.runeHit || (o.src && onRune(o.src)))) return total * 2; return Math.ceil(total * 0.75); },
    defendMods(u, ctx) { if (ctx.att && onRune(ctx.att)) { ctx.runeHit = true; if (ctx.notes) ctx.notes.push("рунная точка: ×2"); } },
    async turnStartAsync(u) { if (!alive(u) || u.side !== "mon") return; const S = B.S;
      if (u.beam) { const cells = u.beam; u.beam = null; removeStatus(u, "beamaim"); S.zones = (S.zones || []).filter(z => z.id !== "beam" + u.id); const g = ui(); if (g) g.banner("Рунный луч");
        for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && crIn(o, cells))) await saveDmg(u, o, "dex", dcOf(u, "wis"), [4, 10], "arcane", "Рунный луч");
        const end = cells[cells.length - 1]; if (end) for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && crIn(o, crBox(end[0], end[1], 1)))) await B.applyDamage(u, o, [{ v: roll(2, 8).total, dt: "arcane", label: "Взрыв руны" }], { src: u, noAbilParts: true, splash: true }); }
      else if (S.round >= 2 && (S.round - (u.beamR || 0)) >= 3) { const t = enemiesOf(u).filter(h => alive(h) && !h.down).sort((a, b) => dist(u, b) - dist(u, a))[0];
        if (t) { const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y), cells = []; let x = u.x + (dx > 0 ? (u.w || 1) - 1 : 0), y = u.y + (dy > 0 ? (u.h || 1) - 1 : 0); for (let i = 0; i < 9; i++) { x += dx || 0; y += dy || 0; if (!B.inB(x, y)) break; cells.push([x, y]); }
          if (cells.length) { u.beam = cells; u.beamR = S.round; addStatus(u, "beamaim", { k: Infinity }); (S.zones ||= []).push({ id: "beam" + u.id, kind: "kel", cells }); log(`${u.name} собирает руны — луч готовится (линия подсвечена).`, "bad"); } } }
      placeRunes(u); } };
  P["ruin-guardian"] = { turnStart(u) { if (u.side === "hero" && !u.runeArmor) { u.runeArmor = true; u.temp = Math.max(u.temp || 0, 15); fx(u, "15 врем. ОЗ", "good"); } } };
  P["cr-runeweak"] = { attackMods(u, ctx) { if (has(u, "runeweak")) ctx.mods.push({ l: "Руна", v: -2 }); } };
  A["ruin-guardian"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 1).length ? true : "никого рядом"; },
    async run(u, pk, ctl) { const a = B.attacksOf(u).filter(x => x.kind !== "ranged")[0]; if (!a) return false; ctl.commit(); const g = ui(); if (g) g.banner(u.side === "hero" ? "Рунный удар" : "Сотрясение");
      for (const t of enemiesOf(u).filter(o => alive(o) && !o.down && !o.isObj && dist(u, o) <= 1)) { await B.doAttack(u, t, a, u.side === "hero" ? { extra: [{ n: 1, s: 8, b: 0, dt: "arcane", label: "Рунный удар" }] } : {});
        if (u.side === "hero" && alive(t)) { addStatus(t, "runeweak", { k: Infinity, data: durEnd(u, 1) }); B.tmpPass(t, "cr-runeweak", 2); } } return true; },
    ai(u) { const n = foesIn(u, 1).length; return n >= 2 ? { score: 8 + n * 3 } : null; } };
  // ранний расчёт руны: первая расстановка — в начале боя (первый ход любого бойца)
  { const prevRound = B.onRound; B.onRound = function () { try { const S = B.S; if (S && !S.runes) { const g = live().find(o => alive(o) && (o.pass || []).includes("body:ruin-guardian")); if (g) placeRunes(g); } } catch (e) {} return prevRound ? prevRound.apply(this, arguments) : undefined; }; }

  /* ===== Каменная святая (спутница из браслета, 17.11): неуязвима к яду и психическому урону, с 2 уровня +2 к атакам ===== */
  P["stone-saint"] = { immune(u, { id }) { return ["poisoned", "frightened", "charmed", "mourned", "lured"].includes(id); },
    dmgFlat(u, { dt, v }) { return dt === "poison" || dt === "psychic" ? -v : 0; },
    attackMods(u, ctx) { if ((u.level || 1) >= 2) ctx.mods.push({ l: "Святая, 2 ур.", v: 2 }); } };
  // 5 ур. (автор 17.11): призвавший погиб — браслет ломается, святая рассыпается, а призвавший встаёт с полными ОЗ.
  B.saintSave = h => {
    const c = h.hero; if (!c || typeof c !== "object" || c.saint) return false;
    const s = B.S.units.find(x => x.hero && x.hero.saint && x.hero.saint.by === c.id && x.alive && !x.down && (x.level || 1) >= 5);
    if (!s) return false;
    const e = c.equip && c.equip.charm && c.equip.charm.id === "saint-bracelet" ? c.equip.charm : null; if (e) e.bhp = 0;
    B.log(`Браслет ${c.name} раскалывается: Каменная святая принимает смерть на себя.`, "bad");
    B.kill(s, null);
    B.log(`${c.name} поднимается с полными силами.`, "good");
    return true;
  };
  /* ===== Непримечательная тень (7, Башня, 17.11): метка, уход в скрытность, засада на ночлеге ===== */
  Object.assign(D.essCd, { "plain-shadow": 4 });
  Object.assign(D.monTune, { "plain-shadow": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true } });
  const backOf = (a, t) => { const fa = footprint(a), w = t.w || t.size || 1, h = t.h || t.size || 1, y = t.side === "hero" ? t.y + h : t.y - 1;          // спина героя — под ним, монстра — над ним
    return fa.some(([x, yy]) => yy === y && x >= t.x && x < t.x + w); };
  B.shadowBack = backOf;
  P["plain-shadow"] = {
    dmgBonusVs(u, { tgt, o }) { if (!o || !o.ctx || !o.melee || o.shadowBack || !tgt || tgt.side === u.side || !backOf(u, tgt)) return 0; o.shadowBack = true; const r = roll(2, 6).total; fx(tgt, `под лопатку +${r}`, "bad"); return r; },
    noProvoke(u) { return !!(u.side === "mon" && B.S && B.S.ev && B.S.ev.shadowHunt); },          // за меченым приходит без звука
    onDamaged(u, { total }) {          // монстр: после первого урона метит героя и уходит в скрытность
      const S = B.S; if (u.side !== "mon" || !S || !S.ev || S.ev.shadowHunt || u.shadowMark || !alive(u) || u.down || !(total > 0)) return;
      const hs = B.heroes().filter(h => alive(h) && h.hero && typeof h.hero === "object" && !h.hero.saint); if (!hs.length) return;
      const w = hs.map(h => typeof shadowPickW === "function" ? shadowPickW(h.hero) : 3), sum = w.reduce((a, b) => a + b, 0); let x = Math.random() * sum, pick = hs[0];
      for (let i = 0; i < hs.length; i++) { x -= w[i]; if (x < 0) { pick = hs[i]; break; } }
      u.shadowMark = pick.hero.id; B.setCd(u, "plain-shadow", 4);
      const dc = d20() + amod(u.abil.dex) + (u.skills.stealth || 0);
      addStatus(u, "hidden", { k: Infinity, data: { unseen: true, dc: Math.max(dc, 12) } });
      log(`${u.name} растворяется среди теней.`, "skill"); ui() && ui().refresh();
    },
    turnEnd(u) {          // за меченым: после удара снова прячется (обычная скрытность)
      const S = B.S; if (u.side !== "mon" || !S || !S.ev || !S.ev.shadowHunt || !alive(u) || u.down || has(u, "hidden")) return;
      const per = Math.max(0, ...B.heroes().filter(h => alive(h) && !h.down).map(h => B.passivePerceptionOf(h))), r = d20() + amod(u.abil.dex) + (u.skills.stealth || 0);
      if (r >= per) { addStatus(u, "hidden", { k: Infinity, data: { unseen: true, dc: r } }); log(`${u.name} снова исчезает.`, "skill"); }
    },
  };
  const d20 = () => roll(1, 20).total;
  P["body:shadow-victim"] = { dmgTotal(t, { total, src, notes }) {          // меченый не караулил: первый удар тени ×2
    if (!src || src.ref !== "plain-shadow" || t.shadowDoubled || !(total > 0)) return total; t.shadowDoubled = true; notes && notes.push("спал: удар ×2"); return total * 2; } };
  // «Войти в тень» (18.11, автор): тень — клетка рядом с высоким укрытием (полное укрытие: стена, скала, частокол…) или тёмная клетка без света.
  const inShadowCell = (x, y) => { const S = B.S; if (S.dark && !(B.lightAt && B.lightAt(x, y))) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = B.tinfo(x + dx, y + dy); if (t && t.block) return true; } return false; };
  B.inShadowCell = inShadowCell;
  const shadowCost = d => 2 + Math.floor(d / 2);
  const shadowMana = u => u.side === "mon" ? 6 : (u.mp || 0);          // монстр маны не тратит: предел — как у героя с 6 маной (до 9 клеток)
  const shadowExits = u => { const out = []; for (let y = 0; y < B.H; y++) for (let x = 0; x < B.W; x++) {
    const d = distCell(u, x, y); if (d < 1 || shadowCost(d) > shadowMana(u) || !inShadowCell(x, y) || !B.canStand(u, x, y) || B.occupant(x, y)) continue; out.push([x, y]); } return out; };
  B.shadowExits = shadowExits;
  A["plain-shadow"] = { time: "bonus",
    tgt(u) { return { type: "cell", prompt: "Войти в тень: из какой тени выйти? (2 маны + 1 за каждые 2 клетки)", cells: shadowExits(u), kind: "move" }; },
    can(u) { if (!footprint(u).some(([x, y]) => inShadowCell(x, y))) return "нужно стоять в тени: у высокого укрытия или в темноте"; return shadowExits(u).length ? true : "нет другой тени в досягаемости маны"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const d = distCell(u, c[0], c[1]), extra = shadowCost(d) - 2; if (u.side === "hero" && (u.mp || 0) < 2 + extra) return false;
      ctl.commit(); if (extra && u.side === "hero") B.setMp(u, u.mp - extra); await B.teleport(u, c[0], c[1]);
      fx(u, "из тени", "good"); log(u.side === "hero" ? `${u.name} входит в тень и выходит из другой (${d} кл., ${2 + extra} маны).` : `${u.name} уходит в тень и выходит из другой.`, "skill"); return true; },
    // Монстр (18.11, автор: «позволь тени использовать навык»): выйти за спину героя, если оттуда можно ударить; раненая и окружённая — уйти подальше.
    ai(u) { const ex = shadowExits(u); if (!ex.length) return null;
      const hs = B.heroes().filter(h => alive(h) && !h.down && B.visibleTo(u, h));
      const back = ex.filter(([x, y]) => hs.some(h => backOf({ ...u, x, y }, h)));
      if (back.length && !hs.some(h => backOf(u, h))) { const c = back[Math.floor(Math.random() * back.length)]; return { cell: c, score: 14 }; }
      if (u.hp < u.maxHp / 2 && hs.some(h => dist(h, u) <= 1)) { const far = ex.slice().sort((a, b) => Math.min(...hs.map(h => distCell(h, b[0], b[1]))) - Math.min(...hs.map(h => distCell(h, a[0], a[1])))); return { cell: far[0], score: 10 }; }
      return null; } };
  // Ход тени с меткой, пока её не нашли: не атакует, уходит подальше от героев.
  B.shadowTurn = async u => {
    const S = B.S; if (!u.shadowMark || !B.isUnseen(u) || (S.ev && S.ev.shadowHunt)) return false;
    const map = B.pathMap(u, u.t.move, {}), es = B.heroes().filter(h => alive(h) && !h.down);
    const cands = [...map.values()].filter(v => B.canStand(u, v.x, v.y) || (v.x === u.x && v.y === u.y));
    const far = v => Math.min(99, ...es.map(e => dist(e, { ...u, x: v.x, y: v.y, id: u.id })));
    cands.sort((a, b) => far(b) - far(a)); const dest = cands[0];
    if (dest && (dest.x !== u.x || dest.y !== u.y)) { const r = await B.moveAlong(u, B.pathTo(map, dest.x, dest.y), { noProvoke: true }); u.t.move = Math.max(0, u.t.move - r.spent); }
    return true;
  };
  // Остались одни ненайденные тени с меткой — бой окончен, тень уходит (в итоге её нет).
  B.shadowSlip = () => {
    const S = B.S, ms = B.mons().filter(m => alive(m)); if (!ms.length || !ms.every(m => m.shadowMark && B.isUnseen(m))) return false;
    for (const m of ms) { S.ev.shadowSlip = { hero: m.shadowMark, boost: S.ev.tBoost || null }; (S.ev.vanished ||= []).push(m.idx); }
    S.units = S.units.filter(x => !ms.includes(x)); S.order = (S.order || []).filter(x => !ms.some(m => m.id === (x && x.id ? x.id : x)));
    return true;
  };
  // Засада на ночлеге: тень за спиной у меченого, у него — «спал: удар ×2», если не караулил.
  B.shadowHuntStart = S => {
    const sh = S.ev && S.ev.shadowHunt; if (!sh) return; const u = B.mons().find(m => m.ref === "plain-shadow"), t = B.heroes().find(h => h.hero && h.hero.id === sh.target); if (!u || !t) return;
    const h = t.h || t.size || 1, opts = [[t.x, t.y + h], [t.x - 1, t.y + h], [t.x + 1, t.y + h], [t.x - 1, t.y], [t.x + 1, t.y], [t.x, t.y - 1]];
    for (const [x, y] of opts) if (B.canStand(u, x, y) && !B.occupant(x, y)) { u.x = x; u.y = y; u.startCell = [x, y]; break; }
    if (!sh.guard && !t.pass.includes("body:shadow-victim")) t.pass.push("body:shadow-victim");
  };
  /* ===== 4 этаж — Башня: новые монстры 9–6 класса (18.11; числа — черновик) ===== */
  Object.assign(D.essCd, { "creeping-vine": 3, "candle-stub": 2, "dust-moth": 3, "wall-bug": 3, harpy: 3, gargoyle: 3, "centaur-raider": 2, flytrap: 3, "living-tome": 3, "empty-armor": 4, "sand-sentinel": 99,
    "elder-harpy": 3, "gargoyle-guard": 3, "centaur-knight": 3, "mech-horse": 3, "siren-flower": 3, "glass-golem": 3, "elder-gargoyle": 3, "steam-bull": 2, "treant-warden": 3, "centaur-chief": 5, sphinx: 4 });
  Object.assign(D.monTune, { "creeping-vine": { role: "brute", focus: ["nearest"], noFlee: true, hide: true, still: true }, "candle-stub": { role: "skirmisher", focus: ["nearest"] }, "dust-moth": { role: "skirmisher", focus: ["weak", "nearest"] },
    "wall-bug": { role: "brute", focus: ["nearest"] }, harpy: { role: "skirmisher", focus: ["weak", "nearest"] }, gargoyle: { role: "brute", focus: ["nearest"], noFlee: true, hide: true, still: true },
    "centaur-raider": { role: "ranged", keep: 3, kite: true, focus: ["weak", "nearest"] }, flytrap: { role: "guardian", leash: 0, focus: ["nearest"], noFlee: true }, "living-tome": { role: "ranged", keep: 2, focus: ["weak"] },
    "empty-armor": { role: "brute", focus: ["nearest"], noFlee: true }, "sand-sentinel": { role: "brute", focus: ["nearest"], noFlee: true }, "elder-harpy": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true },
    "gargoyle-guard": { role: "brute", focus: ["attacker", "nearest"], noFlee: true }, "centaur-knight": { role: "brute", focus: ["nearest"], noFlee: true }, "mech-horse": { role: "brute", focus: ["weak", "nearest"], noFlee: true },
    "siren-flower": { role: "guardian", leash: 0, focus: ["nearest"], noFlee: true }, "glass-golem": { role: "brute", focus: ["nearest"], noFlee: true }, "elder-gargoyle": { role: "brute", focus: ["nearest"], noFlee: true },
    "steam-bull": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "treant-warden": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "centaur-chief": { role: "ranged", keep: 3, kite: true, focus: ["weak"], noFlee: true },
    sphinx: { role: "brute", focus: ["nearest"], noFlee: true } });
  Object.assign(D.status, {
    platedrop: { name: "Сброс пластин", good: true, ico: '<path d="M6 4h12v6l-6 10-6-10z"/>', desc: "Защита +3, Уворот −2." },
    waystand: { name: "Страж на пути", good: true, ico: '<path d="M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6z"/>', desc: "Защита +2, пока рядом стоит страж." },
    stoning: { name: "Каменеет", ico: '<rect x="6" y="6" width="12" height="12" rx="2"/>', desc: "Скорость 0. Ещё один взгляд — окаменеет." },
    petrified: { name: "Окаменел", ico: '<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M5 12h14M12 5v14"/>', desc: "Не действует; физический урон по нему вдвое меньше." },
    pollen: { name: "Зачарован пыльцой", ico: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>', desc: "В начале своего хода идёт к цветку на 2 клетки и теряет действие." },
    steam: { name: "Давление пара", good: true, ico: '<path d="M8 20c-2-3 2-4 0-7M12 20c-2-3 2-4 0-7M16 20c-2-3 2-4 0-7"/>', desc: "Каждое давление — +1 к урону атак." } });
  const f4has = (u, id) => (u.pass || []).includes(id);
  const nearWall = u => footprint(u).some(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => { if (footprint(u).some(([fx, fy]) => fx === x + dx && fy === y + dy)) return false; if (!B.inB(x + dx, y + dy)) return true; const t = B.tinfo(x + dx, y + dy); return !!(t && (t.obstacle || t.block)); }));
  const stepsToward = async (t, to, n) => { let moved = 0;
    for (let i = 0; i < n && dist(t, to) > 1; i++) { const dx = Math.sign(to.x - t.x), dy = Math.sign(to.y - t.y); let done = false;
      for (const [a, b] of [[dx, dy], [dx, 0], [0, dy]].filter(([a, b]) => a || b)) { const nx = t.x + a, ny = t.y + b; if (B.canStand(t, nx, ny)) { const from = [t.x, t.y]; t.x = nx; t.y = ny; moved++; const g = ui(); if (g) await g.animMove(t, from, [nx, ny]); B.breakGrapples(t); await B.terrainEnter(t); done = true; break; } }
      if (!done || !alive(t) || t.down) break; }
    return moved; };
  B.f4Steps = stepsToward;
  // конус: клетки в r от u в сторону цели (ширина растёт с расстоянием)
  const coneCells = (u, tx, ty, r) => { const [cx, cy] = [u.x + ((u.w || 1) - 1) / 2, u.y + ((u.h || 1) - 1) / 2], vx = Math.sign(tx - cx), vy = Math.sign(ty - cy), out = [];
    if (!vx && !vy) return out; const len = Math.hypot(vx, vy);
    for (const [x, y] of B.cellsWithin(u, r)) { if (footprint(u).some(([a, b]) => a === x && b === y)) continue; const dx = x - cx, dy = y - cy, along = (dx * vx + dy * vy) / len, side = Math.abs(dx * vy - dy * vx) / len; if (along > 0 && side <= along * 0.75 + 0.01) out.push([x, y]); }
    return out; };
  B.coneCells = coneCells;
  const coneSpec = (u, name, r) => ({ type: "cell", prompt: `${name}: в какую сторону (конус ${r} клетки)`, cells: B.cellsWithin(u, 1).filter(([x, y]) => !footprint(u).some(([a, b]) => a === x && b === y)), kind: "area" });
  const coneFoes = (u, c, r) => { const cells = coneCells(u, c[0], c[1], r); return live().filter(o => alive(o) && !o.down && !o.isObj && o.side !== u.side && crIn(o, cells)); };
  const bestCone = (u, r) => { let best = null; for (const c of B.cellsWithin(u, 1)) { const n = coneFoes(u, c, r).length, bad = live().filter(o => o.side === u.side && o !== u && crIn(o, coneCells(u, c[0], c[1], r))).length; if (n && (!best || n - bad > best.n)) best = { cell: c, n: n - bad }; } return best && best.n > 0 ? best : null; };
  const onceO = (o, k) => { if (!o || o[k]) return false; o[k] = true; return true; };

  /* Ползучая лоза */
  P["creeping-vine"] = { async reactEnter(u, t) { if (!alive(u) || u.down || t.side === u.side || !B.S || u.vineRound === B.S.round || has(t, "restrained")) return; u.vineRound = B.S.round;
      const sv = await save(t, "str", dcOf(u, "str"), "Цепкие побеги", [], u); if (!sv.ok) { addStatus(t, "restrained", { k: 1, when: "end" }); fx(t, "опутан", "bad"); log(`${t.name}: побеги лозы цепляются за ноги.`, "bad"); } } };
  A["creeping-vine"] = { time: "action", tgt(u) { return specUnit(u, "Оплести: цель в 2 клетках", foesIn(u, 2), B.cellsWithin(u, 2)); }, can(u) { return foesIn(u, 2).length ? true : "нет цели в 2 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "str", dcOf(u, u.side === "hero" ? "dex" : "str"), "Оплести", [], u);
      if (!sv.ok && alive(t)) { addStatus(t, "restrained", { k: Infinity, data: durEnd(t, 1) }); await stepsToward(t, u, 1); fx(t, "оплетён", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 2).filter(t => !has(t, "restrained")); return ts.length ? { unit: ts[0], score: 8 } : null; } };
  /* Свечной огарок */
  P["candle-stub"] = { turnStart(u) { if (!has(u, "lit")) addStatus(u, "lit", { k: Infinity }); }, dmgBonusVs(u, { o }) { return o && o.ctx && onceO(o, "candleFire") ? 1 : 0; } };
  P["body:candle-stub"] = { resist(u, { dt }) { return dt === "fire"; } };
  A["candle-stub"] = { time: "action", tgt(u) { return specUnit(u, "Капля воска: цель в 4 клетках", foesIn(u, 4), B.cellsWithin(u, 4)); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "dex"), "Капля воска", [], u);
      if (!sv.ok && alive(t)) { addStatus(t, "slowed", { k: Infinity, data: { add: -2, ...durEnd(t, 1) } }); fx(t, "в воске", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => !has(t, "slowed")); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  /* Пыльная моль */
  P["dust-moth"] = { attackMods(u, ctx) { const t = ctx.tgt; if (t && (has(t, "burning") || (B.S && B.S.dark && B.lightAt(t.x, t.y)))) ctx.mods.push({ l: "Тянется к огню", v: 2 }); } };
  A["dust-moth"] = { time: "bonus", tgt() { return { type: "self" }; },
    can(u) { if (u.side === "mon") return B.S.torch && B.heroes().some(h => alive(h) && dist(h, u) <= 1) ? true : "рядом нет света"; return [u, ...alliesOf(u).filter(a => dist(a, u) <= 1)].some(a => has(a, "burning")) || B.cellsWithin(u, 1).some(([x, y]) => B.terrain(x, y) === "fire") ? true : "рядом нет огня"; },
    async run(u, pk, ctl) { ctl.commit();
      if (u.side === "mon") { B.S.torch = false; B.S.torchLeft = 0; B.S.torchFixed = false; log(`${u.name} гасит свет: тьма.`, "bad"); fx(u, "тьма", "bad"); ui() && ui().refresh(); return true; }
      for (const a of [u, ...alliesOf(u).filter(a => dist(a, u) <= 1)]) removeStatus(a, "burning");
      for (const [x, y] of B.cellsWithin(u, 1)) if (B.terrain(x, y) === "fire") B.S.cells[y][x] = null; fx(u, "огонь погас", "good"); ui() && ui().refresh(); return true; },
    ai(u) { return u.side === "mon" && B.S.torch && B.S.dark && B.heroes().some(h => alive(h) && dist(h, u) <= 1) ? { score: 9 } : null; } };
  /* Каменный клоп */
  P["wall-bug"] = { protBonus: 2 };
  { const prev = B.protAura; B.protAura = t => (prev ? prev(t) : 0) + (f4has(t, "wall-bug") && nearWall(t) ? 2 : 0); }
  const leapTargets = (u, r) => foesIn(u, r).filter(t => B.freeCellsNear(t, 1, u).some(c => distCell(u, c[0], c[1]) <= r));
  A["wall-bug"] = { time: "action", tgt(u) { return specUnit(u, "Выстрелить из щели: цель в 4 клетках", leapTargets(u, 4), B.cellsWithin(u, 4)); },
    can(u) { if (!nearWall(u)) return "нужно стоять у стены или препятствия"; const a = atkFor(u, "melee"); if (!a) return "нужна атака ближнего боя"; return leapTargets(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false; const c = B.freeCellsNear(t, 1, u).sort((p, q) => distCell(u, p[0], p[1]) - distCell(u, q[0], q[1]))[0]; if (!c) return false;
      await B.teleport(u, c[0], c[1]); fx(u, "из щели", "good"); const r = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) ctl.commit(); return true; },
    ai(u) { if (!nearWall(u)) return null; const ts = leapTargets(u, 4).filter(t => dist(u, t) > 1); return ts.length ? { unit: ts[0], score: 9 } : null; } };
  /* Гарпия */
  P.harpy = { noProvoke(u) { return !!(u.t && u.t.meleeAttacked); } };          // «Удар на взлёте» (19.11, автор: эффект прежний, название новое)
  A.harpy = { time: "action", tgt(u) { return coneSpec(u, "Перья-лезвия", 3); }, can(u) { return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Перья-лезвия");
      for (const t of ts) await saveDmg(u, t, "dex", dcOf(u, "dex"), [2, 4, u.side === "hero" ? 0 : 1], "slash", "Перья-лезвия", ["splash"]); return true; },
    ai(u) { const b = bestCone(u, 3); return b && (b.n >= 2 || Math.random() < .3) ? { cell: b.cell, score: 5 + b.n * 3 } : null; } };
  /* Гаргулья и гаргулья-страж: каменная кожа */
  const stoneSkin = { dmgFlat(u, { dt, v }) { if (!(v > 0)) return 0; if (dt === "bludgeon") return 2; return ["slash", "pierce", "pierce"].includes(dt) ? -Math.min(2, v) : 0; } };
  P.gargoyle = stoneSkin; P["body:gargoyle-guard"] = stoneSkin;
  const dropTargets = (u, r) => foesIn(u, r).filter(t => B.freeCellsNear(t, 1, u).length);
  A.gargoyle = { time: "action", tgt(u) { return specUnit(u, "Падение камнем: цель в 3 клетках", dropTargets(u, 3), B.cellsWithin(u, 3)); },
    can(u) { const a = atkFor(u, "melee"); if (!a) return "нужна атака ближнего боя"; return dropTargets(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false; if (dist(u, t) > 1) { const c = B.freeCellsNear(t, 1, u).sort((p, q) => distCell(u, p[0], p[1]) - distCell(u, q[0], q[1]))[0]; if (!c) return false; await B.teleport(u, c[0], c[1]); }
      const r = await B.doAttack(u, t, a, { extra: [{ n: 1, s: 8, b: 0, dt: "bludgeon", label: "Падение камнем", critDouble: true }], onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); }, rider: async res => {
        const tt = res.tgt; if (!alive(tt) || tt.down) return; const sv = await save(tt, "str", dcOf(u, "str"), "Падение камнем", [], u); if (!sv.ok) { addStatus(tt, "prone", { k: Infinity }); fx(tt, "сбит с ног", "bad"); } } });
      return !(r && r.cancelled); },
    ai(u) { const ts = dropTargets(u, 3); return ts.length ? { unit: ts[0], score: 9 } : null; } };
  /* Кентавр-разбойник */
  P["centaur-raider"] = { dmgBonusVs(u, { o }) { const a = o && o.ctx && o.ctx.atk; return a && a.kind === "ranged" && (u.t && (u.t.moved || 0) >= 2) && onceO(o, "raiderRide") ? 2 : 0; } };
  A["centaur-raider"] = { time: "action",
    tgt(u) { const a = atkFor(u, "ranged"); return specUnit(u, "Залп на отходе: в кого стрелять (сначала отход на 3 клетки)", a ? B.attackTargets(u, a).filter(t => t.side !== u.side) : [], a ? B.rangeCells(u, a) : []); },
    can(u) { const a = atkFor(u, "ranged"); if (!a) return "нужен лук и стрелы"; return B.attackTargets(u, a).some(t => t.side !== u.side) ? true : "нет целей"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "ranged"); if (!t || !a) return false;
      const map = B.pathMap(u, 3, {}), cands = [...map.values()].filter(v => v.cost <= 3 && B.canStand(u, v.x, v.y)), es = enemiesOf(u).filter(e => alive(e) && !e.down);
      const far = v => Math.min(99, ...es.map(e => dist(e, { ...u, x: v.x, y: v.y, id: u.id }))); cands.sort((p, q) => far(q) - far(p));
      const dest = cands[0]; if (dest && (dest.x !== u.x || dest.y !== u.y)) { const mv = await B.moveAlong(u, B.pathTo(map, dest.x, dest.y), { noProvoke: true }); if (u.t) u.t.moved = (u.t.moved || 0) + (mv ? mv.spent : 0); }
      if (!alive(u) || u.down || !alive(t)) { ctl.commit(); return true; }
      const r = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) ctl.commit(); return true; },
    ai(u) { const a = atkFor(u, "ranged"); if (!a) return null; const near = enemiesOf(u).some(e => alive(e) && !e.down && dist(e, u) <= 1), ts = B.attackTargets(u, a).filter(t => t.side !== u.side); return near && ts.length ? { unit: ts[0], score: 12 } : null; } };
  /* Гигантская мухоловка */
  P.flytrap = { dmgBonusVs(u, { tgt, o }) { const g = tgt && has(tgt, "grappled"); return g && g.data && g.data.by === u.id && o && o.ctx && onceO(o, "flytrapSap") ? roll(1, 6).total : 0; } };
  P["body:flytrap"] = { immune(u, { id }) { return id === "prone"; },
    afterAttack(u, ctx) { const r = ctx.res, t = ctx.tgt; if (r && r.hit && t && alive(t) && !t.down && ctx.atk && /Пасть/.test(ctx.atk.n) && !has(t, "grappled")) { addStatus(t, "grappled", { k: Infinity, data: { by: u.id } }); fx(t, "схвачен пастью", "bad"); } },
    async turnStartAsync(u) { for (const t of live().filter(o => alive(o) && o.side !== u.side)) { const g = has(t, "grappled"); if (g && g.data && g.data.by === u.id) { if (dist(t, u) > 2) { removeStatus(t, "grappled"); continue; } await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "acid", label: "Пищеварительный сок" }], { src: u }); } } } };
  A.flytrap = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 3).length ? true : "нет врагов в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); ui() && ui().banner("Сладкий нектар"); const ts = foesIn(u, 3).filter(t => dist(t, u) > 1);
      for (const t of ts) { const sv = await save(t, "wis", dcOf(u, u.side === "hero" ? "cha" : "con"), "Сладкий нектар", [], u); if (!sv.ok && alive(t) && !t.down) { const n = await stepsToward(t, u, 2); if (n) fx(t, "тянется к нектару", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 3).filter(t => dist(t, u) > 1).length; return n ? { score: 6 + n * 2 } : null; } };
  /* Живой фолиант */
  P["living-tome"] = { saveMods(u, ctx) { if (ctx && (ctx.abil === "int" || ctx.abil === "wis")) ctx.mods.push({ l: "Начитанный", v: 2 }); } };
  P["body:living-tome"] = { vulnerable(u, { dt }) { return dt === "fire"; } };
  A["living-tome"] = { time: "action", tgt(u) { const ts = foesIn(u, 3); return { type: "units", prompt: "Бумажный вихрь: до 3 врагов в 3 клетках", units: ts.map(x => x.id), cells: B.cellsWithin(u, 3), min: 1, max: 3, kind: "attack" }; },
    can(u) { return foesIn(u, 3).length ? true : "нет врагов в 3 клетках"; },
    async run(u, pk, ctl) { const ts = (pk.units || []).filter(x => alive(x) && !x.down).slice(0, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Бумажный вихрь");
      for (const t of ts) { const sv = await save(t, "dex", dcOf(u, "int"), "Бумажный вихрь", [], u); if (!sv.ok && alive(t)) await B.applyDamage(u, t, [{ v: roll(1, 6).total + amod(u.abil.int), dt: "slash", label: "Бумажный вихрь" }], { src: u }); } return true; },
    ai(u) { const ts = foesIn(u, 3); return ts.length >= 2 ? { units: ts.slice(0, 3), score: 6 + ts.length * 2 } : null; } };
  /* Пустой доспех */
  P["empty-armor"] = { critGuard(u) { if (u.armorCritUsed) return false; u.armorCritUsed = true; log(`${u.name}: удар проходит сквозь пустоту — не критический.`, "good"); fx(u, "никого внутри", "good"); return true; },
    immune(u, { id }) { return id === "poisoned"; }, dmgFlat(u, { dt, v }) { return dt === "poison" ? -v : 0; }, acBonus(u) { return has(u, "platedrop") ? -2 : 0; } };
  A["empty-armor"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return has(u, "platedrop") ? "пластины уже сброшены" : true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "platedrop", { k: Infinity, data: { prot: 3, ...durEnd(u, 2) } }); fx(u, "сброс пластин", "good"); log(`${u.name} сбрасывает пластины: Защита +3, Уворот −2.`, "skill"); return true; },
    ai(u) { return !has(u, "platedrop") && enemiesOf(u).some(e => alive(e) && !e.down && dist(e, u) <= 1) ? { score: 4 } : null; } };
  /* Песочный часовой */
  P["sand-sentinel"] = { onDamaged(u, { src, o }) { if (!src || src.side === u.side || !o || !o.ctx || !o.ctx.melee) return; addStatus(src, "slowed", { k: 1, when: "end", data: { add: -1 } }); fx(src, "песок в шестернях", "bad"); },
    turnStart(u) { if (!B.S) return; (u.hpLog ||= []).push({ r: B.S.round, hp: u.hp }); if (u.hpLog.length > 3) u.hpLog.shift(); } };
  A["sand-sentinel"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { const h = (u.hpLog || []).find(x => x.r === B.S.round - 1) || (u.hpLog || [])[0]; return h && h.hp > u.hp ? true : "за раунд ОЗ не терял"; },
    async run(u, pk, ctl) { const h = (u.hpLog || []).find(x => x.r === B.S.round - 1) || (u.hpLog || [])[0]; if (!h || h.hp <= u.hp) return false; ctl.commit(); const n = h.hp - u.hp; B.heal(u, n, u); fx(u, `часы перевёрнуты +${n}`, "good"); log(`${u.name} переворачивает часы: +${n} ОЗ.`, "skill"); return true; },
    ai(u) { const h = (u.hpLog || []).find(x => x.r === B.S.round - 1) || (u.hpLog || [])[0]; return h && h.hp - u.hp >= Math.max(6, u.maxHp * 0.2) ? { score: 9 } : null; } };
  /* Древняя гарпия */
  P["elder-harpy"] = { attackMods(u, ctx) { if (ctx.tgt && (has(ctx.tgt, "prone") || has(ctx.tgt, "restrained")) && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "slash", label: "Когти над павшим" }); } };          // 19.11 (автор): эффект прежний, название новое
  A["elder-harpy"] = { time: "action", tgt(u) { return specUnit(u, "Сорвать с места: цель в 4 клетках", dropTargets(u, 4), B.cellsWithin(u, 4)); }, can(u) { return dropTargets(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); if (dist(u, t) > 1) { const c = B.freeCellsNear(t, 1, u).sort((p, q) => distCell(u, p[0], p[1]) - distCell(u, q[0], q[1]))[0]; if (c) await B.teleport(u, c[0], c[1]); }
      const sv = await save(t, "str", dcOf(u, "dex"), "Сорвать с места", [], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(2, 6).total, dt: "bludgeon", label: "Сорвать с места" }], { src: u }); if (alive(t) && !t.down) { await B.push(t, u.x, u.y, 1); addStatus(t, "prone", { k: Infinity }); fx(t, "сброшен", "bad"); } } return true; },
    ai(u) { const ts = dropTargets(u, 4).filter(t => !has(t, "prone")); return ts.length ? { unit: ts[0], score: 10 } : null; } };
  /* Гаргулья-страж */
  P["gargoyle-guard"] = { guardAura(a, { att, tgt, ctx }) { if (a !== tgt && a.side === tgt.side && alive(a) && !a.down && dist(a, tgt) <= 1) ctx.mods.push({ l: "Хранитель порога", v: -2 }); } };
  A["gargoyle-guard"] = { time: "bonus", tgt(u) { const al = alliesOf(u).filter(a => alive(a) && !a.down && dist(a, u) <= 3 && a !== u); return specUnit(u, "Встать на пути: к какому союзнику", al, B.cellsWithin(u, 3), "heal"); },
    can(u) { return alliesOf(u).some(a => alive(a) && !a.down && a !== u && dist(a, u) <= 3) ? true : "нет союзника в 3 клетках"; },
    async run(u, pk, ctl) { const a = pk.unit; if (!a) return false; ctl.commit(); if (dist(u, a) > 1) { const c = B.freeCellsNear(a, 1, u).sort((p, q) => distCell(u, p[0], p[1]) - distCell(u, q[0], q[1]))[0]; if (c) await B.teleport(u, c[0], c[1]); }
      addStatus(a, "waystand", { k: Infinity, data: { prot: 2, endAtStartOf: u.id } }); fx(a, "под защитой", "good"); log(`${u.name} встаёт рядом с ${a.name}.`, "skill"); return true; },
    ai(u) { const al = alliesOf(u).filter(a => alive(a) && !a.down && a !== u && dist(a, u) <= 3 && a.hp < a.maxHp * 0.6); return al.length ? { unit: al[0], score: 6 } : null; } };
  /* Кентавр-рыцарь */
  const lanceOf = u => { const ls = B.attacksOf(u).filter(a => a.kind === "melee" && !a.offhand && (u.side === "mon" ? /Копь/.test(a.n) : a.w && /spear|pike/.test(a.w.id || ""))); return ls[0] || null; };
  const lanceLine = (u, t) => { const dx = Math.sign(t.x - u.x), dy = Math.sign(t.y - u.y); for (const [x, y] of footprint(t)) { const o = B.occupant(x + dx, y + dy); if (o && o !== t && o.side !== u.side && alive(o) && !o.down) return o; } return null; };
  P["centaur-knight"] = {};
  A["centaur-knight"] = { time: "action", tgt(u) { const a = lanceOf(u); return specUnit(u, "Пронзающий удар: первая цель на линии", a ? B.attackTargets(u, a).filter(t => t.side !== u.side) : [], B.cellsWithin(u, 3)); },
    can(u) { const a = lanceOf(u); if (!a) return "нужно копьё или пика"; return B.attackTargets(u, a).some(t => t.side !== u.side) ? true : "нет цели"; },
    async run(u, pk, ctl) { const t = pk.unit, a = lanceOf(u); if (!t || !a) return false; const t2 = lanceLine(u, t);
      const r = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) return false;
      if (t2 && alive(t2) && !t2.down) await B.doAttack(u, t2, { ...a, dmgMult: 0.5 }, { free: true }); return true; },
    ai(u) { const a = lanceOf(u); if (!a) return null; const ts = B.attackTargets(u, a).filter(t => t.side !== u.side && lanceLine(u, t)); return ts.length ? { unit: ts[0], score: 12 } : null; } };
  /* Механический конь */
  P["mech-horse"] = { acBonus(u, ctx) { if (ctx && ctx.o && ctx.o.reaction && ctx.dis) ctx.dis.push("заводной бег"); return 0; } };
  P["body:mech-horse"] = { vulnerable(u, { dt }) { return dt === "lightning"; } };
  const backFoes = u => enemiesOf(u).filter(t => alive(t) && !t.down && B.shadowBack(t, u));
  A["mech-horse"] = { time: "action", tgt(u) { return specUnit(u, "Удар копытами назад: цель за спиной", backFoes(u), B.cellsWithin(u, 1)); }, can(u) { return backFoes(u).length ? true : "за спиной никого"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await saveDmg(u, t, "dex", dcOf(u, "str"), [2, 8, amod(u.abil.str)], "bludgeon", "Удар копытами назад");
      if (!sv.ok && alive(t) && !t.down) await B.push(t, u.x, u.y, 2); return true; },
    ai(u) { const ts = backFoes(u); return ts.length ? { unit: ts[0], score: 11 } : null; } };
  /* Цветок-сирена */
  P["siren-flower"] = { foeSaveAura(e, { u, abil, ctx }) { if (abil === "wis" && alive(e) && !e.down && dist(e, u) <= 2) ctx.mods.push({ l: "Сладкий аромат", v: -2 }); } };
  P["body:siren-flower"] = { immune(u, { id }) { return id === "prone"; }, vulnerable(u, { dt }) { return dt === "fire"; } };
  P["body:pollen-charmed"] = { async turnStartAsync(u) { const st = has(u, "pollen"); if (!st) { u.pass = u.pass.filter(p => p !== "body:pollen-charmed"); return; } const src = B.byId(st.data.by);
      removeStatus(u, "pollen"); u.pass = u.pass.filter(p => p !== "body:pollen-charmed"); if (src && alive(src)) await stepsToward(u, src, 2); if (u.t) u.t.action = 0; fx(u, "пыльца: идёт к цветку", "bad"); log(`${u.name} зачарован пыльцой и бредёт к цветку.`, "bad"); } };
  A["siren-flower"] = { time: "action", tgt(u) { return specUnit(u, "Песнь пыльцы: цель в 4 клетках", foesIn(u, 4), B.cellsWithin(u, 4)); }, can(u) { return foesIn(u, 4).length ? true : "нет цели в 4 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "wis", dcOf(u, "cha"), "Песнь пыльцы", [], u);
      if (!sv.ok && alive(t)) { addStatus(t, "pollen", { k: Infinity, data: { by: u.id } }); if (!t.pass.includes("body:pollen-charmed")) t.pass.push("body:pollen-charmed"); fx(t, "зачарован", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 4).filter(t => !has(t, "pollen") && dist(t, u) > 1); return ts.length ? { unit: ts[0], score: 9 } : null; } };
  /* Стеклянный голем */
  P["glass-golem"] = { onDamaged(u, { src, o }) { if (!src || src.side === u.side || !o || !o.ctx || !o.ctx.melee || !alive(src)) return; B.applyDamage(u, src, [{ v: roll(1, 6).total, dt: "slash", label: "Режущие осколки" }], { src: u, pure: true }); } };
  P["body:glass-golem"] = { vulnerable(u, { dt }) { return dt === "bludgeon"; } };
  A["glass-golem"] = { time: "action", tgt(u) { return coneSpec(u, "Преломить свет", 3); }, can(u) { return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Преломить свет");
      for (const t of ts) { const sv = await save(t, "con", dcOf(u, "cha"), "Преломить свет", [], u); if (!sv.ok && alive(t)) { addStatus(t, "blinded", { k: 1, when: "end" }); fx(t, "ослеплён", "bad"); } } return true; },
    ai(u) { const b = bestCone(u, 3); return b ? { cell: b.cell, score: 6 + b.n * 3 } : null; } };
  /* Древняя гаргулья */
  P["elder-gargoyle"] = { immune(u, { id }) { return id === "frightened" || id === "charmed" || id === "pollen"; }, saveMods(u, ctx) { if (ctx && ctx.abil === "con") (ctx.adv ||= []).push("Вековой камень"); } };
  A["elder-gargoyle"] = { time: "action", tgt(u) { return specUnit(u, "Окаменяющий взгляд: цель в 6 клетках", foesIn(u, 6), B.cellsWithin(u, 6)); }, can(u) { return foesIn(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "con", dcOf(u, "wis"), "Окаменяющий взгляд", [], u); if (sv.ok || !alive(t)) return true;
      if (has(t, "stoning")) { removeStatus(t, "stoning"); addStatus(t, "petrified", { k: 2 }); addStatus(t, "paralyzed", { k: 2 }); fx(t, "окаменел", "bad"); log(`${t.name} обращается в камень!`, "bad"); }
      else { addStatus(t, "stoning", { k: Infinity, data: durEnd(t, 1) }); addStatus(t, "slowed", { k: Infinity, data: { mult: 0, ...durEnd(t, 1) } }); fx(t, "каменеет", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 6).filter(t => !has(t, "petrified")).sort((a, b) => (has(b, "stoning") ? 1 : 0) - (has(a, "stoning") ? 1 : 0)); return ts.length ? { unit: ts[0], score: has(ts[0], "stoning") ? 14 : 9 } : null; } };
  /* Паровой бык */
  const steamOf = u => { const s = has(u, "steam"); return s ? s.data.n || 0 : 0; };
  const setSteam = (u, n) => { removeStatus(u, "steam"); if (n > 0) addStatus(u, "steam", { k: Infinity, data: { n } }); };
  P["steam-bull"] = { turnStart(u) { setSteam(u, Math.min(3, steamOf(u) + 1)); }, dmgBonusVs(u, { o }) { return o && o.ctx && onceO(o, "steamDmg") ? steamOf(u) : 0; } };
  P["body:steam-bull"] = { vulnerable(u, { dt }) { return dt === "lightning"; } };
  B.steamOf = steamOf;
  A["steam-bull"] = { time: "action", tgt(u) { return coneSpec(u, "Выпуск пара", 3); }, can(u) { if (!steamOf(u)) return "нет давления"; return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell, n = steamOf(u); if (!c || !n) return false; const ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); setSteam(u, 0); ui() && ui().banner(`Выпуск пара (${n})`);
      for (const t of ts) await saveDmg(u, t, "con", dcOf(u, "con"), [n, 6], "fire", "Выпуск пара", ["splash"]); return true; },
    ai(u) { const n = steamOf(u); if (n < 2) return null; const b = bestCone(u, 3); return b && (b.n >= 2 || n >= 3) ? { cell: b.cell, score: 5 + b.n * n * 1.5 } : null; } };
  /* Древень-страж */
  P["treant-warden"] = { dmgFlat(u, { dt, v }) { if (dt === "fire" && v > 0 && B.S) u.sapBurn = B.S.round; return 0; },
    turnStart(u) { const still = !u.lastMoved; u.lastMoved = false; if (!alive(u) || u.down || u.hp >= u.maxHp || !still || (u.sapBurn != null && B.S.round - u.sapBurn <= 1)) return; B.heal(u, 5, u); fx(u, "+5 сок жизни", "good"); },
    onMoveStep(u) { u.lastMoved = true; } };
  P["body:treant-warden"] = { vulnerable(u, { dt }) { return dt === "fire"; } };
  A["treant-warden"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Корни из-под земли: центр области 3×3", cells: B.cellsWithin(u, 5).filter(([x, y]) => B.inB(x, y)), kind: "attack", radius: 1 }; }, can(u) { return foesIn(u, 6).length ? true : "нет врагов рядом"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); ui() && ui().banner("Корни из-под земли"); const cells = crBox(c[0], c[1], 1);
      for (const o of live().filter(o => alive(o) && !o.isObj && o.side !== u.side && !o.down && crIn(o, cells))) { const sv = await saveDmg(u, o, "str", dcOf(u, "wis"), [2, 6], "bludgeon", "Корни из-под земли", ["splash"]); if (!sv.ok && alive(o) && !o.down) { addStatus(o, "restrained", { k: 1, when: "end" }); fx(o, "опутан корнями", "bad"); } } return true; },
    ai(u) { const b = crBestBox(u, 5, 1, 1); return b ? { cell: b.cell, score: 6 + b.sc * 3 } : null; } };
  /* Кентавр-вождь */
  P["centaur-chief"] = { attackAura(a, { att, ctx }) { if (a !== att && alive(a) && !a.down && dist(a, att) <= 3 && ctx.atk && ctx.atk.kind === "ranged") { ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; ctx.notes.push("знамя табуна +2"); } } };
  const volleyAllies = u => [u, ...alliesOf(u).filter(a => a !== u && alive(a) && !a.down && dist(a, u) <= 6)].filter(a => atkFor(a, "ranged"));
  A["centaur-chief"] = { time: "action", tgt(u) { const a = atkFor(u, "ranged"); return specUnit(u, "Залп табуна: цель", a ? B.attackTargets(u, a).filter(t => t.side !== u.side) : foesIn(u, 12), B.cellsWithin(u, 12)); },
    can(u) { return volleyAllies(u).length ? (foesIn(u, 12).length ? true : "нет цели") : "ни у кого нет дальней атаки"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); ui() && ui().banner("Залп табуна!");
      for (const a of volleyAllies(u)) { if (!alive(t) || t.down) break; const at = atkFor(a, "ranged"); if (!at || !B.attackTargets(a, at).includes(t)) continue; await B.doAttack(a, t, at, { free: true }); } return true; },
    ai(u) { const n = volleyAllies(u).length; if (n < 2) return null; const a = atkFor(u, "ranged"), ts = a ? B.attackTargets(u, a).filter(t => t.side !== u.side) : []; return ts.length ? { unit: ts.sort((p, q) => p.hp - q.hp)[0], score: 6 + n * 4 } : null; } };
  /* Сфинкс-привратник */
  P.sphinx = {};
  A.sphinx = { time: "action", tgt() { return { type: "none" }; }, can(u) { return foesIn(u, 3).length || enemiesOf(u).some(e => alive(e) && has(e, "hidden") && dist(e, u) <= 3) ? true : "никого в 3 клетках"; },
    async run(u, pk, ctl) { ctl.commit(); ui() && ui().banner("Рык истины");
      for (const e of enemiesOf(u).filter(e => alive(e) && dist(e, u) <= 3)) { if (has(e, "hidden")) { removeStatus(e, "hidden"); fx(e, "раскрыт", "bad"); } }
      for (const t of foesIn(u, 3)) { const sv = await save(t, "wis", dcOf(u, "wis"), "Рык истины", [], u); if (!sv.ok && alive(t)) { addStatus(t, "frightened", { k: Infinity, data: { by: u.id, ...durEnd(t, 1) } }); fx(t, "испуган", "bad"); } } return true; },
    ai(u) { const n = foesIn(u, 3).length; return n >= 2 ? { score: 6 + n * 3 } : null; } };
  // Загадка сфинкса — в начале боя (зовётся из preStart): бросок за героя с лучшим Интеллектом.
  B.sphinxRiddle = S => { const sx = B.mons().find(m => m.ref === "sphinx" && alive(m)); if (!sx || S.riddleDone) return; S.riddleDone = true;
    const hs = B.heroes().filter(h => alive(h) && !h.down); if (!hs.length) return; const h = hs.slice().sort((a, b) => b.abil.int - a.abil.int)[0];
    const bonus = h.hero && typeof hasEssence === "function" && hasEssence(h.hero, "sphinx") ? 2 : 0, d = roll(1, 20).total, tot = d + amod(h.abil.int) + bonus, ok = tot >= 16;
    if (ok) { sx.hp = Math.max(1, Math.round(sx.maxHp * 0.75)); log(`Загадка сфинкса: ${h.name} отгадывает (${tot} против 16). Сфинкс ранен.`, "good"); }
    else { for (const x of hs) x.riddleDis = true; log(`Загадка сфинкса: ${h.name} не отгадывает (${tot} против 16). Первая атака каждого героя — с помехой.`, "bad"); }
    S.riddle = { hero: h.name, total: tot, ok }; };
  /* ===== Башня, 27.11: ещё 9–6 класс и пугало-голем (автор одобрил; числа — черновик) ===== */
  Object.assign(D.essCd, { "ink-blot": 3, "living-broom": 2, "stone-chick": 3, "failed-apprentice": 2, "spire-griffon": 4, "hearth-spirit": 4, "scarecrow-golem": 3, "tower-warden": 4, "spire-wyvern": 3, puppeteer: 4 });
  Object.assign(D.monTune, { "ink-blot": { role: "ranged", keep: 2, focus: ["nearest"] }, "living-broom": { role: "skirmisher", focus: ["nearest"] }, "stone-chick": { role: "brute", focus: ["nearest"] },
    "failed-apprentice": { role: "ranged", keep: 3, focus: ["weak", "nearest"] }, "spire-griffon": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true }, "hearth-spirit": { role: "brute", focus: ["cluster", "nearest"], noFlee: true },
    "scarecrow-golem": { role: "brute", focus: ["nearest"], noFlee: true }, "tower-warden": { role: "ranged", keep: 3, focus: ["weak"], noFlee: true }, "spire-wyvern": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true },
    puppeteer: { role: "secondLine", focus: ["weak", "nearest"], noFlee: true }, marionette: { role: "brute", focus: ["nearest"], noFlee: true } });
  Object.assign(D.status, {
    inked: { name: "В чернилах", ico: '<path d="M12 4c3 4 5 7 5 10a5 5 0 01-10 0c0-3 2-6 5-10z"/><path d="M4 20h16"/>', desc: "Обзор −1 клетка." },
    noreact: { name: "Сбит с толку", ico: '<path d="M6 6l12 12M18 6L6 18"/>', desc: "Нет реакции до своего хода." },
    stonefright: { name: "Окаменел от испуга", good: true, ico: '<rect x="7" y="9" width="10" height="9" rx="2"/><path d="M9 9V6h6v3"/>', desc: "Защита +3, скорость 0." },
    unmasked: { name: "Механизм", good: true, ico: '<circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>', desc: "Солома сброшена: без Защиты, Уворот +2, скорость +2 клетки, атаки +1 к попаданию и +4 урона." },
    frameon: { name: "Каркас", good: true, ico: '<path d="M6 4v16M18 4v16M6 8h12M6 16h12"/>', desc: "Скорость +1 клетка, урон ближних атак +2." },
    springjump: { name: "После прыжка", good: true, ico: '<path d="M5 19c2-8 12-8 14 0"/><path d="M12 5v6"/>', desc: "Следующая атака в этот ход — с преимуществом." },
    spirevenom: { name: "Яд шпиля", ico: '<path d="M12 3l3 7-3 11-3-11z"/>', desc: "1к6 ядом в начале своего хода." } });
  const nearestTo = (t, skip) => live().filter(o => alive(o) && !o.down && !o.isObj && o !== t && !(skip || []).includes(o)).sort((a, b) => dist(a, t) - dist(b, t))[0] || null;
  const twNear = (t, u, r = 1) => B.freeCellsNear(t, r, u).sort((p, q) => distCell(u, p[0], p[1]) - distCell(u, q[0], q[1]));
  /* Чернильная клякса: след (обзор −1) и лужа (скользко) */
  const inkOn = t => { if (!has(t, "inked")) { if (t.inkBase == null) t.inkBase = t.sightMod || 0; t.sightMod = t.inkBase - 1; } addStatus(t, "inked", { k: Infinity, data: durEnd(t, 1) }); };
  const inkFix = () => { if (!B.S) return; for (const o of live()) if (o.inkBase != null && !has(o, "inked")) { o.sightMod = o.inkBase; o.inkBase = null; } };
  P["ink-blot"] = { afterAttack(u, ctx) { const r = ctx.res, t = ctx.tgt; if (r && r.hit && t && t.side !== u.side && alive(t) && !t.down && !t.isObj) { inkOn(t); fx(t, "в чернилах", "bad"); } } };
  P["body:ink-blot"] = { resist(u, { dt }) { return dt === "bludgeon"; } };
  A["ink-blot"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Лужа чернил: центр области 3×3 в 4 клетках", cells: B.cellsWithin(u, 4).filter(([x, y]) => B.inB(x, y)), kind: "area", radius: 1 }; },
    can(u) { return foesIn(u, 5).length ? true : "нет врагов рядом"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); B.addZone({ kind: "ink", owner: u.id, cells: crBox(c[0], c[1], 1), until: B.S.round + 2, dc: dcOf(u, u.side === "hero" ? "dex" : "con") });
      fx(u, "лужа чернил", "good"); log(`${u.name} разливает чернила: пол скользкий.`, "skill"); return true; },
    ai(u) { const b = crBestBox(u, 4, 1, 1); return b ? { cell: b.cell, score: 4 + b.sc * 2 } : null; } };
  /* Зоны Башни: вход в лужу чернил и рунный круг (шаг движения), начало хода в рунном круге */
  const zoneHit = async (u, entering) => {
    const S = B.S; if (!S || !S.zones || !S.zones.length || !alive(u) || u.down || u.isObj) return;
    for (const z of B.zonesAt(u)) {
      if (!alive(u) || u.down) break; const ow = B.byId(z.owner);
      if (z.kind === "ink" && entering && !B.isFlying(u) && !has(u, "prone")) {
        const sv = await save(u, "dex", z.dc || 12, "Лужа чернил", [], ow);
        if (!sv.ok && alive(u)) { B.knock(u, ow); addStatus(u, "slowed", { k: 1, when: "end", data: { mult: 0 } }); fx(u, "поскользнулся", "bad"); log(`${u.name} поскальзывается в чернилах.`, "bad"); }
      } else if (z.kind === "rune" && ow && ow.side !== u.side) {
        const tag = S.round + ":" + S.turn; z.hit ||= {}; if (z.hit[u.id] === tag) continue; z.hit[u.id] = tag;
        fx(u, "руны жгут", "bad"); await B.applyDamage(ow, u, [{ v: roll(2, 6).total, dt: "force", label: "Рунный круг" }], { src: ow, noAbilParts: true });
      }
    }
  };
  { const pi = B.illusionCheck; B.illusionCheck = async function (u) { if (pi) await pi.apply(this, arguments); await zoneHit(u, true); }; }
  { const p1 = B.coldTurnStart; B.coldTurnStart = async function (u) { inkFix(); if (p1) await p1.apply(this, arguments); if (alive(u) && !u.down) await zoneHit(u, false); }; }
  { const p2 = B.coldTurnEnd; B.coldTurnEnd = async function (u) { if (p2) await p2.apply(this, arguments); inkFix(); }; }
  /* Ожившая метла (пассивка — вне боя, index.html: стоянка и ночлег) */
  P["living-broom"] = {};
  P["body:living-broom"] = { vulnerable(u, { dt }) { return dt === "fire"; } };
  A["living-broom"] = { time: "action", tgt(u) { return specUnit(u, "Взмах метлой: враг рядом", foesIn(u, 1), B.cellsWithin(u, 1)); }, can(u) { return foesIn(u, 1).length ? true : "рядом нет врага"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "str", dcOf(u, "dex"), "Взмах метлой", [], u);
      if (!sv.ok && alive(t) && !t.down) { await B.push(t, u.x, u.y, 1); if (alive(t) && t.t) t.t.react = 0; addStatus(t, "noreact", { k: Infinity, data: { endAtStartOf: t.id } }); fx(t, "без реакции", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 1); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  /* Каменный птенец */
  P["stone-chick"] = { onDamaged(u) { if (u.chickDone || !alive(u) || u.down || u.hp >= u.maxHp / 2) return; u.chickDone = true;
      addStatus(u, "stonefright", { k: Infinity, data: { prot: 3, ...durEnd(u, 1) } }); addStatus(u, "slowed", { k: Infinity, data: { mult: 0, ...durEnd(u, 1) } }); fx(u, "окаменел от испуга", "good"); log(`${u.name} каменеет от испуга: Защита +3, не двигается.`, "skill"); } };
  A["stone-chick"] = { time: "action", tgt(u) { return specUnit(u, "Свалиться сверху: враг рядом", foesIn(u, 1), B.cellsWithin(u, 1)); }, can(u) { if (has(u, "prone")) return "ты и так лежишь"; return foesIn(u, 1).length ? true : "рядом нет врага"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); ui() && ui().banner("Свалиться сверху");
      await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "bludgeon", label: "Свалиться сверху" }], { src: u });
      if (alive(t) && !t.down) { const sv = await save(t, "str", dcOf(u, "con"), "Свалиться сверху", [], u); if (!sv.ok) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } }
      if (alive(u) && !u.down) { B.knock(u, u); fx(u, "упал", ""); } return true; },
    ai(u) { const ts = foesIn(u, 1).filter(t => !has(t, "prone")); return ts.length && !has(u, "prone") ? { unit: ts[0], score: 6 } : null; } };
  /* Ученик-неудачник */
  P["failed-apprentice"] = { abilityParts(u, { tgt, parts, o }) { if (!tgt || tgt === u || tgt.side === u.side || o.sparkDone || !parts.some(p => p.v > 0)) return; o.sparkDone = true;
      if (roll(1, 6).total === 6) { parts.push({ v: roll(1, 6).total, dt: "force", label: "Дикая искра" }); fx(u, "дикая искра", "good"); } } };
  P["body:failed-apprentice"] = { async turnStartAsync(u) { if (u.side !== "mon") return; u.twinBolt = false; const d = roll(1, 6).total;
      if (d === 1) { log(`${u.name}: заклятье срывается и бьёт по нему самому.`, "good"); fx(u, "сорвалось", "good"); await B.applyDamage(null, u, [{ v: roll(1, 6).total, dt: "force", label: "Сорвавшееся заклятье" }], {}); }
      else if (d === 6) { u.twinBolt = true; fx(u, "заклятье удалось", "bad"); } },
    afterAttack(u, ctx) { const a = ctx.atk, t = ctx.tgt; if (!u.twinBolt || !a || a.kind !== "ranged" || !t) return; u.twinBolt = false; B.queue(async () => { if (alive(u) && !u.down && alive(t) && !t.down) { log(`${u.name}: второй снаряд!`, "bad"); await B.doAttack(u, t, a, { free: true }); } }); } };
  A["failed-apprentice"] = { time: "action", tgt(u) { return specUnit(u, "Неустойчивый снаряд: цель в 6 клетках", foesIn(u, 6), B.cellsWithin(u, 6)); }, can(u) { return foesIn(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); ui() && ui().banner("Неустойчивый снаряд");
      const d1 = roll(1, 8).total, d2 = roll(1, 8).total, v = d1 + d2, dc = dcOf(u, "int");
      const hit = async x => { const sv = await save(x, "dex", dc, "Неустойчивый снаряд", [], u); if (alive(x)) await B.applyDamage(u, x, [{ v: sv.ok ? Math.floor(v / 2) : v, dt: "force", label: "Неустойчивый снаряд" }], { src: u }); };
      await hit(t);
      if (d1 === 1 || d2 === 1) { const n = nearestTo(t); if (n) { log(`Снаряд срывается и задевает ${n.name}!`, "bad"); fx(n, "задело снарядом", "bad"); await hit(n); } }
      return true; },
    ai(u) { const ts = foesIn(u, 6).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 8 } : null; } };
  /* Грифон шпиля */
  P["spire-griffon"] = { turnStart(u) { for (const e of enemiesOf(u)) if (alive(e) && dist(e, u) <= 2 && has(e, "hidden")) { removeStatus(e, "hidden"); fx(e, "замечен", "bad"); log(`${u.name} замечает ${e.name}.`, "skill"); } } };
  const liftable = t => (t.w || 1) * (t.h || 1) === 1 && (t.size || 1) <= 1 && !t.isObj;
  A["spire-griffon"] = { time: "action", tgt(u) { return specUnit(u, "Унести в небо: соседняя цель", foesIn(u, 1).filter(liftable), B.cellsWithin(u, 1)); }, can(u) { return foesIn(u, 1).some(liftable) ? true : "рядом нет цели среднего размера"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "str", dcOf(u, "str"), "Унести в небо", [], u); if (sv.ok || !alive(t) || t.down) return true;
      const al = alliesOf(t).filter(a => alive(a) && a !== t && !a.down), cs = B.cellsWithin(t, 3).filter(([x, y]) => B.inB(x, y) && (x !== t.x || y !== t.y) && B.canStand(t, x, y))
        .map(c => [c, al.length ? Math.min(...al.map(a => distCell(a, c[0], c[1]))) : 0]).sort((p, q) => q[1] - p[1]);
      if (cs.length) { const [x, y] = cs[0][0]; await B.teleport(t, x, y); const c = twNear(t, u)[0]; if (c) await B.teleport(u, c[0], c[1]); log(`${u.name} уносит ${t.name} и бросает.`, "bad"); }
      await B.applyDamage(u, t, [{ v: roll(2, 6).total, dt: "bludgeon", label: "Унести в небо" }], { src: u }); if (alive(t) && !t.down) { B.knock(t, u); fx(t, "брошен", "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 1).filter(liftable).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 10 } : null; } };
  /* Каминный дух */
  P["hearth-spirit"] = { turnStart(u) { for (const e of enemiesOf(u)) if (e.pass && !e.pass.includes("body:fanflame")) e.pass.push("body:fanflame"); } };
  P["body:fanflame"] = { dmgFlat(u, { dt, v, memo }) { if (dt !== "fire" || !(v > 0) || (memo && memo.fan)) return 0; if (!enemiesOf(u).some(e => alive(e) && !e.down && (e.pass || []).includes("hearth-spirit") && dist(e, u) <= 2)) return 0; if (memo) memo.fan = true; return 2; } };
  P["body:hearth-spirit"] = { dmgFlat(u, { dt, v }) { if (dt !== "fire" || !(v > 0)) return 0; B.heal(u, v, u); fx(u, `+${v} от огня`, "good"); return -v; }, vulnerable(u, { dt }) { return dt === "cold"; } };
  A["hearth-spirit"] = { time: "action", tgt(u) { return coneSpec(u, "Выдох пламени", 3); }, can(u) { return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const cells = coneCells(u, c[0], c[1], 3), ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Выдох пламени");
      for (const t of ts) await saveDmg(u, t, "dex", dcOf(u, "cha"), [2, 6], "fire", "Выдох пламени", ["splash"]);
      if (B.igniteAt) for (const [x, y] of cells) B.igniteAt(x, y, u); return true; },
    ai(u) { const b = bestCone(u, 3); return b ? { cell: b.cell, score: 6 + b.n * 3 } : null; } };
  /* Пугало-голем: солома слетает — встаёт механизм */
  P["body:scarecrow-golem"] = {
    beforeZero(u) { if (u.unmaskedDone) return false; u.unmaskedDone = true; u.prot = 0; u.ac += 2; addStatus(u, "unmasked", { k: Infinity }); log(`${u.name} сбрасывает солому: внутри — механизм!`, "bad"); fx(u, "сбросил солому", "bad"); return Math.max(1, Math.round(u.maxHp * 0.4)); },
    vulnerable(u, { dt }) { return dt === "fire" && !u.unmaskedDone; },
    speedBonus(u) { return u.unmaskedDone ? 2 : 0; },
    attackMods(u, ctx) { if (u.unmaskedDone) ctx.mods.push({ l: "Механизм", v: 1 }); },
    dmgBonusVs(u, { o }) { return u.unmaskedDone && o && o.ctx && onceO(o, "maskDmg") ? 4 : 0; } };
  P["scarecrow-golem"] = {
    onDamaged(u) { if (u.frameDone || !alive(u) || u.down || u.hp >= u.maxHp / 2) return; u.frameDone = true; addStatus(u, "frameon", { k: Infinity }); fx(u, "каркас", "good"); log(`${u.name}: под соломой — каркас.`, "skill"); },
    speedBonus(u) { return has(u, "frameon") ? 1 : 0; },
    dmgBonusVs(u, { o }) { return has(u, "frameon") && o && o.ctx && o.ctx.melee && onceO(o, "frameDmg") ? 2 : 0; },
    attackMods(u, ctx) { if (has(u, "springjump") && ctx.adv) { ctx.adv.push("пружинный прыжок"); removeStatus(u, "springjump"); } } };
  const jumpCells = u => B.cellsWithin(u, 3).filter(([x, y]) => B.inB(x, y) && (x !== u.x || y !== u.y) && B.canStand(u, x, y));
  A["scarecrow-golem"] = { time: "bonus", tgt(u) { return { type: "cell", prompt: "Пружинный прыжок: куда (до 3 клеток)", cells: jumpCells(u), kind: "move" }; },
    can(u) { if (speedOf(u) <= 0) return "не можешь двигаться"; return jumpCells(u).length ? true : "некуда прыгнуть"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c || !B.canStand(u, c[0], c[1])) return false; ctl.commit(); await B.teleport(u, c[0], c[1]); addStatus(u, "springjump", { k: Infinity, data: durEnd(u, 0) }); fx(u, "прыжок", "good"); return true; },
    ai(u) { if (enemiesOf(u).some(e => alive(e) && !e.down && dist(e, u) <= 1)) return null; let best = null;
      for (const [x, y] of jumpCells(u)) { const n = enemiesOf(u).filter(e => alive(e) && !e.down && distCell(e, x, y) <= 1).length; if (n && (!best || n > best.n)) best = { cell: [x, y], n }; }
      return best ? { cell: best.cell, score: 7 } : null; } };
  /* Смотритель Башни: учёность, рунный круг, переходы между кругами */
  P["tower-warden"] = {
    saveAura(a, { u, ctx }) { if (a !== u && B.zonesAt(u, "rune").some(z => z.owner === a.id)) ctx.mods.push({ l: "Рунный круг", v: 2 }); },
    saveMods(u, ctx) { if (B.zonesAt(u, "rune").some(z => z.owner === u.id)) ctx.mods.push({ l: "Рунный круг", v: 2 }); },
    foeSaveAura(e, { ctx }) { if (ctx.o && ctx.o.from === e) ctx.mods.push({ l: "Учёность (Сл +1)", v: -1 }); } };
  { const prevUA = B.useActive; B.useActive = async function (u, id) { const mp0 = u.mp, r = await prevUA.apply(this, arguments);
      if (r && u.side === "hero" && (u.pass || []).includes("tower-warden") && u.mp < mp0) { u.loreN = (u.loreN || 0) + 1; if (u.loreN % 3 === 0) { B.setMp(u, mp0); fx(u, "учёность: без маны", "good"); log(`${u.name}: учёность — активка без маны.`, "skill"); } }
      return r; }; }
  const runesOf = u => (B.S.zones || []).filter(z => z.kind === "rune" && z.owner === u.id);
  A["tower-warden"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Рунный круг: центр круга 3×3 в 5 клетках", cells: B.cellsWithin(u, 5).filter(([x, y]) => B.inB(x, y)), kind: "area", radius: 1 }; },
    can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); const mine = runesOf(u); if (mine.length >= 2) B.S.zones = B.S.zones.filter(z => z !== mine[0]);
      B.addZone({ kind: "rune", owner: u.id, cells: crBox(c[0], c[1], 1), until: B.S.round + 3 }); ui() && ui().banner("Рунный круг"); log(`${u.name} чертит рунный круг.`, "skill"); return true; },
    ai(u) { const b = crBestBox(u, 5, 1, 1); if (b) return { cell: b.cell, score: 6 + b.sc * 3 }; if (!runesOf(u).length) { const c = twNear(u, u, 2)[0]; if (c) return { cell: c, score: 3 }; } return null; } };
  P["body:tower-warden"] = { async turnStartAsync(u) { const S = B.S; if (!S || u.side !== "mon" || (u.runeJump != null && S.round - u.runeJump < 2)) return; const es = enemiesOf(u).filter(e => alive(e) && !e.down); if (!es.some(e => dist(e, u) <= 1)) return;
      const far = ([x, y]) => Math.min(99, ...es.map(e => distCell(e, x, y)));
      const cs = runesOf(u).flatMap(z => z.cells).filter(([x, y]) => B.inB(x, y) && B.canStand(u, x, y)).sort((p, q) => far(q) - far(p)); if (!cs.length || far(cs[0]) <= 1) return;
      u.runeJump = S.round; await B.teleport(u, cs[0][0], cs[0][1]); fx(u, "рунный переход", "bad"); log(`${u.name} переносится в рунный круг.`, "bad"); } };
  /* Виверна шпиля: яд и нырок */
  const venomOn = (u, t) => { if (B.immuneTo && B.immuneTo(t, "poisoned")) return false; const st = has(t, "spirevenom"); if (st) { st.data.left = 2; return true; }
    addStatus(t, "spirevenom", { k: Infinity, data: { by: u.id, left: 2 } }); if (t.pass && !t.pass.includes("body:spirevenom")) t.pass.push("body:spirevenom"); addStatus(t, "poisoned", { k: 2, when: "end" }); return true; };
  P["body:spirevenom"] = { async turnStartAsync(u) { const st = has(u, "spirevenom"); if (!st) { u.pass = u.pass.filter(p => p !== "body:spirevenom"); return; } st.data.left--; const src = B.byId(st.data.by);
      log(`${u.name}: яд шпиля жжёт.`, "bad"); await B.applyDamage(src, u, [{ v: roll(1, 6).total, dt: "poison", label: "Яд шпиля" }], { src, noAbilParts: true });
      if (st.data.left <= 0) { removeStatus(u, "spirevenom"); u.pass = u.pass.filter(p => p !== "body:spirevenom"); } } };
  P["spire-wyvern"] = { onHitDealt(u, { tgt, atk }) { if (!tgt || !alive(tgt) || tgt.down || tgt.isObj || !atk || atk.dt !== "pierce") return;
      B.queue(async () => { if (!alive(tgt) || tgt.down) return; const sv = await save(tgt, "con", dcOf(u, "con"), "Яд шпиля", ["poison"], u); if (!sv.ok && alive(tgt) && venomOn(u, tgt)) fx(tgt, "яд шпиля", "bad"); }); } };
  const diveTargets = (u, r) => foesIn(u, r + 1).filter(t => dist(u, t) <= 1 || B.freeCellsNear(t, 1, u).some(c => distCell(u, c[0], c[1]) <= r));
  A["spire-wyvern"] = { time: "action", tgt(u) { return specUnit(u, "Жалящий нырок: цель (полёт до 4 клеток)", diveTargets(u, 4), B.cellsWithin(u, 5)); },
    can(u) { if (!atkFor(u, "melee")) return "нужна атака ближнего боя"; return diveTargets(u, 4).length ? true : "нет цели"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false;
      if (dist(u, t) > 1) { const c = twNear(t, u)[0]; if (!c) return false; await B.teleport(u, c[0], c[1]); }
      const ex = [{ n: 2, s: 6, b: 0, dt: "poison", label: "Жалящий нырок" }]; if (has(t, "spirevenom") || has(t, "poisoned")) ex.push({ n: 2, s: 6, b: 0, dt: "poison", label: "Яд по отравленному" });
      const r = await B.doAttack(u, t, a, { extra: ex, onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) ctl.commit(); return true; },
    ai(u) { const ts = diveTargets(u, 4).sort((p, q) => (has(q, "spirevenom") ? 1 : 0) - (has(p, "spirevenom") ? 1 : 0)); return ts.length ? { unit: ts[0], score: has(ts[0], "spirevenom") ? 13 : 9 } : null; } };
  /* Кукловод и марионетки */
  const dollsOf = u => live().filter(o => alive(o) && o.ref === "marionette" && o.owner === u.id);
  const spawnDoll = (u, side, rounds) => { const c = B.freeCellsNear(u, 2, { size: 1, side, id: "tmpd" })[0]; if (!c) return null; const m = B.monUnit("marionette", -1);
    Object.assign(m, { summon: true, kind: "doll", owner: u.id, side, idx: null, x: c[0], y: c[1], noReward: true, auto: true, ess: [], name: "Марионетка", base: "Марионетка", ...(rounds ? { expires: B.S.round + rounds } : {}) });
    if (side === "hero") { const lv = (u.hero && u.hero.level) || u.level || 1, dm = amod(u.abil.dex); m.maxHp = m.hp = 5 * lv; m.atk = m.atk.map(a => ({ ...a, hit: (u.pb || 2) + dm, dmg: { ...a.dmg, n: 1, s: 8, b: dm } })); }
    B.addUnit(m, u.id); m.ai = Object.assign({}, m.ai, { noFlee: true, fleeHp: null }); const g = ui(); if (g) g.refresh(); return m; };
  B.spawnDoll = spawnDoll;
  const swapPlaces = (a, b) => { const ax = a.x, ay = a.y; a.x = b.x; a.y = b.y; b.x = ax; b.y = ay; B.breakGrapples(a); B.breakGrapples(b); fx(a, "нити", "good"); log(`${a.name} меняется местами с ${b.name}.`, "skill"); const g = ui(); if (g) g.refresh(); };
  P["body:puppeteer"] = { async turnStartAsync(u) { const S = B.S; if (!S || u.side !== "mon") return; if (!u.dollsMade) { u.dollsMade = true; if (spawnDoll(u, "mon", 0) && spawnDoll(u, "mon", 0)) log(`${u.name} дёргает нити: оживают марионетки.`, "bad"); }
      if (u.threadRound === S.round || !enemiesOf(u).some(e => alive(e) && !e.down && dist(e, u) <= 1)) return;
      const d = dollsOf(u).filter(o => !o.down && dist(o, u) <= 6 && dist(o, u) >= 2 && !enemiesOf(u).some(e => alive(e) && !e.down && dist(e, o) <= 1))[0]; if (d) { u.threadRound = S.round; swapPlaces(u, d); } } };
  { const ps = B.sphinxRiddle; B.sphinxRiddle = function (S) { if (ps) ps.apply(this, arguments); try { for (const m of B.mons().filter(m => m.ref === "puppeteer" && alive(m) && !m.dollsMade)) { m.dollsMade = true; spawnDoll(m, "mon", 0); spawnDoll(m, "mon", 0); } } catch (e) { console.error("puppeteer:", e); } }; }
  { const prevShare = B.shareDamage; B.shareDamage = async function (src, tgt, total, o) {
      if (total > 0 && tgt && (tgt.pass || []).includes("body:puppeteer") && !(o && o.shared) && dollsOf(tgt).length) { total = Math.ceil(total / 2); fx(tgt, "нити держат удар", ""); }
      return prevShare ? prevShare.call(this, src, tgt, total, o) : total; }; }
  P.puppeteer = {};
  A.puppeteer = { time: "action", tgt() { return { type: "none" }; },
    can(u) { if (!B.freeCellsNear(u, 2, { size: 1, side: u.side, id: "tmpd" }).length) return "нет места рядом"; if (u.side === "mon" && (dollsOf(u).length >= 2 || (u.resummon || 0) >= 2)) return "куклы на месте"; return true; },
    async run(u, pk, ctl) { ctl.commit(); if (u.side === "hero") { for (const d of dollsOf(u)) B.vanish(d, "обрывает нити"); } else u.resummon = (u.resummon || 0) + 1;
      const m = spawnDoll(u, u.side, u.side === "hero" ? 3 : 0); if (m) log(`${u.name} выпускает марионетку.`, "skill"); return true; },
    ai(u) { if (u.side === "hero") return foesIn(u, 6).length && !dollsOf(u).length ? { score: 7 } : null; return dollsOf(u).length < 2 && (u.resummon || 0) < 2 ? { score: 9 } : null; } };
  { const prevIA = B.iceActions; B.iceActions = (u, out) => { out = prevIA ? prevIA(u, out) : out;
      if (u.side === "hero" && !u.summon && (u.pass || []).includes("puppeteer") && B.S) { const ds = live().filter(o => alive(o) && !o.down && o.summon && o.owner === u.id && dist(o, u) <= 6 && (o.w || 1) === (u.w || 1) && (o.h || 1) === (u.h || 1)), used = u.threadRound === B.S.round;
        out.push({ id: "threads", cat: "other", label: "Нити кукловода", ico: "move", sub: ds.length ? "поменяться местами со своим призванным в 6 клетках · бесплатно, раз в раунд" : "нет своего призванного в 6 клетках", enabled: !!ds.length && !used, why: used ? "уже в этом раунде" : "нет призванного рядом",
          run: async () => { const d = ds.length === 1 ? ds[0] : await chooseTarget(u, ds, "Нити кукловода: с кем поменяться местами", "heal"); if (!d) return false; u.threadRound = B.S.round; swapPlaces(u, d); return true; } }); }
      return out; }; }
  /* ===== Башня, 28.11: механизмы-рыцари и воздушные монстры (автор одобрил; числа — черновик) ===== */
  Object.assign(D.essCd, { "clockwork-apprentice": 3, "shell-bee": 5, "vane-guard": 3, "spire-swift": 3, "gear-beetle": 3, "mech-squire": 3, "auto-bannerman": 4, "sky-jelly": 4, "mech-falcon": 3, "steam-boiler": 3, "cloud-ram": 4, "watcher-helm": 3, "tilt-dummy": 3,
    "mech-chariot": 4, "faith-horn": 4, "herald-auto": 3, "siege-ram": 3, whirlwind: 4, "sky-ray": 4, "gyro-sentry": 4, "steam-drake": 3, "storm-eagle": 3, "armorer-auto": 4, "balloon-bomber": 3, "shield-auto": 4, "steel-knight": 3, "cloud-singer": 4, "gear-commander": 3, "storm-lord": 5 });
  Object.assign(D.monTune, {
    "clockwork-apprentice": { role: "secondLine", focus: ["nearest"] }, "shell-bee": { role: "ranged", keep: 3, focus: ["weak"], noFlee: true }, "vane-guard": { role: "brute", focus: ["nearest"] },
    "spire-swift": { role: "skirmisher", focus: ["weak", "nearest"] }, "gear-beetle": { role: "brute", focus: ["nearest"] }, "mech-squire": { role: "brute", focus: ["nearest"], noFlee: true },
    "auto-bannerman": { role: "brute", focus: ["nearest"], noFlee: true }, "sky-jelly": { role: "brute", focus: ["nearest"] }, "mech-falcon": { role: "skirmisher", focus: ["weak", "nearest"] },
    "steam-boiler": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "cloud-ram": { role: "brute", focus: ["nearest"] }, "watcher-helm": { role: "secondLine", focus: ["weak"] }, "tilt-dummy": { role: "brute", focus: ["nearest"], noFlee: true },
    "mech-chariot": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "faith-horn": { role: "secondLine", focus: ["nearest"], noFlee: true }, "herald-auto": { role: "secondLine", focus: ["cluster", "nearest"], noFlee: true },
    "siege-ram": { role: "brute", focus: ["nearest"], noFlee: true }, whirlwind: { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, "sky-ray": { role: "skirmisher", focus: ["cluster", "weak"], noFlee: true },
    "gyro-sentry": { role: "brute", focus: ["nearest"], noFlee: true }, "steam-drake": { role: "skirmisher", focus: ["cluster", "nearest"], noFlee: true }, "storm-eagle": { role: "skirmisher", focus: ["weak", "nearest"], noFlee: true },
    "armorer-auto": { role: "secondLine", focus: ["nearest"], noFlee: true }, "balloon-bomber": { role: "ranged", keep: 3, focus: ["cluster", "weak"], noFlee: true }, "shield-auto": { role: "brute", focus: ["nearest"], noFlee: true },
    "steel-knight": { role: "brute", focus: ["nearest", "weak"], noFlee: true }, "cloud-singer": { role: "ranged", keep: 3, focus: ["weak"], noFlee: true }, "gear-commander": { role: "secondLine", focus: ["weak", "nearest"], noFlee: true },
    "storm-lord": { role: "ranged", keep: 3, focus: ["weak"], noFlee: true } });
  const IC = { aim: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>', zap: '<path d="M13 2L5 14h6l-2 8 8-12h-6z"/>', eye: '<path d="M2 12c4-7 16-7 20 0-4 7-16 7-20 0z"/><circle cx="12" cy="12" r="3"/>',
    shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>', cloud: '<path d="M6 18a4 4 0 010-8 6 6 0 0111-2 4 4 0 011 10z"/>', up: '<path d="M12 4v16M5 11l7-7 7 7"/>', fire: '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-5 6-11z"/>', sword: '<path d="M14 4l6 0 0 6-9 9-6-6z"/><path d="M4 20l3-3"/>' };
  Object.assign(D.status, {
    beeaim: { name: "На прицеле", ico: IC.aim, desc: "В этого бойца целится снарядная пчела." },
    jellystung: { name: "Обожжён щупальцами", ico: IC.zap, desc: "Не двигается; атаки по нему — с преимуществом." },
    helmmark: { name: "Наводка", ico: IC.eye, desc: "Атаки врагов по нему пробивают 2 Защиты; затаиться не может." },
    helmhint: { name: "Подсказка", good: true, ico: IC.eye, desc: "Следующая атака по указанному врагу +2 к попаданию." },
    tiltstance: { name: "Турнирная стойка", good: true, ico: IC.shield, desc: "Промахнулся по нему в ближнем бою — получи ответный удар." },
    cloudform: { name: "Облако", good: true, ico: IC.cloud, desc: "Физический урон вдвое меньше, проходит сквозь врагов, не атакует." },
    sermon: { name: "Проповедь", ico: IC.up, desc: "Читает проповедь: атаки по нему +2 к попаданию." },
    sermonward: { name: "Под проповедью", good: true, ico: IC.up, desc: "+2 к спасброскам." },
    knightrage: { name: "Ярость стали", good: true, ico: IC.sword, desc: "+3 к урону." },
    honed: { name: "Заточено", good: true, ico: IC.sword, desc: "Урон оружием выше до конца боя." },
    squirehand: { name: "Оружие подано", good: true, ico: IC.sword, desc: "Следующая атака +2 к попаданию и +2 урона." },
    swiftloop: { name: "Петля стрижа", good: true, ico: IC.up, desc: "Следующая атака — с преимуществом." },
    valveheat: { name: "Клапан открыт", good: true, ico: IC.fire, desc: "Следующая атака +1к6 огнём." },
    steamed: { name: "В пару", ico: IC.cloud, desc: "Обзор −2 клетки." },
    shieldspin: { name: "Щит раскручен", good: true, ico: IC.shield, desc: "Дальние атаки по нему и союзникам рядом −3 к попаданию." },
    tilttrain: { name: "Разогрет", good: true, ico: IC.sword, desc: "Следующая атака точнее." },
    charged: { name: "Наэлектризован", ico: IC.zap, desc: "Урон молнией по нему вдвое больше." },
    lowered: { name: "Опустился", ico: '<path d="M12 4v16M5 13l7 7 7-7"/>', desc: "Шар опустился: его достают и ближние атаки." } });
  const mrec = o => o && (o.mon || (typeof MONSTERS !== "undefined" ? MONSTERS.find(m => m.id === o.ref) : null));
  const isMech = o => { if (!o || o.isObj) return false; const m = mrec(o); return !!m && /конструкт/i.test(m.type || ""); };
  const actor = () => { const S = B.S; return S && S.order ? B.byId(S.order[S.turn]) : null; };
  const liveFoes = (u, r) => enemiesOf(u).filter(e => alive(e) && !e.down && !e.isObj && (r == null || dist(e, u) <= r));
  const liveAllies = (u, r) => alliesOf(u).filter(a => alive(a) && !a.down && !a.isObj && a !== u && (r == null || dist(a, u) <= r));
  const passOn = (t, id) => { if (t && t.pass && !t.pass.includes(id)) t.pass.push(id); };
  const buff = (t, id, data, k = Infinity) => { passOn(t, "body:twbuff"); return addStatus(t, id, { k, data: data || {} }); };
  // Временная местность Башни: клетка становится kind до конца раунда until (препятствия и занятые клетки — по желанию — не трогаем)
  const tmpTer = (x, y, kind, rounds, o = {}) => { const S = B.S; if (!S || !B.inB(x, y)) return false; const cur = S.cells[y][x] || "", ti = cur ? D.terrain[cur] : null;
    if (ti && (ti.obstacle || ti.block)) return false; if (o.empty && B.occupant(x, y)) return false; (S.twTer ||= {})[x + "," + y] = { old: cur, kind, until: S.round + rounds }; S.cells[y][x] = kind; return true; };
  { const pr = B.onRound; B.onRound = function (round) { if (pr) pr.apply(this, arguments); const S = B.S; if (!S) return; let ch = false;
      for (const [k, v] of Object.entries(S.twTer || {})) if (round > v.until) { const [x, y] = k.split(",").map(Number); if (S.cells[y] && S.cells[y][x] === v.kind) { S.cells[y][x] = v.old || ""; if (S.objHp) delete S.objHp[k]; } delete S.twTer[k]; ch = true; }
      if (S.wind && round > S.wind.until) { S.wind = null; log("Ветер стихает.", "skill"); ch = true; }
      if (ch) { const g = ui(); if (g) g.refresh(); } }; }
  // общие временные усиления (оружие подано, петля стрижа, клапан, подсказка, ярость, заточка) и метки на цели (наводка, щупальца, проповедь)
  P["body:twbuff"] = {
    attackMods(u, ctx) { const t = ctx.tgt;
      if (has(u, "swiftloop")) ctx.adv.push("петля стрижа");
      if (has(u, "squirehand")) ctx.mods.push({ l: "Оружие подано", v: 2 });
      const hh = has(u, "helmhint"); if (hh && t && hh.data.tgt === t.id) ctx.mods.push({ l: "Подсказка", v: 2 });
      const tt = has(u, "tilttrain"); if (tt) ctx.mods.push({ l: "Тренировочный", v: Math.min(3, tt.data.n || 1) });
      if (has(u, "valveheat") && ctx.extra) ctx.extra.push({ n: 1, s: 6, b: 0, dt: "fire", label: "Клапан" }); },
    defendMods(t, ctx) { const a = ctx.att;
      const hm = has(t, "helmmark"); if (hm && a && a.side !== t.side && !ctx.helmDone) { ctx.helmDone = true; ctx.protIgnore = (ctx.protIgnore || 0) + 2; ctx.notes.push("наводка: −2 Защиты"); }
      if (has(t, "jellystung") && a && a.side !== t.side) ctx.adv.push("обожжён щупальцами");
      if (has(t, "sermon") && a && a.side !== t.side) ctx.mods.push({ l: "Проповедь", v: 2 }); },
    dmgOut(u, { o }) { let v = 0; if (has(u, "squirehand")) v += 2; if (has(u, "knightrage")) v += 3; const h = has(u, "honed"); if (h && o && o.ctx && o.ctx.atk && o.ctx.atk.kind) v += h.data.v || 0; return v; },
    afterAttack(u, ctx) { for (const id of ["swiftloop", "squirehand", "valveheat", "tilttrain"]) removeStatus(u, id); const hh = has(u, "helmhint"); if (hh && ctx.tgt && hh.data.tgt === ctx.tgt.id) removeStatus(u, "helmhint"); },
    vulnerable(u, { dt }) { return dt === "lightning" && !!has(u, "charged"); },
    turnStart(u) { if (has(u, "helmmark") || has(u, "beeaim")) { const h = has(u, "hidden"); if (h && !h.data.invis) removeStatus(u, "hidden"); } } };
  /* ветер повелителя бурь: S.wind = { dx, dy, until } */
  const windVec = () => { const S = B.S; return S && S.wind && S.wind.until >= S.round ? S.wind : null; };
  B.windMul = (u, dx, dy) => { const w = windVec(); if (!w || B.isFlying && B.isFlying(u) && (u.pass || []).some(p => p === "storm-lord")) return 1; const d = dx * w.dx + dy * w.dy; return d > 0 ? 0.66 : d < 0 ? 1.5 : 1; };
  B.windDis = (att, tgt) => { const w = windVec(); if (!w || (att.pass || []).includes("storm-lord")) return false; const dx = tgt.x - att.x, dy = tgt.y - att.y; return dx * w.dx + dy * w.dy < 0 && Math.abs(dx * w.dx + dy * w.dy) >= Math.max(Math.abs(dx * w.dy), Math.abs(dy * w.dx)); };
  const WIND_RU = { "0,-1": "на север (вверх)", "0,1": "на юг (вниз)", "1,0": "на восток (вправо)", "-1,0": "на запад (влево)" };
  const setWind = (u, dx, dy, rounds) => { const S = B.S; S.wind = { dx, dy, until: S.round + rounds, by: u.id }; const t = `Ветер дует ${WIND_RU[dx + "," + dy] || ""}`; ui() && ui().banner(t); log(`${u.name}: ${t.toLowerCase()}. По ветру идти легче, против — труднее, стрелы против ветра — с помехой.`, "skill"); const g = ui(); if (g) g.refresh(); };
  /* толчки: «По ветру» (+1 клетка), «Сцепление» (не больше 1), «Сокрушитель»/«Ломатель» (удар о преграду 2к6), «Ватная поступь» */
  B.pushAdj = (u, n) => { const by = actor(); if (by && by !== u && by.side !== u.side && (by.pass || []).includes("vane-guard")) n += 1; if ((u.pass || []).includes("gear-beetle")) n = Math.min(n, 1); return n; };
  B.wallDice = u => { const by = actor(); return by && by !== u && by.side !== u.side && (by.pass || []).some(p => p === "siege-ram" || p === "body:siege-ram") ? 2 : 1; };
  B.wallSoft = u => (u.pass || []).includes("cloud-ram");
  B.tooHigh = (u, t, atk) => (t.pass || []).includes("body:balloon-bomber") && !t.down && !has(t, "lowered") && (atk.reach || 1) < 2 && !(B.isFlying && B.isFlying(u));
  /* шестерёнки (жук) — скользкая зона, как лужа чернил */
  { const pi = B.illusionCheck; B.illusionCheck = async function (u) { if (pi) await pi.apply(this, arguments); const S = B.S; if (!S || !S.zones || !alive(u) || u.down || u.isObj || B.isFlying(u) || has(u, "prone") || (u.pass || []).includes("cloud-ram")) return;
      for (const z of B.zonesAt(u, "gears")) { const sv = await save(u, "dex", z.dc || 11, "Шестерёнки", [], B.byId(z.owner)); if (!sv.ok && alive(u)) { B.knock(u, null); addStatus(u, "slowed", { k: 1, when: "end", data: { mult: 0 } }); fx(u, "поскользнулся", "bad"); log(`${u.name} поскальзывается на шестерёнках.`, "bad"); } break; } }; }

  /* ----- 9 класс ----- */
  // Заводной подмастерье
  P["clockwork-apprentice"] = {};          // «Смазанные шарниры» — починка на ночлеге (index.html, repairAmount)
  const fixPool = u => [u, ...liveAllies(u, 1)].filter(a => u.side === "hero" || (a !== u && isMech(a)));
  A["clockwork-apprentice"] = { time: "bonus", tgt(u) { return specUnit(u, "Подкрутить: ты или союзник рядом", fixPool(u), B.cellsWithin(u, 1), "heal"); },
    can(u) { return fixPool(u).some(a => a.hp < a.maxHp) ? true : "все целы"; },
    async run(u, pk, ctl) { const t = pk.unit || u; if (!alive(t)) return false; ctl.commit(); const v = Math.max(1, roll(1, 6).total + (u.side === "mon" ? 2 : amod(u.abil.int))); B.heal(t, v, u); fx(t, `+${v} подкручено`, "good"); return true; },
    ai(u) { const ts = fixPool(u).filter(a => a.hp < a.maxHp * 0.75).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  // Снарядная пчела: прицел, выстрел и гибель
  P["shell-bee"] = { attackMods(u, ctx) { if (u.side === "hero" && u.beeWait && ctx.atk && ctx.atk.kind !== "melee" && u.t && !u.t.beeShot) ctx.mods.push({ l: "Выжидание", v: 2 }); },
    afterAttack(u, ctx) { if (u.t && ctx.atk && ctx.atk.kind !== "melee") u.t.beeShot = true; }, turnEnd(u) { u.beeWait = !(u.t && u.t.attacked); } };
  const beeAtk = u => ({ id: "beesting", n: "Последнее жало", kind: "ranged", range: [6, 6], hit: (u.pb || 2) + amod(u.abil.dex), dmg: { n: 3, s: 6, b: amod(u.abil.dex) }, dt: "pierce", time: "action" });
  A["shell-bee"] = { time: "action", tgt(u) { return specUnit(u, "Последнее жало: цель в 6 клетках", foesIn(u, 6), B.cellsWithin(u, 6)); }, can(u) { return foesIn(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; const r = await B.doAttack(u, t, beeAtk(u), { onCommit: () => ctl.commit() }); if (r && r.cancelled) ctl.commit();
      if (alive(u) && !u.down) { const v = roll(1, 6).total; log(`${u.name}: жало вырвано — ${v} урона себе.`, "bad"); await B.applyDamage(null, u, [{ v, dt: "pierce", label: "Последнее жало" }], { noReflect: true }); } return true; },
    ai(u) { if (u.side === "mon") return null; const ts = foesIn(u, 6).sort((a, b) => a.hp - b.hp); return ts.length && u.hp > u.maxHp * 0.4 ? { unit: ts[0], score: 9 } : null; } };
  P["body:shell-bee"] = {
    async turnStartAsync(u) { const S = B.S; if (!S || u.side !== "mon" || !alive(u) || u.down) return; const a = (u.atk || [])[0]; if (!a) return;
      const vis = liveFoes(u).filter(e => B.visibleTo(u, e)); let t = u.beeTgt ? B.byId(u.beeTgt) : null;
      if (t && alive(t) && !t.down && has(t, "beeaim") && vis.includes(t) && B.inAttackRange(u, t, a)) {
        removeStatus(t, "beeaim"); u.beeTgt = null; ui() && ui().banner("Жало-снаряд!"); log(`${u.name} выстреливает жалом в ${t.name}!`, "bad");
        await B.doAttack(u, t, a, { free: true }); B.spendTime(u, "action"); if (u.t) { u.t.move = 0; u.t.bonus = 0; }
        if (alive(u) && !u.down) { log(`${u.name} гибнет после выстрела.`, "skill"); u.beeSpent = true; await B.applyDamage(null, u, [{ v: u.hp + (u.temp || 0) + 50, dt: "force", label: "Последний выстрел" }], { pure: true }); }
        return; }
      if (t && has(t, "beeaim")) removeStatus(t, "beeaim");
      const pool = vis.filter(e => B.inAttackRange(u, e, a)); const nt = (pool.length ? pool : vis).sort((p, q) => p.hp - q.hp)[0]; if (!nt) return;
      u.beeTgt = nt.id; addStatus(nt, "beeaim", { k: Infinity, data: { by: u.id } }); passOn(nt, "body:twbuff"); fx(nt, "на прицеле", "bad"); log(`${u.name} целится в ${nt.name}.`, "bad");
      if (pool.includes(nt)) { B.spendTime(u, "action"); if (u.t) { u.t.move = 0; u.t.bonus = 0; } } },
    onDeath(u) { for (const o of live()) { const st = has(o, "beeaim"); if (st && st.data.by === u.id) removeStatus(o, "beeaim"); } } };
  // Флюгер-страж
  P["vane-guard"] = {};          // «По ветру» — B.pushAdj
  P["body:vane-guard"] = { async turnStartAsync(u) { if (u.side !== "mon" || !alive(u) || u.down) return; const t = liveFoes(u, 3).filter(e => B.visibleTo(u, e)).sort((a, b) => dist(a, u) - dist(b, u))[0]; if (!t) return;
      const sv = await save(t, "str", 11, "Порыв", [], u); if (!sv.ok && alive(t) && !t.down) { fx(t, "сдуло", "bad"); log(`${u.name}: порыв сдувает ${t.name}.`, "bad"); await B.push(t, u.x, u.y, 1); } } };
  A["vane-guard"] = { time: "action", tgt(u) { return specUnit(u, "Порыв ветра: враг в 3 клетках", foesIn(u, 3), B.cellsWithin(u, 3)); }, can(u) { return foesIn(u, 3).length ? true : "нет врага в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "str", dcOf(u, "wis"), "Порыв ветра", [], u); if (!sv.ok && alive(t) && !t.down) { fx(t, "отброшен", "bad"); await B.push(t, u.x, u.y, 2); } return true; },
    ai(u) { if (u.side === "mon") return null; const ts = foesIn(u, 1); return ts.length ? { unit: ts[0], score: 5 } : null; } };
  // Стриж шпиля
  P["spire-swift"] = { dmgBonusVs(u, { o }) { const S = B.S; if (!S || S.round !== 1 || u.swiftDone || !o || !o.ctx || !onceO(o, "swiftFirst")) return 0; u.swiftDone = true; const v = roll(1, 6).total; fx(u, "первый взмах", "good"); return v; } };
  P["body:spire-swift"] = { afterAttack(u) { if (u.t) u.t.disengage = true; } };
  A["spire-swift"] = { time: "bonus", tgt(u) { return specUnit(u, "Петля над шпилем: союзник в 4 клетках", liveAllies(u, 4), B.cellsWithin(u, 4), "heal"); },
    can(u) { return liveAllies(u, 4).length ? true : "нет союзника в 4 клетках"; },
    async run(u, pk, ctl) { const a = pk.unit; if (!a) return false; ctl.commit(); if (dist(u, a) > 1) { const c = twNear(a, u)[0]; if (c) await B.teleport(u, c[0], c[1]); } buff(a, "swiftloop", durEnd(a, 1)); fx(a, "петля стрижа", "good"); return true; },
    ai(u) { const al = liveAllies(u, 4).filter(a => liveFoes(a, 1).length && !a.summon); return al.length ? { unit: al[0], score: 5 } : null; } };
  // Шестерёнчатый жук
  P["gear-beetle"] = {};          // «Сцепление» — B.pushAdj
  P["body:gear-beetle"] = { onDeath(u) { if (!B.S || !B.inB(u.x, u.y)) return; B.addZone({ kind: "gears", owner: u.id, cells: crBox(u.x, u.y, 1), until: B.S.round + 2, dc: 11 }); log(`${u.name} рассыпается шестерёнками: пол скользкий.`, "bad"); } };
  A["gear-beetle"] = { time: "action", tgt(u) { return specUnit(u, "Горсть шестерёнок: цель в 3 клетках", foesIn(u, 3), B.cellsWithin(u, 3)); }, can(u) { return foesIn(u, 3).length ? true : "нет цели в 3 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "dex", dcOf(u, "con"), "Горсть шестерёнок", [], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "slash", label: "Горсть шестерёнок" }], { src: u }); if (alive(t) && !t.down && !B.isFlying(t)) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } } return true; },
    ai(u) { const ts = foesIn(u, 3).filter(t => !has(t, "prone") && !B.isFlying(t)); return ts.length ? { unit: ts[0], score: dist(u, ts[0]) > 1 ? 6 : 4 } : null; } };

  /* ----- 8 класс ----- */
  // Механический сквайр: принимает удар по соседнему механизму; «Щит оруженосца», «Подать оружие»
  P["body:mech-squire"] = { async redirectAlly(a, c) { const S = B.S; if (!S || a.side !== "mon" || a.squireRound === S.round || !c.tgt || c.tgt === a || dist(a, c.tgt) > 1 || !isMech(c.tgt)) return null;
      a.squireRound = S.round; log(`${a.name} принимает удар вместо ${c.tgt.name}!`, "skill"); fx(a, "принимает удар", "good"); return a; } };
  const hasShield = u => u.side === "mon" || !!(B.hasTowerShield && B.hasTowerShield(u)) || !!(u.hero && u.hero.equip && Object.values(u.hero.equip).some(e => e && /shield/.test(e.id || "")));
  P["mech-squire"] = {};
  { const prevShare = B.shareDamage; B.shareDamage = async function (src, tgt, total, o) {
      if (total > 0 && tgt && src && src.side !== tgt.side && o && o.ctx && B.S) { const sq = liveAllies(tgt, 1).find(a => (a.pass || []).includes("mech-squire") && a.sqGuard !== B.S.round && hasShield(a));
        if (sq) { sq.sqGuard = B.S.round; const cut = Math.min(3, total); total -= cut; fx(tgt, `щит оруженосца −${cut}`, "good"); } }
      return prevShare ? prevShare.call(this, src, tgt, total, o) : total; }; }
  A["mech-squire"] = { time: "bonus", tgt(u) { return specUnit(u, "Подать оружие: союзник рядом", liveAllies(u, 1), B.cellsWithin(u, 1), "heal"); }, can(u) { return liveAllies(u, 1).length ? true : "рядом нет союзника"; },
    async run(u, pk, ctl) { const a = pk.unit; if (!a) return false; ctl.commit(); buff(a, "squirehand", durEnd(a, 1)); fx(a, "оружие подано", "good"); return true; },
    ai(u) { const al = liveAllies(u, 1).filter(a => liveFoes(a, 1).length || (a.atk || []).some(x => x.kind !== "melee")); return al.length ? { unit: al[0], score: 5 } : null; } };
  // Знаменосец-автомат: знамя на поле
  const bannerUp = (u, x, y, rounds) => { const S = B.S; if (!tmpTer(x, y, "banner", rounds == null ? 99 : rounds, { empty: true })) return false; (S.banners ||= []).push({ x, y, side: u.side, owner: u.id }); fx({ x, y, size: 1, id: "obj" }, "знамя", "good"); log(`${u.name} ставит знамя.`, "skill"); const g = ui(); if (g) g.refresh(); return true; };
  const bannersOf = side => (B.S && B.S.banners || []).filter(b => b.side === side && B.S.cells[b.y] && B.S.cells[b.y][b.x] === "banner");
  P["auto-bannerman"] = { saveAura(a, { u, ctx }) { if (a !== u && u.side === a.side && dist(a, u) <= 2 && !ctx.mods.some(m => m.l === "Под знаменем")) ctx.mods.push({ l: "Под знаменем", v: 1 }); },
    attackAura(a, { att, ctx }) { if (ctx.mods.some(m => m.l === "Знамя")) return; if (bannersOf(a.side).some(b => distCell(att, b.x, b.y) <= 3)) ctx.mods.push({ l: "Знамя", v: 1 }); },
    attackMods(u, ctx) { if (!ctx.mods.some(m => m.l === "Знамя") && bannersOf(u.side).some(b => distCell(u, b.x, b.y) <= 3)) ctx.mods.push({ l: "Знамя", v: 1 }); } };
  P["body:auto-bannerman"] = { turnStart(u) { if (u.side !== "mon" || u.bannerDone) return; u.bannerDone = true; const c = B.freeCellsNear(u, 1, { size: 1, side: u.side, id: "tmpb" }).filter(([x, y]) => !B.terrain(x, y))[0]; if (c) bannerUp(u, c[0], c[1], 99); } };
  A["auto-bannerman"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Поднять знамя: свободная клетка в 2 клетках", cells: B.cellsWithin(u, 2).filter(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.terrain(x, y)), kind: "move" }; },
    can(u) { return B.cellsWithin(u, 2).some(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.terrain(x, y)) ? true : "нет свободной клетки"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); return bannerUp(u, c[0], c[1], 3) || true; },
    ai(u) { if (u.side === "mon") return null; return null; } };
  // Небесная медуза: жгучие щупальца
  P["body:sky-jelly"] = { onHitDealt(u, { tgt, atk }) { const S = B.S; if (!S || !tgt || tgt.isObj || !alive(tgt) || tgt.down || !atk || atk.kind !== "melee") return; tgt.jellyAt ||= {}; if (S.round - (tgt.jellyAt[u.id] ?? -9) < 2) return; tgt.jellyAt[u.id] = S.round;
      B.queue(async () => { if (!alive(tgt) || tgt.down) return; const sv = await save(tgt, "con", 12, "Жгучие щупальца", [], u); if (!sv.ok && alive(tgt) && addStatus(tgt, "paralyzed", { k: Infinity, data: { dc: 12, abil: "con", by: u.id, ...durEnd(tgt, 1) } })) { fx(tgt, "парализован", "bad"); log(`${tgt.name} парализован щупальцами!`, "bad"); } }); } };
  P["sky-jelly"] = { dmgFlat(u, { dt, v }) { return (dt === "poison" || dt === "acid") && v > 0 ? -Math.min(2, v) : 0; } };
  A["sky-jelly"] = { time: "action", tgt(u) { return specUnit(u, "Стрекательные нити: цель в 2 клетках", foesIn(u, 2), B.cellsWithin(u, 2)); }, can(u) { return foesIn(u, 2).length ? true : "нет цели в 2 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await save(t, "con", dcOf(u, "con"), "Стрекательные нити", [], u);
      if (!sv.ok && alive(t)) { await B.applyDamage(u, t, [{ v: roll(1, 6).total, dt: "lightning", label: "Стрекательные нити" }], { src: u }); if (alive(t) && !t.down) { buff(t, "jellystung", durEnd(t, 1)); addStatus(t, "slowed", { k: Infinity, data: { mult: 0, ...durEnd(t, 1) } }); fx(t, "обожжён", "bad"); } } return true; },
    ai(u) { if (u.side === "mon") return null; const ts = foesIn(u, 2).sort((a, b) => b.hp - a.hp); return ts.length ? { unit: ts[0], score: 7 } : null; } };
  // Механический сокол
  P["mech-falcon"] = { attackMods(u, ctx) { const t = ctx.tgt, S = B.S; if (S && t && t.hurtRound === S.round) ctx.mods.push({ l: "Хищный расчёт", v: 2 }); } };
  const peck = (u, t) => { if (!alive(t) || t.down || t.isObj) return; addStatus(t, "pecked", { k: Infinity, data: durEnd(t, 1) }); fx(t, "удар в глаза", "bad"); };
  P["body:mech-falcon"] = { onHitDealt(u, { tgt, atk }) { if (u.side === "mon" && atk && atk.kind === "melee" && u.t && (u.t.moved || 0) >= 2) peck(u, tgt); } };
  A["mech-falcon"] = { time: "action", tgt(u) { return specUnit(u, "Удар в глаза: враг в досягаемости", B.attackTargets(u, atkFor(u, "melee") || { kind: "melee", reach: 1 }).filter(t => !t.isObj), B.cellsWithin(u, 1)); },
    can(u) { const a = atkFor(u, "melee"); if (!a) return "нужна атака ближнего боя"; return B.attackTargets(u, a).some(t => !t.isObj) ? true : "рядом нет врага"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false; const r = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) ctl.commit(); if (r && r.hit) peck(u, t); return true; },
    ai(u) { if (u.side === "mon") return null; const a = atkFor(u, "melee"); const ts = a ? B.attackTargets(u, a).filter(t => !t.isObj && !has(t, "pecked")) : []; return ts.length ? { unit: ts[0], score: 8 } : null; } };
  // Паровой котёл
  P["steam-boiler"] = { dmgFlat(u, { dt, v }) { return (dt === "fire" || dt === "cold") && v > 0 ? -Math.min(2, v) : 0; } };
  const steamCloud = (x, y, r, rounds) => { (B.S.dust ||= []).push({ cells: crBox(x, y, r), until: B.S.round + rounds, steam: true }); const g = ui(); if (g) g.refresh(); };
  P["body:steam-boiler"] = { onDeath(u) { if (u.boilerBoom) return; u.boilerBoom = true; const x = u.x, y = u.y; B.queue(async () => { ui() && ui().banner("Котёл взрывается!"); log(`${u.name} взрывается паром!`, "bad");
      for (const o of live().filter(o => o !== u && alive(o) && !o.down && !o.isObj && distCell(o, x, y) <= 1)) await saveDmg(u, o, "dex", 12, [2, 6], "fire", "Взрыв котла", ["splash"]);
      steamCloud(x, y, 1, 2); }); } };
  const jetLine = (u, c) => { const sx = Math.sign(c[0] - u.x), sy = Math.sign(c[1] - u.y), out = []; let x = u.x, y = u.y; for (let i = 0; i < 3; i++) { x += sx; y += sy; if (!B.inB(x, y)) break; out.push([x, y]); } return out; };
  const jetFoes = (u, c) => { const cells = jetLine(u, c); return live().filter(o => alive(o) && !o.down && !o.isObj && o.side !== u.side && crIn(o, cells)); };
  A["steam-boiler"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Струя пара: направление (линия 3 клетки)", cells: B.cellsWithin(u, 1).filter(([x, y]) => B.inB(x, y) && (x !== u.x || y !== u.y)), kind: "area" }; },
    can(u) { return B.cellsWithin(u, 1).some(c => jetFoes(u, c).length) ? true : "никого на линии"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const ts = jetFoes(u, c); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Струя пара");
      for (const t of ts) await saveDmg(u, t, "con", dcOf(u, "con"), [2, 6], "fire", "Струя пара", ["splash"]); return true; },
    ai(u) { let best = null; for (const c of B.cellsWithin(u, 1)) { const n = jetFoes(u, c).length, bad = live().filter(o => o.side === u.side && o !== u && crIn(o, jetLine(u, c))).length; if (n && !bad && (!best || n > best.n)) best = { cell: c, n }; } return best ? { cell: best.cell, score: 5 + best.n * 3 } : null; } };
  // Облачный барашек
  P["body:cloud-ram"] = { onDamaged(u) { if (!alive(u) || u.down || !B.S) return; const x = u.x, y = u.y; const cur = B.S.cells[y][x]; if (cur && cur !== "fog") return; if (cur === "fog" && B.S.twTer && B.S.twTer[x + "," + y]) { B.S.twTer[x + "," + y].until = B.S.round + 1; return; } if (tmpTer(x, y, "fog", 1)) fx(u, "клочья тумана", ""); } };
  P["cloud-ram"] = {};
  P["body:cloudform"] = { passThrough: true, resist(u, { dt }) { return has(u, "cloudform") && PHYS.includes(dt); } };
  { const prevIR = B.inAttackRange; B.inAttackRange = (u, t, atk) => has(u, "cloudform") ? false : prevIR(u, t, atk); }
  A["cloud-ram"] = { time: "bonus", tgt() { return { type: "self" }; }, can(u) { return has(u, "cloudform") ? "ты уже облако" : true; },
    async run(u, pk, ctl) { ctl.commit(); passOn(u, "body:cloudform"); addStatus(u, "cloudform", { k: Infinity, data: { endAtStartOf: u.id } }); fx(u, "облако", "good"); log(`${u.name} тает в облако.`, "skill"); return true; },
    ai(u) { return u.hp < u.maxHp * 0.45 && liveFoes(u, 1).length >= 1 ? { score: 6 } : null; } };
  // Шлем-соглядатай: наводка и подсказка
  P["watcher-helm"] = {};
  const helmHint = (att, tgt) => { if (!B.S || !att || !tgt || att.side === tgt.side) return; const h = liveAllies(att, 3).find(a => (a.pass || []).includes("watcher-helm") && a.helmRound !== B.S.round && B.visibleTo(a, tgt)); if (!h) return; h.helmRound = B.S.round; buff(att, "helmhint", { tgt: tgt.id, ...durEnd(att, 1) }); fx(att, "подсказка", "good"); };
  P["body:twaura"] = { onMiss(u, ctx) { helmHint(u, ctx.tgt); },
    onDamaged(u) { const S = B.S; if (!S) return; u.hurtRound = S.round;
      if (u.side === "hero" && u.down) { const tag = S.round + ":" + S.turn; if (u.downTag !== tag) { u.downTag = tag; for (const k of liveAllies(u, 1).filter(a => (a.pass || []).includes("steel-knight"))) { passOn(k, "body:twbuff"); removeStatus(k, "knightrage"); addStatus(k, "knightrage", { k: 2, when: "end" }); fx(k, "ярость стали", "good"); } } } },
    speedBonus(u) { return u && !u.isObj && B.S && liveAllies(u, 3).some(a => (a.pass || []).includes("cloud-singer")) ? 1 : 0; } };
  { const pau = B.addUnit; B.addUnit = function (m) { const r = pau.apply(this, arguments); try { passOn(m, "body:twaura"); } catch (e) {} return r; }; }
  A["watcher-helm"] = { time: "bonus", tgt(u) { return specUnit(u, "Наводка: враг в 6 клетках", liveFoes(u, 6).filter(e => B.visibleTo(u, e)), B.cellsWithin(u, 6)); }, can(u) { return liveFoes(u, 6).some(e => B.visibleTo(u, e)) ? true : "нет врага в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); for (const o of live()) { const st = has(o, "helmmark"); if (st && st.data.by === u.id) removeStatus(o, "helmmark"); }
      buff(t, "helmmark", { by: u.id, endAtStartOf: u.id }); const h = has(t, "hidden"); if (h && !h.data.invis) removeStatus(t, "hidden"); fx(t, "наводка", "bad"); log(`${u.name} наводит союзников на ${t.name}.`, "skill"); return true; },
    ai(u) { const ts = liveFoes(u, 6).filter(e => B.visibleTo(u, e) && !has(e, "helmmark")).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  // Турнирный манекен: ответный удар на промах в ближнем бою
  const tiltRiposte = async (u, att) => { const S = B.S; if (!S || !alive(u) || u.down || !alive(att) || att.down || dist(u, att) > 1 || !B.canAct(u)) return; const tag = S.round + ":" + S.turn; u.tiltHit ||= {}; if (u.tiltHit[att.id] === tag) return; u.tiltHit[att.id] = tag;
    const a = atkFor(u, "melee"); if (!a) return; log(`${u.name} крутится и бьёт в ответ!`, "skill"); fx(u, "ответный удар", "good"); await B.doAttack(u, att, a, { free: true, reaction: true }); };
  P["body:tilt-dummy"] = { onMissedBy(u, ctx) { if (ctx.atk && ctx.atk.kind === "melee" && ctx.att) { const att = ctx.att; B.queue(async () => tiltRiposte(u, att)); } } };
  P["tilt-dummy"] = { onMissedBy(u, ctx) { if (ctx.atk && ctx.atk.kind === "melee" && ctx.att && ctx.att.side !== u.side) { const st = has(u, "tilttrain"); if (st) st.data.n = Math.min(3, (st.data.n || 1) + 1); else buff(u, "tilttrain", { n: 1 }); }
      if (has(u, "tiltstance") && ctx.atk && ctx.atk.kind === "melee" && ctx.att) { const att = ctx.att; B.queue(async () => tiltRiposte(u, att)); } } };
  A["tilt-dummy"] = { time: "bonus", tgt() { return { type: "self" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); buff(u, "tiltstance", { endAtStartOf: u.id }); fx(u, "турнирная стойка", "good"); return true; },
    ai(u) { if (u.side === "mon") return null; return liveFoes(u, 1).length ? { score: 4 } : null; } };

  /* ----- 7 класс ----- */
  // Механическая колесница: таран по прямой
  const chargeLines = (u, n) => { const out = []; for (const [dx, dy] of B.DIRS) { if (dx && dy) continue; const path = [], hit = []; for (let i = 1; i <= n; i++) { const x = u.x + dx * i, y = u.y + dy * i; if (!B.inB(x, y)) break; const fpc = footprint(u, x, y); if (fpc.some(([fx, fy]) => !B.inB(fx, fy) || B.obstacleAt(fx, fy))) break;
        for (const o of live()) if (alive(o) && !o.down && !o.isObj && o !== u && o.side !== u.side && !hit.includes(o) && crIn(o, fpc)) hit.push(o);
        path.push([x, y]); } let end = path.length; while (end > 0 && !B.canStand(u, path[end - 1][0], path[end - 1][1])) end--; if (end) out.push({ cell: path[end - 1], path: path.slice(0, end), hit: hit.filter(o => crIn(o, path.slice(0, end).flatMap(([x, y]) => footprint(u, x, y)))) }); }
    return out; };
  P["mech-chariot"] = { dmgOut(u, { o }) { if (!o || !o.ctx || !u.t || u.t.chargeUsed) return 0; const n = Math.min(3, Math.floor((u.t.straight || 0) / 2)); if (!n) return 0; u.t.chargeUsed = true; return n; } };
  A["mech-chariot"] = { time: "action", state(u) { return u.side === "mon" ? { cd: 2 } : {}; },
    tgt(u) { const n = u.side === "mon" ? 5 : 4; return { type: "cell", prompt: `Таран: конец пути по прямой (до ${n} клеток)`, cells: chargeLines(u, n).map(l => l.cell), kind: "move" }; },
    can(u) { if (speedOf(u) <= 0) return "не можешь двигаться"; return chargeLines(u, u.side === "mon" ? 5 : 4).some(l => l.hit.length) ? true : "на пути никого"; },
    async run(u, pk, ctl) { const n = u.side === "mon" ? 5 : 4, ln = chargeLines(u, n).find(l => l.cell[0] === pk.cell[0] && l.cell[1] === pk.cell[1]); if (!ln) return false; ctl.commit(); ui() && ui().banner("Таран!");
      const from = [u.x, u.y]; u.x = ln.cell[0]; u.y = ln.cell[1]; const g = ui(); if (g) await g.animMove(u, from, ln.cell);
      for (const t of ln.hit) { if (!alive(t) || t.down) continue; const dc = u.side === "mon" ? 14 : dcOf(u, "str"), sv = await save(t, "dex", dc, "Таран", [], u);
        if (!sv.ok && alive(t)) { const v = u.side === "mon" ? roll(2, 8).total + 4 : roll(2, 6).total + amod(u.abil.str); await B.applyDamage(u, t, [{ v, dt: "bludgeon", label: "Таран" }], { src: u }); if (alive(t) && !t.down) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } } }
      if (B.occupant(u.x, u.y, u)) { const c = twNear(u, u)[0]; if (c) await B.teleport(u, c[0], c[1]); } if (g) g.refresh(); return true; },
    ai(u) { let best = null; for (const l of chargeLines(u, u.side === "mon" ? 5 : 4)) if (l.hit.length && (!best || l.hit.length > best.hit.length)) best = l; return best ? { cell: best.cell, score: 7 + best.hit.length * 4 } : null; } };
  // Рупор веры: проповедь (монстр), «Голос веры», «Литания»
  P["faith-horn"] = { saveAura(a, { u, abil, ctx }) { if (a === u || u.side !== a.side || dist(a, u) > 3 || !["wis", "cha"].includes(abil) || ctx.mods.some(m => m.l === "Голос веры")) return; ctx.mods.push({ l: "Голос веры", v: 1 }); } };
  P["body:faith-horn"] = { turnStart(u) { if (u.side !== "mon") return; removeStatus(u, "sermon"); if (u.hornMoved) { u.hornMoved = false; return; } if (B.S.round < 2 && !u.hornReady) { u.hornReady = true; return; }
      buff(u, "sermon", { endAtStartOf: u.id }); for (const a of liveAllies(u, 3)) { buff(a, "sermonward", { endAtStartOf: u.id }); if (isMech(a) && a.hp < a.maxHp) { const v = roll(1, 6).total; B.heal(a, v, u); fx(a, `+${v}`, "good"); } }
      fx(u, "проповедь", ""); log(`${u.name} читает проповедь: союзники стойче, механизмы чинятся.`, "skill"); },
    onMoveStep(u) { if (u.side === "mon") u.hornMoved = true; } };
  { const prevSM = P["body:twbuff"].saveMods; P["body:twbuff"].saveMods = function (u, ctx) { if (prevSM) prevSM(u, ctx); if (has(u, "sermonward")) ctx.mods.push({ l: "Проповедь", v: 2 }); }; }
  A["faith-horn"] = { time: "action", tgt() { return { type: "none" }; }, can(u) { return [u, ...liveAllies(u, 3)].some(a => a.hp < a.maxHp) ? true : "все целы"; },
    async run(u, pk, ctl) { ctl.commit(); ui() && ui().banner("Литания"); for (const a of [u, ...liveAllies(u, 3)]) { const v = Math.max(1, roll(1, 6).total + amod(u.abil.wis)); B.heal(a, v, u); fx(a, `+${v}`, "good"); } return true; },
    ai(u) { if (u.side === "mon") return null; const hurt = [u, ...liveAllies(u, 3)].filter(a => a.hp < a.maxHp * 0.6).length; return hurt ? { score: 4 + hurt * 3 } : null; } };
  // Громогласный вестник: труба (оглушение), зов подмоги, «Эхо трубы»
  P["herald-auto"] = { dmgOut(u, { tgt, o }) { return tgt && o && o.ctx && (has(tgt, "stunned") || has(tgt, "frightened")) ? 2 : 0; } };
  A["herald-auto"] = { time: "action", tgt(u) { return coneSpec(u, "Глас трубы", 3); }, can(u) { return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Глас трубы!");
      const dc = u.side === "mon" ? 13 : dcOf(u, "cha");
      for (const t of ts) { const sv = await save(t, "con", dc, "Глас трубы", [], u); if (!sv.ok && alive(t) && !t.down) { addStatus(t, "stunned", { k: Infinity, data: durEnd(t, 1) }); fx(t, "оглушён", "bad"); } } return true; },
    ai(u) { const b = bestCone(u, 3); return b ? { cell: b.cell, score: 5 + b.n * 4 } : null; } };
  P["body:herald-auto"] = { async turnStartAsync(u) { const S = B.S; if (!S || u.side !== "mon" || u.heraldCalled || S.round < 2 || !alive(u) || u.down || !B.spawnFoes) return;
      const pool = (typeof MONSTERS !== "undefined" ? MONSTERS : []).filter(m => m.floor === 4 && m.cls === 9 && !m.draft && m.id !== "shell-bee" && m.abil && m.traits).map(m => m.id); if (!pool.length) return;
      u.heraldCalled = true; const id = pool[rnd(pool.length)]; ui() && ui().banner(`${u.name} зовёт подмогу!`); log(`${u.name} трубит зов: на помощь спешит подмога.`, "bad"); B.spawnFoes([id], u); } };
  // Осадный таран-голем
  P["siege-ram"] = {};          // «Сокрушитель» — B.wallDice
  P["body:siege-ram"] = { onHitDealt(u, { tgt, atk }) { if (u.side !== "mon" || !tgt || tgt.isObj || !atk || atk.kind !== "melee" || !u.t || (u.t.straight || 0) < 2 || u.t.ramPushed) return; u.t.ramPushed = true; const x = u.x, y = u.y;
      B.queue(async () => { if (alive(tgt) && !tgt.down) { fx(tgt, "отброшен", "bad"); await B.push(tgt, x, y, 2); } }); } };
  A["siege-ram"] = { time: "action", tgt(u) { const a = atkFor(u, "melee"); return specUnit(u, "Таранный удар: враг в досягаемости", a ? B.attackTargets(u, a).filter(t => !t.isObj) : [], B.cellsWithin(u, 1)); },
    can(u) { const a = atkFor(u, "melee"); if (!a) return "нужна атака ближнего боя"; return B.attackTargets(u, a).some(t => !t.isObj) ? true : "рядом нет врага"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false; const r = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r && r.cancelled) ctl.commit();
      if (r && r.hit && alive(t) && !t.down) { const sv = await save(t, "str", dcOf(u, "str"), "Таранный удар", [], u); await B.push(t, u.x, u.y, sv.ok ? 1 : 2); fx(t, "отброшен", "bad"); } return true; },
    ai(u) { if (u.side === "mon") return null; const a = atkFor(u, "melee"); const ts = a ? B.attackTargets(u, a).filter(t => !t.isObj) : []; return ts.length ? { unit: ts[0], score: 7 } : null; } };
  // Смерч: воронка, вихрь, «Вихревые ноги», «Затянуть в воронку»
  P.whirlwind = { passThrough: true };
  P["body:whirlwind"] = { defendMods(t, ctx) { if (ctx.o && ctx.o.reaction) ctx.dis.push("вихрь"); } };
  { const prevTE = B.coldTurnEnd; B.coldTurnEnd = async function (u) { if (prevTE) await prevTE.apply(this, arguments);
      if (!u || u.side !== "mon" || !(u.pass || []).includes("body:whirlwind") || !alive(u) || u.down) return; const t = liveFoes(u, 1).sort((a, b) => a.hp - b.hp)[0]; if (!t) return;
      const sv = await save(t, "str", 14, "Воронка", [], u); if (sv.ok || !alive(t)) return; await B.applyDamage(u, t, [{ v: roll(2, 6).total, dt: "bludgeon", label: "Воронка" }], { src: u }); if (!alive(t) || t.down) return;
      const cs = B.cellsWithin(t, 2).filter(([x, y]) => B.inB(x, y) && distCell(t, x, y) === 2 && distCell(u, x, y) >= 2 && B.canStand(t, x, y)); if (cs.length) { const c = cs[rnd(cs.length)]; await B.teleport(t, c[0], c[1]); fx(t, "выброшен вихрем", "bad"); log(`${u.name} выбрасывает ${t.name}.`, "bad"); } }; }
  A.whirlwind = { time: "action", tgt() { return { type: "none" }; }, can(u) { return liveFoes(u, 2).length ? true : "нет врагов в 2 клетках"; },
    async run(u, pk, ctl) { const ts = liveFoes(u, 2); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Затянуть в воронку");
      for (const t of ts) { const sv = await save(t, "str", dcOf(u, "dex"), "Воронка", [], u); if (sv.ok || !alive(t) || t.down) continue; if (dist(u, t) > 1 && B.pullAdjacent) await B.pullAdjacent(u, t); if (alive(t)) await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "bludgeon", label: "Воронка" }], { src: u }); } return true; },
    ai(u) { if (u.side === "mon") return null; const n = liveFoes(u, 2).length; return n >= 2 ? { score: 4 + n * 3 } : null; } };
  // Небесный скат: тень и падение
  const rayFall = async (u, z, dice, dc, bonus) => { const ts = live().filter(o => alive(o) && !o.down && !o.isObj && o.side !== u.side && crIn(o, z.cells)); ui() && ui().banner("Скат падает!");
    B.S.zones = B.S.zones.filter(x => x !== z); for (const t of ts) { const sv = await save(t, "dex", dc, "Тень ската", [], u); const d = roll(dice[0], dice[1]).total + (bonus || 0); if (alive(t)) await B.applyDamage(u, t, [{ v: sv.ok ? Math.floor(d / 2) : d, dt: "bludgeon", label: "Падение ската" }], { src: u, splash: true }); if (!sv.ok && alive(t) && !t.down) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } }
    const g = ui(); if (g) g.refresh(); };
  P["sky-ray"] = { turnStart(u) { if (u.side === "hero" && has(u, "prone")) { removeStatus(u, "prone"); fx(u, "скольжение", "good"); } },
    async turnStartAsync(u) { const S = B.S; if (!S) return; for (const z of (S.zones || []).filter(z => z.kind === "rayshadow" && z.owner === u.id)) { if (u.side === "mon") { const c = z.cells[4] || z.cells[0]; if (c && !B.occupant(c[0], c[1], u) && B.canStand(u, c[0], c[1])) await B.teleport(u, c[0], c[1]); await rayFall(u, z, [2, 8], 14, 3); } else await rayFall(u, z, [3, 6], dcOf(u, "dex"), 0); } } };
  A["sky-ray"] = { time: "action", state(u) { return u.side === "mon" ? { cd: 3 } : {}; },
    tgt(u) { return { type: "cell", prompt: "Накрыть тенью: центр области 3×3 в 5 клетках", cells: B.cellsWithin(u, 5).filter(([x, y]) => B.inB(x, y)), kind: "area", radius: 1 }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; ctl.commit(); B.addZone({ kind: "rayshadow", owner: u.id, cells: crBox(c[0], c[1], 1), until: B.S.round + 2 }); log(`${u.name} накрывает тенью область.`, "skill"); const g = ui(); if (g) g.refresh(); return true; },
    ai(u) { const b = crBestBox(u, 5, 1, 1); return b ? { cell: b.cell, score: 5 + b.sc * 3 } : null; } };
  // Гироскоп-часовой: вращающийся щит
  const isRanged = ctx => ctx && ctx.atk && ctx.atk.kind && ctx.atk.kind !== "melee";
  P["body:gyro-sentry"] = { defendMods(t, ctx) { if (isRanged(ctx)) ctx.mods.push({ l: "Вращающийся щит", v: -2 }); },
    onMissedBy(u, ctx) { if (!isRanged(ctx) || !ctx.att || !alive(ctx.att)) return; const a = ctx.att; B.queue(async () => { if (alive(a) && !a.down) { fx(a, "снаряд отлетел", "bad"); log(`Снаряд отлетает от щита ${u.name} в ${a.name}.`, "bad"); await B.applyDamage(u, a, [{ v: roll(1, 8).total, dt: "pierce", label: "Отражённый снаряд" }], { src: u, noReflect: true }); } }); } };
  P["gyro-sentry"] = { onMissedBy(u, ctx) { if (u.side !== "hero" || !isRanged(ctx) || !ctx.att || !B.S || u.gyroRound === B.S.round) return; u.gyroRound = B.S.round; const a = ctx.att; B.queue(async () => { if (alive(a) && !a.down) { fx(a, "отражатель", "bad"); await B.applyDamage(u, a, [{ v: roll(1, 6).total, dt: "force", label: "Отражатель" }], { src: u, noReflect: true }); } }); },
    defendMods(t, ctx) { if (has(t, "shieldspin") && isRanged(ctx)) ctx.mods.push({ l: "Щит раскручен", v: -3 }); },
    guardAura(a, { tgt, ctx }) { if (has(a, "shieldspin") && isRanged(ctx) && dist(a, tgt) <= 1 && !ctx.mods.some(m => m.l === "Щит раскручен")) ctx.mods.push({ l: "Щит раскручен", v: -3 }); } };
  A["gyro-sentry"] = { time: "bonus", tgt() { return { type: "self" }; }, can() { return true; },
    async run(u, pk, ctl) { ctl.commit(); addStatus(u, "shieldspin", { k: Infinity, data: { endAtStartOf: u.id } }); fx(u, "щит раскручен", "good"); return true; },
    ai(u) { return liveFoes(u).some(e => (e.atk || []).some(a => a.kind !== "melee") || (e.hero && B.attacksOf && B.attacksOf(e).some(a => a.kind !== "melee"))) ? { score: 4 } : null; } };
  // Паровой дракончик
  const steamOn = t => { if (!has(t, "steamed")) { if (t.steamBase == null) t.steamBase = t.sightMod || 0; t.sightMod = t.steamBase - 2; } addStatus(t, "steamed", { k: Infinity, data: durEnd(t, 1) }); };
  { const p1 = B.coldTurnStart; B.coldTurnStart = async function (u) { if (B.S) for (const o of live()) if (o.steamBase != null && !has(o, "steamed")) { o.sightMod = o.steamBase; o.steamBase = null; } if (p1) await p1.apply(this, arguments); }; }
  P["steam-drake"] = { dmgFlat(u, { dt, v }) { if (u.side === "hero" && dt === "fire" && v > 0 && alive(u)) buff(u, "valveheat", durEnd(u, 1)); return 0; } };
  A["steam-drake"] = { time: "action", tgt(u) { return coneSpec(u, "Облако пара", 3); }, can(u) { return B.cellsWithin(u, 1).some(c => coneFoes(u, c, 3).length) ? true : "никого в конусе"; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const ts = coneFoes(u, c, 3); if (!ts.length) return false; ctl.commit(); ui() && ui().banner("Облако пара"); const dc = u.side === "mon" ? 13 : dcOf(u, "con");
      for (const t of ts) { const sv = await saveDmg(u, t, "con", dc, [2, 6], "fire", "Облако пара", ["splash"]); if (!sv.ok && alive(t) && !t.down) { steamOn(t); fx(t, "в пару", "bad"); } } return true; },
    ai(u) { const b = bestCone(u, 3); return b ? { cell: b.cell, score: 6 + b.n * 3 } : null; } };
  // Грозовой орёл: «Наэлектризовать», «Грозовые перья»
  P["storm-eagle"] = { dmgBonusVs(u, { dt }) { return dt === "lightning" && u.side === "hero" ? 2 : 0; } };
  A["storm-eagle"] = { time: "action", tgt(u) { return specUnit(u, "Наэлектризовать: цель в 6 клетках", foesIn(u, 6), B.cellsWithin(u, 6)); }, can(u) { return foesIn(u, 6).length ? true : "нет цели в 6 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); ui() && ui().banner("Наэлектризовать"); const dc = u.side === "mon" ? 13 : dcOf(u, "wis");
      const sv = await save(t, "con", dc, "Наэлектризовать", [], u); if (sv.ok || !alive(t)) return true;
      await B.applyDamage(u, t, [{ v: u.side === "mon" ? roll(2, 6).total : roll(1, 8).total, dt: "lightning", label: "Наэлектризовать" }], { src: u });
      if (alive(t) && !t.down) { buff(t, "charged", durEnd(t, 1)); fx(t, "наэлектризован", "bad"); log(`${t.name} наэлектризован: молния бьёт вдвое.`, "bad"); } return true; },
    ai(u) { const ts = foesIn(u, 6).filter(t => !has(t, "charged")).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 7 } : null; } };
  // Оружейник-автомат: заточка, «Подогнанное снаряжение»
  P["armorer-auto"] = { dmgOut(u, { o }) { const a = o && o.ctx && o.ctx.atk, w = a && a.w; if (u.side !== "hero" || !w || !w.id) return 0; const d = typeof durOf === "function" ? durOf(w) : null, mx = typeof durMax === "function" ? durMax(w) : null; return d != null && mx != null && d >= mx ? 1 : 0; } };
  const hone = (u, t, v) => { (t.honedBy ||= {}); if (t.honedBy[u.id]) return false; t.honedBy[u.id] = true; const st = has(t, "honed"); if (st) st.data.v = (st.data.v || 0) + v; else buff(t, "honed", { v }); fx(t, `заточено +${v}`, "good"); return true; };
  A["armorer-auto"] = { time: "bonus", state(u) { return u.side === "mon" ? { cd: 2 } : {}; },
    tgt(u) { const r = u.side === "mon" ? 3 : 1, ts = [u, ...liveAllies(u, r)].filter(a => !(a.honedBy || {})[u.id] && (u.side === "hero" || isMech(a))); return specUnit(u, "Заточить: ты или союзник рядом", ts, B.cellsWithin(u, r), "heal"); },
    can(u) { const r = u.side === "mon" ? 3 : 1; return [u, ...liveAllies(u, r)].some(a => !(a.honedBy || {})[u.id] && (u.side === "hero" || isMech(a))) ? true : "все уже заточены"; },
    async run(u, pk, ctl) { const t = pk.unit || u; if (!t) return false; ctl.commit(); hone(u, t, u.side === "mon" ? 2 : 1); return true; },
    ai(u) { const r = u.side === "mon" ? 3 : 1; const ts = [u, ...liveAllies(u, r)].filter(a => !(a.honedBy || {})[u.id] && (u.side === "hero" || isMech(a)) && !a.summon).sort((a, b) => b.maxHp - a.maxHp); return ts.length ? { unit: ts[0], score: 6 } : null; } };
  // Шар-бомбардир: высоко, бомбы
  const bombBox = (u, reach) => { let best = null; for (const [x, y] of B.cellsWithin(u, reach)) { if (!B.inB(x, y)) continue; const cells = crBox(x, y, 1), foes = liveFoes(u).filter(o => crIn(o, cells)).length, mine = liveAllies(u).filter(o => crIn(o, cells)).length, sc = foes - mine * 1.5; if (foes && (!best || sc > best.sc)) best = { cell: [x, y], sc }; } return best && best.sc > 0 ? best : null; };          // шар висит высоко: себя не считает
  P["body:balloon-bomber"] = { async turnStartAsync(u) { const S = B.S; if (!S || u.side !== "mon" || !alive(u) || u.down || (u.bombAt != null && S.round - u.bombAt < 2)) return; const b = bombBox(u, 6); if (!b) return;
      u.bombAt = S.round; ui() && ui().banner("Бомба!"); log(`${u.name} сбрасывает бомбу.`, "bad"); const cells = crBox(b.cell[0], b.cell[1], 1);
      for (const t of live().filter(o => alive(o) && !o.down && !o.isObj && o.side !== u.side && crIn(o, cells))) await saveDmg(u, t, "dex", 12, [2, 6], "fire", "Бомба", ["splash"]);
      B.spendTime(u, "action");          // бомба — его действие в этот ход
      addStatus(u, "lowered", { k: Infinity, data: { endAtStartOf: u.id, skipNow: true } }); fx(u, "опустился", ""); },
    turnStart(u) { const st = has(u, "lowered"); if (st && st.data.skipNow) { st.data.skipNow = false; return; } } };
  P["balloon-bomber"] = { dmgOut(u, { o }) { const a = o && o.ctx && o.ctx.atk; if (!a || a.kind === "melee") return 0; const t = B.tinfo && B.tinfo(u.x, u.y); return (t && t.elevated) || (B.isFlying && B.isFlying(u)) ? 2 : 0; } };
  A["balloon-bomber"] = { time: "action", tgt(u) { return specUnit(u, "Свинцовый груз: цель в 5 клетках", foesIn(u, 5), B.cellsWithin(u, 5)); }, can(u) { return foesIn(u, 5).length ? true : "нет цели в 5 клетках"; },
    async run(u, pk, ctl) { const t = pk.unit; if (!t) return false; ctl.commit(); const sv = await saveDmg(u, t, "dex", dcOf(u, "int"), [3, 6], "bludgeon", "Свинцовый груз", []); if (!sv.ok && alive(t) && !t.down && !B.isFlying(t)) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } return true; },
    ai(u) { if (u.side === "mon") return null; const ts = foesIn(u, 5).sort((a, b) => a.hp - b.hp); return ts.length ? { unit: ts[0], score: 7 } : null; } };
  // Щитоносец-автомат: щитовой заслон, «Щит на ремне»
  P["shield-auto"] = { defendMods(t, ctx) { if (isRanged(ctx) && hasShield(t)) ctx.mods.push({ l: "Щит на ремне", v: -2 }); } };
  const wallLines = u => { const out = []; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cx = u.x + dx, cy = u.y + dy, px = dy, py = dx, cells = [[cx - px, cy - py], [cx, cy], [cx + px, cy + py]].filter(([x, y]) => B.inB(x, y) && !B.occupant(x, y) && !B.terrain(x, y)); if (cells.length >= 2) out.push({ cell: [cx, cy], cells, dir: [dx, dy] }); } return out; };
  A["shield-auto"] = { time: "action", state(u) { return u.side === "mon" ? { cd: 3 } : {}; },
    tgt(u) { return { type: "cell", prompt: "Щитовой заслон: середина линии рядом с тобой", cells: wallLines(u).map(l => l.cell), kind: "area" }; }, can(u) { return wallLines(u).length ? true : "нет места для щитов"; },
    async run(u, pk, ctl) { const l = wallLines(u).find(x => x.cell[0] === pk.cell[0] && x.cell[1] === pk.cell[1]); if (!l) return false; ctl.commit(); let n = 0; for (const [x, y] of l.cells) if (tmpTer(x, y, "shields", 2, { empty: true })) n++;
      log(`${u.name} ставит щитовой заслон.`, "skill"); fx(u, "щитовой заслон", "good"); const g = ui(); if (g) g.refresh(); return n > 0; },
    ai(u) { const shooters = liveFoes(u).filter(e => (e.atk || []).some(a => a.kind !== "melee") || (e.hero && B.attacksOf && B.attacksOf(e).some(a => a.kind !== "melee"))); if (!shooters.length) return null;
      let best = null; for (const l of wallLines(u)) { const sc = shooters.filter(s => Math.sign(s.x - u.x) === l.dir[0] && l.dir[0] !== 0 || Math.sign(s.y - u.y) === l.dir[1] && l.dir[1] !== 0).length; if (sc && (!best || sc > best.sc)) best = { cell: l.cell, sc }; } return best ? { cell: best.cell, score: 4 + best.sc * 2 } : null; } };

  /* ----- 6 класс ----- */
  // Стальной рыцарь: братья по стали
  const knights = u => live().filter(o => alive(o) && o !== u && o.side === u.side && o.ref === "steel-knight");
  P["body:steel-knight"] = { onDeath(u) { if (u.side !== "mon") return; for (const o of knights(u)) { if (o.knightPairOn) { o.knightPairOn = false; o.prot -= 1; }
      if (!o.knightRaged) { o.knightRaged = true; o.prot = Math.max(0, o.prot - 2); buff(o, "knightrage", {}); fx(o, "ярость стали", "bad"); log(`${o.name}: брат пал — ярость стали!`, "bad"); } } } };
  { const ps = B.sphinxRiddle; B.sphinxRiddle = function (S) { if (ps) ps.apply(this, arguments); try { for (const m of B.mons().filter(m => m.ref === "steel-knight" && alive(m))) { if (knights(m).length && !m.knightPairOn) { m.knightPairOn = true; m.knightWasPair = true; m.prot += 1; } } for (const o of S.units || []) passOn(o, "body:twaura"); } catch (e) { console.error("steel-knight:", e); } }; }
  P["steel-knight"] = {};
  { const prevPA = B.protAura; B.protAura = t => { let v = prevPA ? prevPA(t) : 0; if (!t || t.isObj || !B.S) return v;
      if (t.side === "hero" || (t.pass || []).includes("steel-knight")) { const mine = (t.pass || []).includes("steel-knight"), near = liveAllies(t, 1).filter(a => a.side === t.side && !a.summon);
        if (t.side === "hero" && ((mine && near.length) || near.some(a => (a.pass || []).includes("steel-knight")))) v += 1; } return v; }; }
  A["steel-knight"] = { time: "action", tgt(u) { const a = atkFor(u, "melee"); return specUnit(u, "Стальной натиск: враг в досягаемости", a ? B.attackTargets(u, a).filter(t => !t.isObj) : [], B.cellsWithin(u, 1)); },
    can(u) { const a = atkFor(u, "melee"); if (!a) return "нужна атака ближнего боя"; return B.attackTargets(u, a).some(t => !t.isObj) ? true : "рядом нет врага"; },
    async run(u, pk, ctl) { const t = pk.unit, a = atkFor(u, "melee"); if (!t || !a) return false; const r1 = await B.doAttack(u, t, a, { onCommit: () => { B.commitAttack(u, a, t); ctl.commit(); } }); if (r1 && r1.cancelled) ctl.commit();
      let r2 = null; if (alive(t) && !t.down && alive(u) && !u.down) r2 = await B.doAttack(u, t, a, { free: true });
      if (r1 && r1.hit && r2 && r2.hit && alive(t) && !t.down) { B.knock(t, u); fx(t, "сбит с ног", "bad"); } return true; },
    ai(u) { if (u.side === "mon") return null; const a = atkFor(u, "melee"); const ts = a ? B.attackTargets(u, a).filter(t => !t.isObj) : []; return ts.length ? { unit: ts[0], score: 10 } : null; } };
  // Облачный певец: песня с высоты, «Песня полёта», «Зов вершин»
  P["cloud-singer"] = {};
  const singPull = async (u, t, n) => { for (let i = 0; i < n; i++) { if (!alive(t) || t.down || dist(u, t) <= 1) break; const sx = Math.sign(u.x - t.x), sy = Math.sign(u.y - t.y), nx = t.x + sx, ny = t.y + sy; if (!B.canStand(t, nx, ny)) break; const from = [t.x, t.y]; t.x = nx; t.y = ny; B.breakGrapples(t); const g = ui(); if (g) await g.animMove(t, from, [nx, ny]); } };
  A["cloud-singer"] = { time: "action", state(u) { return u.side === "mon" ? { cd: 2 } : {}; }, tgt() { return { type: "none" }; }, can(u) { return liveFoes(u, 4).length ? true : "нет врагов в 4 клетках"; },
    async run(u, pk, ctl) { const ts = liveFoes(u, 4).filter(e => B.visibleTo(u, e)); if (!ts.length) return false; ctl.commit(); ui() && ui().banner(u.side === "mon" ? "Песня с высоты" : "Зов вершин"); const dc = u.side === "mon" ? 15 : dcOf(u, "cha");
      for (const t of ts) { const sv = await save(t, "wis", dc, u.side === "mon" ? "Песня с высоты" : "Зов вершин", ["charm"], u); if (sv.ok || !alive(t) || t.down) continue;
        if (u.side === "mon") await B.applyDamage(u, t, [{ v: roll(1, 8).total, dt: "thunder", label: "Песня с высоты" }], { src: u });
        if (alive(t) && !t.down) { await singPull(u, t, 2); if (u.side === "hero") { addStatus(t, "taunted", { k: Infinity, data: { by: u.id, ...durEnd(t, 1) } }); } fx(t, "притянут песней", "bad"); } } return true; },
    ai(u) { const n = liveFoes(u, 4).filter(e => B.visibleTo(u, e)).length; return n ? { score: 5 + n * 3 } : null; } };
  // Командор ордена шестерней: приказ, «Командный голос»
  P["gear-commander"] = {};
  { const prevAura = P["body:twaura"]; prevAura.attackMods = function (u, ctx) { const ow = u.summon && u.owner ? B.byId(u.owner) : null; if (ow && ow.side === u.side && (ow.pass || []).includes("gear-commander")) ctx.mods.push({ l: "Командный голос", v: 2 }); };
    prevAura.dmgOut = function (u, { o }) { const ow = u.summon && u.owner ? B.byId(u.owner) : null; return ow && ow.side === u.side && (ow.pass || []).includes("gear-commander") && o && o.ctx ? 2 : 0; }; }
  const orderPool = (u, r) => liveAllies(u, r).filter(a => B.canAct(a) && (a.atk || []).length && (B.attacksOf ? B.attacksOf(a) : a.atk).some(x => B.attackTargets(a, x).some(t => !t.isObj)));
  const orderAttack = async (u, a) => { const list = (B.attacksOf ? B.attacksOf(a) : a.atk).filter(x => B.attackTargets(a, x).some(t => !t.isObj)); const atk = list[0]; if (!atk) return false; const ts = B.attackTargets(a, atk).filter(t => !t.isObj).sort((p, q) => p.hp - q.hp);
    log(`${u.name} приказывает: ${a.name} атакует!`, "skill"); fx(a, "приказ", "good"); await B.doAttack(a, ts[0], atk, { free: true }); return true; };
  A["gear-commander"] = { time: "bonus", tgt(u) { return specUnit(u, "Приказ: союзник в 6 клетках", orderPool(u, 6), B.cellsWithin(u, 6), "heal"); }, can(u) { return orderPool(u, 6).length ? true : "некому приказать"; },
    async run(u, pk, ctl) { const a = pk.unit; if (!a) return false; ctl.commit(); return (await orderAttack(u, a)) || true; },
    ai(u) { if (u.side === "mon") return null; const al = orderPool(u, 6).sort((p, q) => (q.atk[0] && q.atk[0].dmg ? q.atk[0].dmg.n * q.atk[0].dmg.s : 0) - (p.atk[0] && p.atk[0].dmg ? p.atk[0].dmg.n * p.atk[0].dmg.s : 0)); return al.length ? { unit: al[0], score: 8 } : null; } };
  P["body:gear-commander"] = { async turnStartAsync(u) { if (u.side !== "mon" || !alive(u) || u.down || !B.canAct(u)) return; const al = orderPool(u, 6); if (!al.length) return; await orderAttack(u, al[rnd(al.length)]); } };
  // Повелитель бурь: смена ветра, «Попутный ветер»
  const WDIRS = [[0, -1], [0, 1], [1, 0], [-1, 0]];
  P["storm-lord"] = { attackMods(u, ctx) { if (u.side === "hero" && isRanged(ctx)) ctx.mods.push({ l: "Попутный ветер", v: 1 }); } };
  P["body:storm-lord"] = { turnStart(u) { const S = B.S; if (!S || u.side !== "mon") return; if (u.windAt != null && S.round - u.windAt < 2) return; u.windAt = S.round;
      const hs = liveFoes(u), shooters = hs.filter(e => e.hero && B.attacksOf && B.attacksOf(e).some(a => a.kind !== "melee"));
      const score = ([dx, dy]) => (shooters.length ? shooters : hs).reduce((a, e) => a + (((u.x - e.x) * dx + (u.y - e.y) * dy) < 0 ? 1 : 0), 0) + Math.random() * 0.5;          // ветер дует от него к героям: стрелы героев летят против ветра
      const d = WDIRS.slice().sort((p, q) => score(q) - score(p))[0]; setWind(u, d[0], d[1], 2); } };
  A["storm-lord"] = { time: "action", tgt(u) { return { type: "cell", prompt: "Смена ветра: клетка рядом — куда дует ветер", cells: WDIRS.map(([dx, dy]) => [u.x + dx, u.y + dy]).filter(([x, y]) => B.inB(x, y)), kind: "move" }; }, can() { return true; },
    async run(u, pk, ctl) { const c = pk.cell; if (!c) return false; const dx = Math.sign(c[0] - u.x), dy = Math.sign(c[1] - u.y); if (!dx === !dy) return false; ctl.commit(); setWind(u, dx, dy, 3); return true; },
    ai(u) { if (u.side === "mon") return null; return null; } };
  { const prevAS = B.arrowSafe; B.arrowSafe = u => !!(u && (u.pass || []).includes("storm-lord")) || (prevAS ? prevAS(u) : false); }
  B.fillActiveTimes();
})();
