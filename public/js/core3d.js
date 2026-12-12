// Ядро дома: два лифта и лестница, одинаковые на всех уровнях от паркинга (0) до крыши (17).
// Координаты — на плане этажа, в сантиметрах; сцена — в метрах (1 см = 0.01), y — высота.
// Уровень n лежит на высоте (n − 1) · 3,3 м: паркинг n = 0 (−3,3 м), лобби n = 1, жилые 2…16, крыша 17.
import { THREE, M } from './three/common.js';
import * as V from './three/hitech.js';
import { fm } from './three/materials.js';

export const FH = 330; // высота этажа, см
export const levelCm = (n) => (n - 1) * FH;
export const LEVEL_MIN = 0;
export const LEVEL_MAX = 17;
export const levelName = (n) => (n === 0 ? 'P' : n === 17 ? 'R' : String(n));

const WALL_Y = 1100; // северная стена ядра (фасад лифтов и лестницы)
const WALL_T = 25;
export const CORE = { x0: 2000, x1: 2600, y0: WALL_Y };
export const LIFTS = [
  { cx: 2075, x0: 2010, x1: 2140, y0: WALL_Y + WALL_T, y1: 1345 },
  { cx: 2225, x0: 2160, x1: 2290, y0: WALL_Y + WALL_T, y1: 1345 },
];
// Лестничная клетка: двухмаршевая, вход с севера
export const SHAFT = { x0: 2300, x1: 2560, y0: WALL_Y, y1: 1640, inX0: 2312, inX1: 2548, inY1: 1625 };
const FLIGHT = { entryEnd: 1220, farStart: 1490, leftX: [2317, 2425], rightX: [2435, 2543], door: 2430 };
const RISE = 16.5;

// Рельеф лестницы: высота пола под игроком. Из всех возможных ступенек берём ближайшую к текущей
// высоте, поэтому игрок не «перепрыгивает» на другой этаж, а идёт по тому маршу, на котором стоит.
export function stairHeight(pos, cur) {
  const { x, y } = pos;
  if (x < SHAFT.inX0 || x > SHAFT.inX1 || y < WALL_Y || y > SHAFT.inY1) return cur;
  const cands = [];
  for (let k = LEVEL_MIN; k <= LEVEL_MAX; k++) {
    const L = levelCm(k);
    if (y <= FLIGHT.entryEnd) cands.push(L);
    else if (y >= FLIGHT.farStart) { if (k < LEVEL_MAX) cands.push(L + FH / 2); }
    else if (k < LEVEL_MAX) {
      if (x <= (FLIGHT.leftX[1] + FLIGHT.rightX[0]) / 2) cands.push(L + ((y - FLIGHT.entryEnd) / (FLIGHT.farStart - FLIGHT.entryEnd)) * (FH / 2));
      else cands.push(L + FH / 2 + ((FLIGHT.farStart - y) / (FLIGHT.farStart - FLIGHT.entryEnd)) * (FH / 2));
    }
  }
  let best = cur;
  let bd = Infinity;
  for (const c of cands) {
    const d = Math.abs(c - cur);
    if (d < bd) { bd = d; best = c; }
  }
  return bd <= 70 ? best : cur;
}

export const inShaft = (pos) => pos.x >= SHAFT.inX0 && pos.x <= SHAFT.inX1 && pos.y >= WALL_Y && pos.y <= SHAFT.inY1;
export const liftAt = (pos) => LIFTS.findIndex((l) => pos.x > l.x0 && pos.x < l.x1 && pos.y > l.y0 && pos.y < l.y1);

const rect = (x, y, w, l) => ({ x, y, w, l });

// Препятствия лестницы на уровне n (координаты плана этажа, см):
// перегородка между маршами — нельзя перешагнуть с марша на марш посреди пролёта;
// на паркинге (0) нижнего марша нет — нельзя пройти под верхним маршем;
// на крыше (17) верхнего марша нет — над нижним маршем пустота.
// Заглушки кончаются за 50 см до дальней площадки: там уровень уже переключился на соседний.
export function stairBlockers(n) {
  const span = FLIGHT.farStart - FLIGHT.entryEnd - 50;
  const out = [rect(FLIGHT.leftX[1], FLIGHT.entryEnd, FLIGHT.rightX[0] - FLIGHT.leftX[1], FLIGHT.farStart - FLIGHT.entryEnd)];
  if (n === LEVEL_MIN) out.push(rect(FLIGHT.rightX[0], FLIGHT.entryEnd, FLIGHT.rightX[1] - FLIGHT.rightX[0], span));
  if (n === LEVEL_MAX) out.push(rect(FLIGHT.leftX[0], FLIGHT.entryEnd, FLIGHT.leftX[1] - FLIGHT.leftX[0], span));
  return out;
}

