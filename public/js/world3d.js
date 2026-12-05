// Мир вокруг дома Palazzo Serenissima и сама «оболочка» фасада.
// buildEnvironment() — остров с площадью, лагуна, северный канал с палаццо на том берегу,
// церкви, гондолы, небо; из окон разных сторон дома открываются разные виды.
// buildFacade() — стены, окна, лоджии, аркада, зубцы, кампанила; skipFloor убирает один этаж
// (его заменяет настоящий интерьер с окнами).
// Координаты в метрах: x — вдоль дома (0…50), z — вглубь (север z = 0, юг z = 20), y — вверх.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from './three/common.js';
import * as V from './three/venetian.js';

const geoCache = new Map();
const cached = (key, make) => {
  if (!geoCache.has(key)) {
    const g = make();
    if (g.isBufferGeometry) g.userData.shared = true;
    else for (const k of Object.keys(g)) g[k].userData.shared = true;
    geoCache.set(key, g);
  }
  return geoCache.get(key);
};

// Единичные арки: окно 1 × 1 в плоскости XY, лицом к +z
export function archFrameAndGlass(kind) {
  return cached('arch:' + kind, () => {
    let frame;
    let glass;
    if (kind === 'poly') {
      const col = 0.047;
      const a = (1 - 2 * col) / 3;
      const arches = [
        V.archContour(new THREE.Path(), -(a + col), 0, a, 0.875, 0.5),
        V.archContour(new THREE.Path(), 0, 0, a, 1, 0.62),
        V.archContour(new THREE.Path(), a + col, 0, a, 0.875, 0.5),
      ];
      const outer = new THREE.Shape(V.pts(V.archContour(new THREE.Path(), 0, -0.07, 1.14, 1.14, 0.84)));
      outer.holes.push(...arches.map((p) => new THREE.Path(V.pts(p))));
      frame = new THREE.ExtrudeGeometry(outer, { depth: 0.1, bevelEnabled: false });
      glass = mergeGeometries(arches.map((p) => new THREE.ShapeGeometry(new THREE.Shape(V.pts(p)))));
    } else {
      const hole = V.archContour(new THREE.Path(), 0, 0, 1, 1, 0.62);
      const outer = new THREE.Shape(V.pts(V.archContour(new THREE.Path(), 0, -0.07, 1.14, 1.14, 0.62)));
      outer.holes.push(new THREE.Path(V.pts(hole)));
      frame = new THREE.ExtrudeGeometry(outer, { depth: 0.1, bevelEnabled: false });
      glass = new THREE.ShapeGeometry(new THREE.Shape(V.pts(hole)));
    }
    glass.translate(0, 0, 0.04);
    return { frame, glass };
  });
}

// Лоджия с балюстрадой: ширина 3,2 м, вынос 0,9 м, начало отсчёта — по центру на уровне пола
export function balconyGeometry() {
  return cached('balcony', () => {
    const parts = [];
    const box = (w, h, d, x, y, z) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      parts.push(g.toNonIndexed());
    };
    box(3.2, 0.14, 0.9, 0, -0.07, 0.45);
    box(3.2, 0.07, 0.1, 0, 1.0, 0.85);
    box(3.2, 0.1, 0.1, 0, 0.16, 0.85);
    box(0.1, 1.0, 0.1, -1.55, 0.5, 0.85);
    box(0.1, 1.0, 0.1, 1.55, 0.5, 0.85);
    box(0.07, 1.0, 0.9, -1.58, 0.5, 0.45);
    box(0.07, 1.0, 0.9, 1.58, 0.5, 0.45);
    for (let i = 0; i < 17; i++) {
      const g = new THREE.CylinderGeometry(0.028, 0.034, 0.8, 8);
      g.translate(-1.45 + i * 0.18125, 0.57, 0.85);
      parts.push(g.toNonIndexed());
    }
    return mergeGeometries(parts);
  });
}

// Зубец парапета «ласточкин хвост» как на Дворце дожей
function merloGeometry() {
  return cached('merlo', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(0.8, 0); s.lineTo(0.8, 0.7); s.lineTo(0.6, 1.15);
    s.lineTo(0.4, 0.85); s.lineTo(0.2, 1.15); s.lineTo(0, 0.7); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: false });
    g.translate(-0.4, 0, -0.17);
    return g;
  });
}

