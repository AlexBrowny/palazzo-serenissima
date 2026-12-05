// Венецианский стиль в 3D: процедурные текстуры (терраццо, stucco veneziano, паркет «ёлочкой», мрамор),
// стрельчатые проёмы и окна, полифоры, люстра из муранского стекла, небо с лагуной.
// Всё рисуется кодом на Canvas — без внешних картинок. Текстуры и материалы общие и кэшируются.
import * as THREE from 'three';
import { M } from './common.js';

const cache = new Map();
export const TILE_M = 1.6; // одна плитка текстуры = 1,6 м

export function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.repeat.set(1 / TILE_M, 1 / TILE_M);
  tex.userData.shared = true;
  return tex;
}

// Нарисовать фигуру там, где она заходит за край, ещё и с противоположной стороны: плитка бесшовная
export function wrapDraw(size, x, y, r, fn) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (x + dx + r >= 0 && x + dx - r <= size && y + dy + r >= 0 && y + dy - r <= size) fn(x + dx, y + dy);
    }
  }
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return '#' + c.getHexString();
}

// ---------- Текстуры ----------
const MAKERS = {
  // терраццо: каменная крошка в светлой цементной массе
  terrazzo: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('terrazzo');
    g.fillStyle = '#ece4d4';
    g.fillRect(0, 0, S, S);
    const palette = ['#b9a98f', '#8c8577', '#c98f78', '#d9c7a3', '#6e6a63', '#a8b5a1', '#f7f2e6', '#b98a6a'];
    for (let i = 0; i < 1100; i++) {
      const x = rnd.next() * S;
      const y = rnd.next() * S;
      const r = 2 + rnd.next() * 6;
      const pts = [];
      const n = 5 + rnd.int(0, 2);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + rnd.next() * 0.6;
        pts.push([Math.cos(a) * r * (0.6 + rnd.next() * 0.6), Math.sin(a) * r * (0.6 + rnd.next() * 0.6)]);
      }
      g.fillStyle = rnd.pick(palette);
      wrapDraw(S, x, y, r * 1.3, (px, py) => {
        g.beginPath();
        pts.forEach((p, k) => (k ? g.lineTo(px + p[0], py + p[1]) : g.moveTo(px + p[0], py + p[1])));
        g.closePath();
        g.fill();
      });
    }
  }),

  // паркет «ёлочкой»: доска 2 × 1 клетки, решётка повторов (1,1) и (2,−2)
  herringbone: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('herringbone');
    const cell = 32;
    g.fillStyle = '#6b4a2e';
    g.fillRect(0, 0, S, S);
    const plank = (x, y, w, h) => {
      const base = 118 + rnd.int(-14, 14);
      g.fillStyle = `rgb(${base + 42}, ${base + 14}, ${base - 22})`;
      g.fillRect(x + 1, y + 1, w - 2, h - 2);
      g.strokeStyle = 'rgba(70, 40, 15, 0.16)';
      g.lineWidth = 1;
      const long = w > h;
      for (let k = 0; k < 4; k++) {
        const o = 4 + rnd.next() * ((long ? h : w) - 8);
        g.beginPath();
        if (long) { g.moveTo(x + 2, y + o); g.lineTo(x + w - 2, y + o + (rnd.next() - 0.5) * 3); } else { g.moveTo(x + o, y + 2); g.lineTo(x + o + (rnd.next() - 0.5) * 3, y + h - 2); }
        g.stroke();
      }
      g.fillStyle = 'rgba(255, 235, 200, 0.10)';
      g.fillRect(x + 1, y + 1, w - 2, 3);
      g.strokeStyle = 'rgba(40, 22, 8, 0.55)';
      g.lineWidth = 1;
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    };
    const n = S / cell;
    for (let m = -n; m <= n; m++) {
      for (let k = -n; k <= n; k++) {
        const bx = m + 2 * k;
        const by = m - 2 * k;
        if (bx < -3 || bx > n + 1 || by < -3 || by > n + 1) continue;
        plank(bx * cell, by * cell, cell * 2, cell);
        plank((bx + 2) * cell, (by - 1) * cell, cell, cell * 2);
      }
    }
  }),

  // белый мрамор с серыми прожилками
  marble: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('marble');
    g.fillStyle = '#f1efea';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      let x = rnd.next() * S;
      let y = rnd.next() * S;
      let a = rnd.next() * Math.PI * 2;
      g.strokeStyle = `rgba(${95 + rnd.int(0, 40)}, ${100 + rnd.int(0, 40)}, ${112 + rnd.int(0, 30)}, ${0.12 + rnd.next() * 0.3})`;
      g.lineWidth = 0.5 + rnd.next() * 2.2;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 40; k++) {
        a += (rnd.next() - 0.5) * 0.9;
        x += Math.cos(a) * 9;
        y += Math.sin(a) * 9;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(180, 185, 195, 0.05)';
    for (let i = 0; i < 40; i++) {
      const x = rnd.next() * S;
      const y = rnd.next() * S;
      g.beginPath();
      g.arc(x, y, 20 + rnd.next() * 50, 0, Math.PI * 2);
      g.fill();
    }
  }),
  // рустованный камень цоколя: ряды тёсаных блоков
  rustic: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('rustic');
    const rows = 8;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(r % 2) * 64;
      while (x < S) {
        const bw = 110 + rnd.int(0, 60);
        const v = 200 + rnd.int(-14, 10);
        g.fillStyle = `rgb(${v}, ${v - 6}, ${v - 20})`;
        g.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(x + 2, r * rh + 2, bw - 4, 4);
        g.fillStyle = 'rgba(60,45,30,0.5)';
        g.fillRect(x, r * rh, bw, 2);
        g.fillRect(x, r * rh, 2, rh);
        x += bw;
      }
    }
  }),

  // мостовая площади: серая трахитовая плитка, белые каменные полосы
  paving: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('paving');
    g.fillStyle = '#948f87';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const v = 120 + rnd.int(-18, 18);
      g.fillStyle = `rgba(${v}, ${v - 3}, ${v - 9}, 0.35)`;
      g.fillRect(rnd.next() * S, rnd.next() * S, 4 + rnd.int(0, 9), 3 + rnd.int(0, 6));
    }
    g.strokeStyle = '#e9e5db';
    g.lineWidth = 7;
    for (let k = -2; k <= 2; k++) {
      g.beginPath(); g.moveTo(k * S / 2, 0); g.lineTo(k * S / 2 + S, S); g.stroke();
      g.beginPath(); g.moveTo(k * S / 2 + S, 0); g.lineTo(k * S / 2, S); g.stroke();
    }
  }),

  // вода лагуны
  water: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('water');
    g.fillStyle = '#4e8d98';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 520; i++) {
      g.fillStyle = `rgba(${rnd.chance(0.5) ? '255,255,255' : '20,60,80'},${0.05 + rnd.next() * 0.09})`;
      const w = 14 + rnd.next() * 50;
      const x = rnd.next() * S;
      const y = rnd.next() * S;
      wrapDraw(S, x, y, w, (px, py) => g.fillRect(px, py, w, 2));
    }
  }),
};

