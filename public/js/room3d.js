// 3D: просмотр рядом с 2D-планом и прогулка от первого лица на весь экран.
// Three.js из локального node_modules.
// Координаты: 1 см = 0.01 единицы сцены. X плана → X сцены, Y плана → Z сцены, высота → Y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const M = 0.01;
const HEIGHT_KEY = 'room-planner-height';
const VIEW_KEY = 'room-planner-view';
const EYE_RATIO = 0.93; // глаза ≈ 93% роста
const FOV = 75;
const MAX_PITCH_START = THREE.MathUtils.degToRad(25);
const WALK_SPEED = 140; // см/с
const RUN_SPEED = 300;
const LOOK_SENS = 0.0022;

const $ = (id) => document.getElementById(id);
const overlay = $('scene3d');
const canvas = $('canvas3d');
const hud = $('hud3d');
const hudWarn = $('hudWarn');
const hudInfo = $('hudInfo');
const heightInput = $('userHeight');
const views = $('views');
const viewToggle = $('viewToggle');
const previewCanvas = $('preview3d');

// ---------- Каталог и модели (общие для просмотра и прогулки) ----------
const loader = new GLTFLoader();
const models = new Map(); // файл -> Object3D | null
let catalogByType = new Map();

const mats = (o) => (Array.isArray(o.material) ? o.material : [o.material]);

// Геометрию и материалы загруженных моделей делят все копии — их не освобождаем.
function markShared(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.userData.shared = true;
    mats(o).forEach((m) => { m.userData.shared = true; });
  });
}

function disposeTree(root) {
  root.traverse((o) => {
    if (o.isLight && o.dispose) o.dispose();
    if (!o.isMesh) return;
    if (!o.geometry.userData.shared) o.geometry.dispose();
    mats(o).forEach((m) => {
      if (m.userData.shared) return;
      if (m.map) m.map.dispose();
      m.dispose();
    });
  });
}

const ready = fetch('/api/catalog')
  .then((r) => r.json())
  .catch(() => [])
  .then(async (catalog) => {
    catalogByType = new Map(catalog.map((c) => [c.type, c]));
    const files = [...new Set(catalog.map((c) => c.model).filter(Boolean))];
    await Promise.all(files.map(async (file) => {
      try {
        const g = await loader.loadAsync('models/' + file);
        markShared(g.scene);
        models.set(file, g.scene);
      } catch (e) {
        models.set(file, null); // нет модели — будет простой короб
      }
    }));
  });

// ---------- Рост ----------
function readSavedHeight() {
  try {
    const v = Number(localStorage.getItem(HEIGHT_KEY));
    return v >= 100 && v <= 230 ? v : 170;
  } catch (e) { return 170; }
}
heightInput.value = readSavedHeight();
heightInput.addEventListener('change', () => {
  const v = Number(heightInput.value);
  if (Number.isInteger(v) && v >= 100 && v <= 230) {
    try { localStorage.setItem(HEIGHT_KEY, String(v)); } catch (e) { /* не страшно */ }
  }
});

// ---------- Комната ----------
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const rows = 8;
  const h = c.height / rows;
  for (let r = 0; r < rows; r++) {
    let x = -((r * 173) % 400);
    while (x < c.width) {
      const len = 260 + ((r * 97 + x) % 180);
      const shade = 150 + ((r * 31 + Math.abs(x) * 7) % 40);
      g.fillStyle = `rgb(${shade + 40}, ${shade}, ${shade - 45})`;
      g.fillRect(x, r * h, len, h);
      g.fillStyle = 'rgba(80, 50, 25, 0.35)';
      g.fillRect(x, r * h, 2, h);
      x += len;
    }
    g.fillStyle = 'rgba(80, 50, 25, 0.45)';
    g.fillRect(0, r * h, c.width, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Пол, стены, плинтус, свет. interior — ещё потолок и плафон (для прогулки).
// Стены смотрят внутрь: снаружи ближние стены не видны, и комнату видно как в разрезе.
function buildShell(room, interior) {
  const group = new THREE.Group();
  const W = room.width * M;
  const L = room.length * M;
  const H = room.height * M;

  const floorTex = woodTexture();
  floorTex.repeat.set(W / 1.6, L / 1.6);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.75 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, L / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xece5da, roughness: 0.95 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ef, roughness: 0.6 });
  const walls = [
    { w: W, x: W / 2, z: 0, ry: 0 },
    { w: W, x: W / 2, z: L, ry: Math.PI },
    { w: L, x: 0, z: L / 2, ry: Math.PI / 2 },
    { w: L, x: W, z: L / 2, ry: -Math.PI / 2 },
  ];
  for (const s of walls) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(s.w, H), wallMat);
    wall.position.set(s.x, H / 2, s.z);
    wall.rotation.y = s.ry;
    wall.receiveShadow = true;
    group.add(wall);

    const base = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.08, 0.015), baseMat);
    base.rotation.y = s.ry;
    base.position.set(s.x, 0.04, s.z);
    base.translateZ(0.0075);
    group.add(base);
  }

  group.add(new THREE.HemisphereLight(0xfff8ee, 0x8a7a66, 1.4));
  const lamp = new THREE.PointLight(0xfff1dc, 14, 0, 2);
  lamp.position.set(W / 2, H - 0.25, L / 2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  group.add(lamp);

  if (interior) {
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: 0xfafafa }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(W / 2, H, L / 2);
    group.add(ceiling);

    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.04, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1dc, emissiveIntensity: 1 })
    );
    shade.position.set(W / 2, H - 0.02, L / 2);
    group.add(shade);
  }
  return group;
}

