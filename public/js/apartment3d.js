// 3D-квартира в венецианском стиле: стены со стрельчатыми проёмами, полы, потолки, свет, мебель.
// Координаты как на плане квартиры: 1 см = 0.01 единицы сцены, x → X, y → Z, высота → Y.
// Режим interior — для прогулки (потолки, карнизы, люстры), cutaway — «кукольный дом» сверху:
// стены срезаны на высоте 1,4 м, наружных слоёв нет.
import { THREE, M, makeFurniture, placeFurniture } from './three/common.js';
import * as V from './three/venetian.js';

const BEDROOM_WALLS = ['verde', 'celeste', 'salvia'];

function roomStyle(room, aptId) {
  switch (room.type) {
    case 'salotto': return { wall: 'rosso', floor: 'herringbone' };
    case 'living': case 'kitchenliving': return { wall: 'ocra', floor: 'herringbone' };
    case 'room': return { wall: 'verde', floor: 'herringbone' };
    case 'bedroom': return { wall: BEDROOM_WALLS[window.RNG.hash(aptId + room.id) % BEDROOM_WALLS.length], floor: 'herringbone' };
    case 'bath': case 'ensuite': case 'wc': return { wall: 'marble', floor: 'marble' };
    case 'kitchen': return { wall: 'crema', floor: 'terrazzo' };
    case 'wardrobe': return { wall: 'crema', floor: 'herringbone' };
    default: return { wall: 'crema', floor: 'terrazzo' }; // прихожая, галерея
  }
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
      clones.set(m, c);
      ownMats.push(c);
    }
    return clones.get(m);
  };

  const roomById = new Map(L.rooms.map((r) => [r.id, r]));
  const styles = new Map(L.rooms.map((r) => [r.id, roomStyle(r, L.id)]));
  const wallOf = (room) => {
    const s = styles.get(room.id).wall;
    return V.material(s === 'marble' ? 'marble' : 'wall:' + s);
  };

  // ---------- Полы и потолки ----------
  for (const r of L.rooms) {
    const geo = V.scaleUV(new THREE.PlaneGeometry(r.w * M, r.l * M), r.w * M, r.l * M);
    const floor = new THREE.Mesh(geo, wallMat(V.material(styles.get(r.id).floor)));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((r.x + r.w / 2) * M, 0, (r.y + r.l / 2) * M);
    floor.receiveShadow = true;
    group.add(floor);
    if (interior) {
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(r.w * M, r.l * M), V.material('plaster'));
      ceil.rotation.x = Math.PI / 2;
      ceil.position.set((r.x + r.w / 2) * M, H, (r.y + r.l / 2) * M);
      group.add(ceil);
    }
  }

  // ---------- Стены ----------
  const stone = V.material('stone');
  const glassMat = V.material('glass');

  // Плита с проёмами и рамы для куска стены [from, to] вдоль стены; side0 — где начинается плита поперёк
  function addSlab(edge, from, to, side0, depth, material, ops) {
    const geo = V.slabGeometry((to - from) * M, H, ops, depth * M);
    const mesh = new THREE.Mesh(geo, wallMat(material));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    V.placeOnWall(mesh, edge.axis, from, side0, depth);
    group.add(mesh);
  }

  function addFrames(edge, from, ops) {
    for (const op of ops) {
      if (!op.frame) continue;
      const geo = V.frameGeometry(op.frame, (edge.t + 6) * M);
      const mesh = new THREE.Mesh(geo, wallMat(stone));
      mesh.castShadow = true;
      V.placeOnWall(mesh, edge.axis, from, edge.pos - edge.t / 2 - 3, edge.t + 6);
      group.add(mesh);
      if (op.glass) {
        const g = new THREE.Mesh(new THREE.PlaneGeometry(op.glass.w, op.glass.h), glassMat);
        const along = from * M + op.glass.cx;
        const mid = op.glass.y0 + op.glass.h / 2;
        if (edge.axis === 'x') g.position.set(along, mid, edge.pos * M);
        else { g.rotation.y = -Math.PI / 2; g.position.set(edge.pos * M, mid, along); }
        group.add(g);
      }
    }
  }

  for (const edge of L.edges) {
    if (edge.rooms) {
      // внутренняя стена: по плите на каждую комнату, плиты по полтолщины
      const half = edge.t / 2;
      const ops = edge.openings.map((o) => V.openingGeometry(o, o.c - edge.lo));
      for (const id of edge.rooms) {
        const room = roomById.get(id);
        const negative = edge.axis === 'x' ? room.y + room.l === edge.pos : room.x + room.w === edge.pos;
        addSlab(edge, edge.lo, edge.hi, negative ? edge.pos - half : edge.pos, half, wallOf(room), ops);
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
    const skin = 2; // см наружной штукатурки
    const inner0 = edge.pos - edge.t / 2 + (edge.side === 'E' || edge.side === 'L' ? skin : 0);
    const outer0 = edge.side === 'E' || edge.side === 'L' ? edge.pos - edge.t / 2 : edge.pos + edge.t / 2 - skin;
    for (const room of touching) {
      const from = Math.max(edge.lo, edge.axis === 'x' ? room.x : room.y);
      const to = Math.min(edge.hi, edge.axis === 'x' ? room.x + room.w : room.y + room.l);
      const ops = edge.openings
        .filter((o) => o.c - o.w / 2 >= from - 1e-6 && o.c + o.w / 2 <= to + 1e-6)
        .map((o) => V.openingGeometry(o, o.c - from));
      addSlab(edge, from, to, inner0, edge.t - skin, wallOf(room), ops);
      if (!cutaway) addSlab(edge, from, to, outer0, skin, V.material(edge.side === 'E' ? 'wall:crema' : 'wall:rosa'), ops);
      addFrames(edge, from, ops);
    }
  }

  // ---------- Двери: открытые створки; входная — закрыта ----------
  const leafMat = wallMat(V.material('doorLeaf'));
  for (const d of L.doors) {
    const into = roomById.get(d.into);
    if (d.kind === 'arch') continue;
    if (d.kind === 'entrance') {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(d.w * M, 2.25, 0.05), wallMat(V.material('wood')));
      leaf.position.set(d.x * M, 1.125, (d.t / 2) * M);
      group.add(leaf);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), V.material('brass'));
      knob.position.set((d.x + d.w / 2 - 12) * M, 1.0, (d.t / 2 + 4) * M);
      group.add(knob);
      continue;
    }
    const start = d.hinge === 'start';
    let leaf;
    if (d.axis === 'x') {
      const sy = into.y + into.l / 2 > d.y ? 1 : -1;
      const hx = start ? d.x - d.w / 2 + 2 : d.x + d.w / 2 - 2;
      leaf = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.1, d.w * M), leafMat);
      leaf.position.set(hx * M, 1.05, (d.y + (sy * d.w) / 2) * M);
    } else {
      const sx = into.x + into.w / 2 > d.x ? 1 : -1;
      const hy = start ? d.y - d.w / 2 + 2 : d.y + d.w / 2 - 2;
      leaf = new THREE.Mesh(new THREE.BoxGeometry(d.w * M, 2.1, 0.04), leafMat);
      leaf.position.set((d.x + (sx * d.w) / 2) * M, 1.05, hy * M);
    }
    leaf.castShadow = true;
    group.add(leaf);
  }

  // ---------- Карнизы, свет, люстры ----------
  group.add(new THREE.HemisphereLight(0xfff6e6, 0x8a7966, interior ? 1.0 : 1.6));
  if (interior) {
    const plaster = V.material('plaster');
    for (const r of L.rooms) {
      const i = r.inner;
      const strips = [
        [i.x + i.w / 2, i.y + 4, i.w, 0.09, 0],
        [i.x + i.w / 2, i.y + i.l - 4, i.w, 0.09, 0],
        [i.x + 4, i.y + i.l / 2, i.l, 0.09, Math.PI / 2],
        [i.x + i.w - 4, i.y + i.l / 2, i.l, 0.09, Math.PI / 2],
      ];
      for (const [cx, cy, len, d, rot] of strips) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(len * M, 0.14, d), plaster);
        box.position.set(cx * M, H - 0.07, cy * M);
        box.rotation.y = rot;
        group.add(box);
      }
    }
  }
  const lit = ['salotto', 'living', 'kitchenliving', 'room', 'bedroom'];
  for (const r of L.rooms) {
    const area = (r.inner.w * r.inner.l) / 10000;
    if (area < 3.5) continue;
    const light = new THREE.PointLight(0xfff0d8, 4 + area * 1.2, 0, 2);
    light.position.set((r.inner.x + r.inner.w / 2) * M, H - 0.45, (r.inner.y + r.inner.l / 2) * M);
    if (r.type === 'salotto') {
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

  // ---------- Мебель ----------
  const furniture = new THREE.Group();
  for (const item of data.items || []) {
    const obj = makeFurniture(item, null);
    placeFurniture(obj, item);
    furniture.add(obj);
  }
  furniture.visible = opts.furniture !== false;
  group.add(furniture);

  group.userData.furniture = furniture;
  group.userData.ownMats = ownMats;
  return group;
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
