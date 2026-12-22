    if (u.side !== "hero" || !B.S || !B.S.cold) return;
    if (gearOn(u, "hands", "frost-gloves") || gearOn(u, "hands2", "frost-gloves")) { const gk = u.hero.id + "~g", m = (B.S.cold[gk] || 0) + 1; B.S.cold[gk] = m % 2; if (m >= 2) await B.addCold(u, -1); }          // рукавицы северянина: раз в 2 хода −1 холод
    const bb = B.S.bigBrazier;
    if (litNear(u, 1)) await B.addCold(u, -1);
  };
  // нарисованные картинки факелов и жаровен (assets/field/*.webp), когда они появятся в RASTER, заменяют SVG на поле боя
  for (const [t, f] of [["brazier", "brazier-off"], ["brazierLit", "brazier-on"], ["bigBrazier", "big-brazier-on"], ["bigBrazierOut", "big-brazier-off"]]) D.SVG[t] = `<image href="${typeof artPath === "function" ? artPath("field/" + f) : "assets/field/" + f + ".svg"}" x="0" y="0" width="100" height="100"/>`;          // рисунки assets/field/*.svg (07.11)
  Object.assign(D.essCd, { "ice-imp": 3, "frost-beetle": 3, "snow-hunter": 3, "ice-spirit": 3, "mammoth-calf": 3, "ice-deer": 4, "half-troll": 4 });
  Object.assign(D.monTune, {
    "ice-imp": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.25 }, "frost-beetle": { role: "brute", focus: ["cluster", "nearest"], noFlee: true },
    "snow-hunter": { role: "skirmish", focus: ["weak", "nearest"], fleeHp: 0.3 }, "ice-spirit": { role: "ranged", keep: 2, focus: ["nearest"], noFlee: true },
      if (g) g.refresh(); return true; },
    ai(u) { return (u.calls || 0) < 2 && B.S.round % 2 === 1 ? (u.calls = (u.calls || 0) + 1, { score: 11 }) : null; },
  };
  /* ===== Чаща прошлого: стражи 6 класса (хранитель, натуралист), Луна, корни, диалоги (08.11) ===== */
  Object.assign(D.essCd, { "fallen-keeper": 4, naturalist: 5, luna: 2 });
  Object.assign(D.monTune, { "fallen-keeper": { role: "brute", focus: ["cluster", "nearest"], noFlee: true }, naturalist: { role: "brute", focus: ["weak", "nearest"], noFlee: true }, luna: { role: "brute", focus: ["weak", "nearest"], noFlee: true } });
  D.terrain.roots = { name: "Корни", cost: 2, flammable: true, note: "Труднопроходимы. Горючие." };
  D.SVG.roots = '<path d="M10 90 Q30 60 18 20 M38 94 Q46 60 36 12 M64 94 Q56 58 70 14 M88 88 Q72 60 84 22 M14 54 Q50 40 88 58 M10 76 Q50 66 92 78" stroke="#7a4e24" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M20 34 Q50 26 80 36" stroke="#5a3616" stroke-width="5" fill="none"/>';
  const rootsAt = (x, y, rounds) => { const S = B.S; if (!S.cells[y] || x < 0 || x >= B.W) return; const c = S.cells[y][x]; if (c && c !== "bush" && c !== "roots" && !(D.terrain[c] || {}).thicket) return; S.cells[y][x] = "roots"; (S.tmpRoots ||= []).push({ x, y, until: S.round + rounds, prev: c === "roots" ? null : c }); };
  const clearRoots = (x, y) => { const S = B.S; if (S.cells[y] && S.cells[y][x] === "roots") { const rec = (S.tmpRoots || []).find(r => r.x === x && r.y === y); S.cells[y][x] = rec ? rec.prev || null : null; S.tmpRoots = (S.tmpRoots || []).filter(r => !(r.x === x && r.y === y)); } };
  const prevRoundRoots = B.onRound;
