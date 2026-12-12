// Общее для всех 3D-страниц: рендерер, загрузка моделей, мебель, освобождение памяти.
// Three.js из локального node_modules (importmap на странице).
// Координаты: 1 см = 0.01 единицы сцены. X плана → X сцены, Y плана → Z сцены, высота → Y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildFurniture } from './furniture.js';

export { THREE };
export const M = 0.01;

const loader = new GLTFLoader();
export const models = new Map(); // файл -> Object3D | null
export const catalogByType = new Map(); // type -> запись каталога

export const mats = (o) => (Array.isArray(o.material) ? o.material : [o.material]);

// Геометрию и материалы загруженных моделей делят все копии — их не освобождаем.
export function markShared(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.userData.shared = true;
    mats(o).forEach((m) => { m.userData.shared = true; });
  });
}

export function disposeTree(root) {
  root.traverse((o) => {
    if (o.isLight && o.dispose) o.dispose();
    if (!o.isMesh) return;
    if (o.isInstancedMesh) o.dispose(); // буферы матриц и цветов экземпляров
    if (!o.geometry.userData.shared) o.geometry.dispose();
    mats(o).forEach((m) => {
      if (m.userData.shared) return;
      if (m.map) m.map.dispose();
      m.dispose();
    });
  });
}

// Каталог и модели грузятся один раз на страницу.
export const ready = fetch('/api/catalog')
  .then((r) => r.json())
  .catch(() => [])
  .then(async (catalog) => {
    catalog.forEach((c) => catalogByType.set(c.type, c));
    const files = [...new Set(catalog.map((c) => c.model).filter(Boolean))];
    await Promise.all(files.map(async (file) => {
      try {
        const g = await loader.loadAsync('/models/' + file);
        markShared(g.scene);
        models.set(file, g.scene);
      } catch (e) {
        models.set(file, null); // нет модели — будет простой короб
      }
    }));
  });

// Шрифты сайта для надписей, которые рисуются на canvas-текстурах (таблички, табло, вывески).
// Canvas сам шрифт не ждёт: без этого первая сборка сцены рисует надписи системным шрифтом.
// Ждём не дольше ms, чтобы медленная сеть не задерживала 3D.
export function fontsReady(ms = 1500) {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  const load = Promise.all([
    document.fonts.load('800 40px Manrope', 'P0123456789АБВ'),
    document.fonts.load('800 34px "Libre Franklin"', '0123456789AURORA'),
  ]).catch(() => null);
  return Promise.race([load, new Promise((r) => setTimeout(r, ms))]);
}

export function newRenderer(target) {
  const r = new THREE.WebGLRenderer({ canvas: target, antialias: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  return r;
}

export function woodTexture() {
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

// Подсветка предмета: 'bad' — красный, 'selected' — синеватое свечение. Материалы копируются.
function applyTint(outer, tint) {
  outer.traverse((o) => {
    if (!o.isMesh) return;
    o.material = mats(o).map((m) => {
      const t = m.clone();
      t.userData = {}; // своя копия — её освобождаем
      if (tint === 'bad') {
        t.color = new THREE.Color(0xd33a3a);
        t.emissive = new THREE.Color(0x400808);
        t.map = null;
      } else {
        t.emissive = new THREE.Color(0x1d3f8f);
        t.emissiveIntensity = 0.55;
      }
      return t;
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
}

// Предмет: процедурная модель (дерево, ткань, керамика…) или, если для типа её нет, модель из каталога,
// подогнанная ровно под w × h × l. tint: null | 'bad' | 'selected'.
export function makeFurniture(item, tint) {
  const built = buildFurniture(item);
  if (built) {
    const outer = new THREE.Group();
    outer.add(built);
    outer.userData.item = item;
    if (tint) applyTint(outer, tint);
    return outer;
  }

  const c = catalogByType.get(item.type);
  const source = c && c.model ? models.get(c.model) : null;
  const inner = source
    ? source.clone(true)
    : new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: (c && c.color) || 0xc9b08a, roughness: 0.7 })
    );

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
  });
  if (tint) applyTint(outer, tint);
  return outer;
}

// Место и поворот как на 2D-плане. Перед модели смотрит в +Z (вниз по плану);
// +90° по Y разворачивает его в +X (вправо).
export function placeFurniture(obj, item) {
  const f = window.Geometry.footprint(item);
  obj.rotation.y = THREE.MathUtils.degToRad(item.rot || 0);
  obj.position.set((f.x + f.w / 2) * M, 0, (f.y + f.l / 2) * M);
  obj.userData.item = item;
}

// Окружение для отражений (хром, стекло, керамика): общая карта на страницу.
let envMap = null;
export function applyEnvironment(renderer, scene, intensity = 0.4) {
  if (!envMap) {
    const pm = new THREE.PMREMGenerator(renderer);
    envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
  scene.environment = envMap;
  scene.environmentIntensity = intensity;
}
