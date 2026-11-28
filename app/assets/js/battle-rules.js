/* Тактический бой: правила — броски, атака, урон, спасброски, лечение, смерть, движение с реакциями, начало и конец хода.
   Игрок бросает сам через окно броска (battle-dice.js); монстры и режим «Авто» бросают автоматически. См. docs/battle.md. */
(function () {
  const B = window.Battle, D = B.D;
  const { rnd, d, roll, fmtDice, sleep, amod, sg, clamp, log, inB, key, dist, distCell, footprint, alive, live, enemiesOf, alliesOf, occupant, has, addStatus, removeStatus, tickStatuses,
    hookAll, hookSum, hookAny, coverBetween, speedOf, terrain, tinfo, ABIL_RU, SKILL_ABIL, SKILL_RU } = B;
  const ui = () => (B.UI && B.UI.active ? B.UI : null);
  const units = () => B.S.units;
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  /* ===== сессии бросков ===== */
  // Кто бросает кубики за существо: "ui" — игрок на этом экране, "remote" — игрок онлайн на своём телефоне, "auto" — игра (battle-net.js решает для онлайна).
  const ctlOf = u => { const r = B.netCtl && B.netCtl(u); if (r) return r; return (u.side === "mon" || u.summon ? "auto" : (B.S.opts.autoHeroes ? "auto" : "ui")); };        // призванные существа бросают сами
  function d20Core(o) {
    const adv = (o.adv || []).length > 0, dis = (o.dis || []).length > 0, mode = adv && !dis ? "adv" : dis && !adv ? "dis" : null;
    const a = d(20), b = mode ? d(20) : null, nat = mode === "adv" ? Math.max(a, b) : mode === "dis" ? Math.min(a, b) : a;
    const sum = (o.mods || []).reduce((s, m) => s + m.v, 0);
    return { dice: mode ? [a, b] : [a], nat, mode, sum, total: nat + sum };
  }
  function autoSession() {
    return { auto: true,
      async d20(o) { const r = d20Core(o); if (window.Sfx && !B.cfg.fast) { if (r.nat === 1) Sfx.cue("fail"); else if (r.nat === 20) Sfx.cue("crit"); } return Object.assign(r, { auto: true }); },
      async dice(o) { const r = roll(o.n, o.s); return { rolls: r.rolls, sum: r.total, auto: true }; },
      note() {}, async finish() {}, close() {} };
  }
  function session(u, meta) {
    const c = ctlOf(u);
    // Броски монстров и призванных тоже видны всем: окно с кубиками само бросает и закрывается (кнопка «Пропустить» — сразу к результату). Без окна: быстрые симуляции, режим «Авто», настройка «Пропускать броски».
    const showAuto = c === "auto" && B.Dice && ui() && !B.cfg.fast && !B.S.opts.autoHeroes && !((typeof state !== "undefined" && state && state.settings) || {}).skipDice && ((typeof state !== "undefined" && state && state.settings) || {}).monDice !== false && (!B.Net || !B.Net.isClient || !B.Net.isClient());
    const s = c === "remote" && B.Net ? B.Net.remoteSession(u, meta, autoSession) : (c === "ui" && B.Dice && ui() ? B.Dice.session(u, meta) : showAuto ? B.Dice.session(u, { ...meta, autoPlay: true }) : autoSession(u, meta));
    return B.Net && B.Net.watch ? B.Net.watch(u, meta, s) : s;          // онлайн: остальные игроки видят этот бросок
  }
  // Перебросы: расовое «Наследие обряда» (кости урона рукопашной атаки, раз в ход) и «Вдохновение» героя (любой бросок).
  function rerollOptions(u, kind, ctx = {}) {
    const out = [];
    if (u.side !== "hero") return out;
    if (kind === "damage" && ctx.melee && D.race[u.race] && D.race[u.race].reroll === "rite" && !(u.t && u.t.riteUsed)) out.push({ id: "rite", label: "Наследие обряда", spend: () => { u.t.riteUsed = true; } });
    if ((u.insp || 0) > 0 && !(u.fat >= 3)) out.push({ id: "insp", label: "Переброс", spend: () => { u.insp--; if (u.hero) u.hero.insp = u.insp; } });
    return out;
  }
  Object.assign(B, { session, ctlOf, d20Core, rerollOptions, autoSession });

  /* ===== здоровье ===== */
  function setHp(u, v) { u.hp = clamp(Math.round(v), 0, u.maxHp); if (u.hero) u.hero.hp = u.hp; }
  function setMp(u, v) { const old = u.mp; u.mp = clamp(Math.round(v), 0, u.maxMp); if (u.hero) u.hero.mp = u.mp; if (u.mp !== old && B.S && B.S.phase === "fight") { const g = ui(); if (g && g.fxMana) g.fxMana(u, u.mp - old); }          // синее число над бойцом (12.11)
    if (u.hero && u.mp < old && B.staffCharge) B.staffCharge(u, old - u.mp); }          // посох разрядов копит потраченную ману
  const canAct = u => alive(u) && !u.down && !has(u, "unconscious") && !has(u, "stable") && !has(u, "paralyzed") && !has(u, "encased") && !has(u, "trolldown") && !has(u, "underground");          // закопавшийся землекоп не действует и не реагирует
  function revive(u) {
    removeStatus(u, "unconscious"); removeStatus(u, "stable"); removeStatus(u, "prone"); u.down = false; u.deathSaves = { ok: 0, fail: 0 };          // вылечили — сразу на ногах (автор 03.11)
    log(`${u.name} приходит в себя.`, "good"); const g = ui(); if (g) g.fxText(u, "в сознании", "good");
  }
  function heal(u, n, src) {
    if (!alive(u) && !(u.down && !u.dead)) return 0;
    if (has(u, "noheal")) { log(`${u.name}: раны не затягиваются.`); const g = ui(); if (g) g.fxText(u, "не лечится", "bad"); return 0; }
    const before = u.hp; setHp(u, u.hp + n);
    const got = u.hp - before;
    if (got > 0 && B.afterHeal) { try { B.afterHeal(u, got, src); } catch (e) { console.error(e); } }          // метка смерти снимается лечением (15.11)
    if (before === 0 && u.hp > 0 && u.down && !u.dead) revive(u);
    if (got > 0) {
      log(`${u.name} восстанавливает ${got} ОЗ.`, "good"); const g = ui(); if (g) g.fxHeal(u, got);
      if (removeStatus(u, "bleeding")) log(`${u.name}: кровотечение остановлено.`, "good");              // лечение останавливает кровотечение
    }
    return got;
  }
  // Эффекты «до начала (конца) хода» выбывшего (погиб, сбежал) никогда не кончились бы сами — снимаем сразу; временные ОЗ «Боевого рёва» уходят с ним.
  function dropOwnedStatuses(u) {
    for (const o of units()) for (const c of [...o.conds]) if (c.data && (c.data.endAtStartOf === u.id || c.data.endAtEndOf === u.id)) {
      if (c.id === "roar" && o.tempSrc === "roar") { o.temp = 0; o.tempSrc = null; }
      removeStatus(o, c.id);
    }
  }
  B.dropOwnedStatuses = dropOwnedStatuses;
  // Хватка рвётся, когда держащий и пленник разошлись дальше 1,5 м (оттолкнули, притянули, перенесли).
  function breakGrapples(u) {
    const mine = has(u, "grappled");
    if (mine) { const h = B.byId(mine.data.by); if (!h || !alive(h) || dist(u, h) > 1) removeStatus(u, "grappled"); }
    for (const o of live()) { const g = has(o, "grappled"); if (g && g.data.by === u.id && dist(u, o) > 1) removeStatus(o, "grappled"); }
  }
  B.breakGrapples = breakGrapples;
  // Записать убитого врага в награды. Не из списка встречи (призван крысоловом/чернокрылом, мимик) — дописывается в ev.list.
  B.regKill = (u, by) => {
    const S = B.S, ev = S && S.ev; if (!ev || !Array.isArray(ev.list) || u.side !== "mon" || u.noReward) return false;          // отзвуки звонаря и изваянные слуги скульптора наград не дают (03.11)
    if (!(u.idx >= 0 && ev.list[u.idx])) { const id = u.ref || (u.mon && u.mon.id); if (!id || !MONSTERS.some(m => m.id === id)) return false; u.idx = ev.list.length; ev.list.push(id); }
    if (S.killed.includes(u.idx)) return true;
    S.killed.push(u.idx); (S.killedBy ||= {})[u.idx] = (() => { const k = by && by.summon && by.owner ? B.byId(by.owner) : by; return k && k.hero ? (typeof k.hero === "object" ? k.hero.id : k.hero) : null; })();          // кто добил: герой или его призванное существо (засчитывается хозяину)
    return true;
  };
  function kill(u, by) {
    const S = B.S; if (!u.alive) return;
    if (u.side === "hero" && !u.summon && B.saintSave && B.saintSave(u)) { revive(u); setHp(u, u.maxHp); return; }          // браслет святой 5 ур.: святая гибнет вместо призвавшего (17.11)
    u.alive = false; setHp(u, 0);
    try { hookAll(u, "onDeath", { by }); } catch (e) {}          // подкидыш лопается слизью и т. п.
    if (u.side === "mon" && B.regKill(u, by)) log(`${u.name} убит.`, "kill");          // вражеские призванные (крысы, вороны) и выскочивший мимик тоже дают обычные награды
    else if (u.summon || u.side === "mon") log(`${u.name} ${u.kind === "double" ? "рассеивается" : "гибнет"}.`, "kill");
    else { u.dead = true; u.down = true; if (u.hero) u.hero.dead = true; log(`${u.name} погибает.`, "bad"); }
    if (B.onDown) B.onDown(u, true);                                                // тела павших, двойники и зоны хозяина, концентрация
    for (const o of live()) { const g = has(o, "grappled"); if (g && g.data.by === u.id) removeStatus(o, "grappled"); }
    dropOwnedStatuses(u);                                                           // «до начала/конца хода» умершего не наступит
    const g = ui(); if (g) g.fxDeath(u);
  }
  async function dropToZero(u, left, o) {
    // «Упрямая плоть» и подобные пассивки — шанс остаться на 1 ОЗ.
    for (const id of u.pass) { const P = B.P && B.P[id]; if (P && P.beforeZero) { const r = await P.beforeZero(u, { left, o }); if (r) { setHp(u, typeof r === "number" ? r : 1); return; } } }          // число — сколько ОЗ оставить (пугало: половина)
    if (u.side === "mon" || u.summon) { kill(u, o.src); return; }
    if (left >= u.maxHp) { kill(u, o.src); return; }                      // мгновенная смерть
    u.down = true; setHp(u, 0); u.deathSaves = { ok: 0, fail: 0 };
    removeStatus(u, "hidden");
    addStatus(u, "unconscious", { k: Infinity }); addStatus(u, "prone", { k: Infinity });
    for (const c of [...u.conds]) if (["grappled", "restrained", "pinned", "frightened", "dazzled", "poisoned", "dodging", "guarded", "rush", "envenomed", "blinded", "buried", "paralyzed", "fooled", "lured", "fuse", "eyepeck", "emerged", "underground"].includes(c.id)) removeStatus(u, c.id);
    for (const o of live()) { const gr = has(o, "grappled"); if (gr && gr.data.by === u.id) removeStatus(o, "grappled"); }      // без сознания хватку не держат
    log(`${u.name} падает без сознания!`, "bad");
    const g = ui(); if (g) g.fxText(u, "без сознания", "bad");
    if (B.onDown) B.onDown(u, false);
  }
  async function failDeathSave(u, n, crit) {
    u.deathSaves.fail += n;
    log(`${u.name}: провал спасброска от смерти (${u.deathSaves.fail}/3).`, "bad");
    if (u.deathSaves.fail >= 3) kill(u, null);
  }
  /* Урон: parts — [{v, dt, label}]. Учитывает уязвимости, сопротивления, плоские поправки пассивок, мокроту и временные ОЗ. */
  const PHYS_DT = ["pierce", "slash", "bludgeon"], NO_PROT = ["Кровотечение", "Хватка", "Укус в ноги"];          // урон «изнутри» Защита не режет
  async function applyDamage(src, tgt, parts, o = {}) {
    if (parts && B.igniteAround && parts.some(p => p.dt === "fire" && p.v > 0)) B.igniteAround(tgt);          // огонь поджигает паутину и сухую траву рядом
    if (o.splash && src && tgt.hero && B.dodgeSplash && B.dodgeSplash(src, tgt)) return { total: 0, absorbed: 0, notes: ["уклонение"] };          // доспех-мираж: область, где носитель не главная цель
    if (src && src !== tgt && src.side === tgt.side && tgt.hero && B.wearsRing && B.wearsRing(tgt)) { log(`${tgt.name}: кольцо братского духа гасит урон от ${src.name}.`, "good"); return { total: 0, absorbed: 0, notes: ["братский дух"] }; }
    if (src && tgt.hero && o.ctx && o.ctx.atk && o.ctx.atk.kind === "ranged" && !o.noReflect && B.mirrorTry) { const rf = await B.mirrorTry(src, tgt, parts); if (rf) return rf; }          // зеркальный щит
    if (src && !o.ctx && !o.pure && !o.noAbilParts && parts && parts.length) hookAll(src, "abilityParts", { tgt, parts, o });          // урон умением: «Сердце пустыни» добавляет урон землёй
    const enc = has(tgt, "encased");
    if (enc && parts.length) {          // «Кристальная тюрьма»: урон бьёт по кристаллу; дробящий — двойной; цель не ранена
      const dmg = parts.reduce((a, p) => a + (p.v > 0 ? p.v * (p.dt === "bludgeon" ? 2 : 1) : 0), 0);
      enc.data.hp -= dmg; const g0 = ui(); if (g0) g0.fxText(tgt, "кристалл", "");
      log(`${tgt.name} в кристалле: удар по кристаллу (${dmg}), осталось ${Math.max(0, enc.data.hp)}.`);
      if (enc.data.hp <= 0) { removeStatus(tgt, "encased"); log(`Кристалл вокруг ${tgt.name} разбит.`, "good"); }
      return { total: 0, absorbed: dmg, notes: ["кристалл"] };
    }
    let total = 0, phys = 0; const notes = [];
    const sw = o.ctx && o.ctx.atk && o.ctx.atk.w;          // оружие в серебряной соли: +1к4 светлого урона по нежити, духам и спектральным
    if (sw && sw.salt && tgt.mon && (B.isSpectral(tgt) || /Нежить|Дух|Призрак/i.test(tgt.mon.type || ""))) parts = [...parts, { v: roll(1, 4).total, dt: "radiant", l: "Серебряная соль" }];
    // Плоские прибавки атакующего считаются один раз на всю атаку (к первой части урона): «Стая вокруг» волколака — себе и союзникам рядом.
    let outFlat = 0;
    if (src && o.ctx) { outFlat += hookSum(src, "dmgOut", { tgt, o }); let aura = 0; for (const a of alliesOf(src)) aura = Math.max(aura, hookSum(a, "dmgAura", { ally: a, src, tgt, o })); outFlat += aura; }          // аура одноимённых эссенций не складывается
    const memo = {};                                                                    // «один раз на удар» для хуков dmgFlat (например, «Латы из костей» режут общий урон, а не каждую часть)
    for (const p of parts) {
      let v = p.v; if (!(v > 0)) continue;
      if (B.physBlocked && B.physBlocked(src, tgt, p.dt, o.ctx && o.ctx.atk)) { notes.push("призрак: обычный урон не проходит"); continue; }          // спектральные: физический урон не ранит (кроме атак драконов)
      if (outFlat) { v += outFlat; outFlat = 0; }                                       // прибавка — часть урона: уязвимость и сопротивление считаются и от неё
      const wetBonus = (p.dt === "cold" || p.dt === "lightning") && has(tgt, "wet") ? roll(1, 4).total : 0;
      if (wetBonus) { v += wetBonus; notes.push(`промок +${wetBonus}`); }
      if (p.dt === "fire" && B.fireOn) B.fireOn(tgt);                                    // любой огонь по рою паучат уничтожает его
      if (tgt.vuln.includes(p.dt) || hookAny(tgt, "vulnerable", { dt: p.dt }) || (tgt.hero && D.race[tgt.race] && (D.race[tgt.race].vuln || []).includes(p.dt))) { v *= 2; notes.push("уязвим"); }
      else if (p.dt === "radiant" && tgt.mon && typeof monCat === "function" && monCat(tgt.mon) === "undead") { v = Math.ceil(v * 1.5); notes.push("нежить: свет жжёт"); }          // 12.11 (автор): нежить получает повышенный урон от света (×1,5 — черновик)
      if (tgt.resist.includes(p.dt) || hookAny(tgt, "resist", { dt: p.dt }) || ((has(tgt, "faithwall") || has(tgt, "petrified")) && PHYS_DT.includes(p.dt))) {          // «Стена веры» мраморного стража (03.11)
      v = Math.floor(v / 2); notes.push("сопротивление"); }
      const exd = tgt.extraTaken && tgt.extraTaken[p.dt]; if (exd) { const xd = B.parseDice(exd), xr = roll(xd.n, xd.s).total; v += xr; notes.push(`чувствительность +${xr}`); }       // «Боится огня», «Холод жжёт»
      v += hookSum(tgt, "dmgFlat", { dt: p.dt, melee: o.melee, o, src, v, memo });
      if (tgt.coldSlow && p.dt === "cold" && v > 0) addStatus(tgt, "slowed", { k: 1, when: "end", data: { add: -2 } });          // «Холод сковывает»: −3 м скорости до конца хода
      if (!o.pure) v += hookSum(src || { pass: [] }, "dmgBonusVs", { dt: p.dt, tgt, o, melee: o.melee });
      if (v < 1 && p.v > 0 && hookAny(tgt, "dmgMin1", { dt: p.dt })) v = 1;
      total += Math.max(0, v); if (PHYS_DT.includes(p.dt) && !NO_PROT.includes(p.label)) phys += Math.max(0, v);
    }
    for (const id of tgt.pass) { const P = B.P && B.P[id]; if (P && P.dmgTotal) total = P.dmgTotal(tgt, { total, o, src, notes }); }
    if (tgt.mprot && src && !o.pure && total > 0 && (!o.ctx || (o.ctx.atk && (o.ctx.atk.mana || o.ctx.atk.magic || o.ctx.atk.dt === "arcane")))) { const k = Math.min(total, tgt.mprot); total -= k; notes.push(`магическая броня −${k}`); }          // «Магическая броня» (15.11): урон способностей и магических атак
    total = Math.max(0, total);
    { // Защита (вариант Б, решение автора 02.11): вычитается из физического урона попадания; от попадания остаётся хотя бы 1; крит пробивает половину Защиты (черновик)
      const pr = Math.max(0, (tgt.prot || 0) + (B.protAura ? B.protAura(tgt) : 0) + (tgt.conds || []).reduce((q, c) => q + ((c.data && c.data.prot) || 0), 0) + ((o.ctx && o.ctx.protPlus) || 0) - ((o.ctx && o.ctx.protIgnore) || 0));          // двуручное оружие пробивает 1 Защиты
      if (pr > 0 && phys > 0 && total > 0 && !o.pure) { let cut = Math.min(o.crit ? Math.floor(pr / 2) : pr, phys - 1, total - 1); if (D.protMaxShare) cut = Math.min(cut, Math.floor(phys * D.protMaxShare)); if (cut > 0) { total -= cut; notes.push(`защита −${cut}`); } }
    }
    { const a = o.ctx && o.ctx.atk, pm = a && (a.twin || a.pairArmor) && a.dmgMult;          // парный удар (02.11): сначала Защита, потом ×0,6 — иначе броня съедала урон клинков целиком
      if (pm && pm !== 1 && total > 0) total = Math.max(1, Math.floor(total * pm)); }
    const fb = has(tgt, "fistblock"); if (fb && o.melee && total > 0) { const fr = roll(1, 4).total + Math.max(0, amod(tgt.abil.dex)); total = Math.max(0, total - fr); notes.push(`блок кулаками −${fr}`); }          // две перчатки: «Блок кулаками»
    if (o.reduce && total > 0) { const rd = B.parseDice(o.reduce.dice), rr = roll(rd.n, rd.s).total; total = Math.max(0, total - rr); notes.push(`${o.reduce.label || "щит"} −${rr}`); }          // «Принять удар» с ростовым щитом
    if (total > 0 && !o.shared && B.shareDamage) total = await B.shareDamage(src, tgt, total, o);          // «Обет защиты»: союзник рядом принимает часть урона (03.11)
    const absorbed = Math.min(tgt.temp || 0, total); tgt.temp = (tgt.temp || 0) - absorbed;
    const left = total - absorbed;
    if (src && left > 0 && src.id !== tgt.id) tgt.lastHitBy = src.id;
    const wasDown = tgt.down && tgt.hp === 0;
    const g = ui();
    if (left > 0) {
      if (wasDown && !tgt.dead) { setHp(tgt, 0); if (g) g.fxHit(tgt, left, parts[0] ? parts[0].dt : "bludgeon", !!o.crit); await failDeathSave(tgt, o.crit ? 2 : 1); }
      else {
        const before = tgt.hp;
        setHp(tgt, before - left);
        if (g) g.fxHit(tgt, left, parts[0] ? parts[0].dt : "bludgeon", !!o.crit);
        if (tgt.hp <= 0) await dropToZero(tgt, left - before, { ...o, src, dt: parts[0] ? parts[0].dt : null, taken: left });
      }
      if (tgt.alive) hookAll(tgt, "onDamaged", { src, total: left, o });
      if (tgt.alive && left > 0 && B.coldHit) await B.coldHit(src, tgt, parts);          // удар холодом ледяной твари студит героя
      if (tgt.alive && left > 0 && tgt.hp < tgt.maxHp * 0.6 && tgt.hp + left >= tgt.maxHp * 0.6) for (const w of B.live()) if (w.side !== tgt.side && !w.down) hookAll(w, "foeBloodied", { tgt, src });          // ОЗ врага упали ниже 60 % (жрец крови, v116)
      if (tgt.alive && !tgt.down && tgt.conc && B.concCheck) await B.concCheck(tgt, left);
      if (tgt.alive && B.hookAllAsync) await B.hookAllAsync(tgt, "onDamagedAsync", { src, total: left, o });
    } else if (g && total > 0) g.fxText(tgt, "поглощено", "");
    else if (g) g.fxText(tgt, "0", "");
    return { total: left, absorbed, notes };
  }
  Object.assign(B, { setHp, setMp, canAct, revive, heal, kill, applyDamage, dropToZero });

  /* ===== контекст атаки ===== */
  function seesTarget(a, t) { return !has(a, "deceived") || has(a, "deceived").data.by !== t.id; }
  // Невидимку («Растворение») не видит никто, кроме тех, кто чует её вибрацией или слепым зрением.
  function isInvisibleTo(e, t) {
    const h = has(t, "hidden"); if (!(h && h.data && h.data.invis)) return false;
    const d = dist(e, t);
    return !((e.tremor && d <= e.tremor && !B.isFlying(t)) || (e.blind && d <= e.blind));
  }
  // Видит ли e существо t: слепой, засыпанный и закопанный не видят никого, невидимку видят только особым чувством.
  function canSeeUnit(e, t) { return !(has(e, "blinded") || has(e, "buried") || has(e, "underground")) && !isInvisibleTo(e, t); }
  B.isInvisibleTo = isInvisibleTo; B.canSeeUnit = canSeeUnit;
  function attackCtx(att, tgt, atk, o = {}) {
    const melee = atk.kind === "melee", d0 = dist(att, tgt);
    const ctx = { att, tgt, atk, o, melee, d0, mods: [], adv: [], dis: [], notes: [], consume: [], extra: [], cover: 0, ac: tgt.ac, acNotes: [], autoCrit: false, autoHit: false };
    if (atk.parts) ctx.mods.push(...atk.parts); else ctx.mods.push({ l: "Бонус атаки", v: atk.hit });
    if (atk.penalty) ctx.mods.push({ l: atk.penaltyLabel || "Штраф", v: atk.penalty });
    if (has(att, "warcry")) { ctx.adv.push("Боевой клич"); ctx.consume.push([att, "warcry"]); }          // вождь орков: преимущество на первую атаку
    { const hm = has(tgt, "hawkmark"); if (hm && hm.data.side === att.side) ctx.mods.push({ l: "Метка сокола", v: 2 }); }          // «Метка с высоты»: +2 союзникам метящего
    if (has(att, "fumbled")) { ctx.mods.push({ l: "Неловкость (крит. промах)", v: -3 }); ctx.consume.push([att, "fumbled"]); }          // решение автора 01.11
    if (atk.kind === "ranged" && atk.w && /bow$/.test(atk.w.id) && dist(att, tgt) >= 4) { ctx.mods.push({ l: "Лук: дальний выстрел", v: 1 }); ctx.dmgPlus = (ctx.dmgPlus || 0) + 2; ctx.notes.push("лук на 4+ кл.: +1 к попаданию, +2 урона"); }          // решение автора 01.11 (числа — черновик)
    if (att.fat >= 3) ctx.mods.push({ l: "Усталость", v: -2 }); else if (att.fat === 2) ctx.mods.push({ l: "Усталость", v: -1 });
    if (has(att, "weakened")) ctx.mods.push({ l: "Ослаблен", v: -1 });
    if (atk.stretch && d0 > 1) { if (atk.stretchPen) ctx.mods.push({ l: "Посох на 2 клетки", v: atk.stretchPen }); else ctx.dis.push("копьё на 2 клетки"); }                                        // решение автора: копьё достаёт на клетку дальше, но с помехой
    if (o.bonusHit) ctx.mods.push({ l: o.bonusLabel || "Бонус", v: o.bonusHit });
    if (o.dis) ctx.dis.push(...o.dis);
    if (o.dmgPlus) ctx.dmgPlus = (ctx.dmgPlus || 0) + o.dmgPlus;
    // состояния атакующего
    if (has(att, "prone")) ctx.dis.push("атакует лёжа");
    // отравление помех не даёт (решение автора): только урон ядом и метка
    const fr = has(att, "frightened"); if (fr) ctx.dis.push("испуган");
    if (has(att, "restrained")) ctx.dis.push("опутан");
    if (has(tgt, "encased")) ctx.dis.push("цель в кристалле");
    if (has(att, "miredDis")) { ctx.dis.push("увяз в топи"); ctx.consume.push([att, "miredDis"]); }
    if (has(att, "dazzled")) { ctx.dis.push("ослеплён вспышкой"); ctx.consume.push([att, "dazzled"]); }
    if (has(att, "blinded") || has(att, "buried")) ctx.dis.push("ослеплён");
    const fl = has(att, "fooled"); if (fl && !fl.data.atkUsed) { ctx.dis.push("обманут"); ctx.consume.push([att, "fooled:atk"]); }
    if (has(att, "cursed")) ctx.dis.push("проклятие предков");
    if (att.fearsLight && B.brightAt && B.brightAt(att)) ctx.dis.push("боится яркого света");
    if (att.sight && d0 > att.sight && !(att.tremor && d0 <= att.tremor && !B.isFlying(tgt))) ctx.dis.push("плохое зрение");
    if (B.dustBlocks && B.dustBlocks(att, tgt)) ctx.dust = true;                                       // густая пыль: преимущество на дальние атаки сводится на нет (решение автора), помехи самой по себе нет
    if (!seesTarget(att, tgt)) ctx.dis.push("потерял цель из виду");
    const hid = has(att, "hidden"); ctx.hiddenData = hid ? { ...hid.data } : null;
    if (hid && !(tgt.tremor && dist(att, tgt) <= tgt.tremor && !B.isFlying(att)) && !(tgt.blind && dist(att, tgt) <= tgt.blind)) { ctx.adv.push("атакует из укрытия"); }
    if (hid) ctx.consume.push([att, "hidden"]);
    const dtg = has(tgt, "deceived"); if (dtg && dtg.data.by === att.id) ctx.adv.push("цель потеряла вас из виду");
    if (!o.noFlank && (melee || d0 <= 1) && units().filter(x => x !== att && x.side === att.side && alive(x) && !x.down && !x.escaped && dist(x, tgt) <= 1).length >= 2) ctx.adv.push("цель в окружении союзников");          // решение автора: ≥2 союзника атакующего вплотную к цели
    if (isInvisibleTo(att, tgt)) ctx.dis.push("цель невидима");                                           // «Растворение»: бьют наугад, не видя цели
    if (has(tgt, "cursed")) ctx.extra.push({ n: 1, s: 4, b: 0, dt: atk.dt, label: "Проклятие предков", critDouble: true });          // каждое попадание по проклятому — ещё +1к4
    const pm = has(tgt, "packmark");                                                                       // «Вожак стаи»: союзник вожака бьёт отмеченного с преимуществом
    if (pm && pm.data.by !== att.id) { const ldr = B.byId(pm.data.by); if (ldr && ldr.side === att.side && alive(ldr)) { ctx.adv.push("Вожак стаи"); ctx.consume.push([tgt, "packmark"]); } }
    const slw = has(att, "slowed"); if (slw && slw.data.disAtk) ctx.dis.push("скован");
    // состояния цели
    if (has(tgt, "prone")) { if (d0 <= 1) ctx.adv.push("цель сбита с ног"); else ctx.dis.push("цель лежит, далеко"); }
    if (has(tgt, "restrained")) ctx.adv.push("цель опутана");
    if (has(tgt, "starlit")) ctx.adv.push("цель отмечена падающей звездой");
    if (has(tgt, "blinded") || has(tgt, "buried")) ctx.adv.push(has(tgt, "buried") ? "цель засыпана" : "цель ослеплена");
    if (has(tgt, "paralyzed")) { ctx.adv.push("цель парализована"); if (d0 <= 1) ctx.autoCrit = true; }
    if (has(tgt, "unconscious") || has(tgt, "stable")) { ctx.adv.push("цель без сознания"); if (d0 <= 1) ctx.autoCrit = true; }
    if (has(tgt, "helped")) { ctx.adv.push("помощь союзника"); ctx.consume.push([tgt, "helped"]); }
    if (has(tgt, "dodging") && seesTarget(att, tgt)) ctx.dis.push("цель в обороне");
    if (has(tgt, "flicker")) { ctx.dis.push("мерцание"); ctx.consume.push([tgt, "flicker"]); }
    if (has(tgt, "grappled") && has(tgt, "grappled").data.by === att.id && melee) { /* держит — без бонуса */ }
    // дальнобойные
    if (!melee) {
      if (enemiesOf(att).some(e => e.id !== tgt.id && canAct(e) && dist(e, att) <= 1) || (d0 <= 1)) ctx.dis.push("враг вплотную");
      if (atk.range && d0 > atk.range[0]) ctx.dis.push("дальняя дистанция");
      if (att.side === "hero" && B.inDark(att) && !att.dv) ctx.dis.push("тьма");
    }
    if (B.S.pitDark && att.side === "hero" && !att.dv && !B.lightAt(att.x, att.y)) ctx.dis.push("кромешная тьма: без света");          // решение автора: на дне пещеры без света герой бьёт с помехой, даже с тёмным зрением
    // КД: укрытие и бонусы
    let cover = melee ? (d0 > 1 ? coverBetween(att, tgt) : 0) : coverBetween(att, tgt);
    const tc = tinfo(tgt.x, tgt.y); if (!melee && tc && tc.cover) cover = Math.max(cover, tc.cover);
    const wall = B.wallCover ? B.wallCover(att, tgt) : 0; if (wall) { cover = Math.max(cover, wall); ctx.notes.push("Живая стена"); }          // щитоносец между атакующим и целью
    if (cover && hookAny(att, "ignoreHalfCover", ctx) && cover <= 2) { cover = 0; ctx.notes.push("укрытие не мешает"); }
    ctx.cover = cover; if (cover) ctx.acNotes.push(`укрытие +${cover}`);
    let ac = tgt.ac + cover;
    const ign = (atk.acIgnore || 0); if (ign) { ac -= ign; ctx.acNotes.push(atk.acIgnoreLabel ? `${atk.acIgnoreLabel} −${ign}` : `пробивает броню −${ign}`); }          // булава, «Крушащий удар»
    if (has(tgt, "stunned")) { ac -= 2; ctx.acNotes.push("оглушён −2"); }
    if (has(tgt, "lunged")) { ac -= 1; ctx.acNotes.push("после выпада −1"); }
    if (has(tgt, "guarded")) { ac += 2; ctx.acNotes.push("прикрыт щитом +2"); }
    if (has(tgt, "pikeward") && melee) { ac += 1; ctx.acNotes.push("заслон пики +1"); }
    if (has(tgt, "shieldwall")) { ac += 2; ctx.acNotes.push("сомкнутый строй +2"); }          // «Сомкнуть строй» вожака стражи
    if (!melee) for (const a of alliesOf(tgt)) if (a !== tgt && has(a, "bastion") && alive(a) && B.lineCells(att, tgt).some(([x, y]) => footprint(a).some(([fx, fy]) => fx === x && fy === y))) { ac += 2; ctx.acNotes.push("укрытие за бастионом +2"); break; }
    for (const b of units()) if (b !== tgt && b.side === tgt.side && b.side !== att.side && has(b, "bastion") && alive(b) && dist(att, b) <= 4 && seesTarget(att, b)) { ctx.dis.push("провокация бастиона"); break; }
    const own = hookSum(tgt, "acBonus", ctx); if (own) { ac += own; ctx.acNotes.push(`пассивка ${sg(own)}`); }
    let aura = 0; for (const a of alliesOf(tgt)) aura = Math.max(aura, hookSum(a, "acAura", { ally: a, tgt, ctx }));
    if (aura && tgt.hero) { ctx.protPlus = (ctx.protPlus || 0) + aura; ctx.notes.push(`аура: Защита +${aura}`); }          // у героев аура «+КД» союзника даёт Защиту (решение автора 02.11)
    else if (aura) { ac += aura; ctx.acNotes.push(`стена щитов +${aura}`); }
    // 09.11 (автор: «вторая атака игнорирует броню»): Защита цели режет оба удара пары (v91 вычитала её один раз — тогда пара ×0,6 без модификатора была слабее одного клинка)
    if (melee && atk.w && atk.w.group !== "ranged" && typeof isTwoHandedWeapon === "function" && isTwoHandedWeapon(atk.w)) { ctx.protIgnore = (ctx.protIgnore || 0) + 1; ctx.notes.push("двуручное: −1 Защиты цели"); }          // решение автора 02.11
    else if (melee && atk.w && ["dagger", "twin-daggers", "spear"].includes(atk.w.id)) { ctx.protIgnore = (ctx.protIgnore || 0) + 1; ctx.notes.push("остриё ищет щель: −1 Защиты цели"); }          // кинжал и копьё били слишком слабо против брони (автор 02.11)
    // Полёт и тьма (решение автора 02.11): летящая цель +3 к Увороту, цель во тьме +2; тёмное зрение, слепое зрение и чувство вибраций атакующего в своём радиусе снимают бонус тьмы
    if (B.isFlying(tgt) && !has(tgt, "prone")) { ac += 3; ctx.acNotes.push("в полёте +3"); }
    if (B.inDark(tgt) && !B.seesInDark(att, tgt)) { ac += 2; ctx.acNotes.push("во тьме +2"); }
    ctx.ac = ac;
    if (!o.noPass) hookAll(att, "attackMods", ctx); hookAll(tgt, "defendMods", ctx);          // noPass: вторая атака «Двойного укуса» — без пассивок (автор 08.11)
    if (has(tgt, "owlmark")) ctx.adv.push("метка совы");
    if (has(att, "chilled")) ctx.dmgPlus = (ctx.dmgPlus || 0) - 2;          // «Касание без тепла»
    for (const c of att.conds || []) { const st = D.status[c.id]; if (st && st.atkDis) ctx.dis.push(st.name); if (st && c.data && c.data.atkMod) ctx.mods.push({ l: st.name, v: c.data.atkMod }); }          // «Визг», «Песок в глаза» — помеха на атаки (03.11)
    { const tn = has(att, "taunted"); if (tn && tn.data && tn.data.by && tgt.id !== tn.data.by && att.side === "hero") ctx.dis.push("насмешка"); }          // героя раздразнили: по другим целям — с помехой (угроза, 03.11)
    if (B.S && B.S.dust && B.S.dust.some(d => d.until >= B.S.round && footprint(tgt).some(([x, y]) => d.cells.some(([cx, cy]) => cx === x && cy === y)))) ctx.dis.push("пыльная завеса");
    if (B.windDis && atk && atk.kind !== "melee" && B.windDis(att, tgt)) ctx.dis.push("против ветра");          // ветер повелителя бурь (28.11)
    for (const a of alliesOf(att)) hookAll(a, "attackAura", { ally: a, att, tgt, ctx });          // «Пока король жив»
    for (const a of alliesOf(tgt)) if (a !== tgt) hookAll(a, "guardAura", { att, tgt, ctx });          // «Хранитель порога» гаргульи-стража (18.11)
    if (att.riddleDis) ctx.dis.push("загадка сфинкса");
    const ha = tinfo(att.x, att.y), ht = tinfo(tgt.x, tgt.y);                                              // высота: с возвышенности бьют точнее, и по стоящему на ней тоже (решение автора, черновик)
    const big = u => (u.w || u.size || 1) * (u.h || u.size || 1) >= 2;          // 17.11 (автор): большим (2×1, 1×2) и очень большим (2×2+) высота бонуса не даёт
    if (ha && !big(att) && (ha.elevated || (ha.obstacle && att.leaper))) ctx.mods.push({ l: "Высота (атакует сверху)", v: B.D.height.att });
    if (ht && !big(tgt) && ht.elevated) ctx.mods.push({ l: "Высота (цель на возвышении)", v: B.D.height.tgt });
    if (ctx.dust && ctx.adv.length) { ctx.notes.push("густая пыль гасит преимущество"); ctx.adv.length = 0; }
    return ctx;
  }
  Object.assign(B, { attackCtx });

  /* ===== атака ===== */
  const animKind = atk => (atk.dt === "fire" ? "fire" : atk.dt === "cold" ? "cold" : atk.dt === "poison" ? "poison" : atk.dt === "lightning" ? "lightning" : atk.dt === "thunder" ? "thunder" : atk.dt === "slash" ? "slash" : atk.dt === "pierce" ? (atk.kind === "ranged" ? "arrow" : "pierce") : "blunt");
  async function rollDamage(att, tgt, atk, ctx, crit, ses) {
    const base = { ...atk.dmg }, n = base.n * (crit ? 2 : 1);
    let rolls = [], sum = 0;
    if (n > 0) {
      const r = await ses.dice({ label: crit ? "Урон (критический)" : "Урон", n, s: base.s, bonus: base.b, dt: atk.dt, crit, reroll: rerollOptions(att, "damage", { melee: ctx.melee }), cancel: false });
      rolls = r.rolls; sum = r.sum;
    }
    const parts = [{ v: sum + base.b + (atk.dmgBonus || 0) + (ctx.dmgPlus || 0), dt: atk.dt, label: atk.n }];
    for (const e of ctx.extra) {
      const rr = roll(e.n * (crit && e.critDouble ? 2 : 1), e.s);
      parts.push({ v: rr.total + (e.b || 0), dt: e.dt, label: e.label }); log(`${e.label}: ${rr.total + (e.b || 0)}.`);
    }
    if (atk.dmgMult && atk.dmgMult !== 1 && !(atk.twin || atk.pairArmor)) for (const p of parts) p.v = Math.max(0, Math.floor(p.v * atk.dmgMult));          // парный удар: множитель — после Защиты (applyDamage)          // двойник бьёт вполсилы
    return { parts, rolls, sum, total: parts.reduce((a, p) => a + p.v, 0) };
  }
  // Судьба стрелы героя по броску атаки. Ломается ли она — решает исход (D.arrow); целая стрела остаётся лежать на поле (S.drops)
  // и возвращается в колчан в конце боя (battle-end.js), если отряд не бежал.
  function arrowFate(att, tgt, f) {
    const L = B.arrowLog(att.hero.id), margin = f.total - f.ac;
    if (att.dqShot) return { broken: false, note: f.hit ? "" : "стрела режиссёра вернётся" };          // колчан режиссёра: не ломается, на поле не остаётся
    const id = att.ammoUsed || "arrow", steel = /steel/.test(id);
    let broken = false, note = "";
    if (f.atk && f.atk.tdagger) {          // метательный кинжал: ломается на 1–3 (стальной — на 1–2), иначе лежит на поле
      const T = D.TDAGGER || { breakNat: 3, breakNatSteel: 2 };
      if (f.nat <= (steel ? T.breakNatSteel : T.breakNat)) { broken = true; note = "кинжал сломался"; } else if (!f.hit) note = "кинжал упал на поле";
      if (broken) L.tbroken = (L.tbroken || 0) + 1; else B.S.drops.push({ kind: "arrow", ammo: id, hero: att.hero.id, x: tgt.x, y: tgt.y });
      return { broken, note };
    }
    if (B.arrowSafe && B.arrowSafe(att)) { if (!f.hit) note = "стрела упала на поле"; }          // «Попутный ветер» (28.11): стрелы не ломаются
    else if (f.nat === 1) { broken = true; note = "стрела сломалась"; }
    else if (!f.hit) note = "стрела упала на поле";
    else if (!f.crit && margin <= D.arrow.breakMargin - (steel ? 1 : 0)) { broken = true; note = "стрела сломалась"; }          // стальная ломается реже: только при попадании ровно в Уворот
    if (broken) L.broken++; else B.S.drops.push({ kind: "arrow", ammo: id, hero: att.hero.id, x: tgt.x, y: tgt.y });
    return { broken, note };
  }
  B.arrowFate = arrowFate;
  // Стрелы путника-лучника: те же правила (1 — ломается, попадание впритык — ломается, иначе стрела лежит на поле; её подберут, если поле осталось за отрядом).
  function monArrowFate(att, tgt, f) {
    att.arrows = Math.max(0, att.arrows - 1);
    const broken = f.nat === 1 || (f.hit && !f.crit && f.total - f.ac <= D.arrow.breakMargin);
    if (!broken) B.S.drops.push({ kind: "arrow", mon: att.id, x: tgt.x, y: tgt.y });
    if (att.arrows === 0) log(`${att.name}: стрелы кончились.`);
    return { broken, note: broken ? "стрела сломалась" : f.hit ? "" : "стрела упала на поле" };
  }
  B.monArrowFate = monArrowFate;
  async function doAttack(att, tgt, atk, o = {}) {
    if (o.reaction && att && tgt && !canSeeUnit(att, tgt)) { log(`${att.name} не видит ${tgt.name} — удар реакцией не состоялся.`); return { hit: false, skipped: true }; }          // реакцией не бьют того, кого не видят (невидимка)
    const g0 = ui(); if (g0 && atk.kind !== "melee" && g0.setTraj) g0.setTraj([{ a: att, b: tgt }]);          // траектория выстрела видна на поле, пока идёт бросок
    try { return await doAttack0(att, tgt, atk, o); } finally { if (g0 && g0.setTraj) g0.setTraj(null); }
  }
  async function doAttack0(att, tgt, atk, o = {}) {
    const S = B.S;
    if (tgt.isObj) return B.attackObject(att, atk, tgt, o);                            // способность или атака по камню и т. п.: бросок против КД объекта
    if (B.redirectAttack && !o.noRedirect) { const nt = await B.redirectAttack(att, tgt, atk, o); if (nt) tgt = nt; }          // двойник, «Принять удар»
    const ctx = attackCtx(att, tgt, atk, o);
    if (o.extra) ctx.extra.push(...o.extra);
    const ses = session(att, { kind: "attack", att, tgt, atk, title: atk.n, sub: `${att.name} → ${tgt.name}`, anim: animKind(atk) });
    const r = await ses.d20({ label: "Бросок атаки", mods: ctx.mods, adv: ctx.adv, dis: ctx.dis, vs: { ac: ctx.ac, notes: ctx.acNotes, name: tgt.name, dodge: !!tgt.hero }, reroll: rerollOptions(att, "attack"), cancel: att.side === "hero" && o.cancelable !== false });
    if (!r) { ses.close(); return { cancelled: true }; }
    if (o.onCommit) await o.onCommit();
    for (const [u, id] of ctx.consume) { if (id === "fooled:atk") { const f = has(u, "fooled"); if (f) f.data.atkUsed = true; } else removeStatus(u, id); }
    if (att.t && atk.kind === "melee") att.t.meleeAttacked = true;
    const nat = r.nat, total = r.total;
    if (nat === 1 && att.side === "hero" && B.wearWeapon) B.wearWeapon(att, atk);
    if (nat === 1 && att.side === "hero" && atk.kind === "melee" && !ctx.dmgOnly) addStatus(att, "fumbled", { k: 2, when: "end" });          // крит. промах в ближнем бою: −3 к следующей атаке                                  // критический промах: оружие теряет 1 прочности
    if (nat === 20 && att.side === "mon" && tgt.side === "hero" && B.wearArmor) B.wearArmor(tgt, 1);                // натуральная 20 монстра: броня носителя теряет 1 прочности
    const hit = ctx.autoHit || nat === 20 || (nat !== 1 && total >= ctx.ac), crit0 = nat === 20 || (hit && ctx.autoCrit) || (hit && ctx.critMin && nat >= ctx.critMin), crit = crit0 && !hookAny(tgt, "critGuard", { att, atk });          // «Никого внутри» (пустой доспех): первый крит за бой — обычное попадание          // critMin — расширенный диапазон крита (эссенция духа смерти)
    const res = { hit, crit, nat, total, ac: ctx.ac, dealt: 0, parried: false, killed: false, att, tgt, atk, ctx, post: [] };
    if (att.riddleDis) att.riddleDis = false;          // помеха от загадки — только на первую атаку
    const fused = has(tgt, "fuse");                                                    // бомба горит в руке: любое попадание по подрывнику взрывает её, даже если он упадёт
    const touchDouble = () => { if (tgt.kind === "double") { const ow = B.byId(tgt.owner); if (ow) hookAll(ow, "doubleAttacked", { att, double: tgt, res }); } };          // «Подмена»: кто тронул двойника, тот обманут
    const g = ui(); if (g) await g.animAttack(att, tgt, atk, animKind(atk));
    if (hit) {
      // реакции цели до урона (парирование щитом и т. п.)
      for (const id of tgt.pass) { const P = B.P && B.P[id]; if (P && P.reactHit && canAct(tgt) && !res.parried) { const rr = await P.reactHit(tgt, { ...ctx, res, total }); if (rr) { res.parried = true; res.hit = false; if (rr === "swap") res.swapped = true; } } }
    }
    if (atk.ammo && att.hero && att.ammoUsed === "arrow-steel") { ctx.dmgPlus = (ctx.dmgPlus || 0) + 1; ctx.notes.push("стальная стрела +1"); }
    const ar = (atk.ammo || atk.tdagger) && att.side === "hero" && att.hero ? arrowFate(att, tgt, { nat, total, ac: ctx.ac, hit: res.hit, crit, atk }) : atk.ammo && att.arrows != null ? monArrowFate(att, tgt, { nat, total, ac: ctx.ac, hit: res.hit, crit }) : null;
    res.arrow = ar;
    if (!res.hit) {
      hookAll(att, "onMiss", { ...ctx, res });
      if (!res.parried) hookAll(tgt, "onMissedBy", { ...ctx, res });                                // «Ложный образ»: промахнувшийся обманут
      const hitSide = !res.parried && !res.swapped && B.interceptShot ? await B.interceptShot(att, tgt, atk, res, ses) : null;          // низкий бросок: снаряд задевает кого-то на пути
      const text = (res.swapped ? "Подмена: удар пришёлся на двойника" : res.dodged ? "Уклонение!" : res.parried ? "Парировано!" : nat === 1 ? "Критический промах" : "Промах") + (hitSide ? ` (${hitSide})` : "");
      if (g) g.fxText(tgt, res.swapped ? "подмена" : res.dodged ? "уклонение" : res.parried ? "парирует" : "промах", "miss");
      log(`${att.name}: ${atk.n} по ${tgt.name} — ${text.toLowerCase()} (${nat === total ? nat : `${nat} → ${total}`} против КД ${ctx.ac})${ar && ar.note ? ", " + ar.note : ""}.`, "miss");
      if (g && ses.auto) { g.banner(`${att.name} → ${tgt.name}: ${text.toLowerCase()} (${total} против КД ${ctx.ac})`); await sleep(650); }
      await ses.finish({ text: text + (ar && ar.note ? " · " + ar.note : ""), miss: true, anim: animKind(atk), tgt });
      touchDouble();
      hookAll(att, "attackDone", { ...ctx, res });
      for (const f of res.post) await f();
      return res;
    }
    const dm = await rollDamage(att, tgt, atk, ctx, crit, ses);
    if (o.scale) { res.raw = dm.parts.reduce((x, q) => x + q.v, 0); for (const q of dm.parts) q.v = Math.max(0, Math.floor(q.v * o.scale)); }          // вращающийся удар: основная цель получает часть урона
    res.parts = dm.parts;
    const mark = S.log.length;
    const ap = await applyDamage(att, tgt, dm.parts, { melee: ctx.melee, crit, ctx, src: att, reduce: o.reduce });
    res.dealt = ap.total; res.killed = !tgt.alive; res.notes = ap.notes;
    log(`${att.name}: ${atk.n} по ${tgt.name} — ${crit ? "КРИТ! " : ""}${ap.total} урона${ap.notes.length ? " (" + ap.notes.join(", ") + ")" : ""}${res.killed ? ", цель убита" : ""}${ar && ar.note ? ", " + ar.note : ""}.`, crit ? "crit" : "hit");
    if (S.log.length - mark > 1) S.log.push(...S.log.splice(mark, S.log.length - mark - 1));        // строки о последствиях (смерть и т. п.) — после строки об ударе
    if (g && ses.auto) { g.banner(`${att.name} → ${tgt.name}: ${crit ? "КРИТ! " : ""}${ap.total} урона${res.killed ? ", цель убита" : ""}`); await sleep(750); }
    await ses.finish({ text: `${crit ? "Критическое попадание! " : "Попадание! "}${ap.total} урона${ar && ar.note ? " · " + ar.note : ""}`, anim: animKind(atk), tgt, dmg: ap.total, crit });
    if (tgt.alive || tgt.down) { hookAll(att, "onHitDealt", { ...ctx, res }); if (o.rider) await o.rider(res); }
    if (!o.echo && alive(tgt) && !tgt.down) for (const a of alliesOf(att)) for (const id of a.pass || []) { const hp = B.P && B.P[id]; if (hp && hp.allyHitAsync && alive(a) && !a.down) await hp.allyHitAsync(a, att, tgt, atk); }          // «Эхо» шакала (03.11)
    if (att.alive) for (const id of att.pass) { const P = B.P && B.P[id]; if (P && P.afterAttack) await P.afterAttack(att, { ...ctx, res }); }
    touchDouble();
    hookAll(att, "attackDone", { ...ctx, res });                                       // после любой атаки, попала она или нет: отскок «Петляет»
    for (const f of res.post) await f();                                               // отложенные последствия попадания: толчок, отскок, яд
    if (B.hookAllAsync) await B.hookAllAsync(tgt, "hitTaken", { ...ctx, res, fused });      // «Гнилая кровь», взрыв бомбы в руках
    if (B.flushQueue) await B.flushQueue();                                            // отдача «Колокола теней» и другое, что нельзя было сделать посреди броска
    return res;
  }

  /* ===== спасброски и проверки ===== */
  // Ауры союзников к спасброску вне doSave (спасбросок от смерти): «Под защитой духов» и подобные.
  function auraSave(u, abil) { const ctx = { u, abil, mods: [], adv: [], dis: [], tags: ["death"], o: {} }; for (const a of alliesOf(u)) hookAll(a, "saveAura", { ally: a, u, abil, ctx }); return ctx; }
  B.auraSave = auraSave;
  /* ----- Серебряный колокольчик Звона (7; решение автора 27.10) -----
     Ментальный спасбросок героя (Инт, Муд, Хар): раз в день провалившие перебрасывают с преимуществом — и все, кого задела та же способность в тот же ход; можно взвести заранее (tollArmed). */
  const isMental = abil => abil === "int" || abil === "wis" || abil === "cha";
  const tollKey = o => ((o && o.from && o.from.id) || "x") + ":" + (B.S ? B.S.round + ":" + B.S.turn : "");
  function tollBell(u, abil, o) {          // 'ready' — звонок сработает сейчас; true — уже звенел от этой способности; false — нет
    if (!u.hero || u.side !== "hero" || !isMental(abil) || typeof treasure !== "function" || !state.run || !treasure("tollbell").owned) return false;
    const key = tollKey(o); if (B.S.tollKey === key) return true;
    if (state.run.tollDay === state.run.day) return false;
    return "ready";
  }
  B.tollBell = tollBell;
  const tollMsg = () => { log("Звон серебряного колокольчика возвращает воспоминания о доме.", "good"); if (typeof toast === "function") toast("Звон серебряного колокольчика возвращает воспоминания о доме"); };
  const tollRing = u => { if (typeof isToll === "function" && state.run && isToll(state.run.pos.x, state.run.pos.y) && B.noise) B.noise(u, 3, "колокольчик звенит в Звоне"); };          // звон колокольчика на территории Звона: шум +3
  function saveCtx(u, abil, dc, o) {
    const mods = [{ l: ABIL_RU[abil], v: amod(u.abil[abil]) }]; if (u.saveB[abil]) mods.push({ l: "Эссенция", v: u.saveB[abil] });
    if (has(u, "weakened")) mods.push({ l: "Ослаблен", v: -1 });
    const adv = [...(o.adv || [])], dis = [...(o.dis || [])];
    if (abil === "dex" && has(u, "dodging")) adv.push("оборона");
    if (abil === "dex" && has(u, "restrained")) dis.push("опутан");
    if (abil === "dex" && has(u, "shaken")) { dis.push("оглушён грохотом"); removeStatus(u, "shaken"); }
    if (has(u, "miredDis")) { dis.push("увяз в топи"); removeStatus(u, "miredDis"); }
    const ar = state.run && state.run.tollArmed;          // колокольчик взведён из Инвентаря: ментальные проверки той же способности — с преимуществом
    if (ar && u.hero && isMental(abil)) { const k = tollKey(o); if (!ar.key) ar.key = k; if (ar.key === k) adv.push("Серебряный колокольчик (взведён)"); else state.run.tollArmed = null; }
    const ctx = { u, abil, dc, o, mods, adv, dis, tags: o.tags || [] };
    hookAll(u, "saveMods", ctx);
    if (abil === "wis" && has(u, "mourned")) dis.push("плач по живым");
    if ((abil === "str" || abil === "dex") && has(u, "iced")) dis.push("обледенение");          // дубина Грольфа
    for (const a of alliesOf(u)) hookAll(a, "saveAura", { ally: a, u, abil, ctx });                // «Под защитой духов», «Голос старейшины»
    for (const e of enemiesOf(u)) hookAll(e, "foeSaveAura", { u, abil, ctx });          // «Сладкий аромат» цветка-сирены (18.11)
    if (abil === "dex" && o.from && B.wallCover) { const w = B.wallCover(o.from, u); if (w) mods.push({ l: "Живая стена", v: 2 }); }
    return ctx;
  }
  async function doSave(u, abil, dc, o = {}) {
    if ((abil === "str" || abil === "dex") && (has(u, "unconscious") || has(u, "stable") || has(u, "paralyzed"))) { log(`${u.name} не может спастись (${has(u, "paralyzed") ? "парализован" : "без сознания"}).`); return { ok: false, auto: true, nat: 0, total: 0 }; }
    const ctx = saveCtx(u, abil, dc, o);
    const ses = session(u, { kind: "save", u, title: o.title || `Спасбросок: ${ABIL_RU[abil]}`, sub: `${u.name} · ${o.label || ""}` });
    const r = await ses.d20({ label: "Спасбросок", mods: ctx.mods, adv: ctx.adv, dis: ctx.dis, vs: { dc }, reroll: rerollOptions(u, "save"), cancel: false });
    let ok = r.total >= dc;
    log(`${u.name}: спасбросок ${ABIL_RU[abil]} ${r.nat === r.total ? r.nat : r.nat + " → " + r.total} против Сл ${dc} — ${ok ? "успех" : "провал"}.`, ok ? "save" : "fail");
    if (!ok) {
      const tb = tollBell(u, abil, o);
      if (tb) {
        if (tb === "ready") { state.run.tollDay = state.run.day; B.S.tollKey = tollKey(o); tollRing(u); tollMsg(); }
        log(`${u.name} перебрасывает с преимуществом.`, "good");
        const r2 = await ses.d20({ label: "Колокольчик: переброс", mods: ctx.mods, adv: [...ctx.adv, "Серебряный колокольчик"], dis: ctx.dis, vs: { dc }, cancel: false });
        ok = r2.total >= dc; Object.assign(r, { nat: r2.nat, total: r2.total, dice: r2.dice, mode: r2.mode });
        log(`${u.name}: после колокольчика ${r2.total} против Сл ${dc} — ${ok ? "успех" : "провал"}.`, ok ? "save" : "fail");
      }
    }
    const g = ui(); if (g) g.fxText(u, ok ? "успех" : "провал", ok ? "good" : "bad");
    await ses.finish({ text: ok ? "Спасбросок удался" : "Спасбросок провален", save: true, ok });
    return { ok, nat: r.nat, total: r.total, dice: r.dice, mode: r.mode };
  }
  // Спасброски сразу нескольких целей: без анимации кубиков, одна сводка (решение автора). Одна цель — обычный doSave.
  // Спасброски нескольких целей (решение автора 02.11): общей сводки нет — каждый герой получает своё окно броска с «Перебросить» и «Далее»
  // (герой друга — у него на телефоне), по очереди; монстры и призванные бросают без окна (журнал и надпись над фигуркой). Ход продолжается, когда решили все.
  async function massSave(list, abil, dc, o = {}) {
    if (list.length < 2) return Promise.all(list.map(t => doSave(t, abil, dc, o)));
    const out = new Array(list.length), g = ui();
    list.forEach((t, i) => {
      if (t.hero) return;
      if ((abil === "str" || abil === "dex") && (has(t, "unconscious") || has(t, "stable") || has(t, "paralyzed"))) { out[i] = { ok: false, nat: 0, total: 0, mode: null }; return; }
      const ctx = saveCtx(t, abil, dc, o), r = d20Core({ mods: ctx.mods, adv: ctx.adv, dis: ctx.dis }), ok = r.total >= dc;
      log(`${t.name}: спасбросок ${ABIL_RU[abil]} ${r.nat === r.total ? r.nat : r.nat + " → " + r.total} против Сл ${dc} — ${ok ? "успех" : "провал"}.`, ok ? "save" : "fail");
      out[i] = { ok, nat: r.nat, total: r.total, dice: r.dice, mode: r.mode };
      if (g) g.fxText(t, ok ? "успех" : "провал", ok ? "good" : "bad");
    });
    for (let i = 0; i < list.length; i++) if (list[i].hero) out[i] = await doSave(list[i], abil, dc, o);          // своё окно: результат, «Перебросить» (если есть переброс) и «Далее»
    return out;
  }
  function skillMod(u, skill) {
    const ab = SKILL_ABIL[skill] || "str";
    let v = amod(u.abil[ab]) + (u.skills[skill] || 0);
    if (u.fat >= 3) v -= 2; else if (u.fat === 2) v -= 1;
    return v;
  }
  async function doCheck(u, skill, o = {}) {
    const mods = [{ l: SKILL_RU[skill] || skill, v: skillMod(u, skill) }, ...(o.mods || [])];
    const adv = [...(o.adv || [])], dis = [...(o.dis || [])];
    if (has(u, "shaken") && SKILL_ABIL[skill] === "dex") { dis.push("оглушён грохотом"); removeStatus(u, "shaken"); }
    if (has(u, "iced") && (SKILL_ABIL[skill] === "dex" || SKILL_ABIL[skill] === "str")) dis.push("обледенение");
    if (has(u, "miredDis")) { dis.push("увяз в топи"); removeStatus(u, "miredDis"); }
    const fl = has(u, "fooled"); if (fl && !fl.data.chkUsed && (skill === "perception" || skill === "insight")) { dis.push("обманут"); fl.data.chkUsed = true; }
    const ctx = { u, skill, o, mods, adv, dis, tags: o.tags || [] }; hookAll(u, "checkMods", ctx);
    const ses = session(u, { kind: "check", u, title: o.title || `Проверка: ${SKILL_RU[skill]}`, sub: `${u.name} · ${o.label || ""}` });
    const r = await ses.d20({ label: "Проверка", mods: ctx.mods, adv: ctx.adv, dis: ctx.dis, vs: o.dc ? { dc: o.dc } : null, reroll: rerollOptions(u, "check"), cancel: !!o.cancel });
    if (!r) { ses.close(); return null; }
    if (o.onCommit) await o.onCommit();
    const ok = o.dc ? r.total >= o.dc : null;
    await ses.finish({ text: o.dc ? (ok ? "Проверка удалась" : "Проверка провалена") : `Результат ${r.total}`, save: true, ok: ok == null ? true : ok });
    return { total: r.total, nat: r.nat, ok };
  }
  // Состязание: u1 бросает первым (с окном, если герой), затем u2.
  async function contest(a, skillA, b, skillB, o = {}) {
    const ra = await doCheck(a, skillA, { title: o.title, label: o.labelA || `против ${b.name}`, adv: o.advA, dis: o.disA, cancel: o.cancel, onCommit: o.onCommit, tags: o.tagsA, mods: o.modsA });
    if (!ra) return null;
    const rb = await doCheck(b, skillB, { title: o.titleB || o.title, label: o.labelB || `против ${a.name}`, adv: o.advB, dis: o.disB, tags: o.tagsB });
    const win = ra.total > rb.total;                      // при ничьей выигрывает защитник
    log(`${a.name} (${SKILL_RU[skillA]} ${ra.total}) против ${b.name} (${SKILL_RU[skillB]} ${rb.total}) — ${win ? "успех" : "провал"}.`);
    return { win, a: ra, b: rb };
  }
  Object.assign(B, { rollDamage, doAttack, doSave, massSave, doCheck, contest, skillMod, animKind, seesTarget, attackCtx });

  /* ===== движение с реакциями и местностью ===== */
  async function offerOpportunity(e, mover) {
    if (e.side === "hero" && !e.summon) return B.promptOpportunity ? B.promptOpportunity(e, mover) : true;
    return B.AI && B.AI.wantsOpportunity ? B.AI.wantsOpportunity(e, mover) : true;
  }
  async function provoke(u, nx, ny) {
    for (const e of enemiesOf(u)) {
      if (!canAct(e) || !e.t.react || e.t.noReact || has(e, "bellnoise") || e.kind === "double" || !canSeeUnit(e, u)) continue;
      if (B.S.pitDark && e.side === "hero" && !e.dv && !B.lightAt(e.x, e.y)) continue;          // решение автора: без света герои не делают атак по возможности          // атаку по возможности делает только тот, кто видит уходящего; двойник — только своей атакой в свой ход
      const r = B.meleeReach(e);
      if (dist(e, u) <= r && B.distAt(e, u, nx, ny) > r && B.meleeReach(e) >= 1 && !hookAny(u, "noProvoke", { e })) {          // distAt: расстояние до u, как если бы он стоял в (nx, ny)
        if (!(await offerOpportunity(e, u))) continue;
        const atk = B.meleeAttackOf ? B.meleeAttackOf(e) : null; if (!atk) continue;
        e.t.react = 0;
        log(`${e.name}: атака по возможности по ${u.name}.`);
        const g = ui(); if (g) g.banner(`${e.name}: атака по возможности!`);
        await doAttack(e, u, atk, { reaction: true, cancelable: false });
        if (!alive(u) || u.down) return;
      }
    }
  }
  async function onEnter(u, from) {
    // реакции вроде «Встречного удара»: враги, у которых юнит вошёл в досягаемость
    for (const e of enemiesOf(u)) {
      if (!canAct(e) || (!e.t.react && !(B.freeReact && B.freeReact(e))) || !canSeeUnit(e, u)) continue;          // невидимку на подходе не встречают
      for (const id of e.pass) { const P = B.P && B.P[id]; if (P && P.reactEnter) { await P.reactEnter(e, u, from); if (!alive(u) || u.down) return; } }
    }
  }
  async function trapTrigger(u, o = {}) {
    const S = B.S, cells = footprint(u);
    const oi = o.trap ? S.objs.indexOf(o.trap) : S.objs.findIndex(t => t.kind === "trap" && cells.some(([x, y]) => t.x === x && t.y === y));      // o.trap — ловушку задел сам герой, обезвреживая
    if (oi < 0) return false;
    const t = S.objs[oi];
    if ((t.owner === "mon" && u.side === "mon") || (t.owner === "hero" && u.side === "hero") || B.isFlying(u) || hookAny(u, "trapImmune", { trap: t })) return false;          // «Охотничий глаз»: простые ловушки не срабатывают
    S.objs.splice(oi, 1);
    log(`${u.name} попадает в ловушку!`, "bad"); const g = ui(); if (g) { g.banner(`${u.name} попал в ловушку!`); g.refresh(); }
    const sv = await doSave(u, "dex", t.dc, { label: "ловушка" });
    const dmg = B.parseDice(t.dmg), by = t.by && S.units.find(x => x.id === t.by), plus = by && hookAny(by, "trapBonus", { trap: t }) ? roll(1, 6).total : 0, r = roll(dmg.n, dmg.s), v = (sv.ok ? Math.floor(r.total / 2) : r.total) + plus;          // «Скрытые механизмы»: +1к6
    await applyDamage(null, u, [{ v, dt: t.dt || "pierce", label: t.wire ? "Растяжка" : "Ловушка" }], { src: null });
    if (!sv.ok && alive(u) && !u.down) { if (t.wire) addStatus(u, "prone", { k: Infinity }); else addStatus(u, "trapped", { k: 1, data: { dc: t.dc } }); }          // растяжка сбивает с ног
    return true;
  }
  async function terrainEnter(u) {
    const t = tinfo(u.x, u.y), fl = B.isFlying(u);
    if (t && t.wet && !fl) { if (!has(u, "wet")) { log(`${u.name} промокает.`); const g = ui(); if (g) g.fxText(u, "промок", ""); } addStatus(u, "wet", { k: 3, when: "end" }); removeStatus(u, "burning"); }
    if (t && t.hazard === "fire" && !fl) { const r = roll(1, 4).total; log(`${u.name} обжигается о костёр: ${r}.`); await applyDamage(null, u, [{ v: r, dt: "fire", label: "Костёр" }], {}); }
    for (const fx of u.size > 1 ? footprint(u) : []) { /* большие существа: местность по якорю */ }
    if (t && t.sand && !fl && B.sandEnter) await B.sandEnter(u);          // зыбучий песок (Зыбучие пески)
    await trapTrigger(u);
  }
  // Перемещение по пути. Возвращает потраченное и признак прерывания.
  async function moveAlong(u, path, o = {}) {
    let spent = 0, interrupted = false;
    { const hv = path.length ? has(u, "hidden") : null; if (hv && hv.data && hv.data.swampStill) { removeStatus(u, "hidden"); log(`${u.name}: движение выдало — невидимость пропала.`); } }          // «Слиться с топью»: пока стоишь
    for (const [x, y] of path) {
      if (!alive(u) || u.down) { interrupted = true; break; }
      const sc = B.stepCost(u, x, y) * (B.windMul ? B.windMul(u, x - u.x, y - u.y) : 1);          // ветер повелителя бурь (28.11)
      if (!o.noProvoke && !(u.t && u.t.disengage)) await provoke(u, x, y);
      if (!alive(u) || u.down) { interrupted = true; break; }
      const from = [u.x, u.y]; u.x = x; u.y = y; spent += sc;
      if (u.t) { const dx = x - from[0], dy = y - from[1], sd = u.t.sdir; if (sd && sd[0] === dx && sd[1] === dy) u.t.straight++; else { u.t.sdir = [dx, dy]; u.t.straight = 1; } }      // «Петляет»: длина прямого бега перед атакой
      const g = ui(); if (g) await g.animMove(u, from, [x, y]);
      await terrainEnter(u);
      if (!alive(u) || u.down) { interrupted = true; break; }
      await onEnter(u, from);
      if (u.halted) { u.halted = false; interrupted = true; break; }          // «Стойка» алебардиста: остановлен на подходе (03.11)
      if (B.illusionCheck && alive(u) && !u.down) await B.illusionCheck(u);                         // «Морок»: впервые увидел иллюзию — проверка Проницательности
      hookAll(u, "onMoveStep", { from, to: [x, y] });
      { const hs = has(u, "hamstrung"); if (hs && !o.force) { hs.data.cells = (hs.data.cells || 0) + 1; if (hs.data.cells % 2 === 0) {          // «Укус в ноги» матёрого волка
        const sv = await doSave(u, "con", hs.data.dc || 12, { label: "Укус в ноги" }); if (!sv.ok) { const r = roll(1, 4).total; log(`${u.name}: прокушенные ноги — ${r} урона.`, "bad"); await applyDamage(B.byId ? B.byId(hs.data.by) : null, u, [{ v: r, dt: "pierce", label: "Укус в ноги" }], {}); }
        if (!alive(u) || u.down) { interrupted = true; break; } } } }
      for (const w of B.S.drops) if (w.holder === u.id) { w.x = u.x; w.y = u.y; }                    // «Жадность»: схваченное оружие у вора в руках
      breakGrapples(u);
      if (speedOf(u) === 0 && !o.force) { interrupted = true; break; }
    }
    if (alive(u) && !B.canStand(u, u.x, u.y) && B.freeCellsNear) {                       // остановили посреди чужой клетки («Летучий прах») — встаём рядом
      const c = B.freeCellsNear(u, 3, u)[0]; if (c) { u.x = c[0]; u.y = c[1]; const g2 = ui(); if (g2) g2.refresh(); }
    }
    if (u.side === "hero" && B.spotHidden) B.spotHidden(u);
    return { spent, interrupted };
  }
  // Принудительное перемещение на n клеток от точки (без провоцированных атак).
  /* ===== вес и размер (12.11, автор) =====
     Проверки притягивания, сдерживания, захвата и толчка: по очень лёгким и крошечным +4, по лёгким и маленьким +2, по тяжёлым и большим −3;
     очень тяжёлых и гигантских не сдвинуть и не удержать вовсе — даже если по другой шкале они крошечные или лёгкие. Числа — черновик. */
  const MASS_MOD = [0, 4, 2, 0, -3, 0];
  B.massOf = u => (u.hero && typeof heroMass === "function" ? heroMass(u.hero) : u.mon && typeof monMass === "function" ? monMass(u.mon) : { wt: u.size >= 3 ? 5 : u.size >= 2 ? 4 : 3, sz: u.size >= 3 ? 5 : u.size >= 2 ? 4 : 3 });
  B.forceVs = t => {
    const m = B.massOf(t);
    if (m.wt >= 5 || m.sz >= 5) return { immune: true, mod: 0, why: m.wt >= 5 ? "очень тяжёлый" : "гигантский" };
    const mod = MASS_MOD[m.wt] + MASS_MOD[m.sz], bits = [];
    if (MASS_MOD[m.wt]) bits.push(WT_NAME[m.wt]); if (MASS_MOD[m.sz]) bits.push(SZ_NAME[m.sz]);
    return { immune: false, mod, why: bits.join(", "), mods: mod ? [{ l: "Цель: " + bits.join(", "), v: mod }] : [] };
  };
  async function push(u, fromX, fromY, n) {
    let moved = 0; if (has(u, "bastion")) return 0;          // бастион: не сдвинуть
    if (B.pushAdj) n = B.pushAdj(u, n);          // «По ветру», «Сцепление» (28.11)
    if (u.mon && B.forceVs(u).immune) { log(`${u.name}: ${B.forceVs(u).why} — не сдвинуть.`); const g0 = ui(); if (g0) g0.fxText(u, "не сдвинуть", ""); return 0; }
    if (u.pass && u.pass.includes("toll-guard")) { const d = Math.max(roll(1, 20).total, roll(1, 20).total) + amod(u.abil.str); if (d >= 12) { log(`${u.name}: тяжёлая стойка — не сдвинуть (${d}).`, "skill"); return 0; } }          // «Тяжёлая стойка»: против сдвига — спасбросок Силы Сл 12 с преимуществом
    for (let i = 0; i < n; i++) {
      const dx = Math.sign(u.x - fromX) || 0, dy = Math.sign(u.y - fromY) || 0; if (!dx && !dy) break;
      const nx = u.x + dx, ny = u.y + dy;
      if (!B.canStand(u, nx, ny)) {
        // упёрся в стену, край поля или непроходимую местность: удар о преграду (бойцом на пути он не считается)
        const t = B.inB(nx, ny) ? B.tinfo(nx, ny) : null, wall = !B.inB(nx, ny) || (t && (t.block || t.obstacle)) || (u.size > 1 && footprint(u, nx, ny).some(([fx, fy]) => !B.inB(fx, fy)));
        if (wall && alive(u) && B.wallSoft && B.wallSoft(u)) { log(`${u.name} мягко ударяется о преграду.`); break; }          // «Ватная поступь» (28.11)
        if (wall && alive(u)) { const dmg = roll(B.wallDice ? B.wallDice(u) : 1, 6).total; log(`${u.name} врезается в преграду: ${dmg} урона.`, "bad"); await applyDamage(null, u, [{ v: dmg, dt: "bludgeon", label: "Удар о преграду" }], { noReflect: true }); }
        break;
      }
      const from = [u.x, u.y]; u.x = nx; u.y = ny; moved++;
      const g = ui(); if (g) await g.animMove(u, from, [nx, ny]);
      breakGrapples(u);                                                                // оттолкнули от того, кто держит (или от пленника) — хватка рвётся
      await terrainEnter(u); if (!alive(u) || u.down) break;
      fromX = from[0]; fromY = from[1];
    }
    return moved;
  }
  Object.assign(B, { provoke, moveAlong, push, terrainEnter, trapTrigger });

  /* ===== ход: начало, конец, инициатива ===== */
  function rollInitiative() {
    const S = B.S;
    const rows = live().map(u => ({ u, d20: d(20), mod: amod(u.abil.dex) + (u.initB || 0) + hookSum(u, "initBonus", {}) + (B.initAura ? B.initAura(u) : 0) + (B.coldInit ? B.coldInit(u) : 0) }));
    rows.forEach(r => { r.total = r.d20 + r.mod; });
    // в засаде монстры ходят первыми; герой, которого нельзя застать врасплох («Чует шаги»), идёт по своей инициативе вместе с ними
    const surprised = u => u.side === "hero" && !hookAny(u, "noSurprise", {});
    rows.sort((a, b) => (S.ambush ? (surprised(a.u) ? 1 : 0) - (surprised(b.u) ? 1 : 0) : S.heroAmbush ? (a.u.side === "mon" ? 1 : 0) - (b.u.side === "mon" ? 1 : 0) : 0) || b.total - a.total || b.u.abil.dex - a.u.abil.dex || (a.u.side === "hero" ? -1 : 1));
    S.order = rows.map(r => r.u.id); S.initRows = rows.map(r => ({ id: r.u.id, d20: r.d20, mod: r.mod, total: r.total }));
    S.turn = 0; S.round = 1;
  }
  async function startTurn(u) {
    if (B.flushStash) await B.flushStash();
    const S = B.S;
    u.turnsTaken++;
    if (B.artTurnStart) await B.artTurnStart(u);          // молнии воткнутых копий-громоотводов
    if (u.t) { const moved = u.t.moved > 0 || u.t.startX !== u.x || u.t.startY !== u.y; u.still = moved ? 0 : (u.still || 0) + 1; }          // сколько своих ходов подряд простоял на месте («Слиться с топью»)
    const invis = has(u, "hidden"), backToHidden = !!(invis && invis.data && invis.data.invis && invis.data.was && invis.data.endAtStartOf === u.id);          // невидимость кончилась, а обычная скрытность была до неё
    for (const o of units()) o.conds = o.conds.filter(c => !(c.data && c.data.endAtStartOf === u.id));      // «до начала моего следующего хода»
    if (backToHidden) addStatus(u, "hidden", { k: Infinity });
    if (B.expireOwned) B.expireOwned(u);                                                                   // «1 минута» кончается в начале хода хозяина через 10 раундов
    u.t = { move: 0, action: 1, bonus: 1, react: 1, dash: false, disengage: false, attacked: false, riteUsed: false, objUsed: false, moved: 0, startX: u.x, startY: u.y, rush: false, extraAttack: 0, straight: 0, sdir: null, packMark: false };
    if (has(u, "stunned")) { u.t.bonus = 0; u.t.react = 0; }
    if (has(u, "overswung") || has(u, "quaked")) u.t.bonus = 0;                                       // «Тяжёлый замах»: нет доп. действия                                       // оглушение: нет доп. действия и реакции
    tickStatuses(u, "start");
    hookAll(u, "turnStart", {});
    if (alive(u) && !u.down && u.regen && u.hp < u.maxHp && !has(u, "trollburn")) { heal(u, u.regen, u); }          // регенерация героя (Тел 25+, эссенции)
    if (alive(u) && !u.down && u.mregen && u.mp < u.maxMp) setMp(u, u.mp + u.mregen);          // Мдр 25+: восстановление маны
    if (alive(u) && B.coldTurnStart) await B.coldTurnStart(u);          // ледяные твари гасят жаровни, страж крушит огромную (Ледяной грот)
    // начало хода: кровотечение, горение, хватка и т. п.
    const bl = has(u, "bleeding"); if (bl && alive(u)) { const bd = bl.data && bl.data.dice ? B.parseDice(bl.data.dice) : null, bv = bd ? roll(bd.n, bd.s).total : 1; log(`${u.name} истекает кровью (${bv}).`); await applyDamage(bl.src ? B.byId(bl.src) : null, u, [{ v: bv, dt: "slash", label: "Кровотечение" }], {}); }
    const bn = has(u, "burning"); if (bn && alive(u)) { if (has(u, "wet")) removeStatus(u, "burning"); else { const r = roll(1, 4).total; log(`${u.name} горит: ${r}.`); await applyDamage(null, u, [{ v: r, dt: "fire", label: "Горение" }], {}); } }
    const gr = has(u, "grappled"); if (gr && gr.data.dmg && !gr.data.tick && alive(u) && !u.down) { const dd = B.parseDice(gr.data.dmg), r = roll(dd.n, dd.s).total; log(`${u.name} сдавлен хваткой: ${r}.`); await applyDamage(B.byId(gr.data.by), u, [{ v: r, dt: gr.data.dt || "bludgeon", label: "Хватка" }], {}); }
    for (const o of [...live()]) { const g2 = has(o, "grappled"); if (g2 && g2.data.by === u.id && g2.data.tick === "holder" && g2.data.dmg && alive(u) && !u.down) { const dd = B.parseDice(g2.data.dmg), r = roll(dd.n, dd.s).total; log(`${u.name} сдавливает ${o.name}: ${r}.`); await applyDamage(u, o, [{ v: r, dt: g2.data.dt || "bludgeon", label: "Хватка" }], {}); } }          // урон «в начале хода держащего»
    const t = tinfo(u.x, u.y);
    if (t && t.hazard === "fire" && alive(u) && !B.isFlying(u)) { const r = roll(1, 4).total; log(`${u.name} стоит в огне: ${r}.`); await applyDamage(null, u, [{ v: r, dt: "fire", label: "Костёр" }], {}); }
    if (t && t.wet && alive(u) && !B.isFlying(u)) addStatus(u, "wet", { k: 3, when: "end" });
    if (S.bog && u.side === "hero" && alive(u) && !u.down && (u.bogStill || 0) >= 2 && !has(u, "mired") && tinfo(u.x, u.y) && tinfo(u.x, u.y).bog) {          // решение автора: два хода на месте в топи — на третьем увязаешь
      addStatus(u, "mired", { k: Infinity }); addStatus(u, "miredDis", { k: Infinity });
      log(`${u.name} увяз в топи: следующий бросок с помехой, выбраться — действие.`, "bad"); const g = ui(); if (g) g.fxText(u, "увяз", "bad");
    }
    if (alive(u) && !u.down) u.t.move = speedOf(u);
    if (alive(u) && B.zonesTurnStart) await B.zonesTurnStart(u);                               // рой паучат, белая пыль, тлеющее тело
    if (alive(u) && !u.down) await B.hookAllAsync(u, "turnStartAsync", {});                      // вынырнуть из-под земли и т. п.
    if (alive(u) && !u.down && has(u, "lured") && B.lureStep) await B.lureStep(u);              // «Чужой голос»: идёт, куда зовёт шептун
    // «Стоять» — героя, которому нужно встать, штраф учтёт действие движения
  }
  async function endTurn(u) {
    for (const k of Object.keys(u.cd)) { if (u.cdFresh && u.cdFresh[k]) delete u.cdFresh[k]; else if (u.cd[k] > 0) u.cd[k]--; }          // перезарядка: счёт — в конце своих ходов
    if (u.t) u.t.disengage = false;                                                                      // «Отход» действует до конца хода, а не дальше
    for (const o of units()) o.conds = o.conds.filter(c => { const gone = !!(c.data && c.data.endAtEndOf === u.id && u.turnsTaken >= (c.data.endTurnNo || 0)); if (gone && c.id === "roar" && o.tempSrc === "roar") { o.temp = 0; o.tempSrc = null; } return !gone; });        // «Боевой рёв»: временные ОЗ исчезают вместе со статусом
    if (B.S.bog && u.side === "hero" && u.t) { const tb = tinfo(u.x, u.y); u.bogStill = tb && tb.bog && !u.t.moved && !has(u, "mired") ? (u.bogStill || 0) + 1 : (has(u, "mired") ? u.bogStill : 0); }          // ходов подряд на месте в топи
    if (alive(u) && B.endTurnSaves) await B.endTurnSaves(u);                                    // повторные спасброски: проклятие, паралич, «Чужой голос»
    tickStatuses(u, "end");
    hookAll(u, "turnEnd", {});
    if (alive(u) && B.coldTurnEnd) await B.coldTurnEnd(u);          // жаровни греют, холод (Ледяной грот)
    if (alive(u) && B.hookAllAsync) await B.hookAllAsync(u, "turnEndAsync", {});
    if (u.side === "hero" && u.hero) { u.hero.insp = u.insp; }
    if (B.flushQueue) await B.flushQueue();
  }
  const unitsInOrder = () => B.S.order.map(B.byId).filter(Boolean);
  function currentUnit() { const S = B.S; return B.byId(S.order[S.turn]); }
  function advanceTurn() {
    const S = B.S; let guard = 0;
    do { S.turn++; if (S.turn >= S.order.length) { S.turn = 0; S.round++; log(`— Раунд ${S.round} —`, "round"); if (B.onRound) B.onRound(S.round); } guard++; }
    while (guard < S.order.length + 2 && (!alive(currentUnit() || { alive: false })));
    return currentUnit();
  }
  Object.assign(B, { rollInitiative, startTurn, endTurn, currentUnit, advanceTurn, unitsInOrder });

  /* ===== конец боя ===== */
  function checkEnd() {
    const S = B.S; if (S.outcome) return S.outcome;
    const mons = B.mons(), heroes = B.heroes();
    if (B.shadowSlip && B.shadowSlip()) { S.outcome = "win"; return S.outcome; }          // ускользнула тень с меткой (17.11)
    const monsLeft = mons.filter(alive);
    if (!monsLeft.length) { const fled = mons.some(m => m.fled); S.outcome = fled && S.killed.length < mons.length ? "retreat" : "win"; return S.outcome; }
    const heroesIn = heroes.filter(h => alive(h) && !h.down);
    if (!heroesIn.length) {
      const escaped = heroes.some(h => h.escaped);
      S.outcome = escaped ? "flee" : "defeat"; return S.outcome;
    }
    return null;
  }
  B.checkEnd = checkEnd;
})();
