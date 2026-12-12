// Мебель и сантехника: модели собираются из кусочков (коробки, цилиндры, скруглённые блоки)
// с настоящими материалами: дерево, ткань, кожа, керамика, сталь, мрамор. Кусочки одного
// материала склеиваются в одну сетку, поэтому квартира с десятками предметов остаётся лёгкой.
// Начало координат — центр основания предмета, «перёд» — к +z, размеры w × h × l берутся из предмета.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fm } from './materials.js';

const hashStr = (s) => {
  let h = 7;
  for (let i = 0; i < String(s).length; i++) h = (h * 31 + String(s).charCodeAt(i)) >>> 0;
  return h;
};

// Набор деталей по материалам → группа сеток
export class Asm {
  constructor() {
    this.parts = new Map();
  }

  put(key, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    );
    geo.applyMatrix4(m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    return this;
  }

  box(key, w, h, d, x, y, z, ry = 0) { return this.put(key, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0); }
  rbox(key, w, h, d, r, x, y, z, rx = 0, ry = 0, rz = 0) {
    return this.put(key, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)), x, y, z, rx, ry, rz);
  }
  cyl(key, rt, rb, h, x, y, z, rx = 0, rz = 0, seg = 16) { return this.put(key, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, 0, rz); }
  sph(key, r, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.SphereGeometry(r, 18, 12);
    g.scale(sx, sy, sz);
    return this.put(key, g, x, y, z, rx, ry, rz);
  }

  build(shadows = true, resolve = fm) {
    const group = new THREE.Group();
    for (const [key, list] of this.parts) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      const mesh = new THREE.Mesh(geo, resolve(key));
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

const roundedRect = (w, h, r) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
};

// Современная палитра: серые и песочные ткани, акценты — циан, латунь, сланец; светлое дерево
const SOFA = ['#8d9196', '#5f666e', '#c9c2b6', '#3c4148', '#a8a39a', '#6e7b82', '#2e3338'];
const ACCENT = ['#1fa2b6', '#c9a46a', '#5f7a86', '#d9d4cc', '#3c4148', '#8aa1a8'];
const LINEN = ['#f4f4f2', '#eceff2', '#e9e6e1'];
const WOODS = ['oak', 'ash', 'white'];
const KITCHEN = ['#f2f2f0', '#2b3038', '#d6d3cd', '#8c949b', '#e7e4de'];

const pick = (list, h, salt = 0) => list[(h + salt * 13) % list.length];

