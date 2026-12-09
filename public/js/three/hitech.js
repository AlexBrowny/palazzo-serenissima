// Хайтек в 3D: процедурные текстуры (светлый дуб, крупноформатный керамогранит, бетон, графит),
// прямоугольные проёмы, панорамные окна от пола до потолка с тонким алюминиевым профилем,
// светодиодные линии, линейные светильники, градиентное небо с днём и ночью.
// API совпадает с прежним venetian.js: material(key), openingGeometry, slabGeometry, skyDome и т. д.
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

// Мелкое зерно поверх заливки: материал не выглядит пластиковым
function grain(g, S, rnd, n, light, dark) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd.chance(0.5) ? light : dark;
    g.fillRect(rnd.next() * S, rnd.next() * S, 1 + rnd.next() * 2, 1 + rnd.next() * 2);
  }
}

// ---------- Текстуры ----------
const MAKERS = {
  // светлый дуб: длинные доски вразбежку (плитка 1,6 м = 8 досок по 20 см)
  oak: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('oak');
    const rows = 8;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd.int(0, S / 2);
      while (x < S) {
        const len = S * (0.55 + rnd.next() * 0.5);
        const v = rnd.int(-10, 10);
        g.fillStyle = `rgb(${212 + v}, ${186 + v}, ${150 + v})`;
        wrapDraw(S, x + len / 2, r * rh + rh / 2, len / 2, (px) => g.fillRect(px - len / 2, r * rh, len, rh));
        g.strokeStyle = 'rgba(120, 84, 48, 0.10)';
        g.lineWidth = 1;
        for (let k = 0; k < 5; k++) { // волокна
          const yy = r * rh + 3 + rnd.next() * (rh - 6);
          g.beginPath();
          g.moveTo(x, yy);
          g.bezierCurveTo(x + len * 0.3, yy + rnd.next() * 3 - 1.5, x + len * 0.7, yy + rnd.next() * 3 - 1.5, x + len, yy);
          g.stroke();
        }
        g.fillStyle = 'rgba(90, 62, 36, 0.35)';
        g.fillRect(x, r * rh, 1.5, rh); // торцевой шов
        x += len;
      }
      g.fillStyle = 'rgba(90, 62, 36, 0.28)';
      g.fillRect(0, r * rh, S, 1); // продольный шов
    }
  }),

  // крупноформатный керамогранит 120 × 60 см, светлый, с тонкими швами
  porcelain: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('porcelain');
    g.fillStyle = '#e7e9ec';
    g.fillRect(0, 0, S, S);
    const tw = S * (1.2 / TILE_M) / 1; // 1,2 м
    const th = S * (0.6 / TILE_M);
    for (let y = 0, row = 0; y < S + th; y += th, row++) {
      for (let x = -(row % 2) * tw / 2; x < S; x += tw) {
        const v = rnd.int(-5, 5);
        g.fillStyle = `rgb(${231 + v}, ${233 + v}, ${236 + v})`;
        g.fillRect(x + 1, y + 1, tw - 2, th - 2);
      }
    }
    grain(g, S, rnd, 3000, 'rgba(255,255,255,0.35)', 'rgba(120,128,140,0.06)');
    g.strokeStyle = 'rgba(150, 156, 166, 0.55)';
    g.lineWidth = 1;
    for (let y = 0, row = 0; y <= S; y += th, row++) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke();
      for (let x = -(row % 2) * tw / 2; x <= S; x += tw) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + th); g.stroke(); }
    }
  }),

  // графитовый камень общих зон: почти чёрный, с редкими светлыми прожилками
  graphite: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('graphite');
    g.fillStyle = '#252c35';
    g.fillRect(0, 0, S, S);
    grain(g, S, rnd, 6000, 'rgba(255,255,255,0.025)', 'rgba(0,0,0,0.08)');
    for (let i = 0; i < 7; i++) {
      let x = rnd.next() * S;
      let y = rnd.next() * S;
      let a = rnd.next() * Math.PI * 2;
      g.strokeStyle = `rgba(190, 205, 220, ${0.05 + rnd.next() * 0.08})`;
      g.lineWidth = 0.6 + rnd.next() * 1.2;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 40; k++) { a += (rnd.next() - 0.5) * 0.7; x += Math.cos(a) * 10; y += Math.sin(a) * 10; g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(0, 0, 0, 0.55)'; // швы плит 80 × 80 см
    g.lineWidth = 1.5;
    for (let k = 0; k <= 2; k++) {
      g.beginPath(); g.moveTo(0, k * S / 2); g.lineTo(S, k * S / 2); g.stroke();
      g.beginPath(); g.moveTo(k * S / 2, 0); g.lineTo(k * S / 2, S); g.stroke();
    }
  }),

  // тёмные деревянные рейки стен общих зон: рейка 4 см, шаг 6 см, между ними чёрный зазор
  slats: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('slats');
    g.fillStyle = '#0c0f13';
    g.fillRect(0, 0, S, S);
    const step = S / (TILE_M / 0.06);
    for (let x = 0; x < S; x += step) {
      const v = rnd.int(-6, 6);
      g.fillStyle = `rgb(${58 + v}, ${45 + v}, ${36 + v})`;
      g.fillRect(x, 0, step * 0.68, S);
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(x, 0, 1, S);
    }
  }),

  // бетонная плитка улиц и площадей 80 × 80 см
  paver: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('paver');
    g.fillStyle = '#d5d8dc';
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += S / 2) {
      for (let x = 0; x < S; x += S / 2) {
        const v = rnd.int(-8, 8);
        g.fillStyle = `rgb(${213 + v}, ${216 + v}, ${220 + v})`;
        g.fillRect(x + 2, y + 2, S / 2 - 4, S / 2 - 4);
      }
    }
    grain(g, S, rnd, 5000, 'rgba(255,255,255,0.25)', 'rgba(60,66,74,0.06)');
  }),

  // архитектурный бетон стен паркинга и цоколя: пятна, следы опалубки и отверстия стяжек
  concrete: () => canvasTexture(512, (g, S) => {
    const rnd = window.RNG.create('concrete');
    g.fillStyle = '#9ea3a8';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) {
      const x = rnd.next() * S;
      const y = rnd.next() * S;
      const r = 20 + rnd.next() * 70;
      wrapDraw(S, x, y, r, (px, py) => {
        const grad = g.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, rnd.chance(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(px - r, py - r, r * 2, r * 2);
      });
    }
    grain(g, S, rnd, 7000, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.06)');
    g.fillStyle = 'rgba(40, 44, 50, 0.35)';
    for (let y = S / 4; y < S; y += S / 2) for (let x = S / 4; x < S; x += S / 2) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(40, 44, 50, 0.18)';
    g.beginPath(); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.stroke();
  }),
};

