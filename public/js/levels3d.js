// Уровни дома для прогулки: паркинг (0), лобби (1), жилые этажи (2…16), крыша (17).
// Все координаты — на плане этажа (см), сцена — в метрах; группа уровня стоит на высоте (n − 1) · 3,3 м.
// buildLevel(n, ctx) возвращает { group, obstacles, interactables(), update(dt), dispose(), flats }.
import { THREE, M, makeFurniture, placeFurniture, disposeTree } from './three/common.js';
import * as V from './three/hitech.js';
import { fm } from './three/materials.js';
import { buildApartment, disposeApartment } from './apartment3d.js';
import { buildParking as buildParkingScene } from './parking3d.js';
import { buildCore, levelCm, toggleStairDoor, updateStairDoor, setLiftDoor, updateLifts, CORE } from './core3d.js';

const rect = (x, y, w, l) => ({ x, y, w, l });

// Квартира → план этажа: прямоугольник {x, y, w, l}
export function rectToFloor(flat, r) {
  const o = flat.origin;
  const a = flat.rot180 ? { x: o.x - r.x, y: o.y - r.y } : { x: o.x + r.x, y: o.y + r.y };
  const b = flat.rot180 ? { x: o.x - r.x - r.w, y: o.y - r.y - r.l } : { x: o.x + r.x + r.w, y: o.y + r.y + r.l };
  return rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
}
export function pointToFloor(flat, x, y) {
  const o = flat.origin;
  return flat.rot180 ? { x: o.x - x, y: o.y - y } : { x: o.x + x, y: o.y + y };
}

const platePlane = (w, l, mat, x, y, z, rx = -Math.PI / 2, uv = true) => {
  const g = new THREE.PlaneGeometry(w, l);
  if (uv) V.scaleUV(g, w, l);
  const m = new THREE.Mesh(g, mat);
  m.rotation.x = rx;
  m.position.set(x, y, z);
  return m;
};

// Пол во весь план уровня с проёмом над маршами лестницы (они уходят вниз на соседний уровень)
function floorWithStairHole(W, D, material, y) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(W * M, 0); s.lineTo(W * M, -D * M); s.lineTo(0, -D * M); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(2312 * M, -1220 * M); hole.lineTo(2548 * M, -1220 * M); hole.lineTo(2548 * M, -1625 * M); hole.lineTo(2312 * M, -1625 * M); hole.closePath();
  s.holes.push(hole);
  const geo = new THREE.ShapeGeometry(s);
  geo.rotateX(-Math.PI / 2); // UV у ShapeGeometry — те же метры, что и у контура
  const floor = new THREE.Mesh(geo, material);
  floor.position.y = y;
  floor.receiveShadow = true;
  return floor;
}

// Лампа общей зоны: в туре разгорается по датчику движения, когда рядом проходит человек
function sensorLight(x, y, z, intensity, color = 0xf2f6ff) {
  const light = new THREE.PointLight(color, intensity, 0, 2);
  light.position.set(x, y, z);
  light.userData.sensor = true;
  return light;
}

// Плита стены с проёмами; axis 'x' — вдоль оси x плана, 'y' — вдоль y; размеры в см
function wallSlab(group, axis, from, len, side0, depth, H, material, ops, y0 = 0) {
  const geo = V.slabGeometry(len * M, H, ops, depth * M);
  const mesh = new THREE.Mesh(geo, material);
  V.placeOnWall(mesh, axis, from, side0, depth);
  mesh.position.y = y0;
  group.add(mesh);
  return mesh;
}

// Окно в стене с рамой и стеклом: общий кусок для торцов коридора и лобби
function addOpeningFrames(group, axis, from, ops, pos, t) {
  for (const op of ops) {
    if (!op.frame) continue;
    const mesh = new THREE.Mesh(V.frameGeometry(op.frame, (t + 6) * M), V.material('aluminium'));
    V.placeOnWall(mesh, axis, from, pos - t / 2 - 3, t + 6);
    group.add(mesh);
    if (op.glass) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(op.glass.w, op.glass.h), V.material('glass'));
      const along = from * M + op.glass.cx;
      const mid = op.glass.y0 + op.glass.h / 2;
      if (axis === 'x') g.position.set(along, mid, pos * M);
      else { g.rotation.y = -Math.PI / 2; g.position.set(pos * M, mid, along); }
      group.add(g);
    }
  }
}

