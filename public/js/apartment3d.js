// 3D-квартира в венецианском стиле: стены с обоями и кафелем, стрельчатые окна со шторами,
// двери, которые открываются и закрываются, полы, потолки, свет и мебель с декором.
// Координаты как на плане квартиры: 1 см = 0.01 единицы сцены, x → X, y → Z, высота → Y.
// Режим interior — для прогулки (потолки, карнизы, люстры), cutaway — «кукольный дом» сверху:
// стены срезаны на высоте 1,4 м, наружных слоёв нет.
import { THREE, M, makeFurniture, placeFurniture, disposeTree } from './three/common.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as V from './three/venetian.js';
import { fm, splitWallMaterial } from './three/materials.js';

const BEDROOM_PAPER = ['verde', 'celeste', 'salvia', 'rosa', 'azzurro'];
const RUG_COLORS = ['#7a2d2d', '#2f4a63', '#5a6b4a', '#8a6a3a', '#4a3a5a'];
const CURTAINS = ['#8e2f2b', '#2f5a4a', '#2c4a7a', '#b9975b', '#6b3b4a', '#d9c9a0'];
const WET = ['bath', 'ensuite', 'wc'];
const hash = (s) => window.RNG.hash(String(s));

function roomStyle(room, aptId) {
  const h = hash(aptId + room.id);
  switch (room.type) {
    case 'salotto': return { paper: 'rosso', floor: V.material('herringbone') };
    case 'living': return { paper: 'ocra', floor: V.material('herringbone') };
    case 'kitchenliving': return { paper: 'champagne', floor: V.material('herringbone') };
    case 'room': return { paper: 'celeste', floor: V.material('herringbone') };
    case 'bedroom': return { paper: BEDROOM_PAPER[h % BEDROOM_PAPER.length], floor: V.material('herringbone') };
    case 'bath': case 'ensuite': case 'wc': return { tile: true, floor: fm('tile:floorMarble') };
    case 'kitchen': return { paper: 'crema', apron: true, floor: fm('tile:floorCotto') };
    case 'wardrobe': return { paper: 'salvia', floor: V.material('herringbone') };
    case 'hall': return { paper: 'champagne', floor: fm('tile:checker') };
    default: return { paper: 'crema', floor: V.material('terrazzo') }; // галерея
  }
}

function wallMaterialOf(style) {
  if (style.tile) return splitWallMaterial('tile:subway', 'stone', 1.35, '#b4863a');
  if (style.apron) return splitWallMaterial('crema', 'majolica', 1.5, '#2c5da3');
  return fm('paper:' + style.paper);
}