// ---------- Построители ----------
const BUILD = {
  bed(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(WOODS, h)}`;
    const linen = `fabric:${pick(LINEN, h, 1)}`;
    const accent = `fabric:${pick(ACCENT, h, 2)}`;
    const head = h % 2 ? `velvet:${pick(SOFA, h, 3)}` : `leather:${pick(['#3a3d42', '#7b746a', '#c9c2b6'], h, 3)}`;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.box(wood, 0.07, 0.14, 0.07, sx * (W / 2 - 0.06), 0.07, sz * (D / 2 - 0.06));
    a.box(wood, W, 0.12, D, 0, 0.2, 0);
    a.rbox(linen, W - 0.06, H - 0.26, D - 0.08, 0.05, 0, 0.26 + (H - 0.26) / 2, 0.01);
    // одеяло с отогнутым краем и подушки
    const dl = D * 0.62;
    a.rbox(accent, W - 0.02, 0.1, dl, 0.04, 0, H + 0.035, D / 2 - dl / 2 - 0.02);
    a.rbox(linen, W - 0.02, 0.105, 0.3, 0.04, 0, H + 0.04, D / 2 - dl - 0.02 + 0.12);
    const pw = W > 1.5 ? 2 : 1;
    for (let i = 0; i < pw; i++) {
      const x = pw === 1 ? 0 : (i ? 1 : -1) * W * 0.25;
      a.rbox(linen, Math.min(0.62, W / pw - 0.1), 0.15, 0.38, 0.07, x, H + 0.1, -D / 2 + 0.34, -0.18);
      a.rbox(accent, 0.38, 0.28, 0.12, 0.05, x * 0.8, H + 0.13, -D / 2 + 0.58, -0.55, 0.15 * (i ? 1 : -1));
    }
    // мягкое изголовье с капитоне
    a.rbox(head, W + 0.1, 0.98, 0.1, 0.04, 0, 0.62, -D / 2 - 0.02);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      a.sph('chrome', 0.014, -W * 0.38 + (c / 5) * W * 0.76, 0.55 + r * 0.17, -D / 2 + 0.035);
    }
    a.box(wood, W + 0.12, 0.05, 0.12, 0, 1.13, -D / 2 - 0.02);
    return a.build();
  },

  bedside(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(['white', 'walnut', 'ash'], h)}`;
    a.box('black', W - 0.03, 0.06, D - 0.04, 0, 0.03, 0);
    a.box(wood, W, H - 0.06, D, 0, 0.06 + (H - 0.06) / 2, 0);
    const dh = (H - 0.14) / 2;
    for (let i = 0; i < 2; i++) {
      const y = 0.09 + dh / 2 + i * (dh + 0.02);
      a.box('wood:' + (wood.endsWith('white') ? 'white' : 'oak'), W - 0.05, dh, 0.02, 0, y + 0.02, D / 2 + 0.005);
      a.sph('chrome', 0.016, 0, y + 0.02, D / 2 + 0.03);
    }
    a.box(`stone:${'#e9e4da'}`, W + 0.02, 0.025, D + 0.02, 0, H + 0.0125, 0);
    // настольная лампа
    a.cyl('chrome', 0.07, 0.08, 0.03, 0, H + 0.04, -0.03);
    a.cyl('chrome', 0.012, 0.012, 0.26, 0, H + 0.17, -0.03);
    a.cyl('shade', 0.1, 0.15, 0.2, 0, H + 0.38, -0.03, 0, 0, 24);
    return a.build();
  },

  wardrobe(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(['white', 'walnut', 'ash', 'oak'], h)}`;
    a.box('black', W - 0.04, 0.08, D - 0.06, 0, 0.04, 0);
    a.box(wood, W, H - 0.16, D - 0.03, 0, 0.08 + (H - 0.16) / 2, -0.015);
    const n = Math.max(2, Math.round(W / 0.55));
    const dw = W / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + dw * (i + 0.5);
      a.box(wood, dw - 0.012, H - 0.22, 0.025, x, 0.08 + (H - 0.22) / 2 + 0.03, D / 2 - 0.01);
      a.box('black', dw - 0.012 - 0.12, H - 0.22 - 0.18, 0.003, x, 0.08 + (H - 0.22) / 2 + 0.03, D / 2 + 0.0035);
      const side = i % 2 ? -1 : 1;
      a.cyl('chrome', 0.008, 0.008, 0.28, x + side * (dw / 2 - 0.045), H * 0.5, D / 2 + 0.03);
    }
    a.box(wood, W + 0.04, 0.09, D + 0.03, 0, H - 0.045, 0.0);
    a.box(wood, W + 0.07, 0.03, D + 0.05, 0, H - 0.01, 0.005);
    return a.build();
  },

  dresser(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(['walnut', 'oak', 'white'], h, 1)}`;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.cyl('chrome', 0.022, 0.016, 0.1, sx * (W / 2 - 0.07), 0.05, sz * (D / 2 - 0.06));
    a.box(wood, W, H - 0.13, D, 0, 0.1 + (H - 0.13) / 2, 0);
    const rows = 3;
    const rh = (H - 0.2) / rows;
    for (let r = 0; r < rows; r++) {
      const y = 0.12 + rh * (r + 0.5);
      a.box(wood, W - 0.05, rh - 0.015, 0.02, 0, y, D / 2 + 0.005);
      a.cyl('chrome', 0.009, 0.009, 0.14, 0, y, D / 2 + 0.04, 0, Math.PI / 2);
    }
    a.box(`stone:#d9d2c3`, W + 0.04, 0.03, D + 0.03, 0, H - 0.015, 0);
    return a.build();
  },

  sofa(W, H, D, h) {
    const a = new Asm();
    const fab = h % 3 ? `velvet:${pick(SOFA, h)}` : `leather:${pick(['#5a4636', '#2f2b2a', '#8a6a4a'], h)}`;
    const acc = `fabric:${pick(ACCENT, h, 1)}`;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.cyl('chrome', 0.02, 0.014, 0.11, sx * (W / 2 - 0.08), 0.055, sz * (D / 2 - 0.08));
    a.rbox(fab, W, 0.2, D, 0.04, 0, 0.21, 0);
    const n = Math.max(2, Math.round((W - 0.36) / 0.62));
    const cw = (W - 0.36) / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + 0.18 + cw * (i + 0.5);
      a.rbox(fab, cw - 0.012, 0.17, D * 0.66, 0.06, x, 0.39, D / 2 - D * 0.33 - 0.03);
      a.rbox(fab, cw - 0.02, H * 0.52, 0.17, 0.07, x, 0.55 + H * 0.2, -D / 2 + 0.28, -0.16);
    }
    a.rbox(fab, W, H * 0.62, 0.18, 0.05, 0, 0.28 + H * 0.3, -D / 2 + 0.09);
    for (const sx of [-1, 1]) a.rbox(fab, 0.18, H * 0.6, D, 0.07, sx * (W / 2 - 0.09), 0.2 + H * 0.3, 0);
    a.rbox(acc, 0.42, 0.42, 0.13, 0.06, -W / 2 + 0.4, 0.62, -D / 2 + 0.38, -0.3, 0.3);
    a.rbox(acc, 0.42, 0.42, 0.13, 0.06, W / 2 - 0.4, 0.62, -D / 2 + 0.38, -0.3, -0.3);
    return a.build();
  },

  armchair(W, H, D, h) {
    const a = new Asm();
    const fab = `velvet:${pick(SOFA, h, 2)}`;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.cyl('chrome', 0.02, 0.014, 0.11, sx * (W / 2 - 0.08), 0.055, sz * (D / 2 - 0.08));
    a.rbox(fab, W, 0.2, D, 0.04, 0, 0.21, 0);
    a.rbox(fab, W - 0.3, 0.17, D * 0.65, 0.06, 0, 0.39, D * 0.15);
    a.rbox(fab, W - 0.02, H * 0.7, 0.18, 0.07, 0, 0.3 + H * 0.35, -D / 2 + 0.1, -0.08);
    for (const sx of [-1, 1]) a.rbox(fab, 0.15, H * 0.5, D, 0.06, sx * (W / 2 - 0.075), 0.25 + H * 0.25, 0);
    return a.build();
  },

  table(W, H, D, h) {
    const a = new Asm();
    const top = h % 2 ? `wood:${pick(WOODS, h)}` : 'stone:#efeae0';
    if (H < 0.6) { // журнальный столик: столешница, полка, латунные ножки
      a.rbox(top, W, 0.04, D, 0.015, 0, H - 0.02, 0);
      a.rbox(`wood:${pick(WOODS, h, 1)}`, W - 0.12, 0.025, D - 0.1, 0.01, 0, 0.14, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.cyl('chrome', 0.016, 0.016, H - 0.04, sx * (W / 2 - 0.06), (H - 0.04) / 2, sz * (D / 2 - 0.06));
    } else if (h % 3 === 0) { // обеденный на пьедестале
      a.rbox(top, W, 0.045, D, 0.02, 0, H - 0.0225, 0);
      a.cyl(`wood:${pick(WOODS, h, 2)}`, 0.07, 0.09, H - 0.05, 0, (H - 0.05) / 2, 0);
      a.cyl(`wood:${pick(WOODS, h, 2)}`, 0.28, 0.3, 0.04, 0, 0.02, 0);
    } else { // обеденный на четырёх ножках
      a.rbox(top, W, 0.04, D, 0.015, 0, H - 0.02, 0);
      a.box(`wood:${pick(WOODS, h, 1)}`, W - 0.14, 0.07, D - 0.14, 0, H - 0.075, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.box(`wood:${pick(WOODS, h, 1)}`, 0.06, H - 0.04, 0.06, sx * (W / 2 - 0.07), (H - 0.04) / 2, sz * (D / 2 - 0.07));
    }
    return a.build();
  },

  chair(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(WOODS, h)}`;
    const seat = `fabric:${pick(SOFA, h, 4)}`;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.box(wood, 0.035, 0.44, 0.035, sx * (W / 2 - 0.03), 0.22, sz * (D / 2 - 0.03));
    a.rbox(seat, W, 0.06, D, 0.02, 0, 0.47, 0);
    for (const sx of [-1, 1]) a.box(wood, 0.035, H - 0.44, 0.035, sx * (W / 2 - 0.03), 0.44 + (H - 0.44) / 2, -D / 2 + 0.03, 0);
    a.rbox(seat, W - 0.06, 0.28, 0.045, 0.02, 0, H - 0.22, -D / 2 + 0.03, -0.1);
    a.box(wood, W - 0.02, 0.05, 0.04, 0, H - 0.04, -D / 2 + 0.03);
    return a.build();
  },

  shelf(W, H, D, h) {
    const a = new Asm();
    const wood = `wood:${pick(['walnut', 'oak', 'white'], h, 2)}`;
    for (const sx of [-1, 1]) a.box(wood, 0.03, H, D, sx * (W / 2 - 0.015), H / 2, 0);
    a.box(wood, W, 0.03, D, 0, H - 0.015, 0);
    a.box(wood, W, 0.07, D, 0, 0.035, 0);
    a.box(wood, W - 0.04, H, 0.012, 0, H / 2, -D / 2 + 0.006);
    const levels = 5;
    const books = ['#8e2f2b', '#2f5a4a', '#2c4a7a', '#b9975b', '#5b3b6a', '#a8553a', '#d8cfb8', '#333'];
    let seed = h;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 1; i <= levels; i++) {
      const y = 0.07 + ((H - 0.1) / levels) * i;
      if (i < levels) a.box(wood, W - 0.06, 0.022, D - 0.02, 0, y, 0);
      const base = i === levels ? H - 0.03 : y;
      let x = -W / 2 + 0.05;
      const maxX = W / 2 - 0.05;
      const free = (H - 0.1) / levels - 0.05;
      while (x < maxX - 0.03 && rnd() > 0.1) {
        const bw = 0.025 + rnd() * 0.03;
        const bh = Math.min(free, 0.17 + rnd() * 0.13);
        if (x + bw > maxX) break;
        a.box(`plain:${books[Math.floor(rnd() * books.length)]}`, bw, bh, D - 0.08, x + bw / 2, base + 0.011 + bh / 2 - (i === levels ? 0.0 : 0), 0.01);
        x += bw + 0.002;
        if (rnd() < 0.06) x += 0.12; // просвет
      }
    }
    return a.build();
  },

  bathtub(W, H, D) {
    const a = new Asm();
    const r = Math.min(0.2, D / 2.2);
    const outer = roundedRect(W, D, r);
    const inner = roundedRect(W - 0.14, D - 0.14, r * 0.7);
    const shell = new THREE.Shape(outer.getPoints(14));
    shell.holes.push(new THREE.Path(inner.getPoints(14).reverse()));
    const wallGeo = new THREE.ExtrudeGeometry(shell, { depth: H, bevelEnabled: false });
    wallGeo.rotateX(-Math.PI / 2);
    a.put('ceramic', wallGeo);
    const floorGeo = new THREE.ExtrudeGeometry(new THREE.Shape(outer.getPoints(14)), { depth: 0.12, bevelEnabled: false });
    floorGeo.rotateX(-Math.PI / 2);
    a.put('ceramic', floorGeo);
    // внутри чуть светлее: серый «слив»
    a.cyl('chrome', 0.03, 0.03, 0.004, -W / 2 + 0.3, 0.123, 0);
    // смеситель на дальнем краю
    a.cyl('chrome', 0.018, 0.018, 0.2, W / 2 - 0.12, H + 0.1, -D / 2 + 0.07);
    a.cyl('chrome', 0.014, 0.014, 0.17, W / 2 - 0.12 - 0.07, H + 0.2, -D / 2 + 0.07, 0, Math.PI / 2);
    a.cyl('chrome', 0.03, 0.03, 0.05, W / 2 - 0.2, H + 0.04, -D / 2 + 0.07);
    return a.build();
  },

  toilet(W, H, D) {
    const a = new Asm();
    a.sph('ceramic', 0.2, 0, 0.27, 0.07, W / 0.4 * 1.0, 0.95, (D - 0.2) / 0.4);
    a.cyl('ceramic', 0.13, 0.17, 0.2, 0, 0.1, -0.02);
    a.rbox('ceramic', W - 0.02, 0.42, 0.2, 0.05, 0, 0.55, -D / 2 + 0.1);
    const ring = new THREE.TorusGeometry(0.17, 0.028, 10, 28);
    ring.rotateX(Math.PI / 2);
    ring.scale(W / 0.4 * 0.95, 1, (D - 0.18) / 0.34);
    a.put('wood:white', ring, 0, 0.43, 0.08);
    a.cyl('wood:white', 0.16, 0.16, 0.025, 0, 0.455, 0.07, 0, 0, 22);
    a.cyl('chrome', 0.03, 0.03, 0.02, 0, 0.77, -D / 2 + 0.1);
    return a.build();
  },

  vanity(W, H, D, h) {
    const a = new Asm();
    const body = `wood:${pick(['white', 'walnut', 'ash'], h)}`;
    a.box('black', W - 0.04, 0.06, D - 0.04, 0, 0.03, 0);
    a.box(body, W, H - 0.1, D, 0, 0.06 + (H - 0.1) / 2, 0);
    const n = W > 0.7 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + (W / n) * (i + 0.5);
      a.box(body, W / n - 0.02, H - 0.16, 0.02, x, 0.08 + (H - 0.16) / 2, D / 2 + 0.005);
      a.cyl('chrome', 0.008, 0.008, 0.12, x + (i ? -1 : 1) * (W / n / 2 - 0.06), H * 0.7, D / 2 + 0.035, 0, Math.PI / 2);
    }
    a.box('stone:#f1efea', W + 0.02, 0.03, D + 0.02, 0, H - 0.015, 0);
    a.sph('ceramic', 0.17, 0, H + 0.005, 0.03, Math.min(1.2, W / 0.35 * 0.7), 0.18, 0.85);
    a.cyl('chrome', 0.012, 0.012, 0.22, 0, H + 0.11, -D / 2 + 0.07);
    a.cyl('chrome', 0.01, 0.01, 0.12, 0, H + 0.21, -D / 2 + 0.13, Math.PI / 2, 0);
    // зеркало на стене над умывальником
    a.box('black', W * 0.86, 0.96, 0.02, 0, H + 0.74, -D / 2 + 0.012);
    a.box('mirror', W * 0.86 - 0.05, 0.91, 0.006, 0, H + 0.74, -D / 2 + 0.024);
    return a.build();
  },

  kitchenset(W, H, D, h) {
    const a = new Asm();
    const fronts = `gloss:${pick(KITCHEN, h)}`;
    const handle = h % 2 ? 'black' : 'chrome';
    a.box('black', W - 0.04, 0.1, D - 0.07, 0, 0.05, -0.01);
    a.box('wood:white', W, H - 0.14, D - 0.02, 0, 0.1 + (H - 0.14) / 2, -0.01);
    const n = Math.max(1, Math.round(W / 0.6));
    const cw = W / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + cw * (i + 0.5);
      a.box(fronts, cw - 0.012, H - 0.16, 0.02, x, 0.1 + (H - 0.16) / 2 + 0.005, D / 2 - 0.01);
      a.cyl(handle, 0.007, 0.007, 0.14, x, H - 0.1, D / 2 + 0.03, 0, Math.PI / 2);
    }
    a.box('stone:#4a4642', W + 0.02, 0.04, D + 0.03, 0, H - 0.02, 0.0);
    // мойка и смеситель
    const sx = -W / 2 + Math.min(0.5, W * 0.28);
    a.box('steel', 0.52, 0.012, 0.4, sx, H + 0.001, 0.02);
    a.box('black', 0.46, 0.014, 0.34, sx, H + 0.003, 0.02);
    a.cyl('chrome', 0.014, 0.014, 0.28, sx, H + 0.14, -D / 2 + 0.07);
    a.cyl('chrome', 0.011, 0.011, 0.17, sx, H + 0.27, -D / 2 + 0.15, Math.PI / 2, 0);
    // варочная панель
    if (W > 1.4) {
      const hx = W / 2 - Math.min(0.5, W * 0.25);
      a.box('black', 0.58, 0.01, 0.5, hx, H + 0.003, 0.02);
      for (const [dx, dz] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]]) a.cyl('steel', 0.07, 0.07, 0.006, hx + dx, H + 0.01, dz + 0.02, 0, 0, 22);
      // вытяжка
      a.box('steel', 0.62, 0.1, 0.42, hx, 1.62, -D / 2 + 0.22);
      a.box('steel', 0.24, 0.55, 0.22, hx, 2.0, -D / 2 + 0.12);
    }
    // навесные шкафы и фартук из плитки
    if (W > 1.4) {
      const hx = W / 2 - Math.min(0.5, W * 0.25);
      const left = -W / 2;
      const gapL = hx - 0.31;
      const gapR = hx + 0.31;
      const span = (x0, x1) => {
        const w = x1 - x0;
        if (w < 0.25) return;
        a.box('wood:white', w, 0.7, 0.33, (x0 + x1) / 2, 1.78, -D / 2 + 0.17);
        const k = Math.max(1, Math.round(w / 0.55));
        for (let i = 0; i < k; i++) {
          const x = x0 + (w / k) * (i + 0.5);
          a.box(fronts, w / k - 0.012, 0.68, 0.02, x, 1.78, -D / 2 + 0.345);
          a.cyl(handle, 0.006, 0.006, 0.1, x + 0.02, 1.5, -D / 2 + 0.375);
        }
      };
      span(left, gapL);
      span(gapR, W / 2);
    }
    const apron = new THREE.PlaneGeometry(W, 0.6);
    const uv = apron.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W, uv.getY(i) * 0.6);
    a.put('tile:quartz', apron, 0, H + 0.34, -D / 2 + 0.008); // фартук из белого кварца
    return a.build();
  },

  fridge(W, H, D) {
    const a = new Asm();
    a.rbox('steel', W, H, D - 0.02, 0.025, 0, H / 2, -0.01);
    a.box('black', W - 0.01, 0.008, 0.01, 0, H * 0.34, D / 2 - 0.005);
    a.cyl('chrome', 0.011, 0.011, 0.5, -W / 2 + 0.07, H * 0.55, D / 2 + 0.03);
    a.cyl('chrome', 0.011, 0.011, 0.3, -W / 2 + 0.07, H * 0.2, D / 2 + 0.03);
    a.box('black', 0.14, 0.04, 0.006, 0, H * 0.8, D / 2 + 0.002);
    return a.build();
  },

  plant(W, H, D, h) {
    const a = new Asm();
    const pot = Math.min(0.2, W / 2.2);
    a.cyl('terracotta', pot, pot * 0.7, 0.3, 0, 0.15, 0);
    a.cyl('terracotta', pot * 1.08, pot * 1.08, 0.04, 0, 0.3, 0);
    a.cyl('soil', pot * 0.95, pot * 0.95, 0.01, 0, 0.315, 0);
    let seed = h;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 16; i++) {
      const ang = rnd() * Math.PI * 2;
      const lean = 0.25 + rnd() * 0.65;
      const len = (H - 0.3) * (0.45 + rnd() * 0.5);
      const g = new THREE.SphereGeometry(1, 10, 8);
      g.scale(0.07 + rnd() * 0.05, len / 2, 0.012);
      g.translate(0, len / 2, 0);
      g.rotateY(ang);
      g.rotateZ(Math.cos(ang) * lean * 0.6);
      g.rotateX(Math.sin(ang) * lean * 0.6);
      a.put(i % 3 ? 'leaf:#3f7a4a' : 'leaf:#2f6a45', g, 0, 0.33, 0);
    }
    return a.build();
  },

  lamp(W, H) {
    const a = new Asm();
    a.cyl('chrome', 0.15, 0.17, 0.03, 0, 0.015, 0);
    a.cyl('chrome', 0.012, 0.012, H - 0.3, 0, (H - 0.3) / 2 + 0.03, 0);
    a.cyl('shade', 0.13, 0.19, 0.3, 0, H - 0.15, 0, 0, 0, 28);
    return a.build();
  },
};

// Построить предмет мебели или null, если для типа нет модели.
export function buildFurniture(item) {
  const make = BUILD[item.type];
  if (!make) return null;
  const h = hashStr(item.id || item.type);
  return make(item.w / 100, item.h / 100, item.l / 100, h);
}

export const hasFurniture = (type) => !!BUILD[type];
