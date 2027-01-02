/* Приметы местности: дом фермера, озеро с песком, круг камней, лагерь гоблинов, башня, пасека, телега, пещера. Их накладывает на мир land.js.
   Новая примета = запись в PLAN: угол на карте и рисунок из букв. Буквы — в SIGN: какая под ними земля и что на клетке стоит; точка ничего не меняет, но случайных деревьев и камней там не будет.
   big — рисунки больше клетки: [вид, x, y, ...] от угла приметы. spot — место, у которого появляется надпись text. den — логово на этом месте (см. foes.js).
   Клетки у дорог должны оставаться свободными, и до каждой свободной клетки должен быть проход — это проверяет tests/rules.js. */
(function () {
  const { hash } = Town, { O, tone, E, P, L, LO, G, two, rag } = Art;
  /* ===== буквы: [земля, предмет] =====
     Земля: d — дорога, e — утоптанный двор, s — песок, a — вода, p — причал, b — грядка, o — старая кладка, g — луг; "" — какая была. Предмет занимает клетку. */
  const SIGN = {
    ".": ["", ""], d: ["d", ""], e: ["e", ""], s: ["s", ""], p: ["p", ""], b: ["b", ""], o: ["o", ""], g: ["g", ""], a: ["a", "water"], r: ["a", "reeds"], u: ["a", "boat"],
    F: ["e", "fence"], f: ["g", "fence"], H: ["e", "house"], h: ["e", "hay"], w: ["e", "well"], c: ["", "crate"], B: ["", "barrel"], j: ["e", "crate"], J: ["e", "barrel"], k: ["", "scarecrow"], M: ["", "menhir"], A: ["e", "altar"],
    T: ["e", "tent"], i: ["e", "fire"], t: ["e", "totem"], P: ["", "stake"], C: ["", "cart"], O: ["", "wheel"], R: ["o", "ruin"], q: ["", "rubble"], x: ["", "boulder"], y: ["", "stones"], K: ["", "rock"], v: ["g", "hive"],
  };
  const LOW = new Set(["water", "reeds", "boat", "fence"]);                                 // пройти нельзя, а выстрелить над ними можно
  const PLAN = [
    { id: "farm", at: [501, 430], text: "Дом фермера: заперт, хозяин в поле.", spot: [505, 431, 5, 4], big: [["roof", 4, 1, 5, 4, "s", "#8e4a34"], ["roof", 12, 1, 4, 4, "s", "#7a5636", "barn"]], rows: [
      "...FFFFFFFFFFFFFFF",
      "...FHHHHHeeeHHHHhF",
      "...FHHHHHeeeHHHHhF",
      "...FHHHHHeeeHHHHeF",
      "...FHHHHHeeeHHHHeF",
      "...FeeeeeeeeeeeeeF",
      "dddeeeeeeeweeeejeF",
      "...FeebbbbbbeeejJF",
      "...FeebbbbbbeeeeeF",
      "...FeebbbbbbeeeeeF",
      "...FFFFFFFFFFFFFFF",
      "..................",
      "........k........."] },
    { id: "lake", at: [538, 503], text: "Озеро: вода холодная, дна не видно.", spot: [542, 505, 21, 12], big: [["boat", 10, 5]], rows: [
      "......sssssss..................",
      "....sssspssssssss..............",
      "...sssaapaaaassssssss..........",
      "..ssrraapaaaaaaaassssss........",
      "..srraaapaaaaaaaaaaasssss......",
      ".ssraaaapauuaaaaaaaaaaassss....",
      ".ssaaaaappaaaaaaaaaaaaaassss...",
      ".ssaaaaaaaaaaaaaaaaaaaaaassss..",
      ".sssaaaaaaaaaaaaaaaaaaaaaasssss",
      "..ssaaaaaaaaaaaaaaaaaaaaaasssss",
      "..ssraaaaaaaaaaaaaaaaaaaaassss.",
      "..sssrraaaaaaaaaaaaaaaaaassss..",
      "...sssrraaaaaaaaaaaaaaarsss....",
      "....ssssraaaaaaaaaaaarrsss.....",
      "......ssssssaaaaaassssss.......",
      "........ssssssssssss..........."] },
    { id: "stones", at: [440, 481], text: "Круг камней: на плитах стёртые руны.", spot: [444, 483, 7, 7], rows: [
      ".....M...M.....",
      "..M....e....M..",
      ".....eeeee.....",
      "M...eeeeeee...M",
      "....eeeeeee....",
      "...eeeeAeeee...",
      "....eeeeeee....",
      "M...eeeeeee...y",
      ".....eeeee.....",
      "..M....e....M..",
      ".....M...M....."] },
    { id: "camp", at: [477, 560], text: "Лагерь гоблинов: костёр ещё горит.", spot: [480, 562, 7, 7], den: [6, 6, "goblins"], big: [["tent", 2, 1, -45], ["tent", 9, 1, 45], ["tent", 2, 8, -135]], rows: [
      "..PPP...PPP..",
      ".PTT.....TTP.",
      ".PTTeeeeeTTP.",
      "P..eeeeeee..P",
      "P.eeeeeeeee..",
      "..eeeteieee..",
      "P.eeeeeeeee..",
      "P..eeeeeee..P",
      ".PTTeeeee.BP.",
      ".PTT.eee.cPP.",
      "..PPP...PPP.."] },
    { id: "tower", at: [444, 444], text: "Старая сторожевая башня: стены обвалились.", spot: [447, 447, 5, 5], rows: [
      "...y.......",
      "...RRRRq...",
      "..RRoooRR.y",
      "..RooooooR.",
      ".RoooooooR.",
      ".Roooooooo.",
      ".qooxoooo..",
      "..RoooooqR.",
      "..RRoooRR..",
      ".y.RRqRRR..",
      "......y...."] },
    { id: "apiary", at: [556, 431], text: "Заброшенная пасека: из ульев доносится гул.", spot: [559, 433, 7, 5], den: [5, 4, "wasps"], big: [["roof", 9, 5, 2, 2, "w", "#68704a"]], rows: [
      "fffffff.fffff",
      "fggvgvgvgvggf",
      "fgggggggggggf",
      "fgvgvgvgvgggf",
      "ggggggggggggf",
      "fgvgvgvggHHgf",
      "fggggggggHHg.",
      "fggggggggggg.",
      "ff.fffff.ffff"] },
    { id: "cart", at: [445, 546], text: "Разбитая телега: груз давно растащили.", spot: [449, 547, 3, 2], big: [["cart", 4, 1]], rows: [
      ".....y....",
      ".c..CCC...",
      "....CCC..O",
      "..B.......",
      "...c..Bc..",
      ".y........"] },
    { id: "cave", at: [546, 548], text: "Вход в пещеру: завален камнями.", spot: [550, 553, 3, 1], big: [["cave", 0, 0]], rows: [
      "..KKKKKKK..",
      ".KKKKKKKKK.",
      "KKKKKKKKKKK",
      "KKKKKKKKKKK",
      ".KKKKKKKKK.",
      "..yxyxyx...",
      "....e.e.y.."] },
  ].map(s => ({ ...s, w: s.rows[0].length, h: s.rows.length }));

  // Клетка → буква; поле в одну клетку вокруг приметы — точки.
  const key = (x, y) => x * 1000 + y, cells = new Map(); for (const s of PLAN) for (let j = -1; j <= s.h; j++) for (let i = -1; i <= s.w; i++) cells.set(key(s.at[0] + i, s.at[1] + j), (s.rows[j] || "")[i] || ".");
  const at = (x, y) => SIGN[cells.get(key(x, y))], soil = (x, y) => { const c = at(x, y); return c ? c[0] : ""; }, thing = (x, y) => { const c = at(x, y); return c ? c[1] : null; };                 // null — приметы здесь нет
  const bigs = PLAN.flatMap(s => (s.big || []).map(([kind, x, y, ...o]) => ({ kind, x: s.at[0] + x, y: s.at[1] + y, o }))), SIZE = { tent: [2, 2], cart: [3, 2], boat: [2, 1], cave: [11, 5] }, sizeOf = b => SIZE[b.kind] || b.o.slice(0, 2);
  const near = p => PLAN.find(s => Town.gap(p, s.spot) < 2) || null;

  /* ===== рисунки: вид сверху, клетка 100×100 с центром в нуле; большие — по размеру SIZE ===== */
  const RUNE = ["M-9 -22L-9 14M-9 -22L7 -13L-9 -4M-9 -4L9 14", "M0 -24L0 15M0 -24L-12 -10M0 -24L12 -10", "M0 -24L0 15M0 -2L-12 -20M0 -2L12 -20"], HIVE = ["#cf9f45", "#7d9aa8", "#96a472"];
  const block = (x, y, w, h, col) => { P(`M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`, "!" + col, O, 2); L(`M${x + 3} ${y + 3}L${x + w - 3} ${y + 3}`, tone(col, .3), 3); };
  const ART = {
    menhir: n => { P("M-31 32L-36 -8L-21 -38L8 -44L31 -27L36 14L23 38L-8 42Z", "#7f796e", O, 2.6); P("M-22 16L-26 -8L-15 -29L7 -33L23 -21L25 9L15 23L-8 25Z", "#a39c90", tone("#7f796e", -.5), 1.6); L(RUNE[n], "#1f3a3a", 7); L(RUNE[n], "#74d0c4", 3.6); E(-19, 31, 9, 5, "!#5f7040", 0); E(-10, 36, 6, 4, "!#74864a", 0); },
    altar: () => { P("M-43 -33L40 -38L44 32L-38 38Z", "#6d675d", O, 2.6); P("M-35 -27L33 -31L36 24L-31 29Z", "#a8a196", tone("#6d675d", -.4), 1.6); L("M0 -2Q7 -8 9 1Q8 12 -3 11Q-17 8 -14 -7Q-8 -22 8 -19Q24 -13 21 5", "#1f3a3a", 7); L("M0 -2Q7 -8 9 1Q8 12 -3 11Q-17 8 -14 -7Q-8 -22 8 -19Q24 -13 21 5", "#74d0c4", 3.6); E(-30, 28, 9, 5, "!#5f7040", 0); },
    hive: n => { const c = HIVE[n]; P("M-17 24L17 24L17 42L-17 42Z", "#8a6238", O, 2); P("M-34 -36L34 -36L34 28L-34 28Z", tone(c, -.35), O, 2.4); P("M-34 -36L34 -36L34 -4L-34 -4Z", "!" + tone(c, .12), 0); L("M-34 -4L34 -4", tone(c, .5), 4); for (const y of [-26, -15, 8, 18]) L(`M-32 ${y}L32 ${y}`, tone(c, -.5), 2); P("M-10 28L10 28L10 34L-10 34Z", "!#1c120a", 0); },
    scarecrow: () => { L("M-44 2L44 2", O, 11); L("M-44 2L44 2", "#8a6238", 7); two(m => P(rag(m * 40, 2, 9, 9, 8, .45, 5 + m), "#d8b45a", O, 1.5)); P("M-33 -11L33 -11L31 13L16 12L18 32L6 27L-4 34L-17 30L-15 12L-31 13Z", "#7c3f34", O, 2.2); L("M-12 14L-3 12M8 20L15 18M-26 -2L-19 2", "#d8b45a", 3); E(0, -5, 25, 23, "#a87f36", O, 2.2); E(0, -6, 13, 12, "#cda150", O, 2); L("M-12 -2Q0 7 12 -2", "#8a3324", 3.4); },
    well: () => { E(0, 0, 41, 41, "#857f74", O, 2.6); for (let i = 0; i < 9; i++) G(0, 0, i * 40, () => L("M0 -41L0 -27", "#4d473e", 2.6)); E(0, 0, 26, 26, "!#15232b", O, 2.4); E(-5, 5, 13, 10, "!#2f5a68", 0); E(-8, 2, 5, 3, "!#8fc0cc", 0); LO("M-45 -2L45 -2", "#7d5732", 7); L("M6 0L6 16", "#d8c8a0", 2.6); E(6, 18, 9, 9, "#8a6238", O, 2); E(6, 18, 5, 5, "!#2c1a0c", 0); },
    fire: () => { E(0, 2, 30, 28, "!#2b221b", 0); for (const a of [20, 80, 145]) G(0, 2, a, () => LO("M-26 0L26 0", "#5b3a20", 8)); E(0, 2, 11, 10, "!#d8541c", 0); E(0, 1, 5, 5, "!#ffb347", 0); for (let i = 0; i < 9; i++) { const a = i * .698; P(rag(r(Math.cos(a) * 37), r(Math.sin(a) * 35 + 2), 9, 8, 7, .2, i + 2), i % 2 ? "#8b857a" : "#777166", O, 1.8); } },
    totem: () => { E(0, 20, 17, 14, "#6f4727", O, 2.4); two(m => { LO(`M${m * 12} -16Q${m * 36} -18 ${m * 34} -42`, "#cfc2a0", 6); L(`M${m * 15} 8L${m * 24} 36`, O, 9); L(`M${m * 15} 8L${m * 24} 36`, "#b8412c", 6); L(`M${m * 10} 12L${m * 13} 40`, O, 8); L(`M${m * 10} 12L${m * 13} 40`, "#3c3f4c", 5); }); P("M-18 -12Q-18 -32 0 -32Q18 -32 18 -12L14 4L8 6L7 19L-7 19L-8 6L-14 4Z", "#e6dcc0", O, 2.4); two(m => E(m * 7.5, -8, 5, 6, "!#1c120a", 0)); P("M0 -1L4 6L-4 6Z", "!#1c120a", 0); L("M-3 11L-3 18M3 11L3 18", "#5a4a34", 2); },
    stake: n => G(0, 0, n ? 90 : 0, () => { for (const [x, y, s] of [[-37, 2, 13], [-12, -3, 14], [13, 3, 13], [38, -1, 14]]) { E(x, y, s, s, "#7a5230", O, 2.2); E(x, y, s * .55, s * .55, "!#a5733f", 0); E(x - 2, y - 2, 3, 3, "!#e0b27a", 0); } L("M-48 9L48 9", "#3a2414", 4); L("M-48 9L48 9", "#b9a07a", 2); }),
    wheel: () => { const ring = "M-31 0A31 31 0 1 0 31 0A31 31 0 1 0 -31 0"; for (let i = 0; i < 4; i++) G(0, 0, i * 45 + 12, () => LO("M-28 0L28 0", "#8a6238", 5)); L(ring, O, 14); L(ring, "#7a5230", 9); L(ring, "#a5733f", 3); E(0, 0, 10, 10, "#8a6238", O, 2.2); E(0, 0, 4, 4, "!#2c1a0c", 0); },
    reeds: () => { for (let i = 0; i < 13; i++) { const x = -40 + i * 6.6, b = (i * 37) % 23, t = (i * 53) % 29; L(`M${r(x)} ${38 - b * .5}Q${r(x + 3)} 4 ${r(x + (i % 3 - 1) * 9)} ${-22 - t * .8}`, i % 3 ? "#7f8f45" : "#5c6b32", 4.4); if (i % 4 === 1) E(x + (i % 3 - 1) * 9, -24 - t * .8, 3.6, 9, "#6b4322", O, 1.2); } },
    ruin: n => { P("M-50 -50L50 -50L50 50L-50 50Z", "!#39332c", 0); const c = ["#69695a", "#575746", "#7c7c69", "#695746"]; if (n) { block(-48, -48, 56, 44, c[n]); block(12, -48, 36, 44, c[0]); block(-48, 0, 36, 46, c[2]); block(-8, 0, 56, 46, c[3]); } else { block(-48, -48, 36, 46, c[2]); block(-8, -48, 56, 46, c[1]); block(-48, 2, 56, 46, c[0]); block(12, 2, 36, 46, c[3]); } if (n === 2) { E(-24, 34, 17, 9, "!#5f7040", 0); E(-10, 38, 9, 6, "!#74864a", 0); } },
    rubble: () => { for (const [x, y, s, c, n] of [[-22, -16, 20, "!#69695a", 3], [18, -22, 15, "!#695746", 8], [22, 14, 21, "!#7c7c69", 5], [-16, 22, 17, "!#575746", 11], [2, 0, 12, "!#8e8e7c", 6]]) P(rag(x, y, s, s * .86, 6, .18, n), c, O, 2); },
    // два на две клетки: шатёр из шкур, вход снизу
    tent: () => { P(rag(0, 0, 90, 88, 15, .05, 7), "#7a5a3a", O, 3); for (let i = 0; i < 10; i++) { const a = i * .628, b = a + .628; P(`M0 0L${r(Math.cos(a) * 86)} ${r(Math.sin(a) * 84)}L${r(Math.cos(b) * 86)} ${r(Math.sin(b) * 84)}Z`, "!" + ["#7d5d3b", "#694c2f", "#8b6a45"][i % 3], 0); L(`M0 0L${r(Math.cos(a) * 88)} ${r(Math.sin(a) * 86)}`, "#3f2b1a", 3); } P(rag(-40, 20, 20, 15, 8, .2, 4), "#9a7c52", O, 2); L("M-58 20L-50 20M-24 22L-16 20M-40 2L-40 8", "#2a1c10", 3); P("M-25 92L-9 36L9 36L25 92Z", "!#1a110a", O, 3); two(m => L(`M${m * 9} 36L${m * 27} 90`, "#a5835a", 6)); for (let i = 0; i < 5; i++) G(0, 0, i * 72 + 20, () => LO("M0 4L0 -30", "#8a6238", 5)); E(0, 0, 9, 9, "!#1a110a", 0); },
    cart: () => { LO("M-108 -26L-150 -40", "#6f4727", 8); LO("M-106 30L-138 52", "#6f4727", 8); for (const y of [-78, 62]) { P(`M-78 ${y}L-18 ${y}L-18 ${y + 15}L-78 ${y + 15}Z`, "#5b3a20", O, 3); L(`M-74 ${y + 4}L-22 ${y + 4}`, "#9a9a98", 3); } P("M-110 -56L104 -62L110 50L-108 58Z", "#7d5732", O, 3); for (const y of [-34, -8, 18, 40]) L(`M-108 ${y}L106 ${y - 4}`, "#4a3018", 3.4); L("M-110 -56L104 -62M-108 58L110 50", "#b98a55", 8); L("M-110 -56L-108 58", "#a5733f", 8); P("M58 -60L104 -62L108 -14L86 -24L78 -40Z", "!#2a1d12", O, 2.6); P(rag(-46, 2, 44, 30, 11, .2, 8), "#a39271", O, 2.6); L("M-76 -8L-50 6L-24 -6M-58 18L-44 8", "#6f6248", 3); LO("M96 58L146 40", "#6f4727", 7); },
    boat: () => { P("M-94 0Q-62 -42 0 -40Q66 -42 86 -22L86 22Q66 42 0 40Q-62 42 -94 0Z", "#7a5230", O, 3); P("M-78 0Q-54 -29 0 -28Q58 -30 72 -15L72 15Q58 30 0 28Q-54 29 -78 0Z", "!#3f2a18", "#a5733f", 3); for (const x of [-34, 24]) { L(`M${x} -28L${x} 28`, O, 14); L(`M${x} -27L${x} 27`, "#a5733f", 10); } LO("M-26 20L58 -34", "#c39a62", 5); P("M50 -24L76 -46L82 -36L60 -18Z", "#c39a62", O, 2); },
    // Скала — ступенями ровного цвета: плавные переходы на таком размере превращаются в разводы.
    cave: () => { P(rag(0, -10, 515, 225, 21, .07, 5), "!#333333", O, 7); P(rag(0, -24, 488, 200, 25, .07, 9), "!#575746", O, 4); P(rag(-16, -54, 436, 150, 21, .09, 4), "!#69695a", "#3c3a30", 5); P(rag(-168, -86, 232, 84, 15, .12, 3), "!#7c7c69", "#4a483c", 4); P(rag(206, -82, 196, 74, 13, .13, 12), "!#7c7c69", "#4a483c", 4); P(rag(-196, -104, 136, 40, 11, .15, 6), "!#8e8e7c", 0); P(rag(226, -98, 104, 34, 10, .16, 4), "!#8e8e7c", 0);
      for (let i = 0; i < 46; i++) { const x = -440 + (i * 197) % 880, y = -170 + (i * 89) % 330; if ((x / 430) ** 2 + (y / 170) ** 2 > 1) continue; L(`M${x} ${y}L${x + 12 + i % 3 * 8} ${y + 7}L${x + 20 + i % 4 * 7} ${y + 22}`, i % 2 ? "#3c3a30" : "#9a9a88", 6); }
      for (const [x, y, a] of [[-330, -116, 40], [330, -122, 42], [-60, -170, 32], [418, 60, 28], [-400, 90, 26]]) { E(x, y, a, a * .5, "!#4a5a2c", 0); E(x - 8, y - 5, a * .5, a * .24, "!#6a8040", 0); }
      P("M-176 245Q-180 58 0 40Q180 58 176 245Z", "!#7c7c69", O, 7); P("M-122 250Q-128 104 0 90Q128 104 122 250Z", "!#0b0807", O, 6); for (const a of [-76, -50, -25, 0, 25, 50, 76]) { const q = a / 57.3; L(`M${r(Math.sin(q) * 122)} ${r(216 - Math.cos(q) * 126)}L${r(Math.sin(q) * 176)} ${r(216 - Math.cos(q) * 176)}`, O, 6); } L("M-158 214Q-154 84 -38 62", "#a2a28e", 8); two(m => P(rag(m * 150, 200, 42, 48, 9, .16, 6 + m), "!#69695a", O, 5)); two(m => P(rag(m * 150 - 8, 190, 24, 26, 8, .2, 6 + m), "!#8e8e7c", 0)); },
  };
  const r = v => Math.round(v * 10) / 10;
  // Предметы в клетку и большие рисунки — в общую таблицу рисунков (props.js); у больших big — размер в клетках.
  for (const n of [0, 1, 2]) for (const k of ["menhir", "hive", "ruin"]) Props.ART[k + n] = { draw: () => ART[k](n) }; for (const n of [0, 1]) Props.ART["stake" + n] = { draw: () => ART.stake(n) };
  for (const k of ["altar", "scarecrow", "well", "fire", "totem", "wheel", "reeds", "rubble"]) Props.ART[k] = { draw: ART[k] }; for (const k of ["cart", "boat", "cave"]) Props.ART[k] = { big: SIZE[k], draw: ART[k] };
  for (const b of bigs) if (b.kind === "tent") Props.ART["tent" + b.o[0]] = { big: SIZE.tent, draw: () => G(0, 0, b.o[0], ART.tent) };
  // Имя рисунка для предмета на клетке: у одних есть варианты, частокол поворачивается вдоль соседей. "" — рисуется иначе (или частью большого рисунка).
  const INNER = new Set(["water", "fence", "house", "tent", "cart", "boat", "rock"]), pale = (x, y) => thing(x, y) === "stake";
  const look = (k, x, y) => (INNER.has(k) ? "" : ["menhir", "hive", "ruin"].includes(k) ? k + Math.floor(hash(x, y, 401) * 3) : k === "stake" ? "stake" + +((pale(x, y - 1) || pale(x, y + 1)) && !(pale(x - 1, y) || pale(x + 1, y))) : k);

  /* ===== земля примет: клетка (i, j) с углом в (a, b). B — кисть из town.js, C — пикселей на клетку ===== */
  const wet = (x, y) => "ap".includes(soil(x, y) || "-"), deep = (x, y) => { for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) if (!wet(x + i, y + j)) return false; return true; };
  function water({ px, u, fine }, C, i, j, a, b) {
    px((deep(i, j) ? ["#274d5b", "#254a58", "#29515f"] : ["#2f5a68", "#2d5765", "#325f6d"])[Math.floor(hash(i, j, 411) * 3)], a, b, C, C); const s = Math.max(u, Math.round(C * .2)), f = Math.max(1, Math.round(C * .07));
    for (const [c, z] of [["#427786", s], ["#8fc0c4", f]]) { if (!wet(i, j - 1)) px(c, a, b, C, z); if (!wet(i, j + 1)) px(c, a, b + C - z, C, z); if (!wet(i - 1, j)) px(c, a, b, z, C); if (!wet(i + 1, j)) px(c, a + C - z, b, z, C); }
    if (fine) for (let k = 0; k < 2; k++) px("#3f7382", a + hash(i * 3 + k, j, 412) * C * .6, b + hash(i, j * 3 + k, 413) * (C - u), C * .3, u);
  }
  const SOIL = {
    a: water,
    // Причал: доски поперёк, между ними вода.
    p(B, C, i, j, a, b) { const { px, u } = B; if (wet(i - 1, j) || wet(i + 1, j)) water(B, C, i, j, a, b); else SOIL.s(B, C, i, j, a, b); px("#17100b", a + C * .05, b, C * .9, C); const n = 4, h = C / n; for (let k = 0; k < n; k++) { const v = hash(i, j * n + k, 414); px(["#8a6238", "#7d5732", "#966c40"][Math.floor(v * 3)], a + C * .09, b + k * h, C * .82, h - u); px("#b98a55", a + C * .09, b + k * h, C * .82, 1); } for (const x of [.03, .85]) { px("#17100b", a + C * x, b + C * .3, C * .14, C * .2); px("#a5733f", a + C * x + 1, b + C * .3 + 1, C * .14 - 2, C * .2 - 2); } },
    s({ px, u, fine }, C, i, j, a, b) { px(["#bda269", "#c2a86e", "#b89c62", "#c7ae76"][Math.floor(hash(i, j, 415) * 4)], a, b, C, C); for (let k = 0; k < (fine ? 9 : 2); k++) px(hash(k, i, j + 9) > .5 ? "#d6c08c" : "#a3894f", a + hash(i * 11 + k, j, 416) * (C - 2 * u), b + hash(i, j * 11 + k, 417) * (C - u), u * (hash(k, j, i) > .7 ? 3 : 1), u); if (fine && hash(i, j, 418) > .9) { px("#efe6cf", a + C * .55, b + C * .4, u * 2, u * 2); px("#8a7448", a + C * .55, b + C * .4 + u * 2, u * 2, u); } },
    e({ px, u, fine }, C, i, j, a, b) { px(["#7d6845", "#786341", "#816c49"][Math.floor(hash(i, j, 419) * 3)], a, b, C, C); for (let k = 0; k < (fine ? 7 : 1); k++) px(hash(k, i, j + 4) > .5 ? "#927c56" : "#665335", a + hash(i * 13 + k, j, 420) * (C - 3 * u), b + hash(i, j * 13 + k, 421) * (C - u), u * (1 + Math.floor(hash(j, k, i) * 3)), u); if (fine && hash(i, j, 422) > .85) px("#5b6b3a", a + C * .2, b + C * .65, u * 2, u * 3); },
    // Грядки: борозды и через одну капуста или тыква.
    b({ px, u, fine }, C, i, j, a, b) { px("#5b4428", a, b, C, C); for (let k = 0; k < 3; k++) { px("#453219", a, b + C * (.28 + k * .33), C, C * .08); px("#70563a", a, b + C * (.02 + k * .33), C, Math.max(1, C * .05)); } const x = a + C * .5, y = b + C * .5, d = (c, r, o = 0) => { for (let q = -r; q < r; q += u) { const m = Math.sqrt(Math.max(0, r * r - q * q)); px(c, x - m + o, y + q + o, m * 2, u); } }, v = hash(i, j, 423); if (v > .86) return; const [A, K, Q] = v < .6 ? ["#33491f", "#6a8f3c", "#a3c665"] : ["#5a2f10", "#c9701f", "#f0a544"]; d("#17100b", C * .34); d(A, C * .3); d(K, C * .24); if (fine) d(Q, C * .11, -C * .05); },
    // Старая кладка: неровные плиты, между ними трава.
    o({ px, u, fine }, C, i, j, a, b) { px("#454a33", a, b, C, C); const n = 2, s = C / n; for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const v = hash(i * n + p, j * n + q, 424); if (v < .14) { px("#59683a", a + p * s + s * .3, b + q * s + s * .3, s * .3, s * .3); continue; } const A = a + p * s + v * s * .12, B = b + q * s + hash(v * 99 | 0, i, j) * s * .1, w = s * .86; px("#55504a", A, B, w, w); px(["#7a736a", "#716b62", "#837c72"][Math.floor(v * 3)], A, B, w - u, w - u); if (fine) px("#9a9388", A, B, w - u, 1); } },
  };
  // Забор: столб посередине, жерди — к соседним столбам.
  const rail = (x, y) => thing(x, y) === "fence";
  function fence({ px, u }, C, i, j, a, b) {
    const m = C / 2, t = Math.max(2, Math.round(C * .13)), bar = (x, y, w, h) => { px("#17100b", x - 1, y - 1, w + 2, h + 2); px("#8a6238", x, y, w, h); px("#b98a55", x, y, w > h ? w : Math.max(1, u), w > h ? Math.max(1, u) : h); }; px("rgba(8,6,4,.3)", a + m - t * .6, b + m + t * .4, t * 1.8, t * 1.4);
    if (rail(i, j - 1)) bar(a + m - t / 2, b, t, m); if (rail(i, j + 1)) bar(a + m - t / 2, b + m, t, m); if (rail(i - 1, j)) bar(a, b + m - t / 2, m, t); if (rail(i + 1, j)) bar(a + m, b + m - t / 2, m, t);
    px("#17100b", a + m - t, b + m - t, t * 2, t * 2); px("#7a5230", a + m - t + 1, b + m - t + 1, t * 2 - 2, t * 2 - 2); px("#c39a62", a + m - t * .5, b + m - t * .6, t * .9, t * .9);
  }
  // Большие рисунки и крыши, которые видны на куске [x0, x1) × [y0, y1).
  function paint(g, B, C, x0, y0, x1, y1) {
    for (const b of bigs) {
      const [w, h] = sizeOf(b), X = (b.x - x0) * C, Y = (b.y - y0) * C; if (b.x > x1 + 1 || b.y > y1 + 1 || b.x + w < x0 - 1 || b.y + h < y0 - 1) continue;
      if (b.kind === "roof") { const r = [b.x, b.y, ...b.o], d = Town.door(r); B.px("rgba(8,6,4,.38)", X + C * .16, Y + C * .2, w * C, h * C); B.roof({ r, id: b.o[4], x: d.x, y: d.y }, x => (x - x0) * C, y => (y - y0) * C); continue; }
      const s = Figure.prop(b.kind === "tent" ? "tent" + b.o[0] : b.kind, C); g.drawImage(s, Math.round(X + w * C / 2 - s.width / 2), Math.round(Y + h * C / 2 - s.height / 2));
    }
  }

  /* ===== живое поверх земли: рябь на воде, огонь костра, дым из трубы, пчёлы. Рисует карта каждый кадр. X, Y — клетка мира → пиксель; t — секунды ===== */
  const spots = { water: [], fire: [], hive: [], altar: [] }; for (const [k, ch] of cells) { const q = SIGN[ch][1]; if (spots[q]) spots[q].push([Math.floor(k / 1000), k % 1000]); }
  const flues = bigs.filter(b => b.kind === "roof" && b.o[0] > 4).map(b => Town.flue([b.x, b.y, ...b.o]));
  function alive(g, C, X, Y, t, x0, y0, x1, y1) {
    const on = ([x, y]) => x > x0 - 2 && y > y0 - 3 && x < x1 + 2 && y < y1 + 4, u = Math.max(1, Math.round(C / 24)), px = (c, a, b, w, h, o = 1) => { g.globalAlpha = o; g.fillStyle = c; g.fillRect(Math.round(a), Math.round(b), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
    for (const [x, y] of spots.water) if (on([x, y]) && hash(x, y, 431) < .45) { const q = (t * .22 + hash(x, y, 432)) % 1, s = Math.sin(q * Math.PI); px("#9fd0d6", X(x) + C * (.1 + q * .45), Y(y) + C * (.15 + hash(y, x, 433) * .7), C * (.12 + s * .22), u, s * .55); }
    for (const [x, y] of spots.altar.filter(on)) { const k = (Math.sin(t * 1.3) + 1) / 2, a = X(x) + C / 2, b = Y(y) + C / 2; for (const r of [1.5, 1, .6]) for (let d = -r * C; d < r * C; d += u * 2) { const m = Math.sqrt(r * r * C * C - d * d); px("#74d0c4", a - m, b + d, m * 2, u * 2, .025 + k * .035); } }
    for (const [x, y] of spots.fire.filter(on)) {
      const a = X(x) + C / 2, b = Y(y) + C * .52, f = Math.floor(t * 8) % 4, h = [7, 8, 6, 8][f], q = (c, i, j, w, z) => px(c, a + i * u, b + j * u, w * u, z * u), R = [2.1, 1.4, .8]; for (const r of R) for (let d = -r * C; d < r * C; d += u * 2) { const m = Math.sqrt(r * r * C * C - d * d); px("#ffb347", a - m, b + d, m * 2, u * 2, .045 + (f % 2) * .008); }
      q("#d8541c", -4, -h + 3, 8, h); q("#d8541c", f < 2 ? -3 : 1, -h, 2, 4); q("#ff9a2a", -3, -h + 4, 6, h - 2); q("#ff9a2a", f < 2 ? 0 : -2, -h + 1, 2, 4); q("#ffe58a", -1, -h + 6, 3, h - 5); const s = (t * 1.3) % 1; px("#ffb347", a + Math.sin(t * 5) * C * .15, b - C * (.35 + s * .8), u, u, 1 - s);
    }
    for (const c of flues.filter(on)) for (let i = 0; i < 5; i++) { const q = (t * .16 + i / 5) % 1, s = C * (.1 + q * .26); px("#cfc8bb", X(c[0]) + C * (q * .9 + Math.sin(t * .8 + i * 2) * .07) - s / 2, Y(c[1]) - C * q * 2.1 - s / 2, s, s, Math.sin(Math.min(1, q * 5) * 1.57) * (1 - q) * .42); }
    for (const [x, y] of spots.hive.filter(on)) for (let i = 0; i < 2; i++) { const v = hash(x, y, 434 + i) * 6.3, a = X(x) + C * (.5 + Math.cos(t * (1.6 + i * .7) + v) * .55), b = Y(y) + C * (.45 + Math.sin(t * (2.3 - i * .5) + v) * .42); px("#1a110a", a - u, b, u * 3, u * 2); px("#f0b22a", a, b, u, u * 2); px("#e8f0f4", a, b - u, u * 2, u, .7); }
    g.globalAlpha = 1;
  }

  // Цвет клетки на карте издалека.
  const TINT = { e: "#7d6845", s: "#c2a86e", a: "#2f5a68", p: "#8a6a42", b: "#5b5a2c", o: "#77706a" }, LUMP = { water: "#2f5a68", reeds: "#5f7040", boat: "#8a6238", fence: "#8a6238", hay: "#dcb95f", well: "#857f74", crate: "#8a6238", barrel: "#7a4f2a", scarecrow: "#a87f36", menhir: "#a39c90", altar: "#74d0c4", tent: "#7a5a3a", fire: "#ff9a2a", totem: "#e6dcc0", stake: "#7a5230", cart: "#8a6238", wheel: "#7a5230", ruin: "#8a8277", rubble: "#767066", boulder: "#8f8a80", stones: "#857f74", rock: "#5f594f", hive: "#cf9f45" };
  const tint = (x, y) => { const t = thing(x, y); if (t === "house") return bigs.find(b => b.kind === "roof" && x >= b.x && y >= b.y && x < b.x + b.o[0] && y < b.y + b.o[1]).o[3]; return t ? LUMP[t] : TINT[soil(x, y)]; };                 // без своего цвета — undefined
  window.Sights = { PLAN, SOIL, LOW, soil, thing, look, covers: (x, y) => cells.has(key(x, y)), near, tint, fence, paint, alive, dens: PLAN.filter(s => s.den).map(s => ({ x: s.at[0] + s.den[0], y: s.at[1] + s.den[1], kind: s.den[2] })) };
})();
