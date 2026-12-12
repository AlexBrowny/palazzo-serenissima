// Генератор планировки квартиры. Без DOM, работает в браузере и в Node. Всё в сантиметрах.
//
// Система координат квартиры: x — вдоль общего коридора этажа, y — вглубь:
// y = 0 — стена с входной дверью, y = d — фасад. Комнаты — прямоугольники {x, y, w, l},
// которые без зазоров и пересечений покрывают всю площадь w × d.
//
// Устройство обычной квартиры (полосы по глубине):
//   входная полоса (глубина e): прихожая, санузел, гардеробная, гостевой WC;
//   галерея (глубина c): коридор во всю ширину, из него двери во все комнаты;
//   фасадная полоса: жилые комнаты, у каждой окно на фасад.
// Угловая квартира устроена иначе: у торца дома стоит «салотто» — кухня-гостиная
// на всю глубину квартиры с окнами на два фасада, а остальные комнаты (у 2–3-комнатных
// это хозяйская спальня с ванной и гардеробной) занимают остальную часть.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rng.js'));
  else root.Layout = factory(root.RNG);
})(typeof self !== 'undefined' ? self : this, function (RNG) {
  'use strict';

  const DEPTH = 900;
  const T_INT = 12; // внутренняя стена
  const T_FACADE = 30; // фасадная и торцевая стена
  const T_PARTY = 25; // стена с соседней квартирой
  const T_ENTRY = 20; // стена с входной дверью
  const SUITE_COL = 190; // ширина колонки «ванная + гардеробная» у хозяйской спальни
  const ENSUITE_L = 250; // глубина ванной при спальне
  const MIN_SALOTTO = 450;

  // Жилые комнаты — те, что считаются в «числе комнат» квартиры
  const LIVING_TYPES = ['bedroom', 'living', 'room', 'kitchenliving', 'salotto'];

  // min / max — ширина вдоль фасада, weight — кому достаётся лишнее место
  const SLOT = {
    bedroom: { min: 320, max: 460, weight: 2 },
    living: { min: 380, max: 640, weight: 3 },
    room: { min: 340, max: 520, weight: 3 },
    kitchen: { min: 240, max: 340, weight: 1 },
    kitchenliving: { min: 440, max: 760, weight: 3 },
    suite: { min: 340 + SUITE_COL, max: 460 + SUITE_COL, weight: 2 },
    hall: { min: 220, max: 340, weight: 3 },
    bath: { min: 200, max: 280, weight: 2 },
    wc: { min: 130, max: 180, weight: 1 },
    wardrobe: { min: 150, max: 320, weight: 2 },
  };

  const sum = (a) => a.reduce((s, v) => s + v, 0);
  const round5 = (v) => Math.round(v / 5) * 5;

  // Разделить total между слотами: сначала минимумы, лишнее — шагами по 10 см по весам.
  function distribute(keys, total, rnd) {
    const widths = keys.map((k) => SLOT[k].min);
    if (sum(widths) > total) return null;
    let steps = Math.floor((total - sum(widths)) / 10);
    while (steps > 0) {
      const open = keys.map((k, i) => i).filter((i) => widths[i] + 10 <= SLOT[keys[i]].max);
      if (!open.length) break;
      let r = rnd.next() * open.reduce((s, i) => s + SLOT[keys[i]].weight, 0);
      let pick = open[open.length - 1];
      for (const i of open) {
        r -= SLOT[keys[i]].weight;
        if (r < 0) { pick = i; break; }
      }
      widths[pick] += 10;
      steps--;
    }
    const rest = total - sum(widths);
    if (rest > 0) { // все упёрлись в максимум — остаток самой «гибкой» комнате
      let best = 0;
      keys.forEach((k, i) => { if (SLOT[k].weight > SLOT[keys[best]].weight) best = i; });
      widths[best] += rest;
    }
    return widths;
  }

  // Общая стена двух комнат: { axis, pos, lo, hi } или null.
  // axis 'x' — горизонтальная стена (y = pos), тянется вдоль x; axis 'y' — вертикальная (x = pos).
  function sharedEdge(a, b) {
    const xa = Math.max(a.x, b.x);
    const xb = Math.min(a.x + a.w, b.x + b.w);
    const ya = Math.max(a.y, b.y);
    const yb = Math.min(a.y + a.l, b.y + b.l);
    if ((a.x + a.w === b.x || b.x + b.w === a.x) && yb > ya) {
      return { axis: 'y', pos: a.x + a.w === b.x ? b.x : a.x, lo: ya, hi: yb };
    }
    if ((a.y + a.l === b.y || b.y + b.l === a.y) && xb > xa) {
      return { axis: 'x', pos: a.y + a.l === b.y ? b.y : a.y, lo: xa, hi: xb };
    }
    return null;
  }

  function generateApartment(spec) {
    const w = spec.w;
    const d = spec.d || DEPTH;
    const corner = spec.corner || null;
    const rnd = RNG.create(`${spec.seed || 'x'}:${spec.id}`);

    const e = rnd.pick([240, 250, 260, 270, 280]); // глубина входной полосы
    const c = rnd.pick([120, 130, 140, 150]); // глубина галереи
    const f = d - e - c; // глубина фасадных комнат
    const y0 = e + c; // где начинаются фасадные комнаты

    const rooms = [];
    const doors = [];
    const windows = [];
    const counts = {};
    const add = (type, x, y, rw, rl) => {
      counts[type] = (counts[type] || 0) + 1;
      const room = { id: type + counts[type], type, x, y, w: rw, l: rl };
      rooms.push(room);
      return room;
    };
    const byId = (id) => rooms.find((r) => r.id === id);

    // Дверь или арка между комнатами a и b в случайном месте общей стены
    const connect = (a, b, kind, dw) => {
      const se = sharedEdge(a, b);
      const margin = 25 + dw / 2;
      let lo = se.lo + margin;
      let hi = se.hi - margin;
      if (hi < lo) lo = hi = (se.lo + se.hi) / 2;
      const pos = round5(lo === hi ? lo : rnd.int(lo, hi));
      const door = { a: a.id, b: b.id, kind, w: dw, axis: se.axis };
      if (se.axis === 'x') { door.x = pos; door.y = se.pos; } else { door.x = se.pos; door.y = pos; }
      // дверь открывается в меньшую комнату, петли — с случайной стороны
      door.into = a.w * a.l <= b.w * b.l ? a.id : b.id;
      door.hinge = rnd.chance(0.5) ? 'start' : 'end';
      doors.push(door);
      return door;
    };

    // ---------- Сколько места занимает «правая» часть и есть ли салотто ----------
    let x0 = 0;
    let region = w;
    let salotto = null;
    if (corner) {
      const minRegion = spec.rooms === 3 ? 850 : 600;
      const maxRegion = Math.min(spec.rooms === 3 ? 960 : 700, w - MIN_SALOTTO);
      region = rnd.step(minRegion, Math.max(minRegion, maxRegion), 10);
      x0 = w - region;
      salotto = add('salotto', 0, 0, x0, d);
    }

    // ---------- Входная полоса ----------
    let cellKeys = spec.rooms === 3 ? ['hall', 'bath', 'wc', 'wardrobe'] : ['hall', 'bath', 'wardrobe'];
    while (sum(cellKeys.map((k) => SLOT[k].min)) > region) {
      cellKeys = cellKeys.filter((k) => k !== (cellKeys.includes('wardrobe') ? 'wardrobe' : 'wc'));
    }
    cellKeys = rnd.shuffle(cellKeys);
    const cellW = distribute(cellKeys, region, rnd);
    let x = x0;
    const cells = cellKeys.map((k, i) => {
      const room = add(k, x, 0, cellW[i], e);
      x += cellW[i];
      return room;
    });
    const gallery = add('gallery', x0, e, region, c);
    const hall = cells.find((r) => r.type === 'hall');
    for (const cell of cells) {
      if (cell === hall) connect(cell, gallery, 'arch', 140);
      else connect(cell, gallery, 'door', 80);
    }
    // Входная дверь — в стене прихожей, выходящей в общий коридор этажа
    const ex = round5(hall.x + hall.w / 2 + rnd.int(-20, 20));
    doors.push({ a: null, b: hall.id, kind: 'entrance', w: 100, axis: 'x', x: ex, y: 0, into: hall.id, hinge: 'start' });

    // ---------- Фасадные комнаты ----------
    const facadeWindow = (room, wall, kind, ww, at) => {
      windows.push({ room: room.id, wall, kind, w: ww, c: at });
    };
    const livingWindow = (room) => {
      if (room.w >= 450) facadeWindow(room, 'F', 'polifora', Math.min(300, room.w - 140), room.x + room.w / 2);
      else facadeWindow(room, 'F', 'window', 160, room.x + room.w / 2);
    };
    const galleryDoor = {
      bedroom: ['door', 90], living: ['arch', 140], kitchenliving: ['arch', 140], room: ['door', 90], kitchen: ['door', 90],
    };

    // Хозяйская спальня: спальня на полную глубину + колонка «ванная и гардеробная»
    const addSuite = (sx, width) => {
      const bw = width - SUITE_COL;
      const colRight = rnd.chance(0.5);
      const bed = add('bedroom', colRight ? sx : sx + SUITE_COL, y0, bw, f);
      const colX = colRight ? sx + bw : sx;
      const ens = add('ensuite', colX, y0, SUITE_COL, ENSUITE_L);
      const dress = add('wardrobe', colX, y0 + ENSUITE_L, SUITE_COL, f - ENSUITE_L);
      connect(bed, gallery, 'door', 90);
      connect(bed, ens, 'door', 80);
      connect(bed, dress, 'door', 80);
      facadeWindow(bed, 'F', 'window', 140, bed.x + bed.w / 2);
    };

    let order;
    if (corner) {
      order = spec.rooms === 3 ? rnd.shuffle(['bedroom', 'suite']) : ['suite'];
    } else {
      const variants = {
        1: [['room', 'kitchen']],
        2: [['bedroom', 'kitchenliving'], ['bedroom', 'living', 'kitchen']],
        3: [['bedroom', 'bedroom', 'kitchenliving'], ['bedroom', 'living', 'kitchen', 'bedroom']],
      }[spec.rooms].filter((v) => sum(v.map((k) => SLOT[k].min)) <= region);
      if (!variants.length) throw new Error(`Квартира ${spec.id}: ширина ${w} мала для ${spec.rooms} комнат`);
      const v = rnd.pick(variants);
      const beds = v.filter((k) => k === 'bedroom');
      let core = v.filter((k) => k !== 'bedroom');
      if (core.length > 1 && rnd.chance(0.5)) core = core.reverse();
      const left = rnd.int(0, beds.length);
      order = [...beds.slice(0, left), ...core, ...beds.slice(left)];
    }

    const widths = distribute(order, region, rnd);
    let fx = x0;
    const placed = [];
    order.forEach((key, i) => {
      if (key === 'suite') {
        addSuite(fx, widths[i]);
      } else {
        const room = add(key, fx, y0, widths[i], f);
        placed.push(room);
        const [kind, dw] = galleryDoor[key];
        connect(room, gallery, kind, dw);
        if (key === 'bedroom') facadeWindow(room, 'F', 'window', 140, room.x + room.w / 2);
        else if (key === 'kitchen') facadeWindow(room, 'F', 'window', 120, room.x + room.w / 2);
        else if (key === 'room') facadeWindow(room, 'F', 'window', 160, room.x + room.w / 2);
        else livingWindow(room);
      }
      fx += widths[i];
    });
    // кухня соединена с гостиной
    for (let i = 0; i + 1 < placed.length; i++) {
      const pair = [placed[i], placed[i + 1]];
      const lv = pair.find((r) => r.type === 'living');
      const kt = pair.find((r) => r.type === 'kitchen');
      if (lv && kt) connect(kt, lv, rnd.chance(0.5) ? 'arch' : 'door', rnd.chance(0.5) ? 120 : 90);
    }

    // ---------- Салотто: арка в галерею, окна на два фасада ----------
    if (salotto) {
      connect(salotto, gallery, 'arch', c - 20);
      facadeWindow(salotto, 'F', 'polifora', Math.min(300, salotto.w - 140), salotto.w / 2);
      const ys = [Math.round(d * 0.22), Math.round(d * 0.5), Math.round(d * 0.78)];
      const middle = rnd.chance(0.5) ? ['polifora', 200] : ['window', 150];
      facadeWindow(salotto, 'L', 'window', 150, ys[0]);
      facadeWindow(salotto, 'L', middle[0], middle[1], ys[1]);
      facadeWindow(salotto, 'L', 'window', 150, ys[2]);
    }

    // ---------- Зеркало: правый угол и половина рядовых квартир ----------
    const mirror = corner === 'right' ? true : corner === 'left' ? false : rnd.chance(0.5);
    if (mirror) {
      for (const r of rooms) r.x = w - r.x - r.w;
      for (const dr of doors) dr.x = w - dr.x;
      for (const win of windows) {
        if (win.wall === 'F') win.c = w - win.c;
        else win.wall = win.wall === 'L' ? 'R' : 'L';
      }
    }

    // ---------- Ровная сетка фасада: окна стены F встают на оси витража ----------
    if (spec.facadeGrid) snapWindowsToGrid(windows, rooms, spec.facadeGrid, w, corner);

    return finalize({ id: spec.id, w, d, e, c, corner, mirror, rooms, doors, windows, rooms_n: spec.rooms });
  }

  // Окна на фасадной стене (F) переставляются на ближайшую ось сетки внутри своей комнаты.
  // axes — координаты осей в системе квартиры (уже после зеркала). Ширина окна — две ячейки витража
  // (230 см), «полифоры» — четыре (480 см); если столько не помещается, окно сужается до того, что влезает
  // (шаг сетки меньше любой комнаты с окном, так что окно не уже ~100 см).
  // Случайные числа здесь не используются, поэтому остальная планировка не меняется.
  const GRID_WIDTH = { window: 230, polifora: 480 };
  const GRID_GAP = 10; // от окна до внутренней грани стены
  function snapWindowsToGrid(windows, rooms, axes, w, corner) {
    const tL = corner === 'left' ? T_FACADE : T_PARTY;
    const tR = corner === 'right' ? T_FACADE : T_PARTY;
    for (const win of windows) {
      if (win.wall !== 'F') continue;
      const r = rooms.find((room) => room.id === win.room);
      const lo = r.x + (r.x === 0 ? tL : T_INT / 2) + GRID_GAP;
      const hi = r.x + r.w - (r.x + r.w === w ? tR : T_INT / 2) - GRID_GAP;
      const want = GRID_WIDTH[win.kind] || GRID_WIDTH.window;
      let best = null;
      for (const a of axes) {
        if (a <= lo || a >= hi) continue;
        const fit = Math.min(want, 2 * Math.min(a - lo, hi - a));
        const better = !best || fit > best.fit || (fit === best.fit && Math.abs(a - win.c) < Math.abs(best.a - win.c));
        if (better) best = { a, fit };
      }
      if (!best) continue; // оси в комнате нет (не бывает при ширине комнаты больше шага сетки)
      win.c = best.a;
      win.w = Math.floor(best.fit / 5) * 5;
    }
  }

  // Стены, проёмы, внутренние области комнат, точка появления.
  function finalize(apt) {
    const { w, d, rooms, doors, windows } = apt;
    const tL = apt.corner === 'left' ? T_FACADE : T_PARTY;
    const tR = apt.corner === 'right' ? T_FACADE : T_PARTY;

    // Внутренняя область комнаты: без толщины стен — здесь можно ставить мебель
    for (const r of rooms) {
      const il = r.x === 0 ? tL : T_INT / 2;
      const ir = r.x + r.w === w ? tR : T_INT / 2;
      const it = r.y === 0 ? T_ENTRY : T_INT / 2;
      const ib = r.y + r.l === d ? T_FACADE : T_INT / 2;
      r.inner = { x: r.x + il, y: r.y + it, w: r.w - il - ir, l: r.l - it - ib };
      r.area = Math.round((r.w * r.l) / 100) / 100; // м²
    }

    // Стены: наружные четыре и внутренние между каждой парой соседних комнат
    const edges = [
      { side: 'E', axis: 'x', pos: T_ENTRY / 2, lo: 0, hi: w, t: T_ENTRY, openings: [] },
      { side: 'F', axis: 'x', pos: d - T_FACADE / 2, lo: 0, hi: w, t: T_FACADE, openings: [] },
      { side: 'L', axis: 'y', pos: tL / 2, lo: 0, hi: d, t: tL, openings: [] },
      { side: 'R', axis: 'y', pos: w - tR / 2, lo: 0, hi: d, t: tR, openings: [] },
    ];
    const ext = (side) => edges.find((ed) => ed.side === side);
    for (let i = 0; i < rooms.length; i++) {
      for (let j = i + 1; j < rooms.length; j++) {
        const se = sharedEdge(rooms[i], rooms[j]);
        if (se) edges.push({ side: null, ...se, t: T_INT, rooms: [rooms[i].id, rooms[j].id], openings: [] });
      }
    }

    for (const dr of doors) {
      const along = dr.axis === 'x' ? dr.x : dr.y;
      const edge = dr.a === null
        ? ext('E')
        : edges.find((ed) => ed.rooms && ed.axis === dr.axis && ed.rooms.includes(dr.a) && ed.rooms.includes(dr.b));
      dr.t = edge.t;
      edge.openings.push({ kind: dr.kind, c: along, w: dr.w });
    }
    for (const win of windows) {
      const edge = ext(win.wall);
      win.t = edge.t;
      win.axis = edge.axis;
      if (win.wall === 'F') { win.x = win.c; win.y = edge.pos; }
      else { win.x = edge.pos; win.y = win.c; }
      win.sill = 90;
      win.head = 230;
      edge.openings.push({ kind: win.kind, c: win.c, w: win.w, sill: 90, head: 230 });
    }
    apt.edges = edges;

    // Прямоугольники стен: дверные проёмы вырезаются, окна — нет (на уровне пола стена сплошная)
    const walls = [];
    for (const edge of edges) {
      const cuts = edge.openings
        .filter((o) => o.kind === 'door' || o.kind === 'arch' || o.kind === 'entrance')
        .map((o) => [o.c - o.w / 2, o.c + o.w / 2])
        .sort((p, q) => p[0] - q[0]);
      const segs = [];
      let cur = edge.lo;
      for (const cut of cuts) {
        if (cut[0] > cur) segs.push([cur, cut[0]]);
        cur = cut[1];
      }
      if (cur < edge.hi) segs.push([cur, edge.hi]);
      const limit = edge.axis === 'x' ? w : d;
      for (const [s0, s1] of segs) {
        let a0 = s0;
        let a1 = s1;
        if (!edge.side) { // внутренняя стена на концах заходит в соседние на полтолщины
          if (s0 === edge.lo) a0 = Math.max(0, a0 - T_INT / 2);
          if (s1 === edge.hi) a1 = Math.min(limit, a1 + T_INT / 2);
        }
        const wall = edge.axis === 'x'
          ? { x: a0, y: edge.pos - edge.t / 2, w: a1 - a0, l: edge.t }
          : { x: edge.pos - edge.t / 2, y: a0, w: edge.t, l: a1 - a0 };
        walls.push(wall);
      }
    }
    apt.walls = walls;
    // Для ходьбы к стенам добавлена закрытая входная дверь: из квартиры не выйти
    const entrance = doors.find((dr) => dr.a === null);
    apt.solids = [...walls, { x: entrance.x - entrance.w / 2, y: 0, w: entrance.w, l: T_ENTRY }];

    // Точка появления — в прихожей, взгляд — на главную комнату
    const hall = rooms.find((r) => r.type === 'hall');
    apt.spawn = { x: hall.x + hall.w / 2, y: Math.min(hall.l - 60, 110) };
    const main = ['salotto', 'kitchenliving', 'living', 'room'].map((t) => rooms.find((r) => r.type === t)).find(Boolean);
    apt.lookAt = { x: main.x + main.w / 2, y: main.y + main.l / 2 };

    apt.area = {
      total: Math.round((w * d) / 100) / 100,
      living: Math.round(sum(rooms.filter((r) => LIVING_TYPES.includes(r.type)).map((r) => r.w * r.l)) / 100) / 100,
    };
    apt.rooms_n = rooms.filter((r) => LIVING_TYPES.includes(r.type)).length;
    return apt;
  }

  return {
    DEPTH, T_INT, T_FACADE, T_PARTY, T_ENTRY, LIVING_TYPES, SLOT,
    generateApartment, sharedEdge,
  };
});
