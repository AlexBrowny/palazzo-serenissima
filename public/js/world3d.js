// Мир вокруг дома Aurora Residence и сама «оболочка» фасада.
// buildEnvironment() — город-«архитектурный макет»: светлая земля, сетка улиц, белые и стеклянные
// кварталы с контурами, макетные деревья, фонари, градиентное небо. С севера — высокие башни делового
// района, с юга — парк и низкая застройка, с торцов — кварталы средней высоты: вид из окон зависит от стороны.
// buildFacade() — витраж: тёмные стеклянные панели, панорамные окна (светятся ночью), стойки через 125 см,
// белые торцы перекрытий, балконы-консоли со стеклянными ограждениями, стеклянная витрина лобби,
// крыша-терраса. skipFloor убирает стены и окна одного этажа (его заменяет настоящий интерьер).
// setWorldNight(t) — день (0) или ночь (1) для материалов мира: окна, светодиоды, фонари.
// Координаты в метрах: x — вдоль дома (0…50), z — вглубь (север z = 0, юг z = 20), y — вверх.
import { THREE } from './three/common.js';
import * as V from './three/hitech.js';

const geoCache = new Map();
const cached = (key, make) => {
  if (!geoCache.has(key)) {
    const g = make();
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return geoCache.get(key);
};

// ---------- Общие материалы мира (одни на все пересборки фасада) ----------
const matCache = new Map();
const MAKE = {
  spandrel: () => new THREE.MeshStandardMaterial({ color: 0x2a3747, roughness: 0.2, metalness: 0.7 }),
  vision: () => new THREE.MeshStandardMaterial({
    color: 0x0d1823, roughness: 0.04, metalness: 0.92, transparent: true, opacity: 0.5, depthWrite: false,
  }),
  glow: () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  mullion: () => new THREE.MeshStandardMaterial({ color: 0x5b6672, roughness: 0.3, metalness: 0.85 }),
  band: () => new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.45 }),
  railGlass: () => new THREE.MeshStandardMaterial({
    color: 0xbfe6f2, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
  }),
  railTop: () => new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.4, metalness: 0.7 }),
  ledFacade: () => new THREE.MeshStandardMaterial({ color: 0x1a160e, emissive: 0xe0bf82, emissiveIntensity: 1, roughness: 0.4 }),
  ledWarm: () => new THREE.MeshStandardMaterial({ color: 0x1a1712, emissive: 0xffe2bd, emissiveIntensity: 1, roughness: 0.4 }),
  lampHead: () => new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0xffe6c7, emissiveIntensity: 0, roughness: 0.4 }),
  pole: () => new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5, metalness: 0.6 }),
  ground: () => new THREE.MeshStandardMaterial({ color: 0xdfe3e7, roughness: 1 }),
  asphalt: () => new THREE.MeshStandardMaterial({ color: 0xa3aab1, roughness: 0.95 }),
  marking: () => new THREE.MeshStandardMaterial({ color: 0xf6f7f8, roughness: 0.8 }),
  lawn: () => new THREE.MeshStandardMaterial({ color: 0xc8d8c4, roughness: 1 }),
  cityWhite: () => new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.85 }),
  cityGlass: () => new THREE.MeshStandardMaterial({
    color: 0xd2d4d4, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.3, depthWrite: false,
  }),
  cityEdge: () => new THREE.LineBasicMaterial({ color: 0x9a958b, transparent: true, opacity: 0.55, toneMapped: false }),
  crown: () => new THREE.MeshStandardMaterial({ color: 0xe9eef1, roughness: 0.9 }),
  trunk: () => new THREE.MeshStandardMaterial({ color: 0xcfd4d9, roughness: 0.9 }),
  deck: () => V.material('oak'),
  planter: () => new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5, metalness: 0.4 }),
  greenery: () => new THREE.MeshStandardMaterial({ color: 0x6f9a74, roughness: 0.9 }),
  gate: () => new THREE.MeshBasicMaterial({ color: 0x07090c }),
};
function wm(key) {
  if (!matCache.has(key)) {
    const m = MAKE[key]();
    m.userData.shared = true;
    matCache.set(key, m);
  }
  return matCache.get(key);
}