// Номерная табличка у двери: чёрное стекло, белые цифры, голубая черта; слегка светится
function plate(text) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#07090c';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#ffffff';
  g.font = '800 34px "Libre Franklin", Manrope, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 30);
  g.fillStyle = '#dcbe84';
  g.fillRect(34, 52, 60, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
}

// Расставить готовую мебель по плану этажа
function placeItems(group, obstacles, items, makeId) {
  for (const it of items) {
    const item = { ...it, id: makeId(it) };
    const obj = makeFurniture(item, null);
    placeFurniture(obj, item);
    group.add(obj);
    obstacles.push(window.Geometry.footprint(item));
  }
}

// ---------------------------------------------------------------------------------------------
// Жилой этаж
// ---------------------------------------------------------------------------------------------
function residential(n, ctx, level) {
  const { building, floorData } = ctx;
  const P = building.plate;
  const group = level.group;
  const obstacles = level.obstacles;
  const ceiling = ctx.ceiling;
  const H = ceiling * M;
  const base = levelCm(n);
  const flats = [];

  for (const entry of floorData.flats) {
    const { flat, layout } = entry;
    const items = entry.items || [];
    const apt = buildApartment({ layout, items, ceiling }, { interior: true, furniture: ctx.furnished });
    const holder = new THREE.Group();
    holder.add(apt);
    if (flat.rot180) holder.rotation.y = Math.PI;
    holder.position.set(flat.origin.x * M, 0, flat.origin.y * M);
    group.add(holder);
    const info = { flat, layout, apt, holder, furnRects: [], doors: [], items };
    layout.walls.forEach((w) => obstacles.push(rectToFloor(flat, w)));
    setFurnitureObstacles(info, obstacles, items, ctx.furnished);
    for (const d of apt.userData.doors) {
      const door = {
        entry: d, info,
        floorBlock: rectToFloor(flat, d.blockClosed), // закрытая створка в проёме
        openBlock: rectToFloor(flat, d.blockOpen), // открытая створка у стены
        center: pointToFloor(flat, d.center.x, d.center.y),
      };
      info.doors.push(door);
      obstacles.push(d.open ? door.openBlock : door.floorBlock);
    }
    flats.push(info);

    // табличка с номером у входной двери — на стороне коридора
    const ent = layout.doors.find((dr) => dr.a === null);
    const p = pointToFloor(flat, ent.x, 0);
    const tag = plate(String(flat.number));
    const south = flat.side === 'S';
    // табличка справа от двери, если смотреть из коридора
    const along = (flat.rot180 ? -1 : 1) * 80;
    tag.position.set((p.x + along * (south ? 1 : -1)) * M, 1.55, (south ? p.y - 1 : p.y + 1) * M);
    tag.rotation.y = south ? Math.PI : 0;
    group.add(tag);
  }
  level.flats = flats;

  // ---- коридор ----
  const cy0 = P.flatDepth;
  const cy1 = P.flatDepth + P.corridor;
  const W = P.width;
  // тёмный полированный камень, графитовый потолок
  group.add(platePlane(W * M, (cy1 - cy0) * M, V.material('graphiteStone'), (W / 2) * M, 0.003, ((cy0 + cy1) / 2) * M));
  const ceil = platePlane(W * M, (cy1 - cy0) * M, V.material('graphitePanel'), (W / 2) * M, H, ((cy0 + cy1) / 2) * M, Math.PI / 2, false);
  group.add(ceil);
  // голубые светодиодные линии в полу вдоль стен
  for (const y of [cy0 + 6, cy1 - 6]) {
    const line = V.ledStrip((W - 60) * M, 'accent', 0.006, 0.025);
    line.position.set((W / 2) * M, 0.006, y * M);
    group.add(line);
  }
  // линейные светильники по оси коридора и свет по датчику движения
  const lampGeo = new THREE.BoxGeometry(1.6, 0.03, 0.1);
  const lamps = new THREE.InstancedMesh(lampGeo, V.material('led:white'), 12);
  const d = new THREE.Object3D();
  for (let i = 0; i < 9; i++) {
    d.position.set((3 + i * 5.5) * 1, H - 0.02, ((cy0 + cy1) / 2) * M);
    d.updateMatrix();
    lamps.setMatrixAt(i, d.matrix);
  }
  lamps.count = 9;
  group.add(lamps);
  for (const x of [6, 17, 28, 39, 47]) group.add(sensorLight(x, H - 0.4, ((cy0 + cy1) / 2) * M, 7));

  // торцы коридора с окном и закрытая «глухая» часть фасада у ядра
  const capOps = [V.openingGeometry({ kind: 'window', w: 120 }, 100)];
  for (const [axis, face] of [['y', 'W'], ['y', 'E']]) {
    const inner = face === 'W' ? 2 : P.width - 25;
    const innerDepth = 23;
    wallSlab(group, axis, cy0, cy1 - cy0, inner, innerDepth, H, V.material('slats'), capOps);
    wallSlab(group, axis, cy0, cy1 - cy0, face === 'W' ? 0 : P.width - 2, 2, H, V.material('facadePanel'), capOps);
    addOpeningFrames(group, axis, cy0, capOps, face === 'W' ? 12.5 : P.width - 12.5, 25);
    obstacles.push(rect(face === 'W' ? 0 : P.width - 25, cy0, 25, cy1 - cy0));
  }
  const coreSouth = platePlane((CORE.x1 - CORE.x0) * M, H, V.material('facadePanel'), ((CORE.x0 + CORE.x1) / 2) * M, H / 2, P.depth * M - 0.02, 0, true);
  group.add(coreSouth);
}