// ---------- Мебель ----------
// Модель подгоняется ровно под w × h × l. tint: null | 'bad' (красный) | 'selected' (подсветка).
function makeFurniture(item, tint) {
  const c = catalogByType.get(item.type);
  const source = c && c.model ? models.get(c.model) : null;
  const inner = source
    ? source.clone(true)
    : new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xc9b08a }));

  // 1) поправка, если «перед» модели смотрит не в +Z
  const yawGroup = new THREE.Group();
  yawGroup.rotation.y = THREE.MathUtils.degToRad((c && c.yaw) || 0);
  yawGroup.add(inner);

  // 2) центрируем по X/Z и ставим на пол
  const box = new THREE.Box3().setFromObject(yawGroup);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  yawGroup.position.set(-center.x, -box.min.y, -center.z);
  const centered = new THREE.Group();
  centered.add(yawGroup);

  // 3) масштаб по трём осям: ширина → X, высота → Y, длина → Z
  centered.scale.set((item.w * M) / size.x, (item.h * M) / size.y, (item.l * M) / size.z);

  const outer = new THREE.Group();
  outer.add(centered);
  outer.userData.item = item;
  outer.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (tint) {
      o.material = mats(o).map((m) => {
        const t = m.clone();
        t.userData = {}; // своя копия — её освобождаем
        if (tint === 'bad') {
          t.color = new THREE.Color(0xd33a3a);
          t.emissive = new THREE.Color(0x400808);
        } else {
          t.emissive = new THREE.Color(0x1d3f8f);
          t.emissiveIntensity = 0.55;
        }
        return t;
      });
      if (o.material.length === 1) o.material = o.material[0];
    }
  });
  return outer;
}

// Место и поворот как на 2D-плане. Перед модели смотрит в +Z (вниз по плану);
// +90° по Y разворачивает его в +X (вправо).
function placeFurniture(obj, item) {
  const f = Geometry.footprint(item);
  obj.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
  obj.position.set((f.x + f.w / 2) * M, 0, (f.y + f.l / 2) * M);
  obj.userData.item = item;
}