// Цвета окон: горит свет / темно / выбранная по фильтру квартира / остальные при фильтре
export const WINDOW_COLORS = {
  lit: new THREE.Color(0xffd9a3),
  dark: new THREE.Color(0x141c26),
  match: new THREE.Color(0xe8c887).multiplyScalar(3),
  dim: new THREE.Color(0x05080c),
  lobby: new THREE.Color(0xffe6c4).multiplyScalar(1.3),
};

const EDGE_DAY = new THREE.Color(0x8794a1);
const EDGE_NIGHT = new THREE.Color(0x1f6f82);
let nightValue = 0;
export function setWorldNight(t) {
  nightValue = t;
  wm('glow').color.setScalar(0.4 + t * 2.6); // днём окна тёмные, ночью светятся сквозь стекло
  wm('ledFacade').emissiveIntensity = 0.7 + t * 4.5;
  wm('ledWarm').emissiveIntensity = 0.8 + t * 3.2;
  wm('lampHead').emissiveIntensity = t * 4;
  wm('cityEdge').color.copy(EDGE_DAY).lerp(EDGE_NIGHT, t);
  wm('cityEdge').opacity = 0.55 + t * 0.35;
}
export const worldNight = () => nightValue;

// ---------- Мелкие помощники ----------
const dummy = new THREE.Object3D();
function place(x, y, z, sx, sy, sz, ry = 0) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, ry, 0);
  dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix();
  return dummy.matrix;
}
const unitBox = () => cached('unitBox', () => new THREE.BoxGeometry(1, 1, 1));
const unitPlane = () => cached('unitPlane', () => new THREE.PlaneGeometry(1, 1));

// Набор однотипных боксов одним InstancedMesh: list — [x, y, z, sx, sy, sz, ry?] (центр и размеры)
function boxes(group, list, material, opts = {}) {
  if (!list.length) return null;
  const mesh = new THREE.InstancedMesh(unitBox(), material, list.length);
  list.forEach((b, i) => mesh.setMatrixAt(i, place(b[0], b[1], b[2], b[3], b[4], b[5], b[6] || 0)));
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = !!opts.receive;
  group.add(mesh);
  return mesh;
}

// Положение на фасаде: wall — сторона, c — координата вдоль стены на плане (см), y — высота (м)
function onWall(wall, c, y, W, D, out, offset = 0.02) {
  const m = c / 100;
  if (wall === 'N') { out.position.set(m, y, -offset); out.rotation.set(0, Math.PI, 0); }
  else if (wall === 'S') { out.position.set(m, y, D + offset); out.rotation.set(0, 0, 0); }
  else if (wall === 'W') { out.position.set(-offset, y, m); out.rotation.set(0, -Math.PI / 2, 0); }
  else { out.position.set(W + offset, y, m); out.rotation.set(0, Math.PI / 2, 0); }
}

// Табличка въезда в паркинг: «P» на графите с голубой полосой
function parkingSign() {
  if (!matCache.has('signTex')) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#11161c';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#dcbe84';
    g.fillRect(0, 118, 256, 10);
    g.fillStyle = '#ffffff';
    g.font = '800 84px Manrope, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', 128, 60);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    m.userData.shared = true;
    matCache.set('signTex', m);
  }
  return matCache.get('signTex');
}

