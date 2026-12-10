// Прогулка от первого лица на весь экран. Общая для планировщика, квартир, парковки и тура по дому.
// Сцену строит вызывающий код; здесь камера, управление, столкновения (Walk), HUD, подсказки
// «E — открыть дверь», плавное затемнение между этажами и высота пола под ногами (лестницы).
// Плоскость плана: x, y в сантиметрах; сцена: x → X, y → Z, высота пола base (см) → Y.
import * as THREE from 'three';
import { M, disposeTree, applyEnvironment } from './common.js';
import { createView } from './renderkit.js';

export const HEIGHT_KEY = 'room-planner-height';
const EYE_RATIO = 0.93; // глаза ≈ 93% роста
const FOV = 75;
const MAX_PITCH_START = THREE.MathUtils.degToRad(25);
const WALK_SPEED = 140; // см/с
const RUN_SPEED = 300;
const LOOK_SENS = 0.0022;
const SEE_ANGLE = 0.5; // cos угла обзора для «навёл и нажал»

let els = null;
let walkRenderer = null;
let walkView = null;
let run = null; // всё, что живёт только пока открыта прогулка
let toastTimer = 0;

// ---------- Рост пользователя ----------
// Вид прогулки (рендерер со свечением): нужен туру для дня и ночи
export const getView = () => walkView;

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
    '<div id="hint3d" class="hint3d" hidden></div><div id="toast3d" class="toast3d" hidden></div>' +
    '<div id="panel3d" class="panel3d" hidden></div><div id="fade3d" class="fade3d"></div>' +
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
    hint: overlay.querySelector('#hint3d'),
    toast: overlay.querySelector('#toast3d'),
    panel: overlay.querySelector('#panel3d'),
    fade: overlay.querySelector('#fade3d'),
  };
  els.start.addEventListener('click', lock);
  els.exit.addEventListener('click', close);
  return els;
}

export const isOpen = () => !!run;
export const getRun = () => run;

// Короткое сообщение внизу экрана
export function toast(text, ms = 2600) {
  if (!els) return;
  els.toast.textContent = text;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

// Панель справа (кнопки лифта и т. п.): html или null, чтобы убрать
export function setPanel(html) {
  if (!els) return;
  if (html == null) { els.panel.hidden = true; return; }
  if (els.panel.dataset.html !== html) { els.panel.innerHTML = html; els.panel.dataset.html = html; }
  els.panel.hidden = false;
}
export const panelElement = () => els && els.panel;

// Затемнить экран (true) или вернуть изображение (false); промис завершается после перехода
export function fade(on, ms = 450) {
  return new Promise((resolve) => {
    if (!els) return resolve();
    els.fade.style.transition = `opacity ${ms}ms ease`;
    els.fade.style.opacity = on ? '1' : '0';
    setTimeout(resolve, ms);
  });
}

// Подменить сцену и препятствия на лету (другой этаж); игрок остаётся на месте
export function replaceScene(scene, obstacles) {
  if (!run) return;
  run.scene = scene;
  if (obstacles) run.items = obstacles;
}

// Переставить игрока: pos {x, y}, base — высота пола (см), yaw/pitch — взгляд
export function teleport(p) {
  if (!run) return;
  if (p.pos) run.pos = { ...p.pos };
  if (p.base != null) run.base = p.base;
  if (p.yaw != null) run.yaw = p.yaw;
  if (p.pitch != null) run.pitch = p.pitch;
}

// Угол обзора по направлению на точку плана
export function yawTo(from, to) {
  return Math.atan2(-(to.x - from.x), -(to.y - from.y));
}

// opts:
//   height     — рост пользователя, см
//   ceiling    — высота потолка, см (для ограничения глаз)
//   bounds     — { width, length[, x0, y0] } области, по которой можно ходить
//   obstacles  — предметы/стены { x, y, w, l, rot } — для Walk.collide; массив можно менять на лету
//   spawn      — { x, y } точка появления (null — встать негде)
//   base       — высота пола под ногами, см (по умолчанию 0)
//   heightAt   — (pos, base) => новая высота пола (лестницы)
//   lookAt     — { x, y } куда смотреть сначала (по умолчанию дальний угол)
//   interactables — () => [{ x, y, z?, reach, label, action }] — то, с чем можно взаимодействовать (E / клик)
//   hotkeys    — { KeyF: () => … } дополнительные клавиши
//   onFrame    — (dt, run) каждый кадр
//   onClose    — после выхода
//   keepScene  — не освобождать сцену при выходе (её освободит вызывающий код)
//   title, help — заголовок и подсказка карточки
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
  e.help.textContent = opts.help || t('hudHelp');
  e.start.textContent = t('hudStart');
  e.exit.textContent = t('exit3d');
  e.overlay.hidden = false;
  e.fade.style.transition = 'none';
  e.fade.style.opacity = '0';
  e.hint.hidden = true;
  e.panel.hidden = true;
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

  // Без WebGL или при ошибке сборки сцены оверлей не должен залипнуть: убираем его и сообщаем
  let scene;
  try {
    if (!walkView) {
      walkView = createView(e.canvas, { bloom: 0.45 });
      walkRenderer = walkView.renderer;
    }
    scene = await opts.build();
    applyEnvironment(walkRenderer, scene, 0.22);
  } catch (err) {
    console.error(err);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    e.overlay.hidden = true;
    document.documentElement.classList.remove('in3d');
    if (opts.onClose) opts.onClose();
    return fail('webglError');
  }

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 1500);
  camera.rotation.order = 'YXZ';

  // Взгляд: на заданную точку или на самый дальний угол, с наклоном вниз
  const x0 = bounds.x0 || 0;
  const y0 = bounds.y0 || 0;
  const corners = [[x0, y0], [x0 + bounds.width, y0], [x0, y0 + bounds.length], [x0 + bounds.width, y0 + bounds.length]];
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
    base: opts.base || 0,
    heightAt: opts.heightAt || null,
    interactables: opts.interactables || null,
    hotkeys: opts.hotkeys || {},
    onFrame: opts.onFrame || null,
    onClose: opts.onClose || null,
    keepScene: !!opts.keepScene,
    frozen: false,
    aim: null,
    aimTimer: 0,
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
  const { onClose, keepScene, scene } = run;
  cancelAnimationFrame(run.raf);
  removeListeners();
  if (!keepScene) disposeTree(scene);
  run = null;
  window.__walk = null;
  if (document.pointerLockElement) document.exitPointerLock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  els.overlay.hidden = true;
  els.panel.hidden = true;
  els.hint.hidden = true;
  document.documentElement.classList.remove('in3d');
  if (onClose) onClose();
}