function newRenderer(target) {
  const r = new THREE.WebGLRenderer({ canvas: target, antialias: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  return r;
}

// =====================================================================
// Просмотр 3D рядом с планом: обновляется сразу при любом изменении плана
// =====================================================================
const preview = {
  ok: false,
  visible: false,
  userMoved: false,
  queued: false,
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  shell: null,
  shellKey: '',
  objs: new Map(), // id -> { obj, key }
};

function initPreview() {
  try {
    preview.renderer = newRenderer(previewCanvas);
  } catch (e) {
    return false; // WebGL недоступен — остаётся только 2D
  }
  preview.scene = new THREE.Scene();
  preview.scene.background = new THREE.Color(0xeae5dd);
  preview.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  preview.controls = new OrbitControls(preview.camera, previewCanvas);
  preview.controls.maxPolarAngle = Math.PI * 0.49; // не заглядывать под пол
  preview.controls.minDistance = 0.5;
  preview.controls.maxDistance = 60;
  preview.controls.addEventListener('change', renderPreview);
  preview.controls.addEventListener('start', () => { preview.userMoved = true; });
  new ResizeObserver(resizePreview).observe(previewCanvas);
  window.onPlannerChange = schedulePreview;
  return true;
}

// Камера сверху-спереди: верх плана — дальняя стена, как на 2D.
// Расстояние подбирается так, чтобы комната целиком влезла в окно любой формы.
function fitPreviewCamera(room) {
  const W = room.width * M;
  const L = room.length * M;
  const H = room.height * M;
  const cam = preview.camera;
  const radius = Math.hypot(W, L, H) / 2;
  const vfov = THREE.MathUtils.degToRad(cam.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect);
  const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.9;
  const elev = THREE.MathUtils.degToRad(50);
  preview.controls.target.set(W / 2, H / 4, L / 2);
  cam.position.set(W / 2, H / 4 + dist * Math.sin(elev), L / 2 + dist * Math.cos(elev));
  preview.controls.update();
  preview.userMoved = false;
}

function schedulePreview() {
  if (!preview.visible || preview.queued) return;
  preview.queued = true;
  requestAnimationFrame(() => {
    preview.queued = false;
    syncPreview();
  });
}

function syncPreview() {
  if (!preview.visible || !window.PlannerView) return;
  const v = window.PlannerView();
  const { room, items, selectedId } = v;

  const shellKey = `${room.width}x${room.length}x${room.height}`;
  if (shellKey !== preview.shellKey) {
    if (preview.shell) {
      preview.scene.remove(preview.shell);
      disposeTree(preview.shell);
    }
    preview.shell = buildShell(room, false);
    preview.scene.add(preview.shell);
    preview.shellKey = shellKey;
    fitPreviewCamera(room);
  }

  const seen = new Set();
  for (const item of items) {
    const tint = Geometry.validate(item, room, items).length
      ? 'bad'
      : item.id === selectedId ? 'selected' : null;
    const key = [item.type, item.w, item.l, item.h, tint].join('|');
    let entry = preview.objs.get(item.id);
    if (!entry || entry.key !== key) {
      if (entry) {
        preview.scene.remove(entry.obj);
        disposeTree(entry.obj);
      }
      entry = { obj: makeFurniture(item, tint), key };
      preview.objs.set(item.id, entry);
      preview.scene.add(entry.obj);
    }
    placeFurniture(entry.obj, item);
    seen.add(item.id);
  }
  for (const [id, entry] of preview.objs) {
    if (seen.has(id)) continue;
    preview.scene.remove(entry.obj);
    disposeTree(entry.obj);
    preview.objs.delete(id);
  }
  renderPreview();
}

function renderPreview() {
  if (preview.visible && previewCanvas.clientWidth > 0) preview.renderer.render(preview.scene, preview.camera);
}

function resizePreview() {
  const w = previewCanvas.clientWidth;
  const h = previewCanvas.clientHeight;
  if (!w || !h) return;
  preview.renderer.setSize(w, h, false);
  preview.camera.aspect = w / h;
  preview.camera.updateProjectionMatrix();
  // пока пользователь сам не повернул камеру, подстраиваем её под новую форму окна
  if (!preview.userMoved && window.PlannerView) fitPreviewCamera(window.PlannerView().room);
  renderPreview();
}

function setView(mode) {
  const split = mode === 'split' && preview.ok;
  views.classList.toggle('split', split);
  viewToggle.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === (split ? 'split' : '2d'));
  });
  try { localStorage.setItem(VIEW_KEY, split ? 'split' : '2d'); } catch (e) { /* не страшно */ }
  preview.visible = split;
  if (split) {
    ready.then(() => {
      resizePreview();
      syncPreview();
    });
  }
}

preview.ok = initPreview();
if (!preview.ok) {
  viewToggle.hidden = true;
  views.classList.remove('split');
} else {
  let saved = 'split';
  try { saved = localStorage.getItem(VIEW_KEY) || 'split'; } catch (e) { /* по умолчанию 2D + 3D */ }
  setView(saved);
  viewToggle.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => setView(b.dataset.view))
  );
}

// =====================================================================
// Прогулка от первого лица на весь экран
// =====================================================================
let walkRenderer = null;
let run = null; // всё, что живёт только пока открыта прогулка

