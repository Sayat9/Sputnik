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
  // Основные характеристики: у всех по 6, расы пока без бонусов. Влияния на бой ещё нет: оно не решено.
  const CORE = { str: "Сила", dex: "Ловкость", con: "Выносливость", int: "Интеллект", wis: "Мудрость" }, BASE = 6;
  // Остальные показатели: [название, значение по умолчанию, единица].
  const SIDE = { hp: ["Здоровье", 10], mp: ["Мана", 5], armor: ["Броня", 0], dodge: ["Уклонение", 0, "%"], magic: ["Магический урон", 0], crit: ["Шанс крита", 0, "%"], critd: ["Урон крита", 0, "%"], regen: ["Регенерация", 0], mregen: ["Восстановление маны", 0], luck: ["Удача", 0] };
  const core = () => Object.fromEntries(Object.keys(CORE).map(k => [k, BASE])), side = () => Object.fromEntries(Object.entries(SIDE).map(([k, v]) => [k, v[1]]));   // сюда придут раса, экипировка и влияние характеристик
  const MOVE = 2, DASH = { cells: MOVE * 1.5, mp: 1 };
  const NAMES = {
    m: ["Бьорн", "Освальд", "Торвальд", "Ингвар", "Рагнар", "Хельги", "Эйнар", "Ульф"],
    f: ["Астрид", "Сигрун", "Ингрид", "Хельга", "Фрейдис", "Руна", "Эйра", "Тордис"],
  };
  const byId = (list, id) => list.find(x => x.id === id);
  // Облики 1–3. У мужчины-дракона второго портрета в Sputnik нет.
  const looks = (race, g) => (race === "dragon" && g === "m" ? [1, 3] : [1, 2, 3]);
  const portrait = h => `assets/races/${h.race}${h.gender === "f" ? "-f" + (h.look > 1 ? h.look : "") : h.look > 1 ? "-" + h.look : ""}.webp`;
  window.Data = { WEAPONS, RACES, GENDERS, NAMES, NAME_MAX: 12, MOVE, DASH, CORE, SIDE, core, side, reach: id => HIT[id][2], dmgText: id => `${HIT[id][0]}–${HIT[id][1]}`, rolls, roll: id => { const l = rolls(id); return l[Math.floor(Math.random() * l.length)]; },
    race: id => byId(RACES, id), weapon: id => byId(WEAPONS, id), looks, portrait };
})();