// Ближайший предмет взаимодействия в поле зрения
function findAim() {
  if (!run.interactables) return null;
  const fx = -Math.sin(run.yaw);
  const fy = -Math.cos(run.yaw);
  let best = null;
  let bestD = Infinity;
  for (const it of run.interactables()) {
    if (it.z != null && Math.abs(it.z - run.base) > 160) continue;
    const dx = it.x - run.pos.x;
    const dy = it.y - run.pos.y;
    const d = Math.hypot(dx, dy);
    if (d > (it.reach || 160) || d < 1) continue;
    if ((dx * fx + dy * fy) / d < SEE_ANGLE && d > 60) continue;
    if (d < bestD) { bestD = d; best = it; }
  }
  return best;
}

function updateAim(dt) {
  run.aimTimer -= dt;
  if (run.aimTimer > 0) return;
  run.aimTimer = 0.08;
  const aim = findAim();
  const text = aim ? `E — ${typeof aim.label === 'function' ? aim.label() : aim.label}` : '';
  if (aim !== run.aim || els.hint.textContent !== text) {
    run.aim = aim;
    els.hint.textContent = text;
    els.hint.hidden = !aim;
  }
}

function interact() {
  if (!run || run.frozen) return false;
  const aim = findAim();
  if (!aim) return false;
  aim.action();
  run.aimTimer = 0;
  return true;
}

function frame(now) {
  if (!run) return;
  const dt = Math.min(0.05, (now - run.last) / 1000);
  run.last = now;

  const k = run.keys;
  let fwd = 0;
  let side = 0;
  if (!run.frozen) {
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) side += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1;
  }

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
  if (run.heightAt) run.base = run.heightAt(run.pos, run.base);
  if (run.onFrame) run.onFrame(dt, run);
  if (!run) return; // onFrame мог закрыть прогулку
  updateAim(dt);

  run.camera.position.set(run.pos.x * M, (run.base + run.eye) * M, run.pos.y * M);
  run.camera.rotation.set(run.pitch, run.yaw, 0);
  walkView.render(run.scene, run.camera, true);
  run.raf = requestAnimationFrame(frame);
}

function resize() {
  if (!run) return;
  const w = els.overlay.clientWidth || window.innerWidth;
  const h = els.overlay.clientHeight || window.innerHeight;
  walkView.setSize(w, h);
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
  if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
  if (e.code === 'KeyE' && !e.repeat) { interact(); return; }
  if (run.hotkeys[e.code] && !e.repeat) { run.hotkeys[e.code](e); return; }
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

// Клик: если мышь уже захвачена — это «взять/открыть», иначе захватываем мышь
function onCanvasClick() {
  if (document.pointerLockElement === els.canvas) interact();
  else lock();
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
  els.canvas.addEventListener('click', onCanvasClick);
}

function removeListeners() {
  window.removeEventListener('resize', resize);
  document.removeEventListener('mousemove', onMouseMove);
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  document.removeEventListener('pointerlockchange', onLockChange);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  window.removeEventListener('blur', onBlur);
  els.canvas.removeEventListener('click', onCanvasClick);
}