// Мебель квартиры → препятствия на плане этажа (подменяются при перестановке)
export function setFurnitureObstacles(info, obstacles, items, furnished) {
  for (const r of info.furnRects) {
    const i = obstacles.indexOf(r);
    if (i >= 0) obstacles.splice(i, 1);
  }
  info.furnRects = [];
  if (!furnished) return;
  for (const it of items) {
    const r = rectToFloor(info.flat, window.Geometry.footprint(it));
    info.furnRects.push(r);
    obstacles.push(r);
  }
}

// ---------------------------------------------------------------------------------------------
// Лобби
// ---------------------------------------------------------------------------------------------
function lobby(n, ctx, level) {
  const { building } = ctx;
  const P = building.plate;
  const group = level.group;
  const obstacles = level.obstacles;
  const H = ctx.ceiling * M;
  const W = P.width;
  const D = P.depth;

  group.add(floorWithStairHole(W, D, V.material('graphiteStone'), 0.03));
  group.add(platePlane(W * M, D * M, V.material('whiteComposite'), (W / 2) * M, H, (D / 2) * M, Math.PI / 2, false)); // светлый потолок даёт отражённый свет
  // светящиеся линии в потолке вдоль зала
  for (const y of [520, 1000, 1480]) {
    const line = V.ledStrip((W - 200) * M, 'white', 0.012, 0.06);
    line.position.set((W / 2) * M, H - 0.008, y * M);
    group.add(line);
  }

  // периметр: стены со стеклянной витриной (панорамные окна от пола до потолка)
  const arcade = ctx.arcade || [];
  const T = 30;
  const wallPaper = V.material('slats');
  const rustic = V.material('facadePanel');
  const bySide = { N: [], S: [], W: [], E: [] };
  for (const a of arcade) bySide[a.wall].push(a);
  const coreCovers = (a) => a.wall === 'S' && Math.abs(a.c - 2300) < a.w / 2 + 300;
  const sides = [
    { side: 'N', axis: 'x', len: W, pos: 0, inner: T, off: 0 },
    { side: 'S', axis: 'x', len: W, pos: D - T, inner: D - T, off: D - 2 },
    { side: 'W', axis: 'y', len: D, pos: 0, inner: T, off: 0 },
    { side: 'E', axis: 'y', len: D, pos: W - T, inner: W - T, off: W - 2 },
  ];
  for (const s of sides) {
    const ops = bySide[s.side].filter((a) => !coreCovers(a)).map((a) => V.openingGeometry({ kind: 'window', w: a.w }, a.c));
    const innerSide0 = s.side === 'N' || s.side === 'W' ? 2 : s.pos;
    wallSlab(group, s.axis, 0, s.len, innerSide0, T - 2, H, wallPaper, ops);
    wallSlab(group, s.axis, 0, s.len, s.off, 2, H, rustic, ops);
    addOpeningFrames(group, s.axis, 0, ops, s.side === 'N' || s.side === 'W' ? T / 2 : s.pos + T / 2, T);
    obstacles.push(s.axis === 'x' ? rect(0, s.side === 'N' ? 0 : D - T, W, T) : rect(s.side === 'W' ? 0 : W - T, 0, T, D));
  }

  // стены ядра, выходящие в зал
  for (const x of [CORE.x0, CORE.x1 - 20]) {
    const wall = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(0.2, H, (D - CORE.y0) * M), 9, 3), V.material('graphiteStone'));
    wall.position.set((x + 10) * M, H / 2, ((CORE.y0 + D) / 2) * M);
    group.add(wall);
    obstacles.push(rect(x, CORE.y0, 20, D - CORE.y0));
  }

  // колонны: тонкие чёрные цилиндры со светящимся кольцом под потолком
  const colMat = V.material('blackMetal');
  for (const x of [1100, 1800, 3200, 3900]) {
    for (const y of [550, 1450]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, H, 28), colMat);
      col.position.set(x * M, H / 2, y * M);
      group.add(col);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 6, 32), V.material('led:accent'));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x * M, H - 0.25, y * M);
      group.add(ring);
      obstacles.push(rect(x - 30, y - 30, 60, 60));
    }
  }

  // стойка консьержа: белый монолит на голубой подсветке
  const desk = new THREE.Group();
  const dBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 0.9), V.material('whiteComposite'));
  dBody.position.y = 0.56;
  const dTop = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.05, 1.1), fm('tile:quartz'));
  dTop.position.y = 1.085;
  const dGlow = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.02, 0.8), V.material('led:accent'));
  dGlow.position.y = 0.04;
  desk.add(dBody, dTop, dGlow);
  desk.position.set(3500 * M, 0, 330 * M);
  group.add(desk);
  obstacles.push(rect(3500 - 220, 330 - 55, 440, 110));
  const sign = document.createElement('canvas');
  sign.width = 512;
  sign.height = 128;
  const sg = sign.getContext('2d');
  // светящаяся надпись с названием дома из building.json
  sg.fillStyle = '#05070a';
  sg.fillRect(0, 0, 512, 128);
  sg.fillStyle = '#ffffff';
  sg.font = '800 40px "Libre Franklin", Manrope, "Segoe UI", sans-serif';
  sg.textAlign = 'center';
  sg.fillText(String((building.name && building.name.ru) || 'Aurora Residence').toUpperCase(), 256, 66);
  sg.fillStyle = '#dcbe84';
  sg.fillRect(176, 88, 160, 4);
  sg.fillStyle = '#9fb3c4';
  sg.font = '600 20px Manrope, "Segoe UI", sans-serif';
  sg.fillText('RECEPTION · РЕСЕПШН', 256, 116);
  const signTex = new THREE.CanvasTexture(sign);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }));
  board.position.set(3500 * M, 1.9, (T + 3) * M);
  group.add(board);

  // зоны отдыха и растения
  const seating = [
    { x: 800, y: 900, rot: 0 }, { x: 4200, y: 1000, rot: 180 }, { x: 1400, y: 1500, rot: 0 },
  ];
  seating.forEach((s, i) => {
    const sofa = { type: 'sofa', w: 220, l: 90, h: 85, x: s.x - 110, y: s.y, rot: s.rot };
    const table = { type: 'table', w: 110, l: 60, h: 45, x: s.x - 55, y: s.y + (s.rot ? -120 : 150), rot: 0 };
    const arm1 = { type: 'armchair', w: 80, l: 80, h: 85, x: s.x - 230, y: s.y + (s.rot ? -140 : 120), rot: s.rot ? 90 : 90 };
    const arm2 = { type: 'armchair', w: 80, l: 80, h: 85, x: s.x + 150, y: s.y + (s.rot ? -140 : 120), rot: 270 };
    placeItems(group, obstacles, [sofa, table, arm1, arm2], (it) => `lobby-${i}-${it.type}-${it.x}`);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), fm('rug:#3c4148'));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(s.x * M, 0.012, (s.y + (s.rot ? -60 : 70)) * M);
    group.add(rug);
  });
  placeItems(group, obstacles, [
    { type: 'plant', w: 60, l: 60, h: 160, x: 70, y: 70, rot: 0 },
    { type: 'plant', w: 60, l: 60, h: 160, x: 4870, y: 70, rot: 0 },
    { type: 'plant', w: 60, l: 60, h: 160, x: 70, y: 1870, rot: 0 },
    { type: 'plant', w: 60, l: 60, h: 160, x: 4870, y: 1870, rot: 0 },
    { type: 'plant', w: 60, l: 60, h: 160, x: 1900, y: 1060, rot: 0 },
    { type: 'plant', w: 60, l: 60, h: 160, x: 2610, y: 1060, rot: 0 },
  ], (it) => `lobby-plant-${it.x}-${it.y}`);

  // люстры и свет
  for (const [x, y] of [[800, 500], [2400, 500], [4200, 600], [1000, 1500], [4000, 1500], [2400, 1000]]) {
    const ch = V.linearPendant(H);
    ch.position.x = x * M;
    ch.position.z = y * M;
    group.add(ch);
    group.add(sensorLight(x * M, H - 0.8, y * M, 22));
  }
}

