// 3D-фасад дома Palazzo Serenissima: остров с площадью и лагуной, облицовка в венецианском стиле.
// Окна стоят ровно там, где они есть в планировках квартир (building.flats[].facade).
// Координаты сцены в метрах: x — вдоль дома (0…50), z — вглубь (север z = 0, юг z = 20), y — вверх.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, newRenderer } from './three/common.js';
import * as V from './three/venetian.js';

const DARK = new THREE.Color(0x27374a);
const WARM = new THREE.Color(0xf2cf86);
const GOLD = new THREE.Color(0xffc94d);
const DIM = new THREE.Color(0x1d2733);

// Единичные арки: окно 1 × 1 в плоскости XY, лицом к +z
function archFrameAndGlass(kind) {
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
}

// Балкон-лоджия с балюстрадой: ширина 3,2 м, вынос 0,9 м, начало отсчёта — по центру на уровне пола
function balconyGeometry() {
  const parts = [];
  const box = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  box(3.2, 0.14, 0.9, 0, -0.07, 0.45); // плита
  box(3.2, 0.07, 0.1, 0, 1.0, 0.85); // поручень
  box(3.2, 0.1, 0.1, 0, 0.16, 0.85); // нижний пояс
  box(0.1, 1.0, 0.1, -1.55, 0.5, 0.85);
  box(0.1, 1.0, 0.1, 1.55, 0.5, 0.85);
  box(0.07, 1.0, 0.9, -1.58, 0.5, 0.45);
  box(0.07, 1.0, 0.9, 1.58, 0.5, 0.45);
  for (let i = 0; i < 17; i++) {
    const g = new THREE.CylinderGeometry(0.028, 0.034, 0.8, 8);
    g.translate(-1.45 + i * 0.18125, 0.57, 0.85);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// Зубец парапета «ласточкин хвост» как на Дворце дожей
function merloGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0.8, 0); s.lineTo(0.8, 0.7); s.lineTo(0.6, 1.15);
  s.lineTo(0.4, 0.85); s.lineTo(0.2, 1.15); s.lineTo(0, 0.7); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: false });
  g.translate(-0.4, 0, -0.17);
  return g;
}

// Знак въезда в паркинг: синий квадрат с буквой P и подписью по-итальянски
function parkingSign() {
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
  return tex;
}

