// 3D планировщика: просмотр рядом с 2D-планом и вход в прогулку от первого лица.
// Общие части (рендерер, модели, мебель, прогулка) — в js/three/.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  THREE, M, ready, disposeTree, woodTexture, makeFurniture, placeFurniture,
} from './three/common.js';
import * as walker from './three/walker.js';
import { createView } from './three/renderkit.js';

const VIEW_KEY = 'room-planner-view';

const $ = (id) => document.getElementById(id);
const heightInput = $('userHeight');
const views = $('views');
const viewToggle = $('viewToggle');
const previewCanvas = $('preview3d');

walker.bindHeightInput(heightInput);

// ---------- Комната ----------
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
    preview.view = createView(previewCanvas, { bloom: 0.25, onChange: () => preview.visible && preview.view.render(preview.scene, preview.camera) });
    preview.renderer = preview.view.renderer;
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
  if (preview.visible && previewCanvas.clientWidth > 0) preview.view.render(preview.scene, preview.camera);
}

function resizePreview() {
  const w = previewCanvas.clientWidth;
  const h = previewCanvas.clientHeight;
  if (!w || !h) return;
  preview.view.setSize(w, h);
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
// Прогулка от первого лица: вся механика в three/walker.js
// =====================================================================
$('enter3d').addEventListener('click', () => {
  const { room, items } = window.PlannerState();
  walker.enter({
    height: Number(heightInput.value),
    ceiling: room.height,
    bounds: room,
    obstacles: items,
    spawn: Walk.spawnPoint(room, items),
    onError: (key) => window.PlannerSay('error', key),
    build: async () => {
      await ready;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x1c1f24);
      scene.add(buildShell(room, true));
      for (const item of items) {
        const obj = makeFurniture(item, Geometry.validate(item, room, items).length ? 'bad' : null);
        placeFurniture(obj, item);
        scene.add(obj);
      }
      return scene;
    },
  });
});
