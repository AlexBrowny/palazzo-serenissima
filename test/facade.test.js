// Ровная сетка фасада и балконы-консоли
const test = require('node:test');
const assert = require('node:assert/strict');
const Layout = require('../public/js/layout.js');
const Building = require('../public/js/building.js');
const config = require('../building.json');

const building = Building.buildBuilding(config);
const MODULE = Building.FACADE_MODULE;

test('окна северного и южного фасадов стоят на осях витража', () => {
  let count = 0;
  for (const f of building.flats) {
    for (const w of f.facade) {
      if (w.wall !== f.side) continue;
      count++;
      assert.equal(w.c % MODULE, 0, `${f.id}: окно ${w.room} на x=${w.c} не на оси ${MODULE}·k`);
      assert.ok(w.w >= 60, `${f.id}: окно ${w.room} слишком узкое (${w.w} см)`);
    }
  }
  assert.ok(count > 200);
});

test('facadeAxes: оси квартиры совпадают с осями дома на обоих фасадах', () => {
  // юг: x_дома = x + lx; север (поворот на 180°): x_дома = x + w − lx
  for (const north of [false, true]) {
    const x = 1310;
    const w = 940;
    for (const lx of Building.facadeAxes(x, w, north)) {
      const X = north ? x + w - lx : x + lx;
      assert.equal(X % MODULE, 0);
      assert.ok(lx >= 0 && lx <= w);
    }
  }
});

test('сетка меняет только окна: комнаты, двери и площади те же', () => {
  for (const f of building.flats.slice(0, 40)) {
    const spec = {
      id: f.id, w: f.w, d: f.d, rooms: f.rooms, seed: config.seed,
      corner: f.corner && f.rot180 ? (f.corner === 'left' ? 'right' : 'left') : f.corner,
    };
    const plain = Layout.generateApartment(spec);
    const grid = building.layoutOf(f.id);
    assert.deepEqual(grid.rooms.map((r) => [r.id, r.x, r.y, r.w, r.l]), plain.rooms.map((r) => [r.id, r.x, r.y, r.w, r.l]), f.id);
    assert.deepEqual(grid.doors, plain.doors, f.id);
    assert.deepEqual(grid.area, plain.area, f.id);
    assert.equal(grid.windows.length, plain.windows.length, f.id);
  }
});

test('балконы: шахматный порядок, только у жилых комнат и на своих фасадах', () => {
  const list = Building.balconies(building);
  assert.ok(list.length > 50);
  const at = new Set(list.map((b) => `${b.side}:${b.c}:${b.floor}`));
  for (const b of list) {
    assert.ok(b.side === 'N' || b.side === 'S');
    assert.equal((Math.round(b.c / MODULE) + b.floor) % 2, 0);
    assert.ok(!at.has(`${b.side}:${b.c}:${b.floor + 1}`), `балкон над балконом: ${b.side} x=${b.c} этаж ${b.floor}`);
    const room = building.layoutOf(b.flat).rooms.find((r) => r.id === b.room);
    assert.ok(['living', 'kitchenliving', 'salotto', 'bedroom', 'room'].includes(room.type), room.type);
  }
});
