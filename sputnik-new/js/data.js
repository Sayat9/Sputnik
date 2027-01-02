/* Данные игры. Расы, оружие и портреты — из Sputnik; система характеристик своя (не D&D). */
(function () {
  const WEAPONS = [
    {"id":"spear","name":"Копьё","type":"колющий"},
    {"id":"pike","name":"Пика","type":"колющий"},
    {"id":"mace","name":"Булава","type":"дробящий"},
    {"id":"warhammer","name":"Боевой молот","type":"дробящий"},
    {"id":"sword","name":"Меч","type":"рубящий"},
    {"id":"dagger","name":"Кинжал","type":"колющий"},
    {"id":"rapier","name":"Рапира","type":"колющий"},
    {"id":"greatsword","name":"Двуручный меч","type":"рубящий"},
    {"id":"shortbow","name":"Короткий лук","type":"колющий"},
    {"id":"longbow","name":"Длинный лук","type":"колющий"},
    {"id":"gloves","name":"Перчатки","type":"дробящий"},
    {"id":"wand","name":"Палочка","type":"магический"},
    {"id":"staff","name":"Посох","type":"магический"},
    {"id":"morningstar","name":"Моргенштерн","type":"дробящий"},
    {"id":"flail","name":"Цеп","type":"дробящий"},
    {"id":"axe","name":"Топор","type":"рубящий"},
    {"id":"greataxe","name":"Секира","type":"рубящий"},
    {"id":"tower-shield","name":"Ростовой щит","type":"дробящий"},
  ];
  const RACES = [
    {"id":"human","name":"Человек"},
    {"id":"barbarian","name":"Варвар"},
    {"id":"dwarf","name":"Дварф"},
    {"id":"beastkin","name":"Зверолюд"},
    {"id":"fairy","name":"Фея"},
    {"id":"dragon","name":"Дракон"},
    {"id":"darkfairy","name":"Тёмная фея"},
    {"id":"gnome","name":"Гном"},
  ];
  // ЧЕРНОВИК: урон [от, до] с шагом 2 (выпадает одно из чисел) и дальность удара в клетках. Числа временные, для проверки боя.
  const HIT = {
    dagger: [2, 6, 1], gloves: [2, 6, 1], wand: [2, 8, 5], flail: [2, 10, 1], shortbow: [2, 8, 5], mace: [4, 8, 1], axe: [4, 8, 1], "tower-shield": [2, 6, 1], sword: [4, 10, 1], rapier: [4, 10, 1],
    warhammer: [4, 10, 1], morningstar: [4, 10, 1], spear: [4, 10, 2], staff: [4, 12, 6], longbow: [4, 10, 8], pike: [6, 12, 2], greatsword: [6, 14, 1], greataxe: [6, 16, 1],
  };
  const rolls = id => { const [a, b] = HIT[id], l = []; for (let v = a; v <= b; v += 2) l.push(v); return l; };
  const GENDERS = { m: "Мужской", f: "Женский" };
  // Основные характеристики: у всех по 6 (NORM — норма, при ней прибавок нет), расы пока без бонусов.
  const CORE = { str: "Сила", dex: "Ловкость", con: "Выносливость", int: "Интеллект", wis: "Мудрость" }, NORM = 6;
  // Множитель прироста: [с какого уровня, множитель]. Новая ступень = новая строка, например [5, .75].
  const GROW = [[1, .5]], level = h => (h && h.lvl) || 1, grow = h => GROW.filter(g => level(h) >= g[0]).pop()[1];
  // Показатели: [название, основа, единица, прирост за единицу характеристики сверх нормы (до множителя)].
  const SIDE = {
    hp: ["Здоровье", 10, "", { con: 2 }], mp: ["Мана", 5, "", { wis: 1 }], armor: ["Броня", 0, "", { con: 1 / 2 }], dodge: ["Уклонение", 0, "%", { dex: 2 }], atk: ["Урон оружия", 0, "", { str: 1 }], magic: ["Магический урон", 0, "", { int: 1 }],
    crit: ["Шанс крита", 0, "%", { dex: 1 / 2, luck: 1 }], critd: ["Урон крита", 100, "%", { luck: 5 / 2 }], regen: ["Регенерация за ход", 0, "", { con: 1 / 3 }], mregen: ["Восстановление маны за ход", 0, "", { wis: 1 / 2 }], luck: ["Удача", 0, "", {}],
  };
  const DODGE_MAX = 40, GUARD = .5, BREAK = .4, ARROWS = 10, DASH = { k: 1.5, mp: 1 }, REST = { hp: .2, mp: 1 }, LOSS = { gold: .25, xp: .1 };                 // предел уклонения; прибавка брони в защите (доля); шанс стрелы сломаться; стрел в начале; рывок; отдых в бою с монстрами (доля здоровья, мана); что теряет павший (доли)
  const r1 = v => Math.round(v * 10) / 10, num = v => String(r1(v)).replace(".", ","), core = h => ({ ...Object.fromEntries(Object.keys(CORE).map(k => [k, NORM])), ...(h && h.core) });
  const side = h => { const c = core(h), g = grow(h), l = (h && h.luck) || 0, o = {}; for (const [k, [, base, , up]] of Object.entries(SIDE)) o[k] = r1(base + Object.entries(up).reduce((n, [s, v]) => n + (s === "luck" ? l : c[s] - NORM) * v * g, 0)); o.luck = l; o.hp = Math.max(1, o.hp); o.dodge = Math.max(0, Math.min(DODGE_MAX, o.dodge)); for (const k of ["mp", "armor", "crit", "critd", "regen", "mregen"]) o[k] = Math.max(0, o[k]); return o; };
  const speed = h => 1 + Math.floor(core(h).dex / 5), dash = h => Math.floor(speed(h) * DASH.k), BOWS = ["shortbow", "longbow"];
  // Дальность: лук — 1 клетка за 2 силы, но не дальше предела самого лука; бросок копья — 1 клетка за 3 силы.
  const reach = (h, toss) => { const s = core(h).str, w = HIT[h.weapon][2]; return toss ? Math.max(1, Math.floor(s / 3)) : BOWS.includes(h.weapon) ? Math.max(1, Math.min(w, Math.floor(s / 2))) : w; };
  const shot = (h, toss) => !!toss || BOWS.includes(h.weapon) || byId(WEAPONS, h.weapon).type === "магический";                 // летит по воздуху: стрела, копьё, магия
  const plus = h => { const s = side(h); return byId(WEAPONS, h.weapon).type === "магический" ? s.magic : s.atk; }, dmg = h => rolls(h.weapon).map(v => Math.max(1, r1(v + plus(h)))), dmgText = h => { const l = dmg(h); return `${num(l[0])}–${num(l[l.length - 1])}`; };
  const NAMES = {
    m: ["Бьорн", "Освальд", "Торвальд", "Ингвар", "Рагнар", "Хельги", "Эйнар", "Ульф"],
    f: ["Астрид", "Сигрун", "Ингрид", "Хельга", "Фрейдис", "Руна", "Эйра", "Тордис"],
  };
  const byId = (list, id) => list.find(x => x.id === id);
  // Облики 1–3. У мужчины-дракона второго портрета в Sputnik нет.
  const looks = (race, g) => (race === "dragon" && g === "m" ? [1, 3] : [1, 2, 3]);
  const portrait = h => `assets/races/${h.race}${h.gender === "f" ? "-f" + (h.look > 1 ? h.look : "") : h.look > 1 ? "-" + h.look : ""}.webp`;
  window.Data = { WEAPONS, RACES, GENDERS, NAMES, NAME_MAX: 12, CORE, SIDE, NORM, DASH, GUARD, BREAK, ARROWS, REST, LOSS, core, side, level, grow, speed, dash, reach, shot, GRAZE: .5, dmg, dmgText, num, r1, isBow: id => BOWS.includes(id), race: id => byId(RACES, id), weapon: id => byId(WEAPONS, id), looks, portrait };
})();