// ---------------------------------------------------------------------------------------------
// Крыша
// ---------------------------------------------------------------------------------------------
function roof(n, ctx, level) {
  const { building } = ctx;
  const P = building.plate;
  const group = level.group;
  const obstacles = level.obstacles;
  const W = P.width;
  const D = P.depth;
  const H = ctx.ceiling * M;

  // терраса: керамогранит с проёмом над лестницей и деревянный настил лаунжа;
  // стеклянный парапет — в оболочке фасада, здесь только столкновения
  group.add(floorWithStairHole(W, D, V.material('porcelain'), 0.003));
  group.add(platePlane(14, 12, V.material('oak'), 37, 0.008, 10));
  const deckLed = V.ledStrip(14, 'warm', 0.015, 0.03);
  deckLed.position.set(37, 0.02, 4);
  group.add(deckLed);
  obstacles.push(rect(0, 0, W, 34), rect(0, D - 34, W, 34), rect(0, 0, 34, D), rect(W - 34, 0, 34, D));

  // стеклянный павильон над ядром: холл перед лифтами, стеклянная дверь на террасу
  const hx0 = 1950;
  const hx1 = 2620;
  const hy0 = 850;
  const hy1 = 1100;
  const hall = new THREE.Group();
  hall.add(platePlane((hx1 - hx0) * M, (hy1 - hy0) * M, V.material('graphiteStone'), ((hx0 + hx1) / 2) * M, 0.005, ((hy0 + hy1) / 2) * M));
  hall.add(platePlane((hx1 - hx0) * M, (hy1 - hy0) * M, V.material('ceilingWhite'), ((hx0 + hx1) / 2) * M, H, ((hy0 + hy1) / 2) * M, Math.PI / 2, false));
  // плита над павильоном и ядром с тёплой светодиодной кромкой
  const coreRoof = new THREE.Mesh(new THREE.BoxGeometry((CORE.x1 - hx0 + 40) * M, 0.3, (1640 - hy0 + 30) * M), V.material('whiteComposite'));
  coreRoof.position.set(((hx0 + CORE.x1 + 20) / 2) * M, H + 0.15, ((hy0 + 1640) / 2) * M);
  hall.add(coreRoof);
  const roofLed = V.ledStrip((CORE.x1 - hx0 + 40) * M, 'warm', 0.02, 0.03);
  roofLed.position.set(((hx0 + CORE.x1 + 20) / 2) * M, H + 0.01, (hy0 - 16) * M);
  hall.add(roofLed);
  const wallT = 20;
  const glass = V.material('glass');
  const frameMat = V.material('blackMetal');
  // западная и восточная стены холла: стекло в чёрных стойках
  for (const [x, ] of [[hx0], [hx1 - wallT]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.02, H, (hy1 - hy0) * M), glass);
    m.position.set((x + wallT / 2) * M, H / 2, ((hy0 + hy1) / 2) * M);
    hall.add(m);
    for (const y of [hy0, hy1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, H, 0.06), frameMat);
      post.position.set((x + wallT / 2) * M, H / 2, y * M);
      hall.add(post);
    }
    obstacles.push(rect(x, hy0, wallT, hy1 - hy0));
  }
  // северная стена с дверью на террасу: стекло, проём в чёрной раме
  const doorX = 2100;
  const ops = [V.openingGeometry({ kind: 'door', w: 100 }, doorX - hx0)];
  wallSlab(hall, 'x', hx0, hx1 - hx0, hy0 + wallT / 2 - 1, 2, H, glass, ops);
  for (const op of ops) {
    const fr = new THREE.Mesh(V.frameGeometry(op.frame, (wallT + 6) * M), frameMat);
    V.placeOnWall(fr, 'x', hx0, hy0 - 3, wallT + 6);
    hall.add(fr);
  }
  const leafPivot = new THREE.Group();
  leafPivot.position.set((doorX - 50) * M, 0, (hy0 + wallT / 2) * M);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.1, 0.03), glass);
  leaf.position.set(0.49, 1.06, 0);
  leafPivot.add(leaf);
  const leafFrame = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.1, 0.05), frameMat); // ребро с ручкой
  leafFrame.position.set(0.95, 1.06, 0);
  leafPivot.add(leafFrame);
  hall.add(leafPivot);
  const doorBlock = rect(doorX - 50, hy0, 100, wallT);
  obstacles.push(rect(hx0, hy0, doorX - 50 - hx0, wallT), rect(doorX + 50, hy0, hx1 - doorX - 50, wallT), doorBlock);
  const roofDoor = { pivot: leafPivot, angle: 0, target: 0, open: false, block: doorBlock };
  const hl = new THREE.PointLight(0xfff0d8, 10, 0, 2);
  hl.position.set(((hx0 + hx1) / 2) * M, H - 0.4, 980 * M);
  hall.add(hl);
  group.add(hall);
  level.roofDoor = roofDoor;

  // тёплый свет над лаунжем (лампы забирает пул тура)
  for (const x of [3300, 4100]) {
    const l = new THREE.PointLight(0xffe4c4, 8, 0, 2);
    l.position.set(x * M, 2.6, 1000 * M);
    group.add(l);
  }
  // зелень и лаунж на настиле, кадки по периметру западной части
  placeItems(group, obstacles, [
    { type: 'plant', w: 70, l: 70, h: 170, x: 3065, y: 435, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 4265, y: 435, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 3065, y: 1495, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 4265, y: 1495, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 765, y: 365, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 1265, y: 365, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 765, y: 1565, rot: 0 },
    { type: 'plant', w: 70, l: 70, h: 170, x: 1265, y: 1565, rot: 0 },
    { type: 'sofa', w: 200, l: 90, h: 85, x: 3450, y: 640, rot: 0 },
    { type: 'sofa', w: 200, l: 90, h: 85, x: 3450, y: 1280, rot: 180 },
    { type: 'table', w: 110, l: 60, h: 45, x: 3495, y: 980, rot: 0 },
  ], (it) => `roof-${it.type}-${it.x}-${it.y}`);
}

