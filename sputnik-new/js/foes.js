/* Монстры: кто они, где живут, чем бьют и что с них падает. Рисунки — beasts.js (звери) и figure.js (гоблины), поведение и бои — brawl.js.
   Новый монстр = строка в KIND + рисунок в Beasts.KIND + вес в WHERE; портрет (если есть) — assets/monsters/<вид>.webp. ЧИСЛА — ЧЕРНОВИК. */
(function () {
  const { hash } = Town, { O, M } = Land;
  /* Поля: hp, dmg [от, до], sp — клеток за ход, dex — кто раньше при равной скорости, dodge %, armor; reach — дальность удара (1 — вплотную), fly — летит над препятствиями, hits — ударов за ход, size — размер тени.
     Повадки: hop — после удара отскакивает на столько клеток; keep — старается держать столько клеток до героя; last — последний из стаи убегает; coward — убегает, когда здоровья осталось не больше этой доли;
       poison — ходов яда; steal — крадёт до стольких монет; gang — прибавка к урону, если рядом с целью сородич; charge — разбег по прямой: множитель урона и отбрасывание; dive — пике: множитель урона; spear — бросок копья: [дальность, урон от, до].
     pack — сколько в стае: [у города, вдали]; на каждого лишнего героя рядом — ещё по одному. loot — добыча: [что, шанс, сколько]. */
  const KIND = {
    rat: { name: "Крыса", hp: 4, dmg: [1, 1], sp: 3, dex: 7, dodge: 5, xp: 2, gold: [1, 1], size: .62, last: 1, pack: [[2, 3], [3, 4]], loot: [["rattail", .5]],
      text: "Отъелась на зерне и никого не боится, пока рядом стая.", skill: ["Стая", "Нападают вместе, но последняя из стаи убегает."] },
    crow: { name: "Ворона", hp: 4, dmg: [1, 1], sp: 4, dex: 8, dodge: 25, fly: 1, hop: 2, steal: 2, xp: 3, gold: [1, 2], size: .6, pack: [[2, 2], [2, 3]], loot: [["feather", .5], ["shiny", .25]],
      text: "Вертится у полей и тащит всё, что блестит.", skill: ["Воровство", "Клюёт, выхватывает до 2 монет и отлетает. Убей ворону, и монеты вернутся."] },
    wasps: { name: "Осиный рой", hp: 6, dmg: [1, 1], sp: 3, dex: 9, dodge: 35, fly: 1, hits: 2, xp: 4, gold: [1, 2], size: .6, pack: [[1, 1], [1, 2]], loot: [["sting", .6], ["venom", .25]],
      text: "Гудящий клубок. Попасть по нему трудно, отмахнуться ещё труднее.", skill: ["Град укусов", "Жалит дважды за ход."] },
    snake: { name: "Змея", hp: 7, dmg: [1, 1], sp: 2, dex: 9, dodge: 10, poison: 3, xp: 5, gold: [1, 3], size: .7, pack: [[1, 1], [1, 2]], loot: [["skin", .5], ["fang", .3]],
      text: "Греется на камнях и в траве. Кусает, если подойти близко.", skill: ["Яд", "После укуса герой теряет по 1 здоровья в начале трёх своих ходов. Насмерть яд не убивает."] },
    fox: { name: "Лиса", hp: 8, dmg: [1, 2], sp: 3, dex: 9, dodge: 20, hop: 2, xp: 4, gold: [1, 3], size: .72, pack: [[1, 1], [1, 2]], loot: [["foxfur", .6]],
      text: "Рыжая и хитрая: кусает, когда этого не ждёшь.", skill: ["Отскок", "Кусает и сразу отпрыгивает на 2 клетки."] },
    wolf: { name: "Степной волк", hp: 8, dmg: [1, 2], sp: 4, dex: 7, dodge: 5, gang: 1, xp: 8, gold: [2, 4], size: .9, pack: [[1, 1], [1, 2]], loot: [["wolffur", .5], ["wolffang", .4]],
      text: "Самый быстрый бегун степи. Один он осторожен, стаей страшен.", skill: ["Травля", "Урон +1, если рядом с целью есть ещё один волк."] },
    boar: { name: "Кабан", hp: 14, dmg: [1, 3], sp: 3, dex: 4, dodge: 0, charge: 1.5, xp: 12, gold: [3, 6], size: 1, pack: [[1, 1], [1, 1]], loot: [["tusk", .5], ["meat", .7]],
      text: "Упрямый и тяжёлый. Разогнавшись, сносит всё на пути.", skill: ["Разбег", "С 3 клеток и дальше бежит по прямой: урон в полтора раза больше, и герой отлетает на клетку. Сойди с прямой, и разбега не будет."] },
    falcon: { name: "Сокол", hp: 7, dmg: [1, 3], sp: 5, dex: 10, dodge: 15, fly: 1, dive: 1.5, xp: 8, gold: [2, 4], size: .7, pack: [[1, 1], [1, 2]], loot: [["falcon", .5], ["talon", .3]],
      text: "Охотится над лугами и камнями. Падает на добычу сверху.", skill: ["Пике", "С 3 клеток и дальше бьёт в полтора раза сильнее. Потом один ход набирает высоту."] },
    goblin: { name: "Гоблин", hp: 8, dmg: [1, 2], sp: 2, dex: 7, dodge: 5, coward: .3, xp: 6, gold: [3, 6], size: .8, look: 1, weapon: "gob-knife", loot: [["ear", .5], ["knife", .3]],
      text: "Маленький, злой и жадный. Ходит с приятелями.", skill: ["Трусость", "Тяжело раненный бросает бой и убегает вместе с добычей."] },
    archer: { name: "Гоблин-лучник", hp: 6, dmg: [1, 2], sp: 2, dex: 8, dodge: 5, reach: 6, keep: 3, xp: 7, gold: [3, 7], size: .8, look: 2, weapon: "gob-bow", loot: [["arrow", 1, 2], ["ear", .5]],
      text: "Бьёт издалека и не любит, когда к нему подходят.", skill: ["Держит дистанцию", "Стреляет на 6 клеток и отступает, если герой рядом. Стрелы застревают в герое."] },
    spearman: { name: "Гоблин-копейщик", hp: 9, dmg: [1, 3], sp: 2, dex: 5, dodge: 0, reach: 2, spear: [5, 2, 3], xp: 8, gold: [4, 8], size: .8, look: 3, weapon: "gob-spear", loot: [["tip", .5], ["ear", .5]],
      text: "Достаёт врага через клетку и прикрывает остальных.", skill: ["Бросок копья", "Один раз за бой бросает копьё на 5 клеток, а потом дерётся кулаками."] },
  };
  for (const [id, k] of Object.entries(KIND)) { k.id = id; k.reach = k.reach || 1; k.armor = k.armor || 0; }

  /* ===== добыча: название, значок 12×12 (# — контур, o и + — два цвета) ===== */
  const TAIL = ["............", "........##..", ".......#oo#.", "........#oo#", ".........#o#", "........#oo#", "......##oo#.", "....##ooo#..", "...#oo+##...", "..#o+##.....", ".#o##.......", "..#........."];
  const FEATHER = [".........###", ".......##oo#", "......#ooo+#", ".....#ooo+o#", "....#ooo+o#.", "...#ooo+oo#.", "...#oo+oo#..", "..#oo+oo#...", "..#o+oo#....", "..#+###.....", ".#+#........", ".##........."];
  const FANG = ["..######....", ".#o++ooo#...", ".#o+ooooo#..", "..#oooooo#..", "...#ooooo#..", "....#oooo#..", ".....#ooo#..", ".....#ooo#..", "......#oo#..", "......#oo#..", ".......#o#..", "........#..."];
  const FUR = [".##......##.", "#oo#....#oo#", "#ooo####ooo#", ".#oooooooo#.", "..#oo++oo#..", "..#oo++oo#..", "..#oo++oo#..", "..#oo++oo#..", ".#oooooooo#.", "#ooo####ooo#", "#oo#.##.#oo#", ".##......##."];
  const GOODS = {
    rattail: ["Крысиный хвост", "#c08a7c", "#8d5d52", TAIL], feather: ["Чёрное перо", "#3c3f4c", "#6c7186", FEATHER], falcon: ["Соколиное перо", "#a87a4a", "#e6d3b0", FEATHER],
    shiny: ["Блестяшка", "#6fb7e8", "#ffffff", ["............", "....+.......", "...+++......", "....+.####..", ".....#oo+o#.", "....#oo+ooo#", "....#o+oooo#", "....#oooooo#", ".....#oooo#.", "......#oo#..", ".......##...", "............"]],
    sting: ["Осиное жало", "#f0b22a", "#5a3f1c", ["....####....", "...#oooo#...", "..#++++++#..", "..#oooooo#..", "..#++++++#..", "...#oooo#...", "...#++++#...", "....#oo#....", "....#oo#....", ".....##.....", ".....##.....", "......#....."]],
    venom: ["Осиный яд", "#9fcf4a", "#e6f7b0", [".....##.....", ".....##.....", "....#oo#....", "....#oo#....", "...#oooo#...", "..#o+oooo#..", "..#o+oooo#..", ".#o+oooooo#.", ".#o+oooooo#.", ".#oo+ooooo#.", "..#oooooo#..", "...######..."]],
    skin: ["Змеиная кожа", "#948a50", "#5a4f2a", ["..####......", ".#o+oo#.....", "#oo+ooo#....", "#ooo++oo#...", ".#ooo+oo#...", "..#oo++o#...", "..#ooo+oo#..", "...#oo++oo#.", "...#ooo+oo#.", "....#oo+ooo#", ".....#ooooo#", "......#####."]],
    fang: ["Ядовитый клык", "#efe6c8", "#9fcf4a", FANG], wolffang: ["Волчий клык", "#efe6c8", "#ffffff", FANG],
    foxfur: ["Лисий мех", "#b85a28", "#e9c9a0", FUR], wolffur: ["Волчья шкура", "#766c62", "#a79c8e", FUR],
    tusk: ["Кабаний клык", "#efe2bc", "#8a5a3c", ["........##..", ".......#oo#.", "........#oo#", "........#oo#", "........#oo#", ".......#ooo#", "......#ooo#.", ".##.##oooo#.", "#++#oooo+#..", "#+++ooo+#...", ".#+++##.....", "..###......."]],
    meat: ["Кабанье мясо", "#b8453a", "#f0d0c0", ["............", "....#####...", "..##ooooo##.", ".#oooo+oooo#", "#oo+ooooo+o#", "#oooo+ooooo#", "#o+oooo+oo#.", ".#ooooooo#..", "..##ooo##+#.", "....###.#++#", ".........##.", "............"]],
    talon: ["Соколиный коготь", "#4a4038", "#d8a83a", ["....####....", "...#++++#...", "..#+++++#...", "..#++####...", ".#oo#.......", ".#oo#.......", ".#ooo#......", "..#ooo##....", "...#oooo##..", "....##oooo#.", "......###oo#", ".........##."]],
    ear: ["Гоблинское ухо", "#8b8f36", "#c98a7a", [".........##.", ".......##oo#", ".....##oooo#", "...##oo++o#.", ".##oo+++oo#.", "#oo++++oo#..", "#oooo+oo#...", ".#ooooo#....", "..#ooo#.....", "..#oo#......", "...##.......", "............"]],
    knife: ["Ржавый нож", "#8f5e40", "#c98a5a", ["..........##", ".........#o#", "........#oo#", ".......#o+#.", "......#o+#..", ".....#o+#...", "....#o+#....", ".##.#+#.....", ".#+##.......", "..#+#.......", ".#+#+#......", ".##.##......"]],
    tip: ["Ржавый наконечник", "#8f5e40", "#c98a5a", [".........###", ".......##oo#", "......#ooo+#", ".....#ooo+o#", ".....#oo+o#.", "....#oo+oo#.", "....#o+oo#..", "....#+oo#...", "...#+###....", "..#+#.......", ".#+#........", ".##........."]],
  };
  for (const [id, [name, a, b, rows]] of Object.entries(GOODS)) GOODS[id] = { id, name, a, b, rows };

  /* ===== кто где живёт: вес вида в области. goblins — шайка из разных гоблинов ===== */
  const WHERE = {
    north: { rat: 4, crow: 3, fox: 2, wasps: 2, snake: 1 }, east: { wolf: 3, falcon: 3, snake: 2, wasps: 1 }, west: { boar: 3, wolf: 3, fox: 2, wasps: 1 }, south: { goblins: 5, snake: 2, falcon: 2 },
    nw: { fox: 2, crow: 2, boar: 2, rat: 1 }, ne: { rat: 2, wolf: 2, crow: 2, wasps: 2 }, sw: { goblins: 2, boar: 2, wolf: 2, snake: 1 }, se: { goblins: 2, falcon: 2, snake: 2, wolf: 1 },
  };
  const GANG = ["goblin", "archer", "spearman"], lives = (kind, zone) => WHERE[zone] && (WHERE[zone][kind] || (GANG.includes(kind) && WHERE[zone].goblins)), homes = kind => Land.ZONES.filter(z => lives(kind, z.id)).map(z => z.name);

  /* ===== логова =====
     Места постоянные и считаются один раз: по QUOTA на область, не ближе GAP клеток друг к другу (между ними можно пройти без боя), WALL — от города, ROAD — от дороги. Кто сейчас живёт в логове, решает его поколение: вырезанную стаю сменяет другая. */
  const GAP = 21, WALL = 13, ROAD = 14, QUOTA = { side: 3, corner: 4 }, FAR = 26, edge = (x, y) => Math.max(O - x, x - O - M + 1, O - y, y - O - M + 1), road = (x, y) => Math.min(Math.abs(x - O - 24.5), Math.abs(y - O - 24.5));
  const DENS = (() => {
    const l = (Land.DENS || []).map(d => ({ ...d }));                 // логова у примет местности: лагерь гоблинов, пасека
    const apart = (q, x, y) => q.every(d => Math.max(Math.abs(d.x - x), Math.abs(d.y - y)) >= GAP), fits = (x, y) => edge(x, y) >= WALL && road(x, y) >= ROAD && !Land.solid(x, y) && !(Land.sight && Land.sight(x, y));
    // Область заполняется наугад, но одинаково у всех: из TRY расстановок берётся та, где логов больше.
    const TRY = 24; for (const z of Land.ZONES) {
      if (!WHERE[z.id]) continue; const need = (z.i && z.j ? QUOTA.corner : QUOTA.side) - l.filter(d => Land.zone(d.x, d.y) === z).length, at = (k, s, o) => 4 + Math.floor(hash(k, z.i * 7 + z.j + s * 50, o) * (M - 8)); let best = [];
      for (let s = 0; s < TRY && best.length < need; s++) { const add = []; for (let k = 0; k < 150 && add.length < need; k++) { const x = O + z.i * M + at(k, s, 301), y = O + z.j * M + at(k, s, 302); if (apart([...l, ...add], x, y) && fits(x, y)) add.push({ x, y }); } if (add.length > best.length) best = add; } l.push(...best);
    }
    return new Map(l.map((d, i) => { const zone = Land.zone(d.x, d.y).id; return [zone + l.slice(0, i).filter(q => Land.zone(q.x, q.y).id === zone).length, d]; }).map(([key, d], i) => [key, { ...d, key, i, far: edge(d.x, d.y) > FAR, zone: Land.zone(d.x, d.y).id }]));
  })();
  // Стая логова d поколения gen, когда рядом team героев: список видов.
  function pack(d, gen, team) {
    const v = k => hash(d.i, gen, 391 + k), W = d.kind ? { [d.kind]: 1 } : WHERE[d.zone], sum = Object.values(W).reduce((a, b) => a + b, 0); let r = v(0) * sum, kind = ""; for (const [k, w] of Object.entries(W)) { kind = k; r -= w; if (r < 0) break; }
    const gang = kind === "goblins", [a, b] = gang ? (d.kind ? [3, 3] : d.far ? [2, 2] : [1, 2]) : KIND[kind].pack[+d.far], n = Math.min(6, a + Math.floor(v(1) * (b - a + 1)) + Math.max(0, team - 1));
    return Array.from({ length: n }, (_, k) => (!gang ? kind : n === 1 ? GANG[v(2) < .6 ? 0 : 2] : GANG[[0, v(2) < .5 ? 1 : 2, v(2) < .5 ? 2 : 1][k % 3]]));
  }

  const of = f => KIND[f.kind], side = f => { const k = of(f); return { hp: k.hp, armor: k.armor, dodge: k.dodge, crit: 0, critd: 100 }; };
  const weapon = f => (of(f).weapon ? (f.bare ? "gloves" : of(f).weapon) : ""), fly = f => !!of(f).fly;
  // Кадр монстра: зверь или гоблин. bare — копьё уже брошено.
  const sprite = (f, dir, st, cell) => (weapon(f) ? Figure.sprite({ race: "goblin", gender: "m", look: of(f).look, weapon: weapon(f) }, dir, st, cell) : Beasts.sprite(f.kind, dir, st, cell));
  const face = kind => (kind === "wasps" ? "" : `assets/monsters/${kind}.webp`);                 // портрета роя пока нет: в бестиарии его заменяет фигурка
  window.Foes = { KIND, LIST: Object.keys(KIND), GOODS, WHERE, DENS, pack, of, side, weapon, fly, sprite, face, homes };
})();
