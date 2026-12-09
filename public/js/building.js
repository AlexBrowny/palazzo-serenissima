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

  // Модуль витража фасада: вертикальные оси через каждые 125 см от западного торца дома.
  // Окна северного и южного фасадов стоят ровно на этих осях, поэтому окна разных этажей — друг над другом.
  const FACADE_MODULE = 125;

  // Оси сетки в координатах квартиры (x вдоль коридора от её левого края).
  // Юг: квартира не повёрнута, x_дома = x + lx. Север: повёрнута на 180°, x_дома = x + w − lx.
  function facadeAxes(x, w, north) {
    const out = [];
    for (let k = Math.ceil(x / FACADE_MODULE); k * FACADE_MODULE <= x + w; k++) {
      const X = k * FACADE_MODULE;
      out.push(north ? x + w - X : X - x);
    }
    return out;
  }

  // Балконы-консоли: перед фасадными окнами жилых комнат в шахматном порядке —
  // на соседних этажах на одной оси балконов не бывает. Возвращает
  // [{ floor, side, c (x на плане дома), w, flat, room }].
  const BALCONY_ROOMS = ['living', 'kitchenliving', 'salotto', 'bedroom', 'room'];
  function balconies(building) {
    const out = [];
    for (const flat of building.flats) {
      const layout = building.layoutOf(flat.id);
      for (const win of flat.facade) {
        if (win.wall !== flat.side) continue;
        const room = layout.rooms.find((r) => r.id === win.room);
        if (!room || !BALCONY_ROOMS.includes(room.type)) continue;
        const k = Math.round(win.c / FACADE_MODULE);
        if ((k + flat.floor) % 2 !== 0) continue;
        out.push({ floor: flat.floor, side: flat.side, c: win.c, w: win.w, flat: flat.id, room: win.room });
      }
    }
    return out;
  }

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
          // Северная квартира повёрнута на 180° (вход смотрит на юг, фасад на север), поэтому
          // её «левая» сторона на плане этажа — правая. Угловая сторона в планировке отражается.
          const north = seg.side === 'N';
          const layoutCorner = north && spec.corner ? (spec.corner === 'left' ? 'right' : 'left') : spec.corner;
          const layout = Layout.generateApartment({
            id, w: spec.w, d: plate.flatDepth, rooms: spec.rooms, corner: layoutCorner, seed: config.seed,
            facadeGrid: facadeAxes(x, spec.w, north),
          });
          layouts.set(id, layout);
          const flat = {
            id, floor: n, index, number: n * 100 + index, side: seg.side, x, w: spec.w, d: plate.flatDepth,
            rooms: layout.rooms_n, corner: spec.corner, area: layout.area,
            // начало координат квартиры на плане этажа и поворот: север — 180°, юг — без поворота
            origin: north ? { x: x + spec.w, y: plate.flatDepth } : { x, y: southY },
            rot180: north,
            roomList: layout.rooms.map((r) => ({ type: r.type, area: r.area })),
          };
          flat.facade = facadeWindows(flat, layout);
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
  function toFloor(flat, x, y) {
    return flat.rot180
      ? { x: flat.origin.x - x, y: flat.origin.y - y }
      : { x: flat.origin.x + x, y: flat.origin.y + y };
  }

  // Прямоугольник {x, y, w, l} квартиры → прямоугольник на плане этажа
  function rectToFloor(flat, r) {
    const a = toFloor(flat, r.x, r.y);
    const b = toFloor(flat, r.x + r.w, r.y + r.l);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), l: Math.abs(b.y - a.y) };
  }

  // Окна квартиры на фасадах дома: wall — сторона света, c — координата вдоль стены на плане этажа
  function facadeWindows(flat, layout) {
    const out = [];
    for (const win of layout.windows) {
      const p = toFloor(flat, win.wall === 'F' ? win.c : win.wall === 'L' ? 0 : flat.w, win.wall === 'F' ? flat.d : win.c);
      let wall;
      let c;
      if (win.wall === 'F') { wall = flat.side; c = p.x; } else {
        // боковая стена: в плане этажа x = 0 слева, x = ширина дома справа
        wall = p.x <= 0 + 1 ? 'W' : 'E';
        c = p.y;
      }
      out.push({ wall, c, w: win.w, kind: win.kind, room: win.room });
    }
    return out;
  }

  // ---------- Подземная парковка (уровень −1) ----------
  // Дорогие машины: размеры в метрах, kind выбирает форму кузова при отрисовке
  const CAR_MODELS = [
    { id: 'porsche911', name: 'Porsche 911 Turbo S', kind: 'sport', L: 4.54, W: 1.90, H: 1.30 },
    { id: 'huracan', name: 'Lamborghini Huracán', kind: 'super', L: 4.52, W: 1.93, H: 1.17 },
    { id: 'ferrari296', name: 'Ferrari 296 GTB', kind: 'super', L: 4.57, W: 1.96, H: 1.19 },
    { id: 'mclaren750', name: 'McLaren 750S', kind: 'super', L: 4.57, W: 1.93, H: 1.20 },
    { id: 'mc20', name: 'Maserati MC20', kind: 'super', L: 4.67, W: 1.96, H: 1.22 },
    { id: 'bentleygt', name: 'Bentley Continental GT', kind: 'gt', L: 4.85, W: 1.97, H: 1.40 },
    { id: 'db12', name: 'Aston Martin DB12', kind: 'gt', L: 4.72, W: 1.98, H: 1.30 },
    { id: 'flyingspur', name: 'Bentley Flying Spur', kind: 'sedan', L: 5.31, W: 1.99, H: 1.48 },
    { id: 'maybach', name: 'Mercedes-Maybach S 680', kind: 'sedan', L: 5.34, W: 1.92, H: 1.50 },
    { id: 'rangerover', name: 'Range Rover Autobiography', kind: 'suv', L: 5.05, W: 2.00, H: 1.87 },
    { id: 'urus', name: 'Lamborghini Urus', kind: 'suv', L: 5.12, W: 2.02, H: 1.64 },
    { id: 'cayenne', name: 'Porsche Cayenne Turbo GT', kind: 'suv', L: 4.93, W: 1.98, H: 1.67 },
    { id: 'g63', name: 'Mercedes-AMG G 63', kind: 'boxy', L: 4.87, W: 1.98, H: 1.98 },
  ];
  // Фирменные цвета и классика
  const CAR_COLORS = [
    '#b3141b', '#f3f1ea', '#0b0c0e', '#1c2f55', '#2c5b45', '#d98a1f', '#8a8f98', '#3c2a4a', '#c8b48a', '#7a1f2b', '#0f4c5c', '#e8d44d',
  ];

  // variant — вариант случайной расстановки машин: одно число, один и тот же результат
  function buildParking(config, variant = 0) {
    const pc = config.parking;
    const W = pc.width;
    const row = pc.rowDepth;
    const L = row * 2 + pc.aisle + pc.serviceDepth;
    const aisleTop = row;
    const row2Top = row + pc.aisle;
    const rnd = RNG.create(`${config.seed}:parking:${variant}`);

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
          ev: i % 4 === 1, // каждое четвёртое место — с зарядкой для электромобиля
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

    // Лифтовой холл в служебной полосе: задняя (южная) стена совпадает со стеной ядра дома
    const serviceTop = row * 2 + pc.aisle;
    const lw = pc.lobbyWidth;
    const lx = Math.round((pc.lobbyCenterX - lw / 2) / 10) * 10;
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

    // Машины: каждое место занято с вероятностью occupancy (она тоже зависит от варианта)
    const occupancy = Math.min(0.85, Math.max(0.2, pc.occupancy + rnd.int(-12, 12) / 100));
    const cars = [];
    for (const spot of spots) {
      if (!rnd.chance(occupancy)) continue;
      const model = rnd.pick(CAR_MODELS);
      const w = Math.round(model.W * 100) + 10;
      const l = Math.round(model.L * 100) + 10;
      cars.push({
        spot: spot.id,
        model: model.id,
        name: model.name,
        kind: model.kind,
        height: model.H,
        x: spot.x + (spot.w - w) / 2,
        // кормой к стене: ряд A у северной стены, ряд B у южной стороны проезда с запасом
        y: spot.row === 'A' ? spot.y + 12 : spot.y + spot.l - 12 - l,
        w, l,
        facing: spot.row === 'A' ? 'S' : 'N', // капотом к проезду
        color: rnd.pick(CAR_COLORS),
      });
    }

    const obstacles = [...columns, ...lobbyWalls, barrier, ...cars.map(({ x, y, w, l }) => ({ x, y, w, l }))];
    return {
      width: W, length: L, ceiling: pc.ceiling, variant,
      // Положение парковки на плане дома: северная стена лифтового холла — стена ядра дома (y = 1100)
      origin: { x: 0, y: config.plate.flatDepth + config.plate.corridor - L },
      rowDepth: row, aisle: pc.aisle, spotWidth: pc.spotWidth,
      spots, columns, lobby, lobbyWalls, ramp, barrier, cars, obstacles,
      spawn: { x: lx + lw / 2, y: serviceTop + 150 },
      lookAt: { x: lx + lw / 2, y: aisleTop + pc.aisle / 2 },
    };
  }

  return { buildBuilding, buildParking, toFloor, rectToFloor, balconies, facadeAxes, FACADE_MODULE, CAR_MODELS };
});