export function buildApartment(data, opts = {}) {
  const L = data.layout;
  const H = data.ceiling * M;
  const interior = !!opts.interior;
  const cutaway = !!opts.cutaway;
  const group = new THREE.Group();
  const ownMats = [];

  // В срезе материалы стен — копии с плоскостью отсечения; двусторонние, чтобы срез не был пустым
  const clip = cutaway ? new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.4) : null;
  const clones = new Map();
  const wallMat = (m) => {
    if (!cutaway) return m;
    if (!clones.has(m)) {
      const c = m.clone();
      c.userData = { shared: true };
      c.clippingPlanes = [clip];
      c.side = THREE.DoubleSide;
      if (m.onBeforeCompile) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
      clones.set(m, c);
      ownMats.push(c);
    }
    return clones.get(m);
  };

  // Склейка: все плиты, рамы и плинтусы одного материала собираются в одну сетку
  const batches = new Map(); // материал -> геометрии
  const batch = (material, geo, transform) => {
    if (transform) { transform.updateMatrix(); geo.applyMatrix4(transform.matrix); }
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(g);
  };

  const roomById = new Map(L.rooms.map((r) => [r.id, r]));
  const styles = new Map(L.rooms.map((r) => [r.id, roomStyle(r, L.id)]));
  const wallMats = new Map(L.rooms.map((r) => [r.id, wallMaterialOf(styles.get(r.id))]));

  // ---------- Полы и потолки ----------
  for (const r of L.rooms) {
    const t = new THREE.Object3D();
    t.rotation.x = -Math.PI / 2;
    t.position.set((r.x + r.w / 2) * M, 0, (r.y + r.l / 2) * M);
    batch(wallMat(styles.get(r.id).floor), V.scaleUV(new THREE.PlaneGeometry(r.w * M, r.l * M), r.w * M, r.l * M), t);
    if (interior) {
      const c = new THREE.Object3D();
      c.rotation.x = Math.PI / 2;
      c.position.set((r.x + r.w / 2) * M, H, (r.y + r.l / 2) * M);
      batch(V.material('plaster'), new THREE.PlaneGeometry(r.w * M, r.l * M), c);
    }
  }

  // ---------- Стены ----------
  const stone = V.material('stone');
  const whiteWood = fm('wood:white');
  const glassMat = V.material('glass');
  const skirtMat = fm('wood:white');

  // Плита с проёмами. dir: +1 — комната со стороны больших координат, −1 — меньших
  function addSlab(edge, from, to, side0, depth, material, ops, room, dir) {
    const geo = V.slabGeometry((to - from) * M, H, ops, depth * M);
    const tmp = new THREE.Mesh(geo);
    V.placeOnWall(tmp, edge.axis, from, side0, depth);
    batch(wallMat(material), geo, tmp);

    // плинтус по лицу стены, кроме дверных проёмов (в мокрых комнатах плитка заменяет плинтус)
    if (!interior || !room || WET.includes(room.type)) return;
    const face = (dir > 0 ? side0 + depth : side0) * M + dir * 0.0075;
    const notches = ops.filter((o) => o.notch).sort((p, q) => p.span[0] - q.span[0]);
    const len = (to - from) * M;
    const segs = [];
    let cur = 0;
    for (const n of notches) { if (n.span[0] - cur > 0.05) segs.push([cur, n.span[0]]); cur = n.span[1]; }
    if (len - cur > 0.05) segs.push([cur, len]);
    for (const [s0, s1] of segs) {
      const along = from * M + (s0 + s1) / 2;
      const g = edge.axis === 'x' ? new THREE.BoxGeometry(s1 - s0, 0.1, 0.015) : new THREE.BoxGeometry(0.015, 0.1, s1 - s0);
      const t = new THREE.Object3D();
      if (edge.axis === 'x') t.position.set(along, 0.05, face);
      else t.position.set(face, 0.05, along);
      batch(skirtMat, g, t);
    }
  }

  // Рамы окон/арок/дверей и стёкла
  function addFrames(edge, from, ops) {
    for (const op of ops) {
      if (!op.frame) continue;
      const geo = V.frameGeometry(op.frame, (edge.t + 6) * M);
      const tmp = new THREE.Mesh(geo);
      V.placeOnWall(tmp, edge.axis, from, edge.pos - edge.t / 2 - 3, edge.t + 6);
      batch(wallMat(op.kind === 'door' || op.kind === 'entrance' ? whiteWood : stone), geo, tmp);
      if (op.glass) {
        const g = new THREE.Object3D();
        const along = from * M + op.glass.cx;
        const mid = op.glass.y0 + op.glass.h / 2;
        if (edge.axis === 'x') g.position.set(along, mid, edge.pos * M);
        else { g.rotation.y = -Math.PI / 2; g.position.set(edge.pos * M, mid, along); }
        batch(glassMat, new THREE.PlaneGeometry(op.glass.w, op.glass.h), g);
      }
    }
  }

  for (const edge of L.edges) {
    if (edge.rooms) {
      const half = edge.t / 2;
      const ops = edge.openings.map((o) => V.openingGeometry(o, o.c - edge.lo));
      for (const id of edge.rooms) {
        const room = roomById.get(id);
        const negative = edge.axis === 'x' ? room.y + room.l === edge.pos : room.x + room.w === edge.pos;
        addSlab(edge, edge.lo, edge.hi, negative ? edge.pos - half : edge.pos, half, wallMats.get(id), ops, room, negative ? -1 : 1);
      }
      addFrames(edge, edge.lo, ops);
      continue;
    }

    // наружная стена: куски по комнатам вдоль неё, внутренний слой и (кроме среза) наружная штукатурка
    const touching = L.rooms.filter((r) => {
      if (edge.side === 'E') return r.y === 0;
      if (edge.side === 'F') return r.y + r.l === L.d;
      if (edge.side === 'L') return r.x === 0;
      return r.x + r.w === L.w;
    });
    const skin = 2;
    const roomAbove = edge.side === 'E' || edge.side === 'L'; // комната со стороны больших координат
    const inner0 = edge.pos - edge.t / 2 + (roomAbove ? skin : 0);
    const outer0 = roomAbove ? edge.pos - edge.t / 2 : edge.pos + edge.t / 2 - skin;
    for (const room of touching) {
      const from = Math.max(edge.lo, edge.axis === 'x' ? room.x : room.y);
      const to = Math.min(edge.hi, edge.axis === 'x' ? room.x + room.w : room.y + room.l);
      const ops = edge.openings
        .filter((o) => o.c - o.w / 2 >= from - 1e-6 && o.c + o.w / 2 <= to + 1e-6)
        .map((o) => V.openingGeometry(o, o.c - from));
      addSlab(edge, from, to, inner0, edge.t - skin, wallMats.get(room.id), ops, room, roomAbove ? 1 : -1);
      if (!cutaway) addSlab(edge, from, to, outer0, skin, V.material(edge.side === 'E' ? 'wall:crema' : 'wall:rosa'), ops, null, 1);
      addFrames(edge, from, ops);
    }
  }

  // ---------- Шторы у окон жилых комнат ----------
  const curtainTypes = ['salotto', 'living', 'kitchenliving', 'bedroom', 'room'];
  for (const win of L.windows) {
    const room = roomById.get(win.room);
    if (cutaway || !curtainTypes.includes(room.type)) continue;
    const h = hash(L.id + win.room);
    const color = CURTAINS[h % CURTAINS.length];
    const mat = fm('curtain:' + color);
    const inset = (win.wall === 'F' ? L.d - win.t : win.wall === 'L' ? win.t : L.w - win.t) * M;
    const gap = win.kind === 'polifora' ? 0.55 : 0.4;
    const pw = 0.5;
    const ph = 2.65;
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(pw, ph);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * pw, uv.getY(i) * ph);
      const c = win.c * M + side * (win.w * M / 2 + gap - pw / 2 + 0.08);
      const g = new THREE.Object3D();
      if (win.wall === 'F') { g.position.set(c, 0.12 + ph / 2, inset - 0.05); g.rotation.y = Math.PI; }
      else if (win.wall === 'L') { g.position.set(inset + 0.05, 0.12 + ph / 2, c); g.rotation.y = Math.PI / 2; }
      else { g.position.set(inset - 0.05, 0.12 + ph / 2, c); g.rotation.y = -Math.PI / 2; }
      batch(mat, geo, g);
    }
    // карниз со штангой
    const rod = new THREE.Object3D();
    if (win.wall === 'F') { rod.rotation.z = Math.PI / 2; rod.position.set(win.c * M, 2.82, inset - 0.07); }
    else { rod.rotation.x = Math.PI / 2; rod.position.set(win.wall === 'L' ? inset + 0.07 : inset - 0.07, 2.82, win.c * M); }
    batch(V.material('brass'), new THREE.CylinderGeometry(0.014, 0.014, win.w * M + gap * 2 + 0.4, 10), rod);
  }

  // ---------- Двери: створки на петлях ----------
  const doorsApi = [];
  const handleGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.13, 8);
  L.doors.forEach((d, index) => {
    if (d.kind === 'arch') return;
    const into = roomById.get(d.into);
    const entrance = d.kind === 'entrance';
    const start = d.hinge === 'start';
    const h = entrance ? 2.2 : 2.1;
    const pivot = new THREE.Group();
    const leafMat = wallMat(fm(entrance ? 'doorDark' : 'doorLeaf'));
    let blockClosed;
    let blockOpen;
    let openAngle;
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(d.axis === 'x' ? d.w * M - 0.01 : 0.04, h, d.axis === 'x' ? 0.04 : d.w * M - 0.01),
      leafMat
    );
    leaf.castShadow = true;
    const hw = (d.w * M) / 2;
    const t = Math.max(d.t, 12);
    if (d.axis === 'x') {
      const sy = into.y + into.l / 2 > d.y ? 1 : -1;
      const hx = start ? d.x - d.w / 2 : d.x + d.w / 2;
      pivot.position.set(hx * M, 0, d.y * M);
      leaf.position.set(start ? hw : -hw, h / 2 + 0.01, 0);
      openAngle = (start ? -1 : 1) * sy * (Math.PI / 2);
      blockClosed = { x: d.x - d.w / 2, y: d.y - t / 2, w: d.w, l: t };
      blockOpen = { x: hx - 2, y: sy > 0 ? d.y : d.y - d.w, w: 4, l: d.w };
    } else {
      const sx = into.x + into.w / 2 > d.x ? 1 : -1;
      const hy = start ? d.y - d.w / 2 : d.y + d.w / 2;
      pivot.position.set(d.x * M, 0, hy * M);
      leaf.position.set(0, h / 2 + 0.01, start ? hw : -hw);
      openAngle = (start ? 1 : -1) * sx * (Math.PI / 2);
      blockClosed = { x: d.x - t / 2, y: d.y - d.w / 2, w: t, l: d.w };
      blockOpen = { x: sx > 0 ? d.x : d.x - d.w, y: hy - 2, w: d.w, l: 4 };
    }
    pivot.add(leaf);
    // ручки с обеих сторон, на свободном от петель краю — одной сеткой
    const edgeSign = start ? 1 : -1;
    const knobs = [];
    for (const face of [-1, 1]) {
      const kg = handleGeo.clone();
      if (d.axis === 'x') { kg.rotateX(Math.PI / 2); kg.translate(edgeSign * (d.w * M - 0.1), 1.0, face * 0.05); }
      else { kg.rotateZ(Math.PI / 2); kg.translate(face * 0.05, 1.0, edgeSign * (d.w * M - 0.1)); }
      knobs.push(kg.toNonIndexed());
    }
    pivot.add(new THREE.Mesh(mergeGeometries(knobs), V.material('brass')));
    group.add(pivot);
    doorsApi.push({
      index,
      door: d,
      pivot,
      angle: 0,
      target: 0,
      open: false,
      openAngle,
      blockClosed,
      blockOpen,
      center: { x: d.x, y: d.y },
      kind: d.kind,
    });
  });

  // Открыть / закрыть дверь (поворот анимируется в update)
  function setDoorOpen(entry, open) {
    entry.open = open;
    entry.target = open ? entry.openAngle : 0;
  }
  const defaultOpen = opts.doorsOpen !== false;
  for (const e of doorsApi) setDoorOpen(e, e.kind !== 'entrance' && defaultOpen);
  for (const e of doorsApi) { e.angle = e.target; e.pivot.rotation.y = e.angle; }

  function update(dt) {
    let moving = false;
    for (const e of doorsApi) {
      if (e.angle === e.target) continue;
      const step = 4.2 * dt;
      e.angle += Math.max(-step, Math.min(step, e.target - e.angle));
      e.pivot.rotation.y = e.angle;
      moving = true;
    }
    return moving;
  }

  // ---------- Карнизы под потолком ----------
  if (interior) {
    for (const r of L.rooms) {
      const i = r.inner;
      const strips = [
        [i.x + i.w / 2, i.y + 4, i.w, 0.09, 0],
        [i.x + i.w / 2, i.y + i.l - 4, i.w, 0.09, 0],
        [i.x + 4, i.y + i.l / 2, i.l, 0.09, Math.PI / 2],
        [i.x + i.w - 4, i.y + i.l / 2, i.l, 0.09, Math.PI / 2],
      ];
      for (const [cx, cy, len, dd, rot] of strips) {
        const t = new THREE.Object3D();
        t.position.set(cx * M, H - 0.07, cy * M);
        t.rotation.y = rot;
        batch(V.material('plaster'), new THREE.BoxGeometry(len * M, 0.14, dd), t);
      }
    }
  }

  // ---------- Сбор склеенных сеток ----------
  for (const [material, geos] of batches) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---------- Свет и люстры ----------
  group.add(new THREE.HemisphereLight(0xfff6e6, 0x8a7966, interior ? 1.0 : 1.6));
  const lit = ['salotto', 'living', 'kitchenliving', 'room', 'bedroom'];
  for (const r of L.rooms) {
    const area = (r.inner.w * r.inner.l) / 10000;
    if (area < 3.5) continue;
    const light = new THREE.PointLight(0xfff0d8, 4 + area * 1.2, 0, 2);
    light.position.set((r.inner.x + r.inner.w / 2) * M, H - 0.45, (r.inner.y + r.inner.l / 2) * M);
    if (r.type === 'salotto' && interior) {
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.bias = -0.002;
    }
    group.add(light);
    if (interior && lit.includes(r.type)) {
      const ch = V.chandelier(H);
      ch.position.x = light.position.x;
      ch.position.z = light.position.z;
      if (r.type === 'bedroom' || r.type === 'room') ch.scale.setScalar(0.75);
      group.add(ch);
    }
  }

  // ---------- Мебель, ковры, картины ----------
  let furniture = null;
  function setItems(items) {
    if (furniture) { group.remove(furniture); disposeTree(furniture); }
    furniture = new THREE.Group();
    for (const item of items || []) {
      const obj = makeFurniture(item, null);
      placeFurniture(obj, item);
      furniture.add(obj);
    }
    decorate(items || []).forEach((o) => furniture.add(o));
    group.add(furniture);
    bake(furniture);
    furniture.visible = opts.furniture !== false;
    group.userData.furniture = furniture;
  }

  // Ковры под диваном и кроватью, картины над диваном, кроватью и комодом
  function decorate(items) {
    const out = [];
    const WALL_BY_ROT = { 0: 'top', 90: 'left', 180: 'bottom', 270: 'right' };
    for (const room of L.rooms) {
      const list = items.filter((i) => i.room === room.id);
      const fp = (i) => window.Geometry.footprint(i);
      // ковёр
      const anchors = list.filter((i) => i.type === 'bed' || i.type === 'sofa' || (i.type === 'table' && i.h < 60));
      if (anchors.length && ['salotto', 'living', 'kitchenliving', 'room', 'bedroom'].includes(room.type)) {
        const group2 = list.some((i) => i.type === 'bed') ? anchors.filter((i) => i.type === 'bed') : anchors.filter((i) => i.type !== 'bed');
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (const it of group2) { const f = fp(it); x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y); x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.l); }
        const pad = 30;
        const i = room.inner;
        x0 = Math.max(i.x + 8, x0 - pad); y0 = Math.max(i.y + 8, y0 - pad); x1 = Math.min(i.x + i.w - 8, x1 + pad); y1 = Math.min(i.y + i.l - 8, y1 + pad);
        if (x1 - x0 > 120 && y1 - y0 > 120) {
          const rug = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * M, (y1 - y0) * M), fm('rug:' + RUG_COLORS[hash(L.id + room.id) % RUG_COLORS.length]));
          rug.rotation.x = -Math.PI / 2;
          rug.position.set(((x0 + x1) / 2) * M, 0.012, ((y0 + y1) / 2) * M);
          rug.receiveShadow = true;
          out.push(rug);
        }
      }
      // картины
      for (const it of list) {
        if (!['bed', 'sofa', 'dresser'].includes(it.type)) continue;
        const f = fp(it);
        const wall = WALL_BY_ROT[it.rot];
        const along = wall === 'top' || wall === 'bottom' ? f.x + f.w / 2 : f.y + f.l / 2;
        if (wall === 'bottom' && f.y + f.l > L.d - 60) continue; // у фасада — окна
        if ((wall === 'left' && f.x < 45) || (wall === 'right' && f.x + f.w > L.w - 45)) {
          if (L.windows.some((w) => w.room === room.id && w.wall !== 'F' && Math.abs(w.c - along) < w.w / 2 + 60)) continue;
        }
        const pw = it.type === 'bed' ? 1.1 : it.type === 'sofa' ? 1.2 : 0.7;
        const ph = it.type === 'dresser' ? 0.9 : 0.7;
        const y = it.type === 'bed' ? 1.55 : it.type === 'sofa' ? 1.45 : 1.55;
        const seed = hash(it.id) % 997;
        const art = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), fm('canvas:' + seed));
        const frame = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.07, ph + 0.07, 0.03), fm('wood:walnut'));
        const off = 0.016;
        const set = (o, depth) => {
          if (wall === 'top') { o.position.set(along * M, y, f.y * M + depth); o.rotation.y = 0; }
          else if (wall === 'bottom') { o.position.set(along * M, y, (f.y + f.l) * M - depth); o.rotation.y = Math.PI; }
          else if (wall === 'left') { o.position.set(f.x * M + depth, y, along * M); o.rotation.y = Math.PI / 2; }
          else { o.position.set((f.x + f.w) * M - depth, y, along * M); o.rotation.y = -Math.PI / 2; }
        };
        set(frame, 0.015);
        set(art, 0.032 + off - 0.016);
        out.push(frame, art);
      }
    }
    return out;
  }
  setItems(data.items);

  group.userData.setItems = setItems;
  group.userData.doors = doorsApi;
  group.userData.setDoorOpen = setDoorOpen;
  group.userData.update = update;
  group.userData.ownMats = ownMats;
  return group;
}

// Склейка статичной мебели: все детали одного материала становятся одной сеткой.
// Сотни мелких сеток на квартиру превращаются в десяток — прогулка по этажу идёт заметно плавнее.
function bake(root) {
  root.parent.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map();
  const old = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    old.push(o);
    const g = o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const ng = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(name)) ng.deleteAttribute(name);
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(ng);
  });
  for (const o of old) {
    if (!o.geometry.userData.shared) o.geometry.dispose();
    o.parent.remove(o);
  }
  for (const child of root.children.slice()) root.remove(child);
  for (const [mat, geos] of byMat) {
    const mesh = new THREE.Mesh(geos.length === 1 ? geos[0] : mergeGeometries(geos, false), mat);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

// Освободить память: геометрии и копии материалов (общие текстуры остаются)
export function disposeApartment(group) {
  group.traverse((o) => {
    if (o.isLight && o.dispose) o.dispose();
    if (!o.isMesh) return;
    if (!o.geometry.userData.shared) o.geometry.dispose();
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) if (!m.userData.shared) { if (m.map) m.map.dispose(); m.dispose(); }
  });
  for (const m of group.userData.ownMats || []) m.dispose();
}
