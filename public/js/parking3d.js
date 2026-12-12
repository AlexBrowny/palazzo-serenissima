// 3D подземной парковки: графитовый наливной пол с белой разметкой и голубыми стрелками, бетонные
// стены с голубой светодиодной линией, колонны со светоотражающими полосами, зарядки для электромобилей,
// линейные светильники, машины, лифтовой холл из графита и стекла.
// Координаты как на плане: 1 см = 0.01 единицы сцены, x → X, y → Z.
import { THREE, M } from './three/common.js';
import * as V from './three/hitech.js';
import { Asm } from './three/furniture.js';

function concreteTexture(w, h, seed, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const rnd = window.RNG.create(seed);
  g.fillStyle = '#2b3037'; // графитовый наливной пол
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 380; i++) {
    const v = 40 + rnd.int(0, 22);
    g.fillStyle = `rgba(${v}, ${v + 4}, ${v + 9}, 0.3)`;
    g.fillRect(rnd.next() * w, rnd.next() * h, 1 + rnd.int(0, 3), 1 + rnd.int(0, 3));
  }
  if (draw) draw(g, w, h, rnd);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Пол: бетон, разметка мест, номера, стрелки проезда, зебра у холла, полосы у пандуса
function floorTexture(P) {
  const W = P.width;
  const L = P.length;
  const sx = 4096 / W;
  const sy = 1152 / L;
  return concreteTexture(4096, 1152, 'parking-floor', (g) => {
    const X = (x) => x * sx;
    const Y = (y) => y * sy;
    // проезд чуть темнее
    g.fillStyle = 'rgba(0, 0, 0, 0.18)';
    g.fillRect(0, Y(P.rowDepth), 4096, P.aisle * sy);
    // разметка мест
    g.strokeStyle = '#eef2f5';
    g.lineWidth = 3;
    g.font = '800 21px Manrope, "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#eef2f5';
    for (const s of P.spots) {
      g.strokeRect(X(s.x), Y(s.y), s.w * sx, s.l * sy);
      const ty = s.row === 'A' ? Y(s.y + s.l) - 12 : Y(s.y) + 28;
      g.fillText(s.id, X(s.x + s.w / 2), ty);
    }
    // голубые стрелки вдоль проезда
    g.fillStyle = '#dcbe84';
    for (let x = 500; x < W - 800; x += 1100) {
      const y = P.rowDepth + P.aisle / 2;
      g.beginPath();
      g.moveTo(X(x), Y(y - 25)); g.lineTo(X(x + 150), Y(y - 25)); g.lineTo(X(x + 150), Y(y - 70));
      g.lineTo(X(x + 260), Y(y)); g.lineTo(X(x + 150), Y(y + 70)); g.lineTo(X(x + 150), Y(y + 25));
      g.lineTo(X(x), Y(y + 25)); g.closePath(); g.fill();
    }
    // жёлто-чёрные полосы у шлагбаума
    for (let i = 0; i < 20; i++) {
      g.fillStyle = i % 2 ? '#1d1d1d' : '#e5b92b';
      g.fillRect(X(P.barrier.x - 90), Y(P.ramp.y + (i * P.aisle) / 20), 70 * sx, (P.aisle / 20) * sy + 1);
    }
    // зебра у входа в лифтовой холл
    for (let i = 0; i < 9; i++) {
      g.fillStyle = '#eef2f5';
      g.fillRect(X(P.lobby.x + 60 + i * 55), Y(P.lobby.y - 140), 30 * sx, 120 * sy);
    }
  });
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e9edf0'; // светоотражающая полоса: белое с графитом
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1b2026';
  for (let i = -2; i < 4; i++) {
    g.beginPath();
    g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 48, 64); g.lineTo(i * 32 + 32, 64);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function signTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#10151b';
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#dcbe84';
  g.fillRect(0, 118, 512, 10);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = '800 50px Manrope, "Segoe UI", sans-serif';
  g.fillText(text, 256, 64);
  g.fillStyle = '#9fb3c4';
  g.font = '600 26px Manrope, "Segoe UI", sans-serif';
  g.fillText(sub, 256, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Машины ----------
// Силуэт сбоку: доли длины (−0.5 корма … +0.5 капот) и высоты (0 … 1); боковой профиль выдавливается по ширине
const PROFILES = {
  super: { lower: [[-.5, .12], [-.5, .40], [-.30, .52], [.05, .50], [.30, .42], [.5, .30], [.5, .12]], cabin: [[-.22, .50], [-.08, .95], [.06, 1], [.24, .46]], wheel: 0.33 },
  sport: { lower: [[-.5, .15], [-.5, .52], [-.34, .62], [-.05, .55], [.32, .50], [.5, .34], [.5, .15]], cabin: [[-.36, .60], [-.2, 1], [.02, .98], [.2, .54]], wheel: 0.34 },
  gt: { lower: [[-.5, .17], [-.5, .58], [-.28, .66], [.12, .62], [.34, .56], [.5, .40], [.5, .17]], cabin: [[-.32, .64], [-.14, 1], [.1, .98], [.26, .6]], wheel: 0.35 },
  sedan: { lower: [[-.5, .19], [-.5, .58], [-.2, .62], [.2, .60], [.5, .46], [.5, .19]], cabin: [[-.27, .60], [-.18, 1], [.1, 1], [.22, .60]], wheel: 0.36 },
  suv: { lower: [[-.5, .17], [-.5, .70], [-.2, .72], [.3, .68], [.5, .5], [.5, .17]], cabin: [[-.44, .70], [-.4, 1], [.12, 1], [.27, .68]], wheel: 0.40 },
  boxy: { lower: [[-.5, .17], [-.5, .78], [.34, .78], [.5, .7], [.5, .17]], cabin: [[-.5, .78], [-.5, 1], [.2, 1], [.28, .78]], wheel: 0.40 },
};

const carMats = new Map();
function carMaterial(key) {
  if (carMats.has(key)) return carMats.get(key);
  let m;
  if (key.startsWith('car:')) m = new THREE.MeshPhysicalMaterial({ color: key.slice(4), metalness: 0.18, roughness: 0.36, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  else if (key === 'cglass') m = new THREE.MeshStandardMaterial({ color: 0x0c131a, roughness: 0.05, metalness: 0.7, side: THREE.DoubleSide });
  else if (key === 'tire') m = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 });
  else if (key === 'rim') m = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, roughness: 0.2, metalness: 1 });
  else if (key === 'head') m = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  else if (key === 'tail') m = new THREE.MeshBasicMaterial({ color: 0xd0121b });
  else if (key === 'trim') m = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.5, metalness: 0.4 });
  else if (key === 'plate') m = new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.6 });
  else throw new Error('нет материала машины ' + key);
  m.userData.shared = true;
  carMats.set(key, m);
  return m;
}