export function texture(name) {
  if (!cache.has('tex:' + name)) cache.set('tex:' + name, MAKERS[name]());
  return cache.get('tex:' + name);
}

// Палитра краски стен. Ключи прежние (их используют планировки и apartment3d), цвета — современные:
// rosa — графитовые панели фасада, crema — белая краска, остальные — приглушённые акцентные стены.
export const WALL_COLORS = {
  rosso: '#5c6b79', // сланцевый
  ocra: '#cdbfa8', // песочный
  verde: '#93a59b', // шалфей
  celeste: '#a8bccc', // голубовато-серый
  crema: '#f0f0ed', // белая краска
  rosa: '#2a323c', // графитовые панели фасада
  salvia: '#b8c1b5',
};

function shared(m) {
  m.userData.shared = true;
  return m;
}

const std = (o) => new THREE.MeshStandardMaterial(o);

// Ключи материалов. Старые имена (terrazzo, herringbone, marble, brass…) переведены на хайтек:
// terrazzo → керамогранит, herringbone → дуб, marble → графитовый камень, brass → шлифованная сталь,
// rustic → графитовые панели, paving → бетонная плитка, stone → белый композит, plaster → белый потолок.
const MATERIALS = {
  porcelain: () => std({ map: texture('porcelain'), roughness: 0.32, metalness: 0.0 }),
  oak: () => std({ map: texture('oak'), roughness: 0.55 }),
  graphiteStone: () => std({ map: texture('graphite'), roughness: 0.22, metalness: 0.1 }),
  graphitePanel: () => std({ color: 0x232a33, roughness: 0.38, metalness: 0.55 }),
  slats: () => std({ map: texture('slats'), roughness: 0.6 }),
  paver: () => std({ map: texture('paver'), roughness: 0.92 }),
  concrete: () => std({ map: texture('concrete'), roughness: 0.95 }),
  whiteComposite: () => std({ color: 0xeef0f2, roughness: 0.42 }),
  ceilingWhite: () => std({ color: 0xf5f6f7, roughness: 0.95 }),
  brushedSteel: () => std({ color: 0x9ea6ae, roughness: 0.3, metalness: 0.9 }),
  blackMetal: () => std({ color: 0x15181c, roughness: 0.45, metalness: 0.7 }),
  aluminium: () => std({ color: 0x3a434e, roughness: 0.35, metalness: 0.85 }),
  oakDark: () => std({ color: 0x5b4634, roughness: 0.5 }),
  water: () => std({ color: 0x1e2c36, roughness: 0.08, metalness: 0.6 }),
  glass: () => std({
    color: 0xa9d8e6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide,
  }),
  // светодиодные линии: яркое свечение, которое подхватывает bloom
  'led:cyan': () => std({ color: 0x0b1a1f, emissive: 0x22d3ee, emissiveIntensity: 3.2, roughness: 0.4 }),
  'led:warm': () => std({ color: 0x1a1712, emissive: 0xffe6c4, emissiveIntensity: 2.6, roughness: 0.4 }),
  'led:white': () => std({ color: 0x15171a, emissive: 0xf2f7ff, emissiveIntensity: 2.4, roughness: 0.4 }),
};
const ALIASES = {
  terrazzo: 'porcelain', herringbone: 'oak', marble: 'graphiteStone', rustic: 'graphitePanel', paving: 'paver',
  stone: 'whiteComposite', plaster: 'ceilingWhite', brass: 'brushedSteel', wood: 'oak', doorLeaf: 'whiteComposite',
};

