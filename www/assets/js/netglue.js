/* Онлайн: игровая часть — ведущий (комната, игроки, рассылка состояния) и клиент игрока (зеркало экранов, свои герои, меню).
   Транспорт — assets/js/net.js. Схема и решения — docs/multiplayer.md. Здесь же ограничения клиента: он ничего не меняет в игре, кроме своих героев и боя. */
(function () {
  const N = window.Net;
  const G = window.NetGlue = { ready: false, follow: true, view: {}, hostPanel: false };
  const jstr = JSON.stringify;
  const buildOf = () => (window.__TEST_BUILD != null ? String(window.__TEST_BUILD) : (typeof APP_BUILD === "string" ? APP_BUILD : ""));          // версия сборки; __TEST_BUILD — только для проверок
  const PLAYER_KEY = "sputnik.net.v1", HOST_KEY = "sputnik.nethost.v1";
  const SKIP = new Set(["sessions", "example", "current", "runSnap", "fightSnap", "encSnap", "settings", "lastHash", "saves", "net"]);
  const GAME_HASH = ["", "town", "labyrinth"];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const q = new URLSearchParams(location.search);
  if (q.get("net") === "loopback") N.transport = "loopback";
  const battleOn = () => !!(window.Battle && window.Battle.running);
  const heroById = id => (state.party || []).find(c => c.id === id);
  const noSeq = c => jstr({ ...c, nseq: 0, force: 0 });

  /* ===== стили ===== */
  const css = document.createElement("style");
  css.textContent = `
  #netov,#netjoin,#netmap,#netheroes{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(8,6,4,.86);padding:14px;overflow:auto}
  #netov[hidden],#netjoin[hidden],#netmap[hidden],#netheroes[hidden]{display:none}
  .net-panel{width:min(94vw,440px);max-height:92vh;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:10px}
  .net-panel h3{margin:0;font-family:"Kelly Slab",Georgia,serif;color:var(--fx-gold-hi,#f4d48e)}
  .net-code{font:700 40px/1 "Kelly Slab",Georgia,serif;letter-spacing:6px;text-align:center;color:var(--fx-gold-hi,#f4d48e);padding:8px 0}
  .net-row{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(214,166,76,.18)}
  .net-dot{width:10px;height:10px;border-radius:50%;background:#777;display:inline-block;margin-right:6px}.net-dot.on{background:#7bc653}
  .net-panel input,.net-panel select{width:100%;padding:10px;border-radius:8px;border:1px solid #6e5634;background:#1a140d;color:#f4e8cc;font:inherit}
  .net-msg{min-height:1.2em;font-size:13px;opacity:.85}
  #netbar{position:fixed;left:0;right:0;bottom:0;z-index:8500;display:flex;gap:4px;padding:6px 8px calc(6px + env(safe-area-inset-bottom));background:linear-gradient(#1a140d,#0f0b07);border-top:1px solid #6e5634}
  #netbar button{flex:1;min-width:0;padding:12px 4px;font-size:14px;white-space:nowrap}
  #netbar button[data-nb="more"]{flex:0 0 56px;font-size:20px;line-height:1}
  #netbar .st{position:absolute;right:8px;top:-18px;font-size:11px;padding:1px 8px;border-radius:9px;background:#2a1f12;color:#f4d48e;border:1px solid #6e5634}
  body.net-player nav.tabs,body.net-player #dice-fab{display:none!important}
  body.net-player{padding-bottom:64px}
  body.net-player.bt-active #netbar,body.net-player.net-forge #netbar{display:none}
  #net-rc{position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:8800;padding:8px 14px;border-radius:18px;font:600 13px/1.2 inherit;background:#5a2a1a;color:#ffe8c0;border:1px solid #d6a64c;box-shadow:0 2px 10px #000a}
  body.net-player:not(.bt-active):not(.net-forge) .scrim,body.net-player:not(.bt-active):not(.net-forge) #diceov,body.net-player:not(.bt-active):not(.net-forge) #saveov,body.net-player:not(.bt-active):not(.net-forge) .mapov,body.net-player:not(.bt-active):not(.net-forge) #heroov,body.net-player:not(.bt-active):not(.net-forge) #iteminfo,body.net-player:not(.bt-active):not(.net-forge) #townov,body.net-player:not(.bt-active):not(.net-forge) #libov,body.net-player:not(.bt-active):not(.net-forge) .bd-ov,body.net-player:not(.bt-active):not(.net-forge) .tw-dlg{bottom:var(--nbh,64px)}          /* окна не уходят под нижнюю панель игрока — их можно долистать до конца */                                                 /* карточки героев на экране ведущего: удержание открывает меню героя */
  body.net-follow #townov .tw-x{display:none}
  .net-team{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;width:100%;margin:10px 0}
  .net-team .pc{min-width:0;width:auto}
  .net-hcard{display:flex;flex-direction:column;gap:4px;min-width:0}
  .net-owner{font-size:12px;color:#c9b88f;text-align:center}.net-owner.me{color:#f4d48e;font-weight:700}
  .net-players{width:100%;max-width:420px;margin:6px auto}.net-players .net-row small{opacity:.75;text-align:right}
  .net-chip{position:fixed;top:6px;right:8px;z-index:8400;font-size:11px;padding:2px 9px;border-radius:9px;background:#2a1f12;color:#f4d48e;border:1px solid #6e5634;opacity:.9}
  .net-ro-note{font-size:12px;opacity:.7;text-align:center}
  #netjoin .net-panel{height:min(92vh,600px)}                                                   /* окна подключения и комнаты — фиксированного размера: длинный ник и сообщения их не растягивают и не сжимают */
  #netov .net-panel{height:min(90vh,660px)}
  #netjoin .net-msg{min-height:3.6em}
  #netjoin .net-panel .fx-btn{white-space:normal;flex:none}
  .net-row{min-height:38px}
  .net-row>span{min-width:0;flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .net-row>small,.net-row>select{flex:0 0 auto;max-width:55%}
  `;
  document.head.appendChild(css);
  // Режим «смотрю экран ведущего»: экран листается пальцем, но нажатия по нему не срабатывают (кроме удержания карточек героев — меню героя).
  // Свой компас игрока: выбор «показать/убрать» хранится у игрока и накладывается поверх состояния ведущего.
  const localCompass = () => { if (G.compassLocal == null || !state.inventory || !state.inventory.compass || !state.inventory.compass.owned) return; state.inventory.compass.active = true; state.inventory.compassOn = G.compassLocal; };
  // Осмотр карты: поверх состояния ведущего. Ведущий в меню — у игрока своя «фаза движения» без выбора; ведущий сам выбирает путь — игрок может вращать карту.
  const lookApply = () => {
    if (!state.run || state.run.rift || typeof dgUi === "undefined") return;
    G.hostCam = G.hostCam || { spin: state.run.spin, zoom: dgUi.zoom };
    if (G.look && dgUi.phase === "menu") { dgUi.phase = "move"; dgUi.path = []; dgUi.look = dgUi.lookSelf = true; dgUi.gm = dgUi.inv = dgUi.sup = false; }
    else if (dgUi.phase === "move" || dgUi.phase === "run") dgUi.look = true;
    if (dgUi.look && G.cam) { state.run.spin = G.cam.spin; dgUi.zoom = G.cam.zoom; }
  };
  const followBlock = e => {
    if (!document.body.classList.contains("net-follow")) return;
    const v = e.target && e.target.closest && e.target.closest("#view"); if (!v || e.target.closest("[data-hero]")) return;
    // 13.11: осмотр карты игроком — «Движение» открывает карту у него одного (вращать, приближать), квадраты не выбираются; двигает отряд только ведущий
    const look = typeof dgUi !== "undefined" && dgUi.look && location.hash === "#labyrinth";
    if (look && e.type !== "click" && e.type !== "dblclick" && e.type !== "contextmenu" && e.target.closest("#dg-svg")) return;          // жесты по карте
    e.stopPropagation(); if (e.type === "click" || e.type === "contextmenu" || e.type === "dblclick") e.preventDefault();
    if (look && e.type === "click") { const zb = e.target.closest("[data-dg='zoom-in'],[data-dg='zoom-out']"); if (zb) { dgUi.zoom = clampZoom(dgUi.zoom * (zb.dataset.dg === "zoom-in" ? 1.25 : 0.8)); try { applyRotation(); } catch (err) {} return; } }
    if (e.type === "click" && e.target.closest("[data-act='move']") && state.run && !state.run.rift && dgUi.phase === "menu") { G.look = true; lookApply(); try { rerender(); } catch (err) {} return; }
    if (e.type === "click" && G.look && dgUi.lookSelf && e.target.closest("[data-dg='cancel']")) { G.look = false; G.cam = null; dgUi.look = dgUi.lookSelf = false; dgUi.phase = "menu"; if (G.hostCam && state.run) { state.run.spin = G.hostCam.spin; dgUi.zoom = G.hostCam.zoom; } try { rerender(); } catch (err) {} return; }
    // 09.11: компас и карта в углу экрана лабиринта — игрок открывает сам, у себя (у ведущего ничего не меняется)
    if (e.type === "click" && e.target.closest("[data-dg='compass']")) { const inv = inventory(); if (!inv.compass || !inv.compass.owned) return; G.compassLocal = !(inv.compass.active && inv.compassOn); localCompass(); dgUi.kickCompass = G.compassLocal; try { rerender(); } catch (err) {} return; }
    if (e.type === "click" && e.target.closest("[data-dg='floormap']")) { openMap(); return; }
    if (e.type === "click" && e.target.closest("[data-rift='map']") && state.run && state.run.rift) { G.riftMap = !dgUi.riftMap; dgUi.riftMap = G.riftMap; try { rerender(); } catch (err) {} return; }          // 13.11: схема разлома — у игрока своя
  };
  for (const t of ["click", "dblclick", "contextmenu", "pointerdown", "pointerup", "mousedown", "mouseup", "change", "input", "keydown"]) window.addEventListener(t, followBlock, true);
  const nbh = () => { const b = document.getElementById("netbar"); if (b && b.offsetHeight) document.documentElement.style.setProperty("--nbh", b.offsetHeight + "px"); };
  window.addEventListener("resize", nbh); setInterval(nbh, 2000);
  const mkOv = (id, hidden = true) => { let el = document.getElementById(id); if (!el) { el = document.createElement("div"); el.id = id; el.hidden = hidden; document.body.appendChild(el); } return el; };

  /* ===================================================================== ведущий ===== */
  const H = G.host = { cache: {}, lastJ: {}, timer: null, last: 0, banned: {}, offers: {} };
  H.on = () => N.role === "host";
  function trackHeroes(lastJ) {
    for (const c of state.party || []) {
      const j = noSeq(c);
      if (lastJ[c.id] !== undefined && lastJ[c.id] !== j) c.nseq = (c.nseq || 0) + 1;                // герой изменился на этой стороне — версия растёт
      lastJ[c.id] = j;
    }
  }
  function buildView() {
    trackHeroes(H.lastJ);
    const v = { ids: (state.party || []).map(c => c.id), dgUi: dgUi, hash: location.hash.slice(1), rev: Date.now() };
    for (const c of state.party || []) v["h:" + c.id] = c;
    for (const k of Object.keys(state)) if (!SKIP.has(k) && k !== "party") v["s:" + k] = state[k];
    v.town = window.Town && window.Town.state && window.Town.state() ? window.Town.state() : null;
    v.battle = battleOn();
    v.players = Object.values(N.players).map(p => ({ pid: p.pid, name: p.name, online: !!p.online }));
    if (window.Battle && Battle.Net) Object.assign(v, Battle.Net.view());
    return v;
  }
  function pushAll(force) {
    if (!H.on()) return;
    const players = Object.values(N.players).filter(p => p.online && p.link);
    const v = buildView(), next = {};
    for (const k of Object.keys(v)) next[k] = k === "rev" ? "" : jstr(v[k]);
    if (!players.length) { H.cache = next; return; }
    for (const p of players) {
      const sent = (p.sent ||= {}), set = {}, del = [];
      for (const k of Object.keys(next)) if (k !== "rev" && sent[k] !== next[k]) set[k] = v[k];
      for (const k of Object.keys(sent)) if (!(k in next)) del.push(k);
      if (!Object.keys(set).length && !del.length && !force) continue;
      if (p.link.send("view", { set, del })) { for (const k of Object.keys(set)) sent[k] = next[k]; for (const k of del) delete sent[k]; }
    }
    H.cache = next;
  }
  G.pushAll = pushAll;
  const schedule = () => { if (!H.on() || H.timer) return; H.timer = setTimeout(() => { H.timer = null; pushAll(); }, 120); };
  G.schedule = schedule;

  function adoptHero(h, p) {
    if (!h || !h.id || h.owner !== p.pid) return false;
    if (battleOn()) return false;
    const cur = heroById(h.id);
    if (!cur) {          // героя у ведущего нет (новая партия, погиб и убран, другое сохранение): сам не добавляется — ведущий решает в панели «Онлайн»
      if (!(state.netGone || []).includes(h.id)) { H.offers[h.id] = { h, pid: p.pid, name: p.name }; renderHostPanel(); updateChip && updateChip(); }
      return false;
    }
    if ((h.nseq || 0) > (cur.nseq || 0)) { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, h); H.lastJ[h.id] = noSeq(cur); saveChar(); return true; }
    return false;
  }
  function setupHostHandlers() {
    N.handle("hello", (d, link) => {
      const mine = buildOf();
      if (d.pid && H.banned && H.banned[d.pid]) { setTimeout(() => link.close(), 300); return { error: "kicked", why: "Ведущий исключил тебя из комнаты." }; }
      if (mine && d.build && d.build !== mine) { setTimeout(() => link.close(), 300); toast(`${String(d.name || "Игрок")}: версия игры не совпала (у него ${d.build})`); return { error: "version", host: mine, you: d.build }; }          // разные версии не играют вместе
      if (mine && !d.build) { setTimeout(() => link.close(), 300); return { error: "version", host: mine, you: "старая" }; }
      const nm = String(d.name || "Игрок").slice(0, 24);
      let pid = d.pid && N.players[d.pid] ? d.pid : null;
      if (!pid) { const same = Object.values(N.players).find(q => q.name.toLowerCase() === nm.toLowerCase() && (!d.pid || !q.online)); pid = same ? same.pid : (d.pid || N.newPid()); }          // нет прежнего номера, но такое имя уже есть — это тот же игрок, ник не дублируется
      const p = N.bind(link, pid, nm);
      for (const h of d.heroes || []) adoptHero(h, p);
      p.sent = {};
      setTimeout(() => pushAll(true), 40);
      renderHostPanel();
      return { pid: p.pid, code: N.code, name: p.name };
    });
    N.handle("heroPush", (d, link, p) => {
      if (!p) return { ok: false };
      const ok = adoptHero(d.hero, p);
      if (!ok) { const cur = d.hero && heroById(d.hero.id); if (cur) p.link.send("view", { set: { ["h:" + cur.id]: { ...cur, force: 1 } }, del: [] }); }
      else schedule();
      return { ok };
    });
    // Игрок создал героя: ведущий проверяет и добавляет в отряд (по одному живому герою на игрока).
    N.handle("createHero", (d, link, p) => {
      const c = d && d.hero; if (!p || !c || !c.name || !raceById(c.race) || !c.base) return { ok: false, why: "неверные данные" };
      if (battleOn()) return { ok: false, why: "идёт бой" };
      if ((state.party || []).some(x => x.owner === p.pid && !x.dead)) return { ok: false, why: "у тебя уже есть герой" };
      if ((state.party || []).some(x => x.id === c.id)) c.id = "c" + Date.now().toString(36) + N.rid(2);
      c.owner = p.pid; c.level = 1; c.nseq = 1; c.example = false; c.dead = false;
      for (const k of ["str", "dex", "con", "int", "wis", "cha"]) c.base[k] = Math.max(1, Math.min(30, parseInt(c.base[k], 10) || 10));
      try { ensureKit(c); } catch (e) {}
      c.hp = maxHp(c); c.mp = maxMp(c);
      state.party.push(c); const last = (state.sessions || [])[state.sessions.length - 1]; if (last && last.members) last.members.push(c.id);
      saveChar(); schedule(); toast(`Игрок ${p.name} создал героя «${c.name}»`);
      renderHostPanel();
      try { if (forge && forge.open && forge.step === "team") renderForge(true); else if (!location.hash.slice(1)) rerender(); } catch (e) {}          // ведущий сразу видит нового героя в отряде
      return { ok: true, id: c.id };
    });
    // Запас героев (09.11): игрок убирает своего героя из отряда к себе в запас или возвращает его оттуда.
    N.handle("rosterOut", (d, link, p) => {
      if (!p) return { ok: false }; if (battleOn() || state.run) return { ok: false, why: "только в городе" };
      const c = (state.party || []).find(x => x.id === (d && d.id)); if (!c || c.owner !== p.pid || c.dead) return { ok: false, why: "это не твой герой" };
      state.party = state.party.filter(x => x !== c); if (d.strip) heroStrip(c); (state.netGone ||= []).push(c.id); saveChar(); schedule(); renderHostPanel(); try { Town && Town.refresh && Town.refresh(); } catch (e) {} toast(`Игрок ${p.name} убрал «${c.name}» в запас${d.strip ? " (вещи оставил отряду)" : ""}`);
      return { ok: true, hero: c };
    });
    N.handle("rosterIn", (d, link, p) => {
      const c = d && d.hero; if (!p || !c || !c.id || !c.name || !raceById(c.race) || !c.base) return { ok: false, why: "неверные данные" };
      if (battleOn() || state.run) return { ok: false, why: "только в городе" };
      if ((state.party || []).some(x => x.id === c.id)) return { ok: false, why: "этот герой уже в отряде" };
      c.owner = p.pid; c.dead = false; state.netGone = (state.netGone || []).filter(x => x !== c.id); state.party.push(c); saveChar(); schedule(); renderHostPanel(); try { Town && Town.refresh && Town.refresh(); } catch (e) {} toast(`Игрок ${p.name} взял в отряд «${c.name}»`);
      return { ok: true };
    });
    // Игрок передаёт предмет герою, который ему не принадлежит (герой ведущего или другого игрока): ведущий кладёт предмет в рюкзак получателя.
    N.handle("giveItem", (d, link, p) => {
      const to = d && heroById(d.to); if (!p || !to || !d.entry || !d.entry.id) return { ok: false, why: "нет получателя" };
      const e = { ...d.entry, qty: Math.max(1, Math.min(99, parseInt(d.entry.qty, 10) || 1)) }, left = addToBag(to, e);
      saveChar(); schedule(); toast(`${p.name} передал(а) ${to.name}: ${(itemOf(e) || {}).name || e.id}${e.qty > 1 ? " × " + (e.qty - left) : ""}`);
      return { ok: true, left };
    });
    // Игрок передаёт монеты чужому герою: ведущий начисляет их получателю (у отправителя игрок списывает сам).
    N.handle("giveGold", (d, link, p) => {
      const to = d && heroById(d.to), n = Math.max(0, Math.min(100000, parseInt(d && d.n, 10) || 0)); if (!p || !to || !n) return { ok: false, why: "нет получателя" };
      addGold(to, n); saveChar(); schedule(); toast(`${p.name}: ${n} монет → ${to.name}`); return { ok: true };
    });
    N.handle("sfx", (d, link, p) => { if (!d || !window.Sfx) return; Sfx.play(d.name, d.i); N.broadcast("sfx", { ...d, from: (p && p.pid) || d.from }); });          // звук от игрока: ведущий играет и рассылает остальным
    N.handle("bye", (d, link, p) => { if (p) { p.link = null; p.online = false; } renderHostPanel(); });
  }
  G.startHost = async function () {
    if (H.on()) return N.code;
    setupHostHandlers();
    try { if (await loadBattle() && Battle.Net) Battle.Net.register(); } catch (e) {}
    const stored = lsGet(HOST_KEY);
    const code = await N.startHost(stored && stored.code ? { code: stored.code } : {});
    lsSet(HOST_KEY, { code });
    clearInterval(H.poll); H.poll = setInterval(() => pushAll(), 400); keepAlive(true);
    renderHostPanel(); updateChip();
    return code;
  };
  G.stopHost = function () { clearInterval(H.poll); keepAlive(false); N.stopHost(); renderHostPanel(); updateChip(); };
  N.on((ev, d) => { if (ev === "codechanged") toast("Прошлый код комнаты ещё занят на сервере: новый код — " + d); });
  N.on((ev, d) => { if (ev === "player") { renderHostPanel(); updateChip(); if (d && d.online) schedule(); } });

  // Хуки: любое сохранение или перерисовка — пора рассылать состояние.
  const _save = window.saveChar;
  window.saveChar = function () { const r = _save.apply(this, arguments); try { if (H.on()) schedule(); else if (!isMaster()) afterClientSave(); } catch (e) { console.error(e); } return r; };

  function renderHostPanel() {
    const ov = mkOv("netov"); if (!G.hostPanel) { ov.hidden = true; return; }
    const hosting = H.on(), players = Object.values(N.players);
    let body;
    if (!hosting) {
      const st = lsGet(HOST_KEY);
      body = `<p>Друзья подключаются к твоей партии по коду комнаты. Ты ведёшь игру, они видят экран, играют только в бою и смотрят карту, справочник и своих героев. Решения — в Discord.</p>
        <p class="net-msg">${st && st.code ? "Код прошлой комнаты сохранится: " + esc(st.code) + " (игроки переподключатся сами)." : ""}</p>
        <button class="fx-btn primary big" data-nx="start">Создать комнату</button><button class="fx-btn" data-nx="close">Закрыть</button>`;
    } else {
      body = `<div class="fx-eyebrow">Код комнаты</div><div class="net-code" id="net-code">${esc(N.code)}</div>
        <button class="fx-btn" data-nx="copy">Скопировать код</button>
        <div class="fx-section">Игроки</div>
        ${players.length ? players.map(p => `<div class="net-row"><span><i class="net-dot${p.online ? " on" : ""}"></i>${esc(p.name)}</span><small>${p.online ? "в сети" : "не в сети"} <button class="fx-btn danger" data-nx="kick" data-pid="${p.pid}" style="padding:2px 8px;font-size:12px">Исключить</button></small></div>`).join("") : `<p class="net-msg">Пока никого нет. Отправь код друзьям: они вводят его в клиенте «Спутник — Игрок».</p>`}
        ${Object.values(H.offers).length ? `<div class="fx-section">Сохранённые герои игроков</div>${Object.values(H.offers).map(o => `<div class="net-row"><span>«${esc(o.h.name)}» (${o.h.level || 1} ур.) — у ${esc(o.name)}</span><small><button class="fx-btn" data-nx="adopt" data-id="${esc(o.h.id)}" style="padding:2px 8px;font-size:12px">Вернуть</button> <button class="fx-btn" data-nx="forget" data-id="${esc(o.h.id)}" style="padding:2px 8px;font-size:12px">Забыть</button></small></div>`).join("")}<p class="net-ro-note">Этого героя нет в отряде ведущего. «Вернуть» — добавить в отряд как у игрока; «Забыть» — больше не предлагать.</p>` : ""}
        <div class="fx-section">Герои и игроки</div>
        ${(state.party || []).length ? state.party.map(c => `<div class="net-row"><span>${esc(c.name)}</span><select data-nx="own" data-id="${c.id}" aria-label="Чей герой ${esc(c.name)}"><option value="">Ведущий</option>${players.map(p => `<option value="${p.pid}"${c.owner === p.pid ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>`).join("") : `<p class="net-msg">В отряде нет героев.</p>`}
        <p class="net-ro-note">Герой игрока хранится и у него: при подключении ведущий забирает его сохранение.</p>
        <details><summary style="font-size:12px;opacity:.75">Журнал связи</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:30vh;overflow:auto;margin:6px 0 0">${esc((N.logs || []).slice(-25).join("\n") || "пусто")}</pre></details>
        <button class="fx-btn danger" data-nx="stop">Закрыть комнату</button><button class="fx-btn" data-nx="close">Скрыть окно</button>`;
    }
    ov.hidden = false;
    ov.innerHTML = `<div class="net-panel fx-frame"><h3>Онлайн-игра</h3>${body}</div>`;
  }
  G.openHostPanel = function () { G.hostPanel = true; renderHostPanel(); };
  // Исключить игрока из партии (только ведущий): связь закрывается, вернуться в эту комнату он не сможет; его герои остаются у ведущего.
  G.kick = async function (pid, sure) {
    const p = N.players[pid]; if (!H.on() || !p) return;
    // window.confirm в WebView APK без WebChromeClient всегда отвечает «нет» — поэтому кнопка «Исключить» молча не работала; спрашиваем своим окном
    if (!sure && !(await askYesNo({ title: "Исключить игрока?", text: `${p.name} больше не сможет войти в эту комнату. Его герои останутся у ведущего.`, yes: "Исключить" }))) return;
    H.banned[pid] = true;
    try { if (p.link) { p.link.send("kicked", {}); const l = p.link; setTimeout(() => { try { l.close(); } catch (e) {} }, 300); } } catch (e) {}
    for (const c of state.party || []) if (c.owner === pid) delete c.owner;
    delete N.players[pid]; saveChar(); schedule(); renderHostPanel(); updateChip(); toast(`Игрок ${p.name} исключён`);
  };
  document.addEventListener("click", async e => {
    const el = e.target.closest("[data-nx]"); if (!el || !el.closest("#netov")) return;
    const a = el.dataset.nx;
    if (a === "close") { G.hostPanel = false; renderHostPanel(); }
    else if (a === "start") { el.disabled = true; toast("Создаю комнату…"); try { await G.startHost(); } catch (err) { toast("Не удалось создать комнату: " + (err && err.message || err)); renderHostPanel(); } }
    else if (a === "stop") { G.stopHost(); }
    else if (a === "kick") { G.kick(el.dataset.pid); }
    else if (a === "adopt" || a === "forget") {
      const o = H.offers[el.dataset.id]; delete H.offers[el.dataset.id];
      if (o && a === "adopt" && !heroById(o.h.id) && !battleOn()) { state.party.push(o.h); H.lastJ[o.h.id] = noSeq(o.h); toast(`Герой «${o.h.name}» вернулся от игрока ${o.name}`); saveChar(); schedule(); }
      else if (o && a === "forget") { (state.netGone ||= []).push(o.h.id); saveChar(); }
      renderHostPanel();
    }
    else if (a === "copy") { try { await navigator.clipboard.writeText(N.code); toast("Код скопирован"); } catch (err) { toast("Код: " + N.code); } }
  });
  document.addEventListener("change", e => {
    const el = e.target.closest("[data-nx='own']"); if (!el) return;
    const c = heroById(el.dataset.id); if (!c) return;
    if (el.value) c.owner = el.value; else delete c.owner;
    saveChar(); schedule(); renderHostPanel();
  });
  function updateChip() {
    let el = document.getElementById("net-chip");
    if (!H.on()) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("button"); el.id = "net-chip"; el.className = "net-chip"; el.onclick = () => G.openHostPanel(); document.body.appendChild(el); }
    const on = Object.values(N.players).filter(p => p.online).length;
    el.textContent = `Онлайн ${N.code} · ${on}`;
  }

  /* ===================================================================== игрок ===== */
  const C = G.client = { lastJ: {}, applyT: null, msg: "", sig: "" };
  // Пока идёт партия, оболочка Android держит приложение живым в фоне (сервис с уведомлением); без неё — ничего не делает.
  function keepAlive(on) { try { if (window.SputnikApp && window.SputnikApp.keepAlive) window.SputnikApp.keepAlive(!!on); } catch (e) {} }
  G.keepAlive = keepAlive;
  const myPid = () => N.pid();
  const ownHeroes = () => (state.party || []).filter(c => c.owner && c.owner === myPid());
  G.giveGoldTo = async (toId, n) => { try { return await N.callHost("giveGold", { to: toId, n }, 8000); } catch (e) { return { ok: false, why: String(e && e.message || e) }; } };
  G.rosterOut = async (id, strip) => { try { const r = await N.callHost("rosterOut", { id, strip: !!strip }, 8000); if (r && r.ok && r.hero) { const h = { ...r.hero }; delete h.owner; reservePut(h); } return r || { ok: false }; } catch (e) { return { ok: false, why: "нет связи с ведущим" }; } };
  G.rosterIn = async id => { const h = reserveHeroes().find(x => x.id === id); if (!h) return { ok: false, why: "нет в запасе" }; try { const r = await N.callHost("rosterIn", { hero: h }, 8000); if (r && r.ok) reserveTake(id); return r || { ok: false }; } catch (e) { return { ok: false, why: "нет связи с ведущим" }; } };
  G.giveTo = async (toId, entry) => { try { return await N.callHost("giveItem", { to: toId, entry }, 8000); } catch (e) { return { ok: false, why: String(e && e.message || e) }; } };
  G.isMine = c => !!(c && c.owner && c.owner === myPid());

  G.initPlayer = function () {
    document.body.classList.add("net-player", "net-follow");
    buildBar(); buildJoin();
    N.handle("view", d => { applyPatch(d); });
    N.handle("sfx", d => { if (d && window.Sfx && d.from !== myPid()) Sfx.play(d.name, d.i); });
    N.handle("kicked", () => { const cr = lsGet(PLAYER_KEY) || {}; lsSet(PLAYER_KEY, { name: cr.name }); N.leave(); C.msg = "Ведущий исключил тебя из комнаты."; toast(C.msg); showJoin(); updateJoinMsg(); });
    N.on((ev, d) => {
      if (ev === "status") { updateBar(); keepAlive(d === "online" || d === "reconnecting" || d === "connecting"); if (d === "online") hideJoin(); else if (d === "off") goOffline(); }          // при коротком обрыве экран не прыгает: переподключение идёт само
      if (ev === "welcome" && d && d.pid) { const cr = lsGet(PLAYER_KEY) || {}; cr.pid = d.pid; lsSet(PLAYER_KEY, cr); C.msg = ""; }
      if (ev === "joinerror") { C.msg = "Нет связи: " + d; C.lastErr = String(d).slice(0, 60); updateJoinMsg(); try { updateBar(); } catch (e) {} }
      if (ev === "welcome") C.lastErr = "";
      if (ev === "refused") {
        C.msg = d.error === "version" ? `Версии игры не совпадают: у ведущего «${d.host}», у тебя «${buildOf() || "—"}». Нажми «Проверить обновление» и зайди снова.` : (d.why || "Ведущий не пустил в комнату.");
        const cr = lsGet(PLAYER_KEY) || {}; if (d.error === "kicked") lsSet(PLAYER_KEY, { name: cr.name });
        showJoin(); updateJoinMsg(); updateBar();
      }
    });
    loadBattle().then(ok => { if (ok && Battle.Net) Battle.Net.register(); });                                                                      // файлы боя нужны, чтобы видеть бой и играть свои ходы
    const cr = lsGet(PLAYER_KEY);
    if (cr && cr.code) connect(cr.code, cr.name, cr.pid);
    else showJoin();
  };
  function connect(code, name, pid) {
    const old = lsGet(PLAYER_KEY) || {};
    if (!pid && old.pid && (old.name || "").toLowerCase() === String(name || "").toLowerCase() && (!old.code || old.code.toUpperCase() === code.toUpperCase())) pid = old.pid;          // тот же игрок заходит заново — прежняя запись, а не новая
    lsSet(PLAYER_KEY, { code: code.toUpperCase(), name, pid });
    N.join(code, name, pid, () => ({ heroes: ownHeroes(), build: buildOf() }));
    updateBar();
  }
  G.submitHero = async function (c) {
    try {
      const r = await N.callHost("createHero", { hero: c }, 15000);
      toast(r && r.ok ? `Герой «${c.name}» создан` : `Герой не создан: ${(r && r.why) || "ведущий отказал"}`);
      onBar("game");
    } catch (e) { toast("Нет связи с ведущим: герой не создан"); }
  };
  G.canCreate = () => !(state.party || []).some(c => c.owner && c.owner === myPid() && !c.dead);
  function afterClientSave() {
    const mine = ownHeroes(); if (!mine.length || battleOn()) return;
    for (const c of mine) {
      const j = noSeq(c);
      if (C.lastJ[c.id] !== undefined && C.lastJ[c.id] !== j) { c.nseq = (c.nseq || 0) + 1; N.toHost("heroPush", { hero: c }); }
      C.lastJ[c.id] = j;
    }
  }

  /* ---- разбор присланного ---- */
  function applyPatch(d) {
    for (const k of Object.keys(d.set || {})) G.view[k] = d.set[k];
    for (const k of d.del || []) delete G.view[k];
    if (!C.applyT) C.applyT = setTimeout(() => { C.applyT = null; try { applyView(); } catch (e) { console.error("net view:", e); } }, 60);
  }
  G.applyPatch = applyPatch;
  function applyView() {
    try { G.cam = typeof dgUi !== "undefined" && dgUi.look && state.run ? { spin: state.run.spin, zoom: dgUi.zoom } : null; } catch (e) {}          // камера осмотра карты — своя
    const V = G.view, pid = myPid(), old = new Map((state.party || []).map(c => [c.id, c]));
    const party = [];
    for (const id of V.ids || []) {
      const inc = V["h:" + id]; if (!inc) continue;
      const mine = old.get(id);
      const inBat = !!(window.Battle && Battle.Net && Battle.Net.turnActive);
      if (mine && pid && mine.owner === pid && (inBat || ((mine.nseq || 0) > (inc.nseq || 0) && !inc.force))) { party.push(mine); continue; }          // мой герой новее — оставляю свой (он уйдёт ведущему)
      const h = { ...inc }; delete h.force; party.push(h); C.lastJ[id] = noSeq(h);
    }
    const ns = { sessions: [], example: state.example, current: null, settings: state.settings || {}, party, lastHash: state.lastHash };
    for (const k of Object.keys(V)) if (k.startsWith("s:")) ns[k.slice(2)] = V[k];
    state = ns; char = curChar();
    if (V.dgUi) dgUi = V.dgUi;
    if (state.run && state.run.rift) { if (G.riftMap != null) dgUi.riftMap = G.riftMap; } else G.riftMap = null;
    G.hostCam = state.run ? { spin: state.run.spin, zoom: dgUi.zoom } : null; lookApply();
    localCompass();
    if (V.bat !== undefined && window.Battle && Battle.Net) Battle.Net.mirror(V.bat);
    else if (V.bat !== undefined && V.bat) loadBattle().then(ok => { if (ok && Battle.Net) Battle.Net.mirror(G.view.bat); });
    // экран: идём за ведущим
    if (!location.hash.slice(1)) {                                                                        // экран «Команда»: перерисовывается, только когда состав или статусы изменились (иначе он дёргается)
      const sig = jstr([(state.party || []).map(c => [c.id, c.name, c.owner, c.dead, c.hp]), V.players]);
      if (sig !== C.sig) { C.sig = sig; try { rerender(); } catch (e) {} }
    }
    if (G.follow) {
      const h = V.hash || "";
      if (GAME_HASH.includes(h) && location.hash.slice(1) !== h) location.hash = h; else if (GAME_HASH.includes(location.hash.slice(1))) rerender();
    } else if (!GAME_HASH.includes(location.hash.slice(1)) === false) { /* смотрит свой экран — основное не трогаем */ }
    if (heroUi) { try { const hc = heroById(heroUi.id), hs = jstr(hc || null); if (hs !== window.__heroSig) { (typeof heroRenderSoft === "function" ? heroRenderSoft : renderHero)(); } } catch (e) {} }          // окно героя — только если герой изменился и не под пальцем
    // здание города
    loadTown().then(ok => { if (!ok) return; if (V.town) window.Town.mirror(V.town); else window.Town.unmirror && window.Town.unmirror(); });
    try { localStorage.setItem(STATE_KEY, jstr(state)); } catch (e) {}
  }

  /* ---- окно команды: вместо главного меню у игрока ---- */
  G.teamScreen = function () {
    const players = G.view.players || [], nm = pid => (players.find(p => p.pid === pid) || {}).name;
    const heroesOf = pid => (state.party || []).filter(c => (pid ? c.owner === pid : !c.owner)).map(c => esc(c.name)).join(", ") || "героя нет";
    const cards = (state.party || []).map(c => {
      const st = state.run && state.run.status && state.run.status[c.id], card = st ? charBars(c) : townCard(c);
      const who = c.owner ? (nm(c.owner) || "игрок") : "Ведущий";
      return `<div class="net-hcard"><small class="net-owner${G.isMine(c) ? " me" : ""}">${esc(who)}${G.isMine(c) ? " · это ты" : ""}${c.dead ? " · погиб" : ""}</small>${card}</div>`;
    }).join("");
    return `<div class="fx-home"><div class="crest">${CREST}</div>
      <div class="fx-eyebrow">Комната ${esc(N.code || "")}</div><h2 class="fx-title">Команда</h2><div class="fx-rule"><span></span></div>
      <div class="net-players"><div class="net-row"><span><i class="net-dot on"></i>Ведущий</span><small>${heroesOf("")}</small></div>
        ${players.map(p => `<div class="net-row"><span><i class="net-dot${p.online ? " on" : ""}"></i>${esc(p.name)}${p.pid === myPid() ? " (ты)" : ""}</span><small>${p.online ? heroesOf(p.pid) : "не в сети"}</small></div>`).join("")}</div>
      ${cards ? `<div class="net-team">${cards}</div>` : `<p class="fx-hint">В отряде пока нет героев. Создай своего в разделе «Герои».</p>`}
      ${N.status === "online" ? `<p class="fx-hint" style="opacity:.7">Ждём, когда ведущий начнёт партию.</p>` : `<p class="fx-hint">Нет связи с ведущим. Здесь то, что твои герои уже знают и имеют.</p><button class="fx-btn primary" data-nj="open">Подключиться к комнате</button>`}</div>`;
  };

  /* ---- оболочка клиента ---- */
  window.addEventListener("hashchange", () => { try { updateBar(); } catch (e) {} });
  function buildBar() {
    const bar = mkOv("netbar", false); bar.style = ""; bar.hidden = false;
    bar.innerHTML = `<span class="st" id="net-st"></span>
      <button class="fx-btn" data-nb="game">Игра</button><button class="fx-btn" data-nb="heroes">Герои</button><button class="fx-btn" data-nb="ref">Справочник</button><button class="fx-btn" data-nb="more" aria-label="Меню">≡</button>`;
    bar.addEventListener("click", e => { const b = e.target.closest("[data-nb]"); if (b) onBar(b.dataset.nb); });
    updateBar();
  }
  const STATUS_RU = { off: "не подключён", starting: "запуск", connecting: "подключаюсь…", reconnecting: "связь потеряна, переподключаюсь…", online: "в сети", hosting: "в сети" };
  // В бою нижняя панель скрыта: при потере связи показываем кнопку «Переподключиться», чтобы вернуться прямо в бой.
  function rcBtn() {
    let b = document.getElementById("net-rc");
    const need = !isMaster() && document.body.classList.contains("bt-active") && N.status !== "online" && !!(lsGet(PLAYER_KEY) || {}).code;
    if (!need) { if (b) b.remove(); const l0 = document.getElementById("net-rclog"); if (l0) l0.remove(); return; }
    if (!b) { b = document.createElement("button"); b.id = "net-rc"; b.type = "button"; b.onclick = () => { N.kick(); b.textContent = "Подключаюсь…"; }; document.body.appendChild(b); }
    let lg = document.getElementById("net-rclog"); if (!lg) { lg = document.createElement("button"); lg.id = "net-rclog"; lg.type = "button"; lg.textContent = "Журнал связи"; lg.style.cssText = "position:fixed;left:8px;bottom:56px;z-index:9600;font-size:12px;padding:4px 8px;opacity:.85"; lg.className = "fx-btn"; lg.onclick = () => { const old = document.getElementById("net-logov"); if (old) old.remove(); const o = document.createElement("div"); o.id = "net-logov"; o.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:16px"; o.innerHTML = `<div class="panel fx-frame" style="width:min(420px,100%);box-sizing:border-box;padding:14px;background:#14110d"><h3 style="margin:0 0 8px">Журнал связи</h3><pre style="white-space:pre-wrap;font-size:11px;max-height:55vh;overflow:auto;margin:0 0 10px;user-select:text">${esc((N.logs || []).slice(-40).join("\n") || "пусто")}</pre><button class="fx-btn primary" data-x="1" style="width:100%">Закрыть</button></div>`; o.addEventListener("click", ev => { if (ev.target === o || ev.target.closest("[data-x]")) o.remove(); }); document.body.appendChild(o); }; document.body.appendChild(lg); }
    b.textContent = (N.status === "reconnecting" || N.status === "connecting" ? "Нет связи: подключаюсь… (нажми, чтобы сразу)" : "Нет связи — переподключиться") + (C.lastErr ? " · " + C.lastErr : "");
  }
  setInterval(() => { try { rcBtn(); } catch (e) {} }, 1500);
  function updateBar() {
    try { rcBtn(); } catch (e) {}
    if (isMaster()) { document.body.classList.remove("net-follow"); return; }                              // ведущий управляет экраном сам: «только смотрю» — режим игрока
    const el = document.getElementById("net-st"); if (el) el.textContent = STATUS_RU[N.status] || N.status;
    const hh = location.hash.slice(1), onGame = hh === "town" || hh === "labyrinth";
    document.body.classList.toggle("net-follow", (G.follow && N.status === "online") || onGame);          // экран ведущего игрок только смотрит: даже во время переподключения он не отвечает на нажатия          // без связи экран не «чужой»: можно листать своё
  }
  // Без связи игрок видит свою команду, своих героев, справочник, библиотеку и карту — всё, что уже знает; игровые экраны ведущего недоступны.
  function goOffline() { G.follow = true; updateBar(); if (location.hash.slice(1) !== "") location.hash = ""; else rerender(); }
  function onBar(a) {
    if (a === "game") { G.follow = true; closeOv(); updateBar(); if (N.status !== "online") { goOffline(); return; } const h = G.view.hash || ""; if (location.hash.slice(1) !== h && GAME_HASH.includes(h)) location.hash = h; else rerender(); }
    else if (a === "ref") { closeOv(); if (window.Battle && Battle.UI && Battle.UI.active && Battle.UI.peek) { G.follow = false; Battle.UI.peek("ref"); return; } G.follow = false; updateBar(); location.hash = "#ref"; }          // 09.11: в бою — бой сворачивается, справочник поверх
    else if (a === "map") openMap();
    else if (a === "heroes") openHeroes();
    else if (a === "more") openMore();
  }
  const closeOv = () => { for (const id of ["netmap", "netheroes"]) { const el = document.getElementById(id); if (el) el.hidden = true; } };
  function openMap() {
    if (!state.run) { toast("Карты пока нет: отряд не в лабиринте"); return; }
    const inv = typeof invItem === "function" ? invItem("map") : null, minv = typeof invItem === "function" ? invItem("mmap") : null;
    const kind = minv && minv.owned ? "magic" : inv && inv.owned ? "plain" : null;
    if (!kind) { toast("У отряда нет карты этого этажа"); return; }
    const ov = mkOv("netmap"), old = dgUi.map;
    dgUi.map = kind; let html; try { html = floorMapOverlay(); } finally { dgUi.map = old; }
    ov.innerHTML = html.replace('data-dg="close-map"', 'data-nb="closeov"'); ov.hidden = false;
    ov.onclick = e => { if (e.target.closest("[data-nb='closeov']")) ov.hidden = true; };
  }
  function openHeroes() {
    const ov = mkOv("netheroes");
    const party = state.party || [];
    ov.innerHTML = `<div class="net-panel fx-frame"><h3>Герои</h3>${party.length ? party.map(c => `<div class="net-row"><button class="fx-btn" data-hero="${c.id}" style="flex:1;text-align:left">${esc(c.name)} · ${raceById(c.race).name} · ${c.level} ур.${G.isMine(c) ? " · мой" : ""}</button><small>${hpOf(c)}/${maxHp(c)}</small></div>`).join("") : `<p class="net-msg">Героев пока нет: ведущий ещё не назначил тебе героя.</p>`}
      ${G.canCreate() && N.status === "online" ? `<button class="fx-btn primary" data-nb="create">Создать своего героя</button>` : ""}
      <button class="fx-btn" data-nb="closeov">Закрыть</button></div>`;
    ov.hidden = false;
    ov.onclick = e => { if (e.target === ov || e.target.closest("[data-nb='closeov']")) ov.hidden = true; if (e.target.closest("[data-nb='create']")) { ov.hidden = true; if (battleOn()) { toast("Во время боя героев не создают"); return; } G.follow = false; document.body.classList.remove("net-follow"); openForge("race", "more"); } const b = e.target.closest("[data-hero]"); if (b) { ov.hidden = true; openHero(b.dataset.hero); } };
  }
  function openMore() {
    const ov = mkOv("netheroes"), cr = lsGet(PLAYER_KEY) || {};
    ov.innerHTML = `<div class="net-panel fx-frame" style="position:relative"><h3 style="margin-right:52px">Меню</h3><button class="gear-btn" data-action="settings" data-nb="closeov" aria-label="Настройки">${typeof ICO_GEAR === "string" ? ICO_GEAR : "⚙"}</button><p>Комната: <b>${esc(cr.code || "—")}</b> · ${esc(STATUS_RU[N.status] || N.status)}</p>
      ${APP_BUILD ? `<p class="net-ro-note">Версия от ${esc(APP_BUILD)}</p>` : ""}
      <button class="fx-btn" data-nb="map">Карта этажа</button>
      <button class="fx-btn" data-nb="lib">Библиотека</button>
      ${N.status !== "online" ? `<button class="fx-btn primary" data-nb="join">Подключиться к комнате</button>` : ""}
      <button class="fx-btn upd-btn" data-upd="${updUi.state === "downloaded" ? "apply" : updUi.state === "available" ? "ask" : "check"}">${UPD_LABEL[updUi.state]}</button>
      <button class="fx-btn danger" data-nb="leave">Выйти из комнаты</button><button class="fx-btn" data-nb="closeov">Закрыть</button></div>`;
    ov.hidden = false;
    ov.onclick = e => { if (e.target === ov || e.target.closest("[data-nb='closeov']")) ov.hidden = true; if (e.target.closest("[data-nb='map']")) { ov.hidden = true; openMap(); } if (e.target.closest("[data-nb='lib']")) { ov.hidden = true; openLibrary(); } if (e.target.closest("[data-nb='join']")) { ov.hidden = true; showJoin(); } if (e.target.closest("[data-nb='leave']")) { ov.hidden = true; N.toHost("bye", {}); N.leave(); lsSet(PLAYER_KEY, null); showJoin(); } };
  }

  /* ---- вход в комнату ---- */
  function buildJoin() { mkOv("netjoin"); document.addEventListener("click", e => { if (e.target.closest("[data-nj='open']")) showJoin(); }); }
  function showJoin() {
    const ov = mkOv("netjoin"), cr = lsGet(PLAYER_KEY) || {};
    ov.hidden = false;
    ov.innerHTML = `<div class="net-panel fx-frame"><div class="fx-eyebrow">Исследователи лабиринта</div><h3>Подключиться к партии</h3>
      <p>Попроси ведущего код комнаты и впиши его ниже.</p>
      <label>Код комнаты<input id="nj-code" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(cr.code || "")}"></label>
      <label>Твоё имя<input id="nj-name" maxlength="24" autocomplete="off" value="${esc(cr.name || "")}"></label>
      <p class="net-msg" id="nj-msg"></p>
      <button class="fx-btn primary big" data-nj="go">Подключиться</button><button class="fx-btn" data-nj="later">Позже: свои герои и справочник</button></div>`;
    ov.onclick = e => {
      if (e.target.closest("[data-nj='later']")) { ov.hidden = true; goOffline(); return; }
      if (!e.target.closest("[data-nj='go']")) return;
      const code = ov.querySelector("#nj-code").value.trim(), name = ov.querySelector("#nj-name").value.trim() || "Игрок";
      if (code.length < 4) { ov.querySelector("#nj-msg").textContent = "Введи код комнаты."; return; }
      C.msg = "Подключаюсь…"; updateJoinMsg(); connect(code, name, (lsGet(PLAYER_KEY) || {}).pid);
    };
  }
  function updateJoinMsg() { const m = document.getElementById("nj-msg"); if (m) m.textContent = C.msg; }
  function hideJoin() { const ov = document.getElementById("netjoin"); if (ov) ov.hidden = true; }

  /* ---- ограничения в меню героя ---- */
  const VIEW_OK = new Set(["tab", "close", "kills", "sack", "help"]);
  const FORBID = new Set(["hp", "mp", "insp", "luck", "revive", "ess-release", "ess-add-toggle", "ess-add", "ess-take", "add-toggle"]);
  document.addEventListener("click", e => {
    if (isMaster()) return;
    const el = e.target.closest("#heroov [data-hx],#heroov [data-hadd]"); if (!el) return;
    const hx = el.dataset.hx, c = heroUi && heroById(heroUi.id);
    let ok = hx !== undefined && VIEW_OK.has(hx);
    if (!ok && hx !== undefined && !FORBID.has(hx) && el.dataset.hadd === undefined) {
      ok = G.isMine(c) && !battleOn();
      if (ok && (hx === "give" || hx === "coin-give")) { const to = heroById(el.dataset.to); ok = !!to; }          // передать можно любому герою: чужому — через ведущего (giveItem / giveGold)
    }
    if (!ok) { e.stopImmediatePropagation(); e.preventDefault(); toast(FORBID.has(hx) || el.dataset.hadd !== undefined ? "Это делает ведущий" : battleOn() ? "Во время боя меню героя только для просмотра" : "Это чужой герой: можно только смотреть"); }
  }, true);
  // Убираем из меню героя кнопки ведущего (чтобы их не было видно, а не только не работали).
  const stripMaster = () => {
    if (isMaster()) return;
    const root = document.getElementById("heroov"); if (!root) return;
    root.querySelectorAll([...FORBID].map(x => `[data-hx="${x}"]`).join(",") + ",[data-hadd]").forEach(b => b.remove());
    root.querySelectorAll(".btn-row,.add-list").forEach(r => { if (!r.children.length) r.remove(); });
  };
  new MutationObserver(stripMaster).observe(document.getElementById("heroov"), { childList: true });

  /* ---- библиотека: только чтение (знания отряда записывает ведущий) ---- */
  const LIB_FORBID = ["add", "cancel-add", "pick", "confirm-add", "reveal", "cancel-reveal", "toggle", "confirm-reveal"];
  document.addEventListener("click", e => { if (isMaster()) return; const el = e.target.closest("#libov [data-lx]"); if (el && LIB_FORBID.includes(el.dataset.lx)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  new MutationObserver(() => {
    if (isMaster()) return;
    const root = document.getElementById("libov"); if (!root) return;
    root.querySelectorAll(LIB_FORBID.map(x => `[data-lx="${x}"]`).join(",")).forEach(b => b.remove());
  }).observe(document.getElementById("libov"), { childList: true, subtree: true });

  // Пока открыто создание героя, нижняя панель клиента прячется.
  new MutationObserver(() => document.body.classList.toggle("net-forge", !document.getElementById("forge").hidden)).observe(document.getElementById("forge"), { attributes: true, attributeFilter: ["hidden"] });
  G.ready = true;
})();
