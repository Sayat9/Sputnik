/* Экраны и состояние. Один клиент: кто он в партии, решает status — solo (один), host (ведущий) или player (игрок). */
(function () {
  const $ = id => document.getElementById(id), app = $("app"), { WEAPONS, RACES, GENDERS } = Data;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const STATUS = { solo: ["Одиночная", "Играешь сам, без сети."], host: ["Ведущий", "Ведёт партию и управляет миром."], player: ["Игрок", "Управляет своим героем."] };
  const KEY = "sputnik-new.v1", load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ settings: S.settings, net: S.net, draft: S.draft })); } catch (e) { /* хранилище недоступно — играем без него */ } };
  const old = load(), calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const S = {
    screen: "menu", status: "solo", net: STATUS[old.net] && old.net !== "solo" ? old.net : "host",
    settings: { anim: !calm, grid: false, ...old.settings },
    draft: { race: "human", gender: "m", look: 1, name: "", weapon: "sword", ...old.draft },
    hero: null, pos: { x: 4, y: 5 }, panel: "",
  };
  if (!Data.race(S.draft.race)) S.draft.race = "human"; if (!Data.weapon(S.draft.weapon)) S.draft.weapon = "sword"; if (!GENDERS[S.draft.gender]) S.draft.gender = "m"; if (!Data.looks(S.draft.race, S.draft.gender).includes(S.draft.look)) S.draft.look = 1;
  let map = null, timer = 0;

  /* ===== пиксельные значки 12×12 ===== */
  const ICON = {
    move: ["....####....", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo#....", "....#oo##...", "....#oooo##.", "....#oooooo#", "....#oooooo#", "....########", "....#++#+++#", "....########"],
    skill: [".....##.....", ".....##.....", "....#++#....", "....#++#....", "####++++####", "#++++oo++++#", ".##++oo++##.", "...#++++#...", "..#++##++#..", "..#+#..#+#..", ".#+#....#+#.", ".##......##."],
    extra: ["############", "#oooooooooo#", ".#++++++++#.", "..#++++++#..", "...#++++#...", "....#++#....", "....#o+#....", "...#oo+o#...", "..#ooo+oo#..", ".#ooo+++oo#.", "#oo+++++++o#", "############"],
    info: ["..########..", ".#oooooooo#.", "#ooo++++ooo#", "#ooo++++ooo#", "#oooooooooo#", "#oo+++++ooo#", "#ooo++++ooo#", "#ooo++++ooo#", "#ooo++++ooo#", "#oo++++++oo#", ".#oooooooo#.", "..########.."],
  };
  const icon = (n, a = "#c98a4a", b = "#ffe08a") => `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">${ICON[n].map((r, y) => [...r].map((c, x) => (c === "." ? "" : `<rect x="${x}" y="${y}" width="1" height="1" fill="${c === "#" ? "#1d140a" : c === "o" ? a : b}"/>`)).join("")).join("")}</svg>`;

  /* ===== экраны ===== */
  const bar = (title, right = "") => `<header class="bar"><button class="btn" data-go="menu">Назад</button><h1>${title}</h1><div>${right}</div></header>`;
  const VIEW = {
    menu: () => `<main class="home">
      <img class="logo" src="assets/logo.png" alt="" width="132" height="132">
      <p class="eyebrow">Выживание за варвара</p><h1>Лабиринт Рафдонии</h1><div class="rule"><span></span></div>
      <p class="sub">Раз в месяц открываются врата лабиринта. Спустись за камнями и вернись живым.</p>
      <button class="btn primary big" data-act="new">Новая игра</button>
      <button class="btn big" data-go="net">Сетевая игра</button>
      <button class="btn big" data-go="settings">Настройки</button></main>`,
    net: () => `${bar("Сетевая игра")}<main class="col">
      <p class="sub">Приложение одно для всех. Выбери, кто ты в этой партии.</p>
      <div class="cards" role="group" aria-label="Статус">${["host", "player"].map(k => `<button class="card" data-net="${k}" aria-pressed="${S.net === k}"><b>${STATUS[k][0]}</b><span>${STATUS[k][1]}</span></button>`).join("")}</div>
      <button class="btn primary big" data-act="net-start">Создать героя</button>
      <p class="note">Связь между телефонами ещё не подключена. Пока можно пройти тестовую карту с выбранным статусом.</p></main>`,
    settings: () => `${bar("Настройки")}<main class="col">${[["anim", "Анимации", "Ходьба, дыхание, огонь факелов"], ["grid", "Сетка на карте", "Чёткие границы клеток"]].map(([k, t, d]) => `<button class="card row" role="switch" aria-checked="${!!S.settings[k]}" data-set="${k}"><span><b>${t}</b><span>${d}</span></span><i class="sw"></i></button>`).join("")}</main>`,
    create: () => { const d = S.draft, r = Data.race(d.race), w = Data.weapon(d.weapon);
      return `${bar("Новый герой", `<button class="btn primary" data-act="start">Начать</button>`)}<main class="forge">
      <section class="look">
        <div class="pic"><img src="${Data.portrait(d)}" alt="${esc(r.name)}, портрет"><button class="btn arr l" data-look="-1" aria-label="Предыдущий облик">‹</button><button class="btn arr r" data-look="1" aria-label="Следующий облик">›</button></div>
        <div class="stand"><canvas id="doll" width="88" height="88" aria-label="Моделька героя"></canvas><p><b>${esc(r.name)}</b>${Data.raceMods(r)}</p><p><b>${esc(w.name)}</b>${w.dmg}, ${w.type}</p></div>
      </section>
      <section class="who">
        <label for="name">Имя</label><div class="name"><input id="name" maxlength="${Data.NAME_MAX}" autocomplete="off" value="${esc(d.name)}" placeholder="Как зовут героя?"><button class="btn" data-act="rename" aria-label="Случайное имя">Случайное</button></div><p class="err" id="err" role="alert"></p>
        <div class="seg" role="group" aria-label="Пол">${Object.entries(GENDERS).map(([k, l]) => `<button class="btn${d.gender === k ? " primary" : ""}" data-gender="${k}" aria-pressed="${d.gender === k}">${l}</button>`).join("")}</div>
      </section>
      <section><h2>Раса</h2><div class="grid races">${RACES.map(q => `<button class="tile" data-race="${q.id}" aria-pressed="${d.race === q.id}"><img src="${Data.portrait({ race: q.id, gender: d.gender, look: 1 })}" alt="" loading="lazy"><b>${esc(q.name)}</b></button>`).join("")}</div></section>
      <section><h2>Оружие</h2>${weaponGrid(d.weapon)}</section></main>`; },
    game: () => { const h = S.hero; return `<main class="game"><div class="stage"><canvas id="map" aria-label="Карта 10 на 10"></canvas>
      <div class="hud"><img src="${Data.portrait(h)}" alt=""><div><b>${esc(h.name)}</b><span>${esc(Data.race(h.race).name)}</span></div><button class="pbtn small" data-panel="menu">${STATUS[S.status][0]}</button></div></div>
      <div class="deck" id="deck"></div></main>`; },
  };
  const weaponGrid = cur => Object.entries(Figure.POSES).map(([k, p]) => `<h3>${p.name}</h3><div class="grid weapons">${WEAPONS.filter(w => Figure.poseOf(w.id) === k).map(w => `<button class="tile" data-weapon="${w.id}" aria-pressed="${cur === w.id}"><img src="assets/items/${w.id}.webp" alt="" loading="lazy"><b>${esc(w.name)}</b><small>${w.dmg}</small></button>`).join("")}</div>`).join("");

  /* ===== нижняя часть игрового экрана: кнопки или открытое окно ===== */
  const box = (title, body) => `<section class="pbox"><header><h2>${title}</h2><button class="pbtn small" data-panel="">Закрыть</button></header><div class="scroll">${body}</div></section>`;
  const DECK = {
    "": () => { const m = map && map.moving, w = map && map.walking;
      return `<p class="say" role="status">${w ? "Герой идёт…" : m ? `Выбери подсвеченную клетку. Дальность: ${Data.MOVE}.` : `${esc(S.hero.name)} ждёт приказа.`}</p><div class="acts">
      <button class="pbtn${m ? " on" : ""}" data-act="move" aria-pressed="${!!m}"${w ? " disabled" : ""}>${icon("move")}<b>${m ? "Отмена" : "Движение"}</b></button>
      <button class="pbtn" data-panel="skills"${w ? " disabled" : ""}>${icon("skill", "#fff0b0", "#6fb7e8")}<b>Навыки</b></button>
      <button class="pbtn" data-panel="extra"${w ? " disabled" : ""}>${icon("extra", "#d9e6ea", "#d6a64c")}<b>Доп. действия</b></button>
      <button class="pbtn" data-panel="info"${w ? " disabled" : ""}>${icon("info", "#3f6f8f", "#f4ead0")}<b>Информация</b></button></div>`; },
    skills: () => box("Навыки", `<p>Навыков пока нет: они появятся в следующей части.</p>`),
    extra: () => box("Доп. действия", `<h3>Сменить оружие</h3><div class="arms">${WEAPONS.map(w => `<button class="pbtn arm${S.hero.weapon === w.id ? " on" : ""}" data-swap="${w.id}" aria-pressed="${S.hero.weapon === w.id}"><img src="assets/items/${w.id}.webp" alt=""><b>${esc(w.name)}</b></button>`).join("")}</div>`),
    info: () => { const h = S.hero, r = Data.race(h.race), w = Data.weapon(h.weapon), li = a => a.map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join("");
      return box("Информация", `<dl><dt>Герой</dt><dd>${esc(h.name)}, ${r.name.toLowerCase()}, пол ${GENDERS[h.gender].toLowerCase()}</dd><dt>Раса</dt><dd>${Data.raceMods(r)}</dd><dt>Движение</dt><dd>${Data.MOVE} клетки</dd><dt>Клетка</dt><dd>${S.pos.x + 1} : ${S.pos.y + 1}</dd><dt>Оружие</dt><dd>${esc(w.name)}, ${w.dmg}, ${w.type}</dd><dt>Поза</dt><dd>${Figure.POSES[Figure.poseOf(w.id)].name}</dd></dl><h3>Свойства оружия</h3><p>${w.props.map(esc).join(". ")}.</p><h3>Черты расы</h3><ul>${li(r.plus)}${li(r.minus)}</ul>`); },
    menu: () => box("Статус в партии", `<div class="arms three">${Object.entries(STATUS).map(([k, v]) => `<button class="pbtn${S.status === k ? " on" : ""}" data-status="${k}" aria-pressed="${S.status === k}"><b>${v[0]}</b></button>`).join("")}</div><p>${STATUS[S.status][1]}</p><button class="pbtn wide" data-act="quit"><b>Выйти в главное меню</b></button>`),
  };
  function deck() { const el = $("deck"); if (!el) return; const sc = el.querySelector(".scroll"), top = sc && el.dataset.p === S.panel ? sc.scrollTop : 0; el.innerHTML = DECK[S.panel](); el.dataset.p = S.panel; const n = el.querySelector(".scroll"); if (n) n.scrollTop = top; }

  function render(keep) {
    const main = app.querySelector("main"), top = keep && main ? main.scrollTop : 0; clearInterval(timer); if (map) { map.destroy(); map = null; }
    app.className = S.screen; app.innerHTML = VIEW[S.screen](); const m = app.querySelector("main"); if (top) m.scrollTop = top;
    if (S.screen === "create") doll();
    if (S.screen === "game") { map = GameMap.create($("map"), { hero: () => S.hero, pos: S.pos, settings: () => S.settings, onArrive: p => { S.pos = p; }, onState: deck }); deck(); }
  }
  // Живая моделька в создании героя: идёт на месте и поворачивается.
  function doll() {
    const cv = $("doll"), x = cv.getContext("2d"), t0 = performance.now(), paint = () => { const t = (performance.now() - t0) / 1000, a = S.settings.anim, s = Figure.sprite(S.draft, a ? [4, 3, 2, 1, 0, 7, 6, 5][Math.floor(t / 1.6) % 8] : 4, a ? { walk: (t * 1.6) % 1 } : { idle: 0 }, 34); x.clearRect(0, 0, 88, 88); x.drawImage(s, 44 - s.width / 2, 44 - s.height / 2); };
    paint(); if (S.settings.anim) timer = setInterval(paint, 80);
  }
  const go = s => { S.screen = s; S.panel = ""; render(); };

  const ACT = {
    new: () => { S.status = "solo"; go("create"); },
    "net-start": () => { S.status = S.net; go("create"); },
    rename: () => { const l = Data.NAMES[S.draft.gender].filter(n => n !== S.draft.name); S.draft.name = l[Math.floor(Math.random() * l.length)]; $("name").value = S.draft.name; $("err").textContent = ""; save(); },
    start: () => { const n = S.draft.name.trim(); if (!n) { $("err").textContent = "Введи имя или нажми «Случайное»."; $("name").focus(); return; } S.hero = { ...S.draft, name: n }; S.pos = { x: 4, y: 5 }; go("game"); },
    move: () => (map.moving ? map.cancel() : map.startMove(Data.MOVE)),
    quit: () => { S.hero = null; go("menu"); },
  };
  app.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset, f = S.draft;
    if (d.act) return ACT[d.act](); if (d.go) return go(d.go);
    if (d.panel != null) { if (map.walking) return; S.panel = d.panel; if (map.moving) map.cancel(); else deck(); return; }
    if (d.swap) { S.hero.weapon = d.swap; map.redraw(); return deck(); } if (d.status) { S.status = d.status; app.querySelector(".hud .pbtn").textContent = STATUS[d.status][0]; return deck(); }
    if (d.net) S.net = d.net; else if (d.set) S.settings[d.set] = !S.settings[d.set]; else if (d.race) { f.race = d.race; f.look = 1; } else if (d.gender) { f.gender = d.gender; f.look = 1; } else if (d.weapon) f.weapon = d.weapon;
    else if (d.look) { const l = Data.looks(f.race, f.gender); f.look = l[(l.indexOf(f.look) + +d.look + l.length) % l.length]; } else return;
    save(); const sel = Object.keys(d).map(k => `[data-${k}="${d[k]}"]`).join(""); render(true); const again = app.querySelector("button" + sel); if (again) again.focus({ preventScroll: true });
  });
  app.addEventListener("input", e => { if (e.target.id === "name") { S.draft.name = e.target.value; $("err").textContent = ""; save(); } });
  document.addEventListener("keydown", e => { if (e.key !== "Escape") return; if (S.screen === "game") { if (map.moving) map.cancel(); else if (S.panel) { S.panel = ""; deck(); } } else if (S.screen !== "menu") go("menu"); });
  window.Game = { S, get map() { return map; } };
  render();
})();