// ---------- Город-макет ----------
export function buildEnvironment() {
  const group = new THREE.Group();
  const cx = 25;
  const cz = 10;
  const sky = V.skyDome(0);
  sky.position.set(cx, 0, cz);
  group.add(sky);

  const ground = new THREE.Mesh(cached('groundGeo', () => new THREE.PlaneGeometry(1800, 1800)), wm('ground'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, -0.03, cz);
  ground.receiveShadow = true;
  group.add(ground);

  // площадь у дома: бетонная плитка
  const PZ = { x0: -24, x1: 74, z0: -18, z1: 44 };
  const plaza = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(PZ.x1 - PZ.x0, PZ.z1 - PZ.z0), (PZ.x1 - PZ.x0) / 1.6, (PZ.z1 - PZ.z0) / 1.6), V.material('paver'));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set((PZ.x0 + PZ.x1) / 2, 0.005, (PZ.z0 + PZ.z1) / 2);
  plaza.receiveShadow = true;
  group.add(plaza);

  // сетка улиц: линии по x и по z, проезжая часть 12 м
  const STREET = 12;
  const xs = [-36, 86, -136, 186, -236, 286];
  const zs = [-30, 56, -120, 146, -210, 236];
  const roads = [];
  const marks = [];
  for (const z of zs) {
    roads.push([cx, 0.01, z, 700, 0.02, STREET]);
    for (let x = cx - 340; x < cx + 340; x += 9) marks.push([x, 0.025, z, 4, 0.01, 0.18]);
  }
  for (const x of xs) {
    roads.push([x, 0.012, cz, STREET, 0.02, 700]);
    for (let z = cz - 340; z < cz + 340; z += 9) marks.push([x, 0.027, z, 0.18, 0.01, 4]);
  }
  boxes(group, roads, wm('asphalt'), { cast: false, receive: true });
  boxes(group, marks, wm('marking'), { cast: false });

  // кварталы между улицами: белые и стеклянные блоки с контурами
  const rnd = window.RNG.create('city');
  const whites = [];
  const glass = [];
  const edges = [];
  const trees = [];
  const xb = [-286, -236, -136, -36, 86, 186, 286].sort((a, b) => a - b);
  const zb = [-260, -210, -120, -30, 56, 146, 236].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xb.length; i++) {
    for (let j = 0; j + 1 < zb.length; j++) {
      const x0 = xb[i] + STREET / 2 + 4;
      const x1 = xb[i + 1] - STREET / 2 - 4;
      const z0 = zb[j] + STREET / 2 + 4;
      const z1 = zb[j + 1] - STREET / 2 - 4;
      const home = x0 < cx && x1 > cx && z0 < cz && z1 > cz;
      if (home) continue;
      const north = z1 <= -30;
      const south = z0 >= 56;
      const park = south && x0 < cx && x1 > cx && j === 4; // парк прямо к югу от дома
      if (park) {
        const lawn = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), wm('lawn'));
        lawn.rotation.x = -Math.PI / 2;
        lawn.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2);
        lawn.receiveShadow = true;
        group.add(lawn);
        for (let k = 0; k < 70; k++) trees.push([x0 + 4 + rnd.next() * (x1 - x0 - 8), z0 + 4 + rnd.next() * (z1 - z0 - 8), 0.8 + rnd.next() * 0.6]);
        continue;
      }
      const dist = Math.hypot((x0 + x1) / 2 - cx, (z0 + z1) / 2 - cz);
      const n = 2 + rnd.int(0, 3);
      for (let k = 0; k < n; k++) {
        const bw = 14 + rnd.next() * Math.min(40, (x1 - x0) / 2);
        const bd = 14 + rnd.next() * Math.min(34, (z1 - z0) / 2);
        const bx = x0 + bw / 2 + rnd.next() * Math.max(1, x1 - x0 - bw);
        const bz = z0 + bd / 2 + rnd.next() * Math.max(1, z1 - z0 - bd);
        let h = north ? 40 + rnd.next() * 90 : south ? 8 + rnd.next() * 22 : 16 + rnd.next() * 50;
        if (dist > 260) h *= 0.7;
        const isGlass = north ? rnd.chance(0.55) : rnd.chance(0.25);
        const b = [bx, h / 2, bz, bw, h, bd];
        (isGlass ? glass : whites).push(b);
        edges.push(b);
      }
      // деревья вдоль улиц у ближних кварталов
      if (dist < 160) {
        for (let x = x0; x < x1; x += 11) { trees.push([x, z0 - 3, 0.9]); trees.push([x, z1 + 3, 0.9]); }
      }
    }
  }
  boxes(group, whites, wm('cityWhite'), { receive: true });
  const glassMesh = boxes(group, glass, wm('cityGlass'), { cast: false });
  if (glassMesh) glassMesh.renderOrder = 2;

  // контуры блоков — одна сетка линий
  const pos = [];
  for (const [x, y, z, w, h, d] of edges) {
    const xa = x - w / 2; const xb2 = x + w / 2; const ya = 0; const yb = y + h / 2; const za = z - d / 2; const zb2 = z + d / 2;
    const c = [[xa, ya, za], [xb2, ya, za], [xb2, ya, zb2], [xa, ya, zb2], [xa, yb, za], [xb2, yb, za], [xb2, yb, zb2], [xa, yb, zb2]];
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) pos.push(...c[a], ...c[b]);
  }
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  group.add(new THREE.LineSegments(edgeGeo, wm('cityEdge')));

  // деревья у дома и на площади
  for (let x = PZ.x0 + 4; x < PZ.x1; x += 9) { trees.push([x, PZ.z0 + 2, 1]); trees.push([x, PZ.z1 - 2, 1]); }
  for (let z = PZ.z0 + 8; z < PZ.z1 - 4; z += 9) { trees.push([PZ.x0 + 2, z, 1]); trees.push([PZ.x1 - 2, z, 1]); }
  const crownGeo = cached('crown', () => new THREE.IcosahedronGeometry(1, 1));
  const trunkGeo = cached('trunk', () => new THREE.CylinderGeometry(0.12, 0.16, 1, 6));
  const crowns = new THREE.InstancedMesh(crownGeo, wm('crown'), trees.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, wm('trunk'), trees.length);
  trees.forEach(([x, z, s], i) => {
    crowns.setMatrixAt(i, place(x, 4.2 * s, z, 2.2 * s, 2.6 * s, 2.2 * s));
    trunks.setMatrixAt(i, place(x, 1.5 * s, z, 1, 3 * s, 1));
  });
  crowns.castShadow = trunks.castShadow = true;
  group.add(crowns, trunks);

  // фонари по периметру площади: опоры и светящиеся головы (ночью)
  const lamps = [];
  for (let x = PZ.x0 + 8; x < PZ.x1 - 4; x += 14) { lamps.push([x, PZ.z0 + 5]); lamps.push([x, PZ.z1 - 5]); }
  for (let z = PZ.z0 + 14; z < PZ.z1 - 10; z += 14) { lamps.push([PZ.x0 + 5, z]); lamps.push([PZ.x1 - 5, z]); }
  boxes(group, lamps.map(([x, z]) => [x, 2.5, z, 0.12, 5, 0.12]), wm('pole'));
  boxes(group, lamps.map(([x, z]) => [x, 5.05, z, 0.9, 0.08, 0.22]), wm('lampHead'), { cast: false });
  return group;
}