// Знак въезда в паркинг: синий квадрат с буквой P и подписью по-итальянски
export function parkingSign() {
  if (geoCache.has('sign')) return geoCache.get('sign');
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#16345d';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#f4efe3';
  g.lineWidth = 8;
  g.strokeRect(10, 10, 492, 236);
  g.fillStyle = '#f4efe3';
  g.font = 'bold 150px Georgia, serif';
  g.textAlign = 'center';
  g.fillText('P', 110, 170);
  g.font = 'bold 40px Georgia, serif';
  g.fillText('PARCHEGGIO', 330, 120);
  g.font = '34px Georgia, serif';
  g.fillText('livello −1', 330, 175);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  geoCache.set('sign', tex);
  return tex;
}

const stoneMat = () => V.material('stone');
const mkBox = (parent, w, h, d, x, y, z, mat) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || stoneMat());
  m.position.set(x, y, z);
  parent.add(m);
  return m;
};

// Кампанила на лифтовом ядре
export function campanile(group, cx, cz, baseY) {
  const brick = V.material('wall:rosso');
  const tower = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(5.6, 14, 5.6), 5.6, 14), brick);
  tower.position.set(cx, baseY + 7, cz);
  group.add(tower);
  mkBox(group, 6.2, 0.4, 6.2, cx, baseY + 14.2, cz);
  const belfry = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(5, 3.6, 5), 5, 3.6), V.material('wall:crema'));
  belfry.position.set(cx, baseY + 16.2, cz);
  group.add(belfry);
  const { frame, glass } = archFrameAndGlass('arch');
  const dark = new THREE.MeshBasicMaterial({ color: 0x1c1712 });
  dark.userData.shared = true;
  for (const [ry, ox, oz] of [[0, 0, 2.5], [Math.PI, 0, -2.5], [-Math.PI / 2, -2.5, 0], [Math.PI / 2, 2.5, 0]]) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(frame, stoneMat()), new THREE.Mesh(glass, dark));
    g.scale.set(1.6, 2.6, 1);
    g.rotation.y = ry;
    g.position.set(cx + ox, baseY + 14.9, cz + oz);
    group.add(g);
  }
  mkBox(group, 5.4, 0.35, 5.4, cx, baseY + 18.15, cz);
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(4.1, 6.5, 4), new THREE.MeshStandardMaterial({ color: 0x5f9c8c, roughness: 0.6 }));
  pyramid.rotation.y = Math.PI / 4;
  pyramid.position.set(cx, baseY + 21.6, cz);
  group.add(pyramid);
  const vane = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), V.material('brass'));
  vane.position.set(cx, baseY + 25.1, cz);
  group.add(vane);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.5), V.material('brass'));
  wing.position.set(cx, baseY + 25.8, cz);
  group.add(wing);
}

// Деревянная терраса-альтана на крыше
export function altana(group, x, z, baseY) {
  const wood = V.material('wood');
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 4.5), wood);
  deck.position.y = 3;
  g.add(deck);
  for (const [px, pz] of [[-3.5, -2], [3.5, -2], [-3.5, 2], [3.5, 2]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 0.2), wood);
    post.position.set(px, 1.5, pz);
    g.add(post);
    const post2 = post.clone();
    post2.scale.y = 0.55;
    post2.position.set(px, 3.8, pz);
    g.add(post2);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.08, 0.08), wood);
  for (const zz of [-2.1, 2.1]) { const r = rail.clone(); r.position.set(0, 4.0, zz); g.add(r); }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.14, 4.9), new THREE.MeshStandardMaterial({ color: 0xb3563f, roughness: 0.7 }));
  awning.position.y = 5.1;
  g.add(awning);
  g.position.set(x, baseY + 0.3, z);
  group.add(g);
}