// Контур: низ по прямой, верх — гладкая кривая через заданные точки (как у настоящего кузова)
function profileShape(points, L, H) {
  const pt = points.map(([u, v]) => new THREE.Vector2(u * L, v * H));
  const first = pt[0];
  const last = pt[pt.length - 1];
  const top = pt.slice(1, -1);
  const curve = new THREE.SplineCurve([pt[1], ...top.slice(1)]);
  const shape = new THREE.Shape();
  shape.moveTo(first.x, first.y);
  shape.lineTo(pt[1].x, pt[1].y);
  curve.getPoints(40).forEach((p) => shape.lineTo(p.x, p.y));
  shape.lineTo(last.x, last.y);
  shape.closePath();
  return shape;
}

function profileGeometry(points, L, H, W, bevel) {
  const shape = profileShape(points, L, H);
  const g = new THREE.ExtrudeGeometry(shape, { depth: W - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 4 });
  g.translate(0, 0, -(W - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // длина → +z, ширина → x
  return g;
}

// Кузов: нижняя оболочка, остекление и крыша, четыре колеса, фары, решётка, номера
function carMesh(car) {
  const prof = PROFILES[car.kind] || PROFILES.sedan;
  const L = (car.l - 10) / 100;
  const W = (car.w - 10) / 100;
  const H = car.height;
  const paint = 'car:' + car.color;
  const a = new Asm();
  a.put(paint, profileGeometry(prof.lower, L, H, W, 0.1));
  // верх кузова окрашен, стёкла — тёмные вставки по бокам, спереди и сзади
  const CW = W * 0.9;
  a.put(paint, profileGeometry(prof.cabin, L, H, CW, 0.05));
  const cabin = prof.cabin;
  const cu = cabin.reduce((m, p) => m + p[0], 0) / cabin.length;
  const cv = cabin.reduce((m, p) => m + p[1], 0) / cabin.length;
  const inset = cabin.map(([u, v], i) => (i === 0 || i === cabin.length - 1 ? [cu + (u - cu) * 0.9, cv + (v - cv) * 0.55 + 0.06] : [cu + (u - cu) * 0.8, cv + (v - cv) * 0.8]));
  for (const sx of [-1, 1]) {
    const side = profileGeometry(inset, L, H, 0.03, 0.005);
    side.translate(sx * (CW / 2 + 0.018), 0, 0);
    a.put('cglass', side);
  }
  const quad = (p0, p1, width) => { // стекло между двумя точками силуэта: лобовое и заднее
    const g = new THREE.BufferGeometry();
    const [z0, y0] = [p0[0] * L, p0[1] * H];
    const [z1, y1] = [p1[0] * L, p1[1] * H];
    const w2 = width / 2;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w2, y0, z0, w2, y0, z0, w2, y1, z1, -w2, y0, z0, w2, y1, z1, -w2, y1, z1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.computeVertexNormals();
    return g;
  };
  const n = cabin.length;
  const front = quad(cabin[n - 2], cabin[n - 1], CW * 0.8);
  const rear = quad(cabin[1], cabin[0], CW * 0.8);
  for (const g of [front, rear]) { g.translate(0, 0, 0.012); a.put('cglass', g); }
  const r = prof.wheel;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (W / 2 - 0.1);
      const z = sz * L * 0.31;
      a.cyl('tire', r, r, 0.27, x, r, z, 0, Math.PI / 2, 22);
      a.cyl('rim', r * 0.68, r * 0.68, 0.285, x, r, z, 0, Math.PI / 2, 18);
      a.cyl('trim', r * 0.2, r * 0.2, 0.3, x, r, z, 0, Math.PI / 2, 10);
    }
  }
  const frontY = prof.lower[prof.lower.length - 3][1] * H;
  a.box('trim', W * 0.62, H * 0.1, 0.03, 0, frontY * 0.62, L / 2 + 0.005); // решётка / воздухозаборник
  for (const sx of [-1, 1]) {
    a.box('head', W * 0.17, H * 0.045, 0.03, sx * W * 0.34, frontY * 0.9, L / 2 - 0.02);
    a.box('tail', W * 0.3, H * 0.04, 0.03, sx * W * 0.28, prof.lower[1][1] * H * 0.82, -L / 2 + 0.005);
  }
  a.box('plate', 0.52, 0.12, 0.012, 0, frontY * 0.42, L / 2 + 0.02);
  a.box('plate', 0.52, 0.12, 0.012, 0, prof.lower[1][1] * H * 0.5, -L / 2 - 0.012);
  const g = a.build(true, carMaterial);
  // капот к проезду: ряд A стоит носом на юг (+z), ряд B — на север
  g.rotation.y = car.facing === 'S' ? 0 : Math.PI;
  g.position.set((car.x + car.w / 2) * M, 0, (car.y + car.l / 2) * M);
  return g;
}

