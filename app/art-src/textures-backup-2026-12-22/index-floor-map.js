  const S = 40, n = FL().size, cells = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    cells.push(`<rect x="${x * S + 1.5}" y="${y * S + 1.5}" width="${S - 3}" height="${S - 3}" rx="3" fill="${tileFill(x, y)}" stroke="#4e3d27"/>`);
    if (tileType(x, y) === "floor") cells.push(`<g transform="translate(${x * S + S / 2} ${y * S + S / 2}) scale(${S / T})" opacity="${isDark(x, y) ? .35 : 1}">${tileDeco(x, y)}</g>`);
    if (isDark(x, y)) cells.push(`<rect x="${x * S + 1.5}" y="${y * S + 1.5}" width="${S - 3}" height="${S - 3}" rx="3" fill="#000" opacity=".55" pointer-events="none"/>`);
    const ic = tileIcon(x, y);
    if (ic) cells.push(`<g transform="translate(${x * S + S / 2} ${y * S + S / 2}) scale(.95)">${ic}</g>`);
  }
  if (curFloor() === 3 && state.run.f3) for (const [k, tr] of Object.entries(state.run.f3.traps)) if (tr.seen) { const [x, y] = k.split(",").map(Number); cells.push(`<g transform="translate(${x * S + S / 2} ${y * S + S / 2}) scale(${S / T * .9})">${F3_ICON[tr.t]}</g>`); }
  const magic = dgUi.map === "magic", pos = state.run.pos;
  if (magic) cells.push(`<g transform="translate(${pos.x * S + S / 2} ${pos.y * S + S / 2}) scale(.85)"><circle r="17" fill="none" stroke="#9ad0ff" stroke-width="2" opacity=".8"><animate attributeName="r" values="14;19;14" dur="1.6s" repeatCount="indefinite"/></circle>${ICON.party}</g>`);
  return `<div class="mapov" role="dialog" aria-modal="true" aria-label="Карта этажа">
    <div class="panel fx-frame">
      <div class="ph-head"><h3>${magic ? "Магическая карта" : "Карта"} ${curFloor()} этажа</h3>
        <button class="fx-btn" data-dg="close-map" aria-label="Закрыть карту" style="width:42px;height:42px;padding:0;display:grid;place-items:center">${ICO_X}</button></div>
      <svg class="floor" viewBox="-6 -22 ${n * S + 12} ${n * S + 28}">
        <defs>${ICON_DEFS}</defs>
        <text x="${n * S / 2}" y="-9" text-anchor="middle" font-family="Kelly Slab, Georgia, serif" font-size="14" fill="#e5806f">▲ С</text>
        ${cells.join("")}
      </svg>
      <p>${magic ? "Магическая карта: светящаяся метка — где отряд сейчас." : (state.run && state.run.floor === 3 ? "Четыре входных портала — снизу в углах и посередине боковых сторон; наверху посередине — портал дальше (пока не активен). Зоны отличаются цветом плиток. Где стоит отряд, карта не показывает." : state.run && state.run.floor === 2 ? "Порталы по углам: вход внизу слева, выход вверху справа. Особые места рисуются своей клеткой: логова, алтари, склеп, курган, печь, паутина; гнездо ворон и туманная колокольня появляются, когда отряд там побывал. Тёмные квадраты — зоны тьмы. Где стоит отряд, карта не показывает." : "Статуя в центре, порталы по углам; тёмные квадраты вокруг порталов — зоны тьмы. Где стоит отряд, карта не показывает.")}</p>
    </div>
  </div>`;
}

/* ----- время, усталость, голод ----- */
function logRun(t) { const r = state.run; if (!r) return; (r.log ||= []).push({ d: r.day, a: r.act, t }); if (r.log.length > 40) r.log.shift(); }
function tileNote(x, y) {
  const t = tileType(x, y);
  if (t === "statue") return " Центр этажа: статуя у храма.";
  if (t === "portal") return ` ${portalName(x, y)}.`;
  return "";