// Церковь с куполом и колокольней
function church(group, x, z, ry, mat) {
  const g = new THREE.Group();
  const nave = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(16, 14, 26), 16, 14), mat);
  nave.position.y = 7;
  g.add(nave);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 6, 24), V.material('wall:crema'));
  drum.position.y = 17;
  g.add(drum);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(6.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9ac6b6, roughness: 0.5 }));
  dome.position.y = 20;
  g.add(dome);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 2.4, 12), V.material('stone'));
  lantern.position.y = 27.2;
  g.add(lantern);
  const tower = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(4.5, 30, 4.5), 4.5, 30), V.material('wall:rosso'));
  tower.position.set(11, 15, 9);
  g.add(tower);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.4, 6, 4), new THREE.MeshStandardMaterial({ color: 0x5f9c8c, roughness: 0.6 }));
  cap.rotation.y = Math.PI / 4;
  cap.position.set(11, 33, 9);
  g.add(cap);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  group.add(g);
}

// Ряд палаццо на том берегу северного канала: фасады лицом к +z (к нашему дому)
function neighbors(group, z0) {
  const rnd = window.RNG.create('neighbors');
  const colors = ['rosa', 'ocra', 'crema', 'rosso', 'celeste', 'salvia'];
  const instances = [];
  let x = -118;
  while (x < 168) {
    const w = rnd.int(12, 21);
    const floors = rnd.int(4, 6);
    const hgt = floors * 3.7;
    const color = rnd.pick(colors);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, hgt, 16), new THREE.MeshStandardMaterial({ color: 0xd9c9ac, roughness: 0.9 }));
    body.position.set(x + w / 2, hgt / 2, z0 - 8);
    group.add(body);
    const front = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(w - 0.1, hgt), w, hgt), V.material('wall:' + color));
    front.position.set(x + w / 2, hgt / 2, z0 + 0.01);
    group.add(front);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.6, 16.5), new THREE.MeshStandardMaterial({ color: 0xa4553a, roughness: 0.8 }));
    roof.position.set(x + w / 2, hgt + 0.3, z0 - 8);
    group.add(roof);
    for (let f = 0; f < floors; f++) {
      const n = Math.max(2, Math.floor((w - 2.5) / 3.3));
      for (let i = 0; i < n; i++) {
        instances.push({
          x: x + (w / n) * (i + 0.5),
          y: f === 0 ? 0.0 : f * 3.7 + 0.9,
          big: f === 0,
          lit: rnd.chance(0.3),
        });
      }
    }
    x += w;
  }
  const { frame, glass } = archFrameAndGlass('arch');
  const frames = new THREE.InstancedMesh(frame, stoneMat(), instances.length);
  const glasses = new THREE.InstancedMesh(glass, new THREE.MeshBasicMaterial({ color: 0xffffff }), instances.length);
  const d = new THREE.Object3D();
  instances.forEach((it, i) => {
    d.position.set(it.x, it.y, z0 + 0.02);
    d.scale.set(it.big ? 2.2 : 1.2, it.big ? 2.8 : 1.5, 1);
    d.updateMatrix();
    frames.setMatrixAt(i, d.matrix);
    glasses.setMatrixAt(i, d.matrix);
    glasses.setColorAt(i, new THREE.Color(it.lit ? 0xf2cf86 : 0x27374a));
  });
  group.add(frames, glasses);
}

function gondola(group, x, z, ry) {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.25, metalness: 0.3 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a1f27, roughness: 0.7 });
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), hullMat);
  hull.scale.set(5.6, 0.34, 0.62);
  hull.position.y = 0.05;
  g.add(hull);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 0.8), seatMat);
  seat.position.set(0.3, 0.3, 0);
  g.add(seat);
  const prow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.12), V.material('brass'));
  prow.position.set(5.3, 0.55, 0);
  g.add(prow);
  g.position.set(x, -0.3, z);
  g.rotation.y = ry;
  group.add(g);
}

