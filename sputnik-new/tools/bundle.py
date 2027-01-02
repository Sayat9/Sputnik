"""Собирает игру в один HTML-файл (картинки и шрифты внутри): python3 tools/bundle.py <куда>"""
import base64, json, pathlib, re, sys
R = pathlib.Path(__file__).resolve().parent.parent
T = {".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2"}
uri = lambda p: f"data:{T[p.suffix]};base64," + base64.b64encode(p.read_bytes()).decode()
rd = lambda p: (R / p).read_text(encoding="utf8")
def once(s, a, b):
    assert s.count(a) == 1, a
    return s.replace(a, b)
css = re.sub(r"url\(\.\./(fonts/[^)]+)\)", lambda m: f"url({uri(R / m[1])})", rd("css/style.css"))
pack = {str(p.relative_to(R)): uri(p) for p in sorted((R / "assets").rglob("*")) if p.suffix in T}
app = once(rd("js/app.js"), "app.innerHTML = VIEW[S.screen]()", "app.innerHTML = IMG(VIEW[S.screen]())")
app = once(app, "el.innerHTML = S.win ?", "el.innerHTML = !S.win ? \"\" : IMG(")
app = once(app, "</section>` : \"\"; const n", "</section>`); const n")
app = once(app, "el.innerHTML = DECK[S.panel]()", "el.innerHTML = IMG(DECK[S.panel]())")
img = "const PACK = " + json.dumps(pack) + ";\nconst IMG = h => h.replace(/assets\\/[\\w\\/.-]+/g, p => PACK[p] || p);\n"
h = once(rd("index.html"), '<link rel="stylesheet" href="css/style.css">', "<style>" + css + "</style>")
h = once(h, "<script src=\"js/version.js", "<script>window.NO_NET = true;</script>\n<script src=\"js/version.js")   # страница закрыта от сети
h = once(h, "assets/logo.png", pack["assets/logo.png"])
for n in ("version", "art", "data", "figure", "props", "beasts", "town", "sights", "land", "foes", "net", "world", "brawl", "party", "save", "stick", "map", "atlas", "app"):
    h = once(h, f'<script src="js/{n}.js"></script>', "<script>\n" + (img + app if n == "app" else rd(f"js/{n}.js")) + "</script>")
pathlib.Path(sys.argv[1]).write_text(h, encoding="utf8")
