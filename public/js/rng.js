// Детерминированный генератор случайных чисел: одна и та же строка-зерно даёт один и тот же результат.
// Нужен, чтобы планировка квартиры не менялась от запроса к запросу. Без DOM, работает в браузере и в Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RNG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // FNV-1a: строка → 32-битное число
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // mulberry32: число → функция, выдающая числа [0, 1)
  function mulberry32(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function create(seed) {
    const next = mulberry32(hash(String(seed)));
    return {
      next,
      // целое от a до b включительно
      int: (a, b) => a + Math.floor(next() * (b - a + 1)),
      // целое от a до b включительно, кратное step
      step(a, b, step) {
        const n = Math.floor((b - a) / step);
        return a + Math.floor(next() * (n + 1)) * step;
      },
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      chance: (p) => next() < p,
      shuffle(arr) {
        const out = arr.slice();
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
      },
    };
  }

  return { hash, mulberry32, create };
});
