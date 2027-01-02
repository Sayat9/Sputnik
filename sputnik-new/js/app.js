/* Экраны и состояние. Один клиент: кто он в партии, решает status — solo (один), host (ведущий) или player (игрок). Мир — world.js, сеть — party.js. */
(function () {
  const $ = id => document.getElementById(id), app = $("app"), { WEAPONS, RACES, GENDERS } = Data;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const STATUS = { solo: ["Одиночная", "Играешь сам, без сети."], host: ["Ведущий", "Создаёт комнату и зовёт друзей."], player: ["Игрок", "Входит в комнату по коду ведущего."] };
  const KEY = "sputnik-new.v1", load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ settings: S.settings, net: S.net, code: S.code, draft: S.draft })); } catch (e) { /* хранилище недоступно — играем без него */ } };
  const old = load(), calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const S = {
    screen: "menu", status: "solo", net: STATUS[old.net] && old.net !== "solo" ? old.net : "host",
    settings: { anim: !calm, grid: false, ...old.settings },
    draft: { race: "human", gender: "m", look: 1, name: "", weapon: "sword", ...old.draft },
    code: String(old.code || ""), panel: "", note: "", get hero() { return World.me && World.me.hero; }, get pos() { const m = World.me; return { x: m.x, y: m.y }; }, get props() { return World.props; },
  };
  if (!Data.race(S.draft.race)) S.draft.race = "human"; if (!Data.weapon(S.draft.weapon)) S.draft.weapon = "sword"; if (!GENDERS[S.draft.gender]) S.draft.gender = "m"; if (!Data.looks(S.draft.race, S.draft.gender).includes(S.draft.look)) S.draft.look = 1;
  let map = null, timer = 0; const APP = window.LabApp;

  /* ===== пиксельные значки 12×12 ===== */
  const ICON = {
    guard: ["############", "#ooooo+++++#", "#ooooo+++++#", "#ooooo+++++#", "#ooooo+++++#", "#ooooo+++++#", "#ooooo+++++#", ".#oooo++++#.", ".#oooo++++#.", "..#ooo+++#..", "...#oo++#...", "....####...."],
    toss: [".......#####", ".......#+++#", "........#++#", ".......#+#+#", "......#o#.##", ".....#o#....", "....#o#.....", "...#o#......", "..#o#.......", ".#o#........", "#o#.........", "##.........."],
    rest: ["............", ".....#......", "....#+#.....", "....#++#....", "...#+++#....", "...#++++#...", "..#++oo+#...", "..#+oooo+#..", "..#+oooo+#..", "...#+oo+#...", "##########..", "#oooooooo#.."],
    arrows: [".........###", "........#oo#", ".......#ooo#", "......#o###.", ".....#o#....", "....#o#.....", "...#o#......", "..#o#.......", "###o#.......", "#++#........", "#++#........", "####........"],
    dash: ["......####..", ".....#oooo#.", "++...#oooo#.", ".....#ooo##.", "+++.##oooo#.", "...#oo#oo#..", "++.##.#oo##.", ".....##ooo#.", "+++.#oo##oo#", "...#oo#..##.", "++.#o#......", "...##......."],
    move: ["....####....", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo##...", "....#oooo##.", "....#oooooo#", "....#oooooo#", "....########", "....#++#+++#", "....########"],
    attack: [".........###", "........#oo#", ".......#oo#.", "......#oo#..", ".....#oo#...", "....#oo#....", "##.#oo#.....", "#+#oo#......", ".#++#.......", "..#++#......", ".#+##+#.....", "##...##....."],
    bag: ["....####....", "...#....#...", "..########..", ".#oooooooo#.", ".#o######o#.", ".#oooo++oo#.", "#+#ooooooo##", "#o#oooooo#o#", "#o########o#", "#o#oo++oo#o#", ".##oooooo##.", "..########.."],
    map: ["............", "###..####..#", "#oo##oooo##o", "#oooooo+oooo", "#o+oo#ooo+oo", "#oo+o#oo+ooo", "#ooo+o#+oooo", "#oooo#ooo++o", "#oo##ooo#ooo", "#ooooooooooo", "#oo##oooo##o", "###..####..#"],
    skill: [".....##.....", ".....##.....", "....#++#....", "....#++#....", "####++++####", "#++++oo++++#", ".##++oo++##.", "...#++++#...", "..#++##++#..", "..#+#..#+#..", ".#+#....#+#.", ".##......##."],
    extra: ["############", "#oooooooooo#", ".#++++++++#.", "..#++++++#..", "...#++++#...", "....#++#....", "....#o+#....", "...#oo+o#...", "..#ooo+oo#..", ".#ooo+++oo#.", "#oo+++++++o#", "############"],
    info: ["..########..", ".#oooooooo#.", "#ooo++++ooo#", "#ooo++++ooo#", "#oooooooooo#", "#oo+++++ooo#", "#ooo++++ooo#", "#ooo++++ooo#", "#ooo++++ooo#", "#oo++++++oo#", ".#oooooooo#.", "..########.."],
  };
  ICON.door = ["..########..", ".#oooooooo#.", "#oo######oo#", "#o#++++++#o#", "#o#++++++#o#", "#o#++++++#o#", "#o#++++++#o#", "#o#+++##+#o#", "#o#+++##+#o#", "#o#++++++#o#", "#o#++++++#o#", "############"];
  ICON.talk = ["..########..", ".#oooooooo#.", "#oooooooooo#", "#oo++oo++oo#", "#oo++oo++oo#", "#oooooooooo#", ".#oooooooo#.", "..###ooo##..", "....#oo#....", "....#o#.....", "....##......", "............"];
  ICON.book = [".##########.", "#oooooooooo#", "#ooo++++ooo#", "#oo++++++oo#", "#oo+#++#+oo#", "#oo++++++oo#", "#ooo++++ooo#", "#ooo+##+ooo#", "#oooooooooo#", "#o#########.", "#+++++++++#.", ".##########."];
  ICON.coin = ["............", "...######...", "..#oooooo#..", ".#oo++++oo#.", ".#o+oooo+o#.", ".#o+o++o+o#.", ".#o+o++o+o#.", ".#o+oooo+o#.", ".#oo++++oo#.", "..#oooooo#..", "...######...", "............"];
  ICON.star = [".....##.....", "....#oo#....", "....#oo#....", "#####oo#####", "#oooo++oooo#", ".#oo++++oo#.", "..#o++++o#..", "..#oo++oo#..", ".#ooo##ooo#.", ".#oo#..#oo#.", "#oo#....#oo#", "###......###"];
  // n — имя из ICON или сами строки рисунка (добыча)
  const icon = (n, a = "#c98a4a", b = "#ffe08a") => `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${(ICON[n] || n).map((r, y) => [...r].map((c, x) => (c === "." ? "" : `<rect x="${x}" y="${y}" width="1" height="1" fill="${c === "#" ? "#1d140a" : c === "o" ? a : b}"/>`)).join("")).join("")}</svg>`;

  /* ===== слоты экипировки (названия и порядок — из Sputnik). Пока носится только оружие ===== */
  const SLOTS = { l: [["head", "Шлем"], ["body", "Тело"], ["hands", "Перчатки"], ["feet", "Ботинки"], ["back", "Спина"]], r: [["main", "Правая рука"], ["off", "Левая рука"], ["ring1", "Кольцо"], ["ring2", "Кольцо"], ["charm", "Талисман"]] };
  const PX = {
    head: ["...####...", "..#....#..", ".#......#.", ".#......#.", ".########.", ".#.#..#.#.", ".#.#..#.#.", ".#..##..#.", ".#..##..#.", "..##..##.."], body: [".##....##.", "#..####..#", "#........#", "#.#....#.#", ".##....##.", "..#....#..", "..#....#..", "..#....#..", "..#....#..", "..######.."],
    hands: ["..#.#.#...", ".#.#.#.#..", ".#.#.#.#..", ".#.#.#.#..", "##.....#..", "#......#..", "#......#..", ".#....#...", "..####....", "..####...."], feet: ["..#####...", "..#...#...", "..#...#...", "..#...#...", "..#...##..", "..#.....#.", "..#......#", "..########", "..#......#", "..########"],
    back: ["..######..", "..#....#..", ".#......#.", ".#......#.", ".#......#.", "#........#", "#........#", "#........#", "#.#.##.#.#", ".#.#..#.#."], main: [".......###", "......#..#", ".....#..#.", "....#..#..", "...#..#...", "#.#..#....", ".#..#.....", ".###......", "#...#.....", "##........"],
    off: ["##########", "#...##...#", "#...##...#", "#...##...#", "##########", "#...##...#", ".#..##..#.", ".#..##..#.", "..#.##.#..", "...####..."], ring: ["...####...", "...#..#...", "....##....", "..######..", ".##....##.", ".#......#.", ".#......#.", ".#......#.", ".##....##.", "..######.."],
    charm: [".#......#.", ".#......#.", "..#....#..", "...#..#...", "....##....", "...####...", "..#....#..", "..#....#..", "...#..#...", "....##...."],
  };
  const ghost = k => `<svg viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">${PX[k.replace(/\d/, "")].map((r, y) => [...r].map((c, x) => (c === "#" ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : "")).join("")).join("")}</svg>`;
  const slot = ([k, name]) => { const w = k === "main" && Data.weapon(S.hero.weapon); return w ? `<button class="slot full" data-win="bag" aria-label="${name}: ${esc(w.name)}. Открыть рюкзак"><img src="assets/items/${w.id}.webp" alt=""><small>${esc(w.name)}</small></button>` : `<div class="slot" role="img" aria-label="${name}: пусто">${ghost(k)}<small>${name}</small></div>`; };
  const as = id => ({ ...S.hero, weapon: id });                                          // тот же герой с другим оружием в руках
  const cells = n => `${n} ${n === 1 ? "клетка" : n && n < 5 ? "клетки" : "клеток"}`, span = (a, b) => (a === b ? String(a) : `${a}–${b}`), coin = () => icon("coin", "#e8b93c", "#fff0b0"), star = () => icon("star", "#8fc7e8", "#ffffff");

  /* ===== бестиарий: сначала пуст, страница появляется с первой встречи и заполняется в боях (что герой узнал — lore в world.js) =====
     Встреча — имя, вид и место; удар монстра — урон; первая победа — здоровье, опыт и золото; третья — скорость, уклонение, броня; повадка и добыча — когда их увидишь. */
  const KNOW = 3, lore = id => World.me.lore[id], known = id => !!lore(id), full = id => { const q = lore(id), k = Foes.KIND[id]; return known(id) && q.dmg && q.skill && q.n >= KNOW && k.loot.every(l => q.loot[l[0]]) && Foes.homes(id).length <= Object.keys(q.at).length; };
  const face = (id, big) => (Foes.face(id) && !big ? `<img src="${Foes.face(id)}" alt="">` : `<canvas width="76" height="76" data-beast="${id}"${big ? " data-big" : ""}></canvas>`);
  const page = id => {
    const k = Foes.KIND[id], q = lore(id), no = `<i class="no">?</i>`, on = (ok, v) => (ok ? v : no), one = q.n > 0, lot = q.n >= KNOW, homes = Foes.homes(id).length, at = Land.ZONES.filter(z => q.at[z.id]).map(z => z.name), ways = [q.dmg ? "" : "пропусти удар – узнаешь урон", one ? "" : "победи – узнаешь здоровье, опыт и золото", lot ? "" : `победи ${KNOW} раза – узнаешь скорость и уклонение`, q.skill ? "" : "повадка откроется, когда монстр её покажет", k.loot.every(l => q.loot[l[0]]) ? "" : "добыча – когда выпадет"].filter(Boolean);
    return `<section class="beast"><figure${Foes.face(id) ? "" : ` class="bare"`}>${Foes.face(id) ? face(id) : ""}${face(id, true)}</figure><div><b>${k.name}</b><p>${k.text}</p><small>Побед: ${q.n}</small></div></section>
      <dl class="side"><dt>Здоровье</dt><dd>${on(one, k.hp)}</dd><dt>Урон</dt><dd>${on(q.dmg, span(...k.dmg) + (k.hits > 1 ? `, ударов: ${k.hits}` : ""))}</dd><dt>Дальность удара</dt><dd>${on(q.dmg, cells(k.reach))}</dd><dt>Скорость</dt><dd>${on(lot, cells(k.sp))}</dd><dt>Уклонение</dt><dd>${on(lot, k.dodge + "%")}</dd><dt>Броня</dt><dd>${on(lot, k.armor)}</dd><dt>Опыт</dt><dd>${on(one, k.xp)}</dd><dt>Золото</dt><dd>${on(one, span(...k.gold))}</dd></dl>
      <h3>Где живёт</h3><p>${at.join(", ")}${at.length < homes ? ` и ещё где-то ${no}` : ""}</p><h3>Повадка</h3><p>${q.skill ? `<b>${k.skill[0]}.</b> ${k.skill[1]}` : no}</p>
      <h3>Добыча</h3><ul class="loot">${k.loot.map(([g]) => `<li>${q.loot[g] ? `${goods(g)}<span>${goodsName(g)}</span>` : `<i class="blankbox">?</i><span>Ещё не выпадало</span>`}</li>`).join("")}</ul>${ways.length ? `<p class="have">Как узнать больше: ${ways.join("; ")}.</p>` : ""}<button class="pbtn wide" data-beast=""><b>Все монстры</b></button>`; };
  const goods = id => (id === "arrow" ? icon("arrows", "#d8b67c", "#d2553c") : icon(Foes.GOODS[id].rows, Foes.GOODS[id].a, Foes.GOODS[id].b)), goodsName = id => (id === "arrow" ? "Стрелы" : Foes.GOODS[id].name);
  // Живые фигурки в бестиарии: смотрят на игрока и перебирают лапами.
  function dolls() { for (const cv of document.querySelectorAll("canvas[data-beast]")) { const s = Foes.sprite({ kind: cv.dataset.beast }, 4, S.settings.anim ? { walk: (performance.now() / 900) % 1 } : { idle: 0 }, cv.dataset.big == null ? 32 : 44), x = cv.getContext("2d"); x.clearRect(0, 0, 76, 76); x.drawImage(s, Math.round(38 - s.width / 2), Math.round(38 - s.height / 2)); } }

  /* ===== окна поверх игры ===== */
  const WIN = {
    status: ["Статус", () => { const h = S.hero, r = Data.race(h.race), w = Data.weapon(h.weapon), core = Data.core(h), side = Data.side(h), me = World.me;
      return `<section class="outfit"><div>${SLOTS.l.map(slot).join("")}</div><figure><img src="${Data.portrait(h)}" alt="Портрет героя"><figcaption>${esc(h.name)}</figcaption></figure><div>${SLOTS.r.map(slot).join("")}</div></section>
      <h3>О персонаже</h3><dl><dt>Раса</dt><dd>${esc(r.name)}</dd><dt>Пол</dt><dd>${GENDERS[h.gender]}</dd><dt>Оружие</dt><dd>${esc(w.name)}${World.calm(me) ? ", убрано" : ""}</dd><dt>Урон</dt><dd>${Data.dmgText(h)}, ${w.type}</dd><dt>Дальность</dt><dd>${cells(Data.reach(h))}</dd><dt>Уровень</dt><dd>${Data.level(h)}, множитель прироста ${Data.num(Data.grow(h))}</dd><dt>Опыт</dt><dd>${me.xp}</dd><dt>Золото</dt><dd>${me.gold}</dd></dl>
      <h3>Характеристики</h3><div class="stats">${Object.entries(Data.CORE).map(([k, n]) => `<div><small>${n}</small><b>${core[k]}</b></div>`).join("")}</div>
      <h3>Показатели</h3><dl class="side">${Object.entries(Data.SIDE).map(([k, [n, , u]]) => `<dt>${n}</dt><dd>${k === "hp" || k === "mp" ? Data.num(me[k]) + " из " : ""}${Data.num(side[k])}${u || ""}</dd>`).join("")}<dt>Скорость</dt><dd>${cells(Data.speed(h))}</dd><dt>Стрелы</dt><dd>${me.arrows}</dd>${me.stuck ? `<dt>Застряло стрел</dt><dd>${me.stuck}</dd>` : ""}</dl>
      <p class="have">${S.status === "player" ? "Твоего героя хранит ведущий." : Save.failed ? "Сохранить не получилось: нет доступа к памяти устройства." : `Игра сохраняется сама. Последний раз: ${new Date(Save.time).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}.`}</p><button class="pbtn wide" data-act="quit"><b>Выйти в главное меню</b></button>`; }],
    room: ["Комната", () => { const n = Net, host = S.status === "host", l = [...new Set([...World.order(), ...World.list()])], dot = on => `<i class="dot${on ? " on" : ""}"></i>`;
      return `${n.code ? `<p class="codecap">Код комнаты</p><p class="code" id="code">${esc(n.code)}</p>` : ""}<p class="roomsay" role="status">${esc(Party.error || (n.status === "starting" ? "Создаю комнату…" : host ? "Отправь код друзьям: они выбирают «Сетевая игра» → «Игрок»." : n.status === "online" ? "Ты в комнате ведущего." : "Связь пропала. Подключаюсь снова…"))}</p>
      ${host && n.code ? `<button class="pbtn wide" data-act="copy"><b>${S.copied ? "Скопировано" : "Скопировать код"}</b></button>` : ""}${host && !n.code && n.status === "off" ? `<button class="pbtn wide gold" data-act="room"><b>Попробовать ещё раз</b></button>` : ""}
      <h3>Герои: ${l.length} из ${Party.MAX}</h3><ul class="crew">${l.map(h => `<li>${dot(!h.off)}<span>${esc(h.hero.name)}<small>${h.id === "host" ? "ведущий" : h.off ? "нет связи" : "игрок"}${h.id === World.id ? ", это ты" : ""}${h.down ? ", пал" : h.at === "land" ? ", " + Land.place(h).toLowerCase() + (h.brawl ? ", в бою" : "") : ""}${!h.down && World.goes(h) ? ", сейчас ходит" : ""}</small></span>${host && h.id !== World.id && World.goes(h) ? `<button class="pbtn small" data-skip="${h.id}"><b>Пропустить</b></button>` : ""}${host && h.id !== World.id ? `<button class="pbtn small" data-kick="${h.id}"><b>${S.kick === h.id ? "Точно?" : "Убрать"}</b></button>` : ""}</li>`).join("")}</ul>
      ${n.logs.length ? `<details><summary>Журнал связи</summary><pre>${esc(n.logs.slice(-20).join("\n"))}</pre></details>` : ""}
      <button class="pbtn wide" data-act="${host ? "close" : "quit"}"><b>${host ? "Закрыть комнату" : "Выйти из комнаты"}</b></button>`; }],
    bag: ["Рюкзак", () => { const cur = S.hero.weapon, w = Data.weapon(S.pick || cur), on = w.id === cur, free = !World.table(World.me), gone = Object.entries(World.me.goods).filter(q => q[1] > 0);
      return `<div class="bagsel"><img src="assets/items/${w.id}.webp" alt=""><div><b>${esc(w.name)}</b><span>Урон ${Data.dmgText(as(w.id))}, ${w.type}. Дальность: ${cells(Data.reach(as(w.id)))}.${on ? "" : free ? (World.calm(World.me) ? " В городе оружие убрано." : "") : !World.mine ? " Сменить можно в свой ход." : World.me.bonus ? " Доп. действие уже потрачено." : " Смена: доп. действие."}</span></div><button class="pbtn${on ? "" : " gold"}" data-swap="${w.id}"${on || (free ? World.calm(World.me) : !World.mine || World.me.bonus) ? " disabled" : ""}><b>${on ? "В руках" : "Взять"}</b></button></div>
      <div class="baggrid">${WEAPONS.filter(q => World.me.bag.includes(q.id)).map(q => `<button class="slot full${q.id === cur ? " worn" : ""}" data-pick="${q.id}" aria-pressed="${q.id === w.id}" aria-label="${esc(q.name)}${q.id === cur ? ", в руках" : ""}"><img src="assets/items/${q.id}.webp" alt=""><small>${esc(q.name)}</small></button>`).join("")}<div class="slot full ammo" role="img" aria-label="Стрелы: ${World.me.arrows}">${icon("arrows", "#d8b67c", "#d2553c")}<small>Стрелы ×${World.me.arrows}</small></div></div>
      <h3>Добыча</h3><div class="baggrid"><div class="slot full ammo" role="img" aria-label="Золото: ${World.me.gold}">${coin()}<small>Золото ${World.me.gold}</small></div>${gone.map(([id, n]) => `<div class="slot full ammo" role="img" aria-label="${goodsName(id)}: ${n}">${goods(id)}<em>${n}</em><small>${goodsName(id)}</small></div>`).join("")}${"<div class=\"slot\"></div>".repeat(Math.max(0, 7 - gone.length))}</div>`; }],
    beasts: ["Бестиарий", () => (S.beast && known(S.beast) ? page(S.beast) : `<p class="have">Открыто ${Foes.LIST.filter(known).length} из ${Foes.LIST.length}. ${Foes.LIST.some(known) ? "Нажми на монстра, чтобы прочитать о нём." : "Страницы появятся, когда встретишь монстров."}</p><div class="beasts">${Foes.LIST.map(id => (known(id) ? `<button class="slot full${full(id) ? " worn" : ""}" data-beast="${id}">${face(id)}<small>${Foes.KIND[id].name}</small></button>` : `<div class="slot" role="img" aria-label="Неизвестный монстр"><b>?</b></div>`)).join("")}</div>`)],
    shop: ["Магазин", () => `<p>Товаров пока нет.</p><div class="baggrid shelf">${"<div class=\"slot\"></div>".repeat(12)}</div>`],
    map: ["Карта", () => `<div class="atlas"><canvas id="atlas" aria-label="Карта: ${Land.place(World.me)}"></canvas><div class="zoom"><button class="pbtn small" data-zoom="1.6" aria-label="Ближе"><b>+</b></button><button class="pbtn small" data-zoom="0.625" aria-label="Дальше"><b>−</b></button><button class="pbtn small" data-zoom="0"><b>К герою</b></button></div></div>`],
  };
  // большой мир; бой с монстрами; бой или площадка с манекенами; свободная ходьба (последний удар боя сначала доигрывается)
  const wide = () => !!World.me && World.me.at === "land", war = () => wide() && !!World.me.brawl, armed = () => wide() && World.fight(World.me), roaming = () => wide() && !armed() && !World.me.down && !(map && map.striking);
  let atlas = null;
  function win() { const el = $("win"); if (!el) return; if (S.win === "map" && atlas && atlas.at === World.me.at && $("atlas")) return atlas.paint(); const old = el.querySelector(".scroll"), top = old && el.dataset.w === S.win ? old.scrollTop : 0; el.hidden = !S.win; el.dataset.w = S.win; el.innerHTML = S.win ? `<section class="wbox" role="dialog" aria-label="${WIN[S.win][0]}"><header><h2>${WIN[S.win][0]}</h2><button class="pbtn small" data-win="">Закрыть</button></header><div class="scroll">${WIN[S.win][1]()}</div></section>` : ""; const n = el.querySelector(".scroll"); if (n) n.scrollTop = top; atlas = null; if (S.win === "map") { el.querySelector("h2").textContent = Land.place(World.me); atlas = Atlas.big(el); } dolls(); }
  function openWin(w) { if ((map.walking && !roaming()) || map.striking) return; Stick.drop(); if (map.moving || map.attacking) map.cancel(); if (w !== "shop" && S.win !== "shop") S.panel = ""; S.win = w; S.pick = ""; S.kick = ""; S.beast = "";                 // из магазина возвращаемся в разговор
    win(); deck(); }

  /* ===== окошко урона над целью и всплывающие числа ===== */
  const place = (el, p) => { const s = app.querySelector(".stage").getBoundingClientRect(), q = map.toScreen(p), c = map.toScreen({ x: 1, y: 0 }).x - map.toScreen({ x: 0, y: 0 }).x, w = el.offsetWidth / 2 + 6; el.style.left = Math.max(w, Math.min(s.width - w, q.x - s.left)) + "px"; el.style.top = q.y - s.top - c * .55 + "px"; };
  const chance = risk => Math.round((1 - Data.GRAZE) ** risk.length * 100), called = o => (o.hero ? o.hero.name : World.foes[o.id] === o ? Foes.of(o).name : o.name || "преграда");
  function tip() { const el = $("tip"); if (!el || !map) return; const t = map.target; el.hidden = !t || map.striking; if (el.hidden) return; const risk = map.risk; el.innerHTML = `<b>${Data.dmgText(S.hero)}</b>${risk.length ? `<small>попасть: ${chance(risk)}%</small>` : ""}`; place(el, t);
    // Герой прямо над целью: окошко снизу, чтобы его не закрывать.
    const m = map.me, under = m.y < t.y && t.y - m.y < 3 && Math.abs(m.x - t.x) < 2; el.classList.toggle("under", under); if (under) el.style.top = map.toScreen({ x: t.x, y: t.y + 1 }).y - app.querySelector(".stage").getBoundingClientRect().top - (map.toScreen({ x: 1, y: 0 }).x - map.toScreen({ x: 0, y: 0 }).x) * .45 + "px"; }
  const float = (p, text, cls = "", wait = 0) => setTimeout(() => { const fx = $("fx"); if (!fx || !map) return; const el = Object.assign(document.createElement("b"), { className: "num " + cls, textContent: text }); fx.append(el); place(el, p); setTimeout(() => el.remove(), 1100); }, wait);
  const coins = n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "монета" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "монеты" : "монет"}`;
  // Удар дошёл до цели: число над ней и строка о том, что случилось со мной или из-за меня.
  function hit(e, h) {
    const beast = !h.hero, me = e.t.hero === World.id, n = "−" + Data.num(e.dmg), win = e.win && e.win.to.includes(World.id) ? { xp: e.win.xp, gold: share(e) } : null, graze = e.graze ? "Задета преграда. " : "";
    if (h.id === World.id) S.last = e.t.foe != null ? `${e.name}: ${e.miss ? "промах" : n}${e.hp ? "" : ", насмерть"}${e.broke ? ", стрела сломалась" : ""}${win ? `. Опыт +${win.xp}, золото +${win.gold}` : ""}` : e.t.hero == null && e.t.prop == null ? "Выстрел попал в преграду" : `${graze}${e.name}: ${e.miss ? "промах" : n}${e.hp ? "" : e.t.hero != null ? ", пал" : ", разрушен"}${e.broke ? ", стрела сломалась" : ""}`;
    else if (me) S.last = beast ? (e.miss ? `${e.by}: промах` : `${e.by}: ${n}${e.ill ? ". Герой отравлен" : ""}${e.steal ? `. Украдено: ${coins(e.steal)}` : ""}${e.push ? ". Героя отбросило" : ""}`) : `${graze}${e.name}: ${e.miss ? "промах" : n}${e.hp ? "" : ", пал"}`;
    if (me && e.loss) S.loss = e.loss;
    float(e, e.miss ? "Мимо" : (e.crit ? "Крит! " : "") + n, e.miss ? "miss" : me && beast ? "ouch" : ""); if (win) { float(e, `+${win.xp} опыта`, "xp", 250); float(e, `+${coins(win.gold)}`, "gold", 450); } deck();
  }
  /* ===== подбор: что лежит на клетке героя и вокруг ===== */
  const near = () => { const m = World.me; return m && !m.down ? World.lying(m.at).map(i => [Math.max(Math.abs(i.x - m.x), Math.abs(i.y - m.y)), i]).filter(([d]) => d < 2).sort((a, b) => a[0] - b[0]).map(q => q[1]) : []; };
  // В большом мире одно нажатие собирает всё, что рядом.
  const pickBtn = (i, cls = "") => { const l = near(), rest = wide() && l.length > 1 ? ` и ещё ${l.length - 1}` : ""; return `<button class="pbtn ${cls}" data-item="${i.id}"${!World.table(World.me) || (World.mine && !World.me.bonus) ? "" : " disabled"}><b>Подобрать: ${World.GOODS[i.kind](i.n)}${rest}</b></button>`; };
  const atGate = () => { const m = World.me, g = Places.hall.gate; return m && !m.down && m.at === "hall" && m.x === g.x && m.y === g.y; }, gateBtn = (cls = "") => `<button class="pbtn ${cls}" data-act="enter"${World.mine ? "" : " disabled"}><b>Войти в город</b></button>`;
  const ready = () => map && !map.walking && !map.striking && !map.waiting;
  function purse() { const el = $("purse"), m = World.me; if (!el || !m) return; const k = m.gold + "," + m.xp; if (el.dataset.k === k) return; el.dataset.k = k; el.innerHTML = `${coin()}${m.gold}${star()}${m.xp}`; el.setAttribute("aria-label", `Золото ${m.gold}, опыт ${m.xp}`); }
  function strip() { const el = $("strip"); if (el) { el.classList.toggle("on", roaming()); const l = ready() ? near() : []; el.innerHTML = ready() && atGate() ? gateBtn("gold small") : l.length ? pickBtn(l[0], "gold small") : ""; } }
  const order = c => { S.panel = ""; if (map.moving || map.attacking) map.cancel(); deck(); return send(c).then(strip, () => {}); };

  /* ===== разговоры: картинка места внизу карты, варианты — на панели управления ===== */
  const TALK = {
    smith: { text: "Кузнец: «Заходи. Что нужно?»", shop: true, help: "Кузнец торгует оружием и бронёй. Открой «Магазин», чтобы посмотреть товары: пока полки пусты." },
    board: { text: "Объявлений пока нет." },
  };
  const SAY = { fountain: "Фонтан в центре города.", hatch: "Канализационный люк: закрыт.", yard: "Площадка: бой с манекенами, стрелы не тратятся. Уйти: «Движение».", north: "Северный выход: дальше пшеничные поля.", west: "Западный выход: дальше поля.", east: "Восточный выход: дальше поля.", south: "Южный выход: дальше каменистая земля.", smith: "Кузница: можно поговорить с кузнецом.", board: "Доска объявлений: можно прочитать." };
  /* ===== вне боя: нижняя панель с джойстиком. Пока герой идёт, она не пересоздаётся — меняются только надпись и кнопка ===== */
  const canTalk = () => { const s = Town.near(World.me); return !!s && !!TALK[s.id]; }, hands = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  const roamSay = () => { const s = Town.near(World.me) || Sights.near(World.me); return S.note ? esc(S.note) : s ? esc(s.text || SAY[s.id] || `${s.name}: пока закрыто.`) : hands ? "Стрелки: нажать – шаг, держать – бег." : "Тяни слегка – шаг, сильно – бег."; };
  function scene() { const el = $("scene"); if (!el) return; const on = S.panel === "talk"; for (const i of el.children) i.hidden = !on || i.dataset.id !== S.talk; el.hidden = !on; app.querySelector(".stage").classList.toggle("talk", on); }

  /* ===== круглая карта в углу и названия мест на крышах ===== */
  const MINI = () => (innerHeight < 700 ? 84 : 104);                                    // размер круглой карты; в стиле он же — --mini
  function locale() { const g = app.querySelector(".game"), el = $("mini"); if (!g || !World.me) return; g.classList.toggle("wide", wide()); g.style.setProperty("--mini", MINI() + "px"); el.hidden = !S.mini; if (S.mini) Atlas.mini(el.querySelector("canvas"), true); }
  function signs() {
    const fx = $("fx"), l = wide() ? Town.sites : []; if (!l.length) { for (const e of fx.querySelectorAll(".sign")) e.remove(); return; } const b = app.querySelector(".stage").getBoundingClientRect();
    for (const s of l) { let e = $("sg-" + s.id); if (!e) { e = Object.assign(document.createElement("b"), { className: "sign", id: "sg-" + s.id, textContent: s.name }); fx.prepend(e); } const [x, y, w, h] = s.r, q = map.toScreen({ x: x + w / 2 - .5, y: y + h / 2 - .5 }), c = map.cell; e.style.transform = `translate(${Math.round(q.x - b.left)}px, ${Math.round(q.y - b.top + c * .62)}px) translateX(-50%)`; e.hidden = q.x < b.left - 90 || q.x > b.right + 90 || q.y < b.top - 60 || q.y > b.bottom + 30; }
  }

  /* ===== название области: вошёл — на SHOW мс появляется вверху экрана =====
     Табличка одна: новое название сменяет прежнее, наложиться они не могут. Показали одно и то же дважды за SHORT мс — следующие MUTE мс при входе молчим. */
  const SHOW = 2800, SHORT = 10000, MUTE = 10000, entry = { zone: "", log: {} };
  function crossing() {
    const el = $("zone"), p = map.where, z = wide() ? Land.zone(Math.round(p.x), Math.round(p.y)) : { id: "" }, now = performance.now(); if (!el || z.id === entry.zone) return; entry.zone = z.id; el.classList.remove("on"); clearTimeout(entry.timer);
    if (!z.id) return; const q = entry.log[z.id] || (entry.log[z.id] = { shown: [], mute: 0 }); if (now < q.mute) return; q.shown = [...q.shown.filter(t => now - t < SHORT), now]; if (q.shown.length > 1) { q.shown = []; q.mute = now + MUTE; }
    banner(z.name, SHOW);
  }
  // Надпись вверху карты одна: название области или начало боя.
  function banner(text, ms, cls = "") { const el = $("zone"); if (!el) return; clearTimeout(entry.timer); el.className = "zone " + cls; el.textContent = text; void el.offsetWidth; el.classList.add("on"); entry.timer = setTimeout(() => el.classList.remove("on"), ms); }

  /* ===== имя, здоровье и мана у каждого героя; у монстров в бою — имя и здоровье =====
     Табличка стоит над героем или под ним — там, где не закрывает предмет, другого героя, оружие в его руках, окошко урона или табличку соседа. */
  function plates(list) {
    const fx = $("fx"); if (!fx || !map) return; signs(); crossing(); if (S.mini) Atlas.mini($("mini").querySelector("canvas")); if (S.win === "map" && atlas) atlas.paint(); if (S.win === "beasts") dolls(); const st = app.querySelector(".stage"), box = st.getBoundingClientRect(), c = map.cell, t = map.target, tipY = t && ($("tip").classList.contains("under") ? t.y + 1 : t.y - 1), seen = new Set();
    for (const { x, y, lift, h, v } of list) {
      const K = h.hero ? null : Foes.of(h), name = K ? K.name : h.hero.name; if (K && !h.brawl) continue; seen.add("pl-" + h.id); let el = $("pl-" + h.id); if (!el) { el = Object.assign(document.createElement("div"), { className: K ? "plate foe" : "plate", id: "pl-" + h.id, innerHTML: "<b></b><i class=\"hp\"><u></u></i>" + (K ? "" : "<i class=\"mp\"><u></u></i>") }); fx.prepend(el); }
      const s = K || Data.side(h.hero), hp = v.hold ? v.hold.hp : h.hp, down = !!h.down && !v.hold, now = World.goes(h) && (!!h.brawl || list.length > 1), key = [name, hp, h.mp, h.off, down, h.guard, h.ill, now].join(); if (el.dataset.k !== key) { el.dataset.k = key; el.firstChild.textContent = (now ? "▸ " : "") + name + (down ? " (пал)" : h.off ? " (нет связи)" : h.guard ? " (защита)" : h.ill ? " (яд)" : ""); el.classList.toggle("now", now); el.classList.toggle("down", down); el.querySelector(".hp u").style.width = Math.max(0, Math.min(1, hp / s.hp)) * 100 + "%"; if (!K) el.querySelector(".mp u").style.width = Math.max(0, Math.min(1, h.mp / s.mp)) * 100 + "%"; el.classList.toggle("off", h.off); }
      if (!v.walk || !v.side) {
        const price = m => { const j = h.y + m, look = h.dir % 8, up = look > 6.4 || look < 1.6, down = look > 2.4 && look < 5.6; let k = m < 0 ? (up ? 1 : 0) : (down ? 1 : 0) + .1; for (const [d, w] of [[0, 2], [-1, .6], [1, .6]]) if (World.busy(h.x + d, j, h.id)) k += w; for (const o of list) if (o.h !== h && o.v.side === m && o.h.y === h.y && Math.abs(o.h.x - h.x) < 2) k += 1.2; if (h.id === World.id && t && tipY === j && Math.abs(t.x - h.x) < 3) k += 3; if (m > 0 && h.y === map.N - 1 && map.toScreen({ x: h.x, y: h.y + 1 }).y > box.bottom) k += 5; return k; };
        v.side = price(-1) <= price(1) ? -1 : 1;
      }
      const q = map.toScreen({ x, y: y - (lift || 0) }); el.hidden = q.x < box.left - c || q.x > box.right + c || q.y < box.top - c || q.y > box.bottom + c; if (el.hidden) continue; const w = el.offsetWidth / 2 + 3, hgt = el.offsetHeight; el.style.transform = `translate(${Math.round(Math.max(w, Math.min(box.width - w, q.x - box.left)) - w + 3)}px, ${Math.round(q.y - box.top + (v.side < 0 ? -c * .67 - hgt : c * .67))}px)`;
    }
    for (const el of fx.querySelectorAll(".plate")) if (!seen.has(el.id)) el.remove();
  }

  /* ===== экраны ===== */
  const bar = (title, right = "") => `<header class="bar"><button class="btn" data-go="menu">Назад</button><h1>${title}</h1><div>${right}</div></header>`;
  const heroOf = s => s.world.heroes[s.id].hero;
  const VIEW = {
    menu: () => { const was = Save.read(); return `<main class="home">
      <img class="logo" src="assets/logo.png" alt="" width="132" height="132">
      <p class="eyebrow">Выживание за варвара</p><h1>Лабиринт Рафдонии</h1><div class="rule"><span></span></div>
      <p class="sub">Раз в месяц открываются врата лабиринта. Спустись за камнями и вернись живым.</p>
      ${was ? `<button class="btn primary big" data-act="resume">Продолжить<small>${esc(heroOf(was).name)}, ${Land.place(was.world.heroes[was.id]).toLowerCase()}${was.status === "host" ? ", комната" : ""}</small></button>` : ""}${S.broken ? `<p class="err" role="alert">Сохранение не открылось.</p>` : ""}
      <button class="btn${was ? "" : " primary"} big" data-act="new">Новая игра</button>
      <button class="btn big" data-go="net">Сетевая игра</button>
      <button class="btn big" data-go="settings">Настройки</button>
      ${APP ? `<button class="btn" id="upd" data-act="update"></button><p class="note" id="updsay" role="status"></p>` : ""}<p class="ver">Версия ${VERSION.n} от ${VERSION.date}</p></main>`; },
    net: () => `${bar("Сетевая игра")}<main class="col">
      <p class="sub">Приложение одно для всех. Выбери, кто ты в этой партии.</p>
      <div class="cards" role="group" aria-label="Статус">${["host", "player"].map(k => `<button class="card" data-net="${k}" aria-pressed="${S.net === k}"><b>${STATUS[k][0]}</b><span>${STATUS[k][1]}</span></button>`).join("")}</div>
      ${S.net === "player" ? `<div class="codebox"><label for="roomcode">Код комнаты</label><input id="roomcode" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(S.code)}" placeholder="5 знаков"><p class="err" id="err" role="alert"></p></div>` : ""}
      <button class="btn primary big" data-act="net-start"${window.NO_NET ? " disabled" : ""}>Создать героя</button>
      <p class="note">${window.NO_NET ? "На этой странице сети нет: играть вместе можно в приложении." : S.net === "host" ? "Код комнаты появится, когда герой выйдет на карту." : "Код показывает ведущий: он видит его в своей игре."}</p>${S.bye ? `<p class="err" role="alert">${esc(S.bye)}</p>` : ""}</main>`,
    join: () => `${bar("Вход в комнату")}<main class="col"><p class="codecap">Код комнаты</p><p class="code">${esc(S.code)}</p><p class="sub" id="joinsay" role="status">Подключаюсь…</p></main>`,
    settings: () => `${bar("Настройки")}<main class="col">${[["anim", "Анимации", "Ходьба, дыхание, огонь факелов"], ["grid", "Сетка на карте", "Чёткие границы клеток"]].map(([k, t, d]) => `<button class="card row" role="switch" aria-checked="${!!S.settings[k]}" data-set="${k}"><span><b>${t}</b><span>${d}</span></span><i class="sw"></i></button>`).join("")}</main>`,
    create: () => { const d = S.draft, r = Data.race(d.race), w = Data.weapon(d.weapon);
      return `${bar("Новый герой", `<button class="btn primary" data-act="start">${S.status === "player" ? "Войти" : "Начать"}</button>`)}<main class="forge">
      <section class="look">
        <div class="pic"><img src="${Data.portrait(d)}" alt="${esc(r.name)}, портрет"><button class="btn arr l" data-look="-1" aria-label="Предыдущий облик">‹</button><button class="btn arr r" data-look="1" aria-label="Следующий облик">›</button></div>
        <div class="stand"><canvas id="doll" width="88" height="88" aria-label="Моделька героя"></canvas><p><b>${esc(r.name)}</b></p><p><b>${esc(w.name)}</b>Урон ${Data.dmgText(d)}, ${w.type}</p></div>
      </section>
      <section class="who">
        <label for="name">Имя</label><div class="name"><input id="name" maxlength="${Data.NAME_MAX}" autocomplete="off" value="${esc(d.name)}" placeholder="Как зовут героя?"><button class="btn" data-act="rename" aria-label="Случайное имя">Случайное</button></div><p class="err" id="err" role="alert"></p>
        <div class="seg" role="group" aria-label="Пол">${Object.entries(GENDERS).map(([k, l]) => `<button class="btn${d.gender === k ? " primary" : ""}" data-gender="${k}" aria-pressed="${d.gender === k}">${l}</button>`).join("")}</div>
      </section>
      <section><h2>Раса</h2><div class="grid races">${RACES.map(q => `<button class="tile" data-race="${q.id}" aria-pressed="${d.race === q.id}"><img src="${Data.portrait({ race: q.id, gender: d.gender, look: 1 })}" alt="" loading="lazy"><b>${esc(q.name)}</b></button>`).join("")}</div></section>
      <section><h2>Оружие</h2>${weaponGrid(d.weapon)}</section></main>`; },
    game: () => { const h = S.hero; return `<main class="game"><div class="stage"><canvas id="map" aria-label="Место вокруг героя"></canvas><div class="fx" id="fx"><div class="tip" id="tip" hidden></div></div>
      <div class="hud"><div class="mini" id="mini" hidden><button data-act="map" aria-label="Открыть большую карту"><canvas></canvas></button><button class="minix" data-act="mini-off" aria-label="Убрать карту">×</button></div><button class="mug" data-win="status" aria-label="${esc(h.name)}: статус персонажа"><img src="${Data.portrait(h)}" alt=""><span><b>${esc(h.name)}</b><i id="purse"></i></span></button>${S.status === "solo" ? "" : `<button class="pbtn small" id="chip" data-win="room"></button>`}</div>
      <div class="round"><button data-win="bag" aria-label="Рюкзак">${icon("bag", "#a8703c", "#f4d48e")}</button><button data-act="map" aria-label="Карта">${icon("map", "#e2cf9c", "#b8412c")}</button><button data-win="beasts" aria-label="Бестиарий">${icon("book", "#8a3324", "#f0e4c4")}</button></div><div class="zone" id="zone" role="status"></div><div class="strip" id="strip"></div><div class="scene" id="scene" hidden><img data-id="smith" src="assets/town/smith.webp" alt="Кузница" hidden><img data-id="board" src="assets/town/board.webp" alt="Доска объявлений" hidden></div></div>
      <div class="deck" id="deck"></div><div class="win" id="win" hidden></div></main>`; },
  };
  const weaponGrid = cur => Object.entries(Figure.POSES).map(([k, p]) => `<h3>${p.name}</h3><div class="grid weapons">${WEAPONS.filter(w => Figure.poseOf(w.id) === k).map(w => `<button class="tile" data-weapon="${w.id}" aria-pressed="${cur === w.id}"><img src="assets/items/${w.id}.webp" alt="" loading="lazy"><b>${esc(w.name)}</b><small>${Data.dmgText({ ...S.draft, weapon: w.id })}</small></button>`).join("")}</div>`).join("");

  /* ===== нижняя часть игрового экрана: кнопки или открытое окно ===== */
  const box = (title, body) => `<section class="pbox"><header><h2>${title}</h2><button class="pbtn small" data-panel="">Закрыть</button></header><div class="scroll">${body}</div></section>`;
  const DECK = {
    "": () => {
      if (roaming()) return `<div class="roam"><p class="say" role="status">${roamSay()}</p>
        <div class="stick" id="stick" role="img" aria-label="Джойстик: тяни в сторону, куда идти">${[0, 90, 180, 270].map(r => `<i style="--r:${r}deg"></i>`).join("")}<b></b></div>
        <div class="side"><button class="pbtn" data-act="talk"${canTalk() ? "" : " disabled"}>${icon("talk", "#f0e6d0", "#8a5a2c")}<b>Взаимо&shy;действие</b></button><button class="pbtn" data-act="rest"${tired() ? "" : " disabled"}>${icon("rest", "#ffe58a", "#e2632a")}<b>Отдых</b></button><button class="pbtn" data-act="back">${icon("door", "#8b8177", "#c98a4a")}<b>В тестовую комнату</b></button></div></div>`;
      if (armed() && !war()) {
        const m = map && map.moving, a = map && map.attacking, t = a && map.target, w = map && !ready();
        const say = S.note ? esc(S.note) : map && map.walking ? "Герой в пути…" : map && map.waiting ? "Жду ответа ведущего…" : map && map.striking ? "Удар!" : t ? `${map.risk.length ? `На пути ещё манекен: попасть ${chance(map.risk)}%.` : "Манекен."} Нажми ещё раз, чтобы ${map.tossing ? "бросить" : "ударить"}.` : a ? "Выбери манекен." : m ? `Выбери клетку: до ${Town.STEPS} шагов. Карту можно двигать пальцем.` : S.last ? esc(S.last) + "." : SAY.yard;
        return `<div class="top"><p class="say" role="status">${say}</p></div><div class="acts four">
        <button class="pbtn${m ? " on" : ""}" data-act="move" aria-pressed="${!!m}"${w ? " disabled" : ""}>${icon("move")}<b>${m ? "Отмена" : "Движение"}</b></button>
        <button class="pbtn${a ? " war" : ""}" data-act="attack" aria-pressed="${!!a}"${w ? " disabled" : ""}>${icon("attack", "#dfe7ea", "#d6a64c")}<b>${a ? "Отмена" : "Атака"}</b></button>
        <button class="pbtn" data-panel="skills"${w ? " disabled" : ""}>${icon("skill", "#fff0b0", "#6fb7e8")}<b>Навыки</b></button>
        <button class="pbtn long" data-act="back"${w ? " disabled" : ""}>${icon("door", "#8b8177", "#c98a4a")}<b>В тестовую комнату</b></button></div>`;
      }
      const m = map && map.moving, a = map && map.attacking, w = map && !ready(), dash = m && map.dashing, t = a && map.target, h = World.me, down = h.down && !(map && map.held), mine = World.mine, wn = Data.weapon(S.hero.weapon), left = Math.max(0, Data.speed(S.hero) - h.moved), line = World.table(h), cur = line && World.unit(line.id), pick = ready() ? near() : [];
      const can = [left ? `шаги ${left}` : "", "основное", h.bonus ? "" : "доп"].filter(Boolean).join(", "), last = S.last ? esc(S.last) + ". " : "", bow = Data.isBow(S.hero.weapon) ? ` Стрел: ${h.arrows}.` : "";
      const say = S.note ? esc(S.note) : map && map.walking ? "Герой в пути…" : map && map.waiting ? "Жду ответа ведущего…" : map && map.striking || h.down && !down ? "Удар!" : down ? (h.at === "land" ? `Герой пал.${S.loss && S.loss.gold + S.loss.xp ? ` Потеряно: золото ${S.loss.gold}, опыт ${S.loss.xp}.` : ""}` : last + "Герой пал.") : a ? (t && map.risk.length ? `На пути ${map.risk.map(o => esc(called(o))).join(", ")}: попасть ${chance(map.risk)}%. Нажми ещё раз.` : t ? `${esc(t.hero ? t.hero.name : t.brawl ? `${Foes.of(t).name}, здоровье ${Data.num(t.hp)}` : `${t.name}, прочность ${Data.num(t.hp)}`)}. Нажми ещё раз, чтобы ${map.tossing ? "бросить" : "ударить"}.` : `${map.tossing ? "Бросок копья" : esc(wn.name)}: выбери цель.${bow}`) : dash ? `Рывок: выбери клетку. Мана: −${Data.DASH.mp}.` : m ? `Выбери клетку. Шагов: ${left}.`
        : !mine ? last + (cur ? `Ходит ${esc(cur.hero ? cur.hero.name : Foes.of(cur).name.toLowerCase())}${cur.off ? ", но связи с ним нет" : ""}.` : "Бой начинается.") : last + (last ? "Твой ход." : `Твой ход: ${can}.`), no = w || !mine;
      return `<div class="top"><p class="say" role="status">${say}</p>${ready() && atGate() ? gateBtn("gold small wide-only") : pick.length ? pickBtn(pick[0], "gold small wide-only") : ""}${down ? `<button class="pbtn small gold" data-act="rise"${w ? " disabled" : ""}><b>${h.at === "land" ? "Очнуться в городе" : "Встать"}</b></button>` : `<button class="pbtn small" data-act="end"${no ? " disabled" : ""}><b>Конец хода</b></button>`}</div><div class="acts">
      <button class="pbtn${m ? " on" : ""}" data-act="move" aria-pressed="${!!m}"${no || (!left && !m) ? " disabled" : ""}>${icon("move")}<b>${m ? "Отмена" : "Движение"}</b></button>
      <button class="pbtn${a ? " war" : ""}" data-act="attack" aria-pressed="${!!a}"${no ? " disabled" : ""}>${icon("attack", "#dfe7ea", "#d6a64c")}<b>${a ? "Отмена" : "Атака"}</b></button>
      <button class="pbtn" data-act="guard"${no ? " disabled" : ""}>${icon("guard", "#9fb4c0", "#5d7c8f")}<b>Защита</b></button>
      <button class="pbtn" data-panel="skills"${w ? " disabled" : ""}>${icon("skill", "#fff0b0", "#6fb7e8")}<b>Навыки</b></button>
      <button class="pbtn" data-panel="extra"${w ? " disabled" : ""}>${icon("extra", "#d9e6ea", "#d6a64c")}<b>Доп. действия</b></button>
      <button class="pbtn" data-panel="info"${w ? " disabled" : ""}>${icon("info", "#3f6f8f", "#f4ead0")}<b>Информация</b></button></div>`; },
    talk: () => { const t = TALK[S.talk]; return `<section class="pbox talkbox"><header><h2>${esc([...Town.sites, ...Town.spots].find(s => s.id === S.talk).name)}</h2></header><div class="scroll"><p role="status">${S.page ? t.help : t.text}</p></div>
      <div class="picks">${t.shop ? `<button class="pbtn" data-win="shop"><b>Магазин</b></button>` : ""}${t.help ? `<button class="pbtn${S.page ? " on" : ""}" data-act="help" aria-pressed="${!!S.page}"><b>Инструкция</b></button>` : ""}<button class="pbtn" data-panel=""><b>Закрыть</b></button></div></section>`; },
    skills: () => {
      const D = Data.DASH, h = World.me, mine = World.mine, far = Data.dash(S.hero) - h.moved, spear = S.hero.weapon === "spear", row = (act, ic, name, text, cost, why) => `<button class="pbtn skill" data-act="${act}"${why || !mine ? " disabled" : ""}>${ic}<span><b>${name}</b><small>${why || text}</small></span><em>${cost}</em></button>`;
      if (wide() && !war()) return box("Навыки", row("toss", icon("toss", "#a8703c", "#dfe7ea"), "Бросок копья", `До ${cells(Data.reach(S.hero, true)).replace("клетки", "клеток")}, копьё вернётся`, "", !armed() ? "Только в бою" : spear ? "" : "Сначала возьми копьё в руки").replace(/ disabled/, armed() && spear ? "" : " disabled"));
      return box("Навыки", `${mine ? "" : `<p class="have">Навыки доступны в свой ход.</p>`}${row("dash", icon("dash", "#c98a4a", "#8fd0ff"), "Рывок", `Бегом до ${cells(Math.max(0, far))}, доп. действие`.replace("клетки,", "клеток,"), `${D.mp} мана`, h.bonus ? "Доп. действие уже потрачено" : h.mp < D.mp ? "Не хватает маны" : far < 1 ? "Шаги кончились" : "")}
      ${h.bag.includes("spear") ? row("toss", icon("toss", "#a8703c", "#dfe7ea"), "Бросок копья", `До ${Data.reach(S.hero, true)} клеток, основное действие`, "", spear ? "" : "Сначала возьми копьё в руки") : ""}
      ${row("rest", icon("rest", "#ffe58a", "#e2632a"), "Отдых", war() ? `Здоровье +${Math.ceil(Data.side(S.hero).hp * Data.REST.hp)}, мана +${Data.REST.mp}, основное действие` : "Всё здоровье и мана, основное действие", "", "")}<p class="have">Мана: ${Data.num(h.mp)} из ${Data.num(Data.side(S.hero).mp)}</p>`); },
    extra: () => { const l = near(); return box("Доп. действия", `<p class="have">${!World.mine ? "Доступны в свой ход." : World.me.bonus ? "Доп. действие в этом ходу уже потрачено." : "Одно за ход."}</p>${l.map(i => pickBtn(i, "wide")).join("")}<button class="pbtn wide" data-win="bag"><b>Сменить оружие</b></button>`); },
    info: () => {
      const h = S.hero, w = Data.weapon(h.weapon), far = p => Math.max(Math.abs(p.x - S.pos.x), Math.abs(p.y - S.pos.y)), rows = l => l.map(p => [p, far(p)]).sort((a, b) => a[1] - b[1]), o = World.order(World.me.brawl), lying = World.lying(World.me.at).filter(i => far(i) < 20), foes = war() ? map.foes() : [];
      return box("Информация", `<h3>Раунд ${(World.table(World.me) || World.turn).round}</h3>${o.length > 1 ? `<p>Очередь: ${o.map(q => esc(called(q))).join(", ")}.</p>` : ""}${foes.length ? `<h3>Враги</h3><dl>${rows(foes).map(([f, d]) => `<dt>${Foes.of(f).name}</dt><dd>${cells(d)}, здоровье ${Data.num(f.hp)} из ${Foes.of(f).hp}</dd>`).join("")}</dl>` : ""}<h3>${esc(w.name)}</h3><p>Урон ${Data.dmgText(h)}, ${w.type}. Дальность: ${cells(Data.reach(h))}.${Data.isBow(w.id) ? ` Стрел: ${World.me.arrows}.` : ""}</p>
      ${lying.length ? `<h3>Лежит на земле</h3><dl>${rows(lying).map(([i, d]) => `<dt>${World.GOODS[i.kind](i.n)}</dt><dd>${d ? cells(d) : "под ногами"}</dd>`).join("")}</dl>` : ""}${wide() ? "" : `<h3>Предметы рядом</h3><dl>${rows(S.props).slice(0, 5).map(([p, d]) => `<dt>${p.name}</dt><dd>${cells(d)}, прочность ${Data.num(p.hp)} из ${Props.KIND[p.kind].hp}</dd>`).join("")}</dl>`}`); },
  };
  const tired = () => { const h = World.me, s = Data.side(h.hero); return h.hp < s.hp || h.mp < s.mp || h.stuck > 0; };
  function deck() { const el = $("deck"); if (!el) return; purse(); const free = roaming() && !S.panel;
    if (free && $("stick")) { const a = el.querySelector(".say"), t = roamSay(); if (a.innerHTML !== t) a.innerHTML = t; el.querySelector("[data-act=talk]").disabled = !canTalk(); el.querySelector("[data-act=rest]").disabled = !tired(); return; } if (!free) Stick.drop();
    const sc = el.querySelector(".scroll"), top = sc && el.dataset.p === S.panel ? sc.scrollTop : 0; el.innerHTML = DECK[S.panel](); el.dataset.p = S.panel; const n = el.querySelector(".scroll"); if (n) n.scrollTop = top; scene(); }

  function render(keep) {
    const main = app.querySelector("main"), top = keep && main ? main.scrollTop : 0; clearInterval(timer); if (map) { map.destroy(); map = null; }
    app.className = S.screen; app.innerHTML = VIEW[S.screen](); const m = app.querySelector("main"); if (top) m.scrollTop = top;
    if (S.screen === "menu") upd();
    if (S.screen === "create") doll();
    if (S.screen === "game") { map = GameMap.create($("map"), { settings: () => S.settings, send, onState: () => { deck(); tip(); strip(); }, onHit: hit, onDraw: plates, room: () => (S.mini ? MINI() + 14 : 0) }); entry.zone = ""; locale(); deck(); chip(); win(); strip(); }
  }
  /* ===== сеть ===== */
  // quiet — шаг свободной ходьбы: отказ (клетку заняли) ничего не пишет на экран
  const send = (c, quiet) => Party.send(c).catch(e => { if (!quiet) S.note = e.message || "Не получилось."; if (map) deck(); throw e; });
  function chip() { const el = $("chip"); if (el) { const s = Net.status, ok = s === "hosting" || s === "online"; el.innerHTML = `<i class="dot${ok ? " on" : ""}"></i><b>${ok ? esc(Net.code) : s === "starting" ? "Создаю…" : "Нет связи"}</b>`; el.setAttribute("aria-label", "Комната: " + el.textContent); } const j = $("joinsay"); if (j) j.textContent = Party.error || "Подключаюсь…"; if (S.win === "room") win(); }
  // Чужие ходы и бродящие монстры открытое окно не перерисовывают: иначе пропадало бы нажатие.
  const mine = e => e.id === World.id || (e.t && e.t.hero === World.id) || (e.win && e.win.to.includes(World.id)) || (e.set && World.id in e.set) || ["join", "leave", "off", "turn"].includes(e.k);
  const share = e => Math.ceil(e.win.gold / e.win.to.length), fin = g => setTimeout(() => { if (!map || S.gain !== g || war()) return; if (map.striking || map.walking && !roaming()) return fin(g); S.gain = null; if (World.me.down || !g) return; S.note = `Бой окончен.${g.xp ? ` Опыт +${g.xp}, золото +${g.gold}.` : ""}`; deck(); }, 120);
  const sides = () => { const n = {}; for (const f of Object.values(World.foes)) if (f.brawl === World.me.brawl) n[f.kind] = (n[f.kind] || 0) + 1; return Object.entries(n).map(([k, v]) => Foes.KIND[k].name.toLowerCase() + (v > 1 ? " ×" + v : "")).join(", "); };
  Party.on = {
    net: chip, live: () => S.screen === "game" && !!map,
    event: e => { if (e.k !== "roam") Save.touch(); if (S.screen !== "game" || !map) return; const own = e.id === World.id, me = World.me; if (e.k === "turn" && own) { S.note = ""; S.panel = ""; }
      // Начало и конец боя; gain — что герой заработал за бой. Итог появляется, когда последний удар доиграл.
      if (e.win && e.win.to.includes(World.id)) { const g = S.gain || (S.gain = { xp: 0, gold: 0 }); g.xp += e.win.xp; g.gold += share(e); }
      if (e.k === "brawl" && World.id in e.set) { S.panel = ""; if (!e.set[World.id]) fin(S.gain); else if (!S.gain) { S.note = S.last = ""; S.gain = { xp: 0, gold: 0 }; banner(`Бой: ${sides()}`, 1900, "war"); } }
      map.play(e); if (own && e.k === "turn" && e.hurt) float(me, `Яд −${e.hurt}`, "ill"); if (e.k === "foes" && e.fled && e.bid === me.brawl) { S.last = `${Foes.KIND[e.fled].name}: побег`; float(e, "Убегает", "miss"); } if (own && e.k === "rest" && e.heal) float(me, "+" + Data.num(e.heal), "heal"); if (own && e.k === "pick") { S.note = `Подобрано: ${e.name}.`; deck(); }
      if (own && (e.k === "go" || (e.k === "rise" && wide()))) { S.panel = S.note = S.last = ""; S.loss = null; for (const n of app.querySelectorAll(".num")) n.remove(); if (e.k === "rise") S.note = "Герой очнулся в городе."; locale(); deck(); strip(); if (S.settings.anim) { const s = app.querySelector(".stage"); s.classList.remove("enter"); void s.offsetWidth; s.classList.add("enter"); } } if (S.win && mine(e)) win(); },
    in: () => { if (S.screen === "join") return go("game"); if (S.screen === "game" && map) { map.reset(); map.relayout(); locale(); if (S.win) win(); } },
    out: why => { if (S.screen !== "game" && S.screen !== "join") return; go("net"); S.bye = why; render(); S.bye = ""; },
  };
  function leave() { Save.now(); Party.stop(); S.status = "solo"; }

  /* ===== обновление: работает только в приложении для Android (мост window.LabApp) ===== */
  const U = { st: "", text: "" };
  function upd() {
    const b = $("upd"), say = $("updsay"); if (!b) return; const [date, notes] = U.text.split("|");
    b.textContent = U.st === "available" ? "Установить обновление" : "Проверить обновление"; b.disabled = U.st === "checking" || U.st === "progress"; b.classList.toggle("primary", U.st === "available");
    say.textContent = { checking: "Проверяю…", latest: "Стоит последняя версия.", available: `Есть новая версия от ${date}. ${notes || ""}`, progress: `Скачиваю: ${U.text}%`, error: "Не получилось обновить. Проверь интернет и попробуй ещё раз." }[U.st] || "";
  }
  window.appUpdate = (st, text) => { U.st = st; U.text = text; upd(); };
  // Живая моделька в создании героя: идёт на месте и поворачивается.
  function doll() {
    const cv = $("doll"), x = cv.getContext("2d"), t0 = performance.now(), paint = () => { const t = (performance.now() - t0) / 1000, a = S.settings.anim, s = Figure.sprite(S.draft, a ? [4, 3, 2, 1, 0, 7, 6, 5][Math.floor(t / 1.6) % 8] : 4, a ? { walk: (t * 1.6) % 1 } : { idle: 0 }, 34); x.clearRect(0, 0, 88, 88); x.drawImage(s, 44 - s.width / 2, 44 - s.height / 2); };
    paint(); if (S.settings.anim) timer = setInterval(paint, 80);
  }
  const go = s => { S.sure = S.broken = false; if (S.screen === "join" && s !== "game") leave(); if (S.screen === "create" && s === "menu") S.status = "solo"; S.screen = s; S.panel = ""; S.win = ""; S.last = ""; S.note = ""; render(); };

  const ACT = {
    update: () => { const go = U.st === "available"; window.appUpdate(go ? "progress" : "checking", "0"); if (go) APP.install(); else APP.check(); },
    new: () => { S.status = "solo"; go("create"); },
    "net-start": () => { if (S.net === "player" && !/^[A-Z2-9]{5}$/.test(S.code)) { $("err").textContent = "Введи код из 5 букв и цифр."; $("roomcode").focus(); return; } S.status = S.net; go("create"); },
    rename: () => { const l = Data.NAMES[S.draft.gender].filter(n => n !== S.draft.name); S.draft.name = l[Math.floor(Math.random() * l.length)]; $("name").value = S.draft.name; $("err").textContent = ""; save(); },
    start: () => { const n = S.draft.name.trim(), was = S.status !== "player" && Save.read(); if (!n) { $("err").textContent = "Введи имя или нажми «Случайное»."; $("name").focus(); return; }
      if (was && !S.sure) { S.sure = true; $("err").textContent = `Сохранение одно: ${heroOf(was).name} пропадёт. Нажми «Начать» ещё раз, если согласен.`; $("err").scrollIntoView({ block: "center" }); return; } S.room = ""; const hero = { ...S.draft, name: n };
      if (S.status === "player") { go("join"); Party.join(S.code, hero); return; } World.begin("host", hero); go("game"); Save.now(); if (S.status === "host") { ACT.room(); openWin("room"); } },
    // Продолжить: мир как был; комната ведущего открывается под тем же кодом, и друзья возвращаются к своим героям.
    resume: () => { const s = Save.read(); try { World.unpack(s.id, s.world); } catch (e) { S.broken = true; return render(); } S.status = s.status === "host" && !window.NO_NET ? "host" : "solo"; go("game"); S.room = s.room; if (S.status === "host") ACT.room(); },
    room: () => { Party.host(S.room); },
    close: () => { leave(); S.win = ""; render(); },
    copy: async () => { let ok = true; try { await navigator.clipboard.writeText(Net.code); } catch (e) { const r = document.createRange(), s = getSelection(); r.selectNodeContents($("code")); s.removeAllRanges(); s.addRange(r); ok = document.execCommand("copy"); s.removeAllRanges(); } S.copied = ok; win(); setTimeout(() => { S.copied = false; if (S.win === "room") win(); }, 1500); },
    dash: () => { S.panel = ""; map.startMove(true); deck(); },
    rest: () => order({ k: "rest" }),
    attack: () => { if (map.attacking) return map.cancel(); if (Data.isBow(S.hero.weapon) && !World.me.arrows && World.table(World.me)) { S.note = "Стрелы кончились. Подбери их или смени оружие."; return deck(); } map.startAttack(Data.reach(S.hero)); },
    toss: () => { S.panel = ""; map.startAttack(Data.reach(S.hero, true), true); deck(); },
    guard: () => order({ k: "guard" }), end: () => order({ k: "end" }), rise: () => order({ k: "rise" }),
    move: () => (map.moving ? map.cancel() : map.startMove()),
    // Первое нажатие показывает круглую карту, второе (на кнопку или на саму карту) — большую.
    map: () => { if (S.mini) return openWin("map"); S.mini = true; locale(); map.relayout(); },
    "mini-off": () => { S.mini = false; locale(); map.relayout(); },
    talk: () => { S.talk = Town.near(World.me).id; S.page = ""; S.panel = "talk"; if (map.moving || map.attacking) map.cancel(); deck(); },
    help: () => { S.page = S.page ? "" : "help"; deck(); },
    enter: () => order({ k: "go", to: "land" }), back: () => order({ k: "go", to: "hall" }),
    quit: () => { leave(); go("menu"); },
  };
  app.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset, f = S.draft;
    S.note = ""; if (d.act || d.panel || d.win) S.last = ""; if (d.act) return ACT[d.act](); if (d.zoom) return +d.zoom ? atlas.zoom(+d.zoom) : atlas.home(); if (d.go) return go(d.go);
    if (d.win != null) return openWin(d.win); if (d.beast != null) { S.beast = d.beast; win(); app.querySelector("#win .scroll").scrollTop = 0; return; } if (d.pick) { S.pick = d.pick; win(); const n = app.querySelector(`[data-pick="${d.pick}"]`); if (n) n.focus({ preventScroll: true }); return; }
    if (d.panel != null) { if ((map.walking && !roaming()) || map.striking) return; S.panel = d.panel; if (map.moving || map.attacking) map.cancel(); else deck(); return; }
    if (d.swap) { send({ k: "gear", weapon: d.swap }).then(deck, () => {}); return; } if (d.item) return order({ k: "pick", item: d.item }); if (d.skip) return Party.skip(d.skip); if (d.kick) { if (S.kick === d.kick) { S.kick = ""; Party.kick(d.kick); } else S.kick = d.kick; return win(); }
    if (d.net) S.net = d.net; else if (d.set) S.settings[d.set] = !S.settings[d.set]; else if (d.race) { f.race = d.race; f.look = 1; } else if (d.gender) { f.gender = d.gender; f.look = 1; } else if (d.weapon) f.weapon = d.weapon;
    else if (d.look) { const l = Data.looks(f.race, f.gender); f.look = l[(l.indexOf(f.look) + +d.look + l.length) % l.length]; } else return;
    save(); const sel = Object.keys(d).map(k => `[data-${k}="${d[k]}"]`).join(""); render(true); const again = app.querySelector("button" + sel); if (again) again.focus({ preventScroll: true });
  });
  app.addEventListener("input", e => { if (e.target.id === "roomcode") { S.code = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); $("err").textContent = ""; save(); } if (e.target.id === "name") { S.draft.name = e.target.value; $("err").textContent = ""; save(); } });
  // Шаг назад: закрыть открытое. false — закрывать нечего (в приложении — выйти).
  function back() {
    if (S.screen === "menu") return false; if (S.screen !== "game") { go("menu"); return true; }
    if (S.win === "beasts" && S.beast) { S.beast = ""; win(); } else if (S.win) openWin(""); else if (map.moving || map.attacking) map.cancel(); else if (S.panel) { S.panel = ""; deck(); } else openWin("status"); return true;
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape") back(); });
  window.addEventListener("resize", () => setTimeout(() => { tip(); locale(); }, 60));
  Save.auto(() => (S.screen === "game" && S.status !== "player" && World.me ? { status: S.status, room: (S.status === "host" && Net.code) || S.room, id: World.id, world: World.pack() } : null));
  Stick.init({ can: () => S.screen === "game" && !S.win && !S.panel && !!map && roaming(), steer: s => { if (s) S.note = ""; if (map) map.steer(s); }, step: a => { S.note = ""; map.step(a); } });
  window.Game = { S, back, get map() { return map; }, get atlas() { return atlas; } };
  render(); if (APP) APP.ready();
})();
