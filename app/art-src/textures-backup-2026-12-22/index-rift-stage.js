// Экран разлома (v115): заменяет карту этажа в рамке .stage — камера на отряде, как на обычной карте; полная схема — по кнопке «Карта».
const riftCanStep = (R, x, y) => riftCell(R, x, y) && Math.abs(x - R.pos.x) + Math.abs(y - R.pos.y) === 1 && !(R.id === "past" && pastTile(R, x, y) === "roots") && !(R.id === "gcity" && (gcTile(R, x, y) === "palace" || R.pend)) && !(R.id === "gyard" && ["crypt", "cathedral"].includes(gyTile(R, x, y))) && !(R.id === "crystal" && crTile(R, x, y) === "heart" && !R.res) && !(R.id === "blood" && ((y >= 5 && R.pos.y <= 4) || (y <= 4 && R.pos.y >= 5)));
function riftMarkOf(R, x, y, seen, near) {
  const k = tkey(x, y);
  if (R.id === "past") return pastMarkOf(R, x, y, seen, near);
  if (R.id === "gcity") return gcMarkOf(R, x, y, seen, near);
  if (R.id === "gyard") return gyMarkOf(R, x, y, seen, near);
  if (R.id === "crystal") return crMarkOf(R, x, y, seen, near);
  if (R.id === "sand") { const bi = sandBeaconAt(R, x, y); if (bi >= 0 && (seen || near || R.beacons[bi].felt)) return R.beacons[bi].done ? "beaconDone" : "beacon";
    if (R.boss && x === R.boss.x && y === R.boss.y && !sandBossReady(R)) return seen || near ? "sandStir" : ""; }
  if (R.descent && x === R.descent.x && y === R.descent.y && (seen || near) && (!mineDark(R) || R.visited.includes(k))) return "descent";
  if (R.minis[k] && !R.done[k] && (R.visited.includes(k) || near)) return "mini";          // карта разлома минибоссов не показывает
  if (R.boss && x === R.boss.x && y === R.boss.y && (R.id !== "sand" || sandBossReady(R))) return R.bossDead ? (R.chestOpen ? "open" : "chest") : (seen || near || y === R.h - 1) ? "boss" : "";
  if (R.start && x === R.start.x && y === R.start.y && seen) return "exit";
  return "";
}
const RIFT_ICO = {
  descent: `<path d="M-13 -9 H13 L0 12 Z" fill="#c45cff" stroke="#1a0a1e" stroke-width="2"/>`,
  mini: `<circle r="15" fill="#3a0e12" stroke="#e5806f" stroke-width="2"/><text text-anchor="middle" dominant-baseline="central" font-size="20" fill="#f0d0c8">☠</text>`,
  boss: `<circle r="17" fill="#2a0a0e" stroke="#f4d48e" stroke-width="2.5"/><text text-anchor="middle" dominant-baseline="central" font-size="20" fill="#f4d48e">♛</text>`,
  chest: `<rect x="-14" y="-9" width="28" height="20" rx="3" fill="#6a4a1e" stroke="#f4d48e" stroke-width="2"/><path d="M-14 -1 H14" stroke="#f4d48e" stroke-width="2"/><rect x="-3" y="-3" width="6" height="6" fill="#f4d48e"/>`,
  open: `<rect x="-14" y="-4" width="28" height="15" rx="3" fill="#3e2c14" stroke="#8a7648" stroke-width="2"/><path d="M-14 -4 L-10 -14 H14 L14 -4" fill="none" stroke="#8a7648" stroke-width="2"/>`,
  beacon: `<circle r="20" fill="#3a2a10" stroke="#f4d48e" stroke-width="2"/><path d="M-5 14 L-3 -10 H3 L5 14 Z" fill="#b8a070" stroke="#3a2a10" stroke-width="2"/><path d="M-6 -10 H6 L0 -17 Z" fill="#f4a43a"/><path d="M-12 12 Q0 6 12 12" stroke="#e8c870" stroke-width="2.5" fill="none"/>`,
  beaconDone: `<circle r="20" fill="#2a2010" stroke="#6a5a3a" stroke-width="2"/><path d="M-5 14 L-4 4 H4 L5 14 Z" fill="#6a5a3a"/><path d="M-12 10 Q0 2 12 10" stroke="#c8a860" stroke-width="3" fill="none"/>`,
  sandStir: `<circle r="16" fill="none" stroke="#e8c870" stroke-width="2" stroke-dasharray="3 3"/><path d="M-9 0 Q-4 -5 0 0 Q4 5 9 0" stroke="#e8c870" stroke-width="2.5" fill="none"/>`,
  brazier: `<circle r="24" fill="#0e1822" stroke="#9ad0ff" stroke-width="2" stroke-dasharray="4 3" opacity=".9"/><image href="assets/field/brazier-off.svg" x="-24" y="-26" width="48" height="48"/>`,
  brazierLit: `<circle r="26" fill="#ff9a30" opacity=".35"/><circle r="24" fill="none" stroke="#ffb040" stroke-width="2.5"/><image href="assets/field/brazier-on.svg" x="-24" y="-28" width="48" height="48"/>`,
  exit: `<ellipse rx="12" ry="16" fill="#2a0a2e" stroke="#c45cff" stroke-width="2.5"/><ellipse rx="6" ry="10" fill="#c45cff" opacity=".55"/>`,
};
function riftStage() {
  const r = state.run, R = r.rift, D = RIFTS[R.id], { x: px, y: py } = R.pos, parts = [];
  const sq = (x, y, attrs) => `<rect x="${(x - px) * T - T / 2 + 2}" y="${(y - py) * T - T / 2 + 2}" width="${T - 4}" height="${T - 4}" rx="${PX.ok ? 2 : 6}" ${attrs}/>`;
  const at = (x, y, inner) => `<g transform="translate(${(x - px) * T} ${(y - py) * T})">${inner}</g>`;
  const zoneSty = y => R.id === "blood" ? (y <= 4 ? "undead" : "crypt") : R.id === "ice" ? "mines" : R.id === "sand" ? "camp" : R.id === "mine" ? "cave" : "cave";
  const fillOf = (x, y) => R.id === "crystal" ? CR_FILL[crTile(R, x, y)] || "#3a4652" : R.id === "gyard" ? GY_FILL[gyTile(R, x, y)] || "#3c4038" : R.id === "gcity" ? GC_FILL[gcTile(R, x, y)] || "#4a3e30" : R.id === "past" ? PAST_FILL[pastTile(R, x, y)] || "#2f4a2a" : PX.ok ? PX.fill(zoneSty(y), tileHash(x, y + 50)) : R.id === "ice" ? "#3c4a58" : (y <= 4 ? "#494557" : "#4a2a30");
  for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
    if (!riftCell(R, x, y) || Math.abs(x - px) > 4 || Math.abs(y - py) > 4) continue;
    const k = tkey(x, y), cur = x === px && y === py, seen = R.visited.includes(k), near = Math.abs(x - px) + Math.abs(y - py) === 1, go = riftCanStep(R, x, y);
    if (cur) continue;
    const pastSee = (R.id === "crystal" && (near || ["camp", "tent", "shop", "point", "heart"].includes(crTile(R, x, y)))) || (R.id === "gyard" && (near || ["crypt", "cathedral", "tavern", "elder", "cdoor", "chdoor"].includes(gyTile(R, x, y)) || (R.glow && R.glow.x === x && R.glow.y === y))) || (R.id === "gcity" && (near || gcTile(R, x, y) === "palace" || gcTile(R, x, y) === "gate" || (gcTile(R, px, py) === "roof" && Math.max(Math.abs(x - px), Math.abs(y - py)) <= 2))) || R.id === "past" && (near || pastTile(R, x, y) === "roots" && Math.abs(x - px) + Math.abs(y - py) <= 2 || pastTile(R, x, y) === "keeper");
    if (seen || pastSee) parts.push(sq(x, y, `fill="${fillOf(x, y)}" stroke="#6e5634" stroke-width="1.2"${seen ? "" : ` opacity=".7"`}`), R.id === "past" && pastTile(R, x, y) === "roots" ? at(x, y, RIFT_ICO.roots) : "", R.id === "blood" && y >= 5 ? sq(x, y, `fill="#6a0e18" opacity=".28" pointer-events="none"`) : "");
    else parts.push(sq(x, y, `fill="#120c10" stroke="#2c1a20" stroke-width="1.2"`));
    if (R.id === "ice" && seen) parts.push(sq(x, y, `fill="#bfe4ff" opacity=".14" pointer-events="none"`));
    const m = riftMarkOf(R, x, y, seen, near); if (m) parts.push(at(x, y, `<g transform="scale(.9)">${RIFT_ICO[m]}</g>`));
    if (R.id === "past" && near && pastTile(R, x, y) === "roots") parts.push(`<g class="tile-hit" data-rift="roots">${sq(x, y, `fill="transparent"`)}</g>`);
    if (go) parts.push(`<g class="tile-hit" data-rift="move" data-x="${x}" data-y="${y}">${sq(x, y, `fill="${seen ? "rgb(214 166 76 / .14)" : "rgb(120 110 95 / .22)"}" stroke="#f4d48e" stroke-width="1.8" stroke-dasharray="6 5"`)}
      ${seen || m || pastSee ? "" : at(x, y, `<text text-anchor="middle" dominant-baseline="central" font-family="Kelly Slab, Georgia, serif" font-size="22" fill="#f4d48e" opacity=".75">?</text>`)}</g>`);
  }
  parts.push(sq(px, py, `fill="${fillOf(px, py)}" stroke="#f4d48e" stroke-width="2.5"`));
  if (R.id === "blood" && py >= 5) parts.push(sq(px, py, `fill="#6a0e18" opacity=".28"`));
  if (R.id === "ice") parts.push(sq(px, py, `fill="#bfe4ff" opacity=".14"`));
  if (r.light) parts.push(`<circle r="${T * 1.6}" fill="url(#torchGlow)" pointer-events="none"/>`);
  if (R.id === "past" && !R.keeperDead && Math.max(Math.abs(PAST_KEEP.x - px), Math.abs(PAST_KEEP.y - py)) > 3) {          // хранитель виден издалека: стрелка к нему на краю экрана
    const dx = PAST_KEEP.x - px, dy = PAST_KEEP.y - py, k = T * 3.1 / Math.max(Math.abs(dx), Math.abs(dy)), ang = Math.atan2(dy, dx) * 180 / Math.PI;
    parts.push(`<g transform="translate(${dx * k} ${dy * k})" pointer-events="none"><circle r="15" fill="#c4ff6a" opacity=".22"/><g transform="rotate(${ang})"><path d="M-7 -8 L9 0 L-7 8 Z" fill="#c4ff6a" stroke="#1c2a10" stroke-width="1.5"/></g></g>`);
  }
  const here = riftMarkOf(R, px, py, true, true);
  if (here && here !== "descent") parts.push(`<g transform="translate(-16 -16) scale(.6)">${RIFT_ICO[here]}</g>`);
  parts.push(`<g transform="${here && here !== "descent" ? "translate(8 8) scale(.8)" : ""}">${ICON.party}</g>`);
  if (mineDark(R) || gyDark(R)) parts.push(`<rect x="${-T * 4}" y="${-T * 4}" width="${T * 8}" height="${T * 8}" fill="#000" opacity=".55" pointer-events="none"/>`);
  const half = T * 3.6, atStart = R.pos.x === R.start.x && R.pos.y === R.start.y && (R.id !== "mine" || R.level === 1), atBoss = R.boss && px === R.boss.x && py === R.boss.y;
  const part = R.id === "crystal" ? `${CR_NAME[crTile(R, px, py)]} · камертоны ${R.pts.filter(p => p.tuned).length}/3${R.res ? " · резонанс" : ""}${crDark(R) ? " · тьма" : ""}` : R.id === "gyard" ? `${GY_NAME[gyTile(R, px, py)]} · ${gyNight(R) ? "☾" : "☀"} ${R.pt}/10${R.graves.length ? ` · могилы ${R.graves.filter(g => g.dug).length}/${R.graves.length}` : ""}${R.churchKey ? " · ключ" : ""}${R.glow ? ` · свет ${R.glow.left}` : ""}` : R.id === "gcity" ? `${GC_NAME[gcTile(R, px, py)]} · тревога ${R.alarm}/10 · плащи ${R.cloaks}${R.seal ? " · печать" : ""}${R.key ? " · ключ" : ""}${R.smuggler ? " · ключ контрабандиста" : ""}` : R.id === "past" ? `${PAST_NAME[pastTile(R, px, py)]} · след ${R.trail}/10 · ключ-карты ${R.keys}/3` : R.id === "mine" ? `Шахта · уровень ${R.level}/5${mineDark(R) ? " · тьма" : ""}` : R.id === "sand" ? `Пустыня · маяки ${R.beacons.filter(b => b.done).length}/2` : R.id === "blood" ? (py <= 4 ? "Двор крепости" : `Канализация · ряд ${py - 4} из ${R.h - 5}`) : R.id === "ice" ? `Пещера · ряд ${py + 1} из ${R.h}` : "";
  const coldRow = R.cold ? `<div class="rf-cold">${state.party.filter(c => !c.dead).map(c => { const v = R.cold[c.id] || 0; return `<span class="${v >= 8 ? "hi" : v >= 4 ? "mid" : ""}" title="Холод ${v}/10">❄ ${esc(c.name.split(" ")[0])} ${v}</span>`; }).join("")}</div>` : "";
  return `<svg viewBox="${-half} ${-half} ${half * 2} ${half * 2}" id="rf-svg"${(dgUi.shakeUntil || 0) > Date.now() ? ` class="rf-quake"` : ""} role="img" aria-label="${esc(D.name)}"><defs>${ICON_DEFS}</defs>${parts.join("")}</svg>
    <button class="fx-btn corner-btn l" data-rift="map" aria-label="Схема разлома">${ICO_MAP}Карта</button>
    <div class="phase-pill rf-pill" style="top:58px">${esc(part)}</div>${coldRow}
    <div class="rf-bar">
      ${R.id === "past" && R.signs[tkey(px, py)] ? `<button class="fx-btn primary" data-rift="sign">Прочитать табличку</button>` : ""}
      ${R.id === "past" ? pastBar(R, px, py) : ""}
      ${R.id === "gcity" ? gcBar(R, px, py) : ""}
      ${R.id === "gyard" ? gyBar(R, px, py) : ""}${R.id === "crystal" ? crBar(R, px, py) : ""}
      ${brewButtons().map(b => `<button class="fx-btn" data-rift="${b.id}"${b.disabled ? " disabled" : ""}>${b.label}<small>${b.sub}</small></button>`).join("")}
      ${(R.id === "past" && pastTile(R, px, py) === "lab" && !R.natDead) || (R.id === "gcity" && R.pend) || (R.id === "gyard" && gyTile(R, px, py) === "tavern") ? "" : `<button class="fx-btn" data-rift="rest">${ICO_ACT.rest}${R.id === "gcity" ? ({ tavern: "Отдохнуть в таверне", den: "Залечь на дно" })[gcTile(R, px, py)] || "Привал" : R.id === "past" ? ({ stream: "Отдых у ручья", hollow: "Спрятаться в дупле", glade: "Отдохнуть на поляне", lab: "Отдохнуть" })[pastTile(R, px, py)] || "Привал" : R.id === "crystal" && !R.res && ["camp", "tent", "shop"].includes(crTile(R, px, py)) ? "Отдохнуть в лагере" : "Привал"}</button>`}
      ${r.light ? `<button class="fx-btn" data-dg="torch-off"><img src="${artPath("field/torch-on")}" alt="" width="18" height="18">Погасить факел</button>` : `<button class="fx-btn" data-dg="torch-on"${partyTorches() || r.torchLeft > 0 ? "" : " disabled"}><img src="${artPath("field/torch-off")}" alt="" width="18" height="18">Факел (${partyTorches()})</button>`}
      ${R.id === "mine" && !R.dug[R.level + ":" + tkey(px, py)] && shovelsOf().length ? `<button class="fx-btn" data-rift="dig">${ICO_ACT.dig}Копать</button>` : ""}
      ${R.id === "sand" && sandBeaconAt(R, px, py) >= 0 && !R.beacons[sandBeaconAt(R, px, py)].done ? `<button class="fx-btn primary" data-rift="beacon">Раскачать маяк</button>` : ""}
      ${R.id === "mine" && R.descent && px === R.descent.x && py === R.descent.y ? `<button class="fx-btn primary" data-rift="descend">Спуститься ниже<small>назад пути не будет</small></button>` : ""}
      ${atBoss && R.bossDead && !R.chestOpen ? `<button class="fx-btn primary" data-rift="chest">Открыть сундук</button>` : ""}
      ${R.bossDead && R.chestOpen ? `<button class="fx-btn primary" data-rift="exit">Выйти из разлома</button>` : ""}
    </div>`;
}
// 10.11 (автор): карта разлома — находится только в этом разломе (брошенные припасы, 10 %); с ней на схеме виден весь разлом
const riftMapOwned = id => !!((inventory().riftMaps || {})[id]);
function riftMapFind(R) { if (!R || riftMapOwned(R.id) || Math.random() >= 0.1) return ""; (inventory().riftMaps ||= {})[R.id] = true; return `Найдена карта: ${RIFTS[R.id].name}. На схеме теперь виден весь разлом.`; }
function riftMapOverlay() {
  const r = state.run, R = r.rift, D = RIFTS[R.id], full = riftMapOwned(R.id);
  let cells = "";
  for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
    if (!riftCell(R, x, y) || (R.id === "past" && pastTile(R, x, y) === "roots") || (R.id === "gcity" && gcTile(R, x, y) === "palace") || (R.id === "gyard" && ["crypt", "cathedral"].includes(gyTile(R, x, y)) && !(x === 1 && y === 1) && !(x === 13 && y === 1)) || (R.id === "crystal" && crTile(R, x, y) === "heart" && !R.res)) { cells += `<span class="rf-c rf-wall"></span>`; continue; }
    const k = tkey(x, y), cur = R.pos.x === x && R.pos.y === y, seen = full || R.visited.includes(k), near = Math.abs(x - R.pos.x) + Math.abs(y - R.pos.y) === 1;
    const m = riftMarkOf(R, x, y, seen, near), mark = cur ? "●" : { descent: "▼", mini: "☠", boss: "♛", chest: "◆", open: "✓", exit: "◎", beacon: "♜", beaconDone: "·", sandStir: "≈", keeperGlow: "✶", lab: "⌂", sign: "▭", gcGate: "♜", gcOil: "▣", gcOilLit: "♨", gc_tavern: "⌂", gc_den: "☾", gc_market: "$", gy_tavern: "⌂", gy_crypt: "▥", gy_cathedral: "✝", gy_grave: "✧", gy_elder: "☗", gy_coffin: "▥", gy_glow: "✺" }[m] || "";
    cells += `<span class="rf-c${cur ? " rf-cur" : seen ? " rf-seen" : ""}"${R.id === "crystal" && (seen || ["camp", "tent", "shop", "point"].includes(crTile(R, x, y))) && !cur ? ` style="background:${CR_FILL[crTile(R, x, y)]}"` : R.id === "gyard" && (seen || ["tavern", "elder"].includes(gyTile(R, x, y))) && !cur ? ` style="background:${GY_FILL[gyTile(R, x, y)]}"` : R.id === "gcity" && seen && !cur ? ` style="background:${GC_FILL[gcTile(R, x, y)]}"` : R.id === "past" && seen && !cur ? ` style="background:${PAST_FILL[pastTile(R, x, y)]}"` : m === "keeperGlow" ? ` style="color:#c4ff6a"` : ""}>${mark}</span>`;
  }
  return `<div class="mapov" role="dialog" aria-modal="true" aria-label="Схема: ${esc(D.name)}">
    <div class="panel fx-frame enc-panel">
      <div class="ph-head"><h3>${esc(D.name)}</h3><button class="fx-btn" data-rift="map" aria-label="Закрыть схему" style="width:42px;height:42px;padding:0;display:grid;place-items:center">${ICO_X}</button></div>
      <div class="rf-grid${(dgUi.shakeUntil || 0) > Date.now() ? " rf-quake" : ""}" style="grid-template-columns:repeat(${R.w},1fr)">${cells}</div>
      <p class="rf-legend">● отряд · ${R.id === "crystal" ? "⌂ палатка алхимика · $ лавочник · ◇ точка камертона · ♪ камертон · " : R.id === "gyard" ? "⌂ таверна · ☗ дом старосты · ▥ склеп · ✝ церковь · ✧ светящаяся могила · ✺ свет · " : R.id === "gcity" ? "♜ ворота дворца · $ рынок · ⌂ таверна · ☾ притон · ▣ склад масла · " : R.id === "past" ? "✶ хранитель · ⌂ лаборатория · ▭ табличка · ▒ корни · " : R.id === "ice" ? "" : R.id === "sand" ? "♜ маяк · " : "▼ спуск · "} ☠ минибосс · ♛ страж · ◆ сундук · ◎ выход</p>
    </div></div>`;
