// Прогулка от первого лица на весь экран. Общая для планировщика, квартир и парковки.
// Сцену строит вызывающий код; здесь камера, управление, столкновения (Walk) и HUD.
// Плоскость плана: x, y в сантиметрах; сцена: x → X, y → Z.
import * as THREE from 'three';
import { M, newRenderer, disposeTree } from './common.js';

export const HEIGHT_KEY = 'room-planner-height';
const EYE_RATIO = 0.93; // глаза ≈ 93% роста
const FOV = 75;
const MAX_PITCH_START = THREE.MathUtils.degToRad(25);
const WALK_SPEED = 140; // см/с
const RUN_SPEED = 300;
const LOOK_SENS = 0.0022;

let els = null;
let walkRenderer = null;
let run = null; // всё, что живёт только пока открыта прогулка

// ---------- Рост пользователя ----------
export function readSavedHeight() {
  try {
    const v = Number(localStorage.getItem(HEIGHT_KEY));
    return v >= 100 && v <= 230 ? v : 170;
  } catch (e) { return 170; }
}

function saveHeight(v) {
  try { localStorage.setItem(HEIGHT_KEY, String(v)); } catch (e) { /* не страшно */ }
}

// Привязать поле «Ваш рост»: подставить сохранённое значение и запоминать правки.
export function bindHeightInput(input) {
  input.value = readSavedHeight();
  input.addEventListener('change', () => {
    const v = Number(input.value);
    if (Number.isInteger(v) && v >= 100 && v <= 230) saveHeight(v);
  });
}

// ---------- Разметка оверлея (создаётся при первом входе) ----------
function setup() {
  if (els) return els;
  const overlay = document.createElement('div');
  overlay.id = 'scene3d';
  overlay.className = 'scene3d';
  overlay.hidden = true;
  overlay.innerHTML =
    '<canvas id="canvas3d"></canvas><div class="crosshair"></div>' +
    '<div id="hud3d" class="hud3d"><div class="hudCard">' +
    '<h2 id="hudTitle"></h2><p id="hudHelpText"></p>' +
    '<p id="hudInfo" class="hudInfo"></p><p id="hudWarn" class="hudWarn"></p>' +
    '<div class="hudButtons"><button type="button" class="btn primary" id="start3d"></button>' +
    '<button type="button" class="btn" id="exit3d"></button></div></div></div>';
  document.body.appendChild(overlay);
  els = {
    overlay,
    canvas: overlay.querySelector('#canvas3d'),
    hud: overlay.querySelector('#hud3d'),
    title: overlay.querySelector('#hudTitle'),
    help: overlay.querySelector('#hudHelpText'),
    info: overlay.querySelector('#hudInfo'),
    warn: overlay.querySelector('#hudWarn'),
    start: overlay.querySelector('#start3d'),
    exit: overlay.querySelector('#exit3d'),
  };
  els.start.addEventListener('click', lock);
  els.exit.addEventListener('click', close);
  return els;
}

export const isOpen = () => !!run;

// opts:
//   height     — рост пользователя, см
//   ceiling    — высота потолка, см
//   bounds     — { width, length } области, по которой можно ходить
//   obstacles  — предметы/стены { x, y, w, l, rot } — для Walk.collide
//   spawn      — { x, y } точка появления (null — встать негде)
//   lookAt     — { x, y } куда смотреть сначала (по умолчанию дальний угол)
//   title      — заголовок карточки
//   build      — async () => THREE.Scene (вызывается после показа оверлея)
//   onError    — (ключ перевода) => void
export async function enter(opts) {
  if (run) return;
  const e = setup();
  const fail = opts.onError || ((key) => window.alert(t(key)));

  const height = Number(opts.height);
  if (!Number.isInteger(height) || height < 100 || height > 230) return fail('badHeight');
  saveHeight(height);
  if (!opts.spawn) return fail('noSpawn');

  // Полный экран запрашиваем сразу, пока действует клик пользователя
  e.title.textContent = opts.title || t('hudTitle');
  e.help.textContent = t('hudHelp');
  e.start.textContent = t('hudStart');
  e.exit.textContent = t('exit3d');
  e.overlay.hidden = false;
  document.documentElement.classList.add('in3d');
  if (e.overlay.requestFullscreen) e.overlay.requestFullscreen().catch(() => { /* остаёмся в окне */ });

  const { bounds, obstacles, spawn } = opts;
  let eye = Math.round(height * EYE_RATIO);
  e.warn.textContent = '';
  if (eye > opts.ceiling - 5) {
    e.warn.textContent = t('tooTall', { eye, room: opts.ceiling });
    eye = opts.ceiling - 5;
  }
  e.info.textContent = t('loading');

  if (!walkRenderer) walkRenderer = newRenderer(e.canvas);
  const scene = await opts.build();

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 1500);
  camera.rotation.order = 'YXZ';

  // Взгляд: на заданную точку или на самый дальний угол, с наклоном вниз
  const corners = [[0, 0], [bounds.width, 0], [0, bounds.length], [bounds.width, bounds.length]];
  const far = opts.lookAt
    ? [opts.lookAt.x, opts.lookAt.y]
    : corners.reduce((a, b) =>
      Math.hypot(b[0] - spawn.x, b[1] - spawn.y) > Math.hypot(a[0] - spawn.x, a[1] - spawn.y) ? b : a);
  const yaw = Math.atan2(-(far[0] - spawn.x), -(far[1] - spawn.y));
  const dist = Math.max(1, Math.hypot(far[0] - spawn.x, far[1] - spawn.y));
  const pitch = -Math.min(MAX_PITCH_START, Math.atan2(eye, dist));

  e.info.textContent = t('eyeInfo', { eye });

  run = {
    room: bounds, items: obstacles, scene, camera, eye,
    pos: { ...spawn },
    yaw, pitch,
    keys: new Set(),
    last: performance.now(),
    raf: 0,
    wasFullscreen: !!document.fullscreenElement,
  };
  window.__walk = run; // для отладки и проверки

  addListeners();
  resize();
  e.hud.hidden = false;
  run.raf = requestAnimationFrame(frame);
}