// Профиль марша: пилообразный клин; run — вдоль марша, дальше вращаем в плане
function flightGeometry(steps, tread, rise, width) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.18);
  s.lineTo(0, 0);
  for (let i = 0; i < steps; i++) {
    s.lineTo(i * tread, (i + 1) * rise);
    s.lineTo((i + 1) * tread, (i + 1) * rise);
  }
  s.lineTo(steps * tread, -0.18);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
}

// Табло лифта: номер уровня и стрелка движения голубым на чёрном стекле.
// Одна текстура на ядро: её видно и в кабине, и над дверями в холле; set() перерисовывает на лету.
function makeDisplay(label) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (text, dir) => {
    g.fillStyle = '#05080b';
    g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#dcbe84';
    g.font = '800 40px Manrope, "Segoe UI", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, dir ? 74 : 64, 35);
    if (dir) g.fillText(dir > 0 ? '▲' : '▼', 30, 33);
    tex.needsUpdate = true;
  };
  draw(label, 0);
  // табло светится: цвет выше 1, чтобы его подхватил bloom
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  return { mat, set: draw, dispose: () => { tex.dispose(); mat.dispose(); } };
}

const DOOR_TIME = 0.6; // секунд на открытие или закрытие дверей лифта

// Ядро на уровне n. Возвращает { group, obstacles, stairDoor }.
// group расположена в координатах плана этажа с началом на полу уровня n.
export function buildCore(n, opts = {}) {
  const group = new THREE.Group();
  const H = (opts.ceiling || 300) * M;
  const obstacles = [];
  const marble = V.material('graphiteStone'); // стена ядра со стороны коридора и лобби
  const crema = V.material('concrete'); // стены лестничной клетки
  const steel = V.material('brushedSteel');
  const brass = V.material('blackMetal'); // перила и рамы

  // ---- северная стена ядра: три проёма (два лифта и лестница) ----
  const doorsX = [LIFTS[0].cx, LIFTS[1].cx, FLIGHT.door];
  const ops = doorsX.map((cx) => V.openingGeometry({ kind: 'door', w: 90 }, cx - CORE.x0));
  const wallGeo = V.slabGeometry((CORE.x1 - CORE.x0) * M, H, ops, WALL_T * M);
  const wall = new THREE.Mesh(wallGeo, marble);
  V.placeOnWall(wall, 'x', CORE.x0, WALL_Y, WALL_T);
  group.add(wall);
  for (const op of ops) {
    if (!op.frame) continue;
    const fg = V.frameGeometry(op.frame, (WALL_T + 6) * M);
    const fm2 = new THREE.Mesh(fg, steel);
    V.placeOnWall(fm2, 'x', CORE.x0, WALL_Y - 3, WALL_T + 6);
    group.add(fm2);
  }
  // сплошные участки для столкновений
  let cur = CORE.x0;
  for (const cx of doorsX) {
    if (cx - 45 > cur) obstacles.push(rect(cur, WALL_Y, cx - 45 - cur, WALL_T));
    cur = cx + 45;
  }
  obstacles.push(rect(cur, WALL_Y, CORE.x1 - cur, WALL_T));

  // ---- лифты: рабочая кабина (0) с раздвижными дверями и закрытая (1) ----
  const display = makeDisplay(levelName(n));
  const lifts = [];
  LIFTS.forEach((lift, i) => {
    const w = (lift.x1 - lift.x0) * M;
    const d = (lift.y1 - lift.y0) * M;
    const cab = new THREE.Group();
    cab.position.set(((lift.x0 + lift.x1) / 2) * M, 0, ((lift.y0 + lift.y1) / 2) * M);
    const panelMat = steel;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), V.material('graphiteStone'));
    floor.position.y = 0.0;
    cab.add(floor);
    const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), V.material('blackMetal'));
    ceil.position.y = 2.4;
    cab.add(ceil);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.015, d - 0.3), V.material('led:white')); // светящийся потолок
    lamp.position.y = 2.37;
    cab.add(lamp);
    for (const [sx, sz, ww, dd, mat] of [[0, d / 2 - 0.02, w, 0.04, fm('mirror')], [-w / 2 + 0.02, 0, 0.04, d, panelMat], [w / 2 - 0.02, 0, 0.04, d, panelMat]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, 2.4, dd), mat);
      m.position.set(sx, 1.2, sz);
      cab.add(m);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.04, 0.04), brass);
    rail.position.set(0, 0.9, d / 2 - 0.06);
    cab.add(rail);
    if (i === 0) { // кнопки и табло в рабочей кабине
      const pnl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.16), steel);
      pnl.position.set(w / 2 - 0.05, 1.2, -d / 2 + 0.35);
      cab.add(pnl);
      for (let r = 0; r < 6; r++) { // кнопки с голубой подсветкой
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.035, 0.035), r === 0 ? V.material('led:accent') : V.material('blackMetal'));
        b.position.set(w / 2 - 0.07, 1.0 + r * 0.07, -d / 2 + 0.35);
        cab.add(b);
      }
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), display.mat);
      disp.position.set(0, 2.15, -d / 2 + 0.02);
      cab.add(disp);
      const light = new THREE.PointLight(0xf2f6ff, 3, 5, 2);
      light.position.set(0, 2.2, 0);
      cab.add(light);
    }
    group.add(cab);
    // стены кабины для столкновений (передняя сторона — проём)
    obstacles.push(rect(lift.x0, lift.y1 - 8, lift.x1 - lift.x0, 8));
    obstacles.push(rect(lift.x0 - 8, lift.y0, 8, lift.y1 - lift.y0));
    obstacles.push(rect(lift.x1, lift.y0, 8, lift.y1 - lift.y0));
    // створки разъезжаются в карманы стены; у рабочего лифта двери управляются (setLiftDoor),
    // второй лифт всегда закрыт
    const leafW = 0.45;
    const leaves = [];
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, 2.15, 0.04), steel);
      leaf.position.set(lift.cx * M + side * (leafW / 2), 1.075, (WALL_Y + WALL_T / 2) * M);
      group.add(leaf);
      leaves.push({ mesh: leaf, closed: lift.cx * M + side * (leafW / 2), open: lift.cx * M + side * (0.45 + leafW / 2 + 0.02) });
    }
    // табло над дверью в холле
    const hallDisp = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), display.mat);
    hallDisp.position.set(lift.cx * M, 2.32, (WALL_Y - 4) * M);
    hallDisp.rotation.y = Math.PI;
    group.add(hallDisp);
    const startOpen = i === 0 && opts.liftOpen !== false;
    const state = { leaves, t: startOpen ? 1 : 0, target: startOpen ? 1 : 0, block: rect(lift.cx - 45, WALL_Y, 90, WALL_T) };
    for (const l of leaves) l.mesh.position.x = l.closed + (l.open - l.closed) * state.t;
    if (!startOpen) obstacles.push(state.block);
    lifts.push(state);
  });

  // ---- лестничная клетка ----
  const sx0 = SHAFT.x0 * M;
  const sw = (SHAFT.x1 - SHAFT.x0) * M;
  const shaftMat = V.material('concrete');
  const lowK = Math.max(LEVEL_MIN, n - 2);
  const highK = Math.min(LEVEL_MAX, n + 2);
  const yLow = (levelCm(lowK) - levelCm(n)) * M - 0.5;
  const yHigh = (levelCm(highK) - levelCm(n)) * M + H + 0.5;
  const tall = yHigh - yLow;
  const tallBox = (x, z, w, d, mat) => {
    const m = new THREE.Mesh(V.scaleUV(new THREE.BoxGeometry(w, tall, d), Math.max(w, d), tall), mat);
    m.position.set(x, yLow + tall / 2, z);
    group.add(m);
  };
  tallBox((SHAFT.x0 + 6) * M, ((WALL_Y + SHAFT.y1) / 2) * M, 0.12, (SHAFT.y1 - WALL_Y) * M, shaftMat); // запад
  tallBox((SHAFT.x1 - 6) * M, ((WALL_Y + SHAFT.y1) / 2) * M, 0.12, (SHAFT.y1 - WALL_Y) * M, shaftMat); // восток
  tallBox(((SHAFT.x0 + SHAFT.x1) / 2) * M, (SHAFT.y1 - 7) * M, sw, 0.15, shaftMat); // юг
  obstacles.push(rect(SHAFT.x0, WALL_Y, 12, SHAFT.y1 - WALL_Y), rect(SHAFT.x1 - 12, WALL_Y, 12, SHAFT.y1 - WALL_Y), rect(SHAFT.x0, SHAFT.y1 - 15, SHAFT.x1 - SHAFT.x0, 15));
  obstacles.push(...stairBlockers(n));

  // северная стена клетки по высоте: плита с дверью на каждом из видимых уровней
  {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(sw, 0); shape.lineTo(sw, tall); shape.lineTo(0, tall); shape.closePath();
    const dx = (FLIGHT.door - SHAFT.x0) * M;
    for (let k = lowK; k <= highK; k++) {
      if (k === n) continue; // на текущем уровне стена ядра уже с проёмом
      const y0 = (levelCm(k) - levelCm(n)) * M - yLow;
      const hole = new THREE.Path();
      hole.moveTo(dx - 0.45, y0); hole.lineTo(dx + 0.45, y0); hole.lineTo(dx + 0.45, y0 + 2.1); hole.lineTo(dx - 0.45, y0 + 2.1); hole.closePath();
      shape.holes.push(hole);
    }
    // на текущем уровне над проёмом стена уже есть; здесь стена выше и ниже, поэтому дыру не делаем
    const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_T * M, bevelEnabled: false });
    const m = new THREE.Mesh(geo, marble);
    m.position.set(sx0, yLow, WALL_Y * M);
    group.add(m);
    // закрытые двери других уровней
    for (let k = lowK; k <= highK; k++) {
      if (k === n) continue;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.1, 0.04), fm('doorDark'));
      leaf.position.set(FLIGHT.door * M, (levelCm(k) - levelCm(n)) * M + 1.05, (WALL_Y + WALL_T - 3) * M);
      group.add(leaf);
    }
  }

  // марши и площадки для уровней вокруг n
  const tread = 0.27;
  const steps = 10;
  const stone = V.material('graphiteStone');
  for (let k = lowK; k <= highK; k++) {
    const y = (levelCm(k) - levelCm(n)) * M;
    // входная площадка
    const entry = new THREE.Mesh(new THREE.BoxGeometry((SHAFT.inX1 - SHAFT.inX0) * M, 0.2, (FLIGHT.entryEnd - WALL_Y - WALL_T) * M), stone);
    entry.position.set(((SHAFT.inX0 + SHAFT.inX1) / 2) * M, y - 0.1, ((WALL_Y + WALL_T + FLIGHT.entryEnd) / 2) * M);
    group.add(entry);
    if (k === LEVEL_MAX) continue;
    // дальняя площадка на середине высоты
    const far = new THREE.Mesh(new THREE.BoxGeometry((SHAFT.inX1 - SHAFT.inX0) * M, 0.2, (SHAFT.inY1 - FLIGHT.farStart) * M), stone);
    far.position.set(((SHAFT.inX0 + SHAFT.inX1) / 2) * M, y + FH / 200 - 0.1, ((FLIGHT.farStart + SHAFT.inY1) / 2) * M);
    group.add(far);
    // первый марш: вдоль +y
    const f1 = flightGeometry(steps, tread, RISE / 100, (FLIGHT.leftX[1] - FLIGHT.leftX[0]) * M);
    f1.rotateY(-Math.PI / 2);
    f1.translate(FLIGHT.leftX[1] * M, y, FLIGHT.entryEnd * M);
    group.add(new THREE.Mesh(f1, stone));
    // второй марш: обратно вдоль −y
    const f2 = flightGeometry(steps, tread, RISE / 100, (FLIGHT.rightX[1] - FLIGHT.rightX[0]) * M);
    f2.rotateY(Math.PI / 2);
    f2.translate(FLIGHT.rightX[0] * M, y + FH / 200, FLIGHT.farStart * M);
    group.add(new THREE.Mesh(f2, stone));
    // перила со стороны проёма
    for (const [x, y1, y2, z1, z2] of [
      [FLIGHT.leftX[1], y + 0.95, y + FH / 200 + 0.95, FLIGHT.entryEnd, FLIGHT.farStart],
      [FLIGHT.rightX[0], y + FH / 200 + 0.95, y + FH / 100 + 0.95, FLIGHT.farStart, FLIGHT.entryEnd],
    ]) {
      const len = Math.hypot((z2 - z1) * M, y2 - y1);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len, 8), brass);
      rail.position.set(x * M, (y1 + y2) / 2, ((z1 + z2) / 2) * M);
      rail.rotation.x = Math.atan2((z2 - z1) * M, y2 - y1);
      group.add(rail);
    }
  }
  // потолок клетки над верхним уровнем
  if (opts.capShaft) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.2, (SHAFT.y1 - WALL_Y) * M), V.material('ceilingWhite'));
    cap.position.set(sx0 + sw / 2, H + 0.1 + (levelCm(highK) - levelCm(n)) * M, ((WALL_Y + SHAFT.y1) / 2) * M);
    group.add(cap);
  }

  // освещение клетки
  for (let k = lowK; k <= highK; k++) {
    const light = new THREE.PointLight(0xfff0d8, 4, 6, 2);
    light.position.set(((SHAFT.inX0 + SHAFT.inX1) / 2) * M, (levelCm(k) - levelCm(n)) * M + 2.3, 1380 * M);
    group.add(light);
  }

  // дверь на лестницу на текущем уровне: створка на петле
  const hinge = FLIGHT.door - 45;
  const pivot = new THREE.Group();
  pivot.position.set(hinge * M, 0, (WALL_Y + WALL_T / 2) * M);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.89, 2.1, 0.04), fm('doorDark'));
  leaf.position.set(0.445, 1.06, 0);
  pivot.add(leaf);
  for (const face of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), brass);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.8, 1.0, face * 0.05);
    pivot.add(knob);
  }
  group.add(pivot);
  const stairDoor = {
    pivot,
    open: false,
    angle: 0,
    target: 0,
    block: rect(FLIGHT.door - 45, WALL_Y, 90, WALL_T),
    center: { x: FLIGHT.door, y: WALL_Y + WALL_T / 2 },
  };
  obstacles.push(stairDoor.block);
  return { group, obstacles, stairDoor, lifts, display };
}