// Проёмы витрины первого этажа: стена, центр вдоль стены (см), ширина (см), высота (м).
// Имя прежнее (arcadeOpenings): лобби строит по ним стеклянную витрину.
export function arcadeOpenings() {
  const arcade = [];
  for (let i = 0; i < 10; i++) {
    const x = (2.5 + i * 5) * 100;
    arcade.push({ wall: 'N', c: x, w: 400, h: 3.0 });
    if (i !== 4 && i !== 5) arcade.push({ wall: 'S', c: x, w: 400, h: 3.0 });
  }
  arcade.push({ wall: 'S', c: 25 * 100, w: 520, h: 3.1 });
  for (const z of [4, 10, 16]) arcade.push({ wall: 'W', c: z * 100, w: 400, h: 3.0 });
  for (const z of [4, 10]) arcade.push({ wall: 'E', c: z * 100, w: 400, h: 3.0 });
  return arcade;
}

// Оболочка здания. Окна ставятся ровно там, где они есть в планировках квартир (flats[].facade).
// opts.skipFloor — этаж (1…N), который строится отдельно; opts.roof === false — крышу строит уровень тура.
// Возвращает group.userData: walls (для наведения мыши), instances (окна для фильтра), roof, arcade.
export function buildFacade(building, opts = {}) {
  const P = building.plate;
  const W = P.width / 100;
  const D = P.depth / 100;
  const FH = building.floorHeight / 100;
  const N = building.floorsCount;
  const TOP = N * FH;
  const cx = W / 2;
  const cz = D / 2;
  const skip = opts.skipFloor || 0;
  const group = new THREE.Group();
  const walls = [];
  const spandrel = wm('spandrel');

  // ---------- Стены-панели (по ним же ловится наведение мыши) ----------
  const wallPlane = (width, y0, height, x, z, ry) => {
    if (height <= 0.01) return;
    const m = new THREE.Mesh(unitPlane(), spandrel);
    m.scale.set(width, height, 1);
    m.position.set(x, y0 + height / 2, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    walls.push(m);
  };
  const sides = [
    { name: 'N', w: W, x: cx, z: 0, ry: Math.PI },
    { name: 'S', w: W, x: cx, z: D, ry: 0 },
    { name: 'W', w: D, x: 0, z: cz, ry: -Math.PI / 2 },
    { name: 'E', w: D, x: W, z: cz, ry: Math.PI / 2 },
  ];
  for (const s of sides) {
    if (skip >= 1 && skip <= N) {
      wallPlane(s.w, 0, (skip - 1) * FH, s.x, s.z, s.ry);
      wallPlane(s.w, skip * FH, TOP - skip * FH, s.x, s.z, s.ry);
    } else {
      wallPlane(s.w, 0, TOP, s.x, s.z, s.ry);
    }
  }
  const roof = new THREE.Mesh(cached('roofGeo', () => new THREE.PlaneGeometry(1, 1)), wm('railTop'));
  roof.scale.set(W, D, 1);
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(cx, TOP, cz);
  roof.receiveShadow = true;
  if (opts.roof !== false) { group.add(roof); walls.push(roof); }

  // ---------- Торцы перекрытий: белые пояса по периметру на каждом этаже ----------
  const bands = [];
  const bandH = 0.24;
  const out = 0.1;
  for (let i = 1; i <= N; i++) {
    const y = i * FH;
    bands.push([cx, y, -out / 2, W + 2 * out, bandH, out + 0.02]);
    bands.push([cx, y, D + out / 2, W + 2 * out, bandH, out + 0.02]);
    bands.push([-out / 2, y, cz, out + 0.02, bandH, D]);
    bands.push([W + out / 2, y, cz, out + 0.02, bandH, D]);
  }
  boxes(group, bands, wm('band'), { receive: true });

  // ---------- Стойки витража через 125 см ----------
  const mull = [];
  const mt = 0.07;
  for (let k = 0; k * 1.25 <= W + 0.001; k++) {
    const x = k * 1.25;
    mull.push([x, TOP / 2, -0.06, mt, TOP, 0.14]);
    mull.push([x, TOP / 2, D + 0.06, mt, TOP, 0.14]);
  }
  for (let k = 1; k * 1.25 < D - 0.001; k++) {
    const z = k * 1.25;
    mull.push([-0.06, TOP / 2, z, 0.14, TOP, mt]);
    mull.push([W + 0.06, TOP / 2, z, 0.14, TOP, mt]);
  }
  boxes(group, mull, wm('mullion'));

  // ---------- Светодиодные линии: углы, пояс над лобби, кромка крыши ----------
  const leds = [];
  for (const [x, z] of [[-0.07, -0.07], [W + 0.07, -0.07], [-0.07, D + 0.07], [W + 0.07, D + 0.07]]) leds.push([x, TOP / 2, z, 0.06, TOP, 0.06]);
  for (const y of [FH - 0.13, TOP + 1.18]) {
    leds.push([cx, y, -0.13, W + 0.3, 0.035, 0.03]);
    leds.push([cx, y, D + 0.13, W + 0.3, 0.035, 0.03]);
    leds.push([-0.13, y, cz, 0.03, 0.035, D + 0.3]);
    leds.push([W + 0.13, y, cz, 0.03, 0.035, D + 0.3]);
  }
  boxes(group, leds, wm('ledFacade'), { cast: false });

  // ---------- Панорамные окна: свечение комнаты за стеклом + отражающее стекло ----------
  const wins = building.flats.filter((f) => f.floor !== skip)
    .flatMap((f) => f.facade.filter((w) => w.kind === 'window' || w.kind === 'polifora').map((w) => ({ w, f })));
  const arcade = skip !== 1 ? arcadeOpenings() : [];
  const total = wins.length + arcade.length;
  const glowMesh = new THREE.InstancedMesh(unitPlane(), wm('glow'), Math.max(1, total));
  const glassMesh = new THREE.InstancedMesh(unitPlane(), wm('vision'), Math.max(1, total));
  glowMesh.count = glassMesh.count = total;
  glassMesh.renderOrder = 1;
  const litRnd = window.RNG.create('lights');
  const instances = [];
  const glassH = V.GLASS_TOP - V.GLASS_Y0;
  wins.forEach((e, i) => {
    const y = (e.f.floor - 1) * FH + V.GLASS_Y0 + glassH / 2;
    onWall(e.w.wall, e.w.c, y, W, D, dummy, 0.012);
    dummy.scale.set(e.w.w / 100, glassH, 1);
    dummy.updateMatrix();
    glowMesh.setMatrixAt(i, dummy.matrix);
    onWall(e.w.wall, e.w.c, y, W, D, dummy, 0.03);
    dummy.updateMatrix();
    glassMesh.setMatrixAt(i, dummy.matrix);
    const lit = litRnd.chance(0.38);
    glowMesh.setColorAt(i, lit ? WINDOW_COLORS.lit : WINDOW_COLORS.dark);
    instances.push({ mesh: glowMesh, index: i, flat: e.f, lit });
  });
  // витрина лобби: всегда освещена изнутри
  arcade.forEach((a, k) => {
    const i = wins.length + k;
    onWall(a.wall, a.c, a.h / 2 + 0.02, W, D, dummy, 0.012);
    dummy.scale.set(a.w / 100, a.h, 1);
    dummy.updateMatrix();
    glowMesh.setMatrixAt(i, dummy.matrix);
    onWall(a.wall, a.c, a.h / 2 + 0.02, W, D, dummy, 0.03);
    dummy.updateMatrix();
    glassMesh.setMatrixAt(i, dummy.matrix);
    glowMesh.setColorAt(i, WINDOW_COLORS.lobby);
  });
  if (!total) glowMesh.setColorAt(0, WINDOW_COLORS.dark);
  group.add(glowMesh, glassMesh);

  // ---------- Балконы-консоли со стеклянными ограждениями ----------
  const bal = building.balconies || [];
  if (bal.length) {
    const depth = 1.5;
    const slabs = [];
    const rails = [];
    const tops = [];
    for (const b of bal) {
      const bw = b.w / 100 + 0.4;
      const y0 = (b.floor - 1) * FH;
      const sgn = b.side === 'N' ? -1 : 1;
      const zf = b.side === 'N' ? 0 : D; // плоскость фасада
      const zc = zf + sgn * (depth / 2 + 0.1);
      const zFront = zf + sgn * (depth + 0.1);
      const x = b.c / 100;
      slabs.push([x, y0 - 0.06, zc, bw, 0.16, depth]);
      rails.push([x, y0 + 0.55, zFront, bw, 1.0, 0.02]);
      rails.push([x - bw / 2, y0 + 0.55, zc, 0.02, 1.0, depth]);
      rails.push([x + bw / 2, y0 + 0.55, zc, 0.02, 1.0, depth]);
      tops.push([x, y0 + 1.07, zFront, bw + 0.03, 0.04, 0.05]);
      tops.push([x - bw / 2, y0 + 1.07, zc, 0.05, 0.04, depth]);
      tops.push([x + bw / 2, y0 + 1.07, zc, 0.05, 0.04, depth]);
    }
    boxes(group, slabs, wm('band'), { receive: true });
    const railMesh = boxes(group, rails, wm('railGlass'), { cast: false });
    railMesh.renderOrder = 2;
    boxes(group, tops, wm('railTop'));
  }

  // ---------- Крыша: стеклянный парапет, терраса, павильон выхода ----------
  {
    const rh = 1.1;
    const rails = [
      [cx, TOP + rh / 2, 0.05, W, rh, 0.02], [cx, TOP + rh / 2, D - 0.05, W, rh, 0.02],
      [0.05, TOP + rh / 2, cz, 0.02, rh, D], [W - 0.05, TOP + rh / 2, cz, 0.02, rh, D],
    ];
    const railMesh = boxes(group, rails, wm('railGlass'), { cast: false });
    railMesh.renderOrder = 2;
    boxes(group, [
      [cx, TOP + 0.12, 0.05, W + 0.24, 0.24, 0.24], [cx, TOP + 0.12, D - 0.05, W + 0.24, 0.24, 0.24],
      [0.05, TOP + 0.12, cz, 0.24, 0.24, D], [W - 0.05, TOP + 0.12, cz, 0.24, 0.24, D],
    ], wm('band'));
  }
  if (opts.roof !== false) {
    // павильон выхода на крышу над ядром: стеклянный объём с белой плитой
    const px0 = 19.5; const px1 = 26.2; const pz0 = 8.5; const pz1 = 16.4; const ph = 3.2;
    boxes(group, [[(px0 + px1) / 2, TOP + ph / 2, (pz0 + pz1) / 2, px1 - px0, ph, pz1 - pz0]], wm('vision'), { cast: false });
    boxes(group, [[(px0 + px1) / 2, TOP + ph + 0.15, (pz0 + pz1) / 2, px1 - px0 + 0.6, 0.3, pz1 - pz0 + 0.6]], wm('band'));
    boxes(group, [[(px0 + px1) / 2, TOP + ph + 0.01, pz0 - 0.29, px1 - px0 + 0.5, 0.04, 0.03]], wm('ledWarm'), { cast: false });
    // настил террасы и кадки с зеленью
    const deck = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(14, 12), 14, 12), wm('deck'));
    deck.rotation.x = -Math.PI / 2;
    deck.position.set(37, TOP + 0.01, 10);
    group.add(deck);
    const pots = [[31, 5], [43, 5], [31, 15], [43, 15], [8, 4], [8, 16], [13, 4], [13, 16]];
    boxes(group, pots.map(([x, z]) => [x, TOP + 0.4, z, 1.2, 0.8, 1.2]), wm('planter'));
    const greens = new THREE.InstancedMesh(cached('crownLow', () => new THREE.IcosahedronGeometry(1, 1)), wm('greenery'), pots.length);
    pots.forEach(([x, z], i) => greens.setMatrixAt(i, place(x, TOP + 1.5, z, 0.9, 1.1, 0.9)));
    greens.castShadow = true;
    group.add(greens);
  }

  // ---------- Козырёк над входом в лобби (юг, по центру) ----------
  boxes(group, [[25, FH - 0.32, D + 1.8, 9, 0.22, 3.6]], wm('band'));
  boxes(group, [[25, FH - 0.44, D + 3.55, 9, 0.03, 0.05]], wm('ledWarm'), { cast: false });

  // ---------- Въезд в паркинг (восточный торец) ----------
  const gate = new THREE.Mesh(unitPlane(), wm('gate'));
  gate.scale.set(5.4, 2.7, 1);
  gate.position.set(W + 0.04, 1.35, 16.2);
  gate.rotation.y = Math.PI / 2;
  group.add(gate);
  boxes(group, [[W + 0.08, 2.8, 16.2, 0.16, 0.16, 5.8], [W + 0.08, 1.4, 13.3, 0.16, 2.8, 0.16], [W + 0.08, 1.4, 19.1, 0.16, 2.8, 0.16]], wm('band'));
  const sign = new THREE.Mesh(unitPlane(), parkingSign());
  sign.scale.set(1.6, 0.8, 1);
  sign.position.set(W + 0.1, 3.4, 16.2);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);

  group.userData.walls = walls;
  group.userData.instances = instances;
  group.userData.glow = glowMesh;
  group.userData.roof = roof;
  group.userData.arcade = arcade;
  group.userData.top = TOP;
  return group;
}