// Мир вокруг дома: небо, вода, площадь, канал с палаццо, церкви, гондолы, бриколы, три флагштока
export function buildEnvironment() {
  const group = new THREE.Group();
  const cx = 25;
  const cz = 10;
  const sky = V.skyDome(0);
  sky.position.set(cx, 0, cz);
  group.add(sky);

  const water = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(900, 900), 90, 90), V.material('water'));
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, -0.4, cz);
  group.add(water);

  // остров дома: площадь
  const PZ = { x0: -30, x1: 80, z0: -14, z1: 53 };
  const pw = PZ.x1 - PZ.x0;
  const pd = PZ.z1 - PZ.z0;
  mkBox(group, pw + 1.2, 0.8, pd + 1.2, (PZ.x0 + PZ.x1) / 2, -0.4, (PZ.z0 + PZ.z1) / 2);
  const piazza = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(pw, pd), pw / 4, pd / 4), V.material('paving'));
  piazza.rotation.x = -Math.PI / 2;
  piazza.position.set((PZ.x0 + PZ.x1) / 2, 0.01, (PZ.z0 + PZ.z1) / 2);
  group.add(piazza);

  // северный берег канала с рядом палаццо
  const bankZ = -30;
  mkBox(group, 300, 0.8, 50, 25, -0.4, bankZ - 25);
  const bank = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(300, 50), 75, 12), V.material('paving'));
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(25, 0.01, bankZ - 25);
  group.add(bank);
  neighbors(group, bankZ);

  // арочный мостик через канал
  {
    const s = new THREE.Shape();
    s.moveTo(-8, 0); s.lineTo(8, 0); s.lineTo(8, 1.4);
    s.quadraticCurveTo(0, 3.2, -8, 1.4); s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-6, 0); hole.lineTo(6, 0); hole.quadraticCurveTo(0, 2.0, -6, 0);
    s.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 4, bevelEnabled: false });
    const bridge = new THREE.Mesh(geo, stoneMat());
    bridge.rotation.y = Math.PI / 2;
    bridge.position.set(88, -0.4, -22);
    // мостик идёт поперёк канала: длинная сторона вдоль z
    bridge.scale.set(1.0, 1.0, 1.0);
    group.add(bridge);
  }

  // церкви с запада и востока через воду
  church(group, -88, 18, 0.2, V.material('wall:crema'));
  church(group, 150, 30, -0.3, V.material('wall:rosa'));

  // бриколы и гондолы: канал и лагуна с юга
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 0.9 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2c4f86, roughness: 0.8 });
  for (let i = 0; i < 12; i++) {
    const x = cx - pw / 2 + 6 + i * 9.3;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.5, 10), i % 2 ? poleMat : stripeMat);
    pole.position.set(x, 1.4, PZ.z1 + 2.2);
    group.add(pole);
  }
  for (const [gx, gz, ry] of [[-6, 58.5, 0.05], [15, 60, -0.04], [41, 58.8, 0.03], [66, 60.4, -0.06]]) gondola(group, gx, gz, ry);
  for (const [gx, gz, ry] of [[10, -21, 0.0], [40, -22, 0.02], [-25, -21.5, -0.03]]) gondola(group, gx, gz, ry);

  // три флагштока перед домом
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.6 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xa8201f, roughness: 0.8, side: THREE.DoubleSide });
  for (const x of [12, 25, 38]) {
    mkBox(group, 1.2, 0.5, 1.2, x, 0.25, 36, stoneMat());
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 18, 10), mastMat);
    mast.position.set(x, 9.5, 36);
    group.add(mast);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), flagMat);
    flag.position.set(x + 1.7, 16.5, 36);
    group.add(flag);
  }
  return group;
}

// Арки аркады первого этажа: стена, центр вдоль стены (см), ширина (см), высота (м)
export function arcadeOpenings() {
  const arcade = [];
  for (let i = 0; i < 10; i++) {
    const x = (2.5 + i * 5) * 100;
    arcade.push({ wall: 'N', c: x, w: 300, h: 3.0 });
    if (i !== 4 && i !== 5) arcade.push({ wall: 'S', c: x, w: 300, h: 3.0 });
  }
  arcade.push({ wall: 'S', c: 25 * 100, w: 520, h: 3.1 });
  for (const z of [4, 10, 16]) arcade.push({ wall: 'W', c: z * 100, w: 300, h: 3.0 });
  for (const z of [4, 10]) arcade.push({ wall: 'E', c: z * 100, w: 300, h: 3.0 });
  return arcade;
}

