const test = require('node:test');
const assert = require('node:assert/strict');
const Building = require('../public/js/building.js');
const Furnish = require('../public/js/furnish.js');
const G = require('../public/js/geometry.js');
const W = require('../public/js/walk.js');
const config = require('../building.json');
const catalog = require('../catalog.json');

const building = Building.buildBuilding(config);
const furnished = building.flats.map((flat) => {
  const apt = building.layoutOf(flat.id);
  return { flat, apt, items: Furnish.furnish(apt, catalog, config.seed) };
});

test('мебель внутри своей комнаты и не пересекается', () => {
  for (const { apt, items } of furnished) {
    for (const it of items) {
      const room = apt.rooms.find((r) => r.id === it.room);
      const f = G.footprint(it);
      assert.ok(
        f.x >= room.inner.x && f.y >= room.inner.y && f.x + f.w <= room.inner.x + room.inner.w && f.y + f.l <= room.inner.y + room.inner.l,
        `${apt.id}: ${it.type} вышел за стены ${room.id}`
      );
      assert.ok(it.h <= 300, 'ниже потолка');
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        assert.ok(!G.intersects(G.footprint(items[i]), G.footprint(items[j])), `${apt.id}: ${items[i].type} пересекает ${items[j].type}`);
      }
    }
  }
});

test('перед дверями мебели нет', () => {
  for (const { apt, items } of furnished) {
    for (const room of apt.rooms) {
      const zones = Furnish.doorZones(apt, room);
      for (const it of items.filter((i) => i.room === room.id)) {
        for (const z of zones) assert.ok(!G.intersects(G.footprint(it), z), `${apt.id}: ${it.type} перед дверью ${room.id}`);
      }
    }
  }
});

test('в каждой комнате по типу есть главная мебель', () => {
  const need = { bedroom: 'bed', room: 'bed', living: 'sofa', salotto: 'sofa', kitchenliving: 'kitchenset', kitchen: 'kitchenset', bath: 'bathtub', ensuite: 'bathtub', wc: 'toilet' };
  for (const { apt, items } of furnished) {
    for (const room of apt.rooms) {
      if (need[room.type]) {
        assert.ok(items.some((i) => i.room === room.id && i.type === need[room.type]), `${apt.id}: в ${room.id} нет ${need[room.type]}`);
      }
    }
  }
});

test('с мебелью по квартире можно пройти в каждую комнату', () => {
  const r = W.PLAYER_RADIUS;
  const step = 10;
  for (const { apt, items } of furnished) {
    const rects = [...apt.solids, ...items.map(G.footprint)];
    const free = (x, y) => x >= r && y >= r && x <= apt.w - r && y <= apt.d - r && !rects.some((o) => W.circleHitsRect(x, y, r, o));
    const key = (x, y) => x + ',' + y;
    const sx = Math.round(apt.spawn.x / step) * step;
    const sy = Math.round(apt.spawn.y / step) * step;
    assert.ok(free(sx, sy), 'точка появления свободна');
    const seen = new Set([key(sx, sy)]);
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!seen.has(key(nx, ny)) && free(nx, ny)) { seen.add(key(nx, ny)); queue.push([nx, ny]); }
      }
    }
    for (const room of apt.rooms) {
      const reachable = [...seen].some((k) => {
        const [x, y] = k.split(',').map(Number);
        return x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.l;
      });
      assert.ok(reachable, `${apt.id}: в ${room.id} не пройти`);
    }
  }
});

test('расстановка повторяется при том же зерне', () => {
  const { apt } = furnished[10];
  assert.deepEqual(Furnish.furnish(apt, catalog, config.seed), Furnish.furnish(apt, catalog, config.seed));
});
