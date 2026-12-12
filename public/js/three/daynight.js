// Плавная смена дня и ночи (~1,6 с): небо, туман, общий свет и солнце, свечение окон, светодиоды
// фасада, фонари, сила bloom. Меняются только цвета и интенсивности — шейдеры не перекомпилируются.
// Использование: const dn = createDayNight({ scene, hemi, sun, view, onApply });
//   dn.set('night') — плавно (true, если нужна анимация кадрами); dn.update(dt) в цикле кадров;
//   dn.toggle(); dn.mode; dn.value (0 — день, 1 — ночь).
import * as THREE from 'three';
import { skyUniforms } from './hitech.js';
import { setWorldNight } from '../world3d.js';
import { PALETTE, getTime, setTime, lerp, smooth } from './palette.js';

const DURATION = 1.6;
const tmp = new THREE.Color();
const mixHex = (a, b, t, out) => out.set(a).lerp(tmp.set(b), t);
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// hemiScale — доля общего света (в туре почти всё освещают лампы комнат, поэтому меньше)
// bloomScale — доля свечения (в помещениях тура меньше: иначе блики от каждой светодиодной ленты)
export function createDayNight({ scene, hemi, sun, view, onApply, hemiScale = 1, bloomScale = 1 }) {
  // отражения окружения (RoomEnvironment) ночью почти гаснут, иначе город светится сам собой
  const envDay = scene && scene.environment ? scene.environmentIntensity : 0;
  let value = getTime() === 'night' ? 1 : 0;
  let target = value;
  const D = PALETTE.day;
  const N = PALETTE.night;

  function apply(v) {
    const t = smooth(v);
    mixHex(D.skyTop, N.skyTop, t, skyUniforms.top.value);
    mixHex(D.skyHorizon, N.skyHorizon, t, skyUniforms.horizon.value);
    mixHex(D.skyBottom, N.skyBottom, t, skyUniforms.bottom.value);
    skyUniforms.night.value = t;
    if (scene && scene.fog) {
      mixHex(D.fog, N.fog, t, scene.fog.color);
      scene.fog.near = lerp(D.fogNear, N.fogNear, t);
      scene.fog.far = lerp(D.fogFar, N.fogFar, t);
    }
    if (scene && scene.background && scene.background.isColor) mixHex(D.skyHorizon, N.skyHorizon, t, scene.background);
    if (scene && scene.environment) scene.environmentIntensity = lerp(envDay, envDay * N.envK, t);
    if (hemi) {
      mixHex(D.hemiSky, N.hemiSky, t, hemi.color);
      mixHex(D.hemiGround, N.hemiGround, t, hemi.groundColor);
      hemi.intensity = lerp(D.hemi, N.hemi, t) * hemiScale;
    }
    if (sun) {
      mixHex(D.sun, N.sun, t, sun.color);
      sun.intensity = lerp(D.sunI, N.sunI, t);
    }
    setWorldNight(t);
    if (view) view.setBloom(lerp(D.bloom, N.bloom, t) * bloomScale);
    if (onApply) onApply(t);
  }

  const api = {
    get mode() { return target >= 0.5 ? 'night' : 'day'; },
    get value() { return value; },
    // true — переход начат и требует кадров (вызывать update)
    set(mode, opts = {}) {
      target = mode === 'night' ? 1 : 0;
      if (opts.save !== false) setTime(mode);
      if (opts.animate === false || reduced()) {
        value = target;
        apply(value);
        return false;
      }
      return value !== target;
    },
    toggle() { return api.set(api.mode === 'night' ? 'day' : 'night'); },
    // шаг анимации; возвращает true, пока переход не закончен
    update(dt) {
      if (value === target) return false;
      const step = Math.min(dt, 0.05) / DURATION;
      value = target > value ? Math.min(target, value + step) : Math.max(target, value - step);
      apply(value);
      return value !== target;
    },
    get animating() { return value !== target; },
  };
  apply(value);
  return api;
}