async function enter() {
  const { room, items } = window.PlannerState();
  const height = Number(heightInput.value);
  if (!Number.isInteger(height) || height < 100 || height > 230) {
    window.PlannerSay('error', 'badHeight');
    return;
  }
  try { localStorage.setItem(HEIGHT_KEY, String(height)); } catch (e) { /* не страшно */ }

  const spawn = Walk.spawnPoint(room, items);
  if (!spawn) {
    window.PlannerSay('error', 'noSpawn');
    return;
  }

  // Полный экран запрашиваем сразу, пока действует клик пользователя
  overlay.hidden = false;
  document.documentElement.classList.add('in3d');
  if (overlay.requestFullscreen) overlay.requestFullscreen().catch(() => { /* не поддерживается — остаёмся в окне */ });

  let eye = Math.round(height * EYE_RATIO);
  hudWarn.textContent = '';
  if (eye > room.height - 5) {
    hudWarn.textContent = t('tooTall', { eye, room: room.height });
    eye = room.height - 5;
  }
  hudInfo.textContent = t('loading');

  if (!walkRenderer) walkRenderer = newRenderer(canvas);
  await ready;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c1f24);
  scene.add(buildShell(room, true));
  for (const item of items) {
    const obj = makeFurniture(item, Geometry.validate(item, room, items).length ? 'bad' : null);
    placeFurniture(obj, item);
    scene.add(obj);
  }

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
  camera.rotation.order = 'YXZ';

  // Взгляд: на самый дальний угол комнаты, с наклоном вниз
  const corners = [[0, 0], [room.width, 0], [0, room.length], [room.width, room.length]];
  const far = corners.reduce((a, b) =>
    Math.hypot(b[0] - spawn.x, b[1] - spawn.y) > Math.hypot(a[0] - spawn.x, a[1] - spawn.y) ? b : a
  );
  const yaw = Math.atan2(-(far[0] - spawn.x), -(far[1] - spawn.y));
  const dist = Math.hypot(far[0] - spawn.x, far[1] - spawn.y);
  const pitch = -Math.min(MAX_PITCH_START, Math.atan2(eye, dist));

  hudInfo.textContent = t('eyeInfo', { eye });

  run = {
    room, items, scene, camera, eye,
    pos: { ...spawn },
    yaw, pitch,
    keys: new Set(),
    last: performance.now(),
    raf: 0,
    wasFullscreen: !!document.fullscreenElement,
  };
  window.__room3d = run; // для отладки и проверки

  addListeners();
  resize();
  hud.hidden = false;
  run.raf = requestAnimationFrame(frame);
}

function close() {
  if (!run) return;
  cancelAnimationFrame(run.raf);
  removeListeners();
  disposeTree(run.scene);
  run = null;
  window.__room3d = null;
  if (document.pointerLockElement) document.exitPointerLock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  overlay.hidden = true;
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
    run.pos = Walk.collide(run.pos, { dx, dy }, run.room, run.items);
  }

  run.camera.position.set(run.pos.x * M, run.eye * M, run.pos.y * M);
  run.camera.rotation.set(run.pitch, run.yaw, 0);
  walkRenderer.render(run.scene, run.camera);
  run.raf = requestAnimationFrame(frame);
}

function resize() {
  if (!run) return;
  const w = overlay.clientWidth || window.innerWidth;
  const h = overlay.clientHeight || window.innerHeight;
  walkRenderer.setSize(w, h, false);
  run.camera.aspect = w / h;
  run.camera.updateProjectionMatrix();
}

function onMouseMove(e) {
  if (!run || document.pointerLockElement !== canvas) return;
  run.yaw -= e.movementX * LOOK_SENS;
  run.pitch = Math.max(-1.48, Math.min(1.48, run.pitch - e.movementY * LOOK_SENS));
}

function onKeyDown(e) {
  if (!run) return;
  if (e.code === 'Escape' && document.pointerLockElement !== canvas && !document.fullscreenElement) {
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
  const locked = document.pointerLockElement === canvas;
  hud.hidden = locked;
  overlay.classList.toggle('locked', locked);
  if (!locked) run.keys.clear();
}

function onFullscreenChange() {
  if (!run) return;
  if (document.fullscreenElement === overlay) run.wasFullscreen = true;
  else if (run.wasFullscreen) close(); // вышли из полного экрана — выходим из 3D
  resize();
}

function lock() {
  if (canvas.requestPointerLock) {
    const p = canvas.requestPointerLock();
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
  canvas.addEventListener('click', lock);
}

function removeListeners() {
  window.removeEventListener('resize', resize);
  document.removeEventListener('mousemove', onMouseMove);
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  document.removeEventListener('pointerlockchange', onLockChange);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  window.removeEventListener('blur', onBlur);
  canvas.removeEventListener('click', lock);
}

$('enter3d').addEventListener('click', enter);
$('start3d').addEventListener('click', lock);
$('exit3d').addEventListener('click', close);
