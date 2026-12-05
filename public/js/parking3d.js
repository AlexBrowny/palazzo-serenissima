// 3D подземной парковки: бетон с разметкой и номерами мест, колонны, светильники, машины,
// лифтовой холл в венецианском стиле (терраццо, мрамор, стрельчатая арка).
// Координаты как на плане: 1 см = 0.01 единицы сцены, x → X, y → Z.
import { THREE, M } from './three/common.js';
import * as V from './three/venetian.js';

const CAR_PARTS = {
  sedan: { body: [1.85, 0.55, 4.5], cabin: [1.55, 0.5, 2.3], cabinZ: -0.1 },
  suv: { body: [1.95, 0.75, 4.6], cabin: [1.75, 0.65, 2.9], cabinZ: -0.25 },
  coupe: { body: [1.85, 0.5, 4.3], cabin: [1.5, 0.42, 1.8], cabinZ: -0.2 },
};

function concreteTexture(w, h, seed, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const rnd = window.RNG.create(seed);
  g.fillStyle = '#85827c';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 380; i++) {
    const v = 110 + rnd.int(0, 50);
    g.fillStyle = `rgba(${v}, ${v - 2}, ${v - 8}, 0.25)`;
    g.fillRect(rnd.next() * w, rnd.next() * h, 2 + rnd.int(0, 6), 2 + rnd.int(0, 4));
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
    g.fillStyle = 'rgba(40, 40, 44, 0.18)';
    g.fillRect(0, Y(P.rowDepth), 4096, P.aisle * sy);
    // разметка мест
    g.strokeStyle = '#f2efe6';
    g.lineWidth = 3;
    g.font = 'bold 21px Georgia, serif';
    g.textAlign = 'center';
    g.fillStyle = '#f2efe6';
    for (const s of P.spots) {
      g.strokeRect(X(s.x), Y(s.y), s.w * sx, s.l * sy);
      const ty = s.row === 'A' ? Y(s.y + s.l) - 12 : Y(s.y) + 28;
      g.fillText(s.id, X(s.x + s.w / 2), ty);
    }
    // стрелки вдоль проезда
    g.fillStyle = '#d7d2c3';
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
      g.fillStyle = '#f2efe6';
      g.fillRect(X(P.lobby.x + 60 + i * 55), Y(P.lobby.y - 140), 30 * sx, 120 * sy);
    }
  });
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e5b92b';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1d1d1d';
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
  g.fillStyle = '#16345d';
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#f4efe3';
  g.lineWidth = 5;
  g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#f4efe3';
  g.textAlign = 'center';
  g.font = 'bold 56px Georgia, serif';
  g.fillText(text, 256, 70);
  g.font = '28px Georgia, serif';
  g.fillText(sub, 256, 106);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function carMesh(car) {
  const parts = CAR_PARTS[car.kind];
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: car.color, roughness: 0.3, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x14202c, roughness: 0.1, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(...parts.body), paint);
  body.position.y = 0.22 + parts.body[1] / 2;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(...parts.cabin), glass);
  cabin.position.set(0, 0.22 + parts.body[1] + parts.cabin[1] / 2 - 0.02, parts.cabinZ);
  g.add(body, cabin);
  const tire = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 14), tire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set((sx * parts.body[0]) / 2, 0.32, sz * (parts.body[2] / 2 - 0.85));
      g.add(wheel);
    }
  }
  // фары: свет на «носу»
  const head = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  for (const sx of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.04), head);
    lamp.position.set(sx * 0.6, 0.22 + parts.body[1] * 0.6, parts.body[2] / 2 + 0.01);
    g.add(lamp);
  }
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

  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.95 });
  // периметр: четыре стены внутрь
  const wallSpec = [
    { w: W, x: W / 2, z: 0, ry: 0 },
    { w: W, x: W / 2, z: L, ry: Math.PI },
    { w: L, x: 0, z: L / 2, ry: Math.PI / 2 },
    { w: L, x: W, z: L / 2, ry: -Math.PI / 2 },
  ];
  for (const s of wallSpec) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(s.w, H), concrete);
    wall.position.set(s.x, H / 2, s.z);
    wall.rotation.y = s.ry;
    group.add(wall);
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(s.w, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x8a2f2a, roughness: 0.9 })
    );
    stripe.position.set(s.x, 1.0, s.z);
    stripe.rotation.y = s.ry;
    stripe.translateZ(0.01);
    group.add(stripe);
  }

  if (interior) {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: 0x6f6d68, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(W / 2, H, L / 2);
    group.add(ceil);
  }

  // колонны: нижний метр в жёлто-чёрную полоску
  const stripes = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.8 });
  const colMat = new THREE.MeshStandardMaterial({ color: 0xa6a299, roughness: 0.9 });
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
  const lobbyFloor = new THREE.Mesh(V.scaleUV(new THREE.PlaneGeometry(lw, ll), lw, ll), V.material('terrazzo'));
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set(lx + lw / 2, 0.012, ly + ll / 2);
  group.add(lobbyFloor);
  const marble = V.material('marble');
  const wallT = lb.wall * M;
  const sideWall = (x0, z0, w, d) => {
    const m = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(w, H, d), Math.max(w, d), H), marble);
    m.position.set(x0 + w / 2, H / 2, z0 + d / 2);
    group.add(m);
  };
  sideWall(lx, ly, wallT, ll);
  sideWall(lx + lw - wallT, ly, wallT, ll);
  sideWall(lx, ly + ll - wallT, lw, wallT);
  // передняя стена со стрельчатой аркой
  {
    const ops = [V.openingGeometry({ kind: 'arch', w: lb.gap }, lb.w / 2)];
    const geo = V.slabGeometry(lw, H, ops, wallT);
    const m = new THREE.Mesh(geo, marble);
    m.position.set(lx, 0, ly);
    group.add(m);
    const fr = new THREE.Mesh(V.frameGeometry(ops[0].frame, wallT + 0.06), V.material('stone'));
    fr.position.set(lx, 0, ly - 0.03);
    group.add(fr);
  }
  // две двери лифтов на задней стене
  const brass = V.material('brass');
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd1, roughness: 0.25, metalness: 0.85 });
  for (const dx of [-0.9, 0.9]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.05), steel);
    door.position.set(lx + lw / 2 + dx, 1.05, ly + ll - wallT - 0.03);
    group.add(door);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.2, 0.04), brass);
    frame.position.set(lx + lw / 2 + dx, 1.1, ly + ll - wallT - 0.01);
    group.add(frame);
  }
  const lsign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), new THREE.MeshBasicMaterial({ map: signTexture('ASCENSORI', '▲ ▼') }));
  lsign.position.set(lx + lw / 2, 2.35, ly + ll - wallT - 0.045);
  lsign.rotation.y = Math.PI;
  group.add(lsign);
  const lobbyCeil = new THREE.Mesh(new THREE.PlaneGeometry(lw, ll), V.material('plaster'));
  lobbyCeil.rotation.x = Math.PI / 2;
  lobbyCeil.position.set(lx + lw / 2, H - 0.01, ly + ll / 2);
  if (interior) group.add(lobbyCeil);
  if (interior) {
    const ch = V.chandelier(H);
    ch.position.x = lx + lw / 2;
    ch.position.z = ly + ll / 2;
    ch.scale.setScalar(0.7);
    group.add(ch);
    const lobbyLight = new THREE.PointLight(0xfff0d8, 9, 0, 2);
    lobbyLight.position.set(lx + lw / 2, H - 0.7, ly + ll / 2);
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
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), new THREE.MeshStandardMaterial({ color: 0xd9d4c6 }));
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
  const exit = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: signTexture('USCITA', 'выезд · chiqish') }));
  exit.position.set(W - 0.05, H - 0.5, (P.ramp.y + P.ramp.l / 2) * M);
  exit.rotation.y = -Math.PI / 2;
  group.add(exit);

  // светильники: линейные плафоны над проездом и рядами
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.06, 0.18), lampMat, 400);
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

  group.add(new THREE.HemisphereLight(0xeef2f5, 0x6d6a64, interior ? 1.5 : 1.8));
  if (interior) {
    // несколько настоящих источников вдоль проезда
    for (let x = 4; x < W; x += 12) {
      const light = new THREE.PointLight(0xfff4de, 14, 0, 2);
      light.position.set(x, H - 0.5, (P.rowDepth + P.aisle / 2) * M);
      group.add(light);
    }
  }

  // машины
  for (const car of P.cars) {
    const mesh = carMesh(car);
    group.add(mesh);
  }
  return group;
}
