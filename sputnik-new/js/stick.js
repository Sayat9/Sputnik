/* Движение вне боя: джойстик (#stick на нижней панели) и стрелки клавиатуры.
   Джойстик: потянул слегка — шаг, сильно — бег. Стрелки: нажал — одна клетка, держишь дольше HOLD — бег; две сразу — по диагонали.
   Направление a — восьмые доли круга от севера по часовой (0 — вверх, 2 — вправо), дробное. Куда именно ступить, решает карта. */
(function () {
  const DEAD = .2, RUN = .78, WALK = .68, HOLD = 200, ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  const turn = (x, y) => (Math.atan2(x, -y) / (Math.PI / 4) + 8) % 8, keys = new Set(); let on = {}, pid = null, run = false, timer = 0, held = false;
  const el = () => document.getElementById("stick"), knob = (x, y) => { const s = el(); if (s) { s.style.setProperty("--x", x + "px"); s.style.setProperty("--y", y + "px"); s.classList.toggle("run", run); } };
  function pull(e) {
    const r = el().getBoundingClientRect(), R = r.width * .3, x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y), t = Math.min(1, d / R);
    run = t > (run ? WALK : RUN); knob(d ? x / d * t * R : 0, d ? y / d * t * R : 0); on.steer(t < DEAD ? null : { a: turn(x, y), run });
  }
  const press = () => { let x = 0, y = 0; for (const k of keys) { x += ARROWS[k][0]; y += ARROWS[k][1]; } return x || y ? turn(x, y) : null; };
  const go = () => { const a = press(); on.steer(a == null ? null : { a, run: true }); };
  const drop = () => { const was = pid != null || keys.size; pid = null; run = held = false; keys.clear(); clearTimeout(timer); knob(0, 0); if (was) on.steer(null); };
  window.Stick = {
    drop,
    // steer({a, run} | null) — идти, пока не отпустят; step(a) — одна клетка; can() — сейчас можно управлять
    init(o) {
      on = o; const end = e => { if (e.pointerId === pid) drop(); };
      document.addEventListener("pointerdown", e => { const s = e.target.closest && e.target.closest("#stick"); if (!s || pid != null || !on.can()) return; e.preventDefault(); drop(); pid = e.pointerId; try { s.setPointerCapture(pid); } catch (x) { /* палец уже убран */ } pull(e); });
      document.addEventListener("pointermove", e => { if (e.pointerId === pid && el()) pull(e); });
      for (const k of ["pointerup", "pointercancel"]) document.addEventListener(k, end);
      document.addEventListener("keydown", e => {
        if (!ARROWS[e.key] || e.ctrlKey || e.altKey || e.metaKey || !on.can()) return; e.preventDefault(); if (e.repeat || keys.has(e.key) || pid != null) return;
        keys.add(e.key); if (held) return go(); const a = press(); if (a != null) on.step(a); clearTimeout(timer); timer = setTimeout(() => { held = true; go(); }, HOLD);
      });
      document.addEventListener("keyup", e => { if (!keys.delete(e.key)) return; if (!keys.size) { clearTimeout(timer); held = false; on.steer(null); } else if (held) go(); });
      addEventListener("blur", drop); document.addEventListener("visibilitychange", drop);
    },
  };
})();
