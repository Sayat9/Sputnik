"""Выпуск версии: python3 tools/release.py "что нового". Телефоны увидят её после push.
Пишет js/version.js (номер в меню) и version.txt (номер, адрес обновлений, контрольные суммы).
--url АДРЕС — сменить адрес обновлений. Сначала новую версию надо выложить и по старому адресу: её адрес станет следующим.
--check — только проверить, что version.txt соответствует файлам."""
import datetime, hashlib, pathlib, sys
R = pathlib.Path(__file__).resolve().parent.parent
V = R / "version.txt"
def files():
    l = [R / "index.html"] + [p for d in ("css", "js", "fonts", "assets") for p in sorted((R / d).rglob("*")) if p.is_file()]
    return "".join(f"file={hashlib.sha256(p.read_bytes()).hexdigest()} {p.relative_to(R).as_posix()}\n" for p in l)
old = V.read_text(encoding="utf8") if V.exists() else ""
head = dict(l.split("=", 1) for l in old.splitlines() if not l.startswith("file="))
a = sys.argv[1:]
if a == ["--check"]:
    if not old.endswith(files()): sys.exit("version.txt устарел: сначала python3 tools/release.py \"что нового\"")
    sys.exit()
url = head.get("url", "")
if "--url" in a: i = a.index("--url"); url = a[i + 1].rstrip("/") + "/"; del a[i:i + 2]
if len(a) != 1 or not url.startswith("https://"): sys.exit(__doc__)
n = int(head.get("version", 2)) + 1; date = datetime.date.today().strftime("%d.%m.%Y")
(R / "js/version.js").write_text(f'window.VERSION = {{ n: {n}, date: "{date}" }};\n', encoding="utf8")
V.write_text(f"version={n}\nurl={url}\ndate={date}\nnotes={' '.join(a[0].split())}\n" + files(), encoding="utf8")
print(f"версия {n}, {date}, {url}")
