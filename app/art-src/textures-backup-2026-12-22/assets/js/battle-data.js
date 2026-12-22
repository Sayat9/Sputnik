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
  // Рисунки клеток (viewBox 0 0 100 100). obstacle — непроходима и даёт укрытие линиям, проходящим через неё.
  const sh = '<ellipse cx="50" cy="82" rx="34" ry="9" fill="#000" opacity=".28"/>';
  D.SVG = {
    dynamite: '<ellipse cx="50" cy="86" rx="34" ry="7" fill="#000" opacity=".3"/><rect x="20" y="34" width="60" height="48" rx="4" fill="#8a5a2a" stroke="#3a2410" stroke-width="4"/><path d="M20 50 H80 M20 66 H80" stroke="#5a3a18" stroke-width="3"/><rect x="34" y="20" width="10" height="20" rx="2" fill="#c83a2a" stroke="#5a1a10" stroke-width="2"/><rect x="48" y="16" width="10" height="24" rx="2" fill="#c83a2a" stroke="#5a1a10" stroke-width="2"/><path d="M53 16 Q60 6 66 10" stroke="#e8d8b0" stroke-width="2" fill="none"/><text x="50" y="62" text-anchor="middle" font-size="18" font-weight="bold" fill="#f4d48e">TNT</text>',
    torchstand: '<ellipse cx="50" cy="88" rx="22" ry="6" fill="#000" opacity=".3"/><path d="M50 86 V40 M36 86 H64" stroke="#5a4a3a" stroke-width="6" stroke-linecap="round"/><path d="M44 40 h12 l-2 -8 h-8z" fill="#3a3430" stroke="#1a1410" stroke-width="2"/><path d="M48 32 C46 26 52 24 50 18" stroke="#9a9a9a" stroke-width="2" fill="none" opacity=".7"/>',
    quicksand: '<ellipse cx="50" cy="56" rx="44" ry="30" fill="#b89a5a" stroke="#6a5430" stroke-width="3"/><path d="M24 56 Q50 30 76 56 Q50 80 30 58 Q50 44 64 58 Q50 68 40 58" fill="none" stroke="#7a6038" stroke-width="3" stroke-linecap="round"/>',
    brazier: '<ellipse cx="50" cy="88" rx="30" ry="7" fill="#000" opacity=".3"/><path d="M38 64 L28 88 M62 64 L72 88 M50 66 V88" stroke="#3a2e1c" stroke-width="5"/><path d="M18 40 H82 L70 66 H30 Z" fill="#7a6a4a" stroke="#2a2418" stroke-width="4"/><path d="M24 46 H76" stroke="#a89470" stroke-width="3"/>',
    brazierLit: '<ellipse cx="50" cy="88" rx="30" ry="7" fill="#000" opacity=".3"/><path d="M38 64 L28 88 M62 64 L72 88 M50 66 V88" stroke="#3a2e1c" stroke-width="5"/><path d="M18 40 H82 L70 66 H30 Z" fill="#b8903a" stroke="#2a2418" stroke-width="4"/><path d="M30 40 Q24 22 40 6 Q42 22 50 14 Q60 26 56 4 Q76 22 70 40 Z" fill="#f4a43a"/><path d="M40 40 Q38 28 48 20 Q52 30 58 26 Q62 34 58 40Z" fill="#ffe08a"/>',
    bigBrazier: '<ellipse cx="50" cy="90" rx="44" ry="8" fill="#000" opacity=".35"/><path d="M8 34 H92 L78 72 H22 Z" fill="#9a7a34" stroke="#2a2418" stroke-width="5"/><path d="M30 72 L20 92 M70 72 L80 92" stroke="#2a2418" stroke-width="6"/><path d="M14 34 Q8 10 30 0 Q32 18 44 8 Q52 22 60 2 Q86 14 84 34 Z" fill="#f4a43a"/><path d="M28 34 Q26 18 42 12 Q48 26 58 18 Q70 26 66 34Z" fill="#ffe08a"/>',
    bigBrazierOut: '<ellipse cx="50" cy="90" rx="44" ry="8" fill="#000" opacity=".35"/><path d="M8 34 H92 L78 72 H22 Z" fill="#4a4034" stroke="#1a1610" stroke-width="5"/><path d="M30 72 L20 92 M70 72 L80 92" stroke="#1a1610" stroke-width="6"/><path d="M20 34 Q40 24 80 34" stroke="#cfe8ff" stroke-width="3" fill="none"/>',
    rock: sh + '<path d="M14 74 Q10 48 30 38 Q44 24 62 32 Q86 36 88 62 Q90 78 70 82 Q40 88 14 74Z" fill="#74787b" stroke="#2f3235" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M30 42 Q44 32 60 38" stroke="#a9adb0" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M52 52 L60 68 M36 60 L44 72" stroke="#4a4d50" stroke-width="2.5" stroke-linecap="round"/>' +
      '<path d="M20 68 Q30 60 40 68Z" fill="#5d8a4a" opacity=".8"/>',
    tree: sh + '<rect x="44" y="56" width="12" height="28" rx="3" fill="#5b3e24" stroke="#2c1d0f" stroke-width="2.5"/><circle cx="50" cy="40" r="28" fill="#2f6a34" stroke="#173a1b" stroke-width="3"/>' +
      '<circle cx="36" cy="46" r="17" fill="#3b8340"/><circle cx="63" cy="34" r="15" fill="#44904a"/><circle cx="44" cy="29" r="8" fill="#63b868" opacity=".6"/>',
    tent: sh + '<path d="M10 84 L50 16 L90 84Z" fill="#8a6a3a" stroke="#3d2c14" stroke-width="3" stroke-linejoin="round"/><path d="M50 16 L50 84" stroke="#3d2c14" stroke-width="2.5"/>' +
      '<path d="M36 84 L50 48 L64 84Z" fill="#231508"/><path d="M22 70 L34 60 M78 70 L66 60" stroke="#5a4020" stroke-width="3"/><circle cx="50" cy="14" r="4" fill="#d8ccb0" stroke="#3d2c14" stroke-width="2"/>',
    crate: sh + '<rect x="10" y="48" width="44" height="38" fill="#8b5e2e" stroke="#3b2411" stroke-width="3"/><path d="M10 48 L54 86 M54 48 L10 86" stroke="#5e3d1c" stroke-width="3"/>' +
      '<rect x="46" y="22" width="40" height="38" fill="#9a6a34" stroke="#3b2411" stroke-width="3" transform="translate(0 10)"/><path d="M46 32 H86 M46 46 H86" stroke="#5e3d1c" stroke-width="2.5" transform="translate(0 10)"/>',
    grave: '<ellipse cx="50" cy="86" rx="32" ry="8" fill="#000" opacity=".3"/><path d="M26 86 V42 Q26 16 50 16 Q74 16 74 42 V86Z" fill="#8f929a" stroke="#34363c" stroke-width="3"/>' +
      '<path d="M50 30 V62 M38 42 H62" stroke="#3d3f46" stroke-width="5" stroke-linecap="round"/><path d="M28 86 Q50 74 72 86Z" fill="#5a6e4a"/>',
    crystal: sh + '<path d="M28 84 L20 46 L32 20 L44 50 L40 84Z" fill="#59c4d8" stroke="#1d6070" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M46 84 L44 28 L57 6 L70 32 L64 84Z" fill="#7fe0ee" stroke="#1d6070" stroke-width="3" stroke-linejoin="round"/><path d="M64 84 L66 54 L80 40 L86 84Z" fill="#46acc2" stroke="#1d6070" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M54 18 L51 62" stroke="#effeff" stroke-width="3" opacity=".8" stroke-linecap="round"/>',
    bush: sh + '<circle cx="32" cy="62" r="20" fill="#3d7a38" stroke="#1d4420" stroke-width="3"/><circle cx="64" cy="58" r="22" fill="#4a8c42" stroke="#1d4420" stroke-width="3"/>' +
      '<circle cx="48" cy="44" r="18" fill="#58a24e" stroke="#1d4420" stroke-width="3"/><circle cx="38" cy="52" r="3" fill="#c0392b"/><circle cx="60" cy="64" r="3" fill="#c0392b"/><circle cx="52" cy="40" r="3" fill="#c0392b"/>',
    thorns: sh + '<path d="M12 82 Q16 46 34 26 M28 84 Q34 48 50 18 M46 84 Q50 44 62 14 M64 84 Q68 50 82 24 M82 82 Q84 58 92 40" stroke="#5a4426" stroke-width="5.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M20 60 l-10 -3 M25 44 l-10 -7 M38 40 l-10 -9 M44 64 l-11 -2 M55 36 l-10 -9 M57 60 l11 -4 M70 42 l11 -7 M68 66 l11 2 M86 54 l8 -6 M40 24 l-9 -2 M60 24 l10 -3" stroke="#35281a" stroke-width="3.2" stroke-linecap="round"/>' +
      '<ellipse cx="30" cy="34" rx="7" ry="3.6" fill="#8d7c3a" transform="rotate(-35 30 34)"/><ellipse cx="66" cy="30" rx="7" ry="3.6" fill="#7d6d32" transform="rotate(25 66 30)"/><ellipse cx="48" cy="52" rx="6" ry="3.2" fill="#9b8a44" transform="rotate(-10 48 52)"/><ellipse cx="78" cy="58" rx="6" ry="3.2" fill="#85753a" transform="rotate(30 78 58)"/>',
    shrooms: sh + '<rect x="25" y="52" width="10" height="30" rx="4" fill="#cfd6c6" stroke="#4b5648" stroke-width="2.5"/><path d="M12 58 Q30 18 48 58Z" fill="#7a5cc4" stroke="#3b2a6b" stroke-width="3"/><circle cx="25" cy="46" r="3.2" fill="#e0d6ff"/><circle cx="36" cy="50" r="2.6" fill="#e0d6ff"/>' +
      '<rect x="58" y="44" width="11" height="38" rx="4" fill="#d6dccb" stroke="#4b5648" stroke-width="2.5"/><path d="M42 50 Q64 4 86 50Z" fill="#46b7a6" stroke="#1d5a50" stroke-width="3"/><circle cx="55" cy="36" r="3.4" fill="#d4fff6"/><circle cx="68" cy="26" r="2.8" fill="#d4fff6"/><circle cx="74" cy="42" r="2.4" fill="#d4fff6"/>' +
      '<rect x="80" y="64" width="7" height="18" rx="3" fill="#cfd6c6" stroke="#4b5648" stroke-width="2"/><path d="M71 68 Q84 44 97 68Z" fill="#c4607a" stroke="#6b2a3b" stroke-width="2.5"/>',
    puddle: '<ellipse cx="50" cy="56" rx="42" ry="28" fill="#3d7fa8" opacity=".88" stroke="#1d4a66" stroke-width="3"/><ellipse cx="42" cy="50" rx="24" ry="13" fill="#6fb3d6" opacity=".7"/>' +
      '<path d="M28 62 Q40 55 50 62 M54 50 Q62 46 72 53" stroke="#d6f0ff" stroke-width="2.5" fill="none" opacity=".85" stroke-linecap="round"/>',
    deep: '<ellipse cx="50" cy="56" rx="44" ry="30" fill="#13324a" stroke="#0a1c2b" stroke-width="3"/><ellipse cx="46" cy="52" rx="30" ry="17" fill="#1c4a6b" opacity=".85"/><path d="M22 58 Q34 50 46 58 T72 56 M30 66 Q42 60 54 66 T80 64" stroke="#6fb4d8" stroke-width="2" fill="none" opacity=".7"/><circle cx="62" cy="46" r="3" fill="#9fd4ee" opacity=".6"/>',
    mire: '<ellipse cx="50" cy="56" rx="44" ry="30" fill="#2f3f26" stroke="#1a2415" stroke-width="3"/><ellipse cx="44" cy="52" rx="28" ry="16" fill="#3d5230" opacity=".85"/><circle cx="34" cy="58" r="4" fill="#7d9a5a" opacity=".7"/><circle cx="60" cy="50" r="3" fill="#7d9a5a" opacity=".7"/><circle cx="68" cy="62" r="5" fill="#7d9a5a" opacity=".6"/><path d="M20 64 Q34 58 46 66 M52 46 Q64 40 78 48" stroke="#9db87a" stroke-width="2" fill="none" opacity=".6"/>',
    mud: '<ellipse cx="50" cy="56" rx="42" ry="28" fill="#5b4326" stroke="#33250f" stroke-width="3"/><ellipse cx="44" cy="52" rx="26" ry="13" fill="#6d5230"/><circle cx="64" cy="60" r="5" fill="#33250f" opacity=".6"/><circle cx="32" cy="62" r="3.5" fill="#33250f" opacity=".6"/>',
    bones: '<path d="M14 72 L50 52" stroke="#e8dec6" stroke-width="7" stroke-linecap="round"/><circle cx="12" cy="74" r="5.5" fill="#e8dec6"/><circle cx="52" cy="50" r="5.5" fill="#e8dec6"/>' +
      '<path d="M30 40 L74 62" stroke="#d9cfb6" stroke-width="6" stroke-linecap="round"/><ellipse cx="68" cy="38" rx="14" ry="12" fill="#efe6d0" stroke="#8a7f68" stroke-width="2.5"/><circle cx="63" cy="37" r="3.4" fill="#2a2a30"/><circle cx="74" cy="37" r="3.4" fill="#2a2a30"/><path d="M62 47h12" stroke="#8a7f68" stroke-width="2.5"/>',
    moss: '<ellipse cx="50" cy="58" rx="42" ry="26" fill="#4f7a3a" opacity=".92" stroke="#2b4a1f" stroke-width="2.5"/><circle cx="34" cy="54" r="11" fill="#6a9a50"/><circle cx="58" cy="62" r="13" fill="#5d8d46"/><circle cx="68" cy="48" r="8" fill="#7aae5c"/>',
    stakes: '<ellipse cx="50" cy="84" rx="38" ry="8" fill="#000" opacity=".28"/><path d="M18 84 L24 32 L32 84Z M42 84 L48 20 L56 84Z M66 84 L72 36 L80 84Z" fill="#8a6a3a" stroke="#3d2c14" stroke-width="3" stroke-linejoin="round"/>',
    fire: '<ellipse cx="50" cy="78" rx="36" ry="13" fill="#2b2b2b"/><circle cx="22" cy="78" r="7" fill="#6b6e72"/><circle cx="78" cy="78" r="7" fill="#6b6e72"/><circle cx="40" cy="86" r="6" fill="#7a7d80"/><circle cx="62" cy="86" r="6" fill="#7a7d80"/>' +
      '<path class="fl" d="M50 18 C64 38 74 48 67 64 C63 76 37 76 33 64 C27 48 43 42 50 18Z" fill="#f2851f"/><path class="fl2" d="M50 42 C58 52 61 58 57 66 C54 72 46 72 44 66 C40 58 47 54 50 42Z" fill="#ffd54a"/>',
    banner: '<ellipse cx="50" cy="90" rx="22" ry="5" fill="#000" opacity=".3"/><path d="M46 90 V10" stroke="#5b4630" stroke-width="5"/><path d="M50 12 H86 L78 26 L86 40 H50Z" fill="#8a2a22" stroke="#3a120e" stroke-width="2.5"/><circle cx="66" cy="26" r="6" fill="none" stroke="#d9b45a" stroke-width="2.5"/><path d="M66 16v4M66 32v4M56 26h4M72 26h4" stroke="#d9b45a" stroke-width="2"/>',
    shields: '<ellipse cx="50" cy="88" rx="46" ry="8" fill="#000" opacity=".3"/>' + [6, 36, 66].map(x => `<path d="M${x} 24 H${x + 28} V62 Q${x + 14} 86 ${x} 62Z" fill="#7d8792" stroke="#2c333b" stroke-width="3"/><path d="M${x + 14} 30 V70 M${x + 5} 44 H${x + 23}" stroke="#c9d2db" stroke-width="2.5" opacity=".8"/>`).join(""),
    fog: '<ellipse cx="32" cy="58" rx="32" ry="19" fill="#cdd3dc" opacity=".5"/><ellipse cx="64" cy="48" rx="34" ry="21" fill="#dbe0e8" opacity=".46"/><ellipse cx="50" cy="68" rx="36" ry="15" fill="#c0c7d2" opacity=".44"/>',
    trap: '<ellipse cx="50" cy="70" rx="38" ry="13" fill="#2a1e12"/><path d="M12 68 L25 38 L38 68 L50 38 L62 68 L75 38 L88 68Z" fill="#a3a9af" stroke="#3b3f44" stroke-width="2.5" stroke-linejoin="round"/>',
    palisade: '<ellipse cx="50" cy="88" rx="46" ry="8" fill="#000" opacity=".3"/>' + [8,26,44,62,80].map((x,i)=>`<path d="M${x} 90 L${x} ${28+(i%2)*8} L${x+9} ${14+(i%2)*8} L${x+18} ${28+(i%2)*8} L${x+18} 90Z" fill="#8a6a3a" stroke="#3d2c14" stroke-width="3" stroke-linejoin="round"/>`).join("") + '<path d="M4 52 H96 M4 72 H96" stroke="#4a3418" stroke-width="5" stroke-linecap="round"/>',
    deadfall: '<ellipse cx="50" cy="86" rx="46" ry="9" fill="#000" opacity=".3"/><path d="M6 78 L84 40" stroke="#5a4129" stroke-width="16" stroke-linecap="round"/><path d="M14 46 L92 76" stroke="#6b4e30" stroke-width="15" stroke-linecap="round"/><path d="M20 66 L80 24" stroke="#4d3822" stroke-width="13" stroke-linecap="round"/><circle cx="84" cy="40" r="6" fill="#8a6c46"/><circle cx="92" cy="76" r="6" fill="#9a7a52"/><path d="M10 60 Q22 54 30 62 M60 70 Q72 64 82 70" stroke="#4f7a3a" stroke-width="4" fill="none" stroke-linecap="round"/>',
    cryptwall: '<ellipse cx="50" cy="88" rx="46" ry="8" fill="#000" opacity=".3"/><path d="M4 88 V30 L18 22 L34 30 L50 18 L66 28 L82 20 L96 30 V88Z" fill="#6f6c7c" stroke="#2f2d38" stroke-width="3" stroke-linejoin="round"/><path d="M4 50 H96 M4 68 H96 M28 30 V50 M60 50 V68 M40 68 V88 M78 28 V50" stroke="#403e4c" stroke-width="2.5"/><path d="M12 88 Q18 76 26 88 M70 88 Q78 74 88 88" stroke="#3f6a30" stroke-width="3" fill="none"/>',
    cliff: '<ellipse cx="50" cy="88" rx="46" ry="8" fill="#000" opacity=".3"/><path d="M2 88 L10 38 L24 14 L40 30 L56 8 L74 26 L92 12 L98 88Z" fill="#6d7176" stroke="#2b2e31" stroke-width="3" stroke-linejoin="round"/><path d="M24 14 L28 60 M56 8 L52 52 L66 88 M74 26 L82 70" stroke="#40444a" stroke-width="2.5" fill="none"/><path d="M10 38 L30 46 M40 30 L52 52" stroke="#9aa0a6" stroke-width="3" fill="none" stroke-linecap="round"/>',
    hill: '<ellipse cx="50" cy="74" rx="46" ry="20" fill="#000" opacity=".25"/><path d="M4 74 Q12 40 38 30 Q56 24 70 34 Q92 46 96 74 Q50 90 4 74Z" fill="#8a7a4e" stroke="#4a3f22" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M16 66 Q28 44 46 40 Q64 36 78 50" stroke="#b9a874" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".9"/><path d="M26 70 Q36 62 48 66 M58 64 Q70 58 82 66" stroke="#5f522d" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
      '<path d="M40 26 L50 12 L60 26" fill="none" stroke="#f1e3b0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>',
    tomb: '<ellipse cx="50" cy="80" rx="40" ry="11" fill="#2a2430" opacity=".7"/><path d="M26 80 L26 40 Q26 22 50 22 Q74 22 74 40 L74 80Z" fill="#7f7c8c" stroke="#2f2d38" stroke-width="3" stroke-linejoin="round" transform="rotate(-6 50 80)"/>' +
      '<path d="M50 34 V56 M41 43 H59" stroke="#47455a" stroke-width="4" stroke-linecap="round" transform="rotate(-6 50 80)"/><path d="M14 82 Q22 72 30 82 M66 82 Q76 70 86 82" stroke="#3f6a30" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M34 80 L40 70 L48 80 M54 80 L62 68 L70 80" fill="#1a1720" opacity=".7"/>',
    brush: '<path d="M14 86 Q18 54 26 40 M30 86 Q32 50 42 30 M46 86 Q48 56 56 38 M62 86 Q62 52 74 34 M78 86 Q80 60 88 46" stroke="#b8a050" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M24 86 Q30 62 36 52 M54 86 Q58 64 66 54" stroke="#d8c46a" stroke-width="4" fill="none" stroke-linecap="round"/>',
    log: '<ellipse cx="50" cy="80" rx="44" ry="9" fill="#000" opacity=".28"/><rect x="6" y="50" width="88" height="28" rx="13" fill="#6b4a2a" stroke="#2f1f0e" stroke-width="3"/><ellipse cx="90" cy="64" rx="7" ry="13" fill="#a47a46" stroke="#2f1f0e" stroke-width="2.5"/><path d="M18 58 H70 M24 70 H76" stroke="#4a3118" stroke-width="2.5" opacity=".7"/>',
    stalag: '<ellipse cx="50" cy="88" rx="34" ry="7" fill="#000" opacity=".3"/><path d="M20 88 L34 34 L42 14 L52 40 L60 22 L76 88Z" fill="#8a98a6" stroke="#2e3842" stroke-width="3" stroke-linejoin="round"/><path d="M42 14 L40 50 M60 22 L58 56" stroke="#c3cfda" stroke-width="2.5" opacity=".7"/>',
    web: '<path d="M50 8 V92 M8 50 H92 M18 18 L82 82 M82 18 L18 82" stroke="#e6e9ee" stroke-width="2" opacity=".8"/><circle cx="50" cy="50" r="14" fill="none" stroke="#e6e9ee" stroke-width="2" opacity=".8"/><circle cx="50" cy="50" r="28" fill="none" stroke="#e6e9ee" stroke-width="2" opacity=".7"/>',
  };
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
    ember:  { name: "Пылающие земли", re: /печь|лав[аы]|пылающ|горнил|уголь|пепел/i, base: "#4a2a1e", base2: "#1c0e0a", dots: ["#6a3a26", "#2a1610", "#8a4a2c"], tufts: "#a04a28" },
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
