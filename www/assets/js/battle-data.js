/* Тактический бой: статические данные (местность, статусы, монстры 1 этажа, расы).
   Грузится только при включённом тактическом бое. См. docs/battle.md. */
(function () {
  const Battle = (window.Battle = window.Battle || {});
  const D = (Battle.D = {});

  /* ---------- типы урона ---------- */
  D.DT = { earth: "земля", pierce: "колющий", slash: "рубящий", bludgeon: "дробящий", fire: "огонь", cold: "холод", poison: "яд", thunder: "звук",
    lightning: "молния", necrotic: "некротический", psychic: "психический", radiant: "излучение", force: "силовой", acid: "кислота", arcane: "магический" };
  D.DT_FROM_RU = { "колющий": "pierce", "рубящий": "slash", "дробящий": "bludgeon", "огонь": "fire", "огнём": "fire", "холодом": "cold", "холод": "cold",
    "ядом": "poison", "звуком": "thunder", "молнией": "lightning", "некротический": "necrotic", "психический": "psychic", "магический": "arcane" };
  D.DT_ICON = { pierce: "➶", slash: "⚔", bludgeon: "🔨", fire: "🔥", cold: "❄", poison: "☠", thunder: "♫", lightning: "ϟ", necrotic: "☾", psychic: "✺", arcane: "✦" };

  /* ---------- местность ---------- */
  // Рисунки клеток (viewBox 0 0 100 100; перерисованы 22.12.2026, прежние — app/art-src/textures-backup-2026-12-22). obstacle — непроходима и даёт укрытие линиям, проходящим через неё.
  // Общие градиенты материалов лежат один раз в скрытом <svg id="bt-defs"> (ставит battle-ui.js): свет сверху слева, тень снизу справа.
  const lg = (id, a, b, c, d = "x2=\".55\" y2=\"1\"") => `<linearGradient id="tg-${id}" x1="0" y1="0" ${d}><stop offset="0" stop-color="${a}"/><stop offset=".48" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const rg = (id, a, b, c) => `<radialGradient id="tg-${id}" cx=".36" cy=".26" r=".85"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`, DOWN = "x2=\"0\" y2=\"1\"", SIDE = "x2=\"1\" y2=\"0\"";
  D.TER_DEFS = `<radialGradient id="tg-sh"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".6" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`
    + `<radialGradient id="tg-glow"><stop offset="0" stop-color="#ffb347" stop-opacity=".6"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></radialGradient><radialGradient id="tg-cglow"><stop offset="0" stop-color="#7fe9f7" stop-opacity=".55"/><stop offset="1" stop-color="#36b6d0" stop-opacity="0"/></radialGradient>`
    + `<radialGradient id="tg-fog"><stop offset="0" stop-color="#e4e8ef" stop-opacity=".5"/><stop offset=".45" stop-color="#cfd5df" stop-opacity=".3"/><stop offset="1" stop-color="#c0c7d2" stop-opacity="0"/></radialGradient>`
    + rg("stone", "#b4babd", "#7b8286", "#3d4347") + lg("stoneT", "#c9cecf", "#9aa1a4", "#737a7e") + rg("warm", "#bcb096", "#877c67", "#463e32") + lg("vio", "#a9a4b6", "#77728a", "#3e3a4e") + lg("vioD", "#7d7890", "#565167", "#2f2b3b")
    + lg("wood", "#b98a55", "#855c33", "#4a2f18", DOWN) + lg("post", "#b08452", "#7d5630", "#432a15", SIDE) + lg("plank", "#a97a48", "#81582f", "#573819") + lg("woodD", "#7b573a", "#573a24", "#2f1e11", DOWN) + rg("end", "#dcb67e", "#b98b52", "#7d5830")
    + rg("leaf", "#8fbf5e", "#4c8a43", "#1f4a2a") + rg("leaf2", "#a5cc6a", "#5f9a48", "#2a5a2f") + rg("leafD", "#4f8a48", "#2b5d34", "#143420") + rg("moss", "#93b35c", "#5b7f3a", "#33502a") + lg("cloth", "#d0a870", "#9a7142", "#5c3f21") + lg("clothD", "#8a6238", "#64442a", "#3c2716")
    + lg("iron", "#e6ebec", "#98a2a8", "#4e575e") + lg("gold", "#fff0b0", "#dba93e", "#8a5c1a") + lg("crys", "#e4fcff", "#6fd2e2", "#1f7f96", DOWN) + lg("crysD", "#a8ecf4", "#3ba5ba", "#145a6e", DOWN) + lg("bone", "#fbf5e2", "#ddd2b6", "#a29478") + lg("red", "#d65a40", "#a3301f", "#5c1610")
    + lg("fire", "#fff3b0", "#ffb03a", "#e8541a", DOWN) + lg("hill", "#b7a872", "#87784b", "#4f4527") + lg("straw", "#f3dd94", "#cda850", "#8a6a2a", DOWN) + rg("capV", "#c3a8f2", "#7d5fca", "#432f7e") + rg("capT", "#a6f2e2", "#3fae9c", "#1b5f58") + rg("capR", "#f2a0ae", "#c4566e", "#73283c") + lg("stem", "#f0efe0", "#cbcfb9", "#8d9280", SIDE);
  const g = n => `fill="url(#tg-${n})"`, sh = (cx = 50, cy = 84, rx = 38, ry = 11) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${g("sh")}/>`;
  const P = (d, f, s = "", w = 2, o = "") => `<path d="${d}" ${f[0] === "#" ? `fill="${f}"` : f === "none" ? `fill="none"` : g(f)}${s ? ` stroke="${s}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"` : ""}${o ? " " + o : ""}/>`, LN = (d, s, w = 2, o = 1) => P(d, "none", s, w, o < 1 ? `opacity="${o}"` : "");
  const E = (x, y, a, b, f, s = "", w = 2, o = "") => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" ${f[0] === "#" ? `fill="${f}"` : g(f)}${s ? ` stroke="${s}" stroke-width="${w}"` : ""}${o ? " " + o : ""}/>`, RC = (x, y, w, h, f, s = "", sw = 2, r = 1.5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${f[0] === "#" ? `fill="${f}"` : g(f)}${s ? ` stroke="${s}" stroke-width="${sw}"` : ""}/>`;
  const blades = (list, c1, c2, w = 2.4) => LN(list.map(([x, y, dx, h]) => `M${x} ${y}q${dx * .2} ${-h * .6} ${dx} ${-h}`).join(""), c1, w) + LN(list.filter((_, i) => i % 2).map(([x, y, dx, h]) => `M${x + .8} ${y - 1}q${dx * .2} ${-h * .55} ${dx} ${-h * .9}`).join(""), c2, w * .5);
  const turf = (y = 86, c1 = "#3f6a30", c2 = "#7ea552") => blades([[14, y, -4, 10], [19, y + 1, 1, 13], [24, y, 4, 9], [74, y, -3, 9], [79, y + 1, 2, 13], [85, y, 5, 10]], c1, c2);
  const rockA = sh(50, 82, 44, 12) + P("M10 74Q8 54 24 44Q34 26 56 26Q80 28 88 50Q96 66 88 77Q74 86 48 85Q18 85 10 74Z", "stone", "#23282b", 2.2) + P("M24 44Q34 26 56 26Q70 27 79 37Q66 44 54 42Q40 42 24 44Z", "stoneT", "", 0, 'opacity=".8"') + LN("M54 42L50 58L58 70M50 58L36 64", "#383f43", 2, .75) + LN("M56 43L52 58L60 69", "#d6dcdd", 1, .4) + LN("M27 42Q38 29 56 28.5", "#eef2f1", 1.8, .65) + P("M12 74Q18 64 30 69Q38 73 44 80Q30 86 18 80Z", "moss", "", 0, 'opacity=".9"') + turf(85);
  const rockB = sh(50, 83, 44, 11) + P("M8 80L14 56L30 42L44 52L50 80Z", "stone", "#23282b", 2.2) + P("M40 82L44 44L62 22L82 36L92 66L88 82Z", "stone", "#23282b", 2.2) + P("M44 44L62 22L82 36L66 48Z", "stoneT", "", 0, 'opacity=".85"') + LN("M66 48L64 66L70 81M64 66L52 72", "#383f43", 2, .7) + LN("M16 56L30 44M46 43L62 24", "#eef2f1", 1.8, .6) + E(70, 82, 9, 4, "moss") + E(20, 81, 8, 4, "stone", "#23282b", 1.6) + turf(86);
  const treeA = sh(50, 85, 34, 10) + P("M43 86Q46 70 43 54H57Q54 70 58 86Q50 90 43 86Z", "post", "#26170a", 2) + LN("M47 84Q49 70 47 58M52 82Q51 70 53 60", "#3a2412", 1.4, .6) + E(29, 50, 20, 17, "leafD", "#12301c", 2) + E(71, 48, 20, 18, "leafD", "#12301c", 2) + E(50, 56, 22, 14, "leafD") + E(50, 32, 27, 23, "leaf", "#173a20", 2) + E(33, 44, 15, 12, "leaf") + E(65, 42, 14, 11, "leaf") + E(44, 25, 13, 9, "leaf2", "", 0, 'opacity=".75"') + `<g fill="#b9dc7c" opacity=".7"><circle cx="36" cy="20" r="2"/><circle cx="48" cy="15" r="2.2"/><circle cx="58" cy="24" r="1.8"/><circle cx="28" cy="37" r="1.8"/><circle cx="64" cy="35" r="1.7"/><circle cx="46" cy="38" r="1.7"/></g>` + `<g fill="#0f2a18" opacity=".45"><circle cx="70" cy="56" r="2.4"/><circle cx="58" cy="58" r="2.2"/><circle cx="34" cy="58" r="2.2"/><circle cx="78" cy="46" r="2"/></g>`;
  const pine = (x, y, s) => P(`M${x - 3 * s} ${y}h${6 * s}v${-14 * s}h${-6 * s}Z`, "post", "#26170a", 1.6) + [[0, 17], [13, 14], [26, 11]].map(([d, w]) => P(`M${x} ${y - (38 + d) * s}L${x + w * s} ${y - (10 + d) * s}Q${x + w * .5 * s} ${y - (13 + d) * s} ${x} ${y - (8 + d) * s}Q${x - w * .5 * s} ${y - (13 + d) * s} ${x - w * s} ${y - (10 + d) * s}Z`, "leafD", "#0f2a18", 1.8)).join("") + LN(`M${x - 3 * s} ${y - 58 * s}L${x - 7 * s} ${y - 42 * s}M${x - 4 * s} ${y - 42 * s}L${x - 10 * s} ${y - 28 * s}M${x - 5 * s} ${y - 28 * s}L${x - 13 * s} ${y - 14 * s}`, "#8fbf6a", 1.8, .55);
  const treeB = sh(50, 86, 36, 9) + pine(70, 82, 1) + pine(36, 88, 1.28);
  const berries = l => l.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#c23a2c" stroke="#5c1610" stroke-width="1"/><circle cx="${x - 1}" cy="${y - 1}" r="1" fill="#ffb9a4"/>`).join("");
  const bushA = sh(50, 82, 42, 12) + E(27, 64, 21, 18, "leafD", "#14331e", 2) + E(73, 63, 21, 19, "leafD", "#14331e", 2) + E(50, 52, 27, 25, "leaf", "#173a20", 2) + E(38, 66, 17, 14, "leaf") + E(64, 68, 16, 12, "leaf") + E(43, 41, 14, 9, "leaf2", "", 0, 'opacity=".8"') + LN("M32 56q3 -4 7 -3M56 60q4 -3 8 -1M46 72q4 -4 8 -2M22 62q3 -4 7 -2M70 54q3 -3 7 -1", "#b9dc7c", 1.8, .6) + berries([[34, 48], [60, 44], [50, 62], [74, 66], [26, 70]]);
  const bushB = sh(50, 82, 42, 11) + E(34, 60, 25, 22, "leaf", "#173a20", 2) + E(69, 64, 23, 18, "leafD", "#14331e", 2) + E(56, 70, 18, 13, "leaf") + E(28, 50, 13, 9, "leaf2", "", 0, 'opacity=".8"') + LN("M22 60q4 -4 8 -2M40 52q3 -4 7 -2M60 58q4 -3 8 -1M44 70q4 -4 8 -2M74 68q3 -3 6 -1", "#b9dc7c", 1.8, .6) + `<g fill="#f2efe4"><circle cx="38" cy="44" r="2.6"/><circle cx="20" cy="56" r="2.4"/><circle cx="50" cy="60" r="2.6"/><circle cx="72" cy="56" r="2.4"/><circle cx="62" cy="72" r="2.4"/></g><g fill="#e2b13c"><circle cx="38" cy="44" r="1"/><circle cx="20" cy="56" r="1"/><circle cx="50" cy="60" r="1"/><circle cx="72" cy="56" r="1"/><circle cx="62" cy="72" r="1"/></g>`;
  const cry = (x, y, w, h, t = .28) => P(`M${x} ${y - h}L${x - w / 2} ${y - h * (1 - t)}L${x - w * .42} ${y}H${x - w * .06}Z`, "crys", "#12566a", 1.8) + P(`M${x} ${y - h}L${x + w / 2} ${y - h * (1 - t)}L${x + w * .42} ${y}H${x - w * .06}Z`, "crysD", "#12566a", 1.8) + LN(`M${x - w * .24} ${y - h * (1 - t) + 2}L${x - w * .22} ${y - h * .2}`, "#fff", 1.8, .75);
  const flameP = (x, y, s, c = "") => `<path class="fl${c}" d="M${x} ${y - 34 * s}C${x + 5 * s} ${y - 20 * s} ${x + 17 * s} ${y - 14 * s} ${x + 14 * s} ${y - 2 * s}C${x + 12 * s} ${y + 7 * s} ${x - 12 * s} ${y + 7 * s} ${x - 14 * s} ${y - 2 * s}C${x - 16 * s} ${y - 12 * s} ${x - 6 * s} ${y - 14 * s} ${x} ${y - 34 * s}Z" `;
  const stoneSlab = (t, w = 48) => P(`M${50 - w / 2} 85V${44}Q${50 - w / 2} 16 50 16Q${50 + w / 2} 16 ${50 + w / 2} 44V85Z`, "vio", "#25222f", 2.2, t) ;
  D.SVG = {
    dynamite: sh(50, 86, 42, 10) + RC(16, 40, 68, 44, "plank", "#2e1c0c", 2.4) + LN("M16 54H84M16 69H84", "#3f2712", 2, .8) + RC(16, 40, 7, 44, "post", "#2e1c0c", 1.6) + RC(77, 40, 7, 44, "post", "#2e1c0c", 1.6) + [32, 43, 54].map((x, i) => RC(x, 18 + i % 2 * 4, 9, 24, "red", "#4a120c", 1.8, 3) + LN(`M${x + 2.6} ${22 + i % 2 * 4}V38`, "#f2a08a", 1.6, .7)).join("") + LN("M47 22Q50 8 62 10", "#cbbf9f", 2) + `<circle cx="63" cy="10" r="4" fill="#ffb347"/><circle cx="63" cy="10" r="1.8" fill="#fff3c0"/><text x="50" y="68" text-anchor="middle" font-size="16" font-weight="700" font-family="sans-serif" fill="#f0dcae">TNT</text>`,
    torchstand: sh(50, 87, 26, 8) + P("M34 88L47 80V38H53V80L66 88L60 90L50 84L40 90Z", "iron", "#23282d", 1.8) + P("M41 38H59L56 24H44Z", "woodD", "#1a100a", 2) + LN("M43 33H57M44 28H56", "#8a6a48", 1.4, .7) + LN("M48 22C45 15 53 13 50 6", "#a9a9a9", 2, .55),
    quicksand: "", puddle: "", deep: "", mire: "", mud: "", moss: "",          // пятна рисует D.pool ниже: соседние клетки сливаются в одно
    // жаровни (brazier, brazierLit, bigBrazier, bigBrazierOut) — картинки assets/field/*.svg, ставит battle-ess2.js
    rock: rockA, tree: treeA, bush: bushA,
    tent: sh(50, 85, 46, 11) + LN("M50 18L44 5M50 18L57 6", "#6d4a28", 3.4) + P("M7 85L50 15L93 85Z", "cloth", "#2f1d0c", 2.4) + P("M50 15L93 85H50Z", "clothD", "", 0, 'opacity=".55"') + LN("M50 16L30 85M50 16L73 85", "#5a3d20", 1.6, .55) + P("M34 85L49 40L66 85Z", "#170d06", "#2f1d0c", 2) + P("M34 85L49 40L43 85Z", "cloth", "#2f1d0c", 1.6) + LN("M10 82L49 18", "#f0d8a8", 2, .6) + LN("M20 66l9 4M75 60l-9 5M80 70l-10 3", "#4a3018", 2, .7) + LN("M50 24L62 20", "#a3301f", 3),
    crate: sh(50, 87, 46, 10) + RC(47, 20, 40, 36, "plank", "#2e1c0c", 2.2) + LN("M47 32H87M47 44H87", "#3f2712", 1.8, .75) + RC(47, 20, 6, 36, "post", "#2e1c0c", 1.4) + RC(81, 20, 6, 36, "post", "#2e1c0c", 1.4) + LN("M54 22H80", "#e2b57e", 1.6, .6) + RC(8, 46, 46, 41, "plank", "#2e1c0c", 2.2) + LN("M8 59H54M8 73H54", "#3f2712", 1.8, .75) + P("M12 82L45 49L51 53L18 86Z", "wood", "#2e1c0c", 1.6) + RC(8, 46, 46, 6, "wood", "#2e1c0c", 1.6) + RC(8, 81, 46, 6, "wood", "#2e1c0c", 1.6) + RC(58, 58, 32, 29, "plank", "#2e1c0c", 2) + LN("M58 68H90M58 78H90", "#3f2712", 1.6, .75) + LN("M60 60H88", "#e2b57e", 1.6, .6) + `<g fill="#2b2f33"><circle cx="12" cy="49" r="1.4"/><circle cx="50" cy="49" r="1.4"/><circle cx="12" cy="84" r="1.4"/><circle cx="50" cy="84" r="1.4"/></g>`,
    grave: sh(50, 87, 38, 10) + RC(20, 78, 60, 10, "vioD", "#25222f", 2, 2) + stoneSlab("") + LN("M28 80V45Q28 20 50 19", "#e2deec", 2, .55) + LN("M50 32V63M38 43H62", "#2f2b3b", 6) + LN("M51.5 33V63M39 44.5H62", "#bdb8cc", 1.4, .5) + LN("M67 24L62 34L67 42", "#2f2b3b", 1.8, .7) + P("M18 88Q28 74 42 82Q56 88 62 81Q74 76 84 88Z", "moss", "", 0, 'opacity=".9"') + turf(88),
    crystal: E(50, 58, 50, 40, "cglow") + sh(50, 85, 38, 9) + cry(74, 84, 20, 42) + cry(25, 85, 19, 52) + cry(49, 88, 28, 80) + cry(63, 89, 13, 26, .4) + cry(35, 90, 12, 20, .4),
    thorns: sh(50, 85, 44, 9) + LN("M12 86Q14 48 36 26M28 88Q32 50 52 16M48 88Q48 46 66 14M66 88Q66 52 84 26M84 86Q82 62 94 42M20 88Q40 62 70 58M34 86Q58 72 88 76", "#2a1b0e", 7) + LN("M12 86Q14 48 36 26M28 88Q32 50 52 16M48 88Q48 46 66 14M66 88Q66 52 84 26M84 86Q82 62 94 42M20 88Q40 62 70 58M34 86Q58 72 88 76", "#74532f", 4) + LN("M11 80Q14 48 35 27M27 82Q32 48 51 18M47 80Q47 46 65 16M65 80Q66 50 83 28", "#b08a58", 1.2, .7) + LN("M17 60l-9 -4M24 44l-9 -7M33 58l9 -6M39 38l-9 -8M49 52l-10 -3M56 32l-9 -7M56 32l8 3M67 60l9 -5M74 42l-8 -6M77 40l8 2M85 60l-8 -5M52 64l3 -9M60 74l4 -8", "#d8c49a", 2.2) + E(30, 34, 7, 3.6, "leafD", "", 0, 'transform="rotate(-38 30 34)"') + E(60, 24, 7, 3.6, "leafD", "", 0, 'transform="rotate(24 60 24)"') + E(46, 56, 6.5, 3.4, "leaf", "", 0, 'transform="rotate(-12 46 56)"') + E(80, 54, 6.5, 3.4, "leaf", "", 0, 'transform="rotate(32 80 54)"') + berries([[42, 30], [70, 66], [22, 68]]),
    shrooms: sh(50, 86, 44, 9) + P("M24 84Q27 68 25 54H37Q35 70 38 84Q31 88 24 84Z", "stem", "#4b5046", 1.8) + P("M8 58Q12 26 31 24Q50 26 53 58Q31 66 8 58Z", "capV", "#2f205a", 2) + P("M58 84Q61 62 58 44H72Q70 64 74 84Q66 88 58 84Z", "stem", "#4b5046", 1.8) + P("M38 50Q42 10 65 8Q88 10 92 50Q65 60 38 50Z", "capT", "#143f3a", 2) + LN("M44 52Q65 58 86 52", "#0f3a36", 2, .5) + E(54, 32, 4.4, 3.4, "#dcfff6") + E(68, 20, 3.8, 3, "#dcfff6") + E(78, 36, 3.6, 3, "#dcfff6") + E(66, 40, 2.6, 2, "#dcfff6") + E(22, 42, 3.8, 3, "#e9deff") + E(36, 36, 3, 2.4, "#e9deff") + E(38, 50, 2.8, 2.2, "#e9deff") + P("M82 86Q84 78 83 72H89Q88 80 91 86Z", "stem", "#4b5046", 1.6) + P("M73 74Q76 58 86 58Q97 58 99 74Q86 79 73 74Z", "capR", "#4f1a2a", 1.8) + turf(88),
    bones: sh(50, 80, 42, 11) + LN("M14 76L54 54M30 44L78 66M24 84L70 76", "#5e543f", 9) + LN("M14 76L54 54M30 44L78 66M24 84L70 76", "#ddd2b6", 6) + LN("M15 74.4L53 53M31 42.6L77 63.6M25 82.6L69 74.6", "#fbf5e2", 1.8, .8) + `<g fill="#e8dfc6" stroke="#5e543f" stroke-width="1.4"><circle cx="11" cy="74" r="4.4"/><circle cx="14" cy="80" r="4.4"/><circle cx="27" cy="40" r="4.2"/><circle cx="25" cy="46" r="4.2"/><circle cx="81" cy="64" r="4.2"/><circle cx="78" cy="70" r="4.2"/><circle cx="73" cy="73" r="3.8"/><circle cx="73" cy="79" r="3.8"/></g>` + P("M46 34Q46 16 64 15Q83 16 83 35Q83 45 77 48V56H54V48Q46 45 46 34Z", "bone", "#4c4333", 2) + E(57, 36, 5, 5.6, "#1c1713") + E(72, 36, 5, 5.6, "#1c1713") + P("M64.5 42L61.5 47.5H67.5Z", "#1c1713") + LN("M59 50V55M64.5 50V55M70 50V55", "#6e624b", 1.6) + LN("M50 28Q54 19 63 18.5", "#fff", 1.8, .8),
    stakes: sh(50, 86, 44, 9) + [[14, 40, -7], [34, 28, -2], [54, 22, 2], [74, 34, 7]].map(([x, h, d]) => P(`M${x} 88L${x + 5 + d} ${h}L${x + 13} 88Z`, "post", "#2a190b", 2) + P(`M${x + 5 + d} ${h}l-2.6 13h6Z`, "#ecd2a0", "", 0, 'opacity=".9"')).join("") + LN("M8 74Q50 66 94 74", "#8d7a4a", 4) + LN("M8 73Q50 65 94 73", "#d6c68c", 1.4, .8) + turf(89),
    fire: E(50, 54, 50, 44, "glow") + E(50, 80, 36, 11, "#17110d", "", 0, 'opacity=".85"') + LN("M26 84L70 68M32 68L76 84", "#26160a", 10) + LN("M26 84L70 68M32 68L76 84", "#74502c", 6) + LN("M27 82L69 66.6", "#b8875a", 1.6, .7) + flameP(50, 68, 1.36) + `${g("fire")} stroke="#a83a10" stroke-width="1.4"/>` + flameP(50, 70, .74, "2") + `fill="#ffe27a"/>` + flameP(50, 71, .38, "2") + `fill="#fffbe0"/>` + [[17, 80, 7], [31, 88, 7.4], [50, 91, 7], [69, 88, 7.4], [83, 80, 7]].map(([x, y, r]) => E(x, y, r, r * .78, "stone", "#1f2427", 1.6)).join(""),
    banner: sh(50, 90, 24, 7) + P("M44 91L46 8H51L52 91Z", "post", "#26170a", 1.8) + `<circle cx="48.5" cy="7" r="4.4" ${g("gold")} stroke="#5a3a0a" stroke-width="1.6"/>` + P("M51 13Q66 9 74 14T92 13L85 30L92 47Q80 51 72 46T51 48Z", "red", "#3a0d08", 2) + P("M51 13Q66 9 74 14T92 13L91 17Q80 20 72 18T51 18Z", "#f2a08a", "", 0, 'opacity=".45"') + `<g transform="translate(69 31)" fill="none" stroke="#f0cf74" stroke-width="2.2" stroke-linecap="round"><circle r="6.4"/><path d="M0 -10V-6M0 6V10M-10 0H-6M6 0H10M-3 0H3M0 -3V3"/></g>`,
    shields: sh(50, 88, 50, 9) + [4, 35, 66].map((x, i) => P(`M${x} 22Q${x + 15} 16 ${x + 30} 22V56Q${x + 28} 78 ${x + 15} 88Q${x + 2} 78 ${x} 56Z`, "plank", "#1f2429", 2.6) + P(`M${x} 22Q${x + 15} 16 ${x + 30} 22V56Q${x + 28} 78 ${x + 15} 88Q${x + 2} 78 ${x} 56Z M${x + 5} 27V55Q${x + 7} 72 ${x + 15} 80Q${x + 23} 72 ${x + 25} 55V27Q${x + 15} 22 ${x + 5} 27Z`, "iron", "#1f2429", 1.2, 'fill-rule="evenodd"') + LN(`M${x + 11} 27V74M${x + 19} 27V74`, "#3f2712", 1.4, .7) + `<circle cx="${x + 15}" cy="50" r="6.6" ${g("iron")} stroke="#1f2429" stroke-width="1.8"/><circle cx="${x + 13}" cy="48" r="1.8" fill="#fff" opacity=".8"/>`).join(""),
    fog: E(28, 60, 56, 34, "fog") + E(70, 44, 58, 36, "fog") + E(52, 74, 60, 28, "fog") + LN("M12 50Q28 42 44 50T76 48M26 70Q42 63 58 70T90 67", "#f4f6fa", 2.2, .2),
    trap: E(50, 68, 44, 18, "#17100a", "", 0, 'opacity=".75"') + P("M8 66Q50 86 92 66Q92 82 50 86Q8 82 8 66Z", "iron", "#23282d", 2) + P("M10 68L18 40L28 73L38 40L46 77L54 40L62 77L70 40L78 72L84 42L91 67Q50 86 10 68Z", "iron", "#23282d", 2) + LN("M18 44L22 60M38 44L41 62M54 44L56 62M70 44L72 60", "#fff", 1.4, .7) + `<circle cx="50" cy="76" r="4.4" ${g("gold")} stroke="#3a2a0a" stroke-width="1.6"/>`,
    palisade: sh(50, 89, 52, 9) + [1, 21, 41, 61, 81].map((x, i) => P(`M${x} 90V${27 + (i % 2) * 7}L${x + 9} ${9 + (i % 2) * 7}L${x + 18} ${27 + (i % 2) * 7}V90Z`, "post", "#26170a", 2.2) + P(`M${x + 1.4} ${27 + (i % 2) * 7}L${x + 9} ${11 + (i % 2) * 7}L${x + 16.6} ${27 + (i % 2) * 7}Q${x + 9} ${31 + (i % 2) * 7} ${x + 1.4} ${27 + (i % 2) * 7}Z`, "#dcb67e", "", 0, 'opacity=".75"') + LN(`M${x + 6} ${40 + i * 3 % 7}V${66 + i * 5 % 9}M${x + 12} ${48 + i * 4 % 9}V84`, "#3a2412", 1.4, .55)).join("") + RC(-2, 44, 104, 7, "wood", "#26170a", 1.8, 2) + RC(-2, 70, 104, 7, "wood", "#26170a", 1.8, 2) + [10, 30, 50, 70, 90].map(x => LN(`M${x - 5} 43l10 9M${x + 5} 43l-10 9M${x - 5} 69l10 9M${x + 5} 69l-10 9`, "#d6c68c", 1.8, .85)).join("") + turf(91),
    deadfall: sh(50, 87, 50, 11) + LN("M18 60L84 22", "#1f130a", 17) + LN("M18 60L84 22", "#5f4329", 13) + LN("M17 56L82 18.6", "#a07a50", 2, .7) + LN("M12 42L90 80", "#1f130a", 19) + LN("M12 42L90 80", "#74522f", 15) + LN("M14 38L90 75", "#c09462", 2.2, .7) + LN("M24 50l14 7M46 58l16 8M66 69l12 6", "#3f2712", 1.8, .7) + LN("M8 82L82 50", "#1f130a", 18) + LN("M8 82L82 50", "#64462a", 14) + LN("M9 78L80 47", "#ab845a", 2, .7) + LN("M24 76l14 -6M48 66l14 -6", "#38230f", 1.8, .7) + E(90, 80, 7, 8.6, "end", "#1f130a", 1.8) + LN("M90 76a4 5 0 1 0 .2 0", "#7d5830", 1.4, .8) + E(83, 21, 6, 7.4, "end", "#1f130a", 1.8) + LN("M60 34L68 12M38 71L30 92M66 18l9 -4", "#5f4329", 4) + E(30, 54, 10, 4.6, "moss", "", 0, 'transform="rotate(24 30 54)"') + E(56, 62, 9, 4.4, "moss", "", 0, 'transform="rotate(-22 56 62)"') + turf(92),
    cryptwall: sh(50, 89, 52, 9) + P("M-2 90V32L10 25L24 31L36 21L52 29L66 19L82 27L102 22V90Z", "vioD", "#1f1c29", 2.2) + [[-2, 34, 26, 16], [26, 32, 32, 16], [60, 30, 26, 18], [88, 30, 16, 18], [-2, 52, 14, 17], [14, 51, 30, 18], [46, 50, 26, 19], [74, 50, 30, 19], [-2, 71, 28, 18], [28, 71, 26, 18], [56, 71, 30, 18], [88, 71, 16, 18]].map(([x, y, w, h], i) => RC(x, y, w, h, i % 3 === 1 ? "vioD" : "vio", "#2a2636", 1.4, 2.4) + LN(`M${x + 2.5} ${y + 2.6}H${x + w - 3}`, "#dcd7e8", 1.2, .45)).join("") + LN("M40 34L36 42L42 48M70 74L76 80L72 88", "#221e2c", 1.8, .8) + P("M-2 90Q6 74 18 82Q28 90 40 84V90Z", "moss", "", 0, 'opacity=".9"') + P("M64 90Q74 78 86 84Q96 86 102 78V90Z", "moss", "", 0, 'opacity=".9"') + LN("M12 30Q10 42 15 50M14 38l5 2M12 44l-5 2", "#5b7f3a", 2.4, .9),
    cliff: sh(50, 89, 52, 10) + P("M-1 90L6 44L20 18L34 28L50 5L68 20L86 10L101 90Z", "stone", "#22272a", 2.4) + P("M20 18L34 28L32 60L22 90H-1L6 44Z", "stoneT", "", 0, 'opacity=".5"') + P("M50 5L68 20L62 54L52 48L46 24Z", "stoneT", "", 0, 'opacity=".7"') + P("M86 10L101 90H82L78 48Z", "#2b3034", "", 0, 'opacity=".45"') + LN("M34 28L32 58L40 90M50 5L46 24L52 48L62 54L58 90M68 20L62 54M86 10L78 48L82 90", "#30363a", 2, .75) + LN("M8 44L20 20M48 24L51 9M70 22L84 12", "#eef2f1", 2, .6) + LN("M10 62L24 66M66 66L76 62M42 72L54 76", "#30363a", 1.8, .6) + E(22, 86, 14, 5, "moss") + E(72, 88, 12, 4.4, "moss"),
    hill: sh(50, 78, 52, 18) + P("M1 78Q8 44 34 31Q52 22 70 32Q94 46 99 78Q50 96 1 78Z", "hill", "#3a321b", 2) + P("M22 42Q36 28 52 27Q70 28 80 42Q66 52 50 51Q34 51 22 42Z", "#d2c48c", "", 0, 'opacity=".5"') + LN("M8 74Q28 84 50 84T93 74M15 60Q34 70 52 69T87 60", "#4f4527", 2, .6) + LN("M9 72Q28 82 50 82T92 72M16 58Q34 68 52 67T86 58", "#e4d8a4", 1.2, .45) + blades([[26, 44, -4, 10], [31, 46, 1, 13], [36, 45, 4, 9], [66, 44, -3, 9], [71, 46, 3, 12], [14, 78, -4, 9], [19, 80, 2, 12], [82, 78, 4, 10]], "#5c6a2e", "#aebb62") + LN("M39 24L50 11L61 24", "#1d170a", 6, .55) + LN("M39 24L50 11L61 24", "#ffeeb4", 3.4),
    tomb: sh(50, 85, 44, 11) + `<g transform="rotate(-8 50 84)">${RC(24, 78, 54, 9, "vioD", "#25222f", 2, 2)}${stoneSlab("", 44)}${LN("M30 80V46Q30 21 50 20", "#e2deec", 1.8, .45)}${LN("M50 34V58M40 43H60", "#2f2b3b", 5)}${LN("M64 26L58 38L66 50L61 60", "#25222f", 2.2, .8)}</g>` + P("M10 90Q20 70 34 80Q44 86 52 78Q66 70 90 90Z", "moss", "", 0, 'opacity=".92"') + blades([[16, 88, -5, 20], [22, 89, 1, 26], [28, 88, 4, 18], [68, 88, -4, 20], [74, 89, 1, 28], [80, 88, 5, 21], [86, 88, 7, 15]], "#3f6a30", "#86ab58", 3),
    brush: sh(50, 87, 42, 8) + blades([[12, 88, -6, 40], [18, 89, 0, 50], [24, 88, 6, 44], [30, 89, -4, 58], [37, 88, 2, 64], [43, 89, 8, 52], [49, 88, -5, 60], [55, 89, 2, 70], [61, 88, 7, 58], [67, 89, -4, 54], [73, 88, 2, 62], [79, 89, 8, 48], [86, 88, 10, 38]], "#a08238", "#f0d888", 3.6) + `<g ${g("straw")}>${[[18, 38], [39, 23], [57, 18], [68, 30], [76, 26], [44, 28]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2.6" ry="7" transform="rotate(${(x - 48) / 3} ${x} ${y})"/>`).join("")}</g>`,
    log: sh(50, 82, 50, 11) + P("M10 50Q4 64 10 78H88V50Z", "wood", "#26170a", 2.2) + LN("M12 53H86", "#e2b57e", 1.8, .55) + LN("M20 60H54M62 58H80M16 68H40M48 70H82M28 75H70", "#3a2412", 1.8, .65) + E(88, 64, 8, 14, "end", "#26170a", 2) + `<g fill="none" stroke="#7d5830" stroke-width="1.4"><ellipse cx="88" cy="64" rx="5" ry="9.4"/><ellipse cx="88" cy="64" rx="2.4" ry="5"/></g>` + P("M34 52L30 34L38 36L43 52Z", "post", "#26170a", 1.8) + E(34, 35, 4.4, 2.6, "end", "#26170a", 1.4) + P("M46 52Q54 45 66 50Q74 46 80 53Q70 60 60 57Q52 60 46 52Z", "moss", "", 0, 'opacity=".95"') + P("M16 80Q15 72 22 71Q29 72 28 80Z", "capR", "#4f1a2a", 1.4) + turf(84),
    stalag: sh(50, 87, 40, 10) + P("M12 88Q20 66 26 40Q32 64 38 88Z", "vio", "#25222f", 2) + P("M62 88Q70 62 76 34Q84 64 90 88Z", "vio", "#25222f", 2) + P("M28 90Q42 52 49 8Q60 54 72 90Q50 96 28 90Z", "vio", "#25222f", 2.2) + LN("M48 16Q44 54 34 84M25 48Q22 70 17 84M75 42Q72 66 67 84", "#ece8f4", 1.8, .55) + LN("M40 60Q50 65 60 60M36 74Q50 80 66 74", "#25222f", 1.8, .45) + E(50, 92, 26, 4, "#25222f", "", 0, 'opacity=".4"'),
    web: LN("M4 6L96 94M96 6L4 94M50 0V100M0 50H100", "#dfe3ea", 1.3, .75) + [12, 23, 34, 45].map((r, k) => { const p = i => { const a = i * Math.PI / 4, q = r * (i % 2 ? 1.1 : 1); return [50 + Math.cos(a) * q, 50 + Math.sin(a) * q]; }; let d = ""; for (let i = 0; i < 8; i++) { const [x, y] = p(i), [u, v] = p(i + 1), a = (i + .5) * Math.PI / 4; d += `M${x.toFixed(1)} ${y.toFixed(1)}Q${(50 + Math.cos(a) * r * .8).toFixed(1)} ${(50 + Math.sin(a) * r * .8).toFixed(1)} ${u.toFixed(1)} ${v.toFixed(1)}`; } return LN(d, "#eef1f6", 1.5, .82 - k * .1); }).join("") + `<g fill="#fff"><circle cx="62" cy="40" r="1.6"/><circle cx="33" cy="62" r="1.5"/><circle cx="72" cy="70" r="1.5"/><circle cx="28" cy="27" r="1.4"/></g>`,
    rubble: sh(50, 80, 44, 12) + [[24, 72, 14, 10], [74, 72, 15, 11], [50, 62, 17, 13], [40, 80, 12, 8], [62, 82, 12, 7]].map(([x, y, a, b]) => P(`M${x - a} ${y + b * .6}L${x - a * .7} ${y - b * .6}L${x + a * .1} ${y - b}L${x + a} ${y - b * .1}L${x + a * .7} ${y + b}H${x - a * .5}Z`, "stone", "#23282b", 1.8) + LN(`M${x - a * .6} ${y - b * .55}L${x + a * .1} ${y - b * .85}`, "#eef2f1", 1.4, .55)).join("") + `<g fill="#6c747b" stroke="#23282b" stroke-width="1"><circle cx="14" cy="84" r="3"/><circle cx="88" cy="86" r="3"/><circle cx="52" cy="90" r="2.6"/></g>`,
    statue: sh(50, 89, 38, 9) + RC(22, 78, 56, 12, "stone", "#23282b", 2, 2) + RC(28, 70, 44, 9, "stoneT", "#23282b", 1.8, 2) + P("M34 70Q38 48 33 38Q42 30 50 31Q58 30 67 38Q62 48 66 70Z", "stone", "#23282b", 2) + P("M34 38L22 58L28 62L38 48Z", "stone", "#23282b", 1.8) + P("M66 38L78 58L72 62L62 48Z", "stone", "#23282b", 1.8) + E(50, 20, 10, 12, "stone", "#23282b", 2) + LN("M44 19h4M52 19h4M46 27h8M50 34V68M42 44L44 68M58 44L56 68", "#383f43", 1.6, .7) + LN("M37 68Q40 50 37 40M42 14Q45 9.6 50 9.6", "#eef2f1", 1.8, .6) + E(30, 88, 9, 4, "moss"),
  };
  // Варианты одного предмета: какой достанется клетке, решает её место — поле выглядит живее, но не прыгает между ходами
  D.SVG_ALT = { rock: [rockA, rockB], tree: [treeA, treeB], bush: [bushA, bushB] };
  // Пятна (вода, топь, грязь, мох, зыбучий песок): соседние клетки одного вида сливаются в одну лужу. nb(dx, dy) — такая же ли клетка рядом.
  const POOL = {
    puddle: { bank: "#4a4233", edge: "#1f4e66", fill: "#2f7391", in: "#4d97b3", wave: "#d8f2fb" }, deep: { bank: "#2c2a26", edge: "#0a1c2a", fill: "#123a55", in: "#1b5273", wave: "#7fbfdc" }, mire: { bank: "#2a2a18", edge: "#1a2614", fill: "#37502c", in: "#4c6a38", wave: "#a9c47c" },
    mud: { bank: "#3b2a18", edge: "#2c1e10", fill: "#5e4529", in: "#745838", wave: "#a88a60" }, moss: { bank: "#2c4322", edge: "#35542a", fill: "#547c3b", in: "#6d9a4a", wave: "#a6c96e" }, quicksand: { bank: "#7a6238", edge: "#6a5430", fill: "#b3955a", in: "#c9ad70", wave: "#7a6038" },
  };
  D.POOL = POOL;
  function poolPath(nb, m, q, top) {          // контур: у открытых сторон — отступ (сверху больше: вид чуть сбоку; top — вид строго сверху) и скругление, к соседям — вплотную
    const n = nb(0, -1), s = nb(0, 1), w = nb(-1, 0), e = nb(1, 0), o = -10, O = 110, L = m, M = 100 - m, U = m + (top ? 1 : 13), V = (top ? 99 : 95) - m, rx = 45 - m * .5, ry = (top ? 44 : 38) - m * .5, j = k => ((q >> (k * 3)) & 7) - 3;
    const c = (h, v, diag, X, Y, x0, y0, sx, sy, first) => {          // угол: h — есть сосед по горизонтали, v — по вертикали
      const A = !h && !v ? [[X, Y + sy * ry], [X, Y], [X + sx * rx, Y]] : !h ? [[X, y0]] : !v ? [[x0, Y]] : diag ? [[x0, y0]] : [[x0, Y], [X - sx * 2, Y], [X, Y], [X, Y - sy * 2], [X, y0]];
      return first ? A : A.reverse();
    };
    const P4 = [c(w, n, nb(-1, -1), L, U, o, o, 1, 1, true), c(e, n, nb(1, -1), M, U, O, o, -1, 1, false), c(e, s, nb(1, 1), M, V, O, O, -1, -1, true), c(w, s, nb(-1, 1), L, V, o, O, 1, -1, false)];
    let d = ""; const go = (x, y) => { d += `${d ? "L" : "M"}${x} ${y}`; }, qd = (a, b, x, y) => { d += `Q${a} ${b} ${x} ${y}`; };
    P4.forEach((A, i) => { const st = A[0], prev = i ? P4[i - 1] : null, side = [w, n, e, s][i];
      if (!prev) go(st[0], st[1]); else { const [px, py] = prev[prev.length - 1]; const cx = (px + st[0]) / 2, cy = (py + st[1]) / 2; if (side) go(st[0], st[1]); else qd(i % 2 ? cx : cx + j(i), i % 2 ? cy + j(i) : cy, st[0], st[1]); }
      if (A.length === 3) qd(A[1][0], A[1][1], A[2][0], A[2][1]); else if (A.length === 5) { go(A[1][0], A[1][1]); qd(A[2][0], A[2][1], A[3][0], A[3][1]); go(A[4][0], A[4][1]); } });
    return d + "Z";
  }
  D.poolPath = poolPath;
  D.pool = (t, x, y, nb) => {
    const c = POOL[t]; if (!c) return ""; const q = (h => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return (h ^ (h >>> 16)) >>> 0; })(x * 7919 + y * 104729 + 17), d = poolPath(nb, 6, q), R = (i, a, b) => a + (((q >> i) & 15) / 15) * (b - a), out = [];
    out.push(P(d, c.edge, c.bank, 10, 'opacity=".75"'), P(d, c.fill, c.edge, 4), `<path d="${poolPath(nb, 15, q)}" fill="${c.in}" opacity="${t === "deep" ? .5 : .55}"/>`);
    const x1 = R(0, 18, 32), y1 = R(4, 36, 46), x2 = R(8, 44, 58), y2 = R(12, 62, 72);
    if (t === "puddle" || t === "deep") out.push(LN(`M${x1} ${y1}q8 -5 16 0t16 0M${x2} ${y2}q7 -4 14 0t14 0`, c.wave, 2.2, t === "deep" ? .5 : .85), LN(`M${x1 + 26} ${y1 + 16}q5 -3 10 0t10 0`, c.wave, 1.6, .5), `<ellipse cx="${x2 + 14}" cy="${y1 - 2}" rx="7" ry="2.6" fill="#fff" opacity="${t === "deep" ? .16 : .34}"/>`);
    if (t === "mire") out.push([[x1, y2, 8], [x2 + 14, y1, 7], [x2, y2 + 6, 5.5]].map(([a, b, r]) => `<path d="M${a} ${b}L${a + r} ${b - r * .35}A${r} ${r * .62} 0 1 1 ${a + r} ${b + r * .3}Z" ${g("leaf")} stroke="#1f3a1c" stroke-width="1.2"/>`).join(""), `<g fill="none" stroke="${c.wave}" stroke-width="1.5" opacity=".8"><circle cx="${x2}" cy="${y1 + 12}" r="3.4"/><circle cx="${x2 + 7}" cy="${y1 + 16}" r="2"/><circle cx="${x1 + 14}" cy="${y1 + 2}" r="2.6"/></g>`, LN(`M${x1 + 4} ${y1 + 22}q8 -4 16 0`, c.wave, 1.8, .5));
    if (t === "mud") out.push(`<g fill="${c.edge}" opacity=".55"><ellipse cx="${x1 + 4}" cy="${y1 + 4}" rx="7" ry="4"/><ellipse cx="${x2 + 14}" cy="${y2 - 6}" rx="8" ry="4.4"/><ellipse cx="${x1 + 18}" cy="${y2 + 6}" rx="5" ry="3"/></g>`, LN(`M${x1 - 2} ${y1 + 9}q6 3 12 0M${x2 + 7} ${y2}q7 3 14 0M${x1 + 26} ${y1 - 2}q6 -3 12 0`, c.wave, 1.8, .7), `<ellipse cx="${x2}" cy="${y1 + 8}" rx="8" ry="2.6" fill="#fff" opacity=".12"/>`);
    if (t === "moss") out.push([[x1, y1, 13], [x2 + 12, y1 + 6, 12], [x1 + 16, y2, 14], [x2 + 16, y2 + 4, 10]].map(([a, b, r]) => E(a, b, r, r * .72, "moss")).join(""), blades([[x1 - 3, y1 + 4, -3, 9], [x1 + 2, y1 + 5, 2, 12], [x2 + 12, y1 + 10, -2, 10], [x2 + 17, y1 + 10, 3, 9], [x1 + 14, y2 + 5, -3, 11], [x1 + 19, y2 + 5, 3, 10]], "#3b5f2a", c.wave, 2));
    if (t === "quicksand") out.push(LN("M20 54Q24 28 52 28T82 54Q78 74 54 74T32 56Q34 42 52 42T68 55Q66 63 54 63T44 55", c.wave, 2.6, .65), LN("M22 53Q26 31 52 31M34 55Q38 45 52 45", "#f2e0ac", 1.6, .6), `<circle cx="54" cy="55" r="3" fill="#6a5430"/>`);
    return out.join("");
  };
  for (const t of Object.keys(POOL)) D.SVG[t] = D.pool(t, 1, 1, () => false);          // отдельная клетка — для подсказок и проверок
  Object.assign(D.SVG, {
    chest: sh(50, 85, 46, 10) + P("M12 46Q12 22 50 22Q88 22 88 46V50H12Z", "wood", "#2a190b", 2.2) + LN("M16 40Q20 26 50 25", "#f0cc94", 1.8, .55) + RC(12, 48, 76, 36, "plank", "#2a190b", 2.2, 3) + LN("M12 60H88M12 72H88", "#3f2712", 1.6, .7) + [24, 68].map(x => P(`M${x} 84V48Q${x} 30 ${x + 2} 25H${x + 7}Q${x + 8} 32 ${x + 8} 48V84Z`, "gold", "#4b300c", 1.6)).join("") + RC(12, 46, 76, 5, "gold", "#4b300c", 1.4, 1) + RC(42, 45, 16, 18, "gold", "#4b300c", 1.8, 3) + `<circle cx="50" cy="52" r="2.6" fill="#2a190b"/><path d="M50 53v5" stroke="#2a190b" stroke-width="2.4" stroke-linecap="round"/>`,
    chestopen: sh(50, 85, 46, 10) + P("M12 46L18 18Q50 6 82 18L88 46Z", "woodD", "#2a190b", 2.2) + P("M18 42L23 22Q50 12 77 22L82 42Z", "#1a0f07", "", 0, 'opacity=".75"') + RC(12, 46, 76, 38, "plank", "#2a190b", 2.2, 3) + RC(17, 45, 66, 9, "#140b05", "#2a190b", 1.4, 2) + LN("M12 64H88M12 74H88", "#3f2712", 1.6, .7) + [24, 68].map(x => RC(x, 54, 8, 30, "gold", "#4b300c", 1.6, 1)).join("") + RC(12, 53, 76, 5, "gold", "#4b300c", 1.4, 1),
    stash: sh(50, 84, 36, 9) + RC(22, 46, 56, 36, "vio", "#25222f", 2.2, 5) + P("M22 58V52Q22 42 32 42H68Q78 42 78 52V58Z", "vio", "#25222f", 2) + LN("M27 47Q30 45 36 45H64", "#eeeaf6", 1.8, .6) + LN("M22 58H78", "#25222f", 2) + LN("M33 42V82M67 42V82", "#3e3a4e", 4) + LN("M42 42Q42 34 50 34T58 42", "#5a4a36", 3.4) + RC(44, 54, 12, 13, "gold", "#4b300c", 1.6, 2.4) + `<circle cx="50" cy="60" r="1.8" fill="#2a190b"/>`,
    spearstuck: sh(50, 88, 22, 7) + P("M47 88L47.6 30H52.4L53 88Z", "post", "#26170a", 1.6) + P("M50 4L58 24L52 32H48L42 24Z", "iron", "#23282d", 1.8) + LN("M50 8V30", "#fff", 1.4, .7) + LN("M46 36H54M46 40H54", "#d6c68c", 2) + LN("M40 34L47 44M60 34L53 44", "#8fd8ff", 3, .85) + P("M34 90Q42 80 50 84Q60 80 66 90Z", "hill"),
    crater: E(50, 56, 47, 31, "sh") + P("M8 54Q12 34 34 28Q54 20 74 30Q94 40 92 58Q86 78 60 82Q26 86 12 70Q6 62 8 54Z", "hill", "#2c2212", 2) + E(50, 55, 32, 18, "#3a2c1a", "#221808", 2) + E(50, 59, 25, 12, "#150e07") + LN("M20 50Q30 36 52 36", "#e4d8a4", 2, .45) + LN("M16 44L4 34M30 28L24 14M74 30L84 18M90 50L99 44M82 72L92 82M22 74L12 84", "#2c2212", 2.6, .7) + E(26, 70, 6, 4, "warm", "#2c2212", 1.4) + E(78, 66, 5, 3.6, "warm", "#2c2212", 1.4) + E(68, 32, 4, 3, "warm", "#2c2212", 1.2),
    fissure: LN("M4 36L24 44L33 40L44 56L38 63L58 70L66 64L82 84L97 86", "#000", 15, .22) + P("M4 34L24 40L34 36L48 54L43 61L60 66L68 60L85 80L97 84L96 88L80 88L64 70L56 75L34 65L40 56L31 45L22 49L3 39Z", "#0d0805", "#4a3a26", 1.8) + LN("M4 34L24 40L34 36L48 54L43 61L60 66L68 60L85 80L97 84", "#d8c49a", 1.6, .45) + LN("M24 40L30 26M60 66L70 50M43 61L30 72L26 84", "#0d0805", 2.6, .85),
    roots: ["M10 94Q30 62 18 18", "M38 96Q46 60 34 8", "M64 96Q54 58 72 10", "M90 90Q72 60 86 18", "M8 60Q48 38 92 60", "M8 80Q50 66 94 80", "M16 32Q50 22 84 36"].map((d, i) => LN(d, "#1d1108", i < 4 ? 10 : 7.5) + LN(d, i % 2 ? "#7a552f" : "#6a4826", i < 4 ? 7 : 5) + LN(d, "#c39a66", 1.4, .55)).join("") + LN("M20 40l-8 -5M36 30l8 -6M70 34l-7 -7M84 44l8 -5M48 48l3 -10M30 74l-4 8M72 72l5 8", "#6a4826", 3),
  });
  // Свойства клеток. cost — стоимость входа (2 = труднопроходная), cover — укрытие для занявшего клетку (дальние атаки +2 КД).
  D.terrain = {
    dynamite:      { name: "Ящик динамита", obstacle: true, note: "Не пройти. Укрытие." },
    torchstand:    { name: "Стойка с потухшим факелом", obstacle: true, note: "Не пройти." },
    quicksand:     { name: "Зыбучий песок", cost: 2, sand: true, note: "Труднопроходим. Засасывает." },
    brazier:       { name: "Имперская жаровня", obstacle: true, flammable: true, note: "Не пройти. Укрытие. Можно разжечь." },
    brazierLit:    { name: "Горящая жаровня", obstacle: true, light: 3, note: "Не пройти. Горит: светит и греет." },
    bigBrazier:    { name: "Огромная жаровня", obstacle: true, light: 4, note: "Не пройти. Горит: светит и греет." },
    bigBrazierOut: { name: "Погасшая огромная жаровня", obstacle: true, note: "Не пройти. Укрытие. Разжечь — действие и факел героя рядом." },
    rock:    { name: "Валун", obstacle: true, note: "Не пройти. Укрытие." },
    tree:    { name: "Дерево", obstacle: true, note: "Не пройти. Укрытие." },
    tent:    { name: "Шатёр", obstacle: true, note: "Не пройти. Укрытие." },
    crate:   { name: "Ящики", obstacle: true, note: "Не пройти. Укрытие." },
    grave:   { name: "Надгробие", obstacle: true, note: "Не пройти. Укрытие." },
    crystal: { name: "Кристалл", obstacle: true, light: 2, note: "Не пройти. Укрытие. Светится." },
    bush:    { name: "Заросли", cost: 2, cover: 2, hide: true, thicket: true, note: "Труднопроходимо. Укрытие от стрел, можно прятаться." },
    thorns:  { name: "Колючие заросли", cost: 2, cover: 2, hide: true, thicket: true, note: "Труднопроходимо. Укрытие от стрел, можно прятаться." },
    shrooms: { name: "Грибные заросли", cost: 2, cover: 2, hide: true, thicket: true, note: "Труднопроходимо. Укрытие от стрел, можно прятаться." },
    puddle:  { name: "Лужа", wet: true, note: "Вода: промокаешь." },
    mud:     { name: "Грязь", cost: 2, note: "Труднопроходимо." },
    deep:    { name: "Глубокая вода", cost: 2, wet: true, deep: true, note: "Глубокая вода: труднопроходима, промокаешь." },
    mire:    { name: "Топь", cost: 2, wet: true, bog: true, note: "Топь: труднопроходима, промокаешь, можно увязнуть." },
    bones:   { name: "Груда костей", cost: 2, note: "Труднопроходимо." },
    moss:    { name: "Цепкий мох", cost: 2, note: "Труднопроходимо." },
    stakes:  { name: "Колья", cost: 2, note: "Труднопроходимо." },
    fire:    { name: "Костёр", hazard: "fire", light: 3, note: "Огонь: обжигает. Светит." },
    fog:     { name: "Туман", cover: 2, hide: true, note: "Укрытие от стрел, можно прятаться." },
    banner:  { name: "Знамя", obstacle: true, note: "Не пройти. Знамя: воодушевляет своих рядом." },
    shields: { name: "Стена щитов", obstacle: true, block: true, note: "Не пройти. Полное укрытие: закрывает обзор." },
    palisade: { name: "Частокол", obstacle: true, block: true, note: "Не пройти. Полное укрытие: закрывает обзор." },
    deadfall: { name: "Бурелом", obstacle: true, block: true, note: "Не пройти. Полное укрытие: закрывает обзор." },
    cryptwall: { name: "Стена склепа", obstacle: true, block: true, note: "Не пройти. Полное укрытие: закрывает обзор." },
    cliff:   { name: "Скальный выступ", obstacle: true, block: true, note: "Не пройти. Полное укрытие: закрывает обзор." },
    hill:    { name: "Возвышенность", elevated: true, note: "Высота: +2 к атакам стоящему здесь и по нему." },
    web:     { name: "Паутина", cost: 2, flammable: true, note: "Труднопроходима. Горючая." },
    brush:   { name: "Сухая трава", flammable: true, hide: true, note: "Можно прятаться. Горючая." },
    log:     { name: "Поваленное дерево", cover: 2, cost: 2, note: "Труднопроходимо. Укрытие от стрел." },
    stalag:  { name: "Сталагмит", obstacle: true, note: "Не пройти. Укрытие." },
    rubble:  { name: "Щебень", cost: 2, note: "Труднопроходимо." },
    statue:  { name: "Изваяние", obstacle: true, note: "Не пройти. Укрытие." },
    tomb:    { name: "Старое надгробие", cost: 2, cover: 2, hide: true, note: "Труднопроходимо. Укрытие от стрел, можно прятаться." },
  };
  // Высота (черновик, campaign/drafts.md): бонус к броску атаки, если атакующий стоит на возвышенности, и отдельно — если на ней стоит цель.
  D.height = { att: 2, tgt: 2 };
  // 2 этаж и глубже (решение автора): больше кустов, зарослей и надгробий, где часть монстров начинает бой спрятавшись.
  // feats — добавляются к обычным; hideShare — какая часть врагов пытается занять такую клетку (бросок Скрытности против пассивного Восприятия героев).
  D.deep = {
    goblin: { feats: [["thorns", 2, 4, true]], hideShare: 0.4 },
    beast:  { feats: [["bush", 2, 4, true]], hideShare: 0.4 },
    undead: { feats: [["tomb", 2, 3]], hideShare: 0.4 },
    stone:  { feats: [["crystal", 1, 3]], hideShare: 0.2 },
  };
  // Зоны: фон, перечень препятствий и украшений. [мин, макс] — сколько клеток; blob — пятном; trap — скрытые ловушки гоблинов.
  // «Подсыпка» местности (battle-core.js → genTerrain): если на поле мало укрытий или нет зарослей, иногда добавляем их.
  // minCover — сколько клеток с укрытием (препятствия, заросли, туман) хотим иметь; *Chance — вероятность подсыпки; thicketN — размер пятна зарослей.
  D.gen = { wallChance: 0.55, wallLen: [1, 2], minCover: 5, coverChance: 0.75, thicketChance: 0.6, thicketN: [2, 4] };
  D.zones = {
    goblin: { name: "Лагерь гоблинов", soil: true, obst: ["tent", "crate", "rock"], nObst: [3, 5], wall: "palisade", thicket: "thorns", feats: [["hill", 0, 3, true], ["stakes", 1, 2], ["mud", 1, 3, true], ["fire", 0, 1], ["puddle", 0, 2, true], ["brush", 1, 3, true]], traps: [0, 2],
      bg: { base: "#4a4026", base2: "#2b2414", dots: ["#6a5a36", "#3a301a", "#7d6c40"], tufts: "#6b7a2e", label: "Лагерь гоблинов" } },
    beast: { name: "Звериная чаща", soil: true, obst: ["tree", "rock"], nObst: [3, 5], wall: "deadfall", thicket: "bush", feats: [["hill", 0, 3, true], ["bush", 2, 4], ["mud", 0, 2, true], ["puddle", 1, 3, true], ["brush", 2, 4, true], ["log", 1, 2], ["web", 0, 2, true]], traps: [0, 0],
      bg: { base: "#2f4a24", base2: "#17260f", dots: ["#3f6a30", "#22381a", "#587a3c"], tufts: "#6ea04a", label: "Звериная чаща" } },
    undead: { name: "Погост", soil: true, obst: ["grave", "rock"], nObst: [3, 5], wall: "cryptwall", thicket: "thorns", feats: [["hill", 0, 3, true], ["bones", 2, 3], ["fog", 2, 4, true], ["puddle", 0, 2, true], ["web", 1, 3, true]], traps: [0, 0],
      bg: { base: "#3a3744", base2: "#1c1a24", dots: ["#55526a", "#2a2834", "#6e6a84"], tufts: "#5b6a4a", label: "Погост" } },
    stone: { name: "Каменная пещера", obst: ["rock", "crystal", "stalag"], nObst: [3, 5], wall: "cliff", thicket: "shrooms", feats: [["moss", 1, 3], ["puddle", 1, 3, true], ["web", 0, 2, true]], traps: [0, 0],
      bg: { base: "#3b4650", base2: "#1c2228", dots: ["#556573", "#2b343c", "#6f8394"], tufts: "#4f7a3a", label: "Каменная пещера" } },
  };

  // Сцены фона по месту боя (ev.place): если место известно, фон рисуется под него, иначе — по зоне.
  D.scenes = {
    desert: { name: "Пустыня", re: /пес[ок]|пустын|бархан|зыбуч/i, base: "#8a7448", base2: "#3a2c18", dots: ["#a8905a", "#6a5430", "#c8b07a"], tufts: "#b8a060" },
    ice:    { name: "Ледяная пещера", re: /лед[яо]н|грот|иней|снеж/i, base: "#3a5060", base2: "#121c26", dots: ["#6a8aa0", "#22364a", "#a8c8dc"], tufts: "#cfe6f2" },
    cave:   { name: "Пещера", re: /пещер|шахт|логово пауч|паутин|нор[ыа]|логово/i, base: "#303844", base2: "#12161c", dots: ["#46525e", "#222a32", "#5a6874"], tufts: "#3f5a46" },
    swamp:  { name: "Топь", re: /топ[ьи]|болот/i, base: "#34452a", base2: "#141d12", dots: ["#46603a", "#222f1c", "#5e7a46"], tufts: "#7fa04e" },
    crypt:  { name: "Склеп", re: /склеп|часовн|курган|кладбищ|гробниц/i, base: "#383442", base2: "#17151f", dots: ["#524e66", "#262330", "#6a6682"], tufts: "#5b6a4a" },
    ember:  { name: "Пылающие земли", re: /печь|лав[аоы]|пылающ|горнил|уголь|пепел/i, base: "#4a2a1e", base2: "#1c0e0a", dots: ["#6a3a26", "#2a1610", "#8a4a2c"], tufts: "#a04a28" },
    lake:   { name: "Берег озера", re: /озер|берег|водопад/i, base: "#2c4658", base2: "#10202c", dots: ["#3e6278", "#1c3040", "#5a8298"], tufts: "#5a9a6a" },
    forest: { name: "Лес", re: /лес|чащ|кроны|гнездо|холм|угодь|ведьм|поляна|сад/i, base: "#2a4a26", base2: "#122410", dots: ["#3a6a32", "#1e3818", "#52803a"], tufts: "#6ea04a" },
  };
  D.sceneOf = ev => { const t = String((ev && (ev.place || "")) || ""); if (!t) return null; for (const [k, sc] of Object.entries(D.scenes)) if (sc.re.test(t)) return k; return null; };

  /* ---------- скорость в бою ---------- */
  // Все, и герои и монстры, двигаются в бою медленнее: от обычных клеток скорости (1 клетка = 1,5 м) отнимается speedCut клеток.
  // 9 м = 3 клетки (после доп. снижения); всё поле (6 клеток) без рывка пересекают только от 12 м (две эссенции «+1,5 м», волк, лиса, тёмный медведь).
  D.speedCut = 2;
  // Баланс (решение автора): обычный монстр 1 этажа не должен убивать героя за 2 удара. От плоского бонуса к урону отнимается столько, по классу монстра
  // (9-й: 1к6+2 → 1к6, 8-й: на 1 меньше). Черновик; ОЗ героя 1-го уровня — около 11–13.
  D.monDmgCut = {};          // срез урона монстров 9/8 класса (−2/−1) снят 02.11: у героев Защита и ОЗ ×1,5
  D.monHpMult = 1;          // множитель ОЗ в бою (ОЗ ×1,5 уже вписаны в данные монстров — MON_HP_MULT в index.html)
  D.monDmgPerCls = 1;          // +1 к урону каждой атаки монстра за каждый класс выше 9-го (8 — +1, 7 — +2, 6 — +3), черновик 02.11
  D.protMaxShare = 0;          // доля физического урона, которую может срезать Защита (0 — без предела)

  /* ---------- стрелы ---------- */
  // Исход выстрела героя (от худшего к лучшему): 1 на кубике — промах и стрела ломается; промах — стрела упала на поле;
  // попадание впритык (бросок не выше КД цели + breakMargin) — стрела ломается; попадание и критическое попадание — стрела цела.
  // Целые стрелы подбираются в конце боя, если отряд не бежал.
  D.arrow = { breakMargin: 1 };

  /* ---------- статусы ---------- */
  // ico — путь в сетке 24×24 (stroke), good — полезный статус. Эффекты прописаны в battle-core.js.
  D.status = {
    prone:       { name: "Сбит с ног", ico: '<circle cx="5.5" cy="13" r="2"/><path d="M8 14.5h8l3-3M8 14.5l-2 4.5M16 14.5l-3 4.5M3 20.5h18"/>', desc: "Атаки в ближнем бою по нему — с преимуществом, дальние — с помехой. Его атаки — с помехой. Встать — половина скорости." },
    grappled:    { name: "Схвачен", ico: '<path d="M8 12V6.5a1.5 1.5 0 013 0V11M11 10V5a1.5 1.5 0 013 0v6M14 10.5V6.5a1.5 1.5 0 013 0V14c0 4-2 6-5 6s-5-2-6-5l-1-3 2 1z"/>', desc: "Скорость 0. Вырваться: действие, Атлетика или Акробатика против Сл." },
    restrained:  { name: "Опутан", ico: '<rect x="2.5" y="9" width="11" height="6" rx="3"/><rect x="10.5" y="9" width="11" height="6" rx="3"/>', desc: "Скорость 0. Атаки по нему — с преимуществом, его атаки и спасброски Ловкости — с помехой." },
    mourned:     { name: "Плач", ico: '<path d="M12 4c3 4 5 7 5 10a5 5 0 0 1-10 0c0-3 2-6 5-10z"/>', desc: "Помеха к спасброскам Мудрости." },
    owlmark:     { name: "Метка совы", ico: '<circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><path d="M5 7l3 2M19 7l-3 2"/>', desc: "Атаки по цели с преимуществом." },
    chilled:     { name: "Без тепла", ico: '<path d="M12 3v18M4 8l16 8M20 8L4 16"/>', desc: "−2 к урону до конца боя." },
    sunk:        { name: "Увяз в песке", ico: '<path d="M4 18h16M7 14c2-2 8-2 10 0M12 4v8"/>', desc: "Не может двигаться до конца своего следующего хода." },
    corroded:    { name: "Броня разъедена", ico: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 10l2 3 4-5"/>', desc: "Защита снижена до конца боя." },
    stonecrust:  { name: "Каменная корка", ico: '<path d="M4 18l4-10 4 4 4-8 4 14z"/>', desc: "+2 Защиты." },
    shieldlock:  { name: "Щиты сомкнуты", ico: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>', desc: "+2 Защиты до начала хода командира." },
    pecked:      { name: "Исклёван", atkDis: true, ico: '<path d="M4 12c4-6 12-6 16 0-4 6-12 6-16 0z"/><path d="M9 9l6 6M15 9l-6 6"/>', desc: "Помеха на атаки." },
    spinestance: { name: "Колючая стойка", ico: '<path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4"/>', desc: "+3 Защиты и ответная атака каждому, кто атакует. Сбивают огонь, область или атака с броском 20+." },
    hookreach:   { name: "Когти-крючья", ico: '<path d="M6 4c6 0 10 4 10 10M16 14l-3 4M16 14l4 2"/>', desc: "До конца хода досягаемость ближних атак +1; задетого издалека притягивает." },
    frost:       { name: "Холод", ico: '<path d="M12 2v20M4 7l16 10M20 7L4 17M9 3l3 3 3-3M9 21l3-3 3 3"/>', desc: "Замерзание 0–10: 4+ инициатива −1; 6+ ещё −1 клетка движения; 8+ инициатива −2 и движение −2; 10 — 1 урон за каждую прибавку." },
    icecharge:   { name: "Ледяной натиск", ico: '<path d="M4 20L20 4M14 4h6v6"/><path d="M6 10l2 2M10 14l2 2"/>', desc: "До конца хода: удары тяжёлым оружием +2к6 холодом, попавший — Сила или сбит с ног." },
    iced:        { name: "Обледенение", ico: '<path d="M12 2l3 5h-6zM5 12l5-2v4zM19 12l-5-2v4zM12 22l3-5h-6z"/>', desc: "−2 клетки движения, помеха на проверки и спасброски Силы и Ловкости. В начале хода — спасбросок Телосложения, успех снимает." },
    frostbite:   { name: "Обморожен", ico: '<path d="M12 3v18M5 8l14 8M19 8L5 16"/>', desc: "−1 к попаданию." },
    mutarmor:    { name: "Наросты", ico: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>', desc: "Мутация: +2 Защиты на раунд." },
    queenshell:  { name: "Панцирь", ico: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>', desc: "Королева ловушек: +2 Защиты до своего хода." },
    queenlegs:   { name: "Паучьи лапы", ico: '<path d="M12 12l-7-5M12 12l7-5M12 12l-7 5M12 12l7 5"/><circle cx="12" cy="12" r="2.5"/>', desc: "Королева ловушек: +2 к попаданию до своего хода." },
    pinned:      { name: "Пригвождён", ico: '<circle cx="12" cy="7" r="3.5"/><path d="M12 10.5V21M8.5 21h7"/>', desc: "Скорость 0." },
    coiled:      { name: "Свёрнут", ico: '<path d="M12 4a8 8 0 100 16 6 6 0 110-12 4 4 0 100 8"/>', desc: "Скорость вдвое меньше. Следующая атака: +2 к попаданию и +1к8 урона." },
    encased:     { name: "В кристалле", ico: '<path d="M12 2l6 6-2 10-4 4-4-4-2-10z"/>', desc: "Обездвижен, не действует, атаки по нему с помехой. Кристалл разбивается от 10 урона (дробящий — двойной)." },
    mired:       { name: "Увяз в топи", ico: '<path d="M3 15h18M7 15v4M12 15v5M17 15v4"/><path d="M8 11a4 4 0 018 0"/>', desc: "Движение 0. Чтобы выбраться, потратьте действие." },
    miredDis:    { name: "Помеха: топь", ico: '<path d="M12 4v10M7 11l5 5 5-5"/>', desc: "Следующий бросок с помехой." },
    slowed:      { name: "Замедлен", ico: '<path d="M12 4v10M7 11l5 5 5-5M6 20h12"/>', desc: "Скорость снижена." },
    poisoned:    { name: "Отравлен", ico: '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z"/><circle cx="10" cy="14" r=".9" fill="currentColor"/><circle cx="14" cy="14" r=".9" fill="currentColor"/><path d="M10.5 17.2h3"/>', desc: "В теле яд. Некоторые существа и эффекты бьют отравленных сильнее (например, жало замедляет)." },
    frightened:  { name: "Испуган", ico: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="16.6" r=".9" fill="currentColor"/>', desc: "Помеха на атаки. Нельзя приближаться к источнику страха." },
    dazzled:     { name: "Ослеплён вспышкой", ico: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>', desc: "Помеха на следующий бросок атаки." },
    shaken:      { name: "Оглушён грохотом", ico: '<path d="M4 10h3l4-3.5v11L7 14H4zM14 9c2 1.5 2 4.5 0 6M17 7c3 3 3 7 0 10"/>', desc: "Помеха на следующую проверку или спасбросок Ловкости." },
    stunned:     { name: "Оглушён", ico: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2"/>', desc: "До конца своего следующего хода: −2 КД, нет доп. действия и реакции." },
    overswung:   { name: "Тяжёлый замах", ico: '<path d="M5 19L19 5M14 5h5v5"/><path d="M4 12a8 8 0 0 0 8 8"/>', desc: "На кубике атаки выпало 5 или меньше: на следующем ходу нет доп. действия." },
    lunged:      { name: "После выпада", ico: '<path d="M4 20L20 4M14 4h6v6"/>', desc: "−1 КД до начала своего хода." },
    fumbled:     { name: "Неловкость", ico: '<path d="M5 19l14-14M5 5l14 14"/>', desc: "Критический промах в ближнем бою: −3 к следующей атаке." },
    aimed:       { name: "Прицел", good: true, ico: '<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', desc: "Следующий выстрел из длинного лука наносит +1к6 урона." },
    fistblock:   { name: "Блок кулаками", good: true, ico: '<path d="M6 10V6a2 2 0 014 0v4M10 10V5a2 2 0 014 0v5M14 10V6a2 2 0 014 0v8a6 6 0 01-6 6 6 6 0 01-6-6v-3a2 2 0 014 0"/>', desc: "До начала своего хода: урон от ближних атак снижается на 1к4 + Ловкость." },
    bleeding:    { name: "Кровотечение", ico: '<path d="M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z" fill="currentColor" fill-opacity=".35"/>', desc: "1 урона в начале каждого хода. Остановить: лечение или Медицина Сл 10 (действие)." },
    burning:     { name: "Горит", ico: '<path d="M12 3c3 3 5 5 5 8.5A5 5 0 017 11.5c0-2 1-3 2-4 0 2 1 3 2 3 1-2 0-4 1-7.5z"/>', desc: "1к4 урона огнём в начале хода. Потушить: действие или вода." },
    wet:         { name: "Промок", ico: '<path d="M8 4c2 3 3 5 3 7a3 3 0 01-6 0c0-2 1-4 3-7zM16 9c2 3 3 4.5 3 6.5a3 3 0 01-6 0c0-2 1-3.5 3-6.5z"/>', desc: "Урон холодом и молнией +1к4. Огонь не поджигает, горение тухнет. Преимущество на выскальзывание из захвата." },
    dodging:     { name: "Оборона", good: true, ico: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', desc: "Атаки по нему — с помехой, преимущество на спасброски Ловкости. До начала его следующего хода." },
    hidden:      { name: "Скрыт", good: true, ico: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/><path d="M4 20L20 4"/>', desc: "Противники его не видят: его первая атака — с преимуществом. После атаки он раскрыт." },
    helped:      { name: "Помощь союзника", good: true, ico: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6L12 16.4 6.6 19.4l1.3-6L3.400 9.300l6-.7z"/>', desc: "Следующая атака по этой цели — с преимуществом." },
    guarded:     { name: "Прикрыт щитом", good: true, ico: '<path d="M5 4h14v8c0 5-3 7.500-7 9-4-1.500-7-4-7-9z"/><path d="M12 4v17"/>', desc: "+2 КД (половинное укрытие) до начала хода прикрывающего." },
    noheal:      { name: "Раны не затягиваются", ico: '<path d="M12 20s-7-4.500-7-10a4 4 0 017-2.500A4 4 0 0119 10c0 5.500-7 10-7 10z"/><path d="M4 4l16 16"/>', desc: "Нельзя восстанавливать ОЗ." },
    weakened:    { name: "Ослаблен", ico: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>', desc: "−1 к атакам и спасброскам до конца боя." },
    rush:        { name: "Рывок", good: true, ico: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>', desc: "+2 к первой рукопашной атаке в этот ход." },
    flicker:     { name: "Мерцание", good: true, ico: '<path d="M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z"/>', desc: "Первая атака по нему до его следующего хода — с помехой." },
    lit:         { name: "Светится", good: true, ico: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', desc: "Тусклый свет в радиусе 2 клеток." },
    envenomed:   { name: "Яд на клыках", good: true, ico: '<path d="M8 4l4 7 4-7M8 4c0 8 4 14 4 16 0-2 4-8 4-16"/>', desc: "Следующее попадание рукопашной атакой в этот ход отравит." },
    deceived:    { name: "Потерял след", ico: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><path d="M12 9v6M9 12h6" opacity=".0"/><path d="M4 20L20 4"/>', desc: "Не видит того, кто его обманул: его атаки по нему — с помехой." },
    unconscious: { name: "Без сознания", ico: '<path d="M5 5h6l-6 6h6M13 13h5l-5 5h5"/>', desc: "Лежит, не действует. Атаки вблизи по нему с преимуществом и критом. Спасброски от смерти в начале хода." },
    stable:      { name: "Стабилен", good: true, ico: '<path d="M5 5h6l-6 6h6M13 13h5l-5 5h5"/><path d="M4 21h16"/>', desc: "Без сознания, но не умрёт." },
    bastion:     { name: "Бастион", good: true, ico: '<path d="M5 4h14v8c0 5-3 7.500-7 9-4-1.500-7-4-7-9z"/><path d="M8 20h8"/>', desc: "Скорость 0, не сбить с ног и не сдвинуть, +2 КД. Союзники за ним укрыты от дальних атак, враги рядом атакуют других с помехой. До начала хода владельца." },
    quaked:      { name: "Оглушён землёй", ico: '<path d="M3 18l4-6 3 4 3-7 4 9"/>', desc: "Нет доп. действия до конца хода." },
    moonguard:   { name: "Лунная стойка", good: true, ico: '<path d="M16 4a8 8 0 1 0 4 11 6.500 6.500 0 01-4-11z"/>', desc: "+1 КД, ответный удар по промахнувшемуся. До начала вашего хода." },
    pikeward:    { name: "Заслон пики", good: true, ico: '<path d="M4 20L16 8M15 3h6v6"/>', desc: "+1 КД против ближних атак. До начала хода владельца пики." },
    starlit:     { name: "Отмечен звездой", ico: '<path d="M12 4l1.6 4.2 4.400.4-3.300 2.900 1 4.300L12 13.600 8.300 16.200l1-4.300L6 9l4.400-.4z"/>', desc: "Атаки по нему — с преимуществом, невидимость спадает. До начала хода владельца лука." },
    spearstop:   { name: "Остановлен копьём", ico: '<path d="M4 20L18 6M18 6l-5 .5M18 6l-.5 5"/><path d="M3 8h6"/>', desc: "Скорость 0 до конца хода." },
    sleepy:      { name: "Сонный", ico: '<path d="M20 14.500A8 8 0 019.500 4a8 8 0 1010.500 10.500z"/>', desc: "Усталость +1 до Отдыха (герой) или −1 к атакам и спасброскам (монстр)." },
    trapped:     { name: "В капкане", ico: '<path d="M3 18l3-9 3 9 3-9 3 9 3-9 3 9z"/>', desc: "Скорость 0. Вырваться: действие и проверка Силы против Сл ловушки." },
    spotted:     { name: "Тебя видят", ico: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>', desc: "Тебя видит кто-то из врагов, которых видит отряд. Удерживайте значок — подсветятся клетки, которые видят эти враги." },
    unseen:      { name: "Невидим", good: true, ico: '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/>', desc: "Не виден противникам." },
    // состояния эссенций 2 этажа
    blinded:     { name: "Ослеплён", ico: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><path d="M9 9l6 6M15 9l-6 6"/>', desc: "Не видит. Атаки по нему — с преимуществом, его атаки — с помехой." },
    paralyzed:   { name: "Парализован", ico: '<circle cx="12" cy="5" r="2.500"/><path d="M12 8v8M6 11h12M9 21l3-5 3 5"/>', desc: "Не действует и не двигается. Атаки по нему — с преимуществом, попадание вблизи — критическое. Спасброски Силы и Ловкости проваливает. Повтор спасброска в конце его хода." },
    fooled:      { name: "Обманут", ico: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 114 2c-1 .8-1.500 1.200-1.500 2.500M12 17h.01"/>', desc: "Его следующая атака и следующая проверка Восприятия или Проницательности — с помехой. Снимается в конце его следующего хода." },
    cursed:      { name: "Проклятие предков", ico: '<path d="M12 3a8 8 0 00-5 14v3h10v-3a8 8 0 00-5-14z"/><circle cx="9" cy="11" r="1.600"/><circle cx="15" cy="11" r="1.600"/>', desc: "Помеха на броски атаки; каждое попадание по нему наносит +1к4 урона. В конце своего хода повторяет спасбросок." },
    buried:      { name: "Засыпан землёй", ico: '<path d="M3 19h18M5 19c1-5 4-8 7-8s6 3 7 8"/>', desc: "Обездвижен и ослеплён. Освободиться: действие, Атлетика против результата могильщика; союзник рядом может откопать действием." },
    underground: { name: "Под землёй", good: true, ico: '<path d="M3 15h18M7 15v4M12 15v5M17 15v4"/><path d="M8 11a4 4 0 018 0"/>', desc: "Атаковать нельзя. Вынырнет в начале своего хода." },
    fuse:        { name: "Фитиль горит", ico: '<circle cx="11" cy="14" r="6"/><path d="M15 9l3-3M18 6l2-1M18 3v1.500"/>', desc: "Бомба в руке: любое попадание по нему взрывает её." },
    emerged:     { name: "Вынырнул", good: true, ico: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>', desc: "Первая атака в этот ход — с преимуществом." },
    eyepeck:     { name: "Клюв наготове", good: true, ico: '<path d="M4 19L12 7l8 12M9 14h6"/>', desc: "Следующее попадание рукопашной атакой в этот ход даст цели помеху на её следующую атаку." },
    packmark:    { name: "Отмечен вожаком", ico: '<path d="M12 3l2 6h6l-5 4 2 7-5-4-5 4 2-7-5-4h6z"/>', desc: "Следующая атака союзника вожака по нему — с преимуществом. Снимается в начале хода вожака." },
    roar:        { name: "Боевой рёв", good: true, ico: '<path d="M4 10h3l4-3.500v11L7 14H4zM14 9c2 1.500 2 4.500 0 6M17 6c3.500 3 3.500 9 0 12"/>', desc: "Временные ОЗ от рёва короля; исчезают в конце его следующего хода." },
    firstblood:  { name: "Из-под воды", good: true, ico: '<path d="M3 15c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 20c3 0 3-2 6-2s3 2 6 2 3-2 6-2M12 4v7M9 8l3-4 3 4"/>', desc: "Первая атака в бою — с преимуществом, если стоишь в воде или топи." },
    lured:       { name: "Манит чужой голос", ico: '<path d="M4 10h3l4-3.500v11L7 14H4zM14 9c2 1.500 2 4.500 0 6"/>', desc: "Тратит перемещение, идя к точке, которую выбрал шептун. Повтор спасброска в конце хода." },
  };

  /* ---------- расы в бою ---------- */
  D.race = {
    human: {},
    barbarian: { fearAdv: true, reroll: "rite" },                // Дух воина; Наследие обряда — перебросить кости урона рукопашной атаки
    dwarf: { dv: true },                                          // Тёмное зрение; Крепкая рука (КД в index.html); Тяжёлая поступь — помеха Скрытности
    beastkin: { disSound: true },                                // Острые чувства: помеха на спасброски против грома
    fairy: { vuln: ["thunder"], bushStealth: true },             // Чуткий слух; Шаг в листве; Меткий глаз, Хрупкие руки — battle-weap.js
    dragon: {},                                                  // Драконья чешуя (−1 от элементов) и Родовая вражда — battle-weap.js
    darkfairy: { dv: true },                                     // Тёмное зрение; Шёпот теней, Боится света — battle-weap.js
    gnome: {},                                                   // Две удачи (inspMax), Малый доспех (derived)
  };

  /* ---------- кулдауны эссенций 1 этажа (раунды) ----------
     В rules.md перезарядка указана у 8 класса; для 9 класса она выведена из цены маны (черновик). */
  D.essCd = { goblin: 3, "goblin-archer": 2, "goblin-sword": 2, "goblin-spear": 2, wolf: 3, fox: 2, mouse: 3, bat: 3, zombie: 2, skeleton: 3, "skeleton-archer": 3,
    ghoul: 2, "living-stone": 2, pixie: 3, wisp: 3, "green-boulder": 3, hobgoblin: 2, "dark-bear": 3, "skeleton-warrior": 2, "stone-guardian": 3 };
  // Эссенции 2 этажа: перезарядки прямо в rules.md. battle 99 — «раз за бой»; «Нож в спину» — перезарядка пассивки.
  // Размер на поле (09.11, автор): [ширина, высота] в клетках. 2×1 — длинные звери (медведь, лось, вепрь, скорпионы, змеи, химеры);
  // 2×2 — только настоящие гиганты (мамонтёнок, колосс, големы); рослые гуманоиды и нежить — 1×1. Кель и Падший хранитель («огромные») — тоже 2×2: 3×3 на поле 10×10 ломает их бой (раньше Кель из-за «Огромная» вообще был 1×1).
  D.foot = {
    // 09.11 (автор): «широкие» 2×1 (медведь, скорпионы, жуки) и «длинные» 1×2 — копытные, волки, змеи, хищники: тело вдоль поля
    "dark-bear": [2, 1], "big-stinger": [2, 1], "mirage-scorpion": [2, 1], "boulder-beetle": [2, 1],
    "stone-elk": [1, 2], "ice-deer": [1, 2], "glen-warden": [1, 2], "silent-predator": [1, 2], "toll-bull": [1, 2], "mutant-boar": [1, 2],
    "lab-direwolf": [1, 2], "fled-chimera": [1, 2], "swamp-fang": [1, 2], "magma-wyrm": [1, 2], "deep-serpent": [1, 2],
    "mammoth-calf": [2, 2], "crystal-colossus": [2, 2], "magma-golem": [2, 2], "rift-heart": [2, 2], "giant-mole": [2, 2], "spider-queen": [2, 2], "faceless-sculptor": [2, 2], "flesh-golem": [2, 2], "kel-worm": [2, 2], "fallen-keeper": [2, 2],
    "faceless-ringer": [1, 1], "bone-knight": [1, 1], "corpse-eater": [1, 1], "werewolf": [1, 1], "orc-chief": [1, 1], "forge-smith": [1, 1], "half-troll": [1, 1], "flytrap": [2, 2], "elder-gargoyle": [2, 2], "treant-warden": [2, 2], sphinx: [2, 2], "centaur-raider": [1, 2], "centaur-knight": [1, 2], "mech-horse": [1, 2], "steam-bull": [1, 2], "centaur-chief": [1, 2], "troll": [2, 1], ogre: [2, 2], "brood-mother": [3, 3], "dread-rider": [1, 2], "ruin-guardian": [2, 2], "trollgob-porter": [1, 1],
    "fog-lantern": [1, 1], "dead-vulture": [1, 1],
  };
  Object.assign(D.essCd, { rat: 2, "rat-king": 4, "rat-catcher": 3 });
  Object.assign(D.essCd, { drop: 2, "dust-whirl": 2, "magma-hound": 3, crystalloid: 3, "lake-spirit": 3, "magma-golem": 4, "deep-serpent": 2, "crystal-colossus": 4, "storm-spirit": 4, "rift-heart": 4 });
  Object.assign(D.essCd, { "goblin-shaman": 2, "goblin-assassin": 3, "goblin-trapper": 3, "goblin-elder": 3, "hobgoblin-brute": 2, "hobgoblin-thrower": 2, "hobgoblin-driver": 3,
    "hobgoblin-shield": 2, "goblin-king": 4, "goblin-bomber": 1, "goblin-thief": 3, "horned-hare": 2, "swamp-toad": 2, burrower: 3, crow: 1, "dire-wolf": 2, "web-spider": 3,
    werewolf: 99, "giant-mole": 3, "swamp-fang": 3, "spider-queen": 4, blackwing: 2, "grey-shade": 3, morok: 2, whisperer: 3, "mirror-dead": 3, "faceless-ringer": 6,
    "dust-crawler": 3, "bone-hound": 2, gravedigger: 3, "plague-fat": 3, "ash-spirit": 3, "bone-knight": 3, "corpse-eater": 4, "ash-wraith": 4 });
  D.stabCd = 2;                    // «Нож в спину» (пассивка ассасина): перезарядка 2 раунда
  // Как читать «Перезарядка: N раундов». 0 — буквально по rules.md («сколько раундов после применения способность нельзя применить снова»):
  // применил в раунде R — недоступна в R+1…R+N. −1 — «снова можно через N раундов» (R+N). Допущение, нужен ответ автора (drafts.md).
  // Нарисованные фоны поля: сколько вариантов лежит в assets/bg/<зона>-1..N.webp (0 — рисуется схемой). Добавили файлы — поставьте число.
  D.bgImages = { goblin: 0, beast: 0, undead: 0, stone: 0 };
  D.cdShift = 0;
  // Боевая запись монстра 2 этажа по его статблоку (traits с видом «attacks»: «+5 к попаданию, 1к4+3 колющего; 6/18 м»). Особые способности монстров — их эссенции.
  const DT_RU = { "колющего": "pierce", "рубящего": "slash", "дробящего": "bludgeon", "огнём": "fire", "ядом": "poison", "холодом": "cold", "некротическим": "necrotic", "психическим": "psychic", "молнией": "lightning", "звуком": "thunder", "излучением": "radiant", "магией": "arcane", "силовым": "force", "кислотой": "acid" };
  // Поведение монстров Кристального разлома (поверх выведенного из статблока).
  D.monTune = {
    rat: { role: "swarm", circle: true, focus: ["wounded", "weak"], fleeHp: 0.5 },
    "rat-king": { role: "secondLine", focus: ["weak", "nearest"], fleeHp: 0 },
    "rat-catcher": { role: "secondLine", focus: ["nearest"], noFlee: true },
    drop: { role: "swarm", circle: true, focus: ["weak", "nearest"], fleeHp: 0.3 },
    "dust-whirl": { role: "skirmisher", hitRun: true, flitter: true, focus: ["weak", "nearest"], fleeHp: 0.3 },
    "magma-hound": { role: "swarm", circle: true, focus: ["torch", "weak"], fleeHp: 0.25 },
    crystalloid: { role: "sentinel", wake: 2, noFlee: true, focus: ["nearest"] },
    "lake-spirit": { role: "skirmisher", hitRun: true, focus: ["weak", "nearest"], fleeHp: 0.35 },
    "magma-golem": { role: "brute", focus: ["torch", "nearest"], noFlee: true },
    "deep-serpent": { role: "brute", focus: ["nearest", "weak"], noFlee: true },
    "crystal-colossus": { role: "guardian", leash: 3, focus: ["nearest"], noFlee: true },
    "storm-spirit": { role: "skirmisher", hitRun: true, focus: ["weak", "nearest"], noFlee: true },
    "rift-heart": { role: "guardian", leash: 1, focus: ["nearest", "attacker"], noFlee: true },
  };
  D.deriveMon = m => {
    const atk = [], names = []; let twice = false;
    for (const [n, txt, kind] of m.traits || []) {
      if (kind !== "attacks") continue;
      if (/^(Две|Три) атаки/.test(n)) { twice = true; continue; }
      const h = /([+−-]\d+) к попаданию/.exec(txt), dm = /(\d+к\d+(?:\s*[+−-]\s*\d+)?)\s+([а-яё]+)/.exec(txt); if (!h || !dm) continue;
      const hit = parseInt(h[1].replace("−", "-"), 10), dice = dm[1].replace(/\s+/g, "").replace("−", "-"), dt = DT_RU[dm[2]] || "bludgeon", id = "a" + atk.length;
      const rg = /(\d+(?:,\d+)?)\/(\d+(?:,\d+)?) м/.exec(txt), th = /метнуть (\d+)\/(\d+) м/.exec(txt);
      if (rg && !th) atk.push({ id, n, hit, dmg: dice, dt, kind: "ranged", range: [Math.floor(parseFloat(rg[1].replace(",", ".")) / 1.5), Math.floor(parseFloat(rg[2].replace(",", ".")) / 1.5)] });
      else { atk.push({ id, n, hit, dmg: dice, dt, kind: "melee", reach: /досягаемость 3 м/i.test(txt) ? 2 : 1, ...(/раз за бой/i.test(txt) ? { once: true } : {}) }); if (th) atk.push({ id: id + "t", n: n + " (метнуть)", hit, dmg: dice, dt, kind: "ranged", range: [Math.floor(+th[1] / 1.5), Math.floor(+th[2] / 1.5)] }); }
      names.push(id);
    }
    const hasRanged = atk.some(a => a.kind === "ranged" && !/метнуть/.test(a.n)), behind = (m.traits || []).some(t => /позади|за спинами|Прячется за/.test(t[1] || ""));
    const tune = (D.monTune || {})[m.id];
    const ai = { int: m.cls <= 8 ? 2 : 1, role: hasRanged ? "ranged" : behind ? "secondLine" : "melee", focus: m.cls <= 8 ? ["weak", "nearest"] : ["nearest"], fleeHp: m.cls >= 9 ? 0.4 : 0, noFlee: m.cls <= 7 };
    if (hasRanged) { ai.keep = 3; ai.kite = false; }
    if (tune) Object.assign(ai, tune);
    return { atk, seq: twice && atk.length > 1 ? [atk[0].id, atk[1].id] : null, ai, size: /^(Большой|Огромный)/.test(m.size) ? 2 : 1 };
  };

  /* ---------- боевая таблица монстров 1 этажа ----------
     ОЗ, КД, скорость, характеристики, чувства берутся из MONSTERS (index.html); здесь — атаки, размер, особенности и ИИ.
     atk: hit — бонус к попаданию, dmg — кости, dt — тип урона, kind — melee|ranged, reach — клеток (1 = 1,5 м), range — [обычная, макс.] клеток.
     seq — порядок атак за ход (мультиатака). ai: см. battle-ai.js. */
  const melee = (id, n, hit, dmg, dt, reach = 1) => ({ id, n, hit, dmg, dt, kind: "melee", reach });
  const ranged = (id, n, hit, dmg, dt, r1, r2) => ({ id, n, hit, dmg, dt, kind: "ranged", range: [r1, r2] });
  D.mon = {
    goblin: { atk: [melee("knife", "Ржавый нож", 4, "1к4+2", "pierce"), ranged("sling", "Праща", 4, "1к4+2", "bludgeon", 6, 24)],
      ai: { int: 2, role: "skirmisher", focus: ["weak", "nearest"], morale: { type: "pack", dc: 10, mod: -1 }, trapSafe: true, openers: ["trap"], ranged: "ifNoMelee" } },
    "goblin-archer": { atk: [ranged("bow", "Короткий лук", 5, "1к6+3", "pierce", 18, 66), melee("knife", "Нож", 5, "1к4+3", "pierce")],
      ai: { int: 2, role: "ranged", keep: 3, focus: ["runner", "hidden", "nearest"], morale: { type: "pack", dc: 10, mod: 0 }, trapSafe: true, openers: ["pin"], kite: true } },
    "goblin-sword": { atk: [melee("cleaver", "Тесак", 3, "1к6+1", "slash")],
      ai: { int: 2, role: "brute", focus: ["cluster", "nearest"], morale: { type: "pack", dc: 10, mod: -1 }, trapSafe: true, openers: ["sweep"] } },
    "goblin-spear": { atk: [melee("spear", "Копьё", 3, "1к6+1", "pierce", 2), ranged("throw", "Метнуть копьё", 3, "1к6+1", "pierce", 4, 12)],
      ai: { int: 2, role: "secondLine", focus: ["nearest", "weak"], morale: { type: "pack", dc: 10, mod: 0 }, trapSafe: true, openers: [], throwWhenBroken: true } },
    hobgoblin: { atk: [melee("sword", "Длинный меч", 4, "1к8+2", "slash")],
      ai: { int: 3, role: "brute", focus: ["attacker", "nearest"], morale: { type: "alone", dc: 10, mod: -1, adv: true }, openers: ["rush"], berserk: true } },
    "dark-bear": { size: 2, atk: [melee("bite", "Укус", 5, "1к8+3", "pierce"), melee("claws", "Когти", 5, "2к4+3", "slash")], seq: ["bite", "claws"],
      ai: { int: 1, role: "brute", focus: ["torch", "nearest", "weak"], fleeHp: 0.2, openers: ["grab"] } },
    "skeleton-warrior": { atk: [melee("sword", "Длинный меч", 4, "1к8+2", "slash"), melee("bash", "Удар щитом", 4, "1к4+2", "bludgeon")], vuln: ["bludgeon"], shield: true,
      ai: { int: 2, role: "sentinel", wake: 2, focus: ["nearest"], noFlee: true, openers: [] } },
    "stone-guardian": { atk: [melee("fist", "Каменный кулак", 5, "1к8+3", "bludgeon")], seq: ["fist", "fist"], oreVein: true, tremor: 2,
      ai: { int: 1, role: "guardian", leash: 2, focus: ["nearest", "cluster"], noFlee: true, openers: ["rockfall"] } },
    wolf: { atk: [melee("claws", "Когти", 4, "1к4+2", "slash")],
      ai: { int: 1, role: "swarm", focus: ["wounded", "weak"], fleeHp: 0.3, openers: ["rush"], circle: true } },
    fox: { atk: [melee("bite", "Укус", 5, "1к4+3", "pierce")],
      ai: { int: 2, role: "skirmisher", focus: ["weak", "prone", "nearest"], fleeHp: 0.5, hitRun: true, hide: true, openers: ["trail"] } },
    mouse: { atk: [melee("bite", "Укус", 4, "1к4", "lightning")],
      ai: { int: 1, role: "skittish", focus: ["nearest", "cluster"], fleeHp: 0.5, openers: ["squeak"] } },
    bat: { atk: [melee("bite", "Укус", 5, "1к4+3", "pierce")], blind: 2,
      ai: { int: 1, role: "skirmisher", focus: ["torch", "nearest"], fleeHp: 0.4, hitRun: true, openers: ["envenom"] } },
    zombie: { atk: [melee("slam", "Удар", 3, "1к6+1", "bludgeon")],
      ai: { int: 0, role: "melee", focus: ["nearest"], noFlee: true, openers: ["grab"] } },
    skeleton: { atk: [melee("sword", "Ржавый меч", 4, "1к6+2", "slash")], vuln: ["bludgeon"],
      ai: { int: 1, role: "melee", focus: ["nearest"], noFlee: true, openers: ["rattle"] } },
    "skeleton-archer": { atk: [ranged("bow", "Короткий лук", 5, "1к6+3", "pierce", 16, 64), melee("dagger", "Кинжал", 5, "1к4+3", "pierce")], vuln: ["bludgeon"],
      ai: { int: 2, role: "ranged", keep: 3, focus: ["weak", "nearest"], noFlee: true, hide: true, still: true, openers: ["icearrow"], kite: true } },
    ghoul: { atk: [melee("claws", "Когти", 4, "1к4+2", "slash"), melee("bite", "Укус", 4, "1к6+2", "pierce")],
      ai: { int: 1, role: "melee", focus: ["prone", "wounded", "weak"], fleeHp: 0.2, openers: ["lockbite"] } },
    "living-stone": { atk: [melee("fist", "Кулак", 4, "1к6+2", "bludgeon")], backstab: true,
      ai: { int: 0, role: "melee", focus: ["nearest"], noFlee: true, openers: ["smash"] } },
    pixie: { atk: [melee("needle", "Игла", 6, "1к4", "pierce")],
      ai: { int: 2, role: "skittish", focus: ["weak", "nearest"], fleeHp: 0.5, hitRun: true, flitter: true, openers: ["dust"] } },
    wisp: { atk: [melee("touch", "Касание", 5, "1к4", "fire")],
      ai: { int: 1, role: "skirmisher", focus: ["nearest"], fleeHp: 0.5, hitRun: true, relocate: true, openers: ["flash"] } },
    "green-boulder": { atk: [melee("slam", "Удар", 4, "1к8+2", "bludgeon")], mossAura: true,
      ai: { int: 0, role: "melee", focus: ["nearest"], noFlee: true, openers: ["moss"] } },
  };

  /* ---------- иконки меню действий (24×24, stroke) ---------- */
  D.ico = {
    attack: '<path d="M14.500 4l6-1-1 6L9 19.500l-4.500-4.500zM5 15l-2.500 2.500M7.500 17.500L5 20"/>',
    skills: '<path d="M12 2l2.200 5.800L20 10l-5.800 2.200L12 18l-2.200-5.800L4 10l5.800-2.200zM19 16l.9 2.100L22 19l-2.100.9L19 22l-.9-2.100L16 19l2.100-.9z"/>',
    move: '<path d="M7 20c0-4 1-6 4-6M12 20c0-3 1-4 3-4M10 9a2.200 2.800 0 100-5.600A2.200 2.800 0 0010 9zM17 15a2 2.500 0 100-5 2 2.500 0 000 5z"/>',
    defend: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M12 7v10M8 11h8"/>',
    more: '<circle cx="5" cy="12" r="1.800"/><circle cx="12" cy="12" r="1.800"/><circle cx="19" cy="12" r="1.800"/>',
    items: '<path d="M6 9h12l1 11H5zM9 9V6a3 3 0 016 0v3"/>',
    flee: '<path d="M14 4l5 5-5 5M19 9H8M8 4H4v16h4"/>',
    end: '<path d="M5 4v16M5 5h12l-3 4 3 4H5"/>',
    dash: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    disengage: '<path d="M4 12h12M12 7l5 5-5 5M20 5v14"/>',
    help: '<path d="M12 3l2.600 5.600 6 .7-4.500 4.100 1.300 6L12 16.400 6.600 19.400l1.300-6L3.400 9.300l6-.7z"/>',
    hide: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.600"/><path d="M4 20L20 4"/>',
    grapple: '<path d="M8 12V6.500a1.500 1.500 0 013 0V11M11 10V5a1.500 1.500 0 013 0v6M14 10.500V6.500a1.500 1.500 0 013 0V14c0 4-2 6-5 6s-5-2-6-5l-1-3 2 1z"/>',
    shove: '<path d="M3 12h11M10 7l5 5-5 5M18 6v12"/>',
    potion: '<path d="M10 3h4M10 3v5l-5 8a4 4 0 003.500 6h7a4 4 0 003.500-6l-5-8V3"/><path d="M7 15h10"/>',
    torch: '<path d="M12 3c2 2 3 3.500 3 5.500A3 3 0 019 8.500C9 6.500 10 5 12 3z"/><path d="M9.500 11h5l-1.500 10h-2z"/>',
    shield: '<path d="M5 4h14v8c0 5-3 7.500-7 9-4-1.500-7-4-7-9z"/><path d="M12 4v17"/>',
    fist: '<path d="M7 11V8a1.500 1.500 0 013 0v-1a1.500 1.500 0 013 0v1a1.500 1.500 0 013 0v3.500c0 4-2 6.500-5.500 6.500S7 15 7 12z"/>',
    arrow: '<path d="M4 20L18 6M18 6h-5M18 6v5M4 20l1-4M4 20l4-1"/>',
    throwing: '<path d="M4 20L16 8M16 8l-5 .5M16 8l-.5 5M18 4l2 2"/>',
    bow: '<path d="M6 3c8 3 8 15 0 18M6 3v18M6 12h13M16 9l3 3-3 3"/>',
    wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5.500 5.500"/>',
    heart: '<path d="M12 20s-7-4.500-7-10a4 4 0 017-2.500A4 4 0 0119 10c0 5.500-7 10-7 10z"/>',
    skull: '<path d="M12 3a8 8 0 00-5 14v3h10v-3a8 8 0 00-5-14z"/><circle cx="9" cy="11" r="1.600"/><circle cx="15" cy="11" r="1.600"/>',
    reroll: '<path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.600"/>',
  };

  Battle.ready = false;           // выставит battle.js, когда загрузятся все файлы
})();