// Двери рабочего лифта: открыть или закрыть (анимацию ведёт updateLifts). Закрытая дверь — препятствие.
export function setLiftDoor(core, i, open, obstacles) {
  const st = core.lifts[i];
  if (!st) return;
  st.target = open ? 1 : 0;
  const k = obstacles.indexOf(st.block);
  if (open && k >= 0) obstacles.splice(k, 1);
  if (!open && k < 0) obstacles.push(st.block);
}

// Шаг анимации дверей лифтов; true — что-то ещё движется
export function updateLifts(core, dt) {
  let moving = false;
  for (const st of core.lifts) {
    if (st.t === st.target) continue;
    const step = dt / DOOR_TIME;
    st.t = st.target > st.t ? Math.min(st.target, st.t + step) : Math.max(st.target, st.t - step);
    const e = st.t * st.t * (3 - 2 * st.t);
    for (const l of st.leaves) l.mesh.position.x = l.closed + (l.open - l.closed) * e;
    moving = true;
  }
  return moving;
}

// Створка двери на лестницу: анимация и препятствие
export function toggleStairDoor(core, obstacles, open) {
  const d = core.stairDoor;
  d.open = open;
  d.target = open ? -Math.PI / 2 : 0;
  const i = obstacles.indexOf(d.block);
  if (open && i >= 0) obstacles.splice(i, 1);
  if (!open && i < 0) obstacles.push(d.block);
}

export function updateStairDoor(core, dt) {
  const d = core.stairDoor;
  if (d.angle === d.target) return;
  const step = 4.2 * dt;
  d.angle += Math.max(-step, Math.min(step, d.target - d.angle));
  d.pivot.rotation.y = d.angle;
}
