/* Правила игры без картинки: загружает скрипты в том же порядке, что index.html, и возвращает их общее окно. */
const fs = require("fs"), vm = require("vm"), path = require("path");
module.exports = () => { const c = { console, Math, Set, Map, Object }; c.window = c; vm.createContext(c); for (const f of ["art", "data", "figure", "props", "beasts", "town", "sights", "land", "foes", "map", "world", "brawl"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../js", f + ".js"), "utf8"), c, { filename: f + ".js" }); return c; };