// ---------------------------------------------------------------------------------------------
// Паркинг
// ---------------------------------------------------------------------------------------------
function parkingLevel(n, ctx, level) {
  const P = ctx.parking;
  const inner = buildParkingScene(P, { interior: true, noBackWall: true });
  inner.position.set(P.origin.x * M, 0, P.origin.y * M);
  level.group.add(inner);
  // препятствия переносим на план этажа; заднюю стену холла убираем — вместо неё стена ядра
  const back = P.lobbyWalls[2];
  const all = [...P.columns, ...P.lobbyWalls.filter((w) => w !== back), P.barrier, ...P.cars];
  for (const r of all) level.obstacles.push(rect(r.x + P.origin.x, r.y + P.origin.y, r.w, r.l));
  // южная стена паркинга: сплошная, кроме проёма холла, а щели между стенами холла и ядром закрыты
  const southY = P.origin.y + P.length;
  const lx0 = P.lobby.x + P.origin.x;
  const lx1 = lx0 + P.lobby.w;
  level.obstacles.push(
    rect(0, southY, lx0, 20),
    rect(lx1, southY, P.width - lx1, 20),
    rect(lx0, southY, CORE.x0 - lx0, 20),
    rect(CORE.x1, southY, lx1 - CORE.x1, 20)
  );
}

