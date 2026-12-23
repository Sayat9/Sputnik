# Копия рисунков предметов до переделки 23.12.2026 (состояние коммита 554b323, v200)

- `index.html.full.gz` — весь index.html того дня.
- `index-map-textures.js` — карта лабиринта: `PX` (плитки, мелкие значки `S`, особые клетки `B`), `tileBig`, `tileDeco`, `ICON`.
- `index-marks.js` — метки разломов `RIFT_ICO` и 3 этажа `F3_ICON`.
- `assets/js/battle-data.js` (`D.SVG`, `D.SVG_ALT`, `D.pool` — предметы поля сбоку), `battle-ui.js`, `battle-top.js`; `assets/css/battle.css`; `assets/field/*brazier*`.

Быстро вернуть старые предметы везде: убрать из index.html строку `<script src="assets/js/art-top.js…">` — прежние рисунки остались в коде как запасные.
Только в бою: Настройки → «Вид боя: портреты». Вернуть файлы целиком: `git show 554b323:app/<файл>`.
Папка в приложение не попадает: сборка берёт только `index.html` и `assets/`.