export function close() {
  if (!run) return;
  cancelAnimationFrame(run.raf);
  removeListeners();
  disposeTree(run.scene);
  run = null;
  window.__walk = null;
  if (document.pointerLockElement) document.exitPointerLock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  els.overlay.hidden = true;
  document.documentElement.classList.remove('in3d');
}

function frame(now) {
  if (!run) return;
  const dt = Math.min(0.05, (now - run.last) / 1000);
  run.last = now;

  const k = run.keys;
  let fwd = 0;
  let side = 0;
  if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
  if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) side += 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1;

  if (fwd || side) {
    const len = Math.hypot(fwd, side);
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? RUN_SPEED : WALK_SPEED) * dt;
    const s = Math.sin(run.yaw);
    const c = Math.cos(run.yaw);
    // камера при yaw = 0 смотрит в −Z (вверх по плану)
    const dx = ((-s * fwd + c * side) / len) * speed;
    const dy = ((-c * fwd - s * side) / len) * speed;
    run.pos = window.Walk.collide(run.pos, { dx, dy }, run.room, run.items);
  }

  run.camera.position.set(run.pos.x * M, run.eye * M, run.pos.y * M);
  run.camera.rotation.set(run.pitch, run.yaw, 0);
  walkRenderer.render(run.scene, run.camera);
  run.raf = requestAnimationFrame(frame);
}

function resize() {
  if (!run) return;
  const w = els.overlay.clientWidth || window.innerWidth;
  const h = els.overlay.clientHeight || window.innerHeight;
  walkRenderer.setSize(w, h, false);
  run.camera.aspect = w / h;
  run.camera.updateProjectionMatrix();
}

function onMouseMove(e) {
  if (!run || document.pointerLockElement !== els.canvas) return;
  run.yaw -= e.movementX * LOOK_SENS;
  run.pitch = Math.max(-1.48, Math.min(1.48, run.pitch - e.movementY * LOOK_SENS));
}

function onKeyDown(e) {
  if (!run) return;
  if (e.code === 'Escape' && document.pointerLockElement !== els.canvas && !document.fullscreenElement) {
    close();
    return;
  }
  run.keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
}

function onKeyUp(e) {
  if (run) run.keys.delete(e.code);
}

function onLockChange() {
  if (!run) return;
  const locked = document.pointerLockElement === els.canvas;
  els.hud.hidden = locked;
  els.overlay.classList.toggle('locked', locked);
  if (!locked) run.keys.clear();
}

function onFullscreenChange() {
  if (!run) return;
  if (document.fullscreenElement === els.overlay) run.wasFullscreen = true;
  else if (run.wasFullscreen) close(); // вышли из полного экрана — выходим из 3D
  resize();
}

function lock() {
  if (els.canvas.requestPointerLock) {
    const p = els.canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  }
}

function onBlur() {
  if (run) run.keys.clear();
}

function addListeners() {
  window.addEventListener('resize', resize);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  window.addEventListener('blur', onBlur);
  els.canvas.addEventListener('click', lock);
}

function removeListeners() {
  window.removeEventListener('resize', resize);
  document.removeEventListener('mousemove', onMouseMove);
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  document.removeEventListener('pointerlockchange', onLockChange);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  window.removeEventListener('blur', onBlur);
  els.canvas.removeEventListener('click', lock);
}