// stucco veneziano: пятнистая лощёная штукатурка заданного цвета
function stucco(color) {
  return canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('stucco' + color);
    g.fillStyle = color;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 170; i++) {
      const x = rnd.next() * S;
      const y = rnd.next() * S;
      const r = 24 + rnd.next() * 80;
      const light = rnd.chance(0.5);
      const a = 0.02 + rnd.next() * 0.05;
      wrapDraw(S, x, y, r, (px, py) => {
        const grad = g.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, light ? `rgba(255, 255, 255, ${a})` : `rgba(0, 0, 0, ${a})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = grad;
        g.fillRect(px - r, py - r, r * 2, r * 2);
      });
    }
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = rnd.chance(0.5) ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)';
      g.fillRect(rnd.next() * S, rnd.next() * S, 2, 2);
    }
  });
}

export const WALL_COLORS = {
  rosso: '#9c3b33', // rosso veneziano
  ocra: '#d3a24a',
  verde: '#7e9f8a', // verde acqua
  celeste: '#9bb8c9',
  crema: '#efe5d1',
  rosa: '#dc9c8b', // фасадная штукатурка
  salvia: '#aab595',
};

export function texture(name) {
  if (!cache.has('tex:' + name)) {
    cache.set('tex:' + name, name.startsWith('stucco:') ? stucco(WALL_COLORS[name.slice(7)]) : MAKERS[name]());
  }
  return cache.get('tex:' + name);
}

function shared(m) {
  m.userData.shared = true;
  return m;
}

export function material(key) {
  if (cache.has('mat:' + key)) return cache.get('mat:' + key);
  let m;
  if (key.startsWith('wall:')) m = new THREE.MeshStandardMaterial({ map: texture('stucco:' + key.slice(5)), roughness: 0.55 });
  else if (key === 'terrazzo') m = new THREE.MeshStandardMaterial({ map: texture('terrazzo'), roughness: 0.35 });
  else if (key === 'herringbone') m = new THREE.MeshStandardMaterial({ map: texture('herringbone'), roughness: 0.5 });
  else if (key === 'marble') m = new THREE.MeshStandardMaterial({ map: texture('marble'), roughness: 0.2 });
  else if (key === 'rustic') m = new THREE.MeshStandardMaterial({ map: texture('rustic'), roughness: 0.85 });
  else if (key === 'paving') m = new THREE.MeshStandardMaterial({ map: texture('paving'), roughness: 0.9 });
  else if (key === 'water') m = new THREE.MeshStandardMaterial({ map: texture('water'), roughness: 0.18, metalness: 0.1 });
  else if (key === 'stone') m = new THREE.MeshStandardMaterial({ color: 0xf1ebdf, roughness: 0.7 });
  else if (key === 'plaster') m = new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.9 });
  else if (key === 'wood') m = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.55 });
  else if (key === 'doorLeaf') m = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.5 });
  else if (key === 'brass') m = new THREE.MeshStandardMaterial({ color: 0xb8903f, roughness: 0.3, metalness: 0.8 });
  else if (key === 'glass') {
    m = new THREE.MeshStandardMaterial({
      color: 0xbfe0ee, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    });
  } else throw new Error('нет материала ' + key);
  cache.set('mat:' + key, shared(m));
  return m;
}

// Масштабировать UV (0..1 → метры), чтобы плитка текстуры имела настоящий размер
export function scaleUV(geometry, su, sv) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geometry;
}

// ---------- Стрельчатые арки и проёмы ----------
// Контур арки в метрах: низ y0, центр cx, ширина w, высота h, где начинается изгиб spring
export function archContour(target, cx, y0, w, h, spring) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const rise = h - spring;
  target.moveTo(x0, y0);
  target.lineTo(x0, y0 + spring);
  target.bezierCurveTo(x0, y0 + spring + rise * 0.55, cx - w * 0.16, y0 + h - rise * 0.22, cx, y0 + h);
  target.bezierCurveTo(cx + w * 0.16, y0 + h - rise * 0.22, x1, y0 + spring + rise * 0.55, x1, y0 + spring);
  target.lineTo(x1, y0);
  target.closePath();
  return target;
}

function rectContour(target, x0, y0, w, h) {
  target.moveTo(x0, y0);
  target.lineTo(x0 + w, y0);
  target.lineTo(x0 + w, y0 + h);
  target.lineTo(x0, y0 + h);
  target.closePath();
  return target;
}

// Дуга-вырез (без moveTo): из точки (x0, 0) до (x1, 0) через стрельчатый свод
function archNotch(shape, cx, w, h, spring) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const rise = h - spring;
  shape.lineTo(x0, spring);
  shape.bezierCurveTo(x0, spring + rise * 0.55, cx - w * 0.16, h - rise * 0.22, cx, h);
  shape.bezierCurveTo(cx + w * 0.16, h - rise * 0.22, x1, spring + rise * 0.55, x1, spring);
  shape.lineTo(x1, 0);
}

// Контур точек замкнутой фигуры без повторяющейся последней точки
export const pts = (contour) => {
  const p = contour.getPoints(24);
  if (p.length > 1 && p[0].distanceTo(p[p.length - 1]) < 1e-9) p.pop();
  return p;
};

// Проём в стене. u — координата центра вдоль стены (см от начала куска стены).
// Проёмы от пола (двери, арки) вырезаются из контура стены (notch), окна — отверстия (holes).
// frame — контур рамы: { outer, holes } для окон или { u: [точки] } для проёмов от пола. Всё в метрах.
export function openingGeometry(op, u) {
  const cx = u * M;
  const w = op.w * M;
  const out = { kind: op.kind, span: [cx - w / 2, cx + w / 2], notch: null, holes: [], frame: null, glass: null };

  if (op.kind === 'door' || op.kind === 'entrance') {
    const h = (op.kind === 'entrance' ? 225 : 212) * M;
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    out.notch = (shape) => { shape.lineTo(x0, h); shape.lineTo(x1, h); shape.lineTo(x1, 0); };
    const q = 0.07;
    out.frame = {
      u: [[x0 - q, 0], [x0 - q, h + q], [x1 + q, h + q], [x1 + q, 0], [x1, 0], [x1, h], [x0, h], [x0, 0]]
        .map(([x, y]) => new THREE.Vector2(x, y)),
    };
  } else if (op.kind === 'arch') {
    const h = 2.5;
    out.notch = (shape) => archNotch(shape, cx, w, h, 1.9);
    const outer = pts(archContour(new THREE.Path(), cx, 0, w + 0.2, h + 0.1, 1.9));
    const inner = pts(archContour(new THREE.Path(), cx, 0, w, h, 1.9));
    out.frame = { u: [...outer, ...inner.slice().reverse()] };
    out.span = [cx - w / 2, cx + w / 2];
  } else if (op.kind === 'window') {
    const sill = (op.sill || 90) * M;
    const h = ((op.head || 230) - (op.sill || 90)) * M;
    out.holes.push(archContour(new THREE.Path(), cx, sill, w, h, h * 0.62));
    out.frame = {
      outer: archContour(new THREE.Shape(), cx, sill - 0.07, w + 0.2, h + 0.14, h * 0.62),
      holes: out.holes,
    };
    out.glass = { cx, y0: sill, w, h };
  } else if (op.kind === 'polifora') {
    // три стрельчатых окна под одной рамой; среднее выше боковых
    const sill = (op.sill || 90) * M;
    const col = 0.14;
    const a = (w - 2 * col) / 3;
    const hs = ((op.head || 230) - (op.sill || 90)) * M;
    const hm = hs + 0.2;
    out.holes.push(archContour(new THREE.Path(), cx - a - col, sill, a, hs, hs * 0.58));
    out.holes.push(archContour(new THREE.Path(), cx, sill, a, hm, hm * 0.62));
    out.holes.push(archContour(new THREE.Path(), cx + a + col, sill, a, hs, hs * 0.58));
    out.frame = {
      outer: archContour(new THREE.Shape(), cx, sill - 0.07, w + 0.2, hm + 0.14, hm * 0.84),
      holes: out.holes,
    };
    out.glass = { cx, y0: sill, w, h: hm };
  }
  return out;
}

// Участок стены: плита с вырезами и отверстиями. len, H — метры, depth — толщина в метрах.
// ops — результаты openingGeometry, упорядоченные по положению.
export function slabGeometry(len, H, ops, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  const sorted = ops.slice().sort((p, q) => p.span[0] - q.span[0]);
  for (const op of sorted) {
    if (!op.notch) continue;
    shape.lineTo(op.span[0], 0);
    op.notch(shape);
  }
  shape.lineTo(len, 0);
  shape.lineTo(len, H);
  shape.lineTo(0, H);
  shape.closePath();
  for (const op of sorted) shape.holes.push(...op.holes);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
}

// Обрамление проёма: каменная рама
export function frameGeometry(frame, depth) {
  let shape;
  if (frame.u) {
    shape = new THREE.Shape(frame.u);
  } else {
    shape = new THREE.Shape(pts(frame.outer));
    shape.holes.push(...frame.holes.map((h) => new THREE.Path(pts(h))));
  }
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
}

// Положить плиту/раму на стену. axis 'x' — стена идёт вдоль x плана, 'y' — вдоль y.
// from — начало вдоль стены (см), side0 — минимальная плановая координата поперёк (см), depth — толщина (см)
export function placeOnWall(mesh, axis, from, side0, depth) {
  if (axis === 'x') {
    mesh.position.set(from * M, 0, side0 * M);
  } else {
    mesh.rotation.y = -Math.PI / 2; // локальный +x → вдоль плана y, локальный +z → к −x
    mesh.position.set((side0 + depth) * M, 0, from * M);
  }
  return mesh;
}

// ---------- Люстра из муранского стекла ----------
export function chandelier(ceilingM) {
  const g = new THREE.Group();
  const brass = material('brass');
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 8), brass);
  stem.position.y = -0.25;
  g.add(stem);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), brass);
  g.add(canopy);
  const colors = [0xd23f4f, 0x2aa7a0, 0xf3b23a, 0xfaf3e6, 0x3b78c4, 0xd23f4f];
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 8, 40), brass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.5;
  g.add(ring);
  colors.forEach((color, i) => {
    const a = (i / colors.length) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), brass);
    arm.position.set(Math.cos(a) * 0.15, -0.5, Math.sin(a) * 0.15);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -a;
    g.add(arm);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 12),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.15, transparent: true, opacity: 0.88 })
    );
    bulb.position.set(Math.cos(a) * 0.3, -0.46, Math.sin(a) * 0.3);
    g.add(bulb);
    const drop = new THREE.Mesh(
      new THREE.ConeGeometry(0.035, 0.12, 10),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.15 })
    );
    drop.position.set(Math.cos(a) * 0.3, -0.62, Math.sin(a) * 0.3);
    drop.rotation.x = Math.PI;
    g.add(drop);
  });
  g.position.y = ceilingM;
  return g;
}

// ---------- Небо и лагуна за окнами ----------
// Огромная сфера с панорамой: небо, силуэт города с куполами и кампанилой, вода.
export function skyDome(elevationM) {
  if (!cache.has('sky')) {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const g = c.getContext('2d');
    const rnd = window.RNG.create('sky');
    const H = c.height;
    const hz = H / 2;
    const sky = g.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#4f86c6');
    sky.addColorStop(0.7, '#a8cbea');
    sky.addColorStop(1, '#f6e8d2');
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, hz);
    for (let i = 0; i < 26; i++) {
      const x = rnd.next() * c.width;
      const y = 60 + rnd.next() * (hz - 200);
      for (let k = 0; k < 6; k++) {
        const r = 24 + rnd.next() * 40;
        const grad = g.createRadialGradient(x + k * 30, y + rnd.next() * 14, 0, x + k * 30, y, r);
        grad.addColorStop(0, 'rgba(255,255,255,0.55)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(x + k * 30 - r, y - r, r * 2, r * 2);
      }
    }
    // силуэт: низкая застройка, купола, колокольни
    g.fillStyle = 'rgba(122, 130, 148, 0.92)';
    let x = 0;
    while (x < c.width) {
      const w = 8 + rnd.next() * 26;
      const h = 8 + rnd.next() * 20;
      g.fillRect(x, hz - h, w, h);
      x += w;
    }
    const landmarks = [
      () => { // кампанила: высокая башня с пирамидой
        const px = rnd.next() * c.width;
        g.fillRect(px, hz - 120, 14, 120);
        g.beginPath(); g.moveTo(px - 3, hz - 120); g.lineTo(px + 7, hz - 150); g.lineTo(px + 17, hz - 120); g.fill();
      },
      () => { // купол
        const px = rnd.next() * c.width;
        const r = 26 + rnd.next() * 20;
        g.beginPath(); g.arc(px, hz - 28, r, Math.PI, 0); g.fill();
        g.fillRect(px - r, hz - 28, r * 2, 28);
        g.fillRect(px - 2, hz - 28 - r - 14, 4, 14);
      },
    ];
    for (let i = 0; i < 9; i++) landmarks[i % 2]();
    const sea = g.createLinearGradient(0, hz, 0, H);
    sea.addColorStop(0, '#b3d2d6');
    sea.addColorStop(0.15, '#7fb0b8');
    sea.addColorStop(1, '#2f6a76');
    g.fillStyle = sea;
    g.fillRect(0, hz, c.width, hz);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(255,255,255,${0.04 + rnd.next() * 0.1})`;
      const yy = hz + 4 + Math.pow(rnd.next(), 2) * (hz - 8);
      g.fillRect(rnd.next() * c.width, yy, 10 + rnd.next() * 40, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    cache.set('sky', tex);
  }
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(400, 48, 24),
    new THREE.MeshBasicMaterial({ map: cache.get('sky'), side: THREE.BackSide, depthWrite: false, fog: false })
  );
  mesh.material.userData.shared = true;
  mesh.geometry.userData.shared = false;
  mesh.position.y = -elevationM; // горизонт ниже окон
  mesh.renderOrder = -10;
  return mesh;
}
