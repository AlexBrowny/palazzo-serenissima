// Дом и подземная парковка: этажи, состав квартир, места, колонны. Без DOM, браузер и Node.
// Все размеры в сантиметрах. Планировка этажа (вид сверху, y = 0 — северный фасад):
//   северные квартиры  y ∈ [0, flatDepth]
//   общий коридор      y ∈ [flatDepth, flatDepth + corridor]
//   южные квартиры     y ∈ [flatDepth + corridor, depth], посередине ядро (лифты, лестница)
// Планировка каждой квартиры строится в Layout в своих координатах (x вдоль коридора,
// y от входной двери к фасаду); toFloor переводит её на план этажа.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rng.js'), require('./layout.js'));
  else root.Building = factory(root.RNG, root.Layout);
})(typeof self !== 'undefined' ? self : this, function (RNG, Layout) {
  'use strict';

  // Допустимые ширины квартир: [число комнат, ширина]
  const MIDDLE = [
    [1, 600], [1, 650], [1, 700],
    [2, 850], [2, 900], [2, 950], [2, 1000], [2, 1050], [2, 1100],
    [3, 1150], [3, 1200], [3, 1250], [3, 1300],
  ];
  const CORNER = {
    2: [1100, 1150, 1200, 1250],
    3: [1300, 1350, 1400],
  };
  const pad = (n) => String(n).padStart(2, '0');

  // Набрать ровно length из квартир MIDDLE, не больше depth штук; null — не получилось
  function fill(length, depth, rnd) {
    if (length === 0) return [];
    if (depth === 0) return null;
    for (const [rooms, w] of rnd.shuffle(MIDDLE)) {
      if (w > length) continue;
      const rest = fill(length - w, depth - 1, rnd);
      if (rest) return [{ rooms, w, corner: null }, ...rest];
    }
    return null;
  }

  // Состав участка фасада длиной length; слева и/или справа угловая квартира.
  function composeSegment(length, leftCorner, rightCorner, rnd) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const flats = [];
      let rest = length;
      let left = null;
      let right = null;
      if (leftCorner) {
        const rooms = rnd.chance(0.5) ? 2 : 3;
        left = { rooms, w: rnd.pick(CORNER[rooms]), corner: 'left' };
        rest -= left.w;
      }
      if (rightCorner) {
        const rooms = rnd.chance(0.5) ? 2 : 3;
        right = { rooms, w: rnd.pick(CORNER[rooms]), corner: 'right' };
        rest -= right.w;
      }
      if (rest < 0) continue;
      const middle = fill(rest, 3, rnd);
      if (!middle || !middle.length) continue;
      if (left) flats.push(left);
      flats.push(...middle);
      if (right) flats.push(right);
      return flats;
    }
    throw new Error(`Не удалось составить участок фасада длиной ${length} см`);
  }

  function buildBuilding(config) {
    const plate = config.plate;
    const southY = plate.flatDepth + plate.corridor;
    const coreX = plate.coreX;
    const coreEnd = coreX + plate.coreWidth;

    const floors = [];
    const flats = [];
    const layouts = new Map();

    for (let n = 1; n <= config.floors; n++) {
      if (n <= config.lobbyFloors) {
        floors.push({ n, kind: 'lobby', flats: [] });
        continue;
      }
      const floor = { n, kind: 'residential', flats: [] };
      // участки: север целиком, юг — слева и справа от ядра
      const segments = [
        { side: 'N', x: 0, len: plate.width, left: true, right: true },
        { side: 'S', x: 0, len: coreX, left: true, right: false },
        { side: 'S', x: coreEnd, len: plate.width - coreEnd, left: false, right: true },
      ];
      let index = 0;
      for (const seg of segments) {
        const rnd = RNG.create(`${config.seed}:${n}:${seg.side}:${seg.x}`);
        let x = seg.x;
        for (const spec of composeSegment(seg.len, seg.left, seg.right, rnd)) {
          index++;
          const id = `${pad(n)}-${pad(index)}`;
          const layout = Layout.generateApartment({
            id, w: spec.w, d: plate.flatDepth, rooms: spec.rooms, corner: spec.corner, seed: config.seed,
          });
          layouts.set(id, layout);
          const flat = {
            id, floor: n, index, number: n * 100 + index, side: seg.side, x, w: spec.w, d: plate.flatDepth,
            rooms: layout.rooms_n, corner: spec.corner, area: layout.area,
            roomList: layout.rooms.map((r) => ({ type: r.type, area: r.area })),
          };
          flat.facade = facadeWindows(flat, layout, plate);
          flats.push(flat);
          floor.flats.push(id);
          x += spec.w;
        }
      }
      floors.push(floor);
    }

    return {
      config,
      floors,
      flats,
      flat: (id) => flats.find((f) => f.id === id) || null,
      layoutOf: (id) => layouts.get(id) || null,
      southY,
      // Данные для клиента: всё, кроме полных планировок
      summary: () => ({
        name: config.name,
        tagline: config.tagline,
        seed: config.seed,
        floorsCount: config.floors,
        floorHeight: config.floorHeight,
        ceiling: config.ceiling,
        plate,
        floors,
        flats,
      }),
    };
  }

  // Точка квартиры (x, y) → план этажа
  function toFloor(flat, x, y, plate) {
    return {
      x: flat.x + x,
      y: flat.side === 'N' ? plate.flatDepth - y : plate.flatDepth + plate.corridor + y,
    };
  }

  // Окна квартиры на фасадах дома: wall — сторона света, c — координата вдоль стены на плане этажа
  function facadeWindows(flat, layout, plate) {
    const out = [];
    for (const win of layout.windows) {
      if (win.wall === 'F') {
        out.push({ wall: flat.side, c: flat.x + win.c, w: win.w, kind: win.kind, room: win.room });
      } else {
        const p = toFloor(flat, 0, win.c, plate);
        out.push({ wall: win.wall === 'L' ? 'W' : 'E', c: p.y, w: win.w, kind: win.kind, room: win.room });
      }
    }
    return out;
  }

  // ---------- Подземная парковка (уровень −1) ----------
  const CAR_COLORS = ['#1c1f24', '#e8e6e1', '#7d8590', '#2d3e57', '#6b1f2a', '#c9ccd1', '#27413a'];

  function buildParking(config) {
    const pc = config.parking;
    const W = pc.width;
    const row = pc.rowDepth;
    const L = row * 2 + pc.aisle + pc.serviceDepth;
    const aisleTop = row;
    const row2Top = row + pc.aisle;
    const rnd = RNG.create(`${config.seed}:parking`);

    const spots = [];
    const perRow = Math.floor(W / pc.spotWidth);
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < perRow; i++) {
        spots.push({
          id: `${r === 0 ? 'A' : 'B'}-${pad(i + 1)}`,
          row: r === 0 ? 'A' : 'B',
          n: i + 1,
          x: i * pc.spotWidth,
          y: r === 0 ? 0 : row2Top,
          w: pc.spotWidth,
          l: row,
        });
      }
    }

    // Колонны на стыке рядов мест и проезда, по линиям разметки
    const columns = [];
    for (let x = pc.columnEvery; x < W; x += pc.columnEvery) {
      const s = pc.columnSize;
      columns.push({ x: x - s / 2, y: aisleTop, w: s, l: s });
      columns.push({ x: x - s / 2, y: row2Top - s, w: s, l: s });
    }

    // Лифтовой холл в служебной полосе
    const serviceTop = row * 2 + pc.aisle;
    const lw = pc.lobbyWidth;
    const lx = Math.round((W / 2 - lw / 2) / 10) * 10;
    const lobby = { x: lx, y: serviceTop, w: lw, l: pc.serviceDepth, gap: 280, wall: 20 };
    const gapX = lx + (lw - lobby.gap) / 2;
    const lobbyWalls = [
      { x: lx, y: serviceTop, w: lobby.wall, l: lobby.l },
      { x: lx + lw - lobby.wall, y: serviceTop, w: lobby.wall, l: lobby.l },
      { x: lx, y: serviceTop + lobby.l - lobby.wall, w: lw, l: lobby.wall },
      { x: lx, y: serviceTop, w: gapX - lx, l: lobby.wall },
      { x: gapX + lobby.gap, y: serviceTop, w: lx + lw - gapX - lobby.gap, l: lobby.wall },
    ];

    // Въезд: пандус в торце проезда, закрытый шлагбаумом
    const ramp = { x: W - pc.rampLength, y: aisleTop, w: pc.rampLength, l: pc.aisle };
    const barrier = { x: ramp.x - 20, y: aisleTop, w: 20, l: pc.aisle };

    // Машины на части мест; корпус внутри места с отступом от разметки
    const cars = [];
    for (const spot of spots) {
      if (!rnd.chance(pc.occupancy)) continue;
      const w = 190;
      const l = 450;
      cars.push({
        spot: spot.id,
        x: spot.x + (spot.w - w) / 2,
        y: spot.y + (spot.l - l) / 2,
        w, l,
        facing: spot.row === 'A' ? 'S' : 'N', // капотом к проезду
        color: rnd.pick(CAR_COLORS),
        kind: rnd.pick(['sedan', 'suv', 'coupe']),
      });
    }

    const obstacles = [...columns, ...lobbyWalls, barrier, ...cars.map(({ x, y, w, l }) => ({ x, y, w, l }))];
    return {
      width: W, length: L, ceiling: pc.ceiling,
      rowDepth: row, aisle: pc.aisle, spotWidth: pc.spotWidth,
      spots, columns, lobby, lobbyWalls, ramp, barrier, cars, obstacles,
      spawn: { x: lx + lw / 2, y: serviceTop + 150 },
      lookAt: { x: lx + lw / 2, y: aisleTop + pc.aisle / 2 },
    };
  }

  return { buildBuilding, buildParking, toFloor };
});
