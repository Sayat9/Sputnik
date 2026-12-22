# Копия текстур до переделки 22.12.2026 (состояние коммита 9f77cc6)

- `index.html.full.gz` — весь index.html того дня.
- `index-map-textures.js` — плитки карты (`TILE_TINT`, `DECO`, `PX`, `tileStyle`, `tileBig`, `tileFill`, `tileDeco`, `ICON_DEFS`).
- `index-rift-stage.js`, `index-rift-colors.txt` — карта разлома и цвета её клеток; `index-floor-map.js` — карта этажа.
- `assets/js/battle-data.js` (`D.SVG`), `battle-env.js`, `battle-ui.js` (`bgSvg`, `renderCells`), `battle-ess2-terrain-lines.js`; `assets/css/battle.css`; `assets/field/*`.

Вернуть всё разом: `git show 9f77cc6:app/index.html` и те же файлы из `assets/` этого коммита; вернуть часть — скопировать нужный блок отсюда.
Папка в приложение не попадает: сборка берёт только `index.html` и `assets/`.
