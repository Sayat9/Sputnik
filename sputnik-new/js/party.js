/* Сетевая партия поверх net.js: ведущий держит мир и рассылает события, игроки шлют приказы. Перенесено из Sputnik (netglue.js) в упрощённом виде.
   Сообщения: hello (вход), cmd (приказ игрока), ev (событие мира), bye (игрок ушёл), kicked, closed. Менялся формат — увеличь Net.ver. */
(function () {
  const N = Net, KEY = "sputnik-new.room.v1", MAX = 8, banned = {};
  const mem = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }, keep = o => { try { localStorage.setItem(KEY, JSON.stringify({ ...mem(), ...o })); } catch (e) { /* без хранилища код просто не запомнится */ } };
  const awake = on => { try { if (window.LabApp && LabApp.keepAlive) LabApp.keepAlive(on); } catch (e) { /* старый установщик: связь держится, только пока игра на экране */ } };
  const P = window.Party = { on: {}, error: "", MAX, get lastCode() { return mem().code || ""; } }, tell = (k, d) => P.on[k] && P.on[k](d);
  const all = l => { l.forEach(share); pace(l); }, share = e => { if (N.role === "host") N.broadcast("ev", e); tell("event", e); };

  /* Часы мира — у того, кто считает правила. Монстр в бою делает следующее действие, когда карта доиграла прошлое (due); раз в LIFE мс мир живёт сам: монстры бродят, стаи возвращаются.
     on.live — идёт ли игра: в меню время стоит. */
  const due = {}, LIFE = 2500; let life = 0;
  const pace = l => { const now = performance.now(); for (const e of l) for (const bid of new Set(e.k === "brawl" ? Object.values(e.set) : [e.bid || (World.unit(e.id) || {}).brawl])) if (bid) due[bid] = Math.max(now, due[bid] || 0) + World.span(e); };
  setInterval(() => {
    if (!World.master || !World.me || !P.on.live || !P.on.live()) return; const now = performance.now();
    for (const [bid, b] of Object.entries(World.brawls)) if (World.foes[b.id] && now >= (due[bid] || 0)) { delete due[bid]; all(World.step(bid)); } if (now >= life) { life = now + LIFE; all(World.tick()); }
  }, 70);

  // Приказ своего героя. Возвращает обещание: ошибка — ведущий не разрешил или нет связи.
  P.send = async c => { if (World.master) { all(World.act(World.id, c)); return; } await N.callHost("cmd", c, 8000); };

  let turn = 0;
  P.host = async room => { const my = ++turn; P.error = ""; tell("net"); awake(true); try { const code = await N.startHost({ code: room || mem().host }); keep({ host: code }); } catch (e) { if (my !== turn) return; P.error = "Не получилось создать комнату. Проверь интернет."; awake(false); } tell("net"); };
  P.join = (code, hero) => { P.error = ""; World.master = true; World.heroes = {}; keep({ code }); awake(true); N.join(code, hero.name, mem().code === code ? mem().pid : null, () => ({ hero: World.master || !World.me ? hero : World.me.hero })); };
  P.stop = () => {
    const role = N.role; turn++; if (!role && N.status === "off") return; awake(false);
    if (role === "host") { N.broadcast("closed"); for (const h of World.list()) if (h.id !== World.id) { World.take({ k: "leave", id: h.id }); tell("event", { k: "leave", id: h.id }); } World.settle().forEach(e => tell("event", e)); } else if (role === "client") N.toHost("bye");
    N.stopSoon(); tell("net");
  };
  P.kick = pid => { const p = N.players[pid]; if (N.role !== "host" || !World.heroes[pid]) return; banned[pid] = 1; if (p && p.link) { const l = p.link; l.onclose = null; l.send("kicked"); setTimeout(() => l.close(), 300); } drop(pid); };
  const drop = pid => { delete N.players[pid]; if (World.heroes[pid]) { const e = { k: "leave", id: pid }; World.take(e); share(e); all(World.settle()); } tell("net"); };
  P.skip = pid => { const h = World.heroes[pid]; if (N.role === "host" && h && World.goes(h)) all(World.pass(h.at === "hall" ? "" : h.brawl)); };                 // ведущий пропускает ход того, кто задумался

  // ведущий
  N.handle("hello", (d, link) => {
    if (N.role !== "host" || !d) return { error: "closed" }; if (d.ver !== N.ver) return { error: "version" };
    const pid = /^p[A-Z0-9]{6}$/.test(d.pid) ? d.pid : N.newPid(); if (banned[pid]) return { error: "banned" }; if (!World.heroes[pid] && World.list().length >= MAX) return { error: "full" };
    const h = World.add(pid, d.hero); N.bind(link, pid, h.hero.name); share({ k: "join", h: World.card(h) }); all(World.settle()); return { pid, world: World.snapshot(pid) };
  });
  N.handle("cmd", (c, link, p) => { if (N.role !== "host" || !p) throw new Error("Нет комнаты."); all(World.act(p.pid, c)); return true; });
  N.handle("bye", (d, link, p) => { if (N.role === "host" && p) { link.onclose = null; link.close(); drop(p.pid); } });
  // игрок
  N.handle("ev", e => { if (N.role === "client" && !World.master) { if (e.k === "stance" && e.id === World.id) return; World.take(e); tell("event", e); } });          // свою стойку игрок уже видит: запоздалый ответ не должен её вернуть
  const out = why => { if (N.role !== "client") return; awake(false); N.leave(); tell("out", why); };
  N.handle("kicked", () => out("Ведущий убрал тебя из комнаты.")); N.handle("closed", () => out("Ведущий закрыл комнату."));
  const NO = { version: "У тебя и ведущего разные версии игры. Обновите обе.", banned: "Ведущий убрал тебя из этой комнаты.", full: "В комнате уже нет мест.", closed: "Ведущий закрыл комнату." };
  N.on((ev, d) => {
    if (ev === "welcome") { keep({ pid: d.pid }); World.load(d.pid, d.world); P.error = ""; tell("in"); } else if (ev === "refused") { awake(false); tell("out", NO[d.error] || "Ведущий не пустил в комнату."); }
    else if (ev === "joinerror") P.error = /could not connect to peer|ведущий не отвечает|нет ответа/i.test(d) ? "Комната не отвечает. Проверь код и что ведущий в игре. Пробую ещё…" : "Нет связи. Проверь интернет. Пробую ещё…";
    else if (ev === "codechanged") keep({ host: d }); else if (ev === "player" && d && World.heroes[d.pid] && World.heroes[d.pid].off === d.online) { const e = { k: "off", id: d.pid, off: !d.online }; World.take(e); share(e); if (e.off) setTimeout(() => { const h = World.heroes[d.pid]; if (N.role === "host" && h && h.off) all(World.settle()); }, World.WAIT + 50); }
    tell("net");
  });
})();