export function createFacade(canvas, building, hooks = {}) {
  const P = building.plate;
  const W = P.width / 100;
  const D = P.depth / 100;
  const FH = building.floorHeight / 100;
  const N = building.floorsCount;
  const TOP = N * FH;
  const cx = W / 2;
  const cz = D / 2;

  const renderer = newRenderer(canvas);
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe0ee);
  scene.fog = new THREE.Fog(0xdfe6e8, 160, 430);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 1500);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(cx, TOP * 0.42, cz);
  controls.minDistance = 25;
  controls.maxDistance = 260;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.enablePan = true;

  let queued = false;
  const render = () => {
    queued = false;
    if (canvas.clientWidth > 0) renderer.render(scene, camera);
  };
  const requestRender = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  };
  controls.addEventListener('change', requestRender);

  // ---------- Небо, свет ----------
  const sky = V.skyDome(0);
  sky.position.set(cx, 0, cz);
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x9aa4ad, 1.35));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.4);
  sun.position.set(-70, 110, 120);
  scene.add(sun);

  // ---------- Остров, площадь, лагуна ----------
  const stoneMat = V.material('stone');
  const water = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(900, 900), 90, 90), V.material('water'));
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, -0.4, cz);
  scene.add(water);

  const PZ = { w: 112, d: 86 };
  const quay = new THREE.Mesh(new THREE.BoxGeometry(PZ.w + 1.2, 0.8, PZ.d + 1.2), stoneMat);
  quay.position.set(cx, -0.4, cz);
  scene.add(quay);
  const piazza = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(PZ.w, PZ.d), PZ.w / 4, PZ.d / 4), V.material('paving'));
  piazza.rotation.x = -Math.PI / 2;
  piazza.position.set(cx, 0.01, cz);
  scene.add(piazza);

  // бриколы — швартовые столбы вдоль набережной и несколько гондол
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 0.9 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2c4f86, roughness: 0.8 });
  for (let i = 0; i < 12; i++) {
    const x = cx - PZ.w / 2 + 6 + i * 9.3;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.5, 10), i % 2 ? poleMat : stripeMat);
    pole.position.set(x, 1.4, cz + PZ.d / 2 + 2.2);
    scene.add(pole);
  }
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.25, metalness: 0.3 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x7a1f27, roughness: 0.7 });
  for (const [gx, gz, ry] of [[-6, 58.5, 0.05], [15, 60, -0.04], [41, 58.8, 0.03], [66, 60.4, -0.06]]) {
    const gondola = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), hullMat);
    hull.scale.set(5.6, 0.34, 0.62);
    hull.position.y = 0.05;
    gondola.add(hull);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 0.8), seatMat);
    seat.position.set(0.3, 0.3, 0);
    gondola.add(seat);
    const prow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.12), V.material('brass'));
    prow.position.set(5.3, 0.55, 0);
    gondola.add(prow);
    gondola.position.set(gx, -0.3, gz);
    gondola.rotation.y = ry;
    scene.add(gondola);
  }

  // ---------- Стены дома ----------
  const rosa = V.material('wall:rosa');
  const rustic = V.material('rustic');
  const walls = []; // плоскости для выбора этажа мышью
  const wallPlane = (width, y0, height, mat, x, z, ry) => {
    const g = V.scaleUV(new THREE.PlaneGeometry(width, height), width, height);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y0 + height / 2, z);
    m.rotation.y = ry;
    scene.add(m);
    return m;
  };
  const sides = [
    { name: 'N', w: W, x: cx, z: 0, ry: Math.PI },
    { name: 'S', w: W, x: cx, z: D, ry: 0 },
    { name: 'W', w: D, x: 0, z: cz, ry: -Math.PI / 2 },
    { name: 'E', w: D, x: W, z: cz, ry: Math.PI / 2 },
  ];
  for (const s of sides) {
    walls.push(wallPlane(s.w, 0, FH, rustic, s.x, s.z, s.ry));
    walls.push(wallPlane(s.w, FH, TOP - FH, rosa, s.x, s.z, s.ry));
  }
  // крыша-терраса и парапет
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x66706f, roughness: 0.8 }));
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(cx, TOP, cz);
  scene.add(roof);
  walls.push(roof);

  // угловые камни и карнизы по линиям этажей
  const addBox = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || stoneMat);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  for (const [qx, qz] of [[0, 0], [W, 0], [0, D], [W, D]]) addBox(0.9, TOP + 0.2, 0.9, qx, TOP / 2, qz);
  for (let i = 1; i <= N; i++) {
    const y = i * FH - 0.05;
    const big = i === N;
    const t = big ? 0.55 : 0.26;
    const h = big ? 0.5 : 0.24;
    addBox(W + 2 * t, h, t, cx, y, -t / 2 + 0.01);
    addBox(W + 2 * t, h, t, cx, y, D + t / 2 - 0.01);
    addBox(t, h, D, -t / 2 + 0.01, y, cz);
    addBox(t, h, D, W + t / 2 - 0.01, y, cz);
  }
  // парапет
  const parapetH = 0.8;
  addBox(W + 0.4, parapetH, 0.34, cx, TOP + parapetH / 2, 0.17);
  addBox(W + 0.4, parapetH, 0.34, cx, TOP + parapetH / 2, D - 0.17);
  addBox(0.34, parapetH, D, 0.17, TOP + parapetH / 2, cz);
  addBox(0.34, parapetH, D, W - 0.17, TOP + parapetH / 2, cz);

  // зубцы «ласточкин хвост»
  const merlo = new THREE.InstancedMesh(merloGeometry(), stoneMat, 400);
  let mi = 0;
  const dummy = new THREE.Object3D();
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
  scene.add(merlo);

  // дымоходы-«фумайоли» на крыше
  const chim = new THREE.InstancedMesh(
    mergeGeometries([
      (() => { const g = new THREE.BoxGeometry(0.6, 1.4, 0.6); g.translate(0, 0.7, 0); return g; })(),
      (() => { const g = new THREE.CylinderGeometry(0.62, 0.3, 0.7, 12); g.translate(0, 1.75, 0); return g; })(),
    ]),
    new THREE.MeshStandardMaterial({ color: 0xc7704f, roughness: 0.8 }),
    14
  );
  const chimRnd = window.RNG.create('chimneys');
  for (let i = 0; i < 14; i++) {
    dummy.position.set(4 + chimRnd.next() * (W - 8), TOP, 3 + chimRnd.next() * (D - 6));
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    chim.setMatrixAt(i, dummy.matrix);
  }
  scene.add(chim);

  // кампанила над лифтовым ядром
  const coreX = (P.coreX + P.coreWidth / 2) / 100;
  const coreZ = (P.flatDepth + P.corridor + P.flatDepth / 2) / 100;
  const brick = V.material('wall:rosso');
  const towerBody = V.scaleUV(new THREE.BoxGeometry(5.6, 14, 5.6), 5.6, 14);
  const tower = new THREE.Mesh(towerBody, brick);
  tower.position.set(coreX, TOP + 7, coreZ);
  scene.add(tower);
  addBox(6.2, 0.4, 6.2, coreX, TOP + 14.2, coreZ);
  const belfry = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(5, 3.6, 5), 5, 3.6), V.material('wall:crema'));
  belfry.position.set(coreX, TOP + 16.2, coreZ);
  scene.add(belfry);
  const { frame: bFrame, glass: bGlass } = archFrameAndGlass('arch');
  const bGlassMat = new THREE.MeshBasicMaterial({ color: 0x1c1712 });
  for (const [ry, ox, oz] of [[0, 0, 2.5], [Math.PI, 0, -2.5], [-Math.PI / 2, -2.5, 0], [Math.PI / 2, 2.5, 0]]) {
    const g = new THREE.Group();
    const f = new THREE.Mesh(bFrame, stoneMat);
    const gl = new THREE.Mesh(bGlass, bGlassMat);
    g.add(f, gl);
    g.scale.set(1.6, 2.6, 1);
    g.rotation.y = ry;
    g.position.set(coreX + ox, TOP + 14.9, coreZ + oz);
    scene.add(g);
  }
  addBox(5.4, 0.35, 5.4, coreX, TOP + 18.15, coreZ);
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(4.1, 6.5, 4), new THREE.MeshStandardMaterial({ color: 0x5f9c8c, roughness: 0.6 }));
  pyramid.rotation.y = Math.PI / 4;
  pyramid.position.set(coreX, TOP + 21.6, coreZ);
  scene.add(pyramid);
  const vane = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), V.material('brass'));
  vane.position.set(coreX, TOP + 25.1, coreZ);
  scene.add(vane);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.5), V.material('brass'));
  wing.position.set(coreX, TOP + 25.8, coreZ);
  scene.add(wing);

  // альтана — деревянная терраса на крыше
  const wood = V.material('wood');
  const altana = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.18, 4.5), wood);
  deck.position.y = 3;
  altana.add(deck);
  for (const [px, pz] of [[-3.5, -2], [3.5, -2], [-3.5, 2], [3.5, 2]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 0.2), wood);
    post.position.set(px, 1.5, pz);
    altana.add(post);
    const post2 = post.clone();
    post2.scale.y = 0.55;
    post2.position.set(px, 3.8, pz);
    altana.add(post2);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.08, 0.08), wood);
  for (const z of [-2.1, 2.1]) { const r = rail.clone(); r.position.set(0, 4.0, z); altana.add(r); }
  const awning = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.14, 4.9), new THREE.MeshStandardMaterial({ color: 0xb3563f, roughness: 0.7 }));
  awning.position.y = 5.1;
  altana.add(awning);
  altana.position.set(8, TOP + 0.3, 4.5);
  scene.add(altana);

  // ---------- Окна, лоджии, аркада ----------
  const wins = building.flats.flatMap((f) => f.facade.filter((w) => w.kind === 'window' || w.kind === 'polifora').map((w) => ({ w, f })));
  const singles = wins.filter((e) => e.w.kind === 'window');
  const polis = wins.filter((e) => e.w.kind === 'polifora');
  const balconies = polis.filter((e) => e.w.wall === 'N' || e.w.wall === 'S');

  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const litRnd = window.RNG.create('lights');
  const instances = []; // { mesh, index, flat, lit }

  // положение на стене: центр окна c вдоль стены, y — высота низа
  const onWall = (wall, c, y, out) => {
    const m = c / 100;
    if (wall === 'N') { out.position.set(m, y, -0.01); out.rotation.y = Math.PI; }
    else if (wall === 'S') { out.position.set(m, y, D + 0.01); out.rotation.y = 0; }
    else if (wall === 'W') { out.position.set(-0.01, y, m); out.rotation.y = -Math.PI / 2; }
    else { out.position.set(W + 0.01, y, m); out.rotation.y = Math.PI / 2; }
  };

  function addWindows(list, kind, height) {
    const { frame, glass } = archFrameAndGlass(kind);
    const frames = new THREE.InstancedMesh(frame, stoneMat, list.length);
    const glasses = new THREE.InstancedMesh(glass, glassMat, list.length);
    list.forEach((e, i) => {
      onWall(e.w.wall, e.w.c, (e.f.floor - 1) * FH + 0.9, dummy);
      dummy.scale.set(e.w.w / 100, height, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      glasses.setMatrixAt(i, dummy.matrix);
      const lit = litRnd.chance(0.3);
      glasses.setColorAt(i, lit ? WARM : DARK);
      instances.push({ mesh: glasses, index: i, flat: e.f, lit });
    });
    scene.add(frames, glasses);
  }
  addWindows(singles, 'arch', 1.4);
  addWindows(polis, 'poly', 1.6);

  // лоджии у полифор северного и южного фасадов
  const bal = new THREE.InstancedMesh(balconyGeometry(), stoneMat, balconies.length);
  balconies.forEach((e, i) => {
    onWall(e.w.wall, e.w.c, (e.f.floor - 1) * FH, dummy);
    dummy.scale.set(Math.max(1, (e.w.w / 100 + 0.8) / 3.2), 1, 1);
    dummy.updateMatrix();
    bal.setMatrixAt(i, dummy.matrix);
  });
  scene.add(bal);

  // аркада первого этажа: арки через 5 м, парадный портал с лестницей на южной стороне
  const arcade = [];
  for (let i = 0; i < 10; i++) {
    const x = (2.5 + i * 5) * 100;
    arcade.push({ wall: 'N', c: x, w: 300, h: 3.0 });
    if (i !== 4 && i !== 5) arcade.push({ wall: 'S', c: x, w: 300, h: 3.0 });
  }
  arcade.push({ wall: 'S', c: 25 * 100, w: 520, h: 3.1 });
  for (const z of [4, 10, 16]) arcade.push({ wall: 'W', c: z * 100, w: 300, h: 3.0 });
  for (const z of [4, 10]) arcade.push({ wall: 'E', c: z * 100, w: 300, h: 3.0 });
  {
    const { frame, glass } = archFrameAndGlass('arch');
    const frames = new THREE.InstancedMesh(frame, stoneMat, arcade.length);
    const glasses = new THREE.InstancedMesh(glass, glassMat, arcade.length);
    arcade.forEach((a, i) => {
      onWall(a.wall, a.c, 0, dummy);
      dummy.scale.set(a.w / 100, a.h, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      glasses.setMatrixAt(i, dummy.matrix);
      glasses.setColorAt(i, new THREE.Color(0xe9c37a)); // тёплый свет лобби
    });
    scene.add(frames, glasses);
  }
  for (let i = 0; i < 3; i++) addBox(8 - i * 0.8, 0.17, 1.2, 25, 0.09 + i * 0.17, D + 0.6 + (2 - i) * 0.5);

  // въезд в паркинг в восточном торце: тёмный проём и знак
  const gate = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.7), new THREE.MeshBasicMaterial({ color: 0x0b0b0c }));
  gate.position.set(W + 0.03, 1.35, 16.2);
  gate.rotation.y = Math.PI / 2;
  scene.add(gate);
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.1, 5.9), stoneMat);
  gateFrame.position.set(W + 0.01, 1.55, 16.2);
  scene.add(gateFrame);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshBasicMaterial({ map: parkingSign() }));
  sign.position.set(W + 0.35, 3.8 - 0.1, 16.2);
  sign.rotation.y = Math.PI / 2;
  scene.add(sign);

  // ---------- Выбор этажа ----------
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(W + 1.4, FH, D + 1.4),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.3, depthWrite: false })
  );
  band.visible = false;
  scene.add(band);

  function highlightFloor(n) {
    band.visible = !!n;
    if (n) band.position.set(cx, (n - 0.5) * FH, cz);
    requestRender();
  }

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function floorAt(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(walls, false)[0];
    if (!hit) return null;
    if (hit.object === roof) return N;
    return Math.max(1, Math.min(N, Math.floor(hit.point.y / FH) + 1));
  }

  let hovered = null;
  let down = null;
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.buttons) return;
    const n = floorAt(ev);
    if (n !== hovered) {
      hovered = n;
      highlightFloor(n);
      if (hooks.onHover) hooks.onHover(n, ev);
    }
    canvas.style.cursor = n ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerleave', () => {
    if (hovered) { hovered = null; highlightFloor(null); if (hooks.onHover) hooks.onHover(null); }
  });
  canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    down = null;
    if (moved > 5) return;
    const n = floorAt(ev);
    if (n && hooks.onPick) hooks.onPick(n);
  });

  // ---------- Подсветка по числу комнат ----------
  function setFilter(rooms) {
    const touched = new Set();
    for (const ins of instances) {
      const match = rooms && ins.flat.rooms === rooms;
      ins.mesh.setColorAt(ins.index, rooms ? (match ? GOLD : DIM) : (ins.lit ? WARM : DARK));
      touched.add(ins.mesh);
    }
    touched.forEach((m) => { m.instanceColor.needsUpdate = true; });
    requestRender();
  }

  // Начальный ракурс: с юго-запада, чтобы видны южная аркада и торец; дом целиком в любом окне
  let userMoved = false;
  controls.addEventListener('start', () => { userMoved = true; });
  function fitCamera() {
    const radius = 0.5 * Math.hypot(W, D, TOP + 26);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.9;
    const dir = new THREE.Vector3(-0.38, 0.18, 1).normalize();
    controls.target.set(cx, TOP * 0.5, cz);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update();
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userMoved) fitCamera();
    requestRender();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  return { setFilter, highlightFloor, render: requestRender, renderer, scene, camera, controls, TOP };
}
