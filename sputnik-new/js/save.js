/* Сохранение игры. Оно одно: новая игра заменяет прежнюю. Пишется само — через EVERY после перемен, при сворачивании и при выходе.
   Хранит мир целиком (World.pack), id своего героя и status (solo или host). Открытая часть карты — у самого героя (seen). Игрок в чужой комнате ничего не пишет: его героя хранит ведущий.
   Изменился вид данных так, что старое сохранение не прочитать, — увеличь V. */
(function () {
  const KEY = "sputnik-new.save.v1", V = 1, EVERY = 5000; let dirty = false, get = () => null;
  const Save = window.Save = {
    time: 0, failed: false,                                                             // когда записано в последний раз; не дали записать
    read() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.v === V && s.world && s.world.heroes[s.id].hero ? s : null; } catch (e) { return null; } },
    touch() { dirty = true; },
    now() { const d = get(); dirty = false; if (!d) return; try { Save.time = Date.now(); localStorage.setItem(KEY, JSON.stringify({ v: V, time: Save.time, ...d })); Save.failed = false; } catch (e) { Save.failed = true; } },
    auto(f) { get = f; setInterval(() => dirty && Save.now(), EVERY); addEventListener("pagehide", Save.now); document.addEventListener("visibilitychange", () => document.hidden && Save.now()); },
  };
})();
