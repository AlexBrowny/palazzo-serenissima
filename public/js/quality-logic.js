// Когда снижать качество 3D: чистая логика без DOM (браузер и Node, покрыта тестами).
// Кадры считаются окнами по WINDOW_MS только во время непрерывной анимации (тур, вступление,
// вращение): если между кадрами пауза больше GAP_MS, окно начинается заново. Три окна подряд
// ниже LOW_FPS — пора перейти в режим «Быстрее». Если качество уже снижали автоматически
// или пользователь сам выбрал «Быстрее», ничего не меняем.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QualityLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LOW_FPS = 40;
  const WINDOWS = 3;
  const WINDOW_MS = 2000;
  const GAP_MS = 400;

  // Счётчик кадров: tick(now) возвращает FPS закрытого окна или null
  function createMeter() {
    let start = 0;
    let last = -Infinity;
    let frames = 0;
    return {
      tick(now) {
        if (now - last > GAP_MS) { start = now; frames = 0; } // анимация прервалась — окно заново
        last = now;
        frames++;
        if (now - start < WINDOW_MS) return null;
        const fps = ((frames - 1) * 1000) / (now - start);
        start = now;
        frames = 1;
        return fps;
      },
    };
  }

  // history — FPS последних окон; state — { quality: 'high' | 'fast', auto: boolean }
  function decide(history, state) {
    if (!state || state.quality !== 'high' || state.auto) return 'keep';
    const last = history.slice(-WINDOWS);
    if (last.length < WINDOWS) return 'keep';
    return last.every((f) => f < LOW_FPS) ? 'downgrade' : 'keep';
  }

  return { LOW_FPS, WINDOWS, WINDOW_MS, GAP_MS, createMeter, decide };
});