// Оболочка здания. Окна ставятся ровно там, где они есть в планировках квартир (flats[].facade).
// opts.skipFloor — этаж (1…N), который строится отдельно: на нём нет стен, окон и аркады оболочки.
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
  const rosa = V.material('wall:rosa');
  const rustic = V.material('rustic');
  const stone = stoneMat();

  const wallPlane = (width, y0, height, mat, x, z, ry) => {
    if (height <= 0.01) return;
    const g = V.scaleUV(new THREE.PlaneGeometry(width, height), width, height);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y0 + height / 2, z);
    m.rotation.y = ry;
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
    if (skip !== 1) wallPlane(s.w, 0, FH, rustic, s.x, s.z, s.ry);
    // штукатурка: выше и ниже пропущенного этажа
    const a0 = FH;
    if (skip >= 2 && skip <= N) {
      wallPlane(s.w, a0, (skip - 1) * FH - a0, rosa, s.x, s.z, s.ry);
      wallPlane(s.w, skip * FH, TOP - skip * FH, rosa, s.x, s.z, s.ry);
    } else {
      wallPlane(s.w, a0, TOP - a0, rosa, s.x, s.z, s.ry);
    }
  }
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x66706f, roughness: 0.8 }));
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(cx, TOP, cz);
  if (opts.roof !== false) { group.add(roof); walls.push(roof); }

  for (const [qx, qz] of [[0, 0], [W, 0], [0, D], [W, D]]) mkBox(group, 0.9, TOP + 0.2, 0.9, qx, TOP / 2, qz);
  for (let i = 1; i <= N; i++) {
    const y = i * FH - 0.05;
    const big = i === N;
    const t = big ? 0.55 : 0.26;
    const h = big ? 0.5 : 0.24;
    mkBox(group, W + 2 * t, h, t, cx, y, -t / 2 + 0.01);
    mkBox(group, W + 2 * t, h, t, cx, y, D + t / 2 - 0.01);
    mkBox(group, t, h, D, -t / 2 + 0.01, y, cz);
    mkBox(group, t, h, D, W + t / 2 - 0.01, y, cz);
  }
  const parapetH = 0.8;
  mkBox(group, W + 0.4, parapetH, 0.34, cx, TOP + parapetH / 2, 0.17);
  mkBox(group, W + 0.4, parapetH, 0.34, cx, TOP + parapetH / 2, D - 0.17);
  mkBox(group, 0.34, parapetH, D, 0.17, TOP + parapetH / 2, cz);
  mkBox(group, 0.34, parapetH, D, W - 0.17, TOP + parapetH / 2, cz);

  const dummy = new THREE.Object3D();
  const merlo = new THREE.InstancedMesh(merloGeometry(), stone, 400);
  let mi = 0;
  const putMerlo = (x, z, ry) => {
    dummy.position.set(x, TOP + parapetH, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    merlo.setMatrixAt(mi++, dummy.matrix);
  };
  for (let x = 0.7; x < W - 0.5; x += 1.25) { putMerlo(x, 0.17, 0); putMerlo(x, D - 0.17, 0); }
  for (let z = 1.3; z < D - 0.9; z += 1.25) { putMerlo(0.17, z, Math.PI / 2); putMerlo(W - 0.17, z, Math.PI / 2); }
  merlo.count = mi;
  if (opts.merli !== false) group.add(merlo);

  // дымоходы-«фумайоли»
  const chimGeo = cached('chimney', () => mergeGeometries([
    (() => { const g = new THREE.BoxGeometry(0.6, 1.4, 0.6); g.translate(0, 0.7, 0); return g.toNonIndexed(); })(),
    (() => { const g = new THREE.CylinderGeometry(0.62, 0.3, 0.7, 12); g.translate(0, 1.75, 0); return g.toNonIndexed(); })(),
  ]));
  const chim = new THREE.InstancedMesh(chimGeo, new THREE.MeshStandardMaterial({ color: 0xc7704f, roughness: 0.8 }), 14);
  const chimRnd = window.RNG.create('chimneys');
  const chimneys = [];
  for (let i = 0; i < 14; i++) {
    const p = { x: 4 + chimRnd.next() * (W - 8), z: 3 + chimRnd.next() * (D - 6) };
    chimneys.push(p);
    dummy.position.set(p.x, TOP, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chim.setMatrixAt(i, dummy.matrix);
  }
  group.add(chim);
  group.userData.chimneys = chimneys;

  campanile(group, (P.coreX + P.coreWidth / 2) / 100, (P.flatDepth + P.corridor + P.flatDepth / 2) / 100, TOP);
  altana(group, 8, 4.5, TOP);

  // ---------- Окна, лоджии, аркада ----------
  const wins = building.flats.filter((f) => f.floor !== skip)
    .flatMap((f) => f.facade.filter((w) => w.kind === 'window' || w.kind === 'polifora').map((w) => ({ w, f })));
  const singles = wins.filter((e) => e.w.kind === 'window');
  const polis = wins.filter((e) => e.w.kind === 'polifora');
  const balconies = building.flats
    .flatMap((f) => f.facade.filter((w) => w.kind === 'polifora' && (w.wall === 'N' || w.wall === 'S')).map((w) => ({ w, f })));

  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const litRnd = window.RNG.create('lights');
  const instances = [];

  const onWall = (wall, c, y, out) => {
    const m = c / 100;
    if (wall === 'N') { out.position.set(m, y, -0.01); out.rotation.y = Math.PI; }
    else if (wall === 'S') { out.position.set(m, y, D + 0.01); out.rotation.y = 0; }
    else if (wall === 'W') { out.position.set(-0.01, y, m); out.rotation.y = -Math.PI / 2; }
    else { out.position.set(W + 0.01, y, m); out.rotation.y = Math.PI / 2; }
  };

  const lightsAll = []; // для стабильной «подсветки окон»: считаем по всем квартирам, чтобы вид не прыгал
  function addWindows(list, kind, height) {
    const { frame, glass } = archFrameAndGlass(kind);
    const frames = new THREE.InstancedMesh(frame, stone, list.length || 1);
    const glasses = new THREE.InstancedMesh(glass, glassMat, list.length || 1);
    frames.count = glasses.count = list.length;
    list.forEach((e, i) => {
      onWall(e.w.wall, e.w.c, (e.f.floor - 1) * FH + 0.9, dummy);
      dummy.scale.set(e.w.w / 100, height, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      glasses.setMatrixAt(i, dummy.matrix);
      const lit = litRnd.chance(0.3);
      glasses.setColorAt(i, new THREE.Color(lit ? 0xf2cf86 : 0x27374a));
      instances.push({ mesh: glasses, index: i, flat: e.f, lit });
    });
    group.add(frames, glasses);
  }
  void lightsAll;
  addWindows(singles, 'arch', 1.4);
  addWindows(polis, 'poly', 1.6);

  const bal = new THREE.InstancedMesh(balconyGeometry(), stone, balconies.length || 1);
  bal.count = balconies.length;
  balconies.forEach((e, i) => {
    onWall(e.w.wall, e.w.c, (e.f.floor - 1) * FH, dummy);
    dummy.scale.set(Math.max(1, (e.w.w / 100 + 0.8) / 3.2), 1, 1);
    dummy.updateMatrix();
    bal.setMatrixAt(i, dummy.matrix);
  });
  group.add(bal);

  // аркада первого этажа
  if (skip !== 1) {
    const arcade = arcadeOpenings();
    const { frame, glass } = archFrameAndGlass('arch');
    const frames = new THREE.InstancedMesh(frame, stone, arcade.length);
    const glasses = new THREE.InstancedMesh(glass, glassMat, arcade.length);
    arcade.forEach((a, i) => {
      onWall(a.wall, a.c, 0, dummy);
      dummy.scale.set(a.w / 100, a.h, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      glasses.setMatrixAt(i, dummy.matrix);
      glasses.setColorAt(i, new THREE.Color(0xe9c37a));
    });
    group.add(frames, glasses);
    group.userData.arcade = arcade;
  }
  for (let i = 0; i < 3; i++) mkBox(group, 8 - i * 0.8, 0.17, 1.2, 25, 0.09 + i * 0.17, D + 0.6 + (2 - i) * 0.5);

  // въезд в паркинг
  const gate = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.7), new THREE.MeshBasicMaterial({ color: 0x0b0b0c }));
  gate.position.set(W + 0.03, 1.35, 16.2);
  gate.rotation.y = Math.PI / 2;
  group.add(gate);
  mkBox(group, 0.3, 3.1, 5.9, W + 0.01, 1.55, 16.2);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: parkingSign() }));
  sign.position.set(W + 0.35, 3.7, 16.2);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);

  group.userData.walls = walls;
  group.userData.instances = instances;
  group.userData.roof = roof;
  return group;
}

export const FACADE_ARCADE = { arcadeSpacing: 5 };