// ---------------------------------------------------------------------------------------------
// Общая часть
// ---------------------------------------------------------------------------------------------
export function buildLevel(n, ctx) {
  const group = new THREE.Group();
  group.position.y = levelCm(n) * M;
  const level = { n, group, obstacles: [], flats: [], interactables: null, update: null };

  const core = buildCore(n, { ceiling: ctx.ceiling, capShaft: n === 17, liftOpen: ctx.liftOpen !== false });
  group.add(core.group);
  level.obstacles.push(...core.obstacles);
  level.core = core;

  if (n === 0) parkingLevel(n, ctx, level);
  else if (n === 1) lobby(n, ctx, level);
  else if (n === 17) roof(n, ctx, level);
  else residential(n, ctx, level);

  // в проёме стоит игрок: такую дверь закрывать нельзя, иначе он окажется внутри препятствия
  const inDoorway = (center) => {
    const run = ctx.getRun && ctx.getRun();
    if (!run || Math.hypot(run.pos.x - center.x, run.pos.y - center.y) >= 55) return false;
    ctx.say(t('doorBlocked'));
    return true;
  };

  // действия: двери квартир, дверь на лестницу и (на крыше) дверь на террасу
  level.interactables = () => {
    const out = [];
    const base = levelCm(n);
    out.push({
      x: core.stairDoor.center.x, y: core.stairDoor.center.y, z: base, reach: 170,
      label: () => (core.stairDoor.open ? t('closeStair') : t('openStair')),
      action: () => {
        if (core.stairDoor.open && inDoorway(core.stairDoor.center)) return;
        toggleStairDoor(core, level.obstacles, !core.stairDoor.open);
      },
    });
    if (level.roofDoor) {
      const rd = level.roofDoor;
      out.push({
        x: 2100, y: 860, z: base, reach: 170,
        label: () => (rd.open ? t('closeDoor') : t('openTerrace')),
        action: () => {
          if (rd.open && inDoorway({ x: 2100, y: 860 })) return;
          rd.open = !rd.open;
          rd.target = rd.open ? -Math.PI / 2 : 0;
          const i = level.obstacles.indexOf(rd.block);
          if (rd.open && i >= 0) level.obstacles.splice(i, 1);
          if (!rd.open && i < 0) level.obstacles.push(rd.block);
        },
      });
    }
    for (const info of level.flats) {
      for (const door of info.doors) {
        const entrance = door.entry.kind === 'entrance';
        out.push({
          x: door.center.x, y: door.center.y, z: base, reach: 170,
          label: () => (door.entry.open ? (entrance ? t('closeEntrance') : t('closeDoor')) : (entrance ? t('openEntrance') : t('openDoor'))),
          action: () => level.toggleDoor(door),
        });
      }
    }
    return out;
  };

  // открыть/закрыть дверь квартиры; закрыть нельзя, если в проёме стоит человек
  level.toggleDoor = (door) => {
    const e = door.entry;
    const swap = (from, to) => {
      const i = level.obstacles.indexOf(from);
      if (i >= 0) level.obstacles.splice(i, 1);
      if (!level.obstacles.includes(to)) level.obstacles.push(to);
    };
    if (e.open) {
      if (inDoorway(door.center)) return;
      e.info = door.info;
      door.info.apt.userData.setDoorOpen(e, false);
      swap(door.openBlock, door.floorBlock);
    } else {
      // створка не должна открыться в игрока
      const run = ctx.getRun && ctx.getRun();
      const b = door.openBlock;
      const r = window.Walk.PLAYER_RADIUS;
      if (run && run.pos.x > b.x - r && run.pos.x < b.x + b.w + r && run.pos.y > b.y - r && run.pos.y < b.y + b.l + r) {
        ctx.say(t('doorSwingBlocked'));
        return;
      }
      door.info.apt.userData.setDoorOpen(e, true);
      swap(door.floorBlock, door.openBlock);
    }
  };

  level.update = (dt) => {
    for (const info of level.flats) info.apt.userData.update(dt);
    updateStairDoor(core, dt);
    updateLifts(core, dt);
    if (level.roofDoor) {
      const rd = level.roofDoor;
      if (rd.angle !== rd.target) {
        rd.angle += Math.max(-4.2 * dt, Math.min(4.2 * dt, rd.target - rd.angle));
        rd.pivot.rotation.y = rd.angle;
      }
    }
  };

  // двери рабочего лифта (поездку ведёт тур)
  level.setLiftDoor = (open) => setLiftDoor(core, 0, open, level.obstacles);

  level.dispose = () => {
    for (const info of level.flats) disposeApartment(info.apt);
    disposeTree(group);
  };
  return level;
}

