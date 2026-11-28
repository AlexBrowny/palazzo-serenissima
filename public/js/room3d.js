// 3D-комната с прогулкой от первого лица. Three.js из локального node_modules.
// Координаты: 1 см = 0.01 единицы сцены. X плана → X сцены, Y плана → Z сцены, высота → Y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const M = 0.01;
const HEIGHT_KEY = 'room-planner-height';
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

const loader = new GLTFLoader();
const modelCache = new Map(); // файл -> Promise<THREE.Object3D | null>
const catalogPromise = fetch('/api/catalog').then((r) => r.json()).catch(() => []);

let renderer = null;
let run = null; // всё, что живёт только пока открыта 3D-комната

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

// ---------- Материалы и текстуры ----------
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

// ---------- Модели ----------
function loadModel(file) {
  if (!modelCache.has(file)) {
    modelCache.set(
      file,
      loader.loadAsync('models/' + file).then((g) => g.scene).catch(() => null)
    );
  }
  return modelCache.get(file);
}

// Предмет мебели: модель подгоняется ровно под w × h × l и ставится как на плане.
function buildFurniture(item, source, yaw, bad) {
  let inner;
  if (source) {
    inner = source.clone(true);
  } else {
    inner = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xc9b08a }));
  }

  // 1) поправка, если «перед» модели смотрит не в +Z
  const yawGroup = new THREE.Group();
  yawGroup.rotation.y = THREE.MathUtils.degToRad(yaw || 0);
  yawGroup.add(inner);

  // 2) центрируем по X/Z и ставим на пол
  const box = new THREE.Box3().setFromObject(yawGroup);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const centered = new THREE.Group();
  yawGroup.position.set(-center.x, -box.min.y, -center.z);
  centered.add(yawGroup);

  // 3) масштаб по трём осям: ширина → X, высота → Y, длина → Z
  centered.scale.set((item.w * M) / size.x, (item.h * M) / size.y, (item.l * M) / size.z);

  // 4) поворот и место как на 2D-плане
  const f = Geometry.footprint(item);
  const outer = new THREE.Group();
  outer.add(centered);
  // перед модели смотрит в +Z (вниз по плану); +90° по Y разворачивает его в +X (вправо)
  outer.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
  outer.position.set((f.x + f.w / 2) * M, 0, (f.y + f.l / 2) * M);
  outer.userData.item = item;

  outer.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (bad) {
      o.material = o.material.clone();
      o.material.color = new THREE.Color(0xd33a3a);
      o.material.emissive = new THREE.Color(0x400808);
    }
  });
  return outer;
}

async function buildScene(room, items) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c1f24);
  const W = room.width * M;
  const L = room.length * M;
  const H = room.height * M;

  // Пол
  const floorTex = woodTexture();
  floorTex.repeat.set(W / 1.6, L / 1.6);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.75 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, L / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  // Стены смотрят внутрь комнаты
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xece5da, roughness: 0.95 });
  const walls = [
    { w: W, x: W / 2, z: 0, ry: 0 },
    { w: W, x: W / 2, z: L, ry: Math.PI },
    { w: L, x: 0, z: L / 2, ry: Math.PI / 2 },
    { w: L, x: W, z: L / 2, ry: -Math.PI / 2 },
  ];
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xf7f4ef, roughness: 0.6 });
  for (const s of walls) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(s.w, H), wallMat);
    wall.position.set(s.x, H / 2, s.z);
    wall.rotation.y = s.ry;
    wall.receiveShadow = true;
    scene.add(wall);

    const base = new THREE.Mesh(new THREE.BoxGeometry(s.w, 0.08, 0.015), baseMat);
    base.rotation.y = s.ry;
    base.position.set(s.x, 0.04, s.z);
    base.translateZ(0.0075);
    scene.add(base);
  }

  // Потолок
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: 0xfafafa }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(W / 2, H, L / 2);
  scene.add(ceiling);

  // Свет: мягкий общий и лампа под потолком
  scene.add(new THREE.HemisphereLight(0xfff8ee, 0x8a7a66, 1.4));
  const lamp = new THREE.PointLight(0xfff1dc, 14, 0, 2);
  lamp.position.set(W / 2, H - 0.25, L / 2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  scene.add(lamp);
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.04, 32),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1dc, emissiveIntensity: 1 })
  );
  shade.position.set(W / 2, H - 0.02, L / 2);
  scene.add(shade);

  // Мебель
  const catalog = await catalogPromise;
  const byType = new Map(catalog.map((c) => [c.type, c]));
  for (const item of items) {
    const c = byType.get(item.type);
    const source = c && c.model ? await loadModel(c.model) : null;
    const bad = Geometry.validate(item, room, items).length > 0;
    scene.add(buildFurniture(item, source, c ? c.yaw : 0, bad));
  }
  return scene;
}

// ---------- Вход и выход ----------
async function enter() {
  const state = window.PlannerState();
  const { room, items } = state;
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

  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }

  const scene = await buildScene(room, items);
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
    wasFullscreen: false,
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
  run.scene.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
  modelCache.clear(); // геометрия моделей освобождена — при следующем входе загрузим заново
  run = null;
  window.__room3d = null;
  if (document.pointerLockElement) document.exitPointerLock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  overlay.hidden = true;
  document.documentElement.classList.remove('in3d');
}

// ---------- Кадр ----------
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
  renderer.render(run.scene, run.camera);
  run.raf = requestAnimationFrame(frame);
}

// ---------- Управление ----------
function resize() {
  if (!run) return;
  const w = overlay.clientWidth || window.innerWidth;
  const h = overlay.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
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