export function material(key) {
  if (cache.has('mat:' + key)) return cache.get('mat:' + key);
  let m;
  const name = ALIASES[key] || key;
  if (name.startsWith('wall:')) {
    const color = WALL_COLORS[name.slice(5)] || name.slice(5);
    m = name === 'wall:rosa'
      ? std({ color, roughness: 0.38, metalness: 0.55 }) // графитовая панель фасада
      : std({ color, roughness: 0.92 }); // матовая краска
  } else if (MATERIALS[name]) {
    m = MATERIALS[name]();
  } else {
    throw new Error('нет материала ' + key);
  }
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

// ---------- Прямоугольные проёмы ----------
// Прежний «стрельчатый» контур: та же сигнатура, но в хайтеке он прямоугольный.
// Низ y0, центр cx, ширина w, высота h; spring (начало изгиба) больше не нужен.
export function archContour(target, cx, y0, w, h) {
  return rectContour(target, cx - w / 2, y0, w, h);
}

function rectContour(target, x0, y0, w, h) {
  target.moveTo(x0, y0);
  target.lineTo(x0 + w, y0);
  target.lineTo(x0 + w, y0 + h);
  target.lineTo(x0, y0 + h);
  target.closePath();
  return target;
}

// Контур точек замкнутой фигуры без повторяющейся последней точки
export const pts = (contour) => {
  const p = contour.getPoints(4);
  if (p.length > 1 && p[0].distanceTo(p[p.length - 1]) < 1e-9) p.pop();
  return p;
};

// Панорамное окно: от пола почти до потолка (низ 5 см, верх 2,90 м — стены 3 м и выше)
export const GLASS_Y0 = 0.05;
export const GLASS_TOP = 2.9;
const PROFILE = 0.05; // ширина алюминиевого профиля, м
const MULLION = 0.06; // ширина импоста между стёклами, м

// Проём в стене. u — координата центра вдоль стены (см от начала куска стены).
// Проёмы от пола (двери, порталы) вырезаются из контура стены (notch), окна — отверстия (holes).
// frame — контур рамы: { outer, holes } для окон или { u: [точки] } для проёмов от пола. Всё в метрах.
export function openingGeometry(op, u) {
  const cx = u * M;
  const w = op.w * M;
  const out = { kind: op.kind, span: [cx - w / 2, cx + w / 2], notch: null, holes: [], frame: null, glass: null };
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;

  if (op.kind === 'door' || op.kind === 'entrance' || op.kind === 'arch') {
    // дверь — 2,12 м, входная — 2,25 м, «арка» стала прямоугольным порталом 2,5 м
    const h = op.kind === 'arch' ? 2.5 : (op.kind === 'entrance' ? 225 : 212) * M;
    out.notch = (shape) => { shape.lineTo(x0, h); shape.lineTo(x1, h); shape.lineTo(x1, 0); };
    const q = op.kind === 'arch' ? 0.02 : 0.035;
    out.frame = {
      u: [[x0 - q, 0], [x0 - q, h + q], [x1 + q, h + q], [x1 + q, 0], [x1, 0], [x1, h], [x0, h], [x0, 0]]
        .map(([x, y]) => new THREE.Vector2(x, y)),
    };
  } else if (op.kind === 'window' || op.kind === 'polifora') {
    const h = GLASS_TOP - GLASS_Y0;
    out.holes.push(rectContour(new THREE.Path(), x0, GLASS_Y0, w, h));
    // рама: наружный контур с отверстиями стёкол; широкое окно делится импостами по ~1,2 м
    const panes = Math.max(1, Math.round(w / 1.2));
    const pw = (w - 2 * PROFILE - (panes - 1) * MULLION) / panes;
    const glassHoles = [];
    for (let k = 0; k < panes; k++) {
      const gx = x0 + PROFILE + k * (pw + MULLION);
      glassHoles.push(rectContour(new THREE.Path(), gx, GLASS_Y0 + PROFILE, pw, h - 2 * PROFILE));
    }
    out.frame = { outer: rectContour(new THREE.Shape(), x0, GLASS_Y0, w, h), holes: glassHoles };
    out.glass = { cx, y0: GLASS_Y0, w, h };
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

// Обрамление проёма: тонкий профиль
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

// ---------- Светильники ----------
// Линейный подвесной светильник (вместо люстры): чёрный профиль с тёплой светодиодной полосой.
// Геометрия и материалы общие. length — длина, м; ceilingM — высота потолка.
export function linearPendant(ceilingM, length = 1.4) {
  const key = 'geo:pendant:' + length;
  if (!cache.has(key)) {
    const body = new THREE.BoxGeometry(length, 0.05, 0.06);
    body.translate(0, -0.7, 0);
    const led = new THREE.BoxGeometry(length - 0.04, 0.008, 0.045);
    led.translate(0, -0.73, 0);
    const wires = new THREE.CylinderGeometry(0.003, 0.003, 0.68, 4);
    wires.translate(0, -0.34, 0);
    for (const gg of [body, led, wires]) gg.userData.shared = true;
    cache.set(key, { body, led, wires });
  }
  const { body, led, wires } = cache.get(key);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(body, material('blackMetal')));
  g.add(new THREE.Mesh(led, material('led:warm')));
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(wires, material('blackMetal'));
    w.position.x = s * (length / 2 - 0.08);
    g.add(w);
  }
  g.position.y = ceilingM;
  return g;
}
// Старое имя: всем, кто звал люстру, теперь достаётся линейный светильник
export const chandelier = (ceilingM) => linearPendant(ceilingM);

// Светодиодная линия-полоса: тонкий бокс заданной длины вдоль x (геометрия на вызов, материал общий)
export function ledStrip(length, kind = 'cyan', thickness = 0.02, depth = 0.02) {
  return new THREE.Mesh(new THREE.BoxGeometry(length, thickness, depth), material('led:' + kind));
}

// ---------- Небо ----------
// Градиентное небо на шейдере: цвета верха, горизонта и низа меняет день/ночь (skyUniforms).
// Полоса дымки у горизонта и редкие звёзды ночью. Сфера не отсекается плоскостями (clipping: false).
export const skyUniforms = {
  top: { value: new THREE.Color(0x5b8fd0) },
  horizon: { value: new THREE.Color(0xdde8f0) },
  bottom: { value: new THREE.Color(0xc7cfd6) },
  night: { value: 0 },
};
export function skyDome(elevationM) {
  if (!cache.has('skyMat')) {
    const mat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform float night;
        varying vec3 vDir;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        void main() {
          float h = vDir.y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, bottom, clamp(-h * 6.0, 0.0, 1.0));
          // звёзды: редкие яркие точки в верхней половине ночью
          vec3 cell = floor(vDir * 420.0);
          float star = step(0.9975, hash(cell)) * smoothstep(0.08, 0.35, h) * night;
          c += vec3(star) * 0.9;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    mat.userData.shared = true;
    cache.set('skyMat', mat);
    const geo = new THREE.SphereGeometry(400, 48, 24);
    geo.userData.shared = true;
    cache.set('skyGeo', geo);
  }
  const mesh = new THREE.Mesh(cache.get('skyGeo'), cache.get('skyMat'));
  mesh.position.y = -elevationM; // горизонт ниже окон
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