export function buildParking(P, opts = {}) {
  const interior = !!opts.interior;
  const group = new THREE.Group();
  const W = P.width * M;
  const L = P.length * M;
  const H = P.ceiling * M;

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W, L),
    new THREE.MeshStandardMaterial({ map: floorTexture(P), roughness: 0.55, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, L / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const concrete = V.material('concrete');
  // периметр: четыре стены внутрь. В туре (noBackWall) южная стена разрезана у лифтового холла,
  // иначе она закрывает двери лифтов в ядре дома
  const lbx0 = P.lobby.x * M;
  const lbx1 = (P.lobby.x + P.lobby.w) * M;
  const south = opts.noBackWall
    ? [{ w: lbx0, x: lbx0 / 2, z: L, ry: Math.PI }, { w: W - lbx1, x: (lbx1 + W) / 2, z: L, ry: Math.PI }]
    : [{ w: W, x: W / 2, z: L, ry: Math.PI }];
  const wallSpec = [
    { w: W, x: W / 2, z: 0, ry: 0 },
    ...south,
    { w: L, x: 0, z: L / 2, ry: Math.PI / 2 },
    { w: L, x: W, z: L / 2, ry: -Math.PI / 2 },
  ];
  for (const s of wallSpec) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(s.w, H), concrete);
    wall.position.set(s.x, H / 2, s.z);
    wall.rotation.y = s.ry;
    group.add(wall);
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(s.w, 0.035), V.material('led:accent')); // песочная светодиодная линия
    stripe.position.set(s.x, 1.0, s.z);
    stripe.rotation.y = s.ry;
    stripe.translateZ(0.01);
    group.add(stripe);
  }

  if (interior) {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(W / 2, H, L / 2);
    group.add(ceil);
  }

  // колонны: нижний метр в жёлто-чёрную полоску
  const stripes = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.8 });
  const colMat = V.material('concrete');
  for (const c of P.columns) {
    const cx = (c.x + c.w / 2) * M;
    const cz = (c.y + c.l / 2) * M;
    const low = new THREE.Mesh(new THREE.BoxGeometry(c.w * M + 0.01, 1.0, c.l * M + 0.01), stripes);
    low.position.set(cx, 0.5, cz);
    const up = new THREE.Mesh(new THREE.BoxGeometry(c.w * M, H - 1.0, c.l * M), colMat);
    up.position.set(cx, 1.0 + (H - 1.0) / 2, cz);
    group.add(low, up);
  }

  // лифтовой холл
  const lb = P.lobby;
  const lx = lb.x * M;
  const lw = lb.w * M;
  const ly = lb.y * M;
  const ll = lb.l * M;
  const lobbyFloor = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(lw, ll), lw, ll), V.material('graphiteStone'));
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(lx + lw / 2, 0.012, ly + ll / 2);
  group.add(lobbyFloor);
  const marble = V.material('slats');
  const wallT = lb.wall * M;
  const sideWall = (x0, z0, w, d) => {
    const m = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(w, H, d), Math.max(w, d), H), marble);
    m.position.set(x0 + w / 2, H / 2, z0 + d / 2);
    group.add(m);
  };
  sideWall(lx, ly, wallT, ll);
  sideWall(lx + lw - wallT, ly, wallT, ll);
  if (!opts.noBackWall) sideWall(lx, ly + ll - wallT, lw, wallT);
  // передняя стена со стрельчатой аркой
  {
    const ops = [V.openingGeometry({ kind: 'arch', w: lb.gap }, lb.w / 2)];
    const geo = V.slabGeometry(lw, H, ops, wallT);
    const m = new THREE.Mesh(geo, marble);
    m.position.set(lx, 0, ly);
    group.add(m);
    const fr = new THREE.Mesh(V.frameGeometry(ops[0].frame, wallT + 0.06), V.material('blackMetal'));
    fr.position.set(lx, 0, ly - 0.03);
    group.add(fr);
  }
  if (!opts.noBackWall) {
  // две двери лифтов на задней стене
    const brass = V.material('blackMetal');
    const steel = V.material('brushedSteel');
    for (const dx of [-0.9, 0.9]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.05), steel);
      door.position.set(lx + lw / 2 + dx, 1.05, ly + ll - wallT - 0.03);
      group.add(door);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.2, 0.04), brass);
      frame.position.set(lx + lw / 2 + dx, 1.1, ly + ll - wallT - 0.01);
      group.add(frame);
    }
    const lsign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), new THREE.MeshBasicMaterial({ map: signTexture('ЛИФТЫ · LIFT', '▲ ▼') }));
    lsign.position.set(lx + lw / 2, 2.35, ly + ll - wallT - 0.045);
    lsign.rotation.y = Math.PI;
    group.add(lsign);
  }
  const lobbyCeil = new THREE.Mesh(new THREE.PlaneGeometry(lw, ll), V.material('ceilingWhite'));
  lobbyCeil.rotation.x = Math.PI / 2;
  lobbyCeil.position.set(lx + lw / 2, H - 0.01, ly + ll / 2);
  if (interior) group.add(lobbyCeil);
  if (interior) {
    const ch = V.linearPendant(H);
    ch.position.x = lx + lw / 2;
    ch.position.z = ly + ll / 2;
    ch.scale.setScalar(0.7);
    group.add(ch);
    const lobbyLight = new THREE.PointLight(0xf2f6ff, 8, 0, 2);
    lobbyLight.position.set(lx + lw / 2, H - 0.7, ly + ll / 2);
    lobbyLight.userData.sensor = true; // свет по датчику движения (тур)
    group.add(lobbyLight);
  }

  // шлагбаум и пандус наверх
  const barrier = P.barrier;
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.12, barrier.l * M),
    new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.7 })
  );
  arm.position.set((barrier.x + barrier.w / 2) * M, 1.0, (barrier.y + barrier.l / 2) * M);
  group.add(arm);
  for (const z of [barrier.y, barrier.y + barrier.l]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), V.material('whiteComposite'));
    post.position.set((barrier.x + barrier.w / 2) * M, 0.6, z * M + (z === barrier.y ? 0.15 : -0.15));
    group.add(post);
  }
  const rampMesh = new THREE.Mesh(new THREE.PlaneGeometry(P.ramp.w * M, P.ramp.l * M), new THREE.MeshStandardMaterial({ color: 0x77746d, roughness: 0.9 }));
  rampMesh.rotation.x = -Math.PI / 2;
  rampMesh.rotation.y = 0;
  rampMesh.position.set((P.ramp.x + P.ramp.w / 2) * M, 0.02, (P.ramp.y + P.ramp.l / 2) * M);
  group.add(rampMesh);
  const daylight = new THREE.Mesh(new THREE.PlaneGeometry(P.ramp.l * M * 0.9, H * 0.9), new THREE.MeshBasicMaterial({ color: 0xfff7e0 }));
  daylight.position.set(W - 0.03, H * 0.5, (P.ramp.y + P.ramp.l / 2) * M);
  daylight.rotation.y = -Math.PI / 2;
  group.add(daylight);
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: signTexture('ВЫЕЗД', 'chiqish · exit') }));
  exit.position.set(W - 0.05, H - 0.5, (P.ramp.y + P.ramp.l / 2) * M);
  exit.rotation.y = -Math.PI / 2;
  group.add(exit);

  // светильники: линейные плафоны над проездом и рядами
  const lampMat = V.material('led:white');
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.04, 0.08), lampMat, 400);
  const d = new THREE.Object3D();
  let li = 0;
  for (let x = 2; x < W - 2; x += 4.5) {
    for (const z of [P.rowDepth / 2, P.rowDepth + P.aisle * 0.3, P.rowDepth + P.aisle * 0.7, P.rowDepth + P.aisle + P.rowDepth / 2]) {
      d.position.set(x, H - 0.1, z * M);
      d.updateMatrix();
      lamps.setMatrixAt(li++, d.matrix);
    }
  }
  lamps.count = li;
  if (interior) group.add(lamps);

  group.add(new THREE.HemisphereLight(0xeef2f5, 0x3a3f46, interior ? 1.2 : 1.8));
  if (interior) {
    // несколько настоящих источников вдоль проезда; в туре они разгораются по датчику движения
    for (let x = 3; x < W; x += 8) {
      const light = new THREE.PointLight(0xf2f6ff, 22, 0, 2);
      light.position.set(x, H - 0.5, (P.rowDepth + P.aisle / 2) * M);
      light.userData.sensor = true;
      group.add(light);
    }
  }

  // зарядки для электромобилей у каждого четвёртого места (spot.ev): белый корпус с голубой полосой.
  // Ряд A стоит у северной стены — зарядка висит на ней; за рядом B стены нет (служебная полоса),
  // поэтому там зарядка стоит на стойке от пола
  const evSpots = P.spots.filter((s) => s.ev);
  if (evSpots.length) {
    const body = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.46, 0.14), V.material('whiteComposite'), evSpots.length);
    const led = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), V.material('led:accent'), evSpots.length);
    const freeStanding = evSpots.filter((s) => s.row !== 'A');
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.02, 0.1), V.material('blackMetal'), Math.max(1, freeStanding.length));
    posts.count = freeStanding.length;
    let pi = 0;
    evSpots.forEach((s, i) => {
      const onWall = s.row === 'A';
      const back = onWall ? s.y * M + 0.08 : (s.y + s.l) * M - 0.12;
      const x = (s.x + s.w / 2) * M;
      d.position.set(x, 1.25, back);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      body.setMatrixAt(i, d.matrix);
      d.position.set(x, 1.38, back + (onWall ? 0.08 : -0.08));
      d.updateMatrix();
      led.setMatrixAt(i, d.matrix);
      if (!onWall) {
        d.position.set(x, 0.51, back);
        d.updateMatrix();
        posts.setMatrixAt(pi++, d.matrix);
      }
    });
    group.add(body, led, posts);
  }

  // машины
  for (const car of P.cars) {
    const mesh = carMesh(car);
    group.add(mesh);
  }
  return group;
}
