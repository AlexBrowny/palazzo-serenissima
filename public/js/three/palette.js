// Время суток в 3D: палитры дня и ночи и общее состояние (главная и тур видят одно и то же).
// При первом визите время берётся из темы сайта (тёмная — ночь, светлая — день), дальше — выбор
// пользователя из localStorage. Смена — событие 'scenetimechange'.
const KEY = 'scene-time';

export const PALETTE = {
  day: {
    skyTop: 0x5f95d6, skyHorizon: 0xdde8f1, skyBottom: 0xcbd3da,
    fog: 0xdae3eb, fogNear: 260, fogFar: 760,
    hemiSky: 0xf3f7ff, hemiGround: 0xb8bfc6, hemi: 1.3,
    sun: 0xfff2df, sunI: 2.7,
    bloom: 0.12,
  },
  night: {
    skyTop: 0x01030a, skyHorizon: 0x10243a, skyBottom: 0x05080d,
    fog: 0x0a1421, fogNear: 200, fogFar: 640,
    hemiSky: 0x2c4366, hemiGround: 0x080b10, hemi: 0.42,
    sun: 0x9db6dc, sunI: 0.3,
    envK: 0.15, // доля отражений окружения ночью
    bloom: 0.45,
  },
};

export function getTime() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'day' || v === 'night') return v;
  } catch (e) { /* ниже — по теме */ }
  return document.documentElement.dataset.theme === 'light' ? 'day' : 'night';
}

export function setTime(mode) {
  const v = mode === 'night' ? 'night' : 'day';
  try { localStorage.setItem(KEY, v); } catch (e) { /* не запомнится */ }
  document.dispatchEvent(new CustomEvent('scenetimechange', { detail: v }));
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
