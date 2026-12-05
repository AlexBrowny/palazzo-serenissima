const test = require('node:test');
const assert = require('node:assert/strict');
const Building = require('../public/js/building.js');
const G = require('../public/js/geometry.js');
const W = require('../public/js/walk.js');
const config = require('../building.json');

const building = Building.buildBuilding(config);
const plate = config.plate;

test('16 этажей: лобби и 15 жилых', () => {
  assert.equal(building.floors.length, 16);
  assert.equal(building.floors[0].kind, 'lobby');
  assert.equal(building.floors.filter((f) => f.kind === 'residential').length, 15);
  assert.ok(building.flats.length >= 100);
});

test('номера и id квартир уникальны', () => {
  assert.equal(new Set(building.flats.map((f) => f.id)).size, building.flats.length);
  assert.equal(new Set(building.flats.map((f) => f.number)).size, building.flats.length);
});

test('на каждом этаже квартиры точно занимают фасады', () => {
  for (const floor of building.floors.filter((f) => f.kind === 'residential')) {
    const flats = floor.flats.map((id) => building.flat(id));
    const sum = (side, from, to) => flats.filter((f) => f.side === side && f.x >= from && f.x < to).reduce((s, f) => s + f.w, 0);
    assert.equal(sum('N', 0, plate.width), plate.width);
    assert.equal(sum('S', 0, plate.coreX), plate.coreX);
    assert.equal(sum('S', plate.coreX + plate.coreWidth, plate.width), plate.width - plate.coreX - plate.coreWidth);
    // квартиры идут встык
    for (const side of ['N', 'S']) {
      const row = flats.filter((f) => f.side === side).sort((a, b) => a.x - b.x);
      for (let i = 0; i + 1 < row.length; i++) {
        const gap = row[i + 1].x - (row[i].x + row[i].w);
        assert.ok(gap === 0 || gap === plate.coreWidth, 'нет щелей между квартирами');
      }
    }
  }
});

test('угловые стоят на концах дома, остальные — нет', () => {
  for (const f of building.flats) {
    const atLeft = f.x === 0;
    const atRight = f.x + f.w === plate.width;
    assert.equal(f.corner === 'left', atLeft);
    assert.equal(f.corner === 'right', atRight);
  }
  const corners = building.flats.filter((f) => f.corner);
  assert.equal(corners.length, 4 * 15);
});

test('в доме есть квартиры на 1, 2 и 3 комнаты, везде от 1 до 3', () => {
  const counts = { 1: 0, 2: 0, 3: 0 };
  for (const f of building.flats) {
    assert.ok(f.rooms >= 1 && f.rooms <= 3);
    counts[f.rooms]++;
  }
  assert.ok(counts[1] > 0 && counts[2] > 0 && counts[3] > 0, JSON.stringify(counts));
});

test('этажи разные: планировки не копируют друг друга', () => {
  const sig = (n) => building.floors[n - 1].flats.map((id) => { const f = building.flat(id); return f.side + f.w; }).join(',');
  const set = new Set();
  for (let n = 2; n <= 16; n++) set.add(sig(n));
  assert.ok(set.size >= 10, 'этажи различаются');
});

test('окна на фасаде дома лежат в пределах стен', () => {
  for (const f of building.flats) {
    for (const w of f.facade) {
      const limit = w.wall === 'N' || w.wall === 'S' ? plate.width : plate.depth;
      assert.ok(w.c - w.w / 2 >= 0 && w.c + w.w / 2 <= limit, `${f.id} ${w.wall} ${w.c}`);
    }
    assert.ok(f.facade.some((w) => w.wall === f.side), 'есть окна на своём фасаде');
    if (f.corner) assert.ok(f.facade.some((w) => w.wall === (f.corner === 'left' ? 'W' : 'E')), 'и на торце');
  }
});

// ---------- Парковка ----------
const parking = Building.buildParking(config);
const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= parking.width && r.y + r.l <= parking.length;

test('парковка: места, колонны и машины на своих местах', () => {
  assert.ok(parking.spots.length >= 40);
  assert.equal(new Set(parking.spots.map((s) => s.id)).size, parking.spots.length);
  for (const s of parking.spots) assert.ok(inside(s), s.id);
  for (let i = 0; i < parking.spots.length; i++) {
    for (let j = i + 1; j < parking.spots.length; j++) {
      assert.ok(!G.intersects(parking.spots[i], parking.spots[j]), `${parking.spots[i].id} / ${parking.spots[j].id}`);
    }
  }
  for (const c of parking.columns) {
    assert.ok(inside(c));
    for (const s of parking.spots) assert.ok(!G.intersects(c, s), `колонна на месте ${s.id}`);
  }
  assert.ok(parking.cars.length > 5);
  for (const car of parking.cars) {
    const spot = parking.spots.find((s) => s.id === car.spot);
    assert.ok(car.x >= spot.x && car.x + car.w <= spot.x + spot.w && car.y >= spot.y && car.y + car.l <= spot.y + spot.l);
    for (const c of parking.columns) assert.ok(!G.intersects(car, c));
  }
});

test('парковка: проезд свободен от мест, лифтовой холл и въезд на месте', () => {
  const aisle = { x: 0, y: parking.rowDepth, w: parking.width, l: parking.aisle };
  for (const s of parking.spots) assert.ok(!G.intersects(s, aisle));
  assert.ok(inside(parking.lobby) && inside(parking.ramp));
  for (const s of parking.spots) assert.ok(!G.intersects(s, parking.lobby));
  assert.ok(!G.intersects(parking.lobby, aisle));
  const sp = W.spawnPoint({ width: parking.width, length: parking.length }, parking.obstacles.map((o) => ({ ...o, rot: 0 })), W.PLAYER_RADIUS, parking.spawn);
  assert.deepEqual(sp, parking.spawn, 'точка появления в лифтовом холле свободна');
});

test('парковка: из холла можно дойти до проезда', () => {
  const room = { width: parking.width, length: parking.length };
  const rects = parking.obstacles;
  const r = W.PLAYER_RADIUS;
  const free = (x, y) => x >= r && y >= r && x <= room.width - r && y <= room.length - r && !rects.some((o) => W.circleHitsRect(x, y, r, o));
  const step = 10;
  const key = (x, y) => `${x},${y}`;
  const seen = new Set([key(parking.spawn.x, parking.spawn.y)]);
  const queue = [[parking.spawn.x, parking.spawn.y]];
  let reachedAisle = false;
  while (queue.length) {
    const [x, y] = queue.pop();
    if (y > parking.rowDepth + 100 && y < parking.rowDepth + parking.aisle - 100 && x > 3000) reachedAisle = true;
    for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!seen.has(key(nx, ny)) && free(nx, ny)) { seen.add(key(nx, ny)); queue.push([nx, ny]); }
    }
  }
  assert.ok(reachedAisle, 'выход из лифтового холла к проезду');
});
